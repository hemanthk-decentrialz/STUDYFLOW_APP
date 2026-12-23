from datetime import UTC, date, datetime, timedelta
from uuid import UUID
from zoneinfo import ZoneInfo

import httpx
import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.focus_session import FocusSession
from app.models.settings import Settings
from app.models.study_session import StudySession
from app.services import analytics

pytestmark = pytest.mark.integration

ZONE = ZoneInfo("Asia/Kolkata")
NOW = datetime(2026, 12, 10, 12, tzinfo=ZONE)


class FrozenDateTime(datetime):
    @classmethod
    def now(cls, tz=None):
        return NOW.astimezone(tz)


async def test_analytics_empty_and_protected(actor, monkeypatch):
    monkeypatch.setattr(analytics, "datetime", FrozenDateTime)
    result = await actor.request("GET", "/dashboards/analytics?time_zone=Asia/Kolkata")
    assert result["weekStart"] == "2026-12-07"
    assert result["elapsedDays"] == 4
    assert result["days"] == [{"date": f"2026-12-{day:02d}", "seconds": 0} for day in range(7, 11)]
    assert result["focusSeconds"] == result["averageDailySeconds"] == result["activeDays"] == 0
    assert result["topCourses"] == []
    assert result["unassignedSeconds"] == 0
    assert result["plannedBlocks"] == result["completedBlocks"] == 0
    assert result["completionRate"] is None and result["monthChangePercent"] is None
    await actor.request("GET", "/dashboards/analytics?time_zone=Invalid/Zone", status=422)
    from app.main import app

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://localhost:8000"
    ) as anonymous:
        assert (await anonymous.get("/api/v1/dashboards/analytics")).status_code == 401


async def test_analytics_aggregates_boundaries_and_owned_plan(
    actor, another_actor, db, monkeypatch
):
    monkeypatch.setattr(analytics, "datetime", FrozenDateTime)
    other = await another_actor()
    await actor.course(title="Databases")
    await other.course(title="Other account")
    owner = UUID(actor.user["id"])
    other_owner = UUID(other.user["id"])

    def interval(user_id, start, minutes, course_id=1):
        end = start + timedelta(minutes=minutes)
        return FocusSession(
            user_id=user_id,
            course_id=course_id,
            started_at=start,
            planned_end_at=end,
            ended_at=end,
            outcome="completed",
        )

    def block(resource_id, scheduled_date, **overrides):
        values = dict(
            user_id=owner,
            id=resource_id,
            course_id=1,
            subject="Databases",
            scheduled_date=scheduled_date,
            time=f"{resource_id + 10:02d}:00",
            duration_minutes=30,
        )
        return StudySession(**(values | overrides))

    async with AsyncSession(db) as session, session.begin():
        settings = await session.get(Settings, owner)
        settings.preferences = settings.preferences | {
            "weekStartsOn": "sunday",
            "studyTracking": {
                "sessionId": None,
                "milliseconds": {"1": 2_000_000, "2": 900_000, "3": 1_800_000},
            },
        }
        session.add_all(
            [
                block(1, date(2026, 12, 7)),
                block(2, date(2026, 12, 9)),
                block(3, date(2026, 12, 8), deleted_at=NOW),
                block(4, date(2026, 12, 11)),
                block(5, None),
                block(6, date(2026, 12, 8), user_id=other_owner),
                interval(owner, datetime(2026, 12, 6, 23, 55, tzinfo=ZONE), 15),
                interval(owner, datetime(2026, 12, 9, 10, tzinfo=ZONE), 30, None),
                interval(owner, datetime(2026, 12, 1, 10, tzinfo=ZONE), 15),
                interval(owner, datetime(2026, 11, 10, 11, 45, tzinfo=ZONE), 30),
                interval(owner, datetime(2026, 11, 11, 11, tzinfo=ZONE), 60),
                interval(other_owner, datetime(2026, 12, 9, 10, tzinfo=ZONE), 90),
            ]
        )

    result = await actor.request("GET", "/dashboards/analytics?time_zone=Asia/Kolkata")
    assert result["weekStart"] == "2026-12-06"
    assert [day["seconds"] for day in result["days"]] == [300, 600, 0, 1800, 0]
    assert (result["focusSeconds"], result["activeDays"], result["elapsedDays"]) == (2700, 3, 5)
    assert result["averageDailySeconds"] == 540
    assert result["topCourses"] == [
        {"courseId": 1, "title": "Databases", "seconds": 900},
    ]
    assert result["unassignedSeconds"] == 1800
    assert (result["plannedSeconds"], result["creditedSeconds"]) == (3600, 2700)
    assert (result["plannedBlocks"], result["completedBlocks"], result["completionRate"]) == (
        2,
        1,
        50,
    )
    assert (result["monthSeconds"], result["previousMonthSeconds"]) == (3600, 900)
    assert result["monthChangePercent"] == 300


async def test_analytics_counts_repeated_midnight_hour(actor, db, monkeypatch):
    now = datetime(2026, 11, 1, 12, tzinfo=ZoneInfo("America/Havana"))
    monkeypatch.setattr(FrozenDateTime, "now", classmethod(lambda cls, tz=None: now.astimezone(tz)))
    monkeypatch.setattr(analytics, "datetime", FrozenDateTime)
    await actor.course()
    start = datetime(2026, 11, 1, 4, 30, tzinfo=UTC)
    end = start + timedelta(hours=1)
    async with AsyncSession(db) as session, session.begin():
        session.add(
            FocusSession(
                user_id=UUID(actor.user["id"]),
                course_id=1,
                started_at=start,
                planned_end_at=end,
                ended_at=end,
                outcome="completed",
            )
        )

    result = await actor.request("GET", "/dashboards/analytics?time_zone=America/Havana")
    assert result["days"][-1] == {"date": "2026-11-01", "seconds": 3600}
    assert (
        result["focusSeconds"]
        == result["monthSeconds"]
        == result["topCourses"][0]["seconds"]
        == 3600
    )
