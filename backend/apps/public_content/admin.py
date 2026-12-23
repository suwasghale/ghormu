"""
Django admin: a fallback editor at /django-admin/. Day-to-day editing
happens in the site's own admin at /admin.
"""

from zoneinfo import ZoneInfo

from django import forms
from django.contrib import admin
from django.core.exceptions import ValidationError
from django.db.models import Count
from django.http import Http404, HttpResponse
from django.urls import path, reverse
from django.utils import timezone
from django.utils.html import format_html

from apps.public_content.models import (
    ArchiveItem,
    CultureEntry,
    EmergencyContact,
    Event,
    HomePhoto,
    MapPlace,
    Post,
    Project,
    ProjectFinance,
    ProjectProposal,
    ProjectUpdate,
    TransportService,
    VillageIssue,
    VillageUpdate,
)
from apps.public_content.proposals import review_proposals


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
    readonly_fields = ("private_proof",)

    def get_urls(self):
        return [
            path(
                "<uuid:pk>/receipt/",
                self.admin_site.admin_view(self.receipt),
                name="finance-receipt",
            )
        ] + super().get_urls()

    @admin.display(description="Field recorder")
    def private_proof(self, obj):
        if not obj or not hasattr(obj, "financesubmission"):
            return "—"
        proof = obj.financesubmission
        if not proof.receipt:
            return f"{proof.recorder} (no photo)"
        return format_html(
            '{} · <a href="{}">Download private receipt</a>',
            proof.recorder,
            reverse("admin:finance-receipt", args=[obj.pk]),
        )

    def receipt(self, request, pk):
        entry = self.get_object(request, str(pk))
        if (
            not entry
            or not self.has_view_permission(request, entry)
            or not hasattr(entry, "financesubmission")
            or not entry.financesubmission.receipt
        ):
            raise Http404
        return HttpResponse(
            bytes(entry.financesubmission.receipt),
            content_type="image/jpeg",
            headers={
                "Content-Disposition": 'attachment; filename="receipt.jpg"',
                "Cache-Control": "private, no-store",
                "X-Content-Type-Options": "nosniff",
            },
        )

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


@admin.register(HomePhoto)
class HomePhotoAdmin(admin.ModelAdmin):
    list_display = ("alt_ne", "credit", "sort_order", "status")
    list_filter = ("status",)
    search_fields = ("alt_ne", "alt_en", "credit")


@admin.register(CultureEntry)
class CultureEntryAdmin(admin.ModelAdmin):
    list_display = ("name_ne", "name_en", "section", "sort_order", "status")
    list_filter = ("section", "status")
    search_fields = ("name_ne", "name_en", "name_tamang")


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


@admin.register(ProjectProposal)
class ProposalAdmin(admin.ModelAdmin):
    list_display = (
        "title",
        "location",
        "created_at",
        "decision",
        "support",
        "reviewed_by",
        "project",
    )
    list_filter = ("decision",)
    search_fields = ("title", "location", "description")
    readonly_fields = (
        "title",
        "description",
        "location",
        "author",
        "submission_id",
        "created_at",
        "support",
        "decision",
        "reviewed_by",
        "reviewed_at",
        "project",
    )
    actions = ("open_voting", "approve", "decline")

    def get_queryset(self, request):
        return super().get_queryset(request).annotate(total=Count("votes"))

    @admin.display(ordering="total")
    def support(self, obj):
        return obj.total

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False

    def transition(self, request, queryset, target):
        ids = queryset.values_list("pk", flat=True)
        count = review_proposals(
            ProjectProposal.objects.filter(pk__in=ids), request.user, target
        )
        self.message_user(request, f"{count} proposals marked {target}.")

    @admin.action(
        permissions=["change"], description="Open checked proposals for public voting"
    )
    def open_voting(self, request, queryset):
        self.transition(request, queryset, "open")

    @admin.action(
        permissions=["change"], description="Decline pending or open proposals"
    )
    def decline(self, request, queryset):
        self.transition(request, queryset, "declined")

    def has_approval_permission(self, request):
        return self.has_change_permission(request) and request.user.has_perm(
            "public_content.add_project"
        )

    @admin.action(
        permissions=["approval"],
        description="Approve open proposals and create draft projects",
    )
    def approve(self, request, queryset):
        self.transition(request, queryset, "approved")
