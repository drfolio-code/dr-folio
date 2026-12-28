// Dr.Folio — aplicación principal
import { OWNER_UID, APP_VERSION, LIMITS } from './config.js';
import { onAuth, login, logout, resetPassword, initDb, getMode, authError, auth } from './db.js';
import {
  store, startSync, stopSync, put, patch, remove, newId, setWriteErrorHandler, hasPending,
  childFolders, folderPath, descendantIds, flatFolders, liveNotes, tagByName, usageBytes, usageParts
} from './store.js';
import { compressImage, saveFile, fileUrl, fileBlob, deleteFile, revokeAll } from './files.js';
import { createEditor, escapeHtml, sanitize } from './editor.js';
import { el, $, $$, debounce, norm, shortDate, longDate, setEditedMeta, formatBytes, download } from './util.js';
import { toast, modal, prompt, confirm, menu, picker, colorPicker, modalOpen, initAutoTitles } from './ui.js';
import {
  initSnippets, newSnippet, openSnippet, closeSnippet, currentSnippet, flushSnippet, onSnippetsChange, pickSnippetText,
  snippetCard, snippetItemMenu, snippetMatches, snippetsForView, sortSnippets, allSnippets, moveSnippetTo,
  snipSort, setSnipSort, SNIP_SORTS, migrateCategories, copyText,
  onSnippetEditorChange, onSnippetSectionCopy, snippetImageOwner, isSnippetReading, copySnippet, snipPathText, dropFreshSnippet
} from './snippets.js';
import { SCALES, scaleById, AREAS as SCALE_AREAS } from './scales.js';
import { DOC_TYPES } from './docs.js';
import { snippetFileIds, htmlOf as snipHtml, bodyHash } from './snipbody.js';
import { GROUPS, MODULES, NAV_HOME, NAV_SEARCH, NAV_MORE, TAB_DEFAULT, modulesInOrder, hiddenModules, setModuleOrder, setModuleHidden, resetModules } from './modules.js';
import { initViewport, initTitles, fitTitle, screenInfo, zoomable } from './viewport.js';
import { initUpdates, checkForUpdate } from './update.js';
import { NOTE_AREAS, sameName, whereGoes, normName } from './notefolders.js';
import { SNIP_AREAS, embedFolderPath } from './snipfolders.js';
import { openImageViewer } from './imgviewer.js';
import { openPdfViewer, openNative } from './pdfviewer.js';
import { initBackup, openBackup, backupReminder, backupPublicReason, exportJson, progress, lastBackupAt } from './backup.js';
import {
  initBodies, bodyOf, loadBody, hasFreshBody, syncBodies, bodyState, bodiesAvailable, writeNote, deleteNoteDocs,
  isLegacy, deriveLight, pruneBodies, clearBodies, dropBody
} from './bodies.js';
import { legacyNotes, migrateNotes, snippetsToMigrate, migrateSnippets } from './migrate.js';
import { icon, iconOr } from './icons.js';
import { bump, forget, topUsed } from './usage.js';
import { initScales, scalesShown, clearScales, scaleCard, scaleSearch, scalesSettingsChanged, scalesCount } from './scaleui.js';
import { initPatients, patientsShown, clearPatients, patientsChanged, patientHomeAlert, patientAlertCount, patientCounts, openPatientList, patientSearch, patientCard, createPatient, patientsLoaded, lockPatientIds, checkUnlockRequests } from './patui.js';
import { initPhones, openPhones, phonesChanged, clearPhones, phoneSearch, phoneCard, createContact, phonesLoaded } from './phoneui.js';
import { placeFileIds } from './phones.js';
import * as offline from './offline.js';
import { initDocs, mountDocs, docsChanged, clearDocs, docSearch, docCard, editDoc, addPdfs, docsLoaded, docFileIds, openDoc } from './docui.js';
import { initPatInfo, patInfoShown, patInfoHidden, clearPatInfo, patInfoChanged, setPatInfoTab, flushPatInfo, piEditing, piReading, piFileIds, patInfoSearch, patInfoCard, createSheet, createConsent, patInfoLoaded, currentSheet, sheetRow, sheetUsed } from './patinfoui.js';
import { initKits, kitsShown, clearKits, kitsChanged, kitHomeAlert, kitAlertCount, kitAlerts, kitSearch, kitItemCard, createKitItem, setKitFlash } from './kitui.js';
import {
  initDrugs, newDrug, openDrug, closeDrug, currentDrug, flushDrug, onDrugsChange, refreshDrugBacklinks, drugCard, drugNote, drugItemMenu,
  drugsForView, moveDrugTo, addManyDrugs, importDrugs, emptyDrugTrash, mergeDuplicates, duplicateCount,
  scopeOk, pickDrug, onDrugEditorChange, drugImageOwner, isDrugReading, editFolderResources, TEMPLATE_URL, fetchAtcFor, hasSystemic, migrateDrugCalc, migrateDupPres, migrateAllPending, startFtAutoUpdate, resetDrugCalc, setDrugKg, openUnify, openFtAudit, openFtFill, openFtSyncAll,
  drugPopover, closeDrugPopover, detectIndex, drugDetectOn, setDrugDetect, peekPopover, drugPathText } from './drugs.js';
import { scaleIndex, findScaleMentions } from './scalelinks.js';
import { mergeResources, resFileIds } from './drugres.js';
import { reorgPending, openReorg, dismissReorg, createPedFolders, createStdFolders, pickFolderName, openAtcOrg, alsoHere } from './drugreorg.js';
import { liveTags, tagFilter, setTagFilter, toggleTagFilter, tagChip, manageTags, migrateDrugTags } from './drugtags.js';
import { drugMatches, rankDrugs, byName, liveDrugs, clearDrugBodies, drugProfile, setDrugProfile, profileView, profOf } from './drugbody.js';
import {
  startChat, stopChat, chatShown, unreadCount, chatReady, chatSearch, chatCard, chatFileIds, chatFilesInUse, fetchAllChat,
  settingsChanged, refreshChat, consumeShare, ttlDays, setTtl, TTL_OPTIONS, chatDraft
} from './chat.js';

// ====================== Estado ======================
const S = {
  view: { type: 'home', id: null },
  noteId: null,
  search: '',
  find: '',                                                           // texto de la búsqueda global (#/buscar)
  findFilter: 'all',                                                  // 'all' | id de SEARCH_SOURCES
  sideClosed: localStorage.getItem('drfolio.side') === 'closed',      // barra lateral plegada (ordenador)
  sort: localStorage.getItem('drfolio.sort') || 'updated',
  searchAll: false,                                                   // buscador: todas las notas en vez de la carpeta actual
  folderSort: localStorage.getItem('drfolio.folderSort') || 'manual',  // 'manual' | 'name'
  drugFolderSort: localStorage.getItem('drfolio.drugFolderSort') || 'name', // carpetas del Vademécum: 'manual' | 'name'
  layout: localStorage.getItem('drfolio.layout') || 'list',            // 'list' | 'grid'
  expanded: new Set(JSON.parse(localStorage.getItem('drfolio.expanded') || '[]')),
  dirty: false,
  loadedHtml: null,
  reading: false,                                                     // nota abierta en modo lectura
  bodyReady: false,                                                   // el contenido de la nota abierta ya está cargado (si no, no se edita ni se guarda)
  contentSearch: false,                                               // ordenador público: «Buscar también en el contenido» activado
  started: false,
  loggingOut: false
};
let editor = null;
let snipEditor = null; // el mismo editor, para los prerredactados
let drugEditor = null; // el mismo editor, para «Mis notas» de cada fármaco (Vademécum)

// ====================== Árboles de carpetas ======================
// El mismo explorador (ruta, carpetas, menús, arrastrar, buscar) sirve para Notas y para Prerredactados.
// Cada árbol describe dónde están sus carpetas, sus elementos y sus textos.
const TREES = {
  notes: {
    id: 'notes', col: 'folders', itemCol: 'notes', map: () => store.folders,
    root: 'notes', folder: 'folder', views: ['all', 'quick', 'pinned', 'recent', 'tag', 'trash'],
    rootHash: '#/notas', rootName: 'Apuntes', rootIcon: 'notebook-text',
    one: 'apunte', many: 'apuntes',
    items: () => liveNotes().filter((n) => !isAttachedQuick(n)),
    newItem: () => newNote(),
    matches: (n, words) => words.every((w) => searchable(n).includes(w)),
    sortItems: (list) => sortNotes(list),
    block: (list) => notesBlock(list),
    moveItem: (id, folderId) => moveNoteTo(id, folderId),
    folderSort: () => S.folderSort,
    sortValue: () => S.folderSort,
    setSort: (m) => { S.folderSort = m; localStorage.setItem('drfolio.folderSort', m); },
    sortOptions: [['manual', 'Orden manual'], ['name', 'Por nombre']],
    folderSelect: true,
    shortcuts: () => {
      const live = liveNotes();
      // v2.7.0: «Todos A-Z» (todos los temas con barra de letras) y «Actuación rápida»
      return [['arrow-down-a-z', 'Todos A-Z', live.length, 'all'], ['zap', 'Hojas de ataque', live.filter((n) => n.quick).length, 'quick'],
        ['pin', 'Fijados', live.filter((n) => n.pinned).length, 'pinned'], ['clock', 'Recientes', null, 'recent']];
    },
    extraActions: (folderId) => [el('button', { class: 'btn qa-new', type: 'button', onclick: () => newNote({ quick: true }) }, icon('zap'), ' Hoja de ataque')],
    menuExtra: (folderId) => {
      // v2.21.0: PDF con las hojas de ataque de la carpeta (y sus subcarpetas) o de todas
      const qs = quicksIn(folderId), ns = notesIn(folderId);
      const pdf = [
        ns.length ? { icon: 'file-down', label: `PDF de los apuntes (${ns.length})`, onClick: () => openQuickPdf(ns, { title: 'Apuntes', scope: scopeName(folderId) }) } : null,
        qs.length ? { icon: 'zap', label: `PDF de las hojas de ataque (${qs.length})`, onClick: () => openQuickPdf(qs, { title: 'Hojas de ataque', scope: folderId ? scopeName(folderId) : 'Todas' }) } : null
      ].filter(Boolean);
      return folderId ? pdf : [...pdf, { icon: 'folder-tree', label: 'Carpetas sugeridas (áreas y grupos)…', onClick: () => suggestNoteFolders() }];
    },
    txt: {
      Many: 'Apuntes', newBtn: '＋ Apunte', newOne: 'Nuevo apunte', newHere: 'Nuevo apunte aquí', folderHint: 'Nombre (p. ej. Urgencias)',
      loose: 'Apuntes sin carpeta', itemsHere: 'Apuntes', rootDest: 'sin carpeta',
      noFolders: 'Aún no tienes carpetas. Crea la primera con «＋ Carpeta» (p. ej. Urgencias).',
      onlySubs: 'No hay apuntes sueltos en esta carpeta (mira en sus subcarpetas).',
      emptyFolder: 'Carpeta vacía. Crea un apunte o una subcarpeta.',
      searchAll: 'Busca en tus apuntes', searchingAll: 'Buscando en todos los apuntes', searchAllBtn: 'Buscar en todos',
      noMatch: 'No hay apuntes que coincidan.'
    }
  },
  snippets: {
    id: 'snippets', col: 'snippetFolders', itemCol: 'snippets', map: () => store.snippetFolders,
    root: 'snippets', folder: 'sfolder', views: ['sall', 'sfav', 'sused', 'srecent', 'stag'],
    rootHash: '#/snippets', rootName: 'Prerredactados', rootIcon: 'clipboard-list',
    one: 'prerredactado', many: 'prerredactados',
    items: () => allSnippets(),
    newItem: () => newSnippetHere(),
    matches: (s, words) => snippetMatches(s, words),
    sortItems: (list) => sortSnippets(list),
    block: (list, opts) => snippetsBlock(list, opts),
    moveItem: (id, folderId) => moveSnippetTo(id, folderId),
    folderSort: () => (snipSort() === 'manual' ? 'manual' : 'name'),
    sortValue: () => snipSort(),
    setSort: (m) => setSnipSort(m),
    sortOptions: SNIP_SORTS,
    folderSelect: false, // el orden se elige arriba, en «Ordenar»
    menuExtra: (folderId) => {
      // v2.22.0: PDF de los prerredactados de la carpeta (y sus subcarpetas) o de todos
      const ss = snippetsUnder(folderId);
      const pdf = ss.length ? [{ icon: 'file-down', label: `PDF de los prerredactados (${ss.length})`, onClick: () => openQuickPdf(ss, { snip: true, scope: scopeName(folderId, store.snippetFolders) }) }] : [];
      return folderId ? pdf : [...pdf, { icon: 'folder-tree', label: 'Carpetas sugeridas…', onClick: () => suggestSnipFolders() }]; // v2.20.0
    },
    shortcuts: () => {
      const all = allSnippets();
      return [['clipboard-list', 'Todos', all.length, 'sall'], ['star', 'Favoritos', all.filter((s) => s.favorite).length, 'sfav'],
        ['flame', 'Más usados', null, 'sused'], ['clock', 'Recientes', null, 'srecent']];
    },
    txt: {
      Many: 'Prerredactados', newBtn: '＋ Prerredactado', newOne: 'Nuevo prerredactado', newHere: 'Nuevo prerredactado aquí',
      folderHint: 'Nombre (p. ej. Traumatología)',
      loose: 'Sin carpeta', itemsHere: 'Prerredactados', rootDest: '«Prerredactados» (sin carpeta)',
      noFolders: 'Aún no tienes carpetas. Crea la primera con «＋ Carpeta» (p. ej. Urgencias).',
      onlySubs: 'No hay prerredactados sueltos en esta carpeta (mira en sus subcarpetas).',
      emptyFolder: 'Carpeta vacía. Crea un prerredactado o una subcarpeta.',
      searchAll: 'Busca un prerredactado', searchingAll: 'Buscando en todos los prerredactados', searchAllBtn: 'Buscar en todos',
      noMatch: 'No hay prerredactados que coincidan.'
    }
  },
  // Vademécum (v1.18.0): carpetas por grupo terapéutico (p. ej. Analgésicos › AINE), elementos = fichas de fármacos
  drugs: {
    id: 'drugs', col: 'drugFolders', itemCol: 'drugs', map: () => profileView(store.drugFolders), // v1.32.0: solo las del perfil activo
    root: 'drugs', folder: 'dfolder', views: ['daz', 'dfav', 'drecent', 'dreview', 'dtrash'],
    rootHash: '#/vademecum', rootName: 'Vademécum', rootIcon: 'pill',
    one: 'fármaco', many: 'fármacos',
    items: () => liveDrugs().filter(scopeOk), // filtro por ámbito (AP / Urgencias / Montaña)
    newItem: () => newDrugHere(),
    matches: (d, words) => drugMatches(d, words),
    sortItems: (list) => list.sort(byName),
    block: (list, opts) => drugsBlock(list, opts),
    moveItem: (id, folderId) => moveDrugTo(id, folderId),
    folderSort: () => S.drugFolderSort,
    sortValue: () => S.drugFolderSort,
    setSort: (m) => { S.drugFolderSort = m; localStorage.setItem('drfolio.drugFolderSort', m); },
    sortOptions: [['manual', 'Orden manual'], ['name', 'Por nombre']],
    folderSelect: true,
    shortcuts: () => {
      const live = liveDrugs();
      const rev = live.filter((d) => d.reviewed === false).length;
      return [['star', 'Favoritos', live.filter((d) => d.favorite).length, 'dfav'], ['clock', 'Recientes', null, 'drecent'],
        ['arrow-down-a-z', 'A-Z', live.length, 'daz'], ...(rev ? [['triangle-alert', 'Por revisar', rev, 'dreview']] : [])];
    },
    // Botones extra del explorador y del menú ⋯: crear muchas de golpe e importar
    extraActions: (folderId) => [
      el('button', { class: 'btn', type: 'button', onclick: () => addManyDrugs(folderId) }, icon('list-plus'), ' Añadir varios'),
      el('button', { class: 'btn', type: 'button', onclick: () => importDrugs(folderId) }, icon('file-up'), ' Importar'),
      // v1.43.0: sin «Pegar del Chuletario» ni «Plantilla de carpetas» (eliminados)
      !folderId && drugProfile() === 'ped' && ![...store.drugFolders.values()].some((f) => profOf(f) === 'ped') ? el('button', { class: 'btn', type: 'button', onclick: () => createPedFolders({ render: () => { renderList(); renderSidebar(); } }) }, icon('folder-plus'), ' Carpetas pediátricas') : null,
    ],
    // v2.35.0: menú corto; lo que se usa de vez en cuando va en «Herramientas…» (drugTools)
    menuExtra: (folderId) => folderId ? [
      { icon: 'book-open', label: 'Enlaces y bibliografía…', onClick: () => editFolderResources(folderId) },
      { icon: 'list-plus', label: 'Añadir varios aquí…', onClick: () => addManyDrugs(folderId) },
      { icon: 'file-up', label: 'Importar fichas aquí (JSON)…', onClick: () => importDrugs(folderId) }
    ] : [
      { icon: 'list-plus', label: 'Añadir varios…', onClick: () => addManyDrugs(null) },
      '-',
      { icon: 'sliders-horizontal', label: 'Herramientas…', onClick: () => drugTools() }],
    noRootSort: true,
    txt: {
      Many: 'Fármacos', newBtn: '＋ Fármaco', newOne: 'Nuevo fármaco', newHere: 'Nuevo fármaco aquí', folderHint: 'Grupo (p. ej. Analgésicos)',
      loose: 'Sin carpeta', itemsHere: 'Fármacos', rootDest: '«Vademécum» (sin carpeta)',
      noFolders: 'Aún no tienes carpetas. Crea grupos terapéuticos con «＋ Carpeta» (p. ej. Analgésicos › AINE).',
      onlySubs: 'No hay fármacos sueltos en esta carpeta (mira en sus subcarpetas).',
      emptyFolder: 'Carpeta vacía. Crea un fármaco, «Añadir varios» o una subcarpeta.',
      searchAll: 'Busca un fármaco o una marca', searchingAll: 'Buscando en todo el Vademécum', searchAllBtn: 'Buscar en todo',
      noMatch: 'No hay fármacos que coincidan.'
    }
  }
};
/**
 * v2.35.0: «Herramientas» del Vademécum (antes, todo en el ⋯): agrupadas y con una línea que dice para qué sirven.
 * Son tareas de vez en cuando; ninguna cambia nada sin enseñar antes una lista para revisar.
 */
function drugTools() {
  const ped = drugProfile() === 'ped';
  const T = TREES.drugs;
  const render = () => { renderList(); renderSidebar(); };
  let closeIt = () => {};
  const row = (ic, label, desc, run) => el('button', { type: 'button', class: 'dtool', onclick: () => { closeIt(); setTimeout(run, 30); } },
    el('span', { class: 'dtool-ic' }, icon(ic)),
    el('span', { class: 'dtool-txt' }, el('b', {}, label), el('span', {}, desc)),
    el('span', { class: 'dtool-go' }, icon('chevron-right')));
  // v2.91.0: solo lo que se usa a mano. Carpetas y presentaciones ya van solas (grupo farmacológico y CIMA)
  const body = el('div', { class: 'dtools' }, el('section', { class: 'dtool-g' }, ...[
    row('file-text', 'Fichas técnicas', 'Cuáles tienen ficha técnica y buscar las que faltan', () => openFtAudit()),
    ped ? null : row('combine', 'Unir fichas repetidas', 'Junta las fichas del mismo principio activo', () => mergeDuplicates()),
    row('file-up', 'Importar fichas', 'Desde un archivo (JSON)', () => importDrugs(null))].filter(Boolean)),
    el('p', { class: 'muted small dtool-note' }, 'Las carpetas por grupo farmacológico y las presentaciones de CIMA se ordenan y actualizan solas.'));
  modal({ title: 'Herramientas del Vademécum', cls: 'dsheet dtools-modal', autofocus: false, body: [body], actions: [], onOpen: (_box, close) => { closeIt = () => close(undefined); } });
}
/** v2.65.0: carpetas por grupo farmacológico (ATC). Con la organización hecha, las fichas sin carpeta se colocan solas */
const atcCtx = () => ({ fetchAtc: (d) => fetchAtcFor(d), systemic: (d) => hasSystemic(d), flush: () => flushDrug(), render: () => { renderList(); renderSidebar(); } });
const runAtcOrg = () => openAtcOrg(atcCtx());
// v2.70.0: siempre automático (sin esperar a «Organizar»), en cuanto llegan del servidor fármacos, carpetas y ajustes
let atcBusy = false;
function autoAtc() {
  if (atcBusy || getMode() === 'public' || !navigator.onLine) return;
  if (!['drugs', 'drugFolders', 'settings'].every((k) => store.loaded[k] && !store.fromCache[k])) return;
  atcBusy = true;
  openAtcOrg(atcCtx(), { auto: true }).catch(() => {}).finally(() => { atcBusy = false; });
}
const autoAtcSoon = debounce(autoAtc, 2500);
const openTagAdmin = () => manageTags(() => { renderList(); renderSidebar(); flushDrug(); onDrugsChange(null); });
/** v1.30.0: asistente «Nueva organización por carpetas» (drugreorg.js) */
const runReorg = () => openReorg({ templateUrl: TEMPLATE_URL, flush: () => flushDrug(), render: () => { renderList(); renderSidebar(); } });
/** Árbol al que pertenece una vista (o null: Inicio) */
const treeOf = (type) => Object.values(TREES).find((T) => type === T.root || type === T.folder || T.views.includes(type)) || null;
const isSnipView = (type = S.view.type) => treeOf(type)?.id === 'snippets';
const isDrugView = (type = S.view.type) => treeOf(type)?.id === 'drugs';
/** Nuevo fármaco en la carpeta abierta (o en Favoritos si estás ahí) */
function newDrugHere() {
  const v = S.view;
  newDrug({ folderId: v.type === 'dfolder' ? v.id : null, favorite: v.type === 'dfav' });
}
/** Sección de una vista: 'home' | 'search' | id del árbol ('notes' | 'snippets' | 'drugs') — coincide con el id del módulo */
/** v1.79.0: secciones de documentos (lista con PDF o enlace): tipo de vista = id del módulo → ruta */
const DOC_SEC = { protocols: '#/protocolos', library: '#/biblioteca' };
/** v1.80.0: Info paciente (#/info, #/info/ID: hoja abierta encima) */
const PI_HASH = '#/info';
const sectionOf = (type = S.view.type) => (DOC_SEC[type] || type === 'patinfo' ? type : type === 'search' ? 'search' : type === 'chat' ? 'chat' : type === 'scales' ? 'scales' : type === 'kits' ? 'kits' : type === 'patients' ? 'patients' : treeOf(type)?.id || 'home');
/** Secciones que ocupan la zona de lista + nota (sin barra lateral ni editor) */
const FULL_SECTIONS = ['home', 'search', 'chat', 'scales', 'kits', 'patients', 'patinfo', ...Object.keys(DOC_SEC)];
/** Nuevo prerredactado en la carpeta abierta (o en Favoritos si estás ahí) */
function newSnippetHere() {
  const v = S.view;
  newSnippet({ folderId: v.type === 'sfolder' ? v.id : null, favorite: v.type === 'sfav', tags: v.type === 'stag' && store.tags.has(v.id) ? [v.id] : [] });
}


// ====================== Arranque ======================
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
// v1.35.0: aviso «Nueva versión disponible · Actualizar» (sin reinstalar la app)
// La hoja de estilos de otra versión (caché de iOS) se vuelve a pedir con ?v= (v1.72.2)
(function freshCss() {
  const v = getComputedStyle(document.documentElement).getPropertyValue('--css-v').trim().replace(/["']/g, '');
  if (v === APP_VERSION) return;
  const l = document.querySelector('link[rel="stylesheet"][href^="styles.css"]');
  if (l) l.href = `styles.css?v=${encodeURIComponent(APP_VERSION)}`;
})();
initUpdates({ onBeforeReload: () => { saveSoon.flush(); flushSnippet(); flushDrug(); flushPatInfo(); } });
// v1.59.0: Escalas clínicas (las respuestas solo viven en memoria)
initScales({
  open: (id) => openScales(id), close: () => closeScale(), copy: (text, btn) => copyOut(text, btn),
  // v1.67.0: «Peso pediátrico» → el peso de la calculadora del Vademécum (pediátrico), sin guardar nada
  useWeight: (v, src) => { if (setDrugKg(v, src)) useWeightInVademecum(v); },
  appears: (id) => scaleAppears(id), // v2.11.0: «Aparece en…»
  jump: (x) => jumpToMention({ kind: x.kind, id: x.id, scaleId: x.scaleId, name: x.name })
});
// v1.78.0: Teléfonos (hoja desde la cabecera de Inicio)
initPhones({ copy: (text, btn) => copyOut(text, btn), openFile: (fileId, name) => openViewer({ fileId, name, mime: 'application/pdf' }), dropFiles: (ids) => dropUnusedFiles(ids) });
// v1.79.0: Protocolos (y, más adelante, Consentimientos y Biblioteca)
initDocs({
  openFile: (fileId, name) => openViewer({ fileId, name, mime: 'application/pdf' }), copy: (text, btn) => copyOut(text, btn),
  print: (fileId, name) => openViewer({ fileId, name, mime: 'application/pdf', print: true }),
  // v2.6.2: Hojas para el paciente con la misma lista (las de texto antiguas, con su fila propia)
  sheetRow: (d, o) => sheetRow(d, o), onOpen: (type, d) => { if (type === 'sheets') sheetUsed(d); },
  dropFiles: (ids) => dropUnusedFiles(ids),
  // v1.81.0: Biblioteca → «Guardar en este móvil» (PDF solo en el dispositivo, IndexedDB)
  offline: { has: offline.has, can: offline.can, keep: offline.keep, drop: offline.drop, open: offline.open,
    manage: () => offline.manage((m) => store.library.get(m.id)?.title || m.title) }
});
offline.initOffline({ changed: () => docsChanged('library'), publicMode: () => getMode() === 'public' });
// v1.80.0: Info paciente (hojas con el mismo editor que los prerredactados, y consentimientos)
initPatInfo({
  open: (id) => openPatInfo(id), close: () => closePatInfo(), copy: (text, btn) => copyOut(text, btn),
  toList: () => { history.replaceState({ ...(history.state || {}), nt: 0, lv: 0 }, '', PI_HASH); applyHash(); },
  openMode: () => openMode(), fontStep: (d) => setReadSize(readSize() + d), updateWakeLock: () => updateWakeLock(),
  openNote: (id) => openNote(id, { push: true }), openImage: (fileId, src) => openViewer({ fileId, src, name: 'Imagen', kind: 'image' }),
  pickNote: () => pickNoteForLink(), uploadImages: (files, owner) => uploadImages(files, owner), resolveImage: fileUrl,
  noteExists: (id) => store.notes.has(id) && !store.notes.get(id).trashed, pickSnippet: pickSnippetText,
  dropFiles: (ids) => dropUnusedFiles(ids),
  openFile: (fileId, name, o = {}) => openViewer({ fileId, name, mime: 'application/pdf', ...o }), saveFile: (blob, o) => saveFile(blob, o),
  linkOpts: { pickLink: pickLinkTarget, onLink: openLinkTarget, linkExists: linkTargetExists },
  drugLinkOpts: {
    pickDrug, onDrugLink: (id, anchor) => drugPopover(id, anchor, { onOpen: (did) => openDrugInVademecum(did) }),
    drugExists: (id) => store.drugs.has(id) && !store.drugs.get(id).trashed, drugIndex: () => detectIndex(), scaleIndex: () => scaleDetect()
  }
});
// v1.60.0: Maletín (fármacos y material, caducidades y reposición)
initKits({ open: (id, o) => openKits(id, o), close: () => closeKit(), copy: (text, btn) => copyOut(text, btn), openDrug: (id) => openDrugInVademecum(id) });
// v1.63.0: Pacientes a revisar (sin datos identificables; no disponible en «Ordenador público»)
initPatients({
  open: (id) => openPatients(id), close: () => closePatient(), isPublic: () => getMode() === 'public',
  openDrug: (id) => openDrugInVademecum(id), drugPop: (id, anchor) => drugPopover(id, anchor, { onOpen: (x) => openDrugInVademecum(x) }),
  openScale: (id) => openScales(id)
});

const setScreen = (s) => { document.body.dataset.screen = s; };
initViewport();
initAutoTitles(); // v1.33.2: texto completo al pasar el ratón por un botón o carpeta cortados
initTitles($('#ed-title'), $('#snip-title'));

onAuth(async (user) => {
  if (!user) {
    if (S.loggingOut) return;
    if (S.started) { location.reload(); return; }
    setScreen('login');
    const why = sessionStorage.getItem('drfolio.logoutReason');
    if (why) { loginMsg(why, true); sessionStorage.removeItem('drfolio.logoutReason'); }
    return;
  }
  if (user.uid !== OWNER_UID) {
    await logout();
    setScreen('login');
    loginMsg('Esta cuenta no tiene acceso a Dr.Folio.');
    return;
  }
  if (!S.started) startApp(user);
});

// ---------- Login ----------
function loginMsg(text, ok = false) {
  const m = $('#login-msg');
  m.textContent = text;
  m.classList.toggle('ok', ok);
}
$('#login-public').checked = getMode() === 'public';
// v2.0.2: ver u ocultar la contraseña al escribirla
$('#login-eye').addEventListener('click', () => {
  const inp = $('#login-pass'), show = inp.type === 'password';
  inp.type = show ? 'text' : 'password';
  const b = $('#login-eye'), t = show ? 'Ocultar contraseña' : 'Mostrar contraseña';
  b.setAttribute('aria-label', t); b.title = t;
  b.querySelector('use').setAttribute('href', show ? '#i-eye-off' : '#i-eye');
  inp.focus();
});
$('#login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = $('#login-btn');
  btn.disabled = true; btn.textContent = 'Entrando…';
  loginMsg('');
  try {
    await login($('#login-email').value.trim(), $('#login-pass').value, $('#login-public').checked);
    $('#login-pass').value = ''; $('#login-pass').type = 'password';
  } catch (err) {
    loginMsg(authError(err));
  } finally {
    btn.disabled = false; btn.textContent = 'Entrar';
  }
});
$('#login-reset').addEventListener('click', async () => {
  const email = $('#login-email').value.trim();
  if (!email) { loginMsg('Escribe tu correo arriba y vuelve a pulsar.'); return; }
  try {
    await resetPassword(email);
    loginMsg('Si el correo es correcto, recibirás un enlace para cambiar la contraseña.', true);
  } catch (err) { loginMsg(authError(err)); }
});

// ====================== App ======================
function startApp(user) {
  S.started = true;
  initDb();
  setWriteErrorHandler((e) => {
    console.error(e);
    toast(e.code === 'permission-denied' ? 'Sin permiso para guardar. Revisa las reglas de seguridad.' : `Error al guardar: ${e.message}`, 'error', 5000);
  });

  const drugLinkOpts = {
    pickLink: pickLinkTarget, onLink: openLinkTarget, linkExists: linkTargetExists, // v2.10.0: «Enlazar» a escala, apunte, prerredactado, documento
    pickDrug,
    onDrugLink: (id, anchor) => drugPopover(id, anchor, { onOpen: (did) => openDrugInVademecum(did) }),
    drugExists: (id) => store.drugs.has(id) && !store.drugs.get(id).trashed,
    drugIndex: detectIndex,
    scaleIndex: () => scaleDetect() // v2.11.0: escalas reconocidas al leer (mismo ajuste)
  };
  editor = createEditor({
    onChange: onEditorChange,
    onNoteLink: (id) => {
      if (!store.notes.has(id)) { toast('Ese apunte ya no existe', 'error'); return; }
      openNote(id, { push: true });
    },
    onImage: (fileId, src, gallery) => openViewer({ fileId, src, name: 'Imagen', kind: 'image', gallery }),
    pickNote: pickNoteForLink,
    insertExtra: (b) => quickInsertItems(b), // v2.17.0
    onEmbed: (sel) => embedFromEditor(sel), // v2.20.0: prerredactados incrustados
    renderEmbed: (box, o) => renderEmbed(box, o),
    uploadImages,
    resolveImage: fileUrl,
    noteExists: (id) => store.notes.has(id) && !store.notes.get(id).trashed,
    onDropFiles: (files) => files.forEach((f) => addAttachment(f)),
    tabs: true,
    pickSnippet: pickSnippetText,
    onCopy: (text, btn) => copyOut(text, btn),
    // Vademécum: ＋ → «Fármaco» (o «Enlazar a fármaco» al seleccionar) inserta un enlace a su ficha (data-drug); se guarda en notes.drugs.
    // v1.58.0: tocar un fármaco (enlazado o reconocido en el texto) abre su ventanita; en lectura se marcan los mencionados.
    ...drugLinkOpts
  });

  // Editor de prerredactados: el MISMO editor (createEditor) con sus propios elementos y la MISMA barra de formato
  // (toolbarHtml de editor.js; solo añade «Insertar campo»)
  const snipBar = el('div', { id: 'snip-toolbar', class: 'toolbar', role: 'toolbar', 'aria-label': 'Formato' });
  $('#snip-wrap .ed-head').after(snipBar);
  snipEditor = createEditor({
    els: {
      content: $('#snip-content'), toolbar: snipBar, tableTools: $('#snip-table-tools'), bubble: $('#snip-bubble'),
      box: $('#editor'), scroll: $('#snip-scroll'), fileInput: $('#snip-file-image'), toc: null
    },
    markFields: true,
    fields: true,
    tabs: true,
    onChange: onSnippetEditorChange,
    onNoteLink: (id) => {
      if (!store.notes.has(id)) { toast('Ese apunte ya no existe', 'error'); return; }
      flushSnippet();
      openNote(id, { push: true });
    },
    onImage: (fileId, src, gallery) => openViewer({ fileId, src, name: 'Imagen', kind: 'image', gallery }),
    pickNote: pickNoteForLink,
    uploadImages: (files) => uploadImages(files, { snippetId: snippetImageOwner() }),
    imageSize: 'm', // v2.8.0: en los prerredactados las imágenes entran medianas
    resolveImage: fileUrl,
    noteExists: (id) => store.notes.has(id) && !store.notes.get(id).trashed,
    onDropFiles: () => toast('En los prerredactados solo se pueden añadir imágenes', 'error'),
    pickSnippet: pickSnippetText,
    onCopy: onSnippetSectionCopy,
    ...drugLinkOpts // v1.58.0: también en los prerredactados
  });

  // «Mis notas» de cada fármaco: el MISMO editor y la MISMA barra de formato
  const drugBar = el('div', { id: 'drug-toolbar', class: 'toolbar', role: 'toolbar', 'aria-label': 'Formato' });
  $('#drug-trash').after(drugBar);
  drugEditor = createEditor({
    els: {
      content: $('#drug-content'), toolbar: drugBar, tableTools: $('#drug-table-tools'), bubble: $('#drug-bubble'),
      box: $('#editor'), scroll: $('#drug-scroll'), fileInput: $('#drug-file-image'), toc: null
    },
    tabs: true,
    onChange: onDrugEditorChange,
    onNoteLink: (id) => {
      if (!store.notes.has(id)) { toast('Ese apunte ya no existe', 'error'); return; }
      flushDrug();
      openNote(id, { push: true });
    },
    onImage: (fileId, src, gallery) => openViewer({ fileId, src, name: 'Imagen', kind: 'image', gallery }),
    pickNote: pickNoteForLink,
    uploadImages: (files) => uploadImages(files, { drugId: drugImageOwner() }),
    resolveImage: fileUrl,
    noteExists: (id) => store.notes.has(id) && !store.notes.get(id).trashed,
    onDropFiles: () => toast('En «Mis notas» solo se pueden añadir imágenes', 'error'),
    pickSnippet: pickSnippetText,
    onCopy: (text, btn) => copyOut(text, btn),
    pickLink: pickLinkTarget, onLink: openLinkTarget, linkExists: linkTargetExists
  });

  // Deshacer / rehacer en la cabecera (como Evernote); mousedown sin quitar la selección del texto
  for (const [pre, ed] of [['btn', editor], ['snip', snipEditor], ['drug', drugEditor]]) {
    for (const k of ['undo', 'redo']) {
      const b = $(`#${pre}-${k}`);
      b.addEventListener('mousedown', (e) => e.preventDefault());
      b.addEventListener('click', () => ed[k]());
    }
  }

  initSnippets({
    editor: snipEditor,
    openMode: () => openMode(),
    fontStep: (d) => setReadSize(readSize() + d),
    updateWakeLock: () => updateWakeLock(),
    purgeSnippetFiles,
    renderList: () => renderList(),
    renderSidebar: () => renderSidebar(),
    pushHash: (replace) => pushHash(replace),
    showList: () => showList(),
    showPane,
    newFolder: (parentId) => newFolder(parentId, TREES.snippets),
    renderTags: (sn) => renderSnipTags(sn), // v1.58.0
    renderHosts: (sn) => renderSnipHosts(sn), // v2.20.0: «Aparece en» (apuntes donde está incrustado)
    pdf: (id) => { const x = store.snippets.get(id); if (x) openQuickPdf([x], { snip: true }); }, // v2.22.0
    embedHosts: (id) => embedHosts(id)
  });

  initDrugs({
    editor: drugEditor,
    openMode: () => openMode(),
    fontStep: (d) => setReadSize(readSize() + d),
    updateWakeLock: () => updateWakeLock(),
    purgeDrugFiles,
    renderList: () => renderList(),
    renderSidebar: () => renderSidebar(),
    pushHash: (replace) => pushHash(replace),
    showList: () => showList(),
    showPane,
    newFolder: (parentId) => newFolder(parentId, TREES.drugs),
    goFolder: (id) => goView(id ? { type: 'dfolder', id } : { type: 'drugs', id: null }),
    onProfile: () => onDrugProfile(false),
    openNote: (id) => openNote(id, { push: true }),
    openSnippet: (id) => openSnippetFromSearch(id),
    jumpMention: (o) => jumpToMention(o),
    openFile: (fileId, name) => openViewer({ fileId, name, mime: 'application/pdf' }),
    openImage: (fileId, name) => openViewer({ fileId, name, kind: 'image', full: true }),
    dropFiles: (ids) => dropUnusedFiles(ids)
  });

  initBackup({
    beforeRun: () => { saveSoon.flush(); flushSnippet(); flushDrug(); },
    isPublic: () => getMode() === 'public',
    allChat: () => fetchAllChat(),
    onChange: () => { if (S.view.type === 'home') renderHomeSoon(); }
  });

  bindUi();
  resetOnOpen(); // v1.38.0: al abrir la app, Inicio y adulto (salvo «Compartir» o tras «Actualizar»)
  initHistory();
  applyHash();
  setScreen('app');
  renderAll();

  // Contenido de las notas: en dispositivos de confianza, copia local (IndexedDB) + descarga en segundo plano
  initBodies({ persist: getMode() !== 'public', onChange: onBodiesProgress }).then(() => { scheduleBodySync(); renderFindSoon(); });

  startSync(user.uid, onData, (name, err) => {
    console.error(name, err);
    toast(err.code === 'permission-denied'
      ? 'Sin permiso para leer tus datos. ¿Están publicadas las reglas de Firestore?'
      : `Error de sincronización: ${err.message}`, 'error', 6000);
  }); // v1.67.0: también en público (la identificación va cifrada)

  // Chat personal: últimos mensajes y fijados en tiempo real (chat.js)
  startChat({
    onChange: () => { renderNavSoon(); if (S.view.type === 'home') renderHomeSoon(); renderFindSoon(); },
    chatFilter: () => (S.view.type === 'chat' ? S.view.id : null),
    openPins: () => openChatPins(),
    bindContext, longPressed,
    openViewer: (o) => openViewer(o),
    openNote: (id) => openNote(id, { push: true }),
    openSnippet: (id) => openSnippetFromSearch(id),
    pickNote: (title) => pickNoteForLink(title).then((r) => r?.id || null),
    appendToNote,
    filesKnown: () => filesKnown(),
    otherFileRefs: () => allReferencedFiles(null, null, null, { chat: false })
  });
  consumeShare().then((got) => { if (got && S.view.type !== 'chat') openChat(); });

  if (getMode() === 'public') {
    startInactivityWatch();
    $('#app').classList.add('public');
    $('#pubbar').classList.remove('hidden');
  }
}

// ---------- Datos entrantes ----------
const remarkDrugsSoon = debounce(() => { editor?.remarkDrugs(); snipEditor?.remarkDrugs(); }, 400);
const renderListSoon = debounce(() => renderList(), 60);
const renderSidebarSoon = debounce(() => renderSidebar(), 60);

function onData(name, changed) {
  updateSync();
  if (S.view.type === 'home' && ['notes', 'snippets', 'folders', 'tags', 'files', 'snippetFolders', 'drugs', 'drugFolders', 'kits', 'kitItems', 'patients', 'patientEntries', 'patientInfo'].includes(name)) renderHomeSoon();
  if (name === 'kits' || name === 'kitItems') { kitsChanged(); if (S.view.type === 'search') renderFindSoon(); }
  if (name === 'patientInfo') { patInfoChanged(); docsChanged('sheets'); if (S.view.type === 'search') renderFindSoon(); }
  if (name === 'consents' || name === 'places') { docsChanged('consents'); if (S.view.type === 'search') renderFindSoon(); }
  if (name === 'library') { docsChanged('library'); if (S.view.type === 'search') renderFindSoon(); }
  if (name === 'protocols' || name === 'places') { docsChanged('protocols'); if (S.view.type === 'search') renderFindSoon(); }
  if (name === 'contacts' || name === 'places' || name === 'settings') { phonesChanged(); if (S.view.type === 'search') renderFindSoon(); }
  if (name === 'settings') checkUnlockRequests(); // v1.68.0: «Aprobar desde el móvil»
  if (name === 'settings' && changed?.has?.('docFolders')) { docsChanged('protocols'); docsChanged('consents'); docsChanged('sheets'); } // v2.6.0: carpetas vacías
  if (name === 'patients' || name === 'patientEntries' || name === 'settings') { patientsChanged(); renderNavSoon(); if (S.view.type === 'search') renderFindSoon(); }
  if (S.view.type === 'search' && ['notes', 'snippets', 'folders', 'snippetFolders', 'tags', 'drugs', 'drugFolders'].includes(name)) renderFindSoon();
  if (['notes', 'snippets'].includes(name)) renderNavSoon();
  if (name === 'snippets' || name === 'snippetFolders') migrateCategories();
  if (name === 'snippets' && !store.fromCache.snippets) maybeMigrateSnippets();
  if (name === 'notes') {
    for (const id of changed) if (!store.notes.has(id)) dropBody(id);
    if (!store.fromCache.notes) { pruneBodies(); maybeMigrate(); }
    scheduleBodySync();
    renderListSoon();
    renderSidebarSoon();
    if (S.noteId && changed.has(S.noteId)) onCurrentNoteRemoteChange();
    else if (S.noteId) { renderBacklinks(); editor.markLinks(); }
    refreshDrugBacklinks(); // «Aparece en estas notas» de la ficha abierta
  } else if (name === 'folders' || name === 'tags') {
    renderSidebarSoon();
    renderListSoon();
    if (S.noteId) renderNoteChrome();
    if (name === 'tags' && currentSnippet()) renderSnipTags(store.snippets.get(currentSnippet()));
  } else if (name === 'files') {
    if (S.noteId) renderRefs();
    refreshChat();
  } else if (name === 'snippets') {
    onSnippetsChange(changed);
    if (S.noteId && S.bodyReady) editor.refreshEmbeds(); // v2.20.0
    renderSidebarSoon();
    if (isSnipView()) renderListSoon();
  } else if (name === 'snippetFolders') {
    onSnippetsChange(null);
    if (isSnipView()) renderListSoon();
  } else if (name === 'drugs') {
    migrateDrugTags();
    migrateDupPres(); // v2.55.0: presentaciones repetidas
    migrateAllPending(); // v2.110.0: todas a «Pendiente de revisar» (una vez)
    migrateDrugCalc(); // v1.36.0: cálculo por peso desde el texto (solo si se entiende sin duda)
    autoAtcSoon(); // v2.70.0: cada fármaco en la carpeta de su grupo farmacológico
    setTimeout(() => startFtAutoUpdate({ isPublic: getMode() === 'public' }).then(() => autoAtc()), 8000); // v2.50.0: ficha técnica y presentaciones de CIMA, cada 30 días; v2.65.0: y las nuevas a su carpeta
    onDrugsChange(changed);
    renderSidebarSoon();
    if (isDrugView()) renderListSoon();
    if (S.noteId) editor.markLinks(); // enlaces a fármacos eliminados
    remarkDrugsSoon(); // fármacos reconocidos en la nota o el prerredactado abiertos
  } else if (name === 'drugTags') {
    migrateDrugTags(); // v1.31.0: ámbito → etiquetas (idempotente, solo con datos del servidor)
    onDrugsChange(null);
    renderSidebarSoon();
    if (isDrugView()) renderListSoon();
  } else if (name === 'drugFolders') {
    autoAtcSoon(); // v2.70.0
    onDrugsChange(null);
    renderSidebarSoon();
    if (isDrugView()) renderListSoon();
  } else if (name === 'settings') {
    settingsChanged(); // caducidad del chat
    scalesSettingsChanged(); // favoritas de Escalas
    migrateDrugTags();
    migrateAllPending();
    if (isDrugView()) renderListSoon(); // aviso de la reorganización del Vademécum
  }
}

function onCurrentNoteRemoteChange() {
  const id = S.noteId;
  const n = store.notes.get(id);
  if (!n) { closeEditor(); return; }
  renderNoteChrome();
  // Si la nota cambió en otro dispositivo y aquí no estás editando, actualizamos el contenido
  const apply = () => {
    if (S.noteId !== id) return;
    const b = bodyOf(id);
    const editingHere = S.dirty || editor.isFocused() || document.activeElement === $('#ed-title');
    if (b && !editingHere && S.bodyReady && b.html !== S.loadedHtml) {
      const sc = $('#ed-scroll').scrollTop;
      editor.setContent(b.html);
      S.loadedHtml = b.html;
      decorateQuick();
      $('#ed-scroll').scrollTop = sc;
      renderToc();
    }
    if (!editingHere && document.activeElement !== $('#ed-title')) { $('#ed-title').value = n.title || ''; fitTitle($('#ed-title')); }
    renderRefs();
  };
  if (hasFreshBody(id)) apply();
  else loadBody(id).then(apply, () => {}); // el contenido nuevo se descarga (1 lectura)
}

// ---------- Contenido de las notas en segundo plano ----------
// Confianza: se descargan los que falten o hayan cambiado (queda en IndexedDB → buscar en todo sin conexión).
// Ordenador público: solo si se pide «Buscar también en el contenido».
const scheduleBodySync = debounce(() => {
  if (!bodyState.ready || !store.loaded.notes || store.fromCache.notes || migrating) return;
  if (bodyState.persist || S.contentSearch) syncBodies();
}, 1500);
const onBodiesProgress = debounce(() => {
  if (S.view.type === 'search') renderFind();
  else if (S.search && treeOf(S.view.type)?.id === 'notes') renderList();
}, 400);

// ---------- Migración al formato de dos documentos (v1.10.0) ----------
let migrateAsked = false, migrating = false, migrateFailAt = 0;
// ---------- Prerredactados → texto enriquecido (v1.12.0, en silencio: no borra ni cambia el texto) ----------
let snipMigrating = false, snipMigrateFailAt = 0;
const maybeMigrateSnippets = debounce(async () => {
  if (snipMigrating || !navigator.onLine || store.fromCache.snippets || Date.now() - snipMigrateFailAt < 60000) return;
  if (!snippetsToMigrate().length) return;
  snipMigrating = true;
  try {
    const r = await migrateSnippets();
    if (r.done) toast(`${r.done} prerredactado(s) actualizados a texto con formato`, 'ok', 3500);
  } catch (e) { console.warn('migrateSnippets', e); snipMigrateFailAt = Date.now(); }
  snipMigrating = false;
}, 2500);

function maybeMigrate() {
  if (migrating || getMode() === 'public' || !navigator.onLine || store.fromCache.notes || Date.now() - migrateFailAt < 60000) return;
  const n = legacyNotes().length;
  if (!n) { if (store.loaded.notes) localStorage.setItem('drfolio.migrated', '1'); return; }
  // Ya migrado alguna vez en este dispositivo o muy pocas: en silencio (p. ej. notas creadas con una versión antigua)
  if (localStorage.getItem('drfolio.migrated') || n <= 10) { runMigration(false); return; }
  if (migrateAsked) return;
  migrateAsked = true;
  setTimeout(askMigration, 1200);
}
async function askMigration() {
  const n = legacyNotes().length;
  if (!n || migrating) return;
  const recent = lastBackupAt() && Date.now() - lastBackupAt() < 3 * 86400000;
  const go = await modal({
    title: 'Actualización: apuntes más rápidos',
    body: [
      el('p', {}, `Dr.Folio va a reorganizar tus ${n.toLocaleString('es-ES')} apuntes para que la app abra más rápido y gaste menos del plan gratuito: el contenido de cada apunte se guarda aparte y se descarga al abrirla.`),
      el('p', {}, 'No se borra nada y puedes seguir usando la app mientras tanto. Si se corta, continúa sola la próxima vez. Puedes hacerlo en varios dispositivos a la vez.'),
      el('p', { class: recent ? 'muted small' : 'bk-warn' }, recent
        ? `Tu última copia de seguridad es del ${longDate(lastBackupAt())}.`
        : 'Recomendado: haz antes una copia de seguridad (Ajustes → Copia de seguridad).')
    ],
    actions: [{ label: 'Más tarde', value: 'later' }, { label: 'Hacer copia primero', value: 'backup' }, { label: 'Actualizar ahora', primary: true, value: 'go' }]
  });
  if (go === 'backup') { await exportJson(true); setTimeout(askMigration, 300); return; }
  if (go === 'go') runMigration(true);
}
async function runMigration(visible) {
  if (migrating) return;
  migrating = true;
  const p = visible ? progress('Actualizando los apuntes') : null;
  try {
    const res = await migrateNotes({ onProgress: (d, t) => p?.set(t ? d / t : 1, `Apuntes: ${d.toLocaleString('es-ES')} de ${t.toLocaleString('es-ES')}`, 'Puedes seguir usando la app') });
    if (!res.stopped) localStorage.setItem('drfolio.migrated', '1');
    p?.finish(res.stopped === 'quota'
      ? `⏸ Pausado por el límite gratuito de hoy (${res.done.toLocaleString('es-ES')} de ${res.total.toLocaleString('es-ES')}). Mañana continuará solo.`
      : `✓ Apuntes actualizados (${res.total.toLocaleString('es-ES')})`,
    res.versions ? [el('p', { class: 'bk-warn' }, `${res.versions} apunte(s) tenían dos versiones distintas: la más reciente se queda y la otra está como «… (otra versión)».`)] : []);
  } catch (e) {
    console.error(e);
    migrateFailAt = Date.now();
    p?.finish(`⚠️ Se interrumpió: ${e.message || e}`, [el('p', {}, 'No se ha perdido nada. Lo que falta se hará la próxima vez que abras la app.')]);
  }
  migrating = false;
  scheduleBodySync();
}

function updateSync() {
  const [cls, txt] = !navigator.onLine ? ['offline', 'Sin conexión'] : hasPending() ? ['pending', 'Sincronizando…'] : ['', 'Sincronizado'];
  $$('.sync-ind').forEach((s) => { s.className = `${s.className.replace(/\b(offline|pending)\b/g, '').trim()} ${cls}`.trim(); s.title = txt; s.textContent = txt; });
}
window.addEventListener('online', updateSync);
window.addEventListener('offline', () => {
  updateSync();
  if (getMode() === 'public') toast('Sin conexión: en un ordenador público los cambios se pierden si cierras la pestaña.', 'error', 6000);
});

// ====================== Interfaz ======================
function bindUi() {
  // Navegación: franja de módulos (tablet/PC), barra inferior (móvil) y barra lateral
  buildNav();
  $('#rail-create').addEventListener('click', (e) => createMenu(e.currentTarget));
  $('#rail-settings').addEventListener('click', openSettings);
  $('#rail-logout').addEventListener('click', askLogout);
  // v1.77.0: cabecera de Inicio (Teléfonos · Chat · Ajustes) y logo = ir a Inicio (en todas las pantallas)
  $('#btn-phones-home').addEventListener('click', () => openPhones());
  $('#btn-chat-home').addEventListener('click', () => openChat());
  document.addEventListener('click', (e) => { if (e.target.closest('[data-home]')) { e.preventDefault(); if (S.view.type !== 'home' || S.noteId || currentSnippet() || currentDrug()) goHome(); else $('#home .home-scroll').scrollTo({ top: 0, behavior: 'smooth' }); } });
  initLogos();
  $('#btn-logout-pub').addEventListener('click', () => doLogout());
  $('#rail-side').addEventListener('click', toggleSide);
  $('#btn-side-close').addEventListener('click', toggleSide);
  $('#app').classList.toggle('side-closed', S.sideClosed);
  ['#btn-new-note', '#btn-new-note-empty'].forEach((s) => $(s).addEventListener('click', () => (isDrugView() ? newDrugHere() : isSnipView() ? newSnippetHere() : newNote())));
  $('#btn-layout').addEventListener('click', () => {
    S.layout = S.layout === 'grid' ? 'list' : 'grid';
    localStorage.setItem('drfolio.layout', S.layout);
    renderList();
  });
  $('#btn-list-more').addEventListener('click', (e) => {
    const T = treeOf(S.view.type) || TREES.notes;
    if (S.view.type === T.folder && T.map().has(S.view.id)) folderMenu(e.currentTarget, T.map().get(S.view.id), { here: true, T });
    else rootMenu(e.currentTarget, T);
  });
  $('#btn-settings-home').addEventListener('click', openSettings);
  $('#home-search').addEventListener('click', () => openFind());
  // Búsqueda global
  $('#find-input').addEventListener('input', debounce(() => { S.find = $('#find-input').value; renderFind(); }, 120));
  $('#find-input').addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { $('#find-input').value = ''; S.find = ''; renderFind(); }
    if (e.key === 'Enter') { e.preventDefault(); $('#find-input').blur(); }
  });
  $('#scrim').addEventListener('click', closeDrawer);
  // «←» de la nota: si la nota tiene su propia entrada en el historial, volvemos atrás (como el botón de Android)
  $('#btn-back').addEventListener('click', () => { if (history.state?.nt && history.state?.d > 0) history.back(); else closeEditor(); });

  // Lista
  $('#search').addEventListener('input', debounce(() => { S.search = $('#search').value; renderList(); }, 120));
  $('#search').addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { $('#search').value = ''; S.search = ''; renderList(); }
    if (e.key === 'Enter') {
      e.preventDefault();
      // Vademécum (v1.28.0): Intro abre directamente la primera ficha que coincide
      if (S.search !== $('#search').value) { S.search = $('#search').value; renderList(); }
      const first = isDrugView() && S.search.trim() ? $('#list').querySelector('.drug-card') : null;
      $('#search').blur();
      first?.click();
    }
  });
  $('#sort').addEventListener('change', () => {
    const val = $('#sort').value;
    if ($('#sort').dataset.kind === 'snippets') setSnipSort(val);
    else { S.sort = val; localStorage.setItem('drfolio.sort', S.sort); }
    renderList();
  });
  $('#btn-empty-trash').addEventListener('click', emptyTrash);

  // Editor
  $('#ed-title').addEventListener('input', () => { S.dirty = true; setSaveStatus('Editando…'); saveSoon(); });
  $('#ed-title').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); editor.focus(); } });
  $('#ed-folder').addEventListener('click', () => moveNote(S.noteId));
  $('#btn-qa-pdf').addEventListener('click', () => { const n = store.notes.get(S.noteId); if (n) openQuickPdf([n]); });
  $('#btn-pin').addEventListener('click', () => {
    const n = store.notes.get(S.noteId); if (!n) return;
    patch('notes', n.id, { pinned: !n.pinned });
  });
  $('#btn-note-menu').addEventListener('click', (e) => noteMenu(e.currentTarget));
  $('#btn-edit').addEventListener('click', () => setReading(!S.reading));
  $('#btn-font-down').addEventListener('click', () => setReadSize(readSize() - 1));
  $('#btn-font-up').addEventListener('click', () => setReadSize(readSize() + 1));
  applyReadSize();
  $('#btn-restore').addEventListener('click', () => restoreNote(S.noteId));
  $('#btn-delete-forever').addEventListener('click', () => deleteForever(S.noteId));
  $('#btn-add-ref').addEventListener('click', () => editRef(null));

  $('#file-pdf').addEventListener('change', (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (f && pendingRefFile) pendingRefFile(f);
  });

  // Atajos de teclado
  document.addEventListener('keydown', (e) => {
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); saveSoon.flush(); flushSnippet(); flushDrug(); setSaveStatus('Guardado ✓'); }
    else if (mod && e.key.toLowerCase() === 'k' && !editor.isFocused()) { e.preventDefault(); if (!treeOf(S.view.type)) openFind(); else { showList(); $('#search').focus(); } }
    else if (mod && e.altKey && e.key.toLowerCase() === 'n') { e.preventDefault(); if (isDrugView()) newDrugHere(); else if (isSnipView()) newSnippetHere(); else newNote(); }
    else if (e.key === 'Escape' && !modalOpen()) closeDrawer();
  });

  // Guardar antes de salir
  window.addEventListener('beforeunload', () => { saveSoon.flush(); flushSnippet(); flushDrug(); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { saveSoon.flush(); flushSnippet(); flushDrug(); hiddenAt = Date.now(); }
    else { resumeCheck(); setTimeout(checkUnlockRequests, 800); }
    updateWakeLock(); // el sistema suelta el bloqueo al ocultar la pestaña: lo pedimos otra vez al volver
  });
  window.addEventListener('pageshow', (e) => { if (e.persisted) resumeCheck(); });
  window.addEventListener('popstate', onPopState);
}

const closeDrawer = () => $('#app').classList.remove('drawer');
const showList = () => { $('#app').dataset.view = 'list'; };

// ---------- Rutas (#/inicio, #/notas, #/folder/ID/n/NOTA) ----------
// Cada entrada del historial guarda en history.state:
//   d  = cuántas entradas hay por encima de Inicio (el botón 🏠 hace history.go(-d))
//   lv = nivel dentro del explorador de Notas (0 = raíz «Notas», 1 = carpeta principal, 2 = subcarpeta…)
//   nt = 1 si esa entrada es una nota (o un prerredactado) abierta encima de la lista
// Al entrar en una carpeta se apilan también sus carpetas padre, así «atrás» (Android) sube un nivel:
// nota → Cardio → Urgencias → Notas → Inicio (igual en Prerredactados: #/sfolder/ID).
const isExplorer = (t) => !!treeOf(t);

function hashFor(view, noteId) {
  if (view.type === 'home') return '#/inicio';
  if (view.type === 'search') return NAV_SEARCH.route;
  if (view.type === 'chat') return view.id === 'pins' ? '#/chat/fijados' : '#/chat';
  if (view.type === 'scales') return view.id ? `#/escalas/${view.id}` : '#/escalas';
  if (DOC_SEC[view.type]) return DOC_SEC[view.type];
  if (view.type === 'patinfo') return view.id ? `${PI_HASH}/${view.id}` : PI_HASH;
  if (view.type === 'kits') return view.id ? `#/maletin/${view.id}` : '#/maletin';
  if (view.type === 'patients') return view.id ? `#/pacientes/${view.id}` : '#/pacientes';
  const T = treeOf(view.type);
  let h = T && view.type === T.root ? T.rootHash : `#/${view.type}${view.id ? `/${view.id}` : ''}`;
  if (noteId) h += `/n/${noteId}`;
  else if (isSnipView(view.type) && currentSnippet()) h += `/s/${currentSnippet()}`;
  else if (isDrugView(view.type) && currentDrug()) h += `/f/${currentDrug()}`;
  return h;
}
/** Cadena de rutas desde la raíz del árbol («Notas» o «Prerredactados») hasta la vista (historial y ruta de navegación). */
function chainFor(view) {
  const T = treeOf(view.type);
  if (!T) return [];
  if (view.type === T.root) return [T.rootHash];
  if (view.type === T.folder) {
    const path = folderPath(view.id, T.map());
    return [T.rootHash, ...(path.length ? path.map((f) => `#/${T.folder}/${f.id}`) : [`#/${T.folder}/${view.id}`])];
  }
  return [T.rootHash, hashFor(view)];
}
const lvFor = (view) => Math.max(0, chainFor(view).length - 1);

function pushHash(replace = false) {
  const h = hashFor(S.view, S.noteId);
  if (location.hash === h) return;
  const d = history.state?.d || 0;
  const st = { lv: lvFor(S.view), nt: S.noteId || (isSnipView() && currentSnippet()) || (isDrugView() && currentDrug()) ? 1 : 0 };
  if (replace) history.replaceState({ d, ...st }, '', h); else history.pushState({ d: d + 1, ...st }, '', h);
}
function pushChain(chain, from, d) {
  for (let i = from; i < chain.length; i++) history.pushState({ d: d + (i - from) + 1, lv: i, nt: 0 }, '', chain[i]);
}
/** Al arrancar deja Inicio (y las carpetas padre) debajo de la ruta abierta, para que «atrás» suba de nivel. */
function initHistory() {
  if (typeof history.state?.d === 'number') return; // recarga: el historial ya está montado
  const h = location.hash;
  const { view, noteId, snipId, drugId } = parseHash(h);
  history.replaceState({ d: 0 }, '', '#/inicio');
  if (view.type === 'home' && !noteId && !snipId && !drugId) return;
  const chain = chainFor(view);
  if (chain.length) pushChain(chain, 0, 0);
  else history.pushState({ d: 1, lv: 0, nt: 0 }, '', hashFor(view));
  if (noteId || snipId || drugId) history.pushState({ d: (history.state?.d || 0) + 1, lv: lvFor(view), nt: 1 }, '', h);
}
function parseHash(hash) {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  let view = { type: 'home', id: null };
  let noteId = null;
  let snipId = null;
  let drugId = null;
  if (parts[0] === 'nota' && parts[1]) { noteId = parts[1]; view = { type: 'all', id: null }; }
  else if (parts[0] === 'farmaco' && parts[1]) { drugId = parts[1]; view = { type: 'drugs', id: null }; }
  else if (['vademecum', 'daz', 'dfav', 'drecent', 'dreview', 'dtrash'].includes(parts[0])) {
    view = { type: parts[0] === 'vademecum' ? 'drugs' : parts[0], id: null };
    if (parts[1] === 'f') drugId = parts[2];
  }
  else if (parts[0] === 'dfolder' && parts[1]) {
    view = { type: 'dfolder', id: parts[1] };
    if (parts[2] === 'f') drugId = parts[3];
  }
  else if (parts[0] === 'buscar') view = { type: 'search', id: null };
  else if (parts[0] === 'chat') view = { type: 'chat', id: parts[1] === 'fijados' ? 'pins' : null };
  else if (parts[0] === 'escalas') view = { type: 'scales', id: parts[1] || null };
  else if (parts[0] === 'info') view = { type: 'patinfo', id: parts[1] || null };
  else if (parts[0] === 'protocolos') view = { type: 'protocols', id: null };
  else if (parts[0] === 'biblioteca') view = { type: 'library', id: null };
  else if (parts[0] === 'maletin') view = { type: 'kits', id: parts[1] || null };
  else if (parts[0] === 'pacientes') view = { type: 'patients', id: parts[1] || null };
  else if (['snippets', 'sall', 'sfav', 'sused', 'srecent'].includes(parts[0])) {
    view = { type: parts[0], id: null };
    if (parts[1] === 's') snipId = parts[2];
  }
  else if ((parts[0] === 'sfolder' || parts[0] === 'stag') && parts[1]) {
    view = { type: parts[0], id: parts[1] };
    if (parts[2] === 's') snipId = parts[3];
  }
  else if (parts[0] === 'notas') {
    view = { type: 'notes', id: null };
    if (parts[1] === 'n') noteId = parts[2];
  }
  else if (['all', 'quick', 'pinned', 'recent', 'trash'].includes(parts[0])) {
    view = { type: parts[0], id: null };
    if (parts[1] === 'n') noteId = parts[2];
  } else if (['folder', 'tag'].includes(parts[0]) && parts[1]) {
    view = { type: parts[0], id: parts[1] };
    if (parts[2] === 'n') noteId = parts[3];
  }
  return { view, noteId, snipId, drugId };
}
function applyHash() {
  const { view, noteId, snipId, drugId } = parseHash(location.hash);
  closeDrugPopover();
  if (view.type !== S.view.type || view.id !== S.view.id) {
    S.search = ''; $('#search').value = ''; S.searchAll = false;
    $('#note-list').scrollTop = 0; // cada carpeta empieza arriba
  }
  S.view = view;
  closeDrawer();
  renderSection();
  renderSidebar(); renderList();
  if (noteId) { if (currentDrug()) closeDrug({ fromHash: true }); openNote(noteId, { fromHash: true }); }
  else if (snipId) { S.noteId = null; if (currentDrug()) closeDrug({ fromHash: true }); openSnippet(snipId, { fromHash: true }); }
  else if (drugId) { if (S.noteId) saveSoon.flush(); S.noteId = null; closeSnippet({ fromHash: true }); openDrug(drugId, { fromHash: true }); }
  else { closeSnippet({ fromHash: true }); if (currentDrug()) closeDrug({ fromHash: true }); closeEditor({ fromHash: true }); }
}

// Retroceso por varias entradas (subir varios niveles de carpeta de golpe)
let backNav = null; // { level, done, timer }
function onPopState() {
  if (backNav) { backStep(); return; }
  applyHash();
}
function backStep() {
  clearTimeout(backNav.timer);
  const st = history.state || {};
  if ((st.d || 0) > 0 && ((st.lv ?? 0) > backNav.level || st.nt)) {
    backNav.timer = setTimeout(() => { if (backNav) { const f = backNav.done; backNav = null; f(); } }, 600);
    history.back();
    return;
  }
  const f = backNav.done; backNav = null; f();
}
const backTo = (level) => new Promise((done) => { backNav = { level, done, timer: null }; backStep(); });

/** Navega a una vista del explorador de Notas manteniendo el historial como la ruta de carpetas. */
async function goView(view) {
  const chain = chainFor(view);
  const st = history.state || {};
  const d = st.d || 0;
  if (d === 0) { pushChain(chain, 0, 0); applyHash(); return; }
  const cur = chainFor(S.view);
  let p = 0;
  while (p < cur.length && p < chain.length && cur[p] === chain[p]) p++;
  const keep = Math.max(0, p - 1);
  if (p > 0 && cur.length === p && !st.nt && (st.lv ?? 0) === keep) { pushChain(chain, p, d); applyHash(); return; }
  await backTo(keep);
  const st2 = history.state || {};
  const d2 = st2.d || 0;
  if (d2 === 0) pushChain(chain, 0, 0);
  else {
    const L = Math.min(st2.lv ?? 0, chain.length - 1);
    history.replaceState({ d: d2, lv: L, nt: 0 }, '', chain[L]);
    pushChain(chain, L + 1, d2);
  }
  applyHash();
}

function goHome() {
  saveSoon.flush(); flushSnippet(); flushDrug();
  closeDrawer();
  const d = history.state?.d || 0;
  if (d > 0) {
    history.go(-d);
    // Por si el historial no tuviera esas entradas
    setTimeout(() => { if (S.view.type !== 'home') { history.replaceState({ d: 0 }, '', '#/inicio'); applyHash(); } }, 500);
    return;
  }
  history.replaceState({ d: 0 }, '', '#/inicio');
  applyHash();
}

/** Cambia de vista. Devuelve una promesa (la navegación del explorador puede tardar unos milisegundos). */
function setView(view) {
  if (view.type === 'home') { goHome(); return Promise.resolve(); }
  if (view.type === 'search') return openFind();
  if (view.type === 'chat') return openChat();
  if (view.type === 'scales') return openScales(view.id);
  if (view.type === 'kits') return openKits(view.id);
  if (DOC_SEC[view.type]) return openDocSection(view.type);
  if (view.type === 'patinfo') return openPatInfo(view.id);
  if (view.type === 'patients') return openPatients(view.id);
  saveSoon.flush();
  closeDrawer();
  if (isExplorer(view.type)) {
    S.search = ''; $('#search').value = ''; S.searchAll = false;
    return goView(view);
  }
  const fromHome = S.view.type === 'home';
  closeSnippet({ fromHash: true });
  S.view = view;
  S.search = ''; $('#search').value = '';
  S.noteId = null;
  S.reading = false;
  showEditorEmpty();
  showList();
  renderSection();
  pushHash(!fromHome);
  renderSidebar(); renderList();
  return Promise.resolve();
}

/** Inicio y Buscar ocupan la zona de lista + nota; Notas y Prerredactados usan la lista y el editor. */
function renderSection() {
  const sec = sectionOf();
  $('#app').dataset.section = sec;
  if (sec === 'home') renderHome();
  if (sec === 'search') { if ($('#find-input').value !== S.find) $('#find-input').value = S.find; renderFind(); }
  if (sec === 'chat') chatShown();
  if (sec === 'scales') scalesShown(S.view.id); else clearScales();
  if (sec === 'kits') kitsShown(S.view.id); else clearKits();
  if (sec === 'patients') patientsShown(S.view.id); else clearPatients();
  if (sec === 'protocols') mountDocs($('#protocols'), 'protocols');
  if (sec === 'library') mountDocs($('#library'), 'library');
  if (sec === 'patinfo') patInfoShown(S.view.id); else patInfoHidden();
  renderNav();
  updateWakeLock();
}

// ---------- Logo = ir a Inicio (v1.77.0) ----------
// En el móvil (sin franja lateral) cada cabecera lleva el logo a la izquierda, junto a la flecha de atrás si la hay.
// Las cabeceras de Escalas, Maletín y Pacientes se pintan después: un observador les pone el logo al aparecer.
const HEAD_SEL = '.home-head, .list-head, .ed-head';
function addLogo(head) {
  if (head.querySelector(':scope > .app-logo') || head.closest('.modal')) return;
  const b = el('button', { type: 'button', class: 'app-logo', 'data-home': '', 'aria-label': 'Ir a Inicio', title: 'Inicio' },
    el('img', { src: 'icons/icon-192.png?v=6', alt: '' }));
  const first = head.firstElementChild;
  const isBack = first && first.tagName === 'BUTTON' && (/^(Volver|Atrás)/i.test(first.getAttribute('aria-label') || '') || /-back$/.test(first.id || ''));
  if (isBack) first.after(b); else head.prepend(b);
}
function initLogos() {
  $$(HEAD_SEL).forEach(addLogo);
  new MutationObserver((muts) => {
    for (const m of muts) for (const n of m.addedNodes) {
      if (n.nodeType !== 1) continue;
      if (n.matches(HEAD_SEL)) addLogo(n);
      n.querySelectorAll?.(HEAD_SEL).forEach(addLogo);
    }
  }).observe($('#app'), { childList: true, subtree: true });
}


/** v1.77.0: una vez por dispositivo, al estrenar el Inicio nuevo: barra inferior con el Vademécum y orden por defecto de los bloques */
(function homeV2() {
  if (localStorage.getItem('drfolio.homeV2')) return;
  localStorage.setItem('drfolio.homeV2', '1');
  localStorage.setItem('drfolio.tabFixed', 'drugs');
  localStorage.removeItem('drfolio.modOrder');
})();

// ====================== Navegación (franja de módulos y barra inferior) ======================
const navBtn = (cls, item, soon) => el('button', {
  class: `${cls} ${soon ? 'soon' : ''}`, type: 'button', dataset: { nav: item.id },
  title: soon ? `${item.name} · Próximamente` : item.name, 'aria-label': soon ? `${item.name} (próximamente)` : item.name,
  onclick: () => navTo(item)
}, el('span', { class: 'ico' }, iconOr(item.icon)), el('span', { class: 'lbl' }, item.short || item.name));

/** Construye la franja (tablet/PC) y la barra inferior (móvil) a partir de MODULES */
function buildNav() {
  // v1.83.0: franja simplificada: Inicio, Buscar, los módulos fijados (por defecto 4) y «Más» (todos, agrupados)
  const rail = [NAV_HOME, NAV_SEARCH, ...railMods(), NAV_RAILMORE].map((m) => navBtn('rail-btn', m, m.status && m.status !== 'active'));
  $('#rail-items').replaceChildren(...rail.slice(0, 2), el('span', { class: 'rail-sep', 'aria-hidden': 'true' }), ...rail.slice(2));
  // Arrastrar una nota o carpeta encima de «Notas»/«Prerredactados» la saca a la raíz
  rail.forEach((b) => { const T = TREES[b.dataset.nav]; if (T) dropTarget(b, null, T); });
  buildTabbar();
}

// ---------- Franja (tablet/PC, v1.83.0): módulos fijados + «Más» ----------
const RAIL_KEY = 'drfolio.railMods';
const RAIL_DEFAULT = ['drugs', 'snippets', 'notes', 'scales'];
const RAIL_MAX = 6;
const NAV_RAILMORE = { id: 'railmore', name: 'Más', short: 'Más', icon: 'circle-ellipsis' };
function railIds() {
  let v = null;
  try { v = JSON.parse(localStorage.getItem(RAIL_KEY)); } catch { v = null; }
  return Array.isArray(v) ? v : RAIL_DEFAULT;
}
function railMods() {
  const ok = modulesInOrder().filter((m) => m.status === 'active');
  return railIds().map((id) => ok.find((m) => m.id === id)).filter(Boolean).slice(0, RAIL_MAX);
}
function toggleRailMod(id) {
  const ids = railMods().map((m) => m.id);
  const i = ids.indexOf(id);
  if (i >= 0) ids.splice(i, 1);
  else if (ids.length >= RAIL_MAX) { toast(`Como mucho ${RAIL_MAX} en la franja: quita uno antes`, 'error'); return false; }
  else ids.push(id);
  localStorage.setItem(RAIL_KEY, JSON.stringify(ids));
  buildNav(); renderNav();
  return true;
}
/** «Más» de la franja: todas las secciones por bloques (como Inicio), con chincheta para fijarlas en la franja */
function openRailMore() {
  const sec = sectionOf();
  const unread = unreadCount();
  let close = () => {};
  const box = el('div', { class: 'rm-body' });
  const draw = () => {
    const pinned = new Set(railMods().map((m) => m.id));
    const all = modulesInOrder().filter((m) => m.status === 'active');
    const out = [];
    for (const g of GROUPS) {
      const list = all.filter((m) => m.group === g.id);
      if (!list.length) continue;
      out.push(el('div', { class: `rm-group rm-${g.id}` }, el('div', { class: 'rm-title' }, g.id === 'other' ? 'Otros' : g.name),
        ...list.map((m) => el('div', { class: `rm-row ${sec === m.id ? 'active' : ''}` },
          el('button', { class: 'rm-open', type: 'button', onclick: () => { close(); navTo(m); } },
            el('span', { class: 'rm-ico' }, iconOr(m.icon), m.count === 'chat' && unread ? el('span', { class: 'nav-badge' }, unread > 99 ? '99+' : unread) : null),
            el('span', { class: 'rm-txt' }, el('b', {}, m.name), el('small', {}, m.sub || m.desc || ''))),
          el('button', {
            class: `rm-pin ${pinned.has(m.id) ? 'on' : ''}`, type: 'button',
            title: pinned.has(m.id) ? 'Quitar de la franja' : 'Fijar en la franja', 'aria-pressed': String(pinned.has(m.id)),
            onclick: () => { if (toggleRailMod(m.id)) draw(); }
          }, icon(pinned.has(m.id) ? 'pin' : 'pin-off'))))));
    }
    out.push(el('div', { class: 'rm-foot' },
      el('button', { class: 'btn', type: 'button', onclick: () => { close(); openSettings(); } }, icon('settings'), ' Ajustes'),
      el('button', { class: 'btn', type: 'button', onclick: () => { close(); openModuleOrder(); } }, icon('layout-grid'), ' Ordenar'),
      el('button', { class: 'btn', type: 'button', onclick: () => { close(); askLogout(); } }, icon('log-out'), ' Salir')));
    box.replaceChildren(...out);
  };
  draw();
  modal({ title: 'Todas las secciones', cls: 'rail-more', body: [el('p', { class: 'muted small rm-hint' }, 'La chincheta fija la sección en la franja de la izquierda (hasta 6).'), box], actions: [], onOpen: (_b, c) => { close = c; } });
}

// ---------- Barra inferior (móvil, v1.19.0): Inicio · [sección fija] · ＋ Crear · Buscar · Más ----------
const TAB_KEY = 'drfolio.tabFixed';
const tabChoices = () => modulesInOrder().filter((m) => m.tab && m.status === 'active');
function tabFixed() {
  const v = localStorage.getItem(TAB_KEY);
  return (tabChoices().find((m) => m.id === v) || tabChoices().find((m) => m.id === TAB_DEFAULT) || tabChoices()[0]).id;
}
function setTabFixed(id) {
  localStorage.setItem(TAB_KEY, id);
  buildTabbar();
  renderNav();
}
function buildTabbar() {
  const fixed = MODULES.find((m) => m.id === tabFixed());
  const create = el('button', { class: 'tab tab-create', type: 'button', 'aria-label': 'Crear', title: 'Crear', onclick: (e) => createMenu(e.currentTarget) },
    el('span', { class: 'ico' }, icon('plus')), el('span', { class: 'lbl' }, 'Crear'));
  const more = el('button', { class: 'tab tab-more', type: 'button', dataset: { nav: NAV_MORE.id }, title: 'Más secciones', 'aria-label': 'Más secciones', onclick: () => openMoreSheet() },
    el('span', { class: 'ico' }, icon(NAV_MORE.icon)), el('span', { class: 'lbl' }, NAV_MORE.name));
  $('#tabbar').replaceChildren(navBtn('tab', NAV_HOME, false), navBtn('tab', fixed, false), create, navBtn('tab', NAV_SEARCH, false), more);
}

/** «Más»: hoja desde abajo con todas las secciones, Ajustes y «Personalizar barra» */
function openMoreSheet() {
  const sec = sectionOf();
  const unread = unreadCount();
  let close = () => {};
  const tile = (ico, label, onClick, { badge = 0, active = false, sub = '' } = {}) => el('button', {
    class: `more-tile ${active ? 'active' : ''}`, type: 'button', onclick: () => { close(); onClick(); }
  }, el('span', { class: 'more-ico' }, iconOr(ico), badge ? el('span', { class: 'nav-badge' }, badge > 99 ? '99+' : badge) : null),
  el('span', { class: 'more-lbl' }, label), sub ? el('span', { class: 'more-sub' }, sub) : null);
  const mods = modulesInOrder().filter((m) => m.status === 'active').map((m) => tile(m.icon, m.name, () => navTo(m), {
    badge: m.count === 'chat' ? unread : 0, active: sec === m.id, sub: m.id === tabFixed() ? 'en la barra' : ''
  }));
  modal({
    title: 'Más', cls: 'more-sheet', actions: [],
    body: [el('div', { class: 'more-grid' }, ...mods),
      el('div', { class: 'more-grid more-grid-2' },
        tile('settings', 'Ajustes', () => openSettings()),
        tile('sliders-horizontal', 'Personalizar barra', () => customizeTabbar()),
        tile('layout-grid', 'Ordenar módulos', () => openModuleOrder()))],
    onOpen: (_b, c) => { close = c; }
  });
}

/** v1.64.0: ordenar y ocultar módulos (Inicio, franja y «Más»). Por dispositivo. v1.77.0: se ordena dentro de cada bloque de Inicio. */
function openModuleOrder() {
  const box = el('div', { class: 'mod-order' });
  const apply = () => { buildNav(); renderNav(); if (sectionOf() === 'home') renderHome(); draw(); };
  function draw() {
    const all = modulesInOrder({ all: true });
    const hidden = new Set(hiddenModules());
    const rows = [];
    for (const g of GROUPS) {
      const list = all.filter((m) => m.group === g.id);
      if (!list.length) continue;
      rows.push(el('div', { class: 'mod-group' }, g.id === 'other' ? 'Fuera de Inicio (franja y «Más»)' : g.name));
      list.forEach((m, i) => {
        const vis = !hidden.has(m.id);
        // Subir/bajar dentro del bloque: se intercambia con el vecino del mismo bloque en el orden global
        const move = (d) => {
          const ids = all.map((x) => x.id);
          const a = ids.indexOf(m.id), b = ids.indexOf(list[i + d].id);
          [ids[a], ids[b]] = [ids[b], ids[a]];
          setModuleOrder(ids); apply();
        };
        rows.push(el('div', { class: `mod-row ${vis ? '' : 'off'}` },
          el('span', { class: 'mod-row-ico' }, iconOr(m.icon)),
          el('span', { class: 'mod-row-name' }, m.name, m.status !== 'active' ? el('small', { class: 'muted' }, ' · próximamente') : null),
          el('label', { class: 'mod-row-vis', title: vis ? 'Ocultar' : 'Mostrar' },
            el('input', { type: 'checkbox', checked: vis, onchange: (e) => {
              const h = new Set(hiddenModules());
              if (e.target.checked) h.delete(m.id); else {
                if (all.length - h.size <= 1) { e.target.checked = true; toast('Deja al menos un módulo visible', 'error'); return; }
                h.add(m.id);
              }
              setModuleHidden([...h]); apply();
            } }), el('span', {}, 'Visible')),
          el('button', { class: 'icon-btn', type: 'button', 'aria-label': `Subir ${m.name}`, disabled: i === 0, onclick: () => move(-1) }, icon('chevron-up')),
          el('button', { class: 'icon-btn', type: 'button', 'aria-label': `Bajar ${m.name}`, disabled: i === list.length - 1, onclick: () => move(1) }, icon('chevron-down'))));
      });
    }
    box.replaceChildren(...rows);
  }
  draw();
  modal({
    title: 'Ordenar módulos',
    body: [el('p', { class: 'muted small' }, 'Orden dentro de cada bloque de Inicio (también en la franja lateral y en «Más»). Los ocultos no salen en ningún sitio (sus datos se conservan). Se recuerda en este dispositivo.'), box],
    actions: [{ label: 'Orden por defecto', onClick: () => { resetModules(); apply(); return false; } }, { label: 'Listo', primary: true }]
  });
}

/** Elegir la sección fija de la barra inferior */
function customizeTabbar() {
  let close = () => {};
  const cur = tabFixed();
  const opts = tabChoices().map((m) => el('button', {
    class: `bar-opt ${m.id === cur ? 'on' : ''}`, type: 'button', 'aria-pressed': String(m.id === cur),
    onclick: () => { setTabFixed(m.id); close(); toast(`Barra: Inicio · ${m.short || m.name} · ＋ · Buscar · Más`, 'ok', 3000); }
  }, el('span', { class: 'bar-ico' }, iconOr(m.icon)), el('span', { class: 'bar-txt' }, m.name, el('small', {}, m.desc)), m.id === cur ? icon('check') : null));
  modal({
    title: 'Personalizar barra',
    body: [el('p', { class: 'muted small' }, 'Elige qué sección va fija en la barra de abajo (entre Inicio y ＋). Las demás están en «Más». Se recuerda en este dispositivo.'),
      el('div', { class: 'bar-opts' }, ...opts)],
    actions: [{ label: 'Cerrar' }],
    onOpen: (_b, c) => { close = c; }
  });
}

/** Marca la sección activa, «Más» (si la sección no está en la barra) y los mensajes nuevos del chat */
function renderNav() {
  const sec = sectionOf();
  const fixed = tabFixed();
  $$('[data-nav]').forEach((b) => {
    const rIds = railMods().map((m) => m.id);
    const on = b.dataset.nav === sec || (b.dataset.nav === NAV_MORE.id && MODULES.some((m) => m.id === sec) && sec !== fixed)
      || (b.dataset.nav === NAV_RAILMORE.id && MODULES.some((m) => m.id === sec) && !rIds.includes(sec));
    b.classList.toggle('active', on);
    if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  const n = unreadCount();
  $$('[data-nav]').forEach((b) => {
    const show = n > 0 && (b.dataset.nav === 'chat' || (b.dataset.nav === NAV_MORE.id && fixed !== 'chat') || (b.dataset.nav === NAV_RAILMORE.id && !railMods().some((m) => m.id === 'chat')));
    let badge = b.querySelector('.nav-badge');
    if (!show) { if (badge) badge.replaceWith(); return; }
    if (!badge) { badge = el('span', { class: 'nav-badge' }); b.querySelector('.ico').append(badge); }
    badge.textContent = n > 99 ? '99+' : String(n);
  });
  // Cabecera de Inicio: Chat con el nº de mensajes nuevos
  const hc = $('#btn-chat-home');
  if (hc) {
    let bd = hc.querySelector('.nav-badge');
    if (!n && bd) bd.replaceWith();
    else if (n) { if (!bd) { bd = el('span', { class: 'nav-badge' }); hc.append(bd); } bd.textContent = n > 99 ? '99+' : String(n); }
    hc.setAttribute('aria-label', n ? `Chat personal · ${n} nuevo${n > 1 ? 's' : ''}` : 'Chat personal');
  }
}
const renderNavSoon = debounce(() => renderNav(), 80);

/** Tocar un acceso: abre su sección; si ya estás en ella, vuelve a su raíz (p. ej. «Notas») */
function navTo(item) {
  if (item.status && item.status !== 'active') { toast(`${item.name}: próximamente`); return; }
  if (item.id === 'home') { goHome(); return; }
  if (item.id === 'railmore') { openRailMore(); return; }
  if (item.id === 'search') { openFind(); return; }
  if (item.id === 'chat') { openChat(); return; }
  if (item.id === 'scales') { openScales(); return; }
  if (item.id === 'kits') { openKits(); return; }
  if (DOC_SEC[item.id]) { openDocSection(item.id); return; }
  if (item.id === 'patinfo') { openPatInfo(); return; }
  if (item.id === 'patients') { openPatients(); return; }
  setView(parseHash(item.route).view);
}

/** v1.67.0: desde Escalas → «Peso pediátrico»: el peso queda puesto y se abre el Vademécum pediátrico */
function useWeightInVademecum(v) {
  if (drugProfile() !== 'ped') setDrugProfile('ped');
  S.search = ''; $('#search').value = '';
  setView({ type: 'drugs', id: null });
  toast(`Peso ${String(v).replace('.', ',')} kg puesto: abre un fármaco y toca «Calculadora»`, 'ok', 4000);
}

// ---------- Escalas clínicas (#/escalas, #/escalas/ID; v1.59.0, scaleui.js) ----------
/**
 * Abre Escalas (sección de primer nivel, como el chat): «atrás» vuelve a Inicio (o a Buscar, si se abrió desde allí).
 * Con id, la escala se abre encima de la lista: «atrás» vuelve a la lista.
 */
async function openScales(id = null, { over = false } = {}) {
  saveSoon.flush(); flushSnippet(); flushDrug(); flushPatInfo();
  closeDrawer();
  if (over && id && S.view.type !== 'scales') { // v2.10.0: desde un enlace de un apunte o prerredactado: «atrás» vuelve a él
    history.pushState({ d: (history.state?.d || 0) + 1, lv: 1, nt: 1 }, '', `#/escalas/${id}`);
    applyHash();
    return;
  }
  if (S.view.type !== 'scales') {
    // v1.63.0: también desde un paciente (enlace de una entrada de evolución): «atrás» vuelve al paciente
    const fromSearch = (S.view.type === 'search' || (S.view.type === 'patients' && !!S.view.id)) && !S.noteId && !currentSnippet() && !currentDrug();
    if (!fromSearch) await backTo(-1);
    // Desde Buscar, la escala se abre directamente: «atrás» vuelve a Buscar
    if (!fromSearch || !id) history.pushState({ d: (history.state?.d || 0) + 1, lv: 0, nt: 0 }, '', '#/escalas');
    if (id) history.pushState({ d: (history.state?.d || 0) + 1, lv: 1, nt: 1 }, '', `#/escalas/${id}`);
    applyHash();
    return;
  }
  if (!id) { if (S.view.id) closeScale(); return; }
  if (S.view.id === id) return;
  if (S.view.id) history.replaceState({ ...(history.state || {}) }, '', `#/escalas/${id}`);
  else history.pushState({ d: (history.state?.d || 0) + 1, lv: 1, nt: 1 }, '', `#/escalas/${id}`);
  applyHash();
}
/** Cierra la escala abierta y vuelve a la lista (las respuestas se borran) */
function closeScale() {
  if (history.state?.nt && (history.state?.d || 0) > 0) { history.back(); return; }
  history.replaceState({ ...(history.state || {}), nt: 0, lv: 0 }, '', '#/escalas');
  applyHash();
}

// ---------- Protocolos (#/protocolos; v1.79.0, docui.js) ----------
/** Abre una sección de documentos (como el Maletín, sin elemento abierto encima): «atrás» vuelve a Inicio */
async function openDocSection(type) {
  saveSoon.flush(); flushSnippet(); flushDrug();
  closeDrawer();
  if (S.view.type === type && !S.noteId && !currentSnippet() && !currentDrug()) { renderSection(); return; }
  await backTo(-1);
  history.pushState({ d: (history.state?.d || 0) + 1, lv: 0, nt: 0 }, '', DOC_SEC[type]);
  applyHash();
}

// ---------- Info paciente (#/info, #/info/ID; v1.80.0, patinfoui.js) ----------
/** Como el Maletín: con id, la hoja se abre encima de la lista y «atrás» vuelve a ella; desde Buscar o Inicio, directamente */
async function openPatInfo(id = null, { tab = null, over = false } = {}) {
  saveSoon.flush(); flushSnippet(); flushDrug(); flushPatInfo();
  closeDrawer();
  if (tab) setPatInfoTab(tab);
  if (over && id && S.view.type !== 'patinfo') {
    history.pushState({ d: (history.state?.d || 0) + 1, lv: 1, nt: 1 }, '', `${PI_HASH}/${id}`);
    applyHash();
    return;
  }
  if (S.view.type !== 'patinfo' || S.noteId || currentSnippet() || currentDrug()) {
    const fromSearch = (S.view.type === 'search' || S.view.type === 'home') && !S.noteId && !currentSnippet() && !currentDrug();
    if (!fromSearch) await backTo(-1);
    if (!fromSearch || !id) history.pushState({ d: (history.state?.d || 0) + 1, lv: 0, nt: 0 }, '', PI_HASH);
    if (id) history.pushState({ d: (history.state?.d || 0) + 1, lv: 1, nt: 1 }, '', `${PI_HASH}/${id}`);
    applyHash();
    return;
  }
  if (!id) { if (S.view.id) closePatInfo(); else renderSection(); return; }
  if (S.view.id === id) return;
  if (S.view.id) history.replaceState({ ...(history.state || {}) }, '', `${PI_HASH}/${id}`);
  else history.pushState({ d: (history.state?.d || 0) + 1, lv: 1, nt: 1 }, '', `${PI_HASH}/${id}`);
  applyHash();
}
function closePatInfo() {
  if (history.state?.nt && (history.state?.d || 0) > 0) { history.back(); return; }
  history.replaceState({ ...(history.state || {}), nt: 0, lv: 0 }, '', PI_HASH);
  applyHash();
}

// ---------- Maletín (#/maletin, #/maletin/ID, #/maletin/avisos; v1.60.0, kitui.js) ----------
/** Abre el Maletín (como Escalas): con id, el maletín (o «avisos») se abre encima de la lista y «atrás» vuelve a ella */
async function openKits(id = null, { flash = null } = {}) {
  saveSoon.flush(); flushSnippet(); flushDrug();
  closeDrawer();
  if (flash) setKitFlash(flash);
  if (S.view.type !== 'kits' || S.noteId || currentSnippet() || currentDrug()) {
    const fromSearch = S.view.type === 'search' && !S.noteId && !currentSnippet() && !currentDrug();
    if (!fromSearch) await backTo(-1);
    if (!fromSearch || !id) history.pushState({ d: (history.state?.d || 0) + 1, lv: 0, nt: 0 }, '', '#/maletin');
    if (id) history.pushState({ d: (history.state?.d || 0) + 1, lv: 1, nt: 1 }, '', `#/maletin/${id}`);
    applyHash();
    return;
  }
  if (!id) { if (S.view.id) closeKit(); return; }
  if (S.view.id === id) { kitsShown(id); return; }
  if (S.view.id) history.replaceState({ ...(history.state || {}) }, '', `#/maletin/${id}`);
  else history.pushState({ d: (history.state?.d || 0) + 1, lv: 1, nt: 1 }, '', `#/maletin/${id}`);
  applyHash();
}
/** Vuelve a la lista de maletines */
function closeKit() {
  if (history.state?.nt && (history.state?.d || 0) > 0) { history.back(); return; }
  history.replaceState({ ...(history.state || {}), nt: 0, lv: 0 }, '', '#/maletin');
  applyHash();
}

// ---------- Pacientes (#/pacientes, #/pacientes/ID; v1.63.0, patui.js) ----------
/** Abre Pacientes (como el Maletín): con id, el paciente se abre encima de la lista y «atrás» vuelve a ella */
async function openPatients(id = null) {
  saveSoon.flush(); flushSnippet(); flushDrug();
  closeDrawer();
  if (S.view.type !== 'patients' || S.noteId || currentSnippet() || currentDrug()) {
    const fromSearch = S.view.type === 'search' && !S.noteId && !currentSnippet() && !currentDrug();
    if (!fromSearch) await backTo(-1);
    if (!fromSearch || !id) history.pushState({ d: (history.state?.d || 0) + 1, lv: 0, nt: 0 }, '', '#/pacientes');
    if (id) history.pushState({ d: (history.state?.d || 0) + 1, lv: 1, nt: 1 }, '', `#/pacientes/${id}`);
    applyHash();
    return;
  }
  if (!id) { if (S.view.id) closePatient(); else patientsShown(null); return; }
  if (S.view.id === id) { patientsShown(id); return; }
  if (S.view.id) history.replaceState({ ...(history.state || {}) }, '', `#/pacientes/${id}`);
  else history.pushState({ d: (history.state?.d || 0) + 1, lv: 1, nt: 1 }, '', `#/pacientes/${id}`);
  applyHash();
}
/** Vuelve a la lista de pacientes */
function closePatient() {
  if (history.state?.nt && (history.state?.d || 0) > 0) { history.back(); return; }
  history.replaceState({ ...(history.state || {}), nt: 0, lv: 0 }, '', '#/pacientes');
  applyHash();
}

// ---------- Chat personal (#/chat, #/chat/fijados) ----------
/** Abre el chat. Sección de primer nivel: «atrás» vuelve a Inicio (o a Buscar, si se abrió desde allí). */
async function openChat({ focusId = null, compose = false } = {}) {
  saveSoon.flush(); flushSnippet(); flushDrug();
  closeDrawer();
  if (S.view.type !== 'chat' || S.view.id || S.noteId || currentSnippet() || currentDrug()) {
    if (S.view.type !== 'search' || S.noteId || currentSnippet() || currentDrug()) await backTo(-1);
    history.pushState({ d: (history.state?.d || 0) + 1, lv: 0, nt: 0 }, '', '#/chat');
    applyHash();
  }
  chatShown({ focusId, compose });
}
/** Acceso «Fijados» del chat: una entrada más en el historial (atrás vuelve al chat) */
function openChatPins() {
  if (S.view.type !== 'chat' || S.view.id === 'pins') return;
  history.pushState({ d: (history.state?.d || 0) + 1, lv: 1, nt: 0 }, '', '#/chat/fijados');
  applyHash();
}

/** Barra lateral: plegar/desplegar (ordenador, se recuerda) o abrir/cerrar encima (tablet) */
function toggleSide() {
  if (matchMedia('(min-width: 1100px)').matches) {
    S.sideClosed = !S.sideClosed;
    localStorage.setItem('drfolio.side', S.sideClosed ? 'closed' : 'open');
    $('#app').classList.toggle('side-closed', S.sideClosed);
  } else $('#app').classList.toggle('drawer');
}

async function askLogout() {
  if (getMode() !== 'public' && !await confirm('Cerrar sesión', 'Se borrará la copia sin conexión de este dispositivo. Tus datos siguen guardados en la nube.', { okLabel: 'Cerrar sesión', danger: true })) return;
  doLogout();
}

// ---------- ＋ Crear ----------
/** Menú «Crear»: nota, prerredactado, fármaco, mensaje al chat o carpeta, en la carpeta abierta en ese momento */
function createMenu(anchor) {
  const v = S.view;
  const sec = sectionOf();
  const nf = v.type === 'folder' ? store.folders.get(v.id) : null;
  const sf = v.type === 'sfolder' ? store.snippetFolders.get(v.id) : null;
  const df = v.type === 'dfolder' ? store.drugFolders.get(v.id) : null;
  const inF = (f) => (f ? ` en «${f.name}»` : '');
  const folderItem = (T, f) => ({
    icon: 'folder-plus', label: f ? `Subcarpeta${inF(f)}` : `Carpeta de ${T.many}`,
    onClick: async () => {
      const id = await newFolder(f?.id || null, T);
      if (id && sec !== T.id) setView({ type: T.folder, id });
    }
  });
  menu(anchor, [
    { icon: 'notebook-text', label: `Apunte${inF(nf)}`, onClick: () => newNote() },
    { icon: 'zap', label: `Hoja de ataque${inF(nf)}`, onClick: () => newNote({ quick: true }) },
    { icon: 'clipboard-list', label: `Prerredactado${inF(sf)}`, onClick: () => (sec === 'snippets' ? newSnippetHere() : setView({ type: 'snippets', id: null }).then(() => newSnippet())) },
    { icon: 'pill', label: `Fármaco${inF(df)}`, onClick: () => (sec === 'drugs' ? newDrugHere() : setView({ type: 'drugs', id: null }).then(() => newDrug())) },
    { icon: 'message-circle', label: 'Mensaje al chat', onClick: () => openChat({ compose: true }) },
    { icon: 'briefcase-medical', label: 'Elemento del maletín', onClick: () => createKitItem() },
    { icon: 'user-round-search', label: 'Paciente', onClick: () => createPatient() },
    { icon: 'file-heart', label: 'Hoja para el paciente (PDF)', onClick: () => { createSheet(); openPatInfo(null, { tab: 'sheets' }); } },
    { icon: 'signature', label: 'Consentimiento (PDF)', onClick: () => { createConsent(); openPatInfo(null, { tab: 'consents' }); } },
    { icon: 'file-text', label: 'Protocolo (PDF)', onClick: () => { addPdfs('protocols'); openDocSection('protocols'); } }, // el selector se abre en el mismo toque (iPhone)
    { icon: 'library-big', label: 'Documento de la Biblioteca', onClick: () => editDoc('library', null) },
    { icon: 'phone', label: 'Teléfono', onClick: () => createContact() },
    '-',
    ...(sec === 'notes' ? [folderItem(TREES.notes, nf)] : sec === 'snippets' ? [folderItem(TREES.snippets, sf)] : sec === 'drugs' ? [folderItem(TREES.drugs, df)]
      : [folderItem(TREES.notes, null), folderItem(TREES.snippets, null), folderItem(TREES.drugs, null)])
  ]);
}

// ====================== Búsqueda global (#/buscar) ======================
// Cada fuente busca en un tipo de elemento. Para añadir el Vademécum: una entrada más aquí.
const byUpdated = (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0);
const SEARCH_SOURCES = [
  {
    // v2.18.0: las hojas de ataque, aparte y primero (por nombre o por dónde están: «bradicardia», «arritmias»…)
    id: 'quick', name: 'Hojas de ataque', icon: 'zap', all: 'Ver todas las hojas',
    loaded: () => store.loaded.notes,
    run: (words) => liveNotes().filter((n) => n.quick && words.every((w) => norm(`${n.title || ''} ${quickWhere(n)}`).includes(w) || searchable(n).includes(w)))
      .sort((a, b) => (words.every((w) => norm(b.title || '').includes(w)) - words.every((w) => norm(a.title || '').includes(w))) || (a.title || '').localeCompare(b.title || '', 'es')),
    card: (n, q) => noteCard(n, { search: q, sort: 'updated', showPath: true })
  },
  {
    id: 'notes', name: 'Apuntes', icon: 'notebook-text', all: 'Ver todos los apuntes',
    loaded: () => store.loaded.notes,
    run: (words) => liveNotes().filter((n) => !n.quick && words.every((w) => searchable(n).includes(w))).sort(byUpdated),
    card: (n, q) => noteCard(n, { search: q, sort: 'updated' })
  },
  {
    id: 'snippets', name: 'Prerredactados', icon: 'clipboard-list', all: 'Ver todos los prerredactados',
    loaded: () => store.loaded.snippets,
    run: (words) => allSnippets().filter((s) => snippetMatches(s, words)).sort(byUpdated),
    card: (s, q) => snippetCard(s, { search: q, showPath: true, onLongPress: longPressed, onOpen: openSnippetFromSearch })
  },
  {
    // Vademécum: principio activo, nombres comerciales, presentaciones e indicaciones (sin tildes ni mayúsculas)
    id: 'drugs', get name() { return S.drugBoth ? 'Vademécum (adulto y pediátrico)' : drugProfile() === 'ped' ? 'Vademécum pediátrico' : 'Vademécum'; },
    icon: 'pill', all: 'Ver todos los fármacos', none: 'No hay fármacos que coincidan.',
    loaded: () => store.loaded.drugs,
    // v1.32.0: el perfil activo; con «Buscar también en …», los dos
    run: (words) => rankDrugs(liveDrugs(S.drugBoth ? 'all' : drugProfile()).filter((d) => drugMatches(d, words)), words),
    card: (d, q) => drugCard(d, { search: q, showPath: true, onLongPress: longPressed, onOpen: openDrugInVademecum })
  },
  {
    // Chat personal (v1.19.0): texto y nombres de archivo de los mensajes cargados (últimos 200 + fijados)
    id: 'chat', name: 'Chat', icon: 'message-circle', all: 'Ver todos los mensajes', none: 'No hay mensajes que coincidan.',
    loaded: () => chatReady(),
    run: (words) => chatSearch(words),
    card: (m) => chatCard(m, { onOpen: (id) => openChat({ focusId: id }) })
  },
  {
    // Escalas clínicas (v1.59.0): nombre, sinónimos, descripción y preguntas
    id: 'scales', name: 'Escalas', icon: 'gauge', all: 'Ver todas las escalas', none: 'No hay escalas que coincidan.',
    loaded: () => true,
    run: (words) => scaleSearch(words),
    card: (sc) => scaleCard(sc, { onOpen: (id) => openScales(id) })
  },
  {
    // Maletín (v1.60.0): nombre, presentación, lote, ubicación, nota y nombre del maletín
    id: 'kits', name: 'Maletín', icon: 'briefcase-medical', all: 'Ver todo', none: 'Nada del maletín coincide.',
    loaded: () => !!(store.loaded.kits && store.loaded.kitItems),
    run: (words) => kitSearch(words),
    card: (it) => kitItemCard(it, { onOpen: (x) => openKits(x.kitId, { flash: x.id }) })
  },
  {
    // Pacientes (v1.63.0): referencia, motivo, etiquetas, pendientes y evolución (v1.67.0: también en «Ordenador público»)
    id: 'patients', name: 'Pacientes', icon: 'user-round-search', all: 'Ver todos', none: 'Ningún paciente coincide.',
    loaded: () => patientsLoaded(),
    run: (words) => patientSearch(words),
    card: (p) => patientCard(p, { onOpen: (x) => openPatients(x.id) })
  },
  {
    // Teléfonos (v1.78.0): nombre, área, lugar, nota, etiqueta y cifras del número; se llama desde el resultado
    id: 'phones', name: 'Teléfonos', icon: 'phone', all: 'Ver todos', none: 'Ningún teléfono coincide.',
    loaded: () => phonesLoaded(),
    run: (words) => phoneSearch(words),
    card: (c) => phoneCard(c)
  },
  {
    // Protocolos (v1.79.0): título, carpeta, lugar, etiquetas, año, nota y nombre del PDF
    id: 'protocols', name: 'Protocolos', icon: 'file-text', all: 'Ver todos', none: 'Ningún protocolo coincide.',
    loaded: () => docsLoaded('protocols'),
    run: (words) => docSearch('protocols', words),
    card: (d) => docCard('protocols', d)
  },
  {
    // Biblioteca (v1.81.0): título, tipo, sociedad, especialidad, etiquetas, año, nota y dominio
    id: 'library', name: 'Biblioteca', icon: 'library-big', all: 'Ver todos', none: 'Ningún documento coincide.',
    loaded: () => docsLoaded('library'),
    run: (words) => docSearch('library', words),
    card: (d) => docCard('library', d)
  },
  {
    // Info paciente (v1.80.0): hojas (título, carpeta, etiquetas y texto) y consentimientos
    id: 'patinfo', name: 'Hojas para el paciente', icon: 'file-heart', all: 'Ver todas', none: 'Ninguna hoja coincide.',
    loaded: () => patInfoLoaded(),
    run: (words) => patInfoSearch(words),
    card: (d) => patInfoCard(d, { onOpen: (id) => openPatInfo(id) })
  },
  {
    id: 'consents', name: 'Consentimientos', icon: 'signature', all: 'Ver todos', none: 'Ningún consentimiento coincide.',
    loaded: () => docsLoaded('consents'),
    run: (words) => docSearch('consents', words),
    card: (d) => docCard('consents', d)
  }
];

/** Abre Buscar. Es una sección de primer nivel: «atrás» desde ella vuelve a Inicio. */
async function openFind() {
  saveSoon.flush(); flushSnippet(); flushDrug();
  closeDrawer();
  if (S.view.type !== 'search' || S.noteId || currentSnippet() || currentDrug()) {
    await backTo(-1);
    history.pushState({ d: (history.state?.d || 0) + 1, lv: 0, nt: 0 }, '', NAV_SEARCH.route);
    applyHash();
  } else if (S.find) { S.find = ''; $('#find-input').value = ''; renderFind(); }
  $('#find-input').focus();
}

/** Prerredactado abierto desde Buscar: se abre dentro de Prerredactados y «atrás» vuelve a Buscar */
function openSnippetFromSearch(id, opts = {}) {
  S.view = { type: 'snippets', id: null };
  S.search = ''; $('#search').value = '';
  renderSection(); renderSidebar(); renderList();
  openSnippet(id, { push: true, ...opts });
}

/**
 * v1.72.0: desde «Aparece en estas notas y prerredactados» de una ficha: abre la nota o el prerredactado en lectura
 * y lleva a la mención n.º `n` del fármaco (enlace a mano o reconocido), desplegando su sección y resaltándola.
 */
function jumpToMention({ kind, id, drugId, scaleId, n = 0, name = '' }) {
  if (kind === 'n') openNote(id, { push: true, read: true }); else openSnippetFromSearch(id, { read: true });
  const box = kind === 'n' ? '#content' : '#snip-content';
  const scroller = kind === 'n' ? '#ed-scroll' : '#snip-scroll';
  const ed = kind === 'n' ? editor : snipEditor;
  const sel = scaleId ? `[data-scale="${scaleId}"], [data-auto-scale="${scaleId}"]` : `[data-drug="${drugId}"], [data-auto-drug="${drugId}"]`;
  const t0 = Date.now();
  // Si no hay marcas (detección apagada o nombre escrito de otra forma), se busca el texto tal cual
  const byText = () => {
    const want = norm(name || '');
    if (want.length < 3) return [];
    const root = document.querySelector(box), out = [];
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let t = w.nextNode(); t; t = w.nextNode()) {
      if (t.parentElement?.closest('.note-toc, .sec-copy, button')) continue;
      if (norm(t.data).includes(want)) out.push(t.parentElement);
    }
    return out;
  };
  const find = () => {
    let all = [...document.querySelectorAll(`${box} ${sel.split(', ').join(`, ${box} `)}`)];
    if (!all.length && Date.now() - t0 > 1200) all = byText();
    return all.length ? all[Math.min(n, all.length - 1)] : null;
  };
  // Desplazamiento a mano en el contenedor de la nota (scrollIntoView falla a veces en iOS con capas fijas)
  const center = (t, smooth) => {
    const sc = document.querySelector(scroller);
    if (!sc || !t.isConnected) return;
    const r = t.getBoundingClientRect(), rs = sc.getBoundingClientRect();
    const top = sc.scrollTop + (r.top - rs.top) - (sc.clientHeight / 2) + r.height / 2;
    sc.scrollTo({ top: Math.max(0, top), behavior: smooth ? 'smooth' : 'auto' });
  };
  const flash = (t) => { t.classList.remove('mention-flash'); void t.offsetWidth; t.classList.add('mention-flash'); setTimeout(() => t.classList.remove('mention-flash'), 2600); };
  const tick = () => {
    const ready = kind === 'n' ? S.noteId === id && S.bodyReady : !$('#snip-wrap')?.classList.contains('hidden');
    const target = ready ? find() : null;
    if (!target) { if (Date.now() - t0 < 6000) setTimeout(tick, 150); return; }
    ed?.reveal?.(target);
    requestAnimationFrame(() => { center(target, true); flash(target); });
    // Al abrir, el editor puede volver a pintar el contenido o subir arriba: se recoloca después
    [450, 1000].forEach((ms) => setTimeout(() => {
      const t2 = find();
      if (!t2) return;
      if (t2 !== target) { ed?.reveal?.(t2); flash(t2); }
      const r = t2.getBoundingClientRect(), sc = document.querySelector(scroller)?.getBoundingClientRect();
      if (sc && (r.top < sc.top + 40 || r.bottom > sc.bottom - 40)) center(t2, false);
    }, ms));
  };
  setTimeout(tick, 150);
}

/**
 * Ficha de un fármaco abierta desde Buscar o desde un enlace de una nota: se abre dentro del Vademécum
 * y «atrás» vuelve a donde estabas (Buscar o la nota).
 */
function openDrugInVademecum(id, o = {}) {
  const d = store.drugs.get(id);
  if (!d || d.trashed) { toast(d ? 'Ese fármaco está en la papelera del Vademécum' : 'Ese fármaco ya no existe', 'error'); return; }
  saveSoon.flush(); flushSnippet();
  if (S.noteId) { S.noteId = null; S.bodyReady = false; S.reading = false; }
  closeSnippet({ fromHash: true });
  S.view = { type: 'drugs', id: null };
  S.search = ''; $('#search').value = '';
  renderSection(); renderSidebar(); renderList();
  openDrug(id, { push: true, brand: o?.brand || '' });
}

const renderFindSoon = debounce(() => { if (S.view.type === 'search') renderFind(); }, 80);
function renderFind() {
  const q = S.find;
  const words = norm(q.trim()).split(/\s+/).filter(Boolean);
  const res = SEARCH_SOURCES.filter((src) => !src.hide?.()).map((src) => ({ src, list: words.length && src.loaded() ? src.run(words) : [] }));
  const total = res.reduce((t, r) => t + r.list.length, 0);
  if (S.findFilter !== 'all' && !SEARCH_SOURCES.some((x) => x.id === S.findFilter)) S.findFilter = 'all';
  // v2.55.0: si lo escrito es un fármaco (nombre o marca), se elige solo «Vademécum» (salvo que elijas otro filtro a mano)
  if (!words.length) S.findManual = false;
  if (!S.findManual) {
    const qn = norm(q.trim());
    const dl = res.find((r) => r.src.id === 'drugs')?.list || [];
    const hit = qn.length >= 3 && dl.some((d) => [d.name, ...(d.brands || [])].some((n) => norm(String(n || '')).startsWith(qn)));
    if (hit) S.findFilter = 'drugs'; else if (S.findFilter === 'drugs') S.findFilter = 'all';
  }
  const chip = (id, label, n) => el('button', {
    class: `find-chip ${S.findFilter === id ? 'on' : ''}`, type: 'button', role: 'tab', 'aria-selected': String(S.findFilter === id),
    onclick: () => { S.findFilter = id; S.findManual = true; renderFind(); $('#find-scroll').scrollTop = 0; }
  }, label, words.length ? el('span', { class: 'n' }, n) : null);
  $('#find-filters').replaceChildren(chip('all', 'Todo', total), ...res.map((r) => chip(r.src.id, [icon(r.src.icon), ` ${r.src.name}`], r.list.length)));

  const box = $('#find-results');
  if (!words.length) {
    // v1.77.0: antes de escribir, los 6 más usados arriba
    const used = usedItems(6);
    box.replaceChildren(used.length ? el('div', { class: 'find-used' }, el('div', { class: 'find-sec' }, el('span', {}, icon('history'), ' Más usados')),
      el('div', { class: 'find-used-list' }, ...used.map((x) => usedLink(x, { onRemoved: () => renderFind() })))) : '',
    el('div', { class: 'find-hint' }, el('p', { class: 'big' }, icon('search')),
      el('p', {}, 'Busca a la vez en tus apuntes, prerredactados, fármacos (también por nombre comercial), escalas, el maletín, los pacientes y el chat.'),
      el('p', { class: 'small' }, 'Sin tildes ni mayúsculas: «tension» encuentra «Tensión». Varias palabras = deben aparecer todas.')));
    return;
  }
  if (res.every((r) => !r.src.loaded())) { box.replaceChildren(el('div', { class: 'list-empty' }, 'Cargando…')); return; }
  const shown = res.filter((r) => S.findFilter === 'all' || r.src.id === S.findFilter);
  const out = [];
  const cs = contentSearchBar();
  if (cs && (S.findFilter === 'all' || S.findFilter === 'notes')) out.push(cs);
  for (const { src, list } of shown) {
    if (S.findFilter === 'all' && !list.length) continue;
    const max = S.findFilter === 'all' ? 5 : 300;
    out.push(el('div', { class: 'find-sec' }, el('span', {}, icon(src.icon), ` ${src.name} · ${list.length}`)));
    if (!list.length) { out.push(el('div', { class: 'fx-hint' }, src.none || `No hay ${src.name.toLowerCase()} que coincidan.`)); continue; }
    out.push(lazyBlock('home-notes', list.slice(0, max), (it) => src.card(it, q), `find:${src.id}:${S.findFilter}:${q}`));
    if (list.length > max) {
      out.push(el('button', { class: 'btn find-more', type: 'button', onclick: () => { S.findFilter = src.id; renderFind(); $('#find-scroll').scrollTop = 0; } },
        S.findFilter === 'all' ? `${src.all} (${list.length})` : `Mostrando ${max} de ${list.length}. Afina la búsqueda.`));
    }
  }
  // v1.32.0: buscar también en el otro perfil del Vademécum (adulto / pediátrico)
  const other = drugProfile() === 'ped' ? 'adult' : 'ped';
  if (words.length && (S.findFilter === 'all' || S.findFilter === 'drugs') && (S.drugBoth || liveDrugs(other).length)) {
    out.push(el('button', { class: 'btn sm find-more', type: 'button', onclick: () => { S.drugBoth = !S.drugBoth; renderFind(); } },
      icon('pill'), S.drugBoth ? ` Buscar solo en el ${drugProfile() === 'ped' ? 'pediátrico' : 'adulto'}` : ` Buscar también en el ${other === 'ped' ? 'pediátrico' : 'adulto'}`));
  }
  if (!out.some((x) => !x.classList.contains('cs-bar') && !x.classList.contains('find-more'))) out.unshift(el('div', { class: 'list-empty' }, `Sin resultados para «${q.trim()}».`));
  box.replaceChildren(...out);
}

/**
 * Aviso sobre la búsqueda en el CONTENIDO de las notas (título, etiquetas y vista previa siempre son instantáneos):
 *  - Confianza: mientras se descarga en segundo plano, «Preparando la búsqueda en el contenido… X de N».
 *  - Ordenador público: botón «Buscar también en el contenido» (descarga los cuerpos bajo demanda).
 */
function contentSearchBar() {
  const total = store.notes.size;
  const have = bodiesAvailable();
  if (!total || have >= total) return null;
  if (bodyState.persist || S.contentSearch) {
    if (!bodyState.syncing && !bodyState.error) return null;
    return el('div', { class: 'cs-bar muted small' }, bodyState.error && !bodyState.syncing
      ? `Sin conexión: se busca en el contenido de ${have.toLocaleString('es-ES')} de ${total.toLocaleString('es-ES')} apuntes (y en todos los títulos y etiquetas).`
      : `Preparando la búsqueda en el contenido… ${have.toLocaleString('es-ES')} de ${total.toLocaleString('es-ES')} apuntes`);
  }
  return el('div', { class: 'cs-bar' },
    el('span', { class: 'muted small' }, 'Se busca en títulos, etiquetas y el principio de cada apunte.'),
    el('button', { class: 'btn sm', type: 'button', onclick: () => { S.contentSearch = true; syncBodies(); renderFind(); renderList(); } },
      icon('search'), ' Buscar también en el contenido'));
}

// ====================== Barra lateral ======================
function renderAll() { renderSidebar(); renderList(); }

/** Barra lateral según la sección: Notas (vistas, carpetas, etiquetas) o Prerredactados (vistas, carpetas). Inicio y Buscar: sin barra. */
function renderSidebar() {
  const live = liveNotes();
  const tags = [...store.tags.values()].sort((a, b) => a.name.localeCompare(b.name, 'es'));
  const sec = sectionOf();
  const T = TREES[sec];
  $('#app').dataset.side = T ? '1' : '0';
  if (!T) { closeDrawer(); return; }
  $('#side-title').textContent = T.rootName;
  const v = S.view;
  const navItem = (ico, lbl, count, type) => el('button', {
    class: `nav-item ${v.type === type ? 'active' : ''}`, type: 'button', onclick: () => setView({ type, id: null })
  }, el('span', { class: 'ico' }, iconOr(ico)), el('span', { class: 'lbl' }, lbl), el('span', { class: 'count' }, count || ''));
  const body = [el('button', { class: 'btn primary block', type: 'button', onclick: () => T.newItem() }, `＋ ${T.txt.newOne}`)];

  if (sec === 'notes') {
    body.push(el('nav', { class: 'side-nav' },
      navItem('arrow-down-a-z', 'Todos los temas (A-Z)', live.length, 'all'),
      navItem('zap', 'Hojas de ataque', live.filter((n) => n.quick).length, 'quick'),
      navItem('pin', 'Fijados', live.filter((n) => n.pinned).length, 'pinned'),
      navItem('clock', 'Recientes', null, 'recent'),
      navItem('trash-2', 'Papelera', [...store.notes.values()].filter((n) => n.trashed).length, 'trash')));
  } else if (sec === 'drugs') {
    const all = liveDrugs();
    body.push(el('nav', { class: 'side-nav' },
      navItem('arrow-down-a-z', 'A-Z', all.length, 'daz'),
      navItem('star', 'Favoritos', all.filter((x) => x.favorite).length, 'dfav'),
      navItem('clock', 'Recientes', null, 'drecent'),
      navItem('triangle-alert', 'Por revisar', all.filter((x) => x.reviewed === false).length, 'dreview'),
      navItem('trash-2', 'Papelera', [...store.drugs.values()].filter((x) => x.trashed && profOf(x) === drugProfile()).length, 'dtrash')));
  } else {
    const all = allSnippets();
    body.push(el('nav', { class: 'side-nav' },
      navItem('clipboard-list', 'Todos', all.length, 'sall'),
      navItem('star', 'Favoritos', all.filter((x) => x.favorite).length, 'sfav'),
      navItem('flame', 'Más usados', null, 'sused'),
      navItem('clock', 'Recientes', null, 'srecent')));
  }

  // Carpetas del árbol de la sección (recuento con subcarpetas)
  const totals = folderTotals(T);
  const rows = [];
  const walk = (parentId, depth) => {
    for (const f of sortedChildren(parentId, T)) {
      const kids = childFolders(f.id, T.map()).length > 0;
      const open = S.expanded.has(f.id);
      const row = el('div', {
        class: `tree-row ${v.type === T.folder && v.id === f.id ? 'active' : ''}`,
        style: { '--depth': depth }, role: 'button', tabindex: '0', // nombre completo al pasar el ratón si no cabe: initAutoTitles (ui.js)
        onclick: (e) => { if (!longPressed(e.currentTarget) && !e.target.closest('.caret,.more')) setView({ type: T.folder, id: f.id }); },
        onkeydown: (e) => { if (e.key === 'Enter') setView({ type: T.folder, id: f.id }); }
      },
        el('span', { class: `caret ${kids ? '' : 'empty'}`, onclick: (e) => { e.stopPropagation(); toggleFolder(f.id); } }, open ? '▼' : '▶'),
        el('span', { class: 'dot', style: f.color ? { background: f.color } : {} }),
        el('span', { class: 'lbl' }, f.name),
        el('span', { class: 'count' }, totals.get(f.id) || ''),
        el('button', { class: 'more', title: 'Opciones', 'aria-label': 'Opciones de carpeta', onclick: (e) => { e.stopPropagation(); folderMenu(e.currentTarget, f, { T }); } }, icon('ellipsis')));
      dropTarget(row, f.id, T);
      bindContext(row, (a) => folderMenu(a, f, { T }));
      rows.push(row);
      if (kids && open) walk(f.id, depth + 1);
    }
  };
  walk(null, 0);
  const rootLink = el('button', { type: 'button', class: `side-link ${v.type === T.root ? 'on' : ''}`, title: 'Abrir el explorador de carpetas', onclick: () => setView({ type: T.root, id: null }) }, 'Carpetas');
  dropTarget(rootLink, null, T);
  body.push(el('div', { class: 'side-section' },
    el('div', { class: 'side-title' }, rootLink,
      el('button', { class: 'icon-btn sm', type: 'button', title: 'Nueva carpeta', 'aria-label': 'Nueva carpeta', onclick: () => newFolder(null, T) }, icon('plus'))),
    el('div', { class: 'tree' }, rows.length ? rows : el('div', { class: 'side-empty' }, 'Crea tu primera carpeta con ＋'))));

  if (sec === 'notes') {
    const tagCount = new Map();
    for (const n of live) for (const t of n.tags || []) tagCount.set(t, (tagCount.get(t) || 0) + 1);
    body.push(el('div', { class: 'side-section' },
      el('div', { class: 'side-title' }, el('span', {}, 'Etiquetas')),
      el('div', { class: 'tag-list' }, tags.length ? tags.map((t) => el('div', {
        class: `tag-item ${v.type === 'tag' && v.id === t.id ? 'active' : ''}`, role: 'button', tabindex: '0',
        onclick: (e) => { if (!e.target.closest('.more')) setView({ type: 'tag', id: t.id }); }
      },
        el('span', { class: 'hash', style: t.color ? { color: t.color } : {} }, icon('tag')),
        el('span', { class: 'lbl' }, t.name),
        el('span', { class: 'count' }, tagCount.get(t.id) || ''),
        el('button', { class: 'more', 'aria-label': 'Opciones de etiqueta', onclick: (e) => { e.stopPropagation(); tagMenu(e.currentTarget, t); } }, icon('ellipsis'))
      )) : el('div', { class: 'side-empty' }, 'Añade etiquetas desde un apunte'))));
  }
  if (sec === 'snippets') { // v1.58.0: las mismas etiquetas que las notas
    const cnt = new Map();
    for (const x of allSnippets()) for (const t of x.tags || []) cnt.set(t, (cnt.get(t) || 0) + 1);
    const used = tags.filter((t) => cnt.get(t.id));
    body.push(el('div', { class: 'side-section' },
      el('div', { class: 'side-title' }, el('span', {}, 'Etiquetas')),
      el('div', { class: 'tag-list' }, used.length ? used.map((t) => el('div', {
        class: `tag-item ${v.type === 'stag' && v.id === t.id ? 'active' : ''}`, role: 'button', tabindex: '0',
        onclick: (e) => { if (!e.target.closest('.more')) setView({ type: 'stag', id: t.id }); }
      },
        el('span', { class: 'hash', style: t.color ? { color: t.color } : {} }, icon('tag')),
        el('span', { class: 'lbl' }, t.name),
        el('span', { class: 'count' }, cnt.get(t.id) || ''),
        el('button', { class: 'more', 'aria-label': 'Opciones de etiqueta', onclick: (e) => { e.stopPropagation(); tagMenu(e.currentTarget, t); } }, icon('ellipsis'))
      )) : el('div', { class: 'side-empty' }, 'Añade etiquetas desde un prerredactado'))));
  }
  // v2.73.0: el Vademécum ya no tiene etiquetas (solo carpetas por grupo farmacológico)
  $('#side-body').replaceChildren(...body);
}

function toggleFolder(id) {
  if (S.expanded.has(id)) S.expanded.delete(id); else S.expanded.add(id);
  localStorage.setItem('drfolio.expanded', JSON.stringify([...S.expanded]));
  renderSidebar();
}

// ---------- Carpetas (sirven para los dos árboles: T = TREES.notes | TREES.snippets) ----------
/** Recuento de elementos por carpeta, incluidas sus subcarpetas: Map(id → total) */
function folderTotals(T = TREES.notes, items = T.items()) {
  const direct = new Map();
  for (const n of items) if (n.folderId) direct.set(n.folderId, (direct.get(n.folderId) || 0) + 1);
  const kids = new Map();
  for (const f of T.map().values()) {
    const k = f.parentId || null;
    if (!kids.has(k)) kids.set(k, []);
    kids.get(k).push(f.id);
  }
  const out = new Map();
  const seen = new Set();
  const sum = (id) => {
    if (out.has(id)) return out.get(id);
    if (seen.has(id)) return 0; // protección ante ciclos
    seen.add(id);
    const t = (direct.get(id) || 0) + (kids.get(id) || []).reduce((acc, k) => acc + sum(k), 0);
    out.set(id, t);
    return t;
  };
  for (const id of T.map().keys()) sum(id);
  return out;
}

/** Subcarpetas ordenadas según la preferencia (manual = campo `order`, o por nombre) */
function sortedChildren(parentId, T = TREES.notes) {
  const list = childFolders(parentId, T.map());
  if (T.folderSort() !== 'manual') list.sort((a, b) => a.name.localeCompare(b.name, 'es', { numeric: true, sensitivity: 'base' }));
  return list;
}

function setFolderSort(mode, T = TREES.notes) {
  T.setSort(mode);
  renderSidebar(); renderList();
}

/** Subir / bajar una carpeta entre sus hermanas (orden manual). Renumera el campo `order`. */
function shiftFolder(f, dir, T = TREES.notes) {
  if (T.folderSort() !== 'manual') { T.setSort('manual'); toast('Orden manual activado', 'ok'); }
  const sibs = childFolders(f.parentId || null, T.map());
  const i = sibs.findIndex((x) => x.id === f.id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= sibs.length) return;
  [sibs[i], sibs[j]] = [sibs[j], sibs[i]];
  sibs.forEach((x, k) => {
    const order = (k + 1) * 1000;
    if (x.order !== order) { x.order = order; patch(T.col, x.id, { order }); }
  });
  renderSidebar(); renderList();
}

async function newFolder(parentId, T = TREES.notes) {
  // v1.34.0: en el Vademécum, carpetas estándar sugeridas (las mismas en adulto y pediátrico) o un nombre libre
  const name = T.id === 'drugs' ? await pickFolderName(parentId, drugProfile())
    : await prompt(parentId ? 'Nueva subcarpeta' : 'Nueva carpeta', '', { placeholder: T.txt.folderHint });
  if (!name) return;
  const id = newId(T.col);
  const now = Date.now();
  const data = { name, parentId: parentId || null, color: null, order: now, createdAt: now, updatedAt: now, ...(T.id === 'drugs' && drugProfile() === 'ped' ? { profile: 'ped' } : {}) };
  T.map().set(id, { id, ...data }); // visible al instante
  put(T.col, id, data);
  if (parentId && T.id === 'notes') { S.expanded.add(parentId); localStorage.setItem('drfolio.expanded', JSON.stringify([...S.expanded])); }
  renderSidebar(); renderList();
  return id;
}

function folderMenu(anchor, f, { here = false, T = TREES.notes } = {}) {
  const sibs = childFolders(f.parentId || null, T.map());
  const i = sibs.findIndex((x) => x.id === f.id);
  const inView = S.view.type === T.folder && S.view.id === f.id;
  menu(anchor, [
    here || inView ? null : { icon: 'folder-open', label: 'Abrir', onClick: () => setView({ type: T.folder, id: f.id }) },
    { icon: 'folder-plus', label: 'Nueva subcarpeta', onClick: () => newFolder(f.id, T) },
    { icon: 'file-plus', label: T.txt.newHere, onClick: () => (inView ? T.newItem() : setView({ type: T.folder, id: f.id }).then(() => T.newItem())) },
    '-',
    { icon: 'pencil', label: 'Renombrar', onClick: async () => {
      const name = await prompt('Renombrar carpeta', f.name);
      if (name) patch(T.col, f.id, { name, updatedAt: Date.now() });
    } },
    { icon: 'palette', label: 'Color', onClick: async () => {
      const c = await colorPicker('Color de la carpeta', ['#ef4444', '#f97316', '#eab308', '#22c55e', '#06b6d4', '#3b82f6', '#8b5cf6', '#ec4899', ''], 'label');
      if (c !== undefined) patch(T.col, f.id, { color: c || null });
    } },
    { icon: 'folder-input', label: 'Mover a…', onClick: () => moveFolder(f, T) },
    i > 0 ? { icon: 'arrow-up', label: 'Subir', onClick: () => shiftFolder(f, -1, T) } : null,
    i >= 0 && i < sibs.length - 1 ? { icon: 'arrow-down', label: 'Bajar', onClick: () => shiftFolder(f, 1, T) } : null,
    ...(T.menuExtra ? ['-', ...T.menuExtra(f.id)] : []),
    '-',
    { icon: 'trash-2', label: 'Eliminar carpeta', danger: true, onClick: () => deleteFolder(f, T) }
  ].filter(Boolean));
}

/** Menú ⋯ de la raíz («Notas» o «Prerredactados») */
function rootMenu(anchor, T = TREES.notes) {
  const cur = T.sortValue();
  menu(anchor, [
    { icon: 'folder-plus', label: 'Nueva carpeta', onClick: () => newFolder(null, T) },
    { icon: 'file-plus', label: T.txt.newOne, onClick: () => T.newItem() },
    ...(T.menuExtra ? T.menuExtra(null) : []),
    ...(T.noRootSort ? [] : ['-', ...T.sortOptions.map(([value, label]) => ({ icon: cur === value ? '●' : '○', label: `Ordenar: ${label.toLowerCase()}`, onClick: () => setFolderSort(value, T) }))])
  ]);
}

// ---------- Mantener pulsado (móvil) / clic derecho (PC) ----------
/** Ancla de menú en un punto de la pantalla */
const pointAnchor = (x, y) => ({ getBoundingClientRect: () => ({ left: x, right: x, top: y, bottom: y, width: 0, height: 0 }) });
/** Abre open(ancla) al mantener pulsado (táctil, 500 ms) o con clic derecho. Tras ello, el clic se ignora. */
function bindContext(node, open, { touch = true } = {}) {
  let timer = null, sx = 0, sy = 0;
  const fire = (x, y) => { node.dataset.lp = String(Date.now()); open(pointAnchor(x, y)); };
  node.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (Date.now() - Number(node.dataset.lp || 0) < 900) return;
    fire(e.clientX, e.clientY);
  });
  if (!touch) return;
  const cancel = () => { clearTimeout(timer); timer = null; };
  node.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') return;
    sx = e.clientX; sy = e.clientY;
    cancel();
    timer = setTimeout(() => { timer = null; navigator.vibrate?.(12); fire(sx, sy); }, 500);
  });
  node.addEventListener('pointermove', (e) => { if (timer && Math.hypot(e.clientX - sx, e.clientY - sy) > 10) cancel(); });
  ['pointerup', 'pointercancel', 'pointerleave', 'dragstart'].forEach((ev) => node.addEventListener(ev, cancel));
}
/** true si el clic llega justo al soltar tras mantener pulsado (hay que ignorarlo) */
const longPressed = (node) => Date.now() - Number(node.dataset.lp || 0) < 900;

// ---------- Arrastrar notas / prerredactados (y carpetas) a una carpeta (ordenador / tablet) ----------
const DRAG_TYPE = 'application/x-drfolio';
let dragging = null; // { tree: 'notes'|'snippets', kind: 'item'|'folder', id }
const canDrag = () => matchMedia('(pointer: fine), (min-width: 640px)').matches;
function makeDraggable(node, kind, id, T = TREES.notes) {
  if (!canDrag()) return;
  node.draggable = true;
  node.addEventListener('dragstart', (e) => {
    dragging = { tree: T.id, kind, id };
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData(DRAG_TYPE, `${T.id}:${kind}:${id}`); // tipo propio: el editor no lo pega como texto
    document.body.classList.add('dragging');
  });
  node.addEventListener('dragend', () => {
    dragging = null;
    document.body.classList.remove('dragging');
    $$('.drop-over').forEach((x) => x.classList.remove('drop-over'));
  });
}
const canDropOn = (folderId, T) => {
  if (!dragging || dragging.tree !== T.id) return false; // no se mezclan los dos árboles
  if (dragging.kind === 'item') return true;
  return folderId !== dragging.id && !(folderId && descendantIds(dragging.id, T.map()).has(folderId));
};
/** Zona donde soltar: folderId = carpeta destino, null = raíz (sin carpeta / nivel principal) */
function dropTarget(node, folderId, T = TREES.notes) {
  node.addEventListener('dragover', (e) => {
    if (!canDropOn(folderId, T)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    node.classList.add('drop-over');
  });
  node.addEventListener('dragleave', (e) => { if (!node.contains(e.relatedTarget)) node.classList.remove('drop-over'); });
  node.addEventListener('drop', (e) => {
    node.classList.remove('drop-over');
    if (!canDropOn(folderId, T)) return;
    e.preventDefault(); e.stopPropagation();
    const { kind, id } = dragging;
    dragging = null;
    if (kind === 'item') T.moveItem(id, folderId);
    else moveFolderTo(id, folderId, T);
  });
}
function moveNoteTo(id, folderId) {
  const n = store.notes.get(id);
  if (!n || n.trashed || (n.folderId || null) === (folderId || null)) return;
  n.folderId = folderId || null; // reflejo inmediato
  patch('notes', id, { folderId: folderId || null, updatedAt: Date.now() });
  const aq = attachedQuick(n); // v2.18.0: su hoja de ataque va con él
  if (aq) { aq.folderId = folderId || null; patch('notes', aq.id, { folderId: folderId || null, updatedAt: Date.now() }); }
  toast(`Apunte movido a ${folderId ? `«${store.folders.get(folderId)?.name || 'carpeta'}»` : '«Apuntes» (sin carpeta)'}`, 'ok');
  renderList(); renderSidebar();
  if (S.noteId === id) renderNoteChrome();
}
function moveFolderTo(id, parentId, T = TREES.notes) {
  const f = T.map().get(id);
  if (!f || (f.parentId || null) === (parentId || null)) return;
  f.parentId = parentId || null;
  const order = Date.now();
  f.order = order;
  patch(T.col, id, { parentId: parentId || null, order, updatedAt: Date.now() });
  toast(`Carpeta movida a ${parentId ? `«${T.map().get(parentId)?.name || 'carpeta'}»` : 'el nivel principal'}`, 'ok');
  renderList(); renderSidebar();
}

async function moveFolder(f, T = TREES.notes) {
  const banned = descendantIds(f.id, T.map());
  const items = [{ id: '__root', label: '— Nivel principal —' },
    ...flatFolders(null, T.map()).filter((x) => !banned.has(x.id)).map((x) => ({ id: x.id, label: x.name, depth: x.depth }))];
  const target = await picker(`Mover «${f.name}» a…`, items);
  if (!target) return;
  moveFolderTo(f.id, target === '__root' ? null : target, T);
}

/** Eliminar carpeta: no se borra nada, su contenido (subcarpetas y elementos) sube a la carpeta superior */
async function deleteFolder(f, T = TREES.notes) {
  const parent = f.parentId ? T.map().get(f.parentId) : null;
  const items = [...store[T.itemCol].values()].filter((n) => n.folderId === f.id);
  const kids = childFolders(f.id, T.map());
  const dest = parent ? `«${parent.name}»` : T.txt.rootDest;
  // Vademécum (v1.27.0): sus enlaces y bibliografía pasan a la carpeta superior; en la raíz se borran (y sus PDF)
  const res = T.id === 'drugs' ? (f.resources || []) : [];
  const resMsg = !res.length ? '' : parent ? ` Sus ${plural(res.length, 'enlace', 'enlaces')} pasarán a «${parent.name}».` : ` Sus ${plural(res.length, 'enlace', 'enlaces')} (y sus PDF) se borrarán.`;
  const ok = await confirm('Eliminar carpeta',
    (items.length || kids.length
      ? `«${f.name}» tiene ${plural(items.length, T.one, T.many)} y ${plural(kids.length, 'subcarpeta', 'subcarpetas')}. No se borra nada: pasarán a ${dest}.`
      : `¿Eliminar la carpeta «${f.name}»?`) + resMsg,
    { okLabel: 'Eliminar carpeta', danger: true });
  if (!ok) return;
  if (res.length && parent) {
    const [list] = mergeResources(parent.resources, res);
    parent.resources = list;
    patch(T.col, parent.id, { resources: list, updatedAt: Date.now() });
  }
  const up = f.parentId || null;
  for (const k of kids) { k.parentId = up; patch(T.col, k.id, { parentId: up }); }
  for (const n of items) { n.folderId = up; patch(T.itemCol, n.id, { folderId: up }); }
  T.map().delete(f.id);
  remove(T.col, f.id);
  if (res.length && !parent) dropUnusedFiles(resFileIds(res));
  if (S.view.type === T.folder && S.view.id === f.id) setView(up ? { type: T.folder, id: up } : { type: T.root, id: null });
  else { renderList(); renderSidebar(); }
}

// ---------- Etiquetas ----------
function tagMenu(anchor, t) {
  menu(anchor, [
    { icon: 'pencil', label: 'Renombrar', onClick: async () => {
      const name = await prompt('Renombrar etiqueta', t.name);
      if (!name || name === t.name) return;
      const other = tagByName(name);
      if (other && other.id !== t.id) { toast('Ya existe una etiqueta con ese nombre', 'error'); return; }
      patch('tags', t.id, { name });
    } },
    { icon: 'palette', label: 'Color', onClick: async () => {
      const c = await colorPicker('Color de la etiqueta', ['#ef4444', '#f97316', '#eab308', '#22c55e', '#06b6d4', '#3b82f6', '#8b5cf6', '#ec4899', ''], 'label');
      if (c !== undefined) patch('tags', t.id, { color: c || null });
    } },
    '-',
    { icon: 'trash-2', label: 'Eliminar etiqueta', danger: true, onClick: async () => {
      if (!await confirm('Eliminar etiqueta', `Se quitará «${t.name}» de todos los apuntes y prerredactados. No se borra nada más.`, { okLabel: 'Eliminar', danger: true })) return;
      for (const n of store.notes.values()) {
        if ((n.tags || []).includes(t.id)) patch('notes', n.id, { tags: n.tags.filter((x) => x !== t.id) });
      }
      for (const sn of store.snippets.values()) {
        if ((sn.tags || []).includes(t.id)) patch('snippets', sn.id, { tags: sn.tags.filter((x) => x !== t.id) });
      }
      remove('tags', t.id);
      if (S.view.type === 'tag' && S.view.id === t.id) setView({ type: 'all', id: null });
      if (S.view.type === 'stag' && S.view.id === t.id) setView({ type: 'snippets', id: null });
    } }
  ]);
}

// ---------- Etiquetas de notas y prerredactados (v1.58.0: la MISMA colección `tags` para los dos) ----------
/** Id de la etiqueta con ese nombre (sin tildes/mayúsculas); la crea si no existe */
function ensureTag(name) {
  name = String(name || '').replace(/^#/, '').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!name) return null;
  let t = tagByName(name);
  if (!t) {
    const id = newId('tags');
    t = { id, name, color: null, createdAt: Date.now() };
    store.tags.set(id, t); // visible al instante
    put('tags', id, { name, color: null, createdAt: t.createdAt });
  }
  return t.id;
}
const tagsSorted = () => [...store.tags.values()].sort((a, b) => a.name.localeCompare(b.name, 'es'));
/** «＋ Etiqueta»: buscar una etiqueta o crearla escribiendo su nombre → id (o null) */
function pickTagFor(current = []) {
  const search = el('input', { type: 'search', placeholder: 'Busca o escribe una etiqueta nueva…', autocomplete: 'off', maxlength: 60, enterkeyhint: 'done' });
  const list = el('div', { class: 'pick-list' });
  let chosen = null, closeFn = () => {};
  const pick = (id) => { chosen = id; closeFn(); };
  const render = () => {
    const raw = search.value.replace(/^#/, '').trim();
    const q = norm(raw);
    const free = tagsSorted().filter((t) => !current.includes(t.id) && (!q || norm(t.name).includes(q)));
    const exact = q && [...store.tags.values()].some((t) => norm(t.name) === q);
    list.replaceChildren(
      ...free.slice(0, 200).map((t, i) => el('button', { type: 'button', class: `pick-item ${i === 0 ? 'kb' : ''}`, onclick: () => pick(t.id) },
        el('span', { style: t.color ? { color: t.color } : {} }, icon('tag')), ` ${t.name}`)),
      ...(raw && !exact ? [el('button', { type: 'button', class: `pick-item tag-new ${free.length ? '' : 'kb'}`, onclick: () => pick(ensureTag(raw)) }, icon('plus'), ` Crear «${raw}»`)] : []),
      ...(!free.length && !raw ? [el('div', { class: 'list-empty' }, store.tags.size ? 'Ya tiene todas tus etiquetas.' : 'Escribe el nombre de la primera etiqueta (p. ej. Cardio).')] : []));
  };
  search.addEventListener('input', render);
  search.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); list.querySelector('.pick-item.kb, .pick-item')?.click(); } });
  render();
  return modal({ title: 'Añadir etiqueta', body: [search, list], actions: [], onOpen: (_b, close) => { closeFn = () => close(); } }).then(() => chosen);
}
/** Chips de color + «＋ Etiqueta» bajo el título (notas y prerredactados; también en el móvil y en lectura) */
function renderTagRow(box, ids = [], { onAdd, onRemove, onOpen, editable = true } = {}) {
  const tags = (ids || []).map((id) => store.tags.get(id)).filter(Boolean);
  box.replaceChildren(...tags.map((t) => el('span', { class: 'chip tag-chip', style: t.color ? { '--tc': t.color } : {} },
    el('span', { role: 'button', tabindex: '0', class: 'tag-open', title: 'Ver todo lo que tiene esta etiqueta', onclick: () => onOpen?.(t.id) }, icon('tag'), ` ${t.name}`),
    editable ? el('button', { class: 'x', type: 'button', title: `Quitar «${t.name}»`, 'aria-label': `Quitar ${t.name}`, onclick: () => onRemove?.(t.id) }, '×') : null)),
  editable ? el('button', { class: 'chip tag-add', type: 'button', onclick: async () => { const id = await pickTagFor(ids || []); if (id) onAdd?.(id); } }, icon('plus'), ' Etiqueta') : null);
}
function addTagToNote(tagId) {
  const n = store.notes.get(S.noteId);
  if (!n || n.trashed || !tagId) return;
  const tags = [...(n.tags || [])];
  if (!tags.includes(tagId)) tags.push(tagId);
  n.tags = tags;
  patch('notes', n.id, { tags, updatedAt: Date.now() });
  renderNoteChrome();
}

function removeTagFromNote(tagId) {
  const n = store.notes.get(S.noteId);
  if (!n) return;
  n.tags = (n.tags || []).filter((t) => t !== tagId);
  patch('notes', n.id, { tags: n.tags, updatedAt: Date.now() });
  renderNoteChrome();
}
/** Etiquetas del prerredactado abierto (mismas etiquetas que las notas) */
function setSnippetTags(id, tags) {
  const sn = store.snippets.get(id);
  if (!sn) return;
  sn.tags = tags;
  patch('snippets', id, { tags, updatedAt: Date.now() });
  renderSnipTags(sn);
  renderSidebarSoon(); renderListSoon();
}
function renderSnipTags(sn) {
  if (!sn) return;
  renderTagRow($('#snip-tags'), sn.tags, {
    onAdd: (id) => setSnippetTags(sn.id, [...new Set([...(sn.tags || []), id])]),
    onRemove: (id) => setSnippetTags(sn.id, (sn.tags || []).filter((x) => x !== id)),
    onOpen: (id) => { flushSnippet(); setView({ type: 'stag', id }); }
  });
}
/** Filtro por etiqueta arriba de la lista (Notas y Prerredactados): Todas · #Cardio · … (solo las que se usan en ese árbol) */
function tagBar(T) {
  const isNotes = T.id === 'notes';
  const cnt = new Map();
  for (const x of isNotes ? liveNotes() : allSnippets()) for (const t of x.tags || []) cnt.set(t, (cnt.get(t) || 0) + 1);
  const tags = tagsSorted().filter((t) => cnt.get(t.id));
  if (!tags.length) return null;
  const vt = isNotes ? 'tag' : 'stag';
  const active = S.view.type === vt ? S.view.id : null;
  return el('div', { class: 'scope-bar tag-bar ntag-bar', role: 'group', 'aria-label': 'Filtrar por etiqueta' },
    el('button', { type: 'button', class: `find-chip ${active ? '' : 'on'}`, 'aria-pressed': String(!active), onclick: () => setView({ type: T.root, id: null }) }, 'Todas'),
    ...tags.map((t) => el('button', {
      type: 'button', class: `find-chip ntag ${active === t.id ? 'on' : ''}`, 'aria-pressed': String(active === t.id), style: t.color ? { '--tc': t.color } : {},
      onclick: () => setView(active === t.id ? { type: T.root, id: null } : { type: vt, id: t.id })
    }, el('span', { class: 'hash' }, icon('tag')), ` ${t.name} `, el('span', { class: 'n' }, String(cnt.get(t.id))))));
}

// ====================== Lista de notas ======================
// Texto de búsqueda de una nota: título + etiquetas + vista previa (siempre, al instante)
// y, si el contenido está descargado (confianza o «Buscar también en el contenido»), todo el texto y la bibliografía.
const searchCache = new Map(); // id -> {k, s}
function searchable(n) {
  const c = searchCache.get(n.id);
  const b = bodyOf(n.id);
  const tagNames = (n.tags || []).map((t) => store.tags.get(t)?.name || '').join(' ');
  const embs = b ? embedIdsIn(b.html).map((id) => store.snippets.get(id)).filter(Boolean) : []; // v2.20.0: también el texto de sus prerredactados incrustados
  const key = `${n.updatedAt}|${n.title}|${tagNames}|${b ? b.v || b.updatedAt || 1 : 0}|${embs.map((x) => x.updatedAt).join(',')}`;
  if (c && c.k === key) return c.s;
  const refs = b ? (b.refs || []).map((r) => `${r.cite || ''} ${r.fileName || ''}`).join(' ') : '';
  const s = norm(`${n.title || ''}\n${tagNames}\n${b ? b.text || '' : n.preview || ''}\n${embs.map((x) => `${x.title || ''} ${x.body || ''}`).join('\n')}\n${refs}`);
  searchCache.set(n.id, { k: key, s });
  return s;
}

function notesForView() {
  const v = S.view;
  let list;
  if (v.type === 'trash') list = [...store.notes.values()].filter((n) => n.trashed);
  else {
    list = liveNotes();
    if (v.type !== 'quick') list = list.filter((n) => !isAttachedQuick(n)); // v2.18.0: la hoja unida va con su apunte
    if (v.type === 'pinned') list = list.filter((n) => n.pinned);
    else if (v.type === 'quick') list = list.filter((n) => n.quick);
    else if (v.type === 'recent') list = list.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).slice(0, 50);
    else if (v.type === 'notes') list = list.filter((n) => !n.folderId);
    else if (v.type === 'folder') { const ids = descendantIds(v.id); list = list.filter((n) => ids.has(n.folderId)); }
    else if (v.type === 'tag') list = list.filter((n) => (n.tags || []).includes(v.id));
  }
  const q = norm(S.search.trim());
  if (q) {
    const words = q.split(/\s+/);
    list = list.filter((n) => { const s = searchable(n) + (n.quick ? ` ${norm(quickWhere(n))}` : ''); return words.every((w) => s.includes(w)); });
  }
  if (v.type === 'recent') return list;
  const cmp = {
    updated: (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0),
    created: (a, b) => (b.createdAt || 0) - (a.createdAt || 0),
    title: (a, b) => (a.title || 'Sin título').localeCompare(b.title || 'Sin título', 'es')
  }[S.sort] || ((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  if (v.type === 'all' || v.type === 'quick') return list.sort((a, b) => (a.title || 'Sin título').localeCompare(b.title || 'Sin título', 'es') || (!!b.quick - !!a.quick));
  return list.sort((a, b) => (v.type !== 'trash' && (!!b.pinned - !!a.pinned || !!b.quick - !!a.quick)) || cmp(a, b));
}

function viewTitle() {
  const v = S.view;
  if (v.type === 'notes') return 'Apuntes';
  if (v.type === 'recent') return 'Recientes';
  if (v.type === 'pinned') return 'Fijados';
  if (v.type === 'quick') return 'Hojas de ataque';
  if (v.type === 'trash') return 'Papelera';
  if (v.type === 'snippets') return 'Prerredactados';
  if (v.type === 'sall') return 'Todos los prerredactados';
  if (v.type === 'sfav') return 'Favoritos';
  if (v.type === 'sused') return 'Más usados';
  if (v.type === 'srecent') return 'Recientes';
  if (v.type === 'drugs') return drugProfile() === 'ped' ? 'Vademécum pediátrico' : 'Vademécum';
  if (v.type === 'daz') return 'Vademécum A-Z';
  if (v.type === 'dfav') return 'Fármacos favoritos';
  if (v.type === 'drecent') return 'Consultados recientemente';
  if (v.type === 'dreview') return 'Pendientes de revisar';
  if (v.type === 'dtrash') return 'Papelera del Vademécum';
  if (v.type === 'dfolder') return store.drugFolders.get(v.id)?.name || 'Carpeta';
  if (v.type === 'folder') return store.folders.get(v.id)?.name || 'Carpeta';
  if (v.type === 'sfolder') return store.snippetFolders.get(v.id)?.name || 'Carpeta';
  if (v.type === 'tag' || v.type === 'stag') return `#${store.tags.get(v.id)?.name || 'etiqueta'}`;
  return 'Todos los temas (A-Z)';
}

function snippetNode(n, search = S.search) {
  const b = bodyOf(n.id);
  const text = ((b ? b.text : n.preview) || '').replace(/\s+/g, ' ').trim();
  const q = norm(search.trim()).split(/\s+/).filter(Boolean)[0];
  if (!q || !text) return text.slice(0, 160) || 'Sin contenido';
  const nt = norm(text);
  const i = nt.indexOf(q);
  if (i < 0) return text.slice(0, 160);
  const start = Math.max(0, i - 50);
  const frag = document.createDocumentFragment();
  frag.append(start ? '…' : '', text.slice(start, i), el('mark', {}, text.slice(i, i + q.length)), text.slice(i + q.length, i + q.length + 110));
  return frag;
}

/** El selector «Ordenar» cambia de opciones según el árbol (notas: fecha/título · prerredactados: manual/nombre/uso/recientes) */
function syncSortSelect(T) {
  const sel = $('#sort');
  const kind = T?.id === 'snippets' ? 'snippets' : 'notes';
  if (sel.dataset.kind !== kind) {
    const opts = kind === 'snippets' ? SNIP_SORTS : [['updated', 'Modificadas'], ['created', 'Creadas'], ['title', 'Título']];
    sel.replaceChildren(...opts.map(([value, label]) => el('option', { value }, label)));
    sel.dataset.kind = kind;
  }
  sel.value = kind === 'snippets' ? snipSort() : S.sort;
}

function renderList() {
  if (!treeOf(S.view.type)) return; // Inicio y Buscar no usan la lista
  const v = S.view;
  const T = treeOf(v.type);
  const snip = T?.id === 'snippets';
  $('#list-title').textContent = viewTitle();
  const box = $('#note-list');
  $('#btn-new-note').title = T?.id === 'drugs' ? 'Nuevo fármaco' : snip ? 'Nuevo prerredactado' : 'Nuevo apunte';
  $('#btn-layout').classList.toggle('hidden', !T || v.type === 'trash' || v.type === 'dtrash');
  $('#btn-layout').replaceChildren(icon(S.layout === 'grid' ? 'list' : 'layout-grid'));
  $('#btn-layout').title = S.layout === 'grid' ? 'Ver como lista' : 'Ver como cuadrícula';
  $('#btn-list-more').classList.toggle('hidden', !T || !(v.type === T.root || v.type === T.folder));
  syncSortSelect(T);
  $('#sort').classList.toggle('hidden', ['recent', 'sused', 'srecent', 'all', 'quick'].includes(v.type) || T?.id === 'drugs'); // v2.7.0: «Todos los temas» va siempre A-Z // el Vademécum va siempre A-Z
  // v1.42.2: textos cortos y claros (sin atajos de teclado)
  $('#search').placeholder = T?.id === 'drugs' ? (v.type === 'dtrash' ? 'Buscar en la papelera' : 'Busca un fármaco o una marca')
    : T && v.type === T.folder ? `Buscar en ${T.map().get(v.id)?.name || 'esta carpeta'}`
    : T && v.type === T.root ? T.txt.searchAll : 'Buscar';
  renderCrumbs();
  // v1.42.5: buscando en el Vademécum la búsqueda es global: la cabecera no enseña la carpeta abierta (parecía buscar solo ahí)
  if (T?.id === 'drugs' && S.search.trim() && v.type !== 'dtrash') { $('#list-title').textContent = 'Vademécum'; $('#crumbs').classList.add('hidden'); }
  if (T?.id === 'drugs') { $('#list-trash-bar').classList.add('hidden'); renderDrugView(box, T); return; }
  if (snip) { $('#list-trash-bar').classList.add('hidden'); renderSnippetView(box, T); return; }
  $('#list-trash-bar').classList.toggle('hidden', v.type !== 'trash' || !notesForView().length);
  if (!store.loaded.notes) { box.replaceChildren(el('div', { class: 'list-empty' }, 'Cargando apuntes…')); return; }
  if (v.type === 'folder' && !store.folders.has(v.id)) {
    box.replaceChildren(el('div', { class: 'list-empty' }, store.loaded.folders ? 'Esta carpeta ya no existe.' : 'Cargando carpetas…'));
    return;
  }
  if (v.type === 'notes' || v.type === 'folder') { renderExplorer(box, TREES.notes); return; }
  const notes = notesForView();
  if (!notes.length) {
    box.replaceChildren(el('div', { class: 'list-empty' },
      S.search ? 'No hay apuntes que coincidan.' : v.type === 'trash' ? 'La papelera está vacía.'
        : v.type === 'quick' ? 'Aún no tienes ninguna hoja de ataque: el resumen de un tema en una pantalla (claves, algoritmo, alarma, tratamiento y destino).' : 'Aún no hay apuntes aquí.',
      v.type === 'quick' && !S.search ? el('p', {}, el('button', { class: 'btn primary qa-new', type: 'button', onclick: () => newNote({ quick: true }) }, icon('zap'), ' Crear la primera')) : null));
    return;
  }
  if (v.type === 'trash') { box.replaceChildren(lazyBlock('trash-list', notes, (n) => noteCard(n))); return; }
  const fx = el('div', { class: `fx ${S.layout === 'grid' ? 'grid' : ''}` }, v.type === 'tag' ? tagBar(TREES.notes) : null);
  if (v.type === 'quick' && !S.search) {
    fx.append(el('div', { class: 'fx-hint' }, 'Resúmenes de un vistazo (claves, algoritmo, alarma, tratamiento, destino). Búscalas por nombre o por carpeta. Créalas desde el ⋯ de un apunte para que vayan unidas a él, o sueltas en la carpeta del tema.'));
    if (notes.length) fx.append(el('div', { class: 'qa-pdf-row' }, el('button', { class: 'btn qa-new', type: 'button', onclick: () => openQuickPdf(notes, { scope: 'Todas' }) }, icon('file-down'), ` PDF de todas (${notes.length})`),
      el('span', { class: 'muted small' }, 'Con portada, índice por carpetas y marcadores. Para una carpeta: ⋯ de la carpeta.')));
  }
  if (v.type === 'all' && !S.search.trim()) fx.append(...notesAZ(notes)); else fx.append(notesBlock(notes));
  box.replaceChildren(fx);
}

// ---------- Listas largas: se pintan por partes ----------
// Con miles de notas no se crean miles de tarjetas de golpe: primero LAZY_PAGE y el resto según te acercas al final
// (o con «Mostrar más»). Se recuerda cuántas había a la vista para que al refrescar la lista no salte el desplazamiento.
const LAZY_PAGE = 60;
const lazyShown = new Map(); // clave de la lista → nº de elementos pintados
let lazyIO = null;
function lazyKey() { return `${S.view.type}/${S.view.id}|${S.search}|${S.sort}|${snipSort()}|${S.layout}|${S.searchAll}`; }
function lazyBlock(cls, list, make, key = lazyKey()) {
  const box = el('div', { class: cls });
  let shown = 0;
  const more = el('button', { class: 'btn lazy-more', type: 'button', onclick: () => add(LAZY_PAGE * 3) });
  const add = (k) => {
    const end = Math.min(list.length, shown + k);
    const frag = document.createDocumentFragment();
    for (let i = shown; i < end; i++) frag.append(make(list[i]));
    box.insertBefore(frag, more.isConnected && more.parentNode === box ? more : null);
    shown = end;
    lazyShown.set(key, shown);
    if (shown >= list.length) { more.remove(); lazyIO?.unobserve(more); }
    else { more.textContent = `Mostrar más (${(list.length - shown).toLocaleString('es-ES')})`; if (!more.isConnected) box.append(more); }
  };
  add(Math.max(LAZY_PAGE, lazyShown.get(key) || 0));
  if (shown < list.length && 'IntersectionObserver' in window) {
    lazyIO ||= new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (!e.target.isConnected) lazyIO.unobserve(e.target);
        else if (e.isIntersecting) e.target.click();
      }
    }, { rootMargin: '800px 0px' });
    lazyIO.observe(more);
  }
  if (lazyShown.size > 200) lazyShown.clear();
  return box;
}

/** Prerredactados: explorador de carpetas o una de las vistas fijas (Todos, Favoritos, Más usados, Recientes) */
function renderSnippetView(box, T) {
  const v = S.view;
  if (!store.loaded.snippets) { box.replaceChildren(el('div', { class: 'list-empty' }, 'Cargando prerredactados…')); return; }
  if (v.type === T.folder && !T.map().has(v.id)) {
    box.replaceChildren(el('div', { class: 'list-empty' }, store.loaded.snippetFolders ? 'Esta carpeta ya no existe.' : 'Cargando carpetas…'));
    return;
  }
  if (v.type === T.root || v.type === T.folder) { renderExplorer(box, T); return; }
  let list = v.type === 'stag' ? sortSnippets(allSnippets().filter((s) => (s.tags || []).includes(v.id))) : snippetsForView(v.type);
  const q = norm(S.search.trim());
  if (q) list = list.filter((s) => snippetMatches(s, q.split(/\s+/)));
  if (!list.length) {
    box.replaceChildren(el('div', { class: 'list-empty' }, q ? 'No hay prerredactados que coincidan.'
      : v.type === 'sfav' ? 'Aún no tienes favoritos. Toca ☆ en un prerredactado para añadirlo.'
        : v.type === 'sused' ? 'Todavía no has copiado ni insertado ningún prerredactado.'
          : v.type === 'stag' ? 'Ningún prerredactado tiene esta etiqueta.' : 'Aún no hay prerredactados.'));
    return;
  }
  box.replaceChildren(el('div', { class: `fx ${S.layout === 'grid' ? 'grid' : ''}` }, v.type === 'stag' ? tagBar(T) : null, snippetsBlock(list, { showPath: true })));
}

/** Vademécum: explorador de carpetas o una vista fija (A-Z, Favoritos, Recientes, Por revisar, Papelera) */
function renderDrugView(box, T) {
  const v = S.view;
  if (!store.loaded.drugs) { box.replaceChildren(el('div', { class: 'list-empty' }, 'Cargando el Vademécum…')); return; }
  if (v.type === T.folder && !T.map().has(v.id)) {
    box.replaceChildren(el('div', { class: 'list-empty' }, store.loaded.drugFolders ? 'Esta carpeta ya no existe.' : 'Cargando carpetas…'));
    return;
  }
  // v1.31.0: filtro por etiquetas (varias a la vez: salen las fichas con todas las elegidas), recordado en el dispositivo
  const scopeBar = () => {
    return ''; // v2.73.0: el Vademécum ya no tiene etiquetas
    const f = tagFilter();
    const tags = liveTags();
    if (!tags.length && !f.length) return ''; // v2.40.0: sin etiquetas no hace falta la barra (Etiquetas en ⋯)
    return el('div', { class: 'scope-bar tag-bar', role: 'group', 'aria-label': 'Filtrar por etiquetas' },
      el('button', { type: 'button', class: `find-chip ${f.length ? '' : 'on'}`, 'aria-pressed': String(!f.length), onclick: () => { setTagFilter([]); renderList(); renderSidebar(); } }, 'Todas'),
      ...tags.map((t) => tagChip(t, { class: `find-chip ${f.includes(t.id) ? 'on' : ''}`, 'aria-pressed': String(f.includes(t.id)),
        onclick: () => { toggleTagFilter(t.id); renderList(); renderSidebar(); } }, f.includes(t.id) ? icon('check') : null, t.name)),
      el('button', { type: 'button', class: 'find-chip tag-manage', title: 'Gestionar etiquetas', 'aria-label': 'Gestionar etiquetas', onclick: () => openTagAdmin() }, icon('tag'), tags.length ? null : ' Etiquetas…'));
  };
  const ped = drugProfile() === 'ped';
  // v1.35.1: el buscador del Vademécum busca SIEMPRE en todos los fármacos (no en la carpeta abierta ni con el
  // filtro de etiquetas ni solo en A-Z/Favoritos…). La papelera sigue buscando solo dentro de la papelera.
  if (S.search.trim() && v.type !== 'dtrash') { renderDrugSearch(box, T); return; }
  if (v.type === T.root || v.type === T.folder) {
    renderExplorer(box, T);
    const qk = box.querySelector('.dv-quick'), sb = scopeBar();
    if (qk) qk.after(sb); else box.prepend(sb);
    const pedFolders = [...store.drugFolders.values()].some((f) => profOf(f) === 'ped');
    if (ped && v.type === T.root && !liveDrugs('ped').length && !pedFolders) {
      box.prepend(el('div', { class: 'tpl-banner' }, el('span', { class: 'tpl-ico' }, icon('pill')),
        el('div', { class: 'tpl-txt' }, el('b', {}, 'Vademécum pediátrico'),
          el('span', {}, 'Empieza vacío: añade solo tus fármacos de referencia, con «＋ Fármaco» o desde una ficha adulta (⋯ → «Crear ficha pediátrica a partir de esta»). Las pautas pueden ir por kg: en la ficha escribes el peso y calcula la dosis.')),
        el('div', { class: 'tpl-btns' }, el('button', { class: 'btn primary', type: 'button', onclick: () => createPedFolders({ render: () => { renderList(); renderSidebar(); } }) }, 'Crear carpetas pediátricas'))));
    }
    // v1.24.0: si hay principios activos con más de una ficha, aviso para unirlas
    const dups = v.type === T.root && !ped ? duplicateCount() : 0;
    if (dups) {
      box.prepend(el('div', { class: 'tpl-banner dup-banner' },
        el('span', { class: 'tpl-ico' }, icon('combine')),
        el('div', { class: 'tpl-txt' }, el('b', {}, `${dups} fármaco${dups > 1 ? 's' : ''} repetido${dups > 1 ? 's' : ''}`),
          el('span', {}, 'Mismo principio activo en varias fichas (p. ej. «Fentanilo» y «Fentanilo transdérmico»). Únelas en una sola.')),
        el('div', { class: 'tpl-btns' }, el('button', { class: 'btn primary', type: 'button', onclick: () => mergeDuplicates() }, 'Revisar y unir'))));
    }
    // v1.30.0: organización antigua (carpetas por contexto) → aviso para pasar a la de grupos terapéuticos
    if (v.type === T.root && !ped && reorgPending()) {
      box.prepend(el('div', { class: 'tpl-banner' },
        el('span', { class: 'tpl-ico' }, icon('folder-input')),
        el('div', { class: 'tpl-txt' }, el('b', {}, 'Nueva organización por carpetas'),
          el('span', {}, 'Por grupo terapéutico, una carpeta por fármaco y pocas subcarpetas. Solo cambia la carpeta de cada ficha, nunca su contenido; las carpetas tuyas se quedan.')),
        el('div', { class: 'tpl-btns' },
          el('button', { class: 'btn primary', type: 'button', onclick: () => runReorg() }, 'Revisar'),
          el('button', { class: 'btn', type: 'button', onclick: () => { dismissReorg(); renderList(); } }, 'Ahora no'))));
    }
    box.prepend(profileSwitch());
    return;
  }
  let list = drugsForView(v.type);
  const q = norm(S.search.trim());
  const words = q ? q.split(/\s+/) : [];
  if (q) list = list.filter((d) => drugMatches(d, words));
  if (q && v.type !== 'drecent') rankDrugs(list, words);
  const head = [];
  if (v.type === 'dtrash' && list.length) {
    head.push(el('div', { class: 'trash-bar' }, el('span', {}, 'Las fichas de la papelera no aparecen en las búsquedas.'),
      el('button', { class: 'btn sm danger', type: 'button', onclick: emptyDrugTrash }, 'Vaciar papelera')));
  }
  if (v.type === 'dreview' && list.length) head.push(el('div', { class: 'fx-hint' }, 'Fichas importadas o completadas automáticamente. Ábrelas, comprueba las dosis y pulsa «✓ Revisada».'));
  if (!list.length) {
    box.replaceChildren(el('div', { class: 'list-empty' }, q ? 'No hay fármacos que coincidan.'
      : v.type === 'dfav' ? 'Aún no tienes favoritos. Toca ☆ en un fármaco para añadirlo.'
        : v.type === 'drecent' ? 'Todavía no has consultado ninguna ficha.'
          : v.type === 'dreview' ? 'No hay fichas pendientes de revisar ✓'
            : v.type === 'dtrash' ? 'La papelera del Vademécum está vacía.' : 'Aún no hay fármacos. Crea el primero con ＋ o usa «Añadir varios».'));
    if (tagFilter().length && v.type !== 'dtrash') box.prepend(scopeBar(), el('div', { class: 'fx-hint' }, 'Filtro de etiquetas activo: solo salen las fichas con todas las elegidas. Toca «Todas».'));
    box.prepend(profileSwitch());
    return;
  }
  if (v.type !== 'dtrash') head.unshift(scopeBar());
  head.unshift(profileSwitch());
  const wrap = el('div', { class: `fx ${S.layout === 'grid' ? 'grid' : ''}` }, ...head);
  if (v.type === 'daz' && !q) wrap.append(...drugsAZ(list));
  else wrap.append(drugsBlock(list, { showPath: true }));
  box.replaceChildren(wrap);
}

/** v1.35.1: resultados del buscador del Vademécum: todos los fármacos del perfil (o de los dos) */
function renderDrugSearch(box, T) {
  const words = norm(S.search.trim()).split(/\s+/);
  const p = drugProfile(), other = p === 'ped' ? 'adult' : 'ped';
  const pool = liveDrugs(S.drugBoth ? 'all' : p);
  const list = rankDrugs(pool.filter((d) => drugMatches(d, words)), words);
  const m = T.map();
  const folders = flatFolders(null, m).map((f) => m.get(f.id)).filter((f) => f && matchesWords(f.name, words));
  const scopeTxt = S.drugBoth ? 'Buscando en todo el Vademécum (adulto y pediátrico)'
    : `Buscando en todo el Vademécum ${p === 'ped' ? 'pediátrico' : 'adulto'}`;
  const wrap = el('div', { class: `fx ${S.layout === 'grid' ? 'grid' : ''}` });
  wrap.append(el('div', { class: 'fx-scope' }, el('span', {}, scopeTxt),
    el('button', { class: 'btn sm', type: 'button', onclick: () => { S.drugBoth = !S.drugBoth; renderList(); } },
      S.drugBoth ? `Solo ${p === 'ped' ? 'pediátrico' : 'adulto'}` : `Incluir ${other === 'ped' ? 'pediátrico' : 'adulto'}`)));
  if (folders.length) {
    const totals = folderTotals(T);
    wrap.append(el('div', { class: 'fx-sec' }, el('span', {}, `Carpetas · ${folders.length}`)),
      el('div', { class: 'fx-folders' }, folders.slice(0, 30).map((f) => folderItem(f, totals, { showPath: true }, T))));
  }
  wrap.append(el('div', { class: 'fx-sec' }, el('span', {}, `Fármacos · ${list.length}`)));
  if (list.length) wrap.append(drugsBlock(list.slice(0, 300), { showPath: true }));
  else wrap.append(el('div', { class: 'fx-hint' }, 'No hay fármacos que coincidan. Prueba con el principio activo o el nombre comercial.'));
  box.replaceChildren(profileSwitch(), wrap);
}

/** v1.32.0: selector «Adulto | Pediátrico» arriba del Vademécum (por dispositivo, drfolio.drugProfile) */
function profileSwitch() {
  const p = drugProfile();
  const b = (k, label) => el('button', { type: 'button', class: `${p === k ? 'on' : ''} ${k}`, 'aria-pressed': String(p === k),
    onclick: () => { if (p === k) return; setDrugProfile(k); onDrugProfile(true); } }, label);
  return el('div', { class: 'prof-switch', role: 'group', 'aria-label': 'Perfil del Vademécum' }, b('adult', 'Adulto'), b('ped', 'Pediátrico'));
}
/** Tras cambiar de perfil: fuera de carpetas del otro perfil, y a repintar */
function onDrugProfile(fromSwitch = false) {
  const v = S.view;
  const f = v.type === 'dfolder' ? store.drugFolders.get(v.id) : null;
  if (fromSwitch && isDrugView()) {
    if (currentDrug() && profOf(store.drugs.get(currentDrug())) !== drugProfile()) { closeDrug(); showPane('empty'); }
    if (v.type === 'dfolder') { setView({ type: 'drugs', id: null }); return; }
  } else if (f && profOf(f) !== drugProfile()) S.view = { type: 'drugs', id: null };
  S.search = ''; $('#search').value = '';
  renderSection(); renderSidebar(); renderList();
}

/** A-Z con letras (sin tildes) y una barra para saltar a cada letra */
function drugsAZ(list) {
  const groups = new Map();
  for (const d of list) {
    const c = norm(d.name || '').trim()[0]?.toUpperCase() || '#';
    const k = /[A-Z]/.test(c) ? c : c === 'Ñ' ? 'N' : '#';
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(d);
  }
  const secs = new Map();
  const bar = el('nav', { class: 'az-bar', 'aria-label': 'Ir a la letra' }, [...groups.keys()].map((k) =>
    el('button', { type: 'button', onclick: () => secs.get(k)?.scrollIntoView({ block: 'start', behavior: 'smooth' }) }, k)));
  const out = [bar];
  for (const [k, items] of groups) {
    const h = el('div', { class: 'fx-sec az-letter' }, el('span', {}, `${k} · ${items.length}`));
    secs.set(k, h);
    out.push(h, el('div', { class: 'fx-notes' }, items.map((d) => drugCardFor(d, { showPath: true }))));
  }
  return out;
}

/** v2.7.0: «Todos los temas»: apuntes en A-Z con barra de letras (como el Vademécum) */
function notesAZ(list) {
  const groups = new Map();
  for (const n of list) {
    const c = norm(n.title || '').trim()[0]?.toUpperCase() || '#';
    const k = /[A-Z]/.test(c) ? c : '#';
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(n);
  }
  const secs = new Map();
  const out = [el('nav', { class: 'az-bar', 'aria-label': 'Ir a la letra' }, [...groups.keys()].map((k) =>
    el('button', { type: 'button', onclick: () => secs.get(k)?.scrollIntoView({ block: 'start', behavior: 'smooth' }) }, k)))];
  for (const [k, items] of groups) {
    const h = el('div', { class: 'fx-sec az-letter' }, el('span', {}, `${k} · ${items.length}`));
    secs.set(k, h);
    out.push(h, el('div', { class: 'fx-notes' }, items.map((n) => noteCard(n, { showPath: true }))));
  }
  return out;
}

/** Ruta de navegación: Notas › Urgencias › Cardio (cada tramo vuelve a ese nivel; también se puede soltar ahí) */
function renderCrumbs() {
  const v = S.view;
  const T = treeOf(v.type);
  const bar = $('#crumbs');
  if (!T || v.type === T.root) { bar.classList.add('hidden'); bar.replaceChildren(); return; }
  const segs = [{ label: T.rootName, view: { type: T.root, id: null }, drop: null }];
  if (v.type === T.folder) {
    for (const f of folderPath(v.id, T.map())) segs.push({ label: f.name, view: { type: T.folder, id: f.id }, drop: f.id });
  } else segs.push({ label: viewTitle() });
  const nodes = [];
  segs.forEach((sg, i) => {
    if (i) nodes.push(el('span', { class: 'sep', 'aria-hidden': 'true' }, '›'));
    const last = i === segs.length - 1;
    if (last) { nodes.push(el('span', { class: 'cur', 'aria-current': 'page' }, sg.label)); return; }
    const b = el('button', { type: 'button', onclick: () => setView(sg.view) }, i === 0 ? [icon(T.rootIcon), ` ${T.rootName}`] : sg.label);
    if ('drop' in sg) dropTarget(b, sg.drop, T);
    nodes.push(b);
  });
  bar.replaceChildren(...nodes);
  bar.classList.remove('hidden');
  bar.scrollLeft = bar.scrollWidth; // en móvil, que se vea el final de la ruta
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const matchesWords = (text, words) => { const s = norm(text); return words.every((w) => s.includes(w)); };

function sortNotes(list) {
  const cmp = {
    updated: (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0),
    created: (a, b) => (b.createdAt || 0) - (a.createdAt || 0),
    title: (a, b) => (a.title || 'Sin título').localeCompare(b.title || 'Sin título', 'es')
  }[S.sort] || ((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  return list.sort((a, b) => (!!b.pinned - !!a.pinned) || (!!b.quick - !!a.quick) || cmp(a, b)); // v2.7.0: las de actuación rápida, arriba
}

/** Explorador (Notas o Prerredactados): raíz o una carpeta (subcarpetas primero, luego sus elementos) */
function renderExplorer(box, T) {
  const v = S.view;
  const folderId = v.type === T.folder ? v.id : null;
  const totals = folderTotals(T);
  const wrap = el('div', { class: `fx ${S.layout === 'grid' ? 'grid' : ''}` });
  const q = norm(S.search.trim());

  if (q) { renderExplorerSearch(wrap, folderId, q.split(/\s+/), totals, T); box.replaceChildren(wrap); return; }
  if (T.id === 'drugs' && !folderId && (store.drugFolders.size || T.items().length)) { renderDrugHome(box, wrap, T, totals); return; } // v2.40.0

  if (!folderId) {
    if (T.id === 'notes' || T.id === 'snippets') { const tb = tagBar(T); if (tb) wrap.append(tb); } // v1.58.0
    // v2.40.0: todos los accesos en una sola rejilla igual (Papelera y Etiquetas, solo en el móvil: en el PC están en la barra lateral)
    const tile = ([ico, label, count, act], mob) => el('button', { class: `fx-tile${mob ? ' mob-only' : ''}`, type: 'button', onclick: typeof act === 'function' ? act : () => setView({ type: act, id: null }) },
      el('span', { class: 'fx-tile-ico' }, iconOr(ico)), el('span', { class: 'fx-tile-lbl' }, label),
      count != null && count !== '' ? el('span', { class: 'fx-tile-n' }, count) : null);
    const extra = [];
    if (T.id === 'drugs') extra.push(['trash-2', 'Papelera', [...store.drugs.values()].filter((d) => d.trashed && profOf(d) === drugProfile()).length || '', 'dtrash']);
    if (T.id === 'notes') extra.push(['trash-2', 'Papelera', [...store.notes.values()].filter((n) => n.trashed).length || '', 'trash'], ['tag', 'Etiquetas', store.tags.size || '', pickTag]);
    wrap.append(el('div', { class: 'fx-short fx-uni' }, ...T.shortcuts().map((t) => tile(t)), ...extra.map((t) => tile(t, true))));
  }

  wrap.append(el('div', { class: `fx-actions ${T.extraActions ? 'n4' : ''}` },
    el('button', { class: 'btn primary', type: 'button', onclick: () => T.newItem() }, T.txt.newBtn),
    el('button', { class: 'btn', type: 'button', onclick: () => newFolder(folderId, T) }, folderId ? '＋ Subcarpeta' : '＋ Carpeta'),
    ...(T.extraActions ? T.extraActions(folderId) : [])));

  const folders = sortedChildren(folderId, T);
  const items = T.sortItems(T.items().filter((n) => (n.folderId || null) === folderId));

  if (folders.length) {
    let sortSel = null;
    if (T.folderSelect) {
      sortSel = el('select', { 'aria-label': 'Ordenar carpetas', onchange: (e) => setFolderSort(e.target.value, T) },
        T.sortOptions.map(([value, label]) => el('option', { value }, label)));
      sortSel.value = T.sortValue();
    }
    wrap.append(el('div', { class: 'fx-sec' }, el('span', {}, `${folderId ? 'Subcarpetas' : 'Carpetas'} · ${folders.length}`), sortSel),
      el('div', { class: 'fx-folders' }, folders.map((f) => folderItem(f, totals, {}, T))));
  } else if (!folderId) {
    wrap.append(el('div', { class: 'fx-hint' }, T.txt.noFolders,
      T.id === 'notes' ? el('p', {}, el('button', { class: 'btn sm', type: 'button', onclick: () => suggestNoteFolders() }, icon('folder-tree'), ' Carpetas sugeridas (áreas y grupos)')) : null));
  }

  const also = T.id === 'drugs' && folderId ? alsoHere(folderId, store.drugs.values()) : [];
  if (items.length) {
    wrap.append(el('div', { class: 'fx-sec' }, el('span', {}, `${folderId ? T.txt.itemsHere : T.txt.loose} · ${items.length}`)), T.block(items));
  } else if (folderId && !also.length) {
    wrap.append(el('div', { class: 'fx-hint' }, folders.length ? T.txt.onlySubs : T.txt.emptyFolder));
  }
  if (also.length) wrap.append(alsoBlock(also));
  box.replaceChildren(wrap);
}

/** Elegir una etiqueta para ver sus notas (móvil) */
async function pickTag() {
  const tags = [...store.tags.values()].sort((a, b) => a.name.localeCompare(b.name, 'es'));
  if (!tags.length) { toast('Aún no hay etiquetas. Añádelas desde un apunte.'); return; }
  const count = new Map();
  for (const n of liveNotes()) for (const t of n.tags || []) count.set(t, (count.get(t) || 0) + 1);
  const id = await picker('Etiquetas', tags.map((t) => ({ id: t.id, label: `# ${t.name}`, sub: `${count.get(t.id) || 0} apuntes` })), { placeholder: 'Buscar etiqueta…' });
  if (id) setView({ type: 'tag', id });
}

/** Buscar en la carpeta actual (y sus subcarpetas) o en todo el árbol */
function renderExplorerSearch(wrap, folderId, words, totals, T) {
  const scoped = folderId && !S.searchAll;
  const m = T.map();
  const ids = scoped ? descendantIds(folderId, m) : null;
  if (folderId) {
    const name = m.get(folderId)?.name || 'carpeta';
    wrap.append(el('div', { class: 'fx-scope' },
      el('span', {}, scoped ? `Buscando en «${name}» y sus subcarpetas` : T.txt.searchingAll),
      el('button', { class: 'btn sm', type: 'button', onclick: () => { S.searchAll = !S.searchAll; renderList(); } },
        scoped ? T.txt.searchAllBtn : `Solo en «${name}»`)));
  }
  const folders = flatFolders(null, m).filter((f) => f.id !== folderId && (!ids || ids.has(f.id)) && matchesWords(f.name, words))
    .map((f) => m.get(f.id)).filter(Boolean);
  const items = T.sortItems(T.items().filter((n) => (!ids || ids.has(n.folderId)) && T.matches(n, words)));
  const cs = T.id === 'notes' ? contentSearchBar() : null;
  if (cs) wrap.append(cs);
  if (folders.length) wrap.append(el('div', { class: 'fx-sec' }, el('span', {}, `Carpetas · ${folders.length}`)),
    el('div', { class: 'fx-folders' }, folders.slice(0, 30).map((f) => folderItem(f, totals, { showPath: true }, T))));
  wrap.append(el('div', { class: 'fx-sec' }, el('span', {}, `${T.txt.Many} · ${items.length}`)));
  if (items.length) wrap.append(T.block(items.slice(0, 200), { showPath: true }));
  else wrap.append(el('div', { class: 'fx-hint' }, T.txt.noMatch));
}

function notesBlock(notes, { showPath = false } = {}) {
  return lazyBlock('fx-notes', notes, (n) => noteCard(n, { showPath: showPath || (n.quick && S.view.type === 'quick') }));
}

function snippetsBlock(list, { showPath = false } = {}) {
  return lazyBlock('fx-notes', list, (s) => {
    const card = snippetCard(s, { search: S.search, showPath, onLongPress: longPressed });
    // Como las notas: en el móvil se mantiene pulsado para el menú; en ordenador/tablet se arrastra (y clic derecho = menú)
    bindContext(card, (a) => snippetItemMenu(a, s), { touch: !canDrag() });
    makeDraggable(card, 'item', s.id, TREES.snippets);
    return card;
  });
}

function drugCardFor(d, { showPath = false } = {}) {
  const card = drugCard(d, { search: S.search, showPath, onLongPress: longPressed });
  // Como las notas: en el móvil se mantiene pulsado para el menú; en ordenador/tablet se arrastra (y clic derecho = menú)
  bindContext(card, (a) => drugItemMenu(a, d), { touch: !canDrag() });
  if (!d.trashed) makeDraggable(card, 'item', d.id, TREES.drugs);
  return card;
}
function drugsBlock(list, { showPath = false } = {}) {
  return lazyBlock('fx-notes', list, (d) => drugCardFor(d, { showPath }));
}

/* v2.40.0: portada del Vademécum como Escalas: una fila de accesos y los grupos (carpetas) como secciones
   que se despliegan en el sitio con sus subcarpetas y fármacos. Lo abierto vive en memoria (DV_OPEN). */
const DV_OPEN = new Set();
function renderDrugHome(box, wrap, T, totals) {
  const nTrash = [...store.drugs.values()].filter((d) => d.trashed && profOf(d) === drugProfile()).length;
  const chips = [...T.shortcuts(), ['trash-2', 'Papelera', nTrash || null, 'dtrash']];
  wrap.append(el('div', { class: 'dv-quick', role: 'group', 'aria-label': 'Accesos' }, chips.map(([ico, label, count, type]) =>
    el('button', { class: `dv-chip ${type === 'dreview' ? 'warn' : ''}`, type: 'button', onclick: () => setView({ type, id: null }) },
      el('span', { class: 'dv-ct' }, el('span', { class: 'dv-ci' }, iconOr(ico)), count ? el('span', { class: 'dv-n' }, count) : null),
      el('span', { class: 'dv-cl', title: label }, label === 'Por revisar' ? 'Revisar' : label)))));
  // v2.70.0: sin aviso: la organización por grupo farmacológico es automática
  const folders = sortedChildren(null, T);
  const loose = T.sortItems(T.items().filter((d) => !d.folderId));
  if (folders.length) {
    const anyOpen = folders.some((f) => DV_OPEN.has(f.id));
    wrap.append(el('div', { class: 'dv-head' }, el('span', {}, `Grupos · ${folders.length}`),
      el('button', { class: 'dv-fold', type: 'button', hidden: !anyOpen, onclick: () => { DV_OPEN.clear(); renderList(); } }, icon('chevrons-down-up'), ' Plegar')),
      el('div', { class: 'dv-secs' }, folders.map((f) => dvSection(f, T, totals, 0))));
  }
  if (loose.length) wrap.append(el('div', { class: 'dv-head' }, el('span', {}, `Sin carpeta · ${loose.length}`)),
    el('div', { class: 'dv-secs dv-loose' }, loose.map(dvDrug)));
  box.replaceChildren(wrap);
}
function dvSection(f, T, totals, depth) {
  const n = totals.get(f.id) || 0;
  const body = el('div', { class: 'dv-body' });
  const fill = () => {
    if (body.childElementCount) return;
    const subs = sortedChildren(f.id, T);
    const items = T.sortItems(T.items().filter((d) => d.folderId === f.id));
    body.append(...subs.map((x) => dvSection(x, T, totals, depth + 1)), ...items.map(dvDrug));
    const also = alsoHere(f.id, store.drugs.values());
    if (also.length) body.append(alsoBlock(also));
    if (!subs.length && !items.length && !also.length) body.append(el('div', { class: 'dv-empty' }, 'Carpeta vacía'));
    body.append(el('button', { class: 'dv-open', type: 'button', onclick: () => setView({ type: T.folder, id: f.id }) }, icon('folder-open'), ` Abrir «${f.name}»`));
  };
  const sum = el('summary', { style: f.color ? { '--fc': f.color } : {},
    onclick: (e) => { if (longPressed(sum)) e.preventDefault(); } },
    el('span', { class: 'dv-fi' }, icon('folder')), el('span', { class: 'dv-fn' }, f.name),
    el('span', { class: 'dv-n' }, n), el('span', { class: 'dv-chev' }, icon('chevron-down')));
  const det = el('details', { class: `dv-sec lv${Math.min(depth, 2)}` }, sum, body);
  if (DV_OPEN.has(f.id)) { det.open = true; fill(); }
  det.addEventListener('toggle', () => {
    if (det.open) { DV_OPEN.add(f.id); fill(); } else DV_OPEN.delete(f.id);
    const fb = det.closest('.fx')?.querySelector('.dv-head .dv-fold');
    if (fb) fb.hidden = !DV_OPEN.size;
  });
  bindContext(sum, (a) => folderMenu(a, f, { T }));
  dropTarget(sum, f.id, T);
  return det;
}
/** v2.82.0: fármacos que viven en otro grupo pero tienen aquí su forma local (colirio, gotas óticas, crema…). Solo un acceso. */
function alsoBlock(list) {
  return el('div', { class: 'also-here' },
    el('div', { class: 'also-lbl' }, icon('link'), ' También aquí'),
    ...list.map(({ d, label }) => el('button', { type: 'button', class: 'also-item', title: 'Su ficha está en ' + (drugPathText(d.folderId) || 'otro grupo'),
      onclick: () => openDrug(d.id, { push: true }) },
      el('span', { class: 'also-n' }, d.name || 'Sin nombre'), el('span', { class: 'also-f' }, ` (${label})`),
      el('span', { class: 'also-w' }, drugPathText(d.folderId).split(' › ').slice(-1)[0] || ''))));
}
function dvDrug(d) {
  const brands = (d.brands || []).slice(0, 3).join(' · ');
  const r = el('div', { class: `dv-drug ${d.id === currentDrug() ? 'active' : ''}`, role: 'button', tabindex: '0',
    onclick: () => { if (!longPressed(r)) openDrug(d.id, { push: true }); },
    onkeydown: (e) => { if (e.key === 'Enter' && e.target === e.currentTarget) openDrug(d.id, { push: true }); } },
    el('span', { class: 'dv-dt' }, el('span', { class: 'dv-dn' }, d.name || 'Sin nombre', drugNote(d) ? el('span', { class: 'atc-note' }, drugNote(d)) : null), brands ? el('span', { class: 'dv-db' }, brands) : null),
    d.favorite ? el('span', { class: 'dv-fav', title: 'Favorito' }, icon('star')) : null,
    el('span', { class: 'dv-go' }, icon('chevron-right')));
  bindContext(r, (a) => drugItemMenu(a, d), { touch: !canDrag() });
  if (!d.trashed) makeDraggable(r, 'item', d.id, TREES.drugs);
  return r;
}

/** Tarjeta / fila de carpeta: tocar = abrir; mantener pulsado, clic derecho o ⋯ = opciones; soltar = mover */
function folderItem(f, totals, { showPath = false } = {}, T = TREES.notes) {
  const subs = childFolders(f.id, T.map()).length;
  const n = totals.get(f.id) || 0;
  const open = (e) => { if (!longPressed(item) && !e.target.closest('.fx-more')) setView({ type: T.folder, id: f.id }); };
  const parent = showPath && f.parentId ? folderPath(f.parentId, T.map()).map((x) => x.name).join(' › ') : '';
  const item = el('div', {
    class: 'fx-folder', role: 'button', tabindex: '0', style: f.color ? { '--fc': f.color } : {},
    'aria-label': `Carpeta ${f.name}, ${plural(n, T.one, T.many)}`,
    onclick: open,
    onkeydown: (e) => { if (e.key === 'Enter') setView({ type: T.folder, id: f.id }); }
  },
    el('span', { class: 'fx-ico', 'aria-hidden': 'true' }),
    el('span', { class: 'fx-txt' },
      el('span', { class: 'fx-name' }, f.name),
      el('span', { class: 'fx-meta' }, plural(n, T.one, T.many), subs ? ` · ${plural(subs, 'subcarpeta', 'subcarpetas')}` : ''),
      parent ? el('span', { class: 'fx-meta' }, `en ${parent}`) : null),
    el('button', {
      class: 'fx-more', type: 'button', title: 'Opciones', 'aria-label': `Opciones de ${f.name}`,
      onclick: (e) => { e.stopPropagation(); folderMenu(e.currentTarget, f, { T }); }
    }, icon('ellipsis')));
  bindContext(item, (a) => folderMenu(a, f, { T }));
  dropTarget(item, f.id, T);
  makeDraggable(item, 'folder', f.id, T);
  return item;
}

/** Menú contextual de una nota en la lista (clic derecho / mantener pulsado) */
function noteListMenu(anchor, n) {
  if (n.trashed) {
    menu(anchor, [
      { icon: 'undo-2', label: 'Restaurar', onClick: () => restoreNote(n.id) },
      { icon: 'x', label: 'Eliminar definitivamente', danger: true, onClick: () => deleteForever(n.id) }
    ]);
    return;
  }
  menu(anchor, [
    { icon: 'file-text', label: 'Abrir', onClick: () => openNote(n.id, { push: true }) },
    { icon: 'folder-input', label: 'Mover a carpeta…', onClick: () => moveNote(n.id) },
    { icon: 'pin', label: n.pinned ? 'Quitar de fijados' : 'Fijar', onClick: () => patch('notes', n.id, { pinned: !n.pinned }) },
    { icon: 'copy-plus', label: 'Duplicar', onClick: () => duplicateNote(n.id) },
    '-',
    { icon: 'trash-2', label: 'Mover a la papelera', danger: true, onClick: () => trashNote(n.id) }
  ]);
}

function noteCard(n, { search = S.search, sort = S.sort, showPath = false } = {}) {
  const path = n.folderId ? folderPath(n.folderId) : [];
  const card = el('button', {
      class: `note-card ${n.id === S.noteId ? 'active' : ''} ${n.quick ? 'quick' : ''}`, type: 'button',
      onclick: () => { if (!longPressed(card)) openNote(n.id, { push: true }); }
    },
      el('div', { class: 't' }, n.quick ? el('span', { class: 'qa-ico', title: 'Hoja de ataque' }, icon('zap')) : null,
        n.pinned && !n.trashed ? icon('pin', 'pin-mark') : null, el('span', {}, n.title || 'Sin título')),
      n.quick ? el('div', { class: 'qa-kind' }, quickHost(n) ? `Hoja de ataque · ${(showPath ? quickWhere(n) : quickHost(n).title) || ''}` : 'Hoja de ataque', !quickHost(n) && showPath && path.length ? ` · ${path.map((f) => f.name).join(' › ')}` : '')
        : el('div', { class: 's' }, snippetNode(n, search)),
      el('div', { class: 'm' },
        el('span', {}, shortDate(n.trashed ? n.trashedAt : (sort === 'created' ? n.createdAt : n.updatedAt))),
        path.length && !(n.quick && (quickHost(n) || showPath)) ? el('span', { class: 'f' }, `· ${showPath && !n.quick ? path.map((f) => f.name).join(' › ') : path[path.length - 1].name}`) : null,
        !n.quick && attachedQuick(n) ? el('span', { class: 'qa-has', title: 'Tiene hoja de ataque' }, icon('zap'), ' Hoja') : null,
        (n.tags || []).slice(0, 3).map((t) => store.tags.get(t)).filter(Boolean).map((t) => el('span', { class: 'mini-tag' }, t.name)),
        refsCountOf(n) ? el('span', { class: 'refs-n' }, '· ', icon('book-marked'), ` ${refsCountOf(n)}`) : null));
  // En el móvil se mantiene pulsado para el menú; en ordenador/tablet se arrastra a una carpeta (y clic derecho = menú)
  bindContext(card, (a) => noteListMenu(a, n), { touch: !canDrag() });
  if (!n.trashed) makeDraggable(card, 'item', n.id);
  return card;
}

// ====================== Inicio ======================
const renderHomeSoon = debounce(() => { if (S.view.type === 'home') renderHome(); }, 80);

function renderHome() {
  const fecha = new Date().toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
  $('#home-hello').textContent = fecha;
  $('#home-today').replaceChildren(homeToday() || '');
  $('#home-backup').replaceChildren(backupReminder() || ''); // línea pequeña, solo si toca
  const counts = { notes: liveNotes().length, snippets: store.snippets.size, drugs: liveDrugs().length, scales: scalesCount(), kits: kitAlertCount(), patients: patientAlertCount() };
  const blocks = GROUPS.filter((g) => g.id !== 'other').map((g) => {
    const mods = modulesInOrder({ group: g.id });
    const used = g.id === 'texts' ? usedRow() : null;
    if (!mods.length && !used) return null;
    const card = (m) => {
      const soon = m.status !== 'active';
      const n = m.count ? counts[m.count] : 0;
      const warn = m.count === 'kits' || m.count === 'patients';
      return el('button', {
        class: `hm-card ${soon ? 'soon' : ''}`, type: 'button', dataset: { module: m.id },
        'aria-label': soon ? `${m.name} (próximamente)` : m.name, onclick: () => navTo(m)
      },
      el('span', { class: 'hm-ico' }, iconOr(m.icon)),
      el('span', { class: 'hm-txt' }, el('span', { class: 'hm-name', title: m.name }, g.id === 'texts' && m.short ? [el('span', { class: 'nm-short' }, m.short), el('span', { class: 'nm-full' }, m.name)] : m.name),
        // v1.82.0: los avisos van en el subtítulo («3 hoy», «2 avisos»), como en el boceto
        g.id !== 'texts' ? el('span', { class: `hm-sub${!soon && n && warn ? ' warn' : ''}` }, soon ? 'Próximamente'
          : n && warn ? (m.count === 'kits' ? `${n} aviso${n > 1 ? 's' : ''}` : `${n} por revisar`) : m.sub || '') : soon ? el('span', { class: 'hm-sub' }, 'Próximamente') : null,
        !soon && m.desc ? el('span', { class: 'hm-desc' }, m.desc) : null)); // v1.83.0: solo en el ordenador
    };
    return el('section', { class: `hm-block hm-${g.id}` },
      el('h3', { class: 'hm-title' }, g.name),
      mods.length ? el('div', { class: `hm-grid g-${g.id} n-${mods.length}` }, ...mods.map(card)) : null,
      used);
  }).filter(Boolean);
  $('#home-blocks').replaceChildren(...blocks);
}

// ---------- Inicio: aviso «Hoy» (pacientes y caducidades del maletín) ----------
function homeToday() {
  const pc = patientCounts();
  const ks = kitAlerts() || {};
  const parts = [];
  if (pc.late) parts.push(`${pc.late} paciente${pc.late > 1 ? 's' : ''} atrasado${pc.late > 1 ? 's' : ''}`);
  if (pc.today) parts.push(`${pc.today} paciente${pc.today > 1 ? 's' : ''} hoy`);
  if (ks.expired) parts.push(`${ks.expired} caducado${ks.expired > 1 ? 's' : ''}`);
  if (ks.d30) parts.push(`${ks.d30} caduca${ks.d30 > 1 ? 'n' : ''} en < 30 días`);
  const full = Math.round((usageBytes() / LIMITS.quotaBytes) * 100); // v2.6.0: aviso de espacio a partir del 80 %
  if (full >= 80) parts.push(`espacio ${full} % lleno`);
  if (!parts.length) return null;
  const bad = pc.late || ks.expired || full >= 90;
  if (parts.length === 1 && full >= 80) return el('button', { class: `hm-today ${bad ? 'bad' : 'warn'}`, type: 'button', onclick: () => openSettings() },
    icon('circle-alert'), el('span', { class: 'hm-today-t' }, `Espacio ${full} % lleno: mira en Ajustes qué ocupa más`), icon('chevron-right', 'hm-go'));
  // Al tocar: lo más urgente (pacientes atrasados › caducados › pacientes de hoy › caducan pronto)
  const go = () => (pc.late ? openPatientList('late') : ks.expired ? openKits('avisos') : pc.today ? openPatientList('today') : openKits('avisos'));
  return el('button', { class: `hm-today ${bad ? 'bad' : 'warn'}`, type: 'button', onclick: go },
    icon('circle-alert'), el('span', { class: 'hm-today-t' }, parts.join(' · ')), icon('chevron-right', 'hm-go'));
}

// ---------- «Más usados» (usage.js, solo en este dispositivo) ----------
const USED_KINDS = {
  n: { icon: 'notebook-text', item: (id) => { const n = store.notes.get(id); return n && !n.trashed ? n : null; }, open: (id) => openNote(id, { push: true }),
    where: (x) => (x.folderId ? folderPath(x.folderId, store.folders).map((f) => f.name) : []) },
  s: { icon: 'clipboard-list', item: (id) => store.snippets.get(id) || null, open: (id) => openSnippetFromSearch(id),
    where: (x) => (x.folderId ? folderPath(x.folderId, store.snippetFolders).map((f) => f.name) : []) },
  i: { icon: 'file-heart', item: (id) => store.patientInfo.get(id) || null, open: (id) => openPatInfo(id), // v1.80.0: hojas de Info paciente
    where: (x) => String(x.folder || '').split(' › ').filter(Boolean) }
};
/** Lista de los más usados: [{kind, id, title}]. Sin datos aún: los últimos abiertos (prerredactados copiados y apuntes modificados). */
function usedItems(n = 10) {
  const ok = (k, id) => !!USED_KINDS[k]?.item(id);
  let list = topUsed(n, ok);
  if (!list.length) {
    const recent = [
      ...[...store.snippets.values()].filter((x) => x.lastUsedAt).map((x) => ({ kind: 's', id: x.id, t: x.lastUsedAt })),
      ...liveNotes().map((x) => ({ kind: 'n', id: x.id, t: x.updatedAt || 0 }))
    ].sort((a, b) => b.t - a.t).slice(0, n);
    list = recent;
  }
  return list.map((x) => { const it = USED_KINDS[x.kind].item(x.id); return { ...x, title: it.title || 'Sin título', where: USED_KINDS[x.kind].where(it) }; });
}
function usedLink(x, { onRemoved } = {}) {
  const k = USED_KINDS[x.kind];
  // v1.84.0: etiqueta con la carpeta de origen (las dos últimas; la ruta entera al pasar el ratón)
  const path = x.where || [];
  const tag = path.length ? el('span', { class: 'hm-u-where', title: path.join(' › ') }, icon('folder'), path.slice(-2).join(' › ')) : null;
  const b = el('button', { class: 'hm-u', type: 'button', title: path.length ? `${x.title} · ${path.join(' › ')}` : x.title, onclick: () => { if (!longPressed(b)) k.open(x.id); } },
    el('span', { class: 'hm-u-ico' }, icon(k.icon)), el('span', { class: 'hm-u-t' }, x.title), tag);
  bindContext(b, (a) => menu(a, [{ icon: 'x', label: 'Quitar de más usados', onClick: () => { forget(x.kind, x.id); onRemoved?.(); } }]));
  return b;
}
function usedRow() {
  const list = usedItems(10);
  if (!list.length) return null;
  return el('div', { class: 'hm-used' },
    el('span', { class: 'hm-used-lbl' }, icon('history'), ' Más usados'),
    el('div', { class: 'hm-used-row' }, ...list.map((x) => usedLink(x, { onRemoved: () => renderHome() }))));
}

// ====================== Notas ======================
// v2.7.0: «Actuación rápida»: un apunte corto con bloques fijos (se colorean al leer, según el título de cada bloque)
// v2.17.0: ficha de ataque para verla de un vistazo: bloques con icono y color, índice de chips y algoritmo en pasos
const QA_BLOCKS = [
  { k: 'key', name: 'Claves', short: 'Claves', body: '<ul><li><br></li></ul>', hint: 'Lo esencial en 2-4 líneas' },
  { k: 'algo', name: 'Algoritmo', short: 'Algoritmo', body: '<p><br></p>', hint: 'Pega la imagen del algoritmo' },
  { k: 'alarm', name: 'Gravedad: criterios de alarma', short: 'Alarma', body: '<ul><li><br></li></ul>', hint: 'Signos de gravedad' },
  { k: 'treat', name: 'Tratamiento', short: 'Tratamiento', body: '<ul><li><br></li></ul>', hint: 'Una línea por fármaco: «AAS 300 mg VO masticado»' },
  { k: 'dest', name: 'Destino', short: 'Destino', body: '<ul><li><br></li></ul>', hint: 'Alta, observación, derivación, ingreso' },
  { k: 'tests', name: 'Pruebas', short: 'Pruebas', body: '<ul><li><br></li></ul>', hint: 'Qué pedir', extra: true },
  { k: 'forget', name: 'No olvidar', short: 'No olvidar', body: '<ul><li><br></li></ul>', hint: 'Errores frecuentes, trampas', extra: true },
  { k: 'susp', name: 'Sospecha', short: 'Sospecha', body: '<ul><li><br></li></ul>', hint: 'Cuándo pensar en ello', extra: true }
];
const qaBlockHtml = (b) => `<h2>${b.name}</h2>${b.body}`;
const QUICK_TEMPLATE = QA_BLOCKS.filter((b) => !b.extra).map(qaBlockHtml).join('') + '<p><br></p>';
// v2.19.0: un apunte recién creado que se deja vacío (sin título ni contenido; la plantilla sola no cuenta) se descarta al salir
let freshNote = null;
function noteIsBlank(id) {
  const n = store.notes.get(id);
  if (!n || n.trashed || (n.title || '').trim()) return false;
  const html = S.noteId === id && S.bodyReady ? editor.getContent() : (bodyOf(id)?.html || '');
  const d = new DOMParser().parseFromString(html, 'text/html').body;
  d.querySelectorAll('h1,h2,h3,h4,.note-toc').forEach((h) => h.remove());
  return !d.textContent.trim() && !d.querySelector('img,[data-note],[data-drug]') && !(bodyOf(id)?.refs || []).length;
}
function dropFreshNote(except = null) {
  if (!freshNote || freshNote === except) return;
  const id = freshNote;
  freshNote = null;
  if (!noteIsBlank(id)) return;
  if (S.noteId === id) { saveSoon.cancel?.(); S.dirty = false; }
  purgeNote(id);
  toast('Apunte vacío descartado');
  renderList(); renderSidebar();
}
function newNote({ quick = false } = {}) {
  saveSoon.flush();
  const id = newId('notes');
  const now = Date.now();
  const v = S.view;
  const data = {
    title: '',
    folderId: v.type === 'folder' ? v.id : null,
    tags: v.type === 'tag' ? [v.id] : [],
    pinned: v.type === 'pinned',
    ...(quick || v.type === 'quick' ? { quick: true } : {}),
    trashed: false, trashedAt: null,
    createdAt: now, updatedAt: now
  };
  const isQuick = !!data.quick;
  dropFreshNote(); freshNote = id;
  writeNote(id, data, { html: isQuick ? QUICK_TEMPLATE : '', text: '', refs: [] }); // nota ligera + contenido vacío (visible al instante)
  if (v.type === 'trash' || !treeOf(v.type) || isSnipView(v.type) || isDrugView(v.type)) {
    // Desde Inicio, Buscar, Prerredactados, el Vademécum o la Papelera: la nota se crea en la raíz de Notas
    if (isSnipView(v.type)) closeSnippet({ fromHash: true });
    if (isDrugView(v.type)) closeDrug({ fromHash: true });
    S.view = { type: 'notes', id: null };
    S.search = ''; $('#search').value = '';
    renderSection();
  }
  closeDrawer();
  openNote(id, { push: true, focusTitle: true });
  renderList(); renderSidebar();
}

function openNote(id, { push = false, focusTitle = false, fromHash = false, read = false, full = false } = {}) {
  const n0 = store.notes.get(id);
  // v2.18.0: un apunte con hoja de ataque unida se abre en la hoja (pestaña «Apunte completo» para verlo entero)
  if (n0 && !full && !read && !focusTitle && !fromHash && !n0.quick && !n0.trashed) { const q = attachedQuick(n0); if (q) { openNote(q.id, { push, full: true }); return; } }
  const n = n0;
  if (!n) {
    // Puede que aún no hayan llegado los datos: lo intentamos al cargar
    if (!store.loaded.notes) { setTimeout(() => openNote(id, { push, focusTitle, fromHash }), 300); return; }
    toast('El apunte no existe', 'error');
    closeEditor();
    return;
  }
  if (S.noteId !== id) { saveSoon.flush(); if (!focusTitle) bump('n', id); } // v1.77.0: «Más usados»
  dropFreshNote(id);
  if (isSnipView()) { closeSnippet({ fromHash: true }); S.view = { type: 'all', id: null }; renderSidebar(); }
  if (isDrugView()) { closeDrug({ fromHash: true }); S.view = { type: 'all', id: null }; renderSection(); renderSidebar(); } // desde una ficha del Vademécum
  if (!treeOf(S.view.type)) { S.view = { type: 'all', id: null }; renderSection(); renderSidebar(); } // desde Inicio o Buscar
  S.noteId = id;
  S.dirty = false;
  // Las notas nuevas (focusTitle) se abren en edición; el resto, según Ajustes (por defecto, lectura)
  S.reading = read || (!focusTitle && openMode() === 'read');
  showPane('note');
  $('#ed-title').value = n.title || '';
  requestAnimationFrame(() => fitTitle($('#ed-title')));
  // El contenido está en noteBodies/{id}: al instante si ya está en el dispositivo; si no, se descarga (1 lectura).
  // Mientras tanto la nota no se puede editar ni se guarda nada (así nunca se sobrescribe con un contenido vacío).
  const b = bodyOf(id);
  const fresh = hasFreshBody(id);
  S.bodyReady = fresh;
  showBody(b, fresh ? '' : b ? 'Actualizando…' : 'Cargando…');
  $('#ed-scroll').scrollTop = 0;
  renderNoteChrome();
  renderList();
  if (!fromHash) pushHash(!push);
  if (focusTitle) $('#ed-title').focus();
  updateWakeLock();
  if (!fresh) {
    loadBody(id).then((body) => {
      if (S.noteId !== id) return;
      const changed = !b || body.html !== b.html;
      S.bodyReady = true;
      if (changed) showBody(body, ''); else setSaveStatus('');
      renderNoteChrome();
      if (S.dirty) saveSoon();
    }, () => {
      if (S.noteId !== id) return;
      if (b) { // sin conexión: se usa la copia del dispositivo (como antes con la caché de Firestore)
        S.bodyReady = true;
        setSaveStatus('Sin conexión · copia del dispositivo');
        renderNoteChrome();
      } else {
        setSaveStatus('');
        $('#content').dataset.placeholder = 'No se pudo cargar el contenido: sin conexión. Vuelve a abrir el apunte cuando tengas internet.';
      }
    });
  }
}

/** Pinta el contenido de la nota abierta (o el aviso de carga si aún no está) */
function showBody(b, status) {
  const c = $('#content');
  c.dataset.placeholder = b ? 'Empieza a escribir…  Puedes pegar texto e imágenes.' : 'Cargando el apunte…';
  editor.setContent(b ? b.html : '');
  S.loadedHtml = b ? b.html : '';
  renderToc();
  renderRefs();
  setSaveStatus(status);
}

function closeEditor({ fromHash = false } = {}) {
  saveSoon.flush();
  S.noteId = null;
  S.bodyReady = false;
  S.reading = false;
  showEditorEmpty();
  showList();
  if (!fromHash) pushHash(true);
  renderList();
}
function showEditorEmpty() { showPane('empty'); }

/** Panel derecho: 'note' (editor), 'snip' (prerredactado) o 'empty' */
function showPane(which) {
  if (which !== 'note') dropFreshNote(); // v2.19.0
  if (which !== 'snip') dropFreshSnippet();
  $('#editor-wrap').classList.toggle('hidden', which !== 'note');
  $('#snip-wrap').classList.toggle('hidden', which !== 'snip');
  $('#drug-wrap').classList.toggle('hidden', which !== 'drug');
  $('#editor-empty').classList.toggle('hidden', which !== 'empty');
  if (which !== 'note') editor?.hideFloating();
  if (which !== 'snip') snipEditor?.hideFloating();
  if (which !== 'drug') drugEditor?.hideFloating();
  setTimeout(updateWakeLock);
  if (which !== 'empty') $('#app').dataset.view = 'editor';
  const snip = isSnipView();
  const drug = isDrugView();
  $('#btn-new-note-empty').textContent = drug ? '＋ Nuevo fármaco' : snip ? '＋ Nuevo prerredactado' : '＋ Nuevo apunte';
  $('#editor-empty-msg').textContent = drug ? 'Selecciona un fármaco o crea uno nuevo.' : snip ? 'Selecciona un prerredactado o crea uno nuevo.' : 'Selecciona un apunte o crea uno nuevo.';
}

function renderNoteChrome() {
  const n = store.notes.get(S.noteId);
  if (!n) return;
  const trashed = !!n.trashed;
  const reading = S.reading && !trashed;
  const ro = trashed || reading || !S.bodyReady;
  $('#editor-wrap').classList.toggle('readonly', ro);
  $('#editor-wrap').classList.toggle('reading', reading);
  setTimeout(updateWakeLock);
  editor.setReadOnly(ro);
  $('#ed-title').readOnly = ro;
  $('#ed-title').tabIndex = ro ? -1 : 0;
  const eb = $('#btn-edit');
  eb.classList.toggle('hidden', trashed);
  eb.classList.toggle('primary', !reading);
  eb.disabled = !S.bodyReady;
  eb.title = reading ? 'Editar el apunte' : 'Terminar de editar (modo lectura)';
  eb.setAttribute('aria-label', eb.title);
  eb.querySelector('.ico').replaceChildren(icon(reading ? 'pencil' : 'check'));
  eb.querySelector('.lbl').textContent = reading ? 'Editar' : 'Listo';
  $('#trash-banner').classList.toggle('hidden', !trashed);
  $('#btn-pin').classList.toggle('on', !!n.pinned);
  $('#btn-pin').title = n.pinned ? 'Quitar de fijados' : 'Fijar';
  const path = n.folderId ? folderPath(n.folderId) : [];
  $('#ed-folder').replaceChildren(icon('folder'), ` ${path.length ? path.map((f) => f.name).join(' › ') : 'Sin carpeta'}`);

  renderTagRow($('#tag-chips'), n.tags, { editable: !trashed, onAdd: addTagToNote, onRemove: removeTagFromNote, onOpen: (id) => setView({ type: 'tag', id }) }); // v1.58.0

  renderRefs();
  renderBacklinks();
  renderQuick(n, reading);
  const words = n.words ?? deriveLight(bodyOf(n.id) || {}).words;
  setEditedMeta($('#ed-meta'), { createdAt: n.createdAt, updatedAt: n.updatedAt, extra: [`${words} palabras`] }); // v1.43.0
}

// ---------- Modo lectura ----------
// Preferencias por dispositivo (localStorage): drfolio.noteMode = read|edit, drfolio.readSize = px, drfolio.wakeLock = on|off
const openMode = () => (localStorage.getItem('drfolio.noteMode') === 'edit' ? 'edit' : 'read');
const READ_SIZES = [15, 16, 17, 18, 20, 22, 24, 27, 30];
function readSize() {
  const i = READ_SIZES.indexOf(+localStorage.getItem('drfolio.readSize'));
  return i < 0 ? 3 : i; // por defecto 18 px
}
function setReadSize(i) {
  i = Math.max(0, Math.min(READ_SIZES.length - 1, i));
  localStorage.setItem('drfolio.readSize', String(READ_SIZES[i]));
  applyReadSize();
}
function applyReadSize() {
  const i = readSize();
  $('#editor').style.setProperty('--read-size', `${READ_SIZES[i]}px`); // notas y prerredactados
  $('#patinfo').style.setProperty('--read-size', `${READ_SIZES[i]}px`); // v1.80.0: hojas de Info paciente
  ['#btn-font-down', '#snip-font-down', '#drug-font-down'].forEach((b) => { $(b).disabled = i === 0; });
  ['#btn-font-up', '#snip-font-up', '#drug-font-up'].forEach((b) => { $(b).disabled = i === READ_SIZES.length - 1; });
}

function setReading(on) {
  const n = store.notes.get(S.noteId);
  if (!n || n.trashed || (!on && !S.bodyReady)) return;
  if (on) {
    saveSoon.flush();
    document.activeElement?.blur?.();
    window.getSelection()?.removeAllRanges();
  }
  S.reading = on;
  renderNoteChrome();
  if (!on) { editor.focus(); }
  updateWakeLock();
}

async function copyOut(text, btn) {
  if (!text.trim()) { toast('No hay texto que copiar'); return; }
  const ok = await copyText(text);
  if (!ok) { toast('No se pudo copiar', 'error'); return; }
  toast('Copiado ✓', 'ok', 1600);
  if (btn) { btn.classList.add('done'); setTimeout(() => btn.classList.remove('done'), 1400); }
}

// Mantener la pantalla encendida mientras se lee (Wake Lock; si el navegador no lo permite, no pasa nada)
const wakeLockWanted = () => localStorage.getItem('drfolio.wakeLock') !== 'off';
let wakeLock = null;
let wakeBusy = false;
async function updateWakeLock() {
  // Editando (no en lectura): en el móvil se oculta la barra inferior, como Evernote (queda la barra de formato)
  const app = $('#app');
  const visible = app.dataset.view === 'editor' && !FULL_SECTIONS.includes(app.dataset.section);
  const nOpen = !!S.noteId && !$('#editor-wrap').classList.contains('hidden') && !$('#editor-wrap').classList.contains('readonly');
  const sOpen = !!currentSnippet() && !isSnippetReading() && !$('#snip-wrap').classList.contains('hidden');
  const dOpen = !!currentDrug() && !isDrugReading() && !$('#drug-wrap').classList.contains('hidden');
  app.classList.toggle('editing', (visible && (nOpen || sOpen || dOpen)) || piEditing());
  const reading = (S.reading && !!S.noteId && !$('#editor-wrap').classList.contains('hidden')) ||
    (isSnippetReading() && !$('#snip-wrap').classList.contains('hidden')) ||
    (isDrugReading() && !$('#drug-wrap').classList.contains('hidden')) || piReading();
  const want = 'wakeLock' in navigator && wakeLockWanted() && reading && document.visibilityState === 'visible' &&
    !FULL_SECTIONS.includes($('#app').dataset.section);
  if (want && !wakeLock && !wakeBusy) {
    wakeBusy = true;
    try {
      const w = await navigator.wakeLock.request('screen');
      w.addEventListener('release', () => { if (wakeLock === w) wakeLock = null; });
      wakeLock = w;
    } catch { wakeLock = null; }
    wakeBusy = false;
    if (wakeLock) updateWakeLock(); // por si cambió algo mientras se pedía
  } else if (!want && wakeLock) {
    const w = wakeLock; wakeLock = null;
    w.release().catch(() => {});
  }
}

// ---------- Guardado ----------
function setSaveStatus(t) { $('#save-status').textContent = t; }

const saveSoon = debounce(saveNow, 800);
function saveNow() {
  if (!S.noteId || !S.dirty || !S.bodyReady) return; // sin el contenido cargado no se guarda nunca
  const n = store.notes.get(S.noteId);
  if (!n || n.trashed) { S.dirty = false; return; }
  const html = editor.getContent();
  const title = $('#ed-title').value.trim();
  if (html.length > 900000) {
    toast('El apunte es demasiado grande para guardarse (máx. ~900 KB de texto). Divídelo en varios.', 'error', 7000);
    return;
  }
  S.dirty = false;
  S.loadedHtml = html;
  const text = editor.getText().slice(0, 30000);
  const refs = bodyOf(n.id)?.refs || [];
  writeNote(n.id, { title, updatedAt: Date.now() }, { html, text, refs }); // nota ligera + contenido, en un mismo lote
  setSaveStatus(navigator.onLine ? 'Guardado ✓' : 'Guardado en el dispositivo');
}

function onEditorChange() {
  S.dirty = true;
  setSaveStatus('Editando…');
  saveSoon();
  renderTocSoon();
}

// ---------- Índice ----------
const renderTocSoon = debounce(() => renderToc(), 400);
// Índice automático (panel arriba en notas con 2+ títulos): opcional, por defecto no (Ajustes, drfolio.autoToc = on|off).
// El índice de la nota se añade o quita a mano: ⋯ → «Añadir índice» o botón ☰ de la barra.
const autoToc = () => localStorage.getItem('drfolio.autoToc') === 'on';
function toggleNoteToc() {
  const n = store.notes.get(S.noteId);
  if (!n || n.trashed || !S.bodyReady) return;
  const on = editor.toggleTocBlock();
  S.dirty = true;
  saveSoon.cancel();
  saveNow();
  renderToc();
  toast(on ? (editor.headings().length ? 'Índice añadido ✓' : 'Índice añadido: usa «Título 1/2/3» y se rellenará solo') : 'Índice quitado', 'ok', 2500);
}
function renderToc() {
  const hs = editor.headings();
  const toc = $('#toc');
  // Si la nota ya lleva su propio índice insertado, no duplicamos el panel superior
  if (!autoToc() || hs.length < 2 || editor.hasTocBlock()) { toc.classList.add('hidden'); return; }
  toc.classList.remove('hidden');
  $('#toc-list').replaceChildren(...hs.map((h, i) => el('a', {
    class: `l${h.tagName[1]}`, role: 'button', tabindex: '0',
    onclick: () => editor.scrollToHeading(i, { fromToc: true })
  }, h.textContent.replace(/\s+/g, ' ').trim())));
}

// ---------- Enlaces entre notas ----------
const blOpen = { id: null, on: false };
const hostOpen = { id: null, on: false };
function renderBacklinks() {
  const id = S.noteId;
  const back = liveNotes().filter((n) => n.id !== id && (n.links ? n.links.includes(id) : (n.html || '').includes(`data-note="${id}"`)));
  // v2.11.0: también los prerredactados que lo enlazan
  const snips = allSnippets().filter((x) => snipHtml(x).includes(`data-note="${id}"`));
  $('#backlinks').classList.toggle('hidden', !back.length && !snips.length);
  // v2.117.0: «Aparece en» siempre plegado al abrir; se despliega tocando el título
  if (blOpen.id !== id) blOpen.id = id, blOpen.on = false;
  const n = back.length + snips.length;
  const h4 = $('#backlinks h4');
  h4.replaceChildren(el('button', { type: 'button', class: 'bl-fold', 'aria-expanded': String(blOpen.on), onclick: () => { blOpen.on = !blOpen.on; renderBacklinks(); } },
    icon(blOpen.on ? 'chevron-down' : 'chevron-right'), el('span', {}, 'Aparece en'), el('span', { class: 'muted' }, ` · ${n}`)));
  $('#backlink-list').classList.toggle('hidden', !blOpen.on);
  $('#backlink-list').replaceChildren(
    ...back.map((n) => el('button', { class: 'bl-chip', type: 'button', onclick: () => openNote(n.id, { push: true, read: true }) }, icon(n.quick ? 'zap' : 'notebook-text'), el('span', {}, n.title || 'Sin título'))),
    ...snips.map((x) => el('button', { class: 'bl-chip', type: 'button', onclick: () => { saveSoon.flush(); openSnippetFromSearch(x.id, { read: true }); } }, icon('clipboard-list'), el('span', {}, x.title || 'Sin título'))));
}

// ---------- v2.10.0: enlaces internos desde apuntes, prerredactados y hojas ----------
const DOC_LINK_TYPES = ['protocols', 'consents', 'sheets', 'library'];
const docOfLink = (ref) => {
  const [type, id] = String(ref || '').split('~');
  const T = DOC_TYPES[type];
  const d = T && store[T.col]?.get(id);
  return d ? { type, d } : null;
};
function pickLinkTarget(kind, query = '') {
  const pick = (title, items, placeholder) => picker(title, items, { placeholder, query, emptyText: 'Sin resultados' });
  if (kind === 'note') {
    const items = liveNotes().filter((n) => n.id !== S.noteId).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
      .map((n) => ({ id: n.id, label: n.title || 'Sin título', sub: n.folderId ? folderPath(n.folderId).map((f) => f.name).join(' › ') : '' }));
    return pick('Enlazar un apunte', items, 'Buscar apunte…').then((id) => (id ? { id, title: store.notes.get(id)?.title } : null));
  }
  if (kind === 'scale') {
    const items = SCALES.map((x) => ({ id: x.id, label: x.name, sub: [x.short && x.short !== x.name ? x.short : '', ...(x.aka || []).slice(0, 3)].filter(Boolean).join(' · ') }))
      .sort((a, b) => a.label.localeCompare(b.label, 'es'));
    return pick('Enlazar una escala o calculadora', items, 'Buscar escala…').then((id) => (id ? { id, title: scaleById(id)?.name } : null));
  }
  if (kind === 'snip') {
    const items = allSnippets().filter((x) => x.id !== currentSnippet()).sort((a, b) => (a.title || '').localeCompare(b.title || '', 'es'))
      .map((x) => ({ id: x.id, label: x.title || 'Sin título', sub: snipPathText(x.folderId) }));
    return pick('Enlazar un prerredactado', items, 'Buscar prerredactado…').then((id) => (id ? { id, title: store.snippets.get(id)?.title } : null));
  }
  if (kind === 'doc') {
    const items = [];
    for (const type of DOC_LINK_TYPES) {
      const T = DOC_TYPES[type];
      for (const d of store[T.col]?.values() || []) {
        items.push({ id: `${type}~${d.id}`, label: d.title || 'Sin título', sub: [T.One, d.folder || d.specialty || ''].filter(Boolean).join(' · ') });
      }
    }
    items.sort((a, b) => a.label.localeCompare(b.label, 'es'));
    return pick('Enlazar un protocolo o documento', items, 'Buscar protocolo, hoja, guía…').then((id) => (id ? { id, title: docOfLink(id)?.d.title } : null));
  }
  return Promise.resolve(null);
}
function linkTargetExists(kind, id) {
  if (kind === 'scale') return !!scaleById(id);
  if (kind === 'snip') return store.snippets.has(id);
  if (kind === 'doc') return !!docOfLink(id);
  if (kind === 'note') return store.notes.has(id) && !store.notes.get(id).trashed;
  return true;
}
const scaleDetect = () => (drugDetectOn() ? scaleIndex() : null);
/** v2.11.0: documentos donde aparece una escala (enlazada a mano o nombrada en el texto) */
function scaleAppears(sid) {
  const out = [];
  const detect = drugDetectOn();
  const sc = scaleById(sid);
  const linkRe = new RegExp(`data-scale="${sid.replace(/[^\w-]/g, '')}"`, 'g');
  const count = (html, text) => {
    const manual = (String(html || '').match(linkRe) || []).length;
    if (!detect) return manual;
    let t = String(text || '');
    if (manual && html && html.includes('<')) { // el texto de los enlaces a mano no cuenta dos veces
      const doc = new DOMParser().parseFromString(sanitize(html), 'text/html');
      doc.querySelectorAll('a[data-scale]').forEach((x) => x.remove());
      t = doc.body.textContent || '';
    }
    return manual + findScaleMentions(t).filter((m) => m.id === sid).length;
  };
  for (const n of liveNotes()) {
    const b = bodyOf(n.id);
    const c = count(b?.html || ((n.scales || []).includes(sid) ? `data-scale="${sid}"` : ''), b?.text || n.preview || '');
    if (c) out.push({ kind: 'n', id: n.id, title: n.title || 'Sin título', count: c, quick: !!n.quick, scaleId: sid, name: sc?.name });
  }
  for (const x of allSnippets()) {
    const c = count(snipHtml(x), `${x.body || ''}\n${x.nb || ''}`);
    if (c) out.push({ kind: 's', id: x.id, title: x.title || 'Sin título', count: c, scaleId: sid, name: sc?.name });
  }
  return out.sort((a, b) => a.count - b.count || a.title.localeCompare(b.title, 'es'));
}
const lpKind = (ic, ...txt) => el('div', { class: 'lp-kind' }, icon(ic), el('span', {}, txt.filter(Boolean).join(' · ')));
const lpText = (t, max = 320) => { t = String(t || '').trim(); return t ? el('p', { class: 'lp-text' }, t.length > max ? `${t.slice(0, max)}…` : t) : null; };
const lpBtn = (label, ic, onclick, primary = false) => el('button', { class: `btn ${primary ? 'primary' : ''}`, type: 'button', onclick }, icon(ic), ` ${label}`);
/** Al tocar un enlace leyendo: la misma ventanita discreta que los fármacos (v2.11.0) */
function openLinkTarget(kind, id, anchor) {
  if (!linkTargetExists(kind, id)) { toast('Ya no existe', 'error'); return; }
  if (kind === 'scale') {
    const sc = scaleById(id);
    const areas = (sc.areas || []).map((a) => SCALE_AREAS.find((x) => x.id === a)?.name).filter(Boolean).slice(0, 2).join(', ');
    peekPopover(anchor, sc.name, (close) => [
      lpKind('gauge', sc.calc ? 'Calculadora' : 'Escala', areas),
      lpText(sc.desc),
      el('div', { class: 'dp-foot' }, lpBtn('Abrir escala', 'gauge', () => { close(); openScales(id, { over: true }); }, true))
    ], { cls: 'link-pop' });
    return;
  }
  if (kind === 'note') {
    const n = store.notes.get(id);
    const path = n.folderId ? folderPath(n.folderId).map((f) => f.name).join(' › ') : '';
    peekPopover(anchor, n.title || 'Sin título', (close) => [
      lpKind(n.quick ? 'zap' : 'notebook-text', n.quick ? 'Hoja de ataque' : 'Apunte', path),
      lpText(n.preview),
      el('div', { class: 'dp-foot' }, lpBtn('Abrir apunte', 'notebook-text', () => { close(); saveSoon.flush(); flushSnippet(); flushPatInfo(); openNote(id, { push: true, read: true }); }, true))
    ], { cls: 'link-pop' });
    return;
  }
  if (kind === 'snip') {
    const x = store.snippets.get(id);
    peekPopover(anchor, x.title || 'Sin título', (close) => [
      lpKind('clipboard-list', 'Prerredactado', snipPathText(x.folderId)),
      el('div', { class: 'lp-snip' }, (x.body || '').trim().slice(0, 600) || 'Sin contenido'),
      el('div', { class: 'dp-foot' },
        lpBtn('Abrir', 'file-text', () => { close(); saveSoon.flush(); flushPatInfo(); openSnippet(id, { push: true, read: true }); }),
        lpBtn('Copiar', 'copy', () => { close(); copySnippet(id); }, true))
    ], { cls: 'link-pop' });
    return;
  }
  if (kind === 'doc') {
    const { type, d } = docOfLink(id);
    const T = DOC_TYPES[type];
    peekPopover(anchor, d.title || 'Sin título', (close) => [
      lpKind(T.icon || 'file-text', T.One, d.folder || d.specialty || '', d.year ? String(d.year) : '', d.fileId ? 'PDF' : d.url ? 'Enlace' : ''),
      lpText(d.note, 200),
      el('div', { class: 'dp-foot' }, lpBtn(d.fileId ? 'Abrir PDF' : d.url ? 'Abrir enlace' : 'Abrir', d.fileId ? 'file-text' : 'external-link', () => {
        close();
        if (type === 'sheets' && !d.fileId && !d.url) { openPatInfo(d.id, { over: true }); return; }
        openDoc(type, d);
      }, true))
    ], { cls: 'link-pop' });
  }
}
function pickNoteForLink(title = 'Enlazar un apunte') {
  const items = liveNotes()
    .filter((n) => n.id !== S.noteId)
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
    .map((n) => ({
      id: n.id, label: n.title || 'Sin título',
      sub: n.folderId ? folderPath(n.folderId).map((f) => f.name).join(' › ') : ''
    }));
  return picker(typeof title === 'string' ? title : 'Enlazar un apunte', items, { placeholder: 'Buscar apunte…', emptyText: 'No hay otros apuntes' })
    .then((id) => (id ? { id, title: store.notes.get(id)?.title } : null));
}

// ---------- v2.7.0: Actuación rápida ----------
const qaTitle = (t) => norm(String(t || '')).replace(/^(actuacion rapida|hoja de ataque)\s*[:·-]\s*/, '').trim();
/** v2.18.0: la hoja de ataque puede ir unida a un apunte (campo quickOf de la hoja = id del apunte) */
const liveNote = (id) => { const x = id && store.notes.get(id); return x && !x.trashed ? x : null; };
const quickHost = (q) => (q?.quick ? liveNote(q.quickOf) : null); // el apunte al que está unida
const attachedQuick = (n) => (n && !n.quick ? liveNotes().find((q) => q.quick && q.quickOf === n.id) || null : null);
const isAttachedQuick = (n) => !!quickHost(n);
/** Su pareja: la hoja unida (o el apunte al que está unida); si no hay unión, por el mismo título (mejor en la misma carpeta) */
function quickPair(n) {
  if (n.quick) { const h = quickHost(n); if (h) return h; }
  else { const q = attachedQuick(n); if (q) return q; }
  const k = qaTitle(n.title);
  if (!k) return null;
  const c = liveNotes().filter((x) => x.id !== n.id && !!x.quick !== !!n.quick && qaTitle(x.title) === k && (x.quick ? !quickHost(x) : !attachedQuick(x)) && !(n.quick && n.quickOf));
  return c.find((x) => (x.folderId || null) === (n.folderId || null)) || c[0] || null;
}
/** Dónde está una hoja: «Cardiología › Arritmias › Bradicardias» (carpeta + apunte al que está unida) */
function quickWhere(q) {
  const h = quickHost(q);
  const fid = h ? h.folderId : q.folderId;
  const parts = (fid ? folderPath(fid) : []).map((f) => f.name);
  if (h) parts.push(h.title || 'Sin título');
  return parts.join(' › ');
}
async function attachQuick(q, hostId) {
  const h = liveNote(hostId);
  if (!q || !h) return;
  const prev = attachedQuick(h);
  if (prev && prev.id !== q.id) patch('notes', prev.id, { quickOf: null, updatedAt: Date.now() }); // un apunte, una hoja
  patch('notes', q.id, { quickOf: h.id, folderId: h.folderId || null, updatedAt: Date.now() });
  q.quickOf = h.id; q.folderId = h.folderId || null;
  toast(`Hoja unida a «${h.title || 'Sin título'}»`, 'ok');
  renderNoteChrome(); renderList(); renderSidebar();
}
function detachQuick(q) {
  if (!q) return;
  patch('notes', q.id, { quickOf: null, updatedAt: Date.now() });
  q.quickOf = null;
  toast('Hoja separada: queda suelta en su carpeta', 'ok');
  renderNoteChrome(); renderList(); renderSidebar();
}
async function pickHostFor(q) {
  const items = liveNotes().filter((n) => !n.quick && !attachedQuick(n)).sort((a, b) => (a.title || '').localeCompare(b.title || '', 'es'))
    .map((n) => ({ id: n.id, label: n.title || 'Sin título', sub: (n.folderId ? folderPath(n.folderId) : []).map((f) => f.name).join(' › ') || 'Sin carpeta' }));
  const id = await picker('Unir la hoja a un apunte', items, { placeholder: 'Buscar apunte…', query: qaTitle(q.title) });
  if (id) attachQuick(q, id);
}
async function pickQuickFor(n) {
  const items = liveNotes().filter((q) => q.quick && !quickHost(q)).sort((a, b) => (a.title || '').localeCompare(b.title || '', 'es'))
    .map((q) => ({ id: q.id, label: q.title || 'Sin título', sub: quickWhere(q) || 'Sin carpeta' }));
  if (!items.length) { toast('No hay hojas de ataque sueltas para unir'); return; }
  const id = await picker('Unir una hoja de ataque', items, { placeholder: 'Buscar hoja…', query: qaTitle(n.title) });
  if (id) attachQuick(store.notes.get(id), n.id);
}
function newQuickFor(n) {
  saveSoon.flush();
  const id = newId('notes');
  const now = Date.now();
  dropFreshNote(); freshNote = id;
  writeNote(id, { title: n.title || '', folderId: n.folderId || null, tags: [...(n.tags || [])], pinned: false, quick: true, quickOf: n.id, trashed: false, trashedAt: null, createdAt: now, updatedAt: now },
    { html: QUICK_TEMPLATE, text: '', refs: [] });
  openNote(id, { push: true });
  setReading(false);
  renderList(); renderSidebar();
}
const QA_KEYS = [['key', /^(clave|perla|resumen|lo esencial|en una linea|en 1 linea|imprescind|idea)/], ['algo', /algoritm|esquema|flujo|diagrama|pasos|secuencia|abordaje/],
  ['forget', /no olvid|errores|error frecuente|trampa|ojo|evitar|cuidado/],
  ['alarm', /grav|alarma|inestab|criterio|riesgo|signos de|red flag|bandera/], ['tests', /prueba|explor|diagnost|ecg|analit|imagen|complementar/],
  ['treat', /tratam|farmac|manejo|dosis|actuaci|medidas/], ['dest', /destin|deriv|ingres|alta|seguim|observaci|criterios de ingreso/], ['susp', /sospech|clinic|reconoc|defin|cuando|sintom/]];
const qaKey = (t) => (QA_KEYS.find(([, re]) => re.test(norm(t))) || ['gen'])[0];
/** Solo vista: en lectura colorea cada bloque (título H2 + lo que sigue) y oculta los vacíos. Nunca se guarda (editor.getContent quita las clases qa-*) */
function undecorateQuick() {
  for (const x of $$('#content [class*="qa-"]')) for (const c of [...x.classList]) if (c.startsWith('qa-')) x.classList.remove(c);
  const nav = $('#qa-nav');
  if (nav) { nav.replaceChildren(); nav.classList.add('hidden'); }
}
/** Índice de chips de la ficha de ataque (solo lectura): un chip por bloque con contenido; tocar = ir a él */
function quickNav(blocks) {
  const nav = $('#qa-nav');
  if (!nav) return;
  const full = blocks.filter((b) => !b.empty);
  nav.classList.toggle('hidden', full.length < 2);
  nav.replaceChildren(...full.map((b) => {
    const t = b.h.textContent.trim();
    const known = QA_BLOCKS.find((x) => norm(t) === norm(x.name));
    const label = known ? known.short : t.replace(/:.*/, '').slice(0, 22);
    return el('button', { type: 'button', class: `qa-chip qa-${b.k}`, onclick: () => {
      const sc = $('#ed-scroll');
      const top = b.h.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop - nav.offsetHeight - 10;
      sc.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
      b.h.classList.add('flash'); setTimeout(() => b.h.classList.remove('flash'), 1200);
    } }, el('span', { class: 'qa-dot' }), label || '·');
  }));
}
function decorateQuick() {
  undecorateQuick();
  const n = store.notes.get(S.noteId);
  if (!n?.quick || !S.reading || n.trashed) return;
  let cur = null;
  const blocks = [];
  // Un bloque está vacío si no tiene texto, imagen ni una tabla con algo escrito (la tabla vacía de la plantilla no cuenta)
  const hasStuff = (e) => !!(e.querySelector?.('img') || (e.tagName === 'IMG') ||
    (e.matches?.('table') ? [...e.querySelectorAll('td')].some((td) => td.textContent.trim()) : e.textContent.trim()));
  const flush = () => {
    if (!cur) return;
    cur.empty = !cur.body.some(hasStuff);
    for (const e of [cur.h, ...cur.body]) e.classList.add(`qa-${cur.k}`, cur.empty ? 'qa-empty' : 'qa-in');
    (cur.body.length ? cur.body[cur.body.length - 1] : cur.h).classList.add('qa-last');
    if (cur.body[0]) cur.body[0].classList.add('qa-first');
    for (const e of cur.body) {
      if (!hasStuff(e)) e.classList.add('qa-blank'); // párrafos o listas vacíos sueltos
      if (e.tagName === 'TABLE') for (const tr of e.querySelectorAll('tr')) if (tr.querySelector('td') && !tr.textContent.trim()) tr.classList.add('qa-blank');
    }
    blocks.push(cur);
    cur = null;
  };
  for (const e of $('#content').children) {
    if (e.tagName === 'H2' || e.tagName === 'H1') { flush(); e.classList.add('qa-h'); cur = { h: e, k: qaKey(e.textContent), body: [] }; }
    else if (cur && !e.classList.contains('note-toc')) { e.classList.add('qa-b'); cur.body.push(e); }
    else if (!cur && !e.classList.contains('note-toc')) e.classList.add(hasStuff(e) ? 'qa-pre' : 'qa-blank');
  }
  flush();
  quickNav(blocks);
}
/** ＋ → «Bloque de la ficha»: inserta un bloque (título + contenido) detrás de la sección donde está el cursor */
function quickInsertItems(b) {
  const n = store.notes.get(S.noteId);
  if (!n?.quick) return [];
  return ['-', { icon: 'zap', label: 'Bloque de la ficha de ataque…', run: () => {
    const have = new Set($$('#content > h2, #content > h1').map((h) => qaKey(h.textContent)));
    menu(b, [
      ...QA_BLOCKS.map((x) => ({ icon: have.has(x.k) ? 'check' : 'plus', label: `${x.name} · ${x.hint}`, onClick: () => editor.insertSection(qaBlockHtml(x)) })),
      '-',
      { icon: 'list-plus', label: 'Añadir al final los que faltan', onClick: () => {
        const miss = QA_BLOCKS.filter((x) => !x.extra && !have.has(x.k));
        if (!miss.length) { toast('Ya tiene todos los bloques'); return; }
        $('#content').append(...[...new DOMParser().parseFromString(miss.map(qaBlockHtml).join(''), 'text/html').body.childNodes]);
        onEditorChange(); toast(`Añadidos: ${miss.map((x) => x.short).join(', ')}`);
      } }
    ]);
  } }];
}
function renderQuick(n, reading) {
  $('#editor-wrap').classList.toggle('quick', !!n.quick);
  $('#btn-qa-pdf').classList.toggle('hidden', !!n.trashed);
  $('#btn-qa-pdf').classList.toggle('is-quick', !!n.quick);
  const pair = n.trashed ? null : quickPair(n);
  const linked = pair && (n.quick ? quickHost(n) : attachedQuick(n)); // unidos de verdad (no solo por el título)
  $('#ed-quick').classList.toggle('hidden', !n.quick || !!linked);
  const box = $('#ed-quicklink');
  box.classList.toggle('hidden', !pair);
  box.classList.toggle('qa-tabs', !!linked);
  if (!pair) box.replaceChildren();
  else if (linked) {
    // v2.18.0: pestañas «Hoja de ataque | Apunte completo» (se cambia sin añadir pasos al «atrás»)
    const q = n.quick ? n : pair, h = n.quick ? pair : n;
    const tab = (x, ic, label) => el('button', { type: 'button', class: `qa-tab ${x.id === n.id ? 'on' : ''} ${x.quick ? 'is-quick' : ''}`, 'aria-pressed': String(x.id === n.id),
      onclick: () => { if (x.id !== n.id) openNote(x.id, { full: true }); } }, icon(ic), label);
    box.replaceChildren(tab(q, 'zap', 'Hoja de ataque'), tab(h, 'notebook-text', 'Apunte completo'));
  } else box.replaceChildren(el('button', { class: `btn sm ${pair.quick ? 'qa-new' : ''}`, type: 'button', onclick: () => openNote(pair.id, { push: true, full: true }) },
    icon(pair.quick ? 'zap' : 'notebook-text'), pair.quick ? ' Ver hoja de ataque' : ' Ver apunte completo'));
  if (reading) decorateQuick(); else undecorateQuick();
}

// ---------- v2.21.0: PDF de las hojas de ataque (se crea al pedirlo; no se guarda) ----------
/** Carpeta donde «vive» una hoja (la de su apunte si está unida) */
const quickFolderId = (q) => (quickHost(q) ? quickHost(q).folderId : q.folderId) || null;
const quickGroup = (q) => { const fid = quickFolderId(q); return fid ? folderPath(fid).map((f) => f.name).join(' › ') : ''; };
/** Hojas de ataque de una carpeta y sus subcarpetas (null = todas) */
function quicksIn(folderId) {
  const all = liveNotes().filter((n) => n.quick);
  if (!folderId) return all;
  const ids = descendantIds(folderId); ids.add(folderId);
  return all.filter((q) => ids.has(quickFolderId(q)));
}
let pdfBusy = false;
/** v2.28.0: opciones del PDF (tamaño, color, índice, imágenes). Se recuerdan en el dispositivo; devuelve null si se cancela */
const PDF_OPT_DEF = { size: 'a4', bw: false, index: true, images: true };
async function pdfOptions(n) {
  let o = { ...PDF_OPT_DEF };
  try { o = { ...o, ...JSON.parse(localStorage.getItem('drfolio.pdfOpts') || '{}') }; } catch { /* */ }
  const seg = (key, opts) => {
    const box = el('div', { class: 'wp-segs pdfo-seg', style: `grid-template-columns: repeat(${opts.length}, minmax(0, 1fr))` });
    const draw = () => box.replaceChildren(...opts.map(([v, label, ic]) => el('button', { type: 'button', class: `wp-seg ${o[key] === v ? 'on' : ''}`,
      onclick: () => { o[key] = v; draw(); } }, ic ? icon(ic) : null, label)));
    draw(); return box;
  };
  const row = (label, help, ctl) => el('div', { class: 'pdfo-row' }, el('div', { class: 'pdfo-lab' }, el('b', {}, label), help ? el('span', {}, help) : null), ctl);
  const body = el('div', { class: 'pdfo' },
    row('Tamaño', 'Bolsillo = un cuarto de folio (A6), para la bata', seg('size', [['a4', 'Folio A4'], ['a5', 'Media A5'], ['a6', 'Bolsillo']])),
    row('Color', 'Blanco y negro ahorra tinta y se lee mejor en fotocopia', seg('bw', [[false, 'Color'], [true, 'Blanco y negro']])),
    row('Índice', n > 1 ? 'Primera página con el índice tocable' : 'Primera página con las secciones', seg('index', [[true, 'Con índice'], [false, 'Sin índice']])),
    row('Imágenes', 'Sin imágenes pesa mucho menos al enviarlo', seg('images', [[true, 'Con imágenes'], [false, 'Sin imágenes']])),
    el('p', { class: 'pdfo-note' }, 'Se recuerda para la próxima vez.'));
  const ok = await modal({ title: n > 1 ? `PDF de ${n} documentos` : 'Crear PDF', body, cls: 'pdfo-modal',
    actions: [{ label: 'Cancelar', value: false }, { label: 'Crear PDF', primary: true, value: true }] });
  if (!ok) return null;
  try { localStorage.setItem('drfolio.pdfOpts', JSON.stringify(o)); } catch { /* */ }
  return o;
}
/** Apuntes de una carpeta y sus subcarpetas (null = todos); las hojas unidas cuentan en la carpeta de su apunte */
function notesIn(folderId) {
  const all = liveNotes();
  if (!folderId) return all;
  const ids = descendantIds(folderId); ids.add(folderId);
  return all.filter((n) => ids.has(n.quick ? quickFolderId(n) : n.folderId || null));
}
function snippetsUnder(folderId) {
  const all = allSnippets();
  if (!folderId) return all;
  const ids = descendantIds(folderId, store.snippetFolders); ids.add(folderId);
  return all.filter((x) => ids.has(x.folderId || null));
}
const PDF_UNITS = { quick: ['hoja de ataque', 'hojas de ataque'], note: ['apunte', 'apuntes'], snippet: ['prerredactado', 'prerredactados'] };
/**
 * v2.21.0 / v2.22.0: PDF de hojas de ataque, apuntes o prerredactados (se crea al pedirlo; no se guarda).
 * list: notas (apuntes u hojas) o prerredactados ({snip: true} en opts). Varios → portada, índice y marcadores.
 */
async function openQuickPdf(list, { title, scope = '', snip = false } = {}) {
  if (pdfBusy) return;
  if (!list.length) { toast('No hay nada que pasar a PDF'); return; }
  if (list.length > 80 && !await confirm('PDF grande', `Son ${list.length} documentos: el PDF puede tardar y pesar bastante. ¿Seguir?`, { okLabel: 'Seguir' })) return;
  const opt = await pdfOptions(list.length);
  if (!opt) return;
  pdfBusy = true;
  if (S.noteId) saveSoon.flush();
  flushSnippet();
  const kindOf = (x) => (snip ? 'snippet' : x.quick ? 'quick' : 'note');
  const kinds = new Set(list.map(kindOf));
  const k1 = kinds.size === 1 ? [...kinds][0] : 'note';
  title ||= { quick: 'Hojas de ataque', note: 'Apuntes', snippet: 'Prerredactados' }[k1];
  toast(list.length > 1 ? `Creando el PDF (${list.length})…` : 'Creando el PDF…', '', 2200);
  try {
    const groupOf = (x) => (snip ? snipPathText(x.folderId) : x.quick ? quickGroup(x) : (x.folderId ? folderPath(x.folderId).map((f) => f.name).join(' › ') : ''));
    // en el mismo grupo, la hoja de ataque justo detrás de su apunte
    const sortKey = (x) => (snip ? x.title : (x.quick && quickHost(x) ? `${quickHost(x).title || ''}\u0001` : x.title)) || '';
    const sorted = list.length > 1
      ? list.slice().sort((a, b) => groupOf(a).localeCompare(groupOf(b), 'es') || sortKey(a).localeCompare(sortKey(b), 'es'))
      : list;
    const sheets = [];
    for (const x of sorted) {
      let html;
      if (snip) html = snipHtml(store.snippets.get(x.id) || x);
      else if (x.id === S.noteId && S.bodyReady) html = editor.getContent();
      else html = (bodyOf(x.id) || await loadBody(x.id))?.html || '';
      const h = !snip && x.quick ? quickHost(x) : null;
      const where = [groupOf(x), h && h.title !== x.title ? h.title : ''].filter(Boolean).join(' › ');
      sheets.push({ id: x.id, kind: kindOf(x), title: x.title || 'Sin título', where, group: groupOf(x), updatedAt: x.updatedAt, html });
    }
    const { buildQuickPdf } = await import('./quickpdf.js');
    const blob = await buildQuickPdf(sheets, {
      title, scope, unit: PDF_UNITS[k1],
      size: opt.size, bw: opt.bw, index: opt.index, withImages: opt.images,
      getImage: (fid) => fileBlob(fid),
      snippet: (id) => { const s2 = store.snippets.get(id); return s2 ? { title: s2.title, html: snipHtml(s2) } : null; }
    });
    const url = URL.createObjectURL(blob);
    const one = { quick: 'hoja de ataque', note: 'apunte', snippet: 'prerredactado' }[sheets[0].kind];
    const name = list.length > 1 ? `${title}${scope ? ` - ${scope}` : ''}` : `${sheets[0].title} - ${one}`;
    openPdfViewer({ url, name: name.replace(/[\\/:*?"<>|]/g, ' ') });
    setTimeout(() => URL.revokeObjectURL(url), 30 * 60 * 1000);
  } catch (e) {
    console.error(e);
    toast(e?.message === 'offline' ? 'Sin conexión: falta descargar algún apunte' : 'No se ha podido crear el PDF', 'error');
  } finally { pdfBusy = false; }
}
const scopeName = (fid, map) => (fid ? folderPath(fid, map).map((f) => f.name).join(' › ') : 'Todos');

/** v2.7.0: carpetas sugeridas de Apuntes (áreas y grupos; los temas los creas tú) */
// v2.15.0: estructura en notefolders.js (áreas, grupos, ejemplos y nombres equivalentes)
// v2.20.0: también para Prerredactados (SNIP_AREAS): mismas casillas, otra colección y otras reglas
async function suggestNoteFolders({ areas = NOTE_AREAS, col = 'folders', map = () => store.folders, title = 'Carpetas sugeridas para apuntes', rules = null, temas = true, where = true } = {}) {
  const kids = (pid) => childFolders(pid, map());
  const findIn = (pid, item) => kids(pid).find((f) => sameName(f.name, item)) || null;
  const rows = [];
  for (const A of areas) {
    const af = findIn(null, A);
    const ab = el('input', { type: 'checkbox', checked: false, disabled: !!af, 'aria-label': A.area });
    const gbs = A.groups.map((g) => {
      const gf = af ? findIn(af.id, g) : null;
      const have = new Set(gf ? kids(gf.id).map((f) => normName(f.name)) : []);
      return { ...g, gf, missing: (g.temas || []).filter((t) => !have.has(normName(t))), box: el('input', { type: 'checkbox', checked: false, disabled: !!gf }) };
    });
    ab.addEventListener('change', () => { if (!ab.checked) for (const g of gbs) if (!g.gf) g.box.checked = false; count(); });
    for (const g of gbs) g.box.addEventListener('change', () => { if (g.box.checked && !af) ab.checked = true; count(); });
    // Grupo que ya existe: la casilla sirve para añadirle los temas que le falten
    for (const g of gbs) if (g.gf && g.missing.length) g.box.disabled = false;
    const have = gbs.filter((g) => g.gf).length;
    const det = el('details', { class: 'nsf-area' },
      el('summary', {},
        el('span', { class: 'nsf-chk', onclick: (e) => e.stopPropagation() }, ab),
        el('span', { class: 'nsf-an' }, el('b', {}, A.area),
          af ? el('small', { class: 'muted' }, af.name !== A.area ? ` · ya existe como «${af.name}»` : ' · ya existe') : null),
        el('small', { class: 'muted nsf-cnt' }, `${have ? `${have}/` : ''}${gbs.length}`)),
      el('div', { class: 'nsf-groups' }, ...gbs.map((g) => {
        g.row = el('label', { class: 'check nsf-g' }, g.box, el('span', {}, g.name,
          g.gf ? el('small', { class: 'muted' }, g.gf.name !== g.name ? ` · ya existe como «${g.gf.name}»` : ' · ya existe') : null,
          g.temas?.length ? el('small', { class: 'nsf-ej' }, g.temas.join(' · ')) : g.ej?.length ? el('small', { class: 'nsf-ej' }, 'p. ej. ', g.ej.join(' · ')) : null));
        return g.row;
      })));
    rows.push({ A, af, ab, gbs, det });
  }
  const total = el('span', { class: 'muted small' });
  const withTemas = el('input', { type: 'checkbox', checked: false });
  withTemas.addEventListener('change', () => { list.classList.toggle('nsf-temas-on', withTemas.checked); count(); });
  const count = () => {
    let n = 0;
    for (const r of rows) {
      if (r.ab.checked && !r.af) n++;
      for (const g of r.gbs) if (g.box.checked) { if (!g.gf) n++; if (withTemas.checked) n += g.missing.length; }
    }
    total.textContent = n ? `Se crearán ${n} carpeta${n > 1 ? 's' : ''}` : 'Marca las que quieras crear';
  };
  count();
  // «¿Dónde va?»: escribe un tema y te dice en qué área y grupo encaja
  const whereBox = el('div', { class: 'nsf-where' });
  const q = el('input', { type: 'search', placeholder: '¿Dónde va? p. ej. fibrilación auricular', 'aria-label': 'Buscar dónde va un tema', enterkeyhint: 'search' });
  const findWhere = () => {
    const hits = whereGoes(q.value, areas).slice(0, 4);
    rows.forEach((r) => r.gbs.forEach((g) => g.row.classList.remove('nsf-hit')));
    if (!q.value.trim()) { whereBox.replaceChildren(); return; }
    if (!hits.length) { whereBox.replaceChildren(el('div', { class: 'muted small' }, 'No encaja claro en ninguna: créale una carpeta propia o usa una etiqueta.')); return; }
    whereBox.replaceChildren(...hits.map((h) => el('button', { class: 'nsf-wb', type: 'button', onclick: () => {
      const r = rows.find((x) => x.A.area === h.area); if (!r) return;
      r.det.open = true;
      const g = h.group && r.gbs.find((x) => x.name === h.group);
      const target = g ? g.row : r.det;
      if (g) g.row.classList.add('nsf-hit');
      target.scrollIntoView({ block: 'center', behavior: 'smooth' });
    } }, icon('folder'), [h.area, h.group, h.tema].filter(Boolean).join(' › '))));
  };
  q.addEventListener('input', debounce(findWhere, 150));
  const list = el('div', { class: 'nsf-list' }, ...rows.map((r) => r.det));
  const res = await modal({ title, cls: 'dsheet nsf-modal',
    body: [
      rules || el('ul', { class: 'nsf-rules small' },
        el('li', {}, el('b', {}, 'Área › Grupo › Tema'), ': como mucho 3 niveles. Debajo de cada grupo van sus temas: créalos ya como carpetas o úsalos de guía.'),
        el('li', {}, 'Una enfermedad va en su aparato con su manejo urgente (el SCA, en Cardiovascular). Cómo enfocar un síntoma, en «Síntomas y diagnóstico diferencial». RCP, vía aérea, shock, trauma grave y 061, en «Urgencias y emergencias». Frío, altura y rescate, en «Montaña».'),
        el('li', {}, 'Dónde lo usas (AP, Urgencias, 061, montaña) va además en ', el('b', {}, 'etiquetas'), '.')),
      where ? q : null, where ? whereBox : null,
      el('div', { class: 'nsf-btns' },
        el('button', { class: 'btn sm', type: 'button', onclick: () => { rows.forEach((r) => { if (!r.af) r.ab.checked = true; }); count(); } }, 'Marcar todas las áreas'),
        el('button', { class: 'btn sm', type: 'button', onclick: () => { rows.forEach((r) => { if (!r.af) r.ab.checked = true; r.gbs.forEach((g) => { if (!g.gf) g.box.checked = true; }); }); count(); } }, 'Marcar todo'),
        el('button', { class: 'btn sm', type: 'button', onclick: () => { rows.forEach((r) => { r.ab.checked = false; r.gbs.forEach((g) => { g.box.checked = false; }); }); count(); } }, 'Desmarcar'),
        el('button', { class: 'btn sm', type: 'button', onclick: () => { const open = !rows.every((r) => r.det.open); rows.forEach((r) => { r.det.open = open; }); } }, 'Abrir / cerrar todas')),
      !temas ? null : el('label', { class: 'check nsf-temas' }, withTemas, el('span', {}, el('b', {}, 'Crear también los temas'), ' de los grupos marcados (tercer nivel)')),
      total, list],
    actions: [{ label: 'Cancelar' }, { label: 'Crear', primary: true, value: 'ok' }] });
  if (res !== 'ok') return;
  let n = 0, order = Date.now();
  const mk = (name, parentId) => {
    const id = newId(col);
    const data = { name, parentId, color: null, order: order++, createdAt: Date.now(), updatedAt: Date.now() };
    map().set(id, { id, ...data }); put(col, id, data); n++;
    return id;
  };
  for (const r of rows) {
    let aid = r.af?.id || null;
    if (!aid && r.ab.checked) aid = mk(r.A.area, null);
    if (!aid) continue;
    for (const g of r.gbs) {
      if (!g.box.checked) continue;
      const gid = g.gf?.id || mk(g.name, aid);
      if (withTemas.checked) for (const t of g.missing) mk(t, gid);
    }
  }
  if (n) { toast(`${n} carpeta${n > 1 ? 's' : ''} creada${n > 1 ? 's' : ''}`, 'ok'); renderList(); renderSidebar(); }
}

// ---------- v2.20.0: prerredactados incrustados en apuntes ----------
// En el apunte se guarda solo <div class="snip-embed" data-snip="ID"></div>; al mostrarlo se pinta el prerredactado
// (renderEmbed) con «Copiar» y el lápiz. Hay una sola copia del texto: la del prerredactado.
const EMBED_TAG_RE = /<div\b[^>]*\bsnip-embed\b[^>]*>/g;
function embedIdsIn(html) {
  const out = [];
  for (const m of String(html || '').matchAll(EMBED_TAG_RE)) { const id = (m[0].match(/data-snip="([^"]+)"/) || [])[1]; if (id) out.push(id); }
  return out;
}
const embedHosts = (snipId) => liveNotes().filter((n) => embedIdsIn(bodyOf(n.id)?.html).includes(snipId));
function renderEmbed(box, { readOnly }) {
  const id = box.dataset.snip;
  const s = store.snippets.get(id);
  const quit = readOnly ? null : el('button', { class: 'se-btn', type: 'button', title: 'Quitar del apunte (el prerredactado no se borra)', 'aria-label': 'Quitar del apunte',
    onclick: (e) => { e.preventDefault(); box.remove(); onEditorChange(); } }, icon('x'));
  if (!s) {
    box.replaceChildren(el('div', { class: 'se-ui se-head se-missing' }, icon('circle-alert'), el('span', { class: 'se-t' }, store.loaded.snippets ? 'Prerredactado eliminado' : 'Cargando prerredactado…'), quit));
    return;
  }
  const d = new DOMParser().parseFromString(sanitize(snipHtml(s)), 'text/html');
  d.body.querySelectorAll('h1,h2,h3,h4').forEach((h) => { const p = d.createElement('p'); p.className = 'se-h'; p.append(...h.childNodes); h.replaceWith(p); });
  d.body.querySelectorAll('.note-toc').forEach((x) => x.remove());
  box.replaceChildren(
    el('div', { class: 'se-ui se-head' },
      icon('clipboard-list'),
      el('span', { class: 'se-t' }, el('b', {}, s.title || 'Sin título'), snipPathText(s.folderId) ? el('small', {}, snipPathText(s.folderId)) : null),
      el('button', { class: 'se-btn se-copy', type: 'button', title: 'Copiar (rellenas los campos si los hay)', onclick: (e) => { e.preventDefault(); copySnippet(id, { btn: e.currentTarget }); } }, icon('copy'), el('span', {}, 'Copiar')),
      el('button', { class: 'se-btn', type: 'button', title: 'Abrir el prerredactado para editarlo', 'aria-label': 'Editar el prerredactado', onclick: (e) => { e.preventDefault(); saveSoon.flush(); openSnippet(id, { push: true }); } }, icon('pencil')),
      quit),
    el('div', { class: 'se-body' }, ...d.body.childNodes));
}
/** Carpetas de Prerredactados por nombre (las que falten se crean): ['Tratamientos', 'Dermatología'] → id de la última */
function ensureSnipPath(names) {
  let parent = null;
  for (const nm of names) {
    const ex = childFolders(parent, store.snippetFolders).find((f) => normName(f.name) === normName(nm));
    if (ex) { parent = ex.id; continue; }
    const id = newId('snippetFolders'), now = Date.now();
    const data = { name: nm, parentId: parent, color: null, order: now, createdAt: now, updatedAt: now };
    store.snippetFolders.set(id, { id, ...data }); put('snippetFolders', id, data);
    parent = id;
  }
  return parent;
}
/** Editor de apuntes: lo seleccionado → prerredactado nuevo incrustado; sin selección → elegir uno que ya existe */
async function embedFromEditor(sel) {
  const n = store.notes.get(S.noteId);
  if (!n) return;
  if (!sel) {
    const items = allSnippets().slice().sort((a, b) => (a.title || '').localeCompare(b.title || '', 'es'))
      .map((x) => ({ id: x.id, label: x.title || 'Sin título', sub: snipPathText(x.folderId) || 'Sin carpeta' }));
    if (!items.length) { toast('Aún no hay prerredactados: selecciona el texto del apunte para crear uno'); return; }
    const id = await picker('Incrustar un prerredactado', items, { placeholder: 'Buscar prerredactado…' });
    if (id) { editor.insertEmbed(id); toast('Prerredactado incrustado', 'ok'); }
    return;
  }
  const notePath = (n.folderId ? folderPath(n.folderId) : []).map((f) => f.name);
  const path = embedFolderPath(notePath);
  let folderId; // undefined = la ruta propuesta (se crea si falta)
  const sec = sel.section && normName(sel.section) !== normName(n.title || '') ? ` · ${sel.section}` : '';
  const name = el('input', { type: 'text', value: `${n.title || 'Sin título'}${sec}`, maxlength: 200 });
  const where = el('b', {});
  const showWhere = () => { where.textContent = folderId !== undefined ? (snipPathText(folderId) || 'Prerredactados (sin carpeta)') : path.join(' › '); };
  showWhere();
  const change = el('button', { class: 'btn sm', type: 'button', onclick: async () => {
    const items = [{ id: '__root', label: 'Sin carpeta', depth: 0 }, ...flatFolders(null, store.snippetFolders).map((f) => ({ id: f.id, label: f.name, depth: f.depth }))];
    const v = await picker('¿En qué carpeta de Prerredactados?', items, { placeholder: 'Buscar carpeta…' });
    if (!v) return;
    folderId = v === '__root' ? null : v; showWhere();
  } }, 'Cambiar');
  const ok = await modal({ title: 'Convertir en prerredactado', cls: 'se-modal',
    body: [
      el('label', {}, 'Nombre', name),
      el('div', { class: 'se-where' }, icon('folder'), el('span', {}, 'Se guarda en ', where), change),
      el('div', { class: 'se-prev' }, sel.text.length > 500 ? `${sel.text.slice(0, 500)}…` : sel.text),
      el('p', { class: 'muted small' }, 'En el apunte queda una tarjeta con el texto y «Copiar». Hay una sola copia: si cambias el prerredactado, cambia también aquí.')],
    actions: [{ label: 'Cancelar' }, { label: 'Crear', primary: true, value: 'ok' }] });
  if (ok !== 'ok') return;
  const fid = folderId !== undefined ? folderId : ensureSnipPath(path);
  const id = newId('snippets'), now = Date.now();
  const data = { title: name.value.trim() || 'Sin título', body: sel.text, html: sel.html, bh: bodyHash(sel.text), category: '', folderId: fid, favorite: false, tags: [], order: now, uses: 0, lastUsedAt: null, createdAt: now, updatedAt: now };
  store.snippets.set(id, { id, ...data });
  put('snippets', id, data);
  editor.insertEmbed(id, { range: sel.range });
  toast(`Prerredactado creado en ${snipPathText(fid) || 'Prerredactados'}`, 'ok');
}
/** En un prerredactado: en qué apuntes está incrustado */
function renderSnipHosts(sn) {
  const box = $('#snip-hosts');
  if (!box) return;
  const hosts = sn ? embedHosts(sn.id) : [];
  box.classList.toggle('hidden', !hosts.length);
  if (hostOpen.id !== sn?.id) hostOpen.id = sn?.id, hostOpen.on = false; // v2.117.0: plegado al abrir
  const tog = el('button', { type: 'button', class: 'bl-fold muted small', 'aria-expanded': String(hostOpen.on), onclick: () => { hostOpen.on = !hostOpen.on; renderSnipHosts(sn); } },
    icon(hostOpen.on ? 'chevron-down' : 'chevron-right'), icon('link'), ` Aparece en · ${hosts.length}`);
  box.replaceChildren(...(!hosts.length ? [] : !hostOpen.on ? [tog] : [tog,
    ...hosts.map((h) => el('button', { class: 'bl-chip', type: 'button', onclick: () => openNote(h.id, { push: true, full: true }) }, icon(h.quick ? 'zap' : 'notebook-text'), el('span', {}, h.title || 'Sin título')))]));
}

function suggestSnipFolders() {
  return suggestNoteFolders({ areas: SNIP_AREAS, col: 'snippetFolders', map: () => store.snippetFolders, title: 'Carpetas sugeridas para prerredactados', temas: false, where: false,
    rules: el('ul', { class: 'nsf-rules small' },
      el('li', {}, el('b', {}, 'Por tipo de texto'), ': tratamientos, exploración, plantillas de visita, informes, trámites y consejos.'),
      el('li', {}, el('b', {}, 'Tratamientos'), ' por aparato, con los mismos nombres que las áreas de Apuntes: ahí caen solos los prerredactados que conviertes desde un apunte.'),
      el('li', {}, el('b', {}, 'Pediatría'), ' aparte. Lo que más usas, con ', el('b', {}, '⭐ Favoritos'), ' (no en una carpeta). Nombres: «Patología · variante» (Acné · Moderado).')) });
}

// ---------- Menú de nota ----------
function noteMenu(anchor) {
  const n = store.notes.get(S.noteId);
  if (!n) return;
  if (n.trashed) {
    menu(anchor, [
      { icon: 'undo-2', label: 'Restaurar', onClick: () => restoreNote(n.id) },
      { icon: 'x', label: 'Eliminar definitivamente', danger: true, onClick: () => deleteForever(n.id) }
    ]);
    return;
  }
  menu(anchor, [
    { icon: 'copy', label: 'Copiar apunte entero', onClick: () => copyOut(editor.allText()) },
    S.bodyReady ? { icon: 'list', label: editor.hasTocBlock() ? 'Quitar índice' : 'Añadir índice', onClick: toggleNoteToc } : null,
    S.reading ? { icon: 'pencil', label: 'Editar', onClick: () => setReading(false) } : { icon: 'book-open', label: 'Modo lectura', onClick: () => setReading(true) },
    '-',
    { icon: 'folder-input', label: 'Mover a carpeta…', onClick: () => moveNote(n.id) },
    // v2.18.0: hoja de ataque unida al apunte
    !n.quick && !attachedQuick(n) ? { icon: 'zap', label: 'Crear su hoja de ataque', onClick: () => newQuickFor(n) } : null,
    !n.quick && !attachedQuick(n) ? { icon: 'link', label: 'Unir una hoja de ataque…', onClick: () => pickQuickFor(n) } : null,
    !n.quick && attachedQuick(n) ? { icon: 'unlink', label: 'Separar su hoja de ataque', onClick: () => detachQuick(attachedQuick(n)) } : null,
    n.quick && !quickHost(n) ? { icon: 'link', label: 'Unir a un apunte…', onClick: () => pickHostFor(n) } : null,
    n.quick && quickHost(n) ? { icon: 'unlink', label: `Separar de «${quickHost(n).title || 'Sin título'}»`, onClick: () => detachQuick(n) } : null,
    { icon: 'zap', label: n.quick ? 'Pasar a apunte normal' : 'Convertir en hoja de ataque', onClick: () => { patch('notes', n.id, { quick: !n.quick, ...(n.quick ? { quickOf: null } : {}), updatedAt: Date.now() }); renderNoteChrome(); renderList(); renderSidebar(); } },
    { icon: 'copy-plus', label: 'Duplicar', onClick: () => duplicateNote(n.id) },
    { icon: 'file-down', label: 'Ver como PDF', onClick: () => openQuickPdf([n]) },
    !n.quick && attachedQuick(n) ? { icon: 'file-down', label: 'PDF de su hoja de ataque', onClick: () => openQuickPdf([attachedQuick(n)]) } : null,
    { icon: 'printer', label: 'Imprimir / guardar PDF', onClick: () => { saveSoon.flush(); window.print(); } },
    '-',
    { icon: 'trash-2', label: 'Mover a la papelera', danger: true, onClick: () => trashNote(n.id) }
  ]);
}

/** Añade contenido al final de una nota (desde el chat): {html, text, refs}. El contenido actual se descarga si hace falta. */
async function appendToNote(id, add) {
  const n = store.notes.get(id);
  if (!n || n.trashed) throw new Error('El apunte no existe');
  if (S.noteId === id) saveSoon.flush();
  const b = await loadBody(id);
  const html = `${b.html || ''}${add.html || ''}`;
  const text = `${b.text || ''}${b.text && add.text ? '\n' : ''}${add.text || ''}`.slice(0, 30000);
  writeNote(id, { updatedAt: Date.now() }, { html, text, refs: [...(b.refs || []), ...(add.refs || [])] });
}

async function moveNote(id) {
  const n = store.notes.get(id);
  if (!n || n.trashed) return;
  const items = [{ id: '__root', label: '— Sin carpeta —' }, { id: '__new', label: '＋ Nueva carpeta…' },
    ...flatFolders().map((f) => ({ id: f.id, label: f.name, depth: f.depth }))];
  let target = await picker('Mover apunte a…', items, { placeholder: 'Buscar carpeta…' });
  if (!target) return;
  if (target === '__new') { target = await newFolder(null); if (!target) return; }
  patch('notes', id, { folderId: target === '__root' ? null : target, updatedAt: Date.now() });
  toast('Apunte movido', 'ok');
}

async function duplicateNote(id) {
  saveSoon.flush();
  const n = store.notes.get(id);
  if (!n) return;
  let b;
  try { b = await loadBody(id); } catch { toast('Sin conexión: no se puede duplicar este apunte ahora', 'error'); return; }
  const nid = newId('notes');
  const now = Date.now();
  const data = { title: `${n.title || 'Sin título'} (copia)`, folderId: n.folderId || null, tags: [...(n.tags || [])], pinned: false,
    trashed: false, trashedAt: null, createdAt: now, updatedAt: now };
  writeNote(nid, data, { html: b.html, text: b.text, refs: b.refs });
  openNote(nid, { push: true });
}

function trashNote(id) {
  saveSoon.flush();
  patch('notes', id, { trashed: true, trashedAt: Date.now() });
  toast('Apunte movido a la papelera', 'ok');
  if (S.noteId === id) closeEditor();
}

function restoreNote(id) {
  const n = store.notes.get(id);
  const folderOk = !n.folderId || store.folders.has(n.folderId);
  patch('notes', id, { trashed: false, trashedAt: null, folderId: folderOk ? n.folderId : null });
  toast('Apunte restaurado', 'ok');
}

/** Archivos usados por una nota (imágenes del texto + adjuntos de la bibliografía) */
function noteFileIds(n) {
  if (Array.isArray(n.files) && !isLegacy(n)) return new Set(n.files); // campo ligero (no hace falta el contenido)
  const ids = new Set();
  for (const m of (n.html || '').matchAll(/data-file="([^"]+)"/g)) ids.add(m[1]);
  for (const r of n.refs || []) if (r.fileId) ids.add(r.fileId);
  return ids;
}
const refsCountOf = (n) => n.refsCount ?? (n.refs || []).length;
/** Para borrar archivos hay que saber con seguridad qué usa cada nota, cada prerredactado y cada fármaco */
const filesKnown = () => !!store.loaded.snippets && !!store.loaded.drugs && ['protocols', 'consents', 'library', 'patientInfo', 'places'].every((c) => !!store.loaded[c]) && [...store.notes.values()].every((n) => isLegacy(n) || Array.isArray(n.files));
/** Archivos en uso por notas (papelera incluida), prerredactados, fármacos (papelera incluida) y mensajes del chat cargados, salvo el indicado */
function allReferencedFiles(exceptNoteId, exceptSnippetId = null, exceptDrugId = null, { chat = true } = {}) {
  const ids = chat ? chatFileIds() : new Set();
  for (const n of store.notes.values()) if (n.id !== exceptNoteId) noteFileIds(n).forEach((f) => ids.add(f));
  for (const s of store.snippets.values()) if (s.id !== exceptSnippetId) snippetFileIds(s).forEach((f) => ids.add(f));
  for (const d of store.drugs.values()) if (d.id !== exceptDrugId) [...(d.files || []), ...resFileIds(d.resources), ...(d.tables || []).map((t) => t?.fileId)].filter(Boolean).forEach((f) => ids.add(f)); // + tablas por peso (v1.33.0)
  for (const f of store.drugFolders.values()) resFileIds(f.resources).forEach((x) => ids.add(x)); // PDF de «Enlaces y bibliografía» de las carpetas
  piFileIds().forEach((x) => ids.add(x)); // v1.80.0: imágenes de las hojas de Info paciente
  docFileIds().forEach((x) => ids.add(x)); // v1.79.0: PDF de protocolos, consentimientos y Biblioteca
  placeFileIds([...store.places.values()]).forEach((x) => ids.add(x)); // v1.91.0: PDF de las listas de Teléfonos
  return ids;
}
/** Borra los archivos indicados si ya no los usa nada (p. ej. PDF quitados de «Enlaces y bibliografía») */
function dropUnusedFiles(fileIds) {
  if (!fileIds?.length || !filesKnown()) return;
  const used = allReferencedFiles(null);
  for (const f of new Set(fileIds)) if (!used.has(f)) deleteFile(f);
}

/** Al eliminar un fármaco: borra las imágenes de «Mis notas» si ninguna otra nota, prerredactado o fármaco las usa */
function purgeDrugFiles(id) {
  const d = store.drugs.get(id);
  if (!d || !filesKnown()) return;
  const mine = new Set([...(d.files || []), ...resFileIds(d.resources), ...(d.tables || []).map((t) => t?.fileId).filter(Boolean)]);
  for (const f of store.files.values()) if (f.drugId === id) mine.add(f.id);
  const others = allReferencedFiles(null, null, id);
  for (const f of mine) if (!others.has(f) && store.files.has(f)) deleteFile(f);
}

/** Al eliminar un prerredactado: borra sus imágenes si ninguna nota ni otro prerredactado las usa */
function purgeSnippetFiles(id) {
  const s = store.snippets.get(id);
  if (!s || !filesKnown()) return;
  const mine = snippetFileIds(s);
  for (const f of store.files.values()) if (f.snippetId === id) mine.add(f.id);
  const others = allReferencedFiles(null, id);
  for (const f of mine) if (!others.has(f) && store.files.has(f)) deleteFile(f);
}

function purgeNote(id) {
  const n = store.notes.get(id);
  if (!n) return;
  const others = allReferencedFiles(id);
  const mine = noteFileIds(n);
  for (const f of store.files.values()) if (f.noteId === id) mine.add(f.id);
  if (filesKnown()) for (const f of mine) if (!others.has(f)) deleteFile(f);
  deleteNoteDocs(id); // nota + contenido
}

async function deleteForever(id) {
  if (!await confirm('Eliminar definitivamente', 'El apunte y sus imágenes y PDFs se borrarán para siempre. No se puede deshacer.', { okLabel: 'Eliminar', danger: true })) return;
  purgeNote(id);
  if (S.noteId === id) closeEditor();
}

async function emptyTrash() {
  const trashed = [...store.notes.values()].filter((n) => n.trashed);
  if (!trashed.length) return;
  if (!await confirm('Vaciar papelera', `Se borrarán para siempre ${trashed.length} apunte(s) con sus archivos. No se puede deshacer.`, { okLabel: 'Vaciar', danger: true })) return;
  trashed.forEach((n) => purgeNote(n.id));
  if (S.noteId && trashed.some((n) => n.id === S.noteId)) closeEditor();
  toast('Papelera vacía', 'ok');
}

// ====================== Imágenes y adjuntos ======================
/** owner: { noteId } (por defecto, la nota abierta) o { snippetId } (prerredactado) */
async function uploadImages(files, owner = { noteId: S.noteId }) {
  const out = [];
  for (const f of files) {
    if (!f.type.startsWith('image/')) continue;
    const blob = await compressImage(f);
    const id = await saveFile(blob, { ...owner, name: f.name || 'imagen', kind: 'image' });
    out.push({ id, url: await fileUrl(id) });
  }
  if (!out.length) throw new Error('No se encontraron imágenes');
  return out;
}

// ---------- Bibliografía ----------
/** Bibliografía de la nota abierta (está en su contenido) */
const curRefs = () => bodyOf(S.noteId)?.refs || [];
function renderRefs() {
  const n = store.notes.get(S.noteId);
  if (!n) return;
  const refs = S.bodyReady || bodyOf(n.id) ? curRefs() : [];
  $('#btn-add-ref').disabled = !S.bodyReady;
  $('#ref-empty').classList.toggle('hidden', refs.length > 0);
  $('#ref-list').replaceChildren(...refs.map((r) => {
    const fileMeta = r.fileId ? store.files.get(r.fileId) : null;
    return el('li', {},
      el('div', { class: 'ref-row' },
        el('div', { class: 'ref-main' },
          el('div', { class: 'ref-cite' }, r.cite || r.fileName || r.url || 'Referencia'),
          el('div', { class: 'ref-links' },
            r.url ? el('a', { class: 'ref-chip', href: r.url, target: '_blank', rel: 'noopener noreferrer' }, icon('link'), ` ${prettyUrl(r.url)}`) : null,
            r.fileId ? el('button', {
              class: 'ref-chip', type: 'button',
              onclick: () => openViewer({ fileId: r.fileId, name: r.fileName, kind: 'file', mime: fileMeta?.mime })
            }, icon('file-text'), ` ${r.fileName || 'archivo'}${r.fileSize ? ` · ${formatBytes(r.fileSize)}` : ''}${fileMeta ? '' : ' (subiendo…)'}`) : null)),
        el('button', { class: 'more', type: 'button', 'aria-label': 'Opciones', onclick: (e) => refMenu(e.currentTarget, r) }, icon('ellipsis'))));
  }));
}

function prettyUrl(u) {
  try { const x = new URL(u); return (x.hostname + x.pathname).replace(/\/$/, '').slice(0, 60); } catch { return u.slice(0, 60); }
}

function refMenu(anchor, r) {
  const n = store.notes.get(S.noteId);
  if (!n || n.trashed || !S.bodyReady) return;
  const refs = curRefs();
  const i = refs.findIndex((x) => x.id === r.id);
  menu(anchor, [
    { icon: 'pencil', label: 'Editar', onClick: () => editRef(r) },
    i > 0 ? { icon: 'arrow-up', label: 'Subir', onClick: () => moveRef(i, -1) } : null,
    i < refs.length - 1 ? { icon: 'arrow-down', label: 'Bajar', onClick: () => moveRef(i, 1) } : null,
    '-',
    { icon: 'trash-2', label: 'Quitar referencia', danger: true, onClick: async () => {
      if (!await confirm('Quitar referencia', r.fileId ? 'Se quitará la referencia y su archivo adjunto.' : '¿Quitar esta referencia?', { okLabel: 'Quitar', danger: true })) return;
      setRefs(curRefs().filter((x) => x.id !== r.id));
      if (r.fileId && filesKnown() && !allReferencedFiles(n.id).has(r.fileId) && !noteFileIds(n).has(r.fileId)) deleteFile(r.fileId);
    } }
  ].filter(Boolean));
}

function moveRef(i, d) {
  const refs = [...curRefs()];
  [refs[i], refs[i + d]] = [refs[i + d], refs[i]];
  setRefs(refs);
}

/** Cambia la bibliografía de la nota abierta: se guarda con su contenido (y el recuento en la nota ligera) */
function setRefs(refs) {
  const n = store.notes.get(S.noteId);
  if (!n || !S.bodyReady) return;
  saveSoon.flush(); // primero lo que estés escribiendo
  const b = bodyOf(n.id) || { html: S.loadedHtml || '', text: '' };
  writeNote(n.id, { updatedAt: Date.now() }, { html: b.html, text: b.text, refs });
  renderRefs();
  renderNoteChrome();
}

let pendingRefFile = null;

async function editRef(existing) {
  const n = store.notes.get(S.noteId);
  if (!n || n.trashed || !S.bodyReady) return;
  const cite = el('textarea', { rows: 3, placeholder: 'Ej.: Byrne RA et al. 2023 ESC Guidelines for the management of acute coronary syndromes. Eur Heart J. 2023;44:3720-3826.' });
  cite.value = existing?.cite || '';
  const url = el('input', { type: 'url', placeholder: 'https://…  o  DOI 10.xxxx/…', value: existing?.url || '' });
  let file = null;
  const fileLabel = el('span', { class: 'muted small' }, existing?.fileName ? `Actual: ${existing.fileName}` : 'Ningún archivo');
  const pickBtn = el('button', { type: 'button', class: 'btn sm', onclick: () => {
    pendingRefFile = (f) => {
      if (f.size > LIMITS.maxFileBytes) { toast(`Máximo ${formatBytes(LIMITS.maxFileBytes)} por archivo`, 'error'); return; }
      file = f;
      fileLabel.textContent = `${f.name} · ${formatBytes(f.size)}`;
      if (!cite.value.trim()) cite.value = f.name.replace(/\.[^.]+$/, '');
    };
    $('#file-pdf').click();
  } }, '📎 Elegir PDF o archivo');
  const ok = await modal({
    title: existing ? 'Editar referencia' : 'Nueva referencia',
    body: [
      el('label', {}, 'Cita', cite),
      el('label', {}, 'Enlace o DOI (opcional)', url),
      el('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' } }, pickBtn, fileLabel),
      el('p', { class: 'muted small' }, `Espacio usado: ${formatBytes(usageBytes())} de 1 GB.`)
    ],
    actions: [{ label: 'Cancelar' }, { label: 'Guardar', primary: true, value: true, onClick: () => {
      if (!cite.value.trim() && !url.value.trim() && !file && !existing?.fileId) { toast('Escribe una cita, un enlace o adjunta un archivo', 'error'); return false; }
      return true;
    } }]
  });
  pendingRefFile = null;
  if (!ok) return;
  let href = url.value.trim();
  if (/^10\.\d{4,}\//.test(href)) href = `https://doi.org/${href}`;
  else if (href && !/^https?:/i.test(href)) href = `https://${href}`;
  const r = { ...(existing || { id: newId('notes') }), cite: cite.value.trim(), url: href || null };
  if (file) {
    try {
      const oldFile = existing?.fileId;
      r.fileId = await saveFile(file, { noteId: n.id, name: file.name, kind: 'file' });
      r.fileName = file.name; r.fileSize = file.size;
      if (oldFile && filesKnown() && !allReferencedFiles(n.id).has(oldFile) && !(bodyOf(n.id)?.html || '').includes(`data-file="${oldFile}"`)) deleteFile(oldFile);
    } catch (e) { toast(e.message, 'error'); return; }
  }
  if (S.noteId !== n.id) return;
  const refs = [...curRefs()];
  const i = refs.findIndex((x) => x.id === r.id);
  if (i >= 0) refs[i] = r; else refs.push(r);
  setRefs(refs);
}

async function addAttachment(f) {
  const n = store.notes.get(S.noteId);
  if (!n || n.trashed || !S.bodyReady) return;
  try {
    const fileId = await saveFile(f, { noteId: n.id, name: f.name, kind: 'file' });
    if (S.noteId !== n.id) return;
    setRefs([...curRefs(), { id: newId('notes'), cite: f.name.replace(/\.[^.]+$/, ''), url: null, fileId, fileName: f.name, fileSize: f.size }]);
    toast('Archivo añadido a la bibliografía', 'ok');
  } catch (e) { toast(e.message, 'error'); }
}

// ---------- Visor ----------
async function openViewer({ fileId, src, name, kind, mime, full = false, print = false, gallery = null }) {
  let url = src;
  try {
    if (!url) { toast('Abriendo…'); url = await fileUrl(fileId); }
  } catch (e) { toast(e.message, 'error'); return; }
  const meta = fileId ? store.files.get(fileId) : null;
  const type = mime || meta?.mime || '';
  const isImg = kind === 'image' || type.startsWith('image/');
  const isPdf = type === 'application/pdf';
  const fileName = name || meta?.name || 'archivo';
  let cur = { fileId, url };
  const openTab = () => { window.open(cur.url, '_blank'); return false; };
  const save = async () => {
    const blob = cur.fileId ? await fileBlob(cur.fileId) : await (await fetch(cur.url)).blob();
    download(cur.fileId ? (store.files.get(cur.fileId)?.name || fileName) : fileName, blob);
    return false;
  };
  if (isPdf) { openPdfViewer({ url, name: name || meta?.name || 'PDF', autoPrint: print }); return; }
  // v2.25.0: vídeos y audio con el reproductor del sistema
  if (/^(video|audio)\//.test(type)) { openNative(url, fileName); return; }
  // v2.19.0: imágenes en el visor propio (zoom, galería, compartir)
  if (isImg) {
    const items = gallery?.items?.length ? gallery.items : [{ fileId, src: url, name: fileName }];
    openImageViewer({ items, index: gallery?.index || 0, title: name || '' });
    return;
  }
  const imgEl = el('img', { src: url, alt: name || '' });
  const body = isImg ? el('div', { class: 'viewer-img' }, imgEl)
    : el('p', {}, 'Este tipo de archivo no se puede previsualizar. Descárgalo para abrirlo.');
  if (isImg) zoomable(body, imgEl);
  // v2.8.0: varias imágenes (las de la nota o el prerredactado): anterior / siguiente, pie de foto y n.º
  const items = isImg && gallery?.items?.length > 1 ? gallery.items : null;
  let idx = items ? Math.min(items.length - 1, gallery.index || 0) : 0;
  const cap = el('div', { class: 'viewer-cap' });
  const count = el('span', { class: 'viewer-n' });
  const show = async (i) => {
    idx = (i + items.length) % items.length;
    const it = items[idx];
    count.textContent = `${idx + 1} / ${items.length}`;
    cap.textContent = it.alt || '';
    cap.classList.toggle('hidden', !it.alt);
    let u = it.src;
    if (!u && it.fileId) { try { u = await fileUrl(it.fileId); } catch { /* */ } }
    cur = { fileId: it.fileId, url: u };
    imgEl.style.transform = ''; imgEl.src = u || '';
  };
  const wrap = items ? el('div', { class: 'viewer-gal' }, body,
    el('button', { class: 'viewer-nav prev', type: 'button', 'aria-label': 'Imagen anterior', onclick: () => show(idx - 1) }, icon('chevron-left')),
    el('button', { class: 'viewer-nav next', type: 'button', 'aria-label': 'Imagen siguiente', onclick: () => show(idx + 1) }, icon('chevron-right')),
    el('div', { class: 'viewer-foot' }, count, cap)) : isImg && gallery?.items?.[0]?.alt ? el('div', { class: 'viewer-gal' }, body, el('div', { class: 'viewer-foot' }, el('div', { class: 'viewer-cap' }, gallery.items[0].alt))) : body;
  const onKey = (e) => { if (!items || !wrap.isConnected) return; if (e.key === 'ArrowLeft') show(idx - 1); if (e.key === 'ArrowRight') show(idx + 1); };
  if (items) {
    document.addEventListener('keydown', onKey);
    // Deslizar a los lados (un dedo y sin zoom)
    let sx = null, sy = 0;
    body.addEventListener('touchstart', (e) => { sx = e.touches.length === 1 && +((imgEl.style.transform.match(/scale\(([\d.]+)\)/) || [0, 1])[1]) <= 1.01 ? e.touches[0].clientX : null; sy = e.touches[0].clientY; }, { passive: true });
    body.addEventListener('touchend', (e) => {
      if (sx === null) return;
      const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) show(idx + (dx < 0 ? 1 : -1));
      sx = null;
    });
    show(idx);
  }
  await modal({
    title: items ? 'Imágenes' : (name || meta?.name || 'Archivo'),
    wide: isImg,
    cls: isImg && (full || items) ? 'img-full' : '',
    body: wrap,
    actions: [
      { label: '↗ Abrir en pestaña', onClick: openTab },
      { label: '⬇ Descargar', onClick: save },
      { label: 'Cerrar', primary: true }
    ]
  });
  document.removeEventListener('keydown', onKey);
}

// ====================== Volver al estado inicial (v1.38.0) ======================
// Al abrir la app y al volver a ella tras un rato en segundo plano: Inicio, Vademécum adulto, sin filtros ni búsquedas,
// sin peso en la calculadora y sin nota/ficha abierta (se guarda antes). Si estás editando algo, se deja para la próxima vez.
// Preferencias de verdad (letra, lectura/edición, pantalla encendida, barra inferior, lista/cuadrícula, secciones plegadas,
// orden, panel lateral, carpetas desplegadas) no se tocan. Ajustes: drfolio.resume = '0' | '5' | '30' (minutos) | 'off'.
const RESUME_KEY = 'drfolio.resume';
const resumeSetting = () => { const v = localStorage.getItem(RESUME_KEY); return ['0', '5', '30', 'off'].includes(v) ? v : '5'; };
let hiddenAt = 0;
let resetPending = false;
/** ¿Hay algo a medio editar? (nota o prerredactado en edición, ficha en «Editar todo» o «Mis notas», un modal abierto, un mensaje del chat a medio escribir) */
function busyEditing() {
  const nEdit = !!S.noteId && !$('#editor-wrap').classList.contains('hidden') && !$('#editor-wrap').classList.contains('readonly');
  const sEdit = !!currentSnippet() && !isSnippetReading();
  const dEdit = !!currentDrug() && !isDrugReading();
  return nEdit || sEdit || dEdit || piEditing() || modalOpen() || chatDraft() || !!document.querySelector('.menu, .ctx-menu');
}
/** Lo que se olvida (memoria y localStorage de navegación). No toca la ruta. */
function clearTransient() {
  S.search = ''; S.searchAll = false; S.find = ''; S.findFilter = 'all'; S.findManual = false; S.drugBoth = false; S.contentSearch = false;
  const si = $('#search'), fi = $('#find-input');
  if (si) si.value = '';
  if (fi) fi.value = '';
  setTagFilter([]); DV_OPEN.clear();
  setDrugProfile('adult');
  resetDrugCalc();
  clearScales();
  clearKits();
  clearPatients();
  clearPhones();
  clearDocs('protocols');
  clearDocs('library');
  clearPatInfo();
  lockPatientIds(); // identificación de pacientes (solo en el dispositivo): se vuelve a pedir el PIN
}
/** Arranque: la ruta guardada en la dirección se cambia por Inicio */
function resetOnOpen() {
  let keep = false;
  try { keep = sessionStorage.getItem('drfolio.keepRoute') === '1'; sessionStorage.removeItem('drfolio.keepRoute'); } catch { /* nada */ }
  if (resumeSetting() === 'off' || keep || /[?&]share=1/.test(location.search)) return;
  clearTransient();
  if (location.hash && location.hash !== '#/inicio') history.replaceState(null, '', '#/inicio');
}
/** Al volver a la app (pestaña visible otra vez) */
function resumeCheck() {
  const set = resumeSetting();
  if (set === 'off' || !S.started || !store.uid) return;
  const away = hiddenAt ? Date.now() - hiddenAt : 0;
  hiddenAt = 0;
  if (!resetPending && (!away || away < Number(set) * 60000)) return;
  resetToStart();
}
function resetToStart() {
  if (busyEditing()) { resetPending = true; return false; } // se hará la próxima vez que vuelvas a la app
  resetPending = false;
  saveSoon.flush(); flushSnippet(); flushDrug();
  const wasPed = drugProfile() === 'ped';
  clearTransient();
  if (wasPed) onDrugProfile(false);
  closeDrawer();
  if (S.view.type !== 'home' || S.noteId || currentSnippet() || currentDrug()) goHome();
  else { renderSection(); renderSidebar(); renderList(); }
  return true;
}

// ====================== Ajustes ======================
function openSettings() {
  closeDrawer();
  const used = usageBytes();
  const pct = Math.min(100, (used / LIMITS.quotaBytes) * 100);
  const live = liveNotes().length;
  const publicMode = getMode() === 'public';
  const idleSel = el('select', { onchange: (e) => { localStorage.setItem('drfolio.idle', e.target.value); toast('Guardado', 'ok'); } },
    [5, 15, 30, 60].map((m) => el('option', { value: m, selected: String(m) === String(idleMinutes()) }, `${m} min`)));
  let closeSettings = null;
  modal({
    title: 'Ajustes',
    body: [
      el('div', { class: 'settings-row' }, el('span', {}, 'Cuenta'), el('b', {}, auth.currentUser?.email || '')),
      el('div', { class: 'settings-row' }, el('span', {}, 'Este dispositivo'),
        el('span', {}, publicMode ? '🟠 Ordenador público (sin copia offline)' : '🟢 De confianza (funciona sin conexión)')),
      publicMode ? el('div', { class: 'settings-row' }, el('span', {}, 'Cerrar sesión por inactividad'), idleSel) : null,
      el('div', { class: 'settings-row' }, el('span', {}, 'Abrir apuntes en', el('br'), el('span', { class: 'muted small' }, 'Solo en este dispositivo')),
        el('select', { onchange: (e) => { localStorage.setItem('drfolio.noteMode', e.target.value); toast('Guardado', 'ok'); } },
          el('option', { value: 'read', selected: openMode() === 'read' }, '📖 Lectura'),
          el('option', { value: 'edit', selected: openMode() === 'edit' }, '✏️ Edición'))),
      el('div', { class: 'settings-row' }, el('span', {}, 'Módulos', el('br'), el('span', { class: 'muted small' }, 'Orden en Inicio y cuáles se ven · solo en este dispositivo')),
        el('button', { class: 'btn sm', type: 'button', onclick: () => openModuleOrder() }, 'Ordenar…')),
      el('div', { class: 'settings-row' }, el('span', {}, 'Barra inferior del móvil', el('br'), el('span', { class: 'muted small' }, 'Sección fija entre Inicio y ＋ · solo en este dispositivo')),
        el('select', { onchange: (e) => { setTabFixed(e.target.value); toast('Guardado', 'ok'); } },
          tabChoices().map((m) => el('option', { value: m.id, selected: m.id === tabFixed() }, m.name)))),
      el('div', { class: 'settings-row' }, el('span', {}, 'Al volver a la app: empezar en Inicio', el('br'), el('span', { class: 'muted small' }, 'Y el Vademécum en adulto, sin filtros ni peso · nunca si estás editando · solo en este dispositivo')),
        el('select', { 'aria-label': 'Al volver a la app', onchange: (e) => { localStorage.setItem(RESUME_KEY, e.target.value); toast('Guardado', 'ok'); } },
          [['0', 'Siempre (al momento)'], ['5', 'Tras 5 min fuera'], ['30', 'Tras 30 min fuera'], ['off', 'No: seguir donde estaba']].map(([v, l]) => el('option', { value: v, selected: v === resumeSetting() }, l)))),
      el('div', { class: 'settings-row' }, el('span', {}, 'Chat: borrar los mensajes no fijados a los', el('br'), el('span', { class: 'muted small' }, 'En todos tus dispositivos · con sus archivos')),
        el('select', { onchange: (e) => { setTtl(Number(e.target.value)); localStorage.removeItem('drfolio.chatClean'); toast('Guardado', 'ok'); } },
          TTL_OPTIONS.map(([d, l]) => el('option', { value: d, selected: d === ttlDays() }, l)))),
      el('div', { class: 'settings-row' }, el('span', {}, 'Pantalla', el('br'), el('span', { class: 'muted small screen-info' }, screenInfo()))),
      el('div', { class: 'settings-row' }, el('span', {}, 'Índice automático en apuntes con títulos',
        el('br'), el('span', { class: 'muted small' }, 'Si no, añádelo cuando quieras: ⋯ → «Añadir índice»')),
        el('select', { onchange: (e) => { localStorage.setItem('drfolio.autoToc', e.target.value); if (S.noteId) renderToc(); toast('Guardado', 'ok'); } },
          el('option', { value: 'off', selected: !autoToc() }, 'No'),
          el('option', { value: 'on', selected: autoToc() }, 'Sí'))),
      el('div', { class: 'settings-row' }, el('span', {}, 'Detectar fármacos y escalas en apuntes',
        el('br'), el('span', { class: 'muted small' }, 'En lectura, los fármacos del Vademécum y las escalas se marcan y se pueden tocar · también en prerredactados')),
        el('select', { 'aria-label': 'Detectar fármacos en apuntes', onchange: (e) => { setDrugDetect(e.target.value === 'on'); editor.remarkDrugs(); snipEditor.remarkDrugs(); refreshDrugBacklinks(); toast('Guardado', 'ok'); } },
          el('option', { value: 'on', selected: drugDetectOn() }, 'Sí'),
          el('option', { value: 'off', selected: !drugDetectOn() }, 'No'))),
      el('div', { class: 'settings-row' }, el('span', {}, 'Pantalla encendida al leer un apunte',
        el('br'), el('span', { class: 'muted small' }, 'wakeLock' in navigator ? 'Solo en este dispositivo' : 'Este navegador no lo permite')),
        el('select', { disabled: !('wakeLock' in navigator), onchange: (e) => { localStorage.setItem('drfolio.wakeLock', e.target.value); updateWakeLock(); toast('Guardado', 'ok'); } },
          el('option', { value: 'on', selected: wakeLockWanted() }, 'Sí'),
          el('option', { value: 'off', selected: !wakeLockWanted() }, 'No'))),
      el('div', {},
        el('div', { class: 'settings-row', style: { borderBottom: 0 } }, el('span', {}, 'Espacio usado'),
          el('span', {}, el('b', {}, `${formatBytes(used)} de 1 GB`), ` (${pct < 1 ? pct.toFixed(1) : Math.round(pct)} %) · ${formatBytes(Math.max(0, LIMITS.quotaBytes - used))} libres`)),
        el('div', { class: `meter ${pct >= 90 ? 'bad' : pct >= 75 ? 'warn' : ''}` }, el('div', { style: { width: `${Math.max(pct, 0.5).toFixed(1)}%` } })),
        // v2.6.0: en qué se va el espacio
        (() => { const u = usageParts(); const rows = [['PDF de documentos (protocolos, consentimientos, hojas, biblioteca, teléfonos)', u.docs], ['Imágenes y archivos de apuntes y prerredactados', u.notes], ['Imágenes y PDF del Vademécum', u.drugs], ['Archivos del chat', u.chat], ['Otros archivos', u.other], ['Texto (apuntes, fármacos, listas…)', u.text]].filter(([, b]) => b > 0);
          return el('div', { class: 'usage-parts' }, ...rows.map(([l, b]) => el('div', { class: 'usage-row' }, el('span', {}, l), el('span', { class: 'muted' }, formatBytes(b)))),
            el('p', { class: 'muted small' }, `${live} apuntes · ${store.snippets.size} prerredactados · ${liveDrugs().length} fármacos · ${store.files.size} archivos. Para guías y libros grandes, mejor un enlace a Drive: no ocupa espacio aquí.`)); })()),
      el('div', { class: 'settings-row' }, el('span', {}, 'Copia de seguridad',
        publicMode ? [el('br'), el('span', { class: 'muted small' }, backupPublicReason)] : null),
        publicMode ? el('span', { class: 'muted' }, '🔒 No disponible')
          : el('button', { class: 'btn sm', type: 'button', onclick: () => { closeSettings?.(); openBackup(); } }, 'Exportar / Restaurar…')),
      el('div', { class: 'settings-row' }, el('span', {}, 'Archivos sin usar'),
        el('button', { class: 'btn sm', type: 'button', onclick: cleanOrphans }, 'Limpiar')),
      el('div', { class: 'settings-row' }, el('span', {}, 'Actualizaciones', el('br'), el('span', { class: 'muted small' }, 'Se comprueban solas al abrir la app')),
        el('button', { class: 'btn sm', type: 'button', onclick: async (e) => {
          const b = e.currentTarget; b.disabled = true; b.textContent = 'Buscando…';
          const r = await checkForUpdate({ manual: true });
          b.disabled = false; b.textContent = 'Buscar actualización';
          if (r === 'same') toast(`Tienes la última versión (v${APP_VERSION})`, 'ok');
          else if (r === 'offline') toast('Sin conexión: no se puede comprobar', 'error');
          else if (r) { closeSettings?.(); toast(`Hay una versión nueva (v${r}): pulsa «Actualizar» arriba`, 'ok', 4000); }
        } }, 'Buscar actualización')),
      el('div', { class: 'settings-row' }, el('span', { class: 'muted small' }, `Dr.Folio v${APP_VERSION}`),
        el('button', { class: 'btn sm primary danger', type: 'button', onclick: () => doLogout() }, 'Cerrar sesión'))
    ],
    actions: [{ label: 'Cerrar', primary: true }],
    onOpen: (_, c) => { closeSettings = c; }
  });
}

async function cleanOrphans() {
  if (!filesKnown()) { toast('Espera a que termine la actualización de los apuntes y vuelve a intentarlo', 'error', 4500); return; }
  const used = allReferencedFiles(null);
  // Archivos del chat: se comprueba en el servidor que su mensaje sigue existiendo (también los no cargados)
  try { (await chatFilesInUse()).forEach((f) => used.add(f)); } catch {
    toast('Necesitas conexión para comprobar los archivos del chat', 'error', 4500); return;
  }
  const old = Date.now() - 10 * 60 * 1000;
  const orphans = [...store.files.values()].filter((f) => !used.has(f.id) && (f.createdAt || 0) < old);
  if (!orphans.length) { toast('No hay archivos sin usar', 'ok'); return; }
  const size = orphans.reduce((s, f) => s + (f.size || 0), 0);
  if (!await confirm('Limpiar archivos', `Hay ${orphans.length} archivo(s) que ya no usa ningún apunte, prerredactado, fármaco ni mensaje del chat (${formatBytes(size)}). ¿Borrarlos?`, { okLabel: 'Borrar', danger: true })) return;
  orphans.forEach((f) => deleteFile(f.id));
  toast('Archivos borrados', 'ok');
}

async function doLogout(reason) {
  if (S.loggingOut) return;
  S.loggingOut = true;
  saveSoon.flush();
  flushSnippet();
  flushDrug();
  stopSync();
  stopChat();
  revokeAll();
  clearDrugBodies();
  await clearBodies(); // copia local del contenido de las notas
  await offline.clearOffline(); // PDF de la Biblioteca guardados en el dispositivo
  lockPatientIds(); // la identificación de pacientes (cifrada) se queda en el dispositivo, bloqueada
  await logout();
  if (reason) sessionStorage.setItem('drfolio.logoutReason', reason);
  location.replace(location.pathname);
}

// ---------- Inactividad (ordenador público) ----------
function idleMinutes() { return parseInt(localStorage.getItem('drfolio.idle') || '15', 10); }
function startInactivityWatch() {
  let last = Date.now();
  const bump = () => { last = Date.now(); };
  ['pointerdown', 'keydown', 'scroll', 'touchstart'].forEach((ev) => document.addEventListener(ev, bump, { passive: true, capture: true }));
  setInterval(() => {
    if (Date.now() - last > idleMinutes() * 60000) doLogout('Sesión cerrada por inactividad.');
  }, 20000);
}

// Para depurar desde la consola
window.drfolio = { store, S, version: APP_VERSION, escapeHtml };
