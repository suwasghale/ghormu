"""Fictional Ghale rehearsal. Runs only inside pytest's isolated database."""

from datetime import timedelta
from decimal import Decimal
from uuid import uuid4

import pytest
from django.db import transaction
from django.utils import timezone

from apps.communities import models as m
from tests.cash import balance_cash

BASE = "/api/v1/communities/ghale/"


@pytest.mark.django_db
def test_pilot_two_recorders_through_handover_and_restore(
    api_client, user, other_user, mailoutbox
):
    group = m.Community.objects.get(slug="ghale")
    group.administrators.add(user)
    other_user.is_verified = True
    other_user.save()
    api_client.force_authenticate(user)
    point = transaction.savepoint()

    def post(path, **values):
        return api_client.post(BASE + path + "/", values, format="json")

    people = []
    for i in range(110):
        role = (
            "main" if i < 28 else "cheli" if i < 69 else "bhanja" if i % 2 else "bhanji"
        )
        label = f"Pilot {i + 1:03}"
        home = m.Family.objects.create(
            community=group,
            code=f"GH-{i // 55 + 1:02}-{i % 55 + 1:02}",
            representative=label,
        )
        child = i >= 69
        person = m.FamilyPerson.objects.create(
            family=home,
            role=role,
            name=label,
            participation="independent",
            edited_by=user,
            married=child,
            separated=child,
            lineage_parent=people[i - 41] if child else None,
        )
        if child:
            person.parents.add(people[i - 41])
        home.representative_person = person
        home.save()
        m.HouseholdContact.objects.create(
            family=home,
            residence=("ghormu", "bramrang", "arukharka", "other")[i % 4],
            place="Pilot area" if i % 4 == 3 else "",
            channel="manual",
            recipient=label,
            notice_language="ne",
            submission_id=uuid4(),
            revision=1,
            updated_by=user,
        )
        people.append(person)

    host, receiver = people[-1], people[0]
    assert (
        post(
            "tree/priorities",
            owner=str(user.pk),
            submission_id=str(uuid4()),
            hosts={str(host.family_id): 0},
            verifiers=[str(receiver.pk)],
            member_homes={str(receiver.pk): receiver.family_id},
        ).status_code
        == 200
    )
    today = timezone.now().date()
    notice = {
        "id": str(uuid4()),
        "submission_id": str(uuid4()),
        "owner": str(user.pk),
        "revision": 0,
        "host": host.family_id,
        "kind": "chhewar",
        "recipient": "Pilot",
        "confirm": True,
        "date": str(today + timedelta(days=4)),
        "starts_at": "10:30",
        "venue": "Pilot",
        "received_on": str(today),
        "received_by": str(receiver.pk),
        "receiving_family": receiver.family_id,
        "item": "Raksi",
    }
    for _ in range(2):
        assert post("tree/sagun", **notice).status_code == 200
    event = m.Ceremony.objects.get(host=host.family)
    path = f"ceremonies/{event.pk}/"
    snapshot = api_client.get(BASE + "ceremonies/").json()[0]
    assert set(snapshot["readiness"]["expected"]) == {p.family_id for p in people[:-1]}
    assert len(snapshot["readiness"]["areas"]) == 109
    assert [
        m.CeremonyInvitation.objects.filter(wave=wave).count() for wave in (1, 2, 3)
    ] == [40, 41, 28]
    m.CommunityAssignment.objects.create(
        community=group,
        member=other_user,
        granted_by=user,
        role="collector",
        ceremony=event,
    )
    accounts = [user, other_user]
    tokens = [str(uuid4()), str(uuid4())]
    for i, account in enumerate(accounts):
        api_client.force_authenticate(account)
        assert (
            post(
                path + "devices", action="register", token=tokens[i], label=f"Phone {i}"
            ).status_code
            == 200
        )
    devices = BASE + path + "devices/"

    def assign(plan):
        return api_client.put(devices, {"phones": plan}, format="json")

    assert assign([]).status_code == 404
    api_client.force_authenticate(user)
    registered = api_client.get(devices).json()
    plan = [
        {
            "device": row["id"],
            "previous": [],
            "families": [person.family_id for person in people[:-1][i::2]],
        }
        for i, row in enumerate(registered)
    ]
    for invalid in (host.family_id, people[0].family_id, 999999):
        assert assign([plan[0], {**plan[1], "families": [invalid]}]).status_code == 400
    assert assign(plan).status_code == 200
    assert assign(plan).status_code == 400
    api_client.force_authenticate(other_user)
    mine = api_client.get(devices).json()
    assert len(mine) == 1
    assert mine[0]["assigned_families"] == sorted(plan[1]["families"])
    synced = post(path + "devices", action="sync", token=tokens[1]).json()
    assert synced["assigned_families"] == mine[0]["assigned_families"]
    for i, person in enumerate(people[:-1]):
        phone = i % 2
        api_client.force_authenticate(accounts[phone])
        entry = {
            "family": person.family_id,
            "contributor": person.name,
            "amount": "100.25" if i else "0",
            "items": [] if i else [{"name": "Rice", "quantity": "2.5", "unit": "kg"}],
            "offline_owner": str(accounts[phone].pk),
            "recorder_token": tokens[phone],
            "submission_id": str(uuid4()),
        }
        response = post(path + "contributions", **entry)
        assert response.status_code == 201, response.data
        if i == 0:
            assert post(path + "contributions", **entry).data == response.data
            assert (
                post(
                    path + "contributions",
                    **(
                        entry
                        | {"family": host.family_id, "submission_id": str(uuid4())}
                    ),
                ).status_code
                == 400
            )
            api_client.force_authenticate(other_user)
            duplicate = entry | {
                "offline_owner": str(other_user.pk),
                "recorder_token": tokens[1],
                "submission_id": str(uuid4()),
            }
            assert post(path + "contributions", **duplicate).status_code == 400
    api_client.force_authenticate(user)
    assert len(api_client.get(BASE + path + "contributions/").json()) == 109
    balance_cash(api_client, BASE + path)
    close = {
        "expected_total": "10827.00",
        "expected_item_entries": 1,
        "gift_cost": "27",
        "present": True,
        "verifier": snapshot["verifiers"][0]["id"],
    }
    for i, account in enumerate(accounts):
        api_client.force_authenticate(user)
        assert post(path + "handover", **close).status_code == 400
        api_client.force_authenticate(account)
        assert (
            post(path + "devices", action="finish", token=tokens[i]).status_code == 200
        )
    api_client.force_authenticate(user)
    assert post(path + "handover", **close).status_code == 200
    archive = post("backups", action="export").json()["archive"]
    assert (
        post("backups", action="preview", archive=archive).json()["state"] == "occupied"
    )
    transaction.savepoint_rollback(point)
    preview = post("backups", action="preview", archive=archive).json()
    assert preview["counts"]["ceremonyhousehold"] == 110
    assert preview["counts"]["ceremonycashcount"] == 2
    assert (
        post(
            "backups",
            action="restore",
            archive=archive,
            ticket=preview["ticket"],
            confirm="ghale",
        ).json()["state"]
        == "restore"
    )
    history = api_client.get(BASE + "history/").json()
    assert len(history["families"]) == 110 and len(history["participation"]) == 110
    rows = history["contributions"]
    assert len(rows) == len({r["family"] for r in rows}) == 109
    assert sum(Decimal(r["amount"]) for r in rows) == Decimal("10827.00")
    assert [item for r in rows for item in r["items"]] == [
        {"name": "Rice", "quantity": "2.500", "unit": "kg"}
    ]
    assert history["ceremonies"][0]["gift_cost"] == "27.00"
    assert history["ceremonies"][0]["verifier_label"]
    balances = api_client.get(BASE + path + "cash-counts/").json()["collectors"]
    assert len(balances) == 2 and all(b["balanced"] for b in balances)
    assert not mailoutbox
