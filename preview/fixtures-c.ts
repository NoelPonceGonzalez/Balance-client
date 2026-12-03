/**
 * Datos SINTÉTICOS para Planes y Movimientos (Bloque C). Solo los usa preview/app.tsx.
 * ?moves=N fija cuántos movimientos sintéticos hay (50, 250, 1000, 5000…). Por defecto, 120.
 */
import { dashboard } from './fixtures';

const TODAY = dashboard.today;
const round2 = (value: number) => Math.round(value * 100) / 100;
function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function dayOffset(days: number, from = TODAY): string {
  const date = new Date(`${from}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export const accounts = [
  { _id: 'acc-bank', name: 'Cuenta nómina', platform: 'BBVA', kind: 'bank', tracking: 'balance', currency: 'EUR', balance: 6_318.77, eurPerUnit: 1, notes: '', publicAddress: '', archived: false, balanceUpdatedAt: `${TODAY}T08:00:00Z` },
  { _id: 'acc-tr', name: 'Trade Republic', platform: 'Trade Republic', kind: 'broker', tracking: 'positions', currency: 'EUR', balance: 1_840.12, eurPerUnit: 1, notes: '', publicAddress: '', archived: false, balanceUpdatedAt: `${TODAY}T09:00:00Z` },
  { _id: 'acc-okx', name: 'OKX', platform: 'OKX', kind: 'exchange', tracking: 'positions', currency: 'EUR', balance: 212.4, eurPerUnit: 1, notes: '', publicAddress: '', archived: false },
  { _id: 'acc-cash', name: 'Efectivo', platform: 'Efectivo', kind: 'cash', tracking: 'balance', currency: 'EUR', balance: 240, eurPerUnit: 1, notes: '', publicAddress: '', archived: false },
];

/** Previsión mensual simple: saldo que sube con el ahorro y algunos gastos previstos. */
function forecastFor(opening: number, monthly: number, months: number, target: number, startOffset: number) {
  const out = [];
  let balance = opening;
  const start = new Date(`${dayOffset(startOffset)}T12:00:00Z`);
  for (let m = 0; m < months; m += 1) {
    const date = new Date(start);
    date.setUTCMonth(date.getUTCMonth() + m);
    const month = date.toISOString().slice(0, 7);
    const lines = [{ label: 'Saldo inicial', tone: 'plain', amount: null, balance: round2(balance), day: `${month}-01` }];
    balance += monthly;
    lines.push({ label: 'Ahorro del mes', tone: 'in', amount: monthly, balance: round2(balance), day: `${month}-05`, markKey: `save-${month}`, paid: month <= TODAY.slice(0, 7) } as never);
    if (m % 3 === 2) {
      balance -= 180;
      lines.push({ label: 'Seguro del coche', tone: 'out', amount: -180, balance: round2(balance), day: `${month}-15`, markKey: `ins-${month}`, paid: month < TODAY.slice(0, 7) } as never);
    }
    out.push({ month, title: date.toLocaleDateString('es-ES', { month: 'long', year: 'numeric' }), lines });
  }
  return {
    plannedToday: round2(balance), plannedWithExpectedToday: round2(balance), today: TODAY, realBalance: null, deviationEur: 0, compliancePct: 100,
    onTrack: true, estimatedDate: monthly > 0 ? dayOffset(Math.round(((target - opening) / monthly) * 30.4) + startOffset) : null, extraMonthlyToRecover: null, gapAtTarget: 0,
    series: [], months: out, scenarios: [], notes: [],
  };
}

function plan(id: string, name: string, kind: string, opening: number, monthly: number, target: number, startOffset: number, targetOffset: number, linked: string[]) {
  return {
    _id: id, name, kind, openingBalance: opening, startDate: dayOffset(startOffset), targetAmount: target, targetDate: dayOffset(targetOffset), monthlySavings: monthly,
    linkedAccountIds: linked, manualRealBalance: null, recurring: [{ name: 'Seguro del coche', amount: 180, dayOfMonth: 15, direction: 'out' }], plannedExpenses: [], incomes: [], scenarios: [],
  };
}

/**
 * M06.5: planes compartidos sintéticos. «Viaje a Italia» reproduce la referencia aprobada (4 personas, 12 gastos,
 * 1.240 €, a partes iguales). Los demás cubren estados: dos personas en paz, grupo grande con repartos desiguales,
 * sin gastos, y uno ya liquidado. Los importes de `split` son los que daría el servidor; el cliente solo los dibuja.
 */
const member = (userId: string, name: string, contributed = 0) => ({ userId, name, color: '#888888', contributed });
const tripBase = { kind: 'gastos', openingBalance: 0, startDate: dayOffset(-20), targetAmount: 0, targetDate: dayOffset(40), monthlySavings: 0, linkedAccountIds: [], manualRealBalance: null, recurring: [], plannedExpenses: [], incomes: [], scenarios: [], settlements: [], tripActivity: [] };
const italyPaid: [string, string, number][] = [
  ['Vuelos', 'preview', 240], ['Apartamento en Roma', 'preview', 180], ['Coche de alquiler', 'u-marcos', 190], ['Cena en Trastevere', 'u-marcos', 150],
  ['Entradas al Coliseo', 'u-lucia', 120], ['Tren a Florencia', 'u-lucia', 90], ['Supermercado', 'u-lucia', 70], ['Gasolina', 'u-pablo', 60],
  ['Heladería', 'u-pablo', 30], ['Museos Vaticanos', 'u-pablo', 70], ['Taxi al aeropuerto', 'preview', 22], ['Pizza de despedida', 'preview', 18],
];
const trip = {
  ...tripBase, _id: 'p-trip', name: 'Viaje a Italia', joinCode: 'ITA42', tripStatus: 'active',
  members: [member('preview', 'Tú'), member('u-marcos', 'Marcos'), member('u-lucia', 'Lucía'), member('u-pablo', 'Pablo')],
  tripExpenses: italyPaid.map(([name, paidBy, amount], index) => ({ _id: `e${index + 1}`, name, amount, paidBy, date: dayOffset(-12 + index), charge: index >= 10 ? 'pending' : paidBy === 'preview' ? 'done' : 'none', splitAmong: [] })),
};
const person = (id: string, name: string, spent: number, share: number, contributed = 0) => ({ id, name, color: '#888888', contributed, spent, share, net: Math.round((spent + contributed - share) * 100) / 100 });
const tripSplit = {
  totalSpent: 1240,
  people: [person('preview', 'Tú', 460, 310), person('u-marcos', 'Marcos', 340, 310), person('u-lucia', 'Lucía', 280, 310), person('u-pablo', 'Pablo', 160, 310)],
  transfers: [{ fromId: 'u-pablo', from: 'Pablo', toId: 'preview', to: 'Tú', amount: 150 }, { fromId: 'u-lucia', from: 'Lucía', toId: 'u-marcos', to: 'Marcos', amount: 30 }],
};
const duo = { ...tripBase, _id: 'p-duo', name: 'Casa con Ana', joinCode: 'CASA7', tripStatus: 'active', members: [member('preview', 'Tú'), member('u-ana', 'Ana')], tripExpenses: [{ _id: 'd1', name: 'Luz', amount: 84, paidBy: 'preview', date: dayOffset(-5), charge: 'done', splitAmong: [] }, { _id: 'd2', name: 'Internet', amount: 84, paidBy: 'u-ana', date: dayOffset(-4), charge: 'none', splitAmong: [] }] };
const duoSplit = { totalSpent: 168, people: [person('preview', 'Tú', 84, 84), person('u-ana', 'Ana', 84, 84)], transfers: [] };
const bigNames = ['Tú', 'Maximiliano Fernández de Córdoba', 'Bea', 'Chema', 'Dani', 'Eva', 'Fran', 'Gema', 'Hugo'];
const bigPaid = [0, 620.5, 180, 0, 95.25, 310, 0, 44.75, 249.5];
const bigShare = [210.4, 150, 190, 166.7, 166.7, 166.7, 150, 149.75, 149.75];
const big = { ...tripBase, _id: 'p-big', name: 'Despedida de soltero de Maximiliano en Lisboa', joinCode: 'DESP9', tripStatus: 'active', members: bigNames.map((name, i) => member(i === 0 ? 'preview' : `u-b${i}`, name)), tripExpenses: Array.from({ length: 23 }, (_, i) => ({ _id: `b${i}`, name: `Gasto ${i + 1}`, amount: 65.22, paidBy: `u-b${(i % 8) + 1}`, date: dayOffset(-i), charge: 'none', splitMode: i % 3 === 0 ? 'percent' : 'equal', splitAmong: [] })) };
const bigPeople = bigNames.map((name, i) => person(i === 0 ? 'preview' : `u-b${i}`, name, bigPaid[i], bigShare[i]));
const bigSplit = { totalSpent: 1500, people: bigPeople, transfers: [{ fromId: 'preview', from: 'Tú', toId: 'u-b1', to: 'Maximiliano Fernández de Córdoba', amount: 210.4 }] };
const empty = { ...tripBase, _id: 'p-empty', name: 'Cumple de Sara', joinCode: 'SARA1', tripStatus: 'active', members: [member('preview', 'Tú'), member('u-ana', 'Ana'), member('u-leo', 'Leo')], tripExpenses: [] };
const emptySplit = { totalSpent: 0, people: [person('preview', 'Tú', 0, 0), person('u-ana', 'Ana', 0, 0), person('u-leo', 'Leo', 0, 0)], transfers: [] };
const settled = { ...tripBase, _id: 'p-done', name: 'Escapada a Oporto', joinCode: 'OPO33', tripStatus: 'done', members: [member('preview', 'Tú'), member('u-ana', 'Ana'), member('u-leo', 'Leo')], tripExpenses: [{ _id: 's1', name: 'Hotel', amount: 300, paidBy: 'u-ana', date: dayOffset(-60), charge: 'none', splitAmong: [] }], settlements: [{ _id: 'st1', fromId: 'preview', toId: 'u-ana', amount: 100, status: 'confirmed' }, { _id: 'st2', fromId: 'u-leo', toId: 'u-ana', amount: 100, status: 'confirmed' }] };
const settledSplit = { totalSpent: 300, people: [person('preview', 'Tú', 0, 100), person('u-ana', 'Ana', 300, 100), person('u-leo', 'Leo', 0, 100)], transfers: [] };
// M06.5.B (2): repartos a medida (importes y porcentajes) y una liquidación a medias (confirmado, indicado, pendiente y rechazado).
const custom = { ...tripBase, _id: 'p-custom', name: 'Regalo de boda', joinCode: 'BODA5', tripStatus: 'active', members: [member('preview', 'Tú'), member('u-ana', 'Ana'), member('u-leo', 'Leo')], tripExpenses: [
  { _id: 'c1', name: 'Vajilla', amount: 300, paidBy: 'u-ana', date: dayOffset(-9), charge: 'none', splitAmong: [], splitMode: 'amounts', shares: [{ userId: 'preview', amount: 150 }, { userId: 'u-ana', amount: 100 }, { userId: 'u-leo', amount: 50 }] },
  { _id: 'c2', name: 'Flores', amount: 80, paidBy: 'preview', date: dayOffset(-7), charge: 'pending', splitAmong: [], splitMode: 'percent', shares: [{ userId: 'preview', amount: 40, percent: 50 }, { userId: 'u-ana', amount: 24, percent: 30 }, { userId: 'u-leo', amount: 16, percent: 20 }] },
  { _id: 'c3', name: 'Tarjeta', amount: 6, paidBy: 'u-leo', date: dayOffset(-6), charge: 'none', splitAmong: ['u-ana', 'u-leo'] },
] };
const customSplit = { totalSpent: 386, people: [person('preview', 'Tú', 80, 190), person('u-ana', 'Ana', 300, 127), person('u-leo', 'Leo', 6, 69)], transfers: [{ fromId: 'preview', from: 'Tú', toId: 'u-ana', to: 'Ana', amount: 110 }, { fromId: 'u-leo', from: 'Leo', toId: 'u-ana', to: 'Ana', amount: 63 }] };
const settling = { ...tripBase, _id: 'p-settling', name: 'Casa rural', joinCode: 'RURAL', tripStatus: 'settling', members: [member('preview', 'Tú'), member('u-ana', 'Ana'), member('u-leo', 'Leo'), member('u-marcos', 'Marcos'), member('u-nora', 'Nora')], tripExpenses: [
  { _id: 'r1', name: 'Alquiler de la casa', amount: 900, paidBy: 'preview', date: dayOffset(-30), charge: 'done', splitAmong: [] },
  { _id: 'r2', name: 'Compra', amount: 250, paidBy: 'u-nora', date: dayOffset(-29), charge: 'none', splitAmong: [] },
], settlements: [
  { _id: 'st1', fromId: 'u-ana', toId: 'preview', amount: 230, status: 'confirmed' },
  { _id: 'st2', fromId: 'u-leo', toId: 'preview', amount: 230, status: 'awaiting_confirmation' },
  { _id: 'st3', fromId: 'u-marcos', toId: 'preview', amount: 210, status: 'pending' },
  { _id: 'st4', fromId: 'u-marcos', toId: 'u-nora', amount: 20, status: 'disputed' },
] };
const settlingSplit = { totalSpent: 1150, people: [person('preview', 'Tú', 900, 230), person('u-ana', 'Ana', 0, 230), person('u-leo', 'Leo', 0, 230), person('u-marcos', 'Marcos', 0, 230), person('u-nora', 'Nora', 250, 230)], transfers: [] };

export const plans = [
  { plan: plan('p-emerg', 'Fondo de emergencia', 'liquidez', 3_200, 250, 10_000, -300, 520, ['acc-bank']), forecast: forecastFor(3_200, 250, 28, 10_000, -300) },
  { plan: plan('p-casa', 'Entrada del piso', 'patrimonio', 12_400, 600, 40_000, -420, 1_200, ['acc-tr']), forecast: forecastFor(12_400, 600, 40, 40_000, -420) },
  { plan: plan('p-moto', 'Moto', 'liquidez', 1_000, 300, 4_000, -400, -10, ['acc-bank']), forecast: forecastFor(1_000, 300, 12, 4_000, -400) },
  { plan: trip, forecast: forecastFor(0, 0, 1, 0, 0), split: tripSplit },
  ...(typeof location !== 'undefined' && new URLSearchParams(location.search).get('trips') === 'all' ? [
    { plan: duo, forecast: forecastFor(0, 0, 1, 0, 0), split: duoSplit },
    { plan: big, forecast: forecastFor(0, 0, 1, 0, 0), split: bigSplit },
    { plan: empty, forecast: forecastFor(0, 0, 1, 0, 0), split: emptySplit },
    { plan: settled, forecast: forecastFor(0, 0, 1, 0, 0), split: settledSplit },
    { plan: custom, forecast: forecastFor(0, 0, 1, 0, 0), split: customSplit },
    { plan: settling, forecast: forecastFor(0, 0, 1, 0, 0), split: settlingSplit },
  ] : []),
  // Bloque E: plan de tandas sintético (para probar su vuelo lista→detalle).
  { plan: { ...plan('p-tandas', 'Tandas de Bitcoin', 'inversion', 0, 0, 3_000, -90, 120, []), buys: [
    { _id: 'b1', asset: 'bitcoin', amount: 500, date: dayOffset(-60), done: true, doneAt: dayOffset(-60), priceEur: 58_000, quantity: 0.0086, spent: 500 },
    { _id: 'b2', asset: 'bitcoin', amount: 500, date: dayOffset(-30), done: true, doneAt: dayOffset(-30), priceEur: 61_000, quantity: 0.0082, spent: 500 },
    { _id: 'b3', asset: 'bitcoin', amount: 500, date: dayOffset(5), done: false },
  ] }, forecast: forecastFor(0, 0, 1, 3_000, -90) },
];

const TITLES = ['Mercadona', 'Nómina', 'Alquiler', 'Netflix', 'Gasolina', 'Café', 'Compra MSCI World', 'Bizum Ana', 'Farmacia', 'Amazon', 'Luz', 'Gimnasio', 'Restaurante', 'Transferencia a OKX'];
const TYPES = ['expense', 'income', 'expense', 'expense', 'expense', 'expense', 'buy', 'income', 'expense', 'expense', 'expense', 'expense', 'expense', 'transfer'];

export function movements(count: number) {
  const rand = random(4242 + count);
  const out = [];
  for (let i = 0; i < count; i += 1) {
    const k = Math.floor(rand() * TITLES.length);
    const type = TYPES[k];
    const date = dayOffset(-Math.floor((i / Math.max(1, count)) * Math.min(1_400, count * 1.3)));
    const amount = round2(type === 'income' ? 200 + rand() * 2_000 : 3 + rand() * 180);
    out.push({
      _id: `m${i}`, type, date, amount, currency: 'EUR', category: '',
      description: `${TITLES[k]} · sintético`, accountId: type === 'buy' ? 'acc-tr' : 'acc-bank', counterAccountId: type === 'transfer' ? 'acc-okx' : null,
      direction: type === 'income' ? 'in' : 'out', applyToBalances: true, source: 'manual',
      // Bloque F.2: las compras sintéticas llevan su pieza y su cantidad (para editar con la pieza elegida).
      ...(type === 'buy' ? { holdingId: 'h-etf', quantity: Math.round((amount / 86) * 10_000) / 10_000 } : {}),
    });
  }
  return out;
}

const params = new URLSearchParams(typeof location !== 'undefined' ? location.search : '');
const ALL = movements(Number(params.get('moves') || 120));

/** Órdenes límite sintéticas: POST /api/limits las añade en espera y /cancel las cancela (nunca se ejecutan aquí). */
const orders: Record<string, unknown>[] = [
  { _id: 'lo-1', asset: 'ethereum', spendEur: 300, limitPrice: 2_200, limitCurrency: 'EUR', holdingId: 'h-eth', status: 'open', quantity: null },
];
export function previewWriteC(path: string, method: string, body: Record<string, unknown>): unknown | undefined {
  const url = new URL(path, 'http://preview.local');
  if (url.pathname === '/api/limits' && method === 'POST') {
    const order = { _id: `lo-${Date.now()}`, asset: body.asset, spendEur: body.spendEur, limitPrice: body.limitPrice, limitCurrency: body.limitCurrency, holdingId: body.holdingId, status: 'open', quantity: null };
    orders.unshift(order);
    return { order };
  }
  const cancel = url.pathname.match(/^\/api\/limits\/([^/]+)\/cancel$/);
  if (cancel && method === 'POST') {
    const order = orders.find((row) => row._id === cancel[1]);
    if (order) order.status = 'cancelled';
    return { order };
  }
  return undefined;
}

export function previewResponseC(path: string): unknown | undefined {
  const url = new URL(path, 'http://preview.local');
  const route = url.pathname;
  if (route === '/api/plans') return { plans };
  if (route === '/api/accounts') return { accounts };
  if (route === '/api/limits') return { orders: orders.map((row) => ({ ...row })) };
  if (route === '/api/movements') {
    const q = (url.searchParams.get('q') || '').toLowerCase();
    const from = url.searchParams.get('from') || '';
    const to = url.searchParams.get('to') || '';
    const accountId = url.searchParams.get('accountId') || '';
    const type = url.searchParams.get('type') || '';
    const rows = ALL.filter((row) => (!q || row.description.toLowerCase().includes(q)) && (!from || row.date >= from) && (!to || row.date <= to)
      && (!accountId || row.accountId === accountId || row.counterAccountId === accountId) && (!type || row.type === type));
    const page = Number(url.searchParams.get('page') || 0);
    const size = Number(url.searchParams.get('pageSize') || 500);
    const slice = rows.slice(page * size, page * size + size);
    return { movements: slice, complete: page * size + size >= rows.length };
  }
  return undefined;
}
