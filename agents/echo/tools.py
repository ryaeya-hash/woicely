"""Tools declared by the echo (Woicly) agent."""

from datetime import datetime, timezone
from typing import Any

from pydantic import BaseModel, Field, field_validator

from agents.echo.models import EchoNote
from core import database
from core.tools import ToolSpec


def _to_utc_iso_z(dt: datetime) -> str:
    """Format a UTC datetime (naive or aware) as ISO-8601 with a trailing 'Z'."""
    aware = dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt.astimezone(timezone.utc)
    return aware.isoformat().replace("+00:00", "Z")


class SaveNoteArgs(BaseModel):
    """Arguments for saving a note to echo_notes."""

    text: str = Field(
        ...,
        min_length=1,
        max_length=2000,
        description="The note content to save.",
    )

    @field_validator("text")
    @classmethod
    def strip_non_empty(cls, value: str) -> str:
        """Normalize whitespace and reject blank notes."""
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Note text cannot be empty.")
        return cleaned


class ListNotesArgs(BaseModel):
    """Arguments for listing the user's latest saved notes."""

    limit: int = Field(
        default=10,
        ge=1,
        le=50,
        description="Maximum number of recent notes to return.",
    )


def save_note_handler(args: SaveNoteArgs, user_id: int) -> dict[str, Any]:
    """Persist a note for the current user after explicit confirmation."""
    with database.SessionLocal() as db:
        note = EchoNote(user_id=user_id, text=args.text)
        db.add(note)
        db.commit()
        db.refresh(note)
        return {
            "id": note.id,
            "text": note.text,
            "created_at": _to_utc_iso_z(note.created_at),
            "message": "Saved",
        }


def list_notes_handler(args: ListNotesArgs, user_id: int) -> dict[str, Any]:
    """Return the user's latest saved notes (read-only)."""
    with database.SessionLocal() as db:
        notes = (
            db.query(EchoNote)
            .filter(EchoNote.user_id == user_id)
            .order_by(EchoNote.created_at.desc(), EchoNote.id.desc())
            .limit(args.limit)
            .all()
        )
        return {
            "notes": [
                {
                    "id": note.id,
                    "text": note.text,
                    "created_at": _to_utc_iso_z(note.created_at),
                }
                for note in notes
            ],
            "count": len(notes),
        }


TOOLS: list[ToolSpec] = [
    ToolSpec(
        name="save_note",
        title="Save note",
        description="Save a short personal note for the user.",
        parameters=SaveNoteArgs,
        handler=save_note_handler,
        requires_confirmation=True,
    ),
    ToolSpec(
        name="list_notes",
        title="List notes",
        description="List the user's most recent saved notes.",
        parameters=ListNotesArgs,
        handler=list_notes_handler,
        requires_confirmation=False,
    ),
]
