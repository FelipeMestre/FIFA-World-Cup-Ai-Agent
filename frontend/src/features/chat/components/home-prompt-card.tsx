"use client";

import { ArrowRight } from "lucide-react";

/**
 * One suggested question, as a cell of the index on the empty state. Cells
 * share their hairlines like the rows of a fixture table instead of floating
 * as separate cards. The number is its place in the index; the glyph is the
 * one the matching widget's header uses, so the cell hints at the kind of
 * answer that comes back. Clicking sends the question as is.
 */
export function HomePromptCard({
  index,
  title,
  hint,
  iconPath,
  onClick,
}: {
  index: number;
  title: string;
  hint: string;
  iconPath: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group focus-ring flex min-h-[76px] items-center gap-ds-4 border-r border-b border-border-subtle px-ds-4 py-ds-3 text-left text-ink-primary transition-colors duration-150 ease-out hover:bg-surface-900 active:bg-surface-800 focus-visible:relative focus-visible:z-10"
    >
      <span className="text-data-sm text-ink-muted" aria-hidden="true">
        {String(index).padStart(2, "0")}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-ds-1">
        <span className="text-heading-sm">{title}</span>
        <span className="flex items-center gap-ds-2 text-label-sm text-ink-muted">
          <svg
            width="14"
            height="14"
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="square"
            className="shrink-0"
            aria-hidden="true"
          >
            <path d={iconPath} />
          </svg>
          {hint}
        </span>
      </span>
      <ArrowRight
        className="size-4 shrink-0 text-ink-muted transition-[translate,color] duration-150 ease-out group-hover:text-brand motion-safe:group-hover:translate-x-1"
        aria-hidden
      />
    </button>
  );
}
