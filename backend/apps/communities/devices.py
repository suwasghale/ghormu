from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import generics, serializers
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.response import Response

from .api import AssignedCommunityMixin
from .models import Ceremony, Community, RecordingDevice
from .readiness import readiness_by_event

PRIVATE = {"Cache-Control": "private, no-store"}


class RecorderStatus(serializers.ModelSerializer):
    collector = serializers.CharField(source="account.email", read_only=True)

    assigned_families = serializers.ListField(
        child=serializers.IntegerField(), read_only=True
    )
    released = serializers.SerializerMethodField()

    def get_released(self, instance) -> bool:
        return instance.released_by_id is not None

    def to_representation(self, instance):
        data = super().to_representation(instance)
        if self.context.get("limited"):
            data["assigned_families"] = []
            data["collector"] = ""
            data["reason"] = ""
            data["released_by"] = None
        return data

    class Meta:
        model = RecordingDevice
        fields = (
            "id",
            "label",
            "collector",
            "assigned_families",
            "registered_at",
            "synced_at",
            "finished_at",
            "released_by",
            "released",
            "reason",
        )
        read_only_fields = fields


class RecorderAction(serializers.Serializer):
    action = serializers.ChoiceField(choices=("register", "sync", "finish", "release"))
    token = serializers.UUIDField(required=False)
    label = serializers.CharField(max_length=60, required=False)
    device = serializers.IntegerField(min_value=1, required=False)
    reason = serializers.CharField(max_length=240, required=False)

    def validate(self, attrs):
        action = attrs["action"]
        required = {"device", "reason"} if action == "release" else {"token"}
        if action == "register":
            required.add("label")
        if set(attrs) != required | {"action"}:
            raise ValidationError("Check recorder details.")
        return attrs


class PhonePlan(serializers.Serializer):
    device = serializers.IntegerField(min_value=1)
    previous = serializers.ListField(child=serializers.IntegerField(min_value=1))
    families = serializers.ListField(child=serializers.IntegerField(min_value=1))


class CollectionPlan(serializers.Serializer):
    phones = PhonePlan(many=True, allow_empty=False)


class Recorders(AssignedCommunityMixin, generics.GenericAPIView):
    roles = ("collector", "treasurer")
    read_roles = ("verifier",)
    serializer_class = RecorderAction
    queryset = RecordingDevice.objects.none()
    filter_backends = []

    @extend_schema(responses=RecorderStatus(many=True))
    def get(self, request, slug, event):
        ceremony = get_object_or_404(Ceremony, pk=event, host__community=self.community)
        rows = ceremony.recorders.select_related("account")
        if self.role == "collector":
            rows = rows.filter(account=request.user)
        return Response(
            RecorderStatus(
                rows,
                many=True,
                context={"limited": self.role in ("verifier", "treasurer")},
            ).data,
            headers=PRIVATE,
        )

    @extend_schema(request=CollectionPlan, responses=RecorderStatus(many=True))
    @transaction.atomic
    def put(self, request, slug, event):
        group = get_object_or_404(
            Community.objects.select_for_update(), pk=self.community.pk
        )
        if not self.authorized(group) or self.role != "owner":
            raise NotFound()
        ceremony = get_object_or_404(
            Ceremony.objects.select_for_update(), pk=event, host__community=group
        )
        if ceremony.gift_cost is not None:
            raise ValidationError("This ceremony is closed.")
        form = CollectionPlan(data=request.data)
        form.is_valid(raise_exception=True)
        phones = form.validated_data["phones"]
        rows = {row.pk: row for row in ceremony.recorders.select_related("account")}
        if len(phones) != len(rows) or {p["device"] for p in phones} != set(rows):
            raise ValidationError("Refresh the phone list.")
        expected = readiness_by_event(group, event)(event)["expected"]
        if not expected:
            raise ValidationError("Confirm invitations first.")
        available = set(expected)
        for phone in phones:
            row = rows[phone["device"]]
            if row.assigned_families != phone["previous"]:
                raise ValidationError("Assignments changed. Refresh before editing.")
            families = phone["families"]
            if row.finished_at and not set(families).issubset(row.assigned_families):
                raise ValidationError("Choose an open phone.")
            for family in families:
                if family not in available:
                    raise ValidationError("Assign each invited household at most once.")
                available.remove(family)
            row.assigned_families = sorted(families)
        RecordingDevice.objects.bulk_update(list(rows.values()), ["assigned_families"])
        return Response(
            RecorderStatus(list(rows.values()), many=True).data, headers=PRIVATE
        )

    @extend_schema(responses=RecorderStatus)
    @transaction.atomic
    def post(self, request, slug, event):
        form = self.get_serializer(data=request.data)
        form.is_valid(raise_exception=True)
        data = form.validated_data
        group = get_object_or_404(
            Community.objects.select_for_update(), pk=self.community.pk
        )
        if not self.authorized(group):
            raise NotFound()
        ceremony = get_object_or_404(
            Ceremony.objects.select_for_update(), pk=event, host__community=group
        )
        action = data["action"]
        if action == "release":
            if self.role != "owner":
                raise NotFound()
            row = get_object_or_404(ceremony.recorders, pk=data["device"])
            if row.finished_at is None:
                row.finished_at = timezone.now()
                row.released_by = request.user
                row.reason = data["reason"]
                row.save()
        else:
            if action == "register":
                if ceremony.gift_cost is not None:
                    raise ValidationError("This ceremony is closed.")
                row, _ = RecordingDevice.objects.get_or_create(
                    token=data["token"],
                    defaults={
                        "ceremony": ceremony,
                        "account": request.user,
                        "label": data["label"],
                    },
                )
                if row.account_id != request.user.pk or row.ceremony_id != event:
                    raise NotFound()
            else:
                row = get_object_or_404(
                    ceremony.recorders, token=data["token"], account=request.user
                )
                if not row.finished_at:
                    row.synced_at = timezone.now()
                    if action == "finish":
                        row.finished_at = row.synced_at
                    row.save()
        return Response(RecorderStatus(row).data, headers=PRIVATE)
