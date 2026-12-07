// Etiquetas propias y clasificación de las Escalas (v1.76.0). Lógica sin DOM ni Firebase (pruebas: tools/tests/scaletags.test.mjs).
// Todo va en settings/scales junto a las favoritas:
//   tags:    [{id, name, color}]            (el orden de la lista es el orden en pantalla)
//   byScale: {scaleId: [tagIds]}            ([] = sin etiquetas; nunca se borra la clave: setDoc con merge no borra claves)
//   areas:   {scaleId: [areaIds] | null}    (clasificación cambiada a mano; null = la original)
//   cats:    [{id, name, hidden}] | null     (v2.1.0: categorías editables; null = las originales de AREAS. Las propias
//            empiezan por «c»; una original no se borra, se oculta. Como mucho MAX_CATS visibles.)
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

// ---------- Categorías editables (v2.1.0) ----------
export const MAX_CATS = 14;
/** Todas las categorías en su orden: las guardadas + las originales que falten (p. ej. una nueva de la app) */
export function catList(s, defaults) {
  const def = new Map(defaults.map((a) => [a.id, a]));
  const seen = new Set();
  const out = [];
  for (const c of Array.isArray(s?.cats) ? s.cats : []) {
    if (!c || typeof c.id !== 'string' || seen.has(c.id)) continue;
    const custom = !def.has(c.id);
    const name = cleanName(c.name) || def.get(c.id)?.name;
    if (!name) continue;
    seen.add(c.id);
    out.push({ id: c.id, name, hidden: !!c.hidden, custom, orig: def.get(c.id)?.name || null });
  }
  for (const a of defaults) if (!seen.has(a.id)) out.push({ id: a.id, name: a.name, hidden: false, custom: false, orig: a.name });
  return out;
}
export const visibleCats = (s, defaults) => catList(s, defaults).filter((c) => !c.hidden);
const catPatch = (list) => ({ cats: list.map(({ id, name, hidden }) => ({ id, name, hidden: !!hidden })) });
export const catsChanged = (s) => Array.isArray(s?.cats);

export function addCat(s, defaults, name) {
  const clean = cleanName(name);
  if (!clean) return { patch: null, error: 'empty' };
  const list = catList(s, defaults);
  const dup = list.find((c) => normTxt(c.name) === normTxt(clean));
  if (dup) return { patch: null, error: 'dup', dup };
  if (list.filter((c) => !c.hidden).length >= MAX_CATS) return { patch: null, error: 'max' };
  const id = `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  return { patch: catPatch([...list, { id, name: clean, hidden: false }]), id };
}
export function renameCat(s, defaults, id, name) {
  const clean = cleanName(name);
  if (!clean) return { patch: null, error: 'empty' };
  const list = catList(s, defaults);
  const dup = list.find((c) => c.id !== id && normTxt(c.name) === normTxt(clean));
  if (dup) return { patch: null, error: 'dup', dup };
  return { patch: catPatch(list.map((c) => (c.id === id ? { ...c, name: clean } : c))) };
}
export function moveCat(s, defaults, id, dir) {
  const list = catList(s, defaults);
  const i = list.findIndex((c) => c.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return null;
  [list[i], list[j]] = [list[j], list[i]];
  return catPatch(list);
}
/** Ocultar / mostrar (al mostrar, respeta el máximo de visibles) */
export function toggleHideCat(s, defaults, id) {
  const list = catList(s, defaults);
  const c = list.find((x) => x.id === id);
  if (!c) return { patch: null };
  if (c.hidden && list.filter((x) => !x.hidden).length >= MAX_CATS) return { patch: null, error: 'max' };
  return { patch: catPatch(list.map((x) => (x.id === id ? { ...x, hidden: !x.hidden } : x))) };
}
/** Borra una categoría propia y la quita de las escalas */
export function deleteCat(s, defaults, id) {
  const list = catList(s, defaults);
  const areas = {};
  for (const [k, v] of Object.entries(s?.areas || {})) if (Array.isArray(v) && v.includes(id)) areas[k] = v.filter((x) => x !== id);
  return { ...catPatch(list.filter((c) => c.id !== id)), areas };
}
/** Nombres y orden originales (las propias se conservan al final) */
export function resetCats(s, defaults) {
  const own = catList(s, defaults).filter((c) => c.custom);
  return own.length ? catPatch([...defaults.map((a) => ({ id: a.id, name: a.name, hidden: false })), ...own]) : { cats: null };
}

/** Pone (on = true) o quita una etiqueta en varias escalas a la vez */
export function setTagOn(s, tagId, scaleIds, on) {
  const byScale = {};
  for (const id of scaleIds) {
    const cur = tagIdsOf(s, id);
    if (on && !cur.includes(tagId)) byScale[id] = [...cur, tagId];
    if (!on && cur.includes(tagId)) byScale[id] = cur.filter((x) => x !== tagId);
  }
  return { byScale };
}
