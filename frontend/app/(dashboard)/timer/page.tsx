import FocusHistory from "@/components/timer/FocusHistory";
import StudyTimer from "@/components/timer/StudyTimer";

export default async function TimerPage({ searchParams }: PageProps<"/timer">) {
  const { session_id } = await searchParams;
  const id = typeof session_id === "string" ? Number(session_id) : NaN;
  const sessionId = Number.isSafeInteger(id) && id > 0 ? id : undefined;
  return <div className="timer-page"><div className="standalone-heading"><h1>Focus timer</h1><p>One session at a time.</p></div><StudyTimer key={sessionId} sessionId={sessionId} /><FocusHistory /></div>;
}
