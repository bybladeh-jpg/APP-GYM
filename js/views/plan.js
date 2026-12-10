/* Plan: edición de días y ejercicios de máquina de cada perfil. */

import { h, fmtNum, plural, WEEKDAYS_LONG, clear } from '../util.js';
import { icon } from '../icons.js';
import { activeProfile, save } from '../store.js';
import * as M from '../model.js';
import { app } from '../app.js';
import {
  confirmDialog, emptyState, field, menuSheet, numInput, openSheet, textArea, textInput, toast, toggleRow,
} from '../ui.js';
import { CATALOG, findCatalog } from '../catalog.js';
import { backHeader, tabHeader } from './common.js';

function repsLabel(e) {
  return e.repsMin === e.repsMax ? `${e.repsMax}` : `${e.repsMin}–${e.repsMax}`;
}

function restLabel(sec) {
  return sec >= 60 && sec % 30 === 0 ? `${fmtNum(sec / 60, 1)} min` : `${sec} s`;
}

/* ---------- Lista de días ---------- */

function dayForm(profile, day) {
  const name = textInput({ value: day ? day.name : '', placeholder: 'Ej.: Pierna C', maxlength: '60', 'data-testid': 'day-name' });
  const group = textInput({ value: day ? day.group : '', placeholder: 'Ej.: Piernas', maxlength: '60', 'data-testid': 'day-group' });
  const wd = h('select', { class: 'input', 'data-testid': 'day-weekday', value: String(day ? day.weekday : 1) },
    WEEKDAYS_LONG.map((n, i) => h('option', { value: String(i + 1) }, n)));
  openSheet({
    title: day ? 'Editar día' : 'Nuevo día de entrenamiento',
    build: (close) => h('div', { class: 'stack' },
      field('Nombre', name), field('Grupo muscular', group), field('Día de la semana', wd),
      h('button', { class: 'btn primary block', 'data-testid': 'day-save', onClick: () => {
        if (!name.value.trim()) { toast('Escribe un nombre para el día.', { kind: 'error' }); name.focus(); return; }
        if (day) M.updateDay(profile, day, { name: name.value, group: group.value, weekday: wd.value });
        else M.addDay(profile, { name: name.value, group: group.value, weekday: wd.value });
        save(profile); close(); app.refresh();
      } }, day ? 'Guardar cambios' : 'Añadir día')),
  });
}

export function renderPlan(root) {
  const profile = activeProfile();
  const days = M.daysSorted(profile);
  const pend = M.pendingValidationCount(profile);
  const screen = h('div', { class: 'screen' });
  screen.appendChild(tabHeader('Plan'));

  if (profile.template === 'knee' || pend > 0) {
    screen.appendChild(h('div', { class: 'notice warn static' }, icon('shield', 20),
      h('div', null, h('strong', null, 'Rutina provisional'),
        h('span', null, 'Esta planificación es un punto de partida, no un tratamiento. Valida ejercicios, rangos de movimiento y cargas con un fisioterapeuta o traumatólogo que conozca tu rodilla, y adapta o quita lo que moleste.'))));
  }

  const list = h('div', { class: 'stack' });
  for (const d of days) {
    const n = d.exercises.length;
    const p = d.exercises.filter((e) => e.pendingValidation).length;
    list.appendChild(h('button', { class: 'card plan-day', 'data-testid': 'plan-day', onClick: () => app.go(`#/plan/day/${d.id}`) },
      h('div', { class: 'day-date' }, h('span', { class: 'dow' }, WEEKDAYS_LONG[d.weekday - 1].slice(0, 3)), h('span', { class: 'dom' }, icon('plan', 18))),
      h('div', { class: 'grow' },
        h('div', { class: 'day-title' }, d.name),
        h('div', { class: 'day-meta' }, `${WEEKDAYS_LONG[d.weekday - 1]} · ${d.group || 'Sin grupo'} · ${n} ${plural(n, 'ejercicio', 'ejercicios')} · ${M.estimateDayMinutes(d)} min`),
        p ? h('div', { class: 'day-foot' }, h('span', { class: 'chip warn mini' }, icon('shield', 12), `${p} por validar`)) : null),
      icon('forward', 20)));
  }
  if (!days.length) list.appendChild(emptyState('plan', 'Este perfil no tiene días', 'Añade tu primer día de entrenamiento.'));
  screen.appendChild(list);

  screen.appendChild(h('button', { class: 'btn ghost block', 'data-testid': 'add-day', onClick: () => dayForm(profile, null) }, icon('plus', 18), 'Añadir día de entrenamiento'));
  screen.appendChild(h('button', { class: 'link center danger-text', onClick: async () => {
    const ok = await confirmDialog({
      title: 'Restaurar plan inicial',
      message: `Se sustituirán los días y ejercicios de ${profile.name} por el plan inicial. Tu historial y tus pesos no se borran.`,
      confirmLabel: 'Restaurar', danger: true,
    });
    if (!ok) return;
    M.resetPlan(profile); save(profile); toast('Plan restaurado'); app.refresh();
  } }, 'Restaurar plan inicial'));
  root.appendChild(screen);
}

/* ---------- Formulario de ejercicio ---------- */

function exerciseForm(profile, day, existing) {
  const e = existing || { name: '', machine: '', sets: 3, repsMin: 10, repsMax: 12, restSec: profile.settings.restDefault || 90, notes: '', pendingValidation: false, trackPain: false, step: null };
  const dlId = 'catalog-list';
  const name = textInput({ value: e.name, placeholder: 'Ej.: Press de pecho en máquina', maxlength: '80', list: dlId, 'data-testid': 'ex-name' });
  const dl = h('datalist', { id: dlId }, CATALOG.map((c) => h('option', { value: c.name })));
  const machine = textInput({ value: e.machine, placeholder: 'Ej.: Máquina de press de pecho', maxlength: '80', 'data-testid': 'ex-machine' });
  const sets = numInput({ value: String(e.sets), inputmode: 'numeric', 'data-testid': 'ex-sets' });
  const rMin = numInput({ value: String(e.repsMin), inputmode: 'numeric', 'data-testid': 'ex-repsmin' });
  const rMax = numInput({ value: String(e.repsMax), inputmode: 'numeric', 'data-testid': 'ex-repsmax' });
  const rest = numInput({ value: String(e.restSec), inputmode: 'numeric', 'data-testid': 'ex-rest' });
  const step = numInput({ value: e.step != null ? fmtNum(e.step) : '', placeholder: `${fmtNum(profile.settings.weightStep)} (general)`, 'data-testid': 'ex-step' });
  const notes = textArea({ value: e.notes, placeholder: 'Ajustes de la máquina, recorrido tolerado, técnica…', maxlength: '500', 'data-testid': 'ex-notes' });
  const state = { pending: !!e.pendingValidation, pain: !!e.trackPain };

  name.addEventListener('change', () => {
    const c = findCatalog(name.value);
    if (c && !machine.value.trim()) machine.value = c.machine;
  });

  const num = (el) => { const t = el.value.trim().replace(',', '.'); return /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN; };

  openSheet({
    title: existing ? 'Editar ejercicio' : 'Añadir ejercicio de máquina',
    tall: true,
    build: (close) => h('div', { class: 'stack' },
      h('p', { class: 'fine' }, 'Solo ejercicios en máquinas. Escribe el nombre o elige uno de la lista.'),
      field('Nombre', name), dl,
      field('Máquina utilizada', machine),
      h('div', { class: 'grid3' }, field('Series', sets), field('Reps mín.', rMin), field('Reps máx.', rMax)),
      h('div', { class: 'grid2' }, field('Descanso (s)', rest), field('Salto de peso (kg)', step, 'Opcional')),
      field('Observaciones', notes),
      toggleRow('Pendiente de validar', 'Marca los ejercicios que debe revisar tu fisioterapeuta o traumatólogo', state.pending, (v) => { state.pending = v; }),
      profile.settings.painTracking ? toggleRow('Registrar molestia en este ejercicio', 'Añade el indicador de dolor 0–10 a su tarjeta', state.pain, (v) => { state.pain = v; }) : null,
      h('div', { class: 'btn-row' },
        existing ? h('button', { class: 'btn danger', 'data-testid': 'ex-delete', onClick: async () => {
          const ok = await confirmDialog({ title: 'Eliminar ejercicio', message: `“${existing.name}” se quitará del plan. Lo que ya registraste en tu historial se conserva.`, confirmLabel: 'Eliminar', danger: true });
          if (!ok) return;
          M.removeExercise(day, existing.id); save(profile); close(); toast('Ejercicio eliminado'); app.refresh();
        } }, icon('trash', 16), 'Eliminar') : null,
        h('button', { class: 'btn primary', 'data-testid': 'ex-save', onClick: () => {
          const nm = name.value.trim();
          const s = num(sets); const a = num(rMin); const b = num(rMax); const r = num(rest);
          if (!nm) { toast('Escribe el nombre del ejercicio.', { kind: 'error' }); name.focus(); return; }
          if (!(s >= 1 && s <= 12)) { toast('Las series deben estar entre 1 y 12.', { kind: 'error' }); sets.focus(); return; }
          if (!(a >= 1 && b >= 1)) { toast('Indica las repeticiones (mínimo y máximo).', { kind: 'error' }); rMin.focus(); return; }
          if (!(r >= 10 && r <= 600)) { toast('El descanso debe estar entre 10 y 600 segundos.', { kind: 'error' }); rest.focus(); return; }
          let st = null;
          if (step.value.trim()) { st = num(step); if (!(st > 0)) { toast('El salto de peso debe ser mayor que 0.', { kind: 'error' }); step.focus(); return; } }
          const data = { name: nm, machine: machine.value, sets: s, repsMin: a, repsMax: b, restSec: r, notes: notes.value, pendingValidation: state.pending, trackPain: state.pain, step: st };
          if (existing) M.updateExercise(day, existing.id, data); else M.addExercise(day, data);
          save(profile); close(); toast(existing ? 'Ejercicio actualizado' : 'Ejercicio añadido'); app.refresh();
        } }, existing ? 'Guardar' : 'Añadir'))),
  });
}

/* ---------- Editor de un día ---------- */

export function renderPlanDay(root, params) {
  const profile = activeProfile();
  const day = M.getDay(profile, params.id);
  const screen = h('div', { class: 'screen' });
  if (!day) {
    screen.appendChild(backHeader('Plan', { onBack: () => app.go('#/plan') }));
    screen.appendChild(emptyState('alert', 'No se encuentra este día', null, h('button', { class: 'btn primary', onClick: () => app.go('#/plan') }, 'Volver al plan')));
    root.appendChild(screen);
    return;
  }

  screen.appendChild(backHeader(day.name, {
    onBack: () => app.go('#/plan'),
    subtitle: `${WEEKDAYS_LONG[day.weekday - 1]} · ${M.estimateDayMinutes(day)} min`,
    right: h('button', { class: 'icon-btn', 'aria-label': 'Opciones del día', 'data-testid': 'day-menu', onClick: () => menuSheet(day.name, [
      { label: 'Editar nombre, grupo o día', icon: 'pencil', onClick: () => dayForm(profile, day) },
      { label: 'Eliminar este día', icon: 'trash', danger: true, onClick: async () => {
        const ok = await confirmDialog({ title: 'Eliminar día', message: `“${day.name}” dejará de aparecer en tu semana. Las sesiones que ya registraste se conservan en el historial.`, confirmLabel: 'Eliminar', danger: true });
        if (!ok) return;
        M.removeDay(profile, day.id); save(profile); toast('Día eliminado'); app.go('#/plan');
      } },
    ]) }, icon('more', 22)),
  }));

  if (day.detail) screen.appendChild(h('p', { class: 'muted pad' }, day.detail));

  const list = h('div', { class: 'stack' });
  day.exercises.forEach((e, i) => {
    const move = (dir) => { if (M.moveExercise(day, e.id, dir)) { save(profile); app.refresh(); } };
    list.appendChild(h('div', { class: 'card plan-ex', 'data-testid': 'plan-exercise' },
      h('button', { class: 'plan-ex-main', 'aria-label': `Editar ${e.name}`, onClick: () => exerciseForm(profile, day, e) },
        h('div', { class: 'grow' },
          h('div', { class: 'row-title' }, e.name),
          h('div', { class: 'row-hint' }, e.machine || 'Máquina sin indicar'),
          h('div', { class: 'ex-target' }, `${e.sets} × ${repsLabel(e)} reps · descanso ${restLabel(e.restSec)}`),
          e.notes ? h('div', { class: 'plan-note' }, e.notes) : null),
        icon('pencil', 18)),
      h('div', { class: 'plan-ex-tools' },
        h('button', {
          class: ['chip toggle-chip', e.pendingValidation ? 'warn' : 'outline'], 'data-testid': 'toggle-pending', 'aria-pressed': e.pendingValidation ? 'true' : 'false',
          'aria-label': e.pendingValidation ? 'Quitar la marca de pendiente de validar' : 'Marcar como pendiente de validar con el fisioterapeuta o traumatólogo',
          onClick: () => { M.setPendingValidation(profile, e.id, !e.pendingValidation); save(profile); app.refresh(); },
        }, icon('shield', 14), e.pendingValidation ? 'Pendiente de validar · quitar' : 'Marcar para validar'),
        h('div', { class: 'tools-right' },
          h('button', { class: 'icon-btn small', 'aria-label': 'Subir', disabled: i === 0, 'data-testid': 'move-up', onClick: () => move(-1) }, icon('up', 18)),
          h('button', { class: 'icon-btn small', 'aria-label': 'Bajar', disabled: i === day.exercises.length - 1, 'data-testid': 'move-down', onClick: () => move(1) }, icon('down', 18))))));
  });
  if (!day.exercises.length) list.appendChild(emptyState('plan', 'Este día no tiene ejercicios', 'Añade el primero.'));
  screen.appendChild(list);
  screen.appendChild(h('button', { class: 'btn primary block', 'data-testid': 'add-exercise', onClick: () => exerciseForm(profile, day, null) }, icon('plus', 18), 'Añadir ejercicio'));
  screen.appendChild(h('p', { class: 'fine center' }, 'Los cambios del plan se aplican a las próximas sesiones y a la que tengas en curso. El historial no se modifica.'));
  root.appendChild(screen);
}
