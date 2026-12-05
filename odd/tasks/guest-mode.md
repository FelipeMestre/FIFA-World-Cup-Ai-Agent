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
| T1 | S1, S4, S5 | inline | pending | |
| T2 | S2 | inline | pending | |
| T3 | S1, S3 | inline | pending | |
| T4 | all | inline | pending | |

## Log

- **L1** (2026-12-05, user, verbatim): "TEnes razón. Sacale el login" / "La A"
- **L2** Tests run against a throwaway `postgres:16-alpine` container and Redis db 15, never the dev DB (see the 2026-12-02 incident in `odd/tasks/vercel-low-cost-deploy.md`).
