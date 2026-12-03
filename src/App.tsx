import { useEffect, useRef, useState } from 'react';
import { Shell, type Section } from '@/components/Shell';
import { api, ApiError } from '@/lib/api';
import { clearSession, hasRefresh } from '@/lib/session';
import { forgetLaunch, rememberLaunch, setChromeColor } from '@/lib/launch';
import { forgetWallets, loadWallets } from '@/lib/wallet-accounts';
import { announcePushUser, disablePhonePush, dropStalePush } from '@/lib/push';
import type { User } from '@/lib/types';
import { Dashboard } from '@/views/Dashboard';
import { LoginView } from '@/views/Login';
import { Market } from '@/views/Market';
import { Movements } from '@/views/Movements';
import { Plans } from '@/views/Plans';
import { Settings } from '@/views/Settings';
import { JoinTrip } from '@/views/TripPlan';
import { AppLock } from '@/components/AppLock';
import { DeviceAccess } from '@/components/DeviceAccess';
import { CameraLayer, useCameraPreload } from '@/components/CameraLayer';
import { SheetWarmup } from '@/components/finance/SheetWarmup';
import { QuietLoad, arriveTokenNow, beginArrive } from '@/components/QuietLoad';
import { Paywall } from '@/components/commerce/Paywall';
import { SandboxCheckout } from '@/components/commerce/SandboxCheckout';
import { Onboarding, type FirstStep } from '@/components/commerce/Onboarding';
import { DemoBanner } from '@/components/commerce/DemoBanner';
import { demoActive, enterDemo, leaveDemo } from '@/lib/demo';

/** MACROFASE 08 (E.4/D): «Probar con datos de ejemplo» desde la página pública (?demo=1). Se quita de la dirección. */
function takeDemo(): boolean {
  const params = new URLSearchParams(window.location.search);
  if (params.get('demo') === '1') {
    try { sessionStorage.setItem('pat_demo', '1'); } catch { /* sin almacenamiento no hay modo de ejemplo */ }
    params.delete('demo');
    const rest = params.toString();
    window.history.replaceState({}, '', `${window.location.pathname}${rest ? `?${rest}` : ''}${window.location.hash}`);
  }
  return demoActive();
}

/** MACROFASE 08 (F.3): vuelta del checkout de prueba (?billing=sandbox&session=…). Se quita de la dirección. */
function takeCheckout(): string | null {
  const params = new URLSearchParams(window.location.search);
  const session = params.get('billing') === 'sandbox' ? params.get('session') || '' : '';
  if (!session) return null;
  params.delete('billing');
  params.delete('session');
  const rest = params.toString();
  window.history.replaceState({}, '', `${window.location.pathname}${rest ? `?${rest}` : ''}${window.location.hash}`);
  return /^[a-f0-9]{8,64}$/.test(session) ? session : null;
}

function applyTheme(theme: User['theme']) {
  const dark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
  document.documentElement.classList.toggle('light', !dark);
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
}

const isDark = () => document.documentElement.classList.contains('dark');

const SECTIONS: Section[] = ['dashboard', 'market', 'plans', 'movements', 'settings'];

function savedSection(): Section {
  const saved = sessionStorage.getItem('pat_section');
  return SECTIONS.includes(saved as Section) ? (saved as Section) : 'dashboard';
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  // M06.5 (F.3): con sesión guardada y código activado, el teclado del código sale ya, mientras el servidor valida.
  const [offline, setOffline] = useState(false);
  const [section, setSection] = useState<Section>(savedSection);
  const [home, setHome] = useState(0);
  const [books, setBooks] = useState(0);
  const [heroMs, setHeroMs] = useState(() => Number(localStorage.getItem('pat_hero_ms')) || 5000);
  const [junta, setJunta] = useState<string | null>(null);
  const [ticket, setTicket] = useState(false);
  const [focusPlan, setFocusPlan] = useState<string | null>(null);
  const [focusTick, setFocusTick] = useState(0);
  const [focusListing, setFocusListing] = useState<string | null>(null);
  const [focusSkin, setFocusSkin] = useState<{ name: string; wear: string; label: string; image: string | null } | null>(null);
  const [opened, setOpened] = useState(() => sessionStorage.getItem('pat_open') === '1' && Boolean(sessionStorage.getItem('pat_gate')));
  const [opening, setOpening] = useState(false);
  const welcomed = useRef(false);
  const [demo] = useState(takeDemo);
  const [checkout, setCheckout] = useState<string | null>(takeCheckout);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const openPlan = (event: Event) => {
      const id = (event as CustomEvent<string>).detail;
      if (!id) return;
      setFocusPlan(id);
      setFocusTick((value) => value + 1);
      setSection('plans');
    };
    const openListing = (event: Event) => {
      const id = (event as CustomEvent<string>).detail;
      if (!id) return;
      setFocusSkin(null);
      setFocusListing(id);
      setFocusTick((value) => value + 1);
      setSection('market');
    };
    const openSkin = (event: Event) => {
      const detail = (event as CustomEvent<{ name: string; wear: string; label: string; image: string | null }>).detail;
      if (!detail?.name) return;
      setFocusListing(null);
      setFocusSkin(detail);
      setFocusTick((value) => value + 1);
      setSection('market');
    };
    window.addEventListener('pat-plan', openPlan);
    window.addEventListener('pat-listing', openListing);
    window.addEventListener('pat-skin', openSkin);
    return () => {
      window.removeEventListener('pat-plan', openPlan);
      window.removeEventListener('pat-listing', openListing);
      window.removeEventListener('pat-skin', openSkin);
    };
  }, []);

  const restoreSession = () => {
    const token = localStorage.getItem('pat_token');
    if (!token && !demoActive()) {
      void disablePhonePush().catch(() => undefined);
      setUser(null);
      setOffline(false);
      setReady(true);
      return;
    }
    setReady(false);
    api<{ user: User }>('/api/auth/me')
      .then((data) => {
        setUser(data.user);
        setOffline(false);
      })
      .catch((err: unknown) => {
        const status = err instanceof ApiError ? err.status : 0;
        if (status === 401 || status === 403) {
          void disablePhonePush().catch(() => undefined);
          clearSession();
          forgetLaunch();
          setUser(null);
          setOffline(false);
        } else {
          setOffline(true);
        }
      })
      .finally(() => setReady(true));
  };

  useEffect(() => {
    restoreSession();
    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get('junta') || '';
    if (/^[A-Za-z0-9_-]{8,24}$/.test(fromUrl)) {
      sessionStorage.setItem('pat_junta', fromUrl);
      params.delete('junta');
      const rest = params.toString();
      window.history.replaceState({}, '', `${window.location.pathname}${rest ? `?${rest}` : ''}${window.location.hash}`);
    }
    const stored = sessionStorage.getItem('pat_junta') || '';
    if (/^[A-Za-z0-9_-]{8,24}$/.test(stored)) setJunta(stored);
  }, []);

  useEffect(() => {
    sessionStorage.setItem('pat_section', section);
  }, [section]);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = window.setTimeout(() => setNotice(''), 5000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const bookOpen = !user || user.lock == null || (user.lock === true && opened);
  const bookLive = Boolean(user && bookOpen && user.lock !== false);
  if (!bookLive) welcomed.current = false;
  else if (!welcomed.current) {
    welcomed.current = true;
    if (section !== 'settings') {
      beginArrive();
      if (!opening) setOpening(true);
    }
  }

  useEffect(() => {
    if (!opening) return undefined;
    let gone = false;
    const finish = (event: Event) => {
      if ((event as CustomEvent<number>).detail !== arriveTokenNow()) return;
      if (gone) return;
      gone = true;
      document.getElementById('arrive')?.classList.add('is-done');
      window.setTimeout(() => setOpening(false), 520);
    };
    const timer = window.setTimeout(() => {
      if (gone) return;
      gone = true;
      document.getElementById('arrive')?.classList.add('is-done');
      window.setTimeout(() => setOpening(false), 520);
    }, 7000);
    window.addEventListener('pat-ready', finish);
    return () => {
      window.removeEventListener('pat-ready', finish);
      window.clearTimeout(timer);
    };
  }, [opening]);

  useEffect(() => {
    const lock = () => {
      if (document.visibilityState !== 'hidden') return;
      sessionStorage.removeItem('pat_gate');
      sessionStorage.removeItem('pat_open');
      setOpened(false);
      forgetWallets();
    };
    const onLock = () => {
      sessionStorage.removeItem('pat_gate');
      sessionStorage.removeItem('pat_open');
      setOpened(false);
      forgetWallets();
    };
    document.addEventListener('visibilitychange', lock);
    window.addEventListener('pat-lock', onLock);
    return () => {
      document.removeEventListener('visibilitychange', lock);
      window.removeEventListener('pat-lock', onLock);
    };
  }, []);

  useEffect(() => {
    // Mientras se valida la sesión no se toca el tema: lo ha puesto /boot.js con el de la última sesión.
    if (!ready) return;
    if (!user) {
      forgetWallets();
      // Sin conexión la sesión sigue guardada: se conserva el tema del arranque (no hay cambio de color).
      if (offline) return;
      document.documentElement.classList.remove('dark');
      document.documentElement.classList.add('light');
      document.documentElement.style.colorScheme = 'light';
      return;
    }
    applyTheme(user.theme || 'system');
    rememberLaunch(user);
    if (!bookOpen) return;
    void loadWallets().catch(() => undefined);
  }, [user, bookOpen, ready, offline]);

  // Privacidad de los avisos (2026-11-27): el service worker sabe de quién es la sesión abierta y, sin sesión,
  // este navegador deja de estar suscrito aunque la baja del cierre de sesión no llegara.
  const sessionId = user?.id ?? null;
  useEffect(() => {
    if (!ready) return;
    void announcePushUser(sessionId).catch(() => undefined);
    if (!sessionId) void dropStalePush().catch(() => undefined);
  }, [ready, sessionId]);

  const changeHero = (ms: number) => {
    setHeroMs(ms);
    localStorage.setItem('pat_hero_ms', String(ms));
  };

  const logout = () => {
    if (demo) {
      leaveDemo();
      return;
    }
    void announcePushUser(null).catch(() => undefined);
    // MACROFASE 06 (B): con sesiones de dispositivo, la del servidor también se cierra (sin ellas no hay nada que cerrar).
    const closing = hasRefresh() ? api('/api/auth/logout', { method: 'POST' }).catch(() => undefined) : Promise.resolve();
    void Promise.all([closing, disablePhonePush().catch(() => undefined)]).finally(() => {
      clearSession();
      forgetLaunch();
      sessionStorage.removeItem('pat_gate');
      sessionStorage.removeItem('pat_open');
      setOpened(false);
      setUser(null);
    });
  };

  useEffect(() => {
    // La pantalla de arranque se retira en cuanto hay algo de Balance que enseñar (sin tiempos mínimos).
    if (!ready) return;
    const boot = document.getElementById('boot');
    if (!boot) return;
    boot.classList.add('is-done');
    const timer = window.setTimeout(() => boot.remove(), 240);
    return () => window.clearTimeout(timer);
  }, [ready]);

  // Barra del sistema: color de la entrada mientras se ve el arranque, el acceso o el código; el de la app, dentro.
  const inside = Boolean(ready && user && bookLive);
  const themeNow = user?.theme;
  useEffect(() => {
    setChromeColor(inside ? 'app' : 'entry', isDark());
  }, [inside, themeNow]);

  // La cámara se descarga aparte del Resumen y se precarga cuando el navegador está libre.
  useCameraPreload(Boolean(ready && user));

  if (!ready) {
    // M06.5.B (1.2): mientras el servidor valida la sesión solo se ve el arranque de index.html (el logo, quieto).
    // Ni el código de acceso ni ningún dato: si la sesión ha caducado se pasa directamente a la entrada.
    return null;
  }
  if (offline && !user) {
    return (
      <div className="grid h-dvh place-items-center bg-white px-6 text-[#1c1915] dark:bg-black dark:text-[#f6f1e8]">
        <div className="max-w-sm">
          <h1 className="text-xl font-semibold tracking-tight">La sesión sigue guardada</h1>
          <p className="mt-2 text-sm leading-6 text-slate-500">No hay conexión con el servidor. Cuando vuelva, entras sin repetir la contraseña.</p>
          <button type="button" onClick={restoreSession} className="mt-6 rounded-xl bg-slate-950 px-4 py-2.5 text-sm font-semibold text-white dark:bg-white dark:text-slate-950">
            Reintentar
          </button>
        </div>
      </div>
    );
  }
  if (!user) return <LoginView onLogin={(next) => { setOffline(false); setOpened(sessionStorage.getItem('pat_open') === '1'); setSection('dashboard'); setHome((value) => value + 1); setUser(next); }} />;

  if (user.lock === false) {
    return <AppLock key="create" mode="create" onUser={setUser} onOpen={() => setOpened(true)} />;
  }

  if (user.lock === true && !bookOpen) {
    return (
      <AppLock
        key="open"
        mode="open"
        onUser={setUser}
        onOpen={() => setOpened(true)}
      />
    );
  }

  const openSection = (next: Section) => {
    setSection(next);
  };

  // MACROFASE 08 (E.3): el primer paso elegido en la bienvenida lleva directamente a su sitio.
  const firstStep = (step: FirstStep) => {
    if (step === 'demo') enterDemo();
    else if (step === 'plan') openSection('plans');
    else if (step === 'movimiento') openSection('movements');
    else openSection('dashboard');
  };

  return (
    <>
    <Shell
      section={section}
      onChange={(next) => {
        openSection(next);
        if (next === 'dashboard') setHome((value) => value + 1);
      }}
      onPlan={(id) => { setFocusPlan(id); setFocusTick((value) => value + 1); openSection('plans'); }}
      onListing={(id) => { setFocusListing(id); setFocusTick((value) => value + 1); openSection('market'); }}
      onTicket={() => setTicket(true)}
      user={user}
      onSettled={() => setBooks((value) => value + 1)}
    >
      {/* La entrada de cada pantalla la hace Shell, al ritmo del indicador del dock. */}
      <>
        {section === 'dashboard' && <Dashboard heroMs={heroMs} home={home} books={books} />}
        {section === 'market' && <Market focusListing={focusListing} focusTick={focusTick} focusSkin={focusSkin} />}
        {section === 'plans' && <Plans books={books} userId={user.id} focusId={focusPlan} focusTick={focusTick} />}
        {section === 'movements' && <Movements />}
        {section === 'settings' && <Settings user={user} heroMs={heroMs} onHero={changeHero} onUser={setUser} onLogout={logout} />}
      </>
      {junta && (
        <JoinTrip
          code={junta}
          onClose={() => {
            sessionStorage.removeItem('pat_junta');
            setJunta(null);
          }}
          onOpen={(id) => {
            sessionStorage.removeItem('pat_junta');
            setJunta(null);
            setFocusPlan(id);
            openSection('plans');
          }}
        />
      )}
      {/* MACROFASE 08: aviso de plan, bienvenida opcional y checkout de prueba. Fuera del dock. */}
      <Paywall onPlans={() => openSection('settings')} />
      {!opening && !demo && !checkout && <Onboarding onPick={firstStep} />}
      {checkout && <SandboxCheckout session={checkout} onDone={(message) => { setCheckout(null); openSection('settings'); if (message) setNotice(message); }} />}
      {notice && (
        <div role="status" className="fixed inset-x-0 top-0 z-[85] flex justify-center pt-[max(0.6rem,env(safe-area-inset-top))]" onClick={() => setNotice('')}>
          <p className="mx-4 rounded-full bg-slate-950 px-4 py-2 text-[13px] font-semibold text-white shadow-lg dark:bg-white dark:text-slate-950">{notice}</p>
        </div>
      )}
      {/* M06.5: la petición de permisos espera a que el Resumen haya llegado (antes la tapaba la cortina). */}
      {!opening && <DeviceAccess />}
      <SheetWarmup enabled={Boolean(ready && user)} />
      <CameraLayer
        open={ticket}
        userId={user.id}
        onClose={() => setTicket(false)}
        onSaved={() => { setTicket(false); setBooks((value) => value + 1); }}
      />
    </Shell>
    {demo && <DemoBanner />}
    {opening && (
      <div id="arrive" className="arrive-hold">
        <QuietLoad kind="arrive" />
      </div>
    )}
    </>
  );
}
