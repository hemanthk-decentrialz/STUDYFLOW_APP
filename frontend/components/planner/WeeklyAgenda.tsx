"use client";

import Link from "next/link";
import { FormEvent, useEffect, useId, useRef, useState } from "react";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import { LoadingSkeleton } from "@/components/ui/FullPageLoader";
import { notify } from "@/components/ui/DataSyncStatus";
import { useAuth } from "@/context/AuthContext";
import usePreferences from "@/hooks/usePreferences";
import { goalApi, plannerApi, ResourceApi, ResourceQuery } from "@/lib/api/resources";
import { Goal } from "@/types/goal";
import { StudySession } from "@/types/planner";
import { calendarDate, formatClock, formatStudyTime } from "@/utils/formatDate";

const dayLabel = new Intl.DateTimeFormat(undefined, {
  weekday: "long", month: "short", day: "numeric", timeZone: "UTC",
});
const rangeLabel = new Intl.DateTimeFormat(undefined, {
  month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
});
// The public example is rendered on both the server and the client.
const sampleStart = "2026-12-14";
const sampleDayLabel = new Intl.DateTimeFormat("en-US", {
  weekday: "long", month: "short", day: "numeric", timeZone: "UTC",
});
const sampleRangeLabel = "Dec 14 – 20, 2026";

function dateAtUtc(day: string) {
  return new Date(`${day}T12:00:00Z`);
}

function shiftDay(day: string, offset: number) {
  const date = dateAtUtc(day);
  date.setUTCDate(date.getUTCDate() + offset);
  return calendarDate(date);
}

async function loadWeekItems<T extends { id: number }>(
  api: ResourceApi<T>, query: ResourceQuery, signal: AbortSignal,
) {
  const limit = 100;
  const first = await api.list({ ...query, limit, page: 1 }, signal);
  const items = new Map(first.items.map((item) => [item.id, item]));
  // Match the API's maximum allowed offset.
  for (let page = 2; page <= Math.min(first.total_pages, 101); page++) {
    const result = await api.list({ ...query, limit, page }, signal);
    for (const item of result.items) items.set(item.id, item);
    if (page >= result.total_pages) break;
  }
  return { items: [...items.values()], truncated: items.size < first.total };
}

type Week = { sessions: StudySession[]; goals: Goal[]; truncated: boolean };
type Move = { session: StudySession; date: string; time: string };
type OnMove = (id: number, changes: Pick<StudySession, "scheduledDate" | "time">) => Promise<StudySession>;

function sampleWeek(days: string[]): Week {
  const sessions: StudySession[] = [
    { id: 1, courseId: 1, goalId: 1, subject: "Databases · SQL practice", scheduledDate: days[0], time: "16:00", durationMinutes: 45, priority: "Medium", completed: true },
    { id: 2, courseId: 2, goalId: 2, subject: "Calculus II · Integration problems", scheduledDate: days[1], time: "17:30", durationMinutes: 30, priority: "Medium", completed: true },
    { id: 3, courseId: 1, goalId: 1, subject: "Databases · Review joins and indexes", scheduledDate: days[2], time: "16:00", durationMinutes: 45, priority: "High", completed: false },
    { id: 4, courseId: 3, goalId: null, subject: "Technical Writing · Edit project proposal", scheduledDate: days[3], time: "18:00", durationMinutes: 40, priority: "Medium", completed: false },
    { id: 5, courseId: 2, goalId: 2, subject: "Calculus II · Check problem set", scheduledDate: days[5], time: "10:00", durationMinutes: 30, priority: "Medium", completed: false },
  ];
  const goals: Goal[] = [
    { id: 1, courseId: 1, subject: "Databases", title: "Databases midterm", deadline: days[4], progress: 50 },
    { id: 2, courseId: 2, subject: "Calculus II", title: "Problem set due", deadline: days[6], progress: 50 },
  ];
  return { sessions, goals, truncated: false };
}

type AgendaProps = { sample: true; onMove?: never } | { sample?: false; onMove: OnMove };

export default function WeeklyAgenda({ sample, onMove }: AgendaProps) {
  const { user } = useAuth();
  const { settings } = usePreferences();
  const heading = useId();
  const today = sample ? sampleStart : calendarDate(new Date(), settings.timeZone);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const anchor = selectedDay ?? today;
  const firstWeekday = settings.weekStartsOn === "monday" ? 1 : 0;
  const start = sample ? sampleStart
    : shiftDay(anchor, -((dateAtUtc(anchor).getUTCDay() - firstWeekday + 7) % 7));
  const end = shiftDay(start, 6);
  const days = Array.from({ length: 7 }, (_, index) => shiftDay(start, index));
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{ key: string; week?: Week; error?: string } | null>(null);
  const [move, setMove] = useState<Move | null>(null);
  const [moveError, setMoveError] = useState("");
  const [moving, setMoving] = useState(false);
  const movePending = useRef(false);
  const resultKey = `${user?.id ?? ""}:${start}`;
  const current = result?.key === resultKey ? result : null;
  const week = sample ? sampleWeek(days) : current?.week;

  useEffect(() => {
    if (sample) return;
    const refresh = () => setRevision((value) => value + 1);
    window.addEventListener("studyflow-data-saved", refresh);
    window.addEventListener("studyflow-resource-restored", refresh);
    return () => {
      window.removeEventListener("studyflow-data-saved", refresh);
      window.removeEventListener("studyflow-resource-restored", refresh);
    };
  }, [sample]);

  useEffect(() => {
    if (sample || !user?.id) return;
    const controller = new AbortController();
    const { signal } = controller;
    void Promise.all([
      loadWeekItems(plannerApi, { date_from: start, date_to: end, sort_by: "scheduled_date" }, signal),
      loadWeekItems(goalApi, { deadline_from: start, deadline_to: end, sort_by: "deadline" }, signal),
    ]).then(([sessions, goals]) => {
      if (!signal.aborted) setResult({
        key: resultKey,
        week: { sessions: sessions.items, goals: goals.items, truncated: sessions.truncated || goals.truncated },
      });
    }).catch((failure) => {
      if (!signal.aborted) {
        setResult({ key: resultKey, error: failure instanceof Error ? failure.message : "Unable to load this week." });
        controller.abort();
      }
    });
    return () => controller.abort();
  }, [start, end, resultKey, revision, user?.id, sample]);

  function showWeek(day: string | null) {
    setSelectedDay(day);
    setMove(null);
    setMoveError("");
  }

  async function saveMove(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!onMove || !move || movePending.current) return;
    if (move.date === move.session.scheduledDate && move.time === move.session.time) {
      setMove(null);
      return;
    }
    movePending.current = true;
    setMoving(true);
    setMoveError("");
    try {
      await onMove(move.session.id, { scheduledDate: move.date, time: move.time });
      showWeek(move.date);
      notify("Study session moved.");
    } catch (failure) {
      setMoveError(failure instanceof Error ? failure.message : "Unable to move this study session.");
    } finally {
      movePending.current = false;
      setMoving(false);
    }
  }

  return (
    <Card className="weekly-agenda">
      <section aria-labelledby={heading}>
        <header className="weekly-agenda-header">
          <div>
            <h2 id={heading} className="font-semibold">Weekly agenda</h2>
            <p className="text-muted text-sm" aria-live="polite">
              {sample ? sampleRangeLabel : rangeLabel.formatRange(dateAtUtc(start), dateAtUtc(end))}
            </p>
          </div>
          {!sample && <div className="course-links" role="group" aria-label="Choose a week">
            <button type="button" className="control-surface" disabled={moving} onClick={() => showWeek(shiftDay(start, -7))}>Previous week</button>
            <button type="button" className="control-surface" disabled={moving} onClick={() => showWeek(null)}>This week</button>
            <button type="button" className="control-surface" disabled={moving} onClick={() => showWeek(shiftDay(start, 7))}>Next week</button>
          </div>}
        </header>
        {sample && <p className="text-muted mt-3 text-sm">Example focus history · 45 min in Databases and 30 min in Calculus II.</p>}
        {!sample && !current && <LoadingSkeleton label="Loading this week" rows={7} />}
        {current?.error && <p className="feedback-error" role="alert">
          {current.error} <button type="button" className="text-action" onClick={() => {
            setResult(null);
            setRevision((value) => value + 1);
          }}>Try again</button>
        </p>}
        {week && <>
          {week.truncated && <p className="text-muted text-sm">Some items could not be shown. Open the session list or Goals to see more.</p>}
          <ol className={`weekly-agenda-days${sample ? "" : " skeleton-handoff"}`}>
            {days.map((day) => {
              const sessions = week.sessions.filter((session) => session.scheduledDate === day)
                .sort((left, right) => left.time.localeCompare(right.time) || left.id - right.id);
              const goals = week.goals.filter((goal) => goal.deadline === day);
              return <li key={day} aria-current={!sample && day === today ? "date" : undefined}>
                <h3 className="font-semibold"><time dateTime={day}>{(sample ? sampleDayLabel : dayLabel).format(dateAtUtc(day))}</time>
                  {!sample && day === today && <span className="text-muted ml-2 text-xs">Today</span>}
                </h3>
                {!sessions.length && !goals.length && <p className="text-muted text-sm">Nothing scheduled</p>}
                <ul className="weekly-agenda-items">
                  {goals.map((goal) => <li key={`goal-${goal.id}`}>
                    <div>
                      {sample ? <p className="font-medium">{goal.title}</p>
                        : <Link className="text-action font-medium" href={`/goals?course_id=${goal.courseId}&goal_id=${goal.id}`}>{goal.title}</Link>}
                      <p className="text-muted text-xs">{goal.progress >= 100 ? "Deadline · Study plan complete" : "Deadline"} · {goal.subject}</p>
                    </div>
                  </li>)}
                  {sessions.map((session) => <li key={`session-${session.id}`}>
                    <div className="weekly-agenda-session">
                      <div>
                        <p className="font-medium">{session.subject}</p>
                        <p className="text-muted text-xs">
                          {formatClock(session.time, sample ? "24h" : settings.timeFormat)} · {sample ? `${session.durationMinutes} min` : formatStudyTime(session.focusMilliseconds, session.durationMinutes)}
                          {session.completed ? " · Complete" : !sample && day < today ? " · Missed" : ""}
                        </p>
                      </div>
                      {!sample && !session.completed && <button type="button" className="text-action"
                        aria-label={`Move ${session.subject} at ${formatClock(session.time, settings.timeFormat)}`}
                        aria-expanded={move?.session.id === session.id} disabled={moving}
                        onClick={() => {
                          setMoveError("");
                          setMove(move?.session.id === session.id ? null : { session, date: day < today ? today : day, time: session.time });
                        }}>Move</button>}
                    </div>
                    {move?.session.id === session.id && <form onSubmit={(event) => void saveMove(event)} className="weekly-agenda-move">
                      <fieldset disabled={moving}>
                        <label>New date<input type="date" required className="input-theme" value={move.date}
                          onChange={(event) => setMove({ ...move, date: event.target.value })} /></label>
                        <label>New time<input type="time" required className="input-theme" value={move.time}
                          onChange={(event) => setMove({ ...move, time: event.target.value })} /></label>
                        <Button type="submit" className="w-auto" loading={moving}>Save move</Button>
                        <button type="button" className="text-action" onClick={() => setMove(null)}>Cancel</button>
                      </fieldset>
                      {moveError && <p className="feedback-error" role="alert">{moveError}</p>}
                    </form>}
                  </li>)}
                </ul>
              </li>;
            })}
          </ol>
        </>}
      </section>
    </Card>
  );
}
