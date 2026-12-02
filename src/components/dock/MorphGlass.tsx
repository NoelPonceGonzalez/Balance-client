/**
 * GLASS MATERIAL + GLASS GEOMETRY del dock, versión compositor (sustituye a GlassCapsule).
 *
 * Mismo material Liquid Glass aprobado (clase .liquid-glass, variables --glass-*, mapa óptico de LiquidGlass.tsx).
 * Ninguna capa cambia de tamaño ni de recorte durante el movimiento: la forma de ancho `w` (entre 56 px y el
 * ancho fijo W) se obtiene solo con transforms, que el navegador anima en el compositor.
 *
 *  · óptica         → ventana redondeada desplazada w − W (cantos derechos); dentro, la capa óptica contradesplazada
 *                     con sus propios cantos izquierdos redondeados. La intersección es exactamente la cápsula [0, w].
 *                     Es el BISEL del cristal: el fondo llega casi nítido (y curvado donde hay refracción SVG).
 *  · núcleo         → la misma construcción, metida BEZEL px hacia dentro: la cápsula [BEZEL, w − BEZEL]. Lleva el
 *                     desenfoque y el tinte del interior. Entre el núcleo y el canto queda un anillo donde el fondo
 *                     pasa más limpio: el grosor del cristal sale del propio fondo, no de un trazo blanco. El tinte
 *                     mínimo de ese anillo lo pintan las piezas del canto (--glass-bezel), sin capa propia.
 *  · velo           → «doble ventana»: la misma ventana fija y otra redondeada desplazada w − W; el velo (::before del
 *                     material, degradados en %) se contradesplaza y va escalado en X por w / W: idéntico a pintarlo
 *                     con ancho w.
 *  · canto          → dos piezas del material entero de ancho W (reflejos internos, canto especular y grosor): la
 *                     izquierda anclada en 0 y la derecha desplazada para que su extremo caiga en w, cada una vista
 *                     por una ventana que se reparte la forma en w / 2, fundidas en 16 px con máscaras complementarias
 *                     sumadas (plus-lighter): la unión no tiene costura.
 *  · sombra         → en movimiento, la sombra del material en otras dos piezas iguales, fundidas igual.
 *  · reposos        → la pieza entera de ancho W y la burbuja exacta de 56 px relevan a las dos piezas en los últimos
 *                     6 px: en reposo no hay unión y el cristal queda idéntico al aprobado.
 * La refracción SVG (solo Chromium) sí depende de w: se actualiza por requestAnimationFrame solo mientras hay
 * movimiento (DockAnimator.onFrame). En iOS no existe y todo el movimiento va en el compositor.
 */
import { memo, useEffect, useId, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { canRefract, displacementMap } from '@/components/LiquidGlass';
import { clamp01, smooth } from '@/components/dock/dock-motion';
import { px, type Track, type Values } from '@/components/dock/dock-engine';
import { cn } from '@/lib/utils';

const ONLY_R = '1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0';
const ONLY_G = '0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0';
const ONLY_B = '0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0';

/** Márgenes de las ventanas de la sombra para que no quede recortada. */
const SHADOW_X = 48;
const SHADOW_TOP = 24;
const SHADOW_BOTTOM = 56;
/**
 * Mitad del tramo en el que las dos piezas (canto y sombra) se funden: máscaras complementarias y la pieza derecha se
 * suma con `plus-lighter` dentro de un grupo aislado, así L·a + R·(1 − a) = L exacto. No queda ninguna línea en la unión,
 * caiga donde caiga entre píxeles. (Sin `plus-lighter`, la mezcla normal deja solo un leve matiz, nunca una línea.)
 */
const FADE = 8;

/**
 * Anchura del bisel (px) para un cristal de alto h: el anillo perimetral que queda fuera del núcleo.
 * En la referencia (Apple Music, iOS 26) la franja del canto mide ≈ 7–8 % del alto de la barra. Con 56 px son 4 px:
 * el núcleo (48 px) coincide con el alto del indicador de la pestaña activa.
 */
export const bezelOf = (h: number) => Math.max(3, Math.round(h * 0.07));

type Optics = { strength: number; blur: number; dispersion: number };

const num = (style: CSSStyleDeclaration, name: string, fallback: number) => {
  const value = parseFloat(style.getPropertyValue(name));
  return Number.isFinite(value) ? value : fallback;
};

/** Mapas fijos: la cápsula entera de ancho W (base) y el círculo cuya mitad derecha sigue al canto derecho. */
function capsuleMaps(W: number, h: number) {
  const r = Math.floor(h / 2);
  // La curvatura se concentra en el perímetro (antes 42 % del alto: el fondo se movía hasta casi el centro y los
  // textos de detrás se veían dobles). Con 30 % el centro queda limpio y la refracción se lee como el canto.
  const bezel = Math.max(6, Math.round(h * 0.3));
  return { cap: displacementMap(h, h, r, bezel), full: displacementMap(W, h, r, bezel) };
}

/** Variables ópticas del tema: se leen al montar y al cambiar de tema (nunca por fotograma). */
function useOptics(probe: RefObject<HTMLElement | null>): Optics | null {
  const [optics, setOptics] = useState<Optics | null>(null);
  useEffect(() => {
    const host = probe.current;
    if (!canRefract || !host) return;
    const read = () => {
      const style = getComputedStyle(host);
      const next = { strength: num(style, '--glass-refraction-strength', 14), blur: num(style, '--glass-blur', 16), dispersion: num(style, '--glass-dispersion', 0) };
      setOptics((prev) => (prev && prev.strength === next.strength && prev.blur === next.blur && prev.dispersion === next.dispersion ? prev : next));
    };
    read();
    const theme = new MutationObserver(read);
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => theme.disconnect();
  }, [probe]);
  return optics;
}

/** Máscara de cada mitad de la sombra: se funden en [split − FADE, split + FADE] con pesos que suman 1. */
function fadeMask(side: 'left' | 'right') {
  const image = side === 'left'
    ? `linear-gradient(to right, #000 calc(100% - ${2 * FADE}px), transparent)`
    : `linear-gradient(to right, transparent, #000 ${2 * FADE}px)`;
  return { WebkitMaskImage: image, maskImage: image };
}

export interface GlassShape {
  /** Posición del canto izquierdo (px, coordenadas del dock). */
  x: number;
  /** Ancho actual de la forma (px). */
  w: number;
  /** Deformación (1 = ninguna), alrededor del centro de la forma. */
  sx?: number;
  sy?: number;
}

export interface GlassHandle {
  /** Pistas del motor para una forma que depende de los muelles. */
  tracks: (id: string, shape: (v: Values) => GlassShape, deps: string[]) => Record<string, Track>;
  /** Refracción (solo Chromium): ajusta el mapa al ancho actual. Barato y sin React. */
  refract: (w: number) => void;
}

export const MorphGlass = memo(function MorphGlass({ span, height, pressed = false, handle }: {
  /** Ancho máximo (fijo) de esta forma. */
  span: number;
  height: number;
  pressed?: boolean;
  handle: RefObject<GlassHandle | null>;
}) {
  const h = Math.round(height);
  const half = Math.floor(h / 2);
  const W = Math.max(h, Math.round(span));
  const bezel = bezelOf(h);
  const id = `glass-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const rootRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const counterRef = useRef<HTMLDivElement>(null);
  const opticsWinRef = useRef<HTMLDivElement>(null);
  const opticsCounterRef = useRef<HTMLDivElement>(null);
  const opticsRef = useRef<HTMLDivElement>(null);
  const coreWinRef = useRef<HTMLDivElement>(null);
  const coreCounterRef = useRef<HTMLDivElement>(null);
  const veloRef = useRef<HTMLDivElement>(null);
  const edgesRef = useRef<HTMLDivElement>(null);
  const lwinRef = useRef<HTMLDivElement>(null);
  const lboxRef = useRef<HTMLDivElement>(null);
  const rwinRef = useRef<HTMLDivElement>(null);
  const rboxRef = useRef<HTMLDivElement>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const fullRef = useRef<HTMLDivElement>(null);
  const dlwinRef = useRef<HTMLDivElement>(null);
  const dlboxRef = useRef<HTMLDivElement>(null);
  const drwinRef = useRef<HTMLDivElement>(null);
  const drboxRef = useRef<HTMLDivElement>(null);
  const capRightRef = useRef<SVGFEOffsetElement>(null);
  const optics = useOptics(opticsRef);
  const refract = canRefract && optics ? optics : null;

  /** Último ancho pedido a la refracción: se reaplica cuando el filtro aparece o cambia de tema. */
  const shownW = useRef(W);
  useLayoutEffect(() => {
    let last = -1;
    const clampW = (w: number) => Math.min(W, Math.max(h, w));
    handle.current = {
      tracks: (key, shape, deps) => {
        const split = (w: number) => Math.min(W / 2, Math.max(half, w / 2));
        const wOf = (v: Values) => clampW(shape(v).w);
        // Relevos: en los dos reposos (w = 56 y w = W) se ve una pieza entera del material, sin unión; las dos piezas
        // solo aparecen mientras la forma está entre medias.
        const relay = (v: Values) => smooth(clamp01((wOf(v) - h) / 6));
        const relayFull = (v: Values) => smooth(clamp01((W - wOf(v)) / 6));
        // Las dos piezas del canto se tocan en `split`: esa línea se lleva a un píxel físico exacto (desplazando el
        // conjunto menos de un píxel). Si cae entre dos píxeles, ambos bordes se suavizan y queda un hilo visible.
        const dpr = window.devicePixelRatio || 1;
        const base = rootRef.current?.parentElement?.getBoundingClientRect().left ?? 0;
        return {
          [`${key}.root`]: {
            el: rootRef.current,
            deps,
            transform: (v) => {
              const s = shape(v);
              const w = clampW(s.w);
              const sx = s.sx ?? 1;
              const sy = s.sy ?? 1;
              const tx = s.x + (w / 2) * (1 - sx);
              const seam = base + tx + sx * split(w);
              const snapped = tx + Math.round(seam * dpr) / dpr - seam;
              return `translate(${snapped.toFixed(3)}px, ${px(half * (1 - sy))}) scale(${sx.toFixed(5)}, ${sy.toFixed(5)})`;
            },
          },
          [`${key}.opticsWin`]: { el: opticsWinRef.current, deps, transform: (v) => `translateX(${px(wOf(v) - W)})` },
          [`${key}.opticsCounter`]: { el: opticsCounterRef.current, deps, transform: (v) => `translateX(${px(W - wOf(v))})` },
          // Núcleo: misma pareja ventana / contradesplazamiento que la óptica (mismas curvas, mismo compositor).
          [`${key}.coreWin`]: { el: coreWinRef.current, deps, transform: (v) => `translateX(${px(wOf(v) - W)})` },
          [`${key}.coreCounter`]: { el: coreCounterRef.current, deps, transform: (v) => `translateX(${px(W - wOf(v))})` },
          [`${key}.inner`]: { el: innerRef.current, deps, transform: (v) => `translateX(${px(wOf(v) - W)})` },
          [`${key}.counter`]: { el: counterRef.current, deps, transform: (v) => `translateX(${px(W - wOf(v))})` },
          [`${key}.velo`]: { el: veloRef.current, deps, transform: (v) => `scaleX(${(wOf(v) / W).toFixed(5)})` },
          [`${key}.edges`]: { el: edgesRef.current, deps, opacity: (v) => Math.min(relay(v), relayFull(v)) },
          [`${key}.full`]: { el: fullRef.current, deps, opacity: (v) => 1 - relayFull(v) },
          [`${key}.lwin`]: { el: lwinRef.current, deps, transform: (v) => `translateX(${px(split(wOf(v)) - W / 2)})` },
          [`${key}.lbox`]: { el: lboxRef.current, deps, transform: (v) => `translateX(${px(W / 2 - split(wOf(v)))})` },
          [`${key}.rwin`]: { el: rwinRef.current, deps, transform: (v) => `translateX(${px(split(wOf(v)))})` },
          [`${key}.rbox`]: { el: rboxRef.current, deps, transform: (v) => { const w = wOf(v); return `translateX(${px(w - W - split(w))})`; } },
          [`${key}.dlwin`]: { el: dlwinRef.current, deps, transform: (v) => `translateX(${px(split(wOf(v)) - W / 2)})` },
          [`${key}.dlbox`]: { el: dlboxRef.current, deps, transform: (v) => `translateX(${px(W / 2 - split(wOf(v)))})` },
          [`${key}.drwin`]: { el: drwinRef.current, deps, transform: (v) => `translateX(${px(split(wOf(v)))})` },
          [`${key}.drbox`]: { el: drboxRef.current, deps, transform: (v) => { const w = wOf(v); return `translateX(${px(w - W - split(w))})`; } },
          [`${key}.bubble`]: { el: bubbleRef.current, deps, opacity: (v) => 1 - relay(v) },
        };
      },
      refract: (w) => {
        shownW.current = w;
        if (!refract) return;
        const right = Math.round(clampW(w));
        if (right === last) return;
        last = right;
        // La óptica ocupa [0, w] en sus coordenadas: el canto izquierdo es fijo y el derecho sigue a w.
        capRightRef.current?.setAttribute('dx', String(right - h));
        capRightRef.current?.setAttribute('x', String(right - half));
      },
    };
    handle.current.refract(shownW.current);
    return () => {
      handle.current = null;
    };
  }, [handle, W, h, half, refract]);

  const maps = refract ? capsuleMaps(W, h) : null;
  const scale = (refract?.strength ?? 0) * 2;
  const edge = cn('liquid-glass absolute left-0 rounded-full', pressed && 'is-pressed');

  return (
    <div ref={rootRef} aria-hidden data-glass className="pointer-events-none absolute left-0 top-0" style={{ width: W, height: h, transformOrigin: '0 0', ['--glass-bezel' as string]: `${bezel}px` }}>
      {maps && refract ? (
        <svg width="0" height="0" focusable="false" className="pointer-events-none absolute h-0 w-0 overflow-hidden">
          <filter id={id} x="0" y="0" width={W} height={h} filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
            <feGaussianBlur in="SourceGraphic" stdDeviation={refract.blur} edgeMode="duplicate" result="soft" />
            {/* Base fija (canto izquierdo y franja de la cápsula entera) y encima solo el canto derecho, que se mueve.
                Nada de la base cambia por fotograma: Chromium no siempre vuelve a pintar un feTile cuyo ancho cambia y
                en movimiento dejaba un bloque sin refracción con bordes rectos (rayas verticales). */}
            <feImage href={maps.full} x="0" y="0" width={W} height={h} preserveAspectRatio="none" result="full" />
            <feImage href={maps.cap} x="0" y="0" width={h} height={h} preserveAspectRatio="none" result="cap" />
            <feOffset ref={capRightRef} in="cap" dx={W - h} dy="0" x={W - half} y="0" width={half} height={h} result="capR" />
            <feMerge result="map">
              <feMergeNode in="full" />
              <feMergeNode in="capR" />
            </feMerge>
            {refract.dispersion > 0 ? (
              <>
                <feDisplacementMap in="soft" in2="map" scale={scale * (1 - refract.dispersion)} xChannelSelector="R" yChannelSelector="G" result="dr" />
                <feColorMatrix in="dr" type="matrix" values={ONLY_R} result="red" />
                <feDisplacementMap in="soft" in2="map" scale={scale} xChannelSelector="R" yChannelSelector="G" result="dg" />
                <feColorMatrix in="dg" type="matrix" values={ONLY_G} result="green" />
                <feDisplacementMap in="soft" in2="map" scale={scale * (1 + refract.dispersion)} xChannelSelector="R" yChannelSelector="G" result="db" />
                <feColorMatrix in="db" type="matrix" values={ONLY_B} result="blue" />
                <feBlend in="red" in2="green" mode="screen" result="rg" />
                <feBlend in="rg" in2="blue" mode="screen" />
              </>
            ) : (
              <feDisplacementMap in="soft" in2="map" scale={scale} xChannelSelector="R" yChannelSelector="G" />
            )}
          </filter>
        </svg>
      ) : null}

      {/* Óptica (backdrop-filter): una sola ventana redondeada desplazada w − W (cantos derechos) y la capa contradesplazada
          con sus propios cantos izquierdos. Chromium solo aplica al backdrop-filter un recorte redondeado de los
          antepasados y toma el origen del filtro en el canto visible izquierdo: así ambos coinciden con la capa. */}
      <div ref={opticsWinRef} data-glass-window className="absolute left-0 top-0 overflow-hidden rounded-full" style={{ width: W, height: h }}>
        <div ref={opticsCounterRef} data-glass-layer className="absolute left-0 top-0" style={{ width: W, height: h }}>
          <div
            ref={opticsRef}
            data-part="optics"
            data-refract={refract ? '' : undefined}
            className="liquid-glass absolute left-0 top-0"
            style={{ width: W, height: h, borderRadius: `${half}px 0 0 ${half}px`, ['--lens' as string]: refract ? `url(#${id})` : undefined }}
          />
        </div>
      </div>
      {/* Núcleo: el interior del cristal (desenfoque y tinte), metido `bezel` px. Va después de la óptica: su fondo es
          lo que la óptica ya ha dejado pasar. Fuera de él, hasta el canto, queda el bisel. */}
      <div ref={coreWinRef} data-glass-window className="absolute overflow-hidden rounded-full" style={{ left: bezel, top: bezel, width: W - 2 * bezel, height: h - 2 * bezel }}>
        <div ref={coreCounterRef} data-glass-layer className="absolute left-0 top-0" style={{ width: W - 2 * bezel, height: h - 2 * bezel }}>
          <div
            data-part="core"
            data-refract={refract ? '' : undefined}
            className="liquid-glass absolute left-0 top-0"
            style={{ width: W - 2 * bezel, height: h - 2 * bezel, borderRadius: `${half - bezel}px 0 0 ${half - bezel}px` }}
          />
        </div>
      </div>
      {/* Velo: doble ventana (fija [0, W] + desplazada w − W), contradesplazado y escalado en X por w / W. */}
      <div data-glass-window className="absolute left-0 top-0 overflow-hidden rounded-full" style={{ width: W, height: h }}>
        <div ref={innerRef} data-glass-window className="absolute left-0 top-0 overflow-hidden rounded-full" style={{ width: W, height: h }}>
          <div ref={counterRef} data-glass-layer className="absolute left-0 top-0" style={{ width: W, height: h }}>
            <div ref={veloRef} data-part="velo" className={cn('liquid-glass absolute left-0 top-0', pressed && 'is-pressed')} style={{ width: W, height: h, transformOrigin: '0 0' }} />
          </div>
        </div>
      </div>

      {/* En movimiento: canto y grosor en dos piezas del material entero que se reparten la forma en w / 2 (ventanas
          del alto del cristal) y la sombra exterior en una capa propia escalada en X, sin uniones. */}
      <div ref={edgesRef} data-glass-layer className="absolute left-0 top-0 isolate" style={{ width: W, height: h }}>
        <div ref={dlwinRef} data-glass-window className="absolute overflow-hidden" style={{ left: -SHADOW_X, top: -SHADOW_TOP, width: W / 2 + SHADOW_X + FADE, height: h + SHADOW_TOP + SHADOW_BOTTOM, ...fadeMask('left') }}>
          <div ref={dlboxRef} aria-hidden className="dock-drop absolute rounded-full" style={{ left: SHADOW_X, top: SHADOW_TOP, width: W, height: h }} />
        </div>
        <div ref={drwinRef} data-glass-window data-glass-add className="absolute overflow-hidden" style={{ left: -FADE, top: -SHADOW_TOP, width: W + SHADOW_X + FADE, height: h + SHADOW_TOP + SHADOW_BOTTOM, ...fadeMask('right') }}>
          <div ref={drboxRef} aria-hidden className="dock-drop absolute rounded-full" style={{ left: FADE, top: SHADOW_TOP, width: W, height: h }} />
        </div>
        <div ref={lwinRef} data-glass-window className="absolute top-0 overflow-hidden" style={{ left: -SHADOW_X, width: W / 2 + SHADOW_X + FADE, height: h, ...fadeMask('left') }}>
          <div ref={lboxRef} data-part="edge" className={cn(edge, 'top-0')} style={{ left: SHADOW_X, width: W, height: h }} />
        </div>
        <div ref={rwinRef} data-glass-window data-glass-add className="absolute top-0 overflow-hidden" style={{ left: -FADE, width: W + SHADOW_X + FADE, height: h, ...fadeMask('right') }}>
          <div ref={rboxRef} data-part="edge" className={cn(edge, 'top-0')} style={{ left: FADE, width: W, height: h }} />
        </div>
      </div>
      {/* Pieza entera (W) y burbuja exacta (56 px): relevan a las dos piezas en cada reposo. */}
      <div ref={fullRef} data-part="edge" className={cn(edge, 'top-0')} style={{ width: W, height: h }} />
      <div ref={bubbleRef} data-part="edge" className={cn(edge, 'top-0')} style={{ width: h, height: h }} />
    </div>
  );
});
