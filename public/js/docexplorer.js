// Explorador de carpetas de los documentos (v2.6.0): Protocolos, Consentimientos y Hojas para el paciente.
// Las carpetas son las rutas del campo `folder` de cada documento («Urgencias › Cardio»); las vacías se guardan
// en settings/docFolders. Lógica en docfolders.js. Entrar y salir de carpetas, crear, renombrar, mover y eliminar
// (sus documentos pasan a la carpeta de arriba), todo con «Deshacer».
import { store, put } from './store.js';
import { el } from './util.js';
import { toast, modal, confirm, menu, undoToast } from './ui.js';
import { icon } from './icons.js';
import { cleanFolder } from './docs.js';
import { SEP, partsOf, nameOf, parentOf, joinPath, isUnder, reprefix, allPaths, childrenOf, renameSaved, canMoveInto } from './docfolders.js';

/** Carpetas vacías guardadas de ese tipo */
export const savedFolders = (kind) => (Array.isArray(store.settings.get('docFolders')?.[kind]) ? store.settings.get('docFolders')[kind].map(cleanFolder).filter(Boolean) : []);
const setSaved = (kind, list) => put('settings', 'docFolders', { [kind]: [...new Set(list.map(cleanFolder).filter(Boolean))], updatedAt: Date.now() });

/**
 * cfg: { kind, col, docs (todos los de ese tipo), folderOf(d), folderPatch(path) → campos a escribir,
 *        path, onPath(p), rootLabel, refresh() }
 */
const writeFolders = (cfg, changes) => {
  const now = Date.now();
  for (const [d, path] of changes) put(cfg.col, d.id, { ...cfg.folderPatch(path), updatedAt: now });
};

/** Nombre de carpeta (sin «›», «>», «/») */
async function askName(title, value = '', okLabel = 'Guardar') {
  const inp = el('input', { type: 'text', maxlength: 60, value, placeholder: 'p. ej. Cardiología', 'aria-label': 'Nombre de la carpeta' });
  const res = await modal({ title, cls: 'dsheet', body: [inp], actions: [{ label: 'Cancelar' }, { label: okLabel, primary: true, value: 'ok', onClick: () => {
    if (!inp.value.replace(/[›>/»]/g, '').trim()) { toast('Escribe un nombre', 'error'); inp.focus(); return false; }
    return true;
  } }] });
  return res === 'ok' ? inp.value.replace(/[›>/»]/g, ' ').trim() : null;
}

/** ＋ Carpeta dentro de `parent` */
export async function newFolder(cfg, parent = cfg.path) {
  const name = await askName(parent ? `Nueva carpeta en «${nameOf(parent)}»` : 'Nueva carpeta', '', 'Crear');
  if (!name) return null;
  const path = joinPath(parent, name);
  if (allPaths(cfg.docs.map(cfg.folderOf), savedFolders(cfg.kind)).has(path)) { toast('Ya hay una carpeta con ese nombre', 'error'); return null; }
  setSaved(cfg.kind, [...savedFolders(cfg.kind), path]);
  toast('Carpeta creada', 'ok');
  return path;
}

/** Elegir carpeta (para mover un documento o una carpeta). Devuelve la ruta ('' = raíz) o null */
export async function pickFolder(cfg, { title = 'Mover a…', current = '', exclude = null } = {}) {
  const paths = [...allPaths(cfg.docs.map(cfg.folderOf), savedFolders(cfg.kind))].sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base', numeric: true }));
  let chosen = null, done = null;
  const pick = (path) => { chosen = path; done?.('ok'); };
  const item = (path, label, depth) => el('button', { type: 'button', class: `dx-pick ${path === current ? 'on' : ''}`, style: { paddingLeft: `${12 + depth * 18}px` },
    disabled: exclude != null && path !== '' && isUnder(path, exclude), onclick: () => pick(path) },
    icon(path ? 'folder' : 'house'), el('span', {}, label), path === current ? el('small', { class: 'muted' }, ' · aquí está') : null);
  const list = el('div', { class: 'dx-picklist' }, item('', cfg.rootLabel || 'Sin carpeta', 0), ...paths.map((p) => item(p, nameOf(p), partsOf(p).length)));
  const res = await modal({ title, cls: 'dsheet dx-pickmodal', onOpen: (_b, close) => { done = close; }, body: [list,
    el('button', { class: 'btn sm dx-picknew', type: 'button', onclick: async () => { const p = await newFolder(cfg, ''); if (p) pick(p); } }, icon('folder-plus'), ' Carpeta nueva…')],
  actions: [{ label: 'Cancelar' }] });
  return res === 'ok' && chosen != null ? chosen : null;
}

/** Mover documentos sueltos a otra carpeta */
export async function moveDocs(cfg, docs) {
  if (!docs.length) return;
  const cur = cfg.folderOf(docs[0]);
  const to = await pickFolder(cfg, { title: docs.length > 1 ? `Mover ${docs.length} documentos a…` : `Mover «${docs[0].title || 'Sin título'}» a…`, current: cur });
  if (to == null || to === cur) return;
  const before = docs.map((d) => [d, cfg.folderOf(d)]);
  writeFolders(cfg, docs.map((d) => [d, to]));
  undoToast(`Movido a «${to ? nameOf(to) : cfg.rootLabel}»`, () => writeFolders(cfg, before), 8000);
}

async function renameFolder(cfg, path) {
  const name = await askName('Renombrar carpeta', nameOf(path));
  if (!name || name === nameOf(path)) return;
  const to = joinPath(parentOf(path), name);
  if (allPaths(cfg.docs.map(cfg.folderOf), savedFolders(cfg.kind)).has(to)) { toast('Ya hay una carpeta con ese nombre', 'error'); return; }
  relocate(cfg, path, to, `Carpeta renombrada`);
}
async function moveFolder(cfg, path) {
  const dest = await pickFolder(cfg, { title: `Mover «${nameOf(path)}» a…`, current: parentOf(path), exclude: path });
  if (dest == null || !canMoveInto(path, dest)) return;
  const to = joinPath(dest, nameOf(path));
  if (allPaths(cfg.docs.map(cfg.folderOf), savedFolders(cfg.kind)).has(to)) { toast('Ahí ya hay una carpeta con ese nombre', 'error'); return; }
  relocate(cfg, path, to, `Movida a «${dest ? nameOf(dest) : cfg.rootLabel}»`);
}
/** Cambia la ruta de una carpeta (y de todo lo de dentro) */
function relocate(cfg, from, to, msg) {
  const docs = cfg.docs.filter((d) => isUnder(cfg.folderOf(d), from));
  const before = docs.map((d) => [d, cfg.folderOf(d)]);
  const savedBefore = savedFolders(cfg.kind);
  writeFolders(cfg, docs.map((d) => [d, reprefix(cfg.folderOf(d), from, to)]));
  setSaved(cfg.kind, [...renameSaved(savedBefore, from, to), to]);
  if (isUnder(cfg.path, from)) cfg.onPath(reprefix(cfg.path, from, to));
  undoToast(msg, () => { writeFolders(cfg, before); setSaved(cfg.kind, savedBefore); if (isUnder(cfg.path, to)) cfg.onPath(reprefix(cfg.path, to, from)); }, 8000);
}
async function deleteFolder(cfg, path) {
  const docs = cfg.docs.filter((d) => isUnder(cfg.folderOf(d), path));
  const up = parentOf(path);
  const where = up ? `«${nameOf(up)}»` : `«${cfg.rootLabel}»`;
  if (docs.length && !await confirm('Eliminar carpeta', `«${nameOf(path)}» tiene ${docs.length} documento${docs.length > 1 ? 's' : ''}. No se borra ninguno: pasan, con sus subcarpetas, a ${where}.`, { okLabel: 'Eliminar carpeta', danger: true })) return;
  const before = docs.map((d) => [d, cfg.folderOf(d)]);
  const savedBefore = savedFolders(cfg.kind);
  writeFolders(cfg, docs.map((d) => [d, reprefix(cfg.folderOf(d), path, up)]));
  setSaved(cfg.kind, renameSaved(savedBefore.filter((p) => p !== path), path, up));
  if (isUnder(cfg.path, path)) cfg.onPath(up);
  undoToast('Carpeta eliminada', () => { writeFolders(cfg, before); setSaved(cfg.kind, savedBefore); }, 8000);
}
function folderMenu(cfg, path, anchor) {
  menu(anchor, [
    { icon: 'folder-open', label: 'Abrir', onClick: () => cfg.onPath(path) },
    { icon: 'folder-plus', label: 'Subcarpeta nueva…', onClick: () => newFolder(cfg, path) },
    { icon: 'pencil', label: 'Renombrar…', onClick: () => renameFolder(cfg, path) },
    { icon: 'folder-input', label: 'Mover a…', onClick: () => moveFolder(cfg, path) },
    '-',
    { icon: 'trash-2', label: 'Eliminar carpeta', danger: true, onClick: () => deleteFolder(cfg, path) }
  ]);
}

/** Ruta pulsable: Raíz › A › B */
function crumbs(cfg) {
  const ps = partsOf(cfg.path);
  if (!ps.length) return null;
  const out = [el('button', { type: 'button', class: 'dx-crumb', onclick: () => cfg.onPath(parentOf(cfg.path)), 'aria-label': 'Subir una carpeta', title: 'Subir una carpeta' }, icon('arrow-up')),
    el('button', { type: 'button', class: 'dx-crumb', onclick: () => cfg.onPath('') }, cfg.rootLabel)];
  ps.forEach((p, i) => {
    const path = ps.slice(0, i + 1).join(SEP);
    out.push(el('span', { class: 'dx-sep' }, '›'),
      i === ps.length - 1 ? el('span', { class: 'dx-crumb cur' }, p) : el('button', { type: 'button', class: 'dx-crumb', onclick: () => cfg.onPath(path) }, p));
  });
  return el('nav', { class: 'dx-crumbs', 'aria-label': 'Carpeta abierta' }, ...out);
}

/**
 * Pinta la carpeta abierta: ruta, subcarpetas y los documentos que hay justo en ella.
 * cfg: además de lo de arriba, { shown (documentos ya filtrados, p. ej. por lugar), row(d), top: [elementos solo en la raíz], emptyText }
 */
export function folderView(cfg) {
  const shown = cfg.shown || cfg.docs;
  const paths = shown.map(cfg.folderOf);
  const kids = childrenOf(cfg.path, paths, savedFolders(cfg.kind));
  const here = shown.filter((d) => cfg.folderOf(d) === (cfg.path || ''));
  const out = [crumbs(cfg)];
  if (!cfg.path && cfg.top) out.push(...cfg.top);
  if (kids.length) out.push(el('div', { class: 'dx-folders' }, ...kids.map((k) => el('div', { class: 'dx-folder' },
    el('button', { type: 'button', class: 'dx-fopen', onclick: () => cfg.onPath(k.path) },
      el('span', { class: 'dx-fico' }, icon('folder')),
      el('span', { class: 'dx-fmain' }, el('span', { class: 'dx-fname' }, k.name),
        el('span', { class: 'dx-fmeta' }, [k.count ? `${k.count} documento${k.count > 1 ? 's' : ''}` : 'Vacía', k.subs ? `${k.subs} carpeta${k.subs > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · ')))),
    el('button', { type: 'button', class: 'icon-btn dx-fmore', 'aria-label': `Opciones de la carpeta ${k.name}`, onclick: (e) => folderMenu(cfg, k.path, e.currentTarget) }, icon('ellipsis'))))));
  if (here.length) out.push(el('section', { class: 'dk-group dx-docs' },
    !cfg.path && kids.length ? el('h3', { class: 'dk-gh dx-unsorted' }, icon('inbox'), el('span', {}, 'Sin clasificar'), el('small', { class: 'muted' }, ` · ${here.length} · ⋯ → «Mover a carpeta»`)) : null,
    ...here.map(cfg.row)));
  if (!kids.length && !here.length) out.push(el('div', { class: 'list-empty' }, cfg.path ? 'Carpeta vacía. Añade aquí un documento o una subcarpeta.' : (cfg.emptyText || 'Nada por aquí.')));
  return out.filter(Boolean);
}

/**
 * v2.6.3 · Elegir la carpeta ahí mismo (sin otra ventana): ruta pulsable arriba, subcarpetas en chips y «＋ Subcarpeta».
 * Devuelve { node, get value() }.
 */
export function folderChooser(cfg, init = '') {
  let path = cleanFolder(init);
  const node = el('div', { class: 'dx-chooser' });
  const draw = () => {
    const paths = cfg.docs.map(cfg.folderOf);
    const kids = childrenOf(path, paths, savedFolders(cfg.kind));
    const ps = partsOf(path);
    const trail = el('div', { class: 'dx-ch-trail' },
      el('button', { type: 'button', class: `dx-ch-crumb ${ps.length ? '' : 'cur'}`, onclick: () => { path = ''; draw(); } }, icon('house'), ' ', cfg.rootLabel),
      ...ps.flatMap((p, i) => [el('span', { class: 'dx-sep' }, '›'),
        el('button', { type: 'button', class: `dx-ch-crumb ${i === ps.length - 1 ? 'cur' : ''}`, onclick: () => { path = ps.slice(0, i + 1).join(SEP); draw(); } }, p)]));
    const chips = el('div', { class: 'dx-ch-kids' },
      ...kids.map((k) => el('button', { type: 'button', class: 'chip dk-chip dx-ch-kid', onclick: () => { path = k.path; draw(); } }, icon('folder'), ` ${k.name}`, k.subs ? el('small', {}, ' ›') : null)),
      el('button', { type: 'button', class: 'chip dk-chip dx-ch-new', onclick: async () => { const p = await newFolder(cfg, path); if (p) { path = p; draw(); } } }, icon('folder-plus'), path ? ' Subcarpeta' : ' Carpeta nueva'));
    node.replaceChildren(trail, chips,
      el('div', { class: 'dx-ch-here' }, icon('folder-input'), ' Se guarda en: ', el('b', {}, path ? path : `${cfg.rootLabel} (sin carpeta)`)));
  };
  draw();
  return { node, get value() { return path; }, set value(p) { path = cleanFolder(p); draw(); } };
}
