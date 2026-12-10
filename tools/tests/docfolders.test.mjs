// Pruebas de las carpetas de documentos (v2.6.0). Ejecutar: node tools/tests/docfolders.test.mjs
import assert from 'node:assert/strict';
import { reprefix, allPaths, childrenOf, directIn, renameSaved, dropSaved, canMoveInto, joinPath, parentOf, nameOf, isUnder } from '../../public/js/docfolders.js';

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('✓', name); };
t('rutas', () => {
  assert.equal(joinPath('Urgencias', 'Cardio'), 'Urgencias › Cardio');
  assert.equal(joinPath('', 'A/B'), 'A B');
  assert.equal(parentOf('A › B › C'), 'A › B');
  assert.equal(nameOf('A › B › C'), 'C');
  assert.ok(isUnder('A › B', 'A')); assert.ok(!isUnder('AB', 'A')); assert.ok(isUnder('X', ''));
});
t('cambiar principio', () => {
  assert.equal(reprefix('A › B › C', 'A › B', 'X'), 'X › C');
  assert.equal(reprefix('A › B', 'A › B', 'X › Y'), 'X › Y');
  assert.equal(reprefix('A › B', 'A', ''), 'B');
  assert.equal(reprefix('AB › C', 'A', 'X'), 'AB › C');
});
t('árbol', () => {
  const docs = ['Urgencias › Cardio', 'Urgencias › Cardio', 'Urgencias', '', 'Pediatría › Resp › Asma'];
  assert.deepEqual([...allPaths(docs, ['Vacía'])].sort(), ['Pediatría', 'Pediatría › Resp', 'Pediatría › Resp › Asma', 'Urgencias', 'Urgencias › Cardio', 'Vacía']);
  const root = childrenOf('', docs, ['Vacía']);
  assert.deepEqual(root.map((c) => [c.name, c.count, c.subs]), [['Pediatría', 1, 1], ['Urgencias', 3, 1], ['Vacía', 0, 0]]);
  assert.deepEqual(childrenOf('Urgencias', docs).map((c) => c.name), ['Cardio']);
  assert.deepEqual(directIn('Urgencias', docs), [2]);
  assert.deepEqual(directIn('', docs), [3]);
});
t('guardadas', () => {
  assert.deepEqual(renameSaved(['A', 'A › B', 'C'], 'A', 'Z'), ['Z', 'Z › B', 'C']);
  assert.deepEqual(dropSaved(['A', 'A › B', 'C'], 'A'), ['C']);
  assert.ok(canMoveInto('A › B', 'C')); assert.ok(!canMoveInto('A', 'A › B')); assert.ok(!canMoveInto('A › B', 'A'));
});
console.log(`${n} pruebas correctas`);
