from uuid import uuid4

from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import generics, serializers
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .households import memberships
from .models import Family, FamilyAccess, TreasuryEntry, WelfareRequest
from .treasury import PRIVATE, BookView, TreasuryWrite, amount, today


class WelfareFamily(serializers.ModelSerializer):
    community = serializers.CharField(source="community.slug")

    class Meta:
        model = Family
        fields = ("id", "code", "community", "representative")


class WelfareInput(serializers.Serializer):
    owner = serializers.UUIDField()
    submission_id = serializers.UUIDField()
    family = serializers.IntegerField(min_value=1)
    assistance = serializers.ChoiceField(
        source="category", choices=WelfareRequest._meta.get_field("category").choices
    )
    requested = amount()
    details = serializers.CharField(max_length=600)


class WelfareRecord(serializers.ModelSerializer):
    state = serializers.SerializerMethodField()
    reference = serializers.CharField(source="payment.reference", allow_null=True)
    paid_at = serializers.DateTimeField(source="payment.recorded_at", allow_null=True)
    reversed_at = serializers.DateTimeField(
        source="payment.reversal.recorded_at", allow_null=True
    )
    assistance = serializers.CharField(source="category")

    def get_state(self, obj) -> str:
        if obj.payment_id:
            return "reversed" if hasattr(obj.payment, "reversal") else "paid"
        if obj.approved is None:
            return "pending"
        return "approved" if obj.approved else "declined"

    class Meta:
        model = WelfareRequest
        fields = (
            "id",
            "submission_id",
            "family",
            "submitted_at",
            "assistance",
            "requested",
            "details",
            "state",
            "approved",
            "reviewed_at",
            "decision_note",
            "reference",
            "paid_at",
            "reversed_at",
        )


class CommitteeRecord(WelfareRecord):
    payer = serializers.UUIDField(source="payment.actor_id", allow_null=True)

    class Meta(WelfareRecord.Meta):
        fields = WelfareRecord.Meta.fields + ("applicant", "reviewer", "payer")


class WelfareInbox(serializers.Serializer):
    owner = serializers.UUIDField()
    families = WelfareFamily(many=True)
    cases = WelfareRecord(many=True)


class CommitteeInbox(WelfareInbox):
    cases = CommitteeRecord(many=True)
    excluded = serializers.ListField(child=serializers.IntegerField())
    handover = serializers.IntegerField(allow_null=True)
    treasurer = serializers.BooleanField()


def records():
    return WelfareRequest.objects.select_related("payment__reversal")


def check_owner(request, data):
    if data.pop("owner") != request.user.pk:
        raise PermissionDenied("Sign in with the original account.")


def submit(request, data, family):
    check_owner(request, data)
    data.pop("family")
    obj, created = WelfareRequest.objects.get_or_create(
        applicant=request.user,
        submission_id=data.pop("submission_id"),
        defaults={"family": family, **data},
    )
    if not created and (
        obj.family_id != family.pk or any(getattr(obj, k) != v for k, v in data.items())
    ):
        raise ValidationError("Submission ID already used.")
    return Response(WelfareRecord(obj).data, headers=PRIVATE)


class MyWelfare(generics.GenericAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = WelfareInput

    @extend_schema(responses=WelfareInbox)
    def get(self, request):
        families = list(
            Family.objects.select_related("community").filter(
                pk__in=memberships(request.user).values("family_id")
            )
        )
        inbox = {
            "owner": request.user.pk,
            "families": families,
            "cases": records().filter(applicant=request.user, family__in=families),
        }
        return Response(WelfareInbox(inbox).data, headers=PRIVATE)

    @extend_schema(responses=WelfareRecord)
    @transaction.atomic
    def post(self, request):
        form = self.get_serializer(data=request.data)
        form.is_valid(raise_exception=True)
        data = form.validated_data
        access = (
            memberships(request.user)
            .select_for_update()
            .filter(family_id=data["family"])
            .first()
        )
        if not access:
            raise PermissionDenied("Active verified household access required.")
        return submit(request, data, access.family)


def linked(user, group):
    return FamilyAccess.objects.filter(
        member=user, revoked_at=None, family__community=group
    )


class Committee(BookView):
    serializer_class = WelfareInput

    @extend_schema(responses=CommitteeInbox)
    @transaction.atomic
    def get(self, request, slug):
        self.lock()
        inbox = {
            "owner": request.user.pk,
            "families": Family.objects.select_related("community").filter(
                community=self.group
            ),
            "cases": records().filter(family__community=self.group),
            "excluded": linked(request.user, self.group).values_list(
                "family_id", flat=True
            ),
            "handover": self.last.pk if self.last else None,
            "treasurer": bool(self.last and self.last.recipient_id == request.user.pk),
        }
        return Response(CommitteeInbox(inbox).data, headers=PRIVATE)

    @extend_schema(responses=WelfareRecord)
    @transaction.atomic
    def post(self, request, slug):
        self.lock()
        form = self.get_serializer(data=request.data)
        form.is_valid(raise_exception=True)
        data = form.validated_data
        family = get_object_or_404(Family, pk=data["family"], community=self.group)
        return submit(request, data, family)


class WelfareReviewInput(serializers.Serializer):
    owner = serializers.UUIDField()
    approved = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=0)
    decision_note = serializers.CharField(max_length=300)


class CaseAction(BookView):
    def target(self, case):
        obj = get_object_or_404(
            WelfareRequest.objects.select_for_update(),
            pk=case,
            family__community=self.group,
        )
        if (
            obj.applicant_id == self.request.user.pk
            or linked(self.request.user, self.group).filter(family=obj.family).exists()
        ):
            raise PermissionDenied("An independent administrator is required.")
        return obj


class Review(CaseAction):
    serializer_class = WelfareReviewInput

    @extend_schema(responses=CommitteeRecord)
    @transaction.atomic
    def post(self, request, slug, case):
        data = self.inputs()
        obj = self.target(case)
        if obj.reviewed_at or data["approved"] > obj.requested:
            raise ValidationError("Check the request status and amount.")
        obj.reviewer = request.user
        obj.reviewed_at = timezone.now()
        obj.approved = data["approved"]
        obj.decision_note = data["decision_note"]
        obj.save(update_fields=["reviewer", "reviewed_at", "approved", "decision_note"])
        return Response(CommitteeRecord(obj).data, headers=PRIVATE)


class WelfarePaymentInput(TreasuryWrite):
    approved = amount()


class Pay(CaseAction):
    serializer_class = WelfarePaymentInput

    @extend_schema(responses=CommitteeRecord)
    @transaction.atomic
    def post(self, request, slug, case):
        data = self.inputs()
        obj = self.target(case)
        if not self.last:
            raise PermissionDenied("Assign a treasurer first.")
        self.authorize(data)
        if not obj.approved or obj.approved != data["approved"]:
            raise ValidationError("Refresh and confirm the approved amount.")
        if not obj.payment_id:
            reference = "AID-" + uuid4().hex.upper()
            entry = TreasuryEntry(
                community=self.group,
                actor=request.user,
                handover=self.last,
                submission_id=uuid4(),
                date=today(),
                reference=reference,
                fund="emergency",
                kind="expense",
                amount=obj.approved,
                note="Community assistance",
            )
            self.post_to_ledger(entry)
            obj.payment = entry
            obj.save(update_fields=["payment"])
        return Response(CommitteeRecord(obj).data, headers=PRIVATE)
