"""Integration tests for the Langfuse tracing adapters.

The real `ToolCallExecutor`, tool registry and Langfuse SDK run end to end;
only the LLM is scripted and the span exporter is OpenTelemetry's own
in-memory exporter, so the exact spans Langfuse would receive are asserted
without any network call.
"""

import json
import uuid
from collections.abc import AsyncIterator
from datetime import datetime, timedelta

import pytest
from langfuse import Langfuse
from opentelemetry.sdk.trace import ReadableSpan
from opentelemetry.sdk.trace.export.in_memory_span_exporter import InMemorySpanExporter

from src.domain.chat.services.tool_call_executor import ToolCallExecutor, TurnResolvedEvent
from src.domain.chat.tools.registry import STATIC_TOOL_REGISTRY
from src.infra.langfuse.tracing import (
    TracedOpenRouterClient,
    chat_turn_trace_id,
    trace_chat_turn,
    trace_tool_registry,
)
from src.infra.openrouter.exceptions import OpenRouterRequestFailed
from src.infra.openrouter.schemas import ChatCompletionChunk, ToolCall

MODEL = "anthropic/claude-haiku-5.5"
USER_MESSAGE_ID = 42
TOOLS = [tool.json_schema for tool in STATIC_TOOL_REGISTRY.values()]


class _ScriptedClient:
    def __init__(self, responses: list[list[ChatCompletionChunk]]) -> None:
        self._responses = iter(responses)

    async def create_chat_completion(
        self, messages: list[dict], tools: list[dict] | None = None
    ) -> AsyncIterator[ChatCompletionChunk]:
        for chunk in next(self._responses):
            yield chunk


class _FailingClient:
    async def create_chat_completion(
        self, messages: list[dict], tools: list[dict] | None = None
    ) -> AsyncIterator[ChatCompletionChunk]:
        raise OpenRouterRequestFailed(503, "upstream down")
        yield  # pragma: no cover - makes this an async generator


def _tool_call_turn() -> list[ChatCompletionChunk]:
    return [
        ChatCompletionChunk(delta_reasoning="I need the clock."),
        ChatCompletionChunk(
            finish_reason="tool_calls",
            model=MODEL,
            tool_calls=[ToolCall(id="call_1", name="get_current_utc_time", arguments="{}")],
        ),
        ChatCompletionChunk(model=MODEL, prompt_tokens=50, completion_tokens=10),
    ]


def _final_answer_turn() -> list[ChatCompletionChunk]:
    return [
        ChatCompletionChunk(delta_content="It is "),
        ChatCompletionChunk(delta_content="noon.", finish_reason="stop", model=MODEL),
        ChatCompletionChunk(
            model=MODEL,
            prompt_tokens=125,
            completion_tokens=40,
            reasoning_tokens=15,
            cached_tokens=100,
            cache_write_tokens=5,
        ),
    ]


@pytest.fixture
def exporter() -> InMemorySpanExporter:
    return InMemorySpanExporter()


@pytest.fixture
def langfuse(exporter: InMemorySpanExporter) -> Langfuse:
    # Langfuse keeps one tracer provider per public key: a fresh key per test
    # gives each test its own exporter.
    return Langfuse(
        public_key=f"pk-lf-{uuid.uuid4()}",
        secret_key="sk-lf-test",
        base_url="http://localhost:1",
        span_exporter=exporter,
        environment="test",
    )


def _spans(langfuse: Langfuse, exporter: InMemorySpanExporter) -> list[ReadableSpan]:
    langfuse.flush()
    return list(exporter.get_finished_spans())


def _json_attr(span: ReadableSpan, key: str) -> object:
    return json.loads(span.attributes[f"langfuse.observation.{key}"])


async def _run_turn(langfuse: Langfuse, client: object) -> str:
    executor = ToolCallExecutor(
        TracedOpenRouterClient(client, langfuse, generation_name="generate-chat-reply"),
        trace_tool_registry(STATIC_TOOL_REGISTRY, langfuse),
    )
    messages = [{"role": "user", "content": "What time is it?"}]
    with trace_chat_turn(
        langfuse,
        conversation_id="conv-1",
        user_id=7,
        user_message="What time is it?",
        user_message_id=USER_MESSAGE_ID,
    ) as turn:
        async for event in executor.run(messages, TOOLS):
            if isinstance(event, TurnResolvedEvent):
                turn.update(output=event.result.content)
    return "done"


async def test_chat_turn_nests_each_generation_and_tool_under_one_agent_root(
    langfuse: Langfuse, exporter: InMemorySpanExporter
) -> None:
    await _run_turn(langfuse, _ScriptedClient([_tool_call_turn(), _final_answer_turn()]))

    spans = _spans(langfuse, exporter)
    # The deterministic trace id gives the root a synthetic parent, so Langfuse
    # flags it explicitly as the trace root instead.
    root = next(span for span in spans if span.attributes.get("langfuse.internal.as_root"))
    children = [span for span in spans if span is not root]

    assert root.name == "answer-chat-message"
    assert root.attributes["langfuse.observation.type"] == "agent"
    assert root.attributes["langfuse.observation.input"] == "What time is it?"
    assert root.attributes["langfuse.observation.output"] == "It is noon."
    assert [span.name for span in children] == [
        "generate-chat-reply",
        "get_current_utc_time",
        "generate-chat-reply",
    ]
    assert [span.attributes["langfuse.observation.type"] for span in children] == [
        "generation",
        "tool",
        "generation",
    ]
    assert all(span.parent.span_id == root.context.span_id for span in children)
    for span in spans:
        assert span.attributes["session.id"] == "conv-1"
        assert span.attributes["user.id"] == "7"


async def test_chat_turn_trace_id_is_derived_from_the_user_message_id(
    langfuse: Langfuse, exporter: InMemorySpanExporter
) -> None:
    await _run_turn(langfuse, _ScriptedClient([_tool_call_turn(), _final_answer_turn()]))

    spans = _spans(langfuse, exporter)

    expected = chat_turn_trace_id(USER_MESSAGE_ID)
    assert expected == Langfuse.create_trace_id(seed=f"chat-turn:{USER_MESSAGE_ID}")
    assert {format(span.context.trace_id, "032x") for span in spans} == {expected}
    assert chat_turn_trace_id(USER_MESSAGE_ID + 1) != expected


async def test_generation_records_model_messages_tool_calls_and_thinking(
    langfuse: Langfuse, exporter: InMemorySpanExporter
) -> None:
    await _run_turn(langfuse, _ScriptedClient([_tool_call_turn(), _final_answer_turn()]))

    first_generation = next(
        span for span in _spans(langfuse, exporter) if span.name == "generate-chat-reply"
    )

    assert first_generation.attributes["langfuse.observation.model.name"] == MODEL
    assert _json_attr(first_generation, "input") == [
        {"role": "user", "content": "What time is it?"}
    ]
    assert _json_attr(first_generation, "output") == {
        "role": "assistant",
        "content": "",
        "reasoning": "I need the clock.",
        "tool_calls": [
            {
                "id": "call_1",
                "type": "function",
                "function": {"name": "get_current_utc_time", "arguments": "{}"},
            }
        ],
    }
    assert _json_attr(first_generation, "metadata.finish_reason") == "tool_calls"


async def test_generation_usage_is_split_into_exclusive_buckets(
    langfuse: Langfuse, exporter: InMemorySpanExporter
) -> None:
    await _run_turn(langfuse, _ScriptedClient([_tool_call_turn(), _final_answer_turn()]))

    generations = [
        span for span in _spans(langfuse, exporter) if span.name == "generate-chat-reply"
    ]

    assert _json_attr(generations[0], "usage_details") == {"input": 50, "output": 10}
    assert _json_attr(generations[1], "usage_details") == {
        "input": 20,
        "input_cached_tokens": 100,
        "input_cache_write_tokens": 5,
        "output": 25,
        "output_reasoning_tokens": 15,
    }


async def test_tool_observation_records_arguments_and_result(
    langfuse: Langfuse, exporter: InMemorySpanExporter
) -> None:
    await _run_turn(langfuse, _ScriptedClient([_tool_call_turn(), _final_answer_turn()]))

    tool = next(span for span in _spans(langfuse, exporter) if span.name == "get_current_utc_time")

    assert _json_attr(tool, "input") == {}
    returned_time = datetime.fromisoformat(tool.attributes["langfuse.observation.output"])
    assert returned_time.utcoffset() == timedelta(0)


async def test_failed_llm_call_marks_generation_and_turn_as_errors(
    langfuse: Langfuse, exporter: InMemorySpanExporter
) -> None:
    with pytest.raises(OpenRouterRequestFailed):
        await _run_turn(langfuse, _FailingClient())

    spans = {span.name: span for span in _spans(langfuse, exporter)}

    assert spans["generate-chat-reply"].attributes["langfuse.observation.level"] == "ERROR"
    assert (
        "upstream down"
        in spans["generate-chat-reply"].attributes["langfuse.observation.status_message"]
    )
    assert spans["answer-chat-message"].attributes["langfuse.observation.level"] == "ERROR"
