from datetime import UTC, datetime, timedelta

import pytest

from app.models import Post, Revision
from scripts.seed_sample import seed

DAY_ONE = datetime(2026, 1, 1, tzinfo=UTC)


@pytest.fixture
def publish(db, author):
    def _publish(slug, published_at=DAY_ONE, **content):
        post = Post(author_id=author.id, slug=slug)
        db.add(post)
        db.flush()
        add_revision(db, post, 1, published_at, **content)
        post.first_published_at = published_at
        db.flush()
        return post

    return _publish


def add_revision(db, post, number, created_at=DAY_ONE, live=True, **content):
    fields = {"title": "Title", "description": "Summary", "body_markdown": "Body", "draft_version": number}
    fields |= content
    revision = Revision(post_id=post.id, number=number, created_at=created_at, **fields)
    db.add(revision)
    db.flush()
    if live:
        post.live_revision_id = revision.id
    return revision


def slugs(response):
    return [item["slug"] for item in response.json()["items"]]


def test_empty_list(client):
    response = client.get("/api/v1/posts")
    assert response.status_code == 200
    assert response.json() == {"items": [], "next_cursor": None}


def test_published_post_is_readable(client, publish):
    publish("hello", title="Hello", description="First", body_markdown="word " * 660)

    summary = {
        "slug": "hello",
        "title": "Hello",
        "description": "First",
        "published_at": "2026-01-01T00:00:00Z",
        "updated_at": None,
        "reading_minutes": 3,
        "tags": [],
        "cover": None,
        "featured": False,
    }
    assert client.get("/api/v1/posts").json()["items"] == [summary]
    assert client.get("/api/v1/posts/hello").json() == summary | {
        "body_markdown": "word " * 660,
        "media": [],
        "previous": None,
        "next": None,
        "related": [],
    }


def test_unpublished_post_looks_like_a_missing_one(client, db, author):
    post = Post(author_id=author.id, slug="secret", first_published_at=DAY_ONE)
    db.add(post)
    db.flush()
    add_revision(db, post, 1, live=False, title="Private")

    hidden = client.get("/api/v1/posts/secret")
    missing = client.get("/api/v1/posts/never-existed")

    assert hidden.status_code == missing.status_code == 404
    assert hidden.json() == missing.json()
    assert slugs(client.get("/api/v1/posts")) == []


def test_readers_only_see_the_live_revision(client, db, publish):
    post = publish("hello", title="Live")
    add_revision(db, post, 2, live=False, title="Not live yet")

    assert client.get("/api/v1/posts/hello").json()["title"] == "Live"
    assert [item["title"] for item in client.get("/api/v1/posts").json()["items"]] == ["Live"]


def test_update_keeps_the_original_publication_date(client, db, publish):
    post = publish("hello")
    add_revision(db, post, 2, DAY_ONE + timedelta(days=5), title="Better")
    db.flush()

    body = client.get("/api/v1/posts/hello").json()
    assert body["title"] == "Better"
    assert body["published_at"] == "2026-01-01T00:00:00Z"
    assert body["updated_at"] == "2026-01-06T00:00:00Z"


def test_pages_are_newest_first_without_gaps_or_repeats(client, publish):
    # Three posts share a date, so paging must fall back to the ID.
    for number, day in enumerate([0, 1, 1, 1, 2]):
        publish(f"post-{number}", DAY_ONE + timedelta(days=day))

    seen, cursor = [], None
    while True:
        params = {"limit": 2} | ({"cursor": cursor} if cursor else {})
        response = client.get("/api/v1/posts", params=params)
        seen += slugs(response)
        cursor = response.json()["next_cursor"]
        if cursor is None:
            break

    assert len(seen) == 5
    assert set(seen) == {f"post-{number}" for number in range(5)}
    assert seen[0] == "post-4"
    assert seen[-1] == "post-0"


@pytest.mark.parametrize(
    "query", ["limit=0", "limit=51", "limit=x", "cursor=nonsense", "cursor=%00", "cursor=", "cursor=%C3%A9", "tag=%00", "tag=", "q=%00"]
)
def test_bad_list_parameters_are_rejected(client, query):
    assert client.get(f"/api/v1/posts?{query}").status_code == 422


@pytest.mark.parametrize("slug", ["%00", "UPPER", "a%27%20OR%201=1", "hello%0A"])
def test_malformed_slugs_are_not_found(client, publish, slug):
    publish("hello")
    assert client.get(f"/api/v1/posts/{slug}").status_code == 404


def test_sample_post_is_created_once(client, db):
    assert seed(db) is True
    db.flush()
    assert seed(db) is False
    assert "## Code" in client.get("/api/v1/posts/sample-post").json()["body_markdown"]
