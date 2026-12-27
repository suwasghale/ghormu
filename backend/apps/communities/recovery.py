"""Portable, signed community snapshots. Encryption happens on the admin's device."""

import json
from hashlib import sha256
from uuid import uuid4

from django.contrib.auth import get_user_model
from django.core import serializers as fixtures
from django.core import signing
from django.db import IntegrityError, connection, transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import generics, serializers
from rest_framework.response import Response

from . import models as m
from .api import AssignedCommunityMixin

PRIVATE = {"Cache-Control": "private, no-store"}
ARCHIVE = "ghormu.community.archive.v1"
PREVIEW = "ghormu.community.preview.v1"
LIMIT = 8 * 1024 * 1024
# Explicit allowlist. Never serialize accounts, administrator assignments or audit logs.
SCOPE = {
    m.AncestralBranch: "community",
    m.HandoverPlan: "community",
    m.Family: "community",
    m.HouseholdMerge: "community",
    m.FamilyPerson: "family__community",
    m.HandoverMember: "plan__community",
    m.Ceremony: "host__community",
    m.CeremonyHousehold: "ceremony__host__community",
    m.CeremonyCashCount: "ceremony__host__community",
    m.Contribution: "ceremony__host__community",
    m.ContributionCorrection: "contribution__ceremony__host__community",
    m.FamilyAccess: "family__community",
    m.FamilyProposal: "access__family__community",
    m.Meeting: "community",
    m.MeetingAttendance: "meeting__community",
    m.Resolution: "meeting__community",
    m.MeetingBallot: "resolution__meeting__community",
    m.AnnualFee: "community",
    m.TreasuryHandover: "community",
    m.TreasuryEntry: "community",
    m.WelfareRequest: "family__community",
    m.HouseholdChange: "family__community",
    m.VerificationGrant: "ceremony__host__community",
    m.HouseholdContact: "family__community",
    m.ResidenceChange: "family__community",
    m.SagunNotice: "host__community",
    m.CeremonyInvitation: "notice__host__community",
    m.CeremonyRecord: "notice__host__community",
}


class RecoveryInput(serializers.Serializer):
    action = serializers.ChoiceField(choices=["export", "preview", "restore"])
    archive = serializers.CharField(
        required=False, max_length=LIMIT, trim_whitespace=False
    )
    ticket = serializers.CharField(required=False, max_length=1024)
    confirm = serializers.CharField(required=False, max_length=64)


class RecoveryResult(serializers.Serializer):
    state = serializers.CharField()
    created = serializers.DateTimeField(required=False)
    counts = serializers.DictField(child=serializers.IntegerField(), required=False)
    archive = serializers.CharField(required=False)
    ticket = serializers.CharField(required=False)


class RecoveryLog(serializers.ModelSerializer):
    class Meta:
        model = m.RecoveryEvent
        fields = ("actor", "action", "archive_id", "records", "recorded_at")


class InvalidArchive(Exception):
    pass


def scoped(model, community):
    return model._base_manager.filter(**{SCOPE[model]: community})


def collect(community):
    records = []
    for model in SCOPE:
        query = scoped(model, community).order_by("pk")
        if model._meta.many_to_many:
            query = query.prefetch_related(*(f.name for f in model._meta.many_to_many))
        records.extend(json.loads(fixtures.serialize("json", query)))
    return {
        "id": str(uuid4()),
        "community": community.pk,
        "slug": community.slug,
        "prefix": community.code_prefix,
        "created": timezone.now().isoformat(),
        "records": records,
    }


def inspect_archive(payload, group):
    if (payload["community"], payload["slug"], payload["prefix"]) != (
        group.pk,
        group.slug,
        group.code_prefix,
    ):
        raise InvalidArchive
    allowed = {model._meta.label_lower for model in SCOPE}
    if any(row["model"] not in allowed for row in payload["records"]):
        raise InvalidArchive
    objects = list(fixtures.deserialize("python", payload["records"]))
    keys = {model: set() for model in SCOPE}
    for item in objects:
        keys[type(item.object)].add(item.object.pk)
    # Refuse malformed links on export too, before any data leaves this community.
    users = set()
    user = get_user_model()
    keys[m.Community] = {group.pk}
    for item in objects:
        obj = item.object
        for field in obj._meta.fields:
            if not field.is_relation:
                continue
            pk = getattr(obj, field.attname)
            if pk is None:
                continue
            if field.related_model is user:
                users.add(pk)
            elif pk not in keys[field.related_model]:
                raise InvalidArchive
        for name, ids in (item.m2m_data or {}).items():
            if not keys[obj._meta.get_field(name).related_model].issuperset(ids):
                raise InvalidArchive
    if len(user.objects.in_bulk(users)) != len(users):
        raise InvalidArchive
    counts = {model._meta.model_name: len(keys[model]) for model in SCOPE}
    return objects, counts, keys


def restore(objects, actor):
    # Insert only. Preserve timestamps and circular family links; resolve M2M last.
    for item in objects:
        obj = item.object
        if isinstance(obj, m.FamilyAccess) and not obj.revoked_at:
            obj.revoked_at = timezone.now()
            obj.revoked_by = actor
        if isinstance(obj, m.CeremonyInvitation) and obj.state in ("queued", "sending"):
            obj.state = "manual"
        item.object.save_base(raw=True, force_insert=True)
    for item in objects:
        for name, ids in (item.m2m_data or {}).items():
            getattr(item.object, name).add(*ids)
    connection.check_constraints(table_names=[model._meta.db_table for model in SCOPE])


class Recovery(AssignedCommunityMixin, generics.GenericAPIView):
    queryset = m.RecoveryEvent.objects.none()
    serializer_class = RecoveryInput

    @extend_schema(responses=RecoveryLog(many=True))
    def get(self, request, slug):
        rows = m.RecoveryEvent.objects.filter(community=self.community)[:50]
        return Response(RecoveryLog(rows, many=True).data, headers=PRIVATE)

    @extend_schema(responses=RecoveryResult)
    def post(self, request, slug):
        form = self.get_serializer(data=request.data)
        form.is_valid(raise_exception=True)
        values = form.validated_data
        try:
            with transaction.atomic():
                return self.process(request.user, values)
        except (
            signing.BadSignature,
            InvalidArchive,
            IntegrityError,
            fixtures.base.DeserializationError,
        ):
            m.RecoveryEvent.objects.create(
                community=self.community, actor=request.user, action="rejected"
            )
            return Response({"state": "rejected"}, status=400, headers=PRIVATE)

    def process(self, actor, values):
        action = values["action"]
        if (
            action == "export"
            and connection.vendor == "postgresql"
            and not connection.savepoint_ids
        ):
            with connection.cursor() as cursor:
                cursor.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ")
        group = get_object_or_404(
            m.Community.objects.select_for_update(),
            pk=self.community.pk,
            administrators=actor,
        )
        if action == "export":
            payload = collect(group)
            archive = signing.dumps(payload, salt=ARCHIVE, compress=True)
            if len(archive) > LIMIT:
                raise InvalidArchive
        else:
            archive = values.get("archive", "")
            payload = signing.loads(archive, salt=ARCHIVE)
        objects, counts, keys = inspect_archive(payload, group)
        result = {"state": action, "created": payload["created"], "counts": counts}
        if action == "export":
            result["archive"] = archive
        else:
            binding = [str(actor.pk), group.pk, sha256(archive.encode()).hexdigest()]
            if action == "restore" and (
                values.get("confirm") != group.slug
                or signing.loads(values.get("ticket", ""), salt=PREVIEW, max_age=600)
                != binding
            ):
                raise InvalidArchive
            if not objects:
                result["state"] = "empty"
            elif any(
                scoped(model, group).exists()
                for model, path in SCOPE.items()
                if path == "community"
            ):
                result["state"] = "occupied"
            elif any(
                model._base_manager.filter(pk__in=keys[model]).exists()
                for model in SCOPE
            ):
                result["state"] = "conflict"
            elif action == "preview":
                result["ticket"] = signing.dumps(binding, salt=PREVIEW)
            else:
                restore(objects, actor)
        m.RecoveryEvent.objects.create(
            community=group,
            actor=actor,
            action=result["state"],
            archive_id=payload["id"],
            records=len(objects),
        )
        return Response(result, headers=PRIVATE)
