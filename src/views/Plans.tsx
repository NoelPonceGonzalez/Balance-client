import { BalanceBadge } from '@/components/BalanceBadge';
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode, useLayoutEffect } from 'react';
import { matchesSearch, useDockSearch } from '@/components/dock/dock-search';
import { bindHold, HoldMenu, holdItemClass, placeMenu } from '@/components/HoldMenu';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, Copy, GripVertical, Home, ImageIcon, Layers, MoreHorizontal, Pencil, PiggyBank, Plane, Plus, ShoppingBag, Trash2, TrendingUp, Users, type LucideIcon } from 'lucide-react';
import { ModalClose, modalPanelClass, Overlay } from '@/components/Modal';
import { OriginGlyph, OriginPicker } from '@/components/OriginMark';
import { PlatformLogo } from '@/components/PlatformLogo';
import { markReady, arriveTokenNow } from '@/components/QuietLoad';
import { useShellActions } from '@/components/Shell';
import { PlanningSheet } from '@/components/finance/PlanningSheet';
import { Bone } from '@/components/Skeleton';
import { captureFlip, playFlip } from '@/lib/flip';
import { cachedApi, peek } from '@/lib/query';
import { Button } from '@/components/ui/Button';
import { Input, fieldClass } from '@/components/ui/Input';
import { api } from '@/lib/api';
import { createIntent } from '@/lib/idempotency';
import { jelly, quickOut, softSpring } from '@/lib/motion';
import { amountFormat, formatDay, formatEur, formatSignedEur } from '@/lib/format';
import { planImageFileName, renderPlanPng } from '@/lib/plan-image';
import { accountProducts } from '@/lib/products';
import { flowClass, flowIn, flowOut } from '@/lib/flow';
import { cn, docId } from '@/lib/utils';
import type { AccountRow, PlanForecast, PlanInvest, PlanMonthLine, PlanMonthView, PlanRow, TripSplit } from '@/lib/types';
import { PlanTrial } from '@/components/PlanTrial';
import { useDirty, usePending } from '@/lib/sheet';
import { TripFace, TripPlan } from '@/views/TripPlan';
import { PlanIcon } from '@/components/PlanIcon';
import { assetLabel, buyLeft, CoinMark, coinMoments, fillPlan, InvestPlan, INVEST_ASSETS, localInvest, MOMENT_LABEL, MOMENT_TONE, planOutcome, usePlanCoins, wholeEur, type CoinMoment, type PlanOutcome } from '@/components/InvestPlan';

type Kind = 'patrimonio' | 'liquidez' | 'inversion' | 'gastos';
type PlanItem = { plan: PlanRow; forecast: PlanForecast; split?: TripSplit; invest?: PlanInvest };
type PlanFilter = 'live' | 'over' | 'all';

const FILTERS: { id: PlanFilter; label: string }[] = [
  { id: 'live', label: 'En marcha' },
  { id: 'over', label: 'Terminados' },
  { id: 'all', label: 'Todos' },
];

function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}
type DraftBuy = { id?: string; asset: string; amount: string; date: string; done: boolean; doneAt?: string; priceEur?: number | null };
type DraftWatch = { dropPct: string; risePct: string; ratioAbove: string; zones: { asset: string; belowEur: string }[] };

interface Draft {
  name: string;
  kind: Kind;
  field: string;
  salary: string;
  salaryAccountId: string;
  savingsDay: string;
  openingBalance: string;
  startDate: string;
  targetAmount: string;
  targetDate: string;
  monthlySavings: string;
  contributed: string;
  linkedAccountIds: string[];
  manualRealBalance: string;
  recurring: { id?: string; name: string; amount: string; dayOfMonth: string; paidDates: string[]; direction?: 'in' | 'out' }[];
  intervals: { id?: string; name: string; amount: string; everyWeeks: string; startDate: string; paidDates: string[]; direction?: 'in' | 'out' }[];
  plannedExpenses: { id?: string; name: string; amount: string; date: string; paid: boolean; surprise?: boolean; automatic?: boolean; image?: string }[];
  incomes: { id?: string; name: string; amount: string; date: string; status: 'expected' | 'confirmed'; paid: boolean; surprise?: boolean; automatic?: boolean; image?: string }[];
  scenarios: { name: string; monthlySavings: string }[];
  tandas: boolean;
  buys: DraftBuy[];
  watch: DraftWatch;
}

const blankWatch = (): DraftWatch => ({ dropPct: '5', risePct: '8', ratioAbove: '', zones: [] });

const blank = (): Draft => ({
  name: '',
  kind: 'patrimonio',
  field: 'Cripto',
  salary: '',
  salaryAccountId: '',
  savingsDay: '31',
  openingBalance: '',
  startDate: new Date().toISOString().slice(0, 10),
  targetAmount: '',
  targetDate: '',
  monthlySavings: '',
  contributed: '',
  linkedAccountIds: [],
  manualRealBalance: '',
  recurring: [],
  intervals: [],
  plannedExpenses: [],
  incomes: [],
  scenarios: [],
  tandas: false,
  buys: [],
  watch: blankWatch(),
});

function isTandas(plan: { kind?: string; buys?: unknown[] }): boolean {
  return plan.kind === 'inversion' && Array.isArray(plan.buys) && plan.buys.length > 0;
}

function yearAfter(day: string): string {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(Date.UTC(year + 1, month - 1, date)).toISOString().slice(0, 10);
}

function isPurchase(plan: { kind?: string; linkedAccountIds?: unknown[] }): boolean {
  return (plan.kind || 'patrimonio') === 'patrimonio' && !(plan.linkedAccountIds || []).length;
}

function planTitle(plan: PlanRow): string {
  const goal = formatEur(plan.targetAmount);
  if (plan.kind === 'liquidez') return `Plan de liquidez hasta los ${goal}`;
  if (isTandas(plan)) return `Compras de ${plan.field?.trim() || 'Cripto'} hasta volver a positivo`;
  if (plan.kind === 'inversion') {
    const field = plan.field?.trim();
    return field ? `Plan de inversión en ${field} hasta los ${goal}` : `Plan de inversión hasta los ${goal}`;
  }
  if (isPurchase(plan)) return plan.name.trim() ? `Comprar ${plan.name.trim()}` : `Comprar algo de ${goal}`;
  return `Plan de patrimonio hasta los ${goal}`;
}

function toBody(draft: Draft) {
  const field = draft.kind === 'inversion' ? draft.field.trim() : '';
  const name = draft.name.trim() || (draft.kind === 'liquidez' ? 'Liquidez' : draft.kind === 'inversion' ? (field || 'Inversión') : 'Patrimonio');
  return {
    name,
    kind: draft.kind,
    field,
    salary: draft.kind === 'liquidez' ? Number(draft.salary || 0) : 0,
    salaryAccountId: draft.kind === 'liquidez' ? (draft.linkedAccountIds[0] || null) : null,
    savingsDay: Number(draft.savingsDay || 31),
    openingBalance: Number(draft.openingBalance || 0),
    startDate: draft.startDate,
    targetAmount: Number(draft.targetAmount),
    targetDate: draft.targetDate,
    monthlySavings: Number(draft.monthlySavings || 0),
    linkedAccountIds: draft.kind === 'patrimonio' ? [] : draft.linkedAccountIds.slice(0, 1),
    manualRealBalance: draft.manualRealBalance === '' ? null : Number(draft.manualRealBalance),
    recurring: draft.recurring.filter((item) => item.name.trim() && item.amount !== '').map((item) => ({
      ...(item.id ? { id: item.id } : {}),
      name: item.name,
      amount: Number(item.amount),
      dayOfMonth: Number(item.dayOfMonth || 1),
      direction: item.direction === 'in' ? 'in' : 'out',
      paidDates: item.paidDates,
    })),
    intervals: draft.intervals.filter((item) => item.name.trim() && item.amount !== '').map((item) => ({
      ...(item.id ? { id: item.id } : {}),
      name: item.name,
      amount: Number(item.amount),
      everyWeeks: Number(item.everyWeeks || 1),
      startDate: item.startDate,
      direction: item.direction === 'in' ? 'in' : 'out',
      paidDates: item.paidDates,
    })),
    plannedExpenses: draft.plannedExpenses.filter((item) => item.name.trim() && item.amount !== '').map((item) => ({
      ...(item.id ? { id: item.id } : {}),
      name: item.name,
      amount: Number(item.amount),
      date: item.date,
      paid: item.paid,
      surprise: item.surprise === true,
      automatic: item.automatic === true,
      image: item.image || '',
    })),
    incomes: draft.incomes.filter((item) => item.name.trim() && item.amount !== '').map((item) => ({
      ...(item.id ? { id: item.id } : {}),
      name: item.name,
      amount: Number(item.amount),
      date: item.date,
      status: item.status,
      paid: item.paid,
      surprise: item.surprise === true,
      automatic: item.automatic === true,
      image: item.image || '',
    })),
    scenarios: draft.scenarios.filter((item) => item.name.trim()).map((item) => ({
      name: item.name,
      monthlySavings: Number(item.monthlySavings || 0),
    })),
    ...(draft.kind === 'inversion' && draft.tandas ? tandasBody(draft) : {}),
  };
}

function tandasBody(draft: Draft) {
  return {
    field: 'Cripto',
    monthlySavings: 0,
    targetAmount: 0,
    targetDate: draft.targetDate || yearAfter(draft.startDate),
    buys: draft.buys.filter((item) => Number(item.amount) > 0).map((item) => ({
      ...(item.id ? { id: item.id } : {}),
      asset: item.asset,
      amount: Number(item.amount),
      date: item.date || '',
      done: item.done,
      doneAt: item.doneAt || '',
      priceEur: item.priceEur ?? null,
    })),
    watch: {
      dropPct: Number(draft.watch.dropPct || 0),
      risePct: Number(draft.watch.risePct || 0),
      ratioAbove: draft.watch.ratioAbove === '' ? null : Number(draft.watch.ratioAbove.replace(',', '.')),
      zones: draft.watch.zones.filter((zone) => Number(zone.belowEur) > 0).map((zone) => ({ asset: zone.asset, belowEur: Number(zone.belowEur) })),
    },
  };
}

function fromPlan(plan: PlanRow): Draft {
  return {
    name: plan.name,
    kind: plan.kind || 'patrimonio',
    field: plan.field || 'ETF',
    salary: plan.salary ? String(plan.salary) : '',
    salaryAccountId: plan.salaryAccountId ? String(plan.salaryAccountId) : '',
    savingsDay: plan.savingsDay ? String(plan.savingsDay) : '31',
    openingBalance: String(plan.openingBalance ?? ''),
    startDate: plan.startDate,
    targetAmount: String(plan.targetAmount),
    targetDate: plan.targetDate,
    monthlySavings: String(plan.monthlySavings ?? ''),
    contributed: '',
    linkedAccountIds: (plan.linkedAccountIds || []).map(String),
    manualRealBalance: plan.manualRealBalance == null ? '' : String(plan.manualRealBalance),
    recurring: (plan.recurring || []).map((item) => ({ id: item._id, name: item.name, amount: String(item.amount), dayOfMonth: String(item.dayOfMonth), paidDates: item.paidDates || [], direction: item.direction === 'in' ? 'in' as const : 'out' as const })),
    intervals: (plan.intervals || []).map((item) => ({ id: item._id, name: item.name, amount: String(item.amount), everyWeeks: String(item.everyWeeks), startDate: item.startDate.slice(0, 10), paidDates: item.paidDates || [], direction: item.direction === 'in' ? 'in' as const : 'out' as const })),
    plannedExpenses: (plan.plannedExpenses || []).map((item) => ({ id: item._id, name: item.name, amount: String(item.amount), date: item.date.slice(0, 10), paid: item.paid === true, surprise: item.surprise === true, automatic: item.automatic === true || /^entrenador$/i.test(item.name), image: item.image || '' })),
    incomes: (plan.incomes || []).map((item) => ({ id: item._id, name: item.name, amount: String(item.amount), date: item.date.slice(0, 10), status: item.status || 'confirmed', paid: item.paid === true, surprise: item.surprise === true, automatic: item.automatic === true, image: item.image || '' })),
    scenarios: (plan.scenarios || []).map((item) => ({ name: item.name, monthlySavings: String(item.monthlySavings) })),
    tandas: isTandas(plan),
    buys: (plan.buys || []).map((item) => ({ id: item._id, asset: item.asset, amount: String(item.amount), date: item.date || '', done: item.done === true, doneAt: item.doneAt || '', priceEur: item.priceEur ?? null })),
    watch: plan.watch
      ? {
        dropPct: String(plan.watch.dropPct ?? ''),
        risePct: String(plan.watch.risePct ?? ''),
        ratioAbove: plan.watch.ratioAbove == null ? '' : String(plan.watch.ratioAbove),
        zones: (plan.watch.zones || []).map((zone) => ({ asset: zone.asset, belowEur: String(zone.belowEur) })),
      }
      : blankWatch(),
  };
}

function planPlaces(accounts: AccountRow[]): AccountRow[] {
  return accounts.filter((account) => !account.archived);
}

function pileName(group: string, cashTitle?: string): string {
  if (group === 'cash') return cashTitle || 'Líquido';
  if (group === 'crypto') return 'Cripto';
  if (group === 'etf') return 'ETF';
  if (group === 'stock') return 'Acciones';
  return 'Otros';
}

function jointLine(forecast: PlanForecast | undefined, account?: AccountRow): string {
  const pieces = (forecast?.site || []).filter((piece) => piece.eur > 0.004);
  if (pieces.length < 2) return '';
  const title = account ? accountProducts(account.platform || account.name).cash?.title : '';
  const text = pieces.map((piece) => `${pileName(piece.group, title)} ${formatEur(piece.eur)}`).join(' · ');
  const sum = pieces.reduce((total, piece) => total + piece.eur, 0);
  const own = forecast?.anchor?.amount;
  if (own != null && Math.abs(sum - own) > 0.5) return `En conjunto ${formatEur(sum)} · ${text}`;
  return text;
}

function kindLabel(plan: { kind?: string; linkedAccountIds?: unknown[] }): string {
  if (plan.kind === 'gastos') return 'Reparto';
  if (plan.kind === 'liquidez') return 'Liquidez';
  if (plan.kind === 'inversion') return isTandas(plan as { kind?: string; buys?: unknown[] }) ? 'Compras por tandas' : 'Inversión';
  if (isPurchase(plan)) return 'Compra';
  return 'Patrimonio';
}

function planAsText(item: PlanItem, place?: string): string {
  const plan = item.plan;
  const forecast = item.forecast;
  const months = forecast.months || [];
  const opening = months[0]?.lines[0]?.balance ?? plan.openingBalance ?? 0;
  const today = forecast.today ? balanceAsOf(months, forecast.today, opening) : opening;
  const done = forecast.today ? completion(months, forecast.today, opening, plan.targetAmount) : null;
  const lines = [
    plan.name,
    [kindLabel(plan), place].filter(Boolean).join(' · '),
    '',
    done ? `Completado el ${formatDay(done.day)}` : `Hoy ${formatEur(today)}`,
  ];
  if (plan.targetAmount > 0) lines.push(`Meta ${formatEur(plan.targetAmount)}`);
  if (!done && forecast.estimatedDate) lines.push(`Llegas el ${formatDay(forecast.estimatedDate)}`);
  if ((plan.salary || 0) > 0) lines.push(`Nómina ${formatEur(plan.salary)}`);
  if (plan.monthlySavings) lines.push(`Apartas ${formatEur(plan.monthlySavings)} el día ${plan.savingsDay || Number(String(plan.startDate || '').slice(8, 10))}`);
  const spends = spendNotes(plan);
  if (spends.length) lines.push(`Gastos: ${spends.join(' · ')}`);
  lines.push('');
  for (const month of months) {
    const rows = month.lines.filter((line) => line.label && line.amount != null && line.tone !== 'final');
    if (rows.length === 0) continue;
    lines.push(month.title);
    for (const line of rows) lines.push(`· ${line.label}  ${formatSignedEur(line.amount)}${line.paid ? ' ✓' : ''}`);
    const close = [...month.lines].reverse().find((line) => line.tone === 'final');
    if (close) lines.push(`Queda ${formatEur(close.balance)}`);
    lines.push('');
  }
  return lines.join('\n').trim();
}

type PlanTextView = {
  text: string;
  name: string;
  subtitle: string;
  todayLabel: string;
  today: string;
  meta: string | null;
  arrival: { text: string; className: string } | null;
  share: number;
  notes: string[];
  months: { title: string; rows: { label: string; amount: string; up: boolean; paid: boolean }[]; close: string | null }[];
};

function planTextView(item: PlanItem, place?: string): PlanTextView {
  const plan = item.plan;
  const forecast = item.forecast;
  const months = forecast.months || [];
  const opening = months[0]?.lines[0]?.balance ?? plan.openingBalance ?? 0;
  const today = forecast.today ? balanceAsOf(months, forecast.today, opening) : opening;
  const done = forecast.today ? completion(months, forecast.today, opening, plan.targetAmount) : null;
  const notes: string[] = [];
  if ((plan.salary || 0) > 0) notes.push(`Nómina ${formatEur(plan.salary)}`);
  if (plan.monthlySavings) notes.push(`Apartas ${formatEur(plan.monthlySavings)} el día ${plan.savingsDay || Number(String(plan.startDate || '').slice(8, 10))}`);
  const spends = spendNotes(plan);
  if (spends.length) notes.push(`Gastos: ${spends.join(' · ')}`);
  return {
    text: planAsText(item, place),
    name: plan.name,
    subtitle: [kindLabel(plan), place].filter(Boolean).join(' · '),
    todayLabel: done ? 'Completado' : 'Hoy',
    today: done ? formatDay(done.day) : formatEur(today),
    meta: plan.targetAmount > 0 ? formatEur(plan.targetAmount) : null,
    arrival: done ? null : arrivalNote(forecast.estimatedDate, plan.targetDate),
    share: plan.targetAmount > 0 ? Math.max(0, Math.min(100, (today / plan.targetAmount) * 100)) : 0,
    notes,
    months: months.flatMap((month) => {
      const rows = month.lines.filter((line) => line.label && line.amount != null && line.tone !== 'final');
      if (rows.length === 0) return [];
      const close = [...month.lines].reverse().find((line) => line.tone === 'final');
      return [{
        title: month.title,
        rows: rows.map((line) => ({
          label: line.label,
          amount: formatSignedEur(line.amount),
          up: (line.amount || 0) > 0,
          paid: line.paid === true,
        })),
        close: close ? formatEur(close.balance) : null,
      }];
    }),
  };
}

function formatShare(value: number): string {
  return `${new Intl.NumberFormat('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(value)} %`;
}

function PlanCorner({ balance, target, delta, beat }: { balance: number; target: number; delta: number | null; beat: number }) {
  const share = target > 0 ? (balance / target) * 100 : 0;
  const frames = [{ text: formatShare(share), className: 'text-[#16c784]' }];
  if (delta != null && Math.abs(delta) > 0.5) {
    frames.push({ text: formatSignedEur(delta), className: flowClass(delta) });
  }
  return <TurnCorner frames={frames} beat={beat} />;
}

/** Cuánto del plan está comprado y, al turno siguiente, cuánto se gana o se pierde. */
function OutcomeCorner({ outcome, fill, beat }: { outcome: PlanOutcome | null; fill: number; beat: number }) {
  if (!outcome || !(outcome.invested > 0)) return null;
  const up = outcome.result >= 0;
  const className = up ? 'text-[#16c784]' : 'text-[#ea3943]';
  const share = `${new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 }).format(fill)} %`;
  const money = `${up ? '+' : '−'}${wholeEur(Math.abs(outcome.result))}`;
  return <TurnCorner frames={[{ text: share, className }, { text: money, className }]} beat={beat} />;
}

/** Lo que sigue dentro de la cartera frente a lo que el plan aún quiere comprar. El color es la ganancia o la pérdida. */
function deployedShare(plan: PlanRow, outcome: PlanOutcome | null): number {
  const invested = outcome?.invested ?? 0;
  const left = (plan.buys || []).reduce((sum, buy) => sum + buyLeft(buy), 0);
  const total = invested + left;
  return total > 0 ? (invested / total) * 100 : 0;
}

function OutcomeBar({ share, up, className }: { share: number; up: boolean; className?: string }) {
  return (
    <span className={cn('block h-1 overflow-hidden rounded-full bg-slate-900/10 dark:bg-white/15', className)}>
      <span
        className={cn('block h-full rounded-full transition-[width] duration-700 ease-out', up ? 'bg-[#16c784]' : 'bg-[#ea3943]')}
        style={{ width: `${Math.max(0, Math.min(100, share))}%` }}
      />
    </span>
  );
}

function TurnCorner({ frames, beat }: { frames: { text: string; className: string }[]; beat: number }) {
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const frame = frames[beat % frames.length];
  if (still) return <span className={cn('shrink-0 text-xs font-black tabular-nums', frame.className)}>{frame.text}</span>;
  return (
    <AnimatePresence mode="wait">
      <motion.span
        key={frame.text}
        initial={{ opacity: 0, y: 8, scale: 0.85 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: -8, scale: 0.9, transition: quickOut }}
        transition={jelly}
        className={cn('inline-block shrink-0 text-sm font-black tabular-nums', frame.className)}
      >
        {frame.text}
      </motion.span>
    </AnimatePresence>
  );
}

function barWidth(balance: number, target: number): number {
  if (!(target > 0)) return 0;
  return Math.max(0, Math.min(100, (balance / target) * 100));
}

function monthShortfall(series: { month: string; withExpected?: number; planned?: number }[], month: string, target: number): number | null {
  if (!(target > 0)) return null;
  const [year, index] = month.split('-').map(Number);
  const previous = new Date(Date.UTC(year, index - 2, 1)).toISOString().slice(0, 7);
  const row = series.find((item) => item.month === previous);
  const base = row?.withExpected ?? row?.planned;
  if (base == null) return null;
  const gap = Math.round((target - base) * 100) / 100;
  return gap > 0.004 ? gap : null;
}

function arrivalNote(hit: string | null | undefined, targetDate: string | undefined): { text: string; className: string } | null {
  if (!hit) return null;
  const hitMonth = hit.slice(0, 7);
  const targetMonth = targetDate?.slice(0, 7) || '';
  const late = Boolean(targetMonth) && hitMonth > targetMonth;
  const early = Boolean(targetMonth) && hitMonth < targetMonth;
  return {
    text: `Llegas el ${formatDay(hit)}`,
    className: late ? 'text-[#ea3943]' : early ? 'text-[#16c784]' : 'text-slate-400',
  };
}

function surprisePace(plan: PlanRow): { ahead: number; behind: number } {
  const cleared = new Set(plan.surpriseCleared || []);
  let net = 0;
  for (const item of plan.plannedExpenses || []) {
    if (item.surprise && item._id && !cleared.has(item._id)) net -= item.amount;
  }
  for (const item of plan.incomes || []) {
    if (item.surprise && item._id && !cleared.has(item._id)) net += item.amount;
  }
  return { ahead: Math.max(0, net), behind: Math.max(0, -net) };
}

function lineClass(line: PlanMonthLine): string {
  if (line.tone === 'in') return flowIn;
  if (line.tone === 'out') return flowOut;
  return 'text-slate-900 dark:text-white';
}

function toggleDate(dates: string[] | undefined, day: string, paid: boolean): string[] {
  const next = new Set(dates || []);
  if (paid) next.add(day);
  else next.delete(day);
  return [...next];
}

function patchPlanPaid(plan: PlanRow, key: string, paid: boolean): PlanRow {
  const [kind, id, date] = key.split(':');
  if (kind === 'expense') {
    return { ...plan, plannedExpenses: plan.plannedExpenses.map((item) => (item._id === id ? { ...item, paid } : item)) };
  }
  if (kind === 'income') {
    return { ...plan, incomes: (plan.incomes || []).map((item) => (item._id === id ? { ...item, paid } : item)) };
  }
  if (kind === 'recurring') {
    return { ...plan, recurring: plan.recurring.map((item) => (item._id === id ? { ...item, paidDates: toggleDate(item.paidDates, date, paid) } : item)) };
  }
  if (kind === 'interval') {
    return { ...plan, intervals: (plan.intervals || []).map((item) => (item._id === id ? { ...item, paidDates: toggleDate(item.paidDates, date, paid) } : item)) };
  }
  return plan;
}

/** El círculo cambia al momento. El saldo de esa línea y las de después se mueven con el mismo importe. */
function shiftMonths(months: PlanMonthView[], key: string, paid: boolean): PlanMonthView[] {
  let delta = 0;
  let armed = false;
  return months.map((month) => ({
    ...month,
    lines: month.lines.map((line) => {
      if (!armed && line.markKey === key && !line.absorbed) {
        armed = true;
        delta = line.paid === paid ? 0 : paid ? (line.amount || 0) : -(line.amount || 0);
        return { ...line, paid, balance: line.balance + delta };
      }
      if (!armed || !delta) return line;
      return { ...line, balance: line.balance + delta };
    }),
  }));
}

/** Solo la primera visita de la sesión hace entrar las filas; al volver, la lista ya está. */
let plansSeen = false;

/** Hueco de la lista de planes: nombre, importe grande y barra, como las filas reales. */
function PlanBones() {
  return (
    <div role="status" aria-busy="true" aria-live="polite" className="divide-y divide-slate-100 dark:divide-white/[0.08]">
      <span className="sr-only">Cargando planes</span>
      <Bone className="mb-3 h-9 w-full rounded-full" />
      {Array.from({ length: 3 }, (_, index) => (
        <div key={index} className="space-y-3 py-4">
          <div className="flex justify-between"><Bone className="h-4 w-40" /><Bone className="h-4 w-12" /></div>
          <Bone className="h-7 w-36" />
          <Bone className="h-1 w-full rounded-full" />
          <Bone className="h-3.5 w-32" />
        </div>
      ))}
    </div>
  );
}

export function Plans({ embedded = false, books = 0, userId = '', focusId = null, focusTick = 0 }: { embedded?: boolean; books?: number; userId?: string; focusId?: string | null; focusTick?: number }) {
  // Lo último conocido se pinta al instante y se revalida (D029: cualquier escritura vacía la caché).
  const [items, setItems] = useState<PlanItem[]>(() => peek<{ plans: PlanItem[] }>('/api/plans')?.plans ?? []);
  const [accounts, setAccounts] = useState<AccountRow[]>(() => peek<{ accounts: AccountRow[] }>('/api/accounts')?.accounts ?? []);
  const [selected, setSelected] = useState<string | null>(null);
  // B027: crear un plan o añadir un extra no se duplica con un doble toque ni al repetir tras perder la respuesta.
  const [planIntent] = useState(() => createIntent('plan'));
  const [monthOpen, setMonthOpen] = useState<Record<string, boolean>>({});
  const [draft, setDraft] = useState<Draft | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [shift, setShift] = useState('');
  const [editor, setEditor] = useState<EditorDraft | null>(null);
  const [drag, setDrag] = useState<{ line: PlanMonthLine; x: number; y: number; over: string | null } | null>(null);
  const dragRef = useRef<{ line: PlanMonthLine; x: number; y: number; moved: boolean } | null>(null);
  const [extra, setExtra] = useState<{ month: string; name: string; amount: string; date: string; direction: 'in' | 'out'; image: string } | null>(null);
  const [keepAsk, setKeepAsk] = useState<{ name: string; amount: number; date: string; image: string } | null>(null);
  // Bloque E: las hojas con formulario preguntan antes de perder lo escrito y no se cierran mientras guardan.
  const draftDirty = useDirty(draft);
  const editorDirty = useDirty(editor);
  const extraDirty = useDirty(extra);
  const [editorBusy, runEditor] = usePending();
  const [extraBusy, runExtra] = usePending();
  const [beat, setBeat] = useState(0);
  const [cardMenu, setCardMenu] = useState<{ id: string; top: number; left: number; confirm: boolean } | null>(null);
  const [makingId, setMakingId] = useState<string | null>(null);
  const [copiedPlan, setCopiedPlan] = useState(false);
  const [textSheet, setTextSheet] = useState<PlanTextView | null>(null);
  const [sheet, setSheet] = useState<{ url: string; blob: Blob; fileName: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [ready, setReady] = useState(() => peek('/api/plans') != null);
  const [previewDay, setPreviewDay] = useState<string | null>(null);
  const suppressCard = useRef(false);
  const focusRef = useRef(focusId);
  focusRef.current = focusId;
  useEffect(() => {
    setMonthOpen({});
  }, [selected]);
  const desiredMark = useRef(new Map<string, boolean>());
  const marking = useRef(new Set<string>());

  const load = async () => {
    const planData = await cachedApi<{ plans: PlanItem[] }>('/api/plans', { force: true });
    setItems(planData.plans);
    setSelected((current) => {
      const keep = current || focusRef.current;
      return keep && planData.plans.some((item) => docId(item.plan) === keep) ? keep : null;
    });
  };

  useEffect(() => {
    const timer = window.setInterval(() => setBeat((value) => value + 1), 5000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    setPreviewDay(null);
  }, [selected]);

  useEffect(() => {
    if (!focusId || sessionStorage.getItem('pat_focus_done') === `${focusId}:${focusTick}`) return;
    sessionStorage.setItem('pat_focus_done', `${focusId}:${focusTick}`);
    setSelected(focusId);
    load().catch((err: Error) => setError(err.message));
  }, [focusId, focusTick]);

  useEffect(() => {
    let cancelled = false;
    const token = arriveTokenNow();
    load().catch((err: Error) => { if (!cancelled) setError(err.message); }).finally(() => {
      if (cancelled) return;
      setReady(true);
      if (arriveTokenNow() === token) markReady();
    });
    cachedApi<{ accounts: AccountRow[] }>('/api/accounts', { maxAge: 30_000 })
      .then((data) => setAccounts(data.accounts))
      .catch(() => setAccounts([]));
    return () => { cancelled = true; };
  }, [books]);

  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible') load().catch(() => undefined);
    };
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, [books]);

  const save = async () => {
    if (!draft) return;
    setError('');
    try {
      if (draft.kind === 'gastos') {
        const name = draft.name.trim();
        if (!name) throw new Error('Ponle un nombre.');
        const contributed = Number(draft.contributed || 0);
        if (!Number.isFinite(contributed) || contributed < 0) throw new Error('Lo aportado no puede ser negativo.');
        const fresh = { name, kind: 'gastos', contributed };
        const saved = await api<{ plan: PlanRow }>('/api/plans', { method: 'POST', body: JSON.stringify(fresh), idempotencyKey: planIntent.keyFor(['crear', fresh]) });
        planIntent.settle();
        setDraft(null);
        setEditing(null);
        await load();
        setSelected(docId(saved.plan));
        return;
      }
      const body = toBody(draft);
      if (!(body.targetAmount > 0) && !(draft.kind === 'inversion' && draft.tandas)) throw new Error('El objetivo tiene que ser mayor que cero.');
      if (!body.targetDate || !body.startDate) throw new Error('Faltan las fechas del plan.');
      const saved = editing
        ? await api<{ plan: PlanRow }>(`/api/plans/${editing}`, { method: 'PATCH', body: JSON.stringify(body) })
        : await api<{ plan: PlanRow }>('/api/plans', { method: 'POST', body: JSON.stringify(body), idempotencyKey: planIntent.keyFor(['crear', body]) });
      if (!editing) planIntent.settle();
      setDraft(null);
      setEditing(null);
      await load();
      setSelected(docId(saved.plan));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se ha podido guardar el plan.');
    }
  };

  const current = items.find((item) => docId(item.plan) === selected) || null;
  const plan = current?.plan;
  const rootRef = useRef<HTMLDivElement>(null);
  // F.3.B: cabecera contextual con notificaciones y Ajustes, igual que en las demás pantallas.
  const actions = useShellActions();
  // 5.D: objetivos y planificación (progreso real, capacidad, simulador) sobre los planes de siempre.
  const [planning, setPlanning] = useState(false);
  const listScroll = useRef(0);
  const [rise] = useState(() => !plansSeen);
  useEffect(() => { plansSeen = true; }, []);
  useLayoutEffect(() => {
    const scroller = rootRef.current?.closest<HTMLElement>('.app-scroll');
    if (!scroller) return undefined;
    if (selected) {
      // Detalle: empieza arriba y el nombre, el importe y la barra vuelan desde la fila pulsada.
      if (scroller.scrollTop > 0) scroller.scrollTop = 0;
      playFlip(rootRef.current);
      return undefined;
    }
    // Lista: vuelve a donde estaba (la lista puede tardar unos fotogramas en tener su altura).
    const target = listScroll.current;
    let frame = 0;
    let tries = 0;
    const apply = () => {
      scroller.scrollTop = target;
      if (Math.abs(scroller.scrollTop - target) > 1 && tries++ < 20) frame = window.requestAnimationFrame(apply);
    };
    if (target > 0) apply();
    const remember = () => { listScroll.current = scroller.scrollTop; };
    scroller.addEventListener('scroll', remember, { passive: true });
    return () => {
      window.cancelAnimationFrame(frame);
      scroller.removeEventListener('scroll', remember);
    };
  }, [selected]);
  const menuPlan = cardMenu ? items.find((entry) => docId(entry.plan) === cardMenu.id) : null;
  const forecast = current?.forecast;
  const months = forecast?.months || [];
  const openingBalance = months[0]?.lines[0]?.balance ?? plan?.openingBalance ?? 0;
  const todayBalance = forecast?.today ? balanceAsOf(months, forecast.today, openingBalance) : openingBalance;
  const reachedDay = forecast?.today ? reachDay(months, forecast.today, previewDay) : previewDay;
  const lookingAhead = Boolean(forecast?.today && previewDay && previewDay > forecast.today);
  const shownMonths = lookingAhead && reachedDay ? walkMonths(months, reachedDay, openingBalance) : months;
  const shownBalance = lookingAhead && reachedDay ? walkedBalance(months, reachedDay, openingBalance) : todayBalance;
  const finished = forecast?.today && plan ? completion(months, forecast.today, openingBalance, plan.targetAmount) : null;
  const arrival = finished ? null : arrivalNote(forecast?.estimatedDate, plan?.targetDate);
  const linked = accounts.filter((account) => (plan?.linkedAccountIds || []).map(String).includes(String(account._id)) && !account.archived);
  const payday = accounts.find((account) => String(account._id) === String(plan?.salaryAccountId) && !account.archived) || (linked.length === 1 ? linked[0] : undefined);
  const spends = plan ? spendNotes(plan) : [];
  const coins = usePlanCoins(items.map((item) => item.plan).filter((row) => isTandas(row)), books);
  const shownPlan = (item: PlanItem): PlanRow => (isTandas(item.plan) && !item.invest ? fillPlan(item.plan, coins.holdings, coins.movements) : item.plan);
  const tandas = current && isTandas(current.plan) ? shownPlan(current) : null;
  const tandasInvest = tandas ? current?.invest ?? localInvest(tandas, coins.holdings) : undefined;
  const tandasOutcome = tandas ? planOutcome(tandas, coins.holdings) : null;
  const rows = items.map((item) => {
    const opening = item.forecast.months?.[0]?.lines[0]?.balance ?? item.plan.openingBalance ?? 0;
    const done = item.forecast.today ? completion(item.forecast.months || [], item.forecast.today, opening, item.plan.targetAmount) : null;
    const shown = shownPlan(item);
    const over = item.plan.kind === 'gastos'
      ? item.plan.tripStatus === 'done'
      : isTandas(item.plan)
        ? (shown.buys || []).length > 0 && (shown.buys || []).every((buy) => buyLeft(buy) === 0)
        : Boolean(done) || (item.forecast.today || todayIso()) > item.plan.targetDate.slice(0, 10);
    return { item, opening, done, shown, over };
  });
  const [filter, setFilter] = useState<PlanFilter>(() => {
    const stored = localStorage.getItem('pat_plan_filter');
    return stored === 'over' || stored === 'all' ? stored : 'live';
  });
  const pickFilter = (next: PlanFilter) => {
    setFilter(next);
    localStorage.setItem('pat_plan_filter', next);
  };
  // Buscador único del dock (D025): filtra por nombre del plan, tipo y nombres de sus partidas.
  const [query] = useDockSearch('Buscar planes');
  const listed = rows.filter((row) => (query ? true : filter === 'all' || (filter === 'over') === row.over) && (!query || matchesSearch(
    query,
    planTitle(row.item.plan),
    kindLabel(row.item.plan),
    ...(row.item.plan.recurring || []).map((line) => line.name),
    ...(row.item.plan.plannedExpenses || []).map((line) => line.name),
    ...(row.item.plan.incomes || []).map((line) => line.name),
  )));
  const moments = tandas ? coinMoments(tandas, tandasInvest, coins.holdings) : [];
  const [tandaFocus, setTandaFocus] = useState<{ id: string; at: number } | null>(null);
  const [coinsOpen, setCoinsOpen] = useState(false);

  const beginEdit = (line: PlanMonthLine) => {
    if (!plan || !line.markKey) return;
    const [kind, id, extra] = line.markKey.split(':');
    if (kind === 'expense' || kind === 'income') {
      const source = kind === 'expense' ? plan.plannedExpenses : plan.incomes;
      const item = source.find((row) => row._id === id);
      if (!item) return;
      setEditor({ key: line.markKey, kind, name: item.name, amount: String(item.amount), date: item.date.slice(0, 10), dayOfMonth: '1', everyWeeks: '2', image: item.image || '' });
    } else if (kind === 'savings') {
      setEditor({ key: line.markKey, kind, name: line.label, amount: String(Math.abs(line.amount || 0)), date: id, dayOfMonth: '1', everyWeeks: '2', image: '' });
    } else if (kind === 'recurring') {
      const item = plan.recurring.find((row) => row._id === id);
      if (!item) return;
      setEditor({ key: line.markKey, kind, name: item.name, amount: String(item.amount), date: extra || '', dayOfMonth: String(item.dayOfMonth), everyWeeks: '2', image: '' });
    } else if (kind === 'interval') {
      const item = (plan.intervals || []).find((row) => row._id === id);
      if (!item) return;
      setEditor({ key: line.markKey, kind, name: item.name, amount: String(item.amount), date: item.startDate.slice(0, 10), dayOfMonth: '1', everyWeeks: String(item.everyWeeks), image: '' });
    }
  };

  const saveEditor = async (remove = false) => {
    if (!plan || !editor) return;
    setError('');
    try {
      await api(`/api/plans/${docId(plan)}/entry`, {
        method: 'POST',
        body: JSON.stringify({
          key: editor.key,
          remove,
          name: editor.name,
          amount: Number(editor.amount),
          date: editor.date,
          dayOfMonth: Number(editor.dayOfMonth || 1),
          everyWeeks: Number(editor.everyWeeks || 1),
          image: editor.image || '',
        }),
      });
      setEditor(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se ha podido guardar el apunte.');
    }
  };

  const openMenu = (line: PlanMonthLine) => {
    beginEdit(line);
  };

  const onDragStart = (line: PlanMonthLine, x: number, y: number) => {
    dragRef.current = { line, x, y, moved: false };
  };

  const onDragMove = (x: number, y: number) => {
    const current = dragRef.current;
    if (!current) return;
    if (Math.hypot(x - current.x, y - current.y) > 6) current.moved = true;
    if (!current.moved) return;
    const scroller = document.querySelector('.app-scroll');
    if (scroller) {
      const bounds = scroller.getBoundingClientRect();
      const edge = 96;
      if (y > bounds.bottom - edge) scroller.scrollBy({ top: 14 + (y - (bounds.bottom - edge)) * 0.4 });
      else if (y < bounds.top + edge) scroller.scrollBy({ top: -(14 + (bounds.top + edge - y) * 0.4) });
    }
    const over = document.elementFromPoint(x, y)?.closest('[data-drop-month]')?.getAttribute('data-drop-month') ?? null;
    setDrag({ line: current.line, x, y, over });
  };

  const moveToMonth = async (line: PlanMonthLine, month: string) => {
    if (!plan || !line.markKey || !line.day || line.day.slice(0, 7) === month) return;
    const [kind, id] = line.markKey.split(':');
    if (kind !== 'expense' && kind !== 'income') return;
    const source = kind === 'expense' ? plan.plannedExpenses : plan.incomes;
    const item = source.find((row) => row._id === id);
    if (!item) return;
    const day = Math.min(Number(line.day.slice(8, 10)) || 1, lastDay(month));
    const date = `${month}-${String(day).padStart(2, '0')}`;
    setError('');
    try {
      await api(`/api/plans/${docId(plan)}/entry`, {
        method: 'POST',
        body: JSON.stringify({ key: line.markKey, remove: false, name: item.name, amount: item.amount, date, dayOfMonth: 1, everyWeeks: 1 }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se ha podido mover el apunte.');
    }
  };

  const onDragEnd = (x: number, y: number, rect: DOMRect, fromHandle = false) => {
    const current = dragRef.current;
    dragRef.current = null;
    setDrag(null);
    if (!current) return;
    if (!current.moved) {
      if (!fromHandle) openMenu(current.line);
      return;
    }
    const month = document.elementFromPoint(x, y)?.closest('[data-drop-month]')?.getAttribute('data-drop-month');
    if (month) void moveToMonth(current.line, month);
  };

  const addExtra = async () => {
    if (!plan || !extra) return;
    const amount = Number(extra.amount);
    if (!extra.name.trim() || !(amount > 0) || !extra.date) {
      setError('Pon un nombre, un importe y una fecha.');
      return;
    }
    setError('');
    try {
      const extraBody = { name: extra.name.trim(), amount, date: extra.date, direction: extra.direction, image: extra.image || '' };
      await api(`/api/plans/${docId(plan)}/extra`, {
        method: 'POST',
        body: JSON.stringify(extraBody),
        idempotencyKey: planIntent.keyFor(['extra', docId(plan), extraBody]),
      });
      planIntent.settle();
      setExtra(null);
      await load();
      if (extra.direction === 'out') setKeepAsk({ name: extra.name.trim(), amount, date: extra.date, image: extra.image || '' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se ha podido añadir el extra.');
    }
  };

  const keepExtra = async () => {
    if (!keepAsk) return;
    setError('');
    try {
      await api('/api/extras', {
        method: 'POST',
        body: JSON.stringify({ place: 'objeto', name: keepAsk.name, valueEur: keepAsk.amount, costEur: keepAsk.amount, imageUrl: keepAsk.image.startsWith('https://') ? keepAsk.image : '', boughtOn: keepAsk.date, track: false, counts: true, notes: '' }),
      });
      setKeepAsk(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se ha podido guardar en extras.');
    }
  };

  const mark = async (key: string, paid: boolean) => {
    if (!plan) return;
    const planId = docId(plan);
    const currentPaid = desiredMark.current.has(key) ? desiredMark.current.get(key)! : paid;
    const nextPaid = !currentPaid;
    const line = (forecast?.months || []).flatMap((month) => month.lines).find((item) => item.markKey === key);
    const place = linked[0];
    if (plan.kind !== 'gastos' && place && line?.amount != null) {
      const euros = formatEur(Math.abs(line.amount));
      const leaving = nextPaid ? line.tone !== 'in' : line.tone === 'in';
      setShift(leaving ? `Han salido ${euros} de ${place.name}` : `Han entrado ${euros} en ${place.name}`);
    } else setShift('');
    desiredMark.current.set(key, nextPaid);
    setError('');
    setItems((rows) => rows.map((item) => {
      if (docId(item.plan) !== planId) return item;
      return {
        plan: patchPlanPaid(item.plan, key, nextPaid),
        forecast: { ...item.forecast, months: shiftMonths(item.forecast.months || [], key, nextPaid) },
      };
    }));
    if (marking.current.has(key)) return;
    marking.current.add(key);
    try {
      let saved: { plan: PlanRow; forecast: PlanForecast } | null = null;
      while (desiredMark.current.has(key)) {
        const target = desiredMark.current.get(key)!;
        saved = await api<{ plan: PlanRow; forecast: PlanForecast }>(`/api/plans/${planId}/mark`, {
          method: 'POST',
          body: JSON.stringify({ key, paid: target }),
        });
        if (desiredMark.current.get(key) === target) {
          desiredMark.current.delete(key);
          break;
        }
      }
      if (saved && !desiredMark.current.has(key)) {
        setItems((rows) => rows.map((item) => (docId(item.plan) === planId ? saved! : item)));
      }
    } catch (err) {
      desiredMark.current.delete(key);
      setShift('');
      setError(err instanceof Error ? err.message : 'No se ha podido marcar el gasto.');
      await load();
    } finally {
      marking.current.delete(key);
    }
  };

  const holdCard = (id: string, event: ReactPointerEvent) => {
    bindHold(event, (x, y) => {
      suppressCard.current = true;
      setCardMenu({ id, ...placeMenu(x, y), confirm: false });
    });
  };

  const removeCard = async (id: string) => {
    await api(`/api/plans/${id}`, { method: 'DELETE' });
    setCardMenu(null);
    await load();
  };

  const closeSheet = () => {
    setCopied(false);
    setSheet((current) => {
      if (current) URL.revokeObjectURL(current.url);
      return null;
    });
  };

  const copyPlan = (item: PlanItem, place?: string) => {
    setTextSheet(planTextView(item, place));
    setCopiedPlan(false);
    setError('');
  };

  const copySheetText = async () => {
    if (!textSheet) return;
    setError('');
    try {
      window.focus();
      await navigator.clipboard.writeText(textSheet.text);
      setCopiedPlan(true);
      return;
    } catch {
      const area = document.querySelector<HTMLTextAreaElement>('#plan-text');
      if (area) {
        area.focus();
        area.select();
        if (document.execCommand('copy')) {
          setCopiedPlan(true);
          return;
        }
      }
      setError('Selecciona el texto y cópialo.');
    }
  };

  const makeImage = async (item: { plan: PlanRow; forecast: PlanForecast }) => {
    const id = docId(item.plan);
    setMakingId(id);
    setError('');
    try {
      const rows = item.forecast.months || [];
      const opening = rows[0]?.lines[0]?.balance ?? item.plan.openingBalance ?? 0;
      const today = item.forecast.today ? balanceAsOf(rows, item.forecast.today, opening) : opening;
      const blob = await renderPlanPng({
        name: item.plan.name,
        title: planTitle(item.plan),
        todayLabel: 'Hoy',
        today,
        target: item.plan.targetAmount,
        months: rows,
        capturedOn: item.forecast.today || new Date().toISOString().slice(0, 10),
      });
      const fileName = planImageFileName(item.plan.name);
      const url = URL.createObjectURL(blob);
      setCopied(false);
      setSheet((current) => {
        if (current) URL.revokeObjectURL(current.url);
        return { url, blob, fileName };
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se ha podido crear la imagen.');
    } finally {
      setMakingId(null);
    }
  };

  const copySheet = async () => {
    if (!sheet) return;
    setError('');
    window.focus();
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': sheet.blob })]);
      setCopied(true);
      return;
    } catch {
      const image = document.querySelector<HTMLImageElement>('img[alt="Plan completo"]');
      if (image) {
        const range = document.createRange();
        range.selectNode(image);
        const selection = window.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
        const copiedImage = document.execCommand('copy');
        selection?.removeAllRanges();
        if (copiedImage) {
          setCopied(true);
          return;
        }
      }
      setError('No se ha podido copiar la imagen.');
    }
  };

  const saveSheet = () => {
    if (!sheet) return;
    const link = document.createElement('a');
    link.href = sheet.url;
    link.download = sheet.fileName;
    link.click();
  };

  if (plan?.kind === 'gastos') {
    return (
      <div ref={rootRef} className={embedded ? 'space-y-4' : 'mx-auto max-w-3xl space-y-4'}>
        {error && <p className="rounded-2xl bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{error}</p>}
        <TripPlan plan={plan} split={current?.split} userId={userId} onBack={() => setSelected(null)} onChanged={load} />
      </div>
    );
  }

  return (
    <div ref={rootRef} className={embedded ? 'space-y-4' : 'mx-auto max-w-3xl space-y-4'}>
      {!embedded && !plan && (
        <div className="sticky -top-2 z-20 -mx-4 flex min-h-12 items-center justify-between gap-2 bg-[var(--app-bg)] px-4 py-1 md:-mx-8 md:px-8">
          <h1 className="min-w-0 truncate text-[clamp(22px,6.2vw,28px)] font-semibold tracking-tight">Planes</h1>
          <div className="flex shrink-0 items-center gap-1">
            <button type="button" onClick={() => setPlanning(true)} className="inline-flex min-h-9 items-center rounded-full px-3 text-sm font-semibold text-slate-700 ring-1 ring-inset ring-slate-200 active:bg-slate-100 dark:text-slate-200 dark:ring-white/15 dark:active:bg-white/10">Objetivos</button>
            {actions}
          </div>
        </div>
      )}
      {planning && <PlanningSheet onClose={() => { setPlanning(false); void load(); }} />}
      {plan && (
        <div className="sticky -top-2 z-30 -mt-2 mx-[calc(50%-50vw)] bg-[var(--app-bg)] px-3 pb-4 pt-4 sm:px-4 md:px-8">
          <div aria-hidden className="pointer-events-none absolute inset-x-0 top-full h-8 bg-gradient-to-b from-[var(--app-bg)] to-transparent" />
          <div className="relative mx-auto max-w-3xl">
            <div className="mb-3 grid grid-cols-[2rem_1fr_auto] items-center gap-3">
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="grid h-8 w-8 place-items-center rounded-full bg-slate-900/[0.05] text-slate-600 transition-transform active:scale-95 dark:bg-white/10 dark:text-slate-200"
                aria-label="Todos los planes"
              >
                <ChevronLeft size={17} />
              </button>
              <div className="min-w-0 text-center">
                <span className="flex min-w-0 items-center justify-center gap-1.5">
                  <BalanceBadge />
                  <p data-flip-to="name" className="truncate text-[15px] font-semibold tracking-tight">{plan.name}</p>
                </span>
                <p className="truncate text-[11px] font-semibold text-slate-400">{kindLabel(plan)}{linked[0] ? ` · ${linked[0].name}` : ''}</p>
              </div>
              <span className="justify-self-end rounded-full bg-slate-900/[0.05] px-2.5 py-1 text-[11px] font-semibold tabular-nums text-slate-500 dark:bg-white/10 dark:text-slate-300">
                {tandas ? `${(tandas.buys || []).filter((buy) => buy.done).length}/${(tandas.buys || []).length}` : wholeEur(plan.targetAmount)}
              </span>
            </div>
            {tandas ? (
              <TandasHeader
                plan={tandas}
                outcome={tandasOutcome}
                loading={!coins.holdings.length}
                beat={beat}
                moments={moments}
                open={coinsOpen}
                onToggle={() => setCoinsOpen((value) => !value)}
                onPick={(id) => setTandaFocus({ id, at: Date.now() })}
              />
            ) : (
              <HeroCard>
                <div className="flex items-end justify-between gap-3">
                  <p data-flip-to="value" className="text-[2rem] font-semibold leading-none tabular-nums tracking-[-0.03em] text-slate-900 dark:text-white"><SoftEur value={shownBalance} /></p>
                  {finished ? (
                    <span className="inline-flex items-center gap-1 text-[12px] font-bold text-[#16c784]"><Check size={13} strokeWidth={3} /> Completado</span>
                  ) : (
                    <PlanCorner balance={shownBalance} target={plan.targetAmount} delta={null} beat={beat} />
                  )}
                </div>
                <HeroBar share={barWidth(shownBalance, plan.targetAmount)} tone={finished ? 'up' : 'flat'} />
                <div className="mt-2.5 flex items-baseline justify-between gap-3 text-[12px] font-medium tabular-nums text-slate-400">
                  <span className="min-w-0 truncate">
                    {finished ? `Completado el ${shortDay(finished.day)}` : arrival ? <span className={arrival.className}>{arrival.text.replace('Llegas el', 'Previsto para el')}</span> : jointLine(forecast, linked[0]) || `Meta ${wholeEur(plan.targetAmount)}`}
                  </span>
                  {/* M06.5 (E): lo que falta, junto a la meta. La fecha de la izquierda es una previsión y se dice como tal. */}
                  <span className="shrink-0">{!finished && plan.targetAmount > shownBalance ? `Faltan ${wholeEur(plan.targetAmount - shownBalance)} de ${wholeEur(plan.targetAmount)}` : `de ${wholeEur(plan.targetAmount)}`}</span>
                </div>
              </HeroCard>
            )}
          </div>
        </div>
      )}
      {plan && plan.kind === 'liquidez' && !tandas && (
        <div className="flex justify-end px-1">
          <PlanTrial id={docId(plan)} target={plan.targetAmount} arrival={forecast?.estimatedDate ?? null} />
        </div>
      )}
      {error && <p className="rounded-2xl bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{error}</p>}
      {!ready && !plan && <PlanBones />}
      {ready && !selected && rows.length > 0 && (
        // M06.5: pestañas de texto con raya, como «General / Cartera» del Resumen, en vez de la pastilla ancha.
        <div id="plan-filter" role="tablist" aria-label="Filtrar planes" className="flex items-center gap-4 border-b border-slate-200/70 min-[360px]:gap-6 dark:border-white/10">
          {FILTERS.map((option) => {
            const count = option.id === 'all' ? rows.length : rows.filter((row) => (option.id === 'over') === row.over).length;
            const on = filter === option.id;
            return (
              <button
                key={option.id}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => pickFilter(option.id)}
                className={cn('relative -mb-px flex items-baseline gap-1.5 whitespace-nowrap pb-2.5 pt-1 text-[14px] font-semibold transition-colors min-[360px]:text-[15px]', on ? 'text-slate-950 dark:text-white' : 'text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300')}
              >
                {option.label}
                <span className={cn('text-[12px] font-medium tabular-nums', on ? 'text-slate-400 dark:text-slate-500' : 'text-slate-300 dark:text-slate-600')}>{count}</span>
                <span aria-hidden className={cn('absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-slate-950 transition-opacity dark:bg-white', on ? 'opacity-100' : 'opacity-0')} />
              </button>
            );
          })}
        </div>
      )}
      {ready && !selected && (
        <div className="divide-y divide-slate-100 dark:divide-white/[0.08]">
          {listed.length === 0 && rows.length > 0 && (
            <p className="col-span-full px-1 py-2 text-sm font-medium text-slate-400">
              {filter === 'over' ? 'Todavía no hay planes terminados.' : 'No hay planes en marcha.'}
            </p>
          )}
          {[...listed].sort((a, b) => Number(a.over) - Number(b.over) || Number(Boolean(a.done)) - Number(Boolean(b.done))).map(({ item, opening, done, shown }) => {
            const id = docId(item.plan);
            if (item.plan.kind === 'gastos') {
              return (
                <div
                  key={id}
                  onPointerDown={(event) => {
                    if ((event.target as HTMLElement).closest('[data-menu]')) return;
                    holdCard(id, event);
                  }}
                  onContextMenu={(event) => {
                    event.preventDefault();
                    setCardMenu({ id, ...placeMenu(event.clientX, event.clientY), confirm: false });
                  }}
                  onClick={(event) => {
                    if (suppressCard.current) {
                      suppressCard.current = false;
                      return;
                    }
                    captureFlip(event.currentTarget);
                    setSelected(id);
                  }}
                  className={cn('hold-target -mx-2 cursor-pointer rounded-2xl px-2 py-4 text-left transition-colors duration-150 active:bg-slate-50 dark:active:bg-white/[0.04]', rise && 'plan-rise')}
                >
                  <TripFace
                    plan={item.plan}
                    split={item.split}
                    onMenu={(rect) => setCardMenu({ id, ...placeMenu(rect.left + rect.width / 2, rect.top), confirm: false })}
                    userId={userId}
                    dense={listed.filter((row) => row.item.plan.kind === 'gastos').length >= 3}
                  />
                </div>
              );
            }
            const balance = done ? done.balance : item.forecast.today ? balanceAsOf(item.forecast.months || [], item.forecast.today, opening) : opening;
            const site = accounts.find((account) => (item.plan.linkedAccountIds || []).map(String).includes(String(account._id)) && !account.archived);
            const pace = surprisePace(item.plan);
            const delta = item.plan.kind === 'inversion' ? pace.ahead - pace.behind : null;
            const outcome = isTandas(item.plan) ? planOutcome(shown, coins.holdings) : null;
            if (isTandas(item.plan)) {
              return (
                <div
                  key={id}
                  onPointerDown={(event) => {
                    if ((event.target as HTMLElement).closest('[data-menu]')) return;
                    holdCard(id, event);
                  }}
                  onContextMenu={(event) => {
                    event.preventDefault();
                    setCardMenu({ id, ...placeMenu(event.clientX, event.clientY), confirm: false });
                  }}
                  onClick={(event) => {
                    if (suppressCard.current) {
                      suppressCard.current = false;
                      return;
                    }
                    captureFlip(event.currentTarget);
                    setSelected(id);
                  }}
                  className={cn('hold-target -mx-2 cursor-pointer rounded-2xl px-2 py-4 text-left transition-colors duration-150 active:bg-slate-50 dark:active:bg-white/[0.04]', rise && 'plan-rise')}
                >
                  <span className="flex items-start justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-2">
                      <PlanIcon plan={item.plan} tandas />
                      <span data-flip="name" className="min-w-0 truncate text-[15px] font-semibold">{item.plan.name}</span>
                      <button
                        type="button"
                        data-menu
                        aria-label="Editar o eliminar"
                        onPointerDown={(event) => event.stopPropagation()}
                        onClick={(event) => {
                          event.stopPropagation();
                          const rect = event.currentTarget.getBoundingClientRect();
                          setCardMenu({ id, ...placeMenu(rect.left + rect.width / 2, rect.top), confirm: false });
                        }}
                        className="tap-wide grid h-7 w-7 shrink-0 place-items-center rounded-full text-slate-400"
                      >
                        <MoreHorizontal size={15} />
                      </button>
                    </span>
                    <OutcomeCorner outcome={outcome} fill={deployedShare(shown, outcome)} beat={beat} />
                  </span>
                  <span className="mt-2 block text-[11px] font-semibold text-slate-400">{kindLabel(item.plan)}{site ? ` · ${site.name}` : ''}</span>
                  <span data-flip="value" className="mt-3 block whitespace-nowrap text-[1.65rem] font-semibold leading-none tabular-nums tracking-tight">{outcome ? <SoftEur value={outcome.value} whole /> : '—'}</span>
                  <OutcomeBar share={deployedShare(shown, outcome)} up={(outcome?.result ?? 0) >= 0} className="mt-4" />
                  <span className="mt-2 block text-[13px] font-medium text-slate-400">{tandasLine(shown, outcome)}</span>
                </div>
              );
            }
            return (
              <div
                key={id}
                onPointerDown={(event) => {
                  if ((event.target as HTMLElement).closest('[data-menu]')) return;
                  holdCard(id, event);
                }}
                onContextMenu={(event) => {
                  event.preventDefault();
                  setCardMenu({ id, ...placeMenu(event.clientX, event.clientY), confirm: false });
                }}
                onClick={(event) => {
                  if (suppressCard.current) {
                    suppressCard.current = false;
                    return;
                  }
                  captureFlip(event.currentTarget);
                  setSelected(id);
                }}
                className={cn('hold-target -mx-2 cursor-pointer rounded-2xl px-2 py-4 text-left transition-colors duration-150 active:bg-slate-50 dark:active:bg-white/[0.04]', rise && 'plan-rise')}
              >
                <span className="flex items-start justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-2">
                    <PlanIcon plan={item.plan} />
                    <span data-flip="name" className="min-w-0 truncate text-[15px] font-semibold">{item.plan.name}</span>
                    <button
                      type="button"
                      data-menu
                      aria-label="Editar o eliminar"
                      onPointerDown={(event) => event.stopPropagation()}
                      onClick={(event) => {
                        event.stopPropagation();
                        const rect = event.currentTarget.getBoundingClientRect();
                        setCardMenu({ id, ...placeMenu(rect.left + rect.width / 2, rect.top), confirm: false });
                      }}
                      className="tap-wide grid h-7 w-7 shrink-0 place-items-center rounded-full text-slate-400"
                    >
                      <MoreHorizontal size={15} />
                    </button>
                  </span>
                  {done ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#16c784]/12 px-2 py-0.5 text-[11px] font-black text-[#16c784]">
                      <Check size={12} strokeWidth={3} /> Completado
                    </span>
                  ) : (
                    <PlanCorner balance={balance} target={item.plan.targetAmount} delta={delta} beat={beat} />
                  )}
                </span>
                <span className="mt-2 block text-[11px] font-semibold text-slate-400">{kindLabel(item.plan)}{site ? ` · ${site.name}` : ''}{!done && item.plan.monthlySavings > 0 ? ` · ${formatEur(item.plan.monthlySavings)} al mes` : ''}</span>
                <span data-flip="value" className="mt-3 block whitespace-nowrap text-[1.65rem] font-semibold leading-none tabular-nums tracking-tight"><SoftEur value={balance} /></span>
                {jointLine(item.forecast, site) && <span className="mt-2 block text-[12px] font-medium leading-snug text-slate-400">{jointLine(item.forecast, site)}</span>}
                <span data-flip="bar" className="mt-4 block h-0.5 overflow-hidden rounded-full bg-slate-200/80 dark:bg-white/10">
                  <span className={cn('block h-full rounded-full transition-[width] duration-700', done ? 'bg-[#16c784]' : 'bg-slate-900 dark:bg-white')} style={{ width: `${barWidth(balance, item.plan.targetAmount)}%` }} />
                </span>
                {/* M06.5 (C.2): lo que falta y cuándo se llega, sin entrar. La fecha es la previsión del servidor y se dice como tal. */}
                {(() => {
                  const target = item.plan.targetAmount;
                  const left = target > 0 ? Math.max(0, Math.round((target - balance) * 100) / 100) : 0;
                  const arrival = done ? null : arrivalNote(item.forecast.estimatedDate, item.plan.targetDate);
                  return (
                    <span className="mt-2 flex items-baseline justify-between gap-3 text-[13px] font-medium text-slate-400">
                      <span className="min-w-0 truncate">
                        {done ? `Llegó el ${shortDay(done.day)}` : target > 0 ? (left > 0 ? `Faltan ${formatEur(left)} de ${formatEur(target)}` : `Objetivo ${formatEur(target)} alcanzado`) : 'Sin objetivo'}
                      </span>
                      {arrival && <span className={cn('shrink-0 text-[12px]', arrival.className)}>{arrival.text.replace('Llegas el', 'Previsto')}</span>}
                    </span>
                  );
                })()}
              </div>
            );
          })}
          <button
            type="button"
            onClick={() => { setEditing(null); setDraft(blank()); }}
            className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-2xl px-2 py-3.5 text-left text-[#55657c] transition-colors hover:text-slate-700 active:bg-slate-50 dark:text-slate-400 dark:hover:text-slate-200 dark:active:bg-white/[0.04]"
          >
            <span className="grid h-[38px] w-[38px] shrink-0 place-items-center rounded-full bg-slate-100 dark:bg-white/[0.08]"><Plus size={16} /></span>
            <span className="text-[15px] font-semibold">Nuevo plan</span>
          </button>
        </div>
      )}
      {cardMenu && (
        <HoldMenu top={cardMenu.top} left={cardMenu.left} onClose={() => setCardMenu(null)}>
          {menuPlan && menuPlan.plan.kind !== 'gastos' && (
            <>
              <button
                type="button"
                onClick={() => {
                  const item = menuPlan;
                  const place = accounts.find((account) => (item.plan.linkedAccountIds || []).map(String).includes(String(account._id)) && !account.archived);
                  setCardMenu(null);
                  copyPlan(item, place?.name);
                }}
                className={cn(holdItemClass, 'text-slate-800 dark:text-slate-100')}
              >
                <Copy size={14} /> Texto
              </button>
              <button
                type="button"
                disabled={makingId === cardMenu.id}
                onClick={() => {
                  const item = menuPlan;
                  setCardMenu(null);
                  void makeImage(item);
                }}
                className={cn(holdItemClass, 'text-slate-800 dark:text-slate-100 disabled:opacity-50')}
              >
                <ImageIcon size={14} /> {makingId === cardMenu.id ? 'Creando…' : 'Imagen'}
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => {
              const item = items.find((entry) => docId(entry.plan) === cardMenu.id);
              setCardMenu(null);
              if (!item) return;
              if (item.plan.kind === 'gastos') {
                setSelected(cardMenu.id);
                return;
              }
              setEditing(cardMenu.id);
              setDraft(fromPlan(item.plan));
            }}
            className={cn(holdItemClass, 'text-slate-800 dark:text-slate-100')}
          >
            <Pencil size={14} /> Editar
          </button>
          {(menuPlan?.plan.kind === 'gastos' || String(menuPlan?.plan.userId || '') === userId) && (
            <button
              type="button"
              onClick={() => { if (cardMenu.confirm) void removeCard(cardMenu.id); else setCardMenu({ ...cardMenu, confirm: true }); }}
              className={cn(holdItemClass, 'text-[#ea3943]')}
            >
              <Trash2 size={14} /> {cardMenu.confirm ? 'Confirmar' : menuPlan?.plan.kind === 'gastos' ? 'Salir' : 'Eliminar'}
            </button>
          )}
        </HoldMenu>
      )}
      {tandas && (
        <InvestPlan plan={tandas} invest={tandasInvest} serverReady={Boolean(current?.invest)} coins={coins} focus={tandaFocus} showCoins={coinsOpen} onChanged={load} />
      )}
      {plan && forecast && !isTandas(plan) && (
        <article className="rounded-[28px] bg-white p-4 ring-1 ring-slate-200/70 dark:bg-slate-900 dark:ring-white/10 sm:p-5">
          <div>
            <h3 className="text-base font-semibold tracking-tight">{planTitle(plan)}</h3>
              <p className="mt-1 text-[13px] font-medium text-slate-400">
                {(plan.salary || 0) > 0 && <span>Nómina {formatEur(plan.salary)}{payday ? ` · ${payday.name}` : ''}. </span>}
                Apartas {formatEur(plan.monthlySavings)} el día {plan.savingsDay || Number(plan.startDate.slice(8, 10))}
                {spends.length > 0 && <span> · {spends.join(' · ')}</span>}
              </p>
              {shift && <p className="mt-2 text-[13px] font-medium text-slate-700 dark:text-slate-200">{shift}</p>}
          </div>
          <div className="mt-5 space-y-5">
            {shownMonths.map((month) => {
              const expected = forecast.series?.find((item) => item.month === month.month)?.withExpected;
              const dropping = drag != null && drag.over === month.month && drag.line.day?.slice(0, 7) !== month.month;
              const todayMonth = (forecast.today || '').slice(0, 7);
              const hasSpend = month.lines.some((line) => line.tone === 'out' && line.amount != null);
              const open = monthOpen[month.month] ?? (month.month >= todayMonth || hasSpend);
              const gap = month.month === (forecast.estimatedDate || '').slice(0, 7) ? monthShortfall(forecast.series || [], month.month, plan.targetAmount) : null;
              const shown = open || dropping;
              return (
              <section
                key={month.month}
                data-drop-month={month.month}
                className={cn('rounded-2xl transition-all duration-200', dropping && 'bg-slate-100 ring-2 ring-slate-900/15 dark:bg-white/10 dark:ring-white/25')}
              >
                <button
                  type="button"
                  onClick={() => setMonthOpen((prev) => ({ ...prev, [month.month]: !shown }))}
                  className="mb-2 flex w-full items-baseline justify-between gap-3 px-1 text-left"
                >
                  <h4 className="text-sm font-semibold">{month.title}</h4>
                  {dropping ? <span className="text-[11px] font-semibold text-slate-900 dark:text-white">Soltar aquí</span> : <span className="text-[11px] font-semibold text-slate-400">{gap != null ? `Solo hace falta ${formatEur(gap)} para llegar` : shown && expected != null ? `Cierre previsto ${formatEur(expected)}` : 'Ver el mes'}</span>}
                </button>
                {shown && <div className="divide-y divide-slate-100 dark:divide-white/10">
                  {month.lines.filter((line) => gap == null || line.tone === 'in' || line.tone === 'out').map((line, index) => (
                    <PlanLine
                      key={line.markKey || `${month.month}-${line.label}`}
                      line={line}
                      index={index}
                      lifted={drag?.line.markKey === line.markKey}
                      today={forecast.today}
                      ahead={lookingAhead}
                      until={lookingAhead ? previewDay || undefined : undefined}
                      onMark={() => { if (line.absorbed || !line.markKey) return; void mark(line.markKey, line.paid === true); }}
                      onOpenMenu={openMenu}
                      onDragStart={onDragStart}
                      onDragMove={onDragMove}
                      onDragEnd={onDragEnd}
                      image={plan ? eventImage(plan, line) : ''}
                    />
                  ))}
                  {gap != null && (
                    <p className="border-t border-slate-200/70 px-3 py-2.5 text-sm font-semibold text-slate-700 dark:border-white/10 dark:text-slate-200">Solo hace falta {formatEur(gap)} para llegar</p>
                  )}
                  {dropping && <p className="border-t border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 dark:border-white/10 dark:text-white">Soltar en {month.title}</p>}
                  <button
                    type="button"
                    onClick={() => { setError(''); setExtra({ month: month.month, name: '', amount: '', date: dayInMonth(month.month, forecast.today || month.month + '-15'), direction: 'out', image: '' }); }}
                    className="flex w-full items-center gap-2 border-t border-slate-200/70 px-3 py-2.5 text-sm font-semibold text-slate-500 transition-colors hover:text-slate-800 dark:border-white/10"
                  >
                    <Plus size={15} /> Añadir extra
                  </button>
                </div>}
              </section>
              );
            })}
          </div>
          {drag && createPortal(
            <div
              className="pointer-events-none fixed z-[70] flex w-52 -translate-x-1/2 -translate-y-1/2 items-center gap-2 rounded-xl bg-white px-2.5 py-2 text-[13px] shadow-lg ring-2 ring-slate-900/20 dark:bg-slate-900 dark:ring-white/30"
              style={{ left: drag.x, top: drag.y }}
            >
              <LineIcon label={drag.line.label} image={plan ? eventImage(plan, drag.line) : ''} />
              <span className="min-w-0 flex-1 truncate font-semibold">{drag.line.label}</span>
              {drag.line.amount != null && <span className={cn('shrink-0 font-black tabular-nums', lineClass(drag.line))}>{formatSignedEur(drag.line.amount)}</span>}
            </div>,
            document.body,
          )}
        </article>
      )}
      {keepAsk && (
        <Overlay onClose={() => setKeepAsk(null)}>
          <div className={cn(modalPanelClass, 'max-w-md')} onClick={(event) => event.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between gap-4">
              <h3 className="text-[17px] font-semibold">¿Lo guardas?</h3>
              <ModalClose onClose={() => setKeepAsk(null)} />
            </div>
            <p className="mt-2 text-sm font-medium text-slate-500">Un reloj, un PC o un anillo se quedan. Una cena no.</p>
            <div className="mt-4 grid gap-2">
              <Button onClick={() => void keepExtra()}>Guardarlo en extras</Button>
              <Button variant="secondary" onClick={() => setKeepAsk(null)}>No, era un gasto</Button>
            </div>
          </div>
        </Overlay>
      )}
      {textSheet && (
        <Overlay onClose={() => setTextSheet(null)}>
          <motion.div
            role="dialog"
            aria-labelledby="plan-text-title"
            className={cn(modalPanelClass, 'flex max-w-sm flex-col')}
            onClick={(event) => event.stopPropagation()}
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ ...softSpring, opacity: { duration: 0.18 } }}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 id="plan-text-title" className="truncate text-[17px] font-black tracking-tight">{textSheet.name}</h3>
                {textSheet.subtitle && <p className="mt-0.5 text-[12px] font-semibold text-slate-400">{textSheet.subtitle}</p>}
              </div>
              <ModalClose onClose={() => setTextSheet(null)} />
            </div>
            <div className="mt-4 grid grid-cols-2 items-end gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{textSheet.todayLabel}</p>
                <p className="mt-0.5 text-[22px] font-black tabular-nums leading-none tracking-tight">{textSheet.today}</p>
              </div>
              {textSheet.meta && (
                <div className="text-right">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Meta</p>
                  <p className="mt-0.5 text-[22px] font-black tabular-nums leading-none tracking-tight text-slate-400">{textSheet.meta}</p>
                </div>
              )}
            </div>
            {textSheet.meta && (
              <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-slate-900/10 dark:bg-white/15">
                <div className="h-full rounded-full bg-slate-900/80 dark:bg-white" style={{ width: `${textSheet.share}%` }} />
              </div>
            )}
            {textSheet.arrival && <p className={cn('mt-2 text-[13px] font-semibold', textSheet.arrival.className)}>{textSheet.arrival.text}</p>}
            {textSheet.notes.length > 0 && <p className="mt-2 text-[13px] font-medium text-slate-500">{textSheet.notes.join(' · ')}</p>}
            <div className="mt-4 max-h-[38dvh] space-y-4 overflow-y-auto rounded-2xl bg-slate-50/90 px-3 py-3 dark:bg-white/[0.04]">
              {textSheet.months.map((month) => (
                <section key={month.title}>
                  <h4 className="text-[11px] font-black uppercase tracking-wide text-slate-400">{month.title}</h4>
                  <div className="mt-1">
                    {month.rows.map((row, index) => (
                      <div key={`${month.title}-${index}`} className="flex items-baseline justify-between gap-3 border-t border-slate-200/70 py-1.5 first:border-t-0 dark:border-white/10">
                        <span className="flex min-w-0 items-center gap-1.5 text-[13px] font-medium text-slate-700 dark:text-slate-200">
                          {row.paid && <Check size={12} strokeWidth={3} className="shrink-0 text-[#16c784]" />}
                          <span className="truncate">{row.label}</span>
                        </span>
                        <span className={cn('shrink-0 text-[13px] font-semibold tabular-nums', row.up ? flowIn : flowOut)}>{row.amount}</span>
                      </div>
                    ))}
                  </div>
                  {month.close && <p className="mt-1 text-right text-[11px] font-semibold text-slate-400">Queda {month.close}</p>}
                </section>
              ))}
            </div>
            <textarea id="plan-text" readOnly tabIndex={-1} value={textSheet.text} className="pointer-events-none absolute h-px w-px opacity-0" />
            {error && <p className="mt-3 text-sm font-medium text-rose-600">{error}</p>}
            <Button className={cn('mt-4 w-full', copiedPlan && 'bg-[#16c784] shadow-none hover:bg-[#16c784]')} onClick={() => void copySheetText()}>
              {copiedPlan ? <Check size={16} /> : <Copy size={16} />} {copiedPlan ? 'Copiado' : 'Copiar'}
            </Button>
            <p className="mt-2 text-center text-[12px] font-medium text-slate-400">Se pega tal cual en WhatsApp.</p>
          </motion.div>
        </Overlay>
      )}
      {sheet && (
        <Overlay onClose={closeSheet}>
          <div className={cn(modalPanelClass, 'flex max-w-md flex-col')} onClick={(event) => event.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between gap-4">
              <h3 className="text-[17px] font-semibold">Imagen del plan</h3>
              <ModalClose onClose={closeSheet} />
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto rounded-2xl bg-[#f2f2f7]">
              <img src={sheet.url} alt="Plan completo" className="w-full" />
            </div>
            <p className="mt-3 text-xs font-medium text-slate-500">Es el plan entero en un solo archivo, aunque quede muy largo. Cópiala para pegarla donde quieras, o guárdala.</p>
            <div className="mt-3 flex gap-2">
              <Button className="flex-1" variant="outline" onClick={() => void copySheet()}>{copied ? 'Copiada' : 'Copiar'}</Button>
              <Button className="flex-1" onClick={saveSheet}>Guardar</Button>
            </div>
          </div>
        </Overlay>
      )}
      {draft && (
        <PlanDraft
          draft={draft}
          setDraft={setDraft}
          accounts={accounts}
          editing={editing != null}
          error={error}
          dirty={draftDirty}
          onSave={save}
          onClose={() => { setDraft(null); setEditing(null); }}
        />
      )}
      {extra && (
        <Overlay onClose={() => setExtra(null)} dirty={extraDirty} busy={extraBusy}>
          <div className={cn(modalPanelClass, 'max-w-md')} onClick={(event) => event.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between gap-4">
              <h3 className="text-[17px] font-semibold">Añadir extra</h3>
              <ModalClose onClose={() => setExtra(null)} />
            </div>
            <div className="grid gap-3">
              <Input label="Qué es" value={extra.name} onChange={(event) => setExtra({ ...extra, name: event.target.value })} />
              <OriginPicker name={extra.name} image={extra.image} onImage={(image) => setExtra({ ...extra, image })} />
              <div className="grid grid-cols-2 gap-2">
                <Input label="Importe" type="number" min="0" step="any" value={extra.amount} onChange={(event) => setExtra({ ...extra, amount: event.target.value })} />
                <Input label="Fecha" type="date" min={`${extra.month}-01`} max={monthEnd(extra.month)} value={extra.date} onChange={(event) => setExtra({ ...extra, date: event.target.value })} />
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={() => setExtra({ ...extra, direction: 'out' })} className={cn('flex-1 rounded-full border py-2 text-sm font-semibold transition-colors', extra.direction === 'out' ? 'border-[color:var(--flow-out)] text-[color:var(--flow-out)]' : 'border-slate-200 text-slate-400')}>Sale</button>
                <button type="button" onClick={() => setExtra({ ...extra, direction: 'in' })} className={cn('flex-1 rounded-full border py-2 text-sm font-semibold transition-colors', extra.direction === 'in' ? 'border-[color:var(--flow-in)] text-[color:var(--flow-in)]' : 'border-slate-200 text-slate-400')}>Entra</button>
              </div>
              {error && <p className="text-sm font-medium text-rose-600">{error}</p>}
              <Button onClick={() => void runExtra(addExtra)} disabled={extraBusy}>{extraBusy ? 'Añadiendo…' : 'Añadir'}</Button>
            </div>
          </div>
        </Overlay>
      )}
      {editor && (
        <Overlay onClose={() => setEditor(null)} dirty={editorDirty} busy={editorBusy}>
          <div className={cn(modalPanelClass, 'max-w-md')} onClick={(event) => event.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between gap-4">
              <h3 className="text-[17px] font-semibold">{editor.name || 'Apunte'}</h3>
              <ModalClose onClose={() => setEditor(null)} />
            </div>
            <div className="grid gap-3">
              <Input label="Nombre" value={editor.name} onChange={(event) => setEditor({ ...editor, name: event.target.value })} />
              <OriginPicker name={editor.name} image={editor.image} onImage={(editor.kind === 'expense' || editor.kind === 'income') ? (image) => setEditor({ ...editor, image }) : undefined} />
              <Input label="Importe" type="number" min="0" step="any" value={editor.amount} onChange={(event) => setEditor({ ...editor, amount: event.target.value })} />
              {(editor.kind === 'expense' || editor.kind === 'income') && (
                <Input label="Fecha" type="date" value={editor.date} onChange={(event) => setEditor({ ...editor, date: event.target.value })} />
              )}
              {editor.kind === 'recurring' && (
                <Input label="Día del mes" type="number" min="1" max="31" value={editor.dayOfMonth} onChange={(event) => setEditor({ ...editor, dayOfMonth: event.target.value })} />
              )}
              {editor.kind === 'interval' && (
                <Input label="Cada cuántas semanas" type="number" min="1" max="52" value={editor.everyWeeks} onChange={(event) => setEditor({ ...editor, everyWeeks: event.target.value })} />
              )}
              <div className="flex gap-2">
                <Button className="flex-1" onClick={() => void runEditor(() => saveEditor(false))} disabled={editorBusy}>{editorBusy ? 'Guardando…' : 'Guardar'}</Button>
                <Button variant="danger" onClick={() => void runEditor(() => saveEditor(true))} disabled={editorBusy}>Quitar</Button>
              </div>
            </div>
          </div>
        </Overlay>
      )}
    </div>
  );
}

type PlanStep = 'tipo' | 'campo' | 'nombre' | 'cuenta' | 'partida' | 'nomina' | 'aportado' | 'ritmo' | 'meta' | 'fechas' | 'apuntes' | 'compras' | 'avisos';

/**
 * M06.5 (B.1): qué plan es. Cada opción dice para qué sirve y qué va a pedir. Los cuatro «con otras personas» son el
 * mismo reparto de siempre (mismos cálculos y permisos): solo cambian el ejemplo de nombre y la explicación.
 */
type PlanChoice = { kind: Kind; title: string; hint: string; asks: string; icon: LucideIcon; tandas?: boolean; example?: string };
const PLAN_GROUPS: { title: string; note?: string; items: PlanChoice[] }[] = [
  {
    title: 'Para ti',
    items: [
      { kind: 'liquidez', title: 'Ahorrar para una meta', hint: 'Un colchón, un viaje o la entrada de un piso.', asks: 'Cuenta, ritmo, cifra y fecha', icon: PiggyBank },
      { kind: 'patrimonio', title: 'Comprar algo', hint: 'Un reloj, una moto, unos guantes.', asks: 'Qué es, cuánto cuesta y cuándo', icon: ShoppingBag },
      { kind: 'inversion', title: 'Hacer crecer una inversión', hint: 'Cripto, ETF o acciones hasta una cifra.', asks: 'Cuenta, ritmo, cifra y fecha', icon: TrendingUp },
      { kind: 'inversion', title: 'Comprar cripto por tandas', hint: 'Balance vigila el precio y te avisa cuándo comprar.', asks: 'Cuenta, tandas y avisos', icon: Layers, tandas: true },
    ],
  },
  {
    title: 'Con otras personas',
    note: 'Invitas con un enlace. Cada gasto se reparte a partes iguales, por importes o por porcentajes.',
    items: [
      { kind: 'gastos', title: 'Viaje', hint: 'Vuelos, casa y cenas entre los que vais.', asks: 'Nombre y, si quieres, un bote', icon: Plane, example: 'Viaje a Italia' },
      { kind: 'gastos', title: 'Pareja u hogar', hint: 'Alquiler, compra y facturas.', asks: 'Nombre y, si quieres, un bote', icon: Home, example: 'Casa' },
      { kind: 'gastos', title: 'Amigos o grupo', hint: 'Cenas, regalos o un bote común.', asks: 'Nombre y, si quieres, un bote', icon: Users, example: 'Cena del viernes' },
      { kind: 'gastos', title: 'Evento', hint: 'Una boda, un cumpleaños o una despedida.', asks: 'Nombre y, si quieres, un bote', icon: CalendarDays, example: 'Cumple de Sara' },
    ],
  },
];

function planSteps(kind: Kind, linked: boolean, tandas = false): PlanStep[] {
  if (kind === 'inversion' && tandas) return ['tipo', 'nombre', 'cuenta', 'compras', 'avisos'];
  const steps: PlanStep[] = ['tipo'];
  if (kind === 'inversion') steps.push('campo');
  steps.push('nombre');
  if (kind === 'liquidez' || kind === 'inversion') {
    steps.push('cuenta');
    if (!linked) steps.push('partida');
  }
  if (kind === 'liquidez') steps.push('nomina');
  if (kind === 'gastos') {
    steps.push('aportado');
    return steps;
  }
  steps.push('ritmo', 'meta', 'fechas', 'apuntes');
  return steps;
}

function planStepBlock(step: PlanStep, draft: Draft, picked: boolean): string {
  if (step === 'tipo' && !picked) return 'Elige un tipo.';
  if (step === 'nombre' && (draft.kind === 'gastos' || draft.kind === 'patrimonio') && !draft.name.trim()) {
    return draft.kind === 'patrimonio' ? 'Di qué quieres comprar.' : 'Ponle un nombre.';
  }
  if (step === 'ritmo') {
    const day = Number(draft.savingsDay);
    if (!Number.isInteger(day) || day < 1 || day > 31) return 'El día va del 1 al 31.';
  }
  if (step === 'meta' && !(Number(draft.targetAmount) > 0)) return 'Tiene que ser mayor que cero.';
  if (step === 'fechas' && (!draft.startDate || !draft.targetDate)) return 'Faltan las fechas.';
  if (step === 'aportado') {
    const contributed = Number(draft.contributed || 0);
    if (!Number.isFinite(contributed) || contributed < 0) return 'Lo aportado no puede ser negativo.';
  }
  if (step === 'cuenta' && draft.tandas && draft.linkedAccountIds.length === 0) return 'Elige la cuenta donde tienes la cripto.';
  if (step === 'compras' && !draft.buys.some((item) => Number(item.amount) > 0)) return 'Añade al menos una tanda.';
  if (step === 'avisos') {
    const ratio = draft.watch.ratioAbove.replace(',', '.');
    if (ratio && !(Number(ratio) > 0)) return 'La línea ETH/BTC tiene que ser un número.';
  }
  return '';
}

function accountMoney(account: AccountRow): string {
  if (account.currency && account.currency !== 'EUR') {
    return `${amountFormat({ maximumFractionDigits: 2 }).format(account.balance)} ${account.currency}`;
  }
  return formatEur(account.balance);
}

function PlanDraft({
  draft,
  setDraft,
  accounts,
  editing,
  error,
  dirty = false,
  onSave,
  onClose,
}: {
  dirty?: boolean;
  draft: Draft;
  setDraft: (draft: Draft) => void;
  accounts: AccountRow[];
  editing: boolean;
  error: string;
  onSave: () => Promise<void>;
  onClose: () => void;
}) {
  const [stepId, setStepId] = useState<PlanStep>('tipo');
  const [picked, setPicked] = useState(editing);
  const [example, setExample] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const linked = draft.linkedAccountIds.length > 0;
  const steps = picked ? planSteps(draft.kind, linked, draft.tandas) : (['tipo'] as PlanStep[]);
  const index = Math.max(0, steps.indexOf(stepId));
  const step = steps[index] || 'tipo';
  const last = picked && index === steps.length - 1;

  useEffect(() => {
    if (!picked) return;
    const list = planSteps(draft.kind, draft.linkedAccountIds.length > 0, draft.tandas);
    if (!list.includes(stepId)) {
      const afterAccount = list.indexOf('cuenta');
      setStepId(list[afterAccount + 1] || list[list.length - 1]);
    }
  }, [draft.kind, draft.linkedAccountIds.length, draft.tandas, picked, stepId]);

  const chooseKind = (kind: Kind, tandas = false, nameExample = '') => {
    setExample(nameExample);
    setPicked(true);
    setNote('');
    setDraft({
      ...draft,
      kind,
      tandas,
      field: tandas ? 'Cripto' : kind === 'inversion' && ['Cripto', 'ETF', 'Acciones'].includes(draft.field) ? draft.field : kind === 'inversion' ? 'Cripto' : draft.field,
      linkedAccountIds: kind === 'patrimonio' || kind === 'gastos' ? [] : draft.linkedAccountIds.slice(0, 1),
      salary: kind === 'liquidez' ? draft.salary : '',
      buys: tandas && draft.buys.length === 0 ? [{ asset: 'bitcoin', amount: '', date: '', done: false }] : draft.buys,
    });
    setStepId(kind === 'inversion' && !tandas ? 'campo' : 'nombre');
  };

  const setBuy = (row: number, patch: Partial<DraftBuy>) => setDraft({ ...draft, buys: draft.buys.map((item, at) => (at === row ? { ...item, ...patch } : item)) });
  const setZone = (row: number, patch: Partial<DraftWatch['zones'][number]>) => setDraft({ ...draft, watch: { ...draft.watch, zones: draft.watch.zones.map((item, at) => (at === row ? { ...item, ...patch } : item)) } });
  const watchAssets = [...new Set(draft.buys.map((item) => item.asset))];

  const go = (dir: 1 | -1) => {
    const list = planSteps(draft.kind, draft.linkedAccountIds.length > 0, draft.tandas);
    const at = Math.max(0, list.indexOf(step));
    if (dir === 1) {
      const problem = planStepBlock(step, draft, picked);
      if (problem) {
        setNote(problem);
        return;
      }
    }
    setNote('');
    const next = list[at + dir];
    if (next) setStepId(next);
  };

  const finish = async () => {
    const problem = planStepBlock(step, draft, picked);
    if (problem) {
      setNote(problem);
      return;
    }
    if (busy) return;
    setBusy(true);
    try {
      await onSave();
    } finally {
      setBusy(false);
    }
  };

  const question = step === 'tipo' ? 'Qué plan es'
    : step === 'campo' ? 'Qué estás subiendo'
      : step === 'nombre' ? (draft.kind === 'patrimonio' ? 'Qué quieres comprar' : 'Cómo se llama')
        : step === 'cuenta' ? (draft.kind === 'liquidez' ? 'El líquido de' : `${draft.field || 'La inversión'} en`)
          : step === 'partida' ? 'Saldo de partida'
            : step === 'nomina' ? 'Nómina al mes'
              : step === 'aportado' ? 'Cuánto has puesto ya'
                : step === 'ritmo' ? 'Cuánto apartas'
                  : step === 'meta' ? (draft.kind === 'patrimonio' ? 'Cuánto cuesta' : 'A cuánto quieres llegar')
                    : step === 'fechas' ? 'Cuándo'
                      : step === 'compras' ? 'Las tandas'
                        : step === 'avisos' ? 'Cuándo te aviso'
                          : 'Apuntes';

  const hint = step === 'cuenta' ? (draft.tandas ? 'La cuenta donde tienes la cripto. De ahí salen tus medias.' : 'Salen todas las cuentas. Elige una, o ninguna si el plan lleva su propio saldo.')
    : step === 'compras' ? 'Pon fecha a las que ya tienes claras. Sin fecha, esperan a que salte un aviso.'
      : step === 'avisos' ? 'Balance mira el precio cada minuto y te avisa con estas reglas.'
    : step === 'partida' ? 'Lo que ya tienes, sin enlazar una cuenta.'
      : step === 'nomina' ? 'Si no entra, déjalo vacío.'
        : step === 'aportado' ? 'Si todavía nada, déjalo vacío.'
          : step === 'apuntes' ? 'Gastos o ingresos que ya conoces. Puedes dejarlo vacío.'
            : '';

  return (
    <Overlay onClose={onClose} dirty={dirty} busy={busy}>
      <form
        className={cn(modalPanelClass, 'max-w-sm')}
        onClick={(event) => event.stopPropagation()}
        onSubmit={(event) => {
          event.preventDefault();
          if (last) void finish();
          else go(1);
        }}
      >
        <div className="mb-5 flex items-center justify-between gap-3">
          <p className="text-[13px] font-medium text-slate-400">{editing ? 'Editar plan' : 'Nuevo plan'}</p>
          <ModalClose onClose={onClose} />
        </div>
        <h3 className="text-[22px] font-semibold tracking-tight">{question}</h3>
        {hint && <p className="mt-1.5 text-[13px] leading-snug text-slate-400">{hint}</p>}
        {picked && steps.length > 1 && (
          <div className="mt-4 flex items-center gap-1.5" aria-hidden>
            {steps.map((item, dot) => (
              <span key={item} className={cn('h-1 rounded-full', dot === index ? 'w-5 bg-slate-950 dark:bg-white' : dot < index ? 'w-1.5 bg-slate-300 dark:bg-white/40' : 'w-1.5 bg-slate-200 dark:bg-white/15')} />
            ))}
          </div>
        )}
        <div className="mt-5">
        {step === 'tipo' && (
          <div className="-mx-1 max-h-[min(62dvh,34rem)] space-y-5 overflow-y-auto px-1 pb-1">
            {PLAN_GROUPS.map((group) => (
              <section key={group.title} aria-label={group.title}>
                <h4 className="px-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">{group.title}</h4>
                {group.note && <p className="mt-1 px-1 text-[12px] leading-snug text-slate-400">{group.note}</p>}
                <div className="mt-2 divide-y divide-slate-100 dark:divide-white/[0.08]">
                  {group.items.map((item) => (
                    <button
                      key={item.title}
                      type="button"
                      onClick={() => chooseKind(item.kind, item.tandas === true, item.example || '')}
                      className="flex w-full items-center gap-3 rounded-xl px-1 py-3 text-left transition-colors active:bg-slate-50 dark:active:bg-white/[0.04]"
                    >
                      <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-700 dark:bg-white/[0.08] dark:text-slate-200"><item.icon size={17} strokeWidth={1.8} /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[15px] font-semibold text-slate-900 dark:text-slate-100">{item.title}</span>
                        <span className="mt-0.5 block text-[12px] leading-snug text-slate-500 dark:text-slate-400">{item.hint}</span>
                        <span className="mt-0.5 block text-[11px] leading-snug text-slate-400 dark:text-slate-500">Te pide: {item.asks.charAt(0).toLowerCase() + item.asks.slice(1)}</span>
                      </span>
                      <ChevronRight size={16} className="shrink-0 text-slate-300 dark:text-slate-600" />
                    </button>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
        {step === 'campo' && (
          <div className="divide-y divide-slate-200/80 overflow-hidden rounded-2xl border border-slate-200/70 bg-white/80 dark:divide-white/10 dark:border-white/10 dark:bg-white/[0.04]">
            {['Cripto', 'ETF', 'Acciones'].map((field) => (
              <button
                key={field}
                type="button"
                onClick={() => { setNote(''); setDraft({ ...draft, field }); setStepId('nombre'); }}
                className="flex w-full items-center gap-3 px-3.5 py-3 text-left text-sm font-semibold text-slate-800 hover:bg-slate-50 dark:text-slate-100 dark:hover:bg-white/5"
              >
                <span className="min-w-0 flex-1">{field}</span>
                <ChevronRight size={16} className="shrink-0 text-slate-300" />
              </button>
            ))}
          </div>
        )}
        {step === 'nombre' && (
          <Input value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder={draft.kind === 'gastos' ? (example || 'Cena') : draft.kind === 'patrimonio' ? 'Guantes' : draft.tandas ? 'Inversión cripto' : 'Plan 10k'} autoFocus />
        )}
        {step === 'compras' && (
          <div className="grid max-h-72 gap-2 overflow-y-auto">
            {draft.buys.map((item, row) => (
              <div key={item.id || `b-${row}`} className={cn('grid grid-cols-[1fr_5.5rem] gap-2 rounded-2xl border border-slate-200/70 p-2.5 dark:border-white/10', item.done && 'opacity-60')}>
                <select value={item.asset} onChange={(event) => setBuy(row, { asset: event.target.value })} className="h-10 rounded-xl border border-slate-200 bg-white px-2.5 text-sm font-semibold dark:border-white/10 dark:bg-slate-900">
                  {INVEST_ASSETS.map((asset) => <option key={asset.id} value={asset.id}>{asset.name}</option>)}
                </select>
                <Input type="number" min="0" step="any" value={item.amount} onChange={(event) => setBuy(row, { amount: event.target.value })} placeholder="€" />
                <Input type="date" value={item.date} onChange={(event) => setBuy(row, { date: event.target.value })} />
                <button type="button" onClick={() => setDraft({ ...draft, buys: draft.buys.filter((_, at) => at !== row) })} className="text-[12px] font-semibold text-slate-400">Quitar</button>
                <p className="col-span-2 px-1 text-[11px] font-medium text-slate-400">{item.done ? 'Hecha' : item.date ? `El ${shortDay(item.date)}` : 'Cuando salte un aviso'}</p>
              </div>
            ))}
            <button type="button" onClick={() => setDraft({ ...draft, buys: [...draft.buys, { asset: draft.buys[draft.buys.length - 1]?.asset || 'bitcoin', amount: '', date: '', done: false }] })} className="justify-self-start rounded-full border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-500 dark:border-white/10">+ Tanda</button>
          </div>
        )}
        {step === 'avisos' && (
          <div className="grid max-h-72 gap-2 overflow-y-auto">
            <div className="grid grid-cols-2 gap-2">
              <Input label="Si baja (%)" type="number" min="0" step="any" value={draft.watch.dropPct} onChange={(event) => setDraft({ ...draft, watch: { ...draft.watch, dropPct: event.target.value } })} />
              <Input label="Si sube (%)" type="number" min="0" step="any" value={draft.watch.risePct} onChange={(event) => setDraft({ ...draft, watch: { ...draft.watch, risePct: event.target.value } })} />
            </div>
            {draft.watch.zones.map((zone, row) => (
              <div key={`z-${row}`} className="grid grid-cols-[1fr_6.5rem_auto] items-end gap-2">
                <select value={zone.asset} onChange={(event) => setZone(row, { asset: event.target.value })} className="h-10 rounded-xl border border-slate-200 bg-white px-2.5 text-sm font-semibold dark:border-white/10 dark:bg-slate-900">
                  {INVEST_ASSETS.map((asset) => <option key={asset.id} value={asset.id}>{asset.name}</option>)}
                </select>
                <Input type="number" min="0" step="any" value={zone.belowEur} onChange={(event) => setZone(row, { belowEur: event.target.value })} placeholder="Baja de €" />
                <button type="button" onClick={() => setDraft({ ...draft, watch: { ...draft.watch, zones: draft.watch.zones.filter((_, at) => at !== row) } })} className="h-10 px-1 text-[12px] font-semibold text-slate-400">Quitar</button>
              </div>
            ))}
            <button type="button" onClick={() => setDraft({ ...draft, watch: { ...draft.watch, zones: [...draft.watch.zones, { asset: watchAssets.find((asset) => !draft.watch.zones.some((zone) => zone.asset === asset)) || watchAssets[0] || 'bitcoin', belowEur: '' }] } })} className="justify-self-start rounded-full border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-500 dark:border-white/10">+ Zona de compra</button>
            {watchAssets.includes('bitcoin') && watchAssets.includes('ethereum') && (
              <Input label="Avísame si ETH/BTC pasa de" inputMode="decimal" value={draft.watch.ratioAbove} onChange={(event) => setDraft({ ...draft, watch: { ...draft.watch, ratioAbove: event.target.value } })} placeholder="0,0298" />
            )}
            <p className="px-1 text-[12px] leading-snug text-slate-400">
              El porcentaje se mide desde tu referencia: el precio de hoy, y el de cada compra que marques. También te aviso el día antes y el día de cada tanda.
            </p>
          </div>
        )}
        {step === 'cuenta' && (
          <div className="max-h-64 divide-y divide-slate-200/80 overflow-y-auto rounded-2xl border border-slate-200/70 bg-white/80 dark:divide-white/10 dark:border-white/10 dark:bg-white/[0.04]">
            {planPlaces(accounts).map((account) => {
              const id = String(account._id);
              const on = draft.linkedAccountIds[0] === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setDraft({ ...draft, linkedAccountIds: on ? [] : [id], openingBalance: on ? draft.openingBalance : '' })}
                  className={cn('flex w-full items-center gap-3 px-3.5 py-3 text-left', on && 'bg-slate-100 dark:bg-white/10')}
                >
                  <PlatformLogo name={account.platform || account.name} size={22} />
                  <span className={cn('min-w-0 flex-1 truncate text-sm font-semibold', on ? 'text-slate-950 dark:text-white' : 'text-slate-800 dark:text-slate-100')}>{account.name}</span>
                  <span className="shrink-0 text-[12px] font-medium tabular-nums text-slate-400">{accountMoney(account)}</span>
                  {on && <Check size={15} className="shrink-0 text-slate-950 dark:text-white" />}
                </button>
              );
            })}
            {!draft.tandas && (
              <button
                type="button"
                onClick={() => setDraft({ ...draft, linkedAccountIds: [] })}
                className={cn('flex w-full items-center gap-3 px-3.5 py-3 text-left', draft.linkedAccountIds.length === 0 && 'bg-slate-100 dark:bg-white/10')}
              >
                <span className={cn('min-w-0 flex-1 text-sm font-semibold', draft.linkedAccountIds.length === 0 ? 'text-slate-950 dark:text-white' : 'text-slate-500')}>Sin cuenta</span>
                {draft.linkedAccountIds.length === 0 && <Check size={15} className="shrink-0 text-slate-950 dark:text-white" />}
              </button>
            )}
          </div>
        )}
        {step === 'partida' && (
          <Input type="number" min="0" step="any" value={draft.openingBalance} onChange={(event) => setDraft({ ...draft, openingBalance: event.target.value })} placeholder="0" autoFocus />
        )}
        {step === 'nomina' && (
          <Input type="number" min="0" step="any" value={draft.salary} onChange={(event) => setDraft({ ...draft, salary: event.target.value })} placeholder="Si no entra, vacío" autoFocus />
        )}
        {step === 'aportado' && (
          <Input type="number" min="0" step="any" value={draft.contributed} onChange={(event) => setDraft({ ...draft, contributed: event.target.value })} placeholder="0" autoFocus />
        )}
        {step === 'ritmo' && (
          <div className="grid grid-cols-[1fr_5.5rem] gap-2">
            <Input label="Al mes" type="number" min="0" step="any" value={draft.monthlySavings} onChange={(event) => setDraft({ ...draft, monthlySavings: event.target.value })} />
            <Input label="Día" type="number" min="1" max="31" value={draft.savingsDay} onChange={(event) => setDraft({ ...draft, savingsDay: event.target.value })} />
          </div>
        )}
        {step === 'meta' && (
          <Input type="number" min="0" step="any" value={draft.targetAmount} onChange={(event) => setDraft({ ...draft, targetAmount: event.target.value })} placeholder="10000" autoFocus />
        )}
        {step === 'fechas' && (
          <div className="grid gap-2">
            <Input label="Empieza" type="date" value={draft.startDate} onChange={(event) => setDraft({ ...draft, startDate: event.target.value })} />
            <Input label="Fecha del objetivo" type="date" value={draft.targetDate} onChange={(event) => setDraft({ ...draft, targetDate: event.target.value })} />
          </div>
        )}
        {step === 'apuntes' && (
          <div className="grid max-h-52 gap-2 overflow-y-auto">
            {draft.plannedExpenses.map((item, row) => (
              <ApunteRow key={`e-${row}`} kind="Gasto" name={item.name} amount={item.amount} when={item.date} whenType="date" image={item.image} onName={(name) => patchList(draft, setDraft, 'plannedExpenses', row, { name })} onAmount={(amount) => patchList(draft, setDraft, 'plannedExpenses', row, { amount })} onWhen={(date) => patchList(draft, setDraft, 'plannedExpenses', row, { date })} onImage={(image) => patchList(draft, setDraft, 'plannedExpenses', row, { image })} onRemove={() => setDraft({ ...draft, plannedExpenses: draft.plannedExpenses.filter((_, itemIndex) => itemIndex !== row) })} />
            ))}
            {draft.recurring.map((item, row) => (
              <ApunteRow key={`r-${row}`} kind="Cada mes" name={item.name} amount={item.amount} when={item.dayOfMonth} whenType="day" onName={(name) => patchList(draft, setDraft, 'recurring', row, { name })} onAmount={(amount) => patchList(draft, setDraft, 'recurring', row, { amount })} onWhen={(dayOfMonth) => patchList(draft, setDraft, 'recurring', row, { dayOfMonth })} onRemove={() => setDraft({ ...draft, recurring: draft.recurring.filter((_, itemIndex) => itemIndex !== row) })} />
            ))}
            {draft.intervals.map((item, row) => (
              <ApunteRow key={`w-${row}`} kind="Semanas" name={item.name} amount={item.amount} when={item.everyWeeks} whenType="weeks" extra={item.startDate} onName={(name) => patchList(draft, setDraft, 'intervals', row, { name })} onAmount={(amount) => patchList(draft, setDraft, 'intervals', row, { amount })} onWhen={(everyWeeks) => patchList(draft, setDraft, 'intervals', row, { everyWeeks })} onExtra={(startDate) => patchList(draft, setDraft, 'intervals', row, { startDate })} onRemove={() => setDraft({ ...draft, intervals: draft.intervals.filter((_, itemIndex) => itemIndex !== row) })} />
            ))}
            {draft.incomes.map((item, row) => (
              <ApunteRow key={`i-${row}`} kind="Ingreso" name={item.name} amount={item.amount} when={item.date} whenType="date" status={item.status} image={item.image} onStatus={(status) => patchList(draft, setDraft, 'incomes', row, { status })} onName={(name) => patchList(draft, setDraft, 'incomes', row, { name })} onAmount={(amount) => patchList(draft, setDraft, 'incomes', row, { amount })} onWhen={(date) => patchList(draft, setDraft, 'incomes', row, { date })} onImage={(image) => patchList(draft, setDraft, 'incomes', row, { image })} onRemove={() => setDraft({ ...draft, incomes: draft.incomes.filter((_, itemIndex) => itemIndex !== row) })} />
            ))}
            <div className="flex flex-wrap gap-1.5">
              <button type="button" onClick={() => setDraft({ ...draft, plannedExpenses: [...draft.plannedExpenses, { name: '', amount: '', date: draft.startDate, paid: false }] })} className="rounded-full border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-500 dark:border-white/10">+ Gasto</button>
              <button type="button" onClick={() => setDraft({ ...draft, recurring: [...draft.recurring, { name: '', amount: '', dayOfMonth: '1', paidDates: [] }] })} className="rounded-full border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-500 dark:border-white/10">+ Cada mes</button>
              <button type="button" onClick={() => setDraft({ ...draft, intervals: [...draft.intervals, { name: '', amount: '', everyWeeks: '2', startDate: draft.startDate, paidDates: [] }] })} className="rounded-full border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-500 dark:border-white/10">+ Cada X sem.</button>
              <button type="button" onClick={() => setDraft({ ...draft, incomes: [...draft.incomes, { name: '', amount: '', date: draft.startDate, status: 'expected', paid: false }] })} className="rounded-full border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-500 dark:border-white/10">+ Ingreso</button>
            </div>
          </div>
        )}
        </div>
        {(note || error) && <p className="mt-3 text-[12px] font-medium text-rose-600">{note || error}</p>}
        {(index > 0 || step !== 'tipo' || picked) && (
        <div className="mt-5 flex items-center justify-between gap-2">
          {index > 0 ? (
            <button type="button" onClick={() => go(-1)} className="inline-flex items-center gap-1 rounded-full px-1 py-2 text-[13px] font-semibold text-slate-500">
              <ChevronLeft size={15} /> Atrás
            </button>
          ) : <span />}
          {(step !== 'tipo' || picked) && (
            <button type="submit" disabled={busy} className="rounded-full bg-slate-950 px-4 py-2 text-[13px] font-semibold text-white disabled:opacity-50 dark:bg-white dark:text-slate-950">
              {last ? (busy ? 'Guardando…' : editing ? 'Guardar' : 'Crear plan') : 'Siguiente'}
            </button>
          )}
        </div>
        )}
      </form>
    </Overlay>
  );
}

interface EditorDraft {
  key: string;
  kind: string;
  name: string;
  amount: string;
  date: string;
  dayOfMonth: string;
  everyWeeks: string;
  image: string;
}

function balanceAsOf(months: PlanMonthView[], day: string, opening: number): number {
  let balance = opening;
  for (const month of months) {
    for (const line of month.lines) {
      if (!line.day) continue;
      if (line.day <= day || line.paid) balance = line.balance;
    }
  }
  return balance;
}

function completion(months: PlanMonthView[], day: string, opening: number, target: number): { day: string; balance: number } | null {
  if (!(target > 0)) return null;
  if (opening >= target) return { day: months[0]?.lines.find((line) => line.day)?.day || day, balance: opening };
  for (const month of months) {
    for (const line of month.lines) {
      if (!line.day || !(line.day <= day || line.paid)) continue;
      if (line.balance >= target) return { day: line.day, balance: line.balance };
    }
  }
  return null;
}

function roundCents(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function reachDay(months: PlanMonthView[], today: string, previewDay: string | null): string {
  return previewDay && previewDay > today ? previewDay : today;
}

function countsToward(line: PlanMonthLine, until: string): boolean {
  if (line.absorbed || line.amount == null || !line.day) return false;
  if (line.paid === true) return true;
  return line.automatic === true && line.day <= until;
}

/** Saldo al llegar a `until`: fijos hasta ese día y extras que ya están marcados. */
function walkedBalance(months: PlanMonthView[], until: string, opening: number): number {
  let balance = opening;
  for (const month of months) {
    for (const line of month.lines) {
      if (!countsToward(line, until) || line.amount == null) continue;
      balance = roundCents(balance + line.amount);
    }
  }
  return balance;
}

/** El plan visto desde `until`: los saldos avanzan y los fijos de después siguen sin marcar. */
function walkMonths(months: PlanMonthView[], until: string, opening: number): PlanMonthView[] {
  let balance = opening;
  return months.map((month, monthIndex) => ({
    ...month,
    lines: month.lines.map((line, lineIndex) => {
      if (line.amount == null || !line.day) {
        return { ...line, balance: monthIndex === 0 && lineIndex === 0 ? opening : balance };
      }
      const inside = line.day <= until;
      if (countsToward(line, until)) balance = roundCents(balance + line.amount);
      return { ...line, paid: line.automatic ? inside : line.paid === true, balance };
    }),
  }));
}

function spendNotes(plan: {
  recurring?: { name: string; amount: number; dayOfMonth: number; direction?: 'in' | 'out' }[];
  intervals?: { name: string; amount: number; everyWeeks: number; direction?: 'in' | 'out' }[];
  plannedExpenses?: { name: string; amount: number; date: string }[];
}): string[] {
  const rows: { sort: string; text: string }[] = [];
  for (const item of plan.recurring || []) {
    if (item.direction === 'in' || !(item.amount > 0)) continue;
    rows.push({ sort: `0-${String(item.dayOfMonth).padStart(2, '0')}-${item.name}`, text: `${item.name} ${formatEur(item.amount)} el día ${item.dayOfMonth}` });
  }
  for (const item of plan.intervals || []) {
    if (item.direction === 'in' || !(item.amount > 0)) continue;
    const weeks = Math.max(1, Math.round(item.everyWeeks || 1));
    rows.push({ sort: `1-${item.name}`, text: `${item.name} ${formatEur(item.amount)} cada ${weeks} ${weeks === 1 ? 'semana' : 'semanas'}` });
  }
  for (const item of plan.plannedExpenses || []) {
    if (!(item.amount > 0) || !item.date) continue;
    rows.push({ sort: `2-${item.date.slice(0, 10)}-${item.name}`, text: `${item.name} ${formatEur(item.amount)} el ${shortDay(item.date)}` });
  }
  return rows.sort((a, b) => a.sort.localeCompare(b.sort)).map((row) => row.text);
}

function tandasLine(plan: PlanRow, outcome: PlanOutcome | null): string {
  const left = (plan.buys || []).reduce((sum, buy) => sum + buyLeft(buy), 0);
  const invested = outcome?.invested ?? 0;
  const head = invested > 0 ? `Metido ${wholeEur(invested)}` : 'Aún sin compras';
  return left > 0 ? `${head} · quedan ${wholeEur(left)}` : `${head} · tandas hechas`;
}

function MomentTags({ moments, onPick }: { moments: CoinMoment[]; onPick: (buyId: string) => void }) {
  if (!moments.length) return null;
  return (
    <div className="flex shrink-0 gap-1">
      {moments.map((item) => (
        <button
          key={item.asset}
          type="button"
          disabled={!item.buy?._id}
          title={`${item.name}: ${MOMENT_LABEL[item.level]}. ${item.reasons.join(', ')}`}
          onClick={(event) => {
            event.stopPropagation();
            if (item.buy?._id) onPick(item.buy._id);
          }}
          className={cn('inline-flex items-center gap-1 rounded-full py-0.5 pl-0.5 pr-2 text-[11px] font-semibold', MOMENT_TONE[item.level])}
        >
          <CoinMark asset={item.asset} size={18} />
          {MOMENT_LABEL[item.level]}
        </button>
      ))}
    </div>
  );
}

function TandasHeader({ plan, outcome, loading, beat, moments, open, onToggle, onPick }: {
  plan: PlanRow;
  outcome: PlanOutcome | null;
  loading: boolean;
  beat: number;
  moments: CoinMoment[];
  open: boolean;
  onToggle: () => void;
  onPick: (buyId: string) => void;
}) {
  const buys = plan.buys || [];
  const left = buys.reduce((sum, buy) => sum + buyLeft(buy), 0);
  const invested = outcome?.invested ?? 0;
  const tone: HeroTone = invested > 0 && outcome ? (outcome.result >= 0 ? 'up' : 'down') : 'flat';
  return (
    <HeroCard open={open} onToggle={onToggle}>
      <div className="flex items-end justify-between gap-3">
        <p data-flip-to="value" className="text-[2rem] font-semibold leading-none tabular-nums tracking-[-0.03em] text-slate-900 dark:text-white">
          {outcome ? <SoftEur value={outcome.value} whole /> : '—'}
        </p>
        {invested > 0 ? <OutcomeCorner outcome={outcome} fill={deployedShare(plan, outcome)} beat={beat} /> : <MomentTags moments={moments} onPick={onPick} />}
      </div>
      <HeroBar share={invested > 0 ? deployedShare(plan, outcome) : 0} tone={tone} />
      <div className="mt-2.5 flex items-center justify-between gap-3 text-[12px] font-medium text-slate-400">
        <span className="min-w-0 truncate">
          {loading
            ? 'Leyendo tus compras…'
            : !outcome
              ? 'Falta el precio de hoy de alguna moneda'
              : invested > 0
                ? <>Metido <span className="text-slate-700 dark:text-slate-200">{wholeEur(invested)}</span> · quedan {wholeEur(left)}</>
                : <>Aún sin compras · <span className="text-slate-700 dark:text-slate-200">{wholeEur(left)}</span> por meter</>}
        </span>
        <span className="inline-flex shrink-0 items-center gap-0.5 font-semibold text-slate-500 dark:text-slate-300">
          {open ? 'Ocultar' : 'Monedas'}
          <ChevronDown size={14} className={cn('transition-transform duration-300', open && 'rotate-180')} />
        </span>
      </div>
      {invested > 0 && moments.length > 0 && (
        <div className="mt-3"><MomentTags moments={moments} onPick={onPick} /></div>
      )}
    </HeroCard>
  );
}

type HeroTone = 'up' | 'down' | 'flat';

/** Cabecera común a todos los planes. Si se puede tocar, despliega el detalle debajo. */
function HeroCard({ children, onToggle, open }: { tone?: HeroTone; children: ReactNode; onToggle?: () => void; open?: boolean }) {
  if (!onToggle) return <section>{children}</section>;
  return (
    <section
      role="button"
      tabIndex={0}
      aria-expanded={open}
      onClick={onToggle}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onToggle();
        }
      }}
      className="-mx-2 cursor-pointer rounded-3xl px-2 py-1 transition-colors active:bg-slate-900/[0.03] dark:active:bg-white/5"
    >
      {children}
    </section>
  );
}

function HeroBar({ share, tone }: { share: number; tone: HeroTone }) {
  const fill = tone === 'up' ? 'from-[#16c784] to-[#3ee0a1]' : tone === 'down' ? 'from-[#ea3943] to-[#ff7a82]' : 'from-slate-800 to-slate-500 dark:from-white dark:to-slate-300';
  return (
    <div data-flip-to="bar" className="mt-3.5 h-1 overflow-hidden rounded-full bg-slate-900/[0.07] dark:bg-white/10">
      <div className={cn('h-full rounded-full bg-gradient-to-r transition-[width] duration-700 ease-out', fill)} style={{ width: `${Math.max(0, Math.min(100, share))}%` }} />
    </div>
  );
}

function shortDay(iso: string): string {
  const names = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const month = Number(iso.slice(5, 7));
  return `${Number(iso.slice(8, 10))} ${names[month - 1] || ''}`.trim();
}

function SoftEur({ value, signed = false, whole = false }: { value: number; signed?: boolean; whole?: boolean }) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current;
    if (start === value) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      from.current = value;
      setShown(value);
      return;
    }
    const began = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const progress = Math.min(1, (now - began) / 560);
      const eased = 1 - (1 - progress) ** 3;
      const next = start + (value - start) * eased;
      if (progress < 1) {
        setShown(next);
        frame = requestAnimationFrame(tick);
      } else {
        setShown(value);
        from.current = value;
      }
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  if (whole) return <>{shown === 0 ? '0 €' : wholeEur(shown)}</>;
  return <>{signed ? formatSignedEur(shown) : formatEur(shown)}</>;
}

function eventImage(plan: PlanRow, line: PlanMonthLine): string {
  if (!line.markKey) return '';
  const [kind, id] = line.markKey.split(':');
  const list = kind === 'expense' ? plan.plannedExpenses : kind === 'income' ? plan.incomes : [];
  return list?.find((item) => item._id === id)?.image || '';
}

function LineIcon({ label, image }: { label: string; image?: string }) {
  return <OriginGlyph name={label} image={image} className="h-9 w-9" />;
}

function lastDay(month: string): number {
  const [year, index] = month.split('-').map(Number);
  return new Date(Date.UTC(year, index, 0)).getUTCDate();
}

function monthEnd(month: string): string {
  return `${month}-${String(lastDay(month)).padStart(2, '0')}`;
}

function dayInMonth(month: string, today: string): string {
  if (today.startsWith(month)) return today;
  return `${month}-${String(Math.min(15, lastDay(month))).padStart(2, '0')}`;
}

function PlanLine({ line, index, lifted, today, ahead, until, image, onMark, onOpenMenu, onDragStart, onDragMove, onDragEnd }: {
  line: PlanMonthLine;
  index: number;
  lifted: boolean;
  today?: string;
  ahead?: boolean;
  until?: string;
  image?: string;
  onMark: () => void;
  onOpenMenu: (line: PlanMonthLine, rect: DOMRect) => void;
  onDragStart: (line: PlanMonthLine, x: number, y: number) => void;
  onDragMove: (x: number, y: number) => void;
  onDragEnd: (x: number, y: number, rect: DOMRect, fromHandle?: boolean) => void;
}) {
  const timer = useRef<number | null>(null);
  const point = useRef({ x: 0, y: 0, held: false });
  const gripDrag = useRef(false);
  const ref = useRef<HTMLButtonElement>(null);
  const movable = line.markKey?.startsWith('expense:') || line.markKey?.startsWith('income:') || false;
  const markLabel = line.absorbed ? 'Ya está en el efectivo' : line.paid ? 'Quitar marca' : 'Marcar';
  const clear = () => {
    if (timer.current != null) window.clearTimeout(timer.current);
    timer.current = null;
  };
  return (
    <div className={cn('hold-target flex items-start gap-2 px-2.5 py-2 text-[13px] transition-transform duration-200 sm:gap-3 sm:px-3 sm:text-sm', index > 0 && 'border-t border-slate-200/70 dark:border-white/10', lifted && 'scale-[0.98] opacity-40', (line.tone === 'plain' || line.tone === 'final') && 'font-semibold')}>
      {line.markKey ? (
        <button type="button" aria-label={markLabel} aria-pressed={line.paid === true} disabled={line.absorbed === true} onPointerDown={(event) => event.stopPropagation()} onClick={onMark} className={cn('mt-0.5 grid h-[22px] w-[22px] shrink-0 place-items-center rounded-full border-2 bg-white transition-colors duration-150 disabled:opacity-80 dark:bg-transparent', line.paid ? 'border-[#16c784] bg-[#16c784] text-white dark:bg-[#16c784]' : 'border-slate-300 text-transparent dark:border-slate-500')}>
          <Check size={13} strokeWidth={3} className={cn('transition-transform duration-300 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)]', line.paid ? 'scale-100 opacity-100' : 'scale-75 opacity-0')} />
        </button>
      ) : (
        <span className="w-[22px] shrink-0" />
      )}
      <span className="min-w-0 flex-1">
      {line.markKey ? (
        <button
          ref={ref}
          type="button"
          title="Mantén para editar"
          className="flex w-full min-w-0 items-start gap-2 text-left sm:gap-3"
          onContextMenu={(event) => {
            event.preventDefault();
            clear();
            if (ref.current) onOpenMenu(line, ref.current.getBoundingClientRect());
          }}
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            const node = event.currentTarget;
            point.current = { x: event.clientX, y: event.clientY, held: false };
            clear();
            const scroller = node.closest('.app-scroll');
            let drop = () => {};
            const cancelScroll = () => { clear(); drop(); };
            scroller?.addEventListener('scroll', cancelScroll, { passive: true });
            drop = () => scroller?.removeEventListener('scroll', cancelScroll);
            timer.current = window.setTimeout(() => {
              drop();
              point.current.held = true;
              node.classList.add('hold-pop');
              node.dataset.held = '1';
              if (navigator.vibrate) navigator.vibrate(10);
              if (ref.current) onOpenMenu(line, ref.current.getBoundingClientRect());
            }, 420);
            const end = () => { clear(); drop(); };
            node.addEventListener('pointerup', end, { once: true });
            node.addEventListener('pointercancel', end, { once: true });
          }}
          onPointerMove={(event) => {
            if (!point.current.held && Math.hypot(event.clientX - point.current.x, event.clientY - point.current.y) > 6) clear();
          }}
        >
          <LineIcon label={line.label} image={image} />
          <span className="min-w-0 flex-1">
            <span className={cn('block break-words leading-snug transition-colors duration-300', line.paid ? 'text-slate-900 dark:text-white' : 'text-slate-600 dark:text-slate-300')}>{line.label}</span>
            <span className="mt-0.5 block text-[9px] font-black uppercase tracking-wide text-slate-400">{lineKind(line)}</span>
            {line.absorbed && <span className="block text-[11px] font-medium text-slate-400">Ya está en el efectivo</span>}
            {!line.absorbed && line.paid && line.amount != null && <span className="block text-[11px] font-medium text-slate-400">Queda {formatEur(line.balance)}</span>}
          </span>
        </button>
      ) : (
        <span className="flex min-w-0 flex-1 items-center gap-3">
          <LineIcon label={line.label} image={image} />
          <span className="min-w-0 break-words leading-snug text-slate-800 dark:text-slate-100">{line.label}</span>
        </span>
      )}
      <span className="mt-1 flex items-center gap-1">
      <span className={cn('ml-auto shrink-0 text-[13px] tabular-nums font-semibold transition-opacity duration-300', lineClass(line), line.markKey && !line.paid && 'opacity-40')}>
        {line.amount == null ? <SoftEur value={line.balance} /> : formatSignedEur(line.amount)}
      </span>
      {line.markKey && (
        <button
          type="button"
          aria-label="Editar o eliminar"
          className="tap-wide grid h-7 w-7 shrink-0 place-items-center rounded-full text-slate-300"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation();
            onOpenMenu(line, event.currentTarget.getBoundingClientRect());
          }}
        >
          <MoreHorizontal size={15} />
        </button>
      )}
      {movable ? (
        <button
          type="button"
          aria-label="Arrastrar"
          className="grid h-8 w-8 shrink-0 cursor-grab touch-none place-items-center rounded-lg text-slate-300 active:cursor-grabbing dark:text-slate-500"
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            event.stopPropagation();
            event.preventDefault();
            gripDrag.current = true;
            event.currentTarget.setPointerCapture?.(event.pointerId);
            onDragStart(line, event.clientX, event.clientY);
          }}
          onPointerMove={(event) => {
            if (!gripDrag.current) return;
            onDragMove(event.clientX, event.clientY);
          }}
          onPointerUp={(event) => {
            if (!gripDrag.current) return;
            gripDrag.current = false;
            onDragEnd(event.clientX, event.clientY, event.currentTarget.getBoundingClientRect(), true);
          }}
          onPointerCancel={(event) => {
            if (!gripDrag.current) return;
            gripDrag.current = false;
            onDragEnd(event.clientX, event.clientY, event.currentTarget.getBoundingClientRect(), true);
          }}
        >
          <GripVertical size={16} />
        </button>
      ) : null}
      </span>
      </span>
    </div>
  );
}

function lineKind(line: PlanMonthLine): string {
  if (line.automatic || line.markKey?.startsWith('recurring') || line.markKey?.startsWith('interval')) return 'Fijo';
  if (line.markKey?.startsWith('savings')) return 'Ahorro';
  if (line.markKey?.startsWith('income') || (line.amount != null && line.amount > 0)) return 'Ingreso';
  return 'Gasto';
}

function ApunteRow({ kind, name, amount, when, whenType, extra, status, image, onName, onAmount, onWhen, onExtra, onStatus, onImage, onRemove }: {
  kind: string;
  name: string;
  amount: string;
  when: string;
  whenType: 'date' | 'day' | 'weeks';
  extra?: string;
  status?: 'expected' | 'confirmed';
  image?: string;
  onName: (value: string) => void;
  onAmount: (value: string) => void;
  onWhen: (value: string) => void;
  onExtra?: (value: string) => void;
  onStatus?: (value: 'expected' | 'confirmed') => void;
  onImage?: (value: string) => void;
  onRemove: () => void;
}) {
  return (
    <div className="grid gap-1.5 rounded-xl border border-slate-200/80 px-2.5 py-2 dark:border-white/10">
      <div className="flex items-center gap-2">
        <span className="w-16 shrink-0 text-[10px] font-bold uppercase tracking-wide text-slate-400">{kind}</span>
        <input value={name} onChange={(event) => onName(event.target.value)} placeholder="Qué es" className="min-w-0 flex-1 bg-transparent text-[13px] font-semibold outline-none" />
        <button type="button" onClick={onRemove} className="text-[11px] font-semibold text-rose-600" aria-label="Quitar">Quitar</button>
      </div>
      <OriginPicker name={name} image={image} onImage={onImage} />
      <div className="grid grid-cols-2 gap-2">
        <input type="number" min="0" step="any" value={amount} onChange={(event) => onAmount(event.target.value)} placeholder="Importe" className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[13px] outline-none dark:border-white/10 dark:bg-transparent" />
        <input type={whenType === 'date' ? 'date' : 'number'} min={whenType === 'date' ? undefined : 1} max={whenType === 'day' ? 31 : whenType === 'weeks' ? 52 : undefined} value={when} onChange={(event) => onWhen(event.target.value)} placeholder={whenType === 'day' ? 'Día' : whenType === 'weeks' ? 'Semanas' : ''} className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[13px] outline-none dark:border-white/10 dark:bg-transparent" />
      </div>
      {whenType === 'weeks' && onExtra && (
        <input type="date" value={extra || ''} onChange={(event) => onExtra(event.target.value)} className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[13px] outline-none dark:border-white/10 dark:bg-transparent" />
      )}
      {onStatus && status && (
        <button type="button" onClick={() => onStatus(status === 'confirmed' ? 'expected' : 'confirmed')} className="w-fit text-[11px] font-semibold text-slate-400">
          {status === 'confirmed' ? 'Confirmado' : 'Estimado'}
        </button>
      )}
    </div>
  );
}

function patchList<K extends 'recurring' | 'intervals' | 'plannedExpenses' | 'incomes'>(draft: Draft, setDraft: (draft: Draft) => void, key: K, index: number, patch: Partial<Draft[K][number]>) {
  const next = draft[key].map((item, itemIndex) => (itemIndex === index ? { ...item, ...patch } : item));
  setDraft({ ...draft, [key]: next });
}
