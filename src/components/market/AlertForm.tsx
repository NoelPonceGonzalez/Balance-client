/**
 * Formulario de un aviso de cotización (Bloque F.2): activo con su precio de referencia y lo reciente que es,
 * tipo (precio o variación %), objetivo con su distancia al precio, resumen honesto de cuándo avisa y barra
 * de guardado que solo se cierra cuando el servidor confirma. No cambia el motor: envía lo mismo que antes
 * (`above`, `below` y, solo si el usuario lo toca, `pct`).
 */
import { useCallback, useRef, useState } from 'react';
import { AmountField } from '@/components/finance/AmountField';
import { ActionBar, FormGroup, Notice, OpSummary, type SaveState, type SummaryLine } from '@/components/finance/FormKit';
import { Segmented } from '@/components/Segmented';
import { Mark } from '@/components/market/MarketParts';
import { formatAgo, formatPct } from '@/lib/format';
import { saveErrorText } from '@/lib/save-feedback';
import { cn } from '@/lib/utils';

export interface AlertTarget {
  key: string;
  name: string;
  symbol?: string | null;
  image: string | null;
  kind?: string;
  /** Último precio leído, ya en la unidad que se ve (euros, dólares o puntos). */
  reference: number | null;
  fetchedAt?: string | null;
  /** Cripto (CoinGecko, 24 h) o bolsa (Yahoo Finance): cambia de qué variación se habla. */
  source: 'coingecko' | 'yahoo';
}

/** Lo que escribe el usuario, en la unidad que se ve. Texto canónico con punto («1250.5»); vacío = sin regla. */
export interface AlertDraft {
  above: string;
  below: string;
  pct: string;
}

export interface AlertExisting {
  thresholdPct: number;
  pctByUser: boolean;
}

const STALE_MS = 3 * 60_000;
const TYPES: { id: 'price' | 'pct'; label: string }[] = [{ id: 'price', label: 'Precio' }, { id: 'pct', label: 'Variación %' }];

export function AlertForm({ target, initial, existing, editing = false, unit, format, priceWait, onSave, onDone, onChangeTarget }: {
  target: AlertTarget;
  initial: AlertDraft;
  /** Se abrió con «Editar» desde la lista (no hace falta avisar de que ya existe). */
  editing?: boolean;
  /** Aviso que ya existe para este activo (el servidor guarda uno por activo: se cambia, no se duplica). */
  existing?: AlertExisting | null;
  unit: string;
  /** Pinta una cifra de la unidad que se ve («2.400,00 €», «11.842 pts»). */
  format: (shown: number) => string;
  priceWait?: boolean;
  /** Guarda. `sendPct` = falso deja el porcentaje del aviso tal como estaba (no lo borra ni lo marca como tuyo). */
  onSave: (draft: AlertDraft, sendPct: boolean) => Promise<void>;
  onDone: () => void;
  onChangeTarget?: () => void;
}) {
  const legacyPct = existing && existing.thresholdPct > 0 && !existing.pctByUser ? existing.thresholdPct : 0;
  const [draft, setDraft] = useState<AlertDraft>(initial);
  const [type, setType] = useState<'price' | 'pct'>(() => (!initial.above && !initial.below && initial.pct ? 'pct' : 'price'));
  const [state, setState] = useState<SaveState>('idle');
  const [problem, setProblem] = useState<{ field: 'price' | 'pct' | null; text: string } | null>(null);
  const [error, setError] = useState('');
  const sending = useRef(false);
  const busy = state !== 'idle';
  const pickType = useCallback((next: 'price' | 'pct') => { setType(next); setProblem(null); }, []);

  const ref = target.reference;
  const above = Number(draft.above) > 0 ? Number(draft.above) : null;
  const below = Number(draft.below) > 0 ? Number(draft.below) : null;
  const pct = Number(draft.pct) > 0 ? Number(draft.pct) : null;
  const sendPct = draft.pct !== '' || Boolean(existing?.pctByUser);
  const stale = target.fetchedAt ? Date.now() - new Date(target.fetchedAt).getTime() > STALE_MS : false;
  const distance = (value: number | null) => (value != null && ref != null && ref > 0 ? (value / ref - 1) * 100 : null);
  const set = (field: keyof AlertDraft, value: string) => {
    setDraft((current) => ({ ...current, [field]: value }));
    setProblem(null);
    setError('');
  };

  const period = target.source === 'coingecko'
    ? 'Se mide con la variación de las últimas 24 horas que da CoinGecko.'
    : 'Se mide con la variación que da Yahoo Finance frente a su cierre de referencia, que puede ser de hace varias sesiones.';

  const lines: SummaryLine[] = [];
  if (above != null) lines.push({ label: 'Si llega a', value: `${format(above)} o más`, tone: 'tone-up' });
  if (below != null) lines.push({ label: 'Si baja a', value: `${format(below)} o menos`, tone: 'tone-down' });
  if (pct != null) lines.push({ label: 'Si se mueve', value: `más de ±${formatPct(pct).replace(/^[+−]/, '')}` });
  else if (legacyPct && draft.pct === '') lines.push({ label: 'Variación antigua', value: `±${formatPct(legacyPct).replace(/^[+−]/, '')}`, tag: 'sin cambios' });
  const crossedNow = (above != null && ref != null && ref >= above) || (below != null && ref != null && ref <= below);

  const save = async () => {
    // El estado tarda un render: dos toques seguidos verían `idle` los dos. La referencia frena el segundo.
    if (busy || sending.current) return;
    if (pct != null && (pct < 0.1 || pct > 100)) {
      setType('pct');
      setProblem({ field: 'pct', text: 'El porcentaje va de 0,1 % a 100 %.' });
      return;
    }
    if (above == null && below == null && pct == null && !(legacyPct && draft.pct === '')) {
      setProblem({ field: type, text: type === 'pct' ? 'Pon el porcentaje que quieres vigilar.' : `Pon un precio por encima, por debajo o los dos (${unit}).` });
      return;
    }
    sending.current = true;
    setState('saving');
    setError('');
    try {
      await onSave(draft, sendPct);
      setState('saved');
      requestAnimationFrame(onDone);
    } catch (err) {
      sending.current = false;
      setState('idle');
      setError(saveErrorText(err));
    }
  };

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <div className="flex min-w-0 items-center gap-3 rounded-[22px] bg-slate-100/80 px-3 py-3 dark:bg-white/[0.06]">
        <Mark image={target.image} symbol={target.symbol || target.name} name={target.name} kind={target.kind} assetKey={target.key} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[16px] font-semibold text-slate-950 dark:text-white">{target.name}</span>
          <span className="mt-0.5 block text-[13px] font-medium leading-snug text-slate-600 dark:text-slate-400">
            {ref != null ? `${format(ref)} · ${target.fetchedAt ? `leído ${formatAgo(target.fetchedAt)}` : 'último precio leído'}` : priceWait ? 'Buscando el precio…' : 'Sin precio ahora'}
          </span>
        </span>
        {onChangeTarget && !busy && (
          <button type="button" onClick={onChangeTarget} className="shrink-0 rounded-full px-2 py-1 text-[13px] font-semibold text-slate-600 dark:text-slate-300">Cambiar</button>
        )}
      </div>
      {stale && ref != null && <Notice tone="warn">Este precio es de {formatAgo(target.fetchedAt)}: puede haber cambiado. El aviso se compara siempre con el precio que llegue después.</Notice>}
      {existing && !editing && <Notice>Ya tienes un aviso para {target.name}. Al guardar se cambia ese mismo aviso; no se crea otro.</Notice>}

      <Segmented id={`alert-type-${target.key}`} label="Tipo de aviso" value={type} onChange={pickType} options={TYPES} />

      <fieldset disabled={busy} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
        {type === 'price' ? (
          <FormGroup footer={problem?.field === 'price' ? <span role="alert" className="font-semibold text-[#c8242f] dark:text-[#ff6b6b]">{problem.text}</span> : 'Uno o los dos. El porcentaje es la distancia al último precio leído. Avisa una vez al cruzarlo y se rearma cuando el precio vuelve.'}>
            <TargetRow id={`${target.key}-above`} label="Si sube a" value={draft.above} unit={unit} invalid={problem?.field === 'price'} hint={hintFor(distance(above))} onChange={(raw) => set('above', raw)} decimals={ref != null && ref < 1 ? 6 : 2} />
            <TargetRow id={`${target.key}-below`} label="Si baja a" value={draft.below} unit={unit} invalid={problem?.field === 'price'} hint={hintFor(distance(below))} onChange={(raw) => set('below', raw)} decimals={ref != null && ref < 1 ? 6 : 2} />
          </FormGroup>
        ) : (
          <FormGroup footer={problem?.field === 'pct' ? <span role="alert" className="font-semibold text-[#c8242f] dark:text-[#ff6b6b]">{problem.text}</span> : `Avisa si sube o baja más de ese porcentaje. ${period}`}>
            <TargetRow id={`${target.key}-pct`} label="Si se mueve más de" value={draft.pct} unit="%" invalid={problem?.field === 'pct'} onChange={(raw) => set('pct', raw)} decimals={2} placeholder={legacyPct ? String(legacyPct).replace('.', ',') : '0'} />
          </FormGroup>
        )}
        {type === 'pct' && legacyPct > 0 && (
          <Notice>Este aviso tiene un {String(legacyPct).replace('.', ',')} % antiguo: solo suena si tienes {target.name} o lo sigues con estrella. Si escribes un porcentaje, pasa a ser tuyo y suena siempre. Si lo dejas vacío, se queda como está.</Notice>
        )}
      </fieldset>

      <OpSummary
        title="Te avisaremos"
        lines={lines}
        note={<>Es un aviso tuyo: suena aunque no tengas {target.name} ni lo sigas con estrella.{crossedNow ? ' Ahora ya está al otro lado de ese precio: sonará en la próxima lectura.' : ''}</>}
      />

      {error && <Notice tone="error">{error}</Notice>}
      <ActionBar state={state} label={existing ? 'Guardar cambios' : 'Crear aviso'} onPrimary={() => { void save(); }} />
    </div>
  );
}

function hintFor(distance: number | null) {
  if (distance == null || !Number.isFinite(distance)) return undefined;
  if (Math.abs(distance) < 0.005) return 'igual que ahora';
  return formatPct(distance);
}

function TargetRow({ id, label, value, unit, hint, invalid, onChange, decimals, placeholder = 'Opcional' }: {
  id: string;
  label: string;
  value: string;
  unit: string;
  hint?: string;
  invalid?: boolean;
  onChange: (raw: string) => void;
  decimals: number;
  placeholder?: string;
}) {
  return (
    <div className={cn('flex min-h-[56px] items-center gap-3 px-4 py-2', invalid && 'bg-rose-50/70 dark:bg-rose-500/10')}>
      <label htmlFor={id} className="shrink-0 text-[15px] font-medium text-slate-600 dark:text-slate-300">{label}</label>
      <AmountField id={id} size="row" label={label} value={value} unit={unit} decimals={decimals} placeholder={placeholder} hint={hint} invalid={invalid} onChange={onChange} className="flex-1" />
    </div>
  );
}
