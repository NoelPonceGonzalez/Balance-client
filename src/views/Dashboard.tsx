import { extrasThatCount } from '@/lib/extras';
import { cachedApi, peek } from '@/lib/query';
import { captureFlip, playFlip } from '@/lib/flip';
import { startTransition, forwardRef, memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type Dispatch, type PointerEvent as ReactPointerEvent, type ReactNode, type SetStateAction } from 'react';
import { matchesSearch, useDockSearch } from '@/components/dock/dock-search';
import { bindHold, HoldMenu, holdItemClass, placeMenu } from '@/components/HoldMenu';
import { AnimatePresence, motion, useReducedMotion, useTransform, type MotionValue } from 'motion/react';
import { ArrowUpDown, ChevronLeft, ChevronRight, Eye, EyeOff, Pencil, Plus, Search, Star, Tag, Trash2 } from 'lucide-react';
import { PlatformLogo } from '@/components/PlatformLogo';
import { HomeGlance } from '@/components/HomeGlance';
import { QuietLoad, markReady, arriveTokenNow } from '@/components/QuietLoad';
import { QuickSplit } from '@/components/QuickSplit';
import { Modal } from '@/components/Modal';
import { Button } from '@/components/ui/Button';
import { Field, Input, fieldClass } from '@/components/ui/Input';
import { api, ApiError } from '@/lib/api';
import { formatDay, formatEur, formatNumber, formatPct, formatPrice, formatSignedEur } from '@/lib/format';
import { PLATFORM_COLORS } from '@/lib/platform-colors';
import { findPlatform } from '@/lib/platforms';
import { accountProducts, KIND_LABEL, kindClass, kindFromClass, partSection, type ProductKind, type ProductSection } from '@/lib/products';
import { skinArt, skinArtSteam } from '@/lib/skin-art';
import { shapeLine } from '@/lib/shape-line';
import { cn } from '@/lib/utils';
import { rankedOffers, watchListings, watchOfferSkips } from '@/components/OfferNotice';
import { useOpenOffer } from '@/components/offer-focus';
import type { AppNotification, DashboardData } from '@/lib/types';
import { useHideChrome, useShellActions } from '@/components/Shell';
import { LineRangeTabs, inLineRange, type LineRangeId } from '@/components/LineRanges';
import { CashChart, Wallets, type LinePoint } from '@/views/Wallets';
import { SkinSearch, wearName, type SkinPhase } from '@/components/SkinSearch';
import { OriginPicker } from '@/components/OriginMark';
import { glide, jelly, quickOut, softSpring, SPRING_EASE } from '@/lib/motion';
import { ChartToggle, RangeBar, ScopeTabs, createScrub, useResumenSurface, useScrub, useShellScroll, type ScrubStore } from '@/components/ResumenParts';
import { WealthSheet } from '@/components/finance/WealthSheet';
import { InvestmentsSheet } from '@/components/finance/InvestmentsSheet';
import { FinanceSheet } from '@/components/finance/FinanceSheet';
const HIDE_KEY = 'pat_hide_money';
const SORT_KEY = 'pat_dash_sort';

type SortMode = 'amount' | 'profit-desc' | 'profit-asc';

const SORTS: { id: SortMode; label: string }[] = [
  { id: 'amount', label: 'Más cantidad' },
  { id: 'profit-desc', label: 'Mayor beneficio' },
  { id: 'profit-asc', label: 'Menor beneficio' },
];

interface Frame {
  text: string;
  className: string;
}

type PartGroup = 'cash' | 'crypto' | 'etf' | 'stock' | 'personal_good' | 'other';

interface AccountPart {
  label: string;
  eur: number;
  group?: string;
  section?: string;
  costEur?: number | null;
  detail?: string;
  image?: string | null;
  id?: string | null;
  quantity?: number;
  followMarket?: boolean;
  quoteSource?: string | null;
  quoteId?: string | null;
  moves?: { at: string; spentEur: number; quantity: number }[];
}

interface PieceDraft {
  id: string | null;
  accountId: string;
  accountName: string;
  skins: boolean;
  assetClass: string;
  name: string;
  floatText: string;
  quantity: string;
  cost: string;
  value: string;
  followMarket: boolean;
  marketName: string;
  wears: string[];
  image: string | null;
  phases: SkinPhase[];
  phasePaint: number | null;
  rank: string;
  boughtAt: string;
  receiveMode: 'market' | 'manual';
  quoteSource: '' | 'coingecko' | 'yahoo';
  quoteId: string;
  extraSpent: string;
  preview: { priceEur: number; quantity: number; note: string } | null;
  kinds: ProductKind[];
  kind: ProductKind;
  section: string;
  sectionLabel: string;
}

function localStamp(date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function isMarketClass(assetClass: string): boolean {
  return assetClass === 'crypto' || assetClass === 'etf' || assetClass === 'stock';
}

function withWorldRank(name: string, rank: string): string {
  const base = name.replace(/\s+#\s*\d{1,5}\s*$/g, '').trim();
  const digits = rank.trim();
  if (!digits) return base;
  const next = `${base} #${digits}`;
  return next.length <= 80 ? next : base;
}

function totalOnly(kind: ProductKind): boolean {
  return !isMarketClass(kindClass(kind)) && kind !== 'skin';
}

function knownCoin(name: string): string | null {
  const key = name.trim().toLowerCase();
  const coins: Record<string, string> = { btc: 'bitcoin', bitcoin: 'bitcoin', eth: 'ethereum', ethereum: 'ethereum', sol: 'solana', solana: 'solana' };
  return coins[key] || null;
}

interface Side {
  group: string;
  title: string;
  items: AccountPart[];
  total: number;
  invested: number | null;
  gain: number | null;
  icon?: string;
  hint?: string;
}

const GROUP_ORDER: PartGroup[] = ['cash', 'crypto', 'etf', 'stock', 'personal_good', 'other'];

function brandColor(name: string): string {
  const platform = findPlatform(name);
  return (platform && PLATFORM_COLORS[platform.id]) || '#1C1C1E';
}

function channel(hex: string): { r: number; g: number; b: number } | null {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return null;
  const value = Number.parseInt(clean, 16);
  if (!Number.isFinite(value)) return null;
  return { r: (value >> 16) & 255, g: (value >> 8) & 255, b: value & 255 };
}

function isLight(hex: string): boolean {
  const rgb = channel(hex);
  if (!rgb) return false;
  return (rgb.r * 299 + rgb.g * 587 + rgb.b * 114) / 1000 > 210;
}

function prefersStill(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function motionOff(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function Turn({ amount, pct, beat, hidden, className }: { amount: number; pct: number | null; beat: number; hidden: boolean; className?: string }) {
  const frames = pct != null ? [formatPct(pct), formatSignedEur(amount)] : [formatSignedEur(amount)];
  const text = hidden ? '*****' : frames[Math.abs(beat) % frames.length];
  return <Flip id={hidden ? 'hidden' : text} className={className}>{text}</Flip>;
}

function Flip({ id, className, children }: { id: string; className?: string; children: ReactNode }) {
  if (motionOff()) return <span className={className}>{children}</span>;
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.span key={id} initial={{ opacity: 0, y: 8, scale: 0.85 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -6, scale: 0.9, transition: quickOut }} transition={jelly} className={cn('inline-block', className)}>
        {children}
      </motion.span>
    </AnimatePresence>
  );
}

const pageMove = { duration: 0.55, ease: [0.22, 1, 0.36, 1] as const };

const ScreenSwap = forwardRef<HTMLDivElement, { className?: string; children?: ReactNode; dir?: number }>(function ScreenSwap({ className, children, dir = 0, ...rest }, ref) {
  const still = motionOff();
  return (
    <motion.div
      ref={ref}
      className={className}
      initial={still ? false : { opacity: 0, x: dir * 28 }}
      animate={{ opacity: 1, x: 0 }}
      exit={still ? { opacity: 0 } : { opacity: 0, x: dir * -14, transition: { duration: 0.28, ease: [0.4, 0, 1, 1] } }}
      transition={still ? { duration: 0 } : dir ? { opacity: pageMove, x: softSpring } : pageMove}
      {...rest}
    >
      {children}
    </motion.div>
  );
});

function AccountFold({ open, children }: { open: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const ready = useRef(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!ready.current || prefersStill()) {
      ready.current = true;
      el.style.transition = '';
      el.style.height = open ? 'auto' : '0px';
      return;
    }
    const from = el.getBoundingClientRect().height;
    el.getAnimations().forEach((item) => item.cancel());
    el.style.height = 'auto';
    const to = open ? el.scrollHeight : 0;
    el.style.height = `${from}px`;
    if (Math.abs(from - to) < 1) {
      el.style.height = open ? 'auto' : '0px';
      return;
    }
    const animation = el.animate(
      [{ height: `${from}px` }, { height: `${to}px` }],
      { duration: open ? 560 : 300, easing: open ? SPRING_EASE : 'cubic-bezier(0.32, 0.72, 0, 1)', fill: 'forwards' },
    );
    let alive = true;
    const finish = () => {
      if (!alive) return;
      alive = false;
      animation.onfinish = null;
      animation.cancel();
      el.style.height = open ? 'auto' : '0px';
    };
    animation.onfinish = finish;
    animation.finished.then(finish).catch(() => {});
    return () => {
      alive = false;
      animation.onfinish = null;
      animation.cancel();
    };
  }, [open]);
  return (
    <div ref={ref} className={cn('overflow-hidden', !open && 'pointer-events-none')} inert={!open}>
      {children}
    </div>
  );
}

// D040 (resuelta en la corrección de fluidez): los importes ya no cuentan desde cero. Se pinta la cifra real en
// el primer fotograma en que existe y la primera vez de la sesión aparece con un fundido corto (`amount-in`, solo
// opacidad: lo anima el compositor y no mueve la geometría). Al volver al Resumen, con datos nuevos o durante el
// scrub no hay animación ni importes intermedios. useRise queda solo para el anillo (Donut, protegido por D013).
let amountsShown = false;

function useRise(target: number, play: boolean, duration = 1100, delay = 0, stick = false) {
  const [value, setValue] = useState(() => (play && !prefersStill() ? 0 : target));
  const rose = useRef(false);
  useEffect(() => {
    if (!play || prefersStill() || (stick && rose.current)) {
      setValue(target);
      return;
    }
    rose.current = true;
    let frame = 0;
    const start = performance.now() + delay;
    const tick = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / duration));
      const eased = 1 - (1 - t) ** 3;
      setValue(target * eased);
      if (t < 1) frame = requestAnimationFrame(tick);
      else setValue(target);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, play, duration, delay, stick]);
  return value;
}

const RISING_EUR = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 });

function formatRisingEur(value: number): string {
  return RISING_EUR.format(value);
}

/** Importe real, sin conteo: `stick` y `card` se conservan en la firma (los usa la región protegida del scrub). */
function RisingAmount({ value, hidden, signed = false, delay = 0 }: { value: number; hidden: boolean; signed?: boolean; card?: boolean; delay?: number; stick?: boolean }) {
  const [arrive] = useState(() => !amountsShown && !hidden);
  useEffect(() => {
    amountsShown = true;
  }, []);
  if (hidden) return <>*****</>;
  const text = formatRisingEur(Math.abs(value));
  const sign = !signed ? '' : value > 0 ? '+' : value < 0 ? '−' : '';
  if (!arrive) return <>{sign}{text}</>;
  return (
    <span className="amount-in" style={delay ? { animationDelay: `${delay}ms` } : undefined}>
      {sign}{text}
    </span>
  );
}

const rise = glide;

function sliceInk(hex: string, dark: boolean): string {
  const rgb = channel(hex);
  if (!rgb) return dark ? '#E4E4E7' : '#3F3F46';
  const lum = (rgb.r * 299 + rgb.g * 587 + rgb.b * 114) / 1000;
  // El negro y el blanco del logo se quedan al lado del color real, lo justo para verse en el anillo y no confundirse.
  if (lum < 22) return dark ? '#F4F4F5' : '#242426';
  if (lum > 228) return dark ? '#323234' : '#D4D4D0';
  return hex;
}

function useAppDark(): boolean {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  useEffect(() => {
    const root = document.documentElement;
    const read = () => setDark(root.classList.contains('dark'));
    const watch = new MutationObserver(read);
    watch.observe(root, { attributes: true, attributeFilter: ['class'] });
    return () => watch.disconnect();
  }, []);
  return dark;
}

function Donut({ slices, hidden }: { slices: { key: string; name: string; eur: number; color: string }[]; hidden: boolean }) {
  const [picked, setPicked] = useState<string | null>(null);
  const dark = useAppDark();
  const progress = useRise(1, true, 700, 40);
  const total = slices.reduce((sum, slice) => sum + slice.eur, 0);
  const radius = 68;
  const circumference = 2 * Math.PI * radius;
  const selected = slices.find((slice) => slice.key === picked) || null;
  const share = selected && total > 0 ? Math.round((selected.eur / total) * 1000) / 10 : null;
  let cursor = 0;
  return (
    <div className="relative mx-auto h-52 w-52 sm:h-60 sm:w-60">
      <svg viewBox="0 0 200 200" className="h-full w-full" role="img" aria-label="Parte de cada cartera">
        <circle cx="100" cy="100" r={radius} fill="none" stroke="currentColor" strokeWidth="24" className="text-slate-100 dark:text-slate-800" />
        {total > 0 && slices.map((slice) => {
          const length = (slice.eur / total) * circumference * progress;
          const gap = slices.length > 1 ? 3 * progress : 0;
          const drawn = Math.max(0, length - gap);
          const on = !selected || selected.key === slice.key;
          const node = (
            <circle
              key={slice.key}
              cx="100"
              cy="100"
              r={radius}
              fill="none"
              stroke={sliceInk(slice.color, dark)}
              strokeWidth="24"
              strokeOpacity={on ? 0.92 : 0.18}
              strokeDasharray={`${drawn} ${circumference - drawn}`}
              strokeDashoffset={-cursor}
              transform="rotate(-90 100 100)"
              className="cursor-pointer"
              onClick={() => setPicked((current) => (current === slice.key ? null : slice.key))}
            >
              <title>{slice.name}</title>
            </circle>
          );
          cursor += length;
          return node;
        })}
      </svg>
      <div className="pointer-events-none absolute inset-0 grid place-items-center px-10 text-center">
        <div>
          <p className="truncate text-[13px] font-semibold text-slate-500">{selected ? selected.name : 'Total'}</p>
          <p className="text-lg font-semibold tabular-nums text-slate-900 dark:text-white">{hidden ? '*****' : `${selected && share != null ? share : 100} %`}</p>
          <p className="text-[13px] font-semibold tabular-nums text-slate-500">{hidden ? '*****' : formatEur(selected ? selected.eur : total)}</p>
        </div>
      </div>
    </div>
  );
}

function toneClass(value: number): string {
  if (value > 0) return 'text-[#16c784]';
  if (value < 0) return 'text-[#ea3943]';
  return 'text-slate-400';
}

function foldDetail(detail?: string): string {
  if (!detail) return '';
  const float = detail.match(/Float\s+\d+(?:[.,]\d+)?/i);
  return float ? float[0] : detail;
}

function pieceMove(item: AccountPart): { text: string; className: string } | null {
  if (item.costEur == null || !(item.costEur > 0)) return null;
  const gain = Math.round((item.eur - item.costEur) * 100) / 100;
  if (gain === 0) return null;
  const pct = (gain / item.costEur) * 100;
  return { text: `${formatSignedEur(gain)} · ${formatPct(pct)}`, className: toneClass(gain) };
}

/** Media de compra y, si está por debajo, cuánto tiene que subir el precio para quedar en positivo. */
function pieceAverage(item: AccountPart): string {
  const group = item.group || 'other';
  if (!['crypto', 'etf', 'stock'].includes(group) || item.costEur == null || !(item.costEur > 0) || !item.quantity || !(item.quantity > 0)) return '';
  const average = item.costEur / item.quantity;
  const price = item.eur / item.quantity;
  const shown = `Media ${formatPrice(average)}`;
  if (price >= average) return shown;
  return `${shown} · tiene que subir un ${formatNumber((average / price - 1) * 100, 1)} %`;
}

function FoldShare({ sides, color }: { sides: Side[]; color: string }) {
  const parts = sides.filter((side) => side.total > 0);
  const total = parts.reduce((sum, side) => sum + side.total, 0);
  if (parts.length < 2 || total <= 0) return null;
  const ink = isLight(color) ? '#1C1C1E' : color;
  return (
    <div className="flex h-1.5 gap-1" aria-hidden>
      {parts.map((side) => (
        <span key={side.group} className="h-full min-w-1 rounded-full" style={{ flex: side.total, background: ink }} />
      ))}
    </div>
  );
}

function framesFor(gain: number | null, gainPct: number | null): Frame[] {
  const frames: Frame[] = [];
  if (gainPct != null) frames.push({ text: formatPct(gainPct), className: toneClass(gainPct) });
  if (gain != null) frames.push({ text: formatSignedEur(gain), className: toneClass(gain) });
  if (frames.length === 0) frames.push({ text: '—', className: 'text-slate-400' });
  return frames;
}

function sideTitle(group: PartGroup, skins: boolean): string {
  if (group === 'crypto') return 'Cripto';
  if (group === 'etf') return 'ETF';
  if (group === 'stock') return 'Acciones';
  if (group === 'personal_good') return skins ? 'Skins' : 'Bienes';
  if (group === 'other') return 'Otros';
  return 'Líquido';
}

function makeSide(group: string, title: string, items: AccountPart[], section?: ProductSection | null): Side {
  const total = items.reduce((sum, item) => sum + item.eur, 0);
  const known = items.filter((item) => item.costEur != null && item.costEur > 0);
  const invested = group !== 'cash' && known.length ? known.reduce((sum, item) => sum + (item.costEur || 0), 0) : null;
  const gain = invested == null ? null : known.reduce((sum, item) => sum + item.eur - (item.costEur || 0), 0);
  return { group, title, items, total, invested, gain, icon: section?.icon, hint: section?.hint };
}

function accountSides(parts: AccountPart[], name: string, balance = 0): Side[] {
  const products = accountProducts(name);
  const skins = Boolean(products.auto);
  const sides: Side[] = [];
  const cash = parts.filter((part) => (part.group || 'other') === 'cash');
  if (cash.length) sides.push(makeSide('cash', products.cash?.title || 'Líquido', cash));
  else if (products.cash || skins) {
    const title = products.cash?.title || 'Efectivo';
    sides.push(makeSide('cash', title, [{
      label: title,
      eur: Math.round(balance * 100) / 100,
      group: 'cash',
      costEur: null,
      detail: '',
      image: null,
      id: null,
    }]));
  }
  const placed = new Map<string, AccountPart[]>();
  const loose = new Map<PartGroup, AccountPart[]>();
  for (const part of parts) {
    const group = (part.group || 'other') as PartGroup;
    if (group === 'cash') continue;
    const section = partSection(products, part);
    if (section) placed.set(section.id, [...(placed.get(section.id) || []), part]);
    else loose.set(group, [...(loose.get(group) || []), part]);
  }
  const seen = new Set<string>();
  for (const section of products.sections) {
    const items = placed.get(section.id);
    if (!items || seen.has(section.id)) continue;
    seen.add(section.id);
    sides.push(makeSide(section.id, section.label, items, section));
  }
  for (const group of GROUP_ORDER) {
    const items = loose.get(group);
    if (items) sides.push(makeSide(group, sideTitle(group, skins), items));
  }
  return sides;
}

function accountGain(account: DashboardData['accounts'][number], pnl: DashboardData['pnl']): { eur: number; percent: number | null } | null {
  const rows = pnl.filter((item) => !item.place && item.accountName === account.name && item.platform === account.platform && item.eur != null);
  if (rows.length === 0) return null;
  const eur = rows.reduce((sum, item) => sum + (item.eur ?? 0), 0);
  const invested = (account.parts || []).reduce((sum, part) => sum + (part.costEur != null && part.costEur > 0 ? part.costEur : 0), 0);
  return { eur, percent: invested > 0 ? (eur / invested) * 100 : null };
}

interface QuoteHit {
  source: 'coingecko' | 'yahoo';
  externalId: string;
  symbol: string;
  name: string;
  image?: string | null;
  kind?: 'crypto' | 'etf' | 'stock';
}

function quoteKindLabel(hit: QuoteHit): string {
  if (hit.kind === 'stock') return 'Acción';
  if (hit.kind === 'etf') return 'ETF';
  if (hit.source === 'yahoo') return 'ETF';
  return 'Cripto';
}

function quoteFallback(hit: QuoteHit): string {
  if (hit.kind === 'stock') return '/markets/stock.svg';
  if (hit.kind === 'etf' || hit.source === 'yahoo') return '/markets/etf.svg';
  return '/markets/crypto.svg';
}

function QuoteMark({ hit }: { hit: QuoteHit }) {
  const [broken, setBroken] = useState(false);
  const src = !broken && hit.image ? hit.image : quoteFallback(hit);
  return (
    <img
      src={src}
      alt=""
      referrerPolicy="no-referrer"
      onError={() => setBroken(true)}
      className={cn('h-10 w-10 shrink-0 bg-white object-cover', hit.image && !broken ? 'rounded-full' : 'rounded-xl object-contain p-1')}
    />
  );
}

function seriesGroup(assetClass: string): string {
  if (assetClass === 'crypto') return 'crypto';
  if (assetClass === 'etf' || assetClass === 'stock') return 'valores';
  if (assetClass === 'personal_good') return 'personal_good';
  return 'all';
}

function useHoldingSeries(accountId: string, holdingId: string, assetClass: string): LinePoint[] | null {
  const [points, setPoints] = useState<LinePoint[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    const group = seriesGroup(assetClass);
    api<{ points: LinePoint[] }>(`/api/wallets/series?accountId=${encodeURIComponent(accountId)}&group=${encodeURIComponent(group)}&holdingId=${encodeURIComponent(holdingId)}`)
      .then((data) => { if (!cancelled) setPoints(data.points || []); })
      .catch(() => { if (!cancelled) setPoints([]); });
    return () => { cancelled = true; };
  }, [accountId, holdingId, assetClass]);
  return points;
}

function PieceLine({ accountId, holdingId, assetClass, now }: { accountId: string; holdingId: string; assetClass: string; now: number }) {
  const points = useHoldingSeries(accountId, holdingId, assetClass);
  const [range, setRange] = useState<LineRangeId>('1A');
  const [live, setLive] = useState<number | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const ranged = points ? inLineRange(points, range) : [];
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-[2rem] font-semibold leading-none tracking-tight tabular-nums text-slate-900 dark:text-white">{formatEur(live ?? now)}</p>
        {day && <p className="text-[13px] font-semibold text-slate-400">{formatDay(day)}</p>}
      </div>
      <CashChart points={ranged} now={now} hidden={false} quiet pending={points == null} tone="ink" onValue={setLive} onDay={setDay} beforePlot={points && points.length >= 2 ? <LineRangeTabs value={range} onChange={setRange} /> : undefined} emptyText="" />
    </div>
  );
}

function PieceDialog({
  piece,
  pieceError,
  pieceDelete,
  setPiece,
  onSave,
  onDelete,
}: {
  piece: PieceDraft;
  pieceError: string;
  pieceDelete: boolean;
  setPiece: Dispatch<SetStateAction<PieceDraft | null>>;
  onSave: () => void;
  onDelete: () => void;
}) {
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<QuoteHit[]>([]);
  const [searchNote, setSearchNote] = useState('');
  const [searching, setSearching] = useState(false);
  const [showAllHits, setShowAllHits] = useState(false);
  const [rankNote, setRankNote] = useState('');
  const rankLock = useRef(piece.rank.trim() !== '');
  const rankValue = useRef(piece.rank);
  rankValue.current = piece.rank;
  const market = !piece.skins && isMarketClass(piece.assetClass);
  const spent = piece.id ? piece.extraSpent : piece.cost;
  const manualPrice = piece.receiveMode === 'manual' && Number(spent) > 0 && Number(piece.quantity) > 0 ? Number(spent) / Number(piece.quantity) : null;
  useEffect(() => {
    const text = query.trim();
    if (text.length < 2) {
      setHits([]);
      setSearchNote('');
      setSearching(false);
      setShowAllHits(false);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setSearching(true);
      setSearchNote('');
      api<{ results: QuoteHit[] }>(`/api/market/search?q=${encodeURIComponent(text)}`)
        .then((data) => {
          if (cancelled) return;
          setHits(data.results || []);
          setShowAllHits(false);
          setSearchNote(data.results?.length ? '' : 'No hay una cotización con ese nombre.');
        })
        .catch((err: unknown) => {
          if (!cancelled) setSearchNote(err instanceof Error ? err.message : 'La búsqueda no ha respondido.');
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 280);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query]);
  useEffect(() => {
    const skins = piece.skins || piece.assetClass === 'personal_good';
    const floatText = piece.floatText.trim().replace(',', '.');
    if (!skins || !/^\d+\.\d{5,}$/.test(floatText)) {
      setRankNote('');
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      const paint = piece.phasePaint == null ? '' : String(piece.phasePaint);
      const query = `label=${encodeURIComponent(piece.name)}&market=${encodeURIComponent(piece.marketName)}&float=${encodeURIComponent(floatText)}&paint=${encodeURIComponent(paint)}`;
      api<{ rank: number | null }>(`/api/market/rank?${query}`)
        .then((data) => {
          if (cancelled) return;
          if (data.rank != null && !rankLock.current) {
            setPiece((current) => (current ? { ...current, rank: String(data.rank) } : current));
            setRankNote(`Este float es el #${data.rank}. Cámbialo si no es el tuyo.`);
            return;
          }
          if (data.rank != null && String(data.rank) === rankValue.current.trim()) {
            setRankNote(`Este float es el #${data.rank}.`);
            return;
          }
          if (data.rank != null) {
            setRankNote(`Este float es el #${data.rank}. El número de abajo es el que se guarda.`);
            return;
          }
          setRankNote(rankValue.current.trim() ? 'Puedes cambiar el puesto. Se guarda el número que dejes.' : 'Con este float no sale un puesto. Escríbelo si lo sabes.');
        })
        .catch(() => {
          if (!cancelled) setRankNote(rankValue.current.trim() ? 'Puedes cambiar el puesto. Se guarda el número que dejes.' : '');
        });
    }, 400);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [piece.assetClass, piece.floatText, piece.marketName, piece.name, piece.phasePaint, piece.skins, setPiece]);
  const clearPreview = (next: PieceDraft): PieceDraft => ({ ...next, preview: null });
  const skins = piece.skins || piece.assetClass === 'personal_good';
  const editing = Boolean(piece.id);
  const wear = skins ? wearName(piece.floatText) : '';
  const [show, setShow] = useState<'imagen' | 'grafico'>('imagen');
  const [broken, setBroken] = useState(false);
  const shot = skins ? skinArt(piece.name) : null;
  const art = broken ? (skins ? skinArtSteam(piece.name) : null) : (shot || piece.image || null);
  useEffect(() => {
    if (!skins || piece.image || piece.name.trim().length < 2) return;
    let cancelled = false;
    const name = piece.name.replace(/\s+#\s*\d{1,5}\s*$/g, '').trim();
    api<{ results: { name: string; image: string | null }[] }>(`/api/market/skins?q=${encodeURIComponent(name)}`)
      .then((data) => {
        const hits = data.results || [];
        const fold = (value: string) => value.toLowerCase().replace(/\s*\|\s*/g, ' ').replace(/\s+/g, ' ').trim();
        const hit = hits.find((item) => fold(item.name) === fold(name)) || hits[0];
        if (!cancelled && hit?.image) setPiece((current) => (current && !current.image ? { ...current, image: hit.image } : current));
      })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [piece.image, piece.name, setPiece, skins]);
  return (
    <Modal title={piece.name.trim() || `Añadir en ${piece.accountName}`} onClose={() => setPiece(null)}>
      <div className="grid gap-4">
        {pieceError && <p className="rounded-2xl bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{pieceError}</p>}
        {art && editing && piece.id && (
          <div className="flex rounded-full bg-slate-900/[0.06] p-0.5 text-[13px] font-bold dark:bg-white/10">
            {(['imagen', 'grafico'] as const).map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => setShow(id)}
                aria-pressed={show === id}
                className={cn('flex-1 rounded-full px-3 py-1.5', show === id ? 'bg-slate-950 text-white dark:bg-white dark:text-slate-950' : 'text-slate-500')}
              >
                {id === 'imagen' ? 'Imagen' : 'Gráfico'}
              </button>
            ))}
          </div>
        )}
        {art && (!editing || !piece.id || show === 'imagen') && (
          <div className={cn('grid place-items-center overflow-hidden rounded-2xl', art.includes('csfloat.com') && 'bg-[#0e1116]')}>
            <img src={art} alt="" referrerPolicy="no-referrer" onError={() => setBroken(true)} className="h-48 w-full object-contain" />
          </div>
        )}
        {editing && piece.id && (!art || show === 'grafico') && <PieceLine accountId={piece.accountId} holdingId={piece.id} assetClass={piece.assetClass} now={Number(piece.value) || 0} />}
        {!editing && !skins && piece.kinds.length > 1 && (
          <Field label="Tipo">
            <select
              className={fieldClass}
              value={piece.kind}
              onChange={(event) => {
                const kind = event.target.value as ProductKind;
                setPiece({ ...piece, kind, assetClass: kindClass(kind), quoteSource: '', quoteId: '', preview: null, followMarket: false, quantity: totalOnly(kind) ? '1' : piece.quantity });
              }}
            >
              {piece.kinds.map((kind) => <option key={kind} value={kind}>{KIND_LABEL[kind]}</option>)}
            </select>
          </Field>
        )}
        {!editing && skins && (
          <SkinSearch
            onPick={(hit) => setPiece({
              ...piece,
              name: hit.name,
              marketName: hit.name,
              wears: hit.wears,
              image: hit.image,
              phases: hit.phases,
              phasePaint: null,
              followMarket: true,
              value: '',
            })}
          />
        )}
        {!editing && !skins && !market && (
          <Input label="Nombre" value={piece.name} onChange={(event) => setPiece({ ...piece, name: event.target.value })} />
        )}
        {skins && piece.phases.length > 0 && (
          <Field label="Fase">
            <select
              className={fieldClass}
              value={piece.phasePaint == null ? '' : String(piece.phasePaint)}
              onChange={(event) => setPiece({ ...piece, phasePaint: event.target.value ? Number(event.target.value) : null })}
            >
              <option value="">Elige la fase</option>
              {piece.phases.map((phase) => <option key={phase.id} value={phase.paintIndex}>{phase.label}</option>)}
            </select>
          </Field>
        )}
        {skins && (
          <div className="grid gap-3">
            <div className="grid grid-cols-2 gap-3">
              <Input label="Float" value={piece.floatText} onChange={(event) => { rankLock.current = false; setPiece({ ...piece, floatText: event.target.value }); }} placeholder="0,16" />
              <Input label="Puesto" value={piece.rank} onChange={(event) => { rankLock.current = true; setPiece({ ...piece, rank: event.target.value }); }} placeholder="26" />
            </div>
            {(wear || rankNote) && <p className="text-xs font-medium text-slate-400">{[wear, rankNote].filter(Boolean).join(' · ')}</p>}
          </div>
        )}
        {market && !editing && (
          <div className="grid gap-3 rounded-2xl border border-white/70 bg-white/35 p-3 dark:border-white/10 dark:bg-white/5">
            <p className="text-[13px] font-medium text-slate-600 dark:text-slate-300">{piece.id ? 'Otra compra' : 'Compra'}</p>
            <label className="flex items-center gap-2 rounded-xl border border-slate-200/90 bg-white/90 px-3 py-2 dark:border-white/10 dark:bg-white/5">
              <Search size={15} className="shrink-0 text-slate-400" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="S&P, Bitcoin, VWCE…"
                className="w-full bg-transparent text-sm font-semibold outline-none placeholder:text-slate-400"
              />
            </label>
            {searching && <p className="text-xs font-medium text-slate-400">Buscando…</p>}
            {searchNote && <p className="text-xs font-medium text-amber-600">{searchNote}</p>}
            {hits.length > 0 && (
              <ul className="max-h-64 space-y-1 overflow-y-auto pr-1">
                {(showAllHits ? hits : hits.slice(0, 5)).map((hit) => {
                  const chosen = piece.quoteId === hit.externalId;
                  return (
                    <li key={`${hit.source}:${hit.externalId}`}>
                      <button
                        type="button"
                        onClick={() => setPiece(clearPreview({
                          ...piece,
                          name: hit.name,
                          assetClass: hit.kind || (hit.source === 'coingecko' ? 'crypto' : 'etf'),
                          kind: piece.kind === 'fund' && hit.source === 'yahoo' && hit.kind !== 'stock' ? 'fund' : (hit.kind || (hit.source === 'coingecko' ? 'crypto' : 'etf')),
                          quoteSource: hit.source,
                          quoteId: hit.externalId,
                          followMarket: true,
                        }))}
                        className={cn('flex w-full items-center gap-3 rounded-2xl px-2 py-2 text-left', chosen ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'bg-white/80 text-slate-800 hover:bg-white dark:bg-white/10 dark:text-slate-100')}
                      >
                        <QuoteMark hit={hit} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-bold">{hit.name}</span>
                          <span className={cn('block truncate text-[11px] font-medium', chosen ? 'text-white/70 dark:text-slate-500' : 'text-slate-400')}>{hit.symbol} · {quoteKindLabel(hit)}</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            {hits.length > 5 && (
              <button type="button" onClick={() => setShowAllHits((open) => !open)} className="text-left text-xs font-bold text-slate-500">
                {showAllHits ? 'Ver menos' : `Ver ${hits.length - 5} más`}
              </button>
            )}
            <Input label="Fecha y hora" type="datetime-local" value={piece.boughtAt} onChange={(event) => setPiece(clearPreview({ ...piece, boughtAt: event.target.value }))} />
            <div className="flex gap-2">
              <button type="button" onClick={() => setPiece(clearPreview({ ...piece, receiveMode: 'market' }))} className={cn('flex-1 rounded-full border py-2 text-sm font-bold', piece.receiveMode === 'market' ? 'border-slate-900 text-slate-900 dark:border-white dark:text-white' : 'border-slate-200 text-slate-400')}>Calcular lo recibido</button>
              <button type="button" onClick={() => setPiece(clearPreview({ ...piece, receiveMode: 'manual' }))} className={cn('flex-1 rounded-full border py-2 text-sm font-bold', piece.receiveMode === 'manual' ? 'border-slate-900 text-slate-900 dark:border-white dark:text-white' : 'border-slate-200 text-slate-400')}>Lo escribo yo</button>
            </div>
            {piece.id ? (
              <Input label="Esta compra €" type="number" min="0" step="any" value={piece.extraSpent} onChange={(event) => setPiece(clearPreview({ ...piece, extraSpent: event.target.value }))} placeholder="Vacío si solo corriges la posición" />
            ) : (
              <Input label="Me costó €" type="number" min="0" step="any" value={piece.cost} onChange={(event) => setPiece(clearPreview({ ...piece, cost: event.target.value }))} />
            )}
            {piece.receiveMode === 'manual' && (
              <Input label="Recibí" type="number" min="0" step="any" value={piece.quantity} onChange={(event) => setPiece({ ...piece, quantity: event.target.value, preview: null })} />
            )}
            {piece.preview && (
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                Lo compraste a {formatPrice(piece.preview.priceEur)} y recibiste {formatNumber(piece.preview.quantity, 8)}.
                <span className="mt-1 block text-xs font-medium text-slate-400">{piece.preview.note}</span>
              </p>
            )}
            {manualPrice != null && (
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                Lo compraste a {formatPrice(manualPrice)} y recibiste {formatNumber(Number(piece.quantity), 8)}.
                <span className="mt-1 block text-xs font-medium text-slate-400">Precio según lo que has escrito.</span>
              </p>
            )}
          </div>
        )}
        {((market && editing) || (!market && !skins && !totalOnly(piece.kind))) && (
          <Input label="Cantidad" type="number" min="0" step="any" value={piece.quantity} onChange={(event) => setPiece({ ...piece, quantity: event.target.value })} />
        )}
        {(!market || editing) && (
          <Input label="Me costó €" type="number" min="0" step="any" value={piece.cost} onChange={(event) => setPiece({ ...piece, cost: event.target.value })} />
        )}
        {!market && !piece.quoteId && !piece.marketName && (
          <Input label="Vale ahora €" type="number" min="0" step="any" value={piece.value} onChange={(event) => setPiece({ ...piece, value: event.target.value })} />
        )}
        <Button variant="secondary" onClick={onSave}>Guardar</Button>
        {editing && (
          <button type="button" onClick={onDelete} className="py-1 text-sm font-semibold text-slate-400">
            {pieceDelete ? 'Confirmar' : 'Borrar'}
          </button>
        )}
      </div>
    </Modal>
  );
}

interface ExtraDraft {
  id: string | null;
  name: string;
  value: string;
  cost: string;
  image: string;
  boughtOn: string;
  track: boolean;
  counts: boolean;
}

function blankExtra(partial: Partial<ExtraDraft> = {}): ExtraDraft {
  return { id: null, name: '', value: '', cost: '', image: '', boughtOn: '', track: false, counts: true, ...partial };
}

function extraWallet(items: { id: string; name: string; valueEur: number; costEur: number | null; imageUrl?: string; boughtOn?: string; track?: boolean; counts?: boolean }[]) {
  // B032: lo que «no entra en el total» se sigue viendo en la lista, pero no suma el valor ni la ganancia de Extras.
  const counted = extrasThatCount(items);
  const total = counted.reduce((sum, item) => sum + item.valueEur, 0);
  const tracked = counted.filter((item) => item.track && item.costEur != null);
  const invested = tracked.reduce((sum, item) => sum + (item.costEur || 0), 0);
  const gain = tracked.length ? tracked.reduce((sum, item) => sum + item.valueEur - (item.costEur || 0), 0) : null;
  return {
    key: 'extras',
    name: 'Extras',
    logoName: 'Extras',
    image: '/extras/objeto.svg',
    value: total,
    gainEur: gain,
    gainPct: invested > 0 && gain != null ? (gain / invested) * 100 : null,
    cash: 0,
    planId: null,
    flows: [],
    fixed: [],
    extras: true,
    sides: [{
      group: 'other',
      title: 'Lo que te quedas',
      total,
      invested: tracked.length ? invested : null,
      gain,
      items: items.map((item) => ({ id: item.id, label: item.name, eur: item.valueEur, image: item.imageUrl || null, detail: extraDetail(item), costEur: item.costEur, boughtOn: item.boughtOn || null, excluded: item.counts === false })),
    }],
  };
}

function extraDetail(item: { boughtOn?: string; track?: boolean; counts?: boolean; costEur: number | null; valueEur: number }): string {
  const parts: string[] = [];
  if (item.boughtOn) parts.push(formatDay(item.boughtOn));
  if (item.track && item.costEur != null) {
    const gain = item.valueEur - item.costEur;
    parts.push(gain === 0 ? 'Igual que lo que costó' : gain > 0 ? `Por encima ${formatSignedEur(gain)}` : `Por debajo ${formatSignedEur(gain)}`);
  } else parts.push('Solo guardado');
  if (item.counts === false) parts.push('No entra en el total');
  return parts.join(' · ');
}

function ExtraDialog({ draft, error, setDraft, onClose, onSave, onDelete }: { draft: ExtraDraft; error: string; setDraft: (next: ExtraDraft) => void; onClose: () => void; onSave: () => void; onDelete: () => void }) {
  const [more, setMore] = useState(Boolean(draft.image || draft.boughtOn || draft.track || draft.counts === false));
  return (
    <Modal title={draft.id ? draft.name : 'Extra'} onClose={onClose}>
      <div className="grid gap-3">
        {error && <p className="rounded-2xl bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">{error}</p>}
        <p className="text-xs font-medium text-slate-400">Un reloj, un PC o un anillo. Una cena no va aquí.</p>
        <Input label="Qué es" value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="Seiko Presage" />
        <Input label="Me costó €" type="number" min="0" step="any" value={draft.cost} onChange={(event) => setDraft({ ...draft, cost: event.target.value })} />
        <Input label="Vale ahora €" type="number" min="0" step="any" value={draft.value} onChange={(event) => setDraft({ ...draft, value: event.target.value })} />
        {more ? (
          <>
            <OriginPicker name={draft.name} image={draft.image} onImage={(image) => setDraft({ ...draft, image })} />
            <Input label="Imagen (enlace https)" value={draft.image} onChange={(event) => setDraft({ ...draft, image: event.target.value })} placeholder="https://..." />
            {draft.image.startsWith('https://') && <img src={draft.image} alt="" referrerPolicy="no-referrer" className="h-28 w-full rounded-2xl bg-slate-50 object-contain" />}
            <Input label="Fecha" type="date" value={draft.boughtOn} onChange={(event) => setDraft({ ...draft, boughtOn: event.target.value })} />
            <button type="button" onClick={() => setDraft({ ...draft, track: !draft.track })} className={cn('rounded-full border py-2 text-sm font-bold', draft.track ? 'border-[#16c784] text-[#16c784]' : 'border-slate-200 text-slate-400')}>{draft.track ? 'Sigo si sube o baja' : 'Solo lo guardo'}</button>
            <button type="button" onClick={() => setDraft({ ...draft, counts: !draft.counts })} className={cn('rounded-full border py-2 text-sm font-bold', draft.counts ? 'border-slate-900 text-slate-900 dark:border-white dark:text-white' : 'border-slate-200 text-slate-400')}>{draft.counts ? 'Cuenta en el patrimonio' : 'No entra en el total'}</button>
          </>
        ) : (
          <button type="button" onClick={() => setMore(true)} className="text-left text-sm font-bold text-slate-500">Foto, fecha y si cuenta</button>
        )}
        <Button onClick={onSave}>Guardar</Button>
        {draft.id && <Button variant="danger" onClick={onDelete}>Eliminar</Button>}
      </div>
    </Modal>
  );
}

type PlanPack = {
  plan: {
    _id: string;
    name: string;
    kind?: string;
    plannedExpenses?: { name: string; amount: number; date: string; paid?: boolean; automatic?: boolean }[];
    incomes?: { name: string; amount: number; date: string; paid?: boolean }[];
  };
  forecast?: { plannedToday: number; plannedWithExpectedToday: number };
};

const MADRID_TODAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' });

function madridToday(): string {
  return MADRID_TODAY.format(new Date());
}

function todayMark(packs: PlanPack[], today: string): { planId: string; label: string; amount: number } | null {
  for (const row of packs) {
    if (row.plan.kind === 'gastos') continue;
    const expense = (row.plan.plannedExpenses || []).find((item) => String(item.date).slice(0, 10) === today && item.paid !== true && item.automatic !== true);
    if (expense) return { planId: String(row.plan._id), label: expense.name, amount: expense.amount };
    const income = (row.plan.incomes || []).find((item) => String(item.date).slice(0, 10) === today && item.paid !== true);
    if (income) return { planId: String(row.plan._id), label: income.name, amount: income.amount };
  }
  return null;
}

function pendingMonth(data: DashboardData | null): number {
  if (!data) return 0;
  return data.accounts.reduce((sum, account) => sum + (account.flows || []).filter((flow) => flow.open).reduce((inner, flow) => inner + Math.abs(flow.amount), 0), 0);
}

/** La gráfica no cambia con el latido de heroMs ni con el dedo: CashChart se queda igual, solo deja de repintarse sin motivo. */
const StillChart = memo(CashChart);

const CHIP = 'inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-slate-100/80 px-3 text-[13px] font-medium text-slate-600 transition-[background-color,transform] duration-150 active:scale-[0.96] active:bg-slate-200/80 dark:bg-white/[0.08] dark:text-slate-300 dark:active:bg-white/[0.14]';
const CHIP_COUNT = 'inline-flex items-center gap-1 font-semibold tabular-nums text-slate-950 dark:text-white';

function moveTone(amount: number, hidden: boolean): string {
  return hidden || amount === 0 ? 'text-slate-400' : amount > 0 ? 'text-[#16c784]' : 'text-[#ea3943]';
}

/** Barra fija: General / Cartera y, al bajar, el total pequeño. Fondo y raya aparecen con el scroll. */
function ResumenBar({ scroll, view, onView, worth, hidden }: { scroll: MotionValue<number>; view: 'general' | 'cartera'; onView: (next: 'general' | 'cartera') => void; worth: number | null; hidden: boolean }) {
  const still = useReducedMotion();
  const veil = useTransform(scroll, [0, 20], [0, 1]);
  const line = useTransform(scroll, [64, 104], [0, 1]);
  const small = useTransform(scroll, [64, 104], [0, 1]);
  const rise = useTransform(scroll, [64, 104], [still ? 0 : 8, 0]);
  const actions = useShellActions();
  return (
    <div className="sticky -top-2 z-30 -mx-3 px-3 sm:-mx-4 sm:px-4 md:-mx-8 md:px-8">
      <motion.div aria-hidden style={{ opacity: veil }} className="pointer-events-none absolute inset-0 bg-[var(--resumen-bg)]" />
      <motion.div aria-hidden style={{ opacity: line }} className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-slate-200/80 dark:bg-white/10" />
      <div className="relative flex h-12 items-center justify-between gap-3">
        <ScopeTabs value={view} onChange={onView} />
        <div className="flex min-w-0 items-center gap-1">
          <motion.span aria-hidden style={{ opacity: small, y: rise }} className="min-w-0 truncate whitespace-nowrap text-[15px] font-semibold tabular-nums tracking-tight text-slate-950 dark:text-white">
            {worth == null ? '' : hidden ? '*****' : formatEur(worth)}
          </motion.span>
          {actions}
        </div>
      </div>
    </div>
  );
}

/** El importe protagonista. Lee el scrub directamente: el dedo solo repinta esta cifra. */
function ResumenHero({ scrub, live, worth, hidden, beat, today, variation, scroll, onToggleHidden }: {
  scrub: ScrubStore;
  live: boolean;
  worth: number | null;
  hidden: boolean;
  beat: number;
  today: string | null;
  variation: DashboardData['variation'] | null;
  scroll: MotionValue<number>;
  onToggleHidden: () => void;
}) {
  const state = useScrub(scrub);
  const still = useReducedMotion();
  const scale = useTransform(scroll, [0, 110], [1, still ? 1 : 0.88]);
  const fade = useTransform(scroll, [16, 100], [1, 0]);
  const value = live && state.value != null ? state.value : worth;
  const move = live ? state.move : null;
  const day = live && state.day ? state.day : today;
  const total = variation?.available && variation.amount != null ? variation : null;
  return (
    <motion.div style={{ scale, opacity: fade, transformOrigin: '0% 0%' }} className="pt-2">
      <div className="flex items-center gap-2.5">
        <p className="whitespace-nowrap text-[clamp(2.35rem,10.5vw,3.25rem)] font-semibold leading-[1.04] tabular-nums tracking-[-0.035em] text-slate-950 dark:text-white">
          {value == null ? '—' : <RisingAmount value={value} hidden={hidden} card stick />}
        </p>
        <button
          type="button"
          onClick={onToggleHidden}
          aria-pressed={hidden}
          aria-label={hidden ? 'Mostrar importes' : 'Ocultar importes'}
          className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-slate-300 transition-colors hover:text-slate-500 dark:text-slate-600 dark:hover:text-slate-400"
        >
          {hidden ? <EyeOff size={17} /> : <Eye size={17} />}
        </button>
      </div>
      <div className="mt-2 flex min-h-5 items-center gap-1.5 text-[14px] font-semibold leading-none tabular-nums">
        {move ? (
          <Turn amount={move.amount} pct={move.pct} beat={beat} hidden={hidden} className={moveTone(move.amount, hidden)} />
        ) : total ? (
          <span className={moveTone(total.amount ?? 0, hidden)}>
            <RisingAmount value={total.amount ?? 0} hidden={hidden} signed delay={120} />
            {total.percent != null && <span className="ml-1.5">{hidden ? '*****' : formatPct(total.percent)}</span>}
          </span>
        ) : null}
        {day && <span className="font-medium text-slate-400 dark:text-slate-500">{move || total ? '· ' : ''}{formatDay(day)}</span>}
      </div>
    </motion.div>
  );
}

export function Dashboard({ heroMs, home, books }: { heroMs: number; home: number; books: number }) {
  // Al volver al Resumen se pinta al instante lo último leído en esta sesión (máx. 5 min; una escritura lo borra)
  // y se refresca enseguida. Nunca se muestra lo de otra sesión: la caché se vacía al cambiar de usuario.
  const [data, setData] = useState<DashboardData | null>(null);
  useEffect(() => {
    // Después del primer fotograma (el dock responde ya) y como transición interrumpible: sin tarea larga.
    const cached = peek<DashboardData>('/api/dashboard?period=30d', 5 * 60_000);
    if (cached) startTransition(() => setData((current) => current ?? cached));
  }, []);
  const [lived, setLived] = useState<{ day: string; eur: number }[] | null>(null);
  const [lineReady, setLineReady] = useState(false);
  const [view, setView] = useState<'general' | 'cartera'>('general');
  const [openWallet, setOpenWallet] = useState<string | null>(null);
  const [liveDay, setLiveDay] = useState<string | null>(null);
  const [liveMove, setLiveMove] = useState<{ amount: number; pct: number | null } | null>(null);
  const [focusFigure, setFocusFigure] = useState<number | null>(null);
  const [paneSlot, setPaneSlot] = useState<HTMLDivElement | null>(null);
  const [error, setError] = useState('');
  const [hidden, setHidden] = useState(() => localStorage.getItem(HIDE_KEY) === '1');
  const [chart, setChart] = useState<'line' | 'ring'>(() => (localStorage.getItem('pat_chart') === 'ring' ? 'ring' : 'line'));
  const [lineRange, setLineRange] = useState<LineRangeId>('1A');
  const [scrub] = useState(createScrub);
  const topRef = useRef<HTMLDivElement>(null);
  const scroll = useShellScroll(topRef);
  const generalScroll = useRef(0);
  useLayoutEffect(() => {
    const scroller = topRef.current?.closest<HTMLElement>('.app-scroll');
    if (!scroller) return undefined;
    if (view === 'general') {
      // La lista puede tardar unos fotogramas en tener su altura: se reintenta hasta ~20 fotogramas.
      const target = generalScroll.current;
      let frame = 0;
      let tries = 0;
      const apply = () => {
        scroller.scrollTop = target;
        if (Math.abs(scroller.scrollTop - target) > 1 && tries++ < 20) frame = window.requestAnimationFrame(apply);
      };
      if (target > 0) apply();
      return () => {
        window.cancelAnimationFrame(frame);
        generalScroll.current = scroll.get();
      };
    }
    return undefined;
  }, [view, scroll]);
  useLayoutEffect(() => {
    if (!openWallet) return;
    const scroller = topRef.current?.closest<HTMLElement>('.app-scroll');
    if (scroller && scroller.scrollTop > 0) scroller.scrollTop = 0;
    playFlip(topRef.current);
  }, [openWallet]);
  useResumenSurface();
  const [dueLine, setDueLine] = useState<{ label: string; amount: number; direction: 'in' | 'out' } | null>(null);
  const [markLine, setMarkLine] = useState<{ planId: string; label: string; amount: number } | null>(null);
  const [offerNotes, setOfferNotes] = useState<AppNotification[]>([]);
  const [followedSkins, setFollowedSkins] = useState<{ name: string; wear: string; label: string; image: string | null; lastBestEur: number | null }[]>([]);
  const [followedAds, setFollowedAds] = useState<{ id: string; label: string; image: string | null; priceEur: number | null }[]>([]);
  const [followOpen, setFollowOpen] = useState(false);
  const [followDrop, setFollowDrop] = useState<string | null>(null);
  const [liveTick, setLiveTick] = useState(0);
  const [skipTick, setSkipTick] = useState(0);
  useEffect(() => watchListings(() => setLiveTick((value) => value + 1)), []);
  useEffect(() => watchOfferSkips(() => setSkipTick((value) => value + 1)), []);
  const offers = useMemo(() => rankedOffers(offerNotes), [offerNotes, liveTick, skipTick]);
  const offerLine = offers[0] || null;
  const offerCount = offers.length;
  const followCount = followedSkins.length + followedAds.length;
  const openOffer = useOpenOffer();
  const [adding, setAdding] = useState(false);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [beat, setBeat] = useState(0);
  const [sort, setSort] = useState<SortMode>(() => {
    const saved = localStorage.getItem(SORT_KEY);
    return SORTS.some((item) => item.id === saved) ? (saved as SortMode) : 'amount';
  });
  const [menu, setMenu] = useState<{ id: string; name: string; cash: number; top: number; left: number } | null>(null);
  const [editor, setEditor] = useState<{ id: string; name: string; balance: string } | null>(null);
  const [piece, setPiece] = useState<PieceDraft | null>(null);
  const [pieceError, setPieceError] = useState('');
  const [pieceDelete, setPieceDelete] = useState(false);
  const [countExtras, setCountExtras] = useState(() => localStorage.getItem('pat_count_extras') === '1');
  // MACROFASE 02: hojas de patrimonio neto, inversiones y finanzas del mes (acceso secundario desde las píldoras).
  const [sheet, setSheet] = useState<'wealth' | 'investments' | 'finance' | null>(null);
  const [extraDraft, setExtraDraft] = useState<ExtraDraft | null>(null);
  const [extraError, setExtraError] = useState('');
  const [keepAsk, setKeepAsk] = useState<{ name: string; amount: number } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const suppressClick = useRef(false);
  const load = () => {
    setError('');
    return api<DashboardData>('/api/dashboard?period=30d')
      .then((next) => {
        setData(next);
        setError('');
      })
      .catch((err: Error) => setError(err.message));
  };

  useEffect(() => {
    setView('general');
    setOpenWallet(null);
  }, [home]);

  useEffect(() => {
    let cancelled = false;
    let timer = 0;
    const token = arriveTokenNow();
    const pull = (attempt: number) => {
      cachedApi<DashboardData>('/api/dashboard?period=30d', { force: true })
        .then((next) => {
          if (cancelled) return;
          setData(next);
          setError('');
          if (arriveTokenNow() === token) markReady();
          timer = window.setTimeout(() => pull(0), 30000);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          const status = err instanceof ApiError ? err.status : 0;
          const message = err instanceof Error ? err.message : 'No se ha podido completar.';
          if (status >= 400 && status < 500) {
            setError(message);
            if (arriveTokenNow() === token) markReady();
            return;
          }
          if (attempt < 8) {
            timer = window.setTimeout(() => pull(attempt + 1), Math.min(2000, 350 * (attempt + 1)));
            return;
          }
          setError(message);
          if (arriveTokenNow() === token) markReady();
          timer = window.setTimeout(() => pull(0), 4000);
        });
    };
    pull(0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [books, home]);

  useEffect(() => {
    if (!data) return undefined;
    let cancelled = false;
    const total = data.netWorth.eur;
    const today = data.today;
    cachedApi<{ holdings?: { quantity: number; costBasis?: number | null; quoteSource?: string | null; quoteId?: string | null; unitMarketValue?: number | null }[] }>('/api/holdings', { maxAge: 15_000 })
      .then((book) => {
        const rows = (book.holdings || []).filter((item) => item.costBasis != null && item.costBasis > 0 && (item.quoteSource === 'coingecko' || item.quoteSource === 'yahoo') && item.quoteId && (item.unitMarketValue || 0) > 0);
        const pricedToday = rows.reduce((sum, item) => sum + (item.unitMarketValue || 0) * item.quantity, 0);
        return shapeLine(rows.map((item) => ({ quantity: item.quantity, source: item.quoteSource || '', quoteId: item.quoteId || '', unit: item.unitMarketValue || 0 }))).then((line) => ({ line, pricedToday }));
      })
      .then(({ line, pricedToday }) => {
        if (cancelled) return;
        if (line.length >= 2) {
          const flat = total - pricedToday;
          const next = line.map((point) => ({ day: point.day, eur: Math.round((flat + point.eur) * 100) / 100 }));
          next[next.length - 1] = { day: today, eur: total };
          setLived(next);
        }
        setLineReady(true);
      })
      .catch(() => { if (!cancelled) setLineReady(true); });
    return () => { cancelled = true; };
  }, [data]);

  useEffect(() => {
    let cancelled = false;
    // Lecturas compartidas con Hoy y los avisos de pago fijo: una sola petición (caché de 15 s, se vacía al escribir).
    cachedApi<{ prompts: { label: string; amount: number; direction: 'in' | 'out' }[] }>('/api/plans/due', { maxAge: 15_000 })
      .then((payload) => { if (!cancelled) setDueLine(payload.prompts?.[0] || null); })
      .catch(() => { if (!cancelled) setDueLine(null); });
    cachedApi<{ plans: PlanPack[] }>('/api/plans', { maxAge: 15_000 })
      .then((payload) => {
        if (cancelled) return;
        const packs = payload.plans || [];
        setMarkLine(todayMark(packs, madridToday()));
      })
      .catch(() => {
        if (cancelled) return;
        setMarkLine(null);
      });
    api<{ notifications: AppNotification[] }>('/api/market/notifications')
      .then((payload) => {
        if (cancelled) return;
        setOfferNotes(payload.notifications || []);
      })
      .catch(() => { if (!cancelled) setOfferNotes([]); });
    return () => { cancelled = true; };
  }, [books, home]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      cachedApi<{ skins: { name: string; wear: string; label: string; image: string | null; lastBestEur: number | null }[] }>('/api/market/skin-stars', { maxAge: 15_000 }).catch(() => ({ skins: [] })),
      cachedApi<{ tracked: { id: string; label: string; image: string | null; priceEur: number | null }[] }>('/api/market/tracked', { maxAge: 15_000 }).catch(() => ({ tracked: [] })),
    ]).then(([stars, tracked]) => {
      if (cancelled) return;
      setFollowedSkins(stars.skins || []);
      setFollowedAds(tracked.tracked || []);
    });
    return () => { cancelled = true; };
  }, [books, home]);

  useEffect(() => {
    const timer = window.setInterval(() => setBeat((value) => value + 1), heroMs);
    return () => window.clearInterval(timer);
  }, [heroMs]);

  const rows = useMemo(() => {
    if (!data) return [];
    return data.accounts.map((account) => {
      const gain = accountGain(account, data.pnl);
      const name = account.platform || account.name;
      const sides = accountSides(account.parts || [], name, account.balance);
      const covered = Math.round(sides.reduce((sum, side) => sum + side.total, 0) * 100) / 100;
      return {
        key: account.id,
        name,
        logoName: name,
        color: brandColor(name),
        value: account.valueEur == null ? covered : Math.max(account.valueEur, covered),
        cash: account.balance,
        planId: account.planId || null,
        flows: account.flows || [],
        fixed: account.fixed || [],
        purchases: account.planId ? (data.extras || []).filter((item) => item.boughtOn).map((item) => ({ name: item.name, amount: -Math.abs(item.costEur ?? item.valueEur), date: item.boughtOn || '', image: item.imageUrl || null })) : [],
        tracking: account.tracking,
        kind: account.kind,
        currency: account.currency,
        balance: account.balance,
        pricedOn: account.updatedAt,
        sides,
        sections: account.sections || [],
        gainEur: gain?.eur ?? null,
        gainPct: gain?.percent ?? null,
        frames: framesFor(gain?.eur ?? null, gain?.percent ?? null),
      };
    });
  }, [data]);

  const ordered = useMemo(() => {
    const list = rows.filter((row) => row.value !== 0);
    const gainOf = (row: (typeof rows)[number]) => row.gainEur ?? 0;
    if (sort === 'profit-desc') list.sort((a, b) => gainOf(b) - gainOf(a) || (b.value ?? 0) - (a.value ?? 0));
    else if (sort === 'profit-asc') list.sort((a, b) => gainOf(a) - gainOf(b) || (b.value ?? 0) - (a.value ?? 0));
    else list.sort((a, b) => (b.value ?? 0) - (a.value ?? 0));
    return list;
  }, [rows, sort]);

  // Buscador único del dock (D025): cuentas y carteras por nombre; activos dentro de cada una.
  // Solo filtra la lista; el gráfico y los totales no cambian.
  const [query] = useDockSearch('Cuentas y activos');
  const found = useMemo(() => {
    if (!query.trim()) return null;
    const hits = new Map<string, typeof ordered[number]['sides'] | null>();
    for (const row of ordered) {
      if (matchesSearch(query, row.name)) { hits.set(row.key, null); continue; }
      const sides = row.sides
        .map((side) => (matchesSearch(query, side.title) ? side : { ...side, items: side.items.filter((item) => matchesSearch(query, item.label, item.detail)) }))
        .filter((side) => side.items.length > 0 || matchesSearch(query, side.title));
      if (sides.length > 0) hits.set(row.key, sides);
    }
    return hits;
  }, [query, ordered]);
  const listed = found ? ordered.filter((row) => found.has(row.key)) : ordered;

  const cycleSort = () => {
    setSort((current) => {
      const index = SORTS.findIndex((item) => item.id === current);
      const next = SORTS[(index + 1) % SORTS.length].id;
      localStorage.setItem(SORT_KEY, next);
      return next;
    });
  };

  const holdAccount = (row: (typeof rows)[number], event: ReactPointerEvent) => {
    bindHold(event, (x, y) => {
      suppressClick.current = true;
      setConfirmDelete(false);
      const place = placeMenu(x, y);
      setMenu({ id: row.key, name: row.name, cash: row.cash, ...place });
    });
  };

  const saveAccount = async () => {
    if (!editor) return;
    setError('');
    try {
      await api(`/api/accounts/${editor.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ name: editor.name, balance: Number(editor.balance || 0) }),
      });
      setEditor(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se ha podido guardar.');
    }
  };

  const openPiece = (row: (typeof rows)[number], item?: AccountPart, sectionId?: string) => {
    const products = accountProducts(row.name);
    const skins = Boolean(products.auto);
    const section = sectionId
      ? products.sections.find((part) => part.id === sectionId) || null
      : item ? partSection(products, item) : null;
    const every = [...new Set(products.sections.flatMap((part) => part.kinds))];
    const kinds: ProductKind[] = skins ? ['skin'] : section ? section.kinds : every.length ? every : ['crypto', 'etf', 'stock', 'other'];
    const itemKind = item ? kindFromClass(item.group) : null;
    const kind: ProductKind = skins ? 'skin' : itemKind && kinds.includes(itemKind) ? itemKind : item && itemKind === 'etf' && kinds.includes('fund') ? 'fund' : item && itemKind === 'other' ? kinds.find(totalOnly) || 'other' : kinds[0];
    const assetClass = item?.group && item.group !== 'cash' ? item.group : kindClass(kind);
    setPieceError('');
    setPieceDelete(false);
    setPiece({
      id: item?.id || null,
      accountId: row.key,
      accountName: row.name,
      skins,
      assetClass,
      name: item?.label || '',
      floatText: ((item?.detail || '').match(/\d+\.\d+/) || [''])[0],
      quantity: item?.quantity != null ? String(item.quantity) : '1',
      cost: item?.costEur == null ? '' : String(item.costEur),
      value: item ? String(item.eur) : '',
      followMarket: Boolean(item?.followMarket),
      marketName: '',
      wears: [],
      image: item?.image || null,
      phases: [],
      phasePaint: null,
      rank: ((item?.label || '').match(/#\s*(\d{1,5})/) || [])[1] || '',
      boughtAt: item ? '' : localStamp(),
      receiveMode: 'market',
      quoteSource: item?.quoteSource === 'yahoo' || item?.quoteSource === 'coingecko' ? item.quoteSource : '',
      quoteId: item?.quoteId || '',
      extraSpent: '',
      preview: null,
      kinds,
      kind,
      section: products.auto ? '' : section?.id || '',
      sectionLabel: section?.label || '',
    });
  };

  const savePiece = async () => {
    if (!piece) return;
    setPieceError('');
    const skins = piece.skins || piece.assetClass === 'personal_good';
    const market = !skins && isMarketClass(piece.assetClass);
    const coin = piece.assetClass === 'crypto' ? knownCoin(piece.name) : null;
    const quoteSource = piece.quoteSource || (coin ? 'coingecko' : '');
    const quoteId = piece.quoteId || coin || '';
    const addingBuy = market && (!piece.id || piece.extraSpent.trim() !== '');
    const spent = piece.id ? Number(piece.extraSpent) : Number(piece.cost);
    if (addingBuy && piece.receiveMode === 'market' && !piece.preview) {
      if (!piece.boughtAt) {
        setPieceError('Pon la fecha y la hora.');
        return;
      }
      if (!(spent > 0)) {
        setPieceError('Escribe lo que te costó.');
        return;
      }
      if (!quoteSource || !quoteId) {
        setPieceError('Busca la cotización para calcularlo, o escribe tú lo que recibiste.');
        return;
      }
      try {
        const preview = await api<{ priceEur: number; quantity: number; note: string }>('/api/market/received', {
          method: 'POST',
          body: JSON.stringify({ source: quoteSource, externalId: quoteId, at: piece.boughtAt, spentEur: spent }),
        });
        setPiece({ ...piece, preview, quantity: String(preview.quantity) });
      } catch (err) {
        setPieceError(err instanceof Error ? err.message : 'No se ha podido calcular lo recibido.');
      }
      return;
    }
    if (skins && piece.receiveMode === 'market' && piece.marketName && !piece.preview && !piece.cost.trim() && !piece.value.trim()) {
      const floatValue = Number(piece.floatText.trim().replace(',', '.'));
      if (!piece.boughtAt) {
        setPieceError('Pon la fecha y la hora.');
        return;
      }
      if (!(floatValue >= 0 && floatValue <= 1)) {
        setPieceError('Escribe el float, aunque sea aproximado.');
        return;
      }
      try {
        const preview = await api<{ eur: number; note: string }>('/api/market/skin-worth', {
          method: 'POST',
          body: JSON.stringify({
            marketName: piece.marketName,
            float: floatValue,
            paint: piece.phasePaint,
            at: piece.boughtAt,
          }),
        });
        setPiece({
          ...piece,
          cost: piece.cost.trim() ? piece.cost : String(preview.eur),
          value: piece.value.trim() ? piece.value : String(preview.eur),
          preview: { priceEur: preview.eur, quantity: 1, note: preview.note },
        });
      } catch (err) {
        setPieceError(err instanceof Error ? err.message : 'No se ha podido calcular lo que valía.');
      }
      return;
    }
    const quantity = skins ? 1 : addingBuy && piece.receiveMode === 'market' && piece.preview ? piece.preview.quantity : Number(piece.quantity);
    if (!piece.name.trim()) {
      setPieceError('Escribe el nombre.');
      return;
    }
    if (!addingBuy && !(quantity > 0)) {
      setPieceError('La cantidad tiene que ser mayor que cero.');
      return;
    }
    if (addingBuy && piece.receiveMode === 'manual' && !(quantity > 0)) {
      setPieceError('Escribe lo que recibiste.');
      return;
    }
    if (addingBuy && !(spent > 0)) {
      setPieceError('Escribe lo que te costó.');
      return;
    }
    if (addingBuy && !piece.boughtAt) {
      setPieceError('Pon la fecha y la hora.');
      return;
    }
    const manual = piece.value.trim() !== '';
    if (!piece.marketName && !piece.followMarket && !manual && !quoteId) {
      setPieceError('Escribe cuánto vale ahora.');
      return;
    }
    const total = manual ? Number(piece.value) : null;
    if (manual && !(total != null && total > 0)) {
      setPieceError('El valor tiene que ser mayor que cero.');
      return;
    }
    const float = piece.floatText.trim().replace(',', '.');
    const floatValue = Number(float);
    if (piece.marketName && !(floatValue >= 0 && floatValue <= 1)) {
      setPieceError('Escribe el float, aunque sea aproximado.');
      return;
    }
    if (piece.phases.length > 0 && piece.phasePaint == null) {
      setPieceError('Elige la fase. Si no, el precio mezcla Ruby con Phase 1.');
      return;
    }
    if (piece.rank.trim() && !/^\d{1,5}$/.test(piece.rank.trim())) {
      setPieceError('El puesto es un número, como 26.');
      return;
    }
    const paintNote = piece.phasePaint != null ? ` Paint ${piece.phasePaint}.` : '';
    const notes = float ? `Float ${float}.${paintNote}${piece.marketName || piece.followMarket ? '' : ' Valor puesto a mano.'}` : piece.followMarket ? '' : skins ? 'Valor puesto a mano.' : '';
    const costBasis = piece.cost.trim() === '' ? null : Number(piece.cost);
    if (piece.cost.trim() !== '' && !(costBasis != null && costBasis >= 0)) {
      setPieceError('El coste tiene que ser un número.');
      return;
    }
    const linked = Boolean(piece.marketName);
    const unit = total == null || linked ? null : total / quantity;
    const ranked = skins ? withWorldRank(piece.name.trim(), piece.rank) : piece.name.trim();
    const skinQuote = linked ? { quoteSource: 'csfloat', quoteId: piece.marketName } : {};
    try {
      const owner = rows.find((row) => row.key === piece.accountId);
      if (!piece.id && owner?.tracking === 'balance') {
        await api(`/api/accounts/${piece.accountId}`, { method: 'PATCH', body: JSON.stringify({ tracking: 'positions' }) });
      }
      const saved = piece.id
        ? await api<{ holding: { _id: string; unitMarketValue: number | null } }>(`/api/holdings/${piece.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name: ranked,
            assetClass: piece.assetClass,
            ...(piece.section ? { section: piece.section } : {}),
            ...(addingBuy ? {} : { quantity, costBasis }),
            notes,
            ...skinQuote,
            ...(piece.followMarket || linked ? {} : { unitMarketValue: unit }),
            ...(addingBuy ? { buy: { at: piece.boughtAt, spentEur: spent, mode: piece.receiveMode, quantity }, quoteSource, quoteId } : {}),
          }),
        })
        : await api<{ holding: { _id: string; unitMarketValue: number | null } }>('/api/holdings', {
          method: 'POST',
          body: JSON.stringify({
            accountId: piece.accountId,
            name: ranked,
            symbol: '',
            assetClass: piece.assetClass,
            section: piece.section,
            quantity,
            unitMarketValue: linked ? null : unit,
            costBasis,
            currency: 'EUR',
            notes,
            ...(linked ? skinQuote : {}),
            ...(quoteSource && quoteId && unit == null && !linked ? { quoteSource, quoteId } : {}),
            ...(addingBuy ? { buy: { at: piece.boughtAt, spentEur: spent, mode: piece.receiveMode, quantity } } : {}),
          }),
        });
      if (linked && !(saved.holding?.unitMarketValue != null && saved.holding.unitMarketValue > 0)) {
        if (!piece.id) await api(`/api/holdings/${saved.holding._id}`, { method: 'DELETE' });
        setPieceError('No hay ventas cercanas a ese float. Prueba un float un poco distinto.');
        return;
      }
      setPiece(null);
      await load();
    } catch (err) {
      setPieceError(err instanceof Error ? err.message : 'No se ha podido guardar.');
    }
  };

  const deletePiece = async () => {
    if (!piece?.id) return;
    setPieceError('');
    try {
      await api(`/api/holdings/${piece.id}`, { method: 'DELETE' });
      setPiece(null);
      await load();
    } catch (err) {
      setPieceError(err instanceof Error ? err.message : 'No se ha podido eliminar.');
    }
  };

  const openExtra = (id: string) => {
    const item = data?.extras.find((extra) => extra.id === id);
    if (!item) return;
    setExtraError('');
    setExtraDraft({
      id: item.id,
      name: item.name,
      value: String(item.valueEur),
      cost: item.costEur == null ? '' : String(item.costEur),
      image: item.imageUrl || '',
      boughtOn: item.boughtOn || '',
      track: item.track === true,
      counts: item.counts !== false,
    });
  };

  const saveExtra = async () => {
    if (!extraDraft) return;
    setExtraError('');
    const value = Number(extraDraft.value);
    if (!extraDraft.name.trim()) {
      setExtraError('Escribe qué es.');
      return;
    }
    if (!(value > 0)) {
      setExtraError('El valor tiene que ser mayor que cero.');
      return;
    }
    const body = {
      place: 'objeto',
      name: extraDraft.name.trim(),
      valueEur: value,
      costEur: extraDraft.cost.trim() === '' ? null : Number(extraDraft.cost),
      imageUrl: extraDraft.image.trim(),
      boughtOn: extraDraft.boughtOn,
      track: extraDraft.track,
      counts: extraDraft.counts,
      notes: '',
    };
    try {
      if (extraDraft.id) await api(`/api/extras/${extraDraft.id}`, { method: 'PATCH', body: JSON.stringify(body) });
      else await api('/api/extras', { method: 'POST', body: JSON.stringify(body) });
      setExtraDraft(null);
      await load();
    } catch (err) {
      setExtraError(err instanceof Error ? err.message : 'No se ha podido guardar.');
    }
  };

  const deleteExtra = async () => {
    if (!extraDraft?.id) return;
    setExtraError('');
    try {
      await api(`/api/extras/${extraDraft.id}`, { method: 'DELETE' });
      setExtraDraft(null);
      await load();
    } catch (err) {
      setExtraError(err instanceof Error ? err.message : 'No se ha podido eliminar.');
    }
  };

  const deleteAccount = async () => {
    if (!menu) return;
    setError('');
    try {
      await api(`/api/accounts/${menu.id}`, { method: 'DELETE' });
      setMenu(null);
      setConfirmDelete(false);
      await load();
    } catch (err) {
      setMenu(null);
      setError(err instanceof Error ? err.message : 'No se ha podido eliminar.');
    }
  };

  const direction = data?.variation.available ? data.variation.amount ?? 0 : null;
  const totalClass = direction == null || direction === 0 ? 'text-slate-900 dark:text-white' : direction > 0 ? 'text-[#16c784]' : 'text-[#ea3943]';
  const extraWealth = extrasThatCount(data?.extras || []).reduce((sum, item) => sum + item.valueEur, 0);
  const shownWorth = data ? data.netWorth.eur + (countExtras ? extraWealth : 0) : null;
  const paid = data ? data.accounts.reduce((sum, account) => sum + (account.parts || []).reduce((partSum, part) => partSum + (part.costEur != null && part.costEur > 0 ? part.costEur : 0), 0), 0) : 0;
  const paidBase = data && shownWorth != null && paid > 0 ? shownWorth - data.unrealized.eur : null;
  const openAccount = openWallet === 'extras'
    ? (data ? { name: 'Extras', value: extraWallet(data.extras).value, logoName: 'Extras' } : null)
    : ordered.find((row) => row.key === openWallet) || null;
  const inAccount = view === 'cartera' && Boolean(openWallet && openAccount);
  const hideChrome = useHideChrome();
  useEffect(() => {
    hideChrome(inAccount);
    if (!inAccount) {
      setLiveDay(null);
      setLiveMove(null);
      setFocusFigure(null);
    }
    return () => hideChrome(false);
  }, [hideChrome, inAccount]);
  const barValue = inAccount && openAccount ? (focusFigure ?? openAccount.value) : shownWorth;
  const chooseChart = (next: 'line' | 'ring') => {
    setChart(next);
    localStorage.setItem('pat_chart', next);
  };
  const toggleExtras = () => setCountExtras((value) => {
    const next = !value;
    localStorage.setItem('pat_count_extras', next ? '1' : '0');
    return next;
  });
  const linePoints = useMemo(
    () => (data && lineReady ? inLineRange((lived && lived.length >= 2 ? lived : data.series).map((point) => ({ day: point.day, eur: point.eur })), lineRange) : []),
    [data, lived, lineReady, lineRange],
  );
  const chooseView = (next: 'general' | 'cartera') => {
    setView(next);
    setOpenWallet(null);
  };
  const toggleHidden = () => {
    setHidden((value) => {
      const next = !value;
      localStorage.setItem(HIDE_KEY, next ? '1' : '0');
      return next;
    });
  };
  const followModal = followOpen ? (
    <Modal title="Sigues" onClose={() => setFollowOpen(false)}>
      <div className="space-y-4">
        {followedSkins.length > 0 && (
          <div className="space-y-2">
            <p className="px-1 text-[13px] font-semibold text-slate-500">Skins · {followedSkins.length}</p>
            {followedSkins.map((row) => {
              const key = `skin:${row.name}:${row.wear}`;
              return (
                <article key={key} className="rounded-2xl bg-slate-50 px-3 py-3 dark:bg-white/5">
                  <button
                    type="button"
                    onClick={() => {
                      setFollowOpen(false);
                      window.dispatchEvent(new CustomEvent('pat-skin', { detail: { name: row.name, wear: row.wear, label: row.label, image: row.image } }));
                    }}
                    className="flex w-full items-center gap-3 text-left"
                  >
                    {row.image && <img src={row.image} alt="" referrerPolicy="no-referrer" className="h-10 w-14 shrink-0 object-contain" />}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{row.label}</span>
                      <span className="block text-xs font-medium text-slate-500">{row.wear || 'Cualquier desgaste'}{row.lastBestEur == null || hidden ? '' : ` · ${formatEur(row.lastBestEur)}`}</span>
                    </span>
                  </button>
                  {followDrop === key ? (
                    <div className="mt-2 flex items-center gap-2">
                      <button type="button" onClick={() => {
                        const params = new URLSearchParams({ name: row.name, wear: row.wear });
                        void api(`/api/market/skin-stars?${params}`, { method: 'DELETE' }).then(() => {
                          setFollowedSkins((rows) => rows.filter((item) => !(item.name === row.name && item.wear === row.wear)));
                          setFollowDrop(null);
                          window.dispatchEvent(new Event('pat-alerts'));
                        });
                      }} className="rounded-full bg-slate-950 px-3 py-1 text-xs font-semibold text-white dark:bg-white dark:text-slate-950">Quitar</button>
                      <button type="button" onClick={() => setFollowDrop(null)} className="px-2 py-1 text-xs font-semibold text-slate-500">Cancelar</button>
                    </div>
                  ) : (
                    <button type="button" onClick={() => setFollowDrop(key)} className="mt-2 text-xs font-semibold text-slate-400">Quitar</button>
                  )}
                </article>
              );
            })}
          </div>
        )}
        {followedAds.length > 0 && (
          <div className="space-y-2">
            <p className="px-1 text-[13px] font-semibold text-slate-500">Anuncios · {followedAds.length}</p>
            {followedAds.map((row) => {
              const key = `ad:${row.id}`;
              return (
                <article key={key} className="rounded-2xl bg-slate-50 px-3 py-3 dark:bg-white/5">
                  <button
                    type="button"
                    onClick={() => {
                      setFollowOpen(false);
                      window.dispatchEvent(new CustomEvent('pat-listing', { detail: row.id }));
                    }}
                    className="flex w-full items-center gap-3 text-left"
                  >
                    {row.image && <img src={row.image} alt="" referrerPolicy="no-referrer" className="h-10 w-14 shrink-0 object-contain" />}
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold">{row.label}</span>
                      <span className="block text-xs font-medium text-slate-500">{row.priceEur == null || hidden ? 'Anuncio seguido' : formatEur(row.priceEur)}</span>
                    </span>
                  </button>
                  {followDrop === key ? (
                    <div className="mt-2 flex items-center gap-2">
                      <button type="button" onClick={() => {
                        void api(`/api/market/tracked/${row.id}`, { method: 'DELETE' }).then(() => {
                          setFollowedAds((rows) => rows.filter((item) => item.id !== row.id));
                          setFollowDrop(null);
                          window.dispatchEvent(new Event('pat-alerts'));
                        });
                      }} className="rounded-full bg-slate-950 px-3 py-1 text-xs font-semibold text-white dark:bg-white dark:text-slate-950">Quitar</button>
                      <button type="button" onClick={() => setFollowDrop(null)} className="px-2 py-1 text-xs font-semibold text-slate-500">Cancelar</button>
                    </div>
                  ) : (
                    <button type="button" onClick={() => setFollowDrop(key)} className="mt-2 text-xs font-semibold text-slate-400">Quitar</button>
                  )}
                </article>
              );
            })}
          </div>
        )}
        {followCount === 0 && <p className="text-sm font-medium text-slate-500">Ya no sigues ninguna skin ni anuncio.</p>}
      </div>
    </Modal>
  ) : null;

  const accountPin = (
    <div className="sticky -top-2 z-30 -mx-4 flex min-w-0 flex-col gap-2 bg-[var(--resumen-bg)] px-4 py-2 md:-mx-8 md:px-8">
      <div className="order-2 min-w-0">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <div className="flex shrink-0 items-center gap-2">
            <p data-flip-to="value" className="whitespace-nowrap text-[clamp(1.65rem,7.2vw,2.15rem)] font-semibold leading-none tabular-nums tracking-tight text-slate-900 dark:text-white">
              {barValue == null ? '—' : hidden ? '*****' : formatEur(barValue)}
            </p>
            <button
              type="button"
              onClick={toggleHidden}
              aria-pressed={hidden}
              aria-label={hidden ? 'Mostrar importes' : 'Ocultar importes'}
              className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-slate-300"
            >
              {hidden ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
            {liveMove && (
              <Turn amount={liveMove.amount} pct={liveMove.pct} beat={beat} hidden={hidden} className={cn('text-[13px] font-semibold tabular-nums', moveTone(liveMove.amount, hidden))} />
            )}
          </div>
          <div ref={setPaneSlot} className="ml-auto shrink-0" />
        </div>
        {liveDay && (
          <motion.p
            className="mt-1.5 text-[13px] font-semibold text-slate-400"
            initial={window.matchMedia('(prefers-reduced-motion: reduce)').matches ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={jelly}
          >
            {formatDay(liveDay)}
          </motion.p>
        )}
      </div>
      {openAccount && (
        <div className="order-1 flex items-center gap-2">
          <button type="button" onClick={() => setOpenWallet(null)} className="inline-flex items-center gap-0.5 text-sm font-semibold text-slate-500" aria-label="Volver a carteras">
            <ChevronLeft size={16} /> Carteras
          </button>
          <span data-flip-to="logo" className="shrink-0"><PlatformLogo name={openAccount.logoName} size={28} /></span>
          <h2 data-flip-to="name" className="min-w-0 truncate text-base font-semibold">{openAccount.name}</h2>
        </div>
      )}
    </div>
  );

  const resumenTop = (
    <>
      <ResumenBar scroll={scroll} view={view} onView={chooseView} worth={shownWorth} hidden={hidden} />
      <ResumenHero
        scrub={scrub}
        live={view === 'general' && chart === 'line'}
        worth={shownWorth}
        hidden={hidden}
        beat={beat}
        today={data?.today ?? null}
        variation={data?.variation ?? null}
        scroll={scroll}
        onToggleHidden={toggleHidden}
      />
      <div className="no-scrollbar -mx-3 flex min-w-0 gap-2 overflow-x-auto overflow-y-hidden overscroll-x-contain px-3 pb-1 pt-4 empty:hidden sm:-mx-4 sm:px-4 md:-mx-8 md:px-8">
        {offerLine && (
          <button type="button" onClick={() => openOffer(offerLine)} className={CHIP}>
            <span className={CHIP_COUNT}>
              <Tag size={13} strokeWidth={2.2} />
              {hidden ? null : offerCount}
            </span>
            {hidden ? 'Ofertas' : offerLine.priceEur == null ? 'Ofertas' : offerCount > 1 ? `desde ${formatEur(offerLine.priceEur)}` : formatEur(offerLine.priceEur)}
          </button>
        )}
        {followCount > 0 && (
          <button type="button" onClick={() => { setFollowDrop(null); setFollowOpen(true); }} className={CHIP}>
            <span className={CHIP_COUNT}>
              <Star size={13} strokeWidth={2.2} />
              {hidden ? null : followCount}
            </span>
            Sigues
          </button>
        )}
        {dueLine && (
          <button type="button" onClick={() => window.dispatchEvent(new Event('pat-due'))} className={CHIP}>
            <span>{dueLine.direction === 'in' ? 'Ha entrado' : 'Confirmar'} {dueLine.label}{hidden ? '' : ` ${formatEur(dueLine.amount)}`}</span>
          </button>
        )}
        {markLine && markLine.label !== dueLine?.label && (
          <button type="button" onClick={() => window.dispatchEvent(new CustomEvent('pat-plan', { detail: markLine.planId }))} className={CHIP}>
            <span>Hoy {markLine.label}{hidden ? '' : ` ${formatEur(markLine.amount)}`}</span>
          </button>
        )}
        {pendingMonth(data) > 0 && (
          <p className={CHIP}>
            {hidden ? 'Por confirmar' : `Por confirmar ${formatEur(pendingMonth(data))}`}
          </p>
        )}
        {data?.variation.available && data.variation.amount != null && data.contributions.complete && (
          <p className={CHIP}>
            {hidden ? 'Aportado' : `Aportado ${formatSignedEur(data.contributions.eur)}`}
          </p>
        )}
        {data && (
          <button type="button" aria-pressed={countExtras} onClick={toggleExtras} className={cn(CHIP, !countExtras && 'text-slate-400 dark:text-slate-500')}>
            {countExtras ? 'Con extras' : 'Sin extras'}
          </button>
        )}
        {data && (
          <button type="button" onClick={() => setSheet('wealth')} className={CHIP}>
            Patrimonio neto
          </button>
        )}
        {data && (
          <button type="button" onClick={() => setSheet('investments')} className={CHIP}>
            Inversiones
          </button>
        )}
        {data && (
          <button type="button" onClick={() => setSheet('finance')} className={CHIP}>
            Este mes
          </button>
        )}
      </div>
    </>
  );

  const pin = (
    <div ref={topRef}>
      {inAccount ? accountPin : resumenTop}
      {followModal}
      {sheet === 'wealth' && <WealthSheet hidden={hidden} countExtras={countExtras} onClose={() => setSheet(null)} />}
      {sheet === 'investments' && <InvestmentsSheet hidden={hidden} onClose={() => setSheet(null)} />}
      {sheet === 'finance' && <FinanceSheet hidden={hidden} onClose={() => setSheet(null)} />}
    </div>
  );

  if (view === 'cartera') {
    return (
      <div className="mx-auto max-w-3xl space-y-5">
        {pin}
        <AnimatePresence mode="wait" initial={false}>
          <ScreenSwap key={openWallet || 'carteras'} dir={openWallet ? 0 : 1} className="space-y-4">
        {error ? (
          <p className="rounded-2xl bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{error}</p>
        ) : !data ? (
          <QuietLoad />
        ) : (
          <Wallets
            hidden={hidden}
            beat={beat}
            openId={openWallet}
            paneSlot={paneSlot}
            onOpen={setOpenWallet}
            onDay={setLiveDay}
            onMove={setLiveMove}
            onFigure={setFocusFigure}
            accounts={[...ordered.map((row) => ({
              key: row.key,
              name: row.name,
              logoName: row.logoName,
              products: accountProducts(row.name),
              sections: row.sections,
              value: row.value,
              gainEur: row.gainEur,
              gainPct: row.gainPct,
              cash: row.cash,
              kind: row.kind,
              tracking: row.tracking,
              currency: row.currency,
              balance: row.balance,
              pricedOn: row.pricedOn,
              planId: row.planId,
              flows: row.flows,
              fixed: row.fixed,
              purchases: row.purchases,
              sides: row.sides.map((side) => ({
                group: side.group,
                title: side.title,
                total: side.total,
                invested: side.invested,
                gain: side.gain,
                icon: side.icon,
                items: side.items.map((item) => ({ id: item.id || undefined, label: item.label, eur: item.eur, detail: item.detail, image: item.image || skinArt(item.label), costEur: item.costEur ?? null, group: item.group, moves: item.moves || [], quantity: item.quantity })),
              })),
            })), extraWallet(data.extras)]}
            onSaved={load}
            onKeep={(name, amount) => setKeepAsk({ name, amount })}
            onEditExtra={(id) => {
              if (data.extras.some((item) => item.id === id)) {
                openExtra(id);
                return;
              }
              for (const row of ordered) {
                for (const side of row.sides) {
                  const item = side.items.find((part) => part.id === id);
                  if (item) {
                    openPiece(row, item);
                    return;
                  }
                }
              }
            }}
            onAdd={(key, section) => {
              if (key === 'extras') {
                setExtraError('');
                setExtraDraft(blankExtra());
                return;
              }
              const row = ordered.find((item) => item.key === key);
              if (row) openPiece(row, undefined, section);
            }}
            onSections={async (key, sections) => {
              await api(`/api/accounts/${key}`, { method: 'PATCH', body: JSON.stringify({ sections }) });
              await load();
            }}
          />
        )}
        {piece && (
          <PieceDialog
            piece={piece}
            pieceError={pieceError}
            pieceDelete={pieceDelete}
            setPiece={setPiece}
            onSave={() => void savePiece()}
            onDelete={() => { if (pieceDelete) void deletePiece(); else setPieceDelete(true); }}
          />
        )}
        {extraDraft && <ExtraDialog draft={extraDraft} error={extraError} setDraft={setExtraDraft} onClose={() => setExtraDraft(null)} onSave={() => void saveExtra()} onDelete={() => void deleteExtra()} />}
        {keepAsk && (
          <Modal title="¿Lo guardas?" onClose={() => setKeepAsk(null)}>
            <p className="text-sm font-medium text-slate-500">Un reloj, un PC o un anillo se quedan. Una cena no.</p>
            <div className="mt-4 grid gap-2">
              <Button onClick={() => { setExtraDraft(blankExtra({ name: keepAsk.name, value: String(keepAsk.amount), cost: String(keepAsk.amount), boughtOn: new Date().toISOString().slice(0, 10) })); setKeepAsk(null); }}>Guardarlo en extras</Button>
              <Button variant="secondary" onClick={() => setKeepAsk(null)}>No, era un gasto</Button>
            </div>
          </Modal>
        )}
        {!openWallet && (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="flex w-full items-center gap-3 rounded-[28px] border border-dashed border-slate-300/90 bg-white/40 px-5 py-3.5 text-left text-slate-600 backdrop-blur-xl hover:bg-white/70 dark:border-white/15 dark:bg-white/5 dark:text-slate-300"
          >
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-slate-300/80 dark:border-white/15">
              <Plus size={15} />
            </span>
            <span className="text-sm font-semibold">Añadir sitio</span>
          </button>
        )}
          </ScreenSwap>
        </AnimatePresence>
        {adding && <QuickSplit onClose={() => setAdding(false)} onSaved={load} />}
      </div>
    );
  }
  if (error) {
    return (
      <div className="mx-auto max-w-3xl space-y-5">
        {pin}
        <p className="rounded-2xl bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{error}</p>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="mx-auto max-w-3xl space-y-5">
        {pin}
        <QuietLoad />
      </div>
    );
  }

  const mask = (value: string) => (hidden ? '*****' : value);
  const slices = rows.filter((row) => row.value != null && row.value > 0).map((row) => ({ key: row.key, name: row.name, eur: row.value as number, color: row.color }));
  if (countExtras && extraWealth > 0) slices.push({ key: 'extras', name: 'Extras', eur: extraWealth, color: '#3F3A4A' });


  const still = prefersStill();
  return (
    <div
      className="mx-auto max-w-3xl space-y-5"
      onClickCapture={(event) => {
        // Continuidad Resumen → cartera: se lee la fila pulsada (lista «Sitios» sin tocar, D027).
        const enter = event.target instanceof Element ? event.target.closest('button[aria-label^="Entrar en "]') : null;
        const row = enter?.closest('[role="button"]');
        if (!enter || !row) return;
        captureFlip(row, { logo: row.firstElementChild, name: enter.querySelector('span'), value: row.lastElementChild?.firstElementChild ?? null });
      }}
    >
      {pin}
      <AnimatePresence mode="wait" initial={false}>
        <ScreenSwap key="general" dir={-1} className="space-y-8 pb-6">
      <section aria-label="Gráfica">
        <div className="relative -mx-1">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div
              key={chart}
              initial={still ? false : { opacity: 0, scale: 0.97, y: 6 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={still ? { opacity: 0 } : { opacity: 0, scale: 0.985, transition: quickOut }}
              transition={still ? { duration: 0 } : softSpring}
              // Sin saltos de geometría (D040): la gráfica de línea ocupa 192 px desde el primer fotograma (hueco de
              // carga incluido). Antes el hueco medía 184 px y la gráfica pasaba de 168 a 192 px al pintarse, y empujaba
              // los rangos y «Sitios» 24 px hacia abajo.
              className={cn('origin-top', chart === 'line' && 'min-h-[192px]')}
            >
              {chart === 'line' ? (
                linePoints.length >= 2 ? (
                  <StillChart
                    quiet
                    tone="ink"
                    hidden={hidden}
                    points={linePoints}
                    now={shownWorth ?? data.series[data.series.length - 1]?.eur ?? 0}
                    base={lineRange === 'MAX' ? paidBase : null}
                    spent={lineRange === 'MAX' && paid > 0 ? paid : null}
                    onValue={scrub.onValue}
                    onDay={scrub.onDay}
                    onMove={scrub.onMove}
                    emptyText=""
                  />
                ) : (
                  <div className="h-[192px]" role="status" aria-busy={!lineReady}>
                    <span className="sr-only">Cargando</span>
                  </div>
                )
              ) : slices.length > 0 ? (
                <Donut slices={slices} hidden={hidden} />
              ) : (
                <p className="py-16 text-center text-[13px] font-medium text-slate-400">El reparto aparece cuando haya saldo en algún sitio.</p>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
        <div className="mt-3 flex min-h-9 items-center justify-between gap-2">
          <AnimatePresence initial={false} mode="popLayout">
            {chart === 'line' ? (
              <motion.div key="ranges" initial={still ? false : { opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -8, transition: quickOut }} transition={still ? { duration: 0 } : softSpring}>
                <RangeBar value={lineRange} onChange={setLineRange} />
              </motion.div>
            ) : (
              <motion.p key="ring" initial={still ? false : { opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -8, transition: quickOut }} transition={still ? { duration: 0 } : softSpring} className="text-[13px] font-medium text-slate-400">
                Reparto por sitio
              </motion.p>
            )}
          </AnimatePresence>
          <ChartToggle value={chart} onChange={chooseChart} />
        </div>
      </section>

      <section aria-label="Sitios">
        <div className="mb-1 flex items-end justify-between gap-3">
          <h2 className="text-[19px] font-semibold tracking-[-0.02em] text-slate-950 dark:text-white">Sitios</h2>
          {ordered.length > 0 && (
            <button type="button" onClick={cycleSort} className="inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-[13px] font-medium text-slate-400 transition-colors hover:text-slate-600 dark:hover:text-slate-300">
              <ArrowUpDown size={13} />
              {SORTS.find((item) => item.id === sort)?.label}
            </button>
          )}
        </div>
        {found && listed.length === 0 && <p className="py-8 text-center text-sm font-medium text-slate-400">Nada coincide con «{query.trim()}».</p>}
        {(listed.length > 0 || (!found && countExtras && extraWealth > 0)) && <div className="divide-y divide-slate-100 dark:divide-white/[0.08]">
        {listed.map((source, index) => {
          // Con búsqueda, una cuenta encontrada por sus activos se abre y enseña solo esos activos.
          const narrowed = found?.get(source.key);
          const row = narrowed ? { ...source, sides: narrowed } : source;
          const frame = row.frames[beat % row.frames.length];
          const open = openKey === row.key || Boolean(narrowed);
          const held = row.sides.filter((side) => side.group !== 'cash').reduce((sum, side) => sum + side.items.length, 0);
          const caption = row.tracking === 'positions' && held > 0 ? `${held} ${held === 1 ? 'posición' : 'posiciones'}` : 'Saldo';
          return (
            // Entrada de la fila en CSS (F.1 §15): mismo recorrido y retraso que el muelle «glide», sin un componente de animación por fila.
            <div key={row.key} className={still ? undefined : 'account-row-rise'} style={still ? undefined : { animationDelay: `${Math.min(index, 5) * 40}ms` }}>
              <div
                role="button"
                tabIndex={0}
                aria-expanded={open}
                onPointerDown={(event) => holdAccount(row, event)}
                onContextMenu={(event) => {
                  event.preventDefault();
                  setConfirmDelete(false);
                  const place = placeMenu(event.clientX, event.clientY);
                  setMenu({ id: row.key, name: row.name, cash: row.cash, ...place });
                }}
                onClick={() => {
                  if (suppressClick.current) {
                    suppressClick.current = false;
                    return;
                  }
                  setOpenKey(open ? null : row.key);
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    setOpenKey(open ? null : row.key);
                  }
                }}
                className="hold-target -mx-2 flex w-[calc(100%+1rem)] cursor-pointer items-center gap-3 rounded-2xl px-2 py-3.5 text-left transition-colors duration-150 active:bg-slate-50 dark:active:bg-white/[0.04]"
              >
                <PlatformLogo name={row.logoName} size={38} />
                <span className="min-w-0 flex-1">
                  <button
                    type="button"
                    onPointerDown={(event) => event.stopPropagation()}
                    onClick={(event) => {
                      event.stopPropagation();
                      setView('cartera');
                      setOpenWallet(row.key);
                    }}
                    className="inline-flex max-w-full min-w-0 items-center gap-0.5 text-[15px] font-semibold leading-tight text-slate-950 dark:text-white"
                    aria-label={`Entrar en ${row.name}`}
                  >
                    <span className="truncate">{row.name}</span>
                    <ChevronRight size={14} className="shrink-0 opacity-40" />
                  </button>
                  <span className="mt-0.5 block truncate text-[13px] font-medium text-slate-400 dark:text-slate-500">{caption}</span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block whitespace-nowrap text-[15px] font-semibold leading-tight tabular-nums tracking-tight text-slate-950 dark:text-white">
                    {row.value == null ? '—' : <RisingAmount value={row.value} hidden={hidden} card delay={40} />}
                  </span>
                  <Flip id={hidden ? 'hidden' : frame.text} className={cn('mt-0.5 text-[13px] font-semibold tabular-nums', hidden ? 'text-slate-400' : frame.className)}>
                    {mask(frame.text)}
                  </Flip>
                </span>
              </div>
              <AccountFold open={open}>
                <ul className="mb-2 rounded-2xl bg-slate-50/80 px-4 dark:bg-white/[0.04]">
                    {row.sides.length > 1 && (
                      <li className="pt-4 pb-1">
                        <FoldShare sides={row.sides} color={row.color} />
                      </li>
                    )}
                    {row.sides.length === 0 && <li className="py-3 text-xs font-semibold text-slate-400">Sin desglose todavía.</li>}
                    {row.sides.map((side) => {
                      const alone = side.items.length === 1 ? side.items[0] : null;
                      if (side.group === 'cash' || !alone) {
                        return (
                          <li key={side.group} className="border-t border-slate-200/80 first:border-t-0 dark:border-white/10">
                            {side.group !== 'cash' && side.items.length > 1 && (
                              <div className="flex items-baseline justify-between gap-3 pt-3.5">
                                <span className="text-xs font-semibold text-slate-400">
                                  {side.title}
                                  {side.gain != null && Math.round(side.gain * 100) !== 0 && (
                                    <span className={toneClass(side.gain)}> · {mask(formatSignedEur(side.gain))}</span>
                                  )}
                                </span>
                                <span className="text-xs font-semibold tabular-nums text-slate-500">
                                  <RisingAmount value={side.total} hidden={hidden} />
                                </span>
                              </div>
                            )}
                            {side.group === 'cash' && (
                              <div className="flex items-center justify-between gap-3 py-3.5">
                                <span className="text-[15px] font-bold">{side.title}</span>
                                <span className={cn('text-[15px] font-semibold tabular-nums', side.total < 0 && 'text-rose-600')}>
                                  <RisingAmount value={side.total} hidden={hidden} signed={side.total < 0} />
                                </span>
                              </div>
                            )}
                            {side.group !== 'cash' && side.items.map((item) => {
                              const move = pieceMove(item);
                              const detail = foldDetail(item.detail);
                              const average = hidden ? '' : pieceAverage(item);
                              return (
                                <button
                                  key={item.id || item.label}
                                  type="button"
                                  onClick={() => item.id && openPiece(row, item)}
                                  className="flex w-full items-center gap-3 py-2.5 text-left"
                                >
                                  <span className="min-w-0 flex-1">
                                    <span className="block truncate text-[15px] font-bold leading-tight">{item.label}</span>
                                    {detail && <span className="mt-0.5 block truncate text-xs font-medium text-slate-400">{detail}</span>}
                                    {average && <span className="mt-0.5 block text-xs font-medium leading-snug text-slate-400">{average}</span>}
                                  </span>
                                  <span className="shrink-0 text-right">
                                    <span className="block text-[15px] font-semibold tabular-nums">
                                      <RisingAmount value={item.eur} hidden={hidden} />
                                    </span>
                                    {move && <span className={cn('mt-0.5 block text-xs font-semibold tabular-nums', move.className)}>{mask(move.text)}</span>}
                                  </span>
                                </button>
                              );
                            })}
                          </li>
                        );
                      }
                      const move = pieceMove(alone);
                      const caption = [side.title, foldDetail(alone.detail)].filter(Boolean).join(' · ');
                      const average = hidden ? '' : pieceAverage(alone);
                      return (
                        <li key={side.group} className="border-t border-slate-200/80 first:border-t-0 dark:border-white/10">
                          <button
                            type="button"
                            onClick={() => alone.id && openPiece(row, alone)}
                            className="flex w-full items-center gap-3 py-3.5 text-left"
                          >
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[15px] font-bold leading-tight">{alone.label}</span>
                              <span className="mt-0.5 block truncate text-xs font-medium text-slate-400">{caption}</span>
                              {average && <span className="mt-0.5 block text-xs font-medium leading-snug text-slate-400">{average}</span>}
                            </span>
                            <span className="shrink-0 text-right">
                              <span className="block text-[15px] font-semibold tabular-nums">
                                <RisingAmount value={alone.eur} hidden={hidden} />
                              </span>
                              {move && <span className={cn('mt-0.5 block text-xs font-semibold tabular-nums', move.className)}>{mask(move.text)}</span>}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                    {row.tracking === 'positions' && (
                      <li className="border-t border-slate-200/80 dark:border-white/10">
                        <button type="button" onClick={() => openPiece(row)} className="inline-flex items-center gap-1.5 py-3.5 text-sm font-semibold text-slate-500">
                          <Plus size={14} /> Añadir
                        </button>
                      </li>
                    )}
                  </ul>
              </AccountFold>
            </div>
          );
        })}
        {countExtras && extraWealth > 0 && (
          <button type="button" onClick={() => { setView('cartera'); setOpenWallet('extras'); }} className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-2xl px-2 py-3.5 text-left transition-colors active:bg-slate-50 dark:active:bg-white/[0.04]">
            <img src="/extras/objeto.svg" alt="" className="h-[38px] w-[38px] rounded-xl" />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold">Extras</span>
              <span className="mt-0.5 block text-lg font-semibold leading-none tabular-nums tracking-tight"><RisingAmount value={extraWealth} hidden={hidden} card /></span>
            </span>
          </button>
        )}
        </div>}
        <motion.button
          type="button"
          onClick={() => setAdding(true)}
          initial={still ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={still ? { duration: 0 } : { ...glide, delay: 0.06 }}
          className="-mx-2 mt-1 flex w-[calc(100%+1rem)] items-center gap-3 rounded-2xl px-2 py-3 text-left text-slate-500 transition-colors hover:text-slate-700 active:bg-slate-50 dark:text-slate-400 dark:hover:text-slate-200 dark:active:bg-white/[0.04]"
        >
          <span className="grid h-[38px] w-[38px] shrink-0 place-items-center rounded-full bg-slate-100 dark:bg-white/[0.08]">
            <Plus size={16} />
          </span>
          <span className="text-[15px] font-semibold">Añadir sitio</span>
        </motion.button>
      </section>

      <HomeGlance data={data} hidden={hidden} notes={offerNotes} />
        </ScreenSwap>
      </AnimatePresence>
      {adding && <QuickSplit onClose={() => setAdding(false)} onSaved={load} />}
      {menu && (
        <HoldMenu top={menu.top} left={menu.left} onClose={() => setMenu(null)}>
          <button
            type="button"
            onClick={() => {
              setEditor({ id: menu.id, name: menu.name, balance: String(menu.cash) });
              setMenu(null);
            }}
            className={cn(holdItemClass, 'text-slate-800 dark:text-slate-100')}
          >
            <Pencil size={14} /> Editar
          </button>
          <button
            type="button"
            onClick={() => { if (confirmDelete) void deleteAccount(); else setConfirmDelete(true); }}
            className={cn(holdItemClass, 'text-[#ea3943]')}
          >
            <Trash2 size={14} /> {confirmDelete ? 'Confirmar' : 'Eliminar'}
          </button>
        </HoldMenu>
      )}
      {piece && (
        <PieceDialog
          piece={piece}
          pieceError={pieceError}
          pieceDelete={pieceDelete}
          setPiece={setPiece}
          onSave={() => void savePiece()}
          onDelete={() => { if (pieceDelete) void deletePiece(); else setPieceDelete(true); }}
        />
      )}
      {extraDraft && <ExtraDialog draft={extraDraft} error={extraError} setDraft={setExtraDraft} onClose={() => setExtraDraft(null)} onSave={() => void saveExtra()} onDelete={() => void deleteExtra()} />}
      {keepAsk && (
        <Modal title="¿Lo guardas?" onClose={() => setKeepAsk(null)}>
          <p className="text-sm font-medium text-slate-500">Un reloj, un PC o un anillo se quedan. Una cena no.</p>
          <div className="mt-4 grid gap-2">
            <Button onClick={() => { setExtraDraft(blankExtra({ name: keepAsk.name, value: String(keepAsk.amount), cost: String(keepAsk.amount), boughtOn: new Date().toISOString().slice(0, 10) })); setKeepAsk(null); }}>Guardarlo en extras</Button>
            <Button variant="secondary" onClick={() => setKeepAsk(null)}>No, era un gasto</Button>
          </div>
        </Modal>
      )}
      {editor && (
        <Modal title={`Editar ${editor.name}`} onClose={() => setEditor(null)}>
          <div className="grid gap-4">
            <Input label="Nombre" value={editor.name} onChange={(event) => setEditor({ ...editor, name: event.target.value })} />
            <Input label="Saldo" type="number" min="0" step="any" value={editor.balance} onChange={(event) => setEditor({ ...editor, balance: event.target.value })} />
            <Button onClick={() => void saveAccount()}>Guardar</Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
