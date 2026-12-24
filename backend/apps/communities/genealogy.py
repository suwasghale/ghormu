from zoneinfo import ZoneInfo

from django.db import transaction
from django.db.models import F, Prefetch
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import generics, serializers
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response

from .api import AssignedCommunityMixin, FamilySerializer
from .models import Community, Family, FamilyPerson

PRIVATE = {"Cache-Control": "private, no-store"}


class PersonRecord(serializers.ModelSerializer):
    class Meta:
        model = FamilyPerson
        fields = (
            "id",
            "family",
            "name",
            "birth_year",
            "parents",
            "partners",
            "revision",
        )


class TreeSnapshot(serializers.Serializer):
    owner = serializers.UUIDField()
    community = serializers.CharField()
    families = FamilySerializer(many=True)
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
            "families": Family.objects.filter(community=self.community),
            "people": self.people(),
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
