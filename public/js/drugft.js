// Ficha técnica de CIMA (AEMPS) para cada fármaco (v2.30.0). Sin DOM ni Firebase: se prueba con node
// (tools/tests/drugft.test.mjs). La app consulta la API REST pública de CIMA desde el navegador (admite CORS):
// https://cima.aemps.es/cima/rest/medicamentos?practiv1=…&comerc=1 y guarda el enlace a la ficha técnica en HTML
// como un recurso más de la ficha (kind 'ft'), igual que si se hubiera añadido a mano.
import { norm } from './util.js';

export const CIMA_API = 'https://cima.aemps.es/cima/rest/medicamentos';
export const CIMA_HOME = 'https://cima.aemps.es/cima/publico/home.html';

// Fichas que agrupan varios productos (no tienen un principio activo): no se buscan
export const FT_SKIP = /tópic|ocular|nasal|ótico|vacuna|sueros? de|fórmulas|probiótic|cámaras|miscelánea|antiacne|antiverrug|antihemorr|inmunomodul|pediculic|lágrimas|higiene|epitelizant|ciclopléj|desimpact|descongest|aine ocular|penicilinas \(|antiveneno|suero antiofídico/i;
// Nombre en la ficha → principio activo en CIMA (lo mismo que tools/cima/fetch.py)
const SYN = [
  ['cotrimoxazol', 'sulfametoxazol'], ['noradrenalina', 'norepinefrina'], ['adrenalina', 'epinefrina'], ['hidroxicina', 'hidroxizina'],
  ['valproato', 'valproico'], ['n-acetilciste', 'acetilcisteina'], ['carbon activado', 'carbon'], ['oxigeno', 'oxigeno'], ['enema de fosfatos', 'fosfato'],
  ['acido acetilsalicilico', 'acetilsalicilico'], ['bromuro de ipratropio', 'ipratropio'], ['cloruro sodico', 'sodio cloruro'], ['cloruro potasico', 'potasio cloruro'],
  ['sulfato ferroso', 'ferroso sulfato'], ['gluconato calcico', 'calcio gluconato'], ['bicarbonato sodico', 'sodio bicarbonato'], ['sulfato de magnesio', 'magnesio sulfato'],
  ['yoduro potasico', 'potasio yoduro'], ['succinilcolina', 'suxametonio'], ['mononitrato de isosorbida', 'isosorbida'],
  ['penicilina g benzatina', 'bencilpenicilina'], ['hierro carboximaltosa', 'carboximaltosa'], ['acido tranexamico', 'tranexamico'], ['acido alendronico', 'alendronico'],
  ['complejo protrombinico', 'protrombinico'], ['peroxido de benzoilo', 'benzoilo'], ['insulina regular', 'insulina humana'], ['insulina nph', 'insulina humana'],
  ['fluor', 'fluoruro de sodio'], ['vitamina d3', 'colecalciferol'], ['sales de magnesio', 'magnesio'], ['parafina liquida', 'parafina'], ['hierro', 'ferroso']
];
const FORMW = /\b(colirio|retard|transd[eé]rmic[oa]|rectal|oral|pomada oft[aá]lmica|nasal|t[oó]pic[oa]|inhalad[oa]|nebulizad[oa]|\d+([.,]\d+)?\s*%|\d+\s*m)\b/gi;

/** ¿Se puede buscar este fármaco en CIMA? (no las fichas que agrupan productos ni las combinaciones raras) */
export const ftSearchable = (name) => !!String(name || '').trim() && !FT_SKIP.test(name);

/** Término de búsqueda (principio activo) a partir del nombre de la ficha */
export function ftTerm(name) {
  let n = String(name || '').replace(/\(.*?\)/g, ' ').replace(FORMW, ' ').replace(/\s+/g, ' ').trim();
  const k = norm(name);
  for (const [a, b] of SYN) if (k.includes(a)) return b;
  return n.split(/\s*[/+]\s*/)[0].trim();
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
function single(m, term) {
  const v = norm(m?.vtm?.nombre || '');
  if (!v) return false;
  if (/\by\b|,|\+/.test(v)) return false;
  const words = norm(term).split(/\s+/).filter((w) => w.length > 2);
  return words.every((w) => v.includes(w));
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
export function pickFt(results, { term, groups = [], brands = [] } = {}) {
  const cands = (results || []).filter((m) => m && m.comerc !== false && /^\d+$/.test(String(m.nregistro || '')) && ftDoc(m) && single(m, term));
  if (!cands.length) return null;
  const vias = (m) => (m.viasAdministracion || []).map((v) => v?.nombre || '').join(' ');
  const t = norm(term);
  const bks = brands.map((b) => norm(b)).filter((b) => b.length > 2);
  const score = (m) => {
    let s = 0;
    groups.forEach((g, i) => { const re = viaRe(g); if (re && re.test(vias(m))) s = Math.max(s, 100 - i * 20); });
    const nm = norm(m.nombre || '');
    if (bks.some((b) => nm.startsWith(b))) s += 12;
    else if (t && nm.startsWith(t)) s += 8;
    else if (!m.generico) s += 4;
    return s;
  };
  const best = [...cands].sort((a, b) => score(b) - score(a) || String(a.nombre).localeCompare(String(b.nombre), 'es'))[0];
  const doc = ftDoc(best);
  return { nregistro: String(best.nregistro || ''), nombre: prettyName(best.nombre), url: doc.urlHtml || doc.url, pdf: doc.url || '' };
}

export const FT_TITLE = 'Ficha técnica (CIMA)';
/** Recurso «Ficha técnica (CIMA)» para guardar en la ficha */
export function ftResource(pick, newId) {
  return { id: newId(), title: FT_TITLE, url: pick.url, kind: 'ft', note: pick.nombre.slice(0, 300), year: '', createdAt: Date.now() };
}
/** ¿La añadió la app (se puede volver a buscar)? */
export const isAutoFt = (r) => !!r && r.kind === 'ft' && r.title === FT_TITLE && /cima\.aemps\.es/.test(r.url || '');
export const ftOf = (d) => (Array.isArray(d?.resources) ? d.resources.filter((r) => r && r.kind === 'ft' && (r.url || r.fileId)) : []);
export const hasFt = (d) => ftOf(d).length > 0;

/** Busca en CIMA (red) → pickFt | null. Lanza si no hay conexión. Mira hasta 4 páginas de 25. */
export async function findFt(name, groups = [], fetchFn = fetch, brands = []) {
  const term = ftTerm(name);
  if (!term) return null;
  const all = [];
  for (let page = 1; page <= 4; page++) {
    const r = await fetchFn(`${CIMA_API}?${new URLSearchParams({ practiv1: term, comerc: 1, pagina: page })}`);
    if (!r.ok) throw new Error(`CIMA respondió ${r.status}`);
    const j = await r.json();
    const res = j.resultados || [];
    all.push(...res);
    if (!res.length || all.length >= (j.totalFilas || 0) || res.length < 25) break;
  }
  return pickFt(all, { term, groups, brands });
}
