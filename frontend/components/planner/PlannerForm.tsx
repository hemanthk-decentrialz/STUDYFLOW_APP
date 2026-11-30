"use client";

import usePreferences from "@/hooks/usePreferences";
import { calendarDate } from "@/utils/formatDate";
import { useId, useRef, useState } from "react";
import {
  Priority,
  StudySession,
} from "@/types/planner";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import { CourseSelect, GoalSelect } from "@/components/ui/StudyLinks";

type PlannerFormProps = {
  onAddSession?: (session: StudySession) => Promise<void>;
  session?: StudySession;
  onSave?: (session: StudySession) => Promise<unknown>;
  onCancel?: () => void;
  initialCourseId?: number;
  initialGoalId?: number;
};

export default function PlannerForm({
  onAddSession, initialCourseId, initialGoalId, session, onSave, onCancel,
}: PlannerFormProps) {
  const { settings } = usePreferences();
  const [dateDraft, setScheduledDate] = useState<string | null>(session?.scheduledDate ?? null);
  const scheduledDate = dateDraft ?? (session ? "" : calendarDate(new Date(), settings.timeZone));
  const [courseId, setCourseId] = useState<number | null>(session?.courseId ?? initialCourseId ?? null);
  const [goalId, setGoalId] = useState<number | null>(session?.goalId ?? initialGoalId ?? null);
  const [subject, setSubject] =
    useState(session?.subject ?? "");

  const [time, setTime] =
    useState(session?.time ?? "");

  const [durationMinutes, setDurationMinutes] =
    useState(session?.durationMinutes ?? 60);

  const [priority, setPriority] =
    useState<Priority>(session?.priority ?? "Medium");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);
  const errorId = useId();

  async function handleSubmit(
    e: React.FormEvent<HTMLFormElement>
  ) {
    e.preventDefault();
    if (pending.current) return;
    setError("");

    if (!courseId) {
      setError("Choose a course before saving a session.");
      return;
    }

    if (!scheduledDate) {
      setError("Choose a study date.");
      return;
    }

    if (!time) {
      setError("Choose a study start time.");
      return;
    }

    if (
      !Number.isInteger(durationMinutes) ||
      durationMinutes < 15 || durationMinutes > 2147483647
    ) {
      setError("Duration must be a whole number from 15 to 2147483647 minutes.");
      return;
    }

    const newSession: StudySession = {
      id: session?.id ?? Date.now(),
      subject,
      courseId,
      goalId,
      scheduledDate,
      time,
      durationMinutes,
      priority,
      completed: session?.completed ?? false,
    };

    pending.current = true;
    setSaving(true);
    try {
      if (session && onSave) { await onSave(newSession); onCancel?.(); }
      else if (onAddSession) await onAddSession(newSession);
      else throw new Error("Saving is unavailable. Please reopen this form.");
    } catch (error) {
      setError(error instanceof Error ? error.message : "Unable to save study session. Your changes are kept.");
      return;
    } finally { pending.current = false; setSaving(false); }

    if (session) return;

    setGoalId(null);
    setTime("");
    setDurationMinutes(60);
    setPriority("Medium");
  }

  return (
    <Card className={`${session ? "planner-card" : "form-panel"} planner-form`}>
      <h2
        className={session ? "mb-6 text-lg font-semibold" : "mb-6 text-2xl font-bold"}
        style={{
          color: "var(--foreground)",
        }}
      >
        {session ? "Edit study session" : "Add Study Session"}
      </h2>

      <form
        onSubmit={handleSubmit}
        onChange={() => setError("")}
        aria-busy={saving}
        aria-describedby={error ? errorId : undefined}
      >
        <fieldset disabled={saving} className="planner-fields">
          <label className="block">
            <span className="text-muted mb-2 block text-sm font-medium">Study date</span>
            <input type="date" required value={scheduledDate} onChange={(e) => setScheduledDate(e.target.value)} className="input-theme w-full rounded-lg p-3" />
          </label>
          <CourseSelect required value={courseId} selectedLabel={subject} onChange={(id, title) => { setCourseId(id); setSubject(title); setGoalId(null); }} />
          {courseId && <GoalSelect key={courseId} courseId={courseId} value={goalId} onChange={setGoalId} />}


          <label className="block">
            <span className="text-muted mb-2 block text-sm font-medium">
              Study Time
            </span>

            <input
              required
              type="time"
              value={time}
              onChange={(e) =>
                setTime(e.target.value)
              }
              className="input-theme w-full rounded-lg p-3"
            />
          </label>

          <label className="block">
            <span className="text-muted mb-2 block text-sm font-medium">
              Duration
            </span>

            <input
              type="number"
              required
              max={2147483647}
              min={15}
              step={session ? 1 : 15}
              value={durationMinutes}
              onChange={(e) =>
                setDurationMinutes(
                  Number(e.target.value)
                )
              }
              className="input-theme w-full rounded-lg p-3"
              aria-label="Duration in minutes"
              placeholder="Duration in minutes"
            />
          </label>

          <label className="block">
            <span className="text-muted mb-2 block text-sm font-medium">
              Priority
            </span>

            <select
              value={priority}
              onChange={(e) =>
                setPriority(
                  e.target.value as Priority
                )
              }
              className="input-theme w-full rounded-lg p-3"
            >
              <option>High</option>
              <option>Medium</option>
              <option>Low</option>
            </select>
          </label>

          {error && <p id={errorId} role="alert" className="feedback-error">{error}</p>}
          <div className="col-span-full flex flex-wrap gap-3">
            <Button type="submit" className="w-auto" loading={saving}>{session ? "Save changes" : "Add Session"}</Button>
            {onCancel && <Button type="button" className="w-auto" variant="secondary" onClick={onCancel}>Cancel</Button>}
          </div>
        </fieldset>
      </form>
    </Card>
  );
}
