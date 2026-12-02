# Feature: Vercel low-cost deploy

Objective: run the whole app (Next.js, FastAPI, background chat work) on Vercel Hobby at zero cost, with no always-on worker.
Branch: `feature/vercel-low-cost-deploy`. Delivery strategy: `single-pr`. Test runners: `cd backend && pytest` (default addopts exclude `llm_eval`); `cd frontend && npx vitest run`.

## Specs

- **S1** "Tiene que ser todo en vercel." Frontend, backend and background chat work run on Vercel. No Render, no always-on Daemon.
- **S2** "No quiero gastarle un peso" / "con bajo costo". Every service fits a free tier: Vercel Hobby, Vercel Queues (1M ops/month on Hobby), Neon free (1 GB), Upstash free (500K commands/month), OpenRouter `:free` models.
- **S3** Chat background jobs (`generate_chat_reply_task`, `categorize_conversation_task`) run through Vercel Queues push subscribers in production, selected by a `TASK_QUEUE_BACKEND` setting (`arq` default, `vercel` in production). Local dev and docker-compose keep Arq unchanged. The subscribers reuse the existing task functions.
- **S4** Assumption (from the agreed plan): ingestion admin jobs (synthetic upload, bulk upload, Transfermarkt sync, identity rematch) do not fit a 300s function or the 4.5 MB request body, so with `TASK_QUEUE_BACKEND=vercel` their endpoints fail fast with a clear error instead of enqueueing. They run from a local backend + Arq worker pointed at the production database.
- **S5** SSE idle cost: each `XREAD` blocks ~15s and sends a keep-alive on every empty read (15x fewer Redis commands), and each SSE response ends on its own before Vercel's 300s limit so `EventSource` reconnects with `Last-Event-ID` instead of the function timing out.
- **S6** The frontend closes its SSE connections while the tab is hidden and reopens them when it becomes visible, resuming from the last received event id, so a forgotten tab costs no function memory or Redis commands.
- **S7** A Neon connection string (`postgresql://…?sslmode=require&channel_binding=require`) works with the asyncpg engine and Alembic.
- **S8** Vercel configuration for both projects (frontend root `frontend/`, backend root `backend/`) and a deploy guide: services to create, env vars, running migrations, copying data, choosing a free model, running ingestion locally.

## Tasks

| ID | Specs | Route | Status | Commit |
|----|-------|-------|--------|--------|
| T1 | S7 | inline | pending | |
| T2 | S1, S3, S4 | inline | pending | |
| T3 | S5 | inline | pending | |
| T4 | S6 | inline | pending | |
| T5 | S1, S2, S8 | inline | pending | |
| T6 | all | inline + independent verifier (Risk item 5: dependencies, deploy config) | pending | |

Route evidence: each unit is about 100 changed lines or less except docs, so no Writer trigger fires; work stays inline.

## Log

- **L1** (2026-12-02, user, verbatim): "Podes hacer toda la migración para que el sistema se pueda usar en Vercel con bajo costo ?"
- **L2** Earlier in the same session, user, verbatim: "Tiene que ser todo en vercel." / "Esto es un proyecto para mi portfolio unicamente. No quiero gastarle un peso, como podria hacer ?"
- **L3** Constraint from a previous session, user, verbatim: "No corras toda la suite de tests porque me fundis la api key". `pytest` default addopts already exclude `llm_eval`; never run `-m llm_eval`.
- **L4** Evidence: Arq polls every 0.5s (~5.2M Redis commands/month idle) vs Upstash free 500K. Daemons on Hobby cannot run 24/7. Local DB is 861 MB (`real_game_lineup` 615 MB) vs Neon free 1 GB. Python Queues SDK: `vercel-queue` 0.11.2, `from vercel.queue import send, subscribe, Message`; push subscribers are registered in `pyproject.toml` `[[tool.vercel.subscribers]] entrypoint = "<module>"` and compiled into a private function. FastAPI entrypoint `src/main.py` (`app`) is auto-detected with Root Directory `backend/`.
- **L5** Next step: T1.
