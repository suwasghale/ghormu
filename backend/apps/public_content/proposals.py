from django.db import transaction
from django.db.models import Count
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import generics, serializers
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response

from apps.communities.households import memberships

from .models import Project, ProjectProposal, ProposalVote

PRIVATE = {"Cache-Control": "private, no-store"}


def review_proposals(queryset, actor, decision):
    """Lock in the same order as voting. Only the staff admin calls this."""
    allowed = {
        "open": ["pending"],
        "approved": ["open"],
        "declined": ["pending", "open"],
    }
    count = 0
    with transaction.atomic():
        for row in (
            queryset.filter(decision__in=allowed[decision])
            .select_for_update()
            .order_by("pk")
        ):
            if decision == "approved":
                row.project = Project.objects.create(
                    title_ne=row.title,
                    summary_ne=row.description,
                    status="draft",
                    stage="planned",
                )
            row.decision = decision
            row.reviewed_by = actor
            row.reviewed_at = timezone.now()
            row.save()
            count += 1
    return count


class VillageProposalSummary(serializers.ModelSerializer):
    decision = serializers.CharField(read_only=True)

    class Meta:
        model = ProjectProposal
        fields = ("id", "title", "location", "description", "decision", "created_at")


class RankedProposal(VillageProposalSummary):
    support = serializers.IntegerField(read_only=True)

    class Meta(VillageProposalSummary.Meta):
        fields = VillageProposalSummary.Meta.fields + ("support",)


class ProposalBoard(generics.GenericAPIView):
    permission_classes = [AllowAny]
    authentication_classes = []
    serializer_class = RankedProposal
    queryset = ProjectProposal.objects.none()
    filter_backends = ()
    pagination_class = None

    @extend_schema(responses=RankedProposal(many=True))
    def get(self, request):
        rows = (
            ProjectProposal.objects.filter(decision__in=["open", "approved"])
            .annotate(support=Count("votes"))
            .order_by("-support", "created_at", "pk")
        )
        return Response(
            self.get_serializer(rows, many=True).data,
            headers={"Cache-Control": "no-store"},
        )


class VillageProposalInput(serializers.ModelSerializer):
    class Meta:
        model = ProjectProposal
        fields = ("title", "description", "location", "submission_id")
        validators = []


class ResidentActivity(serializers.Serializer):
    eligible = serializers.BooleanField()
    proposals = VillageProposalSummary(many=True)
    supported = serializers.ListField(child=serializers.UUIDField())


def verify_membership(user):
    if not memberships(user).select_for_update().exists():
        raise PermissionDenied("A verified household account is required.")


class ResidentProposals(generics.GenericAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = VillageProposalInput

    @extend_schema(responses=ResidentActivity)
    def get(self, request):
        data = {
            "eligible": memberships(request.user).exists(),
            "proposals": ProjectProposal.objects.filter(author=request.user),
            "supported": ProposalVote.objects.filter(
                voter=request.user, proposal__decision="open"
            ).values_list("proposal_id", flat=True),
        }
        return Response(ResidentActivity(data).data, headers=PRIVATE)

    @extend_schema(responses=VillageProposalSummary)
    @transaction.atomic
    def post(self, request):
        verify_membership(request.user)
        form = self.get_serializer(data=request.data)
        form.is_valid(raise_exception=True)
        data = form.validated_data
        row, created = ProjectProposal.objects.get_or_create(
            author=request.user, submission_id=data.pop("submission_id"), defaults=data
        )
        if not created and any(getattr(row, k) != v for k, v in data.items()):
            raise ValidationError("Submission already used.")
        return Response(VillageProposalSummary(row).data, headers=PRIVATE)


class SupportChoice(serializers.Serializer):
    support = serializers.BooleanField()


class Vote(generics.GenericAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = SupportChoice
    queryset = ProjectProposal.objects.none()

    @extend_schema(responses={204: None})
    @transaction.atomic
    def post(self, request, pk):
        verify_membership(request.user)
        form = self.get_serializer(data=request.data)
        form.is_valid(raise_exception=True)
        row = get_object_or_404(
            ProjectProposal.objects.select_for_update(), pk=pk, decision="open"
        )
        if form.validated_data["support"]:
            ProposalVote.objects.get_or_create(proposal=row, voter=request.user)
        else:
            ProposalVote.objects.filter(proposal=row, voter=request.user).delete()
        return Response(status=204, headers=PRIVATE)
