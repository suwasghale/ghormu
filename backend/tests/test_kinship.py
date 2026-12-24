from uuid import uuid4

import pytest

from apps.communities.models import Community, Family, FamilyPerson

pytestmark = pytest.mark.django_db
tree = "/api/v1/communities/ghale/tree/"


@pytest.fixture
def register(api_client, user):
    group = Community.objects.get(slug="ghale")
    group.administrators.add(user)
    api_client.force_authenticate(user)

    def person(name, code, parent=None):
        home, _ = Family.objects.get_or_create(
            community=group, code=code, defaults={"representative": name}
        )
        p = FamilyPerson.objects.create(family=home, name=name, edited_by=user)
        if parent:
            p.parents.add(parent)
        return p

    def post(p, role, status, parent=None, **changes):
        body = {
            "id": str(p.pk),
            "owner": str(user.pk),
            "submission_id": str(uuid4()),
            "revision": p.revision,
            "role": role,
            "lineage_parent": str(parent.pk) if parent else None,
            "participation": status,
            "married": True,
            "separated": True,
            "exemption_reason": "",
            **changes,
        }
        return api_client.post(tree + "kinship/", body, format="json")

    return person, post


def test_maternal_register_shared_home_and_exemption(register, api_client, user):
    person, post = register
    mother = person("Mother", "GH001")
    main = person("Main", "GH002")
    wife = person("Partner", "GH002", mother)
    resident = person("Resident", "GH001", mother)
    exempt = person("Exempt", "GH001", mother)
    assert post(mother, "cheli", "independent").status_code == 200
    assert post(main, "main", "independent").status_code == 200
    assert post(wife, "bhanji", "independent", mother).status_code == 400
    token = str(uuid4())
    r = post(wife, "bhanji", "shared", mother, submission_id=token)
    assert r.status_code == 200
    assert (
        post(wife, "bhanji", "shared", mother, submission_id=token).json() == r.json()
    )
    assert (
        post(wife, "bhanji", "exempt", mother, exemption_reason="Late").status_code
        == 400
    )
    assert post(resident, "bhanja", "independent", mother).status_code == 400
    assert (
        post(
            resident, "bhanja", "shared", mother, married=False, separated=False
        ).status_code
        == 200
    )
    assert post(exempt, "bhanji", "exempt", mother).status_code == 400
    assert (
        post(
            exempt, "bhanji", "exempt", mother, exemption_reason="Community agreement"
        ).status_code
        == 200
    )
    snapshot = api_client.get(tree).json()
    assert (
        len([p for p in snapshot["people"] if p["participation"] == "independent"]) == 2
    )
    assert (
        "exemption_reason"
        not in api_client.get(tree.replace("tree", "families")).content.decode()
    )
    row = {**r.json(), "owner": str(user.pk), "parents": []}
    assert api_client.post(tree, row, format="json").status_code == 400
    mother.refresh_from_db()
    assert post(mother, "main", "independent").status_code == 400


def test_descendant_rules_and_scope(register, api_client, other_user):
    person, post = register
    m = person("Mother", "GH001")
    child = person("Child", "GH002", m)
    daughter = person("Daughter", "GH003", child)
    son = person("Son", "GH004", child)
    assert post(child, "bhanja", "independent", m).status_code == 400
    assert post(m, "cheli", "independent").status_code == 200
    assert post(child, "bhanja", "independent", m, married=False).status_code == 400
    assert post(child, "bhanja", "independent", m, separated=False).status_code == 400
    assert post(child, "bhanja", "independent", m).status_code == 200
    assert post(daughter, "daughter", "independent", child).status_code == 400
    assert post(daughter, "daughter", "optional", child).status_code == 200
    assert (
        post(son, "son", "independent", child, owner=str(other_user.pk)).status_code
        == 403
    )
    assert post(son, "son", "independent", child).status_code == 200
    foreign = Community.objects.create(slug="outside", code_prefix="OU", name="Other")
    home = Family.objects.create(
        community=foreign, code="OU001", representative="Other"
    )
    stranger = FamilyPerson.objects.create(
        family=home, name="Other", edited_by=other_user, role="cheli"
    )
    assert post(stranger, "cheli", "independent").status_code == 404
    assert (
        post(person("Other child", "GH005"), "bhanji", "shared", stranger).status_code
        == 400
    )
    api_client.force_authenticate(other_user)
    assert post(m, "cheli", "independent").status_code == 404
