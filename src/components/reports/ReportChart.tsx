/**
 * MACROFASE 05 (G) — Gráficas de los informes: SVG propio, independiente de la gráfica histórica protegida del
 * Resumen (no la usa ni la toca). Tinta del tema (claro y oscuro). Con las cifras ocultas, se ve la forma sin importes.
 */
import { formatEur } from '@/lib/format';
import type { ReportChart as ChartSpec } from '@/lib/report-types';

const W = 320;

function short(label: string): string {
  return (label.split(' de ')[0] || label).slice(0, 3);
}

function BarsChart({ spec, hidden }: { spec: ChartSpec; hidden: boolean }) {
  const series = spec.series.slice(0, 2);
  const points = spec.points;
  const values = points.flatMap((point) => series.map((item) => point.values[item.key])).filter((value): value is number => value != null && Number.isFinite(value));
  if (!values.length) return null;
  const max = Math.max(0, ...values);
  const min = Math.min(0, ...values);
  const span = max - min || 1;
  const H = 120;
  const plot = H - 18;
  const y = (value: number) => 6 + (plot - 6) * (1 - (value - min) / span);
  const slot = W / points.length;
  const bar = Math.max(2, Math.min(14, (slot - 4) / series.length - 1));
  const labelEvery = Math.ceil(points.length / 12);
  return (
    <figure className="space-y-2">
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-32 w-full text-slate-900 dark:text-white" role="img" aria-label={`${spec.title}: ${series.map((s) => s.label).join(' y ')}`}>
        <line x1={0} x2={W} y1={y(0)} y2={y(0)} stroke="currentColor" strokeOpacity={0.15} strokeWidth={1} vectorEffect="non-scaling-stroke" />
        {points.map((point, index) => (
          <g key={`${point.label}-${index}`}>
            {series.map((item, s) => {
              const value = point.values[item.key];
              if (value == null) return null;
              const top = y(Math.max(0, value));
              const height = Math.max(1, y(Math.min(0, value)) - top);
              return <rect key={item.key} x={index * slot + (slot - bar * series.length) / 2 + s * (bar + 1)} y={top} width={bar} height={height} rx={Math.min(3, bar / 2)} fill="currentColor" fillOpacity={s === 0 && series.length > 1 ? 0.28 : 0.9}><title>{hidden ? point.label : `${point.label} · ${item.label}: ${formatEur(value)}`}</title></rect>;
            })}
            {index % labelEvery === 0 && <text x={index * slot + slot / 2} y={H - 4} textAnchor="middle" className="fill-slate-500 text-[9px] dark:fill-slate-400">{points.length > 7 ? short(point.label) : point.label.split(' de ')[0].slice(0, 8)}</text>}
          </g>
        ))}
      </svg>
      <figcaption className="flex flex-wrap gap-3 px-1 text-[12px] font-medium text-slate-500 dark:text-slate-400">
        {series.map((item, s) => (
          <span key={item.key} className="inline-flex items-center gap-1.5">
            <span aria-hidden className="inline-block h-2 w-2 rounded-sm bg-slate-900 dark:bg-white" style={{ opacity: s === 0 && series.length > 1 ? 0.3 : 0.9 }} />
            {item.label}
          </span>
        ))}
        {!hidden && <span className="ml-auto tabular-nums">máx. {formatEur(max)}</span>}
      </figcaption>
    </figure>
  );
}

function LineChart({ spec, hidden }: { spec: ChartSpec; hidden: boolean }) {
  const key = spec.series[0]?.key;
  const points = spec.points.map((point) => ({ label: point.label, value: key ? point.values[key] : null }));
  const values = points.map((point) => point.value).filter((value): value is number => value != null && Number.isFinite(value));
  if (values.length < 2) return <p className="px-1 text-[13px] text-slate-400">No hay suficientes días para dibujar la evolución.</p>;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const H = 96;
  const step = W / Math.max(1, points.length - 1);
  const y = (value: number) => 6 + (H - 12) * (1 - (value - min) / span);
  let d = '';
  points.forEach((point, index) => {
    if (point.value == null) return;
    d += `${d && points[index - 1]?.value != null ? 'L' : 'M'}${(index * step).toFixed(1)},${y(point.value).toFixed(1)}`;
  });
  return (
    <figure className="space-y-1">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="block h-24 w-full text-slate-900 dark:text-white" role="img" aria-label={spec.title}>
        <path d={d} fill="none" stroke="currentColor" strokeWidth={1.8} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
      </svg>
      <figcaption className="flex justify-between px-1 text-[12px] font-medium tabular-nums text-slate-500 dark:text-slate-400">
        <span>{points[0].label}</span>
        {!hidden && <span>{formatEur(min)} – {formatEur(max)}</span>}
        <span>{points[points.length - 1].label}</span>
      </figcaption>
    </figure>
  );
}

function ShareChart({ spec, hidden }: { spec: ChartSpec; hidden: boolean }) {
  const key = spec.series[0]?.key;
  const rows = spec.points.map((point) => ({ label: point.label, value: key ? point.values[key] ?? 0 : 0 })).filter((row) => row.value > 0);
  const total = rows.reduce((sum, row) => sum + row.value, 0);
  if (!rows.length || total <= 0) return null;
  return (
    <figure className="space-y-2" aria-label={spec.title}>
      <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-white/[0.08]">
        {rows.map((row, index) => (
          <span key={row.label} className="h-full bg-slate-900 dark:bg-white" style={{ width: `${(row.value / total) * 100}%`, opacity: Math.max(0.18, 0.92 - index * 0.11), marginLeft: index ? 1 : 0 }} title={hidden ? row.label : `${row.label}: ${formatEur(row.value)}`} />
        ))}
      </div>
      <ul className="grid grid-cols-2 gap-x-4 gap-y-1 px-1 text-[12px] font-medium text-slate-600 dark:text-slate-300">
        {rows.map((row, index) => (
          <li key={row.label} className="flex min-w-0 items-center gap-1.5">
            <span aria-hidden className="inline-block h-2 w-2 shrink-0 rounded-sm bg-slate-900 dark:bg-white" style={{ opacity: Math.max(0.18, 0.92 - index * 0.11) }} />
            <span className="min-w-0 truncate">{row.label}</span>
            <span className="ml-auto shrink-0 tabular-nums text-slate-500 dark:text-slate-400">{Math.round((row.value / total) * 1000) / 10} %</span>
          </li>
        ))}
      </ul>
    </figure>
  );
}

export function ReportChart({ spec, hidden }: { spec: ChartSpec; hidden: boolean }) {
  if (spec.type === 'bars') return <BarsChart spec={spec} hidden={hidden} />;
  if (spec.type === 'line') return <LineChart spec={spec} hidden={hidden} />;
  return <ShareChart spec={spec} hidden={hidden} />;
}
