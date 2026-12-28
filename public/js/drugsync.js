// v2.45.0: «Actualizar desde la ficha técnica»: rehace las secciones de una ficha del Vademécum con la ficha técnica
// oficial (CIMA, AEMPS) y, en urgencias, con el Chuletario de Urgencias (que manda). Sin DOM ni Firebase: se prueba con
// node (tools/tests/drugsync.test.mjs) y lo usan la app (en línea, ficha a ficha o todas) y tools/regupdate/build2.mjs.
//
// Qué es automático y qué es tuyo:
//   · Indicaciones: cada pauta lleva `src` ('chu' Chuletario · 'ft' ficha técnica · 'aragon' Guía de Aragón). Sin `src`
//     = tuya (la has añadido o editado tú): nunca se toca.
//   · Presentaciones, observaciones, contraindicaciones, sueros y compatibilidad siguen en sus campos de siempre;
//     `d.auto.pres` y `d.auto.lists[campo]` dicen cuáles vinieron de la ficha técnica. Lo que no está ahí es tuyo.
//   · Lo automático que quitas a mano va a `d.auto.hide` y no vuelve al actualizar.
//   · Lo del Chuletario que trajo el archivo se guarda en `d.chu` para que «Actualizar» (en línea) lo siga usando.
// v2.47.0: solo ficha técnica (CIMA) en indicaciones, presentaciones y listas, también en el pediátrico (sus indicaciones
// salen de la posología pediátrica de la ficha técnica; las del adulto, de la de adultos). Las tablas por peso no se tocan.
// Del Chuletario solo queda «Mis notas» (adulto).
import { calcFromText, kgNotation } from './drugped.js';
import { htmlBlocks, decode, proposeFromFt, typeOfGroup } from './drugftfill.js';
import { syncPresFt, pickFt, ftTerm, ftDates, matchPresFt, firstPres, pedDocs, PED_FORM } from './drugft.js';
import { presGroup, presKind, presSplit, presBrandsOf, presInfoOf } from './drugbody.js';
import { planUnify, indKey } from './drugind.js';
import { sameActive, isActiveOf, brandClean } from './drugcanon.js';

const str = (x) => (x == null ? '' : String(x));
const nrm = (s) => str(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const sp = (s) => str(s).replace(/[\s ]+/g, ' ').trim();
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const key = (s) => nrm(s).replace(/[^a-z0-9%]+/g, ' ').trim();
const num = (s) => Number(String(s).replace(/(?<!(?:^|\D)0)\.(?=\d{3}\b)/g, '').replace(',', '.'));
const fmtN = (n) => String(Math.round(n * 1000) / 1000).replace('.', ',');
export const LIST_FIELDS = ['contraindications', 'observations', 'fluids', 'compat'];
export const SYNC_V = 9; // v2.123.0: urgencias del Chuletario guardado, sin infiltraciones, perfusiones sin «c/12 h» (antes 8: v2.122.0)
export const SYNC_V_OLD = 6; // v2.118.0: indicaciones solo de la ficha técnica (adulto); pediatría: FT y, si no trae dosis de niños, Guía de Aragón
/** v2.48.0: ámbito de una pauta del adulto: 'urg' (Chuletario y vías parenterales) o 'ap' (consulta) */
export const PAREN_T = new Set(['Bolo', 'IV', 'IO', 'IM', 'SC', 'Intranasal', 'Perfusión', 'Nebulizado']);
export const regScope = (r) => r?.scope || (r?.src === 'chu' ? 'urg' : '');

// ======================================================================================================
// 1. Presentaciones comercializadas de CIMA (lo mismo que tools/cima/build.mjs, v1.41.0)
// ======================================================================================================
/** ¿El principio activo del medicamento de CIMA (vtm) es el de la ficha? (sin sales; combinaciones con todos sus componentes) */
export function vtmMatch(name, vtm) { return sameActive(name, vtm); } // v2.87.0: la misma regla que la ficha técnica (drugcanon.js)
const EXCL = /disolvente para uso parenteral|dialisis|hemofiltr|hemodia|cardioplej|conservacion de organos|adhesivo tisular|aposito|implante|bastoncillo|prueba de provocacion/;
// v2.87.0: también «100 UNIDADES/ML», «100 U/ml», «14.400 IU/ML», «1.000 U.I», «0,1 MILIGRAMOS/MILILITRO»
const U = '(mg|g|mcg|microgramos?|miligramos?|µg|ui|u\\.i\\.?|iu|unidades|mmol|meq|%|ml|u)';
const DOSE_RE = new RegExp(`(\\d+(?:[.,]\\d+)*)\\s*${U}(?![a-z])((?:\\s*\\/\\s*(?:\\d+(?:[.,]\\d+)*)?\\s*(?:mg|g|mcg|microgramos?|ml|mililitros?|l|dosis|pulsaci[oó]n|inhalaci[oó]n|h|horas|24 horas)(?![a-z]))*)`, 'i');
const unitN = (u) => ({ microgramo: 'mcg', microgramos: 'mcg', 'µg': 'mcg', miligramo: 'mg', miligramos: 'mg', 'u.i.': 'UI', 'u.i': 'UI', ui: 'UI', iu: 'UI', u: 'UI', unidades: 'UI', meq: 'mEq', mmol: 'mmol' }[u.toLowerCase()] || u.toLowerCase());
/** «250 MG/5 ML» → { text: '250 mg/5 ml', key } (key: cantidad por unidad o concentración por ml, en mg) */
export function parseDose(s) {
  const cb = /(?:^|\s)(\d+(?:[.,]\d+)?)\/(\d+(?:[.,]\d+)?)(?:\/\d+(?:[.,]\d+)?)*\s*(mg|mcg|g)\b/i.exec(String(s));
  if (cb) { const f = { g: 1000, mg: 1, mcg: 0.001 }[cb[3].toLowerCase()]; return { text: cb[0].trim(), key: `m:${Math.round(num(cb[1]) * f * 1000) / 1000}`, combo: true }; }
  const m = DOSE_RE.exec(String(s));
  if (!m) { // v2.87.0: molar («BICARBONATO SÓDICO 1 M», «1/6 M»)
    const mo = /(?:^|\s)(\d+(?:[.,]\d+)?)(?:\/(\d+))?\s*m(?![a-z])/i.exec(String(s));
    return mo ? { text: `${mo[1]}${mo[2] ? `/${mo[2]}` : ''} M`, key: `M:${Math.round(num(mo[1]) / (mo[2] ? num(mo[2]) : 1) * 10000) / 10000}` } : null;
  }
  let v = num(m[1]); let u = unitN(m[2]);
  const rest = (m[3] || '').toLowerCase().replace(/microgramos?/g, 'mcg').replace(/mililitros?/g, 'ml').replace(/\/\s*24\s*h(?:oras)?\b/g, '/24 h').replace(/pulsaci[oó]n/g, 'pulsación').replace(/inhalaci[oó]n/g, 'inhalación').replace(/\s+/g, ' ').replace(/\s*\/\s*/g, '/').replace(/\/(\d+(?:[.,]\d+)?)(ml|mg|g|mcg)\b/g, '/$1 $2');
  if (u === 'mg' && v >= 1000 && v % 1000 === 0 && !rest) { v /= 1000; u = 'g'; }
  const text = `${fmtN(v)} ${u}${rest}`;
  const toMg = { g: 1000, mg: 1, mcg: 0.001 }[u];
  const ml = /\/(\d+(?:[.,]\d+)?)?\s*ml\b/.exec(rest);
  let k = `${u}:${v}`;
  if (u === '%' && !rest) return { text, key: `c:${Math.round(v * 10 * 1000) / 1000}` };
  if (toMg) k = ml ? `c:${Math.round((v * toMg) / (ml[1] ? num(ml[1]) : 1) * 1000) / 1000}` : `m:${Math.round(v * toMg * 1000) / 1000}`;
  if (toMg && /^\/(?:1 )?g\b/.test(rest)) k = `c:${Math.round(v * toMg * 1000) / 1000}`; // 20 mg/g = 2 %
  if (/\/(dosis|pulsación|inhalación)/.test(rest) && toMg) k = `d:${Math.round(v * toMg * 1000) / 1000}`;
  if (/\/(24 h|h|horas|24 horas)/.test(rest) && toMg) k = `h:${Math.round(v * toMg * 1000) / 1000}`;
  return { text, key: k };
}
const FORMS = [
  [/pelicula bucodispersable|pelicula bucal|pelicula orodispersable/, 'película bucodispersable', ''], [/bucodispersable|orodispersable|dispersables? en la boca|liofilizado oral|\bflas\b/, 'comp. bucodispersables', 'Comprimidos'], [/comprimido efervescente/, 'comp. efervescentes', 'Comprimidos'],
  [/masticable/, 'comp. masticables', 'Comprimidos'], [/comprimido.*(liberacion prolongada|liberacion modificada)/, 'comp. liberación prolongada', 'Comprimidos'],
  [/comprimido gastrorresistente/, 'comp. gastrorresistentes', 'Comprimidos'], [/comprimido sublingual/, 'comp. sublinguales', 'Comprimidos'],
  [/para chupar|pastilla/, 'comp. para chupar', 'Comprimidos'], [/comprimido bucal/, 'comp. bucales', 'Comprimidos'], [/comprimido vaginal/, 'comp. vaginales', 'Comprimidos'],
  [/comprimido dispersable/, 'comp. dispersables', 'Comprimidos'], [/comprimido y disolvente para suspension rectal/, 'enema', 'Enemas'],
  [/^comprimido/, 'comp.', 'Comprimidos'],
  [/capsula.*(liberacion prolongada|liberacion modificada)/, 'cáps. liberación prolongada', 'Cápsulas'], [/capsula.*gastrorresistente/, 'cáps. gastrorresistentes', 'Cápsulas'],
  [/capsula vaginal/, 'cáps. vaginales', 'Cápsulas'], [/^capsula/, 'cáps.', 'Cápsulas'],
  [/granulado efervescente|polvo efervescente/, 'sobres efervescentes', 'Sobres y granulado'],
  [/en sobre|granulado/, 'sobres', 'Sobres y granulado'],
  [/gotas orales/, 'gotas orales', 'Gotas'], [/jarabe/, 'jarabe', 'Jarabe, solución y suspensión'],
  [/polvo para suspension oral|suspension oral/, 'susp. oral', 'Jarabe, solución y suspensión'], [/polvo para solucion oral|solucion oral$|^solucion oral/, 'sol. oral', 'Jarabe, solución y suspensión'],
  [/emulsion oral/, 'emulsión oral', 'Jarabe, solución y suspensión'], [/solucion bucal|pulverizacion bucal/, 'sol. bucal', 'Lociones, sprays y otros'],
  [/supositorio/, 'sup.', 'Supositorios'], [/rectal/, 'sol. rectal', 'Enemas'],
  [/jeringa precargada/, 'jeringa precargada', 'Jeringas precargadas'], [/pluma precargada/, 'pluma', 'Plumas y autoinyectores'], [/cartucho/, 'cartucho', 'Plumas y autoinyectores'],
  [/polvo .*inyectable|liofilizado .*inyectable|polvo .*perfusion|liofilizado .*perfusion/, 'vial', 'Viales'],
  [/concentrado para solucion para perfusion/, 'concentrado para perfusión', 'Ampollas'],
  [/inyectable y para perfusion/, 'sol. inyectable', 'Ampollas'], [/(solucion|emulsion) para perfusion/, 'sol. para perfusión', 'Sueros y bolsas'],
  [/suspension inyectable/, 'susp. inyectable', 'Ampollas'], [/solucion inyectable/, 'sol. inyectable', 'Ampollas'],
  [/polvo oral/, 'polvo oral', 'Sobres y granulado'], [/^solucion para inhalacion$/, 'sol. para inhalación', 'Inhaladores'], [/polvo nasal/, 'polvo nasal', 'Lociones, sprays y otros'],
  [/pelicula bucal/, 'película bucal', 'Lociones, sprays y otros'], [/grageas?/, 'grageas', 'Comprimidos'], [/ovulo/, 'óvulos', 'Óvulos'],
  [/gotas nasales/, 'gotas nasales', 'Lociones, sprays y otros'], [/solucion vaginal/, 'sol. vaginal', 'Lociones, sprays y otros'],
  [/enjuague bucal/, 'colutorio', 'Lociones, sprays y otros'], [/emulsion inyectable/, 'emulsión inyectable', 'Ampollas'],
  [/^gas /, 'gas medicinal', ''], [/pulverizacion sublingual/, 'spray sublingual', 'Lociones, sprays y otros'], [/nebulizador/, 'sol. para nebulizador', 'Nebulización'], [/polvo para inhalacion/, 'polvo para inhalación', 'Inhaladores'],
  [/inhalacion en envase a presion/, 'inhalador', 'Inhaladores'],
  [/colirio/, 'colirio', 'Colirios'], [/pomada oftalmica|gel oftalmico/, 'pomada oftálmica', 'Colirios'],
  [/gotas oticas/, 'gotas óticas', ''], [/pulverizacion nasal/, 'pulverización nasal', 'Lociones, sprays y otros'],
  [/crema vaginal/, 'crema vaginal', 'Cremas, pomadas y geles'], [/ovulo/, 'óvulos', ''],
  [/crema/, 'crema', 'Cremas, pomadas y geles'], [/pomada/, 'pomada', 'Cremas, pomadas y geles'], [/\bgel\b/, 'gel', 'Cremas, pomadas y geles'],
  [/parche/, 'parche', 'Lociones, sprays y otros'], [/champu/, 'champú', 'Lociones, sprays y otros'], [/espuma/, 'espuma', 'Lociones, sprays y otros'],
  [/barniz/, 'barniz de uñas', 'Lociones, sprays y otros'], [/solucion cutanea|pulverizacion cutanea|emulsion cutanea|polvo cutaneo/, 'sol. cutánea', 'Lociones, sprays y otros']
];
function formOf(x) {
  const f = nrm(x.formaFarmaceutica?.nombre);
  const n = nrm(x.nombre);
  if (/\b(anapen|emerade|epipen)\b/.test(n)) return ['pluma', 'Plumas y autoinyectores']; // v2.97.0: autoinyectores de adrenalina
  for (const [re, short, label] of FORMS) if (re.test(f)) {
    if (/^(sol|susp)\. inyectable$/.test(short) || short === 'vial') {
      // v2.97.0: Anapen, Emerade, EpiPen son autoinyectores aunque CIMA diga «jeringa precargada»
      if (/anapen|emerade|epipen|autoinyect|pluma/.test(n)) return ['pluma', 'Plumas y autoinyectores'];
      if (/jeringa/.test(n)) return ['jeringa precargada', 'Jeringas precargadas'];
      if (/\bvial/.test(n)) return ['vial', 'Viales'];
      if (/cartucho|penfill|pumpcart/.test(n)) return ['cartucho', 'Plumas y autoinyectores'];
      if (/ampolla/.test(n)) return ['amp.', 'Ampollas'];
    }
    // «polvo/granulado para suspensión oral» sin «/ml» = sobres; «Konakion 2 mg/0,2 ml solución oral» no
    if (/^(susp|sol)\. oral$/.test(short) && (/sobre/.test(n) || (/polvo|granulado/.test(f) && !/\/\s*[\d.,]*\s*ml/.test(n)))) return ['sobres', 'Sobres y granulado'];
    return [short, label];
  }
  return [f, ''];
}
function viaOf(x, form) {
  const v = (x.viasAdministracion || []).map((y) => nrm(y.nombre));
  const has = (re) => v.some((y) => re.test(y));
  const iv = has(/intravenosa/), im = has(/intramuscular/), sc = has(/subcutanea/);
  if (!iv && !im && !sc && has(/infiltracion|epidural|perineural/) && !has(/oral/)) return 'Infiltración';
  if (iv && im && sc) return 'IV / IM / SC';
  if (iv && im) return 'IV / IM';
  if (iv && sc) return 'IV / SC';
  if (im && sc) return 'IM / SC';
  if (iv) return 'Intravenosa (IV)';
  if (im) return 'Intramuscular (IM)';
  if (sc) return 'Subcutánea (SC)';
  if (has(/intraarticular/)) return 'Intraarticular';
  if (has(/inhalatoria/)) return /nebuliz/.test(form) ? 'Nebulizada' : 'Inhalada';
  if (has(/sublingual/)) return 'Sublingual';
  if (has(/oral|bucal/)) return 'Oral';
  if (has(/nasal/)) return 'Intranasal';
  if (has(/oftalmica/)) return 'Oftálmica';
  if (has(/otica/)) return 'Ótica';
  if (has(/vaginal/)) return 'Vaginal';
  if (has(/rectal/)) return 'Rectal';
  if (has(/transdermica/)) return 'Transdérmica';
  if (has(/cutaneo|bucofaringeo|dental|epilesional/)) return 'Tópica';
  return 'Otras';
}
const title = (s) => s.toLowerCase().replace(/(^|[\s-])([a-záéíóúñü])/g, (m, a, b) => a + b.toUpperCase());
function brandOf(x) {
  // v2.91.0: un genérico con nombre propio (ERIMPOX … EFG) también es marca; «Apixabán Cinfa» lo quita brandClean
  const m = DOSE_RE.exec(x.nombre);
  let b = (m ? x.nombre.slice(0, m.index) : x.nombre.split(/\s{2,}| \d/)[0]).replace(/\s+/g, ' ').trim();
  b = b.split(/[,\s]+(?=(?:COMPRIMIDOS?|C[AÁ]PSULAS?|SOLUCI[OÓ]N|SUSPENSI[OÓ]N|POLVO|JARABE|GOTAS|PARCHES?|CREMA|POMADA|GEL|GRANULADO|SOBRES?|SUPOSITORIOS?|COLIRIO|LIOFILIZADO|EMULSI[OÓ]N|AEROSOL|INHALADOR|GAS)\b)/i)[0].trim();
  b = b.replace(/\s+(EFG|PEDIATRIC[OA]|INFANTIL|NIÑOS|FORTE|RETARD)$/i, '').trim();
  return b ? title(b).replace(/\b(?:[a-z]\.){2,}/gi, (m) => m.toUpperCase()) : ''; // «A.A.S.»
}
function allKeys(name) {
  const keys = new Set();
  const re = new RegExp(DOSE_RE.source, 'gi');
  let m, i = 0;
  while ((m = re.exec(name)) && i++ < 4) { const d = parseDose(m[0]); if (d) keys.add(d.key); }
  const alt = /\((\d+(?:[.,]\d+)?)\s*mg\)\s*\/\s*(\d+(?:[.,]\d+)?)\s*ml/i.exec(name);
  if (alt) { keys.add(`m:${num(alt[1])}`); keys.add(`c:${Math.round(num(alt[1]) / num(alt[2]) * 1000) / 1000}`); }
  return keys;
}
const INJ_FLAGS = { 'Intravenosa (IV)': ['iv'], 'Intramuscular (IM)': ['im'], 'Subcutánea (SC)': ['sc'], 'IV / IM': ['iv', 'im'], 'IV / SC': ['iv', 'sc'], 'IM / SC': ['im', 'sc'], 'IV / IM / SC': ['iv', 'im', 'sc'] };
const injGroup = (f) => { const iv = f.has('iv'), im = f.has('im'), sc = f.has('sc'); return iv && im && sc ? 'IV / IM / SC' : iv && im ? 'IV / IM' : iv && sc ? 'IV / SC' : im && sc ? 'IM / SC' : iv ? 'Intravenosa (IV)' : im ? 'Intramuscular (IM)' : 'Subcutánea (SC)'; };
/**
 * v2.87.0: dosis si el nombre no la dice («TROMALYT 300, CÁPSULAS…», «ZYRTEC COMPRIMIDOS RECUBIERTOS»): el campo `dosis` de
 * CIMA si es una sola cantidad («300 mg», «10 mg cetirizina dihidrocloruro»); parches de nitroglicerina «NITRODERM TTS 10»
 * = 10 mg/24 h (así se llaman).
 */
function doseOfField(x) {
  const n = nrm(x.nombre);
  const p = /\b(\d+(?:[.,]\d+)?)\s+parches?\b/.exec(n);
  if (p && /parche/.test(nrm(x.formaFarmaceutica?.nombre)) && /nitroglicerina/.test(nrm(x.vtm?.nombre))) return parseDose(`${p[1]} mg/24 h`);
  const t = str(x.dosis).trim();
  const m = /^(\d+(?:[.,]\d+)*)\s*(mg|g|mcg|microgramos?|µg|ui|u\.?i\.?|iu|unidades)\b(?:\s*\/\s*(?:1\s*)?ml)?([^\d]*)$/i.exec(t);
  const inj = /ampolla|inyect|perfusion/.test(n + nrm(x.formaFarmaceutica?.nombre)); // inyectables: solo si dice la concentración («94 mg/ml»)
  if (!m || /\//.test(m[3]) || /parche/.test(n) || (inj && !/\/\s*(?:1\s*)?ml/i.test(m[0]))) return null;
  return parseDose(m[0].replace(m[3], ''));
}
/** Medicamentos de CIMA de ese principio activo → presentaciones agrupadas [{ text, key, keys, form, label, group, brands }] */
export function cimaPres(list, name) {
  const m = new Map();
  for (const x of list || []) {
    if (x?.comerc === false || !isActiveOf(name, x)) continue;
    if (EXCL.test(nrm(x.formaFarmaceutica?.nombre)) || /^aire medicinal/.test(nrm(x.nombre))) continue; // el aire medicinal no es oxígeno
    const [form0] = formOf(x);
    // v2.87.0: sueros sin dosis en el nombre («RINGER LACTATO … SOLUCIÓN PARA PERFUSIÓN»)
    let d = parseDose(x.nombre) || doseOfField(x) || ((form0 === 'sol. para perfusión' && /^solucion de/.test(nrm(x.vtm?.nombre))) || form0 === 'gas medicinal' ? { text: '', key: 'nd' } : null);
    if (!d) continue;
    const alt = /\((\d+(?:[.,]\d+)?)\s*mg\)\s*\/\s*(\d+(?:[.,]\d+)?)\s*ml/i.exec(x.nombre);
    if (alt && /^\S+ UI/.test(d.text)) d = { text: `${fmtN(num(alt[1]))} mg/${fmtN(num(alt[2]))} ml`, key: `m:${num(alt[1])}` };
    const [form, label] = formOf(x);
    // v2.114.0: inyectables cuyo nombre solo dice la concentración («20 mg/ml solución inyectable») pero el campo «dosis» de CIMA da
    // lo que lleva el envase («40 mg») → «40 mg/2 ml»: el volumen sale de CIMA, no se inventa
    let vk = '';
    if (/inyect|perfus|ampolla/.test(nrm(x.formaFarmaceutica?.nombre) + ' ' + nrm(x.nombre))) {
      const c = /^(\d+(?:[.,]\d+)?)\s*(mg|g|mcg|µg|ui)\s*\/\s*ml$/i.exec(d.text || '');
      const t = /^(\d+(?:[.,]\d+)?)\s*(mg|g|mcg|µg|ui)\s*$/i.exec(str(x.dosis).trim());
      if (c && t && c[2].toLowerCase() === t[2].toLowerCase()) {
        const vol = num(t[1]) / num(c[1]);
        if (vol >= 0.1 && vol <= 100 && Math.abs(vol * 100 - Math.round(vol * 100)) < 1e-6) {
          const nd = parseDose(`${t[1]} ${c[2]}/${fmtN(vol)} ml`);
          if (nd) { d = nd; vk = `@${vol}`; }
        }
      }
    }
    // v2.87.0: parches de nitroglicerina: «10 mg» = 10 mg/24 h (así se llaman todos)
    if (form === 'parche' && /nitroglicerina/.test(nrm(x.vtm?.nombre)) && /^[\d,]+ mg$/.test(d.text)) d = parseDose(`${d.text}/24 h`);
    const group = viaOf(x, nrm(x.formaFarmaceutica?.nombre));
    const inj = INJ_FLAGS[group]; // v2.47.0: la misma ampolla IV en un medicamento e IM en otro = una sola presentación «IV / IM»
    const k = `${inj ? 'iny' : group}|${form}|${d.key}${vk}`;
    if (!m.has(k)) m.set(k, { text: `${d.text} ${form}`.trim(), key: d.key, keys: new Set(), form, label, group, brands: [], n: 0, inj: new Set() });
    const e = m.get(k); e.n++;
    if (inj) { inj.forEach((f) => e.inj.add(f)); e.group = injGroup(e.inj); }
    for (const kk of allKeys(x.nombre)) e.keys.add(kk);
    const b = brandClean(brandOf(x), name, x.vtm?.nombre || ''); // v2.87.0: sin «Adrenalina B. Braun» ni «Dolocatil Codeina 500/»
    if (b && label !== 'Sueros y bolsas' && !e.brands.some((y) => key(y) === key(b))) e.brands.push(b); // los sueros: solo laboratorios
  }
  // v2.53.0: ampolla y jeringa de la misma dosis son distintas. Pero «40 mg/0,4 ml sol. inyectable» (volumen ≤ 1 ml) de un
  // fármaco que tiene jeringas precargadas es una jeringa (heparinas): se junta con ella o pasa a «jeringa precargada».
  const all = [...m.values()];
  const hasJer = (g) => all.some((o) => o.group === g && /jeringa/.test(o.form));
  const out = [];
  for (const e of all) {
    const vol = /\/\s*(\d+(?:,\d+)?)\s*ml/i.exec(e.text);
    if (e.form === 'sol. inyectable' && vol && num(vol[1]) <= 1 && hasJer(e.group)) {
      const j = all.find((o) => o !== e && o.group === e.group && o.key === e.key && /jeringa/.test(o.form));
      if (j) { for (const b of e.brands) if (!j.brands.includes(b)) j.brands.push(b); continue; }
      e.form = 'jeringa precargada'; e.label = 'Jeringas precargadas'; e.text = e.text.replace(/sol\. inyectable$/, 'jeringa precargada');
    }
    const same = out.find((o) => o.text === e.text); // v2.87.0: el mismo texto de dos vías (anestesia dental e inyectable) = una
    if (same) { for (const b of e.brands) if (!same.brands.includes(b)) same.brands.push(b); same.n += e.n; continue; }
    out.push(e);
  }
  return out;
}
/** v2.53.0: envase de una presentación inyectable: amp · vial · jer · pluma · cart (o '' si no lo dice) */
export function containerOf(p) {
  const t = nrm(p);
  if (/autoinyect|pluma/.test(t)) return 'pluma';
  if (/jeringa|jer/.test(t)) return 'jer';
  if (/cartucho/.test(t)) return 'cart';
  if (/vial/.test(t)) return 'vial';
  if (/amp|ampolla|sol\.? inyectable|susp\.? inyectable|concentrado/.test(t)) return 'amp';
  return '';
}
// v2.53.0: «20 mg/0,2 ml» y «40 mg/0,4 ml» tienen la misma concentración pero son jeringas distintas
const amtKey = (t) => [...exKeys(t)].find((k) => k.startsWith('m:')) || '';
const sameAmt = (p, c) => { const a = amtKey(p), b = c.key.startsWith('m:') ? c.key : amtKey(c.text); return !a || !b || a === b; };
const sameBox = (a, b) => { const x = containerOf(a), y = containerOf(b); return !x || !y || x === y; };
/** Claves de una presentación tuya: la de su dosis y, si es «2,5 mg/2,5 ml», también la cantidad (2,5 mg) */
function exKeys(p, dd = parseDose(p)) {
  const ks = new Set(dd ? [dd.key] : []);
  const m = /(\d+(?:[.,]\d+)?)\s*(mg|g|mcg|µg)\s*\/\s*\d/i.exec(str(p));
  if (m) ks.add(`m:${Math.round(num(m[1]) * ({ g: 1000, mg: 1, mcg: 0.001, 'µg': 0.001 }[m[2].toLowerCase()]) * 1000) / 1000}`);
  if (/\/\s*inh|\/\s*puls/i.test(str(p)) && dd) ks.add(dd.key.replace(/^m:/, 'd:'));
  return ks;
}
const FAM = { 'Gotas': 'liq', 'Jarabe, solución y suspensión': 'liq', 'Ampollas': 'iny', 'Viales': 'iny', 'Sueros y bolsas': 'iny', 'Jeringas y plumas': 'iny', 'Jeringas precargadas': 'iny', 'Plumas y autoinyectores': 'iny' };
const sameFam = (a, b) => a === b || (FAM[a] && FAM[a] === FAM[b]);
const variant = (s) => { const x = nrm(s); return (x.replace(/dispersables? en la boca/g, 'bucodisp').match(/bucodisp|eferv|mastic|prolongad|retard|gastrorres|sublingual|chupar|\bbucal|vaginal/) || [''])[0].replace(/^bucodisp.*/, 'bucodisp').replace(/^eferv.*/, 'eferv').replace(/^mastic.*/, 'mastic').replace(/^retard$/, 'prolongad') || (/\bflas\b|liotab|liofilizado oral|orodisp|en la boca/.test(x) ? 'bucodisp' : /dispers/.test(x) ? 'dispers' : ''); };

/**
 * v2.91.0: a qué presentación va cada marca escrita a mano. cimaList = medicamentos de CIMA de esas marcas.
 * Misma dosis, forma y envase → esa presentación; si la ficha no la tiene, se propone la de CIMA como nueva.
 * → [{ brand, p, isNew, group, label }]
 */
export function brandPlan(presentations, cimaList, name, brands) {
  const out = [];
  for (const b of brands) {
    const nb = nrm(b);
    const meds = cimaList.filter((m) => nrm(m.nombre).startsWith(nb));
    if (!meds.length) continue;
    for (const c of cimaPres(meds.map((m) => ({ ...m, generico: false })), name)) {
      const hit = presentations.find((p) => [...exKeys(p)].some((k) => k === c.key || c.keys.has(k)) && sameFam(presKind(p).label, c.label) && variant(p) === variant(c.form) && sameBox(p, c.text) && sameAmt(p, c));
      out.push({ brand: b, p: hit || c.text, isNew: !hit, group: c.group, label: c.label });
    }
  }
  return out;
}
/**
 * v2.92.0: ¿qué marcas son genéricos (EFG) con nombre propio? Según CIMA (`generico`): una marca es genérica si todos
 * sus medicamentos lo son. `checked` = las que se han encontrado (las demás se quedan como estaban)
 */
export function brandGenOf(cimaList, brands) {
  const checked = [], gen = [];
  for (const b of brands || []) {
    const nb = nrm(b);
    const meds = (cimaList || []).filter((m) => { const n = nrm(m.nombre); return n === nb || n.startsWith(`${nb} `); });
    if (!meds.length) continue;
    checked.push(b);
    if (meds.every((m) => m.generico)) gen.push(b);
  }
  return { checked, gen };
}
/** Une lo comprobado con lo que ya había; null si no cambia */
export function mergeBrandGen(d, res) {
  const old = (d.brandGen || []).filter((b) => (d.brands || []).includes(b));
  const next = [...new Set([...old.filter((b) => !res.checked.includes(b)), ...res.gen])].sort((a, b) => a.localeCompare(b, 'es'));
  return JSON.stringify(next) === JSON.stringify([...(d.brandGen || [])].sort((a, b) => a.localeCompare(b, 'es'))) ? null : next;
}

// ======================================================================================================
// 2. Apartados de la ficha técnica → listas cortas
// ======================================================================================================
const txt = (h) => sp(decode(str(h).replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, ' ')));
const REFS = /\s*\((?:ver|véase|vea)[^)]*\)|\s*\(secci[oó]n(?:es)? [\d. ,y]+\)/gi;
const tidy = (s) => sp(str(s).replace(REFS, '').replace(/\s+([,.;:])/g, '$1').replace(/^[-–•·*\s]+/, '').replace(/[;,\s]+$/, ''));
/** Recorta en el final de una frase (o de una palabra) */
export function clip(s, n = 220) {
  s = sp(s);
  if (s.length <= n) return s;
  const cut = s.slice(0, n);
  const i = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('; '));
  if (i > n * 0.55) return cut.slice(0, i + 1).trim();
  return `${cut.replace(/\s+\S*$/, '')}…`;
}
const sentences = (s) => sp(s).split(/(?<=[.;])\s+(?=[A-ZÁÉÍÓÚÑ¿(«])/).map((x) => x.trim()).filter(Boolean);
const flat = (html) => htmlBlocks(html).filter((b) => !b.h).map((b) => sp(b.full || b.text)).filter(Boolean);
// la etiqueta del principio («Tratamiento», «Inyección SC») como frase aparte: así no se pega al texto
const flatL = (html) => htmlBlocks(html).filter((b) => !b.h).map((b) => sp(b.label && b.text ? `${b.label.replace(/[.:]\s*$/, '')}. ${b.text}` : b.full || b.text)).filter(Boolean);
const CONNECT = /^(?:por (?:lo )?tanto|por ello|por este motivo|en consecuencia|as[ií] pues|as[ií]|adem[aá]s|sin embargo|no obstante|por otra parte|en general|asimismo),?\s+/i;
// «Tratamiento Los efectos…», «Inyección SC No mezclar…»: un título pegado delante de la frase
const HEADW = /^(?:[A-ZÁÉÍÓÚÑ][\wáéíóúñ/-]*(?:\s+[\wáéíóúñ/-]+){0,2})\s+(?=(?:Los|Las|El|La|En|Se|No|Si|Cuando|Debe|Deben|Puede|Pueden|Este|Esta|Para|Con|Un|Una|Hay|Existe|Es)\s)/;
const unlead = (s) => cap(str(s).replace(HEADW, '').replace(CONNECT, ''));

/** 4.3 → contraindicaciones (una por punto) */
export function ftContra(html) {
  const out = [];
  for (let t of flat(html)) {
    t = tidy(t);
    if (!t || t.length < 6) continue;
    if (/^(no procede|ninguna conocida|no se conocen)/i.test(t)) continue;
    if (/[:]\s*$/.test(t) && t.length < 180) continue; // «No debe administrarse en pacientes con:»
    t = t.replace(/^(?:[-–•·]\s*)/, '');
    if (/hipersensibilidad al principio activo|hipersensibilidad a (?:la sustancia activa|alguno de los excipientes)/i.test(t)) t = 'Hipersensibilidad al principio activo o a alguno de los excipientes.';
    t = t.replace(/\s*incluidos? en la secci[oó]n 6\.1/i, '');
    t = cap(clip(t, 240));
    if (out.some((x) => key(x) === key(t))) continue;
    out.push(t);
    if (out.length >= 14) break;
  }
  return out;
}

const FREQ_WORDS = [['muy frecuente', 1], ['frecuente', 2]];
const isFreq = (s) => /^\s*(muy\s+)?frecuentes?\b|^\s*(poco|muy\s+raras?|raras?|no\s+conocida|frecuencia\s+no)/i.test(s);
const freqRank = (s) => { const n = nrm(s); if (/^\s*muy frecuente/.test(n)) return 1; if (/^\s*frecuente/.test(n)) return 2; return 9; };
const AE_JUNK = /^(sistema|clase|frecuencia|reacci[oó]n|trastornos|exploraciones|lesiones|procedimientos|infecciones|neoplasias)\b/i;
function aeTerms(s) {
  return sp(str(s).replace(/\([^)]*\)/g, '').replace(/\d+\s*$/, ''))
    .split(/\s*[,;]\s*|\s+y\s+(?=[a-záéíóú])|\n/)
    .map((x) => x.replace(/^[-–•·*\s]+|[.*†‡\d\s]+$/g, '').trim())
    .filter((x) => x.length >= 3 && x.length <= 48 && !/^(muy|frecuentes?|poco|raras?)\b/i.test(x) && !AE_JUNK.test(x) && !/\b(pacientes|ensayos|estudios|tabla|frecuencia)\b/i.test(x));
}
function tableRows(t) {
  const grid = [];
  (t.match(/<tr\b[\s\S]*?<\/tr>/gi) || []).forEach((row, r) => {
    grid[r] ||= [];
    let c = 0;
    for (const cm of row.match(/<t[dh]\b[\s\S]*?<\/t[dh]>/gi) || []) {
      while (grid[r][c] != null) c++;
      const rs = Math.max(1, +(/rowspan="?(\d+)/i.exec(cm)?.[1] || 1)), cs = Math.max(1, +(/colspan="?(\d+)/i.exec(cm)?.[1] || 1));
      const v = txt(cm);
      for (let i = 0; i < rs; i++) for (let j = 0; j < cs; j++) (grid[r + i] ||= [])[c + j] = v;
      c += cs;
    }
  });
  return grid;
}
/** 4.8 → reacciones adversas muy frecuentes y frecuentes (nombres sueltos, máx. 12) */
export function ftFrequentAE(html) {
  const found = [];
  const push = (rank, list) => { for (const x of list) if (!found.some((f) => key(f.t) === key(x))) found.push({ t: x, rank }); };
  const h = str(html);
  // tablas: la columna de la frecuencia y, en la misma fila, la reacción
  for (const t of h.match(/<table\b[\s\S]*?<\/table>/gi) || []) {
    const g = tableRows(t);
    const ncol = Math.max(0, ...g.map((r) => r.length));
    for (const row of g) {
      for (let j = 0; j < ncol; j++) {
        const c = row[j] || '';
        if (!isFreq(c) || c.length > 50) continue;
        const rk = freqRank(c);
        if (rk > 2) continue;
        // la reacción: la celda siguiente (o la de antes si es la última)
        const r = row[j + 1] && !isFreq(row[j + 1]) ? row[j + 1] : (j > 0 && !isFreq(row[j - 1]) && j === ncol - 1 ? row[j - 1] : '');
        if (r) push(rk, aeTerms(r));
      }
      // tabla por frecuencia en columnas (cabecera «Muy frecuentes | Frecuentes | …»)
    }
    const head = g[0] || [];
    head.forEach((c, j) => {
      const rk = isFreq(c) && c.length < 50 ? freqRank(c) : 9;
      if (rk > 2) return;
      for (const row of g.slice(1)) if (row[j] && !isFreq(row[j])) push(rk, aeTerms(row[j]));
    });
  }
  // texto: «Frecuentes (≥1/100 a <1/10): cefalea, mareo.» · listas con la etiqueta «Frecuentes»
  const plain = h.replace(/<table\b[\s\S]*?<\/table>/gi, ' ');
  for (const b of htmlBlocks(plain)) {
    const full = sp(b.full || b.text);
    const m = /^(muy\s+frecuentes?|frecuentes?)\b[^:]{0,40}:\s*(.+)$/i.exec(full) || (b.label && /^(muy\s+frecuentes?|frecuentes?)\b/i.test(b.label) ? [null, b.label, b.text] : null);
    if (m && m[2]) push(freqRank(m[1]), aeTerms(m[2].split(/\.(\s|$)/)[0]));
  }
  return found.sort((a, b) => a.rank - b.rank).slice(0, 12).map((x) => x.t.charAt(0).toLowerCase() + x.t.slice(1));
}
const SEV_RE = /anafila|shock|stevens|necr[oó]lisis|dress|agranulocitosis|aplasia|pancitopenia|hepatitis fulminante|insuficiencia hep[aá]tica|arritmia|torsade|qt\b|qtc|depresi[oó]n respiratoria|apnea|convulsi|hemorragia|sangrado|perforaci|serotonin|neurol[eé]ptico maligno|hipertermia maligna|angioedema|broncoespasmo|rabdomi[oó]lisis|suicid|muerte|mortal|hipoglucemia|hiperpotasemia|hipotensi[oó]n grave|bradicardia grave|s[ií]ndrome de abstinencia|dependencia|metahemoglobin|insuficiencia renal|nefrotoxic|ototoxic|tendin|colitis/i;
const WARN_RE = /contraindicad|no se debe|no debe|no se recomienda|dosis m[aá]xima|no exceder|vigilar|monitoriz|control(?:ar)? (?:de |la |el )|precauci[oó]n|riesgo/i;
/** 4.4 → los avisos más importantes (frases cortas con riesgo grave), máx. n, en el orden del texto */
export function ftWarnings(html, n = 3, { adult = true } = {}) {
  const cands = [];
  flatL(html).forEach((p, i) => sentences(tidy(p)).forEach((s, j) => {
    if (s.length < 30 || s.length > 260 || /^(en |los |las )?(ensayos|estudios)/i.test(s)) return;
    if (adult && /\bni[nñ]os\b|pedi[aá]tric|lactantes|prematur|neonat|adolescentes/i.test(s)) return;
    if (!WARN_RE.test(s) && s.length < 60) return; // «Ha habido casos graves…»: sin contexto no sirve
    if (/^(?:ha habido|se han (?:notificado|descrito|observado|comunicado)) (?:casos|informes)/i.test(s) && !WARN_RE.test(s)) return;
    const sc = (SEV_RE.test(s) ? 3 : 0) + (WARN_RE.test(s) ? 2 : 0) - s.length / 260;
    if (sc >= 2.5) cands.push({ s, sc, o: i * 100 + j });
  }));
  const best = cands.sort((a, b) => b.sc - a.sc).slice(0, n).sort((a, b) => a.o - b.o);
  return best.map((x) => unlead(x.s.replace(/[;,.]*\s*$/, '.')));
}
/** 4.2 → cómo se administra (1-2 frases: «administrar en bolo lento de 3-5 min», «diluir en…», «con o sin comida») */
export function ftAdmin(html) {
  const bl = htmlBlocks(html);
  let on = false;
  const got = [];
  for (const b of bl) {
    const lab = sp(b.h ? b.text : b.label);
    if (/forma de administraci|modo de administraci|v[ií]a de administraci/i.test(lab)) { on = true; if (!b.h && b.text) got.push(b.text); continue; }
    if (on && b.h) break;
    if (on && !b.h) got.push(sp(b.full || b.text));
    if (got.length >= 3) break;
  }
  const s = sentences(tidy(got.join(' '))).filter((x) => x.length > 35 && /administr|bolo|perfusi|inyect|diluir|diluci|minutos|tragar|comida|alimentos|ayunas|agua|vaso|lent/i.test(x)
    && !/^[^.]{0,45}\b(?:v[ií]a|uso) (?:oral|intravenosa|subcut[aá]nea|intramuscular|cut[aá]nea|rectal)\.?$/i.test(x));
  return s.slice(0, 2).map((x) => unlead(clip(x, 220)));
}
/** 4.9 → el antídoto si lo dice (v2.46.0: solo su nombre; «sin antídoto» no se pone) */
export function ftAntidote(html, name = '') {
  const all = sentences(tidy(flatL(html).join(' ')));
  if (all.some((x) => /no (?:existe|hay|se dispone de|se conoce)\s+(?:un\s+|ning[uú]n\s+)?ant[ií]doto/i.test(x))) return '';
  const nn = nrm(name);
  for (const x of all) {
    if (!/ant[ií]doto|revert|antagonis|administrar|tratamiento de (?:la )?sobredosis/i.test(x)) continue;
    const a = ANTIDOTES.find(([re, n]) => re.test(x) && !nn.includes(nrm(n).slice(0, 6)));
    if (a) return a[1];
  }
  return '';
}
/** 4.6 (y 4.3) → «Embarazo: contraindicado en el 3.er trimestre» / «no recomendado» (v2.46.0: corto) */
export function ftPregnancy(html, contra = '') {
  const all = sentences(tidy(flatL(`${html} ${contra}`).join(' ')));
  const has = (re) => all.some((x) => re.test(x));
  const ci = (x) => /contraindicad/i.test(x);
  const tri = all.find((x) => ci(x) && /(tercer|3\.?\s*(?:er|º)?)\s*trimestre/i.test(x) && /embaraz|gestaci|trimestre/i.test(x));
  const out = [];
  if (tri) out.push('contraindicado en el 3.er trimestre');
  else if (all.some((x) => ci(x) && /embaraz|gestaci/i.test(x) && !/lactancia/i.test(x.split(/embaraz|gestaci/i)[0]))) out.push('contraindicado');
  else if (all.some((x) => /no se recomienda|evitar|no (?:se )?debe/i.test(x) && /embaraz|gestaci/i.test(x))) out.push('evitar salvo necesidad');
  const lac = all.find((x) => /lactancia/i.test(x) && /contraindicad|no se recomienda|interrumpir|suspender|evitar|no (?:se )?debe/i.test(x));
  const res = out.filter(Boolean).length ? `Embarazo: ${out[0]}` : '';
  return [res, lac ? 'Lactancia: evitar' : ''].filter(Boolean).join(' · ');
}
const FLUIDS = [
  [/cloruro (?:de )?sodio[^.;]{0,30}(?:9 ?mg\/ml|0[,.]9 ?%)|(?:0[,.]9 ?%|9 ?mg\/ml)[^.;]{0,25}cloruro (?:de )?sodio|suero (?:salino )?fisiol[oó]gico|\bssf\b/i, 'SSF 0,9 %'],
  [/glucosa[^.;]{0,25}(?:50 ?mg\/ml|\b5 ?%)|(?:50 ?mg\/ml|\b5 ?%)[^.;]{0,15}(?:de )?glucosa|dextrosa[^.;]{0,15}\b5 ?%|\bsg ?5/i, 'SG 5 %'],
  [/glucosa[^.;]{0,25}(?:100 ?mg\/ml|\b10 ?%)|dextrosa[^.;]{0,15}\b10 ?%/i, 'SG 10 %'],
  [/glucosalin|glucosa[^.;]{0,15}cloruro (?:de )?sodio[^.;]{0,20}(?:0[,.]3|0[,.]45)/i, 'SGS'],
  [/ringer[- ]lactato|ringer con lactato|lactato de ringer|soluci[oó]n de hartmann|\bringer\b/i, 'Ringer lactato']
];
/** 6.6 y 4.2 → sueros con los que se diluye */
export function ftFluids(...htmls) {
  const t = txt(htmls.join(' '));
  if (!/diluir|diluci|perfusi|reconstitu|mezcla|soluci[oó]n para/i.test(t)) return [];
  const out = [];
  for (const [re, n] of FLUIDS) if (re.test(t) && !out.includes(n)) out.push(n);
  return out;
}
/** 6.2 → una línea de incompatibilidades */
export function ftCompat(html) {
  const t = tidy(flatL(html).join(' '));
  if (!t || /^no procede|no se han descrito|no se conocen/i.test(t)) return [];
  if (/no debe(?:n)? mezclarse con otros|no se debe mezclar con otros|no mezclar con otros/i.test(t)) return [/excepto|salvo/i.test(t) ? 'No mezclar con otros medicamentos, salvo los indicados para su dilución.' : 'No mezclar con otros medicamentos.'];
  const s = sentences(t).find((x) => /incompatib|precipita|no mezclar|no debe mezclarse/i.test(x));
  return s ? [unlead(clip(s, 220))] : [];
}

// ======================================================================================================
// 2b. v2.46.0: todo corto y esquemático (para leer de un vistazo; el detalle está en la ficha técnica)
// ======================================================================================================
const ABBR = [
  [/[aá]cido acetilsalic[ií]lico/gi, 'AAS'], [/antiinflamatorios? no esteroide[oa]s?/gi, 'AINE'], [/\bAINEs\b/g, 'AINE'],
  [/inhibidores selectivos de la ciclooxigenasa-?2(?:\s*\(Cox-?2\))?/gi, 'COX-2'],
  [/filtraci[oó]n glomerular|tasa de filtraci[oó]n glomerular|\bTFG\b/gi, 'FG'], [/aclaramiento de creatinina/gi, 'ClCr'],
  [/\b(?:inferior(?:es)?|menor(?:es)?) (?:a|de|que)\s+(?=\d)/gi, '< '], [/\b(?:superior(?:es)?|mayor(?:es)?) (?:a|de|que)\s+(?=\d)/gi, '> '],
  [/gastrointestinal(es)?/gi, 'digestiva'], [/insuficiencia card[ií]aca/gi, 'IC'], [/\(clase (I{1,3}V?|IV) de la NYHA\)/gi, '(NYHA $1)'],
  [/sistema nervioso central/gi, 'SNC'], [/electrocardiograma/gi, 'ECG'], [/\b(?:tensi[oó]n|presi[oó]n) arterial/gi, 'TA'],
  [/(\d)\s*horas?\b/g, '$1 h'], [/(\d)\s*minutos?\b/g, '$1 min'], [/(\d)\s*microgramos?\b/g, '$1 µg'], [/(\d)\s*miligramos?\b/g, '$1 mg'],
  [/\bml\b/g, 'ml'], [/\s*\(p\. ?ej\.?[^)]*\)/gi, ''], [/\s*\(por ejemplo[^)]*\)/gi, ''], [/\s*\(e\. ?g\.?[^)]*\)/gi, '']
];
const abbr = (s) => ABBR.reduce((t, [re, r]) => t.replace(re, r), str(s));
const LEAD = [
  [/^(?:uso en |en )?pacientes (?:que )?(?:hayan|han) (?:experimentado|tenido|presentado|sufrido)\s+/i, 'Antecedente de '],
  [/^(?:uso en |en )?pacientes con antecedentes? de\s+/i, 'Antecedente de '],
  [/^(?:uso en |en )?pacientes (?:con|que (?:presenten|tengan|padezcan|sufran))\s+/i, ''],
  [/^(?:uso en |en )?pacientes en (?:los |las )?(?:cuales|que)\s+/i, 'Si '],
  [/^(?:uso en |en )?pacientes\s+/i, ''], [/^(?:los |las )?pacientes\s+/i, ''], [/^tambi[eé]n\s+/i, ''],
  [/^se debe tener precauci[oó]n (?:en|con)\s+/i, 'Precaución en '], [/^(?:la|el|los|las)\s+(?=[a-záéíóúñ]+\s+de\s)/i, ''],
  [/^se debe evitar\s+/i, 'Evitar '], [/^se deben? (?:utilizar|usar|administrar) con precauci[oó]n en\s+/i, 'Precaución en '],
  [/^(?:debe|deben|se debe|se deben) (?:utilizarse|usarse|administrarse) con precauci[oó]n en\s+/i, 'Precaución en '],
  [/^se recomienda\s+/i, ''], [/^se debe\s+/i, ''], [/^no se debe\s+/i, 'No '], [/^es necesario\s+/i, ''], [/^es importante\s+/i, '']
];
// donde se puede cortar una frase larga sin perder lo esencial
const CUTS = [' tras ', ' debido ', ' relacionad', ' causad', ', incluid', ' incluyendo', ' ya que', ' porque', ', puesto que', ' dado que', ' en los que', ' en las que', ', especialmente', ', sobre todo', ' como consecuencia', ', lo que', ', por lo que', ', con el riesgo', ', con riesgo', ' que pueda', ' que puedan', ', que ', ' (', '; '];
// incisos que sobran («, especialmente la combinación de…,», «, al igual que otros IBP,»)
const INCISO = /,\s*(?:especialmente|sobre todo|en particular|incluyendo|incluid[oa]s?|al igual que|como por ejemplo|p\. ?ej\.?|tales como|como)\b[^,.;]*,/gi;
const STOPEND = /\s+(?:de|del|la|el|en|y|o|u|a|al|con|por|para|los|las|que|un|una|su|sus|se|e|antes|durante)$/i;
const trimEnd = (x) => { let y = x.replace(/[\s,;:.]+$/, ''); for (let i = 0; i < 4 && STOPEND.test(y); i++) y = y.replace(STOPEND, ''); return y; };
/** Un punto corto (contraindicación, observación): sin «pacientes con», sin paréntesis largos, ≤ max caracteres */
export function briefItem(s0, max = 85) {
  let s = sp(abbr(tidy(str(s0)))).replace(/\s*\(([^()]*)\)/g, (m, x) => (/\d|NYHA|FG|ClCr/.test(x) && x.length <= 26 ? ` (${x})` : ''));
  s = sentences(s)[0] || s;
  s = s.replace(/[.;:]+$/, '').trim();
  for (const [re, r] of LEAD) if (re.test(s)) { s = s.replace(re, r); break; }
  if (/^hipersensibilidad/i.test(s)) s = s.replace(/,\s*a otr([oa]s)\b/i, ' u otr$1').replace(/,?\s*(?:o|y)?\s*(?:a|al?) (?:alguno|cualquiera|uno) de (?:los|sus) excipientes.*$|,?\s*(?:o|y)\s+a los excipientes.*$/i, '');
  if (/precipitan?\s+(?:ataques de |crisis de )?asma|broncoespasmo/i.test(s) && /AAS|AINE|sustancias/i.test(s0 + s)) s = 'Asma, broncoespasmo o urticaria con AAS u otros AINE';
  s = s.replace(/\bpreviamente\s+/gi, '').replace(/\s+(?:con|de) acci[oó]n similar/gi, '').replace(/^tambi[eé]n se debe tener precauci[oó]n en\s+/i, 'Precaución en ').replace(/enfermedades que supongan una /i, '').replace(/tendencia incrementada al sangrado/i, 'tendencia al sangrado').replace(/^generalmente\s+/i, '');
  s = s.replace(/\s+u otras reacciones (?:de tipo )?al[eé]rgic\w*/i, '').replace(/\s+de acci[oó]n similar/i, '').replace(INCISO, '');
  // «Insuficiencia renal: ajustar dosis», «Precaución en insuficiencia hepática», «No usar con nelfinavir»
  const ins = /^(?:en |uso en )?(?:pacientes (?:con |que presenten )?)?((?:insuficiencia|alteraci[oó]n) (?:renal|hep[aá]tica)(?: grave| moderada| leve)?|ancianos|edad avanzada)\b/i.exec(s);
  if (ins && /ajust|reduc|disminu/i.test(s)) s = `${cap(ins[1])}: ajustar dosis`;
  else if (ins && /precauci[oó]n/i.test(s)) s = `Precaución en ${ins[1].toLowerCase()}`;
  s = s.replace(/\s+(?:\(?secci[oó]n\s*)?\d\.\d\.?\)?$/i, '').replace(/^(?:[A-ZÁÉÍÓÚÑ][\wáéíóúñ-]*\s+){1,3}no (?:se )?deben? mezclarse con\s+/, 'No mezclar con ');
  s = s.replace(/^(?:el |la )?[\wáéíóúñ-]+ no (?:se )?debe (?:utilizarse|administrarse|usarse|utilizar|administrar|usar)(?: de forma)?(?: concomitante(?:mente)?)?\s+(?:junto )?con\s+/i, 'No usar con ');
  if (s.length > max) {
    for (const c of CUTS) { const i = s.indexOf(c, 18); if (i > 18 && i <= max) { s = s.slice(0, i); break; } }
  }
  if (s.length > max) s = `${trimEnd(s.slice(0, max).replace(/[\s,;]+\S*$/, ''))}…`;
  return cap(trimEnd(s).replace(/\s+/g, ' '));
}
const NUMR = '\\d[\\d.,]*(?:\\s*(?:-|–|a)\\s*\\d[\\d.,]*)?';
const UNITR = '(?:(?:µg|mcg|microgramos?|mg)\\/(?:h|hora|min(?:uto)?)|UI\\/kg(?:\\/(?:d[ií]a|h(?:ora)?|min(?:uto)?))?|mg\\/kg(?:\\/(?:d[ií]a|h(?:ora)?|min(?:uto)?|dosis))?|(?:µg|mcg|microgramos?)\\/kg(?:\\/(?:h(?:ora)?|min(?:uto)?|d[ií]a))?|ml\\/kg(?:\\/(?:h(?:ora)?|d[ií]a))?|mg|g|µg|mcg|microgramos?|UI|unidades|ml|mmol|mEq|gotas|comprimidos?|c[aá]psulas?|sobres?|inhalaci(?:[oó]n|ones)|pulsaci(?:[oó]n|ones)|aplicaci(?:[oó]n|ones)|supositorios?)';
const fixRange = (x) => sp(x).replace(/(\d)\s*(?:-|–|a)\s*(?=\d)/, '$1-').replace(/\/minuto\b/i, '/min').replace(/\/hora\b/i, '/h').replace(/microgramos?/i, 'µg').replace(/mcg/i, 'µg').replace(/c[aá]psulas?/i, 'cáps').replace(/comprimidos?/i, 'comp');
const FREQ_WORDS2 = [[/\b(?:una|1) vez al d[ií]a|cada 24 h/i, 'c/24 h'], [/\b(?:dos|2) veces al d[ií]a/i, 'c/12 h'], [/\b(?:tres|3) veces al d[ií]a/i, 'c/8 h'], [/\b(?:cuatro|4) veces al d[ií]a/i, 'c/6 h']];
/** Texto de una pauta de la ficha técnica → «400 mg c/6-8 h · máx 1.200 mg/día» (si no se entiende, recortado) */
export function briefDose(t0) {
  const t = abbr(sp(kgNotation(str(t0))).replace(REFS, '').replace(/(\d) (\d{3})(?!\d)/g, '$1$2')
    .replace(/\/\s*kg\s+de\s+peso(?:\s+corporal)?/gi, '/kg').replace(/\s+(mg|g|µg|mcg|microgramos?|UI|ml)\s+por\s+kg(?:\s+de\s+peso(?:\s+corporal)?)?/gi, ' $1/kg')
    .replace(/\/kg\s*(?:\/\s*24\s*h(?:oras)?|al d[ií]a|diari[oa]s?|por d[ií]a)/gi, '/kg/día').replace(/\/kg\s*(?:\/\s*|por\s+)(?:dosis|toma)/gi, '/kg')).replace(/(\d[\d.,]*)\s*(mg|g|µg|mcg|UI|ml)\s*(?:-|–|a)\s*(\d[\d.,]*)\s*\2\b/g, '$1-$3 $2');
  let dm = new RegExp(`(?:^|[\\s(:])(${NUMR})\\s*(${UNITR})(?![a-z])(?!\\s*\\/\\s*(?:ml|l)\\b)`, 'i').exec(t); // v2.122.0: «0,1 mg/ml» es una concentración, no una dosis
  if (!dm) return clip(t, 110);
  // v2.120.0: «0,1 ml/kg de solución 1:10.000 (10 µg/kg)»: los ml dependen de la dilución → manda la dosis en masa
  if (/^ml/i.test(dm[2])) { const mm = new RegExp(`(?:^|[\\s(:])(${NUMR})\\s*((?:mg|µg|mcg|microgramos?|g|UI|mmol|mEq)\\/kg(?:\\/(?:d[ií]a|h(?:ora)?|min(?:uto)?|dosis))?)(?![a-z])`, 'i').exec(t); if (mm) dm = mm; }
  let dose = `${fixRange(dm[1])} ${fixRange(dm[2])}`.replace(/(µg|mcg|microgramos?)\/(?:h|hora)/i, 'µg/h');
  // «1 comprimido (650 mg)» → 650 mg
  const pm = /^comp|^c[aá]ps|^sobre/i.test(fixRange(dm[2])) ? new RegExp(`^\\s*\\((${NUMR})\\s*(mg|g|µg)\\)`, 'i').exec(t.slice(dm.index + dm[0].length)) : null;
  if (pm) dose = `${fixRange(pm[1])} ${pm[2]}`;
  const near = t.slice(Math.max(0, dm.index - 25), dm.index + dm[0].length + 30);
  const after = t.slice(dm.index + dm[0].length, dm.index + dm[0].length + 30);
  const perDay = !/^\s*(?:\/dosis|como dosis (?:individual|[uú]nica)|por (?:dosis|toma))/i.test(after) && (/dosis diaria/i.test(t.slice(Math.max(0, dm.index - 25), dm.index)) || /^\s*(?:\([^)]*\)\s*)?(?:\/\s*d[ií]a|al d[ií]a|diari[ao]s?\b|\/24 h|en 24 h|cada 24 h)/i.test(after)) && !/\/kg\/d/i.test(dose);
  void near;
  if (perDay) dose += '/día';
  const mx = new RegExp(`(?:m[aá]x(?:imo|ima)?\\.?|no (?:se )?(?:deben?|debe)?\\s*(?:tomar[aá]n?|tomar[aá]|tomarse|exceder[aá]n?|superar(?:se)?|exceder(?:se)?|sobrepasar(?:se)?|administrar[aá]n?|administrarse)(?:\\s+(?:más de|de|los|las|la|el|una dosis de|dosis de))*|sin (?:superar|sobrepasar|exceder)|hasta un m[aá]ximo de|dosis (?:diaria )?m[aá]xima(?: diaria)?(?: recomendada)?(?: es)?(?: de)?)\\s*(?:de\\s*)?:?\\s*(${NUMR})\\s*(${UNITR})(?![a-z])([^.;]{0,45})`, 'i').exec(t);
  const tf = mx ? t.replace(mx[0], ' ') : t; // la frecuencia, sin la frase del máximo («no más de 4 g cada 24 h»)
  const parts = [dose];
  const fm = /cada\s+(\d+(?:\s*(?:-|–|a|ó|o)\s*\d+)?)\s*h\b/i.exec(tf);
  const vm2 = /(\d)\s*(?:a|-|ó|o)\s*(\d)\s*veces al d[ií]a/i.exec(tf);
  if (fm) parts.push(`c/${fixRange(fm[1].replace(/\s*[óo]\s*/, '-'))} h`);
  else if (vm2 && !perDay) parts.push(`c/${fmtN(24 / num(vm2[2]))}-${fmtN(24 / num(vm2[1]))} h`);
  else { const w = FREQ_WORDS2.find(([re]) => re.test(tf)); if (w && !perDay) parts.push(w[1]); }
  const W2N = { dos: 2, tres: 3, cuatro: 4, seis: 6 };
  const tm = /(?:en|repartid[oa]s? en|dividid[oa]s? en|administrad[oa]s? en)\s+((?:\d+|dos|tres|cuatro|seis)(?:\s*(?:-|–|a|o|ó)\s*(?:\d+|dos|tres|cuatro|seis))?|varias)\s+(?:tomas|dosis)/i.exec(tf);
  const oneOr = /dosis [uú]nica o (?:en )?(?:dos|2) (?:tomas|dosis)/i.test(tf); // «en dosis única o en dos tomas» → «en 1-2 tomas»
  const perDayNow = perDay || /\/kg\/d[ií]a/i.test(dose);
  if (perDayNow && oneOr) parts[0] += ' en 1-2 tomas';
  if (perDayNow && tm && !oneOr) parts[0] += ` en ${tm[1].replace(/\b(dos|tres|cuatro|seis)\b/gi, (w) => W2N[w.toLowerCase()]).replace(/(\d)\s*(?:-|–|a|o|ó)\s*(\d)/, '$1-$2')} tomas`;
  const vm = /\b(dosis única|en bolo|bolo lento|lentamente|en perfusi[oó]n|perfusi[oó]n continua)\b/i.exec(tf);
  if (vm && !(fm && /única/i.test(vm[1])) && !(oneOr && /única/i.test(vm[1]))) parts.push(vm[1].toLowerCase());
  const du = /durante\s+(\d+(?:\s*(?:-|–|a)\s*\d+)?\s*(?:d[ií]as|semanas|meses))/i.exec(tf);
  const out = [parts.join(' ')];
  if (du) out.push(fixRange(du[1]));
  if (mx) {
    const day = /\/\s*d[ií]a|al d[ií]a|en 24 h|\/24 h|diari|cada 24|al cabo de 24/i.test(mx[3]) || /dosis diaria|diaria/i.test(mx[0]) || /diaria|al d[ií]a/i.test(t.slice(Math.max(0, mx.index - 30), mx.index));
    const m = `máx ${fixRange(mx[1])} ${fixRange(mx[2])}${day && !/\/d[ií]a/.test(mx[2]) ? '/día' : ''}`;
    if (!out[0].includes(m.slice(4))) out.push(m);
  }
  return out.join(' · ').replace(/(^|[^\d.,])(\d)(\d{3})(?![\d.,])/g, '$1$2.$3'); // 3450 → 3.450
}
/** Título corto de una indicación (≤ 48) */
export function briefTitle(t0) {
  let t = sp(abbr(str(t0))).replace(/\s*\([^)]*\)/g, '').replace(/[.:;,\s]+$/, '');
  t = t.replace(/^a largo plazo de(?:l)? (?:la |el )?/i, 'Mantenimiento: ').replace(/^tratamiento (?:sintom[aá]tico )?(?:de(?:l)?|para) (?:la |el |los |las )?/i, '').replace(/^alivio (?:sintom[aá]tico )?de(?:l)? (?:la |el |los |las )?/i, '');
  if (t.length > 48) { const i = Math.max(t.lastIndexOf(',', 48), t.lastIndexOf(' y ', 48)); t = i > 14 ? t.slice(0, i) : `${t.slice(0, 46).replace(/\s+\S*$/, '')}…`; }
  return cap(t.trim()) || 'General';
}
const ANTIDOTES = [[/naloxona/i, 'naloxona'], [/flumazenilo/i, 'flumazenilo'], [/n-?acetilciste[ií]na/i, 'N-acetilcisteína'], [/protamina/i, 'protamina'],
  [/idarucizumab/i, 'idarucizumab'], [/andexanet/i, 'andexanet alfa'], [/fitomenadiona|vitamina k\b/i, 'vitamina K'], [/glucag[oó]n/i, 'glucagón'], [/fisostigmina/i, 'fisostigmina'],
  [/sugammadex/i, 'sugammadex'], [/hidroxocobalamina/i, 'hidroxocobalamina'], [/azul de metileno/i, 'azul de metileno'], [/fragmentos fab|anticuerpos antidigoxina|digifab/i, 'Fab antidigoxina'],
  [/emulsi[oó]n lip[ií]dica|intralipid/i, 'emulsión lipídica 20 %'], [/bicarbonato s[oó]dico/i, 'bicarbonato sódico'], [/atropina/i, 'atropina'], [/neostigmina/i, 'neostigmina'],
  [/complejo protromb[ií]nico/i, 'complejo protrombínico'], [/dantroleno/i, 'dantroleno'], [/octre[oó]tido/i, 'octreótido'], [/fomepizol/i, 'fomepizol'], [/deferoxamina/i, 'deferoxamina']];
// ======================================================================================================
// 3. Indicaciones de la ficha técnica (lo mismo que tools/regupdate/build.mjs, v2.39.0)
// ======================================================================================================
const PAREN = new Set(['Bolo', 'IV', 'IO', 'IM', 'SC', 'Intranasal', 'Perfusión', 'Nebulizado', 'Inhalado']);
export function simplifyFt(list) {
  const out = [];
  for (const r0 of list) {
    let t = str(r0.indication || 'General').replace(/^[-–•·\s]+/, '').replace(/[.:;,\s…]+$/, '').trim();
    if (/^\([^)]*\)$/.test(t)) t = 'General'; // v2.122.0: «(incluidos los de edad avanzada)» no es una indicación
    t = t.replace(/^.*?\b(est[aá]n?\s+)?indicad[oa]s?\s+(en|para)\s+(el\s+)?(tratamiento\s+(sintom[aá]tico\s+)?(de|del)\s+)?(la|el|los|las)?\s*/i, '').trim();
    t = t ? cap(t) : 'General';
    if (/^(este|esta) medicamento/i.test(t)) t = 'General';
    const r = { ...r0, indication: t };
    // v2.122.0: si la dosis no está al principio, se empieza en la frase que la dice (sin las de «máximo»)
    { const DR = /\d[\d.,]*\s*(?:-|–|a)?\s*[\d.,]*\s*(?:mg|g|mcg|µg|microgramos?|ui|unidades|ml|mmol|meq|gotas?|comprimidos?|c[aá]psulas?|sobres?|inhalaci(?:[oó]n|ones)|pulsaci(?:[oó]n|ones)|aplicaci(?:[oó]n|ones)|pulverizaci(?:[oó]n|ones)|parches?|supositorios?)(?![a-záéíóú])/i;
      const tx = str(r.text);
      if (!DR.test(tx.slice(0, 110))) { const ss = tx.split(/(?<=[.;])\s+/); const k = ss.findIndex((x) => DR.test(x.slice(0, 45)) && !/m[aá]xim|no (?:debe|deber[aá]|se debe)|superar|exceder|deben? tratarse|equival|corresponde|contiene|\s=\s/i.test(x)); if (k > 0) r.text = ss.slice(k).join(' '); } }
    // v2.122.0: «5 g (2 viales). Se puede considerar una segunda dosis en:» → sin la última frase que acaba en «:»
    r.text = str(r.text).replace(/(?<=[.;])\s+[^.;]*:\s*$/, '').replace(/\s*(?:\(|,)?\s*(?:al menos|con(?: un vaso de)?|en)?\s*(?:\d+[\d.,]*\s*ml|un vaso) de (?:agua|l[ií]quido|zumo)\)?/gi, '');
    if (!/\d/.test(r.text || '') || /:\s*$/.test(r.text) || str(r.text).trim().length < 4) continue;
    // la dosis tiene que estar al principio («Pueden requerirse dosis superiores pero… máx. 2.400 mg/día» no es una pauta)
    if (/^(?:pueden?|en algunos|algunos pacientes|si (?:es|fuera) necesario|si no se obtiene|en caso|en casos|no se debe|no debe)/i.test(str(r.text).trim())) continue;
    if (/\bno (?:es|est[aá]) (?:adecuad|indicad|recomendad)|\bno debe (?:ser )?(?:usad|utilizad|administrad)|\bno para (?:su )?uso|\bno utilizar/i.test(str(r.text).slice(0, 140))) continue;
    if (/puede(?:n)? diluirse|diluir(?:se)? (?:con|en) (?:una )?soluci[oó]n|^(?:se )?(?:debe )?diluir/i.test(str(r.text).slice(0, 90))) continue; // instrucciones de dilución, no dosis // v2.120.0: avisos, no dosis
    if (!/\d[\d.,]*\s*(?:-|–|a)?\s*[\d.,]*\s*(?:mg|g|mcg|µg|microgramos?|ui|unidades|ml|mmol|meq|gotas?|comprimidos?|c[aá]psulas?|sobres?|inhalaci(?:[oó]n|ones)|pulsaci(?:[oó]n|ones)|aplicaci(?:[oó]n|ones)|pulverizaci(?:[oó]n|ones)|parches?|supositorios?)(?![a-záéíóú])/i.test(str(r.text).slice(0, 110))) continue;
    if (out.some((x) => x.type === r.type && key(x.indication) === key(r.indication))) continue;
    if (/ml\/min|insuficiencia|renal|hep[aá]tic|ancian|edad avanzada|di[aá]lisis|alcoholismo|desnutri|deshidrat|hemodi/i.test(r.indication.replace(/(\w) (\w{1,3})\b/g, '$1$2'))) continue;
    if (/alcoh[oó]lic|insuficiencia (?:renal|hep)|ancian|edad avanzada|di[aá]lisis/i.test(str(r.text).slice(0, 50)) || /ml\/min|\bTFG|aclaramiento de creatinina|incrementa la actividad|actividad plasm/i.test(str(r.text).slice(0, 140))) continue;
    if (r.indication.length > 70 || /^principios generales|^posolog/i.test(r.indication) || /^\(|\bpeso\b|\bkg\b|^\d|\d\s*(?:mg|ml|g|%|microgramos)\b/i.test(r.indication)) r.indication = 'General';
    r.indication = r.indication === 'General' ? 'General' : briefTitle(shortInd(r.indication));
    if (out.some((x) => x.type === r.type && key(x.indication) === key(r.indication))) continue; // una por indicación y vía
    r.text = briefDose(r.text); // v2.46.0: «400 mg c/6-8 h · máx 1.200 mg/día»
    if (!/^[\d.,]/.test(r.text)) continue; // v2.122.0: sin una dosis al principio no es una pauta («La dosis… depende de…»)
    { // «1 comp c/4-6 h» → «650 mg c/4-6 h» (la dosis de la presentación de esa ficha técnica)
      const u = /^(\d+(?:[.,]\d+)?)(?:-(\d+(?:[.,]\d+)?))? (comp|cáps|sobres?)\b/.exec(r.text);
      const pd = u && (parseDose(str(r0.pres || '')) || parseDose(str(r0._nm || '')));
      const mg = pd && /^m:/.test(pd.key) ? Number(pd.key.slice(2)) : 0;
      if (mg) { const gOk = (x) => num(x) * mg >= 1000 && (num(x) * mg) % 1000 === 0; const g = gOk(u[1]) && (!u[2] || gOk(u[2])); const f = (x) => fmtN(g ? num(x) * mg / 1000 : num(x) * mg); r.text = r.text.replace(u[0], `${f(u[1])}${u[2] ? `-${f(u[2])}` : ''} ${g ? 'g' : 'mg'}`); }
    }
    { const m = /^([\d.,-]+ \S+)(?:\/día)? · máx ([\d.,-]+ \S+?)(?:\/día)?$/.exec(r.text); if (m && key(m[1]) === key(m[2])) continue; } // «1500 mg · máx 1500 mg»: es el máximo, no una dosis
    delete r.dose; delete r.freq; delete r.duration; delete r.max;
    const k = key(r.text).slice(0, 120) + '|' + (r.type || '');
    const same = out.find((x) => x._k === k);
    if (same) { const kk = (x) => key(x).replace(/\b(de|del|la|el|los|las)\b/g, '').replace(/\s+/g, ' '); if (!kk(same.indication).includes(kk(r.indication)) && !kk(r.indication).includes(kk(same.indication)) && same.indication.length + r.indication.length < 60) same.indication = same.indication === 'General' ? r.indication : `${same.indication} · ${r.indication}`; continue; }
    out.push({ ...r, _k: k });
  }
  // títulos: fuera los que no son una indicación («Dosis recomendada», «Poblaciones especiales», «… está indicado», nombres)
  const JUNK = /^como alternativa|^tratamiento$|^procesos$|^otras situaciones|^otros\b|^otras\b|^mediante|^administraci|^inyecci|^que\s|^monoterapia$|^(?:dosis|posolog|poblaci|diferentes|general|forma|adultos|ni[nñ]os|pacientes|mantenimiento$|uso|v[ií]a|presentaci)|est[aá]n? indicad|kwikpen|\bpen\b|^(?:o|y|e|u|en|de|con|sin|para|a)\s|[≥≤<>]|\d|^[^aeiouáéíóú\s]+$/i;
  for (const r of out) {
    const parts = [...new Set(r.indication.split(/\s*·\s*/).map((x) => x.replace(/^[^A-Za-zÁÉÍÓÚÑáéíóúñ]+/, '')).map((x) => cap(trimEnd(x.replace(/\s+(?:de|del|con|en|antes|despu[eé]s|durante)$/i, '')).trim())).filter((x) => x && !JUNK.test(x) && !/\s\S\s\S\s/.test(x.replace(/\b(?:a|o|y|e|u|de|en)\b/g, ''))))];
    r.indication = parts.length ? parts.slice(0, 2).map((x) => shortInd(x)).join(' · ') : 'General';
  }
  for (let i = out.length - 1; i > 0; i--) if (out.slice(0, i).some((x) => x.type === out[i].type && key(x.indication) === key(out[i].indication) && x.indication === 'General' && key(x.text) === key(out[i].text))) out.splice(i, 1);
  const res = [...out.filter((r) => r.indication === 'General'), ...out.filter((r) => r.indication !== 'General')];
  return res.slice(0, 10).map(({ _k, _nm, pres, ...r }) => r); // (_liq sigue: ftRegs lo usa y lo quita) // sin la presentación: así no se repiten sus marcas debajo
}
/** v2.47.0: indicaciones parecidas juntas (una tarjeta «Infecciones respiratorias» con Neumonía, Otitis… como detalle) */
const IND_GROUPS = [
  ['Dolor y fiebre', /dolor|fiebre|febril|analges|antipir|cefalea|odontalg|dismenorre|c[oó]lico|migra[nñ]/],
  ['Inflamación y aparato locomotor', /artritis|artrosis|osteoartr|espondil|reumat|inflamat|lumb|ci[aá]tica|tendin|bursitis|gota\b|esguince|contusi|musculoesquel|musculares/],
  ['Infecciones respiratorias y ORL', /neumon|bronquitis aguda|infecci\w* (?:de las vias |del tracto )?respirat|sinusit|otitis|faring|amigdal|laring|epiglot|tos ?ferina|exacerbaci\w* (?:aguda )?(?:de la )?bronquitis/],
  ['Infecciones urinarias y genitales', /urinari|cistitis|pielonef|prostat|uretrit|gonorr|cervicit|vaginosis|genital|p[eé]lvica|transmisi[oó]n sexual|s[ií]filis/],
  ['Infecciones de piel y partes blandas', /piel|cut[aá]ne|celulitis|erisipela|herida|mordedur|imp[eé]tigo|partes blandas|pie diab/],
  ['Infecciones abdominales', /intraabdominal|peritonit|colangit|colecist|diverticul|helicobacter|gastroenterit/],
  ['Infecciones graves', /sepsis|septicemia|bacteriemia|meningit|endocardit|osteomiel|neutrop|nosocomial|[oó]sea|articular/],
  ['Profilaxis', /profilaxis|prevenci[oó]n de (?:la )?infecci/],
  ['Hipertensión y corazón', /hipertensi[oó]n|angina|insuficiencia card|infarto|cardiopat/],
  ['Arritmias', /arritmi|fibrilaci|taquicard|flutter|bradicard/],
  ['Trombosis', /tromb|embol|tvp\b|\btep\b/],
  ['Asma y EPOC', /asma|epoc|broncoesp|bronquial|pulmonar obstructiva|exacerbaci/],
  ['Digestivo', /n[aá]use|v[oó]mit|reflujo|[uú]lcera|dispepsia|estre[nñ]imiento|diarrea|esofagit|erge\b/],
  ['Crisis y epilepsia', /convuls|epilep|estatus|status/],
  ['Psiquiatría y sueño', /ansiedad|insomnio|agitaci|depresi|psic[oó]|esquizo|bipolar|man[ií]a|delirium|p[aá]nico/],
  ['Alergia', /alerg|urticaria|anafila|prurito|rinitis|conjuntivitis al/],
  ['Sedación y anestesia', /sedaci|anestes|inducci|intubaci|premedicaci/],
  ['Diabetes y metabolismo', /diabet|gluc|hiperlipid|colesterol|dislipem/]
];
const SHORT_IND = [[/^(?:tratamiento )?ocasional del? /i, ''], [/\.\s+/g, ' · '],[/de intensidad leve a moderad[ao]/i, 'leve-moderado'], [/de intensidad moderada a (?:grave|intens[ao])/i, 'moderado-intenso'], [/(?:agudo )?moderado o intenso/i, 'moderado-intenso'],
  [/leve o moderad[ao]/i, 'leve-moderado'], [/^tratamiento (?:sintom[aá]tico )?(?:de(?:l)? )?(?:la |el |los |las )?/i, ''], [/ adquirida en la comunidad/i, ' (NAC)'], [/ bacteriana aguda/i, ' aguda']];
const shortInd = (x) => cap(SHORT_IND.reduce((t, [re, r]) => t.replace(re, r), str(x)).replace(/\s+/g, ' ').trim());
const INFECT = new Set(['Infecciones respiratorias y ORL', 'Infecciones urinarias y genitales', 'Infecciones de piel y partes blandas', 'Infecciones abdominales', 'Infecciones graves']);
export function groupInds(regs) {
  const cat0 = (t0) => { const t = nrm(t0); if (!t || t === 'general') return null; const g = IND_GROUPS.find(([, re]) => re.test(t)); return g ? g[0] : null; };
  // un fármaco con infecciones de varios sitios (antibiótico): todas en «Infecciones»
  const infCats = new Set(regs.flatMap((r) => r.indication.split(/\s*·\s*/).map(cat0)).filter((c) => INFECT.has(c)));
  const cat = (r) => { const c = cat0(r.indication.split(/\s*·\s*/)[0]); return c && INFECT.has(c) && infCats.size > 1 ? 'Infecciones' : c; };
  const by = new Map();
  for (const r of regs) { const c = cat(r); if (c) by.set(c, (by.get(c) || 0) + 1); }
  const out = [];
  for (const r of regs) {
    const c = cat(r);
    if (!c || by.get(c) < 2 || key(r.indication) === key(c)) { out.push(r); continue; }
    const det = r.indication.split(/\s*·\s*/).map(shortInd).map((x) => (x.length > 40 ? `${x.slice(0, 38).replace(/\s+\S*$/, '')}…` : x)).join(', ');
    const same = out.find((x) => x.indication === c && x.type === r.type && key(x.text) === key(r.text));
    if (same) { if (!key(same.note || '').includes(key(det)) && (same.note || '').length + det.length < 70) same.note = same.note ? `${same.note}, ${det}` : det; continue; }
    out.push({ ...r, indication: c, note: det });
  }
  // las de una misma indicación juntas, en el orden en que aparece cada una
  const order = [];
  for (const r of out) if (!order.includes(r.indication)) order.push(r.indication);
  return order.flatMap((t) => out.filter((r) => r.indication === t));
}
/** v2.123.0: título que es un tramo de peso de niños («Peso», «≤ 10 kg», «< 0,6 m²», «10-20 kg»); «Peso > 60 kg» es de adultos */
function kidBracket(t) {
  const x = str(t).trim();
  if (/^peso\s*:?$/i.test(x) || /^[<≤]/.test(x)) return true;
  const kgs = [...x.matchAll(/(\d+(?:[.,]\d+)?)\s*kg/gi)].map((m) => parseFloat(m[1].replace(',', '.')));
  return kgs.length > 0 && Math.max(...kgs) < 40;
}
/** Pautas de la ficha técnica del perfil de la ficha (adulto: posología de adultos; pediátrico: la de niños) */
export function ftRegs(d, docs) {
  if (!docs?.length) return [];
  const ped = d.profile === 'ped';
  const VIA = [[/supositorio|rectal|enema/, 'Rectal'], [/nebuliz/, 'Nebulizado'], [/inhalaci|inhalador|envase a presion|polvo para inhal/, 'Inhalado'], [/colirio|oftalm/, 'Oftálmica'],
    [/nasal/, 'Intranasal'], [/parche|transderm/, 'Transdérmica'], [/vaginal|ovulo/, 'Vaginal'], [/inyectable|perfusion|concentrado/, 'IV'], [/crema|gel\b|pomada|cutane|topic|aposito/, 'Tópica'],
    [/oral|comprimid|capsul|sobre|jarabe|suspension|gotas|granulado|bucodispers|eferves/, 'VO']];
  const viaName = (x) => (VIA.find(([re]) => re.test(nrm(x.name))) || [])[1] || '';
  const LOCALV = /^(Transdérmica|Rectal|Oftálmica|Tópica|Intranasal|Inhalado|Nebulizado|Vaginal)$/; // v2.123.0: la forma del medicamento manda (fentanilo parche ≠ perfusión)
  const typeOf = (x) => (LOCALV.test(viaName(x)) ? viaName(x) : '') || typeOfGroup(presGroup(d, (x.pres || [])[0] || '')) || viaName(x) || typeOfGroup(presGroup(d, (x.pres || [])[0] || '')) || typeOfGroup(presGroup({ presentations: [x.name] }, nrm(x.name).replace(/comprimidos?/, 'comp').replace(/capsulas?/, 'cáps'))) || typeOfGroup(presGroup(d, (d.presentations || [])[0] || '')) || '';
  let ds = docs.map((x) => ({ ...x, type: typeOf(x) }));
  const isP = (x) => PED_FORM.test(nrm(x.name));
  ds = ped ? [...ds.filter(isP), ...ds.filter((x) => !isP(x))] : [...ds.filter((x) => !isP(x)), ...ds.filter(isP)];
  const LIQ = /jarabe|soluci[oó]n oral|suspensi[oó]n oral|gotas orales|polvo para (?:soluci[oó]n|suspensi[oó]n) oral|\bsusp\b|sol\. oral|elixir|enema|rectal/i;
  const hasLiq = (d.presentations || []).some((p) => LIQ.test(str(p)));
  const ft = proposeFromFt({ ...d, regimens: [] }, ds, { profile: ped ? 'ped' : 'adult', regs: [] }).map((p) => { const dx = ds.find((x) => x.n === p.r.ftN); if (dx && LOCALV.test(dx.type) && p.r.type !== dx.type && ['', 'VO', 'IV', 'Perfusión'].includes(p.r.type) && !/\boral\b|v[ií]a oral|intraven/i.test(`${p.r.indication} ${p.r.text}`)) { p.r.type = dx.type; p.r.route = dx.type; } const nm = dx?.name || ''; if (['', 'VO', 'IV'].includes(p.r.type) && /(mg|µg|μg|mcg|UI)\s*\/\s*(kg\s*\/\s*)?(h|hora|min)\b/i.test(p.r.text) && !/parche|transderm/i.test(nm)) { p.r.type = 'Perfusión'; p.r.route = 'IV'; } else if (p.r.type === 'VO' && /intraven|perfusi[oó]n/i.test(p.r.indication)) { p.r.type = 'IV'; p.r.route = 'IV'; } return { ...p.r, _nm: nm, _liq: hasLiq || LIQ.test(`${nm} ${p.r.pres || ''}`) }; });
  const nk = key(d.name);
  // v2.123.0: nunca dosis por superficie corporal (mg/m²: se perdía el «/m²» y quedaba «5 mg») ni, en adulto, los tramos de peso de niños («≤ 10 kg», «Peso»)
  // los anestésicos locales: la ficha técnica da dosis máximas por zona, no pautas (bupivacaína «400 mg»)
  if (/^(levo)?(bupivacain|ropivacain|mepivacain|prilocain|articain|lidocain)/.test(nrm(d.name))) return [];
  const ftOk = ft.filter((r) => !/\bm\s?2\b|m²|superficie corporal/i.test(`${r.text} ${r.indication}`) && (ped || !kidBracket(r.indication)));
  let list = simplifyFt(ftOk).map((r) => {
    const parts = r.indication.split(/\s*·\s*/).filter((x) => key(x) !== nk && !key(x).startsWith(`${nk} `) && !/envase a presi|est[aá]\s*…?$/i.test(x));
    return { ...r, indication: parts.join(' · ') || 'General' };
  });
  // «6,2 ml» suelto no es una dosis que se entienda (salvo ml/kg)
  // (v2.122.0: en jarabes, soluciones orales y enemas sí: «15 ml c/6 h»)
  list = list.filter((r) => (r._liq && /c\/\d|veces|\/d[ií]a/.test(r.text)) || !/^[\d.,-]+ ml\b(?!\/kg)/.test(r.text)).map(({ _liq, ...r }) => r);
  // pediátrico: solo las dosis por peso (las fijas suelen ser de adolescentes o de adultos)
  if (ped) list = list.filter((r) => /\/kg|\bkg\b/.test(r.text));
  return groupInds(list).slice(0, 8);
}

// ======================================================================================================
// 4. Datos de la ficha técnica de un fármaco (en línea): lo necesario para syncDrug
// ======================================================================================================
export const SYNC_SECS = ['4.3', '4.4', '4.6', '4.8', '4.9', '6.2', '6.6'];
/**
 * Descarga de CIMA (red) lo que hace falta → { main, all, docs, sec, dates }. `ftSection(n, sec)` y `fetchCima(term)` se
 * pasan (en la app, las de drugft.js con fetch; en las herramientas, con caché).
 */
export async function fetchSyncData(d, { fetchCima, ftSection, groupsOf = () => [] }) {
  const term = ftTerm(d.name);
  if (!term) return null;
  const all = await fetchCima(term, d.name);
  const main = pickFt(all, { term, groups: groupsOf(d), brands: d.brands || [], pres: firstPres(d), name: d.name });
  const pres = matchPresFt(all, d, term, (p) => presBrandsOf(d, p));
  const docs = [];
  const add = (n, name, p) => { if (!n) return; const x = docs.find((y) => y.n === n); if (x) { if (p) x.pres.push(p); return; } if (docs.length < 6) docs.push({ n, name, pres: p ? [p] : [] }); };
  if (d.profile === 'ped') for (const m of pedDocs(all, term, 3, d.name)) add(m.nregistro, m.nombre, ''); // v2.47.0: posología de niños
  if (main) add(main.nregistro, main.nombre, '');
  for (const x of pres) add(x.n, x.name, x.p);
  for (const doc of docs) {
    doc.s41 = await ftSection(doc.n, '4.1').catch(() => '');
    doc.s42 = await ftSection(doc.n, '4.2').catch(() => '');
  }
  const sec = {};
  if (main) for (const s of SYNC_SECS) sec[s] = await ftSection(main.nregistro, s).catch(() => '');
  return { main, presFt: pres, dates: ftDates(all), docs, sec, all };
}

// ======================================================================================================
// 5. syncDrug: la ficha nueva (sin escribir nada)
// ======================================================================================================
const isInjectableFt = (all) => (all || []).some((m) => (m.viasAdministracion || []).some((v) => /intraven|perfus|intramus|subcut/i.test(v?.nombre || '')));
/** Lo automático nuevo de cada lista */
export function autoLists(d, ft, chu) {
  const s = ft?.sec || {};
  const s42 = ft?.docs?.[0]?.s42 || '';
  const uniq = (arr, n) => { const o = []; for (const x of arr) if (x && !o.some((y) => key(y) === key(x))) o.push(x); return o.slice(0, n); };
  // v2.46.0: todo corto. Contraindicaciones: las del Chuletario (si las hay) o las de la ficha técnica, en una línea cada una
  void chu; // v2.47.0: solo la ficha técnica
  const contra = uniq(ftContra(s['4.3']).map((x) => briefItem(x, 85)), 6); // v2.48.0: claves, no la lista entera
  // Observaciones: cómo se administra, 2 avisos, reacciones frecuentes, embarazo y antídoto (lo del Chuletario va a «Mis notas»)
  const obs = [];
  const prod = str(ft?.main?.nombre).split(/\s\d/)[0].trim();
  const unbrand = (x) => (prod && prod.length > 3 && nrm(prod) !== nrm(d.name) ? x.replace(new RegExp(prod.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), str(d.name).toLowerCase()) : x);
  const adm = ftAdmin(s42)[0];
  if (adm) obs.push(`Administración: ${briefItem(adm, 75).replace(/^./, (c) => c.toLowerCase())}`);
  for (const x of ftWarnings(s['4.4'], 2, { adult: d.profile !== 'ped' })) obs.push(briefItem(x, 90));
  const preg = ftPregnancy(s['4.6'], s['4.3']); if (preg) obs.push(preg);
  const anti = ftAntidote(s['4.9'], d.name); if (anti) obs.push(`Antídoto: ${anti}`);
  const ae = cleanAE(ftFrequentAE(s['4.8']));
  if (ae.length) obs.push(`RAM frecuentes: ${ae.join(', ')}`);
  const inj = isInjectableFt(ft?.all);
  const fluids = inj ? ftFluids(s['6.6'], s42) : [];
  const compat = inj ? ftCompat(s['6.2']).map((x) => briefItem(x, 90)) : [];
  return { contraindications: contra.map(unbrand), observations: uniq(obs.map(unbrand), 6), fluids, compat: compat.map(unbrand) };
}

/** Reacciones adversas limpias: palabras sueltas, sin notas al pie ni restos de tabla, máx. 5 y ≤ 75 caracteres */
export function cleanAE(list) {
  const out = [];
  for (const x0 of list || []) {
    for (let x of str(x0).replace(/[•¹²³*†‡§]/g, ' ').split(/\s+(?=[A-ZÁÉÍÓÚÑ][a-záéíóúñ])|\s*\/\s*(?=[A-ZÁÉÍÓÚ])/)) {
      x = sp(x).replace(/\s*\(p\.?$|\s+\(.*$/i, '').replace(/(?:\s+[a-z]|\s+\d+)+$/i, '').replace(/[-‐]\s+/g, '').replace(/^(?:principalmente|entre ellos|generalmente|posiblemente)\b[^,]*?,?\s*/i, '').trim().toLowerCase();
      if (x.length < 4 || x.length > 32) continue;
      if (/^(?:de |del |≥|<|raros?|torácicos|mediastínicos|trastornos|frecuentes?|tr |dolor$)|\b(?:sistema|laberinto|nutrición|tejido)\b/.test(x)) continue;
      if (out.some((y) => key(y) === key(x) || key(y).includes(key(x)))) continue;
      if (out.join(', ').length + x.length > 75) break;
      out.push(x);
      if (out.length >= 5) break;
    }
    if (out.length >= 5) break;
  }
  return out;
}
/** v2.46.0: «Mis notas» con lo importante del Chuletario (observaciones y notas de las indicaciones), en viñetas */
const esc = (x) => str(x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export function chuNotes(chu) {
  const groups = (chu?.notes || []).filter((g) => g && (g.items || []).length);
  if (!groups.length) return null;
  const html = ['<p><strong>Del Chuletario de Urgencias</strong></p>'];
  const text = ['Del Chuletario de Urgencias'];
  for (const g of groups) {
    if (g.h) { html.push(`<p><strong>${esc(g.h)}</strong></p>`); text.push(g.h); }
    html.push(`<ul>${g.items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`);
    text.push(...g.items.map((x) => `- ${x}`));
  }
  return { html: html.join(''), text: text.join('\n') };
}
/** Una pauta del Chuletario, corta: la dosis; lo largo (explicaciones) a «Mis notas» */
export function briefChuReg(r) {
  const t = sp(r.text);
  if (t.length <= 110) return r;
  const parts = t.split(/\s+·\s+/);
  let out = parts[0];
  for (const x of parts.slice(1)) if (out.length + x.length + 3 <= 110 && /\d/.test(x) && x.length <= 60) out += ` · ${x}`;
  if (out.length > 110) out = clip(out, 110);
  return { ...r, text: out };
}

const regSig = (r) => `${indKey(r.indication)}|${key(r.type)}|${key(r.text || r.dose).slice(0, 80)}`;
const hideKey = (f, t) => `${f}:${key(t)}`;
/** ¿La ficha no se ha tocado desde que se importó? (entonces todo lo que tiene es de la plantilla o de la guía) */
export const untouchedDrug = (d) => d?.reviewed === false && !!d.importedAt && (d.updatedAt || 0) <= d.importedAt + 5000;

/**
 * La ficha actualizada. d = la ficha; ft = fetchSyncData (o lo mismo del archivo); chu = lo del Chuletario (d.chu o del
 * archivo); tpl = la ficha de la plantilla con el mismo nombre (para saber qué era de la plantilla la primera vez).
 * → { patch, info: { regs: {add, del, keep}, lists: {campo: {add, del}}, pres: {add, del}, removed: [{kind, text}] }, changed }
 * keep = Set de textos (o firmas de pauta) quitados que quieres conservar como tuyos.
 */


/** v2.52.0: indicaciones de urgencias con un nombre corto y común (así se agrupan las que son lo mismo) */
const CONCEPTS = [
  [/push.?dose/i, 'Push-dose en hipotensión'], [/coadyuvante.*anafil/i, 'Anafilaxia: coadyuvante'], [/anafila|reacciones? al[eé]rgic|angioedema/i, 'Anafilaxia'],
  [/\bparo\b|\bpcr\b|\brcp\b|parada card/i, 'Parada cardiaca'], [/bradicard|bradiarr|bloqueo av/i, 'Bradicardia'],
  [/taquicardia ventric|\bfv\b|fibrilaci[oó]n ventric/i, 'TV / FV'], [/supraventric|\btpsv\b/i, 'Taquicardia supraventricular'],
  [/fibrilaci[oó]n auric|flutter|control de (la )?frecuencia|digitaliz|control de la fc|^fc$/i, 'FA / control de frecuencia'], [/antiarr[ií]tm/i, 'Arritmias'],
  [/revertir a rs|conversi[oó]n de la fa|cardioversi/i, 'Cardioversión de FA'],
  [/preeclampsia|eclampsia|hipertensi[oó]n del embarazo/i, 'Preeclampsia / HTA del embarazo'],
  [/disecci[oó]n a[oó]rt/i, 'Disección aórtica'], [/\btep\b|tromboembol/i, 'TEP'], [/crisis hipertens|emergencias? hipertens|\bhta\b|antihipertens|^hipertensi[oó]n/i, 'Crisis hipertensiva'],
  [/scasest|angor|angina/i, 'SCASEST / angor'], [/scacest|scaest|\biam\b|elevaci[oó]n del st|trombol[ií]t|fibrinol/i, 'SCACEST'],
  [/edema agudo|\beap\b|insuficiencia card|\bicc\b|descompensaci/i, 'EAP / insuficiencia cardiaca'], [/\bsca\b/i, 'SCA'], [/shock s[eé]ptico|hipotensi[oó]n refractaria|vasopl[eé]j/i, 'Shock séptico'],
  [/inotrop|bajo gasto/i, 'Bajo gasto cardiaco'], [/\bshock\b|hipotensi[oó]n/i, 'Shock / hipotensión'],
  [/broncoesp|\basma\b|asm[aá]tic|\bepoc\b|bronquial/i, 'Broncoespasmo / asma'], [/convuls|status|estatus|epil[eé]p|anticonvuls/i, 'Convulsiones'], [/agitaci|psicomotriz|delirium/i, 'Agitación'],
  [/inducci[oó]n.*anest|anestesia.*inducci|\biot\b|intubaci|inductor|secuencia r[aá]pida|anestesia general/i, 'Intubación / ISR'],
  [/revers.*(bloqueo|relajante)/i, 'Reversión del bloqueo NM'], [/bloque(o|ante) (neuro)?muscular|relajante/i, 'Bloqueo neuromuscular'],
  [/premedicaci/i, 'Premedicación'], [/anestesia local|infiltraci/i, 'Anestesia local'], [/revert.*sedaci|benzodiacep/i, 'Reversión de benzodiacepinas'],
  [/sedaci/i, 'Sedación'], [/revers.*opi|heroin|morfina.*revers|intoxicaci[oó]n por opi/i, 'Intoxicación por opiáceos'],
  [/organofosf|colin[eé]rgic/i, 'Organofosforados'], [/intoxicaci[oó]n et[ií]lica|alcoh[oó]lica/i, 'Intoxicación etílica'],
  [/cianuro/i, 'Intoxicación por cianuro'], [/etilenglicol|metanol/i, 'Intox. etilenglicol / metanol'], [/isoniazid/i, 'Intoxicación por isoniazida'],
  [/neutraliz|revers.*heparina/i, 'Reversión de heparina'], [/encefalopat|wernicke/i, 'Encefalopatía de Wernicke'],
  [/acidosis/i, 'Acidosis metabólica'], [/hiponatrem/i, 'Hiponatremia'], [/hemorragias? extern/i, 'Hemorragia externa'], [/laringitis/i, 'Laringitis'],
  [/hiperpotas/i, 'Hiperpotasemia'], [/hipopotas/i, 'Hipopotasemia'], [/hipomagnes/i, 'Hipomagnesemia'], [/hipocalcem/i, 'Hipocalcemia'],
  [/hipogluc/i, 'Hipoglucemia'], [/broncoesp|\basma\b|\bepoc\b|bronquial/i, 'Broncoespasmo / asma'],
  [/n[aá]use|v[oó]mit|antiem[eé]t/i, 'Náuseas y vómitos'], [/v[eé]rtigo/i, 'Vértigo'],
  [/hemorragia digest|\bhda\b|varices/i, 'Hemorragia digestiva'], [/ep[ií]stax/i, 'Epistaxis'],
  [/sangrado uterino|aton[ií]a|hemorragia post?parto/i, 'Hemorragia posparto'], [/inducci[oó]n al? parto/i, 'Inducción del parto'],
  [/hipertensi[oó]n intracraneal|\bpic\b|\bhic\b/i, 'Hipertensión intracraneal'], [/\bictus\b/i, 'Ictus'],
  [/extrapiramidal|distoni/i, 'Síntomas extrapiramidales'], [/espasmo|c[oó]lico/i, 'Espasmo / cólico'],
  [/fractura/i, 'Profilaxis en fractura abierta'], [/mordedura/i, 'Mordeduras'], [/lesi[oó]n (de )?m[eé]dula/i, 'Lesión medular'],
  [/analg.*antipir|antipir.*analg/i, 'Dolor y fiebre'], [/antipir|fiebre/i, 'Fiebre'], [/analg|dolor|opi[aá]ceo/i, 'Analgesia'], [/ansiedad|p[aá]nico|angustia/i, 'Ansiedad / pánico'],
  [/neumon|meningit|infecci/i, 'Infecciones']
];
export const urgTitle = (t) => (CONCEPTS.find(([re]) => re.test(str(t))) || [])[1] || '';

// ---------- v2.49.0: todo esquemático (para ver de un vistazo) ----------
const cutAt = (t, n) => { t = sp(t); if (t.length <= n) return t; const c = t.slice(0, n + 1).replace(/\s+\S*$/, '').replace(/[\s,;:·(-]+$/, ''); return `${c}…`; };
/** «Sedación para procedimientos diagnósticos (endoscopia, …)» → «Sedación para procedimientos» */
export function tinyTitle(t0) {
  let t = sp(str(t0).replace(/\([^)]*\)/g, '').replace(/\s*\([^)]*$/, '').split(/\s*[·:;]\s*|,\s+(?=[a-záéíóú])/)[0]);
  t = t.replace(/^(tratamiento|manejo|control)\s+(sintom[aá]tico\s+)?(de(l)?|en)\s+(la |el |los |las )?/i, '').replace(/[.\s]+$/, '');
  // «Anafilaxia/Reacciones Alérgicas» → «Anafilaxia/reacciones alérgicas» (las siglas se quedan)
  t = t.replace(/(?<=\S[\s/])([A-ZÁÉÍÓÚ])([a-záéíóúñü]+)/g, (m, a, b) => a.toLowerCase() + b);
  if (t.length > 32) { t = t.slice(0, 33).replace(/\s+\S*$/, ''); t = trimEnd(t); }
  return cap(t) || 'General';
}
/** Dosis en una línea: lo primero que dice (hasta el primer punto), sin explicaciones; el máximo si cabe */
export function tinyDose(t0, n = 60) {
  let t = sp(str(t0).replace(/\s*\((?:ver|véase|equivale|aprox|=)[^)]*\)/gi, ''));
  const max = (t.match(/\bm[aá]x(?:\.|imo|ima)?\s*:?\s*[\d.,]+\s*(?:mg|g|µg|mcg|UI|ml|mL)(?:\/(?:d[ií]a|24 ?h|dosis|toma|h))?(?![\w/])/i) || [''])[0]; // nunca «máx 10 mg» de «máx 10 mg/kg»
  let first = t.split(/\.\s+(?=[A-ZÁÉÍÓÚ¿(])|;\s+|\s+·\s+/)[0].replace(/[.;\s]+$/, '');
  first = first.replace(/^(dosis|dosis inicial|dosis de carga|adultos?)\s*:?\s*/i, '');
  // sin la preparación: «diluido en 100 mL…», «a pasar en…», «con O2…», «hasta…»
  first = first.replace(/,?\s+(?:diluid[oa]s?|seguid[oa]s?|a pasar|administrad[oa]s?|durante|con O2|con ox[ií]geno|hasta|en \d+\s*m[lL]\b|repetir|pudiendo|si no)\b.*$/i, '').replace(/[,\s]+$/, '');
  if (max && !first.toLowerCase().includes(max.toLowerCase().slice(0, 6)) && first.length + max.length + 3 <= n) first += ` · ${max.replace(/^m[aá]x(?:\.|imo|ima)?\s*:?\s*/i, 'máx ')}`;
  return cutAt(first, n);
}
const tinyNote = (x) => (x ? cutAt(str(x).replace(/\([^)]*\)/g, ''), 28) : '');
// v2.123.0: infiltraciones, vía intraarticular, epidural…: no son pautas de guardia y la vía se perdía (hidrocortisona «IV 19 mg»)
const notLocal = (r) => !/intra-?articular|intralesional|tejidos blandos|infiltraci|intrav[ií]tre|epidural|intratecal|periarticular/i.test(`${str(r.indication)} ${str(r.text).slice(0, 80)}`);
function tinyReg(r) {
  const x = { ...r, indication: tinyTitle(r.indication), text: tinyDose(r.text || r.dose || '') };
  // una perfusión (mg/h, µg/min) no lleva «cada 12 h» (labetalol «2 mg/min c/12 h»)
  if (/(mg|µg|mcg|UI|g)\s*\/\s*(kg\s*\/\s*)?(h|min)\b/i.test(x.text)) x.text = x.text.replace(/\s*c\/\s*\d+(?:[-,]\d+)?\s*h\b/gi, '');
  if (r.indication && x.indication !== r.indication && !r.indOrig) x.indOrig = r.indication;
  const par = (str(r.indication).match(/\(([^)]{1,30})\)/) || [])[1]; // «OMA (< 2 años)» → detalle «< 2 años»
  if (r.note) x.note = tinyNote(r.note); else if (par) x.note = tinyNote(par); else delete x.note;
  return x;
}
/** Listas cortas: 4 contraindicaciones, 3 observaciones (antídoto, embarazo, el aviso más importante) */
export function tinyLists(l) {
  const o = { ...l };
  o.contraindications = (l.contraindications || []).map((x) => cutAt(briefItem(x, 60), 60)).slice(0, 4);
  const obs = l.observations || [];
  const anti = obs.find((x) => /^Ant[ií]doto/i.test(x)), preg = obs.find((x) => /^(Embarazo|Lactancia)/i.test(x));
  const warn = obs.find((x) => !/^(Ant[ií]doto|Embarazo|Lactancia|Administraci|RAM)/i.test(x) && x.length <= 90);
  o.observations = [warn, preg, anti].filter(Boolean).map((x) => cutAt(x, 70));
  o.fluids = (l.fluids || []).slice(0, 5);
  o.compat = (l.compat || []).map((x) => cutAt(x, 60)).slice(0, 2);
  return o;
}
/** Lo que sale de la ficha técnica, ya calculado (se puede guardar en un archivo): { main, presFt, dates, lists, ftRegs, cima } */
export function prepareFt(d, ft, chu = null) {
  return {
    main: ft?.main || null, presFt: ft?.presFt || [], dates: ft?.dates || {},
    lists: autoLists(d, ft, chu),
    ftRegs: ftRegs(d, ft?.docs || []),
    cima: cimaPres(ft?.all || [], d.name).map(({ inj, ...c }) => ({ ...c, keys: [...c.keys] }))
  };
}
export function syncDrug(d, { pre = null, ft = null, chu = null, tpl = null, now = Date.now(), keep = new Set(), restoreHidden = false, reset = false, only = '' } = {}) {
  if (!pre) pre = prepareFt(d, ft, chu);
  ft = { main: pre.main };
  const ped = d.profile === 'ped';
  const V6 = true; // v2.118.0
  const first = !d.auto;
  const untouched = untouchedDrug(d);
  const fromGuide = ped && first && !!d.guideUpdate; // v2.47.0: lo del pediátrico venía de la Guía de Aragón
  // v2.49.0 «rehacer»: si no has tocado la ficha desde lo último automático, todo se rehace
  const untouchedNow = reset && (d.updatedAt || 0) <= Math.max(d.auto?.at || 0, d.importedAt || 0, d.createdAt || 0) + 5000;
  const auto0 = d.auto || {};
  const hide = new Set(restoreHidden ? [] : auto0.hide || []);
  const tplSet = (arr) => new Set((arr || []).map((x) => key(typeof x === 'string' ? x : x?.text)));
  const removed = [];
  const patch = {};
  const info = { regs: { add: 0, del: 0, keep: 0 }, lists: {}, pres: { add: 0, del: 0 } };

  // ---------- «Mis notas» (v2.46.0): lo importante del Chuletario, si están vacías o las puso la actualización. Si son tuyas,
  // las observaciones del Chuletario van (cortas) a «Observaciones» ----------
  let body = null, notesAt = auto0.notesAt || 0;
  const cn = null; // v2.118.0: «Mis anotaciones» son solo tuyas (el Chuletario ya no las escribe)
  if (cn) {
    const autoNotes = notesAt && (d.bodyAt || 0) <= notesAt + 60000;
    const fromTpl = untouched && (d.bodyAt || 0) <= (d.importedAt || 0) + 20000;
    if (!d.bodyAt || autoNotes || fromTpl) {
      if (key(cn.text) !== key(auto0.notesText || '') || !autoNotes) { body = cn; notesAt = now; info.notes = 'add'; }
    } else info.notes = 'mine';
  }
  // ---------- Listas (contraindicaciones, observaciones, sueros, compatibilidad) ----------
  const na = tinyLists(pre.lists || {});
  const autoNew = {};
  for (const f of LIST_FIELDS) {
    const cur = Array.isArray(d[f]) ? d[f].filter(Boolean) : [];
    const was = new Set((auto0.lists?.[f] || []).map(key));
    const tset = tplSet(tpl?.[f]);
    const chuSet = tplSet(f === 'contraindications' ? chu?.ci : f === 'observations' ? chu?.obs : f === 'fluids' ? chu?.fluids : []);
    const isOld = (x) => untouchedNow || (first ? untouched || fromGuide || tset.has(key(x)) || chuSet.has(key(x)) : was.has(key(x)) || chuSet.has(key(x)));
    const fresh = (na[f] || []).filter((x) => !hide.has(hideKey(f, x)));
    const hasNew = fresh.length > 0; // si la ficha técnica no dice nada (o no se entiende), lo de antes se queda
    const mine = [], gone = [];
    for (const x of cur) {
      if (!isOld(x)) { mine.push(x); continue; }
      if (fresh.some((y) => key(y) === key(x))) continue;
      if (!hasNew || keep.has(x)) { mine.push(x); continue; } // sin datos nuevos, lo de antes se queda
      gone.push(x);
    }
    const next = [...fresh];
    for (const x of mine) if (!next.some((y) => key(y) === key(x))) next.push(x);
    autoNew[f] = fresh;
    gone.forEach((x) => removed.push({ kind: f, text: x }));
    const add = fresh.filter((x) => !cur.some((y) => key(y) === key(x))).length;
    info.lists[f] = { add, del: gone.length };
    if (JSON.stringify(next) !== JSON.stringify(cur)) patch[f] = next;
  }

  // ---------- Indicaciones (v2.47.0: de la ficha técnica en los dos perfiles; el pediátrico con la posología de niños) ----------
  const regs0 = (d.regimens || []).filter(Boolean);
  {
    const withCalc = (x) => {
      if (x.calc) return x;
      const cf = calcFromText(x.text); // la calculadora: si el texto se entiende (en pediátrico, aunque falte la frecuencia: se elige)
      if (cf?.calc && (cf.sure || ped)) { x.calc = cf.calc; x.calcAuto = true; }
      return x;
    };
    // v2.48.0: urgencias = Chuletario; AP = la pauta habitual de la ficha técnica (pocas); pediátrico = Guía de Aragón
    let ftR;
    if (ped) {
      // v2.118.0: primero la ficha técnica (dosis por kg de niños); si no trae, la Guía de Aragón (referida a sus tablas)
      const fp = (pre.ftRegs || []).filter(notLocal).slice(0, 6).map((r) => withCalc(tinyReg({ ...r, src: 'ft' })));
      const gsrc = (chu?.regs || []).length ? chu.regs : regs0.filter((r) => r.src === 'aragon');
      const g = gsrc.map((r) => { const { id, src, scope, ...x } = r; const par = (str(x.indication).match(/\(([^)]{1,30})\)/) || [])[1]; return { ...x, indication: tinyTitle(x.indication), ...(!x.note && par ? { note: par } : {}), src: 'aragon', ...(id ? { _oid: id } : {}) }; });
      ftR = fp.length ? fp : g;
    } else if (V6 && !(chu?.regs || []).length) {
      // v2.118.0: adulto solo de la ficha técnica: hasta 3 de consulta y 3 parenterales
      const fr = (pre.ftRegs || []).filter(notLocal).map((r) => tinyReg({ ...r, src: 'ft', scope: PAREN_T.has(r.type) ? 'urg' : 'ap' }));
      ftR = [...fr.filter((r) => r.scope === 'ap').slice(0, 3), ...fr.filter((r) => r.scope === 'urg').slice(0, 3)].map(withCalc);
    } else {
      // v2.49.0: cada pauta en una línea; como mucho 4 de urgencias y 2 de consulta
      // v2.52.0: indicación con nombre corto y común (las que son lo mismo, en una tarjeta); máx. 4 indicaciones, 2 vías cada una, 7 pautas
      const cr0 = (chu?.regs || []).map((r) => {
        const { id, src, ...x } = r;
        const t = tinyReg(x), u = urgTitle(r.indication);
        if (u) { t.indication = u; if (!t.indOrig) t.indOrig = r.indication; }
        return withCalc({ ...t, src: 'chu', scope: 'urg' });
      });
      const cr = [], seenI = new Map();
      for (const r of cr0) {
        const k = indKey(r.indication);
        if (cr.some((x) => indKey(x.indication) === k && x.type === r.type && key(x.text) === key(r.text))) continue;
        if (!seenI.has(k) && seenI.size >= 4) continue;
        if ((seenI.get(k) || 0) >= 2) continue;
        seenI.set(k, (seenI.get(k) || 0) + 1);
        if (cr.length < 7) cr.push(r);
      }
      // las de la misma indicación juntas
      cr.sort((a, b) => [...seenI.keys()].indexOf(indKey(a.indication)) - [...seenI.keys()].indexOf(indKey(b.indication)));
      let fr = (pre.ftRegs || []).filter(notLocal).map((r) => tinyReg({ ...r, src: 'ft', scope: PAREN_T.has(r.type) ? 'urg' : 'ap' }));
      // v2.123.0: urgencias del Chuletario (dosis prácticas: bolos y perfusiones) y consulta (VO…) de la ficha técnica
      if (cr.length) fr = fr.filter((r) => r.scope === 'ap').slice(0, 3);
      else fr = [...fr.filter((r) => r.scope === 'ap').slice(0, 3), ...fr.filter((r) => r.scope === 'urg').slice(0, 3)];
      ftR = [...cr, ...fr.map(withCalc)];
    }
    let fresh = ftR.filter((r) => !hide.has(hideKey('reg', regSig(r))));
    const tplK = new Set((tpl?.regimens || []).map(regSig));
    const isOld = (r) => !!r.src || untouchedNow || (V6 && tplK.has(regSig(r))) || (first && (untouched || fromGuide || tplK.has(regSig(r)) || /^u[a-z0-9]{6,}/.test(str(r.id))));
    if (fresh.length || (V6 && (pre.main || (pre.ftRegs || []).length))) { // v2.118.0: con la ficha técnica leída, lo que no viene de ella se quita (salvo lo tuyo)
      // v2.120.0: si la ficha técnica no da ninguna posología que se entienda, se quedan las de antes (plantilla o
      // Chuletario) marcadas como tales, para no dejar la calculadora vacía (atropina, noradrenalina, insulinas…)
      if (!ped && !fresh.length) {
        fresh = regs0.filter(isOld).map((r) => ({ ...r, src: r.src || 'tpl' }));
        // las que ya se quitaron (v2.118.0) vuelven de la plantilla, si la ficha no tiene ninguna tuya
        if (!fresh.length && !regs0.length) fresh = (tpl?.regimens || []).map((r, i) => ({ ...r, id: `t${now.toString(36)}${i}`, src: 'tpl' })).map(withCalc);
      }
      // se conserva el id (tablas por peso, dosis «recordada») si la pauta es la misma indicación y vía
      const olds = regs0.filter(isOld);
      const used = new Set();
      fresh = fresh.map((r, i) => {
        const o = (r._oid && olds.find((x) => x.id === r._oid && !used.has(x))) || olds.find((x) => !used.has(x) && indKey(x.indication) === indKey(r.indication) && key(x.type) === key(r.type));
        delete r._oid;
        if (o) used.add(o);
        const n = { ...r, id: o?.id || `a${now.toString(36)}${i}` };
        if (o?.calcDef) n.calcDef = o.calcDef;
        if (o?.calcPick) n.calcPick = o.calcPick;
        if (n.indication && !n.indOrig) n.indOrig = n.indication;
        return n;
      });
      const plan = planUnify(fresh);
      if (plan.changed) fresh = plan.regs;
      const mine = [], gone = [];
      for (const r of regs0) {
        if (!isOld(r)) { mine.push(r); continue; }
        if (fresh.some((x) => x.id === r.id) || fresh.some((x) => regSig(x) === regSig(r))) continue;
        if (keep.has(regSig(r))) { const { src, ftN, ...m } = r; mine.push(m); continue; }
        gone.push(r);
      }
      const next = [...fresh, ...mine];
      gone.forEach((r) => removed.push({ kind: 'reg', text: `${r.indication || 'General'} · ${r.type ? `${r.type}: ` : ''}${r.text || r.dose || ''}`, sig: regSig(r) }));
      info.regs = { add: fresh.filter((x) => !regs0.some((y) => regSig(y) === regSig(x))).length, del: gone.length, keep: mine.length };
      const sig = (l) => JSON.stringify(l.map((r) => [regSig(r), r.src || '']));
      if (sig(next) !== sig(regs0)) {
        patch.regimens = next;
        // tablas por peso: siguen a su indicación; si ya no está, quedan sin indicación (no se borran)
        if (Array.isArray(d.tables) && d.tables.some((t) => t?.regId)) {
          patch.tables = d.tables.map((t) => {
            if (!t?.regId || next.some((r) => r.id === t.regId)) return t;
            const ind = indKey(regs0.find((r) => r.id === t.regId)?.indication);
            const nr = ind ? next.find((r) => indKey(r.indication) === ind) : null;
            const x = { ...t }; if (nr) x.regId = nr.id; else delete x.regId; return x;
          });
        }
      }
    }
  }

  // ---------- Presentaciones (v2.47.0: en los dos perfiles, las comercializadas de CIMA) ----------
  let autoPres = [...(auto0.pres || [])];
  if (pre.cima?.length) {
    const cima = pre.cima.map((c) => ({ ...c, keys: new Set(c.keys || []) }));
    if (cima.length) {
      const pres0 = (d.presentations || []).filter(Boolean);
      const was = new Set((auto0.pres || []).map(key));
      const tset = tplSet(tpl?.presentations);
      const isOld = (p) => (first ? untouched || fromGuide || tset.has(key(p)) : was.has(key(p)));
      const view = { ...d, presentations: pres0 };
      const used = new Set(), final = [], ren = new Map(), presBrands = [], presInfo = [], brandsAdd = new Set();
      const cimaBrands = new Set(cima.flatMap((c) => c.brands.map(key)));
      autoPres = [];
      for (const p of pres0) {
        const dd = parseDose(p);
        const f0 = presKind(p).label;
        // varias presentaciones tuyas pueden ser del mismo medicamento (ampollas de 3 y de 10 ml de 5 mg/ml)
        const ks = exKeys(p, dd);
        const cands = dd ? cima.filter((c) => [...ks].some((k) => c.key === k || c.keys.has(k))) : [];
        const g0 = presGroup(view, p);
        // v2.112.0: misma forma de verdad (antes bastaba la misma vía: «25.000 UI/2,5 ml ampolla bebible» se casaba con «25000 UI cáps.»)
        const vk = (x) => (x === 'gastrorres' ? '' : x);
        const sameForm = cands.filter((c) => (sameFam(c.label, f0) || !c.label || (f0 === 'Otras' && g0 === c.group)) && sameBox(p, c.text) && sameAmt(p, c) && vk(variant(c.form)) === vk(variant(p)));
        const free = [...sameForm.filter((c) => !used.has(c)), ...sameForm.filter((c) => used.has(c))]; // cada presentación con su medicamento
        const best = free.find((c) => key(c.text) === key(p)) || free.find((c) => variant(c.form) === variant(p)) || free[0] || null;
        if (best) {
          used.add(best);
          final.push(p); autoPres.push(p);
          const b = best.brands.slice(0, 20); b.forEach((x) => brandsAdd.add(x));
          const mineB = presBrandsOf(d, p).filter((x) => !b.includes(x) && !cimaBrands.has(key(x))); // las tuyas (no las de CIMA)
          if (b.length || mineB.length) presBrands.push({ p, b: [...b, ...mineB] });
          const ov = presInfoOf(d, p);
          const a2 = { g: presGroup({ presentations: [p] }, p), f: presKind(p).label };
          const g = ov.g || (best.group !== a2.g ? best.group : ''), fm = ov.f || (best.label && best.label !== a2.f ? best.label : '');
          if (g || fm) presInfo.push({ p, ...(g ? { g } : {}), ...(fm ? { f: fm } : {}) });
          continue;
        }
        // no comercializada: lo que era de la ficha técnica o de la plantilla se quita si se entiende su dosis; lo tuyo se queda
        if (isOld(p) && dd && !keep.has(p) && !/\d\s*(,|y)\s*\d/.test(p)) { ren.set(p, ''); removed.push({ kind: 'pres', text: p }); info.pres.del++; continue; }
        final.push(p);
        const b = presBrandsOf(d, p); if (b.length) presBrands.push({ p, b });
        const ov = presInfoOf(d, p); if (ov.g || ov.f) presInfo.push({ p, ...(ov.g ? { g: ov.g } : {}), ...(ov.f ? { f: ov.f } : {}) });
      }
      // se añaden las comercializadas de las vías que ya tiene la ficha (todas, si no tiene ninguna)
      const view2 = { ...d, presentations: final, presInfo };
      void view2;
      for (const c of cima) {
        if (used.has(c) || hide.has(hideKey('pres', c.text))) continue;
        // v2.48.0: todas las vías comercializadas (clasificadas por vía y forma)
        // ya está con otro texto (misma dosis y forma)
        if (final.some((p) => key(p) === key(c.text) || ([...exKeys(p)].some((k) => k === c.key || c.keys.has(k)) && (sameFam(presKind(p).label, c.label) || (presKind(p).label === 'Otras' && presGroup(view, p) === c.group)) && variant(p) === variant(c.form) && sameBox(p, c.text) && sameAmt(p, c)))) continue;
        final.push(c.text); autoPres.push(c.text); info.pres.add++;
        if (c.brands.length) presBrands.push({ p: c.text, b: c.brands.slice(0, 20) });
        const a2 = { g: presGroup({ presentations: [c.text] }, c.text), f: presKind(c.text).label };
        const g = c.group !== a2.g ? c.group : '', fm = c.label && c.label !== a2.f ? c.label : '';
        if (g || fm) presInfo.push({ p: c.text, ...(g ? { g } : {}), ...(fm ? { f: fm } : {}) });
      }
      // v2.47.0: todos los nombres comerciales de CIMA, de todas las vías
      for (const c of cima) c.brands.forEach((x) => brandsAdd.add(x));
      const brands = [...(d.brands || [])];
      for (const b of brandsAdd) if (!brands.some((x) => key(x) === key(b))) brands.push(b);
      if (brands.length !== (d.brands || []).length) patch.brands = brands;
      if (JSON.stringify(final) !== JSON.stringify(pres0) || JSON.stringify(presBrands) !== JSON.stringify(d.presBrands || [])) {
        patch.presentations = final;
        patch.presBrands = presBrands;
        patch.presInfo = presInfo;
        // lo que apuntaba a una presentación quitada
        const regs = (patch.regimens || regs0).map((r) => {
          if (!ren.has(r.pres) && !ren.has(r.calc?.presPref)) return r;
          const x = { ...r };
          if (ren.has(x.pres)) delete x.pres;
          if (x.calc && ren.has(x.calc.presPref)) { x.calc = { ...x.calc }; delete x.calc.presPref; }
          return x;
        });
        if (regs.some((r, i) => r !== (patch.regimens || regs0)[i])) patch.regimens = regs;
        if (d.infusion?.pres && ren.has(d.infusion.pres)) patch.infusion = null;
        if (Array.isArray(d.presFt)) { const pf = syncPresFt(d.presFt, new Map(), final); if (pf.length !== d.presFt.length) patch.presFt = pf; }
      } else autoPres = autoPres.length ? autoPres : [...(auto0.pres || [])];
      void presSplit;
    }
  }

  // ---------- Lo automático y la fuente ----------
  const srcs = [ped && chu?.regs?.length ? 'Guía de Aragón' : '', !ped && chu?.regs?.length ? 'Chuletario de Urgencias' : '', ft?.main ? `ficha técnica (CIMA, AEMPS) ${new Date(now).toISOString().slice(0, 7)}` : ''].filter(Boolean);
  if (only === 'pres') { // v2.50.0: solo presentaciones (comprobación automática): lo demás no se toca
    for (const k of Object.keys(patch)) if (!['presentations', 'presBrands', 'presInfo', 'brands', 'regimens', 'infusion', 'presFt'].includes(k)) delete patch[k];
    if (patch.regimens && JSON.stringify(patch.regimens) === JSON.stringify(d.regimens || [])) delete patch.regimens;
    if (d.auto || autoPres.length) patch.auto = { ...auto0, v: auto0.v || SYNC_V, at: auto0.at || 0, pres: autoPres };
    return { patch, body: null, info, removed, changed: Object.keys(patch).some((k) => k !== 'auto'), first };
  }
  const auto = { v: SYNC_V, at: now, n: ft?.main?.nregistro || auto0.n || '', lists: autoNew, pres: autoPres, hide: [...hide], src: srcs,
    ...(notesAt ? { notesAt, notesText: (body ? body.text : auto0.notesText || '').slice(0, 4000) } : {}) };
  patch.auto = auto;
  if (chu) patch.chu = { regs: chu.regs || [], ci: chu.ci || [], obs: chu.obs || [], fluids: chu.fluids || [], notes: chu.notes || [], at: chu.at || now };
  const s0 = d.source || {};
  const base = str(s0.text).replace(/\s*·?\s*(Indicaciones|Actualizado): [^·]*\(\d{4}-\d{2}\)/g, '').replace(/\s*·?\s*Actualizado desde [^·]*/g, '').trim();
  if (srcs.length) patch.source = { ...s0, text: [base, `Actualizado desde ${srcs.join(' y ')}`].filter(Boolean).join(' · ').slice(0, 300) };
  const changed = !!body || Object.keys(patch).some((k) => !['auto', 'chu', 'source'].includes(k));
  if (changed && (patch.regimens || patch.contraindications)) patch.reviewed = false;
  return { patch, body, info, removed, changed, first };
}

/** ¿Este elemento lo puso la ficha técnica o el Chuletario? (para marcar lo tuyo) */
export function isAutoItem(d, field, text) {
  if (!d?.auto) return null; // sin actualizar: no se marca nada
  if (field === 'pres') return (d.auto.pres || []).some((x) => key(x) === key(text));
  return (d.auto.lists?.[field] || []).some((x) => key(x) === key(text));
}
/** Al guardar una lista a mano: lo automático que has quitado no vuelve al actualizar */
export function hideRemoved(d, field, next) {
  if (!d?.auto) return null;
  const old = field === 'pres' ? d.presentations || [] : d[field] || [];
  const autoL = field === 'pres' ? d.auto.pres || [] : d.auto.lists?.[field] || [];
  const nk = new Set((next || []).map(key));
  const add = old.filter((x) => autoL.some((y) => key(y) === key(x)) && !nk.has(key(x))).map((x) => hideKey(field, x));
  if (!add.length) return null;
  return { ...d.auto, hide: [...new Set([...(d.auto.hide || []), ...add])] };
}
export const hideRegKey = (r) => hideKey('reg', regSig(r));
export { regSig };

/**
 * Al guardar a mano (editores por sección): lo automático que quitas no vuelve al actualizar, y una pauta automática que
 * cambias pasa a ser tuya (sin `src`). → lo que hay que añadir al cambio (o {} si nada)
 */
export function manualEditPatch(d, patch) {
  if (!d?.auto) return {};
  const out = {};
  let hide = new Set(d.auto.hide || []);
  const n0 = hide.size;
  for (const f of [...LIST_FIELDS, 'presentations']) {
    if (!(f in patch)) continue;
    const field = f === 'presentations' ? 'pres' : f;
    const old = d[f] || [];
    const autoL = field === 'pres' ? d.auto.pres || [] : d.auto.lists?.[field] || [];
    const nk = new Set((patch[f] || []).map(key));
    for (const x of old) if (autoL.some((y) => key(y) === key(x)) && !nk.has(key(x))) hide.add(hideKey(field, x));
  }
  if (Array.isArray(patch.regimens)) {
    const old = new Map((d.regimens || []).filter(Boolean).map((r) => [r.id, r]));
    const ids = new Set(patch.regimens.map((r) => r?.id));
    for (const r of old.values()) if (r.src && r.src !== 'aragon' && !ids.has(r.id)) hide.add(hideKey('reg', regSig(r)));
    let ch = false;
    const regs = patch.regimens.map((r) => {
      const o = r && old.get(r.id);
      if (!r?.src || !o || (regSig(o) === regSig(r) && key(o.note) === key(r.note) && str(o.pres) === str(r.pres))) return r;
      ch = true;
      const { src, ftN, ...m } = r; return m; // la has cambiado: ya es tuya
    });
    if (ch) out.regimens = regs;
  }
  if (hide.size !== n0) out.auto = { ...d.auto, hide: [...hide] };
  return out;
}

// ---------- Copia de seguridad: saneado de `auto` y `chu` (texto plano) ----------
const sArr = (a, n = 60, len = 600) => (Array.isArray(a) ? a.filter((x) => typeof x === 'string').slice(0, n).map((x) => x.slice(0, len)) : []);
export function cleanAuto(a) {
  if (!a || typeof a !== 'object') return null;
  const lists = {};
  for (const f of LIST_FIELDS) lists[f] = sArr(a.lists?.[f]);
  const o = { v: Number(a.v) || 1, at: Number(a.at) || 0, n: str(a.n).replace(/\D/g, '').slice(0, 12), lists, pres: sArr(a.pres, 200, 200), hide: sArr(a.hide, 400, 400), src: sArr(a.src, 4, 120) };
  if (Number(a.notesAt)) { o.notesAt = Number(a.notesAt); o.notesText = str(a.notesText).slice(0, 4000); }
  return o;
}
export function cleanChu(c) {
  if (!c || typeof c !== 'object') return null;
  const regs = (Array.isArray(c.regs) ? c.regs : []).filter((r) => r && typeof r === 'object').slice(0, 80).map((r) => {
    const o = {};
    for (const k of ['id', 'indication', 'type', 'route', 'text', 'note', 'dose', 'freq', 'pres', 'indOrig', 'duration', 'max']) if (typeof r[k] === 'string') o[k] = r[k].slice(0, 800);
    if (r.calc && typeof r.calc === 'object') o.calc = JSON.parse(JSON.stringify(r.calc)); // v2.48.0: pautas de la Guía de Aragón
    return o;
  });
  const notes = (Array.isArray(c.notes) ? c.notes : []).filter((g) => g && typeof g === 'object').slice(0, 20).map((g) => ({ h: str(g.h).slice(0, 120), items: sArr(g.items, 20, 400) }));
  return { regs, ci: sArr(c.ci), obs: sArr(c.obs), fluids: sArr(c.fluids, 20, 60), notes, at: Number(c.at) || 0 };
}
