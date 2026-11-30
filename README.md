# Woicly

Multi-agent voice assistant hub.

## Repository Layout

- `apps/web` — React + TypeScript + Tailwind CSS (Vite) frontend
- `apps/api` — FastAPI + SQLAlchemy backend
- `core/` — Shared backend utilities, database setup, and LLM client
- `agents/` — Self-contained agent modules (`agents/<id>/`)

## Running Locally on Windows (PowerShell)

### 1. Environment variables

```powershell
Copy-Item .env.example .env
```

Set a strong `JWT_SECRET` value in `.env` before starting the backend (for example, generate one in PowerShell):

```powershell
python -c "import secrets; print(secrets.token_urlsafe(32))"
```

### 2. Start the Backend API (`apps/api`)

From the repository root:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r apps/api/requirements.txt
uvicorn apps.api.main:app --reload --host 127.0.0.1 --port 8000
```

> If PowerShell blocks script activation, run `.\.venv\Scripts\python.exe -m pip install -r apps/api/requirements.txt` and `.\.venv\Scripts\python.exe -m uvicorn apps.api.main:app --reload --host 127.0.0.1 --port 8000` directly.

On startup, the API creates the SQLite database (`woicely.db`) and `users` table automatically.

Key endpoints:
- `GET /health` — Readiness check (`{"status": "ok", "message": "API connected"}`)
- `GET /health/llm` — Protected Gemini probe reporting `ok` or the specific configuration/API error
- `POST /auth/register` — Create an account (`name`, `email`, `password` min 8 chars)
- `POST /auth/login` — Sign in with email and password (`access_token`)
- `GET /me` — Protected endpoint requiring `Authorization: Bearer <token>`
- `GET /agents` — Protected endpoint listing valid agents scanned from `agents/*/manifest.json` on startup
- `POST /chat` — Protected SSE streaming endpoint talking to Gemini via `core/llm_client.py`
- `GET /conversations`, `GET /conversations/{id}`, `DELETE /conversations/{id}` — Protected, user-scoped chat history endpoints
- `GET /actions/{id}`, `POST /actions/{id}/confirm`, `POST /actions/{id}/cancel` — Protected action confirmation workflow (10-minute expiry, atomic single execution)
- `GET /agents/echo/notes` — Protected per-agent route returning the logged-in user's saved `echo_notes`

### 3. Start the Frontend Web App (`apps/web`)

In a second PowerShell terminal from the repository root:

```powershell
cd apps\web
npm install
npm run dev
```

Open `http://localhost:5173` in your browser to see the public landing page (`/`), then use **SIGN UP** (`/signup`) or **LOG IN** (`/login`) to enter the protected hub at `/app`.

### 4. Run Tests

Run the backend test suite (auth + agent manifest validation) from the repository root:

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s apps/api/tests -v
```

Verify the frontend voice unit tests, TypeScript check, and production build:

```powershell
npm --prefix apps/web test
npm --prefix apps/web run build
```
