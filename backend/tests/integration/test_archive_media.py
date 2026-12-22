"""
Songs, recordings and documents in the archive, their uploads, and the
dashboard that counts them.
"""

from __future__ import annotations

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile

from apps.contact.models import ContactMessage
from apps.public_content.models import ArchiveItem, Post, youtube_id
from core.api import admin_media
from core.storage.files import InvalidFile, detect_extension
from tests.factories import StaffUserFactory, UserFactory

pytestmark = pytest.mark.django_db

ARCHIVE = "/api/v1/admin/archive/"
FILES = "/api/v1/admin/media/files/"
VIDEO = "https://www.youtube.com/watch?v=Y6E_WJQ4DOE"


@pytest.fixture
def staff(api_client):
    api_client.force_authenticate(StaffUserFactory())
    return api_client


@pytest.mark.parametrize(
    "url",
    [
        VIDEO,
        "https://youtu.be/Y6E_WJQ4DOE?si=abc",
        "https://m.youtube.com/watch?v=Y6E_WJQ4DOE&t=451s",
        "https://www.youtube.com/shorts/Y6E_WJQ4DOE",
        "https://www.youtube-nocookie.com/embed/Y6E_WJQ4DOE",
    ],
)
def test_every_youtube_address_gives_the_same_video(url):
    assert youtube_id(url) == "Y6E_WJQ4DOE"


@pytest.mark.parametrize(
    "url",
    [
        "https://www.youtube.com/@jambulingfilms",
        "https://youtube.com.example.test/watch?v=Y6E_WJQ4DOE",
        "https://vimeo.com/123456789",
        "https://www.youtube.com/watch?v=too-short",
        "",
    ],
)
def test_other_addresses_are_not_videos(url):
    assert youtube_id(url) == ""


def test_a_song_is_published_with_its_video(staff):
    response = staff.post(
        ARCHIVE,
        {
            "title_ne": "स्याब्रु",
            "kind": "video",
            "theme": "syabru",
            "video_url": VIDEO,
            "consent_confirmed": True,
            "status": "published",
        },
        format="json",
    )
    assert response.status_code == 201, response.content

    row = staff.get("/api/v1/content/archive/?kind=video").data["data"]["results"][0]
    assert row["video_id"] == "Y6E_WJQ4DOE"
    assert row["theme"] == "syabru"


@pytest.mark.parametrize(
    ("kind", "field"), [("video", "video_url"), ("audio", "file_url")]
)
def test_a_song_or_recording_can_wait_as_a_draft_but_not_go_out_empty(
    staff, kind, field
):
    item = {"title_ne": "गीत", "kind": kind, "consent_confirmed": True}

    assert staff.post(ARCHIVE, item, format="json").status_code == 201

    response = staff.post(ARCHIVE, {**item, "status": "published"}, format="json")
    assert response.status_code == 400
    assert field in response.data["errors"]


def test_a_link_that_is_not_a_video_is_refused(staff):
    response = staff.post(
        ARCHIVE,
        {"title_ne": "गीत", "kind": "video", "video_url": "https://example.test/a"},
        format="json",
    )
    assert response.status_code == 400
    assert "video_url" in response.data["errors"]


@pytest.mark.parametrize(
    ("head", "extension"),
    [
        (b"%PDF-1.7\n", "pdf"),
        (b"ID3\x04\x00", "mp3"),
        (b"\xff\xfb\x90\x64", "mp3"),
        (b"OggS\x00\x02", "ogg"),
        (b"\x00\x00\x00\x20ftypM4A \x00", "m4a"),
    ],
)
def test_files_are_recognised_by_their_bytes(head, extension):
    assert detect_extension(head) == extension


@pytest.mark.parametrize(
    "head",
    [
        b"<html><script>",
        b"<svg xmlns=",
        b"\x00\x00\x00\x20ftypheic",
        b"\xff\xd8\xff\xe0",
        b"MZ\x90\x00",
        b"",
    ],
)
def test_anything_else_is_refused(head):
    with pytest.raises(InvalidFile):
        detect_extension(head)


def test_an_upload_is_named_by_its_contents_not_its_label(staff):
    upload = SimpleUploadedFile(
        "../../evil.html", b"OggS" + b"\0" * 80, content_type="text/html"
    )
    response = staff.post(FILES, {"file": upload}, format="multipart")

    assert response.status_code == 201, response.content
    assert response.data["data"]["url"].endswith(".ogg")
    assert "evil" not in response.data["data"]["url"]


def test_a_page_dressed_as_a_pdf_is_refused(staff):
    upload = SimpleUploadedFile("a.pdf", b"<html></html>", "application/pdf")
    response = staff.post(FILES, {"file": upload}, format="multipart")

    assert response.status_code == 400
    assert "file" in response.data["errors"]


def test_an_oversized_file_is_refused(staff, monkeypatch):
    monkeypatch.setattr(admin_media, "MAX_FILE_BYTES", 10)
    upload = SimpleUploadedFile("a.pdf", b"%PDF-1.7 long enough")

    assert staff.post(FILES, {"file": upload}, format="multipart").status_code == 400


def test_file_uploads_are_staff_only(api_client):
    assert api_client.post(FILES).status_code == 401
    api_client.force_authenticate(UserFactory())
    assert api_client.post(FILES).status_code == 403


def test_an_uploaded_pdf_can_be_attached_to_a_notice(staff):
    response = staff.post(
        "/api/v1/admin/posts/",
        {"title_ne": "बैठक", "attachment_url": "/api/media/uploads/2026/12/a.pdf"},
        format="json",
    )
    assert response.status_code == 201, response.content


def test_dashboard_shows_what_is_waiting(staff):
    ArchiveItem.objects.create(
        title_ne="क",
        kind="audio",
        file_url="/api/media/a.ogg",
        status="published",
        consent_confirmed=True,
    )
    ArchiveItem.objects.create(title_ne="ख")
    Post.objects.create(title_ne="ग")
    ContactMessage.objects.create(name="A", message="B")
    ContactMessage.objects.create(name="C", message="D", handled=True)

    data = staff.get("/api/v1/admin/dashboard/").data["data"]

    assert data["content"]["archive"] == {"published": 1, "draft": 1}
    assert data["archive"] == {"kinds": {"audio": 1}, "without_permission": 1}
    assert data["open_messages"] == 1
    assert [row["title"] for row in data["recent"]] == ["ग", "ख", "क"]
    assert data["recent"][0]["resource"] == "posts"
