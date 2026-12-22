"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { currentReset, RESET_JOB_STATUS_EVENT, ResetJob, waitForReset } from "@/lib/api/resets";
import { isWorkspaceResetting, resetWorkspace } from "@/lib/api/state";

export default function DataResetMonitor() {
  const pathname = usePathname();
  const { pending, status } = useResetJobStatus();
  useEffect(() => {
    let active = true;
    void currentReset().then(async (job) => {
      if (!active || !job || !["queued", "running"].includes(job.status)) return;
      await resetWorkspace(() => waitForReset(job.id));
      if (active) location.reload();
    }).catch((error: unknown) => {
      if (active) window.dispatchEvent(new CustomEvent("studyflow-sync-error", {
        detail: error instanceof Error ? error.message : "Unable to restore reset status.",
      }));
    });
    return () => { active = false; };
  }, []);
  if (!pending || pathname === "/settings") return null;
  return <div className="reset-overlay fixed inset-0 z-50 grid place-items-center p-6">
    <div className="reset-panel"><ResetProgress status={status} /></div>
  </div>;
}

export function ResetProgress({ status }: { status?: ResetJob["status"] }) {
  const label = status === "queued" ? "Reset queued" : status === "completed" ? "Reset complete"
    : status === "failed" ? "Reset failed" : "Resetting study data";
  const active = status !== "completed" && status !== "failed";
  return <div className="reset-progress" role="status">
    <span>{label}</span>
    {active && <progress aria-label={label} />}
    {status === "completed" && <progress aria-label={label} max={1} value={1} />}
  </div>;
}

export function useResetJobStatus() {
  const [status, setStatus] = useState<ResetJob["status"]>();
  const [pending, setPending] = useState(isWorkspaceResetting);
  useEffect(() => {
    const changed = (event: Event) => {
      const active = (event as CustomEvent<boolean>).detail;
      setPending(active);
      if (active) setStatus(undefined);
    };
    const updated = (event: Event) => setStatus((event as CustomEvent<ResetJob["status"]>).detail);
    window.addEventListener("studyflow-reset-state", changed);
    window.addEventListener(RESET_JOB_STATUS_EVENT, updated);
    return () => {
      window.removeEventListener("studyflow-reset-state", changed);
      window.removeEventListener(RESET_JOB_STATUS_EVENT, updated);
    };
  }, []);
  return { pending, status };
}
