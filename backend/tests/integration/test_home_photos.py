"""
The photographs at the top of the home page, chosen in the admin.
"""

from __future__ import annotations

from datetime import timedelta

import pytest
from django.utils import timezone

from apps.public_content.models import HomePhoto
from apps.public_content.selectors import MAX_HOME_PHOTOS
from tests.factories import StaffUserFactory, UserFactory

pytestmark = pytest.mark.django_db

ADMIN = "/api/v1/admin/home-photos/"
PUBLIC = "/api/v1/content/home-photos/"

PHOTO = {
    "image_url": "/api/media/uploads/2026/12/village.webp",
    "alt_ne": "घोर्मु गाउँ",
    "alt_en": "Ghormu village",
    "credit": "Somebody",
    "status": "published",
}


def shown(client, **query):
    return client.get(PUBLIC, query).json()["data"]["results"]


def test_a_published_photo_reaches_the_home_page(api_client):
    api_client.force_authenticate(StaffUserFactory())
    assert api_client.post(ADMIN, PHOTO, format="json").status_code == 201
    api_client.force_authenticate(None)

    assert [row["alt"] for row in shown(api_client, lang="ne")] == ["घोर्मु गाउँ"]
    row = shown(api_client, lang="en")[0]
    assert (row["alt"], row["credit"], row["image_url"]) == (
        "Ghormu village",
        "Somebody",
        PHOTO["image_url"],
    )


def test_only_published_photos_are_shown_lowest_order_first(api_client):
    for order, name in ((2, "second"), (1, "first")):
        HomePhoto.objects.create(**{**PHOTO, "alt_ne": name, "sort_order": order})
    HomePhoto.objects.create(**{**PHOTO, "alt_ne": "draft", "status": "draft"})
    HomePhoto.objects.create(
        **{**PHOTO, "alt_ne": "later"}, published_at=timezone.now() + timedelta(days=1)
    )

    assert [row["alt"] for row in shown(api_client, lang="ne")] == ["first", "second"]


def test_the_home_page_never_gets_more_than_it_can_show(api_client):
    for _ in range(MAX_HOME_PHOTOS + 2):
        HomePhoto.objects.create(**PHOTO)

    assert len(shown(api_client)) == MAX_HOME_PHOTOS


@pytest.mark.parametrize("missing", ["image_url", "alt_ne", "credit"])
def test_a_photo_needs_its_picture_description_and_credit(api_client, missing):
    api_client.force_authenticate(StaffUserFactory())
    response = api_client.post(ADMIN, {**PHOTO, missing: ""}, format="json")

    assert response.status_code == 400
    assert not HomePhoto.objects.exists()


def test_only_staff_can_change_the_home_page(api_client):
    assert api_client.post(ADMIN, PHOTO, format="json").status_code == 401
    api_client.force_authenticate(UserFactory())
    assert api_client.post(ADMIN, PHOTO, format="json").status_code == 403
