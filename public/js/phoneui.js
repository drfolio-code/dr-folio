// Teléfonos (v1.78.0): hoja desde abajo en el móvil, panel a la derecha en el ordenador.
// Se abre desde el icono de la cabecera de Inicio, ＋ Crear → «Teléfono» y Buscar. Lógica en phones.js.
import { store, put, patch, remove, newId } from './store.js';
import { el, $, debounce, norm } from './util.js';
import { toast, modal, confirm, menu, undoToast } from './ui.js';
import { icon } from './icons.js';
import { saveFile } from './files.js';
import {
  PLACE_KINDS, GENERAL, placeKind, telHref, fmtNum, callable, cleanContact, cleanPlace,
  contactMatches, groupContacts, sortPlaces, contactLine, areaParts, areaTree, cleanArea, parsePhoneImport, contactKey, planMerge,
  sortKey, sortedSeq, seqKey, reorderPlan, sortFavs, rankHits, docRank, docRole, isBusca, autoHighlight, hlFirst, ROLES, autoRank, roleOfRank
} from './phones.js';

let ctx = { copy: async () => {} };
// v1.85.0: `place` = lugar abierto (null = lista de lugares; '' = Generales). Buscar dentro de un lugar busca solo en él.
const V = { q: '', open: false, archOpen: false, closeFn: null, body: null, head: null, search: null, place: null };
// v1.89.0: apartados abiertos solo mientras estás en el lugar (al salir y volver, todos cerrados) y de uno en uno
const openAp = new Set();
try { localStorage.removeItem('drfolio.phOpen'); } catch { /* nada */ }

export function initPhones(c) { ctx = { ...ctx, ...c }; }
const allContacts = () => [...store.contacts.values()];
export const allPlaces = () => [...store.places.values()];
const placeOf = (c) => store.places.get(c.placeId) || GENERAL;
export const placeName = (id) => store.places.get(id)?.name || GENERAL.name;
export const phonesLoaded = () => !!(store.loaded.contacts && store.loaded.places);

// v1.98.0: orden de cada apartado y de Favoritos en settings/phones { sorts: {«lugar|ruta»: 'manual'|'az'}, favSort, favOrder: [ids] }
const phSet = () => store.settings?.get('phones') || {};
function savePhSet(p) {
  const cur = phSet();
  store.settings?.set('phones', { ...cur, ...p, sorts: { ...(cur.sorts || {}), ...(p.sorts || {}) } });
  if (store.uid) put('settings', 'phones', { ...p, updatedAt: Date.now() });
  phonesChanged();
}
const sortMode = (pid, path) => (phSet().sorts?.[sortKey(pid, path)] === 'az' ? 'az' : 'manual');
const FAV_FEW = 3;
const favAllKey = 'drfolio.phFavAll';

/** «Volver al inicio»: se olvida la búsqueda */
export function clearPhones() { V.q = ''; V.archOpen = false; V.place = null; V.wide = false; openAp.clear(); }
/** Datos nuevos: se repinta la hoja si está abierta */
export const phonesChanged = debounce(() => { if (V.open) draw(); }, 60);

// ---------- Hoja ----------
export function openPhones({ q = '' } = {}) {
  if (V.open) { V.q = q || V.q; if (V.search) V.search.value = V.q; draw(); return; }
  V.q = q;
  if (q) V.place = null;
  const search = V.search = el('input', {
    type: 'search', class: 'ph-search', placeholder: 'Buscar teléfono', autocomplete: 'off', enterkeyhint: 'search', 'aria-label': 'Buscar teléfono', value: V.q,
    oninput: debounce((e) => { V.q = e.target.value; if (!V.q.trim()) V.wide = false; draw(); }, 100)
  });
  const tools = el('div', { class: 'ph-tools' },
    search,
    el('button', { class: 'btn sm primary ph-add', type: 'button', title: 'Nuevo teléfono', 'aria-label': 'Nuevo teléfono', onclick: () => editContact(null, V.place !== null ? { placeId: V.place } : {}) }, icon('plus'), el('span', {}, ' Teléfono')),
    el('button', { class: 'icon-btn', type: 'button', title: 'Lugares', 'aria-label': 'Lugares', onclick: (e) => phonesMenu(e.currentTarget) }, icon('ellipsis')));
  V.head = el('div', { class: 'ph-phead', hidden: true });
  V.body = el('div', { class: 'ph-list' });
  V.open = true;
  modal({
    title: 'Teléfonos', cls: 'dsheet phones-sheet', actions: [], autofocus: false,
    body: [V.head, tools, V.body],
    onOpen: (_b, c) => { V.closeFn = c; }
  }).then(() => { clearPhones(); V.open = false; // v1.94.0: al cerrar, se vuelve al punto inicial (lista de lugares, sin búsqueda ni apartados abiertos)
    V.closeFn = null; V.body = null; V.head = null; V.search = null; });
  draw();
}
export function closePhones() { V.closeFn?.(); }

function phonesMenu(anchor) {
  menu(anchor, [
    { icon: 'map-pin', label: 'Lugares…', onClick: () => managePlaces() },
    { icon: 'plus', label: 'Nuevo teléfono', onClick: () => editContact(null) },
    { icon: 'file-up', label: 'Importar lista (archivo)…', onClick: () => importPhones() },
    { icon: 'copy', label: 'Copiar toda la lista', onClick: () => ctx.copy(allText()) },
    { icon: 'trash-2', label: 'Borrar todos los teléfonos…', danger: true, onClick: () => wipeContacts(null) }
  ]);
}
/**
 * v1.86.0: borrar todos los teléfonos (pid = null) o los de un lugar. Con «Deshacer».
 * Al borrarlos todos se quitan también los lugares que no usan Protocolos ni Consentimientos.
 */
async function wipeContacts(pid, { ask = true } = {}) {
  const list = allContacts().filter((c) => pid === null || inPlace(c, pid));
  const pname = pid === null ? '' : pid === '' ? GENERAL.name : store.places.get(pid)?.name || '';
  if (!list.length) { toast('No hay teléfonos que borrar'); return; }
  const usedPlaces = new Set([...store.protocols.values(), ...store.consents.values()].map((d) => d.placeId).filter(Boolean));
  const places = pid === null ? allPlaces().filter((p) => !usedPlaces.has(p.id)) : [];
  const msg = pid === null
    ? `Se borrarán los ${list.length} teléfonos${places.length ? ` y ${places.length} lugar(es) que no usan Protocolos ni Consentimientos` : ''}. Podrás deshacerlo unos segundos.`
    : `Se borrarán los ${list.length} teléfonos de «${pname}» (el lugar se queda, vacío). Podrás deshacerlo unos segundos.`;
  if (ask && !await confirm(pid === null ? 'Borrar todos los teléfonos' : `Vaciar «${pname}»`, msg, { okLabel: 'Borrar', danger: true })) return;
  const keep = (x) => { const copy = { ...x }; delete copy.id; return [x.id, copy]; };
  const gone = list.map(keep);
  const goneP = places.map(keep);
  gone.forEach(([id]) => remove('contacts', id));
  goneP.forEach(([id]) => remove('places', id));
  if (pid !== null || goneP.length) V.place = null;
  draw();
  undoToast(`${gone.length} teléfono(s) borrados`, () => { goneP.forEach(([id, x]) => put('places', id, x)); gone.forEach(([id, x]) => put('contacts', id, x)); }, 10000);
}
function allText() {
  return groupContacts(allContacts(), allPlaces()).filter((g) => g.items.length)
    .map((g) => [`${g.place.name}${g.archived ? ' (archivado)' : ''}`, ...treeText(areaTree(g.items), 0)].join('\n')).join('\n\n');
}
function treeText(node, depth) {
  const pad = '  '.repeat(depth);
  return node.seq.flatMap((x) => (x.c ? [`${pad}- ${contactLine({ ...x.c, area: '' })}`] : [`${pad}${x.sub.name}`, ...treeText(x.sub, depth + 1)]));
}

/** Entrar en un lugar (o volver a la lista de lugares con null). Se borra la búsqueda. */
function goPlace(pid) {
  V.place = pid;
  openAp.clear();
  V.q = '';
  V.wide = false;
  if (V.search) V.search.value = '';
  draw();
  V.body?.closest('.modal-body')?.scrollTo?.(0, 0);
}
const inPlace = (c, pid) => (store.places.has(c.placeId) ? c.placeId : '') === pid;
/** v1.95.0: apartado abierto más interior del lugar: la búsqueda se limita a él (salvo «buscar en todo el lugar») */
function scopePath() {
  if (V.place === null || V.wide) return '';
  const pre = `${V.place || 'gen'}|`;
  let best = '';
  for (const k of openAp) if (k.startsWith(pre) && k.length - pre.length > best.length) best = k.slice(pre.length);
  return best;
}
const inArea = (c, path) => { const a = cleanArea(c.area); return !path || a === path || a.startsWith(`${path} › `); };
function setPlaceholder() {
  if (!V.search) return;
  const p = V.place === null ? null : V.place === '' ? GENERAL : store.places.get(V.place);
  const sp = scopePath();
  V.search.placeholder = !p ? 'Buscar un teléfono' : sp ? `Buscar en ${areaParts(sp).pop()}` : `Buscar en ${p.name}`;
}
function drawHead() {
  const h = V.head;
  if (!h) return;
  const p = V.place === null ? null : V.place === '' ? GENERAL : store.places.get(V.place);
  setPlaceholder();
  h.hidden = !p;
  if (!p) { h.replaceChildren(); return; }
  const n = allContacts().filter((c) => inPlace(c, V.place)).length;
  h.replaceChildren(
    el('button', { class: 'btn sm ph-back', type: 'button', onclick: () => goPlace(null) }, icon('arrow-left'), ' Lugares'),
    el('div', { class: 'ph-ptitle' }, icon(p.general ? 'phone' : placeKind(p.kind).icon), el('span', {}, p.name),
      p.current ? el('span', { class: 'ph-cur' }, 'Actual') : null, el('span', { class: 'ph-ap-n' }, n)),
    el('button', { class: 'icon-btn ph-gmenu', type: 'button', 'aria-label': `Opciones de ${p.name}`, onclick: (e) => (p.general ? generalMenu(e.currentTarget) : placeMenu(e.currentTarget, p)) }, icon('ellipsis')));
}
/** Botón de un lugar en la lista de lugares */
function placeBtn(g) {
  const p = g.place;
  return el('div', { class: 'ph-pwrap' }, placeMain(g),
    el('button', { class: 'icon-btn ph-pmenu', type: 'button', 'aria-label': `Opciones de ${p.name}`, onclick: (e) => (p.general ? generalMenu(e.currentTarget) : placeMenu(e.currentTarget, p)) }, icon('ellipsis')));
}
function placeMain(g) {
  const p = g.place;
  return el('button', { class: `ph-pbtn ${p.current ? 'cur' : ''}`, type: 'button', onclick: () => goPlace(p.general ? '' : p.id) },
    el('span', { class: 'ph-pbtn-ico' }, icon(p.general ? 'phone' : placeKind(p.kind).icon)),
    el('span', { class: 'ph-pbtn-t' }, el('b', {}, p.name),
      el('small', {}, [`${g.items.length} teléfono${g.items.length === 1 ? '' : 's'}`, areaTree(g.items).subs.length ? `${areaTree(g.items).subs.length} apartados` : '', placeFiles(p).length ? `${placeFiles(p).length} PDF` : ''].filter(Boolean).join(' · '))),
    p.current ? el('span', { class: 'ph-cur' }, 'Actual') : null,
    icon('chevron-right', 'ph-pbtn-go'));
}
/** Dentro de un lugar: sus apartados (o lo que coincide con la búsqueda, solo de este lugar) */
function drawPlace(box, words) {
  const items = allContacts().filter((c) => inPlace(c, V.place));
  const pname = V.place === '' ? GENERAL.name : store.places.get(V.place)?.name || '';
  if (words.length) {
    const sp = scopePath();
    const pool = items.filter((c) => inArea(c, sp));
    const hits = pool.filter((c) => contactMatches(c, words, pname)).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    const everywhere = () => { const q = V.q; goPlace(null); V.q = q; if (V.search) V.search.value = q; draw(); };
    const widen = sp
      ? el('button', { class: 'linklike', type: 'button', onclick: () => { V.wide = true; draw(); } }, `buscar en todo ${pname}`)
      : el('button', { class: 'linklike', type: 'button', onclick: everywhere }, 'buscar en todos los lugares');
    const where = sp ? `${areaParts(sp).join(' › ')}` : pname;
    box.replaceChildren(el('div', { class: 'ph-group' },
      el('p', { class: 'ph-scope' }, icon(sp ? 'folder' : 'search'),
        el('span', {}, hits.length ? `${hits.length} en ` : 'Nada en ', el('b', {}, where), hits.length ? '' : ` coincide con «${V.q.trim()}»`),
        el('span', { class: 'ph-scope-alt' }, '· ', widen)),
      ...(hits.length ? hitBlocks(hits, { words }) : [])));
    return;
  }
  const place = V.place === '' ? GENERAL : store.places.get(V.place);
  box.replaceChildren(place.general ? '' : docsRow(place), ...(items.length ? areaRows(items, place)
    : [el('div', { class: 'ph-empty' }, el('p', {}, 'Este lugar aún no tiene teléfonos.'),
      el('button', { class: 'btn primary', type: 'button', onclick: () => editContact(null, { placeId: V.place }) }, icon('plus'), ' Añadir teléfono'))]));
}

// ---------- v1.91.0: PDF de una lista (p. ej. el documento original) ----------
const placeFiles = (p) => (Array.isArray(p?.files) ? p.files : []);
function docsRow(p) {
  const files = placeFiles(p);
  if (!files.length) return '';
  return el('div', { class: 'ph-docs' }, ...files.map((f) => el('div', { class: 'ph-doc' },
    el('button', { class: 'ph-doc-open', type: 'button', title: `Abrir ${f.name}`, onclick: () => ctx.openFile(f.id, f.name) },
      icon('file-text'), el('span', {}, f.name.replace(/\.pdf$/i, ''))),
    el('button', { class: 'icon-btn ph-doc-more', type: 'button', 'aria-label': `Opciones de ${f.name}`, onclick: (e) => menu(e.currentTarget, [
      { icon: 'file-text', label: 'Abrir PDF', onClick: () => ctx.openFile(f.id, f.name) },
      { icon: 'pencil', label: 'Renombrar…', onClick: () => renamePlaceFile(p, f) },
      { icon: 'trash-2', label: 'Quitar este PDF de la lista', danger: true, onClick: () => removePlaceFile(p, f) }
    ]) }, icon('ellipsis')))));
}
function addPlaceFile(p) {
  const inp = el('input', { type: 'file', accept: 'application/pdf,.pdf', hidden: true });
  inp.addEventListener('change', async () => {
    const file = inp.files?.[0];
    inp.remove();
    if (!file) return;
    if (!/pdf$/i.test(file.type) && !/\.pdf$/i.test(file.name)) { toast('Elige un archivo PDF', 'error'); return; }
    toast('Subiendo PDF…');
    let id;
    try { id = await saveFile(file, { placeId: p.id, name: file.name, kind: 'file' }); } catch (e) { toast(e.message || String(e), 'error'); return; }
    const cur = store.places.get(p.id) || p;
    patch('places', p.id, { files: [...placeFiles(cur), { id, name: file.name.slice(0, 120), size: file.size }], updatedAt: Date.now() });
    toast(`PDF añadido a «${p.name}»`, 'ok');
  });
  document.body.append(inp);
  inp.click();
}
async function renamePlaceFile(p, f) {
  const inp = el('input', { type: 'text', value: f.name.replace(/\.pdf$/i, ''), maxlength: 110, 'aria-label': 'Nombre del PDF' });
  const res = await modal({ title: 'Renombrar PDF', cls: 'dsheet', body: [el('label', { class: 'rf' }, el('span', { class: 'rf-l' }, 'Nombre'), inp)],
    actions: [{ label: 'Cancelar' }, { label: 'Guardar', primary: true, value: 'ok', onClick: () => { if (!inp.value.trim()) { toast('Escribe un nombre', 'error'); inp.focus(); return false; } return true; } }] });
  if (res !== 'ok') return;
  const name = `${inp.value.trim().replace(/[\\/:*?"<>|]/g, ' ').slice(0, 110)}.pdf`;
  const cur = store.places.get(p.id) || p;
  if (!placeFiles(cur).some((x) => x.id === f.id)) { toast('Ese PDF ya no está en la lista', 'error'); return; }
  const files = placeFiles(cur).map((x) => (x.id === f.id ? { id: x.id, name, size: Number(x.size) || 0 } : x));
  // v1.93.0: también en memoria al momento (se ve aunque el aviso de Firestore tarde) y en los datos del archivo
  store.places.set(p.id, { ...cur, files, updatedAt: Date.now() });
  patch('places', p.id, { files, updatedAt: Date.now() });
  if (store.files.has(f.id)) { store.files.set(f.id, { ...store.files.get(f.id), name }); patch('files', f.id, { name }); }
  phonesChanged();
  toast(`Renombrado: «${name.replace(/\.pdf$/i, '')}»`, 'ok');
}
function removePlaceFile(p, f) {
  const cur = store.places.get(p.id) || p;
  const before = placeFiles(cur);
  patch('places', p.id, { files: before.filter((x) => x.id !== f.id), updatedAt: Date.now() });
  let undone = false;
  undoToast(`PDF quitado de «${p.name}»`, () => { undone = true; patch('places', p.id, { files: before, updatedAt: Date.now() }); }, 9000);
  setTimeout(() => { if (!undone) ctx.dropFiles?.([f.id]); }, 9500);
}

function draw() {
  const box = V.body;
  if (!box) return;
  if (!phonesLoaded()) { box.replaceChildren(el('div', { class: 'list-empty' }, 'Cargando…')); return; }
  if (V.place && !store.places.has(V.place)) V.place = null;
  drawHead();
  const words = norm(V.q.trim()).split(/\s+/).filter(Boolean);
  if (V.place !== null) { drawPlace(box, words); return; }
  const contacts = allContacts();
  if (!contacts.length) {
    box.replaceChildren(el('div', { class: 'ph-empty' },
      el('p', { class: 'big' }, icon('phone')),
      el('p', {}, 'Guarda aquí los teléfonos del trabajo: servicios, busca, centralita, 061…'),
      el('p', { class: 'muted small' }, 'Agrúpalos por lugar (hospital, centro de salud). Marca tu lugar actual y sale el primero.'),
      el('button', { class: 'btn primary', type: 'button', onclick: () => editContact(null) }, icon('plus'), ' Añadir teléfono')));
    return;
  }
  if (words.length) {
    const hits = contacts.filter((c) => contactMatches(c, words, placeOf(c).name));
    box.replaceChildren(hits.length
      ? el('div', { class: 'ph-group' }, ...hitBlocks(hits, { showPlace: true, words }))
      : el('div', { class: 'list-empty' }, `Ningún teléfono coincide con «${V.q.trim()}».`));
    return;
  }
  const out = [];
  const favs = orderedFavs(contacts);
  if (favs.length) out.push(favSection(favs));
  const hls = hlFirst(contacts.filter((c) => isBusca(c)));
  if (hls.length) out.push(hlSection(hls));
  // v1.85.0: cada lugar es un botón; al tocarlo se entra en su lista (apartados y subapartados)
  const groups = groupContacts(contacts, allPlaces());
  const live = groups.filter((g) => !g.archived && (g.items.length || !g.place.general));
  out.push(section(icon('map-pin'), 'Lugares', live.map(placeBtn)));
  const arch = groups.filter((g) => g.archived);
  if (arch.length) {
    const d = el('details', { class: 'ph-arch', open: V.archOpen, ontoggle: (e) => { V.archOpen = e.target.open; } },
      el('summary', {}, icon('archive'), ` Lugares archivados (${arch.length})`),
      el('div', { class: 'ph-group' }, ...arch.map(placeBtn)));
    out.push(d);
  }
  box.replaceChildren(...out);
}
function orderedFavs(contacts = allContacts()) {
  const s = phSet();
  return hlFirst(sortFavs(contacts.filter((c) => c.fav), s.favSort || 'manual', Array.isArray(s.favOrder) ? s.favOrder : [], (c) => placeOf(c).name));
}
/** v1.98.0: Favoritos plegados (los primeros 5) con «Ver todos»; ⋯ = ordenar */
function favSection(favs) {
  let all = false, closed = false;
  try { all = localStorage.getItem(favAllKey) === '1'; closed = localStorage.getItem(favClosedKey) === '1'; } catch { /* nada */ }
  const many = favs.length > FAV_FEW;
  const shown = all || !many ? favs : favs.slice(0, FAV_FEW);
  const toggle = () => { try { localStorage.setItem(favAllKey, all ? '0' : '1'); } catch { /* nada */ } draw(); };
  // v1.99.8: el título pliega o despliega toda la sección (se recuerda en el dispositivo)
  const fold = () => { try { localStorage.setItem(favClosedKey, closed ? '0' : '1'); } catch { /* nada */ } draw(); };
  const modeTxt = { manual: '', az: 'A-Z', place: 'por lugar' }[phSet().favSort || 'manual'];
  return el('section', { class: `ph-group ph-favs${closed ? ' closed' : ''}` },
    el('div', { class: 'ph-gh ph-favh' },
      el('button', { class: 'ph-favt', type: 'button', 'aria-expanded': String(!closed), title: closed ? 'Desplegar favoritos' : 'Plegar favoritos', onclick: fold },
        icon('star'), el('span', {}, 'Favoritos'), el('span', { class: 'ph-ap-n' }, favs.length),
        modeTxt ? el('small', { class: 'ph-sortnote' }, modeTxt) : null,
        icon(closed ? 'chevron-down' : 'chevron-up', 'ph-favchev')),
      closed ? null : el('button', { class: 'icon-btn ph-gmenu', type: 'button', title: 'Ordenar favoritos', 'aria-label': 'Ordenar favoritos', onclick: () => orderFavs() }, icon('arrow-up-down'))),
    closed ? null : el('div', { class: 'ph-rows' }, ...shown.map((c) => contactRow(c, { showPlace: true }))),
    !closed && many ? el('button', { class: 'ph-more', type: 'button', onclick: toggle }, all ? 'Ver menos' : `Ver todos (${favs.length})`, icon(all ? 'chevron-up' : 'chevron-down')) : null);
}
const favClosedKey = 'drfolio.phFavClosed';
/** v1.99.7: «Destacados» (plegado por defecto): todos los contactos con fondo de color, para revisarlos y quitar/poner rápido */
const hlOpenKey = 'drfolio.phHlOpen';
function hlSection(list) {
  let open = false;
  try { open = localStorage.getItem(hlOpenKey) === '1'; } catch { /* nada */ }
  const toggle = () => { try { localStorage.setItem(hlOpenKey, open ? '0' : '1'); } catch { /* nada */ } draw(); };
  const manual = list.filter((c) => c.hl === true).length;
  return el('section', { class: 'ph-group ph-favs ph-hls' },
    el('div', { class: 'ph-gh ph-favh' },
      el('button', { class: 'ph-favt', type: 'button', 'aria-expanded': String(open), onclick: toggle },
        icon('highlighter'), el('span', {}, 'Destacados'), el('span', { class: 'ph-ap-n' }, list.length),
        manual ? el('small', { class: 'ph-sortnote' }, `${manual} a mano`) : null,
        icon(open ? 'chevron-up' : 'chevron-down', 'ph-favchev'))),
    open ? el('p', { class: 'muted small ph-hl-help' }, 'Toca un contacto y usa «Destacar» para quitarle o ponerle el fondo de color.') : null,
    open ? el('div', { class: 'ph-rows' }, ...list.map((c) => contactRow(c, { showPlace: true }))) : null);
}
async function orderFavs() {
  const favs = orderedFavs();
  if (favs.length < 2) { toast('Marca al menos dos favoritos con la estrella'); return; }
  const s = phSet();
  const manual = sortFavs(favs, 'manual', Array.isArray(s.favOrder) ? s.favOrder : [], (c) => placeOf(c).name);
  const r = await orderModal({
    title: 'Ordenar favoritos',
    mode: s.favSort || 'manual',
    modes: [['manual', 'Mi orden'], ['az', 'A-Z'], ['place', 'Por lugar']],
    entries: manual.map((c) => ({ key: c.id, label: c.name, sub: placeOf(c).name, av: c })),
    view: (mode, keys) => (mode === 'manual' ? keys : sortFavs(favs, mode, [], (c) => placeOf(c).name).map((c) => c.id))
  });
  if (!r) return;
  savePhSet({ favSort: r.mode, ...(r.mode === 'manual' ? { favOrder: r.keys } : {}) });
  toast('Orden de favoritos guardado', 'ok');
}
/** v1.98.0: ordenar un apartado (o la raíz de un lugar): «Mi orden» con flechas o A-Z */
async function orderArea(place, path = '') {
  const pid = place.id || '';
  const items = allContacts().filter((c) => inPlace(c, pid));
  const tree = areaTree(items);
  const find = (n) => (n.path === path ? n : n.subs.map(find).find(Boolean));
  const node = find(tree);
  if (!node || node.seq.length < 2) { toast('No hay nada que ordenar aquí'); return; }
  const name = path ? areaParts(path).pop() : place.name;
  const r = await orderModal({
    title: `Ordenar «${name}»`,
    mode: sortMode(pid, path),
    modes: [['manual', 'Mi orden'], ['az', 'A-Z']],
    entries: node.seq.map((x) => (x.c ? { key: seqKey(x), label: x.c.name, av: x.c } : { key: seqKey(x), label: x.sub.name, sub: `${x.sub.n} teléfono${x.sub.n === 1 ? '' : 's'}`, folder: true })),
    view: (mode, keys) => (mode === 'az' ? sortedSeq({ seq: node.seq }, 'az').map(seqKey) : keys),
    note: 'En A-Z van primero los apartados y después los teléfonos.'
  });
  if (!r) return;
  savePhSet({ sorts: { [sortKey(pid, path)]: r.mode } });
  if (r.mode === 'manual') {
    const plan = reorderPlan(items, path, r.keys);
    const now = Date.now();
    for (const x of plan) patch('contacts', x.id, { order: x.order, updatedAt: now });
  }
  toast('Orden guardado', 'ok');
}
/** Ventana para ordenar: modos (segmentos) y, en «Mi orden», flechas para subir y bajar. Devuelve {mode, keys} o null */
async function orderModal({ title, mode, modes, entries, view, note = '' }) {
  const byKey = new Map(entries.map((e) => [e.key, e]));
  let keys = entries.map((e) => e.key);
  let m = mode;
  const seg = el('div', { class: 'seg ph-oseg', role: 'tablist' });
  const list = el('ol', { class: 'ph-olist' });
  const hint = el('p', { class: 'muted small' });
  const paint = () => {
    seg.replaceChildren(...modes.map(([id, lb]) => el('button', { type: 'button', class: m === id ? 'on' : '', 'aria-pressed': String(m === id), onclick: () => { m = id; paint(); } }, lb)));
    const manual = m === 'manual';
    const ks = view(m, keys);
    hint.textContent = manual ? 'Usa las flechas para subir o bajar.' : note || 'Se ordenan solos.';
    list.classList.toggle('auto', !manual);
    list.replaceChildren(...ks.map((k, i) => {
      const e = byKey.get(k);
      const mv = (d) => { const j = keys.indexOf(k); const t = j + d; if (t < 0 || t >= keys.length) return; [keys[j], keys[t]] = [keys[t], keys[j]]; paint(); list.children[t]?.querySelector(d < 0 ? '.up' : '.down')?.focus(); };
      return el('li', { class: 'ph-oitem' },
        e.folder ? el('span', { class: 'ph-av ph-ofold', 'aria-hidden': 'true' }, icon('folder')) : avatarOf(e.av),
        el('span', { class: 'ph-ot' }, el('b', {}, e.label), e.sub ? el('small', {}, e.sub) : null),
        manual ? el('span', { class: 'ph-oarr' },
          el('button', { class: 'icon-btn up', type: 'button', disabled: i === 0, 'aria-label': `Subir ${e.label}`, onclick: () => mv(-1) }, icon('chevron-up')),
          el('button', { class: 'icon-btn down', type: 'button', disabled: i === ks.length - 1, 'aria-label': `Bajar ${e.label}`, onclick: () => mv(1) }, icon('chevron-down'))) : null);
    }));
  };
  paint();
  const res = await modal({ title, cls: 'dsheet ph-order', autofocus: false, body: [seg, hint, list],
    actions: [{ label: 'Cancelar' }, { label: 'Guardar', primary: true, value: 'ok' }] });
  return res === 'ok' ? { mode: m, keys } : null;
}
/** v1.99.0: resultados de búsqueda: primero los médicos (residentes, luego adjuntos), destacados; después el resto */
function hitBlocks(hits, opts = {}) {
  // v1.99.7: primero los destacados (médicos, laboratorios clave y los que destaques a mano); después el resto
  const ranked = rankHits(hits, opts.words || []);
  const top = ranked.filter((c) => isBusca(c));
  const rest = ranked.filter((c) => !isBusca(c));
  const row = (c) => contactRow(c, { ...opts, role: docRank(c) < 9 ? docRole(c) : '' });
  if (!top.length) return [el('div', { class: 'ph-rows' }, ...rest.map(row))];
  return [
    el('p', { class: 'ph-hith doc' }, icon('highlighter'), el('span', {}, 'Destacados'), el('span', { class: 'ph-ap-n' }, top.length)),
    el('div', { class: 'ph-rows ph-docs-rows' }, ...top.map(row)),
    ...(rest.length ? [el('p', { class: 'ph-hith' }, el('span', {}, 'Otros'), el('span', { class: 'ph-ap-n' }, rest.length)),
      el('div', { class: 'ph-rows' }, ...rest.map(row))] : [])
  ];
}
function section(ico, title, rows, { current = false, place = null } = {}) {
  return el('section', { class: 'ph-group' },
    el('h4', { class: 'ph-gh' }, ico, el('span', {}, title), current ? el('span', { class: 'ph-cur' }, 'Actual') : null,
      place && !place.general ? el('button', { class: 'icon-btn ph-gmenu', type: 'button', 'aria-label': `Opciones de ${place.name}`, onclick: (e) => placeMenu(e.currentTarget, place) }, icon('ellipsis')) : null),
    ...rows);
}
/**
 * v1.84.0: apartados y subapartados plegables («Médicos › Anestesia»). Los teléfonos sin apartado van arriba.
 * Por defecto: abiertos si el lugar tiene ≤ 20 teléfonos; en listas grandes, plegados (se recuerda en este dispositivo).
 */
function areaRows(items, place) {
  const tree = areaTree(items);
  const keyOf = (path) => `${place.id || 'gen'}|${path}`;
  const node = (sub, depth) => {
    const key = keyOf(sub.path);
    return el('details', { class: `ph-ap lv-${depth}`, open: openAp.has(key), 'data-key': key, ontoggle: (e) => apToggle(e.currentTarget) },
      el('summary', {}, el('span', { class: 'ph-ap-t' }, sub.name), el('span', { class: 'ph-ap-n' }, sub.n),
        el('button', { class: 'icon-btn ph-ap-menu', type: 'button', 'aria-label': `Opciones de ${sub.name}`, onclick: (e) => { e.preventDefault(); e.stopPropagation(); areaMenu(e.currentTarget, place, sub); } }, icon('ellipsis'))),
      el('div', { class: 'ph-ap-body' }, ...seqRows(sub, depth + 1)));
  };
  // Teléfonos y subapartados en el orden de la lista (v1.86.0)
  const flush = (r) => { if (r) r.box.append(...hlFirst(r.cs).map((c) => contactRow(c, { hideArea: true }))); };
  const seqRows = (n, depth) => {
    const out = [];
    let run = null;
    for (const x of sortedSeq(n, sortMode(place.id || '', n.path))) {
      // v1.99.7: en cada tanda de teléfonos seguidos, primero los destacados
      if (x.c) { if (!run) { run = { box: el('div', { class: 'ph-rows' }), cs: [] }; out.push(run.box); } run.cs.push(x.c); }
      else { flush(run); run = null; out.push(node(x.sub, depth)); }
    }
    flush(run);
    return out;
  };
  return seqRows(tree, 1);
}
/** Abrir un apartado cierra los demás del mismo nivel; cerrar uno cierra también lo de dentro */
function apToggle(d) {
  const key = d.dataset.key;
  if (d.open) {
    openAp.add(key);
    V.wide = false;
    for (const o of d.parentElement.querySelectorAll(':scope > details.ph-ap[open]')) if (o !== d) o.open = false;
    d.scrollIntoView?.({ block: 'nearest' });
  } else {
    openAp.delete(key);
    for (const o of d.querySelectorAll('details.ph-ap[open]')) o.open = false;
  }
  setPlaceholder();
}
function areaMenu(anchor, place, sub) {
  menu(anchor, [
    { icon: 'plus', label: 'Teléfono en este apartado', onClick: () => editContact(null, { placeId: place.id || '', area: sub.path }) },
    { icon: 'folder-plus', label: 'Subapartado nuevo…', onClick: () => editContact(null, { placeId: place.id || '', area: `${sub.path} › `, focusArea: true }) },
    { icon: 'arrow-up-down', label: `Ordenar «${sub.name}»…`, onClick: () => orderArea(place, sub.path) },
    { icon: 'pencil', label: 'Renombrar apartado…', onClick: () => renameArea(place, sub) },
    { icon: 'copy', label: 'Copiar este apartado', onClick: () => ctx.copy([sub.name, ...treeText(sub, 0)].join('\n')) },
    { icon: 'trash-2', label: 'Borrar este apartado y sus teléfonos…', danger: true, onClick: () => deleteArea(place, sub) }
  ]);
}
/** v1.87.0: borra un apartado con sus subapartados y teléfonos (con «Deshacer») */
async function deleteArea(place, sub) {
  const pid = place.id || '';
  const list = allContacts().filter((c) => inPlace(c, pid) && (cleanArea(c.area) === sub.path || cleanArea(c.area).startsWith(`${sub.path} › `)));
  if (!await confirm(`Borrar «${sub.name}»`, `Se borrarán sus ${list.length} teléfono(s)${sub.subs.length ? ' y sus subapartados' : ''}. Podrás deshacerlo unos segundos.`, { okLabel: 'Borrar', danger: true })) return;
  const gone = list.map((c) => { const copy = { ...c }; delete copy.id; return [c.id, copy]; });
  gone.forEach(([id]) => remove('contacts', id));
  undoToast(`Apartado «${sub.name}» borrado`, () => gone.forEach(([id, x]) => put('contacts', id, x)), 10000);
}
async function renameArea(place, sub) {
  const inp = el('input', { type: 'text', value: sub.name, maxlength: 60, 'aria-label': 'Nombre del apartado' });
  const res = await modal({ title: 'Renombrar apartado', cls: 'dsheet', body: [el('label', { class: 'rf' }, el('span', { class: 'rf-l' }, 'Nombre'), inp), el('p', { class: 'muted small' }, `Cambia en sus ${sub.n} teléfono(s). Usa «›» para moverlo dentro de otro (p. ej. «Médicos › UCI»).`)],
    actions: [{ label: 'Cancelar' }, { label: 'Guardar', primary: true, value: 'ok' }] });
  if (res !== 'ok') return;
  const parent = areaParts(sub.path).slice(0, -1);
  const to = cleanArea([...parent, inp.value].join(' › '));
  if (!to || to === sub.path) return;
  const now = Date.now();
  const pid = place.id || '';
  let n = 0;
  for (const c of allContacts()) {
    const pl = store.places.has(c.placeId) ? c.placeId : '';
    if (pl !== pid) continue;
    const a = cleanArea(c.area);
    if (a === sub.path || a.startsWith(`${sub.path} › `)) { patch('contacts', c.id, { area: to + a.slice(sub.path.length), updatedAt: now }); n++; }
  }
  const sorts = phSet().sorts || {};
  const moved = {};
  for (const [k, v] of Object.entries(sorts)) {
    const pre = sortKey(pid, sub.path);
    if (k === pre || k.startsWith(`${pre} › `)) moved[sortKey(pid, to) + k.slice(pre.length)] = v;
  }
  if (Object.keys(moved).length) savePhSet({ sorts: moved });
  toast(`Apartado renombrado (${n})`, 'ok');
}

/** Una fila: nombre (y área/lugar) + cada número pulsable (llamar) con su botón Copiar */
function avatarOf(c, cls = '') {
  const nm = String(c.name || '').trim();
  const ini = (nm.match(/[A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9]/)?.[0] || '·').toUpperCase();
  let hsh = 0; for (const ch of norm(nm.split(/[\s-]/)[0] || nm)) hsh = (hsh * 31 + ch.charCodeAt(0)) % 360;
  return el('span', { class: `ph-av ${cls}`, style: `--h:${hsh}`, 'aria-hidden': 'true' }, ini);
}
/** Fila de un contacto. v1.95.0: tocarla abre su ficha (llamar, copiar, favorito, Editar); ya no edita directamente */
export function contactRow(c, { showPlace = false, hideArea = false, role = '' } = {}) {
  const pn = placeOf(c).name;
  // v1.99.1: en el bloque de médicos sobra «Médicos ›» y el nombre del lugar
  const area = role && norm(c.area || '').startsWith('medicos') ? areaParts(c.area || '').slice(1).join(' › ') : c.area;
  const badge = docRank(c) < 2 ? docRole(c) : ''; // v1.99.9: Residente/Adjunto en todas las listas (también elegido a mano)
  const sub = [hideArea ? '' : area, showPlace && !role ? pn : ''].filter(Boolean).join(' · ');
  return el('div', { class: `ph-row${role ? ' doc' : ''}${isBusca(c) ? ' busca' : ''}`, onclick: (e) => { if (!e.target.closest('a, button:not(.ph-name)')) showContact(c.id); } },
    avatarOf(c),
    el('div', { class: 'ph-who' },
      el('button', { class: 'ph-name', type: 'button', title: 'Ver contacto' }, el('span', {}, c.name || 'Sin nombre'),
        badge ? el('span', { class: `ph-role r-${badge === 'Residente' ? 'res' : 'adj'}` }, badge) : null),
      sub ? el('span', { class: 'ph-sub' }, sub) : null,
      c.note ? el('span', { class: 'ph-note' }, c.note) : null),
    el('div', { class: 'ph-nums' }, ...(c.phones || []).map((p) => numRow(c, p, pn))),
    starBtn(c));
}
/** v1.95.0: ficha de un contacto (hoja): números grandes para llamar o copiar, favorito y «Editar» */
export function showContact(id) {
  const c = store.contacts.get(id);
  if (!c) return;
  const pl = placeOf(c);
  const where = [pl.name, ...areaParts(c.area)].join(' › ');
  let fav = !!c.fav;
  const favBtn = el('button', { class: `btn ph-dfav ${fav ? 'on' : ''}`, type: 'button', 'aria-pressed': String(fav) }, icon('star'), el('span', {}, 'Favorito'));
  favBtn.onclick = () => {
    fav = !fav;
    patch('contacts', c.id, { fav, updatedAt: Date.now() });
    favBtn.classList.toggle('on', fav); favBtn.setAttribute('aria-pressed', String(fav));
  };
  const nums = (c.phones || []).map((p) => {
    const href = telHref(p.num);
    return el('div', { class: 'phd-num' },
      href && callable(p.num)
        ? el('a', { class: 'phd-call', href, 'aria-label': `Llamar a ${c.name} ${fmtNum(p.num)}` }, icon('phone'),
          el('span', { class: 'phd-n' }, el('b', {}, fmtNum(p.num)), p.label ? el('small', {}, p.label) : null))
        : el('span', { class: 'phd-call off' }, el('span', { class: 'phd-n' }, el('b', {}, p.num), p.label ? el('small', {}, p.label) : null)),
      el('button', { class: 'icon-btn phd-copy', type: 'button', title: 'Copiar número', 'aria-label': `Copiar ${fmtNum(p.num)}`, onclick: (e) => ctx.copy(fmtNum(p.num), e.currentTarget) }, icon('copy')));
  });
  // v1.99.6: destacar a mano (fondo de color en las listas)
  let hl = isBusca(c);
  const hlBtn = el('button', { class: `phd-act ph-dhl ${hl ? 'on' : ''}`, type: 'button', 'aria-pressed': String(hl) },
    el('span', { class: 'phd-ico' }, icon('highlighter')), el('span', {}, 'Destacar'));
  hlBtn.onclick = () => {
    hl = !hl;
    patch('contacts', c.id, { hl: hl === autoHighlight(c) ? null : hl, updatedAt: Date.now() });
    hlBtn.classList.toggle('on', hl); hlBtn.setAttribute('aria-pressed', String(hl));
    toast(hl ? 'Contacto destacado' : 'Ya no se destaca');
  };
  let closeFn = null;
  // v1.96.0: tarjeta centrada en pantalla (no hoja desde abajo): avatar grande, nombre, dónde y números para llamar
  favBtn.className = `phd-act ph-dfav ${fav ? 'on' : ''}`;
  favBtn.replaceChildren(el('span', { class: 'phd-ico' }, icon('star')), el('span', {}, 'Favorito'));
  const editBtn = el('button', { class: 'phd-act', type: 'button', onclick: () => { closeFn?.(); editContact(c.id); } },
    el('span', { class: 'phd-ico' }, icon('pencil')), el('span', {}, 'Editar'));
  const first = (c.phones || []).find((p) => telHref(p.num) && callable(p.num));
  const copyAll = el('button', { class: 'phd-act', type: 'button', onclick: (e) => ctx.copy((c.phones || []).map((p) => fmtNum(p.num)).join(' / '), e.currentTarget) },
    el('span', { class: 'phd-ico' }, icon('copy')), el('span', {}, 'Copiar'));
  modal({ title: '', cls: 'phc-card', autofocus: false, actions: [],
    body: [
      el('div', { class: 'phd-hero' },
        avatarOf(c, 'huge'),
        el('h2', { class: 'phd-name' }, c.name || 'Sin nombre'),
        docRank(c) < 2 ? el('span', { class: `ph-role r-${docRank(c) === 0 ? 'res' : 'adj'}` }, docRole(c)) : null,
        el('div', { class: 'phd-where' }, icon('folder'), el('span', {}, where)),
        c.note ? el('p', { class: 'phd-note' }, c.note) : null),
      el('div', { class: 'phd-nums' }, ...(nums.length ? nums : [el('p', { class: 'muted' }, 'Sin números.')])),
      el('div', { class: 'phd-acts' }, favBtn, hlBtn, first ? copyAll : null, editBtn)
    ],
    onOpen: (_b, close) => { closeFn = close; } });
}
/** v1.90.0: estrella para marcar/quitar de favoritos con un toque (rellena = favorito) */
function starBtn(c) {
  const on = !!c.fav;
  return el('button', { class: `icon-btn ph-star ${on ? 'on' : ''}`, type: 'button', 'aria-pressed': String(on),
    title: on ? 'Quitar de favoritos' : 'Añadir a favoritos', 'aria-label': `${on ? 'Quitar de' : 'Añadir a'} favoritos: ${c.name}`,
    onclick: (e) => { e.stopPropagation(); patch('contacts', c.id, { fav: !on, updatedAt: Date.now() }); toast(on ? 'Quitado de favoritos' : 'Añadido a favoritos ★'); } }, icon('star'));
}
function numRow(c, p, pn) {
  const href = telHref(p.num);
  return el('div', { class: 'ph-num' },
    href && callable(p.num)
      ? el('a', { class: 'ph-call', href, title: `Llamar a ${fmtNum(p.num)}`, 'aria-label': `Llamar a ${c.name} ${p.label || ''} ${fmtNum(p.num)}` }, icon('phone'), el('span', { class: 'ph-n' }, fmtNum(p.num)), p.label ? el('small', {}, p.label) : null)
      : el('span', { class: 'ph-call off' }, el('span', { class: 'ph-n' }, p.num), p.label ? el('small', {}, p.label) : null),
    el('button', { class: 'icon-btn ph-copy', type: 'button', title: 'Copiar número', 'aria-label': `Copiar ${fmtNum(p.num)}`, onclick: (e) => ctx.copy(fmtNum(p.num), e.currentTarget) }, icon('copy')));
}

// ---------- Buscar (fuente de SEARCH_SOURCES) ----------
export function phoneSearch(words) {
  if (!phonesLoaded()) return [];
  return rankHits(allContacts().filter((c) => contactMatches(c, words, placeOf(c).name)), words);
}
export function phoneCard(c) {
  const card = el('div', { class: 'note-card ph-card' }, contactRow(c, { showPlace: true }));
  return card;
}

// ---------- Editor de un teléfono ----------
export async function editContact(id, { placeId = null, area: preArea = '', focusArea = false } = {}) {
  const old = id ? store.contacts.get(id) : null;
  const cur = allPlaces().find((p) => p.current && !p.archived);
  const c = cleanContact(old || { placeId: placeId ?? cur?.id ?? '', phones: [{ num: '', label: '' }] });
  if (!old && preArea) c.area = preArea; // puede acabar en « › » (subapartado nuevo): se limpia al guardar
  if (!c.phones.length) c.phones.push({ num: '', label: '' });
  const name = el('input', { type: 'text', value: c.name, maxlength: 120, placeholder: 'p. ej. Cardiología guardia, Busca de UCI', 'aria-label': 'Nombre' });
  // v1.87.0: cada teléfono va siempre en una lista (lugar) y, dentro, en su apartado (o directamente en la lista)
  const wasGeneral = !!old && !store.places.has(old.placeId);
  const placeSel = el('select', { 'aria-label': 'Lista' });
  const fillPlaces = (sel) => {
    placeSel.replaceChildren(el('option', { value: '' }, wasGeneral ? 'Generales (sin lista)' : '— Elige una lista —'),
      ...sortPlaces(allPlaces()).map((p) => el('option', { value: p.id }, `${p.name}${p.archived ? ' (archivado)' : ''}`)),
      el('option', { value: '__new' }, '＋ Lista nueva…'));
    placeSel.value = sel;
  };
  fillPlaces(store.places.has(c.placeId) ? c.placeId : '');
  const areaSel = el('select', { 'aria-label': 'Apartado' });
  const parentSel = el('select', { 'aria-label': 'Dentro de' });
  const newName = el('input', { type: 'text', maxlength: 60, placeholder: 'p. ej. Anestesia', 'aria-label': 'Nombre del apartado nuevo' });
  const newBox = el('div', { class: 'ph-ed-new', hidden: true },
    el('label', { class: 'rf' }, el('span', { class: 'rf-l' }, 'Dentro de'), parentSel),
    el('label', { class: 'rf' }, el('span', { class: 'rf-l' }, 'Nombre del apartado'), newName));
  const pathsOf = (pid) => [...new Set(allContacts().filter((x) => (store.places.has(x.placeId) ? x.placeId : '') === pid)
    .sort((x, y) => (x.order ?? 0) - (y.order ?? 0))
    .flatMap((x) => areaParts(x.area).map((_, i, a) => a.slice(0, i + 1).join(' › '))))];
  const label = (path) => { const parts = areaParts(path); return `${'　'.repeat(parts.length - 1)}${parts.length > 1 ? '› ' : ''}${parts.at(-1)}`; };
  const fillAreas = (want) => {
    const paths = pathsOf(placeSel.value === '__new' ? '-' : placeSel.value);
    const pre = cleanArea(want || '');
    const isNew = /›\s*$/.test(want || '') || (pre && !paths.includes(pre));
    areaSel.replaceChildren(el('option', { value: '' }, 'Directamente en la lista (sin apartado)'),
      ...paths.map((x) => el('option', { value: x }, label(x))), el('option', { value: '__new' }, '＋ Apartado nuevo…'));
    parentSel.replaceChildren(el('option', { value: '' }, '(apartado principal)'), ...paths.map((x) => el('option', { value: x }, label(x))));
    if (isNew) {
      areaSel.value = '__new';
      const parts = areaParts(pre);
      const endsOpen = /›\s*$/.test(want || '');
      const parent = endsOpen ? parts.join(' › ') : parts.slice(0, -1).join(' › ');
      parentSel.value = paths.includes(parent) ? parent : '';
      newName.value = endsOpen ? '' : (parts.at(-1) || '');
    } else areaSel.value = pre;
    newBox.hidden = areaSel.value !== '__new';
  };
  fillAreas(c.area);
  areaSel.addEventListener('change', () => { newBox.hidden = areaSel.value !== '__new'; if (!newBox.hidden) setTimeout(() => newName.focus(), 50); });
  placeSel.addEventListener('change', async () => {
    if (placeSel.value === '__new') {
      const pid = await editPlace(null);
      fillPlaces(pid || '');
    }
    fillAreas('');
  });
  if (focusArea) setTimeout(() => newName.focus(), 120);
  const note = el('textarea', { rows: 2, maxlength: 500, placeholder: 'p. ej. preguntar por el adjunto de guardia (opcional)', 'aria-label': 'Nota' }, c.note);
  let favOn = !!c.fav;
  const favLbl = el('span', {});
  const fav = el('button', { type: 'button', class: 'ph-fav-tg', onclick: () => { favOn = !favOn; paintFav(); } }, icon('star'), favLbl);
  const paintFav = () => { fav.classList.toggle('on', favOn); fav.setAttribute('aria-pressed', String(favOn)); favLbl.textContent = favOn ? 'Favorito · sale arriba' : 'Marcar como favorito'; };
  paintFav();
  // v1.99.9: tipo (etiqueta Residente/Adjunto y orden al buscar), a mano o automático por el nombre
  let roleSel = c.role || '';
  const roleBox = el('div', { class: 'ph-oseg ph-roles' });
  const autoTxt = () => { const r = autoRank({ ...c, name: name.value }); return ['Residente', 'Adjunto', 'Otro médico'][r] || 'No es médico'; };
  const paintRole = () => roleBox.replaceChildren(...[['', `Automático (${autoTxt()})`], ...ROLES].map(([v, t]) =>
    el('button', { type: 'button', class: `chip${roleSel === v ? ' on' : ''}`, 'aria-pressed': String(roleSel === v), onclick: () => { roleSel = v; paintRole(); } }, t)));
  paintRole();
  name.addEventListener('input', () => { if (!roleSel) paintRole(); });
  let hlOn = isBusca(c);
  const hlLbl = el('span', {});
  const hlTg = el('button', { type: 'button', class: 'ph-fav-tg ph-hl-tg', onclick: () => { hlOn = !hlOn; paintHl(); } }, icon('highlighter'), hlLbl);
  const paintHl = () => { hlTg.classList.toggle('on', hlOn); hlTg.setAttribute('aria-pressed', String(hlOn)); hlLbl.textContent = hlOn ? 'Destacado · fondo de color' : 'Destacar (fondo de color)'; };
  paintHl();
  const phonesBox = el('div', { class: 'ph-ed-nums' });
  const rows = c.phones.map((p) => ({ ...p }));
  const drawNums = () => {
    phonesBox.replaceChildren(...rows.map((p, i) => el('div', { class: 'ph-ed-num' },
      el('input', { type: 'tel', inputmode: 'tel', value: p.num, maxlength: 60, placeholder: 'p. ej. 976 765 500 ext. 1234', 'aria-label': 'Número', oninput: (e) => { p.num = e.target.value; } }),
      el('input', { type: 'text', value: p.label, maxlength: 40, placeholder: 'p. ej. busca, fijo', 'aria-label': 'Etiqueta del número', class: 'ph-ed-lbl', oninput: (e) => { p.label = e.target.value; } }),
      el('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Quitar número', disabled: rows.length < 2, onclick: () => { rows.splice(i, 1); drawNums(); } }, icon('x')))),
    el('button', { class: 'btn sm', type: 'button', onclick: () => { rows.push({ num: '', label: '' }); drawNums(); phonesBox.querySelectorAll('input[type=tel]')[rows.length - 1]?.focus(); } }, icon('plus'), ' Otro número'));
  };
  drawNums();
  const row = (label, input) => el('label', { class: 'rf' }, el('span', { class: 'rf-l' }, label), input);
  const res = await modal({
    title: old ? 'Editar teléfono' : 'Nuevo teléfono', cls: 'dsheet ph-edit',
    body: [row('Nombre', name), row('Lista (lugar)', placeSel), row('Apartado', areaSel), newBox,
      el('div', { class: 'rf' }, el('span', { class: 'rf-l' }, 'Números'), phonesBox),
      el('div', { class: 'rf' }, el('span', { class: 'rf-l' }, 'Tipo (etiqueta)'), roleBox),
      el('div', { class: 'ph-tgs' }, fav, hlTg), row('Nota', note)],
    actions: [
      ...(old ? [{ label: 'Eliminar', danger: true, value: 'del' }] : []),
      { label: 'Cancelar' },
      { label: 'Guardar', primary: true, value: 'ok', onClick: () => {
        if (!name.value.trim()) { toast('Escribe un nombre', 'error'); name.focus(); return false; }
        if (!rows.some((p) => p.num.trim())) { toast('Escribe al menos un número', 'error'); return false; }
        if (!placeSel.value && !wasGeneral) { toast('Elige la lista (lugar) donde va', 'error'); placeSel.focus(); return false; }
        if (areaSel.value === '__new' && !newName.value.trim()) { toast('Escribe el nombre del apartado nuevo', 'error'); newName.focus(); return false; }
        return true;
      } }
    ]
  });
  if (res === 'del') { deleteContact(old); return null; }
  if (res !== 'ok') return null;
  const now = Date.now();
  const data = cleanContact({ ...c, name: name.value, placeId: placeSel.value === '__new' ? '' : placeSel.value,
    area: areaSel.value === '__new' ? [parentSel.value, newName.value.replace(/[›>»]/g, ' ')].filter(Boolean).join(' › ') : areaSel.value, note: note.value, fav: favOn, phones: rows.filter((p) => p.num.trim()), order: old?.order ?? now });
  { // v1.99.9: lo que coincide con lo automático se guarda como null (sigue al nombre)
    const r = roleSel ? { res: 0, adj: 1, doc: 2, none: 9 }[roleSel] : null;
    data.role = roleSel && r !== autoRank(data) ? roleSel : null;
    const auto = autoHighlight(data); data.hl = hlOn === auto ? null : hlOn; }
  const nid = old?.id || newId('contacts');
  put('contacts', nid, { ...data, updatedAt: now, ...(old ? {} : { createdAt: now }) });
  toast(old ? 'Teléfono guardado' : 'Teléfono añadido', 'ok');
  return nid;
}
function deleteContact(c) {
  if (!c) return;
  const copy = { ...c }; delete copy.id;
  remove('contacts', c.id);
  undoToast(`«${c.name}» eliminado`, () => put('contacts', c.id, copy));
}

// ---------- Lugares ----------
function generalMenu(anchor) {
  menu(anchor, [
    { icon: 'plus', label: 'Teléfono en Generales', onClick: () => editContact(null, { placeId: '' }) },
    { icon: 'arrow-up-down', label: 'Ordenar la lista…', onClick: () => orderArea(GENERAL, '') },
    { icon: 'trash-2', label: 'Borrar todos los de Generales…', danger: true, onClick: () => wipeContacts('') }
  ]);
}
function placeMenu(anchor, p) {
  menu(anchor, [
    { icon: 'pencil', label: 'Editar lugar…', onClick: () => editPlace(p.id) },
    p.current ? { icon: 'x', label: 'Dejar de ser el actual', onClick: () => patch('places', p.id, { current: false, updatedAt: Date.now() }) }
      : { icon: 'map-pin', label: 'Marcar como actual', onClick: () => setCurrent(p.id) },
    { icon: p.archived ? 'archive-restore' : 'archive', label: p.archived ? 'Recuperar del archivo' : 'Archivar (ya no trabajo aquí)', onClick: () => patch('places', p.id, { archived: !p.archived, current: false, updatedAt: Date.now() }) },
    { icon: 'plus', label: 'Teléfono en este lugar', onClick: () => editContact(null, { placeId: p.id }) },
    { icon: 'arrow-up-down', label: 'Ordenar la lista…', onClick: () => orderArea(p, '') },
    { icon: 'file-plus', label: 'Añadir PDF (p. ej. el documento original)…', onClick: () => addPlaceFile(p) },
    { icon: 'trash-2', label: 'Borrar lista…', danger: true, onClick: () => deleteList(p) }
  ]);
}
/** Solo un lugar es el «actual» */
export function setCurrent(id) {
  const now = Date.now();
  for (const p of allPlaces()) {
    const want = p.id === id;
    if (!!p.current !== want) patch('places', p.id, { current: want, ...(want ? { archived: false } : {}), updatedAt: now });
  }
}
/** Crear o editar un lugar. Devuelve el id (o null) */
export async function editPlace(id) {
  const old = id ? store.places.get(id) : null;
  const p = cleanPlace(old || { kind: 'hospital' });
  const name = el('input', { type: 'text', value: old ? p.name : '', maxlength: 80, placeholder: 'p. ej. H. Miguel Servet, CS Delicias', 'aria-label': 'Nombre del lugar' });
  const kind = el('select', { 'aria-label': 'Tipo' }, ...PLACE_KINDS.map((k) => el('option', { value: k.id, selected: k.id === p.kind }, k.name)));
  const cur = el('input', { type: 'checkbox', checked: p.current });
  const arch = el('input', { type: 'checkbox', checked: p.archived });
  const res = await modal({
    title: old ? 'Editar lugar' : 'Nuevo lugar', cls: 'dsheet',
    body: [el('label', { class: 'rf' }, el('span', { class: 'rf-l' }, 'Nombre'), name), el('label', { class: 'rf' }, el('span', { class: 'rf-l' }, 'Tipo'), kind),
      el('label', { class: 'check' }, cur, el('span', {}, 'Es mi lugar actual (sale el primero)')),
      old ? el('label', { class: 'check' }, arch, el('span', {}, 'Archivado (ya no trabajo aquí: se pliega al final)')) : null,
      el('p', { class: 'muted small' }, 'Los mismos lugares sirven para los teléfonos y, más adelante, para los protocolos y los consentimientos.')],
    actions: [
      ...(old ? [{ label: 'Eliminar', danger: true, value: 'del' }] : []),
      { label: 'Cancelar' },
      { label: 'Guardar', primary: true, value: 'ok', onClick: () => { if (!name.value.trim()) { toast('Escribe un nombre', 'error'); return false; } return true; } }
    ]
  });
  if (res === 'del') { await deletePlace(old); return null; }
  if (res !== 'ok') return null;
  const now = Date.now();
  const pid = old?.id || newId('places');
  put('places', pid, { ...cleanPlace({ ...p, name: name.value, kind: kind.value, current: cur.checked, archived: old ? arch.checked && !cur.checked : false, order: old?.order ?? now }), updatedAt: now, ...(old ? {} : { createdAt: now }) });
  if (cur.checked) setTimeout(() => setCurrent(pid), 0);
  return pid;
}
/** v1.87.0: eliminar una lista (lugar) con todos sus teléfonos. Sus protocolos y consentimientos pasan a «Generales». Con «Deshacer». */
/** v1.90.0: un solo «Borrar lista…»: borra sus teléfonos y pregunta si se conserva la lista vacía */
async function deleteList(p) {
  const n = allContacts().filter((c) => c.placeId === p.id).length;
  const docs = [...store.protocols.values(), ...store.consents.values()].filter((d) => d.placeId === p.id).length;
  const res = await modal({ title: `Borrar «${p.name}»`, cls: 'dsheet',
    body: [el('p', {}, `Se borrarán sus ${n} teléfono${n === 1 ? '' : 's'}. Podrás deshacerlo unos segundos.`),
      el('p', { class: 'muted small' }, `«Dejar la lista vacía» la conserva (con sus PDF) para volver a importar o añadir teléfonos.${docs ? ` Sus ${docs} protocolo(s)/consentimiento(s) no se borran nunca (si borras la lista, pasan a «Generales»).` : ''}`)],
    actions: [{ label: 'Cancelar' }, { label: 'Dejar la lista vacía', danger: true, value: 'empty' }, { label: 'Borrar también la lista', primary: true, danger: true, value: 'all' }] });
  if (res === 'empty') wipeContacts(p.id, { ask: false });
  else if (res === 'all') deletePlace(p, { ask: false });
}
async function deletePlace(p, { ask = true } = {}) {
  const list = allContacts().filter((c) => c.placeId === p.id);
  const docs = [...store.protocols.values(), ...store.consents.values()].filter((d) => d.placeId === p.id).length;
  if (ask && !await confirm(`Eliminar «${p.name}»`, `Se borrarán la lista y sus ${list.length} teléfono(s).${docs ? ` Sus ${docs} protocolo(s)/consentimiento(s) no se borran: pasan a «Generales».` : ''} Podrás deshacerlo unos segundos.`, { okLabel: 'Eliminar', danger: true })) return;
  const keep = (x) => { const copy = { ...x }; delete copy.id; return [x.id, copy]; };
  const gone = list.map(keep);
  const place = keep(p);
  gone.forEach(([id]) => remove('contacts', id));
  remove('places', p.id);
  if (V.place === p.id) V.place = null;
  draw();
  let undone = false;
  undoToast(`Lista «${p.name}» eliminada`, () => { undone = true; put('places', place[0], place[1]); gone.forEach(([id, x]) => put('contacts', id, x)); }, 10000);
  const pdfs = placeFiles(p).map((f) => f.id);
  if (pdfs.length) setTimeout(() => { if (!undone) ctx.dropFiles?.(pdfs); }, 10500);
}
/** Lista de lugares: tipo, actual, archivar, orden */
export function managePlaces() {
  const box = el('div', { class: 'ph-places' });
  const drawP = () => {
    const list = sortPlaces(allPlaces());
    box.replaceChildren(
      ...(list.length ? list.map((p, i) => el('div', { class: `mod-row ${p.archived ? 'off' : ''}` },
        el('span', { class: 'mod-row-ico' }, icon(placeKind(p.kind).icon)),
        el('span', { class: 'mod-row-name' }, p.name, el('small', { class: 'muted' }, ` · ${placeKind(p.kind).name}${p.current ? ' · actual' : ''}${p.archived ? ' · archivado' : ''}`)),
        el('button', { class: 'icon-btn', type: 'button', 'aria-label': `Subir ${p.name}`, disabled: i === 0, onclick: () => swap(list, i, i - 1) }, icon('chevron-up')),
        el('button', { class: 'icon-btn', type: 'button', 'aria-label': `Bajar ${p.name}`, disabled: i === list.length - 1, onclick: () => swap(list, i, i + 1) }, icon('chevron-down')),
        el('button', { class: 'icon-btn', type: 'button', 'aria-label': `Editar ${p.name}`, onclick: async () => { await editPlace(p.id); setTimeout(drawP, 100); } }, icon('pencil'))))
        : [el('p', { class: 'muted' }, 'Aún no hay lugares. «Generales» siempre existe.')]),
      el('button', { class: 'btn sm', type: 'button', onclick: async () => { await editPlace(null); setTimeout(drawP, 100); } }, icon('plus'), ' Nuevo lugar'));
  };
  const swap = (list, i, j) => {
    const now = Date.now();
    const ids = list.map((p) => p.id);
    [ids[i], ids[j]] = [ids[j], ids[i]];
    ids.forEach((pid, k) => { if ((store.places.get(pid)?.order ?? 0) !== (k + 1) * 1000) patch('places', pid, { order: (k + 1) * 1000, updatedAt: now }); });
    setTimeout(drawP, 50);
  };
  drawP();
  return modal({ title: 'Lugares', cls: 'dsheet', body: [el('p', { class: 'muted small' }, 'El lugar «actual» sale primero (solo uno). Los archivados se pliegan al final. El orden vale para los que no son el actual.'), box], actions: [{ label: 'Listo', primary: true }] });
}

// ---------- Importar una lista (v1.84.0) ----------
/** Archivo .json (formato en phones.js, parsePhoneImport): crea el lugar si no existe (por nombre) y añade lo que falte */
export async function importPhones() {
  const pick = el('input', { type: 'file', accept: 'application/json,.json', hidden: true });
  document.body.append(pick);
  const f = await new Promise((res) => { pick.onchange = () => res(pick.files[0] || null); pick.click(); setTimeout(() => { if (!pick.files.length) res(null); }, 120000); });
  pick.remove();
  if (!f) return;
  let lists;
  try { lists = parsePhoneImport(await f.text()); } catch (e) { toast(e.message || 'No se pudo leer el archivo', 'error', 4000); return; }
  // v1.97.0: en un lugar que ya tienes se compara por NÚMERO: lo nuevo se añade; si un número ya está,
  // se completa ese contacto (números que le falten y la nota) y tú eliges si cambiar su nombre
  const plan = lists.map((l) => {
    const pl = allPlaces().find((p) => norm(p.name) === norm(l.place.name)) || null;
    const mine = pl ? allContacts().filter((c) => c.placeId === pl.id) : [];
    const m = planMerge(l.contacts, mine);
    return { ...l, pl, fresh: pl ? m.fresh : l.contacts, same: pl ? m.same : [], overlap: pl ? m.overlap : [] };
  });
  const existing = plan.filter((p) => p.pl);
  const repl = el('input', { type: 'checkbox' });
  const ren = new Map();
  const overlaps = plan.flatMap((p) => p.overlap);
  const ovRow = (o) => {
    const cb = o.nameDiff ? el('input', { type: 'checkbox' }) : null;
    if (cb) ren.set(o, cb);
    const nums = (o.m.phones || []).map((x) => fmtNum(x.num)).join(' · ');
    return el('li', { class: 'ph-ov' },
      el('div', { class: 'ph-ov-h' }, el('b', {}, o.m.name || 'Sin nombre'), el('span', { class: 'muted' }, ` · ${nums}`)),
      o.nameDiff ? el('label', { class: 'check' }, cb, el('span', {}, `Cambiar el nombre a «${o.c.name}»`)) : null,
      o.missing.length ? el('div', { class: 'ph-ov-add' }, icon('plus'), el('span', {}, `Se añade ${o.missing.map((x) => fmtNum(x.num) + (x.label ? ` (${x.label})` : '')).join(', ')}`)) : null,
      o.note ? el('div', { class: 'ph-ov-add' }, icon('message-square-plus'), el('span', {}, `Nota: ${o.note}`)) : null);
  };
  const ovBox = el('div', {}, overlaps.length ? [
    el('h4', { class: 'ph-ov-t' }, `Ya los tienes con el mismo número (${overlaps.length})`),
    el('p', { class: 'muted small' }, 'Se queda tu contacto; solo se le añaden los números y notas que le falten. Marca si prefieres el nombre del archivo.'),
    el('div', { class: 'ph-ov-acts' },
      el('button', { class: 'btn small', type: 'button', onclick: () => ren.forEach((cb) => { cb.checked = true; }) }, 'Usar todos los nombres del archivo'),
      el('button', { class: 'btn small', type: 'button', onclick: () => ren.forEach((cb) => { cb.checked = false; }) }, 'Dejar los míos')),
    el('ul', { class: 'ph-ovl' }, ...overlaps.map(ovRow))] : []);
  repl.onchange = () => { ovBox.hidden = repl.checked; };
  const sameN = plan.reduce((s2, p) => s2 + p.same.length, 0);
  const res = await modal({
    title: 'Importar teléfonos', cls: 'dsheet',
    body: [el('ul', { class: 'ph-imp' }, ...plan.map((p) => el('li', {}, el('b', {}, p.place.name || 'Generales'), ` · ${p.contacts.length} en el archivo`,
      p.pl ? el('span', { class: 'muted' }, ` · ${p.fresh.length} nuevos · ${p.overlap.length} ya los tienes con otro nombre o datos · ${p.same.length} iguales`) : el('span', { class: 'muted' }, ' · lugar nuevo')))),
    existing.length ? el('label', { class: 'check' }, repl, el('span', {}, `Sustituir la lista de ${existing.map((p) => `«${p.pl.name}»`).join(', ')} por la del archivo (se borran sus teléfonos actuales; se puede deshacer)`)) : null,
    ovBox,
    el('p', { class: 'muted small' }, sameN ? `${sameN} teléfono(s) ya están igual y no se tocan.` : '')],
    actions: [{ label: 'Cancelar' }, { label: 'Importar', primary: true, value: 'ok' }]
  });
  if (res !== 'ok') return;
  const now = Date.now();
  const removed = [], added = [], changed = [];
  for (const p of plan) {
    const replace = repl.checked && p.pl;
    const list = replace ? p.contacts : p.fresh;
    let pid = p.pl?.id ?? '';
    if (!p.pl && p.place.name) {
      if (!list.length) continue;
      pid = newId('places');
      put('places', pid, { ...cleanPlace({ name: p.place.name, kind: p.place.kind, order: now }), createdAt: now, updatedAt: now });
    }
    if (replace) for (const c of allContacts().filter((x) => x.placeId === pid)) { const copy = { ...c }; delete copy.id; removed.push([c.id, copy]); remove('contacts', c.id); }
    if (!replace) for (const o of p.overlap) {
      const m = store.contacts.get(o.m.id);
      if (!m) continue;
      const upd = {};
      if (o.missing.length) upd.phones = [...(m.phones || []), ...o.missing];
      if (o.note) upd.note = [m.note, o.note].filter(Boolean).join(' · ').slice(0, 500);
      if (ren.get(o)?.checked) upd.name = o.c.name;
      if (!Object.keys(upd).length) continue;
      changed.push([m.id, { phones: m.phones, note: m.note || '', name: m.name }]);
      patch('contacts', m.id, { ...upd, updatedAt: now });
    }
    const base = Math.max(now, ...allContacts().map((c) => c.order || 0)) + 1;
    list.forEach((c, i) => { const id = newId('contacts'); added.push(id); put('contacts', id, { ...c, placeId: pid, order: base + i, createdAt: now, updatedAt: now }); });
  }
  if (!added.length && !changed.length && !removed.length) { toast('Nada nuevo que importar'); return; }
  const msg = removed.length ? `Lista sustituida: ${added.length} teléfono(s)` : [added.length ? `${added.length} nuevo(s)` : '', changed.length ? `${changed.length} completado(s)` : ''].filter(Boolean).join(' · ');
  undoToast(msg, () => {
    added.forEach((id) => remove('contacts', id));
    removed.forEach(([id, c]) => put('contacts', id, c));
    changed.forEach(([id, old]) => patch('contacts', id, { ...old, updatedAt: Date.now() }));
  });
}

/** ＋ Crear → «Teléfono» */
export function createContact() { return editContact(null); }
