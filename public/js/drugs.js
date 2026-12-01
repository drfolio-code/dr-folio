// Vademécum personal (v1.18.0): fichas de fármacos propias (no conectadas a ninguna fuente externa).
// Cada ficha = un principio activo con nombres comerciales, presentaciones, pautas (con su línea para el informe,
// que se copia de un toque) y «Mis notas» con el MISMO editor de las notas (lectura / edición).
// Datos y reglas: ver drugbody.js. Carpetas: el mismo explorador de Notas (TREES.drugs en app.js).
import { writeBatch } from '../vendor/libs.js';
import { db } from './db.js';
import { store, put, patch, newId, folderPath, childFolders, flatFolders, commitBatch, ref, liveNotes } from './store.js';
import { el, $, debounce, norm, shortDate, longDate, download } from './util.js';
import { toast, modal, confirm, menu, picker } from './ui.js';
import { icon } from './icons.js';
import { fitTitle } from './viewport.js';
import { copyText } from './snippets.js';
import { textToHtml } from './snipbody.js';
import { sanitize } from './editor.js';
import { addQuota, budget, buildBackup } from './backup.js';
import {
  REG_FIELDS, genLine, lineOf, regSummary, drugMatches, byName, liveDrugs, drugKey, drugByName,
  drugBodyOf, loadDrugBody, writeDrug, deleteDrugDocs, parseDrugImport, mergeList, regKey, hasDetail, EXTRA_LISTS, presBrandsOf,
  baseKey, drugByBase, withForm, duplicateGroups, mergeGroupLight, mergePres, presByGroup,
  DEFAULT_TAGS, scopeTagId, profOf, scopesToTags, tagIdsByName, drugProfile, setDrugProfile, profileView, tablesOf, presGroup, presSubgroups, presSplit, presInfoOf, presAmount
} from './drugbody.js';
import {
  SCOPES, scopeName, FLUIDS, REG_TYPES, regType, typeSlug, parseChuletario, CHULETARIO_SOURCE
} from './chuletario.js';
import {
  RES_KINDS, kindIcon, cleanUrl, domainOf, guessKind, normResource, mergeResources, fixRegIds, folderResources, byKind, resLine, isPdfRes, resFileIds
} from './drugres.js';
import { saveFile } from './files.js';
import { initDrugEdit, editHead, editTags, editPres, editReg, editRegs, editList, editRes, editTables, saveFields } from './drugedit.js';
import { fileUrl } from './files.js';
import { tagOk, tagsOf, tagChip, setProfileFn } from './drugtags.js';
import {
  parseNum, hasPerKg, fmt, validKg, CALC_UNITS, CALC_PER, CALC_FREQS, normCalc, calcFromReg, calcOf, needsKg, presOptions, pickAmount,
  doseCalc, doseMain, calcLine, regCalcLine, calcDesc, calcListOf, tableOnly, rankPres, defaultLevel, doseShort, COMMON_FREQS, bracketTxt, routeOf, bracketFor, calcText, calcAmountText, calcFreqText, structuredCalc
} from './drugped.js';
import { formatBytes } from './util.js';
import { isPresUpdate, runPresUpdate } from './drugpresup.js';

const str = (x) => (x == null ? '' : String(x));
let ctx = null;          // ayudas de app.js
let editor = null;       // editor de «Mis notas» (createEditor, el mismo de las notas)
let curId = null;        // ficha abierta
let reading = false;     // modo lectura (como las notas)
let bodyReady = false;   // «Mis notas» cargada (si no, no se edita ni se guarda)
let dirtyLight = false;  // nombre, marcas, presentaciones o pautas sin guardar
let dirtyBody = false;   // «Mis notas» sin guardar
let loadedHtml = '';
let notesEdit = false;   // v1.29.0: solo «Mis notas» en edición (el resto de la ficha sigue en lectura)
let form = null;         // copia editable de la ficha abierta { brands, pres: [{p, b}], regimens, fluids, scopes, source }
const LISTS = ['observations', 'contraindications', 'compat'];
const formOf = (d) => ({
  brands: [...(d.brands || [])], regimens: clone(d.regimens || []), fluids: [...(d.fluids || [])], scopes: [...(d.scopes || [])],
  source: { text: d.source?.text || '', url: d.source?.url || '' },
  pres: (d.presentations || []).map((p) => ({ p, b: [...presBrandsOf(d, p)] })),
  resources: clone(d.resources || [])
});
const isRd = () => $('#drug-wrap').classList.contains('reading');
const listBox = (k) => document.querySelector(`#drug-wrap textarea.dlist-edit[data-list="${k}"]`);
const listVals = (k) => listBox(k).value.split('\n').map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean);
function fillLists(d) { for (const k of LISTS) listBox(k).value = (d[k] || []).join('\n'); }

// v1.32.0: solo las carpetas del perfil activo (adulto / pediátrico); get/has/set van a todas
const DF = () => profileView(store.drugFolders);
let kg = 0;              // v1.39.0: peso del paciente: el mismo en todas las fichas (no se guarda; se olvida al volver al inicio)
let calcSel = {};        // asistente: { key, freq, level, pres } de la ficha abierta (no se guarda; se olvida al abrir otra)
let calcOpen = false;    // v1.39.0: asistente desplegado (cerrado por defecto; se cierra al abrir otra ficha)
/** v1.38.0: olvida peso y elecciones de la calculadora (al volver a la app) */
export function resetDrugCalc() { kg = 0; calcSel = {}; calcOpen = false; }
const isPed = (d) => profOf(d) === 'ped';
const profExtra = () => (drugProfile() === 'ped' ? { profile: 'ped' } : {});
export const currentDrug = () => curId;
export const isDrugReading = () => !!curId && ((reading && !notesEdit) || !!store.drugs.get(curId)?.trashed);
export const drugPathText = (folderId) => (folderId ? folderPath(folderId, DF()).map((f) => f.name).join(' › ') : '');
const regId = () => Math.random().toString(36).slice(2, 10);
const clone = (x) => JSON.parse(JSON.stringify(x ?? null));
const ROUTES = ['VO', 'IV', 'IM', 'SC', 'SL', 'VR', 'Inhalada', 'Nebulizada', 'Tópica', 'Intranasal', 'Oftálmica', 'Ótica', 'Transdérmica'];
const FREQS = ['dosis única', 'cada 4 h', 'cada 6 h', 'cada 8 h', 'cada 12 h', 'cada 24 h', 'si dolor', 'si fiebre', 'en desayuno', 'en cena', 'en perfusión continua'];

// ====================== Lista: tarjetas, vistas y orden ======================
/** Fármacos de una vista fija: daz (A-Z) | dfav | drecent | dreview | dtrash */
export function drugsForView(type) {
  if (type === 'dtrash') return [...store.drugs.values()].filter((d) => d.trashed && profOf(d) === drugProfile()).sort((a, b) => (b.trashedAt || 0) - (a.trashedAt || 0));
  const live = liveDrugs().filter(tagOk);
  if (type === 'dfav') return live.filter((d) => d.favorite).sort(byName);
  if (type === 'drecent') return live.filter((d) => d.lastViewedAt).sort((a, b) => (b.lastViewedAt || 0) - (a.lastViewedAt || 0)).slice(0, 50);
  if (type === 'dreview') return live.filter((d) => d.reviewed === false).sort(byName);
  return live.sort(byName);
}

// Filtro por ámbito (v1.22.0): '' = todos | 'ap' | 'urg' | 'mont' (por dispositivo). Las fichas sin ámbito solo salen en «Todos».
// v1.31.0: el filtro por ámbito pasa a ser el de etiquetas (drugtags.js: tagFilter/tagOk)
export const scopeOk = (d) => tagOk(d);

function markText(text, search) {
  const q = norm((search || '').trim()).split(/\s+/).filter(Boolean)[0];
  const i = q ? norm(text).indexOf(q) : -1;
  if (i < 0) return text;
  const frag = document.createDocumentFragment();
  frag.append(text.slice(0, i), el('mark', {}, text.slice(i, i + q.length)), text.slice(i + q.length));
  return frag;
}

/** Tarjeta de un fármaco: tocar = abrir · ☆ = favorito · 📋 = copiar (si tiene una sola pauta) */
export function drugCard(d, { search = '', showPath = false, onLongPress = null, onOpen = null } = {}) {
  const regs = d.regimens || [];
  const path = showPath ? drugPathText(d.folderId) : '';
  const brands = (d.brands || []).join(' · ');
  const open = () => (onOpen ? onOpen(d.id) : openDrug(d.id, { push: true }));
  const card = el('div', {
    class: `note-card snip-card drug-card ${d.id === curId ? 'active' : ''}`, role: 'button', tabindex: '0',
    onclick: (e) => { if (e.target.closest('.snip-quick') || (onLongPress && onLongPress(card))) return; open(); },
    onkeydown: (e) => { if (e.key === 'Enter' && e.target === e.currentTarget) open(); }
  },
    el('div', { class: 'snip-card-main' },
      el('div', { class: 't' }, el('span', {}, markText(d.name || 'Sin nombre', search)),
        profOf(d) !== drugProfile() || (showPath && isPed(d) && search) ? el('span', { class: 'prof-badge' }, isPed(d) ? 'Pediátrico' : 'Adulto') : null,
        d.reviewed === false ? el('span', { class: 'rev-badge', title: 'Pendiente de revisar' }, '⚠ Revisar') : null),
      el('div', { class: 's' }, brands ? markText(brands, search) : regs.length ? `${regs[0].indication || ''} ${regSummary(regs[0])}`.trim() : el('span', { class: 'muted' }, 'Ficha vacía')),
      el('div', { class: 'm' },
        path ? el('span', { class: 'snip-path' }, icon('folder'), ` ${path}`) : null,
        el('span', {}, regs.length ? `${regs.length} pauta${regs.length > 1 ? 's' : ''}` : 'Sin pautas'),
        d.trashed ? el('span', {}, `· en la papelera ${shortDate(d.trashedAt)}`) : d.lastViewedAt ? el('span', {}, `· consultado ${shortDate(d.lastViewedAt)}`) : null)),
    d.trashed ? null : el('div', { class: 'snip-btns' },
      el('button', {
        class: `icon-btn snip-quick snip-star ${d.favorite ? 'on' : ''}`, type: 'button',
        title: d.favorite ? 'Quitar de favoritos' : 'Añadir a favoritos', 'aria-label': d.favorite ? 'Quitar de favoritos' : 'Añadir a favoritos',
        onclick: () => toggleFavorite(d.id)
      }, icon('star')),
      regs.length === 1 ? el('button', {
        class: 'icon-btn snip-quick', type: 'button', title: `Copiar: ${lineOf(d.name, regs[0])}`, 'aria-label': `Copiar la pauta de ${d.name || ''}`,
        onclick: (e) => copyLine(lineOf(d.name, regs[0]), e.currentTarget)
      }, icon('copy')) : null));
  return card;
}

export function toggleFavorite(id) {
  const d = store.drugs.get(id);
  if (!d) return;
  d.favorite = !d.favorite; // reflejo inmediato
  patch('drugs', id, { favorite: d.favorite });
  toast(d.favorite ? 'Añadido a favoritos ⭐' : 'Quitado de favoritos', 'ok');
  if (curId === id) renderChrome();
  ctx.renderList(); ctx.renderSidebar();
}

export function moveDrugTo(id, folderId) {
  const d = store.drugs.get(id);
  if (!d || d.trashed || (d.folderId || null) === (folderId || null)) return;
  d.folderId = folderId || null;
  patch('drugs', id, { folderId: folderId || null, updatedAt: Date.now() });
  toast(`Movido a ${folderId ? `«${DF().get(folderId)?.name || 'carpeta'}»` : '«Vademécum» (sin carpeta)'}`, 'ok');
  if (curId === id) renderChrome();
  ctx.renderList(); ctx.renderSidebar();
}

export async function moveDrug(id) {
  const d = store.drugs.get(id);
  if (!d || d.trashed) return;
  const items = [{ id: '__root', label: '— Sin carpeta —' }, { id: '__new', label: '＋ Nueva carpeta…' },
    ...flatFolders(null, DF()).map((f) => ({ id: f.id, label: f.name, depth: f.depth }))];
  let target = await picker(`Mover «${d.name || 'Sin nombre'}» a…`, items, { placeholder: 'Buscar carpeta…' });
  if (!target) return;
  if (target === '__new') { target = await ctx.newFolder(null); if (!target) return; }
  moveDrugTo(id, target === '__root' ? null : target);
}

/** Menú de un fármaco (lista: clic derecho / mantener pulsado; ficha: ⋯) */
export function drugItemMenu(anchor, d, { inList = true } = {}) {
  if (d.trashed) {
    menu(anchor, [
      { icon: 'undo-2', label: 'Restaurar', onClick: () => restoreDrug(d.id) },
      { icon: 'x', label: 'Eliminar definitivamente', danger: true, onClick: () => deleteForever(d.id) }
    ]);
    return;
  }
  const here = !inList && curId === d.id;
  menu(anchor, [
    inList ? { icon: 'file-text', label: 'Abrir', onClick: () => openDrug(d.id, { push: true }) } : null,
    here ? { icon: 'clipboard-paste', label: 'Pegar del Chuletario…', onClick: () => pasteChuletario({ targetId: d.id }) } : null,
    here ? { icon: 'copy', label: 'Copiar ficha entera', onClick: () => { saveSoon.flush(); copyLine(drugAsText(store.drugs.get(d.id))); } } : null,
    here && bodyReady ? { icon: 'list', label: editor.hasTocBlock() ? 'Quitar índice de «Mis notas»' : 'Añadir índice a «Mis notas»', onClick: toggleToc } : null,
    here ? (reading ? { icon: 'square-pen', label: 'Editar todo (formulario completo)', onClick: () => setReading(false) } : { icon: 'book-open', label: 'Terminar de editar', onClick: () => setReading(true) }) : null,
    { icon: 'star', label: d.favorite ? 'Quitar de favoritos' : 'Añadir a favoritos', onClick: () => toggleFavorite(d.id) },
    d.reviewed === false
      ? { icon: 'check', label: 'Marcar como revisada', onClick: () => setReviewed(d.id, true) }
      : { icon: 'triangle-alert', label: 'Marcar «Pendiente de revisar»', onClick: () => setReviewed(d.id, false) },
    { icon: 'folder-input', label: 'Mover a carpeta…', onClick: () => moveDrug(d.id) },
    !isPed(d) ? { icon: 'copy-plus', label: 'Crear ficha pediátrica a partir de esta', onClick: () => pedFromAdult(d.id) } : null,
    { icon: 'copy-plus', label: 'Duplicar', onClick: () => duplicateDrug(d.id) },
    '-',
    { icon: 'trash-2', label: 'Mover a la papelera', danger: true, onClick: () => trashDrug(d.id) }
  ].filter(Boolean));
}

function setReviewed(id, on) {
  const d = store.drugs.get(id);
  if (!d) return;
  d.reviewed = on;
  patch('drugs', id, { reviewed: on, reviewedAt: on ? Date.now() : null });
  toast(on ? 'Ficha revisada ✓' : 'Marcada como pendiente de revisar', 'ok');
  if (curId === id) renderChrome();
  ctx.renderList(); ctx.renderSidebar();
}

/** Ficha en texto plano (para «Copiar ficha entera») */
function drugAsText(d) {
  if (!d) return '';
  const out = [d.name || 'Sin nombre'];
  if (d.brands?.length) out.push(`Nombres comerciales: ${d.brands.join(', ')}`);
  if (d.fluids?.length) out.push(`Sueros: ${d.fluids.join(', ')}`);
  if (d.presentations?.length) out.push('', 'Presentaciones:', ...d.presentations.map((p) => { const b = presBrandsOf(d, p); return `- ${p}${b.length ? ` (${b.join(', ')})` : ''}`; }));
  if (d.regimens?.length) {
    out.push('', 'Indicaciones:');
    for (const r of d.regimens) {
      out.push(`- ${[r.indication, r.type ? `[${r.type}]` : '', hasDetail(r) ? regSummary(r) : ''].filter(Boolean).join(' ')}`);
      if (r.text) out.push(`  ${r.text.replace(/\n/g, '\n  ')}`);
      if (hasDetail(r) || r.lineAuto === false) out.push(`  ${lineOf(d.name, r)}`);
    }
  }
  for (const [k, t] of [['observations', 'Observaciones'], ['contraindications', 'Contraindicaciones'], ['compat', 'Compatibilidad en Y']]) {
    if (d[k]?.length) out.push('', `${t}:`, ...d[k].map((x) => `- ${x}`));
  }
  const res = [...(d.resources || []), ...folderResources(d.folderId, DF()).flatMap((g) => g.items)];
  if (res.length) out.push('', 'Enlaces y bibliografía:', ...res.map((r) => `- ${resLine(r)}`));
  if (d.source?.text || d.source?.url) out.push('', `Fuente: ${[d.source.text, d.source.url].filter(Boolean).join(' · ')}`);
  const notes = curId === d.id && bodyReady ? editor.allText() : (drugBodyOf(d.id)?.text || '');
  if (notes.trim()) out.push('', 'Mis notas:', notes.trim());
  return out.join('\n');
}

async function copyLine(text, btn = null) {
  if (!text || !text.trim()) { toast('No hay texto que copiar'); return; }
  const ok = await copyText(text);
  toast(ok ? 'Copiado ✓' : 'No se pudo copiar', ok ? 'ok' : 'error', 1600);
  if (ok && btn) { btn.classList.add('done'); setTimeout(() => btn.classList.remove('done'), 1400); }
}

// ====================== Selector (enlazar un fármaco desde una nota) ======================
/** Buscador de fármacos (principio activo o nombre comercial). Resuelve con {id, name} o null. */
export function pickDrug() {
  const items = liveDrugs('all').sort(byName).map((d) => ({ id: d.id, label: `${d.name || 'Sin nombre'}${isPed(d) ? ' (pediátrico)' : ''}`, sub: [(d.brands || []).join(', '), drugPathText(d.folderId)].filter(Boolean).join(' · ') }));
  return picker('Insertar fármaco', items, { placeholder: 'Principio activo o nombre comercial…', emptyText: 'No hay fármacos que coincidan (créalos en el Vademécum)' })
    .then((id) => (id ? { id, name: store.drugs.get(id)?.name || 'Fármaco' } : null));
}

// ====================== Crear ======================
/** Nueva ficha vacía. folderId = carpeta donde se crea; favorite si se crea desde «Favoritos». */
export function newDrug({ folderId = null, favorite = false, name = '' } = {}) {
  saveSoon.flush();
  const id = newId('drugs');
  const now = Date.now();
  const data = blankDrug({ name, folderId, favorite, now });
  store.drugs.set(id, { id, ...data });
  put('drugs', id, data);
  openDrug(id, { push: true });
  ctx.renderList(); ctx.renderSidebar();
  editHead(id, { isNew: true }); // v1.29.0: el nombre en su propio editor; al cancelar, la ficha vacía se borra
  return id;
}
const blankDrug = ({ name = '', folderId = null, favorite = false, now = Date.now(), reviewed = true } = {}) => ({
  name, brands: [], folderId: folderId || null, presentations: [], regimens: [], favorite: !!favorite, reviewed, tags: [], ...profExtra(),
  lastViewedAt: null, trashed: false, trashedAt: null, createdAt: now, updatedAt: now, bodyAt: 0, files: [], links: [], size: 0
});

/** «Añadir varios»: una lista pegada (un fármaco por línea o separados por comas) → fichas vacías, sin duplicar */
export async function addManyDrugs(folderId = null) {
  const ta = el('textarea', { rows: 8, placeholder: 'Paracetamol\nMetamizol\nDexketoprofeno, Ibuprofeno, Tramadol', spellcheck: 'false' });
  const info = el('p', { class: 'muted small' }, 'Un fármaco por línea, o separados por comas o punto y coma.');
  const parse = () => {
    const seen = new Set(), add = [], dup = [];
    for (let raw of ta.value.split(/[\n,;]+/)) {
      raw = raw.replace(/^\s*(?:[-•*·]|\d+[.)])\s*/, '').replace(/\s+/g, ' ').trim().slice(0, 150);
      if (!raw) continue;
      const name = raw[0].toLocaleUpperCase('es') + raw.slice(1);
      const k = drugKey(name);
      if (seen.has(k)) continue;
      seen.add(k);
      (drugByName(name) ? dup : add).push(name);
    }
    return { add, dup };
  };
  const refresh = () => {
    const { add, dup } = parse();
    info.textContent = add.length || dup.length
      ? `Se crearán ${add.length} ficha(s)${dup.length ? ` · ya existen ${dup.length}: ${dup.slice(0, 6).join(', ')}${dup.length > 6 ? '…' : ''}` : ''}.`
      : 'Un fármaco por línea, o separados por comas o punto y coma.';
  };
  ta.addEventListener('input', refresh);
  const where = folderId ? `en «${DF().get(folderId)?.name || 'carpeta'}»` : 'sin carpeta';
  const ok = await modal({
    title: 'Añadir varios fármacos',
    body: [el('p', {}, `Pega la lista. Se crean fichas vacías ${where}; las que ya existan no se repiten.`), ta, info],
    actions: [{ label: 'Cancelar' }, { label: 'Crear fichas', primary: true, value: true, onClick: () => { if (!parse().add.length) { toast('No hay fármacos nuevos en la lista', 'error'); return false; } return true; } }],
    onOpen: () => setTimeout(() => ta.focus(), 50)
  });
  if (!ok) return;
  const { add, dup } = parse();
  let batch = writeBatch(db), n = 0;
  const now = Date.now();
  for (const name of add) {
    const id = newId('drugs');
    const data = blankDrug({ name, folderId, now });
    batch.set(ref('drugs', id), data);
    store.drugs.set(id, { id, ...data });
    if (++n % 400 === 0) { commitBatch(batch); batch = writeBatch(db); }
  }
  if (n % 400) commitBatch(batch);
  addQuota(n, 0);
  toast(`${add.length} ficha(s) creada(s)${dup.length ? ` · ${dup.length} ya existían` : ''}`, 'ok', 3500);
  ctx.renderList(); ctx.renderSidebar();
}

// ====================== Importar fichas (JSON) ======================
/** Busca o crea (en el lote) la carpeta con esa ruta de nombres. Devuelve su id. */
function folderFor(names, parentId, batch, created) {
  let parent = parentId || null;
  for (const name of names) {
    const k = norm(name).trim();
    let f = childFolders(parent, DF()).find((x) => norm(x.name).trim() === k);
    if (!f) {
      const id = newId('drugFolders');
      const now = Date.now();
      const data = { name, parentId: parent, color: null, order: now + created.length, createdAt: now, updatedAt: now, ...profExtra() };
      DF().set(id, { id, ...data });
      batch.set(ref('drugFolders', id), data);
      created.push(name);
      f = { id };
    }
    parent = f.id;
  }
  return parent;
}

/** Plan de la importación: qué fichas se crean, cuáles se completan y cuáles no cambian (no escribe nada) */
function planImport(items) {
  const plan = { create: [], merge: [], same: [], matched: [], all: [] }; // matched = [{d, it}] (para «Reemplazar»)
  const seen = new Map(); // nombre → entrada (fármacos repetidos dentro del mismo archivo: se juntan)
  for (const it of items) {
    const k = baseKey(it.name) || drugKey(it.name); // mismo principio activo = misma ficha (v1.24.0)
    if (seen.has(k)) {
      const a = seen.get(k);
      it.regimens = withForm(it.regimens, it.name, a.name);
      a.brands = mergeList(a.brands, it.brands)[0];
      a.presentations = mergeList(a.presentations, it.presentations)[0];
      for (const f of EXTRA_LISTS) a[f] = mergeList(a[f], it[f])[0];
      a.presBrands = [...(a.presBrands || []), ...(it.presBrands || [])];
      if (!a.source?.text && !a.source?.url) a.source = it.source;
      const keys = new Set(a.regimens.map(regKey));
      a.regimens.push(...it.regimens.filter((r) => !keys.has(regKey(r))));
      if (!a.notes && it.notes) { a.notes = it.notes; a.notesHtml = it.notesHtml; }
      a.resources = mergeResources(a.resources, it.resources)[0];
      a.tagNames = [...new Set([...(a.tagNames || []), ...(it.tagNames || [])])];
      a.tables = [...(a.tables || []), ...(it.tables || [])];
      continue;
    }
    seen.set(k, it);
  }
  plan.all = [...seen.values()];
  for (const it of seen.values()) {
    const d = drugByName(it.name) || drugByBase(it.name);
    if (!d) { plan.create.push(it); continue; }
    it._id = d.id; // v1.33.0: para subir sus tablas después
    it.regimens = withForm(it.regimens, it.name, d.name);
    plan.matched.push({ d, it });
    const [brands, nb] = mergeList(d.brands, it.brands);
    const presentations = mergePres(d.presentations, it.presentations);
    const np = presentations.length - (d.presentations || []).length;
    const keys = new Set((d.regimens || []).map(regKey));
    const newRegs = it.regimens.filter((r) => !keys.has(regKey(r)));
    const notes = !(d.bodyAt > 0) && it.notes.trim() ? it.notes : '';
    const ex = completeExtras(d, it);
    const curNames = new Set(tagsOf(d).map((t) => norm(t.name).trim()));
    const nt = (it.tagNames || []).filter((x) => !curNames.has(norm(x).trim())).length;
    ex.n += nt;
    if (!nb && !np && !newRegs.length && !notes && !ex.n) { plan.same.push(d); continue; }
    plan.merge.push({ d, it, light: { brands, presentations, regimens: [...(d.regimens || []), ...newRegs], ...ex.light }, notes, added: { nb, np, nr: newRegs.length, notes: !!notes, ne: ex.n } });
  }
  return plan;
}

export function importDrugs(folderId = null) {
  const input = el('input', { type: 'file', accept: '.json,application/json', style: { display: 'none' } });
  input.addEventListener('change', async () => {
    const f = input.files[0];
    input.remove();
    if (!f) return;
    runImport(await f.text(), f.name, folderId);
  });
  document.body.append(input);
  input.click();
}

// Plantilla de carpetas (v1.20.0): grupos terapéuticos para Atención Primaria, Urgencias y Rescate en montaña,
// con un fármaco de ejemplo en cada subcarpeta. Usa la misma importación: no repite ni cambia lo que ya tengas.
export const TEMPLATE_URL = './plantillas/vademecum-ap-urgencias-montana.json';
// Versión de la plantilla: al subirla, vuelve a aparecer el aviso «Cargar» en el Vademécum (settings/vademecum, común a todos los dispositivos)
export const TEMPLATE_VERSION = 4; // v4 (v1.25.0): revisada con el Chuletario y fichas técnicas
export const templateState = () => store.settings?.get('vademecum') || {};
export const templatePending = () => !!store.loaded.settings && (templateState().templateVersion || 0) < TEMPLATE_VERSION
  && (templateState().dismissed || 0) < TEMPLATE_VERSION;
export function dismissTemplate() { put('settings', 'vademecum', { dismissed: TEMPLATE_VERSION, updatedAt: Date.now() }); }
export async function importTemplate() {
  let text;
  try {
    const r = await fetch(TEMPLATE_URL, { cache: 'no-cache' });
    if (!r.ok) throw new Error(String(r.status));
    text = await r.text();
  } catch { toast('No se pudo descargar la plantilla (¿sin conexión?)', 'error', 5000); return; }
  runImport(text, 'Plantilla Dr.Folio · Atención Primaria · Urgencias · Montaña', null, { template: true });
}

async function runImport(text, fileName, folderId, { template = false } = {}) {
  // v1.41.0: archivo «Actualizar presentaciones» (CIMA): solo presentaciones, marcas, vía y forma
  if (!template) { let raw = null; try { raw = JSON.parse(text); } catch { /* lo dice parseDrugImport */ } if (isPresUpdate(raw)) { await runPresUpdate(raw, { onDone: (ids) => { if (curId && ids.includes(curId)) fillForm(store.drugs.get(curId)); ctx.renderList(); } }); return; } }
  {
    let items;
    try { items = parseDrugImport(text, regId); } catch (e) { toast(e.message, 'error', 6000); return; }
    // v1.33.0: un archivo del vademécum pediátrico se importa en el pediátrico (cambia de perfil solo y lo avisa)
    const want = items.length && items.every((it) => it.profile === 'ped') ? 'ped' : null;
    if (want && drugProfile() !== want) { setDrugProfile(want); ctx.onProfile?.(); toast('Archivo del Vademécum pediátrico: cambiado a «Pediátrico»', 'ok', 4000); }
    const plan = planImport(items);
    const nTables = plan.all.reduce((s, it) => s + (it.tables || []).length, 0);
    // v1.34.3: actualizar fichas ya importadas del mismo archivo (se decide ANTES de escribir nada)
    const keyList = (a) => (a || []).map((x) => norm(str(x)).replace(/\s+/g, ' ').trim()).sort().join('\n');
    const guide = plan.all.filter((it) => it.guideUpdate && it._id && store.drugs.get(it._id)).map((it) => {
      const d = store.drugs.get(it._id);
      return { it, id: d.id,
        pres: keyList(d.presentations) === keyList(it.presOld), // presentaciones como se importaron (no las has cambiado)
        notes: !(d.bodyAt > 0) || d.bodyAt <= (d.importedAt || 0) + 20000 }; // «Mis notas» sin tocar desde la importación (se escribe en el mismo momento)
    });
    // v1.25.0: al cargar una versión nueva de la plantilla, las fichas que no has tocado (sin revisar ni editar desde que
    // se importaron) se ponen al día enteras; las que has revisado o editado solo se completan.
    const untouched = (d) => d.reviewed === false && (d.updatedAt || 0) <= (d.importedAt || 0) + 5000;
    // v1.40.0 (Guía de Aragón v3): las fichas sin tocar se sustituyen enteras; las que has revisado o editado no se tocan:
    // si sus indicaciones son distintas de las de la guía, se listan para que aceptes ficha a ficha. Antes, copia de seguridad.
    const g3 = !template && plan.all.some((it) => it.guideUpdate >= 3);
    const g3diff = g3 ? plan.matched.filter((m) => m.it.guideUpdate >= 3 && !untouched(m.d) && regsDiffer(m.d.regimens, m.it.regimens)) : [];
    const autoRepl = template ? plan.matched.filter((m) => untouched(m.d)) : g3 ? plan.matched.filter((m) => m.it.guideUpdate >= 3 && untouched(m.d)) : [];
    const autoIds = new Set(autoRepl.map((m) => m.d.id));
    const mergeOnly = g3 ? [] : plan.merge.filter((m) => !autoIds.has(m.d.id));
    if (g3) guide.length = 0; // la v3 sustituye: no hace falta la limpieza de la v2
    const paths = new Set(items.filter((it) => it.folder.length).map((it) => it.folder.join(' › ')));
    const tops = new Set(items.filter((it) => it.folder.length).map((it) => it.folder[0]));
    const li = (t) => el('li', {}, t);
    const list = (arr, fmt) => (arr.length ? el('ul', { class: 'imp-list' }, arr.slice(0, 12).map((x) => li(fmt(x))), arr.length > 12 ? li(`… y ${arr.length - 12} más`) : null) : null);
    // v1.24.0: con fichas que ya existen, elegir Completar (añade sin borrar) o Reemplazar (las deja como en el archivo)
    let mode = 'merge';
    const radio = (v, label, sub) => el('label', { class: 'imp-mode' },
      el('input', { type: 'radio', name: 'imp-mode', value: v, checked: v === 'merge', onchange: () => { mode = v; } }),
      el('span', { class: 'imp-mode-txt' }, el('b', {}, label), el('span', { class: 'muted small' }, sub)));
    const modeBox = !template && !g3 && plan.matched.length ? el('div', { class: 'imp-modes' },
      el('p', { class: 'small' }, `${plan.matched.length} ficha(s) ya existen. ¿Qué hago con ellas?`),
      radio('merge', 'Completar', 'añade lo que falte, sin borrar nada'),
      radio('replace', 'Reemplazar', 'presentaciones, indicaciones, sueros, observaciones, contraindicaciones y ámbito quedan como en el archivo; se conservan carpeta, favorito, nombres comerciales, enlaces (se unen) y «Mis notas»')) : null;
    const ok = await modal({
      title: template ? 'Plantilla de carpetas' : 'Importar fichas',
      body: [
        el('p', { class: 'muted small' }, fileName),
        g3 ? el('p', {}, 'Indicaciones y dosis nuevas de la guía, una por indicación y con el cálculo por peso. Las fichas que no has tocado se sustituyen enteras; las que has revisado o editado no se tocan: si sus indicaciones son distintas, después podrás aceptarlas ficha a ficha. Antes se descarga una copia de seguridad completa.') : null,
        template ? el('p', {}, `${tops.size} grupos, ${paths.size} subcarpetas (las que ya tengas se aprovechan) y ${items.length} fármacos con sus nombres comerciales principales. Lo que hayas revisado o editado no se cambia: solo se le añade lo que falte.`) : null,
        el('table', { class: 'bk-table' }, el('tbody', {},
          el('tr', {}, el('td', {}, 'Fichas nuevas'), el('td', {}, String(plan.create.length))),
          template || g3 ? el('tr', {}, el('td', {}, g3 ? 'Sin tocar por ti: se sustituyen' : 'Sin tocar por ti: se actualizan'), el('td', {}, String(autoRepl.length))) : null,
          g3 ? el('tr', {}, el('td', {}, 'Revisadas o editadas por ti, con diferencias: eliges tú'), el('td', {}, String(g3diff.length)))
            : el('tr', {}, el('td', {}, template ? 'Revisadas o editadas por ti: solo se completan' : 'Ya existen: se completan'), el('td', {}, String(template ? mergeOnly.length : plan.merge.length))),
          el('tr', {}, el('td', {}, 'Ya existen: sin cambios'), el('td', {}, String(plan.same.length))))),
        modeBox,
        list(plan.create, (x) => x.name),
        !g3 && plan.merge.length ? el('p', { class: 'small' }, 'Se añade a las fichas que ya tienes (sin borrar ni cambiar nada de lo que hay):') : null,
        g3 ? null : list(plan.merge, (m) => `${m.d.name}: ${[m.added.nb ? `${m.added.nb} nombre(s) comercial(es)` : '', m.added.np ? `${m.added.np} presentación(es)` : '', m.added.nr ? `${m.added.nr} pauta(s)` : '', m.added.notes ? 'notas' : '', m.added.ne ? 'datos de la ficha (sueros, observaciones, enlaces…)' : ''].filter(Boolean).join(', ')}`),
        guide.length ? el('p', { class: 'small' }, `Actualización de la guía: ${guide.filter((g) => g.pres).length} ficha(s) con presentaciones limpias y ${guide.filter((g) => g.notes).length} con «Mis notas» resumida. Lo que hayas cambiado tú no se toca.`) : null,
        nTables ? el('p', { class: 'small' }, `Incluye ${nTables} tabla(s) por peso (imágenes): se guardan en cada ficha (las que ya tengas no se repiten). Hace falta conexión.`) : null,
        el('p', { class: 'bk-warn' }, '⚠ Las fichas nuevas o completadas quedan marcadas «Pendiente de revisar» hasta que pulses «✓ Revisada» en cada una. Comprueba las dosis antes de usarlas.'),
        el('p', { class: 'muted small' }, `Las nuevas van a ${folderId ? `«${DF().get(folderId)?.name || 'carpeta'}»` : 'la raíz del Vademécum'} (o a la carpeta que indique el archivo).`)
      ],
      actions: [{ label: 'Cancelar' }, { label: 'Importar', primary: true, value: true, onClick: () => (plan.create.length || plan.merge.length || autoRepl.length || g3diff.length || mode === 'replace' || nTables || guide.length ? true : (toast('No hay nada nuevo que importar', 'ok'), false)) }]
    });
    if (!ok) return;
    const accepted = g3diff.length ? await pickGuideDiffs(g3diff) : [];
    if (accepted === null) return;
    if (g3 && (autoRepl.length || accepted.length)) {
      // copia de seguridad completa antes de sustituir nada (si falla, no se cambia nada)
      toast('Haciendo copia de seguridad…', '', 6000);
      try {
        const { blob } = await buildBackup({ withFiles: true });
        const t = new Date(), p2 = (x) => String(x).padStart(2, '0');
        download(`drfolio-copia-antes-de-actualizar-guia-${t.getFullYear()}-${p2(t.getMonth() + 1)}-${p2(t.getDate())}-${p2(t.getHours())}${p2(t.getMinutes())}.json`, blob);
      } catch (e) { toast(`No se pudo hacer la copia: ${e.message || e}. No se ha cambiado nada.`, 'error', 7000); return; }
    }
    const ops = accepted.length + plan.create.reduce((s, it) => s + 1 + (it.notes.trim() ? 1 : 0), 0) + (mode === 'replace' ? plan.matched.length * 2 : autoRepl.length * 2 + mergeOnly.reduce((s, m) => s + 1 + (m.notes ? 1 : 0), 0)) + 20;
    if (budget().w < ops) { toast('Hoy ya casi no quedan escrituras del plan gratuito. Importa mañana.', 'error', 6000); return; }
    let batch = writeBatch(db), n = 0;
    const flush = () => { if (n >= 300) { commitBatch(batch); batch = writeBatch(db); n = 0; } };
    const created = [];
    const now = Date.now();
    for (const it of plan.create) {
      const id = newId('drugs');
      it._id = id;
      const fid = it.folder.length ? folderFor(it.folder, null, batch, created) : folderId;
      const light = { ...blankDrug({ name: it.name, folderId: fid, now, reviewed: false }), brands: it.brands, presentations: it.presentations, regimens: it.regimens, importedAt: now, ...extrasOf(it) };
      light.tags = importTags([], it, batch, false);
      writeDrug(id, light, it.notes.trim() ? bodyFrom(it, it.notes) : null, batch, { commit: false });
      n += 2; flush();
    }
    const repl = mode === 'replace' ? plan.matched : autoRepl;
    {
      for (const { d, it } of repl) {
        const light = {
          brands: mergeList(d.brands, it.brands)[0], presentations: [...it.presentations], presBrands: [...(it.presBrands || [])], regimens: [...it.regimens],
          reviewed: false, importedAt: now, updatedAt: now
        };
        for (const f of EXTRA_LISTS) light[f] = [...(it[f] || [])];
        if (it.source?.text || it.source?.url) light.source = { ...it.source };
        // Enlaces: se unen (sin repetir) y conservan su indicación si la pauta sigue existiendo (v1.27.0)
        if ((d.resources || []).length || (it.resources || []).length) light.resources = mergeResources(d.resources, it.resources, { regIds: light.regimens })[0];
        light.tags = importTags(d.tags, it, batch, false);
        const notes = !(d.bodyAt > 0) && it.notes.trim() ? it.notes : '';
        // v3: «Mis notas» que no has tocado desde la importación → los puntos clave nuevos (o vacía)
        const g3notes = g3 && d.bodyAt > 0 && d.bodyAt <= (d.importedAt || 0) + 20000;
        if (g3) light.brands = [...it.brands];
        writeDrug(d.id, light, notes ? bodyFrom(it, notes) : g3notes ? (it.notesHtml ? bodyFrom(it, it.notes) : { html: '', text: '' }) : null, batch, { commit: false });
        n += 2; flush();
      }
    }
    // v3: indicaciones de la guía aceptadas en fichas tuyas (solo cambian las indicaciones; vuelven a «Pendiente de revisar»)
    for (const { d, it } of accepted) {
      writeDrug(d.id, { regimens: [...it.regimens], reviewed: false, importedAt: now, updatedAt: now }, null, batch, { commit: false });
      n += 1; flush();
    }
    if (mode !== 'replace') for (const m of mergeOnly) {
      const tags = importTags(m.d.tags, m.it, batch, true);
      writeDrug(m.d.id, { ...m.light, ...(tags ? { tags } : {}), reviewed: false, importedAt: now, updatedAt: now }, m.notes ? bodyFrom(m.it, m.notes) : null, batch, { commit: false });
      n += 2; flush();
    }
    await commitBatch(batch);
    addQuota(ops - 20, 0);
    if (guide.length) await guideRefresh(guide);
    await importTables(plan.all.filter((it) => it._id && (it.tables || []).length));
    if (g3) toast(`Guía actualizada: ${plan.create.length} nueva(s), ${autoRepl.length} sustituida(s), ${accepted.length} aceptada(s) de ${g3diff.length} con diferencias`, 'ok', 5000);
    else toast(`Importado: ${plan.create.length} nueva(s), ${mode === 'replace' ? `${plan.matched.length} reemplazada(s)` : `${autoRepl.length ? `${autoRepl.length} actualizada(s), ` : ''}${mergeOnly.length} completada(s)`}${created.length ? `, ${created.length} carpeta(s)` : ''}`, 'ok', 4500);
    if (template) put('settings', 'vademecum', { templateVersion: TEMPLATE_VERSION, updatedAt: Date.now() });
    if (curId && plan.matched.some((m) => m.d.id === curId)) fillForm(store.drugs.get(curId));
    ctx.renderList(); ctx.renderSidebar();
  }
}

/** «Mis notas» de lo importado: con formato (notesHtml, saneado) o texto (un párrafo por línea) */
const bodyFrom = (it, txt) => (it?.notesHtml ? { html: sanitize(it.notesHtml), text: txt } : { html: textToHtml(txt), text: txt });

/** Etiquetas de una ficha importada: las del ámbito (scopes) + las del archivo (tags/etiquetas, por nombre).
 *  merge = Completar: se suman a las que ya tiene. Sin nada que poner, null (la ficha no cambia). */
function importTags(cur, it, batch, merge) {
  const names = it.tagNames || [];
  if (merge && !names.length && !(it.scopes || []).length) return null;
  const base = merge ? [...new Set([...(cur || []), ...scopesToTags([], it.scopes, drugProfile(), batch)])] : scopesToTags(cur, it.scopes, drugProfile(), batch);
  return [...new Set([...base, ...tagIdsByName(names, drugProfile(), batch)])];
}

/** v1.40.0: ¿las indicaciones de una ficha son distintas de las del archivo? (indicación, texto, dosis y cálculo) */
const regSig = (r) => `${regKey(r)}|${JSON.stringify(normCalc(r?.calc) || null)}`;
function regsDiffer(a, b) {
  const x = (a || []).map(regSig).sort().join('\n'), y = (b || []).map(regSig).sort().join('\n');
  return x !== y;
}
/** v1.40.0: diferencias de indicaciones en fichas tuyas: aceptar ficha a ficha. Devuelve las aceptadas ([] = ninguna; null = cancelar). */
async function pickGuideDiffs(list) {
  const checks = list.map(() => el('input', { type: 'checkbox' }));
  const regLi = (r) => el('li', {}, el('b', {}, str(r.indication).trim() || 'Indicación'), ': ', str(r.text).trim() || genLine('', r));
  const rows = list.map(({ d, it }, i) => el('details', { class: 'gd-item' },
    el('summary', {}, el('label', { onclick: (e) => e.stopPropagation() }, checks[i], ' ', el('b', {}, d.name)),
      el('span', { class: 'muted small' }, ` · ahora ${(d.regimens || []).length} · guía ${it.regimens.length}${d.reviewed ? ' · revisada' : ' · editada'}`)),
    el('div', { class: 'gd-cols' },
      el('div', {}, el('p', { class: 'small' }, el('b', {}, 'Lo que tienes')), el('ul', { class: 'imp-list' }, (d.regimens || []).map(regLi))),
      el('div', {}, el('p', { class: 'small' }, el('b', {}, 'Lo que da la guía')), el('ul', { class: 'imp-list' }, it.regimens.map(regLi))))));
  const all = el('button', { class: 'btn sm', type: 'button', onclick: () => { const on = !checks.every((c) => c.checked); checks.forEach((c) => { c.checked = on; }); } }, 'Marcar / desmarcar todas');
  const ok = await modal({
    title: 'Fichas tuyas con indicaciones distintas',
    body: [
      el('p', {}, `${list.length} ficha(s) que has revisado o editado tienen indicaciones distintas de las de la guía. No se cambian salvo que las marques. Toca el nombre para ver las diferencias.`),
      el('p', { class: 'muted small' }, 'Al aceptar, solo se sustituyen las indicaciones (presentaciones, notas, tablas y lo demás no cambian) y la ficha vuelve a «Pendiente de revisar».'),
      all, el('div', { class: 'gd-list' }, ...rows)
    ],
    actions: [{ label: 'Cancelar', value: null }, { label: 'Continuar', primary: true, value: true }]
  });
  if (!ok) return null;
  return list.filter((_, i) => checks[i].checked);
}

/** v1.34.3: aplica la actualización de un archivo ya importado: presentaciones (si no las cambiaste), «Mis notas»
 *  (si no la tocaste desde la importación: se sustituye por el resumen, o se vacía) y quita las pautas de relleno antiguas */
const OLD_FILLER = /^Ver «(Tablas por peso» y «Mis notas»|Mis notas»)/;
async function guideRefresh(list) {
  const batch = writeBatch(db);
  let n = 0;
  for (const g of list) {
    const d = store.drugs.get(g.id);
    if (!d) continue;
    const light = {};
    if (g.pres) { light.presentations = [...g.it.presentations]; light.presBrands = (g.it.presBrands || []).map((e) => ({ p: e.p, b: [...e.b] })); }
    const regs = (d.regimens || []).filter((r) => !OLD_FILLER.test(str(r.text)));
    if (regs.length !== (d.regimens || []).length) {
      const keys = new Set(regs.map(regKey));
      light.regimens = [...regs, ...g.it.regimens.filter((r) => !keys.has(regKey(r)) && !OLD_FILLER.test(str(r.text)))];
    }
    const body = g.notes && d.bodyAt > 0 ? (g.it.notesHtml ? bodyFrom(g.it, g.it.notes) : { html: '', text: '' }) : null;
    if (!Object.keys(light).length && !body) continue;
    writeDrug(g.id, light, body, batch, { commit: false });
    n += body ? 2 : 1;
  }
  if (n) { await commitBatch(batch); addQuota(n, 0); }
}

/** v1.33.0: sube las tablas por peso (imágenes) de lo importado a cada ficha (files/ con drugId). No repite las que ya tiene (por `key`). */
async function importTables(items) {
  const todo = [];
  for (const it of items) {
    const d = store.drugs.get(it._id);
    if (!d) continue;
    const have = new Set(tablesOf(d).map((t) => t.key));
    for (const t of it.tables) if (!have.has(t.key)) { todo.push({ id: d.id, t }); have.add(t.key); }
  }
  if (!todo.length) return;
  if (budget().w < todo.length * 3 + 10) { toast('Hoy ya casi no quedan escrituras del plan gratuito: las tablas se subirán si importas el archivo otra vez mañana.', 'error', 7000); return; }
  const added = new Map(); // drugId → [tabla]
  let done = 0, fail = 0;
  for (const { id, t } of todo) {
    toast(`Subiendo tablas por peso… ${done + 1} de ${todo.length}`, '', 1500);
    try {
      const bin = atob(t.b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const ext = t.mime.split('/')[1].replace('jpeg', 'jpg');
      const fileId = await saveFile(new Blob([bytes], { type: t.mime }), { drugId: id, name: `${t.title}.${ext}`, kind: 'image' });
      if (!added.has(id)) added.set(id, []);
      added.get(id).push({ id: `t${regId()}`, fileId, title: t.title, key: t.key, ...(t.source?.text || t.source?.url ? { source: t.source } : {}) });
      done++;
    } catch (e) { console.warn('tabla', e); fail++; }
  }
  for (const [id, list] of added) {
    const d = store.drugs.get(id);
    if (d) writeDrug(id, { tables: [...tablesOf(d), ...list] });
  }
  addQuota(done * 3, 0);
  toast(`${done} tabla(s) por peso guardada(s)${fail ? ` · ${fail} no se pudieron subir (vuelve a importar el archivo con conexión)` : ''}`, fail ? 'error' : 'ok', 5000);
  if (curId && added.has(curId)) renderChrome();
}

// ====================== Unir fichas del mismo principio activo (v1.24.0) ======================
export const duplicateCount = () => (store.loaded.drugs ? duplicateGroups().length : 0);
const escHtml = (t) => str(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export async function mergeDuplicates() {
  const groups = duplicateGroups();
  if (!groups.length) { toast('No hay fichas repetidas: cada principio activo tiene una sola ficha ✓', 'ok'); return; }
  const checks = groups.map(() => el('input', { type: 'checkbox', checked: true }));
  const ok = await modal({
    title: 'Unir fichas repetidas',
    body: [
      el('p', {}, `${groups.length} principio(s) activo(s) tienen más de una ficha. Se deja una por principio activo con todo lo de las demás:`),
      el('ul', { class: 'imp-list dup-list' }, groups.map((g, i) => el('li', {}, el('label', {}, checks[i], ' ', el('b', {}, g.name), el('span', { class: 'muted' }, ` ← ${g.items.map((d) => d.name).join(' + ')}`))))),
      el('p', { class: 'muted small' }, 'Se juntan nombres comerciales, presentaciones, indicaciones (con la forma: «· transdérmico», «· tópico»…), observaciones, contraindicaciones y «Mis notas». La ficha que se queda conserva su carpeta. Las otras van a la papelera del Vademécum y sus enlaces desde las notas abren la que se queda.')
    ],
    actions: [{ label: 'Cancelar' }, { label: 'Unir', primary: true, value: true }]
  });
  if (!ok) return;
  const chosen = groups.filter((g, i) => checks[i].checked);
  if (!chosen.length) return;
  if (budget().w < chosen.length * 4 + 20) { toast('Hoy ya casi no quedan escrituras del plan gratuito. Inténtalo mañana.', 'error', 6000); return; }
  saveSoon.flush();
  const batch = writeBatch(db);
  const now = Date.now();
  let n = 0, skipped = 0;
  for (const g of chosen) {
    const { light, others, notesFrom } = mergeGroupLight(g, regId);
    let body = null;
    if (notesFrom.some((d) => d !== g.keep)) {
      try {
        const parts = [];
        for (const d of notesFrom) {
          const b = await loadDrugBody(d.id);
          if (!b?.html?.trim()) continue;
          parts.push(d === g.keep ? b.html : `<h3>${escHtml(d.name)}</h3>${b.html}`);
        }
        const html = parts.join('');
        body = { html, text: html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() };
      } catch { skipped++; continue; } // sin conexión: sus notas no se pueden juntar → se deja para luego
    }
    const fresh = g.items.every((d) => d.reviewed === false && (d.updatedAt || 0) <= (d.importedAt || 0) + 5000);
    writeDrug(g.keep.id, { ...light, updatedAt: now, ...(fresh ? { importedAt: now } : {}) }, body, batch, { commit: false });
    for (const d of others) {
      const x = { trashed: true, trashedAt: now, mergedInto: g.keep.id, updatedAt: now };
      batch.set(ref('drugs', d.id), x, { merge: true });
      Object.assign(d, x);
    }
    n++;
  }
  if (!n) { toast('No se pudo unir: hace falta conexión para juntar «Mis notas».', 'error', 5000); return; }
  await commitBatch(batch);
  addQuota(chosen.length * 4, 0);
  toast(`Unidas: ${n} ficha(s) por principio activo${skipped ? ` · ${skipped} pendiente(s) (sin conexión)` : ''}`, 'ok', 4500);
  if (curId && store.drugs.get(curId)?.mergedInto) openDrug(curId, { fromHash: true });
  else if (curId) fillForm(store.drugs.get(curId));
  ctx.renderList(); ctx.renderSidebar();
}

// ====================== Ficha ======================
export function openDrug(id, { push = false, focusTitle = false, fromHash = false } = {}) {
  let d = store.drugs.get(id);
  // Ficha unida a otra (mismo principio activo, v1.24.0): los enlaces antiguos abren la que se quedó
  if (d?.trashed && d.mergedInto && store.drugs.get(d.mergedInto) && !store.drugs.get(d.mergedInto).trashed) { id = d.mergedInto; d = store.drugs.get(id); }
  if (!d) {
    if (!store.loaded.drugs) { setTimeout(() => openDrug(id, { push, focusTitle, fromHash }), 300); return; }
    toast('Ese fármaco ya no existe', 'error');
    closeDrug();
    return;
  }
  // v1.32.0: cada ficha se abre en su perfil (enlaces desde notas, Buscar en los dos perfiles)
  if (profOf(d) !== drugProfile()) { setDrugProfile(profOf(d)); ctx.onProfile?.(); }
  const same = curId === id;
  if (!same) { saveSoon.flush(); calcSel = {}; calcOpen = false; } // v1.39.0: el peso se conserva (mismo paciente)
  curId = id;
  if (!same || focusTitle) {
    dirtyLight = false; dirtyBody = false;
    reading = !focusTitle; // v1.29.0: la ficha se abre siempre en lectura (se edita por secciones)
    notesEdit = false;
  }
  ctx.showPane('drug');
  if (!same) { fillForm(d); $('#drug-scroll').scrollTop = 0; } else renderChrome();
  $('#drug-status').textContent = '';
  if (!fromHash) ctx.pushHash(!push);
  ctx.renderList();
  if (focusTitle) $('#drug-title').focus();
  ctx.updateWakeLock();
  // Última consulta («Recientes»): como mucho una escritura cada 10 minutos por ficha
  if (!d.trashed && Date.now() - (d.lastViewedAt || 0) > 10 * 60000) { d.lastViewedAt = Date.now(); patch('drugs', id, { lastViewedAt: d.lastViewedAt }); }
}

export function closeDrug({ fromHash = false } = {}) {
  saveSoon.flush();
  curId = null;
  reading = false;
  notesEdit = false;
  bodyReady = false;
  form = null;
  editor?.hideFloating();
  if (!fromHash) ctx.pushHash(true);
  ctx.updateWakeLock();
}

/** Rellena la ficha abierta con los datos guardados (y carga «Mis notas» si hace falta) */
function fillForm(d) {
  if (!d) return;
  form = formOf(d);
  fillLists(d);
  $('#drug-title').value = d.name || '';
  requestAnimationFrame(() => fitTitle($('#drug-title')));
  const id = d.id;
  const b = drugBodyOf(id);
  bodyReady = !!b;
  showBody(b);
  if (!b) {
    $('#drug-status').textContent = 'Cargando…';
    loadDrugBody(id).then((body) => {
      if (curId !== id) return;
      bodyReady = true;
      showBody(body);
      $('#drug-status').textContent = body.stale ? 'Sin conexión · copia del dispositivo' : '';
      renderChrome();
    }, () => {
      if (curId !== id) return;
      $('#drug-status').textContent = '';
      $('#drug-content').dataset.placeholder = 'No se pudieron cargar tus notas: sin conexión. Vuelve a abrir la ficha cuando tengas internet.';
    });
  }
  renderChrome();
}
function showBody(b) {
  const c = $('#drug-content');
  c.dataset.placeholder = b ? 'Tus notas: ajustes renal/hepático, interacciones, trucos… (mismo editor que las notas)' : 'Cargando tus notas…';
  editor.setContent(b ? b.html : '');
  loadedHtml = b ? b.html : '';
}

/** Lectura / edición: igual que en las notas (toda la ficha a la vez) */
function setReading(on) {
  const d = store.drugs.get(curId);
  if (!d || d.trashed) return;
  if (notesEdit) { saveSoon.flush(); notesEdit = false; }
  if (on) {
    saveSoon.flush();
    document.activeElement?.blur?.();
    window.getSelection()?.removeAllRanges();
  }
  reading = on;
  renderChrome();
  if (!on && !d.name) $('#drug-title').focus();
  ctx.updateWakeLock();
}

/** v1.29.0: el lápiz de «Mis notas» la pone en edición sin tocar el resto de la ficha */
function setNotesEdit(on) {
  const d = store.drugs.get(curId);
  if (!d || d.trashed || !reading) return;
  if (!on) { saveSoon.flush(); document.activeElement?.blur?.(); window.getSelection()?.removeAllRanges(); }
  notesEdit = on;
  renderChrome();
  if (on) {
    const det = document.querySelector('#drug-wrap details[data-sec=notes]');
    det.open = true;
    if (bodyReady) setTimeout(() => { $('#drug-content').focus(); det.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 30);
  }
  ctx.updateWakeLock();
}
/** Lápiz o «＋» de una sección de la ficha abierta */
function sectionEdit(ed, add) {
  const id = curId;
  const d = store.drugs.get(id);
  if (!d || d.trashed) return;
  saveSoon.flush();
  if (!reading) setReading(true); // «Editar todo» abierto: se guarda y se vuelve a lectura antes
  if (add === 'regs') return editReg(id, null);
  if (add === 'pres') return editPres(id, { addNew: true });
  if (add) ed = add; // v1.36.0: «＋» de una sección vacía = su editor
  if (ed === 'head') return editHead(id);
  if (ed === 'tags') return editTags(id);
  if (ed === 'regs') return editRegs(id);
  if (ed.startsWith('reg:')) { const i = (d.regimens || []).findIndex((r) => r.id === ed.slice(4)); return i >= 0 ? editReg(id, i) : null; }
  if (ed === 'pres') return editPres(id);
  if (['obs', 'observations', 'contraindications', 'compat'].includes(ed)) return editList(id, ed);
  if (ed === 'res') return editRes(id);
  if (ed === 'tables') return editTables(id);
  if (ed === 'notes') return setNotesEdit(true);
  return null;
}
/** Tras guardar desde un editor de sección: repinta la ficha (si está abierta), la lista y la barra lateral */
function refreshDrug(id) {
  if (curId === id) {
    const d = store.drugs.get(id);
    if (!d) return;
    form = formOf(d);
    fillLists(d);
    if ($('#drug-title').value !== (d.name || '')) { $('#drug-title').value = d.name || ''; fitTitle($('#drug-title')); }
    renderChrome();
    renderInfo(d);
  }
  ctx.renderList(); ctx.renderSidebar();
}
function toggleToc() {
  if (!curId || !bodyReady) return;
  const on = editor.toggleTocBlock();
  dirtyBody = true;
  saveSoon.cancel();
  saveNow();
  toast(on ? (editor.headings().length ? 'Índice añadido ✓' : 'Índice añadido: usa «Título 1/2/3» y se rellenará solo') : 'Índice quitado', 'ok', 2500);
}

/** Cabecera, avisos y secciones de la ficha abierta según lectura / edición */
function renderChrome() {
  const d = store.drugs.get(curId);
  if (!d) return;
  const trashed = !!d.trashed;
  const rd = reading || trashed;
  if (trashed) notesEdit = false;
  const wrap = $('#drug-wrap');
  wrap.classList.toggle('readonly', rd && !notesEdit);
  wrap.classList.toggle('in-trash', trashed);
  wrap.classList.toggle('notes-edit', notesEdit);
  wrap.classList.toggle('no-body', !bodyReady); // «Mis notas» aún no ha cargado: sin barra de formato
  wrap.classList.toggle('reading', rd);
  wrap.classList.toggle('editing-form', !rd);
  editor.setReadOnly((rd && !notesEdit) || !bodyReady);
  $('#drug-title').readOnly = rd;
  $('#drug-title').tabIndex = rd ? -1 : 0;
  const eb = $('#drug-edit');
  // v1.29.0: «Editar» ya no está en la cabecera (cada sección tiene su lápiz; «Editar todo» en ⋯). Aquí solo «✓ Listo».
  eb.classList.toggle('hidden', trashed || (rd && !notesEdit));
  eb.classList.add('primary');
  eb.title = 'Terminar de editar';
  eb.setAttribute('aria-label', eb.title);
  eb.querySelector('.ico').replaceChildren(icon('check'));
  eb.querySelector('.lbl').textContent = 'Listo';
  const path = drugPathText(d.folderId);
  $('#drug-folder').replaceChildren(icon('folder'), ` ${path || 'Sin carpeta'}`);
  const fav = $('#drug-fav');
  fav.classList.toggle('on', !!d.favorite);
  fav.classList.toggle('hidden', trashed);
  fav.title = d.favorite ? 'Quitar de favoritos' : 'Añadir a favoritos';
  $('#drug-review').classList.toggle('hidden', d.reviewed !== false || trashed);
  $('#drug-trash').classList.toggle('hidden', !trashed);
  renderBrands();
  renderScopes();
  renderCalcs();
  renderCalc(d);
  renderFluids();
  renderPres();
  renderRegs();
  renderLists();
  renderRes();
  renderTables(d);
  renderSource();
  applySections();
  renderBacklinks();
  renderInfo(d);
}

// ---------- Etiquetas (v1.31.0; antes «ámbito»): chips de color bajo el nombre ----------
function renderScopes() {
  const d = store.drugs.get(curId);
  const box = $('#drug-scopes');
  const cur = tagsOf(d);
  box.classList.toggle('hidden', !!d.trashed && !cur.length && !validKg(kg));
  // v1.39.0: el peso del paciente (el mismo en todas las fichas) como chip: tocar = asistente; × = borrar
  const kgChip = validKg(kg) ? el('span', { class: 'kg-chip' },
    el('button', { class: 'kg-chip-main', type: 'button', 'data-calc': 'open', title: 'Peso del paciente (para todas las fichas). Toca para calcular' }, `Peso ${fmt(kg)} kg`),
    el('button', { class: 'kg-chip-x', type: 'button', 'data-calc': 'kg-clear', title: 'Borrar el peso', 'aria-label': 'Borrar el peso' }, '×')) : null;
  // v1.39.0: ficha idéntica en adulto y pediátrico (sin etiqueta «Pediátrico»: solo cambia el selector Adulto/Pediátrico)
  box.replaceChildren(...[kgChip, ...cur.map((t) => tagChip(t)),
    d.trashed ? null : el('button', { class: `chip scope-ed ${isRd() ? 'sec-ed' : ''}`, type: 'button', 'data-ed': 'tags', title: 'Editar las etiquetas', 'aria-label': 'Editar las etiquetas' }, icon('pencil'), cur.length ? null : ' Etiquetas')].filter(Boolean));
}

// ---------- Sueros compatibles (chips) ----------
function renderFluids() {
  const d = store.drugs.get(curId);
  const box = $('#drug-fluids');
  const rd = isRd();
  const cur = rd ? (d.fluids || []) : form.fluids;
  box.classList.toggle('hidden', rd && !cur.length);
  const chips = cur.map((f, i) => el('span', { class: 'fluid-chip' }, icon('droplet'), f,
    rd ? null : el('button', { class: 'x', type: 'button', 'aria-label': `Quitar ${f}`, onclick: () => { form.fluids.splice(i, 1); changedLight(); renderFluids(); } }, '×')));
  let input = null;
  if (!rd) {
    input = el('input', { list: 'drug-fluid-dl', placeholder: '＋ suero (SSF, SG5 %…)', autocomplete: 'off', maxlength: 40, enterkeyhint: 'done' });
    const add = () => {
      const v = input.value.split(/[,;]+/).map((x) => x.trim()).filter(Boolean);
      input.value = '';
      const [next, n] = mergeList(form.fluids, v);
      if (n) { form.fluids = next; changedLight(); renderFluids(); $('#drug-fluids input')?.focus(); }
    };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(); } });
    input.addEventListener('change', () => { if (input.value.trim()) add(); });
  }
  box.replaceChildren(...[el('span', { class: 'drug-lbl' }, 'Sueros:'), el('div', { class: 'chips' }, ...chips), input].filter(Boolean));
}

// ---------- Observaciones, contraindicaciones, compatibilidad en Y ----------
function renderLists() {
  const d = store.drugs.get(curId);
  const rd = isRd();
  for (const k of LISTS) {
    const items = d[k] || [];
    const ul = document.querySelector(`#drug-wrap ul.dlist[data-list="${k}"]`);
    ul.replaceChildren(...items.map((x) => el('li', {}, x)));
    ul.classList.toggle('hidden', !rd);
    listBox(k).classList.toggle('hidden', rd);
    // v1.36.0: observaciones y contraindicaciones van en la misma sección (cada una con su subtítulo)
    const sub = document.querySelector(`#drug-wrap .dsub[data-sub="${k}"]`);
    if (sub) sub.classList.toggle('hidden', rd && !items.length);
  }
  $('#drug-compat-lbl').classList.toggle('hidden', rd && (!(d.compat || []).length || !(d.fluids || []).length));
}

// ---------- Fuente ----------
function renderSource() {
  const d = store.drugs.get(curId);
  const box = $('#drug-source');
  if (isRd()) {
    const s = d.source || {};
    box.classList.toggle('hidden', !s.text && !s.url);
    box.replaceChildren(...(s.text || s.url ? [el('span', { class: 'muted' }, 'Fuente: '),
      s.url ? el('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer' }, s.text || s.url) : el('span', {}, s.text)] : []));
    return;
  }
  box.classList.remove('hidden');
  const t = el('input', { type: 'text', placeholder: 'Fuente (p. ej. Chuletario de Urgencias · C. M. Prados Arredondo)', value: form.source.text, maxlength: 200, oninput: (e) => { form.source.text = e.target.value; changedLight(); } });
  const u = el('input', { type: 'url', placeholder: 'https://…', value: form.source.url, maxlength: 500, oninput: (e) => { form.source.url = e.target.value.trim(); changedLight(); } });
  box.replaceChildren(el('div', { class: 'src-edit' }, el('label', { class: 'rf' }, 'Fuente', t), el('label', { class: 'rf' }, 'Enlace', u)));
}

// ---------- Secciones plegables (se recuerda en este dispositivo si están abiertas) ----------
const SEC_KEY = 'drfolio.drugSecs';
const secState = () => { try { return JSON.parse(localStorage.getItem(SEC_KEY)) || {}; } catch { return {}; } };
function applySections() {
  const st = secState();
  const d = store.drugs.get(curId);
  const rd = isRd();
  const empty = d ? secEmpty(d) : {};
  for (const det of document.querySelectorAll('#drug-wrap details.dsec')) {
    const k = det.dataset.sec;
    const e = rd && !!empty[k];
    det.classList.toggle('empty', e);
    const open = rd ? (!e && (st[k] ?? SEC_OPEN[k] ?? false)) : true;
    det.dataset.set = open ? '1' : '0'; // para no guardar como preferencia lo que abre o cierra el programa
    det.open = open;
  }
  renderCounts(d);
}
// v1.36.0: Presentaciones, Tablas e Indicaciones empiezan abiertas; el resto, plegado (se recuerda en drfolio.drugSecs)
const SEC_OPEN = { pres: true, tables: true, regs: true };
/** Secciones sin nada (en lectura salen como una fila fina con «＋», en su sitio) */
function secEmpty(d) {
  const notesTxt = drugBodyOf(d.id)?.text?.trim();
  return {
    pres: !(d.presentations || []).length,
    tables: !tablesOf(d).length,
    regs: !(d.regimens || []).length,
    obs: !(d.observations || []).length && !(d.contraindications || []).length,
    compat: !(d.fluids || []).length && !(d.compat || []).length,
    res: !(d.resources || []).length && !inheritedRes(d).length,
    notes: !notesEdit && (!(d.bodyAt > 0) || (bodyReady && !notesTxt))
  };
}
/** Nº de elementos junto al título de cada sección (se ve aunque esté plegada) */
function renderCounts(d) {
  if (!d) return;
  const own = (d.resources || []).length + inheritedRes(d).reduce((s, g) => s + g.items.length, 0);
  const notesTxt = drugBodyOf(d.id)?.text?.trim();
  const n = {
    regs: (d.regimens || []).length, pres: (d.presentations || []).length,
    obs: (d.observations || []).length + (d.contraindications || []).length,
    compat: (d.fluids || []).length + (d.compat || []).length, res: own, tables: tablesOf(d).length, notes: d.bodyAt > 0 && notesTxt !== '' ? '✎' : 0
  };
  for (const x of document.querySelectorAll('#drug-wrap .dsec-n')) {
    const v = isRd() ? n[x.dataset.n] : 0;
    x.textContent = v ? String(v) : '';
  }
}

function renderInfo(d) {
  $('#drug-info').textContent = [
    `Creada: ${longDate(d.createdAt)}`, `Modificada: ${longDate(d.updatedAt)}`,
    d.lastViewedAt ? `Consultada: ${longDate(d.lastViewedAt)}` : null,
    d.importedAt ? `Importada: ${longDate(d.importedAt)}` : null,
    d.reviewed !== false && d.reviewedAt ? `Revisada: ${longDate(d.reviewedAt)}` : null
  ].filter(Boolean).join(' · ');
}

// ---------- Nombres comerciales ----------
function renderBrands() {
  const rd = $('#drug-wrap').classList.contains('reading');
  const chips = form.brands.map((b, i) => el('span', { class: 'chip' }, b,
    rd ? null : el('button', { class: 'x', type: 'button', 'aria-label': `Quitar ${b}`, onclick: () => { form.brands.splice(i, 1); changedLight(); renderBrands(); } }, '×')));
  if (rd && !chips.length) chips.push(el('span', { class: 'muted small' }, 'Sin nombres comerciales'));
  $('#drug-brand-chips').replaceChildren(...chips);
  if (!rd) renderPres(); // las marcas se pueden asignar a cada presentación
}
function addBrands(raw) {
  const input = $('#drug-brand-input');
  input.value = '';
  const names = String(raw).split(/[,;\n]+/).map((s) => s.replace(/\s+/g, ' ').trim().slice(0, 80)).filter(Boolean);
  const [next, n] = mergeList(form.brands, names);
  if (!n) return;
  form.brands = next;
  changedLight();
  renderBrands();
}

// ---------- Presentaciones ----------
function renderPres() {
  const d = store.drugs.get(curId);
  if (!d || !form) return;
  const rd = isRd();
  const list = $('#drug-pres-list');
  list.classList.toggle('hidden', !rd);
  $('#drug-pres-rows').classList.toggle('hidden', rd);
  $('#drug-add-pres').classList.toggle('hidden', rd);
  // Lectura: cada presentación con sus marcas debajo (p. ej. 37,5/325 mg comp · Zaldiar · Pazital)
  // v1.26.0: agrupadas por vía de administración (Oral, IV, IM, SC, Inhalada, Tópica…; presGroup en drugbody.js)
  const chip = (x) => el('span', { class: `pres-chip ${x.b.length ? 'has-brands' : ''}`, title: x.full.join('\n') }, el('span', {}, x.p),
    x.b.length ? el('span', { class: 'pres-brands' }, x.b.join(' · ')) : null);
  /** v1.34.2: «Apiretal 100 mg/ml sol. oral» con la marca Apiretal → «100 mg/ml sol. oral» + Apiretal debajo; las iguales se juntan */
  // v1.39.3: las que juntan varias formas («1 g comp., comp. efervescentes, sobres») se ven separadas, cada una en su
  // forma, con las marcas de la original (salvo que tenga una forma elegida a mano)
  const origOf = new Map(), parts = [], partInfo = [];
  for (const p of d.presentations || []) {
    const ov = presInfoOf(d, p);
    const ps = ov.f ? [p] : presSplit(p);
    for (const x of ps) { parts.push(x); origOf.set(x, p); if (x !== p && ov.g) partInfo.push({ p: x, g: ov.g }); }
  }
  const view = { ...d, presentations: parts, presInfo: [...(d.presInfo || []), ...partInfo] };
  const chips = (items) => {
    const out = [];
    for (const x0 of items) {
      const p = x0, o = origOf.get(x0) || x0;
      const b = presBrandsOf(d, o);
      const shown = presShort(p, d.name, b);
      const k = norm(shown).replace(/[.,;:]/g, ' ').replace(/\s+/g, ' ').trim(); // «200 mg, sobres» = «200 mg sobres»
      // v1.40.1: «500 mg comp.» y «500 mg cáps.» → un solo chip «500 mg comp./cáps.» (misma dosis, se da igual)
      const cc = /^(\S+ \S+) (comp|caps)$/.exec(k);
      const prev = out.find((x) => x.k === k) || (cc ? out.find((x) => x.cc && x.cc[1] === cc[1] && x.cc[2] !== cc[2]) : null);
      if (prev) {
        if (prev.k !== k && !prev.both) { prev.both = true; prev.p = `${prev.cc[1]} comp./cáps.`; }
        for (const x of b) if (!prev.b.includes(x)) prev.b.push(x); if (!prev.full.includes(o)) prev.full.push(o); continue;
      }
      out.push({ k, cc, p: shown, b: [...b], full: [o] });
    }
    return out.map(chip);
  };
  if (rd) {
    const groups = presByGroup(view);
    list.classList.toggle('grouped', groups.length > 0);
    // La vía se indica siempre, también si solo hay una (v1.26.1)
    // v1.39.1: dentro de cada vía, por forma (jarabes, comprimidos, sobres…) y de menor a mayor dosis; el subtítulo
    // de la forma solo sale si en esa vía hay más de una
    list.replaceChildren(...groups.map((g) => {
      const subs0 = presSubgroups(g.items, view);
      // v1.40.1: comprimidos y cápsulas juntos (a igual dosis se dan igual): un solo apartado, de menor a mayor dosis
      const ci = subs0.findIndex((x) => x.label === 'Comprimidos'), ki = subs0.findIndex((x) => x.label === 'Cápsulas');
      const subs = ci >= 0 && ki >= 0 ? subs0.filter((_, i) => i !== ki).map((x, i) => (i === ci ? { label: 'Comprimidos y cápsulas',
        items: [...x.items, ...subs0[ki].items].map((p, j) => ({ p, j, a: presAmount(p) })).sort((u, v) => u.a - v.a || u.j - v.j).map((u) => u.p) } : x)) : subs0;
      return el('div', { class: 'pres-group' }, el('div', { class: 'pres-glabel' }, g.group),
        // v1.39.2: el subtítulo de la forma sale siempre que se sabe (p. ej. Rectal → Supositorios)
        ...(subs.length > 1 || (subs[0] && subs[0].label !== 'Otras')
          ? subs.map((sg) => el('div', { class: 'pres-sub' }, el('div', { class: 'pres-slabel' }, sg.label), el('div', { class: 'pres-gitems' }, ...chips(sg.items))))
          : [el('div', { class: 'pres-gitems' }, ...chips(subs[0]?.items || g.items))]));
    }));
  }
  else $('#drug-pres-rows').replaceChildren(...form.pres.map(presRow));
  $('#drug-pres-dl').replaceChildren(...presList().map((p) => el('option', { value: p })));
}
/** Texto de una presentación sin el nombre comercial ni el principio activo delante (solo para mostrarla; v1.34.2):
 *  «Apiretal 100 mg/ml sol. oral» (marca Apiretal) → «100 mg/ml sol. oral» · «Paracetamol 650 mg comp.» → «650 mg comp.» */
function presShort(p, name, brands) {
  let t = str(p).replace(/\s*®\s*/g, ' ').replace(/\s+/g, ' ').trim();
  const starts = (w) => { const n = norm(t); const k = norm(w).trim(); return k && n.startsWith(k) && /[\s,.:-]/.test(t.charAt(k.length) || ' '); };
  for (const b of [...brands].sort((a, z) => z.length - a.length)) if (starts(b)) { t = t.slice(b.length).replace(/^[\s,.:-]+/, ''); break; }
  const nameTokens = new Set(norm(name).split(/[^a-z0-9]+/).filter((w) => w.length > 2));
  let words = t.split(' ');
  while (words.length > 1 && nameTokens.has(norm(words[0]).replace(/[^a-z0-9]/g, '')) && !/\d/.test(words[0])) words = words.slice(1);
  // v1.39.2: «sup» se lee como supositorio (no suspensión: esa es «susp»)
  const full = (x) => x.replace(/\bsup\b\.?/gi, 'supositorio').replace(/\bsups\b\.?/gi, 'supositorios');
  const out = words.join(' ').trim();
  return full(out && /\d/.test(out) ? out : str(p).replace(/\s*®\s*/g, ' ').trim());
}

/** Fila editable: presentación + marcas que la tienen (toca una marca para asignarla) */
function presRow(row, i) {
  const inp = el('input', { type: 'text', value: row.p, placeholder: 'p. ej. 37,5/325 mg comp · 1 amp = 1 mL = 1 mg', maxlength: 150, autocomplete: 'off', 'aria-label': `Presentación ${i + 1}` });
  inp.addEventListener('input', () => { row.p = inp.value; changedLight(); });
  inp.addEventListener('change', () => $('#drug-pres-dl').replaceChildren(...presList().map((p) => el('option', { value: p }))));
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addPres(); } });
  const chips = form.brands.map((b) => {
    const on = row.b.includes(b);
    return el('button', { type: 'button', class: `chip toggle ${on ? 'on' : ''}`, 'aria-pressed': String(on), title: on ? `Quitar ${b}` : `Esta presentación es de ${b}`,
      onclick: () => { const k = row.b.indexOf(b); if (k >= 0) row.b.splice(k, 1); else row.b.push(b); changedLight(); renderPres(); } }, on ? icon('check') : null, b);
  });
  return el('div', { class: 'pres-row' },
    el('div', { class: 'pres-row-top' }, inp,
      el('button', { class: 'icon-btn', type: 'button', title: 'Quitar esta presentación', 'aria-label': 'Quitar esta presentación', onclick: () => { form.pres.splice(i, 1); changedLight(); renderPres(); } }, icon('x'))),
    form.brands.length ? el('div', { class: 'pres-row-brands' }, el('span', { class: 'muted small' }, 'Marca:'), ...chips)
      : el('div', { class: 'muted small' }, 'Añade arriba los nombres comerciales para indicar de cuál es cada presentación.'));
}
function addPres() {
  form.pres.push({ p: '', b: [] });
  changedLight();
  renderPres();
  const inputs = $('#drug-pres-rows').querySelectorAll('input');
  inputs[inputs.length - 1]?.focus();
}
const presList = () => (form?.pres || []).map((r) => String(r.p || '').replace(/\s+/g, ' ').trim()).filter(Boolean);
/** Para guardar: solo presentaciones con nombre y marcas que sigan existiendo */
const presBrandsList = () => (form?.pres || []).map((r) => ({ p: String(r.p || '').replace(/\s+/g, ' ').trim(), b: r.b.filter((b) => form.brands.includes(b)) }))
  .filter((r) => r.p && r.b.length);

// ---------- Pautas ----------
function renderRegs() {
  const d = store.drugs.get(curId);
  const rd = $('#drug-wrap').classList.contains('reading');
  const box = $('#drug-regs');
  const name = rd ? d.name : $('#drug-title').value.trim();
  const regs = rd ? (d.regimens || []) : form.regimens;
  $('#drug-add-reg').classList.toggle('hidden', rd);
  if (!regs.length) {
    box.replaceChildren(el('p', { class: 'muted small' }, rd ? 'Sin indicaciones. Toca «＋ Indicación» para añadir la primera.' : 'Añade una indicación con su tipo (Bolo, Perfusión, IM…) y la dosis tal cual; los campos detallados son opcionales.'));
    return;
  }
  box.classList.toggle('reading-regs', rd);
  box.replaceChildren(...(rd ? groupRegs(regs).map((g) => regGroupView(name, g)) : regs.map((r, i) => regForm(r, i, regs.length))));
}

/** Lectura (v1.24.0): las indicaciones seguidas con el mismo título se agrupan y cada pauta es UNA fila
 *  [tipo] dosis … [copiar]. La línea del informe ya no se pinta (repetía nombre + presentación + dosis):
 *  es lo que copia el botón y se ve al dejar el ratón encima. */
function groupRegs(regs) {
  const out = [];
  for (const r of regs) {
    const k = norm(r.indication || '').trim();
    const last = out[out.length - 1];
    if (last && k && last.k === k) last.items.push(r);
    else out.push({ k, title: r.indication || '', items: [r] });
  }
  return out;
}
/** «IV lenta diluida…» → IV · «Intranasal con MAD» → Intranasal · «IM en el muslo» → IM */
function routeType(route) {
  const r = str(route).trim();
  if (!r) return '';
  if (regType(r)) return regType(r);
  const w = r.split(/[\s(/,;]+/).filter(Boolean);
  for (let n = Math.min(3, w.length); n >= 1; n--) { const t = regType(w.slice(0, n).join(' ')); if (t) return t; }
  return '';
}
function regGroupView(name, g) {
  return el('div', { class: 'regg' },
    g.title ? el('div', { class: 'regg-title' }, g.title) : null,
    ...g.items.map((r) => regView(name, r)));
}
/** Pauta en lectura (v1.28.0): [tipo] dosis bien legible, dosis máxima destacada y un botón Copiar grande
 *  que copia la línea de tratamiento completa (lineOf: nombre + presentación + dosis…) */
function regView(name, r) {
  const dd = store.drugs.get(curId);
  const calcs = calcListOf(r);
  // v1.39.0: con el peso, Copiar = la línea calculada con lo habitual (la misma que el resultado gris de la pauta)
  const copyTxt = () => {
    const e = calcs[0];
    const x = e && (!needsKg(e.c) || validKg(kg)) ? resolveCalc(dd, { r, key: e.key, c: e.c }).x : null;
    return (x && !x.needFreq && !x.noBracket && calcLine(dd?.name, r, e.c, x, kg)) || lineOf(dd?.name, r);
  };
  const line = copyTxt();
  // v1.40.1: en el pediátrico, una pauta por peso solo se copia con el peso (la dosis que hay que dar, como en adulto)
  const needW = () => profOf(dd) === 'ped' && calcs.length && needsKg(calcs[0].c) && !validKg(kg);
  const type = r.type || '';
  const route = str(r.route).trim();
  const perKgTxt = !str(r.dose).trim() && hasPerKg(r) ? `${fmt(parseNum(r.perKg))} ${str(r.perKgUnit) || 'mg'}/kg` : '';
  // v1.40.1: pauta con cálculo estructurado y texto generado → como en adulto: «80-90 mg/kg/día · cada 12 h · 10 días» y el máximo aparte
  const sc = structuredCalc(r) ? normCalc(r.calc) : null;
  const gen = !!sc && str(r.text).trim() === calcText(sc);
  const main = gen ? [calcAmountText(sc), calcFreqText(sc, { all: true }), sc.duration].filter(Boolean).join(' · ') : str(r.text).trim() || [r.dose || perKgTxt, r.freq, r.duration].map((x) => str(x).trim()).filter(Boolean).join(' · ') || calcDesc(normCalc(r.calc)) || route;
  const brands = r.pres ? presBrandsOf(dd, r.pres) : [];
  const chip = type || (route.length <= 14 ? route : routeType(route) || route.split(/[\s(/,]+/)[0]);
  const nr = norm(route), nc = norm(chip);
  const routeSaid = !route || main === route || nr === nc || (nr.includes(nc.slice(0, 6)) && route.split(/\s+/).length <= 2);
  const max = gen ? [sc.maxDose ? `${sc.maxDose}/toma` : '', sc.maxDay ? `${sc.maxDay}/día` : ''].filter(Boolean).join(' · ') : maxText(r, main);
  const meta = [
    routeSaid ? '' : route,
    brands.length ? `${r.pres}: ${brands.join(' · ')}` : ''
  ].filter(Boolean);
  const slug = chip ? typeSlug(type || routeType(route)) : '';
  // v1.39.0: icono de calculadora en cada pauta calculable (abre el asistente con esa indicación) y, con el peso,
  // el resultado con lo habitual en gris: «→ 5,3 ml c/8 h»
  const calcBtns = calcs.length ? el('div', { class: 'reg-calcs' }, ...calcs.map((e) => {
    const x = !needsKg(e.c) || validKg(kg) ? resolveCalc(dd, { r, key: e.key, c: e.c }).x : null;
    const capped = x && (x.cappedDose || x.cappedDay);
    return el('button', { class: `reg-calc ${x ? '' : 'nokg'} ${capped ? 'capped' : ''} ${calcOpen && calcSel.key === e.key ? 'on' : ''}`, type: 'button', 'data-calc': `reg:${e.key}`,
      title: 'Calcular la dosis de esta indicación', 'aria-label': `Calcular la dosis${e.label ? ` (${e.label})` : ''}` },
    icon('calculator'), calcs.length > 1 && e.label ? el('span', { class: 'rc-lbl' }, e.label) : null,
    x ? el('span', { class: 'rc-res' }, `→ ${doseShort(x)}`, capped ? el('span', { class: 'cap-warn' }, ' · máx.') : null)
      : el('span', { class: 'rc-res' }, calcs.length > 1 ? '' : 'Calcular', defDose(e.c) ? el('span', { class: 'rc-def', title: 'Dosis que usa la calculadora: la tuya (☆), la habitual de la guía o la media del rango' }, `${calcs.length > 1 ? '' : ' · '}${defDose(e.c)}`) : null));
  })) : null;
  const tabs = !calcs.length && tableOnly(r) ? tablesOf(dd).filter((t) => !t.regId || t.regId === r.id) : [];
  const tabLine = tabs.length ? el('button', { class: 'reg-tabline', type: 'button', onclick: () => ctx.openImage(tabs[0].fileId, tabs[0].title) },
    icon('table'), ' Dosis por tramos: ver tabla por peso') : null;
  return el('div', { class: `reg ${slug ? `t-${slug}` : ''} ${calcOpen && calcs.some((e) => e.key === calcSel.key) ? 'calc-on' : ''}`, 'data-reg': r.id },
    el('div', { class: 'reg-body' },
      el('div', { class: 'reg-main' },
        chip ? el('span', { class: `reg-type ${slug ? `t-${slug}` : ''}` }, chip) : null,
        el('span', { class: 'reg-text' }, markMax(main || line))),
      max ? el('div', { class: 'reg-max' }, icon('triangle-alert'), ` Máx. ${max}`) : null,
      calcBtns, tabLine,
      meta.length ? el('div', { class: 'reg-meta' }, meta.join(' · ')) : null,
      r.lineAuto === false && str(r.line).trim() ? el('div', { class: 'reg-meta reg-custom' }, icon('copy'), ` ${str(r.line).trim()}`) : null),
    ...regResLinks(r),
    el('button', {
      class: 'reg-copy big', type: 'button', title: `Copiar: ${line}`, 'aria-label': `Copiar: ${line}`,
      onclick: (e) => (needW() ? askWeight(calcs[0].key) : copyLine(copyTxt(), e.currentTarget))
    }, icon('copy'), el('span', {}, 'Copiar')),
    el('button', { class: 'icon-btn reg-ed sec-ed', type: 'button', 'data-ed': `reg:${r.id}`, title: 'Editar esta indicación', 'aria-label': 'Editar esta indicación' }, icon('pencil')));
}
/** v1.40.1: dosis que usará la calculadora por defecto: «85 mg/kg/día» (☆ si es la tuya); nada en tramos */
function defDose(c) {
  if (!c || c.per === 'tramos') return '';
  const v = pickAmount(c, defaultLevel(c));
  return `${fmt(v)} ${c.unit}${c.per === 'dosis fija' ? '' : `/${c.per}`}${c.userDef ? ' ☆' : ''}`;
}
/** Dosis máxima de la pauta: el campo «máx» (si la dosis no la dice ya) */
const MAX_RE = /\b(m[aá]x(?:\.|imo|ima)?)(\s*:?\s*)([^;\n)]+)/gi;
function maxText(r, main) {
  const m = str(r.max).trim().replace(/^m[aá]x(\.|imo|ima)?\s*:?\s*/i, '');
  if (!m) return '';
  return norm(main).includes(norm(m)) ? '' : m;
}
/** Resalta «máx …» dentro del texto de la dosis (sin innerHTML) */
function markMax(text) {
  const t = str(text);
  const frag = document.createDocumentFragment();
  let last = 0;
  for (const m of t.matchAll(MAX_RE)) {
    frag.append(t.slice(last, m.index), el('mark', { class: 'reg-maxhl' }, m[0]));
    last = m.index + m[0].length;
  }
  frag.append(t.slice(last));
  return frag;
}

function regForm(r, i, total) {
  const lineBox = el('textarea', { class: 'reg-line-edit', rows: 2, placeholder: 'Línea para el informe' });
  const regen = el('button', { class: 'btn sm', type: 'button', title: 'Volver a generar la línea a partir de los campos' }, '↺ Generar de los campos');
  const sync = () => {
    if (r.lineAuto !== false) lineBox.value = genLine($('#drug-title').value.trim(), r);
    regen.classList.toggle('hidden', r.lineAuto !== false);
  };
  lineBox.addEventListener('input', () => { r.lineAuto = false; r.line = lineBox.value; regen.classList.remove('hidden'); changedLight(); });
  regen.addEventListener('click', () => { r.lineAuto = true; r.line = ''; sync(); changedLight(); });
  const mk = ([k, label, ph]) => {
    const inp = el('input', { type: 'text', value: r[k] || '', placeholder: ph, autocomplete: 'off', maxlength: k === 'indication' ? 200 : 120,
      list: k === 'route' ? 'drug-route-dl' : k === 'freq' ? 'drug-freq-dl' : k === 'pres' ? 'drug-pres-dl' : null });
    inp.addEventListener('input', () => { r[k] = inp.value; sync(); changedLight(); });
    return el('label', { class: `rf rf-${k}` }, label, inp);
  };
  const fields = [mk(REG_FIELDS[0])];
  const typeIn = el('input', { type: 'text', value: r.type || '', placeholder: 'Bolo, Perfusión, IM…', list: 'drug-type-dl', autocomplete: 'off', maxlength: 30 });
  typeIn.addEventListener('input', () => { r.type = regType(typeIn.value) || typeIn.value.trim(); changedLight(); });
  const textIn = el('textarea', { rows: 2, placeholder: 'Dosis tal cual (p. ej. 0,6-1 mg IV cada 3-5 min, máx 3 mg)' });
  textIn.value = r.text || '';
  textIn.addEventListener('input', () => { r.text = textIn.value; sync(); changedLight(); });
  fields.push(el('label', { class: 'rf rf-type' }, 'Tipo', typeIn), el('label', { class: 'rf rf-text' }, 'Dosis (texto)', textIn));
  const more = el('details', { class: 'reg-more', open: hasDetail(r) }, el('summary', {}, 'Campos detallados (opcional): vía, dosis, frecuencia, máx…'),
    el('div', { class: 'reg-grid' }, REG_FIELDS.slice(1).map(mk)));
  sync();
  const mv = (dir) => { const a = form.regimens; [a[i], a[i + dir]] = [a[i + dir], a[i]]; changedLight(); renderRegs(); };
  return el('div', { class: 'reg reg-edit' },
    el('div', { class: 'reg-tools' }, el('b', {}, `Indicación ${i + 1}`), el('span', { class: 'spacer' }),
      i > 0 ? el('button', { class: 'icon-btn', type: 'button', title: 'Subir', 'aria-label': 'Subir', onclick: () => mv(-1) }, icon('arrow-up')) : null,
      i < total - 1 ? el('button', { class: 'icon-btn', type: 'button', title: 'Bajar', 'aria-label': 'Bajar', onclick: () => mv(1) }, icon('arrow-down')) : null,
      el('button', { class: 'icon-btn', type: 'button', title: 'Quitar esta pauta', 'aria-label': 'Quitar esta pauta', onclick: async () => {
        if (!await confirm('Quitar pauta', `¿Quitar «${r.indication || `Pauta ${i + 1}`}»?`, { okLabel: 'Quitar', danger: true })) return;
        form.regimens.splice(i, 1);
        form.resources = fixRegIds(form.resources, form.regimens); // sus enlaces se quedan, sin indicación
        changedLight(); renderRegs(); renderRes();
      } }, icon('trash-2'))),
    el('div', { class: 'reg-grid' }, fields),
    more,
    el('label', { class: 'rf rf-line' }, el('span', {}, 'Línea para el informe', el('span', { class: 'muted small' }, ' (se genera sola; puedes retocarla)')), lineBox),
    el('div', { class: 'reg-actions' }, regen,
      el('button', { class: 'btn sm primary reg-copy', type: 'button', onclick: (e) => copyLine(lineBox.value, e.currentTarget) }, icon('copy'), ' Copiar')));
}

function addRegimen() {
  form.regimens.push({ id: regId(), indication: '', type: '', text: '', pres: '', route: '', dose: '', freq: '', duration: '', max: '', line: '', lineAuto: true });
  changedLight();
  renderRegs();
  renderRes(); // la nueva indicación aparece en el selector de los enlaces
  const last = $('#drug-regs').lastElementChild;
  last?.querySelector('input')?.focus();
  last?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

// ---------- Tablas por peso (v1.33.0): imágenes; tocar = ampliar (visor con zoom) ----------
function renderTables(d) {
  const list = tablesOf(d);
  const sec = $('#drug-tables-sec');
  sec.classList.toggle('hidden', !isRd()); // en «Editar todo» no se editan aquí
  const box = $('#drug-tables');
  const id = d.id;
  box.replaceChildren(...list.map((t) => {
    const img = el('img', { alt: t.title || 'Tabla por peso', loading: 'lazy', decoding: 'async' });
    fileUrl(t.fileId).then((u) => { if (curId === id) img.src = u; }, () => { img.replaceWith(el('span', { class: 'muted small' }, 'No se pudo cargar la imagen (¿sin conexión?)')); });
    const src = t.source || {};
    return el('figure', { class: 'dtable' },
      el('button', { class: 'dtable-img', type: 'button', title: 'Ampliar', 'aria-label': `Ampliar ${t.title || 'la tabla'}`, onclick: () => ctx.openImage(t.fileId, t.title) }, img),
      el('figcaption', {}, el('span', {}, t.title || '', t.regId && regTitle(d, t.regId) ? el('b', { class: 'dtable-reg' }, ` · ${regTitle(d, t.regId)}`) : null),
        src.url ? el('a', { href: src.url, target: '_blank', rel: 'noopener noreferrer' }, src.text || 'Fuente') : src.text ? el('span', { class: 'muted' }, src.text) : null));
  }));
}

// ---------- Asistente de dosis (v1.39.0; calculadora v1.37.0): Indicación → Dosis → Frecuencia → Presentación → Resultado ----------
// Cerrado por defecto: botón «Calcular dosis» en la cabecera de «Indicaciones y dosis» o el icono de cada pauta calculable
// (abre con esa indicación). Todo viene elegido con lo habitual: con el peso, el resultado sale al momento. Cada paso
// filtra el siguiente. Igual en adulto y pediátrico. El peso es del paciente: se comparte entre fichas (chip en la
// cabecera) y se borra con la × o al volver al inicio (v1.38.0). Cálculo: drugped.js (sin DOM).
const regTitle = (d, id) => { const r = (d?.regimens || []).find((x) => x.id === id); return r ? (r.indication || '') : ''; };
/** Indicaciones calculables de la ficha: [{ r, key, c, label }] (una pauta con varias dosis por kg en el texto da varias) */
function calcRegs(d) {
  const out = [];
  (d?.regimens || []).forEach((r, i) => {
    const l = calcListOf(r);
    l.forEach((x, j) => out.push({ r, key: x.key, c: x.c, label: [r.indication || `Pauta ${i + 1}`, l.length > 1 ? (x.label || String(j + 1)) : ''].filter(Boolean).join(' · ') }));
  });
  // nombres repetidos (p. ej. varias «Dosis (Guía de Aragón)»): se añade la vía o el principio del texto
  const seen = {};
  for (const e of out) seen[e.label] = (seen[e.label] || 0) + 1;
  for (const e of out) if (seen[e.label] > 1) e.label += ` · ${e.r.type || routeOf(e.r, e.c) || calcDesc(e.c).slice(0, 24)}`;
  return out;
}
const isRate = (c) => c.per === 'kg/h' || c.per === 'kg/min';
const unitOk = (o, c) => {
  const a = norm(o.unit).replace('µg', 'mcg'), b = norm(c.unit).replace('µg', 'mcg');
  return a === b || (['mg', 'mcg', 'g', 'ng'].includes(a) && ['mg', 'mcg', 'g', 'ng'].includes(b));
};
/** ¿La presentación es de la vía de la indicación? (oral / inyectable / rectal…; sin vía conocida, todas) */
function routeFits(d, o, r, c) {
  const v = norm(`${routeOf(r, c)} ${r.type || ''}`);
  if (!v.trim()) return true;
  const g = norm(presGroup(d, o.p));
  if (/\bvo\b|oral/.test(v)) return g === 'oral';
  if (/\b(iv|im|sc|io)\b|bolo|perfus|intraven|intramus|subcut/.test(v)) return /iv|im|sc|inyect|intraven|intramus|subcut/.test(g);
  if (/rectal|\bvr\b/.test(v)) return g === 'rectal';
  if (/nebul/.test(v)) return g === 'nebulizada';
  if (/nasal/.test(v)) return g === 'intranasal';
  return true;
}
/** Frecuencias que se ofrecen: las de la indicación; si no dice ninguna, las habituales (ninguna marcada) */
function freqOptions(c) {
  if (isRate(c) || c.once) return [];
  if (c.per === 'tramos') return c.freqs;
  return c.freqs.length ? c.freqs : COMMON_FREQS;
}
/**
 * Lo elegido (o lo habitual) para una indicación: { freq, level, pres, opts, x }.
 * sel = las elecciones del asistente (solo si es la indicación abierta); sin elecciones, lo habitual.
 */
function resolveCalc(d, e, sel = calcSel.key === e.key ? calcSel : {}) {
  const { r, c } = e;
  const fo = freqOptions(c);
  const freq = fo.includes(sel.freq) ? sel.freq : (c.freq ?? null);
  const level = sel.level ?? defaultLevel(c);
  let opts = presOptions(d?.presentations || []).filter((o) => unitOk(o, c));
  const byRoute = opts.filter((o) => routeFits(d, o, r, c));
  if (byRoute.length) opts = byRoute;
  // la de la pauta va delante (salvo que la indicación tenga presentación preferida); luego la más fácil de medir
  const own = r.pres ? opts.find((o) => o.p === r.pres) : null;
  opts = rankPres(c, opts, { kg, level, freq });
  if (own && !c.presPref) opts = [own, ...opts.filter((o) => o !== own)];
  const pres = opts.find((o) => o.p === sel.pres) || opts[0] || null;
  const x = !needsKg(c) || validKg(kg) ? doseCalc(c, { kg, level, freq, pres }) : null;
  return { freq, level, pres, opts, x };
}
/** Acciones del asistente: 'toggle' (botón de la sección), 'open' (chip del peso), 'reg:KEY' (icono de una pauta), 'kg-clear' */
function calcAction(a) {
  const d = store.drugs.get(curId);
  if (!d) return;
  if (a === 'kg-clear') { kg = 0; refreshCalc(d); renderScopes(); return; }
  const list = calcRegs(d);
  if (!list.length) return;
  if (a.startsWith('reg:')) {
    const k = a.slice(4);
    if (calcOpen && calcSel.key === k) calcOpen = false;
    else { if (calcSel.key !== k) calcSel = { key: k }; calcOpen = true; }
  } else if (a === 'open') calcOpen = true;
  else calcOpen = !calcOpen;
  const det = document.querySelector('#drug-wrap details.dsec[data-sec="regs"]');
  if (calcOpen && det && !det.open) { det.dataset.set = '1'; det.open = true; }
  refreshCalc(d);
  if (calcOpen) requestAnimationFrame(() => {
    $('#drug-calc').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    const inp = $('#drug-calc .dc-weight input');
    if (inp && !validKg(kg) && matchMedia('(pointer: fine)').matches) inp.focus();
  });
}
function refreshCalc(d) { renderCalc(d); renderRegs(); }
/** v1.40.1 (pediátrico): Copiar una pauta por peso sin peso → abre la calculadora en esa indicación y pide el peso */
function askWeight(key) {
  calcSel = { key }; calcOpen = false;
  calcAction(`reg:${key}`);
  requestAnimationFrame(() => $('#drug-calc .dc-weight input')?.focus());
  toast('Escribe el peso para copiar la dosis', '', 3000);
}
function renderCalc(d) {
  const box = $('#drug-calc');
  const list = d.trashed || !isRd() ? [] : calcRegs(d);
  // botón «Calcular dosis» de la cabecera de la sección (solo si hay algo que calcular: si no, ni botón ni hueco)
  const tg = $('#drug-calc-btn');
  tg.classList.toggle('hidden', !list.length);
  tg.classList.toggle('on', calcOpen && !!list.length);
  tg.setAttribute('aria-expanded', String(calcOpen && !!list.length));
  tg.title = calcOpen ? 'Cerrar el asistente de dosis' : 'Calcular la dosis por peso';
  box.classList.toggle('hidden', !list.length || !calcOpen);
  if (!list.length || !calcOpen) { box.replaceChildren(); return; }
  const anyKg = list.some((x) => needsKg(x.c));
  if (!box.querySelector('.dc-weight')) {
    const inp = el('input', { type: 'text', inputmode: 'decimal', enterkeyhint: 'done', placeholder: '—', maxlength: 6, autocomplete: 'off', 'aria-label': 'Peso en kg' });
    inp.addEventListener('input', () => onWeight());
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') inp.blur(); });
    const step = (dlt) => { const v = Math.max(0, Math.round(((validKg(kg) ? kg : 0) + dlt) * 2) / 2); kg = validKg(v) ? v : 0; inp.value = kg ? fmt(kg) : ''; onWeight({ keep: true }); };
    box.replaceChildren(
      el('div', { class: 'dc-weight' },
        el('label', { class: 'w-in' }, el('span', {}, 'Peso'),
          el('button', { class: 'w-step', type: 'button', 'aria-label': 'Restar 0,5 kg', onclick: () => step(-0.5) }, '−'), inp,
          el('button', { class: 'w-step', type: 'button', 'aria-label': 'Sumar 0,5 kg', onclick: () => step(0.5) }, '＋'), el('span', {}, 'kg')),
        el('span', { class: 'muted small w-share' }, 'para todas las fichas')),
      el('div', { class: 'dc-steps-box' }), el('div', { class: 'dc-out' }));
  }
  box.querySelector('.dc-weight').classList.toggle('hidden', !anyKg);
  const inp = box.querySelector('.dc-weight input');
  if (document.activeElement !== inp) inp.value = kg ? fmt(kg) : '';
  const cur = list.find((x) => x.key === calcSel.key) || list[0];
  if (calcSel.key !== cur.key) calcSel = { key: cur.key };
  const { r, c } = cur;
  const st = resolveCalc(d, cur, calcSel);
  const set = (k, v) => { calcSel[k] = v; refreshCalc(d); };
  // Un paso = una fila: nº, nombre, lo elegido en pequeño y las opciones (chips si hay ≤ 4; si no, desplegable)
  const stepRow = (n, label, value, control, cls = '') => el('div', { class: `dc-step ${cls}` },
    el('div', { class: 'dc-sh' }, el('span', { class: 'dc-n' }, String(n)), el('span', { class: 'dc-lbl' }, label), value ? el('span', { class: 'dc-val' }, value) : null),
    control);
  const choose = (items, onPick, aria) => {
    if (items.length <= 4) return el('div', { class: 'dc-chips' }, ...items.map((it) => el('button', {
      type: 'button', class: `chip toggle ${it.on ? 'on' : ''} ${it.cls || ''}`, 'aria-pressed': String(!!it.on), title: it.title || it.label, onclick: () => onPick(it.v)
    }, el('span', { class: 'dc-cl' }, it.label), it.sub ? el('small', {}, it.sub) : null)));
    const s = el('select', { class: 'dc-select', 'aria-label': aria },
      ...(items.some((it) => it.on) ? [] : [el('option', { value: '' }, 'Elige…')]),
      ...items.map((it, i) => el('option', { value: String(i) }, it.sub ? `${it.label} · ${it.sub}` : it.label)));
    const on = items.findIndex((it) => it.on);
    s.value = on >= 0 ? String(on) : '';
    s.addEventListener('change', () => { if (s.value !== '') onPick(items[Number(s.value)].v); });
    return s;
  };
  const rows = [];
  let n = 0;
  // 1 · Indicación
  rows.push(stepRow(++n, 'Indicación', list.length > 1 ? '' : cur.label,
    list.length > 1 ? choose(list.map((y) => ({ v: y.key, label: y.label, on: y.key === cur.key })), (k) => { calcSel = { key: k }; refreshCalc(d); }, 'Indicación') : null));
  // 2 · Dosis (v1.39.7): editable como en el Chuletario. Viene la de la guía (o tu predeterminada); se puede escribir
  // otra, usar Mín · Habitual · Máx o el deslizador si hay rango, guardarla como tu predeterminada para esta indicación
  // (★) o volver a la de la guía (↺). Tramos de peso: el tramo; sin edición.
  const perU = `${c.unit}${c.per === 'dosis fija' ? '' : `/${c.per}`}`;
  if (c.per === 'tramos') {
    const b = bracketFor(c, kg);
    rows.push(stepRow(++n, 'Dosis', b ? `${bracketTxt(b)} → ${fmt(b.dose)} ${b.unit}` : 'por tramos de peso',
      el('div', { class: 'dc-brackets small' }, ...c.brackets.map((y) => el('span', { class: `dc-br ${y === b ? 'on' : ''}` }, `${bracketTxt(y)}: ${fmt(y.dose)} ${y.unit}${y.freq ? ` c/${fmt(y.freq)} h` : ''}`)))));
  } else {
    const lo = c.amount.lo, hi = c.amount.hi, range = hi > lo;
    const now = pickAmount(c, st.level);
    const guideTxt = `${range ? `${fmt(lo)}–${fmt(hi)}` : fmt(lo)} ${perU}`;
    const val = el('span', { class: 'dc-val' }, `${fmt(now)} ${perU}`);
    const inp = el('input', { type: 'text', inputmode: 'decimal', class: 'dc-amt', value: fmt(now), maxlength: 8, autocomplete: 'off', 'aria-label': `Dosis en ${perU}` });
    const note = el('span', { class: 'dc-amt-note small' });
    const slider = range ? el('input', { type: 'range', class: 'dc-range', min: String(lo), max: String(hi), step: String((() => { const raw = (hi - lo) / 40; const p = 10 ** Math.floor(Math.log10(raw)); return [1, 2, 2.5, 5, 10].map((k) => k * p).find((k) => k >= raw) || raw; })()), value: String(Math.min(hi, Math.max(lo, now))), 'aria-label': `Dosis en ${perU}` }) : null;
    const outTxt = (v) => (v < lo - 1e-9 || v > hi + 1e-9 ? `Fuera de la guía (${guideTxt})` : '');
    const live = (v, from) => {
      calcSel.level = v;
      val.textContent = `${fmt(v)} ${perU}`;
      if (from !== 'inp') inp.value = fmt(v);
      if (slider && from !== 'sl') slider.value = String(Math.min(hi, Math.max(lo, v)));
      note.textContent = outTxt(v); note.classList.toggle('warn', !!outTxt(v));
      renderOut(d, cur);
    };
    inp.addEventListener('input', () => { const v = parseNum(inp.value); if (v > 0) live(v, 'inp'); });
    // al salir del campo se repinta un poco después, para que el toque en «☆ Predeterminada» llegue a su botón
    inp.addEventListener('change', () => setTimeout(() => { if (curId === d.id && document.activeElement !== inp) refreshCalc(store.drugs.get(d.id) || d); }, 400));
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') inp.blur(); });
    slider?.addEventListener('input', () => live(Number(slider.value), 'sl'));
    slider?.addEventListener('change', () => refreshCalc(d));
    note.textContent = outTxt(now); note.classList.toggle('warn', !!outTxt(now));
    const isDef = c.amount.usual && Math.abs(now - c.amount.usual) < 1e-9;
    const tools = el('div', { class: 'dc-amt-row' },
      el('span', { class: 'dc-amt-box' }, inp, el('span', { class: 'small' }, perU)),
      el('button', { class: `btn sm dc-def ${c.userDef && isDef ? 'on' : ''}`, type: 'button', title: 'Usar esta dosis por defecto en esta indicación (se guarda en la ficha)', disabled: isDef && c.userDef ? '' : null,
        onclick: () => saveDoseDefault(cur, pickAmount(c, calcSel.level ?? st.level)) }, c.userDef && isDef ? '★ Tu predeterminada' : '☆ Predeterminada'),
      c.userDef ? el('button', { class: 'btn sm', type: 'button', title: `Volver a la dosis de la guía (${guideTxt})`, onclick: () => saveDoseDefault(cur, null) }, '↺ Guía') : null);
    const ctl = el('div', { class: 'dc-dose-ctl' },
      range ? choose([['min', 'Mín.'], ['usual', c.amount.usual ? (c.userDef ? 'Tuya' : 'Habitual') : 'Media'], ['max', 'Máx.']].map(([k, l]) => ({ v: k === 'usual' && !c.amount.usual ? 'mid' : k, label: l, sub: fmt(pickAmount(c, k === 'usual' && !c.amount.usual ? 'mid' : k)),
        on: st.level === k || (k === 'usual' && st.level === 'mid' && !c.amount.usual), title: `${fmt(pickAmount(c, k))} ${perU}` })), (k) => set('level', k), 'Dosis') : null,
      slider, tools,
      el('div', { class: 'dc-guide small muted' }, `Guía: ${guideTxt}`, c.userDef ? ` · tuya: ${fmt(c.amount.usual)} ${perU}` : '', ' ', note));
    const row = stepRow(++n, 'Dosis', '', ctl);
    row.querySelector('.dc-sh').append(val);
    rows.push(row);
  }
  // 3 · Frecuencia (solo las permitidas; la habitual marcada; si la pauta no dice ninguna, se ofrecen todas sin marcar)
  const fo = freqOptions(c);
  if (fo.length) {
    const val = st.freq ? `cada ${fmt(st.freq)} h${c.per === 'kg/día' ? ` · ${fmt(24 / st.freq)} ${24 / st.freq === 1 ? 'toma' : 'tomas'}/día` : ''}` : 'elige';
    rows.push(stepRow(++n, 'Frecuencia', val, choose(fo.map((h) => ({ v: h, label: `c/${fmt(h)} h`, on: h === st.freq, cls: h === c.freq && fo.length > 1 ? 'hab' : '', sub: h === c.freq && fo.length > 1 ? 'habitual' : '' })), (h) => set('freq', h), 'Frecuencia'),
      st.freq ? '' : 'need'));
  } else if (c.once) rows.push(stepRow(++n, 'Frecuencia', 'dosis única', null, 'dc-fixed'));
  else if (isRate(c)) rows.push(stepRow(++n, 'Frecuencia', 'perfusión continua', null, 'dc-fixed'));
  // 4 · Presentación (las que encajan con la unidad y la vía; primero la preferida o la más fácil de medir)
  if (st.opts.length) rows.push(stepRow(++n, 'Presentación', st.opts.length > 1 ? '' : st.pres?.p || '',
    st.opts.length > 1 ? choose(st.opts.map((o) => ({ v: o.p, label: o.p, on: st.pres?.p === o.p, cls: c.presPref && norm(o.p) === norm(c.presPref) ? 'hab' : '' })), (p) => set('pres', p), 'Presentación') : null));
  box.querySelector('.dc-steps-box').replaceChildren(...rows);
  renderOut(d, cur);
}
/** v1.39.7: guarda (o quita, con null) tu dosis predeterminada de una indicación: r.calcDef[nº de cálculo] */
function saveDoseDefault(cur, v) {
  const d = store.drugs.get(curId);
  if (!d) return;
  const i = cur.key.includes('~') ? Number(cur.key.split('~')[1]) : 0;
  const regs = (d.regimens || []).map((r) => {
    if (r.id !== cur.r.id) return r;
    const def = { ...(r.calcDef || {}) };
    if (v > 0) def[i] = Math.round(v * 1000) / 1000; else delete def[i];
    const out = { ...r, calcDef: def };
    if (!Object.keys(def).length) delete out.calcDef;
    return out;
  });
  calcSel.level = v > 0 ? 'usual' : undefined;
  if (calcSel.level === undefined) delete calcSel.level;
  saveFields(d.id, { regimens: regs }, v > 0 ? `Dosis predeterminada: ${fmt(v)} ✓` : 'Vuelve a la dosis de la guía ✓');
}
/** Resultado del asistente (aparte, para que el deslizador no rehaga los pasos) */
function renderOut(d, cur) {
  const box = $('#drug-calc .dc-out');
  if (!box) return;
  const { r, c } = cur;
  const { x } = resolveCalc(d, cur, calcSel);
  const u = x?.unit || c.unit;
  const check = el('div', { class: 'dc-check' }, icon('triangle-alert'), ' Comprueba la dosis calculada');
  const tabs = tablesOf(d).filter((t) => t.regId === r.id);
  const tabsRow = tabs.length ? el('div', { class: 'dc-tabs' }, ...tabs.map((t) => el('button', { class: 'chip', type: 'button', onclick: () => ctx.openImage(t.fileId, t.title) }, icon('table'), ` ${t.title || 'Tabla por peso'}`))) : null;
  const auto = c.auto ? el('div', { class: 'dc-auto muted small' }, icon('pencil'), ' Leído del texto de la dosis: revísalo (lápiz de la indicación → «Cálculo por peso»).') : null;
  if (!x || x.noBracket) {
    box.replaceChildren(...[el('div', { class: 'dc-result empty' }, x?.noBracket ? `${fmt(kg)} kg no está en ningún tramo de la ficha.` : 'Escribe el peso y sale la dosis.'), tabsRow, auto].filter(Boolean));
    return;
  }
  const rate = isRate({ per: x.per });
  const capped = x.cappedDose || x.cappedDay;
  const dur = str(c.duration || r.duration).trim();
  const route = routeOf(r, c);
  let big, sub;
  if (x.needFreq) {
    big = `${fmt(x.perDay)} ${u}/día`;
    sub = ['elige la frecuencia para repartirlo en tomas', dur ? `durante ${dur}` : '', route].filter(Boolean).join(' · ');
  } else {
    const hu = x.per === 'kg/h' ? '/h' : x.per === 'kg/min' ? '/min' : '';
    const main = x.vol != null ? `${fmt(x.volR)} ml${rate ? '/h' : ''}` : x.units?.ok ? unitsLong(x.units) : `${fmt(x.perDose)} ${u}${hu}`;
    const when = rate ? 'en perfusión' : x.freq ? `cada ${fmt(x.freq)} h` : c.once ? 'dosis única' : '';
    big = `Dar ${main}${when ? ` ${when}` : ''}`;
    sub = [
      rate ? `${fmt(x.perDose)} ${u}${hu}${x.per === 'kg/min' ? ` = ${fmt(x.perHour)} ${u}/h` : ''}` : (x.vol != null || x.units?.ok ? `${fmt(x.given)} ${u}/toma` : x.freq ? `${fmt(x.perDose)} ${u}/toma` : ''),
      x.perDay != null && !rate ? `${fmt(x.perDay)} ${u}/día` : '',
      dur ? `durante ${dur}` : '', route
    ].filter(Boolean).join(' · ');
  }
  const line = x.needFreq ? '' : calcLine(d.name, r, c, x, kg);
  const notes = [];
  // dosis práctica: redondeos para poder medirla, con su diferencia
  if (x.vol != null && !rate) {
    const d1 = x.vol ? Math.round(((x.volR - x.vol) / x.vol) * 1000) / 10 : 0;
    if (Math.abs(d1) >= 0.5) notes.push(el('div', { class: 'dc-note' }, `Redondeado a ${fmt(x.volR)} ml (exacto ${fmt(x.vol)} ml, ${d1 > 0 ? '+' : ''}${fmt(d1)} %)`));
    if (x.volHalf != null) notes.push(el('div', { class: 'dc-note' }, `Con jeringa de 0,5 ml: ${fmt(x.volHalf)} ml (${x.volDiff > 0 ? '+' : ''}${fmt(x.volDiff)} %)`));
  }
  if (x.units?.ok && Math.abs(x.units.diff) >= 0.5) notes.push(el('div', { class: 'dc-note' }, `${unitsLong(x.units)} = ${fmt(x.given)} ${u} (calculado ${fmt(x.perDose)} ${u}, ${x.units.diff > 0 ? '+' : ''}${fmt(x.units.diff)} %)`));
  if (x.units && !x.units.ok) notes.push(el('div', { class: 'dc-warn' }, icon('triangle-alert'), ` No cuadra con ${x.units.form === 'comp' ? `comprimidos${x.units.half ? ' ni medios' : ''}` : x.units.form} de ${x.conc}: serían ${fmt(x.units.exact)} → mejor otra presentación`));
  if (capped) notes.push(el('div', { class: 'dc-cap' }, icon('triangle-alert'), x.cappedDay && !x.cappedDose && x.needFreq
    ? ` Limitado a la dosis máxima al día (sin tope: ${fmt(x.perDayRaw)} ${u}/día)`
    : ` Limitado a la dosis máxima (sin tope: ${fmt(x.perDoseRaw)} ${u} por ${rate ? (x.per === 'kg/h' ? 'hora' : 'minuto') : 'toma'})`));
  if (x.noMax) notes.push(el('div', { class: 'dc-note muted' }, 'Sin dosis máxima en la ficha' + (tablesOf(d).length ? ': mira la tabla por peso.' : '.')));
  box.replaceChildren(...[
    el('div', { class: `dc-result ${capped ? 'capped' : ''} ${x.needFreq ? 'need' : ''}` },
      el('div', { class: 'dc-main' },
        el('div', { class: 'dc-dose' }, el('span', { class: 'dc-big' }, big), sub ? el('span', { class: 'dc-sub' }, sub) : null),
        line ? el('button', { class: 'reg-copy big dc-copy', type: 'button', title: `Copiar: ${line}`, 'aria-label': `Copiar: ${line}`, onclick: (e) => copyLine(line, e.currentTarget) }, icon('copy'), el('span', {}, 'Copiar')) : null),
      ...notes,
      el('details', { class: 'dc-how' }, el('summary', {}, 'Ver cálculo'), el('div', { class: 'dc-steps' }, ...x.steps.map((t) => el('div', {}, t)))),
      check),
    tabsRow, auto].filter(Boolean));
}
/** «1 comp y medio» · «½ comp» · «2 cáps» */
function unitsLong(un) {
  const whole = Math.floor(un.n), half = un.n - whole >= 0.5;
  if (!half) return `${whole} ${un.form}`;
  return whole ? `${whole} ${un.form} y medio` : `½ ${un.form}`;
}
function onWeight({ keep = false } = {}) {
  if (!keep) { const v = parseNum($('#drug-calc .dc-weight input').value); kg = validKg(v) ? v : 0; }
  const d = store.drugs.get(curId);
  if (d && isRd()) { refreshCalc(d); renderScopes(); }
}

/** Editor de la pauta → «Cálculo por peso» (v1.39.0, formulario guiado; antes v1.36.0): dosis o rango + la habitual, unidad,
 *  por kg/día · kg/dosis · kg/h · kg/min · fija · solo tramos, frecuencias permitidas (casillas) y la habitual, dosis única,
 *  máx por toma y por día, duración, vía, presentación preferida y tramos de peso («de … a … kg → dosis»), con vista previa
 *  en directo y un peso de ejemplo editable. Escribe r.calc (null = sin cálculo). Lo rellenado desde el texto queda
 *  marcado «Revisar» hasta que se guarda. */
function calcFields(r, sync, d) {
  // lo guardado; si no, perKg (v1.32.0); si no, lo leído del texto (marcado «Revisar» hasta guardar)
  const saved = normCalc(r.calc) || (hasPerKg(r) ? calcOf({ ...r, calc: null }) : null);
  const fromTxt = !saved && r.calcAuto !== false ? calcFromReg(r) : null;
  const start = saved || fromTxt?.calc || null;
  const blank = { lo: '', hi: '', usual: '', unit: 'mg', per: 'kg/día', freqs: [], freq: null, once: false, maxDose: '', maxDay: '', duration: '', route: '', presPref: '', freqText: '', brackets: [] };
  const fromCalc = (c) => ({
    lo: c.per === 'tramos' ? '' : fmt(c.amount.lo), hi: c.amount.hi > c.amount.lo ? fmt(c.amount.hi) : '', usual: c.amount.usual ? fmt(c.amount.usual) : '',
    unit: c.unit, per: c.per, freqs: [...c.freqs], freq: c.freq, once: !!c.once, maxDose: c.maxDose || '', maxDay: c.maxDay || '', duration: c.duration || '',
    route: c.route || '', presPref: c.presPref || '', freqText: c.freqText || '',
    brackets: (c.brackets || []).map((b) => ({ fromKg: b.fromKg ? fmt(b.fromKg) : '', toKg: b.toKg != null ? fmt(b.toKg) : '', dose: fmt(b.dose), unit: b.unit, freq: b.freq || '' }))
  });
  const cs = start ? fromCalc(start) : { ...blank };
  let exKg = 20;
  let review = !!((r.calcAuto && !r.calcTouched && saved) || fromTxt); // leído del texto: «Revisar» hasta guardar
  const box = el('div', { class: 'calc-ed' });
  const prev = el('div', { class: 'calc-prev', 'aria-live': 'polite' });
  const build = () => normCalc({ amount: { lo: cs.lo, hi: cs.hi, usual: cs.usual }, unit: cs.unit, per: cs.per === 'tramos' ? null : cs.per, freqs: cs.freqs, freq: cs.freq, once: cs.once,
    maxDose: cs.maxDose, maxDay: cs.maxDay, duration: cs.duration, route: cs.route, presPref: cs.presPref, freqText: cs.freqText,
    brackets: cs.brackets.map((b) => ({ fromKg: b.fromKg || 0, toKg: b.toKg, dose: b.dose, unit: b.unit || cs.unit, freq: b.freq })) });
  const apply = (touched = true) => {
    const c = build();
    if (touched) { r.calc = c; r.calcAuto = false; r.calcTouched = true; }
    const opts = presOptions(d?.presentations || []).filter((o) => unitOk(o, c || { unit: cs.unit }));
    const pres = c ? (rankPres(c, opts, { kg: exKg })[0] || null) : null;
    const x = c ? doseCalc(c, { kg: exKg, pres }) : null;
    const txt = !c ? 'Escribe la dosis (o añade tramos de peso).' : !x ? '—' : x.noBracket ? `${fmt(exKg)} kg no está en ningún tramo` : x.needFreq ? `${doseMain(x)} · marca una frecuencia para repartirlo`
      : `${doseMain(x)}${x.freq && x.per !== 'kg/h' && x.per !== 'kg/min' ? ` cada ${fmt(x.freq)} h` : c.once ? ' (dosis única)' : ''}${x.cappedDose || x.cappedDay ? ' (limitado a la máxima)' : ''}`;
    prev.replaceChildren(el('span', { class: 'lp-lbl' }, icon('calculator'), ' Vista previa con ',
      el('input', { type: 'text', inputmode: 'decimal', value: fmt(exKg), class: 'ex-kg', 'aria-label': 'Peso de ejemplo', oninput: (e) => { const v = parseNum(e.target.value); if (validKg(v)) { exKg = v; apply(false); } } }), ' kg:'),
    el('span', { class: 'lp-txt' }, txt),
    x && !x.noBracket ? el('span', { class: 'muted small' }, x.steps.join(' ')) : null);
    if (touched) sync();
  };
  const inp = (k, ph, attrs = {}) => { const i = el('input', { type: 'text', value: cs[k], placeholder: ph, autocomplete: 'off', maxlength: 60, ...attrs }); i.addEventListener('input', () => { cs[k] = i.value.trim(); apply(); }); return i; };
  const sel = (k, opts) => { const s = el('select', {}, ...opts.map(([v, l]) => el('option', { value: v }, l))); s.value = cs[k]; s.addEventListener('change', () => { cs[k] = s.value; apply(); draw(); }); return s; };
  const draw = () => {
    const tramos = cs.per === 'tramos';
    const rate = cs.per === 'kg/h' || cs.per === 'kg/min';
    const fq = el('div', { class: 'dc-chips' }, ...CALC_FREQS.map((h) => {
      const on = cs.freqs.includes(h);
      return el('button', { type: 'button', class: `chip toggle ${on ? 'on' : ''} ${cs.freq === h ? 'hab' : ''}`, 'aria-pressed': String(on), title: on ? 'Permitida. Toca para quitar' : 'Permitir esta frecuencia',
        onclick: () => { cs.once = false; if (on) { cs.freqs = cs.freqs.filter((x) => x !== h); if (cs.freq === h) cs.freq = cs.freqs.length === 1 ? cs.freqs[0] : null; } else { cs.freqs = [...cs.freqs, h].sort((a, b) => a - b); if (!cs.freq && cs.freqs.length === 1) cs.freq = h; } apply(); draw(); } }, `c/${h} h`);
    }), el('button', { type: 'button', class: `chip toggle ${cs.once ? 'on' : ''}`, 'aria-pressed': String(cs.once), onclick: () => { cs.once = !cs.once; if (cs.once) { cs.freqs = []; cs.freq = null; } apply(); draw(); } }, 'Dosis única'));
    const hab = cs.freqs.length > 1 ? el('div', { class: 'dc-row' }, el('span', { class: 'dc-lbl' }, 'Habitual'), el('div', { class: 'dc-chips' },
      el('button', { type: 'button', class: `chip toggle ${!cs.freq ? 'on' : ''}`, onclick: () => { cs.freq = null; apply(); draw(); } }, 'Ninguna'),
      ...cs.freqs.map((h) => el('button', { type: 'button', class: `chip toggle ${cs.freq === h ? 'on' : ''}`, onclick: () => { cs.freq = h; apply(); draw(); } }, `c/${h} h`)))) : null;
    const presList = [['', '— la más fácil de medir —'], ...(d?.presentations || []).map((p) => [p, p])];
    const bRow = (b, i) => {
      const f = (k, ph, w) => { const x = el('input', { type: 'text', inputmode: k === 'unit' ? 'text' : 'decimal', value: b[k], placeholder: ph, autocomplete: 'off', maxlength: 12, class: `br-${k}`, 'aria-label': ph, style: `width:${w}` });
        x.addEventListener('input', () => { b[k] = x.value.trim(); apply(); }); return x; };
      return el('div', { class: 'br-row' }, 'de', f('fromKg', '0', '58px'), 'a', f('toKg', '∞', '58px'), 'kg →', f('dose', 'dosis', '70px'), f('unit', cs.unit, '62px'), 'c/', f('freq', 'h', '44px'), 'h',
        el('button', { class: 'icon-btn', type: 'button', title: 'Quitar este tramo', 'aria-label': 'Quitar este tramo', onclick: () => { cs.brackets.splice(i, 1); apply(); draw(); } }, icon('trash-2')));
    };
    box.replaceChildren(...[
      review ? el('p', { class: 'dc-auto small calc-review' }, el('span', { class: 'rv-pill' }, 'Revisar'), ' Rellenado desde el texto de la dosis: compruébalo. Al guardar, queda como revisado.') : null,
      el('div', { class: 'calc-grid' },
        el('label', { class: 'rf' }, 'Por', sel('per', [...CALC_PER.map((p) => [p, p === 'dosis fija' ? 'dosis fija (sin peso)' : p]), ['tramos', 'solo tramos de peso']])),
        el('label', { class: 'rf' }, 'Unidad', sel('unit', CALC_UNITS.map((u) => [u, u])))),
      tramos ? null : el('div', { class: 'calc-grid' },
        el('label', { class: 'rf' }, 'Dosis', el('div', { class: 'ped-row' }, inp('lo', 'p. ej. 80', { inputmode: 'decimal' }), el('span', { class: 'muted' }, '–'), inp('hi', 'hasta (opcional)', { inputmode: 'decimal' }))),
        el('label', { class: 'rf' }, 'Habitual (si es un rango)', inp('usual', 'opcional', { inputmode: 'decimal' }))),
      rate ? null : el('div', { class: 'rf' }, 'Frecuencias permitidas', fq), rate ? null : hab,
      el('div', { class: 'calc-grid' },
        el('label', { class: 'rf' }, rate ? `Máx. por ${cs.per === 'kg/h' ? 'hora' : 'minuto'}` : 'Máx. por toma', inp('maxDose', 'p. ej. 1 g')),
        rate ? null : el('label', { class: 'rf' }, 'Máx. al día', inp('maxDay', 'p. ej. 3 g')),
        el('label', { class: 'rf' }, 'Duración', inp('duration', 'p. ej. 10 días')),
        rate || cs.freqs.length || cs.once ? null : el('label', { class: 'rf' }, 'Frecuencia (si no es en horas)', inp('freqText', 'p. ej. cada 20 min (3 tandas)', { maxlength: 100 })),
        el('label', { class: 'rf' }, 'Vía', inp('route', 'VO, IV, IM…', { list: 'drug-route-dl' }))),
      (d?.presentations || []).length ? el('label', { class: 'rf' }, 'Presentación preferida', sel('presPref', presList)) : null,
      el('div', { class: 'rf br-box' }, el('span', {}, tramos ? 'Tramos de peso' : 'Tramos de peso (opcional: si el peso cae en un tramo, se usa su dosis)'),
        ...cs.brackets.map(bRow),
        el('button', { class: 'btn sm', type: 'button', onclick: () => { const last = cs.brackets[cs.brackets.length - 1]; cs.brackets.push({ fromKg: last?.toKg || '', toKg: '', dose: '', unit: cs.unit, freq: '' }); draw(); } }, '＋ Tramo')),
      el('p', { class: 'muted small' }, 'Dosis y máximas solo si las dice la ficha, la guía o la tabla: si no hay máxima, la calculadora lo avisa.'),
      prev,
      el('div', { class: 'reg-actions' },
        el('button', { class: 'btn sm', type: 'button', onclick: () => {
          const t = calcFromReg(r);
          if (!t) { toast('El texto de la dosis no dice una dosis por kg ni tramos de peso', 'error'); return; }
          Object.assign(cs, fromCalc(t.calc), { duration: t.calc.duration || cs.duration, route: cs.route, presPref: cs.presPref });
          review = true;
          apply(); draw(); toast(t.sure ? 'Rellenado desde el texto: revísalo' : 'Rellenado con dudas: revisa sobre todo la frecuencia y las máximas', t.sure ? 'ok' : 'error', 3500);
        } }, '↧ Rellenar desde el texto'),
        el('button', { class: 'btn sm', type: 'button', onclick: () => { Object.assign(cs, { ...blank, unit: cs.unit, per: cs.per, brackets: [] }); review = false; apply(); draw(); } }, 'Quitar cálculo'))].filter(Boolean));
  };
  draw();
  apply(false);
  // nueva indicación (sin texto ni nada): el formulario abierto
  const fresh = !start && !str(r.text).trim() && !str(r.indication).trim() && !str(r.dose).trim();
  return el('details', { class: 'reg-more calc-sec', open: !!start || fresh || null }, el('summary', {}, 'Cálculo por peso (calculadora)', review ? el('span', { class: 'rv-pill' }, 'Revisar') : null), box);
}
/** Al guardar la pauta: si se tocó «Cálculo por peso», calc nuevo (sin perKg); si no y era automático y cambió el texto, se vuelve a leer */
function finishCalc(out, before) {
  const touched = out.calcTouched;
  delete out.calcTouched;
  if (touched) {
    // v1.40.0: si el texto de la pauta era el generado de los campos, se vuelve a generar con los nuevos
    if (out.calc && before && str(out.text) === str(before.text) && str(before.text).trim() && str(before.text).trim() === calcText(before.calc)) out.text = calcText(out.calc);
    // sin cálculo a propósito: calcAuto = false para que la migración no lo vuelva a poner
    if (out.calc) { delete out.perKg; delete out.perKgUnit; delete out.calcAuto; } else { delete out.calc; delete out.perKg; delete out.perKgUnit; out.calcAuto = false; }
    return;
  }
  if (out.calcAuto && before && str(before.text) !== str(out.text)) {
    const t = calcFromReg(out);
    if (t?.sure) out.calc = t.calc; else { delete out.calc; delete out.calcAuto; }
  }
}

// ---------- Migración silenciosa (v1.36.0): `calc` desde el texto, solo si se entiende sin duda ----------
let calcMigrating = false;
export async function migrateDrugCalc() {
  if (calcMigrating || !store.loaded.drugs || store.fromCache.drugs || !navigator.onLine) return;
  const todo = [];
  for (const d of store.drugs.values()) {
    let ch = false;
    const regs = (d.regimens || []).map((r) => {
      if (!r || r.calc || hasPerKg(r) || r.calcAuto === false) return r;
      const t = calcFromReg(r);
      if (!t?.sure) return r;
      ch = true;
      return { ...r, calc: t.calc, calcAuto: true };
    });
    if (ch) todo.push([d, regs]);
  }
  if (!todo.length || budget().w < todo.length + 10) return;
  calcMigrating = true;
  try {
    let batch = writeBatch(db), n = 0;
    for (const [d, regs] of todo) {
      batch.set(ref('drugs', d.id), { regimens: regs }, { merge: true }); // sin updatedAt: no cuenta como editada
      d.regimens = regs;
      if (++n >= 400) { await commitBatch(batch); batch = writeBatch(db); n = 0; }
    }
    if (n) await commitBatch(batch);
    addQuota(todo.length, 0);
  } catch (e) { console.warn('migrateDrugCalc', e); } finally { calcMigrating = false; }
}

/** ⋯ de una ficha adulta → «Crear ficha pediátrica a partir de esta»: nombre, marcas y presentaciones, sin pautas */
function pedFromAdult(id) {
  saveSoon.flush();
  const d = store.drugs.get(id);
  if (!d) return;
  const ex = liveDrugs('ped').find((x) => drugKey(x.name) === drugKey(d.name));
  if (ex) { toast(`Ya tienes «${ex.name}» en el pediátrico`, 'ok'); openDrug(ex.id, { push: true }); return; }
  // misma carpeta si existe en el pediátrico (por nombre), si no sin carpeta
  const path = d.folderId ? folderPath(d.folderId, store.drugFolders).map((f) => f.name) : [];
  let parent = null;
  for (const n of path) {
    const f = [...store.drugFolders.values()].find((x) => isPed(x) && (x.parentId || null) === parent && norm(x.name).trim() === norm(n).trim());
    if (!f) break;
    parent = f.id;
  }
  const nid = newId('drugs');
  const now = Date.now();
  const light = { ...blankDrug({ name: d.name, folderId: parent, now }), profile: 'ped', brands: [...(d.brands || [])], presentations: [...(d.presentations || [])],
    ...(d.presBrands?.length ? { presBrands: clone(d.presBrands) } : {}) };
  writeDrug(nid, light);
  toast(`Ficha pediátrica «${d.name}» creada: añade sus pautas por kg`, 'ok', 4000);
  openDrug(nid, { push: true });
}

// ---------- Aparece en estas notas ----------
function renderBacklinks() {
  const id = curId;
  const back = liveNotes().filter((n) => (Array.isArray(n.drugs) ? n.drugs.includes(id) : typeof n.html === 'string' && n.html.includes(`data-drug="${id}"`)))
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  $('#drug-backlinks').classList.toggle('hidden', !back.length);
  $('#drug-backlink-list').replaceChildren(...back.map((n) => el('button', { class: 'chip', type: 'button', onclick: () => { saveSoon.flush(); ctx.openNote(n.id); } }, icon('notebook-text'), ` ${n.title || 'Sin título'}`)));
}
export function refreshDrugBacklinks() { if (curId) renderBacklinks(); }

// ---------- Guardar ----------
function changedLight() {
  if (!curId) return;
  dirtyLight = true;
  $('#drug-status').textContent = 'Editando…';
  saveSoon();
}
const saveSoon = debounce(saveNow, 700);
export const flushDrug = () => saveSoon.flush();

function saveNow() {
  if (!curId || (!dirtyLight && !dirtyBody)) return;
  const d = store.drugs.get(curId);
  if (!d || d.trashed) { dirtyLight = dirtyBody = false; return; }
  const light = { updatedAt: Date.now() };
  if (dirtyLight) {
    Object.assign(light, {
      name: $('#drug-title').value.replace(/\s+/g, ' ').trim(),
      brands: [...form.brands], presentations: presList(), presBrands: presBrandsList(),
      regimens: form.regimens.map((r) => ({ ...r, line: r.lineAuto === false ? String(r.line || '') : '' })),
      fluids: [...form.fluids],
      source: { text: String(form.source.text || '').trim(), url: /^https?:\/\//i.test(form.source.url || '') ? form.source.url : '' },
      observations: listVals('observations'), contraindications: listVals('contraindications'), compat: listVals('compat'),
      resources: cleanResList(form.resources, form.regimens)
    });
  }
  const gone = dirtyLight ? resFileIds(d.resources).filter((f) => !light.resources.some((r) => r.fileId === f)) : [];
  let body = null;
  if (dirtyBody && bodyReady) {
    const html = editor.getContent();
    if (html.length > 800000) { toast('«Mis notas» es demasiado larga (máx. ~800 KB). Divídela en una nota aparte.', 'error', 6000); return; }
    body = { html, text: editor.getText() };
    loadedHtml = html;
  }
  dirtyLight = false; dirtyBody = false;
  writeDrug(d.id, light, body);
  if (gone.length) ctx.dropFiles(gone); // PDF quitados de «Enlaces y bibliografía» que ya no usa nadie
  $('#drug-status').textContent = navigator.onLine ? 'Guardado ✓' : 'Guardado en el dispositivo';
  renderInfo(d);
  ctx.renderList();
}

/** Del editor de «Mis notas» (app.js lo crea con createEditor) */
export function onDrugEditorChange() {
  if (!curId || (reading && !notesEdit) || !bodyReady) return;
  dirtyBody = true;
  $('#drug-status').textContent = 'Editando…';
  saveSoon();
}
export const drugImageOwner = () => curId;

/** Cambios llegados de otro dispositivo (o de la importación) */
export function onDrugsChange(changed) {
  if (!curId) return;
  const d = store.drugs.get(curId);
  if (!d) { curId = null; reading = false; ctx.showPane('empty'); ctx.pushHash(true); return; }
  if (changed && !changed.has(curId)) { renderChrome(); return; }
  const editing = dirtyLight || dirtyBody || $('#drug-wrap').contains(document.activeElement) && document.activeElement !== document.body;
  if (editing && (!reading || notesEdit)) { renderInfo(d); return; }
  const b = drugBodyOf(curId);
  if (!b || b.html !== loadedHtml) { const sc = $('#drug-scroll').scrollTop; fillForm(d); $('#drug-scroll').scrollTop = sc; return; }
  form = formOf(d);
  fillLists(d);
  if ($('#drug-title').value !== (d.name || '')) { $('#drug-title').value = d.name || ''; fitTitle($('#drug-title')); }
  renderChrome();
}

// ---------- Papelera ----------
function trashDrug(id) {
  if (curId === id) saveSoon.flush();
  const d = store.drugs.get(id);
  if (!d) return;
  d.trashed = true; d.trashedAt = Date.now();
  patch('drugs', id, { trashed: true, trashedAt: d.trashedAt });
  toast('Movido a la papelera del Vademécum', 'ok');
  if (curId === id) { closeDrug(); ctx.showPane('empty'); ctx.showList(); }
  ctx.renderList(); ctx.renderSidebar();
}
function restoreDrug(id) {
  const d = store.drugs.get(id);
  if (!d) return;
  const folderOk = !d.folderId || DF().has(d.folderId);
  d.trashed = false; d.trashedAt = null; if (!folderOk) d.folderId = null;
  patch('drugs', id, { trashed: false, trashedAt: null, folderId: d.folderId || null });
  toast('Fármaco restaurado', 'ok');
  if (curId === id) renderChrome();
  ctx.renderList(); ctx.renderSidebar();
}
function purge(id) {
  ctx.purgeDrugFiles(id); // imágenes de «Mis notas» que ya no usa nadie (antes de quitarlo de la memoria)
  deleteDrugDocs(id);
}
async function deleteForever(id) {
  if (!await confirm('Eliminar definitivamente', 'La ficha y sus imágenes se borrarán para siempre. No se puede deshacer.', { okLabel: 'Eliminar', danger: true })) return;
  if (curId === id) { dirtyLight = dirtyBody = false; saveSoon.cancel(); closeDrug(); ctx.showPane('empty'); ctx.showList(); }
  purge(id);
  ctx.renderList(); ctx.renderSidebar();
}
export async function emptyDrugTrash() {
  const list = [...store.drugs.values()].filter((d) => d.trashed && profOf(d) === drugProfile());
  if (!list.length) return;
  if (!await confirm('Vaciar papelera del Vademécum', `Se borrarán para siempre ${list.length} ficha(s). No se puede deshacer.`, { okLabel: 'Vaciar', danger: true })) return;
  if (curId && list.some((d) => d.id === curId)) { closeDrug(); ctx.showPane('empty'); }
  list.forEach((d) => purge(d.id));
  toast('Papelera vacía', 'ok');
  ctx.renderList(); ctx.renderSidebar();
}

async function duplicateDrug(id) {
  saveSoon.flush();
  const d = store.drugs.get(id);
  if (!d) return;
  let b;
  try { b = await loadDrugBody(id); } catch { toast('Sin conexión: no se puede duplicar esta ficha ahora', 'error'); return; }
  const nid = newId('drugs');
  const now = Date.now();
  const regMap = {};
  const light = { ...blankDrug({ name: `${d.name || 'Sin nombre'} (copia)`, folderId: d.folderId, now, reviewed: d.reviewed !== false }),
    brands: [...(d.brands || [])], presentations: [...(d.presentations || [])],
    regimens: clone(d.regimens || []).map((r) => { const nid2 = regId(); regMap[r.id] = nid2; return { ...r, id: nid2 }; }),
    ...clone(extrasOf(d)), tags: [...(d.tags || [])] };
  if (light.resources) light.resources = light.resources.map((r) => (r.regId ? { ...r, regId: regMap[r.regId] } : r)).map((r) => { if (!r.regId) delete r.regId; return r; });
  writeDrug(nid, light, b.html ? { html: b.html, text: b.text } : null);
  openDrug(nid, { push: true });
}

// ====================== Arranque ======================
export function initDrugs(appCtx) {
  ctx = appCtx;
  setProfileFn(drugProfile);
  editor = ctx.editor;
  $('#drug-title').addEventListener('input', () => { changedLight(); if (!reading) renderRegsLines(); });
  $('#drug-title').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('#drug-brand-input').focus(); } });
  const bi = $('#drug-brand-input');
  bi.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addBrands(bi.value); }
    if (e.key === 'Backspace' && !bi.value && form?.brands.length) { form.brands.pop(); changedLight(); renderBrands(); }
  });
  bi.addEventListener('blur', () => { if (bi.value.trim()) addBrands(bi.value); });
  $('#drug-add-pres').addEventListener('click', addPres);
  $('#drug-add-reg').addEventListener('click', addRegimen);
  // Ficha ampliada (v1.22.0): listas, sugerencias y secciones plegables
  for (const ta of document.querySelectorAll('#drug-wrap textarea.dlist-edit')) ta.addEventListener('input', changedLight);
  $('#drug-type-dl').replaceChildren(...REG_TYPES.map((v) => el('option', { value: v })));
  $('#drug-fluid-dl').replaceChildren(...FLUIDS.map((v) => el('option', { value: v })));
  for (const det of document.querySelectorAll('#drug-wrap details.dsec')) {
    det.addEventListener('toggle', () => {
      if (!curId || !isRd() || det.classList.contains('empty') || (det.dataset.set === '1') === det.open) return;
      det.dataset.set = det.open ? '1' : '0';
      const st = secState(); st[det.dataset.sec] = det.open;
      try { localStorage.setItem(SEC_KEY, JSON.stringify(st)); } catch { /* nada */ }
    });
  }
  $('#drug-route-dl').replaceChildren(...ROUTES.map((v) => el('option', { value: v })));
  $('#drug-freq-dl').replaceChildren(...FREQS.map((v) => el('option', { value: v })));
  $('#drug-back').addEventListener('click', () => {
    if (history.state?.nt && history.state?.d > 0) { saveSoon.flush(); history.back(); return; }
    closeDrug(); ctx.showPane('empty'); ctx.showList(); ctx.renderList();
  });
  $('#drug-edit').addEventListener('click', () => { if (notesEdit) setNotesEdit(false); else setReading(!reading); });
  // v1.29.0: lápices de cada sección (también dentro de los títulos plegables: no pliegan) y «＋» rápidos
  $('#drug-wrap').addEventListener('click', (e) => {
    // v1.36.0: una sección vacía no se despliega (su «＋» abre el editor)
    const sum = e.target.closest('details.dsec.empty > summary');
    if (sum && !e.target.closest('button')) { e.preventDefault(); return; }
    // v1.39.0: asistente de dosis (botón de la sección, icono de cada pauta, chip del peso)
    const cb = e.target.closest('[data-calc]');
    if (cb && curId && $('#drug-wrap').contains(cb)) { e.preventDefault(); e.stopPropagation(); calcAction(cb.dataset.calc); return; }
    const b = e.target.closest('[data-ed], [data-add]');
    if (!b || !curId || !$('#drug-wrap').contains(b)) return;
    e.preventDefault(); e.stopPropagation();
    sectionEdit(b.dataset.ed || '', b.dataset.add || '');
  });
  initDrugEdit({
    ctx, regId, genLine, resEditor, cleanResList,
    folderOptions: () => flatFolders(null, DF()),
    suggestFolder: (nm) => {
      // la carpeta de la misma ficha en el otro perfil (misma ruta de nombres) o de una ficha igual en este perfil
      const k = baseKey(nm) || drugKey(nm);
      const twin = liveDrugs('all').find((x) => x.folderId && (baseKey(x.name) || drugKey(x.name)) === k);
      if (!twin) return null;
      if (profOf(twin) === drugProfile()) return twin.folderId;
      let parent = null;
      for (const n of folderPath(twin.folderId, store.drugFolders).map((f) => f.name)) {
        const f = [...DF().values()].find((x) => (x.parentId || null) === parent && norm(x.name).trim() === norm(n).trim());
        if (!f) return parent;
        parent = f.id;
      }
      return parent;
    },
    extraFields: (r, sync, d) => calcFields(r, sync, d), // v1.36.0: «Cálculo por peso» (adulto y pediátrico)
    hasExtra: (r) => hasPerKg(r) || !!normCalc(r.calc),
    finishCalc,
    write: (id, light) => writeDrug(id, light),
    refresh: refreshDrug,
    purgeNew: (id) => {
      const d = store.drugs.get(id);
      if (!d || d.name || (d.regimens || []).length) return;
      if (curId === id) { dirtyLight = dirtyBody = false; saveSoon.cancel(); closeDrug(); ctx.showPane('empty'); ctx.showList(); }
      deleteDrugDocs(id);
      ctx.renderList(); ctx.renderSidebar();
    }
  });
  $('#drug-font-down').addEventListener('click', () => ctx.fontStep(-1));
  $('#drug-font-up').addEventListener('click', () => ctx.fontStep(1));
  $('#drug-fav').addEventListener('click', () => { if (curId) toggleFavorite(curId); });
  $('#drug-folder').addEventListener('click', () => { saveSoon.flush(); if (curId) moveDrug(curId); });
  $('#drug-menu').addEventListener('click', (e) => { const d = store.drugs.get(curId); if (d) drugItemMenu(e.currentTarget, d, { inList: false }); });
  $('#drug-reviewed').addEventListener('click', () => { if (curId) { saveSoon.flush(); setReviewed(curId, true); } });
  $('#drug-restore').addEventListener('click', () => { if (curId) restoreDrug(curId); });
  $('#drug-delete-forever').addEventListener('click', () => { if (curId) deleteForever(curId); });
  // Móvil: la barra de formato solo se ve mientras escribes en «Mis notas»
  const content = $('#drug-content');
  let t = null;
  content.addEventListener('focusin', () => { clearTimeout(t); $('#drug-wrap').classList.add('notes-focus'); });
  content.addEventListener('focusout', () => { clearTimeout(t); t = setTimeout(() => { if (!editor.isFocused()) $('#drug-wrap').classList.remove('notes-focus'); }, 250); });
}
/** Al cambiar el nombre, las líneas automáticas de las pautas se actualizan */
function renderRegsLines() {
  const name = $('#drug-title').value.trim();
  const boxes = [...document.querySelectorAll('#drug-regs .reg-edit')];
  boxes.forEach((b, i) => { const r = form?.regimens[i]; if (r && r.lineAuto !== false) b.querySelector('.reg-line-edit').value = genLine(name, r); });
}

// ====================== Campos ampliados (v1.22.0) ======================
/** Campos nuevos de una ficha (o de lo importado/pegado), solo los que tienen algo */
function extrasOf(x) {
  const out = {};
  for (const f of EXTRA_LISTS) if (x[f]?.length) out[f] = [...x[f]];
  if (x.presBrands?.length) out.presBrands = x.presBrands.map((e) => ({ p: e.p, b: [...e.b] }));
  if (x.source?.text || x.source?.url) out.source = { text: x.source.text || '', url: x.source.url || '' };
  if (x.resources?.length) out.resources = x.resources.map((r) => ({ ...r }));
  return out;
}
/** «Completar»: une listas sin repetir y rellena embarazo y fuente solo si estaban vacíos. Devuelve { light, n } */
function completeExtras(d, it) {
  const light = {};
  let n = 0;
  for (const f of EXTRA_LISTS) { const [next, k] = mergeList(d[f] || [], it[f] || []); if (k) { light[f] = next; n += k; } }
  const pb = [...(d.presBrands || [])];
  for (const e of it.presBrands || []) {
    const cur = pb.find((x) => norm(x.p) === norm(e.p));
    if (!cur) { pb.push({ p: e.p, b: [...e.b] }); n++; continue; }
    const [b, k] = mergeList(cur.b, e.b);
    if (k) { cur.b = b; n++; }
  }
  if (pb.length !== (d.presBrands || []).length || n) light.presBrands = pb;
  if (!d.source?.text && !d.source?.url && (it.source?.text || it.source?.url)) { light.source = { ...it.source }; n++; }
  if ((it.resources || []).length) { const [r, k] = mergeResources(d.resources, it.resources); if (k) { light.resources = r; n += k; } }
  return { light, n };
}

// ====================== «Pegar del Chuletario» ======================
/**
 * Pega el texto copiado de una ficha del Chuletario de Urgencias, lo reparte en los campos y muestra una vista previa
 * editable. targetId = ficha abierta (⋯ de la ficha); si no, se busca por nombre o se crea en folderId.
 */
export async function pasteChuletario({ folderId = null, targetId = null } = {}) {
  saveSoon.flush();
  const ta = el('textarea', { rows: 10, class: 'chu-input', placeholder: 'Pega aquí el texto copiado de la ficha (nombre, marca, embarazo, sueros, presentaciones, indicaciones…)', spellcheck: 'false' });
  const canRead = !!navigator.clipboard?.readText;
  const ok = await modal({
    title: 'Pegar del Chuletario',
    cls: 'chu-modal',
    body: [
      el('p', { class: 'muted small' }, 'En chuletariodeurgencias.es abre la ficha del fármaco, selecciona todo su texto, cópialo y pégalo aquí. Después podrás revisarlo antes de guardar.'),
      canRead ? el('button', { class: 'btn sm', type: 'button', onclick: async () => {
        try { ta.value = await navigator.clipboard.readText(); } catch { toast('No se pudo leer el portapapeles: mantén pulsado en el recuadro y pega', 'error', 4500); }
      } }, icon('clipboard-paste'), ' Pegar del portapapeles') : null,
      ta
    ],
    actions: [{ label: 'Cancelar' }, { label: 'Continuar', primary: true, value: true, onClick: () => { if (!ta.value.trim()) { toast('Pega primero el texto de la ficha', 'error'); return false; } return true; } }]
  });
  if (!ok) return null;
  const parsed = parseChuletario(ta.value);
  const target = targetId ? store.drugs.get(targetId) : null;
  return previewChuletario(parsed, { target, folderId });
}

async function previewChuletario(p, { target = null, folderId = null }) {
  const inp = (value, attrs = {}) => { const x = el('input', { type: 'text', ...attrs }); x.value = value || ''; return x; };
  const area = (value, rows = 3, attrs = {}) => { const x = el('textarea', { rows, ...attrs }); x.value = value || ''; return x; };
  const name = inp(p.name, { maxlength: 150, placeholder: 'Principio activo' });
  const brands = inp(p.brands.join(', '), { placeholder: 'Separados por comas' });
  const scopes = new Set(target ? DEFAULT_TAGS.map(([k]) => k).filter((k) => (target.tags || []).includes(scopeTagId(k, profOf(target)))) : ['urg']);
  const scopeRow = el('div', { class: 'chu-scopes' }, ...SCOPES.map(([k, l]) => {
    const b = el('button', { type: 'button', class: `scope-chip sc-${k} toggle ${scopes.has(k) ? 'on' : ''}`, onclick: () => { if (scopes.has(k)) scopes.delete(k); else scopes.add(k); b.classList.toggle('on', scopes.has(k)); } }, l);
    return b;
  }));
  const fluids = inp(p.fluids.join(', '), { placeholder: 'SSF, SG5 %…' });
  const pres = area(p.presentations.join('\n'), 2);
  const obs = area(p.observations.join('\n'), 3);
  const contra = area(p.contraindications.join('\n'), 2);
  const compat = area(p.compat.join('\n'), 2);
  const regs = p.regimens.map((r) => ({ ...r }));
  const regBox = el('div', { class: 'chu-regs' });
  const renderRegRows = () => regBox.replaceChildren(...regs.map((r, i) => {
    const ind = inp(r.indication, { placeholder: 'Indicación' });
    const type = inp(r.type, { list: 'drug-type-dl', placeholder: 'Tipo', class: 'chu-type' });
    const text = area(r.text, 2, { placeholder: 'Dosis' });
    ind.addEventListener('input', () => { r.indication = ind.value; });
    type.addEventListener('input', () => { r.type = regType(type.value) || type.value.trim(); });
    text.addEventListener('input', () => { r.text = text.value; });
    return el('div', { class: `reg chu-reg ${r.type ? `t-${typeSlug(r.type)}` : ''}` },
      el('div', { class: 'chu-reg-top' }, ind, type,
        el('button', { class: 'icon-btn', type: 'button', title: 'Quitar', 'aria-label': 'Quitar esta indicación', onclick: () => { regs.splice(i, 1); renderRegRows(); } }, icon('x'))),
      text);
  }));
  renderRegRows();
  const reviewed = el('input', { type: 'checkbox', checked: true });
  const mode = { v: 'complete' };
  const modeBox = el('div', { class: 'chu-mode' });
  const existing = () => target || drugByName(name.value);
  const renderMode = () => {
    const ex = existing();
    if (!ex) { modeBox.replaceChildren(el('p', { class: 'muted small' }, `Se creará una ficha nueva${folderId ? ` en «${DF().get(folderId)?.name || 'carpeta'}»` : ''}.`)); return; }
    const radio = (v, title, desc) => el('label', { class: 'bk-mode' },
      el('input', { type: 'radio', name: 'chumode', value: v, checked: mode.v === v, onchange: () => { mode.v = v; } }),
      el('span', {}, el('b', {}, title), el('br'), el('span', { class: 'muted small' }, desc)));
    modeBox.replaceChildren(el('p', { class: 'bk-warn' }, `Ya tienes la ficha «${ex.name}». ¿Qué hago?`),
      radio('complete', 'Completar', 'Añade lo que falte (marcas, sueros, indicaciones, observaciones…). No borra nada.'),
      radio('replace', 'Reemplazar', 'Sustituye los datos de la ficha por los pegados. Se conservan carpeta, favorito y «Mis notas».'));
  };
  name.addEventListener('input', renderMode);
  renderMode();
  const field = (label, x) => el('label', { class: 'chu-f' }, label, x);
  const go = await modal({
    title: 'Revisa antes de guardar',
    cls: 'chu-modal',
    wide: true,
    body: [
      p.warnings.length ? el('p', { class: 'bk-warn' }, `⚠ ${p.warnings.join(' ')}`) : null,
      el('div', { class: 'chu-grid' }, field('Principio activo', name), field('Nombres comerciales', brands)),
      el('div', { class: 'chu-f' }, 'Etiquetas (las tuyas se conservan)', scopeRow),
      field('Sueros compatibles', fluids),
      field('Presentaciones (una por línea)', pres),
      el('div', { class: 'chu-f' }, `Indicaciones (${regs.length})`, regBox),
      field('Observaciones (una por línea)', obs),
      field('Contraindicaciones (una por línea)', contra),
      field('Compatibilidad en Y (una por línea)', compat),
      el('p', { class: 'muted small' }, `Fuente: ${CHULETARIO_SOURCE.text}`),
      el('label', { class: 'check chu-rev' }, reviewed, el('span', {}, 'Marcar la ficha como ', el('b', {}, '✓ Revisada'))),
      modeBox
    ],
    actions: [{ label: 'Cancelar' }, { label: 'Guardar', primary: true, value: true, onClick: () => { if (!name.value.trim()) { toast('Falta el nombre del fármaco', 'error'); name.focus(); return false; } return true; } }]
  });
  if (!go) return null;
  const lines = (x) => x.value.split('\n').map((v) => v.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const csv = (x) => x.value.split(/[,;]+/).map((v) => v.replace(/[®™]/g, '').replace(/\s+/g, ' ').trim()).filter(Boolean);
  const data = {
    name: name.value.replace(/\s+/g, ' ').trim(),
    brands: csv(brands), presentations: lines(pres), fluids: csv(fluids),
    regimens: regs.filter((r) => r.indication.trim() || r.text.trim()).map((r) => ({
      id: regId(), indication: r.indication.trim(), type: r.type || '', text: r.text.trim(),
      pres: '', route: '', dose: '', freq: '', duration: '', max: '', line: '', lineAuto: true
    })),
    observations: lines(obs), contraindications: lines(contra), compat: lines(compat),
    scopes: SCOPES.map(([k]) => k).filter((k) => scopes.has(k)),
    source: { ...CHULETARIO_SOURCE }
  };
  return saveChuletario(data, { target: existing(), mode: mode.v, reviewed: reviewed.checked, folderId });
}

function saveChuletario(data, { target, mode, reviewed, folderId }) {
  const now = Date.now();
  const rev = { reviewed, reviewedAt: reviewed ? now : null };
  let id;
  if (!target) {
    id = newId('drugs');
    writeDrug(id, { ...blankDrug({ name: data.name, folderId, now, reviewed }), ...rev, brands: data.brands, presentations: data.presentations, regimens: data.regimens, ...extrasOf(data), importedAt: now });
    toast(`Ficha «${data.name}» creada ✓`, 'ok');
  } else {
    id = target.id;
    if (curId === id) { saveSoon.flush(); dirtyLight = false; }
    let light;
    if (mode === 'replace') {
      light = { name: data.name || target.name, brands: data.brands, presentations: data.presentations, regimens: data.regimens,
        fluids: data.fluids, observations: data.observations, contraindications: data.contraindications, compat: data.compat,
        scopes: data.scopes, source: data.source };
      if ((target.resources || []).length) light.resources = fixRegIds(target.resources, data.regimens);
    } else {
      const keys = new Set((target.regimens || []).map(regKey));
      light = {
        brands: mergeList(target.brands, data.brands)[0], presentations: mergeList(target.presentations, data.presentations)[0],
        regimens: [...(target.regimens || []), ...data.regimens.filter((r) => !keys.has(regKey(r)))],
        ...completeExtras(target, data).light,
        scopes: data.scopes
      };
    }
    writeDrug(id, { ...light, ...rev, updatedAt: now, importedAt: now });
    toast(mode === 'replace' ? 'Ficha reemplazada ✓' : 'Ficha completada ✓', 'ok');
  }
  if (curId === id) { fillForm(store.drugs.get(id)); reading = true; renderChrome(); }
  else openDrug(id, { push: true });
  ctx.renderList(); ctx.renderSidebar();
  return id;
}

// ====================== Enlaces y bibliografía (v1.27.0) ======================
// Recursos de la ficha (drugs.resources) y de sus carpetas (drugFolders.resources): calculadoras, artículos y guías,
// fichas técnicas, otras webs y PDF adjuntos. Datos y reglas: drugres.js.
/** Para guardar: recursos limpios (http/https, texto plano) y sin indicaciones que ya no existen */
function cleanResList(list, regimens) {
  const out = (list || []).map((r) => normResource({ ...r, kind: r.kind || guessKind(r.url) || (r.fileId ? 'biblio' : 'web') }, () => `r${regId()}`, { withReg: !!regimens })).filter(Boolean);
  return regimens ? fixRegIds(out, regimens) : out;
}
/** Recursos de la ficha (lo guardado en lectura; el formulario al editar) y los de sus carpetas */
const ownRes = (d) => (isRd() ? (d.resources || []) : (form?.resources || []));
const inheritedRes = (d) => folderResources(d.folderId, DF());

/** Abrir: PDF adjunto → visor propio; enlace → pestaña nueva (sin acceso a esta ventana) */
function openRes(r) {
  if (isPdfRes(r)) { ctx.openFile(r.fileId, r.fileName || r.title); return; }
  if (r.url) window.open(r.url, '_blank', 'noopener,noreferrer');
}
/** Elemento que abre el recurso: <a> para los enlaces (el navegador lo abre solo), botón para los PDF */
function resOpener(r, attrs, ...kids) {
  return isPdfRes(r) || !r.url
    ? el('button', { type: 'button', ...attrs, onclick: () => openRes(r) }, ...kids)
    : el('a', { href: r.url, target: '_blank', rel: 'noopener noreferrer', ...attrs }, ...kids);
}

/** Botones de las calculadoras, bajo la cabecera (de la ficha y de sus carpetas) */
function renderCalcs() {
  const d = store.drugs.get(curId);
  const box = $('#drug-calcs');
  const calcs = isRd() ? [...(d.resources || []), ...inheritedRes(d).flatMap((g) => g.items)].filter((r) => r.kind === 'calc') : [];
  box.classList.toggle('hidden', !calcs.length);
  box.replaceChildren(...calcs.map((r) => resOpener(r, { class: 'calc-btn', title: [r.title, r.year, r.url ? domainOf(r.url) : 'PDF'].filter(Boolean).join(' · ') },
    icon('calculator'), el('span', {}, r.title || domainOf(r.url)))));
}

/** Iconos junto a una pauta con recursos unidos a ella (lectura) */
function regResLinks(r) {
  const d = store.drugs.get(curId);
  const rs = (d?.resources || []).filter((x) => x.regId && x.regId === r.id);
  const ts = tablesOf(d).filter((t) => t.regId === r.id); // v1.36.0: tablas por peso de esta indicación
  return rs.length || ts.length ? [el('div', { class: 'reg-res' }, ...rs.map((x) => resOpener(x, { class: 'icon-btn reg-res-btn', title: `Abrir: ${x.title}`, 'aria-label': `Abrir: ${x.title}` }, icon(kindIcon(x.kind)))),
    ...ts.map((t) => el('button', { class: 'icon-btn reg-res-btn', type: 'button', title: `Tabla: ${t.title || 'por peso'}`, 'aria-label': `Abrir la tabla ${t.title || ''}`, onclick: () => ctx.openImage(t.fileId, t.title) }, icon('table'))))] : [];
}

/** Sección «Enlaces y bibliografía» */
function renderRes() {
  const d = store.drugs.get(curId);
  if (!d || !form) return;
  const rd = isRd();
  const sec = $('#drug-res-sec');
  const box = $('#drug-res');
  const own = ownRes(d);
  const inh = inheritedRes(d);
  const nInh = inh.reduce((s, g) => s + g.items.length, 0);
  if (rd) {
    sec.classList.remove('hidden');
    const items = [...own.map((r) => ({ r })), ...inh.flatMap((g) => g.items.map((r) => ({ r, from: g.folder })))];
    box.replaceChildren(...byKind(items).map((g) => el('div', { class: 'res-group' },
      el('div', { class: 'pres-glabel' }, g.label), ...g.items.map((x) => resRow(x.r, x.from)))));
    return;
  }
  sec.classList.remove('hidden');
  const state = { list: form.resources, regs: () => form.regimens, owner: { drugId: d.id }, onChange: () => { form.resources = state.list; changedLight(); } };
  box.replaceChildren(resEditor(state),
    nInh ? el('p', { class: 'muted small' }, icon('folder'), ` Además ${nInh === 1 ? 'sale 1 enlace' : `salen ${nInh} enlaces`} de ${inh.map((g) => `«${g.folder.name}»`).join(', ')} (se cambian en ⋯ de la carpeta → «Enlaces y bibliografía…»).`) : null);
}
function resRow(r, from = null) {
  const meta = [r.url ? domainOf(r.url) : `PDF${r.fileSize ? ` · ${formatBytes(r.fileSize)}` : ''}`, r.note].filter(Boolean).join(' · ');
  return el('div', { class: 'res-row' },
    resOpener(r, { class: 'res-main', title: r.url || r.fileName || '' },
      el('span', { class: 'res-ic' }, icon(isPdfRes(r) && r.kind !== 'calc' ? 'file-text' : kindIcon(r.kind))),
      el('span', { class: 'res-txt' },
        el('span', { class: 'res-title' }, r.title || domainOf(r.url) || 'Sin título', r.year ? el('span', { class: 'res-year' }, ` · ${r.year}`) : null),
        meta ? el('span', { class: 'res-meta' }, meta) : null,
        from ? el('span', { class: 'res-from' }, `De la carpeta ${from.name}`) : null)),
    r.url ? el('button', { class: 'icon-btn res-copy', type: 'button', title: 'Copiar enlace', 'aria-label': `Copiar el enlace de ${r.title}`,
      onclick: (e) => copyLine(r.url, e.currentTarget) }, icon('copy')) : null);
}

/**
 * Editor de una lista de recursos (ficha o carpeta). state = { list, regs: () => pautas | null, owner: {drugId}|{drugFolderId},
 * onChange, added: [fileId subidos ahora] }. Se vuelve a pintar solo.
 */
function resEditor(state) {
  const box = el('div', { class: 'res-edit' });
  const fileIn = el('input', { type: 'file', accept: 'application/pdf,.pdf', hidden: true });
  const changed = () => state.onChange?.();
  const render = () => box.replaceChildren(
    ...(state.list.length ? state.list.map(row) : [el('p', { class: 'muted small' }, 'Calculadoras, artículos, guías, fichas técnicas o PDF. Las calculadoras salen también como botones arriba de la ficha.')]),
    el('div', { class: 'res-add' },
      el('button', { class: 'btn sm', type: 'button', onclick: add }, '＋ Añadir enlace'),
      el('button', { class: 'btn sm', type: 'button', onclick: () => fileIn.click() }, '＋ Adjuntar PDF')),
    fileIn);
  const add = () => {
    state.list.push({ id: `r${regId()}`, title: '', url: '', kind: '', note: '', year: '', createdAt: Date.now() });
    changed(); render();
    box.querySelectorAll('.res-url')[state.list.length - 1]?.focus();
  };
  fileIn.addEventListener('change', async () => {
    const f = fileIn.files[0];
    fileIn.value = '';
    if (!f) return;
    if (f.type !== 'application/pdf' && !/\.pdf$/i.test(f.name)) { toast('Solo se pueden adjuntar PDF', 'error'); return; }
    try {
      toast('Subiendo PDF…');
      const fileId = await saveFile(f, { ...state.owner, name: f.name, kind: 'file' });
      (state.added ||= []).push(fileId);
      state.list.push({ id: `r${regId()}`, title: f.name.replace(/\.pdf$/i, ''), url: '', kind: 'biblio', note: '', year: '', fileId, fileName: f.name, fileSize: f.size, createdAt: Date.now() });
      changed(); render();
      toast('PDF adjuntado ✓', 'ok');
    } catch (e) { toast(e.message, 'error', 5000); }
  });
  const row = (r, i) => {
    const kind = el('select', { class: 'res-kind', 'aria-label': 'Tipo' }, el('option', { value: '' }, 'Tipo…'), ...RES_KINDS.map(([k, , , n]) => el('option', { value: k }, n)));
    kind.value = r.kind || '';
    kind.addEventListener('change', () => { r.kind = kind.value; changed(); });
    const title = el('input', { type: 'text', class: 'res-title-in', value: r.title || '', placeholder: 'Título', maxlength: 200, 'aria-label': 'Título' });
    title.addEventListener('input', () => { r.title = title.value; changed(); });
    const warn = el('span', { class: 'res-warn hidden' }, 'Enlace no válido (debe empezar por http:// o https://)');
    let urlBox;
    if (r.fileId) urlBox = el('div', { class: 'res-file' }, icon('paperclip'), ` ${r.fileName || 'PDF'}${r.fileSize ? ` · ${formatBytes(r.fileSize)}` : ''}`);
    else {
      urlBox = el('input', { type: 'url', class: 'res-url', value: r.url || '', placeholder: 'https://…', maxlength: 1000, inputmode: 'url', autocomplete: 'off', 'aria-label': 'Enlace' });
      // Al pegar o terminar de escribir: el dominio como título si está vacío y «Ficha técnica» si es de CIMA
      const apply = () => {
        const u = cleanUrl(urlBox.value);
        warn.classList.toggle('hidden', !urlBox.value.trim() || !!u);
        if (!u) return;
        r.url = u; urlBox.value = u;
        if (!r.title.trim()) { r.title = domainOf(u); title.value = r.title; }
        if (!r.kind) { const g = guessKind(u); if (g) { r.kind = g; kind.value = g; } }
        changed();
      };
      urlBox.addEventListener('input', () => { r.url = urlBox.value.trim(); warn.classList.add('hidden'); changed(); });
      urlBox.addEventListener('paste', () => setTimeout(apply, 0));
      urlBox.addEventListener('change', apply);
    }
    const year = el('input', { type: 'text', class: 'res-year-in', value: r.year || '', placeholder: 'Año / versión', maxlength: 40, 'aria-label': 'Año o versión' });
    year.addEventListener('input', () => { r.year = year.value; changed(); });
    const note = el('input', { type: 'text', class: 'res-note-in', value: r.note || '', placeholder: 'Nota corta (opcional)', maxlength: 300, 'aria-label': 'Nota' });
    note.addEventListener('input', () => { r.note = note.value; changed(); });
    let reg = null;
    const regs = state.regs ? state.regs() : null;
    if (regs) {
      reg = el('select', { class: 'res-reg', 'aria-label': 'Indicación' }, el('option', { value: '' }, 'Ninguna'),
        ...regs.map((x, k) => el('option', { value: x.id }, `${k + 1}. ${[x.indication, x.type].filter(Boolean).join(' · ') || 'Sin título'}`.slice(0, 80))));
      reg.value = regs.some((x) => x.id === r.regId) ? r.regId : '';
      reg.addEventListener('change', () => { if (reg.value) r.regId = reg.value; else delete r.regId; changed(); });
    }
    const mv = (dir) => { const a = state.list; [a[i], a[i + dir]] = [a[i + dir], a[i]]; changed(); render(); };
    const del = async () => {
      if (r.fileId && !await confirm('Quitar PDF', `¿Quitar «${r.title || r.fileName}»? El PDF se borrará si nada más lo usa.`, { okLabel: 'Quitar', danger: true })) return;
      state.list.splice(i, 1); changed(); render();
    };
    return el('div', { class: 'res-erow' },
      el('div', { class: 'res-erow-top' }, el('span', { class: 'res-ic' }, icon(kindIcon(r.kind))), title,
        i > 0 ? el('button', { class: 'icon-btn', type: 'button', title: 'Subir', 'aria-label': 'Subir', onclick: () => mv(-1) }, icon('arrow-up')) : null,
        i < state.list.length - 1 ? el('button', { class: 'icon-btn', type: 'button', title: 'Bajar', 'aria-label': 'Bajar', onclick: () => mv(1) }, icon('arrow-down')) : null,
        el('button', { class: 'icon-btn', type: 'button', title: 'Quitar', 'aria-label': 'Quitar este enlace', onclick: del }, icon('trash-2'))),
      urlBox, warn,
      el('div', { class: 'res-erow-grid' },
        el('label', { class: 'rf' }, 'Tipo', kind),
        el('label', { class: 'rf' }, 'Año / versión', year),
        reg ? el('label', { class: 'rf res-reg-f' }, 'Indicación', reg) : null),
      el('label', { class: 'rf' }, 'Nota', note));
  };
  render();
  return box;
}

/** ⋯ de una carpeta del Vademécum → «Enlaces y bibliografía…» (salen en todas sus fichas y subcarpetas) */
export async function editFolderResources(folderId) {
  const f = DF().get(folderId);
  if (!f) return;
  const before = clone(f.resources || []);
  const state = { list: clone(f.resources || []), regs: null, owner: { drugFolderId: folderId }, added: [] };
  const ok = await modal({
    title: `Enlaces y bibliografía · ${f.name}`,
    cls: 'res-modal',
    body: [el('p', { class: 'muted small' }, 'Salen en todas las fichas de esta carpeta y de sus subcarpetas, con la marca «De la carpeta …». Las calculadoras, también como botones arriba de cada ficha.'), resEditor(state)],
    actions: [{ label: 'Cancelar' }, { label: 'Guardar', primary: true, value: true }]
  });
  if (!ok) { ctx.dropFiles(state.added); return; } // PDF subidos sin guardar
  const list = cleanResList(state.list, null);
  const cur = DF().get(folderId);
  if (!cur) return;
  cur.resources = list; // reflejo inmediato
  patch('drugFolders', folderId, { resources: list, updatedAt: Date.now() });
  const keep = new Set(resFileIds(list));
  ctx.dropFiles([...resFileIds(before), ...state.added].filter((x) => !keep.has(x)));
  toast(list.length ? `Enlaces de «${f.name}» guardados ✓` : `«${f.name}» ya no tiene enlaces`, 'ok');
  if (curId) renderChrome();
}
