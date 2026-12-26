from decimal import Decimal
from zoneinfo import ZoneInfo

from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import generics, serializers
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response

from .api import AssignedCommunityMixin, FamilySerializer
from .models import AnnualFee, Community, Family, TreasuryEntry, TreasuryHandover

NPT = ZoneInfo("Asia/Kathmandu")
FUNDS = ("general", "savings", "emergency")
PRIVATE = {"Cache-Control": "private, no-store"}


def today():
    return timezone.localdate(timezone=NPT)


def amount():
    return serializers.DecimalField(
        max_digits=12, decimal_places=2, min_value=Decimal("0.01")
    )


def counted():
    return serializers.DecimalField(
        max_digits=18, decimal_places=2, min_value=Decimal(0)
    )


class FeeRecord(serializers.ModelSerializer):
    class Meta:
        model = AnnualFee
        fields = ("id", "year", "amount", "households", "actor", "recorded_at")


class LedgerRecord(serializers.ModelSerializer):
    class Meta:
        model = TreasuryEntry
        fields = (
            "id",
            "submission_id",
            "handover",
            "reference",
            "date",
            "kind",
            "fund",
            "amount",
            "note",
            "family",
            "fee",
            "reversal_of",
            "actor",
            "recorded_at",
        )


class CustodyRecord(serializers.ModelSerializer):
    class Meta:
        model = TreasuryHandover
        fields = (
            "id",
            "actor",
            "recipient",
            "recorded_at",
            "last_entry",
            "general",
            "savings",
            "emergency",
            "note",
        )


class TreasuryBook(serializers.Serializer):
    owner = serializers.UUIDField()
    community = serializers.CharField()
    admins = serializers.DictField(child=serializers.CharField())
    families = FamilySerializer(many=True)
    fees = FeeRecord(many=True)
    entries = LedgerRecord(many=True)
    handovers = CustodyRecord(many=True)
    balances = serializers.DictField(child=counted())
    as_of = serializers.DateTimeField()


class TreasuryWrite(serializers.Serializer):
    owner = serializers.UUIDField()
    handover = serializers.IntegerField(allow_null=True, min_value=1)


class FeeInput(TreasuryWrite):
    year = serializers.IntegerField(min_value=2000, max_value=9999)
    amount = amount()


class CustodyInput(TreasuryWrite):
    last_entry = serializers.IntegerField(min_value=0)
    recipient = serializers.UUIDField()
    general = counted()
    savings = counted()
    emergency = counted()
    note = serializers.CharField(max_length=300)


class LedgerInput(TreasuryWrite):
    submission_id = serializers.UUIDField()
    reference = serializers.CharField(max_length=80)
    date = serializers.DateField()
    kind = serializers.ChoiceField(
        choices=TreasuryEntry._meta.get_field("kind").choices
    )
    fund = serializers.ChoiceField(choices=FUNDS)
    amount = amount()
    note = serializers.CharField(max_length=300)
    family = serializers.IntegerField(min_value=1, allow_null=True, default=None)
    fee = serializers.IntegerField(min_value=1, allow_null=True, default=None)
    reversal_of = serializers.IntegerField(min_value=1, allow_null=True, default=None)

    def validate_reference(self, value):
        code = value.upper()
        if len(code) > 80:
            raise ValidationError("Reference too long.")
        return code


def signed(entry):
    outgoing = (entry.kind == "expense") != bool(entry.reversal_of_id)
    return -entry.amount if outgoing else entry.amount


def balances(entries):
    totals = dict.fromkeys(FUNDS, Decimal("0.00"))
    for entry in entries:
        totals[entry.fund] += signed(entry)
    return totals


class BookView(AssignedCommunityMixin, generics.GenericAPIView):
    roles = ("treasurer",)
    queryset = Community.objects.none()

    def lock(self):
        # Serialize all ledger, fee and custody changes per community.
        self.group = get_object_or_404(
            Community.objects.select_for_update(), pk=self.community.pk
        )
        self.admins = {
            a.pk: a for a in self.group.administrators.filter(is_active=True)
        }
        for grant in self.group.assignments.filter(
            role="treasurer",
            revoked_at=None,
            member__is_active=True,
            member__is_verified=True,
        ).select_related("member"):
            self.admins[grant.member_id] = grant.member
        if self.request.user.pk not in self.admins:
            raise PermissionDenied()
        self.last = (
            TreasuryHandover.objects.filter(community=self.group).order_by("pk").last()
        )
        self.entries = TreasuryEntry.objects.filter(community=self.group)

    def inputs(self):
        self.lock()
        form = self.get_serializer(data=self.request.data)
        form.is_valid(raise_exception=True)
        data = form.validated_data
        if data.pop("owner") != self.request.user.pk:
            raise PermissionDenied("Use the original account.")
        return data

    def authorize(self, data, reconciling=False):
        if data["handover"] != (self.last.pk if self.last else None):
            raise ValidationError("Custody changed. Refresh the ledger.")
        if (
            self.last
            and self.last.recipient_id != self.request.user.pk
            and not (reconciling and self.last.recipient_id not in self.admins)
        ):
            raise PermissionDenied("Only the current treasurer may post.")

    def post_to_ledger(self, entry):
        """Validate and insert under the community lock held by the caller."""
        if entry.date > today() or (
            self.last and entry.date < self.last.recorded_at.astimezone(NPT).date()
        ):
            raise ValidationError("Check the transaction date and custody period.")
        if self.entries.filter(reference=entry.reference).exists():
            raise ValidationError("Reference already used.")
        if entry.reversal_of_id:
            original = self.entries.filter(
                pk=entry.reversal_of_id, reversal_of=None, reversal__isnull=True
            ).first()
            if (
                not original
                or original.date > entry.date
                or any(
                    getattr(entry, k) != getattr(original, k)
                    for k in ("amount", "fund", "kind", "family_id", "fee_id")
                )
            ):
                raise ValidationError("Invalid or repeated reversal.")
        if entry.kind == "fee":
            fee = AnnualFee.objects.filter(
                pk=entry.fee_id, community=self.group, households=entry.family_id
            ).first()
            if not fee or not entry.family_id or entry.fund != "general":
                raise ValidationError("Invalid household or fee.")
            paid = sum(
                signed(e)
                for e in self.entries.filter(family_id=entry.family_id, fee=fee)
            )
            if not 0 <= paid + signed(entry) <= fee.amount:
                raise ValidationError("Payment exceeds the household fee.")
        elif entry.family_id or entry.fee_id:
            raise ValidationError("Only fee payments use a household.")
        # A backdated expense must also leave later historical balances valid.
        running = Decimal(0)
        for row in sorted(
            [*self.entries.filter(fund=entry.fund), entry], key=lambda e: e.date
        ):
            running += signed(row)
            if running < 0 or running >= 10**16:
                raise ValidationError("Invalid fund balance.")
        entry.save()


class Treasury(BookView):
    serializer_class = TreasuryBook

    @transaction.atomic
    def get(self, request, slug):
        self.lock()
        book = {
            "owner": request.user.pk,
            "community": slug,
            "admins": {
                str(k): (" ".join([a.first_name, a.last_name]).strip() or a.email)
                for k, a in self.admins.items()
            },
            "families": Family.objects.filter(community=self.group)
            .select_related("ancestry")
            .prefetch_related("people"),
            "fees": AnnualFee.objects.filter(community=self.group)
            .prefetch_related("households")
            .order_by("year"),
            "entries": self.entries,
            "handovers": TreasuryHandover.objects.filter(community=self.group).order_by(
                "pk"
            ),
            "balances": balances(self.entries),
            "as_of": timezone.now(),
        }
        return Response(self.get_serializer(book).data, headers=PRIVATE)


class SetFee(BookView):
    serializer_class = FeeInput

    @extend_schema(responses=FeeRecord)
    @transaction.atomic
    def post(self, request, slug):
        data = self.inputs()
        self.authorize(data)
        households = list(Family.objects.filter(community=self.group))
        if not households or data["year"] > today().year + 1:
            raise ValidationError("Check households and year.")
        if AnnualFee.objects.filter(community=self.group, year=data["year"]).exists():
            raise ValidationError("Fee already set.")
        fee = AnnualFee.objects.create(
            community=self.group,
            year=data["year"],
            amount=data["amount"],
            actor=request.user,
        )
        fee.households.set(households)
        return Response(FeeRecord(fee).data, headers=PRIVATE)


class PostEntry(BookView):
    serializer_class = LedgerInput

    @extend_schema(responses=LedgerRecord)
    @transaction.atomic
    def post(self, request, slug):
        data = self.inputs()
        prior = self.entries.filter(submission_id=data["submission_id"]).first()
        fields = {
            k + "_id" if k in ("family", "fee", "handover", "reversal_of") else k: v
            for k, v in data.items()
        }
        if prior:
            if prior.actor_id != request.user.pk or any(
                getattr(prior, k) != v for k, v in fields.items()
            ):
                raise ValidationError("Submission ID already used.")
            return Response(LedgerRecord(prior).data, headers=PRIVATE)
        self.authorize(data)
        entry = TreasuryEntry(community=self.group, actor=request.user, **fields)
        self.post_to_ledger(entry)
        return Response(LedgerRecord(entry).data, headers=PRIVATE)


class Reconcile(BookView):
    serializer_class = CustodyInput

    @extend_schema(responses=CustodyRecord)
    @transaction.atomic
    def post(self, request, slug):
        data = self.inputs()
        self.authorize(data, reconciling=True)
        data.pop("handover")
        recipient = self.admins.get(data.pop("recipient"))
        latest = self.entries.last()
        totals = balances(self.entries)
        if (
            not recipient
            or data["last_entry"] != (latest.pk if latest else 0)
            or any(data[k] != totals[k] for k in FUNDS)
        ):
            raise ValidationError("Check recipient, latest entry and counted balances.")
        record = TreasuryHandover.objects.create(
            community=self.group, actor=request.user, recipient=recipient, **data
        )
        return Response(CustodyRecord(record).data, headers=PRIVATE)
