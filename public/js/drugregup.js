// v2.39.0: «Actualizar indicaciones» desde un archivo de tools/regupdate/build.mjs:
// { format: 'drfolio-vademecum', regUpdate: 1, made: 'AAAA-MM-DD', sources: {chu, cima, aragon},
//   drugs: [{ name, profile, regimens: [...], from: ['chu'|'cima'|'aragon'] }] }
// Solo sustituye las INDICACIONES (regimens) de las fichas que ya tienes (por nombre y perfil). No toca presentaciones,
// tablas por peso (se vuelven a unir a su indicación si el nombre coincide), «Mis notas», enlaces ni el resto.
// Las fichas cambiadas quedan «Pendiente de revisar». Antes, copia de seguridad completa descargada; después, «Deshacer».
import { writeBatch } from '../vendor/libs.js';
import { db } from './db.js';
import { store, commitBatch } from './store.js';
import { el, norm, download } from './util.js';
import { toast, modal, undoToast } from './ui.js';
import { writeDrug, drugKey, baseKey, profOf } from './drugbody.js';
import { indKey } from './drugind.js';
import { addQuota, budget, buildBackup } from './backup.js';

const str = (x) => (x == null ? '' : String(x));
const k = (p) => norm(str(p)).replace(/[.,;:]/g, ' ').replace(/\s+/g, ' ').trim();
const SRC_NAME = { chu: 'Chuletario', cima: 'CIMA', aragon: 'Guía de Aragón' };
const SRC_RE = /\s*·?\s*Indicaciones: [^·]*\(\d{4}-\d{2}\)/g;

export const isRegUpdate = (raw) => !!raw && typeof raw === 'object' && Number(raw.regUpdate) >= 1 && Array.isArray(raw.drugs);

/** La presentación del archivo → la de tu ficha que encaja (o '') */
function matchPres(p, pres) {
  const x = k(p);
  if (!x) return '';
  return pres.find((q) => k(q) === x) || pres.find((q) => k(q).startsWith(x) || x.startsWith(k(q))) || pres.find((q) => k(q).includes(x)) || '';
}
const sig = (regs) => JSON.stringify((regs || []).filter(Boolean).map((r) => [indKey(r.indication), k(r.type), k(r.text || r.dose), k(r.note)]));

/** Lo que cambiaría en una ficha (o null si ya está igual) */
export function planRegs(d, it, now = Date.now()) {
  const pres = d.presentations || [];
  const regimens = (it.regimens || []).filter((r) => r && (r.text || r.dose)).map((r0, i) => {
    const r = { ...r0, id: `u${now.toString(36)}${i}` };
    if (r.pres) { const m = matchPres(r.pres, pres); if (m) r.pres = m; else delete r.pres; }
    if (r.calc) { r.calc = { ...r.calc }; if (r.calc.presPref) { const m = matchPres(r.calc.presPref, pres); if (m) r.calc.presPref = m; else delete r.calc.presPref; } }
    if (r.indication && !r.indOrig) r.indOrig = r.indication;
    return r;
  });
  if (!regimens.length || sig(regimens) === sig(d.regimens)) return null;
  // tablas por peso: siguen a la indicación del mismo nombre; si ya no está, quedan sin indicación (no se borran)
  const oldInd = new Map((d.regimens || []).filter(Boolean).map((r) => [r.id, indKey(r.indication)]));
  const tables = Array.isArray(d.tables) ? d.tables.map((t) => {
    if (!t?.regId) return t;
    const key = oldInd.get(t.regId);
    const nr = key ? regimens.find((r) => indKey(r.indication) === key) : null;
    const x = { ...t };
    if (nr) x.regId = nr.id; else delete x.regId;
    return x;
  }) : null;
  return { d, it, regimens, tables, before: (d.regimens || []).filter(Boolean).length, inds: new Set(regimens.map((r) => indKey(r.indication))).size };
}

export async function runRegUpdate(raw, { onDone } = {}) {
  const made = /^\d{4}-\d{2}/.test(str(raw.made)) ? str(raw.made).slice(0, 7) : new Date().toISOString().slice(0, 7);
  const all = [...store.drugs.values()].filter((d) => !d.trashed);
  const find = (it) => {
    const prof = it.profile === 'ped' ? 'ped' : 'adult';
    const list = all.filter((d) => profOf(d) === prof);
    return list.find((d) => drugKey(d.name) === drugKey(it.name)) || list.find((d) => baseKey(d.name) && baseKey(d.name) === baseKey(it.name));
  };
  const plans = [], seen = new Set();
  let missing = 0, same = 0;
  for (const it of raw.drugs) {
    const d = it && it.name ? find(it) : null;
    if (!d) { if (!it?.extra) missing++; continue; }
    if (seen.has(d.id)) continue;
    seen.add(d.id);
    const p = planRegs(d, it);
    if (p) plans.push(p); else same++;
  }
  if (!plans.length) { toast('Las indicaciones ya están al día', 'ok'); return; }
  const checks = plans.map(() => el('input', { type: 'checkbox', checked: true }));
  const srcTag = (p) => (p.it.from || []).map((s) => el('span', { class: `ru-src s-${s}` }, SRC_NAME[s] || s));
  const rows = plans.map((p, i) => el('details', { class: 'gd-item' },
    el('summary', {}, el('label', { onclick: (e) => e.stopPropagation() }, checks[i], ' ', el('b', {}, p.d.name)),
      el('span', { class: 'muted small' }, ` · ${p.before} → ${p.regimens.length} pautas · ${p.inds} indicaciones `), ...srcTag(p)),
    el('div', { class: 'gd-cols' },
      el('div', {}, el('p', { class: 'small' }, el('b', {}, 'Lo que tienes')),
        el('ul', { class: 'imp-list' }, (p.d.regimens || []).filter(Boolean).map((r) => el('li', {}, `${r.indication || 'General'} · ${r.type || ''} ${r.text || r.dose || ''}`.slice(0, 160))))),
      el('div', {}, el('p', { class: 'small' }, el('b', {}, 'Nuevas')),
        el('ul', { class: 'imp-list' }, p.regimens.map((r) => el('li', {}, `${r.indication || 'General'} · ${r.type || ''} ${r.note ? `(${r.note}) ` : ''}${r.text || r.dose || ''}`.slice(0, 200))))))));
  const nPed = plans.filter((p) => profOf(p.d) === 'ped').length;
  const ok = await modal({
    title: 'Actualizar indicaciones',
    cls: 'ru-modal',
    body: [
      el('p', {}, 'Indicaciones del Chuletario de Urgencias (parenteral y urgencias), de la ficha técnica de CIMA (las demás vías y los fármacos que no están en el Chuletario) y de la Guía de Aragón (pediátrico), agrupadas por indicación.'),
      el('table', { class: 'bk-table' }, el('tbody', {},
        el('tr', {}, el('td', {}, 'Se actualizan'), el('td', {}, `${plans.length} (adulto ${plans.length - nPed} · pediátrico ${nPed})`)),
        el('tr', {}, el('td', {}, 'Ya están igual'), el('td', {}, String(same))),
        el('tr', {}, el('td', {}, 'Del archivo que no están en tu Vademécum'), el('td', {}, String(missing))))),
      el('p', { class: 'muted small' }, 'Solo cambian las indicaciones: presentaciones, tablas por peso, «Mis notas» y enlaces se quedan. Lo que no venga de estas fuentes (por ejemplo, pautas de montaña de la plantilla o retocadas a mano) se sustituye. Todas quedan «Pendiente de revisar». Antes se descarga una copia de seguridad completa y después puedes deshacer.'),
      el('div', { class: 'ru-bar' },
        el('button', { class: 'btn sm', type: 'button', onclick: () => { const on = !checks.every((c) => c.checked); checks.forEach((c) => { c.checked = on; }); } }, 'Marcar / desmarcar todas'),
        el('span', { class: 'muted small' }, 'Toca un nombre para ver antes y después')),
      el('div', { class: 'gd-list' }, ...rows)
    ],
    actions: [{ label: 'Cancelar' }, { label: 'Actualizar las marcadas', primary: true, value: true }]
  });
  if (!ok) return;
  const todo = plans.filter((_, i) => checks[i].checked);
  if (!todo.length) { toast('No se ha cambiado nada', 'ok'); return; }
  if (budget().w < todo.length * 2 + 10) { toast('Hoy ya casi no quedan escrituras del plan gratuito. Inténtalo mañana.', 'error', 6000); return; }
  toast('Haciendo copia de seguridad…', '', 6000);
  try {
    const { blob } = await buildBackup({ withFiles: true });
    const t = new Date(), p2 = (x) => String(x).padStart(2, '0');
    download(`drfolio-copia-antes-de-actualizar-indicaciones-${t.getFullYear()}-${p2(t.getMonth() + 1)}-${p2(t.getDate())}-${p2(t.getHours())}${p2(t.getMinutes())}.json`, blob);
  } catch (e) { toast(`No se pudo hacer la copia: ${e.message || e}. No se ha cambiado nada.`, 'error', 7000); return; }
  const undo = todo.map((p) => ({ id: p.d.id, light: { regimens: p.d.regimens || [], ...(p.tables ? { tables: p.d.tables } : {}), reviewed: p.d.reviewed !== false, source: p.d.source || null } }));
  const write = async (list) => {
    let batch = writeBatch(db), n = 0;
    for (const x of list) {
      writeDrug(x.id, x.light, null, batch, { commit: false }); // sin updatedAt
      if (++n % 300 === 0) { commitBatch(batch); batch = writeBatch(db); }
    }
    await commitBatch(batch);
    addQuota(n, 0);
    return n;
  };
  const n = await write(todo.map((p) => {
    const from = [...new Set(p.it.from || [])].map((s) => SRC_NAME[s] || s).join(' · ');
    const t = str(p.d.source?.text).replace(SRC_RE, '').trim();
    const add = `Indicaciones: ${from} (${made})`;
    const source = { text: (t ? `${t} · ${add}` : add).slice(0, 200), url: p.d.source?.url || '' };
    return { id: p.d.id, light: { regimens: p.regimens, ...(p.tables ? { tables: p.tables } : {}), reviewed: false, source } };
  }));
  onDone?.(todo.map((p) => p.d.id));
  undoToast(`Indicaciones actualizadas: ${n} ficha(s)`, async () => {
    await write(undo);
    toast('Indicaciones devueltas como estaban', 'ok');
    onDone?.(undo.map((x) => x.id));
  }, 20000);
}
