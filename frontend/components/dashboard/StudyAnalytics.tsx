"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import Button from "@/components/ui/Button";
import { LoadingSkeleton } from "@/components/ui/FullPageLoader";
import usePreferences from "@/hooks/usePreferences";
import { getStudyAnalytics } from "@/lib/api/dashboard";
import type { StudyAnalytics as Analytics } from "@/types/api";
import { formatDuration } from "@/utils/formatDate";

function dateLabel(date: string, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat(undefined, { ...options, timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));
}

function shortDate(date: string) {
  return dateLabel(date, { month: "short", day: "numeric" });
}

function MetricBar({ label, seconds, maximum }: { label: string; seconds: number; maximum: number }) {
  return <div className="analytics-bar">
    <div><span>{label}</span><strong>{formatDuration(seconds)}</strong></div>
    <div className="analytics-track" aria-hidden="true"><span style={{ width: `${seconds / Math.max(1, maximum) * 100}%` }} /></div>
  </div>;
}

function AnalyticsContent({ data }: { data: Analytics }) {
  const dayMaximum = Math.max(1, ...data.days.map((day) => day.seconds));
  const planMaximum = Math.max(data.plannedSeconds, data.focusSeconds, data.creditedSeconds);
  const monthMaximum = Math.max(data.monthSeconds, data.previousMonthSeconds);
  const courseMaximum = data.topCourses[0]?.seconds ?? 1;
  const monthlyChange = data.monthChangePercent;

  return <div className="skeleton-handoff">
    <section className="today-overview" aria-labelledby="analytics-week">
      <h2 id="analytics-week">This week <span>{shortDate(data.weekStart)} – {shortDate(data.date)}</span></h2>
      <dl>
        <div><dt>Focus time</dt><dd>{formatDuration(data.focusSeconds)}</dd></div>
        <div><dt>Daily average</dt><dd>{formatDuration(data.averageDailySeconds)}</dd></div>
        <div><dt>Study consistency</dt><dd>{data.activeDays}<small> / {data.elapsedDays} days</small></dd></div>
        <div><dt>Block completion rate</dt><dd>{data.completionRate === null ? "—" : `${data.completionRate}%`}</dd></div>
      </dl>
      <p className="text-muted text-sm mt-4">Includes every calendar day through today, including days without focus time. {data.timeZone.replaceAll("_", " ")}</p>
    </section>
    <div className="today-columns">
      <section className="today-section" aria-labelledby="analytics-daily">
        <h2 id="analytics-daily">Weekly consistency</h2>
        <div className="focus-days" aria-label="Recorded focus time by day">
          {data.days.map((day) => <div key={day.date}>
            <span>{formatDuration(day.seconds)}</span>
            <div className="focus-day-track" aria-hidden="true"><div style={{ height: `${Math.max(day.seconds ? 3 : 0, day.seconds / dayMaximum * 100)}%` }} /></div>
            <time dateTime={day.date}>{dateLabel(day.date, { weekday: "short" })}</time>
          </div>)}
        </div>
        <p className="text-muted text-sm mt-4">{data.activeDays ? `You studied on ${data.activeDays} of ${data.elapsedDays} days so far.` : "Start a focus session to begin tracking your study routine."}</p>
      </section>
      <section className="today-section" aria-labelledby="analytics-courses">
        <h2 id="analytics-courses">Top courses <span className="text-muted text-xs">This week</span></h2>
        {data.topCourses.length ? <ul className="analytics-bars mt-4">
          {data.topCourses.map((course) => <li key={course.courseId}><MetricBar label={course.title} seconds={course.seconds} maximum={courseMaximum} /></li>)}
        </ul> : <p className="text-muted text-sm mt-4">Your most-studied courses will appear here after you record focus time for a course.</p>}
        {data.unassignedSeconds > 0 && <p className="text-muted text-sm mt-4">{formatDuration(data.unassignedSeconds)} recorded without a course.</p>}
      </section>
      <section className="today-section" aria-labelledby="analytics-plan">
        <h2 id="analytics-plan">Planned vs actual</h2>
        <p className="text-muted text-sm mt-2">Study blocks scheduled this week through today.</p>
        <div className="analytics-bars mt-4">
          <MetricBar label="Planned study time" seconds={data.plannedSeconds} maximum={planMaximum} />
          <MetricBar label="Recorded focus time this week" seconds={data.focusSeconds} maximum={planMaximum} />
          <MetricBar label="Credited toward scheduled blocks" seconds={data.creditedSeconds} maximum={planMaximum} />
        </div>
        <p className="text-sm mt-4">{data.plannedBlocks ? `${data.completedBlocks} of ${data.plannedBlocks} scheduled blocks completed.` : "No dated blocks scheduled for this period."} <Link href="/planner" className="text-action">Open planner</Link></p>
        <p className="text-muted text-xs mt-2">Credited time follows the scheduled block even when studied on a different date, and updates when an interval ends. Standalone timers contribute to recorded focus only.</p>
      </section>
      <section className="today-section" aria-labelledby="analytics-month">
        <h2 id="analytics-month">Monthly comparison</h2>
        <p className="text-muted text-sm mt-2">Month to date versus the same day and time last month, or the end of a shorter month.</p>
        <div className="analytics-bars mt-4">
          <MetricBar label={`${shortDate(data.monthStart)} – ${shortDate(data.date)}`} seconds={data.monthSeconds} maximum={monthMaximum} />
          <MetricBar label={`${shortDate(data.previousMonthStart)} – ${shortDate(data.previousThrough)}`} seconds={data.previousMonthSeconds} maximum={monthMaximum} />
        </div>
        <p className="text-sm mt-4">{monthlyChange === null ? "No recorded focus in the comparison period last month." : `${monthlyChange > 0 ? "+" : ""}${monthlyChange}% compared with last month.`}</p>
      </section>
    </div>
  </div>;
}

export default function StudyAnalytics() {
  const { settings } = usePreferences();
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{ key: string; data: Analytics | null; error: string | null } | null>(null);
  const key = `${settings.timeZone}:${settings.weekStartsOn}`;

  useEffect(() => {
    const controller = new AbortController();
    let inFlight = false;
    let pending = false;
    const load = async () => {
      if (inFlight) { pending = true; return; }
      inFlight = true;
      try {
        const data = await getStudyAnalytics(settings.timeZone, controller.signal);
        if (!controller.signal.aborted) setResult({ key, data, error: null });
      } catch (error) {
        if (!controller.signal.aborted) setResult((previous) => ({
          key, data: previous?.key === key ? previous.data : null,
          error: error instanceof Error ? error.message : "Unable to load study analytics.",
        }));
      } finally {
        inFlight = false;
        if (pending && !controller.signal.aborted) { pending = false; void load(); }
      }
    };
    void load();
    const refresh = () => { if (document.visibilityState === "visible") void load(); };
    const interval = setInterval(refresh, 60_000);
    window.addEventListener("studyflow-data-saved", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      controller.abort(); clearInterval(interval);
      window.removeEventListener("studyflow-data-saved", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [key, revision, settings.timeZone]);

  const current = result?.key === key ? result : null;
  return <div className="today-workspace">
    <header className="today-heading"><div><h1>Study analytics</h1><p className="text-muted">Your study habits, focus time and progress over time.</p></div></header>
    {current?.error && <p role="alert" className="feedback-error">{current.error} <Button variant="secondary" className="w-auto" onClick={() => setRevision((value) => value + 1)}>Retry</Button></p>}
    {!current && <LoadingSkeleton label="Loading study analytics" rows={6} />}
    {current?.data && <AnalyticsContent data={current.data} />}
  </div>;
}
