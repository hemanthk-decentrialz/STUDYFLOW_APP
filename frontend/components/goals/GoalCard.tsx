"use client";

import { useId, useRef, useState } from "react";
import Link from "next/link";
import Card from "@/components/ui/Card";
import Button, { EditIconButton } from "@/components/ui/Button";
import { CourseSelect } from "@/components/ui/StudyLinks";
import ProgressBar from "./ProgressBar";
import { Goal } from "@/types/goal";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faTrash, faBookOpen, faCalendarDays, faCheckCircle } from "@fortawesome/free-solid-svg-icons";

type GoalValues = Pick<Goal, "title" | "deadline" | "courseId" | "subject">;

export function GoalForm({ goal, initialCourseId, onSave, onCancel }: {
  goal?: Goal;
  initialCourseId?: number;
  onSave: (values: GoalValues) => Promise<unknown>;
  onCancel?: () => void;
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
      <label className="block text-sm"><span className="block mb-2">Goal title</span>
        <input required maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} className="input-theme w-full rounded-lg p-3" />
      </label>
      {goal ? <p className="text-muted text-sm">Course: {goal.subject}</p> : <CourseSelect required value={courseId} selectedLabel={subject} onChange={(id, label) => { setCourseId(id); setSubject(label); }} />}
      <label className="block text-sm"><span className="block mb-2">Deadline</span>
        <input required type="date" value={deadline} onChange={(event) => setDeadline(event.target.value)} className="input-theme w-full rounded-lg p-3" />
      </label>
      {error && <p id={errorId} role="alert" className="feedback-error">{error}</p>}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" className="w-auto" loading={saving}>{goal ? "Save changes" : "Add Goal"}</Button>
        {onCancel && <Button type="button" variant="secondary" className="w-auto" onClick={onCancel}>Cancel</Button>}
      </div>
    </fieldset>
  </form>;
}

interface GoalCardProps {
  goal: Goal;
  onProgressChange: (id: number, progress: number) => Promise<Goal>;
  onSave: (id: number, values: Pick<Goal, "title" | "deadline">) => Promise<Goal>;
  onDelete: (id: number) => Promise<void>;
}

export default function GoalCard({ goal, onProgressChange, onSave, onDelete }: GoalCardProps) {
  const [editing, setEditing] = useState(false);
  const [draftProgress, setDraftProgress] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const pending = useRef(false);
  const pointerActive = useRef(false);
  const progress = draftProgress ?? goal.progress;

  async function commitProgress(value: number) {
    if (pending.current || value === goal.progress) return;
    pending.current = true;
    setSaving(true);
    setError("");
    setStatus("Saving progress...");
    try {
      await onProgressChange(goal.id, value);
      setDraftProgress(null);
      setStatus("Progress saved.");
    } catch (failure) {
      setStatus("");
      setError(failure instanceof Error ? failure.message : "Unable to save progress. Try again.");
    } finally { pending.current = false; setSaving(false); }
  }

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
      {goal.progress >= 100 && <span className="goal-complete"><FontAwesomeIcon icon={faCheckCircle} aria-hidden="true" />Completed</span>}
      <p className="goal-deadline"><FontAwesomeIcon icon={faCalendarDays} aria-hidden="true" />Due <time dateTime={goal.deadline}>{goal.deadline}</time></p>
      <ProgressBar progress={progress} />
      <label className="goal-manual">Set manual progress<input type="range" min={0} max={100} step={10} value={progress} disabled={saving} aria-label={`Progress for ${goal.title}`}
        onChange={(event) => { setDraftProgress(Number(event.target.value)); setStatus(""); setError(""); }}
        onPointerDown={(event) => { pointerActive.current = true; event.currentTarget.setPointerCapture(event.pointerId); }}
        onPointerUp={(event) => { pointerActive.current = false; void commitProgress(Number(event.currentTarget.value)); }}
        onPointerCancel={(event) => { pointerActive.current = false; void commitProgress(Number(event.currentTarget.value)); }}
        onKeyUp={(event) => { if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"].includes(event.key)) void commitProgress(Number(event.currentTarget.value)); }}
        onBlur={(event) => { if (!pointerActive.current) void commitProgress(Number(event.currentTarget.value)); }} />
      </label>
      {status && <p role="status" className="text-muted text-sm">{status}</p>}
      {error && <p role="alert" className="feedback-error">{error} {draftProgress !== null && draftProgress !== goal.progress && <button type="button" className="text-action" disabled={saving} onClick={() => void commitProgress(progress)}>Retry saving progress</button>}</p>}
      <p className="goal-contributions">{goal.completedSessionCount ?? 0} of {goal.linkedSessionCount ?? 0} linked sessions complete.</p>
      <div className="course-links"><Link href={`/planner?course_id=${goal.courseId}&goal_id=${goal.id}`} className="control-surface">Linked sessions</Link><Link href={`/notes?course_id=${goal.courseId}`} className="control-surface">Course notes</Link></div>
      <div className="goal-actions flex-wrap gap-3">
        <Button variant="danger" disabled={saving} onClick={() => void remove()}><FontAwesomeIcon icon={faTrash} aria-hidden="true" />Delete</Button>
      </div>
    </>}
  </Card>;
}
