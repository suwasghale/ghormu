from uuid import uuid4

import pytest

from apps.communities.models import Ceremony, Community, Contribution, Family
from tests.cash import balance_cash

pytestmark = pytest.mark.django_db
root = "/api/v1/communities/"
base = root + "ghale/"
goods = [
    {"name": "Rice", "quantity": "2.500", "unit": "kg"},
    {"name": "Milk", "quantity": "1.000", "unit": "L"},
]


@pytest.fixture
def register(api_client, user):
    group = Community.objects.get(slug="ghale")
    group.administrators.add(user)
    host, child, peer = [
        Family.objects.create(community=group, code=f"GH00{i}", representative=str(i))
        for i in range(1, 4)
    ]
    event = Ceremony.objects.create(
        host=host, recipient="Host", kind="other", date="2026-12-20"
    )
    api_client.force_authenticate(user)
    path = base + f"ceremonies/{event.pk}/"

    def post(route, data):
        return api_client.post(path + route + "/", data, format="json")

    entry = {
        "family": child.pk,
        "contributor": "Visitor",
        "submission_id": str(uuid4()),
        "offline_owner": str(user.pk),
        "items": goods,
    }
    return event, peer, post, entry


def test_goods_only_replay_correction_and_review(register, api_client):
    event, peer, post, entry = register
    for items in [
        [],
        [{}],
        [{**goods[0], "quantity": "0"}],
        [{**goods[0], "unit": " "}],
        goods * 16,
    ]:
        assert post("contributions", {**entry, "items": items}).status_code == 400
    saved = post("contributions", entry)
    assert saved.status_code == 201 and saved.data["amount"] == "0.00"
    assert saved.data["items"] == goods
    assert post("contributions", {**entry, "items": goods[:1]}).status_code == 400
    assert (
        post(
            "contributions",
            {
                **entry,
                "family": peer.pk,
                "amount": "320.25",
                "submission_id": str(uuid4()),
            },
        ).status_code
        == 201
    )
    handover = {"gift_cost": "20", "expected_total": "320.25"}
    assert post("handover", handover).status_code == 400
    change = {
        "request_id": str(uuid4()),
        "contributor": "Visitor",
        "amount": "0",
        "reason": "Checked quantity",
        "expected_revision": 0,
        "items": goods[:1],
    }
    path = f"contributions/{saved.data['id']}/corrections"
    assert post(path, {**change, "items": []}).status_code == 400
    assert post(path, change).status_code == 200
    assert post(path, change).status_code == 200
    assert post("contributions", entry).data["items"] == goods[:1]
    balance_cash(api_client, base + f"ceremonies/{event.pk}/")
    assert post("handover", {**handover, "expected_item_entries": 2}).status_code == 400
    assert (
        post(
            "handover",
            {**handover, "expected_item_entries": 2, "expected_revisions": 1},
        ).status_code
        == 200
    )
    assert Contribution.objects.count() == 2
    audit = api_client.get(base + f"ceremonies/{event.pk}/audit/").data
    assert audit[2]["previous_items"] == goods and audit[2]["items"] == goods[:1]
    assert (
        api_client.get(base + "history/").data["contributions"][0]["items"] == goods[:1]
    )


def test_acknowledgement_is_locked_and_host_only(
    register, api_client, user, other_user
):
    event, peer, post, entry = register
    post("contributions", entry)

    def grant(family):
        return api_client.post(
            base + "accounts/", {"family": family.pk, "email": other_user.email}
        ).data["id"]

    host_link = grant(event.host)
    wrong = grant(peer)

    def ack(link, **kw):
        return api_client.post(
            root + f"my/households/{link}/settlements/{event.pk}/acknowledge/",
            {
                "owner": str(other_user.pk),
                "name": "Recipient",
                "received": True,
                "finalized_at": event.finalized_at,
                **kw,
            },
            format="json",
        )

    api_client.force_authenticate(other_user)
    assert ack(host_link).status_code == 404
    api_client.force_authenticate(user)
    assert (
        post(
            "handover",
            {"gift_cost": 0, "expected_total": 0, "expected_item_entries": 1},
        ).status_code
        == 200
    )
    event.refresh_from_db()
    api_client.force_authenticate(other_user)
    assert ack(wrong).status_code == 404
    assert ack(host_link, received=False).status_code == 400
    assert ack(host_link, owner=str(user.pk)).status_code == 400
    first = ack(host_link)
    assert first.status_code == 200 and first.data["acknowledged_at"]
    assert ack(host_link).data == first.data
    assert ack(host_link, name="Replacement").status_code == 400
    host = api_client.get(root + "my/households/").data["households"][0]
    assert host["settlements"][0]["received_by_name"] == "Recipient"
    assert host["entries"][0]["items"] == goods
