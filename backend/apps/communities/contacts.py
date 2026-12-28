import re
import unicodedata

from django.db import transaction
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import extend_schema
from rest_framework import generics, serializers
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response

from .api import AssignedCommunityMixin
from .models import Community, Family, HouseholdContact, ResidenceChange

PRIVATE = {"Cache-Control": "private, no-store"}
DETAILS = (
    "residence",
    "place",
    "recipient",
    "email",
    "phone",
    "backup_name",
    "backup_email",
    "backup_phone",
    "channel",
    "notice_language",
    "collection_names",
)


class ContactRecord(serializers.ModelSerializer):
    class Meta:
        model = HouseholdContact
        fields = ("family", "revision", "submission_id", *DETAILS, "updated_at")
        read_only_fields = fields


class ResidenceRecord(serializers.ModelSerializer):
    class Meta:
        model = ResidenceChange
        fields = ("family", "residence", "place", "recorded_at")
        read_only_fields = fields


class ContactForm(serializers.ModelSerializer):
    owner = serializers.UUIDField()
    family = serializers.IntegerField(min_value=1)
    revision = serializers.IntegerField(min_value=0)
    submission_id = serializers.UUIDField()

    class Meta:
        model = HouseholdContact
        fields = ("owner", "family", "revision", "submission_id", *DETAILS)
        # A complete replacement. An explicit blank clears a saved value.
        extra_kwargs = {key: {"required": key != "collection_names"} for key in DETAILS}

    def validate_collection_names(self, value):
        names = list(dict.fromkeys(n.strip() for n in value.split(",") if n.strip()))
        if any(
            not any(ch.isalpha() for ch in name)
            or any(
                unicodedata.category(ch)[0] not in "LM" and ch not in " .'’-"
                for ch in name
            )
            for name in names
        ):
            raise ValidationError("Enter names only, separated by commas.")
        return ",".join(names)

    def validate(self, attrs):
        if attrs["residence"] == "other" and not attrs["place"]:
            raise ValidationError({"place": "Enter the town or village."})
        for key in ("phone", "backup_phone"):
            number = attrs[key]
            if number:
                compact = re.sub(r"[ ().-]", "", number)
                if not re.fullmatch(r"\+?[0-9]{7,15}", compact):
                    raise ValidationError({key: "Check this phone number."})
                attrs[key] = compact
        channel = attrs["channel"]
        if channel != "manual" and not attrs[channel]:
            raise ValidationError({channel: "Required for this notification method."})
        if (attrs["phone"] or attrs["email"]) and not attrs["recipient"]:
            raise ValidationError({"recipient": "Enter the primary contact name."})
        if bool(attrs["backup_name"]) != bool(
            attrs["backup_email"] or attrs["backup_phone"]
        ):
            raise ValidationError("Enter an alternate name and a way to contact them.")
        return attrs


class ContactUpdate(AssignedCommunityMixin, generics.GenericAPIView):
    roles = ("secretary",)
    serializer_class = ContactForm
    queryset = HouseholdContact.objects.none()

    @extend_schema(responses=ContactRecord)
    @transaction.atomic
    def post(self, request, slug):
        form = self.get_serializer(data=request.data)
        form.is_valid(raise_exception=True)
        data = form.validated_data
        community = Community.objects.select_for_update().get(pk=self.community.pk)
        if data["owner"] != request.user.pk or not self.authorized(community):
            raise PermissionDenied()
        family = get_object_or_404(Family, community=community, pk=data["family"])
        current = HouseholdContact.objects.filter(family=family).first()
        # Older offline edits predate the optional collector-facing names.
        data.setdefault("collection_names", current.collection_names if current else "")
        token = data["submission_id"]
        if current and current.submission_id == token:
            if (
                current.updated_by_id != request.user.pk
                or data["revision"] + 1 != current.revision
                or any(getattr(current, k) != data[k] for k in DETAILS)
            ):
                raise ValidationError("Submission already used.")
            return Response(ContactRecord(current).data, headers=PRIVATE)
        if (current.revision if current else 0) != data["revision"]:
            raise ValidationError("Contact changed. Review before replacing.")
        if HouseholdContact.objects.filter(submission_id=token).exists():
            raise ValidationError("Submission already used.")
        if not current or (current.residence, current.place) != (
            data["residence"],
            data["place"],
        ):
            ResidenceChange.objects.create(
                family=family,
                residence=data["residence"],
                place=data["place"],
                recorded_by=request.user,
            )
        contact = current or HouseholdContact(family=family)
        for key in DETAILS:
            setattr(contact, key, data[key])
        contact.updated_by = request.user
        contact.revision = data["revision"] + 1
        contact.submission_id = token
        contact.save()
        return Response(ContactRecord(contact).data, headers=PRIVATE)
