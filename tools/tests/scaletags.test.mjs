// Pruebas de las etiquetas de Escalas (v1.76.0): node tools/tests/scaletags.test.mjs
import assert from 'node:assert/strict';
import * as ST from '../../public/js/scaletags.js';

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('✓', name); };
const sc = { id: 'heart', areas: ['urg', 'cv'] };
const AREAS = ['urg', 'ap', 'cv', 'ped', 'ger', 'sm', 'calc'];

t('crear sin repetir nombre (sin tildes ni mayúsculas)', () => {
  let s = { fav: ['gcs'] };
  const a = ST.addTag(s, '  Guardia  ', { id: 'g' });
  s = ST.applyPatch(s, a.patch);
  assert.deepEqual(ST.tagList(s).map((x) => x.name), ['Guardia']);
  assert.ok(ST.tagList(s)[0].color);
  const b = ST.addTag(s, 'guárdia');
  assert.equal(b.patch, null); assert.equal(b.id, 'g'); assert.ok(b.existed);
  assert.equal(ST.addTag(s, '   ').id, null);
  assert.deepEqual(s.fav, ['gcs']); // las favoritas no se tocan
});

t('poner, quitar y contar', () => {
  let s = { tags: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }] };
  s = ST.applyPatch(s, ST.toggleScaleTag(s, 'heart', 'b'));
  s = ST.applyPatch(s, ST.toggleScaleTag(s, 'heart', 'a'));
  assert.deepEqual(ST.tagIdsOf(s, 'heart'), ['a', 'b']); // orden de la lista
  s = ST.applyPatch(s, ST.toggleScaleTag(s, 'gcs', 'a'));
  assert.deepEqual(ST.tagCounts(s, ['heart', 'gcs', 'curb']), { a: 2, b: 1 });
  s = ST.applyPatch(s, ST.toggleScaleTag(s, 'heart', 'a'));
  assert.deepEqual(ST.tagIdsOf(s, 'heart'), ['b']);
  assert.deepEqual(s.byScale.gcs, ['a']); // el parche mezcla el mapa
  assert.equal(ST.tagSearchText(s, 'heart'), 'b');
});

t('renombrar, color, orden y borrar', () => {
  let s = { tags: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], byScale: { heart: ['a', 'b'], gcs: ['a'], x: ['b'] } };
  assert.equal(ST.renameTag(s, 'a', 'b').error, 'dup');
  assert.equal(ST.renameTag(s, 'a', ' ').error, 'empty');
  s = ST.applyPatch(s, ST.renameTag(s, 'a', 'Residencia').patch);
  s = ST.applyPatch(s, ST.recolorTag(s, 'a', '#16a34a'));
  assert.deepEqual(ST.tagById(s, 'a'), { id: 'a', name: 'Residencia', color: '#16a34a' });
  s = ST.applyPatch(s, ST.moveTag(s, 'b', -1));
  assert.deepEqual(ST.tagList(s).map((x) => x.id), ['b', 'a']);
  assert.equal(ST.moveTag(s, 'b', -1), null);
  const p = ST.deleteTag(s, 'a');
  assert.deepEqual(p.byScale, { heart: ['b'], gcs: [] }); // solo las que la tenían
  s = ST.applyPatch(s, p);
  assert.deepEqual(ST.tagList(s).map((x) => x.id), ['b']);
  assert.deepEqual(ST.tagIdsOf(s, 'gcs'), []);
});

t('etiquetas borradas o rotas no salen', () => {
  const s = { tags: [{ id: 'a', name: 'A' }, null, { id: 'a', name: 'dup' }, { id: 'c', name: '' }], byScale: { heart: ['a', 'zz'] } };
  assert.deepEqual(ST.tagList(s).map((x) => x.id), ['a']);
  assert.deepEqual(ST.tagIdsOf(s, 'heart'), ['a']);
  assert.deepEqual(ST.tagList(undefined), []);
});

t('categorías a mano y restablecer', () => {
  let s = {};
  assert.deepEqual(ST.areasOf(s, sc, AREAS), ['urg', 'cv']);
  s = ST.applyPatch(s, ST.toggleScaleArea(s, sc, 'ap', AREAS));
  assert.deepEqual(ST.areasOf(s, sc, AREAS), ['urg', 'ap', 'cv']);
  assert.ok(ST.areasChanged(s, sc));
  assert.equal(ST.changedAreaCount(s), 1);
  s = ST.applyPatch(s, ST.toggleScaleArea(s, sc, 'ap', AREAS)); // vuelve a la original → null
  assert.equal(s.areas.heart, null);
  assert.ok(!ST.areasChanged(s, sc));
  s = ST.applyPatch(s, ST.toggleScaleArea(s, sc, 'urg', AREAS));
  s = ST.applyPatch(s, ST.toggleScaleArea(s, sc, 'cv', AREAS));
  assert.deepEqual(ST.areasOf(s, sc, AREAS), []); // sin categorías: solo en «Todas»
  s = ST.applyPatch(s, ST.resetAllAreas(s));
  assert.deepEqual(ST.areasOf(s, sc, AREAS), ['urg', 'cv']);
  assert.equal(ST.changedAreaCount(s), 0);
});

console.log(`\n${n} pruebas correctas`);
