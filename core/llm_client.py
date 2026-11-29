"""Shared Gemini LLM client. All LLM calls in the repository must go through this module."""

from collections.abc import Iterator
import logging
import random
import re
import time

from google import genai
from google.genai import errors as genai_errors
from google.genai import types

from core.config import get_settings

logger = logging.getLogger(__name__)

MAX_RETRIES = 3
BASE_BACKOFF_SECONDS = 1.0
BUSY_ERROR_MESSAGE = "Woicly's AI is very busy right now. Please try again in a moment."


class LLMClientError(Exception):
    """User-friendly error raised when the Gemini client cannot complete a request."""


def _emit_log(level: int, message: str) -> None:
    """Log safely to core.llm_client and mirror to uvicorn.error when needed."""
    logger.log(level, message)
    uvicorn_logger = logging.getLogger("uvicorn.error")
    if uvicorn_logger.handlers and not logging.getLogger().handlers:
        uvicorn_logger.log(level, message)


def _sanitize_log_message(raw_message: str) -> str:
    """Remove any API key-like tokens before writing to logs."""
    cleaned = re.sub(r"AIza[0-9A-Za-z_-]{8,}", "[REDACTED_KEY]", raw_message)
    cleaned = re.sub(
        r"(key=)[^&\s\"']+",
        r"\1[REDACTED]",
        cleaned,
        flags=re.IGNORECASE,
    )
    return cleaned


def _log_gemini_exception(exc: Exception, model: str) -> None:
    """Log the real exception type, HTTP status, and message without secrets."""
    exc_type = type(exc).__name__
    code = getattr(exc, "code", None)
    status = getattr(exc, "status", None)
    raw_msg = getattr(exc, "message", None) or str(exc)
    safe_msg = _sanitize_log_message(str(raw_msg))

    _emit_log(
        logging.ERROR,
        f"Gemini error (model={model}, type={exc_type}, "
        f"code={code}, status={status}): {safe_msg}",
    )


def _is_retryable_overload(exc: Exception) -> bool:
    """Return True only for transient overload/timeout errors (503, 429, timeout)."""
    exc_type = type(exc).__name__

    if isinstance(exc, genai_errors.APIError):
        code = getattr(exc, "code", None)
        status_upper = str(getattr(exc, "status", "") or "").upper()
        msg_lower = str(getattr(exc, "message", "") or str(exc)).lower()

        # Never retry invalid key or model-not-found errors.
        if (
            code in (401, 403, 404)
            or "PERMISSION_DENIED" in status_upper
            or "UNAUTHENTICATED" in status_upper
            or "NOT_FOUND" in status_upper
            or "api key" in msg_lower
            or "api_key_invalid" in msg_lower
            or ("model" in msg_lower and ("not found" in msg_lower or "not supported" in msg_lower))
        ):
            return False

        return (
            code in (429, 503, 504)
            or "UNAVAILABLE" in status_upper
            or "RESOURCE_EXHAUSTED" in status_upper
            or "DEADLINE_EXCEEDED" in status_upper
            or "quota" in msg_lower
            or "rate limit" in msg_lower
            or "overloaded" in msg_lower
            or "unavailable" in msg_lower
            or "timed out" in msg_lower
        )

    if (
        isinstance(exc, TimeoutError)
        or "Timeout" in exc_type
        or "timed out" in str(exc).lower()
    ):
        return True

    return False


def _map_gemini_error(exc: Exception, model: str, *, after_overload: bool = False) -> LLMClientError:
    """Translate raw SDK or network exceptions into specific, friendly messages."""
    if after_overload and _is_retryable_overload(exc):
        return LLMClientError(BUSY_ERROR_MESSAGE)

    exc_type = type(exc).__name__

    if isinstance(exc, genai_errors.APIError):
        code = getattr(exc, "code", None)
        status_upper = str(getattr(exc, "status", "") or "").upper()
        msg_lower = str(getattr(exc, "message", "") or str(exc)).lower()

        if (
            code in (429, 503, 504)
            or "RESOURCE_EXHAUSTED" in status_upper
            or "UNAVAILABLE" in status_upper
            or "DEADLINE_EXCEEDED" in status_upper
            or "quota" in msg_lower
            or "rate limit" in msg_lower
        ):
            return LLMClientError(BUSY_ERROR_MESSAGE)

        if (
            code in (401, 403)
            or "PERMISSION_DENIED" in status_upper
            or "UNAUTHENTICATED" in status_upper
            or "api key" in msg_lower
            or "api_key_invalid" in msg_lower
        ):
            return LLMClientError(
                "Gemini API key is invalid or unauthorized. Check GEMINI_API_KEY in .env."
            )

        if (
            code == 404
            or "NOT_FOUND" in status_upper
            or ("model" in msg_lower and ("not found" in msg_lower or "not supported" in msg_lower))
        ):
            return LLMClientError(
                f"Gemini model '{model}' was not found or is unsupported. Check GEMINI_MODEL in .env."
            )

        status_label = code or status_upper or "unknown"
        return LLMClientError(
            f"Gemini returned an error ({status_label}). Check the API terminal logs for details."
        )

    if (
        isinstance(exc, (OSError, TimeoutError, ConnectionError))
        or "ConnectError" in exc_type
        or "Timeout" in exc_type
        or "RequestError" in exc_type
        or "Connection" in exc_type
    ):
        return LLMClientError(
            "Network failure while contacting Gemini. Check your internet connection and try again."
        )

    return LLMClientError(
        f"Unexpected error contacting Gemini ({exc_type}). Check the API terminal logs."
    )


def _get_configured_credentials() -> tuple[str, str, str]:
    """Read Gemini key, primary model, and optional fallback model from settings."""
    settings = get_settings()
    api_key = settings.gemini_api_key.strip()
    model = settings.gemini_model.strip() or "gemini-2.5-flash"
    fallback_model = settings.gemini_fallback_model.strip()

    if not api_key:
        _emit_log(logging.ERROR, "Gemini error: GEMINI_API_KEY is missing in .env")
        raise LLMClientError(
            "Gemini API key is missing. Set GEMINI_API_KEY in your .env file."
        )
    return api_key, model, fallback_model


def _build_contents(
    history: list[dict[str, str]],
    user_message: str,
) -> list[types.Content]:
    """Convert stored chat history plus the new user message into Gemini Content items."""
    contents: list[types.Content] = []
    for item in history:
        text = (item.get("content") or "").strip()
        if not text:
            continue
        role = "model" if item.get("role") == "assistant" else "user"
        contents.append(
            types.Content(role=role, parts=[types.Part.from_text(text=text)])
        )

    contents.append(
        types.Content(role="user", parts=[types.Part.from_text(text=user_message)])
    )
    return contents


def _compute_backoff(attempt: int) -> float:
    """Return exponential backoff (1s, 2s, 4s) plus small random jitter."""
    return BASE_BACKOFF_SECONDS * (2**attempt) + random.uniform(0.0, 0.35)


def stream_chat_with_status(
    system_prompt: str,
    history: list[dict[str, str]],
    user_message: str,
) -> Iterator[tuple[str, str]]:
    """Stream ("status", msg) or ("delta", text) events with retries and fallback.

    Retries up to MAX_RETRIES times on 503/429/timeout before any text is emitted.
    If configured, tries GEMINI_FALLBACK_MODEL once after primary retries fail.
    """
    api_key, primary_model, fallback_model = _get_configured_credentials()
    client = genai.Client(api_key=api_key)
    contents = _build_contents(history, user_message)
    config = types.GenerateContentConfig(
        system_instruction=system_prompt.strip() or None,
    )

    last_exc: Exception | None = None
    had_overload = False

    for attempt in range(MAX_RETRIES + 1):
        emitted_text = False
        try:
            stream = client.models.generate_content_stream(
                model=primary_model,
                contents=contents,
                config=config,
            )
            for chunk in stream:
                text = getattr(chunk, "text", None)
                if text:
                    emitted_text = True
                    yield ("delta", text)
            return
        except Exception as exc:
            _log_gemini_exception(exc, primary_model)
            last_exc = exc

            # Never retry after partial text has already been sent to the browser.
            if emitted_text or not _is_retryable_overload(exc):
                raise _map_gemini_error(exc, primary_model) from None

            had_overload = True
            if attempt < MAX_RETRIES:
                delay = _compute_backoff(attempt)
                _emit_log(
                    logging.WARNING,
                    f"Retrying Gemini call (model={primary_model}, "
                    f"attempt={attempt + 1}/{MAX_RETRIES}, wait={delay:.2f}s)",
                )
                yield ("status", "still working")
                time.sleep(delay)

    # Primary model stayed overloaded after all retries; try optional fallback once.
    if fallback_model and fallback_model != primary_model:
        _emit_log(
            logging.WARNING,
            f"Falling back from Gemini model '{primary_model}' to '{fallback_model}'",
        )
        yield ("status", "still working")
        emitted_fallback_text = False
        try:
            fallback_stream = client.models.generate_content_stream(
                model=fallback_model,
                contents=contents,
                config=config,
            )
            for chunk in fallback_stream:
                text = getattr(chunk, "text", None)
                if text:
                    emitted_fallback_text = True
                    yield ("delta", text)
            return
        except Exception as fallback_exc:
            _log_gemini_exception(fallback_exc, fallback_model)
            if emitted_fallback_text:
                raise _map_gemini_error(
                    fallback_exc, fallback_model, after_overload=True
                ) from None
            raise _map_gemini_error(
                fallback_exc, fallback_model, after_overload=had_overload
            ) from None

    assert last_exc is not None
    raise _map_gemini_error(last_exc, primary_model, after_overload=had_overload) from None


def stream_chat_reply(
    system_prompt: str,
    history: list[dict[str, str]],
    user_message: str,
) -> Iterator[str]:
    """Stream text chunks from Gemini (resilient wrapper over stream_chat_with_status)."""
    for kind, value in stream_chat_with_status(system_prompt, history, user_message):
        if kind == "delta":
            yield value


def check_llm_health() -> tuple[bool, str, str]:
    """Make a minimal Gemini call to verify connectivity and configuration.

    Returns (ok, model, detail_message) without ever exposing the API key.
    """
    settings = get_settings()
    model = settings.gemini_model.strip() or "gemini-2.5-flash"
    try:
        api_key, model, _ = _get_configured_credentials()
        client = genai.Client(api_key=api_key)
        client.models.generate_content(
            model=model,
            contents="Reply with OK.",
            config=types.GenerateContentConfig(max_output_tokens=5),
        )
        return True, model, "Gemini connection is working."
    except LLMClientError as exc:
        return False, model, str(exc)
    except Exception as exc:
        _log_gemini_exception(exc, model)
        mapped = _map_gemini_error(exc, model)
        return False, model, str(mapped)
