// Ficha técnica de CIMA (AEMPS) para cada fármaco (v2.30.0). Sin DOM ni Firebase: se prueba con node
// (tools/tests/drugft.test.mjs). La app consulta la API REST pública de CIMA desde el navegador (admite CORS):
// https://cima.aemps.es/cima/rest/medicamentos?practiv1=…&comerc=1 y guarda el enlace a la ficha técnica en HTML
// como un recurso más de la ficha (kind 'ft'), igual que si se hubiera añadido a mano.
import { norm } from './util.js';
import { isActiveOf, altTerms } from './drugcanon.js';

export const CIMA_API = 'https://cima.aemps.es/cima/rest/medicamentos';
export const CIMA_HOME = 'https://cima.aemps.es/cima/publico/home.html';

// Fichas que agrupan varios productos (no tienen un principio activo): no se buscan
export const FT_SKIP = /tópic|ocular|nasal|ótico|vacuna|sueros? de|fórmulas|probiótic|cámaras|miscelánea|antiacne|antiverrug|antihemorr|inmunomodul|pediculic|lágrimas|higiene|epitelizant|ciclopléj|desimpact|descongest|aine ocular|penicilinas \(|antiveneno|suero antiofídico/i;
// Nombre en la ficha → principio activo en CIMA (lo mismo que tools/cima/fetch.py)
const SYN = [
  ['cotrimoxazol', 'sulfametoxazol'], ['noradrenalina', 'norepinefrina'], ['adrenalina', 'epinefrina'], ['hidroxicina', 'hidroxizina'],
  ['valproato', 'valproico'], ['n-acetilcisteina', 'acetilcisteina'], ['carbon activado', 'carbon'], ['oxigeno', 'oxigeno'], ['enema de fosfatos', 'fosfato'],
  ['acido acetilsalicilico', 'acetilsalicilico'], ['bromuro de ipratropio', 'ipratropio'], ['cloruro sodico', 'sodio cloruro'], ['cloruro potasico', 'potasio'],
  ['sulfato ferroso', 'hierro sulfato'], ['gluconato calcico', 'gluconato'], ['bicarbonato sodico', 'sodio bicarbonato'], ['sulfato de magnesio', 'magnesio sulfato'],
  ['yoduro potasico', 'potasio yoduro'], ['succinilcolina', 'suxametonio'], ['mononitrato de isosorbida', 'isosorbida'],
  ['penicilina g benzatina', 'bencilpenicilina'], ['hierro carboximaltosa', 'carboximaltosa'], ['acido tranexamico', 'tranexamico'], ['acido alendronico', 'alendronico'],
  ['complejo protrombinico', 'protromb'], ['peroxido de benzoilo', 'benzoilo'], ['insulina regular', 'insulina humana'], ['insulina nph', 'insulina humana'],
  ['fluor', 'fluoruro de sodio'], ['vitamina d3', 'colecalciferol'], ['sales de magnesio', 'magnesio'], ['parafina liquida', 'parafina'],
  ['isoniacida', 'isoniazida'], ['lisdenxanfetamina', 'lisdexanfetamina'], ['flumazenilo', 'flumazenil'], ['clorazepato dipotasico', 'clorazepato'], ['pamoato de pirantel', 'pirantel']
];
const FORMW = /\b(colirio|retard|transd[eé]rmic[oa]|rectal|oral|pomada oft[aá]lmica|nasal|t[oó]pic[oa]|inhalad[oa]|nebulizad[oa]|\d+([.,]\d+)?\s*%|\d+\s*m)\b/gi;

/** ¿Se puede buscar este fármaco en CIMA? (no las fichas que agrupan productos ni las combinaciones raras) */
export const ftSearchable = (name) => !!String(name || '').trim() && !FT_SKIP.test(name);

/** Término de búsqueda (principio activo) a partir del nombre de la ficha */
/** v2.54.1: «Amoxicilina-clavulánico», «Amoxicilina y ácido clavulánico», «Amoxicilina clavulánico» → ['Amoxicilina', 'ácido clavulánico'] */
const COMBO_2ND = /^(?:[aá]cido\s+)?(clavul[aá]nico|tazobact\w*|sulbact\w*|trimetoprim\w*|paracetamol|code[ií]na|tramadol|hidroclorotiazida|clortalidona|amlodipino|ezetimiba|salmeterol|formoterol|vilanterol|levodopa|carbidopa|avibactam|cilastatina|naloxona|fluticasona|budesonida|indacaterol|olodaterol|glicopirronio)$/i;
function comboSplit(name) {
  const n = String(name || '').replace(/\(.*?\)/g, ' ').replace(/\s+/g, ' ').trim();
  let parts = n.split(/\s*[/+]\s*/);
  if (parts.length < 2) {
    const m = /^(.{4,}?)(?:\s*-\s*|\s+y\s+|\s+con\s+|\s+)((?:[aá]cido\s+)?\S{4,})$/i.exec(n);
    if (m && COMBO_2ND.test(m[2].trim())) parts = [m[1], m[2]];
  }
  return parts.map((x) => x.trim()).filter(Boolean);
}
export function ftTerm(name) {
  let n = String(name || '').replace(/\(.*?\)/g, ' ').replace(FORMW, ' ').replace(/\s+/g, ' ').trim();
  const k = norm(name);
  // v2.87.0: palabras enteras («fluor» no es «fluoresceína»)
  for (const [a, b] of SYN) if (new RegExp(`(^|[^a-z])${a}($|[^a-z])`).test(k)) return b;
  return comboSplit(n)[0] || n;
}

// Vías de CIMA que encajan con cada grupo de presentaciones (presGroup de drugbody.js)
const VIA_OF = [
  [/^oral|sublingual/i, /oral|bucal|sublingual|bucofar/i],
  [/inyect|^iv|^im\b|^sc\b|infiltr|intraart|intraven|intramus|subcut/i, /intraven|intramus|subcut|parenter|perfusi|infiltr|intraarticular|epidural|intrad/i],
  [/inhalad|nebuliz/i, /inhala|pulmonar/i],
  [/nasal/i, /nasal/i],
  [/t[oó]pic/i, /cut[aá]nea|t[oó]pic|transd/i],
  [/oft/i, /oft[aá]lm/i],
  [/[oó]tic/i, /[oó]tica|auricul/i],
  [/rectal/i, /rectal/i],
  [/vaginal/i, /vaginal/i],
  [/transd/i, /transd|cut[aá]nea/i]
];
const viaRe = (group) => VIA_OF.find(([g]) => g.test(group || ''))?.[1] || null;

/** ¿Lleva un solo principio activo y es el buscado? (CIMA: vtm = sustancia; combinaciones «A y B») */
/** v2.47.0: componentes de una combinación («Amoxicilina/ácido clavulánico» → amoxicilina, clavulanico; cotrimoxazol → sulfametoxazol, trimetoprima) */
export function comboParts(name) {
  const k = norm(name);
  if (/cotrimoxazol/.test(k)) return ['sulfametoxazol', 'trimetoprima'];
  const parts = comboSplit(name).map((x) => norm(x).replace(/\b(acido|de|sodico|potasico)\b/g, ' ').trim()).filter(Boolean);
  return parts.length > 1 ? parts.map((p) => p.split(/\s+/).sort((a, b) => b.length - a.length)[0]) : [];
}
// v2.87.0: con el nombre de la ficha, la misma regla que las presentaciones (drugcanon.js: sameActive). Sin nombre, la antigua.
function single(m, term, combo = [], name = '') {
  const v = norm(m?.vtm?.nombre || '');
  if (name) return isActiveOf(name, m);
  if (!v) return false;
  if (combo.length > 1) { // combinación: el medicamento tiene que llevar todos sus componentes (y ninguno más)
    const n = v.split(/\s*(?:,|\by\b|\+|\/)\s*/).filter(Boolean).length;
    return n === combo.length && combo.every((w) => new RegExp(`(^|[^a-z])${w.slice(0, 7)}`).test(v));
  }
  if (/\by\b|,|\+/.test(v)) return false;
  const words = norm(term).split(/\s+/).filter((w) => w.length > 2);
  return words.every((w) => new RegExp(`(^|[^a-z])${w}[a-z]{0,2}($|[^a-z])`).test(v));
}
const ftDoc = (m) => (Array.isArray(m?.docs) ? m.docs.find((x) => x && x.tipo === 1 && (x.urlHtml || x.url)) : null);

/** «CELECOXIB CINFA 200 MG CAPSULAS DURAS EFG» → «Celecoxib Cinfa 200 mg capsulas duras EFG» */
export function prettyName(n) {
  return String(n || '').toLowerCase().replace(/\befg\b/g, 'EFG').replace(/(^|[\s(/-])([a-záéíóúñü])/g, (m, p1, c, i) => {
    const before = String(n || '').toLowerCase().slice(0, i);
    return /\d/.test(before) ? m : p1 + c.toUpperCase(); // en mayúscula solo el nombre, no la forma («cápsulas duras»)
  }).trim();
}
/**
 * Elige el medicamento cuya ficha técnica se enlaza (v2.31.0: que se reconozca): comercializado, de un solo principio
 * activo (el buscado), con ficha técnica y registro español; primero de la vía de la primera presentación de la ficha;
 * dentro, uno de los nombres comerciales de la ficha (p. ej. Celebrex), si no uno que se llame como el principio activo
 * («Celecoxib Cinfa…»), y si no el de referencia (no genérico). Nunca un nombre de fantasía de un genérico si hay otro.
 * → { nregistro, nombre, url, pdf } | null
 */
export function pickFt(results, { term, groups = [], brands = [], pres = '', name = '' } = {}) {
  const cands = (results || []).filter((m) => m && m.comerc !== false && /^\d+$/.test(String(m.nregistro || '')) && ftDoc(m) && single(m, term, comboParts(name), name));
  if (!cands.length) return null;
  const vias = (m) => (m.viasAdministracion || []).map((v) => v?.nombre || '').join(' ');
  const t = norm(term);
  const bks = brands.map((b) => norm(b)).filter((b) => b.length > 2);
  const score = (m) => {
    let s = 0;
    groups.forEach((g, i) => { const re = viaRe(g); if (re && re.test(vias(m))) s = Math.max(s, 100 - i * 20); });
    const nm = norm(m.nombre || '');
    // v2.46.0: la principal es la del principio activo («Ibuprofeno Cinfa 600 mg…»), no la de una marca («Dalsy»)
    const n1 = norm(name).split(/\s+/)[0] || '';
    if ((t && nm.startsWith(t)) || (n1.length > 3 && nm.startsWith(n1))) s += 16;
    else if (bks.some((b) => nm.startsWith(b))) s += 12;
    else if (!m.generico) s += 4;
    if (pres) { // la de la primera presentación de la ficha (misma forma y dosis)
      const f = famOf(pres), st = strengthOf(pres), mt = `${m.nombre || ''} ${m.formaFarmaceuticaSimplificada?.nombre || ''}`;
      if (f && famOf(mt) === f) s += 3;
      if (st && sameStrength(st, strengthOf(m.nombre) || strengthOf(m.dosis))) s += 2;
    }
    if (/\b(cinfa|normon|kern|stada|teva|sandoz|viatris|mylan|aurovitas|ratiopharm)\b/.test(nm)) s += 1;
    return s;
  };
  const best = [...cands].sort((a, b) => score(b) - score(a) || String(a.nombre).localeCompare(String(b.nombre), 'es'))[0];
  const doc = ftDoc(best);
  return { nregistro: String(best.nregistro || ''), nombre: prettyName(best.nombre), url: doc.urlHtml || doc.url, pdf: doc.url || '' };
}

export const firstPres = (d) => { const p = (d?.presentations || [])[0]; return typeof p === 'string' ? p : p?.text || ''; };
export const FT_TITLE = 'Ficha técnica (CIMA)';
/** Recurso «Ficha técnica (CIMA)» para guardar en la ficha */
export function ftResource(pick, newId) {
  return { id: newId(), title: FT_TITLE, url: pick.url, kind: 'ft', note: pick.nombre.slice(0, 300), year: '', createdAt: Date.now() };
}
/** ¿La añadió la app (se puede volver a buscar)? */
export const isAutoFt = (r) => !!r && r.kind === 'ft' && r.title === FT_TITLE && /cima\.aemps\.es/.test(r.url || '');
export const ftOf = (d) => (Array.isArray(d?.resources) ? d.resources.filter((r) => r && r.kind === 'ft' && (r.url || r.fileId)) : []);
export const hasFt = (d) => ftOf(d).length > 0;

/** Medicamentos comercializados de un principio activo en CIMA (red; lanza si no hay conexión). Hasta 4 páginas. */
async function fetchTerm(term, fetchFn, field = 'practiv1') {
  const all = [];
  for (let page = 1; page <= 4; page++) {
    const r = await fetchFn(`${CIMA_API}?${new URLSearchParams({ [field]: term, comerc: 1, pagina: page })}`);
    if (!r.ok) throw new Error(`CIMA respondió ${r.status}`);
    const j = await r.json();
    const res = j.resultados || [];
    all.push(...res);
    if (!res.length || all.length >= (j.totalFilas || 0) || res.length < 25) break;
  }
  return all;
}
/**
 * Medicamentos comercializados de CIMA de un principio activo. v2.87.0: con `name` (nombre de la ficha), si la búsqueda no
 * trae ninguno de ese principio activo prueba otras formas de escribirlo («flumazenilo» → «flumazenil», «isoniacida» →
 * «isoniazida», «Cloruro potásico» → «potasio», «Polietilenglicol (macrogol)» → «macrogol») y, al final, por el nombre del
 * medicamento («Ringer lactato»).
 */
export async function fetchCima(term, fetchFn = fetch, { name = '' } = {}) {
  const first = await fetchTerm(term, fetchFn);
  const hit = (list) => list.some((m) => isActiveOf(name, m));
  if (!name || hit(first)) return first;
  const tried = new Set([norm(term)]);
  for (const t of altTerms(name)) {
    if (tried.has(norm(t))) continue;
    tried.add(norm(t));
    const r = await fetchTerm(t, fetchFn).catch(() => []);
    if (hit(r)) return r;
  }
  const clean = norm(name).replace(/\(.*?\)/g, ' ').replace(/\s+/g, ' ').trim();
  for (const t of [clean, clean.split(' ')[0]]) {
    if (t.length < 4) continue;
    const r = await fetchTerm(t, fetchFn, 'nombre').catch(() => []);
    if (hit(r)) return r;
  }
  return first;
}
/** Busca en CIMA (red) → pickFt | null */
export async function findFt(name, groups = [], fetchFn = fetch, brands = []) {
  const term = ftTerm(name);
  if (!term) return null;
  return pickFt(await fetchCima(term, fetchFn, { name }), { term, groups, brands, name });
}
/**
 * v2.32.0: todo de una vez → { main: pickFt, pres: [{p, n, name, url, pr}] } (una ficha técnica por presentación).
 * presBrands(p) = marcas de esa presentación en la ficha.
 */
export async function findFtAll(d, groups = [], fetchFn = fetch, presBrands = () => []) {
  const term = ftTerm(d.name);
  if (!term) return { main: null, pres: [] };
  const all = await fetchCima(term, fetchFn, { name: d.name });
  return { main: pickFt(all, { term, groups, brands: d.brands || [], pres: firstPres(d), name: d.name }), pres: matchPresFt(all, d, term, presBrands), dates: ftDates(all), all };
}

/** v2.47.0: fichas técnicas de presentaciones pediátricas (suspensión, solución oral, gotas, supositorios, «pediátrico»…),
 * de formas distintas, para leer su posología de niños. → [medicamento de CIMA] */
export const PED_FORM = /pediatric|infantil|ninos|lactantes|junior|suspension|solucion oral|jarabe|gotas|supositorio|granulado|polvo para suspension|sobres?/;
export function pedDocs(results, term, n = 3, name = '') {
  const out = [], forms = new Set();
  const list = (results || []).filter((m) => m && m.comerc !== false && /^\d+$/.test(String(m.nregistro || '')) && single(m, term, comboParts(name), name) && ftDoc(m));
  const t = norm(term);
  const score = (m) => { const nm = norm(m.nombre); return (/pediatric|infantil|ninos|lactantes|junior/.test(nm) ? 4 : 0) + (t && nm.startsWith(t) ? 2 : 0) + (m.generico ? 0 : 1); };
  for (const m of list.filter((x) => PED_FORM.test(norm(`${x.nombre} ${x.formaFarmaceutica?.nombre || ''}`))).sort((a, b) => score(b) - score(a))) {
    const f = norm(m.formaFarmaceuticaSimplificada?.nombre || m.formaFarmaceutica?.nombre || '');
    if (forms.has(f)) continue;
    forms.add(f); out.push(m);
    if (out.length >= n) break;
  }
  return out;
}

// ---------- v2.38.0: fecha de cada ficha técnica y comprobación periódica ----------
/** Fecha de la última revisión de la ficha técnica de cada medicamento → { nregistro: ms } (de los resultados de CIMA) */
export function ftDates(results) {
  const out = {};
  for (const m of results || []) {
    const n = String(m?.nregistro || '');
    const f = Number(ftDoc(m)?.fecha) || 0;
    if (/^\d+$/.test(n) && m.comerc !== false) out[n] = f;
  }
  return out;
}
/** Cada cuánto se comprueba sola (al abrir la ficha) */
export const FT_CHECK_MS = 30 * 864e5;
/** ¿Toca comprobar? */
export const FT_INFO_V = 12; // v2.112.0: presentaciones casadas por forma, no solo por vía · // v2.111.0: bucodispersable, efervescente, masticable, liberación prolongada… con la ficha técnica de su misma forma · // v2.92.7: cápsulas con la ficha técnica de unas cápsulas, no de comprimidos · // v2.92.0: saber qué marcas son genéricos · // v2.91.0: genéricos con nombre propio como marcas · v2.87.0: comprobar otra vez todas (insulinas, sueros, pomadas oftálmicas, nombres de CIMA distintos)
export const ftCheckDue = (d, now = Date.now()) => !d?.ftInfo?.chk || (d.ftInfo.v || 0) < FT_INFO_V || now - d.ftInfo.chk > FT_CHECK_MS;
/**
 * Compara lo guardado con lo nuevo: { renewed: [n con fecha más nueva], gone: [n que ya no están comercializados] }.
 * ns = nº de registro que enseña la ficha; prev = fechas guardadas; dates = fechas nuevas de CIMA.
 */
export function ftDiff(ns, prev = {}, dates = {}) {
  const renewed = [], gone = [];
  for (const n of new Set(ns.filter(Boolean))) {
    if (!(n in dates)) { gone.push(n); continue; }
    if (prev[n] && dates[n] > prev[n]) renewed.push(n);
  }
  return { renewed, gone };
}
/** Saneado de ftInfo (copia de seguridad) */
export function cleanFtInfo(v) {
  if (!v || typeof v !== 'object') return null;
  const dates = {};
  for (const [k, x] of Object.entries(v.dates || {}).slice(0, 80)) if (/^\d+$/.test(k) && Number.isFinite(+x)) dates[k] = +x;
  return { chk: Number(v.chk) || 0, ...(Number(v.v) ? { v: Number(v.v) } : {}), dates, gone: (Array.isArray(v.gone) ? v.gone : []).filter((x) => /^\d+$/.test(String(x))).map(String).slice(0, 80) };
}
/** Olvida los apartados guardados en memoria de un medicamento (tras una ficha técnica nueva) */
export function ftForget(n) { for (const k of [...secCache.keys()]) if (k.startsWith(`${n}|`)) secCache.delete(k); }

// ---------- Una ficha técnica por presentación (v2.32.0) ----------
// Familia de la forma farmacéutica (texto de la presentación o nombre/forma del medicamento de CIMA)
const FAMS = [
  ['patch', /parche|transderm/], ['eye', /colirio|oftalm|ocular/], ['ear', /otic|[oó]tic|gotas [oó]ticas/], ['nasal', /nasal/],
  ['gas', /gas medicinal|gas comprimido|criogenic|gas para inhal/], // v2.87.0
  ['inh', /inhala|aerosol|turbuhaler|accuhaler|ellipta|respimat|nexthaler|breezhaler|nebuliz|polvo para inhal/],
  ['enteral', /gastroenter|intestinal/],
  ['solid', /liofilizado oral|bucodispers/], // v2.87.0: no es «oral» líquido
  ['inj', /inyect|perfusi|\bamp\b|ampolla(?! bebible)|vial|jeringa|\bjer\b|pluma|autoinyector|cartucho|penfill|bolsa|concentrado para (?!solucion oral)/],
  ['supp', /supositorio|\bsup\b/], ['enema', /enema|rectal/], ['vag', /vaginal|[oó]vulo/],
  ['top', /crema|pomada|\bgel\b|locion|loci[oó]n|cut[aá]nea|champ|espuma|ung[uü]ento|emuls/],
  ['sachet', /sobre|granulad|polvo oral|polvo efervescente/], // v2.51.0: «polvo para suspensión oral» (frasco) es líquido
  ['liq', /soluci[oó]n oral|suspensi[oó]n oral|\bsusp\b|jarabe|gotas orales|\bgotas\b|sol\.? oral|bebible|soluci[oó]n|\boral\b/],
  ['solid', /comprim|\bcomp\b|c[aá]psul|\bcaps?\b|c[aá]ps\b|gragea|liotab|bucodispers|masticable|\bcpr\b/]
];
export function famOf(text) {
  const t = norm(String(text || '')); // v2.87.0: sin tildes («pomada oftálmica» = «oftalmica»)
  for (const [k, re] of FAMS) if (re.test(t)) return k;
  return '';
}
const UNIT_MG = { g: 1000, mg: 1, mcg: 0.001, 'µg': 0.001, 'μg': 0.001, microgramos: 0.001, ui: 1, meq: 1, mmol: 1 };
/** Dosis de un texto: «15 mg/3 ml» → {amt 15, perMl 5}; «200 mg» → {amt 200}; «2 %» → {perMl 20}; «1 g/100 ml» → {perMl 10} */
export function strengthOf(text) {
  let t = String(text || '').toLowerCase().replace(/(\d)\.(?=\d{3}(?!\d))/g, '$1').replace(/,/g, '.'); // v2.87.0: 1.200.000
  const mg = /\((\d+(?:\.\d+)?)\s*mg\)\s*\/\s*(\d+(?:\.\d+)?)\s*ml/.exec(t); // «10.000 UI (100 MG)/1 ML» = 100 mg/1 ml
  if (mg) t = `${mg[1]} mg/${mg[2]} ml`;
  t = t.replace(/(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)\s*(mg|mcg|g)\b/, '$1 $3/$2 $3'); // combinación «100/12,5 mg» → 100 mg
  const m = /(\d+(?:\.\d+)?)\s*(mg|g|mcg|µg|μg|microgramos|ui|meq|mmol|unidades|u|iu)\b(?:\s*\/\s*(\d+(?:\.\d+)?)?\s*(?:ml|g)\b)?/.exec(t.replace(/u\.i\.?/g, 'ui')); // v2.51.0: mg/g (pomadas) = mg/ml
  if (m) {
    const amt = Number(m[1]) * (UNIT_MG[m[2]] || 1);
    const vol = m[3] ? Number(m[3]) : (/\/\s*(?:ml|g)\b/.test(m[0]) ? 1 : 0);
    return { amt: vol ? (m[3] ? amt : null) : amt, perMl: vol ? amt / vol : null, unit: /^(ui|unidades|u|iu)$/.test(m[2]) ? 'ui' : /meq|mmol/.test(m[2]) ? m[2] : 'mg' };
  }
  const pc = /(\d+(?:\.\d+)?)\s*%/.exec(t);
  if (pc) return { amt: null, perMl: Number(pc[1]) * 10, unit: 'mg' };
  return null;
}
const near = (a, b) => a > 0 && b > 0 && Math.abs(a - b) <= Math.max(a, b) * 0.02;
function sameStrength(a, b) {
  if (!a || !b) return false;
  if (a.perMl && b.perMl) return near(a.perMl, b.perMl) && (!a.amt || !b.amt || near(a.amt, b.amt) || true);
  if (a.amt && b.amt) return near(a.amt, b.amt);
  return false;
}
/**
 * Para cada presentación de la ficha, el medicamento de CIMA que mejor le corresponde: misma forma y misma dosis; dentro,
 * la marca de esa presentación, una marca de la ficha, uno que se llame como el principio activo o el de referencia.
 * → [{ p, n, name, url, pr }] (solo las que encuentran pareja)
 */
const LIQ = new Set(['sachet', 'liq']);
// v2.92.7: dentro de «sólido oral», cápsula ≠ comprimido (cada uno su medicamento y su ficha técnica)
// v2.111.0: bucodispersable, efervescente, masticable, liberación prolongada, sublingual, dispersable, vaginal = otra presentación
export function presVariant(t) {
  const x = norm(t);
  if (/pelicula/.test(x)) return 'film'; // v2.116.0
  if (/para chupar|chupar|pirul/.test(x)) return 'chupar'; // v2.116.0: Actiq ≠ comprimido bucal ≠ comprimido
  if (/bucodisp|orodisp|en la boca|liotab|\bflas\b|liofilizado oral|\bodt\b/.test(x)) return 'buco';
  if (/eferv/.test(x)) return 'eferv';
  if (/mastic/.test(x)) return 'mastic';
  if (/prolongad|retard|lib\.? ?mod|modificad|retardad|\blp\b|\bxl\b/.test(x)) return 'lp';
  if (/sublingual|\bsl\b/.test(x)) return 'sl';
  if (/\bbucal(es)?\b/.test(x)) return 'bucal'; // v2.116.0: Effentora
  if (/vaginal/.test(x)) return 'vag';
  if (/dispers|soluble/.test(x)) return 'disp';
  return '';
}
const solidKind = (t) => { const x = norm(t), c = /c[aá]psul|\bcaps?\b/.test(x), k = /comprim|\bcomp\b|\bcpr\b|gragea/.test(x); return c === k ? '' : c ? 'caps' : 'comp'; };
function presCands(results, d, term) {
  return (results || []).filter((m) => m && m.comerc !== false && /^\d+$/.test(String(m.nregistro || '')) && ftDoc(m) && single(m, term, comboParts(d?.name), d?.name || ''));
}
/** v2.93.0: ¿el medicamento m es esta presentación (misma forma y dosis)? → puntuación (≥ 50) o -1 */
function presFit(m, pt, d, term, pb = [], ctx = null) {
  const t = norm(term);
  const bks = ctx?.bks || (d?.brands || []).map(norm).filter((b) => b.length > 2);
  const fav = ctx?.fav || (d?.brandFav || []).map(norm).filter((b) => b.length > 2);
  const fam = famOf(pt), st = strengthOf(pt);
  const mtxt = `${m.nombre || ''} ${m.formaFarmaceuticaSimplificada?.nombre || ''} ${m.formaFarmaceutica?.nombre || ''}`;
  const mf = famOf(mtxt);
  const both = /oral/i.test(mtxt) && /inyect/i.test(mtxt); // «Konakion solución oral/solución inyectable»
  const famOk = !fam || !mf || mf === fam || (LIQ.has(fam) && LIQ.has(mf)) || (both && ['liq', 'inj'].includes(fam)); // v2.51.0: sobre ↔ suspensión oral
  if (!famOk) return -1;
  if (fam === 'solid') { const a = solidKind(pt), b = solidKind(mtxt); if (a && b && a !== b) return -1; } // v2.92.7
  if (fam === 'solid' && presVariant(pt) !== presVariant(`${m.nombre || ''} ${m.formaFarmaceutica?.nombre || m.formaFarmaceuticaSimplificada?.nombre || ''}`)) return -1; // v2.111.0: comp. ≠ comp. bucodispersable
  const ms = strengthOf(m.nombre) || strengthOf(m.dosis);
  const sm = sameStrength(st, ms);
  if (st && ms && !sm) return -1;
  const nm = norm(m.nombre || '');
  // v2.51.0: sin forma en el texto («Dalsy 20 mg/ml») vale con la misma dosis (por ml = líquido oral)
  let s = (fam && mf && famOk ? (mf === fam || both ? 50 : 46) : !fam && sm && (!st?.perMl || mf === 'liq') ? 50 : 0) + (sm ? 40 : 0);
  const n1 = norm(d?.name || '').split(/\s+/)[0] || '';
  if (fav.some((b) => nm === b || nm.startsWith(`${b} `))) s += 45; // v2.94.0: marca o laboratorio favorito (de esta forma y dosis) // v2.64.0: tu marca favorita de esta presentación, primero
  else if ((t && nm.startsWith(t)) || (n1.length > 3 && nm.startsWith(n1))) s += 35; // v2.46.0: también por presentación, primero la del principio activo
  else if (pb.some((b) => nm.startsWith(b))) s += 30;
  else if (bks.some((b) => nm.startsWith(b))) s += 12;
  else if (!m.generico) s += 4;
  return s < 50 ? -1 : s; // al menos la misma forma
}
const ftItem = (m) => {
  const doc = ftDoc(m);
  const pro = Array.isArray(m.docs) ? m.docs.find((x) => x && x.tipo === 2 && (x.urlHtml || x.url)) : null;
  return { n: String(m.nregistro), name: prettyName(m.nombre), url: doc.urlHtml || doc.url, pr: pro ? (pro.urlHtml || pro.url) : '' };
};
export function matchPresFt(results, d, term = ftTerm(d?.name), presBrands = () => []) {
  const cands = presCands(results, d, term);
  const ctx = { bks: (d?.brands || []).map(norm).filter((b) => b.length > 2), fav: (d?.brandFav || []).map(norm).filter((b) => b.length > 2) };
  const out = [];
  for (const p of d?.presentations || []) {
    const pt = typeof p === 'string' ? p : p?.text || '';
    const pb = (presBrands(pt) || []).map(norm).filter((b) => b.length > 2);
    let best = null, bs = -1;
    for (const m of cands) {
      const s = presFit(m, pt, d, term, pb, ctx);
      if (s < 0) continue;
      if (s > bs || (s === bs && String(m.nombre).localeCompare(String(best.nombre), 'es') < 0)) { best = m; bs = s; }
    }
    if (best) out.push({ p: pt, ...ftItem(best) });
  }
  return out;
}
/**
 * v2.93.0: todos los medicamentos comercializados de CIMA que son esta presentación (misma forma y dosis), cada uno con su
 * ficha técnica: [{n, name, url, pr, gen, lab, date}] — primero el original, luego por nombre.
 */
export function presMeds(results, d, pt, term = ftTerm(d?.name)) {
  const docDate = (m) => { const x = Array.isArray(m.docs) ? m.docs.find((y) => y && y.tipo === 1) : null; return Number(x?.fecha) || 0; };
  const seen = new Set();
  return presCands(results, d, term).filter((m) => presFit(m, pt, d, term) >= 0)
    .map((m) => ({ ...ftItem(m), gen: !!m.generico, lab: String(m.labcomercializador || m.labtitular || ''), date: docDate(m) }))
    .filter((x) => { const k = norm(x.name); return seen.has(k) ? false : (seen.add(k), true); })
    .sort((a, b) => (a.gen - b.gen) || a.name.localeCompare(b.name, 'es'));
}
/** v2.93.0: medicamentos de CIMA de una marca (el nombre empieza por ella), con las mismas reglas de principio activo */
export function brandMeds(results, d, brand, term = ftTerm(d?.name)) {
  const k = norm(brand);
  if (!k) return [];
  const seen = new Set();
  return presCands(results, d, term).filter((m) => { const nm = norm(m.nombre || ''); return nm === k || nm.startsWith(`${k} `); })
    .map((m) => ({ ...ftItem(m), gen: !!m.generico, lab: String(m.labcomercializador || m.labtitular || ''), raw: m }))
    .filter((x) => (seen.has(x.name) ? false : seen.add(x.name)));
}
export { presFit };
/** Ficha técnica de una presentación (por su texto) */
export const presFtOf = (d, p) => (Array.isArray(d?.presFt) ? d.presFt.find((x) => x && x.p === p) || null : null);
/** nº de registro de un enlace de ficha técnica de CIMA */
export const nregOf = (url) => /\/(?:ft|p)\/(\d+)\//.exec(String(url || ''))?.[1] || '';
/** Saneado (copia de seguridad / restaurar) */
export function cleanPresFt(v) {
  const s = (x, n = 300) => (typeof x === 'string' ? x.slice(0, n) : '');
  const ok = (u) => (/^https:\/\/cima\.aemps\.es\//.test(u || '') ? u : '');
  return (Array.isArray(v) ? v : []).filter((x) => x && typeof x === 'object' && typeof x.p === 'string' && ok(x.url))
    .map((x) => ({ p: s(x.p), n: /^\d+$/.test(String(x.n || '')) ? String(x.n) : '', name: s(x.name), url: ok(x.url), pr: ok(x.pr) })).slice(0, 80);
}

/**
 * v2.33.0: al editar las presentaciones, sus fichas técnicas las siguen. presFt = lista guardada; ren = Map(texto antiguo →
 * nuevo); pres = presentaciones que quedan. Borrada → se quita su ficha técnica. Renombrada → la conserva solo si sigue
 * siendo la misma forma y la misma dosis (si cambió la dosis o la forma, era otro medicamento: se quita).
 */
export function syncPresFt(presFt, ren, pres) {
  const keep = new Set(pres || []);
  const out = [], seen = new Set();
  for (const x of Array.isArray(presFt) ? presFt : []) {
    let p = x.p;
    if (!keep.has(p)) {
      const np = ren?.get?.(p);
      if (!np || !keep.has(np)) continue;
      const a = strengthOf(p), b = strengthOf(np);
      const fa = famOf(p), fb = famOf(np);
      if ((a || b) && (!sameStrength(a, b) || (a.amt && b.amt && !near(a.amt, b.amt)))) continue;
      if (fa && fb && fa !== fb) continue;
      p = np;
    }
    if (seen.has(p)) continue;
    seen.add(p);
    out.push({ ...x, p });
  }
  return out;
}

// ---------- Leer apartados de la ficha técnica dentro de la app (v2.32.0) ----------
export const FT_SECTIONS = [
  ['4.1', 'Indicaciones'], ['4.2', 'Posología y administración'], ['4.3', 'Contraindicaciones'], ['4.4', 'Advertencias y precauciones'],
  ['4.5', 'Interacciones'], ['4.6', 'Embarazo y lactancia'], ['4.8', 'Reacciones adversas'], ['4.9', 'Sobredosis'],
  ['6.4', 'Conservación'], ['6.5', 'Envase'], ['6.6', 'Preparación y manipulación']
];
/** v2.33.0: icono y color de cada apartado (para las fichas de la hoja) */
export const FT_SEC_STYLE = {
  '4.1': ['stethoscope', 'blue'], '4.2': ['pill', 'green'], '4.3': ['ban', 'red'], '4.4': ['triangle-alert', 'amber'],
  '4.5': ['arrow-left-right', 'violet'], '4.6': ['baby', 'pink'], '4.8': ['activity', 'orange'], '4.9': ['siren', 'red'],
  '6.4': ['thermometer-snowflake', 'cyan'], '6.5': ['package', 'gray'], '6.6': ['syringe', 'teal']
};
const secCache = new Map();
/** HTML de un apartado de la ficha técnica (CIMA docSegmentado) → texto HTML sin sanear (sanear antes de pintar) */
export async function ftSection(nreg, sec, fetchFn = fetch, { titles = false } = {}) {
  const k = `${nreg}|${sec}${titles ? '|t' : ''}`;
  if (secCache.has(k)) return secCache.get(k);
  // v2.56.0: con tiempo máximo (en redes que se quedan colgadas) y un reintento
  const url = `https://cima.aemps.es/cima/rest/docSegmentado/contenido/1?${new URLSearchParams({ nregistro: nreg, seccion: sec })}`;
  const once = async () => {
    const ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const t = ac ? setTimeout(() => ac.abort(), 15000) : 0;
    try { return await fetchFn(url, ac ? { signal: ac.signal, credentials: 'omit', referrerPolicy: 'no-referrer' } : undefined); } finally { clearTimeout(t); }
  };
  let r;
  try { r = await once(); } catch { r = await once(); }
  if (!r.ok) throw new Error(`CIMA respondió ${r.status}`);
  const j = await r.json();
  // v2.41.0: con `titles`, cada subapartado (4.2.1 Posología, 4.2.2 Forma de administración…) lleva su título delante
  const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const html = (Array.isArray(j) ? j : [j]).map((x) => (titles && x?.seccion && x.seccion !== sec && x.titulo
    ? `<h3 title="seg:${esc(x.seccion)}">${esc(x.titulo)}</h3>` : '') + (x?.contenido || '')).join('');
  secCache.set(k, html);
  return html;
}

// ---------- v2.36.0: lectura de los apartados más clara (sin DOM: se prueba con node) ----------
const NUM = String.raw`\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:[.,]\d+)?`;
const UNIT = String.raw`(?:mg|g|µg|μg|mcg|microgramos?|miligramos?|gramos?|ng|ml|mL|l|UI|U|unidades|mmol|mEq|gotas|comprimidos?|cápsulas?|sobres?|ampollas?|viales?|inhalaci(?:ón|ones)|pulsaci(?:ón|ones)|puffs?)`;
const PER = String.raw`(?:\s*\/\s*(?:kg|m2|m²|día|dia|24\s*h|h|hora|min|minuto|ml|mL|dosis|toma|semana))*`;
const DOSE = String.raw`(?:${NUM})(?:\s*(?:-|–|a|y)\s*(?:${NUM}))?\s*${UNIT}${PER}(?![\wáéíóú])`;
const FREQ = String.raw`cada\s+(?:${NUM})(?:\s*(?:-|–|a|ó|o)\s*(?:${NUM}))?\s*(?:horas?|h|días?|semanas?|meses|minutos?|min)\b|(?:una|dos|tres|cuatro|\d)\s+(?:veces|vez)\s+(?:al|por|a la)\s+(?:día|semana)`;
const WARN = String.raw`contraindicad[oa]s?|no se recomienda|no se deben?(?![a-záéíóúñ])|no debe(?:n|ría)?\s+(?:utilizarse|usarse|administrarse|utilizar|usar|administrar|exceder|superar|sobrepasar)|dosis máxima(?: diaria)?|no exceder|sin superar|riesgo de muerte|potencialmente mortal|mortal(?:es)?`;
const REF = String.raw`secci(?:ón|ones)\s+(\d\.\d{1,2})`;
// v2.42.0: efectos graves (solo en contraindicaciones, advertencias, interacciones, reacciones adversas y sobredosis)
const SEV = String.raw`(?:reacci(?:ón|ones) anafil[aá]ctic[ao]s?|anafilaxia|shock(?: anafil[aá]ctico)?|s[ií]ndrome de stevens[- ]johnson|necr[oó]lisis epid[eé]rmica t[oó]xica|dress|agranulocitosis|aplasia medular|anemia apl[aá]sica|pancitopenia|hepatitis fulminante|fallo hep[aá]tico|insuficiencia hep[aá]tica aguda|parada cardiaca|paro card[ií]aco|parada cardiorrespiratoria|arritmias? ventriculares?|fibrilaci[oó]n ventricular|torsades? de pointes|prolongaci[oó]n del (?:intervalo )?qtc?|depresi[oó]n respiratoria|paro respiratorio|apnea|convulsi(?:ón|ones)|crisis convulsivas?|hemorragias? (?:grave|graves|digestivas?|gastrointestinal(?:es)?|intracraneal(?:es)?|cerebral(?:es)?)|perforaci[oó]n(?: gastrointestinal)?|s[ií]ndrome serotonin[eé]rgico|s[ií]ndrome neurol[eé]ptico maligno|hipertermia maligna|angioedema|edema de glotis|broncoespasmo|rabdomi[oó]lisis|coma|ideaci[oó]n suicida|suicidio|muerte s[uú]bita|infarto (?:agudo )?de miocardio|ictus|accidente cerebrovascular|embolia pulmonar|tromboembolismo(?: venoso)?|hiperpotasemia grave|hipoglucemia grave|metahemoglobinemia)`;
const TOK = new RegExp(`(${DOSE})|(${FREQ})|(${WARN})|(${REF})`, 'gi');
const TOK_SEV = new RegExp(`(${DOSE})|(${FREQ})|(${WARN})|(${REF})|(?<![\\wáéíóúñ])(${SEV})(?![\\wáéíóúñ])`, 'gi');
/** Trozos de un texto de la ficha técnica: dosis y frecuencias (dose), avisos (warn) y «sección 4.4» (ref, con sec) */
export function ftTokens(text, { sev = false } = {}) {
  const out = [];
  let last = 0;
  for (const m of String(text || '').matchAll(sev ? TOK_SEV : TOK)) {
    if (m.index > last) out.push({ t: text.slice(last, m.index) });
    const k = m[1] || m[2] ? 'dose' : m[3] ? 'warn' : m[4] ? 'ref' : 'sev';
    out.push(k === 'ref' ? { t: m[0], k, sec: m[5] } : { t: m[0], k });
    last = m.index + m[0].length;
  }
  if (last < String(text || '').length) out.push({ t: text.slice(last) });
  return out.length ? out : [{ t: String(text || '') }];
}
/** v2.42.0: frecuencia de una reacción adversa → clase de color (muy frecuente … no conocida) */
export function ftFreqTone(text) {
  const t = String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (/muy frecuente/.test(t)) return 'f1';
  if (/poco frecuente/.test(t)) return 'f3';
  if (/frecuente/.test(t)) return 'f2';
  if (/muy rara/.test(t)) return 'f5';
  if (/rara/.test(t)) return 'f4';
  if (/no conocida|desconocida/.test(t)) return 'f6';
  return '';
}
/** Tipo de un subtítulo de la ficha técnica («Población pediátrica», «Insuficiencia renal»…) → tono de color */
export function ftLabelTone(text) {
  const s = String(text || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  if (/pediatr|nin[oa]s|lactante|neonat|recien nacid|adolesc|menores de/.test(s)) return 'pink';
  if (/insuficiencia|renal|hepatic|edad avanzada|ancian|mayores de 6|geriatr|dialisis/.test(s)) return 'amber';
  if (/adult/.test(s)) return 'blue';
  if (/embaraz|lactancia|fertilidad/.test(s)) return 'violet';
  return '';
}

/**
 * v2.66.0: sugerencias de CIMA al escribir el nombre de un fármaco nuevo (principio activo o marca).
 * → [{name: principio activo, brands: [marcas], n: nº de medicamentos comercializados}]
 */
export async function cimaSuggest(q, fetchFn = fetch) {
  const t = String(q || '').trim();
  if (t.length < 3) return [];
  const get = async (k) => {
    try {
      const r = await fetchFn(`${CIMA_API}?${new URLSearchParams({ [k]: t, comerc: 1, pagina: 1 })}`);
      return r.ok ? (await r.json()).resultados || [] : [];
    } catch { return []; }
  };
  const [a, b] = await Promise.all([get('practiv1'), get('nombre')]);
  const map = new Map();
  const deacc = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  for (const m of [...b, ...a]) {
    const v = String(m?.vtm?.nombre || '').trim();
    if (!v) continue;
    const key = deacc(v);
    const e = map.get(key) || { name: (v.charAt(0).toUpperCase() + v.slice(1)).replace(/\s*\+\s*/g, '/'), brands: new Set(), n: 0, ids: new Set() };
    if (e.ids.has(m.nregistro)) continue;
    e.ids.add(m.nregistro); e.n++;
    const first = String(m.nombre || '').split(/\s+\d|\s+(?:comprimid|capsul|solucion|suspension|polvo|gotas|crema|pomada|gel|inyectable)/i)[0].trim();
    const fw = deacc(first.split(/\s+/)[0] || '');
    if (first && !key.startsWith(fw) && !fw.startsWith(key.split(/\s+/)[0]) && first.length < 40) e.brands.add(first.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase()));
    map.set(key, e);
  }
  const k = deacc(t);
  return [...map.values()]
    .map((e) => ({ name: e.name, brands: [...e.brands].slice(0, 12), n: e.n, s: (deacc(e.name).startsWith(k) ? 2 : 0) + ([...e.brands].some((x) => deacc(x).startsWith(k)) ? 1 : 0) }))
    .sort((x, y) => y.s - x.s || y.n - x.n).slice(0, 6).map(({ s, ...e }) => e);
}

/**
 * v2.67.0: dosis de cada componente en combinaciones («5 mcg/7,2 mcg/160 mcg inhalador», «160/4,5 mcg Turbuhaler»,
 * «875 mg/125 mg comp.»). → {parts: [{n: 'Budesonida', a: '160 µg'}], per: 'inhalación', rest: 'inhalador'} | null
 * El orden sale del nombre; si no cuadra con las dosis típicas de inhaladores (µg), se busca el que cuadre.
 */
const CUNIT = '(?:mg|µg|μg|mcg|g|ui)';
const COMBO_RE = new RegExp(`^(\\d[\\d.,]*(?:\\s*${CUNIT})?(?:\\s*\\/\\s*\\d[\\d.,]*(?:\\s*${CUNIT})?)+)(?:\\s*\\/\\s*((?:[\\d.,]+\\s*)?(?:inhalaci[oó]n|pulsaci[oó]n|dosis|ml|g)\\b))?\\s*(.*)$`, 'i');
// rango típico por toma (µg) de los componentes de inhaladores combinados
const RANGE = { formoterol: [4, 12.5], glicopirronio: [7, 63], budesonida: [80, 400], beclometasona: [50, 250], fluticasona: [40, 500],
  salmeterol: [20, 55], vilanterol: [20, 25], umeclidinio: [50, 65], indacaterol: [80, 160], tiotropio: [2, 20], olodaterol: [2, 6],
  aclidinio: [300, 400], ipratropio: [15, 25], mometasona: [60, 300] };
const toUg = (a) => { const m = /^([\d.,]+)\s*(mg|µg|μg|mcg|g|ui)$/i.exec(a); if (!m) return NaN; const v = parseFloat(m[1].replace(/\./g, '').replace(',', '.')); const u = m[2].toLowerCase(); return u === 'mg' ? v * 1000 : u === 'g' ? v * 1e6 : u === 'ui' ? NaN : v; };
const fitsAll = (names, amts) => names.every((n, i) => { const r = RANGE[norm(n).split(/\s+/).find((w) => RANGE[w]) || '']; if (!r) return true; const v = toUg(amts[i]); return !Number.isFinite(v) || (v >= r[0] && v <= r[1]); });
function perms(a) { if (a.length <= 1) return [a]; return a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map((p) => [x, ...p])); }
const shortName = (s) => { const w = String(s).replace(/^[aá]cido\s+/i, '').trim().split(/\s+/)[0] || ''; return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase(); };
export function comboDose(text, name = '') {
  const m = COMBO_RE.exec(String(text || '').trim());
  if (!m) return null;
  const raw = m[1].split(/\s*\/\s*/);
  let per0 = m[2] || '', rest0 = m[3];
  // «250 mg/62,5 mg/5 ml susp»: el último número sin unidad son los mL
  if (raw.length > 2 && !/[a-zµμ]\s*$/i.test(raw[raw.length - 1]) && /[a-zµμ]\s*$/i.test(raw[raw.length - 2]) && !per0) {
    const mm = /^(ml)\b\s*(.*)$/i.exec(rest0);
    if (mm) { per0 = `${raw.pop()} ml`; rest0 = mm[2]; }
  }
  if (raw.length < 2 || raw.length > 4) return null;
  const last = (/(mg|µg|μg|mcg|g|ui)\s*$/i.exec(raw[raw.length - 1]) || [])[1];
  if (!last) return null;
  const amts = raw.map((x) => (/[a-zµμ]\s*$/i.test(x) ? x : `${x} ${last}`).replace(/\s+/g, ' ').replace(/mcg|μg/i, 'µg').trim());
  let names = comboSplit(name);
  if (names.length !== amts.length) names = [];
  else if (!fitsAll(names, amts)) { const p = perms(names).find((q) => fitsAll(q, amts)); if (p) names = p; }
  // «/inhalación», «/pulsación», «/dosis»: en un inhalador la dosis siempre es por pulsación (no hace falta decirlo)
  const per = /inhal|pulsa|dosis/i.test(per0) ? '' : per0.replace(/\s+/g, ' ').replace(/ml$/i, 'mL').trim();
  // v2.68.0: en el orden del nombre de la ficha (el título ya dice los principios activos)
  const order = comboSplit(name);
  const parts = amts.map((a, i) => ({ n: names[i] ? shortName(names[i]) : '', a, k: names[i] ? order.indexOf(names[i]) : i }));
  if (names.length) parts.sort((x, y) => x.k - y.k);
  const units = [...new Set(parts.map((q) => q.a.split(' ')[1]))];
  const label = units.length === 1 ? `${parts.map((q) => q.a.split(' ')[0]).join('/')} ${units[0]}` : parts.map((q) => q.a).join('/');
  return { parts: parts.map(({ k, ...q }) => q), label: per ? `${label}/${per}` : label, per, rest: rest0.trim() };
}
