/**
 * MACROFASE 08 (K) — Centro de ayuda: artículos y preguntas frecuentes, en el propio cliente (sin servicio externo).
 * Textos breves, sin promesas legales: lo jurídico remite a los documentos cuando estén publicados.
 */
import { api } from './api';

export interface HelpArticle { id: string; title: string; body: string[]; group: string }

export const ARTICLES: HelpArticle[] = [
  { id: 'empezar', group: 'Primeros pasos', title: 'Cómo empezar en dos minutos', body: [
    'Crea una cuenta (por ejemplo, la del banco) con su saldo de hoy. Con eso ya ves tu dinero en el Resumen.',
    'Después apunta movimientos con el botón + o importa un extracto CSV de tu banco desde Finanzas › Importar.',
    'Si tienes inversiones, añádelas a una cartera: Balance calcula coste, resultado y rentabilidad.',
  ] },
  { id: 'importar', group: 'Primeros pasos', title: 'Importar movimientos del banco', body: [
    'En Finanzas › Importar eliges un archivo CSV, revisas las columnas y ves qué filas son nuevas y cuáles parecen repetidas.',
    'Nada se guarda hasta que confirmas, y una importación se puede deshacer entera.',
  ] },
  { id: 'inversiones', group: 'Inversiones', title: 'Cómo calcula Balance tus inversiones', body: [
    'Las ventas usan el método FIFO: primero salen las participaciones más antiguas.',
    'El resultado latente compara el valor de hoy con lo que pagaste; el realizado sale de las ventas.',
    'Las cotizaciones son orientativas y pueden llegar con retraso.',
  ] },
  { id: 'avisos', group: 'Avisos', title: 'Avisos de precio y de tus planes', body: [
    'Los avisos de precio, de planes y de movimientos son gratuitos en todos los planes.',
    'Actívalos en Ajustes › Móvil. Puedes probar uno para ver cómo llega.',
  ] },
  { id: 'compartidos', group: 'Planes compartidos', title: 'Planes y gastos compartidos', body: [
    'Invita a otras personas con el código del plan. Cada gasto se reparte a partes iguales, por importes o por porcentajes.',
    'Si alguien borra su cuenta, el plan se conserva para los demás con sus gastos, sin su nombre.',
  ] },
  { id: 'privacidad', group: 'Privacidad y datos', title: 'Tus datos son tuyos', body: [
    'Puedes descargar todos tus datos en Ajustes › Tus datos, en cualquier plan y también después de dejar de pagar.',
    'Borrar la cuenta elimina tus datos personales. Las facturas se conservan sin tu nombre por obligación legal.',
    'La analítica de uso, si se activa, nunca incluye importes, activos, fotos, preguntas ni bancos.',
  ] },
  { id: 'planes', group: 'Planes y pagos', title: 'Planes Free, Plus e Intelligence', body: [
    'Free es Balance completo para llevar tu dinero: cuentas, movimientos, inversiones, mercado, avisos, planes compartidos y exportación.',
    'Plus añade informes avanzados, análisis de cartera, simulaciones y automatización. Intelligence añade el asistente con inteligencia artificial.',
    'Si cancelas, conservas el plan hasta el final del periodo pagado y después pasas a Free sin perder datos.',
  ] },
  { id: 'inteligencia', group: 'Planes y pagos', title: 'Cómo funciona la inteligencia', body: [
    'El asistente responde con tus cifras. Cada plan incluye un uso mensual; si se agota, las funciones sin inteligencia siguen igual.',
    'Balance no da asesoramiento financiero personalizado ni recomienda comprar o vender.',
  ] },
  { id: 'seguridad', group: 'Seguridad', title: 'Código de acceso, huella y sesiones', body: [
    'El código de 4 números protege tu dinero al abrir la app. Puedes usar la huella o la cara si tu móvil lo permite.',
    'En Ajustes › Cuenta puedes cerrar la sesión en todos tus otros dispositivos.',
  ] },
];

export const FAQ: { q: string; a: string }[] = [
  { q: '¿Balance se conecta a mi banco?', a: 'No. Tú apuntas o importas tus movimientos. Balance no pide las claves de tu banco.' },
  { q: '¿Qué pasa con mis datos si dejo de pagar?', a: 'Nada se borra. Conservas todo y puedes exportarlo; solo dejan de funcionar las herramientas avanzadas.' },
  { q: '¿Puedo cancelar cuando quiera?', a: 'Sí, desde Ajustes › Tu plan, en dos toques. Mantienes el plan hasta el final del periodo pagado.' },
  { q: '¿Balance me dice en qué invertir?', a: 'No. Balance ordena y explica tus cifras; no recomienda productos ni da asesoramiento financiero.' },
  { q: '¿Las cotizaciones son en tiempo real?', a: 'Son orientativas y pueden llegar con retraso. No sirven para operar.' },
  { q: '¿Cómo borro mi cuenta?', a: 'En Ajustes, al final, «Borrar la cuenta». Se elimina todo lo personal y no se puede deshacer.' },
];

export const TICKET_KINDS = [
  { id: 'error', label: 'Algo no funciona' },
  { id: 'idea', label: 'Una sugerencia' },
  { id: 'cuenta', label: 'Mi cuenta' },
  { id: 'suscripcion', label: 'Mi suscripción' },
  { id: 'datos', label: 'Mis datos' },
  { id: 'otro', label: 'Otra cosa' },
] as const;
export type TicketKind = (typeof TICKET_KINDS)[number]['id'];

export interface Ticket {
  _id: string;
  category: TicketKind;
  subject: string;
  body: string;
  status: 'open' | 'answered' | 'closed';
  replies: { from: 'user' | 'support'; body: string; at: string }[];
  createdAt: string;
  updatedAt: string;
}

/** Datos técnicos mínimos que se envían con una consulta (K.4): versión y plataforma, nada más. */
export function techContext(): { version: string; platform: string } {
  const standalone = typeof window !== 'undefined' && (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const os = /iPhone|iPad/.test(ua) ? 'ios' : /Android/.test(ua) ? 'android' : 'web';
  return { version: (import.meta.env?.VITE_APP_VERSION as string | undefined) || 'web', platform: `${os}${standalone ? '-app' : ''}` };
}

export const listTickets = () => api<{ tickets: Ticket[] }>('/api/support/tickets');
export const sendTicket = (category: TicketKind, subject: string, body: string) =>
  api<{ id: string }>('/api/support/tickets', { method: 'POST', body: JSON.stringify({ category, subject, body, ...techContext() }) });
export const replyTicket = (id: string, body: string) => api<{ ok: true }>(`/api/support/tickets/${id}/reply`, { method: 'POST', body: JSON.stringify({ body }) });
