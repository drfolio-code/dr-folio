// Vademécum personal (v1.18.0): fichas de fármacos propias (no conectadas a ninguna fuente externa).
// Cada ficha = un principio activo con nombres comerciales, presentaciones, pautas (con su línea para el informe,
// que se copia de un toque) y «Mis notas» con el MISMO editor de las notas (lectura / edición).
// Datos y reglas: ver drugbody.js. Carpetas: el mismo explorador de Notas (TREES.drugs en app.js).
import { writeBatch, getDoc } from '../vendor/libs.js';
import { db } from './db.js';
import { store, put, patch, newId, folderPath, childFolders, flatFolders, commitBatch, ref, liveNotes } from './store.js';
import { el, $, debounce, norm, shortDate, longDate, download } from './util.js';
import { toast, modal, confirm, menu, picker, undoToast } from './ui.js';
import { icon } from './icons.js';
import { fitTitle } from './viewport.js';
import { copyText } from './snippets.js';
import { textToHtml } from './snipbody.js';
import { sanitize } from './editor.js';
import { addQuota, budget, buildBackup } from './backup.js';
import {
  REG_FIELDS, genLine, lineOf, regSummary, drugMatches, byName, liveDrugs, drugKey, drugByName,
  drugBodyOf, loadDrugBody, writeDrug, deleteDrugDocs, parseDrugImport, mergeList, regKey, regKeySet, hasDetail, EXTRA_LISTS, presBrandsOf,
  baseKey, drugByBase, withForm, duplicateGroups, mergeGroupLight, mergePres, presByGroup,
  DEFAULT_TAGS, scopeTagId, profOf, scopesToTags, tagIdsByName, drugProfile, setDrugProfile, profileView, tablesOf, presGroup, presSubgroups, presSplit, presInfoOf, presAmount
} from './drugbody.js';
import {
  SCOPES, scopeName, FLUIDS, REG_TYPES, regType, typeSlug
} from './chuletario.js';
import {
  RES_KINDS, kindIcon, cleanUrl, domainOf, guessKind, normResource, mergeResources, fixRegIds, folderResources, byKind, resLine, isPdfRes, resFileIds
} from './drugres.js';
import { saveFile } from './files.js';
import { initDrugEdit, editHead, editTags, editPres, editReg, editRegs, editList, editRes, editTables, saveFields, renameInd } from './drugedit.js';
import { indGroups, indKey, isGeneralInd, regCat, catOrder, VIA_NAMES, ROUTES as RT } from './drugind.js';
import { presEquiv, presParse, showUnit, rateLabel, presIssues, ISSUE_TXT, isPerf, perfRateOf, perfCalc, rateIn, rateUnitsFor, fmtHours, DIL_VOLS, easyDilution, diluentOf } from './drugperf.js';
import { openUnify, unifyWanted, dismissUnify, initUnify } from './drugunify.js';
import { fileUrl } from './files.js';
import { runFill, fillPending } from './drugfill.js';
import { tagOk, tagsOf, tagChip, setProfileFn } from './drugtags.js';
import {
  parseNum, hasPerKg, fmt, validKg, CALC_UNITS, CALC_PER, CALC_FREQS, normCalc, calcFromReg, calcOf, needsKg, presOptions, pickAmount,
  doseCalc, doseMain, calcLine, regCalcLine, calcDesc, calcListOf, tableOnly, rankPres, defaultLevel, doseShort, COMMON_FREQS, bracketTxt, routeOf, bracketFor, calcText, calcAmountText, calcFreqText, structuredCalc, reportDose, BUILDS, kgByHeight, PED_TYPES, kgByAge
} from './drugped.js';
import { formatBytes } from './util.js';
import { buildNameIndex, findDrugMentions, markDrugMentions } from './druglinks.js';
import { htmlOf } from './snipbody.js';
import { proposeFromFt, typeOfGroup } from './drugftfill.js';
import { dedupePres, dedupeBrands, presTidy, matchedBrand, presGroupView, PRES_GROUPS, FORM_LABELS, rankDrugs } from './drugbody.js';
import { CIMA_API, matchPresFt, ftTerm, FT_INFO_V, findFtAll, ftResource, ftOf, hasFt, ftSearchable, isAutoFt, CIMA_HOME, presFtOf, nregOf, FT_SECTIONS, FT_SEC_STYLE, ftSection, ftTokens, ftLabelTone, ftFreqTone, ftCheckDue, ftDiff, ftForget, cimaSuggest, comboDose, fetchCima, presMeds, brandMeds } from './drugft.js';
import { bodyOf } from './bodies.js';
import { isPresUpdate, runPresUpdate } from './drugpresup.js';
import { isRegUpdate, runRegUpdate } from './drugregup.js';
import { isInjectablePres } from './drugperf.js';
import { protoTable, protoLoad, protoMlh, roundMlh, isDil, dilConc, cleanPerfProto, offFt, SRC_NAME } from './drugproto.js';
import { bestAtc, isTopicalAtc, atcNote } from './drugatc.js';
import { isSyncFile, runSyncFile, syncOne, openSyncAll, fillNew, resyncQuiet } from './drugsyncui.js';
import { atcFolderFor, atcOf } from './drugreorg.js';
import { brandClean } from './drugcanon.js';
// v2.112.0: «principio activo + laboratorio» (genérico sin nombre propio), sea EFG o no: «Vitamina D3 Kern Pharma», «Apixabán Cinfa»
function isLabMed(m, d, tn) {
  const sn = String(m?.name || '').replace(/\s+EFG\b/i, '').replace(/\s+\d.*$/, '').trim();
  if (m?.gen && norm(m.name).startsWith(tn)) return true;
  return !!sn && !/\s-\S/.test(sn) && brandClean(sn, d?.name || '') === '';
}
import { SYNC_V, isAutoItem, regScope, syncDrug, cimaPres, ftFluids, brandPlan, brandGenOf, mergeBrandGen } from './drugsync.js';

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
let calcOpen = false;    // v1.45.0: pestaña «Dosis» abierta (antes: asistente desplegado). Se vuelve a «Ficha» al abrir otra ficha
let doseMode = '';       // v1.45.0: 'bolo' | 'perf' (Bolos · Perfusiones en la pestaña Dosis)
let perfSel = {};        // v1.45.0: perfusión: { key (id de la pauta), pres, amount, amountUnit, vol, rate, rateUnit }
/** v1.38.0: olvida peso y elecciones de la calculadora (al volver a la app) */
let kgAuto = false;      // v1.48.0: el peso es el predeterminado del adulto (75 kg), no escrito
let kgNoAuto = false;    // v1.48.0: se borró a mano: no se vuelve a poner 75 hasta abrir otra ficha
let kgSrc = '';          // v1.48.0: de dónde sale el peso pediátrico («aproximado · Preescolar», «estimado por edad · 3 años»)
let wMin = false;        // v1.57.0: recuadro del peso minimizado (pediatría) tras elegir el peso
let doseFirst = false;   // v1.71.0: peso puesto desde Escalas → las fichas se abren en la pestaña Dosis
let pedPick = '';        // v1.48.0: opción abierta en pediatría: '' | 'est' | 'approx'
export const ADULT_KG = 75;
// Peso con hasta 2 decimales (las fórmulas de talla dan cuartos de kilo: 16,25)
const kgFmt = (v) => String(Math.round(v * 100) / 100).replace('.', ',');
/** v1.67.0: peso estimado en Escalas → el de la calculadora del Vademécum (ya elegido y minimizado) */
export function setDrugKg(v, src) {
  if (!validKg(v)) return false;
  kg = v; kgAuto = false; kgNoAuto = false; kgSrc = src || ''; pedPick = ''; wMin = true; doseFirst = true;
  return true;
}
export function resetDrugCalc() { doseFirst = false; wMin = false; kg = 0; kgAuto = false; kgNoAuto = false; kgSrc = ''; pedPick = ''; calcSel = {}; calcOpen = false; doseMode = ''; perfSel = {}; }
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

/** v2.95.1: laboratorio sin la forma jurídica («Adamed Laboratorios S.L.U.» → «Adamed Laboratorios») */
/** v2.109.0: nombre del medicamento en dos partes para no cortarlo nunca: la marca en grande
 *  («Trixeo Aerosphere») y la dosis y forma abreviadas debajo («5 µg/7,2 µg/160 µg inhal. presurizado»). */
function ftNameParts(name, title) {
  const s = String(name || '').trim();
  const i = s.search(/\s\d/);
  const head = i > 2 ? s.slice(0, i).trim() : s;
  const tail = i > 2 ? s.slice(i).trim() : ''; // v2.110.0: el texto oficial entero (sin abreviar), que no se pierda nada
  return [el('b', { class: 'ftq-name', title: [s, title].filter(Boolean).join(' · ') }, head),
    tail ? el('span', { class: 'ftq-name-sub' }, tail) : null].filter(Boolean);
}
/** v2.110.0: laboratorio corto en una línea; tocarlo enseña el nombre completo (y vuelve a tocarlo, el corto) */
function labTapPill(l) {
  const p = labPill(l);
  if (!p) return p;
  const full = labLegal(l), short = labShort(l);
  if (full === short) return p;
  p.classList.add('lab-tap');
  p.setAttribute('role', 'button'); p.tabIndex = 0;
  const flip = () => { const on = !p.classList.contains('lab-full'); p.classList.toggle('lab-full', on); p.lastChild.textContent = on ? full : short; };
  p.addEventListener('click', flip);
  p.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip(); } });
  return p;
}
const labPill = (l) => (l ? el('span', { class: 'pl-mlab', title: `Laboratorio: ${labLegal(l)}` }, icon('building-2'), el('span', {}, labShort(l))) : null);
const labLegal = (l) => String(l || '').replace(/[,\s]+(S\.?\s?L\.?\s?U\.?|S\.?\s?A\.?\s?U?\.?|S\.?\s?L\.?|S\.?\s?p\.?\s?A\.?|GmbH|Ltd\.?|B\.?V\.?|N\.?V\.?|Inc\.?|AG|A\/S|Limited|Pharma\s+GmbH)\s*$/i, '').trim();
/** v2.109.0: nombre corto y reconocible del laboratorio: sin forma jurídica, país ni palabras genéricas
 *  («Astrazeneca Farmaceutica Spain, S.A.» → «Astrazeneca»; «Laboratorios Cinfa» → «Cinfa»). El nombre entero va en `title`. */
const LAB_FILLER = /\b(farmac[eé]utic[ao]s?|spain|espa[ñn]a|iberia|ib[eé]rica|healthcare|industria|international|corporation|europe|group|laboratori(?:os?|es)|laboratoires?|productos|qu[ií]mic[ao]s?|s\.?\s?a\.?|s\.?\s?l\.?)\b\.?/gi;
const labShort = (l) => {
  const full = labLegal(l);
  const core = full.replace(LAB_FILLER, ' ').replace(/[,.\-–\s]+$/, '').replace(/^[,.\-–\s]+/, '').replace(/\s{2,}/g, ' ').trim().replace(/^(?:y|de|del|e)\s+/i, '').replace(/\s+(?:y|de|del|e)$/i, '');
  return core.length >= 3 ? core : full;
};
/** v2.95.0: presentaciones de una marca y texto corto para la tarjeta de búsqueda */
const bqPres = (d, b) => (d.presentations || []).filter((p) => presBrandsOf(d, p).includes(b));
const bqPresCount = (d, b) => { const n = bqPres(d, b).length; return n ? `${n} ${n > 1 ? 'presentaciones' : 'presentación'}` : 'tu favorita'; };
/** Tarjeta de un fármaco: tocar = abrir · ☆ = favorito · 📋 = copiar (si tiene una sola pauta) */
/** v2.74.0: generación de una cefalosporina (para la lista) */
export const drugNote = (d) => atcNote(atcOf(d));
export function drugCard(d, { search = '', showPath = false, onLongPress = null, onOpen = null } = {}) {
  // v2.103.0: tarjeta simple: ★ arriba a la izquierda · nombre entero (sin cortar palabras) · marca o marcas · grupo
  const bq = search ? matchedBrand(d, norm(search.trim()).split(/\s+/).filter(Boolean)) : '';
  const open = () => (onOpen ? onOpen(d.id, { brand: bq }) : openDrug(d.id, { push: true, brand: bq }));
  const gs = genSet(d);
  const all = d.brands || [];
  const coms = all.filter((b) => !gs.has(b));
  const shown = bq ? [bq] : (coms.length ? coms : all).slice(0, 3);
  const more = bq ? 0 : (coms.length ? coms : all).length - shown.length;
  const tag = (b) => (gs.has(b) ? el('span', { class: 'dc2-tag gen' }, 'EFG') : (d.brands || []).includes(b) ? el('span', { class: 'dc2-tag', 'aria-label': 'Marca' }, el('span', { class: 'rmark' }, 'R')) : el('span', { class: 'dc2-tag fav' }, icon('star')));
  // los nombres compuestos se parten por «/» y no a mitad de palabra
  const nameNode = (t) => { const f = document.createDocumentFragment(); String(t).split('/').forEach((part, k) => { if (k) f.append('/', el('wbr')); f.append(markText(part, search)); }); return f; };
  const parts = showPath ? drugPathText(d.folderId).split(' › ').filter(Boolean) : [];
  const where = parts.slice(-2).join(' › ');
  const note = atcNote(atcOf(d));
  const card = el('div', {
    class: `note-card drug-card dc2 ${d.id === curId ? 'active' : ''}`, role: 'button', tabindex: '0',
    onclick: (e) => { if (e.target.closest('.dc2-star') || (onLongPress && onLongPress(card))) return; open(); },
    onkeydown: (e) => { if (e.key === 'Enter' && e.target === e.currentTarget) open(); }
  },
    el('div', { class: 'dc2-head' },
      d.trashed ? null : el('button', {
        class: `dc2-star ${d.favorite ? 'on' : ''}`, type: 'button',
        title: d.favorite ? 'Quitar de favoritos' : 'Añadir a favoritos', 'aria-label': d.favorite ? 'Quitar de favoritos' : 'Añadir a favoritos',
        onclick: (e) => { e.stopPropagation(); toggleFavorite(d.id); }
      }, icon('star')),
      el('div', { class: 'dc2-name' }, nameNode(d.name || 'Sin nombre'),
        note ? el('span', { class: 'atc-note' }, ` ${note}`) : null,
        profOf(d) !== drugProfile() || (showPath && isPed(d) && search) ? el('span', { class: 'prof-badge' }, isPed(d) ? 'Pediátrico' : 'Adulto') : null)),
    shown.length ? el('div', { class: 'dc2-brands' }, tag(shown[0]),
      el('span', { class: 'dc2-bn' }, ...shown.map((b, k) => el('span', { class: 'dc2-b' }, k ? ' · ' : '', bq ? el('b', {}, markText(b, search)) : markText(b, search))),
        more > 0 ? el('span', { class: 'dc2-more' }, ` +${more}`) : null)) : null,
    where || d.trashed ? el('div', { class: 'dc2-where' }, d.trashed ? `En la papelera · ${shortDate(d.trashedAt)}` : [el('span', { class: 'dc2-ico' }, icon('folder')), el('span', { class: 'dc2-wt' }, where)]) : null);
  if (where) card.querySelector('.dc2-where').title = parts.join(' › ');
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

/** v2.110.0: nombre del principio activo en lectura: las combinaciones se parten por «/» (nunca a mitad de palabra)
 *  y, si son largas, con la letra algo más pequeña. Editando se ve el campo de siempre. */
function renderTitleView(name) {
  const v = $('#drug-title-view');
  if (!v) return;
  const parts = String(name || '').split(/\s*\/\s*/).filter(Boolean);
  const nodes = [];
  parts.forEach((p, i) => { if (i) nodes.push(el('span', { class: 'dtv-sl' }, '/'), document.createElement('wbr')); nodes.push(el('span', { class: 'dtv-p' }, p)); });
  v.replaceChildren(...(nodes.length ? nodes : [el('span', { class: 'muted' }, 'Sin nombre')]));
  const len = String(name || '').length;
  v.classList.toggle('long', len > 22);
  v.classList.toggle('xlong', len > 34);
  v.title = name || '';
}
/** v2.110.0: revisar las fichas una a una: aviso visible también en lectura, «✓ Revisada», «Siguiente ›» (salta a la
 *  siguiente pendiente por orden alfabético del perfil abierto) y cuántas quedan. Tras «✓ Revisada» el aviso pasa a verde
 *  con «Siguiente pendiente ›» para seguir sin volver a la lista. */
let justReviewed = '';
const pendingDrugs = () => liveDrugs().filter((x) => x.reviewed === false).sort(byName);
function nextPending(id) {
  const list = pendingDrugs().filter((x) => x.id !== id);
  if (!list.length) return null;
  const cur = store.drugs.get(id);
  return list.find((x) => byName(x, cur || {}) > 0) || list[0];
}
function renderReviewBar(d, trashed) {
  const bar = $('#drug-review');
  const left = pendingDrugs().filter((x) => x.id !== d.id).length;
  const pend = d.reviewed === false;
  const done = !pend && justReviewed === d.id;
  bar.classList.toggle('hidden', trashed || (!pend && !done));
  bar.classList.toggle('rv-done', done);
  $('#drug-review-txt').replaceChildren(...(done
    ? [el('b', {}, '✓ Revisada'), el('span', { class: 'rv-left' }, left ? ` · quedan ${left}` : ' · no queda ninguna pendiente')]
    : [el('b', {}, '⚠ Pendiente de revisar'), el('span', { class: 'rv-left' }, left ? ` · quedan ${left + 1}` : ''), el('span', { class: 'rv-more' }, ' · comprueba las dosis antes de usarla')]));
  $('#drug-reviewed').classList.toggle('hidden', done);
  const nx = $('#drug-review-next');
  nx.classList.toggle('hidden', !left);
  nx.textContent = done ? 'Siguiente pendiente ›' : 'Siguiente ›';
  nx.classList.toggle('primary', done);
}
function goNextPending() {
  if (!curId) return;
  const n = nextPending(curId);
  if (!n) { toast('No quedan fichas pendientes de revisar ✓', 'ok'); return; }
  flushDrug(); openDrug(n.id);
}
/** v2.110.0: una sola vez (decisión de Adrián): todas las fichas vuelven a «Pendiente de revisar» para revisarlas a mano */
let pendMigrating = false;
export async function migrateAllPending() {
  if (pendMigrating || !store.loaded.drugs || store.fromCache.drugs || !store.loaded.settings || store.fromCache.settings || !navigator.onLine) return;
  if (store.settings?.get('vademecum')?.allPending1) return;
  const todo = [...store.drugs.values()].filter((d) => !d.trashed && d.reviewed !== false);
  if (budget().w < todo.length + 10) return;
  pendMigrating = true;
  try {
    let batch = writeBatch(db), n = 0;
    for (const d of todo) {
      batch.set(ref('drugs', d.id), { reviewed: false, reviewedAt: null }, { merge: true }); // sin updatedAt
      d.reviewed = false;
      if (++n >= 400) { await commitBatch(batch); batch = writeBatch(db); n = 0; }
    }
    if (n) await commitBatch(batch);
    addQuota(todo.length + 1, 0);
    await put('settings', 'vademecum', { allPending1: Date.now(), updatedAt: Date.now() });
    if (todo.length) toast(`${todo.length} fichas marcadas «Pendiente de revisar» para revisarlas una a una`, 'ok');
    if (curId) renderChrome();
    ctx.renderList?.(); ctx.renderSidebar?.();
  } catch (e) { console.warn('migrateAllPending', e); } finally { pendMigrating = false; }
}
function setReviewed(id, on) {
  const d = store.drugs.get(id);
  if (!d) return;
  d.reviewed = on;
  justReviewed = on ? id : '';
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
export function pickDrug(query = '') {
  const items = liveDrugs('all').sort(byName).map((d) => ({ id: d.id, label: `${d.name || 'Sin nombre'}${isPed(d) ? ' (pediátrico)' : ''}`, sub: [(d.brands || []).join(', '), drugPathText(d.folderId)].filter(Boolean).join(' · ') }));
  return picker(query ? 'Enlazar a fármaco' : 'Insertar fármaco', items, { query, placeholder: 'Principio activo o nombre comercial…', emptyText: 'No hay fármacos que coincidan (créalos en el Vademécum)' })
    .then((id) => (id ? { id, name: store.drugs.get(id)?.name || 'Fármaco' } : null));
}

// ---------- v2.122.0: buscar otro fármaco desde la ficha, sin volver a la portada ----------
/** Ventana con buscador (principio activo o marca, como Buscar): tocar un resultado abre su ficha («atrás» vuelve a la de antes). */
export function quickDrugSearch() {
  let both = false;
  const input = el('input', { type: 'search', placeholder: 'Busca un fármaco o una marca', autocomplete: 'off', enterkeyhint: 'search', 'data-own-enter': '1' });
  const list = el('div', { class: 'qds-list' });
  const tg = el('button', { type: 'button', class: 'linkbtn small' });
  let close = () => {};
  const go = (id, o = {}) => { close(); openDrug(id, { push: true, brand: o.brand || '' }); };
  const render = () => {
    const q = input.value.trim();
    const words = norm(q).split(/\s+/).filter(Boolean);
    tg.textContent = both ? `Solo ${drugProfile() === 'ped' ? 'pediátrico' : 'adulto'}` : `Incluir ${drugProfile() === 'ped' ? 'adulto' : 'pediátrico'}`;
    if (!words.length) {
      const rec = liveDrugs(both ? 'all' : drugProfile()).filter((d) => d.id !== curId && d.lastViewedAt).sort((a, b) => b.lastViewedAt - a.lastViewedAt).slice(0, 8);
      list.replaceChildren(...(rec.length ? [el('div', { class: 'qds-h muted small' }, 'Recientes'), ...rec.map((d) => drugCard(d, { showPath: true, onOpen: go }))]
        : [el('div', { class: 'list-empty' }, 'Escribe el principio activo o una marca')]));
      return;
    }
    const res = rankDrugs(liveDrugs(both ? 'all' : drugProfile()).filter((d) => drugMatches(d, words)), words).slice(0, 60);
    list.replaceChildren(...(res.length ? res.map((d) => drugCard(d, { search: q, showPath: true, onOpen: go })) : [el('div', { class: 'list-empty' }, 'No hay fármacos que coincidan')]));
  };
  input.addEventListener('input', render);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); list.querySelector('.drug-card')?.click(); } });
  tg.addEventListener('click', () => { both = !both; render(); input.focus(); });
  render();
  modal({ title: 'Buscar fármaco', cls: 'qds-modal', body: el('div', { class: 'qds' }, input, el('div', { class: 'qds-opt' }, tg), list), actions: [], onOpen: (_b, c) => { close = c; } });
}

// ---------- Ventanita de un fármaco enlazado o mencionado en una nota (v1.58.0) ----------
const SHEET_MQ = '(max-width: 639px), (max-height: 520px) and (orientation: landscape) and (max-width: 1099px)';
let popClose = null;
export function closeDrugPopover() { popClose?.(); }
/** Nombre, presentaciones, indicaciones con Copiar y «Abrir ficha». Popover junto al texto; hoja desde abajo en el móvil. */
export function drugPopover(id, anchor, { onOpen } = {}) {
  closeDrugPopover();
  let d = store.drugs.get(id);
  if (d?.trashed && d.mergedInto && store.drugs.get(d.mergedInto) && !store.drugs.get(d.mergedInto).trashed) d = store.drugs.get(d.mergedInto);
  if (!d || d.trashed) { toast(store.loaded.drugs ? 'Ese fármaco ya no está en el Vademécum' : 'Cargando el Vademécum…', store.loaded.drugs ? 'error' : 'info'); return; }
  const name = d.name || 'Sin nombre';
  const brands = (d.brands || []).filter(Boolean);
  const pres = (d.presentations || []).filter(Boolean);
  const maxPres = 8;
  const presRow = pres.length ? el('div', { class: 'dp-pres' }, ...pres.slice(0, maxPres).map((p) => {
    const lb = presLabel(p, name, presBrandsOf(d, p));
    return el('span', { class: 'chip dp-chip', title: p }, lb.main, lb.sub ? el('span', { class: 'pc-conc' }, ` · ${lb.sub}`) : null);
  }), pres.length > maxPres ? el('span', { class: 'muted small' }, `+${pres.length - maxPres} más`) : null) : null;
  const regRow = (r) => {
    const sc = structuredCalc(r) ? normCalc(r.calc) : null;
    const main = sc && str(r.text).trim() === calcText(sc) ? [calcAmountText(sc), calcFreqText(sc, { all: true }), sc.duration].filter(Boolean).join(' · ')
      : str(r.text).trim() || [r.dose, r.freq, r.duration].map((x) => str(x).trim()).filter(Boolean).join(' · ') || calcDesc(normCalc(r.calc)) || str(r.route).trim();
    const line = lineOf(name, r);
    const tag = routeTag(regCat(r));
    const note = str(r.note).trim();
    return el('div', { class: 'dp-reg' },
      el('div', { class: 'dp-reg-body' },
        note ? el('div', { class: 'reg-note' }, note) : null,
        el('div', { class: 'reg-main' }, tag ? rtTag(tag) : null, el('span', { class: 'reg-text' }, markMax(main || line)))),
      el('button', { class: 'reg-copy mini', type: 'button', title: `Copiar: ${line}`, 'aria-label': `Copiar: ${line}`, onclick: (e) => copyLine(line, e.currentTarget) }, icon('copy')));
  };
  const groups = indGroups(d.regimens || []);
  const regs = groups.length ? el('div', { class: 'dp-regs reading-regs' }, ...groups.map((g) => el('div', { class: 'dp-ind' },
    g.title && !isGeneralInd(g.title) ? el('div', { class: 'dp-ind-t' }, g.title) : null,
    ...catOrder(g.items).map(({ r }) => regRow(r))))) : el('p', { class: 'muted small' }, 'Sin indicaciones todavía.');
  peekPopover(anchor, name, (close) => [
    brands.length ? el('div', { class: 'dp-brands muted small' }, brands.join(' · ')) : null,
    d.reviewed === false ? el('div', { class: 'dp-review small' }, icon('triangle-alert'), ' Pendiente de revisar') : null,
    presRow, regs,
    el('div', { class: 'dp-foot' }, el('button', { class: 'btn primary', type: 'button', onclick: () => { close(); onOpen?.(d.id); } }, icon('pill'), ' Abrir ficha'))
  ].filter(Boolean));
}

/**
 * v2.11.0: ventanita común para todo lo enlazado (fármaco, escala, apunte, prerredactado, documento).
 * build(close) devuelve los elementos del cuerpo. Popover junto al texto en tablet/PC; hoja desde abajo en el móvil.
 */
export function peekPopover(anchor, title, build, { cls = '' } = {}) {
  closeDrugPopover();
  let close = () => {};
  const body = build(() => close());
  if (window.matchMedia(SHEET_MQ).matches || !anchor?.getBoundingClientRect) {
    modal({ title, body: el('div', { class: 'drug-pop-body' }, ...body), actions: [], cls: `dsheet drug-pop ${cls}`, autofocus: false,
      onOpen: (_b, c) => { close = () => c(); popClose = close; } }).then(() => { popClose = null; });
    return;
  }
  const box = el('div', { class: `drug-popover ${cls}`, role: 'dialog', 'aria-label': title },
    el('div', { class: 'dp-head' }, el('strong', { class: 'dp-name' }, title),
      el('button', { class: 'icon-btn sm', type: 'button', 'aria-label': 'Cerrar', onclick: () => close() }, icon('x'))),
    el('div', { class: 'drug-pop-body' }, ...body));
  document.body.append(box);
  const r = anchor.getBoundingClientRect();
  const W = Math.min(400, window.innerWidth - 16);
  box.style.width = `${W}px`;
  const h = box.offsetHeight;
  const below = window.innerHeight - r.bottom - 8;
  const top = below >= Math.min(h, 320) || below > r.top ? r.bottom + 6 : Math.max(8, r.top - 6 - h);
  box.style.top = `${Math.round(top)}px`;
  box.style.left = `${Math.round(Math.max(8, Math.min(r.left, window.innerWidth - W - 8)))}px`;
  box.style.maxHeight = `${Math.round(Math.max(200, top > r.top ? window.innerHeight - top - 8 : r.top - 14))}px`;
  const outside = (e) => { if (!box.contains(e.target) && e.target !== anchor) close(); };
  const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  const onScroll = (e) => { if (!box.contains(e.target)) close(); };
  close = () => {
    box.remove(); popClose = null;
    document.removeEventListener('pointerdown', outside, true); document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('scroll', onScroll, true); window.removeEventListener('resize', close);
  };
  popClose = close;
  setTimeout(() => {
    document.addEventListener('pointerdown', outside, true); document.addEventListener('keydown', onKey, true);
    window.addEventListener('scroll', onScroll, true); window.addEventListener('resize', close);
  }, 0);
  box.querySelector('.dp-foot .btn')?.focus({ preventScroll: true });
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
      const keys = regKeySet(a.regimens);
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
    const keys = regKeySet(d.regimens);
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
// v1.43.0: el botón y el aviso «Plantilla de carpetas / Cargar» se eliminaron; la URL la sigue usando la reorganización (drugreorg.js)
export const TEMPLATE_VERSION = 4; // v4 (v1.25.0): revisada con el Chuletario y fichas técnicas
/** v2.45.0: tras actualizar desde la ficha técnica, repinta la ficha abierta y la lista */
const syncDone = (ids) => { if (curId && ids.includes(curId)) setTimeout(() => { const d = store.drugs.get(curId); if (d) fillForm(d); }, 200); ctx.renderList(); };
/** Herramientas → «Actualizar todo desde la ficha técnica» */
/**
 * v2.66.0: ficha nueva rellenada desde CIMA: presentaciones, marcas, indicaciones y dosis, contraindicaciones,
 * observaciones, sueros, ficha técnica (y la de cada presentación), grupo ATC y, si no elegiste carpeta, la de su grupo.
 */
export async function fillFromCima(id, { autoFolder = true } = {}) {
  let d = store.drugs.get(id);
  if (!d) return;
  if (!navigator.onLine) { toast('Sin conexión: la ficha se rellenará sola con CIMA cuando vuelvas a tener conexión', '', 5000); return; }
  const t = el('div', { class: 'toast' }, `Leyendo la ficha técnica de ${d.name} en CIMA…`);
  $('#toast-root')?.append(t);
  try {
    // primero presentaciones, ficha técnica de cada una, versión y ATC; después indicaciones y listas (necesitan las presentaciones)
    await refreshFt(id, { auto: true, bg: true });
    d = store.drugs.get(id);
    const ok = await fillNew(d, { templateUrl: TEMPLATE_URL, onDone: syncDone });
    if (!ok && !(d.presentations || []).length) { toast(`No se ha encontrado «${d.name}» en CIMA. Puedes rellenar la ficha a mano.`, 'error', 6000); return; }
    d = store.drugs.get(id);
    if (autoFolder && d && !d.folderId) {
      const f = await atcFolderFor(d);
      if (f) { patch('drugs', id, { folderId: f }); d.folderId = f; }
    }
    if (curId === id) fillForm(store.drugs.get(id));
    ctx.renderList(); ctx.renderSidebar();
  } catch (e) { console.warn('CIMA', e); toast('No se pudo leer CIMA. Toca «Actualizar» en Presentaciones más tarde.', 'error', 6000); }
  finally { t.remove(); }
}
export const openFtSyncAll = (profile) => { flushDrug(); openSyncAll({ templateUrl: TEMPLATE_URL, onDone: syncDone, profile }); };
/** v2.124.0: «perfusiones.json»: diluciones estándar de perfusión de cada fármaco (drugs.perfProto). Las que faltan, se crean. */
async function runPerfStore(raw) {
  const all = [...store.drugs.values()].filter((d) => !d.trashed && profOf(d) !== 'ped');
  const find = (it) => { for (const n of [it.name, ...(it.alias || [])]) { const d = all.find((x) => drugKey(x.name) === drugKey(n)) || all.find((x) => baseKey(x.name) && baseKey(x.name) === baseKey(n)); if (d) return d; } return null; };
  const have = [], miss = [];
  for (const it of raw.drugs) { const pp = cleanPerfProto(it?.perfProto); if (!it?.name || !pp) continue; const d = find(it); if (d) { if (!have.some((x) => x.d === d)) have.push({ d, pp }); } else miss.push({ name: it.name, pp }); }
  if (!have.length && !miss.length) { toast('El archivo no trae diluciones', 'error', 4000); return; }
  const cb = el('input', { type: 'checkbox', checked: true });
  const ok = await modal({ title: 'Diluciones de perfusión', cls: 'dsheet sy-modal',
    body: [el('p', {}, `${have.length} fichas tendrán sus diluciones estándar en la calculadora (pestaña Perfusiones): preparación, tabla de mL/h por peso y dosis de carga.`),
      miss.length ? el('label', { class: 'chk-line' }, cb, ` Crear las ${miss.length} que no tienes (${miss.map((x) => x.name).join(', ')}): se rellenan solas desde CIMA`) : null,
      el('p', { class: 'muted small' }, raw.source || '')].filter(Boolean),
    actions: [{ label: 'Cancelar' }, { label: 'Guardar', primary: true, value: true }] });
  if (!ok) return;
  const make = miss.length && cb.checked ? miss : [];
  if (budget().w < have.length + make.length + 20) { toast('Hoy no quedan escrituras suficientes: inténtalo mañana', 'error', 5000); return; }
  const b = writeBatch(db), now = Date.now();
  for (const { d, pp } of have) { b.update(ref('drugs', d.id), { perfProto: pp }); d.perfProto = pp; }
  for (const { name, pp } of make) {
    const id = newId('drugs');
    const data = { ...blankDrug({ name, now, reviewed: false }), perfProto: pp };
    delete data.profile; // siempre en el adulto
    b.set(ref('drugs', id), data); store.drugs.set(id, { id, ...data });
  }
  await commitBatch(b);
  addQuota(have.length + make.length, 0);
  toast(`Diluciones guardadas en ${have.length + make.length} fichas`, 'ok', 5000);
  if (curId) { const d = store.drugs.get(curId); if (d) fillForm(d); }
  ctx.renderList(); ctx.renderSidebar();
}
async function runImport(text, fileName, folderId, { template = false } = {}) {
  // v1.41.0: archivo «Actualizar presentaciones» (CIMA): solo presentaciones, marcas, vía y forma
  if (!template) { let raw = null; try { raw = JSON.parse(text); } catch { /* lo dice parseDrugImport */ } if (isPresUpdate(raw)) { await runPresUpdate(raw, { onDone: (ids) => { if (curId && ids.includes(curId)) fillForm(store.drugs.get(curId)); ctx.renderList(); } }); return; }
    // v2.45.0: «Actualizar desde la ficha técnica» (Chuletario + CIMA)
    if (Number(raw?.perfStore) >= 1 && Array.isArray(raw.drugs)) { await runPerfStore(raw); return; }
    if (isSyncFile(raw)) { await runSyncFile(raw, { templateUrl: TEMPLATE_URL, onDone: syncDone, onResync: () => { resyncTried.clear(); resyncAll(); } }); return; }
    if (isRegUpdate(raw)) { await runRegUpdate(raw, { onDone: (ids) => { if (curId && ids.includes(curId)) setTimeout(() => { const d = store.drugs.get(curId); if (d) fillForm(d); }, 300); ctx.renderList(); } }); return; } }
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
const regSig = (r) => `${regKey({ ...r, indication: r.indOrig || r.indication })}|${JSON.stringify(normCalc(r?.calc) || null)}`;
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
      const keys = regKeySet(regs);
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
export { openUnify };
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
export function openDrug(id, { push = false, focusTitle = false, fromHash = false, brand = '' } = {}) {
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
  if (!same) { saveSoon.flush(); calcSel = {}; calcOpen = false; doseMode = ''; perfSel = {}; kgNoAuto = false; pedPick = ''; if (kgAuto && isPed(d)) { kg = 0; kgAuto = false; } if (doseFirst && kg) calcOpen = true; } // v1.39.0: el peso se conserva (mismo paciente)
  curId = id;
  if (brand) brandFocus(d, brand); // v2.95.0: abierta desde la búsqueda de una marca
  if (!same || focusTitle) {
    dirtyLight = false; dirtyBody = false;
    reading = !focusTitle; // v1.29.0: la ficha se abre siempre en lectura (se edita por secciones)
    notesEdit = false;
  }
  ctx.showPane('drug');
  if (!same) { fillForm(d); $('#drug-scroll').scrollTop = 0; } else renderChrome();
  if (brand) setTimeout(scrollToBrand, 80);
  $('#drug-status').textContent = '';
  if (!fromHash) ctx.pushHash(!push);
  ctx.renderList();
  if (focusTitle) $('#drug-title').focus();
  ctx.updateWakeLock();
  // Última consulta («Recientes»): como mucho una escritura cada 10 minutos por ficha
  if (!d.trashed && Date.now() - (d.lastViewedAt || 0) > 10 * 60000) { d.lastViewedAt = Date.now(); patch('drugs', id, { lastViewedAt: d.lastViewedAt }); }
  autoFtCheck(id); // v2.38.0: comprueba sola la ficha técnica en CIMA cada 30 días
}

/** v2.95.0: la ficha se abre con la marca buscada: sus presentaciones marcadas y a la vista, la marca resaltada */
function brandFocus(d, b) {
  const st = secState();
  Object.assign(st, { bq: b, all: true, route: '', form: '', pick: false, selp: '' }); // v2.95.1: sin elegir ninguna: solo se tiñen las suyas
}
function scrollToBrand() {
  const sc = $('#drug-scroll');
  const t = document.querySelector('#drug-pres-list .pres-line.bq') || document.querySelector('#drug-pres-list .bq-box');
  if (!sc || !t) return;
  const bar = document.querySelector('#drug-pres-list .pres-bar');
  const off = (bar?.offsetHeight || 0) + 70;
  const y = sc.scrollTop + t.getBoundingClientRect().top - sc.getBoundingClientRect().top - off;
  if (y > 0) sc.scrollTo({ top: y, behavior: 'smooth' });
  for (const x of document.querySelectorAll('#drug-pres-list .pres-line.bq')) { x.classList.remove('bq-flash'); void x.offsetWidth; x.classList.add('bq-flash'); }
}

export function closeDrug({ fromHash = false } = {}) {
  saveSoon.flush();
  curId = null;
  secMem = { id: null, st: {} };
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
  $('#drug-title').value = d.name || ''; renderTitleView(d.name);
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
  c.dataset.placeholder = b ? 'Tus notas: ajustes renal/hepático, interacciones, trucos… (mismo editor que los apuntes)' : 'Cargando tus notas…';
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
function sectionEdit(ed, add, btn = null) {
  const id = curId;
  const d = store.drugs.get(id);
  if (!d || d.trashed) return;
  saveSoon.flush();
  if (!reading) setReading(true); // «Editar todo» abierto: se guarda y se vuelve a lectura antes
  if (add === 'regs') return editReg(id, null);
  // v1.44.0: «＋» de una indicación = otra vía o dosis con ese título; lápiz del título = renombrar todas sus pautas
  if (add?.startsWith('ind:')) { const r = (d.regimens || []).find((x) => x.id === add.slice(4)); return editReg(id, null, { indication: r?.indication || '' }); }
  if (add === 'pres') return editPres(id, { addNew: true });
  if (add) ed = add; // v1.36.0: «＋» de una sección vacía = su editor
  if (ed === 'head') return editHead(id);
  if (ed === 'tags') return editTags(id);
  if (ed === 'regs') return editRegs(id);
  if (ed.startsWith('ind:')) return renameInd(id, ed.slice(4));
  // v1.46.0: lápiz de una indicación = menú (renombrar, editar cada vía o dosis, añadir otra): las filas quedan limpias
  if (ed.startsWith('indm:')) {
    const r0 = (d.regimens || []).find((x) => x.id === ed.slice(5));
    if (!r0) return null;
    const k = indKey(r0.indication);
    const mine = (d.regimens || []).map((r, i) => ({ r, i })).filter((x) => indKey(x.r.indication) === k);
    const lbl = (r) => { const c = regCat(r); const t = str(r.text || r.dose).replace(/\s+/g, ' ').trim(); return `${c.cat === 'perf' ? 'Perfusión' : c.via ? `${c.label} ${c.via}` : c.label || 'Pauta'}: ${t.length > 34 ? `${t.slice(0, 33)}…` : t}`; };
    return menu(btn || $('#drug-regs'), [
      ...catOrder(mine.map((x) => x.r)).map(({ r }) => ({ icon: 'pencil', label: lbl(r), onClick: () => editReg(id, (d.regimens || []).indexOf(r)) })),
      { icon: 'plus', label: 'Añadir otra vía o dosis', onClick: () => editReg(id, null, { indication: r0.indication || '' }) },
      '-',
      { icon: 'square-pen', label: 'Renombrar la indicación', onClick: () => renameInd(id, r0.id) }]);
  }
  if (ed.startsWith('reg:')) { const i = (d.regimens || []).findIndex((r) => r.id === ed.slice(4)); return i >= 0 ? editReg(id, i) : null; }
  if (ed === 'pres') return editPres(id);
  if (['obs', 'observations', 'contraindications', 'compat'].includes(ed)) return editList(id, ed);
  if (ed === 'res') return editRes(id);
  if (ed === 'tables' || add === 'tables') return editTables(id);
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
    if ($('#drug-title').value !== (d.name || '')) { $('#drug-title').value = d.name || ''; renderTitleView(d.name); fitTitle($('#drug-title')); }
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
/* v2.81.0: ruta del grupo farmacológico encima del nombre (cada tramo lleva a esa carpeta) y,
   debajo, los otros fármacos de la misma carpeta para pasar de uno a otro. */
function renderTree(d) {
  const box = $('#drug-tree');
  if (!box) return;
  const path = d.folderId ? folderPath(d.folderId, DF()) : [];
  const go = (id) => { flushDrug(); ctx.goFolder?.(id); };
  const seg = (label, id, cls = '') => el('button', { type: 'button', class: `dt-seg ${cls}`, title: id ? `Ir a «${label}»` : 'Ir al Vademécum', onclick: () => go(id) }, label);
  const crumbs = el('div', { class: 'dt-crumbs' },
    seg(isPed(d) ? 'Vademécum pediátrico' : 'Vademécum', null, 'root'),
    ...path.flatMap((f, i) => [el('span', { class: 'dt-sep', 'aria-hidden': 'true' }, '›'), seg(f.name, f.id, i === path.length - 1 ? 'last' : '')]));
  const parts = [crumbs];
  if (d.folderId && !d.trashed) {
    const sib = liveDrugs(profOf(d)).filter((x) => x.folderId === d.folderId).sort(byName);
    if (sib.length > 1) {
      const chip = (x) => x.id === d.id
        ? el('span', { class: 'dt-drug cur', 'aria-current': 'true' }, x.name)
        : el('button', { type: 'button', class: 'dt-drug', onclick: () => { flushDrug(); openDrug(x.id); } }, x.name);
      parts.push(el('div', { class: 'dt-sibs' }, el('span', { class: 'dt-lbl' }, `En ${path.at(-1)?.name || 'esta carpeta'} · ${sib.length}`), ...sib.map(chip)));
    }
  }
  box.replaceChildren(...parts);
  const c = box.querySelector('.dt-crumbs');
  if (c) c.scrollLeft = c.scrollWidth;
  const sb = box.querySelector('.dt-sibs'), cur = sb?.querySelector('.cur');
  if (sb && cur) sb.scrollLeft = Math.max(0, cur.offsetLeft - sb.offsetLeft - 40);
}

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
  renderTree(d);
  const fav = $('#drug-fav');
  fav.classList.toggle('on', !!d.favorite);
  fav.classList.toggle('hidden', trashed);
  fav.title = d.favorite ? 'Quitar de favoritos' : 'Añadir a favoritos';
  renderReviewBar(d, trashed);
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

/** v2.41.0: la misma ficha en el otro perfil (mismo principio activo) o null */
function twinOf(d) {
  const k = baseKey(d.name) || drugKey(d.name);
  if (!k) return null;
  const p = profOf(d);
  return liveDrugs('all').find((x) => x.id !== d.id && !x.trashed && profOf(x) !== p && (baseKey(x.name) || drugKey(x.name)) === k) || null;
}
// ---------- Etiquetas (v1.31.0; antes «ámbito»): chips de color bajo el nombre ----------
function renderScopes() {
  const d = store.drugs.get(curId);
  const box = $('#drug-scopes');
  const cur = tagsOf(d);
  box.classList.toggle('hidden', !!d.trashed && !cur.length && !validKg(kg));
  // v1.39.0: el peso del paciente (el mismo en todas las fichas) como chip: tocar = asistente; × = borrar
  const kgChip = validKg(kg) ? el('span', { class: 'kg-chip' },
    el('button', { class: 'kg-chip-main', type: 'button', 'data-calc': 'open', title: kgAuto ? 'Peso predeterminado del adulto. Toca para cambiarlo' : 'Peso del paciente (para todas las fichas). Toca para calcular' }, `Peso ${kgFmt(kg)} kg${kgAuto ? ' (adulto)' : ''}`),
    el('button', { class: 'kg-chip-x', type: 'button', 'data-calc': 'kg-clear', title: 'Borrar el peso', 'aria-label': 'Borrar el peso' }, '×')) : null;
  // v2.41.0: si el mismo fármaco está en adulto y en pediátrico, un selector para pasar de una ficha a la otra
  const tw = d.trashed ? null : twinOf(d);
  const ped = profOf(d) === 'ped';
  const profSw = tw ? el('span', { class: 'prof-mini', role: 'group', 'aria-label': 'Ver esta ficha en adulto o pediátrico' },
    el('button', { type: 'button', class: ped ? '' : 'on', 'aria-pressed': String(!ped), onclick: () => { if (ped) openDrug(tw.id, { push: true }); } }, 'Adulto'),
    el('button', { type: 'button', class: ped ? 'on ped' : '', 'aria-pressed': String(ped), onclick: () => { if (!ped) openDrug(tw.id, { push: true }); } }, 'Pediátrico')) : null;
  // v1.39.0: ficha idéntica en adulto y pediátrico (sin etiqueta «Pediátrico»: solo cambia el selector Adulto/Pediátrico)
  box.replaceChildren(...[profSw, kgChip].filter(Boolean)); // v2.73.0: sin etiquetas
}

// ---------- Sueros compatibles (chips) ----------
function renderFluids() {
  const d = store.drugs.get(curId);
  const box = $('#drug-fluids');
  const rd = isRd();
  const cur = rd ? (d.fluids || []) : form.fluids;
  box.classList.toggle('hidden', rd && !cur.length);
  const chips = cur.map((f, i) => el('span', { class: 'fluid-chip' }, icon('droplet'), f, rd && isAutoItem(d, 'fluids', f) === false ? mineTag() : null,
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
    // v2.45.0: lo que has añadido tú (no viene de la ficha técnica ni del Chuletario) lleva «Tuya»
    ul.replaceChildren(...items.map((x) => el('li', {}, x, isAutoItem(d, k, x) === false ? mineTag() : null)));
    ul.classList.toggle('hidden', !rd);
    listBox(k).classList.toggle('hidden', rd);
    // v1.36.0: observaciones y contraindicaciones van en la misma sección (cada una con su subtítulo)
    const sub = document.querySelector(`#drug-wrap .dsub[data-sub="${k}"]`);
    if (sub) sub.classList.toggle('hidden', rd && !items.length);
  }
  $('#drug-compat-lbl').classList.toggle('hidden', rd && (!(d.compat || []).length || !(d.fluids || []).length));
  for (const k of ['contraindications', 'compat']) {
    const ul = document.querySelector(`#drug-wrap ul.dlist[data-list="${k}"]`);
    let f = ul.nextElementSibling?.classList.contains('src-foot') ? ul.nextElementSibling : null;
    const nf = null; // v2.49.0
    if (f) f.remove();
    if (nf && (k === 'compat' ? (d.compat || []).length || (d.fluids || []).length : (d.observations || []).length || (d.contraindications || []).length)) ul.after(nf);
  }
}

// ---------- Fuente ----------
function renderSource() {
  const d = store.drugs.get(curId);
  const box = $('#drug-source');
  if (isRd()) {
    const s = d.source || {};
    box.classList.add('hidden'); box.replaceChildren(); void s; // v2.60.0: la fuente no se muestra al leer (se ve con «Editar todo»)
    return;
  }
  box.classList.remove('hidden');
  const t = el('input', { type: 'text', placeholder: 'Fuente (p. ej. Chuletario de Urgencias · C. M. Prados Arredondo)', value: form.source.text, maxlength: 200, oninput: (e) => { form.source.text = e.target.value; changedLight(); } });
  const u = el('input', { type: 'url', placeholder: 'https://…', value: form.source.url, maxlength: 500, oninput: (e) => { form.source.url = e.target.value.trim(); changedLight(); } });
  box.replaceChildren(el('div', { class: 'src-edit' }, el('label', { class: 'rf' }, 'Fuente', t), el('label', { class: 'rf' }, 'Enlace', u)));
}

// ---------- Secciones plegables (se recuerda en este dispositivo si están abiertas) ----------
// v1.91.0: ya no se recuerda en el dispositivo: cada vez que abres una ficha empieza solo con «Indicaciones y dosis»
// abierta, y las secciones se abren de una en una (abrir una cierra las demás).
let secMem = { id: null, st: {} };
const secState = () => { if (secMem.id !== curId) secMem = { id: curId, st: {} }; return secMem.st; };
/**
 * v2.37.0: listas largas (nombres comerciales, fichas técnicas, enlaces…) con los primeros N a la vista y «Ver N más»
 * para desplegar el resto. Lo abierto se recuerda mientras la ficha está abierta (secState). Devuelve [nodos…, botón].
 */
function moreItems(key, nodes, n, { inline = false } = {}) {
  nodes = nodes.filter(Boolean);
  if (nodes.length <= n + 1) return nodes;
  const st = secState(), k = `m:${key}`;
  const extra = nodes.slice(n);
  const btn = el('button', { type: 'button', class: `more-btn${inline ? ' inline' : ''}` });
  const paint = () => {
    const open = !!st[k];
    extra.forEach((x) => x.classList.toggle('more-x', !open));
    nodes[n - 1].classList.toggle('more-last', !open);
    btn.replaceChildren(...(inline ? [open ? 'ver menos' : `+${extra.length} más`] : [icon(open ? 'chevron-up' : 'chevron-down'), open ? 'Ver menos' : `Ver ${extra.length} más`]));
    btn.setAttribute('aria-expanded', String(open));
  };
  btn.onclick = () => { st[k] = !st[k]; paint(); applyClip(); };
  paint();
  return [...nodes, btn];
}
try { localStorage.removeItem('drfolio.drugSecs'); } catch { /* nada */ }
function applySections() {
  const st = secState();
  const d = store.drugs.get(curId);
  $('#drug-wrap')?.classList.toggle('prof-ped', !!d && isPed(d)); // v2.55.0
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
  requestAnimationFrame(applyClip);
}
// v2.30.0: lo importante abierto de un vistazo (antes, v1.91.0, solo «Indicaciones y dosis» y de una en una).
// Las secciones largas se recortan con «Ver todo» (applyClip).
const SEC_OPEN = { pres: true, regs: true, obs: false, compat: true, res: false, notes: true, tables: true }; // v2.118.0: tablas y anotaciones siempre abiertas // v2.60.0: más plegado // v2.57.0: sueros y compatibilidad siempre abiertos
// Alto máximo (px) antes de «Ver todo»
const SEC_CLIP = { regs: 600, obs: 200, res: 640 }; // v2.60.0: Presentaciones sin recorte (cada grupo tiene su «Ver más»)
/** Recorta las secciones abiertas que pasan de su alto y pone «Ver todo (+N)» / «Ver menos» */
function applyClip() {
  const st = secState();
  const rd = isRd();
  for (const det of document.querySelectorAll('#drug-wrap details.dsec')) {
    const k = det.dataset.sec;
    const body = det.querySelector(':scope > .dsec-body');
    let more = det.querySelector(':scope > .dsec-more');
    const lim = SEC_CLIP[k];
    if (!body || !lim || !rd || !det.open || det.classList.contains('empty')) { det.classList.remove('clip', 'clipped'); more?.remove(); continue; }
    det.style.setProperty('--clip', `${lim}px`);
    det.classList.add('clip');
    det.classList.remove('clipped');
    const full = body.scrollHeight;
    const long = full > lim + 70;
    const expanded = !!st[`x:${k}`];
    det.classList.toggle('clipped', long && !expanded);
    if (!long) { more?.remove(); det.classList.remove('clip'); continue; }
    if (!more) {
      more = el('button', { class: 'dsec-more', type: 'button', onclick: () => { const st = secState(); st[`x:${k}`] = !st[`x:${k}`]; applyClip(); if (!st[`x:${k}`]) { const sc = $('#drug-scroll'); const top = det.getBoundingClientRect().top - (sc?.getBoundingClientRect().top || 0); if (sc && top < 0) sc.scrollTop += top - 8; } } });
      det.append(more);
    }
    more.replaceChildren(icon(expanded ? 'chevron-up' : 'chevron-down'), el('span', {}, expanded ? 'Ver menos' : 'Ver todo'));
  }
}
let clipT = 0;
const clipSoon = () => { clearTimeout(clipT); clipT = setTimeout(applyClip, 120); };
/** Secciones sin nada (en lectura salen como una fila fina con «＋», en su sitio) */
function secEmpty(d) {
  const notesTxt = drugBodyOf(d.id)?.text?.trim();
  return {
    pres: !(d.presentations || []).length,
    regs: !(d.regimens || []).length,
    obs: !(d.observations || []).length && !(d.contraindications || []).length,
    compat: !(d.fluids || []).length && !(d.compat || []).length,
    res: !(d.resources || []).some((r) => r && r.kind !== 'ft') && !inheritedRes(d).some((g) => g.items.some((r) => r.kind !== 'ft')),
    notes: !notesEdit && (!(d.bodyAt > 0) || (bodyReady && !notesTxt)),
    tables: !tablesOf(d).length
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
    compat: (d.fluids || []).length + (d.compat || []).length, res: own, notes: d.bodyAt > 0 && notesTxt ? '✎' : '', tables: tablesOf(d).length
  };
  for (const x of document.querySelectorAll('#drug-wrap .dsec-n')) {
    const v = isRd() ? n[x.dataset.n] : 0;
    x.textContent = v ? String(v) : '';
  }
}

function renderInfo(d) {
  $('#drug-info').textContent = [
    `Creada ${longDate(d.createdAt)}`, `Modificada ${longDate(d.updatedAt)}` // v2.60.0: solo creada y modificada
  ].filter(Boolean).join(' · ');
}

// ---------- Nombres comerciales ----------
function renderBrands() {
  const rd = $('#drug-wrap').classList.contains('reading');
  const d0 = store.drugs.get(curId);
  if (rd && d0) { // v2.62.0: arriba solo las marcas favoritas + «Marcas · N» (lista con estrellas)
    const fav = new Set(d0.brandFav || []);
    const fv = form.brands.filter((b) => fav.has(b));
    const n = form.brands.length;
    const all = el('button', { type: 'button', class: 'chip brand-all', onclick: () => brandsSheet(d0) }, icon('tag'), fv.length ? `Marcas · ${n}` : n ? `Marcas · ${n}` : 'Sin marcas', icon('chevron-right'));
    $('#drug-brand-chips').replaceChildren(...byType(d0, fv, 'all').map((b) => el('button', { type: 'button', class: 'chip brand-link fav', onclick: () => brandDetail(d0, b) }, icon('star'), b)), n ? all : el('span', { class: 'muted small' }, 'Sin nombres comerciales'));
    return;
  }
  const chips = form.brands.map((b, i) => (rd && d0 ? el('button', { type: 'button', class: `chip brand-link ${(d0.brandFav || []).includes(b) ? 'fav' : ''}`, title: `Ver las presentaciones y la ficha técnica de ${b}`, onclick: () => brandDetail(d0, b) },
    (d0.brandFav || []).includes(b) ? icon('star') : null, b) : el('span', { class: 'chip' }, b,
    rd ? null : el('button', { class: 'x', type: 'button', 'aria-label': `Quitar ${b}`, onclick: () => { form.brands.splice(i, 1); changedLight(); renderBrands(); } }, '×'))));
  if (rd && !chips.length) chips.push(el('span', { class: 'muted small' }, 'Sin nombres comerciales'));
  $('#drug-brand-chips').replaceChildren(...(rd ? moreItems('brands', chips, 5, { inline: true }) : chips));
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
  // v2.56.0: cada presentación es un chip limpio (forma o concentración); al tocarlo, su ficha: marcas, ficha técnica de esa
  // presentación y «La uso». Las marcas de la fila van debajo, plegables (+N)
  const chip = (x) => {
    const ft = x.full.map((o) => presFtOf(d, o)).find(Boolean);
    const shownTxt = x.show ?? x.p;
    const used = x.full.some((o) => useSet.has(o));
    const pick = !!secState().pick;
    // v2.92.6: tocar una presentación la marca: se resaltan sus marcas y salen su ficha técnica (resumen y online)
    const sk = x.full[0], selOn = !pick && !!secState().selp && x.full.includes(secState().selp);
    const bqOn = !!secState().bq && (x.cb || x.b)?.includes(secState().bq);
    return el('button', { type: 'button', class: `pres-chip ${used ? 'used' : ''} ${ft ? 'has-ft' : ''} ${pick ? 'picking' : ''} ${selOn ? 'sel' : ''} ${bqOn ? 'bq' : ''}`, title: x.full.join('\n'), 'aria-pressed': pick ? String(used) : String(selOn),
      'data-pk': sk, onclick: () => { if (pick) return togglePresUse(store.drugs.get(d.id) || d, x.full, !used); const st = secState(); st.selp = selOn ? '' : sk; st[`mf:${sk}`] = ''; keepEl(`[data-pk="${CSS.escape(sk)}"]`, () => { renderPres(); applyClip(); }); } },
      pick ? el('span', { class: `pc-pick ${used ? 'on' : ''}`, 'aria-hidden': 'true' }, icon('star')) : used ? el('span', { class: 'pc-use', 'aria-label': 'Favorita' }, icon('star')) : null,
      // v2.115.0: «amp. │ 3 mL │ 5 mg/mL»: envase en gris, volumen en negrita y concentración en píldora
      x.amp && x.show === x.amp.rest ? el('span', { class: 'pc-amp', title: `${x.amp.box} de ${x.amp.vol} · ${x.amp.per}` },
        el('span', { class: 'pc-box' }, x.amp.box), el('span', { class: 'pc-vol' }, x.amp.vol),
        el('span', { class: 'pc-cc' }, x.amp.per), x.amp.pct ? el('span', { class: 'pc-pct' }, x.amp.pct) : null,
        x.amp.rec ? el('span', { class: 'pc-pct' }, 'reconst.') : null)
        : el('span', {}, shownTxt, x.sub && x.show !== x.sub ? el('span', { class: 'pc-conc' }, ` · ${x.sub}`) : null),
      ft ? el('span', { class: 'pc-ft', title: 'Con su ficha técnica', 'aria-hidden': 'true' }, icon('file-text')) : null);
  };
  /** v1.34.2: «Apiretal 100 mg/ml sol. oral» con la marca Apiretal → «100 mg/ml sol. oral» + Apiretal debajo; las iguales se juntan */
  // v1.39.3: las que juntan varias formas («1 g comp., comp. efervescentes, sobres») se ven separadas, cada una en su
  // forma, con las marcas de la original (salvo que tenga una forma elegida a mano)
  const useSet = new Set((d.presUse || []).filter((p) => (d.presentations || []).includes(p)));
  // v2.57.0: favoritas = presentaciones marcadas o con una marca favorita
  const bFav = new Set(d.brandFav || []);
  const isFav = (p) => useSet.has(p); // v2.63.0: las marcas favoritas no hacen favorita la presentación
  const nFav = (d.presentations || []).filter(isFav).length;
  const rSel = rd && !secState().pick ? secState().route || '' : ''; // v2.63.0: vía elegida en la barra (solo esa)
  const onlyUse = rd && nFav > 0 && secState().all !== true && !secState().pick && !rSel;
  const origOf = new Map(), parts = [], partInfo = [];
  for (const p of (d.presentations || []).filter((p) => !onlyUse || isFav(p))) {
    const ov = presInfoOf(d, p);
    const ps = ov.f ? [p] : presSplit(p);
    for (const x of ps) { parts.push(x); origOf.set(x, p); if (x !== p && ov.g) partInfo.push({ p: x, g: ov.g }); }
  }
  const view = { ...d, presentations: parts, presInfo: [...(d.presInfo || []), ...partInfo] };
  const mkView = () => { // todas las presentaciones (para los botones de vía)
    const ps = [], pi = [];
    for (const p of d.presentations || []) { const ov = presInfoOf(d, p); for (const x of (ov.f ? [p] : presSplit(p))) { ps.push(x); if (!origOf.has(x)) origOf.set(x, p); if (x !== p && ov.g) pi.push({ p: x, g: ov.g }); } }
    return { ...d, presentations: ps, presInfo: [...(d.presInfo || []), ...pi] };
  };
  const chips = (items, gk = '') => {
    const out = [];
    for (const x0 of items) {
      const p = x0, o = origOf.get(x0) || x0;
      const b = presBrandsOf(d, o);
      // v1.53.0: ampollas, viales y jeringas «15 mg/3 mL · 5 mg/mL» (antes «1 ampolla = 3 mL = 15 mg…»)
      const lbl = presLabel(p, d.name, b);
      const shown = lbl.main;
      const k = norm(shown).replace(/[.,;:]/g, ' ').replace(/\s+/g, ' ').trim(); // «200 mg, sobres» = «200 mg sobres»
      // v2.92.4: comprimidos y cápsulas son formas distintas: cada una su chip (antes se juntaban en «comp./cáps.» y no siempre)
      const prev = out.find((x) => x.k === k);
      if (prev) { for (const x of b) if (!prev.b.includes(x)) prev.b.push(x); if (!prev.full.includes(o)) prev.full.push(o); continue; }
      out.push({ k, p: shown, sub: lbl.sub, amp: lbl.amp || null, b: [...b], full: [o] });
    }
    // v2.55.0: una fila por dosis, de menor a mayor (como vienen), con sus formas al lado: «500 mg · comp. · bucodisp. · efervesc.»
    const rows = [];
    for (const x of out) {
      // v2.67.0: combinaciones (Trixeo, Symbicort, amoxicilina-clavulánico…): la dosis de cada principio activo por separado
      const cd = x.amp ? null : comboDose(x.p, d.name);
      const m0 = x.amp ? [x.p, x.amp.dose, x.amp.rest] : cd ? null : doseSplit(x.p);
      const m = m0 && m0[2] ? m0 : null; // v2.103.0: sin forma («colirio 10 ml» sin el nombre) → chip con el texto entero
      const dose = cd ? cd.label : m ? m[1].trim() : '';
      const rest = cd ? tidyRest(cd.rest) : m ? m[2].trim() : x.p;
      const row = dose && rows.find((r) => r.k === norm(dose));
      const same = row && cd && row.xs.find((y) => norm(y.rest) === norm(rest)); // «160/4,5 µg/inhalación» = «160/4,5 µg»
      if (same) { for (const q of x.b) if (!same.b.includes(q)) same.b.push(q); for (const q of x.full) if (!same.full.includes(q)) same.full.push(q); }
      else if (row) row.xs.push({ ...x, rest }); else rows.push({ k: dose ? norm(dose) : `·${rows.length}`, dose, combo: cd, xs: [{ ...x, rest }] });
    }
    // v2.92.6: una línea de marcas y otra de genéricos por dosis; con una presentación marcada, sus marcas resaltadas y primero
    // v2.100.0: marcas de cada fila sacadas de CIMA (lo mismo que sale al tocar la presentación); sin CIMA, las guardadas
    const live = cimaLive.get(d.id);
    const shortN = (n) => String(n || '').replace(/\s+EFG\b/i, '').replace(/\s+\d.*$/, '').trim();
    const tnL = norm(ftTerm(d.name) || d.name);
    const isLabM = (m) => isLabMed(m, d, tnL);
    if (live) for (const r of rows) for (const x of r.xs) {
      const st = secState(), mk = `mc:${x.full[0]}`;
      const meds = st[mk] || (st[mk] = presMeds(live, d, x.full[0]));
      if (!meds.length) continue;
      x.cb = [...new Set(meds.filter((m) => !isLabM(m) || bFav.has(shortN(m.name))).map((m) => shortN(m.name)).filter(Boolean))];
      x.cg = new Set(meds.filter((m) => m.gen).map((m) => shortN(m.name)));
      x.labs = [...new Set(meds.filter((m) => isLabM(m) && !bFav.has(shortN(m.name))).map((m) => shortN(m.name)))];
    }
    const xb = (x) => x.cb || x.b;
    const selX = (r) => r.xs.find((x) => !secState().pick && !!secState().selp && x.full.includes(secState().selp)) || null;
    // v2.94.0: al tocar una presentación, la lista de medicamentos de esa dosis y forma (marca o laboratorio), cada uno
    // con su ficha técnica (tocar = abrirla) y su estrella (favorita); nada por defecto
    const selBar = (r) => {
      const x = selX(r);
      if (!x) return null;
      const label = [r.dose, x.rest || x.p].filter(Boolean).join(' ');
      const st = secState(), mk = `ml:${x.full[0]}`;
      let pFav = x.full.some(isFav);
      const pStar = el('button', { type: 'button', class: `pl-pstar ${pFav ? 'on' : ''}`, 'aria-pressed': String(pFav), title: 'Presentación favorita',
        'aria-label': 'Presentación favorita',
        onclick: (e) => { e.stopPropagation(); pFav = !pFav; togglePresUse(store.drugs.get(d.id) || d, x.full, pFav); pStar.classList.toggle('on', pFav); pStar.setAttribute('aria-pressed', String(pFav)); } },
      icon('star')); // v2.99.4: solo la estrella
      const tt = el('span', { class: 'pl-sel-t' }, 'Medicamentos · toca uno para su ficha técnica');
      const list = el('div', { class: 'pl-meds' }, el('div', { class: 'pl-meds-load muted small' }, icon('search'), ' Buscando en CIMA…'));
      const short = (n) => String(n || '').replace(/\s+EFG\b/i, '').replace(/\s+\d.*$/, '').trim();
      const tn = norm(ftTerm(d.name) || d.name);
      const isLab = (m) => isLabMed(m, d, tn);
      const paint = (meds) => {
        if (meds.length) tt.textContent = `${meds.length} ${meds.length === 1 ? 'medicamento' : 'medicamentos'} · toca uno para su ficha técnica`;
        if (!meds.length) { list.replaceChildren(el('div', { class: 'muted small' }, 'CIMA no tiene medicamentos comercializados de esta presentación.')); return; }
        const favs = new Set((store.drugs.get(d.id) || d).brandFav || []);
        const fk = (m) => short(m.name);
        const isF = (m) => favs.has(fk(m)) || [...favs].some((f) => norm(m.name).startsWith(`${norm(f)} `));
        const bqn = norm(secState().bq || ''); const isQ = (m) => !!bqn && norm(short(m.name)) === bqn;
        const ord = [...meds].sort((a, b2) => (isQ(b2) - isQ(a)) || (isF(b2) - isF(a)) || (isLab(a) - isLab(b2)) || (a.gen - b2.gen) || a.name.localeCompare(b2.name, 'es'));
        // v2.101.0: filtro Todos · Comerciales · Genéricos (los laboratorios van dentro de Genéricos)
        const fk2 = `mf:${x.full[0]}`, mf = st[fk2] || '';
        const nCom = ord.filter((m) => !m.gen).length, nGen = ord.length - nCom;
        const pool = mf === 'com' ? ord.filter((m) => !m.gen) : mf === 'gen' ? ord.filter((m) => m.gen) : ord;
        const open = !!st[mk] || mf === 'gen';
        const shown = open ? pool : pool.filter((m) => !isLab(m) || isF(m));
        const hidden = pool.length - shown.length;
        const setF = (v) => (e) => { e.stopPropagation(); st[fk2] = v; keepEl(`[data-pk="${CSS.escape(x.full[0])}"]`, () => { renderPres(); applyClip(); }); };
        const seg = nCom && nGen ? el('div', { class: 'pl-mseg' },
          el('button', { type: 'button', class: `chip ${!mf ? 'on' : ''}`, onclick: setF('') }, `Todos ${ord.length}`),
          el('button', { type: 'button', class: `chip ${mf === 'com' ? 'on' : ''}`, onclick: setF('com'), title: 'Marcas comerciales' }, el('span', { class: 'rmark' }, 'R'), ` ${nCom}`),
          el('button', { type: 'button', class: `chip ${mf === 'gen' ? 'on' : ''}`, onclick: setF('gen'), title: 'Genéricos (EFG) y laboratorios' }, el('span', { class: 'efg-mini' }, 'EFG'), ` ${nGen}`)) : null;
        const row = (m) => {
          let on = isF(m);
          const star = el('button', { type: 'button', class: `pl-mstar ${on ? 'on' : ''}`, 'aria-pressed': String(on), 'aria-label': `Favorita: ${short(m.name)}`,
            onclick: (e) => { e.stopPropagation(); on = !on; toggleBrandFav(store.drugs.get(d.id) || d, fk(m), on); star.classList.toggle('on', on); star.setAttribute('aria-pressed', String(on)); } }, icon('star'));
          // v2.99.4: la estrella, pequeña, encima del icono de la ficha (a la derecha); el nombre ocupa todo el ancho
          const open = (e) => { e.stopPropagation(); presFtSheet(d, m, `${short(m.name)} · ${label}`); };
          return el('div', { class: `pl-med ${isQ(m) ? 'bq' : ''}` },
            el('button', { type: 'button', class: 'pl-mmain', title: `Ficha técnica de ${m.name}`, onclick: open },
              el('span', { class: 'pl-mname' }, short(m.name), m.gen ? el('span', { class: 'pl-blab efg' }, 'EFG') : null),
              labPill(m.lab)),
            el('span', { class: 'pl-mside' }, star, el('button', { type: 'button', class: 'pl-mgo', title: `Ficha técnica de ${m.name}`, 'aria-label': `Ficha técnica de ${short(m.name)}`, onclick: open }, icon('file-text'))));
        };
        list.replaceChildren(...[seg, ...shown.map(row),
          (hidden || (open && pool.some(isLab))) && mf !== 'gen' ? el('button', { type: 'button', class: 'pl-more pl-mmore', onclick: (e) => { e.stopPropagation(); keepPos(`r:${gk}|${r.k}`, () => { st[mk] = !open; renderPres(); applyClip(); }); } },
            open ? 'ver menos' : `+${hidden} ${hidden === 1 ? 'laboratorio' : 'laboratorios'}`) : null].filter(Boolean));
      };
      if (st[`mc:${x.full[0]}`]) paint(st[`mc:${x.full[0]}`]);
      else cimaAll(d).then((all) => { const meds = presMeds(all, d, x.full[0]); st[`mc:${x.full[0]}`] = meds; if (list.isConnected) paint(meds); })
        .catch(() => {
          const ft = x.full.map((o) => presFtOf(d, o)).find(Boolean) || generalFt(d);
          list.replaceChildren(...[el('div', { class: 'muted small' }, 'Sin conexión con CIMA.'), ft ? el('button', { type: 'button', class: 'btn sm', onclick: (e) => { e.stopPropagation(); presFtSheet(d, ft, label); } }, icon('file-text'), ` ${short(ft.name)}`) : null].filter(Boolean));
        });
      return el('div', { class: 'pl-sel', onclick: (e) => e.stopPropagation() },
        el('div', { class: 'pl-sel-h' }, tt, pStar),
        list);
    };
    const prettyFt = (n) => String(n || 'este medicamento').replace(/\s+(comprimidos?|c[aá]psulas?)\b.*$/i, (m) => m.toLowerCase()).replace(/\b([A-ZÁÉÍÓÚÑ]{3,})\b/g, (w) => w[0] + w.slice(1).toLowerCase());
    const brandLine = (r) => {
      const cim = r.xs.some((x) => x.cb);
      const gsO = cim ? new Set(r.xs.flatMap((x) => [...(x.cg || [])].concat(x.cb ? [] : x.b.filter((b) => genSet(d).has(b))))) : null;
      return brandBlock([...new Set(r.xs.flatMap(xb))], r.k, r, selX(r), gsO);
    };
    const brandBlock = (bsIn, rk, r, sx, gsO) => {
      const hit = sx ? new Set(xb(sx)) : null;
      const bs0 = [...new Set(bsIn)];
      const labX = r.xs.filter((x) => x.labs?.length);
      const nLab = new Set(labX.flatMap((x) => x.labs)).size;
      if (!bs0.length && !nLab) return null;
      const gs = gsO || genSet(d);
      // v2.92.0: comerciales · genéricos (con datos de CIMA, el tipo lo dice CIMA)
      const bsT = gsO ? (() => { let t = brandType(); if ((t === 'gen' && !bs0.some((b) => gs.has(b))) || (t === 'com' && bs0.every((b) => gs.has(b)))) t = 'all';
        const ok = bs0.filter((b) => t === 'all' || (t === 'gen' ? gs.has(b) : !gs.has(b))); return [...ok.filter((b) => !gs.has(b)), ...ok.filter((b) => gs.has(b))]; })() : byType(d, bs0);
      const favs = bs0.filter((b) => bFav.has(b));
      // v2.67.0: eligiendo favoritas, cada marca con su estrella (independiente de la presentación)
      if (secState().pick) return el('div', { class: 'pl-bpick' }, ...[...favs, ...bs0.filter((b) => !bFav.has(b))].map((b) => {
        const on = bFav.has(b);
        return el('button', { type: 'button', class: `pl-bchip ${on ? 'on' : ''}`, 'aria-pressed': String(on), title: on ? 'Quitar de marcas favoritas' : 'Marca favorita',
          onclick: (e) => { e.stopPropagation(); toggleBrandFav(d, b, !on); } }, icon(on ? 'star' : 'tag'), b);
      }));
      // v2.67.0: «Marcas» de la barra: favoritas (por defecto) · todas · ninguna
      const bq = secState().bq || '';
      // v2.99.1: con «Favoritas» y ninguna favorita en la ficha, o en la fila de la marca buscada, se ven todas
      const anyFav = (d.brands || []).some((b) => bFav.has(b)) || bs0.some((b) => bFav.has(b));
      // v2.100.1: bajo cada dosis siempre todas (favoritas primero): una línea ® y otra EFG; «Ninguna» las oculta
      void anyFav;
      const mode = brandMode() === 'none' ? (hit || bs0.includes(bq) ? 'fav' : 'none') : 'all';
      if (mode === 'none') return null;
      const bsAll = gsO ? [...bs0.filter((b) => !gs.has(b)), ...bs0.filter((b) => gs.has(b))] : byType(d, bs0, 'all');
      void bsT;
      let bs = (mode === 'all' ? [...favs, ...bs0.filter((b) => !bFav.has(b))] : favs).filter((b) => bsAll.includes(b)).sort((a, b) => (bFav.has(b) - bFav.has(a)) || (bsAll.indexOf(a) - bsAll.indexOf(b)));
      if (hit) bs = [...new Set([...bs, ...bs0.filter((b) => hit.has(b))])]; // la presentación marcada enseña siempre sus marcas
      if (bq && bs0.includes(bq) && !bs.includes(bq)) bs.unshift(bq); // v2.95.0: la marca buscada, siempre
      // v2.100.0: «+N laboratorios» (genéricos que se llaman como el principio activo): toca = la lista completa
      const selK = secState().selp || '';
      const labOpen = labX.some((x) => x.full.includes(selK)) && !!secState()[`ml:${selK}`];
      const labsBtn = nLab && !labOpen ? el('button', { type: 'button', class: 'pl-labs', title: 'Ver todos los medicamentos con su ficha técnica',
        onclick: (e) => { e.stopPropagation(); const x = labX.find((y) => y.full.includes(selK)) || labX[0]; const st2 = secState(); st2.selp = x.full[0]; st2[`ml:${x.full[0]}`] = true;
          keepEl(`[data-pk="${CSS.escape(x.full[0])}"]`, () => { renderPres(); applyClip(); }); } },
        icon('building-2'), ` +${nLab} ${nLab === 1 ? 'laboratorio' : 'laboratorios'}`) : null;
      void labsBtn; void labOpen;
      if (!bs.length && !nLab) return null;
      const open = false; void rk; // v2.100.1: cada línea siempre en una sola fila
      // v2.92.1: marcas y genéricos en líneas separadas, sin etiqueta en cada nombre
      const hitFirst0 = (a) => (hit ? [...a.filter((b) => hit.has(b)), ...a.filter((b) => !hit.has(b))] : a);
      const hitFirst = (a) => { const o = hitFirst0(a); return bq && o.includes(bq) ? [bq, ...o.filter((b) => b !== bq)] : o; };
      const com = hitFirst(bs.filter((b) => !gs.has(b))), gen = hitFirst(bs.filter((b) => gs.has(b)));
      const both = com.length && gen.length;
      // v2.99.3: se pintan todas y, ya en pantalla, `fitBrandLines` deja las que caben enteras y pone «+N» con las que faltan
      // (antes el «…» escondía nombres, p. ej. Zeskoa, sin ofrecer «ver más»)
      // v2.100.1: «+N» abre la lista completa de la presentación (en vez de desplegar la línea)
      const toggle = (arr, kind) => (e) => { e.stopPropagation(); const x = (kind === 'gen' ? labX[0] : null) || r.xs.find((y) => arr.some((n) => xb(y).includes(n))) || r.xs[0]; const st2 = secState();
        st2.selp = x.full[0]; st2[`mf:${x.full[0]}`] = kind; keepEl(`[data-pk="${CSS.escape(x.full[0])}"]`, () => { renderPres(); applyClip(); }); };
      const line = (label, arr, extra = 0) => {
        if (!arr.length && !extra) return null;
        const kind = label === 'Genéricos' ? 'gen' : 'com';
        const mb = el('button', { type: 'button', class: 'pl-more', 'aria-expanded': String(open), 'data-extra': String(extra), title: 'Ver todos con su ficha técnica', onclick: toggle(arr, kind) }, extra ? `+${extra}` : '+');
        if (!arr.length) return el('div', { class: 'pl-brands gen fit' }, el('span', { class: 'pl-blab efg' }, 'EFG'),
          el('button', { type: 'button', class: 'pl-labs', onclick: toggle(arr, 'gen') }, icon('building-2'), ` ${extra} ${extra === 1 ? 'laboratorio' : 'laboratorios'}`));
        if (!open) mb.hidden = true;
        return el('div', { class: `pl-brands ${label === 'Genéricos' ? 'gen' : 'com'} ${open ? 'open' : 'fit'}`, title: label || 'Marcas' },
          label === 'Genéricos' ? el('span', { class: 'pl-blab efg' }, 'EFG') : el('span', { class: 'pl-blab efg reg', 'aria-label': 'Marca' }, el('span', { class: 'rmark' }, 'R')), // v2.92.3: las dos etiquetas iguales
          el('span', { class: 'pl-bnames' }, ...arr.map((b, i) => el('span', { class: 'pl-bi' }, i ? ' · ' : '', el('button', { type: 'button', class: `${hit ? (hit.has(b) ? 'pl-bn hit' : 'pl-bn dim') : 'pl-bn'}${b === bq ? ' bq' : ''}`, title: `Ficha técnica de ${b}`,
            // v2.93.0: tocar una marca = su propia ficha técnica (de esta dosis y forma)
            onclick: (e) => { e.stopPropagation(); const xs = r.xs.filter((x) => xb(x).includes(b)); const px = (sx && xb(sx).includes(b) ? sx : xs[0]); openBrandFt(d, b, px?.full?.[0] || '', [r.dose, px?.rest || px?.p].filter(Boolean).join(' ')); } }, bFav.has(b) ? el('span', { class: 'pl-bfav', 'aria-label': 'Favorita' }, icon('star')) : null, b)))),
          open && arr.length > 1 ? mb : open ? null : mb);
      };
      // v2.101.0: los laboratorios cuentan dentro de Genéricos (su «+N» abre la lista de genéricos)
      void both;
      return el('div', { class: 'pl-bwrap' }, line('Marcas', com), line('Genéricos', gen, mode === 'all' || hit ? nLab : 0));
    };
    // v2.59.0: en cada grupo, las favoritas primero; si hay muchas dosis, solo las primeras y «Ver N más»
    const favRow = (r) => r.xs.some((x) => x.full.some(isFav));
    const bqRow = (r) => !!secState().bq && r.xs.some((x) => x.b.includes(secState().bq)); // v2.95.0: filas de la marca buscada
    const hotRow = (r) => favRow(r) || bqRow(r);
    if (!secState().pick) rows.sort((a, b) => bqRow(b) - bqRow(a) || favRow(b) - favRow(a)); // eligiendo, sin reordenar
    const LIM = 4;
    const nFavRows = rows.filter(hotRow).length;
    const lim = Math.max(LIM, nFavRows);
    const pk = `pg:${gk}`, pst = secState(), pOpen = !!pst[pk];
    const shownRows = pOpen || rows.length <= lim + 1 ? rows : rows.slice(0, lim);
    const moreBtn = rows.length > lim + 1 ? el('button', { type: 'button', class: 'pg-more', 'aria-expanded': String(pOpen),
      onclick: () => keepPos(`g:${gk}`, () => { pst[pk] = !pOpen; renderPres(); applyClip(); }) }, icon(pOpen ? 'chevron-up' : 'chevron-down'), pOpen ? ' Ver menos' : ` Ver ${rows.length - lim} dosis más`) : null;
    return [...shownRows.map((r) => el('div', { class: `pres-line ${favRow(r) ? 'fav' : ''} ${bqRow(r) ? 'bq' : ''}`, 'data-k': `r:${gk}|${r.k}` },
      // v2.67.1: combinaciones como las simples, sin repetir los principios activos (ya están en el título): «160/4,5 µg»
      r.combo ? el('span', { class: 'pl-dose', title: r.combo.parts.map((q) => `${q.n} ${q.a}`.trim()).join(' · ') }, comboShort(r.combo))
        : r.dose ? el('span', { class: 'pl-dose' }, ...doseParts(r.dose)) : null,
      el('div', { class: 'pl-main' },
        el('div', { class: 'pl-vars' }, ...r.xs.map((x) => (r.dose ? chip({ ...x, show: x.rest || x.sub || 'ver', sub: x.rest ? x.sub : '' }) : chip(x)))),
        brandLine(r), selBar(r)))), moreBtn].filter(Boolean);
  };
  if (rd) {
    const viewAll = onlyUse ? mkView() : view;
    const groupsAll = presByGroup(viewAll);
    const route = rSel && groupsAll.some((g) => g.group === rSel) ? rSel : '';
    const groups = route ? groupsAll.filter((g) => g.group === route) : presByGroup(view);
    list.classList.toggle('grouped', groups.length > 0);
    // v1.47.0: las vías inyectables (IV, IM, SC…) van juntas en «Inyectable»; títulos solo si hay más de una vía o forma
    // v1.39.1: dentro de cada vía, por forma (jarabes, comprimidos, sobres…) y de menor a mayor dosis; el subtítulo
    // de la forma solo sale si en esa vía hay más de una
    // v2.56.0: «Las que uso / Todas» solo si has marcado alguna (se marca dentro de cada presentación)
    const nAll = (d.presentations || []).length;
    const seg = (on, txt, fn) => el('button', { type: 'button', class: `chip ${on ? 'on' : ''}`, 'aria-pressed': String(on), onclick: fn }, txt);
    const st0 = secState();
    const setMode = (m) => keepTop(() => { st0.route = m.route || ''; st0.form = ''; st0.all = !!m.all; renderPres(); applyClip(); });
    // v2.63.0: cada vía es un filtro (solo esa vía); «Todas» vuelve a enseñarlo todo
    const jumps = groupsAll.length > 1 ? groupsAll.map((g) => el('button', { type: 'button', class: `chip pj ${route === g.group ? 'on' : ''}`, 'aria-pressed': String(route === g.group),
      onclick: () => setMode(route === g.group ? { all: true } : { route: g.group, all: true }) }, routeShort(g.group), el('span', { class: 'pj-n' }, String(g.items.length)))) : [];
    const picking = !!secState().pick;
    void 0; const pickBtn0 = el('button', { type: 'button', class: `chip pick-btn ${picking ? 'on' : ''}`, 'aria-pressed': String(picking),
      onclick: () => { secState().pick = !picking; if (picking) secState().all = false; renderPres(); applyClip(); } }, icon(picking ? 'check' : 'star'), picking ? 'Listo' : nFav ? 'Elegir' : 'Elegir favoritas');
    // v2.69.0: el botón de opciones va en la cabecera de Presentaciones (junto a ↻); eligiendo, «Listo»
    const optBtn = picking ? el('button', { type: 'button', class: 'ft-mini pres-opt on', title: 'Terminar de elegir', 'aria-label': 'Terminar de elegir favoritas',
      onclick: (e) => { e.preventDefault(); e.stopPropagation(); secState().pick = false; secState().all = false; renderPres(); applyClip(); } }, icon('check'), el('span', {}, 'Listo'))
      : el('button', { type: 'button', class: 'ft-mini pres-opt', title: 'Favoritas y marcas', 'aria-label': 'Favoritas y marcas',
      onclick: (e) => { e.preventDefault(); e.stopPropagation(); brandOptions(e.currentTarget, d); } }, icon('sliders-horizontal'));
    const optBox = $('#drug-presopt');
    if (optBox) { optBox.replaceChildren(nAll && isRd() && !d.trashed ? optBtn : ''); }
    const barChips = [
      nFav ? seg(onlyUse, `★ ${nFav}`, () => setMode({})) : null,
      nFav || jumps.length ? seg(!onlyUse && !route, `Todas ${nAll}`, () => setMode({ all: true })) : null,
      ...jumps].filter(Boolean);
    const bar = nAll && barChips.length ? el('div', { class: 'pres-bar' }, ...barChips) : null;
    // v2.98.0: segunda fila con las formas de la vía elegida (Comp. · Sobres · Jarabe…); las variantes (eferv., bucodisp.,
    // lib. prolongada…) van dentro de su forma. Con una sola vía, la fila sale directamente.
    const fRoute = route || (groupsAll.length === 1 && !onlyUse ? groupsAll[0].group : '');
    const fSubs = fRoute ? presSubgroups((groupsAll.find((g) => g.group === fRoute) || { items: [] }).items, viewAll) : [];
    const form = fSubs.length > 1 && fSubs.some((x) => x.label === st0.form) ? st0.form : '';
    const setForm = (f) => keepTop(() => { st0.form = f; renderPres(); applyClip(); });
    const bar2 = fSubs.length > 1 ? el('div', { class: 'pres-bar pres-bar2' },
      el('button', { type: 'button', class: `chip ${!form ? 'on' : ''}`, 'aria-pressed': String(!form), onclick: () => setForm('') }, 'Todas'),
      ...fSubs.map((x) => el('button', { type: 'button', class: `chip pf ${form === x.label ? 'on' : ''}`, 'aria-pressed': String(form === x.label), title: x.label,
        onclick: () => setForm(form === x.label ? '' : x.label) }, formShort(x.label), el('span', { class: 'pj-n' }, String(x.items.length))))) : null;
    const rest = onlyUse ? nAll - nFav : 0;
    const restBtn = rest > 0 ? el('button', { type: 'button', class: 'pres-rest', onclick: () => { secState().all = true; renderPres(); applyClip(); } },
      icon('chevron-down'), ` Ver todas (+${rest})`) : null;
    const nRoute = route ? groups[0].items.length : 0;
    const routeBtn = route ? el('button', { type: 'button', class: 'pres-rest', onclick: () => setMode({ all: true }) },
      icon('chevron-down'), ` Ver todas las vías (+${nAll - nRoute})`) : null;
    const pickHint = null; // v2.68.0: sin línea de ayuda (basta «Listo»)
    // v2.95.0: recuadro de la marca buscada (tipo, presentaciones, su ficha técnica, quitar)
    const bq = st0.bq || '';
    let bqBox = null;
    if (bq) {
      const bps = bqPres(d, bq);
      const kind = genSet(d).has(bq) ? 'Genérico (EFG)' : (d.brands || []).includes(bq) ? 'Marca comercial' : 'Tu favorita';
      bqBox = el('div', { class: 'bq-box' },
        el('span', { class: `bq-tag ${genSet(d).has(bq) ? 'gen' : ''}` }, genSet(d).has(bq) ? 'EFG' : (d.brands || []).includes(bq) ? '®' : '★'),
        el('div', { class: 'bq-txt' }, el('b', {}, bq), el('span', { class: 'bq-sub' }, `${kind} de ${d.name || 'este fármaco'}${bps.length ? ` · ${bps.length} ${bps.length > 1 ? 'presentaciones' : 'presentación'}` : ''}`)),
        el('button', { type: 'button', class: 'btn sm bq-ft', title: `Ficha técnica de ${bq}`, onclick: () => openBrandFt(d, bq, bps[0] || '', bps[0] || '') }, icon('file-text'), el('span', {}, ' Ficha técnica')),
        el('button', { type: 'button', class: 'icon-btn bq-x', title: 'Quitar', 'aria-label': 'Quitar la marca buscada', onclick: () => { st0.bq = ''; st0.selp = ''; renderPres(); applyClip(); } }, '×'));
    }
    // v2.99.3: al repintar no se pierde la altura (al vaciarse un momento la lista, el navegador subía la pantalla)
    if (!cimaLive.has(d.id) && navigator.onLine !== false && (d.presentations || []).length) {
      cimaLive.set(d.id, null);
      cimaAll(d).then((all) => { cimaLive.set(d.id, Array.isArray(all) && all.length ? all : null); if (curId === d.id && isRd() && cimaLive.get(d.id)) { renderPres(); applyClip(); } }).catch(() => {});
    }
    const scY = $('#drug-scroll')?.scrollTop;
    list.replaceChildren(bar || '', bar2 || '', pickHint || '', ...groups.map((g) => {
      const subsA = presSubgroups(g.items, view);
      const subs0 = form && g.group === fRoute ? subsA.filter((x) => x.label === form) : subsA;
      // v1.40.1: comprimidos y cápsulas juntos (a igual dosis se dan igual): un solo apartado, de menor a mayor dosis
      const ci = subs0.findIndex((x) => x.label === 'Comprimidos'), ki = subs0.findIndex((x) => x.label === 'Cápsulas');
      const subs = ci >= 0 && ki >= 0 ? subs0.filter((_, i) => i !== ki).map((x, i) => (i === ci ? { label: 'Comprimidos y cápsulas',
        items: [...x.items, ...subs0[ki].items].map((p, j) => ({ p, j, a: presAmount(p) })).sort((u, v) => u.a - v.a || u.j - v.j).map((u) => u.p) } : x)) : subs0;
      // v1.47.0: con una sola vía y una sola forma (p. ej. solo ampollas) no hay títulos: los chips ya lo dicen
      const bare = groups.length === 1 && subs.length === 1;
      return el('div', { class: 'pres-group', 'data-k': `v:${g.group}` }, bare ? null : el('div', { class: 'pres-glabel' }, g.group),
        // v1.39.2: el subtítulo de la forma sale siempre que se sabe (p. ej. Rectal → Supositorios)
        ...(!bare && (subs.length > 1 || (subs[0] && subs[0].label !== 'Otras'))
          ? subs.map((sg) => el('div', { class: 'pres-sub', 'data-k': `g:${g.group}|${sg.label}` }, el('div', { class: 'pres-slabel' }, sg.label), el('div', { class: 'pres-gitems' }, ...chips(sg.items, `${g.group}|${sg.label}`))))
          : [el('div', { class: 'pres-gitems', 'data-k': `g:${g.group}` }, ...chips(subs[0]?.items || g.items, g.group))]));
    }), restBtn || routeBtn || '');
    if (scY != null && $('#drug-scroll')) $('#drug-scroll').scrollTop = scY;
    fitBrandLines(list);
  }
  else $('#drug-pres-rows').replaceChildren(...form.pres.map(presRow));
  $('#drug-pres-dl').replaceChildren(...presList().map((p) => el('option', { value: p })));
}
/** v2.99.3: repinta y deja el elemento `sel` (p. ej. la presentación tocada) a la misma altura de la pantalla */
function keepEl(sel, fn) {
  const sc = $('#drug-scroll');
  const t0 = document.querySelector(`#drug-pres-list ${sel}`)?.getBoundingClientRect().top;
  fn();
  const b = document.querySelector(`#drug-pres-list ${sel}`);
  if (sc && b && t0 != null) sc.scrollTop += b.getBoundingClientRect().top - t0;
}
/** v2.99.3: en cada línea de marcas plegada deja solo los nombres que caben enteros en una línea y «+N» con los demás */
function fitBrandLines(root) {
  const run = () => {
    for (const ln of root.querySelectorAll('.pl-brands.fit')) {
      const names = ln.querySelector('.pl-bnames'), mb = ln.querySelector('.pl-more');
      if (!names || !mb) continue;
      const items = [...names.querySelectorAll(':scope > .pl-bi')];
      const extra = +mb.dataset.extra || 0;
      items.forEach((x) => { x.hidden = false; });
      mb.hidden = !extra; mb.textContent = `+${extra}`;
      if (names.scrollWidth <= names.clientWidth + 1) continue;
      mb.hidden = false; mb.textContent = '+99';
      const avail = names.clientWidth, left = names.getBoundingClientRect().left;
      let shown = 0;
      for (const x of items) { if (shown && x.getBoundingClientRect().right - left > avail) break; shown++; }
      items.slice(shown).forEach((x) => { x.hidden = true; });
      mb.textContent = `+${items.length - shown + extra}`;
    }
  };
  requestAnimationFrame(run);
  if (!fitBrandLines.on) { fitBrandLines.on = true; addEventListener('resize', () => { const l = document.querySelector('#drug-pres-list'); if (l) fitBrandLines(l); }); }
}
/** v2.60.0: repinta Presentaciones sin que salte la pantalla: el elemento [data-k=key] se queda donde estaba */
function keepPos(key, fn) {
  const sc = $('#drug-scroll');
  const q = () => document.querySelector(`#drug-pres-list [data-k="${CSS.escape(key)}"]`);
  const a = q(); const t0 = a?.getBoundingClientRect().top;
  fn();
  const b = q();
  if (sc && b && t0 != null) {
    const t1 = b.getBoundingClientRect().top;
    sc.scrollTop += t1 - t0;
    const st = sc.getBoundingClientRect().top + 48;
    if (b.getBoundingClientRect().top < st) sc.scrollTop -= st - b.getBoundingClientRect().top;
  }
}
const ROUTE_SHORT = { Oral: 'Oral', Sublingual: 'Subling.', Bucal: 'Bucal', Inyectable: 'Inyect.', Transdérmica: 'Parches', Tópica: 'Tópica', Inhalada: 'Inhal.', Nebulizada: 'Nebul.', Intranasal: 'Nasal', Oftálmica: 'Ojos', Ótica: 'Oído', Vaginal: 'Vaginal', Rectal: 'Rectal', 'Gas medicinal': 'Gas', Otras: 'Otras' };
// v2.98.0: nombres cortos de las formas para la segunda fila
const FORM_SHORT = { Gotas: 'Gotas', 'Jarabe, solución y suspensión': 'Jarabe/sol.', Comprimidos: 'Comp.', 'Cápsulas': 'Cáps.', 'Sobres y granulado': 'Sobres',
  Supositorios: 'Sup.', Enemas: 'Enemas', Ampollas: 'Ampollas', Viales: 'Viales', 'Plumas y autoinyectores': 'Plumas', 'Jeringas precargadas': 'Jeringas',
  'Sueros y bolsas': 'Sueros', Inhaladores: 'Inhal.', 'Nebulización': 'Nebul.', 'Cremas, pomadas y geles': 'Cremas/geles', 'Lociones, sprays y otros': 'Sprays/otros', Colirios: 'Colirios', Otras: 'Otras' };
const formShort = (f) => FORM_SHORT[f] || (f.length > 10 ? `${f.slice(0, 8)}.` : f);
const routeShort = (g) => ROUTE_SHORT[g] || (g.length > 9 ? `${g.slice(0, 7)}.` : g);
/** v2.63.0: al cambiar de filtro, la barra se queda arriba a la vista (sin saltos) */
function keepTop(fn) {
  const sc = $('#drug-scroll'); const sec = document.querySelector('#drug-wrap details[data-sec="pres"]');
  fn();
  if (sc && sec) { const top = sec.getBoundingClientRect().top - sc.getBoundingClientRect().top; if (top < 0) sc.scrollTop += top - 4; }
}
/** v2.60.0: salta a un grupo de vía dentro de Presentaciones */
function jumpTo(gk) {
  const sc = $('#drug-scroll'); const g = document.querySelector(`#drug-pres-list [data-k="${CSS.escape(gk)}"]`);
  if (!sc || !g) return;
  const bar = document.querySelector('#drug-pres-list .pres-bar');
  const off = (bar?.offsetHeight || 0) + 8;
  sc.scrollTo({ top: sc.scrollTop + g.getBoundingClientRect().top - sc.getBoundingClientRect().top - off, behavior: 'smooth' });
}
/** «5 µg / 7,2 µg / 160 µg» → «5/7,2/160 µg» (misma unidad); «250 mg/62,5 mg/5 mL» */
function comboShort(c) {
  const us = c.parts.map((q) => q.a.split(' ').pop());
  const same = us.every((u) => u === us[0]);
  const t = same ? `${c.parts.map((q) => q.a.split(' ')[0]).join('/')} ${us[0]}` : c.parts.map((q) => q.a).join('/');
  return c.per ? `${t}/${c.per}` : t;
}
const DOSE_RE = /^((?:\d[\d.,]*(?:\s*[-–]\s*[\d.,]+)?(?:\s*\/\s*[\d.,]+)?\s*(?:mg|g|µg|μg|mcg|ui|mEq|mmol|%|ng|mL|ml|M(?![a-z]))(?:\s*\/\s*(?:[\d.,]+\s*)?(?:mL|ml|g|l(?![a-z])|dosis|h|pulsaci[oó]n|inh(?:alaci[oó]n)?\.?))?(?:\s+en\s+[\d.,]+\s*mL)?))\s*(.*)$/i; // v2.87.0: también «1 M», «167 mmol/l»
/** v2.83.0: dosis a la izquierda siempre: «0,25-0,5 mg pluma», y también «pluma 1 mg» o «Pluma (1 mg)» → [, «1 mg», «pluma»] */
// v2.103.0: el resto nunca empieza ni acaba con signos sueltos («200 mg, sobres» salía «, sobres»)
const tidyRest = (r) => { let t = String(r || '').replace(/\(\s*\)/g, '').replace(/\s+/g, ' ').replace(/^[\s,;:·.\-–/+]+|[\s,;:·\-–/+]+$/g, '').trim();
  if ((t.match(/\(/g) || []).length !== (t.match(/\)/g) || []).length) t = t.replace(/[()]/g, '').trim();
  return t.charAt(0).toLowerCase() + t.slice(1); };
function doseSplit(p) {
  const r = doseSplit0(p);
  return r ? [r[0], r[1], tidyRest(r[2])] : r;
}
function doseSplit0(p) {
  const m = DOSE_RE.exec(p);
  if (m) return m;
  const src = DOSE_RE.source.replace(/^\^/, '').replace(/\\s\*\(\.\*\)\$$/, '');
  const mm = new RegExp(`(^|[\\s(])${src}`, 'i').exec(p);
  if (!mm) return null;
  const dose = mm[2];
  const rest = (p.slice(0, mm.index) + ' ' + p.slice(mm.index + mm[0].length)).replace(/\(\s*\)/g, '').replace(/\s+/g, ' ').replace(/^[\s,·-]+|[\s,·-]+$/g, '');
  const bal = (rest.match(/\(/g) || []).length === (rest.match(/\)/g) || []).length;
  const r2 = bal ? rest : rest.replace(/[()]/g, '').trim();
  return [p, dose, r2.charAt(0).toLowerCase() + r2.slice(1)];
}
let presPick = false;
/** v2.56.0: abrir una web en otra pestaña con un enlace de verdad (los ordenadores del centro bloquean a veces window.open) */
export function openExt(url) {
  if (!url) return;
  const a = el('a', { href: url, target: '_blank', rel: 'noopener noreferrer' });
  document.body.append(a); a.click(); a.remove();
}
/** v2.57.0: ficha de una presentación: favorita, marcas (cada una con su estrella), su ficha técnica (o la del principio
 *  activo si no hay una propia) y el enlace directo a la ficha técnica online */
function presDetail(d, x, ft0) {
  const full = x.full;
  const fav = () => full.some((o) => (d.presUse || []).includes(o));
  const brands = [...new Set(x.b)];
  const route = presGroup(d, full[0]);
  const gen = generalFt(d);
  const ft = ft0 || gen;
  let close = () => {};
  let favOn = fav();
  const favBtn = el('button', { type: 'button', class: `pdx-fav ${favOn ? 'on' : ''}`, 'aria-pressed': String(favOn),
    onclick: () => { const on = !favOn; favOn = on; togglePresUse(store.drugs.get(d.id) || d, full, on); favBtn.classList.toggle('on', on); favBtn.setAttribute('aria-pressed', String(on)); favBtn.lastChild.textContent = on ? ' Favorita' : ' Marcar favorita'; } },
  icon('star'), el('span', {}, fav() ? ' Favorita' : ' Marcar favorita'));
  const bChip = (b) => {
    const on = (d.brandFav || []).includes(b);
    const c = el('button', { type: 'button', class: `chip pdx-bchip ${on ? 'on' : ''}`, 'aria-pressed': String(on), title: on ? 'Quitar de favoritas' : 'Marcar como favorita',
      onclick: () => { const v = !c.classList.contains('on'); toggleBrandFav(store.drugs.get(d.id) || d, b, v); c.classList.toggle('on', v); c.setAttribute('aria-pressed', String(v)); } }, icon('star'), b);
    return c;
  };
  const tiles = (f) => el('div', { class: 'ftx-tiles' }, ...FT_SECTIONS.map(([sec, name]) => {
    const [ic, col] = FT_SEC_STYLE[sec] || ['file-text', 'gray'];
    return el('button', { type: 'button', class: `ftx-tile c-${col}`, onclick: () => { close(); presFtSheet(d, f, x.p, sec); } },
      el('span', { class: 'ftx-ic' }, icon(ic)), el('span', { class: 'ftx-nm' }, name));
  }));
  const findBtn = d.trashed ? null : el('button', { class: 'btn sm', type: 'button', onclick: async (e) => {
    const id = d.id; await (ft ? refreshFt(id, { btn: e.currentTarget }) : lookupFt(id, e.currentTarget));
    const d2 = store.drugs.get(id); if (!d2) return;
    const nf = full.map((o) => presFtOf(d2, o)).find(Boolean);
    if (nf || generalFt(d2)) { close(); presDetail(d2, x, nf); }
  } }, icon(ft ? 'rotate-ccw' : 'search'), ft ? ' Buscar la suya en CIMA' : ' Buscar en CIMA');
  // v2.64.0: ¿es la ficha técnica de tu marca favorita?
  const favNote = () => {
    const fb = brands.filter((b) => (d.brandFav || []).includes(b));
    if (!fb.length || !ft) return null;
    const mine = fb.find((b) => norm(ft.name || '').startsWith(norm(b)));
    return mine ? el('div', { class: 'pdx-favft on' }, icon('star'), ` Ficha técnica de ${mine}, tu marca favorita`)
      : el('div', { class: 'pdx-favft' }, icon('star'), ` No es la de ${fb.join(', ')}: CIMA no tiene una propia o aún no se ha comprobado (toca ↻ Actualizar)`);
  };
  const body = [
    el('div', { class: 'pdx-head' },
      el('div', {}, el('b', { class: 'pdx-name' }, [x.p, x.sub].filter(Boolean).join(' · ')),
        el('div', { class: 'muted small' }, [route, full.length > 1 ? `${full.length} presentaciones iguales` : ''].filter(Boolean).join(' · '))),
      favBtn),
    el('div', { class: 'pdx-sec' }, el('div', { class: 'pdx-lab' }, icon('tag'), ` Marcas${brands.length ? ` (${brands.length})` : ''}`),
    brands.length ? (() => { const gs = genSet(d), c = brands.filter((b) => !gs.has(b)), g = brands.filter((b) => gs.has(b));
      return el('div', {}, c.length ? el('div', { class: 'pdx-brands' }, ...c.map(bChip)) : null,
        g.length ? el('div', { class: 'pdx-sub muted small' }, `Genéricos (${g.length})`) : null, g.length ? el('div', { class: 'pdx-brands' }, ...g.map(bChip)) : null); })()
      : el('p', { class: 'muted small' }, 'Genérico (EFG) o sin marca indicada.')),
    el('div', { class: 'pdx-sec' }, el('div', { class: 'pdx-lab' }, icon('file-text'), ' Ficha técnica'),
      ft ? el('div', {},
        el('div', { class: 'pdx-ft' }, el('b', {}, ft.name), el('span', { class: 'muted small' }, [ft.n ? `Nº ${ft.n}` : '', ft0 ? 'de esta presentación' : 'del principio activo (no hay una propia de esta presentación)'].filter(Boolean).join(' · '))),
        favNote(),
        tiles(ft),
        el('div', { class: 'pdx-acts' }, cimaBtn(ft, 'btn sm primary'), ft0 ? null : findBtn))
        : el('div', {}, el('p', { class: 'muted small' }, 'Sin ficha técnica enlazada.'), findBtn)),
    labsBox(d, full[0], [x.p, x.sub].filter(Boolean).join(' '), ft, () => close())
  ];
  modal({ title: 'Presentación', cls: 'dsheet pdx-modal', autofocus: false, body, onOpen: (_b, c) => { close = () => c(undefined); },
    actions: [{ label: 'Cerrar', value: undefined, primary: true }] });
}
/** v2.58.0: tocar una marca de la cabecera: sus presentaciones (tocar = su hoja), favorita y su ficha técnica */
function brandDetail(d, b, { pt = '', label = '' } = {}) {
  const ps = (d.presentations || []).filter((p) => presBrandsOf(d, p).includes(b));
  const kb = norm(b);
  const own = (f) => !!f && (norm(f.name || '') === kb || norm(f.name || '').startsWith(`${kb} `));
  // v2.93.0: la ficha técnica de ESTA marca (si la app ya la tiene enlazada); si no, se busca en CIMA
  const order = pt ? [pt, ...ps.filter((p) => p !== pt)] : ps;
  let ft = order.map((p) => presFtOf(d, p)).find(own) || (d.presFt || []).find(own) || null;
  let close = () => {};
  let on = (d.brandFav || []).includes(b);
  const fav = el('button', { type: 'button', class: `pdx-fav ${on ? 'on' : ''}`, onclick: () => { on = !on; toggleBrandFav(store.drugs.get(d.id) || d, b, on); fav.classList.toggle('on', on); fav.lastChild.textContent = on ? ' Favorita' : ' Marcar favorita'; renderBrands(); } },
    icon('star'), el('span', {}, on ? ' Favorita' : ' Marcar favorita'));
  const tilesOf = (f, lbl) => el('div', { class: 'ftx-tiles' }, ...FT_SECTIONS.map(([sec, name]) => {
    const [ic, col] = FT_SEC_STYLE[sec] || ['file-text', 'gray'];
    return el('button', { type: 'button', class: `ftx-tile c-${col}`, onclick: () => { close(); presFtSheet(d, f, lbl, sec); } }, el('span', { class: 'ftx-ic' }, icon(ic)), el('span', { class: 'ftx-nm' }, name));
  }));
  const ftBoxB = el('div', {});
  const paintFt = (f, note) => ftBoxB.replaceChildren(
    el('div', { class: 'pdx-ft' }, el('b', {}, f.name), labPill(f.lab), el('span', { class: 'muted small' }, [f.n ? `Nº ${f.n}` : '', note].filter(Boolean).join(' · '))),
    tilesOf(f, label || b), el('div', { class: 'pdx-acts' }, cimaBtn(f, 'btn sm primary')));
  if (ft) paintFt(ft, label ? `de ${b} ${label}` : '');
  else {
    ftBoxB.append(el('p', { class: 'muted small' }, icon('search'), ` Buscando la ficha técnica de ${b} en CIMA…`));
    cimaAll(d).then((all) => {
      const mine = brandMeds(all, d, b);
      const fit = pt ? presMeds(all, d, pt).filter((m) => mine.some((x) => x.n === m.n)) : [];
      const f = fit[0] || mine[0];
      if (f) return paintFt(f, fit[0] && label ? `de ${b} ${label}` : 'de esta marca');
      const g = generalFt(d);
      ftBoxB.replaceChildren(el('p', { class: 'muted small' }, `CIMA no tiene una ficha técnica de ${b} con este principio activo.`),
        ...(g ? [el('p', { class: 'muted small' }, 'Esta es la del principio activo:'), el('div', { class: 'pdx-ft' }, el('b', {}, g.name)), tilesOf(g, d.name), el('div', { class: 'pdx-acts' }, cimaBtn(g, 'btn sm primary'))] : []));
    }).catch(() => ftBoxB.replaceChildren(el('p', { class: 'muted small' }, 'Sin conexión con CIMA. Inténtalo más tarde.')));
  }
  const body = [
    el('div', { class: 'pdx-head' }, el('div', {}, el('b', { class: 'pdx-name' }, b), el('div', { class: 'muted small' }, genSet(d).has(b) ? `Genérico (EFG) de ${d.name}` : `Nombre comercial de ${d.name}`)), fav),
    el('div', { class: 'pdx-sec' }, el('div', { class: 'pdx-lab' }, icon('file-text'), ' Ficha técnica'), ftBoxB),
    el('div', { class: 'pdx-sec' }, el('div', { class: 'pdx-lab' }, icon('pill'), ` Presentaciones (${ps.length})`),
      ps.length ? el('div', { class: 'pdx-brands' }, ...ps.map((p) => {
        const lbl = presLabel(p, d.name, presBrandsOf(d, p));
        return el('button', { type: 'button', class: 'chip', onclick: () => { close(); presDetail(d, { p: lbl.main, sub: lbl.sub, b: presBrandsOf(d, p), full: [p] }, presFtOf(d, p)); } }, [lbl.main, lbl.sub].filter(Boolean).join(' · '));
      })) : el('p', { class: 'muted small' }, 'No está asignada a ninguna presentación. Toca «Actualizar» al pie de Presentaciones para traerlas de CIMA.'))
  ];
  modal({ title: genSet(d).has(b) ? 'Genérico' : 'Marca comercial', cls: 'dsheet pdx-modal', autofocus: false, body, onOpen: (_b, c) => { close = () => c(undefined); }, actions: [{ label: 'Cerrar', value: undefined, primary: true }] });
}
/** v2.94.0: tocar una marca bajo su dosis = su ficha técnica directamente (de esa dosis y forma); si no, su hoja */
async function openBrandFt(d, b, pt, label) {
  try {
    const all = await cimaAll(d);
    const mine = brandMeds(all, d, b);
    const fit = pt ? presMeds(all, d, pt).filter((m) => mine.some((x) => x.n === m.n)) : [];
    const m = fit[0] || mine[0];
    if (m) return presFtSheet(d, m, label ? `${b} · ${label}` : b);
  } catch { /* sin conexión: la hoja de la marca */ }
  brandDetail(d, b, { pt, label });
}
/** v2.93.0: lista de CIMA del principio activo (una petición por ficha y sesión, solo en memoria) */
const cimaCache = new Map();
const cimaLive = new Map(); // v2.100.0: id de la ficha → lista de CIMA ya descargada (para las marcas de cada dosis)
function cimaAll(d) {
  const k = `${d.id}|${d.name}`;
  if (!cimaCache.has(k)) {
    const p = fetchCima(ftTerm(d.name), fetch, { name: d.name });
    p.catch(() => cimaCache.delete(k));
    cimaCache.set(k, p);
  }
  return cimaCache.get(k);
}
/** v2.93.0: «Todos los laboratorios» de una presentación: cada medicamento de esa dosis y forma con su ficha técnica */
function labsBox(d, pt, label, cur, closeFn) {
  const box = el('details', { class: 'pdx-sec pdx-labs' });
  const sum = el('summary', { class: 'pdx-lab' }, icon('building-2'), el('span', {}, ' Todos los laboratorios'), el('span', { class: 'pdx-labs-n' }), icon('chevron-down'));
  const list = el('div', { class: 'pdx-labs-list' });
  box.append(sum, list);
  let loaded = false;
  box.addEventListener('toggle', () => {
    if (!box.open || loaded) return;
    loaded = true;
    list.replaceChildren(el('p', { class: 'muted small' }, icon('search'), ' Buscando en CIMA…'));
    cimaAll(d).then((all) => {
      const fav = (d.brandFav || []).map(norm);
      const meds = presMeds(all, d, pt).sort((a, b) => (fav.some((f) => norm(b.name).startsWith(f)) - fav.some((f) => norm(a.name).startsWith(f))) || (a.gen - b.gen) || a.name.localeCompare(b.name, 'es'));
      sum.querySelector('.pdx-labs-n').textContent = ` (${meds.length})`;
      if (!meds.length) return list.replaceChildren(el('p', { class: 'muted small' }, 'CIMA no tiene otros medicamentos comercializados de esta dosis y forma.'));
      const short = (n) => String(n).replace(/\s+EFG\b/i, '').replace(/\s+\d.*$/, '');
      const fmtD = (t) => (t ? new Date(t).toLocaleDateString('es-ES', { month: '2-digit', year: 'numeric' }) : '');
      list.replaceChildren(...meds.map((m) => el('div', { class: `pdx-labrow ${cur && cur.n === m.n ? 'cur' : ''}` },
        el('div', { class: 'pdx-labmain' },
          el('b', {}, short(m.name), m.gen ? el('span', { class: 'pl-blab efg' }, 'EFG') : null, cur && cur.n === m.n ? el('span', { class: 'pdx-labcur' }, 'enlazada') : null),
          labPill(m.lab), m.date ? el('span', { class: 'muted small' }, `FT ${fmtD(m.date)}`) : null),
        el('div', { class: 'pdx-labacts' },
          el('button', { type: 'button', class: 'icon-btn pdx-labbtn', title: 'Resumen: leer sus apartados aquí', 'aria-label': `Resumen de ${short(m.name)}`, onclick: () => { closeFn(); presFtSheet(d, m, `${short(m.name)} · ${label}`); } }, icon('book-open-text')),
          el('button', { type: 'button', class: 'icon-btn pdx-labbtn', title: 'Ficha técnica online (CIMA)', 'aria-label': `Ficha técnica online de ${short(m.name)}`, onclick: () => openExt(m.url) }, icon('external-link'))))));
    }).catch(() => list.replaceChildren(el('p', { class: 'muted small' }, 'Sin conexión con CIMA. Inténtalo más tarde.')));
  });
  return box;
}
/** v2.62.0: todas las marcas con su estrella (favoritas arriba) y sus presentaciones; tocar el nombre = su ficha */
function brandsSheet(d0) {
  let close = () => {};
  const d = () => store.drugs.get(d0.id) || d0;
  const favs = new Set(d().brandFav || []);
  const sorted = () => [...(d().brands || [])].sort((a, b) => (favs.has(b) - favs.has(a)) || a.localeCompare(b, 'es'));
  let order = sorted();
  const presOf = (b) => (d().presentations || []).filter((p) => presBrandsOf(d(), p).includes(b)).map((p) => presLabel(p, d().name, []).main);
  const list = el('div', { class: 'bs-list' });
  const q = el('input', { type: 'search', placeholder: 'Buscar marca', class: 'bs-q', oninput: () => paint() });
  // v2.92.0: Todas · Comerciales · Genéricos (el mismo filtro que en la ficha)
  const segs = el('div', { class: 'wp-segs bs-type' });
  const paintSegs = () => {
    const g = genSet(d()), all = d().brands || [];
    const nGen = all.filter((b) => g.has(b)).length, nCom = all.length - nGen;
    if (!nGen || !nCom) { segs.hidden = true; return; }
    segs.hidden = false;
    const t = brandType();
    segs.replaceChildren(...[['all', 'Todas', all.length], ['com', 'Comerciales', nCom], ['gen', 'Genéricos', nGen]].map(([v, l, n]) => el('button', { type: 'button', class: `wp-seg ${t === v ? 'on' : ''}`, 'aria-pressed': String(t === v),
      onclick: () => { setBrandType(v); paintSegs(); paint(); if (curId === d().id) { renderPres(); applyClip(); } } }, l, el('span', { class: 'bs-n' }, String(n)))));
  };
  const paint = () => {
    const w = norm(q.value || '').trim();
    order = sorted();
    const tt = document.querySelector('.bs-modal .modal-head h3');
    if (tt) tt.textContent = `Marcas (${order.length})`;
    const shownB = byType(d(), order);
    const ord = order.filter((b) => shownB.includes(b)).sort((a, b) => (favs.has(b) - favs.has(a)) || (shownB.indexOf(a) - shownB.indexOf(b)));
    const row = (b) => {
      const ps = presOf(b);
      const st = el('button', { type: 'button', class: `bs-star ${favs.has(b) ? 'on' : ''}`, 'aria-label': `Favorita: ${b}`, 'aria-pressed': String(favs.has(b)),
        onclick: () => { const on = !favs.has(b); if (on) favs.add(b); else favs.delete(b); toggleBrandFav(d(), b, on); st.classList.toggle('on', on); st.setAttribute('aria-pressed', String(on)); } }, icon('star'));
      return el('div', { class: 'bs-row' }, st,
        el('button', { type: 'button', class: 'bs-main', onclick: () => { close(); brandDetail(d(), b); } },
          el('b', {}, b), el('span', { class: 'bs-p' }, ps.length ? ps.join(' · ') : 'sin presentación en CIMA')), icon('chevron-right'));
    };
    // v2.92.1: «Marcas» y «Genéricos» en dos apartados (sin etiqueta en cada nombre)
    const gs = genSet(d()), hit = ord.filter((b) => !w || norm(b).includes(w));
    const c = hit.filter((b) => !gs.has(b)), g = hit.filter((b) => gs.has(b));
    const head = (t, n) => el('div', { class: 'bs-sec' }, t, el('span', { class: 'bs-n' }, String(n)));
    list.replaceChildren(...(c.length && g.length ? [head('Marcas', c.length), ...c.map(row), head('Genéricos', g.length), ...g.map(row)]
      : !c.length && g.length ? [head('Genéricos', g.length), ...g.map(row)] : hit.map(row)));
  };
  paintSegs(); paint();
  modal({ title: `Marcas (${order.length})`, cls: 'dsheet bs-modal', autofocus: false,
    body: [el('p', { class: 'muted small bs-hint' }, icon('star'), ' Las favoritas salen arriba en la ficha'), segs, order.length > 10 ? q : null, list].filter(Boolean),
    onOpen: (_b, c) => {
      close = () => c(undefined);
      // v2.91.0: las que no van con ninguna presentación se buscan solas en CIMA
      const un = unlinkedBrands(d());
      if (un.length && navigator.onLine) linkBrands(d().id, un, { auto: true }).then(() => { if (list.isConnected) { paintSegs(); paint(); } });
    }, actions: [{ label: 'Listo', value: undefined, primary: true }] });
}
/** v2.57.0: marcas favoritas (salen primero y, en «Favoritas», solas) */
/** v2.67.0: marcas junto a cada dosis: 'fav' (solo favoritas, por defecto) · 'all' · 'none' (por dispositivo) */
const brandMode = () => { const v = lsGet('drfolio.presBrandMode'); return v === 'all' || v === 'none' ? v : 'fav'; };
const setBrandMode = (v) => lsSet('drfolio.presBrandMode', v);
/** v2.92.0: tipo de marca que se ve: 'all' · 'com' (comerciales, no genéricas) · 'gen' (genéricos EFG con nombre propio) */
const brandType = () => { const v = lsGet('drfolio.presBrandType'); return v === 'com' || v === 'gen' ? v : 'all'; };
const setBrandType = (v) => lsSet('drfolio.presBrandType', v);
const genSet = (d) => new Set((d.brandGen || []).filter((b) => (d.brands || []).includes(b)));
/** Filtra y ordena: comerciales antes que genéricos */
const byType = (d, bs, t = brandType()) => {
  const g = genSet(d);
  // v2.99.1: si esta ficha no tiene de ese tipo (p. ej. «Genéricos» y solo hay marcas), se ven todas: antes salía vacío
  const all = d.brands || [];
  if ((t === 'gen' && !all.some((b) => g.has(b))) || (t === 'com' && all.every((b) => g.has(b)))) t = 'all';
  const ok = bs.filter((b) => t === 'all' || (t === 'gen' ? g.has(b) : !g.has(b)));
  return [...ok.filter((b) => !g.has(b)), ...ok.filter((b) => g.has(b))];
};
/** Panel de opciones de las marcas (cabecera de Presentaciones): se ve el cambio al momento */
function brandOptions(anchor, d) {
  const g = genSet(d), all = d.brands || [];
  const nGen = all.filter((b) => g.has(b)).length, nCom = all.length - nGen;
  peekPopover(anchor, 'Presentaciones y marcas', (close) => {
    const segRow = (label, opts, cur, set) => {
      const box = el('div', { class: 'wp-segs bo-segs' });
      const paint = (v) => box.querySelectorAll('button').forEach((x) => { const on = x.dataset.v === v; x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)); });
      box.append(...opts.map(([v, t]) => el('button', { type: 'button', class: 'wp-seg', 'data-v': v, onclick: () => { set(v); paint(v); renderPres(); applyClip(); typeRow?.classList.toggle('off', brandMode() === 'none'); } }, t)));
      paint(cur);
      return el('div', { class: 'bo-row' }, el('div', { class: 'bo-lab' }, label), box);
    };
    const typeRow = nGen && nCom ? segRow('Tipo', [['all', `Todas ${all.length}`], ['com', `Comerciales ${nCom}`], ['gen', `Genéricos ${nGen}`]], brandType(), setBrandType) : null;
    if (typeRow && brandMode() === 'none') typeRow.classList.add('off');
    return [
      all.length ? segRow('Marcas bajo cada dosis', [['fav', '★ Favoritas'], ['all', 'Todas'], ['none', 'Ninguna']], brandMode(), setBrandMode) : null,
      typeRow,
      el('p', { class: 'muted small bo-hint' }, icon('star'), ' Las favoritas se marcan al tocar una presentación (★ en cada medicamento).')
    ].filter(Boolean);
  }, { cls: 'brand-opts' });
}
function toggleBrandFav(d, b, on) {
  const cur = new Set(d.brandFav || []);
  if (on) cur.add(b); else cur.delete(b);
  const brandFav = [...cur];
  saveFields(d.id, { brandFav }, on ? `★ ${b} favorita` : 'Quitada de favoritas');
  // v2.64.0: vuelve a elegir en CIMA la ficha técnica de cada presentación (tu marca favorita primero)
  if (navigator.onLine && ftNregs(d).length) setTimeout(() => refreshFt(d.id, { auto: true, bg: true }), 1200);
}
const lsGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch { /* sin almacenamiento */ } };
function togglePresUse(d, full, on) {
  const cur = new Set((d.presUse || []).filter((p) => (d.presentations || []).includes(p)));
  for (const o of full) { if (on) cur.add(o); else cur.delete(o); }
  const presUse = (d.presentations || []).filter((p) => cur.has(p));
  saveFields(d.id, { presUse }, on ? '★ Presentación favorita' : 'Quitada de favoritas');
}
/** v1.53.0: nombre simple de una presentación: ampollas, viales y jeringas «15 mg/3 mL» + concentración «5 mg/mL» aparte
 *  (sin «1 ampolla = …»); el resto como presShort. { main, sub } */
/** v2.114.0: «1 mg/mL» → «1 mg» + «/mL» pequeño (concentración) para distinguirla de lo que lleva un envase («15 mg») */
function doseParts(dose) {
  const m = /^(.*?\d[^/]*?)(\s*\/\s*(?:mL|ml|g|5 mL|5 ml|24 h|h|inh\w*|puls\w*))$/.exec(dose);
  return m ? [m[1], el('span', { class: 'pl-per' }, m[2].replace(/\s+/g, '').replace(/ml$/, 'mL'))] : [dose];
}
function presLabel(p, name = '', brands = []) {
  const x = presParse(p);
  // v2.114.0: también «40 mg/2 ml sol. inyectable» de CIMA (sin la palabra ampolla: una solución inyectable que no es vial es una ampolla)
  const injTxt = !x?.container && /inyect/.test(norm(str(p)));
  if (x?.liquid && (x.container || injTxt) && x.container !== 'frasco' && x.ml > 0 && x.amount > 0) {
    const u = showUnit(x.unit);
    const pc0 = /(\d+(?:[.,]\d+)?)\s*%/.exec(str(p)); // solo si es la concentración de esta presentación (no «con lidocaína 1%»)
    const pct = pc0 && x.unit === 'mg' && Math.abs(Number(pc0[1].replace(',', '.')) * 10 - x.perMl) < 0.01 * x.perMl + 1e-9 ? pc0 : null;
    const per = /1 mL = (.+)$/.exec(x.text)?.[1] || `${fmt(x.perMl)} ${u}`;
    // v2.54.0: «15 mg en 3 mL · 5 mg/mL» (contenido de la ampolla y concentración)
    const main = `${fmt(x.amount)} ${u} en ${fmt(x.ml)} mL`;
    const sub = [pct ? `${pct[1]} %` : '', `${per}/mL`, /reconstitu/i.test(str(p)) ? 'reconstituido' : ''].filter(Boolean).join(' · ');
    // v2.113.0: para la fila de dosis: «15 mg» a la izquierda, como el resto; en el chip el envase y su volumen («amp. 3 mL») y la concentración aparte
    const box = { ampolla: 'amp.', vial: 'vial', jeringa: 'jeringa', pluma: 'pluma', cartucho: 'cartucho', bolsa: 'bolsa', 'ampolla bebible': 'amp. bebible' }[x.container] || (/bebible/i.test(str(p)) ? 'amp. bebible' : /\bvial/i.test(str(p)) ? 'vial' : /jer/i.test(str(p)) ? 'jeringa' : /pluma|autoiny/i.test(str(p)) ? 'pluma' : /bolsa/i.test(str(p)) ? 'bolsa' : /cartucho/i.test(str(p)) ? 'cartucho' : 'amp.');
    return { main, sub, amp: { dose: `${fmt(x.amount)} ${u}`, rest: `${box} ${fmt(x.ml)} mL`, box, vol: `${fmt(x.ml)} mL`, per: `${per}/mL`, pct: pct ? `${pct[1]} %` : '', rec: /reconstitu/i.test(str(p)), conc: sub } };
  }
  // v2.88.0: sin «volumen sin indicar»: casi siempre son polvos para reconstituir (el volumen depende de cómo se prepare) y la
  // calculadora ya pide la concentración cuando falta.
  return { main: presTidy(name ? presShort(p, name, brands) : str(p)), sub: '' }; // v2.55.0: texto corto y uniforme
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
  // v1.42.1: ficha pediátrica con las indicaciones antiguas de la Guía de Aragón (párrafos): aviso para importar las nuevas
  const old = rd && profOf(d) === 'ped' && regs.some((r) => /^Dosis \(Gu[ií]a de Arag[oó]n\)$/.test(str(r.indication).trim()) || str(r.text).length > 160);
  const oldBox = old ? el('p', { class: 'reg-oldguide small' }, icon('triangle-alert'), ' Indicaciones antiguas de la Guía de Aragón. Importa «guia-aragon-indicaciones.json» (Vademécum ⋯ → Importar) para verlas resumidas, con su dosis en la calculadora.') : null;
  const uni = null; // v2.49.0: sin aviso «Unificar indicaciones»
  // v2.48.0: Urgencias (Chuletario) · AP (consulta) · Todas, recordado en el dispositivo; las tuyas sin ámbito salen siempre
  let shown = regs, bar = null;
  if (rd && profOf(d) !== 'ped') {
    const has = new Set(regs.map(regScope).filter(Boolean));
    if (has.size) {
      let v = regScopeView();
      if (v !== 'all' && !has.has(v)) v = 'all';
      const n = (s) => regs.filter((r) => !regScope(r) || regScope(r) === s).length;
      const chip = (k, label, cnt) => el('button', { type: 'button', class: `chip toggle ${v === k ? 'on' : ''}`, 'aria-pressed': String(v === k),
        onclick: () => { try { localStorage.setItem('drfolio.regScope', k); } catch {} renderRegs(); } }, label, cnt != null ? el('span', { class: 'sc-cn' }, String(cnt)) : null);
      bar = el('div', { class: 'reg-scope' }, chip('all', 'Todas'), has.has('urg') ? chip('urg', 'Urgencias', n('urg')) : null, has.has('ap') ? chip('ap', 'AP', n('ap')) : null);
      if (v !== 'all') shown = regs.filter((r) => !regScope(r) || regScope(r) === v);
    }
  }
  const ftm = rd ? ftOf(d)[0] : null;
  const allInd = ftm ? el('button', { type: 'button', class: 'reg-allft', onclick: () => {
    const n = nregOf(ftm.url);
    presFtSheet(d, { n, name: ftm.note || ftm.title, url: ftm.url, pr: (d.presFt || []).find((x) => x.n === n)?.pr || '' }, d.name, '4.1');
  } }, icon('book-open'), 'Todas las indicaciones y posología (ficha técnica)') : null;
  box.replaceChildren(...(oldBox ? [oldBox] : []), ...(uni ? [uni] : []), ...(bar ? [bar] : []), ...(rd ? groupRegs(shown).map((g) => regGroupView(name, g)) : regs.map((r, i) => regForm(r, i, regs.length))), ...(allInd ? [allInd] : []));
}

/** Lectura (v1.44.0, como el Chuletario): una tarjeta por indicación (aunque sus pautas no estén seguidas) y dentro una
 *  fila por pauta [tipo] vía dosis … [copiar][lápiz]. Antes (v1.24.0) solo se juntaban las seguidas. */
const groupRegs = (regs) => indGroups(regs);
/** «IV lenta diluida…» → IV · «Intranasal con MAD» → Intranasal · «IM en el muslo» → IM */
function routeType(route) {
  const r = str(route).trim();
  if (!r) return '';
  if (regType(r)) return regType(r);
  const w = r.split(/[\s(/,;]+/).filter(Boolean);
  for (let n = Math.min(3, w.length); n >= 1; n--) { const t = regType(w.slice(0, n).join(' ')); if (t) return t; }
  return '';
}
/** v1.44.0: etiqueta corta de la pauta para la calculadora: «Perfusión» · «IM · sin vía» */
function viaLabel(r) {
  const type = r.type || '';
  const route = str(r.route).trim();
  const chip = type || (route.length <= 14 ? route : routeType(route) || route.split(/[\s(/,]+/)[0]);
  return [chip, str(r.note).trim()].filter(Boolean).join(' · ');
}
function regGroupView(name, g) {
  const gen = !g.title || isGeneralInd(g.title); // v1.42.1: la dosis general no es una indicación: sin título
  const first = g.items[0]?.id || '';
  return el('div', { class: `regg ${gen ? 'regg-gen' : ''}`, 'data-ind': g.key },
    // v2.41.0: la dosis general también lleva su cabecera (antes el lápiz flotaba encima del botón Copiar)
    el('div', { class: `regg-head ${gen ? 'regg-head-gen' : ''}` },
      el('div', { class: 'regg-title' }, gen ? 'Dosis' : g.title),
      el('button', { class: 'icon-btn sec-ed regg-ed', type: 'button', 'data-ed': `indm:${first}`, title: gen ? 'Editar estas dosis' : `Editar «${g.title}»`, 'aria-label': gen ? 'Editar estas dosis' : `Editar «${g.title}»` }, icon('pencil'))),
    ...catBlocks(name, g.items));
}
/** v1.54.0: dentro de la indicación, una fila por pauta ordenadas por vía (bolo IV, IM, SC, IN, VO… perfusión al final).
 *  Sin bloques ni colores: cada fila lleva delante una etiqueta corta y neutra con su vía («Bolo IV», «IM», «Perfusión»). */
function catBlocks(name, items) {
  return catOrder(items).map(({ r, c }) => regView(name, r, c));
}
/** v1.54.0: etiqueta corta de la vía de una pauta ({ t: texto, n: nombre completo, k: clave de color }).
 *  v1.55.0: en la ficha IV = «IV» (sin «Bolo»); en la pestaña Dosis (`dose`) «Bolo IV». Color por vía (.rt-CLAVE), sin leyenda. */
const RT_SHORT = { IV: 'IV', IO: 'IO', PERF: 'Perfusión', IM: 'IM', SC: 'SC', IN: 'IN', VO: 'VO', SL: 'SL', REC: 'Rectal', INH: 'Inhalada', NEB: 'Nebulizada', TOP: 'Tópica', OFT: 'Oftálmica', OT: 'Ótica', VAG: 'Vaginal', TD: 'Parche' };
function routeTag(c, { dose = false } = {}) {
  if (c.rk === 'OTRA') { const t = str(c.label).replace(dose ? /^$/ : /\bbolos?\b\s*/gi, '').trim(); return t ? { t: t.length > 12 ? `${t.slice(0, 11)}…` : t, n: t, k: 'OTRA' } : null; }
  const t = dose && c.rk === 'IV' ? 'Bolo IV' : RT_SHORT[c.rk] || c.rk;
  return { t, n: c.rk === 'IV' ? (dose ? 'Bolo intravenoso' : 'Intravenosa') : c.rk === 'PERF' ? 'Perfusión IV continua' : RT[c.rk]?.name || c.rk, k: c.rk };
}
const rtTag = (tag, extra = '') => el('span', { class: `reg-rt rt-${tag.k}${extra}`, title: tag.n }, tag.t);
/** Lo que la vía de la pauta añade a la etiqueta («IV lenta» → «lenta»; «Intranasal (atomizador)» → «atomizador») */
const ROUTE_WORDS = /^(bolo|iv|ev|intravenosa?|io|intraosea?|im|intramuscular|sc|subcutanea?|in|intranasal|nasal|vo|oral|sl|sublingual|perfusion|continua|rectal|nebulizad[ao]|inhalad[ao]|topica?|via|por)$/;
function routeExtra(route) {
  const words = str(route).replace(/[()]/g, ' ').split(/[\s,;/·]+/).filter(Boolean);
  let i = 0;
  while (i < words.length && ROUTE_WORDS.test(norm(words[i]))) i++;
  const t = words.slice(i).join(' ').trim();
  return t ? t[0].toUpperCase() + t.slice(1) : '';
}
/** v1.44.0: aviso en la ficha si sus indicaciones se pueden agrupar (Unificar indicaciones) */
function unifyBanner(d) {
  if (!d || d.trashed || !unifyWanted(d)) return null;
  return el('div', { class: 'reg-unify small' }, icon('combine'),
    el('span', {}, 'Hay indicaciones parecidas que se pueden agrupar (como el Chuletario).'),
    el('button', { class: 'btn sm', type: 'button', onclick: () => openUnify({ only: d.id }) }, 'Ver propuesta'),
    el('button', { class: 'icon-btn', type: 'button', title: 'No volver a avisar en esta ficha', 'aria-label': 'No volver a avisar en esta ficha', onclick: () => { dismissUnify(d); renderRegs(); } }, icon('x')));
}
/** Pauta en lectura (v1.45.0, como el Chuletario): [vía:] dosis (máximo resaltado), detalle encima, y a la derecha un botón
 *  Copiar solo con el icono + lápiz. La calculadora está en la pestaña «Dosis». Copiar = la línea de tratamiento (norma v1.39.8). */
function regView(name, r, cat = regCat(r)) {
  const dd = store.drugs.get(curId);
  const calcs = calcListOf(r);
  // con el peso, Copiar = la línea calculada con lo habitual (la misma que da la pestaña Dosis)
  const copyTxt = () => {
    const e = calcs[0];
    const x = e && (!needsKg(e.c) || validKg(kg)) ? resolveCalc(dd, { r, key: e.key, c: e.c }).x : null;
    return (x && !x.needFreq && !x.pickFreq && !x.noBracket && calcLine(dd?.name, r, e.c, x, kg)) || lineOf(dd?.name, r);
  };
  const line = copyTxt();
  // pediátrico: una pauta por peso solo se copia con el peso (la dosis que hay que dar)
  const needW = () => profOf(dd) === 'ped' && calcs.length && needsKg(calcs[0].c) && !validKg(kg);
  const route = str(r.route).trim();
  const perKgTxt = !str(r.dose).trim() && hasPerKg(r) ? `${fmt(parseNum(r.perKg))} ${str(r.perKgUnit) || 'mg'}/kg` : '';
  const sc = structuredCalc(r) ? normCalc(r.calc) : null;
  const gen = !!sc && str(r.text).trim() === calcText(sc);
  const main = gen ? [calcAmountText(sc), calcFreqText(sc, { all: true }), sc.duration].filter(Boolean).join(' · ') : str(r.text).trim() || [r.dose || perKgTxt, r.freq, r.duration].map((x) => str(x).trim()).filter(Boolean).join(' · ') || calcDesc(normCalc(r.calc)) || route;
  const brands = r.pres ? presBrandsOf(dd, r.pres) : [];
  // v1.54.0: la vía va en la etiqueta de la fila; debajo, en gris, solo lo que añade («lenta», «atomizador»)
  const tag = routeTag(cat);
  const extra = routeExtra(route);
  const max = gen ? [sc.maxDose ? `${sc.maxDose}/toma` : '', sc.maxDay ? `${sc.maxDay}/día` : ''].filter(Boolean).join(' · ') : maxText(r, main);
  const meta = [extra, brands.length ? `${r.pres}: ${brands.slice(0, 3).join(' · ')}${brands.length > 3 ? ` +${brands.length - 3}` : ''}` : ''].filter(Boolean);
  const note = str(r.note).trim();
  const tabs = !calcs.length && tableOnly(r) ? tablesOf(dd).filter((t) => !t.regId || t.regId === r.id) : [];
  const tabLine = tabs.length ? el('button', { class: 'reg-tabline', type: 'button', onclick: () => ctx.openImage(tabs[0].fileId, tabs[0].title) },
    icon('table'), ' Dosis por tramos: ver tabla por peso') : null;
  return el('div', { class: 'reg reg-simple', 'data-reg': r.id },
    el('div', { class: 'reg-body' },
      note ? el('div', { class: 'reg-note' }, note) : null,
      el('div', { class: 'reg-main' },
        tag ? rtTag(tag) : null,
        el('span', { class: 'reg-text' }, markMax(main || line)), srcTag(dd, r)),
      max ? el('div', { class: 'reg-max' }, icon('triangle-alert'), ` Máx. ${max}`) : null,
      tabLine,
      meta.length ? el('div', { class: 'reg-meta' }, meta.join(' · ')) : null,
      r.lineAuto === false && str(r.line).trim() ? el('div', { class: 'reg-meta reg-custom' }, icon('copy'), ` ${str(r.line).trim()}`) : null),
    el('div', { class: 'reg-side' },
      el('div', { class: 'reg-side-top' },
        el('button', {
          class: 'reg-copy mini', type: 'button', title: `Copiar: ${line}`, 'aria-label': `Copiar: ${line}`,
          onclick: (e) => (needW() ? askWeight(calcs[0].key) : copyLine(copyTxt(), e.currentTarget))
        }, icon('copy'))),
      ...regResLinks(r)));
}
/** v2.45.0: de dónde sale una pauta, en una etiqueta muy pequeña al final de la fila (solo en fichas ya actualizadas) */
const SRC_TAGS = { ft: ['FT', 'De la ficha técnica (CIMA)'], chu: ['Chuletario', 'Del Chuletario de Urgencias'], aragon: ['Guía', 'De la Guía de Aragón'] };
const SCOPE_TAG = { urg: 'Urg', ap: 'AP' };
const regScopeView = () => { try { return localStorage.getItem('drfolio.regScope') || 'all'; } catch { return 'all'; } };
function srcTag(d, r) {
  if (!d?.auto && r.src !== 'ft' && !r.scope) return null;
  const sc = regScope(r);
  if (sc) return el('span', { class: `src-tag sc-${sc} s-${r.src || 'mine'}`, title: `${sc === 'urg' ? 'Urgencias' : 'Atención Primaria'} · ${(SRC_TAGS[r.src] || ['', 'tuya'])[1]}` }, SCOPE_TAG[sc]);
  return null; // v2.49.0: solo la etiqueta del ámbito
}
const mineTag = () => null; // v2.49.0: sin «Tuya» (más limpio)
/** Pie de una sección actualizada: de dónde sale */
function srcFoot(d) {
  if (!d?.auto) return null;
  const when = d.auto.at ? new Date(d.auto.at).toLocaleDateString('es-ES', { month: '2-digit', year: 'numeric' }) : '';
  return el('p', { class: 'src-foot' }, icon('file-check'), ` Según ${(d.auto.src || ['la ficha técnica']).join(' y ').replace(/ \d{4}-\d{2}$/, '')}${when ? ` · ${when}` : ''} · «Tuya» = añadido por ti`);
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
  sec.classList.toggle('hidden', !list.length); // v2.118.0: apartado propio «Tablas»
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
/** v2.118.0: origen de la pauta en la calculadora */
/** v2.120.0: vía de una pauta para la calculadora, siempre una etiqueta corta: la de la pauta (tipo o vía), si no la
 *  de la presentación preferida (Oral → VO, Rectal…), si no la de la única vía de las presentaciones de la ficha */
const GROUP_RK = { Oral: 'VO', Sublingual: 'SL', IV: 'IV', 'IV / IM': 'IV', 'IV / SC': 'IV', Inyectable: 'IV', IM: 'IM', SC: 'SC', Intranasal: 'IN', Rectal: 'REC', Inhalada: 'INH', Nebulizada: 'NEB', 'Tópica': 'TOP', 'Oftálmica': 'OFT', 'Ótica': 'OT', Vaginal: 'VAG', 'Transdérmica': 'TD' };
function calcViaTag(d, r, c) {
  const rr = { ...r, route: str(r.route).trim() || routeOf(r, c) };
  let tg = routeTag(regCat(rr), { dose: true });
  if (!tg || tg.k === 'OTRA') {
    const p = (d?.presentations || []).find((x) => norm(x) === norm(r.pres || c?.presPref || '')) || '';
    let g = p ? presGroup(d, p) : '';
    if (!GROUP_RK[g]) { const gs = [...new Set((d?.presentations || []).map((x) => presGroup(d, x)).filter((x) => GROUP_RK[x]))]; if (gs.length === 1) g = gs[0]; }
    const rk = GROUP_RK[g];
    if (rk) tg = routeTag({ rk, cat: rk === 'IV' ? 'bolo' : 'other', label: '' }, { dose: true });
  }
  return tg || { t: 'Vía', n: 'Vía no indicada', k: 'OTRA' };
}
function calcSrcPill(d, r) {
  if (r.src === 'aragon') {
    const tb = tablesOf(d);
    const t = tb.find((x) => x.regId === r.id) || tb[0];
    return el('button', { type: 'button', class: 'dc-src aragon', title: t ? 'Ver la tabla de la Guía de Aragón' : 'Guía de dosificación pediátrica de Aragón', onclick: t ? () => ctx.openImage(t.fileId, t.title) : null },
      icon(t ? 'table' : 'book-open'), t ? 'Guía de Aragón · ver tabla' : 'Guía de Aragón');
  }
  if (r.src === 'chu') return el('span', { class: 'dc-src ft', title: 'Dosis del Chuletario de Urgencias' }, icon('file-text'), 'Chuletario');
  if (r.src === 'tpl') return el('span', { class: 'dc-src tpl', title: 'La ficha técnica no da una posología que la app entienda: es la pauta de la plantilla. Revísala con el lápiz.' }, icon('triangle-alert'), 'Plantilla · revisar');
  if (r.src === 'ft') return el('span', { class: 'dc-src ft', title: 'Dosis leída de la ficha técnica (CIMA, AEMPS)' }, icon('file-text'), 'Ficha técnica');
  return el('span', { class: 'dc-src mine', title: 'Pauta tuya' }, icon('pencil'), 'Mía');
}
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
  if (norm(c.unit) === 'gotas') return !!o.drops; // v2.47.0: dosis en gotas → presentaciones en gotas
  const a = norm(o.unit).replace('µg', 'mcg'), b = norm(c.unit).replace('µg', 'mcg');
  return a === b || (['mg', 'mcg', 'g', 'ng'].includes(a) && ['mg', 'mcg', 'g', 'ng'].includes(b));
};
/** ¿La presentación es de la vía de la indicación? (oral / inyectable / rectal…; sin vía conocida, todas) */
function routeFits(d, o, r, c) {
  const v = norm(`${routeOf(r, c)} ${r.type || ''}`);
  if (!v.trim()) return true;
  const g = norm(presGroup(d, o.p));
  if (/\bvo\b|oral/.test(v)) return g === 'oral';
  if (/\b(iv|im|sc|io)\b|bolo|perfus|intraven|intramus|subcut/.test(v)) {
    if (!/iv|im|sc|inyect|intraven|intramus|subcut/.test(g)) return false;
    // v2.123.0: una pluma o autoinyector solo es IM/SC (nunca IV ni perfusión)
    if (/pluma|autoinyect|\bpen\b/i.test(o.p) && !/\b(im|sc)\b|intramus|subcut/.test(v)) return false;
    // y lo que es solo IV (vial para perfusión, «IV») no es para IM/SC
    if (/\b(im|sc)\b|intramus|subcut/.test(v) && !/\b(iv|io)\b|bolo|perfus|intraven/.test(v) && /\bIV\b|perfusi/i.test(o.p) && !/\bIM\b|\bSC\b|intramus|subcut/i.test(o.p)) return false;
    return true;
  }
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
/** v1.46.0: bolo (IV, IM, IN, SC, IO) por dosis: como el Chuletario, sin frecuencia */
// v1.53.0: «Bolo» es solo IV/IO, pero IM, SC e intranasal se calculan igual (una dosis, sin frecuencia)
const isShot = (r) => { const k = regCat(r); return k.cat === 'bolo' || ['IM', 'SC', 'IN'].includes(k.via); };
const isBolus = (r, c) => isShot(r) && c.per !== 'kg/día' && !isRate(c) && !/\b(vo|oral)\b/i.test(`${str(r.route)} ${str(c.route)}`);
const bolusCalc = (c) => ({ ...c, freqs: [], freq: null, once: false, maxDay: '' });
/** v2.123.0: enoxaparina: la ficha técnica da la dosis en UI y las jeringas en mg (1 mg = 100 UI anti-Xa) */
function enoxMg(d, c) {
  if (!c || norm(c.unit) !== 'ui' || !/enoxaparin/i.test(norm(d?.name))) return c;
  const k = (n) => Math.round((n / 100) * 1000) / 1000;
  const mx = (t) => { const m = str(t).match(/([\d.,]+)\s*UI/i); return m ? `${fmt(parseNum(m[1]) / 100)} mg` : t; };
  return { ...c, unit: 'mg', amount: { ...c.amount, lo: k(c.amount.lo), hi: k(c.amount.hi), ...(c.amount.usual ? { usual: k(c.amount.usual) } : {}) }, maxDose: mx(c.maxDose), maxDay: mx(c.maxDay) };
}
function resolveCalc(d, e, sel = calcSel.key === e.key ? calcSel : {}) {
  const { r } = e;
  const bolus = isBolus(r, e.c);
  const c = enoxMg(d, bolus ? bolusCalc(e.c) : e.c);
  const fo = freqOptions(c);
  // v2.119.0: la frecuencia hay que elegirla siempre, salvo que la fuente dé una sola (o la pauta sea tuya, con su habitual)
  const pick = r.calcPick?.[calcIdx(e.key)] || null; // v2.120.0: tu pauta recordada (frecuencia y presentación)
  const free = !c.once && !isRate(c) && !bolus;
  const freq = Number(sel.freq) > 0 && free ? Number(sel.freq)
    : fo.length === 1 ? fo[0] : (free && Number(pick?.f) > 0 ? Number(pick.f) : (!r.src && fo.includes(c.freq) ? c.freq : null));
  const level = sel.level ?? defaultLevel(c);
  let opts = presOptions(d?.presentations || []).filter((o) => unitOk(o, c));
  // v2.123.0: solo presentaciones de la vía de la indicación (antes, si no había, salían las de otra vía: midazolam rectal → comprimido)
  const all0 = opts;
  opts = opts.filter((o) => routeFits(d, o, r, c));
  // rectal o intranasal sin presentación propia: la ampolla por esa vía (midazolam rectal o intranasal); nunca comprimidos
  if (!opts.length && /rectal|\bvr\b|nasal|\bin\b/i.test(`${routeOf(r, c)} ${r.type || ''}`)) opts = all0.filter((o) => o.kind === 'liq' && /iv|im|sc|inyect/.test(norm(presGroup(d, o.p))) && !/pluma|autoinyect/i.test(o.p));
  // la de la pauta va delante (salvo que la indicación tenga presentación preferida); luego la más fácil de medir
  const own = r.pres ? opts.find((o) => o.p === r.pres) : null;
  opts = rankPres(c, opts, { kg, level, freq });
  // v2.123.0: en un niño, primero lo que se mide en mL o gotas (suspensión, solución) y no los comprimidos de adulto
  if (isPed(d) && !c.presPref && !own) opts = [...opts.filter((o) => o.kind === 'liq'), ...opts.filter((o) => o.kind !== 'liq')];
  if (own && !c.presPref) opts = [own, ...opts.filter((o) => o !== own)];
  // v2.123.0: nunca un volumen imposible de medir (< 0,05 mL: p. ej. la dosis de un producto en µg con el vial de otro en g)
  if (validKg(kg) || !needsKg(c)) {
    const tiny = (o) => { if (o.kind !== 'liq' || isRate(c)) return false; try { const y = doseCalc(c, { kg, level, freq, pres: o }); return y?.vol > 0 && y.vol < 0.05; } catch { return false; } };
    opts = opts.filter((o) => !tiny(o));
  }
  // v2.123.0: IM o SC: lo que cabe en una inyección (≤ 5 mL) primero (adrenalina IM: 1 mg/mL, no la jeringa de 0,1 mg/mL para IV)
  if (['IM', 'SC'].includes(regCat(r).via) && validKg(kg)) {
    const vol = (o) => { try { const y = doseCalc(c, { kg, level, freq, pres: o }); return y?.ml ?? y?.vol ?? null; } catch { return null; } };
    // la de menos volumen que se pueda medir (≥ 0,1 mL): adrenalina IM 0,4 mL de 1 mg/mL, no 4 mL de 0,1 mg/mL
    const v = new Map(opts.map((o) => [o, o.kind === 'liq' ? vol(o) : null]));
    const ok = (o) => v.get(o) == null || (v.get(o) >= 0.1 && v.get(o) <= 5);
    opts = [...opts.filter(ok).sort((a, b) => (v.get(a) ?? 99) - (v.get(b) ?? 99)), ...opts.filter((o) => !ok(o))];
  }
  // v2.123.0: jeringas precargadas (heparinas): la más pequeña que tenga la dosis entera (enoxaparina 75 mg → la de 80 mg)
  if (validKg(kg) || !needsKg(c)) {
    const jer = opts.filter((o) => /jeringa|pluma/i.test(o.p) && o.kind === 'liq');
    if (jer.length > 1) {
      const need = (() => { try { return doseCalc(c, { kg, level, freq, pres: jer[0] })?.perDose || 0; } catch { return 0; } })();
      const amt = (o) => presParse(o.p)?.amount || 0;
      const best = jer.filter((o) => amt(o) >= need - 1e-9).sort((a, b) => amt(a) - amt(b))[0];
      if (best && need > 0) opts = [best, ...opts.filter((o) => o !== best)];
    }
  }
  // v2.121.0: en pediatría, las presentaciones que usa la Guía de Aragón van delante (si la indicación no dice la suya)
  if (!c.presPref && !own) { const gs = guidePres(d); if (gs.size) opts = [...opts.filter((o) => gs.has(norm(o.p))), ...opts.filter((o) => !gs.has(norm(o.p)))]; }
  const pres = opts.find((o) => o.p === sel.pres) || (pick?.p ? opts.find((o) => o.p === pick.p) : null) || opts[0] || null;
  // v1.46.0: concentración (unidades por mL) del bolo: la de la presentación o la escrita a mano
  const conc = bolus && sel.conc > 0 ? { p: pres?.kind === 'liq' && Math.abs(pres.perMl - sel.conc) < 1e-9 && (sel.concU || pres.unit) === pres.unit ? pres.p : `${fmt(sel.conc)} ${showUnit(sel.concU || c.unit)}/ml`, kind: 'liq', perMl: sel.conc, unit: sel.concU || c.unit, own: true } : null;
  const use = conc || pres;
  // sin frecuencia elegida no se usa la «habitual» de la ficha: el resultado pide elegirla
  const cx = !freq && fo.length > 1 ? { ...c, freq: null } : c;
  const x = !needsKg(c) || validKg(kg) ? doseCalc(cx, { kg, level, freq, pres: use }) : null;
  if (x && !freq && fo.length > 1 && !x.bracket?.freq) x.pickFreq = true;
  return { freq, level, pres, opts, x, bolus, c, fo, conc: use?.kind === 'liq' ? use : null };
}
/** Acciones del asistente: 'toggle' (botón de la sección), 'open' (chip del peso), 'reg:KEY' (icono de una pauta), 'kg-clear' */
function calcAction(a) {
  const d = store.drugs.get(curId);
  if (!d) return;
  if (a === 'kg-clear') { doseFirst = false; wMin = false; kg = 0; kgAuto = false; kgSrc = ''; kgNoAuto = true; refreshCalc(d); renderScopes(); return; }
  const was = calcOpen;
  if (a === 'tab:ficha' || a === 'tab:dosis') { secMem = { id: null, st: {} }; requestAnimationFrame(() => { const sc = $('#drug-scroll'); if (sc) sc.scrollTop = 0; }); } // v2.60.0: cada pestaña vuelve a su estado inicial
  if (a === 'tab:ficha') calcOpen = false;
  else if (a === 'tab:dosis' || a === 'open') calcOpen = true;
  else if (a.startsWith('reg:')) { const k = a.slice(4); if (calcSel.key !== k) calcSel = { key: k }; doseMode = 'bolo'; calcOpen = true; }
  else if (a.startsWith('perf:')) { const k = a.slice(5); if (perfSel.key !== k) perfSel = { key: k }; doseMode = 'perf'; calcOpen = true; }
  else if (a === 'mode:bolo' || a === 'mode:perf') doseMode = a.slice(5);
  else calcOpen = !calcOpen;
  refreshCalc(d);
  if (calcOpen && (calcOpen !== was || !/^(tab|mode):/.test(a))) requestAnimationFrame(() => {
    // v1.47.0: al abrir la calculadora se sube hasta las pestañas: el peso queda a la vista (y luego se queda fijo arriba)
    const tabs = $('#drug-tabs');
    const sc = $('#drug-scroll');
    if (tabs && sc && !tabs.classList.contains('hidden')) {
      const y = tabs.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop - 8;
      if (y < sc.scrollTop) sc.scrollTop = Math.max(0, y);
    }
    const inp = $('#drug-calc .dc-weight input');
    if (calcOpen && inp && !validKg(kg) && matchMedia('(pointer: fine)').matches) inp.focus();
  });
}
function refreshCalc(d) {
  const sc = $('#drug-scroll'), y = sc ? sc.scrollTop : 0;
  renderCalc(d); renderRegs();
  if (sc && sc.scrollTop !== y) sc.scrollTop = y; // v1.57.0: elegir una opción no mueve la pantalla
}
/** v1.57.0: cierra el teclado si se está escribiendo en la calculadora (si no, en iOS al tocar una opción
 *  el teclado se cierra, la pantalla salta y el toque cae en otro sitio) */
function dropCalcFocus() {
  const a = document.activeElement;
  if (a && a !== document.body && $('#drug-calc')?.contains(a) && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName)) a.blur();
}
/** v1.57.0: tras elegir el peso, el recuadro se minimiza y se deja a la vista el siguiente paso */
function minimizeWeight(d) {
  if (!isPed(d) || !validKg(kg)) return;
  wMin = true;
  dropCalcFocus();
  refreshCalc(d);
  requestAnimationFrame(() => {
    const card = $('#drug-calc .dc-wcard'), sc = $('#drug-scroll');
    if (!card || !sc) return;
    const y = card.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop - 8;
    if (y < sc.scrollTop) sc.scrollTop = Math.max(0, y);
  });
}
/** v1.40.1 (pediátrico): Copiar una pauta por peso sin peso → abre la calculadora en esa indicación y pide el peso */
function askWeight(key) {
  calcSel = { key };
  calcAction(`reg:${key}`);
  requestAnimationFrame(() => $('#drug-calc .dc-weight input')?.focus());
  toast('Escribe el peso para copiar la dosis', '', 3000);
}
/** Pautas de perfusión con velocidad conocida: [{ r, rate }] */
const perfRegs = (d) => {
  const regs = (d?.regimens || []).filter((r) => isPerf(r)).map((r) => ({ r, rate: perfRateOf(r) })).filter((x) => x.rate);
  // v2.124.0: diluciones estándar (protocolo de perfusiones revisado con la ficha técnica) → primera opción
  const pp = d?.perfProto;
  if (pp?.dils?.length) regs.unshift({ r: { id: 'proto', indication: 'Diluciones estándar' }, rate: pp.rate ? { lo: pp.rate.lo, hi: pp.rate.hi, usual: null, unit: pp.rate.unit, max: '' } : null, proto: pp });
  return regs;
};
function renderCalc(d) {
  const box = $('#drug-calc');
  const live = !d.trashed && isRd();
  const list = live ? calcRegs(d).filter((e) => !isPerf(e.r)) : []; // bolos (y demás tomas)
  const perfs = live ? perfRegs(d) : [];
  const any = !!(list.length || perfs.length);
  if (!any) calcOpen = false;
  // v1.45.0: pestañas Ficha · Dosis (como el Chuletario)
  $('#drug-tabs').classList.toggle('hidden', !any);
  for (const b of document.querySelectorAll('#drug-tabs [data-tab]')) { const on = (b.dataset.tab === 'dosis') === calcOpen; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); }
  $('#drug-wrap').classList.toggle('tab-dosis', calcOpen && any);
  $('#drug-dose').classList.toggle('hidden', !(calcOpen && any));
  const tg = $('#drug-calc-btn');
  tg.classList.toggle('hidden', !any);
  if (!any || !calcOpen) { box.replaceChildren(); return; }
  // v1.48.0: adulto sin peso → 75 kg (predeterminado); en pediatría nunca se arrastra ese 75
  if (isPed(d) && kgAuto) { kg = 0; kgAuto = false; requestAnimationFrame(renderScopes); }
  if (!isPed(d) && !validKg(kg) && !kgNoAuto) { kg = ADULT_KG; kgAuto = true; kgSrc = ''; requestAnimationFrame(renderScopes); }
  if (doseMode === 'perf' && !perfs.length) doseMode = '';
  if (doseMode === 'bolo' && !list.length) doseMode = '';
  if (!doseMode) doseMode = list.length ? 'bolo' : 'perf';
  const anyKg = list.some((x) => needsKg(x.c)) || perfs.some((x) => /\/kg\//.test(x.rate?.unit || '') || (x.proto?.loads || []).some((l) => /\/kg$/.test(l.unit)));
  queueMicrotask(() => renderWeightPick(d, anyKg));
  if (!box.querySelector('.dc-weight')) {
    const inp = el('input', { type: 'text', inputmode: 'decimal', enterkeyhint: 'done', placeholder: '—', maxlength: 6, autocomplete: 'off', 'aria-label': 'Peso en kg' });
    inp.addEventListener('input', () => onWeight());
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { inp.blur(); const dd = store.drugs.get(curId); if (dd) minimizeWeight(dd); } });
    const step = (dlt) => { const v = Math.max(0, Math.round(((validKg(kg) ? kg : 0) + dlt) * 2) / 2); kg = validKg(v) ? v : 0; inp.value = kg ? kgFmt(kg) : ''; onWeight({ keep: true }); };
    box.replaceChildren(
      el('div', { class: 'dc-wcard' }, el('div', { class: 'wp-head' }), el('div', { class: 'dc-weight' },
        el('label', { class: 'w-in' }, el('span', {}, 'Peso'),
          el('button', { class: 'w-step', type: 'button', 'aria-label': 'Restar 0,5 kg', onclick: () => step(-0.5) }, '−'), inp,
          el('button', { class: 'w-step', type: 'button', 'aria-label': 'Sumar 0,5 kg', onclick: () => step(0.5) }, '＋'), el('span', {}, 'kg')),
        el('span', { class: 'muted small w-share' }, 'para todas las fichas')),
      el('div', { class: 'dc-wpick' })),
      el('div', { class: 'dc-modes' }), el('div', { class: 'dc-pres-box' }), el('div', { class: 'dc-steps-box' }), el('div', { class: 'dc-extra' }), el('div', { class: 'dc-perf' }), el('div', { class: 'dc-out' }));
  }
  // Bolos · Perfusiones
  box.querySelector('.dc-modes').replaceChildren(...(list.length && perfs.length ? [['bolo', list.every((x) => isBolus(x.r, x.c) && regCat(x.r).cat === 'bolo') ? 'Bolos IV' : 'Dosis'], ['perf', 'Perfusiones']].map(([m, l]) =>
    el('button', { type: 'button', class: `dc-mode ${doseMode === m ? 'on' : ''}`, 'aria-pressed': String(doseMode === m), 'data-calc': `mode:${m}` }, l)) : []));
  if (doseMode === 'perf') {
    box.querySelector('.dc-wcard').classList.toggle('hidden', !anyKg);
    box.querySelector('.dc-steps-box').replaceChildren(); box.querySelector('.dc-out').replaceChildren(); box.querySelector('.dc-extra').replaceChildren();
    const inp0 = box.querySelector('.dc-weight input');
    if (document.activeElement !== inp0) inp0.value = kg ? kgFmt(kg) : '';
    renderPerf(d, perfs);
    return;
  }
  box.querySelector('.dc-perf').replaceChildren();
  box.querySelector('.dc-wcard').classList.toggle('hidden', !anyKg);
  const inp = box.querySelector('.dc-weight input');
  if (document.activeElement !== inp) inp.value = kg ? kgFmt(kg) : '';
  const cur = list.find((x) => x.key === calcSel.key) || list[0];
  if (calcSel.key !== cur.key) calcSel = { key: cur.key };
  const { r } = cur;
  const st = resolveCalc(d, cur, calcSel);
  const c = st.c;
  const set = (k, v) => { dropCalcFocus(); calcSel[k] = v; if (k === 'pres') { delete calcSel.conc; delete calcSel.concU; } refreshCalc(d); };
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
  // v1.44.0: como en la ficha: 1 Indicación (agrupada) → 2 Vía/tipo → 3 Dosis → 4 Frecuencia → 5 Presentación
  const groups = [];
  for (const y of list) {
    const k = indKey(y.r.indication);
    let g = groups.find((x) => x.k === k);
    if (!g) { g = { k, title: str(y.r.indication).trim() || y.label, items: [] }; groups.push(g); }
    g.items.push(y);
  }
  const curG = groups.find((g) => g.items.includes(cur));
  // v2.120.0: la etiqueta de vía es siempre solo la vía (VO, Bolo IV, IM, Rectal…), igual en todas las indicaciones;
  // el detalle («NAC», «< 2 años») va aparte, en gris, y la fuente (ficha técnica / Guía de Aragón) en el paso «Dosis»
  const viaTag = (y) => calcViaTag(d, y.r, y.c);
  const viaSub = (y) => [str(y.r.note).trim(), calcListOf(y.r).length > 1 ? (y.label.split(' · ').slice(1).join(' · ')) : ''].filter(Boolean).join(' · ');
  const viaOf = (y) => viaTag(y).t;
  // 1 · Indicación (v1.53.0: con una sola vía, la vía va aquí con su color y no hay paso «Vía»)
  const oneVia = curG.items.length === 1;
  const viaPill = (y) => { const tg = viaTag(y); return el('span', { class: `reg-rt rt-${tg.k}`, title: tg.n }, tg.t); };
  rows.push(stepRow(++n, 'Indicación', groups.length > 1 ? '' : curG.title,
    groups.length > 1 ? choose(groups.map((g) => ({ v: g.k, label: g.title, on: g === curG })), (k) => {
      const g = groups.find((x) => x.k === k);
      const same = g.items.find((y) => viaLabel(y.r) === viaLabel(cur.r)) || g.items[0];
      calcSel = { key: same.key }; refreshCalc(d);
    }, 'Indicación') : null));
  // 2 · Vía / tipo (las pautas de esa indicación)
  if (oneVia) rows[rows.length - 1].querySelector('.dc-sh').append(viaPill(cur)); // v2.123.0: junto a la indicación, solo la vía
  // v2.90.0: editar la pauta que se está calculando sin salir de la calculadora
  rows[rows.length - 1].querySelector('.dc-sh').append(el('button', { class: 'chip sm dc-addind', type: 'button', 'data-add': 'regs', title: 'Añadir una indicación tuya (dosis, frecuencia, máximos)', 'aria-label': 'Añadir una indicación tuya' }, icon('plus'), 'Añadir'));
  rows[rows.length - 1].querySelector('.dc-sh').append(el('button', { class: 'icon-btn sm dc-edit', type: 'button', 'data-ed': `reg:${r.id}`, title: 'Editar esta pauta (dosis, frecuencia, máximos…)', 'aria-label': 'Editar esta pauta' }, icon('pencil')));
  if (!oneVia) rows.push(stepRow(++n, 'Vía', '',
    choose(curG.items.map((y) => ({ v: y.key, label: viaOf(y), sub: [curG.items.filter((z) => viaOf(z) === viaOf(y)).length > 1 ? viaSub(y) : '', defDose(y.c) || (y.c.per === 'tramos' ? 'tramos' : '')].filter(Boolean).join(' · '), on: y.key === cur.key})), (k) => { calcSel = { key: k }; refreshCalc(d); }, 'Vía')));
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
    const outTxt = (v) => (v < lo - 1e-9 || v > hi + 1e-9 ? `fuera de ${r.src === 'aragon' ? 'la guía' : r.src === 'tpl' ? 'la pauta' : r.src ? 'la ficha' : 'tu pauta'} (${guideTxt})` : '');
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
    const tools = el('div', { class: 'dc-amt-row' }, el('span', { class: 'dc-amt-box' }, inp, el('span', { class: 'small' }, perU)), note);
    void isDef; const remember = null; // v2.120.0: «Recordar como mi pauta» va al final de los pasos
    const ctl = el('div', { class: 'dc-dose-ctl' },
      range ? choose([['min', 'Mín.'], ['usual', c.amount.usual ? (c.userDef ? 'Tuya' : 'Habitual') : 'Media'], ['max', 'Máx.']].map(([k, l]) => ({ v: k === 'usual' && !c.amount.usual ? 'mid' : k, label: l, sub: fmt(pickAmount(c, k === 'usual' && !c.amount.usual ? 'mid' : k)),
        on: st.level === k || (k === 'usual' && st.level === 'mid' && !c.amount.usual), title: `${fmt(pickAmount(c, k))} ${perU}` })), (k) => set('level', k), 'Dosis') : null,
      slider, tools,
      range ? null : el('div', { class: 'dc-guide small muted' }, `${r.src === 'aragon' ? 'Guía' : r.src ? 'Ficha' : 'Tuya'}: ${guideTxt}`), remember); // v2.90.0: con rango, los chips ya dicen mín · habitual · máx
    rows.push(stepRow(++n, 'Dosis', '', ctl)); // v1.53.0: el valor ya está en el campo (no se repite en el título)
  }
  // v2.118.0 → v2.120.0: de dónde sale la dosis (ficha técnica, Guía de Aragón —con su tabla— o tuya), en el paso «Dosis»
  rows[rows.length - 1].querySelector('.dc-sh').append(calcSrcPill(d, r));
  // 3 · Frecuencia (solo las permitidas; la habitual marcada; si la pauta no dice ninguna, se ofrecen todas sin marcar)
  const fo = freqOptions(c);
  // v1.53.0: la presentación es un paso más (después de la dosis), con nombre simple y su concentración
  const pr = presStep(d, st, (p) => set('pres', p), c.presPref, ++n, stepRow);
  if (pr) rows.push(pr); else n--;
  if (st.bolus) { if (calcSel.showConc || calcSel.conc > 0 || !(st.pres?.kind === 'liq' && st.pres.perMl > 0)) rows.push(concRow(d, cur, st, ++n, stepRow)); }
  else if (fo.length === 1) rows.push(stepRow(++n, 'Frecuencia', `cada ${fmt(fo[0])} h${c.per === 'kg/día' ? ` · ${fmt(24 / fo[0])} ${24 / fo[0] === 1 ? 'toma' : 'tomas'}/día` : ''}`, null, 'dc-fixed'));
  else if (fo.length) {
    // v2.119.0: siempre en botones (también «Otra»); la que dice la ficha marcada, pero sin elegir
    const tomas = (h) => `${fmt(24 / h)} ${24 / h === 1 ? 'toma' : 'tomas'}/día`;
    const val = st.freq ? `cada ${fmt(st.freq)} h · ${tomas(st.freq)}` : 'elige una';
    const other = !fo.includes(st.freq) && st.freq;
    const src = r.src === 'aragon' ? 'guía' : r.src ? 'ficha' : 'tuya';
    const chips = el('div', { class: 'dc-chips dc-freqs' }, ...fo.map((h) => el('button', {
      type: 'button', class: `chip toggle ${h === st.freq ? 'on' : ''} ${h === c.freq ? 'hab' : ''}`, 'aria-pressed': String(h === st.freq), onclick: () => set('freq', h)
    }, el('span', { class: 'dc-cl' }, `c/${fmt(h)} h`), el('small', {}, h === c.freq ? `según ${src}` : tomas(h)))));
    const oin = el('input', { type: 'text', inputmode: 'decimal', class: 'dc-ofreq', placeholder: 'h', 'aria-label': 'Otra frecuencia en horas', value: other ? fmt(st.freq) : '' });
    const apply = () => { const h = parseNum(oin.value); if (h > 0 && h <= 168) set('freq', h); else if (!oin.value.trim() && other) set('freq', null); };
    oin.addEventListener('change', apply);
    oin.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); apply(); } });
    chips.append(el('label', { class: `chip dc-ochip ${other ? 'on' : ''}` }, el('span', { class: 'dc-cl' }, 'Otra: c/'), oin, el('span', { class: 'dc-cl' }, 'h')));
    rows.push(stepRow(++n, 'Frecuencia', val, chips, st.freq ? '' : 'need'));
  } else if (c.once) rows.push(stepRow(++n, 'Frecuencia', 'dosis única', null, 'dc-fixed'));
  else if (isRate(c)) rows.push(stepRow(++n, 'Frecuencia', 'perfusión continua', null, 'dc-fixed'));
  // v2.120.0: «Recordar como mi pauta» = la próxima vez esta indicación se abre con esta dosis, frecuencia y presentación
  if (c.per !== 'tramos') rows.push(myPlanRow(d, cur, st, c, perU));
  box.querySelector('.dc-pres-box').replaceChildren();
  box.querySelector('.dc-steps-box').replaceChildren(...rows);
  renderOut(d, cur);
}
/** v2.121.0: presentaciones que usa la Guía de Aragón en la ficha (presentación preferida de sus pautas), sin tildes */
function guidePres(d) {
  if (!isPed(d)) return new Set();
  return new Set((d?.regimens || []).filter((r) => r?.src === 'aragon' || r?.calc?.presPref && d.guideUpdate)
    .flatMap((r) => [r.calc?.presPref, r.src === 'aragon' ? r.pres : '']).filter(Boolean).map((p) => norm(p)));
}
/**
 * v2.121.0: paso «Presentación» por vía y por tipo, como en la ficha: 1.ª fila la vía (Oral · Rectal · Inyect.…),
 * 2.ª el tipo (Gotas · Jarabe/sol. · Comp. · Sup.…) y debajo solo las presentaciones de ese tipo. Cada fila sale
 * solo si hay más de una opción. Tocar una vía o un tipo elige la mejor presentación de ahí (la de la guía primero).
 * En pediatría, lo de la Guía de Aragón va marcado «Guía». Debajo, la marca y la concentración.
 */
function presStep(d, st, onPick, pref, n, stepRow) {
  const opts = st.opts, pres = st.pres;
  if (!opts.length) return null;
  const lab = (o) => presLabel(o.p, d.name, presBrandsOf(d, o.p)).main;
  const gs = guidePres(d);
  const isG = (o) => gs.has(norm(o.p)) || (pref && norm(o.p) === norm(pref));
  const guideTxt = gs.size ? 'Guía' : 'preferida';
  // vía y tipo de cada opción (en el orden de la calculadora: la mejor primero)
  const info = opts.map((o) => {
    const g = presGroupView(presGroup(d, o.p));
    const f = presSubgroups([o.p], d)[0]?.label || 'Otras';
    return { o, g, f };
  });
  const cur = info.find((x) => x.o === pres) || info[0];
  const uniq = (xs) => [...new Set(xs)];
  const vias = uniq(info.map((x) => x.g)).sort((a, b) => PRES_GROUPS.indexOf(a) - PRES_GROUPS.indexOf(b));
  const inVia = info.filter((x) => x.g === cur.g);
  const forms = uniq(inVia.map((x) => x.f)).sort((a, b) => (a === 'Otras') - (b === 'Otras') || FORM_LABELS.indexOf(a) - FORM_LABELS.indexOf(b));
  const inForm = inVia.filter((x) => x.f === cur.f);
  const best = (xs) => (xs.find((x) => isG(x.o)) || xs[0]).o.p;
  const segRow = (label, items, on, pick) => el('div', { class: 'dc-pseg', role: 'group', 'aria-label': label },
    ...items.map((it) => {
      const xs = it.xs, hasG = xs.some((x) => isG(x.o));
      return el('button', { type: 'button', class: `chip toggle ${it.k === on ? 'on' : ''} ${hasG ? 'hab' : ''}`, 'aria-pressed': String(it.k === on), onclick: () => pick(xs) },
        el('span', { class: 'dc-cl' }, it.t), el('small', { class: 'dc-pn' }, String(xs.length)), hasG && gs.size ? el('small', { class: 'dc-pg' }, 'Guía') : null);
    }));
  const rows = [];
  if (vias.length > 1) rows.push(segRow('Vía', vias.map((g) => ({ k: g, t: routeShort(g), xs: info.filter((x) => x.g === g) })), cur.g, (xs) => onPick(best(xs))));
  if (forms.length > 1) rows.push(segRow('Tipo', forms.map((f) => ({ k: f, t: formShort(f), xs: inVia.filter((x) => x.f === f) })), cur.f, (xs) => onPick(best(xs))));
  if (inForm.length > 1) rows.push(el('div', { class: 'dc-chips dc-plist' }, ...inForm.map(({ o }) => el('button', {
    type: 'button', class: `chip toggle ${o === pres ? 'on' : ''} ${isG(o) ? 'hab' : ''}`, 'aria-pressed': String(o === pres), title: o.p, onclick: () => onPick(o.p)
  }, el('span', { class: 'dc-cl' }, lab(o)), isG(o) ? el('small', {}, guideTxt) : null))));
  const brands = pres ? presBrandsOf(d, pres.p) : [];
  const l = pres ? presLabel(pres.p, d.name, brands) : null;
  const conc = pres?.kind === 'liq' && pres.perMl > 0 ? (l?.sub || `${fmt(pres.perMl)} ${showUnit(pres.unit)}/mL`) : '';
  const txt = [brands.slice(0, 3).join(', '), conc].filter(Boolean).join(' · ');
  const other = st.bolus && conc && !calcSel.showConc && !(calcSel.conc > 0)
    ? el('button', { class: 'linkbtn small', type: 'button', onclick: () => { calcSel.showConc = true; refreshCalc(d); } }, 'Otra concentración') : null;
  const sum = pres ? `${vias.length > 1 ? `${routeShort(cur.g)} · ` : ''}${lab(pres)}${isG(pres) && gs.size ? ' · Guía' : ''}` : '';
  return stepRow(n, 'Presentación', opts.length === 1 ? lab(opts[0]) : sum,
    el('div', { class: 'dc-dose-ctl dc-pres-ctl' }, ...rows, txt || other ? el('div', { class: 'dc-guide small muted' }, txt, txt && other ? ' · ' : '', other) : null),
    opts.length === 1 ? 'dc-fixed' : '');
}
const CONC_UNITS = ['g', 'mg', 'mcg', 'UI', 'mEq'];
/**
 * v1.46.0: «Unidades de fármaco por mL» del bolo (como el Chuletario): la de la presentación elegida, editable;
 * con ella sale el volumen del bolo. Sin concentración conocida, campo vacío y se pide.
 */
function concRow(d, cur, st, n, stepRow) {
  const pres = st.pres?.kind === 'liq' ? st.pres : null;
  const v0 = calcSel.conc > 0 ? calcSel.conc : pres?.perMl || '';
  const u0 = calcSel.concU || pres?.unit || st.c.unit;
  const inp = el('input', { type: 'text', inputmode: 'decimal', class: 'dc-amt dc-conc', value: v0 ? fmt(v0) : '', placeholder: 'p. ej. 5', maxlength: 8, autocomplete: 'off', 'aria-label': 'Concentración por mL' });
  const units = [...new Set([...CONC_UNITS, u0])];
  const sel = el('select', { class: 'dc-select dc-conc-u', 'aria-label': 'Unidad de la concentración' }, ...units.map((u) => el('option', { value: u }, `${showUnit(u)}/mL`)));
  sel.value = u0;
  const apply = () => { const v = parseNum(inp.value); if (v > 0) { calcSel.conc = v; calcSel.concU = sel.value; } else { delete calcSel.conc; delete calcSel.concU; } renderOut(d, cur); };
  inp.addEventListener('input', apply);
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') inp.blur(); });
  sel.addEventListener('change', () => { apply(); refreshCalc(d); });
  const own = calcSel.conc > 0 && !(pres && Math.abs(calcSel.conc - pres.perMl) < 1e-9 && (calcSel.concU || pres.unit) === pres.unit);
  return stepRow(n, 'Concentración', v0 ? `${fmt(v0)} ${showUnit(u0)}/mL` : 'escríbela',
    el('div', { class: 'dc-dose-ctl' },
      el('div', { class: 'dc-amt-row' }, el('span', { class: 'dc-amt-box' }, inp, sel),
        (own || calcSel.showConc) && pres ? el('button', { class: 'btn sm', type: 'button', title: 'Volver a la de la presentación', onclick: () => { delete calcSel.conc; delete calcSel.concU; delete calcSel.showConc; refreshCalc(d); } }, '↺ Presentación') : null),
      el('div', { class: 'dc-guide small muted' }, pres && !own ? `De ${pres.p}` : own ? 'Escrita a mano' : 'Esta presentación no dice los mL: escribe cuánto fármaco hay en 1 mL para saber el volumen.')),
    v0 ? '' : 'need');
}
/**
 * v1.46.0: «Presentaciones por completar»: fichas (adulto y pediátrico) con inyectables sin volumen o con un texto que no
 * se entiende. Tocar una ficha la abre; se completan con el lápiz de Presentaciones (Cantidad y Volumen). Nada se inventa.
 */
export async function openPresAudit() {
  const items = liveDrugs('all').filter((d) => !d.trashed).map((d) => ({ d, iss: presIssues(d.presentations || []) })).filter((x) => x.iss.length)
    .sort((a, b) => (profOf(a.d) === profOf(b.d) ? byName(a.d, b.d) : profOf(a.d) === 'ped' ? 1 : -1));
  if (!items.length) { toast('Todas las ampollas y viales tienen su volumen ✓', 'ok'); return; }
  let close = null;
  const rows = items.map(({ d, iss }) => el('button', { type: 'button', class: 'pa-row', onclick: () => { close?.(); openDrug(d.id, { push: true }); } },
    el('span', { class: 'pa-name' }, el('b', {}, d.name), profOf(d) === 'ped' ? el('span', { class: 'muted small' }, ' · pediátrico') : null),
    ...iss.map((x) => el('span', { class: `pa-iss small ${x.why}` }, el('span', {}, x.p), el('em', {}, ` — ${ISSUE_TXT[x.why]}`)))));
  const n = (w) => items.reduce((a, x) => a + x.iss.filter((i) => i.why === w).length, 0);
  await modal({
    title: 'Presentaciones por completar',
    cls: 'presaudit-modal',
    onOpen: (b, c) => { close = c; },
    body: [
      el('p', {}, `${items.length} ficha(s): ${n('novol')} sin volumen, ${n('nocont')} sin el volumen del envase y ${n('unknown')} que no se entienden.`),
      fillPending() ? el('div', { class: 'pa-fill' },
        el('button', { class: 'btn primary', type: 'button', onclick: async () => { close?.(); if (await runFill((id) => refreshDrug(id))) setTimeout(() => openPresAudit(), 600); } }, icon('check'), ` Completar ${fillPending()} ficha(s) con datos de CIMA`),
        el('span', { class: 'muted small' }, 'Volumen de la ficha técnica (AEMPS). Verás la lista antes de aplicar.')) : null,
      el('p', { class: 'muted small' }, 'Lo que quede no tiene un volumen fijo en CIMA (varios envases, o la ficha no lo dice): complétalo a mano si lo sabes. Abre la ficha → lápiz de «Presentaciones» → flecha → Cantidad y Volumen.'),
      el('div', { class: 'pa-list' }, ...rows)],
    actions: [{ label: 'Cerrar', value: 'ok' }]
  });
}
const calcIdx = (key) => (String(key).includes('~') ? Number(String(key).split('~')[1]) : 0);
/** v1.39.7: guarda (o quita, con null) tu dosis predeterminada de una indicación: r.calcDef[nº de cálculo];
 *  v2.120.0: con pick = { f, p } también la frecuencia y la presentación (r.calcPick[nº]) = «mi pauta» */
function saveDoseDefault(cur, v, pick = null) {
  const d = store.drugs.get(curId);
  if (!d) return;
  const i = calcIdx(cur.key);
  const regs = (d.regimens || []).map((r) => {
    if (r.id !== cur.r.id) return r;
    const def = { ...(r.calcDef || {}) };
    if (v > 0) def[i] = Math.round(v * 1000) / 1000; else delete def[i];
    const pk = { ...(r.calcPick || {}) };
    if (v > 0 && pick && (pick.f || pick.p)) pk[i] = { ...(pick.f ? { f: pick.f } : {}), ...(pick.p ? { p: pick.p } : {}) }; else delete pk[i];
    const out = { ...r, calcDef: def, calcPick: pk };
    if (!Object.keys(def).length) delete out.calcDef;
    if (!Object.keys(pk).length) delete out.calcPick;
    return out;
  });
  if (v > 0) { delete calcSel.freq; delete calcSel.pres; }
  calcSel.level = v > 0 ? 'usual' : undefined;
  if (calcSel.level === undefined) delete calcSel.level;
  saveFields(d.id, { regimens: regs }, v > 0 ? 'Tu pauta recordada ✓' : 'Olvidada: vuelve la de la ficha ✓');
}
/** v2.120.0: fila «Recordar como mi pauta»: dosis + frecuencia + presentación de esta indicación */
function myPlanRow(d, cur, st, c, perU) {
  const r = cur.r, i = calcIdx(cur.key);
  const now = pickAmount(c, st.level);
  const pk = r.calcPick?.[i] || null;
  const lab = (p) => (p ? presLabel(p, d.name, presBrandsOf(d, p)).main : '');
  const txt = (v, f, p) => [`${fmt(v)} ${perU}`, f ? `c/${fmt(f)} h` : '', lab(p)].filter(Boolean).join(' · ');
  const saved = c.userDef ? txt(c.amount.usual, pk?.f, pk?.p) : '';
  const same = !!(c.userDef && Math.abs(now - c.amount.usual) < 1e-9 && (pk?.f || null) === (st.freq || null) && (pk?.p || null) === (st.pres?.p || null));
  return el('div', { class: 'dc-step dc-mine' }, rememberRow({ saved, same, what: 'como mi pauta',
    onSave: () => saveDoseDefault(cur, now, { f: st.freq || null, p: st.pres?.p || null }), onForget: () => saveDoseDefault(cur, null) }));
}
/** v1.52.0: «Recordar …» sencillo: sin guardar → botón; guardado y es lo que hay → «✓ Se abrirá con … · Olvidar»;
 *  guardado pero distinto → botón + «Recordada: … · Olvidar» */
function rememberRow({ saved, same, what, onSave, onForget }) {
  const forget = el('button', { class: 'linkbtn', type: 'button', onclick: onForget }, 'Olvidar');
  if (same) return el('div', { class: 'dc-remember on' }, icon('check'), el('span', {}, `La próxima vez se abrirá con ${what === 'esta dilución' ? 'esta dilución' : saved}`), forget);
  return el('div', { class: 'dc-remember' },
    el('button', { class: 'btn sm', type: 'button', onclick: onSave }, icon('pin'), ` Recordar ${what}`),
    saved ? el('span', { class: 'small muted' }, `Recordada: ${saved} · `, forget) : el('span', { class: 'small muted' }, 'para la próxima vez'));
}
/**
 * v2.90.0: un solo resultado, siempre a la vista (fijo abajo mientras se eligen los pasos): «Administrar 1,5 mL · IV lenta»,
 * debajo lo que equivale (mg, ampollas, total al día…), Copiar, los avisos y el cálculo paso a paso (sin plegar).
 * Tablas por peso y «leído del texto» van aparte, encima.
 */
function resultCard({ big, when = '', sub = '', line = '', warns = [], steps = [], cls = '', label = 'Administrar', extra = null }) {
  return el('div', { class: `dc-res ${cls}`, role: 'status', 'aria-live': 'polite' },
    el('div', { class: 'dc-res-top' },
      el('div', { class: 'dc-res-main' },
        el('span', { class: 'dc-res-l' }, icon('syringe'), label),
        el('div', { class: 'dc-res-v' }, el('span', { class: 'dc-big' }, big), when ? el('span', { class: 'dc-when' }, when) : null),
        sub ? el('div', { class: 'dc-res-sub' }, sub) : null),
      line ? el('button', { class: 'reg-copy big dc-copy', type: 'button', title: `Copiar: ${line}`, 'aria-label': `Copiar: ${line}`, onclick: (e) => copyLine(line, e.currentTarget) }, icon('copy'), el('span', {}, 'Copiar')) : null),
    extra,
    ...warns,
    steps.length ? el('ol', { class: 'dc-calc' }, ...steps.map((t) => el('li', { class: /^(≈|Sin dosis|Con jeringa)/.test(t) ? 'aux' : '' }, t))) : null,
    el('div', { class: 'dc-check' }, icon('triangle-alert'), ' Comprueba la dosis calculada'));
}
const mL = (t) => String(t).replace(/\bml\b/g, 'mL');
function renderOut(d, cur) {
  const box = $('#drug-calc .dc-out');
  if (!box) return;
  const extra = $('#drug-calc .dc-extra');
  const { r } = cur;
  const { x, pres: pr, bolus, c, conc } = resolveCalc(d, cur, calcSel);
  const u = x?.unit || c.unit;
  const tabs = tablesOf(d).filter((t) => t.regId === r.id);
  extra?.replaceChildren(...[
    tabs.length ? el('div', { class: 'dc-tabs' }, ...tabs.map((t) => el('button', { class: 'chip', type: 'button', onclick: () => ctx.openImage(t.fileId, t.title) }, icon('table'), ` ${t.title || 'Tabla por peso'}`))) : null,
    c.auto ? el('div', { class: 'dc-auto muted small' }, icon('pencil'), ' Leído del texto de la dosis: revísalo con el lápiz de «Indicación».') : null].filter(Boolean));
  if (!x || x.noBracket) {
    box.replaceChildren(el('div', { class: 'dc-res empty' }, x?.noBracket ? `${fmt(kg)} kg no está en ningún tramo de la ficha.` : 'Escribe el peso y sale la dosis.'));
    return;
  }
  if (bolus) { box.replaceChildren(bolusOut(d, r, c, x, conc, pr)); return; }
  const rate = isRate({ per: x.per });
  const capped = x.cappedDose || x.cappedDay;
  const dur = str(c.duration || r.duration).trim();
  const route = routeOf(r, c);
  const steps = x.steps.map(mL);
  const warns = [];
  const subs = [];
  let big, when;
  if (x.needFreq) {
    big = `${fmt(x.perDay)} ${u}/día`;
    when = '⚠ Elige la frecuencia';
    subs.push(dur ? `durante ${dur}` : '', route);
  } else {
    const hu = x.per === 'kg/h' ? '/h' : x.per === 'kg/min' ? '/min' : '';
    big = x.drops ? `${x.drops} gotas` : x.vol != null ? `${fmt(x.volR)} mL${rate ? '/h' : ''}` : x.units?.ok ? unitsLong(x.units) : `${fmt(x.perDose)} ${u}${hu}`;
    when = [rate ? 'en perfusión' : x.freq ? `cada ${fmt(x.freq)} h` : c.once ? 'dosis única' : x.pickFreq ? '⚠ Elige la frecuencia' : '', route].filter(Boolean).join(' · ');
    // lo que equivale (sin repetir lo de arriba)
    if (x.drops && norm(u) === 'gotas') subs.push([x.dropMl ? `${fmt(x.dropMl)} mL` : '', x.dropMg ? `${fmt(x.dropMg)} ${x.dropUnit}` : ''].filter(Boolean).join(' = '));
    else if (rate) subs.push(`${fmt(x.perDose)} ${u}${hu}${x.per === 'kg/min' ? ` = ${fmt(x.perHour)} ${u}/h` : ''}`);
    else if (x.drops) subs.push(`${fmt(x.given)} ${u}/toma (${fmt(x.dropMl)} mL)`);
    else if (x.vol != null || x.units?.ok) subs.push(`${fmt(x.given)} ${u}/toma`);
    if (x.perDay != null && !rate && !(x.drops && norm(u) === 'gotas') && x.freq) subs.push(`${fmt(x.drops && norm(u) !== 'gotas' ? x.given * (x.nDoses || 1) : x.perDay)} ${u}/día`);
    if (dur) subs.push(`durante ${dur}`);
    const eqp = pr ? presEquiv(pr.p) : null;
    if (x.vol != null && !rate && eqp?.container && eqp.ml > 0) { const na = Math.round(x.volR / eqp.ml * 100) / 100; subs.push(`= ${fmt(na)} ${plural(eqp.container, na)}`); }
  }
  // redondeos para poder medirla: dentro del cálculo
  if (x.vol != null && !rate && !x.drops) {
    const d1 = x.vol ? Math.round(((x.volR - x.vol) / x.vol) * 1000) / 10 : 0;
    if (Math.abs(d1) >= 0.5) steps.push(`≈ redondeado a ${fmt(x.volR)} mL (exacto ${fmt(Math.round(x.vol * 1000) / 1000)} mL, ${d1 > 0 ? '+' : ''}${fmt(d1)} %)`);
    if (x.volHalf != null) steps.push(`Con jeringa de 0,5 mL: ${fmt(x.volHalf)} mL (${x.volDiff > 0 ? '+' : ''}${fmt(x.volDiff)} %)`);
  }
  if (x.units?.ok && Math.abs(x.units.diff) >= 0.5) steps.push(`≈ ${unitsLong(x.units)} = ${fmt(x.given)} ${u} (calculado ${fmt(x.perDose)} ${u}, ${x.units.diff > 0 ? '+' : ''}${fmt(x.units.diff)} %)`);
  if (x.units && !x.units.ok) warns.push(el('div', { class: 'dc-warn' }, icon('triangle-alert'), ` No cuadra con ${x.units.form === 'comp' ? `comprimidos${x.units.half ? ' ni medios' : ''}` : x.units.form} de ${x.conc}: serían ${fmt(x.units.exact)} → mejor otra presentación`));
  if (capped) warns.push(el('div', { class: 'dc-cap' }, icon('triangle-alert'), x.cappedDay && !x.cappedDose && x.needFreq
    ? ` Limitado a la dosis máxima al día (sin tope: ${fmt(x.perDayRaw)} ${u}/día)`
    : ` Limitado a la dosis máxima (sin tope: ${fmt(x.perDoseRaw)} ${u} por ${rate ? (x.per === 'kg/h' ? 'hora' : 'minuto') : 'toma'})`));
  if (x.noMax) steps.push(`Sin dosis máxima en la ficha${tablesOf(d).length ? ': mira la tabla por peso' : ''}`);
  box.replaceChildren(resultCard({
    big, when, sub: subs.filter(Boolean).join(' · '), warns, steps,
    line: x.needFreq || x.pickFreq ? '' : calcLine(d.name, r, c, x, kg),
    label: x.needFreq ? 'Total al día' : x.pickFreq ? 'Por toma' : 'Administrar',
    cls: `${capped ? 'capped' : ''} ${x.needFreq || x.pickFreq ? 'need' : ''}` }));
}
/** v1.46.0 → v2.90.0: bolo: el volumen es lo grande; la dosis y las ampollas debajo */
function bolusOut(d, r, c, x, conc, pr) {
  const u = showUnit(x.unit);
  const capped = x.cappedDose;
  const route = routeOf(r, c);
  const eqp = conc && pr && conc.p === pr.p ? presEquiv(pr.p) : null;
  const amps = x.vol != null && eqp?.container && eqp.ml > 0 ? Math.round(x.volR / eqp.ml * 100) / 100 : null;
  const steps = x.steps.map(mL);
  const warns = [];
  if (x.vol != null) {
    const d1 = x.vol ? Math.round(((x.volR - x.vol) / x.vol) * 1000) / 10 : 0;
    if (Math.abs(d1) >= 0.5) steps.push(`≈ redondeado a ${fmt(x.volR)} mL (exacto ${fmt(Math.round(x.vol * 1000) / 1000)} mL)`);
  } else warns.push(el('div', { class: 'dc-warn soft' }, icon('info'), ' Escribe la concentración (unidades por mL) para saber el volumen.'));
  if (capped) warns.push(el('div', { class: 'dc-cap' }, icon('triangle-alert'), ` Limitado a la dosis máxima (sin tope: ${fmt(x.perDoseRaw)} ${u})`));
  if (x.noMax) steps.push('Sin dosis máxima en la ficha');
  const vol = x.vol != null ? `${fmt(x.volR)} mL` : null;
  const extra = regCat(r).cat === 'bolo' ? dilutionBox(d, x, conc, eqp) : null;
  return resultCard({ extra,
    big: vol || `${fmt(x.perDose)} ${u}`, when: route,
    sub: [vol ? `${fmt(x.perDose)} ${u}` : '', amps != null ? `= ${fmt(amps)} ${plural(eqp.container, amps)}` : ''].filter(Boolean).join(' · '),
    line: vol ? calcLine(d.name, r, c, x, kg) : '', warns, steps, cls: capped ? 'capped' : '' });
}
/** v2.120.0: «Preparación más fácil» de un bolo IV pequeño: diluir la ampolla hasta una concentración redonda
 *  (adrenalina 1 mg en 1 mL + 9 mL de SSF = 10 mL a 0,1 mg/mL → 1,8 mL). Solo con la concentración de la presentación. */
const U_FACT = { g: 1e6, mg: 1e3, mcg: 1, 'µg': 1, ug: 1 };
function dilutionBox(d, x, conc, eqp) {
  if (!eqp?.container || !(eqp.ml > 0) || !conc || conc.own || x.vol == null || false) return null;
  const cu = conc.unit, xu = x.unit;
  const f = cu === xu ? 1 : U_FACT[cu] && U_FACT[xu] ? U_FACT[cu] / U_FACT[xu] : 0;
  if (!f) return null;
  const dz = easyDilution({ amount: conc.perMl * f * eqp.ml, ml: eqp.ml }, x.perDose);
  if (!dz) return null;
  const u = showUnit(xu), suero = diluentOf(d.fluids || []);
  const what = dz.whole ? `1 ${eqp.container} (${fmt(dz.takeAmt)} ${u} en ${fmt(eqp.ml)} mL)` : `${fmt(dz.take)} mL de la ${eqp.container} (${fmt(dz.takeAmt)} ${u})`;
  const prep = `${dz.whole ? '' : `${fmt(dz.take)} mL de la `}${dz.whole ? `1 ${eqp.container}` : eqp.container} + ${fmt(dz.add)} mL de ${suero} = ${fmt(dz.total)} mL`;
  return el('div', { class: 'dc-dil', title: `${what}. Sin diluir serían ${fmt(dz.raw)} mL. Comprueba en la ficha técnica (6.6) cómo se puede diluir.` },
    el('div', { class: 'dc-dil-t' }, el('span', { class: 'dc-dil-h' }, icon('syringe'), 'Más fácil:'), ` ${prep} → `, el('b', {}, `${fmt(dz.conc)} ${u}/mL`)),
    el('div', { class: 'dc-dil-g' }, 'Dar ', el('b', {}, `${fmt(dz.give)} mL`), ` de la dilución (cada mL = ${fmt(dz.conc)} ${u})`));
}
const plural = (w, n = 2) => (n === 1 ? w : /l$/.test(w) ? `${w}es` : `${w}s`);
const cap1 = (t) => (t ? t[0].toUpperCase() + t.slice(1) : t);
/**
 * v1.45.0: presentación arriba de la pestaña Dosis, como el Chuletario: «Para Dormicum®: Ampollas con 15 mg en 3 ml (5 mg/ml)»
 * y debajo sus equivalencias («1 ampolla = 3 ml = 15 mg · 1 ml = 5 mg»). opts = [{ p }]
 */
function presBox(box, d, opts, pres, onPick, pref = '') {
  if (!box) return;
  if (!opts.length) { box.replaceChildren(); return; }
  // v1.53.0: nombre simple («15 mg/3 mL») y debajo marca y concentración; sin «1 ampolla = …»
  const lab = (o) => presLabel(o.p, d.name, presBrandsOf(d, o.p)).main;
  const brands = pres ? presBrandsOf(d, pres.p) : [];
  const l = pres ? presLabel(pres.p, d.name, brands) : null;
  const conc = pres?.kind === 'liq' && pres.perMl > 0 ? (l?.sub || `${fmt(pres.perMl)} ${showUnit(pres.unit)}/mL`) : '';
  let ctl = null;
  if (opts.length > 1) {
    if (opts.length <= 4) ctl = el('div', { class: 'dc-chips' }, ...opts.map((o) => el('button', {
      type: 'button', class: `chip toggle ${o.p === pres?.p ? 'on' : ''} ${pref && norm(o.p) === norm(pref) ? 'hab' : ''}`, 'aria-pressed': String(o.p === pres?.p), title: o.p, onclick: () => onPick(o.p)
    }, lab(o))));
    else {
      ctl = el('select', { class: 'dc-select', 'aria-label': 'Presentación' }, ...opts.map((o, i) => el('option', { value: String(i) }, lab(o))));
      ctl.value = String(Math.max(0, opts.findIndex((o) => o.p === pres?.p)));
      ctl.addEventListener('change', () => onPick(opts[Number(ctl.value)].p));
    }
  }
  const info = [brands.join(', '), conc].filter(Boolean).join(' · ');
  box.replaceChildren(el('div', { class: 'dc-pres' },
    el('div', { class: 'dc-pres-h' }, el('span', { class: 'dc-lbl' }, 'Presentación'), opts.length === 1 && pres ? el('span', { class: 'dc-val' }, lab(pres)) : null),
    ctl,
    info ? el('div', { class: 'dc-guide small muted' }, info) : null));
}

// ---------- Perfusiones (v1.45.0, como el Chuletario) ----------
// Cantidad de fármaco en la dilución (+ nº de ampollas) · volumen total · velocidad (campo + barra de 0 al máximo de la
// ficha + unidad) → ml/h, dosis pautada, concentración, necesidades, goteo, tiempo total y equivalencias.
/** v1.46.0: equivalencias fijas, como el Chuletario */
const PERF_EQ = ['1 mL = 20 gotas = 60 µgotas', '1 gota = 3 µgotas', 'mL/h = µgotas/min', 'mL/h = (gotas/min) × 3', '1 gota = 0,05 mL // 3 µgotas = 0,05 mL',
  '1 mg = 1.000 µg = 1.000.000 ng', '1 µg = 1.000 ng // 1 ng/kg/min = 0,001 µg/kg/min', '20 ng/kg/min = 0,02 µg/kg/min', '10.000 ng/mL = 10 µg/mL = 0,01 mg/mL'];
function renderPerf(d, perfs) {
  const box = $('#drug-calc .dc-perf');
  const cur = perfs.find((x) => x.r.id === perfSel.key) || perfs[0];
  if (perfSel.key !== cur.r.id) perfSel = { key: cur.r.id };
  const { r } = cur;
  const proto = cur.proto || null;
  const S = perfSel;
  if (proto) return renderProto(d, perfs, cur);
  const rate = cur.rate;
  let opts = presOptions(d.presentations || []).filter((o) => o.kind === 'liq');
  const byRoute = opts.filter((o) => routeFits(d, o, r, r.calc || {}));
  if (byRoute.length) opts = byRoute;
  opts = opts.map((o, i) => [o, i]).sort((a, b) => b[0].perMl - a[0].perMl || a[1] - b[1]).map(([o]) => o); // para diluir, primero la más concentrada
  const inf = d.infusion || {};
  const prefP = (opts.some((o) => o.p === S.want) ? S.want : '') || (opts.some((o) => o.p === S.pres) ? S.pres : '') || (opts.some((o) => o.p === inf.pres) ? inf.pres : '') || (opts.some((o) => o.p === r.pres) ? r.pres : '') || opts[0]?.p || '';
  const pres = opts.find((o) => o.p === prefP) || null;
  const eq = pres ? presEquiv(pres.p) : null;
  const savedHere = inf.pres && pres && inf.pres === pres.p;
  if (S.pres !== prefP) { // presentación nueva: valores de partida (lo guardado o 1 envase en 100 ml)
    S.pres = prefP;
    S.amountUnit = (savedHere && inf.amountUnit) || eq?.unit || rate.unit.split('/')[0];
    S.amount = savedHere && inf.amount > 0 ? inf.amount : eq?.amount || (eq?.perMl ? eq.perMl * 10 : 0) || '';
    S.vol = savedHere && inf.vol > 0 ? inf.vol : 100;
  }
  if (!S.rateUnit) { S.rateUnit = rate.unit; S.rate = rate.usual || rate.lo; }
  const unitsOk = rateUnitsFor(rate.unit);
  // la barra: de 0 al máximo de la ficha (en la unidad elegida)
  const conv = (v) => rateIn(v, rate.unit, S.rateUnit, kg) ?? (S.rateUnit === rate.unit ? v : null);
  const indRow = perfs.length > 1 ? el('div', { class: 'dc-step' },
    el('div', { class: 'dc-sh' }, el('span', { class: 'dc-lbl' }, 'Indicación')),
    el('div', { class: 'dc-chips' }, ...perfs.map((y) => el('button', {
      type: 'button', class: `chip toggle ${y === cur ? 'on' : ''}`, 'aria-pressed': String(y === cur), onclick: () => { perfSel = { key: y.r.id }; refreshCalc(d); }
    }, el('span', { class: 'dc-cl' }, [str(y.r.indication).trim() || 'Perfusión', y.r.note].filter(Boolean).join(' · ')), el('small', {}, `${fmt(y.rate.lo)}${y.rate.hi > y.rate.lo ? `–${fmt(y.rate.hi)}` : ''} ${rateLabel(y.rate.unit)}`))))) : null;
  // campos
  const num = (v, aria, cls = '') => el('input', { type: 'text', inputmode: 'decimal', class: `pf-num ${cls}`, value: v === '' || v == null ? '' : fmt(v), maxlength: 9, autocomplete: 'off', 'aria-label': aria });
  const amtIn = num(S.amount, 'Cantidad de fármaco en la dilución');
  const ampSel = eq?.amount > 0 ? el('select', { class: 'pf-sel', 'aria-label': `Número de ${plural(eq.container || 'envase')}` },
    el('option', { value: '' }, '—'), ...Array.from({ length: 10 }, (_, i) => el('option', { value: String(i + 1) }, `${i + 1} ${eq.container === 'ampolla' ? 'amp' : eq.container ? plural(eq.container, i + 1) : 'env.'}`))) : null;
  const syncAmp = () => { if (!ampSel) return; const n = S.amount / eq.amount; ampSel.value = Math.abs(n - Math.round(n)) < 1e-6 && n >= 1 && n <= 10 ? String(Math.round(n)) : ''; };
  syncAmp();
  const volIn = num(S.vol, 'Volumen total de la dilución en ml');
  const volSel = el('select', { class: 'pf-sel', 'aria-label': 'Volúmenes habituales' }, el('option', { value: '' }, 'mL'), ...DIL_VOLS.map((v) => el('option', { value: String(v) }, `${v} mL`)));
  volSel.value = DIL_VOLS.includes(S.vol) ? String(S.vol) : '';
  const rateIn0 = num(S.rate, 'Velocidad de perfusión');
  const hiU = conv(rate.hi), loU = conv(rate.lo);
  const step = (() => { const h = hiU || rate.hi; const raw = h / 80; const p = 10 ** Math.floor(Math.log10(raw)); return [1, 2, 2.5, 5, 10].map((k) => k * p).find((k) => k >= raw) || raw; })();
  const slider = hiU > 0 ? el('input', { type: 'range', class: 'dc-range pf-range', min: '0', max: String(hiU), step: String(step), value: String(Math.min(hiU, S.rate || 0)), 'aria-label': 'Velocidad de perfusión' }) : null;
  const unitSel = el('select', { class: 'pf-sel', 'aria-label': 'Unidad de la velocidad' }, ...unitsOk.map((u) => el('option', { value: u }, rateLabel(u))));
  unitSel.value = S.rateUnit;
  const hint = el('div', { class: 'pf-hint small muted' },
    hiU > 0 ? `Barra con rango orientativo, de 0 a ${fmt(hiU)} ${rateLabel(S.rateUnit)}. Puedes escribir cualquier valor.` : `Para pasar a ${rateLabel(S.rateUnit)} hace falta el peso.`,
    el('br'), `Ficha: ${fmt(rate.lo)}${rate.hi > rate.lo ? `–${fmt(rate.hi)}` : ''} ${rateLabel(rate.unit)}${loU != null && S.rateUnit !== rate.unit ? ` (= ${fmt(loU)}${rate.hi > rate.lo ? `–${fmt(hiU)}` : ''} ${rateLabel(S.rateUnit)})` : ''}`);
  const warn = el('div', { class: 'pf-warn small' });
  const out = el('div', { class: 'pf-out' });
  const field = (label, ...kids) => el('div', { class: 'pf-field' }, el('div', { class: 'pf-lbl' }, label), el('div', { class: 'pf-ctl' }, ...kids));
  const update = () => {
    const outR = loU != null && S.rate > 0 && (S.rate < loU * 0.999 || S.rate > hiU * 1.001);
    warn.textContent = outR ? `Fuera del rango de la ficha (${fmt(loU)}${hiU > loU ? `–${fmt(hiU)}` : ''} ${rateLabel(S.rateUnit)})` : '';
    warn.classList.toggle('hidden', !outR);
    const res = perfCalc({ amount: S.amount, amountUnit: S.amountUnit, vol: S.vol, rate: S.rate, rateUnit: S.rateUnit, kg });
    if (!res) { out.replaceChildren(el('div', { class: 'dc-res empty' }, 'Escribe la cantidad, el volumen y la velocidad.')); return; }
    if (res.needKg) { out.replaceChildren(el('div', { class: 'dc-res empty' }, 'Escribe el peso (la velocidad es por kg).')); return; }
    if (res.badUnit) { out.replaceChildren(el('div', { class: 'dc-res empty' }, `No se puede pasar de ${showUnit(S.amountUnit)} a ${rateLabel(S.rateUnit)}.`)); return; }
    const line = `${d.name} ${fmt(S.amount)} ${S.amountUnit} en ${fmt(S.vol)} ml: ${fmt(res.mlhR)} ml/h IV`;
    // v2.90.0: mismo resultado que en Dosis (fijo abajo) y el cálculo siempre a la vista
    out.replaceChildren(resultCard({
      big: `${fmt(res.mlhR)} mL/h`, when: 'IV · bomba', label: 'Programar',
      sub: `${fmt(S.rate)} ${rateLabel(S.rateUnit)}${/\/kg\//.test(S.rateUnit) && kg ? ` · ${kgFmt(kg)} kg` : ''}`,
      line,
      steps: [
        `Concentración: ${fmt(S.amount)} ${showUnit(S.amountUnit)} ÷ ${fmt(S.vol)} mL = ${fmt(Math.round(res.conc * 1000) / 1000)} ${rateLabel(res.concUnit).replace(/ml\b/, 'mL')}`,
        `Necesidades: ${fmt(Math.round(res.need * 100) / 100)} ${rateLabel(res.needUnit)} → ${fmt(res.mlhR)} mL/h`,
        `Goteo: ${fmt(res.gtt)} gotas/min · ${fmt(res.ugtt)} µgotas/min`,
        `Dura: ${fmtHours(res.hours) || '—'}`] }),
      el('details', { class: 'pf-eq' }, el('summary', {}, icon('list'), ' Equivalencias'), el('ul', { class: 'pf-eqref' }, ...PERF_EQ.map((t) => el('li', {}, t)))));
  };
  const setNum = (k, inp) => inp.addEventListener('input', () => { const v = parseNum(inp.value); S[k] = v > 0 || (k === 'rate' && v === 0) ? v : ''; if (k === 'amount') syncAmp(); if (k === 'vol') volSel.value = DIL_VOLS.includes(S.vol) ? String(S.vol) : ''; if (k === 'rate' && slider) slider.value = String(Math.min(hiU, S.rate || 0)); update(); });
  setNum('amount', amtIn); setNum('vol', volIn); setNum('rate', rateIn0);
  for (const i of [amtIn, volIn, rateIn0]) i.addEventListener('keydown', (e) => { if (e.key === 'Enter') i.blur(); });
  ampSel?.addEventListener('change', () => { if (ampSel.value) { S.amount = Number(ampSel.value) * eq.amount; amtIn.value = fmt(S.amount); update(); } });
  volSel.addEventListener('change', () => { if (volSel.value) { S.vol = Number(volSel.value); volIn.value = fmt(S.vol); update(); } });
  slider?.addEventListener('input', () => { S.rate = Number(slider.value); rateIn0.value = fmt(S.rate); update(); });
  unitSel.addEventListener('change', () => {
    const v = rateIn(S.rate || 0, S.rateUnit, unitSel.value, kg);
    S.rate = v != null ? Math.round(v * 1e4) / 1e4 : S.rate;
    S.rateUnit = unitSel.value;
    refreshCalc(d);
  });
  const isSaved = savedHere && inf.amount === S.amount && inf.vol === S.vol;
  box.replaceChildren(el('div', { class: 'pf' },
    indRow,
    field('Cantidad de fármaco en dilución', el('span', { class: 'pf-in' }, amtIn, el('span', { class: 'small' }, showUnit(S.amountUnit))), ampSel),
    field('Volumen total de dilución', el('span', { class: 'pf-in' }, volIn, el('span', { class: 'small' }, 'mL')), volSel),
    field('Velocidad de perfusión', el('span', { class: 'pf-in' }, rateIn0), unitSel),
    slider ? el('div', { class: 'pf-slider' }, slider) : null,
    hint, warn,
    rememberRow({
      saved: inf.amount > 0 && inf.vol > 0 ? `${fmt(inf.amount)} ${showUnit(inf.amountUnit || 'mg')} en ${fmt(inf.vol)} mL` : '', same: !!isSaved, what: 'esta dilución',
      onSave: () => { if (!pres || !(S.amount > 0) || !(S.vol > 0)) { toast('Falta la cantidad o el volumen', '', 2000); return; } saveFields(d.id, { infusion: { pres: pres.p, amount: S.amount, amountUnit: S.amountUnit, vol: S.vol } }, 'Dilución recordada ✓'); },
      onForget: () => { S.pres = ''; saveFields(d.id, { infusion: null }, 'Dilución olvidada ✓'); } }),
    out));
  presBox(box.closest('#drug-calc').querySelector('.dc-pres-box'), d, opts, pres, (p) => { S.want = p; refreshCalc(d); }, inf.pres || r.pres || '');
  update();
}
/** v2.124.0: diluciones estándar de perfusión (protocolo revisado con la ficha técnica): un toque = cargar la dilución,
 *  velocidad, resultado y tabla dosis × peso → mL/h; dosis de carga en perfusión corta; notas y fuente. */
function renderProto(d, perfs, cur) {
  const box = $('#drug-calc .dc-perf');
  const P = cur.proto, rate = cur.rate, S = perfSel;
  box.closest('#drug-calc').querySelector('.dc-pres-box')?.replaceChildren();
  // sin elegir: la primera en la que caben todas las cargas con este peso
  const fitsAll = (x) => (P.loads || []).every((l) => { const y = protoLoad(l, x, validKg(kg) ? kg : 0); return !y || y.needKg || y.fits; });
  const dil = P.dils.find((x) => x.id === S.dil) || P.dils.find(fitsAll) || P.dils[0];
  if (S.dil !== dil.id) { S.dil = dil.id; S.amount = dil.amount; S.amountUnit = dil.unit; S.vol = dil.vol; }
  if (rate && !S.rateUnit) { const st = P.rate.steps || []; S.rateUnit = rate.unit; S.rate = st.length ? st[Math.floor((st.length - 1) / 2)] : rate.lo; }
  const nf = (v) => { const r = Math.round(v * 100) / 100; return Math.abs(r) >= 1000 ? String(Math.round(r)).replace(/\B(?=(\d{3})+$)/g, '.') : fmt(r); };
  const dName = (x) => (/^sin diluir/i.test(x.label) ? x.label : `${nf(x.amount)} ${showUnit(x.unit)} en ${nf(x.vol > 100 ? Math.round(x.vol) : x.vol)} mL`);
  const u = (x) => rateLabel(x);
  const concTxt = (x) => { const c = dilConc(x); return c == null ? '' : `${fmt(Math.round(c * (c < 1 ? 1000 : 100)) / (c < 1 ? 1000 : 100))} ${showUnit(x.unit)}/mL`; };
  const indRow = perfs.length > 1 ? el('div', { class: 'dc-step' },
    el('div', { class: 'dc-sh' }, el('span', { class: 'dc-lbl' }, 'Pauta')),
    el('div', { class: 'dc-chips' }, ...perfs.map((y) => el('button', {
      type: 'button', class: `chip toggle ${y === cur ? 'on' : ''}`, 'aria-pressed': String(y === cur), onclick: () => { perfSel = { key: y.r.id }; refreshCalc(d); }
    }, el('span', { class: 'dc-cl' }, [str(y.r.indication).trim() || 'Perfusión', y.r.note].filter(Boolean).join(' · ')),
      y.rate ? el('small', {}, `${fmt(y.rate.lo)}${y.rate.hi > y.rate.lo ? `–${fmt(y.rate.hi)}` : ''} ${u(y.rate.unit)}`) : null)))) : null;
  // diluciones
  const dilRow = el('div', { class: 'dc-step pp-dils' },
    el('div', { class: 'dc-sh' }, el('span', { class: 'dc-lbl' }, 'Dilución')),
    el('div', { class: 'pp-dlist' }, ...P.dils.map((x) => el('button', {
      type: 'button', class: `pp-dil ${x === dil ? 'on' : ''}`, 'aria-pressed': String(x === dil),
      onclick: () => { dropCalcFocus(); S.dil = x.id; S.amount = x.amount; S.amountUnit = x.unit; S.vol = x.vol; refreshCalc(d); }
    }, el('span', { class: 'pp-dl' }, dName(x)),
      el('span', { class: 'pp-ds' }, [concTxt(x), x.pump === 'jeringa' ? 'bomba de jeringa' : 'bomba de perfusión'].filter(Boolean).join(' · ')),
      el('span', { class: `pp-src ${x.src}` }, SRC_NAME[x.src] || 'Protocolo')))),
    el('div', { class: 'pp-prep' }, icon('droplet'), el('span', {}, dil.prep || `${fmt(dil.amount)} ${showUnit(dil.unit)} en ${fmt(dil.vol)} mL`, el('b', {}, ` = ${fmt(dil.vol)} mL · ${concTxt(dil)}`))),
    dil.warn ? el('div', { class: 'pf-warn small' }, icon('triangle-alert'), ' ', dil.warn) : null);
  const out = el('div', { class: 'pf-out' });
  let rateBox = null, tbl = null;
  if (rate) {
    const inp = el('input', { type: 'text', inputmode: 'decimal', class: 'pf-num', value: S.rate === '' || S.rate == null ? '' : fmt(S.rate), maxlength: 9, autocomplete: 'off', 'aria-label': 'Velocidad de perfusión' });
    const hi = rate.hi;
    const step = (() => { const raw = hi / 80; const p = 10 ** Math.floor(Math.log10(raw)); return [1, 2, 2.5, 5, 10].map((k) => k * p).find((k) => k >= raw) || raw; })();
    const slider = el('input', { type: 'range', class: 'dc-range pf-range', min: '0', max: String(hi), step: String(step), value: String(Math.min(hi, S.rate || 0)), 'aria-label': 'Velocidad de perfusión' });
    const warn = el('div', { class: 'pf-warn small hidden' });
    const upd = () => {
      const outR = S.rate > 0 && (S.rate < rate.lo * 0.999 || S.rate > rate.hi * 1.001);
      const outF = !outR && offFt(P.rate, S.rate);
      warn.textContent = outR ? `Fuera del rango del protocolo (${fmt(rate.lo)}–${fmt(rate.hi)} ${u(rate.unit)})` : outF ? `Fuera de la ficha técnica (${fmt(P.rate.ft.lo)}–${fmt(P.rate.ft.hi)} ${u(rate.unit)}): dosis del protocolo` : '';
      warn.classList.toggle('hidden', !(outR || outF));
      const res = perfCalc({ amount: S.amount, amountUnit: S.amountUnit, vol: S.vol, rate: S.rate, rateUnit: rate.unit, kg });
      if (!res) { out.replaceChildren(el('div', { class: 'dc-res empty' }, 'Escribe la velocidad.')); return; }
      if (res.needKg) { out.replaceChildren(el('div', { class: 'dc-res empty' }, 'Escribe el peso (la velocidad es por kg).')); return; }
      const mlh = roundMlh(res.mlh);
      out.replaceChildren(resultCard({
        big: `${fmt(mlh)} mL/h`, when: 'IV · bomba', label: 'Programar',
        sub: `${fmt(S.rate)} ${u(rate.unit)}${/\/kg\//.test(rate.unit) && kg ? ` · ${kgFmt(kg)} kg` : ''} · ${dName(dil)}`,
        line: `${d.name} ${nf(S.amount)} ${S.amountUnit} en ${nf(Math.round(S.vol))} ml: ${fmt(mlh)} ml/h IV`,
        steps: [`Concentración: ${nf(S.amount)} ${showUnit(S.amountUnit)} ÷ ${nf(S.vol)} mL = ${concTxt(dil)}`,
          `Necesidades: ${fmt(Math.round(res.need * 100) / 100)} ${u(res.needUnit)} → ${fmt(mlh)} mL/h`,
          `Goteo: ${fmt(res.gtt)} gotas/min · ${fmt(res.ugtt)} µgotas/min`, `Dura: ${fmtHours(res.hours) || '—'}`] }));
      for (const c of tblBox.querySelectorAll('[data-rate]')) c.classList.toggle('on', Number(c.dataset.rate) === S.rate);
    };
    inp.addEventListener('input', () => { const v = parseNum(inp.value); S.rate = v >= 0 ? v : ''; slider.value = String(Math.min(hi, S.rate || 0)); upd(); });
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') inp.blur(); });
    slider.addEventListener('input', () => { S.rate = Number(slider.value); inp.value = fmt(S.rate); upd(); });
    rateBox = el('div', {},
      el('div', { class: 'pf-field' }, el('div', { class: 'pf-lbl' }, 'Velocidad de perfusión'), el('div', { class: 'pf-ctl' }, el('span', { class: 'pf-in' }, inp), el('span', { class: 'small' }, u(rate.unit)))),
      el('div', { class: 'pf-slider' }, slider),
      el('div', { class: 'pf-hint small muted' }, `Protocolo: ${fmt(rate.lo)}–${fmt(rate.hi)} ${u(rate.unit)}`,
        P.rate.ft ? ` · Ficha técnica: ${fmt(P.rate.ft.lo)}–${fmt(P.rate.ft.hi)}` : ' · La ficha técnica no da rango', P.rate.note ? el('br') : null, P.rate.note || null), warn);
    // tabla dosis × peso
    const tb = protoTable(P, dil, validKg(kg) ? kg : 0);
    const tblBox = el('div', { class: 'pp-tbl' });
    if (tb) {
      const head = el('tr', {}, el('th', {}, u(rate.unit)), ...tb.weights.map((w) => el('th', { class: w && w === tb.kg ? 'me' : '' }, tb.perKg ? `${kgFmt(w)} kg` : 'mL/h')));
      const rows = tb.rows.map((row) => el('tr', { class: `pp-r ${row.off ? 'off' : ''}`, title: row.off ? 'Fuera del rango de la ficha técnica' : null, 'data-rate': String(row.rate), onclick: () => { dropCalcFocus(); S.rate = row.rate; inp.value = fmt(S.rate); slider.value = String(Math.min(hi, S.rate)); upd(); } },
        el('th', {}, fmt(row.rate), row.off ? el('span', { class: 'pp-off' }, '*') : null), ...row.cells.map((v, i) => el('td', { class: tb.weights[i] && tb.weights[i] === tb.kg ? 'me' : '' }, v == null ? '—' : fmt(v)))));
      tblBox.append(el('div', { class: 'pp-th' }, icon('table'), el('b', {}, 'Tabla en mL/h'), el('span', { class: 'muted small' }, ` · ${dName(dil)}${tb.perKg ? ' · toca una fila' : ''}`)),
        el('div', { class: 'pp-scroll' }, el('table', {}, el('thead', {}, head), el('tbody', {}, ...rows))),
        tb.rows.some((r) => r.off) ? el('div', { class: 'small muted pp-offnote' }, '* Fuera del rango de la ficha técnica (dosis del protocolo)') : null);
    }
    tbl = tblBox;
    queueMicrotask(upd);
  }
  // cargas
  const loads = (P.loads || []).length ? el('div', { class: 'pp-loads' }, el('div', { class: 'pp-th' }, icon('hourglass'), el('b', {}, 'Dosis de carga / perfusión corta')),
    ...P.loads.map((l) => {
      const x = protoLoad(l, dil, validKg(kg) ? kg : 0);
      const det = !x ? '—' : x.needKg ? 'Escribe el peso' : [
        `${nf(x.dose)} ${showUnit(x.mass)}${x.capped ? ' (máx.)' : ''}`,
        `${nf(Math.round(x.ml * 10) / 10)} mL de la dilución`,
        x.min && x.min <= 3 ? `IV en ${fmt(x.min)} min` : x.mlh ? `${nf(roundMlh(x.mlh))} mL/h en ${fmtHours(x.min / 60)}` : ''].filter(Boolean).join(' · ');
      return el('div', { class: 'pp-load' }, el('div', { class: 'pp-ll' }, l.label),
        el('div', { class: `pp-lv ${x?.needKg ? 'muted' : ''}` }, det),
        x && !x.needKg && !x.fits ? el('div', { class: 'pf-warn small' }, `No cabe en esta dilución (${nf(dil.amount)} ${showUnit(dil.unit)}): elige otra o prepara más cantidad.`) : null);
    })) : null;
  const notes = (P.notes || []).length ? el('ul', { class: 'pp-notes' }, ...P.notes.map((n) => el('li', {}, n))) : null;
  box.replaceChildren(el('div', { class: 'pf pp' }, indRow, dilRow, rateBox, loads, out, tbl, notes,
    el('div', { class: 'pp-srcline muted small' }, icon('book-open'), ' Protocolo = libro de perfusiones (H. Juan Ramón Jiménez) · Ficha técnica = CIMA · Guías = práctica clínica habitual'),
    el('details', { class: 'pf-eq' }, el('summary', {}, icon('list'), ' Equivalencias'), el('ul', { class: 'pf-eqref' }, ...PERF_EQ.map((t) => el('li', {}, t))))));
}
/** «1 comp y medio» · «½ comp» · «2 cáps» */
function unitsLong(un) {
  const whole = Math.floor(un.n), half = un.n - whole >= 0.5;
  if (!half) return `${whole} ${un.form}`;
  return whole ? `${whole} ${un.form} y medio` : `½ ${un.form}`;
}
// ---------- v1.48.0: peso en pediatría: conocido · estimado (por edad) · aproximado (por tipo de paciente) ----------
export { PED_TYPES, kgByAge }; // v1.67.0: en drugped.js (sin DOM, con pruebas; también los usa Escalas)
export { BUILDS, kgByHeight }; // v1.66.0: en drugped.js (sin DOM, con pruebas)
function setKg(v, src, d) {
  kg = validKg(v) ? v : 0; kgAuto = false; kgSrc = kg ? src : ''; // v1.52.1: la opción sigue elegida (el peso queda bloqueado)
  const inp = $('#drug-calc .dc-weight input'); if (inp) inp.value = kg ? kgFmt(kg) : '';
  renderScopes();
  if (kg && isPed(d)) minimizeWeight(d); else refreshCalc(d);
}
function renderWeightPick(d, anyKg) {
  const card = $('#drug-calc .dc-wcard');
  if (!card) return;
  const box = card.querySelector('.dc-wpick'), head = card.querySelector('.wp-head');
  const w = card.querySelector('.dc-weight');
  const note = w?.querySelector('.w-share');
  const ped = isPed(d) && anyKg;
  if (note) note.textContent = kgAuto ? `predeterminado del adulto (${ADULT_KG} kg) · cámbialo si lo sabes` : kgSrc || (ped ? (kg ? 'peso conocido' : '') : 'para todas las fichas');
  w?.classList.toggle('auto', kgAuto);
  note?.classList.toggle('show', kgAuto || !!kgSrc || (ped && !!kg));
  card.classList.toggle('ped', ped);
  // v1.52.1: con Por talla / Por edad / Aproximado el peso no se escribe a mano (solo «Usar peso» o elegir tipo)
  const lock = ped && !!pedPick;
  w?.classList.toggle('locked', lock);
  const wi = w?.querySelector('input');
  if (wi) { wi.readOnly = lock; if (lock && document.activeElement === wi) wi.blur(); }
  for (const b of w?.querySelectorAll('.w-step') || []) b.disabled = lock;
  if (!ped) { head.replaceChildren(); box.replaceChildren(); delete box.dataset.mode; card.classList.remove('min'); return; }
  // v1.57.0: con el peso elegido, el recuadro se queda en una línea («Peso 17,25 kg · por talla … · Cambiar»)
  const min = wMin && validKg(kg);
  card.classList.toggle('min', min);
  let bar = card.querySelector('.wp-minbar');
  if (!bar) { bar = el('div', { class: 'wp-minbar' }); card.prepend(bar); }
  if (min) {
    bar.replaceChildren(
      el('span', { class: 'wp-mk' }, icon('check')),
      el('span', { class: 'wp-mt' }, el('b', {}, `Peso ${kgFmt(kg)} kg`), kgSrc ? el('small', {}, kgSrc) : null),
      el('button', { class: 'btn sm', type: 'button', 'aria-expanded': 'false', onclick: () => { wMin = false; renderWeightPick(d, anyKg); } }, icon('chevron-down'), ' Cambiar'));
    return;
  }
  bar.replaceChildren();
  // v1.49.0: un solo recuadro: título + selector de 3 opciones + peso + panel de la opción
  const mode = pedPick || 'known';
  const seg = (k, ic, t) => el('button', { type: 'button', class: `wp-seg ${mode === k ? 'on' : ''}`, 'aria-pressed': String(mode === k),
    onclick: () => { pedPick = k === 'known' ? '' : k; renderWeightPick(d, anyKg); if (k === 'known') w.querySelector('input')?.focus(); } },
    icon(ic), el('span', {}, t));
  head.replaceChildren(
    el('div', { class: 'wp-top' }, el('b', { class: 'wp-title' }, 'Peso del paciente'),
      validKg(kg) ? el('button', { class: 'btn sm wp-hide', type: 'button', 'aria-expanded': 'true', onclick: () => minimizeWeight(d) }, icon('chevron-up'), ' Minimizar') : null),
    el('div', { class: 'wp-segs', role: 'group', 'aria-label': 'Cómo obtener el peso' },
      seg('known', 'pencil', 'Conocido'), seg('height', 'arrow-up', 'Por talla'), seg('est', 'calculator', 'Por edad'), seg('approx', 'list', 'Aproximado')));
  if (box.dataset.mode === mode && mode !== 'approx') return;
  box.dataset.mode = mode;
  if (mode === 'approx') {
    box.replaceChildren(el('div', { class: 'wp-list' }, ...PED_TYPES.map(([n, r, v]) => el('button', {
      type: 'button', class: `wp-type ${kg === v && /aproximado/.test(kgSrc) ? 'on' : ''}`, onclick: () => setKg(v, `aproximado · ${n}`, d)
    }, el('span', { class: 'wp-tn' }, el('b', {}, n), el('small', {}, r)), el('span', { class: 'wp-kg' }, `${kgFmt(v)} kg`)))));
    return;
  }
  if (mode === 'height') {
    const cm = el('input', { type: 'text', inputmode: 'decimal', maxlength: 5, placeholder: '—', 'aria-label': 'Talla en cm', autocomplete: 'off' });
    let build = 'normal', v = 0;
    const res = el('span', { class: 'wp-res' });
    const use = el('button', { class: 'btn sm primary', type: 'button', disabled: '' }, 'Usar peso');
    const chips = BUILDS.map(([k, t]) => el('button', { type: 'button', class: `chip wp-build ${k === build ? 'on' : ''}`, 'data-b': k,
      onclick: () => { build = k; for (const c of chips) c.classList.toggle('on', c.dataset.b === k); upd(); } }, t));
    const upd = () => {
      const raw = cm.value.trim(), h = parseNum(raw);
      v = raw && /^\d{2,3}([.,]\d)?$/.test(raw) ? kgByHeight(h, build) : 0;
      res.textContent = v ? `≈ ${kgFmt(v)} kg` : raw ? 'De 55 a 139,9 cm' : 'Escribe la talla'; res.classList.toggle('ph', !v);
      if (v) use.removeAttribute('disabled'); else use.setAttribute('disabled', '');
    };
    cm.addEventListener('input', upd);
    cm.addEventListener('keydown', (e) => { if (e.key === 'Enter' && v) use.click(); });
    use.addEventListener('click', () => setKg(v, `estimado por talla · ${cm.value.trim()} cm, ${BUILDS.find((b) => b[0] === build)[1].toLowerCase()}`, d));
    box.replaceChildren(el('div', { class: 'wp-est' },
      el('div', { class: 'wp-in' }, el('label', {}, cm, el('span', {}, 'cm')), el('div', { class: 'wp-builds' }, ...chips)),
      el('div', { class: 'wp-out' }, res, use)));
    requestAnimationFrame(() => cm.focus());
    return;
  }
  if (mode === 'est') {
    const ya = el('input', { type: 'text', inputmode: 'numeric', maxlength: 2, placeholder: '—', 'aria-label': 'Años', autocomplete: 'off' });
    const mo = el('input', { type: 'text', inputmode: 'numeric', maxlength: 2, placeholder: '—', 'aria-label': 'Meses', autocomplete: 'off' });
    const res = el('span', { class: 'wp-res' });
    const use = el('button', { class: 'btn sm primary', type: 'button', disabled: '' }, 'Usar peso');
    let v = 0;
    const upd = () => {
      const y = parseNum(ya.value) || 0, m = parseNum(mo.value) || 0;
      v = (ya.value || mo.value) ? kgByAge(y, m) : 0;
      res.textContent = v ? `≈ ${kgFmt(v)} kg` : (ya.value || mo.value) ? 'De 0 a 14 años' : 'Escribe la edad'; res.classList.toggle('ph', !v);
      if (v) use.removeAttribute('disabled'); else use.setAttribute('disabled', '');
    };
    for (const i of [ya, mo]) { i.addEventListener('input', upd); i.addEventListener('keydown', (e) => { if (e.key === 'Enter' && v) use.click(); }); }
    use.addEventListener('click', () => { const y = parseNum(ya.value) || 0, m = parseNum(mo.value) || 0; setKg(v, `estimado por edad · ${y ? `${fmt(y)} a` : ''}${y && m ? ' ' : ''}${m ? `${fmt(m)} m` : ''}`, d); });
    box.replaceChildren(el('div', { class: 'wp-est' },
      el('div', { class: 'wp-in' }, el('label', {}, ya, el('span', {}, 'años')), el('label', {}, mo, el('span', {}, 'meses'))),
      el('div', { class: 'wp-out' }, res, use)));
    requestAnimationFrame(() => ya.focus());
    return;
  }
  box.replaceChildren();
}
function onWeight({ keep = false } = {}) {
  if (!keep) { const v = parseNum($('#drug-calc .dc-weight input').value); kg = validKg(v) ? v : 0; }
  kgAuto = false; kgSrc = ''; if (!kg) kgNoAuto = true;
  const d = store.drugs.get(curId);
  if (d && isRd()) { refreshCalc(d); renderScopes(); }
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

/** v2.55.0: en todas las fichas, las presentaciones iguales escritas distinto («1 g comp» y «1 g comprimidos») se juntan solas */
let dupMigrating = false;
// v2.87.0: erratas del nombre (plantilla y Guía de Aragón) → nombre oficial
const NAME_FIX = { lisdenxanfetamina: 'Lisdexanfetamina', isoniacida: 'Isoniazida' };
export async function migrateDupPres() {
  if (dupMigrating || !store.loaded.drugs || store.fromCache.drugs || !navigator.onLine) return;
  const todo = [];
  for (const d of store.drugs.values()) {
    const p = dedupePres(d); const q = dedupeBrands(p ? { ...d, ...p } : d);
    const nm = NAME_FIX[drugKey(d.name)]; // v2.87.0: nombre oficial (DCE / CIMA)
    if (p || q || nm) todo.push([d, { ...(p || {}), ...(q || {}), ...(nm ? { name: nm } : {}) }]);
  }
  if (!todo.length || budget().w < todo.length + 10) return;
  dupMigrating = true;
  try {
    let batch = writeBatch(db), n = 0;
    for (const [d, p] of todo) {
      batch.set(ref('drugs', d.id), p, { merge: true }); // sin updatedAt
      Object.assign(d, p);
      if (++n >= 400) { await commitBatch(batch); batch = writeBatch(db); n = 0; }
    }
    if (n) await commitBatch(batch);
    addQuota(todo.length, 0);
    if (curId && todo.some(([d]) => d.id === curId)) { renderPres(); applySections(); }
  } catch (e) { console.warn('migrateDupPres', e); } finally { dupMigrating = false; }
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

// ---------- Fármacos mencionados en notas y prerredactados (v1.58.0) ----------
/** Ajustes → «Detectar fármacos en notas» (drfolio.drugDetect = on|off, por defecto sí) */
export const drugDetectOn = () => { try { return localStorage.getItem('drfolio.drugDetect') !== 'off'; } catch { return true; } };
export function setDrugDetect(on) { try { localStorage.setItem('drfolio.drugDetect', on ? 'on' : 'off'); } catch { /* */ } }
// Índice de nombres (principio activo + marcas) precalculado: se rehace solo si cambian las fichas o el perfil
let nameIx = null, nameIxKey = '', ixVer = 0;
export function drugNameIndex() {
  if (!store.loaded.drugs) return null;
  const k = `${ixVer}|${drugProfile()}|${store.drugs.size}`;
  if (!nameIx || nameIxKey !== k) { nameIx = buildNameIndex([...store.drugs.values()], drugProfile()); nameIxKey = k; mentionCache.clear(); }
  return nameIx;
}
/** Índice para el editor: null si el ajuste está apagado */
export const detectIndex = () => (drugDetectOn() ? drugNameIndex() : null);
const mentionCache = new Map(); // `n:ID` | `s:ID` → { k, ids:Set }
function mentionIds(key, ver, text) {
  const c = mentionCache.get(key);
  if (c && c.k === ver) return c.ids;
  const ids = new Set(findDrugMentions(text || '', drugNameIndex()).map((m) => m.id));
  mentionCache.set(key, { k: ver, ids });
  return ids;
}

// ---------- Aparece en estas notas y prerredactados ----------
function renderBacklinks() {
  const id = curId;
  const auto = drugDetectOn() && !!drugNameIndex();
  const linked = (html) => typeof html === 'string' && html.includes(`data-drug="${id}"`);
  const notes = [];
  for (const n of liveNotes()) {
    const manual = Array.isArray(n.drugs) ? n.drugs.includes(id) : linked(n.html);
    const b = auto && !manual ? bodyOf(n.id) : null;
    const text = b ? b.text : n.text ?? n.preview;
    const ment = !manual && auto && mentionIds(`n:${n.id}`, `${n.updatedAt}|${b ? 1 : 0}`, `${n.title || ''}\n${text || ''}`).has(id);
    if (manual || ment) notes.push({ n, manual });
  }
  const snips = [];
  for (const sn of store.snippets.values()) {
    const manual = linked(sn.html);
    const ment = !manual && auto && mentionIds(`s:${sn.id}`, `${sn.updatedAt}`, `${sn.title || ''}\n${sn.body || ''}`).has(id);
    if (manual || ment) snips.push({ n: sn, manual });
  }
  // v1.73.0: primero los documentos que lo nombran menos (más concretos); a igualdad, enlazados y recientes
  const docs = [...notes.map((x) => ({ ...x, kind: 'n' })), ...snips.map((x) => ({ ...x, kind: 's' }))]
    .map((x) => ({ ...x, hits: mentionHits(x.kind, x.n, id, auto) }))
    .sort((a, b) => (Math.max(1, a.hits.length) - Math.max(1, b.hits.length)) || (b.manual - a.manual) || (b.n.updatedAt || 0) - (a.n.updatedAt || 0));
  const sec = $('#drug-backlinks');
  sec.classList.toggle('hidden', !docs.length);
  if (!docs.length) return;
  const total = docs.reduce((t, x) => t + Math.max(1, x.hits.length), 0);
  const closed = secState().bl !== true; // v2.62.0: siempre plegado al abrir la ficha o cambiar de pestaña
  sec.classList.toggle('bl-closed', closed);
  const head = $('#drug-backlinks-head');
  head.setAttribute('aria-expanded', String(!closed));
  head.replaceChildren(icon('chevron-right'), el('span', { class: 'blh-t' }, 'Aparece en'),
    el('span', { class: 'blh-n' }, `${docs.length} ${docs.length === 1 ? 'documento' : 'documentos'} · ${total} ${total === 1 ? 'vez' : 'veces'}`));
  head.onclick = () => { secState().bl = closed; renderBacklinks(); };
  $('#drug-backlink-list').replaceChildren(...(closed ? [] : docs.map((x) => backlinkDoc(x, id))));
}

// v1.72.0: dónde aparece el fármaco dentro de cada nota o prerredactado (sección y frase), para ir directo
const hitCache = new Map();
function mentionHits(kind, doc, drugId, auto) {
  const html = kind === 'n' ? (bodyOf(doc.id)?.html ?? doc.html ?? '') : htmlOf(doc);
  const key = `${kind}:${doc.id}|${doc.updatedAt || 0}|${drugId}|${auto ? 1 : 0}|${html.length}`;
  if (hitCache.has(key)) return hitCache.get(key);
  const hits = [];
  if (html) {
    const body = new DOMParser().parseFromString(sanitize(html), 'text/html').body;
    if (auto) markDrugMentions(body, detectIndex()); // igual que al leer la nota: los índices coinciden
    const els = [...body.querySelectorAll(`[data-drug="${drugId}"], [data-auto-drug="${drugId}"]`)];
    els.forEach((m, i) => {
      // Sección: los títulos (H1–H3) que tiene encima, del más general al más concreto
      let top = m;
      while (top.parentElement && top.parentElement !== body) top = top.parentElement;
      const path = [];
      let lv = /^H[1-3]$/.test(top.tagName) ? +top.tagName[1] : 4;
      for (let n = top.previousElementSibling; n && lv > 1; n = n.previousElementSibling) {
        if (/^H[1-3]$/.test(n.tagName) && +n.tagName[1] < lv && n.textContent.trim()) { path.unshift(n.textContent.trim()); lv = +n.tagName[1]; }
      }
      // Frase: el texto del párrafo, elemento de lista o celda, recortado alrededor del nombre
      const block = m.closest('li, td, th, p, h1, h2, h3, h4, blockquote') || top;
      const full = block.textContent.replace(/\s+/g, ' ').trim();
      const name = m.textContent.replace(/\s+/g, ' ').trim();
      let at = full.indexOf(name);
      if (at < 0) at = 0;
      const a = Math.max(0, at - 50), b = Math.min(full.length, at + name.length + 70);
      hits.push({ i, path: path.slice(-2), before: (a > 0 ? '…' : '') + full.slice(a, at), name, after: full.slice(at + name.length, b) + (b < full.length ? '…' : '') });
    });
  }
  if (hitCache.size > 300) hitCache.clear();
  hitCache.set(key, hits);
  return hits;
}
const blMore = new Set();
// Plegado de cada documento, recordado en el dispositivo (por defecto abiertos los que lo nombran ≤ 3 veces)
function blFold() { return (secState().blf ||= {}); } // v2.62.0: en memoria (vuelve al estado inicial)
function setBlFold(k, open) {
  blFold()[k] = open ? 1 : 0;
}
function backlinkDoc(x, drugId) {
  const kind = x.kind, hits = x.hits;
  const go = (n) => { saveSoon.flush(); if (ctx.jumpMention) ctx.jumpMention({ kind, id: x.n.id, drugId, n, name: hits[n]?.name || hits[0]?.name || '' }); else if (kind === 'n') ctx.openNote(x.n.id); else ctx.openSnippet?.(x.n.id); };
  const k = `${kind}:${x.n.id}`;
  // Menciones de la misma sección juntas: una fila por sección
  const groups = [];
  for (const h of hits) {
    const key = h.path.join(' › ');
    const g = groups.find((y) => y.key === key);
    if (g) g.hits.push(h); else groups.push({ key, hits: [h] });
  }
  const saved = blFold()[k];
  const open = saved === undefined ? hits.length <= 3 : !!saved;
  const n = Math.max(1, hits.length);
  const box = el('div', { class: `bl-doc ${open ? 'open' : ''}` });
  const toggle = el('button', { class: `bl-head ${x.manual ? '' : 'auto'}`, type: 'button', 'aria-expanded': String(open), title: open ? 'Plegar' : 'Desplegar',
    onclick: () => { setBlFold(k, !open); renderBacklinks(); } },
    icon('chevron-right'), icon(kind === 'n' ? 'notebook-text' : 'clipboard-list'),
    el('span', { class: 'bl-tt' }, el('span', { class: 'bl-title' }, x.n.title || 'Sin título'),
      !open && groups.some((g) => g.key) ? el('span', { class: 'bl-peek' }, groups.map((g) => g.hits[0].path.at(-1) || 'Al principio').join(' · ')) : null),
    el('span', { class: 'bl-n' }, n === 1 ? '1 vez' : `${n} veces`));
  const goBtn = el('button', { class: 'bl-go', type: 'button', title: 'Abrir aquí', 'aria-label': `Abrir ${x.n.title || 'documento'}`, onclick: () => go(0) }, icon('arrow-right'));
  box.append(el('div', { class: 'bl-top' }, toggle, goBtn));
  if (open) {
    const shown = blMore.has(k) ? groups : groups.slice(0, 6);
    box.append(...shown.map((g) => {
      const h = g.hits[0];
      return el('button', { class: 'bl-hit', type: 'button', title: 'Ir a este punto', onclick: () => go(h.i) },
        el('span', { class: 'bl-sec' }, g.key || 'Al principio', g.hits.length > 1 ? el('span', { class: 'bl-x' }, ` ×${g.hits.length}`) : null),
        el('span', { class: 'bl-ctx' }, h.before, el('mark', {}, h.name), h.after));
    }));
    if (groups.length > shown.length) box.append(el('button', { class: 'bl-more', type: 'button', onclick: () => { blMore.add(k); renderBacklinks(); } }, `＋ ${groups.length - shown.length} secciones más`));
  }
  return box;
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
    if (html.length > 800000) { toast('«Mis notas» es demasiado larga (máx. ~800 KB). Pásala a un apunte aparte.', 'error', 6000); return; }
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
  ixVer++; // el índice de nombres se rehace al pedirlo
  if (!curId) return;
  const d = store.drugs.get(curId);
  if (!d) { curId = null; reading = false; ctx.showPane('empty'); ctx.pushHash(true); return; }
  if (changed && !changed.has(curId)) return; // v2.51.0: si cambian otras fichas, la abierta no se repinta (no se mueve)
  const editing = dirtyLight || dirtyBody || $('#drug-wrap').contains(document.activeElement) && document.activeElement !== document.body;
  if (editing && (!reading || notesEdit)) { renderInfo(d); return; }
  const b = drugBodyOf(curId);
  if (!b || b.html !== loadedHtml) { const sc = $('#drug-scroll').scrollTop; fillForm(d); $('#drug-scroll').scrollTop = sc; return; }
  form = formOf(d);
  fillLists(d);
  if ($('#drug-title').value !== (d.name || '')) { $('#drug-title').value = d.name || ''; renderTitleView(d.name); fitTitle($('#drug-title')); }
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
      requestAnimationFrame(applyClip);
    });
  }
  // v2.30.0: volver a medir al cargar imágenes (tablas por peso) y al cambiar el tamaño de la ventana
  $('#drug-wrap').addEventListener('load', (e) => { if (e.target?.tagName === 'IMG') clipSoon(); }, true);
  window.addEventListener('resize', clipSoon);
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
    sectionEdit(b.dataset.ed || '', b.dataset.add || '', b);
  });
  initUnify({ flush: () => saveSoon.flush(), refresh: (id) => refreshDrug(id) });
  initDrugEdit({
    linkBrands: (id, names) => linkBrands(id, names),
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
    write: (id, light) => writeDrug(id, light),
    refresh: refreshDrug,
    cimaSuggest: (q) => cimaSuggest(q),
    findExisting: (nm) => { const k = drugKey(nm), b = baseKey(nm); return liveDrugs().find((x) => drugKey(x.name) === k || (b && baseKey(x.name) === b)) || null; },
    openExisting: (eid) => openDrug(eid, { push: true }),
    fillFromCima,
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
  $('#drug-search')?.addEventListener('click', () => quickDrugSearch());
  $('#drug-folder').addEventListener('click', () => { saveSoon.flush(); if (curId) moveDrug(curId); });
  $('#drug-menu').addEventListener('click', (e) => { const d = store.drugs.get(curId); if (d) drugItemMenu(e.currentTarget, d, { inList: false }); });
  $('#drug-reviewed').addEventListener('click', () => { if (curId) { saveSoon.flush(); setReviewed(curId, true); } });
  $('#drug-review-next').addEventListener('click', goNextPending);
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
  if (r.url) openExt(r.url);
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
  const rd = isRd();
  const calcs = rd ? [...(d.resources || []), ...inheritedRes(d).flatMap((g) => g.items)].filter((r) => r.kind === 'calc') : [];
  box.classList.toggle('hidden', !calcs.length);
  box.replaceChildren(...calcs.map((r) => resOpener(r, { class: 'calc-btn', title: [r.title, r.year, r.url ? domainOf(r.url) : 'PDF'].filter(Boolean).join(' · ') },
    icon('calculator'), el('span', {}, r.title || domainOf(r.url)))));
}

// ---------- Ficha técnica de CIMA (v2.30.0, drugft.js) ----------
const presGroupsOf = (d) => [...new Set((d.presentations || []).map((p) => presGroup(d, p)).filter(Boolean))];
/** Guarda el enlace de la ficha técnica (sin updatedAt: no cuenta como editada) */
function saveFt(d, pick, pres = null) {
  const res = [ftResource(pick, () => newId('drugs')), ...(d.resources || []).filter((r) => !(r.kind === 'ft' && (r.url === pick.url || isAutoFt(r))))];
  const ch = { resources: res };
  if (pres) ch.presFt = pres; // v2.32.0: una por presentación
  patch('drugs', d.id, ch);
  const cur = store.drugs.get(d.id); if (cur) Object.assign(cur, ch);
}
/** v2.32.0: busca la principal y la de cada presentación → {main, pres} (main: la de la primera vía; si no, la de una presentación) */
async function searchFt(d) {
  const r = await findFtAll(d, presGroupsOf(d), fetch, (p) => presBrandsOf(d, p));
  const main = r.main || (r.pres[0] ? { nregistro: r.pres[0].n, nombre: r.pres[0].name, url: r.pres[0].url } : null);
  return { main, pres: r.pres, dates: r.dates || {}, all: r.all || [] };
}
/** v2.38.0: nº de registro de CIMA que enseña la ficha (principal + presentaciones) */
const ftNregs = (d) => [...ftOf(d).map((r) => nregOf(r.url)), ...(Array.isArray(d.presFt) ? d.presFt.map((x) => x.n) : [])].filter(Boolean);
/** Fecha (ms) de la versión de la ficha técnica de un medicamento, si se sabe */
const ftDateOf = (d, n) => Number(d?.ftInfo?.dates?.[n]) || 0;
const monthYear = (ms) => (ms ? new Date(ms).toLocaleDateString('es-ES', { month: '2-digit', year: 'numeric' }) : '');
const ago = (ms) => { const dd = Math.floor((Date.now() - ms) / 864e5); return dd < 1 ? 'hoy' : dd === 1 ? 'ayer' : `hace ${dd} días`; };
/**
 * v2.38.0: «Actualizar» la ficha técnica: vuelve a consultar CIMA; si la añadió la app, elige otra vez con el mismo criterio
 * (y la de cada presentación); guarda la fecha de cada ficha técnica y avisa si hay una versión nueva o si un medicamento
 * ya no está comercializado. Sola (auto) cada 30 días al abrir la ficha, sin avisar si no hay nada nuevo. Sin updatedAt.
 */
const ftChecking = new Set();
async function refreshFt(id, { auto = false, btn = null, bg = false } = {}) {
  const d = store.drugs.get(id);
  if (!d || d.trashed || ftChecking.has(id)) return;
  if (!navigator.onLine) { if (!auto) toast('Sin conexión: no se puede consultar CIMA', 'error'); return; }
  if (!ftSearchable(d.name) && !ftNregs(d).length) { if (!auto) lookupFt(id, btn); return; }
  ftChecking.add(id);
  if (btn) { btn.disabled = true; btn.classList.add('busy'); }
  try {
    const before = ftNregs(d);
    const prev = d.ftInfo?.dates || {};
    const r = ftSearchable(d.name) ? await searchFt(d) : { main: null, pres: [], dates: {} };
    const ch = {};
    const autoMain = !ftOf(d).length || ftOf(d).some(isAutoFt);
    if (r.main && autoMain) {
      const cur = ftOf(d).find(isAutoFt);
      if (!cur || cur.url !== r.main.url || cur.note !== r.main.nombre.slice(0, 300)) ch.resources = [ftResource(r.main, () => newId('drugs')), ...(d.resources || []).filter((x) => !(x.kind === 'ft' && (x.url === r.main.url || isAutoFt(x))))];
    }
    if (r.pres.length && JSON.stringify(r.pres) !== JSON.stringify(d.presFt || [])) ch.presFt = r.pres;
    const after = ftNregs({ ...d, ...ch });
    const { renewed, gone } = ftDiff(after, prev, r.dates);
    const dates = {};
    for (const n of after) if (r.dates[n] != null) dates[n] = r.dates[n];
    ch.ftInfo = { chk: Date.now(), v: FT_INFO_V, dates, gone };
    // v2.65.0: grupo farmacológico (código ATC) de la ficha técnica principal, para colocarla en su carpeta
    // v2.72.0: si la guardada es de una forma tópica y la ficha tiene presentaciones orales o inyectables, se vuelve a mirar
    if (!d.atc || (isTopicalAtc(d.atc) && hasSystemic(d))) { const atc = await bestAtc([r.main?.nregistro, generalFt(d)?.n, ...(r.pres || []).map((x) => x.n), ...after], hasSystemic(d)); if (atc && atc !== d.atc) ch.atc = atc; }
    renewed.forEach(ftForget);
    // v2.50.0: también las presentaciones comercializadas (añade las nuevas, quita las automáticas que ya no se venden; las tuyas se quedan)
    let presMsg = '';
    if (r.all?.length) {
      try {
        const cima = cimaPres(r.all, d.name).map(({ inj, ...c }) => ({ ...c, keys: [...c.keys] }));
        const sp = syncDrug({ ...d, ...ch }, { pre: { main: null, presFt: [], dates: {}, lists: {}, ftRegs: [], cima }, chu: null, only: 'pres' });
        if (sp.changed) {
          Object.assign(ch, sp.patch);
          // v2.51.0: la ficha técnica de cada presentación, con las presentaciones nuevas
          const nd = { ...d, ...ch };
          const pf = matchPresFt(r.all, nd, ftTerm(d.name), (p) => presBrandsOf(nd, p));
          if (JSON.stringify(pf) !== JSON.stringify(d.presFt || [])) ch.presFt = pf;
          const a = sp.info.pres.add, x = sp.info.pres.del;
          presMsg = `Presentaciones ${[a ? `+${a}` : '', x ? `−${x}` : ''].filter(Boolean).join(' ') || 'actualizadas'}`;
        } else if (sp.patch.auto) ch.auto = sp.patch.auto;
      } catch (e) { console.warn('presentaciones', e); }
    }
    // v2.91.0: marcas escritas a mano que aún no van con ninguna presentación → la suya, con lo que ya ha traído CIMA
    if (r.all?.length) {
      const nd = { ...d, ...ch };
      const bp = brandsPatch(nd, brandPlan(nd.presentations || [], r.all, d.name, unlinkedBrands(nd)));
      if (bp) Object.assign(ch, bp);
      // v2.92.0: cuáles son genéricos (EFG) según CIMA
      const nd3 = { ...d, ...ch };
      const gb = mergeBrandGen(nd3, brandGenOf(r.all, nd3.brands));
      if (gb) ch.brandGen = gb;
    }
    // v2.60.0: sueros desde la ficha técnica (6.6 y 4.2) si la ficha no tiene ninguno y hay presentaciones inyectables
    const nd2 = { ...d, ...ch };
    const mainN = ftNregs(nd2)[0];
    if (mainN && !ftFluidTried.has(id) && !(nd2.fluids || []).length && (nd2.presentations || []).some(isInjectablePres)) {
      ftFluidTried.add(id);
      try {
        const [h66, h42] = await Promise.all([ftSection(mainN, '6.6').catch(() => ''), ftSection(mainN, '4.2').catch(() => '')]);
        const fl = ftFluids(h66 || '', h42 || '').slice(0, 5);
        if (fl.length) { ch.fluids = fl; const au = ch.auto || d.auto; if (au) ch.auto = { ...au, lists: { ...(au.lists || {}), fluids: fl } }; }
      } catch { /* nada */ }
    }
    patch('drugs', id, ch);
    const cur = store.drugs.get(id); if (cur) Object.assign(cur, ch);
    if (curId === id) { renderPres(); renderRes(); renderRegs(); renderFluids(); renderLists(); applySections(); }
    if (bg) return ch;
    const changedMed = before.join() !== after.join();
    if (presMsg && !(auto && bg)) toast(`${d.name}: ${presMsg} ✓`, 'ok', 4000);
    if (renewed.length && !bg) toast(`Ficha técnica renovada por la AEMPS (${monthYear(r.dates[renewed[0]])}) ✓`, 'ok', 5000);
    else if (gone.length && !auto) toast('Algún medicamento ya no está comercializado: revisa la ficha técnica', 'error', 5000);
    else if (changedMed && !auto) toast('Ficha técnica actualizada ✓', 'ok');
    else if (!auto) toast(after.length ? `Al día · última versión ${monthYear(dates[after[0]]) || 'en CIMA'}` : 'No se ha encontrado en CIMA', after.length ? 'ok' : 'error');
  } catch (e) {
    console.warn('CIMA', e);
    if (!auto) toast('No se pudo consultar CIMA. Inténtalo más tarde.', 'error');
  } finally { ftChecking.delete(id); if (btn?.isConnected) { btn.disabled = false; btn.classList.remove('busy'); } }
}
/** v2.91.0: marcas de la ficha que no están en ninguna presentación */
const unlinkedBrands = (d) => (d.brands || []).filter((b) => !(d.presBrands || []).some((e) => e.b.includes(b)));
/** Aplica un brandPlan: añade la marca a su presentación (y la presentación si la ficha no la tenía). null si nada cambia */
function brandsPatch(d, plan) {
  if (!plan.length) return null;
  const pres = [...(d.presentations || [])];
  const pb = (d.presBrands || []).map((e) => ({ p: e.p, b: [...e.b] }));
  let n = 0;
  for (const x of plan) {
    if (!pres.includes(x.p)) pres.push(x.p);
    let e = pb.find((y) => y.p === x.p);
    if (!e) { e = { p: x.p, b: [] }; pb.push(e); }
    if (!e.b.includes(x.brand)) { e.b.push(x.brand); n++; }
  }
  return n ? { presentations: pres, presBrands: pb } : null;
}
/** v2.91.0: al escribir marcas nuevas, se buscan en CIMA y se ponen en su presentación (sin tocar nada más) */
export async function linkBrands(id, names, { auto = false } = {}) {
  if (!names.length || !navigator.onLine) return;
  await refreshFt(id, { auto: true, bg: true }).catch(() => null); // trae también las del principio activo
  let d = store.drugs.get(id);
  let left = d ? unlinkedBrands(d).filter((b) => names.includes(b)) : [];
  if (!left.length) { if (d) toast(`${names.join(', ')}: añadida a su presentación ✓`, 'ok', 3500); return; }
  const list = [], gone = [], checkGone = [];
  for (const b of left) {
    try { const r = await fetch(`${CIMA_API}?${new URLSearchParams({ nombre: b, comerc: 1 })}`, { credentials: 'omit' }).then((x) => x.json()); list.push(...(r?.resultados || [])); } catch { /* sin conexión */ }
    if (auto && !list.some((m) => norm(m.nombre || '').startsWith(norm(b)))) checkGone.push(b);
  }
  // v2.99.2: al abrir «Marcas», las que no están comercializadas en España se quitan en silencio (no favoritas):
  // CIMA no las conoce (Dafalgan, Romilar…) o están retiradas (Prozac, Victoza…). Solo si el principio activo tiene
  // medicamentos en CIMA (si no, son productos sanitarios, antivenenos extranjeros… y se dejan). «Daktarin oral» o
  // «Adalat retard» también se van: la marca real que se vende («Daktarin», «Adalat Oros») ya la trae CIMA.
  if (checkGone.length) {
    let base = [];
    try { base = await cimaAll(store.drugs.get(id) || { id, name: '' }); } catch { base = []; }
    if (base.length) for (const b of checkGone) {
      try {
        const r = await fetch(`${CIMA_API}?${new URLSearchParams({ nombre: b })}`, { credentials: 'omit' }).then((x) => (x.ok ? x.json() : null));
        if (!r) continue;
        const res = r.resultados || [];
        if (res.some((m) => m.comerc !== false)) continue; // existe y se vende (otro principio activo, otra búsqueda): no se toca
        gone.push(b);
      } catch { /* sin conexión: no se toca */ }
    }
  }
  d = store.drugs.get(id);
  if (!d) return;
  const drop = gone.filter((b) => !(d.brandFav || []).includes(b));
  if (drop.length) {
    const ko = new Set(drop);
    const ch = { brands: (d.brands || []).filter((b) => !ko.has(b)) };
    if (Array.isArray(d.presBrands)) ch.presBrands = d.presBrands.map((x) => ({ ...x, b: (x.b || []).filter((b) => !ko.has(b)) })).filter((x) => x.b.length);
    if (Array.isArray(d.brandGen)) ch.brandGen = d.brandGen.filter((b) => !ko.has(b));
    patch('drugs', id, ch);
    Object.assign(d, ch);
    left = left.filter((b) => !ko.has(b));
    if (curId === id) { renderPres(); renderScopes(); }
  }
  const ch = brandsPatch(d, brandPlan(d.presentations || [], list, d.name, left)) || {};
  const gb = mergeBrandGen(d, brandGenOf(list, left));
  if (gb) ch.brandGen = gb;
  if (Object.keys(ch).length) {
    patch('drugs', id, ch);
    Object.assign(d, ch);
    if (curId === id) { renderPres(); renderScopes(); }
  }
  left = unlinkedBrands(d).filter((b) => names.includes(b));
  if (auto) return; // al abrir «Marcas» no se avisa de nada (antes salía el aviso cada vez)
  if (left.length) toast(`${left.join(', ')}: no aparece en CIMA como ${d.name} comercializado en España. Si es tuya, asígnala con el lápiz de Presentaciones.`, '', 6000);
  else toast(`${names.join(', ')}: añadida a su presentación ✓`, 'ok', 3500);
}
let ftAutoDone = new Set();
const ftFluidTried = new Set();
/**
 * v2.50.0: comprobación automática de todo el Vademécum en segundo plano: cada ficha que no se ha comprobado en 30 días
 * (o nunca) consulta CIMA (1 petición), actualiza la ficha técnica (enlace y versión) y las presentaciones comercializadas.
 * De una en una, con pausa, solo con la app a la vista, con conexión y en un dispositivo de confianza. Lo ya hecho se
 * guarda (ftInfo.chk), así que sigue donde lo dejó la próxima vez.
 */
let bgRunning = false;
/**
 * v2.110.0: copia de los apartados de la ficha técnica en Dr.Folio (`ftCache/{nº registro}` = {secs: {sección: html limpio}, at, date}).
 * En algunos ordenadores (red del centro) el navegador no puede conectar con CIMA, pero sí con Firebase: cuando un dispositivo
 * lee una ficha técnica de CIMA guarda sus 11 apartados (1 escritura) y los demás la leen de aquí si CIMA no responde.
 * El segundo plano (`ftPrefill`) va guardando las del Vademécum poco a poco. No va en la copia de seguridad (se rehace sola).
 */
const ftCacheMem = new Map();
const FT_KNOWN_KEY = 'drfolio.ftCached';
const ftKnown = (() => { try { return new Set(JSON.parse(localStorage.getItem(FT_KNOWN_KEY) || '[]')); } catch { return new Set(); } })();
const ftKnownAdd = (n) => { ftKnown.add(String(n)); try { localStorage.setItem(FT_KNOWN_KEY, JSON.stringify([...ftKnown])); } catch { /* lleno */ } };
async function ftCacheDoc(n) {
  n = String(n || '');
  if (!n) return null;
  if (!ftCacheMem.has(n)) ftCacheMem.set(n, getDoc(ref('ftCache', n)).then((x) => (x.exists() ? x.data() : null)).catch(() => undefined));
  const v = await ftCacheMem.get(n);
  if (v === undefined) ftCacheMem.delete(n);
  return v || null;
}
/** HTML de CIMA sin estilos de Word (ocupa ~3 veces menos; la lectura los quita igualmente) */
function slimFt(html) {
  const b = new DOMParser().parseFromString(sanitize(html || ''), 'text/html').body;
  b.querySelectorAll('span, font').forEach((x) => x.replaceWith(...x.childNodes));
  b.querySelectorAll('a:not([href])').forEach((x) => x.replaceWith(...x.childNodes));
  b.querySelectorAll('*').forEach((x) => ['style', 'class', 'align', 'width', 'height', 'valign', 'lang', 'id', 'name', 'cellspacing', 'cellpadding', 'border'].forEach((a) => x.removeAttribute(a)));
  b.querySelectorAll('p').forEach((p) => { if (!p.textContent.replace(/\u00a0/g, ' ').trim() && !p.querySelector('img, table')) p.remove(); });
  return b.innerHTML.replace(/\s+/g, ' ').trim();
}
const ftSaving = new Set();
async function ftCacheSave(n, date = 0) {
  n = String(n || '');
  if (!n || ftSaving.has(n) || !navigator.onLine) return false;
  ftSaving.add(n);
  try {
    const ex = await ftCacheDoc(n);
    if (ex && Object.keys(ex.secs || {}).length >= FT_SECTIONS.length && (!date || (ex.date || 0) >= date)) { ftKnownAdd(n); return true; }
    const secs = {};
    for (const [sec] of FT_SECTIONS) secs[sec] = slimFt(await ftSection(n, sec, fetch, { titles: true })); // si uno falla, no se guarda
    // Un documento de Firestore admite 1 MB: si no cabe, fuera los apartados más largos (se leerán de CIMA)
    while (JSON.stringify(secs).length > 900000) { const big = Object.keys(secs).sort((a, b) => secs[b].length - secs[a].length)[0]; delete secs[big]; }
    if (budget().w < 50) return false;
    const data = { secs, at: Date.now(), date: Number(date) || 0 };
    await put('ftCache', n, data);
    addQuota(1, 0);
    ftCacheMem.set(n, Promise.resolve(data));
    ftKnownAdd(n);
    return true;
  } catch (e) { console.warn('ftCacheSave', n, e); return false; } finally { ftSaving.delete(n); }
}
/** v2.110.0: en segundo plano, guarda en Dr.Folio las fichas técnicas del Vademécum que aún no tienen copia (máx. 25 por sesión) */
let prefillDone = false;
async function ftPrefill() {
  if (prefillDone) return;
  prefillDone = true;
  const todo = [];
  for (const d of [...store.drugs.values()].filter((x) => !x.trashed).sort(byName)) for (const n of ftNregs(d)) if (!ftKnown.has(String(n)) && !todo.some((t) => t.n === String(n))) todo.push({ n: String(n), date: ftDateOf(d, n) });
  let done = 0;
  for (const t of todo) {
    if (done >= 25 || !navigator.onLine) break;
    while (document.visibilityState !== 'visible') await new Promise((r) => setTimeout(r, 5000));
    const ok = await ftCacheSave(t.n, t.date);
    if (!ok) break; // CIMA no responde desde aquí: lo intentará otra sesión u otro dispositivo
    done++;
    await new Promise((r) => setTimeout(r, 6000));
  }
}
export async function startFtAutoUpdate({ isPublic = false } = {}) {
  if (bgRunning || isPublic || !store.loaded.drugs || store.fromCache.drugs) return;
  bgRunning = true;
  let n = 0, chP = 0;
  try {
    for (;;) {
      if (!navigator.onLine) break;
      // v2.51.0: no mientras miras una ficha (al guardar se movía la pantalla)
      if (document.visibilityState !== 'visible' || curId) { await new Promise((r) => setTimeout(r, 5000)); continue; }
      const d = [...store.drugs.values()].filter((x) => !x.trashed && ftSearchable(x.name) && ftCheckDue(x) && !ftChecking.has(x.id))
        .sort((a, b) => (a.ftInfo?.chk || 0) - (b.ftInfo?.chk || 0))[0];
      if (!d) break;
      const ch = await refreshFt(d.id, { auto: true, bg: true });
      if (!ch || !ch.ftInfo) { // no se pudo: que no vuelva a intentarlo en esta sesión
        patch('drugs', d.id, { ftInfo: { ...(d.ftInfo || {}), chk: Date.now(), v: FT_INFO_V } });
        const cur = store.drugs.get(d.id); if (cur) cur.ftInfo = { ...(cur.ftInfo || {}), chk: Date.now(), v: FT_INFO_V };
      }
      n++; if (ch?.presentations) chP++;
      await new Promise((r) => setTimeout(r, 2500));
    }
  } finally {
    bgRunning = false;
    if (chP) toast(`Vademécum al día con CIMA: presentaciones actualizadas en ${chP} ficha(s)`, 'ok', 5000);
  }
  await resyncAll(); // v2.118.0
  ftPrefill(); // v2.110.0
  return n;
}
// v2.118.0: rehace en segundo plano las fichas con lo automático antiguo (indicaciones solo de la ficha técnica; pediatría
// FT o Guía de Aragón). Una cada 6 s, sin ficha abierta y con la app a la vista; sigue la próxima vez donde lo dejó.
const resyncTried = new Set();
let resyncing = false;
async function resyncAll() {
  if (resyncing) return;
  resyncing = true;
  let n = 0;
  try {
    for (;;) {
      if (!navigator.onLine) break;
      if (document.visibilityState !== 'visible' || curId) { await new Promise((r) => setTimeout(r, 5000)); continue; }
      const d = [...store.drugs.values()].filter((x) => !x.trashed && !x.mergedInto && (ftSearchable(x.name) || (x.chu?.regs || []).length) && (x.auto?.v || 0) < SYNC_V && !resyncTried.has(x.id))
        .sort((a, b) => (a.auto?.at || 0) - (b.auto?.at || 0))[0];
      if (!d) break;
      resyncTried.add(d.id);
      try { if (await resyncQuiet(d, { templateUrl: TEMPLATE_URL })) n++; } catch { /* sin conexión o CIMA no responde: la próxima vez */ }
      await new Promise((r) => setTimeout(r, 6000));
    }
  } finally {
    resyncing = false;
    if (n) toast(`Indicaciones del Vademécum según la ficha técnica: ${n} ficha(s) al día`, 'ok', 5000);
  }
}
function autoFtCheck(id) {
  return; // v2.51.0: lo hace el segundo plano (startFtAutoUpdate) cuando no hay ninguna ficha abierta; así la pantalla no se mueve
  const d = store.drugs.get(id);
  if (!d || d.trashed || ftAutoDone.has(id) || !ftNregs(d).length || !ftCheckDue(d)) return;
  ftAutoDone.add(id);
  setTimeout(() => { if (curId === id) refreshFt(id, { auto: true }); }, 1500);
}
/** Busca la ficha técnica de una ficha en CIMA; si no la encuentra, ofrece añadirla a mano */
async function lookupFt(id, btn) {
  const d = store.drugs.get(id);
  if (!d) return;
  const manual = () => modal({
    title: 'Sin ficha técnica', cls: 'ft-modal',
    body: [el('p', {}, ftSearchable(d.name) ? `No se ha encontrado «${d.name}» en CIMA (comercializado y con un solo principio activo).` : `«${d.name}» agrupa varios productos: añade a mano la ficha técnica que quieras.`),
      el('p', { class: 'muted small' }, 'Puedes buscarlo en CIMA, abrir la ficha técnica y copiar su dirección.')],
    actions: [{ label: 'Abrir CIMA', onClick: () => { copyText(d.name); openExt(CIMA_HOME); toast('Nombre copiado: pégalo en el buscador de CIMA'); } },
      { label: 'Añadir enlace a mano', primary: true, onClick: () => { setTimeout(() => sectionEdit('res'), 50); } }]
  });
  if (!ftSearchable(d.name)) { manual(); return; }
  if (!navigator.onLine) { toast('Sin conexión: no se puede consultar CIMA', 'error'); return; }
  if (btn) { btn.disabled = true; btn.classList.add('busy'); }
  try {
    const { main: p, pres, dates } = await searchFt(d);
    if (!p) { manual(); return; }
    saveFt(d, p, pres);
    const ns = ftNregs(store.drugs.get(d.id) || d), dd = {};
    for (const n of ns) if (dates[n] != null) dd[n] = dates[n];
    patch('drugs', d.id, { ftInfo: { chk: Date.now(), v: FT_INFO_V, dates: dd, gone: [] } });
    if (curId === id) { renderPres(); renderRes(); applySections(); }
    const nP = new Set(pres.map((x) => x.n)).size;
    toast(nP > 1 ? `Fichas técnicas: ${nP} medicamentos para ${pres.length} presentaciones` : `Ficha técnica: ${p.nombre}`, 'ok');
  } catch (e) {
    console.warn(e);
    toast('No se pudo consultar CIMA. Inténtalo más tarde.', 'error');
  } finally { if (btn?.isConnected) { btn.disabled = false; btn.classList.remove('busy'); } }
}
/** Vademécum ⋯ → «Fichas técnicas (CIMA)…»: las que no tienen y búsqueda de todas de una vez */
export async function openFtAudit() {
  const all = liveDrugs('all');
  const miss = () => all.map((d) => store.drugs.get(d.id)).filter((d) => d && !d.trashed && !hasFt(d)).sort(byName);
  let close = null, running = false, stop = false;
  const info = el('p', {});
  const prog = el('p', { class: 'ft-prog muted small' });
  const list = el('div', { class: 'ft-list' });
  const draw = () => {
    const m = miss();
    info.textContent = m.length ? `${all.length - m.length} de ${all.length} fichas tienen ficha técnica. Faltan ${m.length}.` : `Las ${all.length} fichas tienen ficha técnica ✓`;
    list.replaceChildren(...m.map((d) => el('button', { type: 'button', class: 'pa-row', onclick: () => { close?.(); openDrug(d.id, { push: true }); } },
      el('span', { class: 'pa-name' }, el('b', {}, d.name), profOf(d) === 'ped' ? el('span', { class: 'muted small' }, ' · pediátrico') : null,
        !ftSearchable(d.name) ? el('span', { class: 'muted small' }, ' · agrupa productos: a mano') : d._ftNo ? el('span', { class: 'muted small' }, ' · no está en CIMA') : null))));
    go.disabled = running || !m.some((d) => ftSearchable(d.name) && !d._ftNo);
    redo.disabled = running; redo.classList.toggle('hidden', !autos().length);
  };
  const autos = () => all.map((d) => store.drugs.get(d.id)).filter((d) => d && !d.trashed && (d.resources || []).some(isAutoFt));
  const redo = el('button', { class: 'btn', type: 'button', onclick: () => run(autos()) }, icon('rotate-ccw'), ' Volver a buscar las añadidas solas');
  const go = el('button', { class: 'btn primary', type: 'button', onclick: () => run(miss().filter((d) => ftSearchable(d.name) && !d._ftNo)) }, icon('search'), ' Buscar todas en CIMA');
  const run = async (todo) => {
    if (!navigator.onLine) { toast('Sin conexión', 'error'); return; }
    running = true; stop = false; draw();
    let ok = 0, no = 0, err = 0;
    for (let i = 0; i < todo.length && !stop; i++) {
      const d = todo[i];
      prog.textContent = `Buscando ${i + 1} de ${todo.length}: ${d.name}…`;
      try { const { main: p, pres } = await searchFt(d); if (p) { saveFt(d, p, pres); ok++; } else { d._ftNo = true; no++; } } catch { err++; }
      await new Promise((r) => setTimeout(r, 250));
    }
    running = false;
    prog.textContent = `Hecho: ${ok} añadidas · ${no} no encontradas${err ? ` · ${err} con error (sin conexión)` : ''}.`;
    draw();
    if (curId) { renderPres(); renderRes(); applySections(); }
  };
  draw();
  await modal({
    title: 'Fichas técnicas (CIMA)', cls: 'presaudit-modal ft-modal', onOpen: (b, c) => { close = c; },
    body: [info, el('p', { class: 'muted small' }, 'Se enlaza la ficha técnica de un medicamento comercializado con ese principio activo (de la vía de la ficha si se puede). Las que no estén, añádelas a mano en «Enlaces y bibliografía».'),
      el('div', { class: 'pa-fill' }, go, redo), prog, list],
    actions: [{ label: 'Cerrar', value: undefined, onClick: () => { stop = true; } }]
  });
  stop = true;
}

// ---------- Indicaciones y dosis desde la ficha técnica (v2.34.0, drugftfill.js) ----------
/** Medicamentos de CIMA de una ficha: la principal y los de cada presentación → [{ n, name, pres, type }] (máx. 4) */
function ftDocsOf(d) {
  const out = [], by = new Map();
  const add = (n, name, url, p) => {
    if (!n) return;
    let x = by.get(n);
    if (!x) { x = { n, name: name || '', url, pres: [] }; by.set(n, x); out.push(x); }
    if (p && !x.pres.includes(p)) x.pres.push(p);
  };
  for (const r of ftOf(d)) add(nregOf(r.url), r.note || r.title, r.url, null);
  for (const x of (d.presFt || []).filter((y) => (d.presentations || []).includes(y.p))) add(x.n, x.name, x.url, x.p);
  for (const x of out) x.type = typeOfGroup(presGroup(d, x.pres[0] || (d.presentations || [])[0] || '')) || '';
  return out.slice(0, 4);
}
/** Pautas nuevas detrás de las de su misma indicación (o al final) */
function insertRegs(regs, add) {
  const out = [...regs];
  for (const r of add) {
    const k = indKey(r.indication);
    let at = -1;
    out.forEach((x, i) => { if (indKey(x.indication) === k) at = i; });
    if (at >= 0) out.splice(at + 1, 0, r); else out.push(r);
  }
  return out;
}
/**
 * Vademécum ⋯ → «Completar indicaciones desde la ficha técnica…» (todas, adulto y pediátrico) o ⋯ de una ficha (only).
 * Lee el 4.1 y el 4.2 de CIMA, propone pautas nuevas (agrupadas por indicación como el Chuletario; si una indicación
 * se parece a una tuya, se usa tu nombre) y añade solo las marcadas. Antes, copia de seguridad; después, «Deshacer».
 */
export async function openFtFill({ only = null } = {}) {
  flushDrug();
  const pool = () => (only ? [store.drugs.get(only)] : liveDrugs('all')).filter((d) => d && !d.trashed).sort((a, b) => (isPed(a) === isPed(b) ? byName(a, b) : isPed(a) ? 1 : -1));
  const found = []; // [{ d, props: [{ key, r, state, from, on, title }] }]
  let close = null, running = false, stop = false, done = false;
  const info = el('p', {});
  const prog = el('p', { class: 'ft-prog muted small' });
  const list = el('div', { class: 'gd-list ff-list' });
  const count = el('b', {}, '0');
  const findMiss = el('input', { type: 'checkbox', checked: '' });
  const go = el('button', { class: 'btn primary', type: 'button', onclick: () => run() }, icon('book-open'), only ? ' Leer su ficha técnica' : ' Leer las fichas técnicas');
  const tools = el('div', { class: 'un-tools hidden' },
    el('button', { class: 'btn sm', type: 'button', onclick: () => setAll((p) => p.state === 'new') }, 'Marcar las nuevas'),
    el('button', { class: 'btn sm', type: 'button', onclick: () => setAll(() => true) }, 'Marcar todas'),
    el('button', { class: 'btn sm', type: 'button', onclick: () => setAll(() => false) }, 'Desmarcar'));
  const upd = () => { count.textContent = String(found.reduce((s, x) => s + x.props.filter((p) => p.on).length, 0)); };
  const setAll = (f) => { for (const x of found) for (const p of x.props) p.on = f(p); list.querySelectorAll('input[data-k]').forEach((c) => { const p = keyMap.get(c.dataset.k); if (p) c.checked = p.on; }); list.querySelectorAll('input[data-all]').forEach((c) => { const x = found[Number(c.dataset.all)]; c.checked = x.props.every((p) => p.on); c.indeterminate = !c.checked && x.props.some((p) => p.on); }); upd(); };
  const keyMap = new Map();
  const drawInfo = () => {
    const all = pool();
    const withFt = all.filter((d) => hasFt(d)).length;
    info.textContent = only ? `${all[0]?.name || ''}: ${withFt ? 'tiene ficha técnica' : 'sin ficha técnica (se buscará en CIMA)'}.`
      : `${all.length} fichas (adulto y pediátrico): ${withFt} con ficha técnica${all.length - withFt ? `, ${all.length - withFt} sin ella` : ''}.`;
  };
  const card = (x, i) => {
    const allC = el('input', { type: 'checkbox', 'data-all': String(i), 'aria-label': `Todas las de ${x.d.name}` });
    const sync = () => { allC.checked = x.props.every((p) => p.on); allC.indeterminate = !allC.checked && x.props.some((p) => p.on); };
    allC.addEventListener('change', () => { x.props.forEach((p) => { p.on = allC.checked; }); det.querySelectorAll('input[data-k]').forEach((c) => { c.checked = allC.checked; }); sync(); upd(); });
    const rows = x.props.map((p) => {
      keyMap.set(p.key, p);
      const c = el('input', { type: 'checkbox', 'data-k': p.key, checked: p.on ? '' : null, 'aria-label': `Añadir: ${p.r.indication}` });
      c.addEventListener('change', () => { p.on = c.checked; sync(); upd(); });
      const t = el('input', { type: 'text', value: p.r.indication, maxlength: 120, class: 'ff-title', 'aria-label': 'Indicación' });
      t.addEventListener('change', () => { p.r.indication = t.value.trim() || p.r.indication; });
      return el('div', { class: `ff-row${p.state === 'have' ? ' have' : ''}` },
        el('label', { class: 'ff-chk' }, c),
        el('div', { class: 'ff-main' },
          el('div', { class: 'ff-top' }, t, p.r.type ? el('span', { class: 'ff-type' }, p.r.type) : null,
            p.state === 'have' ? el('span', { class: 'ff-have' }, 'ya tienes esta indicación y vía') : null),
          el('div', { class: 'ff-text' }, p.r.text),
          el('div', { class: 'muted small' }, `De: ${p.from}`)));
    });
    const det = el('details', { class: 'gd-item ff-item', open: only || found.length <= 3 ? '' : null },
      el('summary', {}, el('label', { onclick: (e) => e.stopPropagation() }, allC, ' ', el('b', {}, x.d.name)),
        el('span', { class: 'muted small' }, `${isPed(x.d) ? ' · pediátrico' : ''} · ${x.props.filter((p) => p.state === 'new').length} nuevas${x.props.some((p) => p.state === 'have') ? ` · ${x.props.filter((p) => p.state === 'have').length} ya tienes` : ''}`)),
      ...rows);
    sync();
    return det;
  };
  const run = async () => {
    if (!navigator.onLine) { toast('Sin conexión: no se puede consultar CIMA', 'error'); return; }
    running = true; stop = false; go.disabled = true; found.length = 0; keyMap.clear(); list.replaceChildren();
    const todo = pool();
    let nFt = 0, nNo = 0, err = 0;
    for (let i = 0; i < todo.length && !stop; i++) {
      let d = store.drugs.get(todo[i].id);
      if (!d) continue;
      prog.textContent = `Leyendo ${i + 1} de ${todo.length}: ${d.name}…`;
      try {
        if (!hasFt(d) && findMiss.checked && ftSearchable(d.name)) {
          const { main, pres } = await searchFt(d);
          if (main) { saveFt(d, main, pres); d = store.drugs.get(d.id) || d; }
        }
        const docs = ftDocsOf(d);
        if (!docs.length) { nNo++; continue; }
        nFt++;
        for (const doc of docs) { [doc.s41, doc.s42] = await Promise.all([ftSection(doc.n, '4.1'), ftSection(doc.n, '4.2')]); }
        const props = proposeFromFt(d, docs, { profile: isPed(d) ? 'ped' : 'adult' }).map((p) => ({ ...p, key: `${d.id}|${p.key}`, on: p.state === 'new' }));
        if (props.length) { found.push({ d, props }); list.append(card(found.at(-1), found.length - 1)); upd(); }
      } catch (e) { console.warn('ficha técnica', d.name, e); err++; }
      await new Promise((r) => setTimeout(r, 120));
    }
    running = false; done = true; go.disabled = false;
    go.replaceChildren(icon('rotate-ccw'), ' Leer otra vez');
    tools.classList.toggle('hidden', !found.length);
    prog.textContent = `${stop ? 'Parado. ' : ''}Leídas ${nFt} fichas técnicas · ${found.length} fichas con propuestas${nNo ? ` · ${nNo} sin ficha técnica` : ''}${err ? ` · ${err} con error` : ''}.`;
    if (!found.length) list.replaceChildren(el('p', { class: 'muted' }, 'No hay nada nuevo que añadir ✓'));
    drawInfo();
  };
  drawInfo();
  const ok = await modal({
    title: 'Completar desde la ficha técnica', cls: 'presaudit-modal ft-modal ff-modal', onOpen: (b, c) => { close = c; if (only) run(); },
    body: [info,
      el('p', { class: 'muted small' }, 'Se leen las indicaciones (4.1) y la posología (4.2) de la ficha técnica de CIMA de cada presentación. Adulto: la dosis de adultos; pediátrico: la de niños. Si una indicación se parece a una tuya, va con tu nombre (como el Chuletario). Nunca se cambia lo que ya tienes: solo se añade lo que marques, y la ficha pasa a «Pendiente de revisar».'),
      only ? null : el('label', { class: 'ff-opt' }, findMiss, ' Buscar antes la ficha técnica de las que no la tienen'),
      el('div', { class: 'pa-fill' }, go), prog, tools, list,
      el('p', { class: 'small' }, 'Marcadas: ', count)],
    actions: [{ label: 'Cerrar', value: null, onClick: () => { stop = true; } }, { label: 'Añadir las marcadas', primary: true, value: true, onClick: () => { stop = true; } }]
  });
  stop = true;
  if (!ok) return;
  const sel = found.map((x) => ({ d: x.d, add: x.props.filter((p) => p.on) })).filter((x) => x.add.length);
  if (!sel.length) { toast(done ? 'No has marcado nada' : 'Primero lee las fichas técnicas', '', 2500); return; }
  const nAdd = sel.reduce((s, x) => s + x.add.length, 0);
  if (sel.length > 1 && !await confirm('Completar desde la ficha técnica', `¿Añadir ${nAdd} pautas en ${sel.length} fichas? Antes se descarga una copia de seguridad.`, { okLabel: 'Añadir' })) return;
  if (!navigator.onLine) { toast('Necesitas conexión para hacer la copia de seguridad', 'error', 5000); return; }
  if (budget().w < sel.length * 2 + 20) { toast('Hoy ya no quedan escrituras suficientes en el plan gratuito. Prueba mañana.', 'error', 6000); return; }
  if (sel.length > 1) {
    toast('Haciendo copia de seguridad…', '', 6000);
    try {
      const { blob } = await buildBackup({ withFiles: true });
      const t = new Date(), p2 = (n) => String(n).padStart(2, '0');
      download(`drfolio-copia-antes-de-ficha-tecnica-${t.getFullYear()}-${p2(t.getMonth() + 1)}-${p2(t.getDate())}-${p2(t.getHours())}${p2(t.getMinutes())}.json`, blob);
    } catch (e) { toast(`No se pudo hacer la copia: ${e.message || e}. No se ha cambiado nada.`, 'error', 7000); return; }
  }
  const prev = new Map();
  let batch = writeBatch(db), n = 0, total = 0;
  for (const x of sel) {
    const d = store.drugs.get(x.d.id);
    if (!d) continue;
    prev.set(d.id, { regimens: d.regimens || [], reviewed: d.reviewed ?? null });
    const regs = insertRegs(d.regimens || [], x.add.map((p) => ({ id: newId('drugs'), ...p.r })));
    const ch = { regimens: regs, reviewed: false };
    batch.set(ref('drugs', d.id), ch, { merge: true });
    Object.assign(d, ch);
    total++;
    if (++n >= 400) { await commitBatch(batch); batch = writeBatch(db); n = 0; }
  }
  if (n) await commitBatch(batch);
  if (total) addQuota(total, 0);
  if (curId && prev.has(curId)) openDrug(curId);
  undoToast(`${nAdd} pauta(s) añadidas en ${total} ficha(s) ✓`, async () => {
    let b = writeBatch(db), m = 0;
    for (const [id, v] of prev) {
      const d = store.drugs.get(id);
      if (!d) continue;
      b.set(ref('drugs', id), v, { merge: true });
      Object.assign(d, v);
      if (++m >= 400) { await commitBatch(b); b = writeBatch(db); m = 0; }
    }
    if (m) await commitBatch(b);
    if (curId && prev.has(curId)) openDrug(curId);
    toast('Deshecho ✓', 'ok', 1600);
  }, 20000);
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
    const groups = byKind(items);
    // v2.38.0: la ficha técnica en su propio apartado arriba (ftBox); debajo el resto de enlaces por tipo
    const ftG = groups.find((g) => g.kind === 'ft');
    const rest = groups.filter((g) => g !== ftG);
    renderFtSec(d, ftG ? ftG.items : []); // v2.55.0: la ficha técnica va en su propia sección
    box.replaceChildren(...[
      ...rest.map((g) => el('div', { class: 'res-group' },
        el('div', { class: 'pres-glabel' }, g.label),
        ...moreItems(`res:${g.kind}`, g.items.map((x) => resRow(x.r, x.from, d)), 3)))].filter(Boolean));
    return;
  }
  sec.classList.remove('hidden');
  const state = { list: form.resources, regs: () => form.regimens, owner: { drugId: d.id }, onChange: () => { form.resources = state.list; changedLight(); } };
  box.replaceChildren(resEditor(state),
    nInh ? el('p', { class: 'muted small' }, icon('folder'), ` Además ${nInh === 1 ? 'sale 1 enlace' : `salen ${nInh} enlaces`} de ${inh.map((g) => `«${g.folder.name}»`).join(', ')} (se cambian en ⋯ de la carpeta → «Enlaces y bibliografía…»).`) : null);
}
/**
 * v2.38.0: apartado «Ficha técnica» dentro de «Enlaces y bibliografía»: cabecera con «Actualizar», el medicamento principal
 * (versión de la AEMPS y nº de registro), Leer aquí · Completa · Prospecto, estado de la comprobación y «Por presentación».
 */
/** v2.41.0: un solo botón «Abrir en CIMA» con su menú (antes «Completa» y «Prospecto» por separado: los dos llevaban a la web de CIMA) */
const prUrlOf = (n, pr) => pr || (n ? `https://cima.aemps.es/cima/dochtml/p/${n}/P_${n}.html` : '');
function cimaBtn(ft, cls = 'ft-act') {
  // v2.57.0: va directo a la ficha técnica médica (sin menú ni prospecto)
  const n = ft.n || nregOf(ft.url);
  const url = ft.url || (n ? `https://cima.aemps.es/cima/dochtml/ft/${n}/FT_${n}.html` : '');
  return el('button', { class: cls, type: 'button', title: 'Abrir la ficha técnica completa en la web de CIMA', disabled: !url, onclick: () => openExt(url) },
    icon('external-link'), cls.startsWith('ft-act') ? 'Online' : ' Ficha técnica online');
}
/** v2.57.0: ya no hay sección «Ficha técnica»: se abre tocando cada presentación. Aquí solo una línea al pie de
 *  Presentaciones con el estado de la comprobación en CIMA y «Actualizar» (o «Buscar en CIMA» si no hay ninguna) */
function renderFtSec(d, items) {
  // v2.60.0: botón pequeño en el título de Presentaciones (antes una línea al final)
  const box = $('#drug-ft');
  if (!box) return;
  box.classList.toggle('hidden', !isRd() || !!d.trashed);
  const has = items.some(({ r }) => nregOf(r.url)) || (d.presFt || []).length > 0;
  const chk = d.ftInfo?.chk;
  const tip = has ? `Actualizar fichas técnicas y presentaciones desde CIMA${chk ? ` · comprobadas ${ago(chk)}` : ''}` : (ftSearchable(d.name) ? 'Buscar la ficha técnica en CIMA' : 'Añadir la ficha técnica a mano');
  const btn = el('button', { class: 'ft-mini', type: 'button', title: tip, 'aria-label': tip,
    onclick: (e) => { e.preventDefault(); e.stopPropagation(); const t = e.currentTarget; has ? refreshFt(d.id, { btn: t }) : lookupFt(d.id, t); } },
  icon(has ? 'rotate-ccw' : (ftSearchable(d.name) ? 'search' : 'plus')), el('span', {}, has ? 'Actualizar' : 'Buscar FT'));
  box.replaceChildren(btn);
}
/** v2.65.0: código ATC desde CIMA (por la ficha técnica que ya tiene; si no, busca la del principio activo) */
export async function fetchAtcFor(d) {
  let ns = [generalFt(d)?.n, ...ftNregs(d)].filter(Boolean);
  const sys = hasSystemic(d);
  if ((!ns.length || sys) && ftSearchable(d.name)) { try { const r = await searchFt(d); ns = [r?.main?.nregistro, ...(r?.pres || []).map((x) => x.n), ...ns]; } catch { /* sin conexión */ } }
  return ns.length ? bestAtc(ns, sys) : '';
}
/** v2.72.0: ¿tiene presentaciones de vía general (oral, sublingual, inyectable, rectal, transdérmica, inhalada)? */
const SYS_RE = /^(Oral|Sublingual|Intravenosa|IV|Intramuscular|IM|Subcutánea|Inyectable|Rectal|Transdérmica|Inhalada|Nebulizada)/;
export function hasSystemic(d) { return (d?.presentations || []).some((p) => SYS_RE.test(presGroup(d, p) || '')); }
/** La ficha técnica general del fármaco (la del principio activo) */
function generalFt(d) {
  for (const r of [...(d.resources || []), ...inheritedRes(d).flatMap((g) => g.items)]) {
    if (r?.kind !== 'ft') continue;
    const n = nregOf(r.url);
    if (n) return { n, name: r.note || r.title, url: r.url, pr: (d.presFt || []).find((x) => x.n === n)?.pr || '' };
  }
  return null;
}
function ftBox(d, items) {
  const upd = el('button', { class: 'ft-upd', type: 'button', title: 'Comprobar en CIMA si hay una versión nueva', 'aria-label': 'Actualizar la ficha técnica desde CIMA',
    // v2.45.0: «Actualizar» rehace con la ficha técnica toda la ficha (presentaciones, indicaciones, listas…)
    onclick: (e) => (items.length ? refreshFt(d.id, { btn: e.currentTarget }) : lookupFt(d.id, e.currentTarget)) }, // v2.49.0: solo comprueba la ficha técnica (no rehace la ficha)
  icon(items.length ? 'rotate-ccw' : (ftSearchable(d.name) ? 'search' : 'plus')), items.length ? 'Actualizar' : ftSearchable(d.name) ? 'Buscar en CIMA' : 'Añadir');
  const head = el('div', { class: 'ft-box-head' },
    el('span', { class: 'ft-box-ic' }, icon('file-text')),
    el('div', { class: 'ft-box-t' }, el('b', {}, 'Ficha técnica'), el('span', {}, 'AEMPS · CIMA')),
    d.trashed ? null : upd);
  if (!items.length) return el('div', { class: 'ft-box empty' }, head, el('p', { class: 'ft-box-none' }, icon('circle-alert'), ftSearchable(d.name) ? 'Sin ficha técnica enlazada' : 'Agrupa varios productos: añade a mano la ficha técnica'));
  const gone = new Set(d.ftInfo?.gone || []);
  const mains = items.map(({ r, from }) => {
    const n = nregOf(r.url);
    const ft = { n, name: r.note || r.title, url: r.url, pr: (d.presFt || []).find((x) => x.n === n)?.pr || '' };
    const v = monthYear(ftDateOf(d, n));
    return el('div', { class: 'ft-med' },
      el('button', { type: 'button', class: 'ft-med-main', title: 'Leer los apartados aquí', onclick: () => (n ? presFtSheet(d, ft, d.name) : openRes(r)) },
        el('b', {}, ft.name || r.title || 'Ficha técnica'),
        el('span', { class: 'ft-med-meta' }, [n ? `Nº ${n}` : domainOf(r.url), v ? `Versión ${v}` : '', from ? `de la carpeta ${from.name}` : ''].filter(Boolean).join(' · ')),
        gone.has(n) ? el('span', { class: 'ft-med-warn' }, icon('triangle-alert'), 'Ya no figura como comercializado') : null),
      el('div', { class: 'ft-med-acts' },
        n ? el('button', { class: 'ft-act', type: 'button', onclick: () => presFtSheet(d, ft, d.name) }, icon('book-open'), 'Leer aquí') : null,
        r.url && n ? cimaBtn(ft) : r.url ? el('a', { class: 'ft-act', href: r.url, target: '_blank', rel: 'noopener noreferrer' }, icon('external-link'), 'Abrir') : null,
        !r.url && isPdfRes(r) ? el('button', { class: 'ft-act', type: 'button', onclick: () => openRes(r) }, icon('file-text'), 'Abrir PDF') : null));
  });
  const chk = d.ftInfo?.chk;
  return el('div', { class: 'ft-box' }, head, ...moreItems('ftmain', mains, 2), presFtList(d),
    el('div', { class: 'ft-box-foot' }, icon('history'), chk ? `Comprobada en CIMA ${ago(chk)} · se revisa sola cada 30 días` : 'Se revisa sola en CIMA cada 30 días'));
}
/** v2.33.0: los medicamentos de CIMA de cada presentación, agrupados por nº de registro */
function presFtGroups(d) {
  const list = Array.isArray(d.presFt) ? d.presFt.filter((x) => (d.presentations || []).includes(x.p)) : [];
  const byN = new Map();
  for (const x of list) { if (!byN.has(x.n)) byN.set(x.n, { ...x, ps: [] }); byN.get(x.n).ps.push(presLabel(x.p, d.name, presBrandsOf(d, x.p)).main); }
  return [...byN.values()];
}
/** v2.32.0 → v2.33.0: «Por presentación»: cada medicamento de CIMA con las presentaciones de la ficha que le corresponden */
function presFtList(d) {
  const groups = presFtGroups(d);
  if (!groups.length) return null;
  if (groups.length < 2 && ftOf(d).some((r) => nregOf(r.url) === groups[0].n)) return null; // ya es la de arriba
  // v2.36.0: discreta otra vez, como el resto de enlaces (filas)
  return el('div', { class: 'ft-pres' },
    el('div', { class: 'ft-pres-lab' }, `Por presentación (${groups.length})`),
    ...moreItems('ftpres', groups.map((g) => el('div', { class: 'res-row ft-pres-row' },
      el('button', { type: 'button', class: 'res-main', onclick: () => presFtSheet(d, g, g.ps.join(' · ')) },
        el('span', { class: 'res-ic' }, icon('file-text')),
        el('span', { class: 'res-txt' }, el('span', { class: 'res-title' }, g.ps.join(' · ')), el('span', { class: 'res-meta' }, g.name))),
      el('a', { class: 'icon-btn res-copy', href: g.url, target: '_blank', rel: 'noopener noreferrer', title: 'Abrir la ficha técnica completa', 'aria-label': `Abrir la ficha técnica de ${g.name}` }, icon('external-link')))), 2));
}
/**
 * v2.36.0: texto de un apartado de la ficha técnica más fácil de leer (sobre el HTML ya saneado): sin estilos de Word,
 * subtítulos («Adultos», «Población pediátrica», «Insuficiencia renal»…) como cabeceras de color, dosis y frecuencias
 * resaltadas, avisos («contraindicado», «dosis máxima»…) en rojo, «sección 4.4» tocable y tablas con cabecera.
 * Devuelve los subtítulos (para el índice del apartado).
 */
function ftPretty(doc, secName, goSec, sec = '') {
  const txt = (n) => n.textContent.replace(/[ ​]/g, ' ').replace(/\s+/g, ' ').trim();
  const nk = (t) => norm(t).replace(/[^a-z0-9 ]/g, '').trim();
  // v2.41.0: títulos de los subapartados de CIMA (4.2.1 Posología…) marcados antes de quitar atributos
  doc.querySelectorAll('h3[title^="seg:"]').forEach((h) => { h.dataset.seg = h.title.slice(4); h.removeAttribute('title'); });
  doc.querySelectorAll('[style],[class],[align],[width],[height],[valign],[lang],[cellspacing],[cellpadding],[border]').forEach((x) => ['style', 'class', 'align', 'width', 'height', 'valign', 'lang', 'cellspacing', 'cellpadding', 'border'].forEach((a) => x.removeAttribute(a)));
  doc.querySelectorAll('col, colgroup').forEach((x) => x.remove());
  doc.querySelectorAll('a[href]').forEach((a) => { a.target = '_blank'; a.rel = 'noopener noreferrer'; });
  doc.querySelectorAll('span, font, o\\:p').forEach((x) => x.replaceWith(...x.childNodes));
  doc.querySelectorAll('div').forEach((x) => x.replaceWith(...x.childNodes));
  // Espacios en blanco: párrafos vacíos fuera, y <br> sobrantes al principio y al final de cada párrafo
  const emptyish = (n) => !txt(n) && !n.querySelector?.('img, table');
  doc.querySelectorAll('p, li, td > p').forEach((p) => {
    while (p.firstChild && ((p.firstChild.nodeType === 3 && !p.firstChild.nodeValue.replace(/[ \s]/g, '')) || p.firstChild.nodeName === 'BR')) p.firstChild.remove();
    while (p.lastChild && ((p.lastChild.nodeType === 3 && !p.lastChild.nodeValue.replace(/[ \s]/g, '')) || p.lastChild.nodeName === 'BR')) p.lastChild.remove();
    p.innerHTML = p.innerHTML.replace(/(<br\s*\/?>\s*){2,}/gi, '<br>');
  });
  doc.querySelectorAll('p, li, ul, ol, h1, h2, h3, h4, h5, h6').forEach((p) => { if (emptyish(p) && !p.dataset.seg) p.remove(); });
  [...doc.childNodes].forEach((n) => { if (n.nodeType === 3 && !n.nodeValue.trim()) n.remove(); });
  // Párrafos seguidos que empiezan por «•», «-», «–», «·» o «o» de viñeta → lista
  const BUL = /^\s*[•·▪◦\-–—]\s+|^\s*o\s{2,}/;
  let list = null;
  [...doc.querySelectorAll('p')].forEach((p) => {
    if (p.closest('table, li')) { list = null; return; }
    const first = p.firstChild;
    if (first && first.nodeType === 3 && BUL.test(first.nodeValue)) {
      first.nodeValue = first.nodeValue.replace(BUL, '');
      if (!list || list.nextElementSibling !== p) { list = document.createElement('ul'); p.before(list); }
      const li = document.createElement('li'); li.append(...p.childNodes); p.remove(); list.append(li);
    } else list = null;
  });
  const subs = [];
  const mkSub = (t, node) => {
    const tone = ftLabelTone(t);
    const h = el('h4', { class: `ftq-sub${tone ? ` t-${tone}` : ''}` }, icon(tone === 'pink' ? 'baby' : tone === 'amber' ? 'triangle-alert' : tone === 'violet' ? 'heart' : 'chevron-right'), t);
    if (tone) h.dataset.tone = tone;
    node.replaceWith(h);
    subs.push(h);
  };
  // Títulos de los subapartados (CIMA) y de Word: fuera los que repiten el nombre del apartado
  doc.querySelectorAll('h1, h2, h3, h4, h5, h6').forEach((h, i) => {
    const t = txt(h);
    const a = nk(t), b = nk(secName);
    const first = !i && a.split(' ')[0] === b.split(' ')[0];
    if (!t || first || a === b || b.startsWith(a) || a.startsWith(b)) { h.remove(); return; }
    if (h.dataset.seg) { const g = el('div', { class: 'ftq-seg' }, el('span', { class: 'ftq-segn' }, h.dataset.seg), t); h.replaceWith(g); subs.push(g); return; }
    mkSub(t, h);
  });
  // Párrafos que son solo una etiqueta en cursiva, negrita o subrayado (≤ 90 caracteres) → subtítulo; si va delante del texto, en negrita de color
  doc.querySelectorAll('p').forEach((p) => {
    const t = txt(p);
    if (!t || p.closest('table')) return;
    const styled = [...p.querySelectorAll('em, i, strong, b, u')].map(txt).join(' ').replace(/\s+/g, ' ').trim();
    if (t.length <= 90 && styled && nk(styled).replace(/ /g, '').includes(nk(t).replace(/ /g, '')) && !/[.;]$/.test(t.replace(/[:*]$/, ''))) { mkSub(t.replace(/:$/, ''), p); return; }
    const f = p.firstElementChild;
    if (f && /^(EM|I|STRONG|B|U)$/.test(f.tagName) && !txt(p).indexOf(txt(f)) && txt(f).length <= 80 && txt(f).length < t.length) f.classList.add('ftq-lead');
  });
  // Tablas: de 3 o más columnas, en tarjetas (la primera columna = título) con «Ver como tabla»; las demás, con cabecera
  doc.querySelectorAll('table').forEach((t) => {
    const w = document.createElement('div'); w.className = 'ftq-tbl'; t.before(w); w.append(t);
    const r0 = t.querySelector('tr');
    const isHead = r0 && [...r0.cells].length > 1 && [...r0.cells].every((c) => { const s = txt(c); const b = [...c.querySelectorAll('strong, b')].map(txt).join(''); return !s || (b && nk(b) === nk(s)) || s.length <= 24; });
    if (isHead) r0.classList.add('ftq-th');
    // v2.44.0: tres formas de verla (Texto ordenado · Tarjetas · Tabla); se recuerda en el dispositivo
    const cards = ftCards(t, isHead, txt);
    const text = ftTableText(t, isHead, txt);
    const views = [text && ['text', 'align-left', 'Texto'], cards && ['cards', 'layout-grid', 'Tarjetas'], ['table', 'table', 'Tabla']].filter(Boolean);
    if (views.length > 1) {
      if (cards) w.prepend(cards);
      if (text) w.prepend(text);
      const seg = el('div', { class: 'ftq-tview', role: 'group', 'aria-label': 'Cómo ver la tabla' });
      const set = (v, save) => {
        if (!views.some((x) => x[0] === v)) v = cards ? 'cards' : views[0][0];
        w.dataset.view = v;
        seg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === v));
        if (save) { try { localStorage.setItem('drfolio.ftTbl', v); } catch {} document.querySelectorAll('.ftq-modal .ftq-tbl').forEach((o) => o !== w && o._set?.(v)); }
      };
      seg.append(...views.map(([v, ic, lab]) => el('button', { type: 'button', 'data-v': v, onclick: () => set(v, true) }, icon(ic), el('span', {}, lab))));
      w._set = (v) => set(v, false);
      w.before(seg);
      let pref = null; try { pref = localStorage.getItem('drfolio.ftTbl'); } catch {}
      set(pref || (cards ? 'cards' : 'table'), false);
    }
  });
  // Dosis, frecuencias, avisos y «sección X.Y»
  const walker = document.createTreeWalker(doc, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) { const n = walker.currentNode; if (n.nodeValue.trim() && !n.parentElement.closest('a, h4, .ftq-seg, .ftq-lead, .ftq-card-t')) nodes.push(n); }
  const sevOn = ['4.3', '4.4', '4.5', '4.8', '4.9'].includes(sec);
  for (const n of nodes) {
    const parts = ftTokens(n.nodeValue, { sev: sevOn });
    if (!parts.some((x) => x.k)) continue;
    n.replaceWith(...parts.map((x) => !x.k ? document.createTextNode(x.t)
      : x.k === 'ref' ? el('button', { type: 'button', class: 'ftq-ref', title: `Ir a la sección ${x.sec}`, onclick: () => goSec(x.sec) }, x.t)
        : x.k === 'sev' ? el('strong', { class: 'ftq-sev', title: 'Efecto grave' }, x.t)
          : el(x.k === 'warn' ? 'strong' : 'mark', { class: `ftq-${x.k}` }, x.t)));
  }
  // v2.42.0: avisos importantes en un recuadro rojo (advertencias, interacciones, embarazo); en contraindicaciones, la frase de entrada como cabecera
  const inBox = (n) => n.closest('table, .ftq-cards, .ftq-tbl');
  if (sec === '4.3') {
    const first = [...doc.children].find((x) => x.tagName === 'P');
    if (first && txt(first).length < 200 && first.nextElementSibling?.tagName === 'UL') first.classList.add('ftq-contra-head');
  } else if (['4.4', '4.5', '4.6', '4.9'].includes(sec)) {
    doc.querySelectorAll('p, li').forEach((p) => {
      if (inBox(p) || p.closest('.ftq-alert')) return;
      if ([...p.querySelectorAll('strong.ftq-warn')].some((w) => /contraindic|no se deb|no debe|mortal|muerte/i.test(w.textContent))) p.classList.add('ftq-alert');
    });
  }
  // Frecuencias de reacciones adversas («Muy frecuentes», «Raras»…) con su color
  doc.querySelectorAll('.ftq-ctag, .ftq-tx-tag, .ftq-lead, h4.ftq-sub').forEach((x) => { const f = ftFreqTone(x.textContent); if (f) x.classList.add('fq', f); });
  doc.querySelectorAll('td').forEach((c) => { const f = txt(c).length <= 30 && ftFreqTone(txt(c)); if (f) c.classList.add('fq-td', f); });
  // v2.43.0: párrafos seguidos (2 o más) → lista con guiones, para leer cada idea por separado
  const dashable = (p) => p && p.tagName === 'P' && p.parentNode === doc && !p.classList.contains('ftq-contra-head') && txt(p) && !p.querySelector('table, img')
    && !/:\s*$/.test(txt(p));
  let run = [];
  const flush = () => {
    if (run.length >= 2) {
      const ul = el('ul', { class: 'ftq-dash' });
      run[0].before(ul);
      for (const p of run) { const li = document.createElement('li'); if (p.classList.contains('ftq-alert')) li.className = 'ftq-alert'; li.append(...p.childNodes); p.remove(); ul.append(li); }
    }
    run = [];
  };
  [...doc.childNodes].forEach((n) => { if (n.nodeType === 3 && !n.nodeValue.trim()) return; if (dashable(n)) run.push(n); else flush(); });
  flush();
  // Cada subtítulo con lo que le sigue en una tarjeta (hasta el siguiente subtítulo o subapartado)
  [...doc.querySelectorAll('h4.ftq-sub')].forEach((h) => {
    if (h.parentNode !== doc) return;
    const blk = el('div', { class: `ftq-blk${h.dataset.tone ? ` t-${h.dataset.tone}` : ''}` });
    h.before(blk);
    let n = h;
    while (n && !(n !== h && n.nodeType === 1 && (n.matches('h4.ftq-sub') || n.matches('.ftq-seg')))) { const nx = n.nextSibling; blk.append(n); n = nx; }
  });
  return subs.sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
}
/** v2.41.0: tabla de 3 o más columnas (p. ej. «Órgano | Frecuencia | Reacción» del 4.8) como tarjetas: una por valor de la
 *  primera columna (con sus filas debajo, «Frecuencia · Reacción»). Resuelve rowspan/colspan. null si no merece la pena. */
function ftGrid(t) {
  const grid = [];
  [...t.rows].forEach((tr, r) => {
    grid[r] ||= [];
    let c = 0;
    for (const cell of tr.cells) {
      while (grid[r][c]) c++;
      const rs = Math.max(1, +cell.getAttribute('rowspan') || 1), cs = Math.max(1, +cell.getAttribute('colspan') || 1);
      for (let i = 0; i < rs; i++) for (let j = 0; j < cs; j++) { (grid[r + i] ||= [])[c + j] = cell; }
      c += cs;
    }
  });
  return grid;
}
/** v2.44.0: tabla como texto ordenado: con «Órgano | Frecuencia | Reacción», un título por órgano y debajo una línea por
 *  frecuencia (de muy frecuente a no conocida, las iguales juntas); si no, una línea por fila «Columna: valor · …». */
function ftTableText(t, isHead, txt) {
  const grid = ftGrid(t);
  const ncol = Math.max(0, ...grid.map((g) => g.length));
  if (ncol < 2 || grid.length < 2) return null;
  const r0 = grid[0];
  const hd = isHead || (ncol >= 3 && r0.every((c, j) => c && (j === 0 || c !== r0[j - 1] ? txt(c).length <= 90 && !/\d/.test(txt(c)) && !ftFreqTone(txt(c)) : true)) && r0.every((c) => +c.getAttribute('rowspan') <= 1));
  const head = hd ? r0 : null;
  const body = grid.slice(hd ? 1 : 0).filter((g) => g.some((c) => c && txt(c)));
  if (!body.length) return null;
  const clone = (c) => { const s = el('span'); s.append(...[...c.childNodes].map((x) => x.cloneNode(true))); s.normalize(); const w = document.createTreeWalker(s, NodeFilter.SHOW_TEXT); while (w.nextNode()) w.currentNode.nodeValue = w.currentNode.nodeValue.replace(/\s+([;,.])/g, '$1'); s.querySelectorAll('p, br').forEach((p) => { if (p.tagName === 'BR') { p.replaceWith(' '); return; } p.before(' '); p.replaceWith(...p.childNodes); });
    let e = s.lastChild; while (e && e.nodeType !== 3 && e.lastChild) e = e.lastChild; if (e?.nodeType === 3) e.nodeValue = e.nodeValue.replace(/\s+$/, '');
    return s; };
  const box = el('div', { class: 'ftq-tx' });
  const rank = (x) => { const f = ftFreqTone(x); return f ? +f.slice(1) : 9; };
  const cellsOf = (g) => { const out = []; g.forEach((c, j) => { if (c && c !== g[j - 1] && txt(c) && !out.includes(c)) out.push(c); }); return out; };
  const isHeadRow = (g) => ncol >= 2 && cellsOf(g).length === 1;
  const plain = body.filter((g) => !isHeadRow(g));
  // Columna de frecuencia («Frecuente», «Rara»…) → se agrupa por frecuencia; si no, columna 0 que abarca filas (órgano) + columna 1 corta
  const fcols = [];
  for (let j = 0; j < ncol; j++) {
    const v = plain.map((g) => g[j]).filter((c, i, a) => c && txt(c) && c !== plain[i - 1]?.[j]);
    if (v.length >= 2 && v.filter((c) => txt(c).length <= 40 && ftFreqTone(txt(c))).length >= v.length * 0.6) fcols.push(j);
  }
  const matrix = fcols.length > 1; // p. ej. una columna de frecuencia por indicación: «Columna: valor»
  const fcol = fcols.length === 1 ? fcols[0] : -1;
  const spans0 = body.some((g, i) => i && g[0] && g[0] === body[i - 1][0]);
  const byC0 = ncol >= 3 && fcol !== 0 && (spans0 || fcol > 0 || (!matrix && plain.filter((g) => g[1] && txt(g[1]).length <= 28).length >= plain.length * 0.7));
  const groups = [];
  let grp = null, prev0 = null;
  const newGrp = (t) => { grp = { t, rows: [] }; groups.push(grp); };
  for (const g of body) {
    if (isHeadRow(g)) { newGrp(cellsOf(g)[0]); prev0 = null; continue; }
    if (byC0 && g[0] && g[0] !== prev0 && txt(g[0])) { newGrp(g[0]); prev0 = g[0]; }
    if (!grp) newGrp(null);
    let tag = '', vals = [];
    if (fcol >= 0) { tag = g[fcol] ? txt(g[fcol]) : ''; vals = cellsOf(g).filter((c) => c !== g[fcol] && !(byC0 && c === g[0])); }
    else if (byC0 && !matrix) { const cs = cellsOf(g).filter((c) => c !== g[0]); const short = cs.length > 1 && txt(cs[0]).length <= 28; tag = short ? txt(cs[0]) : ''; vals = short ? cs.slice(1) : cs; }
    else { grp.rows.push({ row: g, skip: byC0 ? g[0] : null }); continue; }
    if (!vals.length) continue;
    const same = tag && grp.rows.find((r) => r.tag === tag);
    if (same) { for (const v of vals) if (!same.cells.includes(v)) same.cells.push(v); } else grp.rows.push({ tag, cells: [...vals] });
  }
  for (const g of groups) {
    if (!g.rows.length) continue;
    if (fcol >= 0 || (byC0 && !matrix)) g.rows.sort((x, y) => rank(x.tag) - rank(y.tag));
    const ul = el('ul', { class: 'ftq-dash' }, ...g.rows.map((r) => {
      const li = el('li');
      if (r.row) {
        const cs = []; r.row.forEach((c, j) => { if (c && c !== r.row[j - 1] && c !== r.skip && txt(c)) cs.push([j, c]); });
        const lab = (j) => head && head[j] && head[j] !== head[j - 1] && txt(head[j]);
        const lines = matrix || (head && cs.length >= 3);
        cs.forEach(([j, c], k) => {
          if (!k) { const bb = el('b'); bb.append(clone(c)); li.append(bb); return; }
          const h = lab(j);
          if (lines) li.append(el('div', { class: 'ftq-tx-line' }, h ? el('span', { class: 'ftq-tx-lab' }, `${h}: `) : null, clone(c)));
          else li.append(el('span', { class: 'ftq-tx-sep' }, ' · '), h ? el('span', { class: 'ftq-tx-lab' }, `${h}: `) : '', clone(c));
        });
        return li;
      }
      if (r.tag) li.append(el('b', { class: 'ftq-tx-tag' }, `${r.tag}: `));
      r.cells.forEach((c, i) => { if (i) li.append('; '); li.append(clone(c)); });
      return li;
    }).filter((li) => li.childNodes.length));
    if (ul.childElementCount) box.append(el('div', { class: 'ftq-tx-g' }, g.t ? el('div', { class: 'ftq-tx-t' }, clone(g.t)) : null, ul));
  }
  return box.childElementCount ? box : null;
}
function ftCards(t, isHead, txt) {
  const grid = ftGrid(t);
  const ncol = Math.max(0, ...grid.map((g) => g.length));
  if (ncol < 3 || grid.length < 3) return null;
  // Cabecera: la marcada o una primera fila corta y sin cifras («Clase de órgano… | Frecuencia | Reacción adversa»)
  const r0 = grid[0];
  const hd = isHead || (r0.every((c, j) => c && (j === 0 || c !== r0[j - 1] ? txt(c).length <= 50 && !/\d/.test(txt(c)) : true)) && r0.every((c) => +c.getAttribute('rowspan') <= 1));
  const head = hd ? r0 : null;
  const body = grid.slice(hd ? 1 : 0).filter((g) => g.some((c) => c && txt(c)));
  // Solo tablas de texto largo: las numéricas (dosis por peso…) o de celdas cortas se ven mejor como tabla
  const all = [...new Set(body.flat().filter(Boolean))].map(txt).filter(Boolean);
  const numeric = all.filter((x) => /^[\d\s.,–\-<>≥≤%/()+x×]+(mg|ml|kg|g|µg|mcg|ui)?[\s.,()]*$/i.test(x)).length;
  if (numeric > all.length * 0.35 || !all.some((x) => x.length > 60)) return null;
  const box = el('div', { class: 'ftq-cards' });
  let card = null, prev0 = null;
  const clone = (c) => { const s = el('span'); s.append(...[...c.childNodes].map((x) => x.cloneNode(true))); s.querySelectorAll('p').forEach((p, i) => { if (i) p.before(document.createElement('br')); p.replaceWith(...p.childNodes); }); return s; };
  for (const g of body) {
    const c0 = g[0];
    if (!card || (c0 !== prev0 && c0 && txt(c0))) {
      card = el('div', { class: 'ftq-card' }, c0 && txt(c0) ? el('div', { class: 'ftq-card-t' }, clone(c0)) : null);
      box.append(card); prev0 = c0;
    }
    const cells = [];
    for (let j = 1; j < ncol; j++) { const c = g[j]; if (c && c !== g[j - 1] && txt(c)) cells.push([j, c]); }
    if (!cells.length) continue;
    // Si la 2.ª columna es corta (frecuencia, dosis…), va como etiqueta delante del resto
    const [j1, c1] = cells[0];
    const short = j1 === 1 && txt(c1).length <= 28 && cells.length > 1;
    const vals = () => cells.slice(short ? 1 : 0).map(([j, c]) => el('div', { class: 'ftq-cval' },
      head && head[j] && txt(head[j]) && !short ? el('span', { class: 'ftq-clab' }, txt(head[j])) : null, clone(c)));
    if (short && card.lastChild?._c1 === c1) { card.lastChild.append(...vals()); continue; } // misma frecuencia (celda que abarca varias filas)
    const line = el('div', { class: 'ftq-crow' },
      short ? el('span', { class: 'ftq-ctag' }, txt(c1)) : null,
      ...vals());
    line._c1 = short ? c1 : null;
    card.append(line);
  }
  return box.childElementCount ? box : null;
}
/**
 * v2.32.0 → v2.33.0: ficha técnica de un medicamento: cabecera, «Completa», «Prospecto» y los apartados importantes en
 * fichas de colores; al tocar uno se lee aquí (se descarga de CIMA al abrirlo; no se guarda), con anterior/siguiente.
 */
/** v2.99.0: favorita desde dentro de la ficha técnica de un medicamento (marca, genérico o laboratorio). Misma clave que
 *  la estrella de la lista de medicamentos: la marca de la ficha si el nombre empieza por ella; si no, el nombre corto */
function ftFavKey(d, name) {
  const n = norm(name || '');
  const known = [...(d.brands || []), ...(d.brandFav || [])].filter((b) => n === norm(b) || n.startsWith(`${norm(b)} `)).sort((a, b) => b.length - a.length);
  return known[0] || String(name || '').replace(/\s+EFG\b/i, '').replace(/\s+\d.*$/, '').trim();
}
function ftFavBtn(d0, ft) {
  if (!ft?.name) return null;
  const d = store.drugs.get(d0.id) || d0;
  if (d.trashed || !store.drugs.has(d.id)) return null;
  const k = ftFavKey(d, ft.name);
  if (!k) return null;
  let on = (d.brandFav || []).some((f) => norm(f) === norm(k));
  // v2.99.4: solo una estrella pequeña encima del icono de la ficha (arriba a la izquierda de la tarjeta)
  const b = el('button', { type: 'button', class: `ftq-fav ${on ? 'on' : ''}`, 'aria-pressed': String(on), title: on ? `${k}: favorita (tocar para quitar)` : `Marcar ${k} como favorita`, 'aria-label': `Favorita: ${k}`,
    onclick: () => { on = !on; toggleBrandFav(store.drugs.get(d.id) || d, k, on); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); b.title = on ? `${k}: favorita (tocar para quitar)` : `Marcar ${k} como favorita`; if (curId === d.id) { renderPres(); renderBrands(); } } },
  icon('star'));
  return b;
}
function presFtSheet(d, ft, label, start) {
  const n = ft.n || nregOf(ft.url);
  const style = (sec) => FT_SEC_STYLE[sec] || ['file-text', 'gray'];
  const tiles = FT_SECTIONS.map(([sec, name], i) => {
    const [ic, tone] = style(sec);
    return el('button', { type: 'button', class: `ftq-tile t-${tone}`, onclick: () => show(i) },
      el('span', { class: 'ftq-ic' }, icon(ic)), el('span', { class: 'ftq-tn' }, name), el('span', { class: 'ftq-num' }, sec), el('span', { class: 'ftq-go' }, icon('chevron-right')));
  });
  const home = el('div', { class: 'ftq-home' },
    // v2.108.0: cabecera tipo documento: icono · nombre · ★ | laboratorio (1 línea) · Online
    el('div', { class: 'ftq-top' },
      el('div', { class: 'ftq-top-main' },
        el('span', { class: 'ftq-top-ic' }, icon('file-text')),
        el('div', { class: 'ftq-top-mid' },
          ...ftNameParts(ft.name || label || 'Ficha técnica', [label, n ? `Nº registro ${n}` : ''].filter(Boolean).join(' · '))),
        ftFavBtn(d, ft)),
      el('div', { class: 'ftq-top-foot' },
        ft.lab ? labTapPill(ft.lab) : el('span', { class: 'muted small ftq-top-nolab' }, n ? `Nº registro ${n}` : ''),
        cimaBtn(ft, 'ft-act ftq-online'))),
    el('div', { class: 'ftq-grid' }, ...tiles),
    el('p', { class: 'muted small ftq-note' }, `Ficha técnica autorizada (AEMPS)${n ? ` · Nº registro ${n}` : ''}. Se lee de CIMA al abrir cada apartado.`));
  const read = el('div', { class: 'ftq-read hidden' });
  const wrap = el('div', { class: 'ftq' }, home, read);
  const scrollTop = () => { const b = wrap.closest('.modal-body') || wrap.parentElement; if (b) b.scrollTop = 0; };
  // v2.42.0: Anterior / Siguiente junto a «Cerrar» (siempre a la vista), deslizar a los lados y flechas del teclado
  let cur = -1;
  const footNav = el('div', { class: 'ftq-footnav hidden' });
  function setFoot() {
    footNav.classList.toggle('hidden', cur < 0);
    if (cur < 0) return;
    const prev = cur > 0 ? FT_SECTIONS[cur - 1] : null, next = cur < FT_SECTIONS.length - 1 ? FT_SECTIONS[cur + 1] : null;
    footNav.replaceChildren(
      el('button', { type: 'button', class: 'btn ftq-fprev', disabled: !prev, title: prev ? `Anterior: ${prev[1]}` : '', 'aria-label': prev ? `Anterior: ${prev[1]}` : 'Anterior', onclick: () => prev && show(cur - 1, 'r') }, icon('chevron-left')),
      next ? el('button', { type: 'button', class: 'btn primary ftq-fnext', onclick: () => show(cur + 1, 'l') },
        el('span', { class: 'ftq-fn-t' }, el('small', {}, 'Siguiente'), el('span', {}, next[1])), icon('chevron-right'))
        : el('button', { type: 'button', class: 'btn ftq-fnext', onclick: back }, icon('layout-grid'), el('span', {}, ' Apartados')));
  }
  function back() { cur = -1; setFoot(); read.classList.add('hidden'); home.classList.remove('hidden'); scrollTop(); }
  // v2.44.0: deslizar en cualquier parte de la ventana (también en el espacio libre de abajo), no solo sobre el texto
  let sx = 0, sy = 0, sOk = false, swipeOn = null;
  const scrollsX = (t) => { const b = t.closest?.('.ftq-tbl, .ftq-toc, .ftq-dots, .ftq-tview, input, textarea'); return b && (!b.classList.contains('ftq-tbl') || b.scrollWidth > b.clientWidth + 2 || b.querySelector(':scope > table')?.scrollWidth > b.clientWidth + 2); };
  const onTs = (e) => { const t = e.touches[0]; sOk = cur >= 0 && e.touches.length === 1 && !scrollsX(e.target); sx = t.clientX; sy = t.clientY; };
  const onTe = (e) => {
    if (!sOk || cur < 0) return;
    sOk = false;
    if (String(window.getSelection?.() || '').trim()) return;
    const t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.6) { if (dx < 0 && cur < FT_SECTIONS.length - 1) show(cur + 1, 'l'); else if (dx > 0 && cur > 0) show(cur - 1, 'r'); }
  };
  const armSwipe = () => {
    const m = wrap.closest('.modal');
    if (!m || swipeOn === m) return;
    swipeOn = m;
    m.addEventListener('touchstart', onTs, { passive: true });
    m.addEventListener('touchend', onTe, { passive: true });
  };
  const onKey = (e) => {
    if (cur < 0 || e.target.closest?.('input, textarea')) return;
    if (e.key === 'ArrowRight' && cur < FT_SECTIONS.length - 1) { e.preventDefault(); show(cur + 1, 'l'); }
    if (e.key === 'ArrowLeft' && cur > 0) { e.preventDefault(); show(cur - 1, 'r'); }
  };
  async function show(i, dir) {
    cur = i; setFoot(); armSwipe();
    const [sec, name] = FT_SECTIONS[i];
    const [ic, tone] = style(sec);
    const body = el('div', { class: `ftq-body t-${tone}${dir ? ` slide-${dir}` : ''}` }, el('div', { class: 'ftq-loading' }, el('span', {}), el('span', {}), el('span', {})));
    // v2.43.0: cabecera fija al bajar (apartado ▾ para saltar a otro · posición · índice del apartado que se marca al leer)
    const pick = (e) => menu(e.currentTarget, FT_SECTIONS.map(([s2, n2], j) => ({ icon: style(s2)[0], label: `${s2} · ${n2}${j === i ? '  ✓' : ''}`, onClick: () => show(j) })));
    const tocRow = el('div', { class: 'ftq-toc hidden' });
    const stick = el('div', { class: `ftq-stick t-${tone}` },
      el('div', { class: 'ftq-rtop' },
        el('button', { type: 'button', class: 'ftq-back', title: 'Volver a los apartados', 'aria-label': 'Volver a los apartados', onclick: back }, icon('chevron-left'), el('span', {}, 'Apartados')),
        el('span', { class: 'ftq-rname' }, ft.name || '')),
      el('button', { type: 'button', class: `ftq-rhead t-${tone}`, title: 'Ir a otro apartado', onclick: pick },
        el('span', { class: 'ftq-ic' }, icon(ic)), el('span', { class: 'ftq-num' }, sec), el('b', {}, name),
        el('span', { class: 'ftq-pos' }, `${i + 1}/${FT_SECTIONS.length}`), el('span', { class: 'ftq-chev' }, icon('chevron-down'))),
      el('div', { class: 'ftq-dots', 'aria-hidden': 'true' }, ...FT_SECTIONS.map((_, j) => el('button', { type: 'button', tabindex: '-1', class: `ftq-dot${j === i ? ' on' : ''}`, title: FT_SECTIONS[j][1], onclick: () => show(j) }))),
      tocRow);
    read.replaceChildren(stick, body);
    home.classList.add('hidden');
    read.classList.remove('hidden');
    scrollTop();
    // v2.110.0: 1) CIMA; si no responde, 2) la copia guardada en Dr.Folio; un fallo al ordenar el texto ya no se confunde con uno de conexión
    let html = null, copy = null, netErr = null;
    try {
      html = await ftSection(n, sec, fetch, { titles: true });
      ftCacheSave(n, ftDateOf(d, n)); // la primera vez: guarda los 11 apartados para los dispositivos que no llegan a CIMA
    } catch (e) {
      netErr = e;
      const c = await ftCacheDoc(n);
      if (c?.secs && typeof c.secs[sec] === 'string') { html = c.secs[sec]; copy = c; }
    }
    if (cur !== i) return;
    if (html == null) {
      console.warn('CIMA', netErr);
      const pdf = n ? `https://cima.aemps.es/cima/pdfs/ft/${n}/FT_${n}.pdf` : '';
      const on = navigator.onLine;
      body.replaceChildren(el('div', { class: 'ftq-err' }, icon(on ? 'circle-alert' : 'wifi-off'),
        el('div', {},
          el('b', {}, on ? 'No se ha podido conectar con CIMA desde aquí' : 'Sin conexión'),
          el('p', { class: 'small' }, on
            ? 'Y aún no hay copia guardada de esta ficha técnica. Se guarda sola en cuanto la abras en un dispositivo que sí conecte (por ejemplo, el móvil); después se leerá aquí. Mientras, ábrela en CIMA:'
            : 'Conéctate y vuelve a intentarlo.'),
          el('div', { class: 'ftq-err-acts' },
            on ? el('button', { type: 'button', class: 'btn sm', onclick: () => show(i) }, icon('rotate-ccw'), ' Reintentar') : null,
            ft.url ? el('a', { class: 'btn sm primary', href: ft.url, target: '_blank', rel: 'noopener noreferrer' }, icon('external-link'), ' Ficha técnica (web)') : null,
            pdf ? el('a', { class: 'btn sm', href: pdf, target: '_blank', rel: 'noopener noreferrer' }, icon('file-text'), ' En PDF') : null))));
      return;
    }
    const doc = new DOMParser().parseFromString(sanitize(html || ''), 'text/html').body;
    if (!doc.textContent.trim()) { body.replaceChildren(el('p', { class: 'muted small' }, 'Este apartado está vacío en la ficha técnica.')); return; }
    let subs = [];
    try {
      subs = ftPretty(doc, name, (s) => { const j = FT_SECTIONS.findIndex((x) => x[0] === s); if (j >= 0) show(j); else openExt(ft.url); }, sec);
    } catch (e) {
      console.warn('ftPretty', n, sec, e); // se enseña el texto tal cual
      doc.replaceChildren(...new DOMParser().parseFromString(sanitize(html || ''), 'text/html').body.childNodes);
      doc.querySelectorAll('[style]').forEach((x) => x.removeAttribute('style'));
      subs = [];
    }
    const note = copy ? el('p', { class: 'ftq-copy small' }, icon('hard-drive'), ` Copia guardada en Dr.Folio (leída de CIMA el ${new Date(copy.at).toLocaleDateString('es-ES')}): desde aquí no se puede conectar con CIMA.`) : null;
    body.replaceChildren(...[note, ...doc.childNodes].filter(Boolean));
    if (subs.length >= 2) {
      const scroller = wrap.closest('.modal-body') || wrap.parentElement;
      const target = (h) => h.closest('.ftq-blk') || h;
      const chips = subs.map((h) => el('button', { type: 'button', class: `ftq-tocb${h.dataset.tone ? ` t-${h.dataset.tone}` : ''}`,
        onclick: () => { const t = target(h); scroller.scrollTo({ top: t.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop - stick.offsetHeight - 6, behavior: 'smooth' }); } }, h.textContent));
      tocRow.replaceChildren(...chips);
      tocRow.classList.remove('hidden');
      // Marca en el índice el subapartado que se está leyendo
      const spy = () => {
        if (!read.isConnected || read.classList.contains('hidden')) { scroller.removeEventListener('scroll', spy); return; }
        const lim = stick.getBoundingClientRect().bottom + 12;
        let k = -1;
        subs.forEach((h, j) => { if (target(h).getBoundingClientRect().top <= lim) k = j; });
        chips.forEach((c, j) => c.classList.toggle('on', j === k));
        if (k >= 0) { const c = chips[k]; const r = c.getBoundingClientRect(), b = tocRow.getBoundingClientRect(); if (r.left < b.left || r.right > b.right) tocRow.scrollTo({ left: c.offsetLeft - 20, behavior: 'smooth' }); }
      };
      scroller.addEventListener('scroll', spy, { passive: true });
    }
  }
  const done = modal({
    title: 'Ficha técnica', cls: 'dsheet ftq-modal', autofocus: false,
    body: [wrap],
    actions: [{ label: 'Cerrar', value: undefined }]
  });
  wrap.closest('.modal')?.querySelector('.modal-foot')?.prepend(footNav);
  document.addEventListener('keydown', onKey);
  Promise.resolve(done).finally(() => document.removeEventListener('keydown', onKey));
  if (start) { const i = FT_SECTIONS.findIndex((x) => x[0] === start); if (i >= 0) show(i); }
}
function resRow(r, from = null, d = null) {
  const meta = [r.url ? domainOf(r.url) : `PDF${r.fileSize ? ` · ${formatBytes(r.fileSize)}` : ''}`, r.note].filter(Boolean).join(' · ');
  return el('div', { class: 'res-row' },
    resOpener(r, { class: 'res-main', title: r.url || r.fileName || '' },
      el('span', { class: 'res-ic' }, icon(isPdfRes(r) && r.kind !== 'calc' ? 'file-text' : kindIcon(r.kind))),
      el('span', { class: 'res-txt' },
        el('span', { class: 'res-title' }, r.title || domainOf(r.url) || 'Sin título', r.year ? el('span', { class: 'res-year' }, ` · ${r.year}`) : null),
        meta ? el('span', { class: 'res-meta' }, meta) : null,
        from ? el('span', { class: 'res-from' }, `De la carpeta ${from.name}`) : null)),
    d && r.kind === 'ft' && nregOf(r.url) ? el('button', { class: 'icon-btn res-copy', type: 'button', title: 'Leer apartados aquí', 'aria-label': 'Leer los apartados de la ficha técnica aquí',
      onclick: () => presFtSheet(d, { n: nregOf(r.url), name: r.note || r.title, url: r.url, pr: (d.presFt || []).find((x) => x.n === nregOf(r.url))?.pr || '' }, r.note || 'Ficha técnica') }, icon('book-open')) : null,
    d && !from && isAutoFt(r) ? el('button', { class: 'icon-btn res-copy', type: 'button', title: 'Buscar otra vez en CIMA', 'aria-label': 'Buscar otra vez la ficha técnica en CIMA',
      onclick: (e) => lookupFt(d.id, e.currentTarget) }, icon('rotate-ccw')) : null,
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
