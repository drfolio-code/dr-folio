// v2.87.0: ¿mismo principio activo? (drugcanon.js) · node --import ./tools/cima/stub-loader.mjs tools/tests/drugcanon.test.mjs
import assert from 'node:assert/strict';
const { sameActive, isActiveOf, altTerms, brandClean } = await import('../../public/js/drugcanon.js');
const yes = [['Cloruro sódico', 'sodio cloruro'], ['Sulfato de magnesio', 'magnesio sulfato'], ['Bicarbonato sódico 1 M', 'sodio bicarbonato'],
  ['Gluconato cálcico 10%', 'calcio gluconato'], ['Cloruro potásico', 'potasio cloruro'], ['Sulfato ferroso', 'hierro sulfato'],
  ['Isoniacida', 'isoniazida'], ['Flumazenilo', 'flumazenil'], ['Risedronato', 'ácido risedrónico'], ['Valproato sódico', 'ácido valproico'],
  ['Insulina NPH', 'insulina isófana (NPH)'], ['Insulina aspart', 'insulina asparta'], ['Vitamina D3 (colecalciferol)', 'colecalciferol'],
  ['Polietilenglicol (macrogol)', 'macrogol 4000'], ['Clorazepato dipotásico', 'clorazepato dipotasio'], ['Adrenalina', 'epinefrina'],
  ['Enoxaparina', 'enoxaparina sodio'], ['Cefuroxima axetilo', 'cefuroxima'], ['Amoxicilina-clavulánico', 'amoxicilina + ácido clavulánico'],
  ['Calcio/colecalciferol', 'calcio carbonato + colecalciferol'], ['Ringer lactato', 'solución de Ringer lactato'], ['Povidona yodada', 'povidona iodada'],
  ['Atovacuona/proguanil', 'proguanilo + atovacuona'], ['Oxígeno medicinal', 'oxigeno gaseoso'], ['Lisdenxanfetamina', 'lisdexanfetamina']];
for (const [a, b] of yes) assert.equal(sameActive(a, b), true, `${a} = ${b}`);
const no = [['Glucosa', 'glucosamina'], ['Cloruro sódico', 'potasio cloruro'], ['Insulina aspart', 'insulina asparta bifásica'], ['Insulina NPH', 'insulina isófana bifásica'],
  ['Sulfato de magnesio', 'magnesio'], ['Morfina', 'apomorfina'], ['Ácido acetilsalicílico', 'acetilsalicilato de lisina'], ['Ringer lactato', 'solución de Ringer'],
  ['Omeprazol', 'esomeprazol'], ['Prednisolona', 'metilprednisolona'], ['Carbón activado', 'calcio carbonato'], ['Amoxicilina/ácido clavulánico', 'amoxicilina'],
  ['Fentanilo', 'remifentanilo'], ['Atropina', 'somatropina'], ['Cetirizina', 'levocetirizina']];
for (const [a, b] of no) assert.equal(sameActive(a, b), false, `${a} ≠ ${b}`);
assert.equal(isActiveOf('Complejo protrombínico', { vtm: { nombre: 'multicomponente' }, nombre: 'BERIPLEX 500 UI' }), true);
assert.equal(isActiveOf('Enema de fosfatos', { vtm: { nombre: 'dihidrógenofosfato sodio + hidrógenofosfato disodio' }, nombre: 'ENEMA CASEN' }), true);
assert.deepEqual(altTerms('Cloruro potásico').slice(0, 1), ['potasio']);
assert.ok(altTerms('Flumazenilo').includes('flumazenil') && altTerms('Isoniacida').includes('isoniazida') && altTerms('Polietilenglicol (macrogol)')[0] === 'macrogol');
const br = [['Adrenalina B. Braun', 'Adrenalina', ''], ['Hidrocloruro De Efedrina Altan', 'Efedrina', ''], ['Acido Acetilsalicilico Aristo', 'Ácido acetilsalicílico', ''],
  ['Suero Glucosado Vitulia', 'Glucosa', ''], ['Vitamina D3 Kern Pharma', 'Colecalciferol (vitamina D3)', ''], ['Dolocatil Codeina 500/', 'Codeína/paracetamol', 'Dolocatil Codeina'],
  ['Risperdal Consta,', 'Risperidona', 'Risperdal Consta'], ['Lantus Solostar', 'Insulina glargina', 'Lantus'], ['A.A.S.', 'Ácido acetilsalicílico', 'A.A.S.'],
  ['Enema Casen', 'Enema de fosfatos', 'Enema Casen'], ['Isopto B12', 'Cianocobalamina (vitamina B12)', 'Isopto B12'], ['Glucosmon R50', 'Glucosa', 'Glucosmon R50'],
  ['Nolotil', 'Metamizol', 'Nolotil'], ['Cinfamucol Acetilcisteína', 'N-acetilcisteína', 'Cinfamucol Acetilcisteína']];
for (const [b, n, r] of br) assert.equal(brandClean(b, n), r, `${b} (${n})`);
console.log('drugcanon OK');
