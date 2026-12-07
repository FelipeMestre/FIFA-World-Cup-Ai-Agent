# Style lock: World Cup AI Scout

Locked 2026-12-07; the palette was confirmed by the user the same day. Implemented in `frontend/src/app/globals.css`. Reuse these tokens; do not re-derive a palette or a type pairing for new screens.

## Direction

- Thesis: a broadcast scoreboard crossed with a matchday programme. Neutral black, white ink, one accent (celeste), condensed capitals, no rounded corners, structure drawn with hairlines.
- First viewport: a left-aligned headline in condensed capitals, a strip with what the dataset covers, a square command bar, a numbered index of example questions.
- Hard rule from the user: **yellow and black are never used together**. This palette contains no yellow, gold or amber at all, and no warm cast in its neutrals.

## Palette

Generated in OKLCH, written in hex (the project's notation). Neutrals share hue 250 at almost no chroma.

| Role | Token | Hex |
| --- | --- | --- |
| Page | `surface-950` | `#07080a` |
| Shells, panel, widgets | `surface-900` | `#0e1012` |
| Tiles | `surface-800` | `#15171a` |
| Hover | `surface-700` | `#1f2225` |
| Selected | `surface-600` | `#2b2e32` |
| Structural hairline | `border-subtle` | `#292c2f` |
| Control boundary | `border-strong` | `#62676c` |
| Text | `ink-primary` | `#f0f2f4` |
| Secondary text, series B | `ink-secondary` | `#babec3` |
| Muted text | `ink-muted` | `#979ca1` |
| Assistant, primary action | `brand` | `#7ac4f3` (hover `#a2d9fc`, label `#06131e`) |
| Series A, links, focus ring | `accent-live` | same value as `brand` |
| Third data band, benchmark | `data-neutral` | `#82878c` |
| Positive / negative outcome | `data-positive` / `data-negative` | `#56db8f` / `#fd7466` |

One accent, two roles: `brand` and `accent-live` hold the same celeste but stay separate tokens, so a later theme can split them without touching a component.

## Color contract

Measured with `check_contrast.py --matrix`.

- Text-safe (4.5:1 or more): ink-primary on 950 (17.85) and on 800 (16.00); ink-secondary on 800 (9.61); ink-muted on 900 (6.89), 800 (6.49) and 700 (5.77); celeste on 950 (10.51), 900 (10.00) and 800 (9.42); label on celeste (9.84); data-negative on 900 (7.14); data-positive on 900 (10.83); data-neutral on 800 (4.95).
- UI-safe (3:1 or more): border-strong on 950 (3.51), 900 (3.34) and 800 (3.14).
- Decorative only: border-subtle on 950 (1.43); surface steps against each other. Never the only carrier of a state.
- Not legal: white text on a celeste fill (1.70). Labels on celeste use the dark `on-brand` token.
- Series A (celeste) and series B (`ink-secondary`) have the same lightness and differ by hue only; they are always also told apart by position or label.

## Typography

- Display and headings: Big Shoulders, 700 and 800, uppercase.
- Body and labels: Archivo, 400 to 600, sentence case.
- Smallest label and every measured number: IBM Plex Mono, tabular figures.
- Prose is never set in capitals. Names inside stat tiles use the display face, measurements use the mono one.

## Shape language

- Radius is zero everywhere, enforced in the base layer. Round shapes exist only as SVG (spinner, age-mix ring).
- Surfaces are flat. Only layers floating over content cast a shadow (menus, mobile sheet, jump control).
- Cells that belong together share their hairlines instead of floating as separate cards.

## Density & spacing

The project's `ds-*` scale. Content column 760px in a thread, 920px on the empty state. Widgets 640px.

## Structure

App shell, not a marketing page: sidebar, thread, detail panel. The thread is a numbered question-and-answer transcript, not chat bubbles.

## Reference intelligence

Viewed 2026-12-07:
- Opta Analyst (theanalyst.com): condensed capitals for section heads, a score strip of square cells, dense tables. Taken: the capitals, the strip, the tabular density. Rejected: its purple, its pill tabs.
- FotMob (fotmob.com): true-black base. Rejected: rounded cards and pills.
- Anti-reference: the generic AI chat layout (centered hero, rounded suggestion cards, violet on navy).

## Motion

App-shell track only: 150ms ease-out on state changes, pressed scale 0.96, 300ms for the drawer, panel and sheet, word fade on streamed answers. All movement sits behind `prefers-reduced-motion`.

## Assets

No photography or illustration: the screens are data views. The owl mark is preserved from the existing identity and recut in black on a celeste tile. Icons: lucide only.

## Do not

- Use yellow, gold or amber, in any role. Yellow next to black is off limits for this user.
- Round a corner or add a glow.
- Set body copy or questions in capitals.
- Use `cn` from the `cn` package directly: import it from `@/lib/utils`, which knows the type scale.
