"""Stage F tests for tool confirmation, atomic execution, expiry, and user isolation."""

from datetime import datetime, timedelta, timezone
import json
import os
from pathlib import Path
import tempfile
import time
from types import SimpleNamespace
import unittest
from unittest.mock import patch

from fastapi import HTTPException
from fastapi.responses import StreamingResponse
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from agents.echo.models import EchoNote
from agents.echo.routes import list_user_notes
from apps.api.actions import cancel_action, confirm_action, get_action
from apps.api.auth import get_current_user, register
from apps.api import chat as chat_module
from apps.api.chat import chat_with_agent, get_conversation, reset_rate_limits
from apps.api.main import create_app
from apps.api.models import PendingAction
from apps.api.schemas import ChatRequest, ConfirmActionRequest, RegisterRequest
from core import database, llm_client
from core.config import get_settings


def _parse_sse_events(raw_chunks: list[str | bytes]) -> list[tuple[str, dict]]:
    """Parse SSE text chunks into (event_name, json_payload) pairs."""
    text = "".join(
        chunk.decode("utf-8") if isinstance(chunk, bytes) else chunk
        for chunk in raw_chunks
    )
    events: list[tuple[str, dict]] = []
    for block in text.strip().split("\n\n"):
        if not block.strip():
            continue
        event_name = "message"
        data_lines: list[str] = []
        for line in block.splitlines():
            if line.startswith("event:"):
                event_name = line[6:].strip()
            elif line.startswith("data:"):
                data_lines.append(line[5:].strip())
        events.append((event_name, json.loads("\n".join(data_lines))))
    return events


class FakeGeminiClient:
    """Mocked google-genai Client driving multi-turn tool and text responses."""

    def __init__(self, turns: list[list[SimpleNamespace]]) -> None:
        self._turns = list(turns)
        self.calls: list[dict] = []
        self.models = SimpleNamespace(
            generate_content_stream=self._generate_content_stream,
            generate_content=self._generate_content,
        )

    def _generate_content_stream(self, *, model, contents, config):
        self.calls.append({"model": model, "contents": contents, "config": config})
        if not self._turns:
            return iter([])
        return iter(self._turns.pop(0))

    def _generate_content(self, *, model, contents, config):
        return SimpleNamespace(text="Saved your note.")


class ToolConfirmationTests(unittest.TestCase):
    """Verify confirm-before-write, cancel, double-confirm safety, expiry, and isolation."""

    def setUp(self) -> None:
        reset_rate_limits()
        self._temp_dir = tempfile.TemporaryDirectory()
        self._db_path = Path(self._temp_dir.name) / "actions_test.db"

        self._prev_jwt_secret = os.environ.get("JWT_SECRET")
        self._prev_gemini_key = os.environ.get("GEMINI_API_KEY")
        self._prev_gemini_model = os.environ.get("GEMINI_MODEL")
        os.environ["JWT_SECRET"] = "test-secret-key-for-actions-tests"
        os.environ["GEMINI_API_KEY"] = "fake-key-for-mocked-gemini"
        os.environ["GEMINI_MODEL"] = "gemini-2.5-flash"
        get_settings.cache_clear()

        self.app = create_app()
        self.engine = create_engine(
            f"sqlite:///{self._db_path}",
            connect_args={"check_same_thread": False},
        )
        database.Base.metadata.create_all(bind=self.engine)
        database.SessionLocal.configure(bind=self.engine)
        self.SessionLocal = sessionmaker(
            autocommit=False,
            autoflush=False,
            bind=self.engine,
        )
        self.fake_request = SimpleNamespace(app=self.app)

    def tearDown(self) -> None:
        reset_rate_limits()
        database.SessionLocal.configure(bind=database.engine)
        database.Base.metadata.drop_all(bind=self.engine)
        self.engine.dispose()
        self._temp_dir.cleanup()

        if self._prev_jwt_secret is None:
            os.environ.pop("JWT_SECRET", None)
        else:
            os.environ["JWT_SECRET"] = self._prev_jwt_secret

        if self._prev_gemini_key is None:
            os.environ.pop("GEMINI_API_KEY", None)
        else:
            os.environ["GEMINI_API_KEY"] = self._prev_gemini_key

        if self._prev_gemini_model is None:
            os.environ.pop("GEMINI_MODEL", None)
        else:
            os.environ["GEMINI_MODEL"] = self._prev_gemini_model

        get_settings.cache_clear()

    def _register_user(self, name: str, email: str):
        with self.SessionLocal() as db:
            reg = register(
                RegisterRequest(name=name, email=email, password="password123"),
                db=db,
            )
            return get_current_user(
                credentials=HTTPAuthorizationCredentials(
                    scheme="Bearer",
                    credentials=reg.access_token,
                ),
                db=db,
            )

    def _run_chat_for_events(self, user, text: str, fake_client: FakeGeminiClient):
        captured: list[str] = []
        original_stream_fn = chat_module.stream_chat_events

        def capturing_stream(**kwargs):
            chunks = list(original_stream_fn(**kwargs))
            captured.extend(chunks)
            return iter(chunks)

        with self.SessionLocal() as db:
            with (
                patch("core.llm_client.genai.Client", return_value=fake_client),
                patch.object(chat_module, "stream_chat_events", side_effect=capturing_stream),
            ):
                response = chat_with_agent(
                    ChatRequest(agent_id="echo", conversation_id=None, message=text),
                    self.fake_request,
                    current_user=user,
                    db=db,
                )
                self.assertIsInstance(response, StreamingResponse)
        return _parse_sse_events(captured)

    def test_write_tool_never_runs_before_confirm_and_cancel_never_runs_it(self) -> None:
        user_a = self._register_user("Alice", "alice@example.com")
        fake_client = FakeGeminiClient(
            turns=[
                [
                    SimpleNamespace(
                        function_calls=[
                            SimpleNamespace(
                                name="save_note",
                                args={"text": "Buy sourdough bread"},
                            )
                        ],
                        text=None,
                    )
                ]
            ]
        )

        events = self._run_chat_for_events(
            user_a,
            "Save a note to buy sourdough bread",
            fake_client,
        )
        pending_events = [payload for name, payload in events if name == "pending_action"]
        self.assertEqual(len(pending_events), 1)
        action_id = pending_events[0]["action"]["id"]
        self.assertEqual(pending_events[0]["action"]["status"], "pending")
        self.assertEqual(pending_events[0]["action"]["title"], "Save note")

        with self.SessionLocal() as db:
            self.assertEqual(db.query(EchoNote).count(), 0)

            res = cancel_action(
                action_id=action_id,
                request=self.fake_request,
                current_user=user_a,
                db=db,
            )
            self.assertEqual(res.action.status, "cancelled")
            self.assertIn("cancelled", res.assistant_message.content.lower())
            self.assertEqual(db.query(EchoNote).count(), 0)

            with self.assertRaises(HTTPException) as ctx:
                confirm_action(
                    action_id=action_id,
                    request=self.fake_request,
                    payload=None,
                    current_user=user_a,
                    db=db,
                )
            self.assertEqual(ctx.exception.status_code, 409)
            self.assertEqual(db.query(EchoNote).count(), 0)

    def test_confirm_runs_tool_exactly_once_even_if_called_twice(self) -> None:
        user_a = self._register_user("Alice", "alice@example.com")
        fake_client = FakeGeminiClient(
            turns=[
                [
                    SimpleNamespace(
                        function_calls=[
                            SimpleNamespace(
                                name="save_note",
                                args={"text": "Call dentist at 4pm"},
                            )
                        ],
                        text=None,
                    )
                ]
            ]
        )

        events = self._run_chat_for_events(user_a, "Save note call dentist", fake_client)
        action_id = events[-1][1]["action"]["id"]

        with self.SessionLocal() as db:
            with patch(
                "core.llm_client.generate_action_followup",
                return_value="Saved your note about calling the dentist.",
            ):
                first = confirm_action(
                    action_id=action_id,
                    request=self.fake_request,
                    payload=ConfirmActionRequest(),
                    current_user=user_a,
                    db=db,
                )
            self.assertEqual(first.action.status, "confirmed")
            self.assertEqual(first.action.result["text"], "Call dentist at 4pm")

            notes = db.query(EchoNote).filter(EchoNote.user_id == user_a.id).all()
            self.assertEqual(len(notes), 1)
            self.assertEqual(notes[0].text, "Call dentist at 4pm")

            with self.assertRaises(HTTPException) as second_ctx:
                confirm_action(
                    action_id=action_id,
                    request=self.fake_request,
                    payload=ConfirmActionRequest(),
                    current_user=user_a,
                    db=db,
                )
            self.assertEqual(second_ctx.exception.status_code, 409)
            self.assertEqual(
                db.query(EchoNote).filter(EchoNote.user_id == user_a.id).count(),
                1,
            )

    def test_user_isolation_for_pending_actions_and_echo_notes(self) -> None:
        user_a = self._register_user("Alice", "alice@example.com")
        user_b = self._register_user("Bob", "bob@example.com")

        fake_client = FakeGeminiClient(
            turns=[
                [
                    SimpleNamespace(
                        function_calls=[
                            SimpleNamespace(
                                name="save_note",
                                args={"text": "Alice private secret"},
                            )
                        ],
                        text=None,
                    )
                ]
            ]
        )
        events = self._run_chat_for_events(user_a, "Remember my secret", fake_client)
        action_id = events[-1][1]["action"]["id"]

        with self.SessionLocal() as db:
            with self.assertRaises(HTTPException) as get_ctx:
                get_action(action_id, self.fake_request, current_user=user_b, db=db)
            self.assertEqual(get_ctx.exception.status_code, 404)

            with self.assertRaises(HTTPException) as confirm_ctx:
                confirm_action(
                    action_id,
                    self.fake_request,
                    payload=None,
                    current_user=user_b,
                    db=db,
                )
            self.assertEqual(confirm_ctx.exception.status_code, 404)

            with self.assertRaises(HTTPException) as cancel_ctx:
                cancel_action(action_id, self.fake_request, current_user=user_b, db=db)
            self.assertEqual(cancel_ctx.exception.status_code, 404)

            with patch(
                "core.llm_client.generate_action_followup",
                return_value="Saved.",
            ):
                confirm_action(
                    action_id,
                    self.fake_request,
                    payload=None,
                    current_user=user_a,
                    db=db,
                )

            alice_notes = list_user_notes(limit=20, user_id=user_a.id, db=db)
            bob_notes = list_user_notes(limit=20, user_id=user_b.id, db=db)
            self.assertEqual([n.text for n in alice_notes], ["Alice private secret"])
            self.assertEqual(bob_notes, [])

    def test_invalid_edited_arguments_are_rejected_and_valid_edits_succeed(self) -> None:
        user_a = self._register_user("Alice", "alice@example.com")
        fake_client = FakeGeminiClient(
            turns=[
                [
                    SimpleNamespace(
                        function_calls=[
                            SimpleNamespace(
                                name="save_note",
                                args={"text": "Buy milk"},
                            )
                        ],
                        text=None,
                    )
                ]
            ]
        )
        events = self._run_chat_for_events(user_a, "Save buy milk", fake_client)
        action_id = events[-1][1]["action"]["id"]

        with self.SessionLocal() as db:
            with self.assertRaises(HTTPException) as invalid_ctx:
                confirm_action(
                    action_id,
                    self.fake_request,
                    payload=ConfirmActionRequest(arguments={"text": "   "}),
                    current_user=user_a,
                    db=db,
                )
            self.assertEqual(invalid_ctx.exception.status_code, 422)
            self.assertIn("empty", str(invalid_ctx.exception.detail).lower())

            # Action stays pending and nothing was written
            action_row = db.query(PendingAction).filter(PendingAction.id == action_id).first()
            self.assertIsNotNone(action_row)
            self.assertEqual(action_row.status, "pending")
            self.assertEqual(db.query(EchoNote).count(), 0)

            with patch(
                "core.llm_client.generate_action_followup",
                return_value="Saved edited note.",
            ):
                ok_res = confirm_action(
                    action_id,
                    self.fake_request,
                    payload=ConfirmActionRequest(arguments={"text": "Buy oat milk"}),
                    current_user=user_a,
                    db=db,
                )
            self.assertEqual(ok_res.action.status, "confirmed")
            self.assertEqual(ok_res.action.arguments, {"text": "Buy oat milk"})
            saved_notes = list_user_notes(limit=10, user_id=user_a.id, db=db)
            self.assertEqual([n.text for n in saved_notes], ["Buy oat milk"])

    def test_expired_action_cannot_be_confirmed(self) -> None:
        user_a = self._register_user("Alice", "alice@example.com")
        fake_client = FakeGeminiClient(
            turns=[
                [
                    SimpleNamespace(
                        function_calls=[
                            SimpleNamespace(
                                name="save_note",
                                args={"text": "Expired reminder"},
                            )
                        ],
                        text=None,
                    )
                ]
            ]
        )
        events = self._run_chat_for_events(user_a, "Save reminder", fake_client)
        action_id = events[-1][1]["action"]["id"]

        with self.SessionLocal() as db:
            row = db.query(PendingAction).filter(PendingAction.id == action_id).first()
            row.expires_at = datetime.now(timezone.utc) - timedelta(minutes=1)
            db.commit()

            with self.assertRaises(HTTPException) as exp_ctx:
                confirm_action(
                    action_id,
                    self.fake_request,
                    payload=None,
                    current_user=user_a,
                    db=db,
                )
            self.assertEqual(exp_ctx.exception.status_code, 409)
            self.assertIn("expired", str(exp_ctx.exception.detail).lower())

            inspected = get_action(action_id, self.fake_request, current_user=user_a, db=db)
            self.assertEqual(inspected.status, "expired")
            self.assertEqual(db.query(EchoNote).count(), 0)

    def test_read_only_tool_runs_and_returns_result_to_model(self) -> None:
        user_a = self._register_user("Alice", "alice@example.com")
        with self.SessionLocal() as db:
            db.add(EchoNote(user_id=user_a.id, text="Pack passport"))
            db.commit()

        fake_client = FakeGeminiClient(
            turns=[
                [
                    SimpleNamespace(
                        function_calls=[
                            SimpleNamespace(
                                name="list_notes",
                                args={"limit": 5},
                            )
                        ],
                        text=None,
                    )
                ],
                [
                    SimpleNamespace(
                        function_calls=None,
                        text="Your latest note says: Pack passport.",
                    )
                ],
            ]
        )

        events = self._run_chat_for_events(user_a, "What notes did I save?", fake_client)
        event_names = [name for name, _ in events]
        self.assertNotIn("pending_action", event_names)
        self.assertIn("done", event_names)
        done_payload = events[-1][1]
        self.assertEqual(
            done_payload["assistant_message"]["content"],
            "Your latest note says: Pack passport.",
        )
        self.assertEqual(len(fake_client.calls), 2)

        with self.SessionLocal() as db:
            detail = get_conversation(
                done_payload["conversation"]["id"],
                request=self.fake_request,
                current_user=user_a,
                db=db,
            )
            self.assertEqual(detail.pending_actions, [])

    def test_action_confirmable_immediately_and_expires_after_11_minutes_with_kolkata_tz(
        self,
    ) -> None:
        user_a = self._register_user("Alice", "alice@example.com")
        prev_tz = os.environ.get("TZ")
        os.environ["TZ"] = "Asia/Kolkata"
        if hasattr(time, "tzset"):
            time.tzset()

        try:
            current_utc = datetime(2026, 11, 30, 8, 30, 0, tzinfo=timezone.utc)

            fake_client_1 = FakeGeminiClient(
                turns=[
                    [
                        SimpleNamespace(
                            function_calls=[
                                SimpleNamespace(
                                    name="save_note",
                                    args={"text": "Confirm immediately"},
                                )
                            ],
                            text=None,
                        )
                    ]
                ]
            )
            fake_client_2 = FakeGeminiClient(
                turns=[
                    [
                        SimpleNamespace(
                            function_calls=[
                                SimpleNamespace(
                                    name="save_note",
                                    args={"text": "Expires in 11 minutes"},
                                )
                            ],
                            text=None,
                        )
                    ]
                ]
            )

            with patch("apps.api.schemas.utc_now", side_effect=lambda: current_utc):
                events_1 = self._run_chat_for_events(
                    user_a, "Save note confirm right away", fake_client_1
                )
                events_2 = self._run_chat_for_events(
                    user_a, "Save note that will expire", fake_client_2
                )

                action_1_payload = events_1[-1][1]["action"]
                action_2_payload = events_2[-1][1]["action"]

                # SSE JSON timestamps must be ISO-8601 UTC ending with 'Z'.
                self.assertEqual(action_1_payload["status"], "pending")
                self.assertTrue(action_1_payload["created_at"].endswith("Z"))
                self.assertTrue(action_1_payload["expires_at"].endswith("Z"))
                self.assertEqual(action_1_payload["created_at"], "2026-11-30T08:30:00Z")
                self.assertEqual(action_1_payload["expires_at"], "2026-11-30T08:40:00Z")

                with self.SessionLocal() as db:
                    # Confirmable straight away in Asia/Kolkata.
                    with patch(
                        "core.llm_client.generate_action_followup",
                        return_value="Saved immediately.",
                    ):
                        confirmed = confirm_action(
                            action_1_payload["id"],
                            self.fake_request,
                            payload=None,
                            current_user=user_a,
                            db=db,
                        )
                    self.assertEqual(confirmed.action.status, "confirmed")

                    # Action 2 is still pending at t = 0.
                    pending_view = get_action(
                        action_2_payload["id"],
                        self.fake_request,
                        current_user=user_a,
                        db=db,
                    )
                    self.assertEqual(pending_view.status, "pending")
                    pending_json = pending_view.model_dump(mode="json")
                    self.assertTrue(pending_json["expires_at"].endswith("Z"))

                    # Advance mocked clock forward by 11 minutes.
                    current_utc = current_utc + timedelta(minutes=11)

                    with self.assertRaises(HTTPException) as exp_ctx:
                        confirm_action(
                            action_2_payload["id"],
                            self.fake_request,
                            payload=None,
                            current_user=user_a,
                            db=db,
                        )
                    self.assertEqual(exp_ctx.exception.status_code, 409)
                    self.assertIn("expired", str(exp_ctx.exception.detail).lower())

                    expired_view = get_action(
                        action_2_payload["id"],
                        self.fake_request,
                        current_user=user_a,
                        db=db,
                    )
                    self.assertEqual(expired_view.status, "expired")
                    expired_json = expired_view.model_dump(mode="json")
                    self.assertTrue(expired_json["expires_at"].endswith("Z"))
        finally:
            if prev_tz is None:
                os.environ.pop("TZ", None)
            else:
                os.environ["TZ"] = prev_tz
            if hasattr(time, "tzset"):
                time.tzset()
