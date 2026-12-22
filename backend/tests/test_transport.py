from datetime import timedelta

import pytest
from django.core.exceptions import ValidationError

from apps.public_content.models import TransportService, nepal_today
from tests.factories import UserFactory

pytestmark = pytest.mark.django_db
URL = "/api/v1/content/transport/"


def service(**fields):
    return TransportService.objects.create(
        **{
            "operator": "Test",
            "vehicle": "jeep",
            "direction": "to",
            "stop_ne": "test",
            "pickup_ne": "test",
            "published": True,
            "verified_on": nepal_today(),
            "phone": "9800000000",
            **fields,
        }
    )


def test_visibility_and_consent(api_client):
    today = nepal_today()
    service(verified_on=today - timedelta(days=30))
    service(published=False)
    service(verified_on=today + timedelta(days=1))
    hidden = service(verified_on=today - timedelta(days=29))
    public = service(phone_consent=True, departure="07:30", fare_npr=350)
    response = api_client.get(URL)
    assert response["Cache-Control"] == "no-store"
    first, second = response.data["data"]["services"]
    assert (first["id"], first["phone"], first["fare_npr"]) == (
        public.id,
        public.phone,
        350,
    )
    assert (second["id"], second["phone"], second["fare_npr"]) == (hidden.id, "", None)
    assert "phone_consent" not in first
    assert api_client.post(URL, {}).status_code == 405


@pytest.mark.parametrize(
    "fields",
    [
        {"verified_on": nepal_today() + timedelta(days=1)},
        {"phone_consent": True, "phone": ""},
        {"phone": "invalid"},
        {"weekdays": "8"},
    ],
)
def test_invalid_service(fields):
    with pytest.raises(ValidationError):
        service(**fields).full_clean()


def test_admin_publishes_and_withdraws_number(client, api_client):
    client.force_login(UserFactory(is_staff=True, is_superuser=True))
    base = "/django-admin/public_content/transportservice/"
    data = {
        "operator": "Test",
        "vehicle": "bus",
        "direction": "from",
        "stop_ne": "test",
        "pickup_ne": "test",
        "weekdays": ["6", "0"],
        "phone": "9800000000",
        "phone_consent": "on",
        "published": "on",
        "verified_on": nepal_today().isoformat(),
        "_save": "Save",
    }
    assert client.post(base + "add/", data).status_code == 302
    row = TransportService.objects.get()
    assert row.weekdays == "06"
    assert row.phone_consent
    del data["phone_consent"]
    assert client.post(f"{base}{row.pk}/change/", data).status_code == 302
    assert api_client.get(URL).data["data"]["services"][0]["phone"] == ""
