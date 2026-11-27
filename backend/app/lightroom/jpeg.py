"""Remove metadata from a JPEG without re-encoding the picture."""

SOI = b"\xff\xd8"
EOI = 0xD9
SOS = 0xDA
APP0 = 0xE0  # JFIF header
APP2 = 0xE2  # colour profile, among other things
APP14 = 0xEE  # Adobe colour transform, needed to decode some images
COMMENT = 0xFE


def _keep(marker: int, body: bytes) -> bool:
    if marker == COMMENT:
        return False
    if 0xE0 <= marker <= 0xEF:
        if marker == APP2:
            return body.startswith(b"ICC_PROFILE\x00")
        return marker in (APP0, APP14)
    return True


def _next_marker(data: bytes, start: int) -> int:
    """Position of the next marker after compressed picture data."""
    position = data.find(b"\xff", start)
    while 0 <= position < len(data) - 1:
        code = data[position + 1]
        # 00 is an escaped FF, D0-D7 are restart markers, FF is padding
        if code != 0x00 and code != 0xFF and not 0xD0 <= code <= 0xD7:
            return position
        position = data.find(b"\xff", position + 1)
    raise ValueError("picture data is truncated")


def strip_metadata(data: bytes) -> bytes:
    """Drop EXIF, XMP, IPTC, comments and anything after the end of the image."""
    if not data.startswith(SOI):
        raise ValueError("not a JPEG")
    output = bytearray(SOI)
    position = 2
    while position + 1 < len(data):
        if data[position] != 0xFF:
            raise ValueError("malformed JPEG")
        marker = data[position + 1]
        if marker == 0xFF:  # padding before a marker
            position += 1
            continue
        if marker == EOI:
            output += b"\xff\xd9"
            return bytes(output)
        length = int.from_bytes(data[position + 2 : position + 4], "big")
        end = position + 2 + length
        if length < 2 or end > len(data):
            raise ValueError("malformed JPEG segment")
        if _keep(marker, data[position + 4 : end]):
            output += data[position:end]
        position = end
        if marker == SOS:
            following = _next_marker(data, position)
            output += data[position:following]
            position = following
    raise ValueError("JPEG has no end marker")
