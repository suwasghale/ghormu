from collections import Counter, defaultdict

from django.db.models import F
from rest_framework import serializers

from .models import CeremonyInvitation, CeremonyRecord, FamilyProposal, SagunNotice


class CeremonyReadiness(serializers.Serializer):
    search_names = serializers.DictField(
        child=serializers.ListField(child=serializers.CharField()), required=False
    )
    expected = serializers.ListField(child=serializers.IntegerField(), allow_null=True)
    areas = serializers.DictField(child=serializers.CharField())
    invitations = serializers.DictField(child=serializers.IntegerField())
    present = serializers.IntegerField()
    absent = serializers.IntegerField()
    attending = serializers.IntegerField()
    requests = serializers.IntegerField()


def readiness_by_event(community, assigned_event=None, *, include_search=False):
    notices = SagunNotice.objects.filter(
        host__community=community, ceremony__host=F("host")
    )
    requests = FamilyProposal.objects.filter(
        contribution__ceremony__host__community=community, decision="pending"
    )
    if assigned_event:
        notices = notices.filter(ceremony_id=assigned_event)
        requests = requests.filter(contribution__ceremony_id=assigned_event)
    pending = Counter(requests.values_list("contribution__ceremony_id", flat=True))
    roster = {event: {} for event in notices.values_list("ceremony_id", flat=True)}
    invites = CeremonyInvitation.objects.filter(
        notice__in=notices, family__community=community
    ).exclude(family_id=F("notice__host_id"))
    areas = defaultdict(dict)
    search_names = defaultdict(dict)
    for event, family, state, area, names, clan, branch, group in invites.values_list(
        "notice__ceremony_id",
        "family_id",
        "state",
        "family__notification_contact__residence",
        "family__notification_contact__collection_names",
        "family__ancestry__clan",
        "family__ancestry__name",
        "family__ancestry__community_id",
    ):
        if include_search:
            labels = [clan, branch] if group == community.pk else []
            labels.extend(n.strip() for n in (names or "").split(","))
            if any(labels):
                search_names[event][str(family)] = list(
                    dict.fromkeys(filter(None, labels))
                )
        if area in ("ghormu", "bramrang", "arukharka", "other"):
            areas[event][str(family)] = area
        roster.setdefault(event, {})[family] = state
    visits = defaultdict(Counter)
    records = CeremonyRecord.objects.filter(
        invitation__in=invites,
        notice_id=F("invitation__notice_id"),
        section__in=("visit", "reply"),
    )
    for event, section, answer in records.values_list(
        "notice__ceremony_id", "section", "answer"
    ):
        visits[event][section, answer] += 1

    def snapshot(event):
        invited = roster.get(event)
        return {
            **({"search_names": search_names[event]} if search_names[event] else {}),
            "areas": areas[event],
            "expected": sorted(invited) if invited is not None else None,
            "invitations": dict(Counter((invited or {}).values())),
            "present": visits[event]["visit", "present"],
            "absent": visits[event]["visit", "absent"],
            "attending": visits[event]["reply", "attending"],
            "requests": pending[event],
        }

    return snapshot
