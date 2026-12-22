import { useId, type ReactNode } from "react";
import { formatAxisValue } from "@/lib/format";

export type ChartSeries = {
  name: string;
  values: number[];
  color?: string;
  dashed?: boolean;
};

function smoothPath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let index = 0; index < points.length - 1; index += 1) {
    const p0 = points[index - 1] ?? points[index];
    const p1 = points[index];
    const p2 = points[index + 1];
    const p3 = points[index + 2] ?? p2;
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }
  return d;
}

export function TimeSeriesChart({
  labels,
  series,
  previous,
  height = 190,
  threshold,
  ariaLabel,
  legend,
}: {
  labels: string[];
  series: ChartSeries[];
  previous?: number[];
  height?: number;
  threshold?: { value: number; label: string };
  ariaLabel: string;
  legend?: ReactNode;
}) {
  const gradientId = `chart-gradient-${useId().replace(/:/g, "")}`;
  const width = 640;
  const padding = { left: 42, right: 14, top: 14, bottom: 24 };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const primary = series[0];
  const count = Math.max(primary?.values.length ?? 0, previous?.length ?? 0, 1);
  const allValues = [
    ...series.flatMap((item) => item.values),
    ...(previous ?? []),
    ...(threshold ? [threshold.value] : []),
  ].filter((value) => Number.isFinite(value));
  let min = allValues.length > 0 ? Math.min(...allValues) : 0;
  let max = allValues.length > 0 ? Math.max(...allValues) : 1;
  if (min === max) {
    min -= 1;
    max += 1;
  }
  const span = max - min;
  min = Math.max(0, min - span * 0.12);
  max = max + span * 0.12;
  const range = max - min || 1;
  const xFor = (index: number) => padding.left + (index / Math.max(count - 1, 1)) * plotWidth;
  const yFor = (value: number) => padding.top + plotHeight - ((value - min) / range) * plotHeight;
  const pointsFor = (values: number[]) => values.map((value, index) => ({ x: xFor(index), y: yFor(value) }));
  const yTicks = 4;
  const tickValues = Array.from({ length: yTicks + 1 }, (_, index) => min + (range * index) / yTicks);
  const xIndices =
    labels.length <= 1 ? [0] : [...new Set([0, Math.floor((labels.length - 1) / 2), labels.length - 1])];

  return (
    <div className="chart-block">
      <div className="chart-wrap" style={{ height }}>
        <svg
          className="chart-svg"
          viewBox={`0 0 ${width} ${height}`}
          preserveAspectRatio="none"
          role="img"
          aria-label={ariaLabel}
        >
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={primary?.color ?? "var(--chart-1)"} stopOpacity="0.2" />
              <stop offset="100%" stopColor={primary?.color ?? "var(--chart-1)"} stopOpacity="0.01" />
            </linearGradient>
          </defs>
          {tickValues.map((value, index) => {
            const y = yFor(value);
            return (
              <g key={index}>
                <line
                  className="chart-grid-line"
                  x1={padding.left}
                  y1={y}
                  x2={width - padding.right}
                  y2={y}
                />
                <text className="chart-axis-label" x={padding.left - 6} y={y + 3} textAnchor="end">
                  {formatAxisValue(value)}
                </text>
              </g>
            );
          })}
          {xIndices.map((index) => (
            <text
              key={index}
              className="chart-axis-label"
              x={xFor(index)}
              y={height - 6}
              textAnchor={
                index === 0 ? "start" : index === (primary?.values.length ?? 1) - 1 ? "end" : "middle"
              }
            >
              {labels[index] ?? ""}
            </text>
          ))}
          {threshold && (
            <g>
              <line
                className="threshold-line"
                x1={padding.left}
                y1={yFor(threshold.value)}
                x2={width - padding.right}
                y2={yFor(threshold.value)}
              />
              <text
                className="chart-axis-label"
                x={width - padding.right}
                y={yFor(threshold.value) - 5}
                textAnchor="end"
              >
                {threshold.label}
              </text>
            </g>
          )}
          {previous && previous.length > 0 && (
            <path className="series-prev" d={smoothPath(pointsFor(previous))} />
          )}
          {series.map((item, index) => {
            const points = pointsFor(item.values);
            const path = smoothPath(points);
            if (index === 0 && points.length > 0) {
              const area = `${path} L ${points[points.length - 1].x} ${padding.top + plotHeight} L ${points[0].x} ${padding.top + plotHeight} Z`;
              return (
                <g key={item.name}>
                  <path d={area} fill={`url(#${gradientId})`} />
                  <path
                    className={`series-${index + 1}`}
                    d={path}
                    style={item.color ? { stroke: item.color } : undefined}
                    strokeDasharray={item.dashed ? "4 4" : undefined}
                  />
                  {points.length > 0 && (
                    <circle
                      cx={points[points.length - 1].x}
                      cy={points[points.length - 1].y}
                      r="3.5"
                      fill={item.color ?? "var(--chart-1)"}
                      stroke="var(--surface)"
                      strokeWidth="2"
                    />
                  )}
                </g>
              );
            }
            return (
              <path
                key={item.name}
                className={`series-${index + 1}`}
                d={path}
                style={item.color ? { stroke: item.color } : undefined}
              />
            );
          })}
        </svg>
      </div>
      {legend && <div className="legend">{legend}</div>}
    </div>
  );
}

export function Sparkline({ values, className }: { values: number[]; className?: string }) {
  const width = 120;
  const height = 38;
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const points = values.map((value, index) => ({
    x: 2 + (index / (values.length - 1)) * (width - 4),
    y: 2 + (1 - (value - min) / range) * (height - 4),
  }));
  return (
    <svg
      className={`sparkline${className ? ` ${className}` : ""}`}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path d={smoothPath(points)} />
    </svg>
  );
}
