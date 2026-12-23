from uuid import uuid4

import pytest

from apps.communities.models import Community, Family
from apps.communities.treasury import today

pytestmark = pytest.mark.django_db
base = "/api/v1/communities/ghale/treasury/"


@pytest.fixture
def ledger(api_client, user, other_user):
    group = Community.objects.get(slug="ghale")
    group.administrators.add(user)
    other = Community.objects.create(slug="gongba", name="Gongba", code_prefix="GO")
    other.administrators.add(other_user)
    a = Family.objects.create(community=group, code="GH001", representative="House")
    b = Family.objects.create(community=other, code="GO001", representative="Other")
    assert api_client.get(base).status_code == 401
    api_client.force_authenticate(other_user)
    assert api_client.get(base).status_code == 404
    api_client.force_authenticate(user)

    def post(route, **fields):
        payload = {"owner": str(user.pk), "handover": None, **fields}
        return api_client.post(base + route + "/", payload, format="json")

    return group, a, b, post


def entry(ref, **fields):
    return {
        "reference": ref,
        "amount": "10.15",
        "note": "Test",
        "date": today().isoformat(),
        "kind": "income",
        "fund": "savings",
        "submission_id": str(uuid4()),
        **fields,
    }


def test_fees_and_retry(ledger, api_client, other_user):
    group, a, b, post = ledger
    year = today().year
    fee = post("fees", year=year, amount="20.30").json()
    assert fee["households"] == [a.pk]
    assert post("fees", year=year, amount=2).status_code == 400
    new = Family.objects.create(community=group, code="GH002", representative="New")
    row = entry("fee1", kind="fee", fund="general", fee=fee["id"], family=a.pk)
    for changes in [
        {"family": b.pk},
        {"family": new.pk},
        {"amount": "0"},
        {"fund": "savings"},
        {"amount": "10.125"},
    ]:
        assert post("entries", **{**row, **changes}).status_code == 400
    assert post("entries", **row, owner=str(other_user.pk)).status_code == 403
    first = post("entries", **row)
    assert first.status_code == 200, first.data
    assert first.json() == post("entries", **row).json()
    assert post("entries", **{**row, "note": "changed"}).status_code == 400
    assert post("entries", **{**row, "submission_id": str(uuid4())}).status_code == 400
    for ref, code in [("2", 200), ("3", 400)]:
        assert (
            post(
                "entries", **{**row, "reference": ref, "submission_id": str(uuid4())}
            ).status_code
            == code
        )
    response = api_client.get(base)
    assert "no-store" in response["Cache-Control"]
    assert response.json()["balances"]["general"] == "20.30"
    assert len(response.json()["entries"]) == 2
    assert response.json()["fees"][0]["households"] == [a.pk]


def test_balances_reversals(ledger, api_client):
    _, _, _, post = ledger
    original = post("entries", **entry("A")).json()
    for fields in [{"fund": "emergency"}, {"amount": "10.16"}, {"date": "2099-01-01"}]:
        assert (
            post("entries", **entry("B", kind="expense", **fields)).status_code == 400
        )
    spending = post("entries", **entry("B", kind="expense", amount="4.02")).json()
    assert api_client.get(base).json()["balances"]["savings"] == "6.13"
    assert post("entries", **entry("C", reversal_of=original["id"])).status_code == 400
    for ref, code in [("C", 200), ("D", 400)]:
        assert (
            post(
                "entries",
                **entry(ref, kind="expense", amount="4.02", reversal_of=spending["id"]),
            ).status_code
            == code
        )
    assert api_client.get(base).json()["balances"]["savings"] == "10.15"


def test_handover(ledger, api_client, user, other_user):
    group, _, _, post = ledger
    row = entry("old")
    original = post("entries", **row).json()
    counts = {
        "recipient": str(other_user.pk),
        "last_entry": original["id"],
        "general": "0",
        "savings": "10.15",
        "emergency": "0",
        "note": "Cash checked",
    }
    assert post("handover", **counts).status_code == 400
    group.administrators.add(other_user)
    for invalid in [{"last_entry": 0}, {"savings": "10.14"}]:
        assert post("handover", **{**counts, **invalid}).status_code == 400
    handover = post("handover", **counts).json()["id"]
    assert post("entries", **row).json() == original
    assert post("entries", **entry("stale")).status_code == 400
    assert (
        post("entries", handover=handover, **entry("unauthorized")).status_code == 403
    )
    api_client.force_authenticate(other_user)
    assert (
        post(
            "entries", handover=handover, owner=str(other_user.pk), **entry("B")
        ).status_code
        == 200
    )
    assert api_client.get(base).json()["handovers"][0]["actor"] == str(user.pk)
    assert api_client.get(base.replace("ghale", "gongba")).json()["entries"] == []
