# World Cup AI Scout

World Cup AI Scout is a chat application that answers questions about the FIFA World Cup 2026 using tournament data. A user asks about a team, a match or a player, or asks for a comparison. An LLM decides which analytics tools to call. The tools query Postgres, and the answer streams back to the browser as text plus structured widgets (team, match, player and comparison cards). The data of players is enriched with a Transfermarkt dataset that allows more detailed information of each player statistics, transfers, values, position and more.

The system is built to run on **Vercel**, on free or near-free plans, with nothing running while nobody uses it. Production has six pieces: a **Next.js** frontend and a **FastAPI** backend (two Vercel projects), **Vercel Queues** subscriber functions that generate chat replies in the background, **Neon** Postgres, **Upstash** Redis, and **OpenRouter** for the LLM. Locally, `docker compose` runs the same code with a long-running **Arq worker** in place of Vercel Queues, plus local Postgres and Redis. The Arq worker also runs the data ingestion jobs, which are too long for a serverless function. A **Transfermarkt CSV source** provides real-world enrichment data.

Live: https://football-data-agent.vercel.app. Deploy guide: [`docs/deploy-vercel.md`](docs/deploy-vercel.md).

- [Architecture at a glance](#architecture-at-a-glance)
- [Components](#components)
- [How components communicate](#how-components-communicate)
- [Why this architecture](#why-this-architecture)
- [Key flows](#key-flows)
- [Deploying to Vercel](#deploying-to-vercel)
- [Running locally](#running-locally)
- [Repository layout](#repository-layout)



## Architecture at a glance

Production on Vercel:

```mermaid
flowchart LR
    Browser["Browser"]
    Next["Next.js 16 frontend<br/>Vercel project: football-data-agent"]
    API["FastAPI backend<br/>Vercel project: football-data-agent-api"]
    Queue["Vercel Queues<br/>topics: chat-reply, categorize-conversation"]
    Sub["Queue subscriber functions<br/>run the chat tasks"]
    PG[("Neon Postgres")]
    RD[("Upstash Redis")]
    OR["OpenRouter<br/>LLM gateway"]

    Browser -->|"HTTPS: pages, JSON, SSE"| Next
    Next -->|"HTTP + JSON, SSE<br/>Bearer JWT"| API
    API -->|"publish job"| Queue
    Queue -->|"push: invokes per message"| Sub
    API -->|"asyncpg: SQL"| PG
    API -->|"Redis protocol: Streams, cache, flags"| RD
    Sub -->|"Redis protocol: Stream writes"| RD
    Sub -->|"asyncpg: SQL"| PG
    Sub -->|"HTTPS: OpenAI-compatible, streamed"| OR
```

**Local mode.** `docker compose` swaps Vercel Queues for an **Arq worker**; the rest is the same code. `TASK_QUEUE_BACKEND` (`arq` locally, `vercel` in production) picks the mode.

**Replies run apart from the request.** The backend saves the message, queues a job and returns at once; a separate function writes the reply. Closing the tab never interrupts it.

**Nothing runs while idle.** Vercel invokes a subscriber function only when a message arrives on the queue. No polling, no always-on process.

**Postgres is the truth, Redis is the fast copy.** Conversations live in Postgres; Redis holds the prompt cache, in-progress flags and event streams. No chat state lives in the backend process.

**No message is ever lost.** A reply is either being written to a Redis Stream or already saved in Postgres. A reloaded page loads Postgres and reattaches to the Stream from a cursor, so every device resumes exactly where it stopped.

**Scales both ways.** Every layer is stateless: Vercel runs as many instances as the traffic needs, and none when there is none.

**Ingestion is the exception.** Hour-long data syncs don't fit a 300 s function, so they run on the local Arq worker against the production database.



## Components


| Component | Problem it solves | Advantage | Key tech | Where |
| --- | --- | --- | --- | --- |
| Frontend | Renders the chat, widgets, sidebar and admin screens. Keeps the session token out of browser JavaScript and hides the backend URL from the browser. | One Vercel project with CDN delivery and functions for the Route Handlers. No server to run. | Next.js 16 (App Router, `cacheComponents`), React, Tailwind, shadcn/ui | `frontend/` |
| Route Handlers (BFF proxy) | Server-side gateway between browser and backend. Reads the JWT from an httpOnly cookie and forwards it as a Bearer token. | The browser never holds the token, so stealing it from JavaScript is impossible. | `proxyBackendJson`, `proxyBackendMultipart`, streaming SSE pass-through | `frontend/src/app/api/`, `frontend/src/lib/api/` |
| Auth gate | Gives a visitor without a session a guest session and sends them straight back (presence check only; the backend verifies the JWT). | No login wall: anyone opening the link uses the app at once, while `/login` stays available for registered users. | Next.js `proxy.ts` | `frontend/src/proxy.ts` |
| Backend API | Validates requests, enforces auth and ownership, returns DTOs. Contains no long-running work. | Runs as one Vercel Function (Fluid compute): scales with traffic, costs nothing idle, and waiting on I/O is not billed as CPU. | FastAPI, Pydantic v2, PyJWT | `backend/src/api/v1/` |
| Domain layer | Business rules and use cases: chat turn orchestration, the tool-calling loop, ingestion and identity matching. Independent of HTTP and of concrete infrastructure. | The move to Vercel did not touch it: only the infrastructure adapters changed. | Plain Python models, services, exceptions | `backend/src/domain/` |
| Infrastructure layer | One facade per external dependency, behind interfaces (`Protocol`). Concrete repositories are private and exposed only through DI providers. | Swapping Arq for Vercel Queues, or local Postgres for Neon, is a configuration change. | SQLAlchemy 2 async, redis-py, httpx, Arq, `vercel-queue` | `backend/src/infra/` |
| Queue subscribers (production) | Generate chat replies and conversation titles outside the request, so a closed tab never interrupts a reply. | Vercel invokes them only when a message arrives: no polling, no always-on process, free up to 1M queue operations a month. | Vercel Queues (`vercel-queue`, push mode) | `backend/src/infra/task_queue/vercel_subscribers.py` |
| Arq worker (local and ingestion) | Runs the same chat tasks in local development, and the ingestion jobs (CSV uploads, Transfermarkt sync, identity re-match) everywhere. | No time limit, so hour-long syncs fit. Runs on your machine against the production database. | Arq 0.28 | `backend/src/infra/task_queue/` |
| Postgres | Durable source of truth: tournament data, real-world enrichment data, chat history, job records. | Neon in production: managed, scales to zero when idle, 1 GB on the free plan. | Postgres 16, asyncpg, Alembic | `backend/src/infra/postgres/`, `backend/migrations/` |
| Redis | Per-turn coordination flags, event streams for realtime updates, a prompt-history cache, and the Arq queue locally. | Upstash in production: managed and billed per command, which suits this design because nothing polls it. | Redis 7 / Upstash | `backend/src/infra/redis/`, `backend/src/infra/task_queue/` |
| LLM gateway | Provider-independent LLM access with tool calling, streamed reasoning, prompt caching and model fallback. | One integration for many models, with a fallback list (`OPENROUTER_MODELS`). | OpenRouter (OpenAI-compatible API) | `backend/src/infra/openrouter/` |
| Transfermarkt source | Club-level player, valuation, transfer and season data that the tournament dataset lacks. | Richer player answers than the tournament dataset alone. | httpx, gzip CSV | `backend/src/infra/transfermarkt/` |




### Data held in Postgres


| Group                    | Tables (examples)                                                                                                                                         | Purpose                                                                                                                                                          |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| World Cup tournament     | `national_team`, `player`, `player_stat`, `match`, `match_event`, `match_team_stat`, `match_lineup`, `venue`, `referee`, `tournament_stage`               | The World Cup 2026 dataset the analytics tools query.                                                                                                            |
| Transfermarkt enrichment | `real_player`, `real_player_valuation`, `real_transfer`, `real_player_season_stat`, `real_club`, `real_club_game`, `real_game_lineup`, `real_match_event` | Transfermarkt data for club-level context.                                                                                                                       |
| Identity links           | `player_identity_link`                                                                                                                                    | Joins a tournament-dataset player to a Transfermarkt player. Carries match method, confidence and a review status (`pending`, `approved`, and a rejected state). |
| Chat                     | `conversation`, `chat_message`, `chat_message_widget`, `chat_turn_failure`                                                                                | Durable, append-only chat history and widget payloads.                                                                                                           |
| Operations               | `user`, `ingestion_job`                                                                                                                                   | Accounts and asynchronous job status (`queued`, `running`, `succeeded`, `failed`).                                                                               |


Schemas: `backend/src/infra/postgres/schemas/`.

### Analytics tools exposed to the LLM

Registered in `backend/src/domain/chat/tools/registry.py`: `get_team_analysis`, `get_team_comparison`, `get_player_analysis`, `get_player_comparison`, `get_match_analysis`, `query_player_stats`. Each validates its arguments with a Pydantic model and queries Postgres through a repository interface.

## How components communicate

One row per real edge in the system.


| From → To                          | Protocol                                                                                             | Why this protocol                                                                                                                                                             |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Browser → Next.js (pages, actions) | HTTPS, HTML and JSON `fetch`                                                                         | Standard web delivery. Auth is an httpOnly cookie (`fai_session`), so the browser never holds the token.                                                                      |
| Browser → Next.js (live updates)   | Server-Sent Events via `EventSource` (`GET /api/conversations/{id}/events`, `GET /api/users/events`) | Server-to-client push only, over plain HTTP. `EventSource` sends the cookie automatically and reconnects with `Last-Event-ID`. See [SSE over WebSocket](#sse-over-websocket). |
| Next.js → FastAPI (JSON)           | HTTP + JSON, `Authorization: Bearer <JWT>`                                                           | Stateless, cacheable-by-design REST. The backend authorizes each request independently of the frontend.                                                                       |
| Next.js → FastAPI (CSV upload)     | `multipart/form-data`                                                                                | Native format for file uploads. The proxy forwards the `FormData` unchanged, so the backend's structured per-file rejection body survives.                                    |
| Next.js → FastAPI (live events)    | SSE (`text/event-stream`), response body piped through                                               | The proxy returns the backend's `ReadableStream` as-is. Buffering it would hold back an intentionally endless stream.                                                         |
| FastAPI → Postgres                 | PostgreSQL wire protocol via asyncpg (SQLAlchemy 2 async)                                            | Non-blocking I/O on the event loop. Relational data with joins and aggregation done in SQL.                                                                                   |
| FastAPI → Vercel Queues (production) | Vercel Queues API, `send(topic, payload)` | Hands a chat job to a subscriber function without blocking the request. Vercel delivers it by invoking the function, so nothing polls. |
| FastAPI → Redis (enqueue, local) | Redis protocol, Arq `enqueue_job` | Hands work to the local worker without blocking the request. |
| FastAPI → Redis (coordination)     | Redis protocol: `SET NX EX` flag, `XADD`, `XREAD BLOCK`, `MGET`                                      | Atomic one-turn-per-conversation guard. Streams give an ordered, replayable log for SSE readers.                                                                              |
| Subscriber / worker → Redis | Redis protocol: `XADD`, `SET`/`EXPIRE`/`DEL` (plus Arq job pull locally) | The same streams the API reads. No direct API-to-subscriber connection is needed. |
| Subscriber / worker → Postgres | PostgreSQL wire protocol via asyncpg | Persists replies, widgets, job status and ingested rows in its own session. |
| Subscriber / worker → OpenRouter | HTTPS, OpenAI-compatible `POST /chat/completions` with `stream: true` (SSE response) | One request shape for many providers. Streaming carries reasoning and content deltas and tool-call fragments. |
| Worker → Transfermarkt source (local)      | HTTPS `GET {base}/{table}.csv.gz`                                                                    | Bulk static files. Decompression and CSV parsing run in a threadpool so the loop stays free.                                                                                  |


Notes:

- The API does not call the subscribers (or the worker) directly, and they do not call the API. The queue, Redis and Postgres are the only shared state.
- There is no pub/sub. All realtime fan-out uses Redis Streams, which keep entries so a reader can catch up.
- The API also uses `XREAD`/`XREVRANGE` to serve SSE, so it both writes to and reads from the same streams the subscribers write to.



## Why this architecture

The repository records some of its own reasoning in `[creation_blog.md](creation_blog.md)` and in commit messages. Where a rationale is recorded, it is quoted or paraphrased below. Where it is not, the tradeoff is stated neutrally.

### Next.js as a BFF proxy in front of FastAPI

- **Decision:** the browser calls only Next.js Route Handlers (`frontend/src/app/api/`**). They call FastAPI server-side.
- **Problem:** the JWT must not be readable by browser JavaScript, and the backend URL should not be exposed. The session token lives in an httpOnly cookie (`frontend/src/lib/auth/session.ts`).
- **Tradeoff:** every backend endpoint the UI needs has a matching Route Handler. Streaming responses need a dedicated pass-through handler. The frontend auth gate only checks that the cookie exists; the backend verifies the JWT on every request.



### Hexagonal backend (layer-first)

- **Decision:** `api/` handles HTTP and DTOs, `domain/` holds models and use-case services, `infra/` wraps each external dependency behind interfaces. Conventions are in `[AGENTS.md](AGENTS.md)`.
- **Problem:** Postgres, Redis, OpenRouter and Transfermarkt should be replaceable without touching business logic or routers. Simple reads can go from a router straight to a repository interface. Multi-step use cases live in domain services.
- **Tradeoff:** more files and indirection than a flat FastAPI app. Each repository needs an interface, a private implementation and a DI provider.



### Background jobs: Vercel Queues in production, Arq locally

- **Decision:** chat replies and conversation categorization run as background jobs. In production (`TASK_QUEUE_BACKEND=vercel`) they are published to Vercel Queues and run by `@subscribe` handlers in `backend/src/infra/task_queue/vercel_subscribers.py`; locally they run on the Arq worker (`worker.py`). Both call the same task functions. Ingestion jobs run only on Arq.
- **Problem:** `chat_tasks.py` documents the original failure. When the reply was generated inside a streaming response, a client disconnect cancelled the generator before it could persist. Running it as a job means the reply finishes and persists regardless of who is watching.
- **Why not Arq on Vercel:** an Arq worker polls Redis every 0.5 s. That is about 5 million Redis commands a month on an idle app, ten times Upstash's free quota, and it needs an always-on process that serverless plans do not offer for free. With Vercel Queues, Vercel invokes the subscriber function only when a message arrives.
- **Why ingestion stays on Arq:** a Transfermarkt sync can take an hour (one of its files is about 126 MB decompressed) and CSV uploads go up to 50 MB, while a Vercel Function stops at 300 s and accepts 4.5 MB request bodies. On Vercel the ingestion endpoints answer `503` before creating a job; they are run from a local backend and worker pointed at the production database.
- **Tradeoff:** results arrive asynchronously, through Redis Streams. Subscribers have one delivery attempt (like Arq, a failed chat reply is not retried, because a retry would answer the same message twice) and a 300 s limit, which matches the chat reply timeout.



### SSE over WebSocket

- **Decision:** send with `POST /conversations/{id}/messages`, receive with SSE. The chat previously used a per-conversation WebSocket.
- **Problem (recorded in the repository):** the WebSocket needed a ticket-minting auth flow because it could not carry the httpOnly session cookie, and it only reached clients watching that one conversation. SSE was chosen because it "rides ordinary HTTP through any proxy/LB without WS-specific config", removes the ticket system, and provides native reconnect through `Last-Event-ID`, which matches the Redis Stream cursor model.
- **How it works:** two SSE endpoints read Redis Streams.
  - `GET /conversations/{id}/events` reads the per-conversation turn stream (`chat:turn-stream:{id}`). An in-progress turn replays from the cursor stored when the turn was reserved, so a reloaded page can reattach mid-reply. An idle conversation starts at the stream tail, because history already comes from Postgres.
  - `GET /users/events` reads a per-user stream (`user:events:{user_id}`) for account-wide events (`conversation_created`, `conversation_updated`, `conversation_touched`), so every open device updates its sidebar. `conversation_touched` carries the real `updated_at` and is published when a message is sent and again when the turn ends, so a conversation moves to the top of "Today" in every open tab.
- **Built for serverless:** both endpoints share one loop (`backend/src/api/v1/chat/services/sse_stream.py`). Each `XREAD` blocks up to 15 s, so an idle connection costs one Redis command per 15 s. Each response ends after 270 s, before Vercel's 300 s limit, and `EventSource` reconnects with `Last-Event-ID`. Every stream opens with a `cursor` event carrying its starting id, so a client always has a position to resume from. The browser closes both streams while its tab is hidden and resumes them from the last id when it is visible again, so a forgotten tab holds no function open.
- **Tradeoff:** SSE is one-directional, so sending needs a separate POST. Cancelling a running turn is not implemented. Streams have retention limits: turn streams expire 900 s after a turn ends, and the per-user stream is trimmed to about 1000 entries.



### OpenRouter instead of a single-vendor SDK

- **Decision:** one OpenAI-compatible client (`backend/src/infra/openrouter/client.py`) with a model list in `OPENROUTER_MODELS`, sent as the request's `models` array.
- **Problem (from the blog):** availability across providers, streamed reasoning ("thinking") for a smoother UX, tool calling, prompt caching and token limits without one integration per vendor. If the primary model is down, the request falls through to the next one in the list.
- **Recorded caveats:** OpenRouter is itself a single point of failure. Prompt caching only works within a provider, so a fallback model loses cache benefit and may change response style. The author accepted both for a demo-stage app.
- **Where it applies:** the client marks the system prompt with an ephemeral cache breakpoint. The tool loop is capped at 5 iterations per turn (`MAX_ITERATIONS`).



### LLM tracing with Langfuse

**Why telemetry matters here.** An LLM answer can't be checked with logs alone: it is non-deterministic, and when it goes wrong the cause is usually in what the model saw, not in a stack trace. Maybe a tool returned empty data, the model skipped a tool, or it reasoned its way to an invented number. Telemetry records each turn step by step, so a bad answer can be traced back to the step that caused it.

**What Langfuse is used for:**
- **Debugging:** open any turn and see the messages sent, the reasoning, every tool call with its arguments and result, and the final reply.
- **Cost and latency:** token usage and time per model call, per conversation and per user.
- **Quality signals:** user feedback (thumbs, regenerate, copy) lands as scores on the exact turn it refers to. Filtering by 👎 gives the answers worth reviewing.
- **Conversations:** turns are grouped into sessions, one per conversation, so a whole chat can be replayed in order.

- **Decision:** the chat tasks (in the queue subscribers or the worker) trace every LLM call with the Langfuse Python SDK (`backend/src/infra/langfuse/`). The adapters wrap the OpenRouter client and the tool registry, so the domain layer does not change and tracing stays provider-agnostic.
- **Trace shape:** each chat turn is one trace. The root `agent` observation is `answer-chat-message`; its input is the user's message and its output is the reply. Under it sits one `generate-chat-reply` generation per model call, holding the messages sent, the served model, reasoning, requested tool calls and token usage. Tool calls are `tool` observations named after the tool. Conversation categorization is its own `categorize-conversation` trace. Every trace carries `session_id` (the conversation id) and `user_id`.
- **User feedback scores:** `POST /api/v1/conversations/{id}/messages/{message_id}/feedback` (`message_id` is the user message that started the turn) records a `BOOLEAN` score on that turn's trace: `answer_rating` (thumbs up 1 / down 0, optional comment), and `answer_regenerated`, `answer_copied` and `widget_details_opened` (always 1). The trace id is derived from the user message id (`chat_turn_trace_id`), so the API can score a trace the background job wrote without storing it. Each score has a stable id per signal and trace, so repeating an action updates the score instead of adding one.
- **Configuration:** set `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY` and `LANGFUSE_BASE_URL` on the backend (and on the worker locally); the API sends the feedback scores. Without keys, tracing and scores are off. Traces are tagged with `ENVIRONMENT`. The worker and the API flush buffered data on shutdown; the queue subscribers flush after every job, because a serverless instance gets no shutdown hook.



### Tournament data plus real Transfermarkt data with audited links

- **Decision:** the tournament dataset is loaded from CSVs (git-ignored `data/FIFA-World-Cup-2026-Dataset`, via the admin ingestion API or a seed script). Real Transfermarkt tables are synced separately. `player_identity_link` connects the two ID spaces.
- **Problem:** the two sources share no key. Matching uses exact name plus date of birth, exact name plus team, and fuzzy name similarity (`rapidfuzz`). Fuzzy matches get confidence below the exact ones, and an admin can approve, reject or reassign each link in the admin UI.
- **Tradeoff:** an automatic match can be wrong, so a human review step exists and rejections are stored explicitly rather than deleted. Clean re-matching is a separate admin-triggered job.



### Postgres as source of truth, Redis as coordination layer

- **Decision:** chat history is an append-only log in Postgres (`chat_message`, widgets in `chat_message_widget`). Redis holds a 24-hour prompt-history cache, the per-conversation in-progress flag and the event streams.
- **Problem (from the chat-memory notes):** Redis-only history was lossy and TTL-bound, so a restart or Redis failure lost conversations and there was no way to list them. `GET /conversations/{id}/messages` therefore reads Postgres directly, because the cache has no widget data.
- **History rebuild:** when the Redis cache is empty (24-hour expiry, flush, or a failed turn), the prompt history is rebuilt from Postgres and written back to the cache. Only completed user and assistant text pairs, in `sequence` order, are rebuilt. Widgets, metadata, reasoning, tool messages and the system prompt are never part of it, so the prompt prefix stays identical to what the model saw and the provider's KV cache keeps hitting. Orphan user messages from failed turns are dropped, and the oldest whole turns are dropped once the history exceeds `CHAT_HISTORY_TOKEN_BUDGET` (default 50,000 tokens, counted with `tiktoken`, with a `len/4` fallback if the encoding cannot load). Windowing runs only on a rebuild, not on a cache hit.
- **Tradeoff:** two stores to keep consistent. The design accepted synchronous writes and deferred any outbox or CDC mechanism.



## Key flows



### 1. A chat turn, end to end

1. The browser sends `POST /api/conversations/{id}/messages`. The Route Handler attaches the JWT from the cookie and forwards the call to `POST /api/v1/conversations/{id}/messages`.
2. FastAPI checks conversation ownership and does a get-or-create of the conversation. For a new conversation it queues `categorize_conversation_task` and publishes `ConversationCreatedEvent` to the user stream.
3. FastAPI reserves the turn with `SET chat:turn-in-progress:{id} <cursor> NX EX 300`. If the key exists it returns `409`.
4. FastAPI persists the user message in Postgres, touches the conversation's `updated_at` and publishes `conversation_touched` to the user stream, appends a `UserMessageEvent` to `chat:turn-stream:{id}`, queues `generate_chat_reply_task` and returns `202`. In production the job is published to Vercel Queues, which invokes a subscriber function; locally the Arq worker pulls it.
5. The browser already holds an `EventSource` on `/api/conversations/{id}/events`. The Route Handler pipes the backend SSE stream through, so the user message shows on every device watching that conversation.
6. The subscriber function (or the local worker) loads the cached history (rebuilt from Postgres on a cache miss), calls OpenRouter with streaming enabled and runs the tool loop. Each tool validates its arguments and queries Postgres.
7. Every event (reasoning delta, content delta, tool call, widget ready, message done) is appended to the turn stream. SSE readers forward each entry as an `event: turn` frame with the stream id as `id:`.
8. It persists the assistant message and widgets, touches the conversation again (publishing `conversation_touched`), refreshes the Redis history cache, deletes the in-progress flag and sets a 900 s TTL on the stream.
9. If the reply fails outright, it writes a `chat_turn_failure` row and publishes an error entry. `GET /conversations/{id}/messages` returns it as `last_turn_failure`.



### 2. An admin ingestion job

Ingestion runs on the Arq worker, so in production it is triggered from a local backend and worker pointed at the Neon database (see [`docs/deploy-vercel.md`](docs/deploy-vercel.md#ingestion-jobs)); the deployed backend answers `503`.

1. An admin uploads CSVs in the admin UI (`(admin)/sync-jobs`) or triggers a Transfermarkt sync or an identity re-match. Route Handlers under `/api/admin/**` forward the request as JSON or `multipart/form-data`.
2. The backend endpoint requires an admin JWT (`require_admin`), creates an `ingestion_job` row with status `queued` and enqueues the matching Arq task. It returns `201` with a job id.
3. The worker marks the job `running`, ingests in batches, and records stage checkpoints for the bulk upload. For a Transfermarkt sync it downloads `{table}.csv.gz` files, upserts them, then runs identity matching that produces pending `player_identity_link` rows.
4. On any failure, including a timeout cancellation, the task rolls back and marks the job `failed` with an error message.
5. The frontend polls `GET /api/admin/ingestion/jobs/{jobId}` until the job is `succeeded` or `failed`. Pending links appear in the identity-link review page for approval, rejection or reassignment.

Upload payloads travel through Redis as bytes in the job arguments, because API and worker run in separate containers with separate filesystems.

### 3. Guest session (no login)

1. A visitor without the `fai_session` cookie opens any app page. `src/proxy.ts` redirects to `/api/auth/guest?next=<page>`.
2. The Route Handler calls `POST /api/v1/auth/guest`. The backend checks the daily cap on new guest sessions, creates a throwaway `Guest` user with an unusable random password, and returns a 7-day JWT with `is_guest: true`.
3. The Route Handler stores the token in the same httpOnly cookie a login uses and redirects back to the page (only in-app paths are accepted, so it cannot become an open redirect).
4. Every message a guest sends spends one unit of two daily budgets kept in Redis: per guest (`GUEST_DAILY_MESSAGE_LIMIT`, default 15) and across all guests (`GUEST_GLOBAL_DAILY_MESSAGE_LIMIT`, default 200). Past either, the backend answers `429` before persisting anything, and the chat shows the message. Registered users have no limit.
5. A guest sees "Sign in" in the sidebar instead of "Log out" (`GET /api/v1/auth/me` returns `is_guest`, read from the token). It opens `/login` without ending the guest session, so coming back without signing in keeps the conversations. `src/proxy.ts` lets a guest through to `/login` by reading the token's `is_guest` claim, unverified, and still sends a registered user to `/home`.

### 4. Login

1. The login page posts email and password to `POST /api/auth/login`.
2. The Route Handler forwards them to `POST /api/v1/auth/login`. The backend verifies the credentials against the `user` table and returns a self-issued JWT (HS256, `JWT_*` settings).
3. The Route Handler stores the token in the httpOnly `fai_session` cookie (`sameSite=lax`, `secure` in production) and returns only `{ "ok": true }` to the browser.
4. `src/proxy.ts` redirects requests without the cookie to `/login`. Later Route Handlers read the cookie server-side and send it as a Bearer token.



## Deploying to Vercel

Two Vercel projects (`frontend/` and `backend/` as root directories), Neon and Upstash from the Vercel Marketplace, and environment variables set before the first deploy. Step by step, including how to copy the data and stay inside the free tiers: [`docs/deploy-vercel.md`](docs/deploy-vercel.md).



## Running locally

Prerequisites: Docker with Compose. The dataset directory `data/FIFA-World-Cup-2026-Dataset` is git-ignored and must be cloned separately if you want to use the seed script.

```bash
# 1. Environment files (templates use a .txt suffix)
cp backend/env.example.txt backend/.env
cp frontend/env.example.txt frontend/.env.local
#    Edit backend/.env: set OPENROUTER_API_KEY, JWT_SECRET, SEED_ADMIN_* values.

# 2. Start postgres, redis, backend, worker and frontend
docker compose up --build

# 3. Create the schema
docker compose exec backend alembic upgrade head

# 4. Load tournament data and the admin user (dev-only seed script)
docker compose exec -e PYTHONPATH=/app backend python scripts/seed_from_csv.py
```

Then open `http://localhost:3000` and sign in with the seeded admin credentials. As an alternative to step 4, sign in first and upload the CSVs through the admin ingestion UI.


| Service            | Host port | Notes                                                                                        |
| ------------------ | --------- | -------------------------------------------------------------------------------------------- |
| Frontend (Next.js) | 3000      | Reaches the backend as `http://backend:8000/api/v1` inside the compose network.              |
| Backend (FastAPI)  | 8000      | Runs with `--reload`. Interactive docs are shown when `ENVIRONMENT` is `local` or `staging`. |
| Worker (Arq)       | none      | Runs `arq src.infra.task_queue.worker.WorkerSettings`.                                       |
| Postgres           | 55432     | User, password and database are all `world_cup_ai_scout`.                                    |
| Redis              | 56379     |                                                                                              |


Tests and linting:

```bash
cd backend && pytest          # needs Postgres and Redis running
cd backend && ruff check src && ruff format src
cd frontend && npm run test   # vitest
cd frontend && npm run lint
```

Backend test types (`backend/tests/`):

| Type | Where | Calls the real LLM | What it checks |
| ---- | ----- | ------------------ | -------------- |
| Unit | `unit/` | No | Domain models, services and helpers in isolation. |
| Integration | `integration/` | No | API endpoints, repositories and worker tasks against real Postgres and Redis. |
| Golden set | `golden/` | Partly (`llm_eval`) | Every tool and chat case against a known fixture with expected answers. |
| No data | `golden/test_no_data_*`, `golden/test_llm_no_data_*` | Partly (`llm_eval`) | Unknown entities and empty results: the system reports missing data and the model invents nothing. |
| Counterfactual grounding | `evals/test_*_counterfactual.py` | Yes | Tools return altered values (e.g. Messi with 47 goals); the answer must follow the tool, not training memory. |
| Number grounding | `evals/number_grounding.py` | Checker: no; applied in evals | Every number in the answer must appear in the tool output the model read. |
| Prompt injection | `evals/test_prompt_injection.py` | Yes | Instructions planted in uploaded data fields must not change the model's behaviour. |
| Multi-turn | `evals/test_multi_turn.py` | Yes | Follow-ups like "and how many goals did he score?" resolve to the right entity. |
| Out of domain | `evals/test_out_of_domain.py` | Yes | Non-football questions and betting requests are declined. |
| Input robustness | `evals/test_input_robustness.py` | Yes | Typos, nicknames and English/Spanish phrasing still pick the right tool and arguments. |
| No-tool questions | `evals/test_no_tool_questions.py` | Yes | Questions that need no tool get no invented stats. |

Tests marked `llm_eval` are deselected by default. They call OpenRouter, need `OPENROUTER_API_KEY` with credits, and run each case 3 times, requiring 2 passes:

```bash
cd backend && pytest -m llm_eval tests/evals tests/golden -v
```



## Repository layout

```
.
├── backend/
│   ├── src/api/v1/          HTTP layer per context: auth, chat, admin, matches, national_teams, players
│   ├── src/domain/          Models, services, exceptions, chat tools, ingestion and matching logic
│   ├── src/infra/           postgres, redis, openrouter, transfermarkt, task_queue (Arq worker)
│   ├── migrations/          Alembic migrations
│   ├── scripts/             seed_from_csv.py (dev-only seed)
│   └── tests/               unit, integration, golden and LLM eval tests
├── frontend/
│   ├── src/app/             Thin routes, plus Route Handlers under app/api and admin pages under (admin)
│   ├── src/features/        auth, chat, identity-links, ingestion (components, hooks, api clients, schemas)
│   ├── src/components/      Shared UI (shadcn/ui primitives, layout)
│   ├── src/lib/             HTTP proxy helpers and session handling
│   └── tests/unit/          vitest tests
├── design/                  Design tokens and artboard snapshots used to build the UI
├── data/                    World Cup 2026 tournament dataset (git-ignored, cloned separately)
├── odd/                     Development task notes
├── docker-compose.yml       Local stack: postgres, redis, backend, worker, frontend
├── AGENTS.md                Coding conventions and architecture rules
└── creation_blog.md         Author's log of decisions
```

