// v2.21.0: PDF de las hojas de ataque (una, las de una carpeta o todas), hecho en el dispositivo con jsPDF + Fira Sans.
// v2.22.0: también apuntes y prerredactados (kind: quick | note | snippet): mismo diseño, sin recuadros de color.
// No se guarda en ningún sitio: se crea al pedirlo, así siempre sale con lo último.
// Diseño A4: cabecera (etiqueta, título, dónde está, fecha) y un recuadro de color por bloque (Claves, Algoritmo,
// Alarma, Tratamiento…), como la hoja en lectura. Con varias hojas: portada, índice por carpetas con enlaces y
// marcadores (hoja › bloques). Cada hoja intenta caber en una página (baja un poco la letra si le falta poco).
import { sanitize } from './editor.js';

// Colores por bloque: [fondo, raya y título, texto destacado] (los de la hoja en lectura, modo claro)
const COLORS = {
  key: ['#fff7e0', '#d97706', '#7a4a05'], algo: ['#eef6f8', '#0e7490', '#0b4f61'], alarm: ['#fdeeee', '#dc2626', '#991b1b'],
  tests: ['#edf3fc', '#2563eb', '#1e4f86'], treat: ['#eef7e8', '#16a34a', '#2f5b10'], dest: ['#f1effd', '#7c3aed', '#3c3489'],
  forget: ['#fdf0f6', '#db2777', '#8a1650'], susp: ['#f6f3ec', '#a16207', '#6b4204'], gen: ['#f3f5f7', '#64748b', '#1f2937']
};
const INK = '#1f2937', MUTED = '#6b7280';
// Color de cada tipo: [principal, oscuro, etiqueta]
const KIND = { quick: ['#d97706', '#78350f', 'HOJA DE ATAQUE'], note: ['#15803d', '#14532d', 'APUNTE'], snippet: ['#0f766e', '#134e4a', 'PRERREDACTADO'] };
let AMBER = KIND.quick[0], AMBER_INK = KIND.quick[1]; // color del documento (portada, índice, pie); se fija en buildQuickPdf
const PAGE = { w: 210, h: 297, ml: 14, mr: 14, mt: 14, mb: 17 };
let CW = PAGE.w - PAGE.ml - PAGE.mr;            // ancho útil
let BOTTOM = PAGE.h - PAGE.mb;                   // límite de abajo del contenido
/**
 * v2.28.0: tamaños de papel. Se maqueta en «mm virtuales» y el PDF se crea con una unidad escalada (s):
 * así todo (letra, rayas, imágenes) encoge igual. A4 y A5 a tamaño real; bolsillo = A6 con la letra a 7,5 pt.
 */
const SIZES = {
  a4: { w: 210, h: 297, ml: 14, mr: 14, mt: 14, mb: 17, s: 1 },
  a5: { w: 148, h: 210, ml: 11, mr: 11, mt: 11, mb: 15, s: 1 },
  a6: { w: 140, h: 197.3, ml: 9, mr: 9, mt: 9, mb: 14, s: 0.75 }
};
let SCALE = 1, BW = false;
function setGeometry(size) {
  const g = SIZES[size] || SIZES.a4;
  Object.assign(PAGE, { w: g.w, h: g.h, ml: g.ml, mr: g.mr, mt: g.mt, mb: g.mb });
  CW = PAGE.w - PAGE.ml - PAGE.mr; BOTTOM = PAGE.h - PAGE.mb; SCALE = g.s;
  IDX.top = PAGE.mt + 4;
}
/** Blanco y negro: los colores pasan a grises; los fondos suaves, a blanco (ahorra tinta) */
const lumOf = (h) => { const n = parseInt(String(h).slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; };
const grayHex = (l) => { const v = Math.max(0, Math.min(255, Math.round(l * 255))).toString(16).padStart(2, '0'); return `#${v}${v}${v}`; };
function bwColor(c, kind) {
  if (typeof c !== 'string' || !/^#[0-9a-f]{6}$/i.test(c)) return c;
  const l = lumOf(c);
  if (kind === 'text') return l > 0.8 ? '#ffffff' : l > 0.62 ? '#6b6b6b' : l > 0.35 ? '#333333' : '#000000';
  if (kind === 'fill') return l > 0.86 ? '#ffffff' : l > 0.7 ? '#d4d4d4' : grayHex(Math.min(l * 0.55, 0.35));
  return l > 0.8 ? '#bdbdbd' : grayHex(Math.min(l * 0.7, 0.45)); // rayas
}
const PT = 0.3528;                               // 1 pt en mm
const PAD = { l: 6, r: 5, t: 3.2, b: 3.4 };      // relleno de los recuadros (la raya va dentro del relleno izquierdo)
const F = { r: ['Fira', 'normal'], b: ['Fira', 'bold'], i: ['Fira', 'italic'], sb: ['FiraSB', 'normal'] };

let libP = null;
const b64 = (buf) => { let s = ''; const u = new Uint8Array(buf); for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
function loadLib() {
  libP ||= (async () => {
    const { jsPDF } = await import('../vendor/jspdf.js');
    const files = { Regular: '', Bold: '', SemiBold: '', Italic: '' };
    await Promise.all(Object.keys(files).map(async (k) => {
      const r = await fetch(new URL(`../vendor/fonts/FiraSans-${k}.ttf`, import.meta.url));
      if (!r.ok) throw new Error('font');
      files[k] = b64(await r.arrayBuffer());
    }));
    return { jsPDF, files };
  })().catch((e) => { libP = null; throw e; });
  return libP;
}
function newDoc({ jsPDF, files }) {
  const doc = SCALE === 1 && PAGE.w === 210 ? new jsPDF({ unit: 'mm', format: 'a4', compress: true })
    : new jsPDF({ unit: (72 / 25.4) * SCALE, format: [PAGE.w, PAGE.h], compress: true });
  if (SCALE !== 1) { const o = doc.setFontSize.bind(doc); doc.setFontSize = (v) => o(v * SCALE); } // la letra encoge con la página
  if (BW) for (const [m, k] of [['setTextColor', 'text'], ['setFillColor', 'fill'], ['setDrawColor', 'draw']]) {
    const o = doc[m].bind(doc); doc[m] = (c, ...r) => o(r.length ? c : bwColor(c, k), ...r);
  }
  for (const [k, fam, st] of [['Regular', 'Fira', 'normal'], ['Bold', 'Fira', 'bold'], ['Italic', 'Fira', 'italic'], ['SemiBold', 'FiraSB', 'normal']]) {
    doc.addFileToVFS(`FiraSans-${k}.ttf`, files[k]);
    doc.addFont(`FiraSans-${k}.ttf`, fam, st);
  }
  return doc;
}

// ---------- utilidades ----------
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
/** Los mismos bloques que la hoja en lectura (QA_KEYS de app.js) */
const KEYS = [['key', /^(clave|perla|resumen|lo esencial|en una linea|en 1 linea|imprescind|idea)/], ['algo', /algoritm|esquema|flujo|diagrama|pasos|secuencia|abordaje/],
  ['forget', /no olvid|errores|error frecuente|trampa|ojo|evitar|cuidado/],
  ['alarm', /grav|alarma|inestab|criterio|riesgo|signos de|red flag|bandera/], ['tests', /prueba|explor|diagnost|ecg|analit|imagen|complementar/],
  ['treat', /tratam|farmac|manejo|dosis|actuaci|medidas/], ['dest', /destin|deriv|ingres|alta|seguim|observaci|criterios de ingreso/], ['susp', /sospech|clinic|reconoc|defin|cuando|sintom/]];
export const blockKey = (t) => (KEYS.find(([, re]) => re.test(norm(t))) || ['gen'])[0];
const mix = (hex, w) => { // mezcla con blanco (w = 0..1 de blanco)
  const n = parseInt(hex.slice(1), 16), c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(v + (255 - v) * w));
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
};
const fmtDate = (ms) => { try { return new Date(ms).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' }); } catch { return ''; } };
const lh = (size) => size * PT * 1.34;           // alto de línea (mm)

// ---------- texto: trozos con estilo y partir en líneas ----------
/** Color CSS («rgb(…)», «#abc») → «#rrggbb» (o null) */
function cssHex(v) {
  if (!v) return null;
  let m = v.match(/rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+))?/i);
  let r, g, b;
  if (m) { if (m[4] !== undefined && +m[4] === 0) return null; [r, g, b] = [+m[1], +m[2], +m[3]]; }
  else if ((m = v.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i))) { const h = m[1].length === 3 ? m[1].replace(/./g, '$&$&') : m[1]; [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); }
  else return null;
  return `#${[r, g, b].map((x) => x.toString(16).padStart(2, '0')).join('')}`;
}
const lumHex = (h) => { const n = parseInt(h.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; };
/**
 * Trozos de texto con estilo de un elemento: [{t, f, m, u, s, c, bg, a}] y {br} para los saltos.
 * f = r|b|i|sb · m = nota «no se copia» · u = subrayado · s = tachado · c = color · bg = resaltado · a = enlace web
 */
function runsOf(node, f = 'r', out = [], m = false, st = {}) {
  if (node.classList?.contains('nocopy')) { m = true; if (f === 'r') f = 'i'; } // notas «no se copia»: en gris
  for (const c of node.childNodes) {
    if (c.nodeType === 3) { out.push({ t: c.textContent.replace(/\s+/g, ' '), f, m, ...st }); continue; }
    if (c.nodeType !== 1) continue;
    const tag = c.tagName;
    if (tag === 'BR') { out.push({ br: true }); continue; }
    if (tag === 'IMG' || tag === 'UL' || tag === 'OL' || tag === 'TABLE' || c.matches('.se-ui, .img-cap, .note-toc, .sec-copy, button')) continue;
    const g = (tag === 'B' || tag === 'STRONG') ? 'b' : (tag === 'I' || tag === 'EM') ? (f === 'b' || f === 'sb' ? f : 'i') : f;
    const s2 = { ...st };
    if (tag === 'U') s2.u = true;
    if (tag === 'S' || tag === 'STRIKE' || tag === 'DEL') s2.s = true;
    if (tag === 'MARK') s2.bg = '#fff1a8';
    const col = cssHex(c.style?.color); if (col && lumHex(col) < 0.8) s2.c = col; // colores muy claros no se ven en papel
    const bg = cssHex(c.style?.backgroundColor); if (bg) s2.bg = lumHex(bg) < 0.55 ? '#fff1a8' : bg; // fondos oscuros (modo oscuro) → amarillo suave
    if (tag === 'A') { const h = c.getAttribute('href') || ''; if (/^(https?:|mailto:|tel:)/i.test(h)) { s2.a = h; s2.u = true; if (!s2.c) s2.c = '#1d4ed8'; } }
    runsOf(c, g, out, m || c.classList.contains('nocopy'), s2);
  }
  return out;
}
const hasText = (runs) => runs.some((r) => r.t && r.t.trim());

function makeMeasure(doc) {
  const cache = new Map();
  return (t, f, size) => {
    const k = `${f}|${size}|${t}`;
    let w = cache.get(k);
    if (w === undefined) { doc.setFont(...F[f]); doc.setFontSize(size); w = doc.getTextWidth(t); cache.set(k, w); }
    return w;
  };
}
const sty = (r) => ({ f: r.f, m: r.m, u: r.u, s: r.s, c: r.c, bg: r.bg, a: r.a });
const sameSty = (x, y) => x.f === y.f && !!x.m === !!y.m && !!x.u === !!y.u && !!x.s === !!y.s && (x.c || '') === (y.c || '') && (x.bg || '') === (y.bg || '') && (x.a || '') === (y.a || '');
/** Parte los trozos en líneas de como mucho «width» mm. Cada línea = [{t, f, w}] */
function wrapRuns(runs, width, size, measure) {
  const lines = [];
  let line = [], x = 0;
  const push = () => { while (line.length && !line[line.length - 1].t.trim()) { x -= line.pop().w; } lines.push(line); line = []; x = 0; };
  for (const r of runs) {
    if (r.br) { push(); continue; }
    for (const tok of r.t.split(/(\s+)/)) {
      if (!tok) continue;
      const sp = /^\s+$/.test(tok);
      if (sp && !line.length) continue;
      const t = sp ? ' ' : tok;
      let w = measure(t, r.f, size);
      if (!sp && x + w > width && line.length) push();
      if (!sp && w > width) { // palabra más larga que la línea: se corta
        let part = '';
        for (const ch of t) {
          const pw = measure(part + ch, r.f, size);
          if (pw > width && part) { line.push({ ...sty(r), t: part, w: measure(part, r.f, size) }); push(); part = ch; } else part += ch;
        }
        w = measure(part, r.f, size);
        line.push({ ...sty(r), t: part, w }); x += w; continue;
      }
      // une con el trozo anterior si tiene el mismo estilo (menos llamadas a text())
      const last = line[line.length - 1];
      if (last && sameSty(last, r)) { last.t += t; last.w = measure(last.t, r.f, size); } else line.push({ ...sty(r), t, w });
      x += w;
    }
  }
  if (line.length) push();
  return lines.filter((l, i) => l.length || i < lines.length - 1);
}
function drawLine(doc, segs, x, y, size, colors, align = null, w = 0) {
  let cx = x;
  if (align && w) { const lw = segs.reduce((a, s) => a + s.w, 0); cx += align === 'center' ? (w - lw) / 2 : align === 'right' ? w - lw : 0; }
  const base = y + size * PT * 0.98;
  for (const s of segs) {
    if (s.bg && s.t.trim()) { doc.setFillColor(BW ? '#d4d4d4' : s.bg); doc.rect(cx - 0.2, y + size * PT * 0.12, s.w + 0.4, size * PT * 1.12, 'F'); }
    doc.setFont(...F[s.f]); doc.setFontSize(size);
    const col = s.m ? '#8b93a1' : s.c ? s.c : (s.f === 'b' || s.f === 'sb') && colors.strong ? colors.strong : colors.text;
    doc.setTextColor(col);
    doc.text(s.t, cx, base, { baseline: 'alphabetic' });
    if ((s.u || s.s) && s.t.trim()) {
      doc.setDrawColor(col); doc.setLineWidth(0.18);
      if (s.u) doc.line(cx, base + 0.55, cx + s.w, base + 0.55);
      if (s.s) doc.line(cx, base - size * PT * 0.3, cx + s.w, base - size * PT * 0.3);
    }
    if (s.a && s.t.trim()) doc.link(cx, y, s.w, size * PT * 1.3, { url: s.a });
    cx += s.w;
  }
}

// ---------- maquetar una hoja en «elementos» con alto ----------
/**
 * Convierte el HTML de la hoja en { pre: [elementos], blocks: [{k, title, items}] }.
 * Cada elemento: { h, draw(doc, x, y, w, ctx) }; los textos ya vienen partidos en líneas.
 */
function layoutSheet(html, { size, measure, images, snippet, imgK = 1, plain = false }) {
  const d = new DOMParser().parseFromString(sanitize(html || ''), 'text/html').body;
  // Prerredactados incrustados: su texto en su sitio (con una línea pequeña «Prerredactado: …»)
  for (const e of [...d.querySelectorAll('.snip-embed')]) {
    const s = snippet?.(e.dataset.snip);
    const frag = d.ownerDocument.createDocumentFragment();
    if (s) {
      const cap = d.ownerDocument.createElement('p'); cap.className = 'pdf-cap'; cap.textContent = `Prerredactado: ${s.title || 'Sin título'}`;
      frag.append(cap, ...new DOMParser().parseFromString(sanitize(s.html || ''), 'text/html').body.childNodes);
    }
    e.replaceWith(frag);
  }
  d.querySelectorAll('.note-toc, .se-ui, .sec-copy, .nocopy-tag').forEach((x) => x.remove());
  const innerW = plain ? CW : CW - PAD.l - PAD.r; // apuntes y prerredactados: sin recuadros, a todo el ancho
  const L = lh(size);
  const blocks = [];
  const pre = [];
  let cur = null;
  const target = () => (cur ? cur.items : pre);
  const textItems = (runs, { width = innerW, indent = 0, f, sz = size, gapAfter = 1.3, marker = null, colorsKey = null, align = null, box = null } = {}) => {
    const rr = f ? runs.map((r) => (r.br ? r : { ...r, f: r.f === 'r' ? f : r.f })) : runs;
    const lines = wrapRuns(rr, width - indent, sz, measure);
    const out = lines.map((segs, i) => ({
      h: lh(sz),
      draw: (doc, x, y, w, ctx) => {
        if (i === 0 && marker) {
          doc.setFont(...F[marker.f || 'r']); doc.setFontSize(sz); doc.setTextColor(ctx.colors.mark);
          doc.text(marker.t, x + indent - marker.w, y + sz * PT * 0.98, { baseline: 'alphabetic' });
        }
        if (i === 0 && box) { // casilla de una lista de tareas
          const bx = x + indent - box.w, by = y + sz * PT * 0.28, bs = sz * PT * 0.78;
          doc.setDrawColor(box.on ? ctx.c : '#9ca3af'); doc.setLineWidth(0.3); doc.roundedRect(bx, by, bs, bs, 0.5, 0.5, 'S');
          if (box.on) { doc.setDrawColor(ctx.c); doc.setLineWidth(0.45); doc.lines([[bs * 0.25, bs * 0.27], [bs * 0.42, -bs * 0.55]], bx + bs * 0.18, by + bs * 0.5, [1, 1], 'S'); }
        }
        drawLine(doc, segs, x + indent, y, sz, colorsKey ? { text: ctx.colors.strongText, strong: ctx.colors.strongText } : ctx.colors, align, width - indent);
      }
    }));
    if (out.length && gapAfter) out[out.length - 1] = { ...out[out.length - 1], h: out[out.length - 1].h + gapAfter };
    return out;
  };
  const gap = (h) => ({ h, draw: () => {} });
  const rule = (h = 2.6) => ({ h, draw: (doc, x, y, w, ctx) => { doc.setDrawColor(ctx.colors.rule); doc.setLineWidth(0.2); doc.line(x, y + h / 2, x + w, y + h / 2); } });
  const imageItem = (fid, cap, inBlock) => {
    const im = images.get(fid);
    if (!im) return [];
    const maxW = inBlock ? innerW : CW;
    void maxW;
    const maxH = (BOTTOM - PAGE.mt) - 30;
    let w = maxW, h = (im.h / im.w) * w;
    if (h > maxH) { h = maxH; w = (im.w / im.h) * h; }
    if (imgK < 1) { h *= imgK; w *= imgK; } // para que la hoja quepa en una página
    const nat = im.ow * 0.3; // fotos pequeñas: sin estirar (≈ 85 ppp)
    if (w > nat) { w = nat; h = (im.h / im.w) * w; }
    const out = [{ h: h + 1.6, draw: (doc, x, y, aw) => {
      const ox = x + (aw - w) / 2;
      doc.setFillColor('#ffffff'); doc.rect(ox - 0.6, y - 0.6, w + 1.2, h + 1.2, 'F');
      doc.addImage(im.data, 'JPEG', ox, y, w, h, fid, 'FAST');
    } }];
    if (cap) out.push(...textItems([{ t: cap, f: 'i' }], { sz: size - 1.5, gapAfter: 1.2 }).map((it) => ({ ...it, draw: (doc, x, y, w, ctx) => it.draw(doc, x, y, w, { ...ctx, colors: { ...ctx.colors, text: MUTED } }) })));
    return out;
  };
  const listItems = (listEl, level, key) => {
    const out = [];
    const ordered = listEl.tagName === 'OL';
    const plain = key === 'treat' && level === 0 && !ordered; // tratamiento: una línea por fármaco, sin viñetas, con raya entre medias
    const lis = [...listEl.children].filter((li) => li.tagName === 'LI');
    const indentBase = level * 4.5;
    lis.forEach((li, i) => {
      const runs = runsOf(li);
      if (li.querySelector(':scope > img') || li.querySelector(':scope img')) for (const img of li.querySelectorAll('img[data-file]')) out.push(...imageItem(img.dataset.file, img.alt, true));
      if (hasText(runs)) {
        const mt = ordered ? `${i + 1}.` : (level ? '–' : '•');
        const check = listEl.classList.contains('checklist');
        const done = check && li.getAttribute('data-checked') === 'true';
        const indent = plain ? indentBase : indentBase + (check ? 5.4 : 4.2);
        const marker = plain || check ? null : { t: mt, f: ordered ? 'sb' : 'r', w: measure(mt, ordered ? 'sb' : 'r', size) + 1.4 };
        const box = check ? { on: done, w: 5 } : null;
        const rr = done ? runs.map((r) => (r.br ? r : { ...r, m: true })) : runs; // hechas: en gris
        out.push(...textItems(rr, { indent, marker, box, gapAfter: plain ? 0.6 : 0.9, sz: level ? size - 0.6 : size }));
      }
      for (const sub of li.querySelectorAll(':scope > ul, :scope > ol')) out.push(...listItems(sub, level + 1, key));
      if (plain && i < lis.length - 1) out.push(rule(2.2));
    });
    if (out.length) out[out.length - 1] = { ...out[out.length - 1], h: out[out.length - 1].h + 0.8 };
    return out;
  };
  const tableItems = (t) => {
    const rows = [...t.querySelectorAll('tr')].map((tr) => ({ head: !!tr.querySelector('th') && !tr.querySelector('td'), cells: [...tr.children].map((c) => runsOf(c)) }))
      .filter((r) => r.cells.some(hasText));
    if (!rows.length) return [];
    const n = Math.max(...rows.map((r) => r.cells.length));
    const cp = 1.6;
    const natural = Array.from({ length: n }, (_, j) => Math.max(8, ...rows.map((r) => (r.cells[j] || []).reduce((a, s) => a + (s.t ? measure(s.t, r.head ? 'sb' : s.f, size - 0.5) : 0), 0) + cp * 2)));
    const tot = natural.reduce((a, b) => a + b, 0);
    let ws = tot <= innerW ? natural.map((w) => w * (innerW / tot)) : natural.map((w) => Math.max(innerW * 0.12, w * (innerW / tot)));
    const sc = innerW / ws.reduce((a, b) => a + b, 0); ws = ws.map((w) => w * sc);
    const out = rows.map((r, ri) => {
      const cl = ws.map((w, j) => wrapRuns((r.cells[j] || []).map((s) => (s.br ? s : { ...s, f: r.head ? 'sb' : (j === 0 && s.f === 'r' ? 'sb' : s.f) })), w - cp * 2, size - 0.5, measure));
      const h = Math.max(1, ...cl.map((l) => l.length)) * lh(size - 0.5) + cp * 1.6;
      return { h, draw: (doc, x, y, w, ctx) => {
        if (r.head) { doc.setFillColor(mix(ctx.c, 0.78)); doc.rect(x, y, innerW, h, 'F'); }
        else if (ri % 2 === 0) { doc.setFillColor('#ffffff'); doc.rect(x, y, innerW, h, 'F'); }
        doc.setDrawColor(mix(ctx.c, 0.6)); doc.setLineWidth(0.15);
        doc.line(x, y + h, x + innerW, y + h);
        let cx = x;
        ws.forEach((cw, j) => {
          cl[j].forEach((segs, li) => drawLine(doc, segs, cx + cp, y + cp * 0.8 + li * lh(size - 0.5), size - 0.5, { text: INK, strong: r.head ? ctx.colors.strongText : INK }));
          cx += cw;
        });
      } };
    });
    out.push(gap(1.6));
    return out;
  };
  const addNode = (e) => {
    const T = target();
    const tag = e.tagName;
    const key = plain ? 'gen' : (cur?.k || 'gen');
    if (tag === 'H1' || tag === 'H2') return;
    if (e.classList.contains('pdf-cap')) { T.push(...textItems([{ t: e.textContent, f: 'i' }], { sz: size - 1.8, gapAfter: 0.6 }).map((it) => ({ ...it, draw: (doc, x, y, w, ctx) => it.draw(doc, x, y, w, { ...ctx, colors: { ...ctx.colors, text: MUTED } }) }))); return; }
    if (tag === 'H3' || tag === 'H4' || tag === 'H5') {
      const runs = runsOf(e);
      if (hasText(runs)) { if (T.length) T.push(gap(0.8)); T.push(...textItems(runs, { f: 'sb', sz: size + (tag === 'H3' ? 0.6 : 0), gapAfter: 0.8, colorsKey: true })); }
      return;
    }
    if (tag === 'UL' || tag === 'OL') { T.push(...listItems(e, 0, key)); return; }
    if (tag === 'TABLE') { T.push(...tableItems(e)); return; }
    if (tag === 'HR') { T.push(rule(3)); return; }
    if (tag === 'DIV' && !e.querySelector(':scope > p, :scope > ul, :scope > ol, :scope > table')) { /* div con texto: como párrafo */ }
    else if (tag === 'DIV' || tag === 'SECTION') { for (const c of e.children) addNode(c); return; }
    for (const img of e.querySelectorAll('img[data-file]')) T.push(...imageItem(img.dataset.file, img.alt, !!cur));
    const runs = runsOf(e);
    if (!hasText(runs)) {
      // v2.27.0: un párrafo vacío es un espacio en blanco, como en la app (los del principio y del final se quitan)
      if ((tag === 'P' || tag === 'DIV') && !e.querySelector('img[data-file]')) T.push(gap(lh(size) * 0.9));
      return;
    }
    const isQuote = tag === 'BLOCKQUOTE';
    const al = (e.style?.textAlign || '').toLowerCase();
    const items = textItems(runs, { indent: isQuote ? 3.5 : 0, f: key === 'key' ? 'sb' : (e.classList.contains('nocopy') ? 'i' : undefined), colorsKey: key === 'key', gapAfter: 1.6,
      align: al === 'center' || al === 'right' ? al : null });
    if (isQuote && items.length) {
      const hTot = items.reduce((a, b) => a + b.h, 0);
      const first = items[0];
      items[0] = { ...first, draw: (doc, x, y, w, ctx) => { doc.setFillColor(mix(ctx.c, 0.5)); doc.rect(x + 0.4, y, 0.8, hTot - 1.6, 'F'); first.draw(doc, x, y, w, ctx); } };
    }
    T.push(...items);
  };
  for (const e of d.children) {
    if (e.tagName === 'H1' || e.tagName === 'H2') {
      const title = e.textContent.replace(/\s+/g, ' ').trim();
      cur = { k: plain ? 'gen' : blockKey(title), title, items: [], level: e.tagName === 'H1' ? 1 : 2 };
      blocks.push(cur);
      continue;
    }
    addNode(e);
  }
  // fuera los bloques vacíos y los huecos del final
  const trim = (items) => { while (items.length && !items[0].draw.length) items.shift(); while (items.length && !items[items.length - 1].draw.length) items.pop(); if (items.length) { const l = items[items.length - 1]; items[items.length - 1] = { ...l, h: Math.max(lh(size), l.h - 1.2) }; } return items; };
  // en apuntes y prerredactados un título sin texto debajo también sale (puede ser la sección de un índice)
  return { pre: trim(pre), blocks: blocks.filter((b) => b.items.length || (plain && b.title)).map((b) => ({ ...b, items: trim(b.items) })), L };
}

// ---------- paginar y dibujar una hoja ----------
const HEAD_H = (size) => lh(size - 0.4) + 2.6;   // título del recuadro
function sheetHeader(doc, sheet, y0, measure, draw) {
  // etiqueta · título (puede ocupar 2-3 líneas) · dónde está y fecha · raya
  const tsz = 19;
  const tl = wrapRuns([{ t: sheet.title || 'Sin título', f: 'b' }], CW, tsz, measure);
  let y = y0;
  const [kc, , pill] = KIND[sheet.kind] || KIND.quick;
  if (draw) {
    doc.setFont(...F.b); doc.setFontSize(7.2);
    const pw = doc.getTextWidth(pill) + 0.45 * pill.length + 5;
    doc.setFillColor(kc); doc.roundedRect(PAGE.ml, y, pw, 5, 2.5, 2.5, 'F');
    doc.setTextColor('#ffffff'); doc.text(pill, PAGE.ml + 2.5, y + 3.5, { charSpace: 0.45 });
    if (sheet.updatedAt) { doc.setFont(...F.r); doc.setFontSize(8); doc.setTextColor(MUTED); doc.text(`Actualizada: ${fmtDate(sheet.updatedAt)}`, PAGE.w - PAGE.mr, y + 3.5, { align: 'right' }); }
  }
  y += 7.4;
  for (const segs of tl) { if (draw) drawLine(doc, segs, PAGE.ml, y, tsz, { text: '#111827', strong: '#111827' }); y += lh(tsz) * 0.96; }
  if (sheet.where) {
    const wl = wrapRuns([{ t: sheet.where, f: 'r' }], CW, 9.5, measure).slice(0, 2);
    for (const segs of wl) { if (draw) drawLine(doc, segs, PAGE.ml, y + 0.4, 9.5, { text: MUTED }); y += lh(9.5); }
  }
  y += 2;
  if (draw) { doc.setDrawColor(kc); doc.setLineWidth(0.7); doc.line(PAGE.ml, y, PAGE.ml + 26, y); doc.setDrawColor('#e5e7eb'); doc.setLineWidth(0.25); doc.line(PAGE.ml + 26, y, PAGE.w - PAGE.mr, y); }
  return y + 4.5;
}
/**
 * Coloca la hoja en páginas. Con draw = false solo cuenta las páginas (para elegir la letra).
 * Devuelve { pages, starts: [{title, k, page}] }.
 */
function placeSheet(doc, sheet, lay, { size, measure, draw, firstPage, reserve = 0 }) {
  let page = firstPage;
  let y = sheetHeader(doc, sheet, PAGE.mt, measure, draw);
  const idxY = y; // v2.23.0: aquí va el índice de la hoja (se dibuja al final, cuando se sabe dónde cae cada sección)
  y += reserve;
  const starts = [];
  const newPage = () => { page++; if (draw) doc.addPage(); y = PAGE.mt + 2; };
  const ctxPre = { c: COLORS.gen[1], colors: { text: INK, strong: INK, strongText: INK, mark: MUTED, rule: '#e5e7eb' } };
  for (const it of lay.pre) {
    if (y + it.h > BOTTOM) newPage();
    if (draw) it.draw(doc, PAGE.ml, y, CW, ctxPre);
    y += it.h;
  }
  if (lay.pre.length) y += 2;
  const avail = BOTTOM - PAGE.mt - 2;
  if (sheet.kind && sheet.kind !== 'quick') return { ...placePlain(doc, sheet, lay, { size, draw, newPage: () => { newPage(); return y; }, getY: () => y, setY: (v) => { y = v; }, getPage: () => page, firstPage, starts }), idxY };
  for (const b of lay.blocks) {
    const [bg, c, strongText] = COLORS[b.k] || COLORS.gen;
    const ctx = { c, colors: { text: INK, strong: b.k === 'treat' ? strongText : INK, strongText, mark: c, rule: mix(c, 0.72) } };
    const headH = HEAD_H(size);
    const total = PAD.t + headH + b.items.reduce((a, x) => a + x.h, 0) + PAD.b;
    const room = BOTTOM - y;
    // sin cortar un bloque si cabe entero en la página siguiente (y no es enorme); nunca el título solo al final
    if (total > room && (total <= avail * 0.62 || room < PAD.t + headH + (b.items[0]?.h || 0) + PAD.b + 2)) newPage();
    starts.push({ title: b.title, k: b.k, page, y, level: b.level || 2 });
    // segmentos: trozos del bloque en cada página
    let segStart = y, first = true, i = 0;
    const items = b.items;
    while (i < items.length || first) {
      const segTop = y;
      const placed = [];
      let yy = y + PAD.t + (first ? headH : 0);
      while (i < items.length && (yy + items[i].h <= BOTTOM - PAD.b || !placed.length && yy + items[i].h > BOTTOM - PAD.b && yy <= PAGE.mt + 2 + PAD.t + headH + 0.1)) { placed.push([items[i], yy]); yy += items[i].h; i++; }
      if (!placed.length && i < items.length) { newPage(); continue; } // no cabe ni uno: a la página siguiente
      const segH = yy + PAD.b - segTop;
      if (draw) {
        doc.setFillColor(bg); doc.roundedRect(PAGE.ml, segTop, CW, segH, 2.2, 2.2, 'F');
        doc.setFillColor(c); doc.roundedRect(PAGE.ml, segTop, 1.6, segH, 0.8, 0.8, 'F');
        if (first) {
          const ty = segTop + PAD.t;
          doc.setFillColor(c); doc.circle(PAGE.ml + PAD.l + 1.1, ty + lh(size - 0.4) * 0.5, 1.05, 'F');
          doc.setFont(...F.b); doc.setFontSize(size - 0.4); doc.setTextColor(c);
          doc.text(b.title.toUpperCase(), PAGE.ml + PAD.l + 3.6, ty + (size - 0.4) * PT * 0.98, { charSpace: 0.25, baseline: 'alphabetic' });
        } else {
          doc.setFont(...F.i); doc.setFontSize(7.5); doc.setTextColor(mix(c, 0.25));
          doc.text(`${b.title} (sigue)`, PAGE.w - PAGE.mr - PAD.r, segTop + 2.6, { align: 'right' });
        }
        for (const [it, iy] of placed) it.draw(doc, PAGE.ml + PAD.l, iy, CW - PAD.l - PAD.r, ctx);
      }
      y = segTop + segH + 2.8;
      first = false;
      if (i < items.length) newPage();
      void segStart;
    }
  }
  return { pages: page - firstPage + 1, starts, idxY };
}

/** Apuntes y prerredactados: títulos de sección (H1/H2) con una raya de color y el contenido a todo el ancho, sin recuadros */
function placePlain(doc, sheet, lay, { size, draw, newPage, getY, setY, getPage, firstPage, starts }) {
  const [kc, kd] = KIND[sheet.kind] || KIND.note;
  const ctx = { c: kc, colors: { text: INK, strong: INK, strongText: kd, mark: kc, rule: '#e5e7eb' } };
  for (const b of lay.blocks) {
    const hs = b.level === 1 ? size + 3.2 : size + 2;
    const hH = lh(hs) + 3.4;
    let y = getY();
    // el título nunca solo al final de la página
    if (y + hH + (b.items[0]?.h || 0) > BOTTOM) { newPage(); y = getY(); }
    if (y > PAGE.mt + 4) y += 1.6;
    starts.push({ title: b.title, k: 'gen', page: getPage(), y, level: b.level || 2 });
    if (draw) {
      doc.setFont(...F.b); doc.setFontSize(hs); doc.setTextColor(kd);
      const tl = doc.splitTextToSize(b.title, CW);
      doc.text(tl[0], PAGE.ml, y + hs * PT * 0.98);
      doc.setDrawColor(kc); doc.setLineWidth(b.level === 1 ? 0.6 : 0.35); doc.line(PAGE.ml, y + lh(hs) + 1, PAGE.ml + (b.level === 1 ? CW : 22), y + lh(hs) + 1);
    }
    y += hH;
    for (const it of b.items) {
      if (y + it.h > BOTTOM && y > PAGE.mt + 4) { newPage(); y = getY(); }
      if (draw) it.draw(doc, PAGE.ml, y, CW, ctx);
      y += it.h;
    }
    setY(y + 1.4);
  }
  return { pages: getPage() - firstPage + 1, starts };
}

// ---------- v2.23.0: índice dentro de la hoja (enlazado) ----------
/** Apuntes y prerredactados: recuadro «Contenido» con las secciones (H1 y H2) y su página */
function tocEntries(blocks) {
  let list = blocks.map((b, i) => ({ i, title: b.title, level: b.level || 2 }));
  if (list.length > 30 && list.some((e) => e.level === 1)) list = list.filter((e) => e.level === 1);
  return list.slice(0, 40);
}
/** Marcadores de las secciones (los H2 dentro de su H1) */
function outlineSections(doc, parent, starts) {
  let h1 = null;
  for (const st of starts) {
    if (st.level === 1) h1 = doc.outline.add(parent, st.title, { pageNumber: st.page });
    else doc.outline.add(h1 || parent, st.title, { pageNumber: st.page });
  }
}

// ---------- imágenes: a JPEG (fondo blanco) para el PDF ----------
async function prepImages(htmls, getImage) {
  const ids = new Set();
  for (const h of htmls) for (const m of String(h || '').matchAll(/data-file="([^"]+)"/g)) ids.add(m[1]);
  const out = new Map();
  for (const id of ids) {
    try {
      const blob = await getImage(id);
      if (!blob || !/^image\//.test(blob.type || 'image/')) continue;
      const bmp = await createImageBitmap(blob);
      const k = Math.min(1, 1800 / bmp.width);
      const w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
      const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(bmp, 0, 0, w, h);
      const ow = bmp.width;
      bmp.close?.();
      out.set(id, { data: cv.toDataURL('image/jpeg', 0.86), w, h, ow });
    } catch (e) { console.warn('PDF: imagen', id, e); }
  }
  return out;
}

// ---------- portada con el índice (varias hojas): una sola página arriba ----------
const BAND = 58; // alto de la franja de color de la primera página
function drawCover(doc, { title, scope, count, unit, line }) {
  doc.setFillColor(AMBER); doc.rect(0, 0, PAGE.w, BAND, 'F');
  doc.setFillColor(AMBER_INK); doc.rect(0, BAND, PAGE.w, 1.6, 'F');
  // círculos suaves de adorno a la derecha
  doc.setFillColor(mix(AMBER, 0.12)); doc.circle(PAGE.w - 18, 12, 30, 'F');
  doc.setFillColor(mix(AMBER, 0.2)); doc.circle(PAGE.w - 4, 46, 16, 'F');
  doc.setTextColor('#ffffff');
  doc.setFont(...F.b); doc.setFontSize(7.8); doc.text('DR.FOLIO', PAGE.ml + 2, 15, { charSpace: 1.4 });
  doc.setFontSize(27);
  let tl = doc.splitTextToSize(title, CW - 30), sy = 40;
  if (tl.length === 1) doc.text(tl[0], PAGE.ml + 2, 31);
  else { // título largo: dos líneas, un poco más pequeño
    doc.setFontSize(21); tl = doc.splitTextToSize(title, CW - 30);
    if (tl.length > 2) { let t2 = tl[1]; while (t2.length > 3 && doc.getTextWidth(`${t2}…`) > CW - 30) t2 = t2.slice(0, -1); tl = [tl[0], `${t2}…`]; }
    if (tl.length === 1) doc.text(tl[0], PAGE.ml + 2, 31);
    else { doc.text(tl, PAGE.ml + 2, 24, { lineHeightFactor: 1.1 }); sy = 43; }
  }
  if (scope) { doc.setFont(...F.sb); doc.setFontSize(12); doc.text(doc.splitTextToSize(scope, CW - 30)[0], PAGE.ml + 2, sy); }
  doc.setFont(...F.r); doc.setFontSize(9); doc.setTextColor(mix(AMBER, 0.75));
  doc.text(line || `${count} ${count === 1 ? unit[0] : unit[1]}  ·  ${fmtDate(Date.now())}`, PAGE.ml + 2, 51.5);
}
var IDX = { first: BAND + 9, top: PAGE.mt + 4, head: 9, group: 10.5, row: 7.2, sec: 5.2 };
const sameTitle = (a, b) => norm(a).trim() === norm(b).trim();
function indexPages(groups, flat = false) {
  let pages = 1, y = IDX.first + IDX.head;
  if (flat) { // un solo documento: solo sus secciones
    for (const sc of groups[0].items[0].secs) { const h = sc.big ? IDX.row : IDX.sec; if (y + h > BOTTOM) { pages++; y = IDX.top; } y += h; }
    return pages;
  }
  for (const g of groups) {
    if (y + IDX.group + IDX.row > BOTTOM) { pages++; y = IDX.top; }
    y += IDX.group;
    for (const it of g.items) {
      if (y + IDX.row > BOTTOM) { pages++; y = IDX.top; }
      y += IDX.row;
      for (let k = 0; k < (it.secs || []).length; k++) { if (y + IDX.sec > BOTTOM) { pages++; y = IDX.top; } y += IDX.sec; }
      if ((it.secs || []).length) y += 1.6;
    }
    y += 3;
  }
  return pages;
}
function fitText(t, f, sz, maxW, measure) {
  if (measure(t, f, sz) <= maxW) return t;
  while (t.length > 3 && measure(`${t}…`, f, sz) > maxW) t = t.slice(0, -1);
  return `${t}…`;
}
function leader(doc, x1, x2, y, col) {
  if (x2 - x1 < 3) return;
  doc.setDrawColor(col); doc.setLineWidth(0.22); doc.setLineDashPattern([0.25, 1.2], 0);
  doc.line(x1, y, x2, y); doc.setLineDashPattern([], 0);
}
function drawIndex(doc, groups, firstPage, measure, mixed = false, flat = false) {
  let page = firstPage, y = IDX.first;
  doc.setPage(page);
  doc.setFont(...F.b); doc.setFontSize(8); doc.setTextColor(AMBER_INK);
  doc.text('ÍNDICE', PAGE.ml, y + 3.6, { charSpace: 1 });
  doc.setFont(...F.r); doc.setFontSize(7.6); doc.setTextColor('#9ca3af');
  doc.text('Toca un título para ir a él', PAGE.w - PAGE.mr, y + 3.6, { align: 'right' });
  y += IDX.head;
  const next = () => { page++; doc.setPage(page); y = IDX.top; };
  const R = PAGE.w - PAGE.mr;
  if (flat) { // un solo documento: sus secciones, las principales como filas grandes
    const R0 = PAGE.w - PAGE.mr;
    for (const sc of groups[0].items[0].secs) {
      const h = sc.big ? IDX.row : IDX.sec;
      if (y + h > BOTTOM) next();
      const pn = sc.page ? String(sc.page) : '';
      if (sc.big) {
        doc.setFont(...F.b); doc.setFontSize(10.6); const pw = doc.getTextWidth(pn);
        const x0 = PAGE.ml + 6;
        const t = fitText(sc.title, 'sb', 10.6, R0 - x0 - pw - 10, measure);
        doc.setFillColor(sc.c || AMBER); doc.circle(PAGE.ml + 3, y + 3.5, 0.95, 'F');
        doc.setFont(...F.sb); doc.setFontSize(10.6); doc.setTextColor('#111827'); doc.text(t, x0, y + 4.8);
        leader(doc, x0 + measure(t, 'sb', 10.6) + 2, R0 - pw - 2, y + 4.6, '#c3c9d1');
        doc.setFont(...F.b); doc.setFontSize(10.6); doc.setTextColor(AMBER_INK); doc.text(pn, R0, y + 4.8, { align: 'right' });
      } else {
        const x = PAGE.ml + 11;
        doc.setFont(...F.r); doc.setFontSize(9); const spw = doc.getTextWidth(pn);
        const st = fitText(sc.title, 'r', 9, R0 - x - spw - 8, measure);
        doc.setDrawColor('#d1d5db'); doc.setLineWidth(0.25); doc.line(x - 3, y + 2.6, x - 1.4, y + 2.6);
        doc.setTextColor('#4b5563'); doc.text(st, x, y + 3.7);
        leader(doc, x + measure(st, 'r', 9) + 2, R0 - spw - 2, y + 3.5, '#e1e4e8');
        doc.setTextColor('#9ca3af'); doc.text(pn, R0, y + 3.7, { align: 'right' });
      }
      if (sc.page) doc.link(PAGE.ml, y, CW, h, { pageNumber: sc.page, top: Math.max(0, (sc.y || 0) - 3) });
      y += h;
    }
    return;
  }
  for (const g of groups) {
    if (y + IDX.group + IDX.row > BOTTOM) next();
    // carpeta: franja suave con el nº de documentos
    doc.setFillColor(mix(AMBER, 0.9)); doc.roundedRect(PAGE.ml, y, CW, 7.4, 2, 2, 'F');
    doc.setFillColor(AMBER); doc.roundedRect(PAGE.ml, y, 1.4, 7.4, 0.7, 0.7, 'F');
    doc.setFont(...F.b); doc.setFontSize(9.6); doc.setTextColor(AMBER_INK);
    doc.text(fitText(g.name, 'b', 9.6, CW - 30, measure), PAGE.ml + 5, y + 5);
    doc.setFont(...F.sb); doc.setFontSize(8.4);
    doc.text(String(g.items.length), R - 4, y + 5, { align: 'right' });
    doc.link(PAGE.ml, y, CW, 7.4, { pageNumber: g.items[0].page });
    y += IDX.group;
    for (const it of g.items) {
      if (y + IDX.row > BOTTOM) next();
      const [kc, kd] = KIND[it.kind || 'quick'] || KIND.note;
      const pn = String(it.page);
      doc.setFont(...F.b); doc.setFontSize(10.6);
      const pw = doc.getTextWidth(pn);
      const tag = mixed && it.kind === 'quick' ? 'HOJA DE ATAQUE' : '';
      doc.setFont(...F.b); doc.setFontSize(6.2);
      const tagW = tag ? doc.getTextWidth(tag) + 0.3 * tag.length + 4 : 0;
      const x0 = PAGE.ml + 6;
      const t = fitText(it.title || 'Sin título', 'sb', 10.6, R - x0 - pw - 10 - (tag ? tagW + 2 : 0), measure);
      const tw = measure(t, 'sb', 10.6);
      doc.setFillColor(kc); doc.circle(PAGE.ml + 3, y + 3.5, 0.95, 'F');
      doc.setFont(...F.sb); doc.setFontSize(10.6); doc.setTextColor('#111827'); doc.text(t, x0, y + 4.8);
      let lx = x0 + tw + 2;
      if (tag) {
        doc.setFillColor(KIND.quick[0]); doc.roundedRect(lx, y + 1.7, tagW, 3.8, 1.9, 1.9, 'F');
        doc.setFont(...F.b); doc.setFontSize(6.2); doc.setTextColor('#ffffff'); doc.text(tag, lx + 2, y + 4.4, { charSpace: 0.3 });
        lx += tagW + 2;
      }
      leader(doc, lx, R - pw - 2, y + 4.6, '#c3c9d1');
      doc.setFont(...F.b); doc.setFontSize(10.6); doc.setTextColor(kd); doc.text(pn, R, y + 4.8, { align: 'right' });
      doc.link(PAGE.ml, y, CW, IDX.row, { pageNumber: it.page });
      y += IDX.row;
      // secciones de cada apunte, enlazadas a su altura
      for (const sc of it.secs || []) {
        if (y + IDX.sec > BOTTOM) next();
        const l1 = sc.level === 1;
        const x = PAGE.ml + (l1 ? 10 : 15), sz = l1 ? 9 : 8.6, f = l1 ? 'r' : 'r';
        const spn = sc.page ? String(sc.page) : '';
        doc.setFont(...F.r); doc.setFontSize(8.6);
        const spw = doc.getTextWidth(spn);
        const st = fitText(sc.title, f, sz, R - x - spw - 8, measure);
        const stw = measure(st, f, sz);
        if (!l1) { doc.setDrawColor('#d1d5db'); doc.setLineWidth(0.25); doc.line(x - 3, y + 2.6, x - 1.4, y + 2.6); }
        doc.setFont(...F[f]); doc.setFontSize(sz); doc.setTextColor(l1 ? '#374151' : '#6b7280'); doc.text(st, x, y + 3.7);
        leader(doc, x + stw + 2, R - spw - 2, y + 3.5, '#e1e4e8');
        doc.setFont(...F.r); doc.setFontSize(8.6); doc.setTextColor('#9ca3af'); doc.text(spn, R, y + 3.7, { align: 'right' });
        if (sc.page) doc.link(PAGE.ml + 6, y, CW - 6, IDX.sec, { pageNumber: sc.page, top: Math.max(0, (sc.y || 0) - 3) });
        y += IDX.sec;
      }
      if ((it.secs || []).length) y += 1.6;
    }
    y += 3;
  }
}

/**
 * Crea el PDF.
 * sheets: [{ id, title, where, group, updatedAt, html }] (en el orden del índice)
 * opts: { title, scope, getImage(fileId) → Blob, snippet(id) → {title, html} }
 * Devuelve un Blob application/pdf.
 */
export async function buildQuickPdf(sheets, { title = 'Hojas de ataque', scope = '', unit = ['hoja de ataque', 'hojas de ataque'], getImage, snippet,
  size = 'a4', bw = false, index = true, withImages = true } = {}) {
  BW = !!bw; setGeometry(size);
  const kinds = new Set(sheets.map((x) => x.kind || 'quick'));
  [AMBER, AMBER_INK] = KIND[kinds.size === 1 ? [...kinds][0] : 'note'];
  const lib = await loadLib();
  const doc = newDoc(lib);
  const measure = makeMeasure(doc);
  const images = withImages ? await prepImages(sheets.map((s) => s.html), getImage || (async () => null)) : new Map();
  const multi = sheets.length > 1;
  doc.setProperties({ title: multi ? `${title}${scope ? ` · ${scope}` : ''}` : `${sheets[0]?.title || 'Sin título'}`, creator: 'Dr.Folio', subject: title });

  // grupos del índice (por carpeta, en el orden en que llegan)
  const groups = [];
  for (const s of sheets) {
    const name = s.group || 'Sin carpeta';
    let g = groups.find((x) => x.name === name);
    if (!g) groups.push(g = { name, items: [] });
    g.items.push(s);
  }
  // 1) maquetar cada documento (letra, imágenes, índice propio) antes de numerar las páginas
  for (const s of sheets) {
    const plain = (s.kind || 'quick') !== 'quick';
    // letra 10 pt e imágenes a todo el ancho; una hoja de ataque, si le falta poco para caber en una página, un poco más pequeñas
    let size = 10, lay = layoutSheet(s.html, { size, measure, images, snippet, plain });
    const reserveOf = () => 0; // v2.26.0: el índice va siempre en su propia página, nunca en la primera de contenido
    if (!plain && placeSheet(doc, s, lay, { size, measure, draw: false, firstPage: 1, reserve: reserveOf(lay) }).pages > 1) {
      for (const [sz, k] of [[9.6, 0.85], [9.3, 0.72], [9, 0.6]]) {
        const l2 = layoutSheet(s.html, { size: sz, measure, images, snippet, imgK: k });
        if (placeSheet(doc, s, l2, { size: sz, measure, draw: false, firstPage: 1, reserve: reserveOf(l2) }).pages === 1) { size = sz; lay = l2; break; }
      }
    }
    s._size = size; s._lay = lay; s._reserve = reserveOf(lay);
    // índice general: las secciones de apuntes y prerredactados (las hojas de ataque, solo su título)
    const toc = lay.blocks.length >= 2 ? tocEntries(lay.blocks).filter((e) => !(e.level === 1 && sameTitle(e.title, s.title))) : [];
    if (multi) s.secs = plain ? toc.slice(0, 15).map((e) => ({ ...e })) : [];
    else s.secs = toc.map((e) => ({ ...e, big: !plain || e.level === 1 || !toc.some((x) => x.level === 1),
      c: plain ? null : (COLORS[lay.blocks[e.i].k] || COLORS.gen)[1] }));
  }
  let page = 1;
  const meta = {}; // página → título de la hoja (pie)
  let idxFirst = 0;
  // v2.26.0: un solo documento con ≥ 2 secciones también lleva portada + índice en una página aparte
  const one = !multi && sheets[0] && sheets[0].secs.length >= 2 ? sheets[0] : null;
  const paged = index && (multi || !!one);
  if (paged) {
    if (one) {
      const kl = { quick: 'Hoja de ataque', note: 'Apunte', snippet: 'Prerredactado' }[one.kind || 'quick'];
      drawCover(doc, { title: one.title || 'Sin título', scope: one.where || '', line: `${kl}${one.updatedAt ? `  ·  Actualizada: ${fmtDate(one.updatedAt)}` : ''}` });
    } else drawCover(doc, { title, scope, count: sheets.length, unit }); // portada e índice en la misma página
    const ip = indexPages(groups, !!one);
    idxFirst = 1;
    meta[1] = { index: true };
    for (let i = 1; i < ip; i++) { doc.addPage(); meta[1 + i] = { index: true }; }
    page = ip;
  }
  if (paged) doc.outline.add(null, 'Índice', { pageNumber: idxFirst });
  const groupNodes = new Map();
  for (const s of sheets) {
    const { _size: size, _lay: lay } = s;
    if (paged || s !== sheets[0]) { doc.addPage(); page++; }
    s.page = page;
    const res = placeSheet(doc, s, lay, { size, measure, draw: true, firstPage: page, reserve: s._reserve });
    for (let p = page; p < page + res.pages; p++) meta[p] = { title: s.title, kc: (KIND[s.kind || 'quick'] || KIND.note)[0] };
    for (const sc of s.secs) { const st = res.starts[sc.i]; if (st) { sc.page = st.page; sc.y = st.y; } }
    // marcadores: (carpeta ›) documento › secciones
    let parent = null;
    if (multi) {
      const gname = s.group || 'Sin carpeta';
      if (!groupNodes.has(gname)) groupNodes.set(gname, doc.outline.add(null, gname, { pageNumber: page }));
      parent = doc.outline.add(groupNodes.get(gname), s.title || 'Sin título', { pageNumber: page });
    }
    outlineSections(doc, parent, res.starts);
    page += res.pages - 1;
  }
  if (paged) drawIndex(doc, groups, idxFirst, measure, kinds.size > 1, !!one);

  // pie de página: «Dr.Folio · hoja» · «Índice» (enlace) · nº de página
  const total = doc.getNumberOfPages();
  for (let p = 1; p <= total; p++) {
    doc.setPage(p);
    const m = meta[p] || {};
    if (m.cover) continue;
    const y = PAGE.h - 9;
    doc.setDrawColor('#eceef1'); doc.setLineWidth(0.2); doc.line(PAGE.ml, y - 4, PAGE.w - PAGE.mr, y - 4);
    doc.setFont(...F.r); doc.setFontSize(7.6); doc.setTextColor('#9ca3af');
    const left = m.index ? 'Dr.Folio · Índice' : `Dr.Folio · ${m.title || 'Sin título'}`;
    doc.text(doc.splitTextToSize(left, CW - 50)[0], PAGE.ml, y);
    doc.setFont(...F.sb); doc.setTextColor(AMBER_INK); doc.text(`${p}`, PAGE.w - PAGE.mr - doc.getTextWidth(` / ${total}`) - 0.3, y, { align: 'right' });
    doc.setFont(...F.r); doc.setTextColor('#9ca3af'); doc.text(` / ${total}`, PAGE.w - PAGE.mr, y, { align: 'right' });
    if (p > 1 || !paged) { doc.setFillColor(m.kc || AMBER); doc.rect(0, 0, PAGE.w, 1.3, 'F'); } // fina franja de color arriba
    if (paged && !m.index) {
      doc.setFont(...F.sb); doc.setTextColor(AMBER);
      const t = '↑ Índice', tw = doc.getTextWidth(t);
      const x = PAGE.w - PAGE.mr - 22 - tw;
      doc.text(t, x, y);
      doc.link(x - 2, y - 4, tw + 4, 6, { pageNumber: idxFirst });
    }
  }
  return doc.output('blob');
}
