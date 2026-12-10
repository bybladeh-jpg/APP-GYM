/* Cronómetro de descanso. Guarda la hora de fin (no un contador), así sigue bien aunque la pantalla se bloquee. */

import { ui } from './store.js';

let audioCtx = null;
const listeners = new Set();
let tick = null;

export const onRestChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = () => listeners.forEach((fn) => fn(ui.rest));

export function remainingSec() {
  return ui.rest ? Math.max(0, Math.ceil((ui.rest.endsAt - Date.now()) / 1000)) : 0;
}

function ensureAudio() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!audioCtx) audioCtx = new AC();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    return audioCtx;
  } catch {
    return null;
  }
}

/** Debe llamarse dentro de un gesto del usuario para que iOS permita el sonido después. */
export function unlockAudio() { ensureAudio(); }

function beep(settings) {
  if (settings.sound) {
    const ctx = ensureAudio();
    if (ctx) {
      [0, 0.22, 0.44].forEach((t, i) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'sine';
        o.frequency.value = i === 2 ? 1046 : 784;
        g.gain.setValueAtTime(0.0001, ctx.currentTime + t);
        g.gain.exponentialRampToValueAtTime(0.35, ctx.currentTime + t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + 0.18);
        o.connect(g).connect(ctx.destination);
        o.start(ctx.currentTime + t);
        o.stop(ctx.currentTime + t + 0.2);
      });
    }
  }
  try { if (settings.vibrate && navigator.vibrate) navigator.vibrate([200, 100, 200]); } catch { /* sin soporte */ }
}

export function startRest(seconds, sessionId, settings) {
  const total = Math.max(5, Math.round(seconds));
  ui.rest = { sessionId, total, endsAt: Date.now() + total * 1000, finished: false, settings };
  unlockAudio();
  run();
  emit();
}

export function adjustRest(delta) {
  if (!ui.rest) return;
  ui.rest.endsAt = Math.max(Date.now() + 1000, ui.rest.endsAt + delta * 1000);
  ui.rest.total = Math.max(5, ui.rest.total + delta);
  ui.rest.finished = false;
  run();
  emit();
}

export function stopRest() {
  ui.rest = null;
  clearInterval(tick);
  tick = null;
  emit();
}

function run() {
  clearInterval(tick);
  tick = setInterval(() => {
    if (!ui.rest) return stopRest();
    if (!ui.rest.finished && Date.now() >= ui.rest.endsAt) {
      ui.rest.finished = true;
      beep(ui.rest.settings || { sound: true, vibrate: true });
    }
    // Si terminó hace más de 20 s se retira sola
    if (ui.rest && ui.rest.finished && Date.now() - ui.rest.endsAt > 20000) return stopRest();
    emit();
  }, 250);
}

/* Mantener la pantalla encendida durante el entrenamiento (si el navegador lo permite). */
let wakeLock = null;
export async function keepAwake(on) {
  try {
    if (on && 'wakeLock' in navigator) {
      if (!wakeLock) {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLock.addEventListener('release', () => { wakeLock = null; });
      }
    } else if (wakeLock) {
      await wakeLock.release();
      wakeLock = null;
    }
  } catch { /* no disponible */ }
}
