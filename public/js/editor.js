// Editor de texto enriquecido (contenteditable) con pegado limpio, imágenes, tablas,
// listas de tareas, enlaces entre notas e índice automático.
import { DOMPurify } from '../vendor/libs.js';
import { $, $$, el, htmlToText, nodesToPlain } from './util.js';
import { modal, colorPicker, prompt, toast, menu } from './ui.js';
import { FIELD_RE } from './snipbody.js';
import { markDrugMentions, unmarkDrugMentions, markMentions, unmarkMentions } from './druglinks.js';
import { icon } from './icons.js';

// ---------------- Limpieza de HTML ----------------
const ALLOWED_TAGS = ['p', 'div', 'br', 'span', 'b', 'strong', 'i', 'em', 'u', 's', 'strike', 'del', 'mark', 'sub', 'sup',
  'h1', 'h2', 'h3', 'h4', 'ul', 'ol', 'li', 'blockquote', 'pre', 'code', 'hr', 'a', 'img',
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th', 'caption'];
const ALLOWED_ATTR = ['href', 'src', 'alt', 'title', 'colspan', 'rowspan', 'data-file', 'data-note', 'data-drug', 'data-scale', 'data-snip', 'data-doc', 'data-checked', 'data-toc', 'data-collapsed', 'data-size', 'class', 'style'];
const ALLOWED_CLASSES = new Set(['checklist', 'note-link', 'drug-link', 'scale-link', 'snip-link', 'doc-link', 'note-toc', 'keep-ws', 'nocopy', 'snip-embed']);
// v2.10.0: enlaces internos (un solo «Enlazar» para todos). doc = «tipo~id» (con «:» DOMPurify lo toma por un protocolo y lo quita) (protocols, consents, sheets, library)
export const LINK_KINDS = {
  drug: { attr: 'drug', cls: 'drug-link', href: (id) => `#farmaco/${id}`, icon: 'pill', label: 'Fármaco', open: 'Ver fármaco' },
  scale: { attr: 'scale', cls: 'scale-link', href: (id) => `#/escalas/${id}`, icon: 'gauge', label: 'Escala o calculadora', open: 'Abrir escala' },
  note: { attr: 'note', cls: 'note-link', href: (id) => `#nota/${id}`, icon: 'notebook-text', label: 'Apunte', open: 'Abrir apunte' },
  snip: { attr: 'snip', cls: 'snip-link', href: (id) => `#/snippets/s/${id}`, icon: 'clipboard-list', label: 'Prerredactado', open: 'Ver prerredactado' },
  doc: { attr: 'doc', cls: 'doc-link', href: (id) => `#doc/${id}`, icon: 'file-text', label: 'Protocolo o documento', open: 'Abrir documento' }
};
const linkKindOf = (a) => Object.keys(LINK_KINDS).find((k) => a?.dataset?.[k]) || null;
let pasteMode = false;
const coarse = () => matchMedia('(pointer: coarse)').matches;
const IMG_SIZES = [['s', 'Pequeña'], ['m', 'Mediana'], ['', 'Grande (todo el ancho)']];

function parseColor(v) {
  const m = v.match(/rgba?\(([^)]+)\)/i);
  if (m) {
    const p = m[1].split(',').map((x) => parseFloat(x));
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  }
  const h = v.trim().replace('#', '');
  if (/^[0-9a-f]{3}$/i.test(h)) return { r: parseInt(h[0] + h[0], 16), g: parseInt(h[1] + h[1], 16), b: parseInt(h[2] + h[2], 16), a: 1 };
  if (/^[0-9a-f]{6}$/i.test(h)) return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: 1 };
  if (/^(transparent|inherit|initial|unset|currentcolor)$/i.test(v.trim())) return { r: 0, g: 0, b: 0, a: 0 };
  return null;
}
const lum = (c) => (0.299 * c.r + 0.587 * c.g + 0.114 * c.b) / 255;

function cleanStyle(style) {
  const keep = [];
  for (const decl of style.split(';')) {
    const i = decl.indexOf(':');
    if (i < 0) continue;
    const prop = decl.slice(0, i).trim().toLowerCase();
    const val = decl.slice(i + 1).trim();
    if (!val || /url\(|expression|javascript/i.test(val)) continue;
    if (prop === 'text-align' && /^(left|right|center|justify)$/i.test(val)) keep.push(`text-align:${val}`);
    else if (prop === 'font-size' && FONT_SIZES.some((f) => f.v === val)) keep.push(`font-size:${val}`);
    else if (prop === 'color') {
      const c = parseColor(val);
      if (!c || c.a === 0) continue;
      // Al pegar, quitamos negros/grises/blancos (rompen el modo oscuro)
      const sat = Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b);
      if (pasteMode && sat < 40) continue;
      keep.push(`color:${val}`);
    } else if (prop === 'background-color' || prop === 'background') {
      const c = parseColor(val);
      if (!c || c.a === 0) continue;
      const sat = Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b);
      if (pasteMode && (sat < 25 || lum(c) < 0.15)) continue; // al pegar: fuera blancos, grises y negros
      keep.push(`background-color:${val}`);
    }
  }
  return keep.join(';');
}

DOMPurify.addHook('uponSanitizeAttribute', (node, data) => {
  const name = data.attrName;
  if (name === 'style') {
    data.attrValue = cleanStyle(data.attrValue || '');
    if (!data.attrValue) data.keepAttr = false;
  } else if (name === 'class') {
    data.attrValue = (data.attrValue || '').split(/\s+/).filter((c) => ALLOWED_CLASSES.has(c)).join(' ');
    if (!data.attrValue) data.keepAttr = false;
  } else if (name === 'href') {
    const v = (data.attrValue || '').trim();
    if (!/^(https?:|mailto:|tel:|#nota\/|#farmaco\/|#\/escalas\/|#\/snippets\/s\/|#doc\/)/i.test(v)) data.keepAttr = false;
  } else if (name === 'src') {
    const v = (data.attrValue || '').trim();
    const ok = /^https:/i.test(v) || /^blob:/i.test(v) || (pasteMode && /^data:image\//i.test(v));
    if (!ok) data.keepAttr = false;
  }
});

/** Transformaciones previas al pegar (estilos de Evernote/Word/Google Docs → etiquetas limpias) */
function preparePaste(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('style,script,meta,link,title,xml,o\\:p').forEach((n) => n.remove());
  // Negritas/cursivas expresadas con estilos
  doc.querySelectorAll('[style]').forEach((n) => {
    const s = n.getAttribute('style').toLowerCase();
    const wrap = (tag) => {
      const w = doc.createElement(tag);
      while (n.firstChild) w.append(n.firstChild);
      n.append(w);
    };
    const fw = s.match(/font-weight\s*:\s*(\w+)/);
    if (fw) {
      const heavy = fw[1] === 'bold' || fw[1] === 'bolder' || parseInt(fw[1], 10) >= 600;
      if (heavy && !/^(B|STRONG|H\d|TH)$/.test(n.tagName)) wrap('strong');
      if (!heavy && /^(B|STRONG)$/.test(n.tagName)) { n.replaceWith(...n.childNodes); return; }
    }
    if (/font-style\s*:\s*italic/.test(s) && !/^(I|EM)$/.test(n.tagName)) wrap('em');
    if (/text-decoration[^;]*underline/.test(s) && n.tagName !== 'U' && n.tagName !== 'A') wrap('u');
    if (/text-decoration[^;]*line-through/.test(s) && n.tagName !== 'S') wrap('s');
  });
  // Casillas de verificación (Evernote) → lista de tareas
  doc.querySelectorAll('input[type=checkbox]').forEach((cb) => {
    const checked = cb.checked || cb.hasAttribute('checked');
    let li = cb.closest('li');
    if (!li) {
      const block = cb.closest('div,p') || cb.parentElement;
      li = doc.createElement('li');
      const ul = doc.createElement('ul');
      ul.className = 'checklist';
      block.replaceWith(ul);
      ul.append(li);
      while (block.firstChild) li.append(block.firstChild);
    }
    li.setAttribute('data-checked', checked ? 'true' : 'false');
    li.parentElement?.classList.add('checklist');
    cb.remove();
  });
  // Unir listas de tareas consecutivas
  doc.querySelectorAll('ul.checklist').forEach((ul) => {
    let next = ul.nextElementSibling;
    while (next && next.matches('ul.checklist')) {
      while (next.firstChild) ul.append(next.firstChild);
      const n2 = next.nextElementSibling; next.remove(); next = n2;
    }
  });
  doc.querySelectorAll('en-media, en-crypt').forEach((n) => n.remove());
  // Desenvolver <div> contenedores de bloques (Evernote/Word), así los títulos quedan a primer nivel
  const BLOCK = 'p,div,h1,h2,h3,h4,ul,ol,table,blockquote,pre,hr';
  [...doc.body.querySelectorAll('div')].reverse().forEach((d) => {
    if ([...d.children].some((c) => c.matches(BLOCK))) d.replaceWith(...d.childNodes);
  });
  return doc.body.innerHTML;
}

export function sanitize(html, { paste = false } = {}) {
  pasteMode = paste;
  try {
    const out = DOMPurify.sanitize(paste ? preparePaste(html) : (html || ''), {
      ALLOWED_TAGS, ALLOWED_ATTR, ALLOW_DATA_ATTR: false, ALLOW_ARIA_ATTR: false
    });
    if (!paste) return out;
    // Al pegar: quitar imágenes rotas (sin origen válido)
    const doc = new DOMParser().parseFromString(out, 'text/html');
    doc.querySelectorAll('img').forEach((i) => { if (!i.getAttribute('src') && !i.dataset.file) i.remove(); });
    return doc.body.innerHTML;
  } finally {
    pasteMode = false;
  }
}

// ---------------- Barra de formato (la MISMA para notas y prerredactados) ----------------
const FONT_SIZES = [{ v: '0.85em', label: 'Pequeño' }, { v: '', label: 'Normal' }, { v: '1.2em', label: 'Grande' }, { v: '1.45em', label: 'Muy grande' }];
const ico = (n) => `<svg class="i" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const B = (attr, icon, title, extra = '') => `<button type="button" ${attr} title="${title}" aria-label="${title}"${extra}>${icon}</button>`;
const SEP = '<span class="sep"></span>';
/**
 * Barra estilo Evernote (la misma para notas y prerredactados). fields = «Campo a rellenar» en ＋ (solo prerredactados).
 * Fila principal (lo más usado, cabe en el móvil sin deslizar): ＋ Insertar · Estilo | B I U Resaltar | Viñetas Tareas | Más.
 * «Más» despliega en el móvil las filas de abajo (en el ordenador se ven siempre):
 *   Texto: tachado, código, color, tamaño · Párrafo: numerada, sangría −/+, alinear, cita · Otros: subíndice, superíndice, quitar formato.
 * Deshacer / rehacer van en la cabecera (como Evernote en el móvil).
 */
// v1.43.0: «Aa» → mayúsculas / minúsculas
const CASES = [['upper', 'MAYÚSCULAS'], ['lower', 'minúsculas'], ['sentence', 'Tipo oración'], ['title', 'Tipo Título']];
const SMALL_WORDS = new Set(['a', 'al', 'de', 'del', 'el', 'la', 'las', 'lo', 'los', 'y', 'e', 'o', 'u', 'en', 'con', 'por', 'para', 'sin', 'un', 'una', 'que', 'se', 'su', 'sus']);
/** before = texto que va delante de la selección (para saber si empieza frase en «Tipo oración») */
export function caseText(t, mode, before = '') {
  if (mode === 'upper') return t.toLocaleUpperCase('es');
  if (mode === 'lower') return t.toLocaleLowerCase('es');
  const lo = t.toLocaleLowerCase('es');
  if (mode === 'sentence') {
    let start = !before.trim() || /[.!?¡¿…:]\s*$|\n\s*$/.test(before);
    let out = '';
    for (const ch of lo) {
      if (start && /\p{L}/u.test(ch)) { out += ch.toLocaleUpperCase('es'); start = false; continue; }
      out += ch;
      if (/[.!?¡¿…\n]/.test(ch)) start = true;
    }
    return out;
  }
  if (mode === 'title') {
    let first = !before.trim();
    const midWord = /\p{L}$/u.test(before);
    let k = 0;
    return lo.replace(/\p{L}[\p{L}\p{M}'’]*/gu, (w, off) => {
      const glued = k++ === 0 && midWord && off === 0;
      const keep = glued || (!first && SMALL_WORDS.has(w));
      first = false;
      return keep ? w : w[0].toLocaleUpperCase('es') + w.slice(1);
    });
  }
  return t;
}

export function toolbarHtml({ fields = false, embed = false } = {}) {
  const X = 'class="tb-x"';
  const XSEP = '<span class="sep tb-x"></span><span class="tb-br" aria-hidden="true"></span>';
  return [
    B('data-act="insert" class="tb-plus"', ico('plus'), 'Insertar (imagen, tabla, enlace, índice…)'),
    B('data-act="style"', ico('heading'), 'Estilo: texto, títulos, cita, código'), SEP,
    B('data-cmd="bold"', ico('bold'), 'Negrita (Ctrl+B)'), B('data-cmd="italic"', ico('italic'), 'Cursiva (Ctrl+I)'),
    B('data-cmd="underline"', ico('underline'), 'Subrayado (Ctrl+U)'), B('data-act="highlight"', ico('highlighter'), 'Resaltar'), SEP,
    B('data-cmd="insertUnorderedList"', ico('list'), 'Lista con viñetas'), B('data-act="checklist"', ico('list-checks'), 'Lista de tareas (Ctrl+Mayús+X)'),
    B('data-act="more" class="tb-more" aria-expanded="false"', ico('ellipsis'), 'Más formato'),
    B('data-act="hidekb" class="tb-hidekb"', ico('keyboard-off'), 'Ocultar teclado'),
    // ---- Más (móvil: se despliega; ordenador: siempre a la vista) ----
    XSEP,
    B(`data-cmd="strikeThrough" ${X}`, ico('strikethrough'), 'Tachado'), B(`data-act="code" ${X}`, ico('code'), 'Código en línea'),
    B(`data-act="color" ${X}`, `${ico('baseline')}<span class="color-bar"></span>`, 'Color del texto'),
    B(`data-act="size" ${X}`, ico('a-arrow-up'), 'Tamaño de letra'),
    B(`data-act="case" ${X}`, '<span class="tb-aa" aria-hidden="true">Aa</span>', 'Mayúsculas y minúsculas'),
    XSEP,
    B(`data-cmd="insertOrderedList" ${X}`, ico('list-ordered'), 'Lista numerada'),
    B(`data-cmd="outdent" ${X}`, ico('indent-decrease'), 'Reducir sangría'), B(`data-cmd="indent" ${X}`, ico('indent-increase'), 'Aumentar sangría'),
    B(`data-act="align" ${X}`, ico('align-left'), 'Alinear'), B(`data-act="quote" ${X}`, ico('quote'), 'Cita'),
    XSEP,
    B(`data-cmd="subscript" ${X}`, ico('subscript'), 'Subíndice'), B(`data-cmd="superscript" ${X}`, ico('superscript'), 'Superíndice'),
    B(`data-act="clear" ${X}`, ico('remove-formatting'), 'Quitar formato'),
    fields ? B(`data-act="nocopy" ${X}`, ico('eye-off'), 'Nota (no se copia)') : '',
    // v2.10.0: fila de la selección (móvil): sustituye a la barra mientras hay texto seleccionado
    `<span class="tb-sel" role="group" aria-label="Texto seleccionado">${[
      fields ? `<button type="button" data-act="nocopy" class="tb-sel-nc">${ico('eye-off')}<span>No copiar</span></button>` : '',
      `<button type="button" data-act="linkto">${ico('link')}<span>Enlazar</span></button>`,
      embed ? `<button type="button" data-act="toembed">${ico('clipboard-list')}<span>Prerredactado</span></button>` : '',
      `<button type="button" data-cmd="bold" title="Negrita" aria-label="Negrita">${ico('bold')}</button>`,
      `<button type="button" data-act="highlight" title="Resaltar" aria-label="Resaltar">${ico('highlighter')}</button>`
    ].join('')}</span>`
  ].join('');
}

// ---------------- Editor ----------------
export function createEditor(opts) {
  // opts: { onChange(), onNoteLink(id), onImage(fileId), pickNote() → Promise<{id,title}>,
  //         uploadImages(files) → Promise<[{id,url}]>, resolveImage(id) → Promise<url>,
  //         noteExists(id) → bool, onCopy(text, btn), pickSnippet() → Promise<{html, text}|string>,
  //         pickDrug(query) → Promise<{id,name}> (Vademécum), onDrugLink(id, elemento) (ventanita del fármaco), drugExists(id) → bool,
//         drugIndex() → índice de nombres (druglinks.js) o null: marca los fármacos mencionados en lectura (v1.58.0),
  //         els: elementos propios (para tener varios editores: notas y prerredactados),
  //         markFields: resalta {campo} en lectura, tabs: el tabulador escribe una tabulación }
  const E = opts.els || {};
  const content = E.content || $('#content');
  const toolbar = E.toolbar || $('#toolbar');
  const tableTools = E.tableTools || $('#table-tools');
  const bubble = E.bubble || $('#link-bubble');
  const editorBox = E.box || $('#editor');
  const scroller = E.scroll || $('#ed-scroll');
  const fileInput = E.fileInput || $('#file-image');
  const sideToc = E.toc === undefined ? $('#toc') : E.toc;
  if (!toolbar.querySelector('[data-act=insert]')) toolbar.innerHTML = toolbarHtml({ fields: !!opts.fields, embed: !!opts.onEmbed }); // HTML fijo, sin datos
  function setExpanded(on) {
    toolbar.classList.toggle('expanded', on);
    const m = toolbar.querySelector('[data-act=more]');
    if (m) { m.setAttribute('aria-expanded', String(on)); m.querySelector('use')?.setAttribute('href', `#i-${on ? 'chevron-down' : 'ellipsis'}`); m.classList.toggle('on', on); }
  }
  try { setExpanded(localStorage.getItem('drfolio.tbMore') === '1'); } catch { /* */ }
  // Móvil: la barra se desliza; un difuminado en el borde indica que hay más botones
  const edges = () => {
    toolbar.classList.toggle('more-left', toolbar.scrollLeft > 4);
    toolbar.classList.toggle('more-right', toolbar.scrollLeft + toolbar.clientWidth < toolbar.scrollWidth - 4);
  };
  toolbar.addEventListener('scroll', edges, { passive: true });
  window.addEventListener('resize', edges);
  new ResizeObserver(edges).observe(toolbar);
  let savedRange = null;
  let readOnly = false;
  let lastColor = '#dc2626';

  const exec = (cmd, val = null) => document.execCommand(cmd, false, val);
  try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch { /* */ }

  // Siempre un párrafo al final, para poder escribir debajo de una tabla o imagen
  function ensureTrailingParagraph() {
    const last = content.lastElementChild;
    if (last && /^(TABLE|HR|PRE|BLOCKQUOTE|IMG|UL|OL)$/.test(last.tagName) && !readOnly) {
      content.append(el('p', {}, el('br')));
    }
  }
  const changed = () => { ensureTrailingParagraph(); opts.onChange(); updateToolbar(); };

  function inContent(node) { return node && (node === content || content.contains(node)); }
  function selNode() {
    const s = window.getSelection();
    if (!s.rangeCount) return null;
    const n = s.getRangeAt(0).startContainer;
    return inContent(n) ? (n.nodeType === 1 ? n : n.parentElement) : null;
  }
  const closestInContent = (sel) => { const n = selNode(); const c = n?.closest(sel); return inContent(c) ? c : null; };

  function saveRange() {
    const s = window.getSelection();
    if (s.rangeCount && inContent(s.getRangeAt(0).commonAncestorContainer)) savedRange = s.getRangeAt(0).cloneRange();
  }
  function restoreRange() {
    content.focus({ preventScroll: true });
    if (savedRange) {
      const s = window.getSelection();
      s.removeAllRanges(); s.addRange(savedRange);
    } else {
      // al final
      const r = document.createRange();
      r.selectNodeContents(content); r.collapse(false);
      const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
    }
  }

  // ---------- Barra de herramientas ----------
  toolbar.addEventListener('mousedown', (e) => {
    if (e.target.closest('button')) e.preventDefault(); // mantener la selección
  });
  toolbar.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b || readOnly) return;
    if (b.dataset.cmd) {
      content.focus({ preventScroll: true });
      exec(b.dataset.cmd);
      changed();
      return;
    }
    saveRange();
    await runAct(b.dataset.act, b);
  });

  const STYLES = [['p', 'Texto', 'pilcrow'], ['h1', 'Título 1', 'heading'], ['h2', 'Título 2', 'heading'], ['h3', 'Título 3', 'heading'],
    ['blockquote', 'Cita', 'quote'], ['pre', 'Bloque de código', 'code']];
  /** Menú anclado a un botón de la barra; cada opción recupera la selección antes de actuar */
  const barMenu = (b, items) => menu(b, items.filter(Boolean).map((it) => (it === '-' ? it : { ...it, onClick: () => it.run() })));
  async function runAct(act, b) {
    if (act === 'insert') {
      barMenu(b, [
        { icon: 'image', label: 'Imagen (galería o archivos)', run: () => runAct('image', b) },
        coarse() ? { icon: 'camera', label: 'Hacer una foto', run: () => runAct('camera', b) } : null,
        { icon: 'table', label: 'Tabla', run: () => runAct('table', b) },
        { icon: 'link', label: 'Enlace a…', run: () => linkMenu(b) },
        { icon: 'table-of-contents', label: 'Índice', run: () => runAct('tocblock', b) },
        { icon: 'clipboard-list', label: opts.onEmbed ? 'Prerredactado (pegar una copia)' : 'Prerredactado', run: () => runAct('snippet', b) },
        opts.onEmbed ? { icon: 'clipboard-list', label: 'Prerredactado incrustado (vinculado)…', run: () => runAct('toembed', b) } : null,
        opts.fields ? { icon: 'braces', label: 'Campo a rellenar {…}', run: () => runAct('field', b) } : null,
        opts.fields ? { icon: 'eye-off', label: inNoCopy() ? 'Quitar nota (sí se copia)' : 'Nota (no se copia)', run: () => runAct('nocopy', b) } : null,
        '-',
        { icon: 'calendar-clock', label: 'Fecha', run: () => insertDate(false) },
        { icon: 'calendar-clock', label: 'Fecha y hora', run: () => insertDate(true) },
        { icon: 'minus', label: 'Línea separadora', run: () => { restoreRange(); exec('insertHorizontalRule'); changed(); } },
        ...(opts.insertExtra?.(b) || []) // v2.17.0: p. ej. «Bloque de la ficha de ataque» en las actuaciones rápidas
      ]);
      return;
    }
    if (act === 'nocopy') { toggleNoCopy(); return; }
    if (act === 'linkto') { linkMenu(b); return; }
    if (act === 'toembed') { restoreRange(); const sl = getSelection(); embedFrom(sl.rangeCount ? sl.getRangeAt(0) : null); return; }
    if (act === 'style') {
      const cur = closestInContent('h1,h2,h3,blockquote,pre')?.tagName.toLowerCase() || 'p';
      barMenu(b, STYLES.map(([tag, label, icn]) => ({ icon: tag === cur ? 'check' : icn, label, run: () => { restoreRange(); exec('formatBlock', `<${tag}>`); changed(); } })));
      return;
    }
    if (act === 'quote') {
      restoreRange();
      exec('formatBlock', closestInContent('blockquote') ? '<p>' : '<blockquote>');
      changed();
      return;
    }
    if (act === 'more') {
      // Móvil: muestra / oculta las filas de «Más» (se recuerda en el dispositivo)
      setExpanded(!toolbar.classList.contains('expanded'));
      try { localStorage.setItem('drfolio.tbMore', toolbar.classList.contains('expanded') ? '1' : '0'); } catch { /* */ }
      restoreRange();
      return;
    }
    if (act === 'hidekb') {
      content.blur();
      window.getSelection()?.removeAllRanges();
      return;
    }
    if (act === 'highlight') {
      const c = await colorPicker('Resaltar', ['#fde68a', '#bbf7d0', '#fecdd3', '#bae6fd', '#e9d5ff', ''], 'highlight');
      if (c === undefined) return;
      restoreRange(); exec('styleWithCSS', true);
      exec('hiliteColor', c || 'transparent');
      exec('styleWithCSS', false); changed();
    } else if (act === 'color') {
      const c = await colorPicker('Color del texto', ['#dc2626', '#ea580c', '#16a34a', '#2563eb', '#7c3aed', '#db2777', ''], 'text');
      if (c === undefined) return;
      restoreRange(); exec('styleWithCSS', true);
      if (c) { exec('foreColor', c); lastColor = c; b.querySelector('.color-bar').style.background = lastColor; } else exec('removeFormat');
      exec('styleWithCSS', false); changed();
    } else if (act === 'checklist') {
      restoreRange(); toggleChecklist(); changed();
    } else if (act === 'table') {
      await insertTable();
    } else if (act === 'image') {
      fileInput.click();
    } else if (act === 'camera') {
      // v2.8.0: cámara directa (móvil). El selector se abre en el mismo toque
      const inp = el('input', { type: 'file', accept: 'image/*', capture: 'environment', hidden: true });
      inp.addEventListener('change', async () => { const fs = [...inp.files]; inp.remove(); if (fs.length) { restoreRange(); await insertImages(fs); } });
      document.body.append(inp);
      inp.click();
    } else if (act === 'link') {
      await insertLink();
    } else if (act === 'notelink') {
      await insertNoteLink();
    } else if (act === 'druglink') {
      await insertDrugLink();
    } else if (act === 'snippet') {
      await insertSnippet();
    } else if (act === 'tocblock') {
      restoreRange();
      insertTocBlock();
    } else if (act === 'align') {
      menu(b, [['left', 'Izquierda', 'justifyLeft'], ['center', 'Centrado', 'justifyCenter'], ['right', 'Derecha', 'justifyRight']]
        .map(([k, label, cmd]) => ({ icon: `align-${k}`, label, onClick: () => { restoreRange(); exec(cmd); changed(); } })));
    } else if (act === 'size') {
      menu(b, FONT_SIZES.map((f) => ({ icon: 'a-arrow-up', label: f.label, onClick: () => { restoreRange(); setFontSize(f.v); changed(); } })));
    } else if (act === 'case') {
      // v1.43.0: MAYÚSCULAS · minúsculas · Tipo oración · Tipo Título (sobre la selección; se deshace con Deshacer)
      menu(b, CASES.map(([k, label]) => ({ label, onClick: () => changeCase(k) })));
    } else if (act === 'code') {
      restoreRange();
      const sel = window.getSelection();
      const t = sel.rangeCount ? sel.toString() : '';
      const inCode = closestInContent('code');
      if (inCode) unwrap(inCode);
      else exec('insertHTML', `<code>${escapeHtml(t || 'código')}</code>&nbsp;`);
      changed();
    } else if (act === 'clear') {
      restoreRange();
      exec('removeFormat');
      changed();
    } else if (act === 'field') {
      await insertField();
    }
  }
  /** Cambia mayúsculas/minúsculas de la selección conservando el formato. Una sola operación de edición
   *  (insertText si está dentro de un texto; insertHTML del fragmento si abarca varios), así «Deshacer» la revierte. */
  let caseSteps = null, caseRedo = null;
  function changeCase(mode) {
    restoreRange();
    const sel = window.getSelection();
    if (!sel.rangeCount || sel.isCollapsed || !content.contains(sel.getRangeAt(0).commonAncestorContainer)) { toast('Selecciona el texto primero'); return; }
    const range = sel.getRangeAt(0);
    const sc = range.startContainer;
    if (sc === range.endContainer && sc.nodeType === 3) {
      const t = sc.data.slice(range.startOffset, range.endOffset);
      const before = sc.data.slice(0, range.startOffset);
      const out = caseText(t, mode, before);
      if (out === t) return;
      const off = range.startOffset;
      exec('insertText', out);
      // vuelve a seleccionar lo cambiado (para aplicar otro tipo seguido)
      try {
        const s2 = window.getSelection(), n = s2.anchorNode;
        if (n && n.nodeType === 3 && s2.anchorOffset >= out.length) {
          const r = document.createRange(); r.setStart(n, s2.anchorOffset - out.length); r.setEnd(n, s2.anchorOffset);
          s2.removeAllRanges(); s2.addRange(r); saveRange();
        } else if (n === sc) { const r = document.createRange(); r.setStart(sc, off); r.setEnd(sc, off + out.length); s2.removeAllRanges(); s2.addRange(r); saveRange(); }
      } catch { /* */ }
      changed();
      return;
    }
    // Varios nodos: se cambia texto a texto (de atrás adelante) con insertText, así no se mezclan párrafos ni títulos.
    // Son varios pasos de edición: «Deshacer» de la barra los revierte juntos (caseSteps).
    const parts = [];
    const w = document.createTreeWalker(range.commonAncestorContainer.nodeType === 3 ? range.commonAncestorContainer.parentNode : range.commonAncestorContainer, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) {
      const n = w.currentNode;
      if (!range.intersectsNode(n) || n.parentElement?.closest('.sec-copy, .note-toc')) continue;
      const st = n === range.startContainer ? range.startOffset : 0, en = n === range.endContainer ? range.endOffset : n.data.length;
      if (en > st) parts.push({ n, st, en, t: n.data.slice(st, en) });
    }
    if (!parts.length) return;
    const joined = parts.map((x) => x.t).join('');
    const out = caseText(joined, mode, sc.nodeType === 3 ? sc.data.slice(0, range.startOffset) : '');
    if (out === joined) return;
    let i = 0;
    for (const x of parts) {
      x.o = out.length === joined.length ? out.slice(i, i + x.t.length) : caseText(x.t, mode, i ? 'x' : '');
      i += x.t.length;
    }
    const sel2 = window.getSelection();
    let steps = 0;
    for (const x of parts.slice().reverse()) {
      if (x.o === x.t) continue;
      const r = document.createRange(); r.setStart(x.n, x.st); r.setEnd(x.n, x.en);
      sel2.removeAllRanges(); sel2.addRange(r);
      exec('insertText', x.o); steps++;
    }
    try {
      const f = parts[0], l = parts[parts.length - 1];
      if (f.n.isConnected && l.n.isConnected) { const r = document.createRange(); r.setStart(f.n, f.st); r.setEnd(l.n, Math.min(l.en, l.n.data.length)); sel2.removeAllRanges(); sel2.addRange(r); saveRange(); }
    } catch { /* */ }
    caseSteps = steps > 1 ? { n: steps, html: content.innerHTML } : null;
    changed();
  }
  function insertDate(withTime) {
    const d = new Date();
    const day = d.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' });
    const time = d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
    restoreRange();
    exec('insertText', withTime ? `${day} ${time}` : day);
    changed();
  }

  fileInput.addEventListener('change', async (e) => {
    const files = [...e.target.files];
    e.target.value = '';
    if (files.length) { restoreRange(); await insertImages(files); }
  });

  function updateToolbar() {
    if (readOnly) return;
    for (const b of $$('[data-cmd]', toolbar)) {
      const c = b.dataset.cmd;
      if (['bold', 'italic', 'underline', 'strikeThrough', 'insertUnorderedList', 'insertOrderedList', 'subscript', 'superscript'].includes(c)) {
        let on = false;
        try { on = document.queryCommandState(c); } catch { /* */ }
        b.classList.toggle('on', on && !!selNode());
      }
    }
    toolbar.querySelector('[data-act=style]')?.classList.toggle('on', !!closestInContent('h1,h2,h3,pre'));
    toolbar.querySelector('[data-act=quote]')?.classList.toggle('on', !!closestInContent('blockquote'));
    toolbar.querySelector('[data-act=checklist]').classList.toggle('on', !!closestInContent('ul.checklist'));
    toolbar.querySelector('[data-act=code]')?.classList.toggle('on', !!closestInContent('code'));
    const blkAlign = closestInContent('p,div,h1,h2,h3,h4,li,blockquote,td,th');
    const al = blkAlign ? getComputedStyle(blkAlign).textAlign : 'left';
    const ab = toolbar.querySelector('[data-act=align] use');
    if (ab) ab.setAttribute('href', `#i-align-${al === 'center' ? 'center' : al === 'right' || al === 'end' ? 'right' : 'left'}`);
    updateTableTools();
  }
  document.addEventListener('selectionchange', () => {
    if (readOnly && opts.fields) { readSelCheck(); return; }
    if (document.activeElement === content) { updateToolbar(); saveRange(); selCheck(); }
    else if (toolbar.classList.contains('sel-mode') && !toolbar.contains(document.activeElement)) setSelMode(false);
  });

  // ---------- Listas de tareas ----------
  function toggleChecklist() {
    let ul = closestInContent('li')?.parentElement;
    if (ul?.matches('ul.checklist')) {
      ul.classList.remove('checklist');
      [...ul.children].forEach((li) => li.removeAttribute('data-checked'));
      return;
    }
    if (!ul || ul.tagName !== 'UL') {
      exec('insertUnorderedList');
      ul = closestInContent('li')?.parentElement;
    }
    if (ul && ul.tagName === 'UL') {
      ul.classList.add('checklist');
      [...ul.children].forEach((li) => { if (!li.dataset.checked) li.dataset.checked = 'false'; });
    }
  }

  // ---------- Tablas ----------
  async function insertTable() {
    const rows = el('input', { type: 'number', value: '3', min: '1', max: '50' });
    const cols = el('input', { type: 'number', value: '3', min: '1', max: '12' });
    const head = el('input', { type: 'checkbox', checked: true });
    const ok = await modal({
      title: 'Insertar tabla',
      body: [el('label', {}, 'Filas', rows), el('label', {}, 'Columnas', cols),
        el('label', { style: { flexDirection: 'row', alignItems: 'center', gap: '8px' } }, head, 'Primera fila como encabezado')],
      actions: [{ label: 'Cancelar' }, { label: 'Insertar', primary: true, value: true }]
    });
    if (!ok) return;
    const r = Math.max(1, Math.min(50, +rows.value || 3));
    const c = Math.max(1, Math.min(12, +cols.value || 3));
    let html = '<table><tbody>';
    for (let i = 0; i < r; i++) {
      html += '<tr>';
      for (let j = 0; j < c; j++) html += (i === 0 && head.checked) ? '<th><br></th>' : '<td><br></td>';
      html += '</tr>';
    }
    html += '</tbody></table><p><br></p>';
    restoreRange();
    exec('insertHTML', html);
    changed();
  }

  function updateTableTools() {
    const cell = closestInContent('td,th');
    if (!cell || readOnly) { tableTools.classList.add('hidden'); return; }
    const table = cell.closest('table');
    const tr = table.getBoundingClientRect();
    const br = editorBox.getBoundingClientRect();
    tableTools.classList.remove('hidden');
    const top = tr.top - br.top - tableTools.offsetHeight - 6;
    tableTools.style.top = `${Math.max(4, top < 50 ? tr.bottom - br.top + 6 : top)}px`;
    tableTools.style.left = `${Math.max(8, Math.min(tr.left - br.left, br.width - tableTools.offsetWidth - 8))}px`;
  }
  tableTools.addEventListener('mousedown', (e) => e.preventDefault());
  tableTools.addEventListener('click', (e) => {
    const t = e.target.closest('button')?.dataset.t;
    const cell = closestInContent('td,th');
    if (!t || !cell) return;
    const row = cell.parentElement;
    const table = cell.closest('table');
    const idx = [...row.children].indexOf(cell);
    if (t === 'row-add') {
      const nr = document.createElement('tr');
      for (let i = 0; i < row.children.length; i++) nr.append(el('td', {}, el('br')));
      row.after(nr);
    } else if (t === 'col-add') {
      for (const r of table.rows) {
        const ref = r.children[Math.min(idx, r.children.length - 1)];
        const nc = el(ref?.tagName === 'TH' ? 'th' : 'td', {}, el('br'));
        if (ref) ref.after(nc); else r.append(nc);
      }
    } else if (t === 'row-del') {
      row.remove();
      if (!table.rows.length) table.remove();
    } else if (t === 'col-del') {
      for (const r of [...table.rows]) r.children[idx]?.remove();
      if (!table.rows[0]?.children.length) table.remove();
    } else if (t === 'table-del') {
      table.remove();
    }
    tableTools.classList.add('hidden');
    changed();
  });

  // ---------- Tamaño de letra ----------
  // execCommand('fontSize') crea <font size=7> o un span con «xxx-large»: se cambian por el tamaño elegido (o nada)
  function setFontSize(v) {
    exec('styleWithCSS', false);
    exec('fontSize', '7');
    for (const n of $$('font[size="7"], span[style*="xxx-large"], span[style*="-webkit-xxx-large"]', content)) {
      const span = el('span', v ? { style: { fontSize: v } } : {});
      span.append(...n.childNodes);
      if (v) n.replaceWith(span); else n.replaceWith(...span.childNodes);
    }
    if (!v) $$('span[style*="font-size"]', content).forEach((n) => { if (window.getSelection().containsNode(n, true)) { n.style.fontSize = ''; if (!n.getAttribute('style')) unwrap(n); } });
  }

  // ---------- Campos (prerredactados) ----------
  async function insertField() {
    const name = el('input', { type: 'text', placeholder: 'p. ej. edad', maxlength: 40, autocomplete: 'off' });
    const opts2 = el('input', { type: 'text', placeholder: 'Opcional: derecho, izquierdo', maxlength: 300, autocomplete: 'off' });
    const ok = await modal({
      title: 'Insertar campo a rellenar',
      body: [el('label', {}, 'Nombre del campo', name), el('label', {}, 'Opciones para elegir (separadas por comas)', opts2),
        el('p', { class: 'muted small' }, 'Al copiar se te pedirá el valor. Con opciones, se elige de una lista.')],
      actions: [{ label: 'Cancelar' }, { label: 'Insertar', primary: true, value: true }],
      onOpen: () => setTimeout(() => name.focus(), 50)
    });
    const n = name.value.replace(/[{}:|\n]/g, '').trim();
    if (!ok || !n) return;
    const o = opts2.value.split(/[,|]/).map((x) => x.replace(/[{}\n]/g, '').trim()).filter(Boolean);
    restoreRange();
    exec('insertText', o.length ? `{${n}:${o.join('|')}}` : `{${n}}`);
    changed();
  }

  // ---------- Enlaces ----------
  async function insertLink() {
    const sel = window.getSelection();
    const hasText = savedRange && !savedRange.collapsed;
    const url = await prompt('Enlace web', 'https://', { placeholder: 'https://… o DOI (10.xxxx/…)' });
    if (!url) return;
    let href = url.trim();
    if (/^10\.\d{4,}\//.test(href)) href = `https://doi.org/${href}`;
    if (!/^(https?:|mailto:|tel:)/i.test(href)) href = `https://${href}`;
    restoreRange();
    if (hasText) exec('createLink', href);
    else exec('insertHTML', `<a href="${escapeAttr(href)}">${escapeHtml(url)}</a>&nbsp;`);
    void sel;
    changed();
  }
  async function insertNoteLink() {
    const target = await opts.pickNote();
    if (!target) return;
    restoreRange();
    const title = target.title || 'Sin título';
    exec('insertHTML', `<a href="#nota/${escapeAttr(target.id)}" data-note="${escapeAttr(target.id)}" class="note-link">${escapeHtml(title)}</a>&nbsp;`);
    changed();
  }

  /** Enlace a la ficha de un fármaco del Vademécum (como los enlaces entre notas) */
  // v1.58.0: con texto seleccionado, ese texto pasa a ser el enlace (y se busca por él)
  async function insertDrugLink(range = savedRange) {
    if (!opts.pickDrug) return;
    const r = range && !range.collapsed && inContent(range.commonAncestorContainer) ? range.cloneRange() : null;
    const selText = r ? r.toString().replace(/\s+/g, ' ').trim() : '';
    const target = await opts.pickDrug(selText.slice(0, 60));
    if (!target) return;
    if (r) savedRange = r;
    restoreRange();
    const attrs = `href="#farmaco/${escapeAttr(target.id)}" data-drug="${escapeAttr(target.id)}" class="drug-link"`;
    if (selText) exec('insertHTML', `<a ${attrs}>${escapeHtml(selText)}</a>`);
    else exec('insertHTML', `<a ${attrs}>${escapeHtml(target.name || 'Fármaco')}</a>&nbsp;`);
    $$('a.drug-link[style]', content).forEach((x) => x.removeAttribute('style'));
    changed();
  }
  // ---------- v2.10.0: «Enlazar» único (fármaco, escala, apunte, prerredactado, documento, web) ----------
  const linkKinds = () => ['drug', 'scale', 'note', 'snip', 'doc'].filter((k) =>
    (k === 'drug' ? !!opts.pickDrug : k === 'note' ? !!(opts.pickLink || opts.pickNote) : !!opts.pickLink));
  /** Menú «Enlazar a…». Con texto seleccionado, ese texto pasa a ser el enlace y el buscador empieza por él */
  function linkMenu(anchor, range = savedRange) {
    const r = range && !range.collapsed && inContent(range.commonAncestorContainer) ? range.cloneRange() : null;
    menu(anchor, [
      ...linkKinds().map((k) => ({ icon: LINK_KINDS[k].icon, label: LINK_KINDS[k].label, onClick: () => insertKindLink(k, r) })),
      { icon: 'globe', label: 'Página web', onClick: () => { if (r) savedRange = r; insertLink(); } }
    ]);
  }
  async function insertKindLink(kind, r = null) {
    if (kind === 'drug') { await insertDrugLink(r || savedRange); return; }
    const selText = r ? r.toString().replace(/\s+/g, ' ').trim() : '';
    const q = selText.slice(0, 60);
    const target = opts.pickLink ? await opts.pickLink(kind, q) : kind === 'note' ? await opts.pickNote() : null;
    if (!target) return;
    if (r) savedRange = r;
    restoreRange();
    const K = LINK_KINDS[kind];
    const attrs = `href="${escapeAttr(K.href(target.id))}" data-${K.attr}="${escapeAttr(target.id)}" class="${K.cls}"`;
    if (selText) exec('insertHTML', `<a ${attrs}>${escapeHtml(selText)}</a>`);
    else exec('insertHTML', `<a ${attrs}>${escapeHtml(target.title || K.label)}</a>&nbsp;`);
    $$(`a.${K.cls}[style]`, content).forEach((x) => x.removeAttribute('style')); // Chrome copia el estilo de alrededor
    changed();
  }

  // Al seleccionar texto (editando): móvil → fila de la selección en la barra de abajo (no tapa el menú Copiar/Pegar
  // del sistema); ordenador → burbuja encima de la selección
  const mobileBar = () => matchMedia('(max-width: 639px), (max-height: 520px) and (orientation: landscape) and (max-width: 1099px)').matches;
  let selBubble = null;
  const selCheck = (() => { let t; return () => { clearTimeout(t); t = setTimeout(checkSelBubble, 200); }; })();
  function setSelMode(on) {
    if (toolbar.classList.contains('sel-mode') === on) return;
    toolbar.classList.toggle('sel-mode', on);
  }
  function checkSelBubble() {
    if (readOnly) { setSelMode(false); return; }
    const s = window.getSelection();
    const r = s.rangeCount ? s.getRangeAt(0) : null;
    const txt = r && !r.collapsed && inContent(r.commonAncestorContainer) ? r.toString().trim() : '';
    if (!txt) {
      setSelMode(false);
      if (selBubble) { selBubble = null; hideBubble(); }
      return;
    }
    const on = inNoCopy(r);
    if (mobileBar()) {
      if (selBubble) { selBubble = null; hideBubble(); }
      const nc = toolbar.querySelector('.tb-sel-nc');
      if (nc) { nc.querySelector('span').textContent = on ? 'Sí copiar' : 'No copiar'; nc.querySelector('use')?.setAttribute('href', on ? '#i-eye' : '#i-eye-off'); }
      setSelMode(true);
      return;
    }
    selBubble = r.cloneRange();
    const rng = selBubble;
    showBubble({ getBoundingClientRect: () => rng.getBoundingClientRect() }, [
      opts.fields ? { label: on ? 'Sí copiar' : 'No copiar', icon: on ? 'eye' : 'eye-off', onClick: () => toggleNoCopy(rng) } : null,
      { label: 'Enlazar', icon: 'link', keep: true, onClick: (btn) => linkMenu(btn, rng) },
      opts.onEmbed ? { label: 'Prerredactado', icon: 'clipboard-list', onClick: () => embedFrom(rng) } : null
    ].filter(Boolean), { above: true });
    bubble.classList.add('sel-bubble');
  }

  // ---------- v2.20.0: prerredactados incrustados (bloque <div class="snip-embed" data-snip="ID">, se guarda vacío) ----------
  /** Lo seleccionado se convierte en prerredactado (o, sin selección, se elige uno que ya existe): lo decide opts.onEmbed */
  function embedFrom(r) {
    if (readOnly || !opts.onEmbed) return;
    if (!r || r.collapsed || !inContent(r.commonAncestorContainer) || !r.toString().trim()) { opts.onEmbed(null); return; }
    const box = document.createElement('div');
    box.append(r.cloneContents());
    box.querySelectorAll('.sec-copy, .note-toc, .img-cap, .se-ui, .snip-embed').forEach((n) => n.remove());
    box.querySelectorAll('span.drug-auto, span.scale-auto, span.fld').forEach((sp) => sp.replaceWith(...sp.childNodes));
    const html = sanitize(box.innerHTML);
    opts.onEmbed({ html, text: nodesToPlain(box.childNodes).trim(), range: r.cloneRange(), section: sectionTitleAt(r.startContainer) });
  }
  /** Título (H1–H3) de la sección donde está un nodo */
  function sectionTitleAt(node) {
    let top = elOf(node);
    while (top && top !== content && top.parentElement !== content) top = top.parentElement;
    if (!top || top === content) return '';
    for (let e = /^H[1-3]$/.test(top.tagName) ? top : top.previousElementSibling; e; e = e.previousElementSibling) if (/^H[1-3]$/.test(e.tagName)) return hText(e);
    return '';
  }
  function refreshEmbeds() {
    const boxes = $$('.snip-embed', content);
    if (!boxes.length) return;
    for (const b of boxes) { b.contentEditable = 'false'; opts.renderEmbed?.(b, { readOnly }); }
    api.resolveImages();
  }

  // ---------- v2.13.0: leyendo, copiar solo lo seleccionado (sin las notas y pidiendo los campos) ----------
  function readSel() {
    const s = window.getSelection();
    const r = s.rangeCount ? s.getRangeAt(0) : null;
    if (!r || r.collapsed || !inContent(r.commonAncestorContainer)) return null;
    return r.toString().trim() ? r : null;
  }
  /** Texto para pegar de la selección: como «Copiar», sin las notas «no se copia» */
  function selText(r) {
    if (elOf(r.commonAncestorContainer)?.closest('.nocopy')) return '';
    const box = document.createElement('div');
    box.append(r.cloneContents());
    box.querySelectorAll('.sec-copy, .note-toc, .img-cap').forEach((n) => n.remove());
    return nodesToPlain(box.childNodes).trim();
  }
  const readSelCheck = (() => { let t; return () => { clearTimeout(t); t = setTimeout(() => {
    if (!readOnly) return;
    const r = readSel();
    if (!r) { if (bubble.classList.contains('rsel')) { bubble.classList.remove('rsel'); hideBubble(); } return; }
    const rng = r.cloneRange();
    showBubble({ getBoundingClientRect: () => rng.getBoundingClientRect() }, [
      { label: 'Copiar selección', icon: 'copy', onClick: (btn) => {
        const txt = selText(rng);
        if (!txt) { toast('Lo seleccionado no se copia (es una nota)'); return; }
        opts.onCopy?.(txt, btn);
      } }
    ]);
    bubble.classList.add('sel-bubble', 'rsel');
  }, 250); }; })();
  // «Copiar» del propio teléfono o Ctrl+C leyendo: también sin las notas
  content.addEventListener('copy', (e) => {
    if (!readOnly || !opts.fields) return;
    const r = readSel();
    if (!r || !e.clipboardData) return;
    e.preventDefault();
    e.clipboardData.setData('text/plain', selText(r));
  });
  // Ctrl/Cmd+Z también deshace «No copiar»
  content.addEventListener('keydown', (e) => {
    if (readOnly || !(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z') return;
    const redo = e.shiftKey;
    const top = redo ? ncHist.redo.at(-1) : ncHist.undo.at(-1);
    if (!top || (redo ? top.before : top.after) !== content.innerHTML) return;
    e.preventDefault();
    if (redo) api.redo(); else api.undo();
  });

  // ---------- v2.9.0: «Nota (no se copia)» en prerredactados ----------
  const topOf = (n) => { while (n && n.parentNode !== content) n = n.parentNode; return n; };
  const elOf = (n) => (n?.nodeType === 1 ? n : n?.parentElement);
  /** Textos (no vacíos) que toca la selección */
  function textsIn(r) {
    const root = r.commonAncestorContainer;
    if (root.nodeType === 3) return root.data.trim() ? [root] : [];
    const out = [];
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let t = w.nextNode(); t; t = w.nextNode()) {
      if (!t.data.trim() || !r.intersectsNode(t)) continue;
      if (t === r.startContainer && r.startOffset >= t.length) continue;
      if (t === r.endContainer && r.endOffset === 0) continue;
      out.push(t);
    }
    return out;
  }
  /** v2.13.0: ¿lo seleccionado ya es nota? (todo el texto elegido, no solo donde empieza) */
  function inNoCopy(r = null) {
    const rng = r || (window.getSelection().rangeCount ? window.getSelection().getRangeAt(0) : null);
    if (!rng || !inContent(rng.commonAncestorContainer)) return false;
    if (rng.collapsed) return !!elOf(rng.startContainer)?.closest('.nocopy');
    const ts = textsIn(rng);
    return ts.length > 0 && ts.every((t) => t.parentElement.closest('.nocopy'));
  }
  /** Quita la marca solo de lo seleccionado (parte los trozos que sobresalen) */
  function unmarkRange(r) {
    const cut = (sp, atStart) => {
      const part = document.createRange();
      if (atStart) { part.setStart(sp, 0); part.setEnd(r.startContainer, r.startOffset); }
      else { part.setStart(r.endContainer, r.endOffset); part.setEnd(sp, sp.childNodes.length); }
      const f = part.extractContents();
      if (!f.textContent) return;
      const n = document.createElement('span'); n.className = 'nocopy'; n.append(f);
      if (atStart) sp.before(n); else sp.after(n);
    };
    const s0 = elOf(r.startContainer)?.closest('span.nocopy');
    if (s0 && inContent(s0)) cut(s0, true);
    const s1 = elOf(r.endContainer)?.closest('span.nocopy');
    if (s1 && inContent(s1)) cut(s1, false);
    $$('span.nocopy', content).filter((sp) => r.intersectsNode(sp)).forEach((sp) => sp.replaceWith(...sp.childNodes));
    $$('span.nocopy', content).filter((sp) => !sp.textContent).forEach((sp) => sp.remove());
    content.normalize();
  }
  /** Marca o desmarca: selección dentro de un párrafo = ese trozo; cursor = el párrafo (o la sección si es un título); varios párrafos = todos */
  // v2.13.0: estos cambios no pasan por el «Deshacer» del navegador: se guardan aquí (antes/después)
  const ncHist = { undo: [], redo: [] };
  function toggleNoCopy(r0 = null) {
    if (readOnly) return;
    const before = content.innerHTML;
    doToggleNoCopy(r0);
    const after = content.innerHTML;
    if (after !== before) { ncHist.undo.push({ before, after }); if (ncHist.undo.length > 30) ncHist.undo.shift(); ncHist.redo = []; }
  }
  function ncRestore(html) {
    content.innerHTML = html;
    const s = window.getSelection(); s.removeAllRanges();
    setSelMode(false); hideBubble(); changed();
  }
  function doToggleNoCopy(r0 = null) {
    let r = r0;
    if (!r) { restoreRange(); const s = window.getSelection(); r = s.rangeCount ? s.getRangeAt(0) : null; }
    if (!r || !inContent(r.commonAncestorContainer)) { toast('Pon el cursor en el texto que no quieres copiar'); return; }
    const sp = elOf(r.startContainer)?.closest('span.nocopy');
    if (r.collapsed && sp && inContent(sp)) { // cursor en un trozo: quitar la marca de ese trozo
      const p = sp.parentNode; sp.replaceWith(...sp.childNodes); p.normalize(); changed(); toast('Se copiará'); return;
    }
    // Selección que ya es nota (trozos, no párrafos enteros marcados): se quita solo de lo elegido
    if (!r.collapsed && inNoCopy(r) && !textsIn(r).some((t) => t.parentElement.closest('.nocopy:not(span)'))) {
      unmarkRange(r);
      window.getSelection().removeAllRanges();
      changed(); toast('Se copiará'); return;
    }
    const blk = elOf(r.startContainer)?.closest('.nocopy');
    let a = topOf(r.startContainer); let b = topOf(r.endContainer);
    if (a && a.nodeType !== 1) { const p = el('p'); a.replaceWith(p); p.append(a); a = p; if (b === p.firstChild) b = p; }
    if (!a) return;
    const part0 = !r.collapsed && a === b && !/^(H[1-3]|TABLE|UL|OL|PRE|HR)$/.test(a.tagName)
      && r.toString().trim() && r.toString().trim() !== a.textContent.trim();
    // v2.13.0: párrafo entero marcado y se elige solo una parte → «Sí copiar» solo para esa parte
    if (part0 && blk === a) {
      const off = (c, o) => { const q = document.createRange(); q.setStart(a, 0); q.setEnd(c, o); return q.toString().length; };
      const st = off(r.startContainer, r.startOffset), en = off(r.endContainer, r.endOffset);
      a.classList.remove('nocopy'); if (!a.classList.length) a.removeAttribute('class');
      const sp = document.createElement('span'); sp.className = 'nocopy'; sp.append(...a.childNodes); a.append(sp);
      const at = (n) => { const w = document.createTreeWalker(a, NodeFilter.SHOW_TEXT); let k = 0;
        for (let t = w.nextNode(); t; t = w.nextNode()) { if (k + t.length >= n) return [t, n - k]; k += t.length; } return [a, a.childNodes.length]; };
      const nr = document.createRange(); nr.setStart(...at(st)); nr.setEnd(...at(en));
      unmarkRange(nr); window.getSelection().removeAllRanges();
      changed(); toast('Se copiará'); return;
    }
    const partial = part0 && !blk;
    if (partial) {
      const span = document.createElement('span');
      span.className = 'nocopy';
      span.append(r.extractContents());
      span.querySelectorAll('span.nocopy').forEach((x) => x.replaceWith(...x.childNodes));
      r.insertNode(span);
      const s = window.getSelection(); s.removeAllRanges();
      changed(); toast('No se copiará'); return;
    }
    let blocks = [];
    for (let n = a; n; n = n.nextElementSibling) { blocks.push(n); if (n === b) break; }
    if (blocks.length === 1 && /^H[1-3]$/.test(a.tagName)) blocks = [a, ...sectionNodes(a)];
    blocks = blocks.filter((n) => n.nodeType === 1 && !n.matches('.note-toc'));
    if (!blocks.length) return;
    const on = !blocks.every((n) => n.classList.contains('nocopy'));
    for (const n of blocks) {
      n.classList.toggle('nocopy', on);
      if (!n.classList.length) n.removeAttribute('class');
      if (on) n.querySelectorAll('span.nocopy').forEach((x) => x.replaceWith(...x.childNodes));
    }
    changed();
    toast(on ? (blocks.length > 1 ? `No se copiarán (${blocks.length} párrafos)` : 'No se copiará') : 'Se copiará');
  }

  async function insertSnippet() {
    if (!opts.pickSnippet) return;
    const res = await opts.pickSnippet();
    if (!res) return;
    restoreRange();
    if (typeof res === 'object' && res.html) {
      // Con su formato: sin índice propio ni secciones plegadas; las imágenes se cargan después
      const doc = new DOMParser().parseFromString(sanitize(res.html), 'text/html');
      doc.querySelectorAll('.note-toc').forEach((n) => n.remove());
      doc.querySelectorAll('[data-collapsed]').forEach((n) => n.removeAttribute('data-collapsed'));
      exec('insertHTML', doc.body.innerHTML);
      api.resolveImages();
      api.markLinks();
    } else {
      const text = typeof res === 'object' ? res.text : res;
      if (!text) return;
      exec('insertHTML', text.split(/\r?\n/).map((l) => escapeHtml(l)).join('<br>'));
    }
    changed();
  }

  // ---------- Burbuja (enlaces e imágenes) ----------
  function showBubble(target, buttons, { above = false } = {}) {
    bubble.classList.remove('sel-bubble');
    bubble.replaceChildren(...buttons.map((b) => el('button', {
      type: 'button', class: b.danger ? 'danger' : '',
      onmousedown: (e) => e.preventDefault(),
      onclick: (e) => { const btn = e.currentTarget; if (b.keep) { b.onClick(btn); return; } selBubble = null; hideBubble(); b.onClick(btn); }
    }, b.icon ? icon(b.icon) : null, b.icon ? ' ' : '', b.label)));
    bubble.classList.remove('hidden');
    const r = target.getBoundingClientRect();
    const br = editorBox.getBoundingClientRect();
    const up = above && r.top - br.top > bubble.offsetHeight + 12;
    bubble.style.top = `${up ? r.top - br.top - bubble.offsetHeight - 8 : r.bottom - br.top + 6}px`;
    bubble.style.left = `${Math.max(8, Math.min(r.left - br.left, br.width - bubble.offsetWidth - 8))}px`;
  }
  function hideBubble() {
    bubble.classList.add('hidden');
    $$('img.selected', content).forEach((i) => i.classList.remove('selected'));
  }
  scroller.addEventListener('scroll', () => { hideBubble(); tableTools.classList.add('hidden'); }, { passive: true });

  content.addEventListener('click', (e) => {
    hideBubble();
    // v1.58.0: fármaco reconocido en el texto (solo lectura) → ventanita del fármaco
    const auto = e.target.closest('span.drug-auto');
    if (auto && inContent(auto)) { e.preventDefault(); opts.onDrugLink?.(auto.dataset.autoDrug, auto); return; }
    const autoSc = e.target.closest('span.scale-auto');
    if (autoSc && inContent(autoSc)) { e.preventDefault(); opts.onLink?.('scale', autoSc.dataset.autoScale, autoSc); return; }
    // Modo lectura: «📋 Copiar sección»
    const cp = e.target.closest('.sec-copy');
    if (cp && inContent(cp)) {
      e.preventDefault(); e.stopPropagation();
      const h = cp.closest('h1,h2,h3');
      if (h) opts.onCopy?.(sectionText(h), cp);
      return;
    }
    // Índice insertado en la nota
    const tocLink = e.target.closest('.note-toc a[data-h]');
    if (tocLink && inContent(tocLink)) {
      e.preventDefault();
      lastTocBlock = tocLink.closest('.note-toc');
      scrollToHeading(+tocLink.dataset.h, { fromToc: true });
      return;
    }
    // Plegar / desplegar el índice (solo vista; se recuerda en el dispositivo)
    const tocHead = e.target.closest('.note-toc .toc-head');
    if (tocHead && inContent(tocHead) && !e.target.closest('.toc-del')) {
      e.preventDefault();
      const closed = !tocHead.closest('.note-toc').classList.contains('toc-closed');
      try { localStorage.setItem('drfolio.tocClosed', closed ? '1' : '0'); } catch { /* */ }
      $$('.note-toc', content).forEach((b) => b.classList.toggle('toc-closed', closed));
      return;
    }
    const tocDel = e.target.closest('.note-toc .toc-del');
    if (tocDel && inContent(tocDel)) {
      e.preventDefault();
      if (!readOnly) { tocDel.closest('.note-toc').remove(); changed(); }
      return;
    }
    if (e.target.closest('.note-toc')) { e.preventDefault(); return; }
    // Plegar / desplegar secciones (flecha a la derecha del título)
    const hd = e.target.closest('h1,h2,h3');
    if (hd && hd.parentElement === content && e.clientX > hd.getBoundingClientRect().right - 40) {
      e.preventDefault();
      if (hd.dataset.collapsed === '1') hd.removeAttribute('data-collapsed'); else hd.dataset.collapsed = '1';
      applyFolds();
      if (!readOnly) opts.onChange();
      return;
    }
    // Casillas de las listas de tareas
    const li = e.target.closest('ul.checklist > li');
    if (li && inContent(li)) {
      const x = e.clientX - li.getBoundingClientRect().left;
      if (x < 26) {
        e.preventDefault();
        if (readOnly) return;
        li.dataset.checked = li.dataset.checked === 'true' ? 'false' : 'true';
        changed();
        return;
      }
    }
    const a = e.target.closest('a');
    if (a && inContent(a)) {
      e.preventDefault();
      const noteId = a.dataset.note;
      const drugId = a.dataset.drug;
      const kind = linkKindOf(a);
      if (kind === 'scale' || kind === 'snip' || kind === 'doc') { // v2.10.0
        const id = a.dataset[kind];
        if (readOnly || e.metaKey || e.ctrlKey) { opts.onLink?.(kind, id, a); return; }
        showBubble(a, [
          { label: LINK_KINDS[kind].open, icon: LINK_KINDS[kind].icon, onClick: () => opts.onLink?.(kind, id, a) },
          { label: 'Quitar enlace', onClick: () => { unwrap(a); changed(); } }
        ]);
      } else if (drugId) {
        if (readOnly || e.metaKey || e.ctrlKey || !opts.onDrugLink) { opts.onDrugLink?.(drugId, a); return; }
        showBubble(a, [
          { label: 'Ver fármaco', icon: 'pill', onClick: () => opts.onDrugLink(drugId, a) },
          { label: 'Quitar enlace', onClick: () => { unwrap(a); changed(); } }
        ]);
      } else if (noteId) {
        if (readOnly && opts.onLink && !e.metaKey && !e.ctrlKey) { opts.onLink('note', noteId, a); return; } // v2.11.0: vista previa
        if (readOnly || e.metaKey || e.ctrlKey) { opts.onNoteLink(noteId); return; }
        showBubble(a, [
          { label: '↪ Abrir apunte', onClick: () => opts.onNoteLink(noteId) },
          ...(readOnly ? [] : [{ label: 'Quitar enlace', onClick: () => { unwrap(a); changed(); } }])
        ]);
      } else {
        const href = a.getAttribute('href');
        if (readOnly || e.metaKey || e.ctrlKey) { window.open(href, '_blank', 'noopener'); return; }
        showBubble(a, [
          { label: '↗ Abrir', onClick: () => window.open(href, '_blank', 'noopener') },
          { label: 'Editar', onClick: async () => {
            const v = await prompt('Enlace web', href);
            if (v) { a.setAttribute('href', /^(https?:|mailto:|tel:)/i.test(v) ? v : `https://${v}`); changed(); }
          } },
          { label: 'Quitar enlace', onClick: () => { unwrap(a); changed(); } }
        ]);
      }
      return;
    }
    const img = e.target.closest('img');
    if (img && inContent(img)) {
      if (img.classList.contains('uploading')) return;
      if (readOnly) { openGallery(img); return; }
      img.classList.add('selected');
      showBubble(img, [
        { icon: 'maximize-2', label: 'Ver', onClick: () => openGallery(img) },
        { icon: 'scaling', label: 'Tamaño', onClick: () => menu(img, IMG_SIZES.map(([v, l]) => ({ icon: (img.dataset.size || '') === v ? 'check' : null, label: l, onClick: () => { if (v) img.dataset.size = v; else img.removeAttribute('data-size'); changed(); } }))) },
        { icon: 'type', label: img.alt ? 'Pie' : 'Pie de foto', onClick: async () => { const v = await prompt('Pie de foto (se ve debajo; no se copia)', img.alt || ''); if (v !== null && v !== undefined) { img.alt = v.trim().slice(0, 200); changed(); } } },
        { icon: 'arrow-up-down', label: 'Mover', onClick: () => menu(img, [
          { icon: 'arrow-up', label: 'Subir un bloque', onClick: () => moveImage(img, -1) },
          { icon: 'arrow-down', label: 'Bajar un bloque', onClick: () => moveImage(img, 1) }]) },
        { icon: 'trash-2', label: 'Borrar', danger: true, onClick: () => { const p = img.parentElement; img.remove(); if (p && p !== content && !p.textContent.trim() && !p.querySelector('img,table')) p.remove(); changed(); } }
      ]);
    }
  });

  function unwrap(node) { node.replaceWith(...node.childNodes); }

  // ---------- Teclado ----------
  content.addEventListener('keydown', (e) => {
    if (readOnly) return;
    const mod = e.metaKey || e.ctrlKey;
    if (e.key === 'Tab') {
      if (closestInContent('li')) {
        e.preventDefault();
        exec(e.shiftKey ? 'outdent' : 'indent');
        changed();
      } else if (closestInContent('td,th')) {
        e.preventDefault();
        const cells = $$('td,th', closestInContent('table'));
        const i = cells.indexOf(closestInContent('td,th'));
        const next = cells[i + (e.shiftKey ? -1 : 1)];
        if (next) placeCaret(next);
      } else if (opts.tabs && !e.shiftKey) {
        // Tabulación de verdad (se ve y se copia): el párrafo conserva los espacios (class="keep-ws")
        e.preventDefault();
        if (!closestInContent('p,div,h1,h2,h3,h4,blockquote,pre')) exec('formatBlock', '<p>');
        closestInContent('p,div,h1,h2,h3,h4,blockquote')?.classList.add('keep-ws');
        exec('insertText', '\t');
        changed();
      }
    } else if (mod && e.key.toLowerCase() === 'k') {
      e.preventDefault(); e.stopPropagation();
      saveRange(); insertLink();
    } else if (mod && e.shiftKey && e.key.toLowerCase() === 'x') {
      e.preventDefault(); toggleChecklist(); changed();
    }
  });

  function placeCaret(node, atEnd = false) {
    const r = document.createRange();
    r.selectNodeContents(node);
    r.collapse(!atEnd);
    const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
  }

  content.addEventListener('input', (e) => {
    if (e.inputType === 'insertParagraph') {
      const li = closestInContent('ul.checklist > li');
      if (li && !li.textContent.trim()) li.dataset.checked = 'false';
    }
    changed();
  });

  // ---------- Pegar y soltar ----------
  content.addEventListener('paste', async (e) => {
    if (readOnly) { e.preventDefault(); return; }
    const cd = e.clipboardData;
    if (!cd) return;
    const imgs = [...cd.files].filter((f) => f.type.startsWith('image/'));
    const html = cd.getData('text/html');
    if (imgs.length && !html) {
      e.preventDefault();
      saveRange();
      await insertImages(imgs);
      return;
    }
    if (html) {
      e.preventDefault();
      const clean = sanitize(html, { paste: true });
      exec('insertHTML', clean);
      await convertDataImages();
      changed();
    }
    // texto plano: lo inserta el navegador
  });

  content.addEventListener('dragover', (e) => { if (!readOnly && e.dataTransfer?.types.includes('Files')) e.preventDefault(); });
  content.addEventListener('drop', async (e) => {
    const files = [...(e.dataTransfer?.files || [])];
    if (!files.length || readOnly) return;
    e.preventDefault();
    // Colocar el cursor donde se suelta
    const pos = document.caretRangeFromPoint?.(e.clientX, e.clientY);
    if (pos) { const s = window.getSelection(); s.removeAllRanges(); s.addRange(pos); saveRange(); }
    const images = files.filter((f) => f.type.startsWith('image/'));
    const others = files.filter((f) => !f.type.startsWith('image/'));
    if (images.length) await insertImages(images);
    if (others.length) opts.onDropFiles(others);
  });

  /**
   * v2.8.0: cada imagen en su propio bloque, visible al momento (vista previa) mientras se sube;
   * si falla, se quita y se avisa. Tamaño por defecto según el editor (prerredactados: mediana).
   */
  let upSeq = 0;
  async function insertImages(files) {
    files = files.filter((f) => (f.type || '').startsWith('image/') || /\.(heic|heif|jpe?g|png|webp|gif)$/i.test(f.name || ''));
    if (!files.length) { toast('Elige una imagen (JPG, PNG, HEIC…)', 'error'); return; }
    const tmp = files.map((f) => ({ f, k: `u${Date.now()}${upSeq++}`, url: URL.createObjectURL(f) }));
    const size = opts.imageSize ? ` data-size="${opts.imageSize}"` : '';
    restoreRange();
    exec('insertHTML', `${tmp.map((t) => `<p><img data-up="${t.k}" src="${t.url}" alt="" class="uploading"${size}></p>`).join('')}<p><br></p>`);
    const find = (k) => $$('img[data-up]', content).find((i) => i.getAttribute('data-up') === k);
    if (files.length > 1) toast(`Subiendo ${files.length} imágenes…`);
    let ok = 0;
    for (const t of tmp) {
      try {
        const [sv] = await opts.uploadImages([t.f]);
        const img = find(t.k);
        if (img) { img.dataset.file = sv.id; img.src = sv.url; img.removeAttribute('data-up'); img.classList.remove('uploading'); if (!img.classList.length) img.removeAttribute('class'); ok++; }
      } catch (err) {
        const img = find(t.k);
        const p = img?.parentElement;
        img?.remove();
        if (p && p !== content && !p.textContent.trim() && !p.querySelector('img')) p.remove();
        toast(err.message || 'No se pudo subir la imagen', 'error');
      } finally { setTimeout(() => URL.revokeObjectURL(t.url), 4000); }
      changed();
    }
    if (ok > 1) toast(`${ok} imágenes añadidas`, 'ok');
  }
  /** Mueve la imagen un bloque arriba o abajo (si iba dentro de un párrafo con texto, sale a su propio bloque) */
  function moveImage(img, dir) {
    let block = img;
    while (block.parentElement && block.parentElement !== content) block = block.parentElement;
    if (block.parentElement !== content) return;
    if (block !== img && (block.textContent.trim() || $$('img', block).length > 1)) {
      const p = el('p'); p.append(img);
      (dir < 0 ? block.before(p) : block.after(p));
      block = p;
    }
    const sib = dir < 0 ? block.previousElementSibling : block.nextElementSibling;
    if (!sib || sib.classList.contains('note-toc')) { changed(); return; }
    if (dir < 0) sib.before(block); else sib.after(block);
    changed();
    block.scrollIntoView({ block: 'nearest' });
  }
  /** Ver la imagen con las demás de la nota (anterior / siguiente) */
  function openGallery(img) {
    const list = $$('img', content).filter((i) => !i.classList.contains('uploading') && (i.dataset.file || i.getAttribute('src')));
    const items = list.map((i) => ({ fileId: i.dataset.file || null, src: i.getAttribute('src') || '', alt: i.alt || '' }));
    opts.onImage(img.dataset.file, img.src, { items, index: Math.max(0, list.indexOf(img)) });
  }

  /** Imágenes pegadas como data: → archivos propios */
  async function convertDataImages() {
    const list = $$('img[src^="data:"]', content).filter((i) => !i.dataset.file);
    for (const img of list) {
      try {
        const blob = dataUrlToBlob(img.src);
        const [s] = await opts.uploadImages([new File([blob], 'pegada', { type: blob.type })]);
        img.dataset.file = s.id;
        img.src = s.url;
      } catch { img.remove(); }
    }
  }

  // ---------- Índice ----------
  /** Texto de un título sin el índice ni el botón de copiar (por si el índice quedó dentro) */
  function hText(h) {
    if (!h.querySelector('.note-toc,.sec-copy')) return h.textContent.replace(/\s+/g, ' ').trim();
    const c = h.cloneNode(true);
    c.querySelectorAll('.note-toc,.sec-copy').forEach((n) => n.remove());
    return c.textContent.replace(/\s+/g, ' ').trim();
  }
  /**
   * El índice va siempre a primer nivel. Si quedó dentro de un título o párrafo (pasaba en iPhone al insertarlo
   * con el cursor en un título), se saca delante; si había uno dentro de otro, sobra. Repara notas ya afectadas.
   */
  function fixTocPlacement() {
    for (const b of $$('.note-toc', content)) {
      if (!b.isConnected) continue;
      if (b.parentElement.closest('.note-toc')) { b.remove(); continue; }
      if (b.parentElement === content) continue;
      let top = b;
      while (top.parentElement !== content) top = top.parentElement;
      top.before(b);
      if (!top.textContent.trim() && !top.querySelector('img,table,hr')) top.remove();
    }
  }
  function headings() { return $$('h1,h2,h3', content).filter((h) => !h.closest('.note-toc') && hText(h)); }
  const level = (h) => +h.tagName[1];

  function scrollToHeading(i, { fromToc = false } = {}) {
    const h = headings()[i];
    if (!h) return;
    revealHeading(h);
    h.scrollIntoView({ behavior: 'smooth', block: 'start' });
    h.classList.add('flash');
    setTimeout(() => h.classList.remove('flash'), 1500);
    if (fromToc) showTocBack(); else hideTocBack();
  }

  // Índice dentro de la nota (como Evernote): se guarda vacío y se genera al mostrar
  function insertTocBlock() {
    if (readOnly) return;
    // A primer nivel (nunca dentro de un título o párrafo): detrás del bloque donde está el cursor
    restoreRange();
    const toc = el('div', { class: 'note-toc', 'data-toc': '1' });
    let top = selNode();
    while (top && top !== content && top.parentElement !== content) top = top.parentElement;
    if (!top || top === content) content.prepend(toc);
    else if (!top.textContent.trim() && !top.querySelector('img,table,hr')) top.replaceWith(toc);
    else if (/^H[1-4]$/.test(top.tagName)) top.before(toc); // en un título: justo encima
    else top.after(toc);
    if (!toc.nextElementSibling) toc.after(el('p', {}, el('br')));
    refreshTocBlocks();
    changed();
    if (!headings().length) toast('Usa «Título 1/2/3» en el apunte y el índice se rellenará solo');
  }

  function refreshTocBlocks() {
    fixTocPlacement();
    const blocks = $$('.note-toc', content);
    if (!blocks.length) return;
    const hs = headings();
    for (const b of blocks) {
      b.contentEditable = 'false';
      let closed = false;
      try { closed = localStorage.getItem('drfolio.tocClosed') === '1'; } catch { /* */ }
      b.classList.toggle('toc-closed', closed);
      const head = el('div', { class: 'toc-head', role: 'button', title: 'Mostrar u ocultar el índice' },
        el('span', { class: 'toc-title' }, el('span', { class: 'toc-chev', 'aria-hidden': 'true' }), `Índice${hs.length ? ` · ${hs.length}` : ''}`),
        readOnly ? null : el('button', { type: 'button', class: 'toc-del', title: 'Quitar índice', 'aria-label': 'Quitar índice' }, '✕'));
      if (!hs.length) {
        b.replaceChildren(head, el('p', { class: 'toc-empty' }, 'Añade títulos (Título 1, 2 o 3) y aparecerán aquí.'));
        continue;
      }
      // Numerado como Evernote: 1., 2. · subniveles a., b. · i., ii. Si el título ya empieza por un número, no se repite.
      const min = Math.min(...hs.map(level));
      const root = el('ol');
      const stack = [{ lvl: min, list: root }];
      hs.forEach((h, i) => {
        const lv = level(h);
        while (stack.length > 1 && lv < stack[stack.length - 1].lvl) stack.pop();
        let top = stack[stack.length - 1];
        if (lv > top.lvl) {
          const parentLi = top.list.lastElementChild;
          const sub = el('ol');
          (parentLi || top.list).append(sub);
          stack.push({ lvl: lv, list: sub });
          top = stack[stack.length - 1];
        }
        const text = hText(h).replace(/^(\d+|[a-z])([.)ºª-]|\.\d+)*\.?\s+/i, '') || hText(h);
        top.list.append(el('li', {}, el('a', { href: '#', 'data-h': String(i) }, text)));
      });
      b.replaceChildren(head, root);
    }
  }

  // Secciones plegables: oculta lo que hay bajo un título plegado hasta el siguiente título de igual o mayor nivel
  function applyFolds() {
    let hideUntil = null;
    for (const node of content.children) {
      const isH = /^H[1-3]$/.test(node.tagName) && node.textContent.trim();
      if (isH) {
        const lv = +node.tagName[1];
        if (hideUntil !== null && lv <= hideUntil) hideUntil = null;
        node.classList.toggle('fold-hidden', hideUntil !== null);
        node.classList.add('foldable');
        if (hideUntil === null && node.dataset.collapsed === '1') hideUntil = lv;
      } else {
        node.classList.remove('foldable');
        node.classList.toggle('fold-hidden', hideUntil !== null);
      }
    }
  }
  function revealHeading(h) {
    if (!h.classList.contains('fold-hidden') && h.parentElement === content) return;
    let n = h.previousElementSibling;
    let lv = level(h);
    while (n) {
      if (/^H[1-3]$/.test(n.tagName) && +n.tagName[1] < lv) {
        if (n.dataset.collapsed === '1') n.removeAttribute('data-collapsed');
        lv = +n.tagName[1];
      }
      n = n.previousElementSibling;
    }
    applyFolds();
  }

  // ---------- Copiar (modo lectura) ----------
  /** Nodos de la sección: lo que hay bajo el título hasta el siguiente de igual o mayor nivel */
  function sectionNodes(h) {
    const nodes = [];
    const lv = level(h);
    for (let n = h.nextElementSibling; n; n = n.nextElementSibling) {
      if (/^H[1-3]$/.test(n.tagName) && n.textContent.trim() && level(n) <= lv) break;
      nodes.push(n);
    }
    return nodes;
  }
  function sectionText(h) { return nodesToPlain(sectionNodes(h)); }
  /** v2.8.0: pie de foto (alt) debajo de la imagen, solo al leer (no se guarda ni se copia) */
  function markCaptions() {
    $$('.img-cap', content).forEach((c) => c.remove());
    if (!readOnly) return;
    for (const i of $$('img', content)) if (i.alt && i.alt.trim()) i.after(el('span', { class: 'img-cap', contenteditable: 'false' }, i.alt));
  }
  function updateCopyButtons() {
    markCaptions();
    $$('.sec-copy', content).forEach((b) => b.remove());
    if (!readOnly) return;
    for (const h of $$(':scope > h1, :scope > h2, :scope > h3', content)) {
      if (!hText(h) || !sectionNodes(h).length || h.classList.contains('nocopy')) continue;
      if (sectionNodes(h).every((n) => n.classList?.contains('nocopy'))) continue; // v2.9.0: todo es nota
      // Sin texto dentro (el icono va por CSS) para no ensuciar el índice
      h.append(el('button', { type: 'button', class: 'sec-copy', contenteditable: 'false', title: 'Copiar sección', 'aria-label': 'Copiar sección' }));
    }
  }

  // Campos {…} resaltados en lectura (solo vista: no se guardan)
  function markFields() {
    if (!opts.markFields) return;
    $$('span.fld', content).forEach((sp) => { const p = sp.parentNode; sp.replaceWith(...sp.childNodes); p.normalize(); });
    if (!readOnly) return;
    const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => (n.parentElement.closest('.note-toc,.sec-copy') || !n.data.includes('{') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT)
    });
    const list = [];
    while (walker.nextNode()) list.push(walker.currentNode);
    for (const t of list) {
      const parts = [];
      let last = 0;
      for (const m of t.data.matchAll(FIELD_RE)) {
        if (m.index > last) parts.push(t.data.slice(last, m.index));
        parts.push(el('span', { class: 'fld', title: 'Campo: se rellena al copiar' }, m[0]));
        last = m.index + m[0].length;
      }
      if (!parts.length) continue;
      if (last < t.data.length) parts.push(t.data.slice(last));
      t.replaceWith(...parts);
    }
  }

  // v1.58.0: fármacos mencionados en el texto (solo en lectura; nunca se guardan)
  function markDrugs() {
    if (opts.drugIndex) {
      unmarkDrugMentions(content);
      const ix = readOnly ? opts.drugIndex() : null;
      if (ix) markDrugMentions(content, ix);
    }
    // v2.11.0: escalas reconocidas al leer (mismo ajuste que los fármacos)
    if (opts.scaleIndex) {
      unmarkMentions(content, 'scale-auto');
      const ix = readOnly ? opts.scaleIndex() : null;
      if (ix) markMentions(content, ix, { cls: 'scale-auto', key: 'autoScale', title: (n) => `Ver ${n} (Escalas)`, min: 3 });
    }
  }
  content.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const sp = e.target.closest?.('span.drug-auto');
    if (sp) { e.preventDefault(); opts.onDrugLink?.(sp.dataset.autoDrug, sp); return; }
    const sc = e.target.closest?.('span.scale-auto');
    if (sc) { e.preventDefault(); opts.onLink?.('scale', sc.dataset.autoScale, sc); }
  });

  // Botón flotante «↑ Índice» para volver tras saltar a una sección
  let lastTocBlock = null;
  const tocBack = el('button', { type: 'button', class: 'toc-back hidden', onclick: () => {
    hideTocBack();
    const target = lastTocBlock && content.contains(lastTocBlock) ? lastTocBlock : sideToc;
    (target && !target.classList.contains('hidden') ? target : scroller).scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    if (!target) scroller.scrollTo({ top: 0, behavior: 'smooth' });
  } }, '↑ Índice');
  editorBox.append(tocBack);
  function showTocBack() { tocBack.classList.remove('hidden'); }
  function hideTocBack() { tocBack.classList.add('hidden'); }
  const refreshSoon = (() => { let t; return () => { clearTimeout(t); t = setTimeout(() => { refreshTocBlocks(); applyFolds(); }, 300); }; })();
  content.addEventListener('input', refreshSoon);

  // ---------- API ----------
  const api = {
    setContent(html) {
      hideBubble();
      tableTools.classList.add('hidden');
      content.innerHTML = sanitize(html || '');
      savedRange = null;
      lastTocBlock = null;
      hideTocBack();
      refreshTocBlocks();
      refreshEmbeds();
      applyFolds();
      updateCopyButtons();
      markFields();
      markDrugs();
      this.resolveImages();
      this.markLinks();
    },
    resolveImages() {
      for (const img of $$('img[data-file]', content)) {
        if (img.getAttribute('src')) continue;
        img.classList.add('loading');
        opts.resolveImage(img.dataset.file)
          .then((url) => { img.src = url; })
          .catch(() => { img.alt = '⚠ imagen no disponible sin conexión'; })
          .finally(() => img.classList.remove('loading'));
      }
    },
    markLinks() {
      for (const a of $$('a[data-note]', content)) a.classList.toggle('broken', !opts.noteExists(a.dataset.note));
      if (opts.drugExists) for (const a of $$('a[data-drug]', content)) a.classList.toggle('broken', !opts.drugExists(a.dataset.drug));
      if (opts.linkExists) for (const a of $$('a[data-scale], a[data-snip], a[data-doc]', content)) { const k = linkKindOf(a); a.classList.toggle('broken', !opts.linkExists(k, a.dataset[k])); }
    },
    getContent() {
      const clone = content.cloneNode(true);
      clone.querySelectorAll('.sec-copy, .img-cap, img.uploading').forEach((b) => b.remove());
      clone.querySelectorAll('span.fld, span.drug-auto, span.scale-auto').forEach((sp) => sp.replaceWith(...sp.childNodes));
      clone.querySelectorAll('img[data-file]').forEach((i) => i.removeAttribute('src'));
      clone.querySelectorAll('.selected,.loading,.flash,.broken,.fold-hidden,.foldable').forEach((n) => n.classList.remove('selected', 'loading', 'flash', 'broken', 'fold-hidden', 'foldable'));
      clone.querySelectorAll('.note-toc').forEach((n) => { n.replaceChildren(); n.removeAttribute('contenteditable'); n.classList.remove('toc-closed'); });
      clone.querySelectorAll('.snip-embed').forEach((n) => { n.replaceChildren(); n.removeAttribute('contenteditable'); }); // v2.20.0: solo el enlace al prerredactado
      clone.querySelectorAll('[class*="qa-"]').forEach((n) => { [...n.classList].filter((c) => c.startsWith('qa-')).forEach((c) => n.classList.remove(c)); if (!n.classList.length) n.removeAttribute('class'); }); // v2.7.0: colores de «Actuación rápida» (solo vista)
      const html = sanitize(clone.innerHTML);
      return html === '<br>' || html === '<p><br></p>' ? '' : html;
    },
    getText() {
      const clone = content.cloneNode(true);
      clone.querySelectorAll('.note-toc,.sec-copy,.img-cap,.se-ui').forEach((n) => n.remove());
      return htmlToText(clone.innerHTML);
    },
    /** Texto plano de toda la nota (para «Copiar nota entera») */
    allText() { return nodesToPlain(content.childNodes); },
    undo() {
      if (readOnly) return;
      const top = ncHist.undo.at(-1);
      if (top && top.after === content.innerHTML) { ncHist.undo.pop(); ncHist.redo.push(top); ncRestore(top.before); return; }
      content.focus({ preventScroll: true });
      // v1.43.0: un cambio de mayúsculas sobre varios textos son varios pasos: se deshacen juntos
      const n = caseSteps && caseSteps.html === content.innerHTML ? caseSteps.n : 1;
      for (let k = 0; k < n; k++) exec('undo');
      caseRedo = n > 1 ? { n, html: content.innerHTML } : null;
      caseSteps = null;
      changed();
    },
    redo() {
      if (readOnly) return;
      const top = ncHist.redo.at(-1);
      if (top && top.before === content.innerHTML) { ncHist.redo.pop(); ncHist.undo.push(top); ncRestore(top.after); return; }
      content.focus({ preventScroll: true });
      const n = caseRedo && caseRedo.html === content.innerHTML ? caseRedo.n : 1;
      for (let k = 0; k < n; k++) exec('redo');
      caseSteps = n > 1 ? { n, html: content.innerHTML } : null;
      caseRedo = null;
      changed();
    },
    hasTocBlock() { return !!content.querySelector('.note-toc'); },
    /** v2.20.0: vuelve a pintar los prerredactados incrustados (cambiaron) */
    refreshEmbeds() { refreshEmbeds(); },
    /** v2.20.0: pone un prerredactado incrustado donde está el cursor (o en lugar de `range`, lo seleccionado) */
    insertEmbed(id, { range = null } = {}) {
      if (readOnly) return;
      const topOf = (n) => { while (n && n !== content && n.parentElement !== content) n = n.parentElement; return n; };
      const empty = (e) => e && !e.matches('.snip-embed,.note-toc,hr') && !e.textContent.trim() && !e.querySelector('img,table,hr,.snip-embed,.note-toc');
      let top, last = null;
      if (range && inContent(range.commonAncestorContainer)) {
        // se trabaja sobre el rango guardado (al volver del cuadro de diálogo el cursor ya no está en el editor)
        top = topOf(range.startContainer); last = topOf(range.endContainer);
        range.deleteContents();
      } else { restoreRange(); top = topOf(selNode()); }
      const box = el('div', { class: 'snip-embed', 'data-snip': id });
      if (!top || top === content) content.append(box);
      else {
        // bloques que quedaron vacíos al quitar el texto seleccionado (del primero al último)
        if (last && last !== top && last.parentElement === content) {
          for (let n = top.nextElementSibling; n; ) { const nx = n.nextElementSibling; if (empty(n)) n.remove(); if (n === last) break; n = nx; }
        }
        if (empty(top)) top.replaceWith(box); else top.after(box);
      }
      if (empty(box.nextElementSibling) && box.nextElementSibling.nextElementSibling) box.nextElementSibling.remove();
      try { const r = document.createRange(); r.setStartAfter(box); r.collapse(true); getSelection().removeAllRanges(); getSelection().addRange(r); } catch { /* sin cursor */ }
      refreshEmbeds();
      ensureTrailingParagraph();
      changed();
      return box;
    },
    /** v2.17.0: inserta una sección entera (título H2 + contenido, HTML fijo de la app) detrás de la sección donde está el cursor
     *  (antes del siguiente H1/H2) y deja el cursor en su primer párrafo. */
    insertSection(html) {
      if (readOnly) return;
      restoreRange();
      let top = selNode();
      while (top && top !== content && top.parentElement !== content) top = top.parentElement;
      const t = document.createElement('template');
      t.innerHTML = html;
      const nodes = [...t.content.childNodes];
      let ref = null;
      if (top && top !== content) {
        ref = top.nextElementSibling;
        while (ref && !/^H[12]$/.test(ref.tagName)) ref = ref.nextElementSibling;
        if (!top.textContent.trim() && !top.querySelector('img,table,hr,.note-toc') && !/^H/.test(top.tagName)) { ref = top.nextElementSibling; top.remove(); }
      }
      for (const n of nodes) content.insertBefore(n, ref);
      const first = nodes.find((n) => n.nodeType === 1 && !/^H/.test(n.tagName));
      const target = first?.querySelector('li,td,th') || first;
      ensureTrailingParagraph();
      if (target) {
        content.focus({ preventScroll: true });
        const r = document.createRange();
        r.selectNodeContents(target); r.collapse(true);
        const s = getSelection(); s.removeAllRanges(); s.addRange(r);
        (nodes[0].scrollIntoView ? nodes[0] : target).scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
      changed();
    },
    /** Añade el índice al principio o lo quita (opcional). Funciona también en lectura; quien llama guarda. */
    toggleTocBlock() {
      const had = $$('.note-toc', content);
      if (had.length) had.forEach((b) => b.remove());
      else content.prepend(el('div', { class: 'note-toc', 'data-toc': '1' }));
      refreshTocBlocks();
      applyFolds();
      updateCopyButtons();
      markFields();
      return !had.length;
    },
    fileIds() { return $$('img[data-file]', content).map((i) => i.dataset.file); },
    headings,
    scrollToHeading,
    setReadOnly(v) {
      readOnly = v;
      content.contentEditable = v ? 'false' : 'true';
      if (v) { tableTools.classList.add('hidden'); hideBubble(); setSelMode(false); }
      refreshTocBlocks();
      refreshEmbeds();
      updateCopyButtons();
      markFields();
      markDrugs();
    },
    /** Vuelve a marcar los fármacos (cambió el Vademécum o el ajuste) */
    remarkDrugs() { markDrugs(); },
    /** v1.72.0: despliega las secciones plegadas que esconden `node` (salto desde «Aparece en…» del Vademécum) */
    reveal(node) {
      let top = node;
      while (top && top.parentElement !== content) top = top.parentElement;
      if (!top) return;
      let lv = /^H[1-3]$/.test(top.tagName) ? +top.tagName[1] : 4;
      for (let n = top.previousElementSibling; n; n = n.previousElementSibling) {
        if (/^H[1-3]$/.test(n.tagName) && +n.tagName[1] < lv) {
          if (n.dataset.collapsed === '1') n.removeAttribute('data-collapsed');
          lv = +n.tagName[1];
        }
      }
      applyFolds();
    },
    focus() { content.focus(); },
    isFocused() { return document.activeElement === content || content.contains(document.activeElement); },
    hideFloating() { hideBubble(); tableTools.classList.add('hidden'); hideTocBack(); },
    addFilesFromPicker: insertImages
  };
  return api;
}

function dataUrlToBlob(url) {
  const [head, b64] = url.split(',');
  const mime = (head.match(/data:([^;]+)/) || [])[1] || 'image/png';
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
const escapeAttr = escapeHtml;
