/**
 * Campo de importe de Balance (Bloque F.2). Teclado decimal, número en español mientras se escribe («12.930,40»),
 * pegado tolerante y cursor que no salta al reagrupar los miles. El valor que sale (`onChange`) es el texto
 * canónico con punto que el resto del formulario ya convertía con `Number()`; vacío sigue siendo vacío.
 */
import { forwardRef, useEffect, useId, useImperativeHandle, useLayoutEffect, useRef, useState, type ClipboardEvent, type FormEvent, type ReactNode } from 'react';
import { applyTyping, parsePasted, settleDisplay, toDisplay } from '@/lib/amount-input';
import { cn } from '@/lib/utils';

interface Props {
  label: string;
  value: string;
  onChange: (raw: string) => void;
  /** «€», «USD», «BTC»… Se lee junto al número y no forma parte del valor. */
  unit?: string;
  decimals?: number;
  /** 'hero': la cifra protagonista de la hoja. 'row': dentro de una fila agrupada (cantidad, comisión…). */
  size?: 'hero' | 'row';
  placeholder?: string;
  /** Texto de ayuda o de contexto bajo la cifra (saldo disponible, lo que tienes…). */
  hint?: ReactNode;
  invalid?: boolean;
  disabled?: boolean;
  id?: string;
  className?: string;
  /** Contenido a la derecha de la etiqueta (por ejemplo, «Todo»). */
  aside?: ReactNode;
}

export const AmountField = forwardRef<HTMLInputElement, Props>(function AmountField(
  { label, value, onChange, unit, decimals = 2, size = 'hero', placeholder = '0', hint, invalid, disabled, id, className, aside },
  forwarded,
) {
  const inputRef = useRef<HTMLInputElement>(null);
  useImperativeHandle(forwarded, () => inputRef.current as HTMLInputElement);
  const own = useId();
  const fieldId = id || own;
  const hintId = `${fieldId}-hint`;
  const [display, setDisplay] = useState(() => settleDisplay(value, decimals));
  const lastRaw = useRef(value);
  const inserted = useRef<string | null>(null);
  const caret = useRef<number | null>(null);

  // Un valor que llega de fuera (otra pieza, «Todo», reiniciar) se pinta; el que acaba de salir de aquí, no.
  useEffect(() => {
    if (value === lastRaw.current) return;
    lastRaw.current = value;
    const focused = document.activeElement === inputRef.current;
    setDisplay(focused ? toDisplay(value) : settleDisplay(value, decimals));
  }, [value, decimals]);

  useLayoutEffect(() => {
    const input = inputRef.current;
    if (input && caret.current != null && document.activeElement === input) {
      input.setSelectionRange(caret.current, caret.current);
    }
    caret.current = null;
  });

  const commit = (raw: string, shown: string, at: number | null) => {
    lastRaw.current = raw;
    caret.current = at;
    setDisplay(shown);
    if (raw !== value) onChange(raw);
  };

  const onBeforeInput = (event: FormEvent<HTMLInputElement>) => {
    const data = (event.nativeEvent as InputEvent).data;
    inserted.current = typeof data === 'string' && data.length === 1 ? data : null;
  };

  const onInput = (event: FormEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const result = applyTyping(display, input.value, input.selectionStart ?? input.value.length, { decimals }, inserted.current);
    inserted.current = null;
    if (!result) {
      // Edición que no vale: el campo vuelve a lo de antes con el cursor donde estaba.
      const back = Math.max(0, (input.selectionStart ?? display.length) - (input.value.length - display.length));
      input.value = display;
      input.setSelectionRange(back, back);
      return;
    }
    commit(result.raw, result.display, result.caret);
  };

  const onPaste = (event: ClipboardEvent<HTMLInputElement>) => {
    const text = event.clipboardData.getData('text');
    const input = event.currentTarget;
    const whole = (input.selectionStart ?? 0) === 0 && (input.selectionEnd ?? 0) === display.length;
    // Pegar sobre el campo vacío o todo seleccionado: se interpreta el formato del texto pegado.
    if (!display || whole) {
      event.preventDefault();
      const raw = parsePasted(text, { decimals });
      if (raw == null) return;
      const shown = toDisplay(raw);
      commit(raw, shown, shown.length);
    }
  };

  const hero = size === 'hero';
  return (
    <div className={cn('min-w-0', className)}>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={fieldId} className={cn('font-medium', hero ? 'text-[13px] text-slate-600 dark:text-slate-300' : 'sr-only')}>{label}</label>
        {hero && aside}
      </div>
      <div
        className={cn(
          'flex min-w-0 items-baseline gap-2',
          hero ? 'mt-1' : '',
        )}
        onClick={() => inputRef.current?.focus()}
      >
        <input
          ref={inputRef}
          id={fieldId}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="done"
          placeholder={placeholder}
          value={display}
          disabled={disabled}
          aria-invalid={invalid || undefined}
          aria-describedby={hint ? hintId : undefined}
          onBeforeInput={onBeforeInput}
          onChange={onInput}
          onPaste={onPaste}
          onBlur={() => { const settled = settleDisplay(lastRaw.current, decimals); if (settled !== display) setDisplay(settled); }}
          className={cn(
            'amount-field w-0 min-w-0 flex-1 bg-transparent font-semibold tabular-nums text-slate-950 outline-none placeholder:text-slate-300 disabled:opacity-60 dark:text-white dark:placeholder:text-slate-600',
            hero ? 'amount-hero text-[34px] leading-[1.1] tracking-[-0.02em]' : 'text-right text-[16px] leading-tight',
            invalid && 'text-[#c8242f] dark:text-[#ff6b6b]',
          )}
        />
        {unit && <span className={cn('shrink-0 font-semibold text-slate-500 dark:text-slate-400', hero ? 'text-[20px]' : 'text-[15px]')} aria-hidden>{unit}</span>}
      </div>
      {hint && <div id={hintId} className={cn('text-[13px] font-medium leading-snug text-slate-600 dark:text-slate-400', hero ? 'mt-1.5' : 'mt-1 text-right')}>{hint}</div>}
    </div>
  );
});
