// node tools/tests/drugft.test.mjs — ficha técnica de CIMA (v2.30.0)
import assert from 'node:assert/strict';
import { ftTerm, ftSearchable, pickFt, findFt, hasFt } from '../../public/js/drugft.js';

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
t('busca en varias páginas', async () => {
  const pages = { 1: [med(1, 'COMBO', 'paracetamol y tramadol', ['VÍA ORAL'])], 2: [med(9, 'PARACETAMOL EFG', 'paracetamol', ['VÍA ORAL'], { gen: true })] };
  const fake = async (u) => { const p = new URL(u).searchParams.get('pagina'); return { ok: true, json: async () => ({ totalFilas: 2, resultados: pages[p] || [] }) }; };
  const p = await findFt('Paracetamol', ['Oral'], fake);
  assert.equal(p.nregistro, '9');
});
t('hasFt', () => {
  assert.ok(hasFt({ resources: [{ kind: 'ft', url: 'https://x' }] }));
  assert.ok(!hasFt({ resources: [{ kind: 'web', url: 'https://x' }] }));
});
await new Promise((r) => setTimeout(r, 50));
console.log(`${n} pruebas OK`);
