from uuid import uuid4

import pytest

from apps.communities.models import Community, Family, FamilyPerson

pytestmark = pytest.mark.django_db
base = "/api/v1/communities/ghale/"
tree = base + "tree/"


def test_branch_numbering_and_assignment(api_client, user, other_user):
    group = Community.objects.get(slug="ghale")
    group.administrators.add(user)
    api_client.force_authenticate(user)
    owner = str(user.pk)

    def post(path, **data):
        return api_client.post(
            tree + path + "/", {"owner": owner, **data}, format="json"
        )

    first = post("branches", clan="Test", name="One").json()
    assert first["number"] == 1
    assert post("branches", clan="test", name="one").json() == first
    second = post("branches", clan="Test", name="Two").json()
    assert second["number"] == 2
    root = Family.objects.create(community=group, code="GH001", representative="A")
    a, b = [
        FamilyPerson.objects.create(family=root, name=name, edited_by=user)
        for name in ["A", "B"]
    ]
    data = {
        "ancestry": first["id"],
        "family": root.pk,
        "representative": "A",
        "submission_id": str(uuid4()),
        "revision": 0,
    }
    row = post("register", **data).json()
    assert row["id"] == root.pk and row["code"] == "GH-01-01"
    assert post("register", **data).json() == row
    assert (
        post(
            "register",
            **{**data, "submission_id": str(uuid4()), "ancestry": second["id"]},
        ).status_code
        == 400
    )
    assert (
        api_client.post(
            base + "families/", {"code": "GH001", "representative": "Duplicate"}
        ).status_code
        == 400
    )
    snapshot = api_client.get(tree).json()
    assert snapshot["families"][0]["legacy_code"] == "GH001"
    assert set(snapshot["families"][0]["members"]) == {"A", "B"}
    split = post(
        "changes",
        submission_id=str(uuid4()),
        family=root.pk,
        revision=1,
        roster={str(a.pk): 1, str(b.pk): 1},
        representative=str(a.pk),
        moving=[str(b.pk)],
        branch_head=str(b.pk),
        reason="Separate",
    )
    assert split.status_code == 200, split.content
    assert Family.objects.get(pk=split.json()["branch"]).code == "GH-01-02"
    new = {**data, "family": None, "representative": "C", "submission_id": str(uuid4())}
    assert post("register", **new).json()["code"] == "GH-01-03"
    assert post("register", **new).json()["code"] == "GH-01-03"
    assert (
        post(
            "register",
            **{**new, "ancestry": second["id"], "submission_id": str(uuid4())},
        ).json()["code"]
        == "GH-02-01"
    )
    other = Community.objects.create(slug="other", name="Other", code_prefix="OT")
    other.administrators.add(other_user)
    api_client.force_authenticate(other_user)
    assert post("register", **new).status_code == 404
    assert (
        api_client.post(
            "/api/v1/communities/other/tree/register/",
            {**new, "owner": str(other_user.pk)},
            format="json",
        ).status_code
        == 404
    )
    assert not Family.objects.filter(community=other).exists()


def test_offline_name_collision_needs_fresh_review(api_client, user):
    group = Community.objects.get(slug="ghale")
    group.administrators.add(user)
    api_client.force_authenticate(user)
    branch = api_client.post(
        tree + "branches/",
        {"owner": str(user.pk), "clan": "Lhapen", "name": "One"},
        format="json",
    ).json()

    def register(**fields):
        body = {
            "owner": str(user.pk),
            "ancestry": branch["id"],
            "family": None,
            "revision": 0,
            "submission_id": str(uuid4()),
            "representative": "Dawa Ghale",
            **fields,
        }
        return api_client.post(tree + "register/", body, format="json")

    first = register().json()
    assert register(representative=" dawa    GHALE ").status_code == 400
    assert register(reviewed_namesakes=[first["id"] + 1]).status_code == 400
    token = str(uuid4())
    second = register(reviewed_namesakes=[first["id"]], submission_id=token)
    assert second.status_code == 200 and second.json()["code"] == "GH-01-02"
    assert (
        register(reviewed_namesakes=[first["id"]], submission_id=token).json()
        == second.json()
    )
    assert register(reviewed_namesakes=[first["id"]]).status_code == 400
    assert Family.objects.filter(community=group).count() == 2
