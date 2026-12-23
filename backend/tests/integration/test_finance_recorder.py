import base64
from io import BytesIO
from uuid import uuid4

import pytest
from django.contrib import admin
from django.http import Http404
from PIL import Image

from apps.public_content.models import FinanceSubmission, Project, ProjectFinance
from tests.factories import StaffUserFactory, UserFactory

pytestmark = pytest.mark.django_db
url = "/api/v1/content/finance-recorder/"


def test_finance_sync(api_client, rf):
    project = Project.objects.create(title_ne="Road", status="published")
    staff = StaffUserFactory()
    photo = BytesIO()
    Image.new("RGB", (12, 12)).save(photo, "JPEG")
    payload = {
        "account": str(staff.pk),
        "submission_id": str(uuid4()),
        "project": str(project.pk),
        "transaction_kind": "expense",
        "recorded_on": "2025-04-01",
        "amount_npr": 1250,
        "reference": "J1",
        "description_ne": "Gravel",
        "source_ne": "Local fund",
        "status": "published",
        "receipt": base64.b64encode(photo.getvalue()).decode(),
    }

    def send(**changes):
        return api_client.post(url, {**payload, **changes}, format="json")

    assert api_client.get(url).status_code in [401, 403]
    api_client.force_authenticate(UserFactory())
    assert send().status_code == 403
    api_client.force_authenticate(StaffUserFactory())
    assert send().status_code == 403
    api_client.force_authenticate(staff)
    assert api_client.get(url).json()["account"] == str(staff.pk)
    for invalid in [
        {"amount_npr": 0},
        {"transaction_kind": "report"},
        {"recorded_on": "2099-01-01"},
        {"receipt": "Zm9v"},
    ]:
        assert send(**invalid).status_code == 400
    assert (
        send(project=str(Project.objects.create(title_ne="Hidden").pk)).status_code
        == 404
    )
    first = send()
    assert first.status_code == 200, first.data
    assert first.json() == send().json()
    assert send(amount_npr=300).status_code == 400
    assert send(submission_id=str(uuid4())).status_code == 400
    entry = ProjectFinance.objects.get()
    assert entry.status == "draft" and entry.entry_type == "expense"
    assert FinanceSubmission.objects.get().recorder == staff
    assert (
        api_client.delete(f"/api/v1/admin/project-finances/{entry.pk}/").status_code
        == 400
    )
    editor = admin.site._registry[ProjectFinance]
    request = rf.get("/")
    request.user = staff
    with pytest.raises(Http404):
        editor.receipt(request, entry.pk)
    staff.is_superuser = True
    response = editor.receipt(request, entry.pk)
    assert Image.open(BytesIO(response.content)).size == (12, 12)
    assert "no-store" in response["Cache-Control"]
    entry.status = "published"
    entry.save()
    assert send().json() == first.json()
    row = api_client.get("/api/v1/content/projects/").json()["data"]["results"][0][
        "finances"
    ][0]
    assert row["reference"] == "J1" and not row["document_url"]
    assert "receipt" not in row and "recorder" not in row
    assert (
        send(
            transaction_kind="funding",
            reference="J2",
            receipt="",
            submission_id=str(uuid4()),
        ).status_code
        == 200
    )
    assert ProjectFinance.objects.get(reference="J2").entry_type == "funding"
