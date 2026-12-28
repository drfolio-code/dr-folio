// Pruebas de la pestaña «Dosis» (v1.45.0): equivalencias de las presentaciones y calculadora de perfusiones.
// Ejecutar: node tools/tests/drugperf.test.mjs
import assert from 'node:assert/strict';
import { presEquiv, presParse, perfCalc, rateIn, fmtHours, perfRateOf, isPerf, presIssues, easyDilution, diluentOf } from '../../public/js/drugperf.js';
import { concOf, doseCalc, normCalc } from '../../public/js/drugped.js';

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('✓', name); };

t('equivalencias de una ampolla (como el Chuletario)', () => {
  const e = presEquiv('15 mg/3 ml amp');
  assert.equal(e.container, 'ampolla'); assert.equal(e.ml, 3); assert.equal(e.amount, 15); assert.equal(e.perMl, 5);
  assert.equal(e.text, '1 ampolla = 3 mL = 15 mg, 1 mL = 5 mg');
});
t('sin volumen escrito no se supone el del envase', () => {
  const e = presEquiv('5 mg/ml amp');
  assert.equal(e.ml, 0); assert.equal(e.amount, null); assert.equal(e.text, '1 mL = 5 mg');
});
t('suspensión y comprimidos', () => {
  assert.equal(presEquiv('250 mg/5 ml susp.').text, '5 mL = 250 mg, 1 mL = 50 mg');
  assert.equal(presEquiv('500 mg comp.').text, '1 comprimido = 500 mg');
});
t('v1.46.0: textos ya guardados de muchas formas (como el Chuletario, sin inventar volúmenes)', () => {
  const T = (p) => presEquiv(p)?.text ?? null;
  assert.equal(T('ampolla 10 ml 500 mg'), '1 ampolla = 10 mL = 500 mg, 1 mL = 50 mg');
  assert.equal(T('amp. 500 mg/10 ml'), '1 ampolla = 10 mL = 500 mg, 1 mL = 50 mg');
  assert.equal(T('1 ampolla = 10 mL = 50 mg, 1 mL = 5 mg'), '1 ampolla = 10 mL = 50 mg, 1 mL = 5 mg');
  assert.equal(T('jeringa 40 mg/0,4 ml'), '1 jeringa = 0,4 mL = 40 mg, 1 mL = 100 mg');
  assert.equal(T('150 µg/3 ml amp'), '1 ampolla = 3 mL = 150 µg, 1 mL = 50 µg');
  assert.equal(T('Lidocaína 2 % amp 10 ml'), '1 ampolla = 10 mL = 200 mg, 1 mL = 20 mg');
  assert.equal(T('1 g/100 ml vial'), '1 vial = 100 mL = 1 g, 1 mL = 10 mg');
  assert.equal(T('vial 1 g'), null);
  assert.ok(presParse('vial 1 g').noVol);
  assert.equal(T('875/125 mg comp.'), '1 comprimido = 875 mg');
  assert.equal(concOf('ampolla 10 ml 500 mg').perMl, 50);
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
t('v1.46.0: inyectables por completar (nunca se inventa el volumen)', () => {
  const iss = presIssues(['vial 1 g', '5 mg/ml amp', '2% amp', '15 mg/3 ml amp', '0,3 mg autoinyector', '500 mg comp.', 'vial liofilizado']);
  assert.deepEqual(iss.map((x) => [x.p, x.why]), [['vial 1 g', 'novol'], ['5 mg/ml amp', 'nocont'], ['2% amp', 'nocont'], ['vial liofilizado', 'unknown']]);
  assert.equal(presParse('2% amp').perMl, 20);
});
t('v1.46.0: volumen del bolo (como el Chuletario)', () => {
  const c = normCalc({ amount: { lo: 0.1, hi: 0.1 }, unit: 'mg', per: 'kg/dosis' });
  assert.equal(doseCalc(c, { kg: 75, pres: '15 mg/3 ml amp' }).volR, 1.5); // midazolam 0,1 mg/kg · 75 kg = 7,5 mg = 1,5 mL
  const f = normCalc({ amount: { lo: 1, hi: 1 }, unit: 'mcg', per: 'kg/dosis' });
  assert.equal(doseCalc(f, { kg: 75, pres: { p: '50 µg/mL', kind: 'liq', perMl: 50, unit: 'mcg' } }).volR, 1.5); // fentanilo
  const a = normCalc({ amount: { lo: 5, hi: 5 }, unit: 'mg', per: 'kg/dosis' });
  assert.equal(doseCalc(a, { kg: 75, pres: 'ampolla 3 ml 150 mg' }).volR, 7.5); // amiodarona 375 mg
});
t('v2.120.0: preparación más fácil (diluir la ampolla)', () => {
  const ad = easyDilution({ amount: 1, ml: 1 }, 0.18); // adrenalina PCR, 18 kg
  assert.deepEqual([ad.total, ad.add, ad.conc, ad.give], [10, 9, 0.1, 1.8]);
  const mz = easyDilution({ amount: 15, ml: 3 }, 1.8); // midazolam 0,1 mg/kg
  assert.deepEqual([mz.whole, mz.total, mz.conc, mz.give], [true, 15, 1, 1.8]);
  const nx = easyDilution({ amount: 0.4, ml: 1 }, 0.18); // naloxona
  assert.deepEqual([nx.total, nx.conc], [4, 0.1]);
  const kt = easyDilution({ amount: 500, ml: 10 }, 18); // ketamina: solo una parte de la ampolla
  assert.equal(kt.whole, false); assert.equal(kt.conc, 10);
  assert.equal(easyDilution({ amount: 150, ml: 3 }, 90), null); // ya se mide bien sin diluir
  assert.equal(easyDilution({ amount: 1, ml: 1 }, 2), null); // no cabe en una ampolla
  assert.equal(diluentOf(['SG 5%']), 'SG 5 %'); assert.equal(diluentOf([]), 'SSF 0,9 %');
});
console.log(`\n${n} pruebas OK`);
