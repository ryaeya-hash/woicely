"""Protected action confirmation, cancellation, and inspection endpoints."""

import logging
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, ValidationError
from sqlalchemy import update
from sqlalchemy.orm import Session

from apps.api.auth import get_current_user
from apps.api.models import Conversation, Message, PendingAction, User
from apps.api.registry import DEFAULT_AGENTS_DIR, AgentManifest, resolve_system_prompt
from apps.api import schemas as api_schemas
from apps.api.schemas import (
    ActionFieldSchema,
    ActionResolutionResponse,
    ConfirmActionRequest,
    MessageResponse,
    PendingActionResponse,
)
from core import llm_client
from core.database import get_db
from core.tools import ToolSpec

logger = logging.getLogger(__name__)

router = APIRouter(tags=["actions"])


def _extract_field_schemas(parameters_cls: type[BaseModel]) -> list[ActionFieldSchema]:
    """Build UI-friendly field descriptors from a tool's Pydantic parameters model."""
    fields: list[ActionFieldSchema] = []
    for name, field_info in parameters_cls.model_fields.items():
        annotation = field_info.annotation
        field_type = "string"
        if annotation is int or annotation is float:
            field_type = "number"
        elif annotation is bool:
            field_type = "boolean"
        label = (field_info.title or name.replace("_", " ")).strip().capitalize()
        fields.append(
            ActionFieldSchema(
                name=name,
                label=label,
                type=field_type,
                required=field_info.is_required(),
                description=field_info.description,
            )
        )
    return fields


def serialize_pending_action(
    action: PendingAction,
    tool: ToolSpec | None,
) -> PendingActionResponse:
    """Convert a PendingAction ORM row into a public PendingActionResponse."""
    title = tool.display_title if tool is not None else action.tool_name.replace("_", " ").capitalize()
    fields = _extract_field_schemas(tool.parameters) if tool is not None else []
    return PendingActionResponse(
        id=action.id,
        agent_id=action.agent_id,
        conversation_id=action.conversation_id,
        tool_name=action.tool_name,
        title=title,
        arguments=dict(action.arguments or {}),
        fields=fields,
        status=action.status,
        result=action.result,
        created_at=api_schemas.ensure_utc(action.created_at),
        expires_at=api_schemas.ensure_utc(action.expires_at),
    )


def _get_agent_and_tool(
    request: Request,
    agent_id: str,
    tool_name: str,
) -> tuple[AgentManifest | None, ToolSpec | None]:
    """Resolve an agent manifest and ToolSpec from application state."""
    agents: list[AgentManifest] = getattr(request.app.state, "agents", [])
    manifest = next((item for item in agents if item.id == agent_id), None)
    agent_tools: dict[str, dict[str, ToolSpec]] = getattr(
        request.app.state, "agent_tools", {}
    )
    tool = agent_tools.get(agent_id, {}).get(tool_name)
    return manifest, tool


def _mark_expired_if_needed(action: PendingAction, db: Session) -> bool:
    """Transition an overdue pending action to expired and persist it."""
    if (
        action.status == "pending"
        and api_schemas.ensure_utc(action.expires_at) <= api_schemas.utc_now()
    ):
        action.status = "expired"
        db.commit()
        db.refresh(action)
        return True
    return False


def _format_default_confirmation_reply(tool: ToolSpec, result: Any) -> str:
    """Create a deterministic friendly confirmation message when no LLM follow-up is used."""
    if isinstance(result, dict) and "text" in result:
        return f"Saved: \"{result['text']}\"."
    return f"{tool.display_title} completed."


@router.get("/actions/{action_id}", response_model=PendingActionResponse)
def get_action(
    action_id: int,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PendingActionResponse:
    """Return a single user-owned pending action, marking it expired if overdue."""
    action = (
        db.query(PendingAction)
        .filter(
            PendingAction.id == action_id,
            PendingAction.user_id == current_user.id,
        )
        .first()
    )
    if action is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Action not found.",
        )

    _mark_expired_if_needed(action, db)
    _, tool = _get_agent_and_tool(request, action.agent_id, action.tool_name)
    return serialize_pending_action(action, tool)


@router.post("/actions/{action_id}/confirm", response_model=ActionResolutionResponse)
def confirm_action(
    action_id: int,
    request: Request,
    payload: ConfirmActionRequest | None = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ActionResolutionResponse:
    """Validate arguments, atomically claim, and execute a pending action once."""
    action = (
        db.query(PendingAction)
        .filter(
            PendingAction.id == action_id,
            PendingAction.user_id == current_user.id,
        )
        .first()
    )
    if action is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Action not found.",
        )

    if _mark_expired_if_needed(action, db) or action.status == "expired":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This action has expired. Ask the assistant to propose it again.",
        )

    if action.status != "pending":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"This action cannot be confirmed (current status: {action.status}).",
        )

    manifest, tool = _get_agent_and_tool(request, action.agent_id, action.tool_name)
    if tool is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="The requested tool is no longer available.",
        )

    raw_args = (
        payload.arguments
        if payload is not None and payload.arguments is not None
        else action.arguments
    )
    try:
        validated_args = tool.parameters.model_validate(raw_args)
    except ValidationError as exc:
        first_err = exc.errors()[0]
        msg = str(first_err.get("msg", "Invalid input.")).replace("Value error, ", "")
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=msg,
        ) from None

    # Atomic status claim prevents duplicate tool execution even on concurrent requests.
    claim_stmt = (
        update(PendingAction)
        .where(
            PendingAction.id == action_id,
            PendingAction.user_id == current_user.id,
            PendingAction.status == "pending",
        )
        .values(status="executing")
    )
    claim_result = db.execute(claim_stmt)
    db.commit()
    if claim_result.rowcount != 1:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This action has already been processed.",
        )

    db.refresh(action)
    clean_args = validated_args.model_dump(mode="json")
    try:
        tool_result = tool.handler(validated_args, current_user.id)
    except Exception as exc:
        logger.warning(
            "Confirmed tool '%s' failed (%s)", tool.name, type(exc).__name__
        )
        action.status = "failed"
        action.arguments = clean_args
        action.result = {"error": "Action execution failed."}
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to complete this action right now.",
        ) from None

    now = api_schemas.utc_now()
    action.arguments = clean_args
    action.result = tool_result
    action.status = "confirmed"

    followup_text: str | None = None
    if manifest is not None:
        agents_dir = getattr(request.app.state, "agents_dir", DEFAULT_AGENTS_DIR)
        try:
            system_prompt = resolve_system_prompt(manifest, agents_dir)
            followup_text = llm_client.generate_action_followup(
                system_prompt=system_prompt,
                tool_name=tool.name,
                arguments=clean_args,
                result=tool_result,
            )
        except Exception:
            followup_text = None

    reply_text = followup_text or _format_default_confirmation_reply(tool, tool_result)

    conversation = (
        db.query(Conversation)
        .filter(
            Conversation.id == action.conversation_id,
            Conversation.user_id == current_user.id,
        )
        .first()
    )
    if conversation is not None:
        conversation.updated_at = now

    assistant_msg = Message(
        conversation_id=action.conversation_id,
        user_id=current_user.id,
        role="assistant",
        content=reply_text,
        created_at=now,
    )
    db.add(assistant_msg)
    db.commit()
    db.refresh(action)
    db.refresh(assistant_msg)

    return ActionResolutionResponse(
        action=serialize_pending_action(action, tool),
        assistant_message=MessageResponse.model_validate(assistant_msg),
    )


@router.post("/actions/{action_id}/cancel", response_model=ActionResolutionResponse)
def cancel_action(
    action_id: int,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ActionResolutionResponse:
    """Cancel a user-owned pending action without executing its tool."""
    action = (
        db.query(PendingAction)
        .filter(
            PendingAction.id == action_id,
            PendingAction.user_id == current_user.id,
        )
        .first()
    )
    if action is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Action not found.",
        )

    if _mark_expired_if_needed(action, db) or action.status == "expired":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This action has already expired.",
        )

    if action.status != "pending":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"This action cannot be cancelled (current status: {action.status}).",
        )

    now = api_schemas.utc_now()
    action.status = "cancelled"

    conversation = (
        db.query(Conversation)
        .filter(
            Conversation.id == action.conversation_id,
            Conversation.user_id == current_user.id,
        )
        .first()
    )
    if conversation is not None:
        conversation.updated_at = now

    assistant_msg = Message(
        conversation_id=action.conversation_id,
        user_id=current_user.id,
        role="assistant",
        content="Cancelled — nothing was saved.",
        created_at=now,
    )
    db.add(assistant_msg)
    db.commit()
    db.refresh(action)
    db.refresh(assistant_msg)

    _, tool = _get_agent_and_tool(request, action.agent_id, action.tool_name)
    return ActionResolutionResponse(
        action=serialize_pending_action(action, tool),
        assistant_message=MessageResponse.model_validate(assistant_msg),
    )
