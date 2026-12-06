// Maletín (v1.60.0, nombre provisional): lo que llevas en el maletín o la mochila (fármacos y material) y sus caducidades.
// Vistas (sección de primer nivel, como Escalas): #/maletin (tus maletines) · #/maletin/ID (un maletín) · #/maletin/avisos (todo lo
// que caduca o falta). La lógica sin DOM está en kits.js. Sin notificaciones push: solo avisos dentro de la app (Inicio y aquí).
import { writeBatch } from '../vendor/libs.js';
import { db } from './db.js';
import { store, put, patch, remove, newId, ref, commitBatch } from './store.js';
import { el, $, norm, download, debounce } from './util.js';
import { icon } from './icons.js';
import { toast, undoToast, modal, menu, prompt, confirm, picker, colorPicker } from './ui.js';
import { liveDrugs, drugMatches, rankDrugs, drugByName, drugByBase } from './drugbody.js';
import {
  EXP_STATES, MONTH_NAMES, parseExp, fmtExp, longExp, expStatus, itemState, needsRestock, summarize, sortItems, groupByPlace,
  groupByMonth, missingFromTemplate, restockText, inventoryText, itemMatches, itemLabel, isChecked, validExp
} from './kits.js';
import { KIT_TEMPLATES, CONDS, condOf, condList, templateItems, templateFromKit } from './kittemplates.js';

const KIT_COLORS = ['#dc2626', '#ea580c', '#ca8a04', '#16a34a', '#0e7490', '#2563eb', '#7c3aed', '#db2777', '#475569'];
const FILTERS = [
  { id: 'all', name: 'Todos' },
  { id: 'expired', name: 'Caducados' },
  { id: 'd30', name: '< 30 días' },
  { id: 'd90', name: '< 90 días' },
  { id: 'missing', name: 'Faltan' },
  { id: 'cond', name: 'Conservación' }
];
const SORTS = [['place', 'Apartados'], ['exp', 'Caducidad (calendario)'], ['name', 'A-Z']];
const LS_SORT = 'drfolio.kitSort';
// v1.91.0: apartados abiertos solo mientras estás en el maletín (al salir y volver, cerrados) y de uno en uno
const openMem = new Map(); // kitId → Set de apartados abiertos
try { localStorage.removeItem('drfolio.kitOpen'); } catch { /* nada */ }
function openSet(k) { if (!openMem.has(k.id)) openMem.set(k.id, new Set()); return openMem.get(k.id); }
function saveOpen(kitId, set) { openMem.set(kitId, new Set(set)); }

const V = { kitId: null, q: '', filter: 'all', aFilter: 'all', flash: null, built: false };
let ctx = { open: () => {}, close: () => {}, copy: async () => {}, openDrug: () => {} };

/** ctx: { open(id|'avisos'|null, {flash}), close(), copy(texto, botón), openDrug(id) } */
export function initKits(c) { ctx = { ...ctx, ...c }; }

// ---------- Datos ----------
const byName = (a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'es', { sensitivity: 'base', numeric: true });
export const liveKits = () => [...store.kits.values()].sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || byName(a, b));
const itemsOf = (kitId) => [...store.kitItems.values()].filter((it) => it.kitId === kitId);
/** Elementos de maletines que existen (los de un maletín borrado a medias no cuentan) */
const allItems = () => [...store.kitItems.values()].filter((it) => store.kits.has(it.kitId));
const dayOf = (ms) => new Date(ms).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
const loaded = () => !!(store.loaded.kits && store.loaded.kitItems);
const kitColor = (k) => k?.color || 'var(--accent)';

/** Avisos (para Inicio y la tarjeta del módulo): caducados + < 30 días + lo que falta */
export function kitAlerts() { return loaded() ? summarize(allItems()) : null; }
export const kitAlertCount = () => kitAlerts()?.alerts || 0;

/** Aviso de Inicio: «3 elementos caducan pronto» → lleva a la lista de avisos (o null) */
export function kitHomeAlert() {
  const s = kitAlerts();
  if (!s || !s.alerts) return null;
  const head = s.soon
    ? `${s.soon} elemento${s.soon === 1 ? '' : 's'} ${s.expired && !s.d30 ? (s.soon === 1 ? 'caducado' : 'caducados') : s.soon === 1 ? 'caduca pronto' : 'caducan pronto'}`
    : `${s.missing} elemento${s.missing === 1 ? '' : 's'} por reponer`;
  const bits = [];
  if (s.expired && s.d30) bits.push(`${s.expired} caducado${s.expired === 1 ? '' : 's'}`, `${s.d30} en < 30 días`);
  if (s.soon && s.missing) bits.push(`${s.missing} por reponer`);
  return el('button', { class: `kt-home-alert ${s.expired ? 'st-expired' : 'st-d30'}`, type: 'button', onclick: () => ctx.open('avisos') },
    icon('briefcase-medical'), el('span', { class: 'kt-ha-t' }, el('b', {}, `Maletín: ${head}`), bits.length ? el('small', {}, bits.join(' · ')) : null),
    el('span', { class: 'kt-ha-go' }, 'Ver'));
}

// ---------- Buscar ----------
export function kitSearch(words) {
  return allItems().filter((it) => itemMatches(it, words, store.kits.get(it.kitId)?.name || ''))
    .sort((a, b) => byName(a, b));
}
export function kitItemCard(it, { onOpen }) {
  const k = store.kits.get(it.kitId);
  const st = itemState(it);
  const open = () => onOpen(it);
  return el('div', { class: `note-card kt-card-s lv-${st.level}`, role: 'button', tabindex: '0', onclick: open, onkeydown: (e) => { if (e.key === 'Enter') open(); } },
    el('div', { class: 't' }, el('span', {}, itemLabel(it))),
    el('div', { class: 's' }, [`${it.have || 0}/${it.qty || 0}`, validExp(it.exp) ? `cad. ${fmtExp(it.exp)}${st.key === 'expired' ? ' (caducado)' : ''}` : '', it.lot ? `lote ${it.lot}` : '']
      .filter(Boolean).join(' · ')),
    el('div', { class: 'm' }, icon('briefcase-medical'), el('span', {}, `Maletín · ${k?.name || ''}`)));
}

// ---------- Estado de la sección ----------
/** Olvida la búsqueda y los filtros (al salir o al volver a Inicio) */
export function clearKits() {
  V.q = ''; V.filter = 'all'; V.aFilter = 'all'; V.flash = null;
  openMem.clear();
  const i = document.getElementById('kt-search');
  if (i) i.value = '';
}
/** Se muestra la sección. id = maletín, 'avisos' o null (lista de maletines). flash = elemento a resaltar */
export function kitsShown(id, { flash = null } = {}) {
  build();
  if ((id || null) !== V.kitId) { openMem.clear(); V.q = ''; V.filter = 'all'; $('#kt-scroll').scrollTop = 0; const i = $('#kt-search'); if (i) i.value = ''; }
  V.kitId = id || null;
  if (flash) V.flash = flash;
  renderKits();
}
export function setKitFlash(itemId) { V.flash = itemId; }
const shown = () => document.getElementById('app')?.dataset.section === 'kits';
/** Llamar cuando cambian kits o kitItems */
export const kitsChanged = debounce(() => { if (V.built && shown()) renderKits(); }, 60);

// ---------- Índice de apartados: marca el apartado que se está viendo (v1.62.0) ----------
let spyHold = 0;
function markCurrent(id) {
  const chips = document.querySelectorAll('#kt-list .kt-ichip');
  let cur = null;
  chips.forEach((c) => { const on = c.dataset.sec === id; c.classList.toggle('cur', on); if (on) cur = c; });
  if (!cur) return;
  const bar = cur.parentElement, r = cur.getBoundingClientRect(), b = bar.getBoundingClientRect();
  if (r.left < b.left || r.right > b.right) bar.scrollTo({ left: bar.scrollLeft + r.left - b.left - (b.width - r.width) / 2, behavior: 'smooth' });
}
const spy = debounce(() => {
  if (Date.now() < spyHold) return;
  const idx = document.querySelector('#kt-list .kt-index');
  if (!idx) return;
  const lim = idx.getBoundingClientRect().bottom + 12;
  let cur = null;
  for (const g of document.querySelectorAll('#kt-list .kt-sec-g')) { if (g.getBoundingClientRect().top <= lim) cur = g.id; else break; }
  markCurrent(cur || document.querySelector('#kt-list .kt-sec-g')?.id);
}, 80);

// ---------- Estructura ----------
function build() {
  if (V.built) return;
  V.built = true;
  $('#kits').replaceChildren(
    el('div', { class: 'home-head kt-head' },
      el('button', { class: 'icon-btn kt-back', type: 'button', id: 'kt-back', 'aria-label': 'Volver', title: 'Volver', onclick: () => ctx.close() }, icon('arrow-left')),
      el('h2', { id: 'kt-title' }),
      el('span', { class: 'spacer' }),
      el('div', { class: 'kt-actions', id: 'kt-actions' })),
    el('div', { class: 'kt-tabs hidden', id: 'kt-tabs', role: 'tablist', 'aria-label': 'Maletines' }),
    el('div', { class: 'kt-scroll', id: 'kt-scroll', onscroll: () => spy() }, el('div', { class: 'kt-inner', id: 'kt-inner' })),
    el('div', { class: 'kt-bar hidden', id: 'kt-bar' }));
}

/** v1.61.0: la v1.60.0 guardaba «12/(año + 12)» como caducidad al guardar un elemento sin fecha
 *  (el editor dejaba elegidos el último mes y el último año). Se quita una vez, con datos del servidor. */
const LS_EXPFIX = 'drfolio.kitExpFix';
function fixBogusExp() {
  if (store.fromCache.kitItems || !loaded()) return;
  fixGlucose();
  if (localStorage.getItem(LS_EXPFIX)) return;
  localStorage.setItem(LS_EXPFIX, '1');
  const bad = [...store.kitItems.values()].filter((it) => {
    const y = new Date(Number(it.updatedAt) || 0).getFullYear();
    return it.exp === `${y + 12}-12` || it.exp === `${y + 11}-12`;
  });
  for (let i = 0; i < bad.length; i += 400) {
    const b = writeBatch(db);
    bad.slice(i, i + 400).forEach((it) => b.update(ref('kitItems', it.id), { exp: '' }));
    commitBatch(b);
  }
  if (bad.length) toast(`Maletín: quitada una caducidad que no era real en ${bad.length} elemento${bad.length === 1 ? '' : 's'}`, '', 4000);
}

/** v1.61.1: en la plantilla rural el suero glucosado es al 5 % (en la v1.61.0 llevaba una nota para comprobarlo) */
const OLD_GLU_NOTE = 'En la lista pone «50 % 100 cc»: comprueba si es al 5 %';
function fixGlucose() {
  const bad = [...store.kitItems.values()].filter((it) => it.name === 'Suero glucosado' && it.note === OLD_GLU_NOTE);
  if (!bad.length) return;
  const b = writeBatch(db);
  bad.slice(0, 400).forEach((it) => b.update(ref('kitItems', it.id), { name: 'Suero glucosado 5 %', note: '' }));
  commitBatch(b);
}

export function renderKits() {
  if (!V.built) return;
  fixBogusExp();
  const kit = V.kitId && V.kitId !== 'avisos' ? store.kits.get(V.kitId) : null;
  $('#kits').classList.toggle('in-kit', !!V.kitId);
  renderTabs();
  if (!loaded()) {
    setHead('Maletín', []);
    $('#kt-inner').replaceChildren(el('div', { class: 'list-empty' }, 'Cargando…'));
    setBar(null);
    return;
  }
  if (V.kitId === 'avisos') renderAlerts();
  else if (kit) renderKit(kit);
  else if (V.kitId) { // recién creado (aún no ha llegado) o eliminado en otro dispositivo
    setHead('Maletín', []);
    $('#kt-inner').replaceChildren(el('div', { class: 'kt-empty' }, el('p', {}, 'Este maletín no está (¿se eliminó?).'),
      el('button', { class: 'btn', type: 'button', onclick: () => ctx.close() }, 'Ver mis maletines')));
    setBar(null);
  } else renderRoot();
  if (V.flash) {
    const id = V.flash; V.flash = null;
    setTimeout(() => {
      const row = document.querySelector(`#kt-inner [data-item="${CSS.escape(id)}"]`);
      if (!row) return;
      row.scrollIntoView({ behavior: 'smooth', block: 'center' });
      row.classList.add('flash');
      setTimeout(() => row.classList.remove('flash'), 1600);
    }, 60);
  }
}

/** Pestañas: Todos · cada maletín (con nº de avisos) · ＋ */
function renderTabs() {
  const box = $('#kt-tabs');
  const kits = loaded() ? liveKits() : [];
  if (!kits.length || V.kitId === 'avisos') { box.classList.add('hidden'); box.replaceChildren(); return; }
  box.classList.remove('hidden');
  const tab = (on, label, onclick, extra = {}) => el('button', { class: `kt-tab ${on ? 'on' : ''}`, type: 'button', role: 'tab', 'aria-selected': String(on), onclick, ...extra }, ...label);
  // v1.64.0: botón que despliega la lista de maletines (además de deslizar las pestañas)
  const pick = el('button', {
    class: 'kt-tab kt-tab-menu', type: 'button', title: 'Elegir maletín', 'aria-label': 'Elegir maletín', 'aria-haspopup': 'menu',
    onclick: (e) => menu(e.currentTarget, [
      { icon: 'layout-grid', label: `Todos${!V.kitId ? ' ✓' : ''}`, onClick: () => ctx.open(null) },
      ...kits.map((k) => { const a = summarize(itemsOf(k.id)).alerts; return { icon: 'briefcase-medical', label: `${k.name || 'Maletín'}${a ? ` · ⚠ ${a}` : ''}${V.kitId === k.id ? ' ✓' : ''}`, onClick: () => ctx.open(k.id) }; }),
      '-', { icon: 'plus', label: 'Nuevo maletín', onClick: () => newKit() }])
  }, icon('chevron-down'));
  box.replaceChildren(pick,
    tab(!V.kitId, [icon('layout-grid'), el('span', {}, 'Todos')], () => ctx.open(null)),
    ...kits.map((k) => {
      const a = summarize(itemsOf(k.id)).alerts;
      return tab(V.kitId === k.id, [el('span', { class: 'kt-dot', style: { '--kc': kitColor(k) } }), el('span', {}, k.name || 'Maletín'),
        a ? el('span', { class: 'kt-tab-n', title: `${a} por cambiar o reponer` }, String(a)) : null], () => ctx.open(k.id), { dataset: { kit: k.id } });
    }),
    el('button', { class: 'kt-tab kt-tab-add', type: 'button', 'aria-label': 'Nuevo maletín', title: 'Nuevo maletín', onclick: () => newKit() }, icon('plus')));
  const on = box.querySelector('.kt-tab.on');
  if (on) requestAnimationFrame(() => { const r = on.getBoundingClientRect(), b = box.getBoundingClientRect(); if (r.left < b.left || r.right > b.right) on.scrollIntoView({ block: 'nearest', inline: 'center' }); });
}

function setHead(title, actions, color = null) {
  $('#kt-title').replaceChildren(color ? el('span', { class: 'kt-dot', style: { '--kc': color } }) : icon('briefcase-medical'), el('span', {}, title));
  $('#kt-actions').replaceChildren(...actions.filter(Boolean));
}
function setBar(nodes) {
  const bar = $('#kt-bar');
  if (!nodes) { bar.replaceChildren(); bar.className = 'kt-bar hidden'; return; }
  bar.className = 'kt-bar';
  bar.replaceChildren(...[nodes].flat().filter(Boolean));
}

// ---------- Lista de maletines ----------
function statChips(s, { compact = false } = {}) {
  const c = (key, n, txt) => (n ? el('span', { class: `kt-chip st-${key}` }, `${n} ${txt}`) : null);
  const chips = [
    c('expired', s.expired, s.expired === 1 ? 'caducado' : 'caducados'),
    c('d30', s.d30, '< 30 días'),
    c('d90', s.d90, '< 90 días'),
    c('missing', s.missing, s.missing === 1 ? 'falta' : 'faltan')
  ].filter(Boolean);
  if (!chips.length && s.total && !compact) chips.push(el('span', { class: 'kt-chip st-ok' }, icon('check'), ' Todo en orden'));
  return chips;
}
function reviewText(k) {
  if (k.reviewAt) return el('span', { class: 'kt-rv on' }, icon('clipboard-check'), ' Revisión en curso');
  if (!k.lastReviewAt) return el('span', { class: 'kt-rv muted' }, 'Sin revisar');
  const days = Math.floor((Date.now() - k.lastReviewAt) / 86400000);
  return el('span', { class: `kt-rv ${days > 30 ? 'old' : 'muted'}` }, icon('clipboard-check'),
    ` Revisado el ${dayOf(k.lastReviewAt)}${k.lastReviewTotal ? ` (${k.lastReviewDone || 0}/${k.lastReviewTotal})` : ''}`);
}

function renderRoot() {
  setHead('Maletín', [
    el('button', { class: 'btn primary sm kt-new', type: 'button', onclick: () => newKit() }, icon('plus'), ' Maletín')
  ]);
  const kits = liveKits();
  const all = summarize(allItems());
  const out = [];
  const alert = kitHomeAlert();
  if (alert) out.push(alert);
  if (!kits.length) {
    out.push(el('div', { class: 'kt-empty' },
      el('p', { class: 'big' }, icon('briefcase-medical')),
      el('p', {}, 'Controla lo que llevas en el maletín o la mochila: fármacos, material, cantidades y caducidades.'),
      el('p', { class: 'muted small' }, 'Empieza con un tipo de maletín ya rellenado (luego lo cambias todo) o con uno vacío:'),
      el('div', { class: 'kt-tpl-btns' }, ...KIT_TEMPLATES.map((t) => el('button', { class: 'kt-tpl-btn', type: 'button', onclick: () => newKit(t.id) },
        icon(t.icon), el('span', {}, el('b', {}, t.name), el('small', {}, `${templateItems(t).length} elementos`)))),
      el('button', { class: 'kt-tpl-btn', type: 'button', onclick: () => newKit('') }, icon('plus'), el('span', {}, el('b', {}, 'Vacío'), el('small', {}, 'Lo rellenas tú'))))));
  } else {
    out.push(el('div', { class: 'kt-kits' }, ...kits.map((k) => {
      const items = itemsOf(k.id);
      const s = summarize(items);
      return el('div', { class: 'kt-kit', style: { '--kc': kitColor(k) } },
        el('button', { class: 'kt-kit-main', type: 'button', onclick: () => ctx.open(k.id) },
          el('span', { class: 'kt-kit-n' }, k.name || 'Maletín'),
          el('span', { class: 'kt-kit-c muted' }, `${items.length} elemento${items.length === 1 ? '' : 's'}`),
          el('span', { class: 'kt-chips' }, ...statChips(s)),
          reviewText(k)),
        el('button', { class: 'icon-btn kt-kit-more', type: 'button', 'aria-label': `Opciones de ${k.name}`, title: 'Opciones', onclick: (e) => kitMenu(e.currentTarget, k) }, icon('ellipsis')));
    })));
  }
  $('#kt-inner').replaceChildren(...out);
  setBar(kits.length && all.alerts ? [
    el('span', { class: 'kt-bar-t' }, `${all.alerts} por cambiar o reponer`),
    el('button', { class: 'btn primary', type: 'button', onclick: () => openRestock(kits.map((k) => k.id)) }, icon('copy'), el('span', {}, ' Lista de reposición'))
  ] : null);
}

// ---------- Un maletín ----------
function filterOk(it, f) {
  if (f === 'all') return true;
  if (f === 'cond') return condList(it.cond).length > 0;
  const st = itemState(it);
  return f === 'missing' ? st.missing > 0 : st.key === f;
}
function counts(items) {
  const s = summarize(items);
  return { all: s.total, expired: s.expired, d30: s.d30, d90: s.d90, missing: s.missing, cond: items.filter((it) => condList(it.cond).length).length };
}

function renderKit(k) {
  const items = itemsOf(k.id);
  const sort = localStorage.getItem(LS_SORT) || 'place';
  const words = norm(V.q.trim()).split(/\s+/).filter(Boolean);
  const shownItems = sortItems(items.filter((it) => filterOk(it, V.filter) && (!words.length || itemMatches(it, words))), sort);
  const review = !!k.reviewAt;
  setHead(k.name || 'Maletín', [
    el('button', { class: 'btn primary sm kt-add', type: 'button', onclick: () => editItem(k.id, null) }, icon('plus'), el('span', {}, ' Elemento')),
    el('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Opciones del maletín', title: 'Opciones', onclick: (e) => kitMenu(e.currentTarget, k) }, icon('ellipsis'))
  ], kitColor(k));
  const c = counts(items);
  const chip = (f) => el('button', {
    class: `find-chip kt-f-${f.id} ${V.filter === f.id ? 'on' : ''}`, type: 'button', role: 'tab', 'aria-selected': String(V.filter === f.id),
    onclick: () => { V.filter = f.id; renderKits(); }
  }, f.name, el('span', { class: 'n' }, c[f.id]));
  const search = el('input', {
    type: 'search', id: 'kt-search', placeholder: 'Buscar', autocomplete: 'off', value: V.q, 'aria-label': 'Buscar en el maletín',
    oninput: (e) => { V.q = e.target.value; renderListOnly(); }
  });
  const sortSel = el('select', { class: 'kt-sort', 'aria-label': 'Ordenar', title: 'Ordenar', onchange: (e) => { localStorage.setItem(LS_SORT, e.target.value); renderKits(); } },
    ...SORTS.map(([v, l]) => el('option', { value: v, selected: v === sort }, l)));
  const out = [
    el('div', { class: 'kt-info muted small' }, `${items.length} elemento${items.length === 1 ? '' : 's'} · `, reviewText(k)),
    items.length ? el('div', { class: 'kt-tools' },
      el('div', { class: 'kt-tools-row' }, search, sortSel),
      el('div', { class: 'find-filters kt-filters', role: 'tablist', 'aria-label': 'Filtrar' }, ...FILTERS.filter((f) => f.id === 'all' || c[f.id] || V.filter === f.id).map(chip))) : null,
    el('div', { id: 'kt-list' })
  ];
  $('#kt-inner').replaceChildren(...out.filter(Boolean));
  renderListOnly(k, shownItems, sort, items.length);
  // Barra de abajo: revisión en curso, o Revisión + Reposición
  if (review) {
    const done = items.filter((it) => isChecked(it, k)).length;
    setBar([
      el('div', { class: 'kt-rvbar' },
        el('b', {}, `Revisión: ${done} de ${items.length}`),
        el('span', { class: 'kt-prog' }, el('span', { style: { width: `${items.length ? Math.round(100 * done / items.length) : 0}%` } }))),
      el('button', { class: 'btn', type: 'button', onclick: () => cancelReview(k) }, 'Cancelar'),
      el('button', { class: 'btn primary', type: 'button', onclick: () => finishReview(k) }, icon('check'), el('span', {}, ' Terminar'))
    ]);
  } else if (items.length) {
    const s = summarize(items);
    setBar([
      el('button', { class: 'btn', type: 'button', onclick: () => startReview(k) }, icon('clipboard-check'), el('span', {}, ' Revisión')),
      el('span', { class: 'spacer' }),
      el('button', { class: `btn ${s.alerts ? 'primary' : ''}`, type: 'button', onclick: () => openRestock([k.id]) }, icon('copy'),
        el('span', {}, ` Reposición${s.alerts ? ` (${s.alerts})` : ''}`))
    ]);
  } else setBar(null);
}

/** Repinta solo la lista (al escribir en el buscador no se pierde el foco) */
function renderListOnly(k = store.kits.get(V.kitId), list = null, sort = localStorage.getItem(LS_SORT) || 'place', total = null) {
  if (!k) return;
  const items = itemsOf(k.id);
  if (!list) {
    const words = norm(V.q.trim()).split(/\s+/).filter(Boolean);
    list = sortItems(items.filter((it) => filterOk(it, V.filter) && (!words.length || itemMatches(it, words))), sort);
  }
  total = total ?? items.length;
  const box = $('#kt-list');
  if (!box) return;
  if (!total) {
    box.replaceChildren(el('div', { class: 'kt-empty' },
      el('p', {}, 'Este maletín está vacío.'),
      el('p', { class: 'muted small' }, 'Añade cada fármaco o material con lo que debe haber, lo que hay y su caducidad. Al escribir el nombre te propone las fichas del Vademécum.'),
      el('button', { class: 'btn primary', type: 'button', onclick: () => editItem(k.id, null) }, icon('plus'), ' Añadir el primero')));
    return;
  }
  if (!list.length) { box.replaceChildren(el('div', { class: 'list-empty' }, V.q.trim() ? `Sin resultados para «${V.q.trim()}».` : 'Nada con este filtro.')); return; }
  const rows = (arr) => arr.map((it) => itemRow(it, k));
  const review = !!k.reviewAt;
  if (sort === 'place') {
    const groups = groupByPlace(list, k.sections || []);
    if (groups.length < 2) {
      box.replaceChildren(...groups.map((g) => el('div', { class: 'kt-group' },
        g.place ? el('div', { class: 'kt-gh' }, g.place, el('span', { class: 'n' }, g.items.length)) : null, ...rows(g.items))));
      return;
    }
    // Varios apartados: índice fijo arriba (saltar a uno) y apartados plegables (v1.62.0)
    const narrowed = V.filter !== 'all' || !!V.q.trim(); // buscando o filtrando: todo abierto
    const open = openSet(k);
    const flashGroup = V.flash ? groups.find((g) => g.items.some((it) => it.id === V.flash))?.place : null;
    if (flashGroup != null && !open.has(flashGroup)) { open.clear(); open.add(flashGroup); }
    const isOpen = (g) => narrowed || open.has(g.place);
    const keyOf = (g) => `kt-sec-${groups.indexOf(g)}`;
    const alertsOf = (g) => summarize(g.items);
    const badge = (s) => (s.expired || s.d30 || s.missing ? el('span', { class: `kt-sec-alert ${s.expired ? 'st-expired' : 'st-d30'}`, title: [s.expired && `${s.expired} caducado${s.expired === 1 ? '' : 's'}`, s.d30 && `${s.d30} en < 30 días`, s.missing && `${s.missing} con faltas`].filter(Boolean).join(' · ') }, String(s.alerts)) : null);
    const jump = (g) => {
      if (!isOpen(g)) { open.clear(); open.add(g.place); renderListOnly(); }
      requestAnimationFrame(() => {
        const sec = document.getElementById(keyOf(g));
        const idx = document.querySelector('#kt-list .kt-index');
        const sc = $('#kt-scroll');
        if (!sec || !sc) return;
        markCurrent(keyOf(g));
        spyHold = Date.now() + 900;
        sc.scrollTo({ top: sc.scrollTop + sec.getBoundingClientRect().top - sc.getBoundingClientRect().top - (idx?.offsetHeight || 0) - 6, behavior: 'smooth' });
      });
    };
    const allOpen = groups.every(isOpen);
    // v1.64.0: además de deslizar los chips, un botón abre la lista de todos los apartados (desplegable)
    const listBtn = el('button', {
      class: 'kt-index-menu', type: 'button', title: 'Ver todos los apartados', 'aria-label': 'Ver todos los apartados', 'aria-haspopup': 'menu',
      onclick: (e) => menu(e.currentTarget, groups.map((g) => {
        const s = alertsOf(g);
        const warn = [s.expired && `${s.expired} cad.`, s.d30 && `${s.d30} < 30 d`, s.missing && `${s.missing} faltan`].filter(Boolean).join(' · ');
        return { icon: isOpen(g) ? 'chevron-down' : 'chevron-right', label: `${g.place || 'Sin apartado'} (${g.items.length})${warn ? ` · ⚠ ${warn}` : ''}`, onClick: () => jump(g) };
      }))
    }, icon('list'), el('span', {}, 'Apartados'), icon('chevron-down'));
    const index = el('nav', { class: 'kt-index', 'aria-label': 'Apartados' }, listBtn,
      el('div', { class: 'kt-index-chips' }, ...groups.map((g) => {
        const s = alertsOf(g);
        return el('button', { class: `kt-ichip ${isOpen(g) ? 'open' : ''}`, type: 'button', dataset: { sec: keyOf(g) }, onclick: () => jump(g), title: `Ir a «${g.place || 'Sin apartado'}»` },
          el('span', { class: 'kt-ichip-t' }, g.place || 'Sin apartado'), el('span', { class: 'n' }, g.items.length), badge(s));
      })),
      narrowed ? null : el('button', {
        class: 'kt-index-all', type: 'button', title: allOpen ? 'Plegar todos los apartados' : 'Desplegar todos los apartados',
        onclick: () => { saveOpen(k.id, new Set(allOpen ? [] : groups.map((g) => g.place))); renderListOnly(); }
      }, icon(allOpen ? 'chevrons-down-up' : 'chevrons-up-down'), el('span', {}, allOpen ? 'Plegar' : 'Desplegar')));
    box.replaceChildren(index, ...groups.map((g) => {
      const on = isOpen(g);
      const s = alertsOf(g);
      const need = g.items.length;
      const done = review ? g.items.filter((it) => isChecked(it, k)).length : null;
      return el('section', { class: `kt-group kt-sec-g ${on ? 'open' : 'closed'}`, id: keyOf(g) },
        el('button', {
          class: 'kt-gh kt-sgh', type: 'button', 'aria-expanded': String(on), disabled: narrowed,
          onclick: () => { const was = open.has(g.place); open.clear(); if (!was) open.add(g.place); renderListOnly(); if (!was) requestAnimationFrame(() => { const sec = document.getElementById(keyOf(g)); const sc = $('#kt-scroll'); const idx = document.querySelector('#kt-list .kt-index'); if (sec && sc) { const top = sec.getBoundingClientRect().top - sc.getBoundingClientRect().top - (idx?.offsetHeight || 0) - 6; if (top < 0) sc.scrollTop += top; } }); }
        }, narrowed ? null : icon('chevron-right'),
        el('span', { class: 'kt-sgh-t' }, g.place || 'Sin apartado'),
        el('span', { class: 'n' }, g.items.length),
        el('span', { class: 'kt-sgh-st' },
          s.expired ? el('span', { class: 'kt-chip st-expired' }, `${s.expired} cad.`) : null,
          s.d30 ? el('span', { class: 'kt-chip st-d30' }, `${s.d30} < 30 d`) : null,
          s.missing ? el('span', { class: 'kt-chip st-missing' }, `${s.missing} falta${s.missing === 1 ? '' : 'n'}`) : null,
          done != null ? el('span', { class: `kt-chip ${done === g.items.length ? 'st-ok' : 'st-none'}` }, `✓ ${done}/${g.items.length}`)
            : !s.expired && !s.d30 && !s.missing && need ? el('span', { class: 'kt-chip st-ok' }, icon('check')) : null)),
        ...(on ? rows(g.items) : []));
    }));
    spy();
  } else if (sort === 'exp') {
    // Calendario: un grupo por mes de caducidad (lo caducado arriba, en rojo)
    box.replaceChildren(...groupByMonth(list).map((g) => {
      const st = expStatus(g.exp);
      const lbl = g.exp ? longExp(g.exp) : 'Sin fecha de caducidad';
      return el('div', { class: `kt-group kt-month st-${st.key}` },
        el('div', { class: 'kt-gh kt-mh' }, icon('calendar'), el('span', { class: 'kt-mh-t' }, lbl.charAt(0).toUpperCase() + lbl.slice(1)),
          g.exp ? el('small', {}, st.key === 'expired' ? 'Caducado' : st.text) : null, el('span', { class: 'n' }, g.items.length)),
        ...rows(g.items));
    }));
  } else box.replaceChildren(el('div', { class: 'kt-group' }, ...rows(list)));
}

function expBadge(it, st) {
  if (st.key === 'none') return el('span', { class: 'kt-exp st-none' }, el('b', {}, 'Sin fecha'));
  return el('span', { class: `kt-exp st-${st.key}`, title: `${EXP_STATES[st.key].label} · ${st.text}` },
    el('b', {}, fmtExp(it.exp)),
    el('small', {}, st.key === 'expired' ? 'Caducado' : st.key === 'ok' ? EXP_STATES.ok.short : st.text.replace(/^Quedan /, '')));
}

function itemRow(it, k, { showKit = false } = {}) {
  const st = itemState(it);
  const review = !!k?.reviewAt;
  const checked = review && isChecked(it, k);
  const drug = it.drugId ? store.drugs.get(it.drugId) : null;
  const have = Number(it.have) || 0, qty = Number(it.qty) || 0;
  const qtyBox = review
    ? el('span', { class: 'kt-step' },
      el('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Una menos', disabled: have <= 0, onclick: () => setHave(it, have - 1) }, icon('minus')),
      el('span', { class: `kt-qty ${st.missing ? 'miss' : ''}` }, `${have}/${qty}`),
      el('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Una más', onclick: () => setHave(it, have + 1) }, icon('plus')))
    : el('span', { class: `kt-qty ${st.missing ? 'miss' : ''}`, title: `Hay ${have} de ${qty}` }, `${have}/${qty}`,
      st.missing ? el('small', {}, `falta${st.missing === 1 ? '' : 'n'} ${st.missing}`) : null);
  const sub = [it.lot ? `Lote ${it.lot}` : '', it.note || ''].filter(Boolean).join(' · ');
  return el('div', { class: `kt-row lv-${st.level} ${checked ? 'checked' : ''}`, dataset: { item: it.id } },
    review ? el('button', {
      class: `kt-check ${checked ? 'on' : ''}`, type: 'button', role: 'checkbox', 'aria-checked': String(checked),
      'aria-label': `Revisado: ${itemLabel(it)}`, onclick: () => toggleCheck(it, k)
    }, checked ? icon('check') : null) : null,
    el('button', { class: 'kt-row-main', type: 'button', onclick: () => editItem(it.kitId, it) },
      el('span', { class: 'kt-n' }, el('span', {}, it.name || 'Sin nombre'), it.pres ? el('span', { class: 'kt-pres' }, ` ${it.pres}`) : null,
        ...condList(it.cond).map((c) => el('span', { class: `kt-cond c-${c}`, title: condOf(c).long, 'aria-label': condOf(c).long }, icon(condOf(c).icon)))),
      sub || showKit ? el('span', { class: 'kt-sub' }, showKit ? `${store.kits.get(it.kitId)?.name || ''}${sub ? ' · ' : ''}` : '', sub) : null),
    drug && !drug.trashed ? el('button', { class: 'icon-btn kt-drug', type: 'button', title: `Abrir la ficha de ${drug.name}`, 'aria-label': `Abrir la ficha de ${drug.name}`, onclick: () => ctx.openDrug(drug.id) }, icon('pill')) : null,
    el('span', { class: 'kt-side' }, expBadge(it, st), qtyBox));
}

// ---------- Avisos de todos los maletines ----------
const A_FILTERS = [
  { id: 'all', name: 'Todo' },
  { id: 'expired', name: 'Caducados' },
  { id: 'd30', name: '< 30 días' },
  { id: 'd90', name: '< 90 días' },
  { id: 'missing', name: 'Faltan' }
];
function renderAlerts() {
  setHead('Avisos del maletín', []);
  const items = allItems().filter((it) => needsRestock(it, Date.now(), 'd90'));
  const c = counts(items);
  const list = items.filter((it) => filterOk(it, V.aFilter));
  const chip = (f) => el('button', {
    class: `find-chip kt-f-${f.id} ${V.aFilter === f.id ? 'on' : ''}`, type: 'button', role: 'tab', 'aria-selected': String(V.aFilter === f.id),
    onclick: () => { V.aFilter = f.id; renderKits(); }
  }, f.name, el('span', { class: 'n' }, c[f.id]));
  const out = [];
  if (!items.length) {
    out.push(el('div', { class: 'kt-empty' }, el('p', { class: 'big ok' }, icon('check')), el('p', {}, 'Nada caduca en los próximos 90 días y no falta nada.')));
  } else {
    out.push(el('div', { class: 'find-filters kt-filters', role: 'tablist' }, ...A_FILTERS.filter((f) => f.id === 'all' || c[f.id]).map(chip)));
    for (const k of liveKits()) {
      const mine = sortItems(list.filter((it) => it.kitId === k.id), 'exp');
      if (!mine.length) continue;
      out.push(el('div', { class: 'kt-group' },
        el('button', { class: 'kt-gh kt-gh-kit', type: 'button', style: { '--kc': kitColor(k) }, onclick: () => ctx.open(k.id) },
          el('span', { class: 'kt-dot' }), k.name || 'Maletín', el('span', { class: 'n' }, mine.length)),
        ...mine.map((it) => itemRow(it, k))));
    }
    if (out.length === 1) out.push(el('div', { class: 'list-empty' }, 'Nada con este filtro.'));
  }
  $('#kt-inner').replaceChildren(...out);
  setBar(items.length ? [
    el('span', { class: 'kt-bar-t' }, `${summarize(allItems()).alerts} por cambiar o reponer`),
    el('button', { class: 'btn primary', type: 'button', onclick: () => openRestock(liveKits().map((k) => k.id)) }, icon('copy'), el('span', {}, ' Lista de reposición'))
  ] : null);
}

// ---------- Maletines: crear (desde una plantilla), renombrar, color, apartados, plantillas, borrar ----------
const ownTemplates = () => (Array.isArray(store.settings.get('kitTemplates')?.list) ? store.settings.get('kitTemplates').list : []);
const allTemplates = () => [...KIT_TEMPLATES, ...ownTemplates()];
const tplById = (id) => allTemplates().find((t) => t.id === id) || null;
const nextColor = () => { const used = new Set(liveKits().map((k) => k.color)); return KIT_COLORS.find((c) => !used.has(c)) || KIT_COLORS[0]; };
const fullCheck = (on = true) => {
  const cb = el('input', { type: 'checkbox', checked: on });
  return { cb, box: el('label', { class: 'kt-full' }, cb, el('span', {}, el('b', {}, 'Ya lo tengo todo'), el('small', { class: 'muted' }, ' (hay = debe haber). Desmárcalo para ir contando lo que hay: hasta entonces saldrá como «falta».'))) };
};
/** Ficha del Vademécum para un elemento de plantilla (por principio activo; si no, nada) */
function drugFor(t) {
  if (t.kind !== 'drug') return null;
  const n = t.drugName || t.name;
  return (drugByName(n) || drugByBase(n))?.id || null;
}
/** Escribe elementos (de plantilla) en lotes de 400 */
function writeItems(kitId, list, full) {
  const now = Date.now();
  for (let i = 0; i < list.length; i += 400) {
    const b = writeBatch(db);
    list.slice(i, i + 400).forEach((t, j) => {
      b.set(ref('kitItems', newId('kitItems')), {
        kitId, name: t.name.slice(0, 120), drugId: drugFor(t), kind: t.kind === 'drug' ? 'drug' : 'material', pres: (t.pres || '').slice(0, 120),
        qty: t.qty, have: full ? t.qty : 0, lot: '', exp: '', place: (t.place || '').slice(0, 60), note: (t.note || '').slice(0, 400),
        cond: condList(t.cond), checkedAt: 0, createdAt: now + i + j, updatedAt: now
      });
    });
    commitBatch(b);
  }
}

/** «＋ Maletín»: nombre + tipo (plantilla) */
async function newKit(preset = null) {
  let sel = preset ?? '';
  const nameIn = el('input', { type: 'text', maxlength: 80, placeholder: 'p. ej. Maletín de rural', autocomplete: 'off', value: sel ? tplById(sel)?.name || '' : '' });
  let touched = false;
  nameIn.addEventListener('input', () => { touched = true; });
  const list = el('div', { class: 'kt-tpls', role: 'radiogroup', 'aria-label': 'Tipo de maletín' });
  const full = fullCheck(true);
  const draw = () => {
    const card = (t) => {
      const n = t ? templateItems(t).length : 0;
      const on = (t?.id || '') === sel;
      return el('div', { class: `kt-tpl ${on ? 'on' : ''}` },
        el('button', {
          class: 'kt-tpl-main', type: 'button', role: 'radio', 'aria-checked': String(on),
          onclick: () => { sel = t?.id || ''; if (!touched) nameIn.value = t ? t.name : ''; draw(); }
        }, icon(t ? t.icon || 'layout-template' : 'square-dashed'),
        el('span', { class: 'kt-tpl-t' }, el('b', {}, t ? t.name : 'Vacío'),
          el('small', {}, t ? `${n} elementos · ${(t.sections || []).length} apartados${t.own ? ' · tuya' : ''}` : 'Sin nada: lo rellenas tú'),
          t?.desc ? el('small', { class: 'muted' }, t.desc) : null)),
        t?.own ? el('button', { class: 'icon-btn', type: 'button', title: 'Borrar esta plantilla', 'aria-label': `Borrar la plantilla ${t.name}`, onclick: () => deleteTemplate(t, draw) }, icon('trash-2')) : null);
    };
    list.replaceChildren(card(null), ...allTemplates().map(card));
    full.box.classList.toggle('hidden', !sel);
  };
  draw();
  const ok = await modal({
    title: 'Nuevo maletín', cls: 'dsheet kt-new-kit', autofocus: false,
    body: el('div', { class: 'rform' },
      el('div', { class: 'rform-row' }, el('span', { class: 'rf-lbl' }, 'Nombre'), nameIn),
      el('div', { class: 'rform-row' }, el('span', { class: 'rf-lbl' }, 'Tipo'), list),
      full.box,
      el('p', { class: 'muted small' }, 'Todo se puede cambiar después: elementos, cantidades, apartados y caducidades.')),
    actions: [{ label: 'Cancelar' }, {
      label: 'Crear', primary: true, value: true,
      onClick: () => { if (!nameIn.value.trim()) { toast('Escribe el nombre', 'error'); nameIn.focus(); return false; } }
    }]
  });
  if (!ok) return;
  createKit(nameIn.value.trim(), sel ? tplById(sel) : null, full.cb.checked);
}
function createKit(name, tpl = null, full = true) {
  const id = newId('kits');
  const now = Date.now();
  const its = tpl ? templateItems(tpl) : [];
  put('kits', id, {
    name: name.slice(0, 80), color: nextColor(), order: liveKits().length, reviewAt: null, lastReviewAt: 0,
    sections: tpl ? (tpl.sections || []).map((x) => String(x.name).slice(0, 60)) : [], tpl: tpl?.id || null, createdAt: now, updatedAt: now
  });
  if (its.length) writeItems(id, its, full);
  ctx.open(id);
  if (its.length) toast(`«${name}» creado con ${its.length} elementos`, 'ok', 2600);
}
async function deleteTemplate(t, redraw) {
  const ok = await confirm('Borrar plantilla', `Se borra la plantilla «${t.name}». Los maletines creados con ella no cambian.`, { okLabel: 'Borrar', danger: true });
  if (!ok) return;
  put('settings', 'kitTemplates', { list: ownTemplates().filter((x) => x.id !== t.id), updatedAt: Date.now() });
  setTimeout(redraw, 50);
}
async function saveAsTemplate(k) {
  const items = itemsOf(k.id);
  if (!items.length) { toast('El maletín está vacío', 'error'); return; }
  const name = await prompt('Guardar como plantilla', k.name || '', { label: 'Nombre de la plantilla', okLabel: 'Guardar' });
  if (!name) return;
  const tpl = templateFromKit(k, items, { id: `own-${Date.now().toString(36)}`, name: name.slice(0, 80), desc: `Creada a partir de «${k.name}»` });
  const list = ownTemplates().filter((x) => norm(x.name) !== norm(tpl.name));
  put('settings', 'kitTemplates', { list: [...list, tpl], updatedAt: Date.now() });
  toast(`Plantilla «${tpl.name}» guardada: sale al crear un maletín`, 'ok', 3000);
}
async function addFromTemplate(k) {
  const tpls = allTemplates();
  const id = await picker('Añadir desde plantilla', tpls.map((t) => ({ id: t.id, label: `${t.name} (${templateItems(t).length})` })), { placeholder: 'Buscar plantilla…' });
  const tpl = id && tplById(id);
  if (!tpl) return;
  const add = missingFromTemplate(itemsOf(k.id), templateItems(tpl));
  if (!add.length) { toast(`Ya tienes todo lo de «${tpl.name}»`, 'ok'); return; }
  const full = fullCheck(false);
  const secs = [...new Set(add.map((t) => t.place))];
  const ok = await modal({
    title: 'Añadir desde plantilla', cls: 'kt-add-tpl', autofocus: false,
    body: el('div', { class: 'rform' },
      el('p', {}, `Se añaden ${add.length} elemento${add.length === 1 ? '' : 's'} de «${tpl.name}» que no tiene este maletín (mismo nombre y presentación no se repite).`),
      el('p', { class: 'muted small' }, `Apartados: ${secs.join(' · ')}`), full.box),
    actions: [{ label: 'Cancelar' }, { label: `Añadir ${add.length}`, primary: true, value: true }]
  });
  if (!ok) return;
  const cur = [...(k.sections || [])];
  for (const p of secs) if (p && !cur.includes(p)) cur.push(p);
  patch('kits', k.id, { sections: cur, updatedAt: Date.now() });
  writeItems(k.id, add, full.cb.checked);
  toast(`${add.length} elemento${add.length === 1 ? '' : 's'} añadido${add.length === 1 ? '' : 's'}`, 'ok');
}
async function duplicateKit(k) {
  const name = await prompt('Duplicar maletín', `${k.name || 'Maletín'} (2)`, { label: 'Nombre del nuevo', okLabel: 'Duplicar' });
  if (!name) return;
  const id = newId('kits');
  const now = Date.now();
  put('kits', id, { name: name.slice(0, 80), color: nextColor(), order: liveKits().length, reviewAt: null, lastReviewAt: 0, sections: [...(k.sections || [])], tpl: k.tpl || null, createdAt: now, updatedAt: now });
  const items = itemsOf(k.id);
  for (let i = 0; i < items.length; i += 400) {
    const b = writeBatch(db);
    items.slice(i, i + 400).forEach((it, j) => {
      b.set(ref('kitItems', newId('kitItems')), {
        kitId: id, name: it.name || '', drugId: it.drugId || null, kind: it.kind || 'drug', pres: it.pres || '', qty: Number(it.qty) || 0, have: Number(it.qty) || 0,
        lot: '', exp: '', place: it.place || '', note: it.note || '', cond: condList(it.cond), checkedAt: 0, createdAt: now + i + j, updatedAt: now
      });
    });
    commitBatch(b);
  }
  ctx.open(id);
  toast(`Duplicado: ${items.length} elementos, sin lotes ni caducidades`, 'ok', 2800);
}

/** Apartados del maletín: orden, nombres, añadir y quitar */
async function editSections(k) {
  const items = itemsOf(k.id);
  const used = groupByPlace(items, k.sections || []).map((g) => g.place).filter(Boolean);
  const names = [...new Set([...(k.sections || []), ...used])];
  const rows = names.map((n) => ({ orig: n, name: n }));
  const box = el('div', { class: 'kt-secs' });
  const countOf = (n) => items.filter((it) => String(it.place || '').trim() === n).length;
  const draw = () => box.replaceChildren(...rows.map((r, i) => {
    const inp = el('input', { type: 'text', value: r.name, maxlength: 60, 'aria-label': `Apartado ${i + 1}`, placeholder: 'Nombre del apartado' });
    inp.addEventListener('input', () => { r.name = inp.value; });
    const n = r.orig ? countOf(r.orig) : 0;
    return el('div', { class: 'kt-sec' },
      inp, el('span', { class: 'muted small kt-sec-n' }, String(n)),
      el('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Subir', disabled: i === 0, onclick: () => { [rows[i - 1], rows[i]] = [rows[i], rows[i - 1]]; draw(); } }, icon('chevron-up')),
      el('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Bajar', disabled: i === rows.length - 1, onclick: () => { [rows[i + 1], rows[i]] = [rows[i], rows[i + 1]]; draw(); } }, icon('chevron-down')),
      el('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Quitar', title: n ? `Quitar (sus ${n} elementos pasan a «Sin apartado»)` : 'Quitar', onclick: () => { rows.splice(i, 1); draw(); } }, icon('x')));
  }));
  draw();
  const ok = await modal({
    title: 'Apartados', cls: 'dsheet kt-secs-modal', autofocus: false,
    body: el('div', { class: 'rform' },
      el('p', { class: 'muted small' }, 'Ordena y renombra los apartados (bolsillos, compartimentos…). Al renombrar, sus elementos cambian con él. Al quitar uno, sus elementos quedan «Sin apartado».'),
      box,
      el('button', { class: 'btn sm', type: 'button', onclick: () => { rows.push({ orig: null, name: '' }); draw(); box.querySelector('.kt-sec:last-child input')?.focus(); } }, icon('plus'), ' Apartado')),
    actions: [{ label: 'Cancelar' }, { label: 'Guardar', primary: true, value: true }]
  });
  if (!ok) return;
  const final = [];
  const ren = new Map();
  for (const r of rows) {
    const nm = r.name.trim().slice(0, 60);
    if (r.orig) ren.set(r.orig, nm || '');
    if (nm && !final.includes(nm)) final.push(nm);
  }
  const changes = [];
  for (const it of items) {
    const p = String(it.place || '').trim();
    if (!p) continue;
    const to = ren.has(p) ? ren.get(p) : names.includes(p) ? '' : p; // quitado → sin apartado
    if (to !== p) changes.push([it.id, to]);
  }
  for (let i = 0; i < changes.length; i += 400) {
    const b = writeBatch(db);
    changes.slice(i, i + 400).forEach(([id, place]) => b.update(ref('kitItems', id), { place }));
    commitBatch(b);
  }
  patch('kits', k.id, { sections: final, updatedAt: Date.now() });
  toast(changes.length ? `Apartados guardados · ${changes.length} elemento${changes.length === 1 ? '' : 's'} movido${changes.length === 1 ? '' : 's'}` : 'Apartados guardados', 'ok');
}

function kitMenu(anchor, k) {
  const items = itemsOf(k.id);
  menu(anchor, [
    V.kitId !== k.id ? { icon: 'folder-open', label: 'Abrir', onClick: () => ctx.open(k.id) } : null,
    { icon: 'plus', label: 'Añadir elemento', onClick: () => editItem(k.id, null) },
    { icon: 'layout-template', label: 'Añadir desde plantilla…', onClick: () => addFromTemplate(k) },
    items.length ? (k.reviewAt ? { icon: 'clipboard-check', label: 'Continuar la revisión', onClick: () => ctx.open(k.id) }
      : { icon: 'clipboard-check', label: 'Empezar revisión', onClick: () => startReview(k) }) : null,
    items.length ? { icon: 'copy', label: 'Lista de reposición…', onClick: () => openRestock([k.id]) } : null,
    items.length ? { icon: 'list', label: 'Copiar inventario completo', onClick: () => ctx.copy(inventoryText(k, items)) } : null,
    '-',
    { icon: 'list-ordered', label: 'Apartados…', onClick: () => editSections(k) },
    { icon: 'pencil', label: 'Renombrar', onClick: async () => { const n = await prompt('Renombrar maletín', k.name || ''); if (n) patch('kits', k.id, { name: n.slice(0, 80), updatedAt: Date.now() }); } },
    { icon: 'palette', label: 'Color', onClick: async () => { const c = await colorPicker('Color del maletín', KIT_COLORS, 'label'); if (c !== undefined) patch('kits', k.id, { color: c || null, updatedAt: Date.now() }); } },
    { icon: 'copy-plus', label: 'Duplicar maletín', onClick: () => duplicateKit(k) },
    items.length ? { icon: 'save', label: 'Guardar como plantilla', onClick: () => saveAsTemplate(k) } : null,
    '-',
    { icon: 'trash-2', label: 'Eliminar maletín', danger: true, onClick: () => deleteKit(k) }
  ]);
}
async function deleteKit(k) {
  const items = itemsOf(k.id);
  const ok = await confirm('Eliminar maletín', `Se eliminará «${k.name}»${items.length ? ` y sus ${items.length} elemento${items.length === 1 ? '' : 's'}` : ''}. No se puede deshacer.`, { okLabel: 'Eliminar', danger: true });
  if (!ok) return;
  const ids = items.map((it) => it.id);
  for (let i = 0; i < ids.length; i += 400) {
    const b = writeBatch(db);
    ids.slice(i, i + 400).forEach((id) => b.delete(ref('kitItems', id)));
    commitBatch(b);
  }
  remove('kits', k.id);
  if (V.kitId === k.id) ctx.close();
  toast(`«${k.name}» eliminado`, 'ok');
}

// ---------- Revisión ----------
function startReview(k) {
  patch('kits', k.id, { reviewAt: Date.now() });
  if (V.kitId !== k.id) ctx.open(k.id);
  toast('Revisión: marca ✓ cada elemento y corrige lo que haya', '', 3200);
}
function toggleCheck(it, k) {
  if (isChecked(it, k)) patch('kitItems', it.id, { checkedAt: Number(it.prevCheckedAt) || 0 });
  else patch('kitItems', it.id, { checkedAt: Date.now(), prevCheckedAt: Number(it.checkedAt) || 0 });
}
function setHave(it, n) { patch('kitItems', it.id, { have: Math.max(0, n), updatedAt: Date.now() }); }
async function finishReview(k) {
  const items = itemsOf(k.id);
  const done = items.filter((it) => isChecked(it, k)).length;
  if (done < items.length) {
    const left = items.length - done;
    const ok = await confirm('Terminar revisión', `Quedan ${left} elemento${left === 1 ? '' : 's'} sin marcar. ¿Terminar igualmente?`, { okLabel: 'Terminar' });
    if (!ok) return;
  }
  patch('kits', k.id, { reviewAt: null, lastReviewAt: Date.now(), lastReviewDone: done, lastReviewTotal: items.length, updatedAt: Date.now() });
  const s = summarize(items);
  toast(s.alerts ? `Revisión guardada · ${s.alerts} por cambiar o reponer` : 'Revisión guardada ✓ Todo en orden', 'ok', 3200);
}
async function cancelReview(k) {
  const ok = await confirm('Cancelar revisión', 'Se deja la revisión sin terminar (no cambia la fecha de la última revisión).', { okLabel: 'Cancelar revisión' });
  if (ok) patch('kits', k.id, { reviewAt: null });
}

// ---------- Lista de reposición ----------
function openRestock(kitIds) {
  let soon = 'd30';
  const groups = () => kitIds.map((id) => ({ kit: store.kits.get(id), items: itemsOf(id) })).filter((g) => g.kit);
  const ta = el('textarea', { class: 'kt-restock-ta', readonly: true, rows: 10, 'aria-label': 'Lista de reposición' });
  const info = el('p', { class: 'muted small' });
  const seg = el('div', { class: 'kt-seg', role: 'radiogroup', 'aria-label': 'Qué incluir' });
  const opts = [['expired', 'Caducado'], ['d30', '< 30 días'], ['d90', '< 90 días']];
  const draw = () => {
    const r = restockText(groups(), Date.now(), soon);
    ta.value = r.text || 'No hay nada que reponer.';
    info.textContent = r.count ? `${r.count} elemento${r.count === 1 ? '' : 's'}: lo que falta y lo que hay que cambiar por caducidad. Número = unidades a pedir.` : '';
    seg.replaceChildren(...opts.map(([v, l]) => el('button', { type: 'button', role: 'radio', 'aria-checked': String(v === soon), class: v === soon ? 'on' : '', onclick: () => { soon = v; draw(); } }, l)));
    for (const b of [copyBtn, shareBtn, dlBtn]) if (b) b.disabled = !r.count;
  };
  const text = () => ta.value;
  const copyBtn = el('button', { class: 'btn primary', type: 'button', onclick: (e) => ctx.copy(text(), e.currentTarget) }, icon('copy'), ' Copiar');
  const shareBtn = navigator.share ? el('button', { class: 'btn', type: 'button', onclick: () => navigator.share({ title: 'Reposición del maletín', text: text() }).catch(() => {}) }, icon('share-2'), ' Enviar…') : null;
  const dlBtn = el('button', { class: 'btn', type: 'button', onclick: () => download(`reposicion-maletin-${new Date().toISOString().slice(0, 10)}.txt`, new Blob([`${text()}\n`], { type: 'text/plain;charset=utf-8' })) }, icon('download'), ' Descargar .txt');
  draw();
  modal({
    title: 'Lista de reposición', cls: 'dsheet kt-restock', autofocus: false,
    body: [el('div', { class: 'rf-lbl' }, 'Incluir lo caducado y lo que caduca en…'), seg, ta, info, el('div', { class: 'kt-restock-act' }, copyBtn, shareBtn, dlBtn)],
    actions: [{ label: 'Cerrar' }]
  });
}

// ---------- Editor de un elemento ----------
const num = (v) => Math.max(0, Math.floor(Number(String(v).replace(',', '.')) || 0));

/** Abre el editor. item = null → nuevo (preset: valores de partida, p. ej. al duplicar o «Guardar y añadir otro») */
export function editItem(kitId, item, { preset = null } = {}) {
  const kit = store.kits.get(kitId);
  if (!kit) return;
  const isNew = !item;
  const f = {
    name: '', drugId: null, kind: 'drug', pres: '', qty: 1, have: 1, lot: '', exp: '', place: '', note: '',
    ...(item || {}), ...(preset || {})
  };
  let close = () => {};
  const row = (label, ...ctrl) => el('div', { class: 'rform-row' }, el('span', { class: 'rf-lbl' }, label), ...ctrl);
  // Nombre + propuestas del Vademécum
  const nameIn = el('input', { type: 'text', value: f.name, placeholder: 'p. ej. Midazolam o Gasas estériles', autocomplete: 'off', maxlength: 120, 'data-own-enter': '' });
  const sugg = el('div', { class: 'kt-sugg', role: 'listbox' });
  const linkBox = el('div', { class: 'kt-link' });
  const presIn = el('input', { type: 'text', value: f.pres, placeholder: 'p. ej. 15 mg/3 mL amp', list: 'kt-pres-list', autocomplete: 'off', maxlength: 120 });
  const presList = el('datalist', { id: 'kt-pres-list' });
  const kindSeg = el('div', { class: 'kt-seg', role: 'radiogroup', 'aria-label': 'Tipo' });
  let kb = -1;
  const drawKind = () => kindSeg.replaceChildren(...[['drug', 'Fármaco'], ['material', 'Material']].map(([v, l]) => el('button', {
    type: 'button', role: 'radio', 'aria-checked': String(f.kind === v), class: f.kind === v ? 'on' : '',
    onclick: () => { f.kind = v; if (v === 'material') { f.drugId = null; } drawKind(); drawLink(); drawSugg(); }
  }, l)));
  const drawLink = () => {
    const d = f.drugId ? store.drugs.get(f.drugId) : null;
    presList.replaceChildren(...(d?.presentations || []).map((p) => el('option', { value: p })));
    linkBox.replaceChildren(...(d ? [
      el('span', { class: 'chip kt-link-chip' }, icon('pill'), ` Ficha: ${d.name}${d.profile === 'ped' ? ' (pediátrico)' : ''}`,
        el('button', { class: 'x', type: 'button', 'aria-label': 'Quitar el enlace a la ficha', title: 'Quitar el enlace', onclick: () => { f.drugId = null; drawLink(); drawSugg(); } }, '×')),
      el('button', { class: 'btn sm', type: 'button', onclick: () => { close(); ctx.openDrug(d.id); } }, icon('external-link'), ' Abrir ficha')
    ] : []));
  };
  const matches = () => {
    const words = norm(nameIn.value.trim()).split(/\s+/).filter(Boolean);
    if (f.kind !== 'drug' || !words.length || words.join('').length < 2) return [];
    const linked = f.drugId ? store.drugs.get(f.drugId) : null;
    if (linked && norm(linked.name) === norm(nameIn.value.trim())) return [];
    return rankDrugs(liveDrugs('all').filter((d) => drugMatches(d, words)), words).slice(0, 6);
  };
  let shownSugg = [];
  const drawSugg = () => {
    shownSugg = document.activeElement === nameIn ? matches() : [];
    if (kb >= shownSugg.length) kb = shownSugg.length - 1;
    sugg.classList.toggle('hidden', !shownSugg.length);
    sugg.replaceChildren(...shownSugg.map((d, i) => el('button', {
      type: 'button', role: 'option', class: i === kb ? 'kb' : '', 'aria-selected': String(i === kb),
      onpointerdown: (e) => e.preventDefault(), onclick: () => pickDrug(d)
    }, icon('pill'), el('span', { class: 'kt-sg-n' }, d.name, d.profile === 'ped' ? el('small', {}, ' · pediátrico') : null),
    (d.brands || []).length ? el('small', { class: 'muted' }, (d.brands || []).slice(0, 3).join(', ')) : null)));
  };
  const pickDrug = (d) => {
    f.drugId = d.id; f.kind = 'drug';
    nameIn.value = d.name;
    if (!presIn.value.trim() && (d.presentations || []).length === 1) presIn.value = d.presentations[0];
    kb = -1; drawKind(); drawLink(); drawSugg();
    presIn.focus();
  };
  nameIn.addEventListener('input', () => {
    // Si cambias el nombre y ya no es el de la ficha enlazada, se quita el enlace
    const d = f.drugId ? store.drugs.get(f.drugId) : null;
    if (d && !norm(d.name).startsWith(norm(nameIn.value.trim()).slice(0, 4))) { f.drugId = null; drawLink(); }
    kb = -1; drawSugg();
  });
  nameIn.addEventListener('focus', () => drawSugg());
  nameIn.addEventListener('blur', () => setTimeout(drawSugg, 120));
  nameIn.addEventListener('keydown', (e) => {
    if (!shownSugg.length) { if (e.key === 'Enter') { e.preventDefault(); presIn.focus(); } return; }
    if (e.key === 'ArrowDown') { e.preventDefault(); kb = (kb + 1) % shownSugg.length; drawSugg(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); kb = kb <= 0 ? shownSugg.length - 1 : kb - 1; drawSugg(); }
    else if (e.key === 'Enter') { e.preventDefault(); if (kb >= 0) pickDrug(shownSugg[kb]); else presIn.focus(); }
    else if (e.key === 'Escape' && shownSugg.length) { e.stopPropagation(); shownSugg = []; sugg.classList.add('hidden'); }
  });
  // Cantidades
  const stepper = (key, label) => {
    const inp = el('input', { type: 'number', inputmode: 'numeric', min: 0, step: 1, value: String(num(f[key])), 'aria-label': label, class: 'kt-num' });
    inp.addEventListener('input', () => { f[key] = num(inp.value); drawStatus(); });
    const bump = (d) => { f[key] = Math.max(0, num(inp.value) + d); inp.value = String(f[key]); drawStatus(); };
    return el('div', { class: 'kt-stepper' },
      el('span', { class: 'kt-st-l' }, label),
      el('button', { class: 'icon-btn', type: 'button', 'aria-label': `${label}: una menos`, onclick: () => bump(-1) }, icon('minus')),
      inp,
      el('button', { class: 'icon-btn', type: 'button', 'aria-label': `${label}: una más`, onclick: () => bump(1) }, icon('plus')));
  };
  // Caducidad: mes + año (o escrita: «05/27»)
  const y0 = new Date().getFullYear();
  const cur = validExp(f.exp) ? f.exp : '';
  const monthSel = el('select', { 'aria-label': 'Mes de caducidad' }, el('option', { value: '' }, 'Mes'),
    ...MONTH_NAMES.map((m, i) => el('option', { value: String(i + 1).padStart(2, '0'), selected: !!cur && +cur.slice(5) === i + 1 }, `${String(i + 1).padStart(2, '0')} · ${m}`)));
  const years = []; for (let y = y0 - 3; y <= y0 + 12; y++) years.push(y);
  if (cur && !years.includes(+cur.slice(0, 4))) years.unshift(+cur.slice(0, 4));
  const yearSel = el('select', { 'aria-label': 'Año de caducidad' }, el('option', { value: '' }, 'Año'),
    ...years.map((y) => el('option', { value: String(y), selected: !!cur && +cur.slice(0, 4) === y }, String(y))));
  const expTxt = el('input', { type: 'text', placeholder: 'o escríbela: 05/27', inputmode: 'numeric', autocomplete: 'off', class: 'kt-exp-txt', 'aria-label': 'Caducidad escrita', maxlength: 20 });
  const status = el('div', { class: 'kt-status' });
  const readExp = () => (monthSel.value && yearSel.value ? `${yearSel.value}-${monthSel.value}` : '');
  const drawStatus = () => {
    f.exp = readExp();
    const st = itemState(f);
    const bits = [];
    if (st.key !== 'none') bits.push(el('span', { class: `kt-chip st-${st.key}` }, `${EXP_STATES[st.key].label} · ${st.text}`));
    else bits.push(el('span', { class: 'kt-chip st-none' }, 'Sin caducidad'));
    if (st.missing) bits.push(el('span', { class: 'kt-chip st-missing' }, `Falta${st.missing === 1 ? '' : 'n'} ${st.missing}`));
    status.replaceChildren(...bits);
  };
  monthSel.addEventListener('change', () => { if (monthSel.value && !yearSel.value) yearSel.value = String(y0 + 1); drawStatus(); });
  yearSel.addEventListener('change', () => { if (yearSel.value && !monthSel.value) monthSel.value = '12'; drawStatus(); });
  expTxt.addEventListener('input', () => {
    const v = parseExp(expTxt.value);
    expTxt.classList.toggle('bad', v === null && expTxt.value.trim().length >= 3);
    if (!v) return;
    const y = v.slice(0, 4);
    if (![...yearSel.options].some((o) => o.value === y)) yearSel.append(el('option', { value: y }, y));
    yearSel.value = y; monthSel.value = v.slice(5);
    drawStatus();
  });
  const clearExp = el('button', { class: 'btn sm', type: 'button', onclick: () => { monthSel.value = ''; yearSel.value = ''; expTxt.value = ''; drawStatus(); } }, 'Sin caducidad');
  const lotIn = el('input', { type: 'text', value: f.lot, placeholder: 'p. ej. AB1234', autocomplete: 'off', maxlength: 40 });
  const places = groupByPlace(itemsOf(kitId), kit.sections || []).map((g) => g.place).filter(Boolean);
  for (const p of kit.sections || []) if (!places.includes(p)) places.push(p);
  const placeIn = el('input', { type: 'text', value: f.place, placeholder: 'p. ej. Fármacos vía parenteral, Bolsillo rojo…', list: 'kt-place-list', autocomplete: 'off', maxlength: 60 });
  // Conservación (varias a la vez)
  f.cond = condList(f.cond);
  const condBox = el('div', { class: 'kt-conds', role: 'group', 'aria-label': 'Conservación' });
  const drawCond = () => condBox.replaceChildren(...CONDS.map((c) => {
    const on = f.cond.includes(c.id);
    return el('button', { class: `kt-cond-btn c-${c.id} ${on ? 'on' : ''}`, type: 'button', 'aria-pressed': String(on), title: c.long,
      onclick: () => { f.cond = on ? f.cond.filter((x) => x !== c.id) : [...f.cond, c.id]; drawCond(); } }, icon(c.icon), el('span', {}, c.name));
  }));
  drawCond();
  const placeList = el('datalist', { id: 'kt-place-list' }, ...places.map((p) => el('option', { value: p })));
  const noteIn = el('textarea', { rows: 2, placeholder: 'p. ej. Pedir en farmacia del centro', maxlength: 400 }, f.note || '');
  drawKind(); drawLink(); drawStatus();

  const collect = () => ({
    kitId, name: nameIn.value.trim().slice(0, 120), drugId: f.kind === 'drug' ? f.drugId || null : null, kind: f.kind,
    pres: presIn.value.trim().slice(0, 120), qty: num(f.qty), have: num(f.have), lot: lotIn.value.trim().slice(0, 40),
    exp: readExp(), place: placeIn.value.trim().slice(0, 60), note: noteIn.value.trim().slice(0, 400), cond: condList(f.cond), updatedAt: Date.now()
  });
  const save = () => {
    const data = collect();
    if (!data.name) { toast('Escribe el nombre', 'error'); nameIn.focus(); return null; }
    if (expTxt.value.trim() && parseExp(expTxt.value) === null) { toast('No entiendo la caducidad: escribe mes/año, p. ej. 05/27', 'error'); expTxt.focus(); return null; }
    if (isNew) {
      const id = newId('kitItems');
      put('kitItems', id, { ...data, checkedAt: 0, createdAt: data.updatedAt });
      V.flash = id;
      return id;
    }
    patch('kitItems', item.id, data);
    return item.id;
  };
  const more = isNew ? null : el('div', { class: 'kt-more' },
    el('button', { class: 'btn sm', type: 'button', onclick: () => { const d = collect(); close(); editItem(kitId, null, { preset: { ...d, lot: '', exp: '', have: d.qty } }); } }, icon('copy-plus'), ' Duplicar (otro lote)'),
    liveKits().length > 1 ? el('button', { class: 'btn sm', type: 'button', onclick: () => { close(); moveItem(item); } }, icon('folder-input'), ' Mover a otro maletín') : null,
    item.checkedAt ? el('span', { class: 'muted small' }, `Revisado el ${dayOf(item.checkedAt)}`) : null);
  const actions = [
    isNew ? null : { label: 'Eliminar', danger: true, onClick: () => { deleteItem(item); } },
    { label: 'Cancelar' },
    isNew ? { label: 'Guardar y otro', onClick: () => { const id = save(); if (!id) return false; const d = collect(); close(); editItem(kitId, null, { preset: { kind: d.kind, place: d.place, cond: d.cond } }); toast('Guardado ✓', 'ok', 1400); return false; } } : null,
    { label: 'Guardar', primary: true, onClick: () => (save() ? undefined : false) }
  ].filter(Boolean);
  modal({
    title: isNew ? `Añadir a «${kit.name}»` : 'Elemento del maletín', cls: 'dsheet kt-edit', autofocus: isNew && !preset?.name,
    body: el('div', { class: 'rform' },
      row('Tipo', kindSeg),
      row('Nombre', el('div', { class: 'kt-name-wrap' }, nameIn, sugg), linkBox),
      row('Presentación (opcional)', presIn, presList),
      row('Cantidad', el('div', { class: 'kt-qtys' }, stepper('qty', 'Debe haber'), stepper('have', 'Hay'))),
      row('Caducidad (mes/año)', el('div', { class: 'kt-exp-row' }, monthSel, yearSel), el('div', { class: 'kt-exp-row' }, expTxt, clearExp)),
      status,
      row('Lote (opcional)', lotIn),
      row('Apartado (opcional)', placeIn, placeList),
      row('Conservación (opcional)', condBox),
      row('Nota (opcional)', noteIn),
      more),
    actions,
    onOpen: (_b, c) => { close = c; }
  });
}

function deleteItem(it) {
  const { id, ...data } = it;
  remove('kitItems', id);
  undoToast(`«${itemLabel(it)}» eliminado`, () => put('kitItems', id, data), 8000);
}
async function moveItem(it) {
  const to = await picker('Mover a…', liveKits().filter((k) => k.id !== it.kitId).map((k) => ({ id: k.id, label: k.name })), { placeholder: 'Buscar maletín…' });
  if (!to) return;
  patch('kitItems', it.id, { kitId: to, updatedAt: Date.now() });
  toast(`Movido a «${store.kits.get(to)?.name}»`, 'ok');
}

/** ＋ Crear → «Elemento del maletín»: en el maletín abierto; si no, se elige (o se crea uno) */
export async function createKitItem() {
  if (V.kitId && store.kits.has(V.kitId) && shown()) { editItem(V.kitId, null); return; }
  const kits = liveKits();
  if (!kits.length) { await newKit(); return; }
  const id = kits.length === 1 ? kits[0].id : await picker('¿En qué maletín?', kits.map((k) => ({ id: k.id, label: k.name })), { placeholder: 'Buscar maletín…' });
  if (!id) return;
  ctx.open(id);
  setTimeout(() => editItem(id, null), 80);
}
