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
    Family,
    FamilyPerson,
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
