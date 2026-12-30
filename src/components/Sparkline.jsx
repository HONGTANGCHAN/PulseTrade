import { useId } from "react";

function buildSmoothPath(points) {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;

  let path = `M ${points[0].x} ${points[0].y}`;
  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 1];
    const current = points[index];
    const controlX = (previous.x + current.x) / 2;
    path += ` Q ${controlX} ${previous.y}, ${current.x} ${current.y}`;
  }
  return path;
}

export default function Sparkline({ data, positive, label }) {
  const rawId = useId();
  const gradientId = `spark-${rawId.replaceAll(":", "")}`;
  const width = 180;
  const height = 58;
  const padding = 4;
  const values = data?.map((point) => point.value).filter(Number.isFinite) ?? [];

  if (values.length < 2) {
    return (
      <div className="sparkline sparkline--empty" aria-label={`${label} has insufficient chart data`}>
        <span>Waiting for chart data</span>
      </div>
    );
  }

  const min = Math.min(...values);
  const max = Math.max(...values);
  const spread = Math.max(max - min, max * 0.002, 0.01);
  const points = values.map((value, index) => ({
    x: padding + (index / (values.length - 1)) * (width - padding * 2),
    y: padding + ((max - value) / spread) * (height - padding * 2),
  }));
  const linePath = buildSmoothPath(points);
  const areaPath = `${linePath} L ${points.at(-1).x} ${height} L ${points[0].x} ${height} Z`;
  const color = positive ? "#33d69f" : "#ff6577";

  return (
    <svg
      className="sparkline"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`${label} intraday chart, ${positive ? "up" : "down"}`}
      preserveAspectRatio="none"
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.28" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#${gradientId})`} />
      <path
        d={linePath}
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
      <circle
        cx={points.at(-1).x}
        cy={points.at(-1).y}
        r="3"
        fill={color}
        stroke="#0c1725"
        strokeWidth="1.5"
      />
    </svg>
  );
}
