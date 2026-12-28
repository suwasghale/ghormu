"""Create a reviewed batch of new households under the registry's community lock."""

from uuid import uuid4

from django.db import transaction
from django.db.models import Max
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

from .branches import BranchWrite, Registration, numbered_home
from .models import (
    AncestralBranch,
    Family,
    FamilyPerson,
    HouseholdContact,
    ResidenceChange,
)

PARENTS = {
    "bhanja": ("cheli",),
    "bhanji": ("cheli",),
    "son": ("bhanja", "bhanji"),
    "daughter": ("bhanja", "bhanji"),
}


class ImportRow(serializers.Serializer):
    registration_id = serializers.UUIDField()
    ref = serializers.RegexField(r"^[a-zA-Z0-9_-]{1,32}$")
    branch = serializers.IntegerField(min_value=1)
    alternate_name = serializers.CharField(
        max_length=120, required=False, allow_blank=True
    )
    representative = serializers.CharField(max_length=120)
    role = serializers.ChoiceField(choices=["main", "cheli", *PARENTS])
    parent = serializers.CharField(allow_blank=True, max_length=32)
    existing_parent = serializers.UUIDField(required=False)
    married = serializers.BooleanField()
    separated = serializers.BooleanField()
    area = serializers.ChoiceField(choices=["ghormu", "bramrang", "arukharka", "other"])
    place = serializers.CharField(allow_blank=True, max_length=100)

    def validate(self, attrs):
        if attrs["area"] == "other" and not attrs["place"]:
            raise ValidationError("Specify the village or town.")
        parent = attrs.get("existing_parent")
        if attrs["role"] in PARENTS:
            if (
                not attrs["married"]
                or not attrs["separated"]
                or bool(attrs["parent"]) == bool(parent)
            ):
                raise ValidationError(
                    "A descendant needs a parent, marriage and a separate home."
                )
        elif attrs["parent"] or parent:
            raise ValidationError("Unexpected parent reference.")
        return attrs


class HouseholdBatch(serializers.Serializer):
    owner = serializers.UUIDField()
    rows = ImportRow(many=True, min_length=1, max_length=200)


def name_key(name):
    return " ".join(name.split()).casefold()


class ImportHouseholds(BranchWrite):
    serializer_class = HouseholdBatch

    @extend_schema(responses=Registration(many=True))
    @transaction.atomic
    def post(self, request, slug):
        community, data = self.validated(request)
        rows = data["rows"]
        branches = {
            b.number: b for b in AncestralBranch.objects.filter(community=community)
        }
        tokens = {r["registration_id"] for r in rows}
        if (
            len(tokens) != len(rows)
            or Family.all_objects.filter(registration_id__in=tokens).exists()
        ):
            raise ValidationError(
                "Registration already submitted. Refresh the register."
            )
        names = {
            (branch, name_key(name))
            for branch, primary, alternate in Family.objects.filter(
                community=community
            ).values_list("ancestry_id", "representative", "alternate_name")
            for name in (primary, alternate)
            if name
        }
        refs = {}
        for row in rows:
            branch = branches.get(row["branch"])
            if not branch or row["ref"] in refs:
                raise ValidationError("Unknown branch or repeated reference.")
            keys = {
                name_key(n)
                for n in (row["representative"], row.get("alternate_name"))
                if n
            }
            if any((branch.pk, k) in names or (None, k) in names for k in keys):
                raise ValidationError(
                    "Review duplicate representatives in the register."
                )
            names.update((branch.pk, k) for k in keys)
            refs[row["ref"]] = row
        parent_ids = {r["existing_parent"] for r in rows if "existing_parent" in r}
        existing = (
            FamilyPerson.objects.select_for_update()
            .select_related("family")
            .filter(family__in=Family.objects.filter(community=community))
            .in_bulk(parent_ids)
        )
        for row in rows:
            if "existing_parent" in row:
                person = existing.get(row["existing_parent"])
                if (
                    not person
                    or person.family.ancestry_id != branches[row["branch"]].pk
                    or person.role not in PARENTS[row["role"]]
                ):
                    raise ValidationError("Check the registered parent and branch.")
            if row["parent"]:
                parent = refs.get(row["parent"])
                if (
                    not parent
                    or parent["branch"] != row["branch"]
                    or parent["role"] not in PARENTS[row["role"]]
                ):
                    raise ValidationError(
                        "Check the parent reference, branch and relationship."
                    )

        # Reserve numbers in sheet order under the community lock.
        last = dict(
            Family.all_objects.filter(community=community, ancestry__isnull=False)
            .values("ancestry_id")
            .annotate(highest=Max("serial"))
            .values_list("ancestry_id", "highest")
        )
        homes = []
        for row in rows:
            branch = branches[row["branch"]]
            last[branch.pk] = last.get(branch.pk, 0) + 1
            homes.append(
                Family(
                    community=community,
                    registration_id=row["registration_id"],
                    alternate_name=row.get("alternate_name", ""),
                    representative=row["representative"],
                    **numbered_home(branch, last[branch.pk]),
                )
            )
        Family.objects.bulk_create(homes)
        people, contacts, locations = {}, [], []
        for home, row in zip(homes, rows, strict=True):
            person = FamilyPerson(
                family=home,
                name=home.representative,
                alternate_name=home.alternate_name,
                role=row["role"],
                married=row["married"],
                separated=row["separated"],
                participation="optional"
                if row["role"] == "daughter"
                else "independent",
                edited_by=request.user,
            )
            people[row["ref"]] = person
            home.representative_person = person
            address = {"family": home, "residence": row["area"], "place": row["place"]}
            contacts.append(
                HouseholdContact(
                    **address,
                    recipient=person.name,
                    channel="manual",
                    notice_language="ne",
                    revision=1,
                    submission_id=uuid4(),
                    updated_by=request.user,
                )
            )
            locations.append(ResidenceChange(**address, recorded_by=request.user))
        links = []
        for row in rows:
            if row["parent"] or "existing_parent" in row:
                child = people[row["ref"]]
                child.lineage_parent = (
                    people[row["parent"]]
                    if row["parent"]
                    else existing[row["existing_parent"]]
                )
                links.append(
                    FamilyPerson.parents.through(
                        from_familyperson=child, to_familyperson=child.lineage_parent
                    )
                )
        FamilyPerson.objects.bulk_create(list(people.values()))
        FamilyPerson.parents.through.objects.bulk_create(links)
        Family.objects.bulk_update(homes, ["representative_person"])
        HouseholdContact.objects.bulk_create(contacts)
        ResidenceChange.objects.bulk_create(locations)
        return Response(
            Registration(homes, many=True).data,
            headers={"Cache-Control": "private, no-store"},
        )
