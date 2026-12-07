import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { api } from '@/lib/api';
import { amountFormat } from './format';
import { moneyFromText } from './amount-input';

export type MarketCode = 'EUR' | 'USD';

const KEY = 'pat_market_ccy';

type Rate = { code: MarketCode; usdPerEur: number };

const fallback: Rate = { code: 'EUR', usdPerEur: 0 };
let current: Rate = fallback;

function readCode(): MarketCode {
  try {
    return localStorage.getItem(KEY) === 'USD' ? 'USD' : 'EUR';
  } catch {
    return 'EUR';
  }
}

function dollars(): boolean {
  return current.code === 'USD' && current.usdPerEur > 0;
}

export function marketCode(): MarketCode {
  return current.code;
}

export function marketMark(): '€' | '$' {
  return dollars() ? '$' : '€';
}

export function marketReady(): boolean {
  return current.code === 'EUR' || current.usdPerEur > 0;
}

const MONEY = new Map<string, Intl.NumberFormat>();

export function marketMoney(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return '—';
  const shown = dollars() ? value * current.usdPerEur : value;
  const abs = Math.abs(shown);
  const digits = abs >= 1 ? 2 : abs >= 0.01 ? 4 : 6;
  const currency = dollars() ? 'USD' : 'EUR';
  const key = `${currency}:${digits}`;
  let format = MONEY.get(key);
  if (!format) {
    // «235,63 $» y no «235,63 US$»: símbolo corto, como el del selector.
    format = amountFormat({ style: 'currency', currency, currencyDisplay: 'narrowSymbol', minimumFractionDigits: 2, maximumFractionDigits: digits });
    MONEY.set(key, format);
  }
  return format.format(shown);
}

export function marketDisplay(eur: number, digits = 2): string {
  const shown = dollars() ? eur * current.usdPerEur : eur;
  const scale = 10 ** digits;
  return String(Math.round(shown * scale) / scale);
}

export function marketToEur(amount: number): number {
  if (!dollars()) return amount;
  return amount / current.usdPerEur;
}

function scaleAmount(value: string, factor: number): string {
  const number = moneyFromText(value);
  if (!(number > 0) || !Number.isFinite(factor) || factor === 1) return value;
  return String(Math.round(number * factor * 100) / 100);
}

/** Al cambiar €/$, los importes que ya están escritos en un formulario siguen el cambio. */
export function useRescaleAmounts(...setters: Array<(update: (value: string) => string) => void>): void {
  const mark = marketMark();
  const previous = useRef(mark);
  const sets = useRef(setters);
  sets.current = setters;
  useEffect(() => {
    if (previous.current === mark) return;
    const rate = current.usdPerEur;
    const factor = previous.current === '€' && mark === '$' ? rate : previous.current === '$' && mark === '€' && rate > 0 ? 1 / rate : 1;
    previous.current = mark;
    if (!(factor > 0) || factor === 1) return;
    for (const set of sets.current) set((value) => scaleAmount(value, factor));
  }, [mark]);
}

const CurrencyContext = createContext<{ code: MarketCode; setCode: (code: MarketCode) => void } | null>(null);

export function useMarketCode(): { code: MarketCode; setCode: (code: MarketCode) => void } {
  const value = useContext(CurrencyContext);
  if (!value) return { code: current.code, setCode: () => undefined };
  return value;
}

const RATE_KEY = 'pat_usd_per_eur';

/** Último cambio conocido (de una visita anterior): los precios en dólares salen al momento y luego se afinan. */
function storedRate(): number {
  try {
    const value = Number(localStorage.getItem(RATE_KEY));
    return value > 0.2 && value < 5 ? value : 0;
  } catch {
    return 0;
  }
}

/**
 * Cambio del dólar, del servidor (/api/market/fx). Antes se pedía a /api/fx, que no existe, y el plan B (ir directo
 * al proveedor desde el navegador) lo bloquea la política de seguridad: el selector $ se quedaba «buscando el cambio».
 */
async function loadDollar(): Promise<number | null> {
  try {
    const board = await api<{ coins?: { code: string; perEur: number }[] }>('/api/market/fx');
    const usd = board.coins?.find((coin) => coin.code === 'USD');
    return usd && usd.perEur > 0 ? usd.perEur : null;
  } catch {
    return null;
  }
}

export function MarketCurrency({ children }: { children: ReactNode }) {
  const [code, setCodeState] = useState<MarketCode>(readCode);
  const [usdPerEur, setUsdPerEur] = useState(storedRate);
  current = { code, usdPerEur };

  useEffect(() => {
    let cancel = false;
    let timer = 0;
    let tries = 0;
    const pull = () => {
      void loadDollar().then((rate) => {
        if (cancel) return;
        if (rate) {
          setUsdPerEur(rate);
          try { localStorage.setItem(RATE_KEY, String(rate)); } catch { /* sin almacenamiento */ }
        } else if (tries++ < 4) {
          // El servidor puede no tener el cambio todavía: se reintenta (4 s, 8 s, 16 s, 32 s).
          timer = window.setTimeout(pull, 4_000 * 2 ** (tries - 1));
        }
      });
    };
    pull();
    return () => { cancel = true; window.clearTimeout(timer); };
  }, []);

  const setCode = (next: MarketCode) => {
    try { localStorage.setItem(KEY, next); } catch { /* el navegador puede bloquear el almacenamiento */ }
    setCodeState(next);
  };

  return <CurrencyContext.Provider value={{ code, setCode }}>{children}</CurrencyContext.Provider>;
}
