"""Each visitor has their own limit; the frontend's page rebuilds have none."""

import pytest
from django.core.cache import cache
from django.test import override_settings
from rest_framework.request import Request
from rest_framework.test import APIRequestFactory

from core.api.throttles import PublicThrottle


@pytest.fixture(autouse=True)
def two_an_hour(monkeypatch):
    monkeypatch.setattr(PublicThrottle, "THROTTLE_RATES", {"public": "2/hour"})
    cache.clear()
    yield
    cache.clear()


def allowed(method="get", **extra):
    request = getattr(APIRequestFactory(), method)(
        "/", REMOTE_ADDR="172.18.0.5", **extra
    )
    return PublicThrottle().allow_request(Request(request), None)


@override_settings(TRUSTED_PROXY_COUNT=1)
def test_one_visitor_cannot_use_up_another_visitors_limit():
    first = {"HTTP_X_FORWARDED_FOR": "203.0.113.7"}

    assert [allowed(**first) for _ in range(3)] == [True, True, False]
    assert allowed(HTTP_X_FORWARDED_FOR="203.0.113.8")


@override_settings(TRUSTED_PROXY_COUNT=1)
def test_frontend_page_rebuilds_are_not_limited():
    assert all(allowed() for _ in range(5))


@override_settings(TRUSTED_PROXY_COUNT=1)
def test_only_reads_are_exempt():
    assert [allowed("post") for _ in range(3)] == [True, True, False]


@override_settings(TRUSTED_PROXY_COUNT=0)
def test_everyone_is_limited_when_no_proxy_is_configured():
    assert [allowed() for _ in range(3)] == [True, True, False]
