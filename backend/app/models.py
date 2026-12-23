import uuid
from datetime import datetime

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    Computed,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    MetaData,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB, TSVECTOR
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

# Lowercase words joined by single hyphens.
SLUG_PATTERN = "^[a-z0-9]+(-[a-z0-9]+)*$"


class Base(DeclarativeBase):
    # Predictable constraint names, so later migrations can refer to them.
    metadata = MetaData(
        naming_convention={
            "ix": "ix_%(table_name)s_%(column_0_N_name)s",
            "uq": "uq_%(table_name)s_%(column_0_N_name)s",
            "ck": "ck_%(table_name)s_%(constraint_name)s",
            "fk": "fk_%(table_name)s_%(column_0_N_name)s_%(referred_table_name)s",
            "pk": "pk_%(table_name)s",
        }
    )
    # Every timestamp is timezone-aware.
    type_annotation_map = {datetime: DateTime(timezone=True), str: Text}


class Author(Base):
    __tablename__ = "authors"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=func.gen_random_uuid())
    # GitHub usernames can change hands. The numeric ID cannot.
    github_id: Mapped[int] = mapped_column(BigInteger, unique=True)
    display_name: Mapped[str]
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())


class Post(Base):
    """A post's identity and URL. Its readable content lives in revisions."""

    __tablename__ = "posts"
    __table_args__ = (
        # Including the post ID stops a post from pointing at another post's revision.
        ForeignKeyConstraint(
            ["live_revision_id", "id"],
            ["revisions.id", "revisions.post_id"],
            name="fk_posts_live_revision",
            use_alter=True,
        ),
        CheckConstraint(f"slug ~ '{SLUG_PATTERN}'", name="slug_format"),
        CheckConstraint(
            "live_revision_id IS NULL OR first_published_at IS NOT NULL",
            name="live_has_publication_date",
        ),
        CheckConstraint(
            "first_published_at IS NULL OR slug IS NOT NULL",
            name="published_has_slug",
        ),
        CheckConstraint(
            "live_revision_id IS NULL OR archived_at IS NULL",
            name="archived_is_not_live",
        ),
        Index(
            "ix_posts_live_by_date",
            "first_published_at",
            "id",
            postgresql_where=text("live_revision_id IS NOT NULL"),
        ),
        # At most one post can be featured.
        Index("ix_posts_featured", "featured", unique=True, postgresql_where=text("featured")),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=func.gen_random_uuid())
    author_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("authors.id"), index=True)
    # A new draft may not have a URL yet. It is fixed once the post has been published.
    slug: Mapped[str | None] = mapped_column(unique=True)
    # Null means readers cannot see the post.
    live_revision_id: Mapped[uuid.UUID | None]
    first_published_at: Mapped[datetime | None]
    archived_at: Mapped[datetime | None]
    featured: Mapped[bool] = mapped_column(server_default=text("false"), default=False)
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())


class Revision(Base):
    """A snapshot of a post, taken when it is published and never edited afterwards."""

    __tablename__ = "revisions"
    __table_args__ = (
        UniqueConstraint("post_id", "number"),
        # Publishing the same draft version twice must not create two revisions.
        UniqueConstraint("post_id", "draft_version"),
        # The target of the posts.live_revision_id foreign key.
        UniqueConstraint("id", "post_id"),
        CheckConstraint("number > 0", name="number_positive"),
        Index("ix_revisions_search_vector", "search_vector", postgresql_using="gin"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=func.gen_random_uuid())
    post_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("posts.id"))
    number: Mapped[int]
    title: Mapped[str]
    description: Mapped[str]
    body_markdown: Mapped[str]
    cover_media_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("media.id"))
    cover_alt: Mapped[str] = mapped_column(server_default="", default="")
    # The draft version this was copied from.
    draft_version: Mapped[int]
    # Maintained by PostgreSQL. The body is cut because a search entry has a size limit.
    search_vector: Mapped[str] = mapped_column(
        TSVECTOR,
        Computed(
            "setweight(to_tsvector('english'::regconfig, title), 'A') || "
            "setweight(to_tsvector('english'::regconfig, description), 'B') || "
            "to_tsvector('english'::regconfig, left(body_markdown, 200000))",
            persisted=True,
        ),
        deferred=True,
    )
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())


class Tag(Base):
    __tablename__ = "tags"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=func.gen_random_uuid())
    slug: Mapped[str] = mapped_column(unique=True)
    name: Mapped[str]


class RevisionTag(Base):
    """Tags belong to a revision, so draft tags stay private until published."""

    __tablename__ = "revision_tags"

    revision_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("revisions.id"), primary_key=True)
    tag_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("tags.id"), primary_key=True, index=True)
    position: Mapped[int]


class Draft(Base):
    """The private, editable copy of a post. Every post has exactly one."""

    __tablename__ = "drafts"
    __table_args__ = (CheckConstraint("version > 0", name="version_positive"),)

    post_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("posts.id"), primary_key=True)
    title: Mapped[str]
    description: Mapped[str]
    body_markdown: Mapped[str]
    tags: Mapped[list[str]] = mapped_column(ARRAY(Text))
    cover_media_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("media.id"))
    cover_alt: Mapped[str] = mapped_column(server_default="", default="")
    # Goes up by one on every save, so an outdated tab can be detected.
    version: Mapped[int]
    saved_at: Mapped[datetime] = mapped_column(server_default=func.now(), index=True)


class Media(Base):
    """An uploaded image. The files are in storage, and only their details are here."""

    __tablename__ = "media"
    __table_args__ = (
        CheckConstraint("status IN ('pending', 'ready', 'failed')", name="known_status"),
        CheckConstraint(
            "status <> 'ready' OR (coalesce(width, 0) > 0 AND coalesce(height, 0) > 0)",
            name="ready_has_dimensions",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=func.gen_random_uuid())
    author_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("authors.id"), index=True)
    status: Mapped[str]
    # Whether the original upload may still be in storage.
    staged: Mapped[bool]
    width: Mapped[int | None]
    height: Mapped[int | None]
    # {size: {"key", "content_type"}}
    variants: Mapped[dict] = mapped_column(JSONB, server_default=text("'{}'"), default=dict)
    created_at: Mapped[datetime] = mapped_column(server_default=func.now(), index=True)


class DraftMedia(Base):
    """Images used by a draft, so they are not cleaned up."""

    __tablename__ = "draft_media"

    post_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("posts.id"), primary_key=True)
    media_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("media.id"), primary_key=True, index=True
    )


class RevisionMedia(Base):
    """Images used by a published version. An image is public while such a version is live."""

    __tablename__ = "revision_media"

    revision_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("revisions.id"), primary_key=True)
    media_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("media.id"), primary_key=True, index=True
    )


class CacheRefresh(Base):
    """A request to rebuild cached public pages, kept until the website confirms it."""

    __tablename__ = "cache_refreshes"
    __table_args__ = (
        Index(
            "ix_cache_refreshes_waiting",
            "created_at",
            postgresql_where=text("completed_at IS NULL"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=func.gen_random_uuid())
    tags: Mapped[list[str]] = mapped_column(ARRAY(Text))
    attempts: Mapped[int] = mapped_column(server_default="0", default=0)
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())
    next_attempt_at: Mapped[datetime] = mapped_column(server_default=func.now())
    completed_at: Mapped[datetime | None]


class RateLimit(Base):
    __tablename__ = "rate_limits"

    key: Mapped[str] = mapped_column(primary_key=True)
    window_start: Mapped[datetime] = mapped_column(primary_key=True)
    count: Mapped[int]


class LoginAttempt(Base):
    """A sign-in waiting for GitHub to send the browser back. Deleted on first use."""

    __tablename__ = "login_attempts"

    state_hash: Mapped[str] = mapped_column(primary_key=True)
    code_verifier: Mapped[str]
    expires_at: Mapped[datetime] = mapped_column(index=True)


class AuthorSession(Base):
    """A signed-in browser. Only a hash is stored, so a leaked table cannot sign anyone in."""

    __tablename__ = "sessions"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=func.gen_random_uuid())
    author_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("authors.id"), index=True)
    token_hash: Mapped[str] = mapped_column(unique=True)
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())
    last_seen_at: Mapped[datetime] = mapped_column(server_default=func.now())
    expires_at: Mapped[datetime]
    revoked_at: Mapped[datetime | None]


class AuditLog(Base):
    """Who did what, and when. Never holds tokens, cookies or article text."""

    __tablename__ = "audit_logs"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=func.gen_random_uuid())
    event: Mapped[str]
    # A GitHub ID, because refused visitors have no author record.
    actor_github_id: Mapped[int] = mapped_column(BigInteger)
    target_id: Mapped[uuid.UUID | None]
    created_at: Mapped[datetime] = mapped_column(server_default=func.now(), index=True)
