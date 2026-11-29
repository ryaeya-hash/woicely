"""Agent manifest discovery, validation, and /agents API endpoint."""

import json
import logging
import re
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field, ValidationError, field_validator

from apps.api.auth import get_current_user
from apps.api.models import User

logger = logging.getLogger(__name__)

AGENT_ID_PATTERN = re.compile(r"^[a-z0-9][a-z0-9_-]*$")
DEFAULT_AGENTS_DIR = Path(__file__).resolve().parent.parent.parent / "agents"
DEFAULT_GREETING = "Hi! How can I help you today?"
DEFAULT_SUGGESTIONS = [
    "Tell me what you can help with",
    "Help me organize my thoughts",
    "Summarize something quickly",
]

router = APIRouter(tags=["agents"])


class AgentManifest(BaseModel):
    """Validated schema for an agent's manifest.json."""

    id: str
    name: str
    tagline: str
    accent: str
    gradient: list[str] = Field(..., min_length=2, max_length=2)
    orb: str
    systemPrompt: str
    languages: list[str] = Field(..., min_length=1)
    tools: list[str] = Field(default_factory=list)
    mode: Literal["chat", "custom"]
    greeting: str = Field(default=DEFAULT_GREETING, max_length=240)
    suggestions: list[str] = Field(
        default_factory=lambda: list(DEFAULT_SUGGESTIONS),
        max_length=3,
    )

    @field_validator("id")
    @classmethod
    def validate_id(cls, value: str) -> str:
        """Ensure agent id is a valid lowercase slug."""
        cleaned = value.strip()
        if not cleaned or not AGENT_ID_PATTERN.match(cleaned):
            raise ValueError(
                "id must be lowercase alphanumeric and may contain '-' or '_'."
            )
        return cleaned

    @field_validator("name", "tagline", "accent", "orb", "systemPrompt")
    @classmethod
    def validate_non_empty_text(cls, value: str) -> str:
        """Ensure required string fields are not blank."""
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field must be a non-empty string.")
        return cleaned

    @field_validator("gradient")
    @classmethod
    def validate_gradient(cls, values: list[str]) -> list[str]:
        """Ensure gradient contains exactly two non-empty color strings."""
        cleaned = [item.strip() for item in values]
        if len(cleaned) != 2 or any(not item for item in cleaned):
            raise ValueError("gradient must contain exactly 2 non-empty strings.")
        return cleaned

    @field_validator("languages")
    @classmethod
    def validate_languages(cls, values: list[str]) -> list[str]:
        """Ensure languages contains at least one non-empty language code."""
        cleaned = [item.strip() for item in values]
        if not cleaned or any(not item for item in cleaned):
            raise ValueError("languages must contain at least one non-empty string.")
        return cleaned

    @field_validator("tools")
    @classmethod
    def validate_tools(cls, values: list[str]) -> list[str]:
        """Ensure every declared tool name is a non-empty string."""
        cleaned = [item.strip() for item in values]
        if any(not item for item in cleaned):
            raise ValueError("tools entries must be non-empty strings.")
        return cleaned

    @field_validator("greeting")
    @classmethod
    def validate_greeting(cls, value: str) -> str:
        """Ensure greeting is a non-empty string."""
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("greeting must be a non-empty string.")
        return cleaned

    @field_validator("suggestions")
    @classmethod
    def validate_suggestions(cls, values: list[str]) -> list[str]:
        """Ensure suggestions contains at most 3 non-empty strings."""
        cleaned = [item.strip() for item in values]
        if len(cleaned) > 3:
            raise ValueError("suggestions may contain at most 3 items.")
        if any(not item for item in cleaned):
            raise ValueError("suggestions entries must be non-empty strings.")
        return cleaned


class AgentSummary(BaseModel):
    """Public agent metadata exposed by GET /agents."""

    id: str
    name: str
    tagline: str
    accent: str
    gradient: list[str]
    orb: str
    languages: list[str]
    greeting: str
    suggestions: list[str]


def resolve_system_prompt(
    manifest: AgentManifest,
    agents_dir: Path = DEFAULT_AGENTS_DIR,
) -> str:
    """Load the markdown system prompt file (or inline prompt) for an agent."""
    if not manifest.systemPrompt.endswith(".md"):
        return manifest.systemPrompt
    agent_dir = (agents_dir / manifest.id).resolve()
    prompt_path = (agent_dir / manifest.systemPrompt).resolve()
    if not prompt_path.is_relative_to(agent_dir) or not prompt_path.is_file():
        raise ValueError(
            f"Prompt file '{manifest.systemPrompt}' for agent '{manifest.id}' was not found."
        )
    return prompt_path.read_text(encoding="utf-8").strip()


def load_manifest(manifest_path: Path) -> AgentManifest:
    """Read and validate a single agent manifest.json file."""
    agent_dir = manifest_path.parent.resolve()
    raw_text = manifest_path.read_text(encoding="utf-8")
    raw_data = json.loads(raw_text)
    manifest = AgentManifest.model_validate(raw_data)

    if manifest.id != agent_dir.name:
        raise ValueError(
            f"Manifest id '{manifest.id}' does not match folder '{agent_dir.name}'."
        )

    # When systemPrompt points to a markdown file, confirm it lives inside the agent folder.
    if manifest.systemPrompt.endswith(".md"):
        prompt_path = (agent_dir / manifest.systemPrompt).resolve()
        if not prompt_path.is_relative_to(agent_dir) or not prompt_path.is_file():
            raise ValueError(
                f"Referenced prompt file '{manifest.systemPrompt}' was not found."
            )
        if not prompt_path.read_text(encoding="utf-8").strip():
            raise ValueError(
                f"Referenced prompt file '{manifest.systemPrompt}' is empty."
            )

    return manifest


def scan_agents(agents_dir: Path = DEFAULT_AGENTS_DIR) -> list[AgentManifest]:
    """Scan agents/*/manifest.json, returning valid agents and logging skipped ones."""
    if not agents_dir.is_dir():
        logger.warning("Agents directory does not exist: %s", agents_dir)
        return []

    manifests: list[AgentManifest] = []
    seen_ids: set[str] = set()

    for manifest_path in sorted(agents_dir.glob("*/manifest.json")):
        if not manifest_path.is_file():
            continue
        try:
            manifest = load_manifest(manifest_path)
        except (OSError, json.JSONDecodeError, ValidationError, ValueError) as exc:
            logger.warning(
                "Skipping invalid agent manifest at %s: %s",
                manifest_path,
                exc,
            )
            continue

        if manifest.id in seen_ids:
            logger.warning(
                "Skipping duplicate agent id '%s' at %s",
                manifest.id,
                manifest_path,
            )
            continue

        seen_ids.add(manifest.id)
        manifests.append(manifest)

    logger.info("Loaded %d valid agent(s) from %s", len(manifests), agents_dir)
    return manifests


@router.get("/agents", response_model=list[AgentSummary])
def list_agents(
    request: Request,
    _current_user: User = Depends(get_current_user),
) -> list[AgentSummary]:
    """Return all valid registered agents for authenticated users."""
    agents: list[AgentManifest] = getattr(request.app.state, "agents", [])
    return [AgentSummary.model_validate(agent.model_dump()) for agent in agents]
