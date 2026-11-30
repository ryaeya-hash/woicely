"""Pydantic request and response schemas for authentication and user endpoints."""

from datetime import datetime, timezone
from typing import Annotated, Any
from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    PlainSerializer,
    field_validator,
)


def utc_now() -> datetime:
    """Return the current timezone-aware UTC datetime."""
    return datetime.now(timezone.utc)


def ensure_utc(value: datetime) -> datetime:
    """Attach UTC tzinfo to naive datetimes (e.g. from SQLite) or normalize to UTC."""
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def format_utc_iso(value: datetime) -> str:
    """Serialize any datetime as ISO-8601 UTC with a trailing 'Z'."""
    return ensure_utc(value).isoformat().replace("+00:00", "Z")


UTCDatetime = Annotated[
    datetime,
    AfterValidator(ensure_utc),
    PlainSerializer(format_utc_iso, return_type=str, when_used="json"),
]


def _validate_password(value: str) -> str:
    """Enforce minimum 8 characters and bcrypt's 72-byte maximum."""
    if len(value) < 8:
        raise ValueError("Password must be at least 8 characters long.")
    if len(value.encode("utf-8")) > 72:
        raise ValueError("Password must be 72 bytes or fewer.")
    return value


class RegisterRequest(BaseModel):
    """Payload for creating a new user account."""

    name: str = Field(..., min_length=1, max_length=120)
    email: EmailStr
    password: str = Field(..., min_length=8)

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        """Trim whitespace and ensure name is not blank."""
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Name is required.")
        return cleaned

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        """Normalize email addresses to lowercase."""
        return str(value).strip().lower()

    @field_validator("password")
    @classmethod
    def check_password(cls, value: str) -> str:
        """Validate password length constraints."""
        return _validate_password(value)


class LoginRequest(BaseModel):
    """Payload for signing in an existing user."""

    email: EmailStr
    password: str = Field(..., min_length=8)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        """Normalize email addresses to lowercase."""
        return str(value).strip().lower()

    @field_validator("password")
    @classmethod
    def check_password(cls, value: str) -> str:
        """Validate password length constraints."""
        return _validate_password(value)


class UserResponse(BaseModel):
    """Public user representation returned by the API."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    email: EmailStr
    created_at: UTCDatetime


class TokenResponse(BaseModel):
    """JWT access token paired with the authenticated user profile."""

    access_token: str
    token_type: str = "bearer"
    user: UserResponse


MAX_CHAT_MESSAGE_LENGTH = 2000


class ChatRequest(BaseModel):
    """Payload for sending a chat message to an agent."""

    agent_id: str = Field(..., min_length=1, max_length=64)
    conversation_id: int | None = None
    message: str = Field(..., min_length=1, max_length=MAX_CHAT_MESSAGE_LENGTH)

    @field_validator("agent_id")
    @classmethod
    def validate_agent_id(cls, value: str) -> str:
        """Trim agent identifier."""
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("agent_id is required.")
        return cleaned

    @field_validator("message")
    @classmethod
    def validate_message(cls, value: str) -> str:
        """Ensure message is non-empty and within length limits."""
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Please enter a message.")
        if len(cleaned) > MAX_CHAT_MESSAGE_LENGTH:
            raise ValueError(
                f"Message must be {MAX_CHAT_MESSAGE_LENGTH} characters or fewer."
            )
        return cleaned


class MessageResponse(BaseModel):
    """Public representation of a saved chat message."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    conversation_id: int
    role: str
    content: str
    created_at: UTCDatetime


class ConversationSummary(BaseModel):
    """Summary metadata for a user's conversation."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    agent_id: str
    title: str
    created_at: UTCDatetime
    updated_at: UTCDatetime


class ActionFieldSchema(BaseModel):
    """UI metadata describing one editable parameter of a pending action."""

    name: str
    label: str
    type: str = "string"
    required: bool = True
    description: str | None = None


class PendingActionResponse(BaseModel):
    """Public representation of a pending, confirmed, cancelled, or expired action."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    agent_id: str
    conversation_id: int
    tool_name: str
    title: str
    arguments: dict[str, Any]
    fields: list[ActionFieldSchema] = Field(default_factory=list)
    status: str
    result: Any = None
    created_at: UTCDatetime
    expires_at: UTCDatetime


class ConfirmActionRequest(BaseModel):
    """Optional edited arguments supplied when confirming a pending action."""

    arguments: dict[str, Any] | None = None


class ActionResolutionResponse(BaseModel):
    """Result returned after confirming or cancelling a pending action."""

    action: PendingActionResponse
    assistant_message: MessageResponse


class ConversationDetail(ConversationSummary):
    """Conversation metadata paired with its ordered messages and pending actions."""

    messages: list[MessageResponse]
    pending_actions: list[PendingActionResponse] = Field(default_factory=list)


class MemoryCreateRequest(BaseModel):
    """Payload for saving a persistent user memory for an agent."""

    agent_id: str = Field(..., min_length=1, max_length=64)
    fact: str = Field(..., min_length=1, max_length=500)

    @field_validator("agent_id")
    @classmethod
    def validate_agent(cls, value: str) -> str:
        """Trim agent_id."""
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("agent_id is required.")
        return cleaned

    @field_validator("fact")
    @classmethod
    def validate_fact(cls, value: str) -> str:
        """Trim memory fact and reject blank text."""
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Memory text cannot be empty.")
        return cleaned


class MemoryResponse(BaseModel):
    """Public representation of a saved per-agent user memory."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    agent_id: str
    fact: str
    created_at: UTCDatetime
