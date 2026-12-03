/**
 * MACROFASE 05 (C.3) — Pista de categoría bajo el formulario: discreta, sin pasos nuevos al guardar. Aparece solo
 * con concepto y sin categoría; tocar «Usar» la pone. Si el usuario escribe otra categoría distinta de la sugerida,
 * ofrece recordarlo para ese comercio (solo cambia sugerencias futuras).
 */
import { useEffect, useRef, useState } from 'react';
import { rememberCategory, SOURCE_TEXT, suggestCategories, wantsSuggestion, type CategorySuggestion } from '@/lib/category-suggest';

export function CategoryHint({ description, category, direction, kind, amount, onApply }: {
  description: string;
  category: string;
  direction: 'out' | 'in';
  kind?: string | null;
  amount?: number | null;
  onApply: (category: string) => void;
}) {
  const [hint, setHint] = useState<CategorySuggestion | null>(null);
  const [remembered, setRemembered] = useState<'idle' | 'saving' | 'done'>('idle');
  const last = useRef<CategorySuggestion | null>(null);

  useEffect(() => {
    if (!wantsSuggestion(description, category)) { setHint(null); return; }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      suggestCategories([{ description, direction, kind: kind || null, amount: amount ?? null }], controller.signal)
        .then(([row]) => { if (!controller.signal.aborted) { setHint(row?.category ? row : null); if (row?.category) last.current = row; } })
        .catch(() => setHint(null));
    }, 350);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [description, category, direction, kind, amount]);

  useEffect(() => { setRemembered('idle'); }, [description]);

  const typed = category.trim();
  const corrected = typed && last.current?.category && last.current.category.toLowerCase() !== typed.toLowerCase() && description.trim().length >= 3;

  if (hint?.category && !typed) {
    return (
      <p className="flex items-center gap-2 px-4 pb-2 text-[13px] font-medium text-slate-500 dark:text-slate-400">
        <span className="min-w-0 flex-1 truncate">Sugerida: <span className="font-semibold text-slate-800 dark:text-slate-100">{hint.category}</span> · {hint.source ? SOURCE_TEXT[hint.source] : ''}</span>
        <button type="button" onClick={() => onApply(hint.category as string)} className="shrink-0 rounded-full px-2.5 py-1 text-[12px] font-semibold ring-1 ring-inset ring-slate-200 active:bg-slate-50 dark:ring-white/15 dark:active:bg-white/[0.05]">Usar</button>
      </p>
    );
  }
  if (corrected) {
    return (
      <p className="flex items-center gap-2 px-4 pb-2 text-[13px] font-medium text-slate-500 dark:text-slate-400">
        <span className="min-w-0 flex-1 truncate">{remembered === 'done' ? `Recordado: la próxima vez se sugerirá ${typed}.` : `¿Sugerir ${typed} la próxima vez para este comercio?`}</span>
        {remembered !== 'done' && (
          <button
            type="button"
            disabled={remembered === 'saving'}
            onClick={() => { setRemembered('saving'); void rememberCategory(description, typed, direction).then(() => setRemembered('done')).catch(() => setRemembered('idle')); }}
            className="shrink-0 rounded-full px-2.5 py-1 text-[12px] font-semibold ring-1 ring-inset ring-slate-200 disabled:opacity-50 dark:ring-white/15"
          >
            Recordar
          </button>
        )}
      </p>
    );
  }
  return null;
}
