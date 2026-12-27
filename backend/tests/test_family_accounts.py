from uuid import uuid4

import pytest

from apps.communities.models import (
    Ceremony,
    Community,
    Contribution,
    Family,
    FamilyProposal,
)
from tests.cash import balance_cash

pytestmark = pytest.mark.django_db
base = "/api/v1/communities/"
mine = base + "my/households/"
admin = base + "ghale/"
accounts = admin + "accounts/"
proposal = {
    "expected_revision": 0,
    "contributor": "Corrected",
    "amount": "125.50",
    "reason": "Recounted",
}


@pytest.fixture
def ledger(api_client, user, other_user):
    group = Community.objects.get(slug="ghale")
    group.administrators.add(user)
    a, b, c = [
        Family.objects.create(
            community=group, code=f"GH00{i}", representative=f"Name{i}"
        )
        for i in range(1, 4)
    ]

    def record(host, family, name):
        event, _ = Ceremony.objects.get_or_create(
            host=host, kind="other", date="2026-11-02", recipient=host.code
        )
        return Contribution.objects.create(
            ceremony=event,
            family=family,
            amount=100,
            contributor=name,
            recorded_by=user,
        )

    given = record(b, a, "Given")
    record(a, b, "Received")
    hidden = record(b, c, "Private")
    api_client.force_authenticate(user)
    res = api_client.post(accounts, {"family": a.pk, "email": other_user.email})
    assert res.status_code == 200, res.data
    api_client.force_authenticate(other_user)
    return a, given, hidden, res.data["id"]


def test_private_snapshot_and_revocation(
    ledger, api_client, user, other_user, unverified_user
):
    family, given, hidden, link = ledger
    response = api_client.get(mine)
    assert response["Cache-Control"] == "private, no-store"
    assert b"Private" not in response.content and b"Name3" not in response.content
    assert {e["contributor"] for e in response.data["households"][0]["entries"]} == {
        "Given",
        "Received",
    }
    assert api_client.get(admin + "history/").status_code == 404
    assert api_client.get(accounts).status_code == 404
    assert (
        api_client.post(
            f"{mine}{link}/entries/{hidden.pk}/requests/", proposal
        ).status_code
        == 404
    )
    api_client.force_authenticate(user)
    assert (
        api_client.post(
            f"{mine}{link}/entries/{given.pk}/requests/", proposal
        ).status_code
        == 404
    )
    assert (
        api_client.post(
            accounts, {"family": family.pk, "email": unverified_user.email}
        ).status_code
        == 404
    )
    other = Community.objects.create(name="Other", slug="other", code_prefix="OT")
    other.administrators.add(user)
    assert (
        api_client.post(
            base + "other/accounts/", {"family": family.pk, "email": other_user.email}
        ).status_code
        == 404
    )
    assert api_client.post(f"{base}other/accounts/{link}/revoke/").status_code == 404
    assert api_client.post(f"{accounts}{link}/revoke/").status_code == 204
    api_client.force_authenticate(other_user)
    assert api_client.get(mine).data["households"] == []
    assert (
        api_client.post(
            f"{mine}{link}/entries/{given.pk}/requests/", proposal
        ).status_code
        == 404
    )


@pytest.mark.parametrize("decision", ["approved", "declined", "stale", "revoked"])
def test_review(ledger, api_client, user, other_user, decision):
    _, row, _, link = ledger
    url = f"{mine}{link}/entries/{row.pk}/requests/"
    item = api_client.post(url, proposal).data
    assert api_client.post(url, proposal).data == item
    assert FamilyProposal.objects.count() == 1
    row.refresh_from_db()
    assert row.amount == 100
    review = f"{admin}requests/{item['id']}/review/"
    assert api_client.post(review, {"decision": "approved"}).status_code == 404
    api_client.force_authenticate(user)
    handover = f"{admin}ceremonies/{row.ceremony_id}/handover/"
    assert (
        api_client.post(
            handover, {"gift_cost": "0", "expected_total": "200"}
        ).status_code
        == 400
    )
    assert api_client.get(accounts).data["requests"][0]["id"] == item["id"]
    if decision == "stale":
        row.revision = 1
        row.save()
        assert api_client.post(review, {"decision": "approved"}).status_code == 400
        decision = "declined"
    if decision == "revoked":
        assert api_client.post(f"{accounts}{link}/revoke/").status_code == 204
        assert api_client.post(review, {"decision": "approved"}).status_code == 404
        assert FamilyProposal.objects.get().decision == "revoked"
        return
    assert api_client.post(review, {"decision": decision}).status_code == 200
    assert api_client.post(review, {"decision": decision}).status_code == 404
    row.refresh_from_db()
    if decision == "approved":
        assert row.corrections.get().actor == user and str(row.amount) == "125.50"
    else:
        assert row.amount == 100 and not row.corrections.exists()
    balance_cash(api_client, handover.removesuffix("handover/"))
    assert (
        api_client.post(
            handover,
            {
                "gift_cost": "0",
                "expected_total": str(100 + row.amount),
                "expected_revisions": row.revision,
            },
        ).status_code
        == 200
    )
    api_client.force_authenticate(other_user)
    assert (
        api_client.get(mine).data["households"][0]["requests"][0]["decision"]
        == decision
    )
    assert (
        api_client.post(
            url, {**proposal, "expected_revision": row.revision, "amount": "55"}
        ).status_code
        == 400
    )


def test_passbook_correction_retry_after_review(ledger, api_client, user, other_user):
    _, row, _, link = ledger
    url = f"{mine}{link}/entries/{row.pk}/requests/"
    payload = {**proposal, "submission_id": str(uuid4())}
    first = api_client.post(url, payload, format="json").json()
    api_client.force_authenticate(user)
    assert (
        api_client.post(
            f"{admin}requests/{first['id']}/review/", {"decision": "declined"}
        ).status_code
        == 200
    )
    api_client.force_authenticate(other_user)
    retry = api_client.post(url, payload, format="json").json()
    assert retry["decision"] == "declined" and retry["reviewed_at"]
    assert retry["submission_id"] == payload["submission_id"]
    assert (
        api_client.post(url, {**payload, "amount": "132.00"}, format="json").status_code
        == 400
    )
    assert FamilyProposal.objects.count() == 1
    assert api_client.get(mine).json()["households"][0]["requests"] == [retry]
