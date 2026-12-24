"""Where image files live: private Vercel Blob, or a local folder during development."""

import base64
import hashlib
import hmac
import json
import time
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path
from typing import Annotated, Protocol
from urllib.parse import quote

from fastapi import Depends
from vercel.api import session
from vercel.blob import BlobCredentials, BlobNotFoundError
from vercel.blob.sync import SyncBlobServiceOptions, delete_blob, put_blob, stream_blob

from app.config import BACKEND_DIR, get_settings
from app.errors import ApiError

BLOB_API_URL = "https://vercel.com/api/blob"
BLOB_API_VERSION = "12"
UPLOAD_LIFETIME_SECONDS = 10 * 60


class ObjectNotFound(Exception):
    pass


class ObjectTooLarge(Exception):
    pass


@dataclass(frozen=True)
class UploadGrant:
    """How the browser may send exactly one file, for a short time."""

    url: str
    method: str = "PUT"
    headers: dict[str, str] = field(default_factory=dict)


class Storage(Protocol):
    def grant_upload(self, key: str, content_type: str, max_bytes: int) -> UploadGrant: ...
    def put(self, key: str, data: bytes, content_type: str) -> None: ...
    def get(self, key: str, max_bytes: int) -> bytes: ...
    def delete(self, keys: list[str]) -> None: ...


class LocalStorage:
    """Development only. The browser uploads through the API instead of a storage service."""

    def __init__(self, folder: Path):
        self._folder = folder

    def grant_upload(self, key: str, content_type: str, max_bytes: int) -> UploadGrant:
        media_id = key.rsplit("/", 1)[-1]
        return UploadGrant(
            f"/api/v1/admin/media/{media_id}/content", headers={"Content-Type": content_type}
        )

    def put(self, key: str, data: bytes, content_type: str) -> None:
        path = self._folder / key
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)

    def get(self, key: str, max_bytes: int) -> bytes:
        path = self._folder / key
        if not path.is_file():
            raise ObjectNotFound(key)
        if path.stat().st_size > max_bytes:
            raise ObjectTooLarge(key)
        return path.read_bytes()

    def delete(self, keys: list[str]) -> None:
        for key in keys:
            (self._folder / key).unlink(missing_ok=True)


class VercelBlobStorage:
    def __init__(self, token: str, api_url: str = BLOB_API_URL):
        # vercel_blob_rw_<store id>_<secret>
        parts = token.split("_")
        if not token.startswith("vercel_blob_rw_") or len(parts) < 5:
            raise ValueError("BLOB_READ_WRITE_TOKEN has an unexpected format")
        self._token = token
        self._store_id = parts[3]
        self._api_url = api_url

    def _session(self):
        credentials = BlobCredentials(self._token, self._store_id)
        options = SyncBlobServiceOptions(
            base_url=self._api_url, credentials_factory=lambda: credentials
        )
        return session(service_options=[options])

    def client_token(self, key: str, content_type: str, max_bytes: int, valid_until: int) -> str:
        """A token for one path, type and size, in the format of Vercel's JavaScript SDK."""
        payload = {
            "pathname": key,
            "allowedContentTypes": [content_type],
            "maximumSizeInBytes": max_bytes,
            "addRandomSuffix": False,
            "allowOverwrite": False,
            "validUntil": valid_until,
        }
        encoded = base64.b64encode(json.dumps(payload, separators=(",", ":")).encode()).decode()
        signature = hmac.new(self._token.encode(), encoded.encode(), hashlib.sha256).hexdigest()
        body = base64.b64encode(f"{signature}.{encoded}".encode()).decode()
        return f"vercel_blob_client_{self._store_id}_{body}"

    def grant_upload(self, key: str, content_type: str, max_bytes: int) -> UploadGrant:
        valid_until = int((time.time() + UPLOAD_LIFETIME_SECONDS) * 1000)
        token = self.client_token(key, content_type, max_bytes, valid_until)
        return UploadGrant(
            f"{self._api_url}/?pathname={quote(key, safe='')}",
            headers={
                "authorization": f"Bearer {token}",
                "x-api-version": BLOB_API_VERSION,
                "x-vercel-blob-store-id": self._store_id,
                "x-vercel-blob-access": "private",
                "x-content-type": content_type,
            },
        )

    def put(self, key: str, data: bytes, content_type: str) -> None:
        with self._session():
            # Processing may be retried after a partial failure, so overwriting is fine.
            put_blob(
                key, data, access="private", content_type=content_type, allow_overwrite=True
            )

    def get(self, key: str, max_bytes: int) -> bytes:
        data = bytearray()
        try:
            with self._session(), stream_blob(key, access="private") as download:
                for chunk in download:
                    data += chunk
                    if len(data) > max_bytes:
                        raise ObjectTooLarge(key)
        except BlobNotFoundError:
            raise ObjectNotFound(key) from None
        return bytes(data)

    def delete(self, keys: list[str]) -> None:
        if keys:
            with self._session():
                delete_blob(keys)


@lru_cache
def get_storage() -> Storage:
    settings = get_settings()
    if settings.blob_read_write_token:
        return VercelBlobStorage(settings.blob_read_write_token.get_secret_value())
    if settings.environment == "development":
        return LocalStorage(BACKEND_DIR / ".media")
    raise ApiError(503, "not_configured", "Image storage is not configured")


StorageDep = Annotated[Storage, Depends(get_storage)]
