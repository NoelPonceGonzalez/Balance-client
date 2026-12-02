import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import tesseractWorkerUrl from 'tesseract.js/dist/worker.min.js?url';
import { createPortal } from 'react-dom';
import { ChevronDown, ChevronLeft, ImagePlus, Plus, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { modalPanelClass } from '@/components/Modal';
import { DiscardAsk } from '@/components/DiscardAsk';
import { concealCamera, flyPhoto, revealCamera } from '@/lib/camera-reveal';
import { jelly, quickOut, softSpring } from '@/lib/motion';
import { formatPct } from '@/lib/format';
import { PlatformLogo } from '@/components/PlatformLogo';
import { api, ApiError } from '@/lib/api';
import { createIntent } from '@/lib/idempotency';
import { classifyLine, fold, groupForKind, isCashName, looksLikeWallet, paintLine, readWalletText, type PhotoClass, type PhotoRead } from '@/lib/read-wallet';
import { cachedWallets, loadWallets, type WalletAccount } from '@/lib/wallet-accounts';
import { buildCapturePlan, otherAccount, readAmount, sortCapture, tickerOf, arrivalOf, type BookHolding, type ImportBody, type RecentMove } from '@/lib/wallet-import-plan';
import { PLATFORMS, type PlatformPreset } from '@/lib/platforms';
import { readTicketText, ticketCheck, ticketDraft, type TicketRead } from '@/lib/ticket-read';
import { flowIn, flowOut } from '@/lib/flow';
import { cn } from '@/lib/utils';
import type { PlanRow } from '@/lib/types';

type Bank = WalletAccount;

interface WalletLine {
  key: string;
  name: string;
  amount: string;
  gain: string;
  tone: '' | 'up' | 'down';
  assetClass: PhotoClass;
  cash?: boolean;
}

interface Member {
  userId: string;
  name: string;
  color: string;
}

interface OcrNote {
  status?: string;
  progress?: number;
}

interface OcrApi {
  createWorker: (langs: string, oem: 1, options: { workerPath: string; corePath: string; langPath: string; workerBlobURL: boolean; gzip: boolean; logger?: (message: OcrNote) => void }) => Promise<{ setParameters: (params: Record<string, string>) => Promise<unknown>; recognize: (image: string, opts?: object, output?: { text?: boolean; blocks?: boolean }) => Promise<{ data: { text: string; blocks?: { paragraphs?: { lines?: { words?: OcrWord[] }[] }[] }[] | null } }>; terminate: () => Promise<unknown> }>;
  PSM: { SINGLE_BLOCK: string };
}

const chipOn = 'border-slate-200 bg-slate-100 text-slate-800 dark:border-white/15 dark:bg-white/10 dark:text-white';
const sheetIn = { opacity: 0, y: 28, scale: 0.96 };
const sheetOn = { opacity: 1, y: 0, scale: 1 };
const sheetSpring = { ...softSpring, opacity: { duration: 0.18 } };

function madridDay(daysBack = 0): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(Date.now() - daysBack * 86_400_000));
}

function PhotoWash({ src }: { src: string }) {
  return <img src={src} alt="" className="absolute inset-0 h-full w-full scale-110 object-cover blur-2xl" />;
}

function ReadMark({ className = 'h-16 w-16' }: { className?: string }) {
  const still = prefersStill();
  return (
    <div className={cn('relative', className)} aria-hidden>
      <svg viewBox="0 0 64 64" className="h-full w-full">
        <circle cx="32" cy="32" r="26" fill="none" className="stroke-slate-200" strokeWidth="3" />
      </svg>
      <motion.svg
        viewBox="0 0 64 64"
        className="absolute inset-0 h-full w-full"
        animate={still ? undefined : { rotate: 360 }}
        transition={still ? undefined : { duration: 1.05, repeat: Infinity, ease: 'linear' }}
      >
        <circle cx="32" cy="32" r="26" fill="none" className="stroke-slate-950" strokeWidth="3" strokeLinecap="round" strokeDasharray="28 136" />
      </motion.svg>
      <motion.svg
        viewBox="0 0 64 64"
        className="absolute inset-0 h-full w-full"
        animate={still ? undefined : { rotate: -360 }}
        transition={still ? undefined : { duration: 1.7, repeat: Infinity, ease: 'linear' }}
      >
        <circle cx="32" cy="32" r="18" fill="none" className="stroke-slate-400" strokeWidth="2" strokeLinecap="round" strokeDasharray="16 98" />
      </motion.svg>
      <motion.span
        className="absolute top-1/2 left-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-slate-950"
        animate={still ? undefined : { scale: [0.8, 1.25, 0.8], opacity: [0.45, 1, 0.45] }}
        transition={still ? undefined : { duration: 1.05, repeat: Infinity, ease: [0.45, 0.05, 0.55, 0.95] }}
      />
    </div>
  );
}

function prefersStill(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function AcceptButton({
  mark,
  disabled,
  onClick,
}: {
  mark: 'idle' | 'spin' | 'ok' | 'bad';
  disabled: boolean;
  onClick: () => void;
}) {
  const still = prefersStill();
  const live = mark !== 'idle';
  const label = mark === 'spin' ? 'Guardando' : mark === 'ok' ? 'Guardado' : mark === 'bad' ? 'No se ha guardado' : 'Aceptar';
  return (
    <button
      type="button"
      disabled={disabled || live}
      onClick={onClick}
      aria-live="polite"
      aria-label={label}
      className={cn('relative grid h-[52px] w-full place-items-center overflow-hidden rounded-full bg-slate-950 text-[15px] font-semibold text-white dark:bg-white dark:text-slate-950', disabled && !live && 'opacity-40')}
    >
      <motion.span animate={{ opacity: live ? 0 : 1, y: live ? 10 : 0 }} transition={{ duration: still ? 0 : 0.22 }} className={cn(live && 'pointer-events-none')}>
        Aceptar
      </motion.span>
      <motion.span aria-hidden className="absolute grid place-items-center" initial={false} animate={{ opacity: live ? 1 : 0, scale: live ? 1 : 0.7 }} transition={still ? { duration: 0 } : { type: 'spring', stiffness: 460, damping: 28 }}>
        <svg viewBox="0 0 32 32" className="h-7 w-7">
          <motion.circle
            cx="16"
            cy="16"
            r="11"
            fill="none"
            strokeWidth="2.2"
            strokeLinecap="round"
            className={mark === 'ok' ? 'stroke-emerald-300' : mark === 'bad' ? 'stroke-rose-300' : 'stroke-current'}
            style={{ transformOrigin: '16px 16px' }}
            animate={mark === 'spin' ? { rotate: 360, pathLength: 0.26 } : { rotate: 0, pathLength: mark === 'idle' ? 0 : 1 }}
            transition={mark === 'spin' ? { rotate: { duration: still ? 0 : 0.85, repeat: Infinity, ease: 'linear' }, pathLength: { duration: 0.2 } } : { duration: still ? 0 : 0.34, ease: [0.22, 1, 0.36, 1] }}
          />
          {mark === 'ok' && (
            <motion.path d="M10.2 16.5 14.1 20.2 21.8 12.2" fill="none" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="stroke-emerald-300" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: still ? 0 : 0.32, delay: still ? 0 : 0.12 }} />
          )}
          {mark === 'bad' && (
            <motion.path d="M12 12 20 20 M20 12 12 20" fill="none" strokeWidth="2.2" strokeLinecap="round" className="stroke-rose-300" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: still ? 0 : 0.28, delay: still ? 0 : 0.08 }} />
          )}
        </svg>
      </motion.span>
    </button>
  );
}

function ChipRail({ children }: { children: ReactNode }) {
  const frame = useRef<HTMLDivElement>(null);
  const moved = useRef(false);

  useEffect(() => {
    const node = frame.current;
    if (!node) return;
    let active = false;
    let originX = 0;
    let originLeft = 0;
    let lastX = 0;
    let lastTime = 0;
    let velocity = 0;
    let coast = 0;

    const down = (event: PointerEvent) => {
      active = true;
      moved.current = false;
      originX = event.clientX;
      originLeft = node.scrollLeft;
      lastX = event.clientX;
      lastTime = event.timeStamp;
      velocity = 0;
      cancelAnimationFrame(coast);
    };
    const move = (event: PointerEvent) => {
      if (!active) return;
      const dx = event.clientX - originX;
      if (Math.abs(dx) <= 8) return;
      if (!moved.current) {
        moved.current = true;
        try { node.setPointerCapture(event.pointerId); } catch { /* el gesto sintético no se puede capturar */ }
      }
      const dt = event.timeStamp - lastTime;
      if (dt > 0) velocity = (event.clientX - lastX) / dt;
      lastX = event.clientX;
      lastTime = event.timeStamp;
      node.scrollLeft = originLeft - dx;
    };
    const up = (event: PointerEvent) => {
      if (!active) return;
      active = false;
      try { if (node.hasPointerCapture(event.pointerId)) node.releasePointerCapture(event.pointerId); } catch { /* ya suelto */ }
      const max = node.scrollWidth - node.clientWidth;
      let speed = -velocity * 16;
      const tick = () => {
        speed *= 0.9;
        if (Math.abs(speed) < 0.4) return;
        const next = node.scrollLeft + speed;
        node.scrollLeft = Math.min(max, Math.max(0, next));
        if (next <= 0 || next >= max) return;
        coast = requestAnimationFrame(tick);
      };
      coast = requestAnimationFrame(tick);
    };

    node.addEventListener('pointerdown', down);
    node.addEventListener('pointermove', move);
    node.addEventListener('pointerup', up);
    node.addEventListener('pointercancel', up);
    return () => {
      cancelAnimationFrame(coast);
      node.removeEventListener('pointerdown', down);
      node.removeEventListener('pointermove', move);
      node.removeEventListener('pointerup', up);
      node.removeEventListener('pointercancel', up);
    };
  }, []);

  return (
    <div className="w-full min-w-0 px-5">
      <div
        ref={frame}
        data-rail="follow"
        onClickCapture={(event) => {
          if (!moved.current) return;
          event.preventDefault();
          event.stopPropagation();
          moved.current = false;
        }}
        className="w-full min-w-0 cursor-grab touch-pan-y overflow-x-auto overscroll-x-contain pb-1 active:cursor-grabbing [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <div className="flex w-max gap-2 pr-4">{children}</div>
      </div>
    </div>
  );
}

const COIN_MARK: Record<string, { color: string; ink: string; glyph: string }> = {
  BTC: { color: '#f7931a', ink: '#fff', glyph: '₿' },
  ETH: { color: '#627eea', ink: '#fff', glyph: 'Ξ' },
  BETH: { color: '#627eea', ink: '#fff', glyph: 'Ξ' },
  SOL: { color: '#9945ff', ink: '#fff', glyph: 'S' },
  OKSOL: { color: '#9945ff', ink: '#fff', glyph: 'S' },
  BNB: { color: '#f3ba2f', ink: '#1c1917', glyph: 'B' },
  USDC: { color: '#2775ca', ink: '#fff', glyph: '$' },
  USDT: { color: '#26a17b', ink: '#fff', glyph: '₮' },
  XRP: { color: '#23292f', ink: '#fff', glyph: 'X' },
  EUR: { color: '#1d4ed8', ink: '#fff', glyph: '€' },
  DOGE: { color: '#c2a633', ink: '#fff', glyph: 'Ð' },
  HYPE: { color: '#0d9488', ink: '#fff', glyph: 'H' },
  PEPE: { color: '#3c9d45', ink: '#fff', glyph: 'P' },
  PENGU: { color: '#38bdf8', ink: '#0f172a', glyph: 'P' },
  LINK: { color: '#2a5ada', ink: '#fff', glyph: 'L' },
  AVAX: { color: '#e84142', ink: '#fff', glyph: 'A' },
  ADA: { color: '#0033ad', ink: '#fff', glyph: 'A' },
  LINEA: { color: '#61dfff', ink: '#0f172a', glyph: 'L' },
  ASTER: { color: '#7c3aed', ink: '#fff', glyph: 'A' },
};

function coinKey(name: string): string {
  const hit = name.toUpperCase().match(/\b(OKSOL|BETH|USDC|USDT|BTC|ETH|HYPE|SOL|BNB|XRP|EUR|DOGE|ADA|AVAX|LINK|PEPE|PENGU|LINEA|ASTER)\b/);
  return hit?.[1] || name.replace(/[^a-zA-Z0-9]/g, '').slice(0, 4).toUpperCase();
}

function LineMark({ name }: { name: string }) {
  const key = coinKey(name);
  const mark = COIN_MARK[key];
  if (mark) {
    return (
      <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-[13px] font-bold" style={{ background: mark.color, color: mark.ink }}>
        {mark.glyph}
      </span>
    );
  }
  return (
    <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-slate-100 text-[11px] font-bold text-slate-600">
      {(key || '?').slice(0, 2)}
    </span>
  );
}

interface TicketLine {
  key: string;
  name: string;
  amount: string;
}

function euros(value: number): string {
  return new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' }).format(value);
}

function showAmount(value: number): string {
  return new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
}

function coinTotal(value: number): string {
  if (!(value > 0) || !Number.isFinite(value)) return '';
  const digits = value >= 100 ? 2 : value >= 1 ? 4 : 8;
  return value.toFixed(digits).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
}

function livePrice(name: string, rows: BookHolding[]): number {
  const ticker = tickerOf(name);
  const hit = rows.find((item) => {
    if (!((item.unitMarketValue ?? 0) > 0)) return false;
    if (ticker && (tickerOf(item.name) === ticker || (item.symbol || '').trim().toUpperCase() === ticker)) return true;
    return fold(item.name) === fold(name);
  });
  return hit?.unitMarketValue || 0;
}

function plainAmount(raw: string): string {
  return raw.trim().replace(/^[+−-]\s*/, '');
}

function LineSheet({
  line,
  onClose,
  onApply,
  onRemove,
}: {
  line: WalletLine;
  onClose: () => void;
  onApply: (next: Pick<WalletLine, 'name' | 'amount' | 'gain' | 'tone'>) => void;
  onRemove: () => void;
}) {
  const opening = line.gain.trim();
  const gainNumber = readAmount(opening);
  const knownGain = opening !== '' && Number.isFinite(gainNumber);
  const amountNumber = readAmount(line.amount);
  const cashLine = !!line.cash;
  const [name, setName] = useState(line.name);
  const [amount, setAmount] = useState(plainAmount(line.amount).replace(/^[+−-]/, ''));
  const [side, setSide] = useState<'up' | 'down' | 'none'>(
    knownGain ? (gainNumber < 0 ? 'down' : 'up')
      : cashLine ? (amountNumber < 0 ? 'down' : 'up')
        : line.tone === 'down' ? 'down' : line.tone === 'up' ? 'up' : 'none',
  );
  const [gain, setGain] = useState(knownGain ? showAmount(Math.abs(gainNumber)) : '');
  const field = 'w-full rounded-2xl bg-slate-100 px-3 py-3 text-[16px] font-semibold outline-none placeholder:font-medium placeholder:text-slate-400 dark:bg-white/10';
  const apply = () => {
    const magnitude = plainAmount(amount).replace(/^[+−-]/, '');
    if (cashLine) {
      onApply({
        name: name.trim(),
        amount: side === 'down' ? `−${magnitude}` : side === 'up' ? magnitude : amountNumber < 0 ? `−${magnitude}` : magnitude,
        gain: '',
        tone: '',
      });
      return;
    }
    const difference = plainAmount(gain);
    const signed = side === 'none' || !difference ? '' : `${side === 'down' ? '−' : '+'}${difference}`;
    onApply({
      name: name.trim(),
      amount: magnitude,
      gain: signed,
      tone: signed ? '' : side === 'none' ? '' : side,
    });
  };
  return (
    <div className="absolute inset-0 z-20 flex items-end justify-center bg-slate-900/25 p-3 sm:items-center" onClick={onClose}>
      <motion.div role="dialog" aria-labelledby="line-edit" className={cn(modalPanelClass, 'w-full max-w-sm')} onClick={(event) => event.stopPropagation()} initial={prefersStill() ? false : sheetIn} animate={sheetOn} transition={sheetSpring}>
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 id="line-edit" className="text-[20px] font-semibold tracking-tight">La línea</h2>
          <button type="button" onClick={onClose} className="rounded-full border border-slate-200/90 bg-white/60 px-3 py-1 text-[13px] font-medium text-slate-600">Cerrar</button>
        </div>
        <label className="block">
          <span className="text-[13px] font-medium text-slate-500">Qué es</span>
          <textarea value={name} autoFocus rows={2} onChange={(event) => setName(event.target.value)} placeholder="Steam, HYPE…" className={cn(field, 'mt-1.5 resize-none leading-snug')} />
        </label>
        <label className="mt-3 block">
          <span className="text-[13px] font-medium text-slate-500">Importe</span>
          <input value={amount} onChange={(event) => setAmount(event.target.value)} inputMode="decimal" placeholder="0,00" className={cn(field, 'mt-1.5 text-right tabular-nums')} />
        </label>
        <p className="mt-4 text-[13px] font-medium text-slate-500">{cashLine ? 'El movimiento' : 'La diferencia'}</p>
        <div className="mt-1.5 grid grid-cols-2 rounded-full bg-slate-100 p-1 dark:bg-white/10">
          <button type="button" aria-pressed={side === 'up'} onClick={() => setSide(side === 'up' ? 'none' : 'up')} className={cn('rounded-full py-2 text-[14px] font-semibold', side === 'up' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-500')}>{cashLine ? 'Ha entrado' : 'Subido'}</button>
          <button type="button" aria-pressed={side === 'down'} onClick={() => setSide(side === 'down' ? 'none' : 'down')} className={cn('rounded-full py-2 text-[14px] font-semibold', side === 'down' ? 'bg-white text-rose-700 shadow-sm' : 'text-slate-500')}>{cashLine ? 'Ha salido' : 'Bajado'}</button>
        </div>
        {!cashLine && side !== 'none' && (
          <label className="mt-3 block">
            <span className={cn('text-[13px] font-medium', side === 'down' ? 'text-rose-600' : 'text-emerald-700')}>{side === 'down' ? 'Cuánto ha bajado' : 'Cuánto ha subido'}</span>
            <input value={gain} onChange={(event) => setGain(event.target.value)} inputMode="decimal" placeholder="0,00" className={cn(field, 'mt-1.5 text-right tabular-nums', side === 'down' ? 'text-rose-600' : 'text-emerald-700')} />
          </label>
        )}
        <button type="button" onClick={apply} className="mt-4 w-full rounded-full bg-slate-950 py-3.5 text-[15px] font-semibold text-white">Listo</button>
        <button type="button" onClick={onRemove} className="mt-2 w-full py-2 text-[13px] font-semibold text-slate-400">Quitar esta línea</button>
      </motion.div>
    </div>
  );
}

function ticketTitle(rows: TicketLine[]): string {
  const names = rows.map((row) => row.name.trim());
  if (names.length <= 1) return (names[0] || '').slice(0, 80);
  let title = names[0];
  for (let index = 1; index < names.length; index += 1) {
    const next = `${title}, ${names[index]}`;
    if (next.length > 80) return `${title} y ${names.length - index} más`.slice(0, 80);
    title = next;
  }
  return title;
}

function shrinkPhoto(source: CanvasImageSource, width: number, height: number, sharp = false): string {
  const longest = Math.max(width, height);
  const cap = sharp ? 1800 : 1280;
  const scale = longest > cap ? cap / longest : 1;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const pen = canvas.getContext('2d');
  if (!pen) return '';
  pen.drawImage(source, 0, 0, canvas.width, canvas.height);
  if (sharp) return canvas.toDataURL('image/jpeg', 0.92);
  let quality = 0.72;
  let url = canvas.toDataURL('image/jpeg', quality);
  while (url.length > 420_000 && quality > 0.42) {
    quality -= 0.08;
    url = canvas.toDataURL('image/jpeg', quality);
  }
  return url.length > 500_000 ? '' : url;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('foto'));
    image.src = url;
  });
}

async function fitReceipt(dataUrl: string): Promise<string> {
  if (dataUrl.length <= 500_000) return dataUrl;
  const image = await loadImage(dataUrl);
  return shrinkPhoto(image, image.naturalWidth, image.naturalHeight, false);
}

interface OcrWord {
  text: string;
  bbox: { x0: number; y0: number; x1: number; y1: number };
}

function preparePhoto(dataUrl: string): Promise<{ image: string; pixels: ImageData | null }> {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const pen = canvas.getContext('2d', { willReadFrequently: true });
      if (!pen) {
        resolve({ image: dataUrl, pixels: null });
        return;
      }
      pen.drawImage(image, 0, 0);
      const frame = pen.getImageData(0, 0, canvas.width, canvas.height);
      const pixels = new ImageData(new Uint8ClampedArray(frame.data), frame.width, frame.height);
      const data = frame.data;
      let total = 0;
      const count = data.length / 4;
      for (let index = 0; index < data.length; index += 4) {
        total += data[index] * 0.3 + data[index + 1] * 0.59 + data[index + 2] * 0.11;
      }
      const dark = count > 0 && total / count < 120;
      for (let index = 0; index < data.length; index += 4) {
        const red = data[index];
        const green = data[index + 1];
        const blue = data[index + 2];
        const max = Math.max(red, green, blue);
        const min = Math.min(red, green, blue);
        const sat = max === 0 ? 0 : (max - min) / max;
        const colored = sat > 0.25 && ((green > red + 28 && green > blue + 8 && green > 70) || (red > green + 28 && red > blue + 8 && red > 70));
        let gray = red * 0.3 + green * 0.59 + blue * 0.11;
        if (dark) gray = 255 - gray;
        if (colored) gray = 16;
        const contrast = Math.min(255, Math.max(0, (gray - 128) * 1.35 + 128));
        data[index] = contrast;
        data[index + 1] = contrast;
        data[index + 2] = contrast;
      }
      pen.putImageData(frame, 0, 0);
      resolve({ image: canvas.toDataURL('image/png'), pixels });
    };
    image.onerror = () => resolve({ image: dataUrl, pixels: null });
    image.src = dataUrl;
  });
}

function wordInk(pixels: ImageData, box: OcrWord['bbox']): 'green' | 'red' | 'plain' {
  let green = 0;
  let red = 0;
  let ink = 0;
  const x0 = Math.max(0, Math.floor(box.x0));
  const y0 = Math.max(0, Math.floor(box.y0));
  const x1 = Math.min(pixels.width, Math.ceil(box.x1));
  const y1 = Math.min(pixels.height, Math.ceil(box.y1));
  const data = pixels.data;
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      const index = (y * pixels.width + x) * 4;
      const r = data[index];
      const g = data[index + 1];
      const b = data[index + 2];
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      if (max > 242 && min > 220) continue;
      const sat = max === 0 ? 0 : (max - min) / max;
      if (sat < 0.22 || max < 48) continue;
      ink += 1;
      if (g > r + 22 && g >= b) green += 1;
      else if (r > g + 22 && r >= b) red += 1;
    }
  }
  if (green > red && green >= 6 && green > ink * 0.18) return 'green';
  if (red > green && red >= 6 && red > ink * 0.18) return 'red';
  return 'plain';
}

function wordsIn(blocks: { paragraphs?: { lines?: { words?: OcrWord[] }[] }[] }[] | null | undefined): OcrWord[] {
  const words: OcrWord[] = [];
  (blocks || []).forEach((block) => {
    (block.paragraphs || []).forEach((paragraph) => {
      (paragraph.lines || []).forEach((line) => {
        (line.words || []).forEach((word) => {
          if (word?.text && word.bbox) words.push(word);
        });
      });
    });
  });
  return words;
}

function textFromWords(words: OcrWord[], pixels: ImageData | null): { text: string; tones: { value: number; ink: 'up' | 'down' }[] } {
  const sorted = words.filter((word) => word.text.trim()).sort((a, b) => a.bbox.y0 - b.bbox.y0 || a.bbox.x0 - b.bbox.x0);
  const rows: OcrWord[][] = [];
  sorted.forEach((word) => {
    const row = rows[rows.length - 1];
    const prev = row?.[row.length - 1];
    const height = Math.max(8, (word.bbox.y1 - word.bbox.y0 + (prev ? prev.bbox.y1 - prev.bbox.y0 : 0)) / (prev ? 2 : 1));
    if (!row || !prev || word.bbox.y0 > prev.bbox.y0 + height * 0.65) rows.push([word]);
    else row.push(word);
  });
  const tones: { value: number; ink: 'up' | 'down' }[] = [];
  const text = rows.map((row) => {
    const painted = paintLine(row.map((word) => ({ text: word.text, ink: pixels ? wordInk(pixels, word.bbox) : 'plain' })));
    if (painted.tone) tones.push(painted.tone);
    return painted.text;
  }).join('\n');
  return { text, tones };
}

export function TicketCam({
  userId,
  onClose,
  onSaved,
}: {
  userId: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const lineKey = useRef(1);
  const walletKey = useRef(1);
  const accountsRef = useRef<Bank[]>(cachedWallets());
  const ocrRef = useRef('');
  const touched = useRef(false);
  const ocrWorker = useRef<Promise<{ recognize: (image: string, opts?: object, output?: { text?: boolean; blocks?: boolean }) => Promise<{ data: { text: string; blocks?: { paragraphs?: { lines?: { words?: OcrWord[] }[] }[] }[] | null } }>; terminate: () => Promise<unknown> }> | null>(null);
  const [photo, setPhoto] = useState('');
  // 3.F: el tique entero va en una petición con clave; repetirlo tras perder la respuesta no resta dos veces.
  const [receiptIntent] = useState(() => createIntent('receipt'));
  const [walletIntent] = useState(() => createIntent('wallet-import'));
  const pendingImport = useRef<{ reviewed: string; body: ImportBody } | null>(null);
  const [shot, setShot] = useState<'tique' | 'cartera' | null>(null);
  const [cameraError, setCameraError] = useState('');
  const [cameraTry, setCameraTry] = useState(0);
  const [lines, setLines] = useState<TicketLine[]>([{ key: '1', name: '', amount: '' }]);
  // 5.E (B.2): lo que el OCR leyó del tique, para proponer líneas y enseñar si cuadran con el total.
  const [ticketRead, setTicketRead] = useState<TicketRead | null>(null);
  const [walletLines, setWalletLines] = useState<WalletLine[]>([]);
  const [editKey, setEditKey] = useState<string | null>(null);
  const draftNew = useRef(false);
  const [walletId, setWalletId] = useState('');
  const [fresh, setFresh] = useState<PlatformPreset | null>(null);
  const [catalog, setCatalog] = useState(false);
  const [query, setQuery] = useState('');
  const [reading, setReading] = useState(false);
  const [plans, setPlans] = useState<PlanRow[]>([]);
  const [accounts, setAccounts] = useState<Bank[]>(() => cachedWallets());
  const [walletWait, setWalletWait] = useState(() => cachedWallets().length === 0);
  const [where, setWhere] = useState('personal');
  const [outside, setOutside] = useState(false);
  const [payer, setPayer] = useState(userId);
  const [accountId, setAccountId] = useState('');
  const [error, setError] = useState('');
  const [mark, setMark] = useState<'idle' | 'spin' | 'ok' | 'bad'>('idle');
  const [origin, setOrigin] = useState<'move' | 'new' | null>(null);
  const [originAsk, setOriginAsk] = useState('');
  const [counterFor, setCounterFor] = useState<Record<string, string>>({});
  const [sidePick, setSidePick] = useState<{ key: string; side: 'out' | 'in' } | null>(null);
  const [cameFrom, setCameFrom] = useState('');
  const [fundPick, setFundPick] = useState(false);
  const [giftKeys, setGiftKeys] = useState<Record<string, boolean>>({});
  const [book, setBook] = useState<BookHolding[]>([]);
  const [gainBeat, setGainBeat] = useState(0);
  // Bloque D: apertura desde el dock, vuelo de la foto, fases reales del lector y salida sin perder cambios.
  const layerRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLImageElement>(null);
  const flown = useRef('');
  const leaving = useRef(false);
  const baseline = useRef('');
  const engineReady = useRef(false);
  const stepSink = useRef<((message: OcrNote) => void) | null>(null);
  const [askLeave, setAskLeave] = useState(false);
  const [readStep, setReadStep] = useState<{ phase: 'engine' | 'photo' | 'text'; progress: number | null }>({ phase: 'photo', progress: null });

  useLayoutEffect(() => {
    revealCamera(layerRef.current);
  }, []);

  useEffect(() => {
    if (shot !== 'cartera') return undefined;
    let cancel = false;
    api<{ holdings: BookHolding[] }>('/api/holdings')
      .then((data) => {
        if (!cancel) setBook(data.holdings || []);
      })
      .catch(() => undefined);
    return () => {
      cancel = true;
    };
  }, [shot, walletId]);

  useEffect(() => {
    if (shot !== 'cartera') return undefined;
    const saved = Number(localStorage.getItem('pat_hero_ms'));
    const ms = Number.isFinite(saved) && saved >= 1000 ? saved : 3200;
    const timer = window.setInterval(() => setGainBeat((value) => value + 1), ms);
    return () => window.clearInterval(timer);
  }, [shot]);

  useEffect(() => {
    let cancel = false;
    api<{ plans: { plan: PlanRow }[] }>('/api/plans')
      .then((data) => {
        if (!cancel) setPlans(data.plans.map((item) => item.plan));
      })
      .catch(() => undefined);
    loadWallets()
      .then((euros) => {
        if (cancel) return;
        setAccounts(euros);
        accountsRef.current = euros;
        setAccountId((current) => current || euros[0]?.id || '');
        setWalletWait(false);
      })
      .catch(() => {
        if (!cancel) setWalletWait(false);
      });
    return () => {
      cancel = true;
    };
  }, []);

  useEffect(() => {
    if (photo) return undefined;
    let stop = false;
    const boot = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError('Este navegador no abre la cámara.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
        if (stop) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
      } catch (err) {
        if (stop) return;
        const name = err instanceof DOMException ? err.name : '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setCameraError('La cámara está bloqueada.');
          return;
        }
        setCameraError('No he podido abrir la cámara.');
      }
    };
    void boot();
    return () => {
      stop = true;
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    };
  }, [photo, cameraTry]);

  const showRead = (read: PhotoRead, tones: { value: number; ink: 'up' | 'down' }[] = []) => {
    walletKey.current = read.lines.length;
    if (!touched.current) {
      if (read.accountId) {
        setFresh(null);
        setWalletId(read.accountId);
      } else if (read.preset) {
        setWalletId('');
        setFresh(read.preset);
      } else {
        setWalletId('');
        setFresh(null);
      }
    }
    setCounterFor({});
    setSidePick(null);
    setCameFrom('');
    setFundPick(false);
    setGiftKeys({});
    setWalletLines(read.lines.map((line, index) => {
      const tone = line.gain == null ? tones.find((item) => Math.abs(item.value - Math.abs(line.amount)) < 0.02)?.ink || '' : '';
      return {
        key: String(index + 1),
        name: line.name,
        amount: showAmount(line.amount),
        gain: line.gain == null ? '' : (line.gain > 0 ? `+${showAmount(line.gain)}` : showAmount(line.gain)),
        tone: line.cash ? '' : tone,
        cash: line.cash,
        assetClass: line.assetClass,
      };
    }));
    if (!read.lines.length) setError('No he reconocido importes. Puedes escribirlos.');
  };

  const readWorker = () => {
    if (!ocrWorker.current) {
      const pending = import('tesseract.js').then(async (loaded) => {
        const bag = loaded as unknown as OcrApi & { default?: OcrApi };
        const api = typeof bag.createWorker === 'function' ? bag : bag.default;
        if (!api) throw new Error('lector');
        // El motor y los idiomas van en /tesseract. La web no deja bajarlos de otro sitio.
        const worker = await api.createWorker('spa+eng', 1, {
          workerPath: tesseractWorkerUrl,
          corePath: '/tesseract/tesseract-core-lstm.wasm.js',
          langPath: '/tesseract',
          gzip: true,
          workerBlobURL: false,
          // Progreso real del motor: solo se enseña mientras lee una foto.
          logger: (message: OcrNote) => stepSink.current?.(message),
        });
        await worker.setParameters({ tessedit_pageseg_mode: api.PSM.SINGLE_BLOCK, user_defined_dpi: '300' });
        engineReady.current = true;
        return worker;
      });
      pending.catch(() => {
        if (ocrWorker.current === pending) ocrWorker.current = null;
      });
      ocrWorker.current = pending;
    }
    return ocrWorker.current;
  };

  useEffect(() => {
    void readWorker();
    return () => {
      const pending = ocrWorker.current;
      ocrWorker.current = null;
      pending?.then((worker) => worker.terminate()).catch(() => undefined);
    };
  }, []);

  useEffect(() => {
    if (!photo) return undefined;
    let cancel = false;
    let frame = 0;
    let last = -1;
    setReading(true);
    setShot(null);
    setTicketRead(null);
    setError('');
    setReadStep({ phase: engineReady.current ? 'photo' : 'engine', progress: null });
    stepSink.current = (message) => {
      if (cancel || message.status !== 'recognizing text' || typeof message.progress !== 'number') return;
      const progress = Math.round(Math.min(1, Math.max(0, message.progress)) * 50) / 50;
      if (progress === last) return;
      last = progress;
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => setReadStep({ phase: 'text', progress }));
    };
    const run = async () => {
      try {
        const worker = await readWorker();
        if (!cancel) setReadStep((step) => (step.phase === 'engine' ? { phase: 'photo', progress: null } : step));
        const prepared = await preparePhoto(photo);
        if (!cancel) setReadStep({ phase: 'text', progress: null });
        const result = await worker.recognize(prepared.image, {}, { text: true, blocks: true });
        if (cancel) return;
        const plain = result.data.text || '';
        const fromPlain = readWalletText(plain, accountsRef.current);
        let colored = { text: plain, tones: [] as { value: number; ink: 'up' | 'down' }[] };
        try {
          colored = textFromWords(wordsIn(result.data.blocks), prepared.pixels);
        } catch {
          colored = { text: plain, tones: [] };
        }
        const fromColor = readWalletText(colored.text, accountsRef.current);
        const plainGains = fromPlain.lines.filter((line) => line.gain != null || line.amount < 0).length;
        const colorGains = fromColor.lines.filter((line) => line.gain != null || line.amount < 0).length;
        const useColor = fromColor.lines.length > 0 && (colorGains > plainGains || (colorGains === plainGains && fromColor.lines.length >= fromPlain.lines.length));
        const read = useColor ? fromColor : fromPlain;
        const text = useColor ? colored.text : plain;
        ocrRef.current = text;
        if (looksLikeWallet(read, text)) {
          setShot('cartera');
          showRead(read, useColor ? colored.tones : []);
        } else {
          setShot('tique');
          const ticket = readTicketText(text);
          setTicketRead(ticket);
          const draft = ticketDraft(ticket);
          // Solo propone si el usuario aún no ha escrito nada: nunca pisa lo escrito.
          if (draft.lines.length) {
            setLines((rows) => (rows.some((row) => row.name.trim() || row.amount.trim()) ? rows : draft.lines.map((line, index) => ({ key: `ocr-${index}`, name: line.name, amount: line.amount.toFixed(2).replace('.', ',') }))));
          }
        }
      } catch {
        if (!cancel) {
          setShot('tique');
          setError('No he podido leer la foto. Escribe los importes.');
        }
      } finally {
        if (!cancel) setReading(false);
      }
    };
    void run();
    return () => {
      cancel = true;
      window.cancelAnimationFrame(frame);
      stepSink.current = null;
    };
  }, [photo]);

  useLayoutEffect(() => {
    if (!photo || shot || flown.current === photo) return;
    flown.current = photo;
    flyPhoto(photo, thumbRef.current);
  }, [photo, shot]);

  useEffect(() => {
    if (shot !== 'cartera' || !ocrRef.current || touched.current || !accounts.length) return;
    const read = readWalletText(ocrRef.current, accounts);
    if (read.accountId) {
      const account = accounts.find((item) => item.id === read.accountId);
      if (!account || walletId === read.accountId) return;
      setFresh(null);
      setWalletId(read.accountId);
      const group = groupForKind(account.kind, account.name);
      setWalletLines((rows) => rows.map((line) => ({ ...line, assetClass: classifyLine(line.name, group) })));
      return;
    }
    if (walletId || fresh || !read.preset) return;
    setFresh(read.preset);
    setWalletLines((rows) => rows.map((line) => ({ ...line, assetClass: classifyLine(line.name, read.preset?.group || null) })));
  }, [accounts, walletId, shot, fresh]);

  const catalogMatches = useMemo(() => {
    const key = fold(query);
    return PLATFORMS
      .filter((item) => !key || fold(item.name).includes(key) || item.id.includes(key))
      .sort((a, b) => {
        const rank = (item: PlatformPreset) => {
          if (!key) return 1;
          const name = fold(item.name);
          if (name === key || item.id === key) return 0;
          if (name.startsWith(key)) return 1;
          return 2;
        };
        return rank(a) - rank(b);
      });
  }, [query]);

  const close = () => {
    if (leaving.current) return;
    leaving.current = true;
    // La cámara se apaga antes de la animación de salida: nunca queda encendida tras cerrar.
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    concealCamera(layerRef.current, onClose);
  };

  // Lo que el usuario puede cambiar tras leer la foto; si difiere de lo leído, se pregunta antes de salir.
  const snapshot = () => JSON.stringify([lines, walletLines, walletId, fresh?.id || '', where, outside, payer, accountId, origin, counterFor, cameFrom, giftKeys]);
  useEffect(() => {
    baseline.current = !reading && shot ? snapshot() : '';
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reading, shot]);

  const requestClose = () => {
    if (mark === 'spin') return;
    if (photo && shot && mark !== 'ok' && baseline.current && snapshot() !== baseline.current) {
      setAskLeave(true);
      return;
    }
    close();
  };
  const requestCloseRef = useRef(requestClose);
  requestCloseRef.current = requestClose;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (askLeave) {
        setAskLeave(false);
        return;
      }
      if (editKey !== null) return;
      event.preventDefault();
      requestCloseRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [askLeave, editKey]);

  const take = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const url = shrinkPhoto(video, video.videoWidth, video.videoHeight, true);
    if (!url) {
      setCameraError('La foto pesa demasiado. Acércala un poco menos.');
      return;
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    ocrRef.current = '';
    touched.current = false;
    setShot(null);
    setReading(true);
    setWalletId('');
    setFresh(null);
    setCatalog(false);
    setQuery('');
    setWalletLines([]);
    setError('');
    setPhoto(url);
  };

  const fromFile = async (file: File) => {
    const bitmap = await createImageBitmap(file);
    const url = shrinkPhoto(bitmap, bitmap.width, bitmap.height, true);
    bitmap.close();
    if (!url) {
      setCameraError('La foto pesa demasiado.');
      return;
    }
    setCameraError('');
    ocrRef.current = '';
    touched.current = false;
    setShot(null);
    setReading(true);
    setWalletId('');
    setFresh(null);
    setCatalog(false);
    setQuery('');
    setWalletLines([]);
    setError('');
    setPhoto(url);
  };

  const pickFile = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) void fromFile(file);
  };

  const shares = plans.filter((plan) => plan.kind === 'gastos' && (plan.tripStatus || 'active') === 'active');
  const chosen = shares.find((plan) => plan._id === where);
  const members: Member[] = (chosen?.members || []).map((member) => ({
    userId: String(member.userId),
    name: member.name,
    color: member.color,
  }));
  const linked = plans.filter((plan) => plan.kind !== 'gastos' && (plan.linkedAccountIds || []).map(String).includes(accountId));
  const followed = plans.filter((plan) => plan.kind !== 'gastos' && walletId && (plan.linkedAccountIds || []).map(String).includes(walletId));
  const movesBetween = walletLines.flatMap((line) => {
    const amountValue = readAmount(line.amount);
    if (!line.name.trim() || !Number.isFinite(amountValue) || amountValue === 0) return [];
    const picked = accounts.find((account) => account.id === counterFor[line.key]);
    const other = picked && picked.id !== walletId ? picked : otherAccount(line.name, accounts, walletId);
    if (!other || other.id === walletId) return [];
    return [{ line, amountValue, other }];
  });
  const freshLines = walletLines.flatMap((line) => {
    const amountValue = readAmount(line.amount);
    if (!walletId || !(amountValue > 0) || isCashName(line.name) || line.cash) return [];
    if (movesBetween.some((item) => item.line.key === line.key)) return [];
    const mine = book.filter((item) => String(item.accountId) === walletId);
    const arrival = arrivalOf(line, mine, book, walletId);
    if (arrival?.kind !== 'buy') return [];
    return [{ line, spent: arrival.spent }];
  });
  const pickingSource = freshLines.length > 0 && !catalog && !sidePick && (fundPick || !cameFrom);
  const sourceAccount = accounts.find((account) => account.id === cameFrom) || null;
  const touchedIds = [...new Set([walletId, ...movesBetween.map((item) => item.other.id), ...(cameFrom && cameFrom !== 'new' ? [cameFrom] : [])].filter(Boolean))];
  const followedTouch = plans.filter((plan) => plan.kind !== 'gastos' && touchedIds.some((id) => (plan.linkedAccountIds || []).map(String).includes(id)));
  const bankName = accounts.find((account) => account.id === accountId)?.name || 'ese banco';
  const other = members.find((member) => member.userId === payer);

  const addLine = () => {
    lineKey.current += 1;
    setLines((rows) => [...rows, { key: String(lineKey.current), name: '', amount: '' }]);
    setError('');
  };

  const save = async () => {
    const filled = lines.filter((line) => line.name.trim() || line.amount.trim());
    if (!filled.length) {
      setError('Escribe qué hay en el tique.');
      return;
    }
    if (filled.some((line) => !line.name.trim() || !Number.isFinite(readAmount(line.amount)) || readAmount(line.amount) <= 0)) {
      setError('Completa cada cosa de la lista.');
      return;
    }
    const value = filled.reduce((sum, line) => sum + readAmount(line.amount), 0);
    const name = ticketTitle(filled);
    if (!photo) {
      setError('Falta la foto.');
      return;
    }
    const mine = where === 'personal' || payer === userId;
    if (mine && !accountId) {
      setError('Elige el banco del que sale.');
      return;
    }
    setMark('spin');
    setError('');
    try {
      const receipt = await fitReceipt(photo);
      if (!receipt || receipt.length > 500_000) {
        setError('La foto pesa demasiado.');
        setMark('bad');
        window.setTimeout(() => setMark('idle'), 1100);
        return;
      }
      if (where === 'personal') {
        const lines = filled.map((line) => ({ name: line.name.trim(), amount: readAmount(line.amount) }));
        await api('/api/plans/tique', {
          method: 'POST',
          body: JSON.stringify({ lines, accountId, receipt }),
          idempotencyKey: receiptIntent.keyFor({ lines, accountId, receipt }),
        });
        receiptIntent.settle();
      } else {
        await api(`/api/plans/${where}/gasto`, {
          method: 'POST',
          body: JSON.stringify({
            name: name.trim(),
            amount: value,
            paidBy: payer,
            splitAmong: [],
            category: '',
            counts: !outside,
            receipt,
            accountId: payer === userId ? accountId : undefined,
          }),
        });
      }
      setMark('ok');
      window.setTimeout(onSaved, 720);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se ha podido guardar.');
      setMark('bad');
      window.setTimeout(() => setMark('idle'), 1100);
    }
  };

  const retitle = (id: string) => {
    const account = accounts.find((item) => item.id === id);
    if (!account) return;
    const group = groupForKind(account.kind, account.name);
    touched.current = true;
    setWalletId(id);
    setFresh(null);
    setCatalog(false);
    setQuery('');
    setWalletLines((rows) => rows.map((line) => ({ ...line, assetClass: classifyLine(line.name, group) })));
    setOrigin(null);
    setOriginAsk('');
    setSidePick(null);
    setFundPick(false);
    setCameFrom((current) => (current === id ? '' : current));
    setError('');
  };

  const assignSide = (id: string) => {
    if (!sidePick) {
      retitle(id);
      return;
    }
    const line = walletLines.find((item) => item.key === sidePick.key);
    const amountValue = line ? readAmount(line.amount) : 0;
    const picksPhoto = (sidePick.side === 'out') === amountValue < 0;
    const otherId = counterFor[sidePick.key] || otherAccount(line?.name || '', accounts, walletId)?.id || '';
    if (picksPhoto) {
      if (otherId && id === otherId) return;
      retitle(id);
      return;
    }
    if (id === walletId) return;
    setCounterFor((current) => ({ ...current, [sidePick.key]: id }));
    setSidePick(null);
    setCatalog(false);
    setQuery('');
  };

  const applyPlatform = (preset: PlatformPreset) => {
    const key = fold(preset.name);
    const existing = accounts.find((item) => fold(item.name) === key || fold(item.platform) === key);
    if (existing) {
      assignSide(existing.id);
      return;
    }
    touched.current = true;
    setWalletId('');
    setFresh(preset);
    setCatalog(false);
    setQuery('');
    setWalletLines((rows) => rows.map((line) => ({ ...line, assetClass: classifyLine(line.name, preset.group) })));
    setOrigin(null);
    setOriginAsk('');
    setError('');
  };

  const editing = walletLines.find((line) => line.key === editKey) || null;
  const walletGroup = () => {
    const account = accounts.find((item) => item.id === walletId);
    return account ? groupForKind(account.kind, account.name) : (fresh?.group || null);
  };
  const closeEdit = () => {
    if (draftNew.current) {
      setWalletLines((rows) => rows.filter((line) => line.key !== editKey || line.name.trim() || line.amount.trim() || line.gain.trim()));
    }
    draftNew.current = false;
    setEditKey(null);
  };
  const applyEdit = (next: Pick<WalletLine, 'name' | 'amount' | 'gain' | 'tone'>) => {
    const group = walletGroup();
    draftNew.current = false;
    setWalletLines((rows) => rows.map((line) => (line.key === editKey ? { ...line, ...next, assetClass: classifyLine(next.name, group) } : line)));
    setOrigin(null);
    setOriginAsk('');
    setEditKey(null);
    setError('');
  };
  const removeEdit = () => {
    draftNew.current = false;
    setWalletLines((rows) => rows.filter((line) => line.key !== editKey));
    setEditKey(null);
  };
  const addWalletLine = () => {
    walletKey.current += 1;
    const key = `w${walletKey.current}`;
    draftNew.current = true;
    setWalletLines((rows) => [...rows, { key, name: '', amount: '', gain: '', tone: '', assetClass: 'other' }]);
    setEditKey(key);
    setError('');
  };

  /**
   * RF2 (3.E): la captura revisada se guarda en UNA operación (`POST /api/wallets/import`, transacción en el servidor).
   * Lo que se ve y se elige en pantalla no cambia; antes eran hasta ~20 peticiones sueltas y un fallo a medias dejaba
   * la cartera a medio apuntar. No hay vuelta al flujo anterior: si algo no se puede apuntar, no se apunta nada.
   * La clave es de la captura revisada (sobrevive a una recarga); el cuerpo se repite tal cual en el reintento.
   */
  const saveWallet = async () => {
    const filled = walletLines.filter((line) => line.name.trim() || line.amount.trim());
    const broken = filled.some((line) => {
      const amount = readAmount(line.amount);
      if (!line.name.trim() || !Number.isFinite(amount)) return true;
      if (amount === 0 && !isCashName(line.name)) return true;
      if (line.gain.trim() && !Number.isFinite(readAmount(line.gain))) return true;
      return false;
    });
    if (broken) {
      setError('Completa cada cosa de la lista.');
      return;
    }
    const chosen = accounts.find((account) => account.id === walletId);
    if ((!chosen && !fresh) || !filled.length) return;
    setMark('spin');
    setError('');
    const reviewed = JSON.stringify([filled, walletId, fresh?.id || '', origin, counterFor, cameFrom, giftKeys]);
    const key = walletIntent.keyFor(['wallet-import', reviewed]);
    try {
      let body = pendingImport.current?.reviewed === reviewed ? pendingImport.current.body : null;
      if (!body) {
        const { positions, flows } = sortCapture(filled);
        const day = madridDay();
        const activity = flows.length > 0 && positions.length === 0 && Boolean(chosen);
        const [book, listed] = await Promise.all([
          api<{ holdings: BookHolding[] }>('/api/holdings'),
          activity
            ? api<{ movements: RecentMove[] }>(`/api/movements?accountId=${encodeURIComponent(walletId)}&from=${madridDay(31)}&to=${day}`)
            : Promise.resolve({ movements: [] as RecentMove[] }),
        ]);
        const plan = buildCapturePlan({
          lines: filled,
          chosen: chosen || null,
          fresh: fresh ? { name: fresh.name, kind: fresh.kind, tracking: fresh.tracking } : null,
          accounts,
          book: book.holdings || [],
          recent: listed.movements || [],
          today: day,
          origin,
          counterFor,
          cameFrom,
          giftKeys,
        });
        if (plan.kind === 'invalid') {
          setMark('idle');
          return;
        }
        if (plan.kind === 'ask-origin') {
          const names = [...new Set(plan.homes.map((item) => accounts.find((account) => account.id === String(item.accountId))?.name || 'otra cartera'))];
          setOriginAsk(names.length === 1 ? `La otra cartera es ${names[0]}.` : `Puede ser ${names.join(' o ')}.`);
          setMark('idle');
          return;
        }
        body = plan.body;
        // Solo en memoria (no en el almacenamiento local): si se pierde la respuesta, el reintento manda lo mismo.
        pendingImport.current = { reviewed, body };
      }
      await api('/api/wallets/import', { method: 'POST', body: JSON.stringify(body), idempotencyKey: key });
      walletIntent.settle();
      pendingImport.current = null;
      setMark('ok');
      window.setTimeout(onSaved, 720);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'idempotency_mismatch') {
        // Esta captura ya se envió antes (p. ej. antes de recargar) y no se sabe si se aplicó con estos datos:
        // no se repite a ciegas.
        walletIntent.settle();
        pendingImport.current = null;
        setError('Esta captura ya se había enviado. Revisa la cartera antes de guardarla otra vez.');
      } else {
        if (err instanceof ApiError && err.code === 'stale_capture') pendingImport.current = null;
        setError(err instanceof Error ? err.message : 'No se ha podido guardar.');
      }
      setMark('bad');
      window.setTimeout(() => setMark('idle'), 1100);
    }
  };

  return createPortal(
    <div ref={layerRef} className={cn('fixed inset-0 z-[80]', photo ? 'bg-[#e8edf3]' : 'bg-slate-950/80 text-white')}>
      {!photo ? (
        <div className={cn('relative h-full bg-black', cameraError && 'bg-slate-950')}>
          <video ref={videoRef} playsInline muted autoPlay className={cn('h-full w-full object-cover', cameraError && 'hidden')} />
          {!cameraError && (
            <>
              <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/45 to-transparent" />
              <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-black/50 to-transparent" />
              <div
                aria-hidden
                className="pointer-events-none absolute left-7 right-7 sm:left-16 sm:right-16"
                style={{ top: 'calc(max(0.75rem, env(safe-area-inset-top)) + 4.25rem)', bottom: 'calc(max(1rem, env(safe-area-inset-bottom)) + 8.5rem)' }}
              >
                <span className="absolute left-0 top-0 h-7 w-7 border-l-2 border-t-2 border-white" />
                <span className="absolute right-0 top-0 h-7 w-7 border-r-2 border-t-2 border-white" />
                <span className="absolute bottom-0 left-0 h-7 w-7 border-b-2 border-l-2 border-white" />
                <span className="absolute bottom-0 right-0 h-7 w-7 border-b-2 border-r-2 border-white" />
              </div>
            </>
          )}
          <div className="absolute inset-x-0 top-0 flex items-center px-4 pt-[max(0.75rem,env(safe-area-inset-top))]">
            <button type="button" onClick={requestClose} className="grid h-10 w-10 place-items-center rounded-full bg-black/45 text-white" aria-label="Cerrar">
              <X size={18} />
            </button>
            {!cameraError && (
              <p className="pointer-events-none absolute left-1/2 top-[max(0.75rem,env(safe-area-inset-top))] flex h-10 -translate-x-1/2 items-center text-[15px] font-semibold text-white">
                Tique o cartera
              </p>
            )}
          </div>
          {cameraError ? (
            <div className="flex h-full flex-col items-center justify-center px-8 text-center">
              <p className="text-[20px] font-semibold tracking-tight">Elige la foto</p>
              <p className="mt-2 max-w-xs text-sm font-medium text-white/70">{cameraError} La leo y veo si es un tique o una cartera.</p>
              <label className="mt-6 flex cursor-pointer items-center justify-center rounded-full bg-white px-6 py-3.5 text-[15px] font-semibold text-slate-950">
                Elegir foto
                <input type="file" accept="image/*" className="sr-only" onChange={pickFile} />
              </label>
              <button type="button" onClick={() => { setCameraError(''); setCameraTry((value) => value + 1); }} className="mt-4 text-sm font-semibold text-white/70">
                Reintentar la cámara
              </button>
            </div>
          ) : (
            <div className="absolute inset-x-0 bottom-0 px-6 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
              <p className="mb-4 text-center text-[13px] font-medium text-white/85">Encaja el papel o la pantalla</p>
              <div className="mx-auto grid w-full max-w-xs grid-cols-3 items-center">
                <span />
                <button type="button" onClick={take} className="mx-auto grid h-[76px] w-[76px] place-items-center rounded-full border-[3px] border-white active:scale-95" aria-label="Hacer la foto">
                  <span className="h-[60px] w-[60px] rounded-full bg-white" />
                </button>
                <label className="ml-auto grid h-12 w-12 cursor-pointer place-items-center rounded-full bg-black/45 text-white" aria-label="Elegir foto">
                  <ImagePlus size={20} />
                  <input type="file" accept="image/*" className="sr-only" onChange={pickFile} />
                </label>
              </div>
            </div>
          )}
        </div>
      ) : !shot ? (
        <div className="relative h-full overflow-hidden">
          <PhotoWash src={photo} />
          <button type="button" onClick={requestClose} className="absolute left-4 top-4 grid h-10 w-10 place-items-center rounded-full bg-white/90 text-slate-800" aria-label="Cerrar">
            <X size={18} />
          </button>
          <div className="absolute inset-0 flex items-end justify-center p-3 sm:items-center">
            <motion.div role="status" aria-live="polite" className={cn(modalPanelClass, 'flex max-w-md flex-col items-center px-8 py-8 text-center')} initial={prefersStill() ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.22 }}>
              <div className="relative">
                <img ref={thumbRef} src={photo} alt="Foto hecha" className="h-24 w-[72px] rounded-[14px] object-cover shadow-[0_10px_28px_rgba(15,23,42,0.18)]" />
                <span className="absolute -bottom-3 -right-3 grid h-10 w-10 place-items-center rounded-full bg-white shadow-sm ring-1 ring-slate-200/70">
                  <ReadMark className="h-8 w-8" />
                </span>
              </div>
              <p className="mt-6 text-[13px] font-medium text-slate-500">De la foto</p>
              <h2 className="mt-1 text-[22px] font-semibold tracking-tight">{readStep.phase === 'engine' ? 'Preparando el lector' : readStep.phase === 'photo' ? 'Preparando la foto' : 'Leyendo la foto'}</h2>
              {readStep.phase === 'text' && readStep.progress !== null ? (
                <div className="mt-5 h-1 w-40 overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-label="Leyendo la foto" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(readStep.progress * 100)}>
                  <div className="h-full origin-left rounded-full bg-slate-900 transition-transform duration-150 ease-linear" style={{ transform: `scaleX(${readStep.progress})` }} />
                </div>
              ) : (
              <div className="mt-4 flex items-center gap-1.5">
                {[0, 1, 2].map((dot) => (
                  <motion.span
                    key={dot}
                    className="h-1.5 w-1.5 rounded-full bg-slate-900"
                    animate={prefersStill() ? undefined : { y: [0, -4, 0], opacity: [0.3, 1, 0.3] }}
                    transition={prefersStill() ? undefined : { duration: 0.85, repeat: Infinity, delay: dot * 0.12, ease: [0.34, 1.15, 0.64, 1] }}
                  />
                ))}
              </div>
              )}
            </motion.div>
          </div>
        </div>
      ) : (
        <div className="relative h-full overflow-hidden">
          <PhotoWash src={photo} />
          <div className="absolute inset-0 flex items-end justify-center p-3 sm:items-center" onClick={requestClose}>
            {shot === 'cartera' ? (
            <motion.div role="dialog" aria-labelledby="wallet-read" className={cn(modalPanelClass, 'flex max-h-[85dvh] max-w-md flex-col overflow-hidden border-0 bg-white/70 p-0 shadow-none ring-0 backdrop-blur-xl dark:bg-white/10')} onClick={(event) => event.stopPropagation()} initial={prefersStill() ? false : sheetIn} animate={sheetOn} transition={sheetSpring}>
              <div className="mb-4 flex shrink-0 items-start gap-1 px-2 pt-4">
                <button type="button" onClick={requestClose} className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-slate-800 dark:text-slate-100" aria-label="Cerrar">
                  <ChevronLeft size={22} />
                </button>
                {movesBetween.length > 0 ? (
                  <div className="min-w-0 flex-1 pt-1 text-left">
                    <p className="text-[13px] font-medium text-slate-500">De la foto</p>
                    <h2 id="wallet-read" className="truncate text-[22px] font-semibold tracking-tight">{(() => {
                      const move = movesBetween[0];
                      const hereName = accounts.find((account) => account.id === walletId)?.name || '';
                      const fromName = move.amountValue < 0 ? hereName : move.other.name;
                      const toName = move.amountValue < 0 ? move.other.name : hereName;
                      return fromName && toName ? `De ${fromName} a ${toName}` : 'Traspaso';
                    })()}</h2>
                  </div>
                ) : (
                <button type="button" aria-expanded={catalog} onClick={() => { setCatalog((open) => !open); setFundPick(false); setQuery(''); setError(''); }} className="min-w-0 flex-1 pt-1 text-left">
                  <p className="text-[13px] font-medium text-slate-500">De la foto</p>
                  <h2 id="wallet-read" className="flex items-center gap-1 text-[22px] font-semibold tracking-tight">
                    <span className="truncate">{accounts.find((account) => account.id === walletId)?.name || fresh?.name || 'Elige la cartera'}</span>
                    <ChevronDown size={18} className={cn('shrink-0 text-slate-400 transition-transform', catalog && 'rotate-180')} />
                  </h2>
                </button>
                )}
              </div>
              {(pickingSource || (movesBetween.length === 0 && freshLines.length === 0) || sidePick || catalog) && (
              <ChipRail>
                {fresh && !pickingSource && !accounts.some((account) => fold(account.name) === fold(fresh.name) || fold(account.platform || '') === fold(fresh.name)) && (
                  <button data-chip key={fresh.id} type="button" aria-pressed onClick={() => { setCatalog(false); setQuery(''); }} className="inline-flex shrink-0 snap-start items-center gap-2 rounded-full bg-slate-950 px-3 py-2 text-[13px] font-semibold text-white dark:bg-white dark:text-slate-950">
                    <PlatformLogo name={fresh.name} size={22} />
                    {fresh.name}
                  </button>
                )}
                {walletWait && accounts.length === 0 && !pickingSource && (
                  <span className="inline-flex shrink-0 items-center rounded-full bg-slate-100 px-3 py-2 text-[13px] font-medium text-slate-400">Buscando tus carteras…</span>
                )}
                {pickingSource && accounts.filter((account) => account.id !== walletId).map((account) => (
                  <button data-chip key={account.id} type="button" aria-pressed={cameFrom === account.id} onClick={() => { setCameFrom(account.id); setFundPick(false); }} className={cn('inline-flex shrink-0 snap-start items-center gap-2 rounded-full px-3 py-2 text-[13px] font-semibold', cameFrom === account.id ? 'bg-slate-950 text-white dark:bg-white dark:text-slate-950' : 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-200')}>
                    <PlatformLogo name={account.platform || account.name} size={22} />
                    {account.name}
                  </button>
                ))}
                {pickingSource && (
                  <button data-chip type="button" aria-pressed={cameFrom === 'new'} onClick={() => { setCameFrom('new'); setFundPick(false); }} className={cn('inline-flex shrink-0 snap-start items-center rounded-full px-3 py-2 text-[13px] font-semibold', cameFrom === 'new' ? 'bg-slate-950 text-white dark:bg-white dark:text-slate-950' : 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-200')}>
                    Es nuevo
                  </button>
                )}
                {!pickingSource && [...accounts].sort((a, b) => Number(b.id === walletId) - Number(a.id === walletId)).map((account) => {
                  const move = sidePick ? movesBetween.find((item) => item.line.key === sidePick.key) : null;
                  const outgoing = (move?.amountValue || 0) < 0;
                  const sideId = !move || !sidePick ? walletId : ((sidePick.side === 'out') === outgoing ? walletId : move.other.id);
                  const on = account.id === sideId;
                  return (
                    <button data-chip key={account.id} type="button" aria-pressed={on} onClick={() => assignSide(account.id)} className={cn('inline-flex shrink-0 snap-start items-center gap-2 rounded-full px-3 py-2 text-[13px] font-semibold', on ? 'bg-slate-950 text-white dark:bg-white dark:text-slate-950' : 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-200')}>
                      <PlatformLogo name={account.platform || account.name} size={22} />
                      {account.name}
                    </button>
                  );
                })}
              </ChipRail>
              )}
              {catalog ? (
                <input
                  value={query}
                  autoFocus
                  onChange={(event) => setQuery(event.target.value)}
                  onKeyDown={(event) => { if (event.key === 'Enter' && query.trim() && catalogMatches[0]) applyPlatform(catalogMatches[0]); }}
                  placeholder="Busca la cartera"
                  aria-label="Busca la cartera"
                  className="mx-5 mt-3 block w-[calc(100%-2.5rem)] shrink-0 rounded-2xl bg-slate-100 px-3 py-2.5 text-[15px] font-semibold outline-none placeholder:font-medium placeholder:text-slate-400 dark:bg-white/10"
                />
              ) : !walletId && !fresh && !reading ? (
                <p className="mt-3 px-5 text-sm font-medium text-slate-500">Pulsa el nombre para ver todas.</p>
              ) : null}
              {sidePick && !catalog && (
                <p className="mt-3 px-5 text-sm font-medium text-slate-500">{sidePick.side === 'out' ? 'Elige de qué cartera.' : 'Elige a qué cartera.'}</p>
              )}
              {pickingSource && (
                <p className="mt-3 px-5 text-sm font-medium text-slate-500">Elige de qué cartera, o si es nuevo.</p>
              )}
              {(walletId || fresh) && !catalog && !reading && !sidePick && !pickingSource && (
                <p className="mt-3 px-5 text-sm font-medium text-slate-500">{(movesBetween.length || (cameFrom && cameFrom !== 'new') ? followedTouch : followed).length ? `Se actualiza en ${(movesBetween.length || (cameFrom && cameFrom !== 'new') ? followedTouch : followed).map((plan) => plan.name).join(', ')}.` : 'Ningún plan sigue esta cartera.'}</p>
              )}
              <div className="sheet-scroll mt-3 min-h-0 flex-auto overflow-y-auto px-5">
              {catalog ? (
                <div>
                  {catalogMatches.map((item) => (
                    <button key={item.id} type="button" onClick={() => applyPlatform(item)} className="flex w-full items-center gap-3 rounded-2xl px-2 py-2 text-left hover:bg-slate-50 dark:hover:bg-white/5">
                      <PlatformLogo name={item.name} size={28} />
                      <span className="text-[15px] font-semibold">{item.name}</span>
                    </button>
                  ))}
                  {query.trim() && catalogMatches.length === 0 && <p className="px-2 py-3 text-sm font-medium text-slate-500">No está entre las carteras.</p>}
                </div>
              ) : reading ? (
                <p className="py-2 text-sm font-medium text-slate-500">Estoy leyendo los importes.</p>
              ) : (
                <div className="space-y-1">
                  {freshLines.length > 0 && (
                    <button type="button" onClick={() => { setCatalog(false); setSidePick(null); setFundPick((open) => (cameFrom ? !open : true)); }} className={cn('flex w-full items-center gap-3 rounded-2xl px-1 py-2 text-left', pickingSource && 'bg-black/5 dark:bg-white/10')} aria-expanded={pickingSource} aria-label="De qué cartera sale">
                      {sourceAccount ? (
                        <PlatformLogo name={sourceAccount.platform || sourceAccount.name} size={32} />
                      ) : (
                        <span className="h-8 w-8 shrink-0 rounded-full bg-slate-100 dark:bg-white/10" />
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="block text-[12px] font-medium text-slate-500">De</span>
                        <span className="block truncate text-[16px] font-semibold">{cameFrom === 'new' ? 'Nuevo' : sourceAccount?.name || 'Elige la cartera'}</span>
                      </span>
                    </button>
                  )}
                  {walletLines.length === 0 && <p className="py-2 text-sm font-medium text-slate-500">No he visto importes. Añádelos tú.</p>}
                  {movesBetween.map(({ line, amountValue, other }) => {
                    const here = accounts.find((account) => account.id === walletId) || null;
                    const outgoing = amountValue < 0;
                    const from = outgoing ? here : other;
                    const to = outgoing ? other : here;
                    const abs = showAmount(Math.abs(amountValue));
                    const picked = sidePick?.key === line.key ? sidePick.side : null;
                    return (
                      <div key={line.key} className="py-1">
                        <button type="button" onClick={() => setSidePick(picked === 'out' ? null : { key: line.key, side: 'out' })} className={cn('flex w-full items-center gap-3 rounded-2xl px-1 py-2 text-left', picked === 'out' && 'bg-black/5 dark:bg-white/10')} aria-label="Cambiar la cartera de origen">
                          <PlatformLogo name={from?.platform || from?.name || ''} size={36} />
                          <span className="min-w-0 flex-1">
                            <span className="block text-[12px] font-medium text-slate-500">De</span>
                            <span className="block truncate text-[16px] font-semibold">{from?.name || 'Elige la cartera'}</span>
                          </span>
                          <span className={cn('shrink-0 text-[16px] font-semibold tabular-nums', flowOut)}>−{abs} €</span>
                        </button>
                        <button type="button" onClick={() => setSidePick(picked === 'in' ? null : { key: line.key, side: 'in' })} className={cn('flex w-full items-center gap-3 rounded-2xl px-1 py-2 text-left', picked === 'in' && 'bg-black/5 dark:bg-white/10')} aria-label="Cambiar la cartera de destino">
                          <PlatformLogo name={to?.platform || to?.name || ''} size={36} />
                          <span className="min-w-0 flex-1">
                            <span className="block text-[12px] font-medium text-slate-500">A</span>
                            <span className="block truncate text-[16px] font-semibold">{to?.name || 'Elige la cartera'}</span>
                          </span>
                          <span className={cn('shrink-0 text-[16px] font-semibold tabular-nums', flowIn)}>+{abs} €</span>
                        </button>
                      </div>
                    );
                  })}
                  {walletLines.filter((line) => !movesBetween.some((item) => item.line.key === line.key)).map((line, index) => {
                    const gainValue = readAmount(line.gain);
                    const hasGain = line.gain.trim() !== '' && Number.isFinite(gainValue);
                    const amountValue = readAmount(line.amount);
                    const tintUp = !hasGain && (line.tone === 'up' || (!!line.cash && amountValue > 0));
                    const tintDown = !hasGain && (line.tone === 'down' || amountValue < 0);
                    const prefix = tintUp && !/^[+−-]/.test(line.amount.trim()) ? '+' : tintDown && line.tone === 'down' && amountValue >= 0 ? '−' : '';
                    const mine = book.filter((item) => String(item.accountId) === walletId);
                    const arrival = walletId ? arrivalOf(line, mine, book, walletId) : null;
                    const fromName = arrival?.kind === 'pass' ? accounts.find((account) => account.id === String(arrival.home.accountId))?.name || 'otra cartera' : '';
                    const other = otherAccount(line.name, accounts, walletId);
                    const pair = other ? (amountValue < 0 ? `A ${other.name}` : `De ${other.name}`) : '';
                    const bought = freshLines.find((item) => item.line.key === line.key);
                    const price = livePrice(line.name, book);
                    const qty = !line.cash && !isCashName(line.name) && amountValue > 0 && price > 0 ? coinTotal(amountValue / price) : '';
                    const leaves = pair || (arrival?.kind === 'pass' ? `De ${fromName}` : qty);
                    const leaveTone = pair ? (amountValue < 0 ? flowIn : flowOut) : arrival?.kind === 'pass' ? flowOut : 'text-slate-400';
                    const gainEuro = hasGain ? `${gainValue < 0 ? '−' : '+'}${showAmount(Math.abs(gainValue))} €` : '';
                    const gainBase = hasGain ? amountValue - gainValue : 0;
                    const gainFrames = gainEuro ? [gainEuro, ...(Math.abs(gainBase) > 0.5 ? [formatPct((gainValue / gainBase) * 100)] : [])] : [];
                    const gainText = gainFrames.length ? gainFrames[gainBeat % gainFrames.length] : '';
                    return (
                      <div key={line.key} className="flex items-start gap-1">
                      <button type="button" onClick={() => { draftNew.current = false; setEditKey(line.key); }} className="flex min-w-0 flex-1 items-start gap-3 rounded-2xl px-1 py-2 text-left active:bg-slate-50" aria-label={`Editar línea ${index + 1}`}>
                        <LineMark name={line.name} />
                        <span className="min-w-0 flex-1">
                          <span className="block break-words text-[16px] font-semibold leading-snug tracking-tight">{line.name || 'Sin nombre'}</span>
                          {leaves && <span className={cn('mt-0.5 block text-[12px] font-semibold tabular-nums', leaveTone)}>{leaves}</span>}
                        </span>
                        <span className="shrink-0 text-right">
                          <span className={cn('block text-[16px] font-semibold tabular-nums', tintUp && flowIn, tintDown && flowOut)}>
                            {prefix}{line.amount || '0,00'} €
                          </span>
                          {gainText && (
                            prefersStill() ? (
                              <span className={cn('block text-[13px] font-bold tabular-nums', gainValue < 0 ? 'text-rose-600' : 'text-emerald-600')}>{gainText}</span>
                            ) : (
                              <AnimatePresence mode="wait" initial={false}>
                                <motion.span
                                  key={gainText}
                                  initial={{ opacity: 0, y: 6 }}
                                  animate={{ opacity: 1, y: 0 }}
                                  exit={{ opacity: 0, y: -6, transition: quickOut }}
                                  transition={jelly}
                                  className={cn('block text-[13px] font-bold tabular-nums', gainValue < 0 ? 'text-rose-600' : 'text-emerald-600')}
                                >
                                  {gainText}
                                </motion.span>
                              </AnimatePresence>
                            )
                          )}
                        </span>
                      </button>
                      {bought && cameFrom && cameFrom !== 'new' && (
                        <button type="button" aria-pressed={!!giftKeys[line.key]} onClick={() => setGiftKeys((current) => ({ ...current, [line.key]: !current[line.key] }))} className={cn('mt-3 shrink-0 rounded-full px-2.5 py-1 text-[12px] font-semibold', giftKeys[line.key] ? 'bg-slate-950 text-white dark:bg-white dark:text-slate-950' : 'text-slate-400')}>
                          Nuevo
                        </button>
                      )}
                      </div>
                    );
                  })}
                  <button type="button" onClick={addWalletLine} className="mt-1 inline-flex items-center gap-1 rounded-full px-2 py-2 text-[13px] font-semibold text-slate-500">
                    <Plus size={14} />
                    Añadir
                  </button>
                </div>
              )}
              </div>
              <div className="shrink-0 px-5 pt-3 pb-5">
              {originAsk && (
                <div className="mb-3">
                  <p className="text-[13px] font-medium text-slate-500">¿Pasan de una cartera a otra, o son dinero nuevo?</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button type="button" onClick={() => setOrigin('move')} className={cn('rounded-full px-3 py-2 text-[13px] font-semibold', origin === 'move' ? 'bg-slate-950 text-white dark:bg-white dark:text-slate-950' : 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-200')}>De una cartera a otra</button>
                    <button type="button" onClick={() => setOrigin('new')} className={cn('rounded-full px-3 py-2 text-[13px] font-semibold', origin === 'new' ? 'bg-slate-950 text-white dark:bg-white dark:text-slate-950' : 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-200')}>Dinero nuevo</button>
                  </div>
                  <p className="mt-2 text-[12px] font-medium text-slate-500">{originAsk} El traspaso se lleva el coste y no tributa. El dinero nuevo es una compra o una venta.</p>
                </div>
              )}
              {error && <p className="mb-3 text-sm font-medium text-rose-600">{error}</p>}
              <AcceptButton mark={mark} disabled={(!walletId && !fresh) || catalog || reading || (Boolean(originAsk) && !origin) || (freshLines.length > 0 && !cameFrom)} onClick={() => void saveWallet()} />
              </div>
            </motion.div>
            ) : (
            <motion.div role="dialog" aria-labelledby="ticket-read" className={cn(modalPanelClass, 'max-w-sm')} onClick={(event) => event.stopPropagation()} initial={prefersStill() ? false : sheetIn} animate={sheetOn} transition={sheetSpring}>
              <div className="mb-4 flex items-start justify-between gap-3">
                <div>
                  <p className="text-[13px] font-medium text-slate-500">He leído esto</p>
                  <h2 id="ticket-read" className="text-[22px] font-semibold tracking-tight">¿Está todo correcto?</h2>
                </div>
                <button type="button" onClick={requestClose} className="shrink-0 rounded-full border border-slate-200/90 bg-white/60 px-3 py-1 text-[13px] font-medium text-slate-600">Cerrar</button>
              </div>
              <div className="overflow-hidden rounded-2xl border border-white/80 bg-white/80 dark:border-white/10 dark:bg-white/5">
                {lines.map((line, index) => (
                  <div key={line.key} className={cn('grid items-center gap-2 px-3 py-2', lines.length > 1 ? 'grid-cols-[1fr_5.5rem_auto]' : 'grid-cols-[1fr_5.5rem]', index > 0 && 'border-t border-slate-200/80 dark:border-white/10')}>
                    <input value={line.name} onChange={(event) => setLines(lines.map((item) => (item.key === line.key ? { ...item, name: event.target.value } : item)))} placeholder="Qué es" aria-label={`Qué es, línea ${index + 1}`} className="min-w-0 bg-transparent text-[15px] font-semibold outline-none placeholder:font-medium placeholder:text-slate-400" />
                    <input value={line.amount} onChange={(event) => setLines(lines.map((item) => (item.key === line.key ? { ...item, amount: event.target.value } : item)))} inputMode="decimal" placeholder="0,00" aria-label={`Importe, línea ${index + 1}`} className="min-w-0 bg-transparent text-right text-[15px] font-semibold outline-none placeholder:font-medium placeholder:text-slate-400" />
                    {lines.length > 1 && (
                      <button type="button" onClick={() => setLines(lines.filter((item) => item.key !== line.key))} className="grid h-7 w-7 place-items-center rounded-full text-slate-400" aria-label={`Quitar línea ${index + 1}`}>
                        <X size={14} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
              <div className="mt-2 flex items-center justify-between">
                <button type="button" onClick={addLine} className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[13px] font-semibold text-slate-900 dark:text-white">
                  <Plus size={14} />
                  Añadir
                </button>
                <p className="text-[13px] font-semibold text-slate-500">Total {euros(lines.reduce((sum, line) => sum + (Number.isFinite(readAmount(line.amount)) ? Math.max(0, readAmount(line.amount)) : 0), 0))}</p>
              </div>
              {ticketRead && ticketRead.total != null && (() => {
                const check = ticketCheck(ticketRead, lines.reduce((sum, line) => sum + (Number.isFinite(readAmount(line.amount)) ? Math.max(0, readAmount(line.amount)) : 0), 0));
                const off = check.difference != null && Math.abs(check.difference) >= 0.01;
                return (
                  <p className={cn('mt-1 text-[12px] font-medium', off ? 'text-amber-600' : 'text-slate-500')}>
                    {off
                      ? `El tique dice ${euros(check.total || 0)}; lo escrito suma ${euros(check.written)} (diferencia ${euros(check.difference || 0)}). Revisa las líneas: se guarda lo escrito.`
                      : `Cuadra con el total del tique (${euros(check.total || 0)}).`}
                    {ticketRead.unreadable > 0 ? ` ${ticketRead.unreadable} línea${ticketRead.unreadable === 1 ? '' : 's'} sin leer bien.` : ''}
                  </p>
                );
              })()}
              <div className="mt-4">
                <p className="text-[13px] font-medium text-slate-500">Dónde va</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button type="button" onClick={() => { setWhere('personal'); setPayer(userId); }} className={cn('rounded-full border px-3 py-2 text-[13px] font-semibold', where === 'personal' ? chipOn : 'border-slate-200 bg-white/70 text-slate-600')}>Gasto personal</button>
                  {shares.map((plan) => (
                    <button key={plan._id} type="button" onClick={() => { setWhere(plan._id); setPayer(userId); }} className={cn('rounded-full border px-3 py-2 text-[13px] font-semibold', where === plan._id ? chipOn : 'border-slate-200 bg-white/70 text-slate-600')}>{plan.name}</button>
                  ))}
                </div>
              </div>
              {where !== 'personal' && (
                <div className="mt-4">
                  <p className="text-[13px] font-medium text-slate-500">Presupuesto</p>
                  <div className="mt-2 flex gap-2">
                    <button type="button" onClick={() => setOutside(false)} className={cn('rounded-full border px-3 py-2 text-[13px] font-semibold', !outside ? chipOn : 'border-slate-200 bg-white/70 text-slate-600')}>Cuenta</button>
                    <button type="button" onClick={() => setOutside(true)} className={cn('rounded-full border px-3 py-2 text-[13px] font-semibold', outside ? chipOn : 'border-slate-200 bg-white/70 text-slate-600')}>Fuera</button>
                  </div>
                  <p className="mt-2 text-[12px] font-medium text-slate-500">{outside ? 'No baja lo que lleváis allí.' : 'Baja lo que lleváis allí.'}</p>
                </div>
              )}
              {where !== 'personal' && (
                <div className="mt-4">
                  <p className="text-[13px] font-medium text-slate-500">¿De quién es el tique?</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {members.map((member) => (
                      <button key={member.userId} type="button" onClick={() => setPayer(member.userId)} className={cn('inline-flex items-center gap-2 rounded-full border px-3 py-2 text-[13px] font-semibold', payer === member.userId ? chipOn : 'border-slate-200 bg-white/70 text-slate-600')}>
                        <span className="grid h-6 w-6 place-items-center rounded-full bg-slate-950 text-[11px] font-semibold text-white dark:bg-white dark:text-slate-950">{member.name.slice(0, 1).toUpperCase()}</span>
                        {member.userId === userId ? 'Tú' : member.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {(where === 'personal' || payer === userId) && (
                <div className="mt-4">
                  <p className="text-[13px] font-medium text-slate-500">Banco del que sale el 100%</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {accounts.map((account) => (
                      <button key={account.id} type="button" onClick={() => setAccountId(account.id)} className={cn('inline-flex items-center gap-2 rounded-full border px-3 py-2 text-[13px] font-semibold', accountId === account.id ? chipOn : 'border-slate-200 bg-white/70 text-slate-600')}>
                        <PlatformLogo name={account.name} size={22} />
                        {account.name}
                      </button>
                    ))}
                  </div>
                  {accountId && (
                    <p className="mt-2 text-[12px] font-medium text-slate-500">
                      Sale el importe entero de {bankName}.{linked.length > 0 ? ` Baja en ${linked.map((plan) => plan.name).join(', ')}.` : ' No toca ningún plan.'}
                    </p>
                  )}
                </div>
              )}
              {where !== 'personal' && payer !== userId && other && (
                <p className="mt-3 text-[13px] font-medium text-slate-500">{other.name} lo acepta al entrar en el plan. Entonces se resta el 100% de su banco.</p>
              )}
              {error && <p className="mt-3 text-sm font-medium text-rose-600">{error}</p>}
              <div className="mt-4">
                <AcceptButton mark={mark} disabled={reading} onClick={() => void save()} />
            </div>
            </motion.div>
            )}
          </div>
          {shot === 'cartera' && editing && (
            <LineSheet key={editing.key} line={editing} onClose={closeEdit} onApply={applyEdit} onRemove={removeEdit} />
          )}
        </div>
      )}
      {askLeave && (
        <DiscardAsk
          text="Se pierde lo que has leído y cambiado de esta foto."
          onStay={() => setAskLeave(false)}
          onLeave={() => { setAskLeave(false); close(); }}
        />
      )}
    </div>,
    document.body,
  );
}
