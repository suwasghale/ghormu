"""Owner-reviewed, reversible consolidation of duplicate household registrations."""

import json
from hashlib import sha256

from django.core import signing
from django.core.serializers.json import DjangoJSONEncoder
from django.db import transaction
from django.db.models import F, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import generics, serializers
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

from . import models as m
from .api import AssignedCommunityMixin

PRIVATE = {"Cache-Control": "private, no-store"}
SALT = "community.household-merge.v1"
ACTIVE = ("independent", "optional")


class MergeRequest(serializers.Serializer):
    action = serializers.ChoiceField(choices=["preview", "approve", "reverse"])
    source = serializers.IntegerField(min_value=1)
    target = serializers.IntegerField(min_value=1)
    ticket = serializers.CharField(required=False, max_length=1024)
    reason = serializers.CharField(required=False, max_length=300)
    confirm = serializers.CharField(required=False, max_length=32)
    record = serializers.IntegerField(required=False, min_value=1)


class MergeLog(serializers.ModelSerializer):
    moved_people = serializers.SerializerMethodField()
    moved_payments = serializers.SerializerMethodField()

    def get_moved_people(self, obj) -> int:
        return len(obj.snapshot["people"])

    def get_moved_payments(self, obj) -> int:
        return len(obj.snapshot["payments"])

    class Meta:
        model = m.HouseholdMerge
        fields = (
            "id",
            "source",
            "target",
            "source_code",
            "target_code",
            "reason",
            "approved_at",
            "moved_people",
            "moved_payments",
            "approved_by",
            "reversed_at",
            "reversed_by",
            "reversal_reason",
        )
        read_only_fields = fields


class MergeResult(serializers.Serializer):
    state = serializers.CharField()
    blockers = serializers.ListField(child=serializers.CharField())
    source_name = serializers.CharField()
    target_name = serializers.CharField()
    source_code = serializers.CharField()
    target_code = serializers.CharField()
    people = serializers.ListField(child=serializers.CharField())
    payments = serializers.IntegerField()
    share_profile = serializers.BooleanField()
    ticket = serializers.CharField(required=False)


def related(pair):
    # Include hidden reverse relations (e.g. branch origin). Unknown dependent
    # records block a merge by default rather than silently becoming orphaned.
    for rel in m.Family._meta.get_fields(include_hidden=True):
        if not rel.auto_created or not (rel.one_to_many or rel.one_to_one):
            continue
        model = rel.related_model
        if model == m.HouseholdMerge:
            continue
        field = rel.field.attname
        yield model, field, model._base_manager.filter(**{field + "__in": pair})


def fingerprint(pair):
    # Changes to either roster, ledger, access or related records invalidate approval.
    records = {
        "homes": list(m.Family.all_objects.filter(pk__in=pair).order_by("pk").values())
    }
    for model, field, query in related(pair):
        rows = list(query.order_by("pk").values())
        # Preserve pre-0028 merge digests when neither household has new history.
        if model is m.CeremonyHousehold and not rows:
            continue
        records[model._meta.label + "." + field] = rows
    contributions = m.Contribution.objects.filter(family_id__in=pair)
    for model, links in (
        (m.Ceremony, {"pk__in": contributions.values("ceremony_id")}),
        (m.FamilyProposal, {"contribution__in": contributions}),
        (m.ContributionCorrection, {"contribution__in": contributions}),
    ):
        records[model._meta.label] = list(
            model.objects.filter(**links).order_by("pk").values()
        )
    return sha256(
        json.dumps(records, cls=DjangoJSONEncoder, sort_keys=True).encode()
    ).hexdigest()


def conflicts(source, target):
    problems = set()
    if (
        source.ancestry_id
        and target.ancestry_id
        and source.ancestry_id != target.ancestry_id
    ):
        problems.add("branch")
    if (
        (source.parent_id and source.parent_id != target.parent_id)
        or target.parent_id == source.pk
        or source.aliases
    ):
        problems.add("lineage")
    if (
        m.FamilyPerson.objects.filter(
            family__in=[source, target],
            lineage_parent__family__in=[source, target],
            participation__in=ACTIVE,
            separated=True,
        )
        .exclude(lineage_parent__family_id=F("family_id"))
        .exists()
    ):
        problems.add("lineage")
    if source.handover_plan_id:
        problems.add("handover")
    for model, _field, query in related([source.pk]):
        if (
            model
            not in (
                m.FamilyPerson,
                m.Contribution,
                m.HouseholdContact,
                m.ResidenceChange,
            )
            and query.exists()
        ):
            problems.add(model._meta.model_name)
    payments = m.Contribution.objects.filter(family=source)
    if payments.filter(
        ceremony__in=m.Contribution.objects.filter(family=target).values("ceremony")
    ).exists():
        problems.add("overlap")
    if payments.filter(
        Q(ceremony__host=target) | ~Q(ceremony__host__community=source.community)
    ).exists():
        problems.add("host")
    if (
        payments.exists()
        and m.FamilyAccess.objects.filter(family=target, revoked_at=None).exists()
    ):
        problems.add("familyaccess")
    if m.FamilyProposal.objects.filter(contribution__in=payments).exists():
        problems.add("familyproposal")
    return sorted(problems)


def move(source, target, user):
    people = m.FamilyPerson.objects.filter(family=source)
    payments = m.Contribution.objects.filter(family=source)
    snapshot = {
        "aliases": target.aliases,
        "people": {
            str(p.pk): [p.participation, p.profile_change and str(p.profile_change)]
            for p in people
        },
        "payments": list(payments.values_list("pk", flat=True)),
    }
    if target.people.filter(participation__in=ACTIVE).exists():
        people.filter(participation__in=ACTIVE).update(participation="shared")
    people.update(
        family=target,
        revision=F("revision") + 1,
        profile_change=None,
        edited_by=user,
        updated_at=timezone.now(),
    )
    payments.update(family=target)
    target.aliases = [*target.aliases, source.code]
    if source.legacy_code:
        target.aliases.append(source.legacy_code)
    source.merged_into = target
    for home in (source, target):
        home.revision += 1
        home.save()
    return snapshot


def undo(log, source, target, user, reason):
    if (
        log.reversed_at
        or source.merged_into_id != target.pk
        or fingerprint([source.pk, target.pk]) != log.after
    ):
        raise ValidationError("The households have changed since this merge.")
    for pk, (participation, profile) in log.snapshot["people"].items():
        m.FamilyPerson.objects.filter(pk=pk, family=target).update(
            family=source,
            participation=participation,
            profile_change=profile,
            revision=F("revision") + 1,
            edited_by=user,
            updated_at=timezone.now(),
        )
    m.Contribution.objects.filter(
        family=target, pk__in=log.snapshot["payments"]
    ).update(family=source)
    target.aliases = log.snapshot["aliases"]
    source.merged_into = None
    for home in (source, target):
        home.revision += 1
        home.save()
    log.reversed_at = timezone.now()
    log.reversed_by = user
    log.reversal_reason = reason
    log.save()


class HouseholdMerges(AssignedCommunityMixin, generics.GenericAPIView):
    serializer_class = MergeRequest
    queryset = m.HouseholdMerge.objects.none()
    filter_backends = []

    @extend_schema(responses=MergeLog(many=True))
    def get(self, request, slug):
        logs = m.HouseholdMerge.objects.filter(community=self.community).order_by("-pk")
        return Response(MergeLog(logs, many=True).data, headers=PRIVATE)

    @extend_schema(responses=MergeResult)
    @transaction.atomic
    def post(self, request, slug):
        form = self.get_serializer(data=request.data)
        form.is_valid(raise_exception=True)
        data = form.validated_data
        actor = request.user
        group = get_object_or_404(
            m.Community.objects.select_for_update(),
            pk=self.community.pk,
            administrators=actor,
        )
        pair = [data["source"], data["target"]]
        if pair[0] == pair[1]:
            raise ValidationError("Select distinct households.")
        homes = m.Family.all_objects.select_for_update().filter(community=group)
        source = get_object_or_404(homes, pk=pair[0])
        target = get_object_or_404(homes, pk=pair[1], merged_into=None)
        action = data["action"]
        if action != "preview" and (
            data.get("confirm") != source.code or not data.get("reason")
        ):
            raise ValidationError("Confirm the original code and reason.")
        # Serialize corrections and finalization against the same ceremony rows.
        list(
            m.Ceremony.objects.select_for_update()
            .filter(
                pk__in=m.Contribution.objects.filter(family_id__in=pair).values(
                    "ceremony_id"
                )
            )
            .order_by("pk")
            .values_list("pk", flat=True)
        )
        result = {
            "source_name": source.representative,
            "target_name": target.representative,
            "source_code": source.code,
            "target_code": target.code,
            "state": action,
            "blockers": [],
            "people": list(source.people.values_list("name", flat=True)),
            "payments": m.Contribution.objects.filter(family=source).count(),
            "share_profile": source.people.filter(participation__in=ACTIVE).exists()
            and target.people.filter(participation__in=ACTIVE).exists(),
        }
        if m.RecordingDevice.objects.filter(
            ceremony__host__community=group, finished_at=None
        ).exists():
            result["blockers"].append("recorders")
        if action == "reverse":
            log = get_object_or_404(
                m.HouseholdMerge,
                pk=data.get("record"),
                community=group,
                source=source,
                target=target,
            )
            if result["blockers"]:
                raise ValidationError("Finish the open recorders first.")
            undo(log, source, target, actor, data["reason"])
        else:
            if source.merged_into_id:
                raise ValidationError("This household was already merged.")
            result["blockers"].extend(conflicts(source, target))
            if not result["blockers"]:
                binding = [group.pk, str(actor.pk), *pair, fingerprint(pair)]
                if action == "preview":
                    result["ticket"] = signing.dumps(binding, salt=SALT)
                else:
                    try:
                        approved = signing.loads(
                            data.get("ticket", ""), salt=SALT, max_age=600
                        )
                    except signing.BadSignature:
                        approved = None
                    if approved != binding:
                        raise ValidationError("Review the current households again.")
                    snapshot = move(source, target, actor)
                    m.HouseholdMerge.objects.create(
                        community=group,
                        source=source,
                        target=target,
                        source_code=source.code,
                        target_code=target.code,
                        approved_by=actor,
                        reason=data["reason"],
                        snapshot=snapshot,
                        after=fingerprint(pair),
                    )
            elif action == "approve":
                raise ValidationError("Resolve the conflicts before merging.")
        return Response(result, headers=PRIVATE)
