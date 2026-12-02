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
| T1 | S7 | inline | done (RED TypeError reproduced; GREEN 7 tests + real connect) | c34e764 |
| T2 | S1, S3, S4 | inline | done (RED 201≠503 / missing module; GREEN 7 tests) | 3a3abb4 |
| T3 | S5 | inline | done (RED missing module; GREEN 12 SSE tests) | 8997d93 |
| T4 | S6 | inline | done (RED at base: modules absent; GREEN 9 tests) | d08deaf |
| T5 | S1, S2, S8 | inline | done (RED KeyError project; GREEN manifest test; local vercel build) | a8c71a7 |
| T6 | all | inline + independent verifier (Risk item 5: dependencies, deploy config) | B1 fixed, recheck pending | b2e014b, b867418 |

Route evidence: each unit is about 100 changed lines or less except docs, so no Writer trigger fires; work stays inline.

## Log

- **L1** (2026-12-02, user, verbatim): "Podes hacer toda la migración para que el sistema se pueda usar en Vercel con bajo costo ?"
- **L2** Earlier in the same session, user, verbatim: "Tiene que ser todo en vercel." / "Esto es un proyecto para mi portfolio unicamente. No quiero gastarle un peso, como podria hacer ?"
- **L3** Constraint from a previous session, user, verbatim: "No corras toda la suite de tests porque me fundis la api key". `pytest` default addopts already exclude `llm_eval`; never run `-m llm_eval`.
- **L4** Evidence: Arq polls every 0.5s (~5.2M Redis commands/month idle) vs Upstash free 500K. Daemons on Hobby cannot run 24/7. Local DB is 861 MB (`real_game_lineup` 615 MB) vs Neon free 1 GB. Python Queues SDK: `vercel-queue` 0.11.2, `from vercel.queue import send, subscribe, Message`; push subscribers are registered in `pyproject.toml` `[[tool.vercel.subscribers]] entrypoint = "<module>"` and compiled into a private function. FastAPI entrypoint `src/main.py` (`app`) is auto-detected with Root Directory `backend/`.
- **L5** T1-T5 committed. Tests run in an isolated venv (scratchpad) with `REDIS_URL=redis://…/15`, because the user's docker Arq worker consumes db 0 and would execute enqueued test jobs.
- **L6** Pre-existing failures, reproduced at the base commit before T2 in both the anaconda env and the test venv: 15 admin-router tests error in their seed SQL (`split_part(:email, …)` → asyncpg `AmbiguousParameterError`); frontend `login-form.test.tsx` "submits valid credentials…" fails; `tsc` reports `LayoutProps` until Next typegen runs.
- **L7** Discovery: Vercel's Python builder (`@vercel/python` `loadPythonManifest`) uses `pyproject.toml` whenever it exists and ignores `requirements.txt`; without `[project]` the backend would have deployed with no dependencies. Fixed in T5 with `[project].dependencies` + a drift test. Local `vercel build` then resolved Python 3.12 and installed from pyproject, and stopped at subscriber discovery only because it fetched Linux wheels on macOS; discovery run separately registers both subscribers (`max_attempts: 1`).
- **L8** T6 so far: `next build` passes; frontend suite 130/131 (the failure is the pre-existing login test).
- **L9** INCIDENT (2026-12-02): running the full backend suite against the user's local dev DB triggered the pre-existing `tests/integration/infra/test_transfermarkt_detail_upsert_constraints.py::test_migration_roundtrip`, which runs `alembic downgrade 14ba028c3574` (reverting 16 later migrations: chat tables, `user.name`, the `national_team` merge, Transfermarkt detail data) and then `upgrade head`. The upgrade fails on a second pre-existing bug: `ALTER TYPE ingestion_job_type ADD VALUE 'IDENTITY_LINK_REMATCH'` raises DuplicateObjectError because the downgrade cannot remove enum labels. DB left at revision 14ba028c3574, 120 MB (was 861 MB). Exact counts (an earlier report used `pg_stat_user_tables.n_live_tup`, a stale estimate, and overstated the loss): lost `real_game_lineup`, `real_match_event`, `real_club_game`, `player_identity_link`, chat history, ingestion jobs, the `user.name` value; kept `real_player` 50,149, `real_player_valuation` 656K, `real_player_season_stat` 192K, `real_transfer` 175K, `real_club` 796, synthetic tables, 1 user.
- **L10** (user, verbatim): "Sí, restaurá"
- **L11** Recovery: reproduced the failed re-upgrade on a throwaway `postgres:16-alpine` container (port 55499), fixed `2026-09-25_add_identity_link_rematch_job_type.py` with `ADD VALUE IF NOT EXISTS` (b2e014b; roundtrip passes twice there), upgraded the dev DB to head (backend `/health` 200; `user.name` backfilled from the email as `admin`). The first Transfermarkt sync (job 1) failed: the national_team merge migration had re-paired teams and Transfermarkt ids (Qatar 13951, Scotland 14162). Cleared `national_team` Transfermarkt columns (every `real_player.current_national_team_id` was already NULL, FK is NO ACTION) and requeued the full sync as job 2 on the docker worker.
- **L12** T6 independent verifier (throwaway DB, Redis db 15): S1-S5, S7, S8 and the migration fix PASS; full suite 557 passed, 4 failed, 36 errors, all identical at baseline `e2ccf74` (36 seed-SQL `split_part` errors across 6 files, 4 pre-existing failures in `test_player_analytics_repository` / `test_tool_call_executor`). S6 PARTIAL with blocker B1: a tab hidden before receiving any event reopened without a cursor and skipped events sent meanwhile; the 270s rollover of an idle stream had the same gap.
- **L13** B1 fixed in b867418: every SSE stream opens with `event: cursor` carrying its starting id (non-concrete cursors refused); the pausable EventSource and native reconnects resume from it. RED/GREEN: 5 backend + 1 frontend failing tests, then 15/15 backend SSE tests and 131/132 vitest (the pre-existing login test). Deploy guide now tells compose users to rebuild images for the new `vercel-queue` dependency (verifier advisory). Recheck of B1 requested from the verifier.
- **L14** Restore: sync job 2 was cancelled when the worker container received SIGTERM at 21:30:21 from outside this session (restarts=0, OOM false); a full re-sync runs as job 3. Advisories left open: ingestion endpoints answer 503 before auth (401/403) under `TASK_QUEUE_BACKEND=vercel`; `sslmode=require` maps to `ssl=require` (encrypts, no certificate verification).
