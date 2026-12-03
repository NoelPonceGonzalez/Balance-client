/**
 * 5.B — Inversiones. Hoja bajo demanda desde el Resumen: valor, resultado, rentabilidad, composición y, solo si se pide,
 * análisis avanzado (TWR, volatilidad, caída máxima y comparación con un índice). Las cifras vienen de
 * `/api/investments`; la comparación usa el histórico que Balance ya pide al mercado (`/api/market/story`, con caché).
 */
import { useEffect, useRef, useState } from 'react';
import { Modal } from '@/components/Modal';
import { Notice, VerbChips } from '@/components/finance/FormKit';
import { CoverageNote, Line, MiniLine, Section, ShareBar, money, pct, signedMoney, tone } from '@/components/finance/Figures';
import { api } from '@/lib/api';
import { formatDay } from '@/lib/format';
import { saveErrorText } from '@/lib/save-feedback';
import { cn } from '@/lib/utils';

interface Xirr { status: 'ok' | 'no_sign_change' | 'no_solution' | 'multiple' | 'invalid' | 'empty'; annual: number | null; periodReturn: number | null; spanDays: number; short: boolean; extreme: boolean }
interface Position {
  id: string; name: string; accountId: string; assetClass: string; currency: string; quantity: number; valueEur: number | null; costEur: number | null;
  unrealizedEur: number | null; unrealizedPct: number | null; realizedEur: number | null; dividendsEur: number; interestEur: number; rewardsEur: number;
  withholdingEur: number; feesInsideEur: number; buysEur: number; sellsEur: number; totalEur: number | null; totalPct: number | null; reconciled: boolean; xirr: Xirr | null; missing: string[];
}
interface Weight { key: string; label: string; eur: number; share: number | null }
interface Weights { total: number; rows: Weight[]; unknown: number }
interface Contract {
  meta: { asOf: string };
  basis: Record<string, string>;
  totals: {
    valueEur: number; valueComplete: boolean; openCostEur: number; openCostComplete: boolean; closedCostEur: number | null; salesEur: number; buysEur: number;
    unrealizedEur: number | null; unrealizedPct: number | null; realizedEur: number | null; dividendsEur: number; interestEur: number; rewardsEur: number;
    withholdingEur: number; standaloneFeesEur: number; feesInsideEur: number; totalEur: number | null; xirr: Xirr; xirrCoverage: number | null; excludedFromXirr: string[];
  };
  contributions: { in: number; out: number; net: number; complete: boolean; corrections: number };
  positions: Position[];
  balanceAccounts: { id: string; name: string; eur: number | null }[];
  exposure: { byPosition: Weights; byClass: Weights; byCurrency: Weights; byAccount: Weights; concentration: { top1: number | null; top5: number | null; count: number }; unknown: string[] };
}
interface Analysis {
  scope: string;
  convention: string;
  twr: { status: 'exact' | 'estimate' | 'insufficient'; cumulative: number | null; annual: number | null; from: string | null; to: string | null; spanDays: number; index: { date: string; value: number }[]; gaps: string[] };
  counts: { exact: number; estimate: number; gaps: number; days: number };
  volatility: number | null;
  maxDrawdown: number | null;
}

const EXPOSURES = [
  { id: 'byPosition', label: 'Activo' }, { id: 'byClass', label: 'Clase' }, { id: 'byCurrency', label: 'Moneda' }, { id: 'byAccount', label: 'Cuenta' },
] as const;
type Exposure = (typeof EXPOSURES)[number]['id'];

/** Referencias con histórico en los proveedores que Balance ya usa. Se dice qué tipo de rendimiento es cada una. */
const BENCHMARKS = [
  { id: 'world', label: 'MSCI World', kind: 'etf', key: 'yahoo:IWDA.AS', name: 'iShares Core MSCI World', note: 'ETF de acumulación en euros: incluye dividendos reinvertidos, menos los gastos del fondo.' },
  { id: 'sp', label: 'S&P 500', kind: 'index', key: 'yahoo:^GSPC', name: 'S&P 500', note: 'Índice de precio en dólares (puntos): sin dividendos ni efecto del cambio euro/dólar.' },
  { id: 'ndx', label: 'Nasdaq 100', kind: 'index', key: 'yahoo:^NDX', name: 'Nasdaq 100', note: 'Índice de precio en dólares (puntos): sin dividendos ni efecto del cambio euro/dólar.' },
  { id: 'btc', label: 'Bitcoin', kind: 'crypto', key: 'coingecko:bitcoin', name: 'Bitcoin', note: 'Precio en euros.' },
] as const;
type BenchmarkId = (typeof BENCHMARKS)[number]['id'];

function xirrText(result: Xirr | null): { value: string; detail: string } {
  if (!result) return { value: '—', detail: 'Sin flujos completos' };
  if (result.status === 'ok') {
    if (result.short || result.extreme) return { value: pct(result.periodReturn, true), detail: `en ${result.spanDays} días, sin anualizar${result.extreme ? ' (la anual sería extrema)' : ''}` };
    return { value: `${pct(result.annual, true)} al año`, detail: `ponderada por el dinero (XIRR), ${result.spanDays} días` };
  }
  const why: Record<Xirr['status'], string> = {
    ok: '',
    no_sign_change: 'Hacen falta entradas y salidas de dinero (o un valor actual)',
    no_solution: 'Estos flujos no tienen una rentabilidad que los explique',
    multiple: 'Estos flujos admiten varias rentabilidades: no se elige ninguna',
    invalid: 'Datos no válidos para calcularla',
    empty: 'Todavía no hay flujos suficientes',
  };
  return { value: '—', detail: why[result.status] };
}

export function InvestmentsSheet({ hidden, onClose }: { hidden: boolean; onClose: () => void }) {
  const [data, setData] = useState<Contract | null>(null);
  const [error, setError] = useState('');
  const [exposure, setExposure] = useState<Exposure>('byPosition');
  const [open, setOpen] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [analysisState, setAnalysisState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [benchmark, setBenchmark] = useState<BenchmarkId | null>(null);
  const [bench, setBench] = useState<{ id: BenchmarkId; ret: number | null; from: string | null; to: string | null; note: string } | null>(null);
  const benchSeq = useRef(0);

  useEffect(() => {
    let alive = true;
    api<Contract>('/api/investments')
      .then((next) => { if (alive) setData(next); })
      .catch((err) => { if (alive) setError(saveErrorText(err)); });
    return () => { alive = false; };
  }, []);

  const runAnalysis = async () => {
    setAnalysisState('loading');
    try {
      setAnalysis(await api<Analysis>('/api/investments/analysis?days=365'));
      setAnalysisState('idle');
    } catch {
      setAnalysisState('error');
    }
  };

  useEffect(() => {
    if (!benchmark || !analysis?.twr.from) return;
    const choice = BENCHMARKS.find((item) => item.id === benchmark);
    if (!choice) return;
    const mine = ++benchSeq.current;
    const from = analysis.twr.from;
    const to = analysis.twr.to;
    const days = Math.min(365, Math.max(30, analysis.twr.spanDays + 2));
    const query = new URLSearchParams({ kind: choice.kind, key: choice.key, name: choice.name, days: String(days) });
    api<{ series: { at: string; eur: number }[] }>(`/api/market/story?${query}`)
      .then((story) => {
        if (mine !== benchSeq.current) return;
        const inside = story.series.filter((point) => point.at.slice(0, 10) >= from && (!to || point.at.slice(0, 10) <= to));
        const first = inside[0];
        const last = inside[inside.length - 1];
        const ret = first && last && first.eur > 0 && inside.length >= 2 ? last.eur / first.eur - 1 : null;
        setBench({ id: choice.id, ret, from: first ? first.at.slice(0, 10) : null, to: last ? last.at.slice(0, 10) : null, note: choice.note });
      })
      .catch(() => { if (mine === benchSeq.current) setBench({ id: choice.id, ret: null, from: null, to: null, note: 'La fuente no ha mandado el histórico.' }); });
  }, [benchmark, analysis?.twr.from, analysis?.twr.to]);

  const totals = data?.totals;
  const weightsShown = data ? data.exposure[exposure] : null;
  const xirr = xirrText(totals?.xirr ?? null);

  return (
    <Modal title="Inversiones" onClose={onClose} wide>
      {error && <Notice tone="error">{error}</Notice>}
      {!data && !error && <p role="status" className="px-1 py-8 text-center text-[14px] text-slate-400">Calculando las inversiones…</p>}
      {data && totals && (
        <div className="space-y-6">
          <div className="space-y-1 px-1">
            <p className="text-[13px] font-medium text-slate-500 dark:text-slate-400">Valor de las posiciones</p>
            <p className="text-[34px] font-semibold leading-none tracking-tight tabular-nums">{money(totals.valueEur, hidden)}</p>
            <p className="text-[13px] font-medium text-slate-500 dark:text-slate-400">
              {data.positions.filter((row) => row.quantity > 0).length} posiciones abiertas{totals.valueComplete ? '' : ' · alguna sin valor actual'}
            </p>
          </div>
          {data.positions.length === 0 && <Notice tone="info">Todavía no hay posiciones en cuentas de inversión. Al apuntar compras aparecerán aquí su resultado y su rentabilidad.</Notice>}

          <Section title="Resultado" aside="económico, no fiscal">
            <div className="divide-y divide-slate-100 dark:divide-white/[0.08]">
              <Line label="Resultado total" detail="Realizado + no realizado + cobros − comisiones aparte" value={signedMoney(totals.totalEur, hidden)} valueClass={tone(totals.totalEur)} />
              <Line label="No realizado" detail={totals.unrealizedPct != null ? `${pct(totals.unrealizedPct, true)} sobre el coste de lo que tienes` : 'Hay posiciones sin coste conocido'} value={signedMoney(totals.unrealizedEur, hidden)} valueClass={tone(totals.unrealizedEur)} />
              <Line label="Realizado" detail="Ventas menos su coste medio" value={signedMoney(totals.realizedEur, hidden)} valueClass={tone(totals.realizedEur)} />
              <Line label="Dividendos" detail={totals.withholdingEur > 0 ? `Cobrado neto · retención ${money(totals.withholdingEur, hidden)}` : 'Cobrado'} value={money(totals.dividendsEur, hidden)} />
              {totals.interestEur > 0 && <Line label="Intereses" value={money(totals.interestEur, hidden)} />}
              {totals.rewardsEur > 0 && <Line label="Otras recompensas" value={money(totals.rewardsEur, hidden)} />}
              <Line label="Comisiones aparte" detail={totals.feesInsideEur > 0 ? `Además, ${money(totals.feesInsideEur, hidden)} ya incluidas en compras y ventas` : undefined} value={totals.standaloneFeesEur > 0 ? `−${money(totals.standaloneFeesEur, hidden)}` : money(0, hidden)} />
            </div>
            <p className="px-1 text-[12px] text-slate-400">{data.basis.cost}. {data.basis.result}.</p>
          </Section>

          <Section title="Rentabilidad">
            <div className="divide-y divide-slate-100 dark:divide-white/[0.08]">
              <Line label="Ponderada por el dinero" detail={xirr.detail.replace('ponderada por el dinero (XIRR), ', 'XIRR · ')} value={xirr.value} valueClass={tone(totals.xirr.status === 'ok' ? totals.xirr.periodReturn : null)} />
              <Line label="Capital aportado neto" detail={`Entradas ${money(data.contributions.in, hidden)} · salidas ${money(data.contributions.out, hidden)}${data.contributions.complete ? '' : ' · incompleto'}`} value={money(data.contributions.net, hidden)} />
              <Line label="Coste de lo que tienes" detail={totals.openCostComplete ? 'Capital invertido en posiciones abiertas' : 'Solo posiciones con coste conocido'} value={money(totals.openCostEur, hidden)} />
              <Line label="Ventas" detail={totals.closedCostEur != null ? `Coste de lo vendido ${money(totals.closedCostEur, hidden)}` : 'Alguna venta sin coste conocido'} value={money(totals.salesEur, hidden)} />
            </div>
            {totals.excludedFromXirr.length > 0 && (
              <p className="px-1 text-[12px] text-slate-400">
                La ponderada cubre {pct(totals.xirrCoverage)} del valor. Fuera: {totals.excludedFromXirr.slice(0, 4).join(', ')}{totals.excludedFromXirr.length > 4 ? '…' : ''} (sus movimientos no explican toda la cantidad o falta un dato).
              </p>
            )}
            <p className="px-1 text-[12px] text-slate-400">La variación del día no es tu rentabilidad: esta cuenta cuándo pusiste y sacaste dinero. Las transferencias entre tus cuentas no son aportaciones.</p>
          </Section>

          <Section title="Composición" aside={weightsShown ? `sobre ${money(weightsShown.total, hidden)} con valor` : undefined}>
            <VerbChips id="invest-exposure" label="Ver por" value={exposure} options={EXPOSURES.map((item) => ({ id: item.id, label: item.label }))} onChange={setExposure} />
            <ul className="space-y-2.5 pt-1">
              {weightsShown?.rows.slice(0, 12).map((row) => (
                <li key={row.key} className="space-y-1 px-1">
                  <div className="flex items-baseline justify-between gap-3 text-[14px]">
                    <span className="truncate font-medium">{row.label}</span>
                    <span className="shrink-0 tabular-nums text-slate-500 dark:text-slate-400">{money(row.eur, hidden)} · {pct(row.share)}</span>
                  </div>
                  <ShareBar share={row.share} />
                </li>
              ))}
            </ul>
            {weightsShown && weightsShown.unknown > 0 && <p className="px-1 text-[12px] text-slate-400">{weightsShown.unknown} posiciones sin valor quedan fuera del reparto.</p>}
            <p className="px-1 text-[12px] text-slate-400">
              Mayor posición {pct(data.exposure.concentration.top1)} · cinco mayores {pct(data.exposure.concentration.top5)}. {data.exposure.unknown.join(', ')}: desconocidos (Balance no tiene esos datos y no los deduce del nombre).
            </p>
          </Section>

          <Section title="Posiciones">
            <ul className="divide-y divide-slate-100 dark:divide-white/[0.08]">
              {data.positions.map((row) => {
                const expanded = open === row.id;
                const rowXirr = xirrText(row.xirr);
                return (
                  <li key={row.id}>
                    <Line
                      label={row.name}
                      muted={row.quantity <= 0}
                      detail={row.quantity <= 0 ? 'Cerrada' : row.unrealizedPct != null ? `${pct(row.unrealizedPct, true)} no realizado` : 'Coste desconocido'}
                      value={money(row.valueEur, hidden)}
                      onClick={() => setOpen(expanded ? null : row.id)}
                    />
                    {expanded && (
                      <div className="mb-2 space-y-1 rounded-2xl bg-slate-50/80 px-3 py-2 text-[13px] dark:bg-white/[0.04]">
                        <p>Compras {money(row.buysEur, hidden)} · ventas {money(row.sellsEur, hidden)} · coste de lo que queda {money(row.costEur, hidden)}</p>
                        <p>Realizado <span className={tone(row.realizedEur)}>{signedMoney(row.realizedEur, hidden)}</span> · no realizado <span className={tone(row.unrealizedEur)}>{signedMoney(row.unrealizedEur, hidden)}</span> · cobros {money(row.dividendsEur + row.interestEur + row.rewardsEur, hidden)}</p>
                        <p>Total <span className={cn('font-semibold', tone(row.totalEur))}>{signedMoney(row.totalEur, hidden)}</span>{row.totalPct != null ? ` (${pct(row.totalPct, true)} sobre lo comprado)` : ''} · {rowXirr.value} {rowXirr.detail ? `(${rowXirr.detail})` : ''}</p>
                        {row.missing.length > 0 && <p className="text-amber-700 dark:text-amber-300">{row.missing.slice(0, 3).join(' · ')}</p>}
                      </div>
                    )}
                  </li>
                );
              })}
              {data.balanceAccounts.map((row) => (
                <li key={row.id}><Line label={row.name} detail="Cuenta de saldo: su valor es el saldo, sin desglose por activo" value={money(row.eur, hidden)} /></li>
              ))}
            </ul>
          </Section>

          <Section title="Análisis avanzado" aside="bajo demanda">
            {!analysis && (
              <button type="button" disabled={analysisState === 'loading'} onClick={() => { void runAnalysis(); }} className="h-11 w-full rounded-full text-[15px] font-semibold ring-1 ring-inset ring-slate-200 disabled:opacity-50 dark:ring-white/15">
                {analysisState === 'loading' ? 'Calculando…' : 'Calcular rentabilidad por tiempo (TWR) y riesgo'}
              </button>
            )}
            {analysisState === 'error' && <Notice tone="error">No se ha podido calcular. Vuelve a intentarlo.</Notice>}
            {analysis && (
              <div className="space-y-3">
                <div className="divide-y divide-slate-100 dark:divide-white/[0.08]">
                  <Line
                    label="Ponderada por el tiempo (TWR)"
                    detail={analysis.twr.status === 'insufficient'
                      ? 'Cobertura insuficiente: faltan fotos diarias alrededor de las entradas y salidas de dinero'
                      : `${analysis.twr.from ? formatDay(analysis.twr.from) : ''} → ${analysis.twr.to ? formatDay(analysis.twr.to) : ''}${analysis.twr.status === 'estimate' ? ' · estimación (algún tramo aproximado o sin medir)' : ' · exacta con datos diarios'}`}
                    value={analysis.twr.cumulative == null ? '—' : analysis.twr.annual != null ? `${pct(analysis.twr.annual, true)} al año` : pct(analysis.twr.cumulative, true)}
                    valueClass={tone(analysis.twr.cumulative)}
                  />
                  <Line label="Volatilidad histórica" detail="Anualizada con días seguidos; describe el pasado, no predice" value={analysis.volatility == null ? 'Sin datos suficientes' : pct(analysis.volatility)} />
                  <Line label="Caída máxima" detail="Del máximo al mínimo posterior en el periodo medido" value={analysis.maxDrawdown == null ? '—' : `−${pct(analysis.maxDrawdown)}`} />
                </div>
                <MiniLine points={analysis.twr.index.map((point) => ({ value: point.value, complete: analysis.twr.status === 'exact' }))} />
                <p className="px-1 text-[12px] text-slate-400">{analysis.scope}. {analysis.convention}. Tramos: {analysis.counts.exact} exactos, {analysis.counts.estimate} aproximados, {analysis.counts.gaps} sin medir.</p>
                {analysis.twr.from && (
                  <div className="space-y-2">
                    <p className="px-1 text-[13px] font-semibold text-slate-500 dark:text-slate-400">Comparar con el mismo periodo</p>
                    <VerbChips id="invest-bench" label="Referencia" value={benchmark ?? ('' as BenchmarkId)} options={BENCHMARKS.map((item) => ({ id: item.id, label: item.label }))} onChange={(next) => setBenchmark(next)} />
                    {bench && bench.id === benchmark && (
                      <div className="divide-y divide-slate-100 dark:divide-white/[0.08]">
                        <Line label="Tus inversiones (TWR)" value={pct(analysis.twr.cumulative, true)} valueClass={tone(analysis.twr.cumulative)} />
                        <Line label={BENCHMARKS.find((item) => item.id === bench.id)?.label || ''} detail={bench.ret == null ? 'Sin histórico suficiente en el mismo periodo' : `${bench.from ? formatDay(bench.from) : ''} → ${bench.to ? formatDay(bench.to) : ''} · rendimiento de precio`} value={pct(bench.ret, true)} valueClass={tone(bench.ret)} />
                        <p className="py-2 text-[12px] text-slate-400">{bench.note} No es una recomendación.</p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </Section>
          {!totals.valueComplete && <CoverageNote coverage={{ complete: false, missing: data.positions.filter((row) => row.quantity > 0 && row.valueEur == null).map((row) => `${row.name}: sin valor actual`) }} label="Posiciones sin valor" />}
        </div>
      )}
    </Modal>
  );
}
