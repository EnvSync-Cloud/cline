export function DailyBars({ values, width = 640, height = 160 }: { values: number[]; width?: number; height?: number }) {
  const series = values.length > 0 ? values : [0];
  const max = Math.max(1, ...series);
  const slot = width / series.length;
  const barWidth = Math.max(1, slot * 0.62);
  const points = series.map((value, index) => {
    const x = index * slot + slot / 2;
    const y = height - (value / max) * (height - 16) - 8;
    return { x, y };
  });
  const line = points.map((point, index) => `${index === 0 ? "M" : "L"} ${point.x.toFixed(2)} ${point.y.toFixed(2)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-40 w-full text-[#5e6ad2]" role="img" aria-label="Daily usage">
      {points.map((point, index) => (
        <rect key={index} x={point.x - barWidth / 2} y={point.y} width={barWidth} height={Math.max(0, height - 8 - point.y)} fill="currentColor" opacity={0.35} />
      ))}
      <path d={line} fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

export function Sparkline({ values, width = 72, height = 18 }: { values: number[]; width?: number; height?: number }) {
  const series = values.length > 0 ? values : [0];
  const max = Math.max(1, ...series);
  const step = series.length > 1 ? width / (series.length - 1) : width;
  const path = series.map((value, index) => `${index === 0 ? "M" : "L"} ${index * step} ${height - (value / max) * (height - 2) - 1}`).join(" ");
  return (
    <svg width={width} height={height} aria-hidden="true">
      <path d={path} fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}
