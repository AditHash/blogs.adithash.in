import pytest
from sqlalchemy import select

from app.models import AuditLog
from app.tags import tag_slug

URL = "/api/v1/admin/posts"
CONTENT = {"title": "Hello", "description": "About", "body_markdown": "Body", "tags": ["AI"]}


def create(owner, slug="hello", **fields):
    response = owner.post(URL, json={"slug": slug} | CONTENT | fields)
    assert response.status_code == 201, response.text
    return response.json()


def act(owner, post, action):
    """Run an action with the version from the last response, and return the new state."""
    response = owner.post(f"{URL}/{post['id']}/{action}", json={"version": post["version"]})
    assert response.status_code == 200, response.text
    return response.json()


def edit(owner, post, **fields):
    response = owner.patch(f"{URL}/{post['id']}", json={"version": post["version"]} | fields)
    assert response.status_code == 200, response.text
    return response.json()


def read(client, slug="hello"):
    return client.get(f"/api/v1/posts/{slug}")


def revisions(owner, post):
    return owner.get(f"{URL}/{post['id']}/revisions").json()


def events(db):
    return sorted(db.scalars(select(AuditLog.event)))


def test_publishing_makes_a_draft_public(owner, client):
    post = act(owner, create(owner), "publish")

    assert post["status"] == "published"
    assert post["live_url"] == "https://blog.test/posts/hello"
    assert post["slug_locked"] is True
    article = read(client).json()
    assert article["title"] == "Hello"
    assert article["tags"] == [{"name": "AI", "slug": "ai"}]


def test_publishing_twice_creates_one_revision(owner, db):
    post = create(owner)
    assert act(owner, post, "publish") == act(owner, post, "publish")
    assert len(revisions(owner, post)) == 1
    assert events(db) == ["post.created", "post.published"]


def test_update_appears_only_after_publishing_again(owner, client):
    post = act(owner, create(owner), "publish")
    first = read(client).json()

    post = edit(owner, post, title="Better", tags=["Python"])
    assert read(client).json() == first

    act(owner, post, "publish")
    second = read(client).json()
    assert second["title"] == "Better"
    assert second["tags"] == [{"name": "Python", "slug": "python"}]
    assert second["published_at"] == first["published_at"]
    assert first["updated_at"] is None
    assert second["updated_at"] is not None


@pytest.mark.parametrize(
    ("field", "value"),
    [("slug", None), ("title", " "), ("description", ""), ("body_markdown", " \n")],
)
def test_incomplete_draft_cannot_be_published(owner, field, value):
    post = create(owner, **{field: value})
    response = owner.post(f"{URL}/{post['id']}/publish", json={"version": 1})
    assert response.status_code == 422
    assert response.json()["error"]["details"]["missing"] == [field]
    assert revisions(owner, post) == []


@pytest.mark.parametrize("action", ["publish", "revisions/1/restore"])
def test_outdated_tab_cannot_publish_or_restore(owner, client, action):
    post = act(owner, create(owner), "publish")
    edit(owner, post, title="Newer")
    response = owner.post(f"{URL}/{post['id']}/{action}", json={"version": post["version"]})
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "stale_draft"
    assert read(client).json()["title"] == "Hello"


def test_withdrawn_post_disappears_but_is_kept(owner, client, db):
    post = act(owner, create(owner), "publish")
    published_at = read(client).json()["published_at"]

    hidden = act(owner, post, "unpublish")
    assert act(owner, post, "unpublish") == hidden
    assert hidden["status"] == "draft"
    assert hidden["body_markdown"] == "Body"
    assert hidden["slug_locked"] is True
    assert read(client).status_code == 404
    assert client.get("/api/v1/tags").json() == []

    act(owner, hidden, "publish")
    assert read(client).json()["published_at"] == published_at
    assert len(revisions(owner, post)) == 1
    assert events(db).count("post.unpublished") == 1


def test_archived_post_is_hidden_and_recoverable(owner, client):
    post = act(owner, create(owner), "publish")
    archived = act(owner, post, "archive")
    assert act(owner, post, "archive") == archived
    assert archived["status"] == "archived"
    assert read(client).status_code == 404

    body = {"version": post["version"]}
    for response in (
        owner.patch(f"{URL}/{post['id']}", json=body | {"title": "x"}),
        owner.post(f"{URL}/{post['id']}/publish", json=body),
        owner.post(f"{URL}/{post['id']}/revisions/1/restore", json=body),
    ):
        assert response.status_code == 409
        assert response.json()["error"]["code"] == "archived"

    # Recovering a post must not make it public by surprise.
    assert act(owner, post, "unarchive")["status"] == "draft"
    assert read(client).status_code == 404


def test_older_version_can_be_restored(owner, client):
    post = act(owner, create(owner, tags=["Zebra", "AI"]), "publish")
    post = act(owner, edit(owner, post, title="Second", tags=[]), "publish")

    restored = act(owner, post, "revisions/1/restore")
    assert restored["title"] == "Hello"
    assert restored["tags"] == ["Zebra", "AI"]
    assert restored["status"] == "unpublished_changes"
    assert read(client).json()["title"] == "Second"

    act(owner, restored, "publish")
    assert read(client).json()["title"] == "Hello"
    history = [(item["number"], item["title"], item["is_live"]) for item in revisions(owner, post)]
    assert history == [(3, "Hello", True), (2, "Second", False), (1, "Hello", False)]


def test_restoring_an_unknown_version(owner):
    post = create(owner)
    for number, status in {1: 404, 0: 422, 2**31: 422}.items():
        response = owner.post(f"{URL}/{post['id']}/revisions/{number}/restore", json={"version": 1})
        assert response.status_code == status


def test_tags_count_live_posts_only(owner, client):
    act(owner, create(owner, "one", tags=["AI", "Python"]), "publish")
    act(owner, create(owner, "two", tags=["ai"]), "publish")
    create(owner, "three", tags=["AI", "Secret topic"])

    # The latest published spelling is used everywhere.
    assert client.get("/api/v1/tags").json() == [
        {"name": "ai", "slug": "ai", "post_count": 2},
        {"name": "Python", "slug": "python", "post_count": 1},
    ]


def test_posts_can_be_filtered_by_tag(owner, client):
    first = act(owner, create(owner, "one", tags=["AI"]), "publish")
    act(owner, create(owner, "two", tags=["Python"]), "publish")

    def tagged(tag):
        items = client.get("/api/v1/posts", params={"tag": tag}).json()["items"]
        return [item["slug"] for item in items]

    assert tagged("ai") == ["one"]
    assert tagged("unknown") == []
    # Old revisions no longer count once the live one changes.
    act(owner, edit(owner, first, tags=["Python"]), "publish")
    assert tagged("ai") == []
    assert sorted(tagged("python")) == ["one", "two"]


@pytest.mark.parametrize(
    ("name", "slug"),
    [
        ("AI agents", "ai-agents"),
        ("C", "c"),
        ("C++", "cpp"),
        ("C#", "csharp"),
        ("Node.js", "node-js"),
        ("snake_case", "snake-case"),
        ("বাংলা ভাষা", "বাংলা-ভাষা"),
        ("!?", ""),
    ],
)
def test_tag_slugs(name, slug):
    assert tag_slug(name) == slug
