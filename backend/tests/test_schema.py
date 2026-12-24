from datetime import UTC, datetime

import pytest
from alembic import command
from sqlalchemy.exc import IntegrityError

from app.models import Post, Revision

NOW = datetime(2026, 1, 1, tzinfo=UTC)


def add_post(db, author, slug):
    post = Post(author_id=author.id, slug=slug)
    db.add(post)
    db.flush()
    return post


def add_revision(db, post, number=1, draft_version=1):
    revision = Revision(
        post_id=post.id,
        number=number,
        title="Title",
        description="Summary",
        body_markdown="Body",
        draft_version=draft_version,
    )
    db.add(revision)
    db.flush()
    return revision


def assert_rejected(db, constraint):
    with pytest.raises(IntegrityError) as error:
        db.flush()
    assert error.value.orig.diag.constraint_name == constraint


def test_models_match_migrations(engine, alembic_config):
    command.check(alembic_config)


def test_post_can_go_live_with_its_own_revision(db, author):
    post = add_post(db, author, "first-post")
    post.live_revision_id = add_revision(db, post).id
    post.first_published_at = NOW
    db.flush()


def test_post_cannot_show_another_posts_revision(db, author):
    post = add_post(db, author, "first-post")
    other = add_post(db, author, "second-post")
    post.live_revision_id = add_revision(db, other).id
    post.first_published_at = NOW
    assert_rejected(db, "fk_posts_live_revision")


def test_live_post_needs_a_publication_date(db, author):
    post = add_post(db, author, "first-post")
    post.live_revision_id = add_revision(db, post).id
    assert_rejected(db, "ck_posts_live_has_publication_date")


def test_archived_post_cannot_be_live(db, author):
    post = add_post(db, author, "first-post")
    post.live_revision_id = add_revision(db, post).id
    post.first_published_at = post.archived_at = NOW
    assert_rejected(db, "ck_posts_archived_is_not_live")


def test_slugs_are_unique(db, author):
    add_post(db, author, "first-post")
    db.add(Post(author_id=author.id, slug="first-post"))
    assert_rejected(db, "uq_posts_slug")


@pytest.mark.parametrize("slug", ["", "Upper-Case", "two words", "-leading", "a--b", "a/b"])
def test_malformed_slugs_are_rejected(db, author, slug):
    db.add(Post(author_id=author.id, slug=slug))
    assert_rejected(db, "ck_posts_slug_format")


def test_revision_numbers_are_unique_per_post(db, author):
    post = add_post(db, author, "first-post")
    add_revision(db, post)
    with pytest.raises(IntegrityError, match="uq_revisions_post_id_number"):
        add_revision(db, post, draft_version=2)


def test_draft_version_is_published_once(db, author):
    post = add_post(db, author, "first-post")
    add_revision(db, post)
    with pytest.raises(IntegrityError, match="uq_revisions_post_id_draft_version"):
        add_revision(db, post, number=2)


def test_published_post_needs_a_slug(db, author):
    db.add(Post(author_id=author.id, first_published_at=NOW))
    assert_rejected(db, "ck_posts_published_has_slug")
