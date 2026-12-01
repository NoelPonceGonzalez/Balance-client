import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Dock } from '@/components/dock/Dock';
import { DockSearchProvider } from '@/components/dock/dock-search';
import { NAV_SPRING, springEase } from '@/components/dock/dock-motion';
import { LayoutDashboard, Target, Settings, ArrowLeftRight, LineChart } from 'lucide-react';
import { FixedCheck } from '@/components/FixedCheck';
import { OfferNotice } from '@/components/OfferNotice';
import { NotificationsBell } from '@/components/NotificationsBell';
import { OfferFocusContext } from '@/components/offer-focus';
import { cn } from '@/lib/utils';
import type { AppNotification, User } from '@/lib/types';

const ITEMS = [
  { id: 'dashboard', label: 'Resumen', short: 'Resumen', icon: LayoutDashboard },
  { id: 'market', label: 'Mercado', short: 'Mercado', icon: LineChart },
  { id: 'plans', label: 'Planes', short: 'Planes', icon: Target },
  { id: 'movements', label: 'Movimientos', short: 'Movs', icon: ArrowLeftRight },
] as const;

export type Section = (typeof ITEMS)[number]['id'] | 'settings';

const ChromeHidden = createContext<(hidden: boolean) => void>(() => {});

/** Orden de las pantallas en el dock (la cámara ocupa el hueco 2): decide hacia dónde entra la nueva. */
const PLACE: Record<Section, number> = { dashboard: 0, market: 1, plans: 3, movements: 4, settings: 5 };
/** Desplazamiento lateral con el que entra una pantalla (px): poco, solo para que acompañe a la lente del dock. */
const PAGE_SHIFT = 22;

/**
 * Campana y Ajustes. Sin barra superior (petición del propietario, 2026-11-30): el Resumen los coloca a la derecha
 * de su barra fija (General / Cartera), así siguen a mano al hacer scroll y no tapan nada.
 */
const ShellActions = createContext<ReactNode>(null);
export function useShellActions() {
  return useContext(ShellActions);
}

/** Oculta la barra de Balance mientras se está dentro de una cartera. */
export function useHideChrome() {
  return useContext(ChromeHidden);
}

export function Shell({
  section,
  onChange,
  onPlan,
  onListing,
  onTicket,
  onSettled,
  children,
}: {
  section: Section;
  onChange: (section: Section) => void;
  onPlan?: (planId: string) => void;
  onListing?: (listingId: string) => void;
  onTicket: () => void;
  user: User;
  onSettled: () => void;
  children: ReactNode;
}) {
  const [dueNonce, setDueNonce] = useState(0);
  const [dueKey, setDueKey] = useState<string | null>(null);
  const [focusedOffer, setFocusedOffer] = useState<AppNotification | null>(null);
  const [bare, setBare] = useState(false);
  const hideChrome = useCallback((hidden: boolean) => setBare(hidden), []);
  const scrollRef = useRef<HTMLElement>(null);
  const bandRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const shownSection = useRef(section);

  // Cambio de pantalla desde el dock: la nueva entra con el mismo muelle que la lente del indicador (deslizándose
  // un poco desde el lado hacia el que viaja la lente) y un fundido algo más corto. Antes era un fundido de 0,5 s
  // con curva exponencial: en ~0,15 s ya estaba casi entera y se leía como un salto. WAAPI: va en el compositor
  // aunque el hilo principal esté montando la pantalla nueva.
  useLayoutEffect(() => {
    const from = shownSection.current;
    shownSection.current = section;
    const page = pageRef.current;
    if (from === section || !page) return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const dir = Math.sign(PLACE[section] - PLACE[from]) || 1;
    const { duration, easing } = springEase(NAV_SPRING);
    const slide = page.animate(
      [{ transform: `translate3d(${dir * PAGE_SHIFT}px, 0, 0)` }, { transform: 'translate3d(0, 0, 0)' }],
      { duration, easing },
    );
    // Empieza ya algo visible: sin fotograma en blanco entre la pantalla que se va y la que llega.
    const fade = page.animate([{ opacity: 0.25 }, { opacity: 1 }], { duration: 320, easing: 'cubic-bezier(0.25, 0.1, 0.25, 1)' });
    return () => {
      slide.cancel();
      fade.cancel();
    };
  }, [section]);

  useEffect(() => {
    const scroller = scrollRef.current;
    const band = bandRef.current;
    if (!scroller || !band) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let startX = 0;
    let startY = 0;
    let pulling = false;
    let pull = 0;
    let axis: 'wait' | 'side' | 'down' = 'wait';
    const atTop = () => scroller.scrollTop <= 0;
    const atBottom = () => scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1;
    const begin = (x: number, y: number) => {
      startX = x;
      startY = y;
      pulling = false;
      pull = 0;
      axis = 'wait';
    };
    const move = (x: number, y: number, event: Event) => {
      const dx = x - startX;
      const delta = y - startY;
      if (axis === 'wait') {
        if (Math.abs(dx) < 8 && Math.abs(delta) < 8) return;
        axis = Math.abs(dx) > Math.abs(delta) ? 'side' : 'down';
      }
      if (axis === 'side') return;
      const outward = (atTop() && delta > 10) || (atBottom() && delta < -10);
      if (!pulling && !outward) return;
      if (!((atTop() && delta > 0) || (atBottom() && delta < 0))) return;
      pulling = true;
      pull = delta * 0.38 / (1 + Math.abs(delta) / 240);
      band.style.willChange = 'transform';
      band.style.transform = `translate3d(0, ${pull}px, 0)`;
      if (event.cancelable) event.preventDefault();
    };
    const release = () => {
      if (!pulling) return;
      const from = pull;
      pulling = false;
      pull = 0;
      band.style.transform = '';
      const anim = band.animate(
        [
          { transform: `translate3d(0, ${from}px, 0)`, easing: 'cubic-bezier(0.3, 0.7, 0.4, 1)' },
          { transform: `translate3d(0, ${-from * 0.14}px, 0)`, offset: 0.4, easing: 'ease-in-out' },
          { transform: `translate3d(0, ${from * 0.05}px, 0)`, offset: 0.68, easing: 'ease-in-out' },
          { transform: `translate3d(0, ${-from * 0.015}px, 0)`, offset: 0.86, easing: 'ease-in-out' },
          { transform: 'translate3d(0, 0, 0)' },
        ],
        { duration: 900 },
      );
      anim.onfinish = () => {
        band.style.willChange = '';
      };
    };
    const onPills = (event: Event) => event.target instanceof Element && Boolean(event.target.closest('.market-pills, .chart-finger'));
    const onTouchStart = (event: TouchEvent) => {
      if (onPills(event)) return;
      begin(event.touches[0]?.clientX ?? 0, event.touches[0]?.clientY ?? 0);
    };
    const onTouchMove = (event: TouchEvent) => {
      if (onPills(event)) return;
      move(event.touches[0]?.clientX ?? startX, event.touches[0]?.clientY ?? startY, event);
    };
    scroller.addEventListener('touchstart', onTouchStart, { passive: true });
    scroller.addEventListener('touchmove', onTouchMove, { passive: false });
    scroller.addEventListener('touchend', release);
    scroller.addEventListener('touchcancel', release);
    return () => {
      scroller.removeEventListener('touchstart', onTouchStart);
      scroller.removeEventListener('touchmove', onTouchMove);
      scroller.removeEventListener('touchend', release);
      scroller.removeEventListener('touchcancel', release);
    };
  }, []);

  useLayoutEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    const key = `pat_scroll_${section}`;
    const saved = Number(sessionStorage.getItem(key) || '0');
    // Bloque F.3: una pantalla que aún no tiene posición guardada empieza arriba. Antes heredaba el scroll de la
    // anterior (el contenedor es compartido): Movimientos o Ajustes se abrían a media página.
    if (scroller.scrollTop !== saved) scroller.scrollTop = saved;
    let frame = 0;
    const onScroll = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => sessionStorage.setItem(key, String(scroller.scrollTop)));
    };
    scroller.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.cancelAnimationFrame(frame);
      sessionStorage.setItem(key, String(scroller.scrollTop));
      scroller.removeEventListener('scroll', onScroll);
    };
  }, [section]);

  const onDue = useCallback((quoteKey: string) => { setDueKey(quoteKey); setDueNonce((value) => value + 1); }, []);
  const actions = useMemo(() => (
    <div className="flex shrink-0 items-center gap-0.5">
      <NotificationsBell align="right" onPlan={onPlan} onListing={onListing} onOffer={setFocusedOffer} onDue={onDue} />
      <button
        type="button"
        onClick={() => onChange('settings')}
        className="rounded-full p-2 text-slate-500 transition-colors hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
        aria-label="Ajustes"
      >
        <Settings size={19} />
      </button>
    </div>
  ), [onPlan, onListing, onDue, onChange]);

  return (
    <ChromeHidden.Provider value={hideChrome}>
    <OfferFocusContext.Provider value={setFocusedOffer}>
    <DockSearchProvider scope={section}>
    {/* B029: `overflow-clip`, no `overflow-hidden`. Las piezas del dock fuera de pantalla dan ~220 px de desborde
        horizontal; con `hidden` el contenedor se podía desplazar por programa (foco, teclado del móvil, centrar un
        elemento) y la pantalla quedaba corrida sin forma de volver. `clip` recorta igual y no es desplazable. */}
    <div className="relative flex h-dvh flex-col overflow-clip bg-[var(--app-bg)] text-[var(--app-text)]">
      <FixedCheck nonce={dueNonce} focusKey={dueKey} onSettled={onSettled} />
      <OfferNotice focused={focusedOffer} onFocusedClose={() => setFocusedOffer(null)} />
      {/* Sin barra superior (petición del propietario, 2026-11-30): la campana y Ajustes viven en la barra fija del
          Resumen (useShellActions) y la descarga de la app en Ajustes. El contenido empieza bajo la zona segura. */}
      <main ref={scrollRef} className="app-scroll relative z-10 min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto px-3 pb-2 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-4 md:px-8">
        <div ref={bandRef} className="relative min-w-0 origin-top">
          <div ref={pageRef} className="min-w-0">
            <ShellActions.Provider value={bare ? null : actions}>{children}</ShellActions.Provider>
          </div>
        </div>
      </main>
      <Dock section={section} onChange={onChange} onTicket={onTicket} scrollRef={scrollRef} />
    </div>
    </DockSearchProvider>
    </OfferFocusContext.Provider>
    </ChromeHidden.Provider>
  );
}
