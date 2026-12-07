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

t('categorías editables (v2.1.0)', () => {
  const D = [{ id: 'urg', name: 'Urgencias' }, { id: 'ap', name: 'Atención Primaria' }];
  let s = {};
  assert.deepEqual(ST.catList(s, D).map((c) => c.id), ['urg', 'ap']);
  s = ST.applyPatch(s, ST.renameCat(s, D, 'ap', 'Primaria').patch);
  assert.equal(ST.catList(s, D)[1].name, 'Primaria');
  const r = ST.addCat(s, D, 'Tiroides');
  s = ST.applyPatch(s, r.patch);
  assert.equal(ST.catList(s, D)[2].custom, true);
  assert.equal(ST.addCat(s, D, 'tiroides').error, 'dup');
  s = ST.applyPatch(s, ST.moveCat(s, D, r.id, -1));
  assert.deepEqual(ST.catList(s, D).map((c) => c.name), ['Urgencias', 'Tiroides', 'Primaria']);
  s = ST.applyPatch(s, ST.toggleHideCat(s, D, 'urg').patch);
  assert.deepEqual(ST.visibleCats(s, D).map((c) => c.id), [r.id, 'ap']);
  // Una original nueva de la app aparece al final
  assert.equal(ST.catList(s, [...D, { id: 'x', name: 'Nueva' }]).at(-1).id, 'x');
  // Máximo de visibles
  let m = {};
  const many = Array.from({ length: ST.MAX_CATS }, (_, i) => ({ id: `d${i}`, name: `C${i}` }));
  assert.equal(ST.addCat(m, many, 'Otra').error, 'max');
  m = ST.applyPatch(m, ST.toggleHideCat(m, many, 'd0').patch);
  assert.ok(ST.addCat(m, many, 'Otra').patch);
  // Borrar una propia la quita de las escalas; restablecer conserva las propias
  const sc = { id: 'tirads', areas: ['ap'] };
  s = ST.applyPatch(s, ST.toggleScaleArea(s, sc, r.id, ST.catList(s, D).map((c) => c.id)));
  assert.deepEqual(ST.areasOf(s, sc), ['ap', r.id].sort((a, b) => ST.catList(s, D).findIndex((c) => c.id === a) - ST.catList(s, D).findIndex((c) => c.id === b)));
  s = ST.applyPatch(s, ST.deleteCat(s, D, r.id));
  assert.ok(!ST.areasOf(s, sc).includes(r.id));
  s = ST.applyPatch(s, ST.resetCats(s, D));
  assert.equal(s.cats, null);
  assert.deepEqual(ST.catList(s, D).map((c) => c.name), ['Urgencias', 'Atención Primaria']);
});

t('etiqueta en varias escalas (v2.1.0)', () => {
  let s = ST.applyPatch({}, ST.addTag({}, 'Guardia', { id: 'g' }).patch);
  s = ST.applyPatch(s, ST.setTagOn(s, 'g', ['a', 'b'], true));
  assert.deepEqual([ST.tagIdsOf(s, 'a'), ST.tagIdsOf(s, 'b')], [['g'], ['g']]);
  s = ST.applyPatch(s, ST.setTagOn(s, 'g', ['a'], false));
  assert.deepEqual(ST.tagIdsOf(s, 'a'), []);
});

console.log(`\n${n} pruebas correctas`);
