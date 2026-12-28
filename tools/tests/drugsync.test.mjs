// node --import ./tools/cima/stub-loader.mjs tools/tests/drugsync.test.mjs
import assert from 'node:assert/strict';
const S = await import('../../public/js/drugsync.js');

// ---- apartados de la ficha técnica → listas
const c43 = '<p>No debe administrarse en pacientes con:</p><ul><li>Hipersensibilidad al principio activo o a alguno de los excipientes incluidos en la sección 6.1.</li><li>Insuficiencia hepática grave (ver sección 4.4).</li></ul>';
assert.deepEqual(S.ftContra(c43), ['Hipersensibilidad al principio activo o a alguno de los excipientes.', 'Insuficiencia hepática grave.']);
const c48 = '<table><tr><td>Sistema</td><td>Frecuencia</td><td>Reacción</td></tr><tr><td rowspan="2">Trastornos gastrointestinales</td><td>Frecuentes</td><td>Náuseas, vómitos</td></tr><tr><td>Raras</td><td>Pancreatitis</td></tr><tr><td>Trastornos del sistema nervioso</td><td>Muy frecuentes</td><td>Cefalea</td></tr></table>';
assert.deepEqual(S.ftFrequentAE(c48), ['cefalea', 'náuseas', 'vómitos']);
assert.deepEqual(S.ftFluids('<p>Diluir en cloruro de sodio 9 mg/ml (0,9 %) o glucosa 50 mg/ml (5 %).</p>'), ['SSF 0,9 %', 'SG 5 %']);
assert.deepEqual(S.ftCompat('<p>Este medicamento no debe mezclarse con otros excepto con los mencionados en la sección 6.6.</p>'), ['No mezclar con otros medicamentos, salvo los indicados para su dilución.']);
assert.equal(S.ftAntidote('<p>No existe antídoto específico.</p>'), '');
assert.equal(S.ftAntidote('<p>Puede administrarse naloxona para revertir la depresión respiratoria.</p>', 'Morfina'), 'naloxona');
console.log('apartados OK');

// ---- v2.46.0: corto
assert.equal(S.briefDose('Adultos y adolescentes de 12 a 18 años: Un comprimido (400 mg) cada 6-8 horas. No se tomarán más de 1.200 mg (3 comprimidos) al cabo de 24 horas.'), '400 mg c/6-8 h · máx 1.200 mg/día');
assert.equal(S.briefDose('Dosis diaria: 1.200-1.800 mg, administrados en varias dosis. Máx. 2.400 mg/día.'), '1.200-1.800 mg/día en varias tomas · máx 2.400 mg/día');
assert.equal(S.briefDose('250 mg a 500 mg cada 8 horas durante 10 días'), '250-500 mg c/8 h · 10 días');
assert.equal(S.briefItem('Insuficiencia renal grave (filtración glomerular inferior a 30 ml/min).'), 'Insuficiencia renal grave (FG < 30 ml/min)');
assert.equal(S.briefItem('Hipersensibilidad al ibuprofeno, a otros AINEs o a alguno de los excipientes'), 'Hipersensibilidad al ibuprofeno u otros AINE');
assert.equal(S.briefItem('Pacientes con deshidratación severa (causada por vómitos, diarrea o ingesta insuficiente de líquidos).'), 'Deshidratación severa');
assert.ok(S.briefItem('x '.repeat(80)).length <= 86);
assert.equal(S.ftPregnancy('<p>Durante el tercer trimestre está contraindicado.</p>'), 'Embarazo: contraindicado en el 3.er trimestre');
const cn = S.chuNotes({ notes: [{ h: '', items: ['Antídoto: flumazenilo'] }, { h: 'Sedación', items: ['Efecto en 1 min'] }] });
assert.match(cn.html, /<p><strong>Del Chuletario de Urgencias<\/strong><\/p><ul><li>Antídoto: flumazenilo<\/li><\/ul><p><strong>Sedación<\/strong><\/p>/);
assert.equal(S.briefItem('Midazolam Normon no debe mezclarse con inyecciones de compuestos alcalinos. 6.3'), 'No mezclar con inyecciones de compuestos alcalinos');
console.log('breve OK');

// ---- presentaciones de CIMA
const meds = [
  { nombre: 'FARMACOX 400 mg COMPRIMIDOS', vtm: { nombre: 'farmacox' }, formaFarmaceutica: { nombre: 'COMPRIMIDO' }, viasAdministracion: [{ nombre: 'VÍA ORAL' }], generico: false },
  { nombre: 'FARMACOX NORMON 600 mg COMPRIMIDOS EFG', vtm: { nombre: 'farmacox' }, formaFarmaceutica: { nombre: 'COMPRIMIDO' }, viasAdministracion: [{ nombre: 'VÍA ORAL' }], generico: true },
  { nombre: 'FARMACOX 10 mg/ml SOLUCION INYECTABLE', vtm: { nombre: 'farmacox' }, formaFarmaceutica: { nombre: 'SOLUCIÓN INYECTABLE' }, viasAdministracion: [{ nombre: 'VÍA INTRAVENOSA' }], generico: false },
  { nombre: 'OTRO 5 mg', vtm: { nombre: 'otro, farmacox' }, formaFarmaceutica: { nombre: 'COMPRIMIDO' }, viasAdministracion: [{ nombre: 'VÍA ORAL' }] }
];
const cp = S.cimaPres(meds, 'Farmacox');
assert.deepEqual(cp.map((c) => c.text), ['400 mg comp.', '600 mg comp.', '10 mg/ml sol. inyectable']);
assert.deepEqual(cp[0].brands, []); // la marca = el principio activo: no es marca
console.log('presentaciones OK');

// ---- syncDrug: lo de la plantilla se cambia, lo tuyo se queda
const pre = {
  main: { nregistro: '123', nombre: 'Farmacox 400 mg', url: 'https://cima.aemps.es/cima/dochtml/ft/123/FT_123.html' }, presFt: [], dates: {},
  lists: { contraindications: ['Hipersensibilidad.'], observations: ['Reacciones adversas frecuentes: cefalea.'], fluids: [], compat: [] },
  ftRegs: [{ indication: 'Dolor', type: 'VO', text: '400 mg cada 8 h' }],
  cima: cp.map((c) => ({ ...c, keys: [...c.keys] }))
};
const tpl = { name: 'Farmacox', presentations: ['400 mg comp', '200 mg comp'], contraindications: ['Úlcera activa'], observations: [],
  regimens: [{ indication: 'Congelaciones', type: 'VO', text: '400 mg' }] };
const d = { id: 'x', name: 'Farmacox', reviewed: true, importedAt: 1, updatedAt: 9e9, presentations: ['400 mg comp', '200 mg comp', '1 g sobres (mío)'],
  contraindications: ['Úlcera activa', 'Mi contraindicación'], observations: [],
  regimens: [{ id: 'a', indication: 'Congelaciones', type: 'VO', text: '400 mg' }, { id: 'b', indication: 'Mi pauta', type: 'VO', text: '1 g' }] };
const r = S.syncDrug(d, { pre, tpl, now: 1000 });
assert.ok(r.first && r.changed);
assert.deepEqual(r.patch.contraindications, ['Hipersensibilidad', 'Mi contraindicación']);
assert.deepEqual(r.patch.regimens.map((x) => `${x.src || 'tuya'}:${x.indication}`), ['ft:Dolor', 'tuya:Mi pauta']);
assert.deepEqual(r.patch.presentations, ['400 mg comp', '1 g sobres (mío)', '600 mg comp.', '10 mg/ml sol. inyectable']); // 200 mg ya no se comercializa; v2.48.0: también las de otras vías
assert.deepEqual(r.removed.map((x) => x.kind).sort(), ['contraindications', 'pres', 'reg']);
assert.equal(r.patch.reviewed, false);
// conservar lo que se quitaba
const rk = S.syncDrug(d, { pre, tpl, now: 1000, keep: new Set(['Úlcera activa']) });
assert.ok(rk.patch.contraindications.includes('Úlcera activa'));
// la segunda vez no cambia nada
const d2 = { ...d, ...r.patch };
assert.equal(S.syncDrug(d2, { pre, tpl, now: 2000 }).changed, false);
assert.equal(S.isAutoItem(d2, 'contraindications', 'Hipersensibilidad.'), true);
assert.equal(S.isAutoItem(d2, 'contraindications', 'Mi contraindicación'), false);
console.log('syncDrug OK');

// ---- editar a mano: lo automático quitado no vuelve; la pauta automática cambiada pasa a ser tuya
const ed = S.manualEditPatch(d2, { contraindications: ['Mi contraindicación'] });
assert.ok(ed.auto.hide.includes('contraindications:hipersensibilidad'));
const d3 = { ...d2, ...ed, contraindications: ['Mi contraindicación'] };
assert.deepEqual(S.syncDrug(d3, { pre, tpl, now: 3000 }).patch.contraindications, undefined);
const regs = d2.regimens.map((x) => (x.src ? { ...x, text: '600 mg cada 8 h' } : x));
const er = S.manualEditPatch(d2, { regimens: regs });
assert.equal(er.regimens[0].src, undefined);
console.log('editar a mano OK');

// ---- pediátrico: indicaciones y presentaciones no se tocan
const dp = { ...d, profile: 'ped', regimens: [{ id: 'g', indication: 'OMA', type: 'VO', text: '80 mg/kg/día', src: 'aragon' }] };
const rp = S.syncDrug(dp, { pre: { ...pre, ftRegs: [], cima: [] }, now: 1000 });
assert.equal(rp.patch.regimens, undefined);
assert.equal(rp.patch.presentations, undefined);
// v2.47.0: con posología de niños en la ficha técnica, la de la Guía de Aragón se sustituye (con su cálculo por peso)
const dg = { id: 'p', name: 'Farmacox', profile: 'ped', guideUpdate: 3, presentations: [], regimens: [{ id: 'g', indication: 'OMA', type: 'VO', text: '80 mg/kg/día' }] };
const rg = S.syncDrug(dg, { pre: { ...pre, ftRegs: [{ indication: 'General', type: 'VO', text: '20 mg/kg c/8 h' }], cima: [] }, now: 1000 });
assert.equal(rg.patch.regimens.length, 1);
assert.equal(rg.patch.regimens[0].src, 'ft');
assert.ok(rg.patch.regimens[0].calc && rg.patch.regimens[0].calcAuto);
assert.equal(rg.removed.filter((x) => x.kind === 'reg').length, 1);
console.log('pediátrico OK');

// ---- v2.47.0: indicaciones parecidas juntas
const gi = S.groupInds([{ indication: 'Neumonía', type: 'VO', text: '500 mg c/8 h' }, { indication: 'Pielonefritis', type: 'VO', text: '1 g c/12 h' }, { indication: 'Otitis media aguda', type: 'VO', text: '500 mg c/8 h' }, { indication: 'General', type: 'VO', text: '1 g' }]);
assert.equal(gi.filter((r) => r.indication === 'Infecciones').length, 2);
assert.equal(gi.find((r) => r.indication === 'Infecciones').note, 'Neumonía, Otitis media aguda');
console.log('agrupar OK');

// ---- v2.46.0: «Mis notas» con el Chuletario solo si están vacías o las puso la actualización
{
  const chu = { regs: [{ indication: 'Sedación', type: 'Bolo', text: '0,1 mg/kg' }], ci: [], obs: [], fluids: [], notes: [{ h: '', items: ['Antídoto: flumazenilo'] }] };
  const a = S.syncDrug({ id: 'm', name: 'Farmacox', presentations: [], regimens: [] }, { pre, chu, now: 5000 });
  assert.ok(a.body && /flumazenilo/.test(a.body.html) && a.patch.auto.notesAt === 5000);
  const b = S.syncDrug({ id: 'm', name: 'Farmacox', presentations: [], regimens: [], bodyAt: 4000 }, { pre, chu, now: 5000 });
  assert.equal(b.body, null); assert.equal(b.info.notes, 'mine');
  const c = S.syncDrug({ id: 'm', name: 'Farmacox', presentations: [], regimens: [], bodyAt: 5100, ...{ auto: a.patch.auto } }, { pre, chu: { ...chu, notes: [{ h: '', items: ['Otra'] }] }, now: 9000 });
  assert.ok(c.body && /Otra/.test(c.body.html));
  console.log('Mis notas OK');
}

// v2.87.0: dosis que antes no se leían (insulinas, molar, miligramos/mililitro)
{
  const { parseDose } = await import('../../public/js/drugsync.js');
  const t = (s) => parseDose(s)?.text;
  assert.equal(t('LANTUS 100 UNIDADES/ML SOLUCION INYECTABLE'), '100 UI/ml');
  assert.equal(t('NOVORAPID 100 U/ML SOLUCION'), '100 UI/ml');
  assert.equal(t('VITAMINA D3 FRESENIUS KABI 14.400 IU/ML GOTAS'), '14400 UI/ml');
  assert.equal(t('MINURIN 0,1 MILIGRAMOS/MILILITRO SOLUCION'), '0,1 mg/ml');
  assert.equal(t('BICARBONATO SODICO 1M GRIFOLS'), '1 M');
  assert.equal(t('BICARBONATO SODICO 1/6 M MEIN'), '1/6 M');
  assert.equal(t('EPINITRIL 5 mg/24h PARCHE'), '5 mg/24 h');
  console.log('dosis v2.87.0 OK');
}
{ // v2.120.0
  const S = await import('../../public/js/drugsync.js');
  assert.equal(S.briefDose('La dosis habitual es de 2,5 a 10 microgramos/kg/minuto, ésta debe ajustarse'), '2,5-10 µg/kg/min');
  assert.match(S.briefDose('Vía intravenosa o intraósea: 0,1 ml/kg de solución 1:10.000 (10 microgramos/kg) hasta 1 mg'), /^10 µg\/kg/);
  console.log('✓ v2.120.0: /min y dosis en masa antes que ml/kg');
}
