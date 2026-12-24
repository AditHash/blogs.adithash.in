"""Public, read-only access to published posts."""

import base64
import re
import uuid
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Query
from pydantic import AfterValidator, BaseModel
from sqlalchemy import Select, func, literal_column, select, tuple_
from sqlalchemy.orm import Session, aliased

from app.db import Db
from app.errors import ApiError
from app.media import MediaInfo
from app.models import SLUG_PATTERN, Media, Post, Revision, RevisionMedia, RevisionTag, Tag
from app.tags import TagLink, tags_for

router = APIRouter(prefix="/posts", tags=["posts"])

WORDS_PER_MINUTE = 220
RELATED_POSTS = 3
# PostgreSQL cannot store or compare the null character.
NO_NULLS = r"^[^\x00]+$"

UtcDatetime = Annotated[datetime, AfterValidator(lambda value: value.astimezone(UTC))]


class Cover(MediaInfo):
    alt: str


class PostSummary(BaseModel):
    slug: str
    title: str
    description: str
    published_at: UtcDatetime
    # Null until the post is published a second time.
    updated_at: UtcDatetime | None
    reading_minutes: int
    tags: list[TagLink]
    cover: Cover | None
    featured: bool


class PostLink(BaseModel):
    slug: str
    title: str


class RelatedPost(PostLink):
    description: str
    published_at: UtcDatetime


class PostDetail(PostSummary):
    body_markdown: str
    # Dimensions of the images in the text, so the page does not jump while they load.
    media: list[MediaInfo]
    previous: PostLink | None
    next: PostLink | None
    related: list[RelatedPost]


class PostPage(BaseModel):
    items: list[PostSummary]
    next_cursor: str | None


def live_posts() -> Select[tuple[Post, Revision]]:
    """The only query public handlers start from. Posts that are not live never match."""
    return select(Post, Revision).join(Revision, Post.live_revision_id == Revision.id)


def reading_minutes(body_markdown: str) -> int:
    return max(1, round(len(body_markdown.split()) / WORDS_PER_MINUTE))


def public_fields(
    post: Post, revision: Revision, tags: list[TagLink], covers: dict[uuid.UUID, Media]
) -> dict:
    cover = covers.get(revision.cover_media_id)
    return {
        "slug": post.slug,
        "title": revision.title,
        "description": revision.description,
        "published_at": post.first_published_at,
        "updated_at": revision.created_at if revision.number > 1 else None,
        "reading_minutes": reading_minutes(revision.body_markdown),
        "tags": tags,
        "cover": cover
        and Cover(id=cover.id, width=cover.width, height=cover.height, alt=revision.cover_alt),
        "featured": post.featured,
    }


def covers_for(db: Session, revisions: list[Revision]) -> dict[uuid.UUID, Media]:
    ids = {revision.cover_media_id for revision in revisions if revision.cover_media_id}
    if not ids:
        return {}
    return {media.id: media for media in db.scalars(select(Media).where(Media.id.in_(ids)))}


def neighbour(db: Session, post: Post, *, newer: bool) -> PostLink | None:
    """The post published just before or just after this one."""
    position = tuple_(Post.first_published_at, Post.id)
    here = tuple_(post.first_published_at, post.id)
    order = (Post.first_published_at, Post.id)
    query = (
        select(Post.slug, Revision.title)
        .join(Revision, Post.live_revision_id == Revision.id)
        .where(position > here if newer else position < here)
        .order_by(*(order if newer else [column.desc() for column in order]))
        .limit(1)
    )
    row = db.execute(query).one_or_none()
    return PostLink(slug=row.slug, title=row.title) if row else None


def related_posts(db: Session, post: Post) -> list[RelatedPost]:
    """Posts sharing the most topics with this one, newest first when equal."""
    own_tag = aliased(RevisionTag)
    rows = db.execute(
        select(Post.slug, Revision.title, Revision.description, Post.first_published_at)
        .join(Revision, Post.live_revision_id == Revision.id)
        .join(RevisionTag, RevisionTag.revision_id == Revision.id)
        .join(own_tag, own_tag.tag_id == RevisionTag.tag_id)
        .where(own_tag.revision_id == post.live_revision_id, Post.id != post.id)
        .group_by(Post.id, Revision.id)
        .order_by(func.count().desc(), Post.first_published_at.desc())
        .limit(RELATED_POSTS)
    )
    return [
        RelatedPost(slug=slug, title=title, description=description, published_at=published_at)
        for slug, title, description, published_at in rows
    ]


def encode_cursor(post: Post) -> str:
    value = f"{post.first_published_at.astimezone(UTC).isoformat()}|{post.id}"
    return base64.urlsafe_b64encode(value.encode()).decode()


def decode_cursor(cursor: str) -> tuple[datetime, uuid.UUID]:
    try:
        published_at, post_id = base64.urlsafe_b64decode(cursor).decode().split("|")
        return datetime.fromisoformat(published_at).astimezone(UTC), uuid.UUID(post_id)
    except (ValueError, OverflowError):
        raise ApiError(422, "invalid_cursor", "Invalid cursor") from None


@router.get("")
def list_posts(
    db: Db,
    cursor: Annotated[str | None, Query(max_length=200)] = None,
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
    tag: Annotated[str | None, Query(max_length=100, pattern=NO_NULLS)] = None,
    q: Annotated[str | None, Query(max_length=200, pattern=NO_NULLS)] = None,
    featured: bool | None = None,
) -> PostPage:
    """Published posts, newest first. `q` searches titles, descriptions and text."""
    position = tuple_(Post.first_published_at, Post.id)
    query = live_posts().order_by(Post.first_published_at.desc(), Post.id.desc())
    if cursor is not None:
        query = query.where(position < decode_cursor(cursor))

    if tag is not None:
        query = query.where(
            Revision.id.in_(select(RevisionTag.revision_id).join(Tag).where(Tag.slug == tag))
        )

    if q is not None:
        search = func.websearch_to_tsquery(literal_column("'english'::regconfig"), q)
        query = query.where(Revision.search_vector.bool_op("@@")(search))
    if featured is not None:
        query = query.where(Post.featured == featured)

    # One extra row tells us whether another page exists.
    rows = db.execute(query.limit(limit + 1)).all()
    page = rows[:limit]
    tags = tags_for(db, [revision.id for _, revision in page])
    covers = covers_for(db, [revision for _, revision in page])
    return PostPage(
        items=[
            PostSummary(**public_fields(post, revision, tags[revision.id], covers))
            for post, revision in page
        ],
        next_cursor=encode_cursor(page[-1][0]) if len(rows) > limit else None,
    )


@router.get("/{slug}")
def get_post(slug: str, db: Db) -> PostDetail:
    """One published post. Drafts and unknown slugs give the same 404."""
    row = None
    if re.fullmatch(SLUG_PATTERN, slug):
        row = db.execute(live_posts().where(Post.slug == slug)).one_or_none()
    if row is None:
        raise ApiError(404, "not_found", "Post not found")
    post, revision = row
    tags = tags_for(db, [revision.id])[revision.id]
    media = db.scalars(
        select(Media)
        .join(RevisionMedia, RevisionMedia.media_id == Media.id)
        .where(RevisionMedia.revision_id == revision.id)
        .order_by(Media.id)
    )
    return PostDetail(
        **public_fields(post, revision, tags, covers_for(db, [revision])),
        body_markdown=revision.body_markdown,
        media=[MediaInfo(id=item.id, width=item.width, height=item.height) for item in media],
        previous=neighbour(db, post, newer=False),
        next=neighbour(db, post, newer=True),
        related=related_posts(db, post),
    )
