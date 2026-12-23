"""
Serializers for the public website's content.

Public serializers collapse each ``<field>_ne`` / ``<field>_en`` pair into
one value in the requested language. Admin serializers expose both columns
so an editor can fill them side by side.
"""

from __future__ import annotations

import copy

from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers

from apps.public_content.models import (
    ArchiveItem,
    Contribution,
    ContributionCategory,
    ContributionCredit,
    CultureEntry,
    Event,
    HomePhoto,
    MapPlace,
    Person,
    Post,
    Project,
    ProjectFinance,
    ProjectUpdate,
    TeamDepartment,
    TeamMembership,
    youtube_id,
)
from core.api.admin_serializers import AdminModelSerializer, PublishableAdminSerializer
from core.api.fields import LocalizedField

# =============================================================================
# Public
# =============================================================================


class PostListSerializer(serializers.ModelSerializer):
    title = LocalizedField()
    summary = LocalizedField()

    class Meta:
        model = Post
        fields = (
            "id",
            "slug",
            "kind",
            "title",
            "summary",
            "image_url",
            "attachment_url",
            "is_pinned",
            "published_at",
        )


class PostDetailSerializer(PostListSerializer):
    body = LocalizedField()

    class Meta(PostListSerializer.Meta):
        fields = (
            *PostListSerializer.Meta.fields,
            "body",
            "updated_at",
        )


class EventSerializer(serializers.ModelSerializer):
    title = LocalizedField()
    description = LocalizedField()
    location = LocalizedField()

    class Meta:
        model = Event
        fields = (
            "id",
            "category",
            "title",
            "description",
            "location",
            "starts_on",
            "ends_on",
            "image_url",
        )


class FinanceEntrySerializer(serializers.ModelSerializer):
    description = LocalizedField()
    source = LocalizedField()

    class Meta:
        model = ProjectFinance
        fields = (
            "reference",
            "entry_type",
            "recorded_on",
            "amount_npr",
            "description",
            "source",
            "document_url",
        )


class TimelineEntrySerializer(serializers.ModelSerializer):
    title = LocalizedField()
    details = LocalizedField()

    class Meta:
        model = ProjectUpdate
        fields = (
            "id",
            "title",
            "details",
            "update_type",
            "recorded_on",
            "target_date",
            "progress",
            "photo_url",
            "before_url",
            "before_date",
        )


class ProjectSerializer(serializers.ModelSerializer):
    timeline = TimelineEntrySerializer(
        source="published_updates", many=True, read_only=True, default=list
    )
    finances = FinanceEntrySerializer(
        source="published_finances", many=True, read_only=True, default=list
    )
    title = LocalizedField()
    summary = LocalizedField()
    funding = LocalizedField()

    class Meta:
        model = Project
        fields = (
            "id",
            "stage",
            "title",
            "summary",
            "funding",
            "timeline",
            "finances",
            "budget_npr",
            "spent_npr",
            "spending_as_of",
            "spending_source",
            "progress",
            "started_on",
            "completed_on",
            "image_url",
        )


class ArchiveItemSerializer(serializers.ModelSerializer):
    title = LocalizedField()
    description = LocalizedField()
    date_label = LocalizedField()
    place = LocalizedField()
    # The id, not the address: the player builds its own privacy-enhanced one.
    video_id = serializers.SerializerMethodField()

    class Meta:
        model = ArchiveItem
        fields = (
            "id",
            "slug",
            "kind",
            "title",
            "description",
            "year",
            "date_label",
            "place",
            "credit",
            "image_url",
            "theme",
            "video_id",
            "file_url",
        )

    def get_video_id(self, item) -> str:
        return youtube_id(item.video_url) if item.video_url else ""


class ArchiveItemDetailSerializer(ArchiveItemSerializer):
    """One item's page: also who gave it, as they agreed to be named."""

    contributors = serializers.SerializerMethodField()

    class Meta(ArchiveItemSerializer.Meta):
        fields = (*ArchiveItemSerializer.Meta.fields, "contributors")

    def get_contributors(self, item) -> list[dict]:
        from apps.public_content import selectors
        from apps.public_content.api.people import person_ref

        language = self.context.get("language", "ne")
        return [
            {"person": person_ref(credit.person, language), "role": credit.role}
            for credit in selectors.archive_credits(item)
        ]


class MapPlaceSerializer(serializers.ModelSerializer):
    name = LocalizedField()
    description = LocalizedField()
    # Numbers, not the strings DecimalField gives by default: the map wants
    # [longitude, latitude] as it is.
    latitude = serializers.FloatField()
    longitude = serializers.FloatField()

    class Meta:
        model = MapPlace
        fields = (
            "id",
            "category",
            "name",
            "description",
            "latitude",
            "longitude",
            "image_url",
        )


class HomePhotoSerializer(serializers.ModelSerializer):
    alt = LocalizedField()

    class Meta:
        model = HomePhoto
        fields = ("id", "image_url", "alt", "credit")


class CultureEntrySerializer(serializers.ModelSerializer):
    name = LocalizedField()
    description = LocalizedField()

    class Meta:
        model = CultureEntry
        fields = ("id", "section", "name", "name_tamang", "description")


# =============================================================================
# Admin
# =============================================================================


class ModelCleanMixin:
    """
    Run the model's own ``clean()`` before saving.

    DRF does not call it, so rules that live on the model (no reserved
    slug, consent before publishing, a credit on satellite images) would be
    enforced in the Django admin and silently skipped here.
    """

    def validate(self, attrs):
        attrs = super().validate(attrs)

        instance = copy.copy(self.instance) if self.instance else self.Meta.model()

        for field, value in attrs.items():
            setattr(instance, field, value)

        try:
            instance.clean()
        except DjangoValidationError as error:
            raise serializers.ValidationError(error.message_dict) from error

        return attrs


class _AdminBase(ModelCleanMixin, PublishableAdminSerializer):
    class Meta:
        fields = "__all__"


class PostAdminSerializer(_AdminBase):
    class Meta(_AdminBase.Meta):
        model = Post
        extra_kwargs = {"slug": {"required": False}}


class EventAdminSerializer(_AdminBase):
    class Meta(_AdminBase.Meta):
        model = Event


class ProjectAdminSerializer(_AdminBase):
    class Meta(_AdminBase.Meta):
        model = Project


class ArchiveItemAdminSerializer(_AdminBase):
    class Meta(_AdminBase.Meta):
        model = ArchiveItem
        extra_kwargs = {"slug": {"required": False}}


class MapPlaceAdminSerializer(_AdminBase):
    class Meta(_AdminBase.Meta):
        model = MapPlace


class HomePhotoAdminSerializer(_AdminBase):
    class Meta(_AdminBase.Meta):
        model = HomePhoto


class CultureEntryAdminSerializer(_AdminBase):
    class Meta(_AdminBase.Meta):
        model = CultureEntry


# People ----------------------------------------------------------------------


def _label(obj) -> str:
    """How a linked record reads in an admin table: both names when they differ."""

    if obj is None:
        return ""
    parts = [getattr(obj, f"{prefix}_ne", "") for prefix in ("name", "title")]
    parts += [getattr(obj, f"{prefix}_en", "") for prefix in ("name", "title")]
    names = [part for part in parts if part]
    return " · ".join(dict.fromkeys(names))


class _AdminPlain(ModelCleanMixin, AdminModelSerializer):
    """Admin records with no publication status of their own."""

    class Meta:
        fields = "__all__"


class PersonAdminSerializer(_AdminBase):
    class Meta(_AdminBase.Meta):
        model = Person
        extra_kwargs = {"slug": {"required": False}}


class TeamDepartmentAdminSerializer(_AdminPlain):
    class Meta(_AdminPlain.Meta):
        model = TeamDepartment


class TeamMembershipAdminSerializer(_AdminPlain):
    person_label = serializers.SerializerMethodField()
    department_label = serializers.SerializerMethodField()

    class Meta(_AdminPlain.Meta):
        model = TeamMembership

    def get_person_label(self, obj) -> str:
        return _label(obj.person)

    def get_department_label(self, obj) -> str:
        return _label(obj.department)


class ContributionCategoryAdminSerializer(_AdminPlain):
    class Meta(_AdminPlain.Meta):
        model = ContributionCategory


class ContributionAdminSerializer(_AdminBase):
    category_label = serializers.SerializerMethodField()

    class Meta(_AdminBase.Meta):
        model = Contribution

    def get_category_label(self, obj) -> str:
        return _label(obj.category)


class ContributionCreditAdminSerializer(_AdminPlain):
    person_label = serializers.SerializerMethodField()
    contribution_label = serializers.SerializerMethodField()

    class Meta(_AdminPlain.Meta):
        model = ContributionCredit

    def get_person_label(self, obj) -> str:
        return _label(obj.person)

    def get_contribution_label(self, obj) -> str:
        return _label(obj.contribution)


class ProjectFinanceAdminSerializer(_AdminBase):
    project_label = serializers.CharField(source="project.title_ne", read_only=True)

    class Meta(_AdminBase.Meta):
        model = ProjectFinance


class ProjectUpdateAdminSerializer(_AdminBase):
    project_label = serializers.CharField(source="project.title_ne", read_only=True)

    class Meta(_AdminBase.Meta):
        model = ProjectUpdate
