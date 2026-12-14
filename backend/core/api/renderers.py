"""
The JSON renderer for every API response.

This used to be orjson, which is faster. It was removed when orjson's
serializer had published memory-safety advisories (a buffer overrun in
``dumps``, the call used here) and no fixed release existed. Django REST
Framework's own renderer is slower by a few milliseconds on the largest list
and has no such history; at this site's size that is not noticeable.
"""

from __future__ import annotations

from decimal import Decimal

from rest_framework.renderers import JSONRenderer
from rest_framework.utils import encoders


class _Encoder(encoders.JSONEncoder):
    """
    DRF's encoder, with ``str`` as the last resort.

    UUIDs, datetimes and Decimals reach the renderer already coerced by
    DRF's serializers, but a model instance or other object passed straight
    through would otherwise raise instead of rendering.
    """

    def default(self, obj):
        # Exact, not a float: 1.50 stays "1.50".
        if isinstance(obj, Decimal):
            return str(obj)

        try:
            return super().default(obj)
        except TypeError:
            return str(obj)


class CompactJSONRenderer(JSONRenderer):
    """
    Compact JSON (no spaces after separators), real UTF-8 for Nepali text
    rather than ``\\uXXXX`` escapes, and an empty body for ``None``.
    """

    media_type = "application/json"
    format = "json"
    charset = None
    encoder_class = _Encoder
    compact = True
    ensure_ascii = False

    def render(
        self,
        data,
        accepted_media_type=None,
        renderer_context=None,
    ) -> bytes:
        if data is None:
            return b""

        return super().render(data, accepted_media_type, renderer_context)
