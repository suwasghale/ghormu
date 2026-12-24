from zoneinfo import ZoneInfo

from django.db import IntegrityError, transaction
from django.db.models import F, Prefetch
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import extend_schema, extend_schema_field
from rest_framework import generics, serializers
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response

from .api import AssignedCommunityMixin, FamilySerializer
from .branches import BranchRecord, allocate
from .models import (
    AncestralBranch,
    Community,
    Family,
    FamilyPerson,
    HandoverMember,
    HandoverPlan,
    HouseholdChange,
    KinshipRole,
)

PRIVATE = {"Cache-Control": "private, no-store"}


class PersonRecord(serializers.ModelSerializer):
    class Meta:
        model = FamilyPerson
        fields = (
            "id",
            "family",
            "name",
            "birth_year",
            "role",
            "lineage_parent",
            "married",
            "separated",
            "participation",
            "exemption_reason",
            "profile_change",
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
            if m.household_id == m.person.family_id and m.household_id != obj.pk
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
    class Meta:
        model = HouseholdChange
        fields = (
            "submission_id",
            "family",
            "branch",
            "previous",
            "representative",
            "branch_head",
            "moved",
            "reason",
            "recorded_by",
            "recorded_at",
        )


class TreeSnapshot(serializers.Serializer):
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
        snapshot = {
            "owner": request.user.pk,
            "community": slug,
            "as_of": timezone.now(),
            "branches": AncestralBranch.objects.filter(community=self.community),
            "families": Family.objects.filter(community=self.community)
            .select_related("ancestry", "handover_plan")
            .prefetch_related("people", "handover_plan__members__person"),
            "people": self.people(),
            "changes": HouseholdChange.objects.filter(
                family__community=self.community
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
        if not community.administrators.filter(pk=request.user.pk).exists():
            raise PermissionDenied()
        family = get_object_or_404(Family, community=community, pk=data["family"])
        people = {p.pk: p for p in self.people()}
        pk = data["id"]
        parents = set(data["parents"])
        partners = set(data["partners"])
        if not (parents | partners) <= people.keys():
            raise ValidationError("Unknown relative.")
        person = people.get(pk)
        previous = set()
        if person:
            if person.lineage_parent_id and person.lineage_parent_id not in parents:
                raise ValidationError("Update the contribution relationship first.")
            if person.family_id != family.pk and (
                person.role != "unset" or person.lineage_children.exists()
            ):
                raise ValidationError(
                    "Use household separation or clear the relationship first."
                )
            previous = {p.pk for p in person.partners.all()}
            if (
                person.family_id == family.pk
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
                if person.name != data["name"]:
                    family.representative = data["name"]
                    family.revision += 1
                    family.save(update_fields=["representative", "revision"])
            person.revision += 1
        else:
            if data["revision"] != 0 or FamilyPerson.objects.filter(pk=pk).exists():
                raise ValidationError("Unknown person.")
            person = FamilyPerson(pk=pk)
        check_lineage(people, pk, parents, partners, data["birth_year"])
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
    owner = serializers.UUIDField()
    submission_id = serializers.UUIDField()
    family = serializers.IntegerField(min_value=1)
    revision = serializers.IntegerField(min_value=0)
    roster = serializers.DictField(child=serializers.IntegerField(min_value=1))
    representative = serializers.UUIDField()
    moving = serializers.ListField(child=serializers.UUIDField())
    branch_head = serializers.UUIDField(allow_null=True)
    reason = serializers.CharField(max_length=300)


def next_branch_code(family):
    codes = Family.objects.filter(parent=family).values_list("code", flat=True)
    numbers = [code.rsplit("-", 1)[-1] for code in codes]
    number = max((int(n) for n in numbers if n.isdecimal()), default=0) + 1
    code = f"{family.code}-{number}"
    if len(code) > 32:
        raise ValidationError("Branch code is too long.")
    while Family.objects.filter(community=family.community, legacy_code=code).exists():
        number += 1
        code = f"{family.code}-{number}"
        if len(code) > 32:
            raise ValidationError("Branch code is too long.")
    return code


class HouseholdChanges(AssignedCommunityMixin, generics.GenericAPIView):
    serializer_class = HouseholdAction
    queryset = HouseholdChange.objects.none()

    @extend_schema(responses=HouseholdChangeRecord)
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
                        representative_person=people[branch_head],
                    )
            except IntegrityError as exc:
                raise ValidationError(
                    "Branch code unavailable. Refresh and retry."
                ) from exc
            family.people.filter(pk__in=moving).update(
                family=branch,
                participation="review",
                separated=False,
                exemption_reason="",
                profile_change=None,
                revision=F("revision") + 1,
                edited_by=request.user,
                updated_at=timezone.now(),
            )

        family.representative_person = people[head]
        family.representative = people[head].name
        family.revision += 1
        family.save(
            update_fields=["representative_person", "representative", "revision"]
        )
        event = HouseholdChange.objects.create(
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
    serializer_class = KinshipForm
    queryset = FamilyPerson.objects.none()

    @extend_schema(responses=PersonRecord)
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
        person = get_object_or_404(
            FamilyPerson, pk=data["id"], family__community=community
        )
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
        if child or descendant:
            allowed = ["cheli"] if child else ["bhanja", "bhanji"]
            parent = person.parents.filter(
                pk=data["lineage_parent"], family__community=community, role__in=allowed
            ).first()
            if not parent:
                raise ValidationError(
                    "Select a recorded parent with the correct relationship."
                )
            if status in ("independent", "optional") and (
                not data["married"]
                or not data["separated"]
                or parent.family_id == person.family_id
            ):
                raise ValidationError(
                    "A separate contribution needs marriage and a separate household."
                )
        elif data["lineage_parent"]:
            raise ValidationError("Unexpected lineage parent.")
        if role == "unset" and status != "review":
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
        if (
            data["owner"] != request.user.pk
            or not community.administrators.filter(pk=request.user.pk).exists()
        ):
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
            family__community=community, pk__in=order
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
