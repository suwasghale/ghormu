import pytest

from apps.communities.models import Community, Family, MeetingAttendance, MeetingBallot


@pytest.mark.django_db
def test_meeting_register(api_client, user, other_user):
    group = Community.objects.get(slug="ghale")
    group.administrators.add(user)
    other = Community.objects.create(slug="tamang", name="Tamang", code_prefix="TA")
    other.administrators.add(other_user)

    def family(community, code):
        return Family.objects.create(
            community=community, code=code, representative=code
        ).pk

    a, b, c = [family(group, code) for code in ["GH001", "GH002", "GH003"]]
    foreign = family(other, "TA001")
    path = "/api/v1/communities/ghale/meetings/"
    assert api_client.get(path).status_code == 401
    api_client.force_authenticate(user)
    payload = {
        "title": "Water",
        "venue": "Hall",
        "agenda": "Tank",
        "starts_at": "2026-01-01T19:00:00Z",
    }
    response = api_client.post(path, payload, format="json")
    assert response.status_code == 201
    assert api_client.post(path, payload, format="json").status_code == 400
    base = path + str(response.data["id"]) + "/"

    def post(route, **data):
        return api_client.post(base + route + "/", data, format="json")

    def attend(ids, owner=user):
        return post("attendance", families=ids, owner=str(owner.pk))

    api_client.force_authenticate(other_user)
    assert api_client.get(path).status_code == 404
    assert attend([a], other_user).status_code == 404
    assert (
        api_client.post(
            base.replace("ghale", "tamang") + "attendance/", {}, format="json"
        ).status_code
        == 404
    )
    api_client.force_authenticate(user)
    assert attend([a], other_user).status_code == 400
    assert attend([a, foreign]).status_code == 400
    assert not MeetingAttendance.objects.exists()
    assert attend([a, b]).status_code == 200
    assert set(attend([b, a, a]).data["attendance"]) == {a, b}
    assert MeetingAttendance.objects.count() == 2
    assert post("minutes", minutes="Discussion", revision=0).data["revision"] == 1
    assert post("minutes", minutes="Stale", revision=0).status_code == 400
    votes = [{"family": a, "choice": "yes"}, {"family": b, "choice": "abstain"}]
    motion = {
        "motion": "Repair tank",
        "outcome": "adopted",
        "assigned_to": c,
        "deadline": "2026-01-10",
        "votes": votes,
    }
    for change in [
        {"votes": votes * 2},
        {"votes": [{"family": c, "choice": "no"}]},
        {"assigned_to": foreign},
        {"deadline": None},
        {"deadline": "2026-01-01"},
    ]:
        assert post("resolutions", **{**motion, **change}).status_code == 400
    assert not MeetingBallot.objects.exists()
    result = post("resolutions", **motion).json()["resolutions"][0]
    assert result["votes"] == {"yes": 1, "no": 0, "abstain": 1}
    assert post("resolutions", **motion).status_code == 400
    route = f"resolutions/{result['id']}/complete"
    assert post(route, completion_note="Fixed").status_code == 200
    assert post(route, completion_note="Changed").status_code == 400
    latest = api_client.get(path)
    assert "no-store" in latest["Cache-Control"]
    assert latest.json()[0]["resolutions"][0]["completion_note"] == "Fixed"
    group.administrators.remove(user)
    assert attend([c]).status_code == 404
