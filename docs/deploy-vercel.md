# Deploying to Vercel (free tier)

Everything runs on free plans, with nothing left running while the app is idle:

| Piece | Runs on | Free allowance |
|---|---|---|
| Next.js frontend | Vercel Hobby project, root `frontend/` | Hobby plan |
| FastAPI backend | Vercel Hobby project, root `backend/` (`src/main.py` is auto-detected) | Hobby plan, 300s per request |
| Chat reply + categorization jobs | Vercel Queues push subscribers (`backend/src/infra/task_queue/vercel_subscribers.py`) | 1M queue operations/month |
| Postgres | Neon | 1 GB storage, 100 CU-hours/month |
| Redis (chat cache, SSE event streams) | Upstash | 500K commands/month |
| LLM | OpenRouter `openrouter/free` | 50 requests/day (1,000/day after a one-time $10 credit purchase) |

Local development and `docker compose` keep the Arq worker (`TASK_QUEUE_BACKEND=arq`, the
default). The backend now imports the `vercel-queue`
package in every mode, so after pulling this change rebuild the images
(`docker compose build backend worker`) or reinstall a local venv
(`pip install -r backend/requirements.txt`). Without that, the backend fails at import.

## Why the deploy looks like this

- **No Arq worker.** It polls Redis every 0.5s (~5M commands a month on an idle app, ten
  times Upstash's free quota) and would need an always-on instance. With
  `TASK_QUEUE_BACKEND=vercel`, chat jobs are published to Vercel Queues, and Vercel calls a
  private function only when a message arrives.
- **Ingestion jobs run from your machine.** The Transfermarkt sync takes up to an hour and
  CSV uploads go up to 50 MB; a Vercel Function stops at 300s and accepts 4.5 MB request
  bodies. On Vercel, the ingestion and rematch endpoints answer `503` before they create a
  job. See [Ingestion jobs](#ingestion-jobs).
- **Cheap idle connections.** Each SSE `XREAD` blocks 15s (one Redis command per 15s per
  open stream), each response ends after 270s so `EventSource` resumes with `Last-Event-ID`
  instead of the function timing out, and the browser closes both streams while the tab is
  hidden. Every stream opens with a `cursor` event carrying its starting id, so a reopened or
  reconnected stream resumes from there instead of skipping what happened in between.

## 1. Create the free services

1. **Neon**: create a project and copy its connection string. Use the **direct** one
   (host without `-pooler`). With asyncpg, the PgBouncer pooler in transaction mode breaks
   prepared statements. Paste it as Neon gives it (`postgresql://…?sslmode=require&channel_binding=require`):
   `PostgresConfig` rewrites it for asyncpg.
2. **Upstash**: create a Redis database and copy its TLS URL
   (`rediss://default:<password>@<host>:6379`).

## 2. Load the database

The local database is ~860 MB, and 615 MB of that is `real_game_lineup`, which only the
Transfermarkt sync writes and no endpoint or tool reads. Copying everything except that
table's rows (schema, users and `alembic_version` included) leaves plenty of room in Neon's
1 GB:

```bash
docker exec world-cup-ai-scout-postgres pg_dump -U world_cup_ai_scout -d world_cup_ai_scout -Fc --no-owner --no-privileges --exclude-table-data=real_game_lineup > scout.dump
```

```bash
docker exec -i world-cup-ai-scout-postgres pg_restore --no-owner --no-privileges -d "$NEON_DATABASE_URL" < scout.dump
```

Later schema changes: run migrations from your machine against Neon.

```bash
cd backend && DATABASE_URL="$NEON_DATABASE_URL" alembic upgrade head
```

Starting from an empty database instead: run the migration above, then create the first
admin from your machine (there is no signup endpoint). Choose your own email and password:

```bash
cd backend && DATABASE_URL="$NEON_DATABASE_URL" ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='choose-a-strong-one' python - <<'PY'
import asyncio, os
from datetime import UTC, datetime
from src.domain.auth.services import password_service
from src.infra.postgres.config import engine
from src.infra.postgres.schemas.auth_schema import UserSchema

async def main():
    async with engine.begin() as conn:
        await conn.execute(UserSchema.__table__.insert(), [{
            "email": os.environ["ADMIN_EMAIL"],
            "name": "Admin",
            "password_hash": password_service.hash_password(os.environ["ADMIN_PASSWORD"]),
            "is_admin": True,
            "created_at": datetime.now(UTC),
        }])
    await engine.dispose()

asyncio.run(main())
PY
```

## 3. Backend project

Vercel Dashboard > **Add New > Project**, import the repository, set **Root Directory** to
`backend`. Before the first deploy, add these environment variables for **Production and
Preview**. The build imports the queue subscribers module, which reads them, so a
missing one fails the build.

| Variable | Value |
|---|---|
| `ENVIRONMENT` | `production` (hides `/docs`) |
| `DATABASE_URL` | Neon direct connection string |
| `REDIS_URL` | Upstash `rediss://` URL |
| `TASK_QUEUE_BACKEND` | `vercel` |
| `JWT_SECRET` | 32+ random bytes, e.g. the output of `openssl rand -hex 32` |
| `JWT_ALG` | `HS256` |
| `JWT_EXP_MINUTES` | `60` |
| `OPENROUTER_API_KEY` | your key |
| `OPENROUTER_MODELS` | `["openrouter/free"]`. The code default is a paid model |
| `OPENROUTER_APP_URL` | the frontend's public URL |
| `GUEST_DAILY_MESSAGE_LIMIT` | optional, default `15`: messages per guest per UTC day |
| `GUEST_GLOBAL_DAILY_MESSAGE_LIMIT` | optional, default `200`: messages across all guests per UTC day, the cap on LLM spend |
| `GUEST_GLOBAL_DAILY_SESSION_LIMIT` | optional, default `300`: new guest sessions per UTC day, the cap on bots |
| `GUEST_SESSION_DAYS` | optional, default `7`: how long a guest keeps their conversations |

Deploy. Vercel installs from `backend/pyproject.toml` (`[project].dependencies`, kept equal
to `requirements.txt` by `tests/unit/test_dependency_manifests.py`) and compiles every
`@subscribe` handler listed under `[[tool.vercel.subscribers]]` into its own queue-triggered
function. Check `https://<backend>.vercel.app/health`.

## 4. Frontend project

Import the same repository again, **Root Directory** `frontend`, and set:

| Variable | Value |
|---|---|
| `BACKEND_API_URL` | `https://<backend>.vercel.app/api/v1` |

The browser only talks to the frontend: its Route Handlers call the backend server-side with
the session token from the httpOnly cookie, so the backend needs no CORS setup. Then go back
to the backend project and set `OPENROUTER_APP_URL` to the frontend URL.

CLI alternative for either project: `cd backend` (or `frontend`), then `vercel link`,
`vercel env add <NAME>` for each variable, and `vercel deploy --prod`. Each app's
`.vercelignore` keeps a local `.env` from being uploaded.

## 5. Smoke test

Log in, send a chat message, and check that the reply streams in and the conversation gets a
title. In the backend project, **Logs** should show the queue-triggered functions for the
`chat-reply` and `categorize-conversation` topics running once per message.

## Ingestion jobs

Run the backend and the Arq worker locally against Neon. Compose hardcodes the local
database URL, so start them outside compose, keeping Redis from compose:

```bash
cd backend && DATABASE_URL="$NEON_DATABASE_URL" REDIS_URL=redis://localhost:56379/0 uvicorn src.main:app --port 8001
```

```bash
cd backend && DATABASE_URL="$NEON_DATABASE_URL" REDIS_URL=redis://localhost:56379/0 arq src.infra.task_queue.worker.WorkerSettings
```

Then call the admin ingestion endpoints on `http://localhost:8001`. Stop the compose
`worker` container first, or it will compete for the same Redis queue against the local
database.

## Staying at $0

- **LLM quota is the tightest limit**: 50 free requests a day, and a chat turn that calls
  tools uses several. The app requires login, so only accounts you create can spend it.
- **Open streams hold function memory.** A visible chat tab keeps up to two SSE streams open
  (account events, plus the open conversation), and each stream holds two invocations (the
  Next.js proxy and the FastAPI stream) for up to 270s at a time. Concurrent invocations share
  2 GB instances, and Hobby's 360 GB-hours of provisioned memory cover roughly 180
  instance-hours a month. Hidden tabs hold nothing.
- **Neon suspends after 5 minutes idle**, so the first request after a pause is slower.
- **Preview deployments** get their own queue subscribers, but they share the same database
  and Redis unless you give Preview different values.

## Not verified yet

- The full Vercel build was only run locally on macOS: it resolved Python 3.12 and
  installed from `pyproject.toml`, then stopped at subscriber discovery because it fetched
  Linux wheels. The discovery itself was checked separately and registers both subscribers.
  The first real deploy confirms the Linux build.
- `openrouter/free` was not run against the LLM evals (`pytest -m llm_eval`); tool-calling
  quality on free models may be lower than on the default model.
