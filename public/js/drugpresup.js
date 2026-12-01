// v1.41.0: «Actualizar presentaciones» desde CIMA (AEMPS). Archivo de tools/cima/build.py:
// { format: 'drfolio-vademecum', presUpdate: 1, consulted: 'AAAA-MM', drugs: [{ name, profile, presentations: [{text, brands}],
//   presInfo: [{p, g, f}], presMap: {antigua: nueva}, report }] }
// Solo cambia presentaciones, sus marcas (presBrands, y los nombres comerciales que falten), presInfo (vía y forma), la
// presentación de las pautas que apuntaban a una que cambia de texto, y la fuente («… · Presentaciones: CIMA (AEMPS), consultado AAAA-MM»).
// Fichas sin tocar (sin revisar ni editar desde que se importaron): solas. Las tuyas: lista de cambios para aceptar ficha a ficha.
// Antes de escribir, copia de seguridad completa descargada.
import { writeBatch } from '../vendor/libs.js';
import { db } from './db.js';
import { store, commitBatch } from './store.js';
import { el, norm, download } from './util.js';
import { toast, modal } from './ui.js';
import { writeDrug, drugKey, baseKey, profOf } from './drugbody.js';
import { addQuota, budget, buildBackup } from './backup.js';

const str = (x) => (x == null ? '' : String(x));
const k = (p) => norm(str(p)).replace(/[.,;:]/g, ' ').replace(/\s+/g, ' ').trim();
const SRC_RE = /\s*·?\s*Presentaciones: CIMA \(AEMPS\), consultado \d{4}-\d{2}/g;
const untouched = (d) => d.reviewed === false && (d.updatedAt || 0) <= (d.importedAt || 0) + 5000;

export const isPresUpdate = (raw) => !!raw && typeof raw === 'object' && Number(raw.presUpdate) >= 1 && Array.isArray(raw.drugs);

/** Lo que cambiaría en una ficha (o null si nada) */
function planOne(d, it, consulted) {
  const pres = (it.presentations || []).map((x) => str(typeof x === 'string' ? x : x.text).trim()).filter(Boolean);
  if (!pres.length) return null;
  const presBrands = (it.presentations || []).filter((x) => x && typeof x === 'object' && (x.brands || []).length).map((x) => ({ p: str(x.text).trim(), b: [...new Set(x.brands.map(str))] }));
  const presInfo = (it.presInfo || []).filter((x) => x && x.p).map((x) => ({ p: str(x.p), g: str(x.g), f: str(x.f) }));
  const cur = { pres: d.presentations || [], pb: d.presBrands || [], pi: d.presInfo || [] };
  const sig = (a, b, c) => JSON.stringify([[...a].map(k).sort(), [...b].map((e) => `${k(e.p)}=${[...(e.b || [])].sort().join(',')}`).sort(), [...c].map((e) => `${k(e.p)}=${e.g}/${e.f}`).sort()]);
  if (sig(cur.pres, cur.pb, cur.pi) === sig(pres, presBrands, presInfo)) return null;
  const brands = [...(d.brands || [])];
  const have = new Set(brands.map((b) => norm(b).trim()));
  for (const e of presBrands) for (const b of e.b) if (!have.has(norm(b).trim())) { have.add(norm(b).trim()); brands.push(b); }
  // pautas que apuntan a una presentación que cambia de texto
  const map = new Map(Object.entries(it.presMap || {}).map(([a, b]) => [k(a), str(b)]));
  let regCh = false;
  const regimens = (d.regimens || []).map((r) => {
    if (!r) return r;
    const x = { ...r };
    if (x.pres && map.has(k(x.pres))) { x.pres = map.get(k(x.pres)); regCh = true; }
    if (x.calc?.presPref && map.has(k(x.calc.presPref))) { x.calc = { ...x.calc, presPref: map.get(k(x.calc.presPref)) }; regCh = true; }
    return x;
  });
  const t = str(d.source?.text).replace(SRC_RE, '').trim();
  const add = `Presentaciones: CIMA (AEMPS), consultado ${consulted}`;
  const source = { text: (t ? `${t} · ${add}` : `CIMA (AEMPS), consultado ${consulted}`).slice(0, 200), url: d.source?.url || 'https://cima.aemps.es/cima/publico/home.html' };
  const light = { presentations: pres, presBrands, presInfo, brands, source, ...(regCh ? { regimens } : {}) };
  const ks = new Set(pres.map(k)), ko = new Set(cur.pres.map(k));
  return { d, it, light, added: pres.filter((p) => !ko.has(k(p))), removed: cur.pres.filter((p) => !ks.has(k(p))), report: it.report || [] };
}

export async function runPresUpdate(raw, { onDone } = {}) {
  const consulted = str(raw.consulted).match(/^\d{4}-\d{2}$/) ? raw.consulted : new Date().toISOString().slice(0, 7);
  const all = [...store.drugs.values()].filter((d) => !d.trashed);
  const find = (it) => {
    const prof = it.profile === 'ped' ? 'ped' : 'adult';
    const list = all.filter((d) => profOf(d) === prof);
    return list.find((d) => drugKey(d.name) === drugKey(it.name)) || list.find((d) => baseKey(d.name) && baseKey(d.name) === baseKey(it.name));
  };
  const plans = [];
  let missing = 0;
  for (const it of raw.drugs) {
    const d = it && it.name ? find(it) : null;
    if (!d) { missing++; continue; }
    const p = planOne(d, it, consulted);
    if (p) plans.push(p);
  }
  const auto = plans.filter((p) => untouched(p.d)), mine = plans.filter((p) => !untouched(p.d));
  const li = (t) => el('li', {}, t);
  const ok = await modal({
    title: 'Actualizar presentaciones (CIMA)',
    body: [
      el('p', {}, `Presentaciones comercializadas según CIMA (AEMPS), consultado ${consulted}. Solo cambian presentaciones, sus marcas, la vía y la forma (y la presentación de las pautas que la usaban).`),
      el('table', { class: 'bk-table' }, el('tbody', {},
        el('tr', {}, el('td', {}, 'Sin tocar por ti: se actualizan'), el('td', {}, String(auto.length))),
        el('tr', {}, el('td', {}, 'Revisadas o editadas por ti: eliges tú'), el('td', {}, String(mine.length))),
        el('tr', {}, el('td', {}, 'No están en tu Vademécum o ya están igual'), el('td', {}, String(raw.drugs.length - plans.length))))),
      auto.length ? el('ul', { class: 'imp-list' }, auto.slice(0, 10).map((p) => li(`${p.d.name}: +${p.added.length} / −${p.removed.length}`)), auto.length > 10 ? li(`… y ${auto.length - 10} más`) : null) : null,
      el('p', { class: 'muted small' }, 'Antes se descarga una copia de seguridad completa.')
    ],
    actions: [{ label: 'Cancelar' }, { label: 'Continuar', primary: true, value: true, onClick: () => (plans.length ? true : (toast('Las presentaciones ya están al día', 'ok'), false)) }]
  });
  if (!ok) return;
  const accepted = mine.length ? await pickChanges(mine) : [];
  if (accepted === null) return;
  const todo = [...auto, ...accepted];
  if (!todo.length) { toast('No se ha cambiado nada', 'ok'); return; }
  if (budget().w < todo.length + 10) { toast('Hoy ya casi no quedan escrituras del plan gratuito. Inténtalo mañana.', 'error', 6000); return; }
  toast('Haciendo copia de seguridad…', '', 6000);
  try {
    const { blob } = await buildBackup({ withFiles: true });
    const t = new Date(), p2 = (x) => String(x).padStart(2, '0');
    download(`drfolio-copia-antes-de-actualizar-presentaciones-${t.getFullYear()}-${p2(t.getMonth() + 1)}-${p2(t.getDate())}-${p2(t.getHours())}${p2(t.getMinutes())}.json`, blob);
  } catch (e) { toast(`No se pudo hacer la copia: ${e.message || e}. No se ha cambiado nada.`, 'error', 7000); return; }
  let batch = writeBatch(db), n = 0;
  for (const p of todo) {
    writeDrug(p.d.id, p.light, null, batch, { commit: false }); // sin updatedAt: no cuenta como editada por ti
    if (++n % 300 === 0) { commitBatch(batch); batch = writeBatch(db); }
  }
  await commitBatch(batch);
  addQuota(n, 0);
  toast(`Presentaciones actualizadas: ${n} ficha(s)${missing ? ` · ${missing} del archivo no están en tu Vademécum` : ''}`, 'ok', 5000);
  onDone?.(todo.map((p) => p.d.id));
}

/** Cambios en fichas tuyas: aceptar ficha a ficha. [] = ninguna; null = cancelar */
async function pickChanges(list) {
  const checks = list.map(() => el('input', { type: 'checkbox' }));
  const pl = (arr, cls) => el('ul', { class: 'imp-list' }, arr.map((p) => el('li', { class: cls }, p)));
  const rows = list.map((p, i) => el('details', { class: 'gd-item' },
    el('summary', {}, el('label', { onclick: (e) => e.stopPropagation() }, checks[i], ' ', el('b', {}, p.d.name)),
      el('span', { class: 'muted small' }, ` · +${p.added.length} / −${p.removed.length}`)),
    el('div', { class: 'gd-cols' },
      el('div', {}, el('p', { class: 'small' }, el('b', {}, 'Lo que tienes')), pl(p.d.presentations || [])),
      el('div', {}, el('p', { class: 'small' }, el('b', {}, 'Según CIMA')), pl(p.light.presentations.map((x) => {
        const b = (p.light.presBrands.find((e) => k(e.p) === k(x)) || {}).b || [];
        return b.length ? `${x} · ${b.join(', ')}` : x;
      }))),
      p.report.length ? el('div', { class: 'muted small' }, p.report.join(' · ')) : null)));
  const ok = await modal({
    title: 'Fichas tuyas con presentaciones distintas',
    body: [
      el('p', {}, `${list.length} ficha(s) que has revisado o editado tienen presentaciones distintas de las comercializadas. No se cambian salvo que las marques. Toca el nombre para ver las diferencias.`),
      el('button', { class: 'btn sm', type: 'button', onclick: () => { const on = !checks.every((c) => c.checked); checks.forEach((c) => { c.checked = on; }); } }, 'Marcar / desmarcar todas'),
      el('div', { class: 'gd-list' }, ...rows)
    ],
    actions: [{ label: 'Cancelar', value: null }, { label: 'Continuar', primary: true, value: true }]
  });
  if (!ok) return null;
  return list.filter((_, i) => checks[i].checked);
}
