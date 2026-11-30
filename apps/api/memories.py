"""User-scoped AI agent memory CRUD endpoints."""

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from apps.api.auth import get_current_user
from apps.api.models import AgentMemory, User
from apps.api.schemas import MemoryCreateRequest, MemoryResponse, utc_now
from core.database import get_db

router = APIRouter(tags=["memories"])


@router.get("/memories", response_model=list[MemoryResponse])
def list_memories(
    agent_id: str | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[AgentMemory]:
    """List saved memories owned by the logged-in user, optionally filtered by agent."""
    query = db.query(AgentMemory).filter(AgentMemory.user_id == current_user.id)
    if agent_id:
        query = query.filter(AgentMemory.agent_id == agent_id.strip())
    return query.order_by(AgentMemory.created_at.desc(), AgentMemory.id.desc()).all()


@router.post("/memories", response_model=MemoryResponse, status_code=status.HTTP_201_CREATED)
def create_memory(
    payload: MemoryCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AgentMemory:
    """Save a persistent memory fact for the logged-in user and agent."""
    item = AgentMemory(
        user_id=current_user.id,
        agent_id=payload.agent_id,
        fact=payload.fact,
        created_at=utc_now(),
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    return item


@router.delete("/memories/{memory_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_memory(
    memory_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    """Delete a user-owned memory item."""
    item = (
        db.query(AgentMemory)
        .filter(
            AgentMemory.id == memory_id,
            AgentMemory.user_id == current_user.id,
        )
        .first()
    )
    if item is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Memory not found.",
        )
    db.delete(item)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
