// Pruebas de Teléfonos (v1.78.0): números, llamar, buscar y agrupar por lugar.
// Ejecutar: node tools/tests/phones.test.mjs
import assert from 'node:assert/strict';
import { fmtNum, telHref, splitExt, callable, cleanContact, cleanPlace, contactMatches, groupContacts, contactLine , cleanArea, areaParts, areaTree, parsePhoneImport, contactKey, sortedSeq, seqKey, reorderPlan, sortFavs } from '../../public/js/phones.js';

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
  assert.deepEqual(c, { name: 'Cardio', placeId: '', area: '', phones: [{ num: '976 1', label: '' }], note: '', fav: false, hl: null, role: null, order: 0 });
  assert.equal(cleanPlace({ kind: 'nave' }).kind, 'otro');
  assert.equal(cleanPlace({}).name, 'Lugar');
});
t('buscar por texto y por cifras', () => {
  const c = { name: 'Cardiología guardia', area: 'Urgencias', phones: [{ num: '976 765 500 ext 1234', label: 'busca' }] };
  assert.ok(contactMatches(c, ['cardio'], 'H. Miguel Servet'));
  assert.ok(!contactMatches(c, ['servet'], 'H. Miguel Servet')); // v1.99.5: solo el nombre
  assert.ok(!contactMatches(c, ['urgencias']));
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
  assert.deepEqual(g[3].items.map((x) => x.name), ['A', 'Z']); // v1.84.0: por orden de alta (igual → por nombre)
  assert.equal(g[4].archived, true);
});
t('línea para copiar', () => {
  assert.equal(contactLine({ name: 'UCI', area: 'Busca', phones: [{ num: '976123456', label: 'fijo' }, { num: '4521' }] }, 'HUMS'), 'UCI (Busca · HUMS): 976 123 456 fijo · 4521');
});
t('apartados y subapartados', () => {
  assert.equal(cleanArea('Servicios técnicos > Electromedicina'), 'Servicios técnicos › Electromedicina');
  assert.deepEqual(areaParts(' Médicos ›  Anestesia '), ['Médicos', 'Anestesia']);
  const tr = areaTree([
    { name: 'Centralita', area: '', order: 0 }, { name: 'Jefe guardia', area: 'Médicos', order: 1 },
    { name: 'Anest 1', area: 'Médicos › Anestesia', order: 2 }, { name: 'Supervisor', area: 'Enfermería', order: 3 },
    { name: 'Anest 2', area: 'médicos > anestesia', order: 4 }, { name: 'Técnico 1', area: 'Servicios técnicos › Electromedicina', order: 5 }
  ]);
  assert.deepEqual(tr.items.map((c) => c.name), ['Centralita']);
  assert.deepEqual(tr.subs.map((x) => [x.name, x.n]), [['Médicos', 3], ['Enfermería', 1], ['Servicios técnicos', 1]]);
  assert.deepEqual(tr.subs[0].subs[0].items.map((c) => c.name), ['Anest 1', 'Anest 2']);
  // v1.86.0: teléfonos y subapartados mezclados en el orden de la lista
  const st = areaTree([
    { name: 'Ing 1', area: 'ST › Ingeniería', order: 1 }, { name: 'Informática', area: 'ST', order: 2 }, { name: 'Elec 1', area: 'ST › Electro', order: 3 }, { name: 'Limpieza', area: 'ST', order: 4 }
  ]).subs[0];
  assert.deepEqual(st.seq.map((x) => (x.c ? x.c.name : `[${x.sub.name}]`)), ['[Ingeniería]', 'Informática', '[Electro]', 'Limpieza']);
});
t('importar lista', () => {
  const r = parsePhoneImport(JSON.stringify({ format: 'drfolio-telefonos', places: [{ name: 'HCU', kind: 'hospital', contacts: [
    { name: 'Centralita', numbers: ['160009'] }, { name: 'Jefe', area: 'Médicos', phones: [{ num: '710621' }, { num: '200', label: 'nº corto' }] }, { name: 'Sin número' }] }] }));
  assert.equal(r[0].place.name, 'HCU');
  assert.deepEqual(r[0].contacts.map((c) => c.name), ['Centralita', 'Jefe']);
  assert.equal(r[0].contacts[1].phones[1].label, 'nº corto');
  assert.throws(() => parsePhoneImport('no'));
  assert.equal(contactKey(r[0].contacts[1], 'p1'), 'p1|jefe|710621,200');
});
console.log(`${n} pruebas OK`);

// v1.97.0: importar comparando por número
{
  const { planMerge, numKey } = await import('../../public/js/phones.js');
  const have = [{ id: 'a', name: 'Anestesia - adjunto', phones: [{ num: '710469' }] }, { id: 'b', name: 'Seguridad', phones: [{ num: '710476' }] }, { id: 'c', name: 'Centralita', phones: [{ num: '160009' }] }];
  const r = planMerge([{ name: 'Anestesia', phones: [{ num: '710469' }] }, { name: 'Seguridad', phones: [{ num: '164920' }, { num: '710476' }] }, { name: 'Centralita', phones: [{ num: '16-0009' }] }, { name: 'Nuevo', phones: [{ num: '710237' }] }], have);
  console.assert(r.fresh.length === 1 && r.fresh[0].name === 'Nuevo', 'nuevo');
  console.assert(r.same.length === 1, 'igual (16-0009 = 160009)');
  console.assert(r.overlap.length === 2 && r.overlap[0].nameDiff && r.overlap[1].missing[0].num === '164920', 'coincide por número');
  console.assert(numKey('+34 976 466 910') === numKey('976466910'), 'prefijo');
  console.log('planMerge ok');
}

t('v1.98.0: orden de apartados y favoritos', () => {
  const items = [
    { id: 'a', name: 'Zeta', area: 'Médicos', order: 0 },
    { id: 'b', name: 'Alfa', area: 'Médicos › UCI', order: 1 },
    { id: 'c', name: 'Beta', area: 'Médicos', order: 2 },
    { id: 'd', name: 'Centralita', area: '', order: 3 }
  ].map((c) => ({ ...c, phones: [{ num: '1', label: '' }] }));
  const t = areaTree(items);
  const med = t.subs[0];
  assert.deepEqual(sortedSeq(med, 'az').map(seqKey), ['s:Médicos › UCI', 'c:c', 'c:a']);
  assert.deepEqual(sortedSeq(med).map(seqKey), ['c:a', 's:Médicos › UCI', 'c:c']);
  const plan = reorderPlan(items, 'Médicos', ['c:c', 'c:a', 's:Médicos › UCI']);
  const ord = Object.fromEntries(items.map((c) => [c.id, c.order]));
  for (const p of plan) ord[p.id] = p.order;
  assert.deepEqual(Object.entries(ord).sort((x, y) => x[1] - y[1]).map((x) => x[0]), ['c', 'a', 'b', 'd']);
  const favs = [{ id: 'x', name: 'B' }, { id: 'y', name: 'A' }, { id: 'z', name: 'C' }];
  assert.deepEqual(sortFavs(favs, 'az').map((c) => c.id), ['y', 'x', 'z']);
  assert.deepEqual(sortFavs(favs, 'manual', ['z', 'x']).map((c) => c.id), ['z', 'x', 'y']);
});

t('v1.99.0: médicos primero (residentes, adjuntos)', async () => {
  const { rankHits, docRole } = await import('../../public/js/phones.js');
  const l = [
    { id: 'a', name: 'Cardiología - vascular', area: 'Celadores' },
    { id: 'b', name: 'Cardiología - adjunto', area: 'Médicos › Especialidades médicas' },
    { id: 'c', name: 'Ecocardiografía', area: 'Pruebas e imagen' },
    { id: 'd', name: 'Cardiología - residente', area: 'Médicos › Especialidades médicas' },
    { id: 'e', name: 'Neurocirugía', area: 'Médicos › Cirugía' }
  ];
  assert.deepEqual(rankHits(l).map((c) => c.id), ['d', 'b', 'e', 'a', 'c']);
  assert.equal(docRole(l[3]), 'Residente');
  assert.equal(docRole(l[0]), '');
});

// v1.99.5: buscar solo por nombre; médicos primero y mejor coincidencia del nombre
{
  const { contactMatches, rankHits } = await import('../../public/js/phones.js');
  const M = 'Médicos › Cirugía y especialidades quirúrgicas';
  const L = [
    { name: 'Traumatología - residente', area: M, phones: [{ num: '710100' }] },
    { name: 'Neurocirugía', area: M, phones: [{ num: '710200' }] },
    { name: 'Box de cirugía', area: 'Enfermería › Urgencias', phones: [{ num: '322' }] },
    { name: 'Cirugía general - adjunto', area: M, phones: [{ num: '710300' }] },
    { name: 'Cirugía general - residente', area: M, phones: [{ num: '710400' }] },
  ];
  const w = ['cirugia'];
  const hits = L.filter((c) => contactMatches(c, w, 'HCU'));
  const names = rankHits(hits, w).map((c) => c.name);
  if (hits.some((c) => c.name.startsWith('Trauma'))) throw new Error('no debe buscar en el apartado');
  if (names.join('|') !== 'Cirugía general - residente|Cirugía general - adjunto|Neurocirugía|Box de cirugía') throw new Error(names.join('|'));
  if (!contactMatches(L[0], ['7101'], '')) throw new Error('número');
  console.log('✓ v1.99.5: buscar por nombre, cirugía general primero');
}

// v1.99.6: destacado = médicos y laboratorios clave; celadores y resto no; a mano manda
{
  const { isBusca, cleanContact } = await import('../../public/js/phones.js');
  const P = (num) => [{ num }];
  const ok = (c, v, why) => { if (isBusca(c) !== v) throw new Error(why); };
  ok({ name: 'Cardiología - residente', area: 'Médicos › Especialidades médicas', phones: P('710100') }, true, 'médico');
  ok({ name: 'Celador - urgencias (dentro)', area: 'Celadores', phones: P('710200') }, false, 'celador 710');
  ok({ name: 'Enfermería urgencias (busca)', area: 'Enfermería › Urgencias', phones: P('710300') }, false, 'enfermería 710');
  ok({ name: 'Laboratorio de urgencias (bioquímica)', area: 'Laboratorio', phones: P('163000') }, true, 'bioquímica');
  ok({ name: 'Laboratorio de hematología', area: 'Laboratorio', phones: P('163001') }, true, 'hematología');
  ok({ name: 'Microbiología - residente (busca)', area: 'Laboratorio', phones: P('710400') }, true, 'residente 710');
  ok({ name: 'Banco de sangre', area: 'Laboratorio', phones: P('163002') }, false, 'banco');
  ok({ name: 'Servet - neurocirugía (busca)', area: 'Otros hospitales y centros', phones: P('710912') }, true, 'otro hospital 710');
  ok({ name: 'Mantenimiento - electricista', area: 'Servicios › Ingeniería y mantenimiento', phones: P('710500') }, false, 'electricista');
  ok({ name: 'Celador - paritorios', area: 'Celadores', phones: P('710600'), hl: true }, true, 'a mano sí');
  ok({ name: 'Cardiología - adjunto', area: 'Médicos', phones: P('710700'), hl: false }, false, 'a mano no');
  if (cleanContact({ hl: true }).hl !== true || cleanContact({}).hl !== null) throw new Error('cleanContact hl');
  console.log('✓ v1.99.6: destacados');
}

// v1.99.7: los destacados primero
{
  const { hlFirst, rankHits } = await import('../../public/js/phones.js');
  const L = [
    { name: 'Banco de sangre', area: 'Laboratorio', phones: [{ num: '1' }] },
    { name: 'Laboratorio de hematología', area: 'Laboratorio', phones: [{ num: '2' }] },
    { name: 'Gota gruesa', area: 'Laboratorio', phones: [{ num: '3' }], hl: true },
    { name: 'Coagulación', area: 'Laboratorio', phones: [{ num: '4' }] },
  ];
  if (hlFirst(L).map((c) => c.phones[0].num).join('') !== '2341') throw new Error('hlFirst');
  if (rankHits(L, ['laboratorio']).map((c) => c.phones[0].num).join('') !== '2341') throw new Error(rankHits(L, ['laboratorio']).map((c) => c.name).join('|'));
  console.log('✓ v1.99.7: destacados primero');
}

// v1.99.9: tipo a mano
{
  const { docRank, docRole, cleanContact, isBusca } = await import('../../public/js/phones.js');
  const d = { name: 'Dermatología - residente', area: 'Médicos › Especialidades médicas', phones: [{ num: '710111' }] };
  if (docRole(d) !== 'Residente') throw new Error('auto');
  if (docRole({ ...d, role: 'adj' }) !== 'Adjunto') throw new Error('a mano');
  if (docRank({ ...d, role: 'none' }) !== 9 || isBusca({ ...d, role: 'none' })) throw new Error('none');
  if (docRole({ name: 'Celador', area: 'Celadores', role: 'res' }) !== 'Residente') throw new Error('fuera de Médicos');
  if (cleanContact({ role: 'x' }).role !== null || cleanContact({ role: 'adj' }).role !== 'adj') throw new Error('clean');
  console.log('✓ v1.99.9: tipo a mano');
}
