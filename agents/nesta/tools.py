"""Tools declared by the NESTA family & elderly care companion."""

from datetime import datetime, timezone
import re
from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator
from sqlalchemy import func, text

from agents.nesta.models import (
    NestaCaregiverLink,
    NestaCheckIn,
    NestaCheckInSchedule,
    NestaNotification,
    NestaReminder,
)
from core import database
from core.tools import ToolSpec

EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
TIME_PATTERN = re.compile(r"^(?:[01]\d|2[0-3]):[0-5]\d$")


def _to_utc_iso_z(dt: datetime | None) -> str | None:
    """Format a UTC datetime (naive or aware) as ISO-8601 with a trailing 'Z'."""
    if dt is None:
        return None
    aware = dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt.astimezone(timezone.utc)
    return aware.isoformat().replace("+00:00", "Z")


def _lookup_user_by_id(db: Any, user_id: int) -> tuple[int, str, str] | None:
    row = db.execute(
        text("SELECT id, name, email FROM users WHERE id = :uid"),
        {"uid": user_id},
    ).first()
    return (int(row[0]), str(row[1]), str(row[2]).lower()) if row else None


def _lookup_user_by_email(db: Any, email: str) -> tuple[int, str, str] | None:
    row = db.execute(
        text("SELECT id, name, email FROM users WHERE LOWER(email) = LOWER(:em)"),
        {"em": email.strip()},
    ).first()
    return (int(row[0]), str(row[1]), str(row[2]).lower()) if row else None


def notify_linked_caregivers(
    db: Any,
    *,
    member_user_id: int,
    kind: str,
    message: str,
) -> int:
    """Create persistent notifications for every Gmail caregiver linked to member_user_id."""
    member = _lookup_user_by_id(db, member_user_id)
    sender_name = member[1] if member else "Family Member"
    links = (
        db.query(NestaCaregiverLink)
        .filter(NestaCaregiverLink.user_id == member_user_id)
        .all()
    )
    for link in links:
        db.add(
            NestaNotification(
                user_id=member_user_id,
                recipient_email=link.caregiver_email.lower(),
                sender_name=sender_name,
                kind=kind,
                message=message,
                is_read=False,
            )
        )
    return len(links)


class LogCheckInArgs(BaseModel):
    """Arguments for logging a daily wellbeing check-in."""

    status: Literal["good", "needs_help"] = Field(
        ...,
        description="Whether the user feels good ('good') or wants family follow-up ('needs_help').",
    )
    mood_note: str = Field(
        ...,
        min_length=1,
        max_length=500,
        description="Short spoken note describing how the user is doing.",
    )

    @field_validator("mood_note")
    @classmethod
    def clean_note(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Check-in note cannot be empty.")
        return cleaned


class SaveReminderArgs(BaseModel):
    """Arguments for creating a medication or daily routine reminder."""

    title: str = Field(
        ...,
        min_length=1,
        max_length=200,
        description="Short reminder label (for example 'Take evening blood pressure tablet').",
    )
    schedule_time: str = Field(
        default="Today",
        min_length=1,
        max_length=120,
        description="When the reminder applies (for example '8:00 PM' or 'After breakfast').",
    )
    created_by_role: Literal["elderly", "caregiver"] = Field(
        default="elderly",
        description="Who set the reminder ('elderly' or 'caregiver').",
    )
    for_member_email: str | None = Field(
        default=None,
        description="Optional email of a connected family member if saving a reminder as their caregiver.",
    )

    @field_validator("title", "schedule_time")
    @classmethod
    def clean_text(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field cannot be empty.")
        return cleaned

    @field_validator("for_member_email")
    @classmethod
    def clean_optional_email(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip().lower()
        return cleaned or None


class CompleteReminderArgs(BaseModel):
    """Arguments for marking a reminder as completed."""

    reminder_id: int = Field(
        ...,
        ge=1,
        description="Numeric id of the reminder to mark completed.",
    )


class ListRemindersArgs(BaseModel):
    """Arguments for listing the user's care reminders."""

    include_completed: bool = Field(
        default=False,
        description="Set true to include already completed reminders.",
    )
    limit: int = Field(default=15, ge=1, le=50)


class ListCheckInsArgs(BaseModel):
    """Arguments for listing recent daily check-ins."""

    limit: int = Field(default=10, ge=1, le=30)


class ConnectCaregiverArgs(BaseModel):
    """Arguments for linking a caregiver by their Gmail address."""

    caregiver_email: str = Field(
        ...,
        min_length=5,
        max_length=255,
        description="Caregiver's Gmail address (e.g. priya@gmail.com).",
    )
    caregiver_name: str | None = Field(
        default=None,
        max_length=120,
        description="Optional friendly name or relationship (e.g. 'Priya' or 'Daughter').",
    )

    @field_validator("caregiver_email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        cleaned = value.strip().lower()
        if not EMAIL_PATTERN.match(cleaned):
            raise ValueError("Please provide a valid Gmail or email address.")
        return cleaned


class ListCaregiversArgs(BaseModel):
    """Arguments for listing linked caregivers and connected family members."""

    limit: int = Field(default=20, ge=1, le=50)


class ScheduleCheckInArgs(BaseModel):
    """Arguments for a caregiver to set an automatic recurring check-in for a family member."""

    for_member_email: str = Field(
        ...,
        min_length=5,
        max_length=255,
        description="Gmail/email of the connected elderly family member.",
    )
    label: str = Field(
        default="Daily Care Check-in",
        min_length=1,
        max_length=160,
        description="Friendly label (e.g. 'Morning medicine & wellbeing check').",
    )
    scheduled_time: str = Field(
        default="09:00",
        description="24-hour time 'HH:MM' (e.g. '09:00' or '20:00') or 'anytime'.",
    )

    @field_validator("for_member_email")
    @classmethod
    def clean_member_email(cls, value: str) -> str:
        return value.strip().lower()

    @field_validator("scheduled_time")
    @classmethod
    def validate_time(cls, value: str) -> str:
        cleaned = value.strip().lower()
        if cleaned == "anytime":
            return "anytime"
        if not TIME_PATTERN.match(cleaned):
            raise ValueError("scheduled_time must be 24-hour 'HH:MM' or 'anytime'.")
        return cleaned


class TriggerSosArgs(BaseModel):
    """Arguments for triggering an urgent SOS emergency notification to caregivers."""

    note: str = Field(
        default="Urgent SOS alert requested by voice.",
        min_length=1,
        max_length=400,
        description="Short context for the caregiver SOS notification.",
    )


def log_checkin_handler(args: LogCheckInArgs, user_id: int) -> dict[str, Any]:
    """Persist a daily wellbeing check-in and notify all linked caregivers."""
    with database.SessionLocal() as db:
        entry = NestaCheckIn(
            user_id=user_id,
            status=args.status,
            mood_note=args.mood_note,
        )
        db.add(entry)
        db.flush()

        member = _lookup_user_by_id(db, user_id)
        member_name = member[1] if member else "Family Member"
        notif_kind = "checkin_alert" if args.status == "needs_help" else "checkin_good"
        notif_msg = (
            f"{member_name} needs help: {args.mood_note}"
            if args.status == "needs_help"
            else f"{member_name} checked in as doing well: {args.mood_note}"
        )
        notified_count = notify_linked_caregivers(
            db,
            member_user_id=user_id,
            kind=notif_kind,
            message=notif_msg,
        )
        db.commit()
        db.refresh(entry)
        return {
            "id": entry.id,
            "status": entry.status,
            "mood_note": entry.mood_note,
            "caregivers_notified": notified_count,
            "created_at": _to_utc_iso_z(entry.created_at),
            "message": "Check-in saved and caregivers notified.",
        }


def save_reminder_handler(args: SaveReminderArgs, user_id: int) -> dict[str, Any]:
    """Persist a care reminder and notify the recipient member when set by a caregiver."""
    with database.SessionLocal() as db:
        target_user_id = user_id
        created_role = args.created_by_role
        caller = _lookup_user_by_id(db, user_id)

        if args.for_member_email:
            target_member = _lookup_user_by_email(db, args.for_member_email)
            if caller is None or target_member is None:
                return {"error": f"No connected family account found for {args.for_member_email}."}
            link = (
                db.query(NestaCaregiverLink)
                .filter(
                    NestaCaregiverLink.user_id == target_member[0],
                    func.lower(NestaCaregiverLink.caregiver_email) == caller[2],
                )
                .first()
            )
            if link is None:
                return {
                    "error": f"{args.for_member_email} has not connected your Gmail as their caregiver yet."
                }
            target_user_id = target_member[0]
            created_role = "caregiver"

            db.add(
                NestaNotification(
                    user_id=user_id,
                    recipient_email=target_member[2],
                    sender_name=caller[1],
                    kind="caregiver_reminder",
                    message=f"{caller[1]} set a reminder: {args.title} ({args.schedule_time})",
                    is_read=False,
                )
            )

        reminder = NestaReminder(
            user_id=target_user_id,
            title=args.title,
            schedule_time=args.schedule_time,
            created_by_role=created_role,
            status="pending",
        )
        db.add(reminder)
        db.commit()
        db.refresh(reminder)
        return {
            "id": reminder.id,
            "title": reminder.title,
            "schedule_time": reminder.schedule_time,
            "created_by_role": reminder.created_by_role,
            "status": reminder.status,
            "created_at": _to_utc_iso_z(reminder.created_at),
            "message": "Reminder saved",
        }


def complete_reminder_handler(args: CompleteReminderArgs, user_id: int) -> dict[str, Any]:
    """Mark an existing reminder belonging to the user as completed."""
    with database.SessionLocal() as db:
        reminder = (
            db.query(NestaReminder)
            .filter(
                NestaReminder.id == args.reminder_id,
                NestaReminder.user_id == user_id,
            )
            .first()
        )
        if reminder is None:
            return {"error": f"No reminder found with id {args.reminder_id}."}

        if reminder.status != "completed":
            reminder.status = "completed"
            reminder.completed_at = datetime.now(timezone.utc)
            db.commit()
            db.refresh(reminder)

        return {
            "id": reminder.id,
            "title": reminder.title,
            "status": reminder.status,
            "completed_at": _to_utc_iso_z(reminder.completed_at),
            "message": "Reminder marked done",
        }


def list_reminders_handler(args: ListRemindersArgs, user_id: int) -> dict[str, Any]:
    """Return reminders scoped strictly to the current user (read-only)."""
    with database.SessionLocal() as db:
        query = db.query(NestaReminder).filter(NestaReminder.user_id == user_id)
        if not args.include_completed:
            query = query.filter(NestaReminder.status == "pending")
        rows = (
            query.order_by(NestaReminder.created_at.desc(), NestaReminder.id.desc())
            .limit(args.limit)
            .all()
        )
        return {
            "reminders": [
                {
                    "id": row.id,
                    "title": row.title,
                    "schedule_time": row.schedule_time,
                    "created_by_role": row.created_by_role,
                    "status": row.status,
                    "created_at": _to_utc_iso_z(row.created_at),
                }
                for row in rows
            ],
            "count": len(rows),
        }


def list_checkins_handler(args: ListCheckInsArgs, user_id: int) -> dict[str, Any]:
    """Return recent daily check-ins for the current user (read-only)."""
    with database.SessionLocal() as db:
        rows = (
            db.query(NestaCheckIn)
            .filter(NestaCheckIn.user_id == user_id)
            .order_by(NestaCheckIn.created_at.desc(), NestaCheckIn.id.desc())
            .limit(args.limit)
            .all()
        )
        return {
            "checkins": [
                {
                    "id": row.id,
                    "status": row.status,
                    "mood_note": row.mood_note,
                    "created_at": _to_utc_iso_z(row.created_at),
                }
                for row in rows
            ],
            "count": len(rows),
        }


def connect_caregiver_handler(args: ConnectCaregiverArgs, user_id: int) -> dict[str, Any]:
    """Link a caregiver's Gmail address and create a default caregiver check-in schedule if none exists."""
    with database.SessionLocal() as db:
        existing = (
            db.query(NestaCaregiverLink)
            .filter(
                NestaCaregiverLink.user_id == user_id,
                func.lower(NestaCaregiverLink.caregiver_email) == args.caregiver_email,
            )
            .first()
        )
        caregiver_user = _lookup_user_by_email(db, args.caregiver_email)
        friendly_name = (
            args.caregiver_name.strip()
            if args.caregiver_name and args.caregiver_name.strip()
            else (
                caregiver_user[1]
                if caregiver_user
                else args.caregiver_email.split("@", 1)[0]
            )
        )

        if existing is not None:
            existing.caregiver_name = friendly_name
            link = existing
        else:
            link = NestaCaregiverLink(
                user_id=user_id,
                caregiver_email=args.caregiver_email,
                caregiver_name=friendly_name,
            )
            db.add(link)

        # Ensure an automatic daily check-in exists once a caregiver is connected.
        has_schedule = (
            db.query(NestaCheckInSchedule)
            .filter(NestaCheckInSchedule.user_id == user_id)
            .first()
        )
        if has_schedule is None:
            db.add(
                NestaCheckInSchedule(
                    user_id=user_id,
                    set_by_email=args.caregiver_email,
                    set_by_name=friendly_name,
                    label="Daily Care Check-in",
                    scheduled_time="09:00",
                    active=True,
                )
            )

        db.commit()
        db.refresh(link)
        return {
            "id": link.id,
            "caregiver_email": link.caregiver_email,
            "caregiver_name": link.caregiver_name,
            "connection_state": "connected" if caregiver_user else "waiting_for_signin",
            "created_at": _to_utc_iso_z(link.created_at),
            "message": (
                f"{link.caregiver_name} is connected! When they open Woicly and sign in with "
                f"{link.caregiver_email}, they will receive your check-ins and SOS alerts."
            ),
        }


def list_caregivers_handler(args: ListCaregiversArgs, user_id: int) -> dict[str, Any]:
    """List caregivers linked by Gmail and any family members caring via this user's Gmail."""
    with database.SessionLocal() as db:
        my_caregivers = (
            db.query(NestaCaregiverLink)
            .filter(NestaCaregiverLink.user_id == user_id)
            .order_by(NestaCaregiverLink.created_at.desc())
            .limit(args.limit)
            .all()
        )
        caller = _lookup_user_by_id(db, user_id)
        caring_for_links = []
        if caller is not None:
            caring_for_links = (
                db.query(NestaCaregiverLink)
                .filter(func.lower(NestaCaregiverLink.caregiver_email) == caller[2])
                .order_by(NestaCaregiverLink.created_at.desc())
                .limit(args.limit)
                .all()
            )

        caring_for_summaries = []
        for link in caring_for_links:
            member = _lookup_user_by_id(db, link.user_id)
            if member is None:
                continue
            latest_checkin = (
                db.query(NestaCheckIn)
                .filter(NestaCheckIn.user_id == member[0])
                .order_by(NestaCheckIn.created_at.desc(), NestaCheckIn.id.desc())
                .first()
            )
            caring_for_summaries.append(
                {
                    "member_name": member[1],
                    "member_email": member[2],
                    "latest_status": latest_checkin.status if latest_checkin else None,
                    "latest_note": latest_checkin.mood_note if latest_checkin else None,
                }
            )

        return {
            "my_caregivers": [
                {
                    "id": row.id,
                    "caregiver_email": row.caregiver_email,
                    "caregiver_name": row.caregiver_name,
                    "signed_up": _lookup_user_by_email(db, row.caregiver_email) is not None,
                }
                for row in my_caregivers
            ],
            "caring_for": caring_for_summaries,
        }


def schedule_checkin_handler(args: ScheduleCheckInArgs, user_id: int) -> dict[str, Any]:
    """Allow a connected caregiver to schedule automatic check-ins for their family member."""
    with database.SessionLocal() as db:
        caller = _lookup_user_by_id(db, user_id)
        target_member = _lookup_user_by_email(db, args.for_member_email)
        if caller is None or target_member is None:
            return {"error": f"No connected family account found for {args.for_member_email}."}
        link = (
            db.query(NestaCaregiverLink)
            .filter(
                NestaCaregiverLink.user_id == target_member[0],
                func.lower(NestaCaregiverLink.caregiver_email) == caller[2],
            )
            .first()
        )
        if link is None:
            return {
                "error": f"{args.for_member_email} has not connected your Gmail as their caregiver yet."
            }

        sched = NestaCheckInSchedule(
            user_id=target_member[0],
            set_by_email=caller[2],
            set_by_name=caller[1],
            label=args.label.strip(),
            scheduled_time=args.scheduled_time,
            active=True,
        )
        db.add(sched)
        db.add(
            NestaNotification(
                user_id=user_id,
                recipient_email=target_member[2],
                sender_name=caller[1],
                kind="checkin_due",
                message=f"{caller[1]} scheduled automatic check-in '{sched.label}' ({sched.scheduled_time}).",
                is_read=False,
            )
        )
        db.commit()
        db.refresh(sched)
        return {
            "id": sched.id,
            "label": sched.label,
            "scheduled_time": sched.scheduled_time,
            "set_by_name": sched.set_by_name,
            "message": "Automatic check-in schedule saved.",
        }


def trigger_sos_handler(args: TriggerSosArgs, user_id: int) -> dict[str, Any]:
    """Send an urgent SOS alert notification to every caregiver linked to the user."""
    with database.SessionLocal() as db:
        member = _lookup_user_by_id(db, user_id)
        member_name = member[1] if member else "Family Member"
        entry = NestaCheckIn(
            user_id=user_id,
            status="needs_help",
            mood_note=f"SOS ALERT: {args.note.strip()}",
        )
        db.add(entry)
        notified = notify_linked_caregivers(
            db,
            member_user_id=user_id,
            kind="sos",
            message=f"URGENT SOS from {member_name}: {args.note.strip()}",
        )
        db.commit()
        return {
            "status": "sos_sent",
            "caregivers_notified": notified,
            "message": (
                f"SOS alert sent to {notified} caregiver(s)."
                if notified > 0
                else "SOS logged, though no caregiver Gmail is connected yet."
            ),
        }


TOOLS: list[ToolSpec] = [
    ToolSpec(
        name="log_checkin",
        title="Record daily check-in",
        description="Save how the user is feeling today ('good' or 'needs_help') and notify caregivers.",
        parameters=LogCheckInArgs,
        handler=log_checkin_handler,
        requires_confirmation=True,
    ),
    ToolSpec(
        name="save_reminder",
        title="Save care reminder",
        description="Save a medication or daily routine reminder for the user or a connected family member.",
        parameters=SaveReminderArgs,
        handler=save_reminder_handler,
        requires_confirmation=True,
    ),
    ToolSpec(
        name="complete_reminder",
        title="Complete reminder",
        description="Mark an existing reminder as done after confirmation.",
        parameters=CompleteReminderArgs,
        handler=complete_reminder_handler,
        requires_confirmation=True,
    ),
    ToolSpec(
        name="connect_caregiver",
        title="Connect caregiver by Gmail",
        description="Link a family caregiver using their Gmail address so they receive check-ins & SOS alerts.",
        parameters=ConnectCaregiverArgs,
        handler=connect_caregiver_handler,
        requires_confirmation=True,
    ),
    ToolSpec(
        name="schedule_checkin",
        title="Schedule automatic check-in",
        description="Set a recurring automatic check-in schedule for a connected family member.",
        parameters=ScheduleCheckInArgs,
        handler=schedule_checkin_handler,
        requires_confirmation=True,
    ),
    ToolSpec(
        name="trigger_sos",
        title="Send SOS alert to caregivers",
        description="Send an urgent SOS emergency notification to all linked caregivers.",
        parameters=TriggerSosArgs,
        handler=trigger_sos_handler,
        requires_confirmation=True,
    ),
    ToolSpec(
        name="list_reminders",
        title="List care reminders",
        description="List pending or all care reminders for the user.",
        parameters=ListRemindersArgs,
        handler=list_reminders_handler,
        requires_confirmation=False,
    ),
    ToolSpec(
        name="list_checkins",
        title="List daily check-ins",
        description="List recent daily wellbeing check-ins for the user.",
        parameters=ListCheckInsArgs,
        handler=list_checkins_handler,
        requires_confirmation=False,
    ),
    ToolSpec(
        name="list_caregivers",
        title="List connected caregivers",
        description="List caregivers connected via Gmail and any connected family members you care for.",
        parameters=ListCaregiversArgs,
        handler=list_caregivers_handler,
        requires_confirmation=False,
    ),
]
