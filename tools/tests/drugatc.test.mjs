// node tools/tests/drugatc.test.mjs — clasificación farmacológica del Vademécum (v2.74.0)
import assert from 'node:assert/strict';
import { ATC_TREE, atcPath, ATC_PATHS } from '../../public/js/drugatc.js';
import { ATC_BY_NAME } from '../../public/js/drugatcdata.js';
// 1) ninguna carpeta con fármacos tiene subcarpetas: ninguna ruta de destino es el principio de otra
const leaves = [...new Set(ATC_TREE.map(([, p]) => p.join(' › ')))];
for (const a of leaves) for (const b of leaves) assert.ok(a === b || !b.startsWith(a + ' › '), `«${a}» tiene fármacos y subcarpetas («${b}»)`);
// 2) como mucho 3 niveles
for (const l of leaves) assert.ok(l.split(' › ').length <= 3, l);
// 3) todos los fármacos de la plantilla y la guía tienen carpeta
const miss = Object.entries(ATC_BY_NAME).filter(([, c]) => !atcPath(c)).map(([n]) => n);
assert.deepEqual(miss, []);
// 4) casos que deben ir donde se decidió
const at = (c) => atcPath(c).join(' › ');
assert.equal(at('N02BB02'), 'Analgesia y anestesia › AINE y analgésicos-antipiréticos › Pirazolonas');
assert.equal(at('N02BE01'), 'Analgesia y anestesia › AINE y analgésicos-antipiréticos › Paraaminofenoles');
assert.equal(at('M01AE01'), 'Analgesia y anestesia › AINE y analgésicos-antipiréticos › Propiónicos');
assert.equal(at('N02AX02'), 'Analgesia y anestesia › Opioides › Débiles');
assert.equal(at('N02AX06'), 'Analgesia y anestesia › Opioides › Potentes');
assert.equal(at('J01CR02'), 'Antibióticos › Betalactámicos › Penicilinas');
assert.equal(at('J01DD04'), 'Antibióticos › Betalactámicos › Cefalosporinas');
assert.equal(at('P01AB01'), 'Antibióticos › Nitroimidazoles');
assert.equal(at('N05CD08'), 'Psicofármacos › Benzodiacepinas');
assert.equal(at('N03AE01'), 'Psicofármacos › Benzodiacepinas');
assert.equal(at('N05BB01'), 'Alergia e inmunología › Antihistamínicos › 1.ª generación');
assert.equal(at('R06AX29'), 'Alergia e inmunología › Antihistamínicos › 2.ª generación');
assert.equal(at('R06AA59'), 'Urología y ginecología › Antieméticos del embarazo');
assert.equal(at('A03BA01'), 'Antídotos');
assert.equal(at('V03AB37'), 'Sangre y anticoagulación › Reversores de anticoagulantes');
assert.equal(at('N02BF02'), 'Analgesia y anestesia › Gabapentinoides');
assert.equal(at('C08DA01'), 'Cardiovascular › Calcioantagonistas › No dihidropiridínicos');
assert.equal(at('R03AL08'), 'Respiratorio › Corticoides inhalados › Triple terapia');
assert.equal(at('R03AL03'), 'Respiratorio › Broncodilatadores › Combinaciones de acción larga');
assert.equal(at('H01BB02'), 'Urología y ginecología › Uterotónicos');
assert.ok(ATC_PATHS.has('Antibióticos'));
console.log('drugatc: ok');
