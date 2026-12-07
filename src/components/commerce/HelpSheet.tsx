/**
 * MACROFASE 08 (K) — Ayuda y soporte: artículos, preguntas frecuentes, contacto (error, idea o consulta) y tus
 * consultas con sus respuestas. Con la consulta solo viajan la versión y la plataforma; nunca datos financieros.
 */
import { useEffect, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { Modal } from '@/components/Modal';
import { Input } from '@/components/ui/Input';
import { ARTICLES, FAQ, listTickets, replyTicket, sendTicket, TICKET_KINDS, type HelpArticle, type Ticket, type TicketKind } from '@/lib/help';
import { cn } from '@/lib/utils';

const STATUS: Record<Ticket['status'], string> = { open: 'Abierta', answered: 'Respondida', closed: 'Cerrada' };

export function HelpSheet({ onClose, start = 'home' }: { onClose: () => void; start?: 'home' | 'contact' }) {
  const [view, setView] = useState<'home' | 'contact' | { article: HelpArticle } | { ticket: Ticket }>(start);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [kind, setKind] = useState<TicketKind>('error');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');

  const load = () => listTickets().then((data) => setTickets(data.tickets || [])).catch(() => undefined);
  useEffect(() => { void load(); }, []);

  const send = async () => {
    setError('');
    setBusy(true);
    try {
      await sendTicket(kind, subject.trim(), body.trim());
      setSubject('');
      setBody('');
      setNote('Enviada. Te contestamos aquí mismo, en «Tus consultas».');
      await load();
      setView('home');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se ha podido enviar.');
    } finally {
      setBusy(false);
    }
  };

  const answer = async (ticket: Ticket) => {
    setError('');
    setBusy(true);
    try {
      await replyTicket(ticket._id, reply.trim());
      setReply('');
      const data = await listTickets();
      setTickets(data.tickets || []);
      const fresh = (data.tickets || []).find((item) => item._id === ticket._id);
      if (fresh) setView({ ticket: fresh });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se ha podido enviar.');
    } finally {
      setBusy(false);
    }
  };

  const back = <button type="button" onClick={() => { setView('home'); setError(''); }} className="mb-3 text-sm font-semibold text-slate-500">‹ Ayuda</button>;
  const groups = [...new Set(ARTICLES.map((item) => item.group))];
  const dirty = view === 'contact' && (subject.trim().length > 0 || body.trim().length > 0);

  return (
    <Modal title="Ayuda" onClose={onClose} dirty={dirty} busy={busy}>
      {error && <p className="mb-3 rounded-2xl bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{error}</p>}
      {view === 'home' && (
        <div className="space-y-5">
          {note && <p className="rounded-2xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">{note}</p>}
          <button type="button" onClick={() => { setView('contact'); setNote(''); }} className="w-full rounded-[20px] bg-slate-950 px-4 py-3.5 text-[15px] font-semibold text-white dark:bg-white dark:text-slate-950">
            Escribir a soporte
          </button>
          {tickets.length > 0 && (
            <section>
              <h3 className="px-1 text-[13px] font-medium text-slate-500 dark:text-slate-400">Tus consultas</h3>
              <div className="mt-1.5 divide-y divide-slate-100 overflow-hidden rounded-[20px] bg-slate-50 dark:divide-white/5 dark:bg-white/[0.05]">
                {tickets.map((ticket) => (
                  <button key={ticket._id} type="button" onClick={() => setView({ ticket })} className="flex w-full items-center gap-3 px-4 py-3 text-left">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-semibold">{ticket.subject}</span>
                      <span className={cn('block text-[12px] font-medium', ticket.status === 'answered' ? 'text-emerald-700 dark:text-emerald-300' : 'text-slate-400')}>{STATUS[ticket.status]}</span>
                    </span>
                    <ChevronRight size={16} className="shrink-0 text-slate-300" aria-hidden />
                  </button>
                ))}
              </div>
            </section>
          )}
          {groups.map((group) => (
            <section key={group}>
              <h3 className="px-1 text-[13px] font-medium text-slate-500 dark:text-slate-400">{group}</h3>
              <div className="mt-1.5 divide-y divide-slate-100 overflow-hidden rounded-[20px] bg-slate-50 dark:divide-white/5 dark:bg-white/[0.05]">
                {ARTICLES.filter((item) => item.group === group).map((article) => (
                  <button key={article.id} type="button" onClick={() => setView({ article })} className="flex w-full items-center gap-3 px-4 py-3 text-left">
                    <span className="min-w-0 flex-1 text-[14px] font-semibold">{article.title}</span>
                    <ChevronRight size={16} className="shrink-0 text-slate-300" aria-hidden />
                  </button>
                ))}
              </div>
            </section>
          ))}
          <section>
            <h3 className="px-1 text-[13px] font-medium text-slate-500 dark:text-slate-400">Preguntas frecuentes</h3>
            <div className="mt-1.5 divide-y divide-slate-100 overflow-hidden rounded-[20px] bg-slate-50 dark:divide-white/5 dark:bg-white/[0.05]">
              {FAQ.map((item) => (
                <details key={item.q} className="group px-4 py-3">
                  <summary className="cursor-pointer list-none text-[14px] font-semibold">{item.q}</summary>
                  <p className="mt-1.5 text-[13px] font-medium leading-5 text-slate-500 dark:text-slate-300">{item.a}</p>
                </details>
              ))}
            </div>
          </section>
        </div>
      )}
      {typeof view === 'object' && 'article' in view && (
        <article>
          {back}
          <h3 className="text-[20px] font-semibold tracking-tight">{view.article.title}</h3>
          <div className="mt-3 space-y-3">
            {view.article.body.map((line) => <p key={line} className="text-[15px] font-medium leading-6 text-slate-600 dark:text-slate-300">{line}</p>)}
          </div>
          <button type="button" onClick={() => setView('contact')} className="mt-6 text-sm font-semibold text-slate-700 dark:text-slate-200">¿No lo resuelve? Escribe a soporte</button>
        </article>
      )}
      {view === 'contact' && (
        <div>
          {back}
          <div className="flex flex-wrap gap-2" role="group" aria-label="Tipo de consulta">
            {TICKET_KINDS.map((item) => (
              <button key={item.id} type="button" aria-pressed={kind === item.id} onClick={() => setKind(item.id)} className={cn('rounded-full px-3.5 py-2 text-[13px] font-semibold', kind === item.id ? 'bg-slate-950 text-white dark:bg-white dark:text-slate-950' : 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300')}>
                {item.label}
              </button>
            ))}
          </div>
          <div className="mt-4 space-y-4">
            <Input label="Asunto" value={subject} maxLength={120} onChange={(event) => setSubject(event.target.value)} placeholder="En pocas palabras" />
            <label className="block">
              <span className="mb-1.5 block text-[13px] font-medium text-slate-500 dark:text-slate-400">Cuéntanos</span>
              <textarea value={body} maxLength={4000} onChange={(event) => setBody(event.target.value)} rows={6} className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-[15px] font-medium outline-none focus:border-slate-400 dark:border-white/15 dark:bg-white/5" placeholder={kind === 'error' ? 'Qué hacías, qué esperabas y qué ha pasado' : 'Escribe aquí'} />
            </label>
            <p className="text-[12px] font-medium leading-5 text-slate-400">Se envía tu texto con la versión de la app y el tipo de dispositivo. No se adjunta ningún dato de tus cuentas. No pegues contraseñas ni números de tarjeta: si lo haces, se ocultan.</p>
            <button type="button" disabled={busy || subject.trim().length < 3 || body.trim().length < 10} onClick={() => void send()} className="w-full rounded-full bg-slate-950 px-4 py-3 text-[15px] font-semibold text-white disabled:opacity-40 dark:bg-white dark:text-slate-950">
              {busy ? 'Enviando…' : 'Enviar'}
            </button>
          </div>
        </div>
      )}
      {typeof view === 'object' && 'ticket' in view && (
        <div>
          {back}
          <h3 className="text-[18px] font-semibold tracking-tight">{view.ticket.subject}</h3>
          <p className="mt-0.5 text-[12px] font-medium text-slate-400">{STATUS[view.ticket.status]}</p>
          <div className="mt-4 space-y-2">
            <p className="rounded-[18px] bg-slate-100 px-4 py-3 text-[14px] font-medium leading-5 dark:bg-white/10">{view.ticket.body}</p>
            {view.ticket.replies.map((item, index) => (
              <p key={index} className={cn('rounded-[18px] px-4 py-3 text-[14px] font-medium leading-5', item.from === 'support' ? 'bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-100' : 'bg-slate-100 dark:bg-white/10')}>
                {item.from === 'support' && <span className="mb-1 block text-[12px] font-semibold">Soporte de Balance</span>}
                {item.body}
              </p>
            ))}
          </div>
          {view.ticket.status !== 'closed' && (
            <div className="mt-4 space-y-2">
              <Input label="Responder" value={reply} onChange={(event) => setReply(event.target.value)} />
              <button type="button" disabled={busy || reply.trim().length < 2} onClick={() => void answer(view.ticket)} className="w-full rounded-full bg-slate-950 px-4 py-3 text-[15px] font-semibold text-white disabled:opacity-40 dark:bg-white dark:text-slate-950">Enviar</button>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
