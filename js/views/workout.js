/* Pantalla de entrenamiento: tarjetas de ejercicio con series, pesos, repeticiones y cronómetro de descanso. */

import {
  h, clear, fmtNum, fmtInt, fmtDuration, fmtMinutes, fmtDateFull, fmtDateShort, parseNum, round, todayStr, plural,
} from '../util.js';
import { icon } from '../icons.js';
import { activeProfile, save, saveSoon, flushSaves } from '../store.js';
import * as M from '../model.js';
import { app } from '../app.js';
import {
  confirmDialog, emptyState, field, menuSheet, numInput, openSheet, painPicker, textArea, toast, toggleRow,
} from '../ui.js';
import { adjustRest, keepAwake, onRestChange, remainingSec, startRest, stopRest, unlockAudio } from '../rest.js';
import { ui } from '../store.js';
import { backHeader, chip, pendingBadge, setsSummary } from './common.js';

const REPS_RE = /^\d{1,3}$/;

function parseWeightInput(raw) {
  const t = raw.trim();
  if (t === '') return { ok: true, value: null };
  const n = parseNum(t);
  if (n === null || n > 999) return { ok: false };
  return { ok: true, value: n };
}

function parseRepsInput(raw) {
  const t = raw.trim();
  if (t === '') return { ok: true, value: null };
  if (!REPS_RE.test(t)) return { ok: false };
  return { ok: true, value: Number(t) };
}

export function renderWorkout(root, params) {
  const profile = activeProfile();
  const session = M.findSession(profile, params.id);
  if (!session) {
    root.appendChild(h('div', { class: 'screen' },
      backHeader('Entrenamiento', { onBack: () => app.go('#/') }),
      emptyState('alert', 'No se encuentra esta sesión', 'Puede que se haya eliminado.', h('button', { class: 'btn primary', onClick: () => app.go('#/') }, 'Ir al inicio'))));
    return () => {};
  }

  const day = M.getDay(profile, session.dayId);
  if (day && M.syncSessionWithPlan(session, day)) save(profile);
  const settings = profile.settings;
  const painOn = settings.painTracking;
  keepAwake(session.status === 'in_progress' && settings.keepAwake);

  const screen = h('div', { class: 'screen workout' });
  const isDone = () => session.status === 'completed';

  /* ----- Referencias del historial (se calculan una vez por ejercicio) ----- */
  const refCache = new Map();
  function refFor(sx) {
    if (refCache.has(sx.exId)) return refCache.get(sx.exId);
    const entries = M.exerciseEntries(profile, sx.exId, { excludeSessionId: session.id });
    const last = M.lastBefore(entries, session);
    const prev = last ? M.entryBefore(entries, last) : null;
    const ref = {
      last,
      cmp: last && prev ? M.compareEntries(last, prev) : null,
      suggestion: last ? M.suggestNext(sx, last, { step: settings.weightStep, painThreshold: settings.painThreshold }) : null,
    };
    refCache.set(sx.exId, ref);
    return ref;
  }

  /* ----- Cabecera ----- */
  const elapsed = h('span', { class: 'elapsed', 'data-testid': 'elapsed' });
  const headerSub = h('span', null, fmtDateFull(session.date));
  const header = backHeader(session.dayName, {
    onBack: () => app.go('#/'),
    subtitle: undefined,
    right: h('div', { class: 'top-actions' }, elapsed,
      h('button', { class: 'icon-btn', 'aria-label': 'Más opciones', 'data-testid': 'session-menu', onClick: openMenu }, icon('more', 22))),
  });
  screen.appendChild(header);

  const progress = h('div', { class: 'wk-progress' });
  const barFill = h('div', { class: 'bar-fill' });
  const progressText = h('span', null);
  progress.appendChild(h('div', { class: 'wk-progress-top' }, h('span', { class: 'wk-date' }, headerSub), progressText));
  progress.appendChild(h('div', { class: 'bar-track' }, barFill));
  screen.appendChild(progress);

  function updateProgress() {
    const done = M.sessionDoneSets(session);
    const total = M.sessionTotalSets(session);
    progressText.textContent = `${done}/${total} series`;
    barFill.style.width = `${total ? (done / total) * 100 : 0}%`;
    screen.classList.toggle('is-done', isDone());
  }

  function updateElapsed() {
    if (session.status === 'in_progress' && session.startedAt) {
      elapsed.textContent = fmtDuration((Date.now() - session.startedAt) / 1000);
      elapsed.hidden = false;
    } else if (isDone() && session.durationSec != null) {
      elapsed.textContent = fmtMinutes(session.durationSec);
      elapsed.hidden = false;
    } else {
      elapsed.hidden = true;
    }
  }
  updateElapsed();
  const elapsedTimer = setInterval(updateElapsed, 1000);

  /* ----- Resumen cuando está completada ----- */
  const doneBanner = h('div', { class: 'stack' });
  screen.appendChild(doneBanner);
  function renderDoneBanner() {
    clear(doneBanner);
    if (!isDone()) return;
    const prs = M.computePRs(profile, session);
    doneBanner.appendChild(h('div', { class: 'card done-card' },
      h('div', { class: 'done-head' }, chip(session.manual ? 'Completado sin registrar series' : 'Completado', 'ok', 'check'),
        h('button', { class: 'link', 'data-testid': 'reopen', onClick: () => { M.reopenSession(session); save(profile); keepAwake(settings.keepAwake); app.refresh(); } }, 'Reabrir')),
      session.manual ? null : h('div', { class: 'stats3' },
        h('div', null, h('strong', null, session.durationSec != null ? fmtMinutes(session.durationSec) : '–'), h('span', null, 'Duración')),
        h('div', null, h('strong', null, `${M.sessionDoneSets(session)}`), h('span', null, 'Series')),
        h('div', null, h('strong', null, fmtInt(M.sessionVolume(session))), h('span', null, 'Volumen (kg)'))),
      prs.length ? h('div', { class: 'prs' }, prs.map((p) => h('div', { class: 'pr' }, icon('trophy', 16), h('span', null, `${p.name}: ${fmtNum(p.weight)} kg × ${p.reps}`), h('em', null, 'mejor marca')))) : null));
  }

  /* ----- Molestias de la sesión ----- */
  const painHost = h('div');
  const painWarn = h('div', { class: 'stack' });
  function renderPainWarning() {
    clear(painWarn);
    const a = M.assessPain(session.pain, settings.painThreshold);
    if (a.level === 'warn' || a.level === 'caution') {
      painWarn.appendChild(h('div', { class: ['notice', a.level === 'warn' ? 'bad' : 'warn'], role: 'alert', 'data-testid': 'pain-warning', 'data-level': a.level },
        icon('alert', 20), h('div', null, h('strong', null, a.title), h('span', null, a.message))));
    }
  }
  if (painOn) {
    const p = session.pain;
    const set = (k) => (v) => { p[k] = v; session.updatedAt = Date.now(); saveSoon(profile); renderPainWarning(); paintPainSummary(); };
    const isLegDay = /pierna/i.test((day && (day.group || day.name)) || session.dayName);
    const hasData = ['before', 'during', 'after'].some((k) => p[k] != null) || p.swelling;
    let open = isLegDay || hasData; // en días de tren superior queda plegada para no ocupar pantalla
    const summary = h('span', { class: 'pain-sum' });
    const body = h('div', { class: 'pain-body', hidden: !open },
      h('div', { class: 'pain-hint' }, '0 = sin molestia · 10 = el máximo imaginable'),
      h('div', { class: 'pain-line' }, h('span', null, 'Antes'), painPicker(p.before, set('before'), { label: 'Dolor antes' })),
      h('div', { class: 'pain-line' }, h('span', null, 'Durante'), painPicker(p.during, set('during'), { label: 'Dolor durante' })),
      h('div', { class: 'pain-line' }, h('span', null, 'Después'), painPicker(p.after, set('after'), { label: 'Dolor después' })),
      toggleRow('Hay inflamación', 'Hinchazón visible o sensación de rodilla “llena”', !!p.swelling, (v) => { p.swelling = v; session.updatedAt = Date.now(); saveSoon(profile); renderPainWarning(); paintPainSummary(); }));
    const chev = h('span', { class: 'chev' });
    const head = h('button', { class: 'pain-head', 'aria-expanded': String(open), 'data-testid': 'pain-toggle', onClick: () => {
      open = !open; body.hidden = !open; head.setAttribute('aria-expanded', String(open)); paintChev();
    } }, icon('info', 18), h('span', { class: 'grow' }, 'Molestias de rodilla'), summary, chev);
    function paintChev() { clear(chev); chev.appendChild(icon(open ? 'up' : 'down', 18)); }
    function paintPainSummary() {
      const vals = ['before', 'during', 'after'].map((k) => p[k]).filter((v) => typeof v === 'number');
      summary.textContent = vals.length ? `máx. ${Math.max(...vals)}/10` : 'sin registrar';
    }
    paintChev(); paintPainSummary();
    painWarn.classList.add('pain-warn');
    painHost.appendChild(h('div', { class: 'card pain-card' }, head, body, painWarn));
    renderPainWarning();
  }
  screen.appendChild(painHost);

  /* ----- Tarjetas de ejercicio ----- */
  const list = h('div', { class: 'ex-list' });
  screen.appendChild(list);
  const cards = new Map();

  function refreshCard(sx) {
    const old = cards.get(sx.exId);
    const next = exerciseCard(sx);
    if (old && old.parentNode) old.replaceWith(next);
    cards.set(sx.exId, next);
    updateProgress();
  }

  function markSetDone(sx, i, setRow) {
    const set = sx.sets[i];
    const ref = refFor(sx);
    if (!set.done) {
      // Rellena solo lo que falta con lo que ya has usado (nunca sube el peso por ti).
      if (set.weight == null) {
        const prevSet = i > 0 ? sx.sets[i - 1] : null;
        const lastSet = ref.last ? ref.last.sets[Math.min(i, ref.last.sets.length - 1)] : null;
        const w = prevSet && prevSet.weight != null ? prevSet.weight : lastSet ? lastSet.weight : null;
        if (w == null) { toast('Introduce el peso antes de marcar la serie.', { kind: 'error' }); setRow.querySelector('[data-w]').focus(); return; }
        set.weight = w;
      }
      if (set.reps == null) {
        const lastSet = ref.last ? ref.last.sets[Math.min(i, ref.last.sets.length - 1)] : null;
        set.reps = lastSet ? lastSet.reps : sx.repsMax;
      }
      set.done = true;
      session.updatedAt = Date.now();
      save(profile);
      const allDone = session.exercises.every((e) => e.sets.every((x) => x.done));
      if (!allDone && session.status === 'in_progress') startRest(sx.restSec || settings.restDefault, session.id, settings);
    } else {
      set.done = false;
      session.updatedAt = Date.now();
      save(profile);
    }
    refreshCard(sx);
  }

  function setRow(sx, i) {
    const set = sx.sets[i];
    const ref = refFor(sx);
    const lastSet = ref.last ? ref.last.sets[Math.min(i, ref.last.sets.length - 1)] : null;
    const step = sx.step || settings.weightStep;

    const wIn = numInput({ 'data-w': '1', 'aria-label': `Peso serie ${i + 1}`, placeholder: lastSet ? fmtNum(lastSet.weight) : 'kg', value: set.weight != null ? fmtNum(set.weight) : '' });
    const rIn = h('input', { class: 'input', type: 'text', inputmode: 'numeric', autocomplete: 'off', 'data-r': '1', 'aria-label': `Repeticiones serie ${i + 1}`, placeholder: lastSet ? String(lastSet.reps) : String(sx.repsMax), value: set.reps != null ? String(set.reps) : '' });
    const check = h('button', { class: ['check', set.done && 'on'], 'data-testid': 'set-check', 'aria-pressed': set.done ? 'true' : 'false', 'aria-label': `Serie ${i + 1} ${set.done ? 'completada' : 'sin completar'}` }, icon('check', 22));
    const row = h('div', { class: ['set-row', set.done && 'done'], 'data-set': i });

    wIn.addEventListener('input', () => {
      const r = parseWeightInput(wIn.value);
      wIn.classList.toggle('invalid', !r.ok);
      if (!r.ok) return;
      set.weight = r.value;
      session.updatedAt = Date.now();
      saveSoon(profile);
    });
    rIn.addEventListener('input', () => {
      const r = parseRepsInput(rIn.value);
      rIn.classList.toggle('invalid', !r.ok);
      if (!r.ok) return;
      set.reps = r.value;
      session.updatedAt = Date.now();
      saveSoon(profile);
    });
    [wIn, rIn].forEach((el) => el.addEventListener('focus', () => el.select && el.select()));

    const bump = (dir) => {
      const base = set.weight != null ? set.weight : lastSet ? lastSet.weight : 0;
      const next = Math.max(0, round(base + dir * step));
      set.weight = next;
      wIn.value = fmtNum(next);
      wIn.classList.remove('invalid');
      session.updatedAt = Date.now();
      saveSoon(profile);
    };

    check.addEventListener('click', () => { unlockAudio(); markSetDone(sx, i, row); });

    row.append(
      h('span', { class: 'set-n' }, String(i + 1)),
      h('div', { class: 'weight-cell' },
        h('button', { class: 'step', 'aria-label': 'Bajar peso', tabindex: '-1', onClick: () => bump(-1) }, icon('minus', 16)),
        wIn,
        h('button', { class: 'step', 'aria-label': 'Subir peso', tabindex: '-1', onClick: () => bump(1) }, icon('plus', 16))),
      h('div', { class: 'reps-cell' }, rIn),
      check);
    return row;
  }

  function referenceBlock(sx) {
    const ref = refFor(sx);
    const box = h('div', { class: 'ref' });
    if (!ref.last) {
      box.appendChild(h('div', { class: 'ref-line muted' }, icon('info', 15), 'Primera vez con este ejercicio: empieza con un peso cómodo y sube poco a poco.'));
      return box;
    }
    const { last, cmp, suggestion } = ref;
    box.appendChild(h('div', { class: 'ref-line' },
      h('span', { class: 'ref-k' }, `Última vez · ${fmtDateShort(last.date)}`),
      h('span', { class: 'ref-v', 'data-testid': 'last-summary' }, setsSummary(last.sets)),
      cmp ? h('span', { class: ['delta', cmp.dir] }, cmp.dir === 'up' ? icon('arrowUp', 13) : cmp.dir === 'down' ? icon('arrowDown', 13) : null, cmp.text) : null));
    if (suggestion) {
      const lastW = last.sets.map((x) => x.weight);
      const sameWeights = suggestion.weights.every((w, k) => w === lastW[k]);
      const actions = h('div', { class: 'ref-actions' });
      const fill = (weights) => {
        let n = 0;
        sx.sets.forEach((set, k) => { if (!set.done) { set.weight = M.weightFor(weights, k); n++; } });
        session.updatedAt = Date.now();
        save(profile);
        refreshCard(sx);
        toast(n ? 'Pesos rellenados. Puedes cambiarlos antes de marcar cada serie.' : 'Todas las series ya estaban marcadas.');
      };
      actions.appendChild(h('button', { class: 'btn small ghost', 'data-testid': 'repeat-last', onClick: () => fill(lastW) }, icon('repeat', 15), 'Repetir último peso'));
      if (suggestion.mode === 'up' && !sameWeights) {
        actions.appendChild(h('button', { class: 'btn small accent', 'data-testid': 'use-suggestion', onClick: () => fill(suggestion.weights) }, icon('arrowUp', 15), `Probar ${fmtNum(suggestion.weights[0])} kg`));
      }
      box.appendChild(h('div', { class: ['ref-suggest', suggestion.mode] },
        h('span', { class: 'ref-k' }, 'Referencia'),
        h('span', { class: 'ref-text', 'data-testid': 'suggestion' }, suggestion.mode === 'up' ? `${fmtNum(suggestion.weights[0])} kg · ${suggestion.text}` : suggestion.text)));
      box.appendChild(actions);
    }
    return box;
  }

  function exercisePain(sx) {
    if (!painOn || !sx.trackPain) return null;
    const warn = h('div');
    const draw = () => {
      clear(warn);
      if (sx.pain != null && sx.pain >= settings.painThreshold) {
        warn.appendChild(h('div', { class: 'notice bad compact', role: 'alert', 'data-testid': 'exercise-pain-warning' }, icon('alert', 18),
          h('div', null, h('strong', null, `Dolor ${sx.pain}/10 en este ejercicio`),
            h('span', null, 'Detén el ejercicio o reduce carga y recorrido. Consulta con tu fisioterapeuta o traumatólogo.'))));
      }
    };
    draw();
    return h('div', { class: 'ex-pain' },
      h('div', { class: 'ex-pain-label' }, 'Molestia en este ejercicio'),
      painPicker(sx.pain, (v) => { sx.pain = v; session.updatedAt = Date.now(); saveSoon(profile); draw(); }, { label: 'Dolor en el ejercicio' }),
      warn);
  }

  function exerciseCard(sx) {
    const doneSets = sx.sets.filter((x) => x.done).length;
    const card = h('section', { class: ['card ex', sx.done && 'finished'], 'data-ex': sx.exId, 'data-testid': 'exercise-card' });

    const head = h('div', { class: 'ex-head' },
      h('div', { class: 'ex-title' },
        h('h3', null, sx.name),
        h('div', { class: 'ex-machine' }, sx.machine || 'Máquina'),
        h('div', { class: 'ex-target' },
          `${sx.sets.length} × ${sx.repsMin === sx.repsMax ? sx.repsMax : `${sx.repsMin}–${sx.repsMax}`} reps · descanso ${sx.restSec >= 60 ? `${fmtNum(sx.restSec / 60, 1)} min` : `${sx.restSec} s`}`)),
      h('div', { class: 'ex-head-actions' },
        h('button', { class: 'icon-btn small', 'aria-label': `Historial de ${sx.name}`, onClick: () => app.go(`#/progress/exercise/${encodeURIComponent(sx.exId)}`) }, icon('chart', 19))));
    card.appendChild(head);

    if (sx.pendingValidation) card.appendChild(h('div', { class: 'ex-flags' }, pendingBadge()));

    if (sx.done) {
      const ws = sx.sets.filter((x) => x.done && x.weight != null);
      card.appendChild(h('div', { class: 'ex-collapsed' },
        h('div', { class: 'ex-sum' },
          chip(`${doneSets}/${sx.sets.length} series`, doneSets === sx.sets.length ? 'ok' : 'warn', 'check'),
          ws.length ? h('span', { class: 'ex-sum-sets' }, setsSummary(ws.map((x) => ({ weight: x.weight, reps: x.reps })))) : null),
        h('button', { class: 'link', 'data-testid': 'reopen-exercise', onClick: () => { sx.done = false; save(profile); refreshCard(sx); } }, 'Editar')));
      return card;
    }

    if (sx.planNotes) {
      const note = h('div', { class: 'ex-note', hidden: true }, sx.planNotes);
      const btn = h('button', { class: 'link info-toggle', 'aria-expanded': 'false', onClick: () => { note.hidden = !note.hidden; btn.setAttribute('aria-expanded', String(!note.hidden)); } }, icon('info', 14), 'Observaciones');
      card.appendChild(btn);
      card.appendChild(note);
    }

    card.appendChild(referenceBlock(sx));

    const sets = h('div', { class: 'sets' },
      h('div', { class: 'sets-head' }, h('span'), h('span', null, 'Peso (kg)'), h('span', null, 'Reps'), h('span')));
    sx.sets.forEach((_, i) => sets.appendChild(setRow(sx, i)));
    card.appendChild(sets);

    card.appendChild(h('div', { class: 'set-tools' },
      h('button', { class: 'link', 'data-testid': 'remove-set', disabled: sx.sets.length <= 1, onClick: async () => {
        const last = sx.sets[sx.sets.length - 1];
        if ((last.done || last.weight != null || last.reps != null) && !(await confirmDialog({ title: 'Quitar la última serie', message: 'Se perderán el peso y las repeticiones de esa serie.', confirmLabel: 'Quitar', danger: true }))) return;
        sx.sets.pop(); session.updatedAt = Date.now(); save(profile); refreshCard(sx);
      } }, icon('minus', 14), 'Serie'),
      h('button', { class: 'link', 'data-testid': 'add-set', disabled: sx.sets.length >= 12, onClick: () => {
        sx.sets.push({ weight: null, reps: null, done: false }); session.updatedAt = Date.now(); save(profile); refreshCard(sx);
      } }, icon('plus', 14), 'Serie')));

    const pain = exercisePain(sx);
    if (pain) card.appendChild(pain);

    const comment = textArea({ rows: 2, placeholder: 'Comentario sobre este ejercicio (sensaciones, ajuste de máquina…)', 'aria-label': `Comentario de ${sx.name}`, value: sx.comment || '', 'data-testid': 'exercise-comment' });
    comment.addEventListener('input', () => { sx.comment = comment.value.slice(0, 600); session.updatedAt = Date.now(); saveSoon(profile); });
    card.appendChild(comment);

    card.appendChild(h('button', {
      class: ['btn block', doneSets === sx.sets.length ? 'primary' : 'ghost'], 'data-testid': 'finish-exercise',
      onClick: async () => {
        if (doneSets === 0 && !(await confirmDialog({ title: 'Finalizar ejercicio', message: 'No has marcado ninguna serie. ¿Quieres dejarlo así?', confirmLabel: 'Finalizar' }))) return;
        sx.done = true; session.updatedAt = Date.now(); save(profile); refreshCard(sx);
      },
    }, icon('check', 18), 'Finalizar ejercicio'));
    return card;
  }

  for (const sx of session.exercises) {
    const el = exerciseCard(sx);
    cards.set(sx.exId, el);
    list.appendChild(el);
  }
  if (!session.exercises.length) {
    list.appendChild(emptyState('plan', 'Esta sesión no tiene ejercicios', 'Añade ejercicios al día desde la pestaña Plan.', h('button', { class: 'btn primary', onClick: () => app.go('#/plan') }, 'Ir a Plan')));
  }

  /* ----- Notas y finalizar ----- */
  const notes = textArea({ rows: 3, placeholder: 'Notas de la sesión', 'aria-label': 'Notas de la sesión', value: session.notes || '', 'data-testid': 'session-notes' });
  notes.addEventListener('input', () => { session.notes = notes.value.slice(0, 2000); session.updatedAt = Date.now(); saveSoon(profile); });
  screen.appendChild(h('div', { class: 'card' }, h('div', { class: 'card-title' }, icon('note', 18), 'Notas personales de la sesión'), notes));

  const finishBtn = h('button', { class: 'btn primary block big', 'data-testid': 'finish-workout', onClick: openFinish }, icon('check', 20), 'Finalizar entrenamiento');
  const finishWrap = h('div', { class: 'finish-wrap' });
  function renderFinish() {
    clear(finishWrap);
    if (!isDone()) finishWrap.appendChild(finishBtn);
    else finishWrap.appendChild(h('button', { class: 'btn ghost block', onClick: () => app.go('#/') }, 'Volver al inicio'));
  }
  screen.appendChild(finishWrap);
  const dockSpacer = h('div', { class: 'dock-spacer' });
  screen.appendChild(dockSpacer);

  renderDoneBanner();
  renderFinish();
  updateProgress();

  /* ----- Finalizar ----- */
  function openFinish() {
    flushSaves();
    const done = M.sessionDoneSets(session);
    const total = M.sessionTotalSets(session);
    const unmarked = total - done;
    const startedMin = session.startedAt ? Math.max(1, Math.round((Date.now() - session.startedAt) / 60000)) : null;
    const minIn = numInput({ value: startedMin != null ? String(startedMin) : '', placeholder: 'min', 'data-testid': 'duration-input', 'aria-label': 'Duración en minutos' });
    openSheet({
      title: 'Finalizar entrenamiento',
      build: (close) => h('div', { class: 'stack' },
        h('div', { class: 'finish-summary' },
          h('div', null, h('strong', null, `${done}/${total}`), h('span', null, 'series')),
          h('div', null, h('strong', null, fmtInt(M.sessionVolume(session))), h('span', null, 'kg de volumen'))),
        unmarked > 0 ? h('div', { class: 'notice warn compact' }, icon('alert', 18), h('div', null, h('span', null, `Te quedan ${unmarked} ${plural(unmarked, 'serie', 'series')} sin marcar. Solo las marcadas cuentan en tus estadísticas.`))) : null,
        field('Duración (minutos)', minIn, 'Puedes corregirla si lo necesitas. Déjala vacía si no la sabes.'),
        h('div', { class: 'btn-row' },
          h('button', { class: 'btn ghost', onClick: () => close() }, 'Seguir entrenando'),
          h('button', { class: 'btn primary', 'data-testid': 'confirm-finish', onClick: () => {
            const m = parseNum(minIn.value);
            const dur = m != null && m > 0 ? Math.min(m, 600) * 60 : null;
            M.finishSession(session, dur);
            save(profile);
            stopRest();
            keepAwake(false);
            close();
            setTimeout(() => showCompletion(), 210);
          } }, 'Finalizar'))),
    });
  }

  function showCompletion() {
    const prs = M.computePRs(profile, session);
    const a = painOn ? M.assessPain(session.pain, settings.painThreshold) : { level: 'none' };
    openSheet({
      title: 'Entrenamiento guardado',
      onClose: () => app.go('#/'),
      build: (close) => h('div', { class: 'stack' },
        h('div', { class: 'finish-summary' },
          h('div', null, h('strong', null, session.durationSec != null ? fmtMinutes(session.durationSec) : '–'), h('span', null, 'duración')),
          h('div', null, h('strong', null, String(M.sessionDoneSets(session))), h('span', null, 'series')),
          h('div', null, h('strong', null, fmtInt(M.sessionVolume(session))), h('span', null, 'kg de volumen'))),
        prs.length ? h('div', { class: 'prs' }, h('div', { class: 'row-title' }, 'Nuevas mejores marcas'), prs.map((p) => h('div', { class: 'pr' }, icon('trophy', 16), h('span', null, `${p.name}: ${fmtNum(p.weight)} kg × ${p.reps}`)))) : null,
        a.level === 'warn' ? h('div', { class: 'notice bad', 'data-testid': 'completion-pain-warning' }, icon('alert', 20), h('div', null, h('strong', null, a.title), h('span', null, a.message))) : null,
        h('button', { class: 'btn primary block', 'data-testid': 'completion-ok', onClick: () => close() }, 'Listo')),
    });
  }

  /* ----- Menú ----- */
  function openMenu() {
    menuSheet('Sesión', [
      { label: 'Cambiar fecha', icon: 'calendar', onClick: changeDate },
      !isDone() ? { label: 'Marcar como completada sin series', icon: 'check', hint: 'Cuenta como realizada', onClick: markManual } : null,
      isDone() ? { label: 'Reabrir para editar', icon: 'pencil', onClick: () => { M.reopenSession(session); save(profile); app.refresh(); } } : null,
      { label: 'Eliminar sesión', icon: 'trash', danger: true, onClick: removeSession },
    ]);
  }

  function changeDate() {
    const input = h('input', { class: 'input', type: 'date', value: session.date, max: todayStr(), 'data-testid': 'session-date' });
    openSheet({
      title: 'Fecha de la sesión',
      build: (close) => h('div', { class: 'stack' },
        field('Fecha', input),
        h('button', { class: 'btn primary block', onClick: () => {
          if (!input.value || input.value > todayStr()) { toast('Elige una fecha que no sea futura.', { kind: 'error' }); return; }
          session.date = input.value; session.updatedAt = Date.now(); save(profile); close(); app.refresh();
        } }, 'Guardar fecha')),
    });
  }

  async function markManual() {
    const ok = await confirmDialog({ title: 'Marcar como completada', message: 'La sesión contará como realizada aunque no tenga series registradas. Lo que ya hayas anotado se conserva.', confirmLabel: 'Marcar' });
    if (!ok) return;
    M.finishSession(session, null);
    session.manual = !M.sessionDoneSets(session);
    save(profile); stopRest(); keepAwake(false);
    toast('Sesión marcada como completada');
    app.go('#/');
  }

  async function removeSession() {
    const ok = await confirmDialog({ title: 'Eliminar esta sesión', message: 'Se borrará de tu historial junto con sus pesos y repeticiones. No se puede deshacer.', confirmLabel: 'Eliminar', danger: true });
    if (!ok) return;
    profile.sessions = profile.sessions.filter((s) => s.id !== session.id);
    save(profile); stopRest(); keepAwake(false);
    toast('Sesión eliminada');
    app.go('#/');
  }

  /* ----- Dock de descanso ----- */
  const dock = h('div', { class: 'rest-dock', hidden: true, 'data-testid': 'rest-dock', role: 'timer' });
  const dockTime = h('div', { class: 'rest-time', 'data-testid': 'rest-time' });
  const dockLabel = h('div', { class: 'rest-label' });
  const dockFill = h('div', { class: 'rest-fill' });
  dock.append(
    dockFill,
    h('div', { class: 'rest-inner' },
      h('div', { class: 'rest-info' }, dockLabel, dockTime),
      h('div', { class: 'rest-btns' },
        h('button', { class: 'chip-btn', 'aria-label': 'Restar 15 segundos', onClick: () => adjustRest(-15) }, '−15'),
        h('button', { class: 'chip-btn', 'aria-label': 'Sumar 15 segundos', onClick: () => adjustRest(15) }, '+15'),
        h('button', { class: 'chip-btn solid', 'data-testid': 'rest-skip', onClick: () => stopRest() }, 'Saltar'))));
  document.body.appendChild(dock);
  function paintDock(r) {
    const show = !!r && r.sessionId === session.id;
    dock.hidden = !show;
    screen.classList.toggle('has-dock', show);
    if (!show) return;
    const left = remainingSec();
    dock.classList.toggle('finished', !!r.finished);
    dockLabel.textContent = r.finished ? 'Descanso terminado' : 'Descanso';
    dockTime.textContent = r.finished ? '¡Siguiente serie!' : fmtDuration(left);
    dockFill.style.width = `${r.finished ? 100 : Math.max(0, Math.min(100, (1 - left / r.total) * 100))}%`;
  }
  const offRest = onRestChange(paintDock);
  paintDock(ui.rest);

  root.appendChild(screen);

  return (leaving) => {
    clearInterval(elapsedTimer);
    offRest();
    dock.remove();
    flushSaves();
    if (leaving) {
      // Una sesión vacía que se abrió sin querer no se guarda.
      const s = M.findSession(profile, session.id);
      if (s && s.status === 'in_progress' && !M.sessionHasData(s) && !s.manual) {
        profile.sessions = profile.sessions.filter((x) => x.id !== s.id);
        save(profile);
      }
      if (ui.rest && ui.rest.sessionId === session.id && (!M.findSession(profile, session.id) || isDone())) stopRest();
      keepAwake(false);
    }
  };
}
