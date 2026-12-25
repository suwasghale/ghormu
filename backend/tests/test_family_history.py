from decimal import Decimal

import pytest

from apps.communities.models import Ceremony, Community, Contribution, Family


@pytest.mark.django_db
def test_history_scopes_both_sides_and_preserves_branches(api_client, user, other_user):
    group = Community.objects.get(slug="ghale")
    group.administrators.add(user)
    other = Community.objects.create(slug="tamang", name="Tamang", code_prefix="TA")
    other.administrators.add(other_user)
    parent = Family.objects.create(
        community=group, code="GH001", representative="Parent"
    )
    branch = Family.objects.create(
        community=group, code="GH001-1", representative="Branch", parent=parent
    )
    private = Family.objects.create(
        community=other, code="TA001", representative="Other"
    )
    hosted = Ceremony.objects.create(
        host=parent,
        recipient="Host",
        date="2026-01-01",
        kind="marriage",
        gift_cost=Decimal("10.25"),
    )
    outside = Ceremony.objects.create(
        host=private, recipient="Other", date="2026-01-01", kind="other"
    )
    for event, family in [(hosted, branch), (hosted, private), (outside, parent)]:
        Contribution.objects.create(
            ceremony=event,
            family=family,
            amount="50.50",
            contributor=family.representative,
            recorded_by=user,
        )
    url = "/api/v1/communities/ghale/history/"
    assert api_client.get(url).status_code == 401
    api_client.force_authenticate(other_user)
    assert api_client.get(url).status_code == 404
    api_client.force_authenticate(user)
    res = api_client.get(url)
    assert res.status_code == 200
    assert "no-store" in res["Cache-Control"]
    assert res.data["owner"] == str(user.pk)
    assert res.data["families"][1]["parent"] == parent.pk
    assert len(res.data["families"]) == 2
    (event,) = res.data["ceremonies"]
    assert event["gift_cost"] == "10.25"
    assert res.data["contributions"] == [
        {
            "id": Contribution.objects.get(ceremony=hosted, family=branch).pk,
            "revision": 0,
            "ceremony": hosted.pk,
            "family": branch.pk,
            "amount": "50.50",
            "contributor": "Branch",
            "items": [],
        }
    ]
    assert api_client.post(url, {}).status_code == 405
    group.administrators.remove(user)
    assert api_client.get(url).status_code == 404
