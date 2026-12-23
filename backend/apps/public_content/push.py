from django.conf import settings
from django.db import transaction
from drf_spectacular.utils import extend_schema
from rest_framework import generics, serializers
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .choices import VillageTopic
from .models import VillageSubscription


class AlertPreference(serializers.Serializer):
    endpoint = serializers.RegexField(
        r"^https://(?:fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com)/[A-Za-z0-9_:/=-]+\Z",
        max_length=1500,
    )
    p256dh = serializers.RegexField(r"^[\w-]{87}\Z")
    auth = serializers.RegexField(r"^[\w-]{22}\Z")
    locale = serializers.ChoiceField(choices=["ne", "en"])
    topics = serializers.ListField(
        child=serializers.ChoiceField(choices=VillageTopic), max_length=5
    )


class VillageAlerts(generics.GenericAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = AlertPreference

    @extend_schema(responses={204: None})
    @transaction.atomic
    def post(self, request):
        form = self.get_serializer(data=request.data)
        form.is_valid(raise_exception=True)
        data = form.validated_data
        endpoint = data.pop("endpoint")
        if not data["topics"]:
            VillageSubscription.objects.filter(
                owner=request.user, endpoint=endpoint
            ).delete()
            return Response(status=204)
        if len(settings.WEB_PUSH_SECRET) < 32:
            return Response(status=503)
        row, created = VillageSubscription.objects.select_for_update().get_or_create(
            endpoint=endpoint, defaults={"owner": request.user, **data}
        )
        if not created:
            if (
                row.owner_id != request.user.pk
                or row.auth != data["auth"]
                or row.p256dh != data["p256dh"]
            ):
                raise ValidationError(
                    "Subscription belongs to a different device or account."
                )
            row.topics = data["topics"]
            row.locale = data["locale"]
            row.save(update_fields=["topics", "locale", "updated_at"])
        return Response(status=204)
