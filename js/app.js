/* Punto de enlace entre las vistas y el enrutador (evita dependencias circulares). */

export const app = {
  /** Vuelve a pintar la vista actual conservando el scroll. Lo define main.js. */
  refresh() {},
  go(hash) { location.hash = hash; },
  /** Se llama al cambiar de perfil (lo define main.js). */
  switched() {},
  back(fallback = '#/') {
    if (history.length > 1 && document.referrer !== undefined) history.back();
    else location.hash = fallback;
  },
};
