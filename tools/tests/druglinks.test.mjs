// Pruebas de la detección de fármacos en notas y prerredactados (v1.58.0).
// Ejecutar: node tools/tests/druglinks.test.mjs
import assert from 'node:assert/strict';
import { buildNameIndex, findDrugMentions, nameKey } from '../../public/js/druglinks.js';

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('✓', name); };
const drugs = [
  { id: 'para', name: 'Paracetamol', brands: ['Apiretal', 'Gelocatil', 'Efferalgan'] },
  { id: 'paraP', name: 'Paracetamol', brands: ['Apiretal'], profile: 'ped' },
  { id: 'ac', name: 'Ácido acetilsalicílico', brands: ['Adiro', 'Aspirina'] },
  { id: 'amc', name: 'Amoxicilina/Ácido clavulánico', brands: ['Augmentine'] },
  { id: 'amx', name: 'Amoxicilina', brands: [] },
  { id: 'ibu', name: 'Ibuprofeno', brands: ['Dalsy', 'Gel'] },
  { id: 'old', name: 'Metamizol', brands: ['Nolotil'], trashed: true }
];
const idx = buildNameIndex(drugs, '');
const ids = (s) => findDrugMentions(s, idx).map((m) => `${m.id}:${s.slice(m.start, m.end)}`);

t('clave sin tildes ni mayúsculas', () => assert.equal(nameKey('Ácido Acetilsalicílico®'), 'acido acetilsalicilico'));
t('palabra completa, sin tildes', () => assert.deepEqual(ids('Dar PARACETAMOL o paracetamolito'), ['para:PARACETAMOL']));
t('marcas', () => assert.deepEqual(ids('Apiretal 100 mg/ml y adiro.'), ['para:Apiretal', 'ac:adiro']));
t('nombre de varias palabras, el más largo gana', () => {
  assert.deepEqual(ids('ácido acetilsalicílico 100'), ['ac:ácido acetilsalicílico']);
  assert.deepEqual(ids('amoxicilina/ácido clavulánico 875'), ['amc:amoxicilina/ácido clavulánico']);
  assert.deepEqual(ids('amoxicilina 500'), ['amx:amoxicilina']);
});
t('no une palabras separadas por puntuación', () => assert.deepEqual(ids('amoxicilina. Ácido clavulánico'), ['amx:amoxicilina']));
t('< 4 letras y palabras genéricas no cuentan', () => assert.deepEqual(ids('gel de dalsy'), ['ibu:dalsy']));
t('papelera fuera', () => assert.deepEqual(ids('Nolotil'), []));
t('perfil activo gana', () => {
  assert.equal(findDrugMentions('Apiretal', buildNameIndex(drugs, 'ped'))[0].id, 'paraP');
  assert.equal(findDrugMentions('Apiretal', buildNameIndex(drugs, ''))[0].id, 'para');
});
t('rápido con un índice grande', () => {
  const many = Array.from({ length: 3000 }, (_, i) => ({ id: `d${i}`, name: `Farmaco${i} compuesto`, brands: [`Marca${i}`] }));
  const ix = buildNameIndex(many);
  const txt = 'El paciente toma Marca12 y farmaco99 compuesto cada 8 horas. '.repeat(2000);
  const t0 = Date.now();
  const r = findDrugMentions(txt, ix);
  assert.equal(r.length, 4000);
  assert.ok(Date.now() - t0 < 1000);
});
console.log(`\n${n} pruebas OK`);
