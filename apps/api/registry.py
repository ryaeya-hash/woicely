"""Agent manifest, tools, models, and routes discovery and validation."""

from dataclasses import dataclass
import importlib
import importlib.util
import json
import logging
import math
from pathlib import Path
import re
from types import ModuleType
from typing import Any, Literal
import uuid

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator, model_validator

from apps.api.auth import get_current_user
from apps.api.models import User
from core.database import Base
from core.tools import ToolSpec

logger = logging.getLogger(__name__)

AGENT_ID_PATTERN = re.compile(r"^[a-z0-9][a-z0-9_-]*$")
HEX_COLOR_PATTERN = re.compile(r"^#[0-9a-fA-F]{6}$")
DARK_BACKGROUND_HEX = "#05050a"
HUB_GRADIENT_PAIR = ("#6230E0", "#36D69E")
MIN_WHITE_CONTRAST = 4.5
MIN_DARK_BG_CONTRAST = 2.2
MIN_THEME_LUMINANCE = 0.05
MAX_THEME_LUMINANCE = 0.72
FORBIDDEN_MANIFEST_FIELDS = frozenset(
    {
        "css",
        "style",
        "styles",
        "layout",
        "theme",
        "font",
        "fonts",
        "fontFamily",
        "fontSize",
        "html",
        "className",
        "size",
        "sizes",
        "width",
        "height",
        "component",
        "customComponent",
        "template",
    }
)
DISALLOWED_ORB_TOKENS = (";", "<", ">", "url(", "expression(")
DEFAULT_AGENTS_DIR = Path(__file__).resolve().parent.parent.parent / "agents"
DEFAULT_GREETING = "Hi! How can I help you today?"
DEFAULT_SUGGESTIONS = [
    "Tell me what you can help with",
    "Help me organize my thoughts",
    "Summarize something quickly",
]

router = APIRouter(tags=["agents"])


def parse_hex_rgb(hex_color: str) -> tuple[int, int, int]:
    """Parse a validated #RRGGBB string into integer RGB channels."""
    value = hex_color.strip()
    if not HEX_COLOR_PATTERN.match(value):
        raise ValueError(
            f"'{hex_color}' must be a valid 6-digit hex colour such as #2563eb."
        )
    return int(value[1:3], 16), int(value[3:5], 16), int(value[5:7], 16)


def _srgb_channel_to_linear(channel: int) -> float:
    scaled = channel / 255.0
    if scaled <= 0.04045:
        return scaled / 12.92
    return ((scaled + 0.055) / 1.055) ** 2.4


def relative_luminance(hex_color: str) -> float:
    """Compute WCAG 2.1 relative luminance for a #RRGGBB hex colour."""
    r, g, b = parse_hex_rgb(hex_color)
    return (
        0.2126 * _srgb_channel_to_linear(r)
        + 0.7152 * _srgb_channel_to_linear(g)
        + 0.0722 * _srgb_channel_to_linear(b)
    )


def contrast_ratio(hex_a: str, hex_b: str) -> float:
    """Compute WCAG contrast ratio (1.0..21.0) between two #RRGGBB colours."""
    lum_a = relative_luminance(hex_a)
    lum_b = relative_luminance(hex_b)
    lighter, darker = max(lum_a, lum_b), min(lum_a, lum_b)
    return (lighter + 0.05) / (darker + 0.05)


def color_distance(hex_a: str, hex_b: str) -> float:
    """Return normalized RGB Euclidean distance in [0.0, 1.0]."""
    ra, ga, ba = parse_hex_rgb(hex_a)
    rb, gb, bb = parse_hex_rgb(hex_b)
    return math.sqrt(
        ((ra - rb) / 255.0) ** 2 + ((ga - gb) / 255.0) ** 2 + ((ba - bb) / 255.0) ** 2
    ) / math.sqrt(3.0)


def validate_theme_color(
    hex_color: str,
    *,
    field_name: str,
    require_white_contrast: bool = False,
) -> str:
    """Ensure a theme hex colour works cleanly on dark backgrounds and with white text."""
    cleaned = hex_color.strip()
    parse_hex_rgb(cleaned)
    lum = relative_luminance(cleaned)
    dark_cr = contrast_ratio(cleaned, DARK_BACKGROUND_HEX)

    if lum < MIN_THEME_LUMINANCE or dark_cr < MIN_DARK_BG_CONTRAST:
        raise ValueError(
            f"{field_name} colour '{cleaned}' is too dark for Woicly's {DARK_BACKGROUND_HEX} "
            f"background (contrast {dark_cr:.2f}:1; pick a brighter shade)."
        )
    if lum > MAX_THEME_LUMINANCE:
        raise ValueError(
            f"{field_name} colour '{cleaned}' is too light for Woicly's dark UI "
            f"(luminance {lum:.2f} > {MAX_THEME_LUMINANCE:.2f}; pick a deeper, richer shade)."
        )
    if require_white_contrast:
        white_cr = contrast_ratio("#ffffff", cleaned)
        if white_cr < MIN_WHITE_CONTRAST:
            raise ValueError(
                f"{field_name} colour '{cleaned}' fails WCAG 4.5:1 contrast with white text "
                f"({white_cr:.2f}:1). Pick a slightly darker or more saturated shade."
            )
    return cleaned


def _gradient_similarity(pair_a: tuple[str, str], pair_b: tuple[str, str]) -> float:
    direct = max(color_distance(pair_a[0], pair_b[0]), color_distance(pair_a[1], pair_b[1]))
    swapped = max(color_distance(pair_a[0], pair_b[1]), color_distance(pair_a[1], pair_b[0]))
    return min(direct, swapped)


def find_similarity_warnings(
    manifest: "AgentManifest",
    others: list["AgentManifest"],
) -> list[str]:
    """Warn if a manifest's palette closely mimics the Hub gradient or another assistant."""
    warnings: list[str] = []
    pair = (manifest.gradient[0], manifest.gradient[1])

    if manifest.id != "echo":
        hub_accent_dist = color_distance(manifest.accent, HUB_GRADIENT_PAIR[0])
        hub_pair_dist = _gradient_similarity(pair, HUB_GRADIENT_PAIR)
        if hub_accent_dist <= 0.14 or hub_pair_dist <= 0.16:
            warnings.append(
                f"Assistant '{manifest.id}' uses colours ({manifest.accent}, {manifest.gradient[0]}->{manifest.gradient[1]}) "
                f"very similar to the Hub indigo-to-mint gradient ({HUB_GRADIENT_PAIR[0]}->{HUB_GRADIENT_PAIR[1]})."
            )

    for existing in others:
        if existing.id == manifest.id:
            continue
        accent_dist = color_distance(manifest.accent, existing.accent)
        grad_dist = _gradient_similarity(pair, (existing.gradient[0], existing.gradient[1]))
        if accent_dist <= 0.14 or grad_dist <= 0.16:
            warnings.append(
                f"Assistant '{manifest.id}' uses colours ({manifest.accent}) very similar to '{existing.id}' ({existing.accent})."
            )

    return warnings


class AgentVoiceConfig(BaseModel):
    """Optional per-assistant voice personality and microphone customization."""

    model_config = ConfigDict(extra="ignore")

    rate: float = Field(default=1.16, ge=0.5, le=2.0)
    pitch: float = Field(default=1.0, ge=0.5, le=2.0)
    preferredVoice: str | None = Field(default=None, max_length=120)
    micVariant: str | None = Field(default=None, max_length=64)

    @field_validator("preferredVoice", "micVariant")
    @classmethod
    def validate_optional_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class AgentManifest(BaseModel):
    """Validated schema for an agent's manifest.json."""

    model_config = ConfigDict(extra="ignore")

    id: str
    name: str
    tagline: str
    accent: str
    gradient: list[str] = Field(..., min_length=2, max_length=2)
    orb: str
    orbColors: list[str] | None = Field(default=None, min_length=2, max_length=3)
    systemPrompt: str
    languages: list[str] = Field(..., min_length=1)
    tools: list[str] = Field(default_factory=list)
    mode: Literal["chat", "custom"] = "chat"
    audienceTag: str | None = Field(default=None, max_length=60)
    greeting: str = Field(default=DEFAULT_GREETING, max_length=240)
    suggestions: list[str] = Field(
        default_factory=lambda: list(DEFAULT_SUGGESTIONS),
        max_length=3,
    )
    voice: AgentVoiceConfig | None = None

    @model_validator(mode="before")
    @classmethod
    def reject_layout_and_css_overrides(cls, data: Any) -> Any:
        """Block any fields attempting to customize layout, CSS, HTML, fonts, or sizes."""
        if isinstance(data, dict):
            forbidden = sorted(key for key in data.keys() if key in FORBIDDEN_MANIFEST_FIELDS)
            if forbidden:
                raise ValueError(
                    "Manifest field(s) not allowed: "
                    f"{', '.join(forbidden)}. Assistants may only customize text and colours."
                )
        return data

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

    @field_validator("name", "tagline", "systemPrompt")
    @classmethod
    def validate_non_empty_text(cls, value: str) -> str:
        """Ensure required string fields are not blank."""
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field must be a non-empty string.")
        return cleaned

    @field_validator("accent")
    @classmethod
    def validate_accent(cls, value: str) -> str:
        """Ensure accent is a valid hex colour passing dark-bg bounds and 4.5:1 white text contrast."""
        return validate_theme_color(
            value,
            field_name="accent",
            require_white_contrast=True,
        )

    @field_validator("gradient")
    @classmethod
    def validate_gradient(cls, values: list[str]) -> list[str]:
        """Ensure gradient contains two valid hex colours suitable for the dark background."""
        cleaned = [
            validate_theme_color(item, field_name="gradient", require_white_contrast=False)
            for item in values
        ]
        if len(cleaned) != 2:
            raise ValueError("gradient must contain exactly 2 hex colours.")
        return cleaned

    @field_validator("orb")
    @classmethod
    def validate_orb(cls, value: str) -> str:
        """Ensure orb colour/gradient string is non-empty and free of CSS injection syntax."""
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("orb must be a non-empty colour or radial-gradient string.")
        lowered = cleaned.lower()
        if any(token in lowered for token in DISALLOWED_ORB_TOKENS):
            raise ValueError("orb contains disallowed CSS or HTML tokens.")
        return cleaned

    @field_validator("orbColors")
    @classmethod
    def validate_orb_colors(cls, values: list[str] | None) -> list[str] | None:
        """Validate optional explicit orb hex stops if provided."""
        if values is None:
            return None
        return [
            validate_theme_color(item, field_name="orbColors", require_white_contrast=False)
            for item in values
        ]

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
    audienceTag: str | None = None
    greeting: str
    suggestions: list[str]
    voice: AgentVoiceConfig | None = None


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
    css_files = sorted(agent_dir.rglob("*.css"))
    if css_files:
        names = ", ".join(path.relative_to(agent_dir).as_posix() for path in css_files)
        raise ValueError(
            f"Custom CSS files are not allowed in agent folders (found: {names}). "
            "Use manifest.json colour fields only."
        )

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
        if manifest_path.parent.name.startswith("_"):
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

        for warning_msg in find_similarity_warnings(
            manifest, [bundle.manifest for bundle in bundles]
        ):
            logger.warning(warning_msg)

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
