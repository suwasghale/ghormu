from datetime import timedelta

from drf_spectacular.utils import extend_schema
from rest_framework import serializers

from core.api.public import PublicContentAPIView
from core.api.responses import SuccessResponse

from .models import TransportService, nepal_today


class TransportServiceSerializer(serializers.ModelSerializer):
    phone = serializers.SerializerMethodField()

    def get_phone(self, obj) -> str:
        return obj.phone if obj.phone_consent else ""

    class Meta:
        model = TransportService
        fields = (
            "id",
            "vehicle",
            "direction",
            "operator",
            "stop_ne",
            "stop_en",
            "pickup_ne",
            "pickup_en",
            "departure",
            "weekdays",
            "fare_npr",
            "verified_on",
            "phone",
        )


class TransportDirectorySerializer(serializers.Serializer):
    services = TransportServiceSerializer(many=True)


class TransportResponseSerializer(serializers.Serializer):
    success = serializers.BooleanField()
    message = serializers.CharField()
    data = TransportDirectorySerializer()


class TransportView(PublicContentAPIView):
    """Published bus and jeep schedules verified in the last 30 Nepal calendar days."""

    serializer_class = TransportDirectorySerializer

    @extend_schema(responses=TransportResponseSerializer)
    def get(self, request):
        today = nepal_today()
        services = TransportService.objects.filter(
            published=True,
            verified_on__range=(today - timedelta(days=29), today),
        )
        return SuccessResponse.ok(data=self.get_serializer({"services": services}).data)

    def finalize_response(self, *args, **kwargs):
        response = super().finalize_response(*args, **kwargs)
        response["Cache-Control"] = "no-store"
        return response
