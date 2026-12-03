/**
 * Banco M06.5.B (4): hojas reales de Finanzas con /api simulada (./fixtures-d.ts, datos sintéticos).
 * ?sheet=hub|wealth|investments|month|planning|import|together|tax · ?theme=dark · ?hidden=1 · ?empty=1 (sin datos)
 */
import { createRoot } from 'react-dom/client';
import '../src/index.css';
import '../src/polish.css';
import { FinanceHub } from '@/components/finance/FinanceHub';
import { WealthSheet } from '@/components/finance/WealthSheet';
import { InvestmentsSheet } from '@/components/finance/InvestmentsSheet';
import { FinanceSheet } from '@/components/finance/FinanceSheet';
import { PlanningSheet } from '@/components/finance/PlanningSheet';
import { ImportSheet } from '@/components/finance/ImportSheet';
import { TogetherSheet } from '@/components/TogetherSheet';
import { previewResponseC } from './fixtures-c';
import { previewResponseD } from './fixtures-d';

const params = new URLSearchParams(location.search);
if (params.get('theme') === 'dark') document.documentElement.classList.add('dark');
const hidden = params.get('hidden') === '1';
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
const writes: unknown[] = [];
Object.assign(window, { __writes: writes });
window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const path = typeof input === 'string' ? input : input instanceof URL ? input.pathname + input.search : input.url;
  const method = (init?.method || 'GET').toUpperCase();
  const body = init?.body ? JSON.parse(String(init.body)) : {};
  await new Promise((resolve) => setTimeout(resolve, Number(params.get('slow') || 60)));
  if (method !== 'GET') writes.push({ path, method, body });
  if (params.get('fail') && path.startsWith(params.get('fail') as string)) return json({ error: 'Sin conexión (simulado).' }, 503);
  const data = previewResponseD(path, method, body) ?? (method === 'GET' ? previewResponseC(path) : undefined);
  return data === undefined ? json({ ok: true, id: 'nuevo' }) : json(data);
};
localStorage.setItem('pat_token', 'preview');
const close = () => undefined;
const sheet = params.get('sheet') || 'hub';
createRoot(document.getElementById('root') as HTMLElement).render(
  sheet === 'wealth' ? <WealthSheet hidden={hidden} countExtras onClose={close} />
    : sheet === 'investments' ? <InvestmentsSheet hidden={hidden} onClose={close} />
      : sheet === 'month' ? <FinanceSheet hidden={hidden} onClose={close} />
        : sheet === 'planning' ? <PlanningSheet hidden={hidden} onClose={close} />
          : sheet === 'import' ? <ImportSheet hidden={hidden} onClose={close} />
            : sheet === 'together' ? <TogetherSheet planId="p-trip" onClose={close} />
              : <FinanceHub hidden={hidden} countExtras onClose={close} />,
);
