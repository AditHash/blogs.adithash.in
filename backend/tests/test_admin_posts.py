import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select

from app.main import app
from app.models import AuditLog, Author, Draft, Post, Revision

URL = "/api/v1/admin/posts"

ADMIN_ENDPOINTS = [
    (method.upper(), path.replace("{post_id}", str(uuid.uuid4())))
    for path, methods in app.openapi()["paths"].items()
    if "/admin" in path
    for method in methods
]


def create(owner, **fields):
    response = owner.post(URL, json=fields)
    assert response.status_code == 201, response.text
    return response.json()


def save(owner, post, **fields):
    return owner.patch(f"{URL}/{post['id']}", json={"version": post["version"]} | fields)


def put_live(db, post):
    """Publish directly in the database, standing in for the publish endpoint."""
    row = db.get_one(Post, uuid.UUID(post["id"]))
    draft = db.get_one(Draft, row.id)
    revision = Revision(
        post_id=row.id,
        number=1,
        title=draft.title,
        description=draft.description,
        body_markdown=draft.body_markdown,
        draft_version=draft.version,
    )
    db.add(revision)
    db.flush()
    row.live_revision_id = revision.id
    row.first_published_at = datetime.now(UTC)
    db.flush()


@pytest.mark.parametrize(("method", "url"), ADMIN_ENDPOINTS)
def test_every_admin_endpoint_needs_a_session(client, method, url):
    response = client.request(method, url)
    assert response.status_code == 401
    assert response.headers["cache-control"] == "no-store"


@pytest.mark.parametrize(("method", "url"), [e for e in ADMIN_ENDPOINTS if e[0] != "GET"])
def test_every_admin_write_needs_csrf_proof(owner, method, url):
    del owner.headers["X-CSRF-Token"]
    assert owner.request(method, url).status_code == 403


def test_draft_can_start_empty(owner):
    post = create(owner)
    assert post["status"] == "draft"
    assert post["version"] == 1
    assert post["slug"] is post["live_url"] is None
    assert post["title"] == post["body_markdown"] == ""


def test_saved_draft_can_be_reopened(owner):
    post = create(owner, title="First")
    fields = {"slug": "first", "description": "About", "body_markdown": "# Hi\n", "tags": ["AI"]}
    saved = save(owner, post, **fields)

    assert saved.status_code == 200
    assert saved.json()["version"] == 2
    reopened = owner.get(f"{URL}/{post['id']}").json()
    assert reopened == saved.json()
    assert reopened.items() >= ({"title": "First"} | fields).items()


def test_second_tab_cannot_overwrite_the_first(owner):
    post = create(owner, title="Original")
    assert save(owner, post, title="Tab one").status_code == 200

    stale = save(owner, post, title="Tab two")
    assert stale.status_code == 409
    assert stale.json()["detail"]["code"] == "stale_draft"
    assert stale.json()["detail"]["current_version"] == 2
    assert owner.get(f"{URL}/{post['id']}").json()["title"] == "Tab one"


def test_draft_stays_private(owner, client):
    create(owner, slug="secret", title="Secret")
    assert client.get("/api/v1/posts/secret").status_code == 404
    assert client.get("/api/v1/posts").json()["items"] == []


def test_editing_a_live_post_does_not_change_what_readers_see(owner, client, db):
    post = create(owner, slug="hello", title="Live title")
    put_live(db, post)
    opened = owner.get(f"{URL}/{post['id']}").json()
    assert opened["status"] == "published"
    assert opened["live_url"] == "https://blog.test/posts/hello"

    edited = save(owner, post, title="Unfinished").json()
    assert edited["status"] == "unpublished_changes"
    assert owner.get(URL).json()["items"][0]["status"] == "unpublished_changes"
    assert client.get("/api/v1/posts/hello").json()["title"] == "Live title"


def test_url_is_locked_after_publishing(owner, db):
    post = create(owner, slug="hello")
    put_live(db, post)
    assert save(owner, post, slug="changed").json()["detail"]["code"] == "slug_locked"
    # Sending the same slug back is not a change.
    assert save(owner, post, slug="hello").status_code == 200


def test_two_posts_cannot_share_a_url(owner):
    create(owner, slug="taken")
    other = create(owner, slug="other", title="Mine")

    assert owner.post(URL, json={"slug": "taken"}).json()["detail"]["code"] == "slug_taken"
    response = save(owner, other, slug="taken", title="Changed")
    assert response.status_code == 409
    assert response.json()["detail"]["code"] == "slug_taken"
    assert owner.get(f"{URL}/{other['id']}").json()["title"] == "Mine"


def test_list_shows_latest_saved_first_in_pages(owner, db):
    posts = [create(owner, title=f"Post {number}") for number in range(3)]
    for age, post in enumerate(posts):
        draft = db.get_one(Draft, uuid.UUID(post["id"]))
        draft.saved_at = datetime.now(UTC) - timedelta(minutes=age)
    db.flush()

    first = owner.get(URL, params={"limit": 2}).json()
    assert [item["title"] for item in first["items"]] == ["Post 0", "Post 1"]
    second = owner.get(URL, params={"limit": 2, "offset": first["next_offset"]}).json()
    assert [item["title"] for item in second["items"]] == ["Post 2"]
    assert second["next_offset"] is None


def test_another_authors_post_is_not_found(owner, db):
    other = Author(github_id=7, display_name="Someone else")
    db.add(other)
    db.flush()
    post = Post(author_id=other.id, slug="theirs")
    db.add(post)
    db.flush()
    db.add(Draft(post_id=post.id, title="", description="", body_markdown="", tags=[], version=1))
    db.flush()

    assert owner.get(f"{URL}/{post.id}").status_code == 404
    assert owner.patch(f"{URL}/{post.id}", json={"version": 1}).status_code == 404
    assert owner.get(URL).json()["items"] == []


def test_repeated_tags_are_merged(owner):
    assert create(owner, tags=["Python", " AI ", "python"])["tags"] == ["Python", "AI"]


@pytest.mark.parametrize(
    "fields",
    [
        {"slug": "Not A Slug"},
        {"slug": "trailing\n"},
        {"title": "x" * 201},
        {"title": None},
        {"body_markdown": "null \x00 character"},
        {"body_markdown": "x" * 500_001},
        {"tags": [" "]},
        {"tags": [str(number) for number in range(11)]},
        {"status": "published"},
    ],
)
def test_invalid_fields_are_rejected(owner, fields):
    post = create(owner)
    assert owner.post(URL, json=fields).status_code == 422
    assert save(owner, post, **fields).status_code == 422


def test_autosave_does_not_flood_the_audit_log(owner, db):
    post = create(owner)
    post = save(owner, post, title="a").json()
    db.get_one(Draft, uuid.UUID(post["id"])).saved_at -= timedelta(hours=2)
    db.flush()
    post = save(owner, post, title="b").json()
    save(owner, post, title="c")

    events = db.scalars(select(AuditLog.event).order_by(AuditLog.event)).all()
    assert events == ["post.created", "post.edited"]
