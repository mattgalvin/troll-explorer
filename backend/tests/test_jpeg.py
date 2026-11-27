import pytest

from app.lightroom.jpeg import strip_metadata


def segment(marker: int, body: bytes) -> bytes:
    return bytes([0xFF, marker]) + (len(body) + 2).to_bytes(2, "big") + body


JFIF = segment(0xE0, b"JFIF\x00data")
ICC = segment(0xE2, b"ICC_PROFILE\x00colour")
ADOBE = segment(0xEE, b"Adobe\x00")
TABLE = segment(0xDB, b"table")
SCAN = segment(0xDA, b"header") + b"\x12\xff\x00\x34\xff\xd0\x56"
PRIVATE = [
    segment(0xE1, b"Exif\x00\x00GPSLatitude Camera"),
    segment(0xE1, b"http://ns.adobe.com/xap/1.0/\x00xmp"),
    segment(0xE2, b"MPF\x00second image"),
    segment(0xED, b"Photoshop 3.0\x00iptc"),
    segment(0xFE, b"a comment"),
]


def test_keeps_the_picture_and_removes_metadata() -> None:
    clean = b"\xff\xd8" + JFIF + ICC + ADOBE + TABLE + SCAN + b"\xff\xd9"
    dirty = b"\xff\xd8" + JFIF + b"".join(PRIVATE) + ICC + ADOBE + TABLE + SCAN + b"\xff\xd9"
    assert strip_metadata(dirty) == clean
    assert strip_metadata(clean) == clean


def test_filters_between_scans_and_drops_trailing_data() -> None:
    dirty = b"\xff\xd8" + SCAN + PRIVATE[0] + TABLE + SCAN + b"\xff\xd9" + PRIVATE[0] + b"extra"
    assert strip_metadata(dirty) == b"\xff\xd8" + SCAN + TABLE + SCAN + b"\xff\xd9"


@pytest.mark.parametrize(
    "data",
    [
        b"",
        b"GIF89a",
        b"\xff\xd8",
        b"\xff\xd8garbage",
        b"\xff\xd8\xff\xe1\xff\xff",
        b"\xff\xd8" + SCAN,
        b"\xff\xd8" + TABLE,
    ],
)
def test_rejects_anything_unreadable(data: bytes) -> None:
    with pytest.raises(ValueError):
        strip_metadata(data)
