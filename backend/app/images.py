"""Checks an uploaded image and rebuilds it as clean, web-sized copies."""

import io
from dataclasses import dataclass
from enum import StrEnum

from PIL import Image, ImageCms, ImageOps

MAX_PIXELS = 30_000_000
MAX_SIDE = 12_000
# Pillow's own limit, as a second guard against files that unpack to enormous images.
Image.MAX_IMAGE_PIXELS = MAX_PIXELS

SOCIAL_SIZE = (1200, 630)
FEED_WIDTH = 1600
FEED_PNG_LIMIT = 2 * 1024 * 1024


class Size(StrEnum):
    SMALL = "small"
    MEDIUM = "medium"
    WIDE = "wide"
    # A JPEG in the shape link previews expect.
    SOCIAL = "social"
    # PNG or JPEG, for RSS importers that cannot read WebP.
    FEED = "feed"


WEB_WIDTHS = {Size.SMALL: 640, Size.MEDIUM: 1024, Size.WIDE: 1920}


class InvalidImage(Exception):
    """The message is safe to show to the author."""


@dataclass(frozen=True)
class Variant:
    data: bytes
    content_type: str
    width: int
    height: int


@dataclass(frozen=True)
class ProcessedImage:
    width: int
    height: int
    variants: dict[Size, Variant]


def open_image(data: bytes) -> Image.Image:
    """Decode the real bytes. The file name and claimed type are never trusted."""
    try:
        image = Image.open(io.BytesIO(data), formats=("PNG", "JPEG", "WEBP"))
        width, height = image.size
        if width * height > MAX_PIXELS or max(width, height) > MAX_SIDE:
            raise InvalidImage("This image has too many pixels")
        if getattr(image, "n_frames", 1) > 1:
            raise InvalidImage("Animated images are not supported")
        image.load()
    except (Image.DecompressionBombError, Image.DecompressionBombWarning):
        raise InvalidImage("This image has too many pixels") from None
    except InvalidImage:
        raise
    except Exception:  # Damaged files make the decoders raise many different errors.
        raise InvalidImage("This file is not a readable PNG, JPEG or WebP image") from None
    return image


def clean(image: Image.Image) -> Image.Image:
    """Apply rotation and colour, then drop everything that is not pixels."""
    profile = image.info.get("icc_profile")
    image = ImageOps.exif_transpose(image)
    if image.mode.startswith("I"):  # 16-bit greyscale would otherwise be clipped to white.
        image = image.convert("I").point(lambda value: value / 257).convert("L")
    has_alpha = image.mode in ("RGBA", "LA", "PA") or "transparency" in image.info
    if profile and image.mode in ("RGB", "RGBA"):
        try:
            source = ImageCms.ImageCmsProfile(io.BytesIO(profile))
            image = ImageCms.profileToProfile(image, source, ImageCms.createProfile("sRGB"))
        except ImageCms.PyCMSError:
            pass  # An unreadable profile only affects colour accuracy.
    image = image.convert("RGBA" if has_alpha else "RGB")
    # Location, camera details and other metadata live here.
    image.info = {}
    return image


def fit_width(image: Image.Image, width: int) -> Image.Image:
    if image.width <= width:
        return image
    height = max(1, round(image.height * width / image.width))
    return image.resize((width, height), Image.Resampling.LANCZOS)


def on_white(image: Image.Image) -> Image.Image:
    if image.mode != "RGBA":
        return image
    background = Image.new("RGB", image.size, "white")
    background.paste(image, mask=image.getchannel("A"))
    return background


def encode(image: Image.Image, format: str, **options) -> Variant:
    output = io.BytesIO()
    image.save(output, format, **options)
    return Variant(output.getvalue(), f"image/{format.lower()}", image.width, image.height)


def encode_webp(image: Image.Image, prefer_lossless: bool) -> Variant:
    lossy = encode(image, "WEBP", quality=88, method=4)
    if not prefer_lossless:
        return lossy
    # Lossless keeps text and lines in screenshots sharp, and is often smaller for them.
    lossless = encode(image, "WEBP", lossless=True, quality=60, method=3)
    return lossless if len(lossless.data) <= 1.5 * len(lossy.data) else lossy


def encode_feed(image: Image.Image, prefer_lossless: bool) -> Variant:
    if prefer_lossless:
        png = encode(image, "PNG", optimize=True)
        if len(png.data) <= FEED_PNG_LIMIT:
            return png
    return encode(on_white(image), "JPEG", quality=88, optimize=True)


def process_image(data: bytes) -> ProcessedImage:
    source = open_image(data)
    prefer_lossless = source.format == "PNG"
    image = clean(source)

    variants = {
        size: encode_webp(fit_width(image, width), prefer_lossless)
        for size, width in WEB_WIDTHS.items()
    }
    social = ImageOps.fit(on_white(image), SOCIAL_SIZE, Image.Resampling.LANCZOS)
    variants[Size.SOCIAL] = encode(social, "JPEG", quality=88, optimize=True)
    variants[Size.FEED] = encode_feed(fit_width(image, FEED_WIDTH), prefer_lossless)
    return ProcessedImage(image.width, image.height, variants)
