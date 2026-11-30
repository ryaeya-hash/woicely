"""Authenticated NoteBloom CRUD and AI organisation integration routes."""

from datetime import datetime, timezone
import json
import re

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session

from agents.notebloom.models import NoteBloomNote
from core import llm_client
from core.config import get_settings
from core.database import get_db
from core.dependencies import get_current_user_id

router = APIRouter(prefix="/agents/notebloom", tags=["notebloom"])
THEMES = {"floral", "hearts", "lavender", "sage", "classic"}
STYLES = {"cursive", "clean", "casual", "rounded", "script"}


class NoteInput(BaseModel):
    title: str = Field(default="Untitled note", min_length=1, max_length=180)
    content: str = Field(default="", max_length=100_000)
    transcript: str = Field(default="", max_length=100_000)
    theme: str = "floral"
    handwriting: str = "clean"
    diagrams: list[dict] = Field(default_factory=list, max_length=30)

    def validate_choices(self):
        if self.theme not in THEMES or self.handwriting not in STYLES:
            raise HTTPException(status_code=422, detail="Choose a supported notebook theme and handwriting style.")


class OrganiseInput(BaseModel):
    text: str = Field(min_length=1, max_length=30_000)
    mode: str = "organise"


class DiagramNode(BaseModel):
    id: str = Field(min_length=1, max_length=40, pattern=r"^[a-zA-Z0-9_-]+$")
    label: str = Field(min_length=1, max_length=100)
    x: float = Field(ge=0, le=100)
    y: float = Field(ge=0, le=100)


class DiagramEdge(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    source: str = Field(alias="from", min_length=1, max_length=40)
    target: str = Field(alias="to", min_length=1, max_length=40)
    label: str | None = Field(default=None, max_length=80)


class DiagramSpec(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    kind: str = Field(min_length=1, max_length=64)
    nodes: list[DiagramNode] = Field(min_length=2, max_length=12)
    edges: list[DiagramEdge] = Field(default_factory=list, max_length=24)


def serialize(note: NoteBloomNote) -> dict:
    return {"id": note.id, "title": note.title, "content": note.content, "transcript": note.transcript,
            "theme": note.theme, "handwriting": note.handwriting, "diagrams": note.diagrams or [],
            "created_at": note.created_at.isoformat(), "updated_at": note.updated_at.isoformat()}


def owned_note(db: Session, note_id: int, user_id: int) -> NoteBloomNote:
    note = db.query(NoteBloomNote).filter(NoteBloomNote.id == note_id, NoteBloomNote.user_id == user_id).first()
    if note is None:
        raise HTTPException(status_code=404, detail="Note not found.")
    return note


def clean_diagram_specs(raw_diagrams: object) -> list[dict]:
    """Validate Gemini's diagram graph before it reaches the SVG renderer."""
    if not isinstance(raw_diagrams, list):
        return []
    cleaned: list[dict] = []
    for raw in raw_diagrams[:2]:
        try:
            diagram = DiagramSpec.model_validate(raw)
        except (ValueError, TypeError):
            continue
        node_ids = {node.id for node in diagram.nodes}
        if len(node_ids) != len(diagram.nodes):
            continue
        if any(edge.source not in node_ids or edge.target not in node_ids for edge in diagram.edges):
            continue
        cleaned.append({
            "kind": diagram.kind,
            "label": diagram.title,
            "nodes": [node.model_dump() for node in diagram.nodes],
            "edges": [
                {"from": edge.source, "to": edge.target, "label": edge.label}
                for edge in diagram.edges
            ],
        })
    return cleaned


def organise_locally(text: str, mode: str) -> dict:
    """Extract and format user-provided text without depending on a model API."""
    cleaned = " ".join(text.split())
    utterances = [part.strip() for part in re.split(r"(?<=[.!?])\s+|\n+", cleaned) if part.strip()]
    sentences = []
    for utterance in utterances:
        utterance = re.sub(r"^(?:what is|tell me about|explain|write about)\s+", "", utterance, flags=re.IGNORECASE)
        utterance = re.sub(r"\b([\w'-]+)(?:\s+\1\b)+", r"\1", utterance, flags=re.IGNORECASE)
        sentences.extend(part.strip(" ,;:-") for part in re.split(r"\s+(?:and|but|which|then|also)\s+|,\s*", utterance, flags=re.IGNORECASE) if part.strip(" ,;:-"))
    sentences = list(dict.fromkeys(re.sub(r"\s+", " ", sentence).strip() for sentence in sentences))
    title_words = [word for word in re.findall(r"[\w'-]+", " ".join(sentences[:2]))
                   if word.casefold() not in {"is", "are", "was", "were", "a", "an", "the", "for", "of", "to", "and", "what", "which", "that", "this", "connect", "circulates"}]
    title = " ".join(title_words[:4]).strip().title() or "Untitled note"
    ranked = sorted(enumerate(sentences), key=lambda item: (-min(len(item[1]), 180), item[0]))
    key_points = [sentence for _, sentence in sorted(ranked[:4])]
    summary_points = key_points[:2]
    summary = " ".join(summary_points)[:360]
    concept_map = {
        "transformer": ("transformer", "primary winding", "secondary winding"),
        "binary_search": ("binary search", "sorted array", "middle element"),
        "heart": ("heart", "cardiac", "atrium", "ventricle", "aorta", "vena cava"),
        "photosynthesis": ("photosynthesis", "chlorophyll", "carbon dioxide"),
        "stack_queue": ("stack", "queue", "lifo", "fifo"),
        "osi_model": ("osi model", "data link", "transport layer", "physical layer"),
    }
    lower = cleaned.casefold()
    labels = {"transformer": "Transformer", "binary_search": "Binary Search", "heart": "Human Heart",
              "photosynthesis": "Photosynthesis", "stack_queue": "Stack and Queue", "osi_model": "OSI Model"}
    concepts = [{"name": labels[kind], "kind": kind} for kind, terms in concept_map.items()
                if any(term in lower for term in terms)]
    if mode == "summary":
        content = "## Summary\n\n" + "\n".join(f"- {point}" for point in summary_points)
    elif mode == "key_points":
        content = "**Key points**\n\n" + "\n".join(f"- {point}" for point in key_points)
    else:
        content = "## Summary\n\n" + "\n".join(f"- {point}" for point in summary_points)
        remaining = [point for point in key_points if point not in summary_points]
        if remaining:
            content += "\n\n**Key points**\n\n" + "\n".join(f"- {point}" for point in remaining)
    return {"title": title, "content": content, "summary": summary, "key_points": key_points,
            "concepts": concepts, "engine": "local"}


@router.get("/notes")
def list_notes(q: str = Query(default="", max_length=200), user_id: int = Depends(get_current_user_id), db: Session = Depends(get_db)):
    rows = db.query(NoteBloomNote).filter(NoteBloomNote.user_id == user_id)
    if q.strip():
        needle = f"%{q.strip()}%"
        rows = rows.filter((NoteBloomNote.title.ilike(needle)) | (NoteBloomNote.content.ilike(needle)))
    return [serialize(row) for row in rows.order_by(NoteBloomNote.updated_at.desc()).limit(200).all()]


@router.post("/notes", status_code=201)
def create_note(payload: NoteInput, user_id: int = Depends(get_current_user_id), db: Session = Depends(get_db)):
    payload.validate_choices()
    note = NoteBloomNote(user_id=user_id, **payload.model_dump())
    db.add(note); db.commit(); db.refresh(note)
    return serialize(note)


@router.put("/notes/{note_id}")
def update_note(note_id: int, payload: NoteInput, user_id: int = Depends(get_current_user_id), db: Session = Depends(get_db)):
    payload.validate_choices()
    note = owned_note(db, note_id, user_id)
    for key, value in payload.model_dump().items(): setattr(note, key, value)
    note.updated_at = datetime.now(timezone.utc)
    db.commit(); db.refresh(note)
    return serialize(note)


@router.delete("/notes/{note_id}", status_code=204)
def delete_note(note_id: int, user_id: int = Depends(get_current_user_id), db: Session = Depends(get_db)):
    note = owned_note(db, note_id, user_id)
    db.delete(note); db.commit()
    return Response(status_code=204)


@router.post("/organise")
def organise(payload: OrganiseInput, user_id: int = Depends(get_current_user_id)):
    if payload.mode not in {"organise", "summary", "key_points"}:
        raise HTTPException(status_code=422, detail="Unsupported AI note action.")
    intent = {
        "organise": "Turn the transcript into a concise, well-organized study summary, not a verbatim copy. Use a short '## Summary' heading and 3-6 useful bullets. Add a short **bold subtitle** only when it helps group related points. Remove repeated phrases and filler, do not repeat the same idea in multiple sections, and do not put the title in the content body.",
        "summary": "Write a concise summary of the supplied notes as a short heading and a few bullets, not a copy of the transcript.",
        "key_points": "Extract only the most important points as concise bullets. Remove repeated phrases and do not copy the full transcript.",
    }[payload.mode]
    if not get_settings().gemini_api_key.strip():
        return organise_locally(payload.text, payload.mode)
    try:
        raw = "".join(llm_client.stream_chat_reply(
            f"{intent} Preserve the source meaning and never invent facts; mark unclear source wording as unclear instead of guessing. Return JSON only with title, content (editable Markdown), summary (one or two concise sentences), key_points (3-6 concise strings), concepts as [{{name, kind}}], and diagrams as an array of at most 2 structured diagram objects. Only suggest a diagram when a concept in the source benefits from a visual. Each diagram must be {{title, kind, nodes, edges}}. Nodes are {{id, label, x, y}} where x and y are numeric positions from 0 to 100; edges are {{from, to, label}} and must connect existing node ids. Use clear, accurate labels, show direction with edges, arrange a readable flow or relationship graph, and never return SVG/HTML/code. Keep diagrams editable as data. Valid concept kinds include transformer, binary_search, heart, photosynthesis, stack_queue, osi_model, and general.",
            [], payload.text,
        )).strip()
        raw = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw)
        data = json.loads(raw)
        if not isinstance(data, dict) or not isinstance(data.get("content"), str): raise ValueError("Invalid response")
        data["diagrams"] = clean_diagram_specs(data.get("diagrams"))
        data["engine"] = "gemini"
        return data
    except (llm_client.LLMClientError, ValueError, TypeError):
        # Preserve offline note organisation when Gemini quota or network is unavailable.
        return organise_locally(payload.text, payload.mode)
