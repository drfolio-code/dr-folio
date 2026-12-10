// Pruebas de documentos con PDF o enlace (v1.79.0): Protocolos, Consentimientos y Biblioteca.
// Ejecutar: node tools/tests/docs.test.mjs
import assert from 'node:assert/strict';
import { cleanDoc, cleanFolder, cleanYear, cleanTags, isOld, docMatches, sortDocs, subGroups, tagCounts, distinct, docLine, canKeepOffline } from '../../public/js/docs.js';

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('✓', name); };
const NOW = new Date(2026, 11, 6).getTime();

t('carpetas', () => {
  assert.equal(cleanFolder('Urgencias > Cardio / Arritmias'), 'Urgencias › Cardio › Arritmias');
  assert.equal(cleanFolder('  Urgencias ›  '), 'Urgencias');
  assert.equal(cleanFolder(''), '');
});
t('año y etiquetas', () => {
  assert.equal(cleanYear('2021'), 2021);
  assert.equal(cleanYear('v3, 2019'), 2019);
  assert.equal(cleanYear('abc'), 0);
  assert.deepEqual(cleanTags('Sepsis, pediatría; sepsis'), ['Sepsis', 'pediatría']);
});
t('limpia un protocolo y una entrada de la Biblioteca', () => {
  const p = cleanDoc({ title: ' Dolor torácico ', url: 'javascript:alert(1)', fileId: 'bad id!', fileName: 'x.pdf', folder: 'Urg>Cardio', pinned: 'si', kind: 'x' }, 'protocols');
  assert.deepEqual(p, { title: 'Dolor torácico', tags: [], year: 0, url: '', fileId: '', fileName: '', fileSize: 0, note: '', use: 'consult', placeId: '', folder: 'Urg › Cardio', pinned: false });
  const l = cleanDoc({ title: 'Guía FA', url: 'drive.google.com/file/d/1', kind: 'libro', favorite: true, society: 'ESC', specialty: 'Cardio' }, 'library');
  assert.equal(l.url, 'https://drive.google.com/file/d/1');
  assert.equal(l.kind, 'libro'); assert.equal(l.favorite, true); assert.equal(l.pinned, undefined); assert.equal(l.placeId, undefined);
  assert.equal(cleanDoc({ kind: 'nada' }, 'library').kind, 'guia');
  assert.equal(cleanDoc({ specialty: 'Trauma' }, 'consents').specialty, 'Trauma');
});
t('aviso de más de 4 años', () => {
  assert.equal(isOld({ year: 2022 }, NOW), false);
  assert.equal(isOld({ year: 2021 }, NOW), true);
  assert.equal(isOld({ year: 0 }, NOW), false);
});
t('buscar, ordenar y agrupar', () => {
  const docs = [
    { id: 'a', title: 'Sepsis', folder: 'Urgencias › Infecciosas', tags: ['adultos'], year: 2020 },
    { id: 'b', title: 'Asma', folder: '', pinned: true, tags: ['Pediatría'] },
    { id: 'c', title: 'Bronquiolitis', folder: 'Pediatría', tags: ['pediatria'], url: 'https://x.es/b.pdf' }
  ];
  assert.ok(docMatches(docs[0], ['infecciosas']));
  assert.ok(docMatches(docs[0], ['2020']));
  assert.ok(docMatches(docs[1], ['hospital'], 'Hospital Clínico'));
  assert.deepEqual(sortDocs(docs, 'protocols').map((d) => d.id), ['b', 'c', 'a']);
  assert.deepEqual(subGroups(docs, 'protocols').map((g) => g.key), ['', 'Pediatría', 'Urgencias › Infecciosas']);
  assert.deepEqual(tagCounts(docs).map((x) => `${x.name}:${x.n}`), ['adultos:1', 'Pediatría:2']);
  assert.deepEqual(distinct(docs, 'folder'), ['Pediatría', 'Urgencias › Infecciosas']);
  assert.equal(docLine({ title: 'Guía', year: 2024, url: 'https://a.es' }), 'Guía (2024) — https://a.es');
  assert.equal(canKeepOffline(docs[2]), true);
  assert.equal(canKeepOffline({ url: 'https://drive.google.com/file/d/1/view' }), true);
  assert.equal(canKeepOffline({}), false);
  assert.equal(canKeepOffline({ fileId: 'f1' }), true);
});
console.log(`${n} pruebas OK`);
// v2.6.3
import { suggestFrom, useOf, cleanSheet } from '../../public/js/docs.js';
{
  const s = suggestFrom('sca_pediatria-2024.pdf', ['Cardiología', 'Cardiología › SCA', 'Pediatría'], ['pediatría', 'alta']);
  assert.equal(s.folder, 'Cardiología › SCA'); assert.deepEqual(s.tags, ['pediatría']);
  assert.equal(suggestFrom('documento.pdf', ['Cardiología'], ['alta']).folder, '');
  assert.equal(cleanDoc({ title: 'x' }, 'consents').use, 'sign');
  assert.equal(useOf({}, 'protocols').id, 'consult');
  const h = cleanSheet({ title: 'Dieta', lang: 'ar', audience: 'ped', placeId: '', use: 'print', body: 'a' });
  assert.equal(h.lang, 'ar'); assert.equal(h.audience, 'ped'); assert.equal(h.use, 'print'); assert.equal(h.body, 'a');
  assert.equal(cleanSheet({ lang: 'xx' }).lang, 'es');
  console.log('✓ v2.6.3: uso, idioma, sugerencias');
}
