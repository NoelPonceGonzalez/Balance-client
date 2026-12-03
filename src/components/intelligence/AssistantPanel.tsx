/**
 * MACROFASE 04 (C) — Asistente de Balance. Lee tus datos y simula; no hace operaciones.
 * Estados honestos: apagado, sin configurar, demostración (marcada), sin consentimiento, cuota agotada y errores.
 * No hay animaciones de «pensando»: solo se enseña lo que llega del servidor (consultas hechas y texto).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUp, Plus, Square, Trash2 } from 'lucide-react';
import { Notice, RowSwitch } from '@/components/finance/FormKit';
import { Section } from '@/components/finance/Figures';
import { api, ApiError } from '@/lib/api';
import { askStream, maskNumbers, QUALITY_TEXT, type AiMessage, type AskEvent } from '@/lib/ai-stream';
import { formatDay } from '@/lib/format';
import { cn } from '@/lib/utils';

export interface AiStatus {
  enabled: boolean;
  mode: 'off' | 'demo' | 'live' | 'not-configured';
  feature: Record<string, { available: boolean; reason: string | null }>;
  plan: string;
  consent: boolean;
  consentVersion: string;
  /** MACROFASE 05 (J): sin dólares; el cupo en porcentaje va en `quota`. */
  remaining: { runs: number };
  quota?: { dayUsedPct: number; monthUsedPct: number; runsLeft: number; runsPerDay: number };
}

export interface AiSettings {
  consent: { granted: boolean; at: string | null; version: string; providers?: string[]; needsRenewal?: boolean };
  includeShared: boolean;
  retentionDays: number;
  smart: { enabled: boolean; categories: string[]; maxPerDay: number; quietFrom: string; quietTo: string; digest: boolean; cooldownHours: number; enrich: boolean };
  discovery: { granted: boolean; at: string | null };
  /** MACROFASE 05: automatización y resúmenes periódicos (ambos apagados por defecto). */
  automation?: { enabled: boolean; kinds: string[]; frequency: 'daily' | 'weekly'; excludeCategories: string[]; excludeMerchants: string[] };
  summaries?: { frequency: 'off' | 'weekly' | 'monthly' | 'annual'; enrich: boolean; notify: boolean };
}

const SUGGESTED = [
  '¿Cuánto patrimonio tengo realmente?',
  '¿Cuánto he gastado este mes y en qué?',
  '¿Voy bien con mis objetivos?',
  '¿Qué pasaría si el mercado cae un 20 %?',
  '¿Cómo está concentrada mi cartera?',
  '¿Qué pagos tengo en los próximos 30 días?',
];

const TOOL_TEXT: Record<string, string> = {
  overview: 'Estado de tus datos', net_worth: 'Patrimonio', liquidity: 'Liquidez', spending: 'Gasto', income: 'Ingresos', savings: 'Ahorro',
  budgets: 'Presupuestos', goals: 'Objetivos', portfolio: 'Cartera', positions: 'Posiciones', debts: 'Deudas', upcoming: 'Previsto',
  shared: 'Compartido', tax_status: 'Fiscalidad', simulate: 'Simulación',
};

const REASON_TEXT: Record<string, string> = {
  disabled: 'La inteligencia está desactivada en este servidor. Balance funciona igual sin ella.',
  not_configured: 'No hay ningún proveedor de inteligencia configurado en este servidor. Balance funciona igual sin él.',
  feature_disabled: 'El asistente está desactivado ahora mismo.',
  not_entitled: 'Tu plan no incluye el asistente.',
};

interface Pending {
  question: string;
  tools: { name: string; title: string | null; ok: boolean }[];
  text: string;
}

export function AssistantPanel({ hidden, status, settings, onSettings }: { hidden: boolean; status: AiStatus; settings: AiSettings; onSettings: (next: AiSettings) => void }) {
  const [messages, setMessages] = useState<AiMessage[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [pending, setPending] = useState<Pending | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [history, setHistory] = useState<{ id: string; title: string; updatedAt: string }[] | null>(null);
  const [consentBusy, setConsentBusy] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const show = (text: string) => (hidden ? maskNumbers(text) : text);
  const reason = status.feature.assistant?.reason ?? null;
  const needsConsent = status.mode === 'live' && !status.consent;

  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [messages, pending?.text, pending?.tools.length]);

  const loadHistory = useCallback(async () => {
    try {
      const data = await api<{ conversations: { id: string; title: string; updatedAt: string }[] }>('/api/ai/conversations');
      setHistory(data.conversations);
    } catch {
      setHistory([]);
    }
  }, []);

  useEffect(() => { if (!reason) void loadHistory(); }, [reason, loadHistory]);

  const send = async (text: string) => {
    const question = text.trim();
    if (!question || pending) return;
    setError(null);
    setNotice(null);
    setDraft('');
    const abort = new AbortController();
    controller.current = abort;
    setPending({ question, tools: [], text: '' });
    setMessages((rows) => [...rows, { role: 'user', text: question, kind: 'question' }]);
    let finished = false;
    try {
      await askStream({ question, conversationId }, {
        signal: abort.signal,
        onEvent: (event: AskEvent) => {
          if (event.type === 'tool') setPending((row) => (row ? { ...row, tools: [...row.tools, { name: event.name, title: event.title, ok: event.ok }] } : row));
          else if (event.type === 'delta') setPending((row) => (row ? { ...row, text: row.text + event.text } : row));
          else if (event.type === 'done') {
            finished = true;
            setMessages((rows) => [...rows, event.message]);
            if (event.conversationId) setConversationId(event.conversationId);
            if (event.limited) setNotice('La respuesta usó el máximo de consultas permitidas; puede estar incompleta.');
            if (!event.saved) setNotice((prev) => prev ?? 'Esta conversación no se guarda (lo has elegido en los ajustes).');
          } else if (event.type === 'error') {
            finished = true;
            setError(event.message);
          }
        },
      });
      if (!finished) setError('La respuesta se ha cortado antes de terminar.');
    } catch (problem) {
      setError(problem instanceof ApiError ? (problem.code === 'cancelled' ? 'Consulta cancelada.' : problem.message) : 'No se ha podido completar.');
    } finally {
      controller.current = null;
      setPending(null);
      void loadHistory();
    }
  };

  const open = async (id: string) => {
    if (pending) return;
    try {
      const data = await api<{ id: string; messages: AiMessage[] }>(`/api/ai/conversations/${id}`);
      setConversationId(data.id);
      setMessages(data.messages);
      setError(null);
      setNotice(null);
    } catch (problem) {
      setError(problem instanceof ApiError ? problem.message : 'No se ha podido abrir.');
    }
  };

  const remove = async (id: string | null) => {
    try {
      await api(id ? `/api/ai/conversations/${id}` : '/api/ai/conversations', { method: 'DELETE' });
      if (!id || id === conversationId) { setConversationId(null); setMessages([]); }
      await loadHistory();
    } catch (problem) {
      setError(problem instanceof ApiError ? problem.message : 'No se ha podido borrar.');
    }
  };

  const grant = async () => {
    setConsentBusy(true);
    try {
      onSettings(await api<AiSettings>('/api/ai/settings', { method: 'PATCH', body: JSON.stringify({ consent: true, includeShared: settings.includeShared }) }));
    } catch (problem) {
      setError(problem instanceof ApiError ? problem.message : 'No se ha podido guardar.');
    } finally {
      setConsentBusy(false);
    }
  };

  if (reason) {
    return <Notice>{REASON_TEXT[reason] || 'El asistente no está disponible ahora.'} Tienes el resumen sin inteligencia en «Resumen».</Notice>;
  }

  if (needsConsent) {
    return (
      <div className="space-y-3">
        <Section title="Antes de empezar">
          <div className="space-y-2 rounded-[22px] bg-slate-50 px-4 py-3 text-[14px] leading-snug text-slate-700 dark:bg-white/[0.05] dark:text-slate-300">
            <p>Para responder, Balance envía a un proveedor de inteligencia artificial un <strong>resumen de las cifras</strong> que necesita cada pregunta (por ejemplo, tu gasto del mes por categoría).</p>
            <p>Nunca se envían contraseñas, números de cuenta o tarjeta, documentos ni tus movimientos uno a uno. Solo se usan proveedores que no entrenan con tus datos.</p>
            <p>El asistente solo lee y simula: no hace operaciones ni da recomendaciones personalizadas de compra o venta. Puedes retirar el permiso cuando quieras en «Ajustes».</p>
          </div>
        </Section>
        <div className="overflow-hidden rounded-[22px] bg-slate-50 dark:bg-white/[0.05]">
          <RowSwitch id="ai-shared" label="Incluir mi parte de los gastos compartidos" checked={settings.includeShared} onChange={(next) => onSettings({ ...settings, includeShared: next })} note="Solo tu saldo; nunca datos de las otras personas." />
        </div>
        {error && <Notice tone="error">{error}</Notice>}
        <button type="button" disabled={consentBusy} onClick={() => { void grant(); }} className="h-12 w-full rounded-full bg-slate-950 text-[15px] font-semibold text-white disabled:opacity-60 dark:bg-white dark:text-slate-950">
          Activar el asistente con mis datos
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {status.mode === 'demo' && (
        <Notice>Modo demostración: las respuestas se componen en Balance con tus datos, sin un modelo de IA real. Sirve para probar el flujo; no interpreta preguntas complejas.</Notice>
      )}

      {messages.length === 0 && !pending && (
        <Section title="Pregunta sobre tus finanzas">
          <div className="flex flex-wrap gap-2">
            {SUGGESTED.map((text) => (
              <button key={text} type="button" onClick={() => { void send(text); }} className="rounded-full px-3 py-1.5 text-left text-[13px] font-semibold ring-1 ring-inset ring-slate-200 active:bg-slate-50 dark:ring-white/15 dark:active:bg-white/[0.05]">
                {text}
              </button>
            ))}
          </div>
        </Section>
      )}

      <div className="space-y-3" aria-live="polite">
        {messages.map((message, index) => <Bubble key={index} message={message} show={show} onSuggest={(text) => { void send(text); }} />)}
        {pending && (
          <div className="space-y-1.5">
            {pending.tools.length > 0 && (
              <p className="px-1 text-[12px] font-medium text-slate-500 dark:text-slate-400">
                Consultado: {pending.tools.map((tool) => `${TOOL_TEXT[tool.name] || tool.name}${tool.ok ? '' : ' (no disponible)'}`).join(' · ')}
              </p>
            )}
            {pending.text ? (
              <div className="max-w-[92%] whitespace-pre-wrap rounded-[20px] rounded-bl-md bg-slate-100/80 px-3.5 py-2.5 text-[15px] leading-snug dark:bg-white/[0.07]">{show(pending.text)}</div>
            ) : (
              <p className="px-1 text-[13px] font-medium text-slate-500 dark:text-slate-400">Esperando respuesta…</p>
            )}
          </div>
        )}
        <div ref={endRef} />
      </div>

      {notice && <Notice>{notice}</Notice>}
      {error && <Notice tone="error">{error}</Notice>}

      <form
        onSubmit={(event) => { event.preventDefault(); void send(draft); }}
        className="flex items-end gap-2 rounded-[24px] bg-slate-100/80 p-1.5 dark:bg-white/[0.07]"
      >
        <label htmlFor="ai-question" className="sr-only">Tu pregunta</label>
        <textarea
          id="ai-question"
          value={draft}
          maxLength={1000}
          rows={1}
          placeholder="Pregunta sobre tus datos"
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void send(draft); } }}
          className="max-h-32 min-h-[40px] flex-1 resize-none bg-transparent px-2.5 py-2 text-[16px] outline-none placeholder:text-slate-400"
        />
        {pending ? (
          <button type="button" aria-label="Detener la respuesta" onClick={() => controller.current?.abort()} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-slate-950 text-white dark:bg-white dark:text-slate-950">
            <Square size={14} fill="currentColor" aria-hidden />
          </button>
        ) : (
          <button type="submit" aria-label="Enviar" disabled={!draft.trim()} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-slate-950 text-white disabled:opacity-30 dark:bg-white dark:text-slate-950">
            <ArrowUp size={18} aria-hidden />
          </button>
        )}
      </form>
      <p className="px-1 text-[12px] leading-snug text-slate-500 dark:text-slate-400">
        Solo lee y simula con tus datos de Balance. No es asesoramiento financiero ni fiscal.
        {settings.retentionDays > 0 ? ` Las conversaciones se guardan ${settings.retentionDays} días.` : ' Las conversaciones no se guardan.'}
      </p>

      {(messages.length > 0 || (history && history.length > 0)) && (
        <Section title="Conversaciones" aside={history && history.length > 0 ? <button type="button" onClick={() => { void remove(null); }} className="font-semibold text-[#c8242f] dark:text-[#ff6b6b]">Borrar todas</button> : undefined}>
          <ul className="divide-y divide-slate-100 dark:divide-white/[0.08]">
            {messages.length > 0 && (
              <li>
                <button type="button" disabled={Boolean(pending)} onClick={() => { setConversationId(null); setMessages([]); setError(null); setNotice(null); }} className="flex w-full items-center gap-2 py-2.5 text-left text-[15px] font-semibold">
                  <Plus size={16} aria-hidden /> Nueva conversación
                </button>
              </li>
            )}
            {(history || []).map((row) => (
              <li key={row.id} className="flex items-center gap-2">
                <button type="button" onClick={() => { void open(row.id); }} className={cn('min-w-0 flex-1 py-2.5 text-left', row.id === conversationId && 'font-semibold')}>
                  <span className="block truncate text-[15px]">{row.title || 'Conversación'}</span>
                  <span className="block text-[12px] text-slate-500 dark:text-slate-400">{formatDay(row.updatedAt)}</span>
                </button>
                <button type="button" aria-label={`Borrar «${row.title}»`} onClick={() => { void remove(row.id); }} className="grid h-9 w-9 place-items-center rounded-full text-slate-400 active:bg-slate-100 dark:active:bg-white/[0.06]">
                  <Trash2 size={16} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}

function Bubble({ message, show, onSuggest }: { message: AiMessage; show: (text: string) => string; onSuggest: (text: string) => void }) {
  if (message.role === 'user') {
    return <div className="ml-auto max-w-[85%] whitespace-pre-wrap rounded-[20px] rounded-br-md bg-slate-950 px-3.5 py-2.5 text-[15px] leading-snug text-white dark:bg-white dark:text-slate-950">{message.text}</div>;
  }
  const sources = message.sources || [];
  return (
    <div className="space-y-1.5">
      <div className="max-w-[92%] whitespace-pre-wrap rounded-[20px] rounded-bl-md bg-slate-100/80 px-3.5 py-2.5 text-[15px] leading-snug dark:bg-white/[0.07]">{show(message.text)}</div>
      {sources.length > 0 && (
        <p className="px-1 text-[12px] font-medium text-slate-500 dark:text-slate-400">
          {sources.map((row) => `${row.title} · ${formatDay(row.asOf)} · ${row.simulation ? 'simulación' : QUALITY_TEXT[row.quality]}${row.basis === 'forecast' ? ' · previsto' : ''}`).join('  |  ')}
        </p>
      )}
      {sources.some((row) => row.unknowns.length > 0) && (
        <p className="px-1 text-[12px] text-amber-800 dark:text-amber-200">Falta: {[...new Set(sources.flatMap((row) => row.unknowns))].slice(0, 3).join('; ')}</p>
      )}
      {message.ungrounded && message.ungrounded.length > 0 && (
        <Notice tone="warn">Algunas cifras de esta respuesta ({show(message.ungrounded.join(', '))}) no salen de tus datos de Balance. Compruébalas antes de usarlas.</Notice>
      )}
      {message.demo && <p className="px-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Demostración</p>}
      {(message.kind === 'action' || message.kind === 'advice') && (
        <div className="flex flex-wrap gap-2">
          {(message.kind === 'action' ? ['¿Cuánto efectivo tengo disponible?', '¿Qué pasaría si amortizo 5.000 €?'] : ['¿Cómo está concentrada mi cartera?', '¿Qué pasaría si el mercado cae un 20 %?']).map((text) => (
            <button key={text} type="button" onClick={() => onSuggest(text)} className="rounded-full px-3 py-1.5 text-[13px] font-semibold ring-1 ring-inset ring-slate-200 dark:ring-white/15">{text}</button>
          ))}
        </div>
      )}
    </div>
  );
}
