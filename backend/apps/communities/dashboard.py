from collections import Counter, defaultdict

from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import generics, serializers
from rest_framework.response import Response

from .api import AssignedCommunityMixin
from .invitations import active_households
from .models import (
    Ceremony,
    CeremonyInvitation,
    CeremonyRecord,
    Contribution,
    Family,
    FamilyProposal,
    HouseholdContact,
    SagunNotice,
)


class DashboardEvent(serializers.Serializer):
    id = serializers.IntegerField()
    recipient = serializers.CharField()
    host = serializers.CharField()
    date = serializers.DateField()
    starts_at = serializers.TimeField(allow_null=True)
    venue = serializers.CharField()
    has_notice = serializers.BooleanField()
    closed = serializers.BooleanField()
    acknowledged = serializers.BooleanField()
    invitations = serializers.DictField(child=serializers.IntegerField())
    expected = serializers.IntegerField()
    present = serializers.IntegerField()
    absent = serializers.IntegerField()
    contributed = serializers.IntegerField()
    outside = serializers.IntegerField()
    corrections = serializers.IntegerField()


class DashboardDraft(serializers.Serializer):
    recipient = serializers.CharField()
    host = serializers.CharField()
    date = serializers.DateField(allow_null=True)


class DashboardSnapshot(serializers.Serializer):
    as_of = serializers.DateTimeField()
    registered = serializers.IntegerField()
    active = serializers.IntegerField()
    roles = serializers.DictField(child=serializers.IntegerField())
    areas = serializers.DictField(child=serializers.IntegerField())
    drafts = DashboardDraft(many=True)
    events = DashboardEvent(many=True)


def overview(community):
    registered = Family.objects.filter(community=community).count()
    homes = active_households(community.pk)
    areas = Counter(
        HouseholdContact.objects.filter(
            family__community=community, family_id__in=homes.keys()
        ).values_list("residence", flat=True)
    )
    areas["unknown"] = len(homes) - sum(areas.values())
    # Keep the roster, ledger and replies separate to avoid multiplying counts in joins.
    invited = defaultdict(dict)
    invitations = CeremonyInvitation.objects.filter(
        notice__host__community=community,
        notice__ceremony__host__community=community,
        family__community=community,
    )
    for event, family, state in invitations.values_list(
        "notice__ceremony_id", "family_id", "state"
    ):
        invited[event][family] = state
    visits = defaultdict(Counter)
    records = CeremonyRecord.objects.filter(
        notice__host__community=community,
        invitation__in=invitations,
        section__in=["reply", "visit"],
    )
    for event, section, answer in records.values_list(
        "notice__ceremony_id", "section", "answer"
    ):
        visits[event][section, answer] += 1
    paid = defaultdict(set)
    ledger = Contribution.objects.filter(
        ceremony__host__community=community, family__community=community
    )
    for event, family in ledger.values_list("ceremony_id", "family_id"):
        paid[event].add(family)
    pending = Counter(
        FamilyProposal.objects.filter(
            access__family__community=community,
            access__revoked_at=None,
            decision="pending",
            contribution__in=ledger,
        ).values_list("contribution__ceremony_id", flat=True)
    )
    events = []
    notices = SagunNotice.objects.filter(host__community=community)
    details = {n.ceremony_id: n for n in notices.filter(ceremony__isnull=False)}
    for event in (
        Ceremony.objects.filter(host__community=community)
        .select_related("host")
        .order_by("date", "pk")
    ):
        key = event.pk
        notice = details.get(key)
        roster = invited[key]
        roster.pop(event.host_id, None)
        paid[key].discard(event.host_id)
        events.append(
            {
                "id": key,
                "recipient": event.recipient,
                "date": event.date,
                "host": str(event.host),
                "has_notice": bool(notice),
                "starts_at": notice.starts_at if notice else None,
                "venue": notice.venue if notice else "",
                "closed": event.gift_cost is not None,
                "acknowledged": bool(event.acknowledged_at),
                "invitations": dict(Counter(roster.values())),
                "expected": visits[key]["reply", "attending"],
                "present": visits[key]["visit", "present"],
                "absent": visits[key]["visit", "absent"],
                "contributed": len(paid[key] & roster.keys()),
                "outside": len(paid[key] - roster.keys()),
                "corrections": pending[key],
            }
        )
    drafts = (
        notices.filter(ceremony__isnull=True)
        .select_related("host")
        .order_by("date", "pk")
    )
    return {
        "as_of": timezone.now(),
        "registered": registered,
        "active": len(homes),
        "roles": dict(Counter(homes.values())),
        "areas": dict(areas),
        "events": events,
        "drafts": [
            {"recipient": n.recipient, "date": n.date, "host": str(n.host)}
            for n in drafts
        ],
    }


class Dashboard(AssignedCommunityMixin, generics.GenericAPIView):
    serializer_class = DashboardSnapshot

    @extend_schema(responses=DashboardSnapshot)
    def get(self, request, slug):
        return Response(
            self.get_serializer(overview(self.community)).data,
            headers={"Cache-Control": "private, no-store"},
        )
