import unicodedata

from django.db import transaction
from django.db.models import Max
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import extend_schema
from rest_framework import generics, serializers
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response

from .api import AssignedCommunityMixin
from .models import AncestralBranch, Community, Family


class BranchRecord(serializers.ModelSerializer):
    class Meta:
        model = AncestralBranch
        fields = ("id", "number", "clan", "name")
        read_only_fields = ("number",)


class BranchForm(serializers.Serializer):
    owner = serializers.UUIDField()
    clan = serializers.CharField(max_length=80)
    name = serializers.CharField(max_length=80)


def identity_name(value):
    return " ".join(unicodedata.normalize("NFC", value).lower().split())


class RegisterForm(serializers.Serializer):
    reviewed_namesakes = serializers.ListField(
        child=serializers.IntegerField(min_value=1), required=False
    )
    owner = serializers.UUIDField()
    submission_id = serializers.UUIDField()
    ancestry = serializers.IntegerField(min_value=1)
    family = serializers.IntegerField(allow_null=True, min_value=1)
    alternate_name = serializers.CharField(
        max_length=120, required=False, allow_blank=True
    )
    representative = serializers.CharField(max_length=120)
    revision = serializers.IntegerField(min_value=0)


class Registration(serializers.ModelSerializer):
    class Meta:
        model = Family
        fields = ("id", "registration_id", "code")


def allocate(branch):
    # All callers hold the community lock, including household splits.
    last = (
        Family.all_objects.filter(ancestry=branch).aggregate(n=Max("serial"))["n"] or 0
    )
    return numbered_home(branch, last + 1)


def numbered_home(branch, serial):
    return {
        "ancestry": branch,
        "serial": serial,
        "code": f"{branch.community.code_prefix}-{branch.number:02}-{serial:02}",
    }


class BranchWrite(AssignedCommunityMixin, generics.GenericAPIView):
    roles = ("secretary",)
    queryset = Family.objects.none()

    def validated(self, request):
        form = self.get_serializer(data=request.data)
        form.is_valid(raise_exception=True)
        community = Community.objects.select_for_update().get(pk=self.community.pk)
        if form.validated_data["owner"] != request.user.pk or not self.authorized(
            community
        ):
            raise PermissionDenied()
        return community, form.validated_data


class BranchCreate(BranchWrite):
    serializer_class = BranchForm

    @extend_schema(responses=BranchRecord)
    @transaction.atomic
    def post(self, request, slug):
        community, data = self.validated(request)
        branches = AncestralBranch.objects.filter(community=community)
        name = " ".join(data["name"].split())
        clan = " ".join(data["clan"].split())
        for branch in branches:
            if branch.clan.casefold() == clan.casefold():
                clan = branch.clan
                if branch.name.casefold() == name.casefold():
                    return Response(BranchRecord(branch).data)
        number = (branches.aggregate(n=Max("number"))["n"] or 0) + 1
        branch = branches.create(
            community=community, number=number, name=name, clan=clan
        )
        return Response(BranchRecord(branch).data)


class RegisterHousehold(BranchWrite):
    serializer_class = RegisterForm

    @extend_schema(responses=Registration)
    @transaction.atomic
    def post(self, request, slug):
        community, data = self.validated(request)
        branch = get_object_or_404(
            AncestralBranch, community=community, pk=data["ancestry"]
        )
        token = data["submission_id"]
        existing = Family.all_objects.filter(registration_id=token).first()
        if existing:
            if (
                existing.ancestry_id != branch.pk
                or (
                    "alternate_name" in data
                    and existing.alternate_name != data["alternate_name"]
                )
                or existing.representative != data["representative"]
                or (existing.pk if existing.legacy_code else None) != data["family"]
            ):
                raise ValidationError("Registration reference already used.")
            return Response(Registration(existing).data)
        values = allocate(branch)
        if data["family"] is None:
            # Recheck inside the same community lock as code allocation. A
            # different phone may have registered a namesake since download.
            targets = {
                identity_name(n)
                for n in (data["representative"], data.get("alternate_name"))
                if n
            }
            namesakes = {
                pk
                for pk, name, alternate in Family.objects.filter(
                    community=community, ancestry=branch
                ).values_list("pk", "representative", "alternate_name")
                if identity_name(name) in targets or identity_name(alternate) in targets
            }
            if namesakes != set(data.get("reviewed_namesakes", ())):
                raise ValidationError(
                    "Refresh and review matching households before registering."
                )
            family = Family.objects.create(
                community=community,
                registration_id=token,
                alternate_name=data.get("alternate_name", ""),
                representative=data["representative"],
                **values,
            )
        else:
            family = get_object_or_404(
                Family.objects.select_for_update(),
                community=community,
                pk=data["family"],
            )
            if (
                family.ancestry_id
                or family.revision != data["revision"]
                or family.representative != data["representative"]
            ):
                raise ValidationError("Review the current family register.")
            family.alternate_name = data.get("alternate_name", family.alternate_name)
            family.legacy_code = family.code
            family.ancestry = branch
            family.code = values["code"]
            family.serial = values["serial"]
            family.registration_id = token
            family.revision += 1
            family.save()
        return Response(Registration(family).data)
