interface AttendanceRingProps {
  percentage: number;
  size?: number;
  strokeWidth?: number;
  color?: string;
  label?: string;
}

export function AttendanceRing({
  percentage,
  size = 108,
  strokeWidth = 9,
  color,
  label,
}: AttendanceRingProps) {
  const clamped = Math.max(0, Math.min(100, percentage));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;

  const autoColor =
    color ||
    (clamped >= 75 ? 'var(--safe)' : clamped >= 65 ? 'var(--warning)' : 'var(--danger)');

  return (
    <div style={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
      <svg
        width={size}
        height={size}
        style={{ transform: 'rotate(-90deg)', overflow: 'visible' }}
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--bg-subtle)"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={autoColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          style={{
            transition: 'stroke-dashoffset 650ms cubic-bezier(0.23, 1, 0.32, 1), stroke 220ms ease',
            filter: `drop-shadow(0 2px 6px color-mix(in srgb, ${autoColor} 32%, transparent))`,
          }}
        />
      </svg>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <span
          className="display-num"
          style={{ fontSize: size * 0.22, fontWeight: 800, lineHeight: 1.05, color: autoColor }}
        >
          {clamped.toFixed(1)}%
        </span>
        {label && (
          <span
            style={{
              fontSize: '0.66rem',
              color: 'var(--text-muted)',
              fontWeight: 600,
              marginTop: 2,
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
            }}
          >
            {label}
          </span>
        )}
      </div>
    </div>
  );
}
