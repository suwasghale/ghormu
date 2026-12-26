from uuid import uuid4

import pytest
from django.db import transaction
from django.utils import timezone

from apps.communities import models as m

pytestmark = pytest.mark.django_db
url = "/api/v1/communities/ghale/backups/"


@pytest.fixture
def group(api_client, user):
    community = m.Community.objects.get(slug="ghale")
    community.administrators.add(user)
    api_client.force_authenticate(user)
    return community


def post(client, action, **kwargs):
    return client.post(url, {"action": action, **kwargs}, format="json")


def sample(group, user, other_user):
    host = m.Family.objects.create(community=group, code="GH001", representative="Pema")
    giver = m.Family.objects.create(
        community=group, code="GH002", representative="Sagar"
    )
    parent = m.FamilyPerson.objects.create(
        family=host, name="Pema", edited_by=user, role="cheli"
    )
    child = m.FamilyPerson.objects.create(
        family=giver, name="Sagar", edited_by=user, role="bhanja", lineage_parent=parent
    )
    child.parents.add(parent)
    host.representative_person = parent
    host.save()
    event = m.Ceremony.objects.create(
        host=host, kind="marriage", date="2026-01-01", recipient="Child"
    )
    m.Contribution.objects.create(
        ceremony=event,
        family=giver,
        amount="55.25",
        recorded_by=user,
        contributor="Sagar",
    )
    m.FamilyAccess.objects.create(family=host, member=other_user, granted_by=user)
    notice = m.SagunNotice.objects.create(
        id=uuid4(),
        host=host,
        kind="marriage",
        recipient="Child",
        ceremony=event,
        submission_id=uuid4(),
        updated_by=user,
    )
    m.CeremonyInvitation.objects.create(
        notice=notice, family=giver, wave=1, due_at=timezone.now(), state="queued"
    )
    return host


def test_recovery_round_trip_with_preview(
    api_client, group, user, other_user, mailoutbox
):
    point = transaction.savepoint()
    sample(group, user, other_user)
    response = post(api_client, "export")
    assert response.status_code == 200 and "no-store" in response["Cache-Control"]
    archive = response.json()["archive"]
    assert post(api_client, "preview", archive=archive).json()["state"] == "occupied"
    transaction.savepoint_rollback(point)
    assert not m.Family.objects.exists()
    preview = post(api_client, "preview", archive=archive).json()
    assert preview["counts"]["family"] == 2
    assert not m.Family.objects.exists()
    params = {"archive": archive, "confirm": "ghale"}
    assert post(api_client, "restore", **params).status_code == 400
    params["ticket"] = preview["ticket"]
    assert (
        post(api_client, "restore", **(params | {"confirm": "wrong"})).status_code
        == 400
    )
    group.administrators.add(other_user)
    api_client.force_authenticate(other_user)
    assert post(api_client, "restore", **params).status_code == 400
    api_client.force_authenticate(user)
    assert post(api_client, "restore", **params).json()["state"] == "restore"
    assert post(api_client, "restore", **params).json()["state"] == "occupied"
    assert str(m.Contribution.objects.get().amount) == "55.25"
    assert (
        m.FamilyPerson.objects.get(name="Sagar").parents.get()
        == m.Family.objects.get(code="GH001").representative_person
    )
    assert m.FamilyAccess.objects.get().revoked_at
    assert m.CeremonyInvitation.objects.get().state == "manual" and not mailoutbox
    log = api_client.get(url).json()
    assert [e["action"] for e in log][:2] == ["occupied", "restore"]
    assert "archive" not in log[0]


def test_backup_isolation_and_tampering(api_client, group, user, other_user):
    other = m.Community.objects.create(slug="other", code_prefix="OT", name="Other")
    family = m.Family.objects.create(
        community=other, code="OT001", representative="Other"
    )
    result = post(api_client, "export").json()
    assert result["counts"]["family"] == 0
    archive = result["archive"]
    assert post(api_client, "preview", archive=archive + "x").status_code == 400
    other.administrators.add(user)
    path = url.replace("ghale", "other")
    assert (
        api_client.post(
            path, {"action": "preview", "archive": archive}, format="json"
        ).status_code
        == 400
    )
    m.Family.objects.create(
        community=group, code="GH001", parent=family, representative="Mixed"
    )
    assert post(api_client, "export").status_code == 400
    api_client.force_authenticate(other_user)
    assert post(api_client, "export").status_code == 404
    assert api_client.get(url).status_code == 404


def test_target_changes_after_preview(api_client, group, user, other_user):
    point = transaction.savepoint()
    sample(group, user, other_user)
    archive = post(api_client, "export").json()["archive"]
    transaction.savepoint_rollback(point)
    ticket = post(api_client, "preview", archive=archive).json()["ticket"]
    m.Family.objects.create(community=group, code="GH001", representative="New")
    assert (
        post(
            api_client, "restore", archive=archive, ticket=ticket, confirm="ghale"
        ).json()["state"]
        == "occupied"
    )
    assert m.Family.objects.get().representative == "New"


def test_conflict_never_changes_other_community(api_client, group, user, other_user):
    point = transaction.savepoint()
    pk = sample(group, user, other_user).pk
    archive = post(api_client, "export").json()["archive"]
    transaction.savepoint_rollback(point)
    other = m.Community.objects.create(slug="tamang", code_prefix="TA", name="Tamang")
    m.Family.objects.create(
        pk=pk, community=other, code="TA001", representative="Other"
    )
    view = post(api_client, "preview", archive=archive).json()
    assert view["state"] == "conflict" and "ticket" not in view
    assert m.Family.objects.get().community == other


def test_failed_restore_rolls_back_all_records(
    api_client, group, user, other_user, monkeypatch
):
    from django.db import IntegrityError

    point = transaction.savepoint()
    sample(group, user, other_user)
    archive = post(api_client, "export").json()["archive"]
    transaction.savepoint_rollback(point)
    ticket = post(api_client, "preview", archive=archive).json()["ticket"]

    def fail(*args, **kwargs):
        assert m.Family.objects.count() == 2
        raise IntegrityError

    monkeypatch.setattr(m.Contribution, "save_base", fail)
    response = post(
        api_client, "restore", archive=archive, ticket=ticket, confirm="ghale"
    )
    assert response.status_code == 400
    assert not m.Family.objects.exists()
    assert m.RecoveryEvent.objects.first().action == "rejected"
