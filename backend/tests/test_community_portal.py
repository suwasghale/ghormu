from uuid import uuid4

import pytest

from apps.communities.models import Community, Contribution, FamilyPerson
from tests.cash import balance_cash


@pytest.mark.django_db
def test_separate_admins_and_ceremony_register(api_client, user, other_user):
    ghale = Community.objects.get(slug="ghale")
    tamang = Community.objects.create(slug="tamang", name="Tamang", code_prefix="TA")
    ghale.administrators.add(user)
    tamang.administrators.add(other_user)
    base = "/api/v1/communities/"
    families = base + "ghale/families/"
    events = base + "ghale/ceremonies/"
    assert api_client.get(families).status_code == 401
    api_client.force_authenticate(other_user)
    outsider = api_client.post(
        base + "tamang/families/", {"representative": "Other", "code": "TA001"}
    ).data["id"]
    assert api_client.get(families).status_code == 404
    api_client.force_authenticate(user)
    assert [row["slug"] for row in api_client.get(base).data] == ["ghale"]
    data = {"representative": "Host", "code": "GH001"}
    host = api_client.post(families, data).data["id"]
    assert api_client.post(families, data).status_code == 400
    branch = {"representative": "Child", "code": "GH001-1", "parent": host}
    assert api_client.post(families, {**branch, "parent": outsider}).status_code == 400
    family = api_client.post(families, branch).data["id"]
    ceremony = {
        "host": host,
        "kind": "chhewar",
        "date": "2026-12-04",
        "recipient": "Host",
    }
    assert api_client.post(events, ceremony).status_code == 405
    receiver = FamilyPerson.objects.create(
        family_id=family, name="Receiver", role="main", edited_by=user
    )
    notice = {
        **ceremony,
        "id": str(uuid4()),
        "owner": str(user.pk),
        "revision": 0,
        "submission_id": str(uuid4()),
        "received_by": str(receiver.pk),
        "receiving_family": family,
        "received_on": "2020-01-01",
        "starts_at": "10:30",
        "venue": "Home",
        "item": "Raksi",
        "confirm": True,
    }
    path = base + "ghale/tree/sagun/"
    assert (
        api_client.post(path, {**notice, "host": outsider}, format="json").status_code
        == 400
    )
    event = api_client.post(path, notice, format="json").data["ceremony"]
    ledger = f"{events}{event}/contributions/"
    entry = {"family": family, "contributor": "Visitor", "amount": "550.50"}
    assert api_client.post(ledger, {**entry, "family": outsider}).status_code == 400
    assert api_client.post(ledger, {**entry, "amount": 0}).status_code == 400
    assert api_client.post(ledger, entry).status_code == 201
    assert api_client.post(ledger, entry).status_code == 400
    assert Contribution.objects.get().recorded_by == user
    handover = f"{events}{event}/handover/"
    assert (
        api_client.post(
            handover, {"gift_cost": 551, "expected_total": "550.50"}
        ).status_code
        == 400
    )
    balance_cash(api_client, handover.removesuffix("handover/"))
    final = {"gift_cost": 50, "expected_total": "550.50"}
    assert api_client.post(handover, final).status_code == 400
    plan = {
        "owner": str(user.pk),
        "submission_id": str(uuid4()),
        "hosts": {str(host): 0},
        "verifiers": [str(receiver.pk)],
        "member_homes": {str(receiver.pk): family},
    }
    assert (
        api_client.post(
            base + "ghale/tree/priorities/", plan, format="json"
        ).status_code
        == 200
    )
    verifier = api_client.get(events).data[0]["verifiers"][0]["id"]
    assert (
        api_client.post(
            handover, {**final, "verifier": verifier, "present": True}
        ).status_code
        == 200
    )
    assert api_client.get(events).data[0]["gift_cost"] == "50.00"
    assert (
        api_client.post(
            handover, {"gift_cost": 40, "expected_total": "550.50"}
        ).status_code
        == 400
    )
    assert api_client.post(ledger, {**entry, "family": host}).status_code == 400
    api_client.force_authenticate(other_user)
    assert api_client.get(ledger).status_code == 404
    assert api_client.get(ledger.replace("ghale", "tamang")).status_code == 404
