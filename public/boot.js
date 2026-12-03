/* MACROFASE 06.5 (F) y 06.5.B (1.2): se ejecuta antes del primer dibujo (archivo propio: la CSP no admite scripts en línea).
   Pone el tema antes de pintar nada, para que el arranque no cambie de claro a oscuro (o al revés) al llegar la
   respuesta del servidor. Con una sesión guardada que no ha caducado, el tema es el de la última sesión; sin sesión
   (o con una ya caducada) lo siguiente es la entrada, que es clara, así que se arranca en claro. Solo lee claves
   locales; no decide nada sobre la sesión: eso lo sigue haciendo el servidor. */
(function () {
  try {
    var root = document.documentElement;
    var token = localStorage.getItem('pat_token');
    var alive = Boolean(token);
    if (token && !localStorage.getItem('pat_refresh')) {
      try {
        var part = (token.split('.')[1] || '').replace(/-/g, '+').replace(/_/g, '/');
        var exp = JSON.parse(atob(part)).exp;
        if (typeof exp === 'number' && exp * 1000 <= Date.now()) alive = false;
      } catch (error) {
        /* Token que no se puede leer aquí: lo decide el servidor. */
      }
    }
    var saved = alive ? localStorage.getItem('pat_theme') : 'light';
    var system = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    var dark = saved === 'dark' || (saved !== 'light' && system);
    root.classList.add(dark ? 'dark' : 'light');
    root.style.colorScheme = dark ? 'dark' : 'light';
    var color = dark ? '#000000' : '#ffffff';
    var metas = document.querySelectorAll('meta[name="theme-color"]');
    for (var i = 0; i < metas.length; i += 1) metas[i].setAttribute('content', color);
  } catch (error) {
    /* Sin almacenamiento local: se queda el tema del sistema (reglas @media de index.html). */
  }
})();
