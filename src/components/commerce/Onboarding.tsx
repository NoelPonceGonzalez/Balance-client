/**
 * MACROFASE 08 (E.2–E.5) — Bienvenida corta y opcional. Dos pasos: para qué quieres Balance (varias respuestas, o
 * ninguna) y por dónde empezar. Sin perfil de riesgo ni preguntas financieras. Se puede omitir en cualquier momento,
 * no bloquea nada y el progreso se guarda en el servidor (si cierras, sigue donde lo dejaste).
 */
import { useEffect, useState } from 'react';
import { Modal } from '@/components/Modal';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';

const GOALS = [
  { id: 'ahorros', label: 'Ahorrar más' },
  { id: 'gastos', label: 'Saber en qué gasto' },
  { id: 'inversiones', label: 'Seguir mis inversiones' },
  { id: 'patrimonio', label: 'Ver todo mi patrimonio' },
  { id: 'objetivos', label: 'Llegar a un objetivo' },
  { id: 'compartidas', label: 'Compartir gastos' },
] as const;

export const FIRST_STEPS = [
  { id: 'cuenta', label: 'Crear mi primera cuenta', hint: 'El banco o la cartera, con su saldo de hoy.' },
  { id: 'movimiento', label: 'Apuntar un gasto o un ingreso', hint: 'Con el botón + o con la cámara.' },
  { id: 'importar', label: 'Importar movimientos del banco', hint: 'Desde un archivo CSV; revisas antes de guardar.' },
  { id: 'inversion', label: 'Añadir una inversión', hint: 'Fondos, acciones o criptomonedas.' },
  { id: 'plan', label: 'Crear un plan o un objetivo', hint: 'Ahorro, viaje o gastos con otras personas.' },
  { id: 'demo', label: 'Ver Balance con datos de ejemplo', hint: 'Sin tocar tu cuenta. Sales cuando quieras.' },
] as const;
export type FirstStep = (typeof FIRST_STEPS)[number]['id'];

interface OnboardingState { goals: string[]; step: 'goals' | 'first-step' | 'done'; show: boolean }

export function Onboarding({ onPick }: { onPick: (step: FirstStep) => void }) {
  const [state, setState] = useState<OnboardingState | null>(null);
  const [goals, setGoals] = useState<string[]>([]);
  const [step, setStep] = useState<'goals' | 'first-step'>('goals');

  useEffect(() => {
    api<OnboardingState>('/api/product/onboarding')
      .then((data) => {
        setState(data);
        setGoals(data.goals || []);
        if (data.step === 'first-step') setStep('first-step');
      })
      .catch(() => setState(null));
  }, []);

  if (!state?.show) return null;

  const save = (body: Record<string, unknown>) => api('/api/product/onboarding', { method: 'PATCH', body: JSON.stringify(body) }).catch(() => undefined);
  const skip = () => {
    void save({ skipped: true });
    setState({ ...state, show: false });
  };
  const toggle = (id: string) => setGoals((list) => (list.includes(id) ? list.filter((item) => item !== id) : [...list, id]));
  const next = () => {
    void save({ goals, step: 'first-step' });
    setStep('first-step');
  };
  const pick = (id: FirstStep) => {
    void save({ firstStep: id, step: 'done', completed: true });
    setState({ ...state, show: false });
    onPick(id);
  };

  return (
    <Modal title="Bienvenida" onClose={skip}>
      {step === 'goals' ? (
        <div>
          <h2 className="text-[22px] font-semibold tracking-tight">¿Para qué quieres Balance?</h2>
          <p className="mt-1 text-[14px] font-medium text-slate-500 dark:text-slate-300">Elige las que quieras, o ninguna. Solo sirve para enseñarte primero lo que te interesa.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {GOALS.map((goal) => {
              const on = goals.includes(goal.id);
              return (
                <button key={goal.id} type="button" aria-pressed={on} onClick={() => toggle(goal.id)} className={cn('rounded-full px-4 py-2.5 text-[14px] font-semibold', on ? 'bg-slate-950 text-white dark:bg-white dark:text-slate-950' : 'bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-200')}>
                  {goal.label}
                </button>
              );
            })}
          </div>
          <div className="mt-6 flex gap-2">
            <button type="button" onClick={next} className="flex-1 rounded-full bg-slate-950 px-4 py-3 text-[15px] font-semibold text-white dark:bg-white dark:text-slate-950">Seguir</button>
            <button type="button" onClick={skip} className="rounded-full px-4 py-3 text-[15px] font-semibold text-slate-500">Omitir</button>
          </div>
        </div>
      ) : (
        <div>
          <h2 className="text-[22px] font-semibold tracking-tight">¿Por dónde empiezas?</h2>
          <p className="mt-1 text-[14px] font-medium text-slate-500 dark:text-slate-300">Un paso basta para ver tu dinero en el Resumen.</p>
          <div className="mt-4 divide-y divide-slate-100 overflow-hidden rounded-[20px] bg-slate-50 dark:divide-white/5 dark:bg-white/[0.05]">
            {FIRST_STEPS.map((item) => (
              <button key={item.id} type="button" onClick={() => pick(item.id)} className="block w-full px-4 py-3.5 text-left active:bg-slate-100 dark:active:bg-white/10">
                <span className="block text-[15px] font-semibold">{item.label}</span>
                <span className="mt-0.5 block text-[13px] font-medium text-slate-400">{item.hint}</span>
              </button>
            ))}
          </div>
          <button type="button" onClick={skip} className="mt-4 w-full py-2 text-[14px] font-semibold text-slate-500">Lo miro yo</button>
        </div>
      )}
    </Modal>
  );
}
