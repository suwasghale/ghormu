import uuid

from django.conf import settings
from django.db import models


class Community(models.Model):
    slug = models.SlugField(unique=True)
    name = models.CharField(max_length=80)
    nepali_name = models.CharField(max_length=80)
    code_prefix = models.CharField(max_length=8, unique=True)
    administrators = models.ManyToManyField(settings.AUTH_USER_MODEL, blank=True)

    def __str__(self):
        return self.name


class AncestralBranch(models.Model):
    community = models.ForeignKey(Community, on_delete=models.PROTECT)
    clan = models.CharField(max_length=80)
    name = models.CharField(max_length=80)
    number = models.PositiveIntegerField()

    class Meta:
        ordering = ["number"]
        constraints = [
            models.UniqueConstraint(
                fields=["community", "number"], name="branch_number"
            ),
            models.UniqueConstraint(
                fields=["community", "clan", "name"], name="branch_name"
            ),
        ]

    def __str__(self):
        return f"{self.number:02} · {self.clan} / {self.name}"


class HandoverPlan(models.Model):
    """One version of a shared priority list. Changes create a new version."""

    id = models.UUIDField(primary_key=True, editable=False)
    community = models.ForeignKey(Community, on_delete=models.PROTECT)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    created_at = models.DateTimeField(auto_now_add=True)
    assignments = models.JSONField()

    def __str__(self):
        return str(self.pk)


class ActiveFamilies(models.Manager):
    def get_queryset(self):
        return super().get_queryset().filter(merged_into__isnull=True)


class Family(models.Model):
    objects = ActiveFamilies()
    all_objects = models.Manager()
    merged_into = models.ForeignKey(
        "self", null=True, on_delete=models.PROTECT, related_name="+", editable=False
    )
    aliases = models.JSONField(default=list, blank=True, editable=False)

    handover_plan = models.ForeignKey(
        HandoverPlan, null=True, editable=False, on_delete=models.PROTECT
    )

    ancestry = models.ForeignKey(AncestralBranch, null=True, on_delete=models.PROTECT)
    serial = models.PositiveIntegerField(null=True, editable=False)
    legacy_code = models.CharField(max_length=32, null=True, editable=False)
    registration_id = models.UUIDField(null=True, unique=True, editable=False)

    def __str__(self):
        return f"{self.code} · {self.representative}"

    community = models.ForeignKey(Community, on_delete=models.PROTECT)
    code = models.CharField(max_length=32)
    representative = models.CharField(max_length=120)
    alternate_name = models.CharField(max_length=120, blank=True)
    representative_person = models.ForeignKey(
        "FamilyPerson",
        null=True,
        editable=False,
        related_name="+",
        on_delete=models.PROTECT,
    )
    revision = models.PositiveIntegerField(default=0, editable=False)
    parent = models.ForeignKey("self", null=True, blank=True, on_delete=models.PROTECT)

    class Meta:
        ordering = ["code"]
        constraints = [
            models.UniqueConstraint(
                fields=["community", "code"], name="community_family_code"
            ),
            models.UniqueConstraint(
                fields=["community", "legacy_code"], name="previous_household_code"
            ),
            models.UniqueConstraint(
                fields=["ancestry", "serial"], name="ancestral_household_serial"
            ),
            models.CheckConstraint(
                condition=(
                    models.Q(ancestry__isnull=True, serial__isnull=True)
                    | models.Q(
                        ancestry__isnull=False, serial__isnull=False, serial__gt=0
                    )
                ),
                name="household_serial_with_branch",
            ),
        ]


class HandoverMember(models.Model):
    plan = models.ForeignKey(
        HandoverPlan, on_delete=models.CASCADE, related_name="members"
    )
    person = models.ForeignKey("FamilyPerson", on_delete=models.PROTECT)
    household = models.ForeignKey(Family, on_delete=models.PROTECT)
    priority = models.PositiveIntegerField()

    def __str__(self):
        return f"{self.priority} · {self.person}"

    class Meta:
        ordering = ["priority"]
        constraints = [
            models.UniqueConstraint(
                fields=["plan", "person"], name="handover_member_once"
            ),
            models.UniqueConstraint(
                fields=["plan", "priority"], name="handover_unique_priority"
            ),
        ]


class Ceremony(models.Model):
    acknowledged_at = models.DateTimeField(null=True, editable=False)
    acknowledged_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        editable=False,
        on_delete=models.PROTECT,
        related_name="+",
    )
    received_by_name = models.CharField(max_length=120, blank=True, editable=False)

    verified_by = models.ForeignKey(
        HandoverMember, null=True, editable=False, on_delete=models.PROTECT
    )
    verification_grant = models.ForeignKey(
        "VerificationGrant",
        null=True,
        editable=False,
        on_delete=models.PROTECT,
        related_name="+",
    )
    verifier_label = models.CharField(max_length=380, blank=True, editable=False)

    def __str__(self):
        return f"{self.date} · {self.recipient}"

    host = models.ForeignKey(Family, on_delete=models.PROTECT)
    kind = models.CharField(
        max_length=12,
        choices=[
            ("marriage", "Marriage"),
            ("chhewar", "Chhewar"),
            ("gufa_basne", "Gufa Basne"),
            ("other", "Other"),
        ],
    )
    date = models.DateField()
    recipient = models.CharField(max_length=120)
    finalized_at = models.DateTimeField(null=True, editable=False)
    finalized_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, editable=False, on_delete=models.PROTECT
    )
    gift_cost = models.DecimalField(max_digits=14, decimal_places=2, null=True)

    class Meta:
        ordering = ["-date", "-pk"]


class Contribution(models.Model):
    items = models.JSONField(default=list, blank=True)

    def __str__(self):
        return f"{self.contributor} · NPR {self.amount}"

    ceremony = models.ForeignKey(Ceremony, on_delete=models.PROTECT)
    family = models.ForeignKey(Family, on_delete=models.PROTECT)
    contributor = models.CharField(max_length=120)
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    recorded_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    recorded_at = models.DateTimeField(auto_now_add=True)
    revision = models.PositiveIntegerField(default=0, editable=False)
    submission_id = models.UUIDField(null=True, editable=False)

    class Meta:
        ordering = ["pk"]
        constraints = [
            models.UniqueConstraint(
                fields=["ceremony", "family"], name="one_family_per_ceremony"
            ),
            models.UniqueConstraint(
                fields=["ceremony", "submission_id"], name="ceremony_submission_id"
            ),
            models.CheckConstraint(
                condition=models.Q(amount__gt=0)
                | (models.Q(amount=0) & ~models.Q(items=[])),
                name="cash_or_goods",
            ),
        ]


class ContributionCorrection(models.Model):
    """Append-only through the API. The original recorded_by/at never change."""

    def __str__(self):
        return f"{self.contribution_id} · v{self.revision}"

    contribution = models.ForeignKey(
        Contribution, related_name="corrections", on_delete=models.PROTECT
    )
    revision = models.PositiveIntegerField()
    request_id = models.UUIDField()
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    changed_at = models.DateTimeField(auto_now_add=True)
    reason = models.CharField(max_length=500)
    previous_items = models.JSONField(default=list, blank=True)
    items = models.JSONField(default=list, blank=True)
    previous_contributor = models.CharField(max_length=120)
    previous_amount = models.DecimalField(max_digits=12, decimal_places=2)
    contributor = models.CharField(max_length=120)
    amount = models.DecimalField(max_digits=12, decimal_places=2)

    class Meta:
        ordering = ["revision"]
        constraints = [
            models.UniqueConstraint(
                fields=["contribution", "revision"], name="unique_contribution_revision"
            ),
            models.UniqueConstraint(
                fields=["contribution", "request_id"], name="unique_correction_request"
            ),
        ]


class FamilyAccess(models.Model):
    def __str__(self):
        return f"{self.family_id} / {self.member_id}"

    family = models.ForeignKey(Family, on_delete=models.PROTECT)
    member = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    granted_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, related_name="+", on_delete=models.PROTECT
    )
    granted_at = models.DateTimeField(auto_now_add=True)
    revoked_at = models.DateTimeField(null=True)
    revoked_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, related_name="+", on_delete=models.PROTECT
    )

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["family", "member"],
                condition=models.Q(revoked_at__isnull=True),
                name="active_household_access",
            )
        ]


class FamilyProposal(models.Model):
    def __str__(self):
        return f"{self.contribution_id} / {self.decision}"

    access = models.ForeignKey(FamilyAccess, on_delete=models.CASCADE)
    submission_id = models.UUIDField(null=True, editable=False)
    contribution = models.ForeignKey(Contribution, on_delete=models.PROTECT)
    expected_revision = models.PositiveIntegerField()
    contributor = models.CharField(max_length=120)
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    reason = models.CharField(max_length=500)
    created_at = models.DateTimeField(auto_now_add=True)
    decision = models.CharField(max_length=12, default="pending")
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, related_name="+", on_delete=models.PROTECT
    )
    reviewed_at = models.DateTimeField(null=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["access", "submission_id"], name="family_correction_retry"
            ),
            models.UniqueConstraint(
                fields=["access", "contribution"],
                condition=models.Q(decision="pending"),
                name="pending_family_proposal",
            ),
        ]


class Meeting(models.Model):
    def __str__(self):
        return self.title

    community = models.ForeignKey(Community, on_delete=models.PROTECT)
    title = models.CharField(max_length=160)
    venue = models.CharField(max_length=160)
    starts_at = models.DateTimeField()
    agenda = models.TextField(max_length=4000)
    minutes = models.TextField(max_length=12000, blank=True)
    revision = models.PositiveIntegerField(default=0)
    organizer = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)

    class Meta:
        ordering = ["-starts_at", "-pk"]
        constraints = [
            models.UniqueConstraint(
                fields=["community", "title", "starts_at"], name="meeting_time_title"
            )
        ]


class MeetingAttendance(models.Model):
    def __str__(self):
        return f"{self.meeting_id} / {self.family_id}"

    meeting = models.ForeignKey(
        Meeting, related_name="attendance", on_delete=models.PROTECT
    )
    family = models.ForeignKey(Family, on_delete=models.PROTECT)
    recorded_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    recorded_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["meeting", "family"], name="one_meeting_household"
            )
        ]


class Resolution(models.Model):
    def __str__(self):
        return self.motion

    meeting = models.ForeignKey(
        Meeting, related_name="resolutions", on_delete=models.PROTECT
    )
    motion = models.CharField(max_length=800)
    outcome = models.CharField(
        max_length=12,
        choices=[
            ("adopted", "Adopted"),
            ("rejected", "Rejected"),
            ("deferred", "Deferred"),
        ],
    )
    assigned_to = models.ForeignKey(
        Family, null=True, blank=True, on_delete=models.PROTECT
    )
    deadline = models.DateField(null=True, blank=True)
    recorded_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    completed_at = models.DateTimeField(null=True)
    completed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, related_name="+", on_delete=models.PROTECT
    )
    completion_note = models.CharField(max_length=500, blank=True)

    class Meta:
        ordering = ["pk"]
        constraints = [
            models.UniqueConstraint(
                fields=["meeting", "motion"], name="one_meeting_motion"
            ),
        ]


class MeetingBallot(models.Model):
    def __str__(self):
        return f"{self.resolution_id} / {self.attendee_id}"

    resolution = models.ForeignKey(
        Resolution, related_name="ballots", on_delete=models.PROTECT
    )
    attendee = models.ForeignKey(MeetingAttendance, on_delete=models.PROTECT)
    choice = models.CharField(
        max_length=8, choices=[("yes", "Yes"), ("no", "No"), ("abstain", "Abstain")]
    )

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["resolution", "attendee"], name="one_motion_ballot"
            )
        ]


class AnnualFee(models.Model):
    community = models.ForeignKey(Community, on_delete=models.PROTECT)
    year = models.PositiveSmallIntegerField()
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    households = models.ManyToManyField(Family)
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    recorded_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.community_id} / {self.year}"

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["community", "year"], name="annual_fee_year"
            ),
            models.CheckConstraint(
                condition=models.Q(amount__gt=0), name="annual_fee_positive"
            ),
        ]


class TreasuryHandover(models.Model):
    community = models.ForeignKey(Community, on_delete=models.PROTECT)
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    recipient = models.ForeignKey(
        settings.AUTH_USER_MODEL, related_name="+", on_delete=models.PROTECT
    )
    recorded_at = models.DateTimeField(auto_now_add=True)
    last_entry = models.PositiveBigIntegerField()
    general = models.DecimalField(max_digits=18, decimal_places=2)
    savings = models.DecimalField(max_digits=18, decimal_places=2)
    emergency = models.DecimalField(max_digits=18, decimal_places=2)
    note = models.CharField(max_length=300)

    def __str__(self):
        return f"{self.community_id} / {self.recorded_at}"


class TreasuryKind(models.TextChoices):
    INCOME = "income", "Income"
    EXPENSE = "expense", "Expense"
    FEE = "fee", "Fee payment"


class TreasuryEntry(models.Model):
    community = models.ForeignKey(Community, on_delete=models.PROTECT)
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    submission_id = models.UUIDField()
    handover = models.ForeignKey(TreasuryHandover, null=True, on_delete=models.PROTECT)
    recorded_at = models.DateTimeField(auto_now_add=True)
    date = models.DateField()
    reference = models.CharField(max_length=80)
    fund = models.CharField(
        max_length=12,
        choices=[
            ("general", "General"),
            ("savings", "Savings"),
            ("emergency", "Emergency"),
        ],
    )
    kind = models.CharField(
        max_length=10,
        choices=TreasuryKind.choices,
    )
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    note = models.CharField(max_length=300)
    family = models.ForeignKey(Family, null=True, on_delete=models.PROTECT)
    fee = models.ForeignKey(AnnualFee, null=True, on_delete=models.PROTECT)
    reversal_of = models.OneToOneField(
        "self", null=True, on_delete=models.PROTECT, related_name="reversal"
    )

    def __str__(self):
        return self.reference

    class Meta:
        ordering = ["pk"]
        constraints = [
            models.UniqueConstraint(
                fields=["community", "submission_id"], name="treasury_retry"
            ),
            models.UniqueConstraint(
                fields=["community", "reference"], name="treasury_reference"
            ),
            models.CheckConstraint(
                condition=models.Q(amount__gt=0), name="treasury_positive"
            ),
            models.CheckConstraint(
                condition=(
                    models.Q(
                        kind="fee",
                        family__isnull=False,
                        fee__isnull=False,
                        fund="general",
                    )
                    | models.Q(
                        kind__in=["income", "expense"],
                        family__isnull=True,
                        fee__isnull=True,
                    )
                ),
                name="treasury_fee_household",
            ),
        ]


class WelfareRequest(models.Model):
    family = models.ForeignKey(Family, on_delete=models.PROTECT)
    applicant = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    submission_id = models.UUIDField()
    submitted_at = models.DateTimeField(auto_now_add=True)
    category = models.CharField(
        max_length=16,
        choices=[
            ("medical", "Medical"),
            ("bereavement", "Bereavement"),
            ("disaster", "Disaster relief"),
            ("education", "Education"),
        ],
    )
    requested = models.DecimalField(max_digits=12, decimal_places=2)
    details = models.CharField(max_length=600)
    reviewer = models.ForeignKey(
        settings.AUTH_USER_MODEL, related_name="+", null=True, on_delete=models.PROTECT
    )
    reviewed_at = models.DateTimeField(null=True)
    approved = models.DecimalField(max_digits=12, decimal_places=2, null=True)
    decision_note = models.CharField(max_length=300, blank=True)
    payment = models.OneToOneField(TreasuryEntry, null=True, on_delete=models.PROTECT)

    def __str__(self):
        return f"Welfare request #{self.pk}"

    class Meta:
        ordering = ["-pk"]
        constraints = [
            models.UniqueConstraint(
                fields=["applicant", "submission_id"], name="welfare_retry"
            ),
            models.CheckConstraint(
                condition=models.Q(requested__gt=0), name="welfare_positive"
            ),
            models.CheckConstraint(
                condition=(
                    models.Q(
                        approved__isnull=True,
                        reviewer__isnull=True,
                        reviewed_at__isnull=True,
                        payment__isnull=True,
                    )
                    | models.Q(
                        approved__isnull=False,
                        approved__gte=0,
                        approved__lte=models.F("requested"),
                        reviewer__isnull=False,
                        reviewed_at__isnull=False,
                    )
                ),
                name="welfare_decision",
            ),
            models.CheckConstraint(
                condition=models.Q(payment__isnull=True) | models.Q(approved__gt=0),
                name="welfare_payment_approved",
            ),
        ]


class KinshipRole(models.TextChoices):
    UNSET = "unset", "Unclassified"
    MAIN = "main", "Main family"
    CHELI = "cheli", "Cheli"
    BHANJA = "bhanja", "Bhanja"
    BHANJI = "bhanji", "Bhanji"
    SON = "son", "Next generation son"
    DAUGHTER = "daughter", "Next generation daughter"


class FamilyPerson(models.Model):
    """An individual, independent of the family register's household branches."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    family = models.ForeignKey(Family, on_delete=models.PROTECT, related_name="people")
    name = models.CharField(max_length=120)
    alternate_name = models.CharField(max_length=120, blank=True)

    class Participation(models.TextChoices):
        REVIEW = "review", "Needs review"
        INDEPENDENT = "independent", "Independent household"
        SHARED = "shared", "Shares household"
        OPTIONAL = "optional", "Optional"
        EXEMPT = "exempt", "Exempt"

    role = models.CharField(
        max_length=12, choices=KinshipRole, default=KinshipRole.UNSET
    )
    lineage_parent = models.ForeignKey(
        "self", null=True, on_delete=models.PROTECT, related_name="lineage_children"
    )
    married = models.BooleanField(default=False)
    separated = models.BooleanField(default=False)
    participation = models.CharField(
        max_length=12, choices=Participation, default=Participation.REVIEW
    )
    exemption_reason = models.CharField(max_length=200, blank=True)
    deceased_on = models.DateField(null=True, blank=True, editable=False)
    continued_role = models.CharField(max_length=12, blank=True, editable=False)
    profile_change = models.UUIDField(null=True, editable=False)
    birth_year = models.PositiveSmallIntegerField(null=True, blank=True)
    parents = models.ManyToManyField(
        "self", symmetrical=False, related_name="children", blank=True
    )
    partners = models.ManyToManyField("self", blank=True)
    revision = models.PositiveIntegerField(default=1)
    edited_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return self.name

    class Meta:
        ordering = ["name", "pk"]
        constraints = [
            models.UniqueConstraint(
                fields=["family"],
                condition=models.Q(participation__in=["independent", "optional"]),
                name="one_contributing_profile_per_home",
            )
        ]


class HouseholdChange(models.Model):
    effective_on = models.DateField(null=True, editable=False)
    submission_id = models.UUIDField(unique=True)
    family = models.ForeignKey(Family, on_delete=models.PROTECT)
    branch = models.OneToOneField(
        Family, null=True, related_name="+", on_delete=models.PROTECT
    )
    previous = models.CharField(max_length=120)
    representative = models.CharField(max_length=120)
    branch_head = models.CharField(max_length=120, blank=True)
    moved = models.JSONField()
    reason = models.CharField(max_length=300)
    payload = models.JSONField()
    recorded_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    recorded_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.family} ({self.recorded_at})"


class VerificationGrant(models.Model):
    id = models.UUIDField(primary_key=True, editable=False)
    ceremony = models.ForeignKey(
        Ceremony, on_delete=models.PROTECT, related_name="grants"
    )
    member = models.ForeignKey(HandoverMember, on_delete=models.PROTECT)
    delegate = models.ForeignKey(FamilyPerson, on_delete=models.PROTECT)
    household = models.ForeignKey(Family, on_delete=models.PROTECT)
    recorded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+"
    )
    recorded_at = models.DateTimeField(auto_now_add=True)
    reason = models.CharField(max_length=240)
    revoked_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, on_delete=models.PROTECT, related_name="+"
    )
    revoked_at = models.DateTimeField(null=True)
    revocation_id = models.UUIDField(null=True, unique=True)
    revocation_reason = models.CharField(max_length=240, blank=True)

    def __str__(self):
        return f"{self.ceremony_id} · {self.delegate}"

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["ceremony", "member"],
                condition=models.Q(revoked_at__isnull=True),
                name="one_grant_per_verifier",
            )
        ]


class HouseholdContact(models.Model):
    collection_names = models.CharField(max_length=240, blank=True)
    family = models.OneToOneField(
        Family, on_delete=models.PROTECT, related_name="notification_contact"
    )
    residence = models.CharField(
        max_length=12,
        choices=[
            ("ghormu", "Ghormu"),
            ("bramrang", "Bramrang"),
            ("arukharka", "Arukharka"),
            ("other", "Others"),
        ],
    )
    place = models.CharField(max_length=100, blank=True)
    recipient = models.CharField(max_length=120, blank=True)
    email = models.EmailField(blank=True)
    phone = models.CharField(max_length=32, blank=True)
    backup_name = models.CharField(max_length=120, blank=True)
    backup_email = models.EmailField(blank=True)
    backup_phone = models.CharField(max_length=32, blank=True)
    channel = models.CharField(
        max_length=8,
        choices=[("manual", "Manual"), ("phone", "Phone"), ("email", "Email")],
    )
    notice_language = models.CharField(
        max_length=2, choices=[("ne", "Nepali"), ("en", "English")]
    )
    revision = models.PositiveIntegerField()
    submission_id = models.UUIDField(unique=True)
    updated_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return self.family.code


class ResidenceChange(models.Model):
    family = models.ForeignKey(Family, on_delete=models.PROTECT)
    residence = models.CharField(max_length=12)
    place = models.CharField(max_length=100, blank=True)
    recorded_at = models.DateTimeField(auto_now_add=True)
    recorded_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)

    def __str__(self):
        return f"{self.family.code} · {self.residence}"


class SagunNotice(models.Model):
    id = models.UUIDField(primary_key=True)
    host = models.ForeignKey(Family, on_delete=models.PROTECT)
    recipient = models.CharField(max_length=120)
    kind = models.CharField(
        max_length=12, choices=Ceremony._meta.get_field("kind").choices
    )
    date = models.DateField(null=True)
    starts_at = models.TimeField(null=True)
    venue = models.CharField(max_length=160, blank=True)
    received_on = models.DateField(null=True)
    received_by = models.ForeignKey(FamilyPerson, null=True, on_delete=models.PROTECT)
    receiving_family = models.ForeignKey(
        Family, null=True, on_delete=models.PROTECT, related_name="+"
    )
    receiver_label = models.CharField(max_length=160, blank=True)
    item = models.CharField(max_length=80, blank=True)
    ceremony = models.OneToOneField(Ceremony, null=True, on_delete=models.PROTECT)
    revision = models.PositiveIntegerField(default=0)
    submission_id = models.UUIDField()
    updated_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"{self.recipient} · {self.host_id}"


class CeremonyInvitation(models.Model):
    class State(models.TextChoices):
        QUEUED = "queued", "Scheduled"
        SENDING = "sending", "Sending"
        SENT = "sent", "Accepted by mail server"
        MANUAL = "manual", "Manual follow-up"
        FAILED = "failed", "Email failed"
        UNKNOWN = "unknown", "Check delivery"
        DONE = "done", "Contacted manually"
        CLOSED = "closed", "Closed"

    notice = models.ForeignKey(
        SagunNotice, on_delete=models.PROTECT, related_name="invitations"
    )
    family = models.ForeignKey(Family, on_delete=models.PROTECT)
    wave = models.PositiveSmallIntegerField()
    due_at = models.DateTimeField()
    state = models.CharField(max_length=10, choices=State)
    attempts = models.PositiveSmallIntegerField(default=0)
    attempted_at = models.DateTimeField(null=True)
    completed_at = models.DateTimeField(null=True)
    completed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, on_delete=models.PROTECT
    )

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=("notice", "family"), name="one_invitation_per_household"
            )
        ]
        indexes = [models.Index(fields=["state", "due_at"], name="invitation_due")]

    def __str__(self):
        return f"{self.notice_id} · {self.family_id}"


class CeremonyRecord(models.Model):
    notice = models.ForeignKey(
        SagunNotice, related_name="records", on_delete=models.PROTECT
    )
    invitation = models.ForeignKey(
        CeremonyInvitation, null=True, on_delete=models.PROTECT, related_name="records"
    )
    section = models.CharField(max_length=12)
    answer = models.CharField(max_length=16, blank=True)
    representative = models.CharField(max_length=120, blank=True)
    checks = models.JSONField(default=list)
    revision = models.PositiveIntegerField()
    submission_id = models.UUIDField()
    updated_at = models.DateTimeField(auto_now=True)
    updated_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["invitation", "section"], name="one_ceremony_record_per_section"
            ),
            models.UniqueConstraint(
                fields=["notice"],
                condition=models.Q(invitation__isnull=True),
                name="one_ceremony_checklist",
            ),
        ]

    def __str__(self):
        return f"{self.notice_id} · {self.section} · {self.invitation_id}"


class RecoveryEvent(models.Model):
    community = models.ForeignKey(Community, on_delete=models.PROTECT)
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL
    )
    action = models.CharField(max_length=16)
    archive_id = models.UUIDField(null=True)
    records = models.PositiveIntegerField(default=0)
    recorded_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-pk"]

    def __str__(self):
        return f"{self.community_id} / {self.action} / {self.recorded_at}"


class CommunityAssignment(models.Model):
    class Role(models.TextChoices):
        SECRETARY = "secretary", "Secretary"
        TREASURER = "treasurer", "Treasurer"
        COLLECTOR = "collector", "Collector"
        VERIFIER = "verifier", "Verifier"
        AUDITOR = "auditor", "Auditor"

    community = models.ForeignKey(
        Community, on_delete=models.CASCADE, related_name="assignments"
    )
    member = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="community_assignments",
    )
    role = models.CharField(max_length=12, choices=Role.choices)
    ceremony = models.ForeignKey(Ceremony, on_delete=models.CASCADE, null=True)
    granted_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+"
    )
    granted_at = models.DateTimeField(auto_now_add=True)
    revoked_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+", null=True
    )
    revoked_at = models.DateTimeField(null=True)

    class Meta:
        ordering = ["-pk"]
        constraints = [
            models.UniqueConstraint(
                fields=["community", "member"],
                condition=models.Q(revoked_at__isnull=True),
                name="one_active_community_role",
            ),
            models.CheckConstraint(
                condition=(
                    models.Q(role__in=["collector", "verifier"], ceremony__isnull=False)
                    | models.Q(
                        role__in=["secretary", "treasurer", "auditor"],
                        ceremony__isnull=True,
                    )
                ),
                name="community_role_scope",
            ),
        ]

    def __str__(self):
        return f"{self.community_id} / {self.member_id} / {self.role}"


class RecordingDevice(models.Model):
    assigned_families = models.JSONField(default=list, blank=True)
    ceremony = models.ForeignKey(
        Ceremony, on_delete=models.CASCADE, related_name="recorders"
    )
    account = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+"
    )
    token = models.UUIDField(unique=True, editable=False)
    label = models.CharField(max_length=60)
    registered_at = models.DateTimeField(auto_now_add=True)
    synced_at = models.DateTimeField(null=True)
    finished_at = models.DateTimeField(null=True)
    released_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+", null=True
    )
    reason = models.CharField(max_length=240, blank=True)

    class Meta:
        ordering = ["pk"]

    def __str__(self):
        return f"{self.ceremony_id} / {self.label} / {self.pk}"


class HouseholdMerge(models.Model):
    community = models.ForeignKey(Community, on_delete=models.PROTECT)
    source = models.ForeignKey(Family, on_delete=models.PROTECT, related_name="+")
    target = models.ForeignKey(Family, on_delete=models.PROTECT, related_name="+")
    source_code = models.CharField(max_length=32)
    target_code = models.CharField(max_length=32)
    approved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+"
    )
    approved_at = models.DateTimeField(auto_now_add=True)
    reason = models.CharField(max_length=300)
    snapshot = models.JSONField()
    after = models.CharField(max_length=64)
    reversed_at = models.DateTimeField(null=True)
    reversed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, null=True, related_name="+"
    )
    reversal_reason = models.CharField(max_length=300, blank=True)

    def __str__(self):
        return f"{self.source_code} → {self.target_code}"


class CeremonyCashCount(models.Model):
    """Append-only cash observation against one collector's exact receipt revisions."""

    def __str__(self):
        return f"{self.ceremony_id} · {self.collector_id} · NPR {self.counted}"

    ceremony = models.ForeignKey(
        Ceremony, on_delete=models.PROTECT, related_name="cash_counts"
    )
    collector = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+"
    )
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+"
    )
    recorded_at = models.DateTimeField(auto_now_add=True)
    request_id = models.UUIDField()
    basis = models.JSONField()
    expected = models.DecimalField(max_digits=18, decimal_places=2)
    counted = models.DecimalField(max_digits=18, decimal_places=2)
    denominations = models.JSONField(default=dict)
    loose = models.DecimalField(max_digits=18, decimal_places=2)
    reason = models.CharField(max_length=500, blank=True)

    class Meta:
        ordering = ["pk"]
        constraints = [
            models.UniqueConstraint(
                fields=["ceremony", "request_id"], name="unique_ceremony_cash_request"
            ),
        ]


class CeremonyHousehold(models.Model):
    """Household identity and participation at official Sagun confirmation."""

    ceremony = models.ForeignKey(Ceremony, on_delete=models.PROTECT)
    family = models.ForeignKey(Family, on_delete=models.PROTECT)
    representative = models.CharField(max_length=120)
    role = models.CharField(max_length=12, blank=True)
    status = models.CharField(
        max_length=12,
        choices=[(key, key) for key in ("host", "invited", "optional", "exempt")],
    )

    def __str__(self):
        return f"{self.ceremony_id} · {self.family_id} · {self.status}"

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["ceremony", "family"], name="unique_ceremony_household"
            ),
        ]
