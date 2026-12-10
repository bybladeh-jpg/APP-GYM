/* Ajustes: perfil, preferencias, notas, copia de seguridad e instalación. */

import { h, clear, downloadBlob, fmtDateWithYear, dateStr, fmtNum, parseNum, plural } from '../util.js';
import { icon } from '../icons.js';
import { activeProfile, profileList, replaceAll, resetProfileHistory, save, saveMeta, saveSoon, setActiveProfile, state } from '../store.js';
import { storage } from '../storage.js';
import { COLORS } from '../seed.js';
import { app } from '../app.js';
import { backupFilename, buildBackup, parseBackup, toCSV } from '../backup.js';
import { confirmDialog, field, numInput, openSheet, textArea, textInput, toast, toggleRow } from '../ui.js';
import { avatar, colorOf, applyAccent, tabHeader } from './common.js';

function group(title, ...children) {
  return h('section', { class: 'settings-group' }, h('h2', null, title), h('div', { class: 'card stack' }, children));
}

async function shareOrDownload(blob, filename, mime) {
  try {
    const file = new File([blob], filename, { type: mime });
    if (navigator.canShare && navigator.canShare({ files: [file] }) && /iPhone|iPad|iPod/.test(navigator.userAgent)) {
      await navigator.share({ files: [file], title: filename });
      return 'shared';
    }
  } catch (e) {
    if (e && e.name === 'AbortError') return 'cancelled';
  }
  downloadBlob(blob, filename);
  return 'downloaded';
}

async function exportJSON() {
  const data = buildBackup();
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const r = await shareOrDownload(blob, backupFilename(), 'application/json');
  if (r === 'cancelled') return;
  state.meta.lastBackupAt = Date.now();
  saveMeta();
  toast(r === 'shared' ? 'Copia lista para guardar' : 'Copia descargada');
  app.refresh();
}

async function exportCSV(profile) {
  const blob = new Blob([toCSV(profile)], { type: 'text/csv;charset=utf-8' });
  const r = await shareOrDownload(blob, `entreno-${profile.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${dateStr()}.csv`, 'text/csv');
  if (r !== 'cancelled') toast(r === 'shared' ? 'CSV listo para guardar' : 'CSV descargado');
}

function importFlow(file) {
  const reader = new FileReader();
  reader.onerror = () => toast('No se pudo leer el archivo.', { kind: 'error' });
  reader.onload = async () => {
    let data;
    try { data = parseBackup(String(reader.result)); } catch (e) { toast(e.message, { kind: 'error', ms: 6000 }); return; }
    const lines = data.meta.profiles.map(({ id }) => {
      const p = data.profiles[id];
      return `${p.name}: ${p.sessions.filter((s) => s.status === 'completed').length} sesiones`;
    });
    const ok = await confirmDialog({
      title: 'Importar copia de seguridad',
      message: `Se sustituirán TODOS los datos actuales por los de la copia (${lines.join(' · ')}). Antes se guarda una copia de lo actual por si quieres deshacerlo.`,
      confirmLabel: 'Importar', danger: true,
    });
    if (!ok) return;
    if (!storage.saveSnapshot(buildBackup())) {
      const go = await confirmDialog({ title: 'No se pudo guardar la copia previa', message: 'No hay espacio para guardar una copia de lo actual. ¿Importar de todas formas?', confirmLabel: 'Importar', danger: true });
      if (!go) return;
    }
    replaceAll({ meta: data.meta, profiles: data.profiles });
    toast('Copia importada');
    app.switched();
  };
  reader.readAsText(file);
}

function notesSection(profile) {
  const wrap = h('div', { class: 'stack' });
  const input = textArea({ rows: 3, placeholder: 'Escribe una nota (sensaciones, dudas para el fisio, objetivos…)', 'aria-label': 'Nueva nota', 'data-testid': 'note-input' });
  const list = h('div', { class: 'stack tight' });
  const draw = () => {
    clear(list);
    const sorted = [...profile.notes].sort((a, b) => b.createdAt - a.createdAt);
    if (!sorted.length) list.appendChild(h('p', { class: 'row-hint' }, 'Aún no hay notas.'));
    sorted.forEach((n) => list.appendChild(h('div', { class: 'note', 'data-testid': 'note' },
      h('div', { class: 'note-top' }, h('span', { class: 'row-hint' }, fmtDateWithYear(dateStr(new Date(n.createdAt)))),
        h('button', { class: 'icon-btn small', 'aria-label': 'Eliminar nota', onClick: async () => {
          if (!(await confirmDialog({ title: 'Eliminar nota', message: 'Esta nota se borrará.', confirmLabel: 'Eliminar', danger: true }))) return;
          profile.notes = profile.notes.filter((x) => x.id !== n.id); save(profile); draw();
        } }, icon('trash', 16))),
      h('p', null, n.text))));
  };
  wrap.append(input,
    h('button', { class: 'btn ghost block', 'data-testid': 'note-add', onClick: () => {
      const t = input.value.trim();
      if (!t) { toast('Escribe algo antes de guardar la nota.', { kind: 'error' }); return; }
      profile.notes.push({ id: `n${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, text: t.slice(0, 2000), createdAt: Date.now() });
      save(profile); input.value = ''; draw(); toast('Nota guardada');
    } }, icon('plus', 18), 'Guardar nota'),
    list);
  draw();
  return wrap;
}

function numberSetting(profile, key, label, hint, { min, max, step = 1, decimals = 0, unit = '' }) {
  const input = numInput({ value: fmtNum(profile.settings[key]), 'aria-label': label, inputmode: decimals ? 'decimal' : 'numeric', 'data-testid': `set-${key}` });
  const apply = (v) => { profile.settings[key] = v; save(profile); };
  const commit = () => {
    const n = parseNum(input.value);
    if (n === null || n < min || n > max) { input.value = fmtNum(profile.settings[key]); toast(`${label}: entre ${fmtNum(min)} y ${fmtNum(max)}${unit ? ' ' + unit : ''}.`, { kind: 'error' }); return; }
    apply(n); input.value = fmtNum(n);
  };
  input.addEventListener('change', commit);
  return h('div', { class: 'row-between' },
    h('div', null, h('div', { class: 'row-title' }, label), hint ? h('div', { class: 'row-hint' }, hint) : null),
    h('div', { class: 'num-set' }, input, unit ? h('span', null, unit) : null));
}

export function renderSettings(root) {
  const profile = activeProfile();
  const s = profile.settings;
  const screen = h('div', { class: 'screen' });
  screen.appendChild(tabHeader('Ajustes'));

  /* Perfil */
  const nameIn = textInput({ value: profile.name, maxlength: '30', 'aria-label': 'Nombre del perfil', 'data-testid': 'profile-name' });
  nameIn.addEventListener('change', () => {
    const v = nameIn.value.trim();
    if (!v) { nameIn.value = profile.name; toast('El nombre no puede estar vacío.', { kind: 'error' }); return; }
    profile.name = v.slice(0, 30); save(profile); app.refresh();
  });
  const swatches = h('div', { class: 'swatches' }, COLORS.map((c) => h('button', {
    class: ['swatch', c.id === profile.color && 'on'], style: { '--sw': c.hex }, 'aria-label': c.name, 'aria-pressed': c.id === profile.color ? 'true' : 'false',
    onClick: () => { profile.color = c.id; save(profile); applyAccent(profile); app.refresh(); },
  }, c.id === profile.color ? icon('check', 16) : null)));
  screen.appendChild(group('Perfil',
    h('div', { class: 'row-between' }, avatar(profile, 44), h('div', { class: 'grow' }, field('Nombre', nameIn))),
    h('div', null, h('div', { class: 'row-title' }, 'Color de acento'), swatches),
    h('div', { class: 'profile-list' }, profileList().map((p) => h('button', {
      class: ['profile-row', p.id === profile.id && 'on'], 'data-profile': p.id,
      onClick: () => { if (p.id !== profile.id) { setActiveProfile(p.id); app.switched(); } },
    }, avatar(p, 36), h('div', { class: 'grow' }, h('div', { class: 'row-title' }, p.name)), p.id === profile.id ? icon('check', 20) : null)))));

  /* Entrenamiento */
  screen.appendChild(group('Entrenamiento',
    numberSetting(profile, 'restDefault', 'Descanso por defecto', 'Para ejercicios nuevos', { min: 10, max: 600, unit: 's' }),
    numberSetting(profile, 'weightStep', 'Salto de peso', 'Para los botones − / + y la referencia', { min: 0.25, max: 25, decimals: 2, unit: 'kg' }),
    toggleRow('Sonido al acabar el descanso', null, s.sound, (v) => { s.sound = v; save(profile); }),
    toggleRow('Vibración al acabar el descanso', 'Solo en dispositivos compatibles', s.vibrate, (v) => { s.vibrate = v; save(profile); }),
    toggleRow('Mantener la pantalla encendida', 'Durante el entrenamiento, si el navegador lo permite', s.keepAwake, (v) => { s.keepAwake = v; save(profile); })));

  /* Molestias */
  const painExtra = h('div', { class: 'stack' });
  const drawPainExtra = () => {
    clear(painExtra);
    if (!s.painTracking) return;
    painExtra.appendChild(numberSetting(profile, 'painThreshold', 'Umbral de aviso', 'Dolor a partir del cual se muestra la advertencia', { min: 2, max: 10, unit: '/10' }));
    painExtra.appendChild(h('p', { class: 'fine' }, 'La app avisa también ante inflamación o si el dolor empeora respecto al inicio. Es una ayuda para registrar cómo respondes: no diagnostica ni sustituye a un profesional sanitario.'));
  };
  drawPainExtra();
  screen.appendChild(group('Molestias y rodilla',
    toggleRow('Registrar molestias', 'Indicador 0–10 antes, durante y después, con avisos', s.painTracking, (v) => { s.painTracking = v; save(profile); drawPainExtra(); }),
    painExtra));

  /* Notas */
  screen.appendChild(group('Notas personales', notesSection(profile)));

  /* Copia de seguridad */
  const last = state.meta.lastBackupAt;
  const fileInput = h('input', { type: 'file', accept: 'application/json,.json', hidden: true, 'data-testid': 'import-file', onChange: (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) importFlow(f); } });
  const snapshot = storage.loadSnapshot();
  screen.appendChild(group('Copia de seguridad',
    h('p', { class: 'muted' }, 'Tus datos viven solo en este dispositivo y navegador. Haz una copia de vez en cuando y guárdala en Archivos o iCloud. La copia incluye los dos perfiles; el CSV solo el perfil activo.'),
    h('div', { class: 'row-hint' }, last ? `Última copia: ${fmtDateWithYear(dateStr(new Date(last)))}` : 'Aún no has hecho ninguna copia.'),
    h('button', { class: 'btn primary block', 'data-testid': 'export-json', onClick: exportJSON }, icon('download', 18), 'Exportar copia de seguridad'),
    h('button', { class: 'btn ghost block', 'data-testid': 'export-csv', onClick: () => exportCSV(profile) }, icon('file', 18), 'Exportar historial (CSV)'),
    h('button', { class: 'btn ghost block', 'data-testid': 'import-btn', onClick: () => fileInput.click() }, icon('upload', 18), 'Importar copia'),
    fileInput,
    snapshot ? h('button', { class: 'link center', 'data-testid': 'undo-import', onClick: async () => {
      const ok = await confirmDialog({ title: 'Deshacer la última importación', message: 'Se restaurarán los datos que tenías justo antes de importar.', confirmLabel: 'Restaurar', danger: true });
      if (!ok) return;
      try { const d = parseBackup(JSON.stringify(snapshot)); replaceAll({ meta: d.meta, profiles: d.profiles }); toast('Datos anteriores restaurados'); app.switched(); } catch (e) { toast(e.message, { kind: 'error' }); }
    } }, 'Deshacer la última importación') : null,
    h('div', { class: 'storage-status', 'data-testid': 'storage-status' },
      storage.kind === 'localStorage'
        ? h('span', { class: 'chip ok mini' }, icon('check', 12), 'Guardado en este dispositivo')
        : h('span', { class: 'chip bad mini' }, icon('alert', 12), 'Almacenamiento bloqueado: los datos se perderán al cerrar'),
      storage.kind === 'localStorage' && storage.persistent === false ? h('span', { class: 'row-hint' }, 'El navegador podría limpiar datos si falta espacio; por eso conviene exportar copias.') : null)));

  /* Instalar */
  screen.appendChild(group('Instalar en el iPhone',
    h('ol', { class: 'steps' },
      h('li', null, 'Abre la dirección de la app en Safari.'),
      h('li', null, 'Pulsa el botón Compartir (el cuadrado con la flecha).'),
      h('li', null, 'Elige “Añadir a pantalla de inicio” y confirma.')),
    h('p', { class: 'fine' }, 'Se abrirá a pantalla completa, como una app, y funciona sin conexión. Instálala siempre desde el mismo navegador para conservar tus datos.')));

  /* Zona delicada */
  screen.appendChild(group('Zona delicada',
    h('button', { class: 'btn danger block', 'data-testid': 'reset-history', onClick: async () => {
      const ok = await confirmDialog({ title: `Borrar historial de ${profile.name}`, message: 'Se eliminarán todas sus sesiones, pesos y marcas. El plan y las notas se conservan. El otro perfil no se toca. No se puede deshacer: exporta una copia antes si lo dudas.', confirmLabel: 'Borrar historial', danger: true });
      if (!ok) return;
      resetProfileHistory(profile); toast('Historial borrado'); app.refresh();
    } }, icon('trash', 18), `Borrar historial de ${profile.name}`)));

  screen.appendChild(h('p', { class: 'fine center about' }, 'Entreno · versión 1.0. Esta app registra tus entrenamientos; no sustituye el consejo de un profesional sanitario.'));
  root.appendChild(screen);
}
