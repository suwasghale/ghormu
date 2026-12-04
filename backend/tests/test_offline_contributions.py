import uuid

import pytest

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
