from zoneinfo import ZoneInfo

from django.db import transaction
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import generics, serializers
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response

from .api import AssignedCommunityMixin
from .attendance import AttendanceRecord
from .invitations import InvitationRecord, schedule_invitations
from .models import Ceremony, Community, Family, FamilyPerson, SagunNotice

DETAILS = ("recipient", "kind", "date", "starts_at", "venue", "received_on", "item")
PRIVATE = {"Cache-Control": "private, no-store"}


class SagunRecord(serializers.ModelSerializer):
    kind = serializers.CharField(read_only=True)
    records = AttendanceRecord(many=True, read_only=True)
    contributed = serializers.SerializerMethodField()
    closed = serializers.SerializerMethodField()

    def get_contributed(self, obj) -> list[int]:
        if not obj.ceremony_id:
            return []
        return [c.family_id for c in obj.ceremony.contribution_set.all()]

    def get_closed(self, obj) -> bool:
        return bool(obj.ceremony_id and obj.ceremony.finalized_at)

    invitations = InvitationRecord(many=True, read_only=True)

    class Meta:
        model = SagunNotice
        fields = (
            "id",
            "host",
            *DETAILS,
            "received_by",
            "receiving_family",
            "receiver_label",
            "ceremony",
            "invitations",
            "records",
            "contributed",
            "closed",
            "revision",
            "submission_id",
            "updated_at",
            "updated_by",
        )
        read_only_fields = fields


class SagunForm(serializers.Serializer):
    owner = serializers.UUIDField()
    id = serializers.UUIDField()
    revision = serializers.IntegerField(min_value=0)
    submission_id = serializers.UUIDField()
    host = serializers.IntegerField(min_value=1)
    recipient = serializers.CharField(max_length=120)
    kind = serializers.CharField(max_length=12)
    date = serializers.DateField(allow_null=True, default=None)
    starts_at = serializers.TimeField(allow_null=True, default=None)
    venue = serializers.CharField(max_length=160, allow_blank=True, default="")
    confirm = serializers.BooleanField()
    received_on = serializers.DateField(allow_null=True, default=None)
    received_by = serializers.UUIDField(allow_null=True, default=None)
    receiving_family = serializers.IntegerField(
        allow_null=True, min_value=1, default=None
    )
    item = serializers.CharField(max_length=80, allow_blank=True, default="")

    def validate(self, attrs):
        if attrs["kind"] not in dict(Ceremony._meta.get_field("kind").choices):
            raise ValidationError("Unknown ceremony type.")
        receipt = ("received_on", "received_by", "receiving_family", "item")
        if attrs["confirm"]:
            if not all(attrs[k] for k in (*receipt, "date", "starts_at", "venue")):
                raise ValidationError("Complete the ceremony and sagun details.")
            today = timezone.localdate(timezone=ZoneInfo("Asia/Kathmandu"))
            if attrs["received_on"] > min(today, attrs["date"]):
                raise ValidationError("Check the sagun date.")
        elif any(attrs[k] for k in receipt):
            raise ValidationError("Drafts cannot record receipt.")
        return attrs


class SagunUpdate(AssignedCommunityMixin, generics.GenericAPIView):
    serializer_class = SagunForm
    queryset = SagunNotice.objects.none()

    @extend_schema(responses=SagunRecord)
    @transaction.atomic
    def post(self, request, slug):
        form = self.get_serializer(data=request.data)
        form.is_valid(raise_exception=True)
        data = form.validated_data
        community = Community.objects.select_for_update().get(pk=self.community.pk)
        if (
            data["owner"] != request.user.pk
            or not community.administrators.filter(pk=request.user.pk).exists()
        ):
            raise PermissionDenied()
        host = Family.objects.filter(community=community, pk=data["host"]).first()
        if not host:
            raise ValidationError("Unknown host.")
        notice = SagunNotice.objects.filter(pk=data["id"]).first()
        values = {k: data[k] for k in DETAILS}
        values.update(
            host_id=host.pk,
            received_by_id=data["received_by"],
            receiving_family_id=data["receiving_family"],
            updated_by_id=request.user.pk,
            submission_id=data["submission_id"],
        )
        if notice:
            if notice.host_id != host.pk:
                raise ValidationError("Host cannot change.")
            if notice.submission_id == data["submission_id"]:
                if notice.revision != data["revision"] + 1 or any(
                    getattr(notice, k) != v for k, v in values.items()
                ):
                    raise ValidationError("Conflicting submission.")
                return Response(SagunRecord(notice).data, headers=PRIVATE)
        else:
            notice = SagunNotice(id=data["id"])
        if notice.ceremony_id or notice.revision != data["revision"]:
            raise ValidationError("This notice changed. Refresh first.")
        for key, value in values.items():
            setattr(notice, key, value)
        if data["confirm"]:
            receivers = (
                FamilyPerson.objects.select_related("family")
                .filter(
                    pk=notice.received_by_id,
                    family_id=notice.receiving_family_id,
                    family__community=community,
                )
                .exclude(family=host)
            )
            if host.handover_plan_id:
                receivers = receivers.filter(
                    pk__in=host.handover_plan.members.filter(
                        household_id=notice.receiving_family_id
                    ).values("person_id")
                )
            else:
                receivers = receivers.filter(role="main")
            person = receivers.first()
            if not person:
                raise ValidationError("Review the receiving household.")
            notice.receiver_label = f"{person.family.code} · {person.name}"
            event = {
                "host": host,
                "kind": notice.kind,
                "date": notice.date,
                "recipient": notice.recipient,
            }
            if Ceremony.objects.filter(
                host=host,
                kind=notice.kind,
                date=notice.date,
                recipient__iexact=notice.recipient,
            ).exists():
                raise ValidationError("This ceremony is already registered.")
            notice.ceremony = Ceremony.objects.create(**event)
        notice.revision += 1
        notice.save(force_insert=notice.revision == 1)
        if notice.ceremony_id:
            schedule_invitations(notice)
        return Response(SagunRecord(notice).data, headers=PRIVATE)
