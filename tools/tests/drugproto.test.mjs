// Pruebas de las diluciones estándar de perfusión (v2.124.0). Ejecutar: node tools/tests/drugproto.test.mjs
import assert from 'node:assert/strict';
import { cleanPerfProto, protoTable, protoLoad, protoMlh, roundMlh, isDil, offFt } from '../../public/js/drugproto.js';

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('✓', name); };
const mida = cleanPerfProto({ rate: { lo: 0.03, hi: 0.2, unit: 'mg/kg/h', steps: [0.05, 0.1, 0.2] },
  dils: [{ id: 'n', amount: 75, unit: 'mg', vol: 115, pump: 'normal' }, { id: 'j', amount: 250, unit: 'mg', vol: 50, pump: 'jeringa' }] });

t('saneado', () => {
  assert.equal(cleanPerfProto(null), null);
  assert.equal(cleanPerfProto({ dils: [] }), null);
  assert.equal(cleanPerfProto({ rate: { lo: 1, hi: 2, unit: 'kg/h' }, dils: [{ amount: 1, unit: 'mg', vol: 1 }] }), null);
  assert.equal(mida.dils.length, 2); assert.equal(mida.dils[1].pump, 'jeringa');
});
t('midazolam como la tabla del protocolo (70 kg)', () => {
  const tb = protoTable(mida, mida.dils[0], 0);
  assert.deepEqual(tb.weights, [50, 60, 70, 80, 90, 100]);
  assert.equal(tb.rows[1].cells[2], 10.7);   // 0,1 mg/kg/h · 70 kg → 10,7 mL/h (el protocolo redondea a 11)
  assert.equal(protoTable(mida, mida.dils[1], 0).rows[1].cells[2], 1.4); // sin diluir 5 mg/mL
});
t('columna del peso del paciente', () => {
  const tb = protoTable(mida, mida.dils[1], 75);
  assert.ok(tb.weights.includes(75)); assert.equal(tb.kg, 75);
  assert.equal(tb.rows[1].cells[tb.weights.indexOf(75)], 1.5);
});
t('µg/kg/min: dopamina 2 mg/mL', () => {
  assert.equal(roundMlh(protoMlh({ amount: 1000, unit: 'mg', vol: 500 }, 10, 'mcg/kg/min', 70)), 21);
  assert.equal(roundMlh(protoMlh({ amount: 2, unit: 'mg', vol: 50 }, 0.1, 'mcg/kg/min', 70)), 10.5); // noradrenalina 40 µg/mL
});
t('sin peso: mg/h, UI/h, g/h', () => {
  const morf = cleanPerfProto({ rate: { lo: 1, hi: 4, unit: 'mg/h', steps: [1, 4] }, dils: [{ amount: 50, unit: 'mg', vol: 500 }] });
  const tb = protoTable(morf, morf.dils[0], 80);
  assert.equal(tb.perKg, false); assert.deepEqual(tb.weights, [0]); assert.equal(tb.rows[0].cells[0], 10);
  assert.equal(roundMlh(protoMlh({ amount: 50, unit: 'UI', vol: 500 }, 5, 'UI/h')), 50);
  assert.equal(roundMlh(protoMlh({ amount: 7.5, unit: 'g', vol: 50 }, 1, 'g/h')), 6.7); // magnesio sin diluir
});
t('cargas con tope', () => {
  const dil = { amount: 50, unit: 'mg', vol: 50 };
  const a = protoLoad({ dose: 0.75, unit: 'mg/kg', min: 30, max: 50 }, dil, 80);
  assert.equal(a.capped, true); assert.equal(a.dose, 50); assert.equal(a.ml, 50); assert.equal(a.mlh, 100);
  assert.deepEqual(protoLoad({ dose: 18, unit: 'mg/kg', min: 30 }, dil, 0), { needKg: true });
  const f = protoLoad({ dose: 18, unit: 'mg/kg', min: 30 }, { amount: 1000, unit: 'mg', vol: 270 }, 70);
  assert.equal(Math.round(f.ml), 340); assert.equal(f.fits, false); // 1.260 mg no caben en 1.000 mg
  const g = protoLoad({ dose: 4, unit: 'g', min: 10 }, { amount: 4.5, unit: 'g', vol: 280 }, 0);
  assert.equal(Math.round(g.ml), 249); assert.equal(Math.round(g.mlh), 1493);
  const m = protoLoad({ dose: 50, unit: 'mcg/kg', min: 10 }, { amount: 50, unit: 'mg', vol: 50 }, 70);
  assert.equal(m.ml, 3.5); assert.equal(m.mlh, 21); // milrinona: 21 mL/h en 10 min, como el protocolo
});
t('dosis del protocolo fuera de la ficha técnica', () => {
  const p = cleanPerfProto({ rate: { lo: 0.05, hi: 0.4, unit: 'mg/kg/h', steps: [0.1, 0.4], ft: { lo: 0.03, hi: 0.2 } }, dils: [{ amount: 75, unit: 'mg', vol: 115, src: 'guia' }] });
  assert.equal(p.dils[0].src, 'guia');
  const tb = protoTable(p, p.dils[0], 0);
  assert.deepEqual(tb.rows.map((r) => r.off), [false, true]);
  assert.equal(offFt({ lo: 1, hi: 2, ft: null }, 9), false);
});
t('¿es esta dilución?', () => {
  assert.equal(isDil(mida.dils[0], { amount: 75, vol: 115, amountUnit: 'mg' }), true);
  assert.equal(isDil(mida.dils[0], { amount: 75, vol: 100, amountUnit: 'mg' }), false);
});
console.log(`\n${n} pruebas OK`);
