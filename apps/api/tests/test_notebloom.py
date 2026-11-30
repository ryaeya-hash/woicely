"""NoteBloom persistence, validation, authentication scoping and AI integration."""

import tempfile
import os
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from apps.api.auth import get_current_user, register
from apps.api.main import create_app
from apps.api.notebloom import NoteInput, OrganiseInput, clean_diagram_specs, create_note, delete_note, list_notes, organise, update_note
from apps.api.schemas import RegisterRequest
from core import database
from core.config import get_settings


class NoteBloomTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.previous_secret = os.environ.get("JWT_SECRET")
        os.environ["JWT_SECRET"] = "test-notebloom-secret-key-for-tests"
        get_settings.cache_clear()
        self.app = create_app()
        self.engine = create_engine(f"sqlite:///{Path(self.tmp.name) / 'notes.db'}", connect_args={"check_same_thread": False})
        database.Base.metadata.create_all(bind=self.engine)
        self.sessions = sessionmaker(bind=self.engine, autoflush=False, autocommit=False)

    def tearDown(self):
        database.Base.metadata.drop_all(bind=self.engine)
        self.engine.dispose()
        self.tmp.cleanup()
        if self.previous_secret is None:
            os.environ.pop("JWT_SECRET", None)
        else:
            os.environ["JWT_SECRET"] = self.previous_secret
        get_settings.cache_clear()

    def user(self, db, name, email):
        token = register(RegisterRequest(name=name, email=email, password="password123"), db=db)
        from fastapi.security import HTTPAuthorizationCredentials
        return get_current_user(HTTPAuthorizationCredentials(scheme="Bearer", credentials=token.access_token), db=db)

    def test_note_crud_theme_style_diagrams_and_account_isolation(self):
        with self.sessions() as db:
            alice = self.user(db, "Alice", "alice-note@example.com")
            bob = self.user(db, "Bob", "bob-note@example.com")
            payload = NoteInput(title="Transformers", content="Magnetic flux", theme="lavender", handwriting="cursive", diagrams=[{"kind": "transformer", "label": "Transformer"}])
            note = create_note(payload, user_id=alice.id, db=db)
            self.assertEqual(note["diagrams"][0]["kind"], "transformer")
            self.assertEqual(list_notes(q="flux", user_id=alice.id, db=db)[0]["id"], note["id"])
            self.assertEqual(list_notes(q="", user_id=bob.id, db=db), [])
            changed = update_note(note["id"], NoteInput(title="Updated", content="Edited", theme="sage", handwriting="rounded"), user_id=alice.id, db=db)
            self.assertEqual(changed["theme"], "sage")
            with self.assertRaises(HTTPException) as missing:
                update_note(note["id"], payload, user_id=bob.id, db=db)
            self.assertEqual(missing.exception.status_code, 404)
            with self.assertRaises(HTTPException):
                create_note(NoteInput(theme="unknown"), user_id=alice.id, db=db)
            self.assertEqual(delete_note(note["id"], user_id=alice.id, db=db).status_code, 204)

    def test_ai_organisation_uses_shared_llm_client(self):
        response = '{"title":"Study","content":"## Summary\\n\\n- Magnetic flux links two coils.","concepts":[{"name":"Transformer","kind":"transformer"}],"diagrams":[{"title":"Transformer","kind":"transformer","nodes":[{"id":"primary","label":"Primary winding","x":20,"y":50},{"id":"core","label":"Magnetic core","x":50,"y":50},{"id":"secondary","label":"Secondary winding","x":80,"y":50}],"edges":[{"from":"primary","to":"core","label":"flux"},{"from":"core","to":"secondary","label":"flux"}]}]}'
        with patch("apps.api.notebloom.get_settings", return_value=type("Settings", (), {"gemini_api_key": "configured"})()), patch("apps.api.notebloom.llm_client.stream_chat_reply", return_value=iter([response])) as call:
            result = organise(OrganiseInput(text="raw lecture"), user_id=1)
        self.assertIn("## Summary", result["content"])
        self.assertEqual(call.call_args.args[-1], "raw lecture")
        self.assertEqual(len(result["diagrams"]), 1)
        self.assertEqual(result["diagrams"][0]["nodes"][1]["label"], "Magnetic core")

    def test_invalid_ai_diagram_edges_are_discarded(self):
        invalid = [{"title": "Bad graph", "kind": "general", "nodes": [
            {"id": "a", "label": "A", "x": 20, "y": 50},
            {"id": "b", "label": "B", "x": 80, "y": 50}],
            "edges": [{"from": "a", "to": "missing"}]}]
        self.assertEqual(clean_diagram_specs(invalid), [])

    def test_local_organizer_works_without_gemini_and_suggests_known_diagrams(self):
        with patch("apps.api.notebloom.get_settings", return_value=type("Settings", (), {"gemini_api_key": ""})()), patch("apps.api.notebloom.llm_client.stream_chat_reply") as call:
            result = organise(OrganiseInput(text="A transformer uses primary and secondary windings. Magnetic flux links both coils."), user_id=1)
        self.assertEqual(result["engine"], "local")
        self.assertIn("Transformer", [concept["name"] for concept in result["concepts"]])
        self.assertIn("## Summary", result["content"])
        self.assertIn("- ", result["content"])
        self.assertLessEqual(result["content"].count("transformer"), 2)
        call.assert_not_called()


if __name__ == "__main__":
    unittest.main()
