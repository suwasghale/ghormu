from uuid import uuid4

import pytest

from apps.communities.models import Community, Family, HouseholdContact, ResidenceChange

pytestmark = pytest.mark.django_db
base = "/api/v1/communities/ghale/"
path = base + "tree/contacts/"


@pytest.fixture
def register(api_client, user):
    group = Community.objects.get(slug="ghale")
    group.administrators.add(user)
    api_client.force_authenticate(user)
    family = Family.objects.create(
        community=group, code="GH001", representative="Householder"
    )
    data = {
        "owner": str(user.pk),
        "family": family.pk,
        "revision": 0,
        "submission_id": str(uuid4()),
        "residence": "ghormu",
        "place": "",
        "recipient": "Child",
        "email": "example@example.org",
        "phone": "+977 981-234-5678",
        "backup_name": "Sibling",
        "backup_phone": "9800000000",
        "backup_email": "",
        "channel": "email",
        "notice_language": "ne",
    }

    def send(**values):
        return api_client.post(path, {**data, **values}, format="json")

    return family, send


def test_retry_conflict_privacy_and_move(register, api_client):
    family, send = register
    result = send()
    assert result.status_code == 200, result.content
    assert result.json()["phone"] == "+9779812345678"
    assert send().json() == result.json()
    assert send(recipient="Different").status_code == 400
    assert send(submission_id=str(uuid4())).status_code == 400
    assert (
        send(submission_id=str(uuid4()), revision=1, notice_language="en").status_code
        == 200
    )
    assert ResidenceChange.objects.count() == 1
    moved = send(
        submission_id=str(uuid4()),
        revision=2,
        residence="other",
        place="Example town",
        channel="manual",
        recipient="",
        phone="",
        email="",
        backup_name="",
        backup_phone="",
    )
    assert moved.status_code == 200
    assert moved.json()["revision"] == 3
    assert send().status_code == 400
    snapshot = api_client.get(base + "tree/")
    assert "no-store" in snapshot["Cache-Control"]
    assert snapshot.json()["contacts"] == [moved.json()]
    assert [r["residence"] for r in snapshot.json()["residences"]] == [
        "other",
        "ghormu",
    ]
    assert b"example@example.org" not in snapshot.content
    family.refresh_from_db()
    assert family.representative == "Householder" and family.code == "GH001"
    assert HouseholdContact.objects.count() == 1


def test_validation_and_access(register, api_client, other_user):
    family, send = register
    for changes in [
        {"residence": "other"},
        {"channel": "email", "email": ""},
        {"channel": "phone", "phone": ""},
        {"email": "bad"},
        {"phone": "1"},
        {"recipient": ""},
        {"backup_phone": ""},
        {"notice_language": "xx"},
    ]:
        assert send(**changes).status_code == 400
    group = Community.objects.create(name="Other", slug="other", code_prefix="OT")
    outside = Family.objects.create(
        community=group, code="OT001", representative="Other"
    )
    assert send(family=outside.pk).status_code == 404
    assert send(owner=str(other_user.pk)).status_code == 403
    assert not HouseholdContact.objects.exists()
    assert send().status_code == 200
    for url in ("history/", "families/"):
        response = api_client.get(base + url)
        assert response.status_code == 200
        assert (
            b"example@example.org" not in response.content
            and b"9800000000" not in response.content
        )
    api_client.force_authenticate(other_user)
    assert send().status_code == 404
    assert api_client.get(base + "tree/").status_code == 404


def test_collector_names_are_explicit_and_preserved_by_older_clients(register):
    _, send = register
    for bad in ("9812345678", "name@example.org"):
        assert send(collection_names=bad).status_code == 400
    assert send(collection_names="माया, Dawa").json()["collection_names"] == "माया,Dawa"
    legacy = send(revision=1, submission_id=str(uuid4()))
    assert legacy.json()["collection_names"] == "माया,Dawa"
    cleared = send(revision=2, submission_id=str(uuid4()), collection_names="")
    assert cleared.json()["collection_names"] == ""
