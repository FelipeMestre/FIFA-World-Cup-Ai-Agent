"use client";

import { Pencil } from "lucide-react";

/**
 * The active thread's top bar on desktop: its title, which renames on click.
 * Rendered above both the thread column and the side panel (home-shell.tsx),
 * so the panel starts right where this bar ends and needs no header of its
 * own. Mobile shows the title in `AppHeader` instead and renames from the
 * conversations drawer.
 */
export function ThreadHeader({
  title,
  canRename,
  onRename,
}: {
  title: string;
  canRename: boolean;
  onRename: () => void;
}) {
  return (
    <header className="hidden h-14 shrink-0 items-center border-b border-border-subtle px-ds-6 md:flex">
      {canRename ? (
        <button
          type="button"
          onClick={onRename}
          className="group focus-ring -ml-ds-2 flex min-w-0 items-center gap-ds-2 rounded-md px-ds-2 py-ds-1 text-left transition-colors duration-150 ease-out hover:bg-surface-800"
        >
          <span className="truncate text-heading-sm">{title}</span>
          <Pencil
            className="size-3.5 shrink-0 text-ink-muted transition-colors duration-150 ease-out group-hover:text-ink-primary"
            aria-hidden
          />
          <span className="sr-only">Rename chat</span>
        </button>
      ) : (
        <span className="truncate text-heading-sm">{title}</span>
      )}
    </header>
  );
}
