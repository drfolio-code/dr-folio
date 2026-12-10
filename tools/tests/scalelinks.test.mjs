// Pruebas de la detección de escalas en el texto (v2.11.0): node tools/tests/scalelinks.test.mjs
import assert from 'node:assert/strict';
import { findScaleMentions, scaleIndex, DETECT } from '../../public/js/scalelinks.js';
import { SCALES } from '../../public/js/scales.js';
const ids = (t) => findScaleMentions(t).map((m) => m.id);
let n = 0;
const t = (name, fn) => { fn(); n++; };
t('todas las claves existen', () => { for (const k of Object.keys(DETECT)) assert.ok(SCALES.find((s) => s.id === k), k); });
t('siglas y epónimos', () => {
  assert.deepEqual(ids('Calcular el CURB-65 y el qSOFA'), ['curb65', 'qsofa']);
  assert.deepEqual(ids('CHA2DS2-VASc de 3 y HAS-BLED 2'), ['cha2ds2vasc', 'hasbled']);
  assert.deepEqual(ids('Glasgow 14'), ['glasgow']);
  assert.deepEqual(ids('Glasgow-Blatchford de 0'), ['gbs']);
  assert.deepEqual(ids('Wells TVP alto'), ['wells-tvp']);
});
t('sin falsos positivos', () => {
  assert.deepEqual(ids('dolor torácico con heart rate normal y race de 5 km'), []);
  assert.deepEqual(ids('Wells alto; Ottawa negativo; frail'), []);
  assert.deepEqual(ids('perceptible, glasgowiano'), []);
});
t('índice', () => assert.ok(scaleIndex().map.size > 60));
console.log(`${n} pruebas OK`);
