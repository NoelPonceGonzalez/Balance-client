import test from 'node:test';
import assert from 'node:assert/strict';
import { featureGroups, highlights, priceText, statusLine, yearlyDeal, type BillingMe, type Catalog } from './billing.ts';
import { demoActive } from './demo.ts';

const IN = { kind: 'included' as const };
const NO = { kind: 'not-included' as const };
const catalog: Catalog = {
  version: 't', provisional: true, billing: 'off',
  plans: [
    { tier: 'free', label: 'Balance Free', tagline: '', prices: { month: { amountCents: 0, currency: 'EUR' } }, trialDays: 0, ai: false },
    { tier: 'plus', label: 'Balance Plus', tagline: '', prices: { month: { amountCents: 599, currency: 'EUR' }, year: { amountCents: 5990, currency: 'EUR' } }, trialDays: 14, ai: false },
    { tier: 'intelligence', label: 'Balance Intelligence', tagline: '', prices: { month: { amountCents: 1199, currency: 'EUR' }, year: { amountCents: 11990, currency: 'EUR' } }, trialDays: 7, ai: true },
  ],
  features: [
    { key: 'core.movements', label: 'Movimientos', group: 'Tu dinero', free: IN, plus: IN, intelligence: IN, status: 'available', note: null },
    { key: 'automation', label: 'Automatización', group: 'Automatización', free: NO, plus: IN, intelligence: IN, status: 'available', note: null },
    { key: 'ai.assistant', label: 'Asistente', group: 'Inteligencia', free: NO, plus: NO, intelligence: IN, status: 'available', note: null },
    { key: 'ai.capture', label: 'Captura con IA', group: 'Inteligencia', free: NO, plus: NO, intelligence: IN, status: 'disabled', note: null },
  ],
};

test('M08: precios con separador y anual expresado al mes con su ahorro', () => {
  assert.equal(priceText(0), '0 €');
  assert.equal(priceText(599), '5,99 €');
  assert.equal(priceText(11990), '119,90 €');
  assert.equal(priceText(123456), '1.234,56 €');
  const deal = yearlyDeal(catalog.plans[1]);
  assert.deepEqual(deal, { perMonth: '4,99 €', saving: '11,98 €' });
  assert.equal(yearlyDeal(catalog.plans[0]), null);
});

test('M08: el comparador no anuncia lo deshabilitado y cada plan enseña lo que añade', () => {
  const groups = featureGroups(catalog);
  assert.ok(!groups.flatMap((g) => g.rows).some((row) => row.key === 'ai.capture'));
  assert.deepEqual(highlights(catalog, 'plus'), ['Automatización']);
  assert.deepEqual(highlights(catalog, 'intelligence'), ['Asistente']);
  assert.deepEqual(highlights(catalog, 'free'), ['Movimientos']);
});

const me = (access: Partial<BillingMe['access']>, subscription: BillingMe['subscription'] = null): Pick<BillingMe, 'access' | 'subscription'> => ({
  access: { tier: 'free', basis: 'free', status: 'none', until: null, renews: false, ...access },
  subscription,
});
const sub = (extra: Partial<NonNullable<BillingMe['subscription']>>): NonNullable<BillingMe['subscription']> => ({
  state: 'active', tier: 'plus', interval: 'month', source: 'web', periodEnd: '2027-01-03T10:00:00Z', trialEnd: null, cancelAtPeriodEnd: false, pendingTier: null, graceUntil: null, test: true, ...extra,
});

test('M08: el estado se explica en palabras (renovación, prueba, cancelación, cobro fallido, concesiones)', () => {
  assert.equal(statusLine(me({})), 'Gratis, sin fecha de fin');
  assert.match(statusLine(me({ tier: 'plus', basis: 'subscription', status: 'active', until: '2027-01-03T10:00:00Z', renews: true }, sub({}))), /^Se renueva el 3 de enero de 2027$/);
  assert.match(statusLine(me({ tier: 'plus', basis: 'subscription', status: 'trialing', until: '2026-12-17T10:00:00Z', renews: true }, sub({ state: 'trialing' }))), /^Prueba gratuita hasta el 17 de diciembre de 2026/);
  assert.match(statusLine(me({ tier: 'plus', basis: 'subscription', status: 'cancelled', until: '2027-01-03T10:00:00Z' }, sub({ state: 'cancelled', cancelAtPeriodEnd: true }))), /^Cancelada: lo tienes hasta/);
  assert.match(statusLine(me({ tier: 'plus', basis: 'subscription', status: 'past_due', until: '2027-01-10T10:00:00Z' }, sub({ state: 'past_due' }))), /^No se ha podido cobrar/);
  assert.equal(statusLine(me({ tier: 'intelligence', basis: 'internal', status: 'none', until: null })), 'Acceso de creador: todo incluido, sin coste');
  assert.match(statusLine(me({ tier: 'intelligence', basis: 'beta', status: 'none', until: '2027-02-01T00:00:00Z' })), /^Acceso de beta hasta/);
  assert.equal(statusLine(me({}, sub({ state: 'refunded' }))), 'Gratis · la suscripción se reembolsó');
  assert.match(statusLine(me({ tier: 'intelligence', basis: 'subscription', status: 'active', until: '2027-01-03T10:00:00Z', renews: true }, sub({ tier: 'intelligence', pendingTier: 'plus' }))), /como Plus$/);
});

test('M08: sin almacenamiento de sesión (pruebas, servidor) el modo de ejemplo está apagado', () => {
  assert.equal(demoActive(), false);
});
