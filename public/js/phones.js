// Teléfonos (v1.78.0): lógica sin DOM ni Firebase (pruebas en tools/tests/phones.test.mjs).
// Datos (Firestore, users/{uid}/):
//   places/{id}   { name, kind: 'hospital'|'centro'|'061'|'otro', current: bool, archived: bool, order, createdAt, updatedAt }
//                 (los mismos lugares sirven para Protocolos y Consentimientos)
//   contacts/{id} { name, placeId ('' = «Generales»), area ('Apartado › Subapartado', v1.84.0), phones: [{num, label}], note, fav, order, createdAt, updatedAt }
// «Generales» no es un documento: siempre existe (placeId vacío o de un lugar borrado).
import { norm } from './util.js';

export const PLACE_KINDS = [
  { id: 'hospital', name: 'Hospital', icon: 'hospital' },
  { id: 'centro', name: 'Centro de salud', icon: 'building-2' },
  { id: '061', name: '061 / Emergencias', icon: 'phone-call' },
  { id: 'otro', name: 'Otro', icon: 'map-pin' }
];
export const GENERAL = { id: '', name: 'Generales', kind: 'otro', general: true };
export const placeKind = (k) => PLACE_KINDS.find((x) => x.id === k) || PLACE_KINDS[3];

/** Solo cifras (y + al principio) */
export function digitsOf(num = '') {
  const s = String(num).trim();
  return (s.startsWith('+') ? '+' : '') + s.replace(/\D/g, '');
}
/** Parte principal y extensión: «976 123 456 ext. 4521» → { main: '976123456', ext: '4521' } */
export function splitExt(num = '') {
  const m = String(num).split(/\s*(?:ext\.?|extensi[oó]n|ext|x\b|,|;)\s*/i);
  const main = digitsOf(m[0] || '');
  const ext = m.length > 1 ? String(m.slice(1).join('')).replace(/\D/g, '') : '';
  return { main, ext };
}
/** Enlace para llamar: tel:+34976123456 (con extensión: pausa «,» y la extensión) */
export function telHref(num = '') {
  const { main, ext } = splitExt(num);
  if (!main.replace('+', '')) return '';
  return `tel:${main}${ext ? `,${ext}` : ''}`;
}
/** Para mostrar: 9 cifras españolas → «976 123 456»; +34 delante → «+34 976 123 456»; el resto, como se escribió */
export function fmtNum(num = '') {
  const raw = String(num).trim();
  const { main, ext } = splitExt(raw);
  const d = main.replace(/^\+34/, '').replace(/^0034/, '');
  const pre = /^(\+34|0034)/.test(main) ? '+34 ' : '';
  if (/^\d{9}$/.test(d)) return `${pre}${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}${ext ? ` ext. ${ext}` : ''}`;
  return raw.replace(/\s+/g, ' ');
}
/** ¿Se puede llamar? (al menos 3 cifras) */
export const callable = (num) => splitExt(num).main.replace('+', '').length >= 3;

/** Apartado y subapartado: «Servicios técnicos > Electromedicina» → «Servicios técnicos › Electromedicina» (hasta 3 niveles) */
export function cleanArea(a = '') {
  return String(typeof a === 'string' ? a : '').split(/\s*(?:›|>|»)\s*/).map((x) => x.trim().replace(/\s+/g, ' ').slice(0, 60)).filter(Boolean).slice(0, 3).join(' › ');
}
export const areaParts = (a) => (cleanArea(a) ? cleanArea(a).split(' › ') : []);

/** Limpia un contacto (al guardar y al restaurar una copia) */
export function cleanContact(c = {}) {
  const s = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
  return {
    name: s(c.name, 120),
    placeId: typeof c.placeId === 'string' ? c.placeId.slice(0, 40) : '',
    area: cleanArea(c.area),
    phones: (Array.isArray(c.phones) ? c.phones : []).filter((p) => p && typeof p === 'object' && s(p.num, 60))
      .slice(0, 12).map((p) => ({ num: s(p.num, 60), label: s(p.label, 40) })),
    note: s(c.note, 500),
    fav: c.fav === true,
    hl: c.hl === true || c.hl === false ? c.hl : null, // v1.99.6: destacado a mano (null = automático)
    role: ROLE_IDS.includes(c.role) ? c.role : null, // v1.99.9: tipo elegido a mano (null = automático por el nombre)
    order: Number.isFinite(Number(c.order)) ? Number(c.order) : 0
  };
}
export function cleanPlace(p = {}) {
  return {
    name: typeof p.name === 'string' && p.name.trim() ? p.name.trim().slice(0, 80) : 'Lugar',
    kind: PLACE_KINDS.some((k) => k.id === p.kind) ? p.kind : 'otro',
    current: p.current === true,
    archived: p.archived === true,
    order: Number.isFinite(Number(p.order)) ? Number(p.order) : 0,
    // v1.91.0: documentos PDF de la lista (p. ej. el PDF original de los teléfonos), en files/ con placeId
    files: (Array.isArray(p.files) ? p.files : []).filter((f) => f && typeof f.id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(f.id))
      .slice(0, 20).map((f) => ({ id: f.id, name: String(f.name || 'Documento.pdf').slice(0, 120), size: Number(f.size) || 0 }))
  };
}
/** Archivos que usan los lugares (para no borrarlos al limpiar) */
export const placeFileIds = (places) => places.flatMap((p) => (Array.isArray(p.files) ? p.files : []).map((f) => f?.id).filter(Boolean));

/** Texto en el que se busca (sin tildes ni mayúsculas) */
export function contactText(c, placeName = '') {
  return norm([c.name, c.area, c.note, placeName, ...(c.phones || []).map((p) => p.label)].join(' '));
}
/** Coincide si están todas las palabras (una palabra de cifras busca en los números) */
// v1.99.5: se busca solo en el nombre del contacto (no en lugar, apartado ni nota); las cifras, en los números
export function contactMatches(c, words, placeName = '') {
  const t = norm(c.name || '');
  const nums = (c.phones || []).map((p) => digitsOf(p.num).replace('+', '')).join(' ');
  return words.every((w) => (/^\+?\d{2,}$/.test(w) ? nums.includes(w.replace('+', '')) : t.includes(w)));
}
const byName = (a, b) => (a.name || '').localeCompare(b.name || '', 'es', { sensitivity: 'base' });
export const sortPlaces = (list) => [...list].sort((a, b) => (!!b.current - !!a.current) || (a.order ?? 0) - (b.order ?? 0) || byName(a, b));
// v1.84.0: por el orden en que se añadieron (así se respeta el orden de una lista importada); los apartados, por su primer teléfono
export const sortContacts = (list) => [...list].sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || byName(a, b));

/**
 * Árbol de apartados de un lugar: { items (sin apartado), subs: [{ name, path, items, subs, n }] } en el orden del primer teléfono de cada uno.
 * `n` = nº de teléfonos del apartado con sus subapartados.
 */
export function areaTree(items) {
  // v1.86.0: `seq` = teléfonos y subapartados mezclados en el orden de la lista (como en el papel)
  const root = { name: '', path: '', items: [], subs: [], seq: [], n: 0 };
  for (const c of sortContacts(items)) {
    let node = root;
    node.n++;
    const parts = areaParts(c.area);
    parts.forEach((name, i) => {
      const path = parts.slice(0, i + 1).join(' › ');
      let sub = node.subs.find((x) => norm(x.name) === norm(name));
      if (!sub) { sub = { name, path, items: [], subs: [], seq: [], n: 0 }; node.subs.push(sub); node.seq.push({ sub }); }
      sub.n++;
      node = sub;
    });
    node.items.push(c);
    node.seq.push({ c });
  }
  return root;
}

/**
 * Importar una lista (archivo .json): { format: 'drfolio-telefonos', version: 1, places: [{ name, kind, contacts: [...] }] }
 * o un solo lugar { place: {name, kind}, contacts: [...] }. Cada teléfono: { name, area, phones: [{num, label}] | numbers: ['710621'], note, fav }.
 * Devuelve [{ place: {name, kind}, contacts: [cleanContact…] }] o lanza un error con el motivo.
 */
export function parsePhoneImport(text) {
  let j;
  try { j = typeof text === 'string' ? JSON.parse(text) : text; } catch { throw new Error('El archivo no es un JSON válido'); }
  const raw = Array.isArray(j?.places) ? j.places : j?.contacts ? [{ ...(j.place || {}), contacts: j.contacts }] : null;
  if (!raw) throw new Error('No es una lista de teléfonos de Dr.Folio');
  const out = raw.slice(0, 50).map((p) => ({
    place: { name: typeof p.name === 'string' ? p.name.trim().slice(0, 80) : '', kind: PLACE_KINDS.some((k) => k.id === p.kind) ? p.kind : 'hospital' },
    contacts: (Array.isArray(p.contacts) ? p.contacts : []).slice(0, 2000).map((c, i) => cleanContact({
      ...c,
      phones: Array.isArray(c.phones) ? c.phones : (Array.isArray(c.numbers) ? c.numbers : []).map((n) => (typeof n === 'string' ? { num: n, label: '' } : n)),
      order: i
    })).filter((c) => c.name && c.phones.length)
  })).filter((p) => p.contacts.length);
  if (!out.length) throw new Error('La lista no tiene teléfonos');
  return out;
}
/** Huella para no repetir al importar: lugar + nombre + números */
export const contactKey = (c, placeId = c.placeId) => `${placeId}|${norm(c.name)}|${(c.phones || []).map((p) => digitsOf(p.num)).join(',')}`;

/**
 * Grupos para la hoja: [{place, items, archived}]. Orden: el lugar «actual», los demás lugares, «Generales» y,
 * al final, los archivados. Los contactos de un lugar que ya no existe van a «Generales».
 */
export function groupContacts(contacts, places) {
  const byId = new Map(places.map((p) => [p.id, p]));
  const buckets = new Map();
  for (const c of contacts) {
    const pid = byId.has(c.placeId) ? c.placeId : '';
    if (!buckets.has(pid)) buckets.set(pid, []);
    buckets.get(pid).push(c);
  }
  const live = sortPlaces(places.filter((p) => !p.archived));
  const arch = sortPlaces(places.filter((p) => p.archived));
  const out = [];
  const push = (p, archived = false) => out.push({ place: p, items: sortContacts(buckets.get(p.id) || []), archived });
  const cur = live.filter((p) => p.current);
  cur.forEach((p) => push(p));
  live.filter((p) => !p.current).forEach((p) => push(p));
  out.splice(cur.length, 0, { place: GENERAL, items: sortContacts(buckets.get('') || []), archived: false });
  arch.forEach((p) => push(p, true));
  return out;
}
/** Texto para copiar un contacto: «Cardiología (H. Miguel Servet): 976 765 500 ext. 1234» */
export function contactLine(c, placeName = '', phone = null) {
  const ps = phone ? [phone] : (c.phones || []);
  const where = [areaParts(c.area).slice(-1)[0], placeName].filter(Boolean).join(' · ');
  return `${c.name || 'Teléfono'}${where ? ` (${where})` : ''}: ${ps.map((p) => `${fmtNum(p.num)}${p.label && !phone ? ` ${p.label}` : ''}`).join(' · ')}`;
}

/** v1.97.0: clave de un número para comparar («16-0009», «160009» y «+34 976…» = lo mismo) */
export function numKey(num = '') {
  const { main, ext } = splitExt(num);
  return main.replace(/^\+34|^0034/, '').replace('+', '') + (ext ? `x${ext}` : '');
}
/**
 * v1.97.0: compara los teléfonos de un archivo con los de un lugar por NÚMERO (no por nombre).
 * fresh = ningún número está ya · same = mismos números y mismo nombre (nada que hacer) ·
 * overlap = comparte algún número con un contacto que ya tienes: {c, m, missing (números nuevos para m), nameDiff, note (nota que se añadiría)}
 */
export function planMerge(fileContacts = [], have = []) {
  const byNum = new Map();
  for (const m of have) for (const p of m.phones || []) { const k = numKey(p.num); if (k && !byNum.has(k)) byNum.set(k, m); }
  const out = { fresh: [], same: [], overlap: [] };
  for (const c of fileContacts) {
    const keys = (c.phones || []).map((p) => numKey(p.num));
    const m = keys.map((k) => byNum.get(k)).find(Boolean);
    if (!m) { out.fresh.push(c); continue; }
    const missing = (c.phones || []).filter((p) => !byNum.has(numKey(p.num)));
    const nameDiff = norm(c.name) !== norm(m.name);
    const note = c.note && !norm(m.note || '').includes(norm(c.note)) ? c.note : '';
    if (!missing.length && !nameDiff && !note) out.same.push({ c, m });
    else out.overlap.push({ c, m, missing, nameDiff, note });
    for (const p of missing) byNum.set(numKey(p.num), m);
  }
  return out;
}

// ---------- v1.98.0: orden de cada apartado y de Favoritos ----------
/** Clave del orden de un apartado: «idLugar|Médicos › UCI» ('' = la raíz del lugar; Generales = 'gen') */
export const sortKey = (pid, path = '') => `${pid || 'gen'}|${path}`;
/** Hijos de un apartado para mostrarlos: 'manual' = el orden de la lista; 'az' = apartados A-Z y luego teléfonos A-Z */
export function sortedSeq(node, mode = 'manual') {
  if (mode !== 'az') return node.seq;
  const subs = node.seq.filter((x) => x.sub).sort((a, b) => byName(a.sub, b.sub));
  const cs = node.seq.filter((x) => x.c).sort((a, b) => byName(a.c, b.c));
  return [...subs, ...cs];
}
const tokKey = (x) => (x.c ? `c:${x.c.id}` : `s:${x.sub.path}`);
export const seqKey = tokKey;
/**
 * Nuevo orden manual: `path` = apartado cuyo orden cambia, `keys` = sus hijos en el orden nuevo («c:ID» / «s:ruta»).
 * Devuelve [{id, order}] solo de los teléfonos cuyo `order` cambia (se renumera todo el lugar de 10 en 10).
 */
export function reorderPlan(items, path, keys) {
  const tree = areaTree(items);
  const find = (n) => (n.path === path ? n : n.subs.map(find).find(Boolean));
  const node = find(tree);
  if (!node) return [];
  const pos = new Map(keys.map((k, i) => [k, i]));
  node.seq = [...node.seq].sort((a, b) => (pos.get(tokKey(a)) ?? 1e9) - (pos.get(tokKey(b)) ?? 1e9));
  const flat = [];
  const walk = (n) => { for (const x of n.seq) { if (x.c) flat.push(x.c); else walk(x.sub); } };
  walk(tree);
  return flat.map((c, i) => ({ id: c.id, order: (i + 1) * 10 })).filter((x, i) => flat[i].order !== x.order);
}
/** Favoritos: 'manual' (favOrder; los nuevos al final) · 'az' · 'place' (por lugar y en el orden de su lista) */
export function sortFavs(favs, mode = 'manual', favOrder = [], placeName = () => '') {
  if (mode === 'az') return [...favs].sort(byName);
  const byPlace = [...favs].sort((a, b) => placeName(a).localeCompare(placeName(b), 'es', { sensitivity: 'base' }) || (a.order ?? 0) - (b.order ?? 0) || byName(a, b));
  if (mode === 'place') return byPlace;
  const pos = new Map(favOrder.map((id, i) => [id, i]));
  return byPlace.map((c, i) => [c, pos.has(c.id) ? pos.get(c.id) : 1e6 + i]).sort((a, b) => a[1] - b[1]).map((x) => x[0]);
}

// ---------- v1.99.0: en las búsquedas, primero los médicos (residentes, luego adjuntos) ----------
/** 0 = residente · 1 = adjunto · 2 = otro médico · 9 = no es de «Médicos» */
// v1.99.9: tipo a mano (res · adj · doc = otro médico · none = no es médico); null = automático
export const ROLE_IDS = ['res', 'adj', 'doc', 'none'];
export const ROLES = [['res', 'Residente'], ['adj', 'Adjunto'], ['doc', 'Otro médico'], ['none', 'No es médico']];
const ROLE_RANK = { res: 0, adj: 1, doc: 2, none: 9 };
export function docRank(c) {
  if (c && ROLE_RANK[c.role] !== undefined) return ROLE_RANK[c.role];
  return autoRank(c);
}
/** Lo que se deduce del apartado y del nombre, sin lo elegido a mano */
export function autoRank(c) {
  if (!norm(c?.area || '').startsWith('medicos')) return 9;
  const n = norm(c.name || '');
  if (/\bresidentes?\b|\bmir\b/.test(n)) return 0;
  if (/\badjuntos?\b|\bfacultativo\b/.test(n)) return 1;
  return 2;
}
export const roleOfRank = (r) => ['res', 'adj', 'doc'][r] || 'none';
export const docRole = (c) => ['Residente', 'Adjunto', 'Médico'][docRank(c)] || '';
/** Orden estable: residentes, adjuntos, otros médicos y después el resto (cada grupo en el orden que traía) */
/** v1.99.5: qué tal coincide el nombre: 0 empieza por lo buscado · 1 alguna palabra empieza por ello · 2 está dentro */
export function nameFit(c, words = []) {
  const ws = words.filter((w) => !/^\+?\d{2,}$/.test(w));
  if (!ws.length) return 0;
  const n = norm(c?.name || '');
  if (n.startsWith(ws[0])) return 0;
  const parts = n.split(/[^a-z0-9ñ]+/);
  return ws.every((w) => parts.some((p) => p.startsWith(w))) ? 1 : 2;
}
/** Médicos primero; dentro, mejor coincidencia del nombre y después residente → adjunto → otro (orden estable) */
// v1.99.7: primero los destacados (fondo de color); dentro, médicos, mejor coincidencia y residente → adjunto
export const rankHits = (list, words = []) => list.map((c, i) => [c, isBusca(c) ? 0 : 1, docRank(c) < 9 ? 0 : 1, nameFit(c, words), docRank(c), i])
  .sort((a, b) => a[1] - b[1] || a[2] - b[2] || a[3] - b[3] || a[4] - b[4] || a[5] - b[5]).map((x) => x[0]);
/** v1.99.7: los destacados primero, sin cambiar el orden entre ellos ni entre los demás */
export const hlFirst = (list) => [...list.filter((c) => isBusca(c)), ...list.filter((c) => !isBusca(c))];
/** v1.99.3: contacto «busca» (algún número empieza por 710) o médico: se pinta con un fondo ligeramente distinto */
// v1.99.6: destacado automático = médicos (apartado «Médicos», o busca 710 de un médico: residente, adjunto, facultativo,
// analista, radiólogo, otro hospital) y laboratorios clave (bioquímica, hematología, coagulación). Celadores y resto, no.
const is710 = (c) => (c?.phones || []).some((p) => /^710/.test(numKey(p.num)));
const DOC_WORDS = /\b(residentes?|adjuntos?|facultativos?|medicos?|analista|radiologos?|internistas?|mir)\b/;
export function autoHighlight(c) {
  if (docRank(c) < 9) return true;
  const n = norm(c?.name || ''), a = norm(c?.area || '');
  if (/^(celador|enfermer|supervis|servicio|mantenim|limpieza)/.test(a) || /^celador/.test(n)) return false;
  if (a.startsWith('laboratorio') && /bioquim|hematolog|coagulac/.test(n)) return true;
  if (c?.role !== 'none' && is710(c) && (DOC_WORDS.test(n) || a.startsWith('otros hospitales'))) return true;
  return false;
}
/** Destacado: lo que elijas a mano (`hl`) manda; si no, el automático */
export const isBusca = (c) => (c?.hl === true || c?.hl === false ? c.hl : autoHighlight(c));
