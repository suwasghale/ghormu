"""
The API's JSON output: compact, real UTF-8 for Nepali, and forgiving of
values the serializers did not convert.
"""

from decimal import Decimal
from uuid import UUID

from core.api.renderers import CompactJSONRenderer


def render(data) -> str:
    return CompactJSONRenderer().render(data).decode("utf-8")


def test_output_is_compact_and_keeps_nepali_letters_readable():
    assert render({"नाम": "घोर्मु", "n": [1, "a"]}) == '{"नाम":"घोर्मु","n":[1,"a"]}'


def test_none_is_an_empty_body():
    assert CompactJSONRenderer().render(None) == b""


def test_decimals_stay_exact_and_odd_objects_become_text():
    class Odd:
        def __str__(self):
            return "odd"

    assert (
        render({"price": Decimal("1.50"), "odd": Odd()})
        == '{"price":"1.50","odd":"odd"}'
    )


def test_uuids_and_integer_keys_render():
    assert render({7: UUID(int=1)}) == '{"7":"00000000-0000-0000-0000-000000000001"}'
