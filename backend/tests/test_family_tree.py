from uuid import uuid4

import pytest

from apps.communities.models import Community, Family, FamilyPerson

pytestmark = pytest.mark.django_db
tree = "/api/v1/communities/ghale/tree/"


@pytest.fixture
def register(api_client, user, other_user):
    group = Community.objects.get(slug="ghale")
    group.administrators.add(user)
    root = Family.objects.create(community=group, code="GH001", representative="Root")
    branch = Family.objects.create(
        community=group, code="GH001-1", representative="Branch", parent=root
    )
    other = Community.objects.create(slug="gongba", code_prefix="GO", name="Gongba")
    other.administrators.add(other_user)
    foreign = Family.objects.create(
        community=other, code="GO001", representative="Hidden"
    )
    api_client.force_authenticate(user)

    def post(**values):
        payload = {
            "owner": str(user.pk),
            "id": str(uuid4()),
            "revision": 0,
            "family": root.pk,
            "name": "Member",
            "birth_year": None,
            "parents": [],
            "partners": [],
        }
        return api_client.post(tree, {**payload, **values}, format="json")

    return post, root, branch, foreign


def test_tree_access_and_retry(api_client, user, other_user, register):
    post, root, branch, foreign = register
    result = api_client.get(tree)
    assert "no-store" in result["Cache-Control"]
    assert result.json()["people"] == []
    assert [f["id"] for f in result.json()["families"]] == [root.pk, branch.pk]
    outsider = FamilyPerson.objects.create(
        family=foreign, name="Private", edited_by=other_user
    )
    assert post(family=foreign.pk).status_code == 404
    assert post(parents=[str(outsider.pk)]).status_code == 400
    assert post(partners=[str(outsider.pk)]).status_code == 400
    assert post(owner=str(other_user.pk)).status_code == 403
    key = str(uuid4())
    first = post(id=key)
    assert first.status_code == 200, first.data
    assert post(id=key).json() == first.json()
    assert post(id=key, name="Overwrite").status_code == 400
    assert b"Private" not in api_client.get(tree).content
    api_client.force_authenticate(other_user)
    assert api_client.get(tree).status_code == 404
    assert post().status_code == 404
    api_client.force_authenticate(None)
    assert api_client.get(tree).status_code == 401
    root.community.administrators.remove(user)
    api_client.force_authenticate(user)
    assert post().status_code == 404


def test_generations_and_partners(api_client, register):
    post, _, branch, _ = register
    a = post(name="Maya", birth_year=1942).json()
    b = post(name="Lal", partners=[a["id"]]).json()
    c = post(name="Sonam", family=branch.pk, parents=[a["id"], b["id"]]).json()
    d = post(name="Child", birth_year=2000, parents=[c["id"]]).json()
    people = {p["id"]: p for p in api_client.get(tree).json()["people"]}
    assert people[a["id"]]["partners"] == [b["id"]]
    assert people[a["id"]]["revision"] == 2
    assert post(**{**a, "name": "Stale"}).status_code == 400
    for invalid in [
        {"parents": [d["id"]]},
        {"partners": [d["id"]]},
        {"parents": [a["id"]]},
        {"birth_year": 2001},
    ]:
        assert post(**{**people[a["id"]], **invalid}).status_code == 400
    assert post(parents=[a["id"], a["id"]]).status_code == 400
    assert post(**{**c, "birth_year": 1930}).status_code == 400
    assert post(**{**b, "partners": []}).status_code == 200
    assert not FamilyPerson.objects.get(pk=a["id"]).partners.exists()
    assert post(**{**c, "name": "Corrected"}).json()["revision"] == 2
    assert FamilyPerson.objects.count() == 4
