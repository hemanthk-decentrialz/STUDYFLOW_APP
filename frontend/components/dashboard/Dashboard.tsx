"use client";

import usePreferences from "@/hooks/usePreferences";
import { formatClock, formatStudyTime } from "@/utils/formatDate";
import FocusHistory from "@/components/timer/FocusHistory";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import useDashboardData from "@/hooks/useDashboardData";
import useTimer from "@/hooks/useTimer";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import { LoadingSkeleton } from "@/components/ui/FullPageLoader";
import { startPlannedFocus } from "@/lib/api/state";

function calendarLabel(value: string) {
  return new Date(`${value}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}

export default function Dashboard() {
  const { settings } = usePreferences();
  const { summary, isLoading, error, retry } = useDashboardData();
  const { timer, startFocus } = useTimer();
  const router = useRouter();
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const pendingStart = useRef(false);
  async function handleStart(sessionId?: number) {
    if (pendingStart.current) return;
    if (timer.isRunning) {
      router.push(timer.plannedSessionId ? `/timer?session_id=${timer.plannedSessionId}` : "/timer");
      return;
    }
    pendingStart.current = true;
    setStarting(true); setStartError(null);
    try {
      if (sessionId) await startPlannedFocus(sessionId);
      else await startFocus();
      router.push(sessionId ? `/timer?session_id=${sessionId}` : "/timer");
    }
    catch (failure) { setStartError(failure instanceof Error ? failure.message : "Unable to start. Please try again."); }
    finally { pendingStart.current = false; setStarting(false); }
  }
  if (error && !summary) return <div role="alert"><p>{error}</p><Button variant="secondary" className="dashboard-retry w-auto" onClick={retry}>Retry loading dashboard</Button></div>;
  if (isLoading || !summary) return <div className="today-workspace" aria-busy="true">
    <header className="today-heading"><h1>Today</h1></header>
    <div className="today-focus"><LoadingSkeleton label="Loading today" rows={2} /></div>
    <div className="today-columns">
      <section className="today-section"><h2>Today’s plan</h2><LoadingSkeleton label="Loading study plan" /></section>
      <section className="today-section"><h2>Coming up</h2><LoadingSkeleton label="Loading deadlines" /></section>
    </div>
  </div>;
  const next = summary.nextSession;
  return <div className="today-workspace skeleton-handoff">
    <header className="today-heading"><div><p className="today-eyebrow">YOUR DAY, AT A GLANCE</p><h1>Today</h1><p className="text-muted">{calendarLabel(summary.date)} · {summary.timeZone.replaceAll("_", " ")}</p></div></header>
    {error && <p role="alert">{error} <Button variant="secondary" className="dashboard-retry w-auto" onClick={retry}>Retry refreshing</Button></p>}
    {summary.plannerCount === 0 && <Card className="mb-4">
      <section aria-labelledby="setup-heading">
        <h2 id="setup-heading" className="font-semibold">Plan your first study block</h2>
        <ol className="text-muted mt-2 list-decimal space-y-1 pl-5 text-sm">
          <li>{summary.firstCourseId ? "Course added" : "Add a course you’re taking."}</li>
          <li>Choose a day, time, and duration for your first study block.</li>
        </ol>
        <div className="course-links">
          {summary.firstCourseId
            ? <Link className="control-surface" href={`/planner?setup=1&course_id=${summary.firstCourseId}`}>Plan a study block</Link>
            : <Link className="control-surface" href="/courses?setup=1">Add your first course</Link>}
          <Link className="text-action" href="/planner?sample=1">View a sample week</Link>
        </div>
      </section>
    </Card>}
    <section className="today-focus" aria-labelledby="focus-heading">
      <div><p className="today-eyebrow">{timer.isRunning ? "TIMER IN PROGRESS" : "NEXT STUDY SESSION"}</p>
        <h2 id="focus-heading">{timer.isRunning ? "Keep your momentum." : next?.subject ?? "Make room for focused study."}</h2>
        <p className="text-muted">{next ? `${timer.isRunning ? `Next planned: ${next.subject} · ` : ""}${calendarLabel(next.scheduledDate!)} · ${formatClock(next.time, settings.timeFormat)} · ${formatStudyTime(next.focusMilliseconds, next.durationMinutes)}` : "Choose a subject and a time in your planner, or start a focus block now."}</p>
        {next && <div className="course-links"><Link href={`/notes?course_id=${next.courseId}`} className="control-surface">Open course notes</Link>{next.goalId && <Link href={`/goals?course_id=${next.courseId}&goal_id=${next.goalId}`} className="control-surface">View linked goal</Link>}</div>}
        <p className="today-focus-note">{timer.isRunning ? "Your timer is already running." : next ? "Focus time will count toward this study session." : "Start a focus block or resume your paused timer."}</p>
      </div><div className="today-start"><Button loading={starting} onClick={() => void handleStart(next?.id)}>{timer.isRunning ? "Open running timer" : "Start studying"}</Button>{startError && <p role="alert">{startError}</p>}</div>
    </section>
    {summary.undatedPlannerCount > 0 && <p className="today-notice">{summary.undatedPlannerCount} older session{summary.undatedPlannerCount === 1 ? " is" : "s are"} unscheduled. <Link href="/planner">Assign dates in Planner</Link> to include them here.</p>}
    <div className="today-columns">
      <section className="today-section" aria-labelledby="agenda-heading">
        <div className="today-section-heading"><h2 id="agenda-heading">Today’s plan</h2><span>{summary.todayCompletedCount}/{summary.todaySessionCount} complete</span></div>
        <p className="text-muted text-sm mb-5">{summary.todayPlannedMinutes} minutes planned · Your calendar day</p>
        {summary.todaySessions.length ? <ol className="today-list">{summary.todaySessions.map((session) => <li key={session.id}><time>{formatClock(session.time, settings.timeFormat)}</time><div><strong className={session.completed ? "line-through text-muted" : ""}>{session.subject}</strong><p>{session.durationMinutes} min · {session.completed ? "Completed" : session.priority + " priority"}</p></div><span className="today-status" aria-label={session.completed ? "Completed" : "Planned"}>{session.completed ? "✓" : "—"}</span></li>)}</ol> : <div className="today-empty"><h3>A little space to plan.</h3><p>No sessions scheduled for today. Choose a subject and a time that works for you.</p><Link href="/planner" className="control-surface">Add a session</Link></div>}
        {summary.todaySessionCount > summary.todaySessions.length && <Link className="control-surface today-footer-link" href="/planner">View all sessions</Link>}
      </section>
      <section className="today-section" aria-labelledby="deadlines-heading">
        <div className="today-section-heading"><h2 id="deadlines-heading">Coming up</h2><span>Next 7 days</span></div>
        {summary.overdueGoalCount > 0 && <p className="today-notice">{summary.overdueGoalCount} unfinished goals are overdue.</p>}
        {summary.upcomingGoals.length ? <ol className="today-list">{summary.upcomingGoals.map((goal) => <li key={goal.id}><div><strong>{goal.title}</strong><p>Due {calendarLabel(goal.deadline)} · {goal.completedSessionCount ?? 0} of {goal.linkedSessionCount ?? 0} study sessions complete</p><Link className="text-action" href={`/planner?course_id=${goal.courseId}&goal_id=${goal.id}`}>Plan study time</Link></div></li>)}</ol> : <div className="today-empty"><h3>No deadlines on the horizon.</h3><p>Upcoming deadlines from your goals appear here.</p></div>}
        <div className="course-links"><Link className="control-surface today-footer-link" href="/goals?add_deadline=1">Add a deadline</Link><Link className="control-surface today-footer-link" href="/goals">{summary.overdueGoalCount > 0 ? "Review goals" : "View goals"}</Link></div>
      </section>
    </div>
    <FocusHistory compact />
    <Link href="/analytics" className="control-surface today-footer-link">View study analytics</Link>
    <section className="today-overview" aria-labelledby="overview-heading"><h2 id="overview-heading">Your study space <span>All time</span></h2><dl>
      <div><dt>Sessions completed</dt><dd>{summary.completedPlanner}<small> of {summary.plannerCount} planned</small></dd></div>
      <div><dt>Notes saved</dt><dd>{summary.totalNotes}</dd></div>
    <div><dt>Study plans completed</dt><dd>{summary.completedGoals}<small> of {summary.totalGoals}</small></dd></div>
      <div><dt>Pomodoros completed</dt><dd>{summary.totalSessions}</dd></div>
    </dl></section>
  </div>;
}
