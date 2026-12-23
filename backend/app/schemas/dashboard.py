from datetime import date as CalendarDate
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import BaseModel, Field, field_validator

from app.schemas.goals import GoalResponse
from app.schemas.planner import StudySessionResponse
from app.schemas.resources import RequestModel


class DashboardQuery(RequestModel):
    time_zone: str = Field(default="UTC", max_length=100)

    @field_validator("time_zone")
    @classmethod
    def valid_zone(cls, value: str) -> str:
        try:
            ZoneInfo(value)
        except (ZoneInfoNotFoundError, ValueError) as exc:
            raise ValueError("Choose a valid time zone from the list.") from exc
        return value


class DashboardSummary(BaseModel):
    firstCourseId: int | None = None
    plannerCount: int
    completedGoals: int
    pendingGoals: int
    totalGoals: int
    completionRate: int
    completedPlanner: int
    pendingPlanner: int
    plannerCompletionRate: int
    totalNotes: int
    totalSessions: int
    activeGoalTitle: str
    date: CalendarDate
    timeZone: str
    todaySessions: list[StudySessionResponse]
    nextSession: StudySessionResponse | None
    upcomingGoals: list[GoalResponse]
    todaySessionCount: int
    todayCompletedCount: int
    todayPlannedMinutes: int
    undatedPlannerCount: int
    overdueGoalCount: int


class AnalyticsDay(BaseModel):
    date: CalendarDate
    seconds: int


class AnalyticsCourse(BaseModel):
    courseId: int
    title: str
    seconds: int


class StudyAnalytics(BaseModel):
    date: CalendarDate
    timeZone: str
    weekStart: CalendarDate
    days: list[AnalyticsDay]
    focusSeconds: int
    averageDailySeconds: int
    activeDays: int
    elapsedDays: int
    topCourses: list[AnalyticsCourse]
    unassignedSeconds: int
    plannedSeconds: int
    creditedSeconds: int
    plannedBlocks: int
    completedBlocks: int
    completionRate: int | None
    monthStart: CalendarDate
    previousMonthStart: CalendarDate
    previousThrough: CalendarDate
    monthSeconds: int
    previousMonthSeconds: int
    monthChangePercent: float | None
