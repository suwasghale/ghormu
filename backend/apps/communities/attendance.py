from django.db import transaction
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import generics, serializers
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response

from .api import AssignedCommunityMixin
from .invitations import starts
from .models import Ceremony, CeremonyInvitation, CeremonyRecord, SagunNotice

CHECKS = {"venue", "supplies", "travel", "recorder", "handover"}
REPLIES = {"acknowledged", "attending", "absent", "undecided"}
VISITS = {"present", "absent", "unchecked"}


class AttendanceRecord(serializers.ModelSerializer):
    checks = serializers.ListField(child=serializers.CharField(), read_only=True)

    class Meta:
        model = CeremonyRecord
        fields = (
            "notice",
            "invitation",
            "section",
            "answer",
            "representative",
            "checks",
            "revision",
            "submission_id",
            "updated_at",
            "updated_by",
        )
        read_only_fields = fields


class AttendanceForm(serializers.Serializer):
    owner = serializers.UUIDField()
    notice = serializers.UUIDField()
    invitation = serializers.IntegerField(min_value=1, allow_null=True)
    section = serializers.CharField()
    answer = serializers.CharField(allow_blank=True, default="")
    representative = serializers.CharField(max_length=120, allow_blank=True, default="")
    checks = serializers.ListField(
        child=serializers.CharField(), max_length=len(CHECKS), default=list
    )
    revision = serializers.IntegerField(min_value=0)
    submission_id = serializers.UUIDField()

    def validate(self, data):
        section = data["section"]
        answer = data["answer"]
        if section == "checklist":
            if (
                data["invitation"]
                or answer
                or not set(data["checks"]) <= CHECKS
                or len(set(data["checks"])) != len(data["checks"])
            ):
                raise ValidationError("Invalid checklist.")
        elif (
            not data["invitation"]
            or data["checks"]
            or answer
            not in {
                "reply": REPLIES,
                "visit": VISITS,
                "followup": {"contacted", "later", "clear"},
            }.get(section, set())
        ):
            raise ValidationError("Invalid attendance response.")
        if data["representative"] and answer not in ("present", "attending"):
            raise ValidationError(
                "Only attending households can name a representative."
            )
        return data


def record(data, user, community, family=None):
    """Version replies and check-ins independently."""
    if data["owner"] != user.pk:
        raise PermissionDenied()
    notice = SagunNotice.objects.filter(
        pk=data["notice"], host__community=community, ceremony__isnull=False
    ).first()
    if not notice:
        raise ValidationError("Unknown ceremony.")
    event = Ceremony.objects.select_for_update().get(pk=notice.ceremony_id)
    if data["invitation"]:
        invite = (
            CeremonyInvitation.objects.filter(
                pk=data["invitation"], notice=notice, family__community=community
            )
            .exclude(family=notice.host)
            .first()
        )
        if not invite or (
            family and (invite.family_id != family.pk or not visible(invite))
        ):
            raise ValidationError("Check the invitation.")
    if family and data["section"] != "reply":
        raise PermissionDenied()
    slot = {
        "notice": notice,
        "invitation_id": data["invitation"],
        "section": data["section"],
    }
    current = CeremonyRecord.objects.filter(**slot).first()
    values = {
        k: data[k] for k in ("answer", "representative", "checks", "submission_id")
    }
    if current and current.submission_id == data["submission_id"]:
        if (
            current.updated_by_id != user.pk
            or current.revision != data["revision"] + 1
            or any(getattr(current, k) != v for k, v in values.items())
        ):
            raise ValidationError("Conflicting submission.")
        return current
    if (
        event.finalized_at
        or (current.revision if current else 0) != data["revision"]
        or (family and starts(notice) <= timezone.now())
    ):
        raise ValidationError("This record changed or closed.")
    values.update(revision=data["revision"] + 1, updated_by=user)
    return CeremonyRecord.objects.update_or_create(**slot, defaults=values)[0]


def visible(invite):
    return invite.state != "closed" and (
        invite.due_at <= timezone.now() or invite.state in ("sent", "done")
    )


class Attendance(AssignedCommunityMixin, generics.GenericAPIView):
    serializer_class = AttendanceForm
    queryset = CeremonyRecord.objects.none()

    @extend_schema(
        request=AttendanceForm(many=True), responses=AttendanceRecord(many=True)
    )
    @transaction.atomic
    def post(self, request, slug):
        form = self.get_serializer(
            data=request.data, many=True, max_length=120, allow_empty=False
        )
        form.is_valid(raise_exception=True)
        if not self.community.administrators.filter(pk=request.user.pk).exists():
            raise PermissionDenied()
        saved = []
        # Keep lock order stable across devices and accept unaffected households.
        for item in sorted(form.validated_data, key=lambda d: d["notice"]):
            try:
                saved.append(record(item, request.user, self.community))
            except ValidationError:
                continue
        return Response(
            AttendanceRecord(saved, many=True).data,
            headers={"Cache-Control": "private, no-store"},
        )
