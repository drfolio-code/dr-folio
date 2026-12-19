// v2.87.0: ¿Es este medicamento de CIMA del mismo principio activo que la ficha? Una sola regla para todo el Vademécum
// (presentaciones, marcas, ficha técnica). Sin DOM ni Firebase: pruebas en tools/tests/drugcanon.test.mjs.
//
// Se comparan las palabras de cada componente (combinaciones con «/», «+», «,» o « y »), sin tildes ni orden:
//   · sales y ésteres fuera (enoxaparina = enoxaparina sodio; cefuroxima = cefuroxima axetilo; clorazepato dipotásico)
//   · «sodio» = «sódico», «calcio» = «cálcico», «hierro» = «ferroso» (cloruro sódico = sodio cloruro)
//   · «ácido valproico» = «valproato», «ácido risedrónico» = «risedronato»
//   · z = c (isoniazida = isoniacida, hidroxizina = hidroxicina)
//   · una palabra puede llevar hasta 2 letras más (aspart = asparta, flumazenil = flumazenilo), nunca más
//     (glucosa ≠ glucosamina) ni palabras de más (insulina asparta ≠ insulina asparta bifásica)
//   · si el nombre es solo una sal («Calcio», «Sales de magnesio»), vale cualquier sal suya (calcio carbonato)
import { norm } from './util.js';

const nrm = (s) => norm(String(s ?? ''));
// Sales, iones y ésteres: se quitan si queda otra palabra (atropina sulfato = atropina)
export const SALTS = new Set(('sodico potasico calcico magnesico dipotasico disodico clorhidrato hidrocloruro dihidrocloruro maleato besilato fumarato ' +
  'tartrato sulfato fosfato acetato bromuro hidrobromuro trometamol dihidrato trihidrato monohidrato hemihidrato sesquihidrato base succinato mesilato ' +
  'citrato dipropionato propionato furoato valerato xinafoato axetilo acetonido pamoato pidolato cloruro gluconato carbonato bicarbonato yoduro ' +
  'oxido hidroxido nitrato lisinato estearato palmitato embonato hiclato hemisuccinato fosfato decanoato enantato').split(' '));
const CAT = { sodio: 'sodico', sodica: 'sodico', potasio: 'potasico', potasica: 'potasico', dipotasio: 'dipotasico', disodio: 'disodico', calcio: 'calcico',
  calcica: 'calcico', magnesio: 'magnesico', magnesica: 'magnesico', ferroso: 'hierro', ferrosa: 'hierro', ferrica: 'hierro', ferrico: 'hierro', iodada: 'yodada', iodo: 'yodo' };
const STOP = new Set(['de', 'del', 'la', 'el', 'con', 'en', 'solucion', 'medicinal', 'gaseoso', 'humana', 'humano', 'sales', 'pediatrico', 'pediatrica', 'infantil',
  'adultos', 'gotas', 'jarabe', 'comprimidos', 'capsulas', 'suero', 'oral', 'retard', 'colirio', 'nasal', 'topico', 'topica', 'rectal', 'vaginal', 'otico',
  'transdermico', 'transdermica', 'enema', 'inhalado', 'inhalada', 'nebulizado', 'nebulizada', 'oftalmica', 'pomada', 'crema', 'gel', 'inyectable']);
// Nombre de la ficha → nombre de CIMA (lo que no se arregla con las reglas)
const EQ = [['adrenalina', 'epinefrina'], ['noradrenalina', 'norepinefrina'], ['succinilcolina', 'suxametonio'], ['n acetilcisteina', 'acetilcisteina'],
  ['penicilina g benzatina', 'bencilpenicilina benzatina'], ['penicilina benzatina', 'bencilpenicilina benzatina'], ['cotrimoxazol', 'sulfametoxazol/trimetoprima'],
  ['insulina nph', 'insulina isofana'], ['lisdenxanfetamina', 'lisdexanfetamina'], ['vitamina d3', 'colecalciferol'], ['vitamina b12', 'cianocobalamina'],
  ['vitamina b1', 'tiamina'], ['vitamina b6', 'piridoxina'], ['vitamina k', 'fitomenadiona'], ['polietilenglicol', 'macrogol'], ['ringer lactato', 'ringer lactato']];
const acid = (s) => s.replace(/\bacido\s+(\w+?)ico\b/g, '$1ato').replace(/\bacido\b/g, ' ');
/** Palabras canónicas de un componente */
export function canonWords(s) {
  let t = acid(nrm(s).replace(/-/g, ' ')).replace(/z/g, 'c');
  return t.split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !/^\d+$/.test(w) && !STOP.has(w)).map((w) => CAT[w] || w);
}
const FORMW = /\b(colirio|retard|transd[eé]rmic[oa]|rectal|oral|pomada oft[aá]lmica|nasal|t[oó]pic[oa]|inhalad[oa]|nebulizad[oa]|\d+([.,]\d+)?\s*%|\d+\s*m)\b/gi;
/** Nombre de la ficha (o su paréntesis) → componentes; cada uno, palabras canónicas */
function nameAlts(name) {
  const raw = String(name || '');
  const alts = [raw.replace(/\(.*?\)/g, ' '), ...[...raw.matchAll(/\(([^)]*)\)/g)].map((m) => m[1])];
  return alts.map((a) => {
    let t = nrm(a.replace(FORMW, ' ')).replace(/-/g, ' ').replace(/\s+/g, ' ').trim();
    for (const [x, y] of EQ) if (t === x) t = y;
    // «Amoxicilina-clavulánico», «Amoxicilina clavulánico» = combinación
    t = t.replace(/^(amoxicilina|piperacilina|ampicilina)\s+(?:y\s+)?(?:acido\s+)?(clavulanico|tazobactam|sulbactam)$/, (m, a, b) => `${a}/${b === 'clavulanico' ? 'acido ' : ''}${b}`);
    return split(t);
  }).filter((c) => c.length);
}
const split = (t) => nrm(t).replace(/\(.*?\)/g, ' ').split(/\s*(?:\/|\+|,|\sy\s)\s*/).map(canonWords).filter((w) => w.length);
const pre = (x, y) => x.length > 4 && y.startsWith(x) && y.length - x.length <= 2;
const sameWord = (a, b) => a === b || pre(a, b) || pre(b, a);
const sameSet = (a, b) => a.length === b.length && a.every((x) => b.some((y) => sameWord(x, y))) && b.every((y) => a.some((x) => sameWord(x, y)));
const strip = (w) => w.filter((x) => !SALTS.has(x));
function sameComp(a, b) {
  const sa = strip(a), sb = strip(b);
  if (sa.length && sb.length) return sameSet(sa, sb);
  if (sa.length || sb.length) return false;
  // Solo sales («Cloruro sódico», «Calcio»): iguales, o la de la ficha dentro de la de CIMA (calcio = calcio carbonato;
  // pero «sulfato de magnesio» ≠ «magnesio»)
  return sameSet(a, b) || a.every((x) => b.some((y) => sameWord(x, y)));
}
/** ¿El principio activo de CIMA (vtm.nombre) es el de la ficha? (combinaciones: todos sus componentes y ninguno más) */
export function sameActive(name, vtm) {
  const b = split(vtm);
  if (!b.length) return false;
  return nameAlts(name).some((a) => a.length === b.length && a.every((x) => b.some((y) => sameComp(x, y))) && b.every((y) => a.some((x) => sameComp(x, y))));
}
// Productos de varios componentes que CIMA llama «multicomponente» o con nombres químicos: por el nombre del medicamento
const BY_NAME = [[/^complejo protrombinico/, (m) => /beriplex|octaplex|prothromplex|protromb/.test(nrm(m.nombre))],
  [/^enema de fosfatos?/, (m) => /enema/.test(nrm(m.nombre)) && /fosfato/.test(nrm(m.vtm?.nombre))]];
/** ¿Este medicamento de CIMA (objeto con vtm y nombre) es de la ficha? */
export function isActiveOf(name, m) {
  if (!m) return false;
  if (m.vtm?.nombre && sameActive(name, m.vtm.nombre)) return true;
  const n = nrm(name);
  return BY_NAME.some(([re, ok]) => re.test(n) && ok(m));
}
/** Términos para buscar en CIMA si el primero no encuentra nada de ese principio activo (de más a menos probable) */
export function altTerms(name) {
  const out = [];
  const add = (t) => { t = String(t || '').trim(); if (t.length > 3 && !out.includes(t)) out.push(t); };
  const raw = String(name || '');
  for (const m of raw.matchAll(/\(([^)]*)\)/g)) add(nrm(m[1]));
  const words = nrm(raw.replace(/\(.*?\)/g, ' ').replace(FORMW, ' ')).split(/[^a-z0-9]+/).filter((w) => w.length > 3 && !STOP.has(w) && !/^\d+$/.test(w));
  const salt = (w) => SALTS.has(CAT[w] || w);
  words.sort((x, y) => (salt(x) - salt(y)) || y.length - x.length);
  for (const w of words) {
    const back = Object.entries(CAT).find(([k, v]) => v === w && k.length > 4)?.[0]; // «potásico» → «potasio» (como lo escribe CIMA)
    if (back) add(back);
    add(w); if (/[aeo]$/.test(w)) add(w.slice(0, -1));
    if (/ci/.test(w)) add(w.replace(/ci/g, 'zi')); if (/zi/.test(w)) add(w.replace(/zi/g, 'ci'));
  }
  return out.slice(0, 8);
}

// ---------- Marcas ----------
/**
 * Marca limpia o '' si en realidad es el genérico con el laboratorio («Adrenalina B. Braun», «Hidrocloruro de efedrina Altan»).
 * Quita también restos del nombre de CIMA («Dolocatil Codeina 500/» → «Dolocatil Codeina», «Risperdal Consta,» → «Risperdal Consta»)
 * y la pluma de las insulinas («Lantus Solostar» → «Lantus»). La marca oficial se deja entera («Dolocatil Codeína», «Oftalmolosa Cusi Gentamicina»).
 */
export function brandClean(b, name = '', vtm = '') {
  let t = String(b || '').replace(/\s+(flexpen|flextouch|penfill|pumpcart|solostar|doublestar|kwikpen|innolet)\b/gi, '').replace(/[()]/g, ' ')
    .replace(/\s+\d[\d.,]*\s*\/\s*$/, '').replace(/[\s,;/–-]+$/, '').replace(/([a-záéíóúñ]{2,})\.$/i, '$1').replace(/\s+/g, ' ').trim();
  if (!t || /^(suero|soluci[oó]n|aire)\b/i.test(t)) return ''; // «Suero fisiológico Braun»: genérico
  const known = [...nameAlts(name).flat(2), ...canonWords(String(name).replace(/[()/+]/g, ' ')), ...split(vtm).flat()];
  const isKnown = (x) => SALTS.has(x) || known.some((k) => sameWord(x, k) || sameWord(x.replace(/ico$/, 'ato'), k));
  const words = t.split(' ');
  const cw = words.map((w) => canonWords(w.replace(/\//g, ' ')));
  const kn = cw.map((c) => c.length > 0 && c.some(isKnown));
  // «Adrenalina B. Braun», «Ácido acetilsalicílico Aristo», «Hidrocloruro de efedrina Altan»: empieza por el principio activo = genérico
  let i = 0; while (i < words.length && (kn[i] || !cw[i].length)) i++;
  if (kn.slice(0, i).some(Boolean)) return '';
  return t;
}
