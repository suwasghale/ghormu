from datetime import date, timedelta
from unittest.mock import patch
from uuid import uuid4

import pytest
from django.utils import timezone

from apps.communities.calendar_bs import nepali_date
from apps.communities.invitations import starts
from apps.communities.models import (
    CeremonyInvitation,
    Community,
    Contribution,
    Family,
    FamilyAccess,
    FamilyPerson,
    FamilyProposal,
    HouseholdContact,
    SagunNotice,
)
from apps.communities.tasks import deliver_invitation, dispatch_invitations

pytestmark = pytest.mark.django_db
tree = "/api/v1/communities/ghale/tree/"


@pytest.fixture
def setup(api_client, user):
    community = Community.objects.get(slug="ghale")
    community.administrators.add(user)
    api_client.force_authenticate(user)

    def person(i, role, participation="independent"):
        home, _ = Family.objects.get_or_create(
            community=community,
            code=f"GH{i:03}",
            defaults={"representative": f"Home {i}"},
        )
        return FamilyPerson.objects.create(
            family=home,
            role=role,
            name=str(i),
            participation=participation,
            edited_by=user,
        )

    host = person(1, "main")
    receiver = person(2, "main")
    child = person(3, "bhanji")
    contact = HouseholdContact.objects.create(
        family=child.family,
        channel="email",
        recipient="Example",
        email="child@example.org",
        updated_by=user,
        revision=1,
        submission_id=uuid4(),
        notice_language="ne",
        residence="ghormu",
    )
    now = timezone.now()
    data = {
        "id": str(uuid4()),
        "owner": str(user.pk),
        "revision": 0,
        "submission_id": str(uuid4()),
        "host": host.family_id,
        "kind": "chhewar",
        "recipient": "Child",
        "confirm": True,
        "date": str(now.date() + timedelta(days=5)),
        "starts_at": "10:30",
        "venue": "Home",
        "received_by": str(receiver.pk),
        "receiving_family": receiver.family_id,
        "received_on": str(now.date()),
        "item": "Raksi",
    }

    def submit(**changes):
        response = api_client.post(tree + "sagun/", {**data, **changes}, format="json")
        assert response.status_code == 200, response.data
        return SagunNotice.objects.get(pk=data["id"])

    return person, submit, contact


def test_110_households_and_priority(setup, mailoutbox):
    person, submit, contact = setup
    for i in range(4, 111):
        person(i, ["cheli", "main", "son", "bhanja"][i % 4])
    person(111, "cheli", "exempt")
    person(112, "daughter", "optional")
    person(113, "bhanji", "shared")
    person(114, "main", "review")
    notice = submit()
    submit()
    rows = notice.invitations.order_by("due_at")
    assert rows.count() == 109
    assert not rows.filter(family=notice.host).exists()
    assert list(rows.values_list("wave", flat=True)) == sorted(
        rows.values_list("wave", flat=True)
    )
    assert rows.filter(wave=3).first().due_at - rows.first().due_at == timedelta(days=2)
    assert not mailoutbox
    dispatch_invitations()
    dispatch_invitations()
    assert len(mailoutbox) == 1
    assert mailoutbox[0].to == [contact.email]
    assert "छेवर" in mailoutbox[0].body and "१०:३०" in mailoutbox[0].body
    assert nepali_date(date(2027, 1, 16)) == "२ माघ २०८३ (2027-01-16)"


def test_urgent_and_manual(setup, api_client, user, other_user, mailoutbox):
    person, submit, contact = setup
    person(4, "cheli")
    notice = submit(date=str(timezone.now().date() + timedelta(days=1)))
    rows = list(notice.invitations.order_by("due_at"))
    assert rows[0].due_at < rows[1].due_at < rows[2].due_at < starts(notice)

    def mark(row):
        return api_client.post(
            tree + "contacted/", {"owner": str(user.pk), "id": row.pk}, format="json"
        )

    assert mark(rows[0]).status_code == 400
    contact.channel = "phone"
    contact.save()
    deliver_invitation(rows[0].pk)
    assert not mailoutbox
    assert mark(rows[0]).data["state"] == "done"
    assert mark(rows[0]).data["state"] == "done"
    api_client.force_authenticate(other_user)
    assert mark(rows[1]).status_code == 404


def test_retry_then_failure(setup):
    _, submit, contact = setup
    row = submit().invitations.get(family=contact.family)
    with patch("apps.communities.tasks.send_mail", side_effect=ConnectionRefusedError):
        for attempt in range(1, 4):
            CeremonyInvitation.objects.filter(pk=row.pk).update(due_at=timezone.now())
            deliver_invitation(row.pk)
            row.refresh_from_db()
            assert row.attempts == attempt
            assert row.state == ("queued" if attempt < 3 else "failed")
            deliver_invitation(row.pk)


def test_uncertain_delivery_never_retried(setup):
    _, submit, contact = setup
    row = submit().invitations.get(family=contact.family)
    with patch("apps.communities.tasks.send_mail", side_effect=TimeoutError) as send:
        deliver_invitation(row.pk)
        deliver_invitation(row.pk)
        row.refresh_from_db()
        assert row.state == "unknown" and send.call_count == 1


def test_no_late_dispatch(setup, mailoutbox):
    _, submit, contact = setup
    notice = submit()
    row = notice.invitations.get(family=contact.family)
    with patch("apps.communities.tasks.timezone.now", return_value=starts(notice)):
        deliver_invitation(row.pk)
    row.refresh_from_db()
    assert row.state == "closed" and not mailoutbox


def test_english_contact_and_current_eligibility(setup, mailoutbox):
    person, submit, contact = setup
    person(4, "cheli")
    notice = submit()
    contact.notice_language = "en"
    contact.email = "updated@example.org"
    contact.save()
    deliver_invitation(notice.invitations.get(family=contact.family).pk)
    assert mailoutbox[0].to == ["updated@example.org"]
    assert "Nepal time" in mailoutbox[0].body
    row = notice.invitations.get(wave=2)
    row.family.people.update(participation="exempt")
    row.state = "queued"
    row.due_at = timezone.now()
    row.save()
    deliver_invitation(row.pk)
    row.refresh_from_db()
    assert row.state == "closed" and len(mailoutbox) == 1


def test_no_console_disclosure(setup, settings):
    _, submit, contact = setup
    row = submit().invitations.get(family=contact.family)
    settings.EMAIL_BACKEND = "django.core.mail.backends.console.EmailBackend"
    with patch("apps.communities.tasks.send_mail") as send:
        deliver_invitation(row.pk)
        send.assert_not_called()
    row.refresh_from_db()
    assert row.state == "manual"


def test_attendance_batch_conflict_and_checklist(setup, api_client, user, other_user):
    _, submit, contact = setup
    notice = submit()
    first, second = notice.invitations.order_by("wave")
    url = tree + "attendance/"

    def change(invite, section, answer, **kw):
        return {
            "notice": str(notice.pk),
            "owner": str(user.pk),
            "invitation": invite,
            "section": section,
            "answer": answer,
            "revision": 0,
            "submission_id": str(uuid4()),
            **kw,
        }

    def send(*rows):
        return api_client.post(url, list(rows), format="json")

    response = change(first.pk, "reply", "attending", representative="Expected")
    arrival = change(first.pk, "visit", "present", representative="Actual")
    plan = change(None, "checklist", "", checks=["venue", "handover"])
    saved = send(response, arrival, plan)
    assert len(saved.data) == 3 and "no-store" in saved["Cache-Control"]
    assert send(response, arrival, plan).data == saved.data
    conflict = change(first.pk, "visit", "absent")
    other = change(second.pk, "visit", "absent")
    assert [r["invitation"] for r in send(conflict, other).data] == [second.pk]
    assert send(change(None, "checklist", "", checks=["bad"])).status_code == 400
    assert (
        send(change(first.pk, "visit", "absent", representative="Invalid")).status_code
        == 400
    )
    assert send(change(999999, "reply", "absent")).data == []
    Contribution.objects.create(
        ceremony=notice.ceremony,
        family=contact.family,
        recorded_by=user,
        contributor="Helper",
        amount=100,
    )
    snapshot = api_client.get(tree).json()["sagun"][0]
    assert snapshot["contributed"] == [first.family_id]
    assert len(snapshot["records"]) == 4
    assert send(change(second.pk, "followup", "later")).data[0]["answer"] == "later"
    notice.ceremony.finalized_at = timezone.now()
    notice.ceremony.save()
    assert send({**conflict, "revision": 1}).data == []
    api_client.force_authenticate(other_user)
    assert send(response).status_code == 404


def test_household_can_only_reply_for_own_invitation(
    setup, api_client, user, other_user
):
    _, submit, contact = setup
    notice = submit()
    first, second = notice.invitations.order_by("wave")
    grant = api_client.post(
        "/api/v1/communities/ghale/accounts/",
        {"family": contact.family_id, "email": other_user.email},
    )
    link = grant.data["id"]
    api_client.force_authenticate(other_user)
    mine = "/api/v1/communities/my/households/"

    def reply(**kw):
        data = {
            "owner": str(other_user.pk),
            "invitation": first.pk,
            "notice": str(notice.pk),
            "section": "reply",
            "answer": "attending",
            "representative": "Helper",
            "revision": 0,
            "submission_id": str(uuid4()),
        }
        return api_client.post(f"{mine}{link}/reply/", {**data, **kw}, format="json")

    assert reply(invitation=second.pk).status_code == 400
    assert reply(section="visit", answer="present").status_code == 403
    assert reply().status_code == 200
    assert reply().status_code == 400
    snapshot = api_client.get(mine).json()["households"][0]["invitations"]
    assert snapshot[0]["date"] == notice.date.isoformat()
    assert len(snapshot) == 1 and snapshot[0]["reply"]["representative"] == "Helper"
    assert "updated_by" not in snapshot[0]["reply"]
    assert reply(revision=1, answer="undecided", representative="").status_code == 200
    api_client.force_authenticate(user)
    api_client.post(f"/api/v1/communities/ghale/accounts/{link}/revoke/")
    api_client.force_authenticate(other_user)
    assert reply(revision=2).status_code == 404


def test_dashboard_scopes_households_and_event_counts(
    setup, api_client, user, other_user
):
    person, submit, contact = setup
    person(4, "cheli")
    person(5, "main", "review")
    person(6, "cheli", "exempt")
    notice = submit()
    invite = notice.invitations.get(family=contact.family)
    invite.state = "sent"
    invite.save()
    for section, answer in [("visit", "present"), ("reply", "attending")]:
        notice.records.create(
            invitation=invite,
            section=section,
            answer=answer,
            revision=1,
            submission_id=uuid4(),
            updated_by=user,
        )
    payment = Contribution.objects.create(
        ceremony=notice.ceremony,
        family=contact.family,
        contributor="Private name",
        amount=0,
        items=[{"name": "Rice", "unit": "kg", "quantity": "1.000"}],
        recorded_by=user,
    )
    link = FamilyAccess.objects.create(
        family=contact.family, member=other_user, granted_by=user
    )
    FamilyProposal.objects.create(
        access=link,
        contribution=payment,
        expected_revision=0,
        contributor="Private name",
        amount=1,
        reason="Private reason",
    )
    outside = person(7, "main")
    Contribution.objects.create(
        ceremony=notice.ceremony,
        family=outside.family,
        contributor="Outside",
        amount=55,
        recorded_by=user,
    )
    SagunNotice.objects.create(
        pk=uuid4(),
        host=notice.host,
        recipient="Draft",
        kind="other",
        submission_id=uuid4(),
        updated_by=user,
    )
    other = Community.objects.create(slug="other", code_prefix="OT", name="Other")
    Family.objects.create(community=other, code="OT001", representative="Other")
    path = "/api/v1/communities/ghale/dashboard/"
    response = api_client.get(path)
    assert response.status_code == 200 and "no-store" in response["Cache-Control"]
    data = response.json()
    assert data["registered"] == 7 and data["active"] == 5
    assert data["roles"] == {"main": 3, "cheli": 1, "bhanji": 1}
    assert data["areas"] == {"ghormu": 1, "unknown": 4}
    assert len(data["drafts"]) == 1 and data["drafts"][0]["date"] is None
    (event,) = data["events"]
    assert event["invitations"] == {"manual": 2, "sent": 1}
    assert (
        event["contributed"]
        == event["outside"]
        == event["expected"]
        == event["present"]
        == event["corrections"]
        == 1
    )
    assert (
        "Private" not in response.content.decode()
        and contact.email not in response.content.decode()
    )
    assert api_client.get(tree).json()["dashboard"]["events"] == data["events"]
    api_client.force_authenticate(other_user)
    assert api_client.get(path).status_code == 404


def test_history_reports_only_posted_assistance_and_open_roster(
    setup, api_client, user
):
    from apps.communities.models import TreasuryEntry, WelfareRequest

    _, submit, contact = setup
    notice = submit()
    invite = notice.invitations.get(family=contact.family)
    notice.records.create(
        invitation=invite,
        section="followup",
        answer="later",
        revision=1,
        updated_by=user,
        submission_id=uuid4(),
    )

    def expense(day, ref, original=None):
        return TreasuryEntry.objects.create(
            community=contact.family.community,
            actor=user,
            submission_id=uuid4(),
            date=day,
            reference=ref,
            kind="expense",
            fund="emergency",
            amount="400.25",
            note="Private expense",
            reversal_of=original,
        )

    payment = expense("2026-07-01", "PAY")
    expense("2026-08-01", "REV", payment)
    expense("2026-08-02", "UNRELATED")
    for paid in [payment, None]:
        WelfareRequest.objects.create(
            family=contact.family,
            applicant=user,
            submission_id=uuid4(),
            category="medical",
            requested=500,
            details="Private application",
            reviewer=user,
            reviewed_at=timezone.now(),
            approved="400.25",
            payment=paid,
        )
    url = "/api/v1/communities/ghale/history/"
    response = api_client.get(url)
    assert response.status_code == 200
    data = response.json()
    assert "Private" not in response.content.decode()
    assert data["assistance"] == [
        {
            "family": contact.family_id,
            "amount": "400.25",
            "date": "2026-07-01",
            "reversed": False,
        },
        {
            "family": contact.family_id,
            "amount": "400.25",
            "date": "2026-08-01",
            "reversed": True,
        },
    ]
    assert {
        "ceremony": notice.ceremony_id,
        "family": contact.family_id,
        "followup": "later",
    } in data["invitations"]
    assert all(row["family"] != notice.host_id for row in data["invitations"])
    notice.ceremony.gift_cost = 0
    notice.ceremony.save()
    assert api_client.get(url).json()["invitations"] == []


def test_history_freezes_sagun_participation_without_private_reasons(setup, api_client):
    person, submit, contact = setup
    exempt = person(4, "cheli", "exempt")
    optional = person(5, "daughter", "optional")
    person(6, "main", "review")
    person(7, "main", "exempt")
    person(7, "main", "independent")
    exempt.exemption_reason = "Private distance"
    exempt.save()
    notice = submit()
    submit()
    exempt.participation = "independent"
    exempt.save()
    home = contact.family
    home.representative = "New head"
    home.save()
    notice.ceremony.gift_cost = 0
    notice.ceremony.save()
    response = api_client.get("/api/v1/communities/ghale/history/")
    assert "Private distance" not in response.content.decode()
    data = response.json()
    records = {row["family"]: row for row in data["participation"]}
    assert len(data["participation"]) == len(records) == 6
    assert records[notice.host_id]["status"] == "host"
    assert records[exempt.family_id]["status"] == "exempt"
    assert records[optional.family_id]["status"] == "optional"
    assert records[home.pk]["representative"] == "Home 3"
    assert records[home.pk]["role"] == "bhanji"
    assert sum(row["status"] == "invited" for row in records.values()) == 3
