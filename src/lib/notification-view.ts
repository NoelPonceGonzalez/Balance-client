import type { AppNotification } from './types';

/**
 * F.4.C — Presentación de avisos. Solo lee lo que el servidor ya guarda (quoteKey, dirección, título);
 * no decide qué se avisa ni cuándo. Las categorías salen de los prefijos que el motor ya escribe:
 *   event:            → Mercado (hechos de bolsa)
 *   move:             → Inversiones (movimiento de algo que tienes o sigues)
 *   skin:/tracked:/listing: → Alertas personales (vigilancias que creó el usuario)
 *   plan-due:/plan-auto:/plan-inv: → Planes
 *   reparto:/trip-remind:          → Gastos compartidos
 *   sin clave + «Orden límite ejecutada» → Órdenes internas
 *   smart:                         → Inteligencia (avisos inteligentes, solo si el usuario los activó; MACROFASE 04)
 *   resto (clave de cotización)     → Mercado
 * «Actividad de cuenta» no existe en el motor actual, así que no se inventa.
 */
export type NoticeCategory = 'market' | 'investment' | 'personal' | 'plan' | 'shared' | 'order' | 'smart';

export interface NoticeView {
  category: NoticeCategory;
  /** Nombre de la categoría. */
  label: string;
  /** Matiz dentro de la categoría (Bolsa, Skin, Oferta…), o vacío. */
  detail: string;
  /** Color del dato financiero: solo mercado/inversiones/alertas con dirección de precio. */
  tone: 'up' | 'down' | 'neutral';
}

export const CATEGORY_LABEL: Record<NoticeCategory, string> = {
  market: 'Mercado',
  investment: 'Inversiones',
  personal: 'Alertas personales',
  plan: 'Planes',
  shared: 'Gastos compartidos',
  order: 'Órdenes internas',
  smart: 'Inteligencia',
};

const LIMIT_TITLE = 'Orden límite ejecutada';

function base(category: NoticeCategory, detail: string, item: Pick<AppNotification, 'direction'>, priced: boolean): NoticeView {
  const tone = priced && item.direction !== 'due' ? item.direction : 'neutral';
  return { category, label: CATEGORY_LABEL[category], detail, tone };
}

export function noticeView(item: Pick<AppNotification, 'quoteKey' | 'direction' | 'title'>): NoticeView {
  const key = item.quoteKey || '';
  if (key.startsWith('smart:')) return base('smart', 'Aviso inteligente', item, false);
  if (key.startsWith('reparto:') || key.startsWith('trip-remind:')) return base('shared', key.startsWith('trip-remind:') ? 'Recordatorio' : '', item, false);
  if (key.startsWith('plan-due:') || key.startsWith('plan-auto:') || key.startsWith('plan-inv:')) {
    return base('plan', key.startsWith('plan-inv:') ? 'Inversión del plan' : key.startsWith('plan-auto:') ? 'Hecho' : 'Pendiente', item, false);
  }
  if (key.startsWith('skin:')) return base('personal', 'Skin', item, true);
  if (key.startsWith('tracked:')) return base('personal', 'Anuncio', item, true);
  if (key.startsWith('listing:')) return base('personal', 'Oferta', item, false);
  if (key.startsWith('move:')) return base('investment', 'Activo', item, true);
  if (key.startsWith('event:')) return base('market', 'Bolsa', item, false);
  if (!key && item.title === LIMIT_TITLE) return base('order', 'Orden límite', item, false);
  if (!key && item.direction === 'due') return base('plan', '', item, false);
  return base('market', key ? 'Cotización' : '', item, Boolean(key));
}

export type TimeGroup = 'today' | 'yesterday' | 'week' | 'older';

export const GROUP_LABEL: Record<TimeGroup, string> = {
  today: 'Hoy',
  yesterday: 'Ayer',
  week: 'Esta semana',
  older: 'Anteriores',
};

function dayStart(at: Date): number {
  return new Date(at.getFullYear(), at.getMonth(), at.getDate()).getTime();
}

/** Por días de calendario locales: «Esta semana» = los 7 días anteriores a ayer. Fechas futuras o rotas → Hoy / Anteriores. */
export function timeGroup(createdAt: string, now: Date = new Date()): TimeGroup {
  const at = new Date(createdAt);
  if (Number.isNaN(at.getTime())) return 'older';
  const today = dayStart(now);
  const day = dayStart(at);
  if (day >= today) return 'today';
  const days = Math.round((today - day) / 86_400_000);
  if (days === 1) return 'yesterday';
  if (days <= 7) return 'week';
  return 'older';
}

export interface NoticeGroup<T> {
  group: TimeGroup;
  label: string;
  items: T[];
}

/** Ordena de más nuevo a más antiguo (estable) y agrupa. No descarta ningún aviso. */
export function groupNotices<T extends Pick<AppNotification, 'createdAt'>>(items: T[], now: Date = new Date()): NoticeGroup<T>[] {
  const time = (item: T) => {
    const value = new Date(item.createdAt).getTime();
    return Number.isNaN(value) ? -Infinity : value;
  };
  const sorted = items.map((item, index) => ({ item, index })).sort((a, b) => time(b.item) - time(a.item) || a.index - b.index);
  const order: TimeGroup[] = ['today', 'yesterday', 'week', 'older'];
  const buckets = new Map<TimeGroup, T[]>();
  for (const { item } of sorted) {
    const group = timeGroup(item.createdAt, now);
    buckets.set(group, [...(buckets.get(group) || []), item]);
  }
  return order.filter((group) => buckets.has(group)).map((group) => ({ group, label: GROUP_LABEL[group], items: buckets.get(group) as T[] }));
}
