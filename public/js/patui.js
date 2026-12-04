// Pacientes (v1.63.0): «Pacientes a revisar». Recordatorios clínicos de pacientes complejos de AP y de resultados pendientes
// de pacientes vistos en guardia. SIN DATOS IDENTIFICABLES (ver patients.js → findPII): todo lo que se escribe pasa el filtro
// antes de guardar. Vistas (sección de primer nivel, como el Maletín): #/pacientes (lista) · #/pacientes/ID (un paciente, encima).
// No disponible en «Ordenador público» (ni siquiera se descargan los datos).
import { writeBatch } from '../vendor/libs.js';
import { db } from './db.js';
import { store, put, patch, remove, newId, ref, commitBatch } from './store.js';
import { el, $, norm, debounce } from './util.js';
import { icon } from './icons.js';
import { toast, undoToast, modal, menu, confirm, picker } from './ui.js';
import { liveDrugs } from './drugbody.js';
import { SCALES, scaleById } from './scales.js';
import {
  SCOPES, STATUSES, SEXES, PEND_KINDS, VITALS, FILTERS, pendKind, scopeOf, statusOf, findPII, dayKey, validDay, addDays, addMonths,
  fmtDay, relDay, openPend, dueOf, dueState, homeCounts, filterOk, sortPatients, patientMatches, oldClosed, readVitals, vitalSeries,
  vitalText, vitalOf, fmtNum, patientLine
} from './patients.js';

const V = { id: null, q: '', filter: 'open', flash: null, built: false };
let ctx = { open: () => {}, close: () => {}, isPublic: () => false, openDrug: () => {}, drugPop: () => {}, openScale: () => {} };
/** ctx: { open(id|null), close(), isPublic(), openDrug(id), drugPop(id, anchor), openScale(id) } */
export function initPatients(c) { ctx = { ...ctx, ...c }; }

export const RULE = 'Sin datos identificables: nunca nombre, apellidos, CIA/AR, NHC, DNI/NIE, teléfono, dirección, fecha de nacimiento ni fotos. Al paciente se le busca en OMI-AP o en la historia clínica con tu referencia.';
const LS_OK = 'drfolio.patientsOk';

// ---------- Datos ----------
const loaded = () => !ctx.isPublic() && !!(store.loaded.patients && store.loaded.patientEntries);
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
      el('p', { class: 'muted small' }, RULE),
      el('p', { class: 'muted small' }, 'Si no es un nombre, escríbelo en minúscula o con siglas (p. ej. «HUMS», «hosp. Servet»). Las fechas antiguas, solo con el año o mes/año.')
    ],
    actions: [{ label: 'Entendido', primary: true }]
  });
  return false;
}

// ---------- Inicio, tarjeta del módulo y Buscar ----------
export function patientCounts() { return loaded() ? homeCounts(allPatients(), today()) : { today: 0, late: 0 }; }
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
  V.q = ''; V.filter = 'open'; V.flash = null;
  const i = document.getElementById('pt-search');
  if (i) i.value = '';
}
export function patientsShown(id) {
  build();
  if ((id || null) !== V.id) { const sc = $('#pt-scroll'); if (sc) sc.scrollTop = 0; }
  V.id = id || null;
  renderPatients();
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
  if (ctx.isPublic()) {
    setHead('Pacientes', []); setBar(null);
    $('#pt-inner').replaceChildren(el('div', { class: 'kt-empty' }, el('p', { class: 'big' }, icon('lock')),
      el('p', {}, 'Pacientes no está disponible en «Ordenador público».'),
      el('p', { class: 'muted small' }, 'Así no queda nada de tus pacientes en ordenadores ajenos. Ábrelo desde tu móvil o tu ordenador.')));
    return;
  }
  if (!accepted()) { renderRule(); return; }
  if (!loaded()) { setHead('Pacientes', []); setBar(null); $('#pt-inner').replaceChildren(el('div', { class: 'list-empty' }, 'Cargando…')); return; }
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
    el('p', {}, 'Aquí apuntas recordatorios de pacientes complejos y de resultados pendientes de la guardia.'),
    el('div', { class: 'pt-rule-box' },
      el('b', {}, 'Sin datos identificables'),
      el('ul', {},
        el('li', {}, 'Nunca nombre, apellidos, CIA/AR, NHC, DNI/NIE, teléfono, dirección, fecha de nacimiento ni fotos.'),
        el('li', {}, 'Usa una referencia libre y corta: «Guardia 3/12 · box 4 · NAC», «Cupo · DM2 mal control».'),
        el('li', {}, 'Al paciente se le busca después en OMI-AP o en la historia clínica.'),
        el('li', {}, 'Si escribes algo que lo parece, no se guarda y te avisa.'))),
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
    el('button', { class: 'btn primary sm kt-add', type: 'button', onclick: () => editPatient(null) }, icon('plus'), el('span', {}, ' Paciente')),
    el('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Opciones', title: 'Opciones', onclick: (e) => listMenu(e.currentTarget) }, icon('ellipsis'))
  ]);
  const all = allPatients();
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
  $('#pt-inner').replaceChildren(...[
    all.length ? el('div', { class: 'pt-sum' },
      el('button', { class: `pt-sum-b ${hc.today ? 'on-today' : ''}`, type: 'button', onclick: () => { V.filter = 'today'; renderPatients(); } }, el('b', {}, String(hc.today)), el('span', {}, 'Hoy revisar')),
      el('button', { class: `pt-sum-b ${hc.late ? 'on-late' : ''}`, type: 'button', onclick: () => { V.filter = 'late'; renderPatients(); } }, el('b', {}, String(hc.late)), el('span', {}, 'Atrasados')),
      el('button', { class: 'pt-sum-b', type: 'button', onclick: () => { V.filter = 'waiting'; renderPatients(); } }, el('b', {}, String(c.waiting)), el('span', {}, 'Pend. resultados'))) : null,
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
  const all = allPatients();
  if (!all.length) {
    box.replaceChildren(el('div', { class: 'kt-empty' },
      el('p', { class: 'big' }, icon('user-round-search')),
      el('p', {}, 'Apunta qué revisar de cada paciente y cuándo: analíticas, cultivos, imagen, interconsultas, llamadas…'),
      el('p', { class: 'muted small' }, 'Solo una referencia libre («Guardia 3/12 · box 4 · NAC»), nunca datos que lo identifiquen.'),
      el('button', { class: 'btn primary', type: 'button', onclick: () => editPatient(null) }, icon('plus'), ' Primer paciente')));
    return;
  }
  const words = norm(V.q.trim()).split(/\s+/).filter(Boolean);
  const t = today();
  // Buscando: en todos (también cerrados); si no, por filtro
  const list = sortPatients(all.filter((p) => (words.length ? true : filterOk(p, V.filter, t)) && (!words.length || patientMatches(p, words, entriesOf(p.id)))), t);
  if (!list.length) { box.replaceChildren(el('div', { class: 'list-empty' }, words.length ? `Sin resultados para «${V.q.trim()}».` : 'Nada con este filtro.')); return; }
  box.replaceChildren(...list.map(patientRow));
}
function patientRow(p) {
  const op = openPend(p);
  const st = dueState(p, today());
  return el('button', { class: `pt-row due-${st} ${p.status === 'closed' ? 'is-closed' : ''}`, type: 'button', dataset: { pid: p.id }, onclick: () => ctx.open(p.id) },
    el('span', { class: 'pt-row-main' },
      el('span', { class: 'pt-row-t' }, p.ref || 'Paciente'),
      el('span', { class: 'pt-row-s muted' }, patientLine(p)),
      el('span', { class: 'pt-row-chips' },
        dueBadge(p),
        p.status === 'waiting' ? el('span', { class: 'pt-chip st-waiting' }, 'Pendiente de resultados') : null,
        op.length ? el('span', { class: 'pt-chip' }, icon('list-checks'), ` ${op.length} pendiente${op.length === 1 ? '' : 's'}`) : null,
        ...(p.tags || []).map((g) => el('span', { class: 'pt-tag' }, g)))),
    icon('chevron-right'));
}
function listMenu(anchor) {
  menu(anchor, [
    { icon: 'trash-2', label: 'Borrar cerrados antiguos…', onClick: () => purgeClosed() },
    { icon: 'shield-check', label: 'Ver la regla de los datos', onClick: () => modal({ title: 'Sin datos identificables', body: el('p', {}, RULE), actions: [{ label: 'Entendido', primary: true }] }) }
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
    el('div', { class: 'pt-card-h' }, icon('list-checks'), el('b', {}, 'Pendientes'), el('span', { class: 'n muted' }, openPend(p).length ? `${openPend(p).length} sin hacer` : ''),
      el('span', { class: 'spacer' }), el('button', { class: 'btn sm', type: 'button', onclick: () => editPend(p, null) }, icon('plus'), ' Pendiente')),
    sortedPend.length ? el('div', { class: 'pt-pends' }, ...sortedPend.map((x) => pendRow(p, x, t)))
      : el('p', { class: 'muted small pt-none' }, 'Analíticas, cultivos, imagen, interconsultas, llamadas… con su fecha.'));
  // Evolución
  const entries = entriesOf(p.id);
  const evo = el('section', { class: 'pt-card' },
    el('div', { class: 'pt-card-h' }, icon('activity'), el('b', {}, 'Evolución'), el('span', { class: 'n muted' }, entries.length ? String(entries.length) : ''),
      el('span', { class: 'spacer' }), el('button', { class: 'btn sm', type: 'button', onclick: () => editEntry(p, null) }, icon('plus'), ' Entrada')),
    charts(entries),
    entries.length ? el('div', { class: 'pt-entries' }, ...entries.map((e) => entryCard(p, e)))
      : el('p', { class: 'muted small pt-none' }, 'Entradas por fecha: lo que ves, constantes (TA, FC, Sat O₂, glucemia, peso…) y cambios de tratamiento.'));
  $('#pt-inner').replaceChildren(
    el('section', { class: 'pt-card pt-info' },
      el('div', { class: 'pt-info-top' },
        el('span', { class: `pt-scope sc-${p.scope || 'ap'}` }, scopeOf(p.scope).name),
        p.age !== null && p.age !== undefined && p.age !== '' ? el('span', { class: 'pt-chip' }, `${p.age} años`) : null,
        p.sex ? el('span', { class: 'pt-chip' }, SEXES.find((s) => s.id === p.sex)?.name || '') : null,
        ...(p.tags || []).map((g) => el('span', { class: 'pt-tag' }, g)),
        el('span', { class: 'spacer' }),
        el('button', { class: 'btn sm', type: 'button', onclick: () => editPatient(p) }, icon('pencil'), ' Editar')),
      p.reason ? el('p', { class: 'pt-reason' }, p.reason) : el('p', { class: 'muted small' }, 'Sin motivo ni diagnóstico.'),
      seg,
      closed && p.closedAt ? el('p', { class: 'muted small' }, `Cerrado el ${new Date(p.closedAt).toLocaleDateString('es-ES')}`) : null),
    closed ? null : review,
    pendBox,
    evo);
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
function patientMenu(anchor, p) {
  menu(anchor, [
    { icon: 'pencil', label: 'Editar datos', onClick: () => editPatient(p) },
    p.status === 'closed' ? { icon: 'archive-restore', label: 'Reabrir', onClick: () => setStatus(p, 'active') } : { icon: 'archive', label: 'Cerrar (archivar)', onClick: () => setStatus(p, 'closed') },
    '-',
    { icon: 'trash-2', label: 'Borrar paciente…', danger: true, onClick: () => deletePatient(p) }
  ]);
}
function setStatus(p, status) {
  if (p.status === status) return;
  const prev = { status: p.status || 'active', closedAt: p.closedAt || 0 };
  const now = Date.now();
  patch('patients', p.id, { status, closedAt: status === 'closed' ? now : 0, updatedAt: now });
  if (status === 'closed') undoToast('Paciente cerrado y archivado (está en «Cerrados»)', () => patch('patients', p.id, { ...prev, updatedAt: Date.now() }), 8000);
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

export function editPatient(p, { preset = null } = {}) {
  const isNew = !p;
  const f = { ref: '', scope: 'ap', age: '', sex: '', reason: '', tags: [], status: 'active', reviewAt: '', ...(p || {}), ...(preset || {}) };
  const refIn = el('input', { type: 'text', value: f.ref, maxlength: 80, autocomplete: 'off', placeholder: 'p. ej. Guardia 3/12 · box 4 · NAC' });
  const ageIn = el('input', { type: 'number', inputmode: 'numeric', min: 0, max: 120, value: f.age ?? '', placeholder: 'p. ej. 67', class: 'pt-age', 'aria-label': 'Edad en años' });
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
    if (!ref0) { toast('Escribe una referencia (sin datos identificables)', 'error'); refIn.focus(); return false; }
    const age = ageIn.value.trim() === '' ? null : Math.floor(Number(ageIn.value));
    if (age !== null && (!Number.isFinite(age) || age < 0 || age > 120)) { toast('La edad va en años (0-120)', 'error'); ageIn.focus(); return false; }
    const tags = tagsOf(tagsIn.value);
    if (!piiOk({ Referencia: ref0, 'Motivo o diagnóstico': reasonIn.value, Etiquetas: tags.join(', ') })) return false;
    const now = Date.now();
    const data = { ref: ref0.slice(0, 80), scope: f.scope, age, sex: f.sex, reason: reasonIn.value.trim().slice(0, 300), tags, reviewAt: validDay(dateIn.value) ? dateIn.value : '', updatedAt: now };
    if (isNew) {
      const id = newId('patients');
      put('patients', id, { ...data, status: f.status, pend: [], closedAt: 0, createdAt: now });
      setTimeout(() => ctx.open(id), 30);
    } else {
      if (f.status !== p.status) { data.status = f.status; data.closedAt = f.status === 'closed' ? now : 0; }
      patch('patients', p.id, data);
    }
    return true;
  };
  modal({
    title: isNew ? 'Nuevo paciente' : 'Datos del paciente', cls: 'dsheet pt-edit', autofocus: isNew,
    body: el('div', { class: 'rform' },
      el('p', { class: 'pt-rule-mini' }, icon('shield-check'), ' Sin nombre, apellidos, CIA, NHC, DNI, teléfono, dirección ni fecha de nacimiento.'),
      row('Referencia', refIn),
      row('Ámbito', seg(SCOPES.map((s) => [s.id, s.name]), f.scope, (v) => { f.scope = v; }, 'Ámbito')),
      el('div', { class: 'pt-two' },
        row('Edad (opcional)', el('div', { class: 'pt-age-row' }, ageIn, el('span', { class: 'muted' }, 'años'))),
        row('Sexo (opcional)', seg([['', '—'], ...SEXES.map((s) => [s.id, s.name])], f.sex || '', (v) => { f.sex = v; }, 'Sexo'))),
      row('Motivo o diagnóstico', reasonIn),
      row('Etiquetas (separadas por comas)', tagsIn, tagSugg),
      row('Estado', seg(STATUSES.map((s) => [s.id, s.name]), f.status, (v) => { f.status = v; }, 'Estado')),
      row('Revisar el día (opcional)', dateIn, quick)),
    actions: [{ label: 'Cancelar' }, { label: 'Guardar', primary: true, onClick: () => (save() ? undefined : false) }]
  });
}

// ---------- Pendientes ----------
function pendRow(p, x, t) {
  const k = pendKind(x.kind);
  const late = !x.done && validDay(x.due) && x.due < t;
  const isToday = !x.done && x.due === t;
  return el('div', { class: `pt-pend ${x.done ? 'done' : ''} ${late ? 'late' : isToday ? 'today' : ''}`, dataset: { pend: x.id } },
    el('button', { class: 'pt-check', type: 'button', 'aria-pressed': String(!!x.done), 'aria-label': x.done ? 'Marcar como no hecho' : 'Marcar como hecho', title: x.done ? 'Hecho' : 'Marcar como hecho',
      onclick: () => togglePend(p, x) }, icon(x.done ? 'square-check' : 'square')),
    el('button', { class: 'pt-pend-main', type: 'button', onclick: () => editPend(p, x) },
      el('span', { class: 'pt-pend-t' }, icon(k.icon), el('b', {}, k.name), x.text ? el('span', {}, ` · ${x.text}`) : null),
      validDay(x.due) && !x.done ? el('span', { class: 'pt-pend-d' }, late ? `Atrasado · ${fmtDay(x.due)}` : `${relDay(x.due)} · ${fmtDay(x.due)}`) : null,
      x.done && x.result ? el('span', { class: 'pt-pend-r' }, '→ ', x.result) : null,
      x.done && !x.result ? el('span', { class: 'pt-pend-d muted' }, `Hecho${x.doneAt ? ` el ${new Date(x.doneAt).toLocaleDateString('es-ES')}` : ''}`) : null));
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
    el('div', { class: 'pt-entry-h' },
      el('b', {}, fmtDay(e.date) || '—'), el('span', { class: 'muted small' }, relDay(e.date)),
      el('span', { class: 'spacer' }),
      el('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Editar entrada', title: 'Editar', onclick: () => editEntry(p, e) }, icon('pencil'))),
    vit.length ? el('div', { class: 'pt-vits' }, ...vit.map(([v, s]) => el('span', { class: 'pt-vit' }, el('small', {}, v.name), ` ${s}`, v.unit ? el('small', {}, ` ${v.unit}`) : null))) : null,
    e.text ? el('p', { class: 'pt-entry-t' }, e.text) : null,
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
  return out.length ? el('div', { class: 'pt-charts' }, ...out) : null;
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
  if (ctx.isPublic()) { toast('Pacientes no está disponible en «Ordenador público»', 'error'); return; }
  if (!accepted()) { ctx.open(null); return; }
  editPatient(null);
}
export const patientsLoaded = () => loaded();
