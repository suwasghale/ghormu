from uuid import uuid4

import pytest
from django.utils import timezone

from apps.public_content.admin import VillageIssueAdmin
from apps.public_content.models import VillageIssue


@pytest.mark.django_db
def test_private_reports_and_review(api_client, user, other_user, rf, monkeypatch):
    url = "/api/v1/content/issues/"
    data = {
        "owner": str(user.pk),
        "submission_id": str(uuid4()),
        "topic": "road",
        "location": "Upper bend",
        "details": "Fallen tree",
        "observed_at": timezone.now().isoformat(),
        "review": "verified",
    }
    assert api_client.get(url).status_code in (401, 403)
    api_client.force_authenticate(user)
    for _ in range(2):
        assert api_client.post(url, data).data["review"] == "pending"
    assert api_client.post(url, {**data, "details": "Different"}).status_code == 400
    assert api_client.post(url, {**data, "topic": "invalid"}).status_code == 400
    api_client.force_authenticate(other_user)
    assert api_client.post(url, data).status_code == 400
    assert api_client.get(url).data == []
    editor = VillageIssueAdmin(VillageIssue, None)
    monkeypatch.setattr(editor, "message_user", lambda *args: None)
    req = rf.post("/")
    req.user = other_user
    rows = VillageIssue.objects.all()
    editor.resolve(req, rows)
    assert rows.get().review == "pending"
    editor.verify(req, rows)
    assert rows.get().reviewed_by == other_user
    assert api_client.get("/api/v1/content/today/").data["data"]["reports"] == []
    api_client.force_authenticate(user)
    assert api_client.get(url).data[0]["review"] == "verified"
    editor.resolve(req, rows)
    assert api_client.get(url).data[0]["review"] == "resolved"
