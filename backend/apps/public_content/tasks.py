import hashlib
import json

import httpx
from celery import shared_task
from django.conf import settings
from django.core.cache import cache
from django.utils import timezone

from .models import VillageSubscription, VillageUpdate


def version(row):
    return hashlib.sha256(
        json.dumps(
            [row.checked_at.isoformat(), row.level, row.note_ne, row.note_en]
        ).encode()
    ).hexdigest()


@shared_task
def village_push():
    if len(settings.WEB_PUSH_SECRET) < 32:
        return
    now = timezone.now()
    for row in VillageUpdate.objects.filter(published=True, checked_at__lte=now):
        if row.expires_at <= now:
            continue
        token = version(row)
        for sub in VillageSubscription.objects.filter(owner__is_active=True).iterator():
            if row.topic in sub.topics and sub.delivered.get(row.topic) != token:
                deliver.apply_async(args=[sub.pk, row.pk, token], expires=55)


@shared_task
def deliver(subscription, update, token):
    lock = f"village-push-{subscription}"
    if not cache.add(lock, 1, timeout=30):
        return
    try:
        sub = VillageSubscription.objects.filter(
            pk=subscription, owner__is_active=True
        ).first()
        row = VillageUpdate.objects.filter(
            pk=update, published=True, checked_at__lte=timezone.now()
        ).first()
        if (
            not sub
            or not row
            or row.topic not in sub.topics
            or version(row) != token
            or sub.delivered.get(row.topic) == token
        ):
            return
        ttl = int((row.expires_at - timezone.now()).total_seconds())
        if ttl < 1 or len(settings.WEB_PUSH_SECRET) < 32:
            return
        payload = {
            "endpoint": sub.endpoint,
            "auth": sub.auth,
            "p256dh": sub.p256dh,
            "topic": row.topic,
            "locale": sub.locale,
            "ttl": ttl,
            "note": (row.note_en if sub.locale == "en" else "") or row.note_ne,
            "expires": row.expires_at.isoformat(),
        }
        try:
            result = httpx.post(
                settings.WEB_PUSH_URL,
                json=payload,
                headers={"x-push-secret": settings.WEB_PUSH_SECRET},
                timeout=12,
                follow_redirects=False,
            )
        except httpx.HTTPError:
            return
        if result.status_code == 410:
            sub.delete()
        elif result.status_code == 204:
            sub.delivered[row.topic] = token
            sub.save(update_fields=["delivered"])
    finally:
        cache.delete(lock)
