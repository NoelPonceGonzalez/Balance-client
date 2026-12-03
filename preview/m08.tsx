/**
 * Banco de la MACROFASE 08: pantallas comerciales con respuestas SINTÉTICAS (sin servidor). Solo para revisar el
 * diseño (Fable) y para las capturas; no forma parte del build.
 *   ?screen=settings|plan|compare|checkout|help|contact|onboarding|paywall|login|demo  ·  ?state=free|trial|active|cancelled|pastdue|beta
 *   ?theme=dark
 */
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../src/index.css';
import { Settings } from '@/views/Settings';
import { LoginView } from '@/views/Login';
import { SubscriptionSheet } from '@/components/commerce/SubscriptionSheet';
import { SandboxCheckout } from '@/components/commerce/SandboxCheckout';
import { HelpSheet } from '@/components/commerce/HelpSheet';
import { Onboarding } from '@/components/commerce/Onboarding';
import { Paywall } from '@/components/commerce/Paywall';
import { DemoBanner } from '@/components/commerce/DemoBanner';
import type { User } from '@/lib/types';

const params = new URLSearchParams(location.search);
if (params.get('theme') === 'dark') document.documentElement.classList.add('dark');
const screen = params.get('screen') || 'settings';
const state = params.get('state') || 'free';

const IN = { kind: 'included' };
const NO = { kind: 'not-included' };
const all = { free: IN, plus: IN, intelligence: IN };
const plusUp = { free: NO, plus: IN, intelligence: IN };
const aiOnly = { free: NO, plus: NO, intelligence: IN };
const catalog = {
  version: '2026-12-03.1', provisional: true, billing: 'sandbox',
  plans: [
    { tier: 'free', label: 'Balance Free', tagline: 'Tu dinero ordenado, sin pagar.', prices: { month: { amountCents: 0, currency: 'EUR' } }, trialDays: 0, ai: false },
    { tier: 'plus', label: 'Balance Plus', tagline: 'Informes, análisis y automatización.', prices: { month: { amountCents: 599, currency: 'EUR' }, year: { amountCents: 5990, currency: 'EUR' } }, trialDays: 14, ai: false },
    { tier: 'intelligence', label: 'Balance Intelligence', tagline: 'Todo Plus y un asistente que entiende tus cifras.', prices: { month: { amountCents: 1199, currency: 'EUR' }, year: { amountCents: 11990, currency: 'EUR' } }, trialDays: 7, ai: true },
  ],
  features: [
    { key: 'core.accounts', label: 'Cuentas, saldos y carteras', group: 'Tu dinero', ...all, status: 'available', note: null },
    { key: 'core.movements', label: 'Movimientos, entrada rápida y transferencias', group: 'Tu dinero', ...all, status: 'available', note: null },
    { key: 'core.import-csv', label: 'Importar extractos CSV con revisión', group: 'Tu dinero', ...all, status: 'available', note: null },
    { key: 'core.investments', label: 'Seguimiento de inversiones (coste, resultado, XIRR)', group: 'Inversiones', ...all, status: 'available', note: null },
    { key: 'core.market', label: 'Mercado y cotizaciones', group: 'Inversiones', ...all, status: 'pending-license', note: 'Las fuentes de datos actuales no tienen licencia comercial confirmada (B045).' },
    { key: 'core.alerts', label: 'Avisos de precio, de planes y de movimientos', group: 'Inversiones', ...all, status: 'available', note: 'Avisos tradicionales: gratuitos, rápidos y personalizados. No son una función de pago.' },
    { key: 'core.shared-plans', label: 'Planes y gastos compartidos', group: 'Planes', ...all, status: 'available', note: null },
    { key: 'core.export', label: 'Exportar todos tus datos', group: 'Datos y seguridad', ...all, status: 'available', note: 'Nunca se restringe, tampoco tras dejar de pagar.' },
    { key: 'reports.advanced', label: 'Informes semanales, anuales y de cartera (PDF y Excel)', group: 'Informes y fiscalidad', ...plusUp, status: 'available', note: null },
    { key: 'tax.advanced', label: 'Informe para la Renta en PDF y Excel', group: 'Informes y fiscalidad', ...plusUp, status: 'pending-legal', note: null },
    { key: 'investments.analysis', label: 'Rentabilidad por tiempo (TWR), volatilidad y caída máxima', group: 'Inversiones', ...plusUp, status: 'available', note: null },
    { key: 'planning.simulations', label: 'Simulaciones de objetivos', group: 'Planes', ...plusUp, status: 'available', note: null },
    { key: 'automation', label: 'Suscripciones, pagos repetidos, patrones y anomalías', group: 'Automatización', ...plusUp, status: 'available', note: null },
    { key: 'ai.assistant', label: 'Asistente financiero', group: 'Inteligencia', ...aiOnly, status: 'available', note: null },
    { key: 'ai.smart-notices', label: 'Avisos inteligentes redactados con IA', group: 'Inteligencia', ...aiOnly, status: 'available', note: null },
    { key: 'ai.summaries', label: 'Informes y resúmenes enriquecidos con IA', group: 'Inteligencia', ...aiOnly, status: 'available', note: null },
    { key: 'ai.capture', label: 'Captura avanzada con IA', group: 'Inteligencia', ...aiOnly, status: 'disabled', note: null },
  ],
};

const end = '2027-01-03T10:00:00Z';
const sub = (extra: Record<string, unknown>) => ({ state: 'active', tier: 'intelligence', interval: 'year', source: 'web', periodEnd: end, trialEnd: null, cancelAtPeriodEnd: false, pendingTier: null, graceUntil: null, test: true, ...extra });
const ME: Record<string, unknown> = {
  free: { access: { tier: 'free', basis: 'free', status: 'none', until: null, renews: false }, subscription: null },
  trial: { access: { tier: 'plus', basis: 'subscription', status: 'trialing', until: '2026-12-17T10:00:00Z', renews: true }, subscription: sub({ state: 'trialing', tier: 'plus', interval: 'month', trialEnd: '2026-12-17T10:00:00Z' }) },
  active: { access: { tier: 'intelligence', basis: 'subscription', status: 'active', until: end, renews: true }, subscription: sub({}) },
  cancelled: { access: { tier: 'intelligence', basis: 'subscription', status: 'cancelled', until: end, renews: false }, subscription: sub({ state: 'cancelled', cancelAtPeriodEnd: true }) },
  pastdue: { access: { tier: 'plus', basis: 'subscription', status: 'past_due', until: '2026-12-10T10:00:00Z', renews: true }, subscription: sub({ state: 'past_due', tier: 'plus', interval: 'month', graceUntil: '2026-12-10T10:00:00Z' }) },
  beta: { access: { tier: 'intelligence', basis: 'beta', status: 'none', until: '2027-03-01T00:00:00Z', renews: false }, subscription: null },
};

function respond(path: string, method: string): unknown {
  const route = new URL(path, 'http://m08.local').pathname;
  if (route === '/api/billing/catalog') return catalog;
  if (route === '/api/billing/me') return { ...(ME[state] as object), grants: [], features: {}, billing: 'sandbox', enforce: 'off', catalogVersion: catalog.version };
  if (route === '/api/billing/invoices') return { invoices: state === 'active' || state === 'cancelled' ? [{ number: 'PRUEBA-202612-1A2B3C', kind: 'charge', amountCents: 11990, currency: 'EUR', periodStart: '2026-01-03T10:00:00Z', periodEnd: end, at: '2026-12-03T10:00:00Z', test: true }] : [] };
  if (route.startsWith('/api/billing/checkout/')) return { sessionId: 'a1b2c3d4e5f6a7b8c9d0e1f2', tier: 'plus', label: 'Balance Plus', interval: 'year', amountCents: 5990, currency: 'EUR', trialDays: 14, status: 'open', test: true, vatIncluded: true };
  if (route === '/api/ai/plan') return { plan: 'intelligence', quota: { dayUsedPct: 12, monthUsedPct: 34, runsLeft: 48, runsPerDay: 60 }, renews: end };
  if (route === '/api/product/onboarding') return { goals: [], step: 'goals', firstStep: null, show: true };
  if (route === '/api/product/preferences') return { analytics: null, mode: 'opt-in' };
  if (route === '/api/support/tickets') return { tickets: [{ _id: 't1', category: 'error', subject: 'La importación no reconoce la fecha', body: 'Al importar el CSV de mi banco, la columna de fecha sale vacía.', status: 'answered', replies: [{ from: 'support', body: 'Gracias. Ya se reconoce el formato día/mes/año; vuelve a probar.', at: '2026-12-02T10:00:00Z' }], createdAt: '2026-12-01T10:00:00Z', updatedAt: '2026-12-02T10:00:00Z' }] };
  if (route === '/api/market/csfloat') return { connected: false };
  if (route === '/api/movements/count') return { count: 312 };
  if (method !== 'GET') return { ok: true };
  return {};
}

window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const path = typeof input === 'string' ? input : input instanceof URL ? input.pathname + input.search : input.url;
  await new Promise((resolve) => setTimeout(resolve, 30));
  return new Response(JSON.stringify(respond(path, (init?.method || 'GET').toUpperCase())), { status: 200, headers: { 'Content-Type': 'application/json' } });
};
localStorage.setItem('pat_token', 'banco');

const user: User = { id: 'banco', name: 'Ana', username: 'ana', email: 'ana@ejemplo.test', theme: 'system', timezone: 'Europe/Madrid', emailVerified: false };

function Bench() {
  const [, force] = useState(0);
  useEffect(() => {
    if (screen === 'paywall') window.setTimeout(() => window.dispatchEvent(new CustomEvent('pat-paywall', { detail: { feature: 'automation', upgradeTo: 'plus' } })), 300);
  }, []);
  if (screen === 'login') return <LoginView onLogin={() => force((n) => n + 1)} />;
  return (
    <div className="app-scroll min-h-dvh bg-[#f7f7f5] px-4 pb-10 pt-6 text-slate-900 dark:bg-black dark:text-white">
      {screen === 'demo' && <DemoBanner />}
      <Settings user={user} heroMs={5000} onHero={() => {}} onUser={() => {}} onLogout={() => {}} />
      {screen === 'plan' && <SubscriptionSheet onClose={() => {}} />}
      {screen === 'compare' && <SubscriptionSheet start="compare" onClose={() => {}} />}
      {screen === 'checkout' && <SandboxCheckout session="a1b2c3d4e5f6a7b8c9d0e1f2" onDone={() => {}} />}
      {screen === 'help' && <HelpSheet onClose={() => {}} />}
      {screen === 'contact' && <HelpSheet start="contact" onClose={() => {}} />}
      {screen === 'onboarding' && <Onboarding onPick={() => {}} />}
      <Paywall onPlans={() => {}} />
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<Bench />);
