from datetime import timedelta
from smtplib import SMTPException, SMTPServerDisconnected

from celery import shared_task
from django.conf import settings
from django.core.mail import send_mail
from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from .calendar_bs import DIGITS, nepali_date
from .invitations import WAVES, State, starts
from .models import CeremonyInvitation, HouseholdContact


def invitation_text(notice, contact):
    community = notice.host.community
    date = nepali_date(notice.date)
    clock = notice.starts_at.strftime("%H:%M")
    if contact.notice_language == "ne":
        name = community.nepali_name or community.name
        kind = {
            "marriage": "विवाह",
            "chhewar": "छेवर",
            "gufa_basne": "गुफा बस्ने",
            "other": "समारोह",
        }[notice.kind]
        return f"{name} · समारोहको निमन्त्रणा", (
            f"नमस्कार {contact.recipient},\n\n"
            f"{notice.host.representative} परिवारको तर्फबाट तपाईं र तपाईंको परिवारलाई "
            f"{notice.recipient} को {kind}मा हार्दिक निमन्त्रणा छ।\n\n"
            f"मिति — {date}\nसमय — {clock.translate(DIGITS)} बजे (नेपाल समय)\n"
            f"स्थान — {notice.venue}\n\nतपाईंको उपस्थितिको अपेक्षा गर्दछौँ।\n{name}"
        )
    kind = "Ceremony" if notice.kind == "other" else notice.get_kind_display()
    return f"{community.name} · Ceremony invitation", (
        f"Dear {contact.recipient},\n\nThe household of {notice.host.representative} "
        f"invites you and your family to join us for {notice.recipient}'s {kind}.\n\n"
        f"Date — {date}\nTime — {clock} (Nepal time)\nVenue — {notice.venue}\n\n"
        f"We look forward to seeing you.\n{community.name}"
    )


@shared_task(ignore_result=True)
def dispatch_invitations():
    now = timezone.now()
    # A worker may have stopped after SMTP accepted the message. Avoid blind resends.
    CeremonyInvitation.objects.filter(
        state=State.SENDING, attempted_at__lt=now - timedelta(minutes=10)
    ).update(state=State.UNKNOWN)
    due = CeremonyInvitation.objects.filter(
        state=State.QUEUED, due_at__lte=now
    ).order_by("due_at", "pk")
    for pk in due.values_list("pk", flat=True)[:120]:
        deliver_invitation.apply_async(args=[pk], expires=60)


@shared_task(ignore_result=True)
def deliver_invitation(pk):
    with transaction.atomic():
        now = timezone.now()
        row = (
            CeremonyInvitation.objects.select_for_update()
            .select_related("notice__host__community", "family")
            .filter(pk=pk, state=State.QUEUED, due_at__lte=now)
            .first()
        )
        if not row:
            return
        notice = row.notice
        if (
            not notice.ceremony_id
            or notice.ceremony.finalized_at
            or starts(notice) <= now
            or row.family_id == notice.host_id
            or row.family.community_id != notice.host.community_id
            or not row.family.people.filter(
                Q(role__in=WAVES) | Q(continued_role__in=WAVES),
                participation="independent",
                deceased_on=None,
            ).exists()
        ):
            row.state = State.CLOSED
            row.save(update_fields=["state"])
            return
        contact = (
            HouseholdContact.objects.filter(family=row.family, channel="email")
            .exclude(email="")
            .first()
        )
        if not contact or settings.EMAIL_BACKEND in {
            "django.core.mail.backends.console.EmailBackend",
            "django.core.mail.backends.dummy.EmailBackend",
            "django.core.mail.backends.filebased.EmailBackend",
        }:
            row.state = State.MANUAL
            row.save(update_fields=["state"])
            return
        subject, body = invitation_text(notice, contact)
        row.state = State.SENDING
        row.attempts += 1
        row.attempted_at = now
        row.save(update_fields=["state", "attempts", "attempted_at"])

    # Keep SMTP outside database locks. No recipient details enter broker messages.
    try:
        sent = send_mail(subject, body, None, [contact.email])
    except SMTPServerDisconnected, TimeoutError, ConnectionResetError:
        row.state = State.UNKNOWN
    except SMTPException, OSError:
        # A definite rejection is safe to retry.
        sent = 0
    if row.state != State.UNKNOWN:
        if sent:
            row.state = State.SENT
            row.completed_at = timezone.now()
        else:
            row.due_at = timezone.now() + timedelta(minutes=5 * 3 ** (row.attempts - 1))
            row.state = (
                State.QUEUED
                if row.attempts < 3 and row.due_at < starts(notice)
                else State.FAILED
            )
    CeremonyInvitation.objects.filter(pk=pk, state=State.SENDING).update(
        state=row.state, completed_at=row.completed_at, due_at=row.due_at
    )
