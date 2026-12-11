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
assert.equal(S.ftAntidote('<p>No existe antídoto específico.</p>'), 'Sin antídoto específico; tratamiento sintomático y de soporte.');
console.log('apartados OK');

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
assert.deepEqual(r.patch.contraindications, ['Hipersensibilidad.', 'Mi contraindicación']);
assert.deepEqual(r.patch.regimens.map((x) => `${x.src || 'tuya'}:${x.indication}`), ['ft:Dolor', 'tuya:Mi pauta']);
assert.deepEqual(r.patch.presentations, ['400 mg comp', '1 g sobres (mío)', '600 mg comp.']); // 200 mg ya no se comercializa; las de otra vía no se añaden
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
console.log('pediátrico OK');
