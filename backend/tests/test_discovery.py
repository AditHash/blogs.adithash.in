"""Search, featured posts, neighbours, page refreshes, maintenance and errors."""

from datetime import UTC, datetime, timedelta

import pytest
from helpers import POSTS, act, create, link
from sqlalchemy import select
from sqlalchemy.exc import OperationalError

from app.auth import LOGINS_PER_WINDOW
from app.db import get_db
from app.main import MAX_BODY_BYTES, app
from app.models import CacheRefresh, Post

CRON = {"Authorization": "Bearer " + "c" * 32}


def publish(owner, slug, **fields):
    return act(owner, create(owner, slug, **fields), "publish")


def found(client, **params):
    return [item["slug"] for item in client.get("/api/v1/posts", params=params).json()["items"]]


def test_search_finds_published_text_only(owner, client):
    publish(owner, "one", title="Vector databases")
    publish(owner, "two", body="How we index an embedding quickly")
    create(owner, "three", title="Secret vector draft")

    assert found(client, q="database") == ["one"]  # Matches other forms of a word.
    assert found(client, q="indexing embeddings") == ["two"]
    assert found(client, q="secret") == []
    assert found(client, q='"unbalanced & | ! (') == []
    assert found(client, q="' OR 1=1 --") == []


def test_admin_search_and_filters(owner):
    publish(owner, "one", title="100% coverage")
    create(owner, "two", title="Draft notes")
    page = owner.get(POSTS, params={"status": "draft"}).json()
    assert [item["title"] for item in page["items"]] == ["Draft notes"]
    assert page["counts"] == {
        "draft": 1,
        "published": 1,
        "unpublished_changes": 0,
        "archived": 0,
    }
    matches = owner.get(POSTS, params={"q": "0%"}).json()["items"]
    assert [item["title"] for item in matches] == ["100% coverage"]


def test_only_one_post_is_featured(owner, client):
    one, two = publish(owner, "one"), publish(owner, "two")
    act(owner, one, "feature")
    assert found(client, featured=True) == ["one"]
    assert act(owner, two, "feature")["featured"] is True
    assert found(client, featured=True) == ["two"]
    act(owner, two, "unpublish")
    assert found(client, featured=True) == []

    draft = create(owner, "three")
    response = owner.post(f"{POSTS}/{draft['id']}/feature")
    assert response.json()["error"]["code"] == "not_live"


def test_neighbours_and_related_posts(owner, client, db):
    for day, (slug, tags) in enumerate(
        {"a": ["AI", "Python"], "b": ["Rust"], "c": ["AI", "Python"], "d": ["AI"]}.items()
    ):
        publish(owner, slug, tags=tags)
        post = db.scalars(select(Post).where(Post.slug == slug)).one()
        post.first_published_at = datetime(2026, 1, 1 + day, tzinfo=UTC)
        db.commit()
    create(owner, "hidden", tags=["AI", "Python"])

    article = client.get("/api/v1/posts/c").json()
    assert article["previous"]["slug"] == "b"
    assert article["next"]["slug"] == "d"
    assert [item["slug"] for item in article["related"]] == ["a", "d"]
    assert client.get("/api/v1/posts/a").json()["previous"] is None


def test_every_public_change_refreshes_the_website(owner, website, image):
    post = create(owner, "hello", link(image))
    assert website.refreshed == []  # Drafts are not on any public page.

    act(owner, post, "publish")
    act(owner, post, "publish")
    assert website.refreshed == [["content", f"media:{image}"]]

    act(owner, post, "feature")
    act(owner, post, "unpublish")
    act(owner, post, "archive")
    assert website.refreshed[1:] == [["content"], ["content", f"media:{image}"]]


def test_failed_refresh_is_kept_and_retried(owner, website, db, client):
    website.online = False
    post = publish(owner, "hello")
    assert post["status"] == "published"
    assert post["refresh_pending"] is True
    assert owner.get(POSTS).json()["refresh_pending"] is True
    assert owner.post("/api/v1/admin/cache/refresh").json() == {"refresh_pending": True}
    assert db.scalars(select(CacheRefresh.attempts)).one() == 2

    website.online = True
    report = client.get("/api/v1/internal/maintenance", headers=CRON)
    assert report.json() == {"pending_refreshes": 0, "removed_images": 0}
    assert website.refreshed == [["content"]]
    assert owner.get(POSTS).json()["refresh_pending"] is False


@pytest.mark.parametrize("header", ["", "Bearer ", "Bearer wrong", "Bearer é"])
def test_maintenance_needs_its_secret(client, header):
    headers = {"Authorization": header.encode()}
    assert client.get("/api/v1/internal/maintenance", headers=headers).status_code == 401


def test_sign_in_attempts_are_limited(client):
    statuses = [client.get("/api/v1/auth/github").status_code for _ in range(LOGINS_PER_WINDOW)]
    assert set(statuses) == {303}
    refused = client.get("/api/v1/auth/github")
    assert refused.status_code == 429
    assert 0 < int(refused.headers["retry-after"]) <= timedelta(minutes=10).total_seconds() + 1


def test_activity_names_the_post(owner):
    create(owner, "hello", title="My post")
    latest = owner.get("/api/v1/admin/activity").json()[0]
    assert (latest["event"], latest["post_title"]) == ("post.created", "My post")


def test_errors_share_one_shape_without_echoing_input(owner, client):
    for response in (
        client.get("/api/v1/nothing-here"),
        client.delete("/api/v1/posts"),
        client.get("/api/v1/posts/unknown"),
        client.get("/api/v1/auth/me"),
        owner.post(POSTS, json={"title": "private " * 100}),
    ):
        assert set(response.json()) == {"error"}
        assert set(response.json()["error"]) == {"code", "message", "details"}
        assert "private private" not in response.text


def test_large_requests_are_refused(owner):
    # FastAPI refuses these itself, so the answer is plain text.
    assert owner.post(POSTS, content=b"x" * (MAX_BODY_BYTES + 1)).status_code == 413


def test_database_outage_is_temporary_not_missing(client):
    def broken():
        raise OperationalError("SELECT secret", {}, Exception("host=secret"))

    app.dependency_overrides[get_db] = broken
    response = client.get("/api/v1/posts/hello")
    assert response.status_code == 503
    assert response.headers["retry-after"] == "5"
    assert "secret" not in response.text


def test_crash_reveals_nothing(client):
    def crash():
        raise RuntimeError("secret detail")

    app.dependency_overrides[get_db] = crash
    response = client.get("/api/v1/posts")
    assert response.status_code == 500
    assert response.json()["error"]["code"] == "internal_error"
    assert "secret" not in response.text


def test_other_sites_cannot_read_responses(client):
    response = client.get("/api/v1/posts", headers={"Origin": "https://evil.test"})
    assert "access-control-allow-origin" not in response.headers
