from datetime import timedelta
from unittest.mock import Mock

import pytest
from django.utils import timezone

from apps.public_content.models import VillageSubscription, VillageUpdate
from apps.public_content.tasks import deliver, version, village_push

pytestmark = pytest.mark.django_db


def test_subscribe_deliver_and_unsubscribe(
    settings, api_client, user, other_user, monkeypatch
):
    settings.WEB_PUSH_SECRET = "a" * 40
    url = "/api/v1/content/alerts/"
    body = {
        "endpoint": "https://fcm.googleapis.com/fcm/send/device",
        "p256dh": "a" * 87,
        "auth": "a" * 22,
        "topics": ["road"],
        "locale": "en",
    }
    assert api_client.post(url, body, format="json").status_code in (401, 403)
    api_client.force_authenticate(user)
    assert (
        api_client.post(
            url, {**body, "endpoint": "https://example.com/"}, format="json"
        ).status_code
        == 400
    )
    assert api_client.post(url, body, format="json").status_code == 204
    api_client.force_authenticate(other_user)
    assert api_client.post(url, body, format="json").status_code == 400
    api_client.post(url, {**body, "topics": []}, format="json")
    sub = VillageSubscription.objects.get()
    row = VillageUpdate.objects.create(
        topic="road", level="limited", note_ne="Notice", checked_at=timezone.now()
    )
    enqueue = Mock()
    monkeypatch.setattr(deliver, "apply_async", enqueue)
    village_push()
    enqueue.assert_not_called()
    row.published = True
    row.save()
    village_push()
    enqueue.assert_called_once()
    send = Mock()
    send.return_value.status_code = 204
    monkeypatch.setattr("apps.public_content.tasks.httpx.post", send)
    deliver(sub.pk, row.pk, version(row))
    deliver(sub.pk, row.pk, version(row))
    send.assert_called_once()
    assert send.call_args.kwargs["json"]["note"] == "Notice"
    row.checked_at -= timedelta(days=1)
    row.save()
    deliver(sub.pk, row.pk, version(row))
    send.assert_called_once()
    api_client.force_authenticate(user)
    assert (
        api_client.post(url, {**body, "topics": []}, format="json").status_code == 204
    )
    assert not VillageSubscription.objects.exists()
    api_client.post(url, body, format="json")
    row.checked_at = timezone.now()
    row.save()
    send.return_value.status_code = 410
    deliver(VillageSubscription.objects.get().pk, row.pk, version(row))
    assert not VillageSubscription.objects.exists()
