// Cruza las presentaciones del Vademécum (plantilla adulta y Guía de Aragón pediátrica) con CIMA (cache/ de fetch.py)
// y genera el archivo de importación «Actualizar presentaciones» + el informe por ficha.
// Uso: node --import ./tools/cima/stub-loader.mjs tools/cima/build.mjs
//   → tools/cima/presentaciones-cima.json (se importa en la app) · tools/cima/informe-cima.md
// Reglas: adulto = se completa con CIMA (añade las comercializadas que faltan y quita las que ya no lo están);
// pediátrico = mandan las presentaciones de la guía; CIMA solo corrige vía, forma y marcas (no añade de adulto).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const { presGroup, presKind, presInfoOf, presSplit } = await import(path.join(ROOT, 'public/js/drugbody.js'));
const CONSULTED = new Date().toISOString().slice(0, 7);

const deacc = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const num = (s) => Number(String(s).replace(/\.(?=\d{3}\b)/g, '').replace(',', '.'));
const fmtN = (n) => String(Math.round(n * 1000) / 1000).replace('.', ',');

// ---------- Ficha → medicamentos de CIMA (por el principio activo: vtm) ----------
const SKIP = /topic|ocular|nasal|otico|vacuna|sueros? de|formulas|probiotic|camaras|miscelanea|antiacne|antiverrug|antihemorr|inmunomodul|pediculic|lagrimas|higiene|epitelizant|cicloplej|desimpact|descongest|aine ocular|penicilinas \(/;
const SYN = [['cotrimoxazol', 'sulfametoxazol'], ['noradrenalina', 'norepinefrina'], ['adrenalina', 'epinefrina'], ['hidroxicina', 'hidroxizina'], ['valproato', 'valproico'],
  ['n-acetilciste', 'acetilcisteina'], ['carbon activado', 'carbon'], ['oxigeno', 'oxigeno'], ['enema de fosfatos', 'fosfato'], ['acido acetilsalicilico', 'acetilsalicilico'],
  ['bromuro de ipratropio', 'ipratropio'], ['cloruro sodico', 'sodio cloruro'], ['cloruro potasico', 'potasio cloruro'], ['sulfato ferroso', 'ferroso sulfato'],
  ['gluconato calcico', 'calcio gluconato'], ['bicarbonato sodico', 'sodio bicarbonato'], ['sulfato de magnesio', 'magnesio sulfato'], ['yoduro potasico', 'potasio yoduro'],
  ['clorazepato', 'clorazepato'], ['povidona', 'povidona'], ['succinilcolina', 'suxametonio'], ['mononitrato de isosorbida', 'isosorbida'], ['penicilina g benzatina', 'bencilpenicilina'],
  ['hierro carboximaltosa', 'carboximaltosa'], ['acido tranexamico', 'tranexamico'], ['acido alendronico', 'alendronico'], ['complejo protrombinico', 'protrombinico'],
  ['peroxido de benzoilo', 'benzoilo'], ['ringer', 'ringer'], ['insulina regular', 'insulina humana'], ['insulina nph', 'insulina humana'], ['vitamina d3', 'colecalciferol'], ['fluor', 'fluoruro de sodio'], ['sales de magnesio', 'magnesio'], ['parafina liquida', 'parafina'], ['hierro', 'ferroso']];
const FORMW = /\b(colirio|retard|transdermic[oa]|rectal|oral|pomada oftalmica|nasal|topic[oa]|inhalad[oa]|nebulizad[oa]|\d+\s*%|\d+\s*m)\b/g;
function term(name) {
  const n = deacc(name).replace(/\(.*?\)/g, '').replace(FORMW, '').replace(/\s+/g, ' ').trim();
  for (const [k, v] of SYN) if (n.includes(k)) return v;
  return n.split(/\s*[/+]\s*/)[0].trim();
}
const cacheFile = (t) => path.join(HERE, 'cache', `${t.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}.json`);
const comps = (s) => deacc(s).replace(/\(.*?\)/g, '').split(/\s*(?:\/|\+|,| y )\s*/).map((x) => x.trim()).filter(Boolean);
const SALT = /\b(sodic[oa]|potasic[oa]|calcic[oa]|clorhidrato|hidrocloruro|maleato|besilato|fumarato|tartrato|sulfato|fosfato|acetato|bromuro|trometamol|dihidrato|trihidrato|monohidrato|hemihidrato|base|magnesico|succinato|mesilato|citrato|hidrobromuro|dipropionato|propionato|furoato|valerato|xinafoato)\b/g;
const core = (c) => c.replace(SALT, '').replace(/\s+/g, ' ').trim();
const sameComp = (a, b) => { a = core(a); b = core(b); return a === b || (a.length > 4 && b.length > 4 && (a.startsWith(b) || b.startsWith(a))); };
const EQ = [['adrenalina', 'epinefrina'], ['noradrenalina', 'norepinefrina'], ['hidroxicina', 'hidroxizina'], ['valproato', 'acido valproico'], ['succinilcolina', 'suxametonio'],
  ['n-acetilcisteina', 'acetilcisteina'], ['bromuro de ipratropio', 'bromuro ipratropio'], ['penicilina g benzatina', 'bencilpenicilina benzatina'], ['mononitrato de isosorbida', 'mononitrato de isosorbida'],
  ['cotrimoxazol', 'sulfametoxazol + trimetoprima'], ['acido acetilsalicilico', 'acido acetilsalicilico']];
const fixName = (s) => { let n = deacc(s).replace(/\(.*?\)/g, '').replace(FORMW, '').replace(/\s+/g, ' ').trim(); for (const [a, b] of EQ) if (n === a) n = b; return n; };
function vtmMatch(name, vtm) {
  const a = comps(fixName(name)), b = comps(vtm);
  return a.length === b.length && a.every((x) => b.some((y) => sameComp(x, y)));
}

// ---------- Medicamento de CIMA → presentación corta ----------
const EXCL = /dialisis|hemofiltr|hemodia|cardioplej|conservacion de organos|adhesivo tisular|aposito|implante|bastoncillo|prueba de provocacion/;
const U = '(mg|g|mcg|microgramos?|µg|ui|u\\.i\\.|mmol|meq|%|ml)';
const DOSE_RE = new RegExp(`(\\d+(?:[.,]\\d+)*)\\s*${U}(?![a-z])((?:\\s*\\/\\s*(?:\\d+(?:[.,]\\d+)*)?\\s*(?:mg|g|mcg|microgramos?|ml|dosis|pulsaci[oó]n|inhalaci[oó]n|h|horas|24 horas)(?![a-z]))*)`, 'i');
const unitN = (u) => ({ microgramo: 'mcg', microgramos: 'mcg', 'µg': 'mcg', 'u.i.': 'UI', ui: 'UI', meq: 'mEq', mmol: 'mmol' }[u.toLowerCase()] || u.toLowerCase());
/** «250 MG/5 ML» → { text: '250 mg/5 ml', key } (key: cantidad por unidad o concentración por ml, en mg) */
function parseDose(s) {
  // «500/125 mg comp» · «160/4,5 mcg»: combinación sin unidad en el primero → la cantidad del primero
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
  let key = `${u}:${v}`;
  if (u === '%' && !rest) return { text, key: `c:${Math.round(v * 10 * 1000) / 1000}` }; // 1 % = 10 mg/ml (o 10 mg/g)
  if (toMg) key = ml ? `c:${Math.round((v * toMg) / (ml[1] ? num(ml[1]) : 1) * 1000) / 1000}` : `m:${Math.round(v * toMg * 1000) / 1000}`;
  if (/\/(dosis|pulsación|inhalación)/.test(rest) && toMg) key = `d:${Math.round(v * toMg * 1000) / 1000}`;
  if (/\/(24 h|h|horas|24 horas)/.test(rest) && toMg) key = `h:${Math.round(v * toMg * 1000) / 1000}`;
  return { text, key };
}
// forma farmacéutica de CIMA → [texto corto, forma (FORM_LABELS de la app) o '']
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
  const f = deacc(x.formaFarmaceutica?.nombre);
  const n = deacc(x.nombre);
  for (const [re, short, label] of FORMS) if (re.test(f)) {
    if (/^(sol|susp)\. inyectable$/.test(short) || short === 'vial') {
      if (/jeringa/.test(n)) return ['jeringa precargada', 'Jeringas y plumas'];
      if (/pluma/.test(n)) return ['pluma precargada', 'Jeringas y plumas'];
      if (/\bvial/.test(n)) return ['vial', 'Viales'];
      if (/ampolla/.test(n)) return ['amp.', 'Ampollas'];
    }
    // polvo/granulado en dosis sueltas («500 mg polvo para suspensión oral»): son sobres
    if (/^(susp|sol)\. oral$/.test(short) && (/sobre/.test(n) || !/\/\s*\d*\s*ml/.test(n))) return ['sobres', 'Sobres y granulado'];
    return [short, label];
  }
  return [f, ''];
}
function viaOf(x, form) {
  const v = (x.viasAdministracion || []).map((y) => deacc(y.nombre));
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
/** CIMA → presentaciones agrupadas: [{ text, key, form, label, group, brands[] }] */
/** Todas las dosis de un nombre («4.000 UI (40 MG)/0,4 ML» → UI y mg) para casar con la ficha */
function allKeys(name) {
  const keys = new Set();
  const re = new RegExp(DOSE_RE.source, 'gi');
  let m, i = 0;
  while ((m = re.exec(name)) && i++ < 4) { const d = parseDose(m[0]); if (d) keys.add(d.key); }
  // «(40 MG)/0,4 ML» → 40 mg en 0,4 ml
  const alt = /\((\d+(?:[.,]\d+)?)\s*mg\)\s*\/\s*(\d+(?:[.,]\d+)?)\s*ml/i.exec(name);
  if (alt) { keys.add(`m:${num(alt[1])}`); keys.add(`c:${Math.round(num(alt[1]) / num(alt[2]) * 1000) / 1000}`); }
  return keys;
}
function cimaPres(list) {
  const m = new Map();
  for (const x of list) {
    if (EXCL.test(deacc(x.formaFarmaceutica?.nombre))) continue;
    let d = parseDose(x.nombre);
    if (!d) continue;
    // heparinas: «4.000 UI (40 MG)/0,4 ML» → como se receta, en mg
    const alt = /\((\d+(?:[.,]\d+)?)\s*mg\)\s*\/\s*(\d+(?:[.,]\d+)?)\s*ml/i.exec(x.nombre);
    if (alt && /^\S+ UI/.test(d.text)) d = { text: `${fmtN(num(alt[1]))} mg/${fmtN(num(alt[2]))} ml`, key: `m:${num(alt[1])}` };
    const [form, label] = formOf(x);
    const group = viaOf(x, deacc(x.formaFarmaceutica?.nombre));
    const k = `${group}|${form}|${d.key}`;
    if (!m.has(k)) m.set(k, { text: `${d.text} ${form}`, key: d.key, keys: new Set(), form, label, group, brands: [], n: 0 });
    const e = m.get(k); e.n++;
    for (const kk of allKeys(x.nombre)) e.keys.add(kk);
    const b = brandOf(x); if (b && !e.brands.includes(b) && !(x.vtm?.nombre && deacc(b).startsWith(core(comps(x.vtm.nombre)[0]).split(' ')[0]))) e.brands.push(b);
  }
  // «40 mg/0,4 ml sol. inyectable» y «40 mg/0,4 ml jeringa precargada» de la misma vía: es la jeringa
  const all = [...m.values()];
  return all.filter((e) => {
    if (e.form !== 'sol. inyectable') return true;
    const j = all.find((o) => o !== e && o.group === e.group && o.key === e.key && /jeringa|pluma/.test(o.form));
    if (!j) return true;
    for (const b of e.brands) if (!j.brands.includes(b)) j.brands.push(b);
    return false;
  });
}

// ---------- Fichas ----------
const ptext = (p) => (typeof p === 'string' ? p : p.text);
const pbrands = (p) => (typeof p === 'string' ? [] : p.brands || []);
const fichas = [];
for (const d of JSON.parse(fs.readFileSync(path.join(ROOT, 'public/plantillas/vademecum-ap-urgencias-montana.json'), 'utf8')).drugs) fichas.push({ ...d, profile: '' });
const g = path.join(ROOT, 'tools/guia_aragon/guia-pediatrica-aragon.json');
if (fs.existsSync(g)) for (const d of JSON.parse(fs.readFileSync(g, 'utf8')).drugs) fichas.push({ ...d, profile: 'ped' });

const FAM = { 'Gotas': 'liq', 'Jarabe, solución y suspensión': 'liq', 'Ampollas': 'iny', 'Viales': 'iny', 'Sueros y bolsas': 'iny', 'Jeringas y plumas': 'iny' };
const sameFam = (a, b) => a === b || (FAM[a] && FAM[a] === FAM[b]);
const variant = (s) => (deacc(s).match(/bucodispers|eferves|mastica|prolongad|retard|gastrorres|sublingual|chupar|vaginal|dispersable/) || [''])[0];
const out = [], rep = [];
const tot = { revisadas: 0, sinCima: 0, cambiadas: 0, add: 0, del: 0, fix: 0 };
for (const f of fichas) {
  const row = { name: f.name, profile: f.profile ? 'Pediátrico' : 'Adulto' };
  if (SKIP.test(deacc(f.name))) { rep.push({ ...row, note: 'Agrupa varios productos (tópicos, vacunas…): no se cruza' }); continue; }
  const file = cacheFile(term(f.name));
  if (!fs.existsSync(file)) { rep.push({ ...row, note: 'Sin datos de CIMA (falta en la caché)' }); continue; }
  const rawAll = JSON.parse(fs.readFileSync(file, 'utf8'));
  const rawNames = rawAll.map((x) => deacc(x.nombre).replace(/\s+/g, ' ')).join('\n');
  const meds = rawAll.filter((x) => x.vtm?.nombre && vtmMatch(f.name, x.vtm.nombre));
  const cima = cimaPres(meds);
  tot.revisadas++;
  if (!cima.length) { tot.sinCima++; rep.push({ ...row, note: 'Sin medicamentos comercializados de este principio activo en CIMA' }); continue; }
  // «500 mg sobres, comp., cáps.» → una por forma (como se ven en la app: presSplit)
  const splitMap = {};
  f.presentations = (f.presentations || []).flatMap((p0) => {
    const parts = presSplit(ptext(p0));
    if (parts.length < 2) return [p0];
    splitMap[ptext(p0)] = parts[0];
    return parts.map((t) => (pbrands(p0).length ? { text: t, brands: pbrands(p0) } : t));
  });
  const view = { presentations: (f.presentations || []).map(ptext), presInfo: f.presInfo || [] };
  const used = new Set(), routesM = new Set();
  const final = [], presInfo = [], presMap = { ...splitMap }, missing = [], gone = [], fixed = [];
  for (const p0 of f.presentations || []) {
    const p = ptext(p0);
    const d = parseDose(p);
    const auto = { g: presGroup(view, p), f: presKind(p).label };
    const cands = d ? cima.filter((c) => (c.key === d.key || c.keys.has(d.key)) && !used.has(c)) : [];
    const sameForm = cands.filter((c) => sameFam(c.label, auto.f) || !c.label || auto.f === 'Otras');
    const best = sameForm.find((c) => variant(c.form) === variant(p)) || sameForm[0] || (auto.f === 'Otras' ? cands[0] : null);
    if (!best) {
      // adulto: se quita si se entiende la dosis y no está comercializada; pediátrico: se queda (manda la guía)
      // solo se quita si es una forma oral sólida de dosis clara (comprimidos, cápsulas, sobres) y CIMA tiene esa forma
      const solid = /^(Comprimidos|Cápsulas|Sobres y granulado)$/.test(auto.f) && /^m:/.test(d?.key || '') && !d?.combo;
      const many = /\d\s*(,|y)\s*\d/.test(p); // «3, 7 y 14 mg comp»: varias, no se toca
      const dnum = (/^[\d.,]+\s*\S+/.exec(d?.text || '') || [''])[0];
      const inRaw = dnum && rawNames.includes(deacc(dnum)); // aparece en algún comercializado (p. ej. con otros componentes)
      if (d && !f.profile && solid && !many && !inRaw && cima.some((c) => c.label === auto.f)) { gone.push(p); continue; }
      final.push({ text: p, brands: pbrands(p0) });
      if (d) gone.push(`${p} (${f.profile ? 'se mantiene: guía' : 'no encontrada en CIMA: se mantiene'})`);
      continue;
    }
    used.add(best); routesM.add(best.group);
    let text = p;
    if (presKind(p).label === 'Otras' && best.label) { text = best.text; presMap[p] = text; fixed.push(`${p} → ${text}`); }
    final.push({ text, brands: best.brands });
    const info = { p: text, g: best.group, f: best.label };
    const a2 = { g: presGroup({ presentations: [text] }, text), f: presKind(text).label };
    if ((info.g && info.g !== a2.g) || (info.f && info.f !== a2.f)) {
      presInfo.push({ p: text, g: info.g !== a2.g ? info.g : '', f: info.f && info.f !== a2.f ? info.f : '' });
      fixed.push(`${text}: ${[info.g !== a2.g ? `vía ${a2.g} → ${info.g}` : '', info.f && info.f !== a2.f ? `forma ${a2.f} → ${info.f}` : ''].filter(Boolean).join(', ')}`);
    }
  }
  const routes = new Set([...(f.presentations || []).map((p0) => presGroup(view, ptext(p0))), ...routesM]);
  const otherRoutes = [];
  for (const c of cima) if (!used.has(c)) {
    if (!f.profile && routes.size && !routes.has(c.group)) { otherRoutes.push(`${c.text} (${c.group})`); continue; }
    missing.push(c.text);
    if (!f.profile) {
      final.push({ text: c.text, brands: c.brands });
      const a2 = { g: presGroup({ presentations: [c.text] }, c.text), f: presKind(c.text).label };
      if (c.group !== a2.g || (c.label && c.label !== a2.f)) presInfo.push({ p: c.text, g: c.group !== a2.g ? c.group : '', f: c.label && c.label !== a2.f ? c.label : '' });
    }
  }
  const cimaBrands = [...new Set(cima.flatMap((c) => c.brands))];
  const curBrands = f.brands || [];
  const bMiss = cimaBrands.filter((b) => !curBrands.some((x) => deacc(x) === deacc(b)));
  const bExtra = curBrands.filter((b) => !cimaBrands.some((x) => deacc(x).startsWith(deacc(b)) || deacc(b).startsWith(deacc(x))));
  const added = f.profile ? 0 : missing.length, removed = f.profile ? 0 : gone.filter((x) => !/se mantiene/.test(x)).length;
  tot.add += added; tot.del += removed; tot.fix += fixed.length;
  const changed = added || removed || fixed.length || final.some((x, i) => JSON.stringify(x.brands) !== JSON.stringify(pbrands((f.presentations || [])[i] || '')));
  if (changed) tot.cambiadas++;
  if (otherRoutes.length) missing.push(...otherRoutes.map((x) => `${x}: otra vía, no se añade`)), tot.add -= 0;
  rep.push({ ...row, missing: f.profile ? missing.map((x) => `${x} (no se añade: pediátrico)`) : missing, gone, fixed, bMiss, bExtra });
  out.push({ name: f.name, profile: f.profile || '', presentations: final.map((x) => (x.brands.length ? { text: x.text, brands: x.brands } : x.text)),
    presInfo: presInfo.map((x) => ({ p: x.p, ...(x.g ? { g: x.g } : {}), ...(x.f ? { f: x.f } : {}) })), presMap,
    report: [missing.length ? `${f.profile ? 'En CIMA, no en la guía' : 'Añadidas'}: ${missing.length}` : '', gone.length ? `No comercializadas: ${gone.join(', ')}` : '', fixed.length ? `Corregidas: ${fixed.length}` : ''].filter(Boolean) });
}
const doc = { format: 'drfolio-vademecum', presUpdate: 1, consulted: CONSULTED, about: `Presentaciones comercializadas según CIMA (AEMPS), consultado ${CONSULTED}`, drugs: out };
fs.writeFileSync(path.join(HERE, 'presentaciones-cima.json'), JSON.stringify(doc));
const esc = (s) => String(s || '').replace(/\|/g, '\\|');
const md = [`# Presentaciones · CIMA (AEMPS), consultado ${CONSULTED}`, '',
  `| Fichas revisadas | Sin coincidencia en CIMA | Cambiadas | Presentaciones añadidas | Quitadas | Corregidas (vía, forma o texto) |`, '|---|---|---|---|---|---|',
  `| ${tot.revisadas} | ${tot.sinCima} | ${tot.cambiadas} | ${tot.add} | ${tot.del} | ${tot.fix} |`, '',
  '| Ficha | Perfil | Faltan (CIMA) | Ya no comercializadas | Vía o forma corregidas | Marcas que faltan | Marcas que sobran |', '|---|---|---|---|---|---|---|',
  ...rep.map((r) => (r.note ? `| ${esc(r.name)} | ${r.profile} | ${esc(r.note)} | | | | |`
    : `| ${esc(r.name)} | ${r.profile} | ${esc(r.missing.join(' · '))} | ${esc(r.gone.join(' · '))} | ${esc(r.fixed.join(' · '))} | ${esc(r.bMiss.join(', '))} | ${esc(r.bExtra.join(', '))} |`))];
fs.writeFileSync(path.join(HERE, 'informe-cima.md'), md.join('\n') + '\n');
console.log(JSON.stringify(tot), '·', out.length, 'fichas en el archivo ·', Math.round(fs.statSync(path.join(HERE, 'presentaciones-cima.json')).size / 1024), 'KB');
void presInfoOf;
