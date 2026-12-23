"""Topics, taken from the live revision of each published post."""

import re
import unicodedata
import uuid
from collections import defaultdict

from fastapi import APIRouter
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.db import Db
from app.models import Post, Revision, RevisionTag, Tag

router = APIRouter(prefix="/tags", tags=["tags"])


class TagLink(BaseModel):
    name: str
    slug: str


class TagCount(TagLink):
    post_count: int


def tag_slug(name: str) -> str:
    """The tag's URL. "AI agents" becomes "ai-agents", and C, C++ and C# stay distinct."""
    text = unicodedata.normalize("NFKC", name).casefold()
    text = text.replace("+", "p").replace("#", "sharp")
    # Keep letters, marks and numbers. Marks include vowel signs in scripts like Bengali.
    text = "".join(char if unicodedata.category(char)[0] in "LMN" else "-" for char in text)
    return re.sub("-+", "-", text).strip("-")


def attach_tags(db: Session, revision: Revision, names: list[str]) -> None:
    """Link tags to a revision, creating new ones. The latest spelling of a name wins."""
    if not names:
        return
    positions = {tag_slug(name): position for position, name in enumerate(names)}
    # A fixed order stops two simultaneous publishes from waiting on each other.
    rows = sorted(({"slug": tag_slug(name), "name": name} for name in names), key=lambda r: r["slug"])
    statement = insert(Tag).values(rows)
    statement = statement.on_conflict_do_update(
        index_elements=[Tag.slug], set_={"name": statement.excluded.name}
    ).returning(Tag.id, Tag.slug)
    db.add_all(
        RevisionTag(revision_id=revision.id, tag_id=tag_id, position=positions[slug])
        for tag_id, slug in db.execute(statement).all()
    )


def tags_for(db: Session, revision_ids: list[uuid.UUID]) -> dict[uuid.UUID, list[TagLink]]:
    """Tags for several revisions in one query, in the order the author chose."""
    rows = db.execute(
        select(RevisionTag.revision_id, Tag.name, Tag.slug)
        .join(Tag, Tag.id == RevisionTag.tag_id)
        .where(RevisionTag.revision_id.in_(revision_ids))
        .order_by(RevisionTag.position)
    )
    tags = defaultdict(list)
    for revision_id, name, slug in rows:
        tags[revision_id].append(TagLink(name=name, slug=slug))
    return tags


@router.get("")
def list_tags(db: Db) -> list[TagCount]:
    """Topics with at least one published post, most used first."""
    post_count = func.count().label("post_count")
    rows = db.execute(
        select(Tag.name, Tag.slug, post_count)
        .join(RevisionTag, RevisionTag.tag_id == Tag.id)
        .join(Post, Post.live_revision_id == RevisionTag.revision_id)
        .group_by(Tag.id)
        .order_by(post_count.desc(), Tag.name)
        .limit(500)
    )
    return [TagCount(name=name, slug=slug, post_count=count) for name, slug, count in rows]
