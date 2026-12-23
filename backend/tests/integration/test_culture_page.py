"""
The lists on the Customs and festivals page, edited in the admin.
"""

from __future__ import annotations

import pytest

from apps.public_content.models import CultureEntry
from tests.factories import StaffUserFactory, UserFactory

pytestmark = pytest.mark.django_db

ADMIN = "/api/v1/admin/culture/"
PUBLIC = "/api/v1/content/culture/"


def shown(client, section, lang="en"):
    rows = client.get(PUBLIC, {"lang": lang, "page_size": 60}).json()["data"]["results"]
    return [row for row in rows if row["section"] == section]


def test_every_list_on_the_page_starts_filled(api_client):
    for section in ("community", "festival", "ceremony", "heritage"):
        assert shown(api_client, section)


def test_the_village_ceremonies_are_there_in_order(api_client):
    ceremonies = shown(api_client, "ceremony")

    assert [row["name"] for row in ceremonies] == [
        "Nwaran",
        "Chhewar",
        "Marriage",
        "Gufa Basne",
        "Mit and Mitini",
        "Death rites",
    ]
    assert ceremonies[3]["name_tamang"] == "Chham Tipala"
    assert "only for Lamas" in ceremonies[3]["description"]


def test_a_festival_can_be_added_edited_and_removed(api_client):
    api_client.force_authenticate(StaffUserFactory())
    festival = {
        "section": "festival",
        "name_ne": "नयाँ चाड",
        "description_ne": "विवरण",
        "sort_order": 1,
        "status": "published",
    }
    created = api_client.post(ADMIN, festival, format="json")
    assert created.status_code == 201
    assert shown(api_client, "festival", "ne")[0]["name"] == "नयाँ चाड"

    entry = CultureEntry.objects.get(name_ne="नयाँ चाड")
    url = f"{ADMIN}{entry.pk}/"
    change = {"description_ne": "फेरिएको विवरण"}
    assert api_client.patch(url, change, format="json").status_code == 200
    assert shown(api_client, "festival", "ne")[0]["description"] == "फेरिएको विवरण"

    assert api_client.delete(url).status_code in (200, 204)
    names = [row["name"] for row in shown(api_client, "festival", "ne")]
    assert "नयाँ चाड" not in names


def test_drafts_stay_hidden(api_client):
    CultureEntry.objects.filter(section="festival").update(status="draft")

    assert shown(api_client, "festival") == []


def test_the_section_must_be_one_of_the_lists(api_client):
    api_client.force_authenticate(StaffUserFactory())
    row = {"section": "sports", "name_ne": "नयाँ", "description_ne": "विवरण"}

    assert api_client.post(ADMIN, row, format="json").status_code == 400


def test_only_staff_can_edit(api_client):
    row = {"section": "festival", "name_ne": "नयाँ", "description_ne": "विवरण"}
    assert api_client.post(ADMIN, row, format="json").status_code == 401
    api_client.force_authenticate(UserFactory())
    assert api_client.post(ADMIN, row, format="json").status_code == 403
