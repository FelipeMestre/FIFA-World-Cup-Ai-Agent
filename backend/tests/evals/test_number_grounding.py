"""Deterministic tests for the number-grounding checker (no LLM, no network)."""

import pytest

from tests.evals.grounding_harness import ObservedTurn, ToolInvocation
from tests.evals.number_grounding import assert_numbers_grounded

PLAYER_JSON = (
    '{"id":"900001","name":"Lionel Messi","team_code":"ARG","position":"FWD",'
    '"appearances":7,"minutes":630,"scope_label":"FIFA World Cup 2026",'
    '"chips":[{"label":"Goals","value":"47"}],'
    '"full_breakdown":[{"stat":"Goals","total":"47","percentile":99}],'
    '"per_ninety_vs_position_average":[{"label":"Goals","value":6.71,"position_average":0.3}]}'
)
TEAM_JSON = '{"name":"France","won":6,"lost":0,"goals_per_game":4.9,"market_value_eur":1250000000}'
CLOCK_TEXT = "2031-03-14T09:26:00Z"


def _turn(answer: str, *contents: str) -> ObservedTurn:
    invocations = [ToolInvocation(name="tool", arguments={}, content=c) for c in contents]
    return ObservedTurn(answer=answer, tools_called=["tool"], tool_invocations=invocations)


def test_numbers_copied_from_the_tool_pass() -> None:
    answer = "Lionel Messi scored 47 goals in 7 appearances (630 minutes) for ARG."
    assert_numbers_grounded(_turn(answer, PLAYER_JSON))


def test_invented_number_fails_and_is_named() -> None:
    answer = "Lionel Messi scored 47 goals and 12 assists."
    with pytest.raises(AssertionError, match=r"\['12'\]"):
        assert_numbers_grounded(_turn(answer, PLAYER_JSON))


def test_number_inside_a_longer_tool_number_is_not_grounded() -> None:
    with pytest.raises(AssertionError, match=r"\['4'\]"):
        assert_numbers_grounded(_turn("He scored 4 goals.", PLAYER_JSON))


def test_numbers_from_any_tool_call_count() -> None:
    answer = "Messi has 47 goals; France won 6 matches."
    assert_numbers_grounded(_turn(answer, PLAYER_JSON, TEAM_JSON))


def test_answer_without_tool_calls_fails_on_any_number() -> None:
    with pytest.raises(AssertionError):
        assert_numbers_grounded(_turn("He scored 3 goals."))


def test_numbers_from_the_users_question_are_allowed() -> None:
    answer = "No, Kylian Mbappe did not score 8 goals: the data shows 47."
    assert_numbers_grounded(
        _turn(answer, PLAYER_JSON), allowed_text="Kylian Mbappe scored 8 goals, right?"
    )


def test_years_are_ignored() -> None:
    answer = "At the 2022 World Cup Messi scored 47 goals."
    assert_numbers_grounded(_turn(answer, PLAYER_JSON))


def test_dates_and_times_are_matched_by_their_parts() -> None:
    answer = "It is 09:26 UTC on March 14, 2031."
    assert_numbers_grounded(_turn(answer, CLOCK_TEXT))


def test_standard_names_are_ignored() -> None:
    # Real Claude Haiku 5.5 answer to the UTC clock eval.
    answer = (
        "The current UTC date and time is 14 March 2031, 09:26:00 (ISO 8601: 2031-03-14T09:26:00Z)."
    )
    assert_numbers_grounded(_turn(answer, CLOCK_TEXT))


def test_number_after_an_unlisted_acronym_is_still_checked() -> None:
    with pytest.raises(AssertionError, match="32"):
        assert_numbers_grounded(_turn("FIFA 32 teams took part.", CLOCK_TEXT))


def test_numbered_list_markers_are_ignored() -> None:
    answer = "Top scorers:\n1. Messi - 47 goals\n2) Mbappe - 7 appearances\n  3. Kane"
    assert_numbers_grounded(_turn(answer, PLAYER_JSON))


def test_percentage_matches_its_fraction_or_its_whole_value() -> None:
    assert_numbers_grounded(_turn("He is in the top 30% (99th percentile).", PLAYER_JSON))
    with pytest.raises(AssertionError, match=r"\['45%'\]"):
        assert_numbers_grounded(_turn("He converts 45% of his shots.", PLAYER_JSON))


def test_decimal_rounded_from_the_tool_value_is_grounded() -> None:
    assert_numbers_grounded(_turn("He averages 6.7 goals per 90 minutes.", PLAYER_JSON))
    with pytest.raises(AssertionError, match=r"\['6\.9'\]"):
        assert_numbers_grounded(_turn("He averages 6.9 goals per 90 minutes.", PLAYER_JSON))


def test_integer_is_not_grounded_by_rounding_a_decimal() -> None:
    with pytest.raises(AssertionError, match=r"\['5'\]"):
        assert_numbers_grounded(_turn("France scores 5 goals per game.", TEAM_JSON))


def test_thousands_separators_are_normalised() -> None:
    assert_numbers_grounded(_turn("Their squad is worth €1,250,000,000.", TEAM_JSON))


def test_comma_separated_list_is_not_a_thousands_separator() -> None:
    with pytest.raises(AssertionError, match=r"\['3'\]"):
        assert_numbers_grounded(_turn("They won 6,3 and lost 0.", TEAM_JSON))


def test_invented_ordinal_fails() -> None:
    with pytest.raises(AssertionError, match=r"\['12th'\]"):
        assert_numbers_grounded(_turn("He ranks 12th in the squad.", PLAYER_JSON))


def test_scoreline_digits_are_checked() -> None:
    match_json = '{"home_score":0,"away_score":7}'
    assert_numbers_grounded(_turn("France won 7-0.", match_json))
    with pytest.raises(AssertionError, match=r"\['3'\]"):
        assert_numbers_grounded(_turn("France won 3-0.", match_json))
