from datetime import timedelta

import pytest
from django.utils import timezone

from apps.public_content.models import Project, ProjectUpdate
from tests.factories import StaffUserFactory, UserFactory

pytestmark = pytest.mark.django_db
url = "/api/v1/admin/project-updates/"


def test_project_timeline(api_client):
    project = Project.objects.create(title_ne="Road", progress=70, status="published")
    data = {
        "project": str(project.pk),
        "title_ne": "बाटो",
        "title_en": "Road base",
        "details_ne": "काम जारी छ",
        "update_type": "milestone",
        "recorded_on": "2025-01-02",
        "progress": 0,
        "status": "draft",
        "photo_url": "/api/media/now.webp",
        "before_url": "/api/media/then.webp",
        "before_date": "2024-12-10",
    }

    def current():
        response = api_client.get("/api/v1/content/projects/?lang=en")
        return response.data["data"]["results"]

    api_client.force_authenticate(UserFactory())
    assert api_client.post(url, data, format="json").status_code == 403
    api_client.force_authenticate(StaffUserFactory())
    for change in [
        {"progress": 101},
        {"progress": -1},
        {"before_date": None},
        {"before_date": "2025-01-02"},
        {"before_url": data["photo_url"]},
        {"photo_url": ""},
        {"recorded_on": "2099-01-01"},
        {"target_date": "2024-01-01"},
        {"status": "published"},
        {"photo_url": "javascript:alert(1)"},
    ]:
        assert (
            api_client.post(url, {**data, **change}, format="json").status_code == 400
        )
    res = api_client.post(url, data, format="json")
    assert res.status_code == 201, res.data
    row = ProjectUpdate.objects.get()
    path = f"{url}{row.pk}/"
    assert current()[0]["timeline"] == []
    assert (
        api_client.patch(path, {"status": "published"}, format="json").status_code
        == 400
    )
    publish = {"status": "published", "consent_confirmed": True}
    assert (
        api_client.patch(
            path,
            {
                **publish,
                "published_at": (timezone.now() + timedelta(days=2)).isoformat(),
            },
            format="json",
        ).status_code
        == 200
    )
    assert current()[0]["timeline"] == []
    assert (
        api_client.patch(
            path, {"published_at": timezone.now().isoformat()}, format="json"
        ).status_code
        == 200
    )
    delay = {
        "project": str(project.pk),
        "title_ne": "ढिलाइ",
        "details_ne": "वर्षा",
        "recorded_on": "2025-02-01",
        "update_type": "delay",
        "target_date": "2025-05-01",
        "status": "published",
    }
    assert api_client.post(url, delay, format="json").status_code == 201
    api_client.force_authenticate(None)
    (published,) = current()
    assert published["progress"] == 70
    latest, first = published["timeline"]
    assert latest["title"] == "ढिलाइ" and latest["target_date"] == "2025-05-01"
    assert first["progress"] == 0 and first["title"] == "Road base"
    assert first["before_url"] == data["before_url"]
    assert "consent_confirmed" not in first
    ProjectUpdate.objects.filter(pk=row.pk).update(consent_confirmed=False)
    assert current()[0]["timeline"] == [latest]
    Project.objects.filter(pk=project.pk).update(status="draft")
    assert current() == []
