/* Catálogo de ejercicios en máquina para sugerir al añadir ejercicios nuevos.
   Solo máquinas: sin barras, mancuernas ni kettlebells. */

export const CATALOG = [
  // Piernas
  { name: 'Prensa de piernas', machine: 'Prensa de piernas', group: 'Piernas' },
  { name: 'Curl femoral sentado', machine: 'Máquina de curl femoral sentado', group: 'Piernas' },
  { name: 'Curl femoral tumbado', machine: 'Máquina de curl femoral tumbado', group: 'Piernas' },
  { name: 'Extensión de cuádriceps', machine: 'Máquina de extensión de piernas', group: 'Piernas' },
  { name: 'Abductores en máquina', machine: 'Máquina de abductores', group: 'Piernas' },
  { name: 'Aductores en máquina', machine: 'Máquina de aductores', group: 'Piernas' },
  { name: 'Extensión de cadera en máquina', machine: 'Máquina de patada de glúteo', group: 'Piernas' },
  { name: 'Puente de glúteo en máquina', machine: 'Máquina de hip thrust', group: 'Piernas' },
  { name: 'Gemelos en máquina sentado', machine: 'Máquina de gemelos sentado', group: 'Piernas' },
  { name: 'Gemelos en prensa', machine: 'Prensa de piernas', group: 'Piernas' },
  // Pecho
  { name: 'Press de pecho en máquina', machine: 'Máquina de press de pecho', group: 'Pecho' },
  { name: 'Press de pecho inclinado en máquina', machine: 'Máquina de press inclinado', group: 'Pecho' },
  { name: 'Aperturas en máquina (pec deck)', machine: 'Máquina de aperturas (pec deck)', group: 'Pecho' },
  // Espalda
  { name: 'Jalón al pecho', machine: 'Máquina de jalón', group: 'Espalda' },
  { name: 'Jalón con agarre neutro', machine: 'Máquina de jalón', group: 'Espalda' },
  { name: 'Remo sentado en máquina', machine: 'Máquina de remo sentado', group: 'Espalda' },
  { name: 'Remo con apoyo en el pecho', machine: 'Máquina de remo con apoyo pectoral', group: 'Espalda' },
  { name: 'Pull-over en máquina', machine: 'Máquina de pull-over', group: 'Espalda' },
  { name: 'Dominadas asistidas en máquina', machine: 'Máquina de dominadas asistidas', group: 'Espalda' },
  // Hombros
  { name: 'Press de hombros en máquina', machine: 'Máquina de press de hombros', group: 'Hombros' },
  { name: 'Elevaciones laterales en máquina', machine: 'Máquina de elevaciones laterales', group: 'Hombros' },
  { name: 'Pájaros en máquina (deltoide posterior)', machine: 'Máquina de aperturas inversas', group: 'Hombros' },
  // Brazos
  { name: 'Curl de bíceps en máquina', machine: 'Máquina de curl de bíceps', group: 'Bíceps' },
  { name: 'Curl predicador en máquina', machine: 'Máquina de curl predicador', group: 'Bíceps' },
  { name: 'Extensión de tríceps en máquina', machine: 'Máquina de extensión de tríceps', group: 'Tríceps' },
  { name: 'Press de tríceps en máquina (fondos)', machine: 'Máquina de fondos', group: 'Tríceps' },
  // Core
  { name: 'Abdominales en máquina', machine: 'Máquina de abdominales', group: 'Core' },
  { name: 'Rotación de tronco en máquina', machine: 'Máquina de rotación de tronco', group: 'Core' },
  { name: 'Extensión lumbar en máquina', machine: 'Máquina de lumbares', group: 'Core' },
];

export function findCatalog(name) {
  const n = (name || '').trim().toLowerCase();
  return CATALOG.find((c) => c.name.toLowerCase() === n) || null;
}
