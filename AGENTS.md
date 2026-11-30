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

1. **Agent structure, isolation, and locked screen**
   - Every agent lives in `agents/<id>/` and contains `manifest.json`, `prompt.md`, and optionally `tools.py`, `models.py`, `routes.py`, and an optional Data tab panel registered in `apps/web/src/components/AgentDataSlot.tsx`.
   - Start new agents from `agents/_template/` using `python new_agent.py`.
   - `/app/agents/:id` uses the shared `apps/web/src/agent-kit/` screen (`LockedAgentScreen`, `VoiceMic`, `Orb`, `ConfirmActionCard`, `AgentDataSlot`). Agents configure copy and colours in `manifest.json`, and may also customize their microphone UI, animations, and voice behaviour per agent:
     - Configure `"voice"` in `manifest.json` (`rate`, `pitch`, `preferredVoice`, `micVariant`: `"default"`, `"waveform"`, or `"halo"`).
     - Register a full custom React mic component (`VoiceMicProps`) per agent in `apps/web/src/agent-customizations/index.ts` via `registerAgentMic`.
     - Register a custom `VoiceService` implementation per agent in `apps/web/src/voice/index.ts` via `registerAgentVoiceService`.
   - Never add `.css` files inside `agents/<id>/`, never put layout/CSS/font/size overrides in `manifest.json`, and never hard-code `#hex` colours in agent Python/TSX code outside `manifest.json`.
   - Agents never edit `core/` and never import from `core/` or `apps/api/` beyond the provided helpers (`core/database.py` for `Base`, `get_db`, `SessionLocal`; `core/dependencies.py` for `get_current_user_id`; `core/tools.py` for `ToolSpec`). Frontend kit files belong under `apps/web/src/`.
   - Agent routes in `agents/<id>/routes.py` are mounted automatically under `/agents/<id>/` and every query must filter by the logged-in user's `user_id`.

2. **Theming & contrast**
   - Theming uses CSS variables (`--accent`, `--accent-2`, `--orb`) set from the active agent's `manifest.json`.
   - The base app's default theme is neutral.
   - `accent` must pass WCAG >= 4.5:1 contrast with white text; theme colours must stay readable against `#05050a` dark backgrounds and avoid mimicking another assistant or the Hub `#6230E0` -> `#36D69E` gradient.

3. **LLM calls & shared voice preamble**
   - All LLM calls must go through `core/llm_client.py` only (Gemini; model name and API key come from `.env`), which automatically prepends the shared voice-first preamble (`SHARED_VOICE_PREAMBLE`) and untrusted-data rule (`UNTRUSTED_DATA_RULE`) around each agent's `prompt.md`.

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
