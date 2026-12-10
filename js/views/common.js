/* Piezas compartidas por varias vistas. */

import { h, fmtNum, fmtDateShort, fmtDateWithYear } from '../util.js';
import { icon } from '../icons.js';
import { activeProfile, profileList, setActiveProfile, state } from '../store.js';
import { openSheet } from '../ui.js';
import { app } from '../app.js';
import { COLORS } from '../seed.js';

export const colorOf = (id) => COLORS.find((c) => c.id === id) || COLORS[0];

export function applyAccent(profile) {
  const c = colorOf(profile.color);
  const root = document.documentElement;
  root.style.setProperty('--accent', c.hex);
  root.style.setProperty('--accent-rgb', c.rgb.replace(/ /g, ','));
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', '#0e0f11');
}

export function avatar(profile, size = 36) {
  const c = colorOf(profile.color);
  return h('span', { class: 'avatar', style: { width: `${size}px`, height: `${size}px`, '--av': c.hex, fontSize: `${Math.round(size * 0.42)}px` } },
    (profile.name || '?').trim().charAt(0).toUpperCase());
}

/** Cabecera de las pantallas principales con selector de perfil. */
export function tabHeader(title, subtitle) {
  const p = activeProfile();
  return h('header', { class: 'top' },
    h('div', { class: 'top-text' },
      subtitle ? h('div', { class: 'top-sub' }, subtitle) : null,
      h('h1', null, title)),
    h('button', { class: 'profile-chip', 'aria-label': `Perfil activo: ${p.name}. Cambiar de perfil`, 'data-testid': 'profile-chip', onClick: openProfileSwitcher },
      avatar(p, 28), h('span', null, p.name), icon('swap', 16)));
}

export function backHeader(title, { right, onBack, subtitle } = {}) {
  return h('header', { class: 'top back' },
    h('button', { class: 'icon-btn', 'aria-label': 'Volver', 'data-testid': 'back', onClick: onBack || (() => app.back()) }, icon('back', 22)),
    h('div', { class: 'top-text center' }, subtitle ? h('div', { class: 'top-sub' }, subtitle) : null, h('h1', null, title)),
    h('div', { class: 'top-right' }, right || null));
}

export function openProfileSwitcher() {
  openSheet({
    title: '¿Quién entrena?',
    build: (close) => h('div', { class: 'stack' },
      h('div', { class: 'profile-list' }, profileList().map((p) => {
        const active = p.id === state.meta.activeProfileId;
        return h('button', {
          class: ['profile-row', active && 'on'],
          'data-profile': p.id,
          onClick: () => {
            if (!active) { setActiveProfile(p.id); app.switched(); }
            close();
          },
        }, avatar(p, 44),
          h('div', { class: 'grow' },
            h('div', { class: 'row-title' }, p.name),
            h('div', { class: 'row-hint' }, `${p.sessions.filter((s) => s.status === 'completed').length} sesiones registradas`)),
          active ? icon('check', 20) : null);
      })),
      h('p', { class: 'fine' }, 'Cada perfil tiene su propio plan, pesos, historial y notas. Nada se comparte entre perfiles.')),
  });
}

export function chip(text, kind = '', iconName) {
  return h('span', { class: ['chip', kind] }, iconName ? icon(iconName, 14) : null, text);
}

export function pendingBadge() {
  return h('span', { class: 'chip warn', title: 'Pendiente de validar con tu fisioterapeuta o traumatólogo' }, icon('shield', 13), 'Pendiente de validar');
}

export function weightText(w, reps) {
  return `${fmtNum(w)} kg × ${reps}`;
}

export function setsSummary(sets) {
  return sets.map((x) => `${fmtNum(x.weight)}×${x.reps}`).join(' · ');
}

export function dateLabel(date, withYear = false) {
  return withYear ? fmtDateWithYear(date) : fmtDateShort(date);
}
