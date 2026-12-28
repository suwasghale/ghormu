from uuid import uuid4

import pytest

from apps.communities.invitations import active_households
from apps.communities.models import (
    AncestralBranch,
    Community,
    Family,
    FamilyPerson,
    HouseholdContact,
    ResidenceChange,
)

pytestmark = pytest.mark.django_db
url = "/api/v1/communities/ghale/tree/import/"


def row(ref, role="main", parent=""):
    return {
        "registration_id": str(uuid4()),
        "ref": ref,
        "branch": 1,
        "representative": "House " + ref,
        "role": role,
        "parent": parent,
        "married": True,
        "separated": True,
        "area": "ghormu",
        "place": "",
    }


@pytest.fixture
def batch(api_client, user):
    community = Community.objects.get(slug="ghale")
    community.administrators.add(user)
    api_client.force_authenticate(user)
    AncestralBranch.objects.create(
        community=community, number=1, clan="Example", name="East"
    )
    return {
        "owner": str(user.pk),
        "rows": [row("B", "bhanji", "A"), row("A", "cheli"), row("C", "daughter", "B")],
    }


def test_bilingual_registration_and_cross_script_duplicate(api_client, batch):
    batch["rows"] = [dict(row("A"), representative="Suwas", alternate_name="सुवास")]
    assert api_client.post(url, batch, format="json").status_code == 200
    person = FamilyPerson.objects.get()
    assert person.name == person.family.representative == "Suwas"
    assert person.alternate_name == person.family.alternate_name == "सुवास"
    home = api_client.get("/api/v1/communities/ghale/families/").json()[0]
    assert home["alternate_name"] == "सुवास"
    assert "सुवास" in home["members"]
    batch["rows"] = [dict(row("B"), representative="सुवास")]
    assert api_client.post(url, batch, format="json").status_code == 400
    assert Family.objects.count() == 1

    change = {
        "owner": batch["owner"],
        "id": str(person.pk),
        "revision": person.revision,
        "family": person.family_id,
        "name": person.name,
        "alternate_name": "सुवाश",
        "birth_year": None,
        "parents": [],
        "partners": [],
    }
    tree = "/api/v1/communities/ghale/tree/"
    first = api_client.post(tree, change, format="json")
    assert first.status_code == 200
    assert api_client.post(tree, change, format="json").json() == first.json()
    person.refresh_from_db()
    assert person.alternate_name == person.family.alternate_name == "सुवाश"
    assert person.family.code == home["code"]


def test_register_descendant_of_existing_cheli(api_client, batch):
    assert api_client.post(url, batch, format="json").status_code == 200
    mother = FamilyPerson.objects.get(role="cheli")
    child = dict(row("D", "bhanja"), existing_parent=str(mother.pk))
    batch["rows"] = [child]
    branch = AncestralBranch.objects.create(
        community=mother.family.community, number=2, clan="Example", name="West"
    )
    for change in [
        {"branch": branch.number},
        {"existing_parent": str(uuid4())},
        {"role": "son"},
        {"role": "main"},
        {"parent": "D"},
        {"separated": False},
        {"married": False},
    ]:
        invalid = {**batch, "rows": [child | change]}
        assert api_client.post(url, invalid, format="json").status_code == 400
        assert Family.objects.count() == 3
    assert api_client.post(url, batch, format="json").status_code == 200
    person = FamilyPerson.objects.get(role="bhanja")
    assert person.parents.get() == person.lineage_parent == mother
    assert person.family.code == "GH-01-04"


def test_batch_links_representatives_and_rejects_replays(api_client, batch):
    result = api_client.post(url, batch, format="json")
    assert result.status_code == 200, result.content
    assert [x["code"] for x in result.json()] == ["GH-01-01", "GH-01-02", "GH-01-03"]
    child = FamilyPerson.objects.get(role="daughter")
    assert child.parents.get() == child.lineage_parent
    assert child.lineage_parent.parents.get().role == "cheli"
    assert child.family.representative_person == child
    assert child.participation == "optional"
    assert len(active_households(child.family.community_id)) == 2
    assert (
        HouseholdContact.objects.filter(channel="manual").count()
        == ResidenceChange.objects.count()
        == 3
    )
    assert api_client.post(url, batch, format="json").status_code == 400
    assert Family.objects.count() == 3
    batch["rows"] = [row("D")]
    assert api_client.post(url, batch, format="json").json()[0]["code"] == "GH-01-04"


@pytest.mark.parametrize(
    "change",
    [
        {"parent": "B"},
        {"parent": "C"},
        {"branch": 2},
        {"married": False},
        {"separated": False},
        {"area": "other"},
        {"representative": " house  a "},
        {"ref": "C"},
    ],
)
def test_invalid_batch_writes_nothing(api_client, batch, change):
    batch["rows"][0].update(change)
    assert api_client.post(url, batch, format="json").status_code == 400
    assert not Family.objects.exists()


def test_scoped_batch(api_client, batch, other_user):
    other = Community.objects.create(name="Other", slug="other", code_prefix="OT")
    AncestralBranch.objects.create(
        community=other, number=2, clan="Example", name="West"
    )
    batch["rows"] = [row("X") | {"branch": 2}]
    assert api_client.post(url, batch, format="json").status_code == 400
    batch["owner"] = str(other_user.pk)
    assert api_client.post(url, batch, format="json").status_code == 403
    api_client.force_authenticate(other_user)
    assert api_client.post(url, batch, format="json").status_code == 404
    assert not Family.objects.exists()


def test_large_batch(api_client, batch):
    batch["rows"] = [row(str(i)) for i in range(110)]
    response = api_client.post(url, batch, format="json")
    assert response.status_code == 200
    assert response.json()[-1]["code"] == "GH-01-110"
    assert FamilyPerson.objects.count() == 110
