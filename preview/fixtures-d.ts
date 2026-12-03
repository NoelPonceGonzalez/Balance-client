/**
 * M06.5.B (4): datos SINTÉTICOS para las hojas de Finanzas del banco de pruebas (Patrimonio, Inversiones, Este mes,
 * Presupuestos, Objetivos, Importar, Together). Siguen los contratos que devuelve el servidor (los mismos tipos que
 * leen las hojas: /api/wealth, /api/investments, /api/finance/*, /api/planning, /api/imports, /api/plans/:id/juntos).
 * Las cifras son inventadas pero coherentes entre sí. Solo existen en el banco: nada de esto entra en producción.
 */
const full = { complete: true, missing: [] as string[] };
const fig = (eur: number | null, estimate = false, missing: string[] = []) => ({ eur, coverage: { complete: missing.length === 0, missing }, origin: ['ledger'], estimate });
const slice = (key: string, label: string, eur: number, total: number) => ({ key, label, eur, share: total ? eur / total : null });
const dist = (denominator: 'assets' | 'liabilities', rows: [string, string, number][]) => {
  const total = rows.reduce((sum, row) => sum + row[2], 0);
  return { denominator, total, slices: rows.map(([key, label, eur]) => slice(key, label, eur, total)) };
};

const ASSETS = 268_940.35;
const LIABS = 143_620;
const item = (id: string, side: 'asset' | 'liability', kind: string, kindLabel: string, name: string, value: number, valuedOn: string, ageDays: number, extra: Record<string, unknown> = {}) => ({
  id, side, kind, kindLabel, name, currency: 'EUR', value, eur: value, valuedOn, ageDays, stale: ageDays > 365, counts: true, liquidity: side === 'asset' ? 'illiquid' : null,
  linkedAssetId: null, acquisitionValue: null, acquiredOn: null, sinceAcquisition: null, missing: null, ...extra,
});
const wealthItems = [
  item('w-piso', 'asset', 'real_estate', 'Vivienda', 'Piso en Valencia', 198_000, '2026-09-14', 80, { acquisitionValue: 172_000, acquiredOn: '2021-03-01', sinceAcquisition: 26_000 }),
  item('w-coche', 'asset', 'vehicle', 'Vehículo', 'Coche', 11_500, '2025-06-01', 550, { acquisitionValue: 19_800, acquiredOn: '2022-05-20', sinceAcquisition: -8_300 }),
  item('w-reloj', 'asset', 'valuable', 'Objeto de valor', 'Reloj heredado', 2_400, '2026-01-10', 327),
  item('w-hipoteca', 'liability', 'mortgage', 'Hipoteca', 'Hipoteca del piso', 138_400, '2026-11-30', 3, { linkedAssetId: 'w-piso' }),
  item('w-prestamo', 'liability', 'loan', 'Préstamo', 'Préstamo del coche', 5_220, '2026-11-30', 3, { linkedAssetId: 'w-coche' }),
];
export const wealth = {
  meta: { asOf: '2026-12-03T08:00:00.000Z' },
  extrasIncluded: true,
  warnings: ['El coche se valoró hace más de un año: su valor puede estar desfasado.'],
  view: {
    assets: fig(ASSETS, true), liabilities: fig(LIABS), net: fig(ASSETS - LIABS, true), financial: fig(57_040.35), nonFinancial: fig(211_900, true), invested: fig(38_615.2),
    liquidity: { available: fig(12_425.15), reserved: fig(6_000), marketable: fig(38_615.2), illiquid: fig(211_900, true) },
    financed: [
      { assetId: 'w-piso', name: 'Piso en Valencia', valueEur: 198_000, debtEur: 138_400, netEur: 59_600, financed: 138_400 / 198_000 },
      { assetId: 'w-coche', name: 'Coche', valueEur: 11_500, debtEur: 5_220, netEur: 6_280, financed: 5_220 / 11_500 },
    ],
    byClass: dist('assets', [['real_estate', 'Vivienda', 198_000], ['funds', 'Fondos y ETF', 24_310.4], ['cash', 'Efectivo', 18_425.15], ['vehicle', 'Vehículos', 11_500], ['crypto', 'Cripto', 9_104.8], ['stocks', 'Acciones', 5_200], ['valuable', 'Objetos de valor', 2_400]]),
    byCurrency: dist('assets', [['EUR', 'Euro', 252_635.55], ['USD', 'Dólar', 14_304.8], ['GBP', 'Libra', 2_000]]),
    byLiquidity: dist('assets', [['illiquid', 'Poco líquido', 211_900], ['marketable', 'Vendible', 38_615.2], ['available', 'Disponible', 12_425.15], ['reserved', 'Reservado', 6_000]]),
    byLocation: dist('assets', [['manual', 'Bienes', 211_900], ['acc-tr', 'Trade Republic', 29_510.4], ['acc-bank', 'Cuenta nómina', 12_425.15], ['acc-binance', 'Binance', 9_104.8], ['acc-save', 'Cuenta ahorro', 6_000]]),
    liabilitiesByKind: dist('liabilities', [['mortgage', 'Hipoteca', 138_400], ['loan', 'Préstamos', 5_220]]),
    netShares: { financial: 57_040.35 / (ASSETS - LIABS), nonFinancial: (211_900 - LIABS) / (ASSETS - LIABS) },
    largest: { label: 'Piso en Valencia', share: 198_000 / ASSETS },
    items: wealthItems,
    coverage: full,
  },
};
const valuations = (rows: [number, string, string?][]) => rows.map(([value, date, note], i) => ({ id: `v${i}`, value, date, note, createdAt: `${date}T10:00:00.000Z`, supersededBy: null, voided: false }));
export const wealthStored = {
  items: wealthItems.map((row) => ({
    id: row.id, side: row.side, kind: row.kind, name: row.name, currency: 'EUR', eurPerUnit: 1, liquidity: row.liquidity, counts: true, linkedAssetId: row.linkedAssetId,
    acquisitionValue: row.acquisitionValue, acquiredOn: row.acquiredOn, notes: row.id === 'w-piso' ? 'Tasación del banco en 2021; portales en 2026.' : '',
    valuations: row.id === 'w-piso' ? valuations([[172_000, '2021-03-01', 'Compra'], [185_000, '2024-02-10', 'Portales'], [198_000, '2026-09-14', 'Portales']])
      : row.id === 'w-hipoteca' ? valuations([[152_300, '2024-12-31'], [145_250, '2025-12-31'], [138_400, '2026-11-30', 'Cuadro de amortización']])
      : valuations([[row.value as number, row.valuedOn as string]]),
  })),
};
export const wealthSeries = {
  points: Array.from({ length: 53 }, (_, i) => {
    const date = new Date(Date.UTC(2025, 11, 3 + i * 7));
    const base = 98_400 + i * 510 + Math.round(Math.sin(i / 3.1) * 2_300) + (i > 40 ? 1_150 : 0);
    return { day: date.toISOString().slice(0, 10), netEur: i === 52 ? ASSETS - LIABS : base, complete: i !== 17 };
  }),
};

const xirr = (annual: number | null, spanDays: number, status = 'ok', extra: Record<string, unknown> = {}) => ({ status, annual, periodReturn: annual == null ? null : annual * spanDays / 365, spanDays, short: spanDays < 90, extreme: false, ...extra });
const pos = (id: string, name: string, accountId: string, assetClass: string, currency: string, quantity: number, valueEur: number | null, costEur: number | null, extra: Record<string, unknown> = {}) => {
  const unrealizedEur = valueEur != null && costEur != null ? Math.round((valueEur - costEur) * 100) / 100 : null;
  return {
    id, name, accountId, assetClass, currency, quantity, valueEur, costEur, unrealizedEur, unrealizedPct: unrealizedEur != null && costEur ? unrealizedEur / costEur : null,
    realizedEur: 0, dividendsEur: 0, interestEur: 0, rewardsEur: 0, withholdingEur: 0, feesInsideEur: 0, buysEur: costEur ?? 0, sellsEur: 0,
    totalEur: unrealizedEur, totalPct: unrealizedEur != null && costEur ? unrealizedEur / costEur : null, reconciled: true, xirr: xirr(0.081, 540), missing: [] as string[], ...extra,
  };
};
const positions = [
  pos('h-world', 'Vanguard FTSE All-World', 'acc-tr', 'etf', 'EUR', 162.4831, 21_410.4, 17_950, { dividendsEur: 312.4, withholdingEur: 46.86, totalEur: 3_725.94, totalPct: 0.2076, xirr: xirr(0.112, 910) }),
  pos('h-btc', 'Bitcoin', 'acc-binance', 'crypto', 'USD', 0.08412, 7_304.8, 4_120.55, { realizedEur: 640.2, sellsEur: 1_900, buysEur: 5_380.35, feesInsideEur: 18.4, totalEur: 3_824.45, totalPct: 0.7108, xirr: xirr(0.384, 720, 'ok', { extreme: false }) }),
  pos('h-asml', 'ASML Holding', 'acc-tr', 'stock', 'EUR', 6, 5_200, 5_480.1, { dividendsEur: 38.4, withholdingEur: 5.76, totalEur: -247.46, totalPct: -0.0452, xirr: xirr(-0.061, 300) }),
  pos('h-bond', 'iShares € Govt Bond 1-3yr', 'acc-tr', 'etf', 'EUR', 20, 2_900, 2_860, { interestEur: 0, totalEur: 40, totalPct: 0.014, xirr: xirr(0.019, 60) }),
  pos('h-eth', 'Ethereum', 'acc-binance', 'crypto', 'USD', 0.62, 1_800, null, { reconciled: false, unrealizedEur: null, unrealizedPct: null, totalEur: null, totalPct: null, xirr: null, missing: ['Falta la compra de 0,2 ETH'], rewardsEur: 21.3 }),
];
const VALUE = positions.reduce((sum, row) => sum + (row.valueEur || 0), 0);
const weights = (rows: [string, string, number][]) => ({ total: VALUE, rows: rows.map(([key, label, eur]) => ({ key, label, eur, share: eur / VALUE })), unknown: 0 });
export const investments = {
  meta: { asOf: '2026-12-03T08:00:00.000Z' },
  basis: { cost: 'Coste medio del libro (no el FIFO de la renta)', fees: 'Las comisiones de compras y ventas ya están en su importe; solo restan las apuntadas aparte', result: 'Rentabilidad económica, no beneficio fiscal' },
  totals: {
    valueEur: VALUE, valueComplete: true, openCostEur: 30_410.65, openCostComplete: false, closedCostEur: 1_259.8, salesEur: 1_900, buysEur: 31_670.45,
    unrealizedEur: 6_404.55, unrealizedPct: 0.2106, realizedEur: 640.2, dividendsEur: 350.8, interestEur: 0, rewardsEur: 21.3,
    withholdingEur: 52.62, standaloneFeesEur: 12, feesInsideEur: 18.4, totalEur: 7_352.23, xirr: xirr(0.124, 910), xirrCoverage: 0.953, excludedFromXirr: ['Ethereum'],
  },
  contributions: { in: 33_200, out: 1_900, net: 31_300, complete: true, corrections: 0 },
  positions,
  balanceAccounts: [{ id: 'acc-tr', name: 'Trade Republic', eur: 1_214.6 }],
  exposure: {
    byPosition: weights(positions.map((row) => [row.id, row.name, row.valueEur || 0])),
    byClass: weights([['etf', 'Fondos y ETF', 24_310.4], ['crypto', 'Cripto', 9_104.8], ['stock', 'Acciones', 5_200]]),
    byCurrency: weights([['EUR', 'Euro', 29_510.4], ['USD', 'Dólar', 9_104.8]]),
    byAccount: weights([['acc-tr', 'Trade Republic', 29_510.4], ['acc-binance', 'Binance', 9_104.8]]),
    concentration: { top1: 21_410.4 / VALUE, top5: 1, count: positions.length },
    unknown: ['Sector', 'Región', 'Emisor'],
  },
};
const twrIndex = Array.from({ length: 53 }, (_, i) => ({ date: new Date(Date.UTC(2025, 11, 3 + i * 7)).toISOString().slice(0, 10), value: Math.round((100 + i * 0.27 + Math.sin(i / 2.6) * 3.4 - (i > 18 && i < 27 ? 6.2 : 0)) * 100) / 100 }));
export const investAnalysis = {
  scope: 'Posiciones con precio diario', convention: 'Rentabilidad ponderada por tiempo (TWR), sin contar aportaciones',
  twr: { status: 'estimate', cumulative: twrIndex[52].value / 100 - 1, annual: twrIndex[52].value / 100 - 1, from: twrIndex[0].date, to: twrIndex[52].date, spanDays: 364, index: twrIndex, gaps: ['Ethereum sin precio 4 días'] },
  counts: { exact: 348, estimate: 12, gaps: 4, days: 364 }, volatility: 0.142, maxDrawdown: 0.118,
};
export const story = (days: number) => ({ series: Array.from({ length: Math.min(53, Math.ceil(days / 7)) }, (_, i) => ({ at: twrIndex[i].date, eur: Math.round((100 + i * 0.21 + Math.sin(i / 3.3) * 2.1) * 100) / 100 })) });

const bucket = (key: string, label: string, eur: number, total: number, count: number) => ({ key, label, eur, share: total ? eur / total : null, count, grouped: 0 });
const SPEND = 1_842.35;
const cats: [string, number, number][] = [['Vivienda', 720, 2], ['Supermercado', 412.6, 11], ['Restaurantes', 268.4, 9], ['Transporte', 142.15, 14], ['Suscripciones', 64.95, 5], ['Ocio', 121.25, 4], ['Salud', 58, 1], ['Otros', 55, 3]];
const budget = (id: string, category: string, amount: number, spent: number) => ({ id, category, amount, spent, remaining: Math.round((amount - spent) * 100) / 100, used: spent / amount, over: spent > amount, overBy: Math.max(0, Math.round((spent - amount) * 100) / 100) });
export const budgets = [budget('b1', 'Supermercado', 450, 412.6), budget('b2', 'Restaurantes', 200, 268.4), budget('b3', 'Transporte', 180, 142.15), budget('b4', 'Ocio', 150, 121.25), budget('b5', 'Suscripciones', 70, 64.95)];
export const overview = (month: string) => ({
  summary: {
    month, from: `${month}-01`, to: `${month}-31`, complete: month < '2026-12', elapsedDays: month < '2026-12' ? 30 : 3, days: month < '2026-12' ? 30 : 31, income: 2_650, expenses: 1_874.35, refunds: 32,
    spending: SPEND, savings: 807.65, savingsRate: 807.65 / 2_650, invested: 600, investmentIncome: 38.4, financing: 612.4,
    internal: { count: 4, eur: 1_450 }, adjustments: { count: 1 }, byCategory: cats.map(([label, eur, count]) => bucket(label.toLowerCase(), label, eur, SPEND, count)),
    incomeByCategory: [bucket('nomina', 'Nómina', 2_480, 2_650, 1), bucket('otros', 'Otros ingresos', 170, 2_650, 2)], groupedCount: 0, unknown: 0,
  },
  comparison: {
    basis: 'full', previous: { from: '2026-10-01', to: '2026-10-31', income: 2_480, spending: 1_655.1, savings: 824.9 },
    spendingDelta: 187.25, incomeDelta: 170, savingsDelta: -17.25,
    movers: [{ key: 'restaurantes', label: 'Restaurantes', current: 268.4, previous: 151.2, delta: 117.2 }, { key: 'salud', label: 'Salud', current: 58, previous: 0, delta: 58 }, { key: 'transporte', label: 'Transporte', current: 142.15, previous: 171.9, delta: -29.75 }],
    largest: { description: 'Cena de cumpleaños', category: 'Restaurantes', eur: 96.5, explainsIncrease: true },
  },
  evolution: [['2026-06', 2_480, 1_590.2], ['2026-07', 2_480, 2_012.4], ['2026-08', 2_480, 1_735.8], ['2026-09', 3_100, 1_610.3], ['2026-10', 2_480, 1_655.1], ['2026-11', 2_650, SPEND]].map(([m, income, spending]) => ({ month: m as string, income: income as number, spending: spending as number, savings: Math.round(((income as number) - (spending as number)) * 100) / 100, complete: true })),
  budgets,
  grouped: [],
  coverage: full,
  review: [{ id: 'm-r1', date: '2026-11-21', type: 'income', category: 'Devoluciones', description: 'DEVOLUCION ZARA', eur: 32, kind: 'refund' }],
});
const fixedRow = (id: string, name: string, amount: number, rhythm: string, category: string, subscription: boolean, next: string, monthly: number, extra: Record<string, unknown> = {}) => ({
  planId: 'p-emerg', planName: 'Cuenta nómina', id, kind: 'recurring', name, amount, direction: 'out', rhythm, category, subscription, accountName: 'Cuenta nómina', status: 'active',
  next: { date: next, status: 'expected' }, monthlyEstimate: monthly, annualEstimate: Math.round(monthly * 12 * 100) / 100, confirmedLastYear: { count: 11, eur: Math.round(monthly * 11 * 100) / 100 }, pending: [] as string[], ...extra,
});
const fixedRows = [
  fixedRow('f1', 'Hipoteca', 612.4, 'Cada mes, día 1', 'Vivienda', false, '2027-01-01', 612.4),
  fixedRow('f2', 'Luz y gas', 96, 'Cada mes, día 8', 'Vivienda', false, '2026-12-08', 96),
  fixedRow('f3', 'Seguro del coche', 438, 'Cada año, 15 de marzo', 'Transporte', false, '2027-03-15', 36.5),
  fixedRow('f4', 'Spotify', 11.99, 'Cada mes, día 12', 'Suscripciones', true, '2026-12-12', 11.99),
  fixedRow('f5', 'Netflix', 13.99, 'Cada mes, día 20', 'Suscripciones', true, '2026-12-20', 13.99),
  fixedRow('f6', 'Gimnasio', 38.97, 'Cada mes, día 5', 'Suscripciones', true, '2026-12-05', 38.97, { pending: ['2026-11-05'] }),
  fixedRow('f7', 'Nómina', 2_480, 'Cada mes, día 28', 'Nómina', false, '2026-12-28', 2_480, { direction: 'in' }),
];
export const fixed = { note: 'Estimaciones a partir de lo que tienes apuntado como fijo.', fixed: fixedRows, subscriptions: { items: fixedRows.filter((row) => row.subscription), monthlyEstimate: 64.95, annualEstimate: 779.4 } };
export const calendar = {
  events: fixedRows.filter((row) => row.next.date < '2027-01-05').map((row) => ({ date: row.next.date, name: row.name, amount: row.amount, direction: row.direction, status: 'expected', source: 'recurring', planId: row.planId, planName: row.planName, subscription: row.subscription }))
    .concat([{ date: '2026-12-22', name: 'Regalos de Navidad', amount: 250, direction: 'out', status: 'expected', source: 'planned', planId: 'p-emerg', planName: 'Cuenta nómina', subscription: false }]).sort((a, b) => a.date.localeCompare(b.date)),
  expectedIn: 2_480, expectedOut: 1_035.35,
};
export const categories = { categories: [...cats.map(([name]) => ({ name, parent: null, kind: 'expense', archived: false })), { name: 'Nómina', parent: null, kind: 'income', archived: false }, { name: 'Cafés', parent: 'Restaurantes', kind: 'expense', archived: false, custom: true }] };

const progress = (accumulated: number | null, target: number, monthsLeft: number, monthly: number, state: string, date: string | null) => ({
  accumulated, remaining: accumulated == null ? null : Math.max(0, target - accumulated), pct: accumulated == null ? null : Math.min(1, accumulated / target), monthsLeft,
  requiredMonthly: accumulated == null || monthsLeft <= 0 ? null : Math.round(((target - accumulated) / monthsLeft) * 100) / 100, onPace: state === 'on-track' ? true : state === 'behind' ? false : null,
  projected: { date, months: date ? Math.ceil((target - (accumulated || 0)) / Math.max(1, monthly)) : null }, state,
});
const goal = (id: string, name: string, label: string, target: number, targetDate: string, accumulated: number | null, monthly: number, state: string, monthsLeft: number, date: string | null, extra: Record<string, unknown> = {}) => ({
  id, name, label, goalType: 'saving', status: state === 'paused' ? 'paused' : 'active', priority: null, targetAmount: target, targetDate, accumulated, accumulatedSource: accumulated == null ? 'none' : 'accounts',
  monthlySavings: monthly, contributedConfirmed: Math.round((accumulated || 0) * 0.8), extraordinaryConfirmed: 0, contributionsExpected: monthly * 6, accountIds: accumulated == null ? [] : ['acc-save'], shared: false,
  progress: progress(accumulated, target, monthsLeft, monthly, state, date), ...extra,
});
export const planning = {
  basis: 'Con tus saldos reales y lo que has ahorrado de verdad los últimos meses.',
  goals: [
    goal('p-emerg', 'Fondo de emergencia', 'Liquidez', 10_000, '2028-05-01', 5_410, 250, 'behind', 17, '2028-06-05', { priority: 1 }),
    goal('p-casa', 'Entrada del piso', 'Patrimonio', 40_000, '2029-07-30', 20_080, 600, 'on-track', 32, '2029-07-30', { extraordinaryConfirmed: 1_500 }),
    goal('p-moto', 'Moto', 'Liquidez', 4_000, '2026-10-01', 3_100, 300, 'overdue', 0, '2027-03-01'),
    goal('p-viaje', 'Viaje a Japón', 'Liquidez', 3_500, '2027-09-01', 3_500, 0, 'reached', 9, null),
    goal('p-ordenador', 'Ordenador nuevo', 'Liquidez', 1_800, '2027-06-01', null, 150, 'no-data', 6, null),
  ],
  emergency: [{ id: 'p-emerg', name: 'Fondo de emergencia', mode: 'months', essentialMonthly: 1_420.5, monthsUsed: 6, target: 8_523, current: 5_410, coverageMonths: 3.8, gap: 3_113, enoughData: true, note: 'Gasto esencial medio de los últimos 6 meses.', linkedAccounts: 1 }],
  capacity: {
    historicAverage: 742.3, historicMinimum: 467.6, committedMonthly: 1_300, requiredMonthly: 1_198.4, fixedMonthly: 810.84, availableCash: 12_425.15, verdict: 'tight',
    note: 'Lo comprometido supera tu ahorro medio real: alguno de los objetivos se retrasará.',
    history: [['2026-06', 889.8], ['2026-07', 467.6], ['2026-08', 744.2], ['2026-09', 1_489.7], ['2026-10', 824.9], ['2026-11', 807.65]].map(([month, savings]) => ({ month: month as string, savings: savings as number })),
  },
  reserves: {
    rows: [
      { accountId: 'acc-save', name: 'Cuenta ahorro', balance: 6_000, goals: [{ id: 'p-emerg', name: 'Fondo de emergencia', amount: 5_410 }, { id: 'p-moto', name: 'Moto', amount: 3_100 }], assigned: 8_510, over: true },
      { accountId: 'acc-tr', name: 'Trade Republic', balance: 20_080, goals: [{ id: 'p-casa', name: 'Entrada del piso', amount: 20_080 }], assigned: 20_080, over: false },
    ],
    reservedTotal: 28_590, unassigned: 12_425.15, shared: [],
  },
  essentialCategories: ['Vivienda', 'Supermercado', 'Transporte', 'Salud'],
};
export const simulate = (body: { remaining?: number; monthly?: number; extra?: number; targetDate?: string }) => {
  const remaining = Number(body.remaining) || 4_590;
  const monthly = Number(body.monthly) || 250;
  const row = (key: string, label: string, m: number, extra: number) => {
    const months = m > 0 ? Math.ceil(Math.max(0, remaining - extra) / m) : null;
    const date = months == null ? null : new Date(Date.UTC(2026, 11 + months, 1)).toISOString().slice(0, 10);
    return { key, label, monthly: m, extra, targetDate: body.targetDate || '2028-05-01', finishDate: date, finishMonths: months, requiredMonthly: Math.round((remaining / 17) * 100) / 100, monthsVsCurrent: months == null ? null : months - Math.ceil(remaining / monthly), simulation: true };
  };
  return { scenarios: [row('current', 'Como ahora', monthly, 0), row('more', 'Con 100 € más al mes', monthly + 100, 0), row('extra', 'Con una aportación extra', monthly, Number(body.extra) || 1_000)] };
};

export const imports = { imports: [
  { id: 'i1', createdAt: '2026-12-01T18:22:00.000Z', fileName: 'movimientos_noviembre.csv', fileKind: 'csv', part: 1, parts: 1, rowCount: 48, imported: 44, status: 'applied', failure: '' },
  { id: 'i2', createdAt: '2026-11-02T09:10:00.000Z', fileName: 'extracto-octubre.xlsx', fileKind: 'xlsx', part: 1, parts: 1, rowCount: 52, imported: 52, status: 'undone', failure: '' },
  { id: 'i3', createdAt: '2026-10-03T20:41:00.000Z', fileName: 'Extracto integrado septiembre 2026 cuenta corriente.pdf', fileKind: 'pdf', part: 1, parts: 2, rowCount: 120, imported: 0, status: 'failed', failure: 'El archivo cambió mientras se guardaba.' },
] };
export const importPreview = (rows: { row: number }[]) => ({ verdicts: rows.map((item, i) => ({ row: item.row, kind: i === 1 ? 'exact' : i === 3 ? 'possible' : 'new', blocked: i === 1, needsConfirm: i === 3 })) });

const tp = (id: string, name: string, me: boolean, paid: number, share: number, extra: Record<string, number> = {}) => ({ id, name, me, paid, contributed: 0, share, net: paid - share, paidOut: 0, received: 0, pendingOut: 0, pendingIn: 0, ...extra });
export const together = {
  name: 'Viaje a Italia', context: 'trip', contextLabel: 'Viaje', status: 'active', creator: true, totalSpent: 1_240,
  people: [tp('preview', 'Noel', true, 460, 310, { pendingIn: 150 }), tp('u-marcos', 'Marcos', false, 340, 310, { pendingIn: 30 }), tp('u-lucia', 'Lucía', false, 280, 310, { pendingOut: 30 }), tp('u-pablo', 'Pablo', false, 160, 310, { pendingOut: 150 })],
  proposal: { transfers: [{ from: 'Pablo', to: 'Noel', amount: 150 }, { from: 'Lucía', to: 'Marcos', amount: 30 }], preservesNets: true, currentOpen: 2, informative: true },
  budget: [{ category: 'Comida', budget: 400, confirmed: 268, pending: 18, left: 114, over: false }, { category: 'Transporte', budget: 450, confirmed: 490, pending: 22, left: -62, over: true }, { category: 'Casa', budget: null, confirmed: 180, pending: 0, left: null, over: false }, { category: 'Ocio', budget: 300, confirmed: 262, pending: 0, left: 38, over: false }],
};

// Avisos sintéticos, uno por categoría que distingue la campana (los textos imitan los del motor; no son reales).
const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
const notice = (id: string, quoteKey: string | null, title: string, body: string, direction: 'up' | 'down' | 'due', changePct: number | null, hours: number, read = false) => ({ id, quoteKey, title, body, direction, changePct, priceEur: null, image: null, url: null, read, createdAt: ago(hours) });
export const notifications = { notifications: [
  notice('n1', 'move:h-btc', 'Bitcoin sube un 5,2 %', 'Tu posición vale 7.420,00 € (+367,00 € hoy).', 'up', 5.2, 1),
  notice('n2', 'reparto:p-trip', 'Viaje a Italia', 'Pablo ha indicado que te ha pagado 150,00 €. Confírmalo cuando lo recibas.', 'due', null, 3),
  notice('n3', 'smart:budget:restaurantes', 'Presupuesto superado: Restaurantes', 'Llevas 268,40 € de 200,00 € este mes (68,40 € por encima).', 'due', null, 6),
  notice('n4', 'plan-due:p-emerg', 'Seguro del coche', 'Vence mañana: 438,00 € en Cuenta nómina.', 'due', null, 26, true),
  notice('n5', 'AAPL', 'Apple baja un 3,1 %', 'Ha cruzado tu aviso de 220,00 €. Ahora 218,18 €.', 'down', -3.1, 30, true),
  notice('n6', 'event:ASML', 'ASML presenta resultados', 'Publica resultados el jueves antes de la apertura.', 'due', null, 80, true),
  notice('n7', null, 'Orden límite ejecutada', 'Ethereum ha llegado a 2.200,00 €: se ha apuntado la compra de 300,00 €.', 'due', null, 200, true),
  notice('n8', 'plan-auto:p-casa', 'Entrada del piso', 'Se ha apuntado la aportación de 600,00 € de este mes.', 'due', null, 400, true),
] };

export function previewResponseD(path: string, method: string, body: Record<string, unknown>): unknown | undefined {
  const url = new URL(path, 'http://preview.local');
  const route = url.pathname;
  if (method === 'GET') {
    if (route === '/api/wealth') return wealth;
    if (route === '/api/wealth/items') return wealthStored;
    if (route === '/api/wealth/series') return wealthSeries;
    if (route === '/api/investments') return investments;
    if (route === '/api/investments/analysis') return investAnalysis;
    if (route === '/api/market/story') return story(Number(url.searchParams.get('days') || 365));
    if (route === '/api/finance/overview') return overview(url.searchParams.get('month') || '2026-11');
    if (route === '/api/finance/budgets') return { budgets };
    if (route === '/api/finance/fixed') return fixed;
    if (route === '/api/finance/calendar') return calendar;
    if (route === '/api/finance/categories') return categories;
    if (route === '/api/planning') return planning;
    if (route === '/api/auth/me') return { user: { id: 'preview', name: 'Vista previa', email: 'vista@previa.local', username: 'vista', theme: 'system' } };
    if (route === '/api/market/notifications' && new URLSearchParams(typeof location === 'undefined' ? '' : location.search).get('notices') === '1') return notifications;
    if (route === '/api/finance/quick-recent') return { movements: [] };
    if (route === '/api/imports') return imports;
    if (/^\/api\/plans\/[^/]+\/juntos$/.test(route)) return together;
  }
  if (method === 'POST' && route === '/api/planning/simulate') return simulate(body);
  if (method === 'POST' && route === '/api/imports/preview') return importPreview((body.rows as { row: number }[]) || []);
  return undefined;
}
