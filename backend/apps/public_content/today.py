from datetime import timedelta

from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import serializers

from core.api.public import PublicContentAPIView
from core.api.responses import SuccessResponse

from .models import VillageUpdate


class UpdateSerializer(serializers.ModelSerializer):
    expires_at = serializers.DateTimeField(read_only=True)

    class Meta:
        model = VillageUpdate
        fields = ("topic", "level", "note_ne", "note_en", "checked_at", "expires_at")


class TodaySerializer(serializers.Serializer):
    reports = UpdateSerializer(many=True)


class TodayResponseSerializer(serializers.Serializer):
    success = serializers.BooleanField()
    message = serializers.CharField()
    data = TodaySerializer()


class TodayView(PublicContentAPIView):
    """Current public reports only. No staff identities or expired notes."""

    serializer_class = TodaySerializer

    @extend_schema(responses=TodayResponseSerializer)
    def get(self, request):
        now = timezone.now()
        candidates = VillageUpdate.objects.filter(
            published=True,
            checked_at__lte=now,
            checked_at__gt=now - timedelta(hours=24),
        )
        current = [item for item in candidates if item.expires_at > now]
        return SuccessResponse.ok(data=self.get_serializer({"reports": current}).data)

    def finalize_response(self, *args, **kwargs):
        response = super().finalize_response(*args, **kwargs)
        response["Cache-Control"] = "no-store"
        return response
