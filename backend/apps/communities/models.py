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


class Family(models.Model):
    def __str__(self):
        return f"{self.code} · {self.representative}"

    community = models.ForeignKey(Community, on_delete=models.PROTECT)
    code = models.CharField(max_length=32)
    representative = models.CharField(max_length=120)
    parent = models.ForeignKey("self", null=True, blank=True, on_delete=models.PROTECT)

    class Meta:
        ordering = ["code"]
        constraints = [
            models.UniqueConstraint(
                fields=["community", "code"], name="community_family_code"
            )
        ]


class Ceremony(models.Model):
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
    gift_cost = models.DecimalField(max_digits=14, decimal_places=2, null=True)

    class Meta:
        ordering = ["-date", "-pk"]


class Contribution(models.Model):
    def __str__(self):
        return f"{self.contributor} · NPR {self.amount}"

    ceremony = models.ForeignKey(Ceremony, on_delete=models.PROTECT)
    family = models.ForeignKey(Family, on_delete=models.PROTECT)
    contributor = models.CharField(max_length=120)
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    recorded_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    recorded_at = models.DateTimeField(auto_now_add=True)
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
                condition=models.Q(amount__gt=0), name="positive_contribution"
            ),
        ]
