"""FastAPI entry point for the Woicely multi-agent hub."""

from contextlib import asynccontextmanager
import logging
from pathlib import Path
import sys
from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

# Ensure the repository root is importable when running from apps/api directly.
ROOT_DIR = Path(__file__).resolve().parent.parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from apps.api import models  # noqa: E402, F401
from apps.api.actions import router as actions_router  # noqa: E402
from apps.api.auth import get_current_user, router as auth_router  # noqa: E402
from apps.api.chat import router as chat_router  # noqa: E402
from apps.api.memories import router as memories_router  # noqa: E402
from apps.api.notebloom import router as notebloom_router  # noqa: E402
from apps.api.translator import router as translator_router  # noqa: E402
from apps.api.models import User  # noqa: E402
from agents.notebloom import models as notebloom_models  # noqa: E402,F401
from apps.api.registry import DEFAULT_AGENTS_DIR, router as agents_router, scan_agent_bundles  # noqa: E402
from core.config import get_settings  # noqa: E402
from core.database import init_db  # noqa: E402
from core.llm_client import check_llm_health  # noqa: E402


class HealthResponse(BaseModel):
    """Schema for the API health check response."""

    status: str
    message: str


class LLMHealthResponse(BaseModel):
    """Schema for the authenticated Gemini readiness check response."""

    status: str
    model: str
    detail: str


@asynccontextmanager
async def lifespan(application: FastAPI):
    """Initialize database tables (including per-agent models) on startup."""
    agents_dir: Path = getattr(application.state, "agents_dir", DEFAULT_AGENTS_DIR)
    if not getattr(application.state, "agents_scanned", False):
        bundles = scan_agent_bundles(agents_dir)
        application.state.agents = [b.manifest for b in bundles]
        application.state.agent_tools = {b.manifest.id: b.tools for b in bundles}
        application.state.agents_scanned = True
    init_db()
    yield


def create_app(agents_dir: Path | None = None) -> FastAPI:
    """Create and configure the FastAPI application instance."""
    if not logging.getLogger().handlers:
        logging.basicConfig(
            level=logging.INFO,
            format="%(levelname)s:     %(name)s - %(message)s",
        )
    settings = get_settings()

    application = FastAPI(
        title="Woicly API",
        version="0.1.0",
        lifespan=lifespan,
    )
    resolved_agents_dir = agents_dir or DEFAULT_AGENTS_DIR
    bundles = scan_agent_bundles(resolved_agents_dir)
    application.state.agents_dir = resolved_agents_dir
    application.state.agents = [b.manifest for b in bundles]
    application.state.agent_tools = {b.manifest.id: b.tools for b in bundles}
    application.state.agents_scanned = True

    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    application.include_router(auth_router)
    application.include_router(agents_router)
    application.include_router(chat_router)
    application.include_router(actions_router)
    application.include_router(memories_router)
    application.include_router(notebloom_router)
    application.include_router(translator_router)

    for bundle in bundles:
        if bundle.router is not None:
            application.include_router(
                bundle.router,
                prefix=f"/agents/{bundle.manifest.id}",
                tags=[f"agent:{bundle.manifest.id}"],
            )

    @application.get("/health", response_model=HealthResponse, tags=["system"])
    def health_check() -> HealthResponse:
        """Return API health status for readiness checks."""
        return HealthResponse(status="ok", message="API connected")

    @application.get("/health/llm", response_model=LLMHealthResponse, tags=["system"])
    def llm_health_check(
        _current_user: User = Depends(get_current_user),
    ) -> LLMHealthResponse:
        """Run a tiny Gemini probe for logged-in users and report ok or the specific error."""
        ok, model, detail = check_llm_health()
        return LLMHealthResponse(
            status="ok" if ok else "error",
            model=model,
            detail=detail,
        )

    return application


app = create_app()
