// «Unificar indicaciones» (v1.44.0): propone, ficha a ficha, agrupar los títulos parecidos como el Chuletario
// («Sedación para procedimientos» + «Sedación continua» → «Sedación»). Vista previa antes/después con el nombre de cada
// grupo editable. Solo se aplica lo que se marca (las fichas sin tocar, todas de golpe con un botón). Antes, copia de
// seguridad completa descargada; después, «Deshacer». Nunca cambia dosis, vía, texto ni lo que se copia
// (planUnify en drugind.js: solo indication, note, indOrig y el orden). Escribe sin updatedAt (no cuenta como editada).
import { writeBatch } from '../vendor/libs.js';
import { db } from './db.js';
import { store, commitBatch, ref } from './store.js';
import { el, download } from './util.js';
import { toast, modal, confirm, undoToast } from './ui.js';
import { icon } from './icons.js';
import { liveDrugs, profOf, byName } from './drugbody.js';
import { typeSlug } from './chuletario.js';
import { addQuota, budget, buildBackup } from './backup.js';
import { planUnify } from './drugind.js';

const str = (x) => (x == null ? '' : String(x));
let api = { flush: () => {}, refresh: () => {} };
export function initUnify(a) { api = { ...api, ...a }; }

const NO_KEY = 'drfolio.unifyNo';
const sigOf = (d) => (d.regimens || []).map((r) => `${r.id}:${str(r.indication)}`).join('|');
const noMap = () => { try { return JSON.parse(localStorage.getItem(NO_KEY) || '{}') || {}; } catch { return {}; } };
/** ¿Sale el aviso en la ficha? (hay algo que agrupar y no se dijo «no» con estas mismas indicaciones) */
export function unifyWanted(d) {
  if (!d || d.trashed || (d.regimens || []).length < 2) return false;
  if (noMap()[d.id] === sigOf(d)) return false;
  return planUnify(d.regimens).changed;
}
export function dismissUnify(d) {
  const m = noMap();
  m[d.id] = sigOf(d);
  try { localStorage.setItem(NO_KEY, JSON.stringify(m)); } catch { /* sin almacenamiento: vuelve a salir */ }
}
const untouched = (d) => d.reviewed === false && (d.updatedAt || 0) <= (d.importedAt || 0) + 5000;
const chipTxt = (r) => r.type || str(r.route).split(/[\s(/,]+/)[0] || 'Pauta';
const doseTxt = (r) => str(r.text || r.dose).replace(/\s+/g, ' ').trim().slice(0, 60);

/** Abre el asistente. only = id de una ficha (aviso de la ficha) */
export async function openUnify({ only = null } = {}) {
  api.flush();
  const pool = only ? [store.drugs.get(only)].filter(Boolean) : liveDrugs('all');
  const items = pool.filter((d) => !d.trashed).map((d) => ({ d, names: {}, plan: planUnify(d.regimens || []) })).filter((x) => x.plan.changed)
    .sort((a, b) => (profOf(a.d) === profOf(b.d) ? byName(a.d, b.d) : profOf(a.d) === 'ped' ? 1 : -1));
  if (!items.length) { toast(only ? 'Esta ficha ya tiene las indicaciones agrupadas' : 'No hay indicaciones que agrupar ✓', 'ok'); return; }
  const checks = items.map((x) => el('input', { type: 'checkbox', checked: only ? '' : null, 'aria-label': `Aplicar en ${x.d.name}` }));
  const count = el('b', {});
  const upd = () => { count.textContent = String(checks.filter((c) => c.checked).length); };
  checks.forEach((c) => c.addEventListener('change', upd));
  const nUnt = items.filter((x) => untouched(x.d)).length;
  const after = (x) => {
    const box = el('div', { class: 'un-after' });
    const draw = () => box.replaceChildren(...x.plan.groups.map((g) => {
      const inp = g.fixed ? null : el('input', { type: 'text', value: g.title, maxlength: 200, 'aria-label': 'Nombre de la indicación' });
      inp?.addEventListener('change', () => { x.names[g.key] = inp.value.trim(); x.plan = planUnify(x.d.regimens || [], x.names); draw(); });
      return el('div', { class: 'un-g' }, inp || el('b', { class: 'muted' }, g.title || '(sin título)'),
        ...g.items.map((it) => el('div', { class: `un-r t-${typeSlug(it.r.type || '')}` },
          el('span', { class: `reg-type t-${typeSlug(it.r.type || '')}` }, chipTxt(it.r)),
          it.note ? el('span', { class: 'un-note' }, it.note) : null,
          el('span', { class: 'muted small' }, ` ${doseTxt(it.r)}`))));
    }));
    draw();
    return box;
  };
  const rows = items.map((x, i) => el('details', { class: 'gd-item un-item', open: only ? '' : null },
    el('summary', {},
      el('label', { onclick: (e) => e.stopPropagation() }, checks[i], ' ', el('b', {}, x.d.name)),
      el('span', { class: 'muted small' }, `${profOf(x.d) === 'ped' ? ' · pediátrico' : ''} · ${new Set((x.d.regimens || []).map((r) => str(r.indication).trim().toLowerCase())).size} → ${x.plan.groups.length} indicaciones · ${untouched(x.d) ? 'sin tocar' : x.d.reviewed ? 'revisada' : 'editada'}`)),
    el('div', { class: 'gd-cols' },
      el('div', {}, el('p', { class: 'small' }, el('b', {}, 'Antes')),
        el('ul', { class: 'imp-list' }, (x.d.regimens || []).map((r) => el('li', {}, el('b', {}, str(r.indication).trim() || '(sin título)'), el('span', { class: 'muted' }, ` · ${chipTxt(r)}`))))),
      el('div', {}, el('p', { class: 'small' }, el('b', {}, 'Después'), el('span', { class: 'muted' }, ' (puedes cambiar los nombres)')), after(x)))));
  upd();
  const ok = await modal({
    title: 'Unificar indicaciones',
    cls: 'unify-modal',
    body: [
      el('p', {}, `Propuesta para ${items.length} ficha(s): las indicaciones con el mismo nombre se juntan y la vía o el tipo van en cada pauta, como en el Chuletario. Lo que sobraba del título («sin vía», «< 2 años»…) queda como detalle de la pauta.`),
      el('p', { class: 'muted small' }, 'Nunca cambia dosis, vía ni lo que se copia. Solo se aplica en las fichas que marques. Antes se descarga una copia de seguridad.'),
      only ? null : el('div', { class: 'un-tools' },
        el('button', { class: 'btn sm', type: 'button', disabled: nUnt ? null : '', onclick: () => { items.forEach((x, i) => { if (untouched(x.d)) checks[i].checked = true; }); upd(); } }, `Marcar las sin tocar (${nUnt})`),
        el('button', { class: 'btn sm', type: 'button', onclick: () => { const on = !checks.every((c) => c.checked); checks.forEach((c) => { c.checked = on; }); upd(); } }, 'Marcar / desmarcar todas')),
      el('div', { class: 'gd-list' }, ...rows),
      el('p', { class: 'small' }, 'Marcadas: ', count)
    ],
    actions: [{ label: 'Cancelar', value: null }, { label: 'Aplicar', primary: true, value: true }]
  });
  if (!ok) return;
  const sel = items.filter((_, i) => checks[i].checked);
  if (!sel.length) { toast('No has marcado ninguna ficha', '', 2500); return; }
  if (!only && sel.length > 1 && !await confirm('Unificar indicaciones', `¿Agrupar las indicaciones de ${sel.length} fichas? Antes se descarga una copia de seguridad.`, { okLabel: 'Agrupar' })) return;
  if (!navigator.onLine) { toast('Necesitas conexión para hacer la copia de seguridad', 'error', 5000); return; }
  if (budget().w < sel.length * 2 + 20) { toast('Hoy ya no quedan escrituras suficientes en el plan gratuito. Prueba mañana.', 'error', 6000); return; }
  toast('Haciendo copia de seguridad…', '', 6000);
  try {
    const { blob } = await buildBackup({ withFiles: true });
    const t = new Date();
    const p2 = (n) => String(n).padStart(2, '0');
    download(`drfolio-copia-antes-de-unificar-${t.getFullYear()}-${p2(t.getMonth() + 1)}-${p2(t.getDate())}-${p2(t.getHours())}${p2(t.getMinutes())}.json`, blob);
  } catch (e) { toast(`No se pudo hacer la copia: ${e.message || e}. No se ha cambiado nada.`, 'error', 7000); return; }
  const prev = new Map();
  const todo = [];
  for (const x of sel) {
    const d = store.drugs.get(x.d.id);
    if (!d) continue;
    const plan = planUnify(d.regimens || [], x.names); // con los datos de ahora (por si cambió mientras tanto)
    if (!plan.changed) continue;
    prev.set(d.id, d.regimens || []);
    todo.push([d, plan.regs]);
  }
  await writeRegs(todo);
  for (const [d] of todo) api.refresh(d.id);
  undoToast(`${todo.length === 1 ? 'Indicaciones agrupadas' : `${todo.length} fichas con las indicaciones agrupadas`} ✓`, async () => {
    await writeRegs([...prev].map(([id, regs]) => [store.drugs.get(id), regs]).filter(([d]) => d));
    for (const id of prev.keys()) api.refresh(id);
    toast('Deshecho ✓', 'ok', 1600);
  }, 20000);
}
async function writeRegs(list) {
  let batch = writeBatch(db), n = 0, total = 0;
  for (const [d, regs] of list) {
    batch.set(ref('drugs', d.id), { regimens: regs }, { merge: true }); // sin updatedAt: no cuenta como editada
    d.regimens = regs;
    total++;
    if (++n >= 400) { await commitBatch(batch); batch = writeBatch(db); n = 0; }
  }
  if (n) await commitBatch(batch);
  if (total) addQuota(total, 0);
}
