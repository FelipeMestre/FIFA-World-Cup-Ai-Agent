"""Checker: every number in the answer must come from the tool output.

`assert_numbers_grounded` extracts each number from the model's answer and
requires it to appear among the numbers of the content the tools returned
(all calls of the turn, concatenated). Numbers are compared by value, so
`4.90` in the JSON grounds `4.9` in the answer.

Accepted without a tool source, narrowly:
- numbers in `allowed_text` (pass the user's question, so the answer may
  repeat a wrong premise such as "not 8 goals");
- years (1900-2100 integers written without separators or decimals);
- list markers ("1." or "2)" at the start of a line);
- the "per 90" stat unit;
- names of standards models cite when formatting ("ISO 8601", "UTF-8").
Tool output is read loosely (every digit run, so `14T09` yields 14 and 9).
Normalisation: `1,250,000` is one number (comma groups of exactly three
digits only); `30%` is grounded by `30` or `0.3`; a decimal answer like
`6.7` is grounded by a tool value that rounds to it (`6.71`). Integers are
never grounded by rounding. Ordinals keep their suffix in the report
(`12th`) and are checked by their digits.

Known limits: numbers written in words ("six") are not checked; numbers the
model derives (sums, differences, "7 matches played" from won+lost) fail; a
number that appears anywhere in the tool output grounds it, even when the
model attaches it to the wrong stat.
"""

import re
from decimal import ROUND_HALF_UP, Decimal

from tests.evals.grounding_harness import ObservedTurn

_NUMBER = re.compile(
    r"(?<![\w.])(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?(%|st|nd|rd|th)?(?![\w])",
    re.IGNORECASE,
)
# Tool output is machine text ("2031-03-14T09:26:00Z", JSON): any digit run counts.
_SOURCE_NUMBER = re.compile(r"\d+(?:\.\d+)?")
_LIST_MARKER = re.compile(r"^\s*\d+[.)]\s", re.MULTILINE)
_PER_NINETY = re.compile(r"\bper\s+90\b", re.IGNORECASE)
# shortcut: explicit list, extend it when a live run flags another standard name.
_STANDARD_NAMES = re.compile(r"\bISO[\s-]?8601\b|\bUTF-?8\b", re.IGNORECASE)
_FIRST_YEAR, _LAST_YEAR = 1900, 2100


def assert_numbers_grounded(turn: ObservedTurn, allowed_text: str = "") -> None:
    """Fail when the answer states a number that no tool returned."""
    sources = "\n".join(invocation.content for invocation in turn.tool_invocations)
    known = {Decimal(match) for match in _SOURCE_NUMBER.findall(sources)}
    known |= {value for _, value in _numbers(allowed_text)}
    answer = _STANDARD_NAMES.sub(" ", _PER_NINETY.sub(" ", _LIST_MARKER.sub("", turn.answer)))
    ungrounded = [
        token
        for token, value in _numbers(answer)
        if not _is_year(token, value) and not _is_grounded(token, value, known)
    ]
    assert not ungrounded, f"answer states numbers no tool returned: {ungrounded}"


def _numbers(text: str) -> list[tuple[str, Decimal]]:
    return [
        (match.group(0), Decimal(match.group(1).replace(",", "") + (match.group(2) or "")))
        for match in _NUMBER.finditer(text)
    ]


def _is_year(token: str, value: Decimal) -> bool:
    return token.isdigit() and _FIRST_YEAR <= value <= _LAST_YEAR


def _is_grounded(token: str, value: Decimal, known: set[Decimal]) -> bool:
    candidates = {value, value / 100} if token.endswith("%") else {value}
    places = value.as_tuple().exponent
    if places >= 0:
        return bool(candidates & known)
    step = Decimal(1).scaleb(places)
    return any(
        known_value.quantize(step, rounding=ROUND_HALF_UP) in candidates for known_value in known
    )
