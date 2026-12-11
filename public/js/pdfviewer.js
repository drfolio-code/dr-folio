// Visor de PDF propio con PDF.js (build "legacy", compatible con Safari iOS).
// - Páginas ajustadas al ancho, desplazamiento vertical continuo
// - Solo se dibujan las páginas visibles (y se liberan las lejanas: los PDF largos no cuelgan el móvil)
// - Zoom con botones, pellizco (móvil) y Ctrl+rueda (PC). Se reajusta solo al girar o cambiar el tamaño
// - "Página X de Y", ir a una página y buscar texto
// PDF.js se carga solo la primera vez que se abre un PDF.
import { el } from './util.js';
import { modal, menu, toast } from './ui.js';
import { icon } from './icons.js';

const BASE = new URL('../vendor/pdfjs/', import.meta.url).href;
const GAP = 10;                 // separación entre páginas (px)
const MIN_ZOOM = 0.5, MAX_ZOOM = 6, STEP = 1.25;
const MAX_PIXELS = 5_000_000;   // píxeles máx. por página dibujada (límite de memoria de iOS)
const KEEP = 3;                 // páginas dibujadas por encima/debajo de las visibles

let libPromise = null;
function loadLib() {
  if (!libPromise) {
    libPromise = import(`${BASE}pdf.min.mjs`).then((lib) => {
      lib.GlobalWorkerOptions.workerSrc = `${BASE}pdf.worker.min.mjs`;
      return lib;
    }).catch((e) => { libPromise = null; throw e; });
  }
  return libPromise;
}

/** Normaliza para buscar (minúsculas, sin tildes) guardando a qué carácter original corresponde cada uno */
function fold(str) {
  let s = ''; const map = [];
  for (let i = 0; i < str.length; i++) {
    const n = str[i].normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    for (let k = 0; k < n.length; k++) { s += n[k]; map.push(i); }
  }
  map.push(str.length);
  return { s, map };
}
function findAll(str, q) {
  const { s, map } = fold(str);
  const out = [];
  if (!q) return out;
  for (let i = s.indexOf(q); i >= 0; i = s.indexOf(q, i + q.length)) out.push([map[i], map[i + q.length]]);
  return out;
}

/**
 * Abre el visor (v1.93.0: cabecera sencilla con un solo botón «Compartir» —o «Descargar» si el dispositivo no comparte
 * archivos— y lo demás en ⋯; controles de zoom, página y búsqueda en una píldora flotante abajo).
 * url: blob: del PDF. name: nombre que se ve y con el que se comparte o descarga.
 * onOpenTab / onDownload (opcionales): si no se pasan, se abre o se descarga el propio PDF.
 */
/**
 * v2.25.0: ¿dónde se abre un PDF? iPhone/iPad → visor del sistema (más fluido, Compartir con Imprimir y Archivos);
 * ordenador (ratón, no Android) → pestaña nueva con el visor del navegador; Android → el visor de la app
 * (Chrome en Android no enseña PDF: los descarga).
 */
const IS_IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const IS_ANDROID = /Android/i.test(navigator.userAgent);
export const pdfMode = () => (IS_IOS ? 'ios' : !IS_ANDROID && matchMedia('(pointer: fine)').matches ? 'tab' : 'app');
/** Abre el PDF fuera de la app. Si el navegador bloquea la ventana (pasa si se tardó en preparar el PDF), pide un toque. */
export function openNative(url, title, autoPrint = false) {
  let w = null;
  try { w = window.open(url, '_blank'); } catch { w = null; }
  if (w) { if (autoPrint) toast(IS_IOS ? 'Para imprimir: Compartir → Imprimir' : 'Para imprimir: el botón de imprimir del visor'); return; }
  const m = modal({
    title: 'PDF listo',
    body: el('div', { class: 'pdfv-ready' }, el('p', {}, title)),
    actions: [
      { label: 'Cerrar' },
      { label: 'Abrir PDF', primary: true, onClick: () => { window.open(url, '_blank'); } }
    ]
  });
  void m;
}

export async function openPdfViewer({ url, name, onOpenTab, onDownload, autoPrint = false }) {
  if (pdfMode() !== 'app') { openNative(url, (name || 'PDF').replace(/\.pdf$/i, ''), autoPrint); return; }
  const title = (name || 'PDF').replace(/\.pdf$/i, '') || 'PDF'; // v2.14.0: arriba, sin «.pdf»
  const fileName = /\.pdf$/i.test(title) ? title : `${title}.pdf`;
  let blob = null;              // el PDF (para compartir/descargar con su nombre)
  const getBlob = async () => blob || (blob = await (await fetch(url)).blob());
  const fileOf = async () => new File([await getBlob()], fileName.replace(/[\\/:*?"<>|]/g, ' '), { type: 'application/pdf' });
  const canShareFiles = (() => {
    try { return !!navigator.canShare && navigator.canShare({ files: [new File([''], 'a.pdf', { type: 'application/pdf' })] }); } catch { return false; }
  })();
  const doDownload = async () => {
    if (onDownload) { await onDownload(); return; }
    const f = await fileOf(); const u = URL.createObjectURL(f);
    const a = el('a', { href: u, download: f.name }); document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 30000);
  };
  const doShare = async () => {
    try { await navigator.share({ files: [await fileOf()], title }); }
    catch (e) { if (e?.name !== 'AbortError') { toast('No se ha podido compartir: se descarga', 'error'); doDownload(); } }
  };
  const doOpenTab = () => { if (onOpenTab) onOpenTab(); else window.open(url, '_blank'); };
  const doPrint = () => {
    const fr = el('iframe', { class: 'pdfv-print', src: url, title: 'Imprimir' });
    fr.onload = () => { try { fr.contentWindow.focus(); fr.contentWindow.print(); } catch { doOpenTab(); } setTimeout(() => fr.remove(), 60000); };
    document.body.append(fr);
  };
  // v2.6.0: «Imprimir» siempre a la vista. Con ratón, el diálogo de imprimir del navegador; en el móvil (iPhone,
  // Android) un PDF no se puede imprimir desde la web: se abre la hoja de compartir, que tiene «Imprimir».
  const fine = matchMedia('(pointer: fine)').matches;
  const printNow = async () => {
    if (fine) { doPrint(); return; }
    if (canShareFiles) { toast('En la lista que se abre, elige «Imprimir»'); await doShare(); return; }
    toast('Se abre el PDF: imprímelo desde ahí'); doOpenTab();
  };

  // ---------- Interfaz ----------
  const zoomLabel = el('button', { class: 'pdfv-zoom', type: 'button', title: 'Ajustar al ancho', 'aria-label': 'Ajustar al ancho', onclick: () => animZoom(1) }, '100%');
  const pageInput = el('input', { class: 'pdfv-page-in', type: 'text', inputmode: 'numeric', enterkeyhint: 'go', value: '1', 'aria-label': 'Ir a la página' });
  const pageTotal = el('span', { class: 'pdfv-total' }, '/ …');
  const btn = (ic, title, onclick, cls = '') => el('button', { class: `icon-btn ${cls}`, type: 'button', title, 'aria-label': title, onclick }, icon(ic));
  const findInput = el('input', { type: 'search', placeholder: 'Buscar en el PDF', enterkeyhint: 'search', 'aria-label': 'Buscar en el PDF' });
  const findCount = el('span', { class: 'pdfv-count' });
  const findBar = el('div', { class: 'pdfv-find', hidden: true },
    findInput, findCount,
    btn('chevron-up', 'Anterior', () => step(-1)), btn('chevron-down', 'Siguiente', () => step(1)),
    btn('x', 'Cerrar búsqueda', () => toggleFind(false)));
  const bar = el('div', { class: 'pdfv-bar' },
    btn('minus', 'Alejar', () => animZoom(zoom / STEP)),
    zoomLabel,
    btn('plus', 'Acercar', () => animZoom(zoom * STEP)),
    el('span', { class: 'pdfv-sep' }),
    el('label', { class: 'pdfv-pages-ctl', title: 'Ir a la página' }, pageInput, pageTotal),
    el('span', { class: 'pdfv-sep' }),
    btn('search', 'Buscar texto', () => toggleFind(), 'pdfv-findbtn'));
  // v2.23.0: «Índice» = los marcadores del PDF (solo si los tiene)
  const tocBtn = btn('list', 'Índice del documento', () => toggleToc(), 'pdfv-tocbtn hidden');
  bar.prepend(tocBtn);
  const tocPanel = el('div', { class: 'pdfv-toc', hidden: true });
  const pagesEl = el('div', { class: 'pdfv-pages' });
  // v2.0.0: mientras carga, una página en blanco con brillo (no un texto suelto)
  const msg = el('div', { class: 'pdfv-msg' }, el('div', { class: 'pdfv-skel' }), el('div', { class: 'pdfv-skel-t' }, 'Cargando PDF…'));
  const scroller = el('div', { class: 'pdfv-scroll', tabindex: '0' }, pagesEl, msg);
  const body = el('div', { class: 'pdfv' }, findBar, scroller, tocPanel, bar);

  // v2.12.0: ⋯ solo con lo que se usa poco (Buscar ya está abajo, en la píldora)
  const moreMenu = (e) => menu(e.currentTarget, [
    { icon: 'external-link', label: 'Abrir en otra pestaña', onClick: doOpenTab },
    canShareFiles ? { icon: 'download', label: 'Descargar', onClick: doDownload } : null
  ]);

  let closed = false;
  const done = modal({
    title, wide: true, cls: 'pdf', body, actions: [], autofocus: false,
    onOpen: (box) => {
      const head = box.querySelector('.modal-head');
      const x = head.lastElementChild;
      x.classList.add('pdfv-close');
      head.prepend(x);  // ✕ a la izquierda, como «atrás»
      // v2.12.0: ✕ · título · Imprimir · Compartir (o Descargar) · ⋯. En el móvil solo iconos (el título no se solapa)
      head.append(
        el('button', { class: 'btn sm primary pdfv-act pdfv-printbtn', type: 'button', title: 'Imprimir', 'aria-label': 'Imprimir', onclick: printNow }, icon('printer'), el('span', { class: 'pdfv-lbl' }, 'Imprimir')),
        canShareFiles
          ? el('button', { class: 'btn sm pdfv-act', type: 'button', title: 'Compartir: enviar, guardar en Archivos…', 'aria-label': 'Compartir', onclick: doShare }, icon('share-2'), el('span', { class: 'pdfv-lbl' }, 'Compartir'))
          : el('button', { class: 'btn sm pdfv-act', type: 'button', title: 'Descargar', 'aria-label': 'Descargar', onclick: doDownload }, icon('download'), el('span', { class: 'pdfv-lbl' }, 'Descargar')),
        el('button', { class: 'icon-btn pdfv-more', type: 'button', title: 'Más: abrir en otra pestaña, descargar', 'aria-label': 'Más opciones', onclick: moreMenu }, icon('ellipsis')));
      setTimeout(() => scroller.focus({ preventScroll: true }), 50);
    }
  });

  // ---------- Estado ----------
  let doc = null, lib = null, ro = null;
  let sizes = [];               // tamaño de cada página a escala 1 {w, h}
  let pages = [];               // {div, canvas, text, scale, task, busy}
  let zoom = 1, avail = 300;     // avail: ancho útil de la pantalla
  // Cada página se ajusta al ancho por separado (las apaisadas no se salen de la pantalla)
  const scaleOf = (i) => Math.max(0.05, avail / sizes[i].w) * zoom;
  let lastWidth = 0;
  let current = 0;
  const textCache = [];         // textos de cada página (para buscar)
  // PDF.js 6: destroy() está en loadingTask (el documento ya no lo tiene)
  const destroyDoc = () => { try { if (doc?.destroy) doc.destroy(); else doc?.loadingTask?.destroy(); } catch { /* nada */ } };

  done.then(() => {
    closed = true;
    ro?.disconnect();
    for (const p of pages) p.task?.cancel();
    destroyDoc();
  });

  try {
    lib = await loadLib();
    const data = new Uint8Array(await (await fetch(url)).arrayBuffer());
    blob = new Blob([data], { type: 'application/pdf' }); // copia antes de pasarlo a PDF.js (lo transfiere al worker)
    if (closed) return;
    doc = await lib.getDocument({
      data,
      isEvalSupported: false,
      enableXfa: false,
      cMapUrl: `${BASE}cmaps/`, cMapPacked: true,
      standardFontDataUrl: `${BASE}standard_fonts/`,
      wasmUrl: `${BASE}wasm/`,
      iccUrl: `${BASE}iccs/`
    }).promise;
  } catch (e) {
    console.error(e);
    if (closed) return;
    msg.textContent = e?.name === 'PasswordException'
      ? 'Este PDF tiene contraseña. Ábrelo en otra pestaña (botón de arriba) o descárgalo.'
      : 'No se ha podido mostrar el PDF. Prueba «Abrir en otra pestaña» (botón de arriba) o descárgalo.';
    return;
  }
  if (closed) { destroyDoc(); return; }
  msg.remove();
  scroller.classList.add('ready');
  if (autoPrint) { if (fine) setTimeout(doPrint, 300); else toast('Pulsa «Imprimir» arriba'); }

  const n = doc.numPages;
  pageTotal.textContent = `/ ${n}`;
  const p1 = await doc.getPage(1);
  const v1 = p1.getViewport({ scale: 1 });
  sizes = Array.from({ length: n }, () => ({ w: v1.width, h: v1.height }));
  sizes[0].known = true;
  pages = sizes.map((_, i) => {
    const div = el('div', { class: 'pdfv-page', dataset: { n: i + 1 } });
    pagesEl.append(div);
    return { div, canvas: null, text: null, scale: 0, task: null, busy: false };
  });

  // ---------- Disposición ----------
  function computeFit() {
    const pad = parseFloat(getComputedStyle(pagesEl).paddingLeft) || GAP;
    const w = scroller.clientWidth - pad * 2;
    avail = Math.max(50, w);
  }
  function layout() {
    for (let i = 0; i < n; i++) {
      const scale = scaleOf(i);
      const s = pages[i].div.style;
      s.width = `${Math.floor(sizes[i].w * scale)}px`;
      s.height = `${Math.floor(sizes[i].h * scale)}px`;
      s.setProperty('--total-scale-factor', scale);
    }
    zoomLabel.textContent = `${Math.round(zoom * 100)}%`;
  }
  // Punto del documento bajo una posición de la pantalla (para no perder el sitio al hacer zoom)
  function anchorAt(x, y) {
    const i = pageAt(scroller.scrollTop + y);
    const d = pages[i].div;
    return { i, fx: (scroller.scrollLeft + x - d.offsetLeft) / d.offsetWidth, fy: (scroller.scrollTop + y - d.offsetTop) / d.offsetHeight, x, y };
  }
  function restore(a) {
    const d = pages[a.i].div;
    scroller.scrollLeft = d.offsetLeft + a.fx * d.offsetWidth - a.x;
    scroller.scrollTop = d.offsetTop + a.fy * d.offsetHeight - a.y;
  }
  function pageAt(y) {
    let lo = 0, hi = n - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (pages[mid].div.offsetTop - GAP / 2 <= y) lo = mid; else hi = mid - 1;
    }
    return lo;
  }

  // v2.0.0: el zoom se aplica al momento (las páginas se estiran) y el dibujo nítido llega al parar (sin tirones)
  let zoomT = 0;
  function setZoom(z, ax = scroller.clientWidth / 2, ay = scroller.clientHeight / 2) {
    z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));
    if (Math.abs(z - 1) < 0.03) z = 1;
    if (z === zoom) return;
    const a = anchorAt(ax, ay);
    zoom = z;
    layout();
    restore(a);
    clearTimeout(zoomT);
    zoomT = setTimeout(update, 160);
  }
  // Botones y doble toque: transición suave (escala visual) y después el zoom real
  let animating = false;
  function animZoom(z, ax = scroller.clientWidth / 2, ay = scroller.clientHeight / 2) {
    z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));
    if (Math.abs(z - 1) < 0.03) z = 1;
    if (animating || z === zoom) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { setZoom(z, ax, ay); return; }
    animating = true;
    const r = scroller.getBoundingClientRect(), pr = pagesEl.getBoundingClientRect();
    pagesEl.style.transformOrigin = `${r.left + ax - pr.left}px ${r.top + ay - pr.top}px`;
    pagesEl.style.transition = 'transform .18s ease-out';
    pagesEl.style.transform = `scale(${z / zoom})`;
    setTimeout(() => {
      pagesEl.style.transition = ''; pagesEl.style.transform = '';
      setZoom(z, ax, ay);
      animating = false;
    }, 180);
  }

  // ---------- Dibujo bajo demanda ----------
  let pumping = false;
  function update() {
    if (closed) return;
    const top = scroller.scrollTop, bottom = top + scroller.clientHeight;
    const first = pageAt(top), last = pageAt(bottom);
    // Página actual: la que ocupa el centro de la pantalla
    current = pageAt(top + scroller.clientHeight / 2);
    if (document.activeElement !== pageInput) pageInput.value = String(current + 1);
    // Liberar las lejanas
    for (let i = 0; i < n; i++) {
      if ((i < first - KEEP || i > last + KEEP) && (pages[i].canvas || pages[i].task)) release(i);
    }
    want = [];
    for (let i = first; i <= last; i++) want.push(i);
    if (last + 1 < n) want.push(last + 1);
    if (first - 1 >= 0) want.push(first - 1);
    pump();
  }
  let want = [];
  async function pump() {
    if (pumping) return;
    pumping = true;
    try {
      while (!closed) {
        const i = want.find((k) => pages[k].scale !== scaleOf(k));
        if (i == null) break;
        await render(i);
      }
    } finally { pumping = false; }
  }
  function release(i) {
    const p = pages[i];
    p.task?.cancel(); p.task = null;
    if (p.canvas) { p.canvas.width = p.canvas.height = 0; p.canvas.remove(); p.canvas = null; }
    p.text?.remove(); p.text = null;
    p.links?.remove(); p.links = null;
    p.scale = 0;
    p.div.classList.remove('drawn');
  }
  async function render(i) {
    const p = pages[i];
    let s = scaleOf(i);
    p.scale = s;
    try {
      const page = await doc.getPage(i + 1);
      if (!sizes[i].known) {
        const v = page.getViewport({ scale: 1 });
        const old = sizes[i];
        sizes[i] = { w: v.width, h: v.height, known: true };
        if (Math.abs(v.width - old.w) > 0.5 || Math.abs(v.height - old.h) > 0.5) {
          const a = anchorAt(0, 0); layout(); restore(a);
          s = scaleOf(i); p.scale = s;
        }
      }
      const vp = page.getViewport({ scale: s });
      const ratio = Math.min(window.devicePixelRatio || 1, Math.sqrt(MAX_PIXELS / (vp.width * vp.height)));
      const canvas = el('canvas', { class: 'pdfv-canvas' });
      canvas.width = Math.floor(vp.width * ratio);
      canvas.height = Math.floor(vp.height * ratio);
      p.task = page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport: vp, transform: ratio !== 1 ? [ratio, 0, 0, ratio, 0, 0] : null });
      await p.task.promise;
      p.task = null;
      if (closed || p.scale !== s) { canvas.width = canvas.height = 0; return; }
      if (p.canvas) { p.canvas.width = p.canvas.height = 0; p.canvas.replaceWith(canvas); } else { canvas.classList.add('fresh'); p.div.prepend(canvas); }
      p.canvas = canvas;
      p.div.classList.add('drawn');
      // Capa de texto (seleccionar y resaltar búsquedas)
      const content = await page.getTextContent();
      if (closed || p.scale !== s) return;
      textCache[i] = content.items.map((it) => it.str || '');
      const text = el('div', { class: 'textLayer' });
      const tl = new lib.TextLayer({ textContentSource: content, container: text, viewport: vp });
      await tl.render();
      if (closed || p.scale !== s) return;
      p.text?.remove();
      p.div.append(text);
      p.text = text;
      p.spans = tl.textDivs;
      highlight(i);
      await linkLayer(i, page, vp, s);
    } catch (e) {
      if (e?.name !== 'RenderingCancelledException') console.error(e);
      if (p.scale === s) p.scale = 0;
    }
  }

  // ---------- v2.23.0: enlaces del PDF (índice, «↑ Índice», webs) ----------
  async function linkLayer(i, page, vp, s) {
    const p = pages[i];
    let anns = [];
    try { anns = (await page.getAnnotations({ intent: 'display' })).filter((a) => a.subtype === 'Link' && (a.url || a.dest)); } catch { return; }
    if (closed || p.scale !== s) return;
    p.links?.remove(); p.links = null;
    if (!anns.length) return;
    const layer = el('div', { class: 'pdfv-links' });
    for (const a of anns) {
      const [ta, tb, tc, td, te, tf] = vp.transform; // PDF.js 6: sin convertToViewportRectangle
      const pt = (x, y) => [ta * x + tc * y + te, tb * x + td * y + tf];
      const [x1, y1] = pt(a.rect[0], a.rect[1]), [x2, y2] = pt(a.rect[2], a.rect[3]);
      const st = { left: `${Math.min(x1, x2)}px`, top: `${Math.min(y1, y2)}px`, width: `${Math.abs(x2 - x1)}px`, height: `${Math.abs(y2 - y1)}px` };
      const link = a.url
        ? el('a', { class: 'pdfv-link', href: a.url, target: '_blank', rel: 'noopener noreferrer', title: a.url })
        : el('a', { class: 'pdfv-link', href: '#', title: 'Ir', onclick: (e) => { e.preventDefault(); goDest(a.dest); } });
      Object.assign(link.style, st);
      layer.append(link);
    }
    p.div.append(layer);
    p.links = layer;
  }
  async function goDest(dest) {
    try {
      const d = typeof dest === 'string' ? await doc.getDestination(dest) : dest;
      if (!Array.isArray(d)) return;
      const i = typeof d[0] === 'number' ? d[0] : await doc.getPageIndex(d[0]);
      if (!(i >= 0 && i < n)) return;
      const y = d[1]?.name === 'XYZ' && typeof d[3] === 'number' ? d[3] : null;
      const off = y == null ? 0 : Math.max(0, (sizes[i].h - y) * scaleOf(i) - 8);
      scroller.scrollTop = pages[i].div.offsetTop + off - (y == null ? GAP : 0);
      pageInput.value = String(i + 1);
      update();
    } catch (e) { console.warn('PDF: destino', e); }
  }
  // Índice (marcadores)
  let outline = null;
  function toggleToc(show = tocPanel.hidden) {
    if (!outline?.length) return;
    tocPanel.hidden = !show;
    tocBtn.classList.toggle('on', show);
  }
  (async () => {
    try { outline = await doc.getOutline(); } catch { outline = null; }
    if (closed || !outline?.length) return;
    const rows = [];
    const walk = (items, lv) => { for (const it of items) { rows.push(el('button', { class: `pdfv-toc-it lv${Math.min(lv, 3)}`, type: 'button',
      onclick: () => { toggleToc(false); goDest(it.dest); } }, it.title || '—')); if (it.items?.length) walk(it.items, lv + 1); } };
    walk(outline, 0);
    tocPanel.replaceChildren(el('div', { class: 'pdfv-toc-h' }, el('b', {}, 'Índice'), btn('x', 'Cerrar', () => toggleToc(false))), el('div', { class: 'pdfv-toc-list' }, ...rows));
    tocBtn.classList.remove('hidden');
  })();
  scroller.addEventListener('pointerdown', () => { if (!tocPanel.hidden) toggleToc(false); });

  // ---------- Eventos ----------
  let raf = 0;
  scroller.addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; update(); }); }, { passive: true });

  // Girar el móvil / cambiar el tamaño de la ventana: volver a ajustar
  ro = new ResizeObserver(() => {
    const w = scroller.clientWidth;
    if (!w || Math.abs(w - lastWidth) < 2) return;
    const a = lastWidth ? anchorAt(0, 0) : null;
    lastWidth = w;
    computeFit(); layout();
    if (a) { a.fx = 0; a.x = 0; restore(a); }
    update();
  });
  ro.observe(scroller);

  // Tamaño real de cada página en segundo plano (por si hay páginas apaisadas o de otro tamaño)
  (async () => {
    let changed = false;
    for (let i = 1; i < n && !closed; i++) {
      if (sizes[i].known) continue;
      try {
        const v = (await doc.getPage(i + 1)).getViewport({ scale: 1 });
        if (closed) return;
        if (sizes[i].known) continue;
        if (Math.abs(v.width - sizes[i].w) > 0.5 || Math.abs(v.height - sizes[i].h) > 0.5) changed = true;
        sizes[i] = { w: v.width, h: v.height, known: true };
      } catch { /* página dañada: se queda con el tamaño de la primera */ }
      if (changed && (i % 25 === 0 || i === n - 1)) {
        changed = false;
        const a = anchorAt(0, 0); a.fx = 0; a.x = 0; layout(); restore(a); update();
      }
    }
  })();

  // Ir a una página
  function goTo(num) {
    const i = Math.min(n, Math.max(1, num | 0)) - 1;
    scroller.scrollTop = pages[i].div.offsetTop - GAP;
    pageInput.value = String(i + 1);
    update();
  }
  pageInput.addEventListener('focus', () => pageInput.select());
  pageInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); goTo(parseInt(pageInput.value, 10) || 1); pageInput.blur(); }
  });
  pageInput.addEventListener('change', () => goTo(parseInt(pageInput.value, 10) || current + 1));

  // Pellizco (móvil)
  let pinch = null;
  const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  scroller.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 2) return;
    const r = scroller.getBoundingClientRect(), pr = pagesEl.getBoundingClientRect();
    const cx = (e.touches[0].clientX + e.touches[1].clientX) / 2, cy = (e.touches[0].clientY + e.touches[1].clientY) / 2;
    pinch = { d0: dist(e.touches), f: 1, x: cx - r.left, y: cy - r.top };
    pagesEl.style.transformOrigin = `${cx - pr.left}px ${cy - pr.top}px`;
  }, { passive: true });
  scroller.addEventListener('touchmove', (e) => {
    if (!pinch || e.touches.length !== 2) return;
    e.preventDefault();
    const f = Math.min(MAX_ZOOM / zoom, Math.max(MIN_ZOOM / zoom, dist(e.touches) / pinch.d0));
    pinch.f = f;
    pagesEl.style.transform = `scale(${f})`;
  }, { passive: false });
  const endPinch = () => {
    if (!pinch) return;
    const { f, x, y } = pinch;
    pinch = null;
    pagesEl.style.transform = '';
    if (Math.abs(f - 1) > 0.02) setZoom(zoom * f, x, y);
  };
  scroller.addEventListener('touchend', (e) => { if (e.touches.length < 2) endPinch(); });
  // v2.0.0: doble toque = acercar ahí (×2,5) o volver a ajustar al ancho
  let lastTap = 0, tapX = 0, tapY = 0, multi = false;
  scroller.addEventListener('touchstart', (e) => { if (e.touches.length > 1) multi = true; }, { passive: true });
  scroller.addEventListener('touchend', (e) => {
    if (e.touches.length) return;
    if (multi) { multi = false; lastTap = 0; return; }
    const t = e.changedTouches[0], now = Date.now();
    const r = scroller.getBoundingClientRect();
    const x = t.clientX - r.left, y = t.clientY - r.top;
    if (now - lastTap < 300 && Math.hypot(x - tapX, y - tapY) < 30) {
      e.preventDefault(); lastTap = 0;
      animZoom(zoom > 1.2 ? 1 : 2.5, x, y);
    } else { lastTap = now; tapX = x; tapY = y; }
  });
  scroller.addEventListener('dblclick', (e) => {
    if (!matchMedia('(pointer: fine)').matches || e.target.closest('.textLayer span')) return;
    const r = scroller.getBoundingClientRect();
    animZoom(zoom > 1.2 ? 1 : 2, e.clientX - r.left, e.clientY - r.top);
  });
  scroller.addEventListener('touchcancel', endPinch);
  // Safari: que el pellizco no amplíe la página entera
  for (const ev of ['gesturestart', 'gesturechange']) scroller.addEventListener(ev, (e) => e.preventDefault());

  // Ctrl + rueda / pellizco en el panel táctil del portátil
  scroller.addEventListener('wheel', (e) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const r = scroller.getBoundingClientRect();
    setZoom(zoom * Math.exp(-e.deltaY / 300), e.clientX - r.left, e.clientY - r.top);
  }, { passive: false });

  body.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); toggleFind(true); }
    else if ((e.ctrlKey || e.metaKey) && (e.key === '+' || e.key === '=')) { e.preventDefault(); setZoom(zoom * STEP); }
    else if ((e.ctrlKey || e.metaKey) && e.key === '-') { e.preventDefault(); setZoom(zoom / STEP); }
    else if ((e.ctrlKey || e.metaKey) && e.key === '0') { e.preventDefault(); setZoom(1); }
  });

  // ---------- Buscar ----------
  let query = '', matches = [], sel = -1, searchId = 0, pendingFocus = false;
  function toggleFind(show = findBar.hidden) {
    findBar.hidden = !show;
    if (show) { findInput.focus(); findInput.select(); } else { setQuery(''); findInput.value = ''; scroller.focus({ preventScroll: true }); }
  }
  let t = 0;
  findInput.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => setQuery(findInput.value), 300); });
  findInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault(); e.stopPropagation();
      if (fold(findInput.value.trim()).s !== query) { clearTimeout(t); setQuery(findInput.value); } else step(e.shiftKey ? -1 : 1);
    }
  });

  async function setQuery(v) {
    const q = fold(v.trim()).s;
    if (q === query) return;
    query = q; matches = []; sel = -1;
    const id = ++searchId;
    for (let i = 0; i < n; i++) highlight(i);
    if (!q) { findCount.textContent = ''; return; }
    findCount.textContent = 'Buscando…';
    // Empieza por la página actual para que el primer resultado salga cerca
    for (let k = 0; k < n; k++) {
      const i = (current + k) % n;
      if (!textCache[i]) {
        try {
          const page = await doc.getPage(i + 1);
          const c = await page.getTextContent();
          textCache[i] = c.items.map((it) => it.str || '');
        } catch { textCache[i] = []; }
      }
      if (id !== searchId || closed) return;
      let count = 0;
      for (const s of textCache[i]) count += findAll(s, q).length;
      for (let m = 0; m < count; m++) matches.push({ page: i, m });
      if (count && sel < 0) { sortMatches(); sel = matches.findIndex((x) => x.page === i); focusMatch(); }
      findCount.textContent = matches.length ? `${sel + 1} de ${matches.length}${k < n - 1 ? '…' : ''}` : (k < n - 1 ? `Buscando… ${k + 1}/${n}` : '');
    }
    sortMatches();
    findCount.textContent = matches.length ? `${sel + 1} de ${matches.length}` : 'Sin resultados';
  }
  function sortMatches() {
    const cur = matches[sel];
    matches.sort((a, b) => a.page - b.page || a.m - b.m);
    if (cur) sel = matches.indexOf(cur);
  }
  function step(d) {
    if (!matches.length) { if (findInput.value.trim()) setQuery(findInput.value); return; }
    sel = (sel + d + matches.length) % matches.length;
    findCount.textContent = `${sel + 1} de ${matches.length}${findCount.textContent.endsWith('…') ? '…' : ''}`;
    focusMatch();
  }
  function focusMatch() {
    const m = matches[sel];
    if (!m) return;
    for (let i = 0; i < n; i++) if (pages[i].text) highlight(i);
    pendingFocus = true;
    if (!scrollToMark(m.page)) {
      scroller.scrollTop = pages[m.page].div.offsetTop - GAP;
      update();
    }
  }
  function scrollToMark(i) {
    const mark = pages[i].text?.querySelector('mark.selected');
    if (!mark || !pendingFocus) return false;
    pendingFocus = false;
    const r = mark.getBoundingClientRect(), sr = scroller.getBoundingClientRect();
    scroller.scrollTop += r.top - sr.top - scroller.clientHeight / 3;
    scroller.scrollLeft += r.left - sr.left - scroller.clientWidth / 2 + r.width / 2;
    return true;
  }
  // Resalta los resultados en la capa de texto de una página
  function highlight(i) {
    const p = pages[i];
    if (!p.text || !p.spans) return;
    let m = 0;
    const cur = matches[sel];
    p.spans.forEach((span) => {
      const str = span.textContent;
      const hits = query ? findAll(str, query) : [];
      if (!hits.length) { if (span.firstElementChild) span.textContent = str; return; }
      span.textContent = '';
      let pos = 0;
      for (const [a, b] of hits) {
        span.append(str.slice(pos, a), el('mark', { class: cur && cur.page === i && cur.m === m ? 'selected' : '' }, str.slice(a, b)));
        pos = b; m++;
      }
      span.append(str.slice(pos));
    });
    if (cur && cur.page === i) scrollToMark(i);
  }
}
