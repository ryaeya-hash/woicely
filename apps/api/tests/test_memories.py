"""Tests for per-user persistent AI agent memory and cross-chat recall."""

import os
from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from apps.api.auth import get_current_user, register
from apps.api import chat as chat_module
from apps.api.chat import chat_with_agent, reset_rate_limits
from apps.api.main import create_app
from apps.api.memories import create_memory, delete_memory, list_memories
from apps.api.schemas import ChatRequest, MemoryCreateRequest, MemoryResponse, RegisterRequest
from core import database, llm_client
from core.config import get_settings


class AgentMemoryTests(unittest.TestCase):
    """Verify per-user memory CRUD isolation and system-prompt continuity across chats."""

    def setUp(self) -> None:
        reset_rate_limits()
        self._temp_dir = tempfile.TemporaryDirectory()
        self._db_path = Path(self._temp_dir.name) / "memory_test.db"

        self._prev_secret = os.environ.get("JWT_SECRET")
        os.environ["JWT_SECRET"] = "test-secret-key-for-memory-unit-tests"
        get_settings.cache_clear()

        self.app = create_app()
        self.engine = create_engine(
            f"sqlite:///{self._db_path}",
            connect_args={"check_same_thread": False},
        )
        database.Base.metadata.create_all(bind=self.engine)
        self.SessionLocal = sessionmaker(
            autocommit=False,
            autoflush=False,
            bind=self.engine,
        )
        self.fake_request = SimpleNamespace(app=self.app)

    def tearDown(self) -> None:
        reset_rate_limits()
        database.Base.metadata.drop_all(bind=self.engine)
        self.engine.dispose()
        self._temp_dir.cleanup()

        if self._prev_secret is None:
            os.environ.pop("JWT_SECRET", None)
        else:
            os.environ["JWT_SECRET"] = self._prev_secret
        get_settings.cache_clear()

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

    def test_memory_crud_and_user_isolation(self) -> None:
        with self.SessionLocal() as db:
            alice = self._create_user(db, "Alice", "alice@example.com")
            bob = self._create_user(db, "Bob", "bob@example.com")

            created = create_memory(
                MemoryCreateRequest(agent_id="echo", fact="I use Windows 11 laptop"),
                current_user=alice,
                db=db,
            )
            self.assertEqual(created.agent_id, "echo")
            self.assertEqual(created.fact, "I use Windows 11 laptop")
            self.assertTrue(
                MemoryResponse.model_validate(created)
                .model_dump(mode="json")["created_at"]
                .endswith("Z")
            )

            self.assertEqual(len(list_memories(agent_id="echo", current_user=alice, db=db)), 1)
            self.assertEqual(list_memories(agent_id="echo", current_user=bob, db=db), [])

            with self.assertRaises(HTTPException) as del_ctx:
                delete_memory(created.id, current_user=bob, db=db)
            self.assertEqual(del_ctx.exception.status_code, 404)

            del_res = delete_memory(created.id, current_user=alice, db=db)
            self.assertEqual(del_res.status_code, 204)
            self.assertEqual(list_memories(agent_id="echo", current_user=alice, db=db), [])

    def test_saved_memories_and_prior_chats_inject_into_new_conversation_prompt(self) -> None:
        captured_prompts: list[str] = []

        def fake_stream(system_prompt: str, history: list[dict[str, str]], user_message: str, **_kwargs):
            captured_prompts.append(system_prompt)
            yield ("delta", "Got it, on Windows press Win+PrintScreen.")

        def capturing_stream(**kwargs):
            list(chat_module.stream_chat_events(**kwargs))
            return iter([])

        with self.SessionLocal() as db:
            alice = self._create_user(db, "Alice", "alice@example.com")
            create_memory(
                MemoryCreateRequest(agent_id="echo", fact="Device: Windows 11 laptop"),
                current_user=alice,
                db=db,
            )

            original_stream = chat_module.stream_chat_events

            def run_stream_sync(**kwargs):
                chunks = list(original_stream(**kwargs))
                return iter(chunks)

            with (
                patch.object(llm_client, "stream_chat_with_status", side_effect=fake_stream),
                patch.object(chat_module, "stream_chat_events", side_effect=run_stream_sync),
            ):
                chat_with_agent(
                    ChatRequest(agent_id="echo", conversation_id=None, message="My laptop model is ThinkPad"),
                    request=self.fake_request,
                    current_user=alice,
                    db=db,
                )
                chat_with_agent(
                    ChatRequest(agent_id="echo", conversation_id=None, message="How do I take a screenshot?"),
                    request=self.fake_request,
                    current_user=alice,
                    db=db,
                )

            self.assertEqual(len(captured_prompts), 2)
            # Second conversation (a fresh thread) still receives saved memory + prior thread context.
            self.assertIn("Device: Windows 11 laptop", captured_prompts[1])
            self.assertIn("My laptop model is ThinkPad", captured_prompts[1])
