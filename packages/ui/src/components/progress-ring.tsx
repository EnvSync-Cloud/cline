export function ProgressRing({ value, size = 18 }: { value: number; size?: number }) {
  const radius = 7;
  const circumference = 2 * Math.PI * radius;
  const percent = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" aria-label={`${percent}% complete`}>
      <circle cx="10" cy="10" r={radius} fill="none" stroke="currentColor" strokeOpacity="0.2" strokeWidth="2.5" />
      <circle
        cx="10"
        cy="10"
        r={radius}
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeDasharray={`${(percent / 100) * circumference} ${circumference}`}
        strokeLinecap="round"
        transform="rotate(-90 10 10)"
      />
    </svg>
  );
}
