from typing import Protocol
from uuid import UUID

from src.domain.chat.model.chat_message import ChatMessage, ChatMessageRole
from src.domain.chat.model.message import Message


class ChatMessageRepositoryInterface(Protocol):
    async def append_message(
        self,
        conversation_id: UUID,
        role: ChatMessageRole,
        content: str,
        widgets: list[tuple[str, str, dict]] | None = None,
        metadata: dict | None = None,
    ) -> ChatMessage: ...
    async def list_for_conversation(
        self, conversation_id: UUID, user_id: int
    ) -> list[ChatMessage]: ...
    async def is_owned_user_message(
        self, message_id: int, conversation_id: UUID, user_id: int
    ) -> bool: ...
    async def list_prompt_turns(self, conversation_id: UUID) -> list[Message]: ...
