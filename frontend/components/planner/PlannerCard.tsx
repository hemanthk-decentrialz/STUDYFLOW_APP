"use client";

import { useState } from "react";
import Link from "next/link";
import usePreferences from "@/hooks/usePreferences";
import { formatClock } from "@/utils/formatDate";
import { GoalSelect } from "@/components/ui/StudyLinks";
import PlannerForm from "./PlannerForm";
import Card from "@/components/ui/Card";
import { EditIconButton } from "@/components/ui/Button";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faTrash, faCheck, faClock, faHourglassHalf } from "@fortawesome/free-solid-svg-icons";
import { StudySession } from "@/types/planner";

type Props = {
  session: StudySession;
  onDelete: (id: number) => void;
  onSave: (id: number, values: Partial<StudySession>) => Promise<StudySession>;
  onToggle: (id: number) => void;
  onSchedule: (id: number, date: string) => void;
  onGoal: (id: number, goalId: number | null) => void;
};

export default function PlannerCard({ session, onDelete, onToggle, onSchedule, onGoal, onSave }: Props) {
  const [linking, setLinking] = useState(false);
  const [editing, setEditing] = useState(false);
  const { settings } = usePreferences();
  const priorityColor = session.priority === "High" ? "var(--danger-text)" : session.priority === "Medium" ? "var(--warning-text)" : "var(--success-text)";
  if (editing) return <PlannerForm session={session} onCancel={() => setEditing(false)} onSave={({ courseId, goalId, scheduledDate, time, durationMinutes, priority }) => onSave(session.id, { courseId, goalId, scheduledDate, time, durationMinutes, priority })} />;
  return <Card className={`planner-card${session.completed ? " opacity-80" : ""}`}>
    <div className="planner-card-top"><div className="planner-card-title">
      <button type="button" className="control-surface planner-complete" aria-pressed={session.completed} aria-label={`${session.completed ? "Mark pending" : "Complete"} ${session.subject}`} onClick={() => onToggle(session.id)}>{session.completed && <FontAwesomeIcon icon={faCheck} aria-hidden="true" />}</button>
      <div className="flex min-w-0 items-center gap-1">
        <h2 className={session.completed ? "line-through opacity-60" : undefined}>{session.subject}</h2>
        <EditIconButton label="Edit session" onClick={() => setEditing(true)} />
      </div>
    </div><span className="planner-priority" style={{ color: priorityColor }}>{session.priority} priority</span></div>
    <div className="planner-details"><span><FontAwesomeIcon icon={faClock} aria-hidden="true" />{formatClock(session.time, settings.timeFormat)}</span><span><FontAwesomeIcon icon={faHourglassHalf} aria-hidden="true" />{session.durationMinutes ? `${session.durationMinutes} min` : "Duration not set"}</span>
      <span className="planner-date"><input type="date" aria-label={`Study date for ${session.subject}`} className="input-theme" value={session.scheduledDate ?? ""} onChange={(event) => { if (event.target.value) onSchedule(session.id, event.target.value); }} /></span>
    </div>
    <div className="planner-footer"><div className="course-links"><span className="planner-linked-actions"><button type="button" className="planner-goal-link text-action" aria-expanded={linking} onClick={() => setLinking(!linking)}>{linking ? "Close goal selector" : session.goalId ? "Change linked goal" : "Link a goal"}</button><Link className="text-action" href={`/notes?course_id=${session.courseId}`}>Course notes</Link></span>{session.goalId && <Link className="text-action" href={`/goals?course_id=${session.courseId}&goal_id=${session.goalId}`}>Linked goal</Link>}<span className="text-muted">{session.completed ? "Completed" : "Pending"}</span></div>
      <button type="button" className="quiet-action quiet-danger" onClick={() => onDelete(session.id)}><FontAwesomeIcon icon={faTrash} aria-hidden="true" />Delete</button>
    </div>
    {linking && <div className="mt-3"><GoalSelect courseId={session.courseId} value={session.goalId} onChange={(goalId) => onGoal(session.id, goalId)} /></div>}
  </Card>;
}
