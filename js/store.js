/* Estado en memoria + persistencia inmediata en cada cambio. */

import { storage } from './storage.js';
import { createProfile, DEFAULT_SETTINGS, PROFILE_DEFAULTS, SCHEMA, COLORS } from './seed.js';
import { dateStr } from './util.js';

export const state = { meta: null, profiles: {} };

/** Estado efímero de la interfaz (no se guarda). */
export const ui = {
  weekOffset: 0,
  progressTab: 'resumen',
  historyFilter: 'completed',
  showIgnored: false,
  calendarMonth: null,
  chartMode: 'week',
  chartMetric: 'sessions',
  exerciseMetric: 'weight',
  rest: null, // { sessionId, endsAt, total }
};

let saveErrorHandler = () => {};
export const onSaveError = (fn) => { saveErrorHandler = fn; };

/** Rellena campos que falten (datos antiguos o importados) sin pisar los existentes. */
export function normalizeProfile(p) {
  p.schema = SCHEMA;
  p.name = String(p.name || 'Perfil').slice(0, 30);
  if (!COLORS.some((c) => c.id === p.color)) p.color = 'cobalt';
  p.settings = { ...DEFAULT_SETTINGS, ...(p.settings || {}) };
  p.startDate = p.startDate || dateStr();
  p.plan = p.plan || { effectiveFrom: p.startDate, days: [] };
  p.plan.effectiveFrom = p.plan.effectiveFrom || p.startDate;
  p.plan.days = Array.isArray(p.plan.days) ? p.plan.days : [];
  p.sessions = Array.isArray(p.sessions) ? p.sessions : [];
  p.notes = Array.isArray(p.notes) ? p.notes : [];
  p.ignoredMissed = Array.isArray(p.ignoredMissed) ? p.ignoredMissed : [];
  for (const s of p.sessions) {
    s.exercises = Array.isArray(s.exercises) ? s.exercises : [];
    s.pain = s.pain || { before: null, during: null, after: null, swelling: false, notes: '' };
  }
  return p;
}

export async function initStore() {
  await storage.init();
  let meta = storage.loadMeta();
  const fresh = !meta;
  if (!meta) {
    meta = {
      schema: SCHEMA,
      createdAt: Date.now(),
      activeProfileId: PROFILE_DEFAULTS[0].id,
      profiles: PROFILE_DEFAULTS.map((p) => ({ id: p.id })),
      lastBackupAt: null,
    };
  }
  state.meta = meta;
  for (const { id } of meta.profiles) {
    let p = storage.loadProfile(id);
    if (!p) {
      const def = PROFILE_DEFAULTS.find((d) => d.id === id) || PROFILE_DEFAULTS[0];
      p = createProfile({ ...def, id });
      storage.saveProfile(p);
    }
    state.profiles[id] = normalizeProfile(p);
  }
  if (!state.profiles[meta.activeProfileId]) meta.activeProfileId = meta.profiles[0].id;
  if (fresh) storage.saveMeta(meta);
  return { fresh };
}

export const activeProfile = () => state.profiles[state.meta.activeProfileId];
export const profileList = () => state.meta.profiles.map(({ id }) => state.profiles[id]);

/** Guarda un perfil en cuanto cambia. Devuelve false si el navegador no pudo escribir. */
export function save(profile = activeProfile()) {
  profile.updatedAt = Date.now();
  const ok = storage.saveProfile(profile);
  if (!ok) saveErrorHandler(storage.lastError);
  return ok;
}

/* Guardado diferido mientras se escribe (evita escribir en cada tecla). Se vacía al ocultar la página. */
const pending = new Set();
let pendingTimer = null;

export function flushSaves() {
  clearTimeout(pendingTimer);
  pendingTimer = null;
  for (const p of pending) save(p);
  pending.clear();
}

export function saveSoon(profile = activeProfile()) {
  pending.add(profile);
  clearTimeout(pendingTimer);
  pendingTimer = setTimeout(flushSaves, 250);
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', flushSaves);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushSaves(); });
}

export function saveMeta() {
  const ok = storage.saveMeta(state.meta);
  if (!ok) saveErrorHandler(storage.lastError);
  return ok;
}

export function setActiveProfile(id) {
  if (!state.profiles[id]) return false;
  state.meta.activeProfileId = id;
  saveMeta();
  return true;
}

/** Sustituye todos los datos (importar copia). */
export function replaceAll({ meta, profiles }) {
  for (const { id } of state.meta.profiles) storage.removeProfile(id);
  state.meta = { ...meta, lastBackupAt: state.meta.lastBackupAt };
  state.profiles = {};
  for (const { id } of state.meta.profiles) {
    state.profiles[id] = normalizeProfile(profiles[id]);
    storage.saveProfile(state.profiles[id]);
  }
  if (!state.profiles[state.meta.activeProfileId]) state.meta.activeProfileId = state.meta.profiles[0].id;
  saveMeta();
}

export function resetProfileHistory(profile) {
  profile.sessions = [];
  profile.ignoredMissed = [];
  profile.startDate = dateStr();
  profile.plan.effectiveFrom = profile.startDate;
  save(profile);
}
