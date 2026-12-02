/** Comparación visual del dock. `now` es el cristal actual; `old` es el publicado (e386b79). */
export const DOCK_LOOKS = [
  { id: 'now', label: 'El de ahora', hint: 'Cristal gris y cámara en grafito.' },
  { id: 'now-clear', label: 'El de ahora, más transparente', hint: 'El mismo, con el fondo más visible.' },
  { id: 'old', label: 'El de antes', hint: 'Cristal blanco y cámara negra. El que está publicado.' },
  { id: 'old-clear', label: 'El de antes, más transparente', hint: 'El mismo, con el fondo más visible.' },
] as const;

export type DockLook = (typeof DOCK_LOOKS)[number]['id'];

const KEY = 'pat_dock_look';

export function readDockLook(): DockLook {
  const saved = localStorage.getItem(KEY);
  return DOCK_LOOKS.some((item) => item.id === saved) ? (saved as DockLook) : 'now';
}

export function applyDockLook(look: DockLook) {
  if (look === 'now') document.documentElement.removeAttribute('data-dock-look');
  else document.documentElement.setAttribute('data-dock-look', look);
}

export function saveDockLook(look: DockLook) {
  localStorage.setItem(KEY, look);
  applyDockLook(look);
}
