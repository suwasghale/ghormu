from decimal import Decimal

from django.db import transaction
from django.db.models import Prefetch
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import extend_schema
from rest_framework import generics, serializers
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.response import Response

from .api import AssignedCommunityMixin, ContributionSerializer, DonatedItem
from .models import Ceremony, Contribution, ContributionCorrection


class ContributionChangeSerializer(serializers.Serializer):
    items = DonatedItem(many=True, required=False, max_length=30)
    request_id = serializers.UUIDField()
    recorder_token = serializers.UUIDField(required=False)
    offline_owner = serializers.UUIDField(required=False)
    expected_revision = serializers.IntegerField(min_value=0)
    contributor = serializers.CharField(max_length=120)
    amount = serializers.DecimalField(
        max_digits=12, decimal_places=2, min_value=Decimal("0")
    )
    reason = serializers.CharField(max_length=500)

    def validate(self, attrs):
        if set(self.initial_data) - set(self.fields):
            raise ValidationError("Check the contribution fields.")
        if (
            attrs.get("offline_owner", self.context["request"].user.pk)
            != self.context["request"].user.pk
        ):
            raise ValidationError("Use the original recorder account.")
        return attrs


def apply_change(ceremony, row, actor, data):
    """Caller holds the ceremony and contribution locks in that order."""
    if ceremony.gift_cost is not None:
        raise ValidationError("The handover is complete.")
    if row.revision != data["expected_revision"]:
        raise ValidationError(
            "Someone already corrected this entry. Refresh and review it."
        )
    items = data.get("items", row.items)
    if not items and not data["amount"]:
        raise ValidationError("Enter cash or items.")
    if (
        row.contributor == data["contributor"]
        and row.amount == data["amount"]
        and items == row.items
    ):
        raise ValidationError("Change the amount, items or contributor.")
    row.corrections.create(
        actor=actor,
        request_id=data["request_id"],
        revision=row.revision + 1,
        previous_contributor=row.contributor,
        previous_amount=row.amount,
        previous_items=row.items,
        items=items,
        contributor=data["contributor"],
        amount=data["amount"],
        reason=data["reason"],
    )
    row.revision += 1
    row.contributor = data["contributor"]
    row.amount = data["amount"]
    row.items = items
    row.save(update_fields=["contributor", "amount", "revision", "items"])


class CorrectContribution(AssignedCommunityMixin, generics.GenericAPIView):
    roles = ("treasurer",)
    serializer_class = ContributionChangeSerializer

    @extend_schema(responses=ContributionSerializer)
    @transaction.atomic
    def post(self, request, slug, event, entry):
        # Use the same parent lock and lock order as recording and handover.
        ceremony = get_object_or_404(
            Ceremony.objects.select_for_update(),
            pk=event,
            host__community=self.community,
        )
        row = get_object_or_404(
            Contribution.objects.select_for_update(),
            pk=entry,
            ceremony=ceremony,
            family__community=self.community,
        )
        form = self.get_serializer(data=request.data)
        form.is_valid(raise_exception=True)
        token = form.validated_data.pop("recorder_token", None)
        if (
            token
            and not ceremony.recorders.filter(
                token=token, account=request.user, finished_at=None
            ).exists()
        ):
            raise NotFound()
        data = form.validated_data
        request_id = data["request_id"]
        previous = row.corrections.filter(request_id=request_id).first()
        if previous:
            if (
                previous.actor_id != request.user.pk
                or previous.items != data.get("items", previous.previous_items)
                or previous.revision != data["expected_revision"] + 1
                or any(
                    getattr(previous, key) != data[key]
                    for key in ("reason", "amount", "contributor")
                )
            ):
                raise ValidationError("This correction reference was already used.")
        else:
            apply_change(ceremony, row, request.user, data)
        return Response(
            ContributionSerializer(row, context=self.get_serializer_context()).data,
            headers={"Cache-Control": "private, no-store"},
        )


def actor_label(user):
    return f"{user.full_name} ({user.pk})" if user.full_name else str(user.pk)


class AuditRecordSerializer(serializers.Serializer):
    items = DonatedItem(many=True, required=False)
    previous_items = DonatedItem(many=True, required=False)
    action = serializers.ChoiceField(choices=["recorded", "corrected", "handover"])
    actor = serializers.CharField(allow_null=True)
    at = serializers.DateTimeField(allow_null=True)
    family = serializers.CharField(required=False)
    contributor = serializers.CharField(required=False)
    amount = serializers.DecimalField(max_digits=14, decimal_places=2)
    previous_amount = serializers.DecimalField(
        max_digits=12, decimal_places=2, required=False
    )
    previous_contributor = serializers.CharField(required=False)
    reason = serializers.CharField(required=False)
    revision = serializers.IntegerField(required=False)


class CeremonyAudit(AssignedCommunityMixin, generics.GenericAPIView):
    read_roles = ("treasurer", "auditor")
    queryset = Contribution.objects.none()
    filter_backends = ()
    serializer_class = AuditRecordSerializer

    @extend_schema(responses=AuditRecordSerializer(many=True))
    def get(self, request, slug, event):
        ceremony = get_object_or_404(
            Ceremony.objects.select_related("finalized_by"),
            pk=event,
            host__community=self.community,
        )
        rows = (
            Contribution.objects.filter(
                ceremony=ceremony, family__community=self.community
            )
            .select_related("family", "recorded_by")
            .prefetch_related(
                Prefetch(
                    "corrections",
                    queryset=ContributionCorrection.objects.select_related("actor"),
                )
            )
        )
        log = []
        for row in rows:
            changes = list(row.corrections.all())
            original = changes[0] if changes else None
            log.append(
                {
                    "action": "recorded",
                    "at": row.recorded_at,
                    "actor": actor_label(row.recorded_by),
                    "family": row.family.code,
                    "contributor": original.previous_contributor
                    if original
                    else row.contributor,
                    "amount": original.previous_amount if original else row.amount,
                    "items": original.previous_items if original else row.items,
                    "revision": 0,
                }
            )
            for change in changes:
                log.append(
                    {
                        "action": "corrected",
                        "at": change.changed_at,
                        "actor": actor_label(change.actor),
                        "family": row.family.code,
                        "contributor": change.contributor,
                        "items": change.items,
                        "previous_items": change.previous_items,
                        "amount": change.amount,
                        "previous_amount": change.previous_amount,
                        "previous_contributor": change.previous_contributor,
                        "reason": change.reason,
                        "revision": change.revision,
                    }
                )
        log.sort(key=lambda item: item["at"])
        if ceremony.gift_cost is not None:
            log.append(
                {
                    "action": "handover",
                    "at": ceremony.finalized_at,
                    "amount": ceremony.gift_cost,
                    "actor": actor_label(ceremony.finalized_by)
                    if ceremony.finalized_by
                    else None,
                }
            )
        return Response(
            self.get_serializer(log, many=True).data,
            headers={"Cache-Control": "private, no-store"},
        )
