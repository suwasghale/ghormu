from datetime import timedelta

from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import generics, serializers
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .models import VillageIssue


class VillageIssueSerializer(serializers.ModelSerializer):
    owner = serializers.UUIDField(write_only=True)

    class Meta:
        model = VillageIssue
        fields = (
            "owner",
            "submission_id",
            "topic",
            "location",
            "details",
            "observed_at",
            "review",
            "reviewed_at",
            "submitted_at",
        )
        read_only_fields = ("review", "reviewed_at", "submitted_at")
        validators = []

    def validate_observed_at(self, value):
        if value > timezone.now() + timedelta(minutes=5):
            raise ValidationError("Check your device clock.")
        return value


class MyIssues(generics.GenericAPIView):
    queryset = VillageIssue.objects.none()
    permission_classes = [IsAuthenticated]
    serializer_class = VillageIssueSerializer
    filter_backends = ()
    pagination_class = None
    headers_private = {"Cache-Control": "private, no-store"}

    @extend_schema(responses=VillageIssueSerializer(many=True))
    def get(self, request):
        rows = VillageIssue.objects.filter(reporter=request.user)[:50]
        return Response(
            self.get_serializer(rows, many=True).data, headers=self.headers_private
        )

    @extend_schema(responses=VillageIssueSerializer)
    def post(self, request):
        form = self.get_serializer(data=request.data)
        form.is_valid(raise_exception=True)
        data = form.validated_data
        if data.pop("owner") != request.user.pk:
            raise ValidationError("Sign in with the original account.")
        row, created = VillageIssue.objects.get_or_create(
            reporter=request.user,
            submission_id=data.pop("submission_id"),
            defaults=data,
        )
        if not created and any(
            getattr(row, key) != value for key, value in data.items()
        ):
            raise ValidationError(
                "This submission already exists with different details."
            )
        return Response(self.get_serializer(row).data, headers=self.headers_private)
