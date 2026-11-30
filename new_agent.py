"""CLI scaffold to create a new voice assistant from agents/_template/."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
import re
import sys

from apps.api.registry import (
    AGENT_ID_PATTERN,
    DEFAULT_AGENTS_DIR,
    AgentManifest,
    find_similarity_warnings,
    load_manifest,
    scan_agents,
    validate_theme_color,
)


DEFAULT_HIGHLIGHT = "#cbd5e1"
TEMPLATE_DIR_NAME = "_template"


def _prompt_with_default(label: str, default: str | None = None) -> str:
    suffix = f" [{default}]" if default else ""
    while True:
        raw = input(f"{label}{suffix}: ").strip()
        if raw:
            return raw
        if default is not None:
            return default


def _parse_list(raw: str) -> list[str]:
    return [item.strip() for item in re.split(r"[,;]", raw) if item.strip()]


def create_agent_scaffold(
    *,
    agent_id: str,
    name: str,
    tagline: str,
    accent: str,
    gradient: list[str],
    languages: list[str] | None = None,
    greeting: str | None = None,
    suggestions: list[str] | None = None,
    voice_rate: float = 1.16,
    voice_pitch: float = 1.0,
    preferred_voice: str | None = None,
    mic_variant: str = "default",
    agents_dir: Path = DEFAULT_AGENTS_DIR,
) -> tuple[Path, list[str]]:
    """Create agents/<id>/ from agents/_template/ after validating colours and metadata."""
    cleaned_id = agent_id.strip()
    if not AGENT_ID_PATTERN.match(cleaned_id):
        raise ValueError(
            "Agent id must be lowercase alphanumeric and may contain '-' or '_' "
            "(cannot start with '_')."
        )

    template_dir = agents_dir / TEMPLATE_DIR_NAME
    if not template_dir.is_dir():
        raise FileNotFoundError(f"Template directory not found at {template_dir}")

    target_dir = agents_dir / cleaned_id
    if target_dir.exists():
        raise FileExistsError(f"Agent directory already exists: {target_dir}")

    accent_hex = validate_theme_color(
        accent,
        field_name="accent",
        require_white_contrast=True,
    )
    if len(gradient) != 2:
        raise ValueError("gradient must contain exactly 2 hex colours.")
    grad_hex = [
        validate_theme_color(gradient[0], field_name="gradient[0]"),
        validate_theme_color(gradient[1], field_name="gradient[1]"),
    ]

    cleaned_name = name.strip()
    cleaned_tagline = tagline.strip()
    if not cleaned_name or not cleaned_tagline:
        raise ValueError("Both name and tagline must be non-empty.")

    lang_list = [item.strip() for item in (languages or ["en"]) if item.strip()] or ["en"]
    greeting_text = (
        greeting.strip()
        if greeting and greeting.strip()
        else f"I'm {cleaned_name}. What can I help you with today?"
    )
    suggestion_list = (
        [item.strip() for item in suggestions if item.strip()][:3]
        if suggestions
        else [
            f"What can {cleaned_name} help me with?",
            "Guide me step by step",
            "Give me a quick example",
        ]
    )

    orb_css = (
        f"radial-gradient(circle at 35% 35%, {DEFAULT_HIGHLIGHT}, "
        f"{grad_hex[0]} 68%, {grad_hex[1]})"
    )

    manifest_data = {
        "id": cleaned_id,
        "name": cleaned_name,
        "tagline": cleaned_tagline,
        "accent": accent_hex,
        "gradient": grad_hex,
        "orb": orb_css,
        "systemPrompt": "prompt.md",
        "languages": lang_list,
        "tools": [],
        "mode": "chat",
        "greeting": greeting_text,
        "suggestions": suggestion_list,
        "voice": {
            "rate": voice_rate,
            "pitch": voice_pitch,
            "preferredVoice": preferred_voice,
            "micVariant": mic_variant,
        },
    }

    validated = AgentManifest.model_validate(manifest_data)
    existing = scan_agents(agents_dir)
    similarity_warnings = find_similarity_warnings(validated, existing)

    target_dir.mkdir(parents=True, exist_ok=False)
    (target_dir / "manifest.json").write_text(
        json.dumps(manifest_data, indent=2) + "\n",
        encoding="utf-8",
    )

    template_prompt = (template_dir / "prompt.md").read_text(encoding="utf-8")
    rendered_prompt = template_prompt.replace("Your Assistant", cleaned_name)
    (target_dir / "prompt.md").write_text(rendered_prompt, encoding="utf-8")

    # Verify the written folder passes full registry validation.
    load_manifest(target_dir / "manifest.json")
    return target_dir, similarity_warnings


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Scaffold a new voice-first assistant inside agents/<id>/."
    )
    parser.add_argument("--id", help="Lowercase folder and manifest id (e.g. 'chef').")
    parser.add_argument("--name", help="Display name shown in the hub and header.")
    parser.add_argument("--tagline", help="Short one-line description.")
    parser.add_argument("--accent", help="Primary hex colour (#RRGGBB) with >=4.5:1 white contrast.")
    parser.add_argument(
        "--gradient",
        nargs=2,
        metavar=("START", "END"),
        help="Two #RRGGBB hex colours for the assistant gradient.",
    )
    parser.add_argument(
        "--languages",
        default="en",
        help="Comma-separated language codes (default: en). Example: en,hi,mr",
    )
    parser.add_argument("--greeting", help="Short assistant greeting sentence.")
    parser.add_argument(
        "--mic-variant",
        default="default",
        help="Built-in mic animation preset ('default', 'waveform', 'halo') or 'custom'.",
    )
    parser.add_argument(
        "--voice-rate",
        type=float,
        default=1.16,
        help="Default speech speed (0.5..2.0, default 1.16).",
    )
    parser.add_argument(
        "--voice-pitch",
        type=float,
        default=1.0,
        help="Default speech pitch (0.5..2.0, default 1.0).",
    )
    parser.add_argument(
        "--preferred-voice",
        default=None,
        help="Preferred TTS voice name substring (e.g. 'Natural' or 'Aria').",
    )
    parser.add_argument(
        "--agents-dir",
        type=Path,
        default=DEFAULT_AGENTS_DIR,
        help="Target agents directory (defaults to repo agents/).",
    )
    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)

    agent_id = args.id or _prompt_with_default("Agent id (lowercase slug)")
    name = args.name or _prompt_with_default("Display name")
    tagline = args.tagline or _prompt_with_default("Short tagline")

    while True:
        accent = args.accent or _prompt_with_default("Accent hex colour (#RRGGBB)", "#0f766e")
        try:
            validate_theme_color(accent, field_name="accent", require_white_contrast=True)
            break
        except ValueError as exc:
            print(f"Error: {exc}", file=sys.stderr)
            if args.accent:
                return 1
            args.accent = None

    if args.gradient:
        gradient = list(args.gradient)
    else:
        g1 = _prompt_with_default("Gradient start hex (#RRGGBB)", accent)
        g2 = _prompt_with_default("Gradient end hex (#RRGGBB)", "#14b8a6")
        gradient = [g1, g2]

    languages = _parse_list(
        args.languages if args.id else _prompt_with_default("Languages (comma-separated)", args.languages)
    )
    greeting = args.greeting

    try:
        created_dir, warnings = create_agent_scaffold(
            agent_id=agent_id,
            name=name,
            tagline=tagline,
            accent=accent,
            gradient=gradient,
            languages=languages,
            greeting=greeting,
            voice_rate=args.voice_rate,
            voice_pitch=args.voice_pitch,
            preferred_voice=args.preferred_voice,
            mic_variant=args.mic_variant,
            agents_dir=args.agents_dir,
        )
    except Exception as exc:
        print(f"Failed to scaffold assistant: {exc}", file=sys.stderr)
        return 1

    print(f"Created assistant at {created_dir}")
    for warn in warnings:
        print(f"Warning: {warn}", file=sys.stderr)
    print("Next steps:")
    print(f"1. Edit {created_dir / 'prompt.md'} with domain instructions.")
    print("2. Run backend & frontend checks before committing.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
