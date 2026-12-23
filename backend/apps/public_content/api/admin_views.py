"""
Staff endpoints for the website's content.

    GET|POST         /api/v1/admin/<resource>/
    GET|PATCH|DELETE /api/v1/admin/<resource>/<id>/

for ``posts``, ``events``, ``projects``, ``archive``, ``places``,
``home-photos``, ``culture`` and the people behind it all. Every write
rebuilds the affected pages on the frontend (see ``core.api.admin``).
"""

from __future__ import annotations

from django.db.models.deletion import ProtectedError
from rest_framework.exceptions import ValidationError

from apps.public_content.api.serializers import (
    ArchiveItemAdminSerializer,
    ContributionAdminSerializer,
    ContributionCategoryAdminSerializer,
    ContributionCreditAdminSerializer,
    CultureEntryAdminSerializer,
    EventAdminSerializer,
    HomePhotoAdminSerializer,
    MapPlaceAdminSerializer,
    PersonAdminSerializer,
    PostAdminSerializer,
    ProjectAdminSerializer,
    ProjectFinanceAdminSerializer,
    ProjectUpdateAdminSerializer,
    TeamDepartmentAdminSerializer,
    TeamMembershipAdminSerializer,
)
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
)
from core.api.admin import AdminDetailAPIView, AdminListCreateAPIView


class _PostConfig:
    model = Post
    serializer_class = PostAdminSerializer
    search_fields = ("title_ne", "title_en", "slug")
    filter_fields = ("kind", "status", "is_pinned")
    ordering_fields = ("published_at", "created_at", "title_ne")
    default_ordering = ("-created_at",)
    revalidate_tag = "posts"
    revalidate_extra_paths = ("/", "/updates", "/updates/announcements")


class _EventConfig:
    model = Event
    serializer_class = EventAdminSerializer
    search_fields = ("title_ne", "title_en", "location_ne", "location_en")
    filter_fields = ("category", "status")
    ordering_fields = ("starts_on", "created_at")
    default_ordering = ("-starts_on",)
    revalidate_tag = "events"
    revalidate_extra_paths = ("/community/events",)


class _ProjectConfig:
    model = Project
    serializer_class = ProjectAdminSerializer
    search_fields = ("title_ne", "title_en")
    filter_fields = ("stage", "status")
    ordering_fields = ("started_on", "created_at", "progress")
    default_ordering = ("-created_at",)
    revalidate_tag = "projects"
    revalidate_extra_paths = ("/updates/development",)


class _ArchiveConfig:
    model = ArchiveItem
    serializer_class = ArchiveItemAdminSerializer
    search_fields = ("title_ne", "title_en", "credit", "place_ne", "place_en")
    filter_fields = ("kind", "theme", "status", "consent_confirmed")
    ordering_fields = ("year", "created_at")
    default_ordering = ("-created_at",)
    revalidate_tag = "archive"
    revalidate_extra_paths = ("/", "/about/archive", "/about/songs")


class _MapPlaceConfig:
    model = MapPlace
    serializer_class = MapPlaceAdminSerializer
    search_fields = ("name_ne", "name_en")
    filter_fields = ("category", "status")
    ordering_fields = ("sort_order", "name_ne", "created_at")
    default_ordering = ("sort_order", "name_ne")
    revalidate_tag = "places"
    revalidate_extra_paths = ("/explore/map",)


class _HomePhotoConfig:
    model = HomePhoto
    serializer_class = HomePhotoAdminSerializer
    search_fields = ("alt_ne", "alt_en", "credit")
    filter_fields = ("status",)
    ordering_fields = ("sort_order", "created_at")
    default_ordering = ("sort_order", "created_at")
    revalidate_tag = "home-photos"
    revalidate_extra_paths = ("/",)


class _CultureEntryConfig:
    model = CultureEntry
    serializer_class = CultureEntryAdminSerializer
    search_fields = ("name_ne", "name_en", "name_tamang")
    filter_fields = ("section", "status")
    ordering_fields = ("sort_order", "created_at")
    default_ordering = ("section", "sort_order", "created_at")
    revalidate_tag = "culture"
    revalidate_extra_paths = ("/about/culture",)


class PostAdminListAPIView(_PostConfig, AdminListCreateAPIView):
    """News and announcements."""


class PostAdminDetailAPIView(_PostConfig, AdminDetailAPIView):
    """One post."""


class EventAdminListAPIView(_EventConfig, AdminListCreateAPIView):
    """Events."""


class EventAdminDetailAPIView(_EventConfig, AdminDetailAPIView):
    """One event."""


class ProjectAdminListAPIView(_ProjectConfig, AdminListCreateAPIView):
    """Development projects."""


class ProjectAdminDetailAPIView(_ProjectConfig, AdminDetailAPIView):
    """One project."""

    def delete(self, request, *args, **kwargs):
        try:
            return super().delete(request, *args, **kwargs)
        except ProtectedError as exc:
            raise ValidationError(
                "This project has linked records. Archive the project instead."
            ) from exc


class ArchiveAdminListAPIView(_ArchiveConfig, AdminListCreateAPIView):
    """Archive items."""


class ArchiveAdminDetailAPIView(_ArchiveConfig, AdminDetailAPIView):
    """One archive item."""


class MapPlaceAdminListAPIView(_MapPlaceConfig, AdminListCreateAPIView):
    """Places on the village map."""


class MapPlaceAdminDetailAPIView(_MapPlaceConfig, AdminDetailAPIView):
    """One map place."""


class HomePhotoAdminListAPIView(_HomePhotoConfig, AdminListCreateAPIView):
    """Photographs at the top of the home page."""


class HomePhotoAdminDetailAPIView(_HomePhotoConfig, AdminDetailAPIView):
    """One home page photograph."""


class CultureEntryAdminListAPIView(_CultureEntryConfig, AdminListCreateAPIView):
    """What the Customs and festivals page lists."""


class CultureEntryAdminDetailAPIView(_CultureEntryConfig, AdminDetailAPIView):
    """One entry on the Customs and festivals page."""


# People ----------------------------------------------------------------------
# Every change can alter the team page, the contributors list, a profile and
# the credits under archive items, so they share one cache tag.

_PEOPLE_PATHS = ("/about/team", "/about/contributors")


class _PersonConfig:
    model = Person
    serializer_class = PersonAdminSerializer
    search_fields = ("name_ne", "name_en", "slug")
    filter_fields = ("kind", "recognition", "status", "consent_confirmed")
    ordering_fields = ("sort_order", "name_ne", "created_at")
    default_ordering = ("sort_order", "name_ne")
    revalidate_tag = "people"
    revalidate_extra_paths = _PEOPLE_PATHS


class _DepartmentConfig:
    model = TeamDepartment
    serializer_class = TeamDepartmentAdminSerializer
    search_fields = ("name_ne", "name_en", "slug")
    filter_fields = ()
    ordering_fields = ("sort_order", "name_ne")
    default_ordering = ("sort_order", "name_ne")
    revalidate_tag = "people"
    revalidate_extra_paths = _PEOPLE_PATHS


class _MembershipConfig:
    model = TeamMembership
    serializer_class = TeamMembershipAdminSerializer
    search_fields = ("title_ne", "title_en", "person__name_ne", "person__name_en")
    filter_fields = ("department", "person", "is_public")
    ordering_fields = ("sort_order", "started_on", "created_at")
    default_ordering = ("department__sort_order", "sort_order", "started_on")
    revalidate_tag = "people"
    revalidate_extra_paths = _PEOPLE_PATHS


class _CategoryConfig:
    model = ContributionCategory
    serializer_class = ContributionCategoryAdminSerializer
    search_fields = ("name_ne", "name_en", "slug")
    filter_fields = ()
    ordering_fields = ("sort_order", "name_ne")
    default_ordering = ("sort_order", "name_ne")
    revalidate_tag = "people"
    revalidate_extra_paths = _PEOPLE_PATHS


class _ContributionConfig:
    model = Contribution
    serializer_class = ContributionAdminSerializer
    search_fields = ("title_ne", "title_en", "description_ne", "description_en")
    filter_fields = ("category", "status", "archive_item")
    ordering_fields = ("year", "created_at", "title_ne")
    default_ordering = ("-created_at",)
    revalidate_tag = "people"
    revalidate_extra_paths = (*_PEOPLE_PATHS, "/about/archive")


class _CreditConfig:
    model = ContributionCredit
    serializer_class = ContributionCreditAdminSerializer
    search_fields = (
        "person__name_ne",
        "person__name_en",
        "contribution__title_ne",
        "contribution__title_en",
    )
    filter_fields = ("contribution", "person", "role", "show_publicly")
    ordering_fields = ("sort_order", "created_at")
    default_ordering = ("-created_at",)
    revalidate_tag = "people"
    revalidate_extra_paths = (*_PEOPLE_PATHS, "/about/archive")


class PersonAdminListAPIView(_PersonConfig, AdminListCreateAPIView):
    """People: the team and contributors."""


class PersonAdminDetailAPIView(_PersonConfig, AdminDetailAPIView):
    """One person."""


class DepartmentAdminListAPIView(_DepartmentConfig, AdminListCreateAPIView):
    """Team departments."""


class DepartmentAdminDetailAPIView(_DepartmentConfig, AdminDetailAPIView):
    """One team department."""


class MembershipAdminListAPIView(_MembershipConfig, AdminListCreateAPIView):
    """Team roles."""


class MembershipAdminDetailAPIView(_MembershipConfig, AdminDetailAPIView):
    """One team role."""


class CategoryAdminListAPIView(_CategoryConfig, AdminListCreateAPIView):
    """Contribution categories."""


class CategoryAdminDetailAPIView(_CategoryConfig, AdminDetailAPIView):
    """One contribution category."""


class ContributionAdminListAPIView(_ContributionConfig, AdminListCreateAPIView):
    """Contributions."""


class ContributionAdminDetailAPIView(_ContributionConfig, AdminDetailAPIView):
    """One contribution."""


class CreditAdminListAPIView(_CreditConfig, AdminListCreateAPIView):
    """Credits: who did what for each contribution."""


class CreditAdminDetailAPIView(_CreditConfig, AdminDetailAPIView):
    """One credit."""


class _FinanceConfig:
    model = ProjectFinance
    select_related = ("project",)
    serializer_class = ProjectFinanceAdminSerializer
    search_fields = (
        "reference",
        "description_ne",
        "description_en",
        "project__title_ne",
        "project__title_en",
    )
    filter_fields = ("entry_type", "status")
    ordering_fields = ("recorded_on", "amount_npr", "created_at")
    default_ordering = ("-recorded_on", "reference")
    revalidate_tag = "projects"
    revalidate_extra_paths = ("/updates/development",)


class FinanceListAPIView(_FinanceConfig, AdminListCreateAPIView):
    """Project funding, spending and reporting history."""


class FinanceDetailAPIView(_FinanceConfig, AdminDetailAPIView):
    """One financial record."""

    def delete(self, request, *args, **kwargs):
        try:
            return super().delete(request, *args, **kwargs)
        except ProtectedError as exc:
            raise ValidationError(
                "Archive this entry to preserve the receipt and sync history."
            ) from exc


class _UpdateConfig:
    model = ProjectUpdate
    select_related = ("project",)
    serializer_class = ProjectUpdateAdminSerializer
    search_fields = ("title_ne", "title_en", "project__title_ne", "project__title_en")
    filter_fields = ("update_type", "status")
    ordering_fields = ("recorded_on", "progress", "created_at")
    default_ordering = ("-recorded_on", "-created_at")
    revalidate_tag = "projects"
    revalidate_extra_paths = ("/updates/development",)


class ProjectUpdateListAPIView(_UpdateConfig, AdminListCreateAPIView):
    """Dated project updates."""


class ProjectUpdateDetailAPIView(_UpdateConfig, AdminDetailAPIView):
    """One timeline entry."""
