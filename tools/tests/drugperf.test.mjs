// Pruebas de la pestaña «Dosis» (v1.45.0): equivalencias de las presentaciones y calculadora de perfusiones.
// Ejecutar: node tools/tests/drugperf.test.mjs
import assert from 'node:assert/strict';
import { presEquiv, perfCalc, rateIn, fmtHours, perfRateOf, isPerf } from '../../public/js/drugperf.js';

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('✓', name); };

t('equivalencias de una ampolla (como el Chuletario)', () => {
  const e = presEquiv('15 mg/3 ml amp');
  assert.equal(e.container, 'ampolla'); assert.equal(e.ml, 3); assert.equal(e.amount, 15); assert.equal(e.perMl, 5);
  assert.equal(e.text, '1 ampolla = 3 ml = 15 mg · 1 ml = 5 mg');
});
t('sin volumen escrito no se supone el del envase', () => {
  const e = presEquiv('5 mg/ml amp');
  assert.equal(e.ml, 0); assert.equal(e.amount, null); assert.equal(e.text, '1 ml = 5 mg');
});
t('suspensión y comprimidos', () => {
  assert.equal(presEquiv('250 mg/5 ml susp.').text, '5 ml = 250 mg · 1 ml = 50 mg');
  assert.equal(presEquiv('500 mg comp.').text, '1 comprimido = 500 mg');
});
t('perfusión de midazolam: 45 mg en 100 ml a 0,05 mg/kg/h, 75 kg (captura del Chuletario)', () => {
  const r = perfCalc({ amount: 45, amountUnit: 'mg', vol: 100, rate: 0.05, rateUnit: 'mg/kg/h', kg: 75 });
  assert.equal(r.mlhR, 8.3); assert.equal(r.conc, 0.45); assert.equal(r.need, 3.75); assert.equal(r.gtt, 3);
  assert.equal(fmtHours(r.hours), '12 h 3 min');
});
t('perfusión por kg sin peso → pide el peso', () => {
  assert.deepEqual(perfCalc({ amount: 45, vol: 100, rate: 0.05, rateUnit: 'mg/kg/h', kg: 0 }), { needKg: true });
});
t('mcg/kg/min con el fármaco en mg', () => {
  const r = perfCalc({ amount: 1, amountUnit: 'mg', vol: 100, rate: 0.1, rateUnit: 'mcg/kg/min', kg: 70 });
  // 0,1 mcg/kg/min × 70 kg × 60 = 420 mcg/h; 10 mcg/ml → 42 ml/h
  assert.equal(r.mlhR, 42);
});
t('equivalencias de la velocidad', () => {
  assert.equal(rateIn(0.05, 'mg/kg/h', 'mg/h', 75), 3.75);
  assert.equal(Math.round(rateIn(0.05, 'mg/kg/h', 'mcg/kg/min', 75) * 1000) / 1000, 0.833);
  assert.equal(rateIn(0.05, 'mg/kg/h', 'mg/h', 0), null);
});
t('velocidad de la pauta: del cálculo o del texto', () => {
  assert.deepEqual(perfRateOf({ calc: { amount: { lo: 0.05, hi: 0.4 }, unit: 'mg', per: 'kg/h' } }), { lo: 0.05, hi: 0.4, usual: null, unit: 'mg/kg/h', max: '' });
  const x = perfRateOf({ type: 'Perfusión', text: '2-10 µg/min' });
  assert.equal(x.unit, 'mcg/min'); assert.equal(x.hi, 10);
  assert.ok(isPerf({ type: 'Perfusión', route: 'Perfusión IV' }));
  assert.ok(!isPerf({ type: 'IV', route: 'IV lenta', text: '0,1 mg/kg' }));
});
console.log(`\n${n} pruebas OK`);
