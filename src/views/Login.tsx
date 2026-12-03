import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Lock, Eye, EyeOff } from 'lucide-react';
import { InstallApp } from '@/components/InstallApp';
import { QuietLoad } from '@/components/QuietLoad';
import { Mark } from '@/components/Mark';
import { PasswordReset } from '@/components/PasswordReset';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { api, keepGate } from '@/lib/api';
import { storeSession } from '@/lib/session';
import { enterDemo } from '@/lib/demo';
import { cn } from '@/lib/utils';
import type { User as AppUser } from '@/lib/types';

// MACROFASE 08 (E.1/L): versión de las condiciones publicadas. Vacía mientras los textos jurídicos son borradores
// (B058): entonces no se pide aceptarlas y solo se informa de la privacidad.
const TERMS_VERSION = (import.meta.env?.VITE_TERMS_VERSION as string | undefined) || '';

export function LoginView({ onLogin }: { onLogin: (user: AppUser, token: string) => void }) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [recover, setRecover] = useState(false);
  const [accepted, setAccepted] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoading(true);
    setError('');
    const form = new FormData(event.currentTarget);
    const typedLogin = String(form.get('username') || '').trim();
    const typedPassword = String(form.get('password') || password);
    try {
      if (mode === 'register' && !/^[a-zA-Z][a-zA-Z0-9._-]{2,23}$/.test(username.trim())) {
        throw new Error('El usuario empieza por una letra y tiene entre 3 y 24 caracteres.');
      }
      if (mode === 'register' && TERMS_VERSION && !accepted) throw new Error('Para crear la cuenta, acepta las condiciones.');
      const path = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const body = mode === 'login' ? { login: typedLogin, password: typedPassword } : { name, username: username.trim(), email, password, ...(TERMS_VERSION && accepted ? { terms: TERMS_VERSION } : {}) };
      const data = await api<{ token: string; refreshToken?: string; user: AppUser; gate?: string }>(path, { method: 'POST', body: JSON.stringify(body) });
      storeSession(data);
      keepGate(data.gate);
      onLogin(data.user, data.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se ha podido entrar.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-scroll relative bg-white text-slate-950">
      <div className="mx-auto flex min-h-full w-full max-w-[26rem] flex-col justify-center px-6 py-14">
        <div className="mb-10">
          <div className="mb-6 text-[#1c1915]">
            <Mark size={40} />
          </div>
          <h1 className="text-[1.75rem] font-semibold tracking-tight">Balance</h1>
          <p className="mt-2 text-sm leading-6 text-slate-500">Entras con tu usuario. Si aún no tienes código, la siguiente pantalla se queda hasta que lo guardes.</p>
          <div className="mt-5">
            <InstallApp />
          </div>
        </div>

        <div className="mb-8 flex gap-6 border-b border-slate-200">
          {(['login', 'register'] as const).map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => {
                setMode(item);
                setError('');
              }}
              className={cn(
                '-mb-px border-b pb-3 text-sm font-semibold',
                mode === item ? 'border-slate-950 text-slate-950' : 'border-transparent text-slate-400',
              )}
            >
              {item === 'login' ? 'Entrar' : 'Crear cuenta'}
            </button>
          ))}
        </div>

        {recover ? (
          <div className="space-y-4">
            <PasswordReset onDone={onLogin} />
            <button type="button" onClick={() => setRecover(false)} className="text-sm font-semibold text-slate-500">
              Volver a entrar
            </button>
          </div>
        ) : (
        <form onSubmit={submit} className="space-y-5" autoComplete={mode === 'login' ? 'on' : 'off'}>
          {mode === 'register' && (
            <>
              <Input label="Nombre" value={name} onChange={(e) => setName(e.target.value)} required autoComplete="name" placeholder="Cómo quieres que aparezca" />
              <Input label="Usuario" value={username} onChange={(e) => setUsername(e.target.value)} required autoComplete="username" placeholder="noel" spellCheck={false} />
              <Input label="Correo" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" placeholder="tu@email.com" />
            </>
          )}
          {mode === 'login' && (
            <Input
              label="Correo o usuario"
              name="username"
              required
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="Usuario o correo"
            />
          )}
          <Input
            key={mode}
            label="Contraseña"
            type={showPassword ? 'text' : 'password'}
            name="password"
            required
            minLength={mode === 'register' ? 8 : undefined}
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            {...(mode === 'register' ? { value: password, onChange: (event: ChangeEvent<HTMLInputElement>) => setPassword(event.target.value) } : {})}
            icon={<Lock size={16} />}
            placeholder={mode === 'register' ? 'Mínimo 8 caracteres' : 'Tu contraseña'}
            trailing={
              <button type="button" onClick={() => setShowPassword((value) => !value)} className="rounded-lg p-2 text-slate-400" aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}>
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            }
          />
          {mode === 'register' && (
            TERMS_VERSION ? (
              <label className="flex items-start gap-3 text-[13px] font-medium leading-5 text-slate-500">
                <input type="checkbox" checked={accepted} onChange={(event) => setAccepted(event.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-slate-950" />
                <span>Acepto las <a href="/condiciones.html" target="_blank" rel="noreferrer" className="font-semibold text-slate-700 underline">condiciones</a> y he leído la <a href="/privacidad.html" target="_blank" rel="noreferrer" className="font-semibold text-slate-700 underline">información de privacidad</a>.</span>
              </label>
            ) : (
              <p className="text-[13px] font-medium leading-5 text-slate-500">
                Tus datos se tratan como explica la <a href="/privacidad.html" target="_blank" rel="noreferrer" className="font-semibold text-slate-700 underline">información de privacidad</a>. Balance no pide las claves de tu banco.
              </p>
            )
          )}
          {error && <p className="text-sm font-medium text-rose-700">{error}</p>}
          <Button type="submit" variant="secondary" className="w-full" size="lg" disabled={loading}>
            {loading ? 'Un momento…' : mode === 'login' ? 'Entrar' : 'Crear cuenta'}
          </Button>
          {mode === 'login' && (
            <button type="button" onClick={() => setRecover(true)} className="w-full text-sm font-semibold text-slate-500">
              Cambiar contraseña
            </button>
          )}
          <button type="button" onClick={enterDemo} className="w-full rounded-[1.4rem] border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-700">
            Probar con datos de ejemplo
          </button>
        </form>
        )}
      </div>
      {loading && <QuietLoad kind="screen" />}
    </div>
  );
}
