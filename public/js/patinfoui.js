// Info paciente (v1.80.0): pestañas «Hojas y consejos» (patientInfo, mismo editor que los prerredactados: lectura/edición,
// campos {…}, carpetas y etiquetas) y «Consentimientos» (consents, lista común de docui.js). Sin datos de pacientes.
// Rutas: #/info (lista) · #/info/ID (hoja abierta encima; «atrás» vuelve a la lista).
import { store, put, patch, remove, newId } from './store.js';
import { el, $, debounce, norm, setEditedMeta } from './util.js';
import { toast, modal, confirm, menu, undoToast } from './ui.js';
import { icon } from './icons.js';
import { createEditor, sanitize } from './editor.js';
import { fitTitle } from './viewport.js';
import { fillTemplate, parseFields, copyText } from './snippets.js';
import { bump } from './usage.js';
import { mountDocs, clearDocs, editDoc } from './docui.js';
import { cleanFolder, cleanTags, subGroups, tagCounts, hasTag, distinct, sheetMatches, sheetFileIds } from './docs.js';
import { folderView, newFolder, moveDocs, pickFolder as pickTreeFolder } from './docexplorer.js';
import { formatBytes } from './util.js';

let ctx = {};
let editor = null;
const V = { tab: 'sheets', q: '', tags: [], path: '', id: null, reading: true, dirty: false, built: false };
const MAX_PDF = 10 * 1024 * 1024;

export const patInfoLoaded = () => !!store.loaded.patientInfo;
const sheets = () => [...store.patientInfo.values()];
export const piFileIds = () => sheets().flatMap(sheetFileIds);
export const piEditing = () => !!V.id && !V.reading && document.getElementById('app')?.dataset.section === 'patinfo';
export const piReading = () => !!V.id && V.reading && document.getElementById('app')?.dataset.section === 'patinfo';
export const currentSheet = () => V.id;

export function initPatInfo(c) {
  ctx = c;
  const bar = el('div', { id: 'pi-toolbar', class: 'toolbar', role: 'toolbar', 'aria-label': 'Formato' });
  $('#pi-wrap .ed-head').after(bar);
  editor = createEditor({
    els: { content: $('#pi-content'), toolbar: bar, tableTools: $('#pi-table-tools'), bubble: $('#pi-bubble'), box: $('#patinfo'), scroll: $('#pi-scroll'), fileInput: $('#pi-file-image'), toc: null },
    markFields: true, fields: true, tabs: true,
    onChange: () => { V.dirty = true; $('#pi-status').textContent = ''; saveSoon(); },
    onNoteLink: (id) => { flushPatInfo(); ctx.openNote(id); },
    onImage: (fileId, src) => ctx.openImage(fileId, src),
    pickNote: ctx.pickNote,
    uploadImages: (files) => ctx.uploadImages(files, { docId: V.id }),
    resolveImage: ctx.resolveImage,
    noteExists: ctx.noteExists,
    onDropFiles: () => toast('En las hojas solo se pueden añadir imágenes', 'error'),
    pickSnippet: ctx.pickSnippet,
    onCopy: (text, btn) => copySheet({ text, btn }),
    ...ctx.drugLinkOpts
  });
  for (const k of ['undo', 'redo']) {
    const b = $(`#pi-${k}`);
    b.addEventListener('mousedown', (e) => e.preventDefault());
    b.addEventListener('click', () => editor[k]());
  }
  $('#pi-back').addEventListener('click', () => ctx.close());
  $('#pi-edit').addEventListener('click', () => setReading(!V.reading));
  $('#pi-copy').addEventListener('click', (e) => copySheet({ btn: e.currentTarget }));
  $('#pi-menu').addEventListener('click', (e) => sheetMenu(e.currentTarget));
  $('#pi-folder').addEventListener('click', () => pickFolder());
  $('#pi-font-down').addEventListener('click', () => ctx.fontStep(-1));
  $('#pi-font-up').addEventListener('click', () => ctx.fontStep(1));
  const title = $('#pi-title');
  title.addEventListener('input', () => { V.dirty = true; fitTitle(title); saveSoon(); });
  title.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); editor.focus(); } });
}

/** Carpetas de las hojas (v2.6.0, docexplorer.js) */
const sheetCfg = () => ({
  kind: 'sheets', col: 'patientInfo', docs: sheets(), folderOf: (d) => cleanFolder(d.folder), rootLabel: 'Hojas',
  folderPatch: (path) => ({ folder: path }), path: V.path,
  onPath: (p) => { V.path = p; drawSheets(); document.querySelector('#pi-sheets .dk-scroll')?.scrollTo?.(0, 0); }
});
const isPdf = (d) => !!d?.fileId;

// ---------- Mostrar ----------
/** La sección está a la vista: lista (id = null) u hoja abierta */
export function patInfoShown(id) {
  build();
  if ((id || null) !== V.id) {
    if (V.id) flushPatInfo();
    if (id && !store.patientInfo.has(id)) {
      if (!patInfoLoaded()) { setTimeout(() => patInfoShown(id), 300); return; }
      toast('La hoja ya no existe', 'error'); ctx.close(); return;
    }
    const sd = id ? store.patientInfo.get(id) : null;
    if (isPdf(sd)) { openPdfSheet(sd); ctx.close(); return; }
    V.id = id || null;
    if (V.id) openForm(V.focusNew === V.id);
  }
  $('#pi-list-view').classList.toggle('hidden', !!V.id);
  $('#pi-wrap').classList.toggle('hidden', !V.id);
  if (!V.id) drawList();
  ctx.updateWakeLock();
}
/** Al salir de la sección: se guarda y se cierra la hoja */
export function patInfoHidden() {
  if (V.id) { flushPatInfo(); V.id = null; editor?.hideFloating(); }
}
export function clearPatInfo() {
  V.q = ''; V.tags = []; V.tab = 'sheets'; V.path = '';
  const i = document.getElementById('pi-search'); if (i) i.value = '';
  clearDocs('consents');
}
export const patInfoChanged = debounce(() => {
  if (!V.built || document.getElementById('app')?.dataset.section !== 'patinfo') return;
  if (V.id) {
    const d = store.patientInfo.get(V.id);
    if (!d) { toast('La hoja se eliminó', 'error'); ctx.close(); return; }
    if (V.reading && !V.dirty && d.html !== V.html) openForm(false);
    else renderChrome(d);
  } else drawList();
}, 80);
export function setPatInfoTab(tab) { V.tab = tab; if (V.built) drawList(); }

function build() {
  if (V.built) return;
  V.built = true;
  const tabs = el('div', { class: 'pi-tabs', role: 'tablist', 'aria-label': 'Info paciente' },
    ...[['sheets', 'Hojas y consejos', 'file-heart'], ['consents', 'Consentimientos', 'signature']].map(([id, label, ico]) =>
      el('button', { type: 'button', role: 'tab', class: 'pi-tab', 'data-tab': id, onclick: () => { V.tab = id; drawList(); } }, icon(ico), el('span', {}, label))));
  $('#pi-list-view').replaceChildren(
    el('div', { class: 'home-head kt-head pi-head' }, el('h2', {}, icon('file-heart'), el('span', {}, 'Info paciente')), el('span', { class: 'spacer' })),
    tabs,
    el('div', { id: 'pi-sheets', class: 'pi-pane' }),
    el('div', { id: 'pi-consents', class: 'pi-pane hidden' }));
  const search = el('input', { type: 'search', id: 'pi-search', class: 'dk-search', placeholder: 'Buscar hojas', 'aria-label': 'Buscar hojas', autocomplete: 'off', enterkeyhint: 'search',
    oninput: debounce((e) => { V.q = e.target.value; drawSheets(); }, 120) });
  $('#pi-sheets').append(
    el('div', { class: 'dk-toolbar' }, search,
      el('div', { class: 'kt-actions' },
        el('button', { class: 'icon-btn', type: 'button', title: 'Nueva carpeta', 'aria-label': 'Nueva carpeta', onclick: async () => { const p = await newFolder(sheetCfg()); if (p) { V.path = p; drawSheets(); } } }, icon('folder-plus')),
        el('button', { class: 'btn sm primary', type: 'button', title: 'Nueva hoja', 'aria-label': 'Nueva hoja', onclick: (e) => newMenu(e.currentTarget) }, icon('plus'), el('span', { class: 'dk-btn-t' }, ' Hoja')),
        el('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Más opciones', onclick: (e) => menu(e.currentTarget, [
          { icon: 'file-plus', label: 'Nueva hoja de texto', onClick: () => createSheet({ folder: V.path }) },
          { icon: 'file-up', label: 'Subir PDF listo para imprimir…', onClick: () => uploadPdfSheet() },
          { icon: 'folder-plus', label: 'Nueva carpeta…', onClick: async () => { const p = await newFolder(sheetCfg()); if (p) { V.path = p; drawSheets(); } } },
          { icon: 'copy', label: 'Copiar la lista de títulos', onClick: () => ctx.copy(sheets().map((d) => d.title || 'Sin título').sort().join('\n')) }]) }, icon('ellipsis')))),
    el('div', { class: 'kt-scroll dk-scroll' }, el('div', { class: 'kt-inner dk-inner' }, el('div', { class: 'dk-filters', id: 'pi-filters' }), el('div', { class: 'dk-list', id: 'pi-list' }))));
}
function drawList() {
  for (const b of document.querySelectorAll('.pi-tab')) { const on = b.dataset.tab === V.tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); }
  $('#pi-sheets').classList.toggle('hidden', V.tab !== 'sheets');
  $('#pi-consents').classList.toggle('hidden', V.tab !== 'consents');
  if (V.tab === 'consents') mountDocs($('#pi-consents'), 'consents', { head: false });
  else drawSheets();
}
function drawSheets() {
  const box = $('#pi-list');
  if (!box) return;
  if (!patInfoLoaded()) { box.replaceChildren(el('div', { class: 'list-empty' }, 'Cargando…')); return; }
  const all = sheets();
  const tags = tagCounts(all);
  $('#pi-filters').replaceChildren(...(tags.length ? [el('div', { class: 'dk-chips dk-tags', role: 'group', 'aria-label': 'Etiquetas' }, icon('tag'),
    ...tags.map((t) => { const on = V.tags.some((y) => norm(y) === norm(t.name)); return el('button', { type: 'button', class: `chip dk-chip ${on ? 'on' : ''}`, 'aria-pressed': String(on),
      onclick: () => { V.tags = on ? V.tags.filter((y) => norm(y) !== norm(t.name)) : [...V.tags, t.name]; drawSheets(); } }, t.name, ' ', el('small', {}, String(t.n))); }))] : []));
  if (!all.length) {
    box.replaceChildren(el('div', { class: 'kt-empty' }, el('p', { class: 'big' }, icon('file-heart')),
      el('p', {}, 'Hojas y consejos para dar al paciente: recomendaciones al alta, dietas, ejercicios, cuidados…'),
      el('p', { class: 'muted small' }, 'Escríbela aquí (con campos a rellenar como en los prerredactados: {nombre del fármaco}, {días:3|5|7}) o sube el PDF ya maquetado, listo para imprimir. Sin datos del paciente.'),
      el('div', { class: 'dk-chips', style: { justifyContent: 'center' } },
        el('button', { class: 'btn primary', type: 'button', onclick: () => createSheet() }, icon('file-plus'), ' Hoja de texto'),
        el('button', { class: 'btn', type: 'button', onclick: () => uploadPdfSheet() }, icon('file-up'), ' Subir PDF'))));
    return;
  }
  const words = norm(V.q.trim()).split(/\s+/).filter(Boolean);
  if (!words.length && !V.tags.length) { box.replaceChildren(...folderView({ ...sheetCfg(), row: (d) => sheetRow(d) })); return; }
  const shown = all.filter((d) => (!words.length || sheetMatches(d, words)) && V.tags.every((t) => hasTag(d, t)));
  if (!shown.length) { box.replaceChildren(el('div', { class: 'list-empty' }, 'Ninguna hoja coincide.')); return; }
  const groups = subGroups(shown, 'protocols');
  const multi = groups.length > 1 || groups[0]?.key;
  box.replaceChildren(el('section', { class: 'dk-group' }, ...groups.flatMap((g) => [
    multi ? el('div', { class: 'dk-sub' }, icon('folder'), ` ${g.label || 'Sin carpeta'}`) : null,
    ...g.items.map((d) => sheetRow(d))])));
}

/** Fila de una hoja (lista y Buscar) */
export function sheetRow(d, { onOpen = null, showFolder = false } = {}) {
  if (isPdf(d)) return pdfRow(d, { showFolder });
  const nf = parseFields(d.body).size;
  const meta = [showFolder ? d.folder : '', nf ? `${nf} campo${nf > 1 ? 's' : ''}` : '', d.uses ? `usada ${d.uses} ${d.uses > 1 ? 'veces' : 'vez'}` : ''].filter(Boolean).join(' · ');
  const prev = (d.body || '').replace(/\s+/g, ' ').trim().slice(0, 140);
  return el('div', { class: 'dk-row pi-row', 'data-id': d.id },
    el('button', { class: 'dk-open', type: 'button', onclick: () => (onOpen || ctx.open)(d.id) },
      el('span', { class: 'dk-ico pi' }, icon('file-heart')),
      el('span', { class: 'dk-main' },
        el('span', { class: 'dk-title' }, el('span', {}, d.title || 'Sin título')),
        prev ? el('span', { class: 'dk-meta pi-prev' }, prev) : null,
        meta ? el('span', { class: 'dk-meta' }, meta) : null,
        (d.tags || []).length ? el('span', { class: 'dk-tagline' }, ...d.tags.map((t) => el('span', { class: 'dk-tag' }, t))) : null)),
    el('button', { class: 'icon-btn dk-more pi-qcopy', type: 'button', title: 'Copiar', 'aria-label': `Copiar ${d.title}`, onclick: (e) => copySheet({ id: d.id, btn: e.currentTarget }) }, icon('copy')),
    el('button', { class: 'icon-btn dk-more', type: 'button', 'aria-label': `Opciones de ${d.title}`, onclick: (e) => rowMenu(d, e.currentTarget) }, icon('ellipsis')));
}
function rowMenu(d, anchor) {
  menu(anchor, [
    { icon: 'copy', label: 'Copiar', onClick: () => copySheet({ id: d.id }) },
    { icon: 'share-2', label: 'Compartir…', onClick: () => shareSheet(d.id) },
    { icon: 'printer', label: 'Imprimir', onClick: () => printSheet(d.id) },
    { icon: 'maximize-2', label: 'Mostrar al paciente', onClick: () => showSheet(d.id) },
    '-',
    { icon: 'folder-input', label: 'Mover a carpeta…', onClick: () => moveDocs(sheetCfg(), [d]) },
    { icon: 'copy-plus', label: 'Duplicar', onClick: () => duplicate(d.id) },
    { icon: 'trash-2', label: 'Eliminar', danger: true, onClick: () => deleteSheet(d.id) }
  ]);
}
function newMenu(anchor) {
  menu(anchor, [
    { icon: 'file-plus', label: 'Hoja de texto (con campos a rellenar)', onClick: () => createSheet({ folder: V.path }) },
    { icon: 'file-up', label: 'Subir PDF listo para imprimir…', onClick: () => uploadPdfSheet() }
  ]);
}

// ---------- Hojas en PDF (v2.6.0) ----------
function pdfRow(d, { showFolder = false } = {}) {
  const meta = [showFolder ? d.folder : '', `PDF${d.fileSize ? ` · ${formatBytes(d.fileSize)}` : ''}`, d.uses ? `usada ${d.uses} ${d.uses > 1 ? 'veces' : 'vez'}` : ''].filter(Boolean).join(' · ');
  return el('div', { class: 'dk-row pi-row', 'data-id': d.id },
    el('button', { class: 'dk-open', type: 'button', title: 'Abrir PDF', onclick: () => openPdfSheet(d) },
      el('span', { class: 'dk-ico pdf' }, icon('file-text')),
      el('span', { class: 'dk-main' },
        el('span', { class: 'dk-title' }, el('span', {}, d.title || 'Sin título')),
        el('span', { class: 'dk-meta' }, meta),
        (d.tags || []).length ? el('span', { class: 'dk-tagline' }, ...d.tags.map((t) => el('span', { class: 'dk-tag' }, t))) : null)),
    el('button', { class: 'icon-btn dk-more pi-qcopy', type: 'button', title: 'Imprimir', 'aria-label': `Imprimir ${d.title}`, onclick: () => openPdfSheet(d, { print: true }) }, icon('printer')),
    el('button', { class: 'icon-btn dk-more', type: 'button', 'aria-label': `Opciones de ${d.title}`, onclick: (e) => pdfMenu(d, e.currentTarget) }, icon('ellipsis')));
}
function openPdfSheet(d, { print = false } = {}) {
  used(d)();
  ctx.openFile(d.fileId, d.fileName || `${d.title || 'Hoja'}.pdf`, { print });
}
function pdfMenu(d, anchor) {
  menu(anchor, [
    { icon: 'file-text', label: 'Abrir', onClick: () => openPdfSheet(d) },
    { icon: 'printer', label: 'Imprimir', onClick: () => openPdfSheet(d, { print: true }) },
    '-',
    { icon: 'pencil', label: 'Cambiar el nombre…', onClick: () => renamePdf(d) },
    { icon: 'tag', label: 'Etiqueta…', onClick: () => addTag(d.id) },
    { icon: 'file-up', label: 'Sustituir el PDF…', onClick: () => uploadPdfSheet(d) },
    { icon: 'folder-input', label: 'Mover a carpeta…', onClick: () => moveDocs(sheetCfg(), [d]) },
    { icon: 'trash-2', label: 'Eliminar', danger: true, onClick: () => deleteSheet(d.id) }
  ]);
}
async function renamePdf(d) {
  const inp = el('input', { type: 'text', maxlength: 200, value: d.title || '', 'aria-label': 'Nombre' });
  const res = await modal({ title: 'Nombre de la hoja', cls: 'dsheet', body: [inp], actions: [{ label: 'Cancelar' }, { label: 'Guardar', primary: true, value: 'ok' }] });
  if (res !== 'ok' || !inp.value.trim()) return;
  patch('patientInfo', d.id, { title: inp.value.trim().slice(0, 200), updatedAt: Date.now() });
}
/** Subir un PDF como hoja (nueva o sustituyendo el de `old`) */
function uploadPdfSheet(old = null) {
  const picker = el('input', { type: 'file', accept: 'application/pdf,.pdf', hidden: true });
  picker.addEventListener('change', async () => {
    const f = picker.files[0]; picker.remove();
    if (!f) return;
    if (f.type && f.type !== 'application/pdf' && !/\.pdf$/i.test(f.name)) { toast('Solo PDF', 'error'); return; }
    if (f.size > MAX_PDF) { toast(`El PDF ocupa ${formatBytes(f.size)}: el máximo es 10 MB`, 'error', 5000); return; }
    const id = old?.id || newId('patientInfo');
    toast('Subiendo el PDF…');
    let fileId;
    try { fileId = await ctx.saveFile(f, { docId: id, name: f.name, kind: 'file' }); } catch (e) { toast(e.message || String(e), 'error'); return; }
    const now = Date.now();
    if (old) {
      patch('patientInfo', id, { fileId, fileName: f.name, fileSize: f.size, updatedAt: now });
      if (old.fileId && old.fileId !== fileId) setTimeout(() => ctx.dropFiles([old.fileId]), 1500);
      toast('PDF sustituido', 'ok');
      return;
    }
    const title = f.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim() || 'Hoja';
    put('patientInfo', id, { title, html: '', body: '', folder: cleanFolder(V.path), tags: V.tags.length ? cleanTags(V.tags) : [], uses: 0, lastUsedAt: 0,
      fileId, fileName: f.name, fileSize: f.size, createdAt: now, updatedAt: now });
    toast('Hoja en PDF añadida', 'ok');
  });
  document.body.append(picker);
  picker.click();
}

// ---------- Hoja abierta ----------
function openForm(isNew) {
  const d = store.patientInfo.get(V.id);
  if (!d) return;
  V.dirty = false;
  V.reading = isNew ? false : ctx.openMode() === 'read';
  V.html = d.html || '';
  $('#pi-title').value = d.title || '';
  requestAnimationFrame(() => fitTitle($('#pi-title')));
  editor.setContent(d.html || '');
  $('#pi-scroll').scrollTop = 0;
  $('#pi-status').textContent = '';
  renderChrome(d);
  if (isNew) { V.focusNew = null; setTimeout(() => $('#pi-title').focus(), 50); }
  else bump('i', V.id);
}
function setReading(on) {
  if (!V.id) return;
  if (on) { flushPatInfo(); document.activeElement?.blur?.(); window.getSelection()?.removeAllRanges(); }
  V.reading = on;
  renderChrome(store.patientInfo.get(V.id));
  if (!on) editor.focus();
  ctx.updateWakeLock();
}
function renderChrome(d) {
  if (!d) return;
  const wrap = $('#pi-wrap');
  wrap.classList.toggle('readonly', V.reading);
  wrap.classList.toggle('reading', V.reading);
  editor.setReadOnly(V.reading);
  $('#pi-title').readOnly = V.reading;
  $('#pi-title').tabIndex = V.reading ? -1 : 0;
  const eb = $('#pi-edit');
  eb.classList.toggle('primary', !V.reading);
  eb.title = V.reading ? 'Editar la hoja' : 'Terminar de editar (modo lectura)';
  eb.setAttribute('aria-label', eb.title);
  eb.querySelector('.ico').replaceChildren(icon(V.reading ? 'pencil' : 'check'));
  eb.querySelector('.lbl').textContent = V.reading ? 'Editar' : 'Listo';
  $('#pi-folder').replaceChildren(icon('folder'), ` ${d.folder || 'Sin carpeta'}`);
  renderTags(d);
  const nf = parseFields(d.body).size;
  setEditedMeta($('#pi-info'), { createdAt: d.createdAt, updatedAt: d.updatedAt, extra: [nf ? `${nf} campo(s) a rellenar` : null, d.uses ? `Usada ${d.uses} veces` : null] });
}
function renderTags(d) {
  const box = $('#pi-tags');
  box.replaceChildren(...(d.tags || []).map((t) => el('span', { class: 'chip tag-chip' }, t,
    V.reading ? null : el('button', { class: 'x', type: 'button', 'aria-label': `Quitar ${t}`, onclick: () => setTags(d.id, d.tags.filter((x) => x !== t)) }, '×'))),
  el('button', { class: 'chip tag-add', type: 'button', onclick: () => addTag(d.id) }, '＋ Etiqueta'));
}
async function addTag(id) {
  const d = store.patientInfo.get(id);
  const inp = el('input', { type: 'text', maxlength: 40, list: 'pi-tag-list', placeholder: 'p. ej. alta, pediatría' });
  const used = tagCounts(sheets()).map((t) => t.name).filter((t) => !hasTag(d, t));
  const res = await modal({ title: 'Añadir etiqueta', cls: 'dsheet', body: [inp, el('datalist', { id: 'pi-tag-list' }, ...used.map((t) => el('option', { value: t }))),
    used.length ? el('div', { class: 'dk-chips', style: { flexWrap: 'wrap' } }, ...used.slice(0, 24).map((t) => el('button', { type: 'button', class: 'chip dk-chip', onclick: () => { inp.value = t; } }, t))) : null],
  actions: [{ label: 'Cancelar' }, { label: 'Añadir', primary: true, value: 'ok' }] });
  if (res === 'ok' && inp.value.trim()) setTags(id, [...(d.tags || []), inp.value]);
}
function setTags(id, tags) {
  const d = store.patientInfo.get(id);
  if (!d) return;
  d.tags = cleanTags(tags);
  patch('patientInfo', id, { tags: d.tags, updatedAt: Date.now() });
  if (V.id === id) renderChrome(d);
}
async function pickFolder(id = V.id) {
  const d = store.patientInfo.get(id);
  if (!d) return;
  const p = await pickTreeFolder(sheetCfg(), { title: 'Carpeta', current: cleanFolder(d.folder) });
  if (p == null) return;
  d.folder = p;
  patch('patientInfo', id, { folder: d.folder, updatedAt: Date.now() });
  if (V.id === id) renderChrome(d);
  toast('Guardado', 'ok');
}

const saveSoon = debounce(saveNow, 700);
export function flushPatInfo() { saveSoon.flush(); }
function saveNow() {
  if (!V.id || !V.dirty) return;
  const d = store.patientInfo.get(V.id);
  if (!d) { V.dirty = false; return; }
  const html = editor.getContent();
  const body = editor.allText();
  if (html.length + body.length > 800000) { toast('Hoja demasiado larga (máx. ~800 KB de texto)', 'error'); return; }
  V.dirty = false;
  V.html = html;
  const data = { title: $('#pi-title').value.trim(), html, body, updatedAt: Date.now() };
  Object.assign(d, data);
  patch('patientInfo', d.id, data);
  $('#pi-status').textContent = navigator.onLine ? 'Guardado ✓' : 'Guardado en el dispositivo';
}

// ---------- Crear, duplicar, eliminar ----------
export function createSheet({ folder = '' } = {}) {
  const id = newId('patientInfo');
  const now = Date.now();
  const data = { title: '', html: '', body: '', folder: cleanFolder(folder || V.path), tags: V.tags.length ? cleanTags(V.tags) : [], uses: 0, lastUsedAt: 0, createdAt: now, updatedAt: now };
  store.patientInfo.set(id, { id, ...data });
  put('patientInfo', id, data);
  V.focusNew = id;
  ctx.open(id);
}
function duplicate(id) {
  const d = store.patientInfo.get(id);
  if (!d) return;
  const nid = newId('patientInfo');
  const now = Date.now();
  const data = { title: `${d.title || 'Sin título'} (copia)`, html: d.html || '', body: d.body || '', folder: d.folder || '', tags: [...(d.tags || [])], uses: 0, lastUsedAt: 0, createdAt: now, updatedAt: now };
  store.patientInfo.set(nid, { id: nid, ...data });
  put('patientInfo', nid, data);
  toast('Hoja duplicada', 'ok');
}
async function deleteSheet(id) {
  const d = store.patientInfo.get(id);
  if (!d) return;
  if (!await confirm('Eliminar hoja', `¿Eliminar «${d.title || 'Sin título'}»?`, { okLabel: 'Eliminar', danger: true })) return;
  if (V.id === id) { V.dirty = false; ctx.close(); }
  const copy = { ...d }; delete copy.id;
  remove('patientInfo', id);
  let undone = false;
  undoToast('Hoja eliminada', () => { undone = true; put('patientInfo', id, copy); }, 8000);
  const files = sheetFileIds(d);
  if (files.length) setTimeout(() => { if (!undone) ctx.dropFiles(files); }, 9000);
}

// ---------- Copiar, compartir, imprimir, mostrar ----------
function srcOf(id) {
  if (id === V.id) flushPatInfo();
  const d = store.patientInfo.get(id);
  return d ? { d, text: d.body || '', html: d.html || '' } : null;
}
const used = (d) => () => { bump('i', d.id); patch('patientInfo', d.id, { uses: (d.uses || 0) + 1, lastUsedAt: Date.now() }); };
function copySheet({ id = V.id, text = null, btn = null } = {}) {
  const s = srcOf(id);
  if (!s) return;
  if (!(text ?? s.text).trim()) { toast('La hoja está vacía', 'error'); return; }
  fillTemplate({ title: s.d.title, mode: 'copy', text: text ?? s.text, btn, onUsed: used(s.d) });
}
async function filled(id, withHtml) {
  const s = srcOf(id);
  if (!s) return null;
  if (!s.text.trim() && !/<img/.test(s.html)) { toast('La hoja está vacía', 'error'); return null; }
  const out = await fillTemplate({ title: s.d.title, mode: 'fill', text: s.text, html: withHtml ? s.html : null, onUsed: used(s.d) });
  return out ? { ...out, title: s.d.title || 'Información para el paciente' } : null;
}
async function shareSheet(id = V.id) {
  const out = await filled(id, false);
  if (!out) return;
  if (navigator.share) {
    try { await navigator.share({ title: out.title, text: `${out.title}\n\n${out.text}` }); return; } catch (e) { if (e?.name === 'AbortError') return; }
  }
  const ok = await copyText(`${out.title}\n\n${out.text}`);
  toast(ok ? 'Este navegador no puede compartir: copiado ✓' : 'No se pudo compartir', ok ? 'ok' : 'error');
}
/** HTML limpio (sin índice, botones ni marcas de vista) con las imágenes ya resueltas */
async function cleanHtml(html) {
  const tpl = document.createElement('template');
  tpl.innerHTML = sanitize(html);
  const c = tpl.content;
  c.querySelectorAll('.note-toc,.sec-copy,.fold-btn').forEach((n) => n.remove());
  c.querySelectorAll('a.note-link,a.drug-link').forEach((a) => a.replaceWith(...a.childNodes));
  c.querySelectorAll('[data-collapsed]').forEach((h) => h.removeAttribute('data-collapsed'));
  for (const img of c.querySelectorAll('img[data-file]')) {
    try { img.src = await ctx.resolveImage(img.dataset.file); } catch { img.remove(); }
  }
  const box = document.createElement('div');
  box.append(c);
  return box.innerHTML;
}
async function printSheet(id = V.id) {
  const out = await filled(id, true);
  if (!out) return;
  const body = await cleanHtml(out.html || '');
  const esc = (t) => t.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  const frame = el('iframe', { title: 'Imprimir', style: { position: 'fixed', right: '0', bottom: '0', width: '0', height: '0', border: '0' } });
  document.body.append(frame);
  const doc = frame.contentDocument;
  doc.open();
  doc.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${esc(out.title)}</title><style>
    body{font-family:-apple-system,"Segoe UI",Roboto,Arial,sans-serif;font-size:13pt;line-height:1.5;color:#000;margin:18mm 16mm}
    h1.t{font-size:20pt;margin:0 0 12pt}h1{font-size:16pt}h2{font-size:14pt}h3{font-size:13pt}
    table{border-collapse:collapse}td,th{border:1px solid #999;padding:4px 8px;vertical-align:top}img{max-width:100%}
    ul[data-checklist] li,li.task{list-style:none}.keep-ws{white-space:pre-wrap}@page{margin:0}
  </style></head><body><h1 class="t">${esc(out.title)}</h1>${body}</body></html>`);
  doc.close();
  setTimeout(() => {
    try { frame.contentWindow.focus(); frame.contentWindow.print(); } catch { toast('No se pudo imprimir', 'error'); }
    setTimeout(() => frame.remove(), 60000);
  }, 400);
}
/** «Mostrar al paciente»: pantalla completa, letra grande y alto contraste */
async function showSheet(id = V.id) {
  const out = await filled(id, true);
  if (!out) return;
  const body = await cleanHtml(out.html || '');
  let size = Number(localStorage.getItem('drfolio.piShowSize')) || 26;
  const page = el('div', { class: 'pi-show-body content' });
  page.innerHTML = body; // ya saneado (sanitize) en cleanHtml
  const scroll = el('div', { class: 'pi-show-scroll' }, el('h1', { class: 'pi-show-title' }, out.title), page);
  const apply = () => { scroll.style.fontSize = `${size}px`; localStorage.setItem('drfolio.piShowSize', String(size)); };
  apply();
  const box = el('div', { class: 'pi-show', role: 'dialog', 'aria-modal': 'true', 'aria-label': out.title },
    el('div', { class: 'pi-show-bar' },
      el('button', { class: 'btn', type: 'button', 'aria-label': 'Letra más pequeña', onclick: () => { size = Math.max(18, size - 3); apply(); } }, 'A−'),
      el('button', { class: 'btn', type: 'button', 'aria-label': 'Letra más grande', onclick: () => { size = Math.min(48, size + 3); apply(); } }, 'A+'),
      el('span', { class: 'spacer' }),
      el('button', { class: 'btn primary', type: 'button', onclick: () => close() }, icon('x'), ' Cerrar')),
    scroll);
  const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  function close() {
    document.removeEventListener('keydown', onKey, true);
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    box.remove();
  }
  document.addEventListener('keydown', onKey, true);
  document.body.append(box);
  try { await box.requestFullscreen?.({ navigationUI: 'hide' }); } catch { /* iPhone: sin pantalla completa real, ocupa toda la ventana */ }
}

function sheetMenu(anchor) {
  const d = store.patientInfo.get(V.id);
  if (!d) return;
  menu(anchor, [
    { icon: 'copy', label: 'Copiar con formato (Word, correo)', onClick: () => { const s = srcOf(d.id); fillTemplate({ title: d.title, mode: 'rich', text: s.text, html: s.html, onUsed: used(d) }); } },
    { icon: 'share-2', label: 'Compartir…', onClick: () => shareSheet(d.id) },
    { icon: 'printer', label: 'Imprimir', onClick: () => printSheet(d.id) },
    { icon: 'maximize-2', label: 'Mostrar al paciente', onClick: () => showSheet(d.id) },
    '-',
    { icon: 'folder', label: 'Carpeta…', onClick: () => pickFolder(d.id) },
    { icon: 'copy-plus', label: 'Duplicar', onClick: () => duplicate(d.id) },
    { icon: 'trash-2', label: 'Eliminar', danger: true, onClick: () => deleteSheet(d.id) }
  ]);
}

// ---------- Buscar ----------
export function patInfoSearch(words) {
  if (!patInfoLoaded()) return [];
  return sheets().filter((d) => sheetMatches(d, words)).sort((a, b) => (a.title || '').localeCompare(b.title || '', 'es'));
}
export const patInfoCard = (d, { onOpen } = {}) => el('div', { class: 'note-card dk-card' }, sheetRow(d, { onOpen, showFolder: true }));
/** ＋ Crear → «Consentimiento» */
export function createConsent() { V.tab = 'consents'; return editDoc('consents', null); }
