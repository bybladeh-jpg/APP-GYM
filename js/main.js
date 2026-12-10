/* Arranque, enrutador y barra de navegación inferior. */

import { h, clear, todayStr } from './util.js';
import { icon } from './icons.js';
import { initStore, activeProfile, state, ui, save, onSaveError, flushSaves } from './store.js';
import { storage } from './storage.js';
import * as M from './model.js';
import { app } from './app.js';
import { toast } from './ui.js';
import { stopRest } from './rest.js';
import { applyAccent } from './views/common.js';
import { renderHome } from './views/home.js';
import { renderWorkout } from './views/workout.js';
import { renderProgress, renderExerciseDetail } from './views/progress.js';
import { renderPlan, renderPlanDay } from './views/plan.js';
import { renderSettings } from './views/settings.js';

const ROUTES = [
  { re: /^\/$/, tab: 'home', render: renderHome },
  { re: /^\/workout\/([^/]+)$/, tab: null, render: renderWorkout, keys: ['id'] },
  { re: /^\/progress$/, tab: 'progress', render: renderProgress },
  { re: /^\/progress\/exercise\/(.+)$/, tab: 'progress', render: renderExerciseDetail, keys: ['id'], sub: true },
  { re: /^\/plan$/, tab: 'plan', render: renderPlan },
  { re: /^\/plan\/day\/([^/]+)$/, tab: 'plan', render: renderPlanDay, keys: ['id'], sub: true },
  { re: /^\/settings$/, tab: 'settings', render: renderSettings },
];

const TABS = [
  { id: 'home', label: 'Inicio', icon: 'home', href: '#/' },
  { id: 'progress', label: 'Progreso', icon: 'chart', href: '#/progress' },
  { id: 'plan', label: 'Plan', icon: 'plan', href: '#/plan' },
  { id: 'settings', label: 'Ajustes', icon: 'sliders', href: '#/settings' },
];

let viewRoot;
let tabbar;
let cleanup = null;
let current = null;

function parseHash() {
  const path = (location.hash || '#/').slice(1) || '/';
  for (const r of ROUTES) {
    const m = path.match(r.re);
    if (m) {
      const params = {};
      (r.keys || []).forEach((k, i) => { params[k] = m[i + 1]; });
      return { route: r, params, path };
    }
  }
  return null;
}

function buildTabbar() {
  tabbar = h('nav', { class: 'tabbar', 'aria-label': 'Navegación principal' },
    TABS.map((t) => h('a', { href: t.href, class: 'tab', 'data-tab': t.id, 'aria-label': t.label },
      h('span', { class: 'tab-ic' }, icon(t.icon, 24)), h('span', { class: 'tab-label' }, t.label))));
  document.getElementById('app').appendChild(tabbar);
}

function paintTabbar(activeTab) {
  tabbar.hidden = !activeTab;
  document.body.classList.toggle('no-tabbar', !activeTab);
  tabbar.querySelectorAll('.tab').forEach((a) => {
    const on = a.dataset.tab === activeTab;
    a.classList.toggle('on', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
}

function runCleanup(leaving) {
  if (cleanup) {
    try { cleanup(leaving); } catch (e) { console.error(e); }
    cleanup = null;
  }
}

function showError(err) {
  console.error(err);
  clear(viewRoot);
  viewRoot.appendChild(h('div', { class: 'screen' },
    h('div', { class: 'empty' },
      h('div', { class: 'empty-icon' }, icon('alert', 28)),
      h('h3', null, 'Algo ha fallado al mostrar esta pantalla'),
      h('p', { class: 'muted' }, 'Tus datos están guardados. Vuelve al inicio o recarga la app.'),
      h('div', { class: 'btn-row' },
        h('button', { class: 'btn ghost', onClick: () => location.reload() }, 'Recargar'),
        h('button', { class: 'btn primary', onClick: () => { location.hash = '#/'; } }, 'Ir al inicio')))));
}

function render({ keepScroll = false, leaving = true } = {}) {
  const parsed = parseHash();
  if (!parsed) { location.replace('#/'); return; }
  const scroll = keepScroll ? window.scrollY : 0;
  runCleanup(leaving);
  clear(viewRoot);
  const { route, params, path } = parsed;
  current = path;
  applyAccent(activeProfile());
  paintTabbar(route.tab);
  try {
    const result = route.render(viewRoot, params);
    cleanup = typeof result === 'function' ? result : null;
  } catch (e) {
    showError(e);
    return;
  }
  viewRoot.classList.remove('enter');
  void viewRoot.offsetWidth;
  if (!keepScroll) viewRoot.classList.add('enter');
  window.scrollTo(0, scroll);
}

app.refresh = () => render({ keepScroll: true, leaving: false });

app.switched = () => {
  stopRest();
  ui.weekOffset = 0;
  ui.calendarMonth = null;
  ui.historyFilter = 'completed';
  ui.showIgnored = false;
  const parsed = parseHash();
  const profileBound = parsed && (!parsed.route.tab || parsed.route.sub);
  if (profileBound) location.hash = '#/';
  else render({ leaving: true });
  if (!profileBound) window.scrollTo(0, 0);
  const p = activeProfile();
  toast(`Perfil: ${p.name}`);
};

/* Quita las sesiones vacías que quedaron abiertas por error (sin ningún dato). */
function dropEmptySessions() {
  for (const id of Object.keys(state.profiles)) {
    const p = state.profiles[id];
    const before = p.sessions.length;
    p.sessions = p.sessions.filter((s) => !(s.status === 'in_progress' && !M.sessionHasData(s) && !s.manual));
    if (p.sessions.length !== before) save(p);
  }
}

async function boot() {
  viewRoot = document.getElementById('view');
  onSaveError(() => toast('No se pudo guardar. Exporta una copia desde Ajustes y libera espacio.', { kind: 'error', ms: 8000 }));
  await initStore();
  dropEmptySessions();
  if (storage.kind !== 'localStorage') {
    toast('Este navegador bloquea el almacenamiento: tus datos no se conservarán al cerrar.', { kind: 'error', ms: 9000 });
  }
  if (storage.corruptKeys.length) {
    toast('Se detectaron datos dañados y se apartaron. Puedes importar una copia desde Ajustes.', { kind: 'error', ms: 9000 });
  }
  buildTabbar();
  window.addEventListener('hashchange', () => render());
  document.addEventListener('visibilitychange', () => {
    // Si vuelves a la app otro día, refresca el estado de la semana.
    if (document.visibilityState === 'visible' && current === '/' && lastDay !== todayStr()) { lastDay = todayStr(); render({ keepScroll: true, leaving: false }); }
  });
  render();
  document.getElementById('splash')?.remove();
  registerSW();
}

let lastDay = todayStr();

function registerSW() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('Service worker no disponible', e));
}

window.addEventListener('error', (e) => console.error('Error:', e.error || e.message));
window.addEventListener('unhandledrejection', (e) => console.error('Promesa rechazada:', e.reason));

boot().catch((e) => {
  const splash = document.getElementById('splash');
  if (splash) splash.textContent = 'No se pudo iniciar la app. Recarga la página.';
  console.error(e);
});

export { flushSaves };
