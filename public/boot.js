/* MACROFASE 06.5 (F): se ejecuta antes del primer dibujo (archivo propio: la CSP no admite scripts en línea).
   Pone el tema guardado de la última sesión antes de pintar nada, para que el arranque no cambie de claro a oscuro
   (o al revés) cuando llega la respuesta del servidor. Solo lee dos claves locales; no toca la sesión. */
(function () {
  try {
    var root = document.documentElement;
    var saved = localStorage.getItem('pat_token') ? localStorage.getItem('pat_theme') : null;
    var system = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    var dark = saved === 'dark' || (saved !== 'light' && system);
    root.classList.add(dark ? 'dark' : 'light');
    root.style.colorScheme = dark ? 'dark' : 'light';
    var color = dark ? '#0c0b0a' : '#f6f3ee';
    var metas = document.querySelectorAll('meta[name="theme-color"]');
    for (var i = 0; i < metas.length; i += 1) metas[i].setAttribute('content', color);
  } catch (error) {
    /* Sin almacenamiento local: se queda el tema del sistema (reglas @media de index.html). */
  }
})();
