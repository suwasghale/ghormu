from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from django.db import transaction
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import generics, serializers
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response

from .api import AssignedCommunityMixin
from .models import (
    CeremonyHousehold,
    CeremonyInvitation,
    Family,
    FamilyPerson,
    HouseholdContact,
)

State = CeremonyInvitation.State
NEPAL = ZoneInfo("Asia/Kathmandu")
WAVES = {"bhanja": 1, "bhanji": 1, "son": 1, "cheli": 2, "main": 3}


def starts(notice):
    return datetime.combine(notice.date, notice.starts_at, tzinfo=NEPAL)


def active_households(community):
    homes = {}
    profiles = FamilyPerson.objects.filter(
        family__community_id=community, participation="independent", deceased_on=None
    )
    for family, role, continued in profiles.order_by("family_id", "pk").values_list(
        "family_id", "role", "continued_role"
    ):
        role = continued or role
        if role not in WAVES:
            continue
        if family not in homes or WAVES[role] < WAVES[homes[family]]:
            homes[family] = role
    return homes


def freeze_households(notice, active, invitations):
    rows = []
    homes = Family.objects.filter(
        community_id=notice.host.community_id
    ).prefetch_related("people")
    for home in homes:
        role = active.get(home.pk, "")
        if home.pk == notice.host_id:
            status = "host"
        elif home.pk in invitations:
            status = "invited"
        else:
            # Shared members do not establish a second obligation. Ambiguous
            # profiles are never inferred to be exempt or optional.
            profiles = [
                p
                for p in home.people.all()
                if not p.deceased_on and p.participation != "shared"
            ]
            if len(profiles) != 1 or profiles[0].participation not in (
                "optional",
                "exempt",
            ):
                continue
            status = profiles[0].participation
            role = profiles[0].continued_role or profiles[0].role
        rows.append(
            CeremonyHousehold(
                ceremony_id=notice.ceremony_id,
                family=home,
                representative=home.representative,
                status=status,
                role=role,
            )
        )
    CeremonyHousehold.objects.bulk_create(rows)


def schedule_invitations(notice):
    """Called inside the confirmation transaction. Never send from the request."""
    now = timezone.now()
    remaining = starts(notice) - now
    community = notice.host.community_id
    active = active_households(community)
    if remaining <= timedelta():
        freeze_households(notice, active, {})
        return
    households = {
        family: WAVES[role]
        for family, role in active.items()
        if family != notice.host_id
    }
    freeze_households(notice, active, households)
    emails = set(
        HouseholdContact.objects.filter(family__community_id=community, channel="email")
        .exclude(email="")
        .values_list("family_id", flat=True)
    )
    interval = min(timedelta(days=1), remaining / 3)
    rows = []
    for wave in (1, 2, 3):
        group = sorted(f for f, w in households.items() if w == wave)
        for index, family in enumerate(group):
            spread = min(timedelta(minutes=30), interval / 2) * index / len(group)
            rows.append(
                CeremonyInvitation(
                    notice=notice,
                    family_id=family,
                    wave=wave,
                    due_at=now + interval * (wave - 1) + spread,
                    state=State.QUEUED if family in emails else State.MANUAL,
                )
            )
    CeremonyInvitation.objects.bulk_create(rows)


class InvitationRecord(serializers.ModelSerializer):
    state = serializers.CharField(read_only=True)

    class Meta:
        model = CeremonyInvitation
        fields = (
            "id",
            "family",
            "wave",
            "due_at",
            "state",
            "attempts",
            "completed_at",
            "completed_by",
        )
        read_only_fields = fields


class ContactedForm(serializers.Serializer):
    owner = serializers.UUIDField()
    id = serializers.IntegerField(min_value=1)


class Contacted(AssignedCommunityMixin, generics.GenericAPIView):
    roles = ("secretary",)
    serializer_class = ContactedForm
    queryset = CeremonyInvitation.objects.none()

    @extend_schema(responses=InvitationRecord)
    @transaction.atomic
    def post(self, request, slug):
        form = self.get_serializer(data=request.data)
        form.is_valid(raise_exception=True)
        if form.validated_data["owner"] != request.user.pk or not self.authorized(
            self.community
        ):
            raise PermissionDenied()
        row = (
            CeremonyInvitation.objects.select_for_update()
            .filter(
                pk=form.validated_data["id"],
                notice__host__community=self.community,
                family__community=self.community,
            )
            .first()
        )
        if not row or row.state not in (
            State.MANUAL,
            State.FAILED,
            State.UNKNOWN,
            State.DONE,
        ):
            raise ValidationError("Review the latest invitation status.")
        if row.state != State.DONE:
            row.state = State.DONE
            row.completed_by = request.user
            row.completed_at = timezone.now()
            row.save(update_fields=["state", "completed_by", "completed_at"])
        return Response(
            InvitationRecord(row).data, headers={"Cache-Control": "private, no-store"}
        )
