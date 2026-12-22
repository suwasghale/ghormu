from datetime import timedelta

import pytest

from apps.public_content.models import EmergencyContact, nepal_today
from tests.factories import UserFactory

pytestmark = pytest.mark.django_db
URL = "/api/v1/content/emergency/"


def entry(**changes):
    return {
        "service": "health",
        "name_ne": "test",
        "details_ne": "daytime",
        "verified_on": nepal_today(),
        "phone": "010000000",
        "published": True,
        "permission_confirmed": True,
        **changes,
    }


def test_directory_is_read_only_and_filters_private_or_expired_contacts(api_client):
    today = nepal_today()
    for changes in [
        {"published": False},
        {"permission_confirmed": False},
        {"verified_on": today - timedelta(days=90)},
        {"verified_on": today + timedelta(days=1)},
    ]:
        EmergencyContact.objects.create(**entry(**changes))
    public = EmergencyContact.objects.create(
        **entry(verified_on=today - timedelta(days=89))
    )
    response = api_client.get(URL)
    assert response["Cache-Control"] == "no-store"
    (row,) = response.data["data"]["contacts"]
    assert row["id"] == public.pk
    assert row["phone"] == "010000000"
    assert "permission_confirmed" not in row
    assert api_client.post(URL, {}).status_code == 405


def test_editor_must_confirm_permission_and_can_withdraw(client, api_client):
    client.force_login(UserFactory(is_staff=True, is_superuser=True))
    base = "/django-admin/public_content/emergencycontact/"
    data = entry(published="on", permission_confirmed="on", _save="Save")
    for field, value in [
        ("permission_confirmed", ""),
        ("verified_on", nepal_today() + timedelta(days=1)),
        ("phone", "not a number"),
    ]:
        response = client.post(base + "add/", {**data, field: value})
        assert field in response.context["adminform"].form.errors
    assert not EmergencyContact.objects.exists()
    assert client.post(base + "add/", data).status_code == 302
    contact = EmergencyContact.objects.get()
    path = f"{base}{contact.pk}/change/"
    assert len(api_client.get(URL).data["data"]["contacts"]) == 1
    del data["permission_confirmed"]
    del data["published"]
    assert client.post(path, data).status_code == 302
    assert api_client.get(URL).data["data"]["contacts"] == []
