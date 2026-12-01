"""Tests for agent manifest validation, resilient scanning, and GET /agents."""

import json
import os
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace

from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy import create_engine, inspect
from sqlalchemy.orm import sessionmaker

from apps.api.auth import get_current_user, register
from apps.api.main import create_app
from apps.api.registry import (
    DEFAULT_AGENTS_DIR,
    list_agents,
    load_manifest,
    scan_agents,
)
from apps.api.schemas import RegisterRequest
from core.config import get_settings
from core.database import Base


class AgentRegistryTests(unittest.TestCase):
    """Verify agent manifest validation, error isolation, and /agents endpoint."""

    def test_all_repo_manifests_are_valid(self) -> None:
        manifest_paths = sorted(
            path
            for path in DEFAULT_AGENTS_DIR.glob("*/manifest.json")
            if not path.parent.name.startswith("_")
        )
        self.assertGreaterEqual(len(manifest_paths), 1)

        for manifest_path in manifest_paths:
            manifest = load_manifest(manifest_path)
            self.assertEqual(manifest.id, manifest_path.parent.name)

        loaded = scan_agents(DEFAULT_AGENTS_DIR)
        self.assertEqual(len(loaded), len(manifest_paths))

        loaded_ids = {agent.id for agent in loaded}
        self.assertTrue({"echo", "translator", "todo", "notebloom"}.issubset(loaded_ids))
        self.assertNotIn("nesta", loaded_ids)
        self.assertNotIn("notes", loaded_ids)
        self.assertNotIn("vyapar", loaded_ids)

        # Every agent must have a distinct accent and gradient pair.
        accents = [agent.accent.lower() for agent in loaded]
        gradients = [tuple(c.lower() for c in agent.gradient) for agent in loaded]
        self.assertEqual(len(accents), len(set(accents)))
        self.assertEqual(len(gradients), len(set(gradients)))

        echo = next((agent for agent in loaded if agent.id == "echo"), None)
        self.assertIsNotNone(echo)
        self.assertEqual(echo.name, "Woicly")
        self.assertEqual(echo.mode, "chat")
        self.assertTrue(echo.greeting)
        self.assertLessEqual(len(echo.suggestions), 3)

    def test_greeting_and_suggestions_validation(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            agents_dir = Path(tmp)
            custom_dir = agents_dir / "custom"
            custom_dir.mkdir()
            (custom_dir / "prompt.md").write_text("Custom prompt.", encoding="utf-8")
            (custom_dir / "manifest.json").write_text(
                json.dumps(
                    {
                        "id": "custom",
                        "name": "Custom",
                        "tagline": "Custom greeting and chips",
                        "accent": "#64748b",
                        "gradient": ["#64748b", "#94a3b8"],
                        "orb": "radial-gradient(circle, #cbd5e1, #64748b)",
                        "systemPrompt": "prompt.md",
                        "languages": ["en"],
                        "tools": [],
                        "mode": "chat",
                        "greeting": "Welcome to Custom!",
                        "suggestions": ["One", "Two", "Three"],
                    }
                ),
                encoding="utf-8",
            )
            loaded = scan_agents(agents_dir)
            self.assertEqual(len(loaded), 1)
            self.assertEqual(loaded[0].greeting, "Welcome to Custom!")
            self.assertEqual(loaded[0].suggestions, ["One", "Two", "Three"])

            # More than 3 suggestions should be rejected and skipped.
            too_many_dir = agents_dir / "too_many"
            too_many_dir.mkdir()
            (too_many_dir / "manifest.json").write_text(
                json.dumps(
                    {
                        "id": "too_many",
                        "name": "Too Many",
                        "tagline": "Too many chips",
                        "accent": "#64748b",
                        "gradient": ["#64748b", "#94a3b8"],
                        "orb": "radial-gradient(circle, #cbd5e1, #64748b)",
                        "systemPrompt": "Inline prompt",
                        "languages": ["en"],
                        "tools": [],
                        "mode": "chat",
                        "suggestions": ["1", "2", "3", "4"],
                    }
                ),
                encoding="utf-8",
            )
            with self.assertLogs("apps.api.registry", level="WARNING"):
                loaded_after = scan_agents(agents_dir)
            self.assertEqual([a.id for a in loaded_after], ["custom"])

    def test_broken_manifests_are_skipped_with_warning(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            agents_dir = Path(tmp)

            # Valid agent
            valid_dir = agents_dir / "alpha"
            valid_dir.mkdir()
            (valid_dir / "prompt.md").write_text("Helpful test prompt.", encoding="utf-8")
            (valid_dir / "manifest.json").write_text(
                json.dumps(
                    {
                        "id": "alpha",
                        "name": "Alpha",
                        "tagline": "Valid test agent",
                        "accent": "#64748b",
                        "gradient": ["#64748b", "#94a3b8"],
                        "orb": "radial-gradient(circle, #cbd5e1, #64748b)",
                        "systemPrompt": "prompt.md",
                        "languages": ["en"],
                        "tools": [],
                        "mode": "chat",
                    }
                ),
                encoding="utf-8",
            )

            # Malformed JSON
            bad_json_dir = agents_dir / "bad_json"
            bad_json_dir.mkdir()
            (bad_json_dir / "manifest.json").write_text("{not valid json", encoding="utf-8")

            # Invalid schema (wrong gradient length and invalid mode)
            bad_schema_dir = agents_dir / "bad_schema"
            bad_schema_dir.mkdir()
            (bad_schema_dir / "manifest.json").write_text(
                json.dumps(
                    {
                        "id": "bad_schema",
                        "name": "Broken",
                        "tagline": "Broken gradient and mode",
                        "accent": "#000000",
                        "gradient": ["#000000"],
                        "orb": "radial-gradient(circle, #000, #111)",
                        "systemPrompt": "Inline prompt",
                        "languages": ["en"],
                        "tools": [],
                        "mode": "voice_only",
                    }
                ),
                encoding="utf-8",
            )

            # Missing prompt.md
            missing_prompt_dir = agents_dir / "missing_prompt"
            missing_prompt_dir.mkdir()
            (missing_prompt_dir / "manifest.json").write_text(
                json.dumps(
                    {
                        "id": "missing_prompt",
                        "name": "Missing Prompt",
                        "tagline": "No prompt file",
                        "accent": "#64748b",
                        "gradient": ["#64748b", "#94a3b8"],
                        "orb": "radial-gradient(circle, #cbd5e1, #64748b)",
                        "systemPrompt": "prompt.md",
                        "languages": ["en"],
                        "tools": [],
                        "mode": "custom",
                    }
                ),
                encoding="utf-8",
            )

            with self.assertLogs("apps.api.registry", level="WARNING") as logs:
                loaded = scan_agents(agents_dir)

            self.assertEqual([agent.id for agent in loaded], ["alpha"])
            self.assertEqual(len(logs.output), 3)

    def test_agents_endpoint_requires_auth_and_returns_summary(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            db_path = Path(tmp) / "test.db"
            prev_secret = os.environ.get("JWT_SECRET")
            os.environ["JWT_SECRET"] = "test-secret-key-for-unit-tests-only"
            get_settings.cache_clear()

            engine = create_engine(
                f"sqlite:///{db_path}",
                connect_args={"check_same_thread": False},
            )
            Base.metadata.create_all(bind=engine)
            SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

            try:
                app = create_app()
                self.assertIn("/agents", app.openapi()["paths"])

                with SessionLocal() as db:
                    with self.assertRaises(HTTPException) as unauth_ctx:
                        get_current_user(credentials=None, db=db)
                    self.assertEqual(unauth_ctx.exception.status_code, 401)

                    reg = register(
                        RegisterRequest(
                            name="Alex Rivera",
                            email="alex@example.com",
                            password="password123",
                        ),
                        db=db,
                    )
                    current_user = get_current_user(
                        credentials=HTTPAuthorizationCredentials(
                            scheme="Bearer",
                            credentials=reg.access_token,
                        ),
                        db=db,
                    )

                fake_request = SimpleNamespace(app=app)
                summaries = list_agents(fake_request, _current_user=current_user)
                self.assertGreaterEqual(len(summaries), 1)

                echo = next((item for item in summaries if item.id == "echo"), None)
                self.assertIsNotNone(echo)
                self.assertEqual(
                    set(echo.model_dump().keys()),
                    {
                        "id",
                        "name",
                        "tagline",
                        "accent",
                        "gradient",
                        "orb",
                        "languages",
                        "audienceTag",
                        "greeting",
                        "suggestions",
                        "voice",
                    },
                )

                # Echo declares save_note + list_notes tools and /agents/echo/notes route
                self.assertIn("save_note", app.state.agent_tools.get("echo", {}))
                self.assertIn("list_notes", app.state.agent_tools.get("echo", {}))
                self.assertIn("/agents/echo/notes", app.openapi()["paths"])
                self.assertIn("echo_notes", inspect(engine).get_table_names())
            finally:
                Base.metadata.drop_all(bind=engine)
                engine.dispose()
                if prev_secret is None:
                    os.environ.pop("JWT_SECRET", None)
                else:
                    os.environ["JWT_SECRET"] = prev_secret
                get_settings.cache_clear()

    def test_manifest_listing_missing_tool_is_skipped_with_warning(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            agents_dir = Path(tmp)

            valid_dir = agents_dir / "valid_agent"
            valid_dir.mkdir()
            (valid_dir / "prompt.md").write_text("Valid agent prompt.", encoding="utf-8")
            (valid_dir / "manifest.json").write_text(
                json.dumps(
                    {
                        "id": "valid_agent",
                        "name": "Valid Agent",
                        "tagline": "No tools needed",
                        "accent": "#047857",
                        "gradient": ["#047857", "#10b981"],
                        "orb": "radial-gradient(circle, #6ee7b7, #10b981)",
                        "systemPrompt": "prompt.md",
                        "languages": ["en"],
                        "tools": [],
                        "mode": "chat",
                    }
                ),
                encoding="utf-8",
            )

            broken_dir = agents_dir / "broken_tools"
            broken_dir.mkdir()
            (broken_dir / "prompt.md").write_text("Broken tools prompt.", encoding="utf-8")
            (broken_dir / "manifest.json").write_text(
                json.dumps(
                    {
                        "id": "broken_tools",
                        "name": "Broken Tools",
                        "tagline": "Missing declared tool",
                        "accent": "#dc2626",
                        "gradient": ["#dc2626", "#f97316"],
                        "orb": "radial-gradient(circle, #fca5a5, #ef4444)",
                        "systemPrompt": "prompt.md",
                        "languages": ["en"],
                        "tools": ["does_not_exist"],
                        "mode": "chat",
                    }
                ),
                encoding="utf-8",
            )

            with self.assertLogs("apps.api.registry", level="WARNING") as logs:
                loaded = scan_agents(agents_dir)

            self.assertEqual([agent.id for agent in loaded], ["valid_agent"])
            self.assertTrue(
                any("does_not_exist" in entry for entry in logs.output),
                logs.output,
            )


if __name__ == "__main__":
    unittest.main()
