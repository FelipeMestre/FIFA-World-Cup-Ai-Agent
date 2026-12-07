"use client";

import { ArrowRight } from "lucide-react";

/**
 * One suggested question on the empty state. The glyph is the same one the
 * matching widget's header uses, so the card hints at the kind of answer that
 * comes back; clicking sends the question as is.
 */
export function HomePromptCard({
  title,
  hint,
  iconPath,
  onClick,
}: {
  title: string;
  hint: string;
  iconPath: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group focus-ring flex min-h-[64px] items-center gap-ds-3 rounded-lg border border-border-subtle bg-surface-900 px-ds-4 py-ds-2 text-left md:min-h-[72px] md:py-ds-3 text-ink-primary transition-colors duration-150 ease-out hover:border-border-strong hover:bg-surface-800 active:bg-surface-700"
    >
      <svg
        width="20"
        height="20"
        viewBox="0 0 20 20"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="square"
        className="shrink-0 text-ink-muted transition-colors duration-150 ease-out group-hover:text-ink-primary"
        aria-hidden="true"
      >
        <path d={iconPath} />
      </svg>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-heading-sm">{title}</span>
        <span className="text-body-sm text-ink-muted">{hint}</span>
      </span>
      <ArrowRight
        className="size-4 shrink-0 text-ink-muted transition-[translate,color] duration-150 ease-out group-hover:text-ink-primary motion-safe:group-hover:translate-x-0.5"
        aria-hidden
      />
    </button>
  );
}
