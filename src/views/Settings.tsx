import { InstallApp } from '@/components/InstallApp';
import { useEffect, useState, type ReactNode } from 'react';
import { ArrowLeftRight, Camera, ChevronRight, LayoutDashboard, LineChart, Search, Target } from 'lucide-react';
import { AppLock } from '@/components/AppLock';
import { PasswordReset } from '@/components/PasswordReset';
import { PlanOffer } from '@/components/PlanOffer';
import { Segmented } from '@/components/Segmented';
import { Input } from '@/components/ui/Input';
import { api } from '@/lib/api';
import { activateCamera, activatePush, phoneStatus, type Gate } from '@/lib/device';
import { DOCK_LOOKS, readDockLook, saveDockLook, type DockLook } from '@/lib/dock-look';
import { cn } from '@/lib/utils';
import type { User } from '@/lib/types';

function seconds(ms: number): string {
  return `${(ms / 1000).toFixed(1).replace('.', ',')} s`;
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="px-4 text-[13px] font-medium text-slate-500 dark:text-slate-400">{title}</h2>
      <div className="settings-list mt-1.5 overflow-hidden rounded-[22px] bg-white ring-1 ring-slate-200/60 dark:bg-white/[0.06] dark:ring-white/10">
        {children}
      </div>
    </section>
  );
}

/** Estado de un permiso del móvil: punto de color + texto (el texto ya dice el estado; el color solo acompaña). */
function GateMark({ gate, on, off }: { gate: Gate; on: string; off: string }) {
  const label = gate === 'ready' ? on : gate === 'blocked' ? (on === 'Activos' ? 'Bloqueados' : 'Bloqueada') : gate === 'unsupported' ? 'No disponible' + (on === 'Activos' ? 's' : '') : off;
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 text-[13px] font-medium text-slate-500 dark:text-slate-400">
      <span aria-hidden className={cn('h-1.5 w-1.5 rounded-full', gate === 'ready' ? 'bg-emerald-500' : gate === 'blocked' ? 'bg-amber-500' : 'bg-slate-300 dark:bg-slate-600')} />
      {label}
    </span>
  );
}

function Line({
  label,
  hint,
  onClick,
  href,
  caret = true,
}: {
  label: string;
  hint?: string;
  onClick?: () => void;
  href?: string;
  caret?: boolean;
}) {
  const className = 'flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors duration-150 active:bg-slate-100/80 focus-visible:bg-slate-50 focus-visible:outline-none dark:active:bg-white/[0.06] dark:focus-visible:bg-white/[0.04]';
  const body = (
    <>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold">{label}</span>
        {hint && <span className="mt-0.5 block text-xs font-medium text-slate-400">{hint}</span>}
      </span>
      {caret && <ChevronRight size={16} className="shrink-0 text-slate-300 dark:text-slate-600" aria-hidden />}
    </>
  );
  if (href) return <a href={href} className={className}>{body}</a>;
  return <button type="button" onClick={onClick} className={className}>{body}</button>;
}

export function Settings({
  user,
  heroMs,
  onHero,
  onUser,
  onLogout,
}: {
  user: User;
  heroMs: number;
  onHero: (ms: number) => void;
  onUser: (user: User) => void;
  onLogout: () => void;
}) {
  const [name, setName] = useState(user.name);
  const [username, setUsername] = useState(user.username || '');
  const [message, setMessage] = useState('');
  const [userMessage, setUserMessage] = useState('');
  const [error, setError] = useState('');
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [erase, setErase] = useState<'idle' | 'confirm'>('idle');
  const [eraseText, setEraseText] = useState('');
  const [pushGate, setPushGate] = useState<Gate>('ask');
  const [cameraGate, setCameraGate] = useState<Gate>('ask');
  const [deviceNote, setDeviceNote] = useState('');
  const [csfloat, setCsfloat] = useState(false);
  const [csfloatKey, setCsfloatKey] = useState('');
  const [csfloatNote, setCsfloatNote] = useState('');
  const [codeOpen, setCodeOpen] = useState(false);
  const [dockLook, setDockLook] = useState<DockLook>(readDockLook);
  const dirty = name.trim() !== user.name.trim() && name.trim().length > 0;
  const usernameClean = username.trim().toLowerCase();
  const usernameDirty = usernameClean.length > 0 && usernameClean !== (user.username || '').toLowerCase();

  const refreshDevice = () => {
    void phoneStatus().then((next) => {
      setPushGate(next.push);
      setCameraGate(next.camera);
    });
  };

  useEffect(() => {
    refreshDevice();
    api<{ connected: boolean }>('/api/market/csfloat')
      .then((data) => setCsfloat(data.connected))
      .catch(() => undefined);
  }, []);

  const turnOn = async (kind: 'push' | 'camera') => {
    setError('');
    setDeviceNote('');
    try {
      const message = kind === 'push' ? await activatePush() : await activateCamera();
      setDeviceNote(message);
      refreshDevice();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se ha podido activar.');
    }
  };

  const saveCsfloat = async () => {
    setError('');
    setCsfloatNote('');
    try {
      await api('/api/market/csfloat', { method: 'PUT', body: JSON.stringify({ key: csfloatKey.trim() }) });
      setCsfloatKey('');
      setCsfloat(true);
      setCsfloatNote('Guardada. No se vuelve a mostrar.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se ha podido guardar la clave.');
    }
  };

  const clearCsfloat = async () => {
    setError('');
    await api('/api/market/csfloat', { method: 'DELETE' });
    setCsfloat(false);
    setCsfloatKey('');
    setCsfloatNote('Clave quitada.');
  };

  const saveProfile = async () => {
    setError('');
    try {
      const data = await api<{ user: User }>('/api/auth/me', { method: 'PATCH', body: JSON.stringify({ name: name.trim() }) });
      onUser(data.user);
      setName(data.user.name);
      setMessage('Nombre guardado.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se ha podido guardar.');
    }
  };

  const saveUsername = async () => {
    setError('');
    setUserMessage('');
    if (!/^[a-z][a-z0-9._-]{2,23}$/.test(usernameClean)) {
      setError('El usuario empieza por una letra y tiene entre 3 y 24 caracteres.');
      return;
    }
    try {
      const data = await api<{ user: User }>('/api/auth/me', { method: 'PATCH', body: JSON.stringify({ username: usernameClean }) });
      onUser(data.user);
      setUsername(data.user.username || '');
      if ((data.user.username || '').toLowerCase() !== usernameClean) {
        setError('No se ha podido cambiar el usuario.');
        return;
      }
      setUserMessage('Guardado. Ya puedes entrar con ese nombre.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se ha podido guardar el usuario.');
    }
  };

  const saveTheme = async (theme: User['theme']) => {
    setError('');
    try {
      const data = await api<{ user: User }>('/api/auth/me', { method: 'PATCH', body: JSON.stringify({ theme }) });
      onUser(data.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se ha podido cambiar el aspecto.');
    }
  };

  const eraseAccount = async () => {
    setError('');
    if (eraseText.trim().toLowerCase() !== 'borrar') {
      setError('Escribe borrar para confirmar.');
      return;
    }
    try {
      await api('/api/auth/me', { method: 'DELETE', body: JSON.stringify({ confirm: 'borrar' }) });
      onLogout();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se ha podido borrar la cuenta.');
    }
  };

  const download = async () => {
    setError('');
    try {
      const data = await api<unknown>('/api/export');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `patrimonio-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se ha podido exportar.');
    }
  };

  const themes = [
    { id: 'light' as const, label: 'Claro' },
    { id: 'dark' as const, label: 'Oscuro' },
    { id: 'system' as const, label: 'Sistema' },
  ];

  return (
    <div className="mx-auto max-w-lg space-y-7 pb-28">
      <div className="px-1">
        <h1 className="text-[28px] font-semibold leading-tight tracking-tight">Ajustes</h1>
        <p className="mt-0.5 text-sm font-medium text-slate-400">{user.email}</p>
      </div>

      {error && <p className="rounded-2xl bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{error}</p>}

      {/* Descargar la app: antes en la barra superior; solo aparece si aún no está instalada. */}
      <InstallApp />

      <PlanOffer username={user.username} />

      <section>
        <Input
          label="Nombre"
          value={name}
          onChange={(event) => { setName(event.target.value); setMessage(''); }}
        />
        <div className="mt-2 flex items-center justify-between gap-3 px-1">
          <p className="text-xs font-medium text-slate-400">{message || 'Así apareces en Balance.'}</p>
          {dirty && (
            <button type="button" onClick={() => void saveProfile()} className="shrink-0 rounded-full border border-slate-200/90 bg-white px-3 py-1.5 text-[13px] font-semibold text-slate-700 dark:border-white/15 dark:bg-white/5 dark:text-slate-200">
              Guardar
            </button>
          )}
        </div>
        <div className="mt-5">
          <Input
            label="Usuario"
            value={username}
            onChange={(event) => { setUsername(event.target.value); setUserMessage(''); }}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            autoComplete="username"
            placeholder="noel"
          />
          <div className="mt-2 flex items-center justify-between gap-3 px-1">
            <p className="text-xs font-medium text-slate-400">{userMessage || 'Con este nombre entras, sin el correo.'}</p>
            {usernameDirty && (
              <button type="button" onClick={() => void saveUsername()} className="shrink-0 rounded-full border border-slate-200/90 bg-white px-3 py-1.5 text-[13px] font-semibold text-slate-700 dark:border-white/15 dark:bg-white/5 dark:text-slate-200">
                Guardar
              </button>
            )}
          </div>
        </div>
      </section>

      <Group title="Apariencia">
        <div className="p-2">
          <Segmented
            id="settings-theme"
            label="Apariencia"
            options={themes}
            value={(user.theme || '') as (typeof themes)[number]['id']}
            onChange={(next) => void saveTheme(next)}
            className="w-full [&>button]:flex-1"
          />
        </div>
      </Group>

      <Group title="Dock">
        <div className="space-y-3 px-3 py-3" role="radiogroup" aria-label="Dock">
          {DOCK_LOOKS.map((look) => {
            const on = dockLook === look.id;
            return (
              <button
                key={look.id}
                type="button"
                role="radio"
                aria-checked={on}
                data-look={look.id}
                onClick={() => {
                  saveDockLook(look.id);
                  setDockLook(look.id);
                }}
                className={cn('dock-sample block w-full rounded-2xl p-1.5 text-left', on ? 'bg-slate-950/[0.05] ring-1 ring-slate-950/15 dark:bg-white/[0.08] dark:ring-white/20' : 'ring-1 ring-transparent')}
              >
                <span className="flex items-center gap-3 px-2 pb-2 pt-1">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-semibold">{look.label}</span>
                    <span className="mt-0.5 block text-xs font-medium text-slate-400">{look.hint}</span>
                  </span>
                  <span aria-hidden className={cn('h-2.5 w-2.5 shrink-0 rounded-full', on ? 'bg-slate-950 dark:bg-white' : 'bg-slate-200 dark:bg-white/15')} />
                </span>
                <span className="dock-sample-stage relative block h-32 overflow-hidden rounded-[18px]">
                  <span className="absolute inset-x-2 bottom-2.5 flex items-center justify-center gap-2">
                    <span className="liquid-glass relative flex h-14 min-w-0 flex-1 items-center justify-between rounded-full px-1">
                      <span aria-hidden className="glass-indicator pointer-events-none absolute left-1 top-1 h-12 w-12 rounded-full" />
                      <span className="relative grid h-12 w-12 shrink-0 place-items-center text-slate-950"><LayoutDashboard size={20} strokeWidth={2.25} /></span>
                      <span className="relative grid h-12 w-12 shrink-0 place-items-center text-slate-600"><LineChart size={20} strokeWidth={1.75} /></span>
                      <span className="relative grid h-12 w-12 shrink-0 place-items-center">
                        <span className="dock-cam-fill absolute inset-0.5 rounded-full" />
                        <Camera size={18} strokeWidth={1.75} className="relative text-white" />
                      </span>
                      <span className="relative grid h-12 w-12 shrink-0 place-items-center text-slate-600"><Target size={20} strokeWidth={1.75} /></span>
                      <span className="relative grid h-12 w-12 shrink-0 place-items-center text-slate-600"><ArrowLeftRight size={20} strokeWidth={1.75} /></span>
                    </span>
                    <span className="liquid-glass grid h-14 w-14 shrink-0 place-items-center rounded-full text-slate-600">
                      <Search size={20} strokeWidth={1.9} />
                    </span>
                  </span>
                </span>
              </button>
            );
          })}
        </div>
        <p className="px-4 pb-4 text-xs font-medium leading-5 text-slate-400">Toca uno y el dock de abajo cambia. Los cuatro usan el mismo fondo para comparar el cristal.</p>
      </Group>

      <Group title="Móvil">
        <div className="settings-list">
          <div className="px-4 py-4">
            <div className="flex items-center justify-between gap-3">
              <p className="text-[15px] font-semibold">Avisos</p>
              <GateMark gate={pushGate} on="Activos" off="Apagados" />
            </div>
            {pushGate !== 'unsupported' && (
              <button type="button" onClick={() => void turnOn('push')} className="-mx-2 -mb-1.5 mt-1.5 rounded-full px-2 py-1.5 text-sm font-semibold text-slate-800 active:bg-slate-100 dark:text-slate-100 dark:active:bg-white/10">{pushGate === 'ready' ? 'Probar aviso' : 'Activar'}</button>
            )}
          </div>
          <div className="px-4 py-4">
            <div className="flex items-center justify-between gap-3">
              <p className="text-[15px] font-semibold">Cámara</p>
              <GateMark gate={cameraGate} on="Activa" off="Apagada" />
            </div>
            {cameraGate !== 'ready' && cameraGate !== 'unsupported' && (
              <button type="button" onClick={() => void turnOn('camera')} className="-mx-2 -mb-1.5 mt-1.5 rounded-full px-2 py-1.5 text-sm font-semibold text-slate-800 active:bg-slate-100 dark:text-slate-100 dark:active:bg-white/10">Activar</button>
            )}
          </div>
        </div>
        {deviceNote && <p className="px-4 pb-4 text-xs font-medium leading-5 text-slate-400">{deviceNote}</p>}
      </Group>

      <Group title="En cada sitio">
        <div className="px-4 py-4">
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-[15px] font-semibold">Porcentaje y euros</p>
            <p className="shrink-0 text-[13px] font-semibold tabular-nums text-slate-400">{seconds(heroMs)}</p>
          </div>
          <p className="mt-1 text-xs font-medium text-slate-400">Se turnan en la tarjeta de cada sitio.</p>
          <input
            className="mt-4 h-1.5 w-full cursor-pointer appearance-none rounded-full bg-slate-200 accent-slate-900 dark:bg-white/15 dark:accent-white"
            type="range"
            min={1000}
            max={8000}
            step={500}
            value={heroMs}
            aria-label="Cada cuánto se turnan el porcentaje y los euros"
            onChange={(event) => onHero(Number(event.target.value))}
          />
        </div>
      </Group>

      <Group title="CSFloat">
        <div className="px-4 py-4">
          <p className="text-[15px] font-semibold">{csfloat ? 'Clave guardada' : 'Sin clave'}</p>
          <div className="mt-3">
            <Input
              label={csfloat ? 'Cambiar clave' : 'Clave de Developer'}
              type="password"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              value={csfloatKey}
              onChange={(event) => { setCsfloatKey(event.target.value); setCsfloatNote(''); }}
              placeholder="Pégala una vez"
            />
          </div>
          <div className="mt-3 flex items-center gap-4">
            {csfloatKey.trim().length >= 20 && (
              <button type="button" onClick={() => void saveCsfloat()} className="text-sm font-semibold text-slate-800 dark:text-slate-100">Guardar</button>
            )}
            {csfloat && (
              <button type="button" onClick={() => void clearCsfloat()} className="text-sm font-semibold text-slate-500">Quitar</button>
            )}
          </div>
          {csfloatNote && <p className="mt-2 text-xs font-medium text-slate-400">{csfloatNote}</p>}
        </div>
      </Group>

      <Group title="Cuenta">
        <div className="settings-list">
          <Line label="Código de acceso" hint="Los 4 números al abrir." onClick={() => setCodeOpen(true)} />
          <div>
            <Line
              label="Cambiar contraseña"
              hint="Te llega un código al correo."
              caret={!passwordOpen}
              onClick={() => setPasswordOpen((value) => !value)}
            />
            {passwordOpen && (
              <div className="border-t border-slate-100 px-4 py-4 dark:border-white/10">
                <PasswordReset email={user.email} lockEmail onDone={onUser} />
              </div>
            )}
          </div>
          <Line label="Descargar copia" hint="Cuentas, piezas, movimientos y planes. Sin la contraseña." onClick={() => void download()} />
          <Line label="Privacidad" href="/privacidad.html" />
          <Line label="Cerrar sesión" caret={false} onClick={onLogout} />
        </div>
      </Group>

      {codeOpen && (
        <div className="fixed inset-0 z-50">
          <AppLock
            mode={user.lock ? 'change' : 'create'}
            onUser={onUser}
            onOpen={() => setCodeOpen(false)}
            onCancel={() => setCodeOpen(false)}
          />
        </div>
      )}

      <div className="px-4">
        {erase === 'idle' ? (
          <button type="button" onClick={() => { setErase('confirm'); setEraseText(''); setError(''); }} className="text-sm font-semibold text-rose-600">
            Borrar la cuenta
          </button>
        ) : (
          <div className="rounded-[28px] bg-white px-4 py-4 ring-1 ring-slate-200/70 dark:bg-slate-900 dark:ring-white/10">
            <p className="text-sm font-medium text-slate-600 dark:text-slate-300">Se elimina todo y no se puede deshacer. Escribe borrar para confirmar.</p>
            <div className="mt-3">
              <Input label="Escribe borrar" value={eraseText} onChange={(event) => setEraseText(event.target.value)} placeholder="borrar" />
            </div>
            <div className="mt-3 flex items-center gap-4">
              <button type="button" onClick={() => void eraseAccount()} className="text-sm font-semibold text-rose-600">Confirmar</button>
              <button type="button" onClick={() => { setErase('idle'); setEraseText(''); }} className="text-sm font-semibold text-slate-500">Cancelar</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
