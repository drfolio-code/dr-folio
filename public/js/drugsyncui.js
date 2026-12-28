// v2.45.0: «Actualizar desde la ficha técnica» (interfaz). La lógica está en drugsync.js.
//  · Una ficha: botón «Actualizar» del apartado «Ficha técnica» → consulta CIMA en línea y rehace presentaciones,
//    indicaciones, observaciones, contraindicaciones, sueros y compatibilidad (con lo del Chuletario guardado en la ficha).
//  · Todas: Vademécum → Herramientas → «Actualizar todo desde la ficha técnica» (en línea, de una en una) o importando el
//    archivo «ficha-tecnica-actualizada.json» (tools/regupdate/build2.mjs: Chuletario + CIMA ya calculados).
// Nunca toca lo tuyo (lo que no vino de la ficha técnica o del Chuletario), las tablas por peso, «Mis notas» ni los
// enlaces (v2.46.0: «Mis notas» solo si está vacía o la puso la actualización). Las fichas cambiadas quedan «Pendiente de revisar». Sin updatedAt (no cuenta como editada). «Deshacer».
import { writeBatch } from '../vendor/libs.js';
import { db } from './db.js';
import { store, newId, commitBatch, ref } from './store.js';
import { el, download } from './util.js';
import { toast, modal, undoToast } from './ui.js';
import { icon } from './icons.js';
import { writeDrug, drugKey, baseKey, profOf, presGroup, presBrandsOf, loadDrugBody } from './drugbody.js';
import { addQuota, budget, buildBackup } from './backup.js';
import { fetchCima, ftSection, ftResource, ftOf, isAutoFt, nregOf, ftDiff, ftSearchable } from './drugft.js';
import { syncDrug, prepareFt, fetchSyncData } from './drugsync.js';

const str = (x) => (x == null ? '' : String(x));
export const isSyncFile = (raw) => !!raw && typeof raw === 'object' && (Number(raw.ftSync) >= 1 || Number(raw.chuStore) >= 1) && Array.isArray(raw.drugs);

/** v2.123.0: «chuletario-urgencias.json»: guarda en cada ficha adulta lo del Chuletario de Urgencias (d.chu); después,
 *  la actualización en segundo plano rehace sus indicaciones (urgencias del Chuletario + consulta de la ficha técnica). */
async function runChuStore(raw, { onResync } = {}) {
  const all = [...store.drugs.values()].filter((d) => !d.trashed && profOf(d) !== 'ped');
  const find = (n) => all.find((d) => drugKey(d.name) === drugKey(n)) || all.find((d) => baseKey(d.name) && baseKey(d.name) === baseKey(n));
  const todo = [];
  for (const it of raw.drugs) { const d = it?.name && it.chu ? find(it.name) : null; if (d && !todo.some((x) => x.d === d)) todo.push({ d, chu: it.chu }); }
  if (!todo.length) { toast('Ninguna ficha del archivo está en tu Vademécum adulto', 'error', 5000); return; }
  const ok = await modal({ title: 'Urgencias del Chuletario', cls: 'dsheet sy-modal',
    body: [el('p', {}, `${todo.length} fichas tendrán las dosis de urgencias (bolos, perfusiones, IM…) del Chuletario de Urgencias. Las de consulta (vía oral…) siguen saliendo de la ficha técnica.`),
      el('p', { class: 'muted small' }, 'Se hace solo, en segundo plano, ficha a ficha (con la app abierta y sin ninguna ficha abierta). Lo que hayas cambiado a mano se queda.')],
    actions: [{ label: 'Cancelar' }, { label: 'Guardar', primary: true, value: true }] });
  if (!ok) return;
  if (budget().w < todo.length + 50) { toast('Hoy no quedan escrituras suficientes: inténtalo mañana', 'error', 5000); return; }
  for (let i = 0; i < todo.length; i += 400) {
    const b = writeBatch(db);
    for (const { d, chu } of todo.slice(i, i + 400)) {
      const patch = { chu: { ...chu, at: chu.at || Date.now() }, auto: { ...(d.auto || {}), v: 0 } };
      b.update(ref('drugs', d.id), patch);
      Object.assign(d, patch);
    }
    await commitBatch(b);
  }
  addQuota(todo.length, 0);
  toast(`Guardado en ${todo.length} fichas: se actualizan solas en unos minutos`, 'ok', 6000);
  onResync?.();
}
const FIELD_NAME = { contraindications: 'Contraindicaciones', observations: 'Observaciones', fluids: 'Sueros', compat: 'Compatibilidad', reg: 'Indicación', pres: 'Presentación' };

// ---------- La plantilla (para saber, la primera vez, qué era de la plantilla y qué es tuyo) ----------
let tplCache = null;
async function tplMap(url) {
  if (tplCache) return tplCache;
  try {
    const r = await fetch(url, { cache: 'no-cache' });
    const j = await r.json();
    tplCache = new Map((j.drugs || j).map((d) => [drugKey(d.name), { ...d, presentations: (d.presentations || []).map((p) => (typeof p === 'string' ? p : p.text)) }]));
  } catch { tplCache = new Map(); }
  return tplCache;
}
const tplFor = (map, d) => (profOf(d) === 'ped' ? null : map.get(drugKey(d.name)) || null);

/** Enlace a la ficha técnica, una por presentación y fechas (lo mismo que «Actualizar» de v2.38.0) */
function ftResPatch(d, pre, now) {
  const ch = {};
  if (!pre?.main && !(pre?.presFt || []).length) return ch;
  const main = pre.main || (pre.presFt[0] ? { nregistro: pre.presFt[0].n, nombre: pre.presFt[0].name, url: pre.presFt[0].url } : null);
  const autoMain = !ftOf(d).length || ftOf(d).some(isAutoFt);
  if (main && autoMain) {
    const cur = ftOf(d).find(isAutoFt);
    if (!cur || cur.url !== main.url) ch.resources = [ftResource(main, () => newId('drugs')), ...(d.resources || []).filter((x) => !(x.kind === 'ft' && (x.url === main.url || isAutoFt(x))))];
  }
  if ((pre.presFt || []).length && JSON.stringify(pre.presFt) !== JSON.stringify(d.presFt || [])) ch.presFt = pre.presFt;
  const res = ch.resources || d.resources || [];
  const after = [...res.filter((r) => r.kind === 'ft').map((r) => nregOf(r.url)), ...(ch.presFt || d.presFt || []).map((x) => x.n)].filter(Boolean);
  const { gone } = ftDiff(after, d.ftInfo?.dates || {}, pre.dates || {});
  const dates = {};
  for (const n of after) if (pre.dates?.[n] != null) dates[n] = pre.dates[n];
  ch.ftInfo = { chk: now, dates, gone };
  return ch;
}

/** Un plan por ficha: { d, res (syncDrug), extra (enlaces de la FT), light (lo que se escribe) } */
function makePlan(d, pre, chu, tpl, now, opts = {}) {
  const res = syncDrug(d, { pre, chu, tpl, now, ...opts });
  const extra = ftResPatch(d, pre, now);
  return { d, pre, chu, tpl, res, extra, light: { ...res.patch, ...extra }, body: res.body || null };
}
const sumLine = (p) => {
  const i = p.res.info, parts = [];
  const pm = (a, b) => [a ? `+${a}` : '', b ? `−${b}` : ''].filter(Boolean).join(' ');
  if (i.pres.add || i.pres.del) parts.push(`Presentaciones ${pm(i.pres.add, i.pres.del)}`);
  if (i.regs.add || i.regs.del) parts.push(`Indicaciones ${pm(i.regs.add, i.regs.del)}`);
  for (const [f, n] of Object.entries(FIELD_NAME)) { const l = i.lists[f]; if (l && (l.add || l.del)) parts.push(`${n} ${pm(l.add, l.del)}`); }
  if (p.body) parts.push('Mis notas (Chuletario)');
  return parts.join(' · ') || 'Sin cambios en el contenido';
};
/** Lo que se quita: casillas «conservar como mía» */
function removedBox(p, keep) {
  if (!p.res.removed.length) return null;
  return el('div', { class: 'sy-rem' },
    el('p', { class: 'small' }, el('b', {}, 'Se quita (no está en la ficha técnica).'), ' Marca lo que quieras conservar como tuyo:'),
    ...p.res.removed.map((x) => {
      const k = x.sig || x.text;
      const cb = el('input', { type: 'checkbox', checked: keep.has(k), onchange: () => { if (cb.checked) keep.add(k); else keep.delete(k); } });
      return el('label', { class: 'sy-rem-row' }, cb, el('span', { class: 'sy-rem-t' }, el('span', { class: 'sy-kind' }, FIELD_NAME[x.kind] || x.kind), ' ', str(x.text).slice(0, 220)));
    }));
}
const newItems = (p) => {
  const l = p.light, d = p.d, out = [];
  if (l.presentations) for (const x of l.presentations) if (!(d.presentations || []).includes(x)) out.push(['pres', x]);
  if (l.regimens) for (const r of l.regimens) if (r.src && !(d.regimens || []).some((o) => o && o.id === r.id && o.text === r.text)) out.push(['reg', `${r.indication || 'General'} · ${r.type ? `${r.type}: ` : ''}${r.text || r.dose || ''}`]);
  for (const f of ['contraindications', 'observations', 'fluids', 'compat']) if (l[f]) for (const x of l[f]) if (!(d[f] || []).includes(x)) out.push([f, x]);
  return out;
};
function addedBox(p) {
  const items = newItems(p);
  if (!items.length) return null;
  return el('details', { class: 'sy-add' }, el('summary', {}, `Nuevo (${items.length})`),
    el('ul', { class: 'imp-list' }, ...items.slice(0, 60).map(([k, t]) => el('li', {}, el('span', { class: 'sy-kind' }, FIELD_NAME[k] || k), ` ${str(t).slice(0, 200)}`))));
}

/** Escribe (sin updatedAt), con copia de seguridad antes si son varias y «Deshacer» */
async function apply(todo, { backup = todo.length > 1, onDone, msg = '' } = {}) {
  if (!todo.length) { toast('No se ha cambiado nada', 'ok'); return false; }
  if (budget().w < todo.length * 2 + 10) { toast('Hoy ya casi no quedan escrituras del plan gratuito. Inténtalo mañana.', 'error', 6000); return false; }
  if (backup) {
    toast('Haciendo copia de seguridad…', '', 6000);
    try {
      const { blob } = await buildBackup({ withFiles: true });
      const t = new Date(), p2 = (x) => String(x).padStart(2, '0');
      download(`drfolio-copia-antes-de-actualizar-ficha-tecnica-${t.getFullYear()}-${p2(t.getMonth() + 1)}-${p2(t.getDate())}-${p2(t.getHours())}${p2(t.getMinutes())}.json`, blob);
    } catch (e) { toast(`No se pudo hacer la copia: ${e.message || e}. No se ha cambiado nada.`, 'error', 7000); return false; }
  }
  const undo = [];
  for (const p of todo) {
    const b = {};
    for (const k of Object.keys(p.light)) b[k] = p.d[k] === undefined ? null : JSON.parse(JSON.stringify(p.d[k]));
    let body = null;
    if (p.body) { // «Mis notas»: las de antes (si había) o ninguna
      if (p.d.bodyAt) { try { const o = await loadDrugBody(p.d.id); if (o) body = { html: o.html || '', text: o.text || '' }; } catch { /* sin conexión */ } }
      if (!body) b.bodyAt = 0;
    }
    undo.push({ id: p.d.id, light: b, body });
  }
  const write = async (list) => {
    let batch = writeBatch(db), n = 0;
    for (const x of list) {
      if (x.body && x.light.auto?.notesAt) x.light.auto = { ...x.light.auto, notesAt: Date.now() + 1000 }; // = bodyAt
      writeDrug(x.id, x.light, x.body || null, batch, { commit: false });
      const cur = store.drugs.get(x.id); if (cur) Object.assign(cur, x.light);
      if (++n % 300 === 0) { commitBatch(batch); batch = writeBatch(db); }
    }
    await commitBatch(batch);
    addQuota(n, 0);
    return n;
  };
  const n = await write(todo.map((p) => ({ id: p.d.id, light: p.light, body: p.body })));
  onDone?.(todo.map((p) => p.d.id));
  const changed = todo.filter((p) => p.res.changed).length;
  undoToast(msg || (todo.length === 1 ? (changed ? 'Ficha actualizada con la ficha técnica ✓' : 'Ficha al día ✓') : `Actualizadas ${changed} de ${n} ficha(s)`), async () => {
    await write(undo);
    toast('Devuelto como estaba', 'ok');
    onDone?.(undo.map((x) => x.id));
  }, 20000);
  return true;
}

// ---------- Ficha nueva desde CIMA (v2.66.0) ----------
/** Rellena una ficha recién creada con todo lo de la ficha técnica (sin preguntar: no hay nada tuyo que perder) */
export async function fillNew(d, { templateUrl, onDone } = {}) {
  if (!d || !ftSearchable(d.name) || !navigator.onLine) return false;
  const [map, ft] = await Promise.all([tplMap(templateUrl), fetchSyncData(d, liveFetchers(d))]);
  if (!ft?.main && !(ft?.all || []).length) return false;
  const pre = prepareFt(d, ft, null);
  return apply([makePlan(d, pre, null, tplFor(map, d), Date.now())], { backup: false, onDone, msg: `«${d.name}» rellenado desde la ficha técnica ✓` });
}

// ---------- v2.118.0: rehacer en segundo plano (indicaciones solo de la ficha técnica) ----------
/** Sin preguntar: pautas de la ficha técnica (pediatría: FT o Guía de Aragón), listas y presentaciones. Lo tuyo se queda. Sin «Mis notas». */
export async function resyncQuiet(d, { templateUrl } = {}) {
  if (!d || !navigator.onLine || (!ftSearchable(d.name) && !(d.chu?.regs || []).length)) return null;
  const [map, ft] = await Promise.all([tplMap(templateUrl), ftSearchable(d.name) ? fetchSyncData(d, liveFetchers(d)) : null]);
  if (!ft?.main && !(ft?.all || []).length && !(d.chu?.regs || []).length) return null;
  // v2.123.0: adulto: urgencias del Chuletario guardado (d.chu) + consulta de la ficha técnica; pediatría: la Guía de Aragón guardada
  const chu = d.chu || null;
  const pre = prepareFt(d, ft, chu);
  const p = makePlan(d, pre, chu, tplFor(map, d), Date.now(), { reset: true });
  delete p.light.chu; // lo guardado de Aragón no se toca
  p.body = null;
  if (budget().w < 20) return null;
  const light = { ...p.light };
  if (light.regimens && p.res.info?.regs && (p.res.info.regs.add || p.res.info.regs.del)) light.reviewed = false;
  writeDrug(d.id, light, null);
  const cur = store.drugs.get(d.id); if (cur) Object.assign(cur, light);
  addQuota(1, 0);
  return light;
}

// ---------- Una ficha (en línea) ----------
const syncing = new Set();
/** «Actualizar» del apartado «Ficha técnica»: consulta CIMA, enseña lo que cambia y lo guarda */
export async function syncOne(d, { templateUrl, onDone, btn } = {}) {
  if (!d || syncing.has(d.id)) return;
  if (!navigator.onLine) { toast('Sin conexión: no se puede consultar CIMA', 'error'); return; }
  if (!ftSearchable(d.name) && !d.chu) { toast('Esta ficha agrupa varios productos: no se puede actualizar sola desde CIMA', 'error', 5000); return; }
  syncing.add(d.id);
  if (btn) { btn.disabled = true; btn.classList.add('busy'); }
  try {
    const [map, ft] = await Promise.all([tplMap(templateUrl), ftSearchable(d.name) ? fetchSyncData(d, liveFetchers(d)) : null]);
    const pre = prepareFt(d, ft, d.chu || null);
    const now = Date.now();
    const keep = new Set();
    let restore = false;
    const build = () => makePlan(d, pre, d.chu || null, tplFor(map, d), now, { keep, restoreHidden: restore });
    let p = build();
    if (!pre.main && !d.chu) { toast('No se ha encontrado en CIMA (comercializado y con un solo principio activo)', 'error', 5000); return; }
    const hidden = (d.auto?.hide || []).length;
    const body = el('div', { class: 'sy-one' });
    const draw = () => {
      p = build();
      body.replaceChildren(
        el('p', {}, `Según ${pre.main ? `la ficha técnica de ${pre.main.nombre}` : 'la ficha técnica'} (CIMA).`),
        el('p', { class: 'sy-sum' }, icon(p.res.changed ? 'rotate-ccw' : 'check'), ' ', sumLine(p)),
        p.res.first ? el('p', { class: 'muted small' }, 'Primera vez: lo que venía de la plantilla se sustituye por lo de la ficha técnica; lo que añadiste tú se queda y saldrá como «Tuya».') : null,
        removedBox(p, keep), addedBox(p),
        hidden ? el('label', { class: 'sy-restore' }, el('input', { type: 'checkbox', checked: restore, onchange: (e) => { restore = e.target.checked; draw(); } }),
          ` Volver a poner lo que quitaste a mano (${hidden})`) : null,
        p.res.info.notes === 'mine' ? el('p', { class: 'muted small' }, 'Tus «Mis notas» no se tocan (lo del Chuletario solo se pone si están vacías).') : null,
        el('p', { class: 'muted small' }, profOf(d) === 'ped' ? 'Pediátrico: indicaciones y dosis por peso de la posología de niños de la ficha técnica. Las tablas por peso no se tocan.' : 'Todo corto: para el detalle, la ficha técnica. No se tocan las tablas por peso ni los enlaces. Lo que cambies después a mano pasa a ser tuyo.'));
    };
    draw();
    const ok = await modal({ title: `Actualizar · ${d.name}`, cls: 'dsheet sy-modal', body: [body],
      actions: [{ label: 'Cancelar' }, { label: p.res.changed ? 'Actualizar' : 'Guardar la comprobación', primary: true, value: true }] });
    if (!ok) return;
    await apply([build()], { backup: false, onDone });
  } catch (e) {
    console.warn('CIMA', e);
    toast('No se pudo consultar CIMA. Inténtalo más tarde.', 'error');
  } finally { syncing.delete(d.id); if (btn?.isConnected) { btn.disabled = false; btn.classList.remove('busy'); } }
}
const liveFetchers = (d0) => ({
  fetchCima: (t, name) => fetchCima(t, fetch, { name }),
  ftSection: (n, s) => ftSection(n, s, fetch),
  groupsOf: (d) => [...new Set((d.presentations || []).map((p) => presGroup(d, p)).filter(Boolean))]
});

// ---------- Varias fichas: revisar y aplicar ----------
async function review(plans, { title, intro, onDone }) {
  const show = plans.filter((p) => p.res.changed || p.res.first || Object.keys(p.extra).length > 1);
  if (!show.length) { toast('Todo al día', 'ok'); return; }
  const keeps = show.map(() => new Set());
  const checks = show.map((p) => el('input', { type: 'checkbox', checked: p.res.changed || p.res.first }));
  const nCh = show.filter((p) => p.res.changed).length;
  const rows = show.map((p, i) => el('details', { class: 'gd-item sy-item' },
    el('summary', {}, el('label', { onclick: (e) => e.stopPropagation() }, checks[i], ' ', el('b', {}, p.d.name)),
      profOf(p.d) === 'ped' ? el('span', { class: 'muted small' }, ' · pediátrico') : null,
      el('span', { class: 'muted small' }, ` · ${sumLine(p)}`),
      p.res.removed.length ? el('span', { class: 'sy-warn' }, ` · se quitan ${p.res.removed.length}`) : null),
    el('div', { class: 'sy-detail' }, removedBox(p, keeps[i]), addedBox(p))));
  const ok = await modal({
    title, cls: 'ru-modal sy-modal',
    body: [el('p', {}, intro),
      el('table', { class: 'bk-table' }, el('tbody', {},
        el('tr', {}, el('td', {}, 'Fichas con cambios'), el('td', {}, String(nCh))),
        el('tr', {}, el('td', {}, 'Al día (solo se guarda la comprobación)'), el('td', {}, String(show.length - nCh))),
        el('tr', {}, el('td', {}, 'Con algo que se quita'), el('td', {}, String(show.filter((p) => p.res.removed.length).length))))),
      el('p', { class: 'muted small' }, 'Todo corto (para el detalle, la ficha técnica). «Mis notas» lleva lo importante del Chuletario si estaba vacía. Lo tuyo se queda (sale como «Tuya»). Lo que venía de la plantilla, de la Guía de Aragón o del Chuletario y no está en la ficha técnica se quita: ábrela para conservar algo. Pediátrico: la posología de niños de la ficha técnica; las tablas por peso no se tocan. Antes se descarga una copia de seguridad y después puedes deshacer.'),
      el('div', { class: 'ru-bar' },
        el('button', { class: 'btn sm', type: 'button', onclick: () => { const on = !checks.every((c) => c.checked); checks.forEach((c) => { c.checked = on; }); } }, 'Marcar / desmarcar todas')),
      el('div', { class: 'gd-list' }, ...rows)],
    actions: [{ label: 'Cancelar' }, { label: 'Actualizar las marcadas', primary: true, value: true }]
  });
  if (!ok) return;
  const todo = show.map((p, i) => (checks[i].checked ? (keeps[i].size ? makePlan(p.d, p.pre, p.chu, p.tpl, Date.now(), { keep: keeps[i] }) : p) : null)).filter(Boolean);
  await apply(todo, { onDone });
}

/** Importar «ficha-tecnica-actualizada.json» (Chuletario + CIMA ya calculados) */
export async function runSyncFile(raw, { templateUrl, onDone, onResync } = {}) {
  if (Number(raw.chuStore) >= 1) return runChuStore(raw, { onResync });
  const map = await tplMap(templateUrl);
  const all = [...store.drugs.values()].filter((d) => !d.trashed);
  const find = (it) => {
    const prof = it.profile === 'ped' ? 'ped' : 'adult';
    const list = all.filter((d) => profOf(d) === prof);
    return list.find((d) => drugKey(d.name) === drugKey(it.name)) || list.find((d) => baseKey(d.name) && baseKey(d.name) === baseKey(it.name));
  };
  const now = Date.now(), plans = [], seen = new Set();
  let missing = 0;
  for (const it of raw.drugs) {
    const d = it?.name ? find(it) : null;
    if (!d) { if (!it?.extra) missing++; continue; }
    if (seen.has(d.id)) continue;
    seen.add(d.id);
    const chu = it.chu || d.chu || null;
    // lo de la ficha técnica viene calculado con la plantilla: las pautas se recalculan con tus presentaciones si hace falta
    plans.push(makePlan(d, it.pre || prepareFt(d, null, chu), chu, tplFor(map, d), now, raw.reset ? { reset: true } : {}));
  }
  // v2.49.0 «rehacer de cero»: un solo aviso, sin lista ficha a ficha
  if (raw.reset) {
    const todo = plans.filter((p) => p.res.changed || Object.keys(p.extra).length > 1);
    if (!todo.length) { toast('Todo al día', 'ok'); return; }
    const ok = await modal({ title: 'Rehacer el Vademécum', cls: 'dsheet sy-modal',
      body: [el('p', {}, `Se rehacen ${todo.length} fichas con el formato corto:`),
        el('ul', {}, el('li', {}, 'Presentaciones: todas las comercializadas, por vía y forma.'),
          el('li', {}, 'Indicaciones: una línea cada una. Urgencias del Chuletario, AP de la ficha técnica, pediatría de la Guía de Aragón.'),
          el('li', {}, 'Contraindicaciones (4) y observaciones (3), cortas.'),
          el('li', {}, 'Las explicaciones largas del Chuletario, en «Mis notas» (si estaba vacía).')),
        el('p', { class: 'muted small' }, `Se conservan tus tablas por peso, tus «Mis notas» y lo que hayas cambiado a mano en las fichas que tocaste. Antes se descarga una copia de seguridad y después puedes deshacer.${missing ? ` ${missing} fichas del archivo no están en tu Vademécum.` : ''}`)],
      actions: [{ label: 'Cancelar' }, { label: 'Rehacer', primary: true, value: true }] });
    if (ok) await apply(todo, { onDone });
    return;
  }
  await review(plans, { title: 'Actualizar desde la ficha técnica', onDone,
    intro: `Presentaciones, indicaciones, observaciones, contraindicaciones, sueros y compatibilidad de la ficha técnica oficial (CIMA, AEMPS), en adulto y en pediátrico. ${missing ? `${missing} fichas del archivo no están en tu Vademécum.` : ''}` });
}

/** Herramientas → «Actualizar todo desde la ficha técnica»: consulta CIMA ficha a ficha (en línea) */
export async function openSyncAll({ templateUrl, onDone, profile = 'all' } = {}) {
  const list = [...store.drugs.values()].filter((d) => !d.trashed && (ftSearchable(d.name) || d.chu) && (profile === 'all' || profOf(d) === profile))
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));
  if (!list.length) { toast('No hay fichas que se puedan buscar en CIMA', 'error'); return; }
  if (!navigator.onLine) { toast('Sin conexión', 'error'); return; }
  let stop = false, closeIt = () => {};
  const prog = el('p', { class: 'ft-prog' }, `0 de ${list.length}…`);
  const bar = el('div', { class: 'sy-bar' }, el('span', { style: 'width:0%' }));
  modal({ title: 'Consultando CIMA', cls: 'dsheet', autofocus: false,
    body: [el('p', {}, `Se lee la ficha técnica de ${list.length} fichas, de una en una (unos 3 s cada una). Puedes parar cuando quieras: se revisa lo leído.`), bar, prog],
    actions: [{ label: 'Parar y revisar', onClick: () => { stop = true; } }], onOpen: (_b, close) => { closeIt = () => close(undefined); } });
  const map = await tplMap(templateUrl);
  const plans = [];
  let err = 0;
  for (let i = 0; i < list.length && !stop; i++) {
    const d = store.drugs.get(list[i].id);
    prog.textContent = `${i + 1} de ${list.length} · ${d.name}`;
    bar.firstChild.style.width = `${Math.round(((i + 1) / list.length) * 100)}%`;
    try {
      const ft = ftSearchable(d.name) ? await fetchSyncData(d, liveFetchers(d)) : null;
      const pre = prepareFt(d, ft, d.chu || null);
      if (pre.main || d.chu) plans.push(makePlan(d, pre, d.chu || null, tplFor(map, d), Date.now()));
    } catch (e) { err++; console.warn('CIMA', d.name, e); if (!navigator.onLine) break; }
  }
  closeIt();
  if (err) toast(`${err} ficha(s) no se pudieron leer de CIMA`, 'error', 5000);
  await review(plans, { title: 'Actualizar desde la ficha técnica', onDone,
    intro: 'Presentaciones, indicaciones, observaciones, contraindicaciones, sueros y compatibilidad de la ficha técnica oficial (CIMA, AEMPS); en urgencias manda lo del Chuletario de Urgencias que ya tengas importado.' });
}
void presBrandsOf;
