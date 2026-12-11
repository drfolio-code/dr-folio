// Escalas clínicas (v1.59.0): lista con buscador y favoritas, escala con botones grandes, resultado en directo y Copiar.
// Los datos y el cálculo están en scales.js. Las respuestas NO se guardan: viven solo en memoria mientras la escala
// está abierta y se borran al abrir otra, al salir de Escalas o al volver a Inicio (clearScales).
// Favoritas: settings/scales { fav: [ids], updatedAt } (comunes a todos los dispositivos; no son datos de pacientes).
// v1.76.0: etiquetas propias y categorías cambiadas a mano en el mismo documento (tags, byScale, areas: ver scaletags.js).
import { store, put } from './store.js';
import { el, $, norm } from './util.js';
import { icon } from './icons.js';
import { toast, modal, prompt, confirm, colorPicker } from './ui.js';
import { SCALES, AREAS, scaleById, evaluate, copyText, maxScore, searchScales, searchExternal, searchTools, TOOLS, TYPES, SCOPES, typeOf, visibleItems, fmtN, numValue, numRange, scaleText } from './scales.js';
import * as ST from './scaletags.js';
import { BUILDS, PED_TYPES, estimateWeight } from './drugped.js';

const W0 = () => ({ mode: 'height', cm: '', build: 'normal', years: '', months: '', type: null });
const V = { q: '', filter: 'all', openId: null, sel: {}, w: W0(), built: false };
let ctx = { open: () => {}, close: () => {}, copy: async () => {}, useWeight: () => {} };

/** ctx: { open(id) — navega a #/escalas/ID, close() — vuelve a la lista, copy(texto, botón), useWeight(kg, origen) — al Vademécum } */
export function initScales(c) { ctx = { ...ctx, ...c }; }

// ---------- Favoritas ----------
const LS = 'drfolio.scaleFav';
function favs() {
  const s = store.settings?.get('scales');
  if (Array.isArray(s?.fav)) return s.fav;
  try { return JSON.parse(localStorage.getItem(LS) || '[]'); } catch { return []; }
}
const isFav = (id) => favs().includes(id);
function toggleFav(id) {
  const cur = favs();
  const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
  try { localStorage.setItem(LS, JSON.stringify(next)); } catch { /* nada */ }
  if (store.uid) put('settings', 'scales', { fav: next, updatedAt: Date.now() });
  else store.settings?.set('scales', { fav: next });
  renderScales();
}

// ---------- Etiquetas propias y categorías (v1.76.0) ----------
// v2.1.0: categorías editables (nombre, orden, ocultar, propias): ver scaletags.js (cats)
const cats = () => ST.catList(sset(), AREAS);
const visCats = () => ST.visibleCats(sset(), AREAS);
const catIds = () => cats().map((c) => c.id);
const areaName = (id) => cats().find((c) => c.id === id)?.name || id;
// v2.5.0: categorías nuevas (por aparato). Las categorías y cambios de categoría guardados antes (catsV < 2) se ignoran.
function sset() {
  let s = store.settings?.get('scales') || {};
  if (s.catsV !== 2) s = { ...s, cats: null, areas: {} };
  return Array.isArray(s.fav) ? s : { ...s, fav: favs() };
}
/** Guarda un cambio (merge) y repinta. Se aplica también en memoria al momento. */
function saveSet(p) {
  if (!p) return;
  const raw = store.settings?.get('scales') || {};
  if (raw.catsV !== 2) {
    const areas = {};
    for (const k of Object.keys(raw.areas || {})) areas[k] = null;
    p = { cats: null, ...p, areas: { ...areas, ...(p.areas || {}) }, catsV: 2 };
  }
  const next = ST.applyPatch(raw, p);
  store.settings?.set('scales', next);
  if (store.uid) put('settings', 'scales', { ...p, updatedAt: Date.now() });
  renderScales();
}
/** Categorías visibles de una escala */
const areasFor = (sc) => { const vis = new Set(visCats().map((c) => c.id)); return ST.areasOf(sset(), sc, catIds()).filter((a) => vis.has(a)); };
const tagChip = (t, attrs = {}, ...kids) => el(attrs.onclick ? 'button' : 'span', {
  type: attrs.onclick ? 'button' : null, ...attrs, class: `dtag ${attrs.class || ''}`, style: t.color ? { '--tc': t.color } : {}
}, ...(kids.length ? kids : [t.name]));
const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;

/** Busca también por el nombre de las etiquetas */
function findScales(words) {
  const s = sset();
  const hit = searchScales(words);
  const ws = words.map((w) => norm(w)).filter(Boolean);
  if (!ws.length || !ST.tagList(s).length) return hit;
  const seen = new Set(hit.map((x) => x.id));
  const extra = SCALES.filter((sc) => !seen.has(sc.id) && ws.every((w) => `${scaleText(sc)} ${ST.tagSearchText(s, sc.id)}`.includes(w)));
  return [...hit, ...extra];
}

/** Crea una etiqueta (sin repetir nombre). Devuelve su id o null */
function createTag(name) {
  const r = ST.addTag(sset(), name);
  if (!r.id) return null;
  if (r.existed) toast(`Ya tienes «${ST.tagById(sset(), r.id).name}»`, 'ok', 1600);
  else saveSet(r.patch);
  return r.id;
}

/** Hoja «Clasificar»: mis etiquetas (poner/quitar/crear) y categorías de la escala */
async function openClassify(scId) {
  const sc = scaleById(scId);
  if (!sc) return;
  const box = el('div', { class: 'sc-cls' });
  const input = el('input', {
    type: 'text', class: 'sc-newtag-in', placeholder: 'Nueva etiqueta, p. ej. «Guardia»', maxlength: 40, autocomplete: 'off', enterkeyhint: 'done', 'data-own-enter': '',
    'aria-label': 'Nombre de la nueva etiqueta',
    onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }
  });
  const add = () => {
    const v = ST.cleanName(input.value);
    if (!v) { input.focus(); return; }
    const id = createTag(v);
    if (id && !ST.tagIdsOf(sset(), sc.id).includes(id)) saveSet(ST.toggleScaleTag(sset(), sc.id, id));
    input.value = '';
    render();
  };
  const render = () => {
    const s = sset();
    const mine = ST.tagIdsOf(s, sc.id);
    const tags = ST.tagList(s);
    const ar = areasFor(sc);
    box.replaceChildren(
      el('div', { class: 'sc-h2' }, icon('tag'), ' Mis etiquetas'),
      tags.length ? el('div', { class: 'tag-pick sc-tag-pick' }, ...tags.map((t) => {
        const on = mine.includes(t.id);
        return tagChip(t, {
          class: on ? 'on' : '', 'aria-pressed': String(on), title: on ? `Quitar «${t.name}»` : `Poner «${t.name}»`,
          onclick: () => { saveSet(ST.toggleScaleTag(sset(), sc.id, t.id)); render(); }
        }, on ? icon('check') : icon('plus'), el('span', {}, t.name));
      })) : el('p', { class: 'muted small' }, 'Aún no tienes etiquetas. Crea la primera: «Guardia», «Residencia», «Para el informe»…'),
      el('div', { class: 'sc-newtag' }, input, el('button', { class: 'btn sm primary', type: 'button', onclick: add }, icon('plus'), ' Crear')),
      el('div', { class: 'sc-h2 sc-cls-h' }, icon('sliders-horizontal'), ' Categorías',
        ST.areasChanged(s, sc) ? el('button', { class: 'link sc-cls-reset', type: 'button', onclick: () => { saveSet(ST.resetScaleAreas(sc)); render(); } }, icon('rotate-ccw'), ' Restablecer') : null),
      el('p', { class: 'muted small' }, 'Los filtros de arriba de la lista donde aparece esta escala.'),
      el('div', { class: 'sc-area-pick' }, ...visCats().map((a) => {
        const on = ar.includes(a.id);
        return el('button', {
          type: 'button', class: `find-chip ${on ? 'on' : ''}`, 'aria-pressed': String(on),
          onclick: () => { saveSet(ST.toggleScaleArea(sset(), sc, a.id, catIds())); render(); }
        }, on ? icon('check') : null, a.name);
      })),
      el('button', { class: 'link sc-cls-manage', type: 'button', onclick: async () => { await manageScaleTags(); render(); } }, icon('sliders-horizontal'), ' Organizar categorías y etiquetas…'));
  };
  render();
  await modal({ title: `Etiquetas · ${sc.name}`, body: [box], cls: 'sc-cls-modal', autofocus: false, actions: [{ label: 'Listo', value: true, primary: true }] });
  renderScales();
}

/** Elegir de golpe las escalas de una categoría o etiqueta (casillas, buscador, «solo las marcadas») */
async function pickScales({ title, sub, isOn, set, onShow }) {
  const box = el('div', { class: 'sc-pick' });
  const q = el('input', { type: 'search', placeholder: 'Buscar escala', 'aria-label': 'Buscar escala', autocomplete: 'off', oninput: () => draw() });
  let only = false;
  let closeMe = () => {};
  const onlyBtn = el('button', { type: 'button', class: 'find-chip', onclick: () => { only = !only; draw(); } });
  const count = el('span', { class: 'muted small' });
  const draw = () => {
    const words = norm(q.value.trim()).split(/\s+/).filter(Boolean);
    let list = (words.length ? findScales(words) : [...SCALES].sort((x, y) => x.name.localeCompare(y.name, 'es')));
    const n = SCALES.filter((x) => isOn(x.id)).length;
    count.textContent = plural(n, 'escala marcada', 'escalas marcadas');
    onlyBtn.classList.toggle('on', only);
    onlyBtn.replaceChildren(...(only ? [icon('check')] : []), 'Solo las marcadas');
    if (only) list = list.filter((x) => isOn(x.id));
    box.replaceChildren(...(list.length ? list.map((x) => {
      const on = isOn(x.id);
      return el('button', { type: 'button', class: `sc-pick-row ${on ? 'on' : ''}`, 'aria-pressed': String(on), onclick: () => { set(x.id, !on); draw(); } },
        icon(on ? 'square-check' : 'square'), el('span', { class: 'n' }, x.name), el('span', { class: 'd' }, x.desc));
    }) : [el('p', { class: 'muted small' }, only ? 'Ninguna marcada.' : 'Sin resultados.')]));
  };
  draw();
  await modal({
    title, cls: 'sc-cls-modal sc-pick-modal', autofocus: false,
    body: [sub ? el('p', { class: 'muted small' }, sub) : null, el('div', { class: 'sc-pick-bar' }, q, onlyBtn), el('div', { class: 'sc-pick-count' }, count,
      onShow ? el('button', { class: 'link', type: 'button', onclick: () => { closeMe(); onShow(); } }, icon('list-checks'), ' Ver en la lista') : null), box],
    actions: [{ label: 'Listo', value: true, primary: true }], onOpen: (_b, close) => { closeMe = () => close(); }
  });
}

/** Organizar (v2.1.0): categorías (pocas, editables) y mis etiquetas, con sus escalas */
async function manageScaleTags() {
  const box = el('div', { class: 'tag-admin sc-tag-admin' });
  let closeMgr = () => {};
  const showFilter = (f) => { V.filter = f; V.q = ''; const q = $('#sc-search'); if (q) q.value = ''; closeMgr(); if (V.openId) ctx.close(); else renderList(); };
  const tagIn = el('input', {
    type: 'text', class: 'sc-newtag-in', placeholder: 'Nueva etiqueta, p. ej. «Guardia»', maxlength: 40, autocomplete: 'off', enterkeyhint: 'done', 'data-own-enter': '', 'aria-label': 'Nombre de la nueva etiqueta',
    onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); addTag(); } }
  });
  const catIn = el('input', {
    type: 'text', class: 'sc-newtag-in', placeholder: 'Nueva categoría', maxlength: 40, autocomplete: 'off', enterkeyhint: 'done', 'data-own-enter': '', 'aria-label': 'Nombre de la nueva categoría',
    onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); addCat(); } }
  });
  const addTag = () => { if (createTag(tagIn.value)) { tagIn.value = ''; render(); } else tagIn.focus(); };
  const addCat = () => {
    const r = ST.addCat(sset(), AREAS, catIn.value);
    if (r.error === 'empty') { catIn.focus(); return; }
    if (r.error === 'dup') { toast(`Ya tienes «${r.dup.name}»`, 'error'); return; }
    if (r.error === 'max') { toast(`Como mucho ${ST.MAX_CATS} categorías visibles: oculta o borra alguna antes`, 'error', 3000); return; }
    saveSet(r.patch); catIn.value = ''; render();
    catScales(cats().find((c) => c.id === r.id));
  };
  const btn = (ic, title, onclick, extra = {}) => el('button', { class: 'icon-btn', type: 'button', title, 'aria-label': title, onclick, ...extra }, icon(ic));
  const catScales = async (c) => {
    if (!c) return;
    await pickScales({
      title: `Escalas de «${c.name}»`, sub: 'Marca las escalas que aparecen al tocar esta categoría arriba de la lista.',
      isOn: (id) => ST.areasOf(sset(), scaleById(id), catIds()).includes(c.id),
      set: (id, on) => { const sc = scaleById(id); if (ST.areasOf(sset(), sc, catIds()).includes(c.id) !== on) saveSet(ST.toggleScaleArea(sset(), sc, c.id, catIds())); },
      onShow: c.hidden ? null : () => showFilter(c.id)
    });
    render();
  };
  const tagScales = async (t) => {
    await pickScales({
      title: `Escalas con «${t.name}»`, sub: 'Marca las escalas que llevan esta etiqueta.',
      isOn: (id) => ST.tagIdsOf(sset(), id).includes(t.id),
      set: (id, on) => saveSet(ST.setTagOn(sset(), t.id, [id], on)),
      onShow: () => showFilter(`t:${t.id}`)
    });
    render();
  };
  const render = () => {
    const s = sset();
    const allIds = SCALES.map((x) => x.id);
    const cl = cats();
    const nVis = cl.filter((c) => !c.hidden).length;
    const catCount = (c) => allIds.filter((id) => ST.areasOf(s, scaleById(id), catIds()).includes(c.id)).length;
    const list = ST.tagList(s);
    const counts = ST.tagCounts(s, allIds);
    const nAreas = ST.changedAreaCount(s);
    box.replaceChildren(...[
      el('div', { class: 'sc-h2 sc-org-h' }, icon('sliders-horizontal'), ` Categorías · ${nVis} de ${ST.MAX_CATS}`),
      el('p', { class: 'muted small' }, 'Los filtros grandes de arriba (pocos). Toca una para elegir sus escalas.'),
      ...cl.map((c, i) => el('div', { class: `tag-row sc-org-row sc-cat-row ${c.hidden ? 'off' : ''}` },
        el('div', { class: 'sc-org-main' }, el('button', { type: 'button', class: 'find-chip sc-cat-name', title: 'Elegir sus escalas', onclick: () => catScales(c) }, el('span', {}, c.name)),
          el('span', { class: 'muted small tag-n' }, c.hidden ? 'oculta' : plural(catCount(c), 'escala', 'escalas'))),
        el('div', { class: 'sc-org-btns' },
        btn('arrow-up', `Subir ${c.name}`, () => { saveSet(ST.moveCat(sset(), AREAS, c.id, -1)); render(); }, { disabled: i === 0 }),
        btn('arrow-down', `Bajar ${c.name}`, () => { saveSet(ST.moveCat(sset(), AREAS, c.id, 1)); render(); }, { disabled: i === cl.length - 1 }),
        btn('pencil', `Renombrar ${c.name}`, () => renameCat(c)),
        btn(c.hidden ? 'eye' : 'eye-off', c.hidden ? `Mostrar ${c.name}` : `Ocultar ${c.name}`, () => hideCat(c)),
        c.custom ? btn('trash-2', `Borrar ${c.name}`, () => delCat(c, catCount(c))) : null))),
      el('div', { class: 'sc-newtag' }, catIn, el('button', { class: 'btn sm', type: 'button', onclick: addCat, disabled: nVis >= ST.MAX_CATS }, icon('plus'), ' Añadir')),
      ST.catsChanged(s) || nAreas ? el('div', { class: 'sc-areas-note' }, el('span', { class: 'muted small' },
        [ST.catsChanged(s) ? 'Has cambiado las categorías' : '', nAreas ? `${ST.catsChanged(s) ? ' y' : 'Has cambiado'} las de ${plural(nAreas, 'escala', 'escalas')}` : ''].join('') + '.'),
      el('button', { class: 'link', type: 'button', onclick: async () => {
        if (!await confirm('Restablecer categorías', 'Vuelven los nombres, el orden y las escalas originales de cada categoría. Tus categorías propias se quedan, pero vacías. Tus etiquetas no cambian.', { okLabel: 'Restablecer' })) return;
        saveSet({ ...ST.resetCats(sset(), AREAS), ...ST.resetAllAreas(sset()) }); render();
      } }, icon('rotate-ccw'), ' Restablecer')) : null,
      el('div', { class: 'sc-h2 sc-org-h' }, icon('tag'), ' Mis etiquetas'),
      el('p', { class: 'muted small' }, 'Tuyas, todas las que quieras: «Guardia», «Residencia», «Para el informe»… Toca una para elegir sus escalas.'),
      ...(list.length ? list.map((t, i) => el('div', { class: 'tag-row sc-org-row' },
        el('div', { class: 'sc-org-main' }, tagChip(t, { title: 'Elegir sus escalas', onclick: () => tagScales(t) }),
          el('span', { class: 'muted small tag-n' }, plural(counts[t.id] || 0, 'escala', 'escalas'))),
        el('div', { class: 'sc-org-btns' },
        btn('arrow-up', `Subir ${t.name}`, () => { saveSet(ST.moveTag(sset(), t.id, -1)); render(); }, { disabled: i === 0 }),
        btn('arrow-down', `Bajar ${t.name}`, () => { saveSet(ST.moveTag(sset(), t.id, 1)); render(); }, { disabled: i === list.length - 1 }),
        btn('palette', `Color de ${t.name}`, () => recolor(t)),
        btn('pencil', `Renombrar ${t.name}`, () => rename(t)),
        btn('trash-2', `Borrar ${t.name}`, () => del(t, counts[t.id] || 0)))))
        : [el('p', { class: 'muted small' }, 'Aún no tienes etiquetas.')]),
      el('div', { class: 'sc-newtag' }, tagIn, el('button', { class: 'btn sm primary', type: 'button', onclick: addTag }, icon('plus'), ' Crear'))].filter(Boolean));
  };
  const renameCat = async (c) => {
    const v = await prompt('Renombrar categoría', c.name, { okLabel: 'Guardar' });
    if (v == null) return;
    const r = ST.renameCat(sset(), AREAS, c.id, v);
    if (r.error === 'dup') { toast(`Ya tienes «${r.dup.name}»`, 'error'); return; }
    if (r.patch) { saveSet(r.patch); render(); }
  };
  const hideCat = (c) => {
    const r = ST.toggleHideCat(sset(), AREAS, c.id);
    if (r.error === 'max') { toast(`Como mucho ${ST.MAX_CATS} categorías visibles: oculta otra antes`, 'error', 3000); return; }
    if (!c.hidden && V.filter === c.id) V.filter = 'all';
    saveSet(r.patch); render();
  };
  const delCat = async (c, n) => {
    if (!await confirm('Borrar categoría', `¿Borrar «${c.name}»?${n ? ` Se quitará de ${plural(n, 'escala', 'escalas')} (las escalas no se borran).` : ''}`, { okLabel: 'Borrar', danger: true })) return;
    if (V.filter === c.id) V.filter = 'all';
    saveSet(ST.deleteCat(sset(), AREAS, c.id)); render();
  };
  const rename = async (t) => {
    const v = await prompt('Renombrar etiqueta', t.name, { okLabel: 'Guardar' });
    if (v == null) return;
    const r = ST.renameTag(sset(), t.id, v);
    if (r.error === 'dup') { toast(`Ya tienes «${r.dup.name}»`, 'error'); return; }
    saveSet(r.patch); render();
  };
  const recolor = async (t) => {
    const c = await colorPicker(`Color de «${t.name}»`, ST.SCALE_TAG_COLORS, 'label');
    if (c === undefined) return;
    saveSet(ST.recolorTag(sset(), t.id, c)); render();
  };
  const del = async (t, n) => {
    if (!await confirm('Borrar etiqueta', `¿Borrar «${t.name}»?${n ? ` Se quitará de ${plural(n, 'escala', 'escalas')} (las escalas no se borran).` : ''}`, { okLabel: 'Borrar', danger: true })) return;
    if (V.filter === `t:${t.id}`) V.filter = 'all';
    saveSet(ST.deleteTag(sset(), t.id)); render();
    toast(`Etiqueta «${t.name}» borrada`, 'ok', 1600);
  };
  render();
  await modal({
    title: 'Organizar escalas', body: [box],
    cls: 'sc-cls-modal sc-org-modal', autofocus: false, actions: [{ label: 'Cerrar' }], onOpen: (_b, close) => { closeMgr = () => close(); }
  });
  renderScales();
}

/** Llamar cuando cambian los ajustes comunes (favoritas desde otro dispositivo) */
export function scalesSettingsChanged() { if (V.built && document.getElementById('app')?.dataset.section === 'scales') renderList(); }

/** Olvida las respuestas, la búsqueda y la escala abierta (al salir o al volver a Inicio) */
export function clearScales() {
  V.sel = {}; V.w = W0(); V.openId = null; V.q = ''; V.filter = 'all';
  const i = document.getElementById('sc-search');
  if (i) i.value = '';
}

/** Se muestra la sección (id = escala abierta o null = lista) */
export function scalesShown(id) {
  build();
  const sc = id ? scaleById(id) : null;
  if ((sc?.id || null) !== V.openId) { V.sel = {}; V.w = W0(); V.openId = sc?.id || null; $('#sc-scroll').scrollTop = 0; if (sc) pushRecent(sc.id); }
  renderScales();
}

// ---------- Tarjeta para Buscar ----------
export function scaleCard(sc, { onOpen }) {
  return el('div', { class: 'note-card scale-card', role: 'button', tabindex: '0', onclick: () => onOpen(sc.id), onkeydown: (e) => { if (e.key === 'Enter') onOpen(sc.id); } },
    el('div', { class: 't' }, isFav(sc.id) ? icon('star', 'fav-mark') : null, el('span', {}, sc.name)),
    el('div', { class: 's' }, sc.desc),
    el('div', { class: 'm' }, icon('gauge'), el('span', {}, `Escalas · ${sc.full}`)));
}
export const scaleSearch = (words) => findScales(words);

// ---------- Estructura ----------
function build() {
  if (V.built) return;
  V.built = true;
  const box = $('#scales');
  const search = el('input', {
    type: 'search', id: 'sc-search', placeholder: 'Busca una escala o herramienta', autocomplete: 'off', enterkeyhint: 'search', 'aria-label': 'Buscar escala',
    oninput: (e) => { V.q = e.target.value; renderList(); },
    onkeydown: (e) => { if (e.key === 'Enter') { const f = listed()[0]; if (f) { e.target.blur(); ctx.open(f.id); } } }
  });
  box.replaceChildren(
    el('div', { class: 'home-head sc-head' },
      el('button', { class: 'icon-btn sc-back', type: 'button', id: 'sc-back', 'aria-label': 'Volver a la lista', title: 'Volver a la lista', onclick: () => ctx.close() }, icon('arrow-left')),
      el('h2', { id: 'sc-title' }),
      el('span', { class: 'spacer' }),
      el('button', { class: 'btn sm sc-tagsbtn', type: 'button', id: 'sc-tagsbtn', title: 'Organizar categorías y etiquetas', onclick: () => manageScaleTags() }, icon('sliders-horizontal'), el('span', {}, ' Organizar')),
      el('button', { class: 'icon-btn sc-fav', type: 'button', id: 'sc-fav', onclick: () => V.openId && toggleFav(V.openId) }, icon('star'))),
    el('div', { class: 'sc-body' },
      el('div', { class: 'sc-listpane' },
        el('div', { class: 'sc-searchbar' }, search, el('div', { class: 'find-filters sc-filters', id: 'sc-filters', role: 'tablist', 'aria-label': 'Filtrar escalas' })),
        el('div', { class: 'sc-list', id: 'sc-list' })),
      el('div', { class: 'sc-detail' },
        el('div', { class: 'sc-scroll', id: 'sc-scroll' }, el('div', { class: 'sc-inner', id: 'sc-inner' })),
        el('div', { class: 'sc-result', id: 'sc-result', 'aria-live': 'polite' }))));
}

function listed() {
  const words = norm(V.q.trim()).split(/\s+/).filter(Boolean);
  let list = findScales(words);
  const s = sset();
  if (V.filter.startsWith('t:') && !ST.tagById(s, V.filter.slice(2))) V.filter = 'all';
  if (V.filter === 'fav') list = list.filter((x) => isFav(x.id));
  else if (V.filter.startsWith('t:')) { const id = V.filter.slice(2); list = list.filter((x) => ST.tagIdsOf(s, x.id).includes(id)); }
  else if (V.filter.startsWith('s:')) { const sc = V.filter.slice(2); list = list.filter((x) => (x.scope || []).includes(sc)); }
  else if (V.filter !== 'all') list = list.filter((x) => areasFor(x).includes(V.filter));
  if (!words.length) {
    const f = favs();
    list.sort((a, b) => (f.includes(b.id) - f.includes(a.id)) || a.name.localeCompare(b.name, 'es'));
  }
  return list;
}

export function renderScales() {
  if (!V.built) return;
  const sc = scaleById(V.openId);
  $('#scales').classList.toggle('open', !!sc);
  $('#sc-title').replaceChildren(icon('gauge'), el('span', {}, sc ? sc.name : 'Escalas'));
  $('#sc-title').classList.toggle('in-detail', !!sc);
  const fb = $('#sc-fav');
  fb.classList.toggle('hidden', !sc);
  $('#scales').classList.toggle('has-tags', ST.tagList(sset()).length > 0);
  if (sc) {
    const on = isFav(sc.id);
    fb.classList.toggle('on', on);
    fb.title = on ? 'Quitar de favoritas' : 'Añadir a favoritas';
    fb.setAttribute('aria-label', fb.title);
    fb.setAttribute('aria-pressed', String(on));
  }
  renderList();
  renderDetail();
}

function renderList() {
  if (!V.view) { try { V.view = localStorage.getItem('drfolio.scView') === 'type' ? 'type' : 'area'; } catch { V.view = 'area'; } }
  const fav = favs();
  const chip = (id, label) => el('button', {
    class: `find-chip ${V.filter === id ? 'on' : ''}`, type: 'button', role: 'tab', 'aria-selected': String(V.filter === id),
    onclick: () => { V.filter = id; renderList(); }
  }, label);
  const s = sset();
  const tags = ST.tagList(s);
  const tchip = (t) => tagChip(t, {
    class: `find-chip ${V.filter === `t:${t.id}` ? 'on' : ''}`, role: 'tab', 'aria-selected': String(V.filter === `t:${t.id}`),
    onclick: () => { V.filter = `t:${t.id}`; renderList(); }
  }, icon('tag'), el('span', {}, t.name));
  const list = listed();
  if (V.filter !== 'all' && V.filter !== 'fav' && !/^[ts]:/.test(V.filter) && !visCats().some((c) => c.id === V.filter)) V.filter = 'all';
  const catOn = visCats().find((c) => c.id === V.filter);
  $('#sc-filters').replaceChildren(chip('all', 'Todas'), chip('fav', [icon('star'), ' Favoritas']), ...SCOPES.map((a) => chip('s:' + a.id, a.name)),
    ...(catOn ? [chip(catOn.id, [catOn.name, el('span', { class: 'sc-cn' }, '×')])] : []),
    ...(tags.length ? [el('span', { class: 'sc-fsep', 'aria-hidden': 'true' })] : []), ...tags.map(tchip),
    el('button', { class: 'find-chip sc-addtag', type: 'button', title: 'Organizar categorías y etiquetas', onclick: () => manageScaleTags() },
      icon('sliders-horizontal'), ' Organizar'));
  const on2 = $('#sc-filters .find-chip.on');
  if (on2 && V.filterScroll !== V.filter) { V.filterScroll = V.filter; on2.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  const row = (sc) => {
    const on = fav.includes(sc.id);
    const mine = ST.tagsOf(s, sc.id);
    return el('div', { class: `sc-row ${sc.id === V.openId ? 'active' : ''}` },
      el('button', { class: 'sc-row-main', type: 'button', onclick: () => ctx.open(sc.id) },
        el('span', { class: 'n' }, typeOf(sc) !== 'scale' ? icon(TYPES.find((t) => t.id === typeOf(sc)).ic, 'sc-ty') : null, sc.name), el('span', { class: 'd' }, sc.desc),
        mine.length ? el('span', { class: 'sc-row-tags' }, ...mine.map((t) => tagChip(t, { class: 'xs' }))) : null),
      el('button', {
        class: `icon-btn sc-row-tag ${mine.length ? 'on' : ''}`, type: 'button', title: 'Etiquetas', 'aria-label': `Etiquetas de ${sc.name}`,
        onclick: () => openClassify(sc.id)
      }, icon('tag')),
      el('button', {
        class: `icon-btn sc-row-star ${on ? 'on' : ''}`, type: 'button', title: on ? 'Quitar de favoritas' : 'Añadir a favoritas',
        'aria-label': `${on ? 'Quitar de' : 'Añadir a'} favoritas: ${sc.name}`, 'aria-pressed': String(on), onclick: () => toggleFav(sc.id)
      }, icon('star')));
  };
  const words = norm(V.q.trim()).split(/\s+/).filter(Boolean);
  // v2.2.0: sin buscar y en «Todas», la lista va por secciones: Favoritas y cada categoría (en su orden), plegables
  let rows;
  const grouped = (V.filter === 'all' || V.filter.startsWith('s:')) && !words.length;
  const scopeF = V.filter.startsWith('s:') ? V.filter.slice(2) : null;
  const toolsHere = TOOLS.filter((x) => !scopeF || (x.scope || ['urg', 'ap']).includes(scopeF));
  if (grouped) {
    const vc = visCats();
    const groups = [];
    const byType = V.view === 'type';
    const favList = list.filter((x) => fav.includes(x.id));
    if (favList.length) groups.push({ id: 'fav', name: 'Favoritas', ic: 'star', items: favList });
    const rec = recents().map(scaleById).filter((x) => x && list.includes(x));
    if (rec.length) groups.push({ id: 'rec', name: 'Usadas hace poco', ic: 'history', items: rec });
    // Cada categoría con todas sus escalas (una escala puede estar en varias; mismo nº que en el filtro de arriba)
    if (byType) {
      for (const t of TYPES) {
        const items = t.id === 'app' ? toolsHere : list.filter((x) => typeOf(x) === t.id);
        if (items.length) groups.push({ id: 'ty-' + t.id, name: t.name, ic: t.ic, items, tools: t.id === 'app' });
      }
    } else {
      for (const c of vc) {
        const items = list.filter((x) => areasFor(x).includes(c.id));
        const tl = toolsHere.filter((x) => x.area === c.id);
        if (items.length || tl.length) groups.push({ id: c.id, name: c.name, items, extra: tl });
      }
      const other = list.filter((x) => !areasFor(x).length);
      if (other.length) groups.push({ id: 'other', name: 'Sin categoría', items: other });
    }
    V.secOpen = V.secOpen || {};
    rows = groups.map((g) => {
      const open = V.secOpen[g.id] ?? false;
      return el('details', { class: 'sc-sec', open, ontoggle: (e) => { V.secOpen[g.id] = e.currentTarget.open; } },
        el('summary', {}, icon(g.ic || 'folder'), el('span', { class: 'sc-sec-t' }, g.name), el('span', { class: 'sc-sec-n' }, String(g.items.length + (g.extra?.length || 0))), icon('chevron-down', 'sc-sec-chev')),
        el('div', { class: 'sc-sec-body' }, ...(g.tools ? g.items.map(toolLink) : g.items.map(row)), ...(g.extra || []).map(toolLink)));
    });
    rows = [el('div', { class: 'sc-secs' }, ...rows)];
    rows.unshift(el('div', { class: 'sc-viewseg', role: 'tablist', 'aria-label': 'Agrupar' },
      ...[['area', 'Por aparato'], ['type', 'Por tipo']].map(([v, t]) => el('button', {
        type: 'button', role: 'tab', class: (V.view === v) ? 'on' : '', 'aria-selected': String(V.view === v),
        onclick: () => { V.view = v; try { localStorage.setItem('drfolio.scView', v); } catch {} renderList(); }
      }, t))));

  } else rows = list.map(row);
  const ext = V.filter === 'all' ? (words.length ? searchExternal(words) : []) : [];
  const extBox = ext.length ? [el('div', { class: 'sc-ext' }, el('div', { class: 'sc-h2' }, 'Con derechos de autor (solo enlace)'),
    ...ext.map((x) => el('a', { class: 'sc-ext-a', href: x.url, target: '_blank', rel: 'noopener noreferrer' }, icon('external-link'), el('span', {}, x.name))))] : [];
  const tools = words.length ? (V.filter === 'all' ? searchTools(words) : []) : (grouped ? [] : TOOLS.filter((x) => V.filter === x.area));
  if (tools.length) extBox.unshift(el('div', { class: 'sc-ext' }, el('div', { class: 'sc-h2' }, 'Herramientas externas'), ...tools.map(toolLink)));
  const tagF = V.filter.startsWith('t:') ? ST.tagById(s, V.filter.slice(2)) : null;
  const empty = V.filter === 'fav' && !V.q.trim() ? 'Aún no tienes favoritas: toca ☆ junto a una escala.'
    : tagF && !V.q.trim() ? `Aún no hay escalas con «${tagF.name}»: toca la etiqueta junto a una escala para ponérsela.`
      : V.q.trim() ? `Sin resultados para «${V.q.trim()}».` : 'No hay escalas en este filtro.';
  $('#sc-list').replaceChildren(...(rows.length || extBox.length ? [...rows, ...extBox] : [el('div', { class: 'list-empty' }, empty)]));
}

// Usadas hace poco (solo en este dispositivo)
function recents() { try { return JSON.parse(localStorage.getItem('drfolio.scRecent') || '[]').slice(0, 5); } catch { return []; } }
function pushRecent(id) { try { localStorage.setItem('drfolio.scRecent', JSON.stringify([id, ...recents().filter((x) => x !== id)].slice(0, 5))); } catch {} }

// Herramienta externa: «Web» y «App» (la tienda de este dispositivo: abre la app si ya está instalada)
function toolLink(x) {
  const ua = navigator.userAgent || '';
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const android = /Android/.test(ua);
  const shop = ios ? x.ios : android ? x.android : (x.ios || x.android);
  // iPhone: «App» abre la app directamente con un Atajo («Abrir app»), si está activado en este dispositivo
  const key = 'drfolio.scAtajo.' + x.name;
  let atajo = false; try { atajo = ios && localStorage.getItem(key) === '1'; } catch {}
  const a = (href, ic, t, cls) => el('a', { class: `btn sm ${cls || ''}`, href, target: '_blank', rel: 'noopener noreferrer' }, icon(ic), ' ', t);
  const app = atajo ? el('a', { class: 'btn sm primary', href: 'shortcuts://run-shortcut?name=' + encodeURIComponent(x.shortcut || x.name) }, icon('smartphone'), ' App')
    : shop ? a(shop, 'smartphone', 'App', 'primary') : null;
  const more = ios && x.shortcut ? el('button', { class: 'icon-btn', type: 'button', title: 'Abrir la app directamente', 'aria-label': `Opciones de ${x.name}`, onclick: () => atajoSetup(x, key) }, icon('ellipsis')) : null;
  return el('div', { class: 'sc-tool' },
    el('span', { class: 'sc-tool-t' }, el('b', {}, icon('smartphone', 'sc-ty'), x.name), el('small', {}, x.desc)),
    el('span', { class: 'sc-tool-b' }, x.url ? a(x.url, 'globe', 'Web') : null, app, more));
}
function atajoSetup(x, key) {
  let on = false; try { on = localStorage.getItem(key) === '1'; } catch {}
  const name = x.shortcut || x.name;
  modal({
    title: `Abrir ${x.name} directamente`,
    body: el('div', { class: 'sc-atajo' },
      el('p', {}, 'Desde una web no se puede abrir otra app del iPhone directamente. Se hace con un Atajo (una sola vez):'),
      el('ol', {},
        el('li', {}, 'Abre la app «Atajos» y toca ＋.'),
        el('li', {}, 'Añade la acción «Abrir app» y elige ', el('b', {}, x.name), '.'),
        el('li', {}, 'Llama al atajo exactamente ', el('b', {}, `«${name}»`), ' y guárdalo.'),
        el('li', {}, 'Vuelve aquí y toca «Ya lo tengo».')),
      el('p', { class: 'muted' }, 'Desde entonces, «App» abre ', x.name, ' al momento (iOS puede enseñar Atajos un instante).'),
      x.ios ? el('a', { class: 'btn sm', href: x.ios, target: '_blank', rel: 'noopener noreferrer' }, icon('smartphone'), ' Ver en la App Store') : null),
    actions: [
      on ? { label: 'Volver a la App Store', value: 'off' } : null,
      { label: on ? 'Hecho' : 'Ya lo tengo', primary: true, value: 'on' }
    ].filter(Boolean)
  }).then((v) => {
    try { if (v === 'on') localStorage.setItem(key, '1'); else if (v === 'off') localStorage.removeItem(key); } catch {}
    if (v) renderList();
  });
}

// ---------- Escala abierta ----------
const ptsTxt = (p) => (p > 0 ? `+${fmtN(p)}` : fmtN(p));

function renderDetail() {
  const sc = scaleById(V.openId);
  const inner = $('#sc-inner');
  const res = $('#sc-result');
  if (!sc) {
    inner.replaceChildren(el('div', { class: 'sc-empty' }, el('p', { class: 'big' }, icon('gauge')),
      el('p', {}, 'Elige una escala de la lista.'), el('p', { class: 'small muted' }, 'Las respuestas no se guardan: se borran al salir.')));
    res.replaceChildren(); res.className = 'sc-result hidden';
    return;
  }
  if (sc.tool === 'weight') { renderWeightTool(sc); return; }
  const r = evaluate(sc, V.sel);
  const items = visibleItems(sc, r.sel);
  const blocks = [];
  blocks.push(el('div', { class: 'sc-top' }, el('h3', {}, sc.full), el('p', { class: 'muted' }, sc.desc),
    sc.updated ? el('p', { class: 'sc-upd' }, icon('calendar-check'), ` Actualizada: ${sc.updated}`) : null, tagRow(sc)));
  for (const it of items) {
    if (it.head) blocks.push(el('div', { class: 'sc-h2' }, it.head));
    blocks.push(it.kind === 'check' ? checkItem(sc, it) : it.kind === 'num' ? numItem(sc, it, r) : choiceItem(sc, it, r));
  }
  if (sc.fillZero && r.missing.length && r.missing.length < items.length) {
    blocks.push(el('button', {
      class: 'btn sm sc-fill', type: 'button',
      onclick: () => { for (const it of r.missing) { const i = it.opts.findIndex((o) => o.p === 0); if (i >= 0) V.sel[it.id] = i; } renderDetail(); }
    }, `Lo que falta (${r.missing.length}) = normal (0)`));
  }
  // Interpretación completa (se repinta sola al escribir números: liveUpdate)
  blocks.push(el('div', { id: 'sc-live' }, ...interpBlock(r)));
  // Interpretación de todos los tramos (referencia)
  const cuts = sc.bands?.length ? sc.bands : sc.cuts;
  if (cuts?.length) {
    blocks.push(el('details', { class: 'sc-bands' }, el('summary', {}, 'Puntos de corte'),
      el('ul', {}, ...cuts.map((b) => el('li', { class: `lv-${b.level}` }, el('b', {}, b.label), b.text ? ` — ${b.text}` : '')))));
  }
  if (sc.notes?.length) blocks.push(el('div', { class: 'sc-notes' }, el('div', { class: 'sc-h2' }, 'A tener en cuenta'), el('ul', {}, ...sc.notes.map((x) => el('li', {}, x)))));
  // v2.11.0: apuntes y prerredactados que la enlazan o la nombran
  const ap = ctx.appears ? ctx.appears(sc.id) : [];
  if (ap.length) {
    const nTimes = ap.reduce((t, x) => t + x.count, 0);
    blocks.push(el('details', { class: 'sc-appears' },
      el('summary', {}, icon('link'), el('span', {}, `Aparece en ${ap.length} ${ap.length === 1 ? 'documento' : 'documentos'}`), el('span', { class: 'muted small' }, ` · ${nTimes} ${nTimes === 1 ? 'vez' : 'veces'}`)),
      el('div', { class: 'sc-ap-list' }, ...ap.map((x) => el('button', { class: 'sc-ap-row', type: 'button', onclick: () => ctx.jump?.(x) },
        icon(x.kind === 'n' ? (x.quick ? 'zap' : 'notebook-text') : 'clipboard-list'), el('span', { class: 'sc-ap-t' }, x.title),
        x.count > 1 ? el('span', { class: 'muted small' }, `×${x.count}`) : null, icon('arrow-right'))))));
  }
  const rel = (sc.links || []).map(scaleById).filter(Boolean);
  if (rel.length) {
    blocks.push(el('div', { class: 'sc-links' }, el('div', { class: 'sc-h2' }, 'Ver también'),
      el('div', { class: 'sc-link-row' }, ...rel.map((x) => el('button', { class: 'btn sm sc-link', type: 'button', onclick: () => ctx.open(x.id) }, icon('gauge'), el('span', {}, x.name))))));
  }
  blocks.push(el('div', { class: 'sc-source' }, el('div', { class: 'sc-h2' }, 'Fuente'),
    ...sc.source.map((s) => el('p', {}, s.text, ' ', el('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer' }, icon('external-link'), ' Ver')))));
  blocks.push(el('p', { class: 'sc-priv muted small' }, icon('lock'), ' No se guarda nada: las respuestas se borran al salir de la escala.'));
  inner.replaceChildren(...blocks);
  renderResult(sc, r);
}

/** Fila de etiquetas bajo el título: las tuyas (color), las categorías (gris) y el botón para cambiarlas */
function tagRow(sc) {
  const s = sset();
  const mine = ST.tagsOf(s, sc.id);
  return el('div', { class: 'sc-tagrow' },
    ...mine.map((t) => tagChip(t, { onclick: () => { V.filter = `t:${t.id}`; ctx.close(); } }, icon('tag'), el('span', {}, t.name))),
    ...areasFor(sc).map((a) => el('button', { type: 'button', class: 'sc-area-chip', title: `Ver las de ${areaName(a)}`, onclick: () => { V.filter = a; ctx.close(); } }, areaName(a))),
    el('button', { class: 'sc-tag-add', type: 'button', onclick: () => openClassify(sc.id) }, icon(mine.length ? 'pencil' : 'plus'), mine.length ? ' Etiquetas' : ' Etiqueta'));
}

function interpBlock(r) {
  if (!r.done) return [];
  return [el('div', { class: `sc-interp lv-${r.level}` },
    el('div', { class: 'sc-interp-l' }, r.label),
    r.text ? el('p', {}, r.text) : null,
    ...r.extra.map((x) => el('p', { class: 'sc-extra' }, x)))];
}

/** Al escribir un número: repinta el resultado, la interpretación y el aviso del campo sin perder el foco */
function liveUpdate(sc, it) {
  const r = evaluate(sc, V.sel);
  $('#sc-live')?.replaceChildren(...interpBlock(r));
  const box = document.querySelector(`#sc-inner [data-it="${CSS.escape(it.id)}"]`);
  if (box) {
    const x = numValue(it, V.sel);
    box.classList.toggle('done', x.val != null);
    box.classList.toggle('bad', x.bad);
    const msg = box.querySelector('.sc-nerr');
    if (msg) msg.textContent = x.bad ? `Fuera de rango o no válido: ${numRange(it, V.sel)}` : '';
  }
  renderResult(sc, r);
}

function numItem(sc, it, r) {
  const x = numValue(it, r.sel);
  const input = el('input', {
    type: 'text', inputmode: 'decimal', autocomplete: 'off', enterkeyhint: 'next', placeholder: '—', value: x.txt,
    'aria-label': `${it.label} (${x.unit || ''})`, maxlength: 7,
    oninput: (e) => { V.sel[it.id] = e.target.value; liveUpdate(sc, it); },
    onkeydown: (e) => {
      if (e.key !== 'Enter') return;
      const all = [...document.querySelectorAll('#sc-inner .sc-num input')];
      const nx = all[all.indexOf(e.target) + 1];
      if (nx) nx.focus(); else e.target.blur();
    }
  });
  const unit = it.units
    ? el('div', { class: 'sc-units', role: 'radiogroup', 'aria-label': `Unidad de ${it.label}` }, ...it.units.map((u, i) => el('button', {
      type: 'button', class: `sc-unit ${x.ui === i ? 'on' : ''}`, role: 'radio', 'aria-checked': String(x.ui === i),
      onclick: () => { V.sel[`${it.id}~u`] = i; renderDetail(); }
    }, u.u)))
    : el('span', { class: 'sc-unit-t' }, it.unit);
  return el('div', { class: `sc-item sc-num ${x.val != null ? 'done' : ''} ${x.bad ? 'bad' : ''}`, dataset: { it: it.id } },
    el('div', { class: 'sc-q' }, el('span', { class: 'sc-ql' }, it.label)),
    el('div', { class: 'sc-nrow' }, input, unit),
    el('div', { class: 'sc-help muted small' }, it.help ? `${it.help} · ` : '', `De ${numRange(it, r.sel).slice(3)}`),
    el('div', { class: 'sc-nerr', 'aria-live': 'polite' }, x.bad ? `Fuera de rango o no válido: ${numRange(it, r.sel)}` : ''));
}

function choiceItem(sc, it, r) {
  const cur = r.sel[it.id];
  const answered = cur != null;
  const p = answered ? it.opts[cur].p : null;
  return el('div', { class: `sc-item ${answered ? 'done' : ''}`, dataset: { it: it.id } },
    el('div', { class: 'sc-q' }, el('span', { class: 'sc-ql' }, it.label),
      answered && !it.noScore && !sc.noScore ? el('span', { class: 'sc-qv' }, fmtN(p)) : null),
    it.help ? el('div', { class: 'sc-help muted small' }, it.help) : null,
    el('div', { class: `sc-opts ${it.grid === 'num' ? `num n${it.opts.length}` : ''} ${it.opts.some((o) => o.d) ? 'desc' : ''} ${it.opts.length <= 3 && !it.opts.some((o) => o.d || o.t.length > 22) ? 'few' : ''}`, role: 'radiogroup', 'aria-label': it.label },
      ...it.opts.map((o, i) => el('button', {
        class: `sc-opt ${cur === i ? 'on' : ''}`, type: 'button', role: 'radio', 'aria-checked': String(cur === i),
        onclick: () => { V.sel[it.id] = i; renderDetail(); }
      }, el('span', { class: 't' }, o.t), o.d ? el('span', { class: 'd' }, o.d) : null,
      it.noScore || sc.noScore || it.grid === 'num' ? null : el('span', { class: 'p' }, fmtN(o.p))))));
}

function checkItem(sc, it) {
  const on = !!V.sel[it.id];
  const p = it.p ?? 1;
  return el('button', {
    class: `sc-check ${on ? 'on' : ''} ${p < 0 ? 'neg' : ''}`, type: 'button', role: 'checkbox', 'aria-checked': String(on), dataset: { it: it.id },
    onclick: () => { if (on) delete V.sel[it.id]; else V.sel[it.id] = true; renderDetail(); }
  }, el('span', { class: 'box' }, on ? icon('check') : null), el('span', { class: 't' }, it.label),
  sc.noScore ? null : el('span', { class: 'p' }, sc.checkLabel ? (on ? sc.checkLabel : '') : ptsTxt(p)));
}

function renderResult(sc, r) {
  const res = $('#sc-result');
  const total = visibleItems(sc, r.sel).filter((i) => i.kind === 'choice' || (i.kind === 'num' && !i.optional)).length;
  const mx = maxScore(sc, r.sel);
  res.className = `sc-result ${r.done ? `lv-${r.level}` : 'pending'}`;
  const score = r.done && r.big != null ? el('div', { class: 'sc-score sc-big' }, el('b', {}, r.big), el('span', {}, r.bigUnit || ''))
    : sc.calc ? el('div', { class: 'sc-score sc-big' }, el('b', {}, '—'))
      : sc.noScore ? null : el('div', { class: 'sc-score' }, el('b', {}, fmtN(r.score)),
    el('span', {}, sc.unit === 'errores' ? (r.score === 1 ? 'error' : 'errores') : sc.unit === 'criterios' ? (r.score === 1 ? 'criterio' : 'criterios') : mx != null ? `/ ${fmtN(mx)}` : ''));
  const label = r.done
    ? el('div', { class: 'sc-rl' }, el('b', {}, r.label), r.text ? el('span', { class: 'sc-rt' }, r.text) : null)
    : el('div', { class: 'sc-rl' }, el('b', {}, r.bad.length ? `Revisa ${r.bad.length === 1 ? 'un dato' : `${r.bad.length} datos`}` : `Faltan ${r.missing.length} de ${total}`),
      el('button', { class: 'link sc-next', type: 'button', onclick: () => goMissing(r) }, 'Ir a la siguiente'));
  const line = r.done ? copyText(sc, V.sel) : '';
  const copy = el('button', {
    class: 'btn primary sc-copy', type: 'button', disabled: !line, title: line || 'Completa la escala para copiar',
    onclick: (e) => ctx.copy(line, e.currentTarget)
  }, icon('copy'), el('span', {}, ' Copiar'));
  const reset = el('button', {
    class: 'icon-btn sc-reset', type: 'button', title: 'Borrar respuestas', 'aria-label': 'Borrar respuestas',
    disabled: !Object.keys(V.sel).length, onclick: () => { V.sel = {}; renderDetail(); $('#sc-scroll').scrollTop = 0; toast('Respuestas borradas', '', 1400); }
  }, icon('rotate-ccw'));
  res.replaceChildren(score || el('span'), label, el('div', { class: 'sc-ract' }, reset, copy));
}

function goMissing(r) {
  const it = r.missing[0];
  const box = it && document.querySelector(`#sc-inner [data-it="${CSS.escape(it.id)}"]`);
  if (!box) return;
  box.scrollIntoView({ behavior: 'smooth', block: 'center' });
  box.querySelector('input')?.focus({ preventScroll: true });
  box.classList.add('flash');
  setTimeout(() => box.classList.remove('flash'), 1200);
}

// ---------- Peso pediátrico (v1.67.0): por talla (fórmulas Bilbao) · por edad · aproximado ----------
// Nada se guarda: V.w vive en memoria y se borra como las respuestas de las escalas.
const kgTxt = (v) => String(Math.round(v * 100) / 100).replace('.', ',');
function scaleFoot(sc) {
  return [
    el('details', { class: 'sc-bands' }, el('summary', {}, 'A tener en cuenta'), el('ul', {}, ...sc.notes.map((x) => el('li', {}, x)))),
    el('div', { class: 'sc-source' }, el('div', { class: 'sc-h2' }, 'Fuente'),
      ...sc.source.map((s) => el('p', {}, s.text, ' ', el('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer' }, icon('external-link'), ' Ver')))),
    el('p', { class: 'sc-priv muted small' }, icon('lock'), ' No se guarda nada: se borra al salir.')];
}
function renderWeightTool(sc) {
  const w = V.w;
  const seg = (k, ic, t) => el('button', {
    type: 'button', class: `wp-seg ${w.mode === k ? 'on' : ''}`, 'aria-pressed': String(w.mode === k),
    onclick: () => { if (w.mode !== k) { w.mode = k; renderWeightTool(sc); } }
  }, icon(ic), el('span', {}, t));
  const num = (key, label, max, mode = 'numeric') => el('input', {
    type: 'text', inputmode: mode, maxlength: max, placeholder: '—', 'aria-label': label, autocomplete: 'off', value: w[key],
    oninput: (e) => { w[key] = e.target.value; weightResult(sc); },
    onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); }
  });
  let panel, first = null;
  if (w.mode === 'height') {
    first = num('cm', 'Talla en cm', 5, 'decimal');
    const chips = BUILDS.map(([k, t]) => el('button', {
      type: 'button', class: `sc-opt ${w.build === k ? 'on' : ''}`, role: 'radio', 'aria-checked': String(w.build === k), 'data-b': k,
      onclick: () => { w.build = k; for (const c of chips) { const on = c.dataset.b === k; c.classList.toggle('on', on); c.setAttribute('aria-checked', String(on)); } weightResult(sc); }
    }, el('span', { class: 't' }, t)));
    panel = [
      el('div', { class: 'sc-item done' }, el('div', { class: 'sc-q' }, el('span', { class: 'sc-ql' }, 'Talla')),
        el('div', { class: 'wp-est sc-wnum' }, el('label', {}, first, el('span', {}, 'cm'))),
        el('div', { class: 'sc-help muted small' }, 'De 55 a 139,9 cm')),
      el('div', { class: 'sc-item done' }, el('div', { class: 'sc-q' }, el('span', { class: 'sc-ql' }, 'Complexión (a ojo)')),
        el('div', { class: 'sc-opts few', role: 'radiogroup', 'aria-label': 'Complexión' }, ...chips))];
  } else if (w.mode === 'age') {
    first = num('years', 'Años', 2);
    panel = [el('div', { class: 'sc-item done' }, el('div', { class: 'sc-q' }, el('span', { class: 'sc-ql' }, 'Edad')),
      el('div', { class: 'wp-est sc-wnum' }, el('label', {}, first, el('span', {}, 'años')), el('label', {}, num('months', 'Meses', 2), el('span', {}, 'meses'))),
      el('div', { class: 'sc-help muted small' }, 'De 0 a 14 años. Menos fiable que por talla.'))];
  } else {
    panel = [el('div', { class: 'wp-list sc-wtypes' }, ...PED_TYPES.map(([n, r, v], i) => el('button', {
      type: 'button', class: `wp-type ${w.type === i ? 'on' : ''}`, 'data-i': i,
      onclick: () => { w.type = i; for (const b of document.querySelectorAll('#sc-inner .wp-type')) b.classList.toggle('on', Number(b.dataset.i) === i); weightResult(sc); }
    }, el('span', { class: 'wp-tn' }, el('b', {}, n), el('small', {}, r)), el('span', { class: 'wp-kg' }, `${kgTxt(v)} kg`))))];
  }
  $('#sc-inner').replaceChildren(
    el('div', { class: 'sc-top' }, el('h3', {}, sc.full), el('p', { class: 'muted' }, sc.desc)),
    el('div', { class: 'wp-segs sc-wsegs', role: 'group', 'aria-label': 'Cómo estimar el peso' },
      seg('height', 'arrow-up', 'Por talla'), seg('age', 'calculator', 'Por edad'), seg('approx', 'list', 'Aproximado')),
    ...panel, ...scaleFoot(sc));
  weightResult(sc);
  if (first && !first.value && window.matchMedia('(pointer: fine)').matches) requestAnimationFrame(() => first.focus());
}
function weightResult() {
  const r = estimateWeight(V.w);
  const res = $('#sc-result');
  res.className = `sc-result sc-wres ${r.kg ? 'lv-info' : 'pending'}`;
  const any = V.w.cm || V.w.years || V.w.months || V.w.type != null || V.w.build !== 'normal';
  const reset = el('button', {
    class: 'icon-btn sc-reset', type: 'button', title: 'Borrar', 'aria-label': 'Borrar', disabled: !any,
    onclick: () => { V.w = { ...W0(), mode: V.w.mode }; renderDetail(); }
  }, icon('rotate-ccw'));
  const copy = el('button', {
    class: 'btn sc-copy', type: 'button', disabled: !r.kg, title: r.line || 'Primero estima el peso', onclick: (e) => ctx.copy(r.line, e.currentTarget)
  }, icon('copy'), el('span', {}, ' Copiar'));
  const use = el('button', {
    class: 'btn primary sc-copy', type: 'button', disabled: !r.kg, title: 'Usar este peso en la calculadora de dosis del Vademécum',
    onclick: () => ctx.useWeight(r.kg, r.src)
  }, icon('pill'), el('span', {}, ' Usar en dosis'));
  res.replaceChildren(
    el('div', { class: 'sc-score' }, el('b', {}, r.kg ? kgTxt(r.kg) : '—'), el('span', {}, 'kg')),
    el('div', { class: 'sc-rl' }, el('b', {}, r.kg ? (V.w.mode === 'approx' ? 'Peso aproximado' : 'Peso estimado') : r.hint),
      r.kg ? el('span', { class: 'sc-rt' }, r.src.replace(/^[^·]*· /, '')) : null),
    el('div', { class: 'sc-ract' }, reset, copy, use));
}

export const scalesCount = () => SCALES.length;
