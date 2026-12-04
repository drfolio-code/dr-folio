// Pruebas de las escalas clínicas (v1.59.0): puntos, cortes, interpretación y línea para copiar.
// Ejecutar: node tools/tests/scales.test.mjs
import assert from 'node:assert/strict';
import { SCALES, scaleById, evaluate, copyText, maxScore, searchScales, visibleItems } from '../../public/js/scales.js';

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
    const iids = sc.items.map((i) => i.id);
    assert.equal(new Set(iids).size, iids.length, `${sc.id}: ids de ítems repetidos`);
    for (const it of sc.items) if (it.kind === 'choice') assert.ok(it.opts.length >= 2, `${sc.id}.${it.id}`);
    if (!sc.noScore && !sc.interpret) {
      const mx = maxScore(sc);
      assert.ok(sc.bands.at(-1).max >= mx, `${sc.id}: el último corte (${sc.bands.at(-1).max}) cubre el máximo (${mx})`);
      for (let i = 1; i < sc.bands.length; i++) assert.ok(sc.bands[i].max > sc.bands[i - 1].max, `${sc.id}: cortes ordenados`);
    }
  }
  assert.equal(SCALES.length, 22);
});
t('sin respuestas no hay resultado ni línea', () => {
  for (const sc of SCALES) {
    const r = evaluate(sc, {});
    if (sc.items.some((i) => i.kind === 'choice' && i.def == null && (!i.show || i.show({})))) { assert.equal(r.done, false, sc.id); assert.equal(copyText(sc, {}), '', sc.id); }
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

// ---------------------------------------------------------------- CHA2DS2-VASc
t('CHA₂DS₂-VASc: el sexo no cuenta para decidir', () => {
  let x = S('cha2ds2vasc', { edad: 0, sexo: 1 });
  assert.equal(x.r.score, 1); assert.equal(x.r.level, 'ok');
  x = S('cha2ds2vasc', { edad: 0, sexo: 0 }, ['hta']);
  assert.equal(x.r.score, 1); assert.equal(x.r.level, 'warn');
  x = S('cha2ds2vasc', { edad: 0, sexo: 1 }, ['hta']);
  assert.equal(x.r.score, 2); assert.equal(x.r.level, 'warn');
  x = S('cha2ds2vasc', { edad: 1, sexo: 1 }, ['hta']);
  assert.equal(x.r.score, 3); assert.equal(x.r.level, 'bad');
  assert.equal(x.line, 'CHA₂DS₂-VASc: 3 puntos (HTA, edad 65-74, mujer) — anticoagulación recomendada');
  assert.match(x.r.extra[0], /CHA₂DS₂-VA.*: 2/);
  x = S('cha2ds2vasc', { edad: 2, sexo: 0 }); assert.equal(x.r.score, 2); assert.equal(x.r.level, 'bad');
  x = S('cha2ds2vasc', { edad: 2, sexo: 1 }, ['ic', 'hta', 'dm', 'ictus', 'vasc']); assert.equal(x.r.score, 9);
  assert.equal(maxScore(scaleById('cha2ds2vasc')), 9);
  assert.equal(S('cha2ds2vasc', { edad: 0 }).r.done, false);
});

// ---------------------------------------------------------------- HAS-BLED
t('HAS-BLED: ≥ 3 alto', () => {
  assert.equal(S('hasbled', {}, ['e', 'd']).r.level, 'ok');
  const x = S('hasbled', {}, ['e', 'd', 'alc']);
  assert.equal(x.r.score, 3); assert.equal(x.r.level, 'bad');
  assert.equal(x.line, 'HAS-BLED: 3 puntos (edad > 65, antiagregantes/AINE, alcohol) — riesgo alto');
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

// ---------------------------------------------------------------- buscar
t('buscar sin tildes, por sinónimo y por contenido', () => {
  const ids = (q) => searchScales(q.split(' ')).map((s) => s.id);
  assert.equal(ids('glasgow')[0], 'glasgow');
  assert.equal(ids('neumonia')[0], 'curb65');
  assert.ok(ids('tep').includes('wells-tep') && ids('tep').includes('perc'));
  assert.equal(ids('cha2ds2')[0], 'cha2ds2vasc');
  assert.equal(ids('bronquiolitis')[0], 'wood-downes');
  assert.equal(ids('laringitis')[0], 'westley');
  assert.ok(ids('dolor').includes('eva') && ids('dolor').includes('flacc'));
  assert.equal(ids('ULCERAS presion')[0], 'braden');
  assert.deepEqual(ids('zzzz'), []);
  assert.equal(searchScales([]).length, SCALES.length);
});

console.log(`\n${n} pruebas correctas`);
