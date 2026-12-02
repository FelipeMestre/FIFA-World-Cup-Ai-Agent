"""Langfuse tracing adapters for the chat worker.

One trace per unit of work, following Langfuse's trace best practices:

- `trace_chat_turn` opens the root `agent` observation of one chat turn
  (input: the user's message, output: the assistant's reply) on a trace id
  derived from the user message id (`chat_turn_trace_id`), and propagates
  `session_id` (the conversation id) and `user_id` to every observation.
- `TracedOpenRouterClient` wraps any `OpenRouterClientInterface` and records
  each model invocation as its own `generation`: the messages sent, the
  served model, the reasoning, the tool calls requested and token usage.
- `trace_tool_registry` wraps each tool handler in a `tool` observation, so
  tool calls appear as siblings of the generation that requested them.

None of this is visible to the domain layer: the worker composes these
adapters around the client and registry it already hands to `ChatService`.
With tracing disabled (no Langfuse keys) every observation is a no-op.
"""

from collections.abc import AsyncIterator, Iterator
from contextlib import contextmanager
from datetime import UTC, datetime

from langfuse import Langfuse, LangfuseAgent, LangfuseSpan, propagate_attributes
from pydantic import BaseModel

from src.domain.chat.tools.registry import ToolDefinition
from src.domain.chat.tools.tool_execution_result import ToolExecutionResult
from src.infra.openrouter.interfaces.openrouter_client_interface import (
    OpenRouterClientInterface,
)
from src.infra.openrouter.schemas import ChatCompletionChunk, ToolCall

CHAT_TURN_OBSERVATION = "answer-chat-message"
CATEGORIZATION_OBSERVATION = "categorize-conversation"


def chat_turn_trace_id(user_message_id: int) -> str:
    """Deterministic trace id of the chat turn started by this user message, so
    feedback recorded later from the API lands on the worker's trace."""
    return Langfuse.create_trace_id(seed=f"chat-turn:{user_message_id}")


@contextmanager
def trace_chat_turn(
    langfuse: Langfuse,
    *,
    conversation_id: str,
    user_id: int,
    user_message: str,
    user_message_id: int,
) -> Iterator[LangfuseAgent]:
    """Root observation of one chat turn. Set its output to the final reply."""
    with (
        langfuse.start_as_current_observation(
            as_type="agent",
            name=CHAT_TURN_OBSERVATION,
            input=user_message,
            metadata={"user_message_id": str(user_message_id)},
            trace_context={"trace_id": chat_turn_trace_id(user_message_id)},
        ) as turn,
        propagate_attributes(
            user_id=str(user_id), session_id=conversation_id, trace_name=CHAT_TURN_OBSERVATION
        ),
        _errors_recorded_on(turn),
    ):
        yield turn


@contextmanager
def trace_conversation_categorization(
    langfuse: Langfuse, *, conversation_id: str, user_id: int, first_message: str
) -> Iterator[LangfuseSpan]:
    """Root observation of the title/icon classification of a new conversation."""
    with (
        langfuse.start_as_current_observation(
            as_type="span", name=CATEGORIZATION_OBSERVATION, input=first_message
        ) as categorization,
        propagate_attributes(
            user_id=str(user_id),
            session_id=conversation_id,
            trace_name=CATEGORIZATION_OBSERVATION,
        ),
        _errors_recorded_on(categorization),
    ):
        yield categorization


class TracedOpenRouterClient:
    """Records every `create_chat_completion` call as a Langfuse generation
    nested under the active observation, then streams the chunks unchanged."""

    def __init__(
        self,
        inner: OpenRouterClientInterface,
        langfuse: Langfuse,
        *,
        generation_name: str,
        model_parameters: dict[str, str | list[str]] | None = None,
    ) -> None:
        self._inner = inner
        self._langfuse = langfuse
        self._generation_name = generation_name
        self._model_parameters = model_parameters

    async def create_chat_completion(
        self, messages: list[dict], tools: list[dict] | None = None
    ) -> AsyncIterator[ChatCompletionChunk]:
        # Not `start_as_current_observation`: this is an async generator, and a
        # context attached here would leak into the caller between yields.
        generation = self._langfuse.start_observation(
            as_type="generation",
            name=self._generation_name,
            input=messages,
            model_parameters=self._model_parameters,
            metadata={"tools": [tool["function"]["name"] for tool in tools or []]},
        )
        recorder = _GenerationRecorder()
        chunks = self._inner.create_chat_completion(messages, tools)
        try:
            async for chunk in chunks:
                recorder.absorb(chunk)
                yield chunk
        except GeneratorExit:
            # Consumer stopped early: close the upstream HTTP stream now.
            await chunks.aclose()
            raise
        except BaseException as exc:
            generation.update(level="ERROR", status_message=_describe(exc))
            raise
        finally:
            generation.update(**recorder.observation_fields())
            generation.end()


def trace_tool_registry(
    registry: dict[str, ToolDefinition], langfuse: Langfuse
) -> dict[str, ToolDefinition]:
    """The same tools, each handler recorded as a `tool` observation."""
    return {
        name: tool.model_copy(update={"handler": _traced_handler(name, tool, langfuse)})
        for name, tool in registry.items()
    }


def _traced_handler(name: str, tool: ToolDefinition, langfuse: Langfuse):
    async def handler(args: BaseModel) -> ToolExecutionResult:
        with (
            langfuse.start_as_current_observation(
                as_type="tool",
                name=name,
                input=args.model_dump(mode="json"),
                metadata={"widget_type": tool.widget_type} if tool.widget_type else None,
            ) as observation,
            _errors_recorded_on(observation),
        ):
            execution = await tool.handler(args)
            observation.update(output=execution.content)
            return execution

    return handler


@contextmanager
def _errors_recorded_on(observation: LangfuseSpan | LangfuseAgent) -> Iterator[None]:
    try:
        yield
    except BaseException as exc:
        observation.update(level="ERROR", status_message=_describe(exc))
        raise


def _describe(exc: BaseException) -> str:
    return f"{exc.__class__.__name__}: {exc}" if str(exc) else exc.__class__.__name__


class _GenerationRecorder:
    """Accumulates one completion stream into Langfuse generation fields."""

    def __init__(self) -> None:
        self._content: list[str] = []
        self._reasoning: list[str] = []
        self._tool_calls: list[ToolCall] = []
        self._finish_reason: str | None = None
        self._model: str | None = None
        self._first_token_at: datetime | None = None
        self._usage: ChatCompletionChunk | None = None

    def absorb(self, chunk: ChatCompletionChunk) -> None:
        if (chunk.delta_content or chunk.delta_reasoning) and self._first_token_at is None:
            self._first_token_at = datetime.now(UTC)
        if chunk.delta_content:
            self._content.append(chunk.delta_content)
        if chunk.delta_reasoning:
            self._reasoning.append(chunk.delta_reasoning)
        if chunk.tool_calls:
            self._tool_calls = chunk.tool_calls
        if chunk.finish_reason is not None:
            self._finish_reason = chunk.finish_reason
        if chunk.model is not None:
            self._model = chunk.model
        if chunk.prompt_tokens is not None or chunk.completion_tokens is not None:
            self._usage = chunk

    def observation_fields(self) -> dict:
        fields: dict = {"output": self._assistant_message()}
        if self._model is not None:
            fields["model"] = self._model
        if self._first_token_at is not None:
            fields["completion_start_time"] = self._first_token_at
        if self._finish_reason is not None:
            fields["metadata"] = {"finish_reason": self._finish_reason}
        if self._usage is not None:
            fields["usage_details"] = _exclusive_usage(self._usage)
        return fields

    def _assistant_message(self) -> dict:
        # OpenAI message shape, so Langfuse renders tool calls as cards.
        message: dict = {"role": "assistant", "content": "".join(self._content)}
        if self._reasoning:
            message["reasoning"] = "".join(self._reasoning)
        if self._tool_calls:
            message["tool_calls"] = [
                {
                    "id": call.id,
                    "type": "function",
                    "function": {"name": call.name, "arguments": call.arguments},
                }
                for call in self._tool_calls
            ]
        return message


def _exclusive_usage(usage: ChatCompletionChunk) -> dict[str, int]:
    """OpenRouter counts are inclusive (cached and cache-write tokens inside
    `prompt_tokens`, reasoning inside `completion_tokens`); Langfuse needs each
    token in exactly one bucket or it double-counts usage and cost."""
    cached = usage.cached_tokens or 0
    cache_write = usage.cache_write_tokens or 0
    reasoning = usage.reasoning_tokens or 0
    details: dict[str, int] = {}
    if usage.prompt_tokens is not None:
        details["input"] = max(usage.prompt_tokens - cached - cache_write, 0)
    if cached:
        details["input_cached_tokens"] = cached
    if cache_write:
        details["input_cache_write_tokens"] = cache_write
    if usage.completion_tokens is not None:
        details["output"] = max(usage.completion_tokens - reasoning, 0)
    if reasoning:
        details["output_reasoning_tokens"] = reasoning
    return details
