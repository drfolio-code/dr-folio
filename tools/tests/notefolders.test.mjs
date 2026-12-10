// node tools/tests/notefolders.test.mjs
import assert from 'node:assert/strict';
import { NOTE_AREAS, sameName, whereGoes } from '../../public/js/notefolders.js';
const top = (q) => { const h = whereGoes(q)[0]; return h ? [h.area, h.group, h.tema].filter(Boolean).join(' › ') : ''; };
let n = 0; const t = (name, f) => { f(); n++; console.log('ok', name); };
t('sin repetidos ni cajones de sastre', () => {
  const areas = new Set();
  for (const a of NOTE_AREAS) {
    assert.ok(!areas.has(a.area)); areas.add(a.area);
    const gs = new Set();
    for (const g of a.groups) {
      assert.ok(!gs.has(g.name), g.name); gs.add(g.name);
      assert.ok(!/[/>›]/.test(g.name)); assert.ok(!/\botros?\b/i.test(g.name), g.name);
      const ts = new Set(); for (const x of g.temas) { assert.ok(!ts.has(x), x); ts.add(x); assert.ok(!/[/>›]/.test(x), x); }
    }
  }
});
t('nombres antiguos se reconocen', () => {
  const by = (n) => NOTE_AREAS.find((a) => a.area === n);
  assert.ok(sameName('Emergencias', by('Urgencias y emergencias')));
  assert.ok(sameName('diagnostico diferencial', by('Síntomas y diagnóstico diferencial')));
  assert.ok(sameName('ORL', by('Otorrinolaringología')));
  assert.ok(sameName('Toxicología y medio ambiente', by('Toxicología')));
  assert.ok(sameName('Ictus', by('Neurología').groups[0]));
  assert.ok(sameName('Politrauma', by('Urgencias y emergencias').groups.find((g) => g.name === 'Trauma grave')));
});
t('¿dónde va?', () => {
  assert.equal(top('fibrilación auricular'), 'Cardiovascular › Arritmias › Fibrilación y flutter auricular');
  assert.equal(top('lumbalgia'), 'Locomotor y traumatología › Columna › Lumbalgia');
  assert.equal(top('dolor torácico'), 'Síntomas y diagnóstico diferencial › Dolor › Dolor torácico');
  assert.equal(top('bronquiolitis'), 'Pediatría › Respiratorio › Bronquiolitis');
  assert.equal(top('parte de lesiones'), 'Gestión y trámites › Documentos médico-legales › Parte de lesiones');
  assert.equal(top('hipotermia'), 'Montaña, rescate y medio natural › Frío › Hipotermia');
  assert.equal(top('xyzzy'), '');
});
console.log(n, 'pruebas');
