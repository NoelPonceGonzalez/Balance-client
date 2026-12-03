/**
 * MACROFASE 08 (E.4) — Respuestas del modo de ejemplo. Reutiliza los datos SINTÉTICOS de la vista previa
 * (preview/fixtures*): importes y precios inventados y fijos, nunca datos de nadie. Se carga solo al entrar en el
 * modo de ejemplo (import dinámico), así no pesa en la app normal. Solo lectura: toda escritura se rechaza.
 */
import { previewResponseB } from '../../preview/fixtures-b';
import { previewResponseC } from '../../preview/fixtures-c';
import { previewResponseD } from '../../preview/fixtures-d';
import { DEMO_USER } from '@/lib/demo';

const FREE_ME = {
  access: { tier: 'free', basis: 'free', status: 'none', until: null, renews: false },
  subscription: null,
  grants: [],
  features: {},
  billing: 'off',
  enforce: 'off',
  catalogVersion: '',
};

function own(route: string): unknown | undefined {
  if (route === '/api/auth/me') return { user: DEMO_USER };
  if (route === '/api/billing/me') return FREE_ME;
  if (route === '/api/billing/invoices') return { invoices: [] };
  if (route === '/api/product/onboarding') return { goals: [], step: 'done', firstStep: null, show: false };
  if (route === '/api/support/tickets') return { tickets: [] };
  if (route === '/api/market/csfloat') return { connected: false };
  return undefined;
}

/** Solo lecturas: las escrituras las rechaza api() antes de llegar aquí. */
export async function demoResponse<T>(path: string): Promise<T> {
  const route = new URL(path, 'http://demo.local').pathname;
  // Un pequeño retraso para que la app se comporte como con un servidor real.
  await new Promise((resolve) => setTimeout(resolve, 40));
  if (route === '/api/billing/catalog') {
    // El catálogo es público y no tiene datos de nadie: se pide de verdad para enseñar los planes reales.
    const response = await fetch(path).catch(() => null);
    if (response?.ok) return (await response.json()) as T;
  }
  const body = own(route) ?? previewResponseC(path) ?? previewResponseD(path, 'GET', {}) ?? previewResponseB(path, 'GET');
  return body as T;
}
