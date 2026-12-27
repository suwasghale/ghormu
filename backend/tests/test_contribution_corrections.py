from uuid import uuid4

import pytest
from django.db import IntegrityError

from apps.communities.models import (
    Ceremony,
    Community,
    Contribution,
    ContributionCorrection,
    Family,
)
from tests.cash import balance_cash

pytestmark = pytest.mark.django_db


@pytest.fixture
def ledger(api_client, user):
    group = Community.objects.get(slug="ghale")
    group.administrators.add(user)
    host = Family.objects.create(community=group, representative="Host", code="GH001")
    family = Family.objects.create(
        community=group, representative="Branch", code="GH001-1", parent=host
    )
    event = Ceremony.objects.create(
        host=host, date="2026-11-01", recipient="Host", kind="other"
    )
    base = f"/api/v1/communities/ghale/ceremonies/{event.pk}/"
    api_client.force_authenticate(user)
    original = {
        "amount": "150.75",
        "contributor": "First",
        "family": family.pk,
        "submission_id": str(uuid4()),
        "offline_owner": str(user.pk),
    }
    res = api_client.post(base + "contributions/", original)
    assert res.status_code == 201
    path = base + f"contributions/{res.data['id']}/corrections/"
    change = {
        "expected_revision": 0,
        "request_id": str(uuid4()),
        "contributor": "Updated",
        "amount": "125.25",
        "reason": "Counted again",
    }
    return group, base, path, original, change


def test_audit_and_replay_after_handover(ledger, api_client, user, other_user):
    group, base, path, original, change = ledger
    group.administrators.add(other_user)
    api_client.force_authenticate(other_user)
    first = api_client.post(path, change)
    assert first.status_code == 200
    assert first.data["revision"] == 1
    assert api_client.post(path, change).data == first.data
    assert api_client.post(path, {**change, "amount": "300.00"}).status_code == 400
    assert (
        api_client.post(
            path, {**change, "request_id": str(uuid4()), "amount": "100.00"}
        ).status_code
        == 400
    )
    second = {
        **change,
        "expected_revision": 1,
        "request_id": str(uuid4()),
        "contributor": "Correct name",
        "reason": "Checked signature",
    }
    assert api_client.post(path, second).data["revision"] == 2
    assert ContributionCorrection.objects.count() == 2
    api_client.force_authenticate(user)
    handover = {
        "gift_cost": "25.25",
        "expected_total": "125.25",
        "expected_revisions": 1,
    }
    assert api_client.post(base + "handover/", handover).status_code == 400
    balance_cash(api_client, base)
    handover["expected_revisions"] = 2
    assert api_client.post(base + "handover/", handover).status_code == 200
    assert api_client.post(base + "contributions/", original).data["amount"] == "125.25"
    assert (
        api_client.post(
            base + "contributions/", {**original, "amount": "125.25"}
        ).status_code
        == 400
    )
    api_client.force_authenticate(other_user)
    assert api_client.post(base + "handover/", handover).status_code == 200
    assert api_client.post(path, second).status_code == 200
    assert (
        api_client.post(
            path, {**change, "expected_revision": 2, "request_id": str(uuid4())}
        ).status_code
        == 400
    )
    audit = api_client.get(base + "audit/")
    assert "no-store" in audit["Cache-Control"]
    start, edit, rename, end = audit.data
    assert start["amount"] == "150.75" and str(user.pk) in start["actor"]
    assert edit["previous_amount"] == start["amount"]
    assert edit["reason"] == change["reason"] and str(other_user.pk) in edit["actor"]
    assert rename["previous_contributor"] == "Updated"
    assert end["action"] == "handover" and str(user.pk) in end["actor"]
    assert Contribution.objects.get().recorded_by == user
    assert api_client.delete(path).status_code == 405


def test_isolation_and_invalid_changes(ledger, api_client, other_user):
    group, base, path, _, change = ledger
    for invalid in [
        {"amount": "0"},
        {"reason": "  "},
        {"family": 1},
        {"offline_owner": str(other_user.pk)},
        {"contributor": "First", "amount": "150.75"},
    ]:
        assert api_client.post(path, {**change, **invalid}).status_code == 400
    assert not ContributionCorrection.objects.exists()
    api_client.force_authenticate(other_user)
    assert api_client.get(base + "audit/").status_code == 404
    assert api_client.post(path, change).status_code == 404
    other = Community.objects.create(name="Tamang", slug="tamang", code_prefix="TA")
    other.administrators.add(other_user)
    assert api_client.post(path.replace("ghale", "tamang"), change).status_code == 404
    assert api_client.get(base.replace("ghale", "tamang") + "audit/").status_code == 404


def test_transaction_rolls_back_audit_on_write_failure(ledger, api_client, monkeypatch):
    _, _, path, _, change = ledger

    def fail(*args, **kwargs):
        raise IntegrityError("rollback")

    monkeypatch.setattr(Contribution, "save", fail)
    assert api_client.post(path, change).status_code == 500
    assert not ContributionCorrection.objects.exists()
    assert Contribution.objects.get().revision == 0
