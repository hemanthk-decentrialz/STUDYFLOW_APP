import { apiRequest } from "@/lib/api/client";
import { DashboardSummary, StudyAnalytics } from "@/types/api";

export function getDashboardSummary(timeZone: string) {
  return apiRequest<DashboardSummary>(`/api/v1/dashboards/summary?time_zone=${encodeURIComponent(timeZone)}`);
}

export function getStudyAnalytics(timeZone: string, signal?: AbortSignal) {
  return apiRequest<StudyAnalytics>(`/api/v1/dashboards/analytics?time_zone=${encodeURIComponent(timeZone)}`, { signal });
}
