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
