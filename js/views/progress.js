/* Progreso: resumen, calendario, historial, sesiones no completadas, ejercicios y detalle de ejercicio. */

import {
  h, clear, fmtNum, fmtInt, fmtMinutes, fmtDateShort, fmtDateLong, fmtDateWithYear, fmtDateFull, plural, todayStr, addMonths, monthOf,
  MONTHS_LONG, WEEKDAYS_INITIAL, parseDate, isoWeekday, cap,
} from '../util.js';
import { icon } from '../icons.js';
import { activeProfile, save, ui } from '../store.js';
import * as M from '../model.js';
import { app } from '../app.js';
import {
  barChart, emptyState, field, lineChart, openSheet, painChart, sectionTitle, segmented, toast, textInput,
} from '../ui.js';
import { backHeader, chip, setsSummary, tabHeader } from './common.js';

/* ---------- Resumen ---------- */

function statTile(value, label, iconName) {
  return h('div', { class: 'stat' }, h('div', { class: 'stat-ic' }, icon(iconName, 16)), h('strong', null, value), h('span', null, label));
}

function calendarCard(profile, today) {
  if (!ui.calendarMonth) ui.calendarMonth = monthOf(today);
  const ym = ui.calendarMonth;
  const [y, m] = ym.split('-').map(Number);
  const first = `${ym}-01`;
  const lead = isoWeekday(first) - 1;
  const daysInMonth = new Date(y, m, 0).getDate();
  const marks = M.calendarMarks(profile, ym, today);
  const card = h('div', { class: 'card cal' });
  const head = h('div', { class: 'cal-head' },
    h('button', { class: 'icon-btn', 'aria-label': 'Mes anterior', 'data-testid': 'cal-prev', onClick: () => { ui.calendarMonth = addMonths(ym, -1); app.refresh(); } }, icon('back', 20)),
    h('div', { class: 'cal-title', 'data-testid': 'cal-title' }, `${MONTHS_LONG[m - 1]} ${y}`),
    h('button', { class: 'icon-btn', 'aria-label': 'Mes siguiente', 'data-testid': 'cal-next', onClick: () => { ui.calendarMonth = addMonths(ym, 1); app.refresh(); } }, icon('forward', 20)));
  card.appendChild(head);
  const grid = h('div', { class: 'cal-grid' }, WEEKDAYS_INITIAL.map((d) => h('span', { class: 'cal-dow' }, d)));
  for (let i = 0; i < lead; i++) grid.appendChild(h('span', { class: 'cal-empty' }));
  for (let d = 1; d <= daysInMonth; d++) {
    const date = `${ym}-${String(d).padStart(2, '0')}`;
    const done = marks.done.get(date);
    const missed = marks.missed.get(date);
    const cell = h('button', {
      class: ['cal-day', done && 'done', !done && missed && 'missed', date === today && 'today'],
      'data-date': date,
      'data-state': done ? 'done' : missed ? 'missed' : '',
      'aria-label': `${fmtDateFull(date)}${done ? ', entrenamiento completado' : missed ? ', sesión no realizada' : ''}`,
      onClick: () => {
        const sessions = (done || []);
        if (!sessions.length && !missed) { toast(`${fmtDateFull(date)}: sin entrenamiento.`); return; }
        openSheet({
          title: fmtDateFull(date),
          build: (close) => h('div', { class: 'stack' },
            sessions.map((s) => h('button', { class: 'list-row', onClick: () => { close(); setTimeout(() => app.go(`#/workout/${s.id}`), 210); } },
              h('div', { class: 'grow' }, h('div', { class: 'row-title' }, s.dayName), h('div', { class: 'row-hint' }, `${M.sessionDoneSets(s)} series${s.durationSec ? ' · ' + fmtMinutes(s.durationSec) : ''}`)),
              icon('forward', 18))),
            !sessions.length && missed ? missed.map((x) => h('div', { class: 'row-hint' }, `${x.day.name}: no realizado`)) : null),
        });
      },
    }, String(d));
    grid.appendChild(cell);
  }
  card.appendChild(grid);
  card.appendChild(h('div', { class: 'legend cal-legend' },
    h('span', { class: 'lg done' }, 'Completado'), h('span', { class: 'lg missed' }, 'No realizado'), h('span', { class: 'lg today' }, 'Hoy')));
  return card;
}

function summaryTab(profile, today) {
  const t = M.totals(profile, today);
  const wrap = h('div', { class: 'stack loose' });
  wrap.appendChild(h('div', { class: 'stats' },
    statTile(String(t.sessions), plural(t.sessions, 'sesión realizada', 'sesiones realizadas'), 'check'),
    statTile(`${t.thisWeek}/${t.plannedPerWeek}`, 'esta semana', 'calendar'),
    statTile(String(t.thisMonth), 'este mes', 'chart'),
    statTile(t.seconds ? fmtMinutes(t.seconds) : '–', 'tiempo total', 'clock')));

  if (!t.sessions) {
    wrap.appendChild(emptyState('chart', 'Aún no hay entrenamientos', 'Cuando completes tu primera sesión aparecerán aquí tus estadísticas y gráficas.', h('button', { class: 'btn primary', onClick: () => app.go('#/') }, 'Ir a entrenar')));
  }

  const chartCard = h('div', { class: 'card' });
  const metrics = {
    sessions: { label: 'Sesiones', get: (b) => b.sessions, unit: 'sesiones', dec: 0 },
    volume: { label: 'Volumen', get: (b) => b.volume, unit: 'kg levantados (peso × reps)', dec: 0 },
    time: { label: 'Tiempo', get: (b) => Math.round(b.seconds / 60), unit: 'minutos', dec: 0 },
  };
  const drawChart = () => {
    clear(chartCard);
    const mode = ui.chartMode;
    const buckets = M.bucketStats(profile, mode, mode === 'week' ? 8 : 6, today);
    const mt = metrics[ui.chartMetric];
    chartCard.append(
      h('div', { class: 'card-row' },
        h('div', { class: 'card-title' }, icon('chart', 18), mode === 'week' ? 'Evolución semanal' : 'Evolución mensual'),
        segmented([{ value: 'week', label: 'Semanas' }, { value: 'month', label: 'Meses' }], mode, (v) => { ui.chartMode = v; drawChart(); }, { label: 'Periodo' })),
      segmented(Object.entries(metrics).map(([value, x]) => ({ value, label: x.label })), ui.chartMetric, (v) => { ui.chartMetric = v; drawChart(); }, { label: 'Métrica' }),
      barChart(buckets.map((b) => ({ label: b.label, value: mt.get(b) })), { unit: mt.unit, decimals: mt.dec }));
  };
  drawChart();
  wrap.appendChild(chartCard);
  wrap.appendChild(calendarCard(profile, today));

  const pain = M.painSeries(profile);
  if (profile.settings.painTracking && pain.length) {
    wrap.appendChild(h('div', { class: 'card' },
      h('div', { class: 'card-title' }, icon('info', 18), 'Molestias de rodilla por sesión'),
      painChart(pain.slice(-12).map((p) => ({ ...p, label: fmtDateShort(p.date) }))),
      h('p', { class: 'fine' }, 'Escala de 0 a 10. El signo “!” marca sesiones con inflamación. Comparte esta evolución con tu fisioterapeuta o traumatólogo.')));
  }
  return wrap;
}

/* ---------- Historial ---------- */

function sessionRow(profile, s) {
  const vol = M.sessionVolume(s);
  const a = profile.settings.painTracking ? M.assessPain(s.pain, profile.settings.painThreshold) : { level: 'none' };
  return h('button', { class: 'list-row session-row', 'data-testid': 'history-row', onClick: () => app.go(`#/workout/${s.id}`) },
    h('div', { class: 'row-date' }, h('strong', null, String(parseDate(s.date).getDate())), h('span', null, fmtDateLong(s.date).split(' ')[0])),
    h('div', { class: 'grow' },
      h('div', { class: 'row-title' }, s.dayName, s.manual ? h('span', { class: 'tag' }, 'sin series') : null),
      h('div', { class: 'row-hint' }, [
        s.durationSec != null ? fmtMinutes(s.durationSec) : null,
        s.manual ? null : `${M.sessionDoneSets(s)} series`,
        vol ? `${fmtInt(vol)} kg` : null,
      ].filter(Boolean).join(' · ') || fmtDateWithYear(s.date))),
    a.level === 'warn' ? h('span', { class: 'chip bad mini' }, icon('alert', 12), 'Molestias') : null,
    icon('forward', 18));
}

function missedRow(profile, item, today, rerender) {
  const { day, session } = item;
  return h('div', { class: ['card missed-card', item.ignored && 'ignored'], 'data-testid': 'missed-row' },
    h('div', { class: 'missed-top' },
      h('div', { class: 'row-date' }, h('strong', null, String(parseDate(item.date).getDate())), h('span', null, fmtDateLong(item.date).split(' ')[0])),
      h('div', { class: 'grow' },
        h('div', { class: 'row-title' }, day.name),
        h('div', { class: 'row-hint' }, `${fmtDateFull(item.date)}${session ? ' · empezada sin terminar' : ''}`)),
      chip(session ? 'Sin terminar' : 'No realizado', session ? 'warn' : 'bad')),
    h('div', { class: 'missed-actions' },
      session ? h('button', { class: 'btn small accent', onClick: () => app.go(`#/workout/${session.id}`) }, 'Continuar') : null,
      h('button', { class: 'btn small ghost', 'data-testid': 'missed-done', onClick: () => {
        const input = h('input', { class: 'input', type: 'date', value: item.date, max: today, 'data-testid': 'missed-date' });
        openSheet({
          title: `Marcar ${day.name} como hecha`,
          build: (close) => h('div', { class: 'stack' },
            h('p', { class: 'muted' }, 'Cuenta como sesión realizada, sin series registradas.'),
            field('Fecha en que la hiciste', input),
            h('button', { class: 'btn primary block', 'data-testid': 'missed-confirm', onClick: () => {
              const date = input.value || item.date;
              if (date > today) { toast('La fecha no puede ser futura.', { kind: 'error' }); return; }
              if (session) { M.finishSession(session, null); session.date = date; session.manual = !M.sessionDoneSets(session); }
              else M.completeManually(profile, day, date);
              save(profile); close(); toast('Sesión marcada como completada'); rerender();
            } }, 'Marcar como completada')),
        });
      } }, icon('check', 15), 'Ya la hice'),
      h('button', { class: 'btn small ghost', onClick: () => {
        const k = profile.ignoredMissed;
        const i = k.indexOf(item.key);
        if (i >= 0) k.splice(i, 1); else k.push(item.key);
        save(profile); rerender();
      } }, item.ignored ? 'Restaurar' : 'Descartar')));
}

function historyTab(profile, today) {
  const wrap = h('div', { class: 'stack loose' });
  const body = h('div', { class: 'stack' });
  const draw = () => {
    clear(body);
    if (ui.historyFilter === 'completed') {
      const list = M.completedSessions(profile);
      if (!list.length) body.appendChild(emptyState('calendar', 'Todavía no hay sesiones completadas', 'Cuando finalices un entrenamiento se guardará aquí automáticamente.'));
      let lastMonth = '';
      for (const s of list) {
        const mo = monthOf(s.date);
        if (mo !== lastMonth) {
          lastMonth = mo;
          body.appendChild(h('div', { class: 'month-label' }, `${cap(MONTHS_LONG[Number(mo.slice(5)) - 1])} ${mo.slice(0, 4)}`));
        }
        body.appendChild(sessionRow(profile, s));
      }
    } else {
      const all = M.missedList(profile, today);
      const visible = all.filter((x) => ui.showIgnored || !x.ignored);
      const hidden = all.length - all.filter((x) => !x.ignored).length;
      if (!visible.length) body.appendChild(emptyState('check', 'Sin sesiones pendientes', 'No tienes sesiones sin completar desde que empezaste a usar la app.'));
      visible.forEach((it) => body.appendChild(missedRow(profile, it, today, draw)));
      if (hidden > 0) body.appendChild(h('button', { class: 'link center', onClick: () => { ui.showIgnored = !ui.showIgnored; draw(); } }, ui.showIgnored ? 'Ocultar descartadas' : `Mostrar ${hidden} ${plural(hidden, 'descartada', 'descartadas')}`));
    }
  };
  const missedCount = M.missedList(profile, today).filter((x) => !x.ignored).length;
  wrap.appendChild(segmented([
    { value: 'completed', label: 'Completadas' },
    { value: 'missed', label: missedCount ? `No completadas (${missedCount})` : 'No completadas' },
  ], ui.historyFilter, (v) => { ui.historyFilter = v; draw(); }, { label: 'Filtro del historial' }));
  wrap.appendChild(body);
  draw();
  return wrap;
}

/* ---------- Ejercicios ---------- */

function exercisesTab(profile) {
  const wrap = h('div', { class: 'stack loose' });
  const index = M.exerciseIndex(profile);
  const search = textInput({ placeholder: 'Buscar ejercicio', 'aria-label': 'Buscar ejercicio', type: 'search', 'data-testid': 'exercise-search' });
  const body = h('div', { class: 'stack' });
  const draw = () => {
    clear(body);
    const q = search.value.trim().toLowerCase();
    const items = index.filter((x) => !q || x.name.toLowerCase().includes(q) || (x.machine || '').toLowerCase().includes(q))
      .sort((a, b) => (b.entries.length - a.entries.length) || a.name.localeCompare(b.name, 'es'));
    if (!items.length) body.appendChild(emptyState('list', 'Sin resultados', 'Prueba con otro nombre.'));
    for (const x of items) {
      body.appendChild(h('button', { class: 'list-row', 'data-testid': 'exercise-row', onClick: () => app.go(`#/progress/exercise/${encodeURIComponent(x.exId)}`) },
        h('div', { class: 'grow' },
          h('div', { class: 'row-title' }, x.name, x.removed ? h('span', { class: 'tag' }, 'ya no está en el plan') : null),
          h('div', { class: 'row-hint' }, x.entries.length ? `${x.entries.length} ${plural(x.entries.length, 'sesión', 'sesiones')} · última ${fmtDateShort(x.lastDate)}` : 'Sin registros todavía')),
        x.best ? h('div', { class: 'best-pill' }, icon('trophy', 14), `${fmtNum(x.best.weight)} kg`) : null,
        icon('forward', 18)));
    }
  };
  search.addEventListener('input', draw);
  wrap.append(search, body);
  draw();
  return wrap;
}

/* ---------- Pantalla Progreso ---------- */

export function renderProgress(root) {
  const profile = activeProfile();
  const today = todayStr();
  const screen = h('div', { class: 'screen' });
  screen.appendChild(tabHeader('Progreso'));
  const body = h('div');
  const tabs = [
    { value: 'resumen', label: 'Resumen' },
    { value: 'historial', label: 'Historial' },
    { value: 'ejercicios', label: 'Ejercicios' },
  ];
  const draw = () => {
    clear(body);
    body.appendChild(ui.progressTab === 'historial' ? historyTab(profile, today) : ui.progressTab === 'ejercicios' ? exercisesTab(profile) : summaryTab(profile, today));
  };
  screen.appendChild(segmented(tabs, ui.progressTab, (v) => { ui.progressTab = v; draw(); }, { label: 'Secciones de progreso' }));
  screen.appendChild(body);
  draw();
  root.appendChild(screen);
}

/* ---------- Detalle de un ejercicio ---------- */

export function renderExerciseDetail(root, params) {
  const profile = activeProfile();
  const exId = decodeURIComponent(params.id);
  const entries = M.exerciseEntries(profile, exId);
  const info = M.exerciseIndex(profile).find((x) => x.exId === exId);
  const name = info ? info.name : entries.length ? entries[entries.length - 1].name : 'Ejercicio';
  const screen = h('div', { class: 'screen' });
  screen.appendChild(backHeader(name, { onBack: () => app.back('#/progress'), subtitle: info && info.machine ? info.machine : undefined }));

  if (!entries.length) {
    screen.appendChild(emptyState('chart', 'Sin registros todavía', 'Completa series de este ejercicio y aquí verás cómo evoluciona tu peso.', h('button', { class: 'btn primary', onClick: () => app.go('#/') }, 'Ir a entrenar')));
    root.appendChild(screen);
    return;
  }

  const best = M.bestMark(entries);
  const bestVol = M.bestVolume(entries);
  const last = entries[entries.length - 1];
  const first = entries[0];
  screen.appendChild(h('div', { class: 'stats three' },
    h('div', { class: 'stat hero' }, h('div', { class: 'stat-ic' }, icon('trophy', 16)), h('strong', { 'data-testid': 'best-mark' }, `${fmtNum(best.weight)} kg × ${best.reps}`), h('span', null, `Mejor marca · ${fmtDateShort(best.date)}`)),
    h('div', { class: 'stat' }, h('strong', null, `${fmtNum(last.top.weight)} kg`), h('span', null, 'Último máx.')),
    h('div', { class: 'stat' }, h('strong', null, String(entries.length)), h('span', null, plural(entries.length, 'sesión', 'sesiones'))),
    h('div', { class: 'stat' }, h('strong', null, entries.length > 1 ? `${last.top.weight - first.top.weight >= 0 ? '+' : '−'}${fmtNum(Math.abs(last.top.weight - first.top.weight))} kg` : '–'), h('span', null, 'Desde el inicio'))));

  const chartCard = h('div', { class: 'card' });
  const metrics = {
    weight: { label: 'Peso', get: (e) => e.top.weight, unit: 'kg', dec: 2 },
    volume: { label: 'Volumen', get: (e) => e.volume, unit: 'kg', dec: 0 },
    reps: { label: 'Reps', get: (e) => e.reps, unit: 'reps', dec: 0 },
  };
  const drawChart = () => {
    clear(chartCard);
    const mt = metrics[ui.exerciseMetric] || metrics.weight;
    chartCard.append(
      h('div', { class: 'card-row' }, h('div', { class: 'card-title' }, icon('chart', 18), 'Evolución'),
        segmented(Object.entries(metrics).map(([value, x]) => ({ value, label: x.label })), ui.exerciseMetric, (v) => { ui.exerciseMetric = v; drawChart(); }, { label: 'Métrica' })),
      lineChart(entries.map((e) => ({ label: fmtDateShort(e.date), value: mt.get(e), sub: `${fmtDateShort(e.date)} · ${setsSummary(e.sets)}` })), { unit: mt.unit, decimals: mt.dec }),
      ui.exerciseMetric === 'weight' ? h('p', { class: 'fine' }, 'Se muestra el peso más alto de cada sesión. Toca un punto para ver el detalle.') :
        ui.exerciseMetric === 'volume' ? h('p', { class: 'fine' }, `Volumen = suma de peso × repeticiones. Mejor: ${fmtInt(bestVol.volume)} kg (${fmtDateShort(bestVol.date)}).`) : null);
  };
  drawChart();
  screen.appendChild(chartCard);

  screen.appendChild(sectionTitle('Historial del ejercicio'));
  const rows = h('div', { class: 'stack' });
  [...entries].reverse().forEach((e) => {
    const prev = M.entryBefore(entries, e);
    const cmp = M.compareEntries(e, prev);
    rows.appendChild(h('button', { class: 'list-row', 'data-testid': 'exercise-entry', onClick: () => app.go(`#/workout/${e.sessionId}`) },
      h('div', { class: 'row-date' }, h('strong', null, String(parseDate(e.date).getDate())), h('span', null, fmtDateLong(e.date).split(' ')[1])),
      h('div', { class: 'grow' }, h('div', { class: 'row-title' }, setsSummary(e.sets)), h('div', { class: 'row-hint' }, `${fmtDateWithYear(e.date)}${e.pain != null ? ` · dolor ${e.pain}/10` : ''}`)),
      cmp ? h('span', { class: ['delta', cmp.dir] }, cmp.dir === 'up' ? icon('arrowUp', 13) : cmp.dir === 'down' ? icon('arrowDown', 13) : null, cmp.text) : null,
      icon('forward', 18)));
  });
  screen.appendChild(rows);
  root.appendChild(screen);
}
