from uuid import uuid4

import pytest

from apps.communities.models import (
    Ceremony,
    Community,
    Family,
    FamilyPerson,
    HandoverPlan,
)

pytestmark = pytest.mark.django_db
base = "/api/v1/communities/ghale/"


@pytest.fixture
def setup(api_client, user):
    group = Community.objects.get(slug="ghale")
    group.administrators.add(user)
    api_client.force_authenticate(user)
    homes = [
        Family.objects.create(community=group, code=f"GH00{i}", representative=str(i))
        for i in range(1, 5)
    ]
    people = [
        FamilyPerson.objects.create(name=f"Person {i}", family=homes[j], edited_by=user)
        for i, j in enumerate([0, 1, 2, 3, 2])
    ]
    events = [
        Ceremony.objects.create(
            host=h, kind="other", recipient="Host", date="2026-12-24"
        )
        for h in homes[:2]
    ]
    order = [str(p.pk) for p in people[2:]]
    data = {
        "owner": str(user.pk),
        "submission_id": str(uuid4()),
        "hosts": {str(h.pk): 0 for h in homes[:2]},
        "verifiers": order,
        "member_homes": {str(p.pk): p.family_id for p in people[2:]},
    }

    def plan(**values):
        return api_client.post(
            base + "tree/priorities/", {**data, **values}, format="json"
        )

    return homes, people, events, data, plan


def test_priority_is_advisory_and_history_is_stable(api_client, setup, user):
    homes, people, events, data, plan = setup
    assert plan().status_code == 200
    assert plan().status_code == 200
    assert HandoverPlan.objects.count() == 1
    snapshot = api_client.get(base + "tree/").json()
    assert snapshot["families"][0]["verifier_order"] == data["verifiers"]
    assert snapshot["families"][2]["verifier_order"] == []
    rows = api_client.get(base + "ceremonies/").json()
    assert all(row["requires_verifier"] for row in rows)
    members = rows[0]["verifiers"]
    assert [m["priority"] for m in members] == [1, 2, 3]
    assert rows[1]["verifiers"] == members

    def close(event, **values):
        return api_client.post(
            base + f"ceremonies/{event.pk}/handover/",
            {"expected_total": "0", "gift_cost": "0", **values},
            format="json",
        )

    assert close(events[0]).status_code == 400
    assert close(events[0], verifier=members[1]["id"]).status_code == 400
    assert close(events[0], verifier=members[1]["id"], present=True).status_code == 200
    assert close(events[0], verifier=members[1]["id"], present=True).status_code == 200
    assert close(events[0], verifier=members[0]["id"], present=True).status_code == 400
    events[0].refresh_from_db()
    assert events[0].verified_by.person == people[3]
    assert events[0].finalized_by == user
    people[3].name = "Changed"
    people[3].save()
    assert plan(submission_id=str(uuid4())).status_code == 400
    assert (
        plan(
            submission_id=str(uuid4()),
            hosts={str(h.pk): 1 for h in homes[:2]},
            verifiers=data["verifiers"][::-1],
        ).status_code
        == 200
    )
    assert close(events[1], verifier=members[0]["id"], present=True).status_code == 400
    rows = api_client.get(base + "history/").json()["ceremonies"]
    assert (
        next(r for r in rows if r["id"] == events[0].pk)["verifier_label"]
        == "Person 3 · GH004 (#2)"
    )


def test_scope_and_invalid_lists(api_client, setup, other_user):
    homes, people, events, data, plan = setup
    first = str(people[2].pk)
    assert plan(verifiers=[first, first]).status_code == 400
    assert plan(verifiers=[]).status_code == 400
    assert plan(hosts={str(homes[2].pk): 0}).status_code == 400
    assert plan(owner=str(other_user.pk)).status_code == 403
    other = Community.objects.create(name="Other", slug="other", code_prefix="OT")
    outside = Family.objects.create(
        community=other, code="OT001", representative="Outside"
    )
    p = FamilyPerson.objects.create(name="Other", family=outside, edited_by=other_user)
    assert (
        plan(verifiers=[str(p.pk)], member_homes={str(p.pk): outside.pk}).status_code
        == 400
    )
    assert plan(hosts={str(outside.pk): 0}).status_code == 400
    api_client.force_authenticate(other_user)
    assert plan().status_code == 404
    assert not HandoverPlan.objects.exists()


def test_moved_verifier_needs_reassignment(api_client, setup):
    homes, people, events, data, plan = setup
    assert plan().status_code == 200
    original = api_client.get(base + "ceremonies/").json()[0]["verifiers"][0]
    people[2].family = homes[3]
    people[2].save()
    snapshot = api_client.get(base + "tree/").json()
    assert snapshot["families"][0]["verifier_order"] == data["verifiers"][1:]
    url = base + f"ceremonies/{events[0].pk}/handover/"
    response = api_client.post(
        url,
        {
            "expected_total": "0",
            "gift_cost": "0",
            "present": True,
            "verifier": original["id"],
        },
        format="json",
    )
    assert response.status_code == 400
    assert (
        plan(
            submission_id=str(uuid4()), hosts={str(h.pk): 1 for h in homes[:2]}
        ).status_code
        == 400
    )


def test_ceremony_only_delegation_revocation_and_receipt(
    api_client, setup, user, other_user
):
    homes, people, events, data, plan = setup
    assert plan().status_code == 200
    helper = FamilyPerson.objects.create(family=homes[2], name="Helper", edited_by=user)
    member = Family.objects.get(pk=homes[0].pk).handover_plan.members.first()
    url = base + "tree/delegations/"
    request = {
        "owner": str(user.pk),
        "submission_id": str(uuid4()),
        "ceremony": events[0].pk,
        "member": member.pk,
        "delegate": str(helper.pk),
        "household": helper.family_id,
        "authorized": True,
        "reason": "Travel",
    }

    def send(**changes):
        return api_client.post(url, {**request, **changes}, format="json")

    def close(event, grant):
        return api_client.post(
            base + f"ceremonies/{event.pk}/handover/",
            {
                "expected_total": "0",
                "gift_cost": "0",
                "present": True,
                "verifier": member.pk,
                "grant": grant,
            },
            format="json",
        )

    assert send(owner=str(other_user.pk)).status_code == 403
    assert send(authorized=False).status_code == 400
    assert send(delegate=str(people[0].pk), household=homes[0].pk).status_code == 400
    assert send(delegate=str(people[2].pk)).status_code == 400
    foreign = Community.objects.create(
        slug="outsider", name="Elsewhere", code_prefix="OT"
    )
    outside = Family.objects.create(
        community=foreign, code="OT001", representative="Other"
    )
    p = FamilyPerson.objects.create(name="Other", family=outside, edited_by=other_user)
    assert send(delegate=str(p.pk), household=outside.pk).status_code == 400
    grant = send()
    assert grant.status_code == 200, grant.content
    assert send().json() == grant.json()
    assert send(submission_id=str(uuid4())).status_code == 400
    token = grant.json()["id"]
    snapshot = api_client.get(base + "tree/").json()
    event = next(e for e in snapshot["open_events"] if e["id"] == events[0].pk)
    assert event["verifiers"][1]["grant"] == token
    assert close(events[1], token).status_code == 400
    revoke = {"submission_id": str(uuid4()), "revoke": token, "reason": "Returned"}
    assert send(**revoke).status_code == 200
    assert send(**revoke).status_code == 200
    assert close(events[0], token).status_code == 400
    new = send(submission_id=str(uuid4())).json()["id"]
    assert close(events[0], new).status_code == 200
    assert close(events[0], new).status_code == 200
    assert send(revoke=new, submission_id=str(uuid4())).status_code == 400
    events[0].refresh_from_db()
    assert events[0].verification_grant.delegate == helper
    assert (
        "Helper" in events[0].verifier_label
        and member.person.name in events[0].verifier_label
    )


def test_explicit_transfer_replaces_shared_plan_once(api_client, setup, user):
    homes, people, events, data, plan = setup
    assert plan().status_code == 200
    root = homes[2]
    root.representative_person = people[2]
    root.save()
    host = Family.objects.get(pk=homes[0].pk)
    old = host.handover_plan
    payload = {
        "submission_id": str(uuid4()),
        "family": root.pk,
        "owner": str(user.pk),
        "revision": 0,
        "roster": {str(p.pk): p.revision for p in root.people.all()},
        "representative": str(people[4].pk),
        "moving": [],
        "branch_head": None,
        "reason": "Succession",
        "transfer_hosts": {str(host.pk): str(old.pk)},
    }
    url = base + "tree/changes/"
    assert api_client.post(url, payload, format="json").status_code == 400
    payload["transfer_hosts"][str(homes[1].pk)] = str(old.pk)
    for _ in range(2):
        response = api_client.post(url, payload, format="json")
        assert response.status_code == 200, response.content
    host.refresh_from_db()
    homes[1].refresh_from_db()
    assert host.handover_plan_id == homes[1].handover_plan_id != old.pk
    assert list(host.handover_plan.members.values_list("person_id", flat=True)) == [
        people[4].pk,
        people[3].pk,
    ]
    assert old.members.count() == 3
