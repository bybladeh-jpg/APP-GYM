/* Copia de seguridad: exportar/importar JSON y exportar CSV. */

import { state } from './store.js';
import { SCHEMA } from './seed.js';
import { fmtNum, dateStr } from './util.js';

const APP_ID = 'entreno';

export function buildBackup() {
  return {
    app: APP_ID,
    schema: SCHEMA,
    exportedAt: new Date().toISOString(),
    meta: { ...state.meta },
    profiles: JSON.parse(JSON.stringify(state.profiles)),
  };
}

export const backupFilename = () => `entreno-copia-${dateStr()}.json`;

const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);

/** Valida la estructura. Lanza un Error con un mensaje claro si algo no cuadra. */
export function parseBackup(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('El archivo no es un JSON válido.');
  }
  if (!isObj(data) || data.app !== APP_ID) throw new Error('Este archivo no es una copia de Entreno.');
  if (typeof data.schema !== 'number' || data.schema > SCHEMA) {
    throw new Error('La copia es de una versión más nueva de la app. Actualiza la app antes de importar.');
  }
  if (!isObj(data.meta) || !Array.isArray(data.meta.profiles) || !data.meta.profiles.length) {
    throw new Error('La copia no contiene perfiles.');
  }
  if (!isObj(data.profiles)) throw new Error('La copia no contiene datos de perfiles.');
  for (const { id } of data.meta.profiles) {
    const p = data.profiles[id];
    if (!isObj(p)) throw new Error(`Falta el perfil "${id}" en la copia.`);
    if (!isObj(p.plan) || !Array.isArray(p.plan.days)) throw new Error(`El plan del perfil "${p.name || id}" está dañado.`);
    if (!Array.isArray(p.sessions)) throw new Error(`El historial del perfil "${p.name || id}" está dañado.`);
    for (const d of p.plan.days) {
      if (!isObj(d) || typeof d.id !== 'string' || !Array.isArray(d.exercises)) throw new Error('Hay un día del plan con formato incorrecto.');
    }
    for (const s of p.sessions) {
      if (!isObj(s) || typeof s.id !== 'string' || typeof s.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s.date)) {
        throw new Error('Hay una sesión con formato incorrecto.');
      }
    }
  }
  return data;
}

function csvCell(v) {
  const t = String(v ?? '');
  return /[";\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}

/** CSV del perfil indicado (separador ";" y coma decimal, para abrirlo directamente en Excel en español). */
export function toCSV(profile) {
  const rows = [['Perfil', 'Fecha', 'Entrenamiento', 'Estado', 'Duración (min)', 'Ejercicio', 'Serie', 'Peso (kg)', 'Repeticiones', 'Completada', 'Comentario']];
  const sessions = [...profile.sessions].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  for (const s of sessions) {
    const dur = s.durationSec != null ? fmtNum(s.durationSec / 60, 1) : '';
    const estado = s.status === 'completed' ? 'Completado' : 'En curso';
    if (!s.exercises.length) rows.push([profile.name, s.date, s.dayName, estado, dur, '', '', '', '', '', '']);
    for (const sx of s.exercises) {
      sx.sets.forEach((x, i) => {
        rows.push([profile.name, s.date, s.dayName, estado, dur, sx.name, i + 1, x.weight != null ? fmtNum(x.weight) : '', x.reps ?? '', x.done ? 'Sí' : 'No', sx.comment || '']);
      });
    }
  }
  return '﻿' + rows.map((r) => r.map(csvCell).join(';')).join('\r\n');
}
