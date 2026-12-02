import { NextResponse } from "next/server";

import { isConversationId } from "@/features/chat/conversation-id";
import { proxyBackendJson } from "@/lib/api/proxy-backend-json";

const MESSAGE_ID_PATTERN = /^[1-9][0-9]*$/;

/** Proxies `POST /conversations/{id}/messages/{messageId}/feedback` (backend 204 -> 200 null). */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ conversationId: string; messageId: string }> },
) {
  const { conversationId, messageId } = await params;
  if (!isConversationId(conversationId) || !MESSAGE_ID_PATTERN.test(messageId)) {
    return NextResponse.json({ detail: "Message not found" }, { status: 404 });
  }

  return proxyBackendJson(`/conversations/${conversationId}/messages/${messageId}/feedback`, {
    method: "POST",
    body: JSON.stringify(await request.json()),
  });
}
