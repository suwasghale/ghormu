from uuid import uuid4
from zoneinfo import ZoneInfo

from django.db import IntegrityError, transaction
from django.db.models import F, Prefetch
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import extend_schema, extend_schema_field
from rest_framework import generics, serializers
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response

from .api import (
    AssignedCommunityMixin,
    CeremonySerializer,
    FamilySerializer,
    eligible_members,
    with_verifiers,
)
from .branches import BranchRecord, allocate
from .contacts import ContactRecord, ResidenceRecord
from .dashboard import DashboardSnapshot, overview
from .models import (
    AncestralBranch,
    Ceremony,
    Community,
    Contribution,
    Family,
    FamilyPerson,
    HandoverMember,
    HandoverPlan,
    HouseholdChange,
    HouseholdContact,
    KinshipRole,
    ResidenceChange,
    SagunNotice,
    VerificationGrant,
)
from .sagun import SagunRecord

PRIVATE = {"Cache-Control": "private, no-store"}


class PersonRecord(serializers.ModelSerializer):
    class Meta:
        model = FamilyPerson
        fields = (
            "id",
            "family",
            "name",
            "alternate_name",
            "birth_year",
            "role",
            "lineage_parent",
            "married",
            "separated",
            "participation",
            "exemption_reason",
            "profile_change",
            "deceased_on",
            "continued_role",
            "parents",
            "partners",
            "revision",
        )


class TreeHousehold(FamilySerializer):
    verifier_order = serializers.SerializerMethodField()

    @extend_schema_field(serializers.ListField(child=serializers.UUIDField()))
    def get_verifier_order(self, obj):
        if not obj.handover_plan_id:
            return []
        return [
            str(m.person_id)
            for m in obj.handover_plan.members.all()
            if not m.person.deceased_on
            and m.household_id == m.person.family_id
            and m.household_id != obj.pk
        ]

    class Meta(FamilySerializer.Meta):
        fields = (
            *FamilySerializer.Meta.fields,
            "representative_person",
            "revision",
            "registration_id",
            "handover_plan",
            "verifier_order",
            "ancestry",
        )
        read_only_fields = ("ancestry",)


class HouseholdChangeRecord(serializers.ModelSerializer):
    after_death = serializers.BooleanField(source="payload.after_death", default=False)
    activate_branch = serializers.BooleanField(
        source="payload.activate_branch", default=False
    )

    class Meta:
        model = HouseholdChange
        fields = (
            "submission_id",
            "family",
            "branch",
            "previous",
            "representative",
            "branch_head",
            "effective_on",
            "after_death",
            "activate_branch",
            "moved",
            "reason",
            "recorded_by",
            "recorded_at",
        )


class GrantRecord(serializers.ModelSerializer):
    class Meta:
        model = VerificationGrant
        fields = (
            "id",
            "ceremony",
            "member",
            "delegate",
            "household",
            "recorded_at",
            "reason",
            "revoked_at",
            "revocation_id",
            "revocation_reason",
        )


class TreeSnapshot(serializers.Serializer):
    contribution_events = serializers.DictField(
        child=serializers.ListField(child=serializers.IntegerField()), allow_null=True
    )
    manage_handover = serializers.BooleanField()
    dashboard = DashboardSnapshot()
    sagun = SagunRecord(many=True)
    contacts = ContactRecord(many=True)
    residences = ResidenceRecord(many=True)
    open_events = CeremonySerializer(many=True)
    delegations = GrantRecord(many=True)
    owner = serializers.UUIDField()
    community = serializers.CharField()
    branches = BranchRecord(many=True)
    families = TreeHousehold(many=True)
    changes = HouseholdChangeRecord(many=True)
    people = PersonRecord(many=True)
    as_of = serializers.DateTimeField()


class PersonChange(serializers.Serializer):
    owner = serializers.UUIDField()
    id = serializers.UUIDField()
    family = serializers.IntegerField(min_value=1)
    alternate_name = serializers.CharField(
        max_length=120, required=False, allow_blank=True
    )
    name = serializers.CharField(max_length=120)
    birth_year = serializers.IntegerField(allow_null=True, min_value=1)
    revision = serializers.IntegerField(min_value=0)
    parents = serializers.ListField(child=serializers.UUIDField())
    partners = serializers.ListField(child=serializers.UUIDField())

    def validate_birth_year(self, value):
        if (
            value
            and value > timezone.localdate(timezone=ZoneInfo("Asia/Kathmandu")).year
        ):
            raise ValidationError("Birth year cannot be in the future.")
        return value

    def validate(self, attrs):
        links = attrs["parents"] + attrs["partners"]
        if attrs["id"] in links or len(set(links)) != len(links):
            raise ValidationError("Check for self-links and repeated relatives.")
        return attrs


def check_lineage(people, person_id, parents, partners, year):
    # Check the proposed graph, including any existing descendants of this person.
    graph = {p.pk: {a.pk for a in p.parents.all()} for p in people.values()}
    graph[person_id] = parents
    children = {pk: set() for pk in graph}
    for child, ancestors in graph.items():
        for parent in ancestors:
            children[parent].add(child)

    def reachable(edges):
        seen = set()
        stack = list(edges[person_id])
        while stack:
            node = stack.pop()
            if node == person_id:
                raise ValidationError("A person cannot be their own ancestor.")
            if node not in seen:
                seen.add(node)
                stack.extend(edges[node])
        return seen

    ancestors = reachable(graph)
    descendants = reachable(children)
    if partners & (ancestors | descendants):
        raise ValidationError("A direct ancestor or descendant cannot be a partner.")
    for pk in descendants:
        if any(other.pk in ancestors for other in people[pk].partners.all()):
            raise ValidationError("This would make partners direct relatives.")
    if year and (
        any((people[pk].birth_year or 0) >= year for pk in ancestors)
        or any(
            people[pk].birth_year and people[pk].birth_year <= year
            for pk in descendants
        )
    ):
        raise ValidationError("Check birth years across generations.")


class FamilyTree(AssignedCommunityMixin, generics.GenericAPIView):
    roles = ("secretary",)
    serializer_class = PersonChange
    queryset = FamilyPerson.objects.none()

    def people(self):
        members = FamilyPerson.objects.filter(family__community=self.community)
        return members.prefetch_related(
            Prefetch("parents", queryset=members),
            Prefetch("partners", queryset=members),
        )

    @extend_schema(responses=TreeSnapshot)
    def get(self, request, slug):
        # Only the owner can compare contribution histories. Keep amounts,
        # contributors and correction notes out of the offline tree.
        contribution_events = None
        if self.role == "owner":
            contribution_events = {}
            entries = (
                Contribution.objects.filter(
                    family__community=self.community,
                    ceremony__host__community=self.community,
                )
                .values_list("family_id", "ceremony_id")
                .order_by("family_id", "ceremony_id")
            )
            for family, event in entries:
                contribution_events.setdefault(str(family), []).append(event)
        snapshot = {
            "contribution_events": contribution_events,
            "manage_handover": self.role == "owner",
            "dashboard": overview(self.community),
            "owner": request.user.pk,
            "community": slug,
            "as_of": timezone.now(),
            "sagun": SagunNotice.objects.filter(host__community=self.community)
            .select_related("ceremony")
            .prefetch_related("invitations", "records", "ceremony__contribution_set")
            .order_by("-updated_at"),
            "contacts": HouseholdContact.objects.filter(
                family__community=self.community, family__merged_into=None
            ).order_by("family_id"),
            "residences": ResidenceChange.objects.filter(
                family__community=self.community, family__merged_into=None
            ).order_by("-pk"),
            "open_events": with_verifiers(
                Ceremony.objects.filter(
                    host__community=self.community,
                    gift_cost__isnull=True,
                    host__handover_plan__isnull=False,
                )
            ),
            "delegations": VerificationGrant.objects.filter(
                ceremony__host__community=self.community
            ).order_by("-recorded_at"),
            "branches": AncestralBranch.objects.filter(community=self.community),
            "families": Family.objects.filter(community=self.community)
            .select_related("ancestry", "handover_plan")
            .prefetch_related("people", "handover_plan__members__person"),
            "people": self.people(),
            "changes": HouseholdChange.objects.filter(
                family__community=self.community, family__merged_into=None
            ).order_by("-pk"),
        }
        return Response(
            TreeSnapshot(snapshot, context=self.get_serializer_context()).data,
            headers=PRIVATE,
        )

    @extend_schema(responses=PersonRecord)
    @transaction.atomic
    def post(self, request, slug):
        form = self.get_serializer(data=request.data)
        form.is_valid(raise_exception=True)
        data = form.validated_data
        if data["owner"] != request.user.pk:
            raise PermissionDenied("Use the original recorder account.")
        # Serialize partner changes and cycle checks across this community.
        community = Community.objects.select_for_update().get(pk=self.community.pk)
        if not self.authorized(community):
            raise PermissionDenied()
        family = get_object_or_404(Family, community=community, pk=data["family"])
        people = {p.pk: p for p in self.people()}
        pk = data["id"]
        parents = set(data["parents"])
        partners = set(data["partners"])
        if not (parents | partners) <= people.keys():
            raise ValidationError("Unknown relative.")
        person = people.get(pk)
        alternate = data.get(
            "alternate_name",
            person.alternate_name if person and person.name == data["name"] else "",
        )
        previous = set()
        if person:
            if person.lineage_parent_id and person.lineage_parent_id not in parents:
                raise ValidationError("Update the contribution relationship first.")
            if person.family_id != family.pk and (
                person.deceased_on
                or person.continued_role
                or person.role != "unset"
                or person.lineage_children.exists()
            ):
                raise ValidationError(
                    "Use household separation or clear the relationship first."
                )
            previous = {p.pk for p in person.partners.all()}
            if (
                person.family_id == family.pk
                and person.alternate_name == alternate
                and person.name == data["name"]
                and person.birth_year == data["birth_year"]
                and {p.pk for p in person.parents.all()} == parents
                and previous == partners
            ):
                return Response(PersonRecord(person).data, headers=PRIVATE)
            if data["revision"] != person.revision:
                raise ValidationError("Record changed. Refresh the tree.")
            if Family.objects.filter(representative_person=person).exists():
                if person.family_id != family.pk:
                    raise ValidationError(
                        "Appoint a new representative before moving this person."
                    )
                if person.name != data["name"] or person.alternate_name != alternate:
                    family.alternate_name = alternate
                    family.representative = data["name"]
                    family.revision += 1
                    family.save(
                        update_fields=["representative", "alternate_name", "revision"]
                    )
            person.revision += 1
        else:
            if data["revision"] != 0 or FamilyPerson.objects.filter(pk=pk).exists():
                raise ValidationError("Unknown person.")
            person = FamilyPerson(pk=pk)
        check_lineage(people, pk, parents, partners, data["birth_year"])
        person.alternate_name = alternate
        person.name = data["name"]
        person.family = family
        person.birth_year = data["birth_year"]
        person.edited_by = request.user
        person.save(force_insert=person._state.adding)
        person.parents.set(parents)
        person.partners.set(partners)
        FamilyPerson.objects.filter(pk__in=previous ^ partners).update(
            revision=F("revision") + 1,
            edited_by=request.user,
            updated_at=timezone.now(),
        )
        return Response(PersonRecord(person).data, headers=PRIVATE)


class HouseholdAction(serializers.Serializer):
    effective_on = serializers.DateField(required=False)
    after_death = serializers.BooleanField(required=False)
    activate_branch = serializers.BooleanField(required=False)

    transfer_hosts = serializers.DictField(
        child=serializers.UUIDField(), required=False, allow_empty=False
    )
    owner = serializers.UUIDField()
    submission_id = serializers.UUIDField()
    family = serializers.IntegerField(min_value=1)
    revision = serializers.IntegerField(min_value=0)
    roster = serializers.DictField(child=serializers.IntegerField(min_value=1))
    representative = serializers.UUIDField()
    moving = serializers.ListField(child=serializers.UUIDField())
    branch_head = serializers.UUIDField(allow_null=True)
    reason = serializers.CharField(max_length=300)


def succeed(previous, successor, effective, user):
    if not previous or previous.deceased_on or previous.participation != "independent":
        raise ValidationError("Link the current contributing representative first.")
    if successor.participation in ("exempt", "optional"):
        raise ValidationError("Review the successor's participation first.")
    partner = previous.partners.filter(pk=successor.pk).exists()
    son = (
        successor.lineage_parent_id == previous.pk
        and successor.parents.filter(pk=previous.pk).exists()
    )
    role = previous.continued_role or previous.role
    if role == "cheli":
        if previous.role == "unset":
            son = (
                successor.parents.filter(pk=previous.pk).exists()
                and successor.parents.filter(
                    pk=successor.lineage_parent_id,
                    role="cheli",
                    family=previous.family,
                    deceased_on__isnull=False,
                ).exists()
            )
        eligible = (son and successor.role == "bhanja") or (
            partner and previous.role == "cheli" and successor.role == "unset"
        )
    elif role in ("bhanja", "bhanji"):
        eligible = son and successor.role == "son"
    else:
        eligible = role == "main" and successor.role == "main"
    if not eligible:
        raise ValidationError("Choose an eligible linked successor in this household.")
    if any(
        p.birth_year and p.birth_year > effective.year for p in (previous, successor)
    ):
        raise ValidationError("Check the effective date against birth years.")
    previous.deceased_on = effective
    previous.participation = "exempt"
    previous.exemption_reason = "Deceased"
    successor.participation = "independent"
    successor.continued_role = role if successor.role == "unset" else successor.role
    for person in (previous, successor):
        person.revision += 1
        person.profile_change = None
        person.edited_by = user
        person.save()


def next_branch_code(family):
    codes = Family.all_objects.filter(parent=family).values_list("code", flat=True)
    numbers = [code.rsplit("-", 1)[-1] for code in codes]
    number = max((int(n) for n in numbers if n.isdecimal()), default=0) + 1
    code = f"{family.code}-{number}"
    if len(code) > 32:
        raise ValidationError("Branch code is too long.")
    while Family.all_objects.filter(
        community=family.community, legacy_code=code
    ).exists():
        number += 1
        code = f"{family.code}-{number}"
        if len(code) > 32:
            raise ValidationError("Branch code is too long.")
    return code


class HouseholdChanges(AssignedCommunityMixin, generics.GenericAPIView):
    roles = ("secretary",)
    serializer_class = HouseholdAction
    queryset = HouseholdChange.objects.none()

    @extend_schema(responses=HouseholdChangeRecord)
    @transaction.atomic
    def post(self, request, slug):
        form = self.get_serializer(data=request.data)
        form.is_valid(raise_exception=True)
        data = form.validated_data
        community = Community.objects.select_for_update().get(pk=self.community.pk)
        if data["owner"] != request.user.pk or not self.authorized(community):
            raise PermissionDenied()
        previous = HouseholdChange.objects.filter(
            submission_id=data["submission_id"]
        ).first()
        if previous:
            if (
                previous.recorded_by_id != request.user.pk
                or previous.family.community_id != community.pk
                or previous.payload != form.data
            ):
                raise ValidationError("Submission ID already used.")
            return Response(HouseholdChangeRecord(previous).data, headers=PRIVATE)

        family = get_object_or_404(
            Family.objects.select_for_update(), community=community, pk=data["family"]
        )
        people = {p.pk: p for p in family.people.all()}
        if family.revision != data["revision"] or data["roster"] != {
            str(p.pk): p.revision for p in people.values()
        }:
            raise ValidationError("Household changed. Review the current register.")
        moving = set(data["moving"])
        head = data["representative"]
        branch_head = data["branch_head"]
        if (
            head not in people
            or head in moving
            or len(moving) != len(data["moving"])
            or not moving <= people.keys()
        ):
            raise ValidationError("Check household members.")
        if moving:
            if branch_head not in moving:
                raise ValidationError("Select a representative from the new household.")
        elif branch_head is not None or family.representative_person_id == head:
            raise ValidationError("Select a new representative.")

        today = timezone.localdate(timezone=ZoneInfo("Asia/Kathmandu"))
        effective = data.get("effective_on", today)
        last = HouseholdChange.objects.filter(family=family).order_by("-pk").first()
        origin = HouseholdChange.objects.filter(branch=family).first()
        if effective > today or any(
            c and c.effective_on and effective < c.effective_on for c in (last, origin)
        ):
            raise ValidationError("Check the effective date against household history.")
        if people[head].deceased_on or any(people[pk].deceased_on for pk in moving):
            raise ValidationError(
                "A deceased member cannot move or represent a household."
            )
        if data.get("after_death"):
            if moving or not data.get("effective_on"):
                raise ValidationError(
                    "Confirm the succession date separately from a split."
                )
            succeed(
                people.get(family.representative_person_id),
                people[head],
                effective,
                request.user,
            )
        if data.get("activate_branch"):
            if not moving:
                raise ValidationError("Select members for the new household.")
            candidate = people[branch_head]
            if (
                not candidate.married
                or candidate.role not in ("main", "cheli", "bhanja", "bhanji", "son")
                or candidate.participation not in ("shared", "review")
                or (candidate.birth_year and candidate.birth_year > effective.year)
            ):
                raise ValidationError(
                    "Review the married member's contribution eligibility."
                )
            if candidate.role in ("bhanja", "bhanji", "son"):
                allowed = ["cheli"] if candidate.role != "son" else ["bhanja", "bhanji"]
                if (
                    not candidate.parents.filter(
                        pk=candidate.lineage_parent_id,
                        role__in=allowed,
                        family__community=community,
                    )
                    .exclude(pk__in=moving)
                    .exists()
                ):
                    raise ValidationError(
                        "The linked parent must remain in a different household."
                    )
        if "transfer_hosts" in data:
            if self.role != "owner":
                raise PermissionDenied()
            if moving or not family.representative_person_id:
                raise ValidationError(
                    "Select a linked predecessor and appoint a successor."
                )
            transfer_priorities(
                family,
                people[head],
                data["transfer_hosts"],
                request.user,
                data["submission_id"],
            )
        old_name = family.representative
        branch = None
        if moving:
            try:
                with transaction.atomic():
                    branch = Family.objects.create(
                        community=community,
                        parent=family,
                        **(
                            allocate(family.ancestry)
                            if family.ancestry_id
                            else {"code": next_branch_code(family)}
                        ),
                        representative=people[branch_head].name,
                        alternate_name=people[branch_head].alternate_name,
                        representative_person=people[branch_head],
                    )
            except IntegrityError as exc:
                raise ValidationError(
                    "Branch code unavailable. Refresh and retry."
                ) from exc
            # Exemptions belong to the person, even when their household changes.
            family.people.filter(pk__in=moving).exclude(participation="exempt").update(
                participation="review", exemption_reason=""
            )
            family.people.filter(pk__in=moving).update(
                family=branch,
                continued_role="",
                separated=False,
                profile_change=None,
                revision=F("revision") + 1,
                edited_by=request.user,
                updated_at=timezone.now(),
            )

            if data.get("activate_branch"):
                branch.people.filter(pk=branch_head).update(
                    participation="independent", separated=True
                )

        family.representative_person = people[head]
        family.alternate_name = people[head].alternate_name
        family.representative = people[head].name
        family.revision += 1
        family.save(
            update_fields=[
                "representative_person",
                "representative",
                "alternate_name",
                "revision",
            ]
        )
        event = HouseholdChange.objects.create(
            effective_on=effective,
            family=family,
            branch=branch,
            submission_id=data["submission_id"],
            previous=old_name,
            representative=family.representative,
            branch_head=branch.representative if branch else "",
            moved=[people[pk].name for pk in data["moving"]],
            reason=data["reason"],
            payload=form.data,
            recorded_by=request.user,
        )
        return Response(HouseholdChangeRecord(event).data, headers=PRIVATE)


class KinshipForm(serializers.Serializer):
    owner = serializers.UUIDField()
    submission_id = serializers.UUIDField()
    id = serializers.UUIDField()
    revision = serializers.IntegerField(min_value=1)
    role = serializers.ChoiceField(choices=KinshipRole.choices)
    lineage_parent = serializers.UUIDField(allow_null=True)
    married = serializers.BooleanField()
    separated = serializers.BooleanField()
    participation = serializers.ChoiceField(choices=FamilyPerson.Participation.choices)
    exemption_reason = serializers.CharField(max_length=200, allow_blank=True)


class Kinship(AssignedCommunityMixin, generics.GenericAPIView):
    roles = ("secretary",)
    serializer_class = KinshipForm
    queryset = FamilyPerson.objects.none()

    @extend_schema(responses=PersonRecord)
    @transaction.atomic
    def post(self, request, slug):
        form = self.get_serializer(data=request.data)
        form.is_valid(raise_exception=True)
        data = form.validated_data
        community = Community.objects.select_for_update().get(pk=self.community.pk)
        if data["owner"] != request.user.pk or not self.authorized(community):
            raise PermissionDenied()
        person = get_object_or_404(
            FamilyPerson, pk=data["id"], family__community=community
        )
        if person.deceased_on:
            raise ValidationError("A deceased person cannot participate.")
        values = {
            k: data[k]
            for k in (
                "role",
                "married",
                "separated",
                "participation",
                "exemption_reason",
            )
        }
        values["lineage_parent_id"] = data["lineage_parent"]
        if person.profile_change == data["submission_id"]:
            if any(getattr(person, k) != v for k, v in values.items()):
                raise ValidationError("This submission has already been used.")
            return Response(PersonRecord(person).data, headers=PRIVATE)
        if person.revision != data["revision"]:
            raise ValidationError("Person changed. Refresh and review.")
        role = data["role"]
        status = data["participation"]
        child = role in ("bhanja", "bhanji")
        descendant = role in ("son", "daughter")
        continuing = (
            bool(person.continued_role)
            and status == "independent"
            and person.participation == "independent"
            and role == person.role
            and data["lineage_parent"] == person.lineage_parent_id
        )
        if child or descendant:
            allowed = ["cheli"] if child else ["bhanja", "bhanji"]
            parent = person.parents.filter(
                pk=data["lineage_parent"], family__community=community, role__in=allowed
            ).first()
            if not parent:
                raise ValidationError(
                    "Select a recorded parent with the correct relationship."
                )
            if (
                not continuing
                and status in ("independent", "optional")
                and (
                    not data["married"]
                    or not data["separated"]
                    or parent.family_id == person.family_id
                )
            ):
                raise ValidationError(
                    "A separate contribution needs marriage and a separate household."
                )
        elif data["lineage_parent"]:
            raise ValidationError("Unexpected lineage parent.")
        if role == "unset" and status != "review" and not continuing:
            raise ValidationError(
                "Choose a relationship before deciding participation."
            )
        if person.role != role and person.lineage_children.exists():
            raise ValidationError(
                "Review the linked children before changing this role."
            )
        if status == "exempt" and not data["exemption_reason"]:
            raise ValidationError("Record the reason for exemption.")
        if status != "exempt":
            values["exemption_reason"] = ""
        if role == "daughter" and status == "independent":
            raise ValidationError("Next-generation daughters participate optionally.")
        if status == "optional" and role != "daughter":
            raise ValidationError(
                "Optional participation is for next-generation daughters."
            )
        if (
            status in ("independent", "optional")
            and person.family.people.exclude(pk=person.pk)
            .filter(participation__in=["independent", "optional"])
            .exists()
        ):
            raise ValidationError("This household already has a contribution record.")
        for field, value in values.items():
            setattr(person, field, value)
        if not continuing:
            person.continued_role = ""
        person.profile_change = data["submission_id"]
        person.revision += 1
        person.edited_by = request.user
        person.save()
        return Response(PersonRecord(person).data, headers=PRIVATE)


class PriorityForm(serializers.Serializer):
    owner = serializers.UUIDField()
    submission_id = serializers.UUIDField()
    hosts = serializers.DictField(
        child=serializers.IntegerField(min_value=0), allow_empty=False
    )
    verifiers = serializers.ListField(child=serializers.UUIDField(), allow_empty=False)
    member_homes = serializers.DictField(child=serializers.IntegerField(min_value=1))


class PrioritySaved(serializers.Serializer):
    submission_id = serializers.UUIDField()


class HandoverPriorities(AssignedCommunityMixin, generics.GenericAPIView):
    serializer_class = PriorityForm
    queryset = HandoverPlan.objects.none()

    @extend_schema(responses=PrioritySaved)
    @transaction.atomic
    def post(self, request, slug):
        form = self.get_serializer(data=request.data)
        form.is_valid(raise_exception=True)
        data = form.validated_data
        community = Community.objects.select_for_update().get(pk=self.community.pk)
        if data["owner"] != request.user.pk or not self.authorized(community):
            raise PermissionDenied()
        token = data["submission_id"]
        existing = HandoverPlan.objects.filter(pk=token).first()
        if existing:
            if (
                existing.community_id != community.pk
                or existing.created_by_id != request.user.pk
                or existing.assignments != form.data
                or not Family.objects.filter(handover_plan=existing).exists()
            ):
                raise ValidationError("Submission already used.")
            return Response({"submission_id": token}, headers=PRIVATE)
        hosts = data["hosts"]
        families = [
            f for f in Family.objects.filter(community=community) if str(f.pk) in hosts
        ]
        if {str(f.pk): f.revision for f in families} != hosts:
            raise ValidationError("Review the current host households.")
        order = data["verifiers"]
        people = FamilyPerson.objects.filter(
            family__community=community, pk__in=order, deceased_on=None
        ).in_bulk()
        if (
            len(people) != len(order)
            or {str(pk): p.family_id for pk, p in people.items()}
            != data["member_homes"]
        ):
            raise ValidationError("Check for duplicate or changed representatives.")
        if any(str(p.family_id) in hosts for p in people.values()):
            raise ValidationError("A host household cannot verify its own handover.")
        plan = HandoverPlan.objects.create(
            id=token,
            community=community,
            created_by=request.user,
            assignments=form.data,
        )
        HandoverMember.objects.bulk_create(
            [
                HandoverMember(
                    plan=plan,
                    person=people[pk],
                    household_id=people[pk].family_id,
                    priority=i,
                )
                for i, pk in enumerate(order, 1)
            ]
        )
        Family.objects.filter(pk__in=[f.pk for f in families]).update(
            handover_plan=plan, revision=F("revision") + 1
        )
        return Response({"submission_id": token}, headers=PRIVATE)


def transfer_priorities(family, successor, expected, user, submission_id):
    # Clone each affected plan once so shared hosts stay together.
    hosts = (
        Family.objects.filter(
            community=family.community,
            handover_plan__members__person_id=family.representative_person_id,
            handover_plan__members__household=family,
        )
        .select_related("handover_plan")
        .prefetch_related("handover_plan__members__person")
    )
    if {str(h.pk): h.handover_plan_id for h in hosts} != expected:
        raise ValidationError("Priority lists changed. Refresh the tree.")
    for original in {h.handover_plan for h in hosts}:
        members = list(original.members.all())
        if any(m.person.family_id != m.household_id for m in members):
            raise ValidationError(
                "Review moved verifiers before transferring the list."
            )
        updated = HandoverPlan.objects.create(
            id=uuid4(),
            community=family.community,
            created_by=user,
            assignments={
                "succession": str(submission_id),
                "previous": str(original.pk),
            },
        )
        seen = set()
        for m in members:
            person = (
                successor
                if m.person_id == family.representative_person_id
                else m.person
            )
            if person.pk in seen:
                continue
            seen.add(person.pk)
            HandoverMember.objects.create(
                plan=updated,
                person=person,
                household_id=person.family_id,
                priority=len(seen),
            )
        Family.objects.filter(
            community=family.community, handover_plan=original
        ).update(revision=F("revision") + 1, handover_plan=updated)


class DelegationForm(serializers.Serializer):
    owner = serializers.UUIDField()
    submission_id = serializers.UUIDField()
    ceremony = serializers.IntegerField(min_value=1)
    member = serializers.IntegerField(min_value=1)
    delegate = serializers.UUIDField()
    household = serializers.IntegerField(min_value=1)
    reason = serializers.CharField(max_length=240)
    revoke = serializers.UUIDField(required=False)
    authorized = serializers.BooleanField()

    def validate_authorized(self, value):
        if not value:
            raise ValidationError("Confirm the verifier's authorization.")
        return value


class Delegations(AssignedCommunityMixin, generics.GenericAPIView):
    queryset = VerificationGrant.objects.none()
    serializer_class = DelegationForm

    @extend_schema(responses=GrantRecord)
    @transaction.atomic
    def post(self, request, slug):
        form = self.get_serializer(data=request.data)
        form.is_valid(raise_exception=True)
        d = form.validated_data
        community = Community.objects.select_for_update().get(pk=self.community.pk)
        if d["owner"] != request.user.pk or not self.authorized(community):
            raise PermissionDenied()
        event = get_object_or_404(
            Ceremony.objects.select_for_update(),
            pk=d["ceremony"],
            host__community=community,
        )
        token = d["submission_id"]
        revoking = "revoke" in d
        keys = {
            "ceremony": event,
            "member_id": d["member"],
            "delegate_id": d["delegate"],
            "household_id": d["household"],
        }
        if revoking:
            previous = VerificationGrant.objects.filter(revocation_id=token).first()
            matches = {
                **keys,
                "pk": d["revoke"],
                "revocation_reason": d["reason"],
                "revoked_by": request.user,
            }
        else:
            previous = VerificationGrant.objects.filter(pk=token).first()
            matches = {**keys, "reason": d["reason"], "recorded_by": request.user}
        if previous:
            if any(getattr(previous, k) != v for k, v in matches.items()):
                raise ValidationError("Submission already used.")
            return Response(GrantRecord(previous).data, headers=PRIVATE)
        if event.gift_cost is not None:
            raise ValidationError("The ceremony is closed.")
        if revoking:
            grant = event.grants.filter(pk=d["revoke"], revoked_at=None, **keys).first()
            if not grant:
                raise ValidationError("Review the current delegation.")
            grant.revoked_at = timezone.now()
            grant.revoked_by = request.user
            grant.revocation_reason = d["reason"]
            grant.revocation_id = token
            grant.save()
        else:
            members = eligible_members(event)
            if d["member"] not in {m.pk for m in members} or d["delegate"] in {
                m.person_id for m in members
            }:
                raise ValidationError(
                    "Choose a current verifier and a distinct delegate."
                )
            if (
                d["household"] == event.host_id
                or not FamilyPerson.objects.filter(
                    pk=d["delegate"],
                    deceased_on=None,
                    family_id=d["household"],
                    family__community=community,
                ).exists()
            ):
                raise ValidationError("Choose a non-host delegate from this community.")
            active = event.grants.filter(
                revoked_at=None, member__plan_id=event.host.handover_plan_id
            )
            if (
                active.filter(member_id=d["member"]).exists()
                or active.filter(delegate_id=d["delegate"]).exists()
            ):
                raise ValidationError("Revoke the previous authorization first.")
            grant = VerificationGrant.objects.create(id=token, **matches)
        return Response(GrantRecord(grant).data, headers=PRIVATE)
