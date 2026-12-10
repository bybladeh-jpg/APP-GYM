/* Lógica de dominio: sesiones, historial, referencias de peso, estadísticas, dolor y edición del plan.
   Son funciones sobre objetos de perfil: no tocan el DOM ni el almacenamiento. */

import {
  addDays, addMonths, clamp, dateStr, fmtDateShort, fmtNum, isoWeekday, monthOf, MONTHS_SHORT,
  mondayOf, round, sum, uid,
} from './util.js';
import { buildPlan } from './seed.js';

/* ---------- Plan ---------- */

export const getDay = (profile, dayId) => profile.plan.days.find((d) => d.id === dayId) || null;

export function daysSorted(profile) {
  return [...profile.plan.days].sort((a, b) => a.weekday - b.weekday);
}

/** Duración estimada: 5 min de calentamiento + por serie ~45 s de trabajo + descanso. */
export function estimateDayMinutes(day) {
  let sec = 300;
  for (const e of day.exercises) sec += e.sets * (45 + e.restSec);
  return Math.max(5, Math.round(sec / 60 / 5) * 5);
}

export function effectiveStart(profile) {
  return profile.startDate > profile.plan.effectiveFrom ? profile.startDate : profile.plan.effectiveFrom;
}

export const pendingValidationCount = (profile) =>
  profile.plan.days.reduce((n, d) => n + d.exercises.filter((e) => e.pendingValidation).length, 0);

/* ---------- Sesiones ---------- */

const blankSet = () => ({ weight: null, reps: null, done: false });

export function sessionExerciseFromPlan(e) {
  return {
    exId: e.id,
    name: e.name,
    machine: e.machine,
    repsMin: e.repsMin,
    repsMax: e.repsMax,
    restSec: e.restSec,
    planNotes: e.notes || '',
    pendingValidation: !!e.pendingValidation,
    trackPain: !!e.trackPain,
    step: e.step ?? null,
    sets: Array.from({ length: e.sets }, blankSet),
    done: false,
    comment: '',
    pain: null,
  };
}

export function newSession(day, date, now = Date.now()) {
  return {
    id: uid('s'),
    dayId: day.id,
    dayName: day.name,
    date,
    startedAt: date === dateStr(new Date(now)) ? now : null,
    endedAt: null,
    durationSec: null,
    status: 'in_progress',
    manual: false,
    exercises: day.exercises.map(sessionExerciseFromPlan),
    pain: { before: null, during: null, after: null, swelling: false, notes: '' },
    notes: '',
    createdAt: now,
    updatedAt: now,
  };
}

export const exerciseHasData = (sx) =>
  !!sx.done || !!sx.comment || sx.pain != null || sx.sets.some((x) => x.done || x.weight != null || x.reps != null);

/** Mantiene una sesión en curso alineada con el plan (ejercicios nuevos, orden, objetivos). */
export function syncSessionWithPlan(session, day) {
  if (!day || session.status !== 'in_progress') return false;
  let changed = false;
  const byId = new Map(day.exercises.map((e) => [e.id, e]));

  const kept = session.exercises.filter((sx) => byId.has(sx.exId) || exerciseHasData(sx));
  if (kept.length !== session.exercises.length) { session.exercises = kept; changed = true; }

  for (const sx of session.exercises) {
    const pe = byId.get(sx.exId);
    if (!pe) continue;
    const meta = {
      name: pe.name, machine: pe.machine, repsMin: pe.repsMin, repsMax: pe.repsMax, restSec: pe.restSec,
      planNotes: pe.notes || '', pendingValidation: !!pe.pendingValidation, trackPain: !!pe.trackPain, step: pe.step ?? null,
    };
    for (const k in meta) if (sx[k] !== meta[k]) { sx[k] = meta[k]; changed = true; }
    if (!exerciseHasData(sx) && sx.sets.length !== pe.sets) {
      sx.sets = Array.from({ length: pe.sets }, blankSet);
      changed = true;
    }
  }

  const have = new Set(session.exercises.map((e) => e.exId));
  for (const pe of day.exercises) {
    if (!have.has(pe.id)) { session.exercises.push(sessionExerciseFromPlan(pe)); changed = true; }
  }

  const order = new Map(day.exercises.map((e, i) => [e.id, i]));
  const sorted = [...session.exercises].sort((a, b) => (order.get(a.exId) ?? 999) - (order.get(b.exId) ?? 999));
  if (sorted.some((x, i) => x !== session.exercises[i])) { session.exercises = sorted; changed = true; }

  if (session.dayName !== day.name) { session.dayName = day.name; changed = true; }
  return changed;
}

export const sessionDoneSets = (session) =>
  sum(session.exercises, (sx) => sx.sets.filter((x) => x.done).length);

export const sessionTotalSets = (session) => sum(session.exercises, (sx) => sx.sets.length);

export function sessionVolume(session) {
  return sum(session.exercises, (sx) =>
    sum(sx.sets.filter((x) => x.done && x.weight != null && x.reps != null), (x) => x.weight * x.reps));
}

export const sessionHasData = (session) => session.exercises.some(exerciseHasData) || !!session.notes ||
  ['before', 'during', 'after'].some((k) => session.pain && session.pain[k] != null) || !!(session.pain && session.pain.swelling);

export function sortSessionsDesc(list) {
  return [...list].sort((a, b) => (a.date === b.date ? (b.startedAt || b.createdAt) - (a.startedAt || a.createdAt) : a.date < b.date ? 1 : -1));
}

export const completedSessions = (profile) => sortSessionsDesc(profile.sessions.filter((s) => s.status === 'completed'));

export const findSession = (profile, id) => profile.sessions.find((s) => s.id === id) || null;

export function sessionInWeek(profile, dayId, weekStart) {
  const end = addDays(weekStart, 6);
  const list = profile.sessions.filter((s) => s.dayId === dayId && s.date >= weekStart && s.date <= end);
  return list.find((s) => s.status === 'completed') || list.find((s) => s.status === 'in_progress') || null;
}

/**
 * Estado de un día del plan dentro de una semana (lunes = weekStart).
 * Una sesión puede hacerse cualquier día de su semana; solo pasa a "no realizada" cuando la semana termina.
 */
export function dayStatus(profile, day, weekStart, today) {
  const end = addDays(weekStart, 6);
  const session = sessionInWeek(profile, day.id, weekStart);
  const cardDate = addDays(weekStart, day.weekday - 1);
  const weekOver = end < today;
  let status;
  if (session && session.status === 'completed') status = 'done';
  else if (session) status = weekOver ? 'unfinished' : 'active';
  else if (!weekOver) status = cardDate >= today ? 'pending' : 'late';
  else if (cardDate < effectiveStart(profile)) status = 'norecord';
  else status = 'missed';
  return { status, session, cardDate };
}

export function completeManually(profile, day, date) {
  const s = newSession(day, date);
  s.status = 'completed';
  s.manual = true;
  s.startedAt = null;
  s.endedAt = Date.now();
  profile.sessions.push(s);
  return s;
}

export function finishSession(session, durationSec) {
  session.status = 'completed';
  session.manual = false;
  session.endedAt = Date.now();
  session.durationSec = durationSec != null ? Math.max(0, Math.round(durationSec)) : null;
  session.updatedAt = Date.now();
}

export function reopenSession(session) {
  session.status = 'in_progress';
  session.endedAt = null;
  session.updatedAt = Date.now();
}

/* ---------- Historial por ejercicio ---------- */

export function topSet(sets) {
  let best = null;
  for (const x of sets) {
    if (!best || x.weight > best.weight || (x.weight === best.weight && x.reps > best.reps)) best = x;
  }
  return best;
}

/** Series completadas de un ejercicio, una entrada por sesión, de más antigua a más reciente. */
export function exerciseEntries(profile, exId, { excludeSessionId = null } = {}) {
  const out = [];
  for (const s of profile.sessions) {
    if (s.id === excludeSessionId) continue;
    const sx = s.exercises.find((e) => e.exId === exId);
    if (!sx) continue;
    const sets = sx.sets.filter((x) => x.done && x.weight != null && x.reps != null)
      .map((x) => ({ weight: x.weight, reps: x.reps }));
    if (!sets.length) continue;
    out.push({
      sessionId: s.id,
      date: s.date,
      at: s.startedAt || s.createdAt,
      name: sx.name,
      sets,
      top: topSet(sets),
      volume: sum(sets, (x) => x.weight * x.reps),
      reps: sum(sets, (x) => x.reps),
      pain: sx.pain,
    });
  }
  out.sort((a, b) => (a.date === b.date ? a.at - b.at : a.date < b.date ? -1 : 1));
  return out;
}

/** Última entrada anterior a una sesión (para mostrar "último peso utilizado"). */
export function lastBefore(entries, session) {
  const at = session.startedAt || session.createdAt;
  let last = null;
  for (const e of entries) {
    if (e.date < session.date || (e.date === session.date && e.at < at)) last = e;
  }
  return last;
}

export function entryBefore(entries, entry) {
  const i = entries.indexOf(entry);
  return i > 0 ? entries[i - 1] : null;
}

/** Evolución entre dos entradas consecutivas. */
export function compareEntries(cur, prev) {
  if (!cur || !prev) return null;
  const dW = round(cur.top.weight - prev.top.weight);
  const dReps = cur.reps - prev.reps;
  if (dW !== 0) return { dir: dW > 0 ? 'up' : 'down', text: `${dW > 0 ? '+' : '−'}${fmtNum(Math.abs(dW))} kg` };
  if (dReps !== 0) return { dir: dReps > 0 ? 'up' : 'down', text: `${dReps > 0 ? '+' : '−'}${Math.abs(dReps)} reps` };
  return { dir: 'same', text: 'igual' };
}

/**
 * Peso de referencia para la próxima vez. NUNCA se aplica solo: es una sugerencia.
 * - Si el último día hubo dolor alto en el ejercicio: no subir.
 * - Si se completaron todas las series al máximo de repeticiones: subir un escalón pequeño.
 * - Si no: repetir el mismo peso.
 */
export function suggestNext(sx, last, { step = 2.5, painThreshold = 5 } = {}) {
  if (!last) return null;
  const target = sx.repsMax;
  const inc = sx.step || step;
  const weights = last.sets.map((x) => x.weight);
  const planned = sx.sets.length;
  if (last.pain != null && last.pain >= painThreshold) {
    return { mode: 'hold', weights, text: 'La última vez hubo dolor alto en este ejercicio. No subas el peso; adapta recorrido o carga.' };
  }
  const allHit = last.sets.length >= planned && last.sets.every((x) => x.reps >= target);
  if (allHit) {
    return {
      mode: 'up',
      weights: weights.map((w) => round(w + inc)),
      text: `Hiciste ${target} repeticiones en todas las series: puedes probar +${fmtNum(inc)} kg.`,
    };
  }
  return { mode: 'repeat', weights, text: `Repite el peso hasta llegar a ${target} repeticiones en todas las series.` };
}

export const weightFor = (weights, i) => (weights.length ? weights[Math.min(i, weights.length - 1)] : null);

export function bestMark(entries) {
  let best = null;
  for (const e of entries) {
    for (const x of e.sets) {
      if (!best || x.weight > best.weight || (x.weight === best.weight && x.reps > best.reps)) {
        best = { weight: x.weight, reps: x.reps, date: e.date };
      }
    }
  }
  return best;
}

export function bestVolume(entries) {
  let best = null;
  for (const e of entries) if (!best || e.volume > best.volume) best = { volume: e.volume, date: e.date };
  return best;
}

/** Mejores marcas conseguidas en una sesión respecto a sesiones anteriores. */
export function computePRs(profile, session) {
  const prs = [];
  for (const sx of session.exercises) {
    const mine = sx.sets.filter((x) => x.done && x.weight != null && x.reps != null);
    if (!mine.length) continue;
    const top = topSet(mine);
    const prior = exerciseEntries(profile, sx.exId, { excludeSessionId: session.id }).filter((e) => e.date <= session.date);
    if (!prior.length) continue;
    const best = bestMark(prior);
    if (top.weight > best.weight || (top.weight === best.weight && top.reps > best.reps)) {
      prs.push({ name: sx.name, weight: top.weight, reps: top.reps, prev: best });
    }
  }
  return prs;
}

/** Todos los ejercicios con historial (más los del plan actual aunque no tengan registros). */
export function exerciseIndex(profile) {
  const map = new Map();
  for (const d of profile.plan.days) {
    for (const e of d.exercises) map.set(e.id, { exId: e.id, name: e.name, machine: e.machine, dayName: d.name });
  }
  for (const s of sortSessionsDesc(profile.sessions)) {
    for (const sx of s.exercises) {
      if (!map.has(sx.exId)) map.set(sx.exId, { exId: sx.exId, name: sx.name, machine: sx.machine, dayName: s.dayName, removed: true });
    }
  }
  const list = [];
  for (const info of map.values()) {
    const entries = exerciseEntries(profile, info.exId);
    list.push({ ...info, entries, best: bestMark(entries), lastDate: entries.length ? entries[entries.length - 1].date : null });
  }
  return list;
}

/* ---------- Estadísticas ---------- */

export function bucketStats(profile, mode, count, today) {
  const buckets = [];
  if (mode === 'week') {
    let ws = mondayOf(today);
    for (let i = 0; i < count; i++) {
      buckets.unshift({ key: ws, from: ws, to: addDays(ws, 6), label: fmtDateShort(ws), sessions: 0, volume: 0, seconds: 0 });
      ws = addDays(ws, -7);
    }
  } else {
    let ym = monthOf(today);
    for (let i = 0; i < count; i++) {
      buckets.unshift({ key: ym, label: MONTHS_SHORT[Number(ym.slice(5)) - 1], sessions: 0, volume: 0, seconds: 0 });
      ym = addMonths(ym, -1);
    }
  }
  for (const s of profile.sessions) {
    if (s.status !== 'completed') continue;
    const b = mode === 'week' ? buckets.find((x) => s.date >= x.from && s.date <= x.to) : buckets.find((x) => x.key === monthOf(s.date));
    if (!b) continue;
    b.sessions += 1;
    b.volume += sessionVolume(s);
    b.seconds += s.durationSec || 0;
  }
  return buckets;
}

export function totals(profile, today) {
  const done = profile.sessions.filter((s) => s.status === 'completed');
  const ym = monthOf(today);
  const ws = mondayOf(today);
  const we = addDays(ws, 6);
  return {
    sessions: done.length,
    thisMonth: done.filter((s) => monthOf(s.date) === ym).length,
    thisWeek: done.filter((s) => s.date >= ws && s.date <= we).length,
    plannedPerWeek: profile.plan.days.length,
    seconds: sum(done, (s) => s.durationSec || 0),
    volume: sum(done, sessionVolume),
  };
}

export function painSeries(profile) {
  return sortSessionsDesc(profile.sessions)
    .reverse()
    .filter((s) => s.pain && ['before', 'during', 'after'].some((k) => typeof s.pain[k] === 'number'))
    .map((s) => ({ date: s.date, before: s.pain.before, during: s.pain.during, after: s.pain.after, swelling: !!s.pain.swelling }));
}

/** Sesiones planificadas cuya semana ya terminó sin completarse. */
export function missedList(profile, today) {
  const start = effectiveStart(profile);
  const items = [];
  for (let wk = mondayOf(start); addDays(wk, 6) < today; wk = addDays(wk, 7)) {
    for (const day of profile.plan.days) {
      const due = addDays(wk, day.weekday - 1);
      if (due < start) continue;
      const st = dayStatus(profile, day, wk, today);
      if (st.status === 'done') continue;
      const key = `${wk}|${day.id}`;
      items.push({ key, weekStart: wk, date: due, day, session: st.session, ignored: profile.ignoredMissed.includes(key) });
    }
  }
  return items.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

export function calendarMarks(profile, ym, today) {
  const done = new Map();
  for (const s of profile.sessions) {
    if (s.status !== 'completed' || monthOf(s.date) !== ym) continue;
    if (!done.has(s.date)) done.set(s.date, []);
    done.get(s.date).push(s);
  }
  const missed = new Map();
  for (const m of missedList(profile, today)) {
    if (!m.ignored && monthOf(m.date) === ym) {
      if (!missed.has(m.date)) missed.set(m.date, []);
      missed.get(m.date).push(m);
    }
  }
  return { done, missed };
}

/* ---------- Dolor ---------- */

export function assessPain(p, threshold = 5) {
  const vals = [p.before, p.during, p.after].filter((v) => typeof v === 'number');
  if (!vals.length && !p.swelling) return { level: 'none' };
  const max = vals.length ? Math.max(...vals) : 0;
  const base = typeof p.before === 'number' ? p.before : null;
  const worsened = base !== null && [p.during, p.after].some((v) => typeof v === 'number' && v - base >= 2 && v >= 3);
  const reasons = [];
  if (max >= threshold) reasons.push(`dolor ${max}/10`);
  if (p.swelling) reasons.push('inflamación');
  if (worsened) reasons.push('empeoramiento respecto al inicio');
  if (reasons.length) {
    return {
      level: 'warn',
      title: `Atención: ${reasons.join(', ')}`,
      message: 'Detén o adapta el ejercicio (menos carga o menos recorrido, siempre sin dolor) y consulta con tu fisioterapeuta o traumatólogo.',
    };
  }
  if (max >= threshold - 2) {
    return {
      level: 'caution',
      title: `Molestia moderada (${max}/10)`,
      message: 'Reduce la carga o el recorrido y vigila cómo evoluciona. Si sube o persiste, consúltalo con un profesional sanitario.',
    };
  }
  return { level: 'ok', title: 'Molestias bajas', message: 'Sigue atento a cómo responde la rodilla.' };
}

/* ---------- Edición del plan ---------- */

export function normalizeExerciseData(d) {
  const sets = clamp(Math.round(Number(d.sets) || 3), 1, 12);
  let repsMin = clamp(Math.round(Number(d.repsMin) || 10), 1, 100);
  let repsMax = clamp(Math.round(Number(d.repsMax) || repsMin), 1, 100);
  if (repsMax < repsMin) [repsMin, repsMax] = [repsMax, repsMin];
  const step = d.step != null && Number(d.step) > 0 ? Number(d.step) : null;
  return {
    name: String(d.name ?? '').trim().slice(0, 80),
    machine: String(d.machine ?? '').trim().slice(0, 80),
    sets,
    repsMin,
    repsMax,
    restSec: clamp(Math.round(Number(d.restSec) || 90), 10, 600),
    notes: String(d.notes ?? '').slice(0, 500),
    pendingValidation: !!d.pendingValidation,
    trackPain: !!d.trackPain,
    step,
  };
}

const markPlanStructureChanged = (profile) => { profile.plan.effectiveFrom = dateStr(); };

export function addExercise(day, data) {
  const e = { id: uid('e'), ...normalizeExerciseData(data) };
  day.exercises.push(e);
  return e;
}

export function updateExercise(day, exId, data) {
  const e = day.exercises.find((x) => x.id === exId);
  if (!e) return null;
  Object.assign(e, normalizeExerciseData(data));
  return e;
}

export function removeExercise(day, exId) {
  day.exercises = day.exercises.filter((x) => x.id !== exId);
}

export function moveExercise(day, exId, dir) {
  const i = day.exercises.findIndex((x) => x.id === exId);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= day.exercises.length) return false;
  [day.exercises[i], day.exercises[j]] = [day.exercises[j], day.exercises[i]];
  return true;
}

export function addDay(profile, { name, group, weekday }) {
  const d = { id: uid('d'), name: name.trim().slice(0, 60) || 'Entrenamiento', group: (group || '').trim().slice(0, 60), detail: '', weekday: clamp(Number(weekday) || 1, 1, 7), exercises: [] };
  profile.plan.days.push(d);
  markPlanStructureChanged(profile);
  return d;
}

export function updateDay(profile, day, { name, group, weekday }) {
  const wd = clamp(Number(weekday) || day.weekday, 1, 7);
  if (wd !== day.weekday) markPlanStructureChanged(profile);
  day.name = (name ?? day.name).trim().slice(0, 60) || day.name;
  day.group = (group ?? day.group).trim().slice(0, 60);
  day.weekday = wd;
}

export function removeDay(profile, dayId) {
  profile.plan.days = profile.plan.days.filter((d) => d.id !== dayId);
  markPlanStructureChanged(profile);
}

export function setPendingValidation(profile, exId, value) {
  for (const d of profile.plan.days) {
    for (const e of d.exercises) if (e.id === exId) e.pendingValidation = !!value;
  }
  for (const s of profile.sessions) {
    if (s.status !== 'in_progress') continue;
    for (const sx of s.exercises) if (sx.exId === exId) sx.pendingValidation = !!value;
  }
}

export function resetPlan(profile) {
  profile.plan = { effectiveFrom: dateStr(), days: buildPlan(profile.template || 'generic', profile.id) };
}

export { isoWeekday };
