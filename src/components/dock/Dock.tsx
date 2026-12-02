/**
 * Dock flotante de Balance: superficie Liquid Glass viva.
 *
 *   Glass Material      → .liquid-glass + MorphGlass (mismo material aprobado, repartido en capas)
 *   Glass Geometry      → MorphGlass: la forma cambia de ancho solo con transforms (doble ventana), sin recortes
 *                         ni anchos por fotograma
 *   Navigation Motion   → dock-motion.ts (muelles morph / slot / press y geometría pura) + dock-engine.ts, que
 *                         convierte cada muelle en Web Animations de transform y opacity: el compositor las
 *                         reproduce a la frecuencia de la pantalla aunque el hilo principal esté ocupado (móvil)
 *   Context Controller  → useDockShift (scroll, histéresis) + dock-search.tsx (buscador único) + teclado
 *
 * Estado normal: cápsula centrada con cinco iconos sin etiquetas, cámara central e indicador de cristal.
 * Al bajar (o al tocar la pestaña activa): la cápsula se recoge en la burbuja de la pestaña activa, el
 * buscador nace de su canto y la cámara viaja a la derecha. Al subir o tocar la burbuja: fusión inversa
 * desde cualquier punto, conservando la velocidad. React solo vuelve a pintar al cruzar umbrales; en ese
 * momento se calculan una vez los fotogramas y no se vuelve a tocar el hilo principal hasta el siguiente cambio.
 */
import { startTransition, useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { useReducedMotion } from 'motion/react';
import { ArrowLeftRight, Camera, LayoutDashboard, LineChart, Search, Target, X } from 'lucide-react';
import { canRefract } from '@/components/LiquidGlass';
import { dockRoomFor, useDockShift } from '@/components/dock-shift';
import { MorphGlass, type GlassHandle } from '@/components/dock/MorphGlass';
import type { DockFrame as DockFrameT } from '@/components/dock/dock-motion';
import { DockAnimator, px, type Track, type Values } from '@/components/dock/dock-engine';
import { useDockSearchControl } from '@/components/dock/dock-search';
import {
  CAMERA_SLOT, GLASS_H, INDICATOR, MORPH_SPRING, NAV_SPRING, PRESS_SPRING,
  bell, capsuleWidth, clamp01, dockFrame, lerp, searchMax, slotCenter, smooth, span,
} from '@/components/dock/dock-motion';
import { cn } from '@/lib/utils';

type DockSection = 'dashboard' | 'market' | 'plans' | 'movements' | 'settings';

const TABS = [
  { id: 'dashboard', label: 'Resumen', icon: LayoutDashboard, slot: 0 },
  { id: 'market', label: 'Mercado', icon: LineChart, slot: 1 },
  { id: 'plans', label: 'Planes', icon: Target, slot: 3 },
  { id: 'movements', label: 'Movimientos', icon: ArrowLeftRight, slot: 4 },
] as const;

const slotOf = (section: string) => TABS.find((tab) => tab.id === section)?.slot ?? -1;
const HALF = GLASS_H / 2;
/**
 * La refracción se pinta desde el hilo principal y llega a pantalla uno o varios fotogramas después que la forma, que va
 * en el compositor. Si su mapa se quedara corto, su canto derecho redondeado se vería dentro del cristal como rayas
 * verticales: el mapa nunca es más estrecho que el mayor ancho de la forma en los próximos 160 ms (D075).
 *
 * F.3.A: cada cambio del mapa invalida el filtro y obliga a recalcular estilos y repintar todo el cristal en el hilo
 * principal (era el coste de cada fotograma del dock en Android). Ahora se cambia a saltos: al crecer, se reserva el
 * ancho de los próximos 320 ms; al encoger, solo cuando sobran más de REFRACT_SLACK px. En movimiento el canto del mapa
 * puede ir unos px por fuera del cristal (no se ve); en reposo, el ancho exacto como siempre. Sin bucle por fotograma: ver `onPlan`.
 */
const REFRACT_NEAR = [40, 80, 120, 160];
const REFRACT_FAR = [200, 240, 280, 320];
const REFRACT_SLACK = 36;
/** Paso con el que se recorre la trayectoria para decidir los cambios del mapa (ms). */
const REFRACT_STEP = 16;
/** Los temporizadores se adelantan un poco: llegan tarde, nunca antes. */
const REFRACT_EARLY = 24;

/** Teclado: el mismo muelle de antes para subir el dock o esconderlo. */
const KEYBOARD_SPRING = { stiffness: 420, damping: 40, mass: 0.9 };
const LIFT_SPRING = { ...KEYBOARD_SPRING, restDelta: 0.3, restSpeed: 3 };
const HIDE_SPRING = { ...KEYBOARD_SPRING, restDelta: 0.002, restSpeed: 0.02 };
/** Por debajo de esto no es un teclado en pantalla (barras del navegador, zoom). */
const MIN_KEYBOARD = 140;

/**
 * Altura del teclado en pantalla (visualViewport). 0 si no hay teclado.
 * F.3.A: Android manda decenas de eventos mientras el teclado sube; antes cada uno volvía a pintar el dock y lanzaba un
 * muelle nuevo. Ahora abrir o cerrar el teclado se aplica al momento y los ajustes de altura se agrupan hasta que los
 * eventos se calman (un solo muelle por gesto, retomado desde su posición y velocidad reales).
 */
const KEYBOARD_SETTLE = 140;
function useKeyboardInset(): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    let shown = 0;
    let timer = 0;
    const measure = () => {
      const raw = Math.max(0, Math.round(window.innerHeight - view.height - view.offsetTop));
      return raw > MIN_KEYBOARD ? raw : 0;
    };
    const apply = (next: number) => {
      if (Math.abs(next - shown) < 2) return;
      shown = next;
      setInset(next);
    };
    const read = () => {
      const next = measure();
      window.clearTimeout(timer);
      // Aparece o desaparece: al momento. Solo cambia de altura: cuando los eventos se calman.
      if ((next === 0) !== (shown === 0)) apply(next);
      else timer = window.setTimeout(() => apply(measure()), KEYBOARD_SETTLE);
    };
    apply(measure());
    view.addEventListener('resize', read);
    view.addEventListener('scroll', read);
    return () => {
      window.clearTimeout(timer);
      view.removeEventListener('resize', read);
      view.removeEventListener('scroll', read);
    };
  }, []);
  return inset;
}

/**
 * Altura del teclado de la última vez (por orientación), para subir el dock en el mismo instante del toque en vez de
 * esperar al evento de visualViewport (que en iOS llega al final de la animación del teclado). Si no se conoce, se espera.
 */
const keyboardKey = () => `balance.dock.keyboard.${window.innerWidth > window.innerHeight ? 'landscape' : 'portrait'}`;
function readKeyboardGuess(): number {
  if (typeof window === 'undefined' || !window.matchMedia?.('(pointer: coarse)').matches) return 0;
  try {
    const value = Number(window.localStorage.getItem(keyboardKey()));
    return Number.isFinite(value) && value > MIN_KEYBOARD && value < window.innerHeight ? value : 0;
  } catch {
    return 0;
  }
}
function storeKeyboardGuess(value: number) {
  try {
    window.localStorage.setItem(keyboardKey(), String(Math.round(value)));
  } catch {
    /* almacenamiento no disponible: se vuelve a esperar al evento */
  }
}

const translateX = (value: number) => `translateX(${px(value)})`;
/** Cámara al compactar/expandir (D079): se apaga antes de CAM_OUT y renace a partir de CAM_IN (progreso del muelle). */
const CAM_OUT = 0.36;
const CAM_IN = 0.46;

export function Dock<S extends DockSection>({ section, onChange, onTicket, scrollRef }: {
  section: S;
  onChange: (section: S) => void;
  onTicket: () => void;
  scrollRef: RefObject<HTMLElement | null>;
}) {
  const reduceMotion = Boolean(useReducedMotion());
  const expandRef = useRef<(() => void) | null>(null);
  const compact = useDockShift(scrollRef, section, { minRoom: dockRoomFor(section), enabled: !reduceMotion, control: expandRef });
  const keyboard = useKeyboardInset();
  // Pestaña pulsada (D078): la lente sale en el mismo toque y la pantalla nueva se monta en segundo plano
  // (startTransition). Antes la lente esperaba a que React montase la pantalla entera: 0,2–0,4 s quieta en un Android
  // medio. Mientras tanto, el resto del dock sigue con la sección real.
  const [picked, setPicked] = useState<S | null>(null);
  useEffect(() => { setPicked(null); }, [section]);
  const active = slotOf(picked ?? section);
  const { query, entry, control } = useDockSearchControl();
  const withSearch = Boolean(entry);

  // Buscador: abierto (foco o texto) mantiene la composición contextual aunque se suba.
  const inputRef = useRef<HTMLInputElement>(null);
  const [focused, setFocused] = useState(false);
  const [opened, setOpened] = useState(false);
  const searching = withSearch && (focused || opened || query.length > 0);
  const shown = compact || searching;
  useEffect(() => { setOpened(false); setFocused(false); }, [section]);
  // Tocar la lupa solo despliega el campo; el teclado no sale hasta que se toca el campo ya desplegado. `fieldReady`
  // pasa a verdadero cuando el campo lleva un momento a la vista: el toque que lo abre nunca llega a enfocarlo.
  const [fieldReady, setFieldReady] = useState(false);
  useEffect(() => {
    if (!shown) { setFieldReady(false); return; }
    const timer = window.setTimeout(() => setFieldReady(true), 320);
    return () => window.clearTimeout(timer);
  }, [shown]);
  // Abierto sin escribir: tocar fuera del dock lo recoge.
  useEffect(() => {
    if (!opened || focused || query.length > 0) return;
    const onDown = (event: PointerEvent) => {
      if (!(event.target as HTMLElement | null)?.closest?.('[data-dock]')) setOpened(false);
    };
    window.addEventListener('pointerdown', onDown, true);
    return () => window.removeEventListener('pointerdown', onDown, true);
  }, [opened, focused, query]);

  // Ancho del contenedor: se mide solo al cambiar de tamaño.
  const boxRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const measure = () => setWidth(Math.round(box.clientWidth));
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(box);
    return () => watch.disconnect();
  }, []);

  // Muelles (mismos parámetros que antes), reproducidos en el compositor.
  const [engine] = useState(() => new DockAnimator(
    { morph: MORPH_SPRING, slot: NAV_SPRING, press: PRESS_SPRING },
    { morph: shown ? 1 : 0, slot: Math.max(0, active), press: 0 },
  ));
  useEffect(() => () => engine.dispose(), [engine]);

  const glassA = useRef<GlassHandle | null>(null);
  const glassB = useRef<GlassHandle | null>(null);
  const contentA = useRef<HTMLDivElement>(null);
  const contentAInner = useRef<HTMLDivElement>(null);
  const contentACounter = useRef<HTMLDivElement>(null);
  const indicatorRef = useRef<HTMLSpanElement>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const contentB = useRef<HTMLDivElement>(null);
  const contentBInner = useRef<HTMLDivElement>(null);
  const contentBCounter = useRef<HTMLDivElement>(null);
  const typingRef = useRef<HTMLSpanElement>(null);
  const camRef = useRef<HTMLButtonElement>(null);
  const camIconRef = useRef<HTMLSpanElement>(null);
  const camShadowRef = useRef<HTMLSpanElement>(null);
  const travelFrom = useRef(Math.max(0, active));
  const refractCues = useRef<number[]>([]);
  /** Ancho aplicado ahora mismo a cada mapa de refracción (NaN: aún ninguno). */
  const refractMap = useRef({ a: Number.NaN, b: Number.NaN });
  const lastActive = useRef(active);

  // Al cruzar un umbral (o cambiar de pestaña, de pantalla o de tamaño): nuevos objetivos y un solo cálculo.
  useLayoutEffect(() => {
    const A = glassA.current;
    if (!width || !A) return;
    const B = withSearch ? glassB.current : null;
    const capW = capsuleWidth(width, withSearch);
    const bMax = searchMax(width);
    const frame = (v: Values) => dockFrame(v.morph, width, withSearch);
    const morphed = (v: Values) => clamp01(v.morph);

    if (active !== lastActive.current) {
      travelFrom.current = engine.values().slot;
      lastActive.current = active;
    }
    engine.retarget('morph', shown ? 1 : 0, reduceMotion);
    if (active >= 0) engine.retarget('slot', active, reduceMotion);
    const total = Math.abs(active - travelFrom.current);
    const travel = (s: number) => (total < 0.01 ? 0 : bell(1 - Math.abs(active - s) / total) * Math.min(1, total / 2));
    // La lente pasa por debajo de la cámara (Mercado ↔ Planes…): la cámara se eleva un poco a su paso y vuelve,
    // como si la lente la empujara. Antes la lente desaparecía bajo el botón negro sin que nada reaccionara.
    const crosses = (travelFrom.current - CAMERA_SLOT) * (active - CAMERA_SLOT) < 0;
    const lift = (s: number) => (crosses ? smooth(clamp01(1 - Math.abs(s - CAMERA_SLOT) / 0.9)) : 0);
    const fadeOut = (v: Values) => smooth(span(v.morph, 0, 0.45));
    const morph = ['morph'];

    // Cámara: tramo de salida [0, CAM_OUT] en su sitio de la cápsula y de entrada [CAM_IN, 1] en su sitio final.
    const rest0 = dockFrame(0, width, withSearch);
    const rest1 = dockFrame(1, width, withSearch);
    const cameraAt = (t: number) => {
      if (t < CAM_IN) {
        const k = smooth(span(t, 0, CAM_OUT));
        // La opacidad va por delante del tamaño: al volver (final lento del muelle) no se queda gris mucho rato.
        return { x: rest0.camX, base: rest0.camD, d: rest0.camD * (1 - 0.45 * k), o: 1 - smooth(span(t, 0.1, CAM_OUT)) };
      }
      const k = smooth(span(t, CAM_IN, 1));
      return { x: rest1.camX, base: rest1.camD, d: rest1.camD * (0.55 + 0.45 * k), o: smooth(span(t, CAM_IN, 0.68)) };
    };

    const tracks: Record<string, Track> = {
      // Cristal A: cápsula → burbuja, con la deformación sutil de siempre (campana al separarse, hundimiento al pulsar).
      ...A.tracks('glassA', (v) => {
        const f = frame(v);
        return {
          x: f.ax,
          w: f.aw,
          sx: (1 - 0.015 * v.press) * (1 + 0.018 * bell(v.morph)),
          sy: (1 - 0.035 * v.press) * (1 - 0.03 * bell(v.morph)),
        };
      }, ['morph', 'press']),
      // Contenido de A: misma doble ventana, sin deformarse.
      contentA: { el: contentA.current, deps: morph, transform: (v) => translateX(frame(v).ax) },
      contentAInner: { el: contentAInner.current, deps: morph, transform: (v) => translateX(frame(v).aw - capW) },
      contentACounter: { el: contentACounter.current, deps: morph, transform: (v) => translateX(capW - frame(v).aw) },
      // Indicador: una lente que se desliza. Al viajar se ensancha un poco y se eleva (crece también en alto, sin
      // aplastarse) y vuelve a su tamaño al llegar; se apaga al recogerse.
      indicator: {
        el: indicatorRef.current,
        deps: ['morph', 'slot'],
        transform: (v) => {
          const k = travel(v.slot);
          const x = lerp(slotCenter(v.slot, capW), HALF, morphed(v)) - INDICATOR / 2;
          return `translateX(${px(x)}) scale(${(1 + 0.14 * k).toFixed(4)}, ${(1 + 0.06 * k).toFixed(4)})`;
        },
        opacity: (v) => (active < 0 ? 0 : 1 - smooth(span(v.morph, 0.15, 0.55))),
      },
      // Cámara (D079): ya no cruza el buscador. Antes viajaba en línea recta del centro de la cápsula a la derecha y
      // pasaba por encima de la lupa y del texto del buscador mientras este se estiraba. Ahora se recoge en su sitio
      // (se encoge y se apaga con la cápsula) y renace en su posición final desde el extremo del buscador.
      camera: {
        el: camRef.current,
        deps: ['morph', 'slot'],
        transform: (v) => {
          const cam = cameraAt(clamp01(v.morph));
          const d = cam.d * (1 + 0.07 * lift(v.slot) * (1 - morphed(v)));
          return `translate(${px(cam.x - d / 2)}, ${px((GLASS_H - d) / 2)}) scale(${(d / GLASS_H).toFixed(5)})`;
        },
        opacity: (v) => cameraAt(clamp01(v.morph)).o,
      },
      cameraIcon: { el: camIconRef.current, deps: morph, transform: (v) => `scale(${(GLASS_H / cameraAt(clamp01(v.morph)).base).toFixed(5)})` },
      cameraShadow: { el: camShadowRef.current, deps: morph, opacity: morphed },
    };
    // Pestañas: la activa viaja al centro de la burbuja; las demás se apagan antes de quedar recortadas.
    TABS.forEach((tab, index) => {
      const isActive = tab.slot === active;
      const home = slotCenter(tab.slot, capW);
      tracks[`tab${index}`] = {
        el: tabRefs.current[index],
        deps: morph,
        transform: (v) => {
          const x = (isActive ? lerp(home, HALF, morphed(v)) : home) - HALF;
          return `translateX(${px(x)}) scale(${(isActive ? 1 : 1 - 0.2 * fadeOut(v)).toFixed(4)})`;
        },
        opacity: (v) => (isActive ? 1 : 1 - fadeOut(v)),
      };
    });
    if (B) {
      Object.assign(tracks, B.tracks('glassB', (v) => { const f = frame(v); return { x: f.bx, w: f.bw }; }, morph), {
        contentB: { el: contentB.current, deps: morph, transform: (v: Values) => translateX(frame(v).bx) },
        contentBInner: { el: contentBInner.current, deps: morph, transform: (v: Values) => translateX(frame(v).bw - bMax) },
        contentBCounter: { el: contentBCounter.current, deps: morph, transform: (v: Values) => translateX(bMax - frame(v).bw) },
        // El texto del buscador aparece cuando la cámara ya está entera en su sitio (no se ve debajo de ella).
        typing: { el: typingRef.current, deps: morph, opacity: (v: Values) => smooth(span(v.morph, 0.62, 1)) },
      });
    }
    // Refracción SVG (solo Chromium): su mapa depende del ancho y no puede ir al compositor. Solo mientras hay movimiento.
    // Refracción por citas (F.3.A): el recorrido de los muelles se conoce al planificar, así que se calcula aquí en qué
    // instantes hay que mover el canto del mapa y se programan esos pocos cambios con temporizadores. Entre medias el
    // hilo principal no hace nada y el compositor pinta solo.
    // Pantalla, tamaño o cristales nuevos: el mapa se vuelve a fijar desde cero en el primer plan.
    refractMap.current = { a: Number.NaN, b: Number.NaN };
    const clearCues = () => {
      for (const id of refractCues.current) window.clearTimeout(id);
      refractCues.current = [];
    };
    engine.onPlan = canRefract
      ? (now, end) => {
        clearCues();
        const at = (time: number) => frame(engine.values(time));
        const rule = (applied: number, of: (f: DockFrameT) => number, time: number) => {
          const need = Math.max(of(at(time)), ...REFRACT_NEAR.map((lead) => of(at(time + lead))));
          if (applied >= need - 0.5 && applied - need <= REFRACT_SLACK) return applied;
          return Math.max(need, ...REFRACT_FAR.map((lead) => of(at(time + lead))));
        };
        const cues: { time: number; a?: number; b?: number }[] = [];
        let a = refractMap.current.a;
        let b = refractMap.current.b;
        for (let time = now; time < end; time += REFRACT_STEP) {
          const nextA = rule(a, (f) => f.aw, time);
          const nextB = withSearch ? rule(b, (f) => f.bw, time) : b;
          if (nextA !== a || nextB !== b) cues.push({ time, a: nextA !== a ? nextA : undefined, b: nextB !== b ? nextB : undefined });
          a = nextA;
          b = nextB;
        }
        // En reposo, el ancho exacto (como siempre).
        const rest = at(end + 1);
        cues.push({ time: end, a: rest.aw, b: withSearch ? rest.bw : undefined });
        const run = (cue: (typeof cues)[number]) => {
          if (cue.a != null && cue.a !== refractMap.current.a) { refractMap.current.a = cue.a; glassA.current?.refract(cue.a); }
          if (cue.b != null && cue.b !== refractMap.current.b) { refractMap.current.b = cue.b; glassB.current?.refract(cue.b); }
        };
        for (const cue of cues) {
          const delay = cue.time - performance.now() - REFRACT_EARLY;
          if (delay <= 0) run(cue);
          else refractCues.current.push(window.setTimeout(() => run(cue), delay));
        }
      }
      : null;
    engine.replace(tracks);
    engine.plan();
    return clearCues;
  }, [engine, width, withSearch, active, shown, reduceMotion]);

  // Pulsación física: hundimiento con su muelle (solo la pista del cristal A) y algo más de luz en el material.
  const [pressed, setPressed] = useState(false);
  const press = (down: boolean) => {
    setPressed(down);
    engine.set('press', down && !reduceMotion ? 1 : 0, reduceMotion);
  };
  const pressHandlers = {
    onPointerDown: () => press(true),
    onPointerUp: () => press(false),
    onPointerCancel: () => press(false),
    onPointerLeave: () => press(false),
  };

  // Abrir el buscador: foco dentro del mismo gesto (iOS solo abre el teclado así) y composición contextual.
  const openSearch = useCallback(() => {
    if (!withSearch) return;
    setOpened(true);
    inputRef.current?.focus({ preventScroll: true });
  }, [withSearch]);
  const closeSearch = useCallback(() => {
    control?.setQuery('');
    setOpened(false);
    inputRef.current?.blur();
    expandRef.current?.();
  }, [control]);
  useEffect(() => {
    if (!control) return;
    control.opener.current = openSearch;
    return () => { control.opener.current = null; };
  }, [control, openSearch]);

  // Escritorio: «/» o Ctrl/Cmd + K abren el buscador.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
      if ((event.key === 'k' && (event.metaKey || event.ctrlKey)) || (event.key === '/' && !typing)) {
        if (!withSearch) return;
        event.preventDefault();
        openSearch();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openSearch, withSearch]);

  // Teclado: una sola animación translateY. Sube en el mismo instante del foco con la altura conocida y se corrige
  // (desde su posición y velocidad reales) cuando visualViewport informa de la altura exacta.
  const wrapRef = useRef<HTMLDivElement>(null);
  const [keys] = useState(() => new DockAnimator({ lift: LIFT_SPRING, hide: HIDE_SPRING }, { lift: 0, hide: 0 }));
  useEffect(() => () => keys.dispose(), [keys]);
  const hideDistance = useRef(0);
  useLayoutEffect(() => {
    keys.replace({
      wrap: {
        el: wrapRef.current,
        transform: (v) => `translateY(${px(v.lift + clamp01(v.hide) * hideDistance.current)})`,
        opacity: (v) => 1 - clamp01(v.hide),
      },
    });
  }, [keys]);
  useEffect(() => { if (keyboard > 0) storeKeyboardGuess(keyboard); }, [keyboard]);
  const [guess, setGuess] = useState(0);
  useEffect(() => {
    if (!focused) { setGuess(0); return; }
    setGuess(readKeyboardGuess());
    // Teclado físico (iPad, escritorio táctil): si no aparece ninguno, no se queda subido con la altura recordada.
    const late = window.setTimeout(() => setGuess(0), 1200);
    return () => window.clearTimeout(late);
  }, [focused]);
  const lift = focused ? -(keyboard || guess) : 0;
  const hide = keyboard > 0 && !focused;
  useLayoutEffect(() => {
    // Distancia para esconder el dock: solo hace falta cuando se esconde (leer offsetHeight fuerza maquetación).
    if (hide && wrapRef.current && !hideDistance.current) hideDistance.current = wrapRef.current.offsetHeight * 1.3;
    const moved = keys.retarget('lift', lift, reduceMotion);
    const hid = keys.retarget('hide', hide ? 1 : 0, reduceMotion);
    if (moved || hid) keys.plan();
  }, [keys, lift, hide, reduceMotion]);

  const capW = capsuleWidth(width || 390, withSearch);
  const bMax = searchMax(width || 390);

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-40">
      <div aria-hidden className="absolute inset-x-0 bottom-0 h-36 bg-gradient-to-t from-[var(--app-bg)]/25 via-[var(--app-bg)]/5 to-transparent" />
      <div
        ref={wrapRef}
        data-dock
        data-compact={shown ? '' : undefined}
        className="relative px-4 pb-[max(0.85rem,env(safe-area-inset-bottom))] pt-2"
        aria-hidden={hide || undefined}
      >
        <nav ref={boxRef} aria-label="Navegación" className="relative mx-auto w-full max-w-md" style={{ height: GLASS_H }}>
          {width > 0 && (
            <>
              {/* Cristal B (buscador) debajo de la cápsula: nace de su canto al separarse. */}
              {withSearch && <MorphGlass handle={glassB} span={bMax} height={GLASS_H} />}
              {/* Cristal A: cápsula → burbuja. Mismo material en todo el recorrido. */}
              <MorphGlass handle={glassA} span={capW} height={GLASS_H} pressed={pressed} />

              {/* Contenido de A: doble ventana redondeada (solo transforms). Nunca se deforma. */}
              <div ref={contentA} className="absolute left-0 top-0 overflow-hidden rounded-full" style={{ width: capW, height: GLASS_H }} {...pressHandlers}>
                <div ref={contentAInner} className="absolute left-0 top-0 overflow-hidden rounded-full" style={{ width: capW, height: GLASS_H }}>
                  <div ref={contentACounter} className="absolute left-0 top-0" style={{ width: capW, height: GLASS_H }}>
                    {active >= 0 && (
                      <span ref={indicatorRef} aria-hidden className="pointer-events-none absolute left-0" style={{ top: (GLASS_H - INDICATOR) / 2, width: INDICATOR, height: INDICATOR }}>
                        <span className="glass-indicator absolute inset-0 rounded-full" />
                      </span>
                    )}
                    {TABS.map((tab, index) => {
                      const Icon = tab.icon;
                      const isActive = tab.slot === active;
                      const hidden = shown && !isActive;
                      return (
                        <button
                          key={tab.id}
                          ref={(node) => { tabRefs.current[index] = node; }}
                          type="button"
                          aria-label={shown && isActive ? `${tab.label} · mostrar la navegación` : tab.label}
                          aria-current={isActive ? 'page' : undefined}
                          tabIndex={hidden ? -1 : 0}
                          aria-hidden={hidden || undefined}
                          onClick={() => {
                            if (tab.slot !== active) {
                              const next = tab.id as S;
                              setPicked(next);
                              startTransition(() => onChange(next));
                            }
                            else if (searching) closeSearch();
                            else if (shown) expandRef.current?.();
                            else scrollRef.current?.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
                          }}
                          className={cn(
                            'glass-label absolute left-0 top-0 grid place-items-center rounded-full transition-colors duration-500 ease-out',
                            isActive ? 'text-slate-950 dark:text-white' : 'text-slate-600 hover:text-slate-800 dark:text-slate-300 dark:hover:text-white',
                          )}
                          style={{ width: GLASS_H, height: GLASS_H, pointerEvents: hidden ? 'none' : 'auto' }}
                        >
                          <Icon size={20} strokeWidth={isActive ? 2.25 : 1.75} />
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Contenido de B: lupa en reposo; al abrirse, el campo del buscador único. Tocar la lupa solo lo despliega;
                  el foco (y el teclado) llega al tocar el campo ya desplegado. Con movimiento reducido la composición
                  cambia de golpe: se espera al clic para que la cámara no aparezca bajo el dedo antes de soltarlo. */}
              {withSearch && (
                <div ref={contentB} className="absolute left-0 top-0 overflow-hidden rounded-full" style={{ width: bMax, height: GLASS_H }}>
                  <div ref={contentBInner} className="absolute left-0 top-0 overflow-hidden rounded-full" style={{ width: bMax, height: GLASS_H }}>
                    <div ref={contentBCounter} className="absolute left-0 top-0" style={{ width: bMax, height: GLASS_H }}>
                      <label aria-label={shown ? undefined : 'Buscar'} className="pointer-events-auto flex h-full cursor-text items-center gap-2.5 pl-[18px] pr-2" style={{ width: bMax }}
                        onPointerDown={() => { if (!shown && !reduceMotion) setOpened(true); }}
                        onClick={(event) => {
                          if (fieldReady || (event.target as HTMLElement).closest('button')) return;
                          event.preventDefault(); // el toque que despliega el campo no lo enfoca
                          setOpened(true);
                        }}
                      >
                        <span className="glass-label grid shrink-0 place-items-center text-slate-600 dark:text-slate-300"><Search size={20} strokeWidth={1.9} /></span>
                        <span ref={typingRef} className="flex min-w-0 flex-1 items-center">
                          <input
                            ref={inputRef}
                            type="search"
                            enterKeyHint="search"
                            autoComplete="off"
                            spellCheck={false}
                            value={query}
                            aria-label={entry?.placeholder || 'Buscar'}
                            placeholder={entry?.placeholder || 'Buscar'}
                            onChange={(event) => control?.setQuery(event.target.value)}
                            tabIndex={shown ? 0 : -1}
                            style={{ pointerEvents: fieldReady ? 'auto' : 'none' }}
                            onFocus={() => setFocused(true)}
                            onBlur={() => { setFocused(false); setOpened(false); }}
                            onKeyDown={(event) => {
                              if (event.key === 'Escape') closeSearch();
                              if (event.key === 'Enter') inputRef.current?.blur();
                            }}
                            className="dock-search min-w-0 flex-1 bg-transparent text-[17px] font-medium text-slate-900 outline-none placeholder:text-slate-600 dark:text-white dark:placeholder:text-slate-300"
                          />
                          {query && (
                            <button type="button" onPointerDown={(event) => event.preventDefault()} onClick={() => control?.setQuery('')} aria-label="Borrar búsqueda" className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-slate-500 dark:text-slate-300">
                              <X size={17} />
                            </button>
                          )}
                        </span>
                      </label>
                    </div>
                  </div>
                </div>
              )}

              {/* Cámara: del centro de la cápsula a su posición independiente. Solo transforms; la sombra es una capa
                  propia que aparece con opacidad y la pulsación va en la cara interior (CSS :active). */}
              <button
                ref={camRef}
                type="button"
                onClick={onTicket}
                aria-label="Hacer una foto"
                className="dock-cam pointer-events-auto absolute left-0 top-0 z-10 rounded-full"
                style={{ width: GLASS_H, height: GLASS_H, transformOrigin: '0 0' }}
              >
                <span className="dock-cam-face relative grid h-full w-full place-items-center rounded-full">
                  <span ref={camShadowRef} aria-hidden className="absolute inset-0 rounded-full shadow-[0_10px_24px_-10px_rgb(15_23_42/0.5)]" />
                  <span className="dock-cam-fill absolute inset-0 rounded-full" />
                  <span ref={camIconRef} className="relative grid place-items-center text-white dark:text-slate-950">
                    <Camera size={18} strokeWidth={1.75} />
                  </span>
                </span>
              </button>
            </>
          )}
        </nav>
      </div>
    </div>
  );
}
