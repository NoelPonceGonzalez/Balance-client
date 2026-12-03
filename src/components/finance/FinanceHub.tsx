/**
 * MACROFASE 03 (2.3) — Un solo acceso secundario desde el Resumen («Finanzas») en lugar de una píldora por función.
 * La hoja lista los apartados y abre cada uno encima; cerrar el apartado vuelve aquí. Sin consultas al abrir.
 */
import { useState, type ReactNode } from 'react';
import { CalendarDays, ChevronRight, FileText, FileUp, Repeat, Sparkles, Target, TrendingUp, Wallet, type LucideIcon } from 'lucide-react';
import { Modal } from '@/components/Modal';
import { WealthSheet } from '@/components/finance/WealthSheet';
import { InvestmentsSheet } from '@/components/finance/InvestmentsSheet';
import { FinanceSheet } from '@/components/finance/FinanceSheet';
import { PlanningSheet } from '@/components/finance/PlanningSheet';
import { ImportSheet } from '@/components/finance/ImportSheet';
import { IntelligenceSheet } from '@/components/intelligence/IntelligenceSheet';
import { AutomationSheet } from '@/components/automation/AutomationSheet';
import { ReportsSheet } from '@/components/reports/ReportsSheet';

export type HubEntry = 'wealth' | 'investments' | 'month' | 'planning' | 'import' | 'intelligence' | 'automation' | 'reports';

interface Entry {
  id: HubEntry;
  title: string;
  detail: string;
}

/** Orden: lo que tienes, lo que inviertes, el día a día. Los apartados nuevos se añaden aquí, no en el Resumen. */
export const HUB_ENTRIES: Entry[] = [
  { id: 'wealth', title: 'Patrimonio neto', detail: 'Activos, deudas, liquidez y bienes valorados' },
  { id: 'investments', title: 'Inversiones', detail: 'Resultado, rentabilidad y composición' },
  { id: 'month', title: 'Este mes', detail: 'Gastos, ingresos, presupuestos, fijos y calendario' },
  { id: 'planning', title: 'Objetivos', detail: 'Progreso real, fondo de emergencia, capacidad y simulador' },
  { id: 'import', title: 'Importar extracto', detail: 'CSV, Excel o PDF del banco, revisado antes de guardar' },
  // MACROFASE 04: la inteligencia vive aquí (no en el dock). Funciona también sin IA: resumen y simulaciones.
  { id: 'intelligence', title: 'Inteligencia', detail: 'Asistente, avisos inteligentes y análisis de cartera' },
  // MACROFASE 05: automatización e informes, también aquí (sin cambios en el dock). Funcionan sin IA.
  { id: 'automation', title: 'Automatización', detail: 'Suscripciones, pagos repetidos, patrones y reglas' },
  { id: 'reports', title: 'Informes', detail: 'Semanal, mensual, anual y de cartera; PDF y Excel' },
];

/**
 * M06.5 (I.5): el índice de Finanzas con la misma forma que el resto de Balance (icono, título, detalle) y en tres
 * bloques, para que lo añadido en M02–M05 se lea como una sola cosa y no como una lista de herramientas.
 */
const HUB_ICONS: Record<string, LucideIcon> = { wealth: Wallet, investments: TrendingUp, month: CalendarDays, planning: Target, import: FileUp, intelligence: Sparkles, automation: Repeat, reports: FileText };
const HUB_GROUPS: { title: string; ids: string[] }[] = [
  { title: 'Tu dinero', ids: ['wealth', 'investments', 'month', 'planning'] },
  { title: 'Añadir datos', ids: ['import'] },
  { title: 'Entender y ordenar', ids: ['intelligence', 'automation', 'reports'] },
];

export function FinanceHub({ hidden, countExtras, onClose, extra }: { hidden: boolean; countExtras: boolean; onClose: () => void; extra?: { entries: Entry[]; render: (id: string, close: () => void) => ReactNode } }) {
  const [open, setOpen] = useState<string | null>(null);
  const back = () => setOpen(null);
  const entries = [...HUB_ENTRIES, ...(extra?.entries || [])];
  return (
    <>
      <Modal title="Finanzas" onClose={onClose}>
        <div className="space-y-5">
          {[...HUB_GROUPS, { title: 'Más', ids: entries.filter((entry) => !HUB_GROUPS.some((group) => group.ids.includes(entry.id))).map((entry) => entry.id) }].filter((group) => group.ids.length > 0).map((group) => (
            <section key={group.title} aria-label={group.title}>
              <h3 className="px-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">{group.title}</h3>
              <ul className="mt-1 divide-y divide-slate-100 dark:divide-white/[0.08]">
                {group.ids.map((id) => entries.find((entry) => entry.id === id)).filter((entry): entry is Entry => Boolean(entry)).map((entry) => {
                  const Icon = HUB_ICONS[entry.id];
                  return (
                    <li key={entry.id}>
                      <button type="button" onClick={() => setOpen(entry.id)} className="-mx-1 flex w-[calc(100%+0.5rem)] items-center gap-3 rounded-2xl px-1 py-3 text-left transition-colors duration-150 active:bg-slate-50 dark:active:bg-white/[0.04]">
                        {Icon && <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-700 dark:bg-white/[0.08] dark:text-slate-200"><Icon size={17} strokeWidth={1.8} /></span>}
                        <span className="min-w-0 flex-1">
                          <span className="block text-[15px] font-semibold">{entry.title}</span>
                          <span className="mt-0.5 block text-[12px] font-medium leading-snug text-slate-500 dark:text-slate-400">{entry.detail}</span>
                        </span>
                        <ChevronRight size={16} aria-hidden className="shrink-0 text-slate-300 dark:text-slate-600" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      </Modal>
      {open === 'wealth' && <WealthSheet hidden={hidden} countExtras={countExtras} onClose={back} />}
      {open === 'investments' && <InvestmentsSheet hidden={hidden} onClose={back} />}
      {open === 'month' && <FinanceSheet hidden={hidden} onClose={back} />}
      {open === 'planning' && <PlanningSheet hidden={hidden} onClose={back} />}
      {open === 'import' && <ImportSheet hidden={hidden} onClose={back} />}
      {open === 'intelligence' && <IntelligenceSheet hidden={hidden} onClose={back} />}
      {open === 'automation' && <AutomationSheet hidden={hidden} onClose={back} />}
      {open === 'reports' && <ReportsSheet hidden={hidden} onClose={back} />}
      {open && !['wealth', 'investments', 'month', 'planning', 'import', 'intelligence', 'automation', 'reports'].includes(open) && extra?.render(open, back)}
    </>
  );
}
