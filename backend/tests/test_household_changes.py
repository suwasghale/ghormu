from uuid import uuid4

import pytest

from apps.communities.invitations import active_households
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


def contributing_home(register):
    home, mother, son, payload = register
    home.representative_person = mother
    home.save()
    mother.role = "cheli"
    mother.participation = "independent"
    mother.save()
    son.role = "bhanja"
    son.lineage_parent = mother
    son.participation = "shared"
    son.save()
    payload["effective_on"] = "2025-01-01"
    return register


def test_successor_inherits_without_a_second_contribution(register, api_client, user):
    home, mother, son, payload = contributing_home(register)
    event = Ceremony.objects.create(
        host=home, kind="other", recipient="Old", date="2024-01-01"
    )
    payment = Contribution.objects.create(
        ceremony=event,
        family=home,
        amount=100,
        contributor=mother.name,
        recorded_by=user,
    )
    payload.update(
        after_death=True, moving=[], branch_head=None, representative=str(son.pk)
    )
    for invalid in ({"effective_on": "2099-01-01"}, {"effective_on": None}):
        assert (
            api_client.post(url, {**payload, **invalid}, format="json").status_code
            == 400
        )
    response = api_client.post(url, payload, format="json")
    assert response.status_code == 200, response.content
    assert (
        response.data["after_death"] and response.data["effective_on"] == "2025-01-01"
    )
    assert api_client.post(url, payload, format="json").data == response.data
    home.refresh_from_db()
    mother.refresh_from_db()
    son.refresh_from_db()
    payment.refresh_from_db()
    assert home.code == "GH001" and home.representative_person == son
    assert str(mother.deceased_on) == "2025-01-01" and mother.participation == "exempt"
    assert not son.married and son.parents.get() == mother
    assert active_households(home.community_id) == {home.pk: "bhanja"}
    assert payment.family == home and payment.contributor == mother.name
    assert HouseholdChange.objects.count() == 1


def test_cheli_daughter_cannot_inherit_but_can_split(register, api_client):
    home, mother, daughter, payload = contributing_home(register)
    daughter.role = "bhanji"
    daughter.save()
    succession = dict(
        payload,
        after_death=True,
        moving=[],
        branch_head=None,
        representative=str(daughter.pk),
    )
    assert api_client.post(url, succession, format="json").status_code == 400
    payload["activate_branch"] = True
    assert api_client.post(url, payload, format="json").status_code == 400
    assert (
        not Family.objects.filter(community=home.community).exclude(pk=home.pk).exists()
    )
    daughter.married = True
    daughter.save()
    response = api_client.post(url, payload, format="json")
    assert response.status_code == 200, response.content
    daughter.refresh_from_db()
    assert daughter.separated and daughter.family.parent == home
    assert active_households(home.community_id) == {
        home.pk: "cheli",
        daughter.family_id: "bhanji",
    }
    assert api_client.post(url, payload, format="json").data == response.data


def test_cheli_partner_continues_same_invitation_wave(register, api_client, user):
    home, mother, _, payload = contributing_home(register)
    husband = FamilyPerson.objects.create(family=home, name="Partner", edited_by=user)
    mother.partners.add(husband)
    payload["roster"][str(husband.pk)] = 1
    payload.update(
        after_death=True, moving=[], branch_head=None, representative=str(husband.pk)
    )
    assert api_client.post(url, payload, format="json").status_code == 200
    assert active_households(home.community_id) == {home.pk: "cheli"}


def test_splitting_preserves_exemption(register, api_client):
    _, _, person, payload = contributing_home(register)
    person.married = True
    person.participation = "exempt"
    person.exemption_reason = "Lives outside the service area"
    person.save()
    assert (
        api_client.post(
            url, {**payload, "activate_branch": True}, format="json"
        ).status_code
        == 400
    )
    assert api_client.post(url, payload, format="json").status_code == 200
    person.refresh_from_db()
    assert (
        person.participation == "exempt"
        and person.exemption_reason == "Lives outside the service area"
    )


def test_only_linked_son_can_continue_bhanji_home(register, api_client):
    home, parent, child, payload = contributing_home(register)
    parent.role = "bhanji"
    parent.save()
    child.role = "daughter"
    child.save()
    payload.update(
        after_death=True, moving=[], branch_head=None, representative=str(child.pk)
    )
    assert api_client.post(url, payload, format="json").status_code == 400
    child.role = "son"
    child.save()
    assert api_client.post(url, payload, format="json").status_code == 200
    assert active_households(home.community_id) == {home.pk: "son"}
