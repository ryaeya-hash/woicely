"""Tests for streaming /chat, mocked Gemini calls, and per-user conversation isolation."""

import json
import os
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from fastapi import HTTPException
from fastapi.responses import StreamingResponse
from fastapi.security import HTTPAuthorizationCredentials
from pydantic import ValidationError
from sqlalchemy import create_engine, inspect
from sqlalchemy.orm import sessionmaker

from apps.api.auth import get_current_user, register
from apps.api import chat as chat_module
from apps.api.chat import (
    RATE_LIMIT_MAX_REQUESTS,
    chat_with_agent,
    delete_conversation,
    get_conversation,
    list_conversations,
    reset_rate_limits,
)
from apps.api.main import create_app
from apps.api.models import Conversation, Message
from apps.api.schemas import ChatRequest, RegisterRequest
from core import llm_client
from core.config import get_settings
from core.database import Base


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


class ChatEndpointTests(unittest.TestCase):
    """Verify chat streaming, history, validation, rate limits, and user isolation."""

    def setUp(self) -> None:
        reset_rate_limits()
        self._temp_dir = tempfile.TemporaryDirectory()
        self._db_path = Path(self._temp_dir.name) / "chat_test.db"

        self._prev_jwt_secret = os.environ.get("JWT_SECRET")
        self._prev_gemini_key = os.environ.get("GEMINI_API_KEY")
        self._prev_gemini_model = os.environ.get("GEMINI_MODEL")
        self._prev_fallback_model = os.environ.get("GEMINI_FALLBACK_MODEL")
        os.environ["JWT_SECRET"] = "test-secret-key-for-chat-unit-tests"
        os.environ["GEMINI_API_KEY"] = ""
        os.environ["GEMINI_MODEL"] = "gemini-2.5-flash"
        os.environ["GEMINI_FALLBACK_MODEL"] = ""
        get_settings.cache_clear()

        self.engine = create_engine(
            f"sqlite:///{self._db_path}",
            connect_args={"check_same_thread": False},
        )
        Base.metadata.create_all(bind=self.engine)
        self.SessionLocal = sessionmaker(
            autocommit=False,
            autoflush=False,
            bind=self.engine,
        )
        self.app = create_app()
        self.fake_request = SimpleNamespace(app=self.app)

    def tearDown(self) -> None:
        reset_rate_limits()
        Base.metadata.drop_all(bind=self.engine)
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

        if self._prev_fallback_model is None:
            os.environ.pop("GEMINI_FALLBACK_MODEL", None)
        else:
            os.environ["GEMINI_FALLBACK_MODEL"] = self._prev_fallback_model

        get_settings.cache_clear()

    def _run_chat_stream(
        self,
        db,
        user,
        payload: ChatRequest,
    ) -> tuple[StreamingResponse, list[tuple[str, dict]]]:
        """Call chat_with_agent and capture SSE events synchronously."""
        captured: list[str] = []
        original_stream_fn = chat_module.stream_chat_events

        def capturing_stream(**kwargs):
            chunks = list(original_stream_fn(**kwargs))
            captured.extend(chunks)
            return iter(chunks)

        with patch.object(chat_module, "stream_chat_events", side_effect=capturing_stream):
            response = chat_with_agent(
                payload,
                request=self.fake_request,
                current_user=user,
                db=db,
            )

        return response, _parse_sse_events(captured)

    def _create_user(self, db, name: str, email: str):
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

    def test_routes_schema_and_auth_required(self) -> None:
        paths = set(self.app.openapi()["paths"].keys())
        self.assertIn("/health/llm", paths)
        self.assertIn("/chat", paths)
        self.assertIn("/conversations", paths)
        self.assertIn("/conversations/{conversation_id}", paths)

        inspector = inspect(self.engine)
        tables = set(inspector.get_table_names())
        self.assertTrue({"users", "conversations", "messages"}.issubset(tables))
        self.assertIn("user_id", {c["name"] for c in inspector.get_columns("conversations")})
        self.assertIn("user_id", {c["name"] for c in inspector.get_columns("messages")})

        with self.SessionLocal() as db:
            with self.assertRaises(HTTPException) as ctx:
                get_current_user(credentials=None, db=db)
            self.assertEqual(ctx.exception.status_code, 401)

    def test_missing_api_key_returns_friendly_error(self) -> None:
        with self.assertRaises(llm_client.LLMClientError) as ctx:
            list(llm_client.stream_chat_reply("System prompt", [], "Hello"))
        self.assertIn("GEMINI_API_KEY", str(ctx.exception))

    def test_streaming_chat_history_system_prompt_and_persistence(self) -> None:
        captured_calls: list[dict] = []

        def fake_stream(system_prompt: str, history: list[dict[str, str]], user_message: str, **_kwargs):
            captured_calls.append(
                {
                    "system_prompt": system_prompt,
                    "history": list(history),
                    "user_message": user_message,
                }
            )
            yield ("delta", "Hello ")
            yield ("delta", "from Echo!")

        with self.SessionLocal() as db:
            user = self._create_user(db, "User One", "one@example.com")

            with patch.object(llm_client, "stream_chat_with_status", side_effect=fake_stream):
                response, events = self._run_chat_stream(
                    db,
                    user,
                    ChatRequest(agent_id="echo", message="First question here"),
                )
            self.assertEqual(response.media_type, "text/event-stream")

            event_names = [name for name, _ in events]
            self.assertEqual(event_names, ["delta", "delta", "done"])
            self.assertEqual(events[0][1]["text"], "Hello ")
            self.assertEqual(events[1][1]["text"], "from Echo!")

            conv_id = events[2][1]["conversation"]["id"]
            self.assertEqual(events[2][1]["conversation"]["title"], "First question here")
            self.assertIn("You are Woicly", captured_calls[0]["system_prompt"])
            self.assertIn("/app/agents/notes", captured_calls[0]["system_prompt"])
            self.assertIn("/app/agents/vyapar", captured_calls[0]["system_prompt"])
            self.assertIn("/app/agents/translator", captured_calls[0]["system_prompt"])
            self.assertEqual(captured_calls[0]["history"], [])

            # Follow-up message includes prior messages in history.
            with patch.object(llm_client, "stream_chat_with_status", side_effect=fake_stream):
                _, events_2 = self._run_chat_stream(
                    db,
                    user,
                    ChatRequest(
                        agent_id="echo",
                        conversation_id=conv_id,
                        message="Second follow up",
                    ),
                )

            self.assertEqual(events_2[0][0], "meta")
            self.assertEqual(
                captured_calls[1]["history"],
                [
                    {"role": "user", "content": "First question here"},
                    {"role": "assistant", "content": "Hello from Echo!"},
                ],
            )

            detail = get_conversation(conv_id, request=self.fake_request, current_user=user, db=db)
            self.assertEqual(len(detail.messages), 4)
            self.assertEqual(
                [m.content for m in detail.messages],
                [
                    "First question here",
                    "Hello from Echo!",
                    "Second follow up",
                    "Hello from Echo!",
                ],
            )

    def test_user_cannot_read_list_or_delete_other_users_conversations(self) -> None:
        def fake_stream(system_prompt: str, history: list[dict[str, str]], user_message: str, **_kwargs):
            yield ("delta", "Private reply")

        with self.SessionLocal() as db:
            alice = self._create_user(db, "Alice", "alice@example.com")
            bob = self._create_user(db, "Bob", "bob@example.com")

            with patch.object(llm_client, "stream_chat_with_status", side_effect=fake_stream):
                _, events = self._run_chat_stream(
                    db,
                    alice,
                    ChatRequest(agent_id="echo", message="Alice secret message"),
                )
            alice_conv_id = events[-1][1]["conversation"]["id"]

            # Bob cannot list Alice's conversation.
            bob_list = list_conversations(agent_id="echo", current_user=bob, db=db)
            self.assertEqual(bob_list, [])

            # Bob cannot read Alice's conversation.
            with self.assertRaises(HTTPException) as read_ctx:
                get_conversation(alice_conv_id, request=self.fake_request, current_user=bob, db=db)
            self.assertEqual(read_ctx.exception.status_code, 404)

            # Bob cannot append to Alice's conversation.
            with self.assertRaises(HTTPException) as chat_ctx:
                chat_with_agent(
                    ChatRequest(
                        agent_id="echo",
                        conversation_id=alice_conv_id,
                        message="Hijack attempt",
                    ),
                    request=self.fake_request,
                    current_user=bob,
                    db=db,
                )
            self.assertEqual(chat_ctx.exception.status_code, 404)

            # Bob cannot delete Alice's conversation.
            with self.assertRaises(HTTPException) as del_ctx:
                delete_conversation(alice_conv_id, current_user=bob, db=db)
            self.assertEqual(del_ctx.exception.status_code, 404)

            # Alice's conversation is still intact and she can read and delete it.
            alice_detail = get_conversation(alice_conv_id, request=self.fake_request, current_user=alice, db=db)
            self.assertEqual(len(alice_detail.messages), 2)

            del_res = delete_conversation(alice_conv_id, current_user=alice, db=db)
            self.assertEqual(del_res.status_code, 204)
            self.assertEqual(
                db.query(Conversation).filter(Conversation.id == alice_conv_id).first(),
                None,
            )
            self.assertEqual(
                db.query(Message).filter(Message.conversation_id == alice_conv_id).all(),
                [],
            )

    def test_validation_error_event_and_rate_limit(self) -> None:
        with self.assertRaises(ValidationError):
            ChatRequest(agent_id="echo", message="   ")

        with self.assertRaises(ValidationError):
            ChatRequest(agent_id="echo", message="x" * 2001)

        def failing_stream(system_prompt: str, history: list[dict[str, str]], user_message: str, **_kwargs):
            raise llm_client.LLMClientError("Rate limit reached on Gemini.")
            yield ""

        with self.SessionLocal() as db:
            user = self._create_user(db, "Rate User", "rate@example.com")

            # Missing agent returns 404.
            with self.assertRaises(HTTPException) as agent_ctx:
                chat_with_agent(
                    ChatRequest(agent_id="unknown_agent", message="Hi"),
                    request=self.fake_request,
                    current_user=user,
                    db=db,
                )
            self.assertEqual(agent_ctx.exception.status_code, 404)

            # LLM failure emits SSE error and leaves no broken conversation behind.
            with patch.object(llm_client, "stream_chat_with_status", side_effect=failing_stream):
                _, events = self._run_chat_stream(
                    db,
                    user,
                    ChatRequest(agent_id="echo", message="Test failure"),
                )
            self.assertEqual(events, [("error", {"detail": "Rate limit reached on Gemini."})])
            self.assertEqual(list_conversations(agent_id="echo", current_user=user, db=db), [])

            # Per-user rate limit blocks after RATE_LIMIT_MAX_REQUESTS.
            reset_rate_limits()
            with patch.object(
                llm_client,
                "stream_chat_with_status",
                side_effect=lambda *args, **kwargs: iter([("delta", "ok")]),
            ):
                for _ in range(RATE_LIMIT_MAX_REQUESTS):
                    chat_with_agent(
                        ChatRequest(agent_id="echo", message="ping"),
                        request=self.fake_request,
                        current_user=user,
                        db=db,
                    )

                with self.assertRaises(HTTPException) as limit_ctx:
                    chat_with_agent(
                        ChatRequest(agent_id="echo", message="one too many"),
                        request=self.fake_request,
                        current_user=user,
                        db=db,
                    )
                self.assertEqual(limit_ctx.exception.status_code, 429)

    def test_llm_error_mapping_logging_and_health_endpoint(self) -> None:
        from google.genai import errors as genai_errors

        os.environ["GEMINI_API_KEY"] = "AIzaTestFakeSecretKey123456789"
        get_settings.cache_clear()

        cases = [
            (
                genai_errors.ClientError(
                    400,
                    {
                        "error": {
                            "code": 400,
                            "status": "INVALID_ARGUMENT",
                            "message": "API key not valid. key=AIzaTestFakeSecretKey123456789",
                        }
                    },
                ),
                "invalid",
            ),
            (
                genai_errors.ClientError(
                    404,
                    {
                        "error": {
                            "code": 404,
                            "status": "NOT_FOUND",
                            "message": "models/bad-model is not found",
                        }
                    },
                ),
                "not found",
            ),
            (
                genai_errors.ClientError(
                    429,
                    {
                        "error": {
                            "code": 429,
                            "status": "RESOURCE_EXHAUSTED",
                            "message": "Quota exceeded",
                        }
                    },
                ),
                "very busy right now",
            ),
            (
                ConnectionError("DNS lookup failed"),
                "Network failure",
            ),
        ]

        for raw_exc, expected_phrase in cases:
            with (
                patch("core.llm_client.genai.Client") as mock_client_cls,
                patch("core.llm_client.time.sleep"),
            ):
                mock_client_cls.return_value.models.generate_content_stream.side_effect = raw_exc
                with self.assertLogs("core.llm_client", level="ERROR") as logs:
                    with self.assertRaises(llm_client.LLMClientError) as err_ctx:
                        list(llm_client.stream_chat_reply("sys", [], "hi"))

                self.assertIn(expected_phrase.lower(), str(err_ctx.exception).lower())
                joined_logs = "\n".join(logs.output)
                self.assertIn(type(raw_exc).__name__, joined_logs)
                self.assertNotIn("AIzaTestFakeSecretKey123456789", joined_logs)

        health_route = next(
            route
            for route in self.app.routes
            if getattr(route, "path", None) == "/health/llm"
        )
        with self.SessionLocal() as db:
            user = self._create_user(db, "Health User", "health@example.com")

            with patch("core.llm_client.genai.Client") as mock_client_cls:
                mock_client_cls.return_value.models.generate_content.return_value = SimpleNamespace(text="OK")
                ok_res = health_route.endpoint(_current_user=user)
                self.assertEqual(ok_res.status, "ok")
                self.assertNotIn("AIzaTestFakeSecretKey123456789", ok_res.model_dump_json())

            with patch("core.llm_client.genai.Client") as mock_client_cls:
                mock_client_cls.return_value.models.generate_content.side_effect = genai_errors.ClientError(
                    404,
                    {
                        "error": {
                            "code": 404,
                            "status": "NOT_FOUND",
                            "message": "Model missing",
                        }
                    },
                )
                with self.assertLogs("core.llm_client", level="ERROR"):
                    err_res = health_route.endpoint(_current_user=user)
                self.assertEqual(err_res.status, "error")
                self.assertIn("not found", err_res.detail.lower())
                self.assertNotIn("AIzaTestFakeSecretKey123456789", err_res.model_dump_json())

    def test_retry_after_one_503_succeeds_and_streams_status(self) -> None:
        from google.genai import errors as genai_errors

        os.environ["GEMINI_API_KEY"] = "AIzaTestFakeSecretKey123456789"
        os.environ["GEMINI_MODEL"] = "gemini-2.5-flash"
        get_settings.cache_clear()

        unavailable_503 = genai_errors.ServerError(
            503,
            {"error": {"code": 503, "status": "UNAVAILABLE", "message": "Model overloaded"}},
        )
        call_count = 0

        def fake_generate_stream(*, model, contents, config):
            nonlocal call_count
            call_count += 1
            if call_count == 1:
                raise unavailable_503
            return iter([SimpleNamespace(text="Recovered "), SimpleNamespace(text="reply")])

        with self.SessionLocal() as db:
            user = self._create_user(db, "Retry User", "retry@example.com")
            with (
                patch("core.llm_client.genai.Client") as mock_client_cls,
                patch("core.llm_client.time.sleep") as mock_sleep,
            ):
                mock_client_cls.return_value.models.generate_content_stream.side_effect = (
                    fake_generate_stream
                )
                with self.assertLogs("core.llm_client", level="WARNING") as logs:
                    _, events = self._run_chat_stream(
                        db,
                        user,
                        ChatRequest(agent_id="echo", message="Say hello"),
                    )

            self.assertEqual(call_count, 2)
            mock_sleep.assert_called_once()
            delay = mock_sleep.call_args[0][0]
            self.assertGreaterEqual(delay, 1.0)
            self.assertLessEqual(delay, 1.35)
            self.assertEqual(
                [name for name, _ in events],
                ["status", "delta", "delta", "done"],
            )
            self.assertEqual(events[0][1]["status"], "still working")
            self.assertEqual(events[3][1]["assistant_message"]["content"], "Recovered reply")
            self.assertTrue(any("Retrying Gemini call" in line for line in logs.output))

    def test_fallback_model_succeeds_after_primary_retries_fail(self) -> None:
        from google.genai import errors as genai_errors

        os.environ["GEMINI_API_KEY"] = "AIzaTestFakeSecretKey123456789"
        os.environ["GEMINI_MODEL"] = "gemini-2.5-flash"
        os.environ["GEMINI_FALLBACK_MODEL"] = "gemini-2.5-flash-lite"
        get_settings.cache_clear()

        unavailable_503 = genai_errors.ServerError(
            503,
            {"error": {"code": 503, "status": "UNAVAILABLE", "message": "Overloaded"}},
        )
        models_called: list[str] = []

        def fake_generate_stream(*, model, contents, config):
            models_called.append(model)
            if model == "gemini-2.5-flash":
                raise unavailable_503
            return iter([SimpleNamespace(text="Fallback answer")])

        with (
            patch("core.llm_client.genai.Client") as mock_client_cls,
            patch("core.llm_client.time.sleep") as mock_sleep,
        ):
            mock_client_cls.return_value.models.generate_content_stream.side_effect = (
                fake_generate_stream
            )
            with self.assertLogs("core.llm_client", level="WARNING") as logs:
                items = list(llm_client.stream_chat_with_status("sys", [], "hi"))

        self.assertEqual(
            models_called,
            [
                "gemini-2.5-flash",
                "gemini-2.5-flash",
                "gemini-2.5-flash",
                "gemini-2.5-flash",
                "gemini-2.5-flash-lite",
            ],
        )
        self.assertEqual(mock_sleep.call_count, 3)
        self.assertEqual(
            items,
            [
                ("status", "still working"),
                ("status", "still working"),
                ("status", "still working"),
                ("status", "still working"),
                ("delta", "Fallback answer"),
            ],
        )
        joined_logs = "\n".join(logs.output)
        self.assertIn("Falling back", joined_logs)
        self.assertNotIn("AIzaTestFakeSecretKey123456789", joined_logs)

    def test_total_failure_non_retryable_and_partial_stream_guard(self) -> None:
        from google.genai import errors as genai_errors

        os.environ["GEMINI_API_KEY"] = "AIzaTestFakeSecretKey123456789"
        os.environ["GEMINI_MODEL"] = "gemini-2.5-flash"
        os.environ["GEMINI_FALLBACK_MODEL"] = "gemini-2.5-flash-lite"
        get_settings.cache_clear()

        unavailable_503 = genai_errors.ServerError(
            503,
            {"error": {"code": 503, "status": "UNAVAILABLE", "message": "Overloaded"}},
        )

        # Total failure across primary retries + fallback returns friendly busy message.
        with self.SessionLocal() as db:
            user = self._create_user(db, "Busy User", "busy@example.com")
            with (
                patch("core.llm_client.genai.Client") as mock_client_cls,
                patch("core.llm_client.time.sleep") as mock_sleep,
            ):
                mock_client_cls.return_value.models.generate_content_stream.side_effect = (
                    unavailable_503
                )
                with self.assertLogs("core.llm_client", level="WARNING"):
                    _, events = self._run_chat_stream(
                        db,
                        user,
                        ChatRequest(agent_id="echo", message="Will fail"),
                    )

            self.assertEqual(mock_sleep.call_count, 3)
            self.assertEqual(events[-1][0], "error")
            self.assertEqual(
                events[-1][1]["detail"],
                "Woicly's AI is very busy right now. Please try again in a moment.",
            )

        # Never retry on invalid key or model-not-found.
        for non_retryable in (
            genai_errors.ClientError(
                401,
                {"error": {"code": 401, "status": "UNAUTHENTICATED", "message": "Bad key"}},
            ),
            genai_errors.ClientError(
                404,
                {"error": {"code": 404, "status": "NOT_FOUND", "message": "No model"}},
            ),
        ):
            with (
                patch("core.llm_client.genai.Client") as mock_client_cls,
                patch("core.llm_client.time.sleep") as mock_sleep,
            ):
                mock_client_cls.return_value.models.generate_content_stream.side_effect = (
                    non_retryable
                )
                with self.assertLogs("core.llm_client", level="ERROR"):
                    with self.assertRaises(llm_client.LLMClientError):
                        list(llm_client.stream_chat_reply("sys", [], "hi"))
                self.assertEqual(
                    mock_client_cls.return_value.models.generate_content_stream.call_count,
                    1,
                )
                mock_sleep.assert_not_called()

        # Never retry after partial text has already been yielded.
        def partial_then_503(*, model, contents, config):
            yield SimpleNamespace(text="Partial ")
            raise unavailable_503

        with (
            patch("core.llm_client.genai.Client") as mock_client_cls,
            patch("core.llm_client.time.sleep") as mock_sleep,
        ):
            mock_client_cls.return_value.models.generate_content_stream.side_effect = (
                partial_then_503
            )
            with self.assertLogs("core.llm_client", level="ERROR"):
                gen = llm_client.stream_chat_reply("sys", [], "hi")
                self.assertEqual(next(gen), "Partial ")
                with self.assertRaises(llm_client.LLMClientError):
                    next(gen)
            self.assertEqual(
                mock_client_cls.return_value.models.generate_content_stream.call_count,
                1,
            )
            mock_sleep.assert_not_called()


if __name__ == "__main__":
    unittest.main()
