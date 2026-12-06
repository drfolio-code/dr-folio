// Biblioteca: «Guardar en este móvil» (v1.81.0). Copia de los PDF en el propio dispositivo (IndexedDB `drfolio-offline`),
// para leerlos sin conexión con el visor propio. Nunca va a Firebase ni a la copia de seguridad; se borra al cerrar sesión.
// El PDF sale del archivo subido a la app (files/) o, si el documento es un enlace, del PDF que la persona elige en su
// dispositivo (la app no puede descargar de otras webs: la política de seguridad solo deja conectar con Firebase).
import { el, formatBytes } from './util.js';
import { toast, modal, confirm } from './ui.js';
import { icon } from './icons.js';
import { fileBlob } from './files.js';
import { openPdfViewer } from './pdfviewer.js';
import { canKeepOffline } from './docs.js';

const DB = 'drfolio-offline';
const meta = new Map(); // id → { id, title, name, size, savedAt }
let ready = null;
let onChange = () => {};
let isPublic = () => false;

function db() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('pdfs', { keyPath: 'id' });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function tx(mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction('pdfs', mode);
    const out = fn(t.objectStore('pdfs'));
    t.oncomplete = () => { d.close(); res(out?.result ?? out); };
    t.onerror = () => { d.close(); rej(t.error); };
    t.onabort = () => { d.close(); rej(t.error || new Error('Sin espacio en el dispositivo')); };
  });
}

/** Lee qué hay guardado (solo los datos pequeños: el PDF se lee al abrirlo) */
export function initOffline({ changed, publicMode } = {}) {
  if (changed) onChange = changed;
  if (publicMode) isPublic = publicMode;
  ready = (async () => {
    try {
      const d = await db();
      await new Promise((res) => {
        const req = d.transaction('pdfs').objectStore('pdfs').openCursor();
        req.onsuccess = () => {
          const c = req.result;
          if (!c) { d.close(); res(); return; }
          const { blob, ...m } = c.value; // eslint-disable-line no-unused-vars
          meta.set(m.id, m);
          c.continue();
        };
        req.onerror = () => { d.close(); res(); };
      });
    } catch { /* navegador sin IndexedDB: no se guarda nada */ }
    onChange();
  })();
  return ready;
}

export const has = (id) => meta.has(id);
export const can = (d) => !isPublic() && canKeepOffline(d);
export const usedBytes = () => [...meta.values()].reduce((s, m) => s + (m.size || 0), 0);

async function store(d, blob, name) {
  if (blob.size > 200 * 1024 * 1024) throw new Error('El PDF es demasiado grande');
  const head = new Uint8Array(await blob.slice(0, 5).arrayBuffer());
  if (String.fromCharCode(...head) !== '%PDF-') throw new Error('Ese archivo no es un PDF');
  const m = { id: d.id, title: d.title || name || 'PDF', name: name || `${d.title || 'documento'}.pdf`, size: blob.size, savedAt: Date.now() };
  await tx('readwrite', (s) => s.put({ ...m, blob: new Blob([blob], { type: 'application/pdf' }) }));
  meta.set(d.id, m);
  try { await navigator.storage?.persist?.(); } catch { /* el navegador decide */ }
  onChange();
  toast(`Guardado en este dispositivo (${formatBytes(blob.size)}) ✓`, 'ok');
}

/** Guarda el PDF del documento en el dispositivo */
export async function keep(d) {
  if (isPublic()) { toast('En «Ordenador público» no se guarda nada en el equipo', 'error'); return; }
  try {
    if (d.fileId) {
      toast('Descargando…');
      await store(d, await fileBlob(d.fileId), d.fileName);
      return;
    }
    if (!d.url) return;
    const pick = el('input', { type: 'file', accept: 'application/pdf,.pdf', hidden: true });
    const res = await modal({
      title: 'Guardar en este móvil', cls: 'dsheet',
      body: [el('p', {}, 'La app no puede descargar el PDF directamente de otra web (ni de Drive).'),
        el('ol', { class: 'dk-steps' }, el('li', {}, 'Abre el enlace y descarga el PDF (en Drive: ⋮ → Descargar).'), el('li', {}, 'Vuelve aquí y toca «Elegir el PDF descargado».')),
        el('p', { class: 'muted small' }, 'Se guarda solo en este dispositivo: no se sube a la nube ni va en la copia de seguridad.'), pick],
      actions: [{ label: 'Abrir enlace', onClick: () => { window.open(d.url, '_blank', 'noopener'); return false; } }, { label: 'Elegir el PDF descargado', primary: true, value: 'pick' }]
    });
    if (res !== 'pick') return;
    const f = await new Promise((r) => { pick.onchange = () => r(pick.files[0] || null); pick.click(); });
    if (f) await store(d, f, f.name);
  } catch (e) {
    toast(/quota|space|espacio/i.test(String(e?.name || e?.message)) ? 'No queda espacio en el dispositivo' : (e?.message || 'No se pudo guardar'), 'error', 4000);
  }
}
export async function drop(id, { quiet = false } = {}) {
  if (!meta.has(id)) return;
  try { await tx('readwrite', (s) => s.delete(id)); } catch { /* nada */ }
  meta.delete(id);
  onChange();
  if (!quiet) toast('Quitado de este dispositivo', 'ok');
}
/** Abre la copia del dispositivo con el visor propio */
export async function open(d) {
  let rec;
  try { rec = await tx('readonly', (s) => s.get(d.id)); } catch { rec = null; }
  if (!rec?.blob) { meta.delete(d.id); onChange(); toast('La copia del dispositivo ya no está', 'error'); return; }
  const url = URL.createObjectURL(rec.blob);
  openPdfViewer({
    url, name: d.title || rec.name,
    onOpenTab: () => { window.open(url, '_blank'); return false; },
    onDownload: () => { const a = el('a', { href: url, download: rec.name || 'documento.pdf' }); document.body.append(a); a.click(); a.remove(); return false; }
  });
}
/** Lista de lo guardado: tamaño, espacio y borrar */
export async function manage(titleOf = (m) => m.title) {
  await ready;
  const box = el('div', { class: 'dk-offlist' });
  const quota = el('p', { class: 'muted small' });
  const draw = async () => {
    const list = [...meta.values()].sort((a, b) => b.size - a.size);
    box.replaceChildren(...(list.length ? list.map((m) => el('div', { class: 'mod-row' },
      el('span', { class: 'mod-row-ico' }, icon('file-text')),
      el('span', { class: 'mod-row-name' }, titleOf(m), el('small', { class: 'muted' }, ` · ${formatBytes(m.size)}`)),
      el('button', { class: 'icon-btn', type: 'button', 'aria-label': `Quitar ${titleOf(m)}`, onclick: async () => { await drop(m.id); draw(); } }, icon('trash-2'))))
      : [el('p', { class: 'muted' }, 'No hay nada guardado en este dispositivo. En un documento con PDF: ⋯ → «Guardar en este móvil».')]));
    let est = '';
    try { const e = await navigator.storage?.estimate?.(); if (e?.quota) est = ` · el navegador deja usar hasta ${formatBytes(e.quota)}`; } catch { /* */ }
    quota.textContent = `Ocupa ${formatBytes(usedBytes())} en este dispositivo (${list.length} PDF)${est}.`;
  };
  await draw();
  return modal({
    title: 'Guardados en este móvil', cls: 'dsheet',
    body: [quota, box, el('p', { class: 'muted small' }, 'Se leen sin conexión. No van en la copia de seguridad y se borran al cerrar sesión.')],
    actions: [{ label: 'Borrar todo', danger: true, onClick: async () => {
      if (!meta.size) return false;
      if (!await confirm('Borrar todo', '¿Quitar todos los PDF guardados en este dispositivo?', { okLabel: 'Borrar', danger: true })) return false;
      await clearOffline(); draw(); return false;
    } }, { label: 'Listo', primary: true }]
  });
}
/** Al cerrar sesión */
export async function clearOffline() {
  meta.clear();
  try { await new Promise((res) => { const r = indexedDB.deleteDatabase(DB); r.onsuccess = r.onerror = r.onblocked = () => res(); }); } catch { /* nada */ }
  onChange();
}
