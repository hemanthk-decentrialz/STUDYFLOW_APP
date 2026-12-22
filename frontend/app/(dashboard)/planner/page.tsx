"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ResourceQuery } from "@/lib/api/resources";

import PlannerCard from "@/components/planner/PlannerCard";
import PlannerForm from "@/components/planner/PlannerForm";
import WeeklyAgenda from "@/components/planner/WeeklyAgenda";
import { notify } from "@/components/ui/DataSyncStatus";
import ResourceControls from "@/components/ui/ResourceControls";
import useResourceList from "@/hooks/useResourceList";
import { plannerApi } from "@/lib/api/resources";
import { StudySession } from "@/types/planner";

function PlannerPageContent({ initialQuery, setup }: { initialQuery: ResourceQuery; setup: boolean }) {
  const router = useRouter();
  const resources = useResourceList(plannerApi, initialQuery);
  const [view, setView] = useState<"week" | "list">(
    !setup && (initialQuery.course_id || initialQuery.goal_id) ? "list" : "week",
  );
  const addSession = async (session: StudySession, repeatWeeks: number) => {
    const payload = {
      ...session,
      repeatIds: Array.from({ length: repeatWeeks - 1 }, (_, index) => session.id + index + 1),
    };
    await resources.create(payload);
    if (setup) {
      notify("Your first study block is on the planner.");
      router.push("/dashboard");
    }
  };
  const deleteSession = (id: number) => { void resources.remove(id).catch(() => { }); };
  return <div>
    {view === "list" ? <ResourceControls title="Study planner" description="Organize your study sessions and track completion." module="planner" query={resources.query} data={resources.data}
      onChange={resources.setQuery} loading={resources.loading} error={resources.error} retry={resources.retry} />
      : <header className="standalone-heading"><h1>Study planner</h1></header>}
    <div className="course-links mb-4 planner-view-switch">
      <div role="group" aria-label="Planner view" className="planner-view-pills" data-view={view}>
        <button type="button" className="control-surface" aria-pressed={view === "week"} onClick={() => setView("week")}>Week</button>
        <button type="button" className="control-surface" aria-pressed={view === "list"} onClick={() => setView("list")}>Session list</button>
      </div>
      <Link href="/planner?sample=1" className="text-action">View a sample week</Link>
    </div>
    <div className="workspace-grid">
      <PlannerForm initialGoalId={resources.query.goal_id} initialCourseId={resources.query.course_id} onAddSession={addSession} setup={setup} />
      {view === "week" ? <WeeklyAgenda onMove={resources.patch} /> : <fieldset disabled={resources.loading} className="planner-list">
        {!resources.loading && !resources.items.length && <p>No sessions in this view. Adjust your filters or plan a dated session using the form.</p>}
        {resources.items.map((session) => <PlannerCard key={session.id} session={session}
          onSave={resources.patch} onDelete={deleteSession} onGoal={(id, goalId) => { void resources.patch(id, { goalId }).catch(() => { }); }} onSchedule={(id, date) => { void resources.patch(id, { scheduledDate: date }).catch(() => { }); }} />)}
      </fieldset>}
    </div>
  </div>;
}

function LinkedPage() {
  const params = useSearchParams();
  if (params.get("sample") === "1") return <div>
    <header className="standalone-heading">
      <h1>Sample study week</h1>
      <p>See how study blocks, deadlines, and focus time fit into a college week.</p>
      <div className="course-links"><Link href="/planner" className="control-surface">Back to my planner</Link></div>
    </header>
    <WeeklyAgenda sample />
  </div>;
  const parseId = (name: string) => { const value = Number(params.get(name)); return Number.isSafeInteger(value) && value > 0 ? value : undefined; };
  const initialQuery: ResourceQuery = { course_id: parseId("course_id"), goal_id: parseId("goal_id") };
  return <PlannerPageContent key={params.toString()} initialQuery={initialQuery} setup={params.get("setup") === "1"} />;
}
export default function PlannerPage() { return <Suspense fallback={<p role="status">Loading study workspace...</p>}><LinkedPage /></Suspense>; }
