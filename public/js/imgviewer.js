// v2.19.0: visor de imágenes propio (como el de PDF): arriba ✕ · nombre · Compartir (o Descargar) · ⋯;
// abajo pie de foto y píldora − % + (tocar el % = ajustar). Zoom con pellizco, rueda (sin Ctrl), doble toque
// o doble clic donde se toca; arrastrar para moverse ampliada. Varias imágenes: deslizar a los lados (la imagen
// sigue al dedo), flechas o teclas ←/→. Deslizar hacia abajo sin zoom = cerrar. Un toque = ocultar/mostrar botones.
import { el, download } from './util.js';
import { modal, menu, toast } from './ui.js';
import { icon } from './icons.js';
import { fileUrl, fileBlob } from './files.js';
import { store } from './store.js';

const MAX = 8;
const STEP = 1.6;

/** items: [{fileId?, src?, alt?, name?}] · index: la que se abre */
export async function openImageViewer({ items, index = 0, title = '' }) {
  const list = items.filter((x) => x && (x.fileId || x.src));
  if (!list.length) return;
  let idx = Math.max(0, Math.min(list.length - 1, index));
  const multi = list.length > 1;
  const urls = new Map();
  const urlOf = async (it) => {
    if (it.src) return it.src;
    if (urls.has(it.fileId)) return urls.get(it.fileId);
    const u = await fileUrl(it.fileId); urls.set(it.fileId, u); return u;
  };
  const nameOf = (it) => it.name || (it.fileId && store.files.get(it.fileId)?.name) || title || 'Imagen';

  // ---------- Compartir / descargar ----------
  const blobOf = async (it) => (it.fileId ? fileBlob(it.fileId) : (await fetch(await urlOf(it))).blob());
  const fileOf = async (it) => { const b = await blobOf(it); return new File([b], nameOf(it).replace(/[\\/:*?"<>|]/g, ' '), { type: b.type || 'image/jpeg' }); };
  const canShare = (() => { try { return !!navigator.canShare && navigator.canShare({ files: [new File([''], 'a.jpg', { type: 'image/jpeg' })] }); } catch { return false; } })();
  const doDownload = async () => { try { download(nameOf(list[idx]), await blobOf(list[idx])); } catch (e) { toast(e.message, 'error'); } };
  const doShare = async () => {
    try { await navigator.share({ files: [await fileOf(list[idx])] }); }
    catch (e) { if (e?.name !== 'AbortError') { toast('No se ha podido compartir: se descarga', 'error'); doDownload(); } }
  };
  const doOpenTab = async () => window.open(await urlOf(list[idx]), '_blank');

  // ---------- Interfaz ----------
  const img = el('img', { class: 'iv-img', alt: '', draggable: 'false' });
  const stage = el('div', { class: 'iv-stage' }, img);
  const cap = el('div', { class: 'iv-cap' });
  const count = el('span', { class: 'iv-count' });
  const zoomLbl = el('button', { class: 'iv-zoom', type: 'button', title: 'Ajustar a la pantalla', 'aria-label': 'Ajustar a la pantalla', onclick: () => animTo(1, 0, 0) }, '100%');
  const ib = (ic, label, onclick, cls = '') => el('button', { class: `icon-btn ${cls}`, type: 'button', title: label, 'aria-label': label, onclick }, icon(ic));
  const pill = el('div', { class: 'iv-pill' }, ib('minus', 'Alejar', () => zoomBy(1 / STEP)), zoomLbl, ib('plus', 'Acercar', () => zoomBy(STEP)));
  const foot = el('div', { class: 'iv-foot' }, cap, pill);
  const prev = multi ? ib('chevron-left', 'Imagen anterior', () => go(-1), 'iv-nav prev') : null;
  const next = multi ? ib('chevron-right', 'Imagen siguiente', () => go(1), 'iv-nav next') : null;
  const body = el('div', { class: 'iv' }, stage, prev, next, foot);

  let closeFn = null;
  const done = modal({
    title: '', cls: 'imgv', body, actions: [], autofocus: false,
    onOpen: (box, close) => {
      closeFn = close;
      const head = box.querySelector('.modal-head');
      const x = head.lastElementChild;
      x.classList.add('iv-close');
      const h3 = head.querySelector('h3');
      h3.replaceChildren(el('span', { class: 'iv-title' }), count);
      head.prepend(x);
      head.append(
        canShare ? el('button', { class: 'btn sm iv-act', type: 'button', title: 'Compartir: enviar, guardar en Fotos…', 'aria-label': 'Compartir', onclick: doShare }, icon('share-2'), el('span', { class: 'iv-lbl' }, 'Compartir'))
          : el('button', { class: 'btn sm iv-act', type: 'button', title: 'Descargar', 'aria-label': 'Descargar', onclick: doDownload }, icon('download'), el('span', { class: 'iv-lbl' }, 'Descargar')),
        el('button', { class: 'icon-btn iv-more', type: 'button', title: 'Más opciones', 'aria-label': 'Más opciones', onclick: (e) => menu(e.currentTarget, [
          { icon: 'external-link', label: 'Abrir en otra pestaña', onClick: doOpenTab },
          canShare ? { icon: 'download', label: 'Descargar', onClick: doDownload } : null
        ]) }, icon('ellipsis')));
    }
  });
  const box = body.closest('.modal');

  // ---------- Zoom y movimiento ----------
  let s = 1, tx = 0, ty = 0;
  const apply = (anim = false) => {
    img.style.transition = anim ? 'transform .22s ease' : 'none';
    img.style.transform = `translate3d(${tx}px, ${ty}px, 0) scale(${s})`;
    zoomLbl.textContent = `${Math.round(s * 100)}%`;
    box?.classList.toggle('iv-zoomed', s > 1.01);
  };
  const limits = () => {
    const r = stage.getBoundingClientRect();
    return { mx: Math.max(0, (img.offsetWidth * s - r.width) / 2), my: Math.max(0, (img.offsetHeight * s - r.height) / 2) };
  };
  const clamp = () => {
    if (s <= 1) { s = Math.max(1, s); tx = 0; ty = 0; return; }
    const { mx, my } = limits();
    tx = Math.max(-mx, Math.min(mx, tx)); ty = Math.max(-my, Math.min(my, ty));
  };
  const center = () => { const r = stage.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
  /** Cambia la escala manteniendo quieto el punto (px, py) de la pantalla */
  const zoomAt = (ns, px, py) => {
    ns = Math.max(1, Math.min(MAX, ns));
    const c = center(), k = ns / s;
    tx = (px - c.x) - k * ((px - c.x) - tx);
    ty = (py - c.y) - k * ((py - c.y) - ty);
    s = ns;
  };
  const animTo = (ns, x, y) => { s = ns; tx = x; ty = y; clamp(); apply(true); };
  const zoomBy = (f) => { const c = center(); zoomAt(s * f, c.x, c.y); clamp(); apply(true); };
  const reset = () => { s = 1; tx = 0; ty = 0; apply(); };

  // ---------- Cambiar de imagen ----------
  let seq = 0;
  const show = async (i, dir = 0) => {
    idx = (i + list.length) % list.length;
    const it = list[idx], my = ++seq;
    const tEl = box?.querySelector('.iv-title');
    if (tEl) tEl.textContent = nameOf(it).replace(/\.(jpe?g|png|webp|gif|heic)$/i, '');
    count.textContent = multi ? `${idx + 1} / ${list.length}` : '';
    cap.textContent = it.alt || '';
    cap.classList.toggle('hidden', !it.alt);
    reset();
    img.classList.add('iv-loading');
    let u = '';
    try { u = await urlOf(it); } catch { toast('No se ha podido abrir la imagen', 'error'); }
    if (my !== seq) return;
    img.onload = () => { img.classList.remove('iv-loading'); if (dir) { img.animate([{ opacity: 0, transform: `translate3d(${dir * 40}px,0,0)` }, { opacity: 1, transform: 'translate3d(0,0,0)' }], { duration: 180, easing: 'ease-out' }); } };
    img.src = u;
    // Precarga las vecinas
    if (multi) for (const d of [1, -1]) urlOf(list[(idx + d + list.length) % list.length]).then((x) => { new Image().src = x; }).catch(() => {});
  };
  const go = (d) => { if (multi) show(idx + d, d); };

  // ---------- Gestos (ratón, dedo, lápiz) ----------
  const pts = new Map();
  let g = null;                 // gesto en curso
  let lastTap = { t: 0, x: 0, y: 0 };
  let tapTimer = 0;
  const dist = () => { const [a, b] = [...pts.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  const mid = () => { const [a, b] = [...pts.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
  stage.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    stage.setPointerCapture?.(e.pointerId);
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2) { const m = mid(); g = { kind: 'pinch', d: dist(), s, m, tx, ty }; }
    else if (pts.size === 1) g = { kind: 'drag', x0: e.clientX, y0: e.clientY, tx, ty, moved: false, t0: Date.now(), zoomed: s > 1.01 };
  });
  stage.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId) || !g) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (g.kind === 'pinch' && pts.size === 2) {
      const m = mid();
      s = g.s; tx = g.tx + (m.x - g.m.x); ty = g.ty + (m.y - g.m.y);
      zoomAt(g.s * dist() / g.d, m.x, m.y);
      clamp(); apply();
    } else if (g.kind === 'drag') {
      const dx = e.clientX - g.x0, dy = e.clientY - g.y0;
      if (Math.abs(dx) + Math.abs(dy) > 6) g.moved = true;
      if (g.zoomed) { tx = g.tx + dx; ty = g.ty + dy; clamp(); apply(); }
      else if (g.moved) {
        // Sin zoom: a los lados = cambiar de imagen; hacia abajo = cerrar (la imagen sigue al dedo)
        if (!g.axis) g.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
        if (g.axis === 'x' && multi) { tx = dx; ty = 0; }
        else if (g.axis === 'y' && dy > 0) { ty = dy; tx = 0; box?.style.setProperty('--iv-fade', String(Math.max(0.35, 1 - dy / 500))); }
        apply();
      }
    }
  });
  const end = (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.delete(e.pointerId);
    if (!g) return;
    if (g.kind === 'pinch') {
      if (pts.size === 1) { const [p] = [...pts.values()]; g = { kind: 'drag', x0: p.x, y0: p.y, tx, ty, moved: true, zoomed: s > 1.01 }; }
      else { g = null; if (s < 1.02) animTo(1, 0, 0); }
      return;
    }
    if (pts.size) return;
    const dx = e.clientX - g.x0, dy = e.clientY - g.y0;
    if (!g.zoomed && g.moved) {
      box?.style.removeProperty('--iv-fade');
      if (g.axis === 'x' && multi && Math.abs(dx) > 60) { g = null; go(dx < 0 ? 1 : -1); return; }
      if (g.axis === 'y' && dy > 110) { g = null; closeFn?.(); return; }
      animTo(1, 0, 0);
    }
    if (!g.moved) {
      // Toque: doble = zoom donde se toca (o volver a ajustar); simple = ocultar/mostrar botones
      const now = Date.now();
      if (now - lastTap.t < 300 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 40) {
        clearTimeout(tapTimer); lastTap.t = 0;
        if (s > 1.01) animTo(1, 0, 0);
        else { const c = center(); const ns = e.pointerType === 'mouse' ? 2 : 2.5; animTo(ns, -(e.clientX - c.x) * (ns - 1), -(e.clientY - c.y) * (ns - 1)); }
      } else {
        lastTap = { t: now, x: e.clientX, y: e.clientY };
        clearTimeout(tapTimer);
        if (e.pointerType !== 'mouse') tapTimer = setTimeout(() => box?.classList.toggle('iv-bare'), 300);
      }
    }
    g = null;
  };
  stage.addEventListener('pointerup', end);
  stage.addEventListener('pointercancel', end);
  stage.addEventListener('wheel', (e) => {
    e.preventDefault();
    const f = Math.exp(-(e.ctrlKey ? e.deltaY * 3 : e.deltaY) / 300);
    zoomAt(s * f, e.clientX, e.clientY); clamp(); apply();
  }, { passive: false });
  // iOS Safari: que el sistema no haga su propio zoom
  for (const ev of ['gesturestart', 'gesturechange']) stage.addEventListener(ev, (e) => e.preventDefault());

  const onKey = (e) => {
    if (!body.isConnected) return;
    if (e.key === 'ArrowLeft') go(-1);
    else if (e.key === 'ArrowRight') go(1);
    else if (e.key === '+' || e.key === '=') zoomBy(STEP);
    else if (e.key === '-') zoomBy(1 / STEP);
    else if (e.key === '0') animTo(1, 0, 0);
  };
  document.addEventListener('keydown', onKey);
  const onResize = () => { clamp(); apply(); };
  addEventListener('resize', onResize);
  show(idx);
  await done;
  document.removeEventListener('keydown', onKey);
  removeEventListener('resize', onResize);
}
