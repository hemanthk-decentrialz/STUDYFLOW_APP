"use client";

import { useId, useRef, useState } from "react";
import Link from "next/link";
import Card from "@/components/ui/Card";
import Button, { EditIconButton } from "@/components/ui/Button";
import { CourseSelect } from "@/components/ui/StudyLinks";
import ProgressBar from "./ProgressBar";
import { Goal } from "@/types/goal";
import { formatStudyTime } from "@/utils/formatDate";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faTrash, faBookOpen, faCalendarDays, faCheckCircle } from "@fortawesome/free-solid-svg-icons";

type GoalValues = Pick<Goal, "title" | "deadline" | "courseId" | "subject">;

export function GoalForm({ goal, initialCourseId, onSave, onCancel, planningDeadline }: {
  goal?: Goal;
  initialCourseId?: number;
  onSave: (values: GoalValues) => Promise<unknown>;
  onCancel?: () => void;
  planningDeadline?: boolean;
}) {
  const [title, setTitle] = useState(goal?.title ?? "");
  const [deadline, setDeadline] = useState(goal?.deadline ?? "");
  const [courseId, setCourseId] = useState<number | null>(goal?.courseId ?? initialCourseId ?? null);
  const [subject, setSubject] = useState(goal?.subject ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(false);
  const errorId = useId();

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current) return;
    if (!title.trim() || !deadline || !courseId) {
      setError("Enter a title, choose a course and set a deadline.");
      return;
    }
    if (goal && title.trim() === goal.title && deadline === goal.deadline) {
      onCancel?.();
      return;
    }
    pending.current = true;
    setSaving(true);
    setError("");
    try {
      await onSave({ title: title.trim(), deadline, courseId, subject });
      if (goal) onCancel?.();
      else { setTitle(""); setDeadline(""); }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Unable to save goal. Your changes are kept.");
    } finally { pending.current = false; setSaving(false); }
  }

  return <form className={goal ? "mt-5" : undefined} onSubmit={submit} aria-busy={saving} aria-describedby={error ? errorId : undefined}>
    <fieldset disabled={saving} className="space-y-4">
      <label className="block text-sm"><span className="block mb-2">{planningDeadline ? "Exam or assignment title" : "Goal title"}</span>
        <input required maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} className="input-theme w-full rounded-lg p-3" />
      </label>
      {goal ? <p className="text-muted text-sm">Course: {goal.subject}</p> : <CourseSelect required value={courseId} selectedLabel={subject} onChange={(id, label) => { setCourseId(id); setSubject(label); }} />}
      <label className="block text-sm"><span className="block mb-2">Deadline</span>
        <input required type="date" value={deadline} onChange={(event) => setDeadline(event.target.value)} className="input-theme w-full rounded-lg p-3" />
      </label>
      {error && <p id={errorId} role="alert" className="feedback-error">{error}</p>}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" className="w-auto" loading={saving}>{goal ? "Save changes" : planningDeadline ? "Save and plan study time" : "Add Goal"}</Button>
        {onCancel && <Button type="button" variant="secondary" className="w-auto" onClick={onCancel}>Cancel</Button>}
      </div>
    </fieldset>
  </form>;
}

interface GoalCardProps {
  goal: Goal;
  onSave: (id: number, values: Pick<Goal, "title" | "deadline">) => Promise<Goal>;
  onDelete: (id: number) => Promise<void>;
}

export default function GoalCard({ goal, onSave, onDelete }: GoalCardProps) {
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(false);
  const plannedMinutes = (goal.plannedMilliseconds ?? 0) / 60_000;

  async function remove() {
    if (pending.current) return;
    pending.current = true;
    setSaving(true);
    setError("");
    try { await onDelete(goal.id); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Unable to delete goal."); }
    finally { pending.current = false; setSaving(false); }
  }

  return <Card className="goal-card">
    <div className="card-heading">
      <div className="goal-subject"><FontAwesomeIcon icon={faBookOpen} aria-hidden="true" />{goal.subject}</div>
      {!editing && <EditIconButton label="Edit goal" disabled={saving} onClick={() => { setEditing(true); setError(""); }} />}
    </div>
    {editing ? <><h2>Edit goal</h2><GoalForm goal={goal} onSave={({ title, deadline }) => onSave(goal.id, { title, deadline })} onCancel={() => setEditing(false)} /></> : <>
      <h2>{goal.title}</h2>
      {goal.progress >= 100 && <span className="goal-complete"><FontAwesomeIcon icon={faCheckCircle} aria-hidden="true" />Study plan complete</span>}
      <p className="goal-deadline"><FontAwesomeIcon icon={faCalendarDays} aria-hidden="true" />Due <time dateTime={goal.deadline}>{goal.deadline}</time></p>
      {plannedMinutes > 0
        ? <ProgressBar progress={goal.progress} detail={formatStudyTime(goal.focusMilliseconds, plannedMinutes)} />
        : <p className="goal-contributions">No study blocks planned.</p>}
      {error && <p role="alert" className="feedback-error">{error}</p>}
      <div className="course-links"><Link href={`/planner?course_id=${goal.courseId}&goal_id=${goal.id}`} className="control-surface">Linked sessions</Link><Link href={`/notes?course_id=${goal.courseId}`} className="control-surface">Course notes</Link></div>
      <div className="goal-actions flex-wrap gap-3">
        <Button variant="danger" disabled={saving} onClick={() => void remove()}><FontAwesomeIcon icon={faTrash} aria-hidden="true" />Delete</Button>
      </div>
    </>}
  </Card>;
}
