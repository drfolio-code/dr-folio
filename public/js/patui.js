// Pacientes (v1.63.0): «Pacientes a revisar». Recordatorios clínicos de pacientes complejos de AP y de resultados pendientes
// de pacientes vistos en guardia. SIN DATOS IDENTIFICABLES (ver patients.js → findPII): todo lo que se escribe pasa el filtro
// antes de guardar. Vistas (sección de primer nivel, como el Maletín): #/pacientes (lista) · #/pacientes/ID (un paciente, encima).
// No disponible en «Ordenador público» (ni siquiera se descargan los datos).
import { writeBatch } from '../vendor/libs.js';
import { db } from './db.js';
import { store, put, patch, remove, newId, ref, commitBatch } from './store.js';
import { el, $, norm, debounce } from './util.js';
import { icon } from './icons.js';
import { toast, undoToast, modal, menu, confirm, picker, prompt } from './ui.js';
import { liveDrugs } from './drugbody.js';
import { SCALES, scaleById } from './scales.js';
import {
  SCOPES, STATUSES, SEXES, PEND_KINDS, VITALS, FILTERS, pendKind, scopeOf, statusOf, findPII, dayKey, validDay, addDays, addMonths,
  fmtDay, relDay, openPend, dueOf, dueState, homeCounts, filterOk, sortPatients, patientMatches, oldClosed, readVitals, vitalSeries,
  vitalText, vitalOf, fmtNum, patientLine, initialsOf, patientEmoji, ageFrom, PHONE_KINDS, normPhone, phoneKind, fmtPhone, normCIA, localEmpty,
  cleanLists, listIdsOf, inList, listColor, LIST_MAX
} from './patients.js';
import {
  supported as cryptoOk, keyKnown, hasKey, isUnlocked, pinOk, pinReady, loadPin, createKey, unlockPass, unlockPin, setPin, forgetPin,
  lock, sealIds, idsOf, openAll, idsCached, wipeKey, legacyCount, legacyRead, legacyWipe, onLocalChange,
  usesRecovery, normRecovery, newRecoveryCode, setRecovery, bioSupported, bioReady, bioSetup, bioFinish, bioUnlock, bioForget,
  reqCode, pendingReq, requestUnlock, approveReq, denyReq
} from './patlocal.js';
import { copyText } from './snippets.js';

const V = { id: null, q: '', filter: 'open', list: null, flash: null, built: false };
let ctx = { open: () => {}, close: () => {}, isPublic: () => false, openDrug: () => {}, drugPop: () => {}, openScale: () => {} };
/** ctx: { open(id|null), close(), isPublic(), openDrug(id), drugPop(id, anchor), openScale(id) } */
export function initPatients(c) {
  ctx = { ...ctx, ...c };
  onLocalChange(() => patientsChanged());
}
export { lock as lockPatientIds };

export const RULE = 'Iniciales sí («A.M.S.»). Nombre, apellidos, NHC, DNI, dirección o fotos, nunca. CIA, fecha de nacimiento y teléfonos, solo en «Identificación» (cifrada).';
/** La regla en 3 líneas (v2.29.0) */
export function ruleNode() {
  const li = (ic, cls, b, t) => el('li', { class: `pt-rl ${cls}` }, el('span', { class: 'pt-rl-ic' }, icon(ic)), el('span', {}, el('b', {}, b), ' ', t));
  return el('ul', { class: 'pt-rl-list' },
    li('check', 'ok', 'Sí:', 'iniciales («A.M.S.»), edad, sexo, motivo y lo clínico.'),
    li('x', 'no', 'Nunca:', 'nombre, apellidos, NHC, DNI, dirección ni fotos.'),
    li('lock', 'lk', 'Solo en «Identificación»:', 'CIA, fecha de nacimiento y teléfonos. Va cifrada y se borra al cerrar el paciente.'));
}
const showRule = () => modal({ title: 'Qué se puede apuntar', cls: 'pt-rule-modal', body: [ruleNode(), el('p', { class: 'muted small' }, 'Si escribes algo que identifica, te avisa y no se guarda.')], actions: [{ label: 'Entendido', primary: true }] });
const LOCAL_TXT = 'Cifrada de extremo a extremo: se descifra solo en tus dispositivos (Face ID, aprobación desde el móvil o código de recuperación); en Firebase y en la copia de seguridad solo hay texto ilegible';
const LS_OK = 'drfolio.patientsOk';

// ---------- Datos ----------
const loaded = () => !!(store.loaded.patients && store.loaded.patientEntries);
const allPatients = () => [...store.patients.values()];
const entriesOf = (pid) => [...store.patientEntries.values()].filter((e) => e.patientId === pid)
  .sort((a, b) => (a.date === b.date ? (b.createdAt || 0) - (a.createdAt || 0) : a.date < b.date ? 1 : -1));
const accepted = () => !!store.settings.get('patients')?.acceptedAt || localStorage.getItem(LS_OK) === '1';
const today = () => dayKey();
const rid = () => Math.random().toString(36).slice(2, 10);

/** Palabras que no son nombres aunque vayan con mayúscula: fármacos y marcas del Vademécum, escalas */
let knownCache = { n: -1, set: null };
function knownWords() {
  if (knownCache.n === store.drugs.size && knownCache.set) return knownCache.set;
  const set = new Set();
  const addWords = (s) => norm(String(s || '')).split(/[^a-z0-9ñ]+/).forEach((w) => { if (w.length >= 3) set.add(w); });
  for (const d of liveDrugs('all')) { addWords(d.name); (d.brands || []).forEach(addWords); }
  for (const s of SCALES) { addWords(s.name); (s.aka || []).forEach(addWords); }
  knownCache = { n: store.drugs.size, set };
  return set;
}

/**
 * Revisa los textos antes de guardar. fields = { etiqueta visible: texto }. Si algo parece identificable, avisa y devuelve false.
 */
export function piiOk(fields) {
  const problems = Object.entries(fields).map(([label, v]) => ({ label, hits: findPII(v, { known: knownWords() }) })).filter((x) => x.hits.length);
  if (!problems.length) return true;
  modal({
    title: 'No se puede guardar', cls: 'pt-pii',
    body: [
      el('p', { class: 'pt-pii-lead' }, icon('shield-check'), ' Esto parece un dato que identifica al paciente:'),
      el('ul', { class: 'pt-pii-list' }, ...problems.flatMap((p) => p.hits.map((h) => el('li', {}, el('b', {}, `«${h.text}»`), ` — ${h.label}`, el('span', { class: 'muted' }, ` (${p.label})`))))),
      el('p', { class: 'muted small' }, 'Si no es un nombre, escríbelo en minúscula o con siglas (p. ej. «HUMS», «hosp. Servet»). Las fechas antiguas, solo con el año o mes/año.')
    ],
    actions: [{ label: 'Entendido', primary: true }]
  });
  return false;
}

// ---------- Inicio, tarjeta del módulo y Buscar ----------
export function patientCounts() { return loaded() ? homeCounts(allPatients(), today()) : { today: 0, late: 0 }; }
/** v1.77.0: Inicio → «Hoy»: abre la lista con ese filtro ('today' | 'late') */
export function openPatientList(filter) { V.filter = filter; ctx.open(null); }
export const patientAlertCount = () => { const c = patientCounts(); return c.today + c.late; };
/** Aviso de Inicio: «Pacientes · Hoy revisar: 3 · Atrasados: 1» → lista (o null) */
export function patientHomeAlert() {
  if (!loaded()) return null;
  const c = patientCounts();
  if (!c.today && !c.late) return null;
  return el('button', { class: `kt-home-alert pt-home-alert ${c.late ? 'st-expired' : 'st-d30'}`, type: 'button',
    onclick: () => { V.filter = c.today ? 'today' : 'late'; ctx.open(null); } },
  icon('user-round-search'), el('span', { class: 'kt-ha-t' }, el('b', {}, 'Pacientes'),
    el('small', {}, [`Hoy revisar: ${c.today}`, c.late ? `Atrasados: ${c.late}` : ''].filter(Boolean).join(' · '))),
  el('span', { class: 'kt-ha-go' }, 'Ver'));
}
export function patientSearch(words) {
  if (!loaded()) return [];
  return sortPatients(allPatients().filter((p) => patientMatches(p, words, entriesOf(p.id))), today());
}
export function patientCard(p, { onOpen }) {
  const open = () => onOpen(p);
  const st = dueState(p, today());
  return el('div', { class: `note-card pt-card-s due-${st}`, role: 'button', tabindex: '0', onclick: open, onkeydown: (e) => { if (e.key === 'Enter') open(); } },
    el('div', { class: 't' }, el('span', {}, p.ref || 'Paciente')),
    el('div', { class: 's' }, [patientLine(p), p.status === 'closed' ? 'Cerrado' : dueOf(p) ? `revisar ${relDay(dueOf(p))}` : ''].filter(Boolean).join(' · ')),
    el('div', { class: 'm' }, icon('user-round-search'), el('span', {}, 'Pacientes')));
}

// ---------- Estado de la sección ----------
export function clearPatients() {
  V.q = ''; V.filter = 'open'; V.list = null; V.flash = null;
  const i = document.getElementById('pt-search');
  if (i) i.value = '';
}
export function patientsShown(id) {
  build();
  if (!ctx.isPublic()) loadPin().then(() => patientsChanged());
  if ((id || null) !== V.id) { const sc = $('#pt-scroll'); if (sc) sc.scrollTop = 0; }
  V.id = id || null;
  renderPatients();
}
/** v1.68.0: los cerrados no guardan identificación (también los cerrados antes de esta versión) */
const purged = new Set();
function purgeClosedIds() {
  if (store.fromCache?.patients) return;
  for (const p of store.patients.values()) {
    if (p.status === 'closed' && p.idx && !purged.has(p.id) && Date.now() - (p.closedAt || 0) > 15000) { purged.add(p.id); patch('patients', p.id, { idx: null }); }
  }
}
const shown = () => document.getElementById('app')?.dataset.section === 'patients';
export const patientsChanged = debounce(() => { if (V.built && shown()) renderPatients(); }, 60);

function build() {
  if (V.built) return;
  V.built = true;
  $('#patients').replaceChildren(
    el('div', { class: 'home-head kt-head pt-head' },
      el('button', { class: 'icon-btn kt-back', type: 'button', 'aria-label': 'Volver', title: 'Volver', onclick: () => ctx.close() }, icon('arrow-left')),
      el('h2', { id: 'pt-title' }),
      el('span', { class: 'spacer' }),
      el('div', { class: 'kt-actions', id: 'pt-actions' })),
    el('div', { class: 'kt-scroll', id: 'pt-scroll' }, el('div', { class: 'kt-inner', id: 'pt-inner' })),
    el('div', { class: 'kt-bar hidden', id: 'pt-bar' }));
}
function setHead(title, actions) {
  $('#pt-title').replaceChildren(icon('user-round-search'), el('span', {}, title));
  $('#pt-actions').replaceChildren(...actions.filter(Boolean));
}
function setBar(nodes) {
  const bar = $('#pt-bar');
  if (!nodes) { bar.replaceChildren(); bar.className = 'kt-bar hidden'; return; }
  bar.className = 'kt-bar';
  bar.replaceChildren(...[nodes].flat().filter(Boolean));
}

export function renderPatients() {
  if (!V.built) return;
  const p = V.id ? store.patients.get(V.id) : null;
  $('#patients').classList.toggle('in-kit', !!V.id);
  if (!accepted()) { renderRule(); return; }
  if (!loaded()) { setHead('Pacientes', []); setBar(null); $('#pt-inner').replaceChildren(el('div', { class: 'list-empty' }, 'Cargando…')); return; }
  purgeClosedIds();
  if (p) renderPatient(p);
  else if (V.id) {
    setHead('Pacientes', []); setBar(null);
    $('#pt-inner').replaceChildren(el('div', { class: 'kt-empty' }, el('p', {}, 'Este paciente no está (¿se borró?).'),
      el('button', { class: 'btn', type: 'button', onclick: () => ctx.close() }, 'Ver la lista')));
  } else renderList();
}

// ---------- Primer uso: la regla ----------
function renderRule() {
  setHead('Pacientes', []); setBar(null);
  $('#pt-inner').replaceChildren(el('div', { class: 'pt-rule' },
    el('p', { class: 'big' }, icon('shield-check')),
    el('h3', {}, 'Antes de empezar'),
    el('p', {}, 'Recordatorios de pacientes: qué revisar y cuándo.'),
    el('div', { class: 'pt-rule-box' }, ruleNode(), el('p', { class: 'muted small' }, 'Si escribes algo que identifica, te avisa y no se guarda.')),
    el('button', { class: 'btn primary', type: 'button', onclick: () => {
      localStorage.setItem(LS_OK, '1');
      put('settings', 'patients', { acceptedAt: Date.now(), updatedAt: Date.now() });
      renderPatients();
    } }, icon('check'), ' Acepto')));
}

// ---------- Lista ----------
function dueBadge(p) {
  if (p.status === 'closed') return el('span', { class: 'pt-due closed' }, icon('archive'), ' Cerrado');
  const d = dueOf(p);
  if (!d) return null;
  const st = dueState(p, today());
  const txt = st === 'late' ? `Atrasado · ${fmtDay(d)}` : st === 'today' ? 'Hoy' : `${relDay(d)} · ${fmtDay(d)}`;
  return el('span', { class: `pt-due due-${st}` }, icon('calendar-check'), ` ${txt}`);
}
function renderList() {
  setHead('Pacientes', [
    el('button', { class: 'btn primary sm kt-add', type: 'button', onclick: () => editPatient(null, { preset: V.list ? { lists: [V.list] } : null }) }, icon('plus'), el('span', {}, ' Paciente')),
    el('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Opciones', title: 'Opciones', onclick: (e) => listMenu(e.currentTarget) }, icon('ellipsis'))
  ]);
  if (V.list && !listById(V.list)) V.list = null;
  const all = allPatients().filter((p) => inList(p, V.list));
  const t = today();
  const c = Object.fromEntries(FILTERS.map((f) => [f.id, all.filter((p) => filterOk(p, f.id, t)).length]));
  const chip = (f) => el('button', {
    class: `find-chip pt-f-${f.id} ${V.filter === f.id ? 'on' : ''}`, type: 'button', role: 'tab', 'aria-selected': String(V.filter === f.id),
    onclick: () => { V.filter = f.id; renderPatients(); }
  }, f.name, el('span', { class: 'n' }, c[f.id]));
  const search = el('input', {
    type: 'search', id: 'pt-search', placeholder: 'Buscar paciente', autocomplete: 'off', value: V.q, 'aria-label': 'Buscar paciente',
    oninput: (e) => { V.q = e.target.value; renderListOnly(); }
  });
  const hc = homeCounts(all, t);
  const anyP = store.patients.size > 0;
  $('#pt-inner').replaceChildren(...[
    anyP ? listsBar() : null,
    all.length ? el('div', { class: 'pt-sum' },
      ...[['today', hc.today, 'Hoy', 'calendar-check', 'on-today'], ['late', hc.late, 'Atrasados', 'triangle-alert', 'on-late'], ['waiting', c.waiting, 'Pend. resultados', 'hourglass', 'on-waiting']]
        .map(([f, n, l, ic, on]) => el('button', { class: `pt-sum-b k-${f} ${n ? on : ''} ${V.filter === f ? 'sel' : ''}`, type: 'button', 'aria-label': `${l}: ${n}`, onclick: () => { V.filter = f; renderPatients(); } },
          el('span', { class: 'pt-sum-l' }, icon(ic), el('span', {}, l)), el('b', {}, String(n))))) : null,
    all.length ? el('div', { class: 'kt-tools' }, el('div', { class: 'kt-tools-row' }, search),
      el('div', { class: 'find-filters kt-filters', role: 'tablist', 'aria-label': 'Filtrar' }, ...FILTERS.map(chip))) : null,
    el('div', { id: 'pt-list' })
  ].filter(Boolean));
  renderListOnly();
  setBar(null);
}
function renderListOnly() {
  const box = $('#pt-list');
  if (!box) return;
  const all = allPatients().filter((p) => inList(p, V.list));
  if (V.list && !all.length) {
    box.replaceChildren(el('div', { class: 'kt-empty' },
      el('p', {}, 'Esta lista está vacía.'),
      el('div', { class: 'pt-empty-acts' },
        el('button', { class: 'btn primary', type: 'button', onclick: () => editPatient(null, { preset: { lists: [V.list] } }) }, icon('plus'), ' Paciente nuevo'),
        store.patients.size ? el('button', { class: 'btn', type: 'button', onclick: () => addToList(V.list) }, icon('list-plus'), ' Añadir de los que tengo') : null)));
    return;
  }
  if (!all.length) {
    box.replaceChildren(el('div', { class: 'kt-empty' },
      el('p', { class: 'big' }, icon('user-round-search')),
      el('p', {}, 'Apunta qué revisar de cada paciente y cuándo: analíticas, cultivos, imagen, interconsultas, llamadas…'),
      el('p', { class: 'muted small' }, 'Como referencia, las iniciales («A.M.S.») o algo corto («Guardia 3/12 · box 4»). El CIA, la fecha de nacimiento y los teléfonos, en «Identificación», cifrados.'),
      el('button', { class: 'btn primary', type: 'button', onclick: () => editPatient(null) }, icon('plus'), ' Primer paciente')));
    return;
  }
  const words = norm(V.q.trim()).split(/\s+/).filter(Boolean);
  const t = today();
  // Buscando: en todos (también cerrados); si no, por filtro
  const list = sortPatients(all.filter((p) => (words.length ? true : filterOk(p, V.filter, t)) && (!words.length || patientMatches(p, words, [...entriesOf(p.id), localSearchEntry(p)]))), t);
  if (!list.length) { box.replaceChildren(el('div', { class: 'list-empty' }, words.length ? `Sin resultados para «${V.q.trim()}».` : 'Nada con este filtro.')); return; }
  box.replaceChildren(...list.map(patientRow));
}

// ---------- Listas propias (v2.29.0) ----------
const getLists = () => cleanLists(store.settings.get('patientLists')?.lists);
const listById = (id) => getLists().find((l) => l.id === id) || null;
const saveLists = (lists) => put('settings', 'patientLists', { lists: cleanLists(lists), updatedAt: Date.now() });
const activeIn = (id) => allPatients().filter((p) => p.status !== 'closed' && inList(p, id));
const dot = (id) => el('span', { class: 'pt-ldot', style: `--lc:${listColor(getLists(), id)}` });
/** Fila de listas arriba: Todos · cada lista (con nº de activos) · ＋ Lista; con una elegida, sus acciones */
function listsBar() {
  const lists = getLists();
  const chip = (id, name, n) => el('button', {
    class: `find-chip pt-lchip ${(V.list || null) === id ? 'on' : ''}`, type: 'button', role: 'tab', 'aria-selected': String((V.list || null) === id),
    onclick: () => { V.list = id; V.q = ''; renderPatients(); }
  }, id ? dot(id) : icon('user-round-search'), el('span', {}, name), el('span', { class: 'n' }, n));
  const cur = V.list ? listById(V.list) : null;
  return el('div', { class: 'pt-lists' },
    el('div', { class: 'pt-lists-row', role: 'tablist', 'aria-label': 'Listas' },
      chip(null, 'Todos', allPatients().filter((p) => p.status !== 'closed').length),
      ...lists.map((l) => chip(l.id, l.name, activeIn(l.id).length)),
      el('button', { class: 'find-chip pt-lnew', type: 'button', onclick: () => newList() }, icon('plus'), el('span', {}, 'Lista'))),
    cur ? el('div', { class: 'pt-lhead', style: `--lc:${listColor(lists, cur.id)}` },
      el('b', {}, cur.name),
      el('span', { class: 'spacer' }),
      el('button', { class: 'btn sm', type: 'button', onclick: () => addToList(cur.id) }, icon('list-plus'), el('span', {}, ' Añadir')),
      el('button', { class: 'btn sm', type: 'button', onclick: () => copyList(cur.id) }, icon('copy'), el('span', {}, ' Copiar')),
      el('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Opciones de la lista', title: 'Opciones de la lista', onclick: (e) => listOptions(e.currentTarget, cur) }, icon('ellipsis'))) : null);
}
async function askListName(title, value = '') {
  const v = (await prompt(title, value, { placeholder: 'p. ej. Guardia 12/12 · Domicilios', okLabel: 'Guardar' }) || '').trim();
  if (!v) return null;
  if (!piiOk({ 'Nombre de la lista': v })) return null;
  return v.slice(0, 40);
}
/** Crea una lista; con pid, mete ahí al paciente. → id */
async function newList({ pid = null, open = true } = {}) {
  const lists = getLists();
  if (lists.length >= LIST_MAX) { toast(`Como mucho ${LIST_MAX} listas`, 'error'); return null; }
  const name = await askListName('Nueva lista');
  if (!name) return null;
  const id = rid();
  saveLists([...lists, { id, name }]);
  if (pid) { const p = store.patients.get(pid); if (p) patch('patients', pid, { lists: [...listIdsOf(p), id] }); }
  if (open) { V.list = id; V.q = ''; renderPatients(); }
  return id;
}
function listOptions(anchor, l) {
  const lists = getLists();
  const i = lists.findIndex((x) => x.id === l.id);
  const move = (d) => { const a = [...lists]; [a[i], a[i + d]] = [a[i + d], a[i]]; saveLists(a); };
  const closedIn = allPatients().filter((p) => p.status === 'closed' && inList(p, l.id));
  menu(anchor, [
    { icon: 'list-plus', label: 'Añadir pacientes…', onClick: () => addToList(l.id) },
    { icon: 'copy', label: 'Copiar el listado', onClick: () => copyList(l.id) },
    { icon: 'pencil', label: 'Cambiar el nombre…', onClick: async () => { const n = await askListName('Nombre de la lista', l.name); if (n) saveLists(getLists().map((x) => (x.id === l.id ? { ...x, name: n } : x))); } },
    i > 0 ? { icon: 'arrow-left', label: 'Mover antes', onClick: () => move(-1) } : null,
    i < lists.length - 1 ? { icon: 'arrow-right', label: 'Mover después', onClick: () => move(1) } : null,
    closedIn.length ? { icon: 'archive', label: `Quitar los cerrados (${closedIn.length})`, onClick: () => removeFromList(l.id, closedIn.map((p) => p.id)) } : null,
    '-',
    { icon: 'trash-2', label: 'Eliminar la lista…', danger: true, onClick: () => deleteList(l) }
  ]);
}
/** Quita pacientes de una lista (con «Deshacer») */
function removeFromList(lid, ids) {
  const prev = ids.map((id) => [id, listIdsOf(store.patients.get(id))]);
  setListsMany(prev.map(([id, ls]) => [id, ls.filter((x) => x !== lid)]));
  undoToast(`${ids.length === 1 ? 'Quitado' : `Quitados ${ids.length}`} de la lista`, () => setListsMany(prev), 8000);
}
function setListsMany(pairs) {
  for (let i = 0; i < pairs.length; i += 400) {
    const b = writeBatch(db);
    pairs.slice(i, i + 400).forEach(([id, ls]) => { if (store.patients.has(id)) b.update(ref('patients', id), { lists: ls }); });
    commitBatch(b);
  }
}
async function deleteList(l) {
  const inIt = allPatients().filter((p) => inList(p, l.id));
  if (!await confirm('Eliminar la lista', `Se elimina «${l.name}». ${inIt.length ? `Sus ${inIt.length} paciente${inIt.length === 1 ? '' : 's'} no se borran: siguen en «Todos».` : ''}`, { okLabel: 'Eliminar', danger: true })) return;
  const before = getLists();
  const prev = inIt.map((p) => [p.id, listIdsOf(p)]);
  saveLists(before.filter((x) => x.id !== l.id));
  setListsMany(prev.map(([id, ls]) => [id, ls.filter((x) => x !== l.id)]));
  if (V.list === l.id) V.list = null;
  renderPatients();
  undoToast('Lista eliminada', () => { saveLists(before); setListsMany(prev); }, 8000);
}
/** Añadir pacientes que ya tengo a una lista: casillas con buscador */
async function addToList(lid) {
  const l = listById(lid);
  if (!l) return;
  const cands = sortPatients(allPatients().filter((p) => p.status !== 'closed'), today());
  if (!cands.length) { toast('No hay pacientes activos'); return; }
  const sel = new Set(cands.filter((p) => inList(p, lid)).map((p) => p.id));
  const start = new Set(sel);
  const q = el('input', { type: 'search', placeholder: 'Buscar paciente', autocomplete: 'off', 'aria-label': 'Buscar paciente' });
  const box = el('div', { class: 'pt-lpick' });
  const draw = () => {
    const words = norm(q.value.trim()).split(/\s+/).filter(Boolean);
    const shown = cands.filter((p) => !words.length || patientMatches(p, words));
    box.replaceChildren(...(shown.length ? shown.map((p) => el('label', { class: 'pt-lpick-row' },
      el('input', { type: 'checkbox', checked: sel.has(p.id), onchange: (e) => { if (e.target.checked) sel.add(p.id); else sel.delete(p.id); } }),
      avatar(p),
      el('span', { class: 'pt-lpick-t' }, el('b', {}, p.ref || 'Paciente'), p.reason ? el('small', {}, p.reason) : null))) : [el('p', { class: 'muted small' }, 'Sin resultados.')]));
  };
  q.addEventListener('input', draw); draw();
  const ok = await modal({ title: `Pacientes en «${l.name}»`, cls: 'dsheet pt-lpick-modal', body: [q, box], actions: [{ label: 'Cancelar' }, { label: 'Guardar', primary: true, value: true }] });
  if (!ok) return;
  const changes = cands.filter((p) => sel.has(p.id) !== start.has(p.id))
    .map((p) => [p.id, sel.has(p.id) ? [...listIdsOf(p), lid] : listIdsOf(p).filter((x) => x !== lid)]);
  if (changes.length) { setListsMany(changes); toast('Lista guardada ✓', 'ok'); }
}
/** Listas de un paciente: casillas + «Nueva lista» (se guarda al momento) */
async function pickLists(p) {
  const draw = () => {
    const mine = new Set(listIdsOf(store.patients.get(p.id) || p));
    return getLists().map((l) => el('button', { class: `chip toggle pt-lt ${mine.has(l.id) ? 'on' : ''}`, type: 'button', style: `--lc:${listColor(getLists(), l.id)}`, onclick: (e) => {
      const cur = listIdsOf(store.patients.get(p.id) || p);
      const next = cur.includes(l.id) ? cur.filter((x) => x !== l.id) : [...cur, l.id];
      patch('patients', p.id, { lists: next });
      const pp = store.patients.get(p.id); if (pp) pp.lists = next;
      e.currentTarget.classList.toggle('on', next.includes(l.id));
    } }, dot(l.id), l.name));
  };
  const wrap = el('div', { class: 'pt-quick pt-lts' }, ...draw());
  await modal({
    title: 'Listas del paciente', cls: 'pt-lists-modal',
    body: [getLists().length ? wrap : el('p', { class: 'muted small' }, 'Aún no tienes listas.'),
      el('button', { class: 'btn sm', type: 'button', onclick: async () => { const id = await newList({ pid: p.id, open: false }); if (id) setTimeout(() => wrap.replaceChildren(...draw()), 120); } }, icon('plus'), ' Nueva lista')],
    actions: [{ label: 'Listo', primary: true }]
  });
}
/** Copiar el listado para el pase: una línea por paciente activo, sin identificación */
function copyList(lid) {
  const l = listById(lid);
  const t = today();
  const ps = sortPatients(activeIn(lid), t);
  if (!ps.length) { toast('No hay pacientes activos en esta lista'); return; }
  const lines = [`${l?.name || 'Lista'} — ${fmtDay(t, t)} (${ps.length})`];
  ps.forEach((p, i) => {
    const n = nextDue(p, t);
    const op = openPend(p);
    lines.push(`${i + 1}. ${[p.ref || 'Paciente', patientLine(p)].filter(Boolean).join(' — ')}`);
    if (n) { const r = relDay(n.day, t); lines.push(`   ${n.st === 'late' ? `Atrasado (${r})` : r.charAt(0).toUpperCase() + r.slice(1)}: ${n.what}`); }
    if (op.length > (n?.kind ? 1 : 0)) lines.push(`   Pendiente: ${op.map((x) => `${pendKind(x.kind).name}${x.text ? ` (${x.text})` : ''}`).join(', ')}`);
  });
  copyText(lines.join('\n')).then((ok) => toast(ok ? 'Listado copiado ✓' : 'No se pudo copiar', ok ? 'ok' : 'error'));
}
/** Avatar (v1.74.0): emoji según edad y sexo en un círculo del color del ámbito + iniciales en una etiqueta debajo */
function avatar(p, { big = false, age = null } = {}) {
  const ini = initialsOf(p.ref);
  return el('span', { class: `pt-av ${big ? 'big' : ''} sc-${p.scope || 'ap'}`, 'aria-hidden': 'true' },
    el('span', { class: 'pt-av-c' }, el('span', { class: 'pt-av-e' }, patientEmoji(p, age))),
    ini && ini !== '?' ? el('span', { class: 'pt-av-ini' }, ini) : null);
}
/** Chip de fecha: rojo atrasado, ámbar hoy, gris futuro */
function dayChip(day, t = today(), { plain = false } = {}) {
  if (!validDay(day)) return null;
  const st = day < t ? 'late' : day === t ? 'today' : 'later';
  const r = relDay(day, t);
  const f = fmtDay(day, t);
  return el('span', { class: `pt-dchip due-${st}`, title: f }, st === 'late' && !plain ? `atrasado · ${r}` : r, r !== f && st !== 'today' ? el('span', { class: 'pt-dchip-f' }, ` · ${f}`) : null);
}
/** Edad corta: «68 a», «8 m», «12 d» */
function ageShort(p, age) {
  if (age) return age.y >= 2 ? `${age.y} a` : age.m >= 1 ? `${age.m} m` : `${age.d} d`;
  return p.age !== null && p.age !== undefined && p.age !== '' && Number(p.age) >= 0 ? `${p.age} a` : '';
}
const statusDot = (p) => el('span', { class: `pt-stdot st-${p.status || 'active'}`, title: statusOf(p.status).name, 'aria-label': statusOf(p.status).name });

function patientRow(p) {
  const op = openPend(p);
  const st = dueState(p, today());
  const nx = nextLine(p);
  const closed = p.status === 'closed';
  const meta = [ageShort(p), SEXES.find((x) => x.id === p.sex)?.name.charAt(0) || ''].filter(Boolean).join(' · ');
  return el('button', { class: `pt-row sc-${p.scope || 'ap'} due-${closed ? 'none' : st} ${closed ? 'is-closed' : ''}`, type: 'button', dataset: { pid: p.id }, onclick: () => ctx.open(p.id) },
    avatar(p),
    el('span', { class: 'pt-row-main' },
      el('span', { class: 'pt-row-t' }, el('span', { class: 'pt-row-ref' }, p.ref || 'Paciente'), meta ? el('span', { class: 'pt-row-meta' }, meta) : null),
      p.reason ? el('span', { class: 'pt-row-s' }, p.reason) : null,
      nx,
      op.length > (nx?.dataset.pend ? 1 : 0) || (p.tags || []).length ? el('span', { class: 'pt-row-chips' },
        op.length > (nx?.dataset.pend ? 1 : 0) ? el('span', { class: 'pt-chip' }, icon('list-checks'), ` ${op.length} pendiente${op.length === 1 ? '' : 's'}`) : null,
        ...(p.tags || []).map((g) => el('span', { class: 'pt-tag' }, g))) : null),
    el('span', { class: 'pt-row-end' }, statusDot(p), icon('chevron-right')));
}
/** Lo próximo que toca, en una línea con su chip de fecha (lista) */
function nextLine(p) {
  if (p.status === 'closed') return el('span', { class: 'pt-row-next is-closed' }, icon('archive'), el('span', { class: 'pt-rn-t' }, p.closedAt ? `Cerrado el ${new Date(p.closedAt).toLocaleDateString('es-ES')}` : 'Cerrado'));
  const n = nextDue(p, today());
  if (!n) return null;
  return el('span', { class: `pt-row-next due-${n.st}`, dataset: n.kind ? { pend: '1' } : {} }, icon(n.icon || 'calendar-check'), el('span', { class: 'pt-rn-t' }, n.what), dayChip(n.day));
}
function listMenu(anchor) {
  menu(anchor, [
    { icon: 'trash-2', label: 'Borrar cerrados antiguos…', onClick: () => purgeClosed() },
    { icon: 'key-round', label: 'Identificación cifrada (Face ID, código)…', onClick: () => manageLocal() },
    { icon: 'shield-check', label: 'Qué se puede apuntar', onClick: () => showRule() }
  ]);
}

/** «Borrar cerrados de más de N meses» (por defecto 6), con confirmación */
async function purgeClosed() {
  const inp = el('input', { type: 'number', inputmode: 'numeric', min: 1, max: 120, value: '6', class: 'pt-months', 'aria-label': 'Meses' });
  const info = el('p', { class: 'muted small' });
  const list = () => oldClosed(allPatients(), Math.max(1, Math.floor(Number(inp.value) || 6)));
  const draw = () => { const n = list().length; info.textContent = n ? `Se borrarán ${n} paciente${n === 1 ? '' : 's'} cerrado${n === 1 ? '' : 's'} con toda su evolución. No se puede deshacer.` : 'No hay pacientes cerrados tan antiguos.'; };
  inp.addEventListener('input', draw); draw();
  const ok = await modal({
    title: 'Borrar cerrados antiguos', cls: 'dsheet',
    body: [el('div', { class: 'pt-months-row' }, el('span', {}, 'Cerrados hace más de'), inp, el('span', {}, 'meses')), info],
    actions: [{ label: 'Cancelar' }, { label: 'Borrar', danger: true, primary: true, value: true }]
  });
  if (!ok) return;
  const ps = list();
  if (!ps.length) { toast('No había nada que borrar'); return; }
  if (!await confirm('¿Seguro?', `Se borran ${ps.length} paciente${ps.length === 1 ? '' : 's'} y su evolución.`, { okLabel: 'Borrar', danger: true })) return;
  deleteMany(ps.map((p) => p.id));
  toast(`Borrados ${ps.length} ✓`, 'ok');
}
function deleteMany(ids) {
  const set = new Set(ids);
  const docs = [...ids.map((id) => ['patients', id]), ...[...store.patientEntries.values()].filter((e) => set.has(e.patientId)).map((e) => ['patientEntries', e.id])];
  for (let i = 0; i < docs.length; i += 400) {
    const b = writeBatch(db);
    docs.slice(i, i + 400).forEach(([c, id]) => b.delete(ref(c, id)));
    commitBatch(b);
  }
}

// ---------- Un paciente ----------
function renderPatient(p) {
  const closed = p.status === 'closed';
  setHead(p.ref || 'Paciente', [
    el('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Opciones del paciente', title: 'Opciones', onclick: (e) => patientMenu(e.currentTarget, p) }, icon('ellipsis'))
  ]);
  const t = today();
  const seg = el('div', { class: 'kt-seg pt-status', role: 'radiogroup', 'aria-label': 'Estado' }, ...STATUSES.map((s) => el('button', {
    type: 'button', role: 'radio', 'aria-checked': String(p.status === s.id), class: p.status === s.id ? 'on' : '',
    onclick: () => setStatus(p, s.id)
  }, s.name)));
  // Revisar el día
  const due = p.reviewAt && validDay(p.reviewAt) ? p.reviewAt : '';
  const dueSt = due ? (due < t ? 'late' : due === t ? 'today' : 'later') : 'none';
  const dateIn = el('input', { type: 'date', value: due, 'aria-label': 'Revisar el día', class: 'pt-date', onchange: (e) => setReview(p, e.target.value) });
  const quick = [['Hoy', t], ['Mañana', addDays(t, 1)], ['3 días', addDays(t, 3)], ['1 sem.', addDays(t, 7)], ['2 sem.', addDays(t, 14)], ['1 mes', addMonths(t, 1)], ['3 meses', addMonths(t, 3)]];
  const review = el('section', { class: `pt-card pt-review due-${dueSt}` },
    el('div', { class: 'pt-card-h' }, icon('calendar-check'), el('b', {}, 'Revisar el día'),
      el('span', { class: 'pt-review-v' }, due ? `${dueSt === 'late' ? 'Atrasado · ' : ''}${relDay(due)}${relDay(due) !== fmtDay(due) ? ` · ${fmtDay(due)}` : ''}` : 'sin fecha')),
    el('div', { class: 'pt-review-row' }, dateIn, due ? el('button', { class: 'btn sm', type: 'button', onclick: () => setReview(p, '') }, 'Quitar') : null),
    el('div', { class: 'pt-quick' }, ...quick.map(([l, v]) => el('button', { class: `chip toggle ${due === v ? 'on' : ''}`, type: 'button', onclick: () => setReview(p, v) }, l))));
  // Pendientes
  const pend = Array.isArray(p.pend) ? p.pend : [];
  const sortedPend = [...pend].sort((a, b) => (a.done !== b.done ? (a.done ? 1 : -1) : (a.due || '9') < (b.due || '9') ? -1 : 1));
  const pendBox = el('section', { class: 'pt-card' },
    el('div', { class: 'pt-card-h' }, icon('list-checks'), el('b', {}, 'Pendientes'), pend.length ? el('span', { class: 'pt-n', title: `${openPend(p).length} sin hacer de ${pend.length}` }, openPend(p).length ? `${openPend(p).length}/${pend.length}` : `${pend.length} ✓`) : null,
      el('span', { class: 'spacer' }), el('button', { class: 'btn sm pt-add', type: 'button', 'aria-label': 'Añadir pendiente', title: 'Añadir pendiente', onclick: () => editPend(p, null) }, icon('plus'), el('span', {}, 'Pendiente'))),
    sortedPend.length ? el('div', { class: 'pt-pends' }, ...sortedPend.map((x) => pendRow(p, x, t)))
      : el('p', { class: 'muted small pt-none' }, 'Analíticas, cultivos, imagen, interconsultas, llamadas… con su fecha.'));
  // Evolución
  const entries = entriesOf(p.id);
  const evo = el('section', { class: 'pt-card' },
    el('div', { class: 'pt-card-h' }, icon('activity'), el('b', {}, 'Evolución'), entries.length ? el('span', { class: 'pt-n' }, String(entries.length)) : null,
      el('span', { class: 'spacer' }), el('button', { class: 'btn sm pt-add', type: 'button', 'aria-label': 'Añadir entrada', title: 'Añadir entrada', onclick: () => editEntry(p, null) }, icon('plus'), el('span', {}, 'Entrada'))),
    charts(entries),
    entries.length ? el('div', { class: 'pt-entries pt-timeline' }, ...entries.map((e) => entryCard(p, e)))
      : el('p', { class: 'muted small pt-none' }, 'Entradas por fecha: lo que ves, constantes (TA, FC, Sat O₂, glucemia, peso…) y cambios de tratamiento.'));
  const loc = idsOf(p);
  const age = loc && !loc.error ? ageFrom(loc.dob) : null;
  if (age && age.y !== p.age) patch('patients', p.id, { age: age.y }); // la edad (sin la fecha) sí se sincroniza; sin updatedAt
  const ageTxt = age ? age.text : p.age !== null && p.age !== undefined && p.age !== '' ? `${p.age} años` : '';
  const sexName = SEXES.find((x) => x.id === p.sex)?.name || '';
  const next = nextDue(p, t);
  const last = lastVitals(entries);
  const ageTx = ageShort(p, age);
  const nextBox = next ? el('div', { class: `pt-next due-${next.st}` },
    el('span', { class: 'pt-next-ic' }, icon(next.icon || 'calendar-check')),
    el('span', { class: 'pt-next-m' }, el('small', {}, next.st === 'late' ? 'Atrasado' : next.st === 'today' ? 'Hoy' : 'Próximo'), el('b', {}, next.what)),
    dayChip(next.day, t, { plain: true })) : null;
  $('#pt-inner').replaceChildren(
    el('section', { class: `pt-card pt-info pt-hero sc-${p.scope || 'ap'}` },
      el('div', { class: 'pt-info-head' },
        avatar(p, { big: true, age: age ? age.y : null }),
        el('div', { class: 'pt-info-main' },
          el('div', { class: 'pt-info-ref' }, p.ref || 'Paciente'),
          el('div', { class: 'pt-info-sub' },
            el('span', { class: `pt-scope sc-${p.scope || 'ap'}`, title: scopeOf(p.scope).long }, scopeOf(p.scope).name),
            ageTx ? el('span', { class: 'pt-chip', title: age ? `${age.text} · calculada con la fecha de nacimiento` : `${p.age} años` }, age ? icon('cake') : null, ` ${ageTx}`) : null,
            sexName ? el('span', { class: 'pt-chip' }, sexName) : null,
            el('span', { class: `pt-chip pt-st st-${p.status || 'active'}` }, el('span', { class: `pt-stdot st-${p.status || 'active'}` }), ` ${statusOf(p.status).name}`))),
        el('button', { class: 'btn sm pt-edit-btn', type: 'button', onclick: () => editPatient(p) }, icon('pencil'), el('span', {}, ' Editar'))),
      p.reason ? el('p', { class: 'pt-reason' }, p.reason) : el('p', { class: 'muted small pt-reason-none' }, 'Sin motivo ni diagnóstico.'),
      (p.tags || []).length ? el('div', { class: 'pt-info-tags' }, ...(p.tags || []).map((g) => el('span', { class: 'pt-tag' }, icon('tag'), g))) : null,
      patListsRow(p),
      nextBox,
      last ? el('div', { class: 'pt-lastv' }, icon('heart-pulse'), el('span', {}, el('b', {}, 'Últimas constantes: '), last)) : null,
      seg,
      closed && p.closedAt ? el('p', { class: 'muted small' }, `Cerrado el ${new Date(p.closedAt).toLocaleDateString('es-ES')}`) : null),
    ...[identCard(p, loc), pendBox, closed ? null : review, evo].filter(Boolean)); // replaceChildren(null) pinta «null»
  setBar(closed ? [
    el('span', { class: 'kt-bar-t' }, 'Paciente cerrado (archivado)'),
    el('button', { class: 'btn primary', type: 'button', onclick: () => setStatus(p, 'active') }, icon('archive-restore'), el('span', {}, ' Reabrir'))
  ] : [
    el('button', { class: 'btn', type: 'button', onclick: () => editPend(p, null) }, icon('list-checks'), el('span', {}, ' Pendiente')),
    el('button', { class: 'btn', type: 'button', onclick: () => editEntry(p, null) }, icon('activity'), el('span', {}, ' Entrada')),
    el('span', { class: 'spacer' }),
    el('button', { class: 'btn', type: 'button', onclick: () => setStatus(p, 'closed') }, icon('archive'), el('span', {}, ' Cerrar'))
  ]);
}
/** Listas en la ficha: chips (tocar = abrir esa lista) + «Listas» */
function patListsRow(p) {
  const mine = getLists().filter((l) => listIdsOf(p).includes(l.id));
  return el('div', { class: 'pt-plists' },
    ...mine.map((l) => el('button', { class: 'pt-lt-chip', type: 'button', style: `--lc:${listColor(getLists(), l.id)}`, title: `Ver la lista «${l.name}»`, onclick: () => { V.list = l.id; V.filter = 'open'; ctx.close(); } }, dot(l.id), l.name)),
    el('button', { class: 'pt-lt-add', type: 'button', onclick: () => pickLists(p) }, icon(mine.length ? 'pencil' : 'list-plus'), el('span', {}, mine.length ? 'Listas' : 'Añadir a una lista')));
}
function patientMenu(anchor, p) {
  menu(anchor, [
    { icon: 'pencil', label: 'Editar datos', onClick: () => editPatient(p) },
    { icon: 'list-plus', label: 'Listas…', onClick: () => pickLists(p) },
    { icon: 'copy', label: 'Copiar resumen (sin identificación)', onClick: () => copySummary(p) },
    isUnlocked() ? { icon: 'lock', label: 'Bloquear la identificación', onClick: () => lock() } : null,
    p.status === 'closed' ? { icon: 'archive-restore', label: 'Reabrir', onClick: () => setStatus(p, 'active') } : { icon: 'archive', label: 'Cerrar (archivar)', onClick: () => setStatus(p, 'closed') },
    '-',
    { icon: 'trash-2', label: 'Borrar paciente…', danger: true, onClick: () => deletePatient(p) }
  ]);
}
function setStatus(p, status) {
  if (p.status === status) return;
  const prev = { status: p.status || 'active', closedAt: p.closedAt || 0, idx: p.idx || null };
  const now = Date.now();
  // v1.68.0: al cerrar se borra la identificación (CIA, nacimiento, teléfonos); «Deshacer» la devuelve
  patch('patients', p.id, { status, closedAt: status === 'closed' ? now : 0, ...(status === 'closed' ? { idx: null } : {}), updatedAt: now });
  if (status === 'closed') undoToast(prev.idx ? 'Paciente cerrado: archivado y su identificación borrada' : 'Paciente cerrado y archivado (está en «Cerrados»)', () => patch('patients', p.id, { ...prev, updatedAt: Date.now() }), 8000);
  else if (prev.status === 'closed') toast('Paciente reabierto', 'ok');
}
function setReview(p, v) {
  patch('patients', p.id, { reviewAt: validDay(v) ? v : '', updatedAt: Date.now() });
}
async function deletePatient(p) {
  const n = entriesOf(p.id).length;
  if (!await confirm('Borrar paciente', `Se borra «${p.ref || 'Paciente'}»${n ? ` y sus ${n} entradas de evolución` : ''}. No se puede deshacer.`, { okLabel: 'Borrar', danger: true })) return;
  deleteMany([p.id]);
  ctx.close();
  toast('Paciente borrado', 'ok');
}

/** Lo próximo que toca: «Revisar» o el pendiente más cercano */
function nextDue(p, t) {
  if (p.status === 'closed') return null;
  const cands = [];
  if (validDay(p.reviewAt)) cands.push({ day: p.reviewAt, what: 'revisar' });
  for (const x of openPend(p)) if (validDay(x.due)) cands.push({ day: x.due, kind: x.kind, label: x.text, what: `${pendKind(x.kind).name.toLowerCase()}${x.text ? ` (${x.text})` : ''}` });
  if (!cands.length) return null;
  cands.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
  const c = cands[0];
  const st = c.day < t ? 'late' : c.day === t ? 'today' : 'later';
  const when = relDay(c.day, t);
  const what = c.kind ? `${pendKind(c.kind).name}${c.label ? `: ${c.label}` : ''}` : 'Revisar';
  return { st, what, day: c.day, kind: c.kind || '', icon: c.kind ? pendKind(c.kind).icon : 'calendar-check', text: `${st === 'late' ? 'atrasado · ' : ''}${when}${when !== fmtDay(c.day, t) ? ` (${fmtDay(c.day, t)})` : ''} · ${c.what}` };
}
/** Últimas constantes (de la entrada más reciente que tenga alguna) */
function lastVitals(entries) {
  const e = entries.find((x) => x.vitals && Object.keys(x.vitals).length);
  if (!e) return '';
  const parts = VITALS.map((v) => { const t = vitalText(e.vitals, v.id); return t ? `${v.short || v.name} ${t}` : ''; }).filter(Boolean);
  return parts.length ? `${parts.join(' · ')} — ${relDay(e.date)}` : '';
}
/** Texto local para el buscador (solo desbloqueado; nunca sale del dispositivo) */
function localSearchEntry(p) {
  const r = idsCached(p);
  if (!r || r.error) return {};
  return { text: [r.cia, ...(r.phones || []).flatMap((x) => [x.num, x.num.replace(/^\+34/, ''), x.note])].filter(Boolean).join(' ') };
}
/** Resumen para el pase o un informe: sin CIA, fecha de nacimiento ni teléfonos */
function copySummary(p) {
  const t = today();
  const entries = entriesOf(p.id);
  const lines = [`${p.ref || 'Paciente'} — ${patientLine(p) || scopeOf(p.scope).name}`];
  if ((p.tags || []).length) lines.push(`Etiquetas: ${p.tags.join(', ')}`);
  if (validDay(p.reviewAt) && p.status !== 'closed') lines.push(`Revisar: ${fmtDay(p.reviewAt, t)}`);
  const op = openPend(p);
  if (op.length) lines.push('Pendiente:', ...op.map((x) => `- ${pendKind(x.kind).name}${x.text ? `: ${x.text}` : ''}${validDay(x.due) ? ` (${fmtDay(x.due, t)})` : ''}`));
  const done = (p.pend || []).filter((x) => x.done && x.result);
  if (done.length) lines.push('Resultados:', ...done.map((x) => `- ${x.text || pendKind(x.kind).name}: ${x.result}`));
  const e = entries[0];
  if (e) {
    const v = VITALS.map((x) => { const s = vitalText(e.vitals || {}, x.id); return s ? `${x.short || x.name} ${s}` : ''; }).filter(Boolean).join(', ');
    lines.push(`Última evolución (${fmtDay(e.date, t)}): ${[e.text, v, e.tx ? `Tto: ${e.tx}` : ''].filter(Boolean).join(' · ')}`);
  }
  copyText(lines.join('\n')).then((ok) => toast(ok ? 'Resumen copiado ✓' : 'No se pudo copiar', ok ? 'ok' : 'error'));
}

// ---------- Identificación cifrada de extremo a extremo (v1.67.0; Face ID, aprobar desde el móvil y código de recuperación v1.68.0) ----------
const secretInput = (label, { pin = false, code = false } = {}) => el('input', pin
  ? { type: 'password', inputmode: 'numeric', pattern: '[0-9]*', maxlength: 8, autocomplete: 'off', class: 'pt-pin', 'aria-label': label, placeholder: '••••••' }
  : code ? { type: 'text', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', class: 'pt-pass mono', 'aria-label': label, placeholder: 'XXXX-XXXX-XXXX-XXXX-XXXX-XXXX' }
    : { type: 'password', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', class: 'pt-pass', 'aria-label': label, placeholder: 'Tu frase de acceso' });
const pinRow = (label, input) => el('label', { class: 'pt-pin-row' }, el('span', {}, label), input);
const errP = () => el('p', { class: 'pt-pin-err', role: 'alert' });
const closeTop = () => [...document.querySelectorAll('.modal-back')].pop()?.querySelector('.modal-head .icon-btn')?.click();
const trusted = () => !ctx.isPublic();
const secretName = () => (usesRecovery() ? 'código de recuperación' : 'frase de acceso');
const devLabel = () => {
  const ua = navigator.userAgent;
  const os = /iPhone|iPad/.test(ua) ? 'iPhone/iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'Dispositivo';
  const br = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : '';
  return `${ctx.isPublic() ? 'Ordenador público · ' : ''}${os}${br ? ` · ${br}` : ''}`;
};

/** Desbloquea (o configura la primera vez). → true si queda desbloqueado. */
export async function ensureUnlocked() {
  if (!cryptoOk()) { toast('Este navegador no permite el cifrado', 'error'); return false; }
  if (isUnlocked()) return true;
  if (!keyKnown()) { toast('Espera a que carguen los datos', 'error'); return false; }
  if (!hasKey()) return setupUI();
  await loadPin();
  if (trusted() && bioReady()) {
    try { if (await bioUnlock()) { await afterUnlock(); return true; } } catch (e) { if (!e.cancelled) console.warn(e); }
  }
  return unlockUI();
}
async function afterUnlock() {
  openAll(allPatients());
  if (trusted() && await legacyCount()) migrateLegacy();
}
/** Ventana de desbloqueo con todas las formas posibles */
async function unlockUI() {
  await loadPin();
  const bio = trusted() && bioReady(), pin = trusted() && pinReady();
  const canBio = !bio && trusted() && await bioSupported().catch(() => false);
  let result = false;
  const err = errP();
  const pinIn = pin ? secretInput('PIN', { pin: true }) : null;
  const pinBox = pin ? el('div', { class: 'pt-unlock-pin' }, pinRow('PIN de este dispositivo', pinIn),
    el('button', { class: 'btn', type: 'button', onclick: () => tryPin() }, 'Desbloquear con PIN')) : null;
  const tryPin = async () => {
    try { if (await unlockPin(pinIn.value)) { result = true; closeTop(); return; } err.textContent = 'PIN incorrecto.'; }
    catch (e) { err.textContent = e.message; pinBox.remove(); }
    pinIn.value = ''; pinIn.focus();
  };
  if (pinIn) pinIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') tryPin(); });
  const big = (ic, label, sub, fn, cls = '') => el('button', { class: `pt-unlock-opt ${cls}`, type: 'button', onclick: fn }, icon(ic),
    el('span', {}, el('b', {}, label), sub ? el('span', { class: 'muted small' }, sub) : null));
  await modal({
    title: 'Desbloquear identificación', cls: 'pt-pinbox pt-unlock',
    body: [
      bio ? big('scan-face', 'Face ID / huella', 'En este dispositivo', async () => {
        try { if (await bioUnlock()) { result = true; closeTop(); } } catch (e) { if (!e.cancelled) err.textContent = e.message; }
      }, 'primary') : null,
      canBio ? big('scan-face', 'Activar Face ID en este dispositivo', 'No está activado aquí: entra una vez con el código de recuperación y queda activado', () => {
        closeTop(); result = 'secret-bio';
      }, 'primary') : null,
      pinBox,
      big('smartphone', 'Aprobar desde otro dispositivo', 'Abre Dr.Folio en el móvil donde tengas Face ID y aprueba', async () => {
        closeTop(); result = 'phone';
      }, bio || canBio ? '' : 'primary'),
      big('key-round', `Usar el ${secretName()}`, usesRecovery() ? 'El que imprimiste al configurar' : null, () => { closeTop(); result = 'secret'; }),
      err],
    actions: [{ label: 'Cancelar' }]
  });
  if (result === 'phone') return phoneUI();
  if (result === 'secret') return secretUI();
  if (result === 'secret-bio') return secretUI({ wantBio: true });
  if (result === true) { await afterUnlock(); return true; }
  return false;
}
/** Este dispositivo pide acceso al móvil */
async function phoneUI() {
  let req;
  try { req = await requestUnlock(devLabel()); } catch (e) { toast(e.message, 'error'); return false; }
  const status = el('p', { class: 'muted small pt-wait' }, el('span', { class: 'pt-spin' }), ' Esperando la aprobación…');
  let outcome = null;
  req.done.then((v) => { outcome = v; closeTop(); });
  await modal({
    title: 'Aprueba desde tu móvil', cls: 'pt-pinbox pt-phone-req',
    body: [
      el('ol', { class: 'pt-steps' },
        el('li', {}, 'Abre Dr.Folio en tu móvil (ya desbloqueado o con Face ID).'),
        el('li', {}, 'Saldrá «Un dispositivo pide acceso». Comprueba que el código es este:'),
        el('li', {}, 'Toca «Aprobar con Face ID».')),
      el('div', { class: 'pt-code', 'aria-label': `Código ${req.code}` }, ...req.code.split('').map((c) => el('span', {}, c))),
      status,
      el('p', { class: 'muted small' }, 'Caduca en 3 minutos. Si el código del móvil no coincide, rechaza la petición.')],
    actions: [{ label: 'Cancelar' }]
  });
  if (!outcome) { req.cancel(); return false; }
  if (outcome === 'ok') { toast('Desbloqueada ✓', 'ok'); await afterUnlock(); return true; }
  toast(outcome === 'denied' ? 'Petición rechazada en el móvil' : 'La petición ha caducado', 'error');
  return false;
}
/** Código de recuperación (o frase de acceso de v1.67.0) */
async function secretUI({ wantBio = false } = {}) {
  const a = secretInput(secretName(), { code: usesRecovery() });
  const err = errP();
  const ok = await modal({
    title: usesRecovery() ? 'Código de recuperación' : 'Frase de acceso', cls: 'pt-pinbox',
    body: [
      el('p', { class: 'pt-local-note' }, icon('lock'), el('span', {}, usesRecovery()
        ? 'Escribe el código que imprimiste al configurar la identificación (los guiones no hacen falta).'
        : 'Escribe tu frase de acceso.', ctx.isPublic() ? ' En este ordenador no se guarda nada.' : '')),
      pinRow(usesRecovery() ? 'Código de recuperación' : 'Frase de acceso', a),
      err,
      el('button', { class: 'linklike small', type: 'button', onclick: () => forgotPass() }, `¿Has perdido el ${secretName()}?`)],
    actions: [{ label: 'Cancelar' }, { label: 'Desbloquear', primary: true, value: true, onClick: async () => {
      err.textContent = 'Comprobando…';
      try {
        if (await unlockPass(a.value)) return true;
        err.textContent = usesRecovery() ? 'Código incorrecto.' : 'Frase incorrecta.';
      } catch (e) { err.textContent = e.message; }
      a.select?.(); a.focus();
      return false;
    } }]
  });
  if (!ok || !isUnlocked()) return false;
  await afterUnlock();
  if (trusted() && !bioReady() && (wantBio || !pinReady())) await offerQuick();
  if (!usesRecovery()) await recoveryUI({ upgrade: true });
  return true;
}
/** Primera vez: código de recuperación + Face ID */
async function setupUI() {
  const ok = await modal({
    title: 'Identificación cifrada', cls: 'pt-pinbox',
    body: [
      el('p', { class: 'pt-local-note' }, icon('lock'), el('span', {}, 'El CIA/AR, la fecha de nacimiento y los teléfonos se ', el('b', {}, 'cifran en tu dispositivo'), ' antes de guardarse: los ves en todos tus dispositivos y nadie más puede leerlos, ni Google ni quien tenga la copia de seguridad.')),
      el('ol', { class: 'pt-steps' },
        el('li', {}, el('b', {}, 'Código de recuperación: '), 'lo imprimes o lo apuntas una vez y lo guardas en casa. Solo hace falta si pierdes el móvil.'),
        el('li', {}, el('b', {}, 'Face ID / huella '), 'en tu móvil para el día a día.'),
        el('li', {}, el('b', {}, 'En el ordenador del centro '), 'u otro dispositivo: «Aprobar desde el móvil».'))],
    actions: [{ label: 'Cancelar' }, { label: 'Empezar', primary: true, value: true }]
  });
  if (!ok) return false;
  const code = newRecoveryCode();
  if (!await showRecovery(code)) return false;
  try { await createKey(code, { mode: 'recovery' }); } catch (e) { toast(e.message, 'error'); return false; }
  await afterUnlock();
  if (trusted()) await offerQuick();
  return true;
}
/** Enseña el código y pide confirmar que se ha guardado (escribiendo el último grupo). → true */
async function showRecovery(code, { upgrade = false } = {}) {
  const last = code.split('-').pop();
  const check = el('input', { type: 'text', maxlength: 4, autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', class: 'mono pt-code-check', 'aria-label': 'Últimos 4 caracteres', placeholder: 'XXXX' });
  const err = errP();
  const txt = `Dr.Folio · Código de recuperación de la identificación de pacientes\n\n${code}\n\nGuárdalo en un lugar seguro. Sirve para desbloquear la identificación si pierdes el móvil. Quien lo tenga (y entre en tu cuenta) podría leerla.\nCreado: ${new Date().toLocaleDateString('es-ES')}\n`;
  const download = () => {
    const a = el('a', { href: URL.createObjectURL(new Blob([txt], { type: 'text/plain' })), download: 'drfolio-codigo-recuperacion.txt' });
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const print = () => {
    const w = window.open('', '_blank');
    if (!w) { toast('No se pudo abrir la ventana de impresión', 'error'); return; }
    w.document.write('<!doctype html><title>Código de recuperación</title><body style="font-family:sans-serif;padding:40px"><h2>Dr.Folio · Código de recuperación</h2><p style="font:28px monospace;letter-spacing:2px"></p><p>Guárdalo en un lugar seguro. Sirve para desbloquear la identificación de pacientes si pierdes el móvil.</p></body>');
    w.document.querySelector('p').textContent = code;
    w.document.close(); w.focus(); w.print();
  };
  return !!await modal({
    title: 'Tu código de recuperación', cls: 'pt-pinbox pt-recovery',
    body: [
      upgrade ? el('p', {}, 'A partir de ahora la frase de acceso se sustituye por este código: no tienes que memorizar nada.') : null,
      el('div', { class: 'pt-reccode mono' }, code),
      el('div', { class: 'pt-local-acts' },
        el('button', { class: 'btn', type: 'button', onclick: print }, icon('printer'), ' Imprimir'),
        el('button', { class: 'btn', type: 'button', onclick: download }, icon('download'), ' Descargar .txt'),
        el('button', { class: 'btn', type: 'button', onclick: () => copyText(code).then((ok) => toast(ok ? 'Copiado ✓' : 'No se pudo copiar', ok ? 'ok' : 'error')) }, icon('copy'), ' Copiar')),
      el('p', { class: 'pt-warn small' }, icon('triangle-alert'), el('span', {}, el('b', {}, 'Guárdalo fuera del móvil'), ' (papel en casa). No se guarda en ningún sitio: si pierdes el móvil y el código, la identificación no se puede recuperar (el resto de las fichas sí).')),
      pinRow('Para comprobar que lo has guardado, escribe sus últimos 4 caracteres', check),
      err],
    actions: [{ label: 'Cancelar' }, { label: 'Lo he guardado', primary: true, value: true, onClick: () => {
      if (normRecovery(check.value) !== last) { err.textContent = 'No coincide con el final del código.'; check.focus(); return false; }
      return true;
    } }]
  }).then(async (ok) => {
    if (ok && upgrade) { try { await setRecovery(code); toast('Código de recuperación guardado ✓', 'ok'); } catch (e) { toast(e.message, 'error'); return false; } }
    return ok;
  });
}
const recoveryUI = (opts) => showRecovery(newRecoveryCode(), opts);
/** Ofrece Face ID (o, si no hay, un PIN) en este dispositivo */
async function offerQuick() {
  if (!trusted() || !isUnlocked()) return;
  if (await bioSupported()) {
    const err = errP();
    const go = await modal({
      title: 'Face ID / huella en este dispositivo', cls: 'pt-pinbox',
      body: [el('p', {}, 'Para desbloquear con la cara o la huella, sin escribir nada. Y para aprobar desde aquí el acceso de otros dispositivos (el ordenador del centro).'), err],
      actions: [{ label: 'Ahora no' }, { label: 'Activar', primary: true, value: true, onClick: async () => {
        try {
          const r = await bioSetup();
          if (r === 'again') {
            err.textContent = '';
            return await modal({
              title: 'Último paso', cls: 'pt-pinbox',
              body: el('p', {}, 'Confirma otra vez con Face ID / huella para terminar.'),
              actions: [{ label: 'Cancelar' }, { label: 'Confirmar', primary: true, value: true, onClick: async () => {
                try { await bioFinish(); return true; } catch (e) { toast(e.cancelled ? 'Cancelado' : e.message, 'error'); return false; }
              } }]
            }).then((v) => !!v);
          }
          return true;
        } catch (e) { err.textContent = e.cancelled ? 'Cancelado. Puedes volver a intentarlo.' : e.message; return false; }
      } }]
    });
    if (go && bioReady()) { toast('Face ID activado ✓', 'ok'); return; }
    if (go === undefined || go === false) return;
  }
  await offerPin();
}
async function offerPin() {
  const a = secretInput('PIN', { pin: true }), b = secretInput('Repite el PIN', { pin: true });
  const err = errP();
  await modal({
    title: 'PIN para este dispositivo', cls: 'pt-pinbox',
    body: [el('p', {}, 'Opcional: para no tener que aprobar desde el móvil cada vez en este dispositivo. El PIN solo vale aquí. Que no sea tu DNI ni tu fecha de nacimiento.'),
      pinRow('PIN (6 a 8 cifras)', a), pinRow('Repite el PIN', b), err],
    actions: [{ label: 'Ahora no' }, { label: 'Guardar PIN', primary: true, onClick: async () => {
      if (!pinOk(a.value)) { err.textContent = 'El PIN son de 6 a 8 cifras.'; a.focus(); return false; }
      if (a.value !== b.value) { err.textContent = 'Los dos PIN no coinciden.'; b.focus(); return false; }
      try { await setPin(a.value); } catch (e) { err.textContent = e.message; return false; }
      toast('PIN guardado en este dispositivo ✓', 'ok');
      return true;
    } }]
  });
}
async function forgotPass() {
  if (!await confirm(`He perdido el ${secretName()}`, `Si todavía puedes desbloquear en tu móvil (Face ID o PIN), hazlo allí y genera un código nuevo en «Identificación cifrada…». Si no, sin él no se pueden descifrar: se borrarán el CIA, la fecha de nacimiento y los teléfonos de TODOS los pacientes, en todos tus dispositivos. El resto de las fichas no cambia.`, { okLabel: 'Borrar la identificación', danger: true })) return;
  await wipeKey(allPatients());
  document.querySelectorAll('.modal-back.has-pt-pinbox').forEach((m) => m.querySelector('.modal-head .icon-btn')?.click());
  toast('Identificación borrada. Puedes configurarla de nuevo.', 'ok');
}

// ---------- En el móvil: aprobar la petición de otro dispositivo ----------
let reqShown = '';
export async function checkUnlockRequests() {
  if (!trusted() || !cryptoOk() || !keyKnown() || !hasKey()) return;
  const req = pendingReq();
  if (!req || reqShown === req.id) return;
  reqShown = req.id;
  await loadPin();
  const code = await reqCode(req.pub);
  const wasLocked = !isUnlocked();
  const err = errP();
  const ago = Math.max(0, Math.round((Date.now() - (req.createdAt || Date.now())) / 1000));
  const watch = setInterval(() => { const r = pendingReq(); if (!r || r.id !== req.id) closeTop(); }, 1000);
  const res = await modal({
    title: 'Un dispositivo pide acceso', cls: 'pt-pinbox pt-approve',
    body: [
      el('p', {}, 'Quiere ver la identificación de tus pacientes (CIA, nacimiento, teléfonos).'),
      el('p', { class: 'muted small' }, icon('monitor'), ` ${req.label || 'Dispositivo'} · hace ${ago < 60 ? `${ago} s` : `${Math.round(ago / 60)} min`}`),
      el('p', {}, el('b', {}, 'Aprueba solo si este código es el que ves en la pantalla del otro dispositivo:')),
      el('div', { class: 'pt-code' }, ...code.split('').map((c) => el('span', {}, c))),
      err],
    actions: [{ label: 'Rechazar', value: 'deny' }, { label: bioReady() && wasLocked ? 'Aprobar con Face ID' : 'Aprobar', primary: true, value: 'ok', onClick: async () => {
      try {
        if (!isUnlocked()) {
          let ok = false;
          if (bioReady()) { try { ok = await bioUnlock(); } catch (e) { if (!e.cancelled) err.textContent = e.message; return false; } }
          else { ok = await ensureUnlocked(); }
          if (!ok) return false;
        }
        await approveReq(req);
        if (wasLocked) lock();
        return true;
      } catch (e) { err.textContent = e.message; return false; }
    } }]
  });
  clearInterval(watch);
  if (res === 'ok') toast('Acceso aprobado ✓', 'ok');
  else if (res === 'deny') { denyReq(req); toast('Petición rechazada'); }
}

/** Pasa lo guardado «solo en este dispositivo» (v1.65.0) a la identificación cifrada sincronizada */
async function migrateLegacy() {
  const n = await legacyCount();
  if (!n || !isUnlocked()) return;
  const a = secretInput('PIN antiguo', { pin: true });
  a.maxLength = 8; a.placeholder = '••••';
  const err = errP();
  const ok = await modal({
    title: 'Pasar la identificación guardada en este dispositivo', cls: 'pt-pinbox',
    body: [el('p', {}, `En este dispositivo hay identificación de ${n} paciente${n === 1 ? '' : 's'} guardada con el PIN de antes (4 a 8 cifras). Escríbelo para pasarla al sistema nuevo (cifrado y visible en todos tus dispositivos).`),
      pinRow('PIN antiguo', a), err],
    actions: [{ label: 'Ahora no' }, { label: 'Pasar', primary: true, value: true, onClick: async () => {
      const m = await legacyRead(a.value);
      if (!m) { err.textContent = 'PIN incorrecto.'; a.value = ''; a.focus(); return false; }
      let done = 0;
      for (const [pid, data] of m) {
        const p = store.patients.get(pid);
        if (!p || localEmpty(data)) continue;
        const cur = idsCached(p);
        const merged = cur && !cur.error ? { cia: cur.cia || data.cia, dob: cur.dob || data.dob, phones: [...(cur.phones || []), ...data.phones.filter((x) => !(cur.phones || []).some((y) => y.num === x.num))] } : data;
        patch('patients', pid, { idx: await sealIds(pid, merged) });
        done++;
      }
      await legacyWipe();
      toast(`Identificación pasada: ${done} paciente${done === 1 ? '' : 's'} ✓`, 'ok');
      return true;
    } }]
  });
  return ok;
}
async function manageLocal() {
  await loadPin();
  const has = hasKey();
  const legacy = trusted() ? await legacyCount() : 0;
  const canBio = trusted() && await bioSupported();
  const btn = (ic, label, fn, cls = '') => el('button', { class: `btn ${cls}`, type: 'button', onclick: fn }, icon(ic), ` ${label}`);
  const run = (fn) => async () => { closeTop(); await fn(); };
  const st = (ok, txt) => el('li', { class: ok ? 'on' : '' }, icon(ok ? 'circle-check' : 'circle'), ` ${txt}`);
  modal({
    title: 'Identificación cifrada', cls: 'dsheet pt-manage',
    body: [
      el('p', { class: 'pt-local-note' }, icon('lock'), el('span', {}, LOCAL_TXT, '.')),
      el('p', {}, el('b', {}, !has ? 'Sin configurar.' : isUnlocked() ? 'Desbloqueada en este dispositivo.' : 'Bloqueada.')),
      has ? el('ul', { class: 'pt-status-list' },
        st(usesRecovery(), usesRecovery() ? 'Código de recuperación creado' : 'Con frase de acceso (antigua): mejor un código de recuperación'),
        trusted() ? st(bioReady(), bioReady() ? 'Face ID / huella activado aquí' : canBio ? 'Face ID / huella sin activar aquí' : 'Este dispositivo no permite Face ID') : null,
        trusted() ? st(pinReady(), pinReady() ? 'PIN en este dispositivo' : 'Sin PIN en este dispositivo') : st(true, 'Ordenador público: no se guarda nada aquí')) : null,
      legacy ? el('p', { class: 'pt-warn small' }, icon('triangle-alert'), el('span', {}, `Hay identificación antigua de ${legacy} paciente${legacy === 1 ? '' : 's'} solo en este dispositivo: desbloquea para pasarla.`)) : null,
      el('p', { class: 'muted small' }, 'Se bloquea sola a los 15 minutos sin usarla, al volver a la app tras un rato y al cerrar sesión. Al cerrar un paciente se borra su identificación.'),
      el('div', { class: 'pt-local-acts' },
        !has ? btn('key-round', 'Configurar', run(ensureUnlocked), 'primary') : null,
        has && !isUnlocked() ? btn('lock-open', 'Desbloquear', run(ensureUnlocked), 'primary') : null,
        has && isUnlocked() ? btn('lock', 'Bloquear', () => { lock(); closeTop(); toast('Bloqueada'); }) : null,
        has && isUnlocked() && legacy ? btn('folder-input', 'Pasar la antigua', run(migrateLegacy)) : null,
        has && isUnlocked() && canBio ? btn('scan-face', bioReady() ? 'Volver a activar Face ID' : 'Activar Face ID / huella', run(offerQuick)) : null,
        has && trusted() && bioReady() ? btn('x', 'Quitar Face ID de este dispositivo', async () => { await bioForget(); closeTop(); toast('Face ID quitado'); }) : null,
        has && trusted() && isUnlocked() ? btn('key-round', pinReady() ? 'Cambiar PIN' : 'Crear PIN', run(offerPin)) : null,
        has && trusted() && pinReady() ? btn('x', 'Quitar PIN de este dispositivo', async () => { await forgetPin(); closeTop(); toast('PIN quitado'); }) : null,
        has && isUnlocked() ? btn('printer', usesRecovery() ? 'Nuevo código de recuperación' : 'Crear código de recuperación', run(() => recoveryUI({ upgrade: true }))) : null,
        has ? btn('trash-2', `He perdido el ${secretName()}: borrar la identificación`, run(forgotPass), 'danger') : null)]
  });
}

function identCard(p, loc) {
  if (!cryptoOk() || !keyKnown()) return null;
  const head = (...extra) => [el('div', { class: 'pt-card-h pt-ident-top' }, icon('id-card'), el('b', {}, 'Identificación'), el('span', { class: 'spacer' }), ...extra),
    el('div', { class: 'pt-local-badge', title: LOCAL_TXT }, icon(isUnlocked() ? 'lock-open' : 'lock'), isUnlocked() ? ' Cifrada · desbloqueada' : ' Cifrada · solo tú puedes leerla')];
  const box = (...kids) => el('section', { class: 'pt-card pt-ident' }, ...kids.flat());
  if (p.status === 'closed' && !p.idx) return box(head(), el('p', { class: 'muted small pt-none' }, 'Se borró al cerrar el paciente. Si lo reabres, puedes volver a añadirla.'));
  if (!hasKey()) {
    return box(head(), el('p', { class: 'muted small pt-none' }, 'CIA/AR, fecha de nacimiento (con la edad calculada) y teléfonos, cifrados: los ves en todos tus dispositivos y nadie más puede leerlos.'),
      el('button', { class: 'btn sm', type: 'button', onclick: async () => { if (await ensureUnlocked()) editPatient(p, { focusIdent: true }); } }, icon('key-round'), ' Añadir (configurar cifrado)'));
  }
  if (!isUnlocked()) {
    return box(head(), el('button', { class: 'pt-locked', type: 'button', onclick: () => ensureUnlocked() },
      icon('lock'), el('span', {}, el('b', {}, p.idx ? 'Datos protegidos' : 'Sin datos o protegidos'), el('span', { class: 'muted small' }, 'Toca para desbloquear'))));
  }
  const lockBtn = el('button', { class: 'icon-btn', type: 'button', title: 'Bloquear', 'aria-label': 'Bloquear la identificación', onclick: () => lock() }, icon('lock'));
  if (loc === undefined) return box(head(lockBtn), el('p', { class: 'muted small pt-none' }, 'Descifrando…'));
  if (loc?.error) return box(head(lockBtn), el('p', { class: 'pt-warn small' }, icon('triangle-alert'), el('span', {}, 'No se puede descifrar (¿se cifró con una clave que ya se borró?). Edítala para volver a guardarla.')),
    el('button', { class: 'btn sm', type: 'button', onclick: () => editPatient(p, { focusIdent: true }) }, icon('pencil'), ' Editar'));
  if (localEmpty(loc)) {
    return box(head(lockBtn), el('p', { class: 'muted small pt-none' }, 'Sin CIA, fecha de nacimiento ni teléfonos.'),
      el('button', { class: 'btn sm', type: 'button', onclick: () => editPatient(p, { focusIdent: true }) }, icon('plus'), ' Añadir'));
  }
  const copyBtn = (txt, what) => el('button', { class: 'icon-btn pt-id-copy', type: 'button', title: `Copiar ${what}`, 'aria-label': `Copiar ${what}`,
    onclick: () => copyText(txt).then((ok) => toast(ok ? `${what[0].toUpperCase()}${what.slice(1)} copiado ✓` : 'No se pudo copiar', ok ? 'ok' : 'error')) }, icon('copy'));
  const age = ageFrom(loc.dob);
  const [y, m, d] = (loc.dob || '').split('-');
  const sexName = SEXES.find((x) => x.id === p.sex)?.name || '';
  return box(head(lockBtn, el('button', { class: 'icon-btn', type: 'button', title: 'Editar', 'aria-label': 'Editar la identificación', onclick: () => editPatient(p, { focusIdent: true }) }, icon('pencil'))),
    el('div', { class: 'pt-ids' },
      loc.cia ? el('div', { class: 'pt-id pt-id-cia' }, el('span', { class: 'pt-id-l' }, 'CIA / AR'), el('span', { class: 'pt-id-v mono' }, loc.cia), copyBtn(loc.cia, 'el CIA')) : null,
      loc.dob ? el('div', { class: 'pt-id' }, el('span', { class: 'pt-id-l' }, 'Nacimiento'),
        el('span', { class: 'pt-id-v' }, `${d}/${m}/${y}`, age ? el('span', { class: 'pt-id-age' }, ` · ${age.text}`) : null, sexName ? el('span', { class: 'muted' }, ` · ${sexName}`) : null),
        copyBtn(`${d}/${m}/${y}`, 'la fecha')) : null,
      ...(loc.phones || []).map((x) => el('div', { class: 'pt-id' },
        el('span', { class: 'pt-id-l' }, icon(x.kind === 'fijo' ? 'phone' : 'smartphone'), ` ${x.kind === 'fijo' ? 'Fijo' : 'Móvil'}`),
        el('a', { class: 'pt-id-v pt-tel', href: `tel:${x.num}` }, fmtPhone(x.num), x.note ? el('span', { class: 'muted' }, ` · ${x.note}`) : null),
        copyBtn(x.num, 'el teléfono')))));
}

/** Parte «Identificación» del editor. read() → null (no tocar) · false (error) · datos */
function identEditor(p) {
  const wrap = el('div', { class: 'pt-ident-ed' });
  let st = null;
  const ageOut = el('span', { class: 'pt-id-age' });
  const listeners = [];
  const showAge = () => {
    const a = ageFrom(st?.dob);
    ageOut.textContent = st?.dob ? (a ? `= ${a.text}` : 'fecha no válida') : '';
    ageOut.classList.toggle('bad', !!st?.dob && !a);
    listeners.forEach((fn) => fn(a));
  };
  const draw = () => {
    if (!cryptoOk() || !keyKnown() || p?.status === 'closed') { wrap.replaceChildren(); return; }
    const title = el('div', { class: 'pt-ident-h' }, icon('id-card'), el('b', {}, 'Identificación'), el('span', { class: 'pt-local-badge' }, icon('lock'), ' cifrada de extremo a extremo'));
    const cur = p ? idsOf(p) : null;
    if (!isUnlocked() || cur === undefined) {
      wrap.replaceChildren(title, el('p', { class: 'muted small' }, 'CIA/AR, fecha de nacimiento (calcula la edad) y teléfonos. Solo tú puedes leerlos, en cualquiera de tus dispositivos.'),
        isUnlocked() ? el('p', { class: 'muted small' }, 'Descifrando…') : el('button', { class: 'btn sm', type: 'button', onclick: async () => { if (await ensureUnlocked()) draw(); } },
          icon(hasKey() ? 'lock-open' : 'key-round'), hasKey() ? ' Desbloquear' : ' Añadir (configurar cifrado)'));
      if (isUnlocked()) setTimeout(draw, 300);
      return;
    }
    if (!st) {
      const r = cur && !cur.error ? cur : { cia: '', dob: '', phones: [] };
      st = { cia: r.cia || '', dob: r.dob || '', phones: (r.phones || []).map((x) => ({ ...x })) };
    }
    const cia = el('input', { type: 'text', value: st.cia, maxlength: 24, autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', class: 'mono', placeholder: 'p. ej. AR0123456789',
      oninput: (e) => { st.cia = e.target.value; } });
    const dob = el('input', { type: 'date', value: st.dob, max: dayKey(), class: 'pt-date', 'aria-label': 'Fecha de nacimiento',
      oninput: (e) => { st.dob = e.target.value; showAge(); }, onchange: (e) => { st.dob = e.target.value; showAge(); } });
    const phones = el('div', { class: 'pt-phones' });
    const drawPhones = () => phones.replaceChildren(...st.phones.map((x, i) => {
      const kinds = el('div', { class: 'kt-seg pt-ph-kind', role: 'radiogroup', 'aria-label': 'Tipo de teléfono' });
      const drawK = () => kinds.replaceChildren(...PHONE_KINDS.map((k) => el('button', { type: 'button', role: 'radio', 'aria-checked': String(x.kind === k.id), class: x.kind === k.id ? 'on' : '',
        onclick: () => { x.kind = k.id; x.auto = false; drawK(); } }, k.name)));
      drawK();
      return el('div', { class: 'pt-phone' },
        kinds,
        el('input', { type: 'tel', inputmode: 'tel', value: x.num, maxlength: 20, autocomplete: 'off', placeholder: 'p. ej. 612 345 678', class: 'pt-ph-num', 'aria-label': 'Número',
          oninput: (e) => { x.num = e.target.value; const k = phoneKind(x.num); if (k && x.auto !== false && k !== x.kind) { x.kind = k; drawK(); } } }),
        el('input', { type: 'text', value: x.note || '', maxlength: 40, autocomplete: 'off', placeholder: 'p. ej. hija, residencia', class: 'pt-ph-note', 'aria-label': 'Nota del teléfono',
          oninput: (e) => { x.note = e.target.value; } }),
        el('button', { class: 'icon-btn', type: 'button', title: 'Quitar', 'aria-label': 'Quitar teléfono', onclick: () => { st.phones.splice(i, 1); drawPhones(); } }, icon('x')));
    }));
    drawPhones();
    wrap.replaceChildren(title,
      row('CIA / AR', cia),
      row('Fecha de nacimiento', el('div', { class: 'pt-dob-row' }, dob, ageOut)),
      row('Teléfonos', phones, el('button', { class: 'btn sm', type: 'button', onclick: () => {
        st.phones.push({ kind: 'movil', num: '', note: '', auto: true }); drawPhones(); phones.querySelector('.pt-phone:last-child .pt-ph-num')?.focus();
      } }, icon('plus'), ' Teléfono')));
    showAge();
  };
  draw();
  return {
    node: wrap,
    onAge: (fn) => listeners.push(fn),
    age: () => ageFrom(st?.dob),
    read() {
      if (!st || !isUnlocked()) return null;
      if (st.dob && !ageFrom(st.dob)) { toast('La fecha de nacimiento no es válida', 'error'); return false; }
      const bad = st.phones.find((x) => String(x.num).trim() && !normPhone(x.num));
      if (bad) { toast(`«${bad.num}» no parece un teléfono`, 'error'); return false; }
      return { cia: normCIA(st.cia), dob: st.dob, phones: st.phones.filter((x) => normPhone(x.num)).map(({ kind, num, note }) => ({ kind, num, note })) };
    }
  };
}

// ---------- Editor del paciente ----------
const seg = (items, cur, onPick, label) => {
  const box = el('div', { class: 'kt-seg', role: 'radiogroup', 'aria-label': label });
  const draw = (v) => box.replaceChildren(...items.map(([id, name]) => el('button', {
    type: 'button', role: 'radio', 'aria-checked': String(v === id), class: v === id ? 'on' : '', onclick: () => { onPick(id); draw(id); }
  }, name)));
  draw(cur);
  return box;
};
const row = (label, ...ctrl) => el('div', { class: 'rform-row' }, el('span', { class: 'rf-lbl' }, label), ...ctrl);
const tagsOf = (s) => [...new Set(String(s || '').split(/[,;]/).map((x) => x.trim().slice(0, 30)).filter(Boolean))].slice(0, 12);

export function editPatient(p, { preset = null, focusIdent = false } = {}) {
  const isNew = !p;
  const f = { ref: '', scope: 'ap', age: '', sex: '', reason: '', tags: [], status: 'active', reviewAt: '', lists: [], ...(p || {}), ...(preset || {}) };
  const lsel = new Set(listIdsOf(f));
  const listChips = getLists().length ? el('div', { class: 'pt-quick pt-lts' }, ...getLists().map((l) => el('button', {
    class: `chip toggle pt-lt ${lsel.has(l.id) ? 'on' : ''}`, type: 'button', style: `--lc:${listColor(getLists(), l.id)}`,
    onclick: (e) => { if (lsel.has(l.id)) lsel.delete(l.id); else lsel.add(l.id); e.currentTarget.classList.toggle('on', lsel.has(l.id)); }
  }, dot(l.id), l.name))) : null;
  const refIn = el('input', { type: 'text', value: f.ref, maxlength: 80, autocomplete: 'off', placeholder: 'p. ej. A.M.S. · box 4', autocapitalize: 'characters', 'aria-label': 'Iniciales o referencia' });
  const ageIn = el('input', { type: 'number', inputmode: 'numeric', min: 0, max: 120, value: f.age ?? '', placeholder: 'p. ej. 67', class: 'pt-age', 'aria-label': 'Edad en años' });
  const ageNote = el('span', { class: 'muted small' }, 'años');
  const ident = identEditor(p);
  const syncAge = (a) => {
    ageIn.disabled = !!a;
    if (a) ageIn.value = String(a.y);
    ageNote.textContent = a ? 'años · calculada' : 'años';
  };
  ident.onAge(syncAge);
  syncAge(ident.age());
  const reasonIn = el('textarea', { rows: 2, maxlength: 300, placeholder: 'p. ej. NAC en tratamiento con amoxicilina' }, f.reason || '');
  const known = [...new Set(allPatients().flatMap((x) => x.tags || []))].sort((a, b) => a.localeCompare(b, 'es'));
  const tagsIn = el('input', { type: 'text', value: (f.tags || []).join(', '), maxlength: 200, autocomplete: 'off', placeholder: 'p. ej. DM2, EPOC, anticoagulado' });
  const tagSugg = known.length ? el('div', { class: 'pt-quick' }, ...known.slice(0, 16).map((g) => el('button', { class: 'chip toggle', type: 'button', onclick: () => {
    const cur = tagsOf(tagsIn.value);
    tagsIn.value = (cur.includes(g) ? cur.filter((x) => x !== g) : [...cur, g]).join(', ');
  } }, g))) : null;
  const dateIn = el('input', { type: 'date', value: validDay(f.reviewAt) ? f.reviewAt : '', class: 'pt-date', 'aria-label': 'Revisar el día' });
  const t = today();
  const quick = el('div', { class: 'pt-quick' }, ...[['Hoy', t], ['Mañana', addDays(t, 1)], ['1 sem.', addDays(t, 7)], ['1 mes', addMonths(t, 1)]]
    .map(([l, v]) => el('button', { class: 'chip toggle', type: 'button', onclick: () => { dateIn.value = v; } }, l)));
  const save = () => {
    const ref0 = refIn.value.trim();
    if (!ref0) { toast('Escribe las iniciales o una referencia', 'error'); refIn.focus(); return false; }
    const age = ageIn.value.trim() === '' ? null : Math.floor(Number(ageIn.value));
    if (age !== null && (!Number.isFinite(age) || age < 0 || age > 120)) { toast('La edad va en años (0-120)', 'error'); ageIn.focus(); return false; }
    const tags = tagsOf(tagsIn.value);
    if (!piiOk({ Referencia: ref0, 'Motivo o diagnóstico': reasonIn.value, Etiquetas: tags.join(', ') })) return false;
    const loc = ident.read();
    if (loc === false) return false;
    const now = Date.now();
    const data = { ref: ref0.slice(0, 80), scope: f.scope, age, sex: f.sex, reason: reasonIn.value.trim().slice(0, 300), tags, lists: getLists().map((l) => l.id).filter((id) => lsel.has(id)), reviewAt: validDay(dateIn.value) ? dateIn.value : '', updatedAt: now };
    if (isNew) {
      const id = newId('patients');
      put('patients', id, { ...data, status: f.status, pend: [], closedAt: 0, createdAt: now });
      if (loc) saveIds(id, loc);
      setTimeout(() => ctx.open(id), 30);
    } else {
      if (f.status !== p.status) { data.status = f.status; data.closedAt = f.status === 'closed' ? now : 0; }
      if (f.status === 'closed') data.idx = null; // v1.68.0: cerrado = sin identificación
      else if (loc) saveIds(p.id, loc);
      patch('patients', p.id, data);
    }
    return true;
  };
  modal({
    title: isNew ? 'Nuevo paciente' : 'Datos del paciente', cls: 'dsheet pt-edit', autofocus: isNew,
    body: el('div', { class: 'rform' },
      ident.node,
      el('div', { class: 'pt-ed-sec' }, icon('clipboard-list'), el('b', {}, 'Datos clínicos'), el('span', { class: 'muted small' }, 'se sincronizan sin cifrar')),
      el('p', { class: 'pt-rule-mini' }, icon('shield-check'), el('span', {}, ' Iniciales sí. Nombre, NHC, DNI o dirección, nunca. CIA, nacimiento y teléfonos, arriba.')),
      row('Iniciales o referencia', refIn),
      row('Ámbito', seg(SCOPES.map((s) => [s.id, s.name]), f.scope, (v) => { f.scope = v; }, 'Ámbito')),
      el('div', { class: 'pt-two' },
        row('Edad (opcional)', el('div', { class: 'pt-age-row' }, ageIn, ageNote)),
        row('Sexo (opcional)', seg([['', '—'], ...SEXES.map((s) => [s.id, s.name])], f.sex || '', (v) => { f.sex = v; }, 'Sexo'))),
      row('Motivo o diagnóstico', reasonIn),
      listChips ? row('Listas', listChips) : null,
      row('Etiquetas (separadas por comas)', tagsIn, tagSugg),
      row('Revisar el día (opcional)', dateIn, quick),
      isNew ? null : row('Estado', seg(STATUSES.map((s) => [s.id, s.name]), f.status, (v) => { f.status = v; }, 'Estado'))),
    actions: [{ label: 'Cancelar' }, { label: 'Guardar', primary: true, onClick: () => (save() ? undefined : false) }],
    onOpen: focusIdent ? () => setTimeout(() => { ident.node.scrollIntoView({ block: 'start' }); ident.node.querySelector('input')?.focus({ preventScroll: true }); }, 60) : undefined
  });
}

function saveIds(id, loc) {
  sealIds(id, loc).then((box) => patch('patients', id, { idx: box }))
    .catch((e) => { console.warn(e); toast(`No se pudo guardar la identificación: ${e.message}`, 'error'); });
}

// ---------- Pendientes ----------
function pendRow(p, x, t) {
  const k = pendKind(x.kind);
  const late = !x.done && validDay(x.due) && x.due < t;
  const isToday = !x.done && x.due === t;
  return el('div', { class: `pt-pend k-${k.id} ${x.done ? 'done' : ''} ${late ? 'late' : isToday ? 'today' : ''}`, dataset: { pend: x.id } },
    el('button', { class: 'pt-pend-main', type: 'button', onclick: () => editPend(p, x) },
      el('span', { class: 'pt-pend-ic', title: k.name }, icon(k.icon)),
      el('span', { class: 'pt-pend-b' },
        el('span', { class: 'pt-pend-t' }, el('b', {}, k.name), x.text ? el('span', {}, ` · ${x.text}`) : null),
        !x.done && validDay(x.due) ? el('span', { class: 'pt-pend-when' }, dayChip(x.due, t)) : null,
        x.done ? el('span', { class: 'pt-pend-d' }, `Hecho${x.doneAt ? ` el ${new Date(x.doneAt).toLocaleDateString('es-ES')}` : ''}`) : null,
        x.done && x.result ? el('span', { class: 'pt-pend-r' }, icon('check'), el('span', {}, x.result)) : null)),
    el('button', { class: `pt-check ${x.done ? 'on' : ''}`, type: 'button', 'aria-pressed': String(!!x.done), 'aria-label': x.done ? 'Marcar como no hecho' : 'Marcar como hecho', title: x.done ? 'Hecho' : 'Marcar como hecho',
      onclick: () => togglePend(p, x) }, icon(x.done ? 'square-check' : 'square')));
}
function writePend(p, list) { patch('patients', p.id, { pend: list, updatedAt: Date.now() }); }
async function askResult(x) {
  const inp = el('input', { type: 'text', maxlength: 200, autocomplete: 'off', value: x.result || '', placeholder: 'p. ej. PCR 12, sin leucocitosis' });
  const r = await modal({
    title: `${pendKind(x.kind).name}: resultado`, cls: 'dsheet',
    body: [el('p', { class: 'muted small' }, 'En una línea (opcional).'), inp],
    actions: [{ label: 'Cancelar' }, { label: 'Sin resultado', value: 'none' }, { label: 'Guardar', primary: true, onClick: () => (piiOk({ Resultado: inp.value }) ? undefined : false), value: 'ok' }]
  });
  if (r === 'ok') return inp.value.trim().slice(0, 200);
  if (r === 'none') return '';
  return null;
}
async function togglePend(p, x) {
  const cur = store.patients.get(p.id) || p;
  const list = (cur.pend || []).map((y) => ({ ...y }));
  const it = list.find((y) => y.id === x.id);
  if (!it) return;
  if (it.done) { it.done = false; it.doneAt = 0; writePend(cur, list); return; }
  const result = await askResult(it);
  if (result === null) return;
  const fresh = store.patients.get(p.id) || cur;
  const list2 = (fresh.pend || []).map((y) => (y.id === x.id ? { ...y, done: true, doneAt: Date.now(), result } : y));
  writePend(fresh, list2);
  if (fresh.status === 'waiting' && !list2.some((y) => !y.done)) toast('Ya no quedan pendientes: cambia el estado a «Activo» si procede', '', 4000);
}
function editPend(p, x) {
  const isNew = !x;
  const f = { kind: 'lab', text: '', due: '', done: false, result: '', ...(x || {}) };
  const textIn = el('input', { type: 'text', value: f.text, maxlength: 150, autocomplete: 'off', placeholder: 'p. ej. Hemocultivos, Rx tórax de control, cardiología…' });
  const kinds = el('div', { class: 'pt-kinds', role: 'radiogroup', 'aria-label': 'Tipo' });
  const drawK = () => kinds.replaceChildren(...PEND_KINDS.map((k) => el('button', {
    type: 'button', role: 'radio', 'aria-checked': String(f.kind === k.id), class: `pt-kind ${f.kind === k.id ? 'on' : ''}`, onclick: () => { f.kind = k.id; drawK(); }
  }, icon(k.icon), el('span', {}, k.name))));
  drawK();
  const dateIn = el('input', { type: 'date', value: validDay(f.due) ? f.due : '', class: 'pt-date', 'aria-label': 'Fecha prevista' });
  const t = today();
  const quick = el('div', { class: 'pt-quick' }, ...[['Hoy', t], ['Mañana', addDays(t, 1)], ['48 h', addDays(t, 2)], ['3 días', addDays(t, 3)], ['1 sem.', addDays(t, 7)], ['2 sem.', addDays(t, 14)], ['1 mes', addMonths(t, 1)]]
    .map(([l, v]) => el('button', { class: 'chip toggle', type: 'button', onclick: () => { dateIn.value = v; } }, l)));
  const doneIn = el('input', { type: 'checkbox', checked: !!f.done });
  const resIn = el('input', { type: 'text', value: f.result || '', maxlength: 200, autocomplete: 'off', placeholder: 'p. ej. Negativo' });
  const resRow = row('Resultado (una línea)', resIn);
  const drawDone = () => resRow.classList.toggle('hidden', !doneIn.checked);
  doneIn.addEventListener('change', drawDone); drawDone();
  const save = () => {
    if (!piiOk({ Pendiente: textIn.value, Resultado: doneIn.checked ? resIn.value : '' })) return false;
    const cur = store.patients.get(p.id) || p;
    const list = (cur.pend || []).map((y) => ({ ...y }));
    const data = { kind: f.kind, text: textIn.value.trim().slice(0, 150), due: validDay(dateIn.value) ? dateIn.value : '', done: doneIn.checked, result: doneIn.checked ? resIn.value.trim().slice(0, 200) : '' };
    if (isNew) list.push({ id: rid(), ...data, doneAt: data.done ? Date.now() : 0, createdAt: Date.now() });
    else {
      const i = list.findIndex((y) => y.id === x.id);
      if (i < 0) return true;
      list[i] = { ...list[i], ...data, doneAt: data.done ? list[i].doneAt || Date.now() : 0 };
    }
    writePend(cur, list);
    return true;
  };
  const del = () => {
    const cur = store.patients.get(p.id) || p;
    const before = cur.pend || [];
    writePend(cur, before.filter((y) => y.id !== x.id));
    undoToast('Pendiente borrado', () => writePend(store.patients.get(p.id) || cur, before), 8000);
  };
  modal({
    title: isNew ? 'Nuevo pendiente' : 'Pendiente', cls: 'dsheet pt-edit', autofocus: false,
    body: el('div', { class: 'rform' },
      row('Tipo', kinds),
      row('Qué (opcional)', textIn),
      row('Fecha prevista', dateIn, quick),
      el('label', { class: 'pt-done' }, doneIn, ' Hecho'),
      resRow),
    actions: [isNew ? null : { label: 'Borrar', danger: true, onClick: del }, { label: 'Cancelar' }, { label: 'Guardar', primary: true, onClick: () => (save() ? undefined : false) }].filter(Boolean)
  });
}

// ---------- Evolución ----------
function entryCard(p, e) {
  const vit = VITALS.map((v) => [v, vitalText(e.vitals, v.id)]).filter(([, s]) => s);
  return el('div', { class: 'pt-entry', dataset: { entry: e.id } },
    el('span', { class: 'pt-tl-dot', 'aria-hidden': 'true' }),
    el('div', { class: 'pt-entry-h' },
      el('b', {}, fmtDay(e.date) || '—'), el('span', { class: 'muted small' }, relDay(e.date)),
      el('span', { class: 'spacer' }),
      el('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Editar entrada', title: 'Editar', onclick: () => editEntry(p, e) }, icon('pencil'))),
    e.text ? el('p', { class: 'pt-entry-t' }, e.text) : null,
    vit.length ? el('div', { class: 'pt-vits' }, ...vit.map(([v, s]) => el('span', { class: 'pt-vit' }, el('small', {}, v.short || v.name), ` ${s}`, v.unit && v.unit !== 'mmHg' ? el('small', {}, ` ${v.unit}`) : null))) : null,
    e.tx ? el('p', { class: 'pt-entry-tx' }, icon('pill'), el('span', {}, el('b', {}, 'Tratamiento: '), e.tx)) : null,
    linkChips(e));
}
function linkChips(e) {
  const drugs = (e.drugs || []).map((id) => store.drugs.get(id)).filter(Boolean);
  const scales = (e.scales || []).filter((s) => scaleById(s.id));
  if (!drugs.length && !scales.length) return null;
  return el('div', { class: 'pt-links' },
    ...drugs.map((d) => el('button', { class: 'chip pt-link', type: 'button', onclick: (ev) => ctx.drugPop(d.id, ev.currentTarget) }, icon('pill'), ` ${d.name}`)),
    ...scales.map((s) => el('button', { class: 'chip pt-link sc', type: 'button', onclick: () => ctx.openScale(s.id) }, icon('gauge'), ` ${scaleById(s.id).name}${s.text ? `: ${s.text}` : ''}`)));
}
/** Gráfica simple (SVG) de cada constante con 2 o más valores; con uno solo, el valor */
function charts(entries) {
  const out = [];
  for (const v of VITALS) {
    const s = vitalSeries(entries, v.id);
    if (!s.length) continue;
    const last = s[s.length - 1];
    const lastTxt = v.id === 'ta' ? `${last.v}/${last.v2}` : fmtNum(last.v);
    out.push(el('div', { class: 'pt-chart' },
      el('div', { class: 'pt-chart-h' }, el('b', {}, v.name), el('span', {}, `${lastTxt}${v.unit ? ` ${v.unit}` : ''}`), el('small', { class: 'muted' }, fmtDay(last.date))),
      s.length >= 2 ? spark(s, v) : null));
  }
  if (!out.length) return null;
  const det = el('details', { class: 'pt-charts-d', open: V.chartsOpen || undefined, ontoggle: (ev) => { V.chartsOpen = ev.currentTarget.open; } },
    el('summary', {}, icon('activity'), el('span', {}, 'Ver gráficas'), el('span', { class: 'pt-n' }, String(out.length)), icon('chevron-down')),
    el('div', { class: 'pt-charts' }, ...out));
  return det;
}
function spark(s, v) {
  const W = 260, H = 70, PX = 6, PY = 10;
  const vals = s.flatMap((x) => [x.v, x.v2].filter((y) => typeof y === 'number'));
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (hi - lo < 1e-9) { lo -= 1; hi += 1; }
  const x = (i) => PX + (s.length === 1 ? 0 : (i * (W - 2 * PX)) / (s.length - 1));
  const y = (val) => PY + (H - 2 * PY) * (1 - (val - lo) / (hi - lo));
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('class', 'pt-spark');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', `${v.name}: ${s.map((p) => (v.id === 'ta' ? `${p.v}/${p.v2}` : fmtNum(p.v))).join(', ')}`);
  const line = (key, cls) => {
    const pl = document.createElementNS(NS, 'polyline');
    pl.setAttribute('points', s.map((p, i) => `${x(i).toFixed(1)},${y(p[key]).toFixed(1)}`).join(' '));
    pl.setAttribute('class', cls);
    svg.append(pl);
    s.forEach((p, i) => {
      const c = document.createElementNS(NS, 'circle');
      c.setAttribute('cx', x(i).toFixed(1)); c.setAttribute('cy', y(p[key]).toFixed(1)); c.setAttribute('r', '3');
      c.setAttribute('class', cls);
      const tt = document.createElementNS(NS, 'title');
      tt.textContent = `${fmtDay(p.date)}: ${fmtNum(p[key])}`;
      c.append(tt);
      svg.append(c);
    });
  };
  line('v', 'l1');
  if (v.id === 'ta') line('v2', 'l2');
  return el('div', { class: 'pt-spark-w' }, svg,
    el('div', { class: 'pt-spark-ax muted' }, el('span', {}, fmtDay(s[0].date)), el('span', {}, `${fmtNum(lo)}–${fmtNum(hi)}`), el('span', {}, fmtDay(s[s.length - 1].date))));
}

function editEntry(p, e) {
  const isNew = !e;
  const f = { date: today(), text: '', tx: '', vitals: {}, drugs: [], scales: [], ...(e || {}) };
  f.drugs = [...(f.drugs || [])]; f.scales = (f.scales || []).map((s) => ({ ...s }));
  const dateIn = el('input', { type: 'date', value: validDay(f.date) ? f.date : today(), class: 'pt-date', 'aria-label': 'Fecha' });
  const textIn = el('textarea', { rows: 3, maxlength: 2000, placeholder: 'p. ej. Afebril, mejor de la disnea, crepitantes en base derecha' }, f.text || '');
  const txIn = el('textarea', { rows: 2, maxlength: 600, placeholder: 'p. ej. Se sube furosemida a 40 mg/24 h' }, f.tx || '');
  const vin = {};
  const grid = el('div', { class: 'pt-vgrid' }, ...VITALS.map((v) => {
    const inp = el('input', { type: 'text', inputmode: v.id === 'ta' ? 'text' : 'decimal', autocomplete: 'off', value: vitalText(f.vitals, v.id), placeholder: v.ph, 'aria-label': v.name });
    vin[v.id] = inp;
    return el('label', { class: 'pt-vin' }, el('span', {}, v.name, v.unit ? el('small', {}, ` ${v.unit}`) : null), inp);
  }));
  const links = el('div', { class: 'pt-links' });
  const drawLinks = () => links.replaceChildren(
    ...f.drugs.map((id) => store.drugs.get(id)).filter(Boolean).map((d) => el('span', { class: 'chip pt-link' }, icon('pill'), ` ${d.name}`,
      el('button', { class: 'x', type: 'button', 'aria-label': `Quitar ${d.name}`, onclick: () => { f.drugs = f.drugs.filter((x) => x !== d.id); drawLinks(); } }, '×'))),
    ...f.scales.filter((s) => scaleById(s.id)).map((s) => el('span', { class: 'chip pt-link sc' }, icon('gauge'), ` ${scaleById(s.id).name}${s.text ? `: ${s.text}` : ''}`,
      el('button', { class: 'x', type: 'button', 'aria-label': `Quitar ${scaleById(s.id).name}`, onclick: () => { f.scales = f.scales.filter((x) => x !== s); drawLinks(); } }, '×'))),
    el('button', { class: 'chip tag-add', type: 'button', onclick: async () => {
      const items = liveDrugs('all').sort((a, b) => String(a.name).localeCompare(String(b.name), 'es'))
        .map((d) => ({ id: d.id, label: `${d.name || 'Sin nombre'}${d.profile === 'ped' ? ' (pediátrico)' : ''}`, sub: (d.brands || []).join(', ') }));
      const id = await picker('Enlazar fármaco', items, { placeholder: 'Principio activo o nombre comercial…', emptyText: 'No hay fármacos que coincidan' });
      if (id && !f.drugs.includes(id)) { f.drugs.push(id); drawLinks(); }
    } }, icon('pill'), ' Fármaco'),
    el('button', { class: 'chip tag-add', type: 'button', onclick: async () => {
      const id = await picker('Enlazar escala', SCALES.map((s) => ({ id: s.id, label: s.name, sub: s.desc })), { placeholder: 'Buscar escala…' });
      if (!id) return;
      const inp = el('input', { type: 'text', maxlength: 80, autocomplete: 'off', placeholder: 'p. ej. 2 puntos — riesgo intermedio' });
      const r = await modal({ title: `${scaleById(id).name}: resultado`, cls: 'dsheet', body: [el('p', { class: 'muted small' }, 'Opcional. Abre la escala en Escalas, cópiala y pégala aquí.'), inp],
        actions: [{ label: 'Cancelar' }, { label: 'Añadir', primary: true, value: 'ok', onClick: () => (piiOk({ Escala: inp.value }) ? undefined : false) }] });
      if (r !== 'ok') return;
      f.scales.push({ id, text: inp.value.trim().slice(0, 80) }); drawLinks();
    } }, icon('gauge'), ' Escala'));
  drawLinks();
  const save = () => {
    const raw = Object.fromEntries(VITALS.map((v) => [v.id, vin[v.id].value]));
    const { vitals, bad } = readVitals(raw);
    if (bad.length) { toast(`Revisa: ${bad.join(', ')} (TA como 130/80)`, 'error', 4000); return false; }
    if (!piiOk({ Evolución: textIn.value, Tratamiento: txIn.value })) return false;
    const now = Date.now();
    const data = { patientId: p.id, date: validDay(dateIn.value) ? dateIn.value : today(), text: textIn.value.trim().slice(0, 2000), tx: txIn.value.trim().slice(0, 600), vitals, drugs: f.drugs, scales: f.scales, updatedAt: now };
    if (!data.text && !data.tx && !Object.keys(vitals).length && !data.drugs.length && !data.scales.length) { toast('La entrada está vacía', 'error'); return false; }
    if (isNew) put('patientEntries', newId('patientEntries'), { ...data, createdAt: now });
    else patch('patientEntries', e.id, data);
    patch('patients', p.id, { updatedAt: now });
    return true;
  };
  const del = () => {
    const { id, ...data } = e;
    remove('patientEntries', id);
    undoToast('Entrada borrada', () => put('patientEntries', id, data), 8000);
  };
  modal({
    title: isNew ? 'Nueva entrada' : 'Entrada de evolución', cls: 'dsheet pt-edit', autofocus: false,
    body: el('div', { class: 'rform' },
      row('Fecha', dateIn),
      row('Evolución', textIn),
      row('Constantes (opcional)', grid),
      row('Cambios de tratamiento (opcional)', txIn),
      row('Fármacos y escalas (opcional)', links)),
    actions: [isNew ? null : { label: 'Borrar', danger: true, onClick: del }, { label: 'Cancelar' }, { label: 'Guardar', primary: true, onClick: () => (save() ? undefined : false) }].filter(Boolean)
  });
}

/** ＋ Crear → «Paciente» */
export function createPatient() {
  if (!accepted()) { ctx.open(null); return; }
  editPatient(null, { preset: V.list && listById(V.list) ? { lists: [V.list] } : null });
}
export const patientsLoaded = () => loaded();
