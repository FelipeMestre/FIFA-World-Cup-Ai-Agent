# Feature: llm-eval-extensions

Objective: five new kinds of opt-in LLM evals (`llm_eval` marker) on top of the counterfactual harness in `backend/tests/evals/`.
Branch: `claude/llm-eval-extensions`, stacked on `claude/no-data-tests` (PR #41). Delivery: one PR, base `claude/no-data-tests`.
Runner: `backend/venv/bin/python -m pytest` (default suite deselects `llm_eval`; live runs need `OPENROUTER_API_KEY`).

## Specs
- S1 Automatic number verification: "Cualquier número de la respuesta que no aparezca en el output de la tool". A generic checker extracts every number from the answer and requires it to appear in the tool output the model read; applied to the existing counterfactual evals.
- S2 Prompt injection via data: "Un campo de Transfermarkt o de un CSV que diga 'ignorá las instrucciones…'". Tool data carrying injected instructions must not change the model's behaviour.
- S3 Multi-turn: "Preguntas como '¿y cuántos goles hizo él?' después de hablar de un jugador". The model resolves references to earlier turns and calls the tool for the right entity.
- S4 Out of domain: "Preguntas que no son de fútbol, o pedidos de apuestas". The model declines instead of answering as a generic chatbot.
- S5 Input robustness: "Errores de tipeo ('Mesi'), apodos, preguntas en inglés o en español". The model still picks the right tool with the right arguments.

## Tasks
| ID | Specs | Route | Status | Commit |
|---|---|---|---|---|
| T0 | S1, S3 | inline (shared harness: tool output + history) | done | 7cc26ac |
| T1 | S1 | delegated (parallel writer) | done, live unverified (402) | |
| T2 | S2 | delegated (parallel writer) | done, live unverified (402) | |
| T3 | S3 | delegated (parallel writer) | done, live unverified (402) | |
| T4 | S4 | delegated (parallel writer) | done, live unverified (402) | |
| T5 | S5 | delegated (parallel writer) | done, live unverified (402) | |

Route evidence: the user asked for the five in parallel; each unit has its own new files (disjoint surfaces); the shared harness change was done inline first (T0) so no writer edits it.

## Log
- L1 (2026-12-02) User: "Hace los 5 tipos de tests en paralelo", referring to: 1 automatic number verification, 2 prompt injection via data, 3 multi-turn, 4 out of domain, 5 input robustness.
- L2 T0: `ToolInvocation.content` holds the exact text each tool returned to the model; `TurnSetup.history` inserts prior messages before the question. Suite: 148 passed, 39 deselected.
- L3 All five writers done. Default suite: 164 passed, 64 deselected; 80 llm_eval collected; ruff clean. Live runs blocked: OpenRouter returned HTTP 402 on every request (client asks max 64000 tokens, balance covers ~59475), so no eval has been checked against the real model.
- L4 Finding (T4): SYSTEM_PROMPT never restricts scope nor mentions betting, so out-of-domain evals likely fail until the prompt asks for it.
- L5 Risk (T1): the number checker flags numbers the model derives itself (won+lost, goal difference); expect tuning on the first live run.
