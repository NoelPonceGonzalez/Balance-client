/**
 * MACROFASE 04 (F) — Cartera: análisis determinista de tus inversiones (composición, concentración, divisas, riesgo
 * histórico), escenarios hipotéticos, observaciones informativas con su evidencia, tu perfil declarado y, con permiso,
 * educación por tipo de activo. Nunca recomendaciones de comprar, vender o mantener.
 */
import { useCallback, useEffect, useState } from 'react';
import { Notice } from '@/components/finance/FormKit';
import { Line, Section, ShareBar, money, pct } from '@/components/finance/Figures';
import { api, ApiError } from '@/lib/api';
import { maskNumbers } from '@/lib/ai-stream';
import { formatDay } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { AiSettings } from '@/components/intelligence/AssistantPanel';

interface Analytics {
  asOf: string; value: number; valueComplete: boolean; positions: number; hhi: number | null; effectiveN: number | null;
  top1: { name: string; share: number } | null; top5Share: number | null;
  byClass: { key: string; label: string; eur: number; share: number | null }[];
  byCurrency: { key: string; eur: number; share: number | null }[];
  nonEurShare: number | null; cryptoShare: number | null; unrealized: number | null; unrealizedPct: number | null; realized: number | null;
  dividends: number; costUnknown: number;
  risk: { volatility: number | null; maxDrawdown: number | null; twrAnnual: number | null; twrStatus: string; days: number } | null;
  shareOfNetWorth: number | null; unknowns: string[];
}
interface Scenario { key: string; label: string; impact: number; impactOfPortfolio: number | null; impactOfNetWorth: number | null }
interface Observation { id: string; kind: string; title: string; facts: string[]; factors: string[]; risks: string[]; missing: string[]; confidence: 'alta' | 'media' | 'baja'; evidence: { area: string; asOf: string; quality: string }[] }
interface Evolution { kind: string; label: string; since: string; then: number | null; now: number | null; unit: '%' | 'count' | 'EUR'; note: string }
interface Analysis { asOf: string; analytics: Analytics; scenarios: Scenario[]; observations: Observation[]; evolution: Evolution[]; regulatory: { recommendations: boolean; note: string } }
interface Declared { horizonYears: number | null; risk: 'low' | 'medium' | 'high' | null; experience: 'none' | 'basic' | 'advanced' | null }
interface Card { key: string; title: string; what: string; risks: string[]; liquidity: string; costs: string; yourShare: number | null }

const RISK_TEXT = { low: 'Baja', medium: 'Media', high: 'Alta' } as const;
const EXPERIENCE_TEXT = { none: 'Ninguna', basic: 'Básica', advanced: 'Avanzada' } as const;

export function InvestPanel({ hidden, settings }: { hidden: boolean; settings: AiSettings }) {
  const [data, setData] = useState<Analysis | null>(null);
  const [declared, setDeclared] = useState<Declared | null>(null);
  const [cards, setCards] = useState<{ cards: Card[]; note: string } | null>(null);
  const [explained, setExplained] = useState<Record<string, { text: string; source: 'ai' | 'rules'; reason: string | null }>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const show = (text: string) => (hidden ? maskNumbers(text) : text);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [analysis, profile] = await Promise.all([api<Analysis>('/api/ai/invest/analysis'), api<{ declared: Declared }>('/api/ai/invest/profile')]);
      setData(analysis);
      setDeclared(profile.declared);
    } catch (problem) {
      setError(problem instanceof ApiError ? problem.message : 'No se ha podido cargar.');
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (!settings.discovery.granted) { setCards(null); return; }
    void api<{ cards: Card[]; note: string }>('/api/ai/invest/discovery').then(setCards).catch(() => setCards(null));
  }, [settings.discovery.granted]);

  const explain = async (id: string) => {
    setBusy(id);
    try {
      const out = await api<{ text: string; source: 'ai' | 'rules'; reason: string | null }>('/api/ai/invest/explain', { method: 'POST', body: JSON.stringify({ id }) });
      setExplained((prev) => ({ ...prev, [id]: out }));
    } catch (problem) {
      setError(problem instanceof ApiError ? problem.message : 'No se ha podido explicar.');
    } finally {
      setBusy(null);
    }
  };

  const saveProfile = async (patch: Partial<Declared>) => {
    try {
      const out = await api<{ declared: Declared }>('/api/ai/invest/profile', { method: 'PUT', body: JSON.stringify(patch) });
      setDeclared(out.declared);
      void load();
    } catch (problem) {
      setError(problem instanceof ApiError ? problem.message : 'No se ha podido guardar.');
    }
  };

  if (error && !data) return <Notice tone="error" action={<button type="button" className="font-semibold underline" onClick={() => { void load(); }}>Reintentar</button>}>{error}</Notice>;
  if (!data) return <p className="px-1 py-6 text-center text-[14px] text-slate-500 dark:text-slate-400">Cargando…</p>;
  const a = data.analytics;
  const empty = a.positions === 0;

  return (
    <div className="space-y-5">
      <Notice>{data.regulatory.note}</Notice>
      {error && <Notice tone="error">{error}</Notice>}
      {empty ? (
        <p className="px-1 text-[14px] text-slate-500 dark:text-slate-400">No tienes posiciones abiertas. Cuando registres inversiones verás aquí su composición y escenarios.</p>
      ) : (
        <>
          <Section title="Tu cartera" aside={`Datos a ${formatDay(data.asOf)}`}>
            <div className="rounded-[22px] bg-slate-50 px-4 dark:bg-white/[0.05]">
              <Line label="Valor de las posiciones" value={money(a.value, hidden)} detail={a.valueComplete ? undefined : 'Alguna posición sin precio'} />
              <Line label="Posiciones" value={String(a.positions)} detail={a.effectiveN != null ? `Equivale a ${a.effectiveN.toLocaleString('es-ES')} posiciones del mismo peso` : undefined} />
              {a.top1 && <Line label="Mayor posición" detail={a.top1.name} value={pct(a.top1.share)} />}
              <Line label="En monedas distintas del euro" value={pct(a.nonEurShare)} />
              <Line label="Criptomonedas" value={pct(a.cryptoShare)} />
              <Line label="Peso en tu patrimonio neto" value={pct(a.shareOfNetWorth)} />
              <Line label="Volatilidad histórica (anual)" value={pct(a.risk?.volatility ?? null)} detail={a.risk?.volatility == null ? 'Faltan fotos diarias suficientes' : `${a.risk.days} días de datos`} />
              <Line label="Mayor caída histórica" value={a.risk?.maxDrawdown == null ? '—' : `−${pct(a.risk.maxDrawdown)}`} />
            </div>
            <div className="mt-2 space-y-2 px-1">
              {a.byClass.map((row) => (
                <div key={row.key}>
                  <div className="flex justify-between text-[13px]"><span>{row.label}</span><span className="font-semibold tabular-nums">{pct(row.share)}</span></div>
                  <ShareBar share={row.share} className="mt-1" />
                </div>
              ))}
            </div>
            {a.unknowns.length > 0 && <p className="mt-2 px-1 text-[12px] text-slate-500 dark:text-slate-400">No disponible: {a.unknowns.join('; ')}.</p>}
          </Section>

          <Section title="Escenarios hipotéticos">
            <div className="rounded-[22px] bg-slate-50 px-4 dark:bg-white/[0.05]">
              {data.scenarios.map((row) => (
                <Line key={row.key} label={row.label} detail={row.impactOfNetWorth != null ? `${pct(row.impactOfNetWorth)} de tu patrimonio neto` : undefined} value={money(row.impact, hidden)} valueClass={row.impact < 0 ? 'text-[#ea3943]' : undefined} />
              ))}
            </div>
            <p className="mt-1.5 px-1 text-[12px] text-slate-500 dark:text-slate-400">Hipótesis fijas para ver el tamaño del golpe. No son previsiones ni probabilidades.</p>
          </Section>

          {data.observations.length > 0 && (
            <Section title="Observaciones">
              <ul className="space-y-3">
                {data.observations.map((row) => (
                  <li key={row.id} className="rounded-[22px] bg-slate-50 px-4 py-3 dark:bg-white/[0.05]">
                    <div className="flex items-baseline justify-between gap-3">
                      <h4 className="text-[15px] font-semibold">{row.title}</h4>
                      <span className="shrink-0 text-[12px] text-slate-500 dark:text-slate-400">Confianza {row.confidence}</span>
                    </div>
                    <ul className="mt-1 space-y-1 text-[14px] leading-snug">{row.facts.map((text) => <li key={text}>{show(text)}</li>)}</ul>
                    <p className="mt-1.5 text-[12px] text-slate-600 dark:text-slate-300"><strong>Riesgo general:</strong> {row.risks.join(' ')}</p>
                    {row.missing.length > 0 && <p className="mt-1 text-[12px] text-amber-800 dark:text-amber-200">Falta: {row.missing.join(' ')}</p>}
                    <p className="mt-1 text-[11px] text-slate-400">Evidencia: {row.evidence.map((item) => `${item.area} (${item.quality})`).join(', ')}</p>
                    {explained[row.id] ? (
                      <div className="mt-2 rounded-[16px] bg-white px-3 py-2 text-[13px] leading-snug ring-1 ring-inset ring-slate-200 dark:bg-white/[0.04] dark:ring-white/10">
                        <p>{show(explained[row.id].text)}</p>
                        <p className="mt-1 text-[11px] text-slate-400">{explained[row.id].source === 'ai' ? 'Redactado con IA a partir de tus cifras' : explained[row.id].reason || 'Explicación por reglas'}</p>
                      </div>
                    ) : (
                      <button type="button" disabled={busy === row.id} onClick={() => { void explain(row.id); }} className="mt-2 text-[13px] font-semibold text-slate-900 underline disabled:opacity-50 dark:text-white">
                        Explicar
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </Section>
          )}

          {data.evolution.length > 0 && (
            <Section title="Desde la primera observación">
              <div className="rounded-[22px] bg-slate-50 px-4 dark:bg-white/[0.05]">
                {data.evolution.map((row) => (
                  <Line key={row.kind} label={row.label} detail={`Desde ${formatDay(row.since)}`} value={row.unit === '%' ? `${pct(row.then)} → ${pct(row.now)}` : row.unit === 'EUR' ? `${money(row.then, hidden)} → ${money(row.now, hidden)}` : `${row.then ?? '—'} → ${row.now ?? '—'}`} />
                ))}
              </div>
              <p className="mt-1.5 px-1 text-[12px] text-slate-500 dark:text-slate-400">Solo la evolución de la cifra; no indica que la observación la causara.</p>
            </Section>
          )}
        </>
      )}

      {declared && (
        <Section title="Tu perfil (declarado)">
          <div className="space-y-3 rounded-[22px] bg-slate-50 px-4 py-3 dark:bg-white/[0.05]">
            <Choice label="Tolerancia al riesgo" value={declared.risk} options={RISK_TEXT} onChange={(risk) => { void saveProfile({ risk }); }} />
            <Choice label="Experiencia" value={declared.experience} options={EXPERIENCE_TEXT} onChange={(experience) => { void saveProfile({ experience }); }} />
            <div className="flex items-center justify-between gap-3">
              <label htmlFor="inv-horizon" className="text-[14px] font-medium">Horizonte (años)</label>
              <select id="inv-horizon" value={declared.horizonYears ?? ''} onChange={(event) => { void saveProfile({ horizonYears: event.target.value === '' ? null : Number(event.target.value) }); }} className="rounded-full bg-white px-3 py-1.5 text-[14px] font-semibold ring-1 ring-inset ring-slate-200 dark:bg-white/[0.08] dark:ring-white/15">
                <option value="">Sin indicar</option>
                {[1, 3, 5, 10, 15, 20, 30].map((years) => <option key={years} value={years}>{years}</option>)}
              </select>
            </div>
            <p className="text-[12px] text-slate-500 dark:text-slate-400">Solo lo que escribes aquí. Balance no deduce tu perfil de tu comportamiento.</p>
          </div>
        </Section>
      )}

      {cards && (
        <Section title="Tipos de activo">
          <p className="mb-2 px-1 text-[12px] text-slate-500 dark:text-slate-400">{cards.note}</p>
          <ul className="space-y-2">
            {cards.cards.map((card) => (
              <li key={card.key} className="rounded-[18px] bg-slate-50 px-3.5 py-2.5 dark:bg-white/[0.05]">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="text-[14px] font-semibold">{card.title}</p>
                  {card.yourShare != null && <span className="text-[12px] text-slate-500 dark:text-slate-400">Tú: {pct(card.yourShare)}</span>}
                </div>
                <p className="text-[13px] text-slate-600 dark:text-slate-300">{card.what}</p>
                <p className="mt-0.5 text-[12px] text-slate-500 dark:text-slate-400">Riesgos: {card.risks.join(' ')} Liquidez: {card.liquidity} Costes: {card.costs}</p>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}

function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T | null; options: Record<T, string>; onChange: (next: T | null) => void }) {
  return (
    <div>
      <p className="mb-1.5 text-[14px] font-medium">{label}</p>
      <div className="flex flex-wrap gap-2">
        {(Object.keys(options) as T[]).map((key) => (
          <button key={key} type="button" aria-pressed={value === key} onClick={() => onChange(value === key ? null : key)} className={cn('rounded-full px-3 py-1.5 text-[13px] font-semibold ring-1 ring-inset', value === key ? 'bg-slate-950 text-white ring-slate-950 dark:bg-white dark:text-slate-950' : 'ring-slate-200 text-slate-600 dark:ring-white/15 dark:text-slate-300')}>
            {options[key]}
          </button>
        ))}
      </div>
    </div>
  );
}
