/* Pantalla de inicio: semana con una tarjeta por entrenamiento. */

import {
  h, addDays, fmtDateShort, mondayOf, todayStr, WEEKDAYS_LONG, WEEKDAYS_SHORT, plural, parseDate,
} from '../util.js';
import { icon } from '../icons.js';
import { activeProfile, save, ui } from '../store.js';
import * as M from '../model.js';
import { app } from '../app.js';
import { openSheet, toast, field } from '../ui.js';
import { chip, tabHeader } from './common.js';

function greeting(profile) {
  const hr = new Date().getHours();
  const g = hr < 6 ? 'Buenas noches' : hr < 13 ? 'Buenos días' : hr < 21 ? 'Buenas tardes' : 'Buenas noches';
  return `${g}, ${profile.name}`;
}

function weekLabel(ws, today) {
  const we = addDays(ws, 6);
  if (ws === mondayOf(today)) return 'Esta semana';
  if (ws === addDays(mondayOf(today), -7)) return 'Semana pasada';
  if (ws === addDays(mondayOf(today), 7)) return 'Próxima semana';
  return `${fmtDateShort(ws)} – ${fmtDateShort(we)}`;
}

const STATUS_TEXT = {
  done: 'Completado',
  pending: 'Pendiente',
  late: 'Atrasada',
  active: 'En curso',
  unfinished: 'Sin terminar',
  missed: 'No realizado',
  norecord: 'Sin registro',
};

function startSession(profile, day, date) {
  const s = M.newSession(day, date);
  profile.sessions.push(s);
  save(profile);
  return s;
}

function openDayOptions(profile, day, cardDate, today, status) {
  const isFuture = mondayOf(cardDate) > mondayOf(today);
  openSheet({
    title: `${day.name} · ${WEEKDAYS_LONG[day.weekday - 1]}`,
    build: (close) => {
      const dateInput = h('input', { class: 'input', type: 'date', value: cardDate < today ? cardDate : today, max: today, 'data-testid': 'manual-date' });
      return h('div', { class: 'stack' },
        status === 'missed' ? h('p', { class: 'muted' }, 'Esta sesión no quedó registrada. Puedes hacerla ahora o dejar constancia de que ya la hiciste.') : null,
        h('button', {
          class: 'btn primary block', 'data-testid': 'start-now', disabled: isFuture,
          onClick: () => {
            const s = startSession(profile, day, today);
            close();
            setTimeout(() => app.go(`#/workout/${s.id}`), 210);
          },
        }, icon('play', 18), 'Entrenar ahora'),
        h('div', { class: 'divider' }),
        h('div', { class: 'stack tight' },
          h('div', { class: 'row-title' }, 'Marcar como completado sin registrar series'),
          h('div', { class: 'row-hint' }, 'Útil si entrenaste pero no anotaste los pesos. Cuenta como sesión realizada.'),
          field('Fecha en que lo hiciste', dateInput),
          h('button', {
            class: 'btn ghost block', 'data-testid': 'mark-done', disabled: isFuture,
            onClick: () => {
              const date = dateInput.value || today;
              if (date > today) { toast('La fecha no puede ser futura.', { kind: 'error' }); return; }
              M.completeManually(profile, day, date);
              save(profile);
              close();
              toast(`${day.name} marcado como completado`);
              app.refresh();
            },
          }, icon('check', 18), 'Marcar como completado')));
    },
  });
}

function dayCard(profile, day, ws, today) {
  const st = M.dayStatus(profile, day, ws, today);
  const { status, session, cardDate } = st;
  const isToday = cardDate === today;
  const nEx = day.exercises.length;
  const minutes = M.estimateDayMinutes(day);

  const onTap = () => {
    if (session) { app.go(`#/workout/${session.id}`); return; }
    if (mondayOf(cardDate) > mondayOf(today)) { toast('Esta sesión es de una semana futura. Aún no se puede iniciar.'); return; }
    if (status === 'pending' || status === 'late' || status === 'norecord') {
      const s = startSession(profile, day, today);
      app.go(`#/workout/${s.id}`);
      return;
    }
    openDayOptions(profile, day, cardDate, today, status);
  };

  const pending = day.exercises.filter((e) => e.pendingValidation).length;
  const doneSets = session ? M.sessionDoneSets(session) : 0;
  const totalSets = session ? M.sessionTotalSets(session) : 0;

  return h('div', { class: ['card day', `st-${status}`, isToday && 'today'] },
    h('button', { class: 'day-main', 'data-testid': `day-${day.weekday}`, 'data-status': status, 'aria-label': `${day.name}, ${WEEKDAYS_LONG[day.weekday - 1]}, ${STATUS_TEXT[status]}`, onClick: onTap },
      h('div', { class: 'day-date' },
        h('span', { class: 'dow' }, WEEKDAYS_SHORT[day.weekday - 1]),
        h('span', { class: 'dom' }, String(parseDate(cardDate).getDate()))),
      h('div', { class: 'day-body' },
        h('div', { class: 'day-title' }, day.name, isToday ? h('span', { class: 'today-tag' }, 'Hoy') : null),
        h('div', { class: 'day-meta' }, `${day.group || 'Entrenamiento'} · ${nEx} ${plural(nEx, 'ejercicio', 'ejercicios')} · ${minutes} min`),
        h('div', { class: 'day-foot' },
          status === 'done' ? chip(session && session.manual ? 'Completado (sin series)' : 'Completado', 'ok', 'check') :
          status === 'active' ? chip(`En curso · ${doneSets}/${totalSets} series`, 'accent', 'bolt') :
          status === 'unfinished' ? chip('Sin terminar', 'warn', 'alert') :
          status === 'late' ? chip('Atrasada', 'warn', 'clock') :
          status === 'missed' ? chip('No realizado', 'bad', 'x') :
          status === 'norecord' ? chip('Antes de empezar', '', 'clock') :
          chip('Pendiente', '', 'clock'),
          pending ? h('span', { class: 'chip warn mini', title: 'Ejercicios pendientes de validar con un profesional' }, icon('shield', 12), `${pending} por validar`) : null)),
      h('span', { class: 'day-go' }, icon(status === 'done' ? 'eye' : 'forward', 20))),
    status === 'missed' || status === 'unfinished' ? h('div', { class: 'day-extra' },
      h('button', { class: 'link', onClick: () => openDayOptions(profile, day, cardDate, today, status) }, status === 'missed' ? 'Hacerlo ahora o marcar como hecho' : 'Más opciones')) : null);
}

function restRow(weekday, ws, today) {
  const date = addDays(ws, weekday - 1);
  return h('div', { class: ['rest-row', date === today && 'today'] },
    h('div', { class: 'day-date small' }, h('span', { class: 'dow' }, WEEKDAYS_SHORT[weekday - 1]), h('span', { class: 'dom' }, String(parseDate(date).getDate()))),
    h('div', { class: 'rest-label' }, icon('moon', 16), 'Descanso'),
    date === today ? h('span', { class: 'today-tag' }, 'Hoy') : null);
}

export function renderHome(root) {
  const profile = activeProfile();
  const today = todayStr();
  const ws = addDays(mondayOf(today), ui.weekOffset * 7);
  const days = M.daysSorted(profile);

  const stats = days.map((d) => M.dayStatus(profile, d, ws, today));
  const doneCount = stats.filter((s) => s.status === 'done').length;
  const total = days.length;
  const pendingVal = M.pendingValidationCount(profile);

  const screen = h('div', { class: 'screen' });
  screen.appendChild(tabHeader('Entrenar', greeting(profile)));

  /* Resumen de la semana */
  const pct = total ? doneCount / total : 0;
  const R = 26; const C = 2 * Math.PI * R;
  screen.appendChild(h('div', { class: 'week-head' },
    h('button', { class: 'icon-btn', 'aria-label': 'Semana anterior', 'data-testid': 'week-prev', onClick: () => { ui.weekOffset--; app.refresh(); } }, icon('back', 20)),
    h('div', { class: 'week-center' },
      h('div', { class: 'week-title' }, weekLabel(ws, today)),
      h('div', { class: 'week-sub' }, `${fmtDateShort(ws)} – ${fmtDateShort(addDays(ws, 6))}`)),
    h('button', { class: 'icon-btn', 'aria-label': 'Semana siguiente', 'data-testid': 'week-next', onClick: () => { ui.weekOffset++; app.refresh(); } }, icon('forward', 20))));

  const ring = (() => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 64 64');
    svg.setAttribute('class', 'ring');
    svg.innerHTML = `<circle cx="32" cy="32" r="${R}" class="ring-bg"/><circle cx="32" cy="32" r="${R}" class="ring-fg" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - pct)}" transform="rotate(-90 32 32)"/>`;
    return svg;
  })();

  screen.appendChild(h('div', { class: 'card progress-card' },
    h('div', { class: 'ring-wrap' }, ring, h('span', { class: 'ring-num', 'data-testid': 'week-done' }, `${doneCount}/${total}`)),
    h('div', null,
      h('div', { class: 'row-title' }, doneCount === total && total > 0 ? 'Semana completa' : `${doneCount} de ${total} ${plural(total, 'sesión', 'sesiones')}`),
      h('div', { class: 'row-hint' }, doneCount === total && total > 0 ? 'Buen trabajo. Descansa y recupera.' : 'Puedes hacer cada sesión el día que te venga bien dentro de la semana.'))));

  if (pendingVal > 0) {
    screen.appendChild(h('button', { class: 'notice warn', onClick: () => app.go('#/plan') },
      icon('shield', 20),
      h('div', null,
        h('strong', null, 'Rutina provisional'),
        h('span', null, `${pendingVal} ${plural(pendingVal, 'ejercicio pendiente', 'ejercicios pendientes')} de validar con tu fisioterapeuta o traumatólogo. Adapta recorrido y carga según tolerancia.`)),
      icon('forward', 18)));
  }

  /* Los 7 días: sesiones y descansos diferenciados */
  const list = h('div', { class: 'week-list' });
  const byWeekday = new Map();
  for (const d of days) {
    if (!byWeekday.has(d.weekday)) byWeekday.set(d.weekday, []);
    byWeekday.get(d.weekday).push(d);
  }
  for (let wd = 1; wd <= 7; wd++) {
    const ds = byWeekday.get(wd);
    if (ds) ds.forEach((d) => list.appendChild(dayCard(profile, d, ws, today)));
    else list.appendChild(restRow(wd, ws, today));
  }
  if (!days.length) {
    list.appendChild(h('div', { class: 'card empty-card' }, h('p', { class: 'muted' }, 'Este perfil no tiene entrenamientos. Añade sesiones en la pestaña Plan.'),
      h('button', { class: 'btn primary', onClick: () => app.go('#/plan') }, 'Ir a Plan')));
  }
  screen.appendChild(list);

  if (ui.weekOffset !== 0) {
    screen.appendChild(h('button', { class: 'btn ghost block', onClick: () => { ui.weekOffset = 0; app.refresh(); } }, 'Volver a esta semana'));
  }

  root.appendChild(screen);
}
