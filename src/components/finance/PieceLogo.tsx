import { Mark } from '@/components/market/MarketParts';

const KIND: Record<string, string> = { crypto: 'crypto', etf: 'etf', stock: 'stock', fund: 'etf' };

/** Logo de una pieza (posición) con la misma cadena de logos de Mercado (D061). */
export function PieceLogo({ name, symbol, image, assetClass, size = 28 }: { name: string; symbol?: string | null; image?: string | null; assetClass?: string | null; size?: number }) {
  const kind = KIND[assetClass || ''] || '';
  return <Mark image={image || null} symbol={symbol || name} name={name} ticker={kind && kind !== 'crypto' ? symbol || null : null} kind={kind || undefined} size={size} neutral={!image && !kind} />;
}
