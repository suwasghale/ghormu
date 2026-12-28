from uuid import uuid4

import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils import timezone

from apps.communities.models import (
    Ceremony,
    CeremonyInvitation,
    CeremonyRecord,
    Community,
    CommunityAssignment,
    Contribution,
    Family,
    HouseholdContact,
    SagunNotice,
)
from tests.cash import balance_cash

pytestmark = pytest.mark.django_db
root = "/api/v1/communities/"
base = root + "ghale/"


@pytest.fixture
def setup(api_client, user, other_user):
    group = Community.objects.get(slug="ghale")
    group.administrators.add(user)
    other_user.is_verified = True
    other_user.save()
    api_client.force_authenticate(user)
    host = Family.objects.create(community=group, code="GH001", representative="Host")
    giver = Family.objects.create(community=group, code="GH002", representative="Giver")
    events = [
        Ceremony.objects.create(
            host=host, kind="other", recipient=str(i), date="2026-12-15"
        )
        for i in range(2)
    ]

    def grant(role, event=None):
        response = api_client.post(
            base + "roles/",
            {"email": other_user.email, "role": role, "ceremony": event},
            format="json",
        )
        assert response.status_code == 200, response.data
        api_client.force_authenticate(other_user)
        assert api_client.get(root).json()[0]["role"] == role
        return response.data["id"]

    return grant, events, giver


@pytest.mark.parametrize(
    ("role", "allowed"),
    [
        ("collector", set()),
        ("verifier", set()),
        ("secretary", {"meetings", "tree"}),
        ("treasurer", {"treasury", "welfare", "history"}),
        ("auditor", {"history"}),
    ],
)
def test_role_boundaries(api_client, setup, role, allowed):
    grant, events, _ = setup
    grant(role, events[0].pk if role in ("collector", "verifier") else None)
    for route in (
        "tree",
        "history",
        "accounts",
        "roles",
        "backups",
        "treasury",
        "welfare",
        "meetings",
        "dashboard",
    ):
        response = api_client.get(base + route + "/")
        assert response.status_code == (200 if route in allowed else 404), (
            role,
            route,
            response.data,
        )
        if route == "history" and route in allowed:
            assert response.json()["read_only_register"] == (role == "auditor")
        if route == "tree" and route in allowed:
            assert not response.json()["manage_handover"]
    for route in (
        "roles",
        "tree/priorities",
        "tree/delegations",
        "accounts",
        "backups",
    ):
        assert api_client.post(base + route + "/", {}, format="json").status_code == 404
    assert api_client.post(
        base + "families/", {"code": "GH003", "representative": "New"}, format="json"
    ).status_code == (201 if role == "secretary" else 404)
    assert api_client.get(base + "ceremonies/").status_code == 200


@pytest.mark.parametrize("role", ["collector", "verifier"])
def test_roster_aliases_without_per_family_queries(api_client, setup, role):
    grant, events, giver = setup
    grant(role, events[0].pk)
    with CaptureQueriesContext(connection) as small:
        assert len(api_client.get(base + "families/").json()) == 2
    Family.objects.create(
        community=giver.community,
        code="GH003",
        representative="New",
        aliases=["Former"],
    )
    with CaptureQueriesContext(connection) as large:
        roster = api_client.get(base + "families/").json()
    assert len(large) <= len(small)
    row = next(r for r in roster if r["code"] == "GH003")
    assert set(row) == {"id", "code", "representative", "aliases"}
    assert row["aliases"] == ["Former"]


def test_scoped_collection_and_revoke(api_client, setup, user):
    grant, events, giver = setup
    first, second = events
    link = grant("collector", first.pk)
    assert set(api_client.get(base + "families/").json()[0]) == {
        "id",
        "code",
        "representative",
    }
    events = api_client.get(base + "ceremonies/").json()
    assert len(events) == 1 and events[0]["collection_only"]
    path = base + f"ceremonies/{first.pk}/"
    wrong = base + f"ceremonies/{second.pk}/contributions/"
    data = {"family": giver.pk, "amount": "55.00", "contributor": "Giver"}
    assert api_client.get(wrong).status_code == 404
    assert api_client.post(wrong, data, format="json").status_code == 404
    assert (
        api_client.post(path + "contributions/", data, format="json").status_code == 201
    )
    assert api_client.post(path + "handover/", {}).status_code == 404
    assert api_client.post(path + "contributions/1/corrections/", {}).status_code == 404
    member = CommunityAssignment.objects.get(pk=link).member
    api_client.force_authenticate(user)
    assert api_client.post(base + f"roles/{link}/revoke/", {}).status_code == 200
    api_client.force_authenticate(member)
    assert api_client.get(root).json() == []
    assert api_client.get(path + "contributions/").status_code == 404
    assert (
        api_client.post(path + "contributions/", data, format="json").status_code == 404
    )
    assert Contribution.objects.count() == 1


def test_verifier_only_closes_assigned_event(api_client, setup, user):
    grant, events, giver = setup
    first, second = events
    Contribution.objects.create(
        ceremony=first, family=giver, amount=55, contributor="Name", recorded_by=user
    )
    balance_cash(api_client, base + f"ceremonies/{first.pk}/")
    grant("verifier", first.pk)
    assert api_client.get(base + "ceremonies/").json()[0]["read_only_register"]
    data = {"expected_total": "55", "gift_cost": "10"}
    assert (
        api_client.post(base + f"ceremonies/{second.pk}/handover/", data).status_code
        == 404
    )
    assert (
        api_client.post(base + f"ceremonies/{first.pk}/contributions/", {}).status_code
        == 404
    )
    assert (
        api_client.post(base + f"ceremonies/{first.pk}/handover/", data).status_code
        == 200
    )


def test_owner_cannot_assign_foreign_event_or_escalate(api_client, setup, other_user):
    other = Community.objects.create(name="Tamang", code_prefix="TA", slug="tamang")
    home = Family.objects.create(code="TA001", community=other, representative="Host")
    event = Ceremony.objects.create(
        host=home, date="2026-10-10", kind="other", recipient="Other"
    )
    data = {"email": other_user.email, "role": "collector", "ceremony": event.pk}
    assert api_client.post(base + "roles/", data).status_code == 404
    assert api_client.post(base + "roles/", data | {"role": "owner"}).status_code == 400
    assert not CommunityAssignment.objects.exists()


def test_readiness_uses_official_roster_without_host_or_other_ceremonies(
    api_client, setup, user
):
    grant, (event, other), giver = setup
    notice = SagunNotice.objects.create(
        id=uuid4(),
        submission_id=uuid4(),
        ceremony=event,
        host=event.host,
        recipient="Test",
        kind="other",
        updated_by=user,
    )
    for family in (event.host, giver):
        HouseholdContact.objects.create(
            family=family,
            residence="other",
            place="Private village",
            collection_names="Maya,Dawa" if family == giver else "Host secret",
            phone="1234567890",
            channel="manual",
            notice_language="ne",
            revision=1,
            submission_id=uuid4(),
            updated_by=user,
        )
        invitation = CeremonyInvitation.objects.create(
            notice=notice, family=family, due_at=timezone.now(), wave=1, state="done"
        )
        for section, answer in (("reply", "attending"), ("visit", "present")):
            CeremonyRecord.objects.create(
                notice=notice,
                invitation=invitation,
                section=section,
                answer=answer,
                revision=1,
                submission_id=uuid4(),
                updated_by=user,
            )
    events = {
        e["id"]: e["readiness"] for e in api_client.get(base + "ceremonies/").json()
    }
    assert events[other.pk]["expected"] is None
    assert events[event.pk] == {
        "expected": [giver.pk],
        "areas": {str(giver.pk): "other"},
        "search_names": {str(giver.pk): ["Maya", "Dawa"]},
        "invitations": {"done": 1},
        "attending": 1,
        "present": 1,
        "absent": 0,
        "requests": 0,
    }
    history = api_client.get(base + "history/").json()
    assert {e["id"]: e["readiness"] for e in history["ceremonies"]} == events
    grant("collector", event.pk)
    assert [e["readiness"] for e in api_client.get(base + "ceremonies/").json()] == [
        events[event.pk]
    ]


def test_two_recorders_hold_handover_until_finished_or_released(
    api_client, setup, user, other_user
):
    grant, (event, other), giver = setup
    grant("collector", event.pk)
    path = base + f"ceremonies/{event.pk}/"
    devices = path + "devices/"
    first, second = str(uuid4()), str(uuid4())

    def post(action, **data):
        return api_client.post(devices, {"action": action, **data}, format="json")

    assert (
        api_client.post(
            base + f"ceremonies/{other.pk}/devices/",
            {"action": "register", "token": first, "label": "A"},
        ).status_code
        == 404
    )
    for token in (first, first, second):
        row = post("register", token=token, label="Desk")
        assert row.status_code == 200
        assert "token" not in row.data
    assert len(api_client.get(devices).data) == 2
    payload = {
        "family": giver.pk,
        "contributor": "Gift",
        "amount": "55",
        "recorder_token": first,
        "offline_owner": str(other_user.pk),
        "submission_id": str(uuid4()),
    }
    for _ in range(2):
        receipt = api_client.post(path + "contributions/", payload, format="json")
        assert receipt.status_code in (200, 201)
        assert "recorder_token" not in receipt.data
    assert Contribution.objects.filter(ceremony=event).count() == 1
    assert post("sync", token=first).data["synced_at"]
    assert post("release", device=row.data["id"], reason="Lost").status_code == 404
    finished = post("finish", token=first).data["finished_at"]
    assert finished and post("finish", token=first).data["finished_at"] == finished
    assert (
        api_client.post(
            path + "contributions/",
            {
                "family": giver.pk,
                "contributor": "X",
                "amount": "1",
                "recorder_token": first,
            },
        ).status_code
        == 404
    )
    api_client.force_authenticate(user)
    assert post("finish", token=second).status_code == 404
    balance_cash(api_client, path)
    close = {"expected_total": "55", "gift_cost": "5"}
    assert api_client.post(path + "handover/", close).status_code == 400
    assert post("release", device=row.data["id"], reason=" ").status_code == 400
    released = post(
        "release", device=row.data["id"], reason="Paper register checked"
    ).data
    assert released["released_by"] and not released["synced_at"]
    assert api_client.post(path + "handover/", close).status_code == 200
    assert post("register", token=str(uuid4()), label="Late").status_code == 400


def test_comparison_history_is_scoped_and_owner_only(api_client, setup, user):
    grant, (event, _), giver = setup
    foreign = Community.objects.create(slug="other", code_prefix="OT", name="Other")
    outsider = Family.objects.create(
        community=foreign, code="OT01", representative="Other"
    )
    other = Ceremony.objects.create(
        host=outsider, kind="other", recipient="Other", date="2026-12-01"
    )
    for ceremony, home in (
        (event, giver),
        (other, outsider),
        (other, giver),
        (event, outsider),
    ):
        Contribution.objects.create(
            ceremony=ceremony,
            family=home,
            amount=45,
            contributor="Test",
            recorded_by=user,
        )
    response = api_client.get(base + "tree/")
    assert response.json()["contribution_events"] == {str(giver.pk): [event.pk]}
    grant("secretary")
    assert api_client.get(base + "tree/").json()["contribution_events"] is None


def test_settlement_requires_current_counts_and_preserves_discrepancies(
    api_client, setup, user, other_user
):
    grant, (event, other), giver = setup
    row = Contribution.objects.create(
        ceremony=event, family=giver, amount="55.25", contributor="A", recorded_by=user
    )
    second = Family.objects.create(
        community=giver.community, code="GH003", representative="B"
    )
    Contribution.objects.create(
        ceremony=event,
        family=second,
        amount=10,
        contributor="B",
        recorded_by=other_user,
    )
    path = base + f"ceremonies/{event.pk}/"
    url = path + "cash-counts/"
    close = {"expected_total": "65.25", "gift_cost": "5"}

    def post(data):
        return api_client.post(url, data, format="json")

    assert api_client.post(path + "handover/", close).status_code == 400
    a, b = api_client.get(url).json()["collectors"]
    data = {
        "request_id": str(uuid4()),
        "collector": a["collector"],
        "basis": a["basis"],
        "previous": 0,
        "denominations": {"50": 1},
        "loose": "0.25",
    }
    assert post(data).status_code == 400
    data["reason"] = "Missing five rupees"
    assert post(dict(data, denominations={"99": 1})).status_code == 400
    assert post(data).status_code == 200
    result = post(data).json()["collectors"][0]
    assert not result["balanced"] and len(result["history"]) == 1
    assert post(dict(data, loose="5.25")).status_code == 400
    next_count = dict(
        data, request_id=str(uuid4()), reason="Found the missing note", loose="5.25"
    )
    assert post(next_count).status_code == 400
    next_count["previous"] = result["history"][0]["id"]
    result = post(next_count).json()["collectors"][0]
    assert result["balanced"] and len(result["history"]) == 2
    assert api_client.post(path + "handover/", close).status_code == 400
    row.revision = 1
    row.save()
    close["expected_revisions"] = 1
    assert (
        post(
            dict(
                data,
                request_id=str(uuid4()),
                collector=b["collector"],
                basis=b["basis"],
                denominations={"10": 1},
                loose="0",
            )
        ).status_code
        == 200
    )
    assert api_client.post(path + "handover/", close).status_code == 400
    recount = dict(
        next_count, previous=result["history"][-1]["id"], request_id=str(uuid4())
    )
    assert post(recount).status_code == 400
    recount["basis"] = {str(row.pk): 1}
    assert post(recount).status_code == 200
    assert api_client.post(path + "handover/", close).status_code == 200
    assert post(dict(recount, request_id=str(uuid4()))).status_code == 400
    assert api_client.get(url).json()["finalized_at"]
    grant("verifier", other.pk)
    assert api_client.get(url).status_code == 404
    assert post(recount).status_code == 404
