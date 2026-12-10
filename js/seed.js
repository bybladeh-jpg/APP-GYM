/* Plan inicial de cada perfil y valores por defecto.
   Los pesos NO se rellenan: se registran en los entrenamientos reales. */

import { slugify, dateStr } from './util.js';

export const SCHEMA = 1;

export const COLORS = [
  { id: 'cobalt', name: 'Cobalto', hex: '#6f8cff', rgb: '111 140 255' },
  { id: 'orchid', name: 'Orquídea', hex: '#d58bff', rgb: '213 139 255' },
  { id: 'rose', name: 'Rosa', hex: '#ff7aa2', rgb: '255 122 162' },
  { id: 'aqua', name: 'Aqua', hex: '#43d9d0', rgb: '67 217 208' },
  { id: 'lime', name: 'Lima', hex: '#c4f542', rgb: '196 245 66' },
  { id: 'ice', name: 'Hielo', hex: '#d3e2ff', rgb: '211 226 255' },
];

export const DEFAULT_SETTINGS = {
  restDefault: 90,
  weightStep: 2.5,
  painTracking: false,
  painThreshold: 5,
  sound: true,
  vibrate: true,
  keepAwake: true,
};

export const PROFILE_DEFAULTS = [
  { id: 'p1', name: 'Yo', color: 'cobalt', template: 'knee' },
  { id: 'p2', name: 'Mi novia', color: 'rose', template: 'generic' },
];

function ex(dayId, name, machine, sets, repsMin, repsMax, restSec, notes, flags = {}) {
  return {
    id: `${dayId}-${slugify(name)}`,
    name,
    machine,
    sets,
    repsMin,
    repsMax,
    restSec,
    notes: notes || '',
    pendingValidation: !!flags.pending,
    trackPain: !!flags.pain,
    step: null,
  };
}

function day(id, name, group, detail, weekday, exercises) {
  return { id, name, group, detail, weekday, exercises };
}

function upperA(pid) {
  const id = `${pid}-up-a`;
  return day(id, 'Tren superior A', 'Tren superior', 'Pecho, espalda, hombros y brazos', 3, [
    ex(id, 'Press de pecho en máquina', 'Máquina de press de pecho', 3, 8, 12, 90, 'Ajusta el asiento para que las empuñaduras queden a la altura del pecho.'),
    ex(id, 'Jalón al pecho', 'Máquina de jalón', 3, 10, 12, 90, 'Lleva el agarre hacia la parte alta del pecho, sin balancear el tronco.'),
    ex(id, 'Remo sentado en máquina', 'Máquina de remo sentado', 3, 10, 12, 90, 'Pecho apoyado; junta los omóplatos al final del movimiento.'),
    ex(id, 'Elevaciones laterales en máquina', 'Máquina de elevaciones laterales', 3, 12, 15, 60, 'Si tu gimnasio no la tiene, sustitúyela por el press de hombros en máquina.'),
    ex(id, 'Curl de bíceps en máquina', 'Máquina de curl de bíceps', 3, 10, 12, 60, 'Codos fijos en el apoyo; baja lento.'),
    ex(id, 'Extensión de tríceps en máquina', 'Máquina de extensión de tríceps', 3, 10, 12, 60, 'Codos pegados al cuerpo; extiende sin bloquear de golpe.'),
  ]);
}

function upperB(pid) {
  const id = `${pid}-up-b`;
  return day(id, 'Tren superior B', 'Tren superior', 'Complementa al día A con otros ejercicios', 6, [
    ex(id, 'Aperturas en máquina (pec deck)', 'Máquina de aperturas (pec deck)', 3, 12, 15, 60, 'Recorrido amplio pero cómodo para el hombro.'),
    ex(id, 'Press de hombros en máquina', 'Máquina de press de hombros', 3, 10, 12, 90, 'No arquees la zona lumbar; espalda apoyada.'),
    ex(id, 'Jalón con agarre neutro', 'Máquina de jalón', 3, 10, 12, 90, 'Codos hacia las costillas.'),
    ex(id, 'Remo con apoyo en el pecho', 'Máquina de remo con apoyo pectoral', 3, 10, 12, 90, 'Con el pecho apoyado se aísla mejor la espalda.'),
    ex(id, 'Curl predicador en máquina', 'Máquina de curl predicador', 3, 10, 12, 60, 'Axilas apoyadas en el cojín; sin impulso.'),
    ex(id, 'Press de tríceps en máquina (fondos)', 'Máquina de fondos', 3, 10, 12, 60, 'Hombros bajos y alejados de las orejas.'),
  ]);
}

/** Plantilla pensada para rodilla con condropatía rotuliana y genu valgo. Provisional. */
function kneePlan(pid) {
  const a = `${pid}-leg-a`;
  const b = `${pid}-leg-b`;
  const P = { pending: true, pain: true };
  return [
    day(a, 'Pierna A', 'Piernas', 'Isquios, glúteo y control de rodilla', 1, [
      ex(a, 'Curl femoral sentado', 'Máquina de curl femoral sentado', 3, 10, 12, 90, 'Movimiento lento y controlado. Ajusta el respaldo para que el eje de la máquina quede a la altura de la rodilla.', P),
      ex(a, 'Prensa de piernas (recorrido adaptado)', 'Prensa de piernas', 3, 10, 12, 120, 'Baja solo hasta donde no haya dolor en la rótula. Pies a la anchura de caderas y rodillas siguiendo la dirección de los pies, sin que se vayan hacia dentro.', P),
      ex(a, 'Abductores en máquina', 'Máquina de abductores', 3, 12, 15, 60, 'Sin impulso y con vuelta lenta. Trabaja la musculatura lateral de la cadera, que interviene en el control de la rodilla.', P),
      ex(a, 'Aductores en máquina', 'Máquina de aductores', 3, 12, 15, 60, 'Rango cómodo: no fuerces la apertura inicial.', P),
      ex(a, 'Puente de glúteo en máquina', 'Máquina de hip thrust', 3, 10, 12, 90, 'Empuja con los talones, pelvis estable y rodillas alineadas con los pies. Si no hay esta máquina, usa la de patada de glúteo.', P),
    ]),
    upperA(pid),
    day(b, 'Pierna B', 'Piernas', 'Glúteo, isquios y gemelos (complementa al lunes)', 5, [
      ex(b, 'Curl femoral tumbado', 'Máquina de curl femoral tumbado', 3, 10, 12, 90, 'Caderas pegadas al banco; sube y baja sin tirones.', P),
      ex(b, 'Prensa de piernas (pies altos, recorrido corto)', 'Prensa de piernas', 3, 10, 12, 120, 'Pies más altos en la plataforma y recorrido corto y tolerado. Mismo criterio que el lunes: si molesta, reduce recorrido o carga.', P),
      ex(b, 'Extensión de cadera en máquina', 'Máquina de patada de glúteo', 3, 12, 15, 60, 'Mueve la pierna desde la cadera, sin arquear la espalda.', P),
      ex(b, 'Abductores en máquina (con pausa)', 'Máquina de abductores', 3, 12, 12, 60, 'Pausa de un segundo con las piernas abiertas.', P),
      ex(b, 'Gemelos en máquina sentado', 'Máquina de gemelos sentado', 3, 12, 15, 60, 'Recorrido completo y controlado.', P),
    ]),
    upperB(pid),
  ];
}

/** Plantilla genérica en máquinas, sin ninguna suposición sobre lesiones. Totalmente editable. */
function genericPlan(pid) {
  const a = `${pid}-leg-a`;
  const b = `${pid}-leg-b`;
  return [
    day(a, 'Pierna A', 'Piernas', 'Cuádriceps, glúteo e isquios', 1, [
      ex(a, 'Prensa de piernas', 'Prensa de piernas', 3, 10, 12, 120, ''),
      ex(a, 'Extensión de cuádriceps', 'Máquina de extensión de piernas', 3, 12, 15, 60, ''),
      ex(a, 'Curl femoral sentado', 'Máquina de curl femoral sentado', 3, 10, 12, 90, ''),
      ex(a, 'Abductores en máquina', 'Máquina de abductores', 3, 12, 15, 60, ''),
      ex(a, 'Puente de glúteo en máquina', 'Máquina de hip thrust', 3, 10, 12, 90, ''),
    ]),
    upperA(pid),
    day(b, 'Pierna B', 'Piernas', 'Glúteo, isquios y gemelos', 5, [
      ex(b, 'Curl femoral tumbado', 'Máquina de curl femoral tumbado', 3, 10, 12, 90, ''),
      ex(b, 'Prensa de piernas (pies altos)', 'Prensa de piernas', 3, 10, 12, 120, ''),
      ex(b, 'Extensión de cadera en máquina', 'Máquina de patada de glúteo', 3, 12, 15, 60, ''),
      ex(b, 'Aductores en máquina', 'Máquina de aductores', 3, 12, 15, 60, ''),
      ex(b, 'Gemelos en máquina sentado', 'Máquina de gemelos sentado', 3, 12, 15, 60, ''),
    ]),
    upperB(pid),
  ];
}

export function buildPlan(template, pid) {
  return template === 'knee' ? kneePlan(pid) : genericPlan(pid);
}

export function createProfile({ id, name, color, template }) {
  const today = dateStr();
  const now = Date.now();
  return {
    schema: SCHEMA,
    id,
    name,
    color,
    template,
    createdAt: now,
    updatedAt: now,
    startDate: today,
    settings: { ...DEFAULT_SETTINGS, painTracking: template === 'knee' },
    plan: { effectiveFrom: today, days: buildPlan(template, id) },
    sessions: [],
    notes: [],
    ignoredMissed: [],
  };
}
