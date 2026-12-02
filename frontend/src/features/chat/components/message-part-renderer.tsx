import { AssistantText } from "@/features/chat/components/chat-bubble";
import { WidgetCompare } from "@/features/chat/components/widget-compare";
import { WidgetMatch } from "@/features/chat/components/widget-match";
import { WidgetPlayer } from "@/features/chat/components/widget-player";
import { WidgetRanking } from "@/features/chat/components/widget-ranking";
import { WidgetTeamCompare } from "@/features/chat/components/widget-team-compare";
import { WidgetTeam } from "@/features/chat/components/widget-team";
import type { EntityRef, MessagePart } from "@/features/chat/types";
import type { ReactNode } from "react";

/**
 * Fades and lifts a widget in when it mounts mid-stream (`@starting-style`),
 * so a card arriving from a tool call doesn't pop in. Replayed widgets render
 * without it. Reduced motion keeps the fade and drops the movement.
 */
// 400ms, above the 300ms UI norm on purpose: this is arriving content, not a
// response to a click, and a shorter entrance read as an instant pop.
const STREAM_ENTER_CLASSES =
  "transition-[opacity,translate,scale] duration-400 ease-out-strong " +
  "starting:opacity-0 starting:translate-y-3 starting:scale-[0.97] " +
  "motion-reduce:starting:translate-y-0 motion-reduce:starting:scale-100";

function StreamEnter({ active, children }: { active: boolean; children: ReactNode }) {
  // Same wrapper either way: dropping it when the stream ends would remount the widget.
  return (
    <div data-stream-enter={active || undefined} className={active ? STREAM_ENTER_CLASSES : undefined}>
      {children}
    </div>
  );
}

function isActive(ref: EntityRef, openEntity: EntityRef | null): boolean {
  return openEntity != null && openEntity.type === ref.type && openEntity.id === ref.id;
}

/**
 * Switches on `part.type` to render the right bubble/widget. "team_widget",
 * "match_widget", and "player_widget" arrive live from the backend's
 * `get_team_analysis`, `get_match_analysis`, and `get_player_analysis`
 * tools; "compare_widget" remains forward-compat until its tool exists, and
 * is exercised today only by `/design-preview`.
 */
export function MessagePartView({
  part,
  openEntity,
  onOpenEntity,
  isStreaming = false,
}: {
  part: MessagePart;
  openEntity: EntityRef | null;
  onOpenEntity: (ref: EntityRef) => void;
  /** True while the answer this part belongs to is still streaming. */
  isStreaming?: boolean;
}) {
  if (part.type === "text") {
    return <AssistantText isStreaming={isStreaming}>{part.content}</AssistantText>;
  }
  return (
    <StreamEnter active={isStreaming}>
      <WidgetPart part={part} openEntity={openEntity} onOpenEntity={onOpenEntity} />
    </StreamEnter>
  );
}

function WidgetPart({
  part,
  openEntity,
  onOpenEntity,
}: {
  part: Exclude<MessagePart, { type: "text" }>;
  openEntity: EntityRef | null;
  onOpenEntity: (ref: EntityRef) => void;
}) {
  switch (part.type) {
    case "team_widget": {
      const ref: EntityRef = { type: "team", id: part.data.id };
      return (
        <WidgetTeam
          team={part.data}
          active={isActive(ref, openEntity)}
          onViewDetails={() => onOpenEntity(ref)}
        />
      );
    }
    case "match_widget": {
      const ref: EntityRef = { type: "match", id: part.data.id };
      return (
        <WidgetMatch
          match={part.data}
          active={isActive(ref, openEntity)}
          onViewDetails={() => onOpenEntity(ref)}
        />
      );
    }
    case "player_widget": {
      const ref: EntityRef = { type: "player", id: part.data.id };
      return (
        <WidgetPlayer
          player={part.data}
          active={isActive(ref, openEntity)}
          onViewDetails={() => onOpenEntity(ref)}
        />
      );
    }
    case "compare_widget": {
      const ref: EntityRef = { type: "compare", id: part.data.id };
      return (
        <WidgetCompare
          comparison={part.data}
          active={isActive(ref, openEntity)}
          onViewDetails={() => onOpenEntity(ref)}
        />
      );
    }
    case "ranking_widget": {
      const ref: EntityRef = { type: "ranking", id: part.data.id };
      return (
        <WidgetRanking
          ranking={part.data}
          active={isActive(ref, openEntity)}
          onViewDetails={() => onOpenEntity(ref)}
        />
      );
    }
    case "team_compare_widget": {
      const ref: EntityRef = { type: "team_compare", id: part.data.id };
      return (
        <WidgetTeamCompare
          comparison={part.data}
          active={isActive(ref, openEntity)}
          onViewDetails={() => onOpenEntity(ref)}
        />
      );
    }
    default:
      return null;
  }
}
