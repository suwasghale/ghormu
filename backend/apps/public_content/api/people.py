"""
Public reads for the team and contributor pages.

Each endpoint returns a whole page's data in one response: the lists are
small, and grouping them here keeps the visibility rules (selectors) and
the shape of what a visitor sees in one place. Everything goes through
``selectors``; nothing here decides who may be named.
"""

from __future__ import annotations

from collections import OrderedDict

from drf_spectacular.utils import OpenApiParameter, extend_schema

from apps.public_content import selectors
from apps.public_content.choices import RecognitionChoices
from apps.public_content.models import (
    ArchiveItem,
    ContributionCredit,
    Person,
    TeamMembership,
)
from core.api.public import PublicContentAPIView
from core.api.responses import SuccessResponse
from core.exceptions import NotFound
from core.i18n import localized


def person_ref(person: Person, language: str) -> dict:
    """How a person appears in a list or a credit line."""

    named = person.recognition == RecognitionChoices.NAMED
    return {
        "name": localized(person, "name", language=language),
        "kind": person.kind,
        # Only someone with a profile page shows a photo and gets a link.
        "slug": person.slug if named else "",
        "photo_url": person.photo_url if named else "",
    }


def membership(item: TeamMembership, language: str) -> dict:
    return {
        "person": person_ref(item.person, language),
        "department": localized(item.department, "name", language=language),
        "title": localized(item, "title", language=language),
        "duties": localized(item, "duties", language=language),
        "started_on": item.started_on.isoformat(),
        "ended_on": item.ended_on.isoformat() if item.ended_on else None,
    }


def archive_ref(item: ArchiveItem | None, language: str) -> dict | None:
    # Only an item the public can open is linked.
    if item is None or item.status != "published" or not item.consent_confirmed:
        return None
    if selectors.published_archive_item(item.slug) is None:
        return None
    return {
        "slug": item.slug,
        "title": localized(item, "title", language=language),
        "image_url": item.image_url,
    }


class TeamAPIView(PublicContentAPIView):
    """The team page: current members by department, then former members."""

    @extend_schema(parameters=[PublicContentAPIView.language_parameter()])
    def get(self, request, *args, **kwargs):
        language = self.language
        departments: OrderedDict[str, dict] = OrderedDict()
        former = []

        for item in selectors.team_memberships():
            if not selectors.is_current(item):
                former.append(membership(item, language))
                continue
            group = departments.setdefault(
                item.department.slug,
                {
                    "slug": item.department.slug,
                    "name": localized(item.department, "name", language=language),
                    "members": [],
                },
            )
            group["members"].append(membership(item, language))

        return SuccessResponse.ok(
            data={"departments": list(departments.values()), "former": former}
        )


class ContributorListAPIView(PublicContentAPIView):
    """Everyone thanked, grouped by person, with the kinds of help they gave."""

    @extend_schema(
        parameters=[
            PublicContentAPIView.language_parameter(),
            OpenApiParameter("category", str, description="A category slug."),
        ]
    )
    def get(self, request, *args, **kwargs):
        language = self.language
        wanted = request.query_params.get("category", "")
        credits = list(selectors.public_credits())

        # Every category with how many public contributions it has, so the
        # filter can hide the empty ones.
        counts: dict[str, set] = {}
        for credit in credits:
            counts.setdefault(credit.contribution.category.slug, set()).add(
                credit.contribution_id
            )
        categories = [
            {
                "slug": category.slug,
                "name": localized(category, "name", language=language),
                "count": len(counts[category.slug]),
            }
            for category in selectors.contribution_categories()
            if category.slug in counts
        ]

        if wanted:
            credits = [
                credit
                for credit in credits
                if credit.contribution.category.slug == wanted
            ]

        people: OrderedDict[str, dict] = OrderedDict()
        anonymous = set()
        for credit in credits:
            person = credit.person
            if person.recognition == RecognitionChoices.ANONYMOUS:
                anonymous.add(person.pk)
                continue
            entry = people.setdefault(
                str(person.pk),
                {
                    "person": person_ref(person, language),
                    "categories": OrderedDict(),
                    "contributions": set(),
                    "since": None,
                },
            )
            category = credit.contribution.category
            entry["categories"][category.slug] = localized(
                category, "name", language=language
            )
            entry["contributions"].add(credit.contribution_id)
            year = credit.contribution.year
            if year and (entry["since"] is None or year < entry["since"]):
                entry["since"] = year

        contributors = [
            {
                "person": entry["person"],
                "categories": [
                    {"slug": slug, "name": name}
                    for slug, name in entry["categories"].items()
                ],
                "count": len(entry["contributions"]),
                "since": entry["since"],
            }
            for entry in people.values()
        ]
        contributors.sort(key=lambda row: (row["person"]["name"] or "").casefold())

        return SuccessResponse.ok(
            data={
                "categories": categories,
                "contributors": contributors,
                "anonymous": len(anonymous),
            }
        )


class ContributorDetailAPIView(PublicContentAPIView):
    """One person's page: who they are, their roles, what they gave."""

    @extend_schema(parameters=[PublicContentAPIView.language_parameter()])
    def get(self, request, slug: str, *args, **kwargs):
        person = selectors.profile_person(slug)
        if person is None:
            raise NotFound("Contributor not found.")

        language = self.language
        credits: list[ContributionCredit] = list(
            selectors.public_credits().filter(person=person)
        )
        roles = [
            membership(item, language)
            for item in selectors.team_memberships().filter(person=person)
        ]

        contributions = [
            {
                "title": localized(credit.contribution, "title", language=language),
                "description": localized(
                    credit.contribution, "description", language=language
                ),
                "category": {
                    "slug": credit.contribution.category.slug,
                    "name": localized(
                        credit.contribution.category, "name", language=language
                    ),
                },
                "year": credit.contribution.year,
                "date_label": localized(
                    credit.contribution, "date_label", language=language
                ),
                "role": credit.role,
                "archive_item": archive_ref(credit.contribution.archive_item, language),
            }
            for credit in credits
        ]

        totals: OrderedDict[str, dict] = OrderedDict()
        for row in contributions:
            total = totals.setdefault(
                row["category"]["slug"], {**row["category"], "count": 0}
            )
            total["count"] += 1

        return SuccessResponse.ok(
            data={
                "person": {
                    **person_ref(person, language),
                    "bio": localized(person, "bio", language=language),
                    "website_url": person.website_url,
                    "facebook_url": person.facebook_url,
                    "youtube_url": person.youtube_url,
                },
                "roles": roles,
                "contributions": contributions,
                "totals": list(totals.values()),
            }
        )
