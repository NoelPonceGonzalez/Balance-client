/**
 * MACROFASE 03 (2.3) — Un solo acceso secundario desde el Resumen («Finanzas») en lugar de una píldora por función.
 * La hoja lista los apartados y abre cada uno encima; cerrar el apartado vuelve aquí. Sin consultas al abrir.
 */
import { useState, type ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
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

export function FinanceHub({ hidden, countExtras, onClose, extra }: { hidden: boolean; countExtras: boolean; onClose: () => void; extra?: { entries: Entry[]; render: (id: string, close: () => void) => ReactNode } }) {
  const [open, setOpen] = useState<string | null>(null);
  const back = () => setOpen(null);
  const entries = [...HUB_ENTRIES, ...(extra?.entries || [])];
  return (
    <>
      <Modal title="Finanzas" onClose={onClose}>
        <ul className="divide-y divide-slate-100 dark:divide-white/[0.08]">
          {entries.map((entry) => (
            <li key={entry.id}>
              <button type="button" onClick={() => setOpen(entry.id)} className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-2xl px-2 py-3 text-left transition-colors duration-150 active:bg-slate-50 dark:active:bg-white/[0.04]">
                <span className="min-w-0 flex-1">
                  <span className="block text-[16px] font-semibold">{entry.title}</span>
                  <span className="mt-0.5 block text-[13px] font-medium text-slate-500 dark:text-slate-400">{entry.detail}</span>
                </span>
                <ChevronRight size={18} aria-hidden className="shrink-0 text-slate-300 dark:text-slate-600" />
              </button>
            </li>
          ))}
        </ul>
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
