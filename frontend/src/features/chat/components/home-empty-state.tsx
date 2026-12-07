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

/** What the dataset covers. Facts about the tournament, not live status. */
const DATASET_FACTS = ["104 matches", "48 teams", "16 host cities"];

/**
 * The band across the top of the empty state on desktop: which tournament the
 * assistant knows, and how much of it. It sits where the thread's header sits
 * once a conversation is open, so the page keeps the same top edge.
 */
export function DatasetStrip() {
  return (
    // One line, always: facts that do not fit are cut off at the edge rather
    // than wrapping inside the band.
    <div className="hidden h-14 shrink-0 items-center gap-ds-6 overflow-hidden border-b border-border-subtle px-ds-6 text-label-sm whitespace-nowrap text-ink-muted md:flex">
      <span className="text-ink-primary">FIFA World Cup 2026</span>
      {DATASET_FACTS.map((fact) => (
        <span key={fact} className="flex items-center gap-ds-6">
          <span className="h-3 w-px bg-border-strong" aria-hidden="true" />
          {fact}
        </span>
      ))}
    </div>
  );
}

/**
 * The suggested questions, as a numbered index. Rendered twice by the home
 * page, once per layout: above the composer on mobile (the composer docks to
 * the bottom there) and below it on desktop. `className` picks which one is
 * displayed, so DOM order and visual order stay the same in both.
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
      <div className="flex w-full max-w-[920px] flex-col gap-ds-3">
        <span className="text-label-sm text-ink-muted">Try asking</span>
        {/* The grid draws the top and left hairlines; each cell draws its own
            right and bottom one, so shared edges are a single line. */}
        <div className="grid grid-cols-1 border-t border-l border-border-subtle sm:grid-cols-2">
          {SUGGESTED_PROMPTS.map((prompt, position) => (
            <HomePromptCard
              key={prompt.title}
              index={position + 1}
              {...prompt}
              onClick={() => onSelect(prompt.title)}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * The empty state above the composer: what the assistant does, set as a
 * headline. Left-aligned on a wide column rather than centered. On mobile it
 * also carries the suggested questions and takes the free height, which
 * pushes the composer to the bottom edge; it scrolls on its own there, so the
 * composer stays on screen on short phones.
 */
export function HomeHero({ onSelectPrompt }: { onSelectPrompt: (question: string) => void }) {
  return (
    <div className="flex min-h-0 w-full flex-1 flex-col items-center justify-center-safe gap-ds-6 overflow-y-auto px-ds-4 py-ds-6 md:flex-none md:overflow-visible md:px-ds-12 md:pt-0 md:pb-ds-6">
      <div className="flex w-full max-w-[920px] flex-col gap-ds-3 md:gap-ds-5">
        {/* Sized so each sentence holds one line from about 1024px wide: two
            lines in all, which leaves the composer and the whole question
            index on screen on a laptop without scrolling. */}
        <h1 className="text-heading-lg text-balance md:text-[48px] md:leading-[46px] md:font-extrabold xl:text-[64px] xl:leading-[60px]">
          Every match, player and team.{" "}
          <span className="text-brand md:block">One question away.</span>
        </h1>
        <p className="max-w-[520px] text-body-md text-pretty text-ink-secondary md:text-[16px] md:leading-[24px]">
          Ask in plain words. Answers come back as numbers, charts and match breakdowns you can
          open in detail.
        </p>
      </div>
      <SuggestedPrompts className="flex md:hidden" onSelect={onSelectPrompt} />
    </div>
  );
}
