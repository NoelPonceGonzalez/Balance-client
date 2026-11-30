import { useLayoutEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import '../src/index.css';
import { GlassLens } from '@/components/LiquidGlass';
import { MorphGlass, type GlassHandle } from '@/components/dock/MorphGlass';
import { DockAnimator } from '@/components/dock/dock-engine';
/**
 * Banco de equivalencia: arriba el cristal aprobado (GlassLens) con ancho `w`; abajo el del dock (MorphGlass) con su
 * ancho máximo `span` mostrando la forma de ancho `w` (solo transforms). Con w < span se comprueban los estados intermedios.
 */
const params = new URLSearchParams(location.search);
if (params.get('theme') === 'dark') document.documentElement.classList.add('dark');
const W = Number(params.get('w') || 288);
const SPAN = Math.max(W, Number(params.get('span') || W));
const bg = params.get('bg') === 'dark' ? '#0b0b0f' : params.get('bg') === 'white' ? '#ffffff'
  : 'repeating-linear-gradient(90deg,#22d3ee 0 36px,#a3e635 36px 72px,#f472b6 72px 108px,#111 108px 144px)';
function App() {
  const handle = useRef<GlassHandle | null>(null);
  useLayoutEffect(() => {
    const glass = handle.current;
    if (!glass) return;
    const engine = new DockAnimator({}, {});
    engine.replace(glass.tracks('test', () => ({ x: 16, w: W }), []));
    engine.plan();
    glass.refract(W);
    return () => engine.dispose();
  });
  return (<div style={{ position: 'relative', height: 300 }}>
    <div style={{ position: 'absolute', inset: 0, background: bg }} />
    <div style={{ position: 'absolute', left: 16, top: 30, width: W, height: 56 }} className="rounded-full">
      <div className="liquid-glass pointer-events-none absolute inset-0 rounded-full"><GlassLens /></div>
    </div>
    <div style={{ position: 'absolute', left: 0, top: 150, height: 56, width: '100%' }}><MorphGlass handle={handle} span={SPAN} height={56} /></div>
  </div>);
}
createRoot(document.getElementById('root')!).render(<App />);
