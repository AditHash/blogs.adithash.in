"""Small steps shared by several test files."""

import io

from PIL import Image, ImageDraw

POSTS = "/api/v1/admin/posts"
MEDIA = "/api/v1/admin/media"


def image_bytes(format="PNG", size=(2400, 1200), mode="RGB", **options):
    image = Image.new(mode, size, "white" if mode == "RGB" else 0)
    if mode == "RGB":
        ImageDraw.Draw(image).rectangle((0, 0, size[0] // 2, size[1] // 2), fill="navy")
    output = io.BytesIO()
    image.save(output, format, **options)
    return output.getvalue()


SMALL_PNG = image_bytes(size=(80, 40))


def start(owner, data=SMALL_PNG, content_type="image/png"):
    body = {"content_type": content_type, "size_bytes": len(data) or 1}
    response = owner.post(f"{MEDIA}/init", json=body)
    assert response.status_code == 201, response.text
    return response.json()


def upload(owner, data=SMALL_PNG):
    started = start(owner, data)
    target = started["upload"]
    sent = owner.request(target["method"], target["url"], content=data, headers=target["headers"])
    assert sent.status_code == 204, sent.text
    return started["id"], owner.post(f"{MEDIA}/{started['id']}/complete")


def create(owner, slug, body="Body", **fields):
    content = {"slug": slug, "title": "T", "description": "D", "body_markdown": body}
    response = owner.post(POSTS, json=content | fields)
    assert response.status_code == 201, response.text
    return response.json()


def act(owner, post, action):
    response = owner.post(f"{POSTS}/{post['id']}/{action}", json={"version": post["version"]})
    assert response.status_code == 200, response.text
    return response.json()


def link(media_id):
    return f"![A diagram](/media/{media_id}/wide)"
