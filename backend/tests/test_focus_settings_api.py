"""Server-authoritative timer, preferences, export and native reset jobs."""

from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

pytestmark = pytest.mark.integration


async def test_timer_conflicts_and_forged_fields(actor):
    timer = await actor.request("GET", "/timers/current")
    assert timer["timeLeft"] == 1500
    started = await actor.request(
        "PATCH",
        "/timers/current",
        {"expectedRevision": timer["revision"], "timer": {"isRunning": True, "timeLeft": 1}},
    )
    assert started["timeLeft"] > 1400  # clients cannot shorten an interval to earn completion
    await actor.request(
        "PATCH",
        "/timers/current",
        {"expectedRevision": timer["revision"], "timer": {"isRunning": False}},
        status=409,
    )
    await actor.request(
        "PATCH",
        "/timers/current",
        {"expectedRevision": started["revision"], "timer": {"completedSessions": 99}},
        status=422,
    )


async def expire_focus(actor, db, started, seconds):
    from uuid import UUID

    from app.models.focus_session import FocusSession
    from app.models.timer import Timer

    async with AsyncSession(db) as session, session.begin():
        focus = await session.scalar(
            select(FocusSession).where(FocusSession.id == UUID(started["activeFocusId"]))
        )
        timer = await session.get(Timer, focus.user_id)
        end = datetime.fromtimestamp(
            int((datetime.now(UTC) - timedelta(seconds=1)).timestamp() * 1000) / 1000, UTC
        )
        focus.started_at = end - timedelta(seconds=seconds)
        focus.planned_end_at = end
        timer.end_at = int(end.timestamp() * 1000)
    return await actor.request("GET", "/timers/current")


async def test_planned_focus_completes_only_its_owned_session_and_updates_goal(
    actor, another_actor, db
):
    other = await another_actor()
    await actor.course()
    due = (datetime.now(UTC) + timedelta(days=1)).date()
    await actor.request(
        "POST",
        "/goals",
        {"id": 7, "courseId": 1, "title": "Midterm", "deadline": due.isoformat()},
        status=201,
    )
    for session_id, study_date in ((8, due), (9, due + timedelta(days=1))):
        await actor.request(
            "POST",
            "/study-sessions",
            {
                "id": session_id,
                "courseId": 1,
                "goalId": 7,
                "scheduledDate": study_date.isoformat(),
                "time": "10:00",
                "durationMinutes": 45,
                "priority": "Medium",
            },
            status=201,
        )
    await other.request("GET", "/study-sessions/8", status=404)
    request = {"expectedRevision": 0, "plannedSessionId": 8, "timer": {"isRunning": True}}
    await other.request("PATCH", "/timers/current", request, status=404)
    await actor.request("PATCH", "/study-sessions/8", {"completed": True}, status=422)
    await actor.request("PATCH", "/goals/7", {"progress": 100}, status=422)

    started = await actor.request("PATCH", "/timers/current", request)
    assert started["courseId"] == 1 and started["timeLeft"] == 1500
    assert started["plannedSessionId"] == 8
    await actor.request(
        "PATCH", "/timers/current", {**request, "expectedRevision": started["revision"]}, status=409
    )
    stopped = await expire_focus(actor, db, started, 1500)
    await actor.request("GET", "/timers/current")
    partial = await actor.request("GET", "/study-sessions/8")
    assert partial["focusMilliseconds"] == 1_500_000 and not partial["completed"]
    assert (await actor.request("GET", "/goals/7"))["progress"] == 27
    await actor.request("PATCH", "/preferences", {"settings": {"theme": "dark"}})
    next_block = await actor.request(
        "PATCH", "/timers/current", {**request, "expectedRevision": stopped["revision"]}
    )
    assert next_block["timeLeft"] == 1200
    stopped = await expire_focus(actor, db, next_block, 1200)
    assert (await actor.request("GET", "/study-sessions/8"))["completed"]
    await actor.request(
        "PATCH", "/timers/current", {**request, "expectedRevision": stopped["revision"]}, status=409
    )
    standalone = await actor.request(
        "PATCH",
        "/timers/current",
        {"expectedRevision": stopped["revision"], "timer": {"isRunning": True, "courseId": 1}},
    )
    assert standalone["plannedSessionId"] is None
    await expire_focus(actor, db, standalone, 1500)
    assert (await actor.request("GET", "/study-sessions/9"))["focusMilliseconds"] == 0
    goal = await actor.request("GET", "/goals/7")
    assert goal["progress"] == 50 and goal["completedSessionCount"] == 1
    assert goal["focusMilliseconds"] == 2_700_000 and goal["plannedMilliseconds"] == 5_400_000
    summary = await actor.request("GET", "/dashboards/summary")
    assert summary["completedPlanner"] == 1 and summary["upcomingGoals"][0]["progress"] == 50


async def test_paused_planned_focus_resumes_without_recounting_elapsed_time(actor, db):
    from uuid import UUID

    from app.models.focus_session import FocusSession
    from app.models.timer import Timer

    await actor.course()
    await actor.request(
        "POST",
        "/study-sessions",
        {"id": 8, "courseId": 1, "time": "10:00", "durationMinutes": 25},
        status=201,
    )
    start = {"plannedSessionId": 8, "timer": {"isRunning": True}}
    first = await actor.request("PATCH", "/timers/current", {**start, "expectedRevision": 0})
    async with AsyncSession(db) as session, session.begin():
        focus = await session.scalar(
            select(FocusSession).where(FocusSession.id == UUID(first["activeFocusId"]))
        )
        timer = await session.get(Timer, focus.user_id)
        focus.started_at -= timedelta(minutes=10)
        focus.planned_end_at -= timedelta(minutes=10)
        timer.end_at -= 600_000
    paused = await actor.request(
        "PATCH",
        "/timers/current",
        {"expectedRevision": first["revision"], "timer": {"isRunning": False}},
    )
    partial = await actor.request("GET", "/study-sessions/8")
    assert partial["focusMilliseconds"] >= 600_000 and not partial["completed"]
    resumed = await actor.request(
        "PATCH", "/timers/current", {**start, "expectedRevision": paused["revision"]}
    )
    assert resumed["timeLeft"] == paused["timeLeft"]
    await expire_focus(actor, db, resumed, resumed["timeLeft"])
    session = await actor.request("GET", "/study-sessions/8")
    assert session["completed"]
    assert 1_500_000 <= session["focusMilliseconds"] < 1_501_000


async def test_completion_recorded_once(actor, db):
    await actor.course()
    started = await actor.request(
        "PATCH",
        "/timers/current",
        {"expectedRevision": 0, "timer": {"isRunning": True, "courseId": 1}},
    )
    first = await expire_focus(actor, db, started, 1500)
    second = await actor.request("GET", "/timers/current")
    assert first["completedSessions"] == second["completedSessions"] == 1
    assert first["timeLeft"] == 0 and first["isRunning"] is False
    history = await actor.request("GET", "/focus-sessions")
    assert history["total"] == 1
    assert history["items"][0]["outcome"] == "completed"
    assert history["items"][0]["seconds"] == 1500


async def test_breaks_do_not_create_focus_history(actor):
    await actor.request(
        "PATCH",
        "/timers/current",
        {"expectedRevision": 0, "timer": {"mode": "Short Break", "isRunning": True}},
    )
    assert (await actor.request("GET", "/focus-sessions"))["total"] == 0


async def test_preferences_partial_update_and_export(actor):
    await actor.request(
        "PATCH",
        "/preferences",
        {"settings": {"theme": "dark", "focusMinutes": 40, "timeZone": "Asia/Kolkata"}},
    )
    saved = await actor.request("GET", "/preferences")
    assert saved["theme"] == "dark" and saved["focusMinutes"] == 40
    assert (await actor.request("GET", "/timers/current"))["timeLeft"] == 2400
    await actor.course()
    await actor.request(
        "POST",
        "/notes",
        {"id": 2, "courseId": 1, "title": "Private", "content": "Study"},
        status=201,
    )
    await actor.request("DELETE", "/notes/2", status=204)
    response = await actor.client.get("/api/v1/data-exports")
    assert response.status_code == 200 and "attachment" in response.headers["content-disposition"]
    assert response.text.startswith('{\n  "formatVersion": 1,')
    assert '\n  "notes": [\n    {' in response.text
    assert response.text.endswith("\n}\n")
    exported = response.json()
    assert len(exported["notes"]) == 1
    assert "password" not in response.text and "token_hash" not in response.text
    assert "users" not in exported and "authSessions" not in exported


@pytest.mark.parametrize(
    "settings",
    [
        {"focusMinutes": 0},
        {"focusMinutes": 121},
        {"completionSound": "yes"},
        {"timeZone": "Invalid/Zone"},
        {"unknown": 1},
    ],
)
async def test_invalid_preferences(actor, settings):
    await actor.request("PATCH", "/preferences", {"settings": settings}, status=422)


async def test_reset_is_owner_scoped_and_preserves_preferences(actor, another_actor):
    other = await another_actor()
    await actor.course()
    await other.course(1, "Other course")
    await actor.request("PATCH", "/preferences", {"settings": {"theme": "dark"}})
    await actor.request("POST", "/data-resets", status=202)
    job = await actor.request("GET", "/data-resets/current")
    assert job["status"] == "completed"
    assert (await actor.request("GET", "/courses"))["total"] == 0
    assert (await actor.request("GET", "/preferences"))["theme"] == "dark"
    assert (await other.request("GET", "/courses"))["total"] == 1
    assert await actor.request("GET", "/users/me")


async def test_weekly_schedule_is_atomic_and_occurrences_can_move_independently(actor):
    await actor.course()
    base = {
        "id": 20,
        "courseId": 1,
        "scheduledDate": "2026-12-28",
        "time": "18:30",
        "durationMinutes": 45,
    }
    await actor.request(
        "POST", "/study-sessions", {**base, "id": 99, "scheduledDate": "2027-01-04"}, status=201
    )
    payload = {**base, "repeatIds": [21, 22]}
    await actor.request("POST", "/study-sessions", payload, status=409)
    await actor.request("GET", "/study-sessions/20", status=404)
    await actor.request("DELETE", "/study-sessions/99", status=204)
    first = await actor.request("POST", "/study-sessions", payload, status=201)
    assert first["id"] == 20
    moved = await actor.request(
        "PATCH", "/study-sessions/21", {"scheduledDate": "2027-01-07", "time": "19:30"}
    )
    assert moved["scheduledDate"] == "2027-01-07" and moved["time"] == "19:30"
    assert (await actor.request("GET", "/study-sessions/22"))["scheduledDate"] == "2027-01-11"
    week = await actor.request(
        "GET", "/study-sessions", params={"date_from": "2027-01-04", "date_to": "2027-01-10"}
    )
    assert [session["id"] for session in week["items"]] == [21]


async def test_dashboard_first_course_uses_current_account_and_active_courses(actor, another_actor):
    other = await another_actor()
    await other.course()
    empty = await actor.request("GET", "/dashboards/summary")
    assert empty["firstCourseId"] is None and empty["plannerCount"] == 0

    await actor.course(resource_id=7)
    ready = await actor.request("GET", "/dashboards/summary")
    assert ready["firstCourseId"] == 7 and ready["plannerCount"] == 0
    await actor.request("DELETE", "/courses/7", status=204)
    assert (await actor.request("GET", "/dashboards/summary"))["firstCourseId"] is None


async def test_dashboard_reminders_summary_and_health(actor):
    await actor.course()
    summary = await actor.request(
        "GET", "/dashboards/summary", params={"time_zone": "Asia/Kolkata"}
    )
    assert summary["totalNotes"] == 0 and summary["timeZone"] == "Asia/Kolkata"
    assert await actor.request("GET", "/reminders") == []
    focus = await actor.request("GET", "/focus-sessions/summary", params={"time_zone": "UTC"})
    assert focus["seconds"] == 0 and len(focus["days"]) == 7
    response = await actor.client.get("/api/v1/health")
    assert response.status_code == 200


async def test_due_reminder_excludes_completed_sessions(actor, db):
    await actor.course()
    await actor.request(
        "PATCH",
        "/preferences",
        {
            "settings": {
                "sessionReminders": True,
                "timeZone": "UTC",
                "reminderLeadMinutes": 15,
                "focusMinutes": 30,
            }
        },
    )
    due = datetime.now(UTC) + timedelta(minutes=10)
    await actor.request(
        "POST",
        "/study-sessions",
        {
            "id": 2,
            "courseId": 1,
            "scheduledDate": due.date().isoformat(),
            "time": due.strftime("%H:%M"),
            "durationMinutes": 30,
            "priority": "Medium",
            "completed": False,
        },
        status=201,
    )
    assert len(await actor.request("GET", "/reminders")) == 1
    started = await actor.request(
        "PATCH",
        "/timers/current",
        {"expectedRevision": 0, "plannedSessionId": 2, "timer": {"isRunning": True}},
    )
    await expire_focus(actor, db, started, 1800)
    assert await actor.request("GET", "/reminders") == []


async def test_application_lifespan_and_migration_metadata(db, monkeypatch):
    import asyncio
    import os
    import subprocess
    import sys
    from unittest.mock import Mock

    from app import main
    from app.core.logging import redact

    listener = Mock()
    monkeypatch.setattr(main, "configure_logging", lambda: listener)
    async with main.app.router.lifespan_context(main.app):
        assert (await main.HealthService().readiness()).status == "ready"
        await asyncio.sleep(0)
    listener.stop.assert_called_once()
    result = await asyncio.to_thread(
        subprocess.run,
        [sys.executable, "-m", "alembic", "check"],
        env=dict(os.environ),
        capture_output=True,
        text=True,
        check=False,
    )
    assert result.returncode == 0, redact(result.stdout + result.stderr)


async def test_completed_focus_course_choices_are_owned_searchable_and_paginated(
    actor, another_actor, db
):
    from uuid import UUID

    from app.models.focus_session import FocusSession

    for course_id, title in [
        (1, "completed Biology"),
        (2, "Paused Physics"),
        (3, "No history"),
        (4, "Completed Chemistry"),
    ]:
        await actor.course(course_id, title)
    other = await another_actor()
    await other.course(9, "Other account")
    start = datetime.now(UTC) - timedelta(days=90)
    async with AsyncSession(db) as session, session.begin():
        for owner, course_id, outcome in [
            (actor, 1, "completed"),
            (actor, 1, "completed"),
            (actor, 4, "completed"),
            (actor, 2, "paused"),
            (actor, 2, "running"),
            (other, 9, "completed"),
        ]:
            session.add(
                FocusSession(
                    user_id=UUID(owner.user["id"]),
                    course_id=course_id,
                    started_at=start,
                    planned_end_at=start + timedelta(minutes=25),
                    ended_at=None if outcome == "running" else start + timedelta(minutes=25),
                    outcome=outcome,
                )
            )
    first = await actor.request("GET", "/courses?has_completed_focus=true&sort_by=title&limit=1")
    second = await actor.request(
        "GET", "/courses?has_completed_focus=true&sort_by=title&limit=1&page=2"
    )
    assert first["total"] == second["total"] == 2
    assert first["total_pages"] == 2
    assert first["items"][0]["id"] == 1
    assert second["items"][0]["id"] == 4
    searched = await actor.request("GET", "/courses?has_completed_focus=true&search=Chemistry")
    assert [item["id"] for item in searched["items"]] == [4]
    excluded = await actor.request("GET", "/courses?has_completed_focus=false")
    assert {item["id"] for item in excluded["items"]} == {2, 3}
    assert (await actor.request("GET", "/courses"))["total"] == 4
