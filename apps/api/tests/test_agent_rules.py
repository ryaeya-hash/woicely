"""Enforcement tests for locked agent isolation, manifest colour rules, scaffolding, and voice preamble."""

import ast
import json
from pathlib import Path
import re
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

from apps.api.registry import (
    DEFAULT_AGENTS_DIR,
    AgentManifest,
    load_manifest,
    scan_agents,
)
from core.llm_client import (
    SHARED_VOICE_PREAMBLE,
    UNTRUSTED_DATA_RULE,
    build_system_prompt,
    stream_chat_with_status,
)
from new_agent import create_agent_scaffold

HEX_LITERAL_RE = re.compile(r"#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b")
ALLOWED_CORE_IMPORTS = {"core.database", "core.dependencies", "core.tools"}


class AgentRuleEnforcementTests(unittest.TestCase):
    """Enforce architecture isolation, colour contrast, and shared voice preamble rules."""

    def test_no_css_files_exist_in_agents_folder_and_loader_rejects_css(self) -> None:
        css_files = list(DEFAULT_AGENTS_DIR.rglob("*.css"))
        self.assertEqual(css_files, [], f"Forbidden CSS files in agents/: {css_files}")

        with tempfile.TemporaryDirectory() as tmp:
            agent_dir = Path(tmp) / "styled"
            agent_dir.mkdir()
            (agent_dir / "prompt.md").write_text("Helpful prompt.", encoding="utf-8")
            (agent_dir / "custom.css").write_text("body { color: red; }", encoding="utf-8")
            manifest_path = agent_dir / "manifest.json"
            manifest_path.write_text(
                json.dumps(
                    {
                        "id": "styled",
                        "name": "Styled",
                        "tagline": "Has forbidden CSS",
                        "accent": "#0f766e",
                        "gradient": ["#0f766e", "#14b8a6"],
                        "orb": "radial-gradient(circle, #99f6e4, #0f766e)",
                        "systemPrompt": "prompt.md",
                        "languages": ["en"],
                    }
                ),
                encoding="utf-8",
            )
            with self.assertRaises(ValueError) as ctx:
                load_manifest(manifest_path)
            self.assertIn("Custom CSS files are not allowed", str(ctx.exception))

    def test_agents_do_not_import_forbidden_modules_or_hardcode_hex_colours(self) -> None:
        for agent_dir in sorted(DEFAULT_AGENTS_DIR.iterdir()):
            if not agent_dir.is_dir():
                continue

            for py_path in sorted(agent_dir.rglob("*.py")):
                source = py_path.read_text(encoding="utf-8")
                tree = ast.parse(source, filename=str(py_path))

                for node in ast.walk(tree):
                    if isinstance(node, ast.Import):
                        for alias in node.names:
                            if alias.name.startswith("apps.api"):
                                self.fail(f"{py_path} must not import {alias.name}")
                            if alias.name.startswith("core") and alias.name not in ALLOWED_CORE_IMPORTS:
                                self.fail(f"{py_path} imports disallowed core module {alias.name}")
                    elif isinstance(node, ast.ImportFrom) and node.module:
                        if node.module.startswith("apps.api"):
                            self.fail(f"{py_path} must not import from {node.module}")
                        if node.module.startswith("core"):
                            imported_targets = {f"{node.module}.{alias.name}" for alias in node.names}
                            if node.module not in ALLOWED_CORE_IMPORTS and not imported_targets.issubset(
                                ALLOWED_CORE_IMPORTS
                            ):
                                self.fail(
                                    f"{py_path} imports disallowed core module '{node.module}'"
                                )

                hex_matches = HEX_LITERAL_RE.findall(source)
                self.assertEqual(
                    hex_matches,
                    [],
                    f"{py_path} must not hard-code hex colours: {hex_matches}",
                )

            for ts_path in list(agent_dir.rglob("*.ts")) + list(agent_dir.rglob("*.tsx")):
                content = ts_path.read_text(encoding="utf-8")
                hex_matches = HEX_LITERAL_RE.findall(content)
                self.assertEqual(
                    hex_matches,
                    [],
                    f"{ts_path} must not hard-code hex colours: {hex_matches}",
                )

    def test_manifest_rejects_layout_overrides_and_bad_colours(self) -> None:
        base = {
            "id": "demo",
            "name": "Demo",
            "tagline": "Helpful test agent",
            "accent": "#0f766e",
            "gradient": ["#0f766e", "#14b8a6"],
            "orb": "radial-gradient(circle, #99f6e4, #0f766e)",
            "systemPrompt": "Inline test prompt",
            "languages": ["en"],
        }

        # Valid manifest succeeds
        valid = AgentManifest.model_validate(base)
        self.assertEqual(valid.accent, "#0f766e")

        # Forbidden layout/CSS override fields fail clearly
        for forbidden_key in ("css", "layout", "fontSize", "component"):
            bad = {**base, forbidden_key: "override"}
            with self.assertRaises(Exception) as ctx:
                AgentManifest.model_validate(bad)
            self.assertIn("only customize text and colours", str(ctx.exception))

        # Failing white contrast (< 4.5:1) is rejected
        with self.assertRaises(Exception) as low_cr:
            AgentManifest.model_validate({**base, "accent": "#10b981"})
        self.assertIn("4.5:1", str(low_cr.exception))

        # Too dark on #05050a background is rejected
        with self.assertRaises(Exception) as too_dark:
            AgentManifest.model_validate({**base, "accent": "#09090b"})
        self.assertIn("too dark", str(too_dark.exception))

        # Too light for dark UI is rejected
        with self.assertRaises(Exception) as too_light:
            AgentManifest.model_validate({**base, "gradient": ["#0f766e", "#f8fafc"]})
        self.assertIn("too light", str(too_light.exception))

    def test_colour_similarity_warns_for_hub_and_existing_agents(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            agents_dir = Path(tmp)

            # Specialized agent mimicking Hub indigo-to-mint should warn
            mimic_dir = agents_dir / "hub_mimic"
            mimic_dir.mkdir()
            (mimic_dir / "prompt.md").write_text("Mimic prompt.", encoding="utf-8")
            (mimic_dir / "manifest.json").write_text(
                json.dumps(
                    {
                        "id": "hub_mimic",
                        "name": "Mimic",
                        "tagline": "Too close to hub",
                        "accent": "#6131df",
                        "gradient": ["#6131df", "#36d69e"],
                        "orb": "radial-gradient(circle, #a78bfa, #6131df)",
                        "systemPrompt": "prompt.md",
                        "languages": ["en"],
                    }
                ),
                encoding="utf-8",
            )

            # Second agent very close to the first triggers duplicate palette warning too
            peer_dir = agents_dir / "peer_clone"
            peer_dir.mkdir()
            (peer_dir / "prompt.md").write_text("Clone prompt.", encoding="utf-8")
            (peer_dir / "manifest.json").write_text(
                json.dumps(
                    {
                        "id": "peer_clone",
                        "name": "Clone",
                        "tagline": "Too close to peer",
                        "accent": "#6032de",
                        "gradient": ["#6032de", "#37d59f"],
                        "orb": "radial-gradient(circle, #a78bfa, #6032de)",
                        "systemPrompt": "prompt.md",
                        "languages": ["en"],
                    }
                ),
                encoding="utf-8",
            )

            with self.assertLogs("apps.api.registry", level="WARNING") as logs:
                scan_agents(agents_dir)

            joined = "\n".join(logs.output)
            self.assertIn("Hub indigo-to-mint gradient", joined)
            self.assertIn("very similar to 'hub_mimic'", joined)

    def test_template_and_new_agent_scaffold(self) -> None:
        template_dir = DEFAULT_AGENTS_DIR / "_template"
        self.assertTrue((template_dir / "manifest.json").is_file())
        self.assertTrue((template_dir / "prompt.md").is_file())

        # _template must be ignored by registry scans (only real agents returned)
        loaded_ids = {agent.id for agent in scan_agents(DEFAULT_AGENTS_DIR)}
        self.assertNotIn("_template", loaded_ids)

        with tempfile.TemporaryDirectory() as tmp:
            agents_dir = Path(tmp)
            # Copy template into temp root so scaffold uses it directly
            tmp_template = agents_dir / "_template"
            tmp_template.mkdir()
            for filename in ("manifest.json", "prompt.md"):
                (tmp_template / filename).write_text(
                    (template_dir / filename).read_text(encoding="utf-8"),
                    encoding="utf-8",
                )

            created_dir, _warnings = create_agent_scaffold(
                agent_id="coach",
                name="Speech Coach",
                tagline="Daily warm speaking practice",
                accent="#be185d",
                gradient=["#be185d", "#ec4899"],
                languages=["en", "hi"],
                voice_rate=1.08,
                voice_pitch=1.15,
                preferred_voice="Swara",
                mic_variant="waveform",
                agents_dir=agents_dir,
            )
            self.assertTrue((created_dir / "manifest.json").is_file())
            self.assertTrue((created_dir / "prompt.md").is_file())
            loaded = scan_agents(agents_dir)
            self.assertEqual([item.id for item in loaded], ["coach"])
            self.assertIsNotNone(loaded[0].voice)
            self.assertEqual(loaded[0].voice.rate, 1.08)
            self.assertEqual(loaded[0].voice.pitch, 1.15)
            self.assertEqual(loaded[0].voice.preferredVoice, "Swara")
            self.assertEqual(loaded[0].voice.micVariant, "waveform")

            with self.assertRaises(Exception):
                AgentManifest.model_validate(
                    {
                        **loaded[0].model_dump(),
                        "voice": {"rate": 5.0, "pitch": 0.2},
                    }
                )

    def test_shared_voice_preamble_prepended_on_llm_calls(self) -> None:
        combined = build_system_prompt("You help organize recipes.")
        self.assertTrue(combined.startswith(SHARED_VOICE_PREAMBLE.strip()))
        self.assertIn("You help organize recipes.", combined)
        self.assertTrue(combined.endswith(UNTRUSTED_DATA_RULE.strip()))

        captured_configs = []

        class _FakeModels:
            def generate_content_stream(self, *, model, contents, config):
                captured_configs.append(config)
                return [
                    SimpleNamespace(
                        text="I can help with that right now.",
                        candidates=[],
                    )
                ]

        fake_client = SimpleNamespace(models=_FakeModels())
        with (
            patch(
                "core.llm_client._get_configured_credentials",
                return_value=("AIza-test-key", "gemini-2.5-flash", "gemini-2.5-flash"),
            ),
            patch("core.llm_client.genai.Client", return_value=fake_client),
        ):
            events = list(
                stream_chat_with_status(
                    system_prompt="You are a cooking guide.",
                    history=[],
                    user_message="Hi",
                )
            )

        self.assertIn(("delta", "I can help with that right now."), events)
        self.assertEqual(len(captured_configs), 1)
        sent_instruction = captured_configs[0].system_instruction
        self.assertIn(SHARED_VOICE_PREAMBLE.strip(), sent_instruction)
        self.assertIn("You are a cooking guide.", sent_instruction)


if __name__ == "__main__":
    unittest.main()
