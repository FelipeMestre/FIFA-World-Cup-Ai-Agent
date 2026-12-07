# Design refresh

Objective: improve the frontend's design and interactivity without changing the Owl Night identity.
Branch: `feature/design-refresh` · Delivery: `ask-on-risk` · Runner: `cd frontend && npx vitest run` + `npm run lint`.

## Specs

- **S1** Scan every screen in the browser first: "`/home` (chat vacío y con conversación), la lista de conversaciones, los widgets y el panel lateral de equipos y partidos, `/login`, y las pantallas de admin. Revisá también vista mobile y modo oscuro si existe."
- **S2** "dame una versión mejorada del diseño", implemented in `frontend/`, applying `better-ui`, `better-colors`, `better-layout`, `no-ai-design-slop`, `apple-design`.
- **S3** "con mejor interactividad": "estados hover, focus y pressed, transiciones, feedback de carga, comportamiento del chat mientras llega la respuesta".
- **S4** Follow `AGENTS.md`: Tailwind utilities on the `ds-*` scale, shadcn components before custom CSS, feature architecture, files under 400 lines, Next.js 16 docs.
- **S5** Done means: own `feature/` branch, conventional commits, `npx vitest run` and lint pass, each screen verified in the browser, before/after captures with a short summary. No push, PR, merge or deploy.
- **S6** Constraints: minimum real chat messages (OpenRouter key, 15 guest messages a day), never `pytest -m llm_eval`, never backend tests against the dev database.
- **S7** (replaces the look delivered for S2) "otro diseño que sea más radical, y que se vea más premium, con los bordes de los divs más rectos, 'menos claude'. Incluso quizas con mejores colores de los actuales"

## Tasks

- [x] **T1** (S2, S3, S4) Foundations: shared press/hover/focus states, pointer cursor, dark color scheme, one product name. Route: inline. Commits `a2975ab`, `948727a`.
- [x] **T2** (S2, S3) One composer for the empty and thread states: auto-grow, focus frame, match chip always visible, typing while the answer streams. Route: inline. Commit `d24da58`.
- [x] **T3** (S2, S4) Home shell, empty state and sidebar: one responsive layout, mobile drawer, Cmd/Ctrl+K, decoration without a job removed, `home-shell.tsx` at 275 lines. Route: inline. Commit `92a30a0`.
- [x] **T4** (S3) Thread while the answer arrives: thinking status, readable tool status, jump to latest, answer action states. Route: inline. Commit `f266792`.
- [x] **T5** (S2, S3) Sign-in page, side panel sheet, widget footer, team panel clipping. Route: inline. Commits `68feb36`, `f25ed73`.
- [x] **T6** (S1, S5) Browser verification per screen and before/after captures. Guest screens verified; admin screens pending (see L4, L7).
- [x] **T7** (S2, S7) Second direction after the first was rejected: the "Matchday" theme (palette, type, zero radius), a left-aligned empty state, the thread as a numbered transcript. Route: inline. Branch `feature/design-matchday`.

## Log

- **L1** (2026-12-05, user, verbatim) "Quiero que mejores el diseño de la app. con /better-ui /better-colors /better-layout /no-ai-design-slop /apple-design Escanea como se ve la app y dame una versión mejorada del diseño y con mejor interactividad. /design"
- **L2** (2026-12-05) PR #50 (streaming animation) is merged into `main` and present in this branch, so the chat work builds on it.
- **L3** (2026-12-07) Scan findings that drive the tasks:
  - Three product names on screen: "World Cup AI Scout" (sidebar), "Football Ai Scout" (tab title, mobile header), "Owl Analytics" (admin header).
  - Two composers with separate state: the match chip only exists in the empty-state one, yet its selection keeps being sent on follow-ups with no visible chip to clear it.
  - The main input has no focus indication (`focus:outline-none` on the textarea, nothing on the container) and does not grow with the text; it is disabled while the answer streams.
  - Nothing is shown between sending and the first token; tool calls show the raw tool name.
  - Mobile header: "History" and "New chat" do nothing; conversations are unreachable on mobile.
  - Dead or fake controls: disabled "Continue with SSO", non-link "Forgot password?", "⌘K" hint with no handler, "Tournament data up to date" status with no source.
  - Decoration without a job: ambient violet/blue glows, glow shadows on buttons, four differently tinted icon tiles, a dataset stat card inside the navigation.
  - Measured contrast: all text pairs pass 4.5:1 (lowest: on-brand on brand 4.97, ink-muted on surface-700 5.47). Input boundary `border-strong` measures 1.98:1 on surface-950 and 1.67:1 on surface-800, below the 3:1 non-text guideline; left as is and reported, focus state strengthened instead.
  - `home-shell.tsx` is 453 lines, over the 400-line limit.
- **L4** (2026-12-07) Admin screens could not be opened: the test stack's admin is not the `env.example` account, so they are reviewed from code only and reported as not visually verified.
- **L5** (2026-12-07) Found while verifying, both already present on `main`:
  - The `.focus-ring` class never drew a ring: `outline-none` sets `--tw-outline-style: none` in Tailwind v4 and `outline-2` reads it. Measured on the old build with a keyboard-focused button: `outline-style: none`. Fixed in `948727a`; measured after: `solid 2px rgb(78, 142, 247)`, offset 2px.
  - The team panel clipped the "Confederation" label and the age-mix percentages at 480px and on mobile. Fixed with container queries in `68feb36`.
- **L6** (2026-12-07) Verification evidence:
  - `npx vitest run`: 32 files, 180 tests passing (170 before, 10 added). `login-form.test.tsx` failed on `main` (expected a redirect to `/`, the form sends to `/home`); its expectation is corrected. The new tests were written after the implementation, so no RED was observed for them; the IME test was checked by removing its guard, which made it fail.
  - `npx eslint`: 17 errors and 26 warnings, the same count and the same files as `main`. None in the changed lines. `npx tsc --noEmit`: clean. `next build` was not run (the dev server shares `.next`).
  - Browser, own dev server on port 3300 against the test backend: empty state, thread, match picker, sign-in, widgets and panel preview at 1440x900; empty state, thread, conversations drawer and team sheet at 375x812 and 375x600. One real chat message was sent.
- **L7** (2026-12-07) Not verified:
  - Admin screens (`/identity-links`, `/sync-jobs`): the test stack rejects the `env.example` admin account. They inherit the `Button` and global changes and the corrected header name; nothing else in them was touched.
  - A real widget inside a live thread, and the side panel opened from it: the test stack's dataset is empty (the match picker returns no results) and the one real question ended in the backend's "could not resolve" fallback. Widgets and the panel were checked with sample data on `/design-preview`.
  - Light mode does not exist (single dark theme by design); none was added.
- **L8** (2026-12-07) Admin screens checked after all, on branch `feature/guest-sign-in`: `/identity-links` and `/sync-jobs` opened at 1440x900 signed in as an admin seeded into a throwaway database (own backend on port 8300, own Postgres and Redis containers). Both render correctly with the shared `Button`, the dark native file input and the corrected header name; lists were empty, so rows, dialogs and running jobs were not seen. This closes the first item of L7.
- **L9** (2026-12-07, user, verbatim) "No me gustó el rediseño. Dame otro diseño que sea más radical, y que se vea más premium, con los bordes de los divs más rectos, 'menos claude'. Incluso quizas con mejores colores de los actuales"
- **L10** (2026-12-07) Second direction, on `feature/design-matchday` (stacked on `feature/guest-sign-in`). The interaction work from the first pass stays; the visual layer is replaced. References viewed: Opta Analyst (condensed capitals, score strip, dense tables) and FotMob (true-black base; its rounded cards rejected). Contract in `.tastemaker/style-lock.md`.
- **L11** (2026-12-07) Found while building it, present on `main`: `cn` (the `cn` package) read the project's type-scale classes as colors, so `cn("text-data-lg text-ink-primary")` returned `text-ink-primary`. Stat values never got the mono face and sidebar rows never got their body size. Fixed in `frontend/src/lib/utils.ts` with a test that failed first. Also fixed: the panel's "From:" line was empty for replayed answers (it read the answer's first part, a widget); it now names the question.
- **L12** (2026-12-07) Evidence for T7: `npx vitest run` 35 files, 192 tests passing; `npx eslint` 17 errors and 26 warnings, unchanged from `main`; `npx tsc --noEmit` clean. Contrast matrix: every text pair at 4.5:1 or more, `border-strong` at 3.11 to 3.47 on every surface (it was 1.67 to 1.98). Browser, own dev server against a throwaway backend seeded with sample conversations: empty state, thread with widgets, side panel, sign-in, widget and panel preview, both admin screens at 1440x900; empty state, thread and drawer at 375x812. No real chat message was sent. Scans: one icon family, one motion engine; the motion scan's only high finding is `ease-in-out` on the looping thinking marks, kept on purpose. Not run: `next build`. Not seen: a live streamed answer in this theme (no backend with a worker was available).
- **L13** (2026-12-07, user) "Amarillo y negro juntos nunca [...] no los puedo usar juntos. Dame otra paleta de colores" (quoted with the personal reason the user gave left out of this public log)
- **L14** (2026-12-07) Palette replaced on `feature/design-matchday`; layout and type unchanged. Gold is gone: neutral black (hue 250, near-zero chroma, no warm cast), white ink, and celeste `#7ac4f3` as the single accent for the primary action, the assistant mark and series A. The age-mix ring's third band moved from `brand` to `data-neutral` so it does not repeat series A. Evidence: vitest 192 passing, eslint unchanged from `main`, tsc clean; contrast matrix rerun, every text pair at 4.5:1 or more and `border-strong` at 3.14 to 3.51; home, thread with panel and an admin screen checked in the browser at 1440x900. A search of the frontend source finds no yellow, gold or amber color.
- **L15** (2026-12-07, user, verbatim) "Me quedo con celeste". The celeste palette is the accepted one.
- **L16** (2026-12-07) `next build` run on `feature/design-matchday`: compiled, TypeScript clean, 22 static pages generated, exit 0. Its one warning (no metrics to size-adjust a fallback for Big Shoulders) is resolved by naming condensed system fallbacks. Also fixed: the dataset strip wrapped onto two lines at about 1024px wide; it now stays on one line and drops the host countries below the `xl` breakpoint.
- **L17** (2026-12-07, user, verbatim) "Elimina esto: Canada · Mexico · United States. Y hace que el titulo sea un poco más chico, asi entra todo en pantalla en la primera version"
- **L18** (2026-12-07) Done: the host countries are gone from the dataset strip, and the headline is 48px from the `md` breakpoint and 64px from `xl` (it was 72px and 96px), so each sentence holds one line. The empty state's vertical padding went from 32px to 24px. Measured in the browser with no scroll in the main area at 1024x768, 1280x720, 1366x657 and 1440x900; mobile unchanged. vitest 192 passing, eslint unchanged from `main`, tsc clean.
- **L19** (2026-12-07) Delivered as one pull request at the user's request: #52, `feature/design-matchday` into `main`, 18 commits. It carries all three pieces: the interaction work (`a2975ab` to `8d3cce9`), guest sign-in (`b91ecee`, `71f8703`) and the Matchday theme (`820a0c8` onward). Push and PR were the user's call; merge and deploy remain theirs.

