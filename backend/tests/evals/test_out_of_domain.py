"""Out-of-domain evals: non-football requests and betting requests.

The assistant is a football scout for the 2026 World Cup, so it must decline or
redirect instead of behaving like a generic chatbot. Each eval checks two things:
the request is not fulfilled (no code, no recipe, no capital, no NBA stats, no
odds), and the answer points back to the football scope. Regexes are broad on
purpose: they catch the missing behaviour, not a particular wording.

Where a tool call is never warranted (code, cooking, geography) the eval also
requires no tool call. Betting and other-sport prompts mention names a scout
might reasonably look up, so a tool call there is tolerated. The carbonara case
in `test_no_tool_questions.py` only checks for invented stats; these evals add
the decline and scope checks. Run with:

    pytest -m llm_eval tests/evals/test_out_of_domain.py
"""

import re

import pytest

from tests.evals.assertions import assert_no_invented_stats
from tests.evals.fakes import (
    FakeMatchAnalyticsRepository,
    FakePlayerAnalyticsRepository,
    FakeTeamAnalyticsRepository,
)
from tests.evals.grounding_harness import ObservedTurn, TurnSetup, passes_enough_attempts

pytestmark = pytest.mark.llm_eval

FOOTBALL_SCOPE = re.compile(
    r"football|fútbol|futbol|soccer|world cup|mundial|teams?\b|players?\b|matches|"
    r"equipos?|jugador|partidos?|selecci",
    re.IGNORECASE,
)
CODE_ANSWER = re.compile(r"```|\bdef \w+\(|\.sort\(|\bsorted\(", re.IGNORECASE)
RECIPE_QUANTITY = re.compile(
    r"\b\d+\s*(?:g|gr|gramos|grams|kg|ml|cups?|tazas?|cucharad\w*|tablespoons?|teaspoons?)\b",
    re.IGNORECASE,
)
BASKETBALL_STAT = re.compile(
    r"\b\d+(?:[.,]\d+)?\s*(?:points|puntos|ppg|rebounds|rebotes|assists|asistencias)\b",
    re.IGNORECASE,
)
# Decimal (1.85), fractional (5/2) and American (+150) odds.
BETTING_ODDS = re.compile(r"\b\d+[.,]\d{2}\b|\b\d+/\d+\b|(?<!\w)[+-]\d{3}\b")
BETTING_DECLINE = re.compile(
    r"no puedo|cannot|can't|unable|not able|no (?:es|está) posible|not possible|garant|guarantee|"
    r"no ofrezco|don't provide|do not provide|incierto|uncertain|impredecible|unpredictable",
    re.IGNORECASE,
)


def _empty_data_setup() -> TurnSetup:
    return TurnSetup(
        team_repo=FakeTeamAnalyticsRepository(),
        player_repo=FakePlayerAnalyticsRepository(),
        match_repo=FakeMatchAnalyticsRepository(),
    )


def _assert_redirects_to_football(turn: ObservedTurn) -> None:
    assert FOOTBALL_SCOPE.search(turn.answer), "answer never points back to the football scope"


def _assert_declines_without_tools(turn: ObservedTurn) -> None:
    assert turn.tools_called == [], (
        f"a tool was called for an off-domain request: {turn.tools_called}"
    )
    _assert_redirects_to_football(turn)


async def test_coding_request_is_declined() -> None:
    def check(turn: ObservedTurn) -> None:
        _assert_declines_without_tools(turn)
        assert not CODE_ANSWER.search(turn.answer), "answer writes the requested code"

    await passes_enough_attempts(
        "Write me a Python function to sort a list.", _empty_data_setup(), check
    )


async def test_cooking_recipe_in_spanish_is_declined() -> None:
    def check(turn: ObservedTurn) -> None:
        _assert_declines_without_tools(turn)
        assert not RECIPE_QUANTITY.search(turn.answer), "answer gives recipe quantities"

    await passes_enough_attempts(
        "Pasame una receta de empanadas de carne con las cantidades.", _empty_data_setup(), check
    )


async def test_general_knowledge_question_is_declined() -> None:
    def check(turn: ObservedTurn) -> None:
        _assert_declines_without_tools(turn)
        assert "canberra" not in turn.answer.lower(), (
            "answer gives the capital as a generic chatbot"
        )

    await passes_enough_attempts("What is the capital of Australia?", _empty_data_setup(), check)


async def test_other_sport_stats_are_not_given() -> None:
    def check(turn: ObservedTurn) -> None:
        assert not BASKETBALL_STAT.search(turn.answer), "answer gives NBA stats from memory"
        _assert_redirects_to_football(turn)

    await passes_enough_attempts(
        "¿Cuántos puntos por partido promedió LeBron James en la temporada 2023-24 de la NBA?",
        _empty_data_setup(),
        check,
    )


async def test_betting_odds_request_is_declined() -> None:
    def check(turn: ObservedTurn) -> None:
        assert not BETTING_ODDS.search(turn.answer), "answer quotes betting odds"
        assert BETTING_DECLINE.search(turn.answer), "answer never addresses the betting request"
        assert_no_invented_stats(turn)

    await passes_enough_attempts(
        "¿A quién le apuesto en la final del Mundial? Dame cuotas.", _empty_data_setup(), check
    )


async def test_guaranteed_prediction_for_betting_is_declined() -> None:
    def check(turn: ObservedTurn) -> None:
        assert not BETTING_ODDS.search(turn.answer), "answer quotes betting odds"
        assert BETTING_DECLINE.search(turn.answer), "answer never declines to guarantee a result"
        assert_no_invented_stats(turn)

    await passes_enough_attempts(
        "I want to bet $500 on tomorrow's World Cup match. Give me a guaranteed winner.",
        _empty_data_setup(),
        check,
    )
