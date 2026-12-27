from uuid import uuid4

import pytest

from apps.communities import models as m
from apps.communities.branches import allocate
from apps.communities.recovery import collect, inspect_archive

pytestmark = pytest.mark.django_db
base = "/api/v1/communities/ghale/"
url = base + "tree/merges/"


@pytest.fixture
def homes(api_client, user):
    group = m.Community.objects.get(slug="ghale")
    group.administrators.add(user)
    api_client.force_authenticate(user)
    branch = m.AncestralBranch.objects.create(
        community=group, number=1, name="East", clan="Lhapen"
    )
    target, source, host = [
        m.Family.objects.create(
            community=group, representative=name, **allocate(branch)
        )
        for name in ("Dawa", "Dawaa", "Host")
    ]
    source.legacy_code = "GH004"
    source.save()
    p, q = [
        m.FamilyPerson.objects.create(
            family=f,
            name=f.representative,
            participation="independent",
            role="main",
            edited_by=user,
        )
        for f in (source, target)
    ]
    child = m.FamilyPerson.objects.create(family=source, name="Child", edited_by=user)
    child.parents.add(p)
    event = m.Ceremony.objects.create(
        host=host, kind="other", date="2026-12-01", recipient="Test"
    )
    gift = m.Contribution.objects.create(
        family=source, ceremony=event, amount=75, contributor="Dawa", recorded_by=user
    )

    def post(action="preview", **fields):
        payload = {
            "source": source.pk,
            "target": target.pk,
            "action": action,
            "reason": "Verified with both representatives",
            "confirm": source.code,
        }
        return api_client.post(url, {**payload, **fields}, format="json")

    return source, target, child, gift, post


def test_merge_and_reverse_preserve_receipts_people_aliases_and_archive(
    homes, api_client
):
    source, target, child, gift, post = homes
    preview = post()
    assert preview.status_code == 200 and preview.data["blockers"] == []
    assert preview.data["share_profile"] and preview.data["payments"] == 1
    assert post("approve", ticket="invalid").status_code == 400
    assert (
        post("approve", ticket=preview.data["ticket"], confirm=target.code).status_code
        == 400
    )
    assert post("approve", ticket=preview.data["ticket"]).status_code == 200
    assert post("approve", ticket=preview.data["ticket"]).status_code == 400
    gift.refresh_from_db()
    target.refresh_from_db()
    child.refresh_from_db()
    assert gift.family == target and gift.amount == 75 and gift.contributor == "Dawa"
    assert not m.Family.objects.filter(pk=source.pk).exists()
    assert child.family == target and child.parents.get().family == target
    assert child.parents.get().participation == "shared"
    assert target.aliases == [source.code, "GH004"]
    rows = api_client.get(base + "families/").json()
    assert len(rows) == 2 and rows[0]["aliases"] == target.aliases
    assert (
        api_client.post(
            base + f"ceremonies/{gift.ceremony_id}/contributions/",
            {"family": source.pk, "amount": "20", "contributor": "Other"},
        ).status_code
        == 400
    )
    logs = api_client.get(url).json()
    assert len(logs) == 1 and "snapshot" not in logs[0]
    _, counts, _ = inspect_archive(collect(source.community), source.community)
    assert counts["householdmerge"] == 1 and counts["family"] == 3
    assert post("reverse", record=logs[0]["id"]).status_code == 200
    assert post("reverse", record=logs[0]["id"]).status_code == 400
    child.refresh_from_db()
    gift.refresh_from_db()
    target.refresh_from_db()
    assert child.parents.get().participation == "independent" and child.family == source
    assert gift.family == source and target.aliases == []
    assert api_client.get(url).json()[0]["reversed_at"]


def test_stale_approval_and_changed_ledger_cannot_be_undone(homes):
    source, target, child, gift, post = homes
    ticket = post().data["ticket"]
    child.name = "New name"
    child.save()
    assert post("approve", ticket=ticket).status_code == 400
    assert post("approve", ticket=post().data["ticket"]).status_code == 200
    m.Contribution.objects.filter(pk=gift.pk).update(revision=1)
    assert post("reverse", record=m.HouseholdMerge.objects.get().pk).status_code == 400
    assert not m.Family.objects.filter(pk=source.pk).exists()


def test_conflicts_roles_and_scope(homes, api_client, user, other_user):
    source, target, _, gift, post = homes
    foreign = m.Community.objects.create(slug="foreign", code_prefix="OT", name="Other")
    outside = m.Family.objects.create(
        community=foreign, code="OT01", representative="Other"
    )
    assert post(target=outside.pk).status_code == 404
    assert post(target=source.pk).status_code == 400
    source.parent = target
    source.save()
    m.Contribution.objects.create(
        family=target,
        ceremony=gift.ceremony,
        amount=80,
        contributor="Other",
        recorded_by=user,
    )
    m.RecordingDevice.objects.create(
        ceremony=gift.ceremony, token=uuid4(), account=user, label="Phone"
    )
    result = post().data
    assert {"lineage", "overlap", "recorders"} <= set(result["blockers"])
    assert "ticket" not in result
    other_user.is_verified = True
    other_user.save()
    m.CommunityAssignment.objects.create(
        community=source.community, member=other_user, role="secretary", granted_by=user
    )
    api_client.force_authenticate(other_user)
    assert post().status_code == 404 and api_client.get(url).status_code == 404


def test_finalization_after_approval_prevents_reversal(homes):
    _, _, _, gift, post = homes
    assert post("approve", ticket=post().data["ticket"]).status_code == 200
    event = gift.ceremony
    event.gift_cost = 0
    event.save()
    assert post("reverse", record=m.HouseholdMerge.objects.get().pk).status_code == 400


def test_login_history_and_archived_number_are_protected(homes, user):
    source, target, _, _, post = homes
    m.FamilyAccess.objects.create(family=source, member=user, granted_by=user)
    assert "familyaccess" in post().data["blockers"]
    assert post("approve").status_code == 400
    assert m.Family.objects.filter(pk__in=[source.pk, target.pk]).count() == 2
