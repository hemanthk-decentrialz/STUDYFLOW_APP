from datetime import UTC, date, datetime, timedelta
from typing import Any

from sqlalchemy import func, select, text

from app.models.study_session import StudySession
from app.repositories.owned import OwnedRepository

# Daily rows include zero-study days. Each focus interval is clipped at midnight
# and at the requested cutoff, including intervals that cross a local day boundary.
FOCUS_ANALYTICS = text("""
WITH focus AS MATERIALIZED (
    SELECT course_id, started_at,
           LEAST(COALESCE(ended_at, :as_of), planned_end_at, :as_of) AS end_at
    FROM focus_session
    WHERE user_id = :owner
      AND started_at >= :history_start
      AND started_at < :as_of
      AND planned_end_at > :previous_start
), calendar AS (
    SELECT day, start_at, end_at
    FROM unnest(CAST(:days AS date[]), CAST(:day_starts AS timestamptz[]),
                CAST(:day_ends AS timestamptz[])) AS days(day, start_at, end_at)
), daily AS (
    SELECT calendar.day,
           COALESCE(SUM(EXTRACT(EPOCH FROM
               LEAST(focus.end_at, calendar.end_at) -
               GREATEST(focus.started_at, calendar.start_at)
           )) FILTER (WHERE focus.started_at IS NOT NULL), 0) AS seconds
    FROM calendar
    LEFT JOIN focus ON focus.started_at < calendar.end_at
                   AND focus.end_at > calendar.start_at
                   AND focus.end_at > focus.started_at
    GROUP BY calendar.day
), course_totals AS (
    SELECT focus.course_id, COALESCE(course.title, 'Unassigned') AS title,
           FLOOR(SUM(EXTRACT(EPOCH FROM focus.end_at -
               GREATEST(focus.started_at, :week_start_at))))::bigint AS seconds
    FROM focus
    LEFT JOIN course ON course.id = focus.course_id AND course.user_id = :owner
    WHERE focus.end_at > GREATEST(focus.started_at, :week_start_at)
    GROUP BY focus.course_id, course.title
), top_courses AS (
    SELECT course_id, title, seconds
    FROM course_totals
    WHERE course_id IS NOT NULL AND seconds >= 1
    ORDER BY seconds DESC, title, course_id
    LIMIT 5
), monthly AS (
    SELECT COALESCE(SUM(GREATEST(0, EXTRACT(EPOCH FROM
               end_at - GREATEST(started_at, :month_start_at)))), 0) AS current_seconds,
           COALESCE(SUM(GREATEST(0, EXTRACT(EPOCH FROM
               LEAST(end_at, :previous_end_at) - GREATEST(started_at, :previous_start)
           ))), 0) AS previous_seconds
    FROM focus
)
SELECT (SELECT jsonb_agg(jsonb_build_object('date', day, 'seconds', FLOOR(seconds))
                         ORDER BY day) FROM daily) AS days,
       (SELECT FLOOR(SUM(seconds)) FROM daily)::bigint AS "focusSeconds",
       (SELECT FLOOR(AVG(seconds)) FROM daily)::bigint AS "averageDailySeconds",
       (SELECT COUNT(*) FILTER (WHERE seconds >= 1) FROM daily) AS "activeDays",
       (SELECT COUNT(*) FROM daily) AS "elapsedDays",
       COALESCE((SELECT jsonb_agg(jsonb_build_object(
           'courseId', course_id, 'title', title, 'seconds', seconds
       ) ORDER BY seconds DESC, title, course_id NULLS LAST) FROM top_courses), '[]'::jsonb)
           AS "topCourses",
       COALESCE((SELECT seconds FROM course_totals WHERE course_id IS NULL), 0)
           AS "unassignedSeconds",
       FLOOR(monthly.current_seconds)::bigint AS "monthSeconds",
       FLOOR(monthly.previous_seconds)::bigint AS "previousMonthSeconds"
FROM monthly
""")


class AnalyticsRepository(OwnedRepository):
    async def focus_metrics(
        self,
        now: datetime,
        week_start: datetime,
        month_start: datetime,
        previous_start: datetime,
        previous_end: datetime,
    ) -> dict[str, Any]:
        # Derive all local midnights with the same timezone rules as the service.
        boundaries = [
            week_start + timedelta(days=offset)
            for offset in range((now.date() - week_start.date()).days + 2)
        ]
        params = {
            "owner": self.user_id,
            "as_of": now,
            "history_start": previous_start.astimezone(UTC) - timedelta(hours=2),
            "previous_start": previous_start,
            "previous_end_at": previous_end,
            "week_start_at": week_start,
            "month_start_at": month_start,
            "days": [boundary.date() for boundary in boundaries[:-1]],
            "day_starts": [boundary.astimezone(UTC) for boundary in boundaries[:-1]],
            "day_ends": [boundary.astimezone(UTC) for boundary in boundaries[1:]],
        }
        return dict((await self.session.execute(FOCUS_ANALYTICS, params)).one()._mapping)

    async def plan_metrics(self, start: date, end: date) -> dict[str, Any]:
        blocks = (
            select(
                StudySession.planned_milliseconds.label("planned"),
                StudySession.focus_milliseconds.label("credited"),
            )
            .where(
                StudySession.user_id == self.user_id,
                StudySession.deleted_at.is_(None),
                StudySession.scheduled_date.between(start, end),
            )
            .subquery()
        )
        statement = select(
            func.count().label("plannedBlocks"),
            func.count().filter(blocks.c.credited >= blocks.c.planned).label("completedBlocks"),
            func.floor(func.coalesce(func.sum(blocks.c.planned), 0) / 1000).label("plannedSeconds"),
            func.floor(
                func.coalesce(func.sum(func.least(blocks.c.planned, blocks.c.credited)), 0) / 1000
            ).label("creditedSeconds"),
        ).select_from(blocks)
        return dict((await self.session.execute(statement)).one()._mapping)
