/**
 * MACROFASE 05 (G) — Un informe en pantalla: resumen en frases, apartados con sus cifras (y si son registradas,
 * previstas, estimadas o de hoy), tablas, gráficas y lo que falta. Las cifras ocultas se respetan en todo.
 */
import { useState } from 'react';
import { Notice } from '@/components/finance/FormKit';
import { Section } from '@/components/finance/Figures';
import { maskNumbers } from '@/lib/ai-stream';
import { formatEur } from '@/lib/format';
import { BASIS_LABEL } from '@/lib/report-export';
import type { ReportContent, ReportFact, ReportSection, ReportUnit } from '@/lib/report-types';
import { cn } from '@/lib/utils';
import { ReportChart } from '@/components/reports/ReportChart';

const NUM = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 });

export function reportValue(value: number | string | null | undefined, unit: ReportUnit, hidden: boolean, signed = false): string {
  if (value == null || value === '') return '—';
  if (typeof value === 'string') {
    if (unit === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return `${value.slice(8, 10)}/${value.slice(5, 7)}/${value.slice(0, 4)}`;
    return value;
  }
  if (!Number.isFinite(value)) return '—';
  if (hidden && (unit === 'EUR' || unit === '%')) return '•••••';
  const sign = signed && value > 0.004 ? '+' : '';
  if (unit === 'EUR') return `${sign}${value < 0 ? '−' : ''}${formatEur(Math.abs(value))}`;
  if (unit === '%') return `${sign}${value < 0 ? '−' : ''}${NUM.format(Math.abs(value))} %`;
  if (unit === 'days') return `${NUM.format(value)} días`;
  return `${sign}${NUM.format(value)}`;
}

const BASIS_CLASS: Record<string, string> = {
  confirmed: 'bg-slate-100 text-slate-600 dark:bg-white/[0.08] dark:text-slate-300',
  forecast: 'bg-sky-50 text-sky-800 dark:bg-sky-400/10 dark:text-sky-200',
  estimate: 'bg-amber-50 text-amber-900 dark:bg-amber-400/10 dark:text-amber-200',
  current: 'bg-violet-50 text-violet-800 dark:bg-violet-400/10 dark:text-violet-200',
};

function BasisChip({ basis }: { basis: ReportFact['basis'] }) {
  return <span className={cn('inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-semibold', BASIS_CLASS[basis])}>{BASIS_LABEL[basis]}</span>;
}

function FactRow({ fact, hidden, showBasis }: { fact: ReportFact; hidden: boolean; showBasis: boolean }) {
  const delta = fact.delta ?? null;
  return (
    <div className="flex items-start gap-3 py-2.5">
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold leading-snug">{fact.label}</span>
        {(fact.previous != null || fact.note || showBasis) && (
          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] font-medium text-slate-500 dark:text-slate-400">
            {fact.previous != null && <span>Antes {reportValue(fact.previous, fact.unit, hidden)}</span>}
            {fact.note && <span>{hidden ? maskNumbers(fact.note) : fact.note}</span>}
            {showBasis && <BasisChip basis={fact.basis} />}
          </span>
        )}
      </span>
      <span className="shrink-0 text-right">
        <span className="block text-[15px] font-semibold tabular-nums">{reportValue(fact.value, fact.unit, hidden)}</span>
        {delta != null && Math.abs(delta) > 0.004 && <span className="block text-[12px] font-semibold tabular-nums text-slate-500 dark:text-slate-400">{reportValue(delta, fact.unit, hidden, true)}</span>}
      </span>
    </div>
  );
}

function SectionTable({ section, hidden }: { section: ReportSection; hidden: boolean }) {
  const [all, setAll] = useState(false);
  const table = section.table;
  if (!table?.rows.length) return null;
  const rows = all ? table.rows : table.rows.slice(0, 8);
  const [first, ...rest] = table.columns;
  const main = rest.find((column) => column.unit === 'EUR') || rest[0];
  const others = rest.filter((column) => column !== main).slice(0, 3);
  return (
    <div className="space-y-1">
      <ul className="divide-y divide-slate-100 dark:divide-white/[0.08]">
        {rows.map((row, index) => (
          <li key={index} className="flex items-start gap-3 py-2.5">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] font-semibold">{reportValue(row[first.key] ?? null, first.unit, hidden)}</span>
              {others.length > 0 && (
                <span className="mt-0.5 block truncate text-[12px] font-medium text-slate-500 dark:text-slate-400">
                  {others.map((column) => `${column.label}: ${reportValue(row[column.key] ?? null, column.unit, hidden, column.key === 'delta')}`).join(' · ')}
                </span>
              )}
            </span>
            {main && <span className="shrink-0 text-[14px] font-semibold tabular-nums">{reportValue(row[main.key] ?? null, main.unit, hidden, main.key === 'delta')}</span>}
          </li>
        ))}
      </ul>
      {table.rows.length > 8 && (
        <button type="button" onClick={() => setAll((value) => !value)} className="px-1 text-[13px] font-semibold text-slate-600 underline-offset-2 hover:underline dark:text-slate-300">
          {all ? 'Ver menos' : `Ver las ${table.rows.length} filas`}
        </button>
      )}
    </div>
  );
}

function SectionBlock({ section, hidden }: { section: ReportSection; hidden: boolean }) {
  const mixed = new Set(section.facts.map((fact) => fact.basis)).size > 1;
  const empty = section.status !== 'ok' && !section.facts.length;
  return (
    <Section title={section.title} aside={section.status === 'insufficient' ? 'Datos insuficientes' : BASIS_LABEL[section.basis]}>
      <div className="rounded-[22px] bg-slate-50 px-4 py-1 dark:bg-white/[0.05]">
        {empty ? (
          <p className="py-3 text-[14px] font-medium text-slate-500 dark:text-slate-400">{section.notes[0] || 'Sin datos en este periodo.'}</p>
        ) : (
          <>
            {section.facts.length > 0 && (
              <div className="divide-y divide-slate-100 dark:divide-white/[0.08]">
                {section.facts.map((fact) => <FactRow key={fact.id} fact={fact} hidden={hidden} showBasis={mixed && fact.basis !== section.basis} />)}
              </div>
            )}
            {section.chart && <div className="py-3"><ReportChart spec={section.chart} hidden={hidden} /></div>}
            <SectionTable section={section} hidden={hidden} />
          </>
        )}
      </div>
      {!empty && section.notes.length > 0 && (
        <details className="px-1 text-[12px] font-medium leading-snug text-slate-500 dark:text-slate-400">
          <summary className="cursor-pointer select-none">Cómo se calcula</summary>
          <ul className="mt-1 space-y-1">{section.notes.map((note) => <li key={note}>{hidden ? maskNumbers(note) : note}</li>)}</ul>
        </details>
      )}
    </Section>
  );
}

export function ReportView({ report, hidden, aiSummary }: { report: ReportContent; hidden: boolean; aiSummary?: string | null }) {
  const made = new Intl.DateTimeFormat('es-ES', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(report.generatedAt));
  return (
    <div className="space-y-5">
      <header className="space-y-1 px-1">
        <p className="text-[13px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{report.title}</p>
        <h2 className="text-[22px] font-bold leading-tight">{report.period.label}</h2>
        <p className="text-[13px] font-medium text-slate-500 dark:text-slate-400">Generado el {made} · Euros{report.period.partial ? ` · En curso (${report.period.elapsedDays} de ${report.period.days} días)` : ''}</p>
      </header>
      {report.meta.disclaimer && <Notice tone="warn">{report.meta.disclaimer}</Notice>}
      {(report.statements.length > 0 || aiSummary) && (
        <div className="space-y-2 rounded-[22px] bg-slate-100/80 px-4 py-4 text-slate-900 dark:bg-white/[0.06] dark:text-slate-100">
          <p className="text-[12px] font-semibold uppercase tracking-wide opacity-60">En resumen</p>
          {aiSummary && <p className="text-[15px] font-medium leading-snug">{hidden ? maskNumbers(aiSummary) : aiSummary}</p>}
          <ul className="space-y-1.5">
            {report.statements.map((statement) => (
              <li key={statement.id} className="flex gap-2 text-[14px] font-medium leading-snug">
                <span aria-hidden className={cn('mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full', statement.tone === 'attention' ? 'bg-amber-400' : statement.tone === 'positive' ? 'bg-emerald-400' : 'bg-current opacity-60')} />
                <span>{hidden ? maskNumbers(statement.text) : statement.text}</span>
              </li>
            ))}
          </ul>
          {aiSummary && <p className="text-[11px] font-medium opacity-60">El primer párrafo está redactado con IA a partir de estas cifras, que son las que cuentan.</p>}
        </div>
      )}
      {report.sections.map((section) => <SectionBlock key={section.id} section={section} hidden={hidden} />)}
      <Section title="Sobre este informe">
        <div className="space-y-1.5 rounded-[22px] bg-slate-50 px-4 py-3 text-[13px] font-medium leading-snug text-slate-600 dark:bg-white/[0.05] dark:text-slate-300">
          <p>{report.meta.basisNote}</p>
          <p>Fuentes: {report.meta.sources.join(' · ')}.</p>
          {report.meta.limitations.map((item) => <p key={item}>{item}</p>)}
          {report.meta.coverage.missing.length > 0 && <p className="text-amber-800 dark:text-amber-200">Falta: {report.meta.coverage.missing.join(' · ')}.</p>}
        </div>
      </Section>
    </div>
  );
}
