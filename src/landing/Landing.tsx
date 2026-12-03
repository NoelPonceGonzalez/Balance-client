/**
 * MACROFASE 08 (D) — Página pública de Balance. Separada de la app (entrada propia: landing/index.html), no
 * publicada y sin dominio. Mismo sistema visual que la app (tinta #1c1915, blancos, grises slate, esquinas grandes,
 * el logo de siempre), sin plantilla genérica de SaaS. Las «capturas» son composiciones con datos inventados: ni
 * datos reales ni marcas de terceros. Los precios se marcan como provisionales; nada promete rentabilidad.
 */
import { useState, type ReactNode } from 'react';
import { Mark } from '@/components/Mark';
import { cn } from '@/lib/utils';

const APP = '/';
const DEMO = '/?demo=1';

function Phone({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('relative mx-auto w-[260px] rounded-[44px] bg-[#1c1915] p-[10px] shadow-[0_30px_80px_-30px_rgba(28,25,21,0.55)]', className)} aria-hidden>
      <div className="relative h-[520px] overflow-hidden rounded-[34px] bg-[#fbfaf8]">
        <div className="absolute left-1/2 top-2.5 h-[22px] w-[84px] -translate-x-1/2 rounded-full bg-[#1c1915]" />
        <div className="h-full px-4 pb-4 pt-11 text-[#1c1915]">{children}</div>
      </div>
    </div>
  );
}

function Spark() {
  // Curva inventada (no es la de nadie). Misma forma de línea serena de la app.
  return (
    <svg viewBox="0 0 220 70" className="mt-3 h-[70px] w-full" aria-hidden>
      <defs>
        <linearGradient id="l-fill" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#1c1915" stopOpacity="0.12" />
          <stop offset="1" stopColor="#1c1915" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d="M0 52 C 18 50, 26 44, 40 46 S 66 38, 80 40 S 104 30, 120 33 S 146 22, 160 24 S 190 12, 220 10 L220 70 L0 70 Z" fill="url(#l-fill)" />
      <path d="M0 52 C 18 50, 26 44, 40 46 S 66 38, 80 40 S 104 30, 120 33 S 146 22, 160 24 S 190 12, 220 10" fill="none" stroke="#1c1915" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function SummaryScreen() {
  return (
    <>
      <p className="text-[11px] font-medium text-slate-400">Resumen</p>
      <p className="mt-1 text-[30px] font-semibold leading-none tracking-tight tabular-nums">48.215,40 €</p>
      <p className="mt-1.5 text-[12px] font-semibold text-[#16a974]">+1.284,10 € este año</p>
      <Spark />
      <div className="mt-1 flex justify-between text-[10px] font-medium text-slate-300"><span>1S</span><span>1M</span><span className="font-semibold text-[#1c1915]">1A</span><span>Todo</span></div>
      <div className="mt-4 space-y-2">
        {[['Cuenta corriente', '6.420,15 €'], ['Ahorro', '18.000,00 €'], ['Fondo indexado', '21.395,25 €'], ['Efectivo', '2.400,00 €']].map(([label, value]) => (
          <div key={label} className="flex items-center justify-between rounded-2xl bg-white px-3 py-2.5 ring-1 ring-slate-200/70">
            <span className="text-[12px] font-semibold">{label}</span>
            <span className="text-[12px] font-semibold tabular-nums">{value}</span>
          </div>
        ))}
      </div>
    </>
  );
}

function SharedScreen() {
  return (
    <>
      <p className="text-[11px] font-medium text-slate-400">Viaje a Lisboa</p>
      <p className="mt-1 text-[24px] font-semibold leading-tight tracking-tight">1.236,40 €</p>
      <p className="text-[11px] font-medium text-slate-400">entre 4 personas</p>
      <div className="mt-4 rounded-2xl bg-white px-3 py-3 ring-1 ring-slate-200/70">
        <p className="text-[11px] font-medium text-slate-400">Te deben</p>
        <p className="text-[18px] font-semibold tabular-nums text-[#16a974]">86,20 €</p>
        <p className="text-[11px] font-medium text-slate-500">Marta y Javi</p>
      </div>
      <div className="mt-2 space-y-1.5">
        {[['Apartamento', '640,00 €'], ['Cenas', '312,80 €'], ['Tren', '183,60 €'], ['Museos', '100,00 €']].map(([label, value]) => (
          <div key={label} className="flex justify-between px-1 text-[12px] font-medium"><span>{label}</span><span className="tabular-nums text-slate-500">{value}</span></div>
        ))}
      </div>
      <div className="mt-4 rounded-full bg-[#1c1915] py-2 text-center text-[12px] font-semibold text-white">Liquidar</div>
    </>
  );
}

function InvestScreen() {
  return (
    <>
      <p className="text-[11px] font-medium text-slate-400">Inversiones</p>
      <p className="mt-1 text-[24px] font-semibold leading-tight tracking-tight tabular-nums">21.395,25 €</p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {[['Coste', '18.900,00 €'], ['Resultado', '+2.495,25 €'], ['Rentab. anual', '6,8 %'], ['Caída máx.', '−9,4 %']].map(([label, value]) => (
          <div key={label} className="rounded-2xl bg-white px-2.5 py-2 ring-1 ring-slate-200/70">
            <p className="text-[10px] font-medium text-slate-400">{label}</p>
            <p className="text-[13px] font-semibold tabular-nums">{value}</p>
          </div>
        ))}
      </div>
      <div className="mt-3 rounded-2xl bg-white px-3 py-3 ring-1 ring-slate-200/70">
        <p className="text-[11px] font-semibold">Aviso</p>
        <p className="mt-0.5 text-[11px] font-medium leading-4 text-slate-500">Tu fondo ha subido un 3,1 % desde tu última compra.</p>
      </div>
      <p className="mt-3 text-[10px] font-medium leading-4 text-slate-400">Datos de ejemplo. Balance no recomienda comprar ni vender.</p>
    </>
  );
}

const FEATURES: { title: string; text: string }[] = [
  { title: 'Todo tu dinero junto', text: 'Cuentas, efectivo, tarjetas, inversiones, bienes y deudas. Un patrimonio neto que se entiende de un vistazo.' },
  { title: 'Apuntar sin pensar', text: 'El botón + para un gasto en dos segundos, la cámara para un tique y la importación de extractos con revisión antes de guardar.' },
  { title: 'Inversiones con cuentas claras', text: 'Coste real, resultado, rentabilidad anual y ventas por FIFO. Y el resumen para la declaración de la renta.' },
  { title: 'Planes y gastos compartidos', text: 'Ahorro con fecha, viajes y gastos de casa entre varias personas: quién pagó, quién debe y cómo se liquida.' },
  { title: 'Avisos que no cuestan nada', text: 'Precios, planes y movimientos. Los avisos tradicionales son gratuitos en todos los planes, siempre.' },
  { title: 'Inteligencia con límites', text: 'En Intelligence, un asistente que responde con tus cifras. Con un uso mensual claro y sin asesoramiento financiero.' },
];

const PLANS = [
  { tier: 'Free', price: '0 €', period: 'para siempre', lines: ['Cuentas, movimientos e inversiones', 'Mercado y avisos', 'Planes y gastos compartidos', 'Importar CSV y exportar todo'] },
  { tier: 'Plus', price: '5,99 €', period: 'al mes · 59,90 € al año', lines: ['Todo Free', 'Informes avanzados en PDF y Excel', 'Análisis de cartera y simulaciones', 'Automatización: suscripciones y anomalías'] },
  { tier: 'Intelligence', price: '11,99 €', period: 'al mes · 119,90 € al año', lines: ['Todo Plus', 'Asistente con tus cifras', 'Avisos e informes redactados con IA', 'Uso mensual incluido, sin sorpresas'] },
];

const FAQ = [
  ['¿Balance se conecta a mi banco?', 'No. Tú apuntas o importas tus movimientos. Balance no te pide las claves de tu banco.'],
  ['¿Qué pasa si dejo de pagar?', 'Conservas todos tus datos y puedes exportarlos. Solo dejan de funcionar las herramientas avanzadas.'],
  ['¿Balance me dice en qué invertir?', 'No. Ordena y explica tus cifras; no recomienda productos ni da asesoramiento financiero.'],
  ['¿Puedo probarlo sin crear una cuenta?', 'Sí: con datos de ejemplo, sin guardar nada. Sales cuando quieras.'],
];

export function Landing() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <div className="min-h-dvh bg-[#fbfaf8] text-[#1c1915] antialiased">
      {/* 1. Cabecera */}
      <header className="sticky top-0 z-10 border-b border-[#1c1915]/[0.06] bg-[#fbfaf8]/85 backdrop-blur-xl">
        <nav className="mx-auto flex max-w-6xl items-center gap-6 px-5 py-3.5" aria-label="Principal">
          <a href="#inicio" className="flex items-center gap-2 text-[17px] font-semibold tracking-tight"><Mark size={26} />Balance</a>
          <div className="ml-auto hidden items-center gap-6 text-[14px] font-medium text-slate-500 sm:flex">
            <a href="#producto">Producto</a>
            <a href="#planes">Planes</a>
            <a href="#privacidad">Privacidad</a>
            <a href="#preguntas">Preguntas</a>
          </div>
          <a href={APP} className="ml-auto rounded-full bg-[#1c1915] px-4 py-2 text-[14px] font-semibold text-white sm:ml-0">Entrar</a>
        </nav>
      </header>

      <main>
        {/* 2. Portada */}
        <section id="inicio" className="mx-auto grid max-w-6xl items-center gap-12 px-5 pb-20 pt-14 md:grid-cols-[1.1fr_0.9fr] md:pt-24">
          <div>
            <p className="text-[13px] font-semibold uppercase tracking-[0.14em] text-slate-400">Finanzas personales, sin ruido</p>
            <h1 className="mt-4 text-[clamp(2.4rem,7vw,4.4rem)] font-semibold leading-[1.02] tracking-[-0.035em]">Tu dinero, junto en un solo sitio.</h1>
            <p className="mt-5 max-w-xl text-[18px] font-medium leading-8 text-slate-500">
              Cuentas, gastos, inversiones y planes compartidos en una app tranquila, rápida y hecha para el móvil. Sin conectar tu banco y sin vender tus datos.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <a href={APP} className="rounded-full bg-[#1c1915] px-6 py-3.5 text-[15px] font-semibold text-white">Crear cuenta gratis</a>
              <a href={DEMO} className="rounded-full border border-[#1c1915]/15 px-6 py-3.5 text-[15px] font-semibold">Probar con datos de ejemplo</a>
            </div>
            <p className="mt-4 text-[13px] font-medium text-slate-400">Gratis para siempre en lo esencial. Sin tarjeta.</p>
          </div>
          <Phone><SummaryScreen /></Phone>
        </section>

        {/* 3. El problema */}
        <section className="border-y border-[#1c1915]/[0.06] bg-white">
          <div className="mx-auto grid max-w-6xl gap-8 px-5 py-16 md:grid-cols-3">
            {[
              ['El dinero está repartido', 'Dos bancos, una cuenta de inversión, efectivo, una deuda. Nadie te da la foto entera.'],
              ['Las cuentas no cuadran', 'Lo invertido, lo ganado y lo que toca declarar se calcula a mano, y mal, una vez al año.'],
              ['Compartir gastos cansa', 'Hojas de cálculo, mensajes y «ya te lo paso». Balance lo lleva por ti.'],
            ].map(([title, text]) => (
              <div key={title}>
                <h2 className="text-[20px] font-semibold tracking-tight">{title}</h2>
                <p className="mt-2 text-[15px] font-medium leading-7 text-slate-500">{text}</p>
              </div>
            ))}
          </div>
        </section>

        {/* 4. Cómo funciona */}
        <section className="mx-auto max-w-6xl px-5 py-20">
          <h2 className="max-w-2xl text-[clamp(1.8rem,4.5vw,2.8rem)] font-semibold leading-tight tracking-[-0.025em]">Empieza en dos minutos.</h2>
          <ol className="mt-10 grid gap-4 md:grid-cols-3">
            {[
              ['Crea una cuenta', 'La del banco o la de tu cartera, con el saldo de hoy.'],
              ['Apunta o importa', 'Un gasto con el +, un tique con la cámara o un extracto CSV.'],
              ['Mira el Resumen', 'Patrimonio, evolución y lo que ha cambiado, sin configurar nada.'],
            ].map(([title, text], index) => (
              <li key={title} className="rounded-[28px] bg-white p-6 ring-1 ring-[#1c1915]/[0.07]">
                <span className="grid h-9 w-9 place-items-center rounded-full bg-[#1c1915] text-[14px] font-semibold text-white">{index + 1}</span>
                <h3 className="mt-5 text-[18px] font-semibold">{title}</h3>
                <p className="mt-1.5 text-[15px] font-medium leading-6 text-slate-500">{text}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* 5–9. Producto */}
        <section id="producto" className="bg-white">
          <div className="mx-auto max-w-6xl px-5 py-20">
            <h2 className="max-w-2xl text-[clamp(1.8rem,4.5vw,2.8rem)] font-semibold leading-tight tracking-[-0.025em]">Lo que necesitas, sin lo que sobra.</h2>
            <div className="mt-10 grid gap-x-10 gap-y-9 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map((feature) => (
                <div key={feature.title}>
                  <h3 className="text-[18px] font-semibold tracking-tight">{feature.title}</h3>
                  <p className="mt-2 text-[15px] font-medium leading-7 text-slate-500">{feature.text}</p>
                </div>
              ))}
            </div>
            <div className="mt-16 grid items-center gap-12 md:grid-cols-2">
              <Phone className="md:order-2"><SharedScreen /></Phone>
              <div>
                <h3 className="text-[clamp(1.5rem,3.5vw,2.2rem)] font-semibold leading-tight tracking-tight">Viajes, pisos y parejas: las cuentas claras.</h3>
                <p className="mt-4 text-[16px] font-medium leading-7 text-slate-500">Cada gasto a partes iguales, por importes o por porcentajes. Balance calcula quién debe a quién y cómo se liquida, y los planes compartidos son gratis.</p>
              </div>
            </div>
            <div className="mt-16 grid items-center gap-12 md:grid-cols-2">
              <Phone><InvestScreen /></Phone>
              <div>
                <h3 className="text-[clamp(1.5rem,3.5vw,2.2rem)] font-semibold leading-tight tracking-tight">Tus inversiones, con números de verdad.</h3>
                <p className="mt-4 text-[16px] font-medium leading-7 text-slate-500">Coste medio, resultado latente y realizado, rentabilidad anual y caída máxima. Sin promesas de rentabilidad y sin recomendaciones: tú decides.</p>
              </div>
            </div>
          </div>
        </section>

        {/* 10. Privacidad */}
        <section id="privacidad" className="mx-auto max-w-6xl px-5 py-20">
          <div className="rounded-[36px] bg-[#1c1915] px-6 py-12 text-[#f6f1e8] md:px-12">
            <h2 className="max-w-2xl text-[clamp(1.8rem,4.5vw,2.6rem)] font-semibold leading-tight tracking-[-0.02em]">Tus datos son tuyos. De verdad.</h2>
            <ul className="mt-8 grid gap-6 md:grid-cols-2">
              {[
                ['Sin las claves de tu banco', 'Balance no se conecta a tu banco ni te pide sus contraseñas.'],
                ['Descarga todo cuando quieras', 'En cualquier plan, también después de dejar de pagar.'],
                ['Código, huella y sesiones', 'Protege la app con 4 números o tu huella y cierra sesiones a distancia.'],
                ['Sin publicidad', 'Balance vive de sus planes de pago, no de vender lo que haces.'],
              ].map(([title, text]) => (
                <li key={title}>
                  <h3 className="text-[17px] font-semibold">{title}</h3>
                  <p className="mt-1.5 text-[15px] font-medium leading-6 text-[#f6f1e8]/65">{text}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* 11. Planes */}
        <section id="planes" className="bg-white">
          <div className="mx-auto max-w-6xl px-5 py-20">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <h2 className="text-[clamp(1.8rem,4.5vw,2.8rem)] font-semibold leading-tight tracking-[-0.025em]">Planes</h2>
              <span className="rounded-full bg-amber-100 px-3 py-1 text-[12px] font-semibold text-amber-800">Precios provisionales, IVA incluido</span>
            </div>
            <div className="mt-10 grid gap-4 md:grid-cols-3">
              {PLANS.map((plan, index) => (
                <article key={plan.tier} className={cn('flex flex-col rounded-[28px] p-6 ring-1', index === 1 ? 'bg-[#1c1915] text-white ring-[#1c1915]' : 'bg-[#fbfaf8] ring-[#1c1915]/[0.08]')}>
                  <h3 className="text-[22px] font-semibold tracking-tight">{plan.tier}</h3>
                  <p className="mt-4 text-[34px] font-semibold leading-none tracking-tight tabular-nums">{plan.price}</p>
                  <p className={cn('mt-1.5 text-[13px] font-medium', index === 1 ? 'text-white/60' : 'text-slate-400')}>{plan.period}</p>
                  <ul className="mt-6 space-y-2.5">
                    {plan.lines.map((line) => <li key={line} className={cn('text-[15px] font-medium', index === 1 ? 'text-white/85' : 'text-slate-600')}>{line}</li>)}
                  </ul>
                </article>
              ))}
            </div>
            <p className="mt-5 max-w-3xl text-[13px] font-medium leading-6 text-slate-400">
              Las suscripciones todavía no están abiertas: los precios pueden cambiar antes del lanzamiento. Cancelas cuando quieras y conservas el plan hasta el final del periodo pagado.
            </p>
          </div>
        </section>

        {/* 11 bis. Preguntas */}
        <section id="preguntas" className="mx-auto max-w-3xl px-5 py-20">
          <h2 className="text-[clamp(1.8rem,4.5vw,2.6rem)] font-semibold leading-tight tracking-[-0.02em]">Preguntas</h2>
          <div className="mt-8 divide-y divide-[#1c1915]/[0.08] border-y border-[#1c1915]/[0.08]">
            {FAQ.map(([q, a], index) => (
              <div key={q}>
                <button type="button" aria-expanded={open === index} onClick={() => setOpen(open === index ? null : index)} className="flex w-full items-center justify-between gap-4 py-5 text-left text-[17px] font-semibold">
                  {q}
                  <span aria-hidden className="text-slate-400">{open === index ? '−' : '+'}</span>
                </button>
                {open === index && <p className="-mt-1 pb-5 text-[15px] font-medium leading-7 text-slate-500">{a}</p>}
              </div>
            ))}
          </div>
          <div className="mt-12 text-center">
            <a href={APP} className="inline-block rounded-full bg-[#1c1915] px-7 py-4 text-[16px] font-semibold text-white">Empezar gratis</a>
          </div>
        </section>
      </main>

      {/* 12. Pie */}
      <footer className="border-t border-[#1c1915]/[0.06]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-3 px-5 py-8 text-[13px] font-medium text-slate-400">
          <span className="flex items-center gap-2 text-[#1c1915]"><Mark size={18} />Balance</span>
          <a href="/privacidad.html">Privacidad</a>
          <span>Aviso legal y condiciones: en preparación</span>
          <span className="ml-auto">Balance no presta servicios de inversión ni asesoramiento financiero.</span>
        </div>
      </footer>
    </div>
  );
}
