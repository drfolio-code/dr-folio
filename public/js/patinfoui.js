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
import { mountDocs, clearDocs, addPdfs, folderCfg, docRow, pdfName, revealDoc } from './docui.js';
import { cleanFolder, cleanTags, subGroups, tagCounts, hasTag, distinct, sheetMatches, sheetFileIds } from './docs.js';
import { moveDocs, pickFolder as pickTreeFolder } from './docexplorer.js';
import { bodyHash } from './snipbody.js';

let ctx = {};
let editor = null;
const V = { tab: 'sheets', id: null, reading: true, dirty: false, built: false };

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
    ...ctx.drugLinkOpts,
    ...(ctx.linkOpts || {})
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
    // v2.14.0: detrás del visor queda la lista en la carpeta de la hoja (se puede subir por las carpetas)
    if (isPdf(sd) || sd?.url) {
      V.tab = 'sheets';
      revealDoc('sheets', sd);
      ctx.toList();
      if (isPdf(sd)) openPdfSheet(sd);
      else { used(sd)(); window.open(sd.url, '_blank', 'noopener'); }
      return;
    }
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
  V.tab = 'sheets';
  clearDocs('sheets'); clearDocs('consents');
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
}
function drawList() {
  for (const b of document.querySelectorAll('.pi-tab')) { const on = b.dataset.tab === V.tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); }
  $('#pi-sheets').classList.toggle('hidden', V.tab !== 'sheets');
  $('#pi-consents').classList.toggle('hidden', V.tab !== 'consents');
  // v2.6.2: Hojas y Consentimientos con la misma lista, los mismos botones y los mismos pasos (docui.js)
  if (V.tab === 'consents') mountDocs($('#pi-consents'), 'consents', { head: false });
  else mountDocs($('#pi-sheets'), 'sheets', { head: false });
}
/** Fila de una hoja de texto antigua (las de PDF las pinta docui.js) */
export function sheetRow(d, { onOpen = null, showFolder = false } = {}) {
  const nf = parseFields(d.body).size;
  const meta = [showFolder ? d.folder : '', nf ? `${nf} campo${nf > 1 ? 's' : ''}` : '', d.uses ? `usada ${d.uses} ${d.uses > 1 ? 'veces' : 'vez'}` : ''].filter(Boolean).join(' · ');
  const prev = (d.body || '').replace(/\s+/g, ' ').trim().slice(0, 140);
  return el('div', { class: 'dk-row pi-row', 'data-id': d.id },
    el('button', { class: 'dk-open', type: 'button', onclick: () => (onOpen || ctx.open)(d.id) },
      el('span', { class: 'dk-ico pi' }, icon('file-heart')),
      el('span', { class: 'dk-main' },
        el('span', { class: 'dk-title' }, el('span', {}, d.title || 'Sin título'), el('span', { class: 'pi-oldtxt', title: 'Hoja de texto antigua: ⋯ → «Pasar a Prerredactados»' }, 'texto')),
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
    { icon: 'clipboard-list', label: 'Pasar a Prerredactados', onClick: () => toSnippet(d.id) },
    { icon: 'folder-input', label: 'Mover a carpeta…', onClick: () => moveDocs(folderCfg('sheets'), [d]) },
    { icon: 'trash-2', label: 'Eliminar', danger: true, onClick: () => deleteSheet(d.id) }
  ]);
}
/** v2.6.1: las hojas son solo PDF; las de texto que quedan pasan a Prerredactados (mismo editor y campos) */
async function toSnippet(id) {
  if (id === V.id) flushPatInfo();
  const d = store.patientInfo.get(id);
  if (!d) return;
  if (!await confirm('Pasar a Prerredactados', `«${d.title || 'Sin título'}» se convierte en un prerredactado (con su formato y campos) y sale de Info paciente.`, { okLabel: 'Pasar' })) return;
  if (V.id === id) { V.dirty = false; ctx.close(); }
  const sid = newId('snippets');
  const now = Date.now();
  const body = d.body || '';
  put('snippets', sid, { title: d.title || 'Sin título', body, html: d.html || '', bh: bodyHash(body), category: '', folderId: null, favorite: false, tags: [], order: now, uses: 0, lastUsedAt: null, createdAt: now, updatedAt: now });
  const copy = { ...d }; delete copy.id;
  remove('patientInfo', id);
  undoToast('Ahora está en Prerredactados', () => { put('patientInfo', id, copy); remove('snippets', sid); }, 8000);
}

// ---------- Hojas en PDF ----------
function openPdfSheet(d, { print = false } = {}) {
  used(d)();
  ctx.openFile(d.fileId, pdfName(d), { print });
}
/** Cuenta como uso (Más usados de Inicio) al abrir o imprimir desde la lista */
export const sheetUsed = (d) => used(d)();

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
  const p = await pickTreeFolder(folderCfg('sheets'), { title: 'Carpeta', current: cleanFolder(d.folder) });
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
/** ＋ Crear → «Hoja para el paciente» (v2.6.1: solo PDF) */
export function createSheet() { V.tab = 'sheets'; return addPdfs('sheets'); }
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
    { icon: 'clipboard-list', label: 'Pasar a Prerredactados', onClick: () => toSnippet(d.id) },
    { icon: 'trash-2', label: 'Eliminar', danger: true, onClick: () => deleteSheet(d.id) }
  ]);
}

// ---------- Buscar ----------
export function patInfoSearch(words) {
  if (!patInfoLoaded()) return [];
  return sheets().filter((d) => sheetMatches(d, words)).sort((a, b) => (a.title || '').localeCompare(b.title || '', 'es'));
}
export const patInfoCard = (d, { onOpen } = {}) => el('div', { class: 'note-card dk-card' }, d.fileId || d.url ? docRow('sheets', d, { showWhere: true }) : sheetRow(d, { onOpen, showFolder: true }));
/** ＋ Crear → «Consentimiento» */
export function createConsent() { V.tab = 'consents'; return addPdfs('consents'); }
