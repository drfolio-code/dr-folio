// Pruebas de Teléfonos (v1.78.0): números, llamar, buscar y agrupar por lugar.
// Ejecutar: node tools/tests/phones.test.mjs
import assert from 'node:assert/strict';
import { fmtNum, telHref, splitExt, callable, cleanContact, cleanPlace, contactMatches, groupContacts, contactLine } from '../../public/js/phones.js';

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('✓', name); };

t('formato de números', () => {
  assert.equal(fmtNum('976123456'), '976 123 456');
  assert.equal(fmtNum('976-12-34-56'), '976 123 456');
  assert.equal(fmtNum('+34 976123456'), '+34 976 123 456');
  assert.equal(fmtNum('976 123 456 ext. 4521'), '976 123 456 ext. 4521');
  assert.equal(fmtNum('112'), '112');
  assert.equal(fmtNum('  4521  '), '4521');
});
t('enlace para llamar', () => {
  assert.equal(telHref('976 123 456'), 'tel:976123456');
  assert.equal(telHref('+34 976 12 34 56'), 'tel:+34976123456');
  assert.equal(telHref('976123456 ext 45'), 'tel:976123456,45');
  assert.deepEqual(splitExt('976123456, 45'), { main: '976123456', ext: '45' });
  assert.equal(telHref('busca'), '');
  assert.equal(callable('112'), true);
  assert.equal(callable('12'), false);
});
t('limpia contactos y lugares', () => {
  const c = cleanContact({ name: '  Cardio ', phones: [{ num: '976 1' }, { num: '' }, null, 'x'], fav: 'si', evil: 1 });
  assert.deepEqual(c, { name: 'Cardio', placeId: '', area: '', phones: [{ num: '976 1', label: '' }], note: '', fav: false, order: 0 });
  assert.equal(cleanPlace({ kind: 'nave' }).kind, 'otro');
  assert.equal(cleanPlace({}).name, 'Lugar');
});
t('buscar por texto y por cifras', () => {
  const c = { name: 'Cardiología guardia', area: 'Urgencias', phones: [{ num: '976 765 500 ext 1234', label: 'busca' }] };
  assert.ok(contactMatches(c, ['cardio'], 'H. Miguel Servet'));
  assert.ok(contactMatches(c, ['servet'], 'H. Miguel Servet'));
  assert.ok(contactMatches(c, ['busca']));
  assert.ok(contactMatches(c, ['765']));
  assert.ok(contactMatches(c, ['1234']));
  assert.ok(!contactMatches(c, ['999']));
  assert.ok(!contactMatches(c, ['cardio', 'ucI'.toLowerCase()]));
});
t('agrupa: actual, otros, Generales, archivados', () => {
  const places = [
    { id: 'a', name: 'Hospital B', order: 2 }, { id: 'b', name: 'CS Delicias', current: true, order: 3 },
    { id: 'c', name: 'Viejo', archived: true }, { id: 'd', name: 'Hospital A', order: 1 }
  ];
  const contacts = [
    { id: '1', name: 'Z', placeId: 'a' }, { id: '2', name: 'A', placeId: 'a', area: 'Cardio' }, { id: '3', name: 'Suelto', placeId: '' },
    { id: '4', name: 'Huérfano', placeId: 'borrado' }, { id: '5', name: 'Old', placeId: 'c' }, { id: '6', name: 'Centro', placeId: 'b' }
  ];
  const g = groupContacts(contacts, places);
  assert.deepEqual(g.map((x) => x.place.name), ['CS Delicias', 'Generales', 'Hospital A', 'Hospital B', 'Viejo']);
  assert.deepEqual(g[1].items.map((x) => x.name), ['Huérfano', 'Suelto']);
  assert.deepEqual(g[3].items.map((x) => x.name), ['Z', 'A']); // sin área antes que «Cardio»
  assert.equal(g[4].archived, true);
});
t('línea para copiar', () => {
  assert.equal(contactLine({ name: 'UCI', area: 'Busca', phones: [{ num: '976123456', label: 'fijo' }, { num: '4521' }] }, 'HUMS'), 'UCI (Busca · HUMS): 976 123 456 fijo · 4521');
});
console.log(`${n} pruebas OK`);
