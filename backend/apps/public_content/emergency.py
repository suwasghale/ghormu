from datetime import timedelta

from drf_spectacular.utils import extend_schema
from rest_framework import serializers

from core.api.public import PublicContentAPIView
from core.api.responses import SuccessResponse

from .models import EmergencyContact, nepal_today


class EmergencyContactSerializer(serializers.ModelSerializer):
    class Meta:
        model = EmergencyContact
        fields = (
            "id",
            "service",
            "name_ne",
            "name_en",
            "details_ne",
            "details_en",
            "phone",
            "verified_on",
        )


class EmergencyDirectorySerializer(serializers.Serializer):
    contacts = EmergencyContactSerializer(many=True)


class EmergencyResponseSerializer(serializers.Serializer):
    success = serializers.BooleanField()
    message = serializers.CharField()
    data = EmergencyDirectorySerializer()


class EmergencyDirectoryView(PublicContentAPIView):
    """Recently verified village contacts with permission for public display."""

    serializer_class = EmergencyDirectorySerializer

    @extend_schema(responses=EmergencyResponseSerializer)
    def get(self, request):
        today = nepal_today()
        contacts = EmergencyContact.objects.filter(
            published=True,
            permission_confirmed=True,
            verified_on__range=(today - timedelta(days=89), today),
        )
        return SuccessResponse.ok(data=self.get_serializer({"contacts": contacts}).data)

    def finalize_response(self, *args, **kwargs):
        response = super().finalize_response(*args, **kwargs)
        response["Cache-Control"] = "no-store"
        return response
