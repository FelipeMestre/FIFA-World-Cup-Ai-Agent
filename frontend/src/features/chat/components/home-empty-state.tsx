import { HomePromptCard } from "@/features/chat/components/home-prompt-card";
import { cn } from "@/lib/utils";

/** One question per answer type the assistant can return as a widget. */
const SUGGESTED_PROMPTS = [
  {
    title: "Compare Messi vs Mbappé",
    hint: "Player comparison · per 90",
    iconPath: "M5 16V9M10 16V4M15 16v-5",
  },
  {
    title: "How did Argentina perform defensively?",
    hint: "Team analysis · 7 matches",
    iconPath: "M10 3l6 2.5V10c0 3.5-2.6 6-6 7-3.4-1-6-3.5-6-7V5.5z",
  },
  {
    title: "France vs Spain semifinal breakdown",
    hint: "Match analysis · events and lineups",
    iconPath: "M3 5h14v10H3zM10 5v10",
  },
  {
    title: "Which keeper made the most saves?",
    hint: "Player ranking · goalkeepers",
    iconPath: "M10 4a3 3 0 1 1 0 6 3 3 0 0 1 0-6M4.5 16.5c0.8-3 3-4.5 5.5-4.5s4.7 1.5 5.5 4.5",
  },
];

/**
 * The suggested questions. Rendered twice by the home page, once per layout:
 * above the composer on mobile (the composer docks to the bottom there) and
 * below it on desktop. `className` picks which one is displayed, so DOM order
 * and visual order stay the same in both.
 */
export function SuggestedPrompts({
  onSelect,
  className,
}: {
  onSelect: (question: string) => void;
  className?: string;
}) {
  return (
    <div className={cn("w-full flex-col items-center", className)}>
      <div className="flex w-full max-w-[760px] flex-col gap-ds-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-ds-4 gap-y-ds-1">
          <span className="text-label-sm text-ink-muted">Try asking</span>
          <span className="hidden text-data-sm text-ink-muted sm:inline">
            World Cup 2026 · 104 matches · 48 teams · 16 host cities
          </span>
        </div>
        <div className="grid grid-cols-1 gap-ds-2 sm:grid-cols-2">
          {SUGGESTED_PROMPTS.map((prompt) => (
            <HomePromptCard key={prompt.title} {...prompt} onClick={() => onSelect(prompt.title)} />
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * The empty state above the composer: what the assistant does, in one
 * sentence. On mobile it also carries the suggested questions and takes the
 * free height, which pushes the composer to the bottom edge; it scrolls on its
 * own there, so the composer stays on screen on short phones.
 */
export function HomeHero({ onSelectPrompt }: { onSelectPrompt: (question: string) => void }) {
  return (
    <div className="flex min-h-0 w-full flex-1 flex-col items-center justify-center-safe gap-ds-6 overflow-y-auto px-ds-4 py-ds-6 md:flex-none md:gap-ds-8 md:overflow-visible md:px-ds-12 md:pt-0 md:pb-ds-8">
      <div className="flex max-w-[760px] flex-col items-center gap-ds-2 text-center md:gap-ds-4">
        <h1 className="text-heading-lg tracking-[-0.02em] text-balance md:text-[52px] md:leading-[56px] md:font-bold">
          Every match, player and team,{" "}
          <span className="text-brand-strong md:block">one question away.</span>
        </h1>
        <p className="max-w-[560px] text-body-md text-pretty text-ink-secondary md:text-[16px] md:leading-[24px]">
          Ask in plain words. Answers come back as numbers, charts and match breakdowns you can
          open in detail.
        </p>
      </div>
      <SuggestedPrompts className="flex md:hidden" onSelect={onSelectPrompt} />
    </div>
  );
}
