/* Utilidades generales: DOM, fechas (siempre en hora local), números e ids.
   Sin dependencias. */

const SVG_NS = 'http://www.w3.org/2000/svg';
const BOOL_PROPS = new Set(['checked', 'disabled', 'selected', 'readOnly', 'multiple', 'autofocus', 'required']);

/* ---------- DOM ---------- */

function setProps(el, props, isSvg) {
  let deferredValue;
  for (const key in props) {
    const v = props[key];
    if (v === undefined || v === null || v === false) continue;
    if (key === 'class' || key === 'className') {
      el.setAttribute('class', Array.isArray(v) ? v.filter(Boolean).join(' ') : v);
    } else if (key === 'style') {
      if (typeof v === 'string') el.setAttribute('style', v);
      else for (const k in v) (k.startsWith('--') ? el.style.setProperty(k, v[k]) : (el.style[k] = v[k]));
    } else if (key === 'dataset') {
      Object.assign(el.dataset, v);
    } else if (key.startsWith('on') && typeof v === 'function') {
      el.addEventListener(key.slice(2).toLowerCase(), v);
    } else if (key === 'value' && !isSvg) {
      deferredValue = v; // se asigna después de crear los hijos (necesario en <select>)
    } else if (!isSvg && BOOL_PROPS.has(key)) {
      el[key] = true;
    } else {
      el.setAttribute(key, v === true ? '' : String(v));
    }
  }
  return deferredValue;
}

function appendChildren(el, children) {
  for (const child of children) {
    if (child === null || child === undefined || child === false || child === true) continue;
    if (Array.isArray(child)) appendChildren(el, child);
    else if (child instanceof Node) el.appendChild(child);
    else el.appendChild(document.createTextNode(String(child)));
  }
}

/** Crea un elemento HTML. Los textos siempre se insertan como texto (nunca como HTML). */
export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  if (tag === 'button' && !(props && props.type)) el.type = 'button';
  const dv = props ? setProps(el, props, false) : undefined;
  appendChildren(el, children);
  if (dv !== undefined) el.value = dv;
  return el;
}

/** Crea un elemento SVG. */
export function s(tag, props, ...children) {
  const el = document.createElementNS(SVG_NS, tag);
  if (props) setProps(el, props, true);
  appendChildren(el, children);
  return el;
}

export function clear(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
  return el;
}

/* ---------- Números ---------- */

export const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
export const sum = (arr, fn = (x) => x) => arr.reduce((a, x) => a + fn(x), 0);
export const round = (n, dec = 2) => Math.round(n * 10 ** dec) / 10 ** dec;

/** 37.5 -> "37,5". */
export function fmtNum(n, maxDec = 2) {
  if (n === null || n === undefined || Number.isNaN(n)) return '–';
  return String(round(n, maxDec)).replace('.', ',');
}

/** Acepta "37,5" o "37.5". Devuelve null si no es un número válido (no negativo). */
export function parseNum(v) {
  if (v === null || v === undefined) return null;
  const t = String(v).trim().replace(',', '.');
  if (!/^\d+(\.\d*)?$/.test(t)) return null;
  const n = parseFloat(t);
  return Number.isFinite(n) ? n : null;
}

export const fmtKg = (n) => `${fmtNum(n)} kg`;

export function fmtDuration(sec) {
  sec = Math.max(0, Math.floor(sec));
  const hh = Math.floor(sec / 3600);
  const mm = Math.floor((sec % 3600) / 60);
  const ss = sec % 60;
  const p = (x) => String(x).padStart(2, '0');
  return hh ? `${hh}:${p(mm)}:${p(ss)}` : `${p(mm)}:${p(ss)}`;
}

export function fmtMinutes(sec) {
  const m = Math.round(sec / 60);
  if (m < 60) return `${m} min`;
  const hh = Math.floor(m / 60);
  const mm = m % 60;
  return mm ? `${hh} h ${String(mm).padStart(2, '0')} min` : `${hh} h`;
}

export const plural = (n, one, many) => (n === 1 ? one : many);

/** 12480 -> "12.480" */
export function fmtInt(n) {
  return Math.round(n).toLocaleString('es-ES');
}

/* ---------- Fechas (cadenas YYYY-MM-DD en hora local) ---------- */

export const WEEKDAYS_LONG = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
export const WEEKDAYS_SHORT = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
export const WEEKDAYS_INITIAL = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
export const MONTHS_LONG = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
export const MONTHS_SHORT = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

const pad2 = (n) => String(n).padStart(2, '0');

export function dateStr(d = new Date()) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}
export const todayStr = () => dateStr(new Date());

export function parseDate(str) {
  const [y, m, d] = str.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(str, n) {
  const d = parseDate(str);
  d.setDate(d.getDate() + n);
  return dateStr(d);
}

export function daysBetween(a, b) {
  return Math.round((parseDate(b) - parseDate(a)) / 86400000);
}

/** 1 = lunes … 7 = domingo */
export function isoWeekday(str) {
  return ((parseDate(str).getDay() + 6) % 7) + 1;
}

export function mondayOf(str) {
  return addDays(str, -(isoWeekday(str) - 1));
}

export function addMonths(ym, n) {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
}

export const monthOf = (str) => str.slice(0, 7);

export function fmtDateShort(str) {
  const d = parseDate(str);
  return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`;
}

export function fmtDateLong(str) {
  const d = parseDate(str);
  return `${WEEKDAYS_SHORT[isoWeekday(str) - 1]} ${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`;
}

export function fmtDateFull(str) {
  const d = parseDate(str);
  return `${WEEKDAYS_LONG[isoWeekday(str) - 1]} ${d.getDate()} de ${MONTHS_LONG[d.getMonth()].toLowerCase()}`;
}

export function fmtDateWithYear(str) {
  const d = parseDate(str);
  return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}`;
}

/* ---------- Texto e ids ---------- */

export const cap = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);

export function slugify(t) {
  return String(t)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function uid(prefix = '') {
  let r;
  try {
    r = crypto.randomUUID().replace(/-/g, '').slice(0, 12);
  } catch {
    r = (Math.random().toString(36).slice(2, 10) + Date.now().toString(36)).slice(0, 12);
  }
  return prefix + r;
}

export function clone(obj) {
  return typeof structuredClone === 'function' ? structuredClone(obj) : JSON.parse(JSON.stringify(obj));
}

/** Descarga un Blob como archivo. */
export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
