# AGENTS.md

Standing rules and architecture guidelines for all work in this repository.

## Project

A multi-agent voice assistant "hub". One neutral base app hosts several agents (apps). Each agent has its own name, accent colour, gradient, orb logo, system prompt, and tools. Switching agents re-themes the whole UI.

## Stack & Repository Layout

- **Frontend (`apps/web`)**: React + TypeScript + Tailwind CSS (Vite)
- **Backend (`apps/api`)**: FastAPI + SQLAlchemy (SQLite for dev)
- **Shared backend (`core/`)**: Shared backend utilities, database setup, and LLM client
- **Agents (`agents/`)**: Self-contained agent modules

## Standing Rules

1. **Agent structure & isolation**
   - Every agent lives in `agents/<id>/` and contains `manifest.json`, `prompt.md`, and optionally `tools.py`, `models.py`, `routes.py`, and a dashboard page.
   - Agents never edit `core/` and never import from `core/` or `apps/api/` beyond the provided helpers (`core/database.py` for `Base`, `get_db`, `SessionLocal`; `core/dependencies.py` for `get_current_user_id`; `core/tools.py` for `ToolSpec`).
   - Agent routes in `agents/<id>/routes.py` are mounted automatically under `/agents/<id>/` and every query must filter by the logged-in user's `user_id`.

2. **Theming**
   - Theming uses CSS variables (`--accent`, `--accent-2`, `--orb`) set from the active agent's `manifest.json`.
   - The base app's default theme is neutral.

3. **LLM calls**
   - All LLM calls must go through `core/llm_client.py` only (Gemini; model name and API key come from `.env`).

4. **Database conventions**
   - Every database table must have a `user_id` column.
   - Agent-specific tables must be prefixed with the agent id (e.g., `<id>_...`).

5. **Action confirmation**
   - Any action that saves or sends data must go through the confirm step before executing.

6. **Secrets & environment configuration**
   - Secrets live only in `.env` (never committed).
   - Keep `.env.example` updated whenever environment variables are added or changed.

7. **Code quality & handoff**
   - Keep code simple, typed, and commented.
   - After each task, explain how to run it.
