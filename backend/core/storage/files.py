"""
Recognising uploaded documents and recordings.

Images are decoded and re-encoded (``core.storage.images``). A PDF or a
voice recording is stored exactly as it arrived, so what it *is* has to be
decided from its first bytes: neither the filename nor the browser's
Content-Type is trusted, and the stored extension comes from here. That
extension is what the web server later turns into the Content-Type a
visitor's browser acts on.
"""

from __future__ import annotations

#: How much of the file ``detect_extension`` needs to see.
SNIFF_BYTES = 64

#: MP4 "brands" phones write for sound recordings. HEIC photos share the
#: same container, so an unknown brand is refused, not assumed to be audio.
_M4A_BRANDS = frozenset({b"M4A ", b"M4B ", b"mp42", b"mp41", b"isom", b"iso2"})


class InvalidFile(ValueError):
    """Raised when an upload is not a kind of file the site can show."""


def detect_extension(head: bytes) -> str:
    """
    ``pdf``, ``mp3``, ``m4a`` or ``ogg`` for a file starting with ``head``.

    WhatsApp voice notes are Ogg files under the name ``.opus``; stored as
    ``.ogg`` they get an audio Content-Type from every web server.
    """

    if head.startswith(b"%PDF-"):
        return "pdf"

    if head.startswith(b"OggS"):
        return "ogg"

    if head[4:8] == b"ftyp" and head[8:12] in _M4A_BRANDS:
        return "m4a"

    # An MP3 starts with an ID3 tag, or straight away with a frame: eleven
    # set bits, then MPEG version and layer III.
    if head.startswith(b"ID3"):
        return "mp3"
    if (
        len(head) > 2
        and head[0] == 0xFF
        and head[1] & 0xE0 == 0xE0
        and head[1] & 0x18 != 0x08  # reserved version
        and head[1] & 0x06 == 0x02  # layer III
    ):
        return "mp3"

    raise InvalidFile(
        "Choose a PDF, or a sound recording as MP3, M4A or a WhatsApp voice note."
    )
