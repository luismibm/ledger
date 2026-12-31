export function Sparkline({
  values,
  width = 104,
  height = 46,
  fluid = false,
}: {
  values: number[];
  width?: number;
  height?: number;
  fluid?: boolean;
}) {
  if (values.length === 0) return <svg width={fluid ? "100%" : width} height={height} />;
  const plotted = values.length === 1 ? [values[0], values[0]] : values;
  const min = Math.min(...plotted);
  const max = Math.max(...plotted);
  const span = max - min || 1;
  const top = 6;
  const bottom = height - 8;
  const points = plotted.map((value, index) => {
    const x = (index / (plotted.length - 1)) * width;
    const y = bottom - ((value - min) / span) * (bottom - top);
    return [x, y] as const;
  });
  const line = points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const area = `0,${bottom} ${line} ${width},${bottom}`;
  const last = points.at(-1) ?? [width, height / 2];
  const gradientId = fluid ? "sg-wide" : "sg";
  return (
    <svg
      width={fluid ? "100%" : width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio={fluid ? "none" : "xMidYMid meet"}
      style={{ overflow: "visible", display: "block" }}
    >
      <defs>
        <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="var(--accent)" stopOpacity=".28" />
          <stop offset="1" stopColor="var(--accent)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={area} fill={`url(#${gradientId})`} />
      <polyline points={line} fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={last[0]} cy={last[1]} r="3.5" fill="var(--accent)" stroke="var(--bg)" strokeWidth="2" />
    </svg>
  );
}
