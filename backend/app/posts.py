"""Public, read-only access to published posts."""

import base64
import re
import uuid
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query
from pydantic import AfterValidator, BaseModel
from sqlalchemy import Select, select, tuple_

from app.db import Db
from app.models import SLUG_PATTERN, Post, Revision, RevisionTag, Tag
from app.tags import TagLink, tags_for

router = APIRouter(prefix="/posts", tags=["posts"])

WORDS_PER_MINUTE = 220

UtcDatetime = Annotated[datetime, AfterValidator(lambda value: value.astimezone(UTC))]


class PostSummary(BaseModel):
    slug: str
    title: str
    description: str
    published_at: UtcDatetime
    # Null until the post is published a second time.
    updated_at: UtcDatetime | None
    reading_minutes: int
    tags: list[TagLink]


class PostDetail(PostSummary):
    body_markdown: str


class PostPage(BaseModel):
    items: list[PostSummary]
    next_cursor: str | None


def live_posts() -> Select[tuple[Post, Revision]]:
    """The only query public handlers start from. Posts that are not live never match."""
    return select(Post, Revision).join(Revision, Post.live_revision_id == Revision.id)


def public_fields(post: Post, revision: Revision, tags: list[TagLink]) -> dict:
    words = len(revision.body_markdown.split())
    return {
        "slug": post.slug,
        "title": revision.title,
        "description": revision.description,
        "published_at": post.first_published_at,
        "updated_at": revision.created_at if revision.number > 1 else None,
        "reading_minutes": max(1, round(words / WORDS_PER_MINUTE)),
        "tags": tags,
    }


def encode_cursor(post: Post) -> str:
    value = f"{post.first_published_at.astimezone(UTC).isoformat()}|{post.id}"
    return base64.urlsafe_b64encode(value.encode()).decode()


def decode_cursor(cursor: str) -> tuple[datetime, uuid.UUID]:
    try:
        published_at, post_id = base64.urlsafe_b64decode(cursor).decode().split("|")
        return datetime.fromisoformat(published_at).astimezone(UTC), uuid.UUID(post_id)
    except (ValueError, OverflowError):
        raise HTTPException(status_code=422, detail="Invalid cursor") from None


@router.get("")
def list_posts(
    db: Db,
    cursor: Annotated[str | None, Query(max_length=200)] = None,
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
    tag: Annotated[str | None, Query(max_length=100, pattern=r"^[^\x00]+$")] = None,
) -> PostPage:
    """Published posts, newest first, optionally for one topic."""
    position = tuple_(Post.first_published_at, Post.id)
    query = live_posts().order_by(Post.first_published_at.desc(), Post.id.desc())
    if cursor is not None:
        query = query.where(position < decode_cursor(cursor))

    if tag is not None:
        query = query.where(
            Revision.id.in_(select(RevisionTag.revision_id).join(Tag).where(Tag.slug == tag))
        )

    # One extra row tells us whether another page exists.
    rows = db.execute(query.limit(limit + 1)).all()
    page = rows[:limit]
    tags = tags_for(db, [revision.id for _, revision in page])
    return PostPage(
        items=[
            PostSummary(**public_fields(post, revision, tags[revision.id]))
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
        raise HTTPException(status_code=404, detail="Post not found")
    post, revision = row
    tags = tags_for(db, [revision.id])[revision.id]
    return PostDetail(
        **public_fields(post, revision, tags), body_markdown=revision.body_markdown
    )
