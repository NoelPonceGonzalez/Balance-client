/**
 * MOTOR DEL DOCK (compositor). Sustituye a los muelles de Motion que se integraban en requestAnimationFrame
 * y escribían estilos (clip-path, anchos, sombras) en cada fotograma desde el hilo principal.
 *
 * Cada vez que cambia un objetivo (compactar, cambiar de pestaña, pulsar, teclado) se hace UNA vez en JavaScript:
 *   1. se simula el muelle (mismos parámetros que antes) desde su posición y velocidad reales en ese instante;
 *   2. se muestrea la trayectoria (claves adaptativas, ≤ 0,3 px de error; D079) y, para cada elemento, se calcula su `transform` y su `opacity` en
 *      esos instantes con las mismas fórmulas de geometría de siempre (dock-motion.ts);
 *   3. se lanzan Web Animations (`element.animate`) con esos fotogramas e interpolación lineal.
 * El navegador anima `transform` y `opacity` en el compositor (Core Animation en iOS): siguen a la frecuencia de la
 * pantalla aunque el hilo principal esté ocupado con el scroll o con React, y no les afecta el límite de
 * requestAnimationFrame. Interrumpir (invertir a mitad) relanza desde la posición y velocidad reales del muelle.
 *
 * RELOJ (2026-12-02). La animación empieza cuando el navegador pinta su primer fotograma, no cuando se calculó. Antes
 * se le ponía como inicio el instante del cálculo: en un móvil lento, o con la pantalla ocupada (cambio de pestaña),
 * el primer fotograma llegaba 100–200 ms tarde y la animación aparecía ya empezada: se saltaba el arranque y una
 * parte del recorrido, y por eso unas veces parecía rapidísima y otras iba a trompicones. Ahora siempre se ve entera,
 * con su duración, y es el reloj del muelle el que se retrasa hasta el inicio real (`Spring.shift`), para que una
 * interrupción posterior siga saliendo de donde de verdad está el dock.
 */

export interface SpringConf {
  stiffness: number;
  damping: number;
  mass: number;
  restDelta?: number;
  restSpeed?: number;
  /**
   * Arranque suave (MACROFASE 03.5), en segundos. El muelle no persigue el objetivo directamente sino una guía que
   * llega a él con este retardo de primer orden: la fuerza nace en cero y crece, así que el movimiento empieza sin
   * tirón (aceleración inicial nula) y el final sigue siendo el de un muelle. Al interrumpir, posición, velocidad y
   * guía continúan desde su estado real. 0 o ausente: muelle clásico.
   */
  lead?: number;
}

/** Paso de muestreo de los fotogramas clave (ms): 120 Hz. Entre muestras el compositor interpola en línea recta. */
const STEP = 1000 / 120;
/** Separación máxima entre fotogramas clave (ms). */
const MAX_GAP = 120;
/** Paso de integración del muelle (s). */
const DT = 1 / 1000;
const MAX_MS = 2500;

export class Spring {
  /** Posición (unidades), velocidad (unidades/ms) y guía cada milisegundo desde t0. */
  private t0 = 0;
  private xs: Float64Array | null = null;
  private vs: Float64Array | null = null;
  private gs: Float64Array | null = null;
  private resting: number;
  private conf: SpringConf;

  constructor(conf: SpringConf, initial: number) {
    this.conf = conf;
    this.resting = initial;
  }

  /** Posición, velocidad (unidades/ms) y guía en el instante t (ms, reloj de performance.now()). */
  state(t: number): { x: number; v: number; g: number } {
    const { xs, vs, gs } = this;
    if (!xs || !vs || !gs) return { x: this.resting, v: 0, g: this.resting };
    const at = t - this.t0;
    if (at <= 0) return { x: xs[0], v: vs[0], g: gs[0] };
    const i = Math.floor(at);
    if (i >= xs.length - 1) return { x: this.resting, v: 0, g: this.resting };
    const k = at - i;
    return { x: xs[i] + (xs[i + 1] - xs[i]) * k, v: vs[i] + (vs[i + 1] - vs[i]) * k, g: gs[i] + (gs[i + 1] - gs[i]) * k };
  }

  /** Fin de la trayectoria actual (ms); 0 si está en reposo. */
  end(): number {
    return this.xs ? this.t0 + this.xs.length - 1 : 0;
  }

  get target(): number {
    return this.resting;
  }

  /**
   * Error admitido al interpolar en línea recta entre fotogramas clave (unidades del muelle). 2026-12-02: de 2 a 5
   * veces `restDelta` (≤ 0,75 px en el recorrido más largo, invisible en movimiento): 19 claves por elemento en vez
   * de 33, y preparar la animación cuesta la mitad en un móvil lento (el dock arranca antes).
   */
  get tolerance(): number {
    return (this.conf.restDelta ?? 0.001) * 5;
  }

  /** Inicio de la trayectoria actual (ms). */
  get startedAt(): number {
    return this.t0;
  }

  /** Retrasa el reloj de la trayectoria: la animación que la muestra empezó `ms` después de calcularse. */
  shift(ms: number) {
    if (this.xs && ms > 0) this.t0 += ms;
  }

  /**
   * Nuevo objetivo desde el estado real en `now`. `jump`: sin animación (movimiento reducido). `stateAt`: instante
   * del que se toma el estado de partida, si no es `now` (una trayectoria cuya animación aún no ha llegado a verse).
   */
  retarget(target: number, now: number, jump = false, stateAt = now) {
    const { x, v, g } = this.state(stateAt);
    this.resting = target;
    if (jump || (Math.abs(x - target) < 1e-6 && Math.abs(v) < 1e-9 && Math.abs(g - target) < 1e-6)) {
      this.xs = null;
      this.vs = null;
      this.gs = null;
      return;
    }
    const { stiffness: k, damping: c, mass: m } = this.conf;
    const lead = this.conf.lead && this.conf.lead > 0 ? this.conf.lead : 0;
    const restDelta = this.conf.restDelta ?? 0.001;
    const restSpeed = this.conf.restSpeed ?? 0.01;
    const xs: number[] = [x];
    const vs: number[] = [v];
    const gs: number[] = [lead ? g : target];
    let pos = x;
    let vel = v * 1000; // unidades/s
    let guide = lead ? g : target;
    // Euler semiimplícito a 1 ms: estable y de sobra exacto para estos muelles.
    for (let ms = 1; ms <= MAX_MS; ms += 1) {
      if (lead) guide += ((target - guide) / lead) * DT;
      vel += ((-k * (pos - guide) - c * vel) / m) * DT;
      pos += vel * DT;
      xs.push(pos);
      vs.push(vel / 1000);
      gs.push(guide);
      if (Math.abs(pos - target) < restDelta && Math.abs(vel) < restSpeed && Math.abs(guide - target) < restDelta) break;
    }
    xs[xs.length - 1] = target;
    vs[vs.length - 1] = 0;
    gs[gs.length - 1] = target;
    this.t0 = now;
    this.xs = Float64Array.from(xs);
    this.vs = Float64Array.from(vs);
    this.gs = Float64Array.from(gs);
  }
}

export type Values = Record<string, number>;

export interface Track {
  /** Elemento animado. Su transform y su opacidad se calculan juntos. */
  el: HTMLElement | SVGElement | null;
  transform?: (v: Values) => string;
  opacity?: (v: Values) => number;
  /** Muelles de los que depende (por defecto, todos): solo se relanza si cambia alguno de ellos. */
  deps?: string[];
}

interface LiveTrack extends Track {
  anim: Animation | null;
}

const sameAll = (list: string[]) => list.every((item) => item === list[0]);

export class DockAnimator {
  private springs: Record<string, Spring> = {};
  private tracks = new Map<string, LiveTrack>();
  /** Muelles cuya trayectoria aún no se ha visto empezar: nombre → plan que la lanzó (−1: todavía sin lanzar). */
  private unseen = new Map<string, number>();
  private planId = 0;
  /**
   * Se llama una vez por cada `plan()` con el instante de inicio y el de reposo (reloj de performance.now()), para lo
   * que no puede ir al compositor (refracción SVG). F.3.A: antes era un requestAnimationFrame durante todo el
   * movimiento; cada fotograma del hilo principal obligaba al navegador a recalcular los estilos de todos los elementos
   * animados del dock (~10 ms por fotograma en un Android medio). Sin bucle, el movimiento lo pinta solo el compositor.
   */
  onPlan: ((now: number, end: number) => void) | null = null;

  constructor(confs: Record<string, SpringConf>, initial: Values) {
    for (const name of Object.keys(confs)) this.springs[name] = new Spring(confs[name], initial[name] ?? 0);
  }

  values(t = performance.now()): Values {
    const out: Values = {};
    for (const name in this.springs) out[name] = this.springs[name].state(t).x;
    return out;
  }

  target(name: string) {
    return this.springs[name].target;
  }

  /** Sustituye todas las pistas (geometría, pantalla o pestaña nuevas). No anima: llama a `plan()` después. */
  replace(tracks: Record<string, Track>) {
    for (const track of this.tracks.values()) track.anim?.cancel();
    this.tracks.clear();
    for (const id of Object.keys(tracks)) this.tracks.set(id, { ...tracks[id], anim: null });
  }

  /** Cambia el objetivo de un muelle sin relanzar nada (para agrupar varios cambios en un solo `plan()`). */
  retarget(name: string, target: number, jump = false) {
    const spring = this.springs[name];
    if (!jump && spring.target === target) return false;
    const now = performance.now();
    // Si su animación anterior no llegó a pintarse, el dock sigue donde estaba al lanzarla.
    spring.retarget(target, now, jump, this.unseen.has(name) ? spring.startedAt : now);
    if (jump) this.unseen.delete(name);
    else this.unseen.set(name, -1);
    return true;
  }

  /** Cambia el objetivo de un muelle y relanza solo los elementos que dependen de él. */
  set(name: string, target: number, jump = false) {
    if (this.retarget(name, target, jump)) this.plan([name]);
  }

  /** Calcula y lanza las animaciones desde el estado actual. `changed`: solo las pistas que dependan de esos muelles. */
  plan(changed?: string[]) {
    const now = performance.now();
    let end = 0;
    for (const name in this.springs) end = Math.max(end, this.springs[name].end());
    const horizon = Math.max(0, end - now);
    const affected = [...this.tracks.values()].filter((track) => !changed || !track.deps || track.deps.some((dep) => changed.includes(dep)));
    const id = (this.planId += 1);
    // Este plan se hace cargo de los muelles recién cambiados (y de todos los pendientes, si relanza todas las pistas).
    for (const [name, owner] of this.unseen) if (owner === -1 || !changed) this.unseen.set(name, id);
    if (horizon < STEP) {
      for (const [name, owner] of this.unseen) if (owner === id) this.unseen.delete(name);
      const v = this.values(end + 1);
      for (const track of affected) {
        track.anim?.cancel();
        track.anim = null;
        this.settle(track, v);
      }
      this.onPlan?.(now, now);
      return;
    }
    // Fotogramas clave adaptativos (D079): antes, uno cada 8,3 ms durante todo el recorrido (~140 por elemento y
    // ~5.000 en total al compactar): crearlos bloqueaba ~30 ms el hilo principal de un Android barato justo al empezar.
    // Ahora solo donde la curva lo necesita: entre dos claves, la recta no se separa de ningún muelle más que su
    // tolerancia (≤ 0,3 px). El compositor sigue interpolando a la frecuencia de la pantalla.
    const times = this.keyTimes(now, horizon);
    const offsets = times.map((dt) => dt / horizon);
    const samples = times.map((dt) => this.values(now + dt));
    const last = samples[samples.length - 1];
    // Todas se crean en la misma tarea: el navegador las arranca juntas, en el primer fotograma que las pinta.
    let first: Animation | null = null;
    for (const track of affected) {
      track.anim?.cancel();
      track.anim = null;
      const el = track.el;
      if (!el) continue;
      const transforms = track.transform ? samples.map(track.transform) : null;
      const opacityOf = track.opacity;
      const opacities = opacityOf ? samples.map((v) => opacityOf(v).toFixed(4)) : null;
      // El estilo final queda puesto debajo de la animación: al terminar no hay salto ni depende de `fill`.
      this.settle(track, last);
      if ((!transforms || sameAll(transforms)) && (!opacities || sameAll(opacities))) continue;
      // Solo las propiedades que cambian: una opacidad animada (aunque valga 1) convierte al elemento en raíz del
      // backdrop-filter de sus descendientes y el cristal dejaría de ver lo que tiene detrás.
      const moveT = transforms && !sameAll(transforms) ? transforms : null;
      const moveO = opacities && !sameAll(opacities) ? opacities : null;
      const frames: Keyframe[] = offsets.map((offset, i) => {
        const frame: Keyframe = { offset };
        if (moveT) frame.transform = moveT[i];
        if (moveO) frame.opacity = moveO[i];
        return frame;
      });
      const anim = el.animate(frames, { duration: horizon, easing: 'linear', fill: 'backwards' });
      first ??= anim;
      track.anim = anim;
      anim.onfinish = () => {
        if (track.anim === anim) track.anim = null;
      };
    }
    this.onPlan?.(now, now + horizon);
    if (!first) {
      for (const [name, owner] of this.unseen) if (owner === id) this.unseen.delete(name);
      return;
    }
    // Inicio real: el reloj de los muelles de este plan se retrasa lo que haya tardado el primer fotograma.
    first.ready.then((anim) => {
      const start = anim.startTime;
      const delay = typeof start === 'number' ? start - now : 0;
      let moved = false;
      for (const [name, owner] of this.unseen) {
        if (owner !== id) continue;
        this.unseen.delete(name);
        if (delay > 0) { this.springs[name].shift(delay); moved = true; }
      }
      if (moved && delay > 4 && id === this.planId) this.onPlan?.(now + delay, now + delay + horizon);
    }).catch(() => { /* cancelada: otro plan la ha relevado y se hace cargo */ });
  }

  /** Instantes (ms desde `now`) de los fotogramas clave: siempre 0 y `horizon`; entre medias, los mínimos necesarios. */
  private keyTimes(now: number, horizon: number): number[] {
    const names = Object.keys(this.springs);
    const at = (dt: number) => names.map((name) => this.springs[name].state(now + dt).x);
    const tol = names.map((name) => this.springs[name].tolerance);
    const times = [0];
    let from = 0;
    let a = at(0);
    while (from < horizon) {
      // Se alarga el tramo mientras la recta [from, to] siga cerca de la curva (comprobado cada 4 ms) y ≤ 120 ms.
      let to = Math.min(horizon, from + STEP);
      let best = to;
      let bestValues = at(to);
      while (to < horizon) {
        const next = Math.min(horizon, to + STEP, from + MAX_GAP);
        if (next === to) break;
        const b = at(next);
        let ok = true;
        for (let probe = from + 4; probe < next && ok; probe += 4) {
          const k = (probe - from) / (next - from);
          const mid = at(probe);
          for (let i = 0; i < names.length; i += 1) {
            if (Math.abs(a[i] + (b[i] - a[i]) * k - mid[i]) > tol[i]) { ok = false; break; }
          }
        }
        if (!ok) break;
        to = next;
        best = next;
        bestValues = b;
      }
      times.push(best);
      from = best;
      a = bestValues;
    }
    return times;
  }

  private settle(track: Track, v: Values) {
    const el = track.el;
    if (!el) return;
    if (track.transform) el.style.transform = track.transform(v);
    if (track.opacity) el.style.opacity = track.opacity(v).toFixed(4);
  }

  dispose() {
    this.onPlan = null;
    for (const track of this.tracks.values()) track.anim?.cancel();
    this.tracks.clear();
  }
}

/** Formato corto y estable de píxeles para los fotogramas. */
export const px = (value: number) => `${value.toFixed(2)}px`;
