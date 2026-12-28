import uuid
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import pytest
from django.db import connection, connections
from rest_framework.test import APIClient

from apps.communities.models import Ceremony, Community, Contribution, Family


@pytest.mark.django_db
def test_sync_survives_lost_response_and_preserves_other_device_conflict(
    api_client, user, other_user
):
    community = Community.objects.get(slug="ghale")
    community.administrators.add(user, other_user)
    family = Family.objects.create(
        community=community, code="GH001", representative="Host"
    )
    ceremony = Ceremony.objects.create(
        host=family, kind="other", recipient="Host", date="2026-12-04"
    )
    path = f"/api/v1/communities/ghale/ceremonies/{ceremony.pk}/contributions/"
    entry = {
        "submission_id": str(uuid.uuid4()),
        "offline_owner": str(user.pk),
        "family": family.pk,
        "contributor": "Representative",
        "amount": "100.50",
    }
    api_client.force_authenticate(other_user)
    assert api_client.post(path, entry).status_code == 400
    api_client.force_authenticate(user)
    first = api_client.post(path, entry)
    assert first.status_code == 201
    api_client.force_authenticate(other_user)
    other_entry = {
        **entry,
        "offline_owner": str(other_user.pk),
        "submission_id": str(uuid.uuid4()),
    }
    assert api_client.post(path, other_entry).status_code == 400
    api_client.force_authenticate(user)
    assert api_client.post(path, {**entry, "amount": "200.00"}).status_code == 400
    ceremony.gift_cost = 0
    ceremony.save()
    assert api_client.post(path, entry).data == first.data
    assert Contribution.objects.count() == 1
    community.administrators.remove(user)
    assert api_client.post(path, entry).status_code == 404


@pytest.mark.django_db(transaction=True)
def test_two_phones_sync_one_household_concurrently(user, other_user):
    if connection.vendor != "postgresql":
        pytest.skip("Row locking requires PostgreSQL")

    community = Community.objects.create(slug="race", name="Test", code_prefix="QA")
    community.administrators.add(user, other_user)
    host, giver = [
        Family.objects.create(community=community, code=code, representative=code)
        for code in ("QA001", "QA002")
    ]
    event = Ceremony.objects.create(
        host=host, kind="other", recipient="Host", date="2026-12-04"
    )
    path = f"/api/v1/communities/race/ceremonies/{event.pk}/contributions/"
    ready = Barrier(2, timeout=10)

    def sync(account):
        try:
            client = APIClient()
            client.force_authenticate(account)
            payload = {
                "submission_id": str(uuid.uuid4()),
                "offline_owner": str(account.pk),
                "family": giver.pk,
                "contributor": "Representative",
                "amount": "101.00" if account == user else "202.00",
            }
            ready.wait()
            response = client.post(path, payload)
            if response.status_code == 201:
                assert client.post(path, payload).data == response.data
            return response.status_code, account.pk, payload["amount"]
        finally:
            connections.close_all()

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = sorted(pool.map(sync, (user, other_user)))
    assert [result[0] for result in results] == [201, 400]
    receipt = Contribution.objects.get(ceremony=event)
    assert (receipt.recorded_by_id, str(receipt.amount)) == results[0][1:]
