interface ProgressBarProps {
  progress: number;
  detail: string;
}

export default function ProgressBar({
  progress, detail,
}: ProgressBarProps) {
  const safeProgress = Math.min(
    100,
    Math.max(0, progress)
  );

  return <div className="goal-progress">
    <div className="goal-progress-heading"><span>Study plan progress</span><strong>{safeProgress}%</strong></div>
    <div className="goal-progress-track" role="progressbar" aria-label="Study plan progress" aria-valuetext={`${safeProgress}% · ${detail}`} aria-valuenow={safeProgress} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-full transition-[width] duration-300 ease-out" style={{ width: `${safeProgress}%`, backgroundColor: "var(--primary)" }} />
    </div>
    <p className="text-muted mt-2 text-xs">{detail}</p>
  </div>;
}
