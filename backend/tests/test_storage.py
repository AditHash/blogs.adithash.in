"""Checks what is sent to Vercel Blob, using a fake service. The real one is not contacted."""

import base64
import hashlib
import hmac
import json
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer

import pytest

from app.storage import VercelBlobStorage

TOKEN = "vercel_blob_rw_Store123_secretpart"


def test_upload_token_is_limited_to_one_file():
    grant = VercelBlobStorage(TOKEN).grant_upload("staging/abc", "image/png", 1000)
    assert grant.url == "https://vercel.com/api/blob/?pathname=staging%2Fabc"
    assert grant.headers["x-vercel-blob-access"] == "private"

    token = grant.headers["authorization"].removeprefix("Bearer ")
    assert "secretpart" not in token
    prefix, encoded = token.rsplit("_", 1)
    assert prefix == "vercel_blob_client_Store123"
    signature, payload = base64.b64decode(encoded).decode().split(".")
    assert hmac.new(TOKEN.encode(), payload.encode(), hashlib.sha256).hexdigest() == signature
    claims = json.loads(base64.b64decode(payload))
    assert claims.pop("validUntil") > 0
    assert claims == {
        "pathname": "staging/abc",
        "allowedContentTypes": ["image/png"],
        "maximumSizeInBytes": 1000,
        "addRandomSuffix": False,
        "allowOverwrite": False,
    }


@pytest.mark.parametrize("token", ["", "vercel_blob_rw_", "something_else_a_b_c"])
def test_malformed_store_token(token):
    with pytest.raises(ValueError, match="BLOB_READ_WRITE_TOKEN"):
        VercelBlobStorage(token)


def test_files_are_stored_privately():
    seen = {}

    class Handler(BaseHTTPRequestHandler):
        def do_PUT(self):
            self.rfile.read(int(self.headers["content-length"]))
            seen.update(path=self.path, headers={k.lower(): v for k, v in self.headers.items()})
            body = json.dumps(
                {
                    "url": "https://x.private.blob.vercel-storage.com/media/a",
                    "downloadUrl": "https://x.private.blob.vercel-storage.com/media/a",
                    "pathname": "media/a",
                    "contentType": "image/webp",
                    "contentDisposition": "inline",
                    "etag": "e",
                }
            ).encode()
            self.send_response(200)
            self.send_header("content-type", "application/json")
            self.send_header("content-length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *args):
            pass

    server = HTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        url = f"http://127.0.0.1:{server.server_port}"
        VercelBlobStorage(TOKEN, url).put("media/a", b"data", "image/webp")
    finally:
        server.shutdown()
        server.server_close()

    assert "pathname=media" in seen["path"]
    assert seen["headers"]["x-vercel-blob-access"] == "private"
    assert seen["headers"]["authorization"] == f"Bearer {TOKEN}"
