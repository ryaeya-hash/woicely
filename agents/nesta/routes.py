"""HTTP routes owned by NESTA, automatically mounted under /agents/nesta/."""

from datetime import datetime, timezone
import re
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import AfterValidator, BaseModel, ConfigDict, Field, PlainSerializer, field_validator
from sqlalchemy import func, text
from sqlalchemy.orm import Session

from agents.nesta.models import (
    NestaCaregiverLink,
    NestaCheckIn,
    NestaCheckInSchedule,
    NestaNotification,
    NestaReminder,
)
from agents.nesta.tools import notify_linked_caregivers
from core.database import get_db
from core.dependencies import get_current_user_id

router = APIRouter(tags=["nesta-care"])
EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
TIME_PATTERN = re.compile(r"^(?:[01]\d|2[0-3]):[0-5]\d$")


def _ensure_utc(value: datetime) -> datetime:
    """Attach UTC tzinfo to naive SQLite datetimes or convert to UTC."""
    return (
        value.replace(tzinfo=timezone.utc)
        if value.tzinfo is None
        else value.astimezone(timezone.utc)
    )


NestaUTCDatetime = Annotated[
    datetime,
    AfterValidator(_ensure_utc),
    PlainSerializer(
        lambda v: _ensure_utc(v).isoformat().replace("+00:00", "Z"),
        return_type=str,
        when_used="json",
    ),
]


def _lookup_user_by_id(db: Session, user_id: int) -> tuple[int, str, str] | None:
    row = db.execute(
        text("SELECT id, name, email FROM users WHERE id = :uid"),
        {"uid": user_id},
    ).first()
    return (int(row[0]), str(row[1]), str(row[2]).lower()) if row else None


def _lookup_user_by_email(db: Session, email: str) -> tuple[int, str, str] | None:
    row = db.execute(
        text("SELECT id, name, email FROM users WHERE LOWER(email) = LOWER(:em)"),
        {"em": email.strip()},
    ).first()
    return (int(row[0]), str(row[1]), str(row[2]).lower()) if row else None


def _is_schedule_due(
    schedule: NestaCheckInSchedule,
    *,
    local_date: str,
    local_time: str,
) -> bool:
    if not schedule.active or schedule.last_completed_date == local_date:
        return False
    if schedule.scheduled_time.lower() == "anytime":
        return True
    if TIME_PATTERN.match(schedule.scheduled_time) and TIME_PATTERN.match(local_time):
        return local_time >= schedule.scheduled_time
    return True


class NestaCheckInResponse(BaseModel):
    """Serialized check-in item."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    status: str
    mood_note: str
    created_at: NestaUTCDatetime


class NestaReminderResponse(BaseModel):
    """Serialized reminder item."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    title: str
    schedule_time: str
    created_by_role: str
    status: str
    created_at: NestaUTCDatetime
    completed_at: NestaUTCDatetime | None = None


class NestaCaregiverLinkResponse(BaseModel):
    """Caregiver link displayed in the user's overview."""

    id: int
    caregiver_email: str
    caregiver_name: str
    signed_up: bool
    created_at: NestaUTCDatetime


class NestaCheckInScheduleResponse(BaseModel):
    """Caregiver-configured automatic check-in schedule."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    set_by_email: str
    set_by_name: str
    label: str
    scheduled_time: str
    active: bool
    last_completed_date: str | None = None
    created_at: NestaUTCDatetime


class NestaNotificationResponse(BaseModel):
    """Persistent SOS or care notification item."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    recipient_email: str
    sender_name: str
    kind: str
    message: str
    is_read: bool
    created_at: NestaUTCDatetime


class NestaConnectedMemberOverview(BaseModel):
    """Summary of an elderly family member who connected the signed-in caregiver's Gmail."""

    member_id: int
    member_name: str
    member_email: str
    latest_checkin: NestaCheckInResponse | None = None
    reminders: list[NestaReminderResponse]
    checkin_schedules: list[NestaCheckInScheduleResponse]


class NestaOverviewResponse(BaseModel):
    """Combined NESTA workspace data for the authenticated user."""

    current_user_email: str
    checkins: list[NestaCheckInResponse]
    reminders: list[NestaReminderResponse]
    caregivers: list[NestaCaregiverLinkResponse]
    due_checkins: list[NestaCheckInScheduleResponse]
    schedules: list[NestaCheckInScheduleResponse]
    notifications: list[NestaNotificationResponse]
    unread_count: int
    caring_for: list[NestaConnectedMemberOverview]


class ConnectCaregiverRequest(BaseModel):
    """Request body to link a caregiver by Gmail after user confirmation."""

    caregiver_email: str = Field(..., min_length=5, max_length=255)
    caregiver_name: str | None = Field(default=None, max_length=120)

    @field_validator("caregiver_email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        cleaned = value.strip().lower()
        if not EMAIL_PATTERN.match(cleaned):
            raise ValueError("Please enter a valid Gmail or email address.")
        return cleaned


class CreateScheduleRequest(BaseModel):
    """Caregiver request to schedule automatic daily check-ins for a connected family member."""

    for_member_email: str = Field(..., min_length=5, max_length=255)
    label: str = Field(default="Daily Care Check-in", min_length=1, max_length=160)
    scheduled_time: str = Field(default="09:00")

    @field_validator("for_member_email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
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


class CheckInResponseRequest(BaseModel):
    """Elderly user's tap response to an automatic caregiver check-in prompt."""

    schedule_id: int | None = None
    status: Literal["good", "needs_help"]
    mood_note: str = Field(..., min_length=1, max_length=500)
    local_date: str | None = Field(default=None, max_length=16)


class SosAlertRequest(BaseModel):
    """Explicitly confirmed SOS trigger payload."""

    note: str = Field(
        default="Urgent SOS alert requested by user.",
        min_length=1,
        max_length=400,
    )


class SosAlertResponse(BaseModel):
    """Result returned after dispatching SOS notifications to linked caregivers."""

    status: str
    caregivers_notified: int
    message: str


@router.get("/overview", response_model=NestaOverviewResponse)
def get_nesta_overview(
    limit: int = Query(default=20, ge=1, le=50),
    local_date: str | None = Query(default=None, max_length=16),
    local_time: str | None = Query(default=None, max_length=8),
    user_id: int = Depends(get_current_user_id),
    db: Session = Depends(get_db),
) -> NestaOverviewResponse:
    """Return NESTA check-ins, due caregiver check-ins, reminders, SOS alerts, and caregiver view."""
    current_user = _lookup_user_by_id(db, user_id)
    current_email = current_user[2] if current_user else ""
    now_utc = datetime.now(timezone.utc)
    resolved_date = (local_date or now_utc.strftime("%Y-%m-%d")).strip()
    resolved_time = (local_time or now_utc.strftime("%H:%M")).strip()

    checkins = (
        db.query(NestaCheckIn)
        .filter(NestaCheckIn.user_id == user_id)
        .order_by(NestaCheckIn.created_at.desc(), NestaCheckIn.id.desc())
        .limit(limit)
        .all()
    )
    reminders = (
        db.query(NestaReminder)
        .filter(NestaReminder.user_id == user_id)
        .order_by(NestaReminder.created_at.desc(), NestaReminder.id.desc())
        .limit(limit)
        .all()
    )
    links = (
        db.query(NestaCaregiverLink)
        .filter(NestaCaregiverLink.user_id == user_id)
        .order_by(NestaCaregiverLink.created_at.desc())
        .limit(limit)
        .all()
    )
    caregivers = [
        NestaCaregiverLinkResponse(
            id=row.id,
            caregiver_email=row.caregiver_email,
            caregiver_name=row.caregiver_name,
            signed_up=_lookup_user_by_email(db, row.caregiver_email) is not None,
            created_at=row.created_at,
        )
        for row in links
    ]

    schedules = (
        db.query(NestaCheckInSchedule)
        .filter(NestaCheckInSchedule.user_id == user_id)
        .order_by(NestaCheckInSchedule.scheduled_time.asc(), NestaCheckInSchedule.id.asc())
        .all()
    )
    due_checkins = [
        item
        for item in schedules
        if _is_schedule_due(item, local_date=resolved_date, local_time=resolved_time)
    ]

    notifications: list[NestaNotification] = []
    if current_email:
        notifications = (
            db.query(NestaNotification)
            .filter(func.lower(NestaNotification.recipient_email) == current_email)
            .order_by(NestaNotification.created_at.desc(), NestaNotification.id.desc())
            .limit(limit)
            .all()
        )
    unread_count = sum(1 for n in notifications if not n.is_read)

    caring_for: list[NestaConnectedMemberOverview] = []
    if current_email:
        incoming_links = (
            db.query(NestaCaregiverLink)
            .filter(func.lower(NestaCaregiverLink.caregiver_email) == current_email)
            .order_by(NestaCaregiverLink.created_at.desc())
            .limit(limit)
            .all()
        )
        for link in incoming_links:
            member = _lookup_user_by_id(db, link.user_id)
            if member is None:
                continue
            latest_checkin = (
                db.query(NestaCheckIn)
                .filter(NestaCheckIn.user_id == member[0])
                .order_by(NestaCheckIn.created_at.desc(), NestaCheckIn.id.desc())
                .first()
            )
            member_reminders = (
                db.query(NestaReminder)
                .filter(NestaReminder.user_id == member[0])
                .order_by(NestaReminder.created_at.desc(), NestaReminder.id.desc())
                .limit(limit)
                .all()
            )
            member_schedules = (
                db.query(NestaCheckInSchedule)
                .filter(NestaCheckInSchedule.user_id == member[0])
                .order_by(NestaCheckInSchedule.scheduled_time.asc())
                .all()
            )
            caring_for.append(
                NestaConnectedMemberOverview(
                    member_id=member[0],
                    member_name=member[1],
                    member_email=member[2],
                    latest_checkin=latest_checkin,
                    reminders=member_reminders,
                    checkin_schedules=member_schedules,
                )
            )

    return NestaOverviewResponse(
        current_user_email=current_email,
        checkins=checkins,
        reminders=reminders,
        caregivers=caregivers,
        due_checkins=due_checkins,
        schedules=schedules,
        notifications=notifications,
        unread_count=unread_count,
        caring_for=caring_for,
    )


@router.post("/caregivers", response_model=NestaCaregiverLinkResponse)
def add_caregiver_link(
    payload: ConnectCaregiverRequest,
    user_id: int = Depends(get_current_user_id),
    db: Session = Depends(get_db),
) -> NestaCaregiverLinkResponse:
    """Connect a caregiver by their Gmail address and ensure a default check-in schedule exists."""
    existing = (
        db.query(NestaCaregiverLink)
        .filter(
            NestaCaregiverLink.user_id == user_id,
            func.lower(NestaCaregiverLink.caregiver_email) == payload.caregiver_email,
        )
        .first()
    )
    matched_user = _lookup_user_by_email(db, payload.caregiver_email)
    friendly_name = (
        payload.caregiver_name.strip()
        if payload.caregiver_name and payload.caregiver_name.strip()
        else (matched_user[1] if matched_user else payload.caregiver_email.split("@", 1)[0])
    )

    if existing is not None:
        existing.caregiver_name = friendly_name
        row = existing
    else:
        row = NestaCaregiverLink(
            user_id=user_id,
            caregiver_email=payload.caregiver_email,
            caregiver_name=friendly_name,
        )
        db.add(row)

    has_schedule = (
        db.query(NestaCheckInSchedule)
        .filter(NestaCheckInSchedule.user_id == user_id)
        .first()
    )
    if has_schedule is None:
        db.add(
            NestaCheckInSchedule(
                user_id=user_id,
                set_by_email=payload.caregiver_email,
                set_by_name=friendly_name,
                label="Daily Care Check-in",
                scheduled_time="09:00",
                active=True,
            )
        )

    db.commit()
    db.refresh(row)

    return NestaCaregiverLinkResponse(
        id=row.id,
        caregiver_email=row.caregiver_email,
        caregiver_name=row.caregiver_name,
        signed_up=matched_user is not None,
        created_at=row.created_at,
    )


@router.delete("/caregivers/{link_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_caregiver_link(
    link_id: int,
    user_id: int = Depends(get_current_user_id),
    db: Session = Depends(get_db),
) -> None:
    """Remove a linked caregiver belonging strictly to the authenticated user."""
    row = (
        db.query(NestaCaregiverLink)
        .filter(
            NestaCaregiverLink.id == link_id,
            NestaCaregiverLink.user_id == user_id,
        )
        .first()
    )
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Caregiver link not found.",
        )
    db.delete(row)
    db.commit()


@router.post("/schedules", response_model=NestaCheckInScheduleResponse)
def create_checkin_schedule(
    payload: CreateScheduleRequest,
    user_id: int = Depends(get_current_user_id),
    db: Session = Depends(get_db),
) -> NestaCheckInSchedule:
    """Allow a connected caregiver to add an automatic check-in schedule for a family member."""
    caller = _lookup_user_by_id(db, user_id)
    target_member = _lookup_user_by_email(db, payload.for_member_email)
    if caller is None or target_member is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Connected family member account not found.",
        )
    link = (
        db.query(NestaCaregiverLink)
        .filter(
            NestaCaregiverLink.user_id == target_member[0],
            func.lower(NestaCaregiverLink.caregiver_email) == caller[2],
        )
        .first()
    )
    if link is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This family member has not connected your Gmail as a caregiver.",
        )

    schedule = NestaCheckInSchedule(
        user_id=target_member[0],
        set_by_email=caller[2],
        set_by_name=caller[1],
        label=payload.label.strip(),
        scheduled_time=payload.scheduled_time,
        active=True,
    )
    db.add(schedule)
    db.add(
        NestaNotification(
            user_id=user_id,
            recipient_email=target_member[2],
            sender_name=caller[1],
            kind="checkin_due",
            message=f"{caller[1]} set an automatic check-in: {schedule.label} ({schedule.scheduled_time}).",
            is_read=False,
        )
    )
    db.commit()
    db.refresh(schedule)
    return schedule


@router.post("/checkin-response", response_model=NestaCheckInResponse)
def submit_scheduled_checkin_response(
    payload: CheckInResponseRequest,
    user_id: int = Depends(get_current_user_id),
    db: Session = Depends(get_db),
) -> NestaCheckIn:
    """Save a tap response to a caregiver-scheduled check-in and notify all caregivers."""
    now_utc = datetime.now(timezone.utc)
    resolved_date = (payload.local_date or now_utc.strftime("%Y-%m-%d")).strip()

    if payload.schedule_id is not None:
        schedule = (
            db.query(NestaCheckInSchedule)
            .filter(
                NestaCheckInSchedule.id == payload.schedule_id,
                NestaCheckInSchedule.user_id == user_id,
            )
            .first()
        )
        if schedule is not None:
            schedule.last_completed_date = resolved_date

    entry = NestaCheckIn(
        user_id=user_id,
        status=payload.status,
        mood_note=payload.mood_note.strip(),
    )
    db.add(entry)
    db.flush()

    member = _lookup_user_by_id(db, user_id)
    member_name = member[1] if member else "Family Member"
    notif_kind = "checkin_alert" if payload.status == "needs_help" else "checkin_good"
    notif_msg = (
        f"HELP NEEDED — {member_name}: {entry.mood_note}"
        if payload.status == "needs_help"
        else f"{member_name} completed check-in: {entry.mood_note}"
    )
    notify_linked_caregivers(
        db,
        member_user_id=user_id,
        kind=notif_kind,
        message=notif_msg,
    )
    db.commit()
    db.refresh(entry)
    return entry


@router.post("/sos", response_model=SosAlertResponse)
def send_sos_alert(
    payload: SosAlertRequest,
    user_id: int = Depends(get_current_user_id),
    db: Session = Depends(get_db),
) -> SosAlertResponse:
    """Send an urgent confirmed SOS notification to every linked caregiver."""
    member = _lookup_user_by_id(db, user_id)
    member_name = member[1] if member else "Family Member"
    entry = NestaCheckIn(
        user_id=user_id,
        status="needs_help",
        mood_note=f"SOS ALERT: {payload.note.strip()}",
    )
    db.add(entry)
    notified = notify_linked_caregivers(
        db,
        member_user_id=user_id,
        kind="sos",
        message=f"URGENT SOS from {member_name}: {payload.note.strip()}",
    )
    db.commit()
    return SosAlertResponse(
        status="sos_sent",
        caregivers_notified=notified,
        message=(
            f"SOS alert sent to {notified} caregiver(s)."
            if notified > 0
            else "SOS recorded. Connect a caregiver's Gmail so family receives alerts."
        ),
    )


@router.get("/notifications", response_model=list[NestaNotificationResponse])
def list_notifications(
    unread_only: bool = Query(default=False),
    limit: int = Query(default=20, ge=1, le=50),
    user_id: int = Depends(get_current_user_id),
    db: Session = Depends(get_db),
) -> list[NestaNotification]:
    """Return NESTA care and SOS notifications addressed to the signed-in user's email."""
    current_user = _lookup_user_by_id(db, user_id)
    if current_user is None:
        return []
    query = db.query(NestaNotification).filter(
        func.lower(NestaNotification.recipient_email) == current_user[2]
    )
    if unread_only:
        query = query.filter(NestaNotification.is_read.is_(False))
    return (
        query.order_by(NestaNotification.created_at.desc(), NestaNotification.id.desc())
        .limit(limit)
        .all()
    )


@router.post("/notifications/read-all", status_code=status.HTTP_204_NO_CONTENT)
def mark_notifications_read(
    user_id: int = Depends(get_current_user_id),
    db: Session = Depends(get_db),
) -> None:
    """Mark all notifications addressed to the authenticated user's Gmail as read."""
    current_user = _lookup_user_by_id(db, user_id)
    if current_user is None:
        return
    (
        db.query(NestaNotification)
        .filter(
            func.lower(NestaNotification.recipient_email) == current_user[2],
            NestaNotification.is_read.is_(False),
        )
        .update({"is_read": True}, synchronize_session=False)
    )
    db.commit()
