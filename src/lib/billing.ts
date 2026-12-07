/**
 * MACROFASE 08 — Planes y suscripción en el cliente. El servidor decide el acceso (GET /api/billing/me); aquí solo se
 * lee y se presenta. Nunca se envía un importe ni un identificador de precio: solo plan e intervalo.
 */
import { amountFormat } from './format';
import { api } from './api';

export type Tier = 'free' | 'plus' | 'intelligence';
export type Interval = 'month' | 'year';
export type Access = { kind: 'included' } | { kind: 'limit'; quantity: number; unit: string } | { kind: 'not-included' };
export type FeatureStatus = 'available' | 'experimental' | 'disabled' | 'pending-license' | 'pending-legal';

export interface CatalogPlan {
  tier: Tier;
  label: string;
  tagline: string;
  prices: Partial<Record<Interval, { amountCents: number; currency: 'EUR' }>>;
  trialDays: number;
  ai: boolean;
}

export interface CatalogFeature {
  key: string;
  label: string;
  group: string;
  free: Access;
  plus: Access;
  intelligence: Access;
  status: FeatureStatus;
  note: string | null;
}

export interface Catalog {
  version: string;
  provisional: boolean;
  billing: 'off' | 'sandbox' | 'live';
  plans: CatalogPlan[];
  features: CatalogFeature[];
}

export type SubState = 'none' | 'trialing' | 'active' | 'past_due' | 'grace' | 'cancelled' | 'expired' | 'paused' | 'refunded' | 'revoked';

export interface EffectiveAccess {
  tier: Tier;
  basis: 'subscription' | 'internal' | 'beta' | 'complimentary' | 'promo' | 'free';
  status: SubState;
  until: string | null;
  renews: boolean;
}

export interface BillingMe {
  access: EffectiveAccess;
  subscription: null | {
    state: SubState;
    tier: Tier;
    interval: Interval | null;
    source: 'web' | 'apple' | 'google';
    periodEnd: string | null;
    trialEnd: string | null;
    cancelAtPeriodEnd: boolean;
    pendingTier: Tier | null;
    graceUntil: string | null;
    test: boolean;
  };
  grants: { kind: string; tier: Tier; until: string | null }[];
  features: Record<string, { allowed: boolean; included: boolean; reason: string; upgradeTo: Tier | null }>;
  billing: 'off' | 'sandbox' | 'live';
  enforce: 'off' | 'on';
  catalogVersion: string;
}

export interface Invoice {
  _id?: string;
  number: string;
  kind: 'charge' | 'refund';
  amountCents: number;
  currency: string;
  periodStart: string | null;
  periodEnd: string | null;
  at: string;
  test: boolean;
}

export interface CheckoutSummary {
  sessionId: string;
  tier: Tier;
  label: string;
  interval: Interval;
  amountCents: number;
  currency: string;
  trialDays: number;
  status: 'open' | 'completed' | 'declined' | 'cancelled' | 'expired';
  test: boolean;
  vatIncluded: boolean;
}

export const TIER_LABEL: Record<Tier, string> = { free: 'Free', plus: 'Plus', intelligence: 'Intelligence' };
export const TIER_ORDER: Tier[] = ['free', 'plus', 'intelligence'];

const EUROS = amountFormat({ style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const DAY = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });

/** «5,99 €» a partir de céntimos (precio final, IVA incluido). */
export function priceText(cents: number): string {
  if (cents === 0) return '0 €';
  return EUROS.format(cents / 100).replace(/\u00a0|\u202f/g, ' ');
}

export function dayText(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : DAY.format(date);
}

/** Precio anual expresado al mes y ahorro frente a pagar 12 meses. */
export function yearlyDeal(plan: CatalogPlan): { perMonth: string; saving: string } | null {
  const month = plan.prices.month?.amountCents;
  const year = plan.prices.year?.amountCents;
  if (!month || !year) return null;
  const saving = month * 12 - year;
  if (saving <= 0) return null;
  return { perMonth: priceText(Math.round(year / 12)), saving: priceText(saving) };
}

/** Una línea de estado, en palabras, para «Tu plan». */
export function statusLine(me: Pick<BillingMe, 'access' | 'subscription'>): string {
  const { access, subscription: sub } = me;
  if (access.basis === 'internal' && !access.until) return 'Acceso de creador: todo incluido, sin coste';
  if (access.basis !== 'subscription' && access.basis !== 'free') {
    const why = { internal: 'Acceso interno', beta: 'Acceso de beta', complimentary: 'Acceso de cortesía', promo: 'Acceso promocional' }[access.basis];
    return access.until ? `${why} hasta el ${dayText(access.until)}` : `${why}, sin fecha de fin`;
  }
  if (access.tier === 'free') {
    if (!sub) return 'Gratis, sin fecha de fin';
    if (sub.state === 'refunded') return 'Gratis · la suscripción se reembolsó';
    if (sub.state === 'revoked') return 'Gratis · el último cobro está en disputa';
    if (sub.state === 'paused') return 'Gratis · la suscripción está en pausa';
    return 'Gratis · la suscripción terminó';
  }
  switch (access.status) {
    case 'trialing':
      return access.renews ? `Prueba gratuita hasta el ${dayText(access.until)}; después se cobra` : `Prueba gratuita hasta el ${dayText(access.until)}; no se renovará`;
    case 'active':
      return sub?.pendingTier ? `Se renueva el ${dayText(access.until)} como ${TIER_LABEL[sub.pendingTier]}` : `Se renueva el ${dayText(access.until)}`;
    case 'cancelled':
      return `Cancelada: lo tienes hasta el ${dayText(access.until)}`;
    case 'past_due':
    case 'grace':
      return `No se ha podido cobrar. Lo conservas hasta el ${dayText(access.until)} mientras se reintenta`;
    default:
      return '';
  }
}

/** Funcionalidades agrupadas para el comparador, en el orden del catálogo. Lo deshabilitado no se anuncia. */
export function featureGroups(catalog: Pick<Catalog, 'features'>): { group: string; rows: CatalogFeature[] }[] {
  const groups = new Map<string, CatalogFeature[]>();
  for (const row of catalog.features) {
    if (row.status === 'disabled') continue;
    if (!groups.has(row.group)) groups.set(row.group, []);
    groups.get(row.group)!.push(row);
  }
  return [...groups.entries()].map(([group, rows]) => ({ group, rows }));
}

/** Lo que gana un plan respecto al anterior (para las tarjetas del comparador). */
export function highlights(catalog: Pick<Catalog, 'features'>, tier: Tier, limit = 5): string[] {
  const previous = tier === 'intelligence' ? 'plus' : tier === 'plus' ? 'free' : null;
  return catalog.features
    .filter((row) => row.status !== 'disabled' && row.status !== 'experimental')
    .filter((row) => row[tier].kind === 'included' && (!previous || row[previous].kind !== 'included'))
    .slice(0, limit)
    .map((row) => row.label);
}

export function accessText(access: Access): string {
  if (access.kind === 'included') return 'Incluido';
  if (access.kind === 'limit') return `${access.quantity} ${access.unit}`;
  return '—';
}

export const STATUS_NOTE: Partial<Record<FeatureStatus, string>> = {
  experimental: 'Experimental',
  'pending-license': 'Pendiente de licencia',
  'pending-legal': 'Pendiente de revisión',
};

// ── Llamadas ────────────────────────────────────────────────────────────────────────────────────────
export const billingCatalog = async (): Promise<Catalog> => {
  const data = await api<Catalog>('/api/billing/catalog');
  if (!Array.isArray(data?.plans) || !Array.isArray(data?.features)) throw new Error('Los planes todavía no están disponibles.');
  return data;
};
/** Si el servidor aún no conoce los planes (versión anterior) o contesta otra cosa, es un error, no un plan vacío. */
export const billingMe = async (): Promise<BillingMe> => {
  const data = await api<BillingMe>('/api/billing/me');
  if (!data?.access?.tier) throw new Error('Los planes todavía no están disponibles.');
  return data;
};
export const billingInvoices = () => api<{ invoices: Invoice[] }>('/api/billing/invoices');
export const startCheckout = (tier: Exclude<Tier, 'free'>, interval: Interval) =>
  api<{ sessionId: string; url: string; test: boolean }>('/api/billing/checkout', { method: 'POST', body: JSON.stringify({ tier, interval }) });
export const checkoutSummary = (id: string) => api<CheckoutSummary>(`/api/billing/checkout/${encodeURIComponent(id)}`);
export const sandboxResult = (id: string, result: 'success' | 'decline' | 'cancel') =>
  api<{ status: string }>(`/api/billing/sandbox/checkout/${encodeURIComponent(id)}`, { method: 'POST', body: JSON.stringify({ result }) });
export const cancelRenewal = () => api<{ ok: true; until: string | null }>('/api/billing/cancel', { method: 'POST' });
export const resumeRenewal = () => api<{ ok: true }>('/api/billing/resume', { method: 'POST' });
export const changePlan = (tier: Exclude<Tier, 'free'>, interval: Interval) =>
  api<{ ok: true; tier: Tier; pendingTier: Tier | null; periodEnd: string | null }>('/api/billing/change', { method: 'POST', body: JSON.stringify({ tier, interval }) });
export const simulate = (kind: string) => api<unknown>('/api/billing/sandbox/simulate', { method: 'POST', body: JSON.stringify({ kind }) });

/** Aviso contextual (G.4): el servidor contestó 403 feature_locked. Lo escucha components/commerce/Paywall. */
export interface LockedDetail { feature: string; upgradeTo: Tier | null }
export const PAYWALL_EVENT = 'pat-paywall';
export const OPEN_PLANS_EVENT = 'pat-plans';
/** Abre el comparador desde cualquier sitio: si Ajustes aún no está montado, lo abre al montarse. */
export function openPlans(): void {
  try { sessionStorage.setItem('pat_open_plans', '1'); } catch { /* sin almacenamiento: solo el evento */ }
  window.dispatchEvent(new Event(OPEN_PLANS_EVENT));
}

export function takeOpenPlans(): boolean {
  try {
    const pending = sessionStorage.getItem('pat_open_plans') === '1';
    sessionStorage.removeItem('pat_open_plans');
    return pending;
  } catch {
    return false;
  }
}
