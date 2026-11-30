"""HTTP routes owned by the todo agent, mounted under /agents/todo/."""

from datetime import date, datetime, time, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field, field_serializer
from sqlalchemy.orm import Session

from agents.todo.models import TodoTask
from core.database import get_db
from core.dependencies import get_current_user_id

router = APIRouter(tags=["todo-tasks"])

Recurrence = Literal["daily", "weekdays", "weekly", "monthly"]


def _utc(value: datetime | None) -> datetime | None:
    """Attach UTC to naive SQLite datetimes."""
    if value is None:
        return None
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


class TaskCreate(BaseModel):
    """Body for creating a task."""

    title: str = Field(min_length=1, max_length=200)
    notes: str | None = None
    category: str | None = Field(default=None, max_length=40)
    priority: int = Field(default=2, ge=1, le=3)  # 1 high, 2 normal, 3 low
    due_date: date | None = None
    due_time: time | None = None
    recurrence: Recurrence | None = None


class TaskUpdate(BaseModel):
    """Body for editing a task. Only the fields you send are changed."""

    title: str | None = Field(default=None, min_length=1, max_length=200)
    notes: str | None = None
    category: str | None = Field(default=None, max_length=40)
    priority: int | None = Field(default=None, ge=1, le=3)
    due_date: date | None = None
    due_time: time | None = None
    recurrence: Recurrence | None = None


class TaskOut(BaseModel):
    """A task as sent back to the app."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    notes: str | None
    category: str | None
    priority: int
    due_date: date | None
    due_time: time | None
    recurrence: str | None
    completed: bool
    completed_at: datetime | None
    created_at: datetime
    updated_at: datetime

    @field_serializer("completed_at", "created_at", "updated_at", when_used="json")
    def _serialize_dt(self, value: datetime | None) -> str | None:
        fixed = _utc(value)
        return fixed.isoformat().replace("+00:00", "Z") if fixed else None


def _get_own_task(db: Session, user_id: int, task_id: int) -> TodoTask:
    """Fetch a task that belongs to this user, or raise 404."""
    task = (
        db.query(TodoTask)
        .filter(TodoTask.id == task_id, TodoTask.user_id == user_id)
        .first()
    )
    if task is None:
        raise HTTPException(status_code=404, detail="Task not found.")
    return task


@router.get("/tasks", response_model=list[TaskOut])
def list_tasks(
    view: Literal["today", "upcoming", "completed", "all"] = "today",
    today: date | None = Query(default=None, description="The user's local date."),
    db: Session = Depends(get_db),
    user_id: int = Depends(get_current_user_id),
) -> list[TodoTask]:
    """List this user's tasks. 'today' includes overdue and undated pending tasks."""
    day = today or date.today()
    query = db.query(TodoTask).filter(
        TodoTask.user_id == user_id, TodoTask.deleted_at.is_(None)
    )
    if view == "today":
        query = query.filter(
            TodoTask.completed.is_(False),
            (TodoTask.due_date.is_(None)) | (TodoTask.due_date <= day),
        )
    elif view == "upcoming":
        query = query.filter(TodoTask.completed.is_(False), TodoTask.due_date > day)
    elif view == "completed":
        query = query.filter(TodoTask.completed.is_(True))
        return query.order_by(TodoTask.completed_at.desc()).all()
    return query.order_by(
        TodoTask.completed,
        TodoTask.priority,
        TodoTask.due_date.is_(None),
        TodoTask.due_date,
        TodoTask.due_time,
        TodoTask.id,
    ).all()


@router.post("/tasks", response_model=TaskOut, status_code=201)
def create_task(
    body: TaskCreate,
    db: Session = Depends(get_db),
    user_id: int = Depends(get_current_user_id),
) -> TodoTask:
    """Create a task for the logged-in user."""
    task = TodoTask(user_id=user_id, **body.model_dump())
    db.add(task)
    db.commit()
    db.refresh(task)
    return task


@router.patch("/tasks/{task_id}", response_model=TaskOut)
def update_task(
    task_id: int,
    body: TaskUpdate,
    db: Session = Depends(get_db),
    user_id: int = Depends(get_current_user_id),
) -> TodoTask:
    """Edit part of a task."""
    task = _get_own_task(db, user_id, task_id)
    for field, value in body.model_dump(exclude_unset=True).items():
        setattr(task, field, value)
    db.commit()
    db.refresh(task)
    return task


@router.post("/tasks/{task_id}/complete", response_model=TaskOut)
def complete_task(
    task_id: int,
    db: Session = Depends(get_db),
    user_id: int = Depends(get_current_user_id),
) -> TodoTask:
    """Mark a task as done."""
    task = _get_own_task(db, user_id, task_id)
    task.completed = True
    task.completed_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(task)
    return task


@router.post("/tasks/{task_id}/uncomplete", response_model=TaskOut)
def uncomplete_task(
    task_id: int,
    db: Session = Depends(get_db),
    user_id: int = Depends(get_current_user_id),
) -> TodoTask:
    """Undo an accidental completion."""
    task = _get_own_task(db, user_id, task_id)
    task.completed = False
    task.completed_at = None
    db.commit()
    db.refresh(task)
    return task


@router.delete("/tasks/{task_id}", response_model=TaskOut)
def delete_task(
    task_id: int,
    db: Session = Depends(get_db),
    user_id: int = Depends(get_current_user_id),
) -> TodoTask:
    """Soft-delete a task so it can be restored with the undo endpoint."""
    task = _get_own_task(db, user_id, task_id)
    task.deleted_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(task)
    return task


@router.post("/tasks/{task_id}/restore", response_model=TaskOut)
def restore_task(
    task_id: int,
    db: Session = Depends(get_db),
    user_id: int = Depends(get_current_user_id),
) -> TodoTask:
    """Undo an accidental delete."""
    task = _get_own_task(db, user_id, task_id)
    task.deleted_at = None
    db.commit()
    db.refresh(task)
    return task
