from uuid import uuid4

import pytest
from django.contrib import admin
from django.utils import timezone

from apps.communities.models import Community, Family, FamilyAccess
from apps.public_content.models import Project, ProjectProposal, ProposalVote
from apps.public_content.proposals import review_proposals

pytestmark = pytest.mark.django_db
url = "/api/v1/content/proposals/"
mine = url + "mine/"


@pytest.fixture
def resident(api_client, user, other_user):
    family = Family.objects.create(
        community=Community.objects.get(slug="ghale"),
        code="GH001",
        representative="Representative",
    )
    link = FamilyAccess.objects.create(
        family=family, member=user, granted_by=other_user
    )
    api_client.force_authenticate(user)
    return link


def test_submission_and_staff_review(
    api_client, user, other_user, resident, rf, monkeypatch
):
    data = {
        "title": "Drinking water",
        "description": "New tap",
        "location": "Upper village",
        "submission_id": str(uuid4()),
        "decision": "approved",
    }
    for _ in range(2):
        response = api_client.post(mine, data, format="json")
        assert response.status_code == 200, response.data
        assert response.data["decision"] == "pending"
    assert (
        api_client.post(mine, {**data, "title": "Different"}, format="json").status_code
        == 400
    )
    row = ProjectProposal.objects.get()
    assert api_client.get(url).json() == []
    api_client.force_authenticate(other_user)
    assert api_client.get(mine).json()["proposals"] == []
    assert api_client.post(mine, data, format="json").status_code == 403
    editor = admin.site._registry[ProjectProposal]
    request = rf.post("/")
    request.user = other_user
    assert "approve" not in editor.get_actions(request)
    other_user.is_staff = other_user.is_superuser = True
    assert "approve" in editor.get_actions(request)
    monkeypatch.setattr(editor, "message_user", lambda *args: None)
    rows = editor.get_queryset(request)
    editor.approve(request, rows)
    assert not Project.objects.exists()
    editor.open_voting(request, rows)
    api_client.force_authenticate(None)
    assert api_client.get(mine).status_code in (401, 403)
    public = api_client.get(url).data[0]
    assert set(public) == {
        "id",
        "title",
        "description",
        "location",
        "created_at",
        "decision",
        "support",
    }
    assert public["decision"] == "open"
    editor.approve(request, rows)
    editor.approve(request, rows)
    row.refresh_from_db()
    assert row.reviewed_by == other_user
    assert row.project == Project.objects.get()
    assert row.project.status == "draft" and row.project.stage == "planned"
    assert api_client.get("/api/v1/content/projects/").data["data"]["results"] == []
    api_client.force_authenticate(user)
    assert api_client.get(mine).data["proposals"][0]["decision"] == "approved"
    assert (
        api_client.post(
            f"{url}{row.pk}/vote/", {"support": True}, format="json"
        ).status_code
        == 404
    )


def test_ranking_and_access(api_client, user, other_user, resident):
    first, second = [
        ProjectProposal.objects.create(
            title=title,
            description="Test",
            location="Village",
            author=user,
            submission_id=uuid4(),
            decision="open",
        )
        for title in ["A", "B"]
    ]
    vote = f"{url}{second.pk}/vote/"

    def support(value):
        return api_client.post(vote, {"support": value}, format="json").status_code

    assert support(True) == 204
    assert support(True) == 204
    assert ProposalVote.objects.count() == 1
    assert [r["title"] for r in api_client.get(url).data] == ["B", "A"]
    assert support(False) == 204
    assert not ProposalVote.objects.exists()
    assert support(True) == 204
    api_client.force_authenticate(other_user)
    assert support(True) == 403
    FamilyAccess.objects.create(
        family=resident.family, member=other_user, granted_by=user
    )
    assert support(True) == 204
    assert api_client.get(url).data[0]["support"] == 2
    resident.revoked_at = timezone.now()
    resident.save()
    api_client.force_authenticate(user)
    assert support(False) == 403
    assert not api_client.get(mine).data["eligible"]
    review_proposals(
        ProjectProposal.objects.filter(pk=second.pk), other_user, "declined"
    )
    assert [row["title"] for row in api_client.get(url).data] == [first.title]
