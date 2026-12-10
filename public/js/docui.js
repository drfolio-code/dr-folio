// Interfaz común de documentos con PDF o enlace (v1.79.0): Protocolos (sección propia), Consentimientos (pestaña de
// Info paciente) y Biblioteca. Lógica en docs.js; lugares en phones.js / phoneui.js (los mismos que Teléfonos).
import { store, put, patch, remove, newId } from './store.js';
import { el, debounce, norm, formatBytes } from './util.js';
import { toast, modal, confirm, menu, undoToast } from './ui.js';
import { icon } from './icons.js';
import { saveFile } from './files.js';
import { GENERAL, sortPlaces, placeKind } from './phones.js';
import { editPlace, managePlaces } from './phoneui.js';
import {
  DOC_TYPES, LIB_KINDS, libKind, cleanDoc, isOld, yearsOld, isStarred, docMatches, sortDocs, subGroups,
  tagCounts, hasTag, distinct, docLine, cleanFolder, cleanTags, folderOfDoc, USES, useOf, LANGS, langName, AUDIENCES, SUGGESTED_FOLDERS, suggestFrom
} from './docs.js';
import { folderView, newFolder, moveDocs, pickFolder, folderChooser, savedFolders } from './docexplorer.js';
import { allPaths } from './docfolders.js';
import { nameOf } from './docfolders.js';
import { domainOf } from './drugres.js';

const MAX_PDF = 10 * 1024 * 1024;
let ctx = { openFile: () => {}, copy: async () => {}, offline: null, sheetRow: null, onOpen: null };
export function initDocs(c) { ctx = { ...ctx, ...c }; }

const all = (type) => [...store[DOC_TYPES[type].col].values()];
export const docsLoaded = (type) => !!store.loaded[DOC_TYPES[type].col] && (!DOC_TYPES[type].byPlace || !!store.loaded.places);
const placeName = (id) => store.places.get(id)?.name || GENERAL.name;
/** Ids de los PDF que usan estos documentos (para «Limpiar archivos») */
export const docFileIds = () => Object.values(DOC_TYPES).flatMap((T) => [...store[T.col].values()].map((d) => d.fileId).filter(Boolean));

// Estado por tipo (solo en memoria; «Volver al inicio» lo borra)
const V = {};
const st = (type) => (V[type] ||= { q: '', place: 'all', kind: 'all', spec: '', tags: [], path: '', use: 'all', lang: 'all', aud: 'all', box: null, opts: {} });
export function clearDocs(type) {
  const x = st(type); x.q = ''; x.place = 'all'; x.kind = 'all'; x.spec = ''; x.tags = []; x.path = ''; x.use = 'all'; x.lang = 'all'; x.aud = 'all';
  const i = x.box?.querySelector('.dk-search'); if (i) i.value = '';
}
/** Explorador de carpetas (v2.6.0): Protocolos, Consentimientos y Hojas (v2.6.2) */
export function folderCfg(type) {
  const T = DOC_TYPES[type];
  const x = st(type);
  return {
    kind: T.folders, col: T.col, docs: all(type), folderOf: folderOfDoc, rootLabel: T.name,
    folderPatch: (path) => (type === 'consents' ? { folder: path, specialty: '' } : { folder: path }),
    path: x.path, onPath: (p) => { x.path = p; draw(type); x.box?.querySelector('.dk-scroll')?.scrollTo?.(0, 0); }
  };
}
export function docsChanged(type) { const x = st(type); if (x.box?.isConnected) draw(type); }

/**
 * Pinta la lista dentro de `box` (una vez; después basta con docsChanged).
 * opts: { head: true (cabecera con título y botones) | false, title }
 */
export function mountDocs(box, type, opts = {}) {
  const T = DOC_TYPES[type];
  const x = st(type);
  x.opts = opts;
  if (x.box !== box || !box.querySelector('.dk-list')) {
    x.box = box;
    const search = el('input', { type: 'search', class: 'dk-search', placeholder: `Buscar ${T.name.toLowerCase()}`, 'aria-label': `Buscar en ${T.name}`, autocomplete: 'off', enterkeyhint: 'search', value: x.q,
      oninput: debounce((e) => { x.q = e.target.value; draw(type); }, 120) });
    const actions = el('div', { class: 'kt-actions' },
      T.folders ? el('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Nueva carpeta', title: 'Nueva carpeta', onclick: async () => { const p = await newFolder(folderCfg(type)); if (p) { x.path = p; draw(type); } } }, icon('folder-plus')) : null,
      T.folders
        ? el('button', { class: 'btn sm primary', type: 'button', 'aria-label': 'Añadir PDF', title: 'Añadir PDF (puedes elegir varios)', onclick: () => addPdfs(type) }, icon('plus'), el('span', { class: 'dk-btn-t' }, ' PDF'))
        : el('button', { class: 'btn sm primary', type: 'button', 'aria-label': `Nuevo ${T.one}`, title: `Nuevo ${T.one}`, onclick: () => editDoc(type, null) }, icon('plus'), el('span', { class: 'dk-btn-t' }, ` ${T.One}`)),
      el('button', { class: 'icon-btn', type: 'button', 'aria-label': `Más opciones de ${T.name}`, onclick: (e) => sectionMenu(type, e.currentTarget) }, icon('ellipsis')));
    box.replaceChildren(
      opts.head === false ? el('div', { class: 'dk-toolbar' }, search, actions)
        : el('div', { class: 'home-head kt-head dk-head' }, el('h2', {}, icon(T.icon), el('span', {}, opts.title || T.name)), el('span', { class: 'spacer' }), actions),
      el('div', { class: 'kt-scroll dk-scroll' }, el('div', { class: 'kt-inner dk-inner' },
        opts.head === false ? null : search,
        el('div', { class: 'dk-filters' }),
        el('div', { class: 'dk-list' }))));
  }
  draw(type);
}

function sectionMenu(type, anchor) {
  const T = DOC_TYPES[type];
  menu(anchor, [
    T.folders ? { icon: 'file-up', label: 'Añadir PDF…', onClick: () => addPdfs(type) } : { icon: 'plus', label: `Nuevo ${T.one}`, onClick: () => editDoc(type, null) },
    T.folders ? { icon: 'link', label: 'Añadir con un enlace (sin PDF)…', onClick: () => editDoc(type, null, { folder: st(type).path, linkOnly: true }) } : null,
    T.folders ? { icon: 'folder-tree', label: 'Carpetas sugeridas…', onClick: () => suggestFolders(type) } : null,
    T.folders ? { icon: 'folder-plus', label: 'Nueva carpeta…', onClick: async () => { const p = await newFolder(folderCfg(type)); if (p) { st(type).path = p; draw(type); } } } : null,
    T.byPlace ? { icon: 'map-pin', label: 'Lugares…', onClick: () => managePlaces() } : null,
    T.offline && ctx.offline ? { icon: 'hard-drive', label: 'Guardados en este móvil…', onClick: () => ctx.offline.manage() } : null,
    { icon: 'copy', label: 'Copiar la lista (títulos y enlaces)', onClick: () => ctx.copy(sortDocs(all(type), type).map(docLine).join('\n')) }
  ]);
}

// ---------- Filtros ----------
function chip(label, on, onClick, extra = {}) {
  return el('button', { type: 'button', class: `chip dk-chip ${on ? 'on' : ''}`, 'aria-pressed': String(!!on), onclick: onClick, ...extra }, label);
}
function drawFilters(type, docs) {
  const T = DOC_TYPES[type];
  const x = st(type);
  const box = x.box.querySelector('.dk-filters');
  const rows = [];
  if (T.byPlace) {
    const used = new Set(docs.map((d) => (store.places.has(d.placeId) ? d.placeId : '')));
    const places = sortPlaces([...store.places.values()].filter((p) => !p.archived || used.has(p.id))).filter((p) => used.has(p.id) || p.current);
    if (T.placeOptional && ![...used].some(Boolean)) { /* hojas: todas «General» → sin filtro de lugar */ }
    else if (places.length || used.has('')) {
      const opts = [{ id: 'all', name: 'Todos' }, ...places.map((p) => ({ id: p.id, name: p.name, cur: p.current })), ...(used.has('') && places.length ? [{ id: '', name: GENERAL.name }] : [])];
      if (opts.length > 2) rows.push(el('div', { class: 'dk-chips', role: 'group', 'aria-label': 'Lugar' }, ...opts.map((o) => chip(o.cur ? [icon('map-pin'), ` ${o.name}`] : o.name, x.place === o.id, () => { x.place = o.id; draw(type); }))));
    }
  } else if (type === 'library') {
    const n = (k) => docs.filter((d) => d.kind === k).length;
    rows.push(el('div', { class: 'dk-chips', role: 'group', 'aria-label': 'Tipo' }, chip('Todos', x.kind === 'all', () => { x.kind = 'all'; draw(type); }),
      ...LIB_KINDS.filter((k) => n(k.id)).map((k) => chip([icon(k.icon), ` ${k.many} `, el('small', {}, String(n(k.id)))], x.kind === k.id, () => { x.kind = x.kind === k.id ? 'all' : k.id; draw(type); }))));
  }
  if (T.defUse) {
    const n = (u) => docs.filter((d) => useOf(d, type).id === u).length;
    const us = USES.filter((u) => n(u.id));
    if (us.length > 1) rows.push(el('div', { class: 'dk-chips', role: 'group', 'aria-label': 'Uso' }, chip('Todo', x.use === 'all', () => { x.use = 'all'; draw(type); }),
      ...us.map((u) => chip([icon(u.icon), ` ${u.name} `, el('small', {}, String(n(u.id)))], x.use === u.id, () => { x.use = x.use === u.id ? 'all' : u.id; draw(type); }))));
  }
  if (T.langs) {
    const auds = AUDIENCES.filter((a) => a.id && docs.some((d) => d.audience === a.id));
    const langs = [...new Set(docs.map((d) => d.lang || 'es'))];
    const kids = [];
    if (auds.length) kids.push(chip('Todos', x.aud === 'all', () => { x.aud = 'all'; draw(type); }),
      ...auds.map((a) => chip(a.name, x.aud === a.id, () => { x.aud = x.aud === a.id ? 'all' : a.id; draw(type); })));
    if (langs.length > 1) kids.push(el('select', { class: 'dk-spec', 'aria-label': 'Idioma', onchange: (e) => { x.lang = e.target.value; draw(type); } },
      el('option', { value: 'all' }, 'Todos los idiomas'), ...LANGS.filter((l) => langs.includes(l.id)).map((l) => el('option', { value: l.id, selected: x.lang === l.id }, l.name))));
    if (kids.length) rows.push(el('div', { class: 'dk-chips', role: 'group', 'aria-label': 'Para quién e idioma' }, ...kids));
  }
  if (T.sub === 'specialty') {
    const specs = distinct(docs, 'specialty');
    if (specs.length > 1) {
      const sel = el('select', { class: 'dk-spec', 'aria-label': 'Especialidad', onchange: (e) => { x.spec = e.target.value; draw(type); } },
        el('option', { value: '' }, 'Todas las especialidades'), ...specs.map((v) => el('option', { value: v, selected: norm(v) === norm(x.spec) }, v)));
      rows.push(el('div', { class: 'dk-chips' }, sel));
    }
  }
  const tags = tagCounts(docs);
  if (tags.length) rows.push(el('div', { class: 'dk-chips dk-tags', role: 'group', 'aria-label': 'Etiquetas' }, icon('tag'),
    ...tags.map((t) => chip([t.name, ' ', el('small', {}, String(t.n))], x.tags.some((y) => norm(y) === norm(t.name)), () => {
      x.tags = x.tags.some((y) => norm(y) === norm(t.name)) ? x.tags.filter((y) => norm(y) !== norm(t.name)) : [...x.tags, t.name]; draw(type);
    }))));
  box.replaceChildren(...rows);
}

// ---------- Lista ----------
function draw(type) {
  drawInner(type);
  const x = st(type);
  if (x.flash && x.box?.isConnected) {
    const row = x.box.querySelector(`.dk-row[data-id="${CSS.escape(x.flash)}"]`);
    if (row) { x.flash = null; setTimeout(() => row.scrollIntoView?.({ block: 'center' }), 60); setTimeout(() => row.classList.remove('mention-flash'), 2600); }
  }
}
function drawInner(type) {
  const T = DOC_TYPES[type];
  const x = st(type);
  if (!x.box) return;
  const list = x.box.querySelector('.dk-list');
  if (!docsLoaded(type)) { list.replaceChildren(el('div', { class: 'list-empty' }, 'Cargando…')); return; }
  const docs = all(type);
  drawFilters(type, docs);
  if (!docs.length) { list.replaceChildren(emptyState(type)); return; }
  const words = norm(x.q.trim()).split(/\s+/).filter(Boolean);
  let shown = docs.filter((d) => (!words.length || docMatches(d, words, T.byPlace ? placeName(d.placeId) : ''))
    && (!T.byPlace || x.place === 'all' || (store.places.has(d.placeId) ? d.placeId : '') === x.place)
    && (T.byPlace || x.kind === 'all' || d.kind === x.kind)
    && (!x.spec || norm(d.specialty || '') === norm(x.spec))
    && x.tags.every((t) => hasTag(d, t))
    && (!T.defUse || x.use === 'all' || useOf(d, type).id === x.use)
    && (!T.langs || x.lang === 'all' || (d.lang || 'es') === x.lang)
    && (!T.langs || x.aud === 'all' || (d.audience || '') === x.aud));
  // v2.6.0: sin buscar ni etiquetas, Protocolos y Consentimientos se ven por carpetas
  if (T.folders && !words.length && !x.tags.length) {
    const starred = shown.filter((d) => isStarred(d, type));
    const multiPlace = T.byPlace && x.place === 'all' && new Set(shown.map((d) => (store.places.has(d.placeId) ? d.placeId : ''))).size > 1;
    list.replaceChildren(...folderView({ ...folderCfg(type), shown,
      row: (d) => docRow(type, d, { place: multiPlace }),
      top: starred.length ? [group(type, icon('pin'), 'Fijados', [{ key: '', items: sortDocs(starred, type) }], { flat: true, where: true })] : null,
      emptyText: x.place === 'all' ? `Aún no hay ${T.name.toLowerCase()}.` : `Ningún ${T.one} en este lugar.` }));
    return;
  }
  if (!shown.length) { list.replaceChildren(el('div', { class: 'list-empty' }, `Ningún ${T.one} coincide.`)); return; }
  const out = [];
  const starred = shown.filter((d) => isStarred(d, type));
  if (starred.length && !words.length) out.push(group(type, icon(T.star === 'favorite' ? 'star' : 'pin'), T.star === 'favorite' ? 'Favoritos' : 'Fijados', [{ key: '', items: sortDocs(starred, type) }], { flat: true }));
  if (T.byPlace) {
    const bucket = new Map();
    for (const d of shown) { const k = store.places.has(d.placeId) ? d.placeId : ''; if (!bucket.has(k)) bucket.set(k, []); bucket.get(k).push(d); }
    const places = sortPlaces([...store.places.values()]);
    const order = [...places.filter((p) => p.current && !p.archived), GENERAL, ...places.filter((p) => !p.current && !p.archived), ...places.filter((p) => p.archived)];
    for (const p of order) {
      const items = bucket.get(p.id);
      if (!items?.length) continue;
      out.push(group(type, icon(p.general ? 'folder' : placeKind(p.kind).icon), p.name, subGroups(items, type), { current: p.current, archived: p.archived }));
    }
  } else if (type !== 'library') {
    out.push(group(type, icon('folder'), 'Resultados', subGroups(shown, type), { flat: false, where: false }));
  } else {
    for (const k of LIB_KINDS) {
      const items = shown.filter((d) => d.kind === k.id);
      if (items.length) out.push(group(type, icon(k.icon), k.many, subGroups(items, type)));
    }
  }
  list.replaceChildren(...out);
}
function group(type, ico, title, subs, { current = false, archived = false, flat = false, where = false } = {}) {
  const multi = !flat && (subs.length > 1 || (subs[0] && subs[0].key));
  return el('section', { class: `dk-group ${archived ? 'arch' : ''}` },
    el('h3', { class: 'dk-gh' }, ico, el('span', {}, title), current ? el('span', { class: 'ph-cur' }, 'Actual') : null, archived ? el('span', { class: 'muted small' }, '· archivado') : null),
    ...subs.flatMap((sg) => [multi ? el('div', { class: 'dk-sub' }, icon(DOC_TYPES[type].sub === 'folder' ? 'folder' : 'tag'), ` ${sg.label || 'Sin clasificar'}`) : null, ...sg.items.map((d) => docRow(type, d, { folder: where }))]));
}
function emptyState(type) {
  const T = DOC_TYPES[type];
  const txt = {
    protocols: ['Sube los protocolos en PDF (hasta 10 MB), listos para consultar e imprimir.', 'Ordénalos en carpetas y por lugar (los mismos que en Teléfonos). Si alguno pesa mucho, pon su enlace.'],
    consents: ['Sube los consentimientos informados en PDF, listos para imprimir y firmar.', 'Ordénalos en carpetas. Sin datos de pacientes: solo el documento en blanco.'],
    sheets: ['Sube las hojas y consejos en PDF (recomendaciones al alta, dietas, ejercicios…), listas para imprimir.', 'Puedes elegir varios PDF a la vez. Ordénalos en carpetas. Sin datos del paciente.'],
    library: ['Guías, libros, artículos y webs: pega el enlace (Drive incluido) o sube un PDF.', 'Los PDF se pueden guardar en este móvil para leerlos sin conexión.']
  }[type];
  return el('div', { class: 'kt-empty' }, el('p', { class: 'big' }, icon(T.icon)), ...txt.map((t, i) => el('p', { class: i ? 'muted small' : '' }, t)),
    T.folders ? el('button', { class: 'btn primary', type: 'button', onclick: () => addPdfs(type) }, icon('file-up'), ' Añadir PDF')
      : el('button', { class: 'btn primary', type: 'button', onclick: () => editDoc(type, null) }, icon('plus'), ` Añadir ${T.one}`));
}

/** Fila de un documento (también la usa Buscar) */
export function docRow(type, d, { showWhere = false, place = false, folder = false } = {}) {
  if (type === 'sheets' && !d.fileId && !d.url && ctx.sheetRow) return ctx.sheetRow(d, { showFolder: showWhere || folder });
  const T = DOC_TYPES[type];
  const old = isOld(d);
  const off = T.offline && ctx.offline?.has(d.id);
  const where = showWhere || place ? (T.byPlace ? placeName(d.placeId) : libKind(d.kind).name) : '';
  const u = T.defUse ? useOf(d, type) : null;
  const badges = [u && u.id !== T.defUse ? el('span', { class: 'dk-badge' }, icon(u.icon), ` ${u.name}`) : null,
    T.langs && d.lang && d.lang !== 'es' ? el('span', { class: 'dk-badge' }, langName(d.lang)) : null,
    T.langs && d.audience ? el('span', { class: 'dk-badge' }, AUDIENCES.find((a) => a.id === d.audience)?.name || '') : null].filter(Boolean);
  const meta = [where, showWhere || folder ? (T.folders ? folderOfDoc(d) : (d.folder || d.specialty)) : '', type === 'library' ? d.society : '', d.year || '', d.fileId ? `PDF${d.fileSize ? ` · ${formatBytes(d.fileSize)}` : ''}` : '', d.url ? domainOf(d.url) : ''].filter(Boolean).join(' · ');
  const fl = st(type).flash === d.id;
  return el('div', { class: `dk-row ${old ? 'old' : ''} ${fl ? 'mention-flash' : ''}`, 'data-id': d.id },
    el('button', { class: 'dk-open', type: 'button', onclick: () => openDoc(type, d), title: d.fileId || off ? 'Abrir PDF' : d.url ? 'Abrir enlace' : 'Ver' },
      el('span', { class: `dk-ico ${d.fileId ? 'pdf' : 'lnk'}` }, icon(d.fileId ? 'file-text' : d.url ? 'link' : 'file')),
      el('span', { class: 'dk-main' },
        el('span', { class: 'dk-title' }, isStarred(d, type) ? icon(T.star === 'favorite' ? 'star' : 'pin', 'dk-star') : null, el('span', {}, d.title || 'Sin título')),
        meta ? el('span', { class: 'dk-meta' }, meta, off ? el('span', { class: 'dk-off' }, ' · ', icon('hard-drive'), ' en este móvil') : null) : null,
        badges.length ? el('span', { class: 'dk-badges' }, ...badges) : null,
        old ? el('span', { class: 'dk-old' }, icon('triangle-alert'), ` Revisa si hay versión nueva (${yearsOld(d)} años)`) : null,
        (d.tags || []).length ? el('span', { class: 'dk-tagline' }, ...d.tags.map((t) => el('span', { class: 'dk-tag' }, t))) : null)),
    d.fileId && ctx.print ? el('button', { class: 'icon-btn dk-more dk-print', type: 'button', title: 'Imprimir', 'aria-label': `Imprimir ${d.title}`, onclick: () => { ctx.onOpen?.(type, d); ctx.print(d.fileId, pdfName(d)); } }, icon('printer')) : null,
    el('button', { class: 'icon-btn dk-more', type: 'button', 'aria-label': `Opciones de ${d.title}`, onclick: (e) => docMenu(type, d, e.currentTarget) }, icon('ellipsis')));
}

/** v2.14.0: el nombre que se ve y con el que se comparte es el título (no el nombre original del archivo) */
export const pdfName = (d) => (d.title ? `${String(d.title).replace(/[\\/:*?"<>|]/g, ' ').trim()}.pdf` : d.fileName || 'Documento.pdf');
/** v2.14.0: deja la lista en la carpeta del documento (para subir por las carpetas) y lo resalta */
export function revealDoc(type, d) {
  clearDocs(type);
  const T = DOC_TYPES[type];
  const x = st(type);
  if (T.folders) x.path = folderOfDoc(d) || '';
  x.flash = d.id;
  if (x.box?.isConnected) draw(type);
}
export async function openDoc(type, d) {
  ctx.onOpen?.(type, d);
  if (DOC_TYPES[type].offline && ctx.offline?.has(d.id)) { ctx.offline.open(d); return; }
  if (d.fileId) { ctx.openFile(d.fileId, pdfName(d)); return; }
  if (d.url) { window.open(d.url, '_blank', 'noopener'); return; }
  editDoc(type, d.id);
}
function docMenu(type, d, anchor) {
  const T = DOC_TYPES[type];
  const star = isStarred(d, type);
  const off = T.offline && ctx.offline;
  menu(anchor, [
    d.fileId ? { icon: 'file-text', label: 'Abrir', onClick: () => openDoc(type, d) } : null,
    ctx.print && d.fileId ? { icon: 'printer', label: 'Imprimir', onClick: () => { ctx.onOpen?.(type, d); ctx.print(d.fileId, pdfName(d)); } } : null,
    d.url ? { icon: 'external-link', label: 'Abrir enlace', onClick: () => { ctx.onOpen?.(type, d); window.open(d.url, '_blank', 'noopener'); } } : null,
    d.url ? { icon: 'copy', label: 'Copiar enlace', onClick: () => ctx.copy(d.url) } : null,
    off && off.has(d.id) ? { icon: 'trash-2', label: 'Quitar de este móvil', onClick: () => off.drop(d.id) } : null,
    off && !off.has(d.id) && off.can(d) ? { icon: 'hard-drive-download', label: 'Guardar en este móvil', onClick: () => off.keep(d) } : null,
    '-',
    { icon: 'pencil', label: 'Cambiar el nombre…', onClick: () => renameDoc(type, d) },
    T.folders ? { icon: 'folder-input', label: 'Mover a carpeta…', onClick: () => moveDocs(folderCfg(type), [d]) } : null,
    { icon: 'file-up', label: d.fileId ? 'Sustituir el PDF…' : 'Añadir un PDF…', onClick: () => replacePdf(type, d) },
    { icon: T.star === 'favorite' ? (star ? 'star-off' : 'star') : (star ? 'pin-off' : 'pin'), label: T.star === 'favorite' ? (star ? 'Quitar de favoritos' : 'Favorito') : (star ? 'Desfijar' : 'Fijar arriba'),
      onClick: () => put(T.col, d.id, { [T.star]: !star, updatedAt: Date.now() }) },
    { icon: 'sliders-horizontal', label: 'Más datos (año, etiquetas, nota…)', onClick: () => editDoc(type, d.id) },
    '-',
    { icon: 'trash-2', label: 'Eliminar', danger: true, onClick: () => deleteDoc(type, d) }
  ]);
}
async function renameDoc(type, d) {
  const inp = el('input', { type: 'text', maxlength: 200, value: d.title || '', 'aria-label': 'Nombre' });
  const res = await modal({ title: 'Cambiar el nombre', cls: 'dsheet', body: [inp], actions: [{ label: 'Cancelar' }, { label: 'Guardar', primary: true, value: 'ok' }] });
  if (res !== 'ok' || !inp.value.trim()) return;
  const title = inp.value.trim().slice(0, 200);
  const col = DOC_TYPES[type].col;
  const cur = store[col]?.get(d.id) || d;
  const data = { title, ...(cur.fileId ? { fileName: pdfName({ title }) } : {}), updatedAt: Date.now() };
  // v2.14.0: también en memoria al momento (Inicio, Buscar, el visor) y en los datos del archivo
  store[col]?.set(d.id, { ...cur, ...data });
  put(col, d.id, data);
  if (cur.fileId && store.files.has(cur.fileId)) { store.files.set(cur.fileId, { ...store.files.get(cur.fileId), name: data.fileName }); patch('files', cur.fileId, { name: data.fileName }); }
  ctx.onRename?.(type, d.id);
  draw(type);
}
const pdfOk = (f) => !f.type || f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
const titleOf = (name) => name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim() || 'Documento';
/** Abre el selector de archivos (PDF). multiple = varios a la vez */
function choosePdfs(multiple) {
  return new Promise((resolve) => {
    const inp = el('input', { type: 'file', accept: 'application/pdf,.pdf', multiple, hidden: true });
    inp.addEventListener('change', () => { const fs = [...inp.files]; inp.remove(); resolve(fs); });
    inp.addEventListener('cancel', () => { inp.remove(); resolve([]); });
    document.body.append(inp);
    inp.click();
  });
}
async function replacePdf(type, d) {
  const [f] = await choosePdfs(false);
  if (!f) return;
  if (!pdfOk(f)) { toast('Solo PDF', 'error'); return; }
  if (f.size > MAX_PDF) { toast(`El PDF ocupa ${formatBytes(f.size)}: el máximo es 10 MB`, 'error', 5000); return; }
  toast('Subiendo el PDF…');
  let fileId;
  try { fileId = await saveFile(f, { docId: d.id, name: f.name, kind: 'file' }); } catch (e) { toast(e.message || String(e), 'error'); return; }
  put(DOC_TYPES[type].col, d.id, { fileId, fileName: f.name, fileSize: f.size, updatedAt: Date.now() });
  if (d.fileId && d.fileId !== fileId) setTimeout(() => ctx.dropFiles?.([d.fileId]), 1500);
  if (DOC_TYPES[type].offline && ctx.offline?.has(d.id)) ctx.offline.drop(d.id, { quiet: true });
  toast(d.fileId ? 'PDF sustituido' : 'PDF añadido', 'ok');
}

// ---------- Clasificar (v2.6.3): la misma pantalla en los tres, con lo importante primero en cada uno ----------
const LAST = (type) => `drfolio.docLast.${type}`;
const lastOf = (type) => { try { return JSON.parse(localStorage.getItem(LAST(type)) || '{}') || {}; } catch { return {}; } };
const chipBtn = (label, on, onclick, extra = {}) => el('button', { type: 'button', class: `chip dk-chip ${on ? 'on' : ''}`, 'aria-pressed': String(!!on), onclick, ...extra }, label);
/** Una fila con su título */
const fRow = (label, ...kids) => el('div', { class: 'rf dk-cf' }, el('span', { class: 'rf-l' }, label), ...kids);

/** Lugar en chips: General + los lugares (los de Teléfonos) + «＋ Lugar» */
function placePicker(init) {
  let val = store.places.has(init) ? init : '';
  const box = el('div', { class: 'dk-chips dk-wrap' });
  const draw = () => box.replaceChildren(
    chipBtn([icon('globe'), ' General'], val === '', () => { val = ''; draw(); }),
    ...sortPlaces([...store.places.values()].filter((p) => !p.archived || p.id === val)).map((p) =>
      chipBtn([icon(placeKind(p.kind).icon), ` ${p.name}`], val === p.id, () => { val = p.id; draw(); })),
    chipBtn([icon('plus'), ' Lugar'], false, async () => { const id = await editPlace(null); if (id) { val = id; draw(); } }));
  draw();
  return { node: box, get value() { return val; } };
}
/** Etiquetas: las usadas en chips para marcar + escribir una nueva */
function tagPicker(type, init = []) {
  let sel = [...init];
  const used = tagCounts(all(type)).map((t) => t.name);
  const extra = sel.filter((t) => !used.some((u) => norm(u) === norm(t)));
  const box = el('div', { class: 'dk-chips dk-wrap' });
  const inp = el('input', { type: 'text', maxlength: 40, placeholder: 'Nueva etiqueta (p. ej. sedación)', 'aria-label': 'Nueva etiqueta', 'data-own-enter': '1' });
  const on = (t) => sel.some((x) => norm(x) === norm(t));
  const draw = () => box.replaceChildren(...[...used, ...extra].map((t) => chipBtn([on(t) ? icon('check') : null, ` ${t}`], on(t), () => { sel = on(t) ? sel.filter((x) => norm(x) !== norm(t)) : [...sel, t]; draw(); })));
  const add = () => { const v = inp.value.replace(/[,;]/g, ' ').trim(); if (!v) return; if (!on(v)) { sel.push(v); if (![...used, ...extra].some((u) => norm(u) === norm(v))) extra.push(v); } inp.value = ''; draw(); };
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
  draw();
  const node = el('div', {}, box, el('div', { class: 'dk-tagadd' }, inp, el('button', { type: 'button', class: 'btn sm', onclick: add }, icon('plus'), ' Añadir')));
  return { node, get value() { add(); return cleanTags(sel); }, set value(v) { sel = [...v]; for (const t of v) if (![...used, ...extra].some((u) => norm(u) === norm(t))) extra.push(t); draw(); } };
}
/** Elegir uno entre varios en chips */
function segPick(options, init) {
  let val = init;
  const box = el('div', { class: 'dk-chips dk-wrap' });
  const draw = () => box.replaceChildren(...options.map((o) => chipBtn([o.icon ? icon(o.icon) : null, ` ${o.name}`], val === o.id, () => { val = o.id; draw(); })));
  draw();
  return { node: box, get value() { return val; } };
}

/**
 * Campos de clasificación según el tipo. init = el documento (o lo propuesto).
 * Protocolos y consentimientos: Lugar · Carpeta · Etiquetas · Uso · Año (· Fijar). Hojas: Carpeta · Para quién · Idioma · Etiquetas · Uso, y en «Más datos» Lugar, Año y Fijar.
 */
function classForm(type, init = {}) {
  const T = DOC_TYPES[type];
  const sheets = type === 'sheets';
  const place = placePicker(init.placeId || '');
  const folder = folderChooser(folderCfg(type), init.folder || '');
  const tags = tagPicker(type, init.tags || []);
  const use = segPick(USES, useOf(init, type).id);
  const year = el('input', { type: 'text', inputmode: 'numeric', value: init.year || '', maxlength: 4, placeholder: `p. ej. ${new Date().getFullYear()}`, 'aria-label': 'Año', class: 'dk-year' });
  const yearHint = el('small', { class: 'dk-old-hint' });
  const checkYear = () => { const y = Number(year.value); const n = y > 1949 ? new Date().getFullYear() - y : 0; yearHint.textContent = n > 4 ? `Tiene ${n} años: saldrá el aviso «Revisa si hay versión nueva».` : ''; };
  year.addEventListener('input', checkYear); checkYear();
  const pinned = el('input', { type: 'checkbox', checked: !!init.pinned });
  const pinRow = el('label', { class: 'check' }, pinned, el('span', {}, 'Fijar arriba (los que más usas)'));
  const lang = sheets ? el('select', { 'aria-label': 'Idioma' }, ...LANGS.map((l) => el('option', { value: l.id, selected: l.id === (init.lang || 'es') }, l.name))) : null;
  const aud = sheets ? segPick(AUDIENCES, init.audience || '') : null;
  const note = el('textarea', { rows: 2, maxlength: 1000, placeholder: 'p. ej. quién lo actualiza, dónde está el original (opcional)', 'aria-label': 'Nota' }, init.note || '');
  const yearRow = fRow('Año o versión', year, yearHint);
  const nodes = sheets
    ? [fRow('Carpeta (tema)', folder.node), fRow('Para quién', aud.node), fRow('Idioma', lang), fRow('Etiquetas', tags.node), fRow('Uso', use.node),
      el('details', { class: 'dk-more-f' }, el('summary', {}, 'Más datos: lugar, año, fijar, nota'),
        fRow('Lugar', place.node, el('small', { class: 'muted' }, 'Solo si es de un centro concreto; si no, General.')), yearRow, pinRow, fRow('Nota', note))]
    : [fRow('Lugar', place.node), fRow('Carpeta', folder.node), fRow('Etiquetas', tags.node), fRow('Uso', use.node), yearRow,
      type === 'protocols' ? pinRow : null,
      el('details', { class: 'dk-more-f' }, el('summary', {}, type === 'protocols' ? 'Más datos: nota' : 'Más datos: fijar, nota'), type === 'protocols' ? null : pinRow, fRow('Nota', note))];
  return {
    nodes: nodes.filter(Boolean), folder, tags,
    value: () => ({ placeId: place.value, folder: folder.value, tags: tags.value, use: use.value, year: year.value, pinned: pinned.checked, note: note.value,
      ...(sheets ? { lang: lang.value, audience: aud.value } : {}) })
  };
}

/**
 * Añadir PDF (los mismos pasos en Protocolos, Consentimientos y Hojas): 1) elegir uno o varios PDF; 2) nombre y
 * clasificación en una sola pantalla (con lo último usado y lo que sugiere el nombre del archivo); 3) Guardar.
 */
export async function addPdfs(type, { folder = null } = {}) {
  const T = DOC_TYPES[type];
  const x = st(type);
  const files = await choosePdfs(true);
  if (!files.length) return;
  const bad = files.filter((f) => !pdfOk(f));
  const big = files.filter((f) => pdfOk(f) && f.size > MAX_PDF);
  const ok = files.filter((f) => pdfOk(f) && f.size <= MAX_PDF);
  if (bad.length || big.length) toast([bad.length ? `${bad.length} no son PDF` : '', big.length ? `${big.length} pasan de 10 MB (mejor un enlace)` : ''].filter(Boolean).join(' · '), 'error', 6000);
  if (!ok.length) return;
  const last = lastOf(type);
  const cur = [...store.places.values()].find((p) => p.current && !p.archived);
  const paths = [...allPaths(all(type).map(folderOfDoc), savedFolders(T.folders))];
  const sug = suggestFrom(ok.map((f) => f.name).join(' '), paths, tagCounts(all(type)).map((t) => t.name));
  const init = {
    placeId: x.place !== 'all' ? x.place : (last.placeId ?? (type === 'sheets' ? '' : cur?.id || '')),
    folder: folder ?? (x.path || sug.folder || last.folder || ''),
    tags: [...new Set([...x.tags, ...sug.tags])],
    use: x.use && x.use !== 'all' ? x.use : (last.use || T.defUse),
    lang: last.lang || 'es', audience: x.aud && x.aud !== 'all' ? x.aud : (last.audience || ''), year: ''
  };
  const names = ok.map((f) => el('input', { type: 'text', maxlength: 200, value: titleOf(f.name), 'aria-label': `Nombre de ${f.name}` }));
  const list = el('div', { class: 'dk-addlist' }, ...ok.map((f, i) => el('div', { class: 'dk-additem' },
    el('span', { class: 'dk-ico pdf' }, icon('file-text')),
    el('span', { class: 'dk-addmain' }, names[i], el('small', { class: 'muted' }, `${f.name} · ${formatBytes(f.size)}`)))));
  const form = classForm(type, init);
  const hint = sug.folder || sug.tags.length ? el('p', { class: 'dk-sughint' }, icon('sparkles'), ` Propuesto por el nombre del archivo: ${[sug.folder, ...sug.tags].filter(Boolean).join(' · ')}`) : null;
  const res = await modal({ title: ok.length > 1 ? `Añadir ${ok.length} PDF a ${T.name}` : `Añadir PDF a ${T.name}`, cls: 'dsheet dk-add', autofocus: false,
    body: [fRow(ok.length > 1 ? 'Nombres' : 'Nombre', list), hint, ...form.nodes, ok.length > 1 ? el('p', { class: 'muted small' }, 'La clasificación se aplica a todos; luego puedes cambiar cada uno.') : null],
    actions: [{ label: 'Cancelar' }, { label: 'Guardar', primary: true, value: 'ok' }] });
  if (res !== 'ok') return;
  const v = form.value();
  localStorage.setItem(LAST(type), JSON.stringify({ placeId: v.placeId, folder: v.folder, use: v.use, lang: v.lang, audience: v.audience }));
  toast(ok.length > 1 ? `Subiendo ${ok.length} PDF…` : 'Subiendo el PDF…');
  let n = 0;
  for (let i = 0; i < ok.length; i++) {
    const f = ok[i];
    const id = newId(T.col);
    let fileId;
    try { fileId = await saveFile(f, { docId: id, name: f.name, kind: 'file' }); } catch (e) { toast(`${f.name}: ${e.message || e}`, 'error', 6000); continue; }
    const now = Date.now();
    const data = cleanDoc({ ...v, title: names[i].value || titleOf(f.name), fileId, fileName: f.name, fileSize: f.size }, type);
    put(T.col, id, { ...data, ...(type === 'sheets' ? { html: '', body: '', uses: 0, lastUsedAt: 0 } : {}), createdAt: now, updatedAt: now });
    n++;
  }
  if (n) { x.path = v.folder; toast(n > 1 ? `${n} PDF añadidos` : 'PDF añadido', 'ok'); draw(type); }
}

/** Editar un documento de Protocolos, Consentimientos u Hojas: nombre, PDF, la misma clasificación y el enlace */
async function editClassified(type, id, preset = {}) {
  const T = DOC_TYPES[type];
  const old = id ? store[T.col].get(id) : null;
  const init = old ? { ...old, folder: folderOfDoc(old) } : { ...preset, placeId: st(type).place !== 'all' ? st(type).place : (type === 'sheets' ? '' : [...store.places.values()].find((p) => p.current && !p.archived)?.id || ''), use: T.defUse };
  const title = el('input', { type: 'text', value: init.title || '', maxlength: 200, placeholder: 'Nombre', 'aria-label': 'Nombre' });
  let file = old?.fileId ? { id: old.fileId, name: old.fileName, size: old.fileSize } : null;
  let blob = null;
  const fileBox = el('div', { class: 'dk-file' });
  const drawFile = () => fileBox.replaceChildren(file
    ? el('div', { class: 'dk-file-on' }, icon('file-text'), el('span', {}, `${file.name || 'PDF'}${file.size ? ` · ${formatBytes(file.size)}` : ''}`),
      el('button', { class: 'btn sm', type: 'button', onclick: async () => { const [f] = await choosePdfs(false); if (!f) return; if (!pdfOk(f) || f.size > MAX_PDF) { toast('Solo PDF de hasta 10 MB', 'error'); return; } blob = f; file = { id: '', name: f.name, size: f.size }; drawFile(); } }, icon('file-up'), ' Cambiar'))
    : el('button', { class: 'btn sm primary', type: 'button', onclick: async () => { const [f] = await choosePdfs(false); if (!f) return; if (!pdfOk(f) || f.size > MAX_PDF) { toast('Solo PDF de hasta 10 MB', 'error'); return; } blob = f; file = { id: '', name: f.name, size: f.size }; if (!title.value.trim()) title.value = titleOf(f.name); drawFile(); } }, icon('file-up'), ' Elegir PDF (máx. 10 MB)'));
  drawFile();
  const url = el('input', { type: 'url', inputmode: 'url', value: init.url || '', maxlength: 1000, placeholder: 'https://… (Drive, intranet, web)', 'aria-label': 'Enlace' });
  const form = classForm(type, init);
  const res = await modal({ title: old ? `Editar ${T.one}` : `Nuevo ${T.one} con enlace`, cls: 'dsheet dk-add', autofocus: !old,
    body: [fRow('Nombre', title), fRow('PDF', fileBox), ...form.nodes,
      el('details', { class: 'dk-linkopt', open: !!init.url || !!preset.linkOnly }, el('summary', {}, 'Enlace en lugar de PDF (opcional)'),
        fRow('', url, el('small', { class: 'muted' }, 'Solo si el PDF pasa de 10 MB o está en la intranet o en Drive («Compartir» → «Copiar enlace»).')))],
    actions: [...(old ? [{ label: 'Eliminar', danger: true, value: 'del' }] : []), { label: 'Cancelar' }, { label: 'Guardar', primary: true, value: 'ok', onClick: () => {
      if (!title.value.trim()) { toast('Escribe un nombre', 'error'); title.focus(); return false; }
      if (url.value.trim() && !cleanDoc({ url: url.value }, type).url) { toast('El enlace debe empezar por https:// o http://', 'error'); return false; }
      if (!file && !blob && !url.value.trim()) { toast('Elige un PDF o pon un enlace', 'error'); return false; }
      return true;
    } }] });
  if (res === 'del') { deleteDoc(type, old); return null; }
  if (res !== 'ok') return null;
  const nid = old?.id || newId(T.col);
  let fileId = file?.id || '';
  if (blob) { try { fileId = await saveFile(blob, { docId: nid, name: file.name, kind: 'file' }); } catch (e) { toast(e.message || String(e), 'error'); return null; } }
  const now = Date.now();
  const data = cleanDoc({ ...form.value(), title: title.value, url: url.value, fileId, fileName: file?.name || '', fileSize: file?.size || 0 }, type);
  put(T.col, nid, { ...data, ...(type === 'consents' ? { specialty: '' } : {}), updatedAt: now, ...(old ? {} : { createdAt: now, ...(type === 'sheets' ? { html: '', body: '', uses: 0, lastUsedAt: 0 } : {}) }) });
  if (old?.fileId && old.fileId !== fileId) setTimeout(() => ctx.dropFiles?.([old.fileId]), 1500);
  toast(old ? 'Guardado' : `${T.One} añadido`, 'ok');
  return nid;
}

/** Carpetas sugeridas para empezar (por especialidad + las propias de cada tipo) */
async function suggestFolders(type) {
  const T = DOC_TYPES[type];
  const have = allPaths(all(type).map(folderOfDoc), savedFolders(T.folders));
  const list = [...SUGGESTED_FOLDERS[type] || [], ...SUGGESTED_FOLDERS.common];
  const boxes = list.map((n) => el('input', { type: 'checkbox', checked: false, disabled: have.has(n) }));
  const res = await modal({ title: 'Carpetas sugeridas', cls: 'dsheet',
    body: [el('p', { class: 'muted small' }, 'Marca las que quieras crear. Luego puedes renombrarlas, moverlas o crear subcarpetas.'),
      el('div', { class: 'dk-sugf' }, ...list.map((n, i) => el('label', { class: 'check' }, boxes[i], el('span', {}, n, have.has(n) ? el('small', { class: 'muted' }, ' · ya existe') : null)))),
      el('button', { type: 'button', class: 'btn sm', onclick: () => boxes.forEach((b) => { if (!b.disabled) b.checked = true; }) }, 'Marcar todas')],
    actions: [{ label: 'Cancelar' }, { label: 'Crear', primary: true, value: 'ok' }] });
  if (res !== 'ok') return;
  const add = list.filter((n, i) => boxes[i].checked && !have.has(n));
  if (!add.length) return;
  put('settings', 'docFolders', { [T.folders]: [...savedFolders(T.folders), ...add], updatedAt: Date.now() });
  toast(`${add.length} carpeta${add.length > 1 ? 's' : ''} creada${add.length > 1 ? 's' : ''}`, 'ok');
}

async function deleteDoc(type, d) {
  const T = DOC_TYPES[type];
  if (!await confirm(`Eliminar ${T.one}`, `¿Eliminar «${d.title}»?${d.fileId ? ' Su PDF se borrará si nada más lo usa.' : ''}`, { okLabel: 'Eliminar', danger: true })) return;
  const copy = { ...d }; delete copy.id;
  remove(T.col, d.id);
  ctx.offline?.drop?.(d.id, { quiet: true });
  let undone = false;
  undoToast(`«${d.title}» eliminado`, () => { undone = true; put(T.col, d.id, copy); }, 8000);
  if (d.fileId) setTimeout(() => { if (!undone) ctx.dropFiles?.([d.fileId]); }, 9000);
}

// ---------- Editor ----------
export async function editDoc(type, id, preset = {}) {
  if (DOC_TYPES[type].folders) return editClassified(type, id, preset);
  const T = DOC_TYPES[type];
  const old = id ? store[T.col].get(id) : null;
  const cur = [...store.places.values()].find((p) => p.current && !p.archived);
  const d = cleanDoc(old || { placeId: cur?.id || '', kind: 'guia', ...preset }, type);
  const docs = all(type);
  const row = (label, input, hint) => el('label', { class: 'rf' }, el('span', { class: 'rf-l' }, label), input, hint ? el('small', { class: 'muted' }, hint) : null);
  const dl = (idn, vals) => el('datalist', { id: idn }, ...vals.map((v) => el('option', { value: v })));
  const title = el('input', { type: 'text', value: d.title, maxlength: 200, placeholder: type === 'library' ? 'p. ej. Guía ESC de fibrilación auricular' : type === 'consents' ? 'p. ej. Sedación para procedimientos' : 'p. ej. Dolor torácico en urgencias', 'aria-label': 'Título' });
  const fields = [row('Título', title)];
  let placeSel = null, folder = null, spec = null, kind = null, society = null;
  if (T.byPlace) {
    placeSel = el('select', { 'aria-label': 'Lugar' });
    const fill = (sel) => {
      placeSel.replaceChildren(el('option', { value: '' }, GENERAL.name),
        ...sortPlaces([...store.places.values()]).map((p) => el('option', { value: p.id }, `${p.name}${p.archived ? ' (archivado)' : ''}`)),
        el('option', { value: '__new' }, '＋ Nuevo lugar…'));
      placeSel.value = sel;
    };
    fill(store.places.has(d.placeId) ? d.placeId : '');
    placeSel.addEventListener('change', async () => { if (placeSel.value === '__new') fill(await editPlace(null) || ''); });
    fields.push(row('Lugar', placeSel));
  }
  if (type === 'library') {
    kind = el('select', { 'aria-label': 'Tipo' }, ...LIB_KINDS.map((k) => el('option', { value: k.id, selected: k.id === d.kind }, k.name)));
    society = el('input', { type: 'text', value: d.society, maxlength: 100, list: 'dk-soc', placeholder: 'p. ej. ESC, semFYC, NICE (opcional)', 'aria-label': 'Sociedad o autor' });
    fields.push(row('Tipo', kind), row('Sociedad o autor', society), dl('dk-soc', distinct(docs, 'society')));
  }
  if (T.folders) {
    // v2.6.0: la carpeta se elige del árbol (o se crea una nueva)
    let path = old ? folderOfDoc(old) : cleanFolder(preset.folder || '');
    folder = { get value() { return path; } };
    const fb = el('button', { type: 'button', class: 'btn sm dx-fieldbtn' });
    const drawFb = () => fb.replaceChildren(icon('folder'), el('span', {}, ` ${path || 'Sin carpeta'}`));
    fb.addEventListener('click', async () => { const p = await pickFolder(folderCfg(type), { title: 'Carpeta', current: path }); if (p != null) { path = p; drawFb(); } });
    drawFb();
    fields.push(el('div', { class: 'rf' }, el('span', { class: 'rf-l' }, 'Carpeta'), fb));
  } else if (T.sub === 'folder') {
    folder = el('input', { type: 'text', value: d.folder, maxlength: 300, list: 'dk-fold', placeholder: 'p. ej. Urgencias › Cardio (opcional)', 'aria-label': 'Carpeta' });
    fields.push(row('Carpeta', folder, 'Subcarpetas con «›» o «>».'), dl('dk-fold', distinct(docs, 'folder')));
  } else {
    spec = el('input', { type: 'text', value: d.specialty, maxlength: 60, list: 'dk-spec', placeholder: 'p. ej. Cardiología (opcional)', 'aria-label': 'Especialidad' });
    fields.push(row('Especialidad', spec), dl('dk-spec', distinct(docs, 'specialty')));
  }
  const year = el('input', { type: 'text', inputmode: 'numeric', value: d.year || '', maxlength: 4, placeholder: `p. ej. ${new Date().getFullYear()}`, 'aria-label': 'Año' });
  const yearHint = el('small', { class: 'dk-old-hint' });
  const checkYear = () => { const y = Number(year.value); const n = y > 1949 ? new Date().getFullYear() - y : 0; yearHint.textContent = n > 4 ? `Tiene ${n} años: saldrá el aviso «Revisa si hay versión nueva».` : ''; };
  year.addEventListener('input', checkYear); checkYear();
  fields.push(el('label', { class: 'rf' }, el('span', { class: 'rf-l' }, 'Año (o versión)'), year, yearHint));
  const tags = el('input', { type: 'text', value: d.tags.join(', '), maxlength: 400, placeholder: 'p. ej. pediatría, sepsis (separadas por comas)', 'aria-label': 'Etiquetas' });
  const used = tagCounts(docs).map((t) => t.name);
  const tagChips = used.length ? el('div', { class: 'dk-chips' }, ...used.slice(0, 30).map((t) => el('button', { type: 'button', class: 'chip dk-chip', onclick: () => {
    const cur2 = tags.value.split(',').map((v) => v.trim()).filter(Boolean);
    if (!cur2.some((v) => norm(v) === norm(t))) tags.value = [...cur2, t].join(', ');
  } }, `＋ ${t}`))) : null;
  fields.push(el('div', { class: 'rf' }, el('span', { class: 'rf-l' }, 'Etiquetas'), tags, tagChips));
  // Enlace y PDF
  const url = el('input', { type: 'url', inputmode: 'url', value: d.url, maxlength: 1000, placeholder: 'https://… (Drive, intranet, web)', 'aria-label': 'Enlace' });
  let file = d.fileId ? { id: d.fileId, name: d.fileName, size: d.fileSize } : null;
  let blob = null;
  const fileBox = el('div', { class: 'dk-file' });
  const picker = el('input', { type: 'file', accept: 'application/pdf,.pdf', hidden: true, onchange: (e) => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    if (f.type && f.type !== 'application/pdf' && !/\.pdf$/i.test(f.name)) { toast('Solo PDF', 'error'); return; }
    if (f.size > MAX_PDF) { toast(`El PDF ocupa ${formatBytes(f.size)}: el máximo es 10 MB. Mejor pon el enlace.`, 'error', 5000); return; }
    blob = f; file = { id: '', name: f.name, size: f.size }; drawFile();
    if (!title.value.trim()) title.value = f.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim();
  } });
  const drawFile = () => fileBox.replaceChildren(file
    ? el('div', { class: 'dk-file-on' }, icon('file-text'), el('span', {}, `${file.name || 'PDF'}${file.size ? ` · ${formatBytes(file.size)}` : ''}`),
      el('button', { class: 'btn sm', type: 'button', onclick: () => { file = null; blob = null; drawFile(); } }, icon('x'), ' Quitar'))
    : el('button', { class: `btn sm ${T.folders ? 'primary' : ''}`, type: 'button', onclick: () => picker.click() }, icon(T.folders ? 'file-up' : 'paperclip'), T.folders ? ' Elegir PDF (máx. 10 MB)' : ' Adjuntar PDF (máx. 10 MB)'), picker);
  drawFile();
  if (T.folders) { // v2.6.1: protocolos y consentimientos son PDF; el enlace solo si el PDF es muy grande o está en la intranet
    fields.splice(1, 0, el('div', { class: 'rf' }, el('span', { class: 'rf-l' }, 'PDF'), fileBox));
    fields.push(el('details', { class: 'dk-linkopt', open: !!d.url || !!preset.linkOnly }, el('summary', {}, 'Enlace en lugar de PDF (opcional)'),
      row('', url, 'Solo si el PDF pasa de 10 MB o está en la intranet o en Drive («Compartir» → «Copiar enlace»).')));
  } else fields.push(row('Enlace', url, 'Para Drive: «Compartir» → «Copiar enlace» y pégalo aquí.'), el('div', { class: 'rf' }, el('span', { class: 'rf-l' }, 'PDF en la app'), fileBox));
  const note = el('textarea', { rows: 2, maxlength: 1000, placeholder: 'p. ej. versión del servicio, quién lo actualiza (opcional)', 'aria-label': 'Nota' }, d.note);
  const star = el('input', { type: 'checkbox', checked: isStarred(d, type) });
  fields.push(row('Nota', note), el('label', { class: 'check' }, star, el('span', {}, T.star === 'favorite' ? 'Favorito (sale arriba)' : 'Fijado (sale arriba)')));
  const res = await modal({
    title: old ? `Editar ${T.one}` : `Nuevo ${T.one}`, cls: 'dsheet dk-edit', body: fields,
    actions: [
      ...(old ? [{ label: 'Eliminar', danger: true, value: 'del' }] : []),
      { label: 'Cancelar' },
      { label: 'Guardar', primary: true, value: 'ok', onClick: () => {
        if (!title.value.trim()) { toast('Escribe un título', 'error'); title.focus(); return false; }
        if (url.value.trim() && !cleanDoc({ url: url.value }, type).url) { toast('El enlace debe empezar por https:// o http://', 'error'); url.focus(); return false; }
        return true;
      } }
    ]
  });
  if (res === 'del') { deleteDoc(type, old); return null; }
  if (res !== 'ok') return null;
  const nid = old?.id || newId(T.col);
  let fileId = file?.id || '';
  if (blob) {
    try { fileId = await saveFile(blob, { docId: nid, name: file.name, kind: 'file' }); } catch (e) { toast(e.message || String(e), 'error'); return null; }
  }
  const now = Date.now();
  const data = cleanDoc({
    title: title.value, placeId: placeSel ? (placeSel.value === '__new' ? '' : placeSel.value) : undefined, folder: folder ? cleanFolder(folder.value) : undefined,
    specialty: type === 'consents' ? '' : spec?.value, kind: kind?.value, society: society?.value, year: year.value, tags: tags.value, url: url.value,
    fileId, fileName: file?.name || '', fileSize: file?.size || 0, note: note.value, [T.star]: star.checked
  }, type);
  put(T.col, nid, { ...data, updatedAt: now, ...(old ? {} : { createdAt: now, ...(type === 'sheets' ? { html: '', body: '', uses: 0, lastUsedAt: 0 } : {}) }) });
  if (old?.fileId && old.fileId !== fileId) setTimeout(() => ctx.dropFiles?.([old.fileId]), 1500);
  if (old && T.offline && ctx.offline?.has(nid) && old.fileId !== fileId) ctx.offline.drop(nid, { quiet: true });
  toast(old ? 'Guardado' : `${T.One} añadido`, 'ok');
  return nid;
}

// ---------- Buscar ----------
export function docSearch(type, words) {
  if (!docsLoaded(type)) return [];
  const T = DOC_TYPES[type];
  return sortDocs(all(type).filter((d) => docMatches(d, words, T.byPlace ? placeName(d.placeId) : '')), type);
}
export const docCard = (type, d) => el('div', { class: 'note-card dk-card' }, docRow(type, d, { showWhere: true }));
