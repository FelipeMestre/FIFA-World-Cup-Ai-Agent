import { cn } from "@/lib/utils";

/**
 * Square tile for a team code or player initials, like the code tiles on a
 * scoreboard. An optional 2px `seriesColor` frame marks side A/home/player A
 * (accent-live) vs side B/away/player B (ink-secondary), per
 * design/README.md's series mapping -- never any other pairing.
 */
export function AvatarBadge({
  label,
  size = 44,
  seriesColor,
  className,
}: {
  label: string;
  size?: number;
  seriesColor?: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex shrink-0 items-center justify-center bg-surface-700 font-display font-bold tracking-[0.02em] text-ink-primary uppercase",
        className,
      )}
      style={{
        width: size,
        height: size,
        // The condensed display face needs a larger size than a regular one to fill the tile.
        fontSize: Math.max(13, Math.round(size * 0.4)),
        border: `${seriesColor ? 2 : 1}px solid ${seriesColor ?? "var(--color-border-strong)"}`,
      }}
    >
      {label}
    </div>
  );
}
