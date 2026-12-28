// Pruebas de aritmética de la calculadora (sin dosis clínicas reales: solo números de ejemplo).
// Ejecutar: node tools/tests/drugped.test.mjs
import assert from 'node:assert/strict';
import { freqHours, normCalc, calcFromText, calcsFromText, calcListOf, calcOf, noCalcReason, presOptions, doseCalc, doseMain, doseShort, calcLine, unitsText, regCalcLine, pedCalc, concOf, rankPres, bracketFor } from '../../public/js/drugped.js';

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('✓', name); };
const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);

t('frecuencias del texto', () => {
  assert.deepEqual(freqHours('cada 8 h'), [8]);
  assert.deepEqual(freqHours('cada 6-8 h'), [6, 8]);
  assert.deepEqual(freqHours('c/12h'), [12]);
  assert.deepEqual(freqHours('3 veces al día'), [8]);
  assert.deepEqual(freqHours('cada 3-5 min'), []);
});
t('kg/día ÷ tomas', () => {
  const c = normCalc({ amount: { lo: 80 }, unit: 'mg', per: 'kg/día', freqs: [8, 12], freq: 8 });
  const x = doseCalc(c, { kg: 20 });
  near(x.perDayRaw, 1600); near(x.perDose, 1600 / 3); assert.equal(x.nDoses, 3);
  assert.equal(doseMain(x), '533 mg');
  const y = doseCalc(c, { kg: 20, freq: 12 }); near(y.perDose, 800);
});
t('kg/dosis', () => {
  const x = doseCalc(normCalc({ amount: { lo: 10 }, unit: 'mg', per: 'kg/dosis', freqs: [6], freq: 6 }), { kg: 12.5 });
  near(x.perDose, 125); near(x.perDay, 500);
});
t('rango: mínima / media / máxima', () => {
  const c = normCalc({ amount: { lo: 40, hi: 60 }, unit: 'mg', per: 'kg/día', freqs: [8], freq: 8 });
  near(doseCalc(c, { kg: 10, level: 'min' }).perDay, 400);
  near(doseCalc(c, { kg: 10, level: 'mid' }).perDay, 500);
  near(doseCalc(c, { kg: 10, level: 'max' }).perDay, 600);
  near(doseCalc(c, { kg: 10, level: 45 }).perDay, 450);
});
t('tope por toma', () => {
  const x = doseCalc(normCalc({ amount: { lo: 20 }, unit: 'mg', per: 'kg/dosis', freqs: [8], freq: 8, maxDose: '0,5 g' }), { kg: 40 });
  assert.equal(x.cappedDose, true); near(x.perDoseRaw, 800); near(x.perDose, 500);
});
t('tope por día', () => {
  const x = doseCalc(normCalc({ amount: { lo: 100 }, unit: 'mg', per: 'kg/día', freqs: [6], freq: 6, maxDay: '3 g' }), { kg: 50 });
  assert.equal(x.cappedDay, true); near(x.perDay, 3000); near(x.perDose, 750);
});
t('sin máxima → aviso', () => {
  const x = doseCalc(normCalc({ amount: { lo: 1 }, unit: 'mg', per: 'kg/dosis' }), { kg: 10 });
  assert.equal(x.noMax, true);
});
t('mg/ml y mg/5 ml, redondeo a 0,1 y a 0,5 ml', () => {
  const c = normCalc({ amount: { lo: 80 }, unit: 'mg', per: 'kg/día', freqs: [8], freq: 8 });
  const x = doseCalc(c, { kg: 20, pres: '250 mg/5 ml susp. oral' });
  near(x.vol, (1600 / 3) / 50); assert.equal(x.volR, 10.7); assert.equal(x.volHalf, 10.5);
  const y = doseCalc(normCalc({ amount: { lo: 15 }, unit: 'mg', per: 'kg/dosis', freqs: [6] }), { kg: 20, pres: '100 mg/ml sol. oral' });
  assert.equal(y.volR, 3); assert.equal(y.volHalf, undefined);
  assert.equal(doseMain(y), '3 ml (300 mg)');
});
t('mcg ↔ mg', () => {
  const x = doseCalc(normCalc({ amount: { lo: 200 }, unit: 'mcg', per: 'kg/dosis' }), { kg: 10, pres: '1 mg/ml amp' });
  near(x.perDose, 2000); near(x.vol, 2);
  const y = doseCalc(normCalc({ amount: { lo: 0.1 }, unit: 'mg', per: 'kg/dosis', maxDose: '500 mcg' }), { kg: 10 });
  assert.equal(y.cappedDose, true); near(y.perDose, 0.5);
});
t('comprimidos enteros y medios', () => {
  const c = normCalc({ amount: { lo: 15 }, unit: 'mg', per: 'kg/dosis', freqs: [8] });
  const x = doseCalc(c, { kg: 50, pres: '500 mg comp.' }); // 750 mg → 1½ comp
  assert.equal(x.units.n, 1.5); assert.equal(x.units.ok, true); assert.equal(unitsText(x.units), '1½ comp');
  const y = doseCalc(c, { kg: 50, pres: '500 mg cáps.' }); // cápsulas: sin medias → 2 (1000 mg, no cuadra)
  assert.equal(y.units.n, 2); assert.equal(y.units.ok, false); assert.equal(doseMain(y), '750 mg'); // no cuadra: se da en mg
  const z = doseCalc(c, { kg: 20, pres: '500 mg comp.' }); // 300 mg → ½ comp (250), no cuadra (17 %)
  assert.equal(z.units.n, 0.5); assert.equal(z.units.ok, false);
});
t('comprimidos: nunca por encima del tope', () => {
  const c = normCalc({ amount: { lo: 30 }, unit: 'mg', per: 'kg/dosis', freqs: [8], maxDose: '700 mg' });
  const x = doseCalc(c, { kg: 50, pres: '500 mg comp.' }); // 1500 → tope 700 → 1 comp (no 1½)
  assert.equal(x.perDose, 700); assert.equal(x.units.n, 1);
});
t('sin peso y sin concentración', () => {
  const c = normCalc({ amount: { lo: 10 }, unit: 'mg', per: 'kg/dosis' });
  assert.equal(doseCalc(c, { kg: 0 }), null);
  const x = doseCalc(c, { kg: 10, pres: 'colirio' }); assert.equal(x.vol, undefined); assert.equal(x.units, undefined);
  assert.ok(doseCalc(normCalc({ amount: { lo: 500 }, unit: 'mg', per: 'dosis fija', freqs: [8] }), { kg: 0 }));
});
t('kg/día sin frecuencia → total del día y se pide la frecuencia', () => {
  const x = doseCalc(normCalc({ amount: { lo: 10 }, unit: 'mg', per: 'kg/día' }), { kg: 10 });
  assert.equal(x.needFreq, true); near(x.perDay, 100); assert.equal(x.perDose, null); assert.equal(doseMain(x), '100 mg/día');
  near(doseCalc(normCalc({ amount: { lo: 10 }, unit: 'mg', per: 'kg/día' }), { kg: 10, freq: 12 }).perDose, 50);
});
t('kg/h', () => {
  const x = doseCalc(normCalc({ amount: { lo: 0.1 }, unit: 'mg', per: 'kg/h' }), { kg: 30, pres: '1 mg/ml' });
  near(x.perDose, 3); near(x.vol, 3); assert.equal(doseMain(x), '3 ml/h (3 mg/h)');
});
t('lectura del texto (sin duda / con duda)', () => {
  const a = calcFromText('80-90 mg/kg/día cada 8 h durante 10 días');
  assert.equal(a.sure, true); assert.deepEqual(a.calc.amount, { lo: 80, hi: 90 }); assert.equal(a.calc.per, 'kg/día'); assert.equal(a.calc.freq, 8); assert.equal(a.calc.duration, '10 días');
  assert.equal(calcFromText('50 mg/kg/día').sure, false); // por día sin frecuencia
  assert.equal(calcFromText('10 mg/kg/dosis o 20 mg/kg/día cada 8 h').sure, false); // dos dosis
  const b = calcFromText('50 mg/kg/día cada 12 h, máx 1 g/dosis'); assert.equal(b.calc.maxDose, '1 g');
  assert.equal(calcFromText('20 mg/kg cada 8 h, máx 1 g').calc.maxDose, undefined); // máx sin «por toma/día»: no se supone
  assert.equal(calcFromText('Ver tabla'), null);
});
t('calcOf: calc > perKg > texto', () => {
  assert.equal(calcOf({ calc: { amount: { lo: 5 }, unit: 'mg', per: 'kg/dosis' }, perKg: '9' }).amount.lo, 5);
  const p = calcOf({ perKg: '15', perKgUnit: 'mg', max: '1 g', freq: 'cada 6 h' });
  assert.equal(p.per, 'kg/dosis'); assert.equal(p.maxDose, '1 g'); assert.equal(p.freq, 6);
  assert.equal(calcOf({ text: '10 mg/kg/dosis cada 8 h' }).src, 'text');
});
t('línea para el informe', () => {
  const r = { route: 'VO', calc: { amount: { lo: 80 }, unit: 'mg', per: 'kg/día', freqs: [8], freq: 8, duration: '10 días' } };
  const c = calcOf(r);
  const x = doseCalc(c, { kg: 20, pres: '500 mg/5 ml susp. oral' });
  assert.equal(calcLine('Amoxicilina', r, c, x, 20), 'Amoxicilina 500 mg/5 ml susp. oral: 5,3 ml VO cada 8 h durante 10 días');
  assert.equal(regCalcLine('X', { perKg: '15', max: '100 mg', freq: 'cada 6 h' }, 20), 'X: 100 mg cada 6 h'); // tope aplicado, sin coletillas en el informe
});
t('compatibilidad v1.32.0 (pedCalc, concOf)', () => {
  const c = pedCalc({ perKg: '15', perKgUnit: 'mg', max: '1 g' }, 20, '100 mg/ml'); near(c.dose, 300); near(c.vol, 3);
  assert.deepEqual(concOf('1 g/10 ml'), { perMl: 0.1, unit: 'g' });
});
t('opciones de presentación', () => {
  const o = presOptions(['250 mg/5 ml susp.', '500 mg comp.', '1 g sobres', 'Crema 2 %']);
  assert.deepEqual(o.map((x) => x.kind), ['liq', 'unit', 'unit']);
  assert.equal(o[2].amount, 1); assert.equal(o[2].unit, 'g');
});
// ---------- v1.39.0: textos reales (Guía de Aragón y plantilla) ----------
const one = (t, o) => { const l = calcsFromText(t, o); assert.equal(l.length, 1, `${t} → ${l.length}`); return l[0].calc; };
t('lector: variantes de «por kg» y de frecuencia', () => {
  assert.equal(one('10 mg/kg/8 h').per, 'kg/dosis'); assert.deepEqual(one('10 mg/kg/8 h').freqs, [8]);
  assert.equal(one('20 mg/kg/24 h').per, 'kg/día');
  assert.equal(one('15 mg por kg cada 6 h').per, 'kg/dosis');
  assert.equal(one('50 mg/kg y día en 2 dosis').per, 'kg/día'); assert.deepEqual(one('50 mg/kg y día en 2 dosis').freqs, [12]);
  assert.deepEqual(one('40-50 mg/kg/día repartido en 3 tomas cada 8 h durante 5-7 días').freqs, [8]);
  assert.deepEqual(one('30 mg/kg al día en 2-3 dosis').freqs, [8, 12]);
  assert.deepEqual(freqHours('50-100 mg en 1 ó 2 dosis al día'), [12, 24]);
  assert.deepEqual(freqHours('1 vez al día'), [24]);
  assert.deepEqual(freqHours('cada 6-8 horas'), [6, 8]);
  assert.deepEqual(freqHours('c/8h'), [8]);
  assert.deepEqual(one('40 a 50 mg/kg/día').amount, { lo: 40, hi: 50 });
  assert.equal(one('0,15-0,6 mg/kg/dosis').amount.lo, 0.15);
  const iv = one('200 μg/kg (toma única)'); assert.equal(iv.unit, 'mcg'); assert.equal(iv.once, true);
  assert.equal(one('0,1 UI/kg/h').per, 'kg/h'); assert.equal(one('0,1 UI/kg/h').unit, 'UI');
  assert.equal(one('5-20 µg/kg/min').per, 'kg/min');
  assert.equal(one('2 gotas/kg/día').unit, 'gotas');
  assert.equal(one('1,5 mg/kg/toma').per, 'kg/dosis');
});
t('frecuencia no indicada: todas permitidas, ninguna marcada; por día → total y elegir', () => {
  const c = one('60 mg/kg/día'); assert.deepEqual(c.freqs, []); assert.equal(c.freq, null);
  const x = doseCalc(c, { kg: 20 }); assert.equal(x.needFreq, true); near(x.perDay, 1200);
  near(doseCalc(c, { kg: 20, freq: 6 }).perDose, 300);
});
t('máximas: solo las que dice el texto', () => {
  const c = one('Dosis: 0,6 mg/kg (máximo 12 mg) y repetir misma dosis a las 24 horas'); assert.equal(c.maxDose, '12 mg');
  near(doseCalc(c, { kg: 30 }).perDose, 12);
  assert.equal(one('10 mg/kg/día (máx. 500 mg/día)').maxDay, '500 mg');
  assert.equal(one('20 mg/kg cada 8 h, máx 1 g').maxDose, undefined); // con frecuencia y sin «por toma/día»: no se supone
  assert.equal(one('20-40 mg/kg', { max: '3 g; no en embarazo' }).maxDose, '3 g'); // campo «máx» de la plantilla
  assert.equal(one('1 mg/kg', { freqText: 'cada 12 h', max: 'ajustar si FG < 30' }).maxDose, undefined);
  assert.equal(one('2,5-5 mg/kg', { max: '10 mg/kg/dosis' }).maxDose, undefined); // máxima por kg: no se usa como tope
});
t('varias indicaciones en un texto → varias', () => {
  const l = calcsFromText('Mayores de 6 meses a 10 mg/kg/día (máx. 500 mg/día) y después 4 días más a 5 mg/kg/día (máx. 250 mg/día)');
  assert.equal(l.length, 2); assert.equal(l[0].label, 'Mayores de 6 meses'); assert.equal(l[0].calc.maxDay, '500 mg'); assert.equal(l[1].calc.maxDay, '250 mg');
  const n = calcsFromText('150 mg/kg en 1 h, 50 mg/kg en 4 h, 100 mg/kg en 16 h'); assert.equal(n.length, 3);
  const tx = calcsFromText('15 mg/kg en 10 min + 2 mg/kg/h 8 h'); assert.deepEqual(tx.map((x) => x.calc.per), ['kg/dosis', 'kg/h']);
  const r = { id: 'a', text: '150 mg/kg en 1 h, 50 mg/kg en 4 h' };
  assert.deepEqual(calcListOf(r).map((x) => x.key), ['a', 'a~1']);
});
t('tramos de peso → brackets', () => {
  const c = one('< 10 kg: 2,5 ml; 10-20 kg: 5 ml; > 20 kg: 10 ml');
  assert.equal(c.per, 'tramos'); assert.equal(c.brackets.length, 3);
  assert.equal(doseCalc(c, { kg: 9 }).perDose, 2.5); assert.equal(doseCalc(c, { kg: 10 }).perDose, 5); assert.equal(doseCalc(c, { kg: 20 }).perDose, 5); assert.equal(doseCalc(c, { kg: 21 }).perDose, 10);
  const m = one('10 mg (> 40 kg); 5 mg (13-40 kg)');
  assert.equal(doseCalc(m, { kg: 30 }).perDose, 5); assert.equal(doseCalc(m, { kg: 50 }).perDose, 10); assert.equal(doseCalc(m, { kg: 8 }).noBracket, true);
  assert.equal(bracketFor(m, 40).dose, 5);
});
t('sin forma de calcular: motivo', () => {
  assert.match(noCalcReason({ text: '20 mg/m2 cada 12 h' }), /superficie/);
  assert.match(noCalcReason({ text: '< 2 años: 2,5 ml; 2-5 años: 5 ml' }), /edad/);
  assert.match(noCalcReason({ text: 'Ver «Tablas por peso».' }), /tabla/);
  assert.equal(noCalcReason({ text: '1 g cada 8 h' }), '');
});
t('dosis práctica: jeringa y comprimidos con diferencia', () => {
  const c = normCalc({ amount: { lo: 80 }, unit: 'mg', per: 'kg/día', freqs: [8], freq: 8 });
  const x = doseCalc(c, { kg: 20, pres: '250 mg/5 ml susp.' }); assert.equal(x.volR, 10.7); assert.equal(x.volHalf, 10.5); assert.ok(x.volDiff < 0);
  const y = doseCalc(normCalc({ amount: { lo: 15 }, unit: 'mg', per: 'kg/dosis', freqs: [8] }), { kg: 48, pres: '500 mg comp.' });
  assert.equal(y.units.n, 1.5); assert.ok(Math.abs(y.units.diff - 4.2) < 0.1); // 750 vs 720 mg
  assert.equal(doseShort(x), '10,7 ml c/8 h');
});
t('presentación más fácil de medir y la preferida', () => {
  const c = normCalc({ amount: { lo: 15 }, unit: 'mg', per: 'kg/dosis', freqs: [6] });
  const o = presOptions(['1 g sobres', '100 mg/ml sol. oral', '500 mg comp.']);
  assert.equal(rankPres(c, o, { kg: 20 })[0].p, '100 mg/ml sol. oral');   // 3 ml
  assert.equal(rankPres({ ...c, presPref: '1 g sobres' }, o, { kg: 20 })[0].p, '1 g sobres');
});
t('habitual de un rango', () => {
  const c = normCalc({ amount: { lo: 40, hi: 90, usual: 80 }, unit: 'mg', per: 'kg/día', freqs: [8], freq: 8 });
  near(doseCalc(c, { kg: 10 }).perDay, 800); near(doseCalc(c, { kg: 10, level: 'mid' }).perDay, 650);
});
t('perfusión por minuto', () => {
  const x = doseCalc(normCalc({ amount: { lo: 0.1 }, unit: 'mcg', per: 'kg/min' }), { kg: 70, pres: '4 mg/50 ml' });
  near(x.perDose, 7); near(x.perHour, 420); near(x.vol, 420 / 80);
});
console.log(`\n${n} pruebas correctas`);

// v1.39.8: norma del informe (ejemplo de Adrián)
{
  const r = { route: 'VO', text: '60 mg/kg/día cada 6 h' };
  const c = calcOf(r);
  const x = doseCalc(c, { kg: 15, freq: 6, pres: presOptions(['100 mg/ml sol. oral'])[0] });
  const line = calcLine('Paracetamol', r, c, x, 15);
  if (line !== 'Paracetamol 100 mg/ml sol. oral: 2,3 ml VO cada 6 h') throw new Error('informe: ' + line);
  console.log('✓ informe: ' + line);
}

// v1.40.0: combinaciones (la cantidad del primer componente), texto esquemático y línea sin peso (números de ejemplo)
{
  const { calcText, calcPlainLine, structuredCalc } = await import('../../public/js/drugped.js');
  const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m}: ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`); };
  eq(concOf('250 mg/62,5 mg/5 ml susp.').perMl, 50, 'combinación 5 ml');
  eq(concOf('100 mg/12,5 mg/ml susp.').perMl, 100, 'combinación por ml');
  eq(concOf('8 mg/40 mg/ml susp. oral').perMl, 8, 'combinación primera');
  eq(presOptions(['500 mg/125 mg comp.'])[0].amount, 500, 'comprimido combinado');
  eq(presOptions(['250/100 mg comp.'])[0].amount, 250, 'comprimido combinado sin unidad delante');
  const c = { amount: { lo: 80, hi: 90 }, unit: 'mg', per: 'kg/día', freqs: [8, 12], freq: 8, duration: '10 días', maxDay: '3 g', route: 'VO', presPref: '250 mg/5 ml susp.' };
  eq(calcText(c), '80-90 mg/kg/día cada 8-12 h, 10 días, máx 3 g/día', 'texto');
  eq(calcText({ ...c, freqs: [8, 12, 24], freq: null }), '80-90 mg/kg/día cada 8, 12 o 24 h, 10 días, máx 3 g/día', 'texto 3 frecuencias');
  const r = { route: 'VO', calc: c };
  eq(structuredCalc(r), true, 'estructurado');
  eq(structuredCalc({ ...r, calcAuto: true }), false, 'automático no');
  eq(calcPlainLine('Amoxicilina', r), 'Amoxicilina 250 mg/5 ml susp.: 80-90 mg/kg/día VO cada 8 h durante 10 días', 'sin peso');
  eq(regCalcLine('Amoxicilina', r, 20, ['250 mg/5 ml susp.']), 'Amoxicilina 250 mg/5 ml susp.: 11,3 ml VO cada 8 h durante 10 días', 'con peso');
  const t2 = { amount: { lo: 0, hi: 0 }, per: 'tramos', unit: 'ml', freqText: 'cada 20 min', presPref: '5 mg/ml sol.', brackets: [{ fromKg: 0, toKg: 10, lt: true, dose: 0.3, unit: 'ml' }, { fromKg: 10, toKg: null, gt: true, dose: 1, unit: 'ml' }] };
  eq(calcText(t2), '< 10 kg: 0,3 ml; > 10 kg: 1 ml cada 20 min', 'texto tramos');
  eq(regCalcLine('X', { route: 'Nebulizado', calc: t2 }, 15, []), 'X 5 mg/ml sol.: 1 ml Nebulizado cada 20 min', 'tramos en ml con la presentación');
  console.log('✓ v1.40.0: combinaciones, texto y líneas');
}

// v1.66.0: Fórmulas Bilbao (Ballesteros-Peña 2021, tabla 1): las del artículo, rango 55-139,9 cm, múltiplos de 0,25 kg
{
  const { kgByHeight } = await import('../../public/js/drugped.js');
  const eq = (a, b, m) => { if (a !== b) throw new Error(`${m}: ${a} ≠ ${b}`); };
  eq(kgByHeight(55), 5, '55 normal'); eq(kgByHeight(55, 'thin'), 4, '55 delgado'); eq(kgByHeight(55, 'big'), 6, '55 grande');
  eq(kgByHeight(100), 16.25, '100 normal'); eq(kgByHeight(114), 19.75, '114 normal'); eq(kgByHeight('114,9'), 20, '114,9');
  eq(kgByHeight(115), 22, '115 normal'); eq(kgByHeight(115, 'thin'), 18, '115 delgado'); eq(kgByHeight(115, 'big'), 28, '115 grande');
  eq(kgByHeight(130), 29.5, '130 normal'); eq(kgByHeight(139), 34, '139 normal'); eq(kgByHeight('139,9', 'big'), 40.5, '139,9 grande');
  eq(kgByHeight('100,5'), 16.5, 'decimal redondeado a 0,25'); eq(kgByHeight(140), 0, '140 fuera'); eq(kgByHeight(54), 0, '54 fuera');
  // mismas que la versión anterior (enteros 55-139) salvo el redondeo a 0,25
  for (let h = 55; h < 140; h++) for (const b of ['thin', 'normal', 'big']) {
    const low = h <= 114, old = (low ? 0.25 * h - 8.75 : 0.5 * h - 35.5) + (b === 'thin' ? (low ? -1 : -4) : b === 'big' ? (low ? 1 : 6) : 0);
    eq(kgByHeight(h, b), old, `igual que antes ${h} ${b}`);
  }
  console.log('✓ v1.66.0: fórmulas Bilbao');
}

// v1.67.0: Escalas → «Peso pediátrico» (estimateWeight) y peso por edad
{
  const { estimateWeight, kgByAge, PED_TYPES } = await import('../../public/js/drugped.js');
  const eq = (a, b, m) => { if (a !== b) throw new Error(`${m}: ${a} ≠ ${b}`); };
  eq(kgByAge(0, 6), 7, '6 meses'); eq(kgByAge(1), 10, '1 año'); eq(kgByAge(5), 18, '5 años'); eq(kgByAge(6), 25, '6 años');
  eq(kgByAge(12), 43, '12 años'); eq(kgByAge(13), 52, '13 años'); eq(kgByAge(15), 0, '15 años fuera');
  let r = estimateWeight({ mode: 'height', cm: '100', build: 'normal' });
  eq(r.kg, 16.25, 'talla'); eq(r.line, 'Peso estimado por talla: 16,25 kg (100 cm, complexión normal; fórmulas Bilbao)', 'línea talla');
  eq(estimateWeight({ mode: 'height', cm: '115', build: 'thin' }).kg, 18, 'talla delgado');
  eq(estimateWeight({ mode: 'height', cm: '140' }).kg, 0, '140 fuera'); eq(estimateWeight({ mode: 'height', cm: '' }).hint, 'Escribe la talla', 'vacío');
  r = estimateWeight({ mode: 'age', years: '3', months: '' });
  eq(r.kg, 14, 'edad'); eq(r.line, 'Peso estimado por edad: 14 kg (3 años; fórmula APLS)', 'línea edad');
  eq(estimateWeight({ mode: 'age', years: '13' }).line, 'Peso estimado por edad: 52 kg (13 años; fórmula BestGuess)', 'BestGuess');
  eq(estimateWeight({ mode: 'age', years: 'x' }).kg, 0, 'edad no válida');
  r = estimateWeight({ mode: 'approx', type: 4 }); eq(r.kg, PED_TYPES[4][2], 'aproximado'); eq(r.src, 'aproximado · Preescolar', 'origen');
  eq(estimateWeight({ mode: 'approx', type: null }).kg, 0, 'sin tipo');
  console.log('✓ v1.67.0: peso pediátrico en Escalas');
}

// v2.47.0: dosis en gotas (metamizol 500 mg/ml gotas orales: 20 gotas = 1 ml, 1 gota = 25 mg)
{
  const P = await import('../../public/js/drugped.js');
  const o = presOptions(['500 mg/ml gotas orales'])[0];
  assert.equal(o.drops, 20);
  let x = doseCalc(normCalc({ amount: { lo: 20, hi: 20 }, unit: 'mg', per: 'kg/dosis', freqs: [8], freq: 8 }), { kg: 10, freq: 8, pres: o });
  assert.equal(x.drops, 8); assert.equal(doseMain(x), '8 gotas (200 mg)'); assert.equal(P.reportDose(x), '8 gotas');
  x = doseCalc(normCalc({ amount: { lo: 1, hi: 1 }, unit: 'gotas', per: 'kg/dosis', freqs: [8], freq: 8 }), { kg: 12, freq: 8, pres: o });
  assert.equal(x.drops, 12); assert.equal(doseMain(x), '12 gotas (300 mg)');
  assert.equal(P.dropsPerMl('Gotas 1 ml = 25 gotas'), 25);
  console.log('✓ v2.47.0: gotas');
}
{ // v2.120.0: errores de lectura que daban dosis 10-1000 veces mayores
  const P = await import('../../public/js/drugped.js');
  assert.equal(P.parseNum(0.025), 0.025); assert.equal(P.parseNum('2.500'), 2500); assert.equal(P.parseNum('0.025'), 0.025);
  assert.deepEqual(P.normCalc({ amount: { lo: 0.025, hi: 0.05 }, unit: 'mg', per: 'kg/dosis' }).amount, { lo: 0.025, hi: 0.05 });
  assert.deepEqual(P.calcsFromText('0,025-0,05 mg/kg')[0].calc.amount, { lo: 0.025, hi: 0.05 });
  const ad = P.calcsFromText('0,1 ml/kg de solución 1:10.000 (10 microgramos/kg)')[0].calc;
  assert.equal(ad.unit, 'mcg'); assert.equal(ad.amount.lo, 10);
  assert.equal(P.calcsFromText('2,5-10 µg/kg/min')[0].calc.per, 'kg/min');
  console.log('✓ v2.120.0: 0,025 mg/kg · ml/kg de una dilución · µg/kg/min');
}
