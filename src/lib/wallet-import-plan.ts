/**
 * RF2 (3.E): la captura de cartera ya revisada se convierte en UN plan para `POST /api/wallets/import`, que el
 * servidor aplica en una sola transacción. Este módulo solo decide; no escribe nada. Las reglas son las que ya usaba
 * la captura (traspasos entre bolsas propias, compras, ventas, efectivo observado, listas de actividad), sin cambiar
 * lo que el usuario revisa en pantalla. Diferencias deliberadas con el flujo anterior (D094):
 *  - el dinero de otra cuenta propia es traspaso + compra (antes: retirada en el origen + lote sin efectivo);
 *  - «Dinero nuevo» es aportación + compra (antes: lote sin aportación);
 *  - si algo no se puede apuntar, no se aplica nada (antes: unas peticiones sí y otras no).
 */
import { fold, isCashName, isLiquidName } from './read-wallet';

export interface BookHolding {
  _id: string;
  accountId: string;
  name: string;
  symbol?: string;
  currency?: string;
  quantity: number;
  unitMarketValue?: number | null;
  costBasis?: number | null;
  quoteSource?: string | null;
  quoteId?: string | null;
}

export interface CaptureLine {
  key: string;
  name: string;
  amount: string;
  gain: string;
  assetClass: string;
  cash?: boolean;
}

export interface CaptureAccount {
  id: string;
  name: string;
  platform?: string;
  kind?: string;
  tracking?: 'balance' | 'positions';
  balance?: number;
  currency?: string;
}

export interface RecentMove {
  type: string;
  date: string;
  amount: number;
  description?: string;
  accountId: string;
  holdingId?: string | null;
}

type Funding = 'cash' | 'new' | 'history' | { fromAccountId: string };

export interface ImportLineBody {
  holdingId?: string;
  new?: { name: string; symbol: string; assetClass: string; currency: string; quoteSource?: string; quoteId?: string };
  quantity: number;
  expectedQuantity?: number;
  unitMarketValue?: number;
  change: 'existing' | 'buy' | 'transfer' | 'sell';
  spentEur?: number;
  receivedEur?: number;
  funding?: Funding;
  fromHoldingId?: string;
  toHoldingId?: string;
  costBasis?: number;
  update?: { name?: string; assetClass?: string };
}

export interface ImportFlowBody {
  kind: 'deposit' | 'withdrawal' | 'transferIn' | 'transferOut' | 'buy' | 'sell';
  amount: number;
  description: string;
  otherAccountId?: string;
  holdingId?: string;
  quantity?: number;
}

export interface ImportBody {
  account: { id: string; tracking?: 'positions' } | { new: { name: string; platform: string; kind: string; tracking: 'balance' | 'positions'; currency: 'EUR'; balance?: number } };
  cash?: number;
  cashAdjust?: number;
  lines: ImportLineBody[];
  flows: ImportFlowBody[];
}

export type CapturePlan =
  | { kind: 'plan'; body: ImportBody }
  | { kind: 'ask-origin'; homes: BookHolding[] }
  | { kind: 'invalid' };

export interface CaptureInput {
  lines: CaptureLine[];
  chosen: CaptureAccount | null;
  fresh: { name: string; kind: string; tracking?: 'balance' | 'positions' } | null;
  accounts: CaptureAccount[];
  /** `GET /api/holdings` justo antes de guardar. */
  book: BookHolding[];
  /** Movimientos de la cuenta de los últimos 31 días (solo para listas de actividad de una cuenta existente). */
  recent: RecentMove[];
  today: string;
  origin: 'move' | 'new' | null;
  counterFor: Record<string, string>;
  cameFrom: string;
  giftKeys: Record<string, boolean>;
}

const COIN_ALIAS: [RegExp, string][] = [
  [/\bbitcoin\b/i, 'BTC'],
  [/\bethereum\b|\bether\b/i, 'ETH'],
  [/\bsolana\b/i, 'SOL'],
  [/\bripple\b/i, 'XRP'],
  [/\bdogecoin\b/i, 'DOGE'],
  [/\bcardano\b/i, 'ADA'],
  [/\bavalanche\b/i, 'AVAX'],
  [/\bchainlink\b/i, 'LINK'],
];

/** La moneda que nombra una línea, venga como «Bitcoin», «BTC» o «Bitcoin (BTC)». */
export function tickerOf(name: string): string | null {
  const hit = name.toUpperCase().match(/\b(OKSOL|BETH|USDC|USDT|BTC|ETH|HYPE|SOL|BNB|XRP|DOGE|ADA|AVAX|LINK|PEPE|PENGU|LINEA|ASTER)\b/);
  return hit?.[1] ?? COIN_ALIAS.find(([test]) => test.test(name))?.[1] ?? null;
}

export function holdingFor(items: BookHolding[], name: string): BookHolding | undefined {
  const exact = items.find((item) => fold(item.name) === fold(name));
  if (exact) return exact;
  const ticker = tickerOf(name);
  if (!ticker) return undefined;
  return items.find((item) => tickerOf(item.name) === ticker || (item.symbol || '').trim().toUpperCase() === ticker);
}

export const cents = (value: number) => Math.round(value * 100) / 100;
const qty8 = (value: number) => Number(value.toFixed(8));

export const COINGECKO_ID: Record<string, string> = {
  BTC: 'bitcoin',
  ETH: 'ethereum',
  SOL: 'solana',
  XRP: 'ripple',
  BNB: 'binancecoin',
  ADA: 'cardano',
  DOGE: 'dogecoin',
  AVAX: 'avalanche-2',
  LINK: 'chainlink',
};

function coinCode(item: BookHolding): string {
  return tickerOf(item.name) || (item.symbol || '').trim().toUpperCase() || (item.quoteId || '');
}

function sameCoin(left: BookHolding, right: BookHolding): boolean {
  const a = coinCode(left);
  const b = coinCode(right);
  return Boolean(a) && a === b;
}

/** La cantidad que ha entrado cabe en una bolsa tuya de otra cuenta, con un margen por la foto. */
export function bagFits(delta: number, bag: number, price: number): boolean {
  return Math.abs(delta - bag) * price <= Math.max(5, bag * price * 0.08);
}

export function homesOf(rows: BookHolding[], coin: BookHolding, accountId: string): BookHolding[] {
  return rows.filter((item) => item._id !== coin._id && String(item.accountId) !== accountId && item.quantity > 1e-8 && sameCoin(item, coin));
}

export function homesByCode(rows: BookHolding[], code: string, accountId: string): BookHolding[] {
  return rows.filter((item) => String(item.accountId) !== accountId && item.quantity > 1e-8 && coinCode(item) === code);
}

export function holdingWorth(item: BookHolding): number {
  const price = item.unitMarketValue ?? 0;
  if (item.quantity > 1e-8 && price > 0) return item.quantity * price;
  return item.costBasis ?? 0;
}

/** El valor de la foto cabe en una bolsa tuya, en cantidad o en euros. */
function eurosFit(got: number, bag: number): boolean {
  return bag > 0 && Math.abs(got - bag) <= Math.max(5, bag * 0.08);
}

export function readAmount(raw: string): number {
  const token = raw.trim().replace(/\s/g, '').replace(/−/g, '-').replace(/^\+/, '');
  if (token.includes(',')) return Number(token.replace(/\./g, '').replace(',', '.'));
  return Number(token);
}

const quoted = (item: BookHolding) => item.quoteSource === 'coingecko' || item.quoteSource === 'yahoo';

/** De dónde sale una línea nueva: de otra bolsa igual, o del efectivo de esta cartera. */
export function arrivalOf(line: CaptureLine, mine: BookHolding[], book: BookHolding[], target: string): { kind: 'pass'; home: BookHolding } | { kind: 'buy'; spent: number } | { kind: 'same' } | null {
  const amount = readAmount(line.amount);
  if (!(amount > 0) || isCashName(line.name) || line.cash) return null;
  const gain = line.gain.trim() ? readAmount(line.gain) : null;
  const cost = gain != null && Number.isFinite(gain) ? cents(amount - gain) : null;
  const found = holdingFor(mine, line.name);
  const here = found ? holdingWorth(found) : 0;
  const extra = found ? amount - here : amount;
  const noise = Math.max(1, amount * 0.005);
  if (found && Math.abs(extra) <= noise) return { kind: 'same' };
  if (found && extra < -noise) return null;
  const spent = !found
    ? cents(cost != null && cost > 0 ? cost : amount)
    : cents(cost != null && cost - (found.costBasis ?? 0) > 0.5 ? cost - (found.costBasis ?? 0) : extra);
  const ticker = tickerOf(line.name);
  const homes = (ticker ? homesByCode(book, ticker, target) : book.filter((item) => String(item.accountId) !== target && item.quantity > 1e-8 && fold(item.name) === fold(line.name)))
    .filter((item) => eurosFit(found ? extra : amount, holdingWorth(item)))
    .sort((a, b) => Math.abs(holdingWorth(a) - (found ? extra : amount)) - Math.abs(holdingWorth(b) - (found ? extra : amount)));
  if (homes[0]) return { kind: 'pass', home: homes[0] };
  if (!(spent > 0)) return null;
  return { kind: 'buy', spent };
}

/** Las bolsas de otras cuentas que explican la foto. Vacío si no hay duda. */
export function originHomes(positions: CaptureLine[], mine: BookHolding[], book: BookHolding[], target: string, empty: boolean): BookHolding[] {
  const foundHomes: BookHolding[] = [];
  const push = (homes: BookHolding[]) => {
    for (const home of homes) if (!foundHomes.some((item) => item._id === home._id)) foundHomes.push(home);
  };
  for (const line of positions) {
    const amount = readAmount(line.amount);
    const found = holdingFor(mine, line.name);
    const price = found?.unitMarketValue ?? 0;
    if (found && quoted(found) && price > 0) {
      const nextQty = amount / price;
      const extra = (nextQty - found.quantity) * price;
      const noise = Math.max(1, amount * 0.005);
      const homes = homesOf(book, found, target);
      if (extra > noise) push(homes.filter((item) => bagFits(nextQty - found.quantity, item.quantity, price)));
      else if (extra < -noise && nextQty * price <= noise) push(homes);
      continue;
    }
    const ticker = line.assetClass === 'crypto' ? tickerOf(line.name) : null;
    if (!ticker) continue;
    const live = book.find((item) => item.quoteSource === 'coingecko' && (item.unitMarketValue ?? 0) > 0 && (tickerOf(item.name) === ticker || (item.symbol || '').toUpperCase() === ticker));
    if (!live?.unitMarketValue) continue;
    const quantity = amount / live.unitMarketValue;
    push(homesByCode(book, ticker, target).filter((item) => bagFits(quantity, item.quantity, live.unitMarketValue || 0)));
  }
  if (empty) {
    for (const item of mine) {
      if (!(quoted(item) && item.quantity > 1e-8 && (item.unitMarketValue ?? 0) > 0)) continue;
      push(homesOf(book, item, target));
    }
  }
  return foundHomes;
}

export function otherAccount<T extends { id: string; name: string; platform?: string }>(name: string, rows: T[], currentId: string): T | null {
  const folded = fold(name);
  const hits = rows.filter((account) => {
    if (account.id === currentId) return false;
    return [account.name, account.platform || ''].some((label) => {
      const key = fold(label);
      return key.length >= 3 && folded.includes(key);
    });
  });
  return hits.sort((a, b) => fold(b.name).length - fold(a.name).length)[0] || null;
}

/** Clasificación de las líneas revisadas (la misma que la pantalla). */
export function sortCapture(filled: CaptureLine[]) {
  const positions = filled.filter((line) => readAmount(line.amount) > 0 && !isCashName(line.name) && !line.cash);
  const cash = filled.filter((line) => isCashName(line.name));
  const flows = filled.filter((line) => line.cash || (readAmount(line.amount) < 0 && !isCashName(line.name)));
  const pulls = filled.filter((line) => readAmount(line.amount) < 0 && isLiquidName(line.name) && !isCashName(line.name));
  return { positions, cash, flows, pulls };
}

/** Construye el plan. Devuelve `ask-origin` si hay que preguntar antes de dónde sale lo nuevo (como antes). */
export function buildCapturePlan(input: CaptureInput): CapturePlan {
  const { lines: filled, chosen, fresh, accounts, today } = input;
  if ((!chosen && !fresh) || !filled.length) return { kind: 'invalid' };
  const { positions, cash, flows, pulls } = sortCapture(filled);
  const liquidIn = cash.filter((line) => readAmount(line.amount) > 0);
  const liquidOut = cash.filter((line) => readAmount(line.amount) < 0);
  const accountCurrency = (chosen?.currency || 'EUR').toUpperCase();
  // Sin id todavía: la cuenta nueva no coincide con ninguna existente.
  const target = chosen?.id || '';
  let tracking = chosen?.tracking || fresh?.tracking || 'positions';
  let pocket = chosen?.balance ?? 0;
  const previousCash = pocket;
  if (liquidIn.length) pocket = Math.max(...liquidIn.map((line) => readAmount(line.amount)));
  if (liquidOut.length) pocket = Math.max(0, cents(pocket + liquidOut.reduce((sum, line) => sum + readAmount(line.amount), 0)));
  if (flows.length) pocket = Math.max(0, cents(pocket + flows.reduce((sum, line) => sum + readAmount(line.amount), 0)));
  const cashAtZero = cash.some((line) => readAmount(line.amount) === 0);
  if (!liquidIn.length && !liquidOut.length && !flows.length && cashAtZero) pocket = 0;
  const touchedCash = liquidIn.length > 0 || liquidOut.length > 0 || flows.length > 0 || cashAtZero;
  const cashUp = touchedCash ? pocket - previousCash : 0;
  const body: ImportBody = { account: chosen ? { id: chosen.id } : { new: { name: '', platform: '', kind: '', tracking: 'positions', currency: 'EUR' } }, lines: [], flows: [] };

  if (!chosen && fresh) {
    const onlyMoves = flows.length > 0 && positions.length === 0 && pulls.length === 0;
    const onlyBalance = (fresh.tracking === 'balance' || flows.length > 0) && positions.length === 0 && pulls.length === 0;
    tracking = onlyBalance ? 'balance' : 'positions';
    const opening = onlyMoves ? 0 : onlyBalance ? Math.max(0, filled[0] ? readAmount(filled[0].amount) : 0) : touchedCash ? pocket : 0;
    body.account = { new: { name: fresh.name, platform: fresh.name, kind: fresh.kind, tracking, currency: 'EUR', balance: opening } };
  }

  // Lista de actividad (sin posiciones): cada línea es un movimiento; lo ya apuntado no se repite.
  if (flows.length && positions.length === 0) {
    const coins = input.book.filter((item) => String(item.accountId) === target && target !== '').map((item) => ({ ...item }));
    const seen = new Map<string, number>();
    const flowKey = (type: string, amount: number, description: string) => `${type}|${amount.toFixed(2)}|${description.trim().toLowerCase().replace(/\s+/g, ' ')}`;
    const tradeKey = (type: string, holdingId: string, amount: number) => `${type}|${holdingId}|${amount.toFixed(2)}`;
    for (const move of chosen ? input.recent : []) {
      if (String(move.accountId) !== target) continue;
      if ((move.type === 'buy' || move.type === 'sell') && move.holdingId) {
        const key = tradeKey(move.type, String(move.holdingId), move.amount);
        seen.set(key, (seen.get(key) || 0) + 1);
        continue;
      }
      if (move.date.slice(0, 10) !== today) continue;
      const key = flowKey(move.type, move.amount, move.description || '');
      seen.set(key, (seen.get(key) || 0) + 1);
    }
    for (const line of flows) {
      const amount = readAmount(line.amount);
      if (!Number.isFinite(amount) || amount === 0) continue;
      const coin = tickerOf(line.name) && !isLiquidName(line.name) ? holdingFor(coins, line.name) : undefined;
      const price = coin?.unitMarketValue ?? 0;
      if (coin && price > 0) {
        // Una línea de cripto en la lista es una compra o una venta de esa moneda, no dinero que entra o sale.
        const side = amount < 0 ? 'buy' : 'sell';
        const key = tradeKey(side, coin._id, Math.abs(amount));
        const already = seen.get(key) || 0;
        if (already > 0) {
          seen.set(key, already - 1);
          continue;
        }
        const quantity = Math.abs(amount) / price;
        if (tradeWorks(coin, side, quantity, accountCurrency)) {
          body.flows.push({ kind: side, amount: cents(Math.abs(amount)), description: `${side === 'buy' ? 'Compra' : 'Venta'} de ${coin.name.trim()}`, holdingId: coin._id, quantity: qty8(quantity) });
          coin.quantity += side === 'buy' ? quantity : -quantity;
          continue;
        }
      }
      const chosenOther = accounts.find((account) => account.id === input.counterFor[line.key]);
      const other = chosenOther && chosenOther.id !== target ? chosenOther : otherAccount(line.name, accounts, target);
      const type = other ? 'transfer' : amount < 0 ? 'withdrawal' : 'deposit';
      const key = flowKey(type, Math.abs(amount), line.name);
      const already = seen.get(key) || 0;
      if (already > 0) {
        seen.set(key, already - 1);
        continue;
      }
      const description = line.name.trim();
      if (other) body.flows.push({ kind: amount < 0 ? 'transferOut' : 'transferIn', amount: Math.abs(amount), description, otherAccountId: other.id });
      else body.flows.push({ kind: amount < 0 ? 'withdrawal' : 'deposit', amount: Math.abs(amount), description });
      seen.set(key, 0);
    }
    return { kind: 'plan', body };
  }
  if (!chosen && fresh && tracking === 'balance') return { kind: 'plan', body };
  if (chosen && tracking === 'balance' && positions.length === 0) {
    const delta = pulls.reduce((sum, line) => sum + readAmount(line.amount), 0);
    body.cash = Math.max(0, cents(pocket + delta));
    return { kind: 'plan', body };
  }

  const asNew = input.origin === 'new';
  const book = input.book.map((item) => ({ ...item, accountId: String(item.accountId) }));
  const mine = book.filter((item) => item.accountId === target && target !== '');
  const asksOrigin = Boolean(chosen) && tracking !== 'balance' && (positions.length > 0 || (positions.length === 0 && touchedCash && pocket === 0));
  if (asksOrigin && !input.origin) {
    const homes = originHomes(positions, mine, book, target, positions.length === 0 && touchedCash && pocket === 0);
    if (homes.length) return { kind: 'ask-origin', homes };
  }
  if (chosen && tracking === 'balance') body.account = { id: chosen.id, tracking: 'positions' };

  const out = body.lines;
  /** Línea sobre una pieza que ya existe: lo que se vio y lo que queda. */
  const onHolding = (found: BookHolding, next: Omit<ImportLineBody, 'holdingId' | 'expectedQuantity'>) => {
    out.push({ holdingId: found._id, expectedQuantity: qty8(found.quantity), ...next });
    found.quantity = next.quantity;
  };
  const pass = (source: BookHolding, quantity: number) => {
    source.quantity = Math.max(0, qty8(source.quantity - quantity));
  };
  let cashShift = 0;
  for (const line of positions) {
    const amount = readAmount(line.amount);
    const gain = line.gain.trim() ? readAmount(line.gain) : null;
    const cost = gain != null && Number.isFinite(gain) ? cents(amount - gain) : null;
    const found = holdingFor(mine, line.name);
    const price = found?.unitMarketValue ?? 0;
    const funded: Funding | null = (() => {
      const arrivalNow = arrivalOf(line, mine, book, target);
      if (arrivalNow?.kind !== 'buy') return null;
      if (input.giftKeys[line.key] || input.cameFrom === 'new') return 'new';
      return input.cameFrom && input.cameFrom !== target ? { fromAccountId: input.cameFrom } : null;
    })();
    if (found && quoted(found) && price > 0) {
      // Con cotización en vivo la foto no pisa el precio. Si la diferencia es una bolsa tuya en otra cuenta, es un traspaso.
      const nextQty = amount / price;
      const extra = (nextQty - found.quantity) * price;
      const noise = Math.max(1, amount * 0.005);
      const costNow = found.costBasis ?? 0;
      if (extra > noise) {
        const delta = nextQty - found.quantity;
        const home = homesOf(book, found, target)
          .filter((item) => bagFits(delta, item.quantity, price))
          .sort((a, b) => Math.abs(a.quantity - delta) - Math.abs(b.quantity - delta))[0];
        if (!asNew && home) {
          const moved = home.quantity;
          onHolding(found, { quantity: qty8(found.quantity + moved), change: 'transfer', fromHoldingId: home._id, spentEur: Math.max(0.01, cents(moved * price)) });
          pass(home, moved);
          continue;
        }
        const spent = cents(cost != null && cost - costNow > 0.5 ? cost - costNow : extra);
        const quantity = qty8(found.quantity + qty8(nextQty - found.quantity));
        if (funded) {
          onHolding(found, { quantity, change: 'buy', spentEur: spent, funding: funded });
          continue;
        }
        const works = tradeWorks(found, 'buy', nextQty - found.quantity, accountCurrency);
        onHolding(found, { quantity, change: 'buy', spentEur: spent, funding: works ? 'cash' : 'history' });
        if (works) cashShift -= spent;
      } else if (extra < -noise) {
        const proceeds = -extra;
        const gone = nextQty * price <= noise;
        const cashed = touchedCash && cashUp >= proceeds * 0.5;
        const home = !asNew && gone && !cashed ? [...homesOf(book, found, target)].sort((a, b) => b.quantity - a.quantity)[0] : undefined;
        if (home) {
          const moved = found.quantity;
          onHolding(found, { quantity: 0, change: 'transfer', toHoldingId: home._id, spentEur: Math.max(0.01, cents(moved * price)) });
          home.quantity = qty8(home.quantity + moved);
          continue;
        }
        if (!asNew && gone && !cashed) continue;
        const kept = found.quantity > 0 ? nextQty / found.quantity : 0;
        const sold = cents(proceeds);
        if (tradeWorks(found, 'sell', found.quantity - nextQty, accountCurrency)) {
          onHolding(found, { quantity: qty8(nextQty), change: 'sell', receivedEur: sold, ...(cost != null ? { costBasis: cost } : {}) });
          cashShift += sold;
        } else {
          onHolding(found, { quantity: qty8(nextQty), change: 'existing', costBasis: cents(cost ?? costNow * kept) });
        }
      } else if (cost != null && Math.abs(cost - costNow) > 0.5) {
        onHolding(found, { quantity: found.quantity, change: 'existing', costBasis: cost });
      }
      continue;
    }
    if (found) {
      const qty = found.quantity > 0 ? found.quantity : 1;
      onHolding(found, { quantity: qty, change: 'existing', unitMarketValue: amount / qty, update: { name: line.name.trim(), assetClass: line.assetClass }, ...(cost != null && cost >= 0 ? { costBasis: cost } : {}) });
      continue;
    }
    const ticker = line.assetClass === 'crypto' ? tickerOf(line.name) : null;
    const coinId = ticker ? COINGECKO_ID[ticker] : undefined;
    const live = coinId ? book.find((item) => item.quoteSource === 'coingecko' && (item.unitMarketValue ?? 0) > 0 && (tickerOf(item.name) === ticker || (item.symbol || '').toUpperCase() === ticker)) : undefined;
    if (ticker && coinId && live?.unitMarketValue) {
      const fresh = { name: line.name.trim(), symbol: ticker, assetClass: 'crypto', currency: 'EUR', quoteSource: 'coingecko', quoteId: coinId };
      const quantity = qty8(amount / live.unitMarketValue);
      const home = homesByCode(book, ticker, target)
        .filter((item) => bagFits(quantity, item.quantity, live.unitMarketValue || 0))
        .sort((a, b) => Math.abs(a.quantity - quantity) - Math.abs(b.quantity - quantity))[0];
      if (!asNew && home) {
        out.push({ new: fresh, quantity: home.quantity, change: 'transfer', fromHoldingId: home._id, spentEur: Math.max(0.01, cents(home.quantity * live.unitMarketValue)) });
        pass(home, home.quantity);
        continue;
      }
      const spent = cents(cost != null && cost > 0 ? cost : amount);
      if (funded) {
        out.push({ new: fresh, quantity, change: 'buy', spentEur: spent, funding: funded });
        continue;
      }
      const works = accountCurrency === 'EUR';
      out.push({ new: fresh, quantity, change: 'buy', spentEur: spent, funding: works ? 'cash' : 'history' });
      if (works) cashShift -= spent;
      continue;
    }
    const arrival = !asNew ? arrivalOf(line, mine, book, target) : null;
    const spent = cents(cost != null && cost > 0 ? cost : amount);
    const manual = { name: line.name.trim(), symbol: ticker || '', assetClass: line.assetClass, currency: 'EUR' };
    if (arrival?.kind === 'pass') {
      const moved = arrival.home.quantity;
      out.push({ new: manual, quantity: moved, unitMarketValue: moved > 0 ? amount / moved : amount, change: 'transfer', fromHoldingId: arrival.home._id, spentEur: Math.max(0.01, cents(holdingWorth(arrival.home))) });
      pass(arrival.home, moved);
      continue;
    }
    if (funded && spent > 0) {
      out.push({ new: manual, quantity: 1, unitMarketValue: amount, change: 'buy', spentEur: spent, funding: funded });
      continue;
    }
    if (accountCurrency === 'EUR' && spent > 0) {
      out.push({ new: manual, quantity: 1, unitMarketValue: amount, change: 'buy', spentEur: spent, funding: 'cash' });
      cashShift -= spent;
    } else {
      out.push({ new: manual, quantity: 1, unitMarketValue: amount, change: 'existing', ...(spent > 0 ? { costBasis: spent } : {}) });
    }
  }
  if (positions.length === 0 && touchedCash && pocket === 0) {
    // Cartera vacía en la foto: lo que había se ha ido a otra bolsa propia, o se ha vendido.
    const liveRows = mine.filter((item) => quoted(item) && item.quantity > 1e-8 && (item.unitMarketValue ?? 0) > 0);
    const worth = liveRows.reduce((sum, item) => sum + item.quantity * (item.unitMarketValue || 0), 0);
    const cashed = worth > 0 && cashUp >= worth * 0.5;
    for (const item of liveRows) {
      const value = item.quantity * (item.unitMarketValue || 0);
      const home = [...homesOf(book, item, target)].sort((a, b) => b.quantity - a.quantity)[0];
      if (!asNew && !cashed && home) {
        const moved = item.quantity;
        onHolding(item, { quantity: 0, change: 'transfer', toHoldingId: home._id, spentEur: Math.max(0.01, cents(value)) });
        home.quantity = qty8(home.quantity + moved);
      } else if ((cashed || asNew) && tradeWorks(item, 'sell', item.quantity, accountCurrency)) {
        onHolding(item, { quantity: 0, change: 'sell', receivedEur: cents(value) });
        cashShift += cents(value);
      }
    }
  }
  let loose = 0;
  for (const line of pulls) {
    const amount = readAmount(line.amount);
    const found = mine.find((item) => item.name.trim().toLowerCase() === line.name.trim().toLowerCase());
    if (!found) {
      loose += amount;
      continue;
    }
    const qty = found.quantity > 0 ? found.quantity : 1;
    const worth = (found.unitMarketValue || 0) * qty;
    const next = Math.max(0, cents(worth + amount));
    onHolding(found, { quantity: qty, change: 'existing', unitMarketValue: next / qty, update: { name: line.name.trim(), assetClass: line.assetClass } });
  }
  // Si la foto trae el efectivo, ese es el bueno (después de compras y ventas); si no, lo mueven las compras y ventas.
  if (touchedCash) body.cash = Math.max(0, cents(pocket + loose));
  else if (loose !== 0) body.cashAdjust = cents(loose);
  void cashShift;
  return { kind: 'plan', body };
}

/** Lo que el libro aceptaría como compra o venta (misma moneda y, al vender, cantidad suficiente). */
function tradeWorks(holding: BookHolding, side: 'buy' | 'sell', quantity: number, accountCurrency: string): boolean {
  if (!(quantity > 0)) return false;
  if ((holding.currency || 'EUR').toUpperCase() !== accountCurrency) return false;
  return side === 'buy' || quantity - holding.quantity <= 1e-8;
}
