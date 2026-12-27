from decimal import Decimal
from uuid import uuid4

from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import F, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import extend_schema, extend_schema_field
from rest_framework import generics, serializers
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

from .api import AssignedCommunityMixin, DonatedItem
from .attendance import AttendanceForm, record, visible
from .audit import apply_change
from .calendar_bs import nepali_date
from .invitations import NEPAL, starts
from .models import (
    Ceremony,
    CeremonyInvitation,
    Contribution,
    Family,
    FamilyAccess,
    FamilyProposal,
    TreasuryEntry,
)


def private(serializer):
    return Response(serializer.data, headers={"Cache-Control": "private, no-store"})


class HouseholdLabel(serializers.ModelSerializer):
    class Meta:
        model = Family
        fields = ("id", "code", "representative")


class HouseholdEvent(serializers.ModelSerializer):
    host = HouseholdLabel()
    kind = serializers.CharField()
    closed = serializers.SerializerMethodField()

    def get_closed(self, obj) -> bool:
        return obj.gift_cost is not None

    class Meta:
        model = Ceremony
        fields = ("id", "host", "recipient", "date", "kind", "closed")


class HouseholdEntry(serializers.ModelSerializer):
    items = DonatedItem(many=True, read_only=True)
    family = HouseholdLabel()
    ceremony = HouseholdEvent()

    class Meta:
        model = Contribution
        fields = (
            "id",
            "family",
            "ceremony",
            "amount",
            "contributor",
            "revision",
            "items",
        )


class ProposalInput(serializers.Serializer):
    submission_id = serializers.UUIDField(required=False)
    expected_revision = serializers.IntegerField(min_value=0)
    contributor = serializers.CharField(max_length=120)
    amount = serializers.DecimalField(
        max_digits=12, decimal_places=2, min_value=Decimal("0.01")
    )
    reason = serializers.CharField(max_length=500)


class ProposalSummary(ProposalInput):
    created_at = serializers.DateTimeField()
    reviewed_at = serializers.DateTimeField(allow_null=True)
    id = serializers.IntegerField()
    contribution = serializers.IntegerField(source="contribution_id")
    decision = serializers.CharField()


class AssistanceReceipt(serializers.ModelSerializer):
    reversed_on = serializers.DateField(source="reversal.date", allow_null=True)

    class Meta:
        model = TreasuryEntry
        fields = ("reference", "date", "amount", "reversed_on")


class MemberReply(serializers.Serializer):
    answer = serializers.CharField()
    representative = serializers.CharField()
    revision = serializers.IntegerField()
    submission_id = serializers.UUIDField()


class MemberInvitation(serializers.Serializer):
    id = serializers.IntegerField()
    notice = serializers.UUIDField(source="notice_id")
    host = HouseholdLabel(source="notice.host")
    recipient = serializers.CharField(source="notice.recipient")
    kind = serializers.CharField(source="notice.kind")
    venue = serializers.CharField(source="notice.venue")
    starts_at = serializers.TimeField(source="notice.starts_at")
    date = serializers.DateField(source="notice.date")
    day = serializers.SerializerMethodField()
    reply = serializers.SerializerMethodField()

    def get_day(self, obj) -> str:
        return nepali_date(obj.notice.date)

    @extend_schema_field(MemberReply(allow_null=True))
    def get_reply(self, obj):
        row = next((r for r in obj.records.all() if r.section == "reply"), None)
        return MemberReply(row).data if row else None


class HostSettlement(serializers.ModelSerializer):
    day = serializers.SerializerMethodField()

    def get_day(self, obj) -> str:
        return nepali_date(obj.date)

    class Meta:
        model = Ceremony
        fields = (
            "id",
            "recipient",
            "day",
            "gift_cost",
            "verifier_label",
            "finalized_at",
            "received_by_name",
            "acknowledged_at",
        )
        read_only_fields = fields


class HouseholdSnapshot(serializers.Serializer):
    settlements = HostSettlement(many=True)
    invitations = MemberInvitation(many=True)
    assistance = AssistanceReceipt(many=True)
    id = serializers.IntegerField()
    community = serializers.CharField(source="family.community.slug")
    family = HouseholdLabel()
    entries = HouseholdEntry(many=True)
    requests = ProposalSummary(many=True)


class MemberSnapshot(serializers.Serializer):
    owner = serializers.UUIDField()
    as_of = serializers.DateTimeField()
    households = HouseholdSnapshot(many=True)


def visible_entries(family):
    return Contribution.objects.filter(
        Q(family=family) | Q(ceremony__host=family),
        family__community_id=family.community_id,
        ceremony__host__community_id=family.community_id,
    )


def memberships(user):
    return FamilyAccess.objects.filter(
        member=user, member__is_verified=True, revoked_at=None
    )


class MyHouseholds(generics.GenericAPIView):
    serializer_class = MemberSnapshot

    def get(self, request):
        accounts = list(
            memberships(request.user).select_related("family__community").order_by("pk")
        )
        receipts = {}
        payments = (
            TreasuryEntry.objects.filter(
                welfarerequest__family_id__in=[a.family_id for a in accounts],
                community_id=F("welfarerequest__family__community_id"),
                fund="emergency",
                kind="expense",
            )
            .annotate(household_id=F("welfarerequest__family_id"))
            .select_related("reversal")
            .order_by("-date", "-pk")
        )
        for payment in payments:
            receipts.setdefault(payment.household_id, []).append(payment)
        for link in accounts:
            invitations = (
                CeremonyInvitation.objects.filter(
                    family=link.family,
                    notice__host__community_id=link.family.community_id,
                    notice__ceremony__isnull=False,
                    notice__ceremony__finalized_at=None,
                    notice__date__gte=timezone.localdate(timezone=NEPAL),
                )
                .exclude(state="closed")
                .select_related("notice__host")
                .prefetch_related("records")
                .order_by("notice__date", "notice__starts_at")
            )
            link.invitations = [
                i
                for i in invitations
                if visible(i) and starts(i.notice) > timezone.now()
            ]
            link.settlements = Ceremony.objects.filter(
                host=link.family, finalized_at__isnull=False, gift_cost__isnull=False
            ).order_by("-finalized_at")
            link.assistance = receipts.get(link.family_id, [])
            link.entries = (
                visible_entries(link.family)
                .select_related("family", "ceremony__host")
                .order_by("-ceremony__date", "-id")
            )
            link.requests = link.familyproposal_set.order_by("-id")
        return private(
            self.get_serializer(
                {
                    "owner": request.user.pk,
                    "as_of": timezone.now(),
                    "households": accounts,
                }
            )
        )


class AcknowledgeForm(serializers.Serializer):
    owner = serializers.UUIDField()
    name = serializers.CharField(max_length=120)
    finalized_at = serializers.DateTimeField()
    received = serializers.BooleanField()


class Acknowledge(generics.GenericAPIView):
    serializer_class = AcknowledgeForm

    @extend_schema(responses=HostSettlement)
    @transaction.atomic
    def post(self, request, link, event):
        access = get_object_or_404(
            memberships(request.user).select_for_update(), pk=link
        )
        ceremony = get_object_or_404(
            Ceremony.objects.select_for_update(),
            pk=event,
            host=access.family,
            gift_cost__isnull=False,
            finalized_at__isnull=False,
        )
        form = self.get_serializer(data=request.data)
        form.is_valid(raise_exception=True)
        data = form.validated_data
        if (
            data["owner"] != request.user.pk
            or not data["received"]
            or data["finalized_at"] != ceremony.finalized_at
        ):
            raise ValidationError("Review the settlement and confirm receipt.")
        if ceremony.acknowledged_at:
            if (
                ceremony.acknowledged_by_id != request.user.pk
                or ceremony.received_by_name != data["name"]
            ):
                raise ValidationError("Receipt has already been acknowledged.")
        else:
            ceremony.acknowledged_by = request.user
            ceremony.received_by_name = data["name"]
            ceremony.acknowledged_at = timezone.now()
            ceremony.save(
                update_fields=["acknowledged_by", "received_by_name", "acknowledged_at"]
            )
        return private(HostSettlement(ceremony))


class Reply(generics.GenericAPIView):
    serializer_class = AttendanceForm

    @extend_schema(responses=MemberReply)
    @transaction.atomic
    def post(self, request, link):
        access = get_object_or_404(
            memberships(request.user).select_for_update(), pk=link
        )
        form = self.get_serializer(data=request.data)
        form.is_valid(raise_exception=True)
        row = record(
            form.validated_data, request.user, access.family.community, access.family
        )
        return private(MemberReply(row))


class SubmitProposal(generics.GenericAPIView):
    serializer_class = ProposalInput

    @extend_schema(responses=ProposalSummary)
    @transaction.atomic
    def post(self, request, link, entry):
        access = get_object_or_404(
            memberships(request.user).select_for_update(), pk=link
        )
        row = get_object_or_404(visible_entries(access.family), pk=entry)
        ceremony = Ceremony.objects.select_for_update().get(pk=row.ceremony_id)
        row.refresh_from_db()
        form = self.get_serializer(data=request.data)
        form.is_valid(raise_exception=True)
        data = form.validated_data
        if data.get("submission_id"):
            prior = access.familyproposal_set.filter(
                submission_id=data["submission_id"]
            ).first()
            if prior:
                if prior.contribution_id != row.pk or any(
                    getattr(prior, k) != v for k, v in data.items()
                ):
                    raise ValidationError("Request ID already used.")
                return private(ProposalSummary(prior))
        if ceremony.gift_cost is not None or row.revision != data["expected_revision"]:
            raise ValidationError("Refresh the register. This entry changed or closed.")
        if row.contributor == data["contributor"] and row.amount == data["amount"]:
            raise ValidationError("Change the amount or contributor.")
        proposal, created = FamilyProposal.objects.get_or_create(
            access=access, contribution=row, decision="pending", defaults=data
        )
        if not created and any(getattr(proposal, k) != v for k, v in data.items()):
            raise ValidationError("A request is already pending.")
        return private(ProposalSummary(proposal))


class LinkSummary(serializers.ModelSerializer):
    email = serializers.EmailField(source="member.email")
    family = HouseholdLabel()

    class Meta:
        model = FamilyAccess
        fields = ("id", "email", "family")


class ReviewItem(ProposalSummary):
    access = LinkSummary()
    entry = HouseholdEntry(source="contribution")


class ManagementSnapshot(serializers.Serializer):
    accounts = LinkSummary(many=True)
    requests = ReviewItem(many=True)


class GrantInput(serializers.Serializer):
    family = serializers.IntegerField(min_value=1)
    email = serializers.EmailField()


class ManageHouseholds(AssignedCommunityMixin, generics.GenericAPIView):
    serializer_class = GrantInput

    @extend_schema(responses=ManagementSnapshot)
    def get(self, request, slug):
        accounts = (
            FamilyAccess.objects.filter(
                family__community=self.community, revoked_at=None
            )
            .select_related("member", "family")
            .order_by("family__code")
        )
        proposals = (
            FamilyProposal.objects.filter(
                access__in=accounts,
                decision="pending",
                contribution__family__community=self.community,
                contribution__ceremony__host__community=self.community,
            )
            .select_related(
                "access__member",
                "access__family",
                "contribution__family",
                "contribution__ceremony__host",
            )
            .order_by("pk")
        )
        return private(
            ManagementSnapshot({"accounts": accounts, "requests": proposals})
        )

    @extend_schema(responses=LinkSummary)
    @transaction.atomic
    def post(self, request, slug):
        form = self.get_serializer(data=request.data)
        form.is_valid(raise_exception=True)
        data = form.validated_data
        family = get_object_or_404(
            Family.objects.select_for_update(),
            community=self.community,
            pk=data["family"],
        )
        member = get_object_or_404(
            get_user_model(),
            email=data["email"].lower(),
            is_active=True,
            is_verified=True,
        )
        link, _ = FamilyAccess.objects.get_or_create(
            member=member,
            family=family,
            revoked_at=None,
            defaults={"granted_by": request.user},
        )
        return private(LinkSummary(link))


class RevokeHousehold(AssignedCommunityMixin, generics.GenericAPIView):
    @extend_schema(request=None, responses={204: None})
    @transaction.atomic
    def post(self, request, slug, link):
        access = get_object_or_404(
            FamilyAccess.objects.select_for_update(),
            family__community=self.community,
            pk=link,
            revoked_at=None,
        )
        access.revoked_at = timezone.now()
        access.revoked_by = request.user
        access.save(update_fields=["revoked_at", "revoked_by"])
        access.familyproposal_set.filter(decision="pending").update(
            decision="revoked", reviewed_at=access.revoked_at, reviewed_by=request.user
        )
        return Response(status=204)


class ReviewInput(serializers.Serializer):
    decision = serializers.ChoiceField(choices=["approved", "declined"])


class ReviewProposal(AssignedCommunityMixin, generics.GenericAPIView):
    serializer_class = ReviewInput

    @extend_schema(responses=ProposalSummary)
    @transaction.atomic
    def post(self, request, slug, proposal):
        form = self.get_serializer(data=request.data)
        form.is_valid(raise_exception=True)
        item = get_object_or_404(
            FamilyProposal, pk=proposal, access__family__community=self.community
        )
        access = get_object_or_404(
            FamilyAccess.objects.select_for_update(), pk=item.access_id, revoked_at=None
        )
        item = get_object_or_404(
            FamilyProposal.objects.select_for_update(), pk=item.pk, decision="pending"
        )
        item.decision = form.validated_data["decision"]
        if item.decision == "approved":
            ceremony = get_object_or_404(
                Ceremony.objects.select_for_update(),
                pk=item.contribution.ceremony_id,
                host__community=self.community,
            )
            row = get_object_or_404(
                visible_entries(access.family).select_for_update(),
                pk=item.contribution_id,
                ceremony=ceremony,
            )
            apply_change(
                ceremony,
                row,
                request.user,
                {
                    "request_id": uuid4(),
                    "expected_revision": item.expected_revision,
                    "contributor": item.contributor,
                    "amount": item.amount,
                    "reason": item.reason,
                },
            )
        item.reviewed_by = request.user
        item.reviewed_at = timezone.now()
        item.save(update_fields=["decision", "reviewed_by", "reviewed_at"])
        return private(ProposalSummary(item))
