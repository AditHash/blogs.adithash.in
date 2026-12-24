import uuid
from datetime import UTC, datetime, timedelta

import pytest
from helpers import MEDIA, POSTS, act, create, link, start, upload
from sqlalchemy import select

from app.config import get_settings
from app.media import clean_up_media, staging_key
from app.models import DraftMedia, Media
from app.storage import ObjectNotFound

def is_public(client, media_id, size="wide"):
    status = client.get(f"/api/v1/media/{media_id}/{size}").status_code
    assert status in (200, 404)
    return status == 200


def exists(storage, key):
    try:
        storage.get(key, 10**9)
    except ObjectNotFound:
        return False
    return True


def test_draft_images_are_private(owner, client, image):
    create(owner, "hello", link(image))
    assert not is_public(client, image)
    assert client.get(f"{MEDIA}/{image}/wide").status_code == 401

    preview = owner.get(f"{MEDIA}/{image}/wide")
    assert preview.status_code == 200
    assert preview.headers["content-type"] == "image/webp"
    assert preview.headers["cache-control"] == "no-store"
    assert preview.headers["x-content-type-options"] == "nosniff"


def test_images_follow_the_published_post(owner, client, image):
    post = act(owner, create(owner, "hello", link(image)), "publish")
    assert all(is_public(client, image, size) for size in ("small", "wide", "social", "feed"))
    assert client.get("/api/v1/posts/hello").json()["media"] == [
        {"id": image, "width": 80, "height": 40}
    ]
    act(owner, post, "unpublish")
    assert not is_public(client, image)


def test_image_added_to_a_live_posts_draft_stays_private(owner, client, image):
    post = act(owner, create(owner, "hello"), "publish")
    body = {"version": post["version"], "body_markdown": link(image)}
    assert owner.patch(f"{POSTS}/{post['id']}", json=body).status_code == 200
    assert not is_public(client, image)


def test_shared_image_survives_one_post_being_withdrawn(owner, client, image):
    first = act(owner, create(owner, "one", link(image)), "publish")
    second = act(owner, create(owner, "two", link(image)), "publish")
    act(owner, first, "unpublish")
    assert is_public(client, image)
    act(owner, second, "archive")
    assert not is_public(client, image)


def test_cover_image(owner, client, image):
    post = create(owner, "hello", cover_media_id=image, cover_alt="A lake")
    assert post["cover_media_id"] == image
    act(owner, post, "publish")
    cover = {"id": image, "width": 80, "height": 40, "alt": "A lake"}
    assert client.get("/api/v1/posts/hello").json()["cover"] == cover
    assert client.get("/api/v1/posts").json()["items"][0]["cover"] == cover
    assert is_public(client, image, "social")


def test_restoring_brings_images_back(owner, image, db):
    post = act(owner, create(owner, "hello", link(image), cover_media_id=image), "publish")
    body = {"version": post["version"], "body_markdown": "None", "cover_media_id": None}
    post = owner.patch(f"{POSTS}/{post['id']}", json=body).json()
    assert db.scalars(select(DraftMedia)).all() == []

    restored = act(owner, post, "revisions/1/restore")
    assert restored["cover_media_id"] == image
    assert [item["id"] for item in restored["media"]] == [image]
    assert len(db.scalars(select(DraftMedia)).all()) == 1


def test_unfinished_image_blocks_publishing(owner):
    pending = start(owner)["id"]
    unknown = str(uuid.uuid4())
    post = create(owner, "hello", link(pending) + link(unknown))
    response = owner.post(f"{POSTS}/{post['id']}/publish", json={"version": 1})
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "media_not_ready"
    assert response.json()["error"]["details"]["media_ids"] == sorted([pending, unknown])


def test_unknown_cover_is_rejected(owner):
    response = owner.post(POSTS, json={"cover_media_id": str(uuid.uuid4())})
    assert response.json()["error"]["code"] == "unknown_cover"


def test_completing_twice_is_safe(owner, image):
    again = owner.post(f"{MEDIA}/{image}/complete")
    assert again.status_code == 200
    assert again.json()["id"] == image


def test_completing_before_uploading(owner):
    response = owner.post(f"{MEDIA}/{start(owner)['id']}/complete")
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "upload_missing"


def test_disguised_file_is_rejected_for_good(owner):
    media_id, response = upload(owner, b"<script>alert(1)</script>")
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "invalid_image"
    assert owner.post(f"{MEDIA}/{media_id}/complete").status_code == 422
    assert owner.get(f"{MEDIA}/{media_id}/wide").status_code == 404


def test_large_files_are_refused(owner):
    limit = get_settings().max_upload_bytes
    body = {"content_type": "image/png", "size_bytes": limit + 1}
    assert owner.post(f"{MEDIA}/init", json=body).status_code == 413
    # Claiming a small size and then sending a large file does not help.
    target = start(owner)["upload"]
    assert owner.put(target["url"], content=b"x" * (limit + 1)).status_code == 413


@pytest.mark.parametrize("content_type", ["image/svg+xml", "text/html", "image/gif"])
def test_other_types_are_refused(owner, content_type):
    body = {"content_type": content_type, "size_bytes": 10}
    assert owner.post(f"{MEDIA}/init", json=body).status_code == 422


def test_unknown_sizes_do_not_exist(client, image):
    assert client.get(f"/api/v1/media/{image}/original").status_code == 422


def make_older(db, media_id, **age):
    db.get_one(Media, uuid.UUID(media_id)).created_at = datetime.now(UTC) - timedelta(**age)
    db.commit()


def test_clean_up_keeps_images_that_are_used(owner, db, storage, client):
    in_draft, in_history, unused, recent = (upload(owner)[0] for _ in range(4))
    abandoned = start(owner)["id"]
    create(owner, "draft", link(in_draft))
    post = act(owner, create(owner, "live", link(in_history)), "publish")
    body = {"version": post["version"], "body_markdown": "Removed"}
    act(owner, owner.patch(f"{POSTS}/{post['id']}", json=body).json(), "publish")
    for media_id in (in_draft, in_history, unused, abandoned):
        make_older(db, media_id, days=8)
    unused_key = db.get_one(Media, uuid.UUID(unused)).variants["wide"]["key"]

    assert clean_up_media(db, storage) == 2
    remaining = {str(media_id) for media_id in db.scalars(select(Media.id))}
    assert remaining == {in_draft, in_history, recent}
    assert not exists(storage, unused_key)
    # The original upload goes, because only the cleaned copies are needed.
    assert not exists(storage, staging_key(uuid.UUID(in_draft)))
    assert owner.get(f"{MEDIA}/{in_draft}/wide").status_code == 200
    assert exists(storage, staging_key(uuid.UUID(recent)))
    assert clean_up_media(db, storage) == 0
