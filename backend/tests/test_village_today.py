from datetime import timedelta

import pytest
from django.utils import timezone

from apps.public_content.admin import UpdateForm
from apps.public_content.models import VillageUpdate
from tests.factories import UserFactory

pytestmark = pytest.mark.django_db


def test_only_current_public_reports(api_client):
    now = timezone.now()
    for topic, age in [("road", 1), ("transport", 2), ("water", -1), ("power", 0)]:
        VillageUpdate.objects.create(
            topic=topic,
            level="limited",
            note_ne="test",
            checked_at=now - timedelta(hours=age),
            valid_hours=2,
            published=topic != "power",
        )
    response = api_client.get("/api/v1/content/today/")
    assert response.status_code == 200
    assert "no-store" in response["Cache-Control"]
    (report,) = response.data["data"]["reports"]
    assert report["topic"] == "road"
    assert report["expires_at"]
    assert api_client.post("/api/v1/content/today/", {}).status_code == 405


def test_editor_rejects_future_or_excessive_lifetime():
    form = UpdateForm(
        data={
            "topic": "road",
            "level": "normal",
            "note_ne": "test",
            "checked_at": timezone.now() + timedelta(days=1),
            "valid_hours": 25,
        }
    )
    assert set(form.errors) == {"checked_at", "valid_hours"}


def test_staff_can_publish_in_nepal_time(client):
    client.force_login(UserFactory(is_staff=True, is_superuser=True))
    url = "/django-admin/public_content/villageupdate/add/"
    assert client.get(url).status_code == 200
    response = client.post(
        url,
        {
            "topic": "road",
            "level": "limited",
            "note_ne": "test",
            "checked_at_0": "2025-01-01",
            "checked_at_1": "08:45:00",
            "valid_hours": "6",
            "published": "on",
            "_save": "Save",
        },
    )
    assert response.status_code == 302
    report = VillageUpdate.objects.get(topic="road")
    assert report.checked_at.isoformat() == "2025-01-01T03:00:00+00:00"
