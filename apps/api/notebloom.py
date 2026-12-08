"""Authenticated NoteBloom CRUD and AI organisation integration routes."""

from datetime import datetime, timezone
import base64
import binascii
import json
import re
from typing import Literal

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
    handwriting: str = "cursive"
    diagrams: list[dict] = Field(default_factory=list, max_length=30)

    def validate_choices(self):
        if self.theme not in THEMES or self.handwriting not in STYLES:
            raise HTTPException(status_code=422, detail="Choose a supported notebook theme and handwriting style.")


class OrganiseInput(BaseModel):
    text: str = Field(min_length=1, max_length=30_000)
    mode: str = "organise"


class VoiceInterpretInput(BaseModel):
    text: str = Field(min_length=1, max_length=5_000)
    language: Literal["en", "hi", "mr"] = "en"


class VoiceInterpretOutput(BaseModel):
    intent: Literal["note", "command", "unclear"]
    text: str = ""
    command: str = ""
    message: str = ""


class VoiceTranscribeInput(BaseModel):
    audio_base64: str = Field(min_length=100, max_length=5_600_000)
    mime_type: Literal["audio/webm", "audio/mp4", "audio/ogg", "audio/wav"]
    language: Literal["en", "hi", "mr"] = "en"


class VoiceTranscribeOutput(BaseModel):
    transcript: str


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
    for raw in raw_diagrams[:5]:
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
        sentences.append(utterance.strip(" ,;:-"))
    sentences = list(dict.fromkeys(re.sub(r"\s+", " ", sentence).strip() for sentence in sentences))
    title_words = [word for word in re.findall(r"[\w'-]+", " ".join(sentences[:2]))
                   if word.casefold() not in {"is", "are", "was", "were", "a", "an", "the", "for", "of", "to", "and", "what", "which", "that", "this", "connect", "circulates"}]
    title = " ".join(title_words[:4]).strip().title() or "Untitled note"
    key_points = sentences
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
    diagrams = []
    if mode == "summary":
        content = "## Summary\n\n" + "\n".join(f"- {point}" for point in summary_points)
    elif mode == "key_points":
        content = "**Key points**\n\n" + "\n".join(f"- {point}" for point in key_points)
    else:
        grouped: dict[str, list[str]] = {}
        for point in key_points:
            matching_concepts = [labels[kind] for kind, terms in concept_map.items()
                                 if any(term in point.casefold() for term in terms)]
            subject = re.match(
                r"^((?:the |a |an )?[a-z][\w-]*(?:\s+[a-z][\w-]*){0,2})\s+"
                r"(?:is|are|was|were|means|refers to|consists of|has|have|uses|causes|contains|includes|produces|requires)\b",
                point,
                flags=re.IGNORECASE,
            )
            heading = matching_concepts[0] if matching_concepts else (subject.group(1).strip().title() if subject else "Other ideas")
            grouped.setdefault(heading, []).append(point)

        def mark_terms(point: str) -> str:
            terms = {term for values in concept_map.values() for term in values}
            terms.update(heading for heading in grouped if heading != "Other ideas")
            terms = sorted(terms, key=len, reverse=True)
            for term in terms:
                point = re.sub(rf"(?i)\b({re.escape(term)})\b", r"**\1**", point)
            return point

        sections = []
        for heading, points in grouped.items():
            sections.append(f"### {heading}\n\n" + "\n".join(f"- {mark_terms(point)}" for point in points))
            selected = points[:4]
            nodes = [{"id": "topic", "label": heading, "x": 50, "y": 12}]
            for index, point in enumerate(selected):
                node_id = f"point-{index + 1}"
                nodes.append({"id": node_id, "label": point[:80], "x": [14, 38, 62, 86][index], "y": 78})
            diagrams.append({"kind": "general", "label": f"{heading} · concept map", "nodes": nodes,
                             "edges": [{"from": "topic", "to": f"point-{index + 1}", "label": "includes"}
                                       for index in range(len(selected))]})
        content = "## Notes\n\n" + "\n\n".join(sections)
    return {"title": title, "content": content, "summary": summary, "key_points": key_points,
            "concepts": concepts, "diagrams": diagrams, "engine": "local"}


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
        "organise": "Turn the transcript into clear, well-organized notebook notes. Do not summarize or shorten it into only the main ideas: preserve every distinct fact, explanation, example, qualifier, and action item from the source. Correct obvious speech-recognition errors and grammar, remove filler and exact repetition, and group related points under helpful headings with readable bullets. Keep details and relationships intact, and never infer missing information. Do not add a summary section. Do not put the title in the content body.",
        "summary": "Write a concise summary of the supplied notes as a short heading and a few bullets, not a copy of the transcript.",
        "key_points": "Extract only the most important points as concise bullets. Remove repeated phrases and do not copy the full transcript.",
    }[payload.mode]
    if not get_settings().gemini_api_key.strip():
        return organise_locally(payload.text, payload.mode)
    try:
        raw = "".join(llm_client.stream_chat_reply(
            f"{intent} Preserve the source meaning and never invent facts; mark unclear source wording as unclear instead of guessing. In organise mode, structure content with ## topic headings and ### subtopic headings when useful, then use a separate bullet for each distinct point. Bold important terms with **term**. Include all distinct source points in content and key_points and leave summary empty. In summary mode, summarize the supplied notes in one or two concise sentences and a few bullets. Return JSON only with title, content (editable Markdown), summary, key_points (strings covering all relevant source points), concepts as [{{name, kind}}] for every meaningful topic, and diagrams as up to 5 structured diagram objects. Suggest separate diagrams for the major source topics that benefit from visuals. Each diagram must be {{title, kind, nodes, edges}}. Nodes are {{id, label, x, y}} where x and y are numeric positions from 0 to 100; edges are {{from, to, label}} and must connect existing node ids. Use clear, accurate labels, show direction with edges, arrange a readable flow or relationship graph, and never return SVG/HTML/code. Keep diagrams editable as data. Use known kinds where relevant (transformer, binary_search, heart, photosynthesis, stack_queue, osi_model); otherwise use kind general.",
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


@router.post("/voice-intent", response_model=VoiceInterpretOutput)
def interpret_voice(payload: VoiceInterpretInput, user_id: int = Depends(get_current_user_id)):
    """Correct likely speech-recognition errors and distinguish notes from direct commands."""
    del user_id  # Authentication is required; interpretation is stateless.
    original = " ".join(payload.text.split())
    if not get_settings().gemini_api_key.strip():
        return VoiceInterpretOutput(intent="note", text=original)
    system_prompt = (
        f"You interpret one {payload.language} voice transcript for NoteBloom. The transcript can contain speech-recognition errors. "
        "Return one JSON object only with fields intent, text, command, message. intent must be note, command, or unclear. "
        "Correct only obvious transcription and grammar errors; preserve names, numbers, language, and meaning. Never invent facts. "
        "Choose note when the person is dictating an idea, describing something, or explicitly asks to write/note/record words; "
        "quoted words are always note content, even if they start with an action verb. For note, put only the corrected note content in text. "
        "Choose command only for a direct request to operate the app. Convert it to one short canonical English command understood by the existing voice controls. "
        "Supported commands: open/close the book; create, rename, or select a notebook; create or turn to a page; set a page theme "
        "(floral, hearts, lavender, sage, classic); change pen ink; change handwriting; highlight or erase a named word or phrase; erase the last line; add a diagram for any named topic or the active page keywords; organise, summarize, or extract key points; "
        "For 'make a diagram from the keywords in my notes' requests, preserve that intent as 'add diagram from keywords in my notes'. "
        "Treat direct requests like 'change the writing to cursive/clean/casual/rounded/script' as handwriting commands. "
        "save, send, copy, export, or delete a page; open Woicly, Ticksy, or Fluencia; add/manage a Ticksy task; or change a Ticksy notepad pattern. "
        "For a Ticksy-only pattern request made in NoteBloom, command should be 'open Ticksy and <the original pattern request>'. "
        "Never turn an idea about doing something later into a command. If it is unclear whether the user is dictating or commanding, choose note. "
        "For note and command, set message to an empty string. For unclear, use a brief question in message and do not fabricate text."
    )
    try:
        raw = "".join(llm_client.stream_chat_reply(system_prompt, [], original)).strip()
        raw = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw)
        data = json.loads(raw)
        result = VoiceInterpretOutput.model_validate(data)
        if result.intent not in {"note", "command", "unclear"}:
            raise ValueError("Unsupported voice intent")
        if result.intent == "note" and not result.text.strip():
            raise ValueError("Empty corrected note")
        if result.intent == "command" and not result.command.strip():
            raise ValueError("Empty canonical command")
        return result
    except (llm_client.LLMClientError, ValueError, TypeError):
        # Never lose a spoken note if the model is unavailable or returns invalid JSON.
        return VoiceInterpretOutput(intent="note", text=original)


@router.post("/voice-transcribe", response_model=VoiceTranscribeOutput)
def transcribe_voice(payload: VoiceTranscribeInput, user_id: int = Depends(get_current_user_id)):
    """Transcribe one browser-recorded phrase with Gemini audio input."""
    del user_id
    try:
        audio_bytes = base64.b64decode(payload.audio_base64, validate=True)
    except (binascii.Error, ValueError):
        raise HTTPException(status_code=422, detail="The microphone audio was not valid base64 data.") from None
    if not audio_bytes or len(audio_bytes) > 4_000_000:
        raise HTTPException(status_code=413, detail="The audio clip is empty or too large. Try a shorter phrase.")
    try:
        transcript = llm_client.transcribe_audio_bytes(audio_bytes, payload.mime_type, payload.language)
    except llm_client.LLMClientError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from None
    return VoiceTranscribeOutput(transcript=transcript)
