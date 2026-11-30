"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { ResourceQuery } from "@/lib/api/resources";

import GoalCard, { GoalForm } from "@/components/goals/GoalCard";
import Card from "@/components/ui/Card";
import useResourceList from "@/hooks/useResourceList";
import { goalApi } from "@/lib/api/resources";
import ResourceControls from "@/components/ui/ResourceControls";

function GoalsPageContent({ initialQuery }: { initialQuery: ResourceQuery }) {
  const resources = useResourceList(goalApi, initialQuery);
  const goals = resources.items;
  return (
    <div>
      <ResourceControls title="Goals" description="Track your study goals and update your progress." module="goals" query={resources.query} data={resources.data}
        onChange={resources.setQuery} loading={resources.loading} error={resources.error} retry={resources.retry} />
      <div className="workspace-grid">
        <Card className="form-panel">
          <h2 className="mb-5 text-2xl font-bold">
            Add Goal
          </h2>
          <GoalForm initialCourseId={initialQuery.course_id} onSave={(values) => resources.create({ ...values, id: Date.now(), progress: 0 })} />
        </Card>
        <div className="goal-collection">
          {goals.length === 0 ? (
            <Card>
              <p className="text-muted text-center">
                {resources.query.course_id || resources.query.search || resources.query.goal_id ? "No matching goals. Clear filters or add a goal for this course." : "No goals yet. Choose a course and a deadline to create your first goal."}
              </p>
            </Card>
          ) : (
            goals.map((goal) => (
              <GoalCard
                key={goal.id}
                goal={goal}
                onProgressChange={(id, progress) => resources.patch(id, { progress })}
                onSave={resources.patch}
                onDelete={resources.remove}
              />
            ))
          )}
        </div>
      </div>
    </div>
  );
}

function LinkedPage() {
  const params = useSearchParams();
  const parseId = (name: string) => { const value = Number(params.get(name)); return Number.isSafeInteger(value) && value > 0 ? value : undefined; };
  const initialQuery: ResourceQuery = { course_id: parseId("course_id"), goal_id: parseId("goal_id") };
  return <GoalsPageContent key={params.toString()} initialQuery={initialQuery} />;
}
export default function GoalsPage() { return <Suspense fallback={<p role="status">Loading study workspace...</p>}><LinkedPage /></Suspense>; }
