"""
Django admin: a fallback editor at /django-admin/. Day-to-day editing
happens in the site's own admin at /admin.
"""

from zoneinfo import ZoneInfo

from django import forms
from django.contrib import admin
from django.core.exceptions import ValidationError
from django.utils import timezone

from apps.public_content.models import (
    ArchiveItem,
    EmergencyContact,
    Event,
    MapPlace,
    Post,
    Project,
    ProjectFinance,
    ProjectUpdate,
    TransportService,
    VillageIssue,
    VillageUpdate,
)


@admin.register(Post)
class PostAdmin(admin.ModelAdmin):
    list_display = (
        "title_ne",
        "title_en",
        "kind",
        "status",
        "is_pinned",
        "published_at",
    )
    list_filter = ("kind", "status", "is_pinned")
    search_fields = ("title_ne", "title_en", "slug")


@admin.register(Event)
class EventAdmin(admin.ModelAdmin):
    list_display = ("title_ne", "category", "starts_on", "ends_on", "status")
    list_filter = ("category", "status")
    search_fields = ("title_ne", "title_en")


@admin.register(ProjectUpdate)
class ProjectUpdateAdmin(admin.ModelAdmin):
    list_display = (
        "title_ne",
        "project",
        "update_type",
        "recorded_on",
        "progress",
        "status",
    )
    list_filter = ("project", "update_type", "status")
    search_fields = ("title_ne", "title_en")


@admin.register(ProjectFinance)
class ProjectFinanceAdmin(admin.ModelAdmin):
    list_display = (
        "reference",
        "project",
        "entry_type",
        "recorded_on",
        "amount_npr",
        "status",
    )
    list_filter = ("status", "project", "entry_type")
    search_fields = ("reference", "description_ne", "description_en")


@admin.register(Project)
class ProjectAdmin(admin.ModelAdmin):
    list_display = ("title_ne", "stage", "progress", "status")
    list_filter = ("stage", "status")
    search_fields = ("title_ne", "title_en")


@admin.register(ArchiveItem)
class ArchiveItemAdmin(admin.ModelAdmin):
    list_display = ("title_ne", "kind", "year", "consent_confirmed", "status")
    list_filter = ("kind", "theme", "status", "consent_confirmed")
    search_fields = ("title_ne", "title_en", "credit")


@admin.register(MapPlace)
class MapPlaceAdmin(admin.ModelAdmin):
    list_display = ("name_ne", "name_en", "category", "latitude", "longitude", "status")
    list_filter = ("category", "status")
    search_fields = ("name_ne", "name_en")


class UpdateForm(forms.ModelForm):
    class Meta:
        model = VillageUpdate
        fields = (
            "topic",
            "level",
            "note_ne",
            "note_en",
            "checked_at",
            "valid_hours",
            "published",
        )

    def clean_checked_at(self):
        checked = self.cleaned_data["checked_at"]
        if checked > timezone.now():
            raise ValidationError("The confirmation time cannot be in the future.")
        return checked


@admin.register(VillageUpdate)
class VillageUpdateAdmin(admin.ModelAdmin):
    form = UpdateForm
    list_display = ("topic", "level", "published", "checked_at", "expires_at")

    def get_readonly_fields(self, request, obj=None):
        return ("topic",) if obj else ()

    @timezone.override(ZoneInfo("Asia/Kathmandu"))
    def changeform_view(self, request, *args, **kwargs):
        response = super().changeform_view(request, *args, **kwargs)
        if hasattr(response, "render"):
            response.render()
        return response


class TransportForm(forms.ModelForm):
    weekdays = forms.MultipleChoiceField(
        choices=[
            (str(i), name)
            for i, name in enumerate(("Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"))
        ],
        widget=forms.CheckboxSelectMultiple,
    )

    class Meta:
        model = TransportService
        fields = (
            "operator",
            "vehicle",
            "direction",
            "stop_ne",
            "stop_en",
            "pickup_ne",
            "pickup_en",
            "departure",
            "weekdays",
            "fare_npr",
            "phone",
            "phone_consent",
            "verified_on",
            "published",
        )

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.initial["weekdays"] = list(self.instance.weekdays)
        if self.instance.pk:
            # A replacement contact or operator needs a fresh confirmation.
            self.initial["phone_consent"] = False
            self.fields[
                "phone_consent"
            ].help_text = (
                "Confirm permission again on every save to keep this number public."
            )

    def clean_weekdays(self):
        return "".join(sorted(set(self.cleaned_data["weekdays"])))


@admin.register(TransportService)
class TransportServiceAdmin(admin.ModelAdmin):
    form = TransportForm
    list_display = (
        "operator",
        "direction",
        "stop_ne",
        "vehicle",
        "departure",
        "fare_npr",
        "verified_on",
        "published",
    )
    list_filter = ("direction", "vehicle", "published")
    search_fields = ("operator", "stop_ne", "stop_en")


class EmergencyContactForm(forms.ModelForm):
    class Meta:
        model = EmergencyContact
        fields = (
            "service",
            "name_ne",
            "name_en",
            "details_ne",
            "details_en",
            "phone",
            "verified_on",
            "permission_confirmed",
            "published",
        )

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.initial["permission_confirmed"] = False
        self.fields["permission_confirmed"].help_text = (
            "On each save, confirm permission to publish this contact and number. "
            "Untick Published to withdraw the listing."
        )


@admin.register(EmergencyContact)
class EmergencyContactAdmin(admin.ModelAdmin):
    form = EmergencyContactForm
    list_display = ("name_ne", "service", "verified_on", "published")
    list_filter = ("service", "published")
    search_fields = ("name_ne", "name_en")


@admin.register(VillageIssue)
class VillageIssueAdmin(admin.ModelAdmin):
    list_display = (
        "topic",
        "location",
        "observed_at",
        "submitted_at",
        "review",
        "reviewed_by",
    )
    list_filter = ("review", "topic")
    readonly_fields = (
        "topic",
        "location",
        "details",
        "reporter",
        "observed_at",
        "submitted_at",
        "submission_id",
        "review",
        "reviewed_by",
        "reviewed_at",
    )
    actions = ("verify", "dismiss", "resolve")

    def has_add_permission(self, request):
        return False

    @admin.action(
        permissions=["change"], description="Mark checked reports verified (private)"
    )
    def verify(self, request, queryset):
        self.transition(request, queryset, "pending", "verified")

    @admin.action(permissions=["change"], description="Dismiss unconfirmed reports")
    def dismiss(self, request, queryset):
        self.transition(request, queryset, "pending", "dismissed")

    @admin.action(permissions=["change"], description="Close resolved verified reports")
    def resolve(self, request, queryset):
        self.transition(request, queryset, "verified", "resolved")

    def transition(self, request, queryset, previous, target):
        count = queryset.filter(review=previous).update(
            review=target, reviewed_by=request.user, reviewed_at=timezone.now()
        )
        self.message_user(
            request,
            f"{count} reports marked {target}. Publish separately in Village updates.",
        )
