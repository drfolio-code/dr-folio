// Pruebas de las escalas clínicas (v1.59.0): puntos, cortes, interpretación y línea para copiar.
// Ejecutar: node tools/tests/scales.test.mjs
import assert from 'node:assert/strict';
import { SCALES, AREAS, scaleById, evaluate, copyText, maxScore, searchScales, searchExternal, visibleItems } from '../../public/js/scales.js';
import { ckdEpi2021, cockcroft, bazett, fridericia, kdigo, score2, score2Band } from '../../public/js/scalecalc.js';

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('✓', name); };
/** Selección a partir de los puntos de cada pregunta de opción ({o: 4}) y de los ids de sí/no marcados */
function S(id, choices = {}, checks = []) {
  const sc = scaleById(id);
  assert.ok(sc, `existe ${id}`);
  const sel = {};
  for (const [k, p] of Object.entries(choices)) {
    const it = sc.items.find((x) => x.id === k);
    assert.ok(it, `${id}: ítem ${k}`);
    const i = typeof p === 'string' ? it.opts.findIndex((o) => o.t === p) : it.opts.findIndex((o) => o.p === p);
    assert.ok(i >= 0, `${id}.${k}: opción ${p}`);
    sel[k] = i;
  }
  for (const k of checks) { assert.ok(sc.items.some((x) => x.id === k && x.kind === 'check'), `${id}: casilla ${k}`); sel[k] = true; }
  return { sc, sel, r: evaluate(sc, sel), line: copyText(sc, sel) };
}
const all = (id, p) => Object.fromEntries(scaleById(id).items.filter((i) => i.kind === 'choice' && !i.noScore).map((i) => [i.id, p]));

// ---------------------------------------------------------------- estructura
t('todas las escalas tienen fuente, ítems y nombre únicos', () => {
  const ids = new Set();
  for (const sc of SCALES) {
    assert.ok(!ids.has(sc.id), sc.id); ids.add(sc.id);
    assert.ok(sc.source?.length && sc.source.every((s) => s.text && /^https:\/\//.test(s.url)), `${sc.id}: fuente`);
    assert.ok(sc.items.length || sc.tool, `${sc.id}: ítems`);
    assert.ok(sc.updated && sc.updated.length > 3, `${sc.id}: «Actualizada»`);
    assert.ok(sc.areas?.length && sc.areas.every((a) => AREAS.some((x) => x.id === a)), `${sc.id}: áreas`);
    for (const l of sc.links || []) assert.ok(scaleById(l), `${sc.id}: ver también ${l}`);
    for (const it of sc.items) if (it.kind === 'num') assert.ok(it.unit && it.max > it.min, `${sc.id}.${it.id}: unidad y rango`);
    const iids = sc.items.map((i) => i.id);
    assert.equal(new Set(iids).size, iids.length, `${sc.id}: ids de ítems repetidos`);
    for (const it of sc.items) if (it.kind === 'choice') assert.ok(it.opts.length >= 2, `${sc.id}.${it.id}`);
    if (!sc.noScore && !sc.interpret && maxScore(sc) != null) {
      const mx = maxScore(sc);
      assert.ok(sc.bands.at(-1).max >= mx, `${sc.id}: el último corte (${sc.bands.at(-1).max}) cubre el máximo (${mx})`);
      for (let i = 1; i < sc.bands.length; i++) assert.ok(sc.bands[i].max > sc.bands[i - 1].max, `${sc.id}: cortes ordenados`);
    }
  }
  assert.equal(SCALES.length, 67);
});
t('sin respuestas no hay resultado ni línea', () => {
  for (const sc of SCALES) {
    const r = evaluate(sc, {});
    if (sc.items.some((i) => ((i.kind === 'choice' && i.def == null) || (i.kind === 'num' && !i.optional)) && (!i.show || i.show({})))) { assert.equal(r.done, false, sc.id); assert.equal(copyText(sc, {}), '', sc.id); }
  }
});

// ---------------------------------------------------------------- Glasgow
t('Glasgow 15 / 14 / 8 / 3', () => {
  let x = S('glasgow', { o: 4, v: 5, m: 6 });
  assert.equal(x.r.score, 15); assert.equal(x.r.level, 'ok'); assert.equal(maxScore(x.sc), 15);
  assert.equal(x.line, 'Glasgow: 15 puntos (O4 V5 M6) — normal');
  x = S('glasgow', { o: 4, v: 4, m: 6 });
  assert.equal(x.line, 'Glasgow: 14 puntos (O4 V4 M6) — leve');
  x = S('glasgow', { o: 2, v: 2, m: 4 });
  assert.equal(x.r.score, 8); assert.equal(x.r.level, 'bad'); assert.match(x.r.label, /Grave/);
  x = S('glasgow', { o: 3, v: 3, m: 3 }); assert.equal(x.r.score, 9); assert.match(x.r.label, /Moderado/);
  x = S('glasgow', { o: 1, v: 1, m: 1 }); assert.equal(x.r.score, 3);
  assert.equal(S('glasgow', { o: 4, m: 6 }).r.done, false);
});

// ---------------------------------------------------------------- qSOFA
t('qSOFA 1 = negativo, 2 = positivo', () => {
  assert.equal(S('qsofa', {}, ['fr']).r.level, 'ok');
  const x = S('qsofa', {}, ['fr', 'pas']);
  assert.equal(x.r.score, 2); assert.equal(x.r.level, 'bad');
  assert.equal(x.line, 'qSOFA: 2 puntos (FR ≥ 22, PAS ≤ 100) — qSOFA positivo');
  assert.equal(S('qsofa').line, 'qSOFA: 0 puntos — qSOFA negativo');
});

// ---------------------------------------------------------------- CURB-65
t('CURB-65: ejemplo del enunciado y cortes', () => {
  const x = S('curb65', {}, ['c', 'u']);
  assert.equal(x.line, 'CURB-65: 2 puntos (confusión, urea) — riesgo intermedio');
  assert.match(x.r.extra[0], /CRB-65.*: 1 — riesgo intermedio/);
  assert.equal(S('curb65', {}, ['e']).r.label, 'Riesgo bajo');
  assert.equal(S('curb65', {}, ['c', 'r', 'e']).r.label, 'Riesgo alto');
  assert.match(S('curb65', {}, ['c', 'u', 'r', 'b', 'e']).r.extra[0], /CRB-65.*: 4 — riesgo alto/);
  assert.match(S('curb65').r.extra[0], /CRB-65.*: 0 — riesgo bajo/);
});

// ---------------------------------------------------------------- Centor / McIsaac
t('Centor/McIsaac: edad suma o resta', () => {
  let x = S('centor', { edad: 1 }, ['t', 'tos', 'ade', 'ex']);
  assert.equal(x.r.score, 5); assert.equal(x.r.level, 'high'); assert.match(x.r.extra[0], /Centor \(sin la edad\): 4/);
  assert.equal(x.line, 'Centor / McIsaac: 5 puntos (fiebre, sin tos, adenopatías, exudado, edad 3-14) — riesgo alto');
  x = S('centor', { edad: -1 }, ['t', 'tos']);
  assert.equal(x.r.score, 1); assert.equal(x.r.label, 'Riesgo bajo');
  x = S('centor', { edad: -1 });
  assert.equal(x.r.score, -1); assert.equal(x.r.label, 'Riesgo bajo');
  assert.equal(S('centor', { edad: 0 }, ['t', 'tos']).r.label, 'Riesgo intermedio');
  assert.equal(S('centor', { edad: 0 }, ['t', 'tos', 'ade', 'ex']).r.label, 'Riesgo alto');
});

// ---------------------------------------------------------------- Wells TVP
t('Wells TVP: < 2 improbable, ≥ 2 probable, diagnóstico alternativo −2', () => {
  assert.equal(S('wells-tvp', {}, ['cancer']).r.label, 'TVP improbable (< 2)');
  let x = S('wells-tvp', {}, ['cancer', 'pierna']);
  assert.equal(x.r.score, 2); assert.equal(x.r.level, 'bad');
  assert.equal(x.line, 'Wells TVP: 2 puntos (cáncer, tumefacción de toda la pierna) — TVP probable');
  x = S('wells-tvp', {}, ['cancer', 'pierna', 'alt']);
  assert.equal(x.r.score, 0); assert.equal(x.r.level, 'ok');
  assert.equal(S('wells-tvp', {}, ['alt']).r.score, -2);
  assert.equal(maxScore(scaleById('wells-tvp')), 9);
});

// ---------------------------------------------------------------- Wells TEP
t('Wells TEP: decimales y dos clasificaciones', () => {
  let x = S('wells-tep', {}, ['fc']);
  assert.equal(x.r.score, 1.5); assert.match(x.r.label, /baja/); assert.match(x.r.extra[0], /improbable/);
  x = S('wells-tep', {}, ['fc', 'previo', 'hemo']);
  assert.equal(x.r.score, 4); assert.match(x.r.label, /moderada/); assert.match(x.r.extra[0], /improbable \(≤ 4\)/);
  assert.equal(x.line, 'Wells TEP: 4 puntos (FC > 100, TVP/TEP previos, hemoptisis) — probabilidad moderada');
  x = S('wells-tep', {}, ['fc', 'inmov', 'hemo']);
  assert.equal(x.r.score, 4); assert.equal(x.line.includes('4 puntos'), true);
  x = S('wells-tep', {}, ['tvp', 'fc']);
  assert.equal(x.r.score, 4.5); assert.match(x.r.extra[0], /probable \(> 4\)/); assert.match(x.line, /4,5 puntos/);
  x = S('wells-tep', {}, ['tvp', 'alt']); assert.equal(x.r.score, 6); assert.match(x.r.label, /moderada/);
  x = S('wells-tep', {}, ['tvp', 'alt', 'hemo']); assert.equal(x.r.score, 7); assert.match(x.r.label, /alta/);
  x = S('wells-tep', {}, ['tvp', 'alt', 'fc', 'inmov', 'previo', 'hemo', 'cancer']); assert.equal(x.r.score, 12.5); assert.equal(x.r.level, 'bad');
});

// ---------------------------------------------------------------- PERC
t('PERC: 0 = negativo, ≥ 1 = positivo', () => {
  assert.equal(S('perc').line, 'PERC: 0 criterios — PERC negativo');
  const x = S('perc', {}, ['edad']);
  assert.equal(x.line, 'PERC: 1 criterio (edad ≥ 50) — PERC positivo');
  assert.equal(scaleById('perc').items.length, 8);
});

// ---------------------------------------------------------------- CHA2DS2-VA (ESC 2024)
t('CHA₂DS₂-VA: sin sexo, 0 bajo / 1 considerar / ≥ 2 recomendada', () => {
  const sc = scaleById('cha2ds2vasc');
  assert.equal(sc.name, 'CHA₂DS₂-VA');
  assert.ok(!sc.items.some((i) => i.id === 'sexo'), 'sin pregunta de sexo');
  let x = S('cha2ds2vasc', { edad: 0 });
  assert.equal(x.r.score, 0); assert.equal(x.r.level, 'ok');
  x = S('cha2ds2vasc', { edad: 0 }, ['hta']);
  assert.equal(x.r.score, 1); assert.equal(x.r.level, 'warn'); assert.match(x.r.text, /IIa/);
  x = S('cha2ds2vasc', { edad: 1 }, ['hta']);
  assert.equal(x.r.score, 2); assert.equal(x.r.level, 'bad'); assert.match(x.r.text, /clase I\b/);
  assert.equal(x.line, 'CHA₂DS₂-VA: 2 puntos (HTA, edad 65-74) — anticoagulación recomendada');
  x = S('cha2ds2vasc', { edad: 2 }); assert.equal(x.r.score, 2); assert.equal(x.r.level, 'bad');
  x = S('cha2ds2vasc', { edad: 0 }, ['ictus']); assert.equal(x.r.score, 2);
  x = S('cha2ds2vasc', { edad: 2 }, ['ic', 'hta', 'dm', 'ictus', 'vasc']); assert.equal(x.r.score, 8);
  assert.equal(maxScore(sc), 8);
  assert.equal(S('cha2ds2vasc').r.done, false);
});

// ---------------------------------------------------------------- HAS-BLED
t('HAS-BLED: 0-2 bajo-moderado, ≥ 3 alto (no contraindica)', () => {
  assert.equal(S('hasbled', {}, ['e', 'd']).r.level, 'ok');
  const x = S('hasbled', {}, ['e', 'd', 'alc']);
  assert.equal(x.r.score, 3); assert.equal(x.r.level, 'high');
  assert.match(x.r.text, /NO es motivo para no anticoagular/);
  assert.match(x.line, /^HAS-BLED: 3 puntos \(.*\) — riesgo alto$/);
  assert.equal(maxScore(scaleById('hasbled')), 9);
});

// ---------------------------------------------------------------- NIHSS
t('NIHSS: 15 ítems, 0-42, cortes', () => {
  const sc = scaleById('nihss');
  assert.equal(sc.items.length, 15); assert.equal(maxScore(sc), 42);
  let x = S('nihss', all('nihss', 0));
  assert.equal(x.r.score, 0); assert.equal(x.r.label, 'Sin déficit');
  x = S('nihss', { ...all('nihss', 0), '1a': 1, 4: 2, '5b': 3, 9: 1 });
  assert.equal(x.r.score, 7); assert.equal(x.r.level, 'high');
  assert.equal(x.line, 'NIHSS: 7 puntos (1a 1, 4 2, 5b 3, 9 1) — ictus moderado');
  x = S('nihss', { ...all('nihss', 0), 4: 1, 10: 1 }); assert.equal(x.r.score, 2); assert.match(x.r.label, /leve/);
  x = S('nihss', { ...all('nihss', 0), '5a': 4, '6a': 4, 9: 3, 3: 2, 4: 3, 11: 2, 2: 2 }); assert.equal(x.r.score, 20); assert.match(x.r.label, /Moderado-grave/);
  x = S('nihss', { ...all('nihss', 0), '5a': 4, '6a': 4, 9: 3, 3: 2, 4: 3, 11: 2, 2: 2, 8: 2 }); assert.equal(x.r.score, 22); assert.match(x.r.label, /grave \(21/);
  assert.equal(S('nihss', { '1a': 0 }).r.missing.length, 14);
});

// ---------------------------------------------------------------- Ottawa
t('Ottawa tobillo y pie', () => {
  let x = S('ottawa-tobillo');
  assert.equal(x.r.label, 'No precisa radiografía'); assert.equal(x.line, 'Ottawa tobillo y pie: sin criterios, no precisa radiografía');
  x = S('ottawa-tobillo', {}, ['mlat']);
  assert.equal(x.r.label, 'Rx de tobillo'); assert.equal(x.line, 'Ottawa tobillo y pie: Rx de tobillo indicada (maléolo lateral)');
  assert.equal(S('ottawa-tobillo', {}, ['m5']).r.label, 'Rx de pie');
  assert.equal(S('ottawa-tobillo', {}, ['carga']).r.label, 'Rx de tobillo y de pie');
  assert.equal(S('ottawa-tobillo', {}, ['mmed', 'nav']).r.label, 'Rx de tobillo y de pie');
});
t('Ottawa rodilla', () => {
  assert.equal(S('ottawa-rodilla').r.level, 'ok');
  const x = S('ottawa-rodilla', {}, ['edad', 'flex']);
  assert.equal(x.line, 'Ottawa rodilla: Rx indicada (edad ≥ 55, no flexiona 90°)');
});

// ---------------------------------------------------------------- Westley
t('Westley: 0-17 y cortes 2 / 5 / 11', () => {
  assert.equal(maxScore(scaleById('westley')), 17);
  let x = S('westley', { estridor: 1, tiraje: 1, aire: 0, cianosis: 0, conc: 0 });
  assert.equal(x.r.score, 2); assert.match(x.r.label, /Leve/);
  x = S('westley', { estridor: 2, tiraje: 2, aire: 1, cianosis: 0, conc: 0 });
  assert.equal(x.r.score, 5); assert.match(x.r.label, /Moderada/);
  assert.equal(x.line, 'Westley: 5 puntos (estridor 2, tiraje 2, entrada de aire 1) — moderada');
  x = S('westley', { estridor: 2, tiraje: 3, aire: 1, cianosis: 0, conc: 0 }); assert.equal(x.r.score, 6); assert.match(x.r.label, /Grave/);
  x = S('westley', { estridor: 2, tiraje: 3, aire: 2, cianosis: 5, conc: 0 }); assert.equal(x.r.score, 12); assert.match(x.r.label, /inminente/);
});

// ---------------------------------------------------------------- Wood-Downes
t('Wood-Downes-Ferrés: 0-14 y cortes 3 / 7', () => {
  assert.equal(maxScore(scaleById('wood-downes')), 14);
  let x = S('wood-downes', { sib: 1, tiraje: 1, fr: 1, fc: 0, vent: 0, cian: 0 });
  assert.equal(x.r.score, 3); assert.match(x.r.label, /Leve/);
  x = S('wood-downes', { sib: 2, tiraje: 1, fr: 1, fc: 0, vent: 0, cian: 0 });
  assert.equal(x.r.score, 4); assert.match(x.r.label, /Moderada/);
  x = S('wood-downes', { sib: 2, tiraje: 2, fr: 2, fc: 1, vent: 0, cian: 0 });
  assert.equal(x.r.score, 7);
  x = S('wood-downes', { sib: 2, tiraje: 2, fr: 2, fc: 1, vent: 1, cian: 0 });
  assert.equal(x.r.score, 8); assert.match(x.r.label, /Grave/);
  assert.equal(x.line, 'Wood-Downes: 8 puntos (sibilancias 2, tiraje 2, FR 2, FC 1, ventilación 1) — grave');
});

// ---------------------------------------------------------------- Apgar
t('Apgar: minuto, cortes 3 / 6 / 10', () => {
  let x = S('apgar', all('apgar', 2));
  assert.equal(x.r.score, 10); assert.equal(x.line, 'Apgar 1 min: 10 (FC2 R2 T2 Rf2 C2) — tranquilizador');
  x = S('apgar', { ...all('apgar', 2), color: 1, min: '5 min' });
  assert.equal(x.r.score, 9); assert.match(x.line, /^Apgar 5 min: 9/);
  x = S('apgar', { fc: 1, resp: 1, tono: 1, refl: 1, color: 0 }); assert.equal(x.r.score, 4); assert.equal(x.r.level, 'warn');
  x = S('apgar', { fc: 1, resp: 1, tono: 1, refl: 0, color: 0 }); assert.equal(x.r.score, 3); assert.equal(x.r.level, 'bad');
  x = S('apgar', { fc: 2, resp: 2, tono: 1, refl: 1, color: 1 }); assert.equal(x.r.score, 7); assert.equal(x.r.level, 'ok');
});

// ---------------------------------------------------------------- Tanner
t('Tanner: mamas o genitales según el sexo', () => {
  const sc = scaleById('tanner');
  assert.deepEqual(visibleItems(sc, {}).map((i) => i.id), ['sexo']);
  assert.deepEqual(visibleItems(sc, { sexo: 0 }).map((i) => i.id), ['sexo', 'mama', 'vello']);
  assert.deepEqual(visibleItems(sc, { sexo: 1 }).map((i) => i.id), ['sexo', 'gen', 'vello']);
  let x = S('tanner', { sexo: 'Niña', mama: 3, vello: 2 });
  assert.equal(x.r.label, 'M3 · P2'); assert.equal(x.line, 'Tanner (niña): mamas M3, vello púbico P2'); assert.match(x.r.text, /iniciada/);
  x = S('tanner', { sexo: 'Niño', gen: 1, vello: 1 });
  assert.equal(x.line, 'Tanner (niño): genitales G1, vello púbico P1'); assert.match(x.r.text, /Prepuberal/);
  assert.equal(S('tanner', { sexo: 'Niño', gen: 2 }).r.done, false);
});

// ---------------------------------------------------------------- Barthel
t('Barthel: 0-100 y cortes', () => {
  const sc = scaleById('barthel');
  assert.equal(maxScore(sc), 100);
  const max = Object.fromEntries(sc.items.map((i) => [i.id, Math.max(...i.opts.map((o) => o.p))]));
  assert.equal(S('barthel', max).line, 'Barthel: 100/100 — independiente');
  assert.equal(S('barthel', { ...max, esc: 5 }).r.score, 95);
  assert.match(S('barthel', { ...max, esc: 5 }).r.label, /leve/);
  assert.match(S('barthel', all('barthel', 0)).r.label, /total/);
  let x = S('barthel', { ...all('barthel', 0), comer: 10, trasl: 10 }); assert.equal(x.r.score, 20); assert.match(x.r.label, /grave/);
  x = S('barthel', { ...all('barthel', 0), comer: 10, trasl: 15, deamb: 15 }); assert.equal(x.r.score, 40); assert.match(x.r.label, /moderada/);
  x = S('barthel', { ...all('barthel', 0), comer: 10, trasl: 15, deamb: 15, mic: 10, depos: 10 }); assert.equal(x.r.score, 60);
  assert.equal(x.line, 'Barthel: 60/100 — dependencia leve');
  x = S('barthel', { ...all('barthel', 0), comer: 10, trasl: 15, deamb: 15, mic: 5, depos: 10 }); assert.equal(x.r.score, 55); assert.match(x.r.label, /moderada/);
});

// ---------------------------------------------------------------- Pfeiffer
t('Pfeiffer: errores y ajuste por estudios', () => {
  let x = S('pfeiffer');
  assert.equal(x.r.done, true); assert.equal(x.line, 'Pfeiffer: 0 errores — normal');
  x = S('pfeiffer', {}, ['fecha', 'semana', 'resta']);
  assert.equal(x.r.score, 3); assert.match(x.r.label, /leve/);
  assert.equal(x.line, 'Pfeiffer: 3 errores — deterioro leve');
  x = S('pfeiffer', { edu: 'Sin estudios primarios' }, ['fecha', 'semana', 'resta']);
  assert.equal(x.r.adj, 2); assert.match(x.r.label, /Normal/); assert.match(x.r.extra[0], /1 error más/);
  assert.equal(x.line, 'Pfeiffer: 3 errores (2 ajustado por estudios) — normal');
  x = S('pfeiffer', { edu: 'Superiores' }, ['fecha', 'semana']);
  assert.equal(x.r.adj, 3); assert.match(x.r.label, /leve/);
  x = S('pfeiffer', {}, ['fecha', 'semana', 'lugar', 'tel', 'edad']); assert.match(x.r.label, /moderado/);
  x = S('pfeiffer', {}, ['fecha', 'semana', 'lugar', 'tel', 'edad', 'nac', 'pres', 'ant']); assert.match(x.r.label, /grave/);
  assert.equal(S('pfeiffer', {}, ['fecha']).line, 'Pfeiffer: 1 error — normal');
  assert.equal(S('pfeiffer', { edu: 'Sin estudios primarios' }).r.adj, 0);
});

// ---------------------------------------------------------------- Braden
t('Braden: 6-23, menos = más riesgo', () => {
  assert.equal(maxScore(scaleById('braden')), 23);
  assert.equal(S('braden', all('braden', 1)).r.score, 6);
  assert.match(S('braden', all('braden', 1)).r.label, /muy alto/);
  let x = S('braden', { perc: 2, hum: 2, act: 2, mov: 2, nut: 2, fric: 2 }); assert.equal(x.r.score, 12); assert.match(x.r.label, /alto \(10/);
  x = S('braden', { perc: 3, hum: 2, act: 2, mov: 2, nut: 2, fric: 2 }); assert.equal(x.r.score, 13); assert.equal(x.line, 'Braden: 13 — riesgo moderado');
  x = S('braden', { perc: 3, hum: 3, act: 3, mov: 3, nut: 3, fric: 3 }); assert.equal(x.r.score, 18); assert.match(x.r.label, /bajo/);
  x = S('braden', { perc: 4, hum: 3, act: 3, mov: 3, nut: 3, fric: 3 }); assert.equal(x.r.score, 19); assert.match(x.r.label, /Sin riesgo/);
});

// ---------------------------------------------------------------- EVA y FLACC
t('EVA: 0 / 3 / 4 / 7', () => {
  assert.equal(S('eva', { eva: 0 }).line, 'EVA: 0/10 — sin dolor');
  assert.equal(S('eva', { eva: 3 }).line, 'EVA: 3/10 — dolor leve');
  assert.equal(S('eva', { eva: 4 }).line, 'EVA: 4/10 — dolor moderado');
  assert.equal(S('eva', { eva: 7 }).line, 'EVA: 7/10 — dolor intenso');
});
t('FLACC: 0-10', () => {
  assert.equal(maxScore(scaleById('flacc')), 10);
  const x = S('flacc', { cara: 1, piernas: 2, act: 0, llanto: 1, consuelo: 0 });
  assert.equal(x.line, 'FLACC: 4 puntos (cara 1, piernas 2, llanto 1) — dolor moderado');
  assert.equal(S('flacc', all('flacc', 0)).r.label, 'Relajado, sin dolor');
  assert.match(S('flacc', all('flacc', 2)).r.label, /intenso/);
});

// ================================================================ v1.75.0: escalas nuevas
/** Busca una selección que sume `target` puntos (con las preguntas `fixed` ya elegidas, por texto) */
function reach(id, target, fixed = {}) {
  const sc = scaleById(id);
  const sel = {};
  for (const [k, txt] of Object.entries(fixed)) { const it = sc.items.find((x) => x.id === k); sel[k] = it.opts.findIndex((o) => o.t === txt); assert.ok(sel[k] >= 0, `${id}.${k}=${txt}`); }
  const items = sc.items.filter((it) => !(it.id in sel) && !it.noScore && (it.kind === 'check' || it.kind === 'choice') && (!it.show || it.show(sel)));
  const go = (i, left) => {
    if (i === items.length) return left === 0;
    const it = items[i];
    const ch = it.kind === 'check' ? [[false, 0], [true, it.p]] : it.opts.map((o, j) => [j, o.p]);
    for (const [v, p] of ch) { if (it.kind === 'check') { if (v) sel[it.id] = true; else delete sel[it.id]; } else sel[it.id] = v; if (go(i + 1, left - p)) return true; }
    delete sel[it.id];
    return false;
  };
  assert.ok(go(0, target), `${id}: no se llega a ${target}`);
  const r = evaluate(sc, sel);
  assert.equal(r.score, target, `${id}: suma ${target}`); assert.equal(r.done, true, `${id}: completa`);
  return { sc, sel, r, line: copyText(sc, sel) };
}
/** Comprueba los cortes: [[puntos, nivel, texto de la etiqueta], …] */
const cuts = (id, list, fixed) => { for (const [p, lv, lab] of list) { const x = reach(id, p, fixed); assert.equal(x.r.level, lv, `${id} ${p}: nivel`); if (lab) assert.match(x.r.label, lab, `${id} ${p}: ${x.r.label}`); } };
/** Selección con números: N(id, {choice: texto|puntos}, [casillas], {num: valor | [valor, nº de unidad]}) */
function N(id, choices = {}, checks = [], nums = {}) {
  const sc = scaleById(id); const sel = {};
  for (const [k, p] of Object.entries(choices)) { const it = sc.items.find((x) => x.id === k); sel[k] = typeof p === 'string' ? it.opts.findIndex((o) => o.t === p) : it.opts.findIndex((o) => o.p === p); assert.ok(sel[k] >= 0, `${id}.${k}=${p}`); }
  for (const k of checks) sel[k] = true;
  for (const [k, v] of Object.entries(nums)) { if (Array.isArray(v)) { sel[k] = String(v[0]); sel[k + '~u'] = v[1]; } else sel[k] = String(v); }
  return { sc, sel, r: evaluate(sc, sel), line: copyText(sc, sel) };
}

t('Glasgow pediátrico (< 2 años): verbal y motora adaptadas', () => {
  const sc = scaleById('glasgow');
  const ids = (sel) => visibleItems(sc, sel).map((i) => i.id);
  assert.deepEqual(ids({}), ['edad', 'o', 'v', 'm']);
  assert.deepEqual(ids({ edad: 1 }), ['edad', 'o', 'vp', 'mp']);
  const x = S('glasgow', { edad: 'Menor de 2 años (pediátrico)', o: 4, vp: 5, mp: 6 });
  assert.equal(x.r.score, 15); assert.match(x.line, /^Glasgow pediátrico: 15 puntos/);
  assert.equal(S('glasgow', { edad: 'Menor de 2 años (pediátrico)', o: 2, vp: 2, mp: 4 }).r.level, 'bad');
});
t('qSOFA avisa de no usarla sola y enlaza NEWS2', () => {
  const sc = scaleById('qsofa');
  assert.ok(sc.notes.some((n) => /NEWS2/.test(n))); assert.deepEqual(sc.links, ['news2']);
});

t('HEART: 0-3 bajo, 4-6 intermedio, 7-10 alto', () => {
  cuts('heart', [[0, 'ok'], [3, 'ok', /bajo/], [4, 'warn', /intermedio/], [6, 'warn'], [7, 'bad', /alto/], [10, 'bad']]);
  assert.equal(reach('heart', 5).line.replace(/ \(.*\)/, ''), 'HEART: 5 puntos — riesgo intermedio');
});
t('NEWS2: 0 / 1-4 / 3 en un parámetro / 5-6 / ≥ 7', () => {
  const z = { fr: '12-20', sat1: 0, o2: 0, pas: '111-219', fc: '51-90', conc: 0, temp: '36,1-38,0' };
  let x = S('news2', z); assert.equal(x.r.score, 0); assert.equal(x.r.level, 'ok'); assert.equal(x.line, 'NEWS2: 0 puntos — riesgo bajo');
  x = S('news2', { ...z, fr: '21-24', fc: '91-110' }); assert.equal(x.r.score, 3); assert.equal(x.r.level, 'ok');
  x = S('news2', { ...z, fr: '≥ 25' }); assert.equal(x.r.score, 3); assert.equal(x.r.level, 'warn'); assert.match(x.r.label, /un parámetro/);
  x = S('news2', { ...z, fr: '21-24', fc: '111-130', temp: '38,1-39,0' }); assert.equal(x.r.score, 5); assert.equal(x.r.level, 'high');
  x = S('news2', { ...z, fr: '21-24', fc: '111-130', temp: '38,1-39,0', sat1: 1 }); assert.equal(x.r.score, 6); assert.equal(x.r.level, 'high');
  x = S('news2', { ...z, fr: '≥ 25', fc: '111-130', o2: 2 }); assert.equal(x.r.score, 7); assert.equal(x.r.level, 'bad');
  assert.equal(x.line, 'NEWS2: 7 puntos (FR 3, O₂ 2, FC 2) — riesgo alto');
  // Escala 2 de SpO₂ (hipercapnia): 88-92 % = 0
  x = S('news2', { ...z, esc: 'Escala 2 (hipercapnia: objetivo 88-92 %)', sat2: '88-92, o ≥ 93 sin oxígeno' }); assert.equal(x.r.score, 0);
  x = S('news2', { ...z, esc: 'Escala 2 (hipercapnia: objetivo 88-92 %)', sat2: '≥ 97 con oxígeno', o2: 2 }); assert.equal(x.r.score, 5);
});
t('Reglas de imagen: Canadian CT Head, NEXUS, Canadian C-Spine, Ottawa HSA, PECARN', () => {
  assert.equal(S('cchr').line, 'Canadian CT Head Rule: no precisa TC');
  assert.equal(S('cchr', {}, ['amnesia']).r.level, 'warn');
  assert.equal(S('cchr', {}, ['vom']).r.level, 'bad');
  assert.equal(S('nexus').r.level, 'ok'); assert.equal(S('nexus', {}, ['intox']).r.level, 'warn');
  assert.equal(S('ccspine', { bajo: 'Sí', rot: 'Sí' }).r.level, 'ok');
  assert.equal(S('ccspine', { bajo: 'No', rot: 'Sí' }).r.level, 'warn');
  assert.equal(S('ccspine', { bajo: 'Sí', rot: 'No' }).r.level, 'warn');
  assert.equal(S('ccspine', {}, ['edad']).r.level, 'warn');
  assert.equal(S('ccspine', { bajo: 'Sí' }).r.done, false);
  assert.equal(S('ottawa-hsa').r.level, 'ok');
  const h = S('ottawa-hsa', {}, ['edad']); assert.equal(h.r.level, 'bad'); assert.equal(h.line, 'Regla de Ottawa HSA: no se puede descartar HSA (edad ≥ 40)');
  assert.equal(S('pecarn', { edad: 'Menor de 2 años' }).r.level, 'ok');
  assert.equal(S('pecarn', { edad: 'Menor de 2 años' }, ['a_gcs']).r.level, 'bad');
  assert.equal(S('pecarn', { edad: 'Menor de 2 años' }, ['a_hem']).r.level, 'warn');
  assert.equal(S('pecarn', { edad: '2 años o más' }, ['b_base']).r.level, 'bad');
  const p = S('pecarn', { edad: '2 años o más' }, ['b_vom']); assert.equal(p.r.level, 'warn'); assert.equal(p.line, 'PECARN (≥ 2 años): observación o TC (vómitos)');
});
t('Canadian Syncope Risk Score: −3 a 11 y cinco niveles', () => {
  let x = S('csrs', { dx: -2 }, ['vaso']); assert.equal(x.r.score, -3); assert.match(x.r.label, /muy bajo/);
  x = S('csrs', { dx: -2 }); assert.equal(x.r.score, -2); assert.match(x.r.label, /muy bajo/);
  x = S('csrs', { dx: 0 }, ['vaso']); assert.equal(x.r.score, -1); assert.match(x.r.label, /^Riesgo bajo/);
  x = S('csrs', { dx: 0 }); assert.match(x.r.label, /^Riesgo bajo/);
  x = S('csrs', { dx: 0 }, ['card']); assert.equal(x.r.score, 1); assert.match(x.r.label, /medio/);
  x = S('csrs', { dx: 0 }, ['card', 'pas']); assert.equal(x.r.score, 3); assert.match(x.r.label, /medio/);
  x = S('csrs', { dx: 0 }, ['pas', 'trop']); assert.equal(x.r.score, 4); assert.equal(x.r.level, 'high');
  x = S('csrs', { dx: 0 }, ['pas', 'trop', 'eje']); assert.equal(x.r.score, 5); assert.equal(x.r.level, 'high');
  x = S('csrs', { dx: 2 }, ['pas', 'trop']); assert.equal(x.r.score, 6); assert.equal(x.r.level, 'bad');
  assert.equal(maxScore(scaleById('csrs')), null);
});
t('Glasgow-Blatchford: 0-1 muy bajo, ≥ 2 no; la Hb depende del sexo', () => {
  cuts('gbs', [[0, 'ok'], [1, 'ok'], [2, 'high'], [12, 'high']], { sexo: 'Hombre' });
  const sc = scaleById('gbs');
  assert.deepEqual(visibleItems(sc, { sexo: 0 }).map((i) => i.id).filter((i) => i.startsWith('hb')), ['hbh']);
  assert.deepEqual(visibleItems(sc, { sexo: 1 }).map((i) => i.id).filter((i) => i.startsWith('hb')), ['hbm']);
});
t('PESI: edad + puntos, clases I-V (65 / 85 / 105 / 125)', () => {
  const P = (age, ch, sexo = 0) => N('pesi', { sexo }, ch, { edad: age });
  assert.match(P(65, []).r.label, /Clase I /); assert.match(P(66, []).r.label, /Clase II/);
  assert.match(P(75, ['ic']).r.label, /Clase II/); assert.match(P(76, ['ic']).r.label, /Clase III/);
  assert.equal(P(66, ['ic'], 10).r.score, 86);
  assert.match(P(85, ['fc']).r.label, /Clase III/); assert.match(P(86, ['fc']).r.label, /Clase IV/);
  assert.match(P(75, ['fc', 'pas']).r.label, /Clase IV/);
  const x = P(76, ['fc', 'pas']); assert.equal(x.r.score, 126); assert.equal(x.r.level, 'bad'); assert.match(x.line, /^PESI: 126 puntos — Clase V/);
  assert.equal(P('abc', []).r.done, false); assert.equal(P(120, []).r.bad.length, 1);
});
t('sPESI, Alvarado, CIWA-Ar, RACE, Rankin, RASS', () => {
  cuts('spesi', [[0, 'ok'], [1, 'bad'], [6, 'bad']]);
  cuts('alvarado', [[4, 'ok'], [5, 'warn'], [6, 'warn'], [7, 'high'], [8, 'high'], [9, 'bad'], [10, 'bad']]);
  cuts('ciwa', [[9, 'ok'], [10, 'warn'], [15, 'warn'], [16, 'bad'], [67, 'bad']]);
  cuts('race', [[4, 'warn'], [5, 'bad', /gran vaso/], [9, 'bad']], { lado: 'Derecho (valora afasia)' });
  cuts('rankin', [[0, 'ok'], [1, 'ok'], [2, 'ok'], [3, 'warn'], [4, 'bad'], [5, 'bad']]);
  for (const [p, lv] of [[-5, 'bad'], [-4, 'bad'], [-3, 'high'], [-2, 'warn'], [-1, 'warn'], [0, 'ok'], [1, 'warn'], [2, 'bad'], [4, 'bad']]) assert.equal(S('rass', { rass: p }).r.level, lv, `RASS ${p}`);
  assert.equal(S('rass', { rass: -3 }).line.slice(0, 8), 'RASS: −3');
});
t('Pediatría: PAS, Pulmonary Score, CDS', () => {
  cuts('pas', [[3, 'ok'], [4, 'warn'], [6, 'warn'], [7, 'bad'], [10, 'bad']]);
  cuts('cds', [[0, 'ok'], [1, 'warn'], [4, 'warn'], [5, 'bad'], [8, 'bad']]);
  const P = (edad, f, sib, musc, sat) => S('pulmonary', { edad, [edad[0] === 'M' ? 'fr6' : 'frm']: f, sib, musc, sat });
  assert.equal(P('Menor de 6 años', 1, 1, 1, '> 94 %').r.level, 'ok');
  assert.equal(P('Menor de 6 años', 2, 2, 0, '> 94 %').r.level, 'warn');
  assert.equal(P('6 años o más', 2, 2, 2, '> 94 %').r.level, 'warn');
  assert.equal(P('6 años o más', 2, 2, 3, '> 94 %').r.level, 'bad');
  assert.equal(P('6 años o más', 0, 1, 0, '< 91 %').r.level, 'bad');
  const x = P('6 años o más', 0, 1, 0, '91-94 %'); assert.equal(x.r.level, 'warn'); assert.equal(x.line, 'Pulmonary Score: 1 punto, SatO₂ 91-94 % — crisis moderada');
});
t('AP: FINDRISC, AUDIT-C (hombre ≥ 5, mujer ≥ 4), Fagerström, Child-Pugh, mMRC', () => {
  cuts('findrisc', [[6, 'ok', /bajo/], [7, 'ok', /ligeramente/], [11, 'ok'], [12, 'warn'], [14, 'warn'], [15, 'high'], [20, 'high'], [21, 'bad']], { sexo: 'Hombre' });
  cuts('auditc', [[4, 'ok'], [5, 'bad']], { sexo: 'Hombre' });
  cuts('auditc', [[3, 'ok'], [4, 'bad']], { sexo: 'Mujer' });
  cuts('fagerstrom', [[3, 'ok'], [4, 'warn'], [6, 'warn'], [7, 'bad']]);
  cuts('childpugh', [[5, 'ok', /A/], [6, 'ok'], [7, 'high', /B/], [9, 'high'], [10, 'bad', /C/], [15, 'bad']]);
  cuts('mmrc', [[1, 'ok'], [2, 'warn']]);
});
t('Salud mental: PHQ-9 (y el ítem 9), GAD-7, GDS-15', () => {
  cuts('phq9', [[4, 'ok'], [5, 'warn'], [9, 'warn'], [10, 'high'], [14, 'high'], [15, 'bad', /Moderadamente/], [20, 'bad', /^Grave/]]);
  const x = S('phq9', { ...all('phq9', 0), i9: 1 }); assert.match(x.line, /ítem 9 positivo/); assert.ok(x.r.extra.some((e) => /suicid|autolesi/i.test(e)));
  cuts('gad7', [[4, 'ok'], [5, 'warn'], [9, 'warn'], [10, 'high'], [14, 'high'], [15, 'bad'], [21, 'bad']]);
  cuts('gds15', [[4, 'ok'], [5, 'warn'], [9, 'warn'], [10, 'bad'], [15, 'bad']]);
});
t('Geriatría: Lawton, Downton, Gijón, FRAIL, 4AT', () => {
  cuts('lawton', [[0, 'bad'], [1, 'bad'], [2, 'bad'], [3, 'bad'], [4, 'high'], [5, 'high'], [6, 'warn'], [7, 'warn'], [8, 'ok']]);
  cuts('downton', [[2, 'ok'], [3, 'bad']]);
  cuts('gijon', [[5, 'ok'], [9, 'ok'], [10, 'warn'], [14, 'warn'], [15, 'bad'], [25, 'bad']]);
  cuts('frail', [[0, 'ok'], [1, 'warn'], [2, 'warn'], [3, 'bad'], [5, 'bad']]);
  cuts('4at', [[0, 'ok'], [1, 'warn'], [3, 'warn'], [4, 'bad', /delirium/], [12, 'bad']]);
});

// ---------------------------------------------------------------- calculadoras
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} ≈ ${b}`);
t('CKD-EPI 2021 (Inker NEJM 2021) y estadios KDIGO', () => {
  // Ecuación sin raza: 142 × min(Scr/κ,1)^α × max(Scr/κ,1)^−1,200 × 0,9938^edad × 1,012 (mujer)
  near(ckdEpi2021(1, 50, false), 91.7, 0.1, 'hombre 50 a, Cr 1,0');
  near(ckdEpi2021(1, 50, true), 68.6, 0.1, 'mujer 50 a, Cr 1,0');
  near(ckdEpi2021(0.7, 50, true), 142 * 0.9938 ** 50 * 1.012, 0.01, 'mujer en κ');
  near(ckdEpi2021(0.9, 60, false), 142 * 0.9938 ** 60, 0.01, 'hombre en κ');
  assert.deepEqual([90, 89.9, 60, 45, 44.9, 30, 15, 14.9].map((g) => kdigo(g).id ?? kdigo(g).label.split(' ')[0]), ['G1', 'G2', 'G2', 'G3a', 'G3b', 'G3b', 'G4', 'G5']);
  let x = N('ckdepi', { sexo: 'Hombre' }, [], { cr: 1, edad: 50 }); assert.equal(x.line, 'FGe (CKD-EPI 2021): 92 ml/min/1,73 m² — G1');
  x = N('ckdepi', { sexo: 'Mujer' }, [], { cr: [88.4, 1], edad: 50 }); assert.equal(x.r.big, '69');
  assert.equal(N('ckdepi', { sexo: 'Mujer' }, [], { cr: 25, edad: 50 }).r.done, false);
});
t('Cockcroft-Gault (1976): ejemplo y mujer × 0,85', () => {
  assert.equal(Math.round(cockcroft(60, 72, 1, false)), 80);
  near(cockcroft(80, 60, 1.2, true), (60 * 60) / (72 * 1.2) * 0.85, 1e-9, 'mujer');
  assert.equal(N('cockcroft', { sexo: 'Mujer' }, [], { edad: 80, peso: 60, cr: 1.2 }).r.level, 'warn');
});
t('QTc: Bazett y Fridericia (QT 400 ms a 100 lpm), cortes 450/460 y 500', () => {
  near(bazett(400, 100), 400 / Math.sqrt(0.6), 0.01, 'Bazett'); assert.equal(Math.round(bazett(400, 100)), 516);
  near(fridericia(400, 100), 400 / Math.cbrt(0.6), 0.01, 'Fridericia'); assert.equal(Math.round(fridericia(400, 100)), 474);
  assert.equal(bazett(400, 60), 400);
  const Q = (sexo, qt) => N('qtc', { sexo }, [], { qt, fc: 60 }).r.level;
  assert.equal(Q('Hombre', 450), 'ok'); assert.equal(Q('Hombre', 451), 'warn');
  assert.equal(Q('Mujer', 460), 'ok'); assert.equal(Q('Mujer', 461), 'warn');
  assert.equal(Q('Hombre', 500), 'warn'); assert.equal(Q('Hombre', 501), 'bad');
  assert.match(N('qtc', { sexo: 'Hombre' }, [], { qt: 400, fc: 100 }).line, /^QTc: 474 ms \(Fridericia\), 516 ms \(Bazett\), FC 100 lpm — QTc prolongado$/);
});
t('SCORE2 / SCORE2-OP (región de riesgo bajo) frente a la fórmula publicada', () => {
  // Cálculo independiente con los coeficientes de SCORE2 (ESC 2021, tabla suplementaria) y la recalibración de bajo riesgo
  const ln = Math.log;
  const ref = ({ age, female, smoker, sbp, tc, hdl }) => {
    const a = (age - 60) / 5, s = (sbp - 120) / 20, t = tc - 6, h = (hdl - 1.3) / 0.5;
    const m = female
      ? { b: [0.4648, 0.7744, 0.3131, 0.1002, -0.2606, -0.1088, -0.0277, -0.0226, 0.0613], s0: 0.9776, c: [-0.7380, 0.7019] }
      : { b: [0.3742, 0.6012, 0.2777, 0.1458, -0.2698, -0.0755, -0.0255, -0.0281, 0.0426], s0: 0.9605, c: [-0.5699, 0.7476] };
    const x = m.b[0] * a + m.b[1] * smoker + m.b[2] * s + m.b[3] * t + m.b[4] * h + m.b[5] * a * smoker + m.b[6] * a * s + m.b[7] * a * t + m.b[8] * a * h;
    const r = 1 - m.s0 ** Math.exp(x);
    return 100 * (1 - Math.exp(-Math.exp(m.c[0] + m.c[1] * ln(-ln(1 - r)))));
  };
  for (const p of [{ age: 50, female: false, smoker: 0, sbp: 140, tc: 5.5, hdl: 1.3 }, { age: 45, female: true, smoker: 1, sbp: 125, tc: 6.2, hdl: 1.6 }, { age: 65, female: false, smoker: 1, sbp: 160, tc: 7, hdl: 1 }])
    near(score2({ ...p, smoker: !!p.smoker }), ref(p), 0.01, JSON.stringify(p));
  near(score2({ age: 50, female: false, smoker: false, sbp: 140, tc: 5.5, hdl: 1.3 }), 3.41, 0.01, 'ejemplo');
  // Cortes ESC 2021: < 50 años 2,5 / 7,5 %; 50-69: 5 / 10 %; ≥ 70: 7,5 / 15 %
  assert.deepEqual([[2.4, 45], [2.5, 45], [7.5, 45], [4.9, 55], [5, 55], [10, 55], [7.4, 75], [7.5, 75], [15, 75]].map(([r, a]) => score2Band(r, a).level), ['ok', 'warn', 'bad', 'ok', 'warn', 'bad', 'ok', 'warn', 'bad']);
  const x = N('score2', { sexo: 'Hombre', fuma: 'Sí' }, [], { edad: 45, pas: 120, ct: [200, 0], hdl: [50, 0] });
  assert.equal(x.r.done, true); assert.match(x.line, /^SCORE2: 3,5 % a 10 años — riesgo alto$/);
  assert.match(N('score2', { sexo: 'Mujer', fuma: 'Sí' }, [], { edad: 75, pas: 150, ct: [6, 1], hdl: [1.4, 1] }).line, /^SCORE2-OP: /);
});
t('Anion gap, sodio y calcio corregidos, osmolalidad, PAM, IMC, ITB, Parkland', () => {
  assert.equal(N('aniongap', {}, [], { na: 140, cl: 104, hco3: 24 }).line, 'Anion gap: 12 mEq/l — normal');
  assert.match(N('aniongap', {}, [], { na: 140, cl: 100, hco3: 10, alb: 2 }).line, /30 mEq\/l \(corregido por albúmina: 35\)/);
  assert.match(N('nacorr', {}, [], { na: 130, glu: 600 }).line, /142 mEq\/l \(Hillier; Katz 138\)/);
  assert.match(N('nacorr', {}, [], { na: 130, glu: [600 / 18, 1] }).line, /142 mEq\/l/);
  assert.equal(N('cacorr', {}, [], { ca: 8, alb: 2 }).r.big, '9,6');
  assert.match(N('osm', {}, [], { na: 140, glu: 90, urea: 30 }).line, /^Osmolalidad calculada: 290 mOsm\/kg/);
  assert.equal(N('osm', {}, [], { na: 140, glu: 90, urea: 30, med: 320 }).r.level, 'bad');
  assert.equal(N('pam', {}, [], { pas: 120, pad: 60 }).line, 'PAM: 80 mmHg (TA 120/60)');
  assert.equal(N('pam', {}, [], { pas: 80, pad: 50 }).r.level, 'bad');
  assert.equal(N('pam', {}, [], { pas: 80, pad: 90 }).line, '');
  assert.equal(N('imc', {}, [], { peso: 70, talla: 175 }).r.big, '22,9');
  assert.match(N('imc', {}, [], { peso: 100, talla: 170 }).line, /obesidad grado I$/);
  assert.equal(N('itb', {}, [], { bd: 130, bi: 120, td: 140, ti: 80 }).r.level, 'high');
  assert.match(N('itb', {}, [], { bd: 130, bi: 120, td: 180, ti: 300 }).r.label, /no compresibles/);
  assert.equal(N('itb', {}, [], { bd: 130, bi: 120, td: 100, ti: 300 }).r.level, 'high');
  assert.match(N('parkland', {}, [], { peso: 70, scq: 30 }).line, /8400 ml de Ringer lactato en 24 h — 4200 ml en las primeras 8 h \(525 ml\/h\)/);
});
t('campos numéricos: coma decimal, unidades y rango', () => {
  assert.equal(N('imc', {}, [], { peso: '70,5', talla: 175 }).r.big, '23');
  assert.equal(N('imc', {}, [], { peso: 70, talla: 300 }).r.bad.length, 1);
  assert.equal(N('ckdepi', { sexo: 'Hombre' }, [], { cr: [1, 1], edad: 50 }).r.done, false, '1 µmol/l es < 0,1 mg/dl');
  assert.equal(maxScore(scaleById('imc')), null);
});

// ---------------------------------------------------------------- buscar
t('buscar sin tildes, por sinónimo y por contenido', () => {
  const ids = (q) => searchScales(q.split(' ')).map((s) => s.id);
  assert.equal(ids('glasgow')[0], 'glasgow');
  assert.equal(ids('neumonia')[0], 'curb65');
  assert.ok(ids('tep').includes('wells-tep') && ids('tep').includes('perc'));
  assert.equal(ids('cha2ds2')[0], 'cha2ds2vasc');
  assert.equal(ids('CHA2DS2-VASc')[0], 'cha2ds2vasc');
  assert.equal(ids('dolor toracico')[0], 'heart');
  assert.equal(ids('sangrado digestivo')[0], 'gbs');
  assert.ok(ids('riñon').includes('ckdepi'));
  assert.ok(ids('filtrado').includes('ckdepi') && ids('filtrado').includes('cockcroft'));
  assert.ok(ids('sepsis').includes('qsofa') && ids('sepsis').includes('news2'));
  assert.ok(ids('depresion').includes('phq9') && ids('depresion').includes('gds15'));
  assert.ok(ids('qt largo').includes('qtc'));
  assert.ok(ids('regicor').length === 0);
  assert.deepEqual(searchExternal(['moca']).map((e) => e.name.split(' ')[0]), ['MoCA']);
  assert.ok(searchExternal(['mmse']).length === 1 && /^https:\/\//.test(searchExternal(['mmse'])[0].url));
  assert.equal(ids('bronquiolitis')[0], 'wood-downes');
  assert.equal(ids('laringitis')[0], 'westley');
  assert.ok(ids('dolor').includes('eva') && ids('dolor').includes('flacc'));
  assert.equal(ids('ULCERAS presion')[0], 'braden');
  assert.deepEqual(ids('zzzz'), []);
  assert.equal(searchScales([]).length, SCALES.length);
});

t('ACR TI-RADS (v2.1.0)', () => {
  const sc = scaleById('tirads');
  const ev = (sel) => evaluate(sc, sel);
  // Espongiforme: no se suma nada más
  assert.equal(ev({ comp: 1, punt: true }).label.slice(0, 3), 'TR1');
  assert.equal(ev({ comp: 1, punt: true }).score, 0);
  assert.equal(ev({ comp: 2, eco: 1, forma: 0, margen: 0 }).label.slice(0, 3), 'TR2');
  assert.equal(ev({ comp: 3, eco: 1, forma: 0, margen: 0 }).label.slice(0, 3), 'TR3');
  assert.equal(ev({ comp: 3, eco: 2, forma: 0, margen: 0 }).label.slice(0, 3), 'TR4');
  assert.equal(ev({ comp: 3, eco: 3, forma: 0, margen: 2 }).label.slice(0, 3), 'TR5');
  // Tamaño: TR4 1,5 cm → PAAF; 1 cm → seguimiento; 0,9 cm → nada
  assert.match(ev({ comp: 3, eco: 2, forma: 0, margen: 0, tam: '1,5' }).text, /PAAF\.$/);
  assert.match(ev({ comp: 3, eco: 2, forma: 0, margen: 0, tam: '1' }).text, /seguimiento/);
  assert.match(ev({ comp: 3, eco: 2, forma: 0, margen: 0, tam: '9', 'tam~u': 1 }).text, /ni PAAF ni seguimiento/);
  assert.match(copyText(sc, { comp: 3, eco: 2, forma: 1, margen: 0, punt: true }), /^ACR TI-RADS: TR5 \(10 puntos: sólido, hipoecoico, más alto que ancho, focos puntiformes\)/);
  assert.equal(searchScales(['nodulo', 'tiroideo'])[0].id, 'tirads');
});

console.log(`\n${n} pruebas correctas`);
