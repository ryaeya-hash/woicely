"""Agent manifest, tools, models, and routes discovery and validation."""

from dataclasses import dataclass
import importlib
import importlib.util
import json
import logging
from pathlib import Path
import re
from types import ModuleType
from typing import Literal
import uuid

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field, ValidationError, field_validator

from apps.api.auth import get_current_user
from apps.api.models import User
from core.database import Base
from core.tools import ToolSpec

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


@dataclass
class AgentRuntime:
    """Validated agent manifest paired with its loaded tools and optional router."""

    manifest: AgentManifest
    tools: dict[str, ToolSpec]
    router: APIRouter | None = None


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


def _import_agent_submodule(
    agent_dir: Path,
    agent_id: str,
    submodule: str,
    agents_dir: Path,
) -> ModuleType:
    """Import an optional agent Python file cleanly for both default and temp dirs."""
    file_path = agent_dir / f"{submodule}.py"
    if agents_dir.resolve() == DEFAULT_AGENTS_DIR.resolve():
        return importlib.import_module(f"agents.{agent_id}.{submodule}")

    unique_name = f"_woicely_temp_{agent_id}_{submodule}_{uuid.uuid4().hex[:8]}"
    spec = importlib.util.spec_from_file_location(unique_name, file_path)
    if spec is None or spec.loader is None:
        raise ImportError(f"Could not load spec for {file_path}")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _load_and_validate_agent_models(
    agent_dir: Path,
    agent_id: str,
    agents_dir: Path,
) -> None:
    """Import agents/<id>/models.py and enforce table prefix and user_id rules."""
    models_path = agent_dir / "models.py"
    if not models_path.is_file():
        return

    module = _import_agent_submodule(agent_dir, agent_id, "models", agents_dir)
    for attr in vars(module).values():
        if (
            isinstance(attr, type)
            and issubclass(attr, Base)
            and attr is not Base
            and getattr(attr, "__module__", None) == module.__name__
            and hasattr(attr, "__table__")
        ):
            table = attr.__table__
            if not table.name.startswith(f"{agent_id}_"):
                raise ValueError(
                    f"Agent table '{table.name}' must be prefixed with '{agent_id}_'."
                )
            if "user_id" not in table.columns:
                raise ValueError(
                    f"Agent table '{table.name}' must include a 'user_id' column."
                )


def _load_and_validate_agent_tools(
    agent_dir: Path,
    manifest: AgentManifest,
    agents_dir: Path,
) -> dict[str, ToolSpec]:
    """Load agents/<id>/tools.py and verify every tool listed in manifest.tools exists."""
    tools_path = agent_dir / "tools.py"
    if not tools_path.is_file():
        if manifest.tools:
            missing = ", ".join(manifest.tools)
            raise ValueError(
                f"Manifest lists tools [{missing}], but tools.py was not found."
            )
        return {}

    module = _import_agent_submodule(agent_dir, manifest.id, "tools", agents_dir)
    raw_tools = getattr(module, "TOOLS", None)
    if raw_tools is None or not isinstance(raw_tools, (list, tuple)):
        raise ValueError("tools.py must define a TOOLS list of ToolSpec items.")

    tool_map: dict[str, ToolSpec] = {}
    for entry in raw_tools:
        if not isinstance(entry, ToolSpec):
            raise ValueError("All items in TOOLS must be ToolSpec instances.")
        if not entry.name.strip() or not entry.description.strip():
            raise ValueError("ToolSpec name and description must be non-empty.")
        if not isinstance(entry.parameters, type) or not issubclass(
            entry.parameters, BaseModel
        ):
            raise ValueError(
                f"Tool '{entry.name}' parameters must be a Pydantic BaseModel subclass."
            )
        if not callable(entry.handler):
            raise ValueError(f"Tool '{entry.name}' handler must be callable.")
        if not isinstance(entry.requires_confirmation, bool):
            raise ValueError(
                f"Tool '{entry.name}' requires_confirmation must be a boolean."
            )
        if entry.name in tool_map:
            raise ValueError(f"Duplicate tool name '{entry.name}' in tools.py.")
        tool_map[entry.name] = entry

    missing_tools = [name for name in manifest.tools if name not in tool_map]
    if missing_tools:
        raise ValueError(
            f"Manifest lists unknown tool(s): {', '.join(missing_tools)}."
        )

    return {name: tool_map[name] for name in manifest.tools}


def _load_agent_router(
    agent_dir: Path,
    agent_id: str,
    agents_dir: Path,
) -> APIRouter | None:
    """Import optional agents/<id>/routes.py and return its FastAPI APIRouter."""
    routes_path = agent_dir / "routes.py"
    if not routes_path.is_file():
        return None

    module = _import_agent_submodule(agent_dir, agent_id, "routes", agents_dir)
    agent_router = getattr(module, "router", None)
    if not isinstance(agent_router, APIRouter):
        raise ValueError("routes.py must define a FastAPI APIRouter named 'router'.")
    return agent_router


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


def scan_agent_bundles(agents_dir: Path = DEFAULT_AGENTS_DIR) -> list[AgentRuntime]:
    """Scan agents/*/, validate manifests, models, tools, and routes, and skip broken ones."""
    if not agents_dir.is_dir():
        logger.warning("Agents directory does not exist: %s", agents_dir)
        return []

    bundles: list[AgentRuntime] = []
    seen_ids: set[str] = set()

    for manifest_path in sorted(agents_dir.glob("*/manifest.json")):
        if not manifest_path.is_file():
            continue
        agent_dir = manifest_path.parent.resolve()
        try:
            manifest = load_manifest(manifest_path)
            if manifest.id in seen_ids:
                logger.warning(
                    "Skipping duplicate agent id '%s' at %s",
                    manifest.id,
                    manifest_path,
                )
                continue

            _load_and_validate_agent_models(agent_dir, manifest.id, agents_dir)
            tools = _load_and_validate_agent_tools(agent_dir, manifest, agents_dir)
            agent_router = _load_agent_router(agent_dir, manifest.id, agents_dir)
        except Exception as exc:
            logger.warning(
                "Skipping invalid agent at %s: %s",
                manifest_path,
                exc,
            )
            continue

        seen_ids.add(manifest.id)
        bundles.append(
            AgentRuntime(manifest=manifest, tools=tools, router=agent_router)
        )

    logger.info("Loaded %d valid agent(s) from %s", len(bundles), agents_dir)
    return bundles


def scan_agents(agents_dir: Path = DEFAULT_AGENTS_DIR) -> list[AgentManifest]:
    """Scan agents/*/manifest.json, returning validated manifests only."""
    return [bundle.manifest for bundle in scan_agent_bundles(agents_dir)]


@router.get("/agents", response_model=list[AgentSummary])
def list_agents(
    request: Request,
    _current_user: User = Depends(get_current_user),
) -> list[AgentSummary]:
    """Return all valid registered agents for authenticated users."""
    agents: list[AgentManifest] = getattr(request.app.state, "agents", [])
    return [AgentSummary.model_validate(agent.model_dump()) for agent in agents]
