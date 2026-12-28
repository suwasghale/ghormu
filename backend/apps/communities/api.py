import re
from decimal import Decimal

from django.db import IntegrityError, transaction
from django.db.models import F, Q, Sum
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.functional import cached_property
from drf_spectacular.utils import extend_schema_field
from rest_framework import generics, serializers
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.response import Response

from .calendar_bs import nepali_date
from .models import (
    Ceremony,
    CeremonyHousehold,
    CeremonyInvitation,
    CeremonyRecord,
    Community,
    Contribution,
    Family,
    FamilyProposal,
    HouseholdChange,
    WelfareRequest,
)
from .readiness import CeremonyReadiness, readiness_by_event


class CommunitySerializer(serializers.ModelSerializer):
    role = serializers.SerializerMethodField()

    def get_role(self, obj) -> str:
        return assignment_for(obj, self.context["request"].user)[0] or ""

    class Meta:
        model = Community
        fields = ("slug", "name", "nepali_name", "code_prefix", "role")


class AssignedCommunities(generics.ListAPIView):
    queryset = Community.objects.none()
    serializer_class = CommunitySerializer
    pagination_class = None

    def get_queryset(self):
        user = self.request.user
        query = Q(administrators=user)
        if user.is_verified:
            query |= Q(assignments__member=user, assignments__revoked_at=None)
        return Community.objects.filter(query).distinct().order_by("name")


class FamilySerializer(serializers.ModelSerializer):
    aliases = serializers.ListField(child=serializers.CharField(), read_only=True)
    members = serializers.SerializerMethodField()

    def get_members(self, obj) -> list[str]:
        return [
            name
            for p in obj.people.all()
            for name in (p.name, p.alternate_name)
            if name
        ]

    branch_name = serializers.CharField(
        source="ancestry.name", read_only=True, default=""
    )
    clan = serializers.CharField(source="ancestry.clan", read_only=True, default="")

    class Meta:
        model = Family
        fields = (
            "id",
            "code",
            "representative",
            "alternate_name",
            "parent",
            "legacy_code",
            "aliases",
            "members",
            "branch_name",
            "clan",
        )
        validators = []

    def validate(self, attrs):
        community = self.context["view"].community
        parent = attrs.get("parent")
        code = attrs["code"].strip().upper()
        if parent:
            if parent.ancestry_id:
                raise ValidationError("Split a numbered household in the family tree.")
            pattern = re.escape(parent.code) + r"-[1-9][0-9]*"
        else:
            pattern = (
                re.escape(community.code_prefix.upper())
                + r"(?:00[1-9]|0[1-9][0-9]|100)"
            )
        if not re.fullmatch(pattern, code):
            raise ValidationError({"code": "Invalid family code."})
        if Family.all_objects.filter(community=community, legacy_code=code).exists():
            raise ValidationError("This code is reserved by an existing household.")
        attrs["code"] = code
        return attrs

    def get_fields(self):
        fields = super().get_fields()
        fields["parent"].queryset = Family.objects.filter(
            community=self.context["view"].community
        )
        return fields


class VerifierOption(serializers.Serializer):
    grant = serializers.UUIDField(required=False)
    principal = serializers.CharField(required=False)
    id = serializers.IntegerField()
    priority = serializers.IntegerField()
    name = serializers.CharField()
    code = serializers.CharField()


def with_verifiers(query):
    return query.select_related("host__handover_plan", "sagunnotice").prefetch_related(
        "host__handover_plan__members__person",
        "host__handover_plan__members__household",
        "grants__delegate",
        "grants__household",
    )


def eligible_members(ceremony):
    plan = ceremony.host.handover_plan
    if not plan or plan.community_id != ceremony.host.community_id:
        return []
    return [
        m
        for m in plan.members.all()
        if not m.person.deceased_on
        and m.person.family_id == m.household_id
        and m.household_id != ceremony.host_id
        and m.household.community_id == plan.community_id
    ]


def active_grants(ceremony):
    return [
        g
        for g in ceremony.grants.all()
        if g.revoked_at is None
        and not g.delegate.deceased_on
        and g.delegate.family_id == g.household_id
        and g.household_id != ceremony.host_id
        and g.household.community_id == ceremony.host.community_id
    ]


class CeremonySerializer(serializers.ModelSerializer):
    readiness = serializers.SerializerMethodField()

    @cached_property
    def event_snapshot(self):
        view = self.context.get("view")
        if (
            not isinstance(view, (Ceremonies, CommunityHistory))
            or view.role == "secretary"
        ):
            return None
        return readiness_by_event(
            view.community,
            view.assigned_event,
            include_search=view.role in ("owner", "treasurer", "collector"),
        )

    @extend_schema_field(CeremonyReadiness(allow_null=True))
    def get_readiness(self, obj):
        return self.event_snapshot(obj.pk) if self.event_snapshot else None

    read_only_register = serializers.SerializerMethodField()
    collection_only = serializers.SerializerMethodField()

    def get_read_only_register(self, obj) -> bool:
        return getattr(self.context.get("view"), "role", None) in (
            "auditor",
            "verifier",
            "secretary",
        )

    def get_collection_only(self, obj) -> bool:
        return getattr(self.context.get("view"), "role", None) == "collector"

    day = serializers.SerializerMethodField()

    def get_day(self, obj) -> str:
        return nepali_date(obj.date)

    verifiers = serializers.SerializerMethodField()
    requires_verifier = serializers.SerializerMethodField()

    def get_requires_verifier(self, obj) -> bool:
        return (
            obj.host.handover_plan_id is not None or hasattr(obj, "sagunnotice")
        ) and obj.gift_cost is None

    @extend_schema_field(VerifierOption(many=True))
    def get_verifiers(self, obj):
        if not self.get_requires_verifier(obj):
            return []
        options = []
        grants = {g.member_id: g for g in active_grants(obj)}
        for m in eligible_members(obj):
            options.append(
                {
                    "id": m.pk,
                    "priority": m.priority,
                    "name": m.person.name,
                    "code": m.household.code,
                }
            )
            if grant := grants.get(m.pk):
                options.append(
                    {
                        "id": m.pk,
                        "priority": m.priority,
                        "name": grant.delegate.name,
                        "code": grant.household.code,
                        "grant": grant.pk,
                        "principal": m.person.name,
                    }
                )
        return options

    class Meta:
        model = Ceremony
        fields = (
            "id",
            "host",
            "kind",
            "date",
            "recipient",
            "day",
            "finalized_at",
            "acknowledged_at",
            "received_by_name",
            "gift_cost",
            "readiness",
            "collection_only",
            "read_only_register",
            "requires_verifier",
            "verifiers",
            "verifier_label",
        )
        read_only_fields = ("gift_cost",)

    def get_fields(self):
        fields = super().get_fields()
        fields["host"].queryset = Family.objects.filter(
            community=self.context["view"].community
        )
        return fields


class DonatedItem(serializers.Serializer):
    name = serializers.CharField(max_length=80)
    quantity = serializers.DecimalField(
        max_digits=12, decimal_places=3, min_value=Decimal("0.001")
    )
    unit = serializers.CharField(max_length=24)

    def validate_quantity(self, value):
        return format(value, ".3f")


class ContributionSerializer(serializers.ModelSerializer):
    items = DonatedItem(many=True, required=False, max_length=30)
    amount = serializers.DecimalField(
        max_digits=12, decimal_places=2, min_value=0, default=Decimal("0.00")
    )
    submission_id = serializers.UUIDField(required=False, write_only=True)
    recorder_token = serializers.UUIDField(required=False, write_only=True)
    offline_owner = serializers.UUIDField(required=False, write_only=True)

    def validate(self, attrs):
        if not attrs["amount"] and not attrs.get("items"):
            raise ValidationError("Enter a cash amount or at least one item.")
        owner = attrs.pop("offline_owner", None)
        if ("submission_id" in attrs or owner is not None) and (
            owner != self.context["request"].user.pk or "submission_id" not in attrs
        ):
            raise serializers.ValidationError(
                "Sign in with the account that prepared this recorder."
            )
        return attrs

    class Meta:
        model = Contribution
        fields = (
            "id",
            "family",
            "contributor",
            "amount",
            "items",
            "revision",
            "submission_id",
            "offline_owner",
            "recorder_token",
        )
        validators = []

    def get_fields(self):
        fields = super().get_fields()
        fields["family"].queryset = Family.objects.filter(
            community=self.context["view"].community
        )
        return fields


def assignment_for(community, user):
    if community.administrators.filter(pk=user.pk).exists():
        return "owner", None
    if user.is_verified:
        row = (
            community.assignments.filter(member=user, revoked_at=None)
            .filter(Q(ceremony=None) | Q(ceremony__host__community=community))
            .values_list("role", "ceremony_id")
            .first()
        )
        if row:
            return row
    return None, None


class AssignedCommunityMixin:
    pagination_class = None
    # New endpoints are owner-only until they explicitly opt in.
    roles = ()
    read_roles = ()

    def authorized(self, community):
        role, event = assignment_for(community, self.request.user)
        allowed = self.roles
        if self.request.method in ("GET", "HEAD", "OPTIONS"):
            allowed += self.read_roles
        if role != "owner" and role not in allowed:
            return False
        if event is not None and self.kwargs.get("event", event) != event:
            return False
        self.role = role
        self.assigned_event = event
        return True

    @cached_property
    def community(self):
        if getattr(self, "swagger_fake_view", False):
            return None
        group = get_object_or_404(Community, slug=self.kwargs["slug"])
        if not self.authorized(group):
            raise NotFound()
        return group

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        _ = self.community


class CommunityRegister(AssignedCommunityMixin, generics.ListCreateAPIView):
    def save_unique(self, serializer, **fields):
        try:
            with transaction.atomic():
                serializer.save(**fields)
        except IntegrityError as error:
            raise ValidationError("This entry already exists.") from error


class RosterFamily(serializers.ModelSerializer):
    def to_representation(self, instance):
        result = super().to_representation(instance)
        if instance.alternate_name:
            result["alternate_name"] = instance.alternate_name
        if instance.aliases:
            result["aliases"] = instance.aliases
        return result

    class Meta:
        model = Family
        fields = ("id", "code", "representative")


class Families(CommunityRegister):
    serializer_class = FamilySerializer
    roles = ("secretary",)
    read_roles = ("treasurer", "collector", "verifier", "auditor")

    def get_serializer_class(self):
        if getattr(self, "role", None) in ("collector", "verifier"):
            return RosterFamily
        return FamilySerializer

    @transaction.atomic
    def create(self, request, *args, **kwargs):
        # Keep legacy code checks serialized with renumbering and household splits.
        group = Community.objects.select_for_update().get(pk=self.community.pk)
        if not self.authorized(group):
            raise NotFound()
        return super().create(request, *args, **kwargs)

    def get_queryset(self):
        families = Family.objects.filter(community=self.community)
        if self.get_serializer_class() is RosterFamily:
            return families.only(
                "id", "code", "representative", "aliases", "alternate_name"
            )
        return families.select_related("ancestry").prefetch_related("people")

    def perform_create(self, serializer):
        self.save_unique(serializer, community=self.community)


class Ceremonies(AssignedCommunityMixin, generics.ListAPIView):
    serializer_class = CeremonySerializer
    read_roles = ("secretary", "treasurer", "collector", "verifier", "auditor")

    def get_queryset(self):
        events = Ceremony.objects.filter(host__community=self.community)
        if getattr(self, "assigned_event", None):
            events = events.filter(pk=self.assigned_event)
        return with_verifiers(events)


class Contributions(CommunityRegister):
    roles = ("collector", "treasurer")
    read_roles = ("auditor", "verifier")
    serializer_class = ContributionSerializer

    @cached_property
    def ceremony(self):
        return get_object_or_404(
            Ceremony, pk=self.kwargs["event"], host__community=self.community
        )

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            return Contribution.objects.none()
        return Contribution.objects.filter(
            ceremony=self.ceremony, family__community=self.community
        )

    @transaction.atomic
    def perform_create(self, serializer):
        group = Community.objects.select_for_update().get(pk=self.community.pk)
        if not self.authorized(group):
            raise NotFound()
        ceremony = get_object_or_404(
            Ceremony.objects.select_for_update(),
            pk=self.kwargs["event"],
            host__community=self.community,
        )
        data = serializer.validated_data
        if not Family.objects.filter(pk=data["family"].pk, community=group).exists():
            raise ValidationError("Refresh the family register before recording.")
        token = data.pop("recorder_token", None)
        if (
            token
            and not ceremony.recorders.filter(
                token=token, account=self.request.user, finished_at=None
            ).exists()
        ):
            raise NotFound()
        if submission_id := data.get("submission_id"):
            receipt = Contribution.objects.filter(
                ceremony=ceremony, submission_id=submission_id
            ).first()
            if receipt:
                # A lost acknowledgement can be retried after another admin
                # corrected the entry. Compare the original submission only.
                original = receipt.corrections.first() if receipt.revision else None
                amount = original.previous_amount if original else receipt.amount
                name = (
                    original.previous_contributor if original else receipt.contributor
                )
                if (
                    receipt.recorded_by_id == self.request.user.pk
                    and receipt.family_id == data["family"].pk
                    and amount == data["amount"]
                    and name == data["contributor"]
                    and (original.previous_items if original else receipt.items)
                    == data.get("items", [])
                ):
                    serializer.instance = receipt
                    return
                raise ValidationError(
                    "This submission ID already belongs to another entry."
                )
        if ceremony.gift_cost is not None:
            raise ValidationError("The handover is complete.")
        if ceremony.host_id == data["family"].pk and hasattr(ceremony, "sagunnotice"):
            raise ValidationError("A host cannot contribute to its own ceremony.")
        self.save_unique(serializer, ceremony=ceremony, recorded_by=self.request.user)


class HandoverSerializer(serializers.Serializer):
    grant = serializers.UUIDField(required=False)
    verifier = serializers.IntegerField(min_value=1, required=False)
    present = serializers.BooleanField(required=False)

    expected_item_entries = serializers.IntegerField(min_value=0, default=0)
    expected_revisions = serializers.IntegerField(min_value=0, default=0)
    expected_total = serializers.DecimalField(
        max_digits=18, decimal_places=2, min_value=0
    )
    gift_cost = serializers.DecimalField(max_digits=14, decimal_places=2, min_value=0)


class Handover(AssignedCommunityMixin, generics.GenericAPIView):
    roles = ("verifier",)
    serializer_class = HandoverSerializer

    @transaction.atomic
    def post(self, request, slug, event):
        community = get_object_or_404(
            Community.objects.select_for_update(),
            slug=slug,
        )
        if not self.authorized(community):
            raise NotFound()
        ceremony = get_object_or_404(
            Ceremony.objects.select_for_update(), pk=event, host__community=community
        )
        form = self.get_serializer(data=request.data)
        form.is_valid(raise_exception=True)
        if ceremony.recorders.filter(finished_at=None).exists():
            raise ValidationError(
                "Finish or reconcile all registered devices before handover."
            )
        if FamilyProposal.objects.filter(
            contribution__ceremony=ceremony, decision="pending"
        ).exists():
            raise ValidationError("Review pending family requests before handover.")
        cost = form.validated_data["gift_cost"]
        summary = Contribution.objects.filter(ceremony=ceremony).aggregate(
            total=Sum("amount"), revisions=Sum("revision")
        )
        total = summary["total"] or 0
        if (
            Contribution.objects.filter(ceremony=ceremony).exclude(items=[]).count()
            != form.validated_data["expected_item_entries"]
        ):
            raise ValidationError(
                "Items have changed. Refresh and review the register."
            )
        if (summary["revisions"] or 0) != form.validated_data["expected_revisions"]:
            raise ValidationError(
                "Corrections have changed. Reload and review the register."
            )
        if ceremony.gift_cost is not None and cost != ceremony.gift_cost:
            raise ValidationError("The handover is complete.")
        if cost > total:
            raise ValidationError("Gift cost exceeds the collection.")
        if total != form.validated_data["expected_total"]:
            raise ValidationError(
                "The collection has changed. Reload and review the total."
            )
        verifier = form.validated_data.get("verifier")
        grant_id = form.validated_data.get("grant")
        if grant_id and not verifier:
            raise ValidationError("Select the authorizing verifier.")
        if ceremony.gift_cost is not None and (
            verifier != ceremony.verified_by_id
            or grant_id != ceremony.verification_grant_id
        ):
            raise ValidationError("The completed verifier cannot be changed.")
        if ceremony.gift_cost is None:
            if (
                ceremony.host.handover_plan_id
                or verifier is not None
                or hasattr(ceremony, "sagunnotice")
            ):
                member = next(
                    (m for m in eligible_members(ceremony) if m.pk == verifier), None
                )
                if not member or not form.validated_data.get("present"):
                    raise ValidationError(
                        "Confirm a present verifier from the current list."
                    )
                ceremony.verified_by = member
                ceremony.verifier_label = (
                    f"{member.person.name} · {member.household.code} "
                    f"(#{member.priority})"
                )
                if grant_id:
                    grant = next(
                        (
                            g
                            for g in active_grants(ceremony)
                            if g.pk == grant_id and g.member_id == member.pk
                        ),
                        None,
                    )
                    if not grant:
                        raise ValidationError(
                            "Delegation changed. Refresh this ceremony."
                        )
                    ceremony.verification_grant = grant
                    ceremony.verifier_label = (
                        f"{grant.delegate.name} · {grant.household.code} "
                        f"→ {ceremony.verifier_label}"
                    )
            from .settlements import balances

            if any(not group["balanced"] for group in balances(ceremony).values()):
                raise ValidationError("Balance every collector's cash before handover.")
            ceremony.gift_cost = cost
            ceremony.finalized_by = request.user
            ceremony.finalized_at = timezone.now()
            ceremony.save(
                update_fields=[
                    "gift_cost",
                    "finalized_by",
                    "finalized_at",
                    "verified_by",
                    "verification_grant",
                    "verifier_label",
                ]
            )
        return Response(form.data)


class HistoryEntrySerializer(serializers.ModelSerializer):
    items = DonatedItem(many=True, read_only=True)

    class Meta:
        model = Contribution
        fields = (
            "id",
            "revision",
            "ceremony",
            "family",
            "contributor",
            "amount",
            "items",
        )


class AssistanceMovement(serializers.Serializer):
    family = serializers.IntegerField()
    date = serializers.DateField()
    amount = serializers.DecimalField(max_digits=12, decimal_places=2)
    reversed = serializers.BooleanField()


class InvitationProgress(serializers.Serializer):
    ceremony = serializers.IntegerField()
    family = serializers.IntegerField()
    followup = serializers.CharField(allow_blank=True)


def assistance_movements(community, families):
    # Only posted payments and reversals. Never copy applications or decision notes.
    cases = WelfareRequest.objects.filter(
        family__in=families,
        payment__community=community,
        payment__kind="expense",
        payment__fund="emergency",
    ).select_related("payment__reversal")
    for case in cases:
        payment = case.payment
        yield {
            "family": case.family_id,
            "date": payment.date,
            "amount": payment.amount,
            "reversed": False,
        }
        reversal = getattr(payment, "reversal", None)
        if reversal and reversal.community_id == community.pk:
            yield {
                "family": case.family_id,
                "date": reversal.date,
                "amount": reversal.amount,
                "reversed": True,
            }


def open_invitations(community, families, ceremonies):
    notices = CeremonyInvitation.objects.filter(
        notice__host__community=community,
        notice__ceremony__in=ceremonies,
        notice__ceremony__gift_cost__isnull=True,
        family__in=families,
    ).exclude(family_id=F("notice__ceremony__host_id"))
    actions = dict(
        CeremonyRecord.objects.filter(
            invitation__in=notices,
            notice_id=F("invitation__notice_id"),
            section="followup",
        ).values_list("invitation_id", "answer")
    )
    for pk, event, family in notices.values_list(
        "pk", "notice__ceremony_id", "family_id"
    ):
        yield {"ceremony": event, "family": family, "followup": actions.get(pk, "")}


class ParticipationHistory(serializers.Serializer):
    ceremony = serializers.IntegerField()
    family = serializers.IntegerField()
    status = serializers.CharField()
    representative = serializers.CharField(required=False)
    role = serializers.CharField(required=False)
    visit = serializers.CharField(required=False)


class RepresentativeHistory(serializers.Serializer):
    family = serializers.IntegerField()
    branch = serializers.IntegerField(allow_null=True)
    previous = serializers.CharField()
    representative = serializers.CharField()
    branch_head = serializers.CharField()
    effective_on = serializers.DateField(allow_null=True)
    recorded_at = serializers.DateTimeField()


def participation_history(families, ceremonies, owner):
    result = {}
    for row in CeremonyHousehold.objects.filter(
        family__in=families, ceremony__in=ceremonies
    ):
        item = {
            "family": row.family_id,
            "ceremony": row.ceremony_id,
            "status": row.status,
        }
        if owner:
            item.update(representative=row.representative, role=row.role)
        result[row.ceremony_id, row.family_id] = item
    if owner:
        visits = CeremonyRecord.objects.filter(
            section="visit",
            notice_id=F("invitation__notice_id"),
            notice__host_id=F("notice__ceremony__host_id"),
            notice__ceremony__in=ceremonies,
            invitation__family__in=families,
        ).exclude(invitation__family_id=F("notice__host_id"))
        for event, family, answer in visits.values_list(
            "notice__ceremony_id", "invitation__family_id", "answer"
        ):
            result.setdefault(
                (event, family),
                {"family": family, "ceremony": event, "status": "invited"},
            )["visit"] = answer
    return list(result.values())


class HistorySerializer(serializers.Serializer):
    participation = ParticipationHistory(many=True)
    representatives = RepresentativeHistory(many=True)
    read_only_register = serializers.BooleanField()
    owner = serializers.UUIDField()
    community = serializers.CharField()
    as_of = serializers.DateTimeField()
    families = FamilySerializer(many=True)
    ceremonies = CeremonySerializer(many=True)
    contributions = HistoryEntrySerializer(many=True)
    assistance = AssistanceMovement(many=True)
    invitations = InvitationProgress(many=True)


class CommunityHistory(AssignedCommunityMixin, generics.GenericAPIView):
    """Private snapshot for one assigned community's offline register."""

    read_roles = ("treasurer", "auditor")
    serializer_class = HistorySerializer

    def get(self, request, slug):
        community = self.community
        # Materialize in this order. A concurrent new family or ceremony cannot
        # introduce orphan entries into a snapshot already being assembled.
        families = list(
            Family.objects.filter(community=community)
            .select_related("ancestry")
            .prefetch_related("people")
        )
        ceremonies = list(with_verifiers(Ceremony.objects.filter(host__in=families)))
        contributions = Contribution.objects.filter(
            ceremony__in=ceremonies, family__in=families
        )
        data = self.get_serializer(
            {
                "owner": request.user.pk,
                "community": community.slug,
                "as_of": timezone.now(),
                "families": families,
                "ceremonies": ceremonies,
                "contributions": contributions,
                "read_only_register": self.role == "auditor",
                "assistance": assistance_movements(community, families),
                "participation": participation_history(
                    families, ceremonies, self.role == "owner"
                ),
                "representatives": HouseholdChange.objects.filter(family__in=families)
                .filter(Q(branch=None) | Q(branch__in=families))
                .order_by("-recorded_at")
                .values(
                    "family",
                    "branch",
                    "previous",
                    "representative",
                    "branch_head",
                    "effective_on",
                    "recorded_at",
                )
                if self.role == "owner"
                else [],
                "invitations": open_invitations(community, families, ceremonies),
            }
        ).data
        return Response(data, headers={"Cache-Control": "private, no-store"})
