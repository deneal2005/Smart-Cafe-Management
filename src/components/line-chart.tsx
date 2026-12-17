"use client";

import { useId, useMemo, useState } from "react";
import { motion } from "motion/react";

type Point = { label: string; values: number[] };
type Series = { name: string; tone: "accent" | "neutral" };

/** Smooth path through points (monotone-ish Catmull-Rom → Bézier). */
function smooth(pts: [number, number][]) {
  if (pts.length < 2) return pts.length ? `M${pts[0][0]},${pts[0][1]}` : "";
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    const t = 0.18;
    const c1 = [p1[0] + (p2[0] - p0[0]) * t, p1[1] + (p2[1] - p0[1]) * t];
    const c2 = [p2[0] - (p3[0] - p1[0]) * t, p2[1] - (p3[1] - p1[1]) * t];
    d += ` C${c1[0]},${Math.min(c1[1], Math.max(p1[1], p2[1]))} ${c2[0]},${Math.min(c2[1], Math.max(p1[1], p2[1]))} ${p2[0]},${p2[1]}`;
  }
  return d;
}

export function LineChart({ data, series, height = 280 }: { data: Point[]; series: Series[]; height?: number }) {
  const id = useId();
  const [hover, setHover] = useState<number | null>(null);
  const W = 960;
  const H = height;
  const pad = { l: 36, r: 12, t: 16, b: 28 };
  const max = Math.max(4, ...data.flatMap((d) => d.values));
  const nice = Math.ceil(max / 4) * 4;
  const x = (i: number) => pad.l + (i * (W - pad.l - pad.r)) / Math.max(1, data.length - 1);
  const y = (v: number) => pad.t + (1 - v / nice) * (H - pad.t - pad.b);
  const paths = useMemo(
    () => series.map((_, si) => smooth(data.map((d, i) => [x(i), y(d.values[si])]))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, series, nice],
  );
  const ticks = [0, 1, 2, 3, 4].map((k) => (nice / 4) * k);
  const every = Math.ceil(data.length / 8);
  const fmt = (l: string) => l;

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label={`${series.map((s) => s.name).join(" and ")} by day`} onMouseLeave={() => setHover(null)}>
        <defs>
          <linearGradient id={`${id}-fill`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--text)" stopOpacity="0.07" />
            <stop offset="100%" stopColor="var(--text)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="var(--line)" />
            <text x={pad.l - 8} y={y(t) + 4} textAnchor="end" className="fill-[var(--text-3)] font-mono text-[11px]">{t}</text>
          </g>
        ))}
        {data.map((d, i) =>
          i % every === 0 ? (
            <text key={d.label} x={x(i)} y={H - 8} textAnchor="middle" className="fill-[var(--text-3)] font-mono text-[11px]">{fmt(d.label)}</text>
          ) : null,
        )}
        {series.map((s, si) =>
          s.tone === "neutral" ? (
            <motion.path key={`a-${si}`} d={`${paths[si]} L${x(data.length - 1)},${y(0)} L${x(0)},${y(0)} Z`} fill={`url(#${id}-fill)`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8, delay: 0.3 }} />
          ) : null,
        )}
        {series.map((s, si) => (
          <motion.path
            key={si}
            d={paths[si]}
            fill="none"
            stroke={s.tone === "accent" ? "var(--accent)" : "var(--text-3)"}
            strokeWidth={s.tone === "accent" ? 2.25 : 1.5}
            strokeLinecap="round"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1], delay: si * 0.12 }}
          />
        ))}
        {hover !== null && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={H - pad.b} stroke="var(--line-strong)" />
            {series.map((s, si) => (
              <circle key={si} cx={x(hover)} cy={y(data[hover].values[si])} r={4} fill="var(--surface)" stroke={s.tone === "accent" ? "var(--accent)" : "var(--text-3)"} strokeWidth={2} />
            ))}
          </g>
        )}
        {data.map((d, i) => (
          <rect key={d.label} x={x(i) - (W - pad.l - pad.r) / data.length / 2} y={0} width={(W - pad.l - pad.r) / data.length} height={H} fill="transparent" onMouseEnter={() => setHover(i)} />
        ))}
      </svg>
      {hover !== null && (
        <div
          className="pointer-events-none absolute top-2 z-10 -translate-x-1/2 rounded-[8px] border border-line bg-surface px-3 py-2 text-[12px] shadow-float"
          style={{ left: `${(x(hover) / W) * 100}%` }}
        >
          <p className="font-mono text-fg-3">{fmt(data[hover].label)}</p>
          {series.map((s, si) => (
            <p key={si} className="tnum flex items-center gap-2">
              <span className="size-2 rounded-full" style={{ background: s.tone === "accent" ? "var(--accent)" : "var(--text-3)" }} />
              {s.name}: {data[hover].values[si]}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
