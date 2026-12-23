from uuid import uuid4

import pytest
from django.utils import timezone

from apps.communities.models import (
    Community,
    Family,
    FamilyAccess,
    TreasuryEntry,
    WelfareRequest,
)
from apps.communities.treasury import today
from tests.factories import UserFactory

pytestmark = pytest.mark.django_db
base = "/api/v1/communities/"
mine = base + "my/welfare/"
admin = base + "ghale/welfare/"
book = base + "ghale/treasury/"


@pytest.fixture
def setup(api_client):
    group = Community.objects.get(slug="ghale")
    member, reviewer, treasurer, outsider = [UserFactory() for _ in range(4)]
    group.administrators.add(reviewer, treasurer)
    other = Community.objects.create(slug="gongba", code_prefix="GO", name="Gongba")
    other.administrators.add(outsider)
    family = Family.objects.create(
        community=group, code="GH001", representative="Private representative"
    )
    link = FamilyAccess.objects.create(
        family=family, member=member, granted_by=reviewer
    )

    def post(user, url, **data):
        api_client.force_authenticate(user)
        return api_client.post(url, {"owner": str(user.pk), **data}, format="json")

    data = {
        "family": family.pk,
        "submission_id": str(uuid4()),
        "assistance": "medical",
        "requested": "150.25",
        "details": "Private information",
    }
    return post, data, member, reviewer, treasurer, outsider, link


def test_welfare_privacy_and_review(api_client, setup):
    post, data, member, reviewer, treasurer, outsider, link = setup
    assert api_client.get(mine).status_code == 401
    assert post(outsider, mine, **data).status_code == 403
    assert post(member, mine, **data, owner=str(outsider.pk)).status_code == 403
    first = post(member, mine, **data, approved="10").json()
    assert first["state"] == "pending" and "applicant" not in first
    assert post(member, mine, **data).json() == first
    assert post(member, mine, **{**data, "details": "changed"}).status_code == 400
    assert api_client.get(admin).status_code == 404
    api_client.force_authenticate(outsider)
    assert api_client.get(admin.replace("ghale", "gongba")).json()["cases"] == []
    assert WelfareRequest.objects.count() == 1
    review = admin + str(first["id"]) + "/review/"
    decision = {"approved": "0", "decision_note": "Not eligible"}
    assert post(outsider, review, **decision).status_code == 404
    assert (
        post(outsider, review.replace("ghale", "gongba"), **decision).status_code == 404
    )
    FamilyAccess.objects.create(
        family=link.family, member=reviewer, granted_by=treasurer
    )
    assert post(reviewer, review, **decision).status_code == 403
    assert api_client.get(mine).json()["cases"] == []
    assert post(treasurer, review, **decision).json()["state"] == "declined"
    assert post(treasurer, review, **decision).status_code == 400
    api_client.force_authenticate(member)
    response = api_client.get(mine)
    assert "no-store" in response["Cache-Control"]
    assert response.json()["cases"][0]["state"] == "declined"
    link.revoked_at = timezone.now()
    link.save()
    assert api_client.get(mine).json()["cases"] == []
    assert post(member, mine, **data).status_code == 403
    case = post(treasurer, admin, **data).json()
    assert (
        post(treasurer, admin + str(case["id"]) + "/review/", **decision).status_code
        == 403
    )


def test_welfare_payment_and_reversal(api_client, setup):
    post, data, member, reviewer, treasurer, _, _ = setup
    case = post(member, mine, **data).json()
    url = admin + str(case["id"]) + "/"
    payment = {"approved": "125.25", "handover": None}
    assert post(treasurer, url + "pay/", **payment).status_code == 403
    transfer = post(
        treasurer,
        book + "handover/",
        recipient=str(treasurer.pk),
        handover=None,
        last_entry=0,
        general=0,
        savings=0,
        emergency=0,
        note="Opening",
    ).json()
    payment["handover"] = transfer["id"]
    inbox = api_client.get(admin)
    assert "no-store" in inbox["Cache-Control"]
    assert inbox.json()["treasurer"] and inbox.json()["handover"] == transfer["id"]
    assert inbox.json()["cases"][0]["applicant"] == str(member.pk)
    assert (
        post(treasurer, url + "pay/", **{**payment, "handover": None}).status_code
        == 400
    )
    assert post(treasurer, url + "pay/", **payment).status_code == 400
    assert (
        post(
            reviewer, url + "review/", approved="151", decision_note="Too high"
        ).status_code
        == 400
    )
    assert (
        post(
            reviewer, url + "review/", approved="125.25", decision_note="Agreed"
        ).json()["state"]
        == "approved"
    )
    assert post(reviewer, url + "pay/", **payment).status_code == 403
    assert post(treasurer, url + "pay/", **payment).status_code == 400
    assert not TreasuryEntry.objects.exists()
    row = {
        "handover": transfer["id"],
        "date": today().isoformat(),
        "amount": "125.25",
        "fund": "emergency",
        "note": "Fund",
    }
    assert (
        post(
            treasurer,
            book + "entries/",
            **row,
            kind="income",
            reference="I",
            submission_id=str(uuid4()),
        ).status_code
        == 200
    )
    assert (
        post(treasurer, url + "pay/", **{**payment, "approved": "120"}).status_code
        == 400
    )
    link = FamilyAccess.objects.create(
        family_id=data["family"], member=treasurer, granted_by=reviewer
    )
    assert post(treasurer, url + "pay/", **payment).status_code == 403
    assert api_client.get(admin).json()["excluded"] == [data["family"]]
    link.revoked_at = timezone.now()
    link.save()
    paid = post(treasurer, url + "pay/", **payment).json()
    assert paid["state"] == "paid" and paid["payer"] == str(treasurer.pk)
    assert post(treasurer, url + "pay/", **payment).json() == paid
    ledger = api_client.get(book)
    assert ledger.json()["balances"]["emergency"] == "0.00"
    expense = TreasuryEntry.objects.get(kind="expense")
    assert paid["reference"] == expense.reference
    api_client.force_authenticate(member)
    passbook = api_client.get(base + "my/households/").json()["households"][0]
    assert passbook["assistance"] == [
        {
            "reference": expense.reference,
            "amount": "125.25",
            "date": expense.date.isoformat(),
            "reversed_on": None,
        }
    ]
    assert "Private information" not in str(passbook)
    api_client.force_authenticate(reviewer)
    assert api_client.get(base + "my/households/").json()["households"] == []

    assert "Private information" not in ledger.content.decode()
    assert expense.family_id is None and expense.note == "Community assistance"
    assert (
        post(
            treasurer,
            book + "entries/",
            **row,
            kind="expense",
            reference="REV",
            reversal_of=expense.pk,
            submission_id=str(uuid4()),
        ).status_code
        == 200
    )
    assert post(treasurer, url + "pay/", **payment).json()["state"] == "reversed"
    assert TreasuryEntry.objects.count() == 3
    api_client.force_authenticate(member)
    result = api_client.get(mine).json()["cases"][0]
    assert result["reversed_at"] and "payer" not in result
    summary = api_client.get(base + "my/households/").json()["households"][0]
    assert summary["assistance"][0]["reversed_on"] == today().isoformat()
