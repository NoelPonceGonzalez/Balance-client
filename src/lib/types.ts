export interface User {
  id: string;
  name: string;
  username?: string;
  email: string;
  theme: 'light' | 'dark' | 'system';
  timezone: string;
  /** El servidor ya pide código para ver el dinero. Si falta, esta versión todavía no lo tiene. */
  lock?: boolean;
  /** Este usuario ya guardó la huella en algún teléfono. */
  passkey?: boolean;
  /** MACROFASE 08 (E.1): correo confirmado con un código. */
  emailVerified?: boolean;
  /** Versión de las condiciones aceptadas (null si ninguna). */
  terms?: string | null;
}

export interface Valued {
  eur: number;
  complete: boolean;
  excluded?: string[];
}

export interface DashboardData {
  today: string;
  period: string;
  hasAccounts: boolean;
  netWorth: Valued;
  available: Valued;
  invested: Valued;
  crypto: Valued;
  personalGoods: Valued;
  unrealized: Valued;
  contributions: Valued;
  realized: Valued;
  fees: Valued;
  variation: {
    available: boolean;
    amount: number | null;
    percent: number | null;
    baseDay: string | null;
    note: string;
  };
  series: { day: string; eur: number; complete: boolean }[];
  allocation: { key: string; label: string; eur: number }[];
  pnl: { key: string; label: string; eur: number | null; accountName: string; platform: string; place?: string }[];
  extras: { id: string; place: string; name: string; valueEur: number; costEur: number | null; imageUrl?: string; boughtOn?: string; track?: boolean; counts?: boolean }[];
  accounts: {
    id: string;
    name: string;
    platform: string;
    kind: string;
    tracking: string;
    currency: string;
    balance: number;
    valueEur: number | null;
    updatedAt: string | null;
    stale: boolean;
    sections?: string[];
    parts?: { label: string; eur: number; group?: string; section?: string; costEur?: number | null; detail?: string; image?: string | null; id?: string | null; quantity?: number; followMarket?: boolean; moves?: { at: string; spentEur: number; quantity: number }[] }[];
    planId?: string | null;
    flows?: { day: string; label: string; amount: number; key: string; surprise: boolean; absorbed?: boolean; open?: boolean }[];
    fixed?: { label: string; amount: number; rhythm: string }[];
  }[];
  warnings: string[];
}

export interface AccountRow {
  _id: string;
  name: string;
  platform: string;
  kind: string;
  tracking: 'balance' | 'positions';
  currency: string;
  balance: number;
  eurPerUnit: number | null;
  notes: string;
  publicAddress: string;
  archived: boolean;
  balanceUpdatedAt?: string;
  updatedAt?: string;
}

export interface HoldingRow {
  _id: string;
  accountId: string;
  name: string;
  symbol: string;
  assetClass: string;
  currency: string;
  quantity: number;
  unitMarketValue: number | null;
  valuedAt: string | null;
  costBasis: number | null;
  eurPerUnit: number | null;
  notes: string;
  priceSource?: 'manual' | 'market';
  change24hPct?: number | null;
  quoteImage?: string | null;
  followMarket?: boolean;
}

export interface MarketItem {
  holdingId: string;
  accountName: string;
  name: string;
  symbol: string;
  assetClass: string;
  image: string | null;
  source: string | null;
  quoteKey?: string | null;
  sourceLabel: string;
  priceEur: number | null;
  changePct: number | null;
  changeLabel: string;
  sparkline: number[];
  quantity: number;
  valueEur: number | null;
  fetchedAt: string | null;
  stale: boolean;
  error: string | null;
  alert: { thresholdPct: number; above: number | null; below: number | null; enabled: boolean };
}

export interface MarketPending {
  holdingId: string;
  accountName: string;
  name: string;
  symbol: string;
  assetClass: string;
}

export interface MarketTapeItem {
  key: string;
  kind: 'crypto' | 'etf' | 'stock' | 'gold' | 'silver' | 'oil' | 'copper' | 'index' | 'cs2' | 'tf2' | 'commodity' | 'fx' | 'bond' | 'reit';
  name: string;
  symbol: string;
  image: string | null;
  sourceLabel: string;
  priceEur: number | null;
  changePct: number | null;
  changeLabel: string;
  sparkline: number[];
  fetchedAt: string | null;
  stale: boolean;
  error: string | null;
}

export interface MarketStory {
  series: { at: string; eur: number }[];
  changePct: number | null;
  changeLabel: string;
  floats: { label: string; range: string; priceEur: number; sales: number; yours: boolean }[];
  note: string;
}

export interface MarketBoard {
  updatedAt: string | null;
  warning: string | null;
  items: MarketItem[];
  pending: MarketPending[];
  cryptos: MarketTapeItem[];
  etfs: MarketTapeItem[];
  stocks?: MarketTapeItem[];
  gold?: MarketTapeItem[];
  silver?: MarketTapeItem[];
  oil?: MarketTapeItem[];
  copper?: MarketTapeItem[];
  indices?: MarketTapeItem[];
  cs2?: MarketTapeItem[];
  tf2?: MarketTapeItem[];
  icons?: { cs2: string | null; tf2: string | null };
  purchases?: PurchaseWatch[];
  signals?: MarketSignal[];
  /** Lo que sigues: cartera + estrella, una fila por activo (contrato de avisos 2026-11-27). */
  followed?: MarketFollowed[];
  /** Portada del catálogo (Bloque F.1): categorías con su valor que más se mueve y mayores movimientos. */
  catalog?: MarketCatalogOverview;
}

/** Valor del catálogo de Mercado (Bloque F.1). `sub`: subgrupo (región, tipo de materia prima…). */
export interface MarketCatalogItem extends MarketTapeItem {
  sub?: string;
}

export interface MarketCatalogGroupSummary {
  id: string;
  title: string;
  kind: string;
  /** Valores del catálogo en la categoría. */
  total: number;
  /** Valores con precio guardado ahora mismo. */
  priced: number;
  lead: { symbol: string; name: string; changePct: number | null } | null;
}

export interface MarketCatalogOverview {
  groups: MarketCatalogGroupSummary[];
  /** Solo cotizaciones recientes y sin error; si hay pocas, vienen pocas (no se rellena). */
  movers: {
    bolsa: { up: MarketCatalogItem[]; down: MarketCatalogItem[] };
    cripto: { up: MarketCatalogItem[]; down: MarketCatalogItem[] };
  };
}

/** Una categoría del catálogo (GET /api/market/catalog?group=…). */
export interface MarketCatalogPage {
  id: string;
  title: string;
  kind: string;
  total: number;
  /** El servidor sigue cotizando valores de la categoría. */
  loading: boolean;
  updatedAt: string | null;
  items: MarketCatalogItem[];
}

/** Índice del catálogo para la búsqueda (nombres y símbolos, sin precio). */
export interface MarketCatalogIndex {
  entries: { key: string; group: string; kind: string; symbol: string; name: string; sub: string | null; image: string | null }[];
}

export interface MarketFollowed extends MarketTapeItem {
  /** Lo tienes en alguna cartera (seguimiento automático). */
  held: boolean;
  /** Lo sigues con estrella (seguimiento voluntario). */
  starred: boolean;
  /** Tiene un aviso de precio activo. */
  alerted: boolean;
  /** Carteras donde está, separadas por « · ». */
  accounts: string;
}

export interface MarketSignal {
  id: string;
  kind: 'precio' | 'compra';
  name: string;
  priceEur: number | null;
  above: number | null;
  below: number | null;
  note: string;
  image?: string | null;
  quoteKey?: string | null;
  maxFloat?: number | null;
  paintSeed?: number | null;
  /** Variación % del aviso (0 = sin ella) y si la puso el usuario a mano (D050). Solo lectura. */
  thresholdPct?: number;
  pctByUser?: boolean;
  changePct?: number | null;
  changeLabel?: string;
  fetchedAt?: string | null;
}

export interface PurchaseWatch {
  id: string;
  label: string;
  market: string;
  priceEur: number | null;
  belowEur: number;
  soldAt: string | null;
  note: string;
  hash?: string;
  maxFloat?: number | null;
  paintSeed?: number | null;
}

export interface QuoteCandidate {
  source: 'coingecko' | 'yahoo';
  externalId: string;
  symbol: string;
  name: string;
  image: string | null;
  rank: number | null;
}

export interface AppNotification {
  id: string;
  quoteKey?: string | null;
  title: string;
  body: string;
  direction: 'up' | 'down' | 'due';
  changePct: number | null;
  priceEur?: number | null;
  floatValue?: number | null;
  paintSeed?: number | null;
  referenceEur?: number | null;
  image?: string | null;
  url?: string | null;
  read: boolean;
  createdAt: string;
}

export interface MovementRow {
  _id: string;
  type: string;
  date: string;
  amount: number;
  currency: string;
  eurPerUnit?: number | null;
  category: string;
  description: string;
  accountId: string;
  counterAccountId?: string | null;
  holdingId?: string | null;
  quantity?: number | null;
  direction?: 'in' | 'out';
  fee?: number | null;
  applyToBalances: boolean;
  source: string;
  /** 5.H.2: periodo informativo de un ingreso o gasto agrupado (la fecha contable es `date`). */
  period?: { kind: 'week' | 'month' | 'custom'; from: string; to: string } | null;
  /** 5.B.6: retención informativa de un dividendo. */
  withholding?: number | null;
  /** MACROFASE 03 (2.1): significado financiero elegido por el usuario. */
  flowKind?: string | null;
}

export interface PlanEvent {
  _id?: string;
  name: string;
  amount: number;
  date: string;
  status?: 'expected' | 'confirmed';
  paid?: boolean;
  surprise?: boolean;
  automatic?: boolean;
  image?: string;
}

export interface PlanInterval {
  _id?: string;
  name: string;
  amount: number;
  everyWeeks: number;
  startDate: string;
  paidDates?: string[];
  direction?: 'in' | 'out';
}

export interface PlanMonthLine {
  label: string;
  tone: 'plain' | 'in' | 'out' | 'final';
  amount: number | null;
  balance: number;
  markKey?: string;
  paid?: boolean;
  automatic?: boolean;
  absorbed?: boolean;
  day?: string;
}

export interface PlanMonthView {
  month: string;
  title: string;
  lines: PlanMonthLine[];
}

export interface TripPerson {
  id: string;
  name: string;
  color: string;
  contributed: number;
  spent: number;
  share: number;
  net: number;
}

export interface TripBudgetPerson {
  id: string;
  pocket: number;
  used: number;
  left: number;
}

export interface TripBudget {
  budget: number;
  left: number;
  people: TripBudgetPerson[];
}

export interface TripSplit {
  totalSpent: number;
  people: TripPerson[];
  transfers: { fromId: string; from: string; toId: string; to: string; amount: number }[];
  budget?: TripBudget;
}

export interface TripExpense {
  _id?: string;
  name: string;
  amount: number;
  paidBy: string;
  paidByName?: string;
  category?: string;
  counts?: boolean;
  splitAmong?: string[];
  date: string;
  receipt?: string;
  charge?: 'none' | 'pending' | 'done';
  chargeAccountId?: string | null;
  /** 5.G: reparto por importes o porcentajes (partes exactas). Sin él, a partes iguales. */
  splitMode?: 'equal' | 'amounts' | 'percent';
  shares?: { userId: string; amount: number; percent?: number }[];
}

export interface TripSettlement {
  _id?: string;
  fromId: string;
  toId: string;
  amount: number;
  status: 'pending' | 'awaiting_confirmation' | 'confirmed' | 'disputed';
  openedAt?: string;
  statusAt?: string;
  paymentReportedAt?: string;
  confirmedAt?: string;
  events?: { at?: string; userId?: string; action: string; note?: string }[];
}

export interface TripActivity {
  _id?: string;
  at?: string;
  title: string;
  body: string;
  kind?: string;
  settlementId?: string | null;
}

export interface TripMember {
  userId: string;
  name: string;
  color: string;
  contributed: number;
  pocket?: number;
}

export interface PlanRow {
  _id: string;
  userId?: string;
  name: string;
  kind?: 'patrimonio' | 'liquidez' | 'inversion' | 'gastos';
  joinCode?: string;
  members?: TripMember[];
  tripExpenses?: TripExpense[];
  tripStatus?: 'active' | 'settling' | 'done';
  settlements?: TripSettlement[];
  tripActivity?: TripActivity[];
  field?: string;
  salary?: number;
  salaryAccountId?: string | null;
  savingsDay?: number | null;
  openingBalance: number;
  startDate: string;
  targetAmount: number;
  targetDate: string;
  monthlySavings: number;
  linkedAccountIds: string[];
  manualRealBalance: number | null;
  recurring: { _id?: string; name: string; amount: number; dayOfMonth: number; paidDates?: string[]; direction?: 'in' | 'out' }[];
  intervals?: PlanInterval[];
  surpriseCleared?: string[];
  plannedExpenses: PlanEvent[];
  incomes: PlanEvent[];
  scenarios: { name: string; monthlySavings: number }[];
  buys?: PlanBuy[];
  watch?: PlanWatch;
}

export interface PlanBuy {
  _id?: string;
  asset: string;
  amount: number;
  date: string;
  done: boolean;
  doneAt?: string;
  priceEur?: number | null;
  manual?: boolean;
  movementIds?: string[];
  spent?: number;
  quantity?: number;
}

export interface PlanWatch {
  dropPct: number;
  risePct: number;
  ratioAbove: number | null;
  zones: { asset: string; belowEur: number }[];
  refs: { asset: string; priceEur: number; at: string }[];
}

export interface PlanInvestAsset {
  asset: string;
  name: string;
  priceEur: number | null;
  quantity: number;
  cost: number;
  average: number | null;
  pending: number;
  averageAfter: number | null;
  refEur: number | null;
  changePct: number | null;
  zoneEur: number | null;
}

export interface PlanInvest {
  assets: PlanInvestAsset[];
  ratio: number | null;
}

export interface PlanForecast {
  plannedToday: number;
  plannedWithExpectedToday: number;
  balanceYesterday?: number;
  today?: string;
  realBalance: number | null;
  anchor?: { amount: number; label: string; pieces?: { group: string; eur: number }[] } | null;
  site?: { group: string; eur: number }[];
  deviationEur: number;
  compliancePct: number | null;
  onTrack: boolean;
  estimatedDate: string | null;
  extraMonths?: number | null;
  extraMonthlyToRecover: number | null;
  gapAtTarget: number;
  series: { month: string; planned: number; withExpected: number }[];
  months?: PlanMonthView[];
  scenarios: { id: string; name: string; estimatedDate: string | null; balanceAtTarget: number }[];
  notes: string[];
}
