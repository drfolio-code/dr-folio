// node tools/tests/drugft.test.mjs — ficha técnica de CIMA (v2.30.0)
import assert from 'node:assert/strict';
import { ftTerm, ftSearchable, pickFt, findFt, hasFt, matchPresFt, strengthOf, famOf, cleanPresFt, nregOf } from '../../public/js/drugft.js';

const med = (nreg, nombre, vtm, vias, { gen = false, ft = true } = {}) => ({
  nregistro: nreg, nombre, comerc: true, generico: gen, vtm: { nombre: vtm }, viasAdministracion: vias.map((n) => ({ nombre: n })),
  docs: ft ? [{ tipo: 1, url: `https://cima.aemps.es/cima/pdfs/ft/${nreg}/FT_${nreg}.pdf`, urlHtml: `https://cima.aemps.es/cima/dochtml/ft/${nreg}/FT_${nreg}.html` }] : []
});
let n = 0;
const t = (name, fn) => { fn(); n++; };

t('términos', () => {
  assert.equal(ftTerm('Paracetamol'), 'Paracetamol');
  assert.equal(ftTerm('Adrenalina'), 'epinefrina');
  assert.equal(ftTerm('Fentanilo transdérmico'), 'Fentanilo');
  assert.equal(ftTerm('Ácido tranexámico'), 'tranexamico');
  assert.equal(ftTerm('Amoxicilina/clavulánico'), 'Amoxicilina');
  assert.equal(ftTerm('Cloruro sódico 0,9%'), 'sodio cloruro');
  assert.ok(!ftSearchable('Vacuna triple vírica'));
  assert.ok(ftSearchable('Midazolam'));
});
t('elige un solo principio activo, de la vía de la ficha', () => {
  const res = [
    med(1, 'ACTRON COMPUESTO', 'paracetamol y cafeina y acetilsalicilico acido', ['VÍA ORAL']),
    med(2, 'APIRETAL 100 MG/ML', 'paracetamol', ['VÍA ORAL']),
    med(3, 'PARACETAMOL B.BRAUN 10 MG/ML', 'paracetamol', ['VÍA INTRAVENOSA'], { gen: true }),
    med(4, 'SIN FT', 'paracetamol', ['VÍA ORAL'], { ft: false })
  ];
  assert.equal(pickFt(res, { term: 'paracetamol', groups: ['Oral'] }).nregistro, '2');
  assert.equal(pickFt(res, { term: 'paracetamol', groups: ['Inyectable', 'Oral'] }).nregistro, '3');
  assert.match(pickFt(res, { term: 'paracetamol' }).url, /dochtml\/ft\/\d\/FT_\d\.html$/);
  assert.equal(pickFt([res[0], res[3]], { term: 'paracetamol' }), null);
});
t('celecoxib: no un nombre de fantasía', () => {
  const res = [
    med('63891', 'ARTILOG 200 mg CAPSULAS DURAS', 'celecoxib', ['VÍA ORAL']),
    med('83261', 'AXATAL 200 MG CÁPSULAS DURAS EFG', 'celecoxib', ['VÍA ORAL'], { gen: true }),
    med('63073', 'CELEBREX 200 MG CAPSULAS DURAS', 'celecoxib', ['VÍA ORAL']),
    med('78565', 'CELECOXIB CINFA 200 MG CAPSULAS DURAS EFG', 'celecoxib', ['VÍA ORAL'], { gen: true }),
    med('BE212317IP', 'CELEBREX IMPORTACION', 'celecoxib', ['VÍA ORAL']),
    med('89051', 'VELYNTRA 44 MG/56 MG', 'tramadol + celecoxib', ['VÍA ORAL'])
  ];
  assert.equal(pickFt(res, { term: 'Celecoxib', groups: ['Oral'] }).nregistro, '78565');
  assert.equal(pickFt(res, { term: 'Celecoxib', groups: ['Oral'], brands: ['Celebrex'] }).nregistro, '78565'); // v2.46.0: la del principio activo
  assert.equal(pickFt(res, { term: 'Celecoxib' }).nombre, 'Celecoxib Cinfa 200 mg capsulas duras EFG');
});
t('busca en varias páginas', async () => {
  const pages = { 1: Array.from({ length: 25 }, (_, i) => med(100 + i, 'COMBO', 'paracetamol y tramadol', ['VÍA ORAL'])), 2: [med(9, 'PARACETAMOL EFG', 'paracetamol', ['VÍA ORAL'], { gen: true })] };
  const fake = async (u) => { const p = new URL(u).searchParams.get('pagina'); return { ok: true, json: async () => ({ totalFilas: 26, resultados: pages[p] || [] }) }; };
  const p = await findFt('Paracetamol', ['Oral'], fake);
  assert.equal(p.nregistro, '9');
});
t('hasFt', () => {
  assert.ok(hasFt({ resources: [{ kind: 'ft', url: 'https://x' }] }));
  assert.ok(!hasFt({ resources: [{ kind: 'web', url: 'https://x' }] }));
});
t('una ficha técnica por presentación', () => {
  const mk = (n, nombre, forma, gen = false) => ({ ...med(n, nombre, 'midazolam', ['VÍA INTRAVENOSA']), generico: gen, formaFarmaceuticaSimplificada: { nombre: forma } });
  const res = [
    mk(1, 'MIDAZOLAM ACCORD 5 MG/ML SOLUCION INYECTABLE EFG', 'SOLUCION INYECTABLE', true),
    mk(2, 'DORMICUM 15 MG/3 ML SOLUCION INYECTABLE', 'SOLUCION INYECTABLE'),
    mk(3, 'MIDAZOLAM NORMON 1 MG/ML SOLUCION INYECTABLE EFG', 'SOLUCION INYECTABLE', true),
    mk(4, 'BUCCOLAM 7,5 MG SOLUCION BUCAL', 'SOLUCION BUCAL'),
    mk(5, 'MIDAZOLAM KERN 7,5 MG COMPRIMIDOS', 'COMPRIMIDO', true)
  ];
  const d = { name: 'Midazolam', brands: ['Dormicum'], presentations: ['15 mg/3 ml amp', '5 mg/5 ml amp', '7,5 mg comp.', '50 mg/10 ml vial'] };
  const m = matchPresFt(res, d, 'midazolam', (p) => (p === '15 mg/3 ml amp' ? ['Dormicum'] : []));
  const by = Object.fromEntries(m.map((x) => [x.p, x.n]));
  assert.equal(by['15 mg/3 ml amp'], '1');     // v2.46.0: misma concentración, la del principio activo antes que la marca
  assert.equal(by['5 mg/5 ml amp'], '3');      // 1 mg/ml
  assert.equal(by['7,5 mg comp.'], '5');       // comprimido, no la solución bucal
  assert.equal(by['50 mg/10 ml vial'], '1');   // 5 mg/ml: el genérico del principio activo
  assert.equal(famOf('100 mg/ml sol. oral'), 'liq');
  assert.equal(strengthOf('2% amp').perMl, 20);
  assert.equal(nregOf('https://cima.aemps.es/cima/dochtml/ft/63936/FT_63936.html'), '63936');
  assert.equal(cleanPresFt([{ p: 'x', url: 'https://evil.com' }, { p: 'y', n: '12', url: 'https://cima.aemps.es/a' }]).length, 1);
});
await new Promise((r) => setTimeout(r, 50));
console.log(`${n} pruebas OK`);

// v2.33.0: syncPresFt
{
  const { syncPresFt } = await import('../../public/js/drugft.js');
  const L = [{ p: '15 mg/3 ml amp', n: '2', url: 'https://cima.aemps.es/x' }, { p: '7,5 mg comp.', n: '5', url: 'https://cima.aemps.es/y' }];
  const r1 = syncPresFt(L, new Map(), ['15 mg/3 ml amp']);
  if (r1.length !== 1 || r1[0].p !== '15 mg/3 ml amp') throw new Error('borrar');
  const r2 = syncPresFt(L, new Map([['15 mg/3 ml amp', '15 mg/3 ml ampolla']]), ['15 mg/3 ml ampolla', '7,5 mg comp.']);
  if (r2.length !== 2 || r2[0].p !== '15 mg/3 ml ampolla') throw new Error('renombrar igual');
  const r3 = syncPresFt(L, new Map([['15 mg/3 ml amp', '50 mg/10 ml amp']]), ['50 mg/10 ml amp', '7,5 mg comp.']);
  if (r3.length !== 1 || r3[0].p !== '7,5 mg comp.') throw new Error('renombrar otra dosis');
  const r4 = syncPresFt(L, new Map([['7,5 mg comp.', '7,5 mg sobres']]), ['15 mg/3 ml amp', '7,5 mg sobres']);
  if (r4.length !== 1) throw new Error('otra forma');
  console.log('ok syncPresFt');
}

// v2.36.0: trozos resaltados al leer un apartado
{
  const { ftTokens, ftLabelTone } = await import('../../public/js/drugft.js');
  const k = (t) => ftTokens(t).filter((x) => x.k).map((x) => `${x.k}:${x.t}${x.sec ? '>' + x.sec : ''}`);
  const a = k('La dosis es de 600 mg cada 6 a 8 horas. La dosis máxima diaria es de 2.400 mg (ver sección 4.4).');
  console.assert(JSON.stringify(a) === JSON.stringify(['dose:600 mg', 'dose:cada 6 a 8 horas', 'warn:dosis máxima diaria', 'dose:2.400 mg', 'ref:sección 4.4>4.4']), a);
  const b = k('De 40 a 90 mg/kg/día en dosis divididas. Está contraindicado en niños.');
  console.assert(JSON.stringify(b) === JSON.stringify(['dose:40 a 90 mg/kg/día', 'warn:contraindicado']), b);
  console.assert(ftTokens('Tome 1 comprimido con agua.').some((x) => x.k === 'dose' && x.t === '1 comprimido'));
  console.assert(!ftTokens('En 2019 se publicó.').some((x) => x.k));
  console.assert(ftTokens('sin nada').map((x) => x.t).join('') === 'sin nada');
  console.assert(ftLabelTone('Población pediátrica') === 'pink' && ftLabelTone('Insuficiencia renal') === 'amber' && ftLabelTone('Adultos') === 'blue');
  console.log('ftTokens OK');
}

// v2.38.0: fechas y comprobación
{
  const { ftDates, ftDiff, ftCheckDue, cleanFtInfo } = await import('../../public/js/drugft.js');
  const r = [{ nregistro: '1', comerc: true, docs: [{ tipo: 1, urlHtml: 'x', fecha: 100 }] }, { nregistro: '2', comerc: true, docs: [{ tipo: 1, url: 'y', fecha: 300 }] }];
  const dt = ftDates(r);
  console.assert(dt['1'] === 100 && dt['2'] === 300, dt);
  const df = ftDiff(['1', '2', '3'], { 1: 100, 2: 200 }, dt);
  console.assert(JSON.stringify(df) === JSON.stringify({ renewed: ['2'], gone: ['3'] }), df);
  console.assert(ftCheckDue({}) && !ftCheckDue({ ftInfo: { chk: Date.now() } }));
  console.assert(JSON.stringify(cleanFtInfo({ chk: 5, dates: { 1: 2, x: 3 }, gone: ['4', 'z'] })) === JSON.stringify({ chk: 5, dates: { 1: 2 }, gone: ['4'] }));
  console.log('ftDates OK');
}
{
  const { ftTokens, ftFreqTone } = await import('../../public/js/drugft.js');
  const k = (t, o) => ftTokens(t, o).filter((x) => x.k).map((x) => `${x.k}:${x.t}`);
  assert.deepEqual(k('riesgo de shock anafiláctico y convulsiones', { sev: true }), ['sev:shock anafiláctico', 'sev:convulsiones']);
  assert.deepEqual(k('riesgo de shock anafiláctico y convulsiones'), []); // fuera de 4.3/4.4/4.8… no se marcan
  assert.deepEqual(k('No se deben acoplar agujas'), ['warn:No se deben']);
  assert.equal(ftFreqTone('Muy frecuentes'), 'f1'); assert.equal(ftFreqTone('Poco frecuentes'), 'f3');
  assert.equal(ftFreqTone('Frecuencia no conocida'), 'f6'); assert.equal(ftFreqTone('Raras'), 'f4');
  console.log('ftTokens sev OK');
}

// v2.67.0: dosis de cada componente en combinaciones
{
  const { comboDose } = await import('../../public/js/drugft.js');
  const t = comboDose('5 mcg/7,2 mcg/160 mcg inhalador', 'Budesonida/glicopirronio/formoterol');
  if (t.parts.map((p) => `${p.n} ${p.a}`).join(', ') !== 'Formoterol 5 µg, Glicopirronio 7,2 µg, Budesonida 160 µg') throw new Error('trixeo ' + JSON.stringify(t));
  const s = comboDose('160 mcg/4,5 mcg/inhalación polvo para inhalación', 'Budesonida/formoterol');
  if (s.per !== '' || s.parts[1].a !== '4,5 µg') throw new Error('symbicort');
  if (comboDose('250 mg/62,5 mg/5 ml susp', 'Amoxicilina/ácido clavulánico').per !== '5 mL') throw new Error('amoxi-clav');
  if (comboDose('15 mg/3 ml amp', 'Midazolam') || comboDose('250 mg/5 ml susp', 'Amoxicilina')) throw new Error('no combo');
  console.log('comboDose OK');
}
