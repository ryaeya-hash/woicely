# Woicely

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

### 2. Start the Backend API (`apps/api`)

From the repository root:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r apps/api/requirements.txt
uvicorn apps.api.main:app --reload --host 127.0.0.1 --port 8000
```

> If PowerShell blocks script activation, run `.\.venv\Scripts\python.exe -m pip install -r apps/api/requirements.txt` and `.\.venv\Scripts\python.exe -m uvicorn apps.api.main:app --reload --host 127.0.0.1 --port 8000` directly.

The API health endpoint is available at `http://127.0.0.1:8000/health`.

### 3. Start the Frontend Web App (`apps/web`)

In a second PowerShell terminal from the repository root:

```powershell
cd apps\web
npm install
npm run dev
```

Open `http://localhost:5173` in your browser. The page checks `GET /health` and displays **API connected** when the backend is running.
