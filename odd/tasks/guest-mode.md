# Feature: Guest mode with daily quotas

Objective: visitors (recruiters) use the app without logging in, while LLM spend stays capped.
Branch: `feature/guest-mode`. Delivery: `single-pr`. Runners: `cd backend && pytest` (throwaway DB only, never the dev DB), `cd frontend && npx vitest run`.

## Specs

- **S1** User request, verbatim: "TEnes razón. Sacale el login" — option A, verbatim: "La A": "Entrar sin login, como invitado ... Cada visitante entra directo y se le crea una sesión de invitado temporal, con sus propias conversaciones."
- **S2** "Tiene un límite de mensajes por día, más un tope global, para que nadie te vacíe la key de OpenRouter." Guests get a per-user daily message limit and count against a global daily limit; past either, sending answers 429 with a clear message and persists nothing. Non-guest users have no limit.
- **S3** "El login sigue existiendo solo para vos (admin), escondido de la pantalla principal." `/login` keeps working; the first screen never shows it.
- **S4** Assumption: a global daily cap on new guest sessions bounds bots and crawlers; past it, visitors land on `/login`.
- **S5** Assumption: guest sessions last 7 days so a returning visitor keeps their conversations.

## Tasks

| ID | Specs | Route | Status | Commit |
|----|-------|-------|--------|--------|
| T1 | S1, S4, S5 | inline | done (RED import error; GREEN 6 tests) | 71e8b9e |
| T2 | S2 | inline | done (same tests: per-guest, global, non-guest) | 71e8b9e |
| T3 | S1, S3 | inline | done (RED missing module; GREEN 6 vitest cases) | 79eb580 |
| T4 | all | inline | done (browser: guest lands on /home, 429 shown in chat; guest token gets 403 on admin) | 79eb580 |

## Log

- **L1** (2026-12-05, user, verbatim): "TEnes razón. Sacale el login" / "La A"
- **L2** Tests run against a throwaway `postgres:16-alpine` container and Redis db 15, never the dev DB (see the 2026-12-02 incident in `odd/tasks/vercel-low-cost-deploy.md`).
- **L3** Verified in a docker stack of the branch (ports 3200/8200): a visitor without a cookie lands on `/home` as "Guest"; with `GUEST_DAILY_MESSAGE_LIMIT=0` the chat shows "You reached the guest daily limit…"; a guest token gets 403 on admin endpoints. Found and fixed: the redirect used the container's own host (`localhost:3000`), now a relative `Location`.
