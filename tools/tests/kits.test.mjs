// Pruebas del Maletín (v1.60.0): caducidades, faltas, orden y lista de reposición.
// Ejecutar: node tools/tests/kits.test.mjs
import assert from 'node:assert/strict';
import { KIT_TEMPLATES, templateItems, templateFromKit, condsFromKeys, CONDS } from '../../public/js/kittemplates.js';
import {
  parseExp, fmtExp, longExp, expStatus, daysLeft, missingOf, itemState, needsRestock, summarize,
  sortItems, groupByPlace, groupByMonth, missingFromTemplate, restockLine, restockText, inventoryText, itemMatches, isChecked
} from '../../public/js/kits.js';

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('✓', name); };
const NOW = new Date(2026, 11, 4, 10, 30).getTime(); // 4 dic 2026

t('lee caducidades escritas de muchas formas', () => {
  assert.equal(parseExp('05/2027'), '2027-05');
  assert.equal(parseExp('5/27'), '2027-05');
  assert.equal(parseExp('2027-05'), '2027-05');
  assert.equal(parseExp('05-27'), '2027-05');
  assert.equal(parseExp('052027'), '2027-05');
  assert.equal(parseExp('0527'), '2027-05');
  assert.equal(parseExp('mayo 2027'), '2027-05');
  assert.equal(parseExp('May-27'), '2027-05');
  assert.equal(parseExp('sept. 2026'), '2026-09');
  assert.equal(parseExp('diciembre de 2026'), '2026-12');
  assert.equal(parseExp(''), '');
  assert.equal(parseExp('13/2027'), null);
  assert.equal(parseExp('hola'), null);
  assert.equal(fmtExp('2027-05'), '05/2027');
  assert.equal(longExp('2027-05'), 'mayo 2027');
  assert.equal(fmtExp('x'), '');
});

t('la caducidad vale hasta el último día del mes', () => {
  assert.equal(daysLeft('2026-12', NOW), 27); // 31 dic − 4 dic
  assert.equal(expStatus('2026-12', NOW).key, 'd30');
  assert.equal(expStatus('2026-11', NOW).key, 'expired');
  assert.equal(expStatus('2027-01', NOW).key, 'd90'); // 31 ene = 58 días
  assert.equal(expStatus('2027-02', NOW).key, 'd90'); // 28 feb = 86 días
  assert.equal(expStatus('2027-03', NOW).key, 'ok');  // 31 mar = 117 días
  assert.equal(expStatus('', NOW).key, 'none');
  assert.equal(expStatus('2026-12', new Date(2026, 11, 31, 23).getTime()).days, 0);
  assert.equal(expStatus('2026-12', new Date(2027, 0, 1).getTime()).key, 'expired');
  assert.equal(expStatus('2026-11', NOW).text, 'Caducado hace 4 días');
  assert.equal(expStatus('2026-12', NOW).text, 'Quedan 27 días');
  assert.equal(expStatus('2028-06', NOW).text, 'Quedan 19 meses');
});

t('faltas y estado de la fila', () => {
  assert.equal(missingOf({ qty: 3, have: 1 }), 2);
  assert.equal(missingOf({ qty: 2, have: 5 }), 0);
  assert.equal(missingOf({ qty: '3', have: '' }), 3);
  assert.equal(itemState({ qty: 3, have: 1, exp: '2028-01' }, NOW).level, 'd30'); // falta → ámbar
  assert.equal(itemState({ qty: 3, have: 3, exp: '2028-01' }, NOW).level, 'ok');
  assert.equal(itemState({ qty: 3, have: 1, exp: '2026-10' }, NOW).level, 'expired');
  assert.equal(itemState({ qty: 1, have: 1, exp: '2027-02' }, NOW).level, 'd90');
});

const items = [
  { id: 'a', name: 'Midazolam', pres: '15 mg/3 mL amp', qty: 3, have: 2, exp: '2026-10', lot: 'AB12', place: 'Bolsillo rojo' },
  { id: 'b', name: 'Adrenalina', pres: '1 mg/1 mL amp', qty: 3, have: 1, exp: '2028-05', place: 'Bolsillo rojo' },
  { id: 'c', name: 'Gasas estériles', qty: 10, have: 10, exp: '2026-12', place: 'Curas' },
  { id: 'd', name: 'Salbutamol', pres: '100 µg inhalador', qty: 1, have: 1, exp: '2027-02' },
  { id: 'e', name: 'Tijeras', qty: 1, have: 1, exp: '' }
];

t('recuentos para el aviso de Inicio', () => {
  const s = summarize(items, NOW);
  assert.equal(s.total, 5);
  assert.equal(s.expired, 1);
  assert.equal(s.d30, 1);
  assert.equal(s.d90, 1);
  assert.equal(s.none, 1);
  assert.equal(s.missing, 2);
  assert.equal(s.soon, 2);
  assert.equal(s.alerts, 3); // midazolam, adrenalina, gasas
  assert.ok(needsRestock(items[3], NOW, 'd90'));
  assert.ok(!needsRestock(items[3], NOW, 'd30'));
  assert.ok(!needsRestock(items[2], NOW, 'expired'));
});

t('orden y grupos por ubicación', () => {
  assert.deepEqual(sortItems(items, 'exp', NOW).map((x) => x.id), ['a', 'c', 'd', 'b', 'e']);
  assert.deepEqual(sortItems(items, 'name', NOW).map((x) => x.id), ['b', 'c', 'a', 'd', 'e']);
  const g = groupByPlace(sortItems(items, 'place', NOW));
  assert.deepEqual(g.map((x) => x.place), ['Bolsillo rojo', 'Curas', '']);
  assert.deepEqual(g[0].items.map((x) => x.id), ['b', 'a']);
});

t('línea de reposición', () => {
  assert.equal(restockLine(items[0], NOW), 'Midazolam 15 mg/3 mL amp: 3 (2 caducados 10/2026 · lote AB12; falta 1)');
  assert.equal(restockLine(items[1], NOW), 'Adrenalina 1 mg/1 mL amp: 2 (faltan 2)');
  assert.equal(restockLine(items[2], NOW), 'Gasas estériles: 10 (10 caducan 12/2026)');
  assert.equal(restockLine(items[3], NOW), null);
  assert.equal(restockLine(items[3], NOW, 'd90'), 'Salbutamol 100 µg inhalador: 1 (1 caduca 02/2027)');
  assert.equal(restockLine({ name: 'X', qty: 1, have: 0, exp: '2026-01' }, NOW), 'X: 1 (caducado 01/2026; falta 1)');
});

t('lista de reposición de varios maletines', () => {
  const r = restockText([{ kit: { name: 'Mochila 061' }, items }, { kit: { name: 'Vacío' }, items: [items[4]] }], NOW);
  assert.equal(r.count, 3);
  assert.equal(r.text, 'Reposición — Mochila 061 (4/12/2026)\n'
    + '- Adrenalina 1 mg/1 mL amp: 2 (faltan 2)\n'
    + '- Gasas estériles: 10 (10 caducan 12/2026)\n'
    + '- Midazolam 15 mg/3 mL amp: 3 (2 caducados 10/2026 · lote AB12; falta 1)');
  assert.equal(restockText([{ kit: { name: 'A' }, items }], NOW, 'expired').count, 2); // midazolam y adrenalina (falta)
});

t('inventario, búsqueda y revisión', () => {
  const inv = inventoryText({ name: 'Mochila' }, items, NOW);
  assert.ok(inv.includes('Bolsillo rojo:\n- Adrenalina 1 mg/1 mL amp: 1/3 · cad. 05/2028'));
  assert.ok(inv.includes('Midazolam 15 mg/3 mL amp: 2/3 · cad. 10/2026 (CADUCADO) · lote AB12'));
  assert.ok(inv.includes('Sin apartado:\n- Salbutamol'));
  assert.ok(itemMatches(items[0], ['midaz', 'rojo']));
  assert.ok(itemMatches(items[0], ['ab12']));
  assert.ok(itemMatches(items[2], ['gasas', 'curas']));
  assert.ok(!itemMatches(items[2], ['midaz']));
  assert.ok(isChecked({ checkedAt: 200 }, { reviewAt: 100 }));
  assert.ok(!isChecked({ checkedAt: 50 }, { reviewAt: 100 }));
  assert.ok(!isChecked({ checkedAt: 200 }, { reviewAt: null }));
});

t('apartados en el orden del maletín y calendario por meses', () => {
  const g = groupByPlace(items, ['Vía aérea', 'Bolsillo rojo']);
  assert.deepEqual(g.map((x) => x.place), ['Bolsillo rojo', 'Curas', '']); // sin «Vía aérea» porque salbutamol no tiene apartado
  const g2 = groupByPlace([{ place: 'B' }, { place: 'A' }, { place: 'C' }], ['C', 'A']);
  assert.deepEqual(g2.map((x) => x.place), ['C', 'A', 'B']);
  const m = groupByMonth(items);
  assert.deepEqual(m.map((x) => x.exp), ['2026-10', '2026-12', '2027-02', '2028-05', '']);
});

t('plantillas: rural del PDF, rescate y actividades de montaña', () => {
  assert.deepEqual(KIT_TEMPLATES.map((x) => x.id), ['rural', 'rescate', 'actividades']);
  for (const tpl of KIT_TEMPLATES) {
    const its = templateItems(tpl);
    assert.ok(its.length > 30, tpl.id);
    for (const it of its) {
      assert.ok(it.name && it.place && ['drug', 'material'].includes(it.kind), `${tpl.id}: ${it.name}`);
      assert.ok(Number.isInteger(it.qty) && it.qty >= 0);
    }
    // nada repetido dentro de un mismo apartado
    const keys = its.map((x) => `${x.place}|${x.name}|${x.pres}`);
    assert.equal(new Set(keys).size, keys.length, tpl.id);
  }
  const rural = templateItems(KIT_TEMPLATES[0]);
  assert.equal(rural.length, 198);
  assert.deepEqual(rural.find((x) => x.name === 'Glucagón').cond, ['fridge']);
  assert.deepEqual(rural.find((x) => x.name === 'Insulina rápida').cond, ['fridge']);
  assert.deepEqual(rural.find((x) => x.name === 'Adrenalina').cond, ['light']);
  assert.equal(rural.filter((x) => x.place === 'Fármacos vía parenteral' && x.cond.includes('light')).length, 14);
  assert.deepEqual(condsFromKeys('lzx'), ['light', 'frost']);
  assert.equal(CONDS.length, 4);
});

t('añadir desde plantilla no repite y guardar como plantilla conserva el orden', () => {
  const tplIts = templateItems(KIT_TEMPLATES[2]);
  const have = [{ name: 'paracetamol', pres: '1 G COMP' }, { name: 'Silbato', pres: '' }];
  const add = missingFromTemplate(have, tplIts);
  assert.equal(add.length, tplIts.length - 2);
  const kit = { sections: ['Fármacos', 'Curas'] };
  const its = [{ name: 'Gasas', place: 'Curas', qty: 4, kind: 'material' }, { name: 'Ibuprofeno', pres: '600 mg comp', place: 'Fármacos', qty: 10, kind: 'drug', cond: ['light'] }, { name: 'Manta', place: '', qty: 1, kind: 'material' }];
  const tpl = templateFromKit(kit, its, { id: 'x', name: 'Mío' });
  assert.deepEqual(tpl.sections.map((x) => x.name), ['Fármacos', 'Curas', 'Sin apartado']);
  const back = templateItems(tpl);
  assert.deepEqual(back.map((x) => [x.name, x.place, x.kind, x.cond.join()]), [['Ibuprofeno', 'Fármacos', 'drug', 'light'], ['Gasas', 'Curas', 'material', ''], ['Manta', 'Sin apartado', 'material', '']]);
});

console.log(`\n${n} pruebas del Maletín correctas`);
