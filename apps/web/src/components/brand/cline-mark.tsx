export function ClineMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <g fill="#3A2870">
        <rect x="7" y="8" width="18" height="5" />
        <rect x="11" y="16" width="14" height="5" />
        <rect x="7" y="24" width="20" height="5" />
      </g>
      <g fill="#7C5CFF">
        <rect x="5" y="6" width="18" height="5" />
        <rect x="9" y="14" width="14" height="5" />
        <rect x="5" y="22" width="20" height="5" />
      </g>
    </svg>
  );
}
