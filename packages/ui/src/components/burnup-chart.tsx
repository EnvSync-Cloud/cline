export function BurnupChart({ points }: { points: { day: string; scope: number; completed: number }[] }) {
  const width = 360;
  const height = 140;
  const pad = 16;
  const series = points.length > 0 ? points : [{ day: "", scope: 0, completed: 0 }];
  const max = Math.max(1, ...series.map((point) => Math.max(point.scope, point.completed)));
  const x = (index: number) => pad + (series.length === 1 ? (width - pad * 2) / 2 : (index / (series.length - 1)) * (width - pad * 2));
  const y = (value: number) => height - pad - (value / max) * (height - pad * 2);
  const line = (key: "scope" | "completed") => series.map((point, index) => `${index === 0 ? "M" : "L"} ${x(index)} ${y(point[key])}`).join(" ");
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full max-w-xl text-muted-foreground" role="img" aria-label="Cycle burn-up">
      <path d={line("scope")} fill="none" stroke="currentColor" strokeDasharray="4 3" strokeWidth="1.5" />
      <path d={line("completed")} fill="none" stroke="currentColor" strokeWidth="2" />
      {series.map((point, index) => (
        <circle key={`${point.day}-${index}`} cx={x(index)} cy={y(point.completed)} r="2.5" fill="currentColor" />
      ))}
    </svg>
  );
}
