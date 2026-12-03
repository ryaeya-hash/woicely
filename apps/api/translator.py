"""Authenticated Fluencia AI assist and safe website text-extraction routes."""

from html import unescape
import ipaddress
import json
import re
import socket
from typing import Literal
from urllib.error import URLError
from urllib.parse import urlparse
from urllib.request import HTTPRedirectHandler, Request, build_opener

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from core.config import get_settings
from core.dependencies import get_current_user_id
from core.llm_client import LLMClientError, stream_chat_reply

router = APIRouter(prefix="/agents/translator", tags=["fluencia-translator"])

MAX_FETCH_BYTES = 250_000
MAX_EXTRACTED_CHARS = 12_000


class GlossaryPair(BaseModel):
    """Single source-to-target glossary rule."""

    source_term: str = Field(min_length=1, max_length=120)
    target_term: str = Field(min_length=1, max_length=120)


class TranslatorAssistRequest(BaseModel):
    """Payload for Gemini-assisted translation, writing polish, rephrase, shorten, or alternatives."""

    mode: Literal["translate", "write", "rephrase", "shorten", "alternatives"] = "translate"
    text: str = Field(min_length=1, max_length=20_000)
    source_lang: str = Field(default="auto", max_length=80)
    target_lang: str = Field(default="English", max_length=80)
    formality: Literal["auto", "formal", "informal"] = "auto"
    writing_style: Literal["standard", "simple", "business", "academic", "casual"] = "standard"
    tone: Literal["neutral", "enthusiastic", "friendly", "confident", "diplomatic"] = "neutral"
    style_rules: list[str] = Field(default_factory=list, max_length=12)
    glossary: list[GlossaryPair] = Field(default_factory=list, max_length=50)


class FetchUrlRequest(BaseModel):
    """Payload for extracting readable website text to translate."""

    url: str = Field(min_length=4, max_length=2000)


def validate_public_http_url(raw_url: str) -> str:
    """Validate an http/https URL and block loopback, private, link-local, or local hosts."""
    trimmed = raw_url.strip()
    if not re.match(r"^https?://", trimmed, flags=re.IGNORECASE):
        trimmed = f"https://{trimmed}"

    parsed = urlparse(trimmed)
    if parsed.scheme.lower() not in {"http", "https"}:
        raise HTTPException(status_code=422, detail="Only http:// and https:// website URLs are supported.")

    hostname = (parsed.hostname or "").strip().lower()
    if not hostname or hostname == "localhost" or hostname.endswith((".local", ".internal", ".localhost")):
        raise HTTPException(status_code=422, detail="Private or local website addresses cannot be fetched.")

    try:
        ip_literal = ipaddress.ip_address(hostname)
    except ValueError:
        ip_literal = None

    if ip_literal is not None:
        if not ip_literal.is_global:
            raise HTTPException(status_code=422, detail="Private or local IP addresses cannot be fetched.")
        return trimmed

    try:
        addr_info = socket.getaddrinfo(hostname, parsed.port or (443 if parsed.scheme == "https" else 80), type=socket.SOCK_STREAM)
    except socket.gaierror as exc:
        raise HTTPException(status_code=422, detail="Could not resolve website hostname.") from exc

    resolved_ips: list[ipaddress.IPv4Address | ipaddress.IPv6Address] = []
    for entry in addr_info:
        sockaddr = entry[4]
        if not sockaddr:
            continue
        raw_ip = str(sockaddr[0]).split("%", 1)[0]
        try:
            ip_obj = ipaddress.ip_address(raw_ip)
            resolved_ips.append(ip_obj)
            if not ip_obj.is_global:
                raise HTTPException(status_code=422, detail="Private or local network destinations are blocked.")
        except ValueError:
            continue

    if not resolved_ips:
        raise HTTPException(status_code=422, detail="Could not resolve a public address for that URL.")
    return trimmed


class _SafeRedirectHandler(HTTPRedirectHandler):
    """Re-validate redirect targets before following HTTP redirects."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):  # type: ignore[override]
        validate_public_http_url(newurl)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def extract_readable_html_text(html_body: str) -> tuple[str, str]:
    """Strip scripts/styles/markup and return (title, readable_text)."""
    title_match = re.search(r"<title[^>]*>(.*?)</title>", html_body, flags=re.IGNORECASE | re.DOTALL)
    title = unescape(re.sub(r"\s+", " ", title_match.group(1))).strip() if title_match else ""

    cleaned = re.sub(r"<(script|style|noscript|svg|template)[^>]*>.*?</\1>", " ", html_body, flags=re.IGNORECASE | re.DOTALL)
    cleaned = re.sub(r"<(?:br|p|div|li|h[1-6]|tr|section|article)\b[^>]*>", "\n", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"<[^>]+>", " ", cleaned)
    cleaned = unescape(cleaned)
    lines = [re.sub(r"[ \t]+", " ", line).strip() for line in cleaned.splitlines()]
    text = "\n".join(line for line in lines if line)
    if len(text) > MAX_EXTRACTED_CHARS:
        text = text[:MAX_EXTRACTED_CHARS].rstrip() + "..."
    return title, text


@router.post("/assist")
def translator_assist(
    payload: TranslatorAssistRequest,
    _user_id: int = Depends(get_current_user_id),
) -> dict:
    """Use Gemini via core.llm_client when available for nuanced translation or editing tools."""
    if not get_settings().gemini_api_key.strip():
        return {"engine": "unavailable"}

    glossary_text = "; ".join(f"{item.source_term} => {item.target_term}" for item in payload.glossary[:30])
    rules_text = "; ".join(payload.style_rules[:10])
    constraints = (
        f"Source language: {payload.source_lang}. Target language: {payload.target_lang}. "
        f"Formality: {payload.formality}. Writing style: {payload.writing_style}. Tone: {payload.tone}. "
        f"Style rules: {rules_text or 'none'}. Glossary: {glossary_text or 'none'}."
    )

    task_instruction = {
        "translate": "Detect the source language if 'auto', translate accurately respecting all constraints, and include 3 short alternative translations and pronunciation if non-Latin script.",
        "write": "Act like DeepL Write: fix grammar, spelling, punctuation, and sentence flow while respecting formality, writing style, tone, and style rules.",
        "rephrase": "Rewrite the supplied text cleanly while preserving meaning, providing 4 distinct natural rephrase variants in alternatives.",
        "shorten": "Shorten the supplied text concisely without losing key meaning, providing 2 concise variants in alternatives.",
        "alternatives": "Provide 4 distinct word/phrase translation or phrasing alternatives for the supplied text in alternatives.",
    }[payload.mode]

    system_prompt = (
        "You are Fluencia's structured translation and editing engine. "
        f"{task_instruction} {constraints} "
        "Return strict JSON only with keys: "
        '{"detected_language": string|null, "result": string, "pronunciation": string|null, "alternatives": string[]}. '
        "Never include markdown fences or extra commentary."
    )

    try:
        raw = "".join(stream_chat_reply(system_prompt, [], payload.text)).strip()
        raw = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw)
        parsed = json.loads(raw)
        if not isinstance(parsed, dict) or not isinstance(parsed.get("result"), str):
            raise ValueError("Invalid JSON payload from model")
        alternatives = [
            str(item).strip()
            for item in (parsed.get("alternatives") or [])[:6]
            if isinstance(item, str) and item.strip()
        ]
        return {
            "engine": "gemini",
            "detected_language": parsed.get("detected_language"),
            "result": parsed["result"].strip(),
            "pronunciation": parsed.get("pronunciation"),
            "alternatives": alternatives,
        }
    except (LLMClientError, ValueError, TypeError):
        return {"engine": "unavailable"}


@router.post("/fetch-url")
def fetch_website_text(
    payload: FetchUrlRequest,
    _user_id: int = Depends(get_current_user_id),
) -> dict:
    """Safely fetch a public webpage and extract readable text for translation."""
    safe_url = validate_public_http_url(payload.url)
    opener = build_opener(_SafeRedirectHandler())
    req = Request(
        safe_url,
        headers={"User-Agent": "WoicelyFluencia/1.0 (+https://localhost)"},
    )
    try:
        with opener.open(req, timeout=6) as resp:
            content_type = str(resp.headers.get("Content-Type", "")).lower()
            if content_type and not any(tok in content_type for tok in ("text/", "html", "xml", "json")):
                raise HTTPException(status_code=422, detail="Target URL did not return readable text content.")
            raw_bytes = resp.read(MAX_FETCH_BYTES)
            charset = resp.headers.get_content_charset() or "utf-8"
            decoded = raw_bytes.decode(charset, errors="replace")
    except HTTPException:
        raise
    except (URLError, OSError, TimeoutError) as exc:
        raise HTTPException(status_code=502, detail="Could not reach that website right now.") from exc

    title, text = extract_readable_html_text(decoded)
    if not text:
        raise HTTPException(status_code=422, detail="No readable text was found on that page.")
    return {"url": safe_url, "title": title, "text": text}
