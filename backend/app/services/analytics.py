from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from app.repositories.analytics import AnalyticsRepository
from app.schemas.dashboard import StudyAnalytics
from app.services.timer import TimerService


class AnalyticsService:
    def __init__(self, repository: AnalyticsRepository, timer: TimerService) -> None:
        self.repository = repository
        self.timer = timer

    async def summary(self, time_zone: str) -> StudyAnalytics:
        # Settle an expired timer before reading the plan's credited totals.
        await self.timer.get_timer()
        preferences = await self.timer.preferences.get_settings()
        now = datetime.now(ZoneInfo(time_zone))
        midnight = now.replace(hour=0, minute=0, second=0, microsecond=0, fold=0)
        first_weekday = 0 if preferences.weekStartsOn == "monday" else 6
        week_start = midnight - timedelta(days=(now.weekday() - first_weekday) % 7)
        month_start = midnight.replace(day=1)
        previous_last = month_start - timedelta(days=1)
        previous_start = previous_last.replace(day=1)
        previous_days = previous_last.day
        previous_through = previous_start.replace(day=min(now.day, previous_days)).date()
        previous_end = (
            month_start
            if now.day > previous_days
            else now.replace(year=previous_start.year, month=previous_start.month)
        )
        focus = await self.repository.focus_metrics(
            now, week_start, month_start, previous_start, previous_end
        )
        plan = await self.repository.plan_metrics(week_start.date(), now.date())
        previous_seconds = focus["previousMonthSeconds"]
        planned_blocks = plan["plannedBlocks"]
        return StudyAnalytics.model_validate(
            {
                **focus,
                **plan,
                "date": now.date(),
                "timeZone": time_zone,
                "weekStart": week_start.date(),
                "monthStart": month_start.date(),
                "previousMonthStart": previous_start.date(),
                "previousThrough": previous_through,
                "completionRate": (
                    (plan["completedBlocks"] * 100 + planned_blocks // 2) // planned_blocks
                    if planned_blocks
                    else None
                ),
                "monthChangePercent": (
                    round((focus["monthSeconds"] - previous_seconds) * 100 / previous_seconds, 1)
                    if previous_seconds
                    else None
                ),
            }
        )
