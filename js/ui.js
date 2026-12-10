/* Componentes reutilizables: toasts, hojas inferiores, diálogos, formularios y gráficas SVG. */

import { h, s, clear, fmtNum, clamp, round } from './util.js';
import { icon } from './icons.js';

/* ---------- Toasts ---------- */

export function toast(message, { action, onAction, ms = 3400, kind = '' } = {}) {
  const host = document.getElementById('toasts');
  if (!host) return;
  const el = h('div', { class: ['toast', kind], role: 'status' },
    h('span', null, message),
    action ? h('button', { class: 'toast-action', onClick: () => { onAction && onAction(); remove(); } }, action) : null);
  host.appendChild(el);
  let timer = setTimeout(remove, ms);
  function remove() {
    clearTimeout(timer);
    el.classList.add('out');
    setTimeout(() => el.remove(), 220);
  }
  return remove;
}

/* ---------- Hojas inferiores y diálogos ---------- */

let openCount = 0;

/**
 * Abre una hoja desde abajo. `build(close)` devuelve el contenido.
 * Devuelve { close, el }.
 */
export function openSheet({ title, build, onClose, tall = false, center = false }) {
  const host = document.getElementById('overlay');
  const backdrop = h('div', { class: 'backdrop' });
  const sheet = h('div', { class: ['sheet', tall && 'tall', center && 'center'], role: 'dialog', 'aria-modal': 'true', 'aria-label': title || 'Diálogo' });
  const body = h('div', { class: 'sheet-body' });
  let closed = false;

  const close = (result) => {
    if (closed) return;
    closed = true;
    openCount--;
    if (openCount <= 0) { openCount = 0; document.body.classList.remove('has-sheet'); }
    document.removeEventListener('keydown', onKey);
    backdrop.classList.add('out');
    sheet.classList.add('out');
    setTimeout(() => { backdrop.remove(); sheet.remove(); }, 200);
    if (onClose) onClose(result);
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };

  backdrop.addEventListener('click', () => close());
  document.addEventListener('keydown', onKey);

  sheet.appendChild(h('div', { class: 'sheet-grip' }));
  if (title) {
    sheet.appendChild(h('div', { class: 'sheet-head' },
      h('h2', null, title),
      h('button', { class: 'icon-btn', 'aria-label': 'Cerrar', onClick: () => close() }, icon('x', 20))));
  }
  sheet.appendChild(body);
  host.appendChild(backdrop);
  host.appendChild(sheet);
  openCount++;
  document.body.classList.add('has-sheet');

  const content = build(close);
  if (content) body.appendChild(content);
  requestAnimationFrame(() => { backdrop.classList.add('in'); sheet.classList.add('in'); });
  return { close, el: sheet };
}

export function confirmDialog({ title, message, confirmLabel = 'Aceptar', cancelLabel = 'Cancelar', danger = false }) {
  return new Promise((resolve) => {
    let answer = false;
    openSheet({
      title,
      center: true,
      onClose: () => resolve(answer),
      build: (close) => h('div', { class: 'stack' },
        message ? h('p', { class: 'muted' }, message) : null,
        h('div', { class: 'btn-row' },
          h('button', { class: 'btn ghost', onClick: () => close() }, cancelLabel),
          h('button', { class: ['btn', danger ? 'danger' : 'primary'], 'data-confirm': '1', onClick: () => { answer = true; close(); } }, confirmLabel))),
    });
  });
}

export function menuSheet(title, items) {
  return openSheet({
    title,
    build: (close) => h('div', { class: 'menu' }, items.filter(Boolean).map((it) =>
      h('button', {
        class: ['menu-item', it.danger && 'danger'],
        disabled: it.disabled,
        onClick: () => { close(); it.onClick && setTimeout(it.onClick, 210); },
      }, it.icon ? icon(it.icon, 20) : null, h('span', null, it.label), it.hint ? h('small', null, it.hint) : null))),
  });
}

/* ---------- Formularios ---------- */

export function field(label, control, hint) {
  return h('label', { class: 'field' },
    h('span', { class: 'field-label' }, label),
    control,
    hint ? h('span', { class: 'field-hint' }, hint) : null);
}

export function textInput(props = {}) {
  return h('input', { class: 'input', type: 'text', autocomplete: 'off', autocapitalize: 'sentences', ...props });
}

export function numInput(props = {}) {
  return h('input', { class: 'input', type: 'text', inputmode: 'decimal', autocomplete: 'off', ...props });
}

export function textArea(props = {}) {
  return h('textarea', { class: 'input textarea', rows: 3, ...props });
}

export function segmented(options, value, onChange, { label } = {}) {
  const wrap = h('div', { class: 'segmented', role: 'tablist', 'aria-label': label || '' });
  const btns = options.map((o) => {
    const b = h('button', {
      role: 'tab',
      class: o.value === value ? 'on' : '',
      'aria-selected': o.value === value ? 'true' : 'false',
      'data-value': o.value,
      onClick: () => {
        btns.forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', x === b ? 'true' : 'false'); });
        onChange(o.value);
      },
    }, o.label);
    return b;
  });
  btns.forEach((b) => wrap.appendChild(b));
  return wrap;
}

export function toggle(checked, onChange, label) {
  const b = h('button', {
    class: ['switch', checked && 'on'],
    role: 'switch',
    'aria-checked': checked ? 'true' : 'false',
    'aria-label': label || '',
    onClick: () => {
      const on = !b.classList.contains('on');
      b.classList.toggle('on', on);
      b.setAttribute('aria-checked', on ? 'true' : 'false');
      onChange(on);
    },
  }, h('span', { class: 'knob' }));
  return b;
}

export function toggleRow(label, hint, checked, onChange) {
  return h('div', { class: 'row-between toggle-row' },
    h('div', null, h('div', { class: 'row-title' }, label), hint ? h('div', { class: 'row-hint' }, hint) : null),
    toggle(checked, onChange, label));
}

/** Escala de dolor de 0 a 10. */
export function painPicker(value, onChange, { label } = {}) {
  const wrap = h('div', { class: 'pain-picker', role: 'radiogroup', 'aria-label': label || 'Dolor de 0 a 10' });
  const btns = [];
  for (let i = 0; i <= 10; i++) {
    const b = h('button', {
      class: ['pain-dot', `p${i}`, value === i && 'on'],
      role: 'radio',
      'aria-checked': value === i ? 'true' : 'false',
      'aria-label': `${i}`,
      'data-pain': i,
      onClick: () => {
        const next = b.classList.contains('on') ? null : i; // pulsar de nuevo borra el valor
        btns.forEach((x) => { const on = x === b && next !== null; x.classList.toggle('on', on); x.setAttribute('aria-checked', on ? 'true' : 'false'); });
        onChange(next);
      },
    }, String(i));
    btns.push(b);
    wrap.appendChild(b);
  }
  return wrap;
}

export function emptyState(iconName, title, text, action) {
  return h('div', { class: 'empty' },
    h('div', { class: 'empty-icon' }, icon(iconName, 28)),
    h('h3', null, title),
    text ? h('p', { class: 'muted' }, text) : null,
    action || null);
}

export function sectionTitle(text, right) {
  return h('div', { class: 'section-title' }, h('h2', null, text), right || null);
}

/* ---------- Gráficas SVG ---------- */

function niceBounds(min, max) {
  if (min === max) {
    const pad = Math.max(1, Math.abs(min) * 0.1);
    return { lo: Math.max(0, min - pad), hi: max + pad };
  }
  const span = max - min;
  const raw = span / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  const stepN = norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10;
  const step = stepN * mag;
  return { lo: Math.max(0, Math.floor(min / step) * step), hi: Math.ceil(max / step) * step, step };
}

/**
 * Gráfica de líneas. points: [{ label, value, sub }]. Al tocar un punto se muestra su valor.
 */
export function lineChart(points, { unit = '', height = 190, decimals = 2, highlightMax = true } = {}) {
  const W = 340;
  const H = height;
  const pad = { l: 38, r: 14, t: 14, b: 26 };
  const wrap = h('div', { class: 'chart' });
  const readout = h('div', { class: 'chart-readout' });
  wrap.appendChild(readout);
  if (!points.length) return wrap;

  const vals = points.map((p) => p.value);
  const { lo, hi, step } = niceBounds(Math.min(...vals), Math.max(...vals));
  const x = (i) => (points.length === 1 ? (pad.l + (W - pad.r)) / 2 : pad.l + (i * (W - pad.l - pad.r)) / (points.length - 1));
  const y = (v) => pad.t + (1 - (v - lo) / (hi - lo || 1)) * (H - pad.t - pad.b);

  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart-svg', role: 'img', 'aria-label': 'Gráfica de evolución' });
  const ticks = [];
  const st = step || (hi - lo) / 4;
  for (let v = lo; v <= hi + 1e-9; v += st) ticks.push(v);
  for (const v of ticks) {
    svg.appendChild(s('line', { x1: pad.l, x2: W - pad.r, y1: y(v), y2: y(v), class: 'grid' }));
    svg.appendChild(s('text', { x: pad.l - 6, y: y(v) + 4, class: 'axis', 'text-anchor': 'end' }, fmtNum(v, 1)));
  }
  const idxLabels = points.length <= 5 ? points.map((_, i) => i) : [0, Math.floor((points.length - 1) / 2), points.length - 1];
  for (const i of idxLabels) {
    svg.appendChild(s('text', { x: x(i), y: H - 7, class: 'axis', 'text-anchor': i === 0 && points.length > 1 ? 'start' : i === points.length - 1 && points.length > 1 ? 'end' : 'middle' }, points[i].label));
  }
  if (points.length > 1) {
    const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.value).toFixed(1)}`).join(' ');
    svg.appendChild(s('path', { d: `${d} L${x(points.length - 1).toFixed(1)} ${H - pad.b} L${x(0).toFixed(1)} ${H - pad.b} Z`, class: 'area' }));
    svg.appendChild(s('path', { d, class: 'line' }));
  }
  const maxV = Math.max(...vals);
  const dots = points.map((p, i) => {
    const c = s('circle', { cx: x(i), cy: y(p.value), r: highlightMax && p.value === maxV ? 5 : 3.6, class: ['dot', highlightMax && p.value === maxV && 'best'] });
    svg.appendChild(c);
    return c;
  });
  const hit = s('rect', { x: 0, y: 0, width: W, height: H, fill: 'transparent' });
  svg.appendChild(hit);

  function select(i) {
    dots.forEach((d, k) => d.classList.toggle('sel', k === i));
    const p = points[i];
    clear(readout);
    readout.appendChild(h('strong', null, `${fmtNum(p.value, decimals)}${unit ? ' ' + unit : ''}`));
    readout.appendChild(h('span', null, p.sub || p.label));
  }
  const pick = (ev) => {
    const r = svg.getBoundingClientRect();
    const px = ((ev.clientX - r.left) / r.width) * W;
    let best = 0;
    points.forEach((_, i) => { if (Math.abs(x(i) - px) < Math.abs(x(best) - px)) best = i; });
    select(best);
  };
  svg.addEventListener('pointerdown', pick);
  svg.addEventListener('pointermove', (e) => { if (e.buttons || e.pointerType === 'touch') pick(e); });
  select(points.length - 1);
  wrap.appendChild(svg);
  return wrap;
}

/** Gráfica de barras. buckets: [{ label, value }]. */
export function barChart(buckets, { unit = '', height = 170, decimals = 0 } = {}) {
  const W = 340;
  const H = height;
  const pad = { l: 8, r: 8, t: 20, b: 24 };
  const wrap = h('div', { class: 'chart' });
  const max = Math.max(1, ...buckets.map((b) => b.value));
  const n = buckets.length;
  const slot = (W - pad.l - pad.r) / n;
  const bw = Math.min(30, slot * 0.62);
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart-svg', role: 'img', 'aria-label': 'Gráfica de barras' });
  svg.appendChild(s('line', { x1: pad.l, x2: W - pad.r, y1: H - pad.b, y2: H - pad.b, class: 'grid' }));
  buckets.forEach((b, i) => {
    const cx = pad.l + slot * i + slot / 2;
    const bh = b.value > 0 ? Math.max(3, (b.value / max) * (H - pad.t - pad.b)) : 0;
    const last = i === n - 1;
    if (b.value > 0) {
      svg.appendChild(s('rect', { x: cx - bw / 2, y: H - pad.b - bh, width: bw, height: bh, rx: 5, class: ['bar', last && 'cur'] }));
      svg.appendChild(s('text', { x: cx, y: H - pad.b - bh - 5, class: 'bar-val', 'text-anchor': 'middle' }, fmtNum(round(b.value, decimals), decimals)));
    } else {
      svg.appendChild(s('rect', { x: cx - bw / 2, y: H - pad.b - 2, width: bw, height: 2, rx: 1, class: 'bar zero' }));
    }
    if (n <= 8 || i % 2 === (n - 1) % 2) {
      svg.appendChild(s('text', { x: cx, y: H - 7, class: ['axis', last && 'cur'], 'text-anchor': 'middle' }, b.label));
    }
  });
  wrap.appendChild(svg);
  if (unit) wrap.appendChild(h('div', { class: 'chart-unit' }, unit));
  return wrap;
}

/** Serie de dolor: tres líneas finas (antes/durante/después) sobre escala fija 0–10. */
export function painChart(series) {
  const W = 340; const H = 170;
  const pad = { l: 28, r: 12, t: 12, b: 24 };
  const wrap = h('div', { class: 'chart' });
  const n = series.length;
  const x = (i) => (n === 1 ? (pad.l + W - pad.r) / 2 : pad.l + (i * (W - pad.l - pad.r)) / (n - 1));
  const y = (v) => pad.t + (1 - v / 10) * (H - pad.t - pad.b);
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart-svg', role: 'img', 'aria-label': 'Evolución del dolor' });
  for (const v of [0, 5, 10]) {
    svg.appendChild(s('line', { x1: pad.l, x2: W - pad.r, y1: y(v), y2: y(v), class: 'grid' }));
    svg.appendChild(s('text', { x: pad.l - 6, y: y(v) + 4, class: 'axis', 'text-anchor': 'end' }, String(v)));
  }
  const keys = [['before', 'Antes'], ['during', 'Durante'], ['after', 'Después']];
  keys.forEach(([k], ki) => {
    const pts = series.map((p, i) => ({ i, v: p[k] })).filter((p) => typeof p.v === 'number');
    if (pts.length > 1) svg.appendChild(s('path', { d: pts.map((p, j) => `${j ? 'L' : 'M'}${x(p.i).toFixed(1)} ${y(p.v).toFixed(1)}`).join(' '), class: `pline k${ki}` }));
    pts.forEach((p) => svg.appendChild(s('circle', { cx: x(p.i), cy: y(p.v), r: 3.2, class: `pdot k${ki}` })));
  });
  series.forEach((p, i) => {
    if (p.swelling) svg.appendChild(s('text', { x: x(i), y: pad.t + 2, class: 'swell', 'text-anchor': 'middle' }, '!'));
  });
  if (n) {
    svg.appendChild(s('text', { x: x(0), y: H - 7, class: 'axis', 'text-anchor': n > 1 ? 'start' : 'middle' }, series[0].label));
    if (n > 1) svg.appendChild(s('text', { x: x(n - 1), y: H - 7, class: 'axis', 'text-anchor': 'end' }, series[n - 1].label));
  }
  wrap.appendChild(svg);
  wrap.appendChild(h('div', { class: 'legend' }, keys.map(([, name], ki) => h('span', { class: `lg k${ki}` }, name))));
  return wrap;
}

export { clamp };
