// Fármacos mencionados en notas y prerredactados (v1.58.0).
// Índice de nombres (principio activo + marcas) precalculado y detección en el texto, sin tildes ni mayúsculas,
// por palabras completas. Sin Firebase: el índice se construye con la lista de fichas que se le pase
// (pruebas: node tools/tests/druglinks.test.mjs). El marcado en el DOM es solo de vista: nunca se guarda.

const DIAC = /[̀-ͯ]/g;
/** Minúsculas sin tildes, carácter a carácter (misma longitud que el original: los índices coinciden) */
function foldSame(s) {
  let out = '';
  for (const c of String(s || '')) {
    let f = c.normalize('NFD').replace(DIAC, '').toLowerCase();
    if (f.length !== c.length) f = c.toLowerCase();
    if (f.length !== c.length) f = c;
    out += f;
  }
  return out;
}
const WORD = /[\p{L}\p{N}]+/gu;
const words = (s) => foldSame(s).match(WORD) || [];
/** Nombre → clave («Ácido Acetilsalicílico®» → «acido acetilsalicilico») */
export const nameKey = (s) => words(s).join(' ');
const letters = (k) => (k.match(/\p{L}/gu) || []).length;

/** Palabras sueltas que no se marcan aunque sean el nombre de una ficha (formas, envases…) */
const STOP = new Set(['normal', 'forte', 'retard', 'plus', 'flas', 'flash', 'mini', 'junior', 'infantil', 'adultos', 'gotas', 'crema',
  'jarabe', 'solucion', 'suero', 'sueros', 'vacuna', 'vacunas', 'agua', 'gel', 'spray', 'comprimidos', 'capsulas', 'sobres', 'parche', 'parches',
  'pomada', 'colirio', 'ampolla', 'ampollas', 'vial', 'viales', 'oral', 'nasal', 'rectal', 'topico', 'topica', 'dolor', 'fiebre', 'tos']);
export const MIN_LETTERS = 4;
const MAX_WORDS = 5;

/**
 * Índice: Map clave → { id, name }. drugs = [{ id, name, brands[], profile }]; profile = perfil activo (sus fichas ganan si un nombre se repite).
 * Solo nombres de ≥ 4 letras. Ficha en la papelera o unida a otra: no entra.
 */
export function buildNameIndex(drugs = [], profile = '') {
  const map = new Map();
  const rank = (d) => ((d.profile || '') === (profile === 'ped' ? 'ped' : '') ? 0 : 1);
  const sorted = [...drugs].filter((d) => d && !d.trashed && !d.mergedInto).sort((a, b) => rank(a) - rank(b));
  let maxWords = 1;
  for (const d of sorted) {
    for (const raw of [d.name, ...(Array.isArray(d.brands) ? d.brands : [])]) {
      const k = nameKey(raw);
      if (!k || letters(k) < MIN_LETTERS || STOP.has(k) || map.has(k)) continue;
      const n = k.split(' ').length;
      if (n > MAX_WORDS) continue;
      map.set(k, { id: d.id, name: d.name || String(raw) });
      if (n > maxWords) maxWords = n;
    }
  }
  return { map, maxWords };
}

const GAP = /^[ \t \-/]{1,3}$/;
/** Menciones en un texto: [{ start, end, id, name }] (la más larga gana; palabras completas) */
export function findDrugMentions(text, index) {
  if (!index || !index.map.size || !text) return [];
  const f = foldSame(text);
  const ws = [];
  for (const m of f.matchAll(WORD)) ws.push({ s: m.index, e: m.index + m[0].length, w: m[0] });
  const out = [];
  for (let i = 0; i < ws.length; i++) {
    for (let n = Math.min(index.maxWords, ws.length - i); n >= 1; n--) {
      let ok = true;
      for (let j = i; j < i + n - 1; j++) if (!GAP.test(text.slice(ws[j].e, ws[j + 1].s))) { ok = false; break; }
      if (!ok) continue;
      const hit = index.map.get(ws.slice(i, i + n).map((x) => x.w).join(' '));
      if (!hit) continue;
      out.push({ start: ws[i].s, end: ws[i + n - 1].e, id: hit.id, name: hit.name });
      i += n - 1;
      break;
    }
  }
  return out;
}

/** ¿Menciona el texto este fármaco? (para «Aparece en…») */
export function mentions(text, index, id) {
  return findDrugMentions(text, index).some((m) => m.id === id);
}

// ---------- DOM (solo vista) ----------
const SKIP = 'a, code, pre, .note-toc, .sec-copy, .fld, .drug-auto, .scale-auto, button, input, textarea, svg';
/** Quita el marcado automático (al editar, o antes de volver a marcar). cls = clase del marcado */
export function unmarkMentions(root, cls = 'drug-auto') {
  for (const sp of [...root.querySelectorAll(`span.${cls}`)]) {
    const p = sp.parentNode;
    sp.replaceWith(...sp.childNodes);
    p?.normalize();
  }
}
export const unmarkDrugMentions = (root) => unmarkMentions(root, 'drug-auto');
/**
 * Marca las menciones del índice en root; devuelve cuántas. v2.11.0: genérico (fármacos y escalas):
 * cls = clase del span, key = dataset (autoDrug → data-auto-drug), title(name) = texto al pasar el ratón.
 */
export function markMentions(root, index, { cls = 'drug-auto', key = 'autoDrug', title = (n) => `Ver ${n} (Vademécum)`, min = MIN_LETTERS } = {}) {
  unmarkMentions(root, cls);
  if (!index || !index.map.size) return 0;
  const walker = root.ownerDocument.createTreeWalker(root, 4 /* SHOW_TEXT */, {
    acceptNode: (n) => (n.data.trim().length < min || n.parentElement?.closest(SKIP) ? 2 /* REJECT */ : 1 /* ACCEPT */)
  });
  const list = [];
  while (walker.nextNode()) list.push(walker.currentNode);
  let count = 0;
  for (const t of list) {
    const ms = findDrugMentions(t.data, index);
    if (!ms.length) continue;
    const doc = t.ownerDocument;
    const parts = [];
    let last = 0;
    for (const m of ms) {
      if (m.start > last) parts.push(doc.createTextNode(t.data.slice(last, m.start)));
      const sp = doc.createElement('span');
      sp.className = cls;
      sp.dataset[key] = m.id;
      sp.setAttribute('role', 'button');
      sp.setAttribute('tabindex', '0');
      sp.title = title(m.name);
      sp.textContent = t.data.slice(m.start, m.end);
      parts.push(sp);
      last = m.end;
      count++;
    }
    if (last < t.data.length) parts.push(doc.createTextNode(t.data.slice(last)));
    t.replaceWith(...parts);
  }
  return count;
}
/** Marca las menciones de fármacos (span.drug-auto[data-auto-drug]) */
export const markDrugMentions = (root, index) => markMentions(root, index);

/** Índice genérico para otros nombres (escalas): entries = [{ id, name, terms[] }]; min = letras mínimas */
export function buildTermIndex(entries = [], min = 3) {
  const map = new Map();
  let maxWords = 1;
  for (const e of entries) {
    for (const raw of [e.name, ...(e.terms || [])]) {
      const k = nameKey(raw);
      if (!k || letters(k) + (k.match(/\d/g) || []).length < min || map.has(k)) continue;
      const n = k.split(' ').length;
      if (n > MAX_WORDS) continue;
      map.set(k, { id: e.id, name: e.name });
      if (n > maxWords) maxWords = n;
    }
  }
  return { map, maxWords };
}
