"""
The public website's content: what visitors can see, and who can edit it.
"""

from __future__ import annotations

from datetime import timedelta

import pytest
from django.utils import timezone

from apps.public_content.api.serializers import ProjectAdminSerializer
from apps.public_content.models import (
    ArchiveItem,
    Event,
    MapPlace,
    Post,
    Project,
    ProjectFinance,
)
from tests.factories import StaffUserFactory, UserFactory

pytestmark = pytest.mark.django_db

PUBLISHED = {"status": "published"}


def _results(response):
    assert response.status_code == 200, response.content
    return response.data["data"]["results"]


# =============================================================================
# Visibility
# =============================================================================


def test_only_published_posts_are_public(api_client):
    Post.objects.create(title_ne="प्रकाशित", title_en="Published", **PUBLISHED)
    Post.objects.create(title_ne="मस्यौदा", title_en="Draft")
    Post.objects.create(
        title_ne="पछि",
        title_en="Scheduled",
        status="published",
        published_at=timezone.now() + timedelta(days=1),
    )

    titles = [
        row["title"]
        for row in _results(api_client.get("/api/v1/content/posts/?lang=en"))
    ]

    assert titles == ["Published"]


def test_a_draft_post_page_is_not_found(api_client):
    post = Post.objects.create(title_ne="मस्यौदा", title_en="Secret draft")

    assert api_client.get(f"/api/v1/content/posts/{post.slug}/").status_code == 404


def test_posts_are_served_in_the_requested_language_with_nepali_fallback(api_client):
    post = Post.objects.create(
        title_ne="गाउँ सभा", title_en="", summary_ne="सबै आउनुहोस्", **PUBLISHED
    )

    nepali = api_client.get(f"/api/v1/content/posts/{post.slug}/?lang=ne").data["data"]
    english = api_client.get(f"/api/v1/content/posts/{post.slug}/?lang=en").data["data"]

    assert nepali["title"] == "गाउँ सभा"
    # No English yet: the Nepali text, not a blank heading.
    assert english["title"] == "गाउँ सभा"


def test_posts_filter_by_kind_and_pinned_first(api_client):
    Post.objects.create(title_ne="क", title_en="Old news", **PUBLISHED)
    Post.objects.create(
        title_ne="ख", title_en="Notice", kind="announcement", **PUBLISHED
    )
    Post.objects.create(
        title_ne="ग", title_en="Pinned news", is_pinned=True, **PUBLISHED
    )

    news = [
        row["title"]
        for row in _results(api_client.get("/api/v1/content/posts/?kind=news&lang=en"))
    ]

    assert news == ["Pinned news", "Old news"]


def test_post_body_is_sanitised_on_save():
    post = Post.objects.create(
        title_ne="क", body_ne='<p onclick="x()">नमस्ते</p><script>alert(1)</script>'
    )

    assert "<script>" not in post.body_ne
    assert "onclick" not in post.body_ne
    assert "नमस्ते" in post.body_ne


def test_post_slug_comes_from_the_english_title_and_stays_unique():
    first = Post.objects.create(title_ne="क", title_en="Village Meeting")
    second = Post.objects.create(title_ne="ख", title_en="Village Meeting")
    nepali_only = Post.objects.create(title_ne="गाउँ सभा")

    assert first.slug == "village-meeting"
    assert second.slug == "village-meeting-2"
    assert nepali_only.slug.startswith("post-")


def test_events_split_into_upcoming_and_past(api_client):
    today = timezone.localdate()
    Event.objects.create(
        title_ne="आगामी",
        title_en="Upcoming",
        starts_on=today + timedelta(days=5),
        **PUBLISHED,
    )
    Event.objects.create(
        title_ne="चलिरहेको",
        title_en="Running",
        starts_on=today - timedelta(days=1),
        ends_on=today + timedelta(days=1),
        **PUBLISHED,
    )
    Event.objects.create(
        title_ne="सकिएको",
        title_en="Past",
        starts_on=today - timedelta(days=30),
        **PUBLISHED,
    )

    upcoming = [
        row["title"]
        for row in _results(
            api_client.get("/api/v1/content/events/?when=upcoming&lang=en")
        )
    ]
    past = [
        row["title"]
        for row in _results(api_client.get("/api/v1/content/events/?when=past&lang=en"))
    ]

    assert upcoming == ["Running", "Upcoming"]
    assert past == ["Past"]


def test_spending_requires_date_and_public_source(api_client):
    project = Project.objects.create(title_ne="पानी", budget_npr=100, **PUBLISHED)
    path = "/api/v1/content/projects/"
    assert _results(api_client.get(path))[0]["spent_npr"] is None
    today = timezone.now().date()
    for data in [
        {"spent_npr": 0},
        {"spent_npr": 5, "spending_as_of": today, "spending_source": " "},
        {
            "spent_npr": 1,
            "spending_as_of": today + timedelta(days=2),
            "spending_source": "Report",
        },
    ]:
        assert not ProjectAdminSerializer(project, data=data, partial=True).is_valid()
    for amount in (0, 125):
        form = ProjectAdminSerializer(
            project,
            partial=True,
            data={
                "spent_npr": amount,
                "spending_as_of": today,
                "spending_source": "Municipal report",
            },
        )
        assert form.is_valid(), form.errors
        form.save()
        row = _results(api_client.get(path))[0]
        assert row["spent_npr"] == amount
        assert row["spending_source"] == "Municipal report"
        assert row["spending_as_of"] == today.isoformat()


def test_completed_projects_report_full_progress(api_client):
    Project.objects.create(title_ne="खानेपानी", stage="completed", **PUBLISHED)

    (project,) = _results(api_client.get("/api/v1/content/projects/"))

    assert project["progress"] == 100


def test_archive_hides_items_without_consent_and_satellite_views(api_client):
    ArchiveItem.objects.create(
        title_ne="सहमति",
        title_en="Consented",
        consent_confirmed=True,
        year=1990,
        **PUBLISHED,
    )
    ArchiveItem.objects.create(
        title_ne="बिना", title_en="No consent", year=1991, **PUBLISHED
    )
    ArchiveItem.objects.create(
        title_ne="भू-उपग्रह",
        title_en="Satellite",
        kind="satellite",
        year=2006,
        credit="Imagery: Google, Maxar Technologies",
        consent_confirmed=True,
        **PUBLISHED,
    )

    archive = [
        row["title"]
        for row in _results(api_client.get("/api/v1/content/archive/?lang=en"))
    ]
    satellite = [
        row["title"]
        for row in _results(
            api_client.get("/api/v1/content/archive/?kind=satellite&lang=en")
        )
    ]

    assert archive == ["Consented"]
    assert satellite == ["Satellite"]


def test_archive_filters_by_decade(api_client):
    ArchiveItem.objects.create(
        title_ne="क", title_en="1985", year=1985, consent_confirmed=True, **PUBLISHED
    )
    ArchiveItem.objects.create(
        title_ne="ख", title_en="1993", year=1993, consent_confirmed=True, **PUBLISHED
    )

    nineties = [
        row["title"]
        for row in _results(
            api_client.get("/api/v1/content/archive/?decade=1997&lang=en")
        )
    ]

    assert nineties == ["1993"]


def test_public_reads_are_cacheable_per_language(api_client):
    response = api_client.get("/api/v1/content/posts/")

    assert "public" in response["Cache-Control"]
    assert "Accept-Language" in response["Vary"]


# =============================================================================
# Editing
# =============================================================================


@pytest.mark.parametrize(
    "resource", ["posts", "events", "projects", "archive", "places"]
)
def test_content_admin_is_staff_only(api_client, resource):
    url = f"/api/v1/admin/{resource}/"

    assert api_client.get(url).status_code == 401

    api_client.force_authenticate(UserFactory())
    assert api_client.get(url).status_code == 403

    api_client.force_authenticate(StaffUserFactory())
    assert api_client.get(url).status_code == 200


def test_staff_can_publish_a_post(api_client):
    api_client.force_authenticate(StaffUserFactory())

    response = api_client.post(
        "/api/v1/admin/posts/",
        {"title_ne": "गाउँ सभा", "title_en": "Village meeting", "status": "published"},
        format="json",
    )

    assert response.status_code == 201, response.content
    assert Post.objects.published().filter(slug="village-meeting").exists()


def test_a_post_cannot_take_a_reserved_address(api_client):
    api_client.force_authenticate(StaffUserFactory())

    response = api_client.post(
        "/api/v1/admin/posts/",
        {"title_ne": "क", "slug": "announcements"},
        format="json",
    )

    assert response.status_code == 400
    assert "slug" in response.data["errors"]


def test_an_archive_item_needs_consent_before_publishing(api_client):
    api_client.force_authenticate(StaffUserFactory())

    response = api_client.post(
        "/api/v1/admin/archive/",
        {"title_ne": "पुरानो तस्बिर", "status": "published"},
        format="json",
    )

    assert response.status_code == 400
    assert "consent_confirmed" in response.data["errors"]


def test_a_satellite_image_needs_its_credit_and_year(api_client):
    api_client.force_authenticate(StaffUserFactory())

    response = api_client.post(
        "/api/v1/admin/archive/",
        {"title_ne": "भू-उपग्रह", "kind": "satellite", "consent_confirmed": True},
        format="json",
    )

    assert response.status_code == 400
    assert {"credit", "year"} <= set(response.data["errors"])


def test_an_event_cannot_end_before_it_starts(api_client):
    api_client.force_authenticate(StaffUserFactory())

    response = api_client.post(
        "/api/v1/admin/events/",
        {"title_ne": "क", "starts_on": "2026-11-10", "ends_on": "2026-11-01"},
        format="json",
    )

    assert response.status_code == 400
    assert "ends_on" in response.data["errors"]


def test_image_addresses_must_be_uploads_or_https(api_client):
    api_client.force_authenticate(StaffUserFactory())

    bad = api_client.post(
        "/api/v1/admin/posts/",
        {"title_ne": "क", "image_url": "javascript:alert(1)"},
        format="json",
    )
    good = api_client.post(
        "/api/v1/admin/posts/",
        {"title_ne": "ख", "image_url": "/api/media/uploads/a.webp"},
        format="json",
    )

    assert bad.status_code == 400
    assert good.status_code == 201


# =============================================================================
# Village map
# =============================================================================


def test_the_school_is_on_the_map_from_the_start(api_client):
    rows = _results(api_client.get("/api/v1/content/places/?lang=en"))
    school = next(row for row in rows if row["name"] == "Ghormu Primary School")

    assert school["category"] == "school"
    # Numbers the map can use as they are, not strings.
    assert school["latitude"] == pytest.approx(28.01027)
    assert school["longitude"] == pytest.approx(85.254317)


def test_only_published_places_are_on_the_map(api_client):
    MapPlace.objects.create(name_ne="मस्यौदा", latitude="28.01", longitude="85.25")
    MapPlace.objects.create(
        name_ne="गुम्बा",
        name_en="Gompa",
        category="sacred",
        latitude="28.012",
        longitude="85.251",
        **PUBLISHED,
    )

    names = [
        row["name"]
        for row in _results(api_client.get("/api/v1/content/places/?lang=en"))
    ]
    sacred = _results(api_client.get("/api/v1/content/places/?category=sacred"))

    assert "Gompa" in names
    assert "मस्यौदा" not in names
    assert [row["category"] for row in sacred] == ["sacred"]


def test_a_place_far_from_ghormu_is_refused(api_client):
    api_client.force_authenticate(StaffUserFactory())

    # Latitude and longitude swapped: the most common mistake.
    response = api_client.post(
        "/api/v1/admin/places/",
        {"name_ne": "धारा", "latitude": "85.254317", "longitude": "28.010270"},
        format="json",
    )

    assert response.status_code == 400
    assert {"latitude", "longitude"} <= set(response.data["errors"])


def test_staff_can_add_a_place(api_client):
    api_client.force_authenticate(StaffUserFactory())

    response = api_client.post(
        "/api/v1/admin/places/",
        {
            "name_ne": "धारा",
            "name_en": "Water tap",
            "category": "water",
            "latitude": "28.0141",
            "longitude": "85.2519",
            "status": "published",
        },
        format="json",
    )

    assert response.status_code == 201, response.content
    assert MapPlace.objects.published().filter(name_en="Water tap").exists()


def test_finance_records_are_project_scoped_and_public_only_after_review(api_client):
    project = Project.objects.create(title_ne="Water", **PUBLISHED)
    other = Project.objects.create(title_ne="Draft")
    url = "/api/v1/admin/project-finances/"
    public = "/api/v1/content/projects/?lang=en"
    data = {
        "project": str(project.pk),
        "entry_type": "expense",
        "reference": "E1",
        "recorded_on": "2025-01-12",
        "amount_npr": 150,
        "description_ne": "पाइप",
        "description_en": "Pipes",
        "source_ne": "गाउँ",
        "source_en": "Community",
        "document_url": "/api/media/public/test.pdf",
        "status": "draft",
    }
    api_client.force_authenticate(UserFactory())
    assert api_client.post(url, data, format="json").status_code == 403
    api_client.force_authenticate(StaffUserFactory())
    for bad in [
        {"amount_npr": 0},
        {"recorded_on": "2099-01-01"},
        {"document_url": "https://example.org/a.mp3"},
    ]:
        assert api_client.post(url, {**data, **bad}, format="json").status_code == 400
    res = api_client.post(url, data, format="json")
    assert res.status_code == 201, res.data
    assert api_client.post(url, data, format="json").status_code == 400
    assert (
        api_client.post(
            url,
            {**data, "project": str(other.pk), "status": "published"},
            format="json",
        ).status_code
        == 201
    )
    assert _results(api_client.get(public))[0]["finances"] == []
    assert api_client.delete(f"/api/v1/admin/projects/{project.pk}/").status_code == 400
    entry = ProjectFinance.objects.get(project=project)
    path = f"{url}{entry.pk}/"
    assert api_client.patch(path, PUBLISHED, format="json").status_code == 200
    assert (
        api_client.post(
            url,
            {
                **data,
                **PUBLISHED,
                "entry_type": "report",
                "amount_npr": 0,
                "reference": "R1",
                "recorded_on": "2025-01-01",
            },
            format="json",
        ).status_code
        == 201
    )
    rows = _results(api_client.get(public))[0]["finances"]
    assert [row["reference"] for row in rows] == ["E1", "R1"]
    assert rows[0]["description"] == "Pipes"
    assert rows[0]["source"] == "Community"
    assert rows[0]["document_url"] == data["document_url"]
    assert api_client.patch(path, {"status": "draft"}, format="json").status_code == 200
    assert len(_results(api_client.get(public))[0]["finances"]) == 1
