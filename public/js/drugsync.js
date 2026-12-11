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
// Pediátrico: las indicaciones (Guía de Aragón), las tablas por peso y las presentaciones no se tocan.
import { htmlBlocks, decode, proposeFromFt, typeOfGroup } from './drugftfill.js';
import { syncPresFt, pickFt, ftTerm, ftDates, matchPresFt } from './drugft.js';
import { presGroup, presKind, presSplit, presBrandsOf, presInfoOf } from './drugbody.js';
import { planUnify, indKey } from './drugind.js';

const str = (x) => (x == null ? '' : String(x));
const nrm = (s) => str(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const sp = (s) => str(s).replace(/[\s ]+/g, ' ').trim();
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const key = (s) => nrm(s).replace(/[^a-z0-9%]+/g, ' ').trim();
const num = (s) => Number(String(s).replace(/\.(?=\d{3}\b)/g, '').replace(',', '.'));
const fmtN = (n) => String(Math.round(n * 1000) / 1000).replace('.', ',');
export const LIST_FIELDS = ['contraindications', 'observations', 'fluids', 'compat'];
export const SYNC_V = 1;

// ======================================================================================================
// 1. Presentaciones comercializadas de CIMA (lo mismo que tools/cima/build.mjs, v1.41.0)
// ======================================================================================================
const comps = (s) => nrm(s).replace(/\(.*?\)/g, '').split(/\s*(?:\/|\+|,| y )\s*/).map((x) => x.trim()).filter(Boolean);
const SALT = /\b(sodic[oa]|potasic[oa]|calcic[oa]|clorhidrato|hidrocloruro|maleato|besilato|fumarato|tartrato|sulfato|fosfato|acetato|bromuro|trometamol|dihidrato|trihidrato|monohidrato|hemihidrato|base|magnesico|succinato|mesilato|citrato|hidrobromuro|dipropionato|propionato|furoato|valerato|xinafoato)\b/g;
const core = (c) => c.replace(SALT, '').replace(/\s+/g, ' ').trim();
const sameComp = (a, b) => { a = core(a); b = core(b); return a === b || (a.length > 4 && b.length > 4 && (a.startsWith(b) || b.startsWith(a))); };
const EQ = [['adrenalina', 'epinefrina'], ['noradrenalina', 'norepinefrina'], ['hidroxicina', 'hidroxizina'], ['valproato', 'acido valproico'], ['succinilcolina', 'suxametonio'],
  ['n-acetilcisteina', 'acetilcisteina'], ['bromuro de ipratropio', 'bromuro ipratropio'], ['penicilina g benzatina', 'bencilpenicilina benzatina'],
  ['cotrimoxazol', 'sulfametoxazol + trimetoprima'], ['valproato sodico', 'acido valproico']];
const FORMW = /\b(colirio|retard|transdermic[oa]|rectal|oral|pomada oftalmica|nasal|topic[oa]|inhalad[oa]|nebulizad[oa]|\d+([.,]\d+)?\s*%|\d+\s*m)\b/g;
const fixName = (s) => { let n = nrm(s).replace(/\(.*?\)/g, '').replace(FORMW, '').replace(/\s+/g, ' ').trim(); for (const [a, b] of EQ) if (n === a) n = b; return n; };
/** ¿El principio activo del medicamento de CIMA (vtm) es el de la ficha? (sin sales; combinaciones con todos sus componentes) */
export function vtmMatch(name, vtm) {
  const a = comps(fixName(name)), b = comps(vtm);
  return a.length === b.length && a.every((x) => b.some((y) => sameComp(x, y)));
}
const EXCL = /dialisis|hemofiltr|hemodia|cardioplej|conservacion de organos|adhesivo tisular|aposito|implante|bastoncillo|prueba de provocacion/;
const U = '(mg|g|mcg|microgramos?|µg|ui|u\\.i\\.|mmol|meq|%|ml)';
const DOSE_RE = new RegExp(`(\\d+(?:[.,]\\d+)*)\\s*${U}(?![a-z])((?:\\s*\\/\\s*(?:\\d+(?:[.,]\\d+)*)?\\s*(?:mg|g|mcg|microgramos?|ml|dosis|pulsaci[oó]n|inhalaci[oó]n|h|horas|24 horas)(?![a-z]))*)`, 'i');
const unitN = (u) => ({ microgramo: 'mcg', microgramos: 'mcg', 'µg': 'mcg', 'u.i.': 'UI', ui: 'UI', meq: 'mEq', mmol: 'mmol' }[u.toLowerCase()] || u.toLowerCase());
/** «250 MG/5 ML» → { text: '250 mg/5 ml', key } (key: cantidad por unidad o concentración por ml, en mg) */
export function parseDose(s) {
  const cb = /(?:^|\s)(\d+(?:[.,]\d+)?)\/(\d+(?:[.,]\d+)?)(?:\/\d+(?:[.,]\d+)?)*\s*(mg|mcg|g)\b/i.exec(String(s));
  if (cb) { const f = { g: 1000, mg: 1, mcg: 0.001 }[cb[3].toLowerCase()]; return { text: cb[0].trim(), key: `m:${Math.round(num(cb[1]) * f * 1000) / 1000}`, combo: true }; }
  const m = DOSE_RE.exec(String(s));
  if (!m) return null;
  let v = num(m[1]); let u = unitN(m[2]);
  const rest = (m[3] || '').toLowerCase().replace(/microgramos?/g, 'mcg').replace(/pulsaci[oó]n/g, 'pulsación').replace(/inhalaci[oó]n/g, 'inhalación').replace(/\s+/g, ' ').replace(/\s*\/\s*/g, '/').replace(/\/(\d+(?:[.,]\d+)?)(ml|mg|g|mcg)\b/g, '/$1 $2');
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
  [/bucodispersable|liofilizado oral/, 'comp. bucodispersables', 'Comprimidos'], [/comprimido efervescente/, 'comp. efervescentes', 'Comprimidos'],
  [/masticable/, 'comp. masticables', 'Comprimidos'], [/comprimido.*(liberacion prolongada|liberacion modificada)/, 'comp. liberación prolongada', 'Comprimidos'],
  [/comprimido gastrorresistente/, 'comp. gastrorresistentes', 'Comprimidos'], [/comprimido sublingual/, 'comp. sublinguales', 'Comprimidos'],
  [/para chupar|pastilla/, 'comp. para chupar', 'Comprimidos'], [/comprimido vaginal/, 'comp. vaginales', 'Comprimidos'],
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
  [/jeringa precargada/, 'jeringa precargada', 'Jeringas y plumas'], [/pluma precargada/, 'pluma precargada', 'Jeringas y plumas'], [/cartucho/, 'cartucho', 'Jeringas y plumas'],
  [/polvo .*inyectable|liofilizado .*inyectable|polvo .*perfusion|liofilizado .*perfusion/, 'vial', 'Viales'],
  [/concentrado para solucion para perfusion/, 'concentrado para perfusión', 'Ampollas'],
  [/inyectable y para perfusion/, 'sol. inyectable', 'Ampollas'], [/(solucion|emulsion) para perfusion/, 'sol. para perfusión', 'Sueros y bolsas'],
  [/suspension inyectable/, 'susp. inyectable', 'Ampollas'], [/solucion inyectable/, 'sol. inyectable', 'Ampollas'],
  [/nebulizador/, 'sol. para nebulizador', 'Nebulización'], [/polvo para inhalacion/, 'polvo para inhalación', 'Inhaladores'],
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
  for (const [re, short, label] of FORMS) if (re.test(f)) {
    if (/^(sol|susp)\. inyectable$/.test(short) || short === 'vial') {
      if (/jeringa/.test(n)) return ['jeringa precargada', 'Jeringas y plumas'];
      if (/pluma/.test(n)) return ['pluma precargada', 'Jeringas y plumas'];
      if (/\bvial/.test(n)) return ['vial', 'Viales'];
      if (/ampolla/.test(n)) return ['amp.', 'Ampollas'];
    }
    if (/^(susp|sol)\. oral$/.test(short) && (/sobre/.test(n) || !/\/\s*\d*\s*ml/.test(n))) return ['sobres', 'Sobres y granulado'];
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
  if (x.generico) return '';
  const m = DOSE_RE.exec(x.nombre);
  let b = (m ? x.nombre.slice(0, m.index) : x.nombre.split(/\s{2,}| \d/)[0]).replace(/\s+/g, ' ').trim();
  b = b.replace(/\s+(EFG|PEDIATRIC[OA]|INFANTIL|NIÑOS|FORTE|RETARD)$/i, '').trim();
  return b ? title(b) : '';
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
/** Medicamentos de CIMA de ese principio activo → presentaciones agrupadas [{ text, key, keys, form, label, group, brands }] */
export function cimaPres(list, name) {
  const m = new Map();
  for (const x of list || []) {
    if (x?.comerc === false || !x?.vtm?.nombre || !vtmMatch(name, x.vtm.nombre)) continue;
    if (EXCL.test(nrm(x.formaFarmaceutica?.nombre))) continue;
    let d = parseDose(x.nombre);
    if (!d) continue;
    const alt = /\((\d+(?:[.,]\d+)?)\s*mg\)\s*\/\s*(\d+(?:[.,]\d+)?)\s*ml/i.exec(x.nombre);
    if (alt && /^\S+ UI/.test(d.text)) d = { text: `${fmtN(num(alt[1]))} mg/${fmtN(num(alt[2]))} ml`, key: `m:${num(alt[1])}` };
    const [form, label] = formOf(x);
    const group = viaOf(x, nrm(x.formaFarmaceutica?.nombre));
    const k = `${group}|${form}|${d.key}`;
    if (!m.has(k)) m.set(k, { text: `${d.text} ${form}`, key: d.key, keys: new Set(), form, label, group, brands: [], n: 0 });
    const e = m.get(k); e.n++;
    for (const kk of allKeys(x.nombre)) e.keys.add(kk);
    const b = brandOf(x);
    if (b && !e.brands.includes(b) && !nrm(b).startsWith(core(comps(x.vtm.nombre)[0]).split(' ')[0])) e.brands.push(b);
  }
  const all = [...m.values()];
  return all.filter((e) => {
    if (e.form !== 'sol. inyectable') return true;
    const j = all.find((o) => o !== e && o.group === e.group && o.key === e.key && /jeringa|pluma/.test(o.form));
    if (!j) return true;
    for (const b of e.brands) if (!j.brands.includes(b)) j.brands.push(b);
    return false;
  });
}
/** Claves de una presentación tuya: la de su dosis y, si es «2,5 mg/2,5 ml», también la cantidad (2,5 mg) */
function exKeys(p, dd = parseDose(p)) {
  const ks = new Set(dd ? [dd.key] : []);
  const m = /(\d+(?:[.,]\d+)?)\s*(mg|g|mcg|µg)\s*\/\s*\d/i.exec(str(p));
  if (m) ks.add(`m:${Math.round(num(m[1]) * ({ g: 1000, mg: 1, mcg: 0.001, 'µg': 0.001 }[m[2].toLowerCase()]) * 1000) / 1000}`);
  if (/\/\s*inh|\/\s*puls/i.test(str(p)) && dd) ks.add(dd.key.replace(/^m:/, 'd:'));
  return ks;
}
const FAM = { 'Gotas': 'liq', 'Jarabe, solución y suspensión': 'liq', 'Ampollas': 'iny', 'Viales': 'iny', 'Sueros y bolsas': 'iny', 'Jeringas y plumas': 'iny' };
const sameFam = (a, b) => a === b || (FAM[a] && FAM[a] === FAM[b]);
const variant = (s) => (nrm(s).match(/bucodispers|eferves|mastica|prolongad|retard|gastrorres|sublingual|chupar|vaginal|dispersable/) || [''])[0];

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
/** 4.9 → el antídoto si lo dice */
export function ftAntidote(html) {
  const all = sentences(tidy(flatL(html).join(' ')));
  if (all.some((x) => /no (?:existe|hay|se dispone de|se conoce)\s+(?:un\s+|ning[uú]n\s+)?ant[ií]doto/i.test(x))) return 'Sin antídoto específico; tratamiento sintomático y de soporte.';
  const s = all.find((x) => /ant[ií]doto|naloxona|flumazenilo|n-?acetilciste|protamina|idarucizumab|vitamina k|fitomenadiona|glucagón|atropina|fisostigmina|sugammadex|hidroxocobalamina|azul de metileno|digifab|fragmentos fab|intralipid|emulsi[oó]n lip[ií]dica/i.test(x) && x.length < 260);
  return s ? unlead(clip(s, 220)) : '';
}
/** 4.6 → una línea si está contraindicado o no se recomienda */
export function ftPregnancy(html) {
  const s = sentences(tidy(flatL(html).join(' '))).find((x) => /embaraz|gestaci|lactancia/i.test(x) && /contraindicad|no se debe|no debe|no se recomienda|evitar/i.test(x) && x.length < 240);
  return s ? unlead(clip(s, 200)) : '';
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
// 3. Indicaciones de la ficha técnica (lo mismo que tools/regupdate/build.mjs, v2.39.0)
// ======================================================================================================
const PAREN = new Set(['Bolo', 'IV', 'IO', 'IM', 'SC', 'Intranasal', 'Perfusión', 'Nebulizado', 'Inhalado']);
export function simplifyFt(list) {
  const out = [];
  for (const r0 of list) {
    let t = str(r0.indication || 'General').replace(/^[-–•·\s]+/, '').replace(/[.:;,\s…]+$/, '').trim();
    t = t.replace(/^.*?\b(est[aá]n?\s+)?indicad[oa]s?\s+(en|para)\s+(el\s+)?(tratamiento\s+(sintom[aá]tico\s+)?(de|del)\s+)?(la|el|los|las)?\s*/i, '').trim();
    t = t ? cap(t) : 'General';
    if (/^(este|esta) medicamento/i.test(t)) t = 'General';
    const r = { ...r0, indication: t };
    if (!/\d/.test(r.text || '') || /:\s*$/.test(r.text) || str(r.text).length < 12) continue;
    // la dosis tiene que estar al principio («Pueden requerirse dosis superiores pero… máx. 2.400 mg/día» no es una pauta)
    if (/^(?:pueden?|en algunos|si (?:es|fuera) necesario|en caso|en casos|no se debe|no debe)/i.test(str(r.text).trim())) continue;
    if (!/\d[\d.,]*\s*(?:-|–|a)?\s*[\d.,]*\s*(?:mg|g|mcg|µg|microgramos?|ui|unidades|ml|mmol|meq|gotas|comprimidos?|c[aá]psulas?|sobres?|inhalaciones|pulsaciones)\b/i.test(str(r.text).slice(0, 110))) continue;
    if (out.some((x) => x.type === r.type && key(x.indication) === key(r.indication))) continue;
    if (/ml\/min|insuficiencia|renal|hep[aá]tic|ancian|edad avanzada|di[aá]lisis|alcoholismo|desnutri|deshidrat/i.test(r.indication)) continue;
    if (r.indication.length > 70 || /^\(|\bpeso\b|\bkg\b|^\d/.test(r.indication)) r.indication = 'General';
    const k = key(r.text).slice(0, 120) + '|' + (r.type || '');
    const same = out.find((x) => x._k === k);
    if (same) { if (!key(same.indication).includes(key(r.indication)) && same.indication.length + r.indication.length < 90) same.indication = same.indication === 'General' ? r.indication : `${same.indication} · ${r.indication}`; continue; }
    out.push({ ...r, _k: k });
  }
  const res = [...out.filter((r) => r.indication === 'General'), ...out.filter((r) => r.indication !== 'General')];
  return res.slice(0, 6).map(({ _k, ...r }) => r);
}
/** Pautas de la ficha técnica; con Chuletario, solo de las vías que el Chuletario no tiene (VO, rectal, tópica…) */
export function ftRegs(d, docs, chuRegs = []) {
  if (!docs?.length) return [];
  const ds = docs.map((x) => ({ ...x, type: typeOfGroup(presGroup(d, (x.pres || [])[0] || (d.presentations || [])[0] || '')) || '' }));
  let ft = proposeFromFt({ ...d, regimens: [] }, ds, { profile: 'adult', regs: [] }).map((p) => p.r);
  if (chuRegs.length) ft = ft.filter((r) => r.type && (!PAREN.has(r.type) || (r.type === 'SC' && !chuRegs.some((x) => x.type === 'SC'))));
  return simplifyFt(ft).slice(0, chuRegs.length ? 3 : 6);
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
  const all = await fetchCima(term);
  const main = pickFt(all, { term, groups: groupsOf(d), brands: d.brands || [] });
  const pres = matchPresFt(all, d, term, (p) => presBrandsOf(d, p));
  const docs = [];
  const add = (n, name, p) => { if (!n) return; const x = docs.find((y) => y.n === n); if (x) { if (p) x.pres.push(p); return; } if (docs.length < 4) docs.push({ n, name, pres: p ? [p] : [] }); };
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
  const contra = chu?.ci?.length ? chu.ci.map((x) => cap(clip(tidy(x), 260))) : ftContra(s['4.3']);
  const obs = [];
  const addObs = (x) => { if (x && !obs.some((o) => key(o) === key(x))) obs.push(x); };
  for (const x of chu?.obs || []) addObs(cap(clip(tidy(x), 260)));
  if (!chu?.obs?.length) for (const x of ftAdmin(s42)) addObs(`Administración: ${x.charAt(0).toLowerCase()}${x.slice(1)}`);
  for (const x of ftWarnings(s['4.4'], 2, { adult: d.profile !== 'ped' })) addObs(x);
  const ae = ftFrequentAE(s['4.8']);
  if (ae.length) addObs(`Reacciones adversas frecuentes: ${ae.join(', ')}.`);
  const preg = ftPregnancy(s['4.6']); if (preg) addObs(`Embarazo y lactancia: ${preg.charAt(0).toLowerCase()}${preg.slice(1)}`);
  const anti = ftAntidote(s['4.9']); if (anti) addObs(`Sobredosis: ${anti.charAt(0).toLowerCase()}${anti.slice(1)}`);
  const inj = isInjectableFt(ft?.all) || (chu?.fluids || []).length;
  const fluids = chu?.fluids?.length ? [...chu.fluids] : inj ? ftFluids(s['6.6'], s42) : [];
  const compat = inj ? ftCompat(s['6.2']) : [];
  return { contraindications: contra, observations: obs.slice(0, 8), fluids, compat };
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
/** Lo que sale de la ficha técnica, ya calculado (se puede guardar en un archivo): { main, presFt, dates, lists, ftRegs, cima } */
export function prepareFt(d, ft, chu = null) {
  const chuR = (chu?.regs || []).map((r) => ({ ...r, src: 'chu' }));
  return {
    main: ft?.main || null, presFt: ft?.presFt || [], dates: ft?.dates || {},
    lists: autoLists(d, ft, chu),
    ftRegs: d.profile === 'ped' ? [] : ftRegs(d, ft?.docs || [], chuR),
    cima: d.profile === 'ped' ? [] : cimaPres(ft?.all || [], d.name).map((c) => ({ ...c, keys: [...c.keys] }))
  };
}
export function syncDrug(d, { pre = null, ft = null, chu = null, tpl = null, now = Date.now(), keep = new Set(), restoreHidden = false } = {}) {
  if (!pre) pre = prepareFt(d, ft, chu);
  ft = { main: pre.main };
  const ped = d.profile === 'ped';
  const first = !d.auto;
  const untouched = untouchedDrug(d);
  const auto0 = d.auto || {};
  const hide = new Set(restoreHidden ? [] : auto0.hide || []);
  const tplSet = (arr) => new Set((arr || []).map((x) => key(typeof x === 'string' ? x : x?.text)));
  const removed = [];
  const patch = {};
  const info = { regs: { add: 0, del: 0, keep: 0 }, lists: {}, pres: { add: 0, del: 0 } };

  // ---------- Listas (contraindicaciones, observaciones, sueros, compatibilidad) ----------
  const na = pre.lists || {};
  const autoNew = {};
  for (const f of LIST_FIELDS) {
    const cur = Array.isArray(d[f]) ? d[f].filter(Boolean) : [];
    const was = new Set((auto0.lists?.[f] || []).map(key));
    const tset = tplSet(tpl?.[f]);
    const chuSet = tplSet(f === 'contraindications' ? chu?.ci : f === 'observations' ? chu?.obs : f === 'fluids' ? chu?.fluids : []);
    const isOld = (x) => (first ? untouched || tset.has(key(x)) || chuSet.has(key(x)) : was.has(key(x)));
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

  // ---------- Indicaciones (solo adulto: el pediátrico es la Guía de Aragón) ----------
  const regs0 = (d.regimens || []).filter(Boolean);
  if (!ped) {
    const chuR = (chu?.regs || []).map((r) => ({ ...r, src: 'chu' }));
    const ftR = (pre.ftRegs || []).map((r) => ({ ...r, src: 'ft' }));
    let fresh = [...chuR, ...ftR].filter((r) => !hide.has(hideKey('reg', regSig(r))));
    const tplK = new Set((tpl?.regimens || []).map(regSig));
    const isOld = (r) => !!r.src || (first && (untouched || tplK.has(regSig(r)) || /^u[a-z0-9]{6,}/.test(str(r.id))));
    if (fresh.length) {
      // se conserva el id (tablas por peso, dosis «recordada») si la pauta es la misma indicación y vía
      const olds = regs0.filter(isOld);
      const used = new Set();
      fresh = fresh.map((r, i) => {
        const o = olds.find((x) => !used.has(x) && indKey(x.indication) === indKey(r.indication) && key(x.type) === key(r.type));
        if (o) used.add(o);
        const n = { ...r, id: o?.id || `a${now.toString(36)}${i}` };
        if (o?.calcDef) n.calcDef = o.calcDef;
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

  // ---------- Presentaciones (solo adulto: en pediátrico mandan las de la guía) ----------
  let autoPres = [...(auto0.pres || [])];
  if (!ped && pre.cima?.length) {
    const cima = pre.cima.map((c) => ({ ...c, keys: new Set(c.keys || []) }));
    if (cima.length) {
      const pres0 = (d.presentations || []).filter(Boolean);
      const was = new Set((auto0.pres || []).map(key));
      const tset = tplSet(tpl?.presentations);
      const isOld = (p) => (first ? untouched || tset.has(key(p)) : was.has(key(p)));
      const view = { ...d, presentations: pres0 };
      const used = new Set(), final = [], ren = new Map(), presBrands = [], presInfo = [], brandsAdd = new Set();
      autoPres = [];
      for (const p of pres0) {
        const dd = parseDose(p);
        const f0 = presKind(p).label;
        // varias presentaciones tuyas pueden ser del mismo medicamento (ampollas de 3 y de 10 ml de 5 mg/ml)
        const ks = exKeys(p, dd);
        const cands = dd ? cima.filter((c) => [...ks].some((k) => c.key === k || c.keys.has(k))) : [];
        const g0 = presGroup(view, p);
        const sameForm = cands.filter((c) => sameFam(c.label, f0) || !c.label || f0 === 'Otras' || g0 === c.group);
        const best = sameForm.find((c) => variant(c.form) === variant(p)) || sameForm[0] || null;
        if (best) {
          used.add(best);
          final.push(p); autoPres.push(p);
          const b = best.brands.slice(0, 8); b.forEach((x) => brandsAdd.add(x));
          const mineB = presBrandsOf(d, p).filter((x) => !b.includes(x));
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
      const routes = new Set(pres0.map((p) => presGroup(view, p)).filter(Boolean));
      for (const c of cima) if (used.has(c)) routes.add(c.group);
      for (const c of cima) {
        if (used.has(c) || hide.has(hideKey('pres', c.text))) continue;
        if (routes.size && !routes.has(c.group)) continue;
        // ya está con otro texto (misma dosis y forma)
        if (final.some((p) => key(p) === key(c.text) || ([...exKeys(p)].some((k) => k === c.key || c.keys.has(k)) && (sameFam(presKind(p).label, c.label) || presGroup(view, p) === c.group) && variant(p) === variant(c.form)))) continue;
        final.push(c.text); autoPres.push(c.text); info.pres.add++;
        c.brands.slice(0, 8).forEach((x) => brandsAdd.add(x));
        if (c.brands.length) presBrands.push({ p: c.text, b: c.brands.slice(0, 8) });
        const a2 = { g: presGroup({ presentations: [c.text] }, c.text), f: presKind(c.text).label };
        const g = c.group !== a2.g ? c.group : '', fm = c.label && c.label !== a2.f ? c.label : '';
        if (g || fm) presInfo.push({ p: c.text, ...(g ? { g } : {}), ...(fm ? { f: fm } : {}) });
      }
      if (JSON.stringify(final) !== JSON.stringify(pres0)) {
        patch.presentations = final;
        patch.presBrands = presBrands;
        patch.presInfo = presInfo;
        const brands = [...(d.brands || [])];
        for (const b of brandsAdd) if (!brands.some((x) => key(x) === key(b))) brands.push(b);
        if (brands.length !== (d.brands || []).length) patch.brands = brands;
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
  const srcs = [chu ? 'Chuletario de Urgencias' : '', ft?.main ? `ficha técnica (CIMA, AEMPS) ${new Date(now).toISOString().slice(0, 7)}` : ''].filter(Boolean);
  const auto = { v: SYNC_V, at: now, n: ft?.main?.nregistro || auto0.n || '', lists: autoNew, pres: autoPres, hide: [...hide], src: srcs };
  patch.auto = auto;
  if (chu) patch.chu = { regs: chu.regs || [], ci: chu.ci || [], obs: chu.obs || [], fluids: chu.fluids || [], at: chu.at || now };
  const s0 = d.source || {};
  const base = str(s0.text).replace(/\s*·?\s*(Indicaciones|Actualizado): [^·]*\(\d{4}-\d{2}\)/g, '').replace(/\s*·?\s*Actualizado desde [^·]*/g, '').trim();
  if (srcs.length) patch.source = { ...s0, text: [base, `Actualizado desde ${srcs.join(' y ')}`].filter(Boolean).join(' · ').slice(0, 300) };
  const changed = Object.keys(patch).some((k) => !['auto', 'chu', 'source'].includes(k));
  if (changed && (patch.regimens || patch.contraindications)) patch.reviewed = false;
  return { patch, info, removed, changed, first };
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
  return { v: Number(a.v) || 1, at: Number(a.at) || 0, n: str(a.n).replace(/\D/g, '').slice(0, 12), lists, pres: sArr(a.pres, 200, 200), hide: sArr(a.hide, 400, 400), src: sArr(a.src, 4, 120) };
}
export function cleanChu(c) {
  if (!c || typeof c !== 'object') return null;
  const regs = (Array.isArray(c.regs) ? c.regs : []).filter((r) => r && typeof r === 'object').slice(0, 80).map((r) => {
    const o = {};
    for (const k of ['id', 'indication', 'type', 'route', 'text', 'note', 'dose', 'freq', 'pres', 'indOrig']) if (typeof r[k] === 'string') o[k] = r[k].slice(0, 800);
    return o;
  });
  return { regs, ci: sArr(c.ci), obs: sArr(c.obs), fluids: sArr(c.fluids, 20, 60), at: Number(c.at) || 0 };
}
