from datetime import timedelta
from uuid import uuid4

import pytest
from django.utils import timezone

from apps.communities.models import (
    Ceremony,
    Community,
    Family,
    FamilyPerson,
    SagunNotice,
)

pytestmark = pytest.mark.django_db
tree = "/api/v1/communities/ghale/tree/"


@pytest.fixture
def register(api_client, user):
    group = Community.objects.get(slug="ghale")
    group.administrators.add(user)
    api_client.force_authenticate(user)
    host, home, other = [
        Family.objects.create(community=group, code=f"GH00{i}", representative=str(i))
        for i in range(1, 4)
    ]
    receiver = FamilyPerson.objects.create(
        family=home, role="main", name="Receiver", edited_by=user
    )
    data = {
        "owner": str(user.pk),
        "id": str(uuid4()),
        "revision": 0,
        "submission_id": str(uuid4()),
        "host": host.pk,
        "kind": "other",
        "recipient": "Child",
        "confirm": False,
    }
    receipt = {
        "confirm": True,
        "date": "2027-01-16",
        "venue": "Home",
        "starts_at": "10:15",
        "received_on": "2025-01-01",
        "item": "Raksi",
        "received_by": str(receiver.pk),
        "receiving_family": home.pk,
    }

    def send(**values):
        return api_client.post(tree + "sagun/", {**data, **values}, format="json")

    return send, receipt, host, other, receiver


def test_draft_confirmation_and_replay(register, api_client, other_user, mailoutbox):
    send, receipt, host, other, receiver = register
    assert send().data["revision"] == 1
    assert send().data["revision"] == 1
    assert not Ceremony.objects.exists()
    assert send(**receipt, submission_id=str(uuid4())).status_code == 400
    update = {**receipt, "revision": 1, "submission_id": str(uuid4())}
    result = send(**update)
    assert result.status_code == 200 and result.data["ceremony"]
    assert send(**update).data == result.data
    assert send(**{**update, "venue": "Changed"}).status_code == 400
    assert send(**receipt, id=str(uuid4())).status_code == 400
    assert send(revision=2, submission_id=str(uuid4())).status_code == 400
    assert Ceremony.objects.count() == 1 and not mailoutbox
    snapshot = api_client.get(tree)
    assert snapshot.json()["sagun"][0]["receiver_label"] == "GH002 · Receiver"
    assert "no-store" in result["Cache-Control"]
    api_client.force_authenticate(other_user)
    assert send().status_code == 404
    assert api_client.get(tree).status_code == 404


def test_receipt_validation(register):
    send, receipt, host, other, receiver = register
    for change in [
        {"venue": ""},
        {"confirm": False},
        {"received_on": "2027-01-17"},
        {
            "received_on": str(timezone.now().date() + timedelta(days=3)),
            "date": "2099-01-01",
        },
        {"receiving_family": other.pk},
        {"received_by": None},
    ]:
        assert send(**{**receipt, **change}).status_code == 400
    receiver.family = host
    receiver.save()
    assert send(**{**receipt, "receiving_family": host.pk}).status_code == 400
    assert not SagunNotice.objects.exists() and not Ceremony.objects.exists()


def test_receiver_must_still_be_in_plan(register, api_client, user):
    send, receipt, host, other, receiver = register
    person = FamilyPerson.objects.create(family=other, name="Second", edited_by=user)
    plan = {
        "owner": str(user.pk),
        "submission_id": str(uuid4()),
        "hosts": {str(host.pk): 0},
        "verifiers": [str(person.pk)],
        "member_homes": {str(person.pk): other.pk},
    }
    assert api_client.post(tree + "priorities/", plan, format="json").status_code == 200
    assert send(**receipt).status_code == 400
    assert (
        send(
            **{**receipt, "received_by": str(person.pk), "receiving_family": other.pk}
        ).status_code
        == 200
    )
