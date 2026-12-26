from zoneinfo import ZoneInfo

from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import generics, serializers
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

from .api import AssignedCommunityMixin, CommunityRegister
from .models import Family, Meeting, MeetingAttendance, MeetingBallot, Resolution


class RecordedDecision(serializers.ModelSerializer):
    votes = serializers.SerializerMethodField()

    def get_votes(self, obj) -> dict[str, int]:
        totals = {"yes": 0, "no": 0, "abstain": 0}
        for ballot in obj.ballots.all():
            totals[ballot.choice] += 1
        return totals

    class Meta:
        model = Resolution
        fields = (
            "id",
            "motion",
            "outcome",
            "assigned_to",
            "deadline",
            "completed_at",
            "completion_note",
            "votes",
        )


class MeetingDetails(serializers.ModelSerializer):
    attendance = serializers.SlugRelatedField(
        many=True, read_only=True, slug_field="family_id"
    )
    resolutions = RecordedDecision(many=True, read_only=True)

    class Meta:
        model = Meeting
        fields = (
            "id",
            "title",
            "venue",
            "starts_at",
            "agenda",
            "minutes",
            "revision",
            "attendance",
            "resolutions",
        )
        read_only_fields = ("minutes", "revision")
        validators = []


class Meetings(CommunityRegister):
    roles = ("secretary",)
    serializer_class = MeetingDetails
    queryset = Meeting.objects.none()
    filter_backends = ()

    def get_queryset(self):
        return Meeting.objects.filter(community=self.community).prefetch_related(
            "attendance", "resolutions__ballots"
        )

    def perform_create(self, serializer):
        self.save_unique(
            serializer, community=self.community, organizer=self.request.user
        )

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        response["Cache-Control"] = "private, no-store"
        return response


class AttendanceBatch(serializers.Serializer):
    owner = serializers.UUIDField()
    families = serializers.ListField(
        child=serializers.IntegerField(min_value=1), allow_empty=False, max_length=500
    )


class MinutesInput(serializers.Serializer):
    revision = serializers.IntegerField(min_value=0)
    minutes = serializers.CharField(max_length=12000)


class HouseholdBallot(serializers.Serializer):
    family = serializers.IntegerField(min_value=1)
    choice = serializers.ChoiceField(
        choices=MeetingBallot._meta.get_field("choice").choices
    )


class DecisionInput(serializers.ModelSerializer):
    votes = HouseholdBallot(many=True, allow_empty=False)
    assigned_to = serializers.IntegerField(min_value=1, allow_null=True, default=None)

    class Meta:
        model = Resolution
        fields = ("motion", "outcome", "assigned_to", "deadline", "votes")
        validators = []


class CompletionInput(serializers.Serializer):
    completion_note = serializers.CharField(max_length=500)


class MeetingAction(AssignedCommunityMixin, generics.GenericAPIView):
    roles = ("secretary",)
    queryset = Meeting.objects.none()

    @extend_schema(responses=MeetingDetails)
    @transaction.atomic
    def post(self, request, **kwargs):
        meeting = get_object_or_404(
            Meeting.objects.select_for_update(),
            community=self.community,
            pk=kwargs["meeting"],
        )
        form = self.get_serializer(data=request.data)
        form.is_valid(raise_exception=True)
        self.apply(meeting, form.validated_data)
        return Response(
            MeetingDetails(meeting).data, headers={"Cache-Control": "private, no-store"}
        )


class CheckIn(MeetingAction):
    serializer_class = AttendanceBatch

    def apply(self, meeting, data):
        if data["owner"] != self.request.user.pk:
            raise ValidationError("Use the original recorder account.")
        ids = set(data["families"])
        if Family.objects.filter(community=self.community, pk__in=ids).count() != len(
            ids
        ):
            raise ValidationError("Unknown household.")
        existing = meeting.attendance.values_list("family_id", flat=True)
        MeetingAttendance.objects.bulk_create(
            [
                MeetingAttendance(
                    meeting=meeting, family_id=pk, recorded_by=self.request.user
                )
                for pk in ids.difference(existing)
            ]
        )


class Minutes(MeetingAction):
    serializer_class = MinutesInput

    def apply(self, meeting, data):
        if meeting.revision != data["revision"]:
            raise ValidationError("Minutes have changed. Refresh before editing.")
        meeting.minutes = data["minutes"]
        meeting.revision += 1
        meeting.save(update_fields=["minutes", "revision"])


class Decide(MeetingAction):
    serializer_class = DecisionInput

    def apply(self, meeting, data):
        votes = data.pop("votes")
        ids = {vote["family"] for vote in votes}
        attendance = {
            a.family_id: a for a in meeting.attendance.filter(family_id__in=ids)
        }
        if len(attendance) != len(votes):
            raise ValidationError("Use one vote per attending household.")
        assigned = data.pop("assigned_to")
        due = data.get("deadline")
        if bool(assigned) != bool(due):
            raise ValidationError("Provide both a household and a deadline.")
        if assigned:
            if not Family.objects.filter(
                pk=assigned, community=self.community
            ).exists():
                raise ValidationError("Unknown household.")
            if due < meeting.starts_at.astimezone(ZoneInfo("Asia/Kathmandu")).date():
                raise ValidationError("Deadline precedes the meeting.")
        if meeting.resolutions.filter(motion=data["motion"]).exists():
            raise ValidationError("Motion already recorded.")
        decision = meeting.resolutions.create(
            **data, assigned_to_id=assigned, recorded_by=self.request.user
        )
        MeetingBallot.objects.bulk_create(
            [
                MeetingBallot(
                    resolution=decision,
                    attendee=attendance[v["family"]],
                    choice=v["choice"],
                )
                for v in votes
            ]
        )


class Complete(MeetingAction):
    serializer_class = CompletionInput

    def apply(self, meeting, data):
        decision = get_object_or_404(
            meeting.resolutions, pk=self.kwargs["resolution"], assigned_to__isnull=False
        )
        if decision.completed_at:
            raise ValidationError("Already completed.")
        decision.completion_note = data["completion_note"]
        decision.completed_at = timezone.now()
        decision.completed_by = self.request.user
        decision.save(update_fields=["completion_note", "completed_at", "completed_by"])
