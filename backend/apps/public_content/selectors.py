"""
Read queries for the public site.

Every function starts from ``published()``: a draft, an archived row or one
scheduled for later is never returned, whoever asks.
"""

from __future__ import annotations

from django.db.models import Prefetch, Q, QuerySet
from django.utils import timezone

from apps.public_content.choices import ArchiveKindChoices, RecognitionChoices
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
    TeamMembership,
)


def published_posts(*, kind: str | None = None) -> QuerySet[Post]:
    queryset = Post.objects.published()

    if kind:
        queryset = queryset.filter(kind=kind)

    return queryset.order_by("-is_pinned", "-published_at")


def published_post(slug: str) -> Post | None:
    return Post.objects.published().filter(slug=slug).first()


def published_events(*, when: str | None = None) -> QuerySet[Event]:
    """
    ``upcoming`` includes an event still running today; ``past`` is
    newest first, because last month's festival matters more than one
    from five years ago.
    """

    queryset = Event.objects.published()
    today = timezone.localdate()
    still_on = Q(ends_on__gte=today) | Q(ends_on__isnull=True, starts_on__gte=today)

    if when == "upcoming":
        return queryset.filter(still_on).order_by("starts_on")

    if when == "past":
        return queryset.exclude(still_on).order_by("-starts_on")

    return queryset.order_by("starts_on")


def published_projects(*, stage: str | None = None) -> QuerySet[Project]:
    queryset = Project.objects.published().prefetch_related(
        Prefetch(
            "finance_entries",
            queryset=ProjectFinance.objects.published(),
            to_attr="published_finances",
        ),
        Prefetch(
            "updates",
            queryset=ProjectUpdate.objects.published().filter(
                Q(consent_confirmed=True) | Q(photo_url="", before_url="")
            ),
            to_attr="published_updates",
        ),
    )

    if stage:
        queryset = queryset.filter(stage=stage)

    return queryset.order_by("stage", "-started_on", "-published_at")


def published_archive(
    *, kind: str | None = None, decade: int | None = None
) -> QuerySet[ArchiveItem]:
    """
    The archive proper excludes satellite views unless they are asked for;
    those are shown separately as "Ghormu through time".
    """

    queryset = ArchiveItem.objects.published().filter(consent_confirmed=True)

    if kind:
        queryset = queryset.filter(kind=kind)
    else:
        queryset = queryset.exclude(kind=ArchiveKindChoices.SATELLITE)

    if decade is not None:
        queryset = queryset.filter(year__gte=decade, year__lt=decade + 10)

    return queryset.order_by("year", "created_at")


def published_archive_item(slug: str) -> ArchiveItem | None:
    return (
        ArchiveItem.objects.published()
        .filter(consent_confirmed=True, slug=slug)
        .first()
    )


def published_places(*, category: str | None = None) -> QuerySet[MapPlace]:
    queryset = MapPlace.objects.published()

    if category:
        queryset = queryset.filter(category=category)

    return queryset.order_by("sort_order", "name_ne")


#: More than this and nobody reaches the last one.
MAX_HOME_PHOTOS = 6


def published_home_photos() -> QuerySet[HomePhoto]:
    return (
        HomePhoto.objects.published()
        .exclude(image_url="")
        .order_by("sort_order", "created_at")[:MAX_HOME_PHOTOS]
    )


def published_culture_entries() -> QuerySet[CultureEntry]:
    return CultureEntry.objects.published().order_by("sort_order", "created_at")


# =============================================================================
# People
#
# Everyone's own choice of recognition is enforced here, once, for every
# public page and endpoint:
#
#   named       name, photo, links and a profile page
#   name_only   name in lists and credits, no profile page
#   anonymous   counted as an anonymous contributor, never named
#   private     not shown anywhere
#
# Naming someone also needs consent_confirmed. A draft person, a draft
# contribution or a credit marked not to show is invisible whatever else
# is set.
# =============================================================================

NAMED = (RecognitionChoices.NAMED, RecognitionChoices.NAME_ONLY)


def nameable_people() -> QuerySet[Person]:
    """Published people who agreed to be named."""

    return Person.objects.published().filter(
        consent_confirmed=True, recognition__in=NAMED
    )


def profile_person(slug: str) -> Person | None:
    """A person with a public profile page: named, not name-only."""

    return (
        nameable_people()
        .filter(recognition=RecognitionChoices.NAMED, slug=slug)
        .first()
    )


def public_credits() -> QuerySet[ContributionCredit]:
    """Credits that may appear on the site: named people and anonymous ones."""

    showable = Person.objects.published().filter(
        Q(recognition=RecognitionChoices.ANONYMOUS)
        | Q(recognition__in=NAMED, consent_confirmed=True)
    )

    return (
        ContributionCredit.objects.filter(
            show_publicly=True,
            contribution__in=Contribution.objects.published(),
            person__in=showable,
        )
        .select_related(
            "person",
            "contribution",
            "contribution__category",
            "contribution__archive_item",
        )
        .order_by("-contribution__year", "-contribution__created_at", "sort_order")
    )


def team_memberships() -> QuerySet[TeamMembership]:
    """Every public role of a nameable person, current and former."""

    return (
        TeamMembership.objects.filter(is_public=True, person__in=nameable_people())
        .select_related("person", "department")
        .order_by("department__sort_order", "sort_order", "started_on")
    )


def is_current(membership: TeamMembership) -> bool:
    return membership.ended_on is None or membership.ended_on >= timezone.localdate()


def contribution_categories() -> QuerySet[ContributionCategory]:
    return ContributionCategory.objects.all()


def archive_credits(item: ArchiveItem) -> QuerySet[ContributionCredit]:
    """Who to thank under one archive item: named people only."""

    return public_credits().filter(
        contribution__archive_item=item, person__recognition__in=NAMED
    )
