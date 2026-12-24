from uuid import uuid4

import pytest

from apps.communities.models import (
    Ceremony,
    Community,
    Contribution,
    Family,
    FamilyPerson,
    HouseholdChange,
)

pytestmark = pytest.mark.django_db
tree = "/api/v1/communities/ghale/tree/"
url = tree + "changes/"


@pytest.fixture
def register(api_client, user):
    group = Community.objects.get(slug="ghale")
    group.administrators.add(user)
    api_client.force_authenticate(user)
    root = Family.objects.create(community=group, code="GH001", representative="Maya")
    a, b = [
        FamilyPerson.objects.create(family=root, name=name, edited_by=user)
        for name in ["Maya", "Dawa"]
    ]
    b.parents.add(a)
    payload = {
        "owner": str(user.pk),
        "submission_id": str(uuid4()),
        "family": root.pk,
        "revision": 0,
        "roster": {str(a.pk): 1, str(b.pk): 1},
        "representative": str(a.pk),
        "moving": [str(b.pk)],
        "branch_head": str(b.pk),
        "reason": "Separate homes",
    }
    return root, a, b, payload


def test_branch_retry_and_history(register, api_client, user):
    root, a, b, payload = register
    Family.objects.create(
        community=root.community, code="GH001-2", parent=root, representative="Someone"
    )
    event = Ceremony.objects.create(
        host=root, kind="other", recipient="Test", date="2026-01-01"
    )
    payment = Contribution.objects.create(
        ceremony=event, family=root, amount=500, contributor=b.name, recorded_by=user
    )
    response = api_client.post(url, payload, format="json")
    assert response.status_code == 200, response.content
    assert api_client.post(url, payload, format="json").json() == response.json()
    assert (
        api_client.post(
            url, {**payload, "reason": "Changed"}, format="json"
        ).status_code
        == 400
    )
    b.refresh_from_db()
    root.refresh_from_db()
    payment.refresh_from_db()
    assert b.family.code == "GH001-3" and b.family.parent == root
    assert b.family.representative_person == b and root.representative_person == a
    assert b.revision == 2 and b.parents.get() == a and payment.family == root
    snapshot = api_client.get(tree)
    assert "no-store" in snapshot["Cache-Control"]
    assert snapshot.json()["changes"] == [response.json()]
    assert response.json()["moved"] == ["Dawa"]


def test_succession(register, api_client):
    root, a, b, payload = register
    payload.update(representative=str(b.pk), moving=[], branch_head=None)
    assert api_client.post(url, payload, format="json").status_code == 200
    root.refresh_from_db()
    assert root.representative == "Dawa" and root.revision == 1
    assert HouseholdChange.objects.get().previous == "Maya"
    assert (
        api_client.post(
            url,
            {**payload, "submission_id": str(uuid4()), "representative": str(a.pk)},
            format="json",
        ).status_code
        == 400
    )
    other = Family.objects.create(
        community=root.community, code="GH002", representative="Other"
    )
    row = next(p for p in api_client.get(tree).json()["people"] if p["id"] == str(b.pk))
    row.update(owner=payload["owner"], family=other.pk)
    assert api_client.post(tree, row, format="json").status_code == 400


def test_scope_and_stale(register, api_client, other_user):
    root, a, b, payload = register
    foreign = Community.objects.create(slug="test", code_prefix="TT", name="Other")
    family = Family.objects.create(
        community=foreign, code="TT001", representative="Other"
    )
    outsider = FamilyPerson.objects.create(
        family=family, name="Foreign", edited_by=other_user
    )
    for changes in [
        {"moving": [str(outsider.pk)], "branch_head": str(outsider.pk)},
        {"representative": str(b.pk)},
        {"branch_head": None},
        {"roster": {}},
        {"moving": [str(b.pk)] * 2},
    ]:
        assert (
            api_client.post(url, {**payload, **changes}, format="json").status_code
            == 400
        )
    assert (
        api_client.post(
            url, {**payload, "owner": str(other_user.pk)}, format="json"
        ).status_code
        == 403
    )
    api_client.force_authenticate(other_user)
    assert api_client.post(url, payload, format="json").status_code in (403, 404)
    assert not HouseholdChange.objects.exists()
    assert Family.objects.count() == 2
