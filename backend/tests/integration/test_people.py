"""
The team and contributor pages: who is shown, how they asked to be shown,
and who can edit them.

Everyone chooses how they are acknowledged (named with a profile, name
only, anonymous, private), and naming someone needs their permission. These
tests pin that every public endpoint honours that choice.
"""

from __future__ import annotations

from datetime import date, timedelta

import pytest
from django.utils import timezone

from apps.public_content.models import (
    ArchiveItem,
    Contribution,
    ContributionCategory,
    ContributionCredit,
    Person,
    TeamDepartment,
    TeamMembership,
)
from tests.factories import StaffUserFactory, UserFactory

pytestmark = pytest.mark.django_db

PUBLISHED = {"status": "published"}


def person(name_en, recognition="named", consent=True, status="published", **extra):
    return Person.objects.create(
        name_ne=f"{name_en} (ने)",
        name_en=name_en,
        recognition=recognition,
        consent_confirmed=consent,
        status=status,
        **extra,
    )


def department(slug):
    # The migration already created the standard departments.
    return TeamDepartment.objects.get(slug=slug)


def category(slug):
    return ContributionCategory.objects.get(slug=slug)


def contribution(title_en, category_slug="photography", status="published", **extra):
    return Contribution.objects.create(
        title_ne=f"{title_en} (ने)",
        title_en=title_en,
        category=category(category_slug),
        status=status,
        **extra,
    )


def credit(item, who, role="contributor", **extra):
    return ContributionCredit.objects.create(
        contribution=item, person=who, role=role, **extra
    )


def get(api_client, path):
    response = api_client.get(f"/api/v1/content/{path}")
    assert response.status_code == 200, response.content
    return response.data["data"]


# =============================================================================
# The team page
# =============================================================================


def test_one_person_can_hold_several_roles_and_former_roles_are_kept(api_client):
    suwas = person("Suwas")
    TeamMembership.objects.create(
        person=suwas,
        department=department("founding"),
        title_ne="संस्थापक",
        title_en="Founder",
        started_on=date(2026, 10, 17),
    )
    TeamMembership.objects.create(
        person=suwas,
        department=department("media"),
        title_ne="फोटो",
        title_en="Photography",
        started_on=date(2026, 10, 17),
    )
    TeamMembership.objects.create(
        person=suwas,
        department=department("content"),
        title_ne="सम्पादक",
        title_en="Editor",
        started_on=date(2026, 1, 1),
        ended_on=timezone.localdate() - timedelta(days=1),
    )

    team = get(api_client, "team/?lang=en")

    assert [group["slug"] for group in team["departments"]] == ["founding", "media"]
    assert team["departments"][0]["members"][0]["title"] == "Founder"
    assert [row["title"] for row in team["former"]] == ["Editor"]


def test_the_team_page_shows_no_empty_department_and_no_one_unnamed(api_client):
    for who in (
        person("No consent", consent=False, status="draft"),
        person("Draft", status="draft"),
        person("Name only", recognition="name_only"),
        person("Anonymous", recognition="anonymous", consent=False),
        person("Private", recognition="private"),
    ):
        TeamMembership.objects.create(
            person=who,
            department=department("management"),
            title_ne="क",
            started_on=date(2026, 1, 1),
        )
    hidden = person("Hidden role")
    TeamMembership.objects.create(
        person=hidden,
        department=department("advisors"),
        title_ne="क",
        started_on=date(2026, 1, 1),
        is_public=False,
    )

    team = get(api_client, "team/?lang=en")

    # Only the name-only person is shown, without a profile link or photo.
    assert [group["slug"] for group in team["departments"]] == ["management"]
    members = team["departments"][0]["members"]
    assert [member["person"]["name"] for member in members] == ["Name only"]
    assert members[0]["person"]["slug"] == ""


# =============================================================================
# The contributors page
# =============================================================================


def test_contributors_are_grouped_with_their_kinds_of_help(api_client):
    maya = person("Maya")
    photos = contribution("Old photos", "photography", year=2026)
    song = contribution("A song", "audio", year=2025)
    credit(photos, maya, "donor")
    credit(song, maya, "performer")

    data = get(api_client, "contributors/?lang=en")

    [row] = data["contributors"]
    assert row["person"]["name"] == "Maya"
    assert row["person"]["slug"] == maya.slug
    assert {cat["slug"] for cat in row["categories"]} == {"photography", "audio"}
    assert row["count"] == 2
    assert row["since"] == 2025
    assert {cat["slug"]: cat["count"] for cat in data["categories"]} == {
        "photography": 1,
        "audio": 1,
    }


def test_anonymous_contributors_are_counted_never_named_and_private_ones_not_at_all(
    api_client,
):
    item = contribution("Family photos")
    credit(item, person("Anon", recognition="anonymous", consent=False))
    credit(item, person("Private", recognition="private"))
    credit(item, person("Shown"))

    data = get(api_client, "contributors/?lang=en")

    assert [row["person"]["name"] for row in data["contributors"]] == ["Shown"]
    assert data["anonymous"] == 1
    assert "Anon" not in str(data) and "Private" not in str(data)


def test_unpublished_or_hidden_credits_are_not_shown(api_client):
    who = person("Ram")
    credit(contribution("Draft gift", status="draft"), who)
    credit(contribution("Hidden credit"), who, show_publicly=False)

    assert get(api_client, "contributors/?lang=en")["contributors"] == []


def test_the_contributor_list_filters_by_category(api_client):
    credit(contribution("Photos", "photography"), person("Photographer"))
    credit(contribution("Story", "oral-history"), person("Storyteller"))

    data = get(api_client, "contributors/?category=oral-history&lang=en")

    assert [row["person"]["name"] for row in data["contributors"]] == ["Storyteller"]
    # The category list still shows every category that has contributions.
    assert {cat["slug"] for cat in data["categories"]} == {
        "photography",
        "oral-history",
    }


# =============================================================================
# Profiles
# =============================================================================


def test_a_profile_shows_team_roles_and_contributions_of_the_same_person(api_client):
    suwas = person("Suwas", bio_en="Started the website.")
    TeamMembership.objects.create(
        person=suwas,
        department=department("founding"),
        title_ne="संस्थापक",
        title_en="Founder",
        started_on=date(2026, 10, 17),
    )
    credit(
        contribution("Village photographs", "photography", year=2026),
        suwas,
        "photographer",
    )

    data = get(api_client, f"contributors/{suwas.slug}/?lang=en")

    assert data["person"]["bio"] == "Started the website."
    assert [role["title"] for role in data["roles"]] == ["Founder"]
    assert data["contributions"][0]["role"] == "photographer"
    assert data["totals"] == [
        {"slug": "photography", "name": "Photographs", "count": 1}
    ]


@pytest.mark.parametrize(
    "kwargs",
    [
        {"recognition": "name_only"},
        {"recognition": "anonymous", "consent": False},
        {"recognition": "private"},
        {"status": "draft"},
        {"consent": False, "status": "draft"},
    ],
)
def test_only_a_named_published_person_has_a_profile(api_client, kwargs):
    who = person("Someone", **kwargs)

    assert (
        api_client.get(f"/api/v1/content/contributors/{who.slug}/").status_code == 404
    )


# =============================================================================
# Credits on archive items
# =============================================================================


def test_an_archive_item_credits_several_people_as_they_agreed(api_client):
    item = ArchiveItem.objects.create(
        title_ne="पुरानो तस्बिर",
        title_en="Old photo",
        consent_confirmed=True,
        **PUBLISHED,
    )
    gift = contribution("The photo", archive_item=item)
    credit(gift, person("Photographer"), "photographer")
    credit(gift, person("Family", recognition="name_only"), "donor")
    credit(gift, person("Quiet", recognition="anonymous", consent=False), "owner")

    data = get(api_client, f"archive/{item.slug}/?lang=en")

    credits = {row["person"]["name"]: row for row in data["contributors"]}
    assert set(credits) == {"Photographer", "Family"}
    assert credits["Photographer"]["role"] == "photographer"
    assert credits["Photographer"]["person"]["slug"]
    assert credits["Family"]["person"]["slug"] == ""


def test_a_profile_links_only_archive_items_the_public_can_open(api_client):
    who = person("Giver")
    hidden = ArchiveItem.objects.create(
        title_ne="क", title_en="No consent", status="published"
    )
    credit(contribution("Gift", archive_item=hidden), who)

    data = get(api_client, f"contributors/{who.slug}/?lang=en")

    assert data["contributions"][0]["archive_item"] is None


# =============================================================================
# Editing
# =============================================================================


@pytest.mark.parametrize(
    "resource",
    [
        "people",
        "team-departments",
        "memberships",
        "contribution-categories",
        "contributions",
        "credits",
    ],
)
def test_people_admin_is_staff_only(api_client, resource):
    url = f"/api/v1/admin/{resource}/"

    assert api_client.get(url).status_code == 401

    api_client.force_authenticate(UserFactory())
    assert api_client.get(url).status_code == 403

    api_client.force_authenticate(StaffUserFactory())
    assert api_client.get(url).status_code == 200


def test_a_named_person_cannot_be_published_without_permission(api_client):
    api_client.force_authenticate(StaffUserFactory())

    response = api_client.post(
        "/api/v1/admin/people/",
        {"name_ne": "क", "name_en": "Someone", "status": "published"},
        format="json",
    )

    assert response.status_code == 400
    assert "consent_confirmed" in response.data["errors"]


def test_staff_can_add_a_team_member_and_the_table_shows_names(api_client):
    api_client.force_authenticate(StaffUserFactory())
    who = person("Suwas")

    response = api_client.post(
        "/api/v1/admin/memberships/",
        {
            "person": str(who.pk),
            "department": str(department("founding").pk),
            "title_ne": "संस्थापक",
            "started_on": "2026-10-17",
        },
        format="json",
    )

    assert response.status_code == 201, response.content
    assert response.data["data"]["person_label"] == "Suwas (ने) · Suwas"
    assert "संस्थापक" in str(response.data["data"])


def test_a_role_cannot_end_before_it_starts(api_client):
    api_client.force_authenticate(StaffUserFactory())

    response = api_client.post(
        "/api/v1/admin/memberships/",
        {
            "person": str(person("A").pk),
            "department": str(department("founding").pk),
            "title_ne": "क",
            "started_on": "2026-10-17",
            "ended_on": "2026-01-01",
        },
        format="json",
    )

    assert response.status_code == 400
    assert "ended_on" in response.data["errors"]


def test_the_standard_departments_and_categories_exist(api_client):
    assert TeamDepartment.objects.count() == 7
    assert ContributionCategory.objects.count() == 15
    assert department("founding").name_ne == "परिकल्पना तथा विकास"
