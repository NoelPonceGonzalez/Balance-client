/**
 * Piezas de los formularios financieros (Bloque F.2): grupos de filas al estilo de iOS, filas de fecha, texto e
 * interruptor, resumen de la operación, ruta de una transferencia, selector de operación con indicador que se
 * desliza y barra de acción fija con su estado de guardado. Cada hoja las combina a su manera; no hay un
 * formulario genérico. Contraste D046/D059: etiquetas slate-600 en claro y slate-300/400 en oscuro.
 */
import { Children, Fragment, isValidElement, memo, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowDown, Check, Info, TriangleAlert } from 'lucide-react';
import { softSpring } from '@/lib/motion';
import { cn } from '@/lib/utils';

/* ───────────── Grupos y filas ───────────── */

export function FormGroup({ title, children, footer, className }: { title?: string; children: ReactNode; footer?: ReactNode; className?: string }) {
  const rows = Children.toArray(children).filter((child) => isValidElement(child) || (typeof child === 'string' && child.trim()));
  if (!rows.length) return null;
  return (
    <section className={cn('min-w-0', className)}>
      {title && <h3 className="mb-1.5 px-1 text-[13px] font-semibold text-slate-600 dark:text-slate-400">{title}</h3>}
      <div className="overflow-hidden rounded-[20px] bg-slate-100/80 dark:bg-white/[0.06]">
        {rows.map((row, index) => (
          <Fragment key={isValidElement(row) && row.key != null ? row.key : index}>
            {index > 0 && <div className="ml-4 h-px bg-slate-200/90 dark:bg-white/[0.07]" aria-hidden />}
            {row}
          </Fragment>
        ))}
      </div>
      {footer && <div className="mt-1.5 px-1 text-[12px] font-medium leading-snug text-slate-600 dark:text-slate-400">{footer}</div>}
    </section>
  );
}

const rowClass = 'flex min-h-[52px] w-full items-center gap-3 px-4 py-2';
const rowLabel = 'shrink-0 text-[15px] font-medium text-slate-600 dark:text-slate-300';

/** Fila con etiqueta a la izquierda y lo que sea a la derecha. */
export function FormRow({ label, children, htmlFor, className }: { label: ReactNode; children: ReactNode; htmlFor?: string; className?: string }) {
  return (
    <div className={cn(rowClass, 'focus-within:bg-slate-200/50 dark:focus-within:bg-white/[0.06]', className)}>
      {htmlFor ? <label htmlFor={htmlFor} className={rowLabel}>{label}</label> : <span className={rowLabel}>{label}</span>}
      <div className="flex min-w-0 flex-1 items-center justify-end">{children}</div>
    </div>
  );
}

/** Dato que no se edita (lo calcula la hoja o viene del movimiento). */
export function RowStatic({ label, value, hint, logo, tone }: { label: ReactNode; value: ReactNode; hint?: ReactNode; logo?: ReactNode; tone?: string }) {
  return (
    <div className={rowClass}>
      <span className={rowLabel}>{label}</span>
      <span className="flex min-w-0 flex-1 items-center justify-end gap-2.5">
        {logo && <span className="flex shrink-0" aria-hidden>{logo}</span>}
        <span className="min-w-0 text-right">
          <span className={cn('block truncate text-[15px] font-semibold tabular-nums text-slate-950 dark:text-white', tone)}>{value}</span>
          {hint && <span className="block truncate text-[12px] font-medium text-slate-500 dark:text-slate-400">{hint}</span>}
        </span>
      </span>
    </div>
  );
}

const inlineInput = 'w-full min-w-0 bg-transparent text-right text-[15px] font-semibold text-slate-950 outline-none placeholder:font-medium placeholder:text-slate-400 disabled:opacity-60 dark:text-white dark:placeholder:text-slate-500';

export function RowDate({ id, label, value, onChange, disabled }: { id: string; label: string; value: string; onChange: (next: string) => void; disabled?: boolean }) {
  return (
    <FormRow label={label} htmlFor={id}>
      <input id={id} type="date" value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)} className={cn(inlineInput, 'tabular-nums [color-scheme:light] dark:[color-scheme:dark]')} />
    </FormRow>
  );
}

export function RowText({ id, label, value, onChange, placeholder, list, disabled, maxLength }: { id: string; label: string; value: string; onChange: (next: string) => void; placeholder?: string; list?: string; disabled?: boolean; maxLength?: number }) {
  return (
    <FormRow label={label} htmlFor={id}>
      <input id={id} value={value} list={list} placeholder={placeholder} disabled={disabled} maxLength={maxLength} autoComplete="off" onChange={(event) => onChange(event.target.value)} className={inlineInput} />
    </FormRow>
  );
}

/** Interruptor accesible (checkbox con rol de switch) con su explicación debajo. */
export function RowSwitch({ id, label, checked, onChange, note, disabled }: { id: string; label: ReactNode; checked: boolean; onChange: (next: boolean) => void; note?: ReactNode; disabled?: boolean }) {
  return (
    <div className="px-4 py-3">
      <label htmlFor={id} className="flex cursor-pointer items-center justify-between gap-3">
        <span className="text-[15px] font-medium text-slate-800 dark:text-slate-100">{label}</span>
        <span className="relative inline-flex shrink-0">
          <input id={id} type="checkbox" role="switch" checked={checked} disabled={disabled} aria-describedby={note ? `${id}-note` : undefined} onChange={(event) => onChange(event.target.checked)} className="peer absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0 disabled:cursor-default" />
          {/* Mando con transform de CSS: sin nodo de proyección de motion, escribir en la hoja no lo vuelve a medir. */}
          <span aria-hidden className={cn('flex h-[30px] w-[50px] items-center rounded-full p-[3px] transition-colors duration-200 peer-focus-visible:ring-2 peer-focus-visible:ring-slate-900/30 dark:peer-focus-visible:ring-white/40', checked ? 'bg-slate-950 dark:bg-white' : 'bg-slate-300 dark:bg-white/20')}>
            <span className={cn('h-6 w-6 rounded-full shadow-[0_1px_3px_rgba(15,23,42,0.25)] transition-transform duration-300 ease-[cubic-bezier(0.22,0.9,0.24,1)] motion-reduce:transition-none', checked ? 'translate-x-5 bg-white dark:bg-slate-950' : 'translate-x-0 bg-white')} />
          </span>
        </span>
      </label>
      {note && <p id={`${id}-note`} className="mt-1.5 text-[13px] font-medium leading-snug text-slate-600 dark:text-slate-400">{note}</p>}
    </div>
  );
}

/* ───────────── Selector de operación ───────────── */

/**
 * Operaciones posibles en este sitio. La pastilla viaja de una a otra (mismo muelle que Segmented). Memorizado:
 * la pastilla es un nodo de proyección de motion y cada render suyo vuelve a medir la hoja (pasaba al escribir).
 */
export const VerbChips = memo(VerbChipsRow) as typeof VerbChipsRow;

function VerbChipsRow<T extends string>({ id, label, options, value, onChange, disabled }: { id: string; label: string; options: { id: T; label: string }[]; value: T; onChange: (next: T) => void; disabled?: boolean }) {
  const still = useReducedMotion();
  if (options.length < 2) return null;
  return (
    <div role="radiogroup" aria-label={label} data-no-squish className="no-scrollbar -mx-5 flex gap-1 overflow-x-auto px-5 pb-0.5">
      {options.map((option) => {
        const on = option.id === value;
        return (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={disabled}
            onClick={() => onChange(option.id)}
            className={cn(
              'relative h-9 shrink-0 rounded-full px-3.5 text-[14px] font-semibold transition-[color,transform] duration-200 active:scale-[0.96] disabled:opacity-50',
              on ? 'text-white dark:text-slate-950' : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white',
            )}
          >
            {on && <motion.span layoutId={`verb-${id}`} transition={still ? { duration: 0 } : softSpring} className="absolute inset-0 rounded-full bg-slate-950 dark:bg-white" />}
            {!on && <span className="absolute inset-0 rounded-full ring-1 ring-inset ring-slate-200 dark:ring-white/15" aria-hidden />}
            <span className="relative">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/* ───────────── Transferencia ───────────── */

/** Origen y destino de una transferencia, unidos por una flecha que dice hacia dónde va el dinero. */
export function TransferRoute({ from, to }: { from: ReactNode; to: ReactNode }) {
  return (
    <div className="overflow-hidden rounded-[20px] bg-slate-100/80 dark:bg-white/[0.06]">
      {from}
      <div className="relative h-px bg-slate-200/90 dark:bg-white/[0.07]" aria-hidden>
        <span className="absolute left-3.5 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-full bg-white text-slate-700 shadow-[0_1px_2px_rgba(15,23,42,0.08)] ring-1 ring-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:ring-white/10">
          <ArrowDown size={14} strokeWidth={2.5} />
        </span>
      </div>
      {to}
    </div>
  );
}

/* ───────────── Resumen y avisos ───────────── */

export interface SummaryLine {
  label: string;
  value: ReactNode;
  tone?: string;
  /** «estimado», «calculado»… se lee junto a la cifra. */
  tag?: string;
}

export function OpSummary({ title = 'Resumen', lines, note }: { title?: string; lines: SummaryLine[]; note?: ReactNode }) {
  const shown = lines.filter((line) => line.value != null && line.value !== '');
  if (!shown.length && !note) return null;
  return (
    <section aria-label={title} className="rounded-[20px] px-4 py-3 ring-1 ring-inset ring-slate-200 dark:ring-white/10">
      <h3 className="text-[13px] font-semibold text-slate-600 dark:text-slate-400">{title}</h3>
      {shown.length > 0 && (
        <dl className="mt-2 grid gap-1.5">
          {shown.map((line) => (
            <div key={line.label} className="flex items-baseline justify-between gap-3">
              <dt className="min-w-[5.5rem] max-w-[55%] text-[14px] font-medium text-slate-600 dark:text-slate-300">{line.label}</dt>
              <dd className={cn('min-w-0 text-right text-[14px] font-semibold tabular-nums text-slate-950 break-words dark:text-white', line.tone)}>
                {line.value}
                {line.tag && <span className="ml-1.5 inline-block whitespace-nowrap rounded-full bg-slate-100 px-1.5 py-0.5 align-[1px] text-[11px] font-semibold text-slate-600 dark:bg-white/10 dark:text-slate-300">{line.tag}</span>}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {note && <p className="mt-2 text-[12px] font-medium leading-snug text-slate-600 dark:text-slate-400">{note}</p>}
    </section>
  );
}

export function Notice({ tone = 'info', children, action, id }: { tone?: 'info' | 'warn' | 'error'; children: ReactNode; action?: ReactNode; id?: string }) {
  const Icon = tone === 'info' ? Info : TriangleAlert;
  return (
    <div
      id={id}
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn(
        'flex items-start gap-2.5 rounded-[18px] px-3.5 py-3 text-[13px] font-medium leading-snug',
        tone === 'info' && 'bg-slate-100/80 text-slate-700 dark:bg-white/[0.06] dark:text-slate-300',
        tone === 'warn' && 'bg-amber-50 text-amber-900 dark:bg-amber-400/10 dark:text-amber-200',
        tone === 'error' && 'bg-rose-50 text-[#a3202a] dark:bg-rose-500/10 dark:text-rose-200',
      )}
    >
      <Icon size={16} className="mt-px shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">
        {children}
        {action && <div className="mt-2 flex flex-wrap gap-2">{action}</div>}
      </div>
    </div>
  );
}

/* ───────────── Barra de acción ───────────── */

export type SaveState = 'idle' | 'saving' | 'saved';

/**
 * Acción principal fija al pie de la hoja. «Guardando…» mientras el servidor contesta; el visto solo aparece
 * cuando el servidor ha confirmado (`saved`), mientras la hoja se va.
 */
export function ActionBar({ state, label, onPrimary, start, extra, primaryDisabled, tone = 'primary' }: {
  state: SaveState;
  label: string;
  onPrimary: () => void;
  /** Acción a la izquierda (Eliminar). */
  start?: ReactNode;
  /** Botones antes del principal (Guardar igualmente). */
  extra?: ReactNode;
  primaryDisabled?: boolean;
  tone?: 'primary' | 'danger';
}) {
  const busy = state !== 'idle';
  return (
    <div className="sticky bottom-[-1.25rem] z-10 -mx-5 -mb-5 mt-1 flex items-center justify-between gap-2 border-t border-slate-100 bg-white/90 px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur-xl dark:border-white/10 dark:bg-slate-900/90">
      <div className="min-w-0">{start}</div>
      <div className="flex min-w-0 items-center gap-2">
        {extra}
        <button
          type="button"
          onClick={onPrimary}
          disabled={busy || primaryDisabled}
          aria-busy={state === 'saving' || undefined}
          className={cn(
            'inline-flex h-11 min-w-[8.5rem] items-center justify-center gap-2 rounded-full px-5 text-[15px] font-semibold transition-[background-color,opacity] duration-150 disabled:cursor-default',
            tone === 'danger' ? 'bg-[#c8242f] text-white dark:bg-[#ff5a5f] dark:text-slate-950' : 'bg-slate-950 text-white dark:bg-white dark:text-slate-950',
            primaryDisabled && !busy && 'opacity-45',
          )}
        >
          {state === 'saving' && <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent motion-reduce:animate-none" aria-hidden />}
          {state === 'saved' && <Check size={17} strokeWidth={2.75} aria-hidden />}
          <span className="truncate">{state === 'saving' ? 'Guardando…' : state === 'saved' ? 'Guardado' : label}</span>
        </button>
      </div>
    </div>
  );
}
