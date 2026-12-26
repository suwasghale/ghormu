from django.contrib.auth import get_user_model
from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import generics, serializers
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

from .api import AssignedCommunityMixin
from .models import Ceremony, Community, CommunityAssignment

PRIVATE = {"Cache-Control": "private, no-store"}


class AssignmentRecord(serializers.ModelSerializer):
    email = serializers.EmailField(source="member.email")

    class Meta:
        model = CommunityAssignment
        fields = (
            "id",
            "email",
            "role",
            "ceremony",
            "granted_at",
            "revoked_at",
            "granted_by",
            "revoked_by",
        )


class AssignmentInput(serializers.Serializer):
    email = serializers.EmailField()
    role = serializers.ChoiceField(choices=CommunityAssignment.Role.choices)
    ceremony = serializers.IntegerField(min_value=1, allow_null=True, default=None)


class Assignments(AssignedCommunityMixin, generics.GenericAPIView):
    serializer_class = AssignmentInput
    queryset = CommunityAssignment.objects.none()
    filter_backends = []

    @extend_schema(responses=AssignmentRecord(many=True))
    def get(self, request, slug):
        rows = self.community.assignments.select_related("member")
        return Response(AssignmentRecord(rows, many=True).data, headers=PRIVATE)

    @transaction.atomic
    @extend_schema(responses=AssignmentRecord)
    def post(self, request, slug):
        form = self.get_serializer(data=request.data)
        form.is_valid(raise_exception=True)
        data = form.validated_data
        group = get_object_or_404(
            Community.objects.select_for_update(),
            pk=self.community.pk,
            administrators=request.user,
        )
        member = get_object_or_404(
            get_user_model(),
            email=data["email"].lower(),
            is_active=True,
            is_verified=True,
        )
        if (
            group.administrators.filter(pk=member.pk).exists()
            or group.assignments.filter(member=member, revoked_at=None).exists()
        ):
            raise ValidationError("This account already has community access.")
        event = None
        if data["role"] in ("collector", "verifier"):
            event = get_object_or_404(
                Ceremony.objects.select_for_update(),
                pk=data["ceremony"],
                host__community=group,
                gift_cost=None,
            )
        elif data["ceremony"] is not None:
            raise ValidationError("Unexpected ceremony.")
        assignment = group.assignments.create(
            member=member, role=data["role"], ceremony=event, granted_by=request.user
        )
        return Response(AssignmentRecord(assignment).data, headers=PRIVATE)


class RevokeAssignment(AssignedCommunityMixin, generics.GenericAPIView):
    queryset = CommunityAssignment.objects.none()

    @extend_schema(request=None, responses=AssignmentRecord)
    @transaction.atomic
    def post(self, request, slug, assignment):
        group = get_object_or_404(
            Community.objects.select_for_update(),
            pk=self.community.pk,
            administrators=request.user,
        )
        row = get_object_or_404(group.assignments, pk=assignment)
        if row.revoked_at is None:
            row.revoked_by = request.user
            row.revoked_at = timezone.now()
            row.save(update_fields=["revoked_by", "revoked_at"])
        return Response(AssignmentRecord(row).data, headers=PRIVATE)
