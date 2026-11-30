"""Tests for NESTA models, Gmail caregiver links, scheduled check-ins, SOS notifications, and isolation."""

import os
import tempfile
import unittest
from pathlib import Path

from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy import create_engine, inspect
from sqlalchemy.orm import sessionmaker

from agents.nesta.routes import (
    CheckInResponseRequest,
    ConnectCaregiverRequest,
    CreateScheduleRequest,
    SosAlertRequest,
    add_caregiver_link,
    create_checkin_schedule,
    get_nesta_overview,
    list_notifications,
    mark_notifications_read,
    remove_caregiver_link,
    send_sos_alert,
    submit_scheduled_checkin_response,
)
from agents.nesta.tools import (
    CompleteReminderArgs,
    ConnectCaregiverArgs,
    ListCaregiversArgs,
    ListCheckInsArgs,
    ListRemindersArgs,
    LogCheckInArgs,
    SaveReminderArgs,
    ScheduleCheckInArgs,
    TOOLS as NESTA_TOOLS,
    TriggerSosArgs,
    complete_reminder_handler,
    connect_caregiver_handler,
    list_caregivers_handler,
    list_checkins_handler,
    list_reminders_handler,
    log_checkin_handler,
    save_reminder_handler,
    schedule_checkin_handler,
    trigger_sos_handler,
)
from apps.api.auth import get_current_user, register
from apps.api.main import create_app
from apps.api.schemas import RegisterRequest
from core import database
from core.config import get_settings
from core.database import Base


class NestaAgentTests(unittest.TestCase):
    """Verify NESTA registration, Gmail links, automatic check-ins, SOS alerts, and isolation."""

    def test_nesta_registered_and_isolated_per_user_with_gmail_caregiver_link(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            db_path = Path(tmp) / "nesta_test.db"
            prev_secret = os.environ.get("JWT_SECRET")
            os.environ["JWT_SECRET"] = "test-secret-key-for-nesta-unit-tests"
            get_settings.cache_clear()

            engine = create_engine(
                f"sqlite:///{db_path}",
                connect_args={"check_same_thread": False},
            )
            prev_engine = database.engine
            prev_session_local = database.SessionLocal
            database.engine = engine
            TestSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
            database.SessionLocal = TestSessionLocal
            Base.metadata.create_all(bind=engine)

            try:
                app = create_app()
                table_names = set(inspect(engine).get_table_names())
                self.assertIn("nesta_checkins", table_names)
                self.assertIn("nesta_reminders", table_names)
                self.assertIn("nesta_caregiver_links", table_names)
                self.assertIn("nesta_checkin_schedules", table_names)
                self.assertIn("nesta_notifications", table_names)
                self.assertIn("/agents/nesta/overview", app.openapi()["paths"])
                self.assertIn("/agents/nesta/sos", app.openapi()["paths"])
                self.assertIn("/agents/nesta/schedules", app.openapi()["paths"])
                self.assertIn("/agents/nesta/notifications", app.openapi()["paths"])

                loaded_tools = app.state.agent_tools.get("nesta", {})
                self.assertEqual(
                    set(loaded_tools.keys()),
                    {
                        "log_checkin",
                        "save_reminder",
                        "complete_reminder",
                        "connect_caregiver",
                        "schedule_checkin",
                        "trigger_sos",
                        "list_reminders",
                        "list_checkins",
                        "list_caregivers",
                    },
                )
                tool_by_name = {tool.name: tool for tool in NESTA_TOOLS}
                for mutating in (
                    "log_checkin",
                    "save_reminder",
                    "complete_reminder",
                    "connect_caregiver",
                    "schedule_checkin",
                    "trigger_sos",
                ):
                    self.assertTrue(tool_by_name[mutating].requires_confirmation)
                for readonly in ("list_reminders", "list_checkins", "list_caregivers"):
                    self.assertFalse(tool_by_name[readonly].requires_confirmation)

                with TestSessionLocal() as db:
                    with self.assertRaises(HTTPException) as unauth_ctx:
                        get_current_user(credentials=None, db=db)
                    self.assertEqual(unauth_ctx.exception.status_code, 401)

                    reg_elder = register(
                        RegisterRequest(
                            name="Asha Rao",
                            email="asha@gmail.com",
                            password="password123",
                        ),
                        db=db,
                    )
                    reg_caregiver = register(
                        RegisterRequest(
                            name="Priya Rao",
                            email="priya@gmail.com",
                            password="password123",
                        ),
                        db=db,
                    )
                    reg_stranger = register(
                        RegisterRequest(
                            name="Stranger User",
                            email="stranger@gmail.com",
                            password="password123",
                        ),
                        db=db,
                    )

                    elder = get_current_user(
                        credentials=HTTPAuthorizationCredentials(
                            scheme="Bearer",
                            credentials=reg_elder.access_token,
                        ),
                        db=db,
                    )
                    caregiver = get_current_user(
                        credentials=HTTPAuthorizationCredentials(
                            scheme="Bearer",
                            credentials=reg_caregiver.access_token,
                        ),
                        db=db,
                    )
                    stranger = get_current_user(
                        credentials=HTTPAuthorizationCredentials(
                            scheme="Bearer",
                            credentials=reg_stranger.access_token,
                        ),
                        db=db,
                    )

                # Elder logs a check-in and saves a personal reminder
                checkin = log_checkin_handler(
                    LogCheckInArgs(status="good", mood_note="Slept well and had breakfast."),
                    elder.id,
                )
                self.assertEqual(checkin["status"], "good")

                reminder = save_reminder_handler(
                    SaveReminderArgs(
                        title="Take evening BP tablet",
                        schedule_time="8:00 PM",
                        created_by_role="elderly",
                    ),
                    elder.id,
                )
                self.assertEqual(reminder["status"], "pending")

                # Elder connects caregiver by Gmail
                linked = connect_caregiver_handler(
                    ConnectCaregiverArgs(
                        caregiver_email="Priya@gmail.com",
                        caregiver_name="Priya (Daughter)",
                    ),
                    elder.id,
                )
                self.assertEqual(linked["caregiver_email"], "priya@gmail.com")
                self.assertEqual(linked["connection_state"], "connected")

                # Caregiver sets an automatic daily check-in schedule for Elder
                sched = schedule_checkin_handler(
                    ScheduleCheckInArgs(
                        for_member_email="asha@gmail.com",
                        label="Afternoon Medicine Check",
                        scheduled_time="14:00",
                    ),
                    caregiver.id,
                )
                self.assertEqual(sched["scheduled_time"], "14:00")

                # Stranger cannot read elder's items, complete reminders, set schedules, or save reminders
                self.assertEqual(list_reminders_handler(ListRemindersArgs(), stranger.id)["count"], 0)
                self.assertEqual(list_checkins_handler(ListCheckInsArgs(), stranger.id)["count"], 0)
                self.assertIn(
                    "error",
                    complete_reminder_handler(
                        CompleteReminderArgs(reminder_id=reminder["id"]),
                        stranger.id,
                    ),
                )
                self.assertIn(
                    "error",
                    save_reminder_handler(
                        SaveReminderArgs(
                            title="Unauthorized reminder",
                            schedule_time="9:00 PM",
                            for_member_email="asha@gmail.com",
                        ),
                        stranger.id,
                    ),
                )
                self.assertIn(
                    "error",
                    schedule_checkin_handler(
                        ScheduleCheckInArgs(
                            for_member_email="asha@gmail.com",
                            label="Unauthorized",
                            scheduled_time="10:00",
                        ),
                        stranger.id,
                    ),
                )

                # Connected caregiver sees elder in list_caregivers & can save a reminder
                caregiver_links = list_caregivers_handler(ListCaregiversArgs(), caregiver.id)
                self.assertEqual(len(caregiver_links["caring_for"]), 1)
                self.assertEqual(caregiver_links["caring_for"][0]["member_email"], "asha@gmail.com")

                caregiver_rem = save_reminder_handler(
                    SaveReminderArgs(
                        title="Drink warm water before sleep",
                        schedule_time="9:30 PM",
                        for_member_email="asha@gmail.com",
                    ),
                    caregiver.id,
                )
                self.assertEqual(caregiver_rem["created_by_role"], "caregiver")

                # Elder completes reminder and triggers SOS voice tool
                completed = complete_reminder_handler(
                    CompleteReminderArgs(reminder_id=reminder["id"]),
                    elder.id,
                )
                self.assertEqual(completed["status"], "completed")

                sos_tool_res = trigger_sos_handler(
                    TriggerSosArgs(note="Need help from family"),
                    elder.id,
                )
                self.assertEqual(sos_tool_res["caregivers_notified"], 1)

                with TestSessionLocal() as db:
                    # Before answering today's scheduled check-ins at 15:00, both 09:00 and 14:00 are due automatically
                    overview_due = get_nesta_overview(
                        limit=20,
                        local_date="2026-11-30",
                        local_time="15:00",
                        user_id=elder.id,
                        db=db,
                    )
                    self.assertGreaterEqual(len(overview_due.due_checkins), 2)

                    # Elder taps "Doing Good" on the scheduled check-in -> no longer due today & notifies caregiver
                    first_due = overview_due.due_checkins[0]
                    submit_scheduled_checkin_response(
                        CheckInResponseRequest(
                            schedule_id=first_due.id,
                            status="good",
                            mood_note="Feeling fresh",
                            local_date="2026-11-30",
                        ),
                        user_id=elder.id,
                        db=db,
                    )
                    overview_after = get_nesta_overview(
                        limit=20,
                        local_date="2026-11-30",
                        local_time="15:00",
                        user_id=elder.id,
                        db=db,
                    )
                    self.assertEqual(
                        len(overview_after.due_checkins),
                        len(overview_due.due_checkins) - 1,
                    )

                    # Elder triggers SOS route -> Caregiver receives SOS notification, Stranger receives 0
                    sos_res = send_sos_alert(
                        SosAlertRequest(note="Fell near kitchen"),
                        user_id=elder.id,
                        db=db,
                    )
                    self.assertEqual(sos_res.caregivers_notified, 1)

                    cg_notifs = list_notifications(
                        unread_only=True,
                        limit=20,
                        user_id=caregiver.id,
                        db=db,
                    )
                    self.assertTrue(any(n.kind == "sos" for n in cg_notifs))
                    self.assertTrue(any(n.kind == "checkin_good" for n in cg_notifs))

                    stranger_notifs = list_notifications(
                        unread_only=False,
                        limit=20,
                        user_id=stranger.id,
                        db=db,
                    )
                    self.assertEqual(len(stranger_notifs), 0)

                    mark_notifications_read(user_id=caregiver.id, db=db)
                    unread_after = list_notifications(
                        unread_only=True,
                        limit=20,
                        user_id=caregiver.id,
                        db=db,
                    )
                    self.assertEqual(len(unread_after), 0)

                    # Caregiver schedule REST endpoint enforces link & works cleanly
                    with self.assertRaises(HTTPException):
                        create_checkin_schedule(
                            CreateScheduleRequest(
                                for_member_email="asha@gmail.com",
                                label="Forbidden",
                                scheduled_time="11:00",
                            ),
                            user_id=stranger.id,
                            db=db,
                        )
                    added_sched = create_checkin_schedule(
                        CreateScheduleRequest(
                            for_member_email="asha@gmail.com",
                            label="Bedtime Check",
                            scheduled_time="21:30",
                        ),
                        user_id=caregiver.id,
                        db=db,
                    )
                    self.assertEqual(added_sched.label, "Bedtime Check")

                    pending_cg = add_caregiver_link(
                        ConnectCaregiverRequest(
                            caregiver_email="future_caregiver@gmail.com",
                            caregiver_name="Son",
                        ),
                        user_id=elder.id,
                        db=db,
                    )
                    self.assertFalse(pending_cg.signed_up)
                    with self.assertRaises(HTTPException):
                        remove_caregiver_link(link_id=pending_cg.id, user_id=stranger.id, db=db)
                    remove_caregiver_link(link_id=pending_cg.id, user_id=elder.id, db=db)
            finally:
                database.engine = prev_engine
                database.SessionLocal = prev_session_local
                Base.metadata.drop_all(bind=engine)
                engine.dispose()
                if prev_secret is None:
                    os.environ.pop("JWT_SECRET", None)
                else:
                    os.environ["JWT_SECRET"] = prev_secret
                get_settings.cache_clear()


if __name__ == "__main__":
    unittest.main()
