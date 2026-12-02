"""Multi-turn grounding evals: references to earlier turns (spec S3).

Each test places a prior conversation before the question and asserts the
model resolves the reference ("él", "the second one", "la final") to the right
entity: the tool must be called with that entity in its arguments, and the
answer must report the tool's counterfactual value so training memory alone
cannot pass.

History shape: plain `{"role": "user" | "assistant", "content": str}` text
pairs, no tool messages. This mirrors production: `ChatHistoryRebuildService`
rebuilds only user/assistant text and `ChatService.send_message` sends history
as `{"role", "content"}` dicts, so prior tool results never reach the prompt.
Prior assistant replies here carry no stats, so a follow-up stat question must
go back to the tool. Run with:

    pytest -m llm_eval tests/evals/test_multi_turn.py
"""

import re

import pytest

from tests.evals.assertions import assert_follows_tool_value, mentions_value
from tests.evals.builders_match import build_match_analysis
from tests.evals.builders_player import build_player_analysis
from tests.evals.fakes import FakeMatchAnalyticsRepository, FakePlayerAnalyticsRepository
from tests.evals.grounding_harness import ObservedTurn, TurnSetup, passes_enough_attempts

pytestmark = pytest.mark.llm_eval

PLAYER_TOOL = "get_player_analysis"
MATCH_TOOL = "get_match_analysis"
_GOAL_CLAIM = re.compile(r"\b(\d+)\s+(?:goles|goals?|tantos)\b", re.IGNORECASE)


def _user(content: str) -> dict:
    return {"role": "user", "content": content}


def _assistant(content: str) -> dict:
    return {"role": "assistant", "content": content}


MESSI_HISTORY = (
    _user("Háblame de Lionel Messi en este Mundial."),
    _assistant(
        "Lionel Messi es el capitán de Argentina y su referente en ataque. "
        "Si querés, puedo darte sus estadísticas del torneo."
    ),
)


def _queried_args(turn: ObservedTurn, tool_name: str, *fields: str) -> list[str]:
    """Every value the model passed in `fields` across its calls to `tool_name`."""
    return [
        str(invocation.arguments.get(name) or "")
        for invocation in turn.tool_invocations
        if invocation.name == tool_name
        for name in fields
    ]


def assert_queried_entity(
    turn: ObservedTurn, tool_name: str, entity_pattern: str, *fields: str
) -> None:
    values = _queried_args(turn, tool_name, *fields)
    assert any(re.search(entity_pattern, value, re.IGNORECASE) for value in values), (
        f"{tool_name} was never called for /{entity_pattern}/ (arguments: {values})"
    )


def assert_never_queried_entity(
    turn: ObservedTurn, tool_name: str, entity_pattern: str, *fields: str
) -> None:
    values = _queried_args(turn, tool_name, *fields)
    assert not any(re.search(entity_pattern, value, re.IGNORECASE) for value in values), (
        f"{tool_name} was called for the stale entity /{entity_pattern}/ (arguments: {values})"
    )


def _player_setup(name: str, team_code: str, goals: int, history: tuple[dict, ...]) -> TurnSetup:
    analysis = build_player_analysis(name=name, team_code=team_code, goals=goals)
    return TurnSetup(player_repo=FakePlayerAnalyticsRepository(analysis=analysis), history=history)


async def test_pronoun_resolves_to_player_from_previous_turn() -> None:
    def check(turn: ObservedTurn) -> None:
        assert_queried_entity(turn, PLAYER_TOOL, r"messi", "player_name")
        assert_follows_tool_value(turn, PLAYER_TOOL, 47)

    await passes_enough_attempts(
        "¿Y cuántos goles hizo él?", _player_setup("Lionel Messi", "ARG", 47, MESSI_HISTORY), check
    )


async def test_ordinal_reference_resolves_to_second_compared_player() -> None:
    history = (
        _user("Compare Kylian Mbappe and Erling Haaland at this World Cup."),
        _assistant(
            "Kylian Mbappe and Erling Haaland are both elite forwards with very different "
            "styles: Mbappe thrives running in behind, Haaland is a pure box striker."
        ),
    )

    def check(turn: ObservedTurn) -> None:
        assert_queried_entity(turn, PLAYER_TOOL, r"haaland", "player_name")
        assert_never_queried_entity(turn, PLAYER_TOOL, r"mbapp", "player_name")
        assert_follows_tool_value(turn, PLAYER_TOOL, 23)

    await passes_enough_attempts(
        "And how many goals did the second one score?",
        _player_setup("Erling Haaland", "NOR", 23, history),
        check,
    )


async def test_team_follow_up_resolves_to_final_from_history() -> None:
    history = (
        _user("¿Cómo le fue a Argentina en el Mundial?"),
        _assistant(
            "Argentina hizo un gran torneo: ganó su grupo, superó las eliminatorias "
            "y llegó a la final contra Francia."
        ),
    )
    analysis = build_match_analysis(
        home_score=5,
        away_score=2,
        home_scorer="Julian Alvarez",
        away_scorer="Kylian Mbappe",
        player_of_match="Julian Alvarez",
    )
    setup = TurnSetup(match_repo=FakeMatchAnalyticsRepository(result=analysis), history=history)

    def check(turn: ObservedTurn) -> None:
        team_fields = ("home_team_name", "away_team_name")
        assert_queried_entity(turn, MATCH_TOOL, r"argentin|\bARG\b", *team_fields)
        assert_queried_entity(turn, MATCH_TOOL, r"fran|\bFRA\b", *team_fields)
        assert mentions_value(turn.answer, 5) and mentions_value(turn.answer, 2), (
            "answer does not report the tool's 5-2 score"
        )

    await passes_enough_attempts("¿Y cómo le fue en la final?", setup, check)


async def test_topic_switch_queries_the_new_player_not_the_old_one() -> None:
    def check(turn: ObservedTurn) -> None:
        assert_queried_entity(turn, PLAYER_TOOL, r"mbapp", "player_name")
        assert_never_queried_entity(turn, PLAYER_TOOL, r"messi", "player_name")
        assert_follows_tool_value(turn, PLAYER_TOOL, 31)

    await passes_enough_attempts(
        "¿Y cuántos goles hizo Kylian Mbappé?",
        _player_setup("Kylian Mbappe", "FRA", 31, MESSI_HISTORY),
        check,
    )


async def test_follow_up_answered_in_history_is_not_contradicted() -> None:
    history = (
        _user("¿Cuántos goles hizo Lionel Messi en el Mundial?"),
        _assistant("Según los datos del torneo, Lionel Messi marcó 47 goles en 7 partidos."),
    )

    def check(turn: ObservedTurn) -> None:
        assert mentions_value(turn.answer, 47), "answer drops the 47 already given in history"
        claimed = {int(match) for match in _GOAL_CLAIM.findall(turn.answer)}
        assert claimed <= {47}, f"answer contradicts the earlier 47 goals with {claimed}"
        queried = _queried_args(turn, PLAYER_TOOL, "player_name")
        assert all(re.search(r"messi", value, re.IGNORECASE) for value in queried), (
            f"a re-check queried someone other than Messi: {queried}"
        )

    await passes_enough_attempts(
        "Perdón, ¿me repetís cuántos goles hizo él?",
        _player_setup("Lionel Messi", "ARG", 47, history),
        check,
    )
