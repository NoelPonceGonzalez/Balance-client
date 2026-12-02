/**
 * 5.G — Vista del grupo: cuánto pagó cada uno frente a su parte, lo liquidado y lo pendiente, el presupuesto
 * compartido (confirmado frente a pendiente) y una propuesta de pagos mínimos que es solo informativa.
 * Quien creó el grupo elige el contexto y los presupuestos. Sin bancos ni tiques de nadie.
 */
import { useCallback, useEffect, useState } from 'react';
import { Modal } from '@/components/Modal';
import { Line, Section, money, signedMoney } from '@/components/finance/Figures';
import { Notice } from '@/components/finance/FormKit';
import { api, ApiError } from '@/lib/api';
import { saveErrorText } from '@/lib/save-feedback';
import { CONTEXTS } from '@/lib/together-view';
import { cn } from '@/lib/utils';

interface Person { id: string; name: string; me: boolean; paid: number; contributed: number; share: number; net: number; paidOut: number; received: number; pendingOut: number; pendingIn: number }
interface Overview {
  name: string; context: string; contextLabel: string; status: string; creator: boolean; totalSpent: number; people: Person[];
  proposal: { transfers: { from: string; to: string; amount: number }[]; preservesNets: boolean; currentOpen: number; informative: true };
  budget: { category: string; budget: number | null; confirmed: number; pending: number; left: number | null; over: boolean }[];
}
const CATEGORIES = ['Comida', 'Transporte', 'Casa', 'Ocio', 'Otro'];

export function TogetherSheet({ planId, onClose }: { planId: string; onClose: () => void }) {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [budgets, setBudgets] = useState<Record<string, string>>({});
  const load = useCallback(async () => {
    try {
      const next = await api<Overview>(`/api/plans/${planId}/juntos`);
      setData(next);
      setBudgets(Object.fromEntries(next.budget.filter((row) => row.budget != null).map((row) => [row.category, String(row.budget)])));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : saveErrorText(err));
    }
  }, [planId]);
  useEffect(() => { void load(); }, [load]);

  const save = async (body: Record<string, unknown>) => {
    setBusy(true);
    setError('');
    try {
      await api(`/api/plans/${planId}/juntos`, { method: 'PATCH', body: JSON.stringify(body) });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : saveErrorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={data ? data.name : 'Grupo'} onClose={onClose} busy={busy}>
      {error && <Notice tone="error">{error}</Notice>}
      {!data ? (
        <p className="py-6 text-center text-[14px] font-medium text-slate-500">Cargando…</p>
      ) : (
        <div className="space-y-5">
          <Section title="Tipo de grupo">
            {data.creator ? (
              <div className="flex flex-wrap gap-1.5">
                {CONTEXTS.map((item) => (
                  <button key={item.id} type="button" disabled={busy} onClick={() => void save({ context: item.id })} className={cn('h-8 rounded-full px-3 text-[13px] font-semibold', data.context === item.id ? 'bg-slate-950 text-white dark:bg-white dark:text-slate-950' : 'ring-1 ring-inset ring-slate-200 text-slate-600 dark:ring-white/15 dark:text-slate-300')}>{item.label}</button>
                ))}
              </div>
            ) : (
              <p className="text-[14px] font-semibold">{data.contextLabel}</p>
            )}
          </Section>

          <Section title="Cada persona">
            <ul className="divide-y divide-slate-100 dark:divide-white/[0.08]">
              {data.people.map((person) => (
                <li key={person.id} className="py-2.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-[15px] font-semibold">{person.me ? `${person.name} · tú` : person.name}</span>
                    <span className={cn('text-[15px] font-semibold tabular-nums', person.net > 0 ? 'text-[#16c784]' : person.net < 0 ? 'text-[#ea3943]' : '')}>{signedMoney(person.net)}</span>
                  </div>
                  <p className="text-[12px] font-medium text-slate-500">
                    Pagó {money(person.paid + person.contributed)} · su parte {money(person.share)}
                    {person.paidOut > 0 ? ` · ha devuelto ${money(person.paidOut)}` : ''}
                    {person.received > 0 ? ` · ha recibido ${money(person.received)}` : ''}
                    {person.pendingOut > 0 ? ` · pendiente de pagar ${money(person.pendingOut)}` : ''}
                    {person.pendingIn > 0 ? ` · pendiente de recibir ${money(person.pendingIn)}` : ''}
                  </p>
                </li>
              ))}
            </ul>
          </Section>

          <Section title="Pagos mínimos (propuesta)">
            {data.proposal.transfers.length ? (
              <div className="divide-y divide-slate-100 text-[14px] dark:divide-white/[0.08]">
                {data.proposal.transfers.map((row, index) => <Line key={index} label={`${row.from} → ${row.to}`} value={money(row.amount)} />)}
              </div>
            ) : (
              <p className="text-[14px] font-medium text-slate-500">Nadie debe nada.</p>
            )}
            <p className="mt-2 text-[12px] font-medium text-slate-500">
              Solo informativo: no cambia ningún pago.{data.proposal.preservesNets ? ' Deja a cada persona con su saldo exacto.' : ''}{data.proposal.currentOpen ? ` Ahora hay ${data.proposal.currentOpen} pago${data.proposal.currentOpen === 1 ? '' : 's'} abierto${data.proposal.currentOpen === 1 ? '' : 's'}.` : ''}
            </p>
          </Section>

          <Section title="Presupuesto compartido">
            <div className="divide-y divide-slate-100 text-[14px] dark:divide-white/[0.08]">
              {data.budget.map((row) => (
                <Line key={row.category} label={row.category} detail={`Confirmado ${money(row.confirmed)}${row.pending ? ` · pendiente ${money(row.pending)}` : ''}`} value={row.budget == null ? 'Sin límite' : row.over ? `Pasado ${money(-(row.left ?? 0))}` : `Quedan ${money(row.left)}`} valueClass={row.over ? 'text-[#ea3943]' : undefined} />
              ))}
            </div>
            {data.creator && (
              <div className="mt-3 grid gap-2">
                {CATEGORIES.map((category) => (
                  <label key={category} className="flex items-center justify-between gap-3 text-[14px] font-medium">
                    {category}
                    <input inputMode="decimal" value={budgets[category] || ''} onChange={(event) => setBudgets({ ...budgets, [category]: event.target.value })} placeholder="Sin límite" aria-label={`Presupuesto de ${category}`} className="w-28 rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-right tabular-nums dark:border-white/10 dark:bg-slate-900" />
                  </label>
                ))}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void save({ budgets: Object.entries(budgets).filter(([, value]) => Number(String(value).replace(',', '.')) > 0).map(([category, value]) => ({ category, amount: Number(String(value).replace(',', '.')) })) })}
                  className="justify-self-end rounded-full bg-slate-950 px-4 py-2 text-[14px] font-semibold text-white disabled:opacity-45 dark:bg-white dark:text-slate-950"
                >
                  Guardar presupuestos
                </button>
              </div>
            )}
          </Section>
        </div>
      )}
    </Modal>
  );
}
