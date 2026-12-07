/**
 * Shown by `HomeThread` while a saved conversation loads -- pulsing bars
 * echoing `MessageList`'s turn layout: a short label, the question line, then
 * the answer's lines.
 */
export function MessageListSkeleton() {
  return (
    <div className="flex w-full flex-col" aria-hidden="true">
      {["w-3/5", "w-2/5"].map((questionWidth) => (
        <div
          key={questionWidth}
          className="flex flex-col gap-ds-6 py-ds-8 not-first:border-t not-first:border-border-subtle first:pt-0"
        >
          <div className="flex flex-col gap-ds-3">
            <div className="h-3 w-24 bg-surface-800 motion-safe:animate-pulse" />
            <div className={`h-6 max-w-[520px] bg-surface-800 motion-safe:animate-pulse ${questionWidth}`} />
          </div>
          <div className="flex flex-col gap-ds-2">
            <div className="h-4 w-4/5 max-w-[640px] bg-surface-800 motion-safe:animate-pulse" />
            <div className="h-4 w-3/5 max-w-[520px] bg-surface-800 motion-safe:animate-pulse" />
            <div className="h-4 w-2/5 max-w-[360px] bg-surface-800 motion-safe:animate-pulse" />
          </div>
        </div>
      ))}
    </div>
  );
}
