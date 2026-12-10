// node tools/tests/notefolders.test.mjs
import assert from 'node:assert/strict';
import { NOTE_AREAS, sameName, whereGoes } from '../../public/js/notefolders.js';
const top = (q) => { const h = whereGoes(q)[0]; return h ? (h.group ? `${h.area} › ${h.group}` : h.area) : ''; };
let n = 0; const t = (name, f) => { f(); n++; console.log('ok', name); };
t('sin repetidos', () => {
  const areas = new Set();
  for (const a of NOTE_AREAS) {
    assert.ok(!areas.has(a.area)); areas.add(a.area);
    const gs = new Set(); for (const g of a.groups) { assert.ok(!gs.has(g.name), g.name); gs.add(g.name); assert.ok(!/[/>›]/.test(g.name)); }
  }
});
t('nombres antiguos se reconocen', () => {
  const by = (n) => NOTE_AREAS.find((a) => a.area === n);
  assert.ok(sameName('Emergencias', by('Urgencias y emergencias')));
  assert.ok(sameName('diagnostico diferencial', by('Síntomas y diagnóstico diferencial')));
  assert.ok(sameName('ORL', by('Otorrinolaringología')));
  assert.ok(sameName('Ictus', by('Neurología').groups[0]));
});
t('¿dónde va?', () => {
  assert.equal(top('fibrilación auricular'), 'Cardiovascular › Arritmias');
  assert.equal(top('lumbalgia'), 'Locomotor y reumatología › Columna');
  assert.equal(top('dolor torácico'), 'Síntomas y diagnóstico diferencial › Dolor');
  assert.equal(top('bronquiolitis'), 'Pediatría › Respiratorio');
  assert.equal(top('parte de lesiones'), 'Gestión y trámites › Documentos médico-legales');
  assert.equal(top('mal de altura'), 'Toxicología y medio ambiente › Calor, frío y altura');
  assert.equal(top('xyzzy'), '');
});
console.log(n, 'pruebas');
