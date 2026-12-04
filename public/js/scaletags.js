// Etiquetas propias y clasificación de las Escalas (v1.76.0). Lógica sin DOM ni Firebase (pruebas: tools/tests/scaletags.test.mjs).
// Todo va en settings/scales junto a las favoritas:
//   tags:    [{id, name, color}]            (el orden de la lista es el orden en pantalla)
//   byScale: {scaleId: [tagIds]}            ([] = sin etiquetas; nunca se borra la clave: setDoc con merge no borra claves)
//   areas:   {scaleId: [areaIds] | null}    (clasificación cambiada a mano; null = la original)
// Las funciones devuelven un objeto nuevo con solo los campos que cambian (para put con merge).

export const SCALE_TAG_COLORS = ['#2563eb', '#16a34a', '#dc2626', '#ea580c', '#7c3aed', '#0d9488', '#ca8a04', '#db2777', '#64748b'];
const MAXLEN = 40;

const normTxt = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
export const cleanName = (s) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, MAXLEN);

/** Etiquetas válidas, en su orden */
export function tagList(s) {
  const seen = new Set();
  return (Array.isArray(s?.tags) ? s.tags : []).filter((t) => t && typeof t.id === 'string' && cleanName(t.name) && !seen.has(t.id) && seen.add(t.id))
    .map((t) => ({ id: t.id, name: cleanName(t.name), color: typeof t.color === 'string' ? t.color : null }));
}
export const tagById = (s, id) => tagList(s).find((t) => t.id === id) || null;
export const tagByName = (s, name) => tagList(s).find((t) => normTxt(t.name) === normTxt(name)) || null;

/** Ids de las etiquetas de una escala (solo las que existen, en el orden de la lista) */
export function tagIdsOf(s, scaleId) {
  const mine = new Set(Array.isArray(s?.byScale?.[scaleId]) ? s.byScale[scaleId] : []);
  return tagList(s).filter((t) => mine.has(t.id)).map((t) => t.id);
}
export const tagsOf = (s, scaleId) => { const ids = new Set(tagIdsOf(s, scaleId)); return tagList(s).filter((t) => ids.has(t.id)); };

/** Nº de escalas con cada etiqueta (scaleIds = las que existen) */
export function tagCounts(s, scaleIds) {
  const out = {};
  for (const t of tagList(s)) out[t.id] = 0;
  for (const id of scaleIds) for (const t of tagIdsOf(s, id)) out[t] += 1;
  return out;
}

/** Categorías de una escala: las cambiadas a mano o las originales. valid = ids de AREAS */
export function areasOf(s, sc, valid) {
  const o = s?.areas?.[sc.id];
  if (Array.isArray(o)) return o.filter((a) => !valid || valid.includes(a));
  return sc.areas || [];
}
export const areasChanged = (s, sc) => Array.isArray(s?.areas?.[sc.id]);
export const changedAreaCount = (s) => Object.values(s?.areas || {}).filter(Array.isArray).length;

/** Nueva etiqueta (si ya hay una con ese nombre, devuelve esa sin cambios) → {patch, id} */
export function addTag(s, name, { id, color } = {}) {
  const clean = cleanName(name);
  if (!clean) return { patch: null, id: null };
  const dup = tagByName(s, clean);
  if (dup) return { patch: null, id: dup.id, existed: true };
  const list = tagList(s);
  const used = new Set(list.map((t) => t.color));
  const tag = { id: id || `st${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, name: clean,
    color: color || SCALE_TAG_COLORS.find((c) => !used.has(c)) || SCALE_TAG_COLORS[list.length % SCALE_TAG_COLORS.length] };
  return { patch: { tags: [...list, tag] }, id: tag.id };
}

export function renameTag(s, id, name) {
  const clean = cleanName(name);
  if (!clean) return { patch: null, error: 'empty' };
  const dup = tagByName(s, clean);
  if (dup && dup.id !== id) return { patch: null, error: 'dup', dup };
  return { patch: { tags: tagList(s).map((t) => (t.id === id ? { ...t, name: clean } : t)) } };
}

export const recolorTag = (s, id, color) => ({ tags: tagList(s).map((t) => (t.id === id ? { ...t, color: color || null } : t)) });

export function moveTag(s, id, dir) {
  const list = tagList(s);
  const i = list.findIndex((t) => t.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return null;
  [list[i], list[j]] = [list[j], list[i]];
  return { tags: list };
}

/** Borra la etiqueta y la quita de todas las escalas */
export function deleteTag(s, id) {
  const byScale = {};
  for (const [k, v] of Object.entries(s?.byScale || {})) if (Array.isArray(v) && v.includes(id)) byScale[k] = v.filter((x) => x !== id);
  return { tags: tagList(s).filter((t) => t.id !== id), byScale };
}

/** Pone o quita una etiqueta de una escala */
export function toggleScaleTag(s, scaleId, tagId) {
  const cur = tagIdsOf(s, scaleId);
  const next = cur.includes(tagId) ? cur.filter((x) => x !== tagId) : [...cur, tagId];
  return { byScale: { [scaleId]: next } };
}

/** Pone o quita una categoría de una escala (si vuelve a quedar como la original, se guarda null) */
export function toggleScaleArea(s, sc, areaId, valid) {
  const cur = areasOf(s, sc, valid);
  const next = cur.includes(areaId) ? cur.filter((x) => x !== areaId) : [...cur, areaId];
  const orig = sc.areas || [];
  const same = next.length === orig.length && next.every((a) => orig.includes(a));
  return { areas: { [sc.id]: same ? null : (valid ? valid.filter((a) => next.includes(a)) : next) } };
}
export const resetScaleAreas = (sc) => ({ areas: { [sc.id]: null } });
export function resetAllAreas(s) {
  const areas = {};
  for (const [k, v] of Object.entries(s?.areas || {})) if (Array.isArray(v)) areas[k] = null;
  return { areas };
}

/** Aplica un parche (como hace Firestore con merge: los mapas se mezclan, las listas se sustituyen) */
export function applyPatch(s, p) {
  const out = { ...(s || {}) };
  for (const [k, v] of Object.entries(p || {})) {
    if (v && typeof v === 'object' && !Array.isArray(v) && out[k] && typeof out[k] === 'object' && !Array.isArray(out[k])) out[k] = { ...out[k], ...v };
    else out[k] = v;
  }
  return out;
}

/** Texto de búsqueda con los nombres de sus etiquetas */
export const tagSearchText = (s, scaleId) => normTxt(tagsOf(s, scaleId).map((t) => t.name).join(' '));
