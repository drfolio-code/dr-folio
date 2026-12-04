// Pruebas de Pacientes (v1.63.0; identificación local v1.65.0): filtro de datos identificables, fechas, filtros y constantes.
// Ejecutar: node tools/tests/patients.test.mjs
import assert from 'node:assert/strict';
import {
  findPII, checkFields, dayKey, addDays, addMonths, relDay, dueOf, dueState, homeCounts, filterOk, sortPatients,
  patientMatches, oldClosed, parseTA, readVitals, vitalSeries, vitalText, ageFrom, dobOk, normPhone, phoneKind, fmtPhone, normCIA, cleanLocal, localEmpty, patientEmoji
} from '../../public/js/patients.js';

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('✓', name); };
const NOW = new Date(2026, 11, 4, 10, 30); // 4 dic 2026
const pii = (s, o = {}) => findPII(s, { now: NOW, ...o });

t('bloquea lo que parece identificable', () => {
  const BLOCK = [
    ['Juan Pérez', 'name'],
    ['paciente María García López, NAC', 'name'],
    ['García López', 'name'],
    ['Sr. Martínez Soria', 'name'],
    ['Pedro, 45 años, dolor torácico', 'name'],
    ['Lucía con fiebre', 'name'],
    ['DNI 12345678Z', 'id'],
    ['12.345.678-Z', 'id'],
    ['12345678Z', 'id'],
    ['NIE X1234567L', 'id'],
    ['Y-1234567-B', 'id'],
    ['NHC 1234567', 'id'],
    ['nhc: 98765', 'id'],
    ['CIA AR1234567890', 'id'],
    ['AR1234567890', 'id'],
    ['TIS 3456789', 'id'],
    ['tlf 600 123 456', 'phone'],
    ['llamar al 600123456', 'phone'],
    ['612 34 56 78', 'phone'],
    ['976 12 34 56', 'phone'],
    ['91 123 45 67', 'phone'],
    ['+34 612345678', 'phone'],
    ['0034 612 345 678', 'phone'],
    ['nacido el 03/05/1958', 'birth'],
    ['FN: 3-5-58', 'birth'],
    ['12/05/1958', 'birth'],
    ['3 de mayo de 1958', 'birth'],
    ['f. nac. 14/02/2025', 'birth'],
    ['número 12345678', 'number'],
    ['ref 1234.5678', 'number'],
    ['juan.perez@gmail.com', 'email'],
    ['vive en C/ Mayor 12', 'address'],
    ['Avda. Goya 45, 3º', 'address'],
    ['calle del Pilar 7', 'address']
  ];
  for (const [s, kind] of BLOCK) {
    const h = pii(s);
    assert.ok(h.length, `debería bloquear: ${s}`);
    assert.ok(h.some((x) => x.kind === kind), `«${s}» debería ser ${kind}, es ${h.map((x) => x.kind).join(',')}`);
  }
});

t('deja pasar lo clínico', () => {
  const OK = [
    'Guardia 3/12 · box 4 · NAC',
    'Cupo · DM2 mal control',
    'Varón 67 años, EPOC, NAC basal derecha',
    'TA 120/80, FC 90, Sat O2 98 %, Tª 37,8',
    'Glucemias 98 120 135 140 150',
    'Analítica 15/12/2026 con HbA1c',
    'Resultado del 2/11/2026: PCR 45',
    'Revisar PCR y Hb en 48 h',
    'Hb 9,8 g/dl, INR 2,5, K 5,9',
    'Enoxaparina 40 mg/24 h y Amoxicilina 1 g c/8 h',
    'Bencilpenicilina 1.200.000 UI',
    'Insuficiencia Cardiaca descompensada',
    'Diabetes Mellitus tipo 2',
    'Control en Atención Primaria',
    'Interconsulta a Cardiología',
    'Medicina Interna valora ingreso',
    'Rx Tórax: condensación LID',
    'TC craneal sin hallazgos',
    'Escala de Glasgow 14, CURB-65: 2',
    'Hospital San Jorge',
    'Llamar el Martes',
    'IAM en 2015, colecistectomía 2010',
    'Pendiente de urocultivo',
    'Dolor Torácico atípico',
    'Ver Holter en 2 semanas',
    'peso 72,5 kg, talla 170 cm',
    'Paciente de 83 años del cupo 3',
    'Ecografía abdominal 10/01/2027',
    ''
  ];
  for (const s of OK) assert.deepEqual(pii(s), [], `no debería bloquear: «${s}» → ${JSON.stringify(pii(s))}`);
});

t('las palabras conocidas (fármacos, marcas) no cuentan como nombre', () => {
  assert.ok(pii('Sintrom Mini 1 mg').length);
  assert.deepEqual(pii('Sintrom Mini 1 mg', { known: new Set(['sintrom', 'mini']) }), []);
  assert.deepEqual(pii('Ventolin Inhalador', { known: new Set(['ventolin']) }), []);
});

t('checkFields agrupa por campo', () => {
  const r = checkFields({ ref: 'Guardia box 4', reason: 'Juan Pérez NAC', text: 'tlf 600123456' }, { now: NOW });
  assert.deepEqual(r.map((x) => x.field), ['reason', 'text']);
});

t('fechas', () => {
  const today = dayKey(NOW);
  assert.equal(today, '2026-12-04');
  assert.equal(addDays(today, 30), '2027-01-03');
  assert.equal(addMonths('2027-01-31', 1), '2027-02-28');
  assert.equal(relDay('2026-12-04', today), 'hoy');
  assert.equal(relDay('2026-12-05', today), 'mañana');
  assert.equal(relDay('2026-12-01', today), 'hace 3 días');
  assert.equal(relDay('2026-12-10', today), 'en 6 días');
});

t('revisar hoy, atrasados y pendientes', () => {
  const today = '2026-12-04';
  const a = { id: 'a', status: 'active', reviewAt: '2026-12-04', scope: 'ap' };
  const b = { id: 'b', status: 'active', reviewAt: '2026-12-10', pend: [{ id: 'x', kind: 'lab', due: '2026-12-02', done: false }], scope: 'guardia' };
  const c = { id: 'c', status: 'waiting', reviewAt: '', scope: '061' };
  const d = { id: 'd', status: 'closed', reviewAt: '2026-11-01', closedAt: 5, scope: 'ap' };
  const e = { id: 'e', status: 'active', reviewAt: '2026-12-20', pend: [{ id: 'y', due: '2026-12-01', done: true }], scope: 'ap' };
  assert.equal(dueOf(b), '2026-12-02');
  assert.equal(dueState(a, today), 'today');
  assert.equal(dueState(b, today), 'late');
  assert.equal(dueState(c, today), 'none');
  assert.equal(dueState(d, today), 'none'); // cerrado: no cuenta
  assert.equal(dueState(e, today), 'later'); // el pendiente hecho no cuenta
  assert.deepEqual(homeCounts([a, b, c, d, e], today), { today: 1, late: 1 });
  const ids = (f) => [a, b, c, d, e].filter((p) => filterOk(p, f, today)).map((p) => p.id).join('');
  assert.equal(ids('open'), 'abce');
  assert.equal(ids('today'), 'a');
  assert.equal(ids('late'), 'b');
  assert.equal(ids('waiting'), 'bc');
  assert.equal(ids('ap'), 'ae');
  assert.equal(ids('guardia'), 'bc');
  assert.equal(ids('closed'), 'd');
  assert.deepEqual(sortPatients([c, e, a, b], today).map((p) => p.id), ['b', 'a', 'e', 'c']);
});

t('buscar y borrar cerrados antiguos', () => {
  const p = { ref: 'Guardia 3/12 box 4', reason: 'Neumonía', tags: ['EPOC'], pend: [{ kind: 'culture', text: 'Hemocultivos', result: 'S. pneumoniae' }] };
  assert.ok(patientMatches(p, ['neumonia']));
  assert.ok(patientMatches(p, ['pneumoniae', 'epoc']));
  assert.ok(patientMatches(p, ['furosemida'], [{ text: 'mejor', tx: 'Furosemida 40 mg' }]));
  assert.ok(!patientMatches(p, ['ictus']));
  const now = NOW.getTime();
  const old = { status: 'closed', closedAt: new Date(2026, 4, 1).getTime() };
  const recent = { status: 'closed', closedAt: new Date(2026, 9, 1).getTime() };
  assert.deepEqual(oldClosed([old, recent, { status: 'active', updatedAt: 0 }], 6, now), [old]);
});

t('constantes', () => {
  assert.deepEqual(parseTA('130/80'), { tas: 130, tad: 80 });
  assert.equal(parseTA('80/130'), null);
  assert.equal(parseTA('13/8'), null);
  const r = readVitals({ ta: '145/90', fc: '88', sat: '96', temp: '37,8', peso: '', glu: '3000' });
  assert.deepEqual(r.vitals, { tas: 145, tad: 90, fc: 88, sat: 96, temp: 37.8 });
  assert.deepEqual(r.bad, ['Glucemia']);
  const s = vitalSeries([{ date: '2026-12-03', vitals: { tas: 150, tad: 95 } }, { date: '2026-12-01', vitals: { tas: 160, tad: 100, fc: 80 } }, { date: '2026-12-02', vitals: {} }], 'ta');
  assert.deepEqual(s, [{ date: '2026-12-01', v: 160, v2: 100 }, { date: '2026-12-03', v: 150, v2: 95 }]);
  assert.equal(vitalText({ temp: 37.8 }, 'temp'), '37,8');
});

t('edad desde la fecha de nacimiento', () => {
  assert.equal(ageFrom('1958-05-03', NOW).text, '68 años');
  assert.equal(ageFrom('1958-12-04', NOW).y, 68); // cumple hoy
  assert.equal(ageFrom('1958-12-05', NOW).y, 67); // cumple mañana
  assert.equal(ageFrom('2024-12-05', NOW).text, '23 meses');
  assert.equal(ageFrom('2024-12-04', NOW).text, '2 años');
  assert.equal(ageFrom('2026-11-04', NOW).text, '1 mes');
  assert.equal(ageFrom('2026-11-20', NOW).text, '14 días');
  assert.equal(ageFrom('2026-12-04', NOW).text, '0 días');
  assert.equal(ageFrom('2000-02-29', new Date(2026, 1, 28)).y, 25);
  assert.equal(ageFrom('2026-12-05', NOW), null); // futuro
  assert.equal(ageFrom('1850-01-01', NOW), null);
  assert.equal(ageFrom('03/05/1958', NOW), null);
  assert.ok(dobOk('1990-01-01', NOW));
  assert.ok(!dobOk('', NOW));
});

t('teléfonos y CIA (solo en el dispositivo)', () => {
  assert.equal(normPhone('612 34 56 78'), '612345678');
  assert.equal(normPhone('0034 612-345-678'), '+34612345678');
  assert.equal(normPhone('+34 976 12 34 56'), '+34976123456');
  assert.equal(normPhone('12345'), '');
  assert.equal(normPhone('hola'), '');
  assert.equal(phoneKind('612345678'), 'movil');
  assert.equal(phoneKind('+34 712 345 678'), 'movil');
  assert.equal(phoneKind('976123456'), 'fijo');
  assert.equal(fmtPhone('612345678'), '612 345 678');
  assert.equal(fmtPhone('976123456'), '976 12 34 56');
  assert.equal(fmtPhone('+34612345678'), '+34 612 345 678');
  assert.equal(normCIA(' ar 0123-456 789 '), 'AR0123456789');
  const r = cleanLocal({ cia: 'ar1', dob: '2030-01-01', phones: [{ num: '976 123 456', note: ' casa ' }, { num: 'x' }, { kind: 'fijo', num: '612345678' }] });
  assert.deepEqual(r, { cia: 'AR1', dob: '', phones: [{ kind: 'fijo', num: '976123456', note: 'casa' }, { kind: 'fijo', num: '612345678', note: '' }] });
  assert.ok(localEmpty(cleanLocal({ phones: [{ num: '1' }] })));
  assert.ok(!localEmpty(cleanLocal({ dob: '1990-01-01' })));
});

t('emoji del avatar por edad y sexo', () => {
  const E = (age, sex) => patientEmoji({ age, sex });
  // bebé < 2 años (cualquier sexo)
  for (const sx of ['H', 'M', '']) { assert.equal(E(0, sx), '👶'); assert.equal(E(1, sx), '👶'); }
  // niño/niña 2–12
  assert.equal(E(2, 'H'), '👦'); assert.equal(E(12, 'H'), '👦');
  assert.equal(E(2, 'M'), '👧'); assert.equal(E(12, 'M'), '👧');
  assert.equal(E(2, ''), '🧒'); assert.equal(E(12, ''), '🧒');
  // adolescente 13–17
  for (const sx of ['H', 'M', '']) { assert.equal(E(13, sx), '🧑'); assert.equal(E(17, sx), '🧑'); }
  // adulto 18–64
  assert.equal(E(18, 'H'), '👨'); assert.equal(E(64, 'H'), '👨');
  assert.equal(E(18, 'M'), '👩'); assert.equal(E(64, 'M'), '👩');
  assert.equal(E(18, ''), '🧑'); assert.equal(E(64, ''), '🧑');
  // mayor ≥ 65
  assert.equal(E(65, 'H'), '👴'); assert.equal(E(98, 'H'), '👴');
  assert.equal(E(65, 'M'), '👵'); assert.equal(E(98, 'M'), '👵');
  assert.equal(E(65, ''), '🧓'); assert.equal(E(98, ''), '🧓');
  // sin edad
  for (const v of [null, undefined, '', 'x', -1]) { assert.equal(E(v, 'H'), '👨'); assert.equal(E(v, 'M'), '👩'); assert.equal(E(v, ''), '🧑'); }
  assert.equal(patientEmoji({}), '🧑');
  assert.equal(patientEmoji(null), '🧑');
  // la edad calculada (fecha de nacimiento) manda sobre la guardada
  assert.equal(patientEmoji({ age: 40, sex: 'M' }, 70), '👵');
  assert.equal(patientEmoji({ age: '8', sex: 'H' }), '👦');
});

console.log(`\n${n} pruebas OK`);
