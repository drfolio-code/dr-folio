// Documentos con PDF o enlace (v1.79.0): Protocolos, Consentimientos y Biblioteca. Lógica sin DOM ni Firebase
// (pruebas en tools/tests/docs.test.mjs). La interfaz común está en docui.js.
// Datos (Firestore, users/{uid}/), todos opcionales salvo el título:
//   protocols/{id} { title, placeId ('' = Generales), folder ('Urgencias › Cardio'), tags[], year, url, fileId, fileName, fileSize, note, pinned, createdAt, updatedAt }
//   consents/{id}  { title, placeId, specialty, tags[], year, url, fileId, fileName, fileSize, note, pinned, createdAt, updatedAt }
//   library/{id}   { title, kind (guia|libro|articulo|web), society, year, specialty, tags[], url, fileId, fileName, fileSize, note, favorite, createdAt, updatedAt }
import { norm } from './util.js';
import { cleanUrl, domainOf } from './drugres.js';

export const LIB_KINDS = [
  { id: 'guia', name: 'Guía', many: 'Guías', icon: 'book-open-text' },
  { id: 'libro', name: 'Libro', many: 'Libros', icon: 'book' },
  { id: 'articulo', name: 'Artículo', many: 'Artículos', icon: 'newspaper' },
  { id: 'web', name: 'Web', many: 'Webs', icon: 'globe' }
];
export const libKind = (k) => LIB_KINDS.find((x) => x.id === k) || LIB_KINDS[0];

/** Cada colección: cómo se agrupa y qué campos tiene */
export const DOC_TYPES = {
  protocols: { col: 'protocols', name: 'Protocolos', one: 'protocolo', One: 'Protocolo', icon: 'file-text', byPlace: true, sub: 'folder', subName: 'Carpeta', star: 'pinned', folders: 'protocols' },
  consents: { col: 'consents', name: 'Consentimientos', one: 'consentimiento', One: 'Consentimiento', icon: 'signature', byPlace: true, sub: 'folder', subName: 'Carpeta', star: 'pinned', folders: 'consents' },
  // v2.6.2: las hojas para el paciente usan la misma lista (solo PDF); las de texto antiguas se pintan aparte (patinfoui.js)
  sheets: { col: 'patientInfo', name: 'Hojas y consejos', one: 'hoja', One: 'Hoja', icon: 'file-heart', byPlace: false, sub: 'folder', subName: 'Carpeta', star: 'pinned', folders: 'sheets' },
  library: { col: 'library', name: 'Biblioteca', one: 'documento', One: 'Documento', icon: 'library-big', byPlace: false, sub: 'specialty', subName: 'Especialidad', star: 'favorite', offline: true }
};

/** «Urgencias > Cardio / Arritmias» → «Urgencias › Cardio › Arritmias» */
export function cleanFolder(f = '') {
  return String(f || '').split(/\s*(?:›|>|\/|»)\s*/).map((x) => x.trim().replace(/\s+/g, ' ')).filter(Boolean).slice(0, 6).map((x) => x.slice(0, 60)).join(' › ');
}
export const folderParts = (f) => (cleanFolder(f) ? cleanFolder(f).split(' › ') : []);
/** Carpeta de un documento (v2.6.0: los consentimientos antiguos solo tenían especialidad: cuenta como carpeta) */
export const folderOfDoc = (d) => cleanFolder(d?.folder || d?.specialty || '');

const ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
const s = (v, n) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, n) : '');
/** Año válido (1950–2100) o 0 */
export function cleanYear(y) {
  const m = String(y ?? '').match(/(19[5-9]\d|20\d\d|2100)/);
  return m ? Number(m[1]) : 0;
}
export function cleanTags(t) {
  const arr = Array.isArray(t) ? t : typeof t === 'string' ? t.split(/[,;]/) : [];
  const out = [];
  for (const x of arr) { const v = s(x, 40); if (v && !out.some((o) => norm(o) === norm(v))) out.push(v); }
  return out.slice(0, 20);
}
/** Limpia un documento (al guardar y al restaurar una copia). type = 'protocols' | 'consents' | 'library' */
export function cleanDoc(d = {}, type = 'protocols') {
  const T = DOC_TYPES[type] || DOC_TYPES.protocols;
  const x = {
    title: s(d.title, 200),
    tags: cleanTags(d.tags),
    year: cleanYear(d.year),
    url: cleanUrl(d.url),
    fileId: typeof d.fileId === 'string' && ID_RE.test(d.fileId) ? d.fileId : '',
    fileName: s(d.fileName, 200),
    fileSize: Number(d.fileSize) > 0 ? Math.round(Number(d.fileSize)) : 0,
    note: typeof d.note === 'string' ? d.note.trim().slice(0, 1000) : ''
  };
  if (!x.fileId) { x.fileName = ''; x.fileSize = 0; }
  if (T.byPlace) x.placeId = typeof d.placeId === 'string' && (d.placeId === '' || ID_RE.test(d.placeId)) ? d.placeId : '';
  if (type !== 'library') x.folder = cleanFolder(d.folder);
  if (type !== 'protocols' && type !== 'sheets') x.specialty = s(d.specialty, 60);
  if (type === 'library') {
    x.kind = LIB_KINDS.some((k) => k.id === d.kind) ? d.kind : 'guia';
    x.society = s(d.society, 100);
    x.favorite = d.favorite === true;
  } else x.pinned = d.pinned === true;
  return x;
}

/** ¿Tiene más de 4 años? (año del documento y año actual) */
export const yearsOld = (d, now = Date.now()) => (d.year ? new Date(now).getFullYear() - d.year : 0);
export const isOld = (d, now = Date.now()) => yearsOld(d, now) > 4;
export const isStarred = (d, type) => !!d[DOC_TYPES[type]?.star || 'pinned'];

/** Texto en el que se busca (sin tildes ni mayúsculas) */
export function docText(d, extra = '') {
  return norm([d.title, d.folder, d.specialty, d.society, d.note, d.body, d.year || '', d.fileName, domainOf(d.url), ...(d.tags || []), d.kind ? libKind(d.kind).name : '', extra].join(' '));
}
export const docMatches = (d, words, extra = '') => { const t = docText(d, extra); return words.every((w) => t.includes(w)); };

const byTitle = (a, b) => (a.title || '').localeCompare(b.title || '', 'es', { sensitivity: 'base', numeric: true });
export const sortDocs = (list, type) => [...list].sort((a, b) => (isStarred(b, type) - isStarred(a, type)) || byTitle(a, b));

/** Subgrupos por carpeta o especialidad: [{key, label, items}] ('' primero, después por nombre) */
export function subGroups(items, type) {
  const key = DOC_TYPES[type]?.sub || 'folder';
  const m = new Map();
  for (const d of items) { const k = (key === 'folder' ? folderOfDoc(d) : d[key]) || ''; if (!m.has(k)) m.set(k, []); m.get(k).push(d); }
  return [...m.entries()].sort(([a], [b]) => (!a ? -1 : !b ? 1 : a.localeCompare(b, 'es', { sensitivity: 'base', numeric: true })))
    .map(([k, list]) => ({ key: k, label: k, items: sortDocs(list, type) }));
}

/** Etiquetas usadas, con su número, por nombre */
export function tagCounts(docs) {
  const m = new Map();
  for (const d of docs) for (const t of d.tags || []) { const k = norm(t); const x = m.get(k) || { name: t, n: 0 }; x.n++; m.set(k, x); }
  return [...m.values()].sort((a, b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }));
}
export const hasTag = (d, tag) => (d.tags || []).some((t) => norm(t) === norm(tag));
/** Valores distintos de un campo (carpetas, especialidades, sociedades) para sugerir */
export function distinct(docs, field) {
  const m = new Map();
  for (const d of docs) { const v = field === 'folder' ? folderOfDoc(d) : d[field]; if (v && !m.has(norm(v))) m.set(norm(v), v); }
  return [...m.values()].sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' }));
}
/** Línea para copiar: «Título (2021) — https://…» */
export function docLine(d) {
  return `${d.title || 'Sin título'}${d.year ? ` (${d.year})` : ''}${d.url ? ` — ${d.url}` : ''}`;
}
/** ¿Se puede guardar en el móvil? (PDF subido, o enlace: la persona elige el PDF descargado) */
export const directPdf = (url) => /\.pdf($|[?#])/i.test(url || '');
export const canKeepOffline = (d) => !!(d.fileId || d.url);

// ---------- Hojas para el paciente (Info paciente, v1.80.0) ----------
//   patientInfo/{id} { title, html (formato, se sanea al guardar y al restaurar), body (texto plano: buscar, copiar, campos),
//                      folder ('Respiratorio › Asma'), tags[], uses, lastUsedAt, createdAt, updatedAt }
/** Limpia una hoja (sin el HTML: lo sanea quien llama con sanitize() de editor.js) */
export function cleanSheet(d = {}) {
  return {
    title: s(d.title, 200),
    body: typeof d.body === 'string' ? d.body.slice(0, 400000) : '',
    folder: cleanFolder(d.folder),
    tags: cleanTags(d.tags),
    uses: Number(d.uses) > 0 ? Math.round(Number(d.uses)) : 0,
    lastUsedAt: Number(d.lastUsedAt) > 0 ? Number(d.lastUsedAt) : 0,
    // v2.6.0: una hoja puede ser un PDF listo para imprimir (en vez de texto)
    fileId: typeof d.fileId === 'string' && ID_RE.test(d.fileId) ? d.fileId : '',
    fileName: typeof d.fileId === 'string' && ID_RE.test(d.fileId) ? s(d.fileName, 200) : '',
    fileSize: typeof d.fileId === 'string' && ID_RE.test(d.fileId) && Number(d.fileSize) > 0 ? Math.round(Number(d.fileSize)) : 0,
    // v2.6.2: mismos datos que protocolos y consentimientos
    pinned: d.pinned === true, year: cleanYear(d.year), url: cleanUrl(d.url), note: typeof d.note === 'string' ? d.note.trim().slice(0, 1000) : ''
  };
}
export const sheetMatches = (d, words) => { const t = norm([d.title, d.folder, d.body, d.fileName, ...(d.tags || [])].join(' ')); return words.every((w) => t.includes(w)); };
/** Ids de las imágenes de una hoja (data-file en el HTML) */
export const sheetFileIds = (d) => [...String(d.html || '').matchAll(/data-file="([A-Za-z0-9_-]{1,128})"/g)].map((m) => m[1]).concat(d.fileId ? [d.fileId] : []);
