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
  protocols: { col: 'protocols', name: 'Protocolos', one: 'protocolo', One: 'Protocolo', icon: 'file-text', byPlace: true, sub: 'folder', subName: 'Carpeta', star: 'pinned', folders: 'protocols', defUse: 'consult' },
  consents: { col: 'consents', name: 'Consentimientos', one: 'consentimiento', One: 'Consentimiento', icon: 'signature', byPlace: true, sub: 'folder', subName: 'Carpeta', star: 'pinned', folders: 'consents', defUse: 'sign' },
  // v2.6.2: las hojas para el paciente usan la misma lista (solo PDF); las de texto antiguas se pintan aparte (patinfoui.js)
  sheets: { col: 'patientInfo', name: 'Hojas y consejos', one: 'hoja', One: 'Hoja', icon: 'file-heart', byPlace: true, placeOptional: true, sub: 'folder', subName: 'Carpeta', star: 'pinned', folders: 'sheets', defUse: 'print', langs: true },
  library: { col: 'library', name: 'Biblioteca', one: 'documento', One: 'Documento', icon: 'library-big', byPlace: false, sub: 'specialty', subName: 'Especialidad', star: 'favorite', offline: true }
};

/** v2.6.3 · Uso del documento (lo que se consulta, lo que se da al paciente, lo que se firma) */
export const USES = [
  { id: 'consult', name: 'Consulta', icon: 'book-open-text' },
  { id: 'print', name: 'Para imprimir', icon: 'printer' },
  { id: 'sign', name: 'Para firmar', icon: 'signature' }
];
export const useOf = (d, type) => USES.find((u) => u.id === d?.use) || USES.find((u) => u.id === DOC_TYPES[type]?.defUse) || USES[0];
/** Hojas para el paciente: idioma y para quién */
export const LANGS = [
  { id: 'es', name: 'Español' }, { id: 'en', name: 'Inglés' }, { id: 'fr', name: 'Francés' }, { id: 'ar', name: 'Árabe' },
  { id: 'ro', name: 'Rumano' }, { id: 'zh', name: 'Chino' }, { id: 'pt', name: 'Portugués' }, { id: 'ur', name: 'Urdu' },
  { id: 'bg', name: 'Búlgaro' }, { id: 'uk', name: 'Ucraniano' }, { id: 'other', name: 'Otro' }
];
export const langName = (id) => LANGS.find((l) => l.id === id)?.name || 'Español';
export const AUDIENCES = [{ id: '', name: 'Todos' }, { id: 'adult', name: 'Adultos' }, { id: 'ped', name: 'Pediatría' }];
/** Carpetas sugeridas para empezar (por especialidad); cada tipo, además, algunas propias */
export const SUGGESTED_FOLDERS = {
  common: ['Cardiología', 'Respiratorio', 'Digestivo', 'Neurología', 'Nefrología y urología', 'Endocrino y metabolismo', 'Infecciosas', 'Pediatría',
    'Ginecología y obstetricia', 'Traumatología y reumatología', 'Dermatología', 'ORL y oftalmología', 'Salud mental', 'Geriatría y paliativos'],
  protocols: ['Urgencias y emergencias', 'Soporte vital', 'Procedimientos', 'Organización y circuitos'],
  consents: ['Procedimientos', 'Cirugía menor', 'Pruebas diagnósticas', 'Sedación y anestesia'],
  sheets: ['Recomendaciones al alta', 'Dietas', 'Ejercicios', 'Cuidados', 'Prevención y vacunas']
};
/** Del nombre del archivo, la carpeta y las etiquetas que encajan («sca_pediatria.pdf» → Cardiología › SCA, pediatría) */
export function suggestFrom(fileName, paths = [], tagNames = []) {
  const txt = ` ${norm(String(fileName || '').replace(/\.pdf$/i, '').replace(/[_\-.]+/g, ' '))} `;
  const has = (name) => { const k = norm(name).trim(); return k.length >= 3 && txt.includes(` ${k} `) || (k.length >= 5 && txt.includes(k)); };
  let folder = '';
  for (const p of paths) { const last = p.split(' › ').slice(-1)[0]; if (has(last) && p.split(' › ').length > folder.split(' › ').filter(Boolean).length) folder = p; }
  const tags = tagNames.filter(has);
  return { folder, tags };
}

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
  if (T.defUse) x.use = USES.some((u) => u.id === d.use) ? d.use : T.defUse;
  if (T.langs) { x.lang = LANGS.some((l) => l.id === d.lang) ? d.lang : 'es'; x.audience = AUDIENCES.some((a) => a.id === d.audience) ? d.audience : ''; }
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
  return norm([d.title, d.folder, d.specialty, d.society, d.note, d.body, d.use ? USES.find((u) => u.id === d.use)?.name : '', d.lang && d.lang !== 'es' ? langName(d.lang) : '',
    d.audience === 'ped' ? 'pediatria' : d.audience === 'adult' ? 'adultos' : '', d.year || '', d.fileName, domainOf(d.url), ...(d.tags || []), d.kind ? libKind(d.kind).name : '', extra].join(' '));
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
    ...cleanDoc(d, 'sheets'), // v2.6.3: lugar, carpeta, etiquetas, uso, idioma, para quién, año, PDF, fijado…
    body: typeof d.body === 'string' ? d.body.slice(0, 400000) : '',
    uses: Number(d.uses) > 0 ? Math.round(Number(d.uses)) : 0,
    lastUsedAt: Number(d.lastUsedAt) > 0 ? Number(d.lastUsedAt) : 0
  };
}
export const sheetMatches = (d, words) => { const t = norm([d.title, d.folder, d.body, d.fileName, ...(d.tags || [])].join(' ')); return words.every((w) => t.includes(w)); };
/** Ids de las imágenes de una hoja (data-file en el HTML) */
export const sheetFileIds = (d) => [...String(d.html || '').matchAll(/data-file="([A-Za-z0-9_-]{1,128})"/g)].map((m) => m[1]).concat(d.fileId ? [d.fileId] : []);
