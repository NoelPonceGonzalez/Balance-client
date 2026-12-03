/**
 * MACROFASE 02 — Piezas comunes de Wealth, Inversiones y Finanzas: cifras con su moneda, proporciones con su
 * denominador, barras discretas y avisos de cobertura. Sin dependencias nuevas.
 */
import type { ReactNode } from 'react';
import { formatEur } from '@/lib/format';
import { cn } from '@/lib/utils';

export interface Coverage {
  complete: boolean;
  missing: string[];
}

export interface Figure {
  eur: number | null;
  coverage: Coverage;
  origin: string[];
  estimate?: boolean;
}

const PCT = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1, minimumFractionDigits: 0 });

export function money(value: number | null | undefined, hidden = false): string {
  if (hidden) return '•••••';
  // M06.5.B (4): el negativo, con el mismo signo «−» que el resto de la app (Intl pone un guion corto).
  return formatEur(value ?? null).replace(/^-/, '−');
}

export function signedMoney(value: number | null | undefined, hidden = false): string {
  if (hidden) return '•••••';
  if (value == null || !Number.isFinite(value)) return '—';
  const text = formatEur(Math.abs(value));
  return value > 0.004 ? `+${text}` : value < -0.004 ? `−${text}` : text;
}

/** Proporción 0–1 → «12,5 %». null → «—» (sin denominador válido). */
export function pct(share: number | null | undefined, signed = false): string {
  if (share == null || !Number.isFinite(share)) return '—';
  const value = share * 100;
  const text = `${PCT.format(Math.abs(value))} %`;
  if (!signed) return value < 0 ? `−${text}` : text;
  return value > 0.04 ? `+${text}` : value < -0.04 ? `−${text}` : text;
}

export const tone = (value: number | null | undefined) =>
  value == null || Math.abs(value) < 0.005 ? '' : value > 0 ? 'text-[#16c784]' : 'text-[#ea3943]';

export function Section({ title, aside, children, className }: { title: string; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn('space-y-2', className)}>
      <div className="flex items-baseline justify-between gap-3 px-1">
        <h3 className="text-[13px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{title}</h3>
        {aside && <span className="text-[12px] font-medium text-slate-400">{aside}</span>}
      </div>
      {children}
    </section>
  );
}

/** Fila plana: etiqueta, detalle y cifra. */
export function Line({ label, detail, value, valueClass, onClick, muted }: { label: ReactNode; detail?: ReactNode; value: ReactNode; valueClass?: string; onClick?: () => void; muted?: boolean }) {
  const body = (
    <>
      <span className="min-w-0 flex-1">
        <span className={cn('line-clamp-2 text-[15px] font-semibold leading-snug', muted && 'text-slate-400 dark:text-slate-500')}>{label}</span>
        {/* M06.5.B (4): hasta dos líneas; en una sola se cortaban importes a medias («debes 138.40…»). */}
        {detail && <span className="mt-0.5 line-clamp-2 text-[13px] font-medium leading-snug text-slate-500 dark:text-slate-400">{detail}</span>}
      </span>
      <span className={cn('shrink-0 text-right text-[15px] font-semibold tabular-nums', valueClass)}>{value}</span>
    </>
  );
  if (onClick) {
    return (
      <button type="button" onClick={onClick} className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-2xl px-2 py-2.5 text-left transition-colors duration-150 active:bg-slate-50 dark:active:bg-white/[0.04]">
        {body}
      </button>
    );
  }
  return <div className="flex items-center gap-3 py-2.5">{body}</div>;
}

/** Barra horizontal discreta con su proporción (0–1). */
export function ShareBar({ share, className }: { share: number | null; className?: string }) {
  const width = share == null || !Number.isFinite(share) ? 0 : Math.max(0, Math.min(1, share)) * 100;
  return (
    <span aria-hidden className={cn('block h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-white/[0.08]', className)}>
      <span className="block h-full rounded-full bg-slate-900 dark:bg-white" style={{ width: `${width}%` }} />
    </span>
  );
}

/** Qué falta para que una cifra sea completa. Plegado por defecto: la cifra parcial sigue siendo útil. */
export function CoverageNote({ coverage, label = 'Faltan datos' }: { coverage: Coverage; label?: string }) {
  if (coverage.complete) return null;
  return (
    <details className="rounded-2xl bg-amber-50/80 px-3 py-2 text-[13px] text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
      <summary className="cursor-pointer font-semibold">{label} ({coverage.missing.length})</summary>
      <ul className="mt-1 space-y-0.5">
        {coverage.missing.slice(0, 12).map((item) => <li key={item}>{item}</li>)}
      </ul>
    </details>
  );
}

/** Línea simple (sin interacción) para series cortas; los tramos incompletos van punteados. */
export function MiniLine({ points, height = 64 }: { points: { value: number | null; complete: boolean }[]; height?: number }) {
  const values = points.map((point) => point.value).filter((value): value is number => value != null && Number.isFinite(value));
  if (values.length < 2) return <p className="px-1 text-[13px] text-slate-400">Aún no hay suficientes días para dibujar la evolución.</p>;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const width = 320;
  const step = width / Math.max(1, points.length - 1);
  const y = (value: number) => height - 4 - ((value - min) / span) * (height - 8);
  const segments: { d: string; complete: boolean }[] = [];
  for (let index = 1; index < points.length; index += 1) {
    const a = points[index - 1];
    const b = points[index];
    if (a.value == null || b.value == null) continue;
    segments.push({ d: `M${((index - 1) * step).toFixed(1)},${y(a.value).toFixed(1)}L${(index * step).toFixed(1)},${y(b.value).toFixed(1)}`, complete: a.complete && b.complete });
  }
  return (
    <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" className="block h-16 w-full text-slate-900 dark:text-white" aria-hidden>
      {segments.map((segment, index) => (
        <path key={index} d={segment.d} fill="none" stroke="currentColor" strokeWidth={1.6} strokeDasharray={segment.complete ? undefined : '3 3'} opacity={segment.complete ? 0.9 : 0.45} vectorEffect="non-scaling-stroke" />
      ))}
    </svg>
  );
}
