// Pruebas de «Unificar indicaciones» (v1.44.0): agrupa títulos, nunca cambia dosis, vía, texto ni cálculo.
// Ejecutar: node tools/tests/drugind.test.mjs
import assert from 'node:assert/strict';
import { planUnify, parseInd, indGroups, regCat, catOrder } from '../../public/js/drugind.js';

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('✓', name); };
const R = (indication, type, route = type, extra = {}) => ({ id: `r${Math.random().toString(36).slice(2, 8)}`, indication, type, route, dose: 'x', ...extra });
const titles = (p) => p.groups.map((g) => `${g.title}: ${g.items.map((i) => i.r.type).join(',')}`);
const same = (a, b) => { // lo que no puede cambiar nunca
  const k = (r) => JSON.stringify({ ...r, indication: undefined, note: undefined, indOrig: undefined });
  assert.deepEqual(a.map(k).sort(), b.map(k).sort());
};

t('midazolam como el Chuletario', () => {
  const regs = [R('Sedación para procedimientos', 'IV', 'IV lenta'), R('Sedación', 'IM'), R('Sedación / crisis sin vía', 'Intranasal', 'Intranasal (atomizador)'),
    R('Crisis convulsiva (sin vía)', 'IM'), R('Crisis convulsiva (con vía)', 'IV', 'IV lenta'), R('Sedación continua', 'Perfusión', 'Perfusión IV')];
  const p = planUnify(regs);
  assert.ok(p.changed);
  assert.deepEqual(titles(p), ['Sedación: IV,IM,Intranasal,Perfusión', 'Crisis convulsiva: IV,IM']);
  same(p.regs, regs);
  assert.equal(p.regs.find((r) => r.type === 'Intranasal').note, 'también crisis');
  assert.equal(p.regs.find((r) => r.type === 'IV' && r.indication === 'Sedación').indOrig, 'Sedación para procedimientos');
});
t('vía del título a la pauta («Inducción IM», «(perfusión)»)', () => {
  const p = planUnify([R('Inducción (SRI)', 'IV'), R('Inducción IM', 'IM'), R('Sedoanalgesia (perfusión)', 'Perfusión')]);
  assert.deepEqual(titles(p), ['Inducción: IV,IM', 'Sedoanalgesia: Perfusión']);
  assert.equal(p.regs[0].note, 'SRI');
});
t('no toca lo que no es la vía', () => {
  const regs = [R('Candidiasis oral', 'VO'), R('Congestión nasal', 'Intranasal'), R('Intoxicación oral reciente (< 1-2 h), vía aérea protegida', 'VO')];
  assert.equal(planUnify(regs).changed, false);
  assert.equal(planUnify([R('Salbutamol crisis', 'Inhalado'), R('Broncoespasmo leve', 'Inhalado')]).changed, false);
});
t('pediátrico: edades como detalle', () => {
  const p = planUnify([R('OMA (< 2 años)', 'VO'), R('OMA (> 2 años)', 'VO'), R('Faringoamigdalitis', 'VO')]);
  assert.deepEqual(titles(p), ['OMA: VO,VO', 'Faringoamigdalitis: VO']);
  assert.deepEqual(p.regs.map((r) => r.note || ''), ['< 2 años', '> 2 años', '']);
});
t('«(IM, ampolla 1 mg/ml)» → IM fuera, ampolla como detalle', () => {
  assert.deepEqual(parseInd('Anafilaxia (IM, ampolla 1 mg/ml)', { type: 'IM' }), { base: 'Anafilaxia', quals: ['ampolla 1 mg/ml'], dropped: true });
});
t('la dosis general y los títulos vacíos no se tocan', () => {
  const regs = [R('Dosis (Guía de Aragón)', 'VO'), R('', 'IV'), R('Dosis (Guía de Aragón)', 'VO')];
  const p = planUnify(regs);
  assert.ok(p.regs.every((r) => r.indication === regs.find((x) => x.id === r.id).indication));
});
t('nombres editados en la vista previa', () => {
  const regs = [R('Crisis convulsiva (sin vía)', 'IM'), R('Crisis convulsiva (con vía)', 'IV')];
  const p0 = planUnify(regs);
  const p = planUnify(regs, { [p0.groups[0].key]: 'Convulsiones' });
  assert.deepEqual(titles(p), ['Convulsiones: IV,IM']);
});
t('idempotente', () => {
  const p = planUnify([R('Analgesia', 'IV'), R('Analgesia (perfusión)', 'Perfusión')]);
  assert.equal(planUnify(p.regs).changed, false);
});
t('lectura: agrupa aunque no estén seguidas', () => {
  const g = indGroups([R('Sedación', 'IV'), R('Convulsiones', 'IV'), R('sedación', 'Perfusión')]);
  assert.deepEqual(g.map((x) => x.items.length), [2, 1]);
});
t('v1.45.0: Bolo (con vía) y Perfusión (IV) son categorías distintas', () => {
  assert.deepEqual(regCat({ type: 'IV', route: 'IV lenta' }), { cat: 'bolo', via: 'IV', label: 'Bolo IV', rk: 'IV' });
  assert.equal(regCat({ type: 'IM', route: 'IM' }).via, 'IM');
  assert.equal(regCat({ type: 'Intranasal', route: 'Intranasal (atomizador)' }).via, 'IN');
  assert.equal(regCat({ type: 'Perfusión', route: 'Perfusión IV' }).cat, 'perf');
  assert.equal(regCat({ type: 'IV', calc: { amount: { lo: 0.05, hi: 0.4 }, unit: 'mg', per: 'kg/h' } }).cat, 'perf');
  assert.equal(regCat({ type: '', text: '2-10 µg/min' }).cat, 'perf');
  assert.equal(regCat({ type: 'VO', route: 'VO' }).cat, 'other');
  assert.equal(regCat({ type: 'IM', route: 'IM' }).cat, 'other'); // v1.53.0: bolo solo IV/IO
  assert.equal(regCat({ type: 'VO', route: 'VO' }).rk, 'VO');
  assert.equal(regCat({ type: 'Nebulizado' }).rk, 'NEB');
  const o = catOrder([{ type: 'Perfusión', route: 'Perfusión IV' }, { type: 'VO' }, { type: 'IM' }, { type: 'IV' }].map((r) => r));
  assert.deepEqual(o.map((x) => x.c.rk), ['IV', 'IM', 'VO', 'PERF']);
});
console.log(`\n${n} pruebas OK`);
