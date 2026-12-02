import { useEffect, useRef, useState } from 'react';
import { useEscapeLayer } from '@/lib/sheet';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeftRight, Bell, BellRing, Briefcase, CalendarClock, ChevronDown, ChevronRight, Lightbulb, Newspaper, TrendingDown, TrendingUp, Users } from 'lucide-react';
import { api } from '@/lib/api';
import { activatePush } from '@/lib/device';
import { formatAgo, formatPct } from '@/lib/format';
import { groupNotices, noticeView, type NoticeView } from '@/lib/notification-view';
import { skinArt, skinArtSteam } from '@/lib/skin-art';
import { cn } from '@/lib/utils';
import { Mark } from '@/components/Mark';
import type { AppNotification } from '@/lib/types';

function OfferThumb({ item }: { item: AppNotification }) {
  const sources = [...new Set([item.image || '', skinArt(item.title) || '', skinArtSteam(item.title) || ''].filter(Boolean))];
  const [miss, setMiss] = useState(0);
  const src = sources[miss];
  if (!src) return null;
  return <img key={src} src={src} alt="" referrerPolicy="no-referrer" decoding="async" onError={() => setMiss((value) => value + 1)} className="h-10 w-14 shrink-0 object-contain" />;
}

const EASE_OUT = [0.16, 1, 0.3, 1] as const;

function prefersStill() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** F.4.C: icono por categoría. Solo presentación; la categoría sale de lo que el motor ya guarda. */
function NoticeIcon({ view }: { view: NoticeView }) {
  const Icon = view.category === 'market'
    ? (view.detail === 'Bolsa' ? Newspaper : view.tone === 'down' ? TrendingDown : TrendingUp)
    : view.category === 'investment'
      ? Briefcase
      : view.category === 'personal'
        ? BellRing
        : view.category === 'plan'
          ? CalendarClock
          : view.category === 'shared'
            ? Users
            : view.category === 'smart'
              ? Lightbulb
              : ArrowLeftRight;
  return (
    <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-slate-100 text-slate-600 dark:bg-slate-900 dark:text-slate-300">
      <Icon size={18} />
    </span>
  );
}

function NoticeBody({ item, view }: { item: AppNotification; view: NoticeView }) {
  const showPct = view.tone !== 'neutral' && item.changePct != null && Number.isFinite(item.changePct);
  return (
    <span className="block min-w-0 flex-1">
      <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-400">
        {!item.read && <span aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-full bg-slate-900 dark:bg-white" />}
        <span className="truncate">{view.label}{view.detail ? ` · ${view.detail}` : ''}</span>
        <span className="ml-auto shrink-0 tabular-nums">{formatAgo(item.createdAt)}</span>
      </span>
      <span className="mt-0.5 flex items-start gap-2">
        <span className={cn('min-w-0 flex-1 text-sm leading-snug', item.read ? 'font-semibold text-slate-700 dark:text-slate-300' : 'font-bold text-slate-900 dark:text-white')}>{item.title}</span>
        {showPct && (
          <span className={cn('shrink-0 rounded-full px-1.5 py-0.5 text-[11px] font-black tabular-nums', view.tone === 'up' ? 'bg-[#16c784]/10 text-[#16c784]' : 'bg-[#ea3943]/10 text-[#ea3943]')}>
            {formatPct(item.changePct)}
          </span>
        )}
      </span>
      {item.body && <span className="mt-0.5 block text-xs font-medium leading-snug text-slate-500">{item.body}</span>}
      {!item.read && <span className="sr-only">Sin leer</span>}
    </span>
  );
}

/** Escape cierra la bandeja como una capa más: si hay una hoja abierta encima, Escape cierra primero esa. */
function EscapeLayer({ onEscape }: { onEscape: () => void }) {
  useEscapeLayer(onEscape);
  return null;
}

export function NotificationsBell({ align = 'left', onDue, onPlan, onOffer, onListing }: { align?: 'left' | 'right'; onDue?: (quoteKey: string) => void; onPlan?: (planId: string) => void; onOffer?: (item: AppNotification) => void; onListing?: (listingId: string) => void }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<AppNotification[]>([]);
  const [permission, setPermission] = useState<NotificationPermission>(typeof Notification === 'undefined' ? 'denied' : Notification.permission);
  const [phone, setPhone] = useState('');
  const [spot, setSpot] = useState<{ top: number; left: number } | null>(null);
  const [showOlder, setShowOlder] = useState(false);
  const announced = useRef<number | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let cancelled = false;
    const tick = async () => {
      try {
        const data = await api<{ notifications: AppNotification[] }>('/api/market/notifications');
        if (cancelled) return;
        const newest = data.notifications.reduce((max, item) => Math.max(max, new Date(item.createdAt).getTime()), 0);
        if (announced.current == null) {
          announced.current = newest;
        } else if (permission === 'granted' && !navigator.serviceWorker?.controller) {
          for (const item of data.notifications) {
            const at = new Date(item.createdAt).getTime();
            if (at > announced.current) {
              new Notification(item.title, {
                body: item.body,
                lang: 'es',
                icon: item.image || '/icons/icon-192.png',
                badge: '/icons/badge-96.png',
                tag: item.quoteKey || item.id,
              });
            }
          }
          announced.current = Math.max(announced.current, newest);
        } else {
          announced.current = Math.max(announced.current, newest);
        }
        setItems(data.notifications);
      } catch {
        // El siguiente ciclo vuelve a pedirlo.
      }
    };
    void tick();
    const timer = window.setInterval(() => void tick(), 20_000);
    const onAlerts = () => { void tick(); };
    window.addEventListener('pat-alerts', onAlerts);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener('pat-alerts', onAlerts);
    };
  }, [permission, open]);

  const place = () => {
    const button = buttonRef.current;
    if (!button) return null;
    const rect = button.getBoundingClientRect();
    const width = Math.min(320, window.innerWidth - 24);
    const left = align === 'right' ? Math.max(12, rect.right - width) : Math.min(rect.right + 12, window.innerWidth - width - 12);
    const top = align === 'right' ? rect.bottom + 8 : rect.top;
    return { top, left };
  };

  useEffect(() => {
    if (!open) return;
    const update = () => {
      const next = place();
      if (next) setSpot(next);
    };
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [open, align]);

  const toggle = () => {
    if (open) {
      setOpen(false);
      return;
    }
    const next = place();
    if (!next) return;
    setSpot(next);
    setOpen(true);
  };

  const unread = items.filter((item) => !item.read).length;

  const markRead = async () => {
    await api('/api/market/notifications/read', { method: 'POST', body: '{}' });
    setItems((current) => current.map((item) => ({ ...item, read: true })));
  };

  const enableBrowser = async () => {
    const message = await activatePush().catch((err: Error) => err.message);
    setPermission(typeof Notification === 'undefined' ? 'denied' : Notification.permission);
    setPhone(message);
  };

  const still = prefersStill();
  const fromBell = align === 'right' ? -8 : 8;
  const closeFromKeyboard = () => {
    setOpen(false);
    buttonRef.current?.focus({ preventScroll: true });
  };

  const groups = groupNotices(items);
  const hasRecent = groups.some((group) => group.group !== 'older');
  const rowClass = (item: AppNotification, action: boolean) => cn(
    'flex w-full items-start gap-3 rounded-2xl px-2.5 py-2.5 text-left',
    item.read ? 'bg-transparent' : 'bg-slate-50 dark:bg-slate-900/70',
    action && 'transition-colors hover:bg-slate-100 focus-visible:bg-slate-100 dark:hover:bg-slate-900 dark:focus-visible:bg-slate-900',
  );
  const go = <span aria-hidden className="mt-3 shrink-0 text-slate-300 dark:text-slate-600"><ChevronRight size={16} /></span>;

  /** Mismas ramas y mismos destinos que antes (F.4.C solo cambia la presentación). */
  const renderItem = (item: AppNotification) => {
    const view = noticeView(item);
    const icon = <NoticeIcon view={view} />;
    const planId = item.quoteKey?.startsWith('reparto:')
      ? item.quoteKey.slice('reparto:'.length)
      : item.quoteKey?.startsWith('trip-remind:')
        ? item.quoteKey.split(':')[1] || ''
        : '';
    const openDue = item.direction === 'due' && item.quoteKey?.startsWith('plan-due:') && onDue;
    const body = <NoticeBody item={item} view={view} />;
    if (planId && onPlan) {
      return (
        <button key={item.id} type="button" onClick={() => { setOpen(false); onPlan(planId); }} className={rowClass(item, true)}>
          {item.image ? <img src={item.image} alt="" referrerPolicy="no-referrer" className="h-10 w-14 shrink-0 rounded-lg object-cover" /> : icon}
          {body}
          {go}
        </button>
      );
    }
    if (openDue) {
      return (
        <button key={item.id} type="button" onClick={() => { setOpen(false); onDue(item.quoteKey as string); }} className={rowClass(item, true)}>
          {item.image ? <img src={item.image} alt="" referrerPolicy="no-referrer" className="h-10 w-14 shrink-0 rounded-lg object-cover" /> : icon}
          {body}
          {go}
        </button>
      );
    }
    if (item.quoteKey?.startsWith('skin:')) {
      return (
        <article key={item.id} className={rowClass(item, false)}>
          {item.image ? <img src={item.image} alt="" referrerPolicy="no-referrer" className="h-10 w-14 shrink-0 object-contain" /> : icon}
          {body}
        </article>
      );
    }
    const trackedId = item.quoteKey?.startsWith('tracked:') ? item.quoteKey.split(':')[1] || '' : '';
    if (trackedId && onListing) {
      return (
        <button key={item.id} type="button" onClick={() => { setOpen(false); onListing(trackedId); }} className={rowClass(item, true)}>
          {item.image ? <img src={item.image} alt="" referrerPolicy="no-referrer" className="h-10 w-14 shrink-0 object-contain" /> : icon}
          {body}
          {go}
        </button>
      );
    }
    if (item.quoteKey?.startsWith('listing:') && onOffer) {
      const art = Boolean(item.image || skinArt(item.title) || skinArtSteam(item.title));
      return (
        <button key={item.id} type="button" onClick={() => { setOpen(false); onOffer(item); }} className={rowClass(item, true)}>
          {art ? <OfferThumb item={item} /> : icon}
          {body}
          {go}
        </button>
      );
    }
    return (
      <article key={item.id} className={rowClass(item, false)}>
        {item.image ? <img src={item.image} alt="" referrerPolicy="no-referrer" className="h-10 w-14 shrink-0 rounded-lg object-cover" /> : icon}
        {body}
      </article>
    );
  };

  const panel = (
    <AnimatePresence>
    {open && spot && (
    <motion.button
      key="avisos-fondo"
      type="button"
      className="fixed inset-0 z-[65] cursor-default"
      aria-label="Cerrar avisos"
      onClick={() => setOpen(false)}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: still ? 0 : 0.2 }}
    />
    )}
    {open && spot && (
    <motion.div
      key="avisos"
      className="fixed z-[70] w-[min(20rem,calc(100vw-1.5rem))] rounded-3xl border border-slate-200 bg-white p-3 shadow-2xl dark:border-slate-800 dark:bg-slate-950"
      style={{ top: spot.top, left: spot.left, transformOrigin: align === 'right' ? 'top right' : 'top left' }}
      initial={still ? false : { opacity: 0, y: fromBell, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={still ? { opacity: 0 } : { opacity: 0, y: fromBell / 2, scale: 0.98, transition: { duration: 0.2, ease: [0.4, 0, 0.2, 1] } }}
      transition={still ? { duration: 0 } : { duration: 0.34, ease: EASE_OUT }}
    >
      <div className="mb-1 flex items-center justify-between gap-2 px-1">
        {/* MACROFASE 03.5 (B): la marca oficial una sola vez, en la cabecera (como el icono de la app en un aviso del sistema). */}
        <div className="flex min-w-0 items-center gap-2.5">
          <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-[0.6rem] bg-white text-black shadow-[0_0_0_1px_rgba(15,23,42,0.08)] dark:shadow-[0_0_0_1px_rgba(255,255,255,0.14)]"><Mark size={19} /></span>
          <div className="min-w-0">
            <p className="font-black leading-tight">Avisos</p>
            <p className="text-[11px] font-semibold text-slate-400">{unread > 0 ? `${unread} sin leer` : items.length ? 'Todo leído' : 'Nada nuevo'}</p>
          </div>
        </div>
        {unread > 0 && <button type="button" onClick={() => void markRead()} className="shrink-0 rounded-full bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-900 dark:bg-slate-900 dark:text-white">Marcar leídos</button>}
      </div>
      {permission !== 'granted' && (
        <button type="button" onClick={() => void enableBrowser()} className="mb-2 w-full rounded-2xl bg-slate-100 px-3 py-2 text-left text-xs font-bold text-slate-600 dark:bg-slate-900 dark:text-slate-300">
          Activar avisos en el móvil
        </button>
      )}
      {phone && <p className="mb-2 px-1 text-xs font-medium text-slate-500">{phone}</p>}
      <div className="max-h-[min(22rem,65vh)] overflow-y-auto overscroll-contain">
        {items.length === 0 && (
          <div className="flex flex-col items-center gap-2 px-4 py-6 text-center">
            <span aria-hidden className="grid h-11 w-11 place-items-center rounded-2xl bg-slate-100 text-slate-400 dark:bg-slate-900 dark:text-slate-500"><Mark size={22} /></span>
            <p className="text-sm font-bold text-slate-900 dark:text-white">Sin avisos por ahora</p>
            <p className="text-xs font-medium text-slate-500">Cada aviso es de una cosa distinta: un plan, un precio, una skin, una oferta o algo que puede mover lo que tienes.</p>
          </div>
        )}
        {groups.map((group) => {
          const folded = group.group === 'older' && hasRecent && !showOlder;
          return (
            <section key={group.group} aria-label={group.label} className="pb-1">
              <div className="sticky top-0 z-[1] flex items-center justify-between bg-white/95 px-1 pb-1 pt-2 backdrop-blur dark:bg-slate-950/95">
                <p className="text-[11px] font-black uppercase tracking-wide text-slate-400">{group.label}</p>
                {group.group === 'older' && hasRecent && (
                  <button type="button" onClick={() => setShowOlder((value) => !value)} aria-expanded={!folded} className="flex items-center gap-1 text-[11px] font-bold text-slate-500">
                    {folded ? `Ver ${group.items.length}` : 'Ocultar'}
                    <ChevronDown size={12} aria-hidden className={cn(!still && 'transition-transform', !folded && 'rotate-180')} />
                  </button>
                )}
              </div>
              {!folded && <div className="space-y-1">{group.items.map(renderItem)}</div>}
            </section>
          );
        })}
      </div>
    </motion.div>
    )}
    </AnimatePresence>
  );

  return (
    <div className="relative">
      <button ref={buttonRef} type="button" onClick={toggle} className="relative rounded-2xl p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-900" aria-label="Avisos" aria-expanded={open}>
        <Bell size={18} />
        {unread > 0 && <span className="absolute right-1 top-1 grid h-4 min-w-4 place-items-center rounded-full bg-[#ea3943] px-1 text-[10px] font-black text-white">{unread}</span>}
      </button>
      {open && <EscapeLayer onEscape={closeFromKeyboard} />}
      {createPortal(panel, document.body)}
    </div>
  );
}
