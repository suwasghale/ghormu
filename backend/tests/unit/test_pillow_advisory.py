"""
Keeps the pip-audit exception for CVE-2026-137940 honest.

Pillow's ImageMath can crash the process on integer divide and modulo, and
no fixed release existed when the exception was added to
``.github/workflows/backend.yml``. It is safe only while nothing here uses
ImageMath. Once a fixed Pillow is installed, delete the exception and this
file together.
"""

from __future__ import annotations

from pathlib import Path

BACKEND = Path(__file__).resolve().parents[2]


def test_backend_does_not_use_pillow_imagemath():
    sources = [
        path
        for folder in ("apps", "core", "config")
        for path in (BACKEND / folder).rglob("*.py")
    ]
    assert sources

    users = [
        str(path.relative_to(BACKEND))
        for path in sources
        if "imagemath" in path.read_text(encoding="utf-8").lower()
    ]

    assert users == []
