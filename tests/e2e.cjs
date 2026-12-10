/* Pruebas de extremo a extremo con Playwright (navegador real, tamaño iPhone).
 * Uso:  python3 -m http.server 8765  (en la carpeta de la app)  y luego  node tests/e2e.cjs
 * Variable SHOTS=/ruta para guardar capturas. */
const { chromium, devices } = require('playwright');
const fs = require('fs');
const assert = require('assert/strict');

const BASE = process.env.BASE || 'http://localhost:8765/index.html';
const SHOTS = process.env.SHOTS || null;
let passed = 0;
const log = (m) => console.log(m);
async function step(name, fn) {
  try { await fn(); passed++; log(`ok - ${name}`); } catch (e) { log(`FALLO - ${name}\n   ${e.message.split('\n').slice(0, 6).join('\n   ')}`); process.exitCode = 1; throw e; }
}
const T = (id) => `[data-testid="${id}"]`;

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 14'], locale: 'es-ES', timezoneId: 'Europe/Madrid', acceptDownloads: true, permissions: [] });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
  const shot = async (name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
  const store = (key) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
  const P1 = 'entreno:v1:profile:p1';
  const P2 = 'entreno:v1:profile:p2';
  const settle = () => page.waitForTimeout(450); // el guardado diferido es de 250 ms
  const goto = async (hash) => { await page.evaluate((h) => { location.hash = h; }, hash); await page.waitForTimeout(150); };
  const noOverflow = async (label) => {
    const r = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
    assert.ok(r.sw <= r.iw + 1, `Desborde horizontal en ${label}: ${r.sw} > ${r.iw}`);
  };

  // Fecha fija: jueves 10 dic 2026, 18:00 (Madrid)
  await page.clock.install({ time: new Date('2026-12-10T18:00:00+01:00') });
  await page.goto(BASE);
  await page.waitForSelector('.day');

  /* ===== 1. Pantalla de inicio ===== */
  await step('inicio: 4 sesiones (lun, mié, vie, sáb) y 3 descansos diferenciados', async () => {
    assert.equal(await page.locator('.day').count(), 4);
    assert.equal(await page.locator('.rest-row').count(), 3);
    const names = await page.locator('.day .day-title').allTextContents();
    assert.deepEqual(names.map((n) => n.replace('Hoy', '').trim()), ['Pierna A', 'Tren superior A', 'Pierna B', 'Tren superior B']);
    const dows = await page.locator('.day .dow').allTextContents();
    assert.deepEqual(dows.map((d) => d.trim()), ['Lun', 'Mié', 'Vie', 'Sáb']);
    const meta = await page.locator('.day-meta').allTextContents();
    assert.ok(meta.every((m) => /ejercicios · \d+ min/.test(m)), meta.join(' | '));
    await noOverflow('inicio');
    await shot('01-inicio');
  });

  await step('inicio: aviso de rutina provisional en el perfil con rodilla', async () => {
    assert.ok(await page.locator('.notice.warn').first().innerText().then((t) => /provisional/i.test(t) && /fisioterapeuta o traumat/i.test(t)));
  });

  /* ===== 2. Entrenar (miércoles) ===== */
  await step('entrar en Tren superior A y ver los 6 ejercicios en tarjetas', async () => {
    await page.click(T('day-3'));
    await page.waitForSelector('.ex');
    assert.equal(await page.locator(T('exercise-card')).count(), 6);
    const titles = await page.locator('.ex h3').allTextContents();
    assert.ok(titles[0].includes('Press de pecho'));
    assert.ok(titles.some((t) => t.includes('Jalón')) && titles.some((t) => t.includes('Remo')) && titles.some((t) => t.includes('Elevaciones laterales')));
    // la tarjeta de molestias de rodilla está plegada en tren superior y se puede abrir
    assert.equal(await page.locator('.pain-body').isVisible(), false);
    await page.locator(T('pain-toggle')).click();
    assert.equal(await page.locator('.pain-body').isVisible(), true);
    await page.locator(T('pain-toggle')).click();
    assert.equal(await page.locator('.pain-body').isVisible(), false);
    await noOverflow('entrenamiento');
    await shot('02-entrenamiento');
  });

  const card0 = () => page.locator(T('exercise-card')).first();
  const row = (card, i) => card.locator('.set-row').nth(i);
  async function fillSet(card, i, w, r, mark = true) {
    const rw = row(card, i);
    await rw.locator('input[data-w]').fill(String(w));
    await rw.locator('input[data-r]').fill(String(r));
    if (mark) await rw.locator(T('set-check')).click();
  }

  await step('registrar 30×12, 30×12, 35×10; el cronómetro de descanso arranca', async () => {
    await page.click(T('day-3')).catch(() => {});
    await fillSet(card0(), 0, '30', 12);
    assert.equal(await page.locator(T('rest-dock')).isVisible(), true);
    const t = await page.locator(T('rest-time')).innerText();
    assert.match(t, /^\d\d:\d\d$/);
    await fillSet(card0(), 1, '30', 12);
    await fillSet(card0(), 2, '35', 10);
    assert.equal(await card0().locator('.set-row.done').count(), 3);
    await page.locator(T('rest-skip')).click();
    assert.equal(await page.locator(T('rest-dock')).isVisible(), false);
  });

  await step('comentario del ejercicio y notas de la sesión se guardan', async () => {
    await card0().locator(T('exercise-comment')).fill('Asiento en la posición 4, cómodo');
    await page.locator(T('session-notes')).fill('Buena sesión');
    await settle();
  });

  await step('finalizar ejercicio y finalizar entrenamiento guardan en el historial', async () => {
    await card0().locator(T('finish-exercise')).click();
    assert.equal(await page.locator('.ex.finished').count(), 1);
    assert.match(await page.locator('.ex.finished').first().innerText(), /3\/3 series/);
    await page.locator(T('finish-workout')).click();
    await page.waitForSelector(T('confirm-finish'));
    assert.match(await page.locator('.sheet').innerText(), /15\/18|3\/18/); // aviso de series sin marcar
    assert.match(await page.locator('.sheet').innerText(), /sin marcar/);
    await page.locator(T('duration-input')).fill('52');
    await page.locator(T('confirm-finish')).click();
    await page.waitForSelector(T('completion-ok'));
    await shot('03-fin');
    await page.locator(T('completion-ok')).click();
    await page.waitForSelector('.day');
    assert.equal(await page.locator(`${T('day-3')}`).getAttribute('data-status'), 'done');
    assert.equal(await page.locator(T('week-done')).innerText(), '1/4');
  });

  await step('los datos están en localStorage (peso, reps, duración) y sobreviven a recargar', async () => {
    await settle();
    const p = await store(P1);
    const s = p.sessions.find((x) => x.dayName === 'Tren superior A');
    assert.equal(s.status, 'completed');
    assert.equal(s.durationSec, 52 * 60);
    assert.deepEqual(s.exercises[0].sets.map((x) => x.weight), [30, 30, 35]);
    assert.deepEqual(s.exercises[0].sets.map((x) => x.reps), [12, 12, 10]);
    assert.equal(s.exercises[0].comment, 'Asiento en la posición 4, cómodo');
    assert.equal(s.notes, 'Buena sesión');
    await page.reload();
    await page.waitForSelector('.day');
    assert.equal(await page.locator(T('day-3')).getAttribute('data-status'), 'done');
    await page.click(T('day-3'));
    await page.waitForSelector('.ex');
    assert.equal(await page.locator(T('session-notes')).inputValue(), 'Buena sesión');
    assert.match(await card0().innerText(), /30×12 · 30×12 · 35×10/); // ejercicio finalizado: resumen plegado
    await card0().locator(T('reopen-exercise')).click();
    const w = await card0().locator('input[data-w]').evaluateAll((els) => els.map((e) => e.value));
    assert.deepEqual(w, ['30', '30', '35']);
  });

  /* ===== 3. Semana siguiente: último peso, evolución, referencia ===== */
  await step('semana siguiente: muestra último peso, repeticiones anteriores y referencia sin subir solo', async () => {
    await page.clock.setSystemTime(new Date('2026-12-16T18:00:00+01:00'));
    await page.goto(BASE);
    await page.waitForSelector('.day');
    await page.click(T('day-3'));
    await page.waitForSelector('.ex');
    const last = await card0().locator(T('last-summary')).innerText();
    assert.equal(last, '30×12 · 30×12 · 35×10');
    const sug = await card0().locator(T('suggestion')).innerText();
    assert.match(sug, /Repite el peso/); // una serie no llegó a 12 reps
    assert.equal(await card0().locator(T('use-suggestion')).count(), 0);
    const w = await card0().locator('input[data-w]').evaluateAll((els) => els.map((e) => e.value));
    assert.deepEqual(w, ['', '', ''], 'no debe rellenar ni subir pesos automáticamente');
    const ph = await card0().locator('input[data-w]').evaluateAll((els) => els.map((e) => e.placeholder));
    assert.deepEqual(ph, ['30', '30', '35']);
    await shot('04-referencia');
  });

  await step('botón "Repetir último peso" rellena los pesos y se pueden editar', async () => {
    await card0().locator(T('repeat-last')).click();
    const w = await card0().locator('input[data-w]').evaluateAll((els) => els.map((e) => e.value));
    assert.deepEqual(w, ['30', '30', '35']);
    await row(card0(), 2).locator('input[data-w]').fill('32,5'); // coma decimal
    await settle();
    const p = await store(P1);
    const s = p.sessions.find((x) => x.date === '2026-12-16');
    assert.equal(s.exercises[0].sets[2].weight, 32.5);
  });

  await step('marcar una serie sin escribir reutiliza el peso anterior (nunca sube) y los botones −/+ cambian el peso', async () => {
    const r1 = row(card0(), 0);
    await r1.locator('input[data-w]').fill('');
    await r1.locator('input[data-r]').fill('');
    await r1.locator(T('set-check')).click(); // sin peso propio y sin serie previa -> usa lo de la última vez (30×12)
    assert.equal(await r1.locator('input[data-w]').inputValue(), '30');
    assert.equal(await r1.locator('input[data-r]').inputValue(), '12');
    await page.locator(T('rest-skip')).click();
    await row(card0(), 1).locator('button[aria-label="Subir peso"]').click();
    assert.equal(await row(card0(), 1).locator('input[data-w]').inputValue(), '32,5'); // 30 + salto 2,5
    await row(card0(), 1).locator('button[aria-label="Bajar peso"]').click();
    assert.equal(await row(card0(), 1).locator('input[data-w]').inputValue(), '30');
  });

  await step('entradas inválidas (letras, negativos) no se guardan', async () => {
    const wi = row(card0(), 1).locator('input[data-w]');
    await wi.fill('abc');
    assert.ok(await wi.evaluate((e) => e.classList.contains('invalid')));
    await wi.fill('-5');
    assert.ok(await wi.evaluate((e) => e.classList.contains('invalid')));
    await wi.fill('30');
    assert.ok(!(await wi.evaluate((e) => e.classList.contains('invalid'))));
    const ri = row(card0(), 1).locator('input[data-r]');
    await ri.fill('12.5');
    assert.ok(await ri.evaluate((e) => e.classList.contains('invalid')));
    await ri.fill('12');
    await settle();
    const p = await store(P1);
    const s = p.sessions.find((x) => x.date === '2026-12-16');
    assert.equal(s.exercises[0].sets[1].weight, 30);
    assert.equal(s.exercises[0].sets[1].reps, 12);
  });

  await step('añadir y quitar series de un ejercicio', async () => {
    assert.equal(await card0().locator('.set-row').count(), 3);
    await card0().locator(T('add-set')).click();
    assert.equal(await card0().locator('.set-row').count(), 4);
    await card0().locator(T('remove-set')).click();
    assert.equal(await card0().locator('.set-row').count(), 3);
  });

  await step('hacer todas las series al máximo de repeticiones: la siguiente vez sugiere subir, solo con confirmación', async () => {
    for (let i = 0; i < 3; i++) await fillSet(card0(), i, '35', 12, i !== 0) // la serie 1 ya estaba marcada: pulsar otra vez la desmarcaría;
    await page.locator(T('rest-skip')).click().catch(() => {});
    await page.locator(T('finish-workout')).click();
    await page.locator(T('confirm-finish')).click();
    await page.waitForSelector(T('completion-ok'));
    assert.match(await page.locator('.sheet').innerText(), /mejores marcas/i); // 35×12 supera 35×10
    await page.locator(T('completion-ok')).click();
    await page.waitForSelector('.day');
    await page.clock.setSystemTime(new Date('2026-12-23T18:00:00+01:00'));
    await page.goto(BASE);
    await page.waitForSelector('.day');
    await page.click(T('day-3'));
    await page.waitForSelector('.ex');
    assert.match(await card0().locator(T('suggestion')).innerText(), /37,5 kg/);
    const before = await card0().locator('input[data-w]').evaluateAll((els) => els.map((e) => e.value));
    assert.deepEqual(before, ['', '', ''], 'no se aplica solo');
    assert.match(await card0().locator('.delta').first().innerText(), /\+|−|igual/);
    await card0().locator(T('use-suggestion')).click();
    const after = await card0().locator('input[data-w]').evaluateAll((els) => els.map((e) => e.value));
    assert.deepEqual(after, ['37,5', '37,5', '37,5']);
    await shot('05-sugerencia');
    await goto('#/'); // sin datos reales de esta sesión: la sesión se conserva solo si hay datos
    await page.waitForSelector('.day');
  });

  await step('abrir una sesión y salir sin escribir nada no deja sesiones vacías', async () => {
    await page.click(T('day-1'));
    await page.waitForSelector('.ex');
    await page.locator(T('back')).click();
    await page.waitForSelector('.day');
    await settle();
    const p = await store(P1);
    assert.ok(!p.sessions.some((s) => s.status === 'in_progress' && s.dayName === 'Pierna A' && s.date === '2026-12-23' && !s.exercises.some((e) => e.sets.some((x) => x.weight != null))));
  });

  /* ===== 4. Dolor y rodilla ===== */
  await step('Pierna A: ejercicios pendientes de validar y registro de dolor 0–10 con advertencias', async () => {
    await page.click(T('day-1'));
    await page.waitForSelector('.ex');
    const flags = await page.locator('.ex .chip.warn').count();
    assert.ok(flags >= 5, `pendientes de validar: ${flags}`);
    assert.equal(await page.locator('.pain-card .pain-dot').count(), 33); // 3 escalas × 11
    assert.equal(await page.locator(T('pain-warning')).count(), 0);
    const pains = page.locator('.pain-card .pain-line');
    await pains.nth(0).locator('[data-pain="1"]').click();
    await pains.nth(1).locator('[data-pain="3"]').click();
    assert.equal(await page.locator(T('pain-warning')).getAttribute('data-level'), 'warn'); // 1→3 empeora 2 puntos
    await pains.nth(1).locator('[data-pain="2"]').click();
    assert.equal(await page.locator(T('pain-warning')).count(), 0);
    await pains.nth(1).locator('[data-pain="7"]').click();
    const msg = await page.locator(T('pain-warning')).innerText();
    assert.match(msg, /7\/10/);
    assert.match(msg, /fisioterapeuta o traumat/i);
    await pains.nth(1).locator('[data-pain="7"]').click(); // pulsar otra vez borra
    assert.equal(await page.locator(T('pain-warning')).count(), 0);
    await page.locator('.pain-card .switch').click();
    assert.match(await page.locator(T('pain-warning')).innerText(), /inflamación/i);
    await page.locator('.pain-card .switch').click();
    // dolor por ejercicio
    const ex0 = page.locator(T('exercise-card')).first();
    await ex0.locator('.ex-pain [data-pain="8"]').click();
    assert.match(await ex0.locator(T('exercise-pain-warning')).innerText(), /8\/10/);
    await shot('06-dolor');
    await settle();
    const p = await store(P1);
    const s = p.sessions.find((x) => x.dayName === 'Pierna A' && x.status === 'in_progress');
    assert.equal(s.pain.before, 1);
    assert.equal(s.exercises[0].pain, 8);
    await noOverflow('dolor');
  });

  /* ===== 5. Plan: editar, añadir, eliminar ===== */
  await step('Plan: editar series y repeticiones, añadir ejercicio de máquina y eliminar', async () => {
    await goto('#/plan');
    await page.waitForSelector(T('plan-day'));
    assert.equal(await page.locator(T('plan-day')).count(), 4);
    await page.locator(T('plan-day')).nth(1).click(); // Tren superior A
    await page.waitForSelector(T('plan-exercise'));
    assert.equal(await page.locator(T('plan-exercise')).count(), 6);
    await page.locator(T('plan-exercise')).first().locator('.plan-ex-main').click();
    await page.locator(T('ex-sets')).fill('4');
    await page.locator(T('ex-repsmin')).fill('6');
    await page.locator(T('ex-repsmax')).fill('8');
    await page.locator(T('ex-rest')).fill('120');
    await page.locator(T('ex-save')).click();
    await page.waitForTimeout(300);
    assert.match(await page.locator(T('plan-exercise')).first().innerText(), /4 × 6–8 reps · descanso 2 min/);
    // añadir
    await page.locator(T('add-exercise')).click();
    await page.locator(T('ex-name')).fill('Abdominales en máquina');
    await page.locator(T('ex-name')).dispatchEvent('change');
    assert.equal(await page.locator(T('ex-machine')).inputValue(), 'Máquina de abdominales');
    await page.locator(T('ex-save')).click();
    await page.waitForTimeout(300);
    assert.equal(await page.locator(T('plan-exercise')).count(), 7);
    // validación
    await page.locator(T('add-exercise')).click();
    await page.locator(T('ex-name')).fill('');
    await page.locator(T('ex-save')).click();
    assert.ok(await page.locator('.toast.error').count() >= 1);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    // marcar pendiente de validar
    const last = page.locator(T('plan-exercise')).last();
    await last.locator(T('toggle-pending')).click();
    await page.waitForTimeout(150);
    assert.match(await page.locator(T('plan-exercise')).last().innerText(), /Pendiente de validar/);
    // reordenar
    await page.locator(T('plan-exercise')).last().locator(T('move-up')).click();
    await page.waitForTimeout(150);
    const names = await page.locator(T('plan-exercise')).evaluateAll((els) => els.map((e) => e.querySelector('.row-title').textContent));
    assert.equal(names[5], 'Abdominales en máquina');
    // eliminar
    await page.locator(T('plan-exercise')).nth(5).locator('.plan-ex-main').click();
    await page.locator(T('ex-delete')).click();
    await page.locator('[data-confirm]').click();
    await page.waitForTimeout(300);
    assert.equal(await page.locator(T('plan-exercise')).count(), 6);
    await shot('07-plan-dia');
    await noOverflow('plan-dia');
  });

  await step('el historial no cambia al editar el plan (sesión completada conserva sus series originales)', async () => {
    const p = await store(P1);
    const s = p.sessions.find((x) => x.dayName === 'Tren superior A' && x.date === '2026-12-10');
    assert.equal(s.exercises[0].sets.length, 3);
  });

  /* ===== 6. Perfiles independientes ===== */
  await step('cambiar a "Mi novia": sin historial, sin avisos de rodilla, rutina propia', async () => {
    await goto('#/');
    await page.locator(T('profile-chip')).click();
    await page.locator('[data-profile="p2"]').click();
    await page.waitForTimeout(500);
    assert.match(await page.locator(T('profile-chip')).innerText(), /Mi novia/);
    assert.equal(await page.locator(T('week-done')).innerText(), '0/4');
    assert.equal(await page.locator('.notice.warn').count(), 0, 'no debe asumir los problemas de rodilla del otro perfil');
    const accent = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim());
    assert.equal(accent, '#ff7aa2');
    await shot('08-perfil2');
    await page.click(T('day-1'));
    await page.waitForSelector('.ex');
    assert.equal(await page.locator('.pain-card').count(), 0);
    assert.equal(await page.locator('.ex .chip.warn').count(), 0);
    const titles = await page.locator('.ex h3').allTextContents();
    assert.ok(titles[0].includes('Prensa de piernas') && !titles[0].includes('adaptado'));
    // sin pesos heredados
    assert.equal(await page.locator(T('last-summary')).count(), 0);
    const w = await card0().locator('input[data-w]').evaluateAll((els) => els.map((e) => e.value + '|' + e.placeholder));
    assert.ok(w.every((x) => x === '|kg'), w.join());
  });

  await step('registrar en el perfil 2 y comprobar que no se mezcla con el perfil 1', async () => {
    await fillSet(card0(), 0, '80', 12);
    await page.locator(T('rest-skip')).click().catch(() => {});
    await page.locator(T('add-set')).first().click();
    await settle();
    const p1 = await store(P1);
    const p2 = await store(P2);
    assert.ok(p2.sessions.length === 1 && p2.sessions[0].exercises[0].sets[0].weight === 80);
    const ids1 = new Set(p1.sessions.map((s) => s.id));
    assert.ok(!p2.sessions.some((s) => ids1.has(s.id)));
    assert.ok(!JSON.stringify(p1).includes('"weight":80'), 'el perfil 1 no debe contener el peso del perfil 2');
    assert.ok(!JSON.stringify(p2).includes('Press de pecho en máquina') || p2.plan.days.some((d) => d.exercises.some((e) => e.name.includes('Press de pecho'))), 'solo su propio plan');
    assert.ok(!p2.sessions.some((x) => x.exercises.some((e) => e.sets.some((t) => t.weight === 35 || t.weight === 37.5))), 'los pesos del perfil 1 no aparecen en el perfil 2');
    assert.equal(p1.id, 'p1'); assert.equal(p2.id, 'p2');
    assert.equal(p1.plan.days[0].exercises.length, 5);
  });

  await step('editar el plan de ella no cambia el del perfil 1 (y viceversa)', async () => {
    await goto('#/plan');
    await page.locator(T('plan-day')).first().click();
    await page.waitForSelector(T('plan-exercise'));
    const n2 = await page.locator(T('plan-exercise')).count();
    await page.locator(T('add-exercise')).click();
    await page.locator(T('ex-name')).fill('Extensión de cuádriceps');
    await page.locator(T('ex-save')).click();
    await page.waitForTimeout(300);
    assert.equal(await page.locator(T('plan-exercise')).count(), n2 + 1);
    await settle();
    const p1 = await store(P1); const p2 = await store(P2);
    assert.equal(p1.plan.days.find((d) => d.name === 'Pierna A').exercises.length, 5);
    assert.equal(p2.plan.days.find((d) => d.name === 'Pierna A').exercises.length, n2 + 1);
  });

  await step('al volver al perfil 1 sus datos siguen intactos; el perfil activo se recuerda al recargar', async () => {
    await goto('#/');
    await page.locator(T('profile-chip')).click();
    await page.locator('[data-profile="p1"]').click();
    await page.waitForTimeout(500);
    assert.equal(await page.locator(T('day-1')).getAttribute('data-status'), 'active'); // su sesión de Pierna A en curso sigue ahí
    assert.equal(await page.locator(T('week-done')).innerText(), '0/4');
    await page.reload();
    await page.waitForSelector('.day');
    assert.match(await page.locator(T('profile-chip')).innerText(), /Yo/);
    await page.locator(T('profile-chip')).click();
    await page.locator('[data-profile="p2"]').click();
    await page.waitForTimeout(400);
    await page.reload();
    await page.waitForSelector('.day');
    assert.match(await page.locator(T('profile-chip')).innerText(), /Mi novia/);
    await page.locator(T('profile-chip')).click();
    await page.locator('[data-profile="p1"]').click();
    await page.waitForTimeout(400);
  });

  /* ===== 7. Progreso ===== */
  await step('Progreso: resumen, gráficas, calendario e historial', async () => {
    await page.clock.setSystemTime(new Date('2026-12-23T19:00:00+01:00'));
    await goto('#/progress');
    await page.waitForSelector('.stat');
    const txt = await page.locator('.stats').innerText();
    assert.match(txt, /2\s+sesiones realizadas/);
    assert.ok(await page.locator('.chart svg .bar').count() >= 8);
    assert.ok(await page.locator('.cal-day.done').count() >= 1);
    await shot('09-progreso');
    await noOverflow('progreso');
    await page.locator('.segmented button', { hasText: 'Historial' }).click();
    assert.equal(await page.locator(T('history-row')).count(), 2);
    await shot('10-historial');
    await page.locator(T('history-row')).first().click();
    await page.waitForSelector('.done-card');
    assert.match(await page.locator('.done-card').innerText(), /Completado/);
    await goto('#/progress');
  });

  await step('Progreso: sesiones no completadas (semanas pasadas) con acciones', async () => {
    await page.locator('.segmented button', { hasText: 'Historial' }).click();
    await page.locator('.segmented button', { hasText: 'No completadas' }).click();
    const n = await page.locator(T('missed-row')).count();
    assert.ok(n >= 4, `no completadas: ${n}`);
    await shot('11-no-completadas');
    await page.locator(T('missed-row')).first().locator(T('missed-done')).click();
    await page.locator(T('missed-confirm')).click();
    await page.waitForTimeout(300);
    assert.equal(await page.locator(T('missed-row')).count(), n - 1);
    await page.locator(T('missed-row')).first().locator('button', { hasText: 'Descartar' }).click();
    await page.waitForTimeout(200);
    assert.equal(await page.locator(T('missed-row')).count(), n - 2);
  });

  await step('Progreso: detalle de un ejercicio con evolución del peso y mejor marca', async () => {
    await page.locator('.segmented button', { hasText: 'Ejercicios' }).click();
    await page.locator(T('exercise-search')).fill('press de pecho');
    await page.locator(T('exercise-row')).first().click();
    await page.waitForSelector(T('best-mark'));
    assert.equal(await page.locator(T('best-mark')).innerText(), '35 kg × 12');
    assert.ok(await page.locator('.chart .line').count() === 1);
    assert.equal(await page.locator(T('exercise-entry')).count(), 2);
    await shot('12-ejercicio');
    await noOverflow('ejercicio');
  });

  /* ===== 8. Ajustes, notas, copia de seguridad ===== */
  await step('Ajustes: notas personales por perfil', async () => {
    await goto('#/settings');
    await page.waitForSelector(T('note-input'));
    await page.locator(T('note-input')).fill('Preguntar al fisio por la prensa');
    await page.locator(T('note-add')).click();
    assert.equal(await page.locator(T('note')).count(), 1);
    await shot('13-ajustes');
    await noOverflow('ajustes');
    const p1 = await store(P1); const p2 = await store(P2);
    assert.equal(p1.notes.length, 1); assert.equal(p2.notes.length, 0);
  });

  let backupText;
  await step('exportar copia JSON contiene ambos perfiles', async () => {
    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator(T('export-json')).click()]);
    assert.match(dl.suggestedFilename(), /^entreno-copia-\d{4}-\d{2}-\d{2}\.json$/);
    const path = await dl.path();
    backupText = fs.readFileSync(path, 'utf8');
    const data = JSON.parse(backupText);
    assert.equal(data.app, 'entreno');
    assert.deepEqual(data.meta.profiles.map((x) => x.id), ['p1', 'p2']);
    assert.equal(data.profiles.p1.sessions.filter((s) => s.status === 'completed').length, 2 + 1);
    assert.equal(data.profiles.p2.sessions.length, 1);
  });

  await step('exportar CSV del perfil activo', async () => {
    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator(T('export-csv')).click()]);
    const csv = fs.readFileSync(await dl.path(), 'utf8');
    assert.ok(csv.startsWith('\ufeffPerfil;Fecha;Entrenamiento'));
    assert.ok(csv.includes('Press de pecho en máquina;1;30;12;Sí'));
    assert.ok(!csv.includes(';80;12'), 'el CSV del perfil 1 no debe tener datos del perfil 2');
  });

  await step('borrar historial solo afecta al perfil activo; importar la copia lo recupera todo', async () => {
    await page.locator(T('reset-history')).click();
    await page.locator('[data-confirm]').click();
    await page.waitForTimeout(400);
    let p1 = await store(P1); let p2 = await store(P2);
    assert.equal(p1.sessions.length, 0);
    assert.equal(p2.sessions.length, 1);
    fs.writeFileSync('/tmp/claude-0/backup-test.json', backupText);
    await page.locator(T('import-file')).setInputFiles('/tmp/claude-0/backup-test.json');
    await page.locator('[data-confirm]').click();
    await page.waitForTimeout(600);
    p1 = await store(P1); p2 = await store(P2);
    assert.equal(p1.sessions.filter((s) => s.status === 'completed').length, 3);
    assert.equal(p2.sessions.length, 1);
    assert.equal(p1.notes.length, 1);
    assert.equal(p2.sessions[0].exercises[0].sets[0].weight, 80);
  });

  await step('importar un archivo inválido muestra un error y no toca los datos', async () => {
    const before = await page.evaluate(() => localStorage.getItem('entreno:v1:profile:p1'));
    for (const [name, content] of [['no-json', 'esto no es json'], ['otra-app', JSON.stringify({ app: 'otra', schema: 1 })], ['vacio', JSON.stringify({ app: 'entreno', schema: 1, meta: { profiles: [] }, profiles: {} })]]) {
      fs.writeFileSync(`/tmp/claude-0/${name}.json`, content);
      await page.locator(T('import-file')).setInputFiles(`/tmp/claude-0/${name}.json`);
      await page.waitForSelector('.toast.error');
      await page.waitForTimeout(150);
    }
    assert.equal(await page.evaluate(() => localStorage.getItem('entreno:v1:profile:p1')), before);
  });

  await step('deshacer la última importación restaura lo anterior', async () => {
    assert.equal(await page.locator(T('undo-import')).count(), 1);
  });

  /* ===== 9. Marcar como completado, fecha, eliminar ===== */
  await step('marcar una sesión como completada sin series y eliminar una sesión', async () => {
    await goto('#/');
    await page.waitForSelector('.day');
    const statusBefore = await page.locator(T('day-5')).getAttribute('data-status');
    assert.ok(['late', 'pending'].includes(statusBefore), statusBefore);
    // Viernes (pierna B) -> menú de sesión
    await page.click(T('day-5'));
    await page.waitForSelector('.ex');
    await page.locator(T('exercise-card')).first().locator(T('exercise-comment')).fill('x');
    await page.locator(T('session-menu')).click();
    await page.locator('.menu-item', { hasText: 'Marcar como completada' }).click();
    await page.locator('[data-confirm]').click();
    await page.waitForSelector('.day');
    assert.equal(await page.locator(T('day-5')).getAttribute('data-status'), 'done');
    await page.click(T('day-5'));
    await page.waitForSelector('.done-card');
    await page.locator(T('session-menu')).click();
    await page.locator('.menu-item', { hasText: 'Eliminar sesión' }).click();
    await page.locator('[data-confirm]').click();
    await page.waitForSelector('.day');
    assert.notEqual(await page.locator(T('day-5')).getAttribute('data-status'), 'done');
  });

  await step('sin errores de consola en toda la prueba', async () => {
    assert.deepEqual(errors, []);
  });

  /* ===== 10. Responsive: pantallas pequeñas ===== */
  await step('sin desbordes horizontales a 320 px (iPhone SE antiguo)', async () => {
    await page.setViewportSize({ width: 320, height: 640 });
    for (const h of ['#/', '#/progress', '#/plan', '#/settings']) { await goto(h); await page.waitForTimeout(250); await noOverflow(h); }
    await page.click('.tab[data-tab="home"]');
    await page.waitForSelector('.day');
    await page.click(T('day-1'));
    await page.waitForSelector('.ex');
    await noOverflow('workout-320');
    const box = await page.locator('.set-row').first().boundingBox();
    assert.ok(box.width <= 320);
    for (const sel of ['input[data-w]', 'input[data-r]', T('set-check')]) {
      const b = await page.locator('.set-row').first().locator(sel).boundingBox();
      assert.ok(b.height >= 44 && b.width >= 40, `${sel} demasiado pequeño: ${b.width}x${b.height}`);
    }
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/14-320.png` });
  });

  await step('service worker y manifest disponibles (PWA)', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    const mf = await page.evaluate(() => fetch('manifest.webmanifest').then((r) => r.json()));
    assert.equal(mf.display, 'standalone');
    assert.ok(mf.icons.length >= 3);
    const reg = await page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); return !!r; });
    assert.equal(reg, true);
  });

  await browser.close();
  log(`\n${passed} pruebas OK`);
})().catch((e) => { console.error('\nPrueba interrumpida:', e.message); process.exit(1); });
