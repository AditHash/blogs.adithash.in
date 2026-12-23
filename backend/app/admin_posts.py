"""Private endpoints for writing posts. Only the signed-in owner can reach them."""

import uuid
from datetime import UTC, datetime, timedelta
from enum import StrEnum
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import AfterValidator, BaseModel, ConfigDict, Field, StringConstraints
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth import CurrentSession, SettingsDep, require_session
from app.db import Db
from app.models import SLUG_PATTERN, AuditLog, Draft, Post, Revision
from app.posts import UtcDatetime

# The router checks the session, so a new endpoint here cannot forget to.
router = APIRouter(
    prefix="/admin/posts", tags=["admin posts"], dependencies=[Depends(require_session)]
)

# Autosave runs constantly, so log the start of an editing spell, not each save.
EDIT_LOG_INTERVAL = timedelta(hours=1)


def reject_null_characters(value: str) -> str:
    if "\x00" in value:
        raise ValueError("Null characters are not allowed")
    return value


def remove_repeated_tags(tags: list[str]) -> list[str]:
    """Keep the first spelling, so "Python" and "python" are one tag."""
    unique: dict[str, str] = {}
    for tag in tags:
        unique.setdefault(tag.casefold(), tag)
    return list(unique.values())


def text_field(**limits) -> type[str]:
    return Annotated[str, StringConstraints(**limits), AfterValidator(reject_null_characters)]


Title = text_field(max_length=200, strip_whitespace=True)
Description = text_field(max_length=500, strip_whitespace=True)
Body = text_field(max_length=500_000)
Tag = text_field(min_length=1, max_length=50, strip_whitespace=True)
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


class PostChanges(NewPost):
    """Only the fields that are sent get changed."""

    # The version the editor started from.
    version: int


class Status(StrEnum):
    DRAFT = "draft"
    PUBLISHED = "published"
    UNPUBLISHED_CHANGES = "unpublished_changes"
    ARCHIVED = "archived"


class AdminPostSummary(BaseModel):
    id: uuid.UUID
    slug: str | None
    title: str
    status: Status
    saved_at: UtcDatetime
    first_published_at: UtcDatetime | None
    live_url: str | None


class AdminPost(AdminPostSummary):
    slug_locked: bool
    description: str
    body_markdown: str
    tags: list[str]
    version: int


class AdminPostPage(BaseModel):
    items: list[AdminPostSummary]
    next_offset: int | None


def conflict(code: str, message: str, **details) -> HTTPException:
    """A 409 whose code tells the dashboard what to show."""
    return HTTPException(status_code=409, detail={"code": code, "message": message, **details})


def status_of(post: Post, draft_version: int, live_version: int | None) -> Status:
    if post.archived_at:
        return Status.ARCHIVED
    if post.live_revision_id is None:
        return Status.DRAFT
    return Status.PUBLISHED if draft_version == live_version else Status.UNPUBLISHED_CHANGES


def summary_fields(
    post: Post, title: str, version: int, saved_at: datetime, live_version: int | None, site: str
) -> dict:
    return {
        "id": post.id,
        "slug": post.slug,
        "title": title,
        "status": status_of(post, version, live_version),
        "saved_at": saved_at,
        "first_published_at": post.first_published_at,
        "live_url": f"{site}/posts/{post.slug}" if post.live_revision_id else None,
    }


def full_post(db: Session, post: Post, draft: Draft, site: str) -> AdminPost:
    live_version = db.scalar(
        select(Revision.draft_version).where(Revision.id == post.live_revision_id)
    )
    return AdminPost(
        **summary_fields(post, draft.title, draft.version, draft.saved_at, live_version, site),
        slug_locked=post.first_published_at is not None,
        description=draft.description,
        body_markdown=draft.body_markdown,
        tags=draft.tags,
        version=draft.version,
    )


def load_post(
    db: Session, post_id: uuid.UUID, author_id: uuid.UUID, *, lock: bool = False
) -> tuple[Post, Draft]:
    """Load a post and its draft. Anything that changes either must lock the post."""
    query = select(Post).where(Post.id == post_id, Post.author_id == author_id)
    post = db.scalar(query.with_for_update() if lock else query)
    if post is None:
        raise HTTPException(status_code=404, detail="Post not found")
    # Read after the lock is held, so this is never a copy from before another save.
    draft = db.scalars(
        select(Draft).where(Draft.post_id == post.id).execution_options(populate_existing=True)
    ).one()
    return post, draft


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
) -> AdminPostPage:
    """All of the owner's posts, most recently saved first."""
    # Columns are listed so that long article bodies are not loaded.
    rows = db.execute(
        select(Post, Draft.title, Draft.version, Draft.saved_at, Revision.draft_version)
        .join(Draft, Draft.post_id == Post.id)
        .outerjoin(Revision, Revision.id == Post.live_revision_id)
        .where(Post.author_id == session.author_id)
        .order_by(Draft.saved_at.desc(), Post.id)
        .limit(limit + 1)
        .offset(offset)
    ).all()
    return AdminPostPage(
        items=[AdminPostSummary(**summary_fields(*row, settings.public_url)) for row in rows[:limit]],
        next_offset=offset + limit if len(rows) > limit else None,
    )


@router.post("", status_code=201)
def create_post(
    new: NewPost, db: Db, session: CurrentSession, settings: SettingsDep
) -> AdminPost:
    post = Post(author_id=session.author_id, slug=new.slug)
    db.add(post)
    save(db)
    draft = Draft(post_id=post.id, version=1, **new.model_dump(exclude={"slug"}))
    db.add(draft)
    db.add(
        AuditLog(
            event="post.created", actor_github_id=settings.owner_github_id, target_id=post.id
        )
    )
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
    post, draft = load_post(db, post_id, session.author_id, lock=True)
    if changes.version != draft.version:
        raise conflict(
            "stale_draft",
            "This draft was saved somewhere else",
            current_version=draft.version,
        )

    fields = changes.model_dump(exclude_unset=True, exclude={"version"})
    if "slug" in fields:
        slug = fields.pop("slug")
        if slug != post.slug and post.first_published_at:
            raise conflict("slug_locked", "The URL cannot change after a post is published")
        post.slug = slug
    for name, value in fields.items():
        setattr(draft, name, value)

    now = datetime.now(UTC)
    if now - draft.saved_at > EDIT_LOG_INTERVAL:
        db.add(
            AuditLog(
                event="post.edited", actor_github_id=settings.owner_github_id, target_id=post.id
            )
        )
    draft.version += 1
    draft.saved_at = now
    save(db)
    db.commit()
    return full_post(db, post, draft, settings.public_url)
