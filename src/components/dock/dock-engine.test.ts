/**
 * MACROFASE 03.5 — Muelle del dock: arranque suave, sin rebote, tiempos frente a la referencia medida en el vídeo de
 * Apple Music, e interrupciones con continuidad de posición y velocidad (invertir a mitad no salta ni se reinicia).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Spring } from './dock-engine.ts';
import { MORPH_PACE, MORPH_SPRING, NAV_SPRING, REFERENCE_COLLAPSE, springEase } from './dock-motion.ts';

const run = (conf: typeof MORPH_SPRING | typeof NAV_SPRING, from = 0, to = 1) => {
  const spring = new Spring(conf, from);
  spring.retarget(to, 0);
  return spring;
};
const firstAt = (spring: Spring, level: number) => { for (let t = 0; t < 2000; t += 1) if (spring.state(t).x >= level) return t; return Infinity; };

test('compactar: arranca sin tirón, no rebota y se asienta al ritmo de la referencia', () => {
  const spring = run(MORPH_SPRING);
  // Primer fotograma a 60 Hz y a 30 fps: como la referencia (3 %), no como el muelle anterior (6 %) ni el brusco (9 %).
  assert.ok(spring.state(16.7).x < 0.012, `16,7 ms: ${spring.state(16.7).x}`);
  assert.ok(spring.state(33.3).x < 0.045, `33 ms: ${spring.state(33.3).x}`);
  let max = 0;
  let previous = 0;
  for (let t = 0; t <= spring.end(); t += 1) {
    const { x } = spring.state(t);
    assert.ok(x >= previous - 1e-9, `retrocede en ${t} ms`);
    previous = x;
    max = Math.max(max, x);
  }
  assert.ok(max <= 1.0005, `rebote: ${max}`);
  // La referencia termina en 0,37 s (compactar) y 0,40 s (expandir). Desde el 2026-12-02 el propietario la quiere
  // más pausada: los mismos tiempos multiplicados por MORPH_PACE (1,2).
  assert.equal(MORPH_PACE, 1.2);
  const t90 = firstAt(spring, 0.9);
  const t99 = firstAt(spring, 0.99);
  assert.ok(t90 > 220 * MORPH_PACE && t90 < 300 * MORPH_PACE, `90 % a ${t90} ms`);
  assert.ok(t99 > 360 * MORPH_PACE && t99 < 460 * MORPH_PACE, `99 % a ${t99} ms`);
  assert.ok(spring.state(367 * MORPH_PACE).x > 0.97, `a ${367 * MORPH_PACE} ms: ${spring.state(367 * MORPH_PACE).x}`);
});

test('sigue la curva medida en el vídeo, con su ritmo más pausado (desviación acotada en cada fotograma)', () => {
  const spring = run(MORPH_SPRING);
  REFERENCE_COLLAPSE.forEach((reference, frame) => {
    const x = spring.state(((frame * 1000) / 30) * MORPH_PACE).x;
    assert.ok(Math.abs(x - reference) < 0.19, `fotograma ${frame}: ${x.toFixed(3)} frente a ${reference}`);
  });
});

test('invertir a mitad: posición y velocidad continuas, sin salto ni reinicio; vuelve sin pasarse', () => {
  for (const at of [40, 90, 150, 240, 330, 420]) {
    const spring = run(MORPH_SPRING);
    const before = spring.state(at);
    spring.retarget(0, at);
    const after = spring.state(at);
    assert.ok(Math.abs(after.x - before.x) < 1e-9 && Math.abs(after.v - before.v) < 1e-9, `salto al invertir en ${at} ms`);
    // Un milisegundo después sigue donde iba (la inercia no se pierde): nada de volver a empezar desde cero.
    const next = spring.state(at + 1);
    assert.ok(Math.abs(next.x - (before.x + before.v)) < 2e-4, `pierde la velocidad en ${at} ms`);
    let low = Infinity;
    let high = -Infinity;
    for (let t = at; t <= spring.end(); t += 1) { const { x } = spring.state(t); low = Math.min(low, x); high = Math.max(high, x); }
    assert.ok(low >= -0.0006, `se pasa del reposo al volver desde ${at} ms: ${low}`);
    assert.ok(high <= 1.0005);
    assert.equal(spring.state(spring.end() + 5).x, 0);
  }
});

test('varios cambios seguidos (scroll nervioso): siempre continuo y acaba en el último objetivo', () => {
  const spring = new Spring(MORPH_SPRING, 0);
  let now = 0;
  let last = spring.state(0);
  void last;
  for (const [dt, target] of [[0, 1], [30, 0], [25, 1], [60, 0], [15, 1], [200, 0], [10, 1]] as const) {
    now += dt;
    const here = spring.state(now);
    spring.retarget(target, now);
    const again = spring.state(now);
    assert.ok(Math.abs(again.x - here.x) < 1e-9 && Math.abs(again.v - here.v) < 1e-9);
    // Entre un cambio y el siguiente nunca se sale del recorrido (ni rebota fuera de 0..1).
    for (let t = now - dt; t <= now; t += 1) { const { x } = spring.state(t); assert.ok(x > -0.001 && x < 1.001, `fuera de recorrido: ${x}`); }
    last = here;
  }
  assert.equal(spring.state(spring.end() + 1).x, 1);
  assert.ok(spring.end() - now < 700 * MORPH_PACE);
});

test('muelle clásico sin `lead` (indicador): sin cambios; y la curva CSS acaba en 1', () => {
  const nav = run(NAV_SPRING, 0, 4);
  assert.ok(nav.state(33).x > 0.1, 'el indicador sigue saliendo en el mismo toque');
  assert.equal(nav.state(nav.end() + 1).x, 4);
  const ease = springEase(MORPH_SPRING);
  assert.ok(ease.duration > 380 * MORPH_PACE && ease.duration < 700 * MORPH_PACE);
  assert.ok(/1\)$/.test(ease.easing) || ease.easing.startsWith('cubic-bezier'));
});

test('reloj: retrasar el inicio desplaza la trayectoria entera; partir de un instante anterior no salta', () => {
  const spring = run(MORPH_SPRING);
  const before = spring.state(100).x;
  spring.shift(80); // la animación se vio empezar 80 ms después de calcularse
  assert.equal(spring.startedAt, 80);
  assert.ok(Math.abs(spring.state(180).x - before) < 1e-12);
  assert.equal(spring.state(40).x, 0);
  // Una trayectoria que no llegó a verse: el nuevo objetivo sale de su estado inicial, no de donde «iría».
  const unseen = run(MORPH_SPRING);
  unseen.retarget(0, 150, false, unseen.startedAt);
  assert.equal(unseen.state(150).x, 0);
  assert.equal(unseen.state(400).x, 0);
});
