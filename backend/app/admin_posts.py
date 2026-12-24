"""Private endpoints for writing posts. Only the signed-in owner can reach them."""

import uuid
from datetime import UTC, datetime, timedelta
from enum import StrEnum
from typing import Annotated

from fastapi import APIRouter, Depends, Path, Query
from pydantic import AfterValidator, BaseModel, ConfigDict, Field, StringConstraints
from sqlalchemy import Select, case, delete, func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth import CurrentSession, SettingsDep, require_session
from app.cache import WebsiteDep, deliver_refreshes, pending_refreshes, queue_refresh
from app.db import Db
from app.errors import ApiError
from app.media import MediaInfo, linked_media, ready_media
from app.models import (
    SLUG_PATTERN,
    AuditLog,
    Draft,
    DraftMedia,
    Media,
    Post,
    Revision,
    RevisionMedia,
)
from app.posts import NO_NULLS, UtcDatetime
from app.rate_limit import enforce
from app.tags import attach_tags, tag_slug, tags_for

# The router checks the session, so a new endpoint here cannot forget to.
router = APIRouter(
    prefix="/admin/posts", tags=["admin posts"], dependencies=[Depends(require_session)]
)

# Autosave runs constantly, so log the start of an editing spell, not each save.
EDIT_LOG_INTERVAL = timedelta(hours=1)
PUBLISHES_PER_HOUR = 60


def reject_null_characters(value: str) -> str:
    if "\x00" in value:
        raise ValueError("Null characters are not allowed")
    return value


def remove_repeated_tags(tags: list[str]) -> list[str]:
    """Keep the first spelling of tags that would share a URL, like "Python" and "python"."""
    unique: dict[str, str] = {}
    for tag in tags:
        unique.setdefault(tag_slug(tag), tag)
    return list(unique.values())


def require_letter_or_digit(tag: str) -> str:
    if not tag_slug(tag):
        raise ValueError("A tag needs at least one letter or digit")
    return tag


def text_field(**limits) -> type[str]:
    return Annotated[str, StringConstraints(**limits), AfterValidator(reject_null_characters)]


Title = text_field(max_length=200, strip_whitespace=True)
Description = text_field(max_length=500, strip_whitespace=True)
Body = text_field(max_length=500_000)
Tag = Annotated[
    text_field(max_length=50, strip_whitespace=True), AfterValidator(require_letter_or_digit)
]
Tags = Annotated[list[Tag], Field(max_length=10), AfterValidator(remove_repeated_tags)]
Slug = Annotated[str, StringConstraints(max_length=100, pattern=SLUG_PATTERN)]


class NewPost(BaseModel):
    """Everything is optional: a draft may start empty. Publishing is what checks it."""

    model_config = ConfigDict(extra="forbid")

    slug: Slug | None = None
    title: Title = ""
    description: Description = ""
    body_markdown: Body = ""
    tags: Tags = []
    cover_media_id: uuid.UUID | None = None
    # Describes the cover for people who cannot see it.
    cover_alt: Description = ""


class DraftVersion(BaseModel):
    model_config = ConfigDict(extra="forbid")

    # The version the editor started from.
    version: int


class PostChanges(NewPost, DraftVersion):
    """Only the fields that are sent get changed."""


class Status(StrEnum):
    DRAFT = "draft"
    PUBLISHED = "published"
    UNPUBLISHED_CHANGES = "unpublished_changes"
    ARCHIVED = "archived"


# Needs Draft joined, and Revision outer joined on the live revision.
STATUS = case(
    (Post.archived_at.is_not(None), Status.ARCHIVED),
    (Post.live_revision_id.is_(None), Status.DRAFT),
    (Revision.draft_version == Draft.version, Status.PUBLISHED),
    else_=Status.UNPUBLISHED_CHANGES,
)


class AdminPostSummary(BaseModel):
    id: uuid.UUID
    slug: str | None
    title: str
    status: Status
    saved_at: UtcDatetime
    first_published_at: UtcDatetime | None
    featured: bool
    live_url: str | None


class AdminPost(AdminPostSummary):
    slug_locked: bool
    description: str
    body_markdown: str
    tags: list[str]
    cover_media_id: uuid.UUID | None
    cover_alt: str
    media: list[MediaInfo]
    version: int
    # True while public pages may still show the previous state.
    refresh_pending: bool


class AdminPostPage(BaseModel):
    items: list[AdminPostSummary]
    next_offset: int | None
    # Posts in each status, ignoring the filters.
    counts: dict[Status, int]
    refresh_pending: bool


class RevisionSummary(BaseModel):
    number: int
    title: str
    published_at: UtcDatetime
    is_live: bool


def conflict(code: str, message: str, **details) -> ApiError:
    """A 409 whose code tells the dashboard what to show."""
    return ApiError(409, code, message, details)


def summary_fields(post: Post, title: str, status: str, saved_at: datetime, site: str) -> dict:
    return {
        "id": post.id,
        "slug": post.slug,
        "title": title,
        "status": status,
        "saved_at": saved_at,
        "first_published_at": post.first_published_at,
        "featured": post.featured,
        "live_url": f"{site}/posts/{post.slug}" if post.live_revision_id else None,
    }


def with_status(query: Select) -> Select:
    """Join what STATUS needs."""
    return query.join(Draft, Draft.post_id == Post.id).outerjoin(
        Revision, Revision.id == Post.live_revision_id
    )


def full_post(db: Session, post: Post, draft: Draft, site: str) -> AdminPost:
    status = db.scalar(with_status(select(STATUS).select_from(Post)).where(Post.id == post.id))
    media_ids = linked_media(draft.body_markdown, draft.cover_media_id)
    return AdminPost(
        **summary_fields(post, draft.title, status, draft.saved_at, site),
        slug_locked=post.first_published_at is not None,
        description=draft.description,
        body_markdown=draft.body_markdown,
        tags=draft.tags,
        cover_media_id=draft.cover_media_id,
        cover_alt=draft.cover_alt,
        media=ready_media(db, media_ids, post.author_id),
        version=draft.version,
        refresh_pending=pending_refreshes(db) > 0,
    )


def load_post(
    db: Session, post_id: uuid.UUID, author_id: uuid.UUID, *, lock: bool = False
) -> tuple[Post, Draft]:
    """Load a post and its draft. Anything that changes either must lock the post."""
    query = select(Post).where(Post.id == post_id, Post.author_id == author_id)
    post = db.scalar(query.with_for_update() if lock else query)
    if post is None:
        raise ApiError(404, "not_found", "Post not found")
    # Read after the lock is held, so this is never a copy from before another save.
    draft = db.scalars(
        select(Draft).where(Draft.post_id == post.id).execution_options(populate_existing=True)
    ).one()
    return post, draft


def load_for_change(
    db: Session, post_id: uuid.UUID, author_id: uuid.UUID, version: int
) -> tuple[Post, Draft]:
    """Lock a post, and refuse if the caller has not seen its latest draft."""
    post, draft = load_post(db, post_id, author_id, lock=True)
    if post.archived_at:
        raise conflict("archived", "Unarchive this post first")
    if version != draft.version:
        raise conflict(
            "stale_draft",
            "This draft was saved somewhere else",
            current_version=draft.version,
        )
    return post, draft


def record(db: Session, event: str, post: Post, actor_github_id: int) -> None:
    db.add(AuditLog(event=event, actor_github_id=actor_github_id, target_id=post.id))


def check_cover(db: Session, media_id: uuid.UUID | None, author_id: uuid.UUID) -> None:
    if media_id and not ready_media(db, {media_id}, author_id):
        raise ApiError(422, "unknown_cover", "The cover image does not exist")


def link_draft_media(db: Session, draft: Draft, author_id: uuid.UUID) -> None:
    """Record which images the draft uses, which protects them from clean-up."""
    wanted = linked_media(draft.body_markdown, draft.cover_media_id)
    # The lock waits for a clean-up that is deleting one of these images right now.
    existing = db.scalars(
        select(Media.id)
        .where(Media.id.in_(wanted), Media.author_id == author_id)
        .order_by(Media.id)
        .with_for_update(key_share=True, read=True)
    ).all()
    db.execute(delete(DraftMedia).where(DraftMedia.post_id == draft.post_id))
    db.add_all(DraftMedia(post_id=draft.post_id, media_id=media_id) for media_id in existing)
    db.flush()


def media_in(db: Session, revision_id: uuid.UUID | None) -> set[uuid.UUID]:
    query = select(RevisionMedia.media_id).where(RevisionMedia.revision_id == revision_id)
    return set(db.scalars(query))


def change_live_revision(db: Session, post: Post, revision_id: uuid.UUID | None) -> None:
    """Change what readers see, and queue a refresh of every page that shows it."""
    # Images that become public or private must leave the cache too.
    changed = media_in(db, post.live_revision_id) ^ media_in(db, revision_id)
    post.live_revision_id = revision_id
    if revision_id is None:
        post.featured = False
    queue_refresh(db, changed)


def save(db: Session) -> None:
    """Write pending changes, turning a duplicate slug into a clear message."""
    try:
        db.flush()
    except IntegrityError as error:
        if error.orig.diag.constraint_name != "uq_posts_slug":
            raise
        db.rollback()
        raise conflict("slug_taken", "Another post already uses this URL") from None


@router.get("")
def list_posts(
    db: Db,
    session: CurrentSession,
    settings: SettingsDep,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0, le=100_000)] = 0,
    status: Status | None = None,
    q: Annotated[str | None, Query(max_length=200, pattern=NO_NULLS)] = None,
) -> AdminPostPage:
    """All of the owner's posts, most recently saved first. `q` matches titles and URLs."""
    mine = Post.author_id == session.author_id
    # Columns are listed so that long article bodies are not loaded.
    query = with_status(select(Post, Draft.title, STATUS, Draft.saved_at)).where(mine)
    if status:
        query = query.where(STATUS == status)
    if q:
        query = query.where(
            Draft.title.icontains(q, autoescape=True) | Post.slug.icontains(q, autoescape=True)
        )
    rows = db.execute(
        query.order_by(Draft.saved_at.desc(), Post.id).limit(limit + 1).offset(offset)
    ).all()

    label = STATUS.label("status")
    counted = db.execute(
        with_status(select(label, func.count()).select_from(Post)).where(mine).group_by(label)
    ).all()
    return AdminPostPage(
        items=[AdminPostSummary(**summary_fields(*row, settings.public_url)) for row in rows[:limit]],
        next_offset=offset + limit if len(rows) > limit else None,
        counts=dict.fromkeys(Status, 0) | {Status(name): count for name, count in counted},
        refresh_pending=pending_refreshes(db) > 0,
    )


@router.post("", status_code=201)
def create_post(
    new: NewPost, db: Db, session: CurrentSession, settings: SettingsDep
) -> AdminPost:
    post = Post(author_id=session.author_id, slug=new.slug)
    db.add(post)
    save(db)
    check_cover(db, new.cover_media_id, post.author_id)
    draft = Draft(post_id=post.id, version=1, **new.model_dump(exclude={"slug"}))
    db.add(draft)
    db.flush()
    link_draft_media(db, draft, post.author_id)
    record(db, "post.created", post, settings.owner_github_id)
    db.commit()
    return full_post(db, post, draft, settings.public_url)


@router.get("/{post_id}")
def get_post(
    post_id: uuid.UUID, db: Db, session: CurrentSession, settings: SettingsDep
) -> AdminPost:
    post, draft = load_post(db, post_id, session.author_id)
    return full_post(db, post, draft, settings.public_url)


@router.patch("/{post_id}")
def save_draft(
    post_id: uuid.UUID,
    changes: PostChanges,
    db: Db,
    session: CurrentSession,
    settings: SettingsDep,
) -> AdminPost:
    """Save the draft. Readers keep seeing the live revision until it is published."""
    post, draft = load_for_change(db, post_id, session.author_id, changes.version)

    fields = changes.model_dump(exclude_unset=True, exclude={"version"})
    check_cover(db, fields.get("cover_media_id"), post.author_id)
    if "slug" in fields:
        slug = fields.pop("slug")
        if slug != post.slug and post.first_published_at:
            raise conflict("slug_locked", "The URL cannot change after a post is published")
        post.slug = slug
    for name, value in fields.items():
        setattr(draft, name, value)

    now = datetime.now(UTC)
    if now - draft.saved_at > EDIT_LOG_INTERVAL:
        record(db, "post.edited", post, settings.owner_github_id)
    draft.version += 1
    draft.saved_at = now
    save(db)
    if fields.keys() & {"body_markdown", "cover_media_id"}:
        link_draft_media(db, draft, post.author_id)
    db.commit()
    return full_post(db, post, draft, settings.public_url)


@router.post("/{post_id}/publish")
def publish(
    post_id: uuid.UUID,
    request: DraftVersion,
    db: Db,
    session: CurrentSession,
    settings: SettingsDep,
    website: WebsiteDep,
) -> AdminPost:
    """Copy the draft into a new revision and show that to readers."""
    enforce(db, "publish", str(session.author_id), PUBLISHES_PER_HOUR, timedelta(hours=1))
    post, draft = load_for_change(db, post_id, session.author_id, request.version)
    missing = [
        name
        for name, value in {
            "slug": post.slug,
            "title": draft.title,
            "description": draft.description,
            "body_markdown": draft.body_markdown.strip(),
        }.items()
        if not value
    ]
    if missing:
        raise ApiError(
            422, "not_ready", "Fill in the missing fields before publishing", {"missing": missing}
        )
    media_ids = linked_media(draft.body_markdown, draft.cover_media_id)
    found = {media.id for media in ready_media(db, media_ids, post.author_id)}
    if media_ids != found:
        raise ApiError(
            422,
            "media_not_ready",
            "Some images are missing or did not finish uploading",
            {"media_ids": sorted(str(media_id) for media_id in media_ids - found)},
        )

    # A repeated click, or publishing again after withdrawing, reuses the same revision.
    revision = db.scalar(
        select(Revision).where(
            Revision.post_id == post.id, Revision.draft_version == draft.version
        )
    )
    if revision is None:
        latest = db.scalar(select(func.max(Revision.number)).where(Revision.post_id == post.id))
        revision = Revision(
            post_id=post.id,
            number=(latest or 0) + 1,
            draft_version=draft.version,
            title=draft.title,
            description=draft.description,
            body_markdown=draft.body_markdown,
            cover_media_id=draft.cover_media_id,
            cover_alt=draft.cover_alt,
        )
        db.add(revision)
        db.flush()
        attach_tags(db, revision, draft.tags)
        db.add_all(
            RevisionMedia(revision_id=revision.id, media_id=media_id) for media_id in media_ids
        )

    if post.live_revision_id != revision.id:
        change_live_revision(db, post, revision.id)
        post.first_published_at = post.first_published_at or datetime.now(UTC)
        record(db, "post.published", post, settings.owner_github_id)
    db.commit()
    deliver_refreshes(db, website)
    return full_post(db, post, draft, settings.public_url)


@router.post("/{post_id}/unpublish")
def unpublish(
    post_id: uuid.UUID,
    db: Db,
    session: CurrentSession,
    settings: SettingsDep,
    website: WebsiteDep,
) -> AdminPost:
    """Hide a post from readers. The draft and every revision are kept."""
    post, draft = load_post(db, post_id, session.author_id, lock=True)
    if post.live_revision_id:
        change_live_revision(db, post, None)
        record(db, "post.unpublished", post, settings.owner_github_id)
    db.commit()
    deliver_refreshes(db, website)
    return full_post(db, post, draft, settings.public_url)


@router.post("/{post_id}/archive")
def archive(
    post_id: uuid.UUID,
    db: Db,
    session: CurrentSession,
    settings: SettingsDep,
    website: WebsiteDep,
) -> AdminPost:
    """Put a post away. This also hides it from readers."""
    post, draft = load_post(db, post_id, session.author_id, lock=True)
    if not post.archived_at:
        if post.live_revision_id:
            change_live_revision(db, post, None)
        post.archived_at = datetime.now(UTC)
        record(db, "post.archived", post, settings.owner_github_id)
    db.commit()
    deliver_refreshes(db, website)
    return full_post(db, post, draft, settings.public_url)


@router.post("/{post_id}/unarchive")
def unarchive(
    post_id: uuid.UUID, db: Db, session: CurrentSession, settings: SettingsDep
) -> AdminPost:
    """Bring a post back as a private draft. It is never republished automatically."""
    post, draft = load_post(db, post_id, session.author_id, lock=True)
    if post.archived_at:
        post.archived_at = None
        record(db, "post.unarchived", post, settings.owner_github_id)
    db.commit()
    return full_post(db, post, draft, settings.public_url)


@router.get("/{post_id}/revisions")
def list_revisions(
    post_id: uuid.UUID,
    db: Db,
    session: CurrentSession,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
) -> list[RevisionSummary]:
    """Published versions, newest first."""
    post, _ = load_post(db, post_id, session.author_id)
    rows = db.execute(
        select(Revision.id, Revision.number, Revision.title, Revision.created_at)
        .where(Revision.post_id == post.id)
        .order_by(Revision.number.desc())
        .limit(limit)
    )
    return [
        RevisionSummary(
            number=row.number,
            title=row.title,
            published_at=row.created_at,
            is_live=row.id == post.live_revision_id,
        )
        for row in rows
    ]


@router.post("/{post_id}/revisions/{number}/restore")
def restore_revision(
    post_id: uuid.UUID,
    number: Annotated[int, Path(ge=1, le=2**31 - 1)],
    request: DraftVersion,
    db: Db,
    session: CurrentSession,
    settings: SettingsDep,
) -> AdminPost:
    """Replace the draft with an older version. Readers see no change until it is published."""
    post, draft = load_for_change(db, post_id, session.author_id, request.version)
    revision = db.scalar(
        select(Revision).where(Revision.post_id == post.id, Revision.number == number)
    )
    if revision is None:
        raise ApiError(404, "not_found", "Revision not found")

    draft.title = revision.title
    draft.description = revision.description
    draft.body_markdown = revision.body_markdown
    draft.tags = [tag.name for tag in tags_for(db, [revision.id])[revision.id]]
    draft.cover_media_id = revision.cover_media_id
    draft.cover_alt = revision.cover_alt
    link_draft_media(db, draft, post.author_id)
    draft.version += 1
    draft.saved_at = datetime.now(UTC)
    record(db, "post.restored", post, settings.owner_github_id)
    db.commit()
    return full_post(db, post, draft, settings.public_url)


def set_featured(
    post_id: uuid.UUID,
    featured: bool,
    db: Session,
    session: CurrentSession,
    settings: SettingsDep,
    website: WebsiteDep,
) -> AdminPost:
    post, draft = load_post(db, post_id, session.author_id, lock=True)
    if featured and not post.live_revision_id:
        raise conflict("not_live", "Only a published post can be featured")
    if post.featured != featured:
        # Clear the old choice first, because only one post may be featured at a time.
        db.execute(update(Post).where(Post.featured).values(featured=False))
        post.featured = featured
        queue_refresh(db)
        record(
            db,
            "post.featured" if featured else "post.unfeatured",
            post,
            settings.owner_github_id,
        )
    db.commit()
    deliver_refreshes(db, website)
    return full_post(db, post, draft, settings.public_url)


@router.post("/{post_id}/feature")
def feature(
    post_id: uuid.UUID,
    db: Db,
    session: CurrentSession,
    settings: SettingsDep,
    website: WebsiteDep,
) -> AdminPost:
    """Show this post first on the homepage, replacing any other featured post."""
    return set_featured(post_id, True, db, session, settings, website)


@router.post("/{post_id}/unfeature")
def unfeature(
    post_id: uuid.UUID,
    db: Db,
    session: CurrentSession,
    settings: SettingsDep,
    website: WebsiteDep,
) -> AdminPost:
    return set_featured(post_id, False, db, session, settings, website)
