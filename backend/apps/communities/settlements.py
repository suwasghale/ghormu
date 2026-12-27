from decimal import Decimal

from django.db import transaction
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import extend_schema
from rest_framework import generics, serializers
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.response import Response

from .api import AssignedCommunityMixin
from .audit import actor_label
from .models import Ceremony, Community, Contribution

PRIVATE = {"Cache-Control": "private, no-store"}
NOTES = {"1000", "500", "100", "50", "20", "10", "5", "2", "1"}


class CashObservation(serializers.Serializer):
    collector = serializers.UUIDField()
    request_id = serializers.UUIDField()
    previous = serializers.IntegerField(min_value=0)
    basis = serializers.DictField(child=serializers.IntegerField(min_value=0))
    denominations = serializers.DictField(
        child=serializers.IntegerField(min_value=0, max_value=999999999)
    )
    loose = serializers.DecimalField(
        max_digits=18, decimal_places=2, min_value=Decimal("0")
    )
    reason = serializers.CharField(max_length=500, allow_blank=True, default="")

    def validate(self, data):
        notes = data["denominations"]
        if notes.keys() - NOTES:
            raise ValidationError("Unknown denomination.")
        counted = data["loose"] + sum(int(note) * qty for note, qty in notes.items())
        if counted >= 10**16:
            raise ValidationError("Cash total out of range.")
        data["counted"] = counted
        return data


class CashHistory(serializers.Serializer):
    id = serializers.IntegerField()
    actor = serializers.CharField()
    recorded_at = serializers.DateTimeField()
    expected = serializers.CharField()
    counted = serializers.CharField()
    loose = serializers.CharField()
    denominations = serializers.DictField(child=serializers.IntegerField())
    reason = serializers.CharField()


class CollectorBalance(serializers.Serializer):
    collector = serializers.UUIDField()
    label = serializers.CharField()
    basis = serializers.DictField(child=serializers.IntegerField())
    expected = serializers.CharField()
    balanced = serializers.BooleanField()
    history = CashHistory(many=True)


class SettlementReport(serializers.Serializer):
    collectors = CollectorBalance(many=True)
    finalized_by = serializers.CharField(allow_null=True)
    finalized_at = serializers.DateTimeField(allow_null=True)
    acknowledged_by = serializers.CharField(allow_null=True)


def balances(ceremony):
    groups = {}
    for row in (
        Contribution.objects.filter(ceremony=ceremony)
        .select_related("recorded_by")
        .order_by("pk")
    ):
        group = groups.setdefault(
            row.recorded_by_id,
            {
                "collector": row.recorded_by_id,
                "label": actor_label(row.recorded_by),
                "basis": {},
                "expected": Decimal("0.00"),
                "history": [],
            },
        )
        group["basis"][str(row.pk)] = row.revision
        group["expected"] += row.amount
    for count in ceremony.cash_counts.select_related("actor"):
        group = groups[count.collector_id]
        group["history"].append(
            {
                "id": count.pk,
                "actor": actor_label(count.actor),
                "recorded_at": count.recorded_at,
                "expected": count.expected,
                "counted": count.counted,
                "reason": count.reason,
                "denominations": count.denominations,
                "loose": count.loose,
            }
        )
        group["balanced"] = (
            count.basis == group["basis"]
            and count.expected == count.counted == group["expected"]
        )
    for group in groups.values():
        group.setdefault("balanced", group["expected"] == 0)
    return groups


def report(ceremony):
    return Response(
        SettlementReport(
            {
                "collectors": list(balances(ceremony).values()),
                "finalized_by": actor_label(ceremony.finalized_by)
                if ceremony.finalized_by
                else None,
                "finalized_at": ceremony.finalized_at,
                "acknowledged_by": actor_label(ceremony.acknowledged_by)
                if ceremony.acknowledged_by
                else None,
            }
        ).data,
        headers=PRIVATE,
    )


class CashSettlement(AssignedCommunityMixin, generics.GenericAPIView):
    roles = ("treasurer", "verifier")
    read_roles = ("auditor",)
    serializer_class = CashObservation

    @extend_schema(responses=SettlementReport)
    def get(self, request, slug, event):
        return report(
            get_object_or_404(Ceremony, pk=event, host__community=self.community)
        )

    @extend_schema(responses=SettlementReport)
    @transaction.atomic
    def post(self, request, slug, event):
        community = get_object_or_404(Community.objects.select_for_update(), slug=slug)
        if not self.authorized(community):
            raise NotFound()
        ceremony = get_object_or_404(
            Ceremony.objects.select_for_update(), pk=event, host__community=community
        )
        form = self.get_serializer(data=request.data)
        form.is_valid(raise_exception=True)
        values = dict(form.validated_data)
        collector = values.pop("collector")
        previous = values.pop("previous")
        existing = ceremony.cash_counts.filter(request_id=values["request_id"]).first()
        if existing:
            if (
                existing.actor_id != request.user.pk
                or existing.collector_id != collector
                or any(getattr(existing, k) != v for k, v in values.items())
            ):
                raise ValidationError("This count reference was already used.")
            return report(ceremony)
        if ceremony.gift_cost is not None:
            raise ValidationError("The handover is complete.")
        group = balances(ceremony).get(collector)
        if not group:
            raise NotFound()
        history = group["history"]
        if values["basis"] != group["basis"] or previous != (
            history[-1]["id"] if history else 0
        ):
            raise ValidationError("Refresh the register and recount.")
        if (values["counted"] != group["expected"] or history) and not values["reason"]:
            raise ValidationError("Explain the discrepancy or recount.")
        ceremony.cash_counts.create(
            collector_id=collector,
            actor=request.user,
            expected=group["expected"],
            **values,
        )
        return report(ceremony)
