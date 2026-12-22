import type { BarDatum } from "@/lib/frame";
import { formatAxisValue } from "@/lib/format";

export function BarChart({
  data,
  ariaLabel,
  height = 250,
}: {
  data: BarDatum[];
  ariaLabel: string;
  height?: number;
}) {
  if (data.length === 0) return null;
  const width = 720;
  const padding = { left: 48, right: 14, top: 22, bottom: 42 };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const largest = Math.max(0, ...data.map((item) => item.value));
  const max = largest > 0 ? largest : 1;
  const tickValues = Array.from({ length: 5 }, (_, index) => (max * index) / 4);
  const slot = plotWidth / data.length;
  const barWidth = Math.min(42, slot * 0.56);
  return (
    <div className="chart-wrap" style={{ height }}>
      <svg
        className="chart-svg"
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={ariaLabel}
      >
        {tickValues.map((value, index) => {
          const y = padding.top + plotHeight - (value / max) * plotHeight;
          return (
            <g key={index}>
              <line className="chart-grid-line" x1={padding.left} y1={y} x2={width - padding.right} y2={y} />
              <text className="chart-axis-label" x={padding.left - 8} y={y + 3} textAnchor="end">
                {formatAxisValue(value)}
              </text>
            </g>
          );
        })}
        {data.map((item, index) => {
          const barHeight = Math.max(2, (item.value / max) * plotHeight);
          const x = padding.left + slot * index + (slot - barWidth) / 2;
          const y = padding.top + plotHeight - barHeight;
          const label = item.label.length > 18 ? `${item.label.slice(0, 17)}…` : item.label;
          return (
            <g key={`${item.label}-${index}`}>
              <rect
                x={x + 5}
                y={y + 4}
                width={barWidth}
                height={barHeight}
                rx="4"
                fill="var(--chart-2)"
                opacity="0.32"
              />
              <rect x={x} y={y} width={barWidth} height={barHeight} rx="4" fill="var(--chart-1)" />
              <text className="chart-axis-label" x={x + barWidth / 2} y={height - 15} textAnchor="middle">
                {label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
