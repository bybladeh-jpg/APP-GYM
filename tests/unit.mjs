// Tests unitarios de la lógica pura (sin DOM). Ejecutar: node tests/unit.mjs
import assert from 'node:assert/strict';
import { createProfile } from '../js/seed.js';
import * as M from '../js/model.js';
import { addDays, mondayOf, isoWeekday, parseNum, fmtNum, fmtDuration, dateStr } from '../js/util.js';

let n = 0;
const test = (name, fn) => { fn(); n++; console.log('ok -', name); };

const me = () => createProfile({ id: 'p1', name: 'Yo', color: 'cobalt', template: 'knee' });
const gf = () => createProfile({ id: 'p2', name: 'Mi novia', color: 'rose', template: 'generic' });

test('fechas: lunes de la semana y día ISO', () => {
  assert.equal(isoWeekday('2026-12-09'), 3); // miércoles
  assert.equal(mondayOf('2026-12-09'), '2026-12-07');
  assert.equal(mondayOf('2026-12-13'), '2026-12-07'); // domingo
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-03-29', 1), '2026-03-30'); // cambio de hora
});

test('números: coma y punto, formato', () => {
  assert.equal(parseNum('37,5'), 37.5);
  assert.equal(parseNum('37.5'), 37.5);
  assert.equal(parseNum(''), null);
  assert.equal(parseNum('abc'), null);
  assert.equal(parseNum('-3'), null);
  assert.equal(fmtNum(37.5), '37,5');
  assert.equal(fmtNum(30), '30');
  assert.equal(fmtDuration(65), '01:05');
  assert.equal(fmtDuration(3725), '1:02:05');
});

test('plan inicial: 4 días en lunes, miércoles, viernes y sábado', () => {
  const p = me();
  const days = M.daysSorted(p).map((d) => [d.name, d.weekday]);
  assert.deepEqual(days, [['Pierna A', 1], ['Tren superior A', 3], ['Pierna B', 5], ['Tren superior B', 6]]);
});

test('plan inicial: todo en máquinas, sin material libre', () => {
  const banned = /barra(?! de)|mancuern|kettlebell|pesa rusa|disco/i;
  for (const p of [me(), gf()]) {
    for (const d of p.plan.days) for (const e of d.exercises) {
      assert.ok(!banned.test(e.name), `${e.name}`);
      assert.ok(!/mancuern|kettlebell/i.test(e.machine), e.machine);
    }
  }
});

test('plan inicial: perfil con rodilla marca piernas como pendientes de validar; el otro no', () => {
  const a = me(); const b = gf();
  assert.ok(M.pendingValidationCount(a) >= 10);
  assert.equal(M.pendingValidationCount(b), 0);
  assert.equal(a.settings.painTracking, true);
  assert.equal(b.settings.painTracking, false);
  for (const d of a.plan.days.filter((d) => d.group === 'Piernas')) assert.ok(d.exercises.every((e) => e.pendingValidation));
  for (const d of a.plan.days.filter((d) => d.group !== 'Piernas')) assert.ok(d.exercises.every((e) => !e.pendingValidation));
});

test('plan inicial: Pierna B no repite exactamente Pierna A', () => {
  const p = me();
  const a = p.plan.days.find((d) => d.name === 'Pierna A').exercises.map((e) => e.name);
  const b = p.plan.days.find((d) => d.name === 'Pierna B').exercises.map((e) => e.name);
  assert.notDeepEqual(a, b);
  assert.equal(a.filter((x) => b.includes(x)).length, 0);
});

test('plan inicial: ids únicos y perfiles independientes', () => {
  const a = me(); const b = gf();
  const ids = (p) => p.plan.days.flatMap((d) => [d.id, ...d.exercises.map((e) => e.id)]);
  for (const p of [a, b]) assert.equal(new Set(ids(p)).size, ids(p).length);
  const shared = ids(a).filter((x) => ids(b).includes(x));
  assert.equal(shared.length, 0);
  b.plan.days[0].exercises.pop();
  assert.notEqual(a.plan.days[0].exercises.length, b.plan.days[0].exercises.length);
});

test('duración estimada razonable', () => {
  for (const d of me().plan.days) {
    const m = M.estimateDayMinutes(d);
    assert.ok(m >= 30 && m <= 75, `${d.name}: ${m}`);
  }
});

function logSession(p, day, date, sets, { pain = null } = {}) {
  const s = M.newSession(day, date);
  const sx = s.exercises[0];
  sx.sets = sets.map(([w, r]) => ({ weight: w, reps: r, done: true }));
  sx.pain = pain;
  s.status = 'completed';
  s.durationSec = 3000;
  p.sessions.push(s);
  return s;
}

test('historial: último peso, evolución y mejor marca', () => {
  const p = me();
  const day = p.plan.days.find((d) => d.name === 'Tren superior A');
  const exId = day.exercises[0].id;
  logSession(p, day, '2026-11-04', [[30, 12], [30, 12], [35, 10]]);
  logSession(p, day, '2026-11-11', [[32.5, 12], [32.5, 12], [35, 11]]);
  const entries = M.exerciseEntries(p, exId);
  assert.equal(entries.length, 2);
  assert.deepEqual(entries[1].top, { weight: 35, reps: 11 });
  const cmp = M.compareEntries(entries[1], entries[0]);
  assert.equal(cmp.dir, 'up');
  assert.equal(cmp.text, '+1 reps');
  assert.deepEqual(M.bestMark(entries), { weight: 35, reps: 11, date: '2026-11-11' });
});

test('referencia de peso: sube solo si se completó todo, nunca por sí sola', () => {
  const p = me();
  const day = p.plan.days.find((d) => d.name === 'Tren superior A');
  const sx = M.newSession(day, '2026-12-09').exercises[0]; // 3 series, 8-12 reps
  const mk = (sets) => ({ sets: sets.map(([weight, reps]) => ({ weight, reps })), pain: null });
  const up = M.suggestNext(sx, mk([[30, 12], [30, 12], [30, 12]]));
  assert.equal(up.mode, 'up');
  assert.deepEqual(up.weights, [32.5, 32.5, 32.5]);
  const rep = M.suggestNext(sx, mk([[30, 12], [30, 12], [30, 10]]));
  assert.equal(rep.mode, 'repeat');
  assert.deepEqual(rep.weights, [30, 30, 30]);
  const partial = M.suggestNext(sx, mk([[30, 12], [30, 12]]));
  assert.equal(partial.mode, 'repeat'); // faltó una serie planificada
  const hold = M.suggestNext(sx, { sets: [{ weight: 30, reps: 12 }, { weight: 30, reps: 12 }, { weight: 30, reps: 12 }], pain: 6 });
  assert.equal(hold.mode, 'hold');
  assert.equal(M.suggestNext(sx, null), null);
});

test('mejores marcas conseguidas en una sesión', () => {
  const p = me();
  const day = p.plan.days.find((d) => d.name === 'Tren superior A');
  logSession(p, day, '2026-11-04', [[30, 12], [30, 12], [30, 12]]);
  const s2 = logSession(p, day, '2026-11-11', [[32.5, 10], [32.5, 10], [32.5, 9]]);
  const prs = M.computePRs(p, s2);
  assert.equal(prs.length, 1);
  assert.equal(prs[0].weight, 32.5);
  const s3 = logSession(p, day, '2026-11-18', [[30, 12], [30, 12], [30, 12]]);
  assert.equal(M.computePRs(p, s3).length, 0);
});

test('dolor: umbrales, inflamación y empeoramiento', () => {
  assert.equal(M.assessPain({ before: null, during: null, after: null, swelling: false }).level, 'none');
  assert.equal(M.assessPain({ before: 1, during: 2, after: 1 }).level, 'ok');
  assert.equal(M.assessPain({ before: 2, during: 3, after: 2 }).level, 'caution'); // máx 3 (umbral 5 - 2), sin empeorar ≥2
  assert.equal(M.assessPain({ before: 1, during: 3, after: 2 }).level, 'warn');    // empeora 2 puntos hasta 3
  assert.equal(M.assessPain({ before: 2, during: 6, after: 3 }).level, 'warn');   // dolor importante
  assert.equal(M.assessPain({ before: 0, during: 1, after: 0, swelling: true }).level, 'warn'); // inflamación
  assert.equal(M.assessPain({ before: 1, during: 4, after: 2 }).level, 'warn');   // empeora ≥2 y llega a ≥3
  assert.equal(M.assessPain({ before: 0, during: 2, after: 1 }).level, 'ok');     // sube 2 pero sigue bajo
  assert.equal(M.assessPain({ before: 3, during: 4, after: 4 }, 4).level, 'warn'); // umbral configurable
  assert.match(M.assessPain({ during: 7 }).message, /fisioterapeuta o traumatólogo/);
});

test('sesiones no completadas: cuenta solo semanas con plan vigente y no cuenta hoy', () => {
  const p = me();
  p.startDate = '2026-11-02'; // lunes
  p.plan.effectiveFrom = '2026-11-02';
  const today = '2026-11-18'; // miércoles
  const day = (n) => p.plan.days.find((d) => d.name === n);
  logSession(p, day('Pierna A'), '2026-11-02', [[40, 12]]);
  logSession(p, day('Tren superior A'), '2026-11-04', [[30, 12]]);
  const missed = M.missedList(p, today);
  const keys = missed.map((m) => `${m.date} ${m.day.name}`);
  assert.ok(keys.includes('2026-11-06 Pierna B'));
  assert.ok(keys.includes('2026-11-07 Tren superior B'));
  assert.ok(keys.includes('2026-11-09 Pierna A'));
  assert.ok(!keys.includes('2026-11-02 Pierna A'));
  assert.ok(!keys.some((k) => k >= '2026-11-16')); // la semana en curso aún no cuenta
  // hacerla otro día de la misma semana la cuenta como realizada
  logSession(p, day('Pierna A'), '2026-11-10', [[40, 12]]);
  assert.ok(!M.missedList(p, today).some((m) => m.date === '2026-11-09' && m.day.name === 'Pierna A'));
});

test('estado del día: pendiente / atrasada / hecho / no realizado / sin registro', () => {
  const p = me();
  p.startDate = '2026-12-09'; p.plan.effectiveFrom = '2026-12-09';
  const today = '2026-12-09';
  const ws = '2026-12-07';
  const d = (n) => p.plan.days.find((x) => x.name === n);
  // el lunes de esta semana aún se puede hacer: no es "no realizado" hasta que acabe la semana
  assert.equal(M.dayStatus(p, d('Pierna A'), ws, today).status, 'late');
  assert.equal(M.dayStatus(p, d('Tren superior A'), ws, today).status, 'pending'); // hoy
  assert.equal(M.dayStatus(p, d('Pierna B'), ws, today).status, 'pending');
  assert.equal(M.dayStatus(p, d('Pierna A'), ws, '2026-12-14').status, 'norecord'); // semana terminada pero era anterior a instalar
  p.startDate = '2026-12-01'; p.plan.effectiveFrom = '2026-12-01';
  assert.equal(M.dayStatus(p, d('Pierna A'), ws, '2026-12-14').status, 'missed');   // semana terminada con la app ya en uso
  p.startDate = '2026-12-09'; p.plan.effectiveFrom = '2026-12-09';
  assert.equal(M.dayStatus(p, d('Pierna A'), '2026-11-30', today).status, 'norecord'); // semana anterior a instalar
  logSession(p, d('Tren superior A'), '2026-12-09', [[30, 12]]);
  assert.equal(M.dayStatus(p, d('Tren superior A'), ws, today).status, 'done');
  // sesión empezada y sin terminar
  const s = M.newSession(d('Pierna B'), '2026-12-08'); s.exercises[0].sets[0] = { weight: 30, reps: 10, done: true }; p.sessions.push(s);
  assert.equal(M.dayStatus(p, d('Pierna B'), ws, today).status, 'active');
  assert.equal(M.dayStatus(p, d('Pierna B'), ws, '2026-12-14').status, 'unfinished');
});

test('estadísticas por semana y mes', () => {
  const p = me();
  const day = p.plan.days.find((d) => d.name === 'Tren superior A');
  logSession(p, day, '2026-12-07', [[30, 10]]);
  logSession(p, day, '2026-12-02', [[30, 10]]);
  logSession(p, day, '2026-11-20', [[30, 10]]);
  const weeks = M.bucketStats(p, 'week', 4, '2026-12-09');
  assert.equal(weeks.length, 4);
  assert.equal(weeks[3].sessions, 1);
  assert.equal(weeks[2].sessions, 1);
  assert.equal(weeks[3].volume, 300);
  const months = M.bucketStats(p, 'month', 3, '2026-12-09');
  assert.deepEqual(months.map((m) => m.sessions), [0, 1, 2]);
  const t = M.totals(p, '2026-12-09');
  assert.equal(t.sessions, 3);
  assert.equal(t.thisWeek, 1);
});

test('sincronizar sesión en curso con el plan (ejercicio nuevo, sin perder datos)', () => {
  const p = me();
  const day = p.plan.days.find((d) => d.name === 'Tren superior A');
  const s = M.newSession(day, '2026-12-09');
  s.exercises[0].sets[0] = { weight: 30, reps: 12, done: true };
  const extra = M.addExercise(day, { name: 'Abdominales en máquina', machine: 'Máquina de abdominales', sets: 3, repsMin: 12, repsMax: 15, restSec: 60 });
  assert.ok(M.syncSessionWithPlan(s, day));
  assert.equal(s.exercises.length, day.exercises.length);
  assert.equal(s.exercises[s.exercises.length - 1].exId, extra.id);
  assert.equal(s.exercises[0].sets[0].weight, 30);
  M.removeExercise(day, day.exercises[1].id);
  M.syncSessionWithPlan(s, day);
  assert.equal(s.exercises.length, day.exercises.length);
});

test('editar plan de un perfil no afecta al otro', () => {
  const a = me(); const b = gf();
  const before = JSON.stringify(b);
  M.addExercise(a.plan.days[0], { name: 'Test', sets: 4, repsMin: 8, repsMax: 10, restSec: 75 });
  M.removeDay(a, a.plan.days[1].id);
  assert.equal(JSON.stringify(b), before);
});

test('normalizar ejercicio: límites y repeticiones invertidas', () => {
  const e = M.normalizeExerciseData({ name: '  Press  ', sets: 99, repsMin: 15, repsMax: 10, restSec: 1 });
  assert.equal(e.name, 'Press');
  assert.equal(e.sets, 12);
  assert.equal(e.repsMin, 10);
  assert.equal(e.repsMax, 15);
  assert.equal(e.restSec, 10);
});

console.log(`\n${n} tests OK`);
