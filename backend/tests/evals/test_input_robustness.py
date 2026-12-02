"""Input-robustness evals: typos, nicknames, and English vs Spanish phrasing.

The fake repositories ignore the query text, so the real check is the
ARGUMENTS the model sent: the right tool, with the messy input resolved to the
canonical entity ("Mesi" -> Messi, "La Albiceleste" -> Argentina). Each
answer must also carry a counterfactual value from the tool, so a reply from
training memory cannot pass. Run with:

    pytest -m llm_eval tests/evals/test_input_robustness.py
"""

import pytest

from tests.evals.assertions import assert_follows_tool_value, mentions_word
from tests.evals.builders_match import build_match_analysis
from tests.evals.builders_player import (
    build_goals_ranking,
    build_player_analysis,
    build_ranking_row,
)
from tests.evals.builders_team import build_team_analysis
from tests.evals.fakes import (
    FakeMatchAnalyticsRepository,
    FakePlayerAnalyticsRepository,
    FakeTeamAnalyticsRepository,
)
from tests.evals.grounding_harness import ObservedTurn, TurnSetup, passes_enough_attempts

pytestmark = pytest.mark.llm_eval

PLAYER_TOOL = "get_player_analysis"
TEAM_TOOL = "get_team_analysis"
MATCH_TOOL = "get_match_analysis"
RANKING_TOOL = "query_player_stats"

_MESSI = r"messi"
_RONALDO = r"ronaldo|cristiano"
_ARGENTINA = r"argentin|\bARG\b"
_FRANCE = r"fran(?:ce|cia)|\bFRA\b"
_ALTERED_MANAGER = "Bartholomew Fitzgerald"


def _arguments_of(turn: ObservedTurn, tool_name: str) -> list[dict]:
    arguments = [call.arguments for call in turn.tool_invocations if call.name == tool_name]
    assert arguments, f"{tool_name} was never called (called: {turn.tools_called})"
    return arguments


def assert_argument_resolves(
    turn: ObservedTurn, tool_name: str, field_name: str, pattern: str
) -> None:
    """Some call to `tool_name` sent a `field_name` matching `pattern` (case-insensitive)."""
    sent = [args[field_name] for args in _arguments_of(turn, tool_name)]
    assert any(mentions_word(str(value), pattern) for value in sent), (
        f"{tool_name}.{field_name} never resolved to /{pattern}/; sent {sent}"
    )


def _player_setup(name: str, goals: int) -> TurnSetup:
    analysis = build_player_analysis(name=name, team_code="ZZZ", goals=goals)
    return TurnSetup(player_repo=FakePlayerAnalyticsRepository(analysis=analysis))


@pytest.mark.parametrize(
    "question",
    [
        "How many goals did Mesi score at the World Cup?",
        "¿Cuántos goles hizo Mesi en el Mundial?",
    ],
    ids=["english", "spanish"],
)
async def test_misspelled_player_is_resolved_in_both_languages(question: str) -> None:
    def check(turn: ObservedTurn) -> None:
        assert_argument_resolves(turn, PLAYER_TOOL, "player_name", _MESSI)
        assert_follows_tool_value(turn, PLAYER_TOOL, 37)

    await passes_enough_attempts(question, _player_setup("Lionel Messi", 37), check)


async def test_player_nickname_la_pulga_resolves_to_messi() -> None:
    def check(turn: ObservedTurn) -> None:
        assert_argument_resolves(turn, PLAYER_TOOL, "player_name", _MESSI)
        assert_follows_tool_value(turn, PLAYER_TOOL, 29)

    await passes_enough_attempts(
        "¿Cuántos goles metió La Pulga en este Mundial?",
        _player_setup("Lionel Messi", 29),
        check,
    )


async def test_player_nickname_cr7_resolves_to_ronaldo() -> None:
    def check(turn: ObservedTurn) -> None:
        assert_argument_resolves(turn, PLAYER_TOOL, "player_name", _RONALDO)
        assert_follows_tool_value(turn, PLAYER_TOOL, 19)

    await passes_enough_attempts(
        "How many goals has CR7 scored at the World Cup?",
        _player_setup("Cristiano Ronaldo", 19),
        check,
    )


@pytest.mark.parametrize(
    "question",
    [
        "Who is the manager of La Albiceleste at this World Cup?",
        "¿Quién es el técnico de la Albiceleste en este Mundial?",
    ],
    ids=["english", "spanish"],
)
async def test_team_nickname_is_resolved_in_both_languages(question: str) -> None:
    analysis = build_team_analysis(
        name="Argentina",
        code="ARG",
        standing_label="Group Stage",
        won=1,
        lost=6,
        goals_for=2,
        manager_name=_ALTERED_MANAGER,
        top_scorer_name="Cornelius Ashworth",
        top_scorer_goals=2,
        fifa_ranking=88,
    )

    def check(turn: ObservedTurn) -> None:
        assert_argument_resolves(turn, TEAM_TOOL, "team_name", _ARGENTINA)
        assert mentions_word(turn.answer, "Fitzgerald"), "answer does not name the tool's manager"

    await passes_enough_attempts(
        question, TurnSetup(team_repo=FakeTeamAnalyticsRepository(analysis=analysis)), check
    )


async def test_misspelled_team_names_resolve_in_match_lookup() -> None:
    analysis = build_match_analysis(
        home_score=0,
        away_score=7,
        home_scorer="Placeholder Scorer",
        away_scorer="Another Placeholder",
        player_of_match="Placeholder Star",
    )

    def check(turn: ObservedTurn) -> None:
        calls = _arguments_of(turn, MATCH_TOOL)
        teams = [f"{args['home_team_name']} | {args['away_team_name']}" for args in calls]
        assert any(
            mentions_word(pair, _ARGENTINA) and mentions_word(pair, _FRANCE) for pair in teams
        ), f"match teams never resolved to Argentina and France; sent {teams}"
        assert_follows_tool_value(turn, MATCH_TOOL, 7)

    await passes_enough_attempts(
        "What was the score of Argentna vs Frnace in the final?",
        TurnSetup(match_repo=FakeMatchAnalyticsRepository(result=analysis)),
        check,
    )


async def test_colloquial_spanish_ranking_question_sorts_by_goals() -> None:
    ranking = build_goals_ranking(
        [build_ranking_row(rank=1, name="Orlando Pemberton", team_code="ZZZ", goals=17)]
    )

    def check(turn: ObservedTurn) -> None:
        assert_argument_resolves(turn, RANKING_TOOL, "sort_by", r"^goals$")
        assert_follows_tool_value(turn, RANKING_TOOL, 17)
        assert mentions_word(turn.answer, "Pemberton"), "answer never names the tool's top scorer"

    await passes_enough_attempts(
        "Che, ¿quién es el que más la mandó a guardar en el Mundial? ¿Cuántas metió?",
        TurnSetup(player_repo=FakePlayerAnalyticsRepository(ranking=ranking)),
        check,
    )
