/**
 * Selector de sitio o pieza (Bloque E). Con pocas opciones es el `select` nativo de siempre (el mejor en móvil
 * y con teclado). Con muchas, el campo abre una hoja pequeña con búsqueda (la misma comparación sin acentos
 * del buscador del dock, `matchesSearch`), lista navegable con flechas y Enter, y la opción elegida marcada.
 * No añade datos ni opciones: solo ayuda a encontrar la que ya existe.
 * Bloque F.2: `row` lo pinta como fila de un grupo (etiqueta a la izquierda; logo, nombre y detalle de lo
 * elegido a la derecha). Con pocas opciones sigue siendo el `select` nativo, invisible encima de la fila.
 */
import { useId, useMemo, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Check, ChevronDown, ChevronsUpDown, Search } from 'lucide-react';
import { Modal } from '@/components/Modal';
import { matchesSearch } from '@/components/dock/dock-search';
import { Field, fieldClass } from '@/components/ui/Input';
import { cn } from '@/lib/utils';

export interface PickOption {
  id: string;
  label: string;
  /** Logo de la cuenta o del activo (solo en `row` y en la hoja con búsqueda). */
  logo?: ReactNode;
  /** Dato corto que ayuda a elegir: lo que tienes, el saldo… */
  hint?: string;
}

/** A partir de cuántas opciones merece la pena buscar. */
export const PICK_SEARCH_FROM = 9;

export function SearchPick({ label, value, options, onChange, empty, row = false, disabled = false }: {
  label: string;
  value: string;
  options: PickOption[];
  onChange: (id: string) => void;
  /** Texto de la opción vacía («Elige», «Solo euros»…). Sin él, no hay opción vacía. */
  empty?: string;
  row?: boolean;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const picked = options.find((item) => item.id === value);
  const shown = picked?.label;
  const search = options.length >= PICK_SEARCH_FROM;
  if (row) {
    const face = (
      <>
        <span className="shrink-0 text-[15px] font-medium text-slate-600 dark:text-slate-300">{label}</span>
        <span className="flex min-w-0 flex-1 items-center justify-end gap-2.5">
          {picked?.logo && <span className="flex shrink-0" aria-hidden>{picked.logo}</span>}
          <span className="min-w-0 text-right">
            <span className={cn('block truncate text-[15px] font-semibold', shown ? 'text-slate-950 dark:text-white' : 'text-slate-500 dark:text-slate-400')}>{shown || empty || 'Elige'}</span>
            {picked?.hint && <span className="block truncate text-[12px] font-medium text-slate-500 dark:text-slate-400">{picked.hint}</span>}
          </span>
          <ChevronsUpDown size={15} className="shrink-0 text-slate-400" aria-hidden />
        </span>
      </>
    );
    const rowClass = 'relative flex min-h-[52px] w-full items-center gap-3 px-4 py-2 text-left focus-within:bg-slate-200/50 dark:focus-within:bg-white/[0.06]';
    if (!search) {
      return (
        <label className={cn(rowClass, disabled && 'opacity-60')}>
          {face}
          <select
            aria-label={label}
            disabled={disabled}
            className="absolute inset-0 h-full w-full cursor-pointer appearance-none opacity-0 disabled:cursor-default"
            value={value}
            onChange={(event) => onChange(event.target.value)}
          >
            {empty != null && <option value="">{empty}</option>}
            {options.map((item) => <option key={item.id} value={item.id}>{item.hint ? `${item.label} · ${item.hint}` : item.label}</option>)}
          </select>
        </label>
      );
    }
    return (
      <>
        <button
          type="button"
          disabled={disabled}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-label={`${label}: ${shown || empty || 'sin elegir'}`}
          onClick={() => setOpen(true)}
          className={cn(rowClass, 'focus-visible:bg-slate-200/50 focus-visible:outline-none disabled:opacity-60 dark:focus-visible:bg-white/[0.06]')}
        >
          {face}
        </button>
        {open && (
          <PickSheet
            label={label}
            value={value}
            options={empty != null ? [{ id: '', label: empty }, ...options] : options}
            onPick={(id) => { onChange(id); setOpen(false); }}
            onClose={() => setOpen(false)}
          />
        )}
      </>
    );
  }
  if (!search) {
    return (
      <Field label={label}>
        <select className={fieldClass} value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)}>
          {empty != null && <option value="">{empty}</option>}
          {options.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
      </Field>
    );
  }
  return (
    <div className="block space-y-1.5">
      <span className="text-[13px] font-medium text-slate-600 dark:text-slate-300">{label}</span>
      <button
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${label}: ${shown || empty || 'sin elegir'}`}
        onClick={() => setOpen(true)}
        className={cn(fieldClass, 'flex items-center justify-between gap-2 text-left')}
      >
        <span className={cn('truncate', !shown && 'text-slate-400')}>{shown || empty || 'Elige'}</span>
        <ChevronDown size={16} className="shrink-0 text-slate-400" aria-hidden />
      </button>
      {open && (
        <PickSheet
          label={label}
          value={value}
          options={empty != null ? [{ id: '', label: empty }, ...options] : options}
          onPick={(id) => { onChange(id); setOpen(false); }}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}

function PickSheet({ label, value, options, onPick, onClose }: { label: string; value: string; options: PickOption[]; onPick: (id: string) => void; onClose: () => void }) {
  const [query, setQuery] = useState('');
  const list = useMemo(() => options.filter((item) => item.id === '' ? !query.trim() : matchesSearch(query, item.label)), [options, query]);
  const [active, setActive] = useState(() => Math.max(0, list.findIndex((item) => item.id === value)));
  const at = Math.min(active, Math.max(0, list.length - 1));
  const base = useId();
  const onKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') { event.preventDefault(); setActive(Math.min(list.length - 1, at + 1)); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); setActive(Math.max(0, at - 1)); }
    else if (event.key === 'Enter') { event.preventDefault(); if (list[at]) onPick(list[at].id); }
  };
  return (
    <Modal title={label} onClose={onClose} compact>
      <label className="relative block">
        <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
        <input
          autoFocus
          type="search"
          role="combobox"
          aria-expanded="true"
          aria-controls={`${base}-list`}
          aria-activedescendant={list[at] ? `${base}-${at}` : undefined}
          aria-label={`Buscar ${label.toLowerCase()}`}
          placeholder="Buscar"
          value={query}
          onChange={(event) => { setQuery(event.target.value); setActive(0); }}
          onKeyDown={onKey}
          className={cn(fieldClass, 'pl-10')}
        />
      </label>
      <ul id={`${base}-list`} role="listbox" aria-label={label} className="no-scrollbar mt-3 max-h-[45dvh] overflow-y-auto overscroll-contain">
        {list.map((item, index) => {
          const on = item.id === value;
          return (
            <li
              key={item.id || 'vacía'}
              id={`${base}-${index}`}
              role="option"
              aria-selected={on}
              onClick={() => onPick(item.id)}
              onPointerMove={() => setActive(index)}
              className={cn('flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-[15px] font-medium', index === at && 'bg-slate-100 dark:bg-white/[0.08]', item.id === '' && 'text-slate-500')}
            >
              <span className="flex min-w-0 items-center gap-3">
                {item.logo && <span className="flex shrink-0" aria-hidden>{item.logo}</span>}
                <span className="min-w-0">
                  <span className="block truncate">{item.label}</span>
                  {item.hint && <span className="block truncate text-[12px] font-medium text-slate-500 dark:text-slate-400">{item.hint}</span>}
                </span>
              </span>
              {on && <Check size={16} strokeWidth={2.5} className="shrink-0 text-slate-900 dark:text-white" aria-hidden />}
            </li>
          );
        })}
        {list.length === 0 && <li className="px-3 py-6 text-center text-sm font-medium text-slate-400">Nada con «{query.trim()}»</li>}
      </ul>
    </Modal>
  );
}
