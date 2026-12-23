import base64
import hashlib
import json
from io import BytesIO

from django.contrib.auth import get_user_model
from django.db import IntegrityError, transaction
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import extend_schema
from PIL import Image
from rest_framework import generics, serializers
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from core.api.permissions import IsStaff

from .models import FinanceSubmission, Project, ProjectFinance, nepal_today


class RecorderIdentity(serializers.Serializer):
    account = serializers.CharField()


class FinanceAcknowledgement(serializers.Serializer):
    submission_id = serializers.UUIDField()
    entry = serializers.UUIDField()


class FinanceInput(RecorderIdentity):
    submission_id = serializers.UUIDField()
    project = serializers.UUIDField()
    transaction_kind = serializers.ChoiceField(
        source="entry_type", choices=["expense", "funding"]
    )
    recorded_on = serializers.DateField()
    amount_npr = serializers.IntegerField(min_value=1, max_value=9007199254740991)
    reference = serializers.CharField(max_length=100)
    source_ne = serializers.CharField(max_length=200)
    description_ne = serializers.CharField(max_length=300)
    receipt = serializers.CharField(max_length=900000, allow_blank=True, default="")

    def validate_recorded_on(self, date):
        if date > nepal_today():
            raise ValidationError("Use a date no later than today in Nepal.")
        return date


def private_photo(encoded):
    if not encoded:
        return b""
    try:
        with Image.open(
            BytesIO(base64.b64decode(encoded, validate=True)), formats=["JPEG"]
        ) as photo:
            if max(photo.size) > 2400:
                raise ValueError
            output = BytesIO()
            photo.convert("RGB").save(output, format="JPEG", quality=88)
            return output.getvalue()
    except (ValueError, OSError, Image.DecompressionBombError) as exc:
        raise ValidationError({"receipt": "Invalid receipt photo."}) from exc


class FinanceRecorder(generics.GenericAPIView):
    permission_classes = [IsAuthenticated, IsStaff]
    serializer_class = FinanceInput

    @extend_schema(responses=RecorderIdentity)
    def get(self, request):
        return Response(
            {"account": str(request.user.pk)},
            headers={"Cache-Control": "private, no-store"},
        )

    @extend_schema(responses=FinanceAcknowledgement)
    @transaction.atomic
    def post(self, request):
        form = self.get_serializer(data=request.data)
        form.is_valid(raise_exception=True)
        data = form.validated_data
        if data.pop("account") != str(request.user.pk):
            raise PermissionDenied("Unlock the original staff account.")
        key = data.pop("submission_id")
        fingerprint = hashlib.sha256(
            json.dumps(data, sort_keys=True, default=str).encode()
        ).hexdigest()
        get_user_model().objects.select_for_update().get(pk=request.user.pk)
        proof = (
            FinanceSubmission.objects.defer("receipt")
            .filter(recorder=request.user, submission_id=key)
            .first()
        )
        if proof:
            if proof.fingerprint != fingerprint:
                raise ValidationError({"submission_id": "Already used."})
        else:
            project = get_object_or_404(
                Project.objects.published(), pk=data.pop("project")
            )
            receipt = private_photo(data.pop("receipt"))
            try:
                with transaction.atomic():
                    entry = ProjectFinance.objects.create(
                        project=project, status="draft", **data
                    )
                    proof = FinanceSubmission.objects.create(
                        entry=entry,
                        recorder=request.user,
                        submission_id=key,
                        fingerprint=fingerprint,
                        receipt=receipt,
                    )
            except IntegrityError as exc:
                raise ValidationError(
                    {"reference": "Check the project reference for duplicates."}
                ) from exc
        return Response(
            {"submission_id": str(key), "entry": str(proof.entry_id)},
            headers={"Cache-Control": "private, no-store"},
        )
