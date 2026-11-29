"""FastAPI entry point for the Woicely multi-agent hub."""

from contextlib import asynccontextmanager
from pathlib import Path
import sys
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

# Ensure the repository root is importable when running from apps/api directly.
ROOT_DIR = Path(__file__).resolve().parent.parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from apps.api import models  # noqa: E402, F401
from apps.api.auth import router as auth_router  # noqa: E402
from core.config import get_settings  # noqa: E402
from core.database import init_db  # noqa: E402


class HealthResponse(BaseModel):
    """Schema for the API health check response."""

    status: str
    message: str


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Initialize database tables on application startup."""
    init_db()
    yield


def create_app() -> FastAPI:
    """Create and configure the FastAPI application instance."""
    settings = get_settings()

    application = FastAPI(
        title="Woicely API",
        version="0.1.0",
        lifespan=lifespan,
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    application.include_router(auth_router)

    @application.get("/health", response_model=HealthResponse, tags=["system"])
    def health_check() -> HealthResponse:
        """Return API health status for readiness checks."""
        return HealthResponse(status="ok", message="API connected")

    return application


app = create_app()
