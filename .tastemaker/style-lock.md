# Style lock: World Cup AI Scout

Locked 2026-12-07. Implemented in `frontend/src/app/globals.css`. Reuse these tokens; do not re-derive a palette or a type pairing for new screens.

## Direction

- Thesis: a broadcast scoreboard crossed with a matchday programme. Warm black, ivory ink, one sun-gold action, celeste for the data series, condensed capitals, no rounded corners, structure drawn with hairlines.
- First viewport: a left-aligned headline in condensed capitals, a strip with what the dataset covers, a square command bar, a numbered index of example questions.
- Risk: capitals plus gold can read as a betting site if overused. Gold stays on the assistant mark, the one primary action and the headline's closing line.

## Palette

Generated in OKLCH, written in hex (the project's notation). Neutrals share hue 95.

| Role | Token | Hex |
| --- | --- | --- |
| Page | `surface-950` | `#090807` |
| Shells, panel, widgets | `surface-900` | `#100f0d` |
| Tiles | `surface-800` | `#181714` |
| Hover | `surface-700` | `#23221e` |
| Selected | `surface-600` | `#2f2e29` |
| Structural hairline | `border-subtle` | `#2c2b27` |
| Control boundary | `border-strong` | `#67665e` |
| Text | `ink-primary` | `#f2f0e7` |
| Secondary text | `ink-secondary` | `#c0beb5` |
| Muted text | `ink-muted` | `#9d9b93` |
| Assistant, primary action | `brand` | `#ebbd51` (hover `#f6d476`, label `#130f06`) |
| Series A, links, focus ring | `accent-live` | `#8bc6ef` |
| Positive / negative outcome | `data-positive` / `data-negative` | `#56db8f` / `#fd7466` |

## Color contract

Measured with `check_contrast.py --matrix`.

- Text-safe (4.5:1 or more): ink-primary on 950 (17.53) and on 800 (15.70); ink-muted on 900 (6.88), 800 (6.44) and 700 (5.72); brand on 950 (11.37); label on brand (10.86); accent-live on 950 (10.88) and 900 (10.42); data-negative on 900 (7.18); data-positive on 900 (10.88).
- UI-safe (3:1 or more): border-strong on 950 (3.47), 900 (3.32) and 800 (3.11).
- Decorative only: border-subtle on 950 (1.41); surface steps against each other. Never the only carrier of a state.
- Not legal: ivory text on gold or on celeste (1.5 to 1.6). Labels on those fills use the dark `on-*` token.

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

No photography or illustration: the screens are data views. The owl mark is preserved from the existing identity and recut in black on a gold tile. Icons: lucide only.

## Do not

- Round a corner, add a glow, or put gold on anything but the assistant mark, the primary action and the headline's closing line.
- Set body copy or questions in capitals.
- Use `cn` from the `cn` package directly: import it from `@/lib/utils`, which knows the type scale.
