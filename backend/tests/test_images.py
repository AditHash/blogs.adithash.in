import io

import pytest
from helpers import image_bytes
from PIL import Image

from app.images import InvalidImage, Size, process_image

GPS_TAG = 0x8825


def opened(variant):
    return Image.open(io.BytesIO(variant.data))


@pytest.mark.parametrize("format", ["PNG", "JPEG", "WEBP"])
def test_every_size_is_created(format):
    result = process_image(image_bytes(format))
    assert (result.width, result.height) == (2400, 1200)
    widths = {size: opened(variant).width for size, variant in result.variants.items()}
    assert widths == {"small": 640, "medium": 1024, "wide": 1920, "social": 1200, "feed": 1600}
    assert opened(result.variants[Size.SOCIAL]).size == (1200, 630)
    assert result.variants[Size.FEED].content_type == (
        "image/png" if format == "PNG" else "image/jpeg"
    )


def test_small_images_are_not_enlarged():
    result = process_image(image_bytes(size=(300, 200)))
    assert opened(result.variants[Size.WIDE]).size == (300, 200)


def test_location_and_other_metadata_are_removed():
    exif = Image.Exif()
    exif[0x010F] = "SecretCamera"
    exif.get_ifd(GPS_TAG)[2] = (22.0, 34.0, 21.0)
    source = image_bytes("JPEG", exif=exif, comment=b"SecretComment")
    assert b"SecretCamera" in source

    for variant in process_image(source).variants.values():
        assert not opened(variant).getexif()
        assert b"Secret" not in variant.data


def test_phone_photos_are_turned_the_right_way_up():
    exif = Image.Exif()
    exif[0x0112] = 6  # Rotated by a quarter turn.
    result = process_image(image_bytes("JPEG", size=(400, 200), exif=exif))
    assert (result.width, result.height) == (200, 400)


def test_transparency_is_kept():
    result = process_image(image_bytes(mode="RGBA", size=(50, 50)))
    assert opened(result.variants[Size.WIDE]).convert("RGBA").getpixel((5, 5))[3] == 0
    assert opened(result.variants[Size.SOCIAL]).getpixel((5, 5)) == (255, 255, 255)


def test_16_bit_images_keep_their_brightness():
    output = io.BytesIO()
    Image.new("I;16", (20, 20), 32768).save(output, "PNG")
    result = process_image(output.getvalue())
    assert 120 <= opened(result.variants[Size.WIDE]).convert("L").getpixel((5, 5)) <= 136


@pytest.mark.parametrize(
    "data",
    [
        b"",
        b"<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>",
        b"<html><script>alert(1)</script></html>",
        b"\x89PNG\r\n\x1a\n" + b"\x00" * 100,
        image_bytes()[:500],
        image_bytes("GIF"),
        image_bytes("BMP", size=(10, 10)),
    ],
    ids=["empty", "svg", "html", "fake png", "cut short", "gif", "bmp"],
)
def test_other_files_are_rejected(data):
    with pytest.raises(InvalidImage):
        process_image(data)


def test_huge_dimensions_are_rejected_before_decoding():
    # A tiny file that would unpack to 100 million pixels.
    with pytest.raises(InvalidImage, match="too many pixels"):
        process_image(image_bytes(size=(10_000, 10_000), mode="1"))


def test_animations_are_rejected():
    frames = [Image.new("RGB", (10, 10), color) for color in ("red", "blue")]
    output = io.BytesIO()
    frames[0].save(output, "WEBP", save_all=True, append_images=frames[1:])
    with pytest.raises(InvalidImage, match="Animated"):
        process_image(output.getvalue())
