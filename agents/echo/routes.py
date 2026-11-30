"""HTTP routes owned by the echo (Woicly) agent, mounted under /agents/echo/."""

from datetime import datetime, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from pydantic import AfterValidator, BaseModel, ConfigDict, PlainSerializer
from sqlalchemy.orm import Session

from agents.echo.models import EchoNote
from core.database import get_db
from core.dependencies import get_current_user_id

router = APIRouter(tags=["echo-notes"])


def _ensure_utc(value: datetime) -> datetime:
    """Attach UTC tzinfo to naive SQLite datetimes or convert to UTC."""
    return (
        value.replace(tzinfo=timezone.utc)
        if value.tzinfo is None
        else value.astimezone(timezone.utc)
    )


EchoUTCDatetime = Annotated[
    datetime,
    AfterValidator(_ensure_utc),
    PlainSerializer(
        lambda v: _ensure_utc(v).isoformat().replace("+00:00", "Z"),
        return_type=str,
        when_used="json",
    ),
]


class EchoNoteResponse(BaseModel):
    """Serialized note returned by GET /agents/echo/notes."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    text: str
    created_at: EchoUTCDatetime


@router.get("/notes", response_model=list[EchoNoteResponse])
def list_user_notes(
    limit: int = Query(default=20, ge=1, le=100),
    user_id: int = Depends(get_current_user_id),
    db: Session = Depends(get_db),
) -> list[EchoNote]:
    """Return the authenticated user's saved echo notes, newest first."""
    return (
        db.query(EchoNote)
        .filter(EchoNote.user_id == user_id)
        .order_by(EchoNote.created_at.desc(), EchoNote.id.desc())
        .limit(limit)
        .all()
    )
