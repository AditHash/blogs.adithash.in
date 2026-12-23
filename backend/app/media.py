"""Uploading, checking and serving images."""

import logging
import re
import uuid
from datetime import UTC, datetime, timedelta
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Request, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import delete, exists, or_, select
from sqlalchemy.orm import Session

from app.auth import CurrentSession, SettingsDep, require_session
from app.config import get_settings
from app.db import Db
from app.errors import ApiError
from app.images import InvalidImage, Size, process_image
from app.models import AuditLog, DraftMedia, Media, Post, RevisionMedia
from app.rate_limit import enforce
from app.storage import LocalStorage, ObjectNotFound, ObjectTooLarge, Storage, StorageDep

logger = logging.getLogger("app.media")
public_router = APIRouter(prefix="/media", tags=["media"])
admin_router = APIRouter(
    prefix="/admin/media", tags=["admin media"], dependencies=[Depends(require_session)]
)

UPLOADS_PER_HOUR = 100
UPLOAD_EXPIRES_AFTER = timedelta(days=1)
# Long enough for an unsaved draft in an open tab to be saved.
UNUSED_EXPIRES_AFTER = timedelta(days=7)
MAX_VARIANT_BYTES = 30 * 1024 * 1024

MEDIA_LINK = re.compile(
    r"/media/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/", re.IGNORECASE
)


class NewUpload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    content_type: Literal["image/png", "image/jpeg", "image/webp"]
    size_bytes: int = Field(gt=0)


class UploadTarget(BaseModel):
    """Send the file here, exactly as described, then call `complete`."""

    method: str
    url: str
    headers: dict[str, str]


class StartedUpload(BaseModel):
    id: uuid.UUID
    max_bytes: int
    upload: UploadTarget


class MediaInfo(BaseModel):
    """What the website needs to lay out an image before it loads."""

    id: uuid.UUID
    width: int
    height: int


def staging_key(media_id: uuid.UUID) -> str:
    return f"staging/{media_id}"


def linked_media(body_markdown: str, cover_media_id: uuid.UUID | None) -> set[uuid.UUID]:
    """Every image an article uses, in its text or as its cover."""
    ids = {uuid.UUID(match) for match in MEDIA_LINK.findall(body_markdown)}
    return ids | {cover_media_id} if cover_media_id else ids


def ready_media(db: Session, media_ids: set[uuid.UUID], author_id: uuid.UUID) -> list[MediaInfo]:
    rows = db.scalars(
        select(Media)
        .where(Media.id.in_(media_ids), Media.author_id == author_id, Media.status == "ready")
        .order_by(Media.id)
    )
    return [MediaInfo(id=item.id, width=item.width, height=item.height) for item in rows]


def find_media(db: Session, media_id: uuid.UUID, author_id: uuid.UUID, *, lock=False) -> Media:
    query = select(Media).where(Media.id == media_id, Media.author_id == author_id)
    media = db.scalar(query.with_for_update() if lock else query)
    if media is None:
        raise ApiError(404, "not_found", "Image not found")
    return media


def send_variant(media: Media, size: Size, storage: Storage) -> Response:
    variant = media.variants[size]
    try:
        data = storage.get(variant["key"], MAX_VARIANT_BYTES)
    except ObjectNotFound:
        logger.error("stored image is missing: %s", variant["key"])
        raise ApiError(404, "not_found", "Image not found") from None
    return Response(data, media_type=variant["content_type"])


@public_router.get("/{media_id}/{size}", response_class=Response)
def get_public_media(media_id: uuid.UUID, size: Size, db: Db, storage: StorageDep) -> Response:
    """An image, only while a published post uses it."""
    in_live_post = exists().where(
        RevisionMedia.media_id == Media.id, RevisionMedia.revision_id == Post.live_revision_id
    )
    media = db.scalar(
        select(Media).where(Media.id == media_id, Media.status == "ready", in_live_post)
    )
    if media is None:
        raise ApiError(404, "not_found", "Image not found")
    return send_variant(media, size, storage)


@admin_router.post("/init", status_code=201)
def start_upload(
    new: NewUpload, db: Db, session: CurrentSession, storage: StorageDep, settings: SettingsDep
) -> StartedUpload:
    """Let the browser upload one file straight to storage, for ten minutes."""
    author_id = session.author_id
    enforce(db, "upload", str(author_id), UPLOADS_PER_HOUR, timedelta(hours=1))
    max_bytes = get_settings().max_upload_bytes
    if new.size_bytes > max_bytes:
        raise ApiError(
            413, "too_large", "This image is too large", {"max_bytes": max_bytes}
        )

    media = Media(author_id=author_id, status="pending", staged=True)
    db.add(media)
    db.flush()
    grant = storage.grant_upload(staging_key(media.id), new.content_type, max_bytes)
    db.add(
        AuditLog(
            event="media.uploaded", actor_github_id=settings.owner_github_id, target_id=media.id
        )
    )
    db.commit()
    return StartedUpload(
        id=media.id,
        max_bytes=max_bytes,
        upload=UploadTarget(method=grant.method, url=grant.url, headers=grant.headers),
    )


async def read_body(request: Request) -> bytes:
    return await request.body()


@admin_router.put("/{media_id}/content", status_code=204, max_body_size=20 * 1024 * 1024)
def upload_locally(
    media_id: uuid.UUID,
    data: Annotated[bytes, Depends(read_body)],
    db: Db,
    session: CurrentSession,
    storage: StorageDep,
) -> None:
    """Stands in for Vercel Blob during development. Not available with real storage."""
    if not isinstance(storage, LocalStorage):
        raise ApiError(404, "not_found", "Not Found")
    if len(data) > get_settings().max_upload_bytes:
        raise ApiError(413, "too_large", "This image is too large")
    media = find_media(db, media_id, session.author_id)
    if media.status != "pending":
        raise ApiError(409, "already_uploaded", "This upload is already finished")
    storage.put(staging_key(media.id), data, "application/octet-stream")


@admin_router.post("/{media_id}/complete")
def complete_upload(
    media_id: uuid.UUID, db: Db, session: CurrentSession, storage: StorageDep
) -> MediaInfo:
    """Check the uploaded bytes and create the sizes readers will see. Safe to repeat."""
    media = find_media(db, media_id, session.author_id, lock=True)
    if media.status == "failed":
        raise ApiError(422, "invalid_image", "This upload was rejected. Upload the image again")
    if media.status == "pending":
        try:
            data = storage.get(staging_key(media.id), get_settings().max_upload_bytes)
            image = process_image(data)
        except ObjectNotFound:
            raise ApiError(409, "upload_missing", "The file has not been uploaded yet") from None
        except (InvalidImage, ObjectTooLarge) as error:
            media.status = "failed"
            db.commit()
            message = "This image is too large" if isinstance(error, ObjectTooLarge) else str(error)
            raise ApiError(422, "invalid_image", message) from None

        variants = {}
        for size, variant in image.variants.items():
            key = f"media/{media.id}/{size}.{variant.content_type.removeprefix('image/')}"
            storage.put(key, variant.data, variant.content_type)
            variants[size] = {"key": key, "content_type": variant.content_type}
        media.variants = variants
        media.width, media.height = image.width, image.height
        media.status = "ready"
    info = MediaInfo(id=media.id, width=media.width, height=media.height)
    db.commit()
    return info


@admin_router.get("/{media_id}/{size}", response_class=Response)
def preview_media(
    media_id: uuid.UUID, size: Size, db: Db, session: CurrentSession, storage: StorageDep
) -> Response:
    """The owner's private view of any finished image."""
    media = find_media(db, media_id, session.author_id)
    if media.status != "ready":
        raise ApiError(404, "not_found", "Image not found")
    return send_variant(media, size, storage)


def clean_up_media(db: Session, storage: Storage, limit: int = 100) -> int:
    """Remove original uploads, unfinished uploads and images no post has ever kept.

    Each row stays locked while its files are deleted. Saving a draft that uses the image
    must wait for that lock, so an image cannot disappear just as it is being used.
    """
    now = datetime.now(UTC)
    is_used = or_(
        exists().where(DraftMedia.media_id == Media.id),
        exists().where(RevisionMedia.media_id == Media.id),
    )
    abandoned = (Media.status != "ready") & (Media.created_at < now - UPLOAD_EXPIRES_AFTER)
    unused = ~is_used & (Media.created_at < now - UNUSED_EXPIRES_AFTER)
    leftover = Media.staged & (Media.created_at < now - UPLOAD_EXPIRES_AFTER)

    removed = 0
    due = select(Media.id).where(leftover | (~is_used & abandoned) | unused).limit(limit)
    for media_id in db.scalars(due).all():
        media = db.scalar(select(Media).where(Media.id == media_id).with_for_update())
        remove = db.scalar(
            select(Media.id).where(Media.id == media_id, (~is_used & abandoned) | unused)
        )
        keys = [staging_key(media_id)] if media.staged else []
        if remove:
            keys += [variant["key"] for variant in media.variants.values()]
        storage.delete(keys)
        if remove:
            db.execute(delete(Media).where(Media.id == media_id))
            removed += 1
        else:
            media.staged = False
        db.commit()
    return removed
