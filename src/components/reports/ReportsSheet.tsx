/**
 * MACROFASE 05 (G/H) — «Informes», abierto desde Finanzas. Crear un informe (se calcula al momento), guardar una copia
 * (no cambia aunque cambien los datos; regenerar hace otra), exportar en el dispositivo (PDF, Excel, CSV) y elegir los
 * resúmenes periódicos. Sin enlaces públicos, sin compartir y sin correo. Funciona sin IA.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Modal } from '@/components/Modal';
import { Notice, RowSwitch } from '@/components/finance/FormKit';
import { Section } from '@/components/finance/Figures';
import { api, ApiError } from '@/lib/api';
import { downloadReportCsv, downloadReportWorkbook, KIND_LABEL, reportFileName } from '@/lib/report-export';
import { downloadReportPdf } from '@/lib/report-pdf';
import type { ReportContent, ReportKind } from '@/lib/report-types';
import { cn } from '@/lib/utils';
import { ReportView } from '@/components/reports/ReportView';
import type { AiSettings, AiStatus } from '@/components/intelligence/AssistantPanel';

type Tab = 'new' | 'saved' | 'summaries';
const TABS: { id: Tab; label: string }[] = [
  { id: 'new', label: 'Nuevo' },
  { id: 'saved', label: 'Guardados' },
  { id: 'summaries', label: 'Resúmenes' },
];
const KINDS: { id: ReportKind; label: string }[] = [
  { id: 'weekly', label: 'Semana' },
  { id: 'monthly', label: 'Mes' },
  { id: 'annual', label: 'Año' },
  { id: 'investments', label: 'Cartera' },
  { id: 'custom', label: 'Otro' },
];
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

export interface ReportParams {
  kind: ReportKind;
  week?: string;
  month?: string;
  year?: string;
  days?: number;
  from?: string;
  to?: string;
}

interface StoredRow { id: string; kind: ReportKind; from: string; to: string; label: string; generatedAt: string; version: string; origin: 'manual' | 'scheduled'; supersedes: string | null; superseded: boolean }
interface Summaries { frequency: 'off' | 'weekly' | 'monthly' | 'annual'; enrich: boolean; notify: boolean }
type Settings = AiSettings & { summaries?: Summaries };

const pad = (n: number) => String(n).padStart(2, '0');
function localDay(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
function addDays(day: string, delta: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + delta * 86_400_000).toISOString().slice(0, 10);
}
function mondayOf(day: string): string {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return addDays(day, -((weekday + 6) % 7));
}

/** Opciones de periodo calculadas en el dispositivo (el servidor vuelve a validar con el día del usuario). */
export function periodOptions(today: string) {
  const monday = mondayOf(today);
  const weeks = Array.from({ length: 10 }, (_, index) => {
    const from = addDays(monday, -7 * index);
    const to = addDays(from, 6);
    return { id: from, label: index === 0 ? 'Esta semana (en curso)' : `Del ${Number(from.slice(8))} de ${MONTHS[Number(from.slice(5, 7)) - 1]} al ${Number(to.slice(8))} de ${MONTHS[Number(to.slice(5, 7)) - 1]}` };
  });
  const [y, m] = today.split('-').map(Number);
  const months = Array.from({ length: 24 }, (_, index) => {
    const date = new Date(Date.UTC(y, m - 1 - index, 1));
    const id = `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}`;
    const name = MONTHS[date.getUTCMonth()];
    return { id, label: `${name.charAt(0).toUpperCase()}${name.slice(1)} de ${date.getUTCFullYear()}${index === 0 ? ' (en curso)' : ''}` };
  });
  const years = Array.from({ length: 5 }, (_, index) => ({ id: String(y - index), label: index === 0 ? `${y} (hasta hoy)` : String(y - index) }));
  return { weeks, months, years };
}

/** Parámetros para regenerar el mismo informe a partir de uno guardado. */
export function paramsOfReport(report: ReportContent): ReportParams {
  const { kind, period } = report;
  if (kind === 'weekly') return { kind, week: period.from };
  if (kind === 'monthly') return { kind, month: period.from.slice(0, 7) };
  if (kind === 'annual') return { kind, year: period.from.slice(0, 4) };
  if (kind === 'investments') return { kind, days: period.days };
  return { kind, from: period.from, to: period.to };
}

function message(problem: unknown, fallback: string) {
  return problem instanceof ApiError ? problem.message : fallback;
}

/** Exportar en el dispositivo. Con las cifras ocultas, pide un segundo toque: el archivo lleva las cifras reales. */
function ExportBar({ report, hidden }: { report: ReportContent; hidden: boolean }) {
  const [pending, setPending] = useState<'pdf' | 'xlsx' | 'csv' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (format: 'pdf' | 'xlsx' | 'csv') => {
    if (hidden && pending !== format) { setPending(format); return; }
    setPending(null);
    setBusy(true);
    setError(null);
    try {
      if (format === 'pdf') await downloadReportPdf(report, reportFileName(report, 'pdf'));
      else if (format === 'xlsx') await downloadReportWorkbook(report);
      else downloadReportCsv(report);
    } catch {
      setError('No se ha podido crear el archivo.');
    } finally {
      setBusy(false);
    }
  };
  const button = (format: 'pdf' | 'xlsx' | 'csv', label: string) => (
    <button type="button" disabled={busy} onClick={() => { void run(format); }} className={cn('h-9 flex-1 rounded-full text-[14px] font-semibold transition-colors disabled:opacity-50', pending === format ? 'bg-amber-100 text-amber-900 dark:bg-amber-400/20 dark:text-amber-100' : 'bg-slate-100 text-slate-800 dark:bg-white/[0.08] dark:text-slate-100')}>
      {pending === format ? 'Confirmar' : label}
    </button>
  );
  return (
    <div className="space-y-2">
      <div className="flex gap-2">{button('pdf', 'PDF')}{button('xlsx', 'Excel')}{button('csv', 'CSV')}</div>
      {pending && <p className="px-1 text-[12px] font-medium text-amber-800 dark:text-amber-200">Tienes las cifras ocultas: el archivo las incluirá. Toca «Confirmar» para crearlo.</p>}
      <p className="px-1 text-[12px] font-medium text-slate-500 dark:text-slate-400">Se crea en este dispositivo. Balance no lo sube ni lo envía a nadie.</p>
      {error && <Notice tone="error">{error}</Notice>}
    </div>
  );
}

function AiSummaryButton({ params, status, settings, onText }: { params: ReportParams; status: AiStatus | null; settings: Settings | null; onText: (text: string | null, note: string) => void }) {
  const [busy, setBusy] = useState(false);
  const ready = status?.enabled && status.mode === 'live' && status.consent;
  if (!status || !settings) return null;
  const ask = async () => {
    setBusy(true);
    try {
      const out = await api<{ summary: { text: string | null; enriched: boolean; note: string } }>('/api/ai/reports/preview', { method: 'POST', body: JSON.stringify({ ...params, enrich: true }) });
      onText(out.summary.enriched ? out.summary.text : null, out.summary.note);
    } catch (problem) {
      onText(null, message(problem, 'No se ha podido redactar.'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <button type="button" disabled={busy || !ready} onClick={() => { void ask(); }} className="h-9 w-full rounded-full bg-slate-100 text-[14px] font-semibold text-slate-800 disabled:opacity-50 dark:bg-white/[0.08] dark:text-slate-100" title={ready ? undefined : 'Necesita la IA activada y tu permiso (Inteligencia › Resumen)'}>
      {busy ? 'Redactando…' : ready ? 'Redactar el resumen con IA' : 'Resumen con IA: no disponible'}
    </button>
  );
}

export function ReportsSheet({ hidden, onClose }: { hidden: boolean; onClose: () => void }) {
  const [tab, setTab] = useState<Tab>('new');
  const today = useMemo(() => localDay(new Date()), []);
  const options = useMemo(() => periodOptions(today), [today]);
  const [kind, setKind] = useState<ReportKind>('monthly');
  const [week, setWeek] = useState(options.weeks[1].id);
  const [month, setMonth] = useState(options.months[1].id);
  const [year, setYear] = useState(options.years[0].id);
  const [days, setDays] = useState(365);
  const [from, setFrom] = useState(addDays(today, -29));
  const [to, setTo] = useState(today);
  const [report, setReport] = useState<ReportContent | null>(null);
  const [params, setParams] = useState<ReportParams | null>(null);
  const [aiText, setAiText] = useState<string | null>(null);
  const [aiNote, setAiNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [saved, setSaved] = useState<StoredRow[] | null>(null);
  const [opened, setOpened] = useState<{ id: string; report: ReportContent; replacedBy: string | null; origin: string; summary?: { text: string | null; enriched: boolean } | null } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [status, setStatus] = useState<AiStatus | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);

  const current = (): ReportParams => {
    if (kind === 'weekly') return { kind, week };
    if (kind === 'monthly') return { kind, month };
    if (kind === 'annual') return { kind, year };
    if (kind === 'investments') return { kind, days };
    return { kind, from, to };
  };

  const generate = async () => {
    const next = current();
    setBusy(true);
    setError(null);
    setInfo(null);
    setAiText(null);
    setAiNote(null);
    try {
      const out = await api<{ report: ReportContent }>('/api/ai/reports/preview', { method: 'POST', body: JSON.stringify(next) });
      setReport(out.report);
      setParams(next);
    } catch (problem) {
      setError(message(problem, 'No se ha podido crear el informe.'));
    } finally {
      setBusy(false);
    }
  };

  const save = async (body: ReportParams & { supersedes?: string }) => {
    setBusy(true);
    setError(null);
    try {
      const out = await api<{ id: string; report: ReportContent }>('/api/ai/reports', { method: 'POST', body: JSON.stringify(body) });
      setInfo(body.supersedes ? 'Se ha guardado una copia nueva. La anterior sigue igual.' : 'Copia guardada. No cambiará aunque cambien tus datos.');
      setSaved(null);
      return out;
    } catch (problem) {
      setError(message(problem, 'No se ha podido guardar.'));
      return null;
    } finally {
      setBusy(false);
    }
  };

  const loadSaved = useCallback(async () => {
    setError(null);
    try {
      setSaved((await api<{ reports: StoredRow[] }>('/api/ai/reports')).reports);
    } catch (problem) {
      setError(message(problem, 'No se han podido cargar los informes guardados.'));
    }
  }, []);

  const loadAi = useCallback(async () => {
    try {
      const [nextStatus, nextSettings] = await Promise.all([api<AiStatus>('/api/ai/status'), api<Settings>('/api/ai/settings')]);
      setStatus(nextStatus);
      setSettings(nextSettings);
    } catch {
      /* La IA es opcional: los informes funcionan sin ella. */
    }
  }, []);

  useEffect(() => { void loadAi(); }, [loadAi]);
  useEffect(() => { if (tab === 'saved' && !saved) void loadSaved(); }, [tab, saved, loadSaved]);

  const open = async (id: string) => {
    setBusy(true);
    setError(null);
    try {
      const out = await api<{ id: string; report: ReportContent; replacedBy: string | null; origin: string; summary: { text: string | null; enriched: boolean } | null }>(`/api/ai/reports/${id}`);
      setOpened(out);
    } catch (problem) {
      setError(message(problem, 'No se ha podido abrir.'));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string) => {
    if (confirmDelete !== id) { setConfirmDelete(id); return; }
    setConfirmDelete(null);
    setBusy(true);
    try {
      await api(`/api/ai/reports/${id}`, { method: 'DELETE' });
      setOpened(null);
      setSaved(null);
      setInfo('Copia borrada. Tus datos no cambian.');
    } catch (problem) {
      setError(message(problem, 'No se ha podido borrar.'));
    } finally {
      setBusy(false);
    }
  };

  const saveSummaries = async (patch: Partial<Summaries>) => {
    if (!settings) return;
    setBusy(true);
    setError(null);
    try {
      setSettings(await api<Settings>('/api/ai/settings', { method: 'PATCH', body: JSON.stringify({ summaries: patch }) }));
    } catch (problem) {
      setError(message(problem, 'No se ha podido guardar.'));
    } finally {
      setBusy(false);
    }
  };

  const select = 'h-11 w-full rounded-2xl border border-slate-200 bg-white px-3 text-[15px] font-medium dark:border-white/10 dark:bg-white/[0.06]';
  const summaries = settings?.summaries;

  return (
    <Modal title="Informes" onClose={onClose}>
      <div className="space-y-4">
        <div role="tablist" aria-label="Apartado de Informes" className="grid grid-cols-3 gap-0.5 rounded-full bg-slate-100/80 p-0.5 dark:bg-white/[0.08]">
          {TABS.map((option) => (
            <button key={option.id} type="button" role="tab" aria-selected={tab === option.id} onClick={() => { setTab(option.id); setError(null); setInfo(null); setOpened(null); }} className={cn('h-8 min-w-0 truncate rounded-full px-1 text-[13px] font-semibold transition-colors duration-200', tab === option.id ? 'bg-white text-slate-950 shadow-[0_1px_2px_rgba(15,23,42,0.08),0_2px_8px_rgba(15,23,42,0.06)] dark:bg-white/[0.14] dark:text-white dark:shadow-none' : 'text-[#55657c] dark:text-slate-400')}>
              {option.label}
            </button>
          ))}
        </div>
        {error && <Notice tone="error">{error}</Notice>}
        {info && <Notice>{info}</Notice>}

        {tab === 'new' && (
          <div className="space-y-4">
            <div role="radiogroup" aria-label="Tipo de informe" className="grid grid-cols-5 gap-0.5 rounded-full bg-slate-100/80 p-0.5 dark:bg-white/[0.08]">
              {KINDS.map((option) => (
                <button key={option.id} type="button" role="radio" aria-checked={kind === option.id} onClick={() => setKind(option.id)} className={cn('h-8 min-w-0 truncate rounded-full text-[12px] font-semibold min-[360px]:text-[13px]', kind === option.id ? 'bg-white text-slate-950 shadow-sm dark:bg-white/[0.14] dark:text-white' : 'text-[#55657c] dark:text-slate-400')}>
                  {option.label}
                </button>
              ))}
            </div>
            <div className="space-y-2">
              {kind === 'weekly' && <select aria-label="Semana" className={select} value={week} onChange={(event) => setWeek(event.target.value)}>{options.weeks.map((row) => <option key={row.id} value={row.id}>{row.label}</option>)}</select>}
              {kind === 'monthly' && <select aria-label="Mes" className={select} value={month} onChange={(event) => setMonth(event.target.value)}>{options.months.map((row) => <option key={row.id} value={row.id}>{row.label}</option>)}</select>}
              {kind === 'annual' && <select aria-label="Año" className={select} value={year} onChange={(event) => setYear(event.target.value)}>{options.years.map((row) => <option key={row.id} value={row.id}>{row.label}</option>)}</select>}
              {kind === 'investments' && <select aria-label="Periodo" className={select} value={days} onChange={(event) => setDays(Number(event.target.value))}>{[30, 90, 365, 730].map((value) => <option key={value} value={value}>{value === 365 ? 'Último año' : value === 730 ? 'Últimos dos años' : `Últimos ${value} días`}</option>)}</select>}
              {kind === 'custom' && (
                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1 text-[12px] font-semibold text-slate-500">Desde<input type="date" className={select} value={from} max={today} onChange={(event) => setFrom(event.target.value)} /></label>
                  <label className="space-y-1 text-[12px] font-semibold text-slate-500">Hasta<input type="date" className={select} value={to} onChange={(event) => setTo(event.target.value)} /></label>
                </div>
              )}
              <p className="px-1 text-[12px] font-medium text-slate-500 dark:text-slate-400">{kind === 'annual' ? 'Resumen informativo: no es una declaración fiscal.' : kind === 'investments' ? 'Cartera de hoy y rentabilidad del periodo. Información, no recomendación.' : 'Las mismas cifras que tus pantallas, con lo previsto aparte.'}</p>
            </div>
            <button type="button" disabled={busy} onClick={() => { void generate(); }} className="h-11 w-full rounded-full bg-slate-950 text-[15px] font-semibold text-white disabled:opacity-50 dark:bg-white dark:text-slate-950">
              {busy && !report ? 'Calculando…' : report ? 'Volver a calcular' : 'Ver informe'}
            </button>
            {report && params && (
              <div className="space-y-4">
                <div className="space-y-2">
                  <ExportBar report={report} hidden={hidden} />
                  <button type="button" disabled={busy} onClick={() => { void save(params); }} className="h-9 w-full rounded-full bg-slate-100 text-[14px] font-semibold text-slate-800 disabled:opacity-50 dark:bg-white/[0.08] dark:text-slate-100">Guardar una copia</button>
                  <AiSummaryButton params={params} status={status} settings={settings} onText={(text, note) => { setAiText(text); setAiNote(note); }} />
                  {aiNote && <p className="px-1 text-[12px] font-medium text-slate-500 dark:text-slate-400">{aiNote}</p>}
                </div>
                <ReportView report={report} hidden={hidden} aiSummary={aiText} />
              </div>
            )}
          </div>
        )}

        {tab === 'saved' && !opened && (
          <div className="space-y-3">
            {!saved && <p className="px-1 py-6 text-center text-[14px] text-slate-500">Cargando…</p>}
            {saved && !saved.length && <p className="px-1 py-6 text-center text-[14px] font-medium text-slate-500 dark:text-slate-400">Aún no has guardado ningún informe. Las copias guardadas no cambian aunque cambien tus datos.</p>}
            {saved && saved.length > 0 && (
              <ul className="divide-y divide-slate-100 dark:divide-white/[0.08]">
                {saved.map((row) => (
                  <li key={row.id}>
                    <button type="button" onClick={() => { void open(row.id); }} className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-2xl px-2 py-3 text-left active:bg-slate-50 dark:active:bg-white/[0.04]">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-semibold">{KIND_LABEL[row.kind]} · {row.label}</span>
                        <span className="mt-0.5 block truncate text-[13px] font-medium text-slate-500 dark:text-slate-400">
                          {new Intl.DateTimeFormat('es-ES', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(row.generatedAt))}
                          {row.origin === 'scheduled' ? ' · Periódico' : ''}{row.superseded ? ' · Hay una versión más nueva' : ''}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {tab === 'saved' && opened && (
          <div className="space-y-4">
            <button type="button" onClick={() => setOpened(null)} className="px-1 text-[14px] font-semibold text-slate-600 dark:text-slate-300">‹ Guardados</button>
            <Notice>Copia guardada el {new Intl.DateTimeFormat('es-ES', { dateStyle: 'long', timeStyle: 'short' }).format(new Date(opened.report.generatedAt))}, con los datos de ese momento.{opened.replacedBy ? ' Hay una versión regenerada más nueva.' : ''}</Notice>
            <div className="space-y-2">
              <ExportBar report={opened.report} hidden={hidden} />
              <button type="button" disabled={busy} onClick={() => { void save({ ...paramsOfReport(opened.report), supersedes: opened.id }).then((out) => { if (out) setOpened({ id: out.id, report: out.report, replacedBy: null, origin: 'manual' }); }); }} className="h-9 w-full rounded-full bg-slate-100 text-[14px] font-semibold text-slate-800 disabled:opacity-50 dark:bg-white/[0.08] dark:text-slate-100">Regenerar con los datos de hoy (copia nueva)</button>
            </div>
            <ReportView report={opened.report} hidden={hidden} aiSummary={opened.summary?.enriched ? opened.summary.text : null} />
            <div className="space-y-2">
              <button type="button" disabled={busy} onClick={() => { void remove(opened.id); }} className={cn('h-9 w-full rounded-full text-[14px] font-semibold disabled:opacity-50', confirmDelete === opened.id ? 'bg-rose-600 text-white' : 'text-[#c0262d] dark:text-rose-300')}>
                {confirmDelete === opened.id ? 'Confirmar: borrar esta copia' : 'Borrar esta copia'}
              </button>
            </div>
          </div>
        )}

        {tab === 'summaries' && (
          <div className="space-y-5">
            <p className="px-1 text-[14px] font-medium leading-snug text-slate-600 dark:text-slate-300">Un resumen de tus cifras cada semana, mes o año, guardado como informe. Apagado hasta que lo elijas. Se calcula sin IA; la redacción con IA es opcional.</p>
            {!summaries && <p className="px-1 text-[14px] text-slate-500">Cargando…</p>}
            {summaries && (
              <>
                <Section title="Frecuencia">
                  <div role="radiogroup" aria-label="Frecuencia del resumen" className="grid grid-cols-4 gap-0.5 rounded-full bg-slate-100/80 p-0.5 dark:bg-white/[0.08]">
                    {(['off', 'weekly', 'monthly', 'annual'] as const).map((value) => (
                      <button key={value} type="button" role="radio" aria-checked={summaries.frequency === value} disabled={busy} onClick={() => { void saveSummaries({ frequency: value }); }} className={cn('h-8 rounded-full text-[13px] font-semibold', summaries.frequency === value ? 'bg-white text-slate-950 shadow-sm dark:bg-white/[0.14] dark:text-white' : 'text-[#55657c] dark:text-slate-400')}>
                        {value === 'off' ? 'No' : value === 'weekly' ? 'Semanal' : value === 'monthly' ? 'Mensual' : 'Anual'}
                      </button>
                    ))}
                  </div>
                </Section>
                <div className="overflow-hidden rounded-[22px] bg-slate-50 dark:bg-white/[0.05]">
                  <RowSwitch id="sum-notify" label="Avisarme cuando esté listo" checked={summaries.notify} disabled={busy || summaries.frequency === 'off'} onChange={(next) => { void saveSummaries({ notify: next }); }} note="Un aviso breve sin cifras ni datos sensibles; el detalle se ve al abrir Balance. Cuenta como aviso inteligente (sus límites y horas de silencio)." />
                  <RowSwitch id="sum-enrich" label="Redactar con IA" checked={summaries.enrich} disabled={busy || summaries.frequency === 'off'} onChange={(next) => { void saveSummaries({ enrich: next }); }} note={status?.consent ? 'La IA solo redacta con las cifras del informe. Si falla o no cuadra, se usa el resumen sin IA.' : 'Necesita tu permiso de IA (Inteligencia › Resumen). Sin él, el resumen se hace igual, sin IA.'} />
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
