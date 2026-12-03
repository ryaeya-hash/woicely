"""Tests for Fluencia translator routes: SSRF protection, HTML extraction, and AI assist."""

import json
import unittest
from unittest.mock import patch

from fastapi import HTTPException

from apps.api.main import create_app
from apps.api.translator import (
    TranslatorAssistRequest,
    extract_readable_html_text,
    translator_assist,
    validate_public_http_url,
)


class FluenciaRoutesTests(unittest.TestCase):
    """Verify Fluencia backend assist and safe website fetch endpoints."""

    def test_translator_routes_mounted_on_app(self) -> None:
        app = create_app()
        paths = set(app.openapi()["paths"].keys())
        self.assertIn("/agents/translator/assist", paths)
        self.assertIn("/agents/translator/fetch-url", paths)

    def test_ssrf_blocks_localhost_and_private_ips(self) -> None:
        for bad in (
            "http://localhost:8000/health",
            "http://127.0.0.1/secret",
            "http://169.254.169.254/latest/meta-data",
            "http://10.0.0.1/admin",
            "file:///etc/passwd",
        ):
            with self.assertRaises(HTTPException):
                validate_public_http_url(bad)

    def test_extract_readable_html_text_strips_scripts(self) -> None:
        html = (
            "<html><head><title>Hello &amp; World</title><script>alert(1)</script></head>"
            "<body><h1>Heading</h1><p>Paragraph text.</p></body></html>"
        )
        title, text = extract_readable_html_text(html)
        self.assertEqual(title, "Hello & World")
        self.assertNotIn("alert", text)
        self.assertIn("Heading", text)
        self.assertIn("Paragraph text.", text)

    def test_assist_uses_shared_llm_client_and_returns_structured_json(self) -> None:
        fake_payload = json.dumps(
            {
                "detected_language": "Spanish",
                "result": "Good morning!",
                "pronunciation": None,
                "alternatives": ["Morning!", "Have a great morning!"],
            }
        )
        with patch(
            "apps.api.translator.get_settings",
            return_value=type("Settings", (), {"gemini_api_key": "test-key"})(),
        ), patch(
            "apps.api.translator.stream_chat_reply",
            return_value=iter([fake_payload]),
        ) as mock_llm:
            body = translator_assist(
                TranslatorAssistRequest(
                    mode="translate",
                    text="Buenos días",
                    source_lang="auto",
                    target_lang="English",
                ),
                _user_id=1,
            )
        self.assertEqual(body["engine"], "gemini")
        self.assertEqual(body["detected_language"], "Spanish")
        self.assertEqual(body["result"], "Good morning!")
        self.assertEqual(len(body["alternatives"]), 2)
        mock_llm.assert_called_once()

    def test_assist_returns_unavailable_without_gemini_key(self) -> None:
        with patch(
            "apps.api.translator.get_settings",
            return_value=type("Settings", (), {"gemini_api_key": ""})(),
        ), patch("apps.api.translator.stream_chat_reply") as mock_llm:
            body = translator_assist(
                TranslatorAssistRequest(mode="write", text="teh update"),
                _user_id=1,
            )
        self.assertEqual(body, {"engine": "unavailable"})
        mock_llm.assert_not_called()


if __name__ == "__main__":
    unittest.main()
