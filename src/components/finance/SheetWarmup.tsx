/**
 * B021 (Bloque F.3): calentamiento de la hoja de operaciones.
 *
 * Medido (build de producción, CPU ×4, 390 px): la PRIMERA apertura de «Nuevo movimiento» tardaba ~120 ms hasta
 * insertar la hoja y la segunda, en la misma página, ~40 ms. La diferencia no es el número de nodos: es coste de
 * primera vez (compilar el código nuevo de F.2, primeros estilos y formas de letra de la cifra grande, cachés de
 * clases). Aquí se paga ese coste una sola vez, cuando el navegador está libre y no quedan peticiones de datos en
 * curso (mismo criterio que la precarga de la cámara, D047), con un render invisible e inerte de la hoja de
 * compra y de un gasto de banco. Va en una transición (React puede cederle el paso a cualquier toque) y se desmonta al fotograma
 * siguiente. No pide nada a la red, no guarda nada, no recibe el foco y los lectores de pantalla no lo ven.
 *
 * Los valores de abajo no son datos del usuario ni se enseñan: solo hacen que se rendericen las mismas piezas
 * que una compra real (sitio, pieza, cifra, cantidad, interruptor, resumen y botón).
 */
import { startTransition, useEffect, useState } from 'react';
import { EntrySheet, type SheetAccount, type SheetPiece } from '@/components/EntrySheet';
import { apiIdle } from '@/lib/api';

const ACCOUNTS: SheetAccount[] = [
  { id: 'warmup-cash', name: '·', kind: 'bank', tracking: 'balance', currency: 'EUR', balance: 0 },
  { id: 'warmup-broker', name: '··', kind: 'broker', tracking: 'positions', currency: 'EUR', balance: 0 },
];
const PIECES: SheetPiece[] = [{ id: 'warmup-piece', accountId: 'warmup-broker', name: '·', held: 1, heldLabel: '1' }];
const INITIAL = { amount: '1', date: '', description: '', category: '', fee: '', counterAccountId: '', holdingId: 'warmup-piece', otherHoldingId: '', quantity: '1', otherQuantity: '' };
const noop = () => {};

let done = false;

export function SheetWarmup({ enabled }: { enabled: boolean }) {
  const [phase, setPhase] = useState<'wait' | 'on' | 'off'>(done ? 'off' : 'wait');

  useEffect(() => {
    if (!enabled || phase !== 'wait') return undefined;
    const started = performance.now();
    let timer = 0;
    let stop = false;
    const idle = (window as Window & { requestIdleCallback?: (fn: () => void, opts?: { timeout: number }) => number }).requestIdleCallback;
    const attempt = () => {
      if (stop) return;
      if (apiIdle() || performance.now() - started > 15_000) {
        startTransition(() => setPhase('on'));
        return;
      }
      timer = window.setTimeout(wait, 700);
    };
    const wait = () => {
      if (idle) idle(attempt, { timeout: 2500 });
      else timer = window.setTimeout(attempt, 300);
    };
    timer = window.setTimeout(wait, 1800);
    return () => {
      stop = true;
      window.clearTimeout(timer);
    };
  }, [enabled, phase]);

  useEffect(() => {
    if (phase !== 'on') return undefined;
    // Estilos y layout se calculan en el fotograma que sigue al commit; después, fuera.
    let second = 0;
    const first = window.requestAnimationFrame(() => {
      second = window.requestAnimationFrame(() => {
        done = true;
        startTransition(() => setPhase('off'));
      });
    });
    return () => {
      window.cancelAnimationFrame(first);
      window.cancelAnimationFrame(second);
    };
  }, [phase]);

  if (phase !== 'on') return null;
  // Las dos composiciones más usadas: compra (pieza, cantidad, resumen) y gasto de banco (concepto, categoría).
  return (
    <>
      <EntrySheet warmup accounts={ACCOUNTS} pieces={PIECES} accountId="warmup-broker" verb="buy" initial={INITIAL} onClose={noop} onSaved={noop} />
      <EntrySheet warmup accounts={ACCOUNTS} pieces={PIECES} accountId="warmup-cash" verb="out" initial={{ ...INITIAL, holdingId: '', quantity: '' }} onClose={noop} onSaved={noop} />
    </>
  );
}
