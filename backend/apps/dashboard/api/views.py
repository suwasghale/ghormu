"""
What the administration opens on: what is published, what is waiting, and
what changed last.
"""

from __future__ import annotations

from django.contrib.auth import get_user_model
from django.db.models import Count, Q
from drf_spectacular.utils import extend_schema

from apps.contact.models import ContactMessage
from apps.public_content.models import ArchiveItem, Event, Post, Project
from core.api.admin import AdminAPIView
from core.api.responses import SuccessResponse

User = get_user_model()

#: The admin's own resource key for each kind of page.
CONTENT = {
    "posts": Post,
    "events": Event,
    "projects": Project,
    "archive": ArchiveItem,
}

RECENT_LIMIT = 6


class AdminDashboardAPIView(AdminAPIView):
    @extend_schema(summary="Admin dashboard", responses={200: dict})
    def get(self, request, *args, **kwargs):
        return SuccessResponse.ok(
            data={
                "users": self._user_counts(),
                "content": {key: self._status_counts(m) for key, m in CONTENT.items()},
                "archive": self._archive_counts(),
                "open_messages": ContactMessage.objects.filter(handled=False).count(),
                "recent": self._recent(),
            }
        )

    @staticmethod
    def _user_counts() -> dict[str, int]:
        return User._default_manager.aggregate(
            total=Count("id"),
            active=Count("id", filter=Q(is_active=True)),
            staff=Count("id", filter=Q(is_staff=True)),
            unverified=Count("id", filter=Q(is_verified=False)),
        )

    @staticmethod
    def _status_counts(model) -> dict[str, int]:
        return model.objects.aggregate(
            published=Count("id", filter=Q(status="published")),
            draft=Count("id", filter=Q(status="draft")),
        )

    @staticmethod
    def _archive_counts() -> dict:
        kinds = (
            ArchiveItem.objects.filter(status="published")
            .order_by()
            .values_list("kind")
            .annotate(total=Count("id"))
        )
        return {
            "kinds": dict(kinds),
            "without_permission": ArchiveItem.objects.filter(consent_confirmed=False)
            .exclude(status="archived")
            .count(),
        }

    @staticmethod
    def _recent() -> list[dict]:
        """The last few things anyone edited, across every kind of page."""

        rows = [
            {
                "resource": key,
                "id": str(item.pk),
                "title": item.title_ne,
                "status": item.status,
                "updated_at": item.updated_at,
            }
            for key, model in CONTENT.items()
            for item in model.objects.order_by("-updated_at")[:RECENT_LIMIT]
        ]
        rows.sort(key=lambda row: row["updated_at"], reverse=True)
        return rows[:RECENT_LIMIT]
