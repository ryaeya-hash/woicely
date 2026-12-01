"""Unit and integration tests for authentication endpoints and database persistence."""

import os
import tempfile
import unittest
from pathlib import Path

from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials
from pydantic import ValidationError
from sqlalchemy import create_engine, inspect
from sqlalchemy.orm import sessionmaker

from apps.api.auth import get_current_user, login, read_current_user, register
from apps.api.main import create_app
from apps.api.models import User
from apps.api.schemas import LoginRequest, RegisterRequest
from core.config import get_settings
from core.database import Base


class AuthEndpointTests(unittest.TestCase):
    """Verify users table, bcrypt hashing, JWT auth, validation, and /me."""

    def setUp(self) -> None:
        self._temp_dir = tempfile.TemporaryDirectory()
        self._db_path = Path(self._temp_dir.name) / "test.db"

        self._prev_jwt_secret = os.environ.get("JWT_SECRET")
        self._prev_db_url = os.environ.get("DATABASE_URL")
        os.environ["JWT_SECRET"] = "test-secret-key-for-unit-tests-only"
        os.environ["DATABASE_URL"] = f"sqlite:///{self._db_path}"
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

    def tearDown(self) -> None:
        Base.metadata.drop_all(bind=self.engine)
        self.engine.dispose()
        self._temp_dir.cleanup()

        if self._prev_jwt_secret is None:
            os.environ.pop("JWT_SECRET", None)
        else:
            os.environ["JWT_SECRET"] = self._prev_jwt_secret

        if self._prev_db_url is None:
            os.environ.pop("DATABASE_URL", None)
        else:
            os.environ["DATABASE_URL"] = self._prev_db_url

        get_settings.cache_clear()

    def test_app_routes_and_users_schema(self) -> None:
        app = create_app()
        paths = set(app.openapi()["paths"].keys())
        self.assertIn("/health", paths)
        self.assertIn("/auth/register", paths)
        self.assertIn("/auth/login", paths)
        self.assertIn("/me", paths)

        inspector = inspect(self.engine)
        self.assertIn("users", inspector.get_table_names())
        columns = {col["name"] for col in inspector.get_columns("users")}
        self.assertEqual(
            columns,
            {"id", "name", "email", "hashed_password", "created_at"},
        )

    def test_register_login_and_me_flow(self) -> None:
        with self.SessionLocal() as db:
            reg_res = register(
                RegisterRequest(
                    name="Alex Rivera",
                    email="Alex@Example.com",
                    password="password123",
                ),
                db=db,
            )
            self.assertEqual(reg_res.token_type, "bearer")
            self.assertTrue(reg_res.access_token)
            self.assertEqual(reg_res.user.email, "alex@example.com")
            self.assertEqual(reg_res.user.name, "Alex Rivera")

            stored = db.query(User).filter(User.email == "alex@example.com").first()
            self.assertIsNotNone(stored)
            self.assertNotEqual(stored.hashed_password, "password123")
            self.assertTrue(stored.hashed_password.startswith("$2"))

            with self.assertRaises(HTTPException) as dup_ctx:
                register(
                    RegisterRequest(
                        name="Alex Two",
                        email="alex@example.com",
                        password="password123",
                    ),
                    db=db,
                )
            self.assertEqual(dup_ctx.exception.status_code, 409)

            login_res = login(
                LoginRequest(email="alex@example.com", password="password123"),
                db=db,
            )
            self.assertTrue(login_res.access_token)

            current_user = get_current_user(
                credentials=HTTPAuthorizationCredentials(
                    scheme="Bearer",
                    credentials=login_res.access_token,
                ),
                db=db,
            )
            me_res = read_current_user(current_user=current_user)
            self.assertEqual(me_res.email, "alex@example.com")
            self.assertEqual(me_res.name, "Alex Rivera")

    def test_validation_and_unauthorized_cases(self) -> None:
        with self.assertRaises(ValidationError):
            RegisterRequest(name="Alex", email="not-an-email", password="short")

        with self.assertRaises(ValidationError):
            RegisterRequest(name="   ", email="alex@example.com", password="password123")

        with self.assertRaises(ValidationError):
            LoginRequest(email="alex@example.com", password="123")

        with self.SessionLocal() as db:
            with self.assertRaises(HTTPException) as bad_login:
                login(
                    LoginRequest(email="missing@example.com", password="password123"),
                    db=db,
                )
            self.assertEqual(bad_login.exception.status_code, 401)

            with self.assertRaises(HTTPException) as missing_auth:
                get_current_user(credentials=None, db=db)
            self.assertEqual(missing_auth.exception.status_code, 401)

            with self.assertRaises(HTTPException) as bad_token:
                get_current_user(
                    credentials=HTTPAuthorizationCredentials(
                        scheme="Bearer",
                        credentials="invalid.token.here",
                    ),
                    db=db,
                )
            self.assertEqual(bad_token.exception.status_code, 401)

    def test_auth_works_when_jwt_secret_is_unset(self) -> None:
        os.environ["JWT_SECRET"] = ""
        get_settings.cache_clear()
        with self.SessionLocal() as db:
            reg_res = register(
                RegisterRequest(
                    name="No Env User",
                    email="noenv@example.com",
                    password="password123",
                ),
                db=db,
            )
            self.assertTrue(reg_res.access_token)
            current_user = get_current_user(
                credentials=HTTPAuthorizationCredentials(
                    scheme="Bearer",
                    credentials=reg_res.access_token,
                ),
                db=db,
            )
            self.assertEqual(current_user.email, "noenv@example.com")


if __name__ == "__main__":
    unittest.main()
