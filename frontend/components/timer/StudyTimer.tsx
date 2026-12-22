"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { CourseSelect } from "@/components/ui/StudyLinks";
import Card from "@/components/ui/Card";
import Button from "@/components/ui/Button";
import useTimer from "@/hooks/useTimer";
import { TimerMode } from "@/types/timer";
import { StudySession } from "@/types/planner";
import { plannerApi } from "@/lib/api/resources";
import { startPlannedFocus } from "@/lib/api/state";
import { formatStudyTime } from "@/utils/formatDate";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faPlay, faPause, faRotateLeft } from "@fortawesome/free-solid-svg-icons";

export default function StudyTimer({ sessionId }: { sessionId?: number }) {
  const { timer, durations, setCourse, startTimer, pauseTimer, resetTimer, changeMode, formatTime } = useTimer();
  const [session, setSession] = useState<StudySession | null>(null);
  const [sessionError, setSessionError] = useState("");
  const [startError, setStartError] = useState("");
  const [starting, setStarting] = useState(false);
  const pendingStart = useRef(false);
  useEffect(() => {
    if (!sessionId) return;
    let controller: AbortController | undefined;
    function refresh(id: number) {
      controller?.abort();
      const request = new AbortController();
      controller = request;
      void plannerApi.get(id, request.signal).then((value) => {
        if (!request.signal.aborted) { setSession(value); setSessionError(""); }
      }).catch((failure) => {
        if (!request.signal.aborted) setSessionError(failure instanceof Error ? failure.message : "Unable to load the planned study session.");
      });
    }
    const reload = () => refresh(sessionId);
    reload();
    window.addEventListener("studyflow-timer-saved", reload);
    return () => { controller?.abort(); window.removeEventListener("studyflow-timer-saved", reload); };
  }, [sessionId]);

  async function startSession(id: number) {
    if (pendingStart.current) return;
    pendingStart.current = true;
    setStarting(true);
    setStartError("");
    try { await startPlannedFocus(id); }
    catch (failure) { setStartError(failure instanceof Error ? failure.message : "Unable to start the study session."); }
    finally { pendingStart.current = false; setStarting(false); }
  }

  const status = timer.isRunning ? "Session in progress" : timer.timeLeft === 0 ? "Session complete" : timer.timeLeft < timer.blockDuration ? "Paused. Pick up where you left off." : "Ready when you are.";
  const plannedFocus = !!sessionId && timer.mode === "Pomodoro";
  return <Card className="timer-workspace">
    {sessionId && <section className="mb-4 space-y-2" aria-label="Planned study session">
      {sessionError ? <p role="alert">{sessionError}</p> : session ? <>
        <h2 className="font-semibold">{session.subject}</h2>
        <p className="text-muted text-sm">{formatStudyTime(session.focusMilliseconds, session.durationMinutes)}{session.completed && " · Complete"}</p>
        <div className="course-links">
          <Link className="text-action" href={`/planner?course_id=${session.courseId}${session.goalId ? `&goal_id=${session.goalId}` : ""}`}>Review study sessions</Link>
          {session.goalId && <Link className="text-action" href={`/goals?course_id=${session.courseId}&goal_id=${session.goalId}`}>View deadline</Link>}
          <Link className="text-action" href={`/notes?course_id=${session.courseId}`}>Course notes</Link>
        </div>
        {!plannedFocus && !session.completed && <Button className="w-auto" loading={starting}
          disabled={timer.isRunning} onClick={() => void startSession(session.id)}>Start study block</Button>}
        {startError && <p role="alert" className="feedback-error">{startError}</p>}
      </> : <p role="status">Loading planned study session...</p>}
    </section>}
    <div className="timer-toolbar"><CourseSelect placeholder="Choose a course" allowEmpty={false} label="Focus course" value={plannedFocus && !timer.isRunning ? session?.courseId : timer.courseId} onChange={setCourse} disabled={timer.isRunning || plannedFocus} /><p>Durations and sound live in <Link className="text-(--primary-text)" href="/settings#focus-preferences">Settings</Link>.</p></div>
    <div className="timer-modes" role="group" aria-label="Timer mode">{(Object.keys(durations) as TimerMode[]).map((mode) => <button type="button" key={mode} aria-pressed={timer.mode === mode} disabled={timer.mode === mode} onClick={() => changeMode(mode)} className="control-surface"><span>{mode}</span><small>{durations[mode] / 60} min</small></button>)}</div>
    <div className="timer-display"><p>{timer.mode}</p><output role="timer" aria-live="off" aria-label={`${timer.mode} time remaining`}>{formatTime(timer.timeLeft)}</output><p>{status}</p></div>
    <div className="timer-actions"><Button onClick={() => {
      if (!plannedFocus) startTimer();
      else if (session) void startSession(session.id);
    }} loading={starting} disabled={timer.isRunning || (plannedFocus && (!session || !!sessionError || session.completed))}><FontAwesomeIcon icon={faPlay} aria-hidden="true" />Start</Button><Button variant="secondary" onClick={pauseTimer} disabled={!timer.isRunning}><FontAwesomeIcon icon={faPause} aria-hidden="true" />Pause</Button><Button variant="secondary" onClick={resetTimer} disabled={starting}><FontAwesomeIcon icon={faRotateLeft} aria-hidden="true" />Reset</Button></div>
    <p className="timer-footnote">{timer.completedSessions} Pomodoros completed · All time<br /><span className="inline-block mt-2">History includes sessions recorded since focus tracking began.</span></p>
  </Card>;
}
