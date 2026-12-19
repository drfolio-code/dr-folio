// Edición fácil del Vademécum (v1.29.0): cada sección de la ficha tiene un lápiz que abre su propio editor
// (modal en el ordenador, hoja desde abajo en el móvil) solo con sus campos. Al guardar, aviso con «Deshacer».
// «Editar todo» (el formulario completo de antes) sigue en el ⋯ de la ficha. Datos: drugbody.js.
import { store } from './store.js';
import { el, norm } from './util.js';
import { toast, modal, confirm, undoToast } from './ui.js';
import { icon } from './icons.js';
import { syncPresFt } from './drugft.js';
import { lineOf, mergeList, presBrandsOf, profOf, tablesOf, presInfoOf, presGroup, presGroupView, presKind, presSubgroups, PRES_GROUPS, FORM_LABELS } from './drugbody.js';
import { saveFile, compressImage, fileUrl } from './files.js';
import { FLUIDS, typeSlug } from './chuletario.js';
import { liveTags, tagChip, newTag, EXAMPLES } from './drugtags.js';
import { normCalc, calcOf, calcFromReg, calcText, calcPlainLine, fmt, parseNum, freqHours, hasPerKg, CALC_UNITS, presParse, showUnit } from './drugped.js';
import { fixRegIds, resFileIds } from './drugres.js';
import { indGroups, indKey } from './drugind.js';
import { manualEditPatch, regScope } from './drugsync.js';

let api = null; // { ctx, cur, refresh, regId, write, resEditor, cleanResList, purgeNew }
export function initDrugEdit(a) { api = a; }

const str = (x) => (x == null ? '' : String(x));
const clone = (x) => JSON.parse(JSON.stringify(x ?? null));
const one = (x) => str(x).replace(/\s+/g, ' ').trim();
const lines = (t) => str(t).split('\n').map(one).filter(Boolean);
const csv = (t) => str(t).split(/[,;\n]+/).map((v) => one(v.replace(/[®™]/g, ''))).filter(Boolean);

/**
 * Guarda unos campos de la ficha y ofrece «Deshacer» unos segundos (vuelve a dejar los campos como estaban).
 * dropLater = PDF que ya no usa la ficha: se borran solo si no se deshace.
 */
export function saveFields(id, patch, msg = 'Guardado ✓', { dropLater = [] } = {}) {
  const d = store.drugs.get(id);
  if (!d) return;
  // v2.45.0: lo automático (ficha técnica, Chuletario) que quitas o cambias a mano pasa a ser tuyo
  patch = { ...patch, ...manualEditPatch(d, patch) };
  const before = {};
  for (const k of Object.keys(patch)) before[k] = d[k] === undefined ? null : clone(d[k]);
  api.write(id, { ...patch, updatedAt: Date.now() });
  api.refresh(id);
  let undone = false;
  if (dropLater.length) setTimeout(() => { if (!undone) api.ctx.dropFiles(dropLater); }, 9000);
  undoToast(msg, () => {
    undone = true;
    if (!store.drugs.get(id)) return;
    api.write(id, { ...before, updatedAt: Date.now() });
    api.refresh(id);
    toast('Deshecho ✓', 'ok', 1600);
  }, 8000);
}

/** Modal de un editor de sección (hoja desde abajo en el móvil) */
function sheet(title, body, { onSave, danger = null, saveLabel = 'Guardar', onOpen, autofocus } = {}) {
  const actions = [];
  if (danger) actions.push({ label: danger.label, danger: true, value: 'del', onClick: danger.onClick });
  actions.push({ label: 'Cancelar' }, { label: saveLabel, primary: true, value: 'ok', onClick: onSave });
  // En el móvil no se abre el teclado solo (casi siempre es para retocar un dato suelto)
  return modal({ title, body, cls: 'dsheet', actions, onOpen, autofocus: autofocus ?? !matchMedia('(pointer: coarse)').matches });
}

// ====================== Nombre, marcas y fuente ======================
export async function editHead(id, { isNew = false } = {}) {
  const d = store.drugs.get(id);
  if (!d) return;
  const name = el('input', { type: 'text', maxlength: 150, placeholder: 'Principio activo (p. ej. Dexketoprofeno)', autocomplete: 'off' });
  name.value = d.name || '';
  const brands = el('textarea', { rows: 2, placeholder: 'Enantyum, Quiralam… (separados por comas)' });
  brands.value = (d.brands || []).join(', ');
  const st = el('input', { type: 'text', maxlength: 200, placeholder: 'Fuente (p. ej. Chuletario de Urgencias)' });
  st.value = d.source?.text || '';
  const su = el('input', { type: 'url', maxlength: 500, placeholder: 'https://…', inputmode: 'url' });
  su.value = d.source?.url || '';
  // v1.34.1: al crear, la carpeta se elige aquí (las mismas carpetas estándar en adulto y pediátrico)
  let folderSel = null, touched = false;
  if (isNew && api.folderOptions) {
    folderSel = el('select', { 'aria-label': 'Carpeta' }, el('option', { value: '' }, '— Sin carpeta —'),
      ...api.folderOptions().map((f) => el('option', { value: f.id }, `${'\u00a0\u00a0'.repeat(f.depth)}${f.depth ? '› ' : ''}${f.name}`)));
    folderSel.value = d.folderId || '';
    folderSel.addEventListener('change', () => { touched = true; });
    // si el fármaco ya está en el otro perfil (o con otro nombre comercial), se propone la misma carpeta
    name.addEventListener('change', () => { if (touched) return; const f = api.suggestFolder?.(name.value); if (f) folderSel.value = f; });
  }
  // v2.66.0: al crear, sugerencias de CIMA al escribir (principio activo o marca) y «Rellenar desde la ficha técnica»
  let sugBox = null, dupBox = null, fillChk = null;
  if (isNew) {
    sugBox = el('div', { class: 'cs-sug', hidden: true });
    dupBox = el('div', { class: 'cs-dup', hidden: true });
    fillChk = el('input', { type: 'checkbox', checked: navigator.onLine });
    let tmr = 0, seq = 0;
    const dup = () => {
      const x = one(name.value) && api.findExisting?.(name.value);
      dupBox.hidden = !x;
      if (x) dupBox.replaceChildren(icon('circle-alert'), el('span', {}, ` Ya tienes «${x.name}» `),
        el('button', { type: 'button', class: 'btn sm', onclick: (ev) => { ev.currentTarget.closest('.modal')?.querySelector('.modal-foot .btn')?.click(); setTimeout(() => api.openExisting?.(x.id), 120); } }, 'Abrir'));
    };
    const pick = (e) => {
      name.value = e.name;
      const cur = csv(brands.value);
      brands.value = [...cur, ...e.brands.filter((b) => !cur.some((c) => c.toLowerCase() === b.toLowerCase()))].join(', ');
      sugBox.hidden = true; dup();
      name.dispatchEvent(new Event('change'));
    };
    name.addEventListener('input', () => {
      dup();
      clearTimeout(tmr);
      const q = name.value.trim();
      if (q.length < 3 || !navigator.onLine || !api.cimaSuggest) { sugBox.hidden = true; return; }
      const my = ++seq;
      tmr = setTimeout(async () => {
        const list = await api.cimaSuggest(q);
        if (my !== seq) return;
        sugBox.hidden = !list.length;
        sugBox.replaceChildren(el('div', { class: 'cs-h' }, 'En CIMA (AEMPS)'), ...list.map((e) => el('button', { type: 'button', class: 'cs-item', onclick: () => pick(e) },
          el('b', {}, e.name), el('span', { class: 'cs-sub' }, [e.brands.slice(0, 4).join(', '), `${e.n} medicamento${e.n === 1 ? '' : 's'}`].filter(Boolean).join(' · ')))));
      }, 400);
    });
  }
  const r = await sheet(isNew ? 'Nuevo fármaco' : 'Nombre y nombres comerciales', [
    el('label', { class: 'rf' }, 'Principio activo', name),
    sugBox, dupBox,
    fillChk ? el('label', { class: 'cs-fill' }, fillChk, el('span', {}, el('b', {}, 'Rellenar desde la ficha técnica (CIMA)'),
      el('small', {}, 'Presentaciones, marcas, indicaciones y dosis, contraindicaciones, sueros y ficha técnica. Sin carpeta: va sola a su grupo farmacológico.'))) : null,
    folderSel ? el('label', { class: 'rf' }, 'Carpeta', folderSel) : null,
    el('label', { class: 'rf' }, 'Nombres comerciales', brands),
    el('details', { class: 'reg-more', open: !!(d.source?.text || d.source?.url) }, el('summary', {}, 'Fuente (opcional)'),
      el('label', { class: 'rf' }, 'Fuente', st), el('label', { class: 'rf' }, 'Enlace', su))
  ], { saveLabel: isNew ? 'Crear' : 'Guardar', onSave: () => { if (!one(name.value)) { toast('Escribe el principio activo', 'error'); name.focus(); return false; } return true; } });
  if (r !== 'ok') { if (isNew) api.purgeNew(id); return; }
  const list = csv(brands.value);
  const [next] = mergeList([], list);
  const url = /^https?:\/\//i.test(su.value.trim()) ? su.value.trim() : '';
  const patch = { name: one(name.value), brands: next, source: { text: one(st.value), url } };
  // marcas quitadas: dejan de estar asignadas a sus presentaciones
  if ((d.presBrands || []).length) patch.presBrands = d.presBrands.map((e) => ({ p: e.p, b: e.b.filter((b) => next.includes(b)) })).filter((e) => e.b.length);
  if (folderSel) patch.folderId = folderSel.value || null;
  if (isNew) {
    api.write(id, { ...patch, updatedAt: Date.now() }); api.refresh(id);
    if (fillChk?.checked && api.fillFromCima) api.fillFromCima(id, { autoFolder: !patch.folderId });
    else toast(`Ficha «${patch.name}» creada ✓`, 'ok');
    return;
  }
  saveFields(id, patch);
  // v2.91.0: las marcas nuevas se buscan en CIMA y van a su presentación
  const added = next.filter((b) => !(d.brands || []).some((x) => x.toLowerCase() === b.toLowerCase()));
  if (added.length) api.linkBrands?.(id, added);
}

// ====================== Etiquetas (v1.31.0) ======================
export async function editTags(id) {
  const d = store.drugs.get(id);
  if (!d) return;
  const on = new Set(d.tags || []);
  const row = el('div', { class: 'tag-pick' });
  const render = () => row.replaceChildren(...liveTags(profOf(d)).map((t) => tagChip(t, {
    class: `toggle ${on.has(t.id) ? 'on' : ''}`, 'aria-pressed': String(on.has(t.id)),
    onclick: () => { if (on.has(t.id)) on.delete(t.id); else on.add(t.id); render(); }
  }, on.has(t.id) ? icon('check') : null, t.name)),
  el('button', { class: 'chip', type: 'button', onclick: async () => { const nid = await newTag(profOf(d)); if (nid) { on.add(nid); render(); } } }, '＋ Nueva'));
  render();
  if (await sheet('Etiquetas', [el('p', { class: 'muted small' }, `Toca para poner o quitar. Ejemplos: ${EXAMPLES}. Se gestionan en Vademécum ⋯ → «Etiquetas…».`), row]) !== 'ok') return;
  const order = liveTags(profOf(d)).map((t) => t.id);
  saveFields(id, { tags: order.filter((t) => on.has(t)) });
}

// ====================== Presentaciones ======================
export async function editPres(id, { addNew = false } = {}) {
  const d = store.drugs.get(id);
  if (!d) return;
  // v1.39.4: editor compacto. Agrupado como en la ficha (vía › forma), cada presentación en una línea con su resumen
  // (marcas, vía/forma si es a mano); toca la línea para abrir sus opciones (una abierta a la vez). Buscador si hay
  // muchas, «＋ Añadir» arriba y «Pegar varias» (una por línea). El orden lo pone la ficha (por forma y dosis).
  const brands = d.brands || [];
  let seq = 0;
  const mk = (p = '', b = [], g = '', f = '') => ({ key: ++seq, p, b, g, f, orig: p });
  const rows = (d.presentations || []).map((p) => { const o = presInfoOf(d, p); return mk(p, [...presBrandsOf(d, p)], o.g, o.f); });
  let openKey = null, q = '';
  const kindOf = (row) => ({ g: presGroupView(row.g || presGroup({ ...d, presInfo: [] }, row.p)), f: row.f || presKind(row.p).label });
  const box = el('div', { class: 'pres-ed', 'data-own-enter': '1' });
  const search = el('input', { type: 'search', class: 'pres-ed-q', placeholder: 'Buscar presentación o marca', autocomplete: 'off', 'aria-label': 'Buscar presentación' });
  search.addEventListener('input', () => { q = norm(search.value).trim(); render(); });
  const add = (p = '') => { const r = mk(p); rows.push(r); openKey = r.key; q = ''; search.value = ''; render(true); };
  const rowEl = (row) => {
    const isOpen = openKey === row.key;
    const k = kindOf(row);
    const inp = el('input', { type: 'text', value: row.p, placeholder: 'p. ej. 250 mg/5 ml susp. · 500 mg comp.', maxlength: 150, autocomplete: 'off', 'aria-label': 'Presentación' });
    inp.addEventListener('input', () => { row.p = inp.value; });
    inp.addEventListener('focus', () => { if (openKey !== row.key) { openKey = row.key; render(); box.querySelector(`[data-k="${row.key}"] input`)?.focus(); } });
    inp.addEventListener('change', () => render());
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); add(); } });
    const summary = [row.b.length ? row.b.join(' · ') : '', row.g ? `vía: ${row.g}` : '', row.f ? `forma: ${row.f}` : ''].filter(Boolean).join(' · ');
    const top = el('div', { class: 'pres-ed-top' }, inp,
      el('button', { class: `icon-btn pres-ed-more ${isOpen ? 'on' : ''}`, type: 'button', title: isOpen ? 'Cerrar opciones' : 'Marcas, vía y forma', 'aria-label': 'Marcas, vía y forma', 'aria-expanded': String(isOpen),
        onclick: () => { openKey = isOpen ? null : row.key; render(); } }, icon('chevron-down')),
      el('button', { class: 'icon-btn', type: 'button', title: 'Quitar', 'aria-label': 'Quitar esta presentación', onclick: () => { rows.splice(rows.indexOf(row), 1); render(); } }, icon('x')));
    const parts = [top];
    if (!isOpen && summary) parts.push(el('button', { class: 'pres-ed-sum', type: 'button', onclick: () => { openKey = row.key; render(); } }, summary));
    if (isOpen) {
      const selG = el('select', { 'aria-label': 'Vía' }, el('option', { value: '' }, `Automática: ${presGroup({ ...d, presInfo: [] }, row.p)}`), ...PRES_GROUPS.map((g) => el('option', { value: g }, g)));
      const selF = el('select', { 'aria-label': 'Forma' }, el('option', { value: '' }, `Automática: ${presKind(row.p).label}`), ...[...FORM_LABELS, 'Otras'].map((f) => el('option', { value: f }, f)));
      selG.value = row.g; selF.value = row.f;
      selG.addEventListener('change', () => { row.g = selG.value; render(); });
      selF.addEventListener('change', () => { row.f = selF.value; render(); });
      parts.push(el('div', { class: 'pres-row-kind' }, el('label', {}, el('span', { class: 'muted small' }, 'Vía'), selG), el('label', {}, el('span', { class: 'muted small' }, 'Forma'), selF)));
      if (isInjectable(row.p)) parts.push(amountFields(row, inp));
      if (brands.length) parts.push(el('div', { class: 'pres-row-brands' }, el('span', { class: 'muted small' }, 'Marcas:'), ...brands.map((b) => {
        const on = row.b.includes(b);
        return el('button', { type: 'button', class: `chip toggle ${on ? 'on' : ''}`, 'aria-pressed': String(on),
          onclick: () => { const i = row.b.indexOf(b); if (i >= 0) row.b.splice(i, 1); else row.b.push(b); render(); } }, on ? icon('check') : null, b);
      })));
    }
    return el('div', { class: `pres-ed-row ${isOpen ? 'open' : ''}`, 'data-k': String(row.key) }, ...parts);
  };
  const render = (focusOpen = false) => {
    const match = (r) => !q || norm(`${r.p} ${r.b.join(' ')}`).includes(q) || r.key === openKey;
    // grupos como en la ficha: vía › forma (las nuevas, sin texto, al final)
    const groups = new Map();
    const fresh = [];
    for (const r of rows.filter(match)) {
      if (!r.p.trim()) { fresh.push(r); continue; }
      const k = kindOf(r);
      const key = `${PRES_GROUPS.indexOf(k.g)}|${k.g}`;
      if (!groups.has(key)) groups.set(key, { g: k.g, ord: PRES_GROUPS.indexOf(k.g), subs: new Map() });
      const G = groups.get(key);
      if (!G.subs.has(k.f)) G.subs.set(k.f, []);
      G.subs.get(k.f).push(r);
    }
    const out = [];
    for (const G of [...groups.values()].sort((a, b) => a.ord - b.ord)) {
      out.push(el('div', { class: 'pres-glabel' }, G.g));
      const subs = presSubgroups([...G.subs.values()].flat().map((r) => r.p), { presInfo: rows.filter((r) => r.f).map((r) => ({ p: r.p, f: r.f })) });
      for (const sg of subs) {
        out.push(el('div', { class: 'pres-slabel' }, sg.label));
        const used = new Set();
        for (const p of sg.items) { const r = [...G.subs.values()].flat().find((x) => x.p === p && !used.has(x)); if (r) { used.add(r); out.push(rowEl(r)); } }
      }
    }
    if (fresh.length) { out.push(el('div', { class: 'pres-glabel' }, 'Nuevas')); out.push(...fresh.map(rowEl)); }
    if (!out.length) out.push(el('p', { class: 'muted small' }, q ? 'Nada coincide.' : 'Sin presentaciones. Toca «＋ Añadir».'));
    box.replaceChildren(...out);
    search.classList.toggle('hidden', rows.length < 6);
    if (focusOpen) box.querySelector('.pres-ed-row.open input')?.focus();
  };
  const paste = el('div', { class: 'pres-paste hidden' });
  const pasteTa = el('textarea', { rows: 4, placeholder: 'Una presentación por línea:\n250 mg/5 ml susp.\n500 mg comp.\n1 g sobres' });
  paste.append(pasteTa, el('div', { class: 'reg-actions' },
    el('button', { class: 'btn sm primary', type: 'button', onclick: () => {
      const have = new Set(rows.map((r) => norm(r.p).trim()));
      const list = pasteTa.value.split(/\n+/).map((x) => x.replace(/^[\s•\-–*·]+/, '').trim()).filter((x) => x && !have.has(norm(x).trim()));
      for (const x of list) rows.push(mk(x));
      pasteTa.value = ''; paste.classList.add('hidden'); openKey = null; render();
      toast(list.length ? `${list.length} añadidas` : 'Ninguna nueva', list.length ? 'ok' : 'error');
    } }, 'Añadir'),
    el('button', { class: 'btn sm', type: 'button', onclick: () => paste.classList.add('hidden') }, 'Cancelar')));
  const bar = el('div', { class: 'pres-ed-bar' },
    el('button', { class: 'btn sm primary', type: 'button', onclick: () => add() }, '＋ Añadir'),
    el('button', { class: 'btn sm', type: 'button', onclick: () => { paste.classList.toggle('hidden'); if (!paste.classList.contains('hidden')) pasteTa.focus(); } }, 'Pegar varias'),
    search);
  if (addNew || !rows.length) { const r = mk(); rows.push(r); openKey = r.key; }
  render();
  const r = await sheet('Presentaciones', [bar, paste, box,
    brands.length ? el('p', { class: 'muted small' }, 'Toca la flecha de una presentación para elegir sus marcas, su vía o su forma. El orden lo pone la ficha (por forma y dosis).')
      : el('p', { class: 'muted small' }, 'Para indicar de qué marca es cada presentación, añade antes los nombres comerciales (lápiz junto al nombre).')
  ], { onOpen: (b) => { if (addNew) setTimeout(() => b.querySelector('.pres-ed-row.open input')?.focus(), 60); } });
  if (r !== 'ok') return;
  const clean = rows.map((x) => ({ p: one(x.p), b: x.b.filter((b) => brands.includes(b)), g: x.g || '', f: x.f || '', orig: x.orig })).filter((x) => x.p);
  const [presentations] = mergeList([], clean.map((x) => x.p));
  const patch = { presentations, presBrands: clean.filter((x) => x.b.length).map(({ p, b }) => ({ p, b })),
    presInfo: clean.filter((x) => x.g || x.f).map(({ p, g, f }) => ({ p, g, f })) };
  // v1.46.0: si cambió el texto de una presentación, las pautas (y la dilución guardada) que apuntaban a ella la siguen
  const ren = new Map(clean.filter((x) => x.orig && x.orig !== x.p).map((x) => [x.orig, x.p]));
  if (ren.size) {
    const cur = store.drugs.get(id) || d;
    let ch = false;
    const regs = (cur.regimens || []).map((r) => {
      const np = ren.get(r.pres), pp = r.calc && ren.get(r.calc.presPref);
      if (!np && !pp) return r;
      ch = true;
      return { ...r, ...(np ? { pres: np } : {}), ...(pp ? { calc: { ...r.calc, presPref: pp } } : {}) };
    });
    if (ch) patch.regimens = regs;
    if (cur.infusion?.pres && ren.get(cur.infusion.pres)) patch.infusion = { ...cur.infusion, pres: ren.get(cur.infusion.pres) };
  }
  // v2.33.0: las fichas técnicas por presentación siguen a su presentación (borrada → se quita; renombrada → la sigue si
  // es la misma dosis y forma)
  const curFt = (store.drugs.get(id) || d).presFt;
  if (Array.isArray(curFt) && curFt.length) {
    const nf = syncPresFt(curFt, ren, presentations);
    if (nf.length !== curFt.length || nf.some((x, i) => x.p !== curFt[i].p)) patch.presFt = nf;
  }
  saveFields(id, patch);
}

/** v1.46.0: ampollas, viales, jeringas… (inyectables con cantidad y volumen) */
const INJ_RE = /\b(amp(olla)?s?|amp\.|vial(es)?|jeringas?|plumas?|bolsas?|carpule|iny|inyect\w*)\b/i;
const isInjectable = (p) => INJ_RE.test(norm(p)) && !/autoinyector/i.test(norm(p));
const AMT_UNITS = ['mg', 'mcg', 'g', 'UI', 'mEq', 'mmol'];
/** «Cantidad» y «Volumen» de una ampolla/vial con la equivalencia en directo; reescribe el texto («500 mg/10 ml amp») */
function amountFields(row, mainInp) {
  const x = presParse(row.p) || {};
  const amt = el('input', { type: 'text', inputmode: 'decimal', value: x.amount > 0 ? fmt(x.amount) : '', placeholder: 'p. ej. 500', maxlength: 9, autocomplete: 'off', 'aria-label': 'Cantidad de fármaco en el envase' });
  const unit = el('select', { 'aria-label': 'Unidad' }, ...AMT_UNITS.map((u) => el('option', { value: u }, showUnit(u))));
  unit.value = AMT_UNITS.includes(x.unit === 'ui' ? 'UI' : x.unit === 'meq' ? 'mEq' : x.unit) ? (x.unit === 'ui' ? 'UI' : x.unit === 'meq' ? 'mEq' : x.unit) : 'mg';
  const vol = el('input', { type: 'text', inputmode: 'decimal', value: x.ml > 0 ? fmt(x.ml) : '', placeholder: 'p. ej. 10', maxlength: 7, autocomplete: 'off', 'aria-label': 'Volumen del envase en mL' });
  const eq = el('div', { class: 'pres-eq small' });
  const show = () => {
    const y = presParse(row.p);
    const per = y?.liquid ? (/1 mL = (.+)$/.exec(y.text)?.[1] || (y.ml === 1 ? `${fmt(y.amount)} ${showUnit(y.unit)}` : '')) : ''; // v1.53.0: solo la concentración
    eq.textContent = y?.liquid && y.ml > 0 && y.container ? `Concentración: ${per}/mL` : y?.liquid ? `${per ? `${per}/mL · ` : ''}falta el volumen del envase` : 'Falta el volumen: escribe los mL para que la calculadora dé el volumen.';
    eq.classList.toggle('warn', !(y?.liquid && y.ml > 0));
  };
  const rebuild = () => {
    const a = parseNum(amt.value), v = parseNum(vol.value);
    if (!(a > 0)) { show(); return; }
    const cont = (row.p.match(/\b(amp(?:olla)?s?\.?|vial(?:es)?|jeringas?(?:\s+precargadas?)?|plumas?|bolsas?|carpule)\b/i) || [])[1] || 'amp';
    const rest = row.p
      .replace(/\d+(?:[.,]\d+)?\s*(?:mg|mcg|µg|μg|ug|g|UI|mEq|mmol|%)(?:\s*\/\s*\d*(?:[.,]\d+)?\s*m[lL])?\b/gi, ' ')
      .replace(/\d+(?:[.,]\d+)?\s*m[lL]\b/gi, ' ')
      .replace(/\b(amp(olla)?s?|vial(es)?|jeringas?(\s+precargadas?)?|plumas?|bolsas?|carpule)\b\.?/gi, ' ')
      .replace(/^[\s/·,;:-]+|[\s/·,;:-]+$/g, '').replace(/\s*[/·,]\s*(?=[/·,]|$)/g, '').replace(/\s+/g, ' ').trim();
    const u = unit.value;
    row.p = `${fmt(a)} ${u}${v > 0 ? `/${fmt(v)} ml` : ''} ${cont}${rest ? ` ${rest}` : ''}`;
    mainInp.value = row.p;
    show();
  };
  for (const i of [amt, vol]) { i.addEventListener('input', rebuild); i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); i.blur(); } }); }
  unit.addEventListener('change', rebuild);
  show();
  return el('div', { class: 'pres-amt' },
    el('label', {}, el('span', { class: 'muted small' }, 'Cantidad'), el('span', { class: 'pres-amt-in' }, amt, unit)),
    el('label', {}, el('span', { class: 'muted small' }, 'Volumen'), el('span', { class: 'pres-amt-in' }, vol, el('span', { class: 'small' }, 'mL'))),
    eq);
}

// ====================== Una pauta (indicación) ======================
/** Editor de una sola pauta. regIdx = posición; null = nueva. Vista previa en directo de la línea que se copia. */
// ====================== Una indicación (v1.42.0: formulario simple, igual en adulto y pediátrico) ======================
const FREQ_CHIPS = [6, 8, 12, 24];
const FREQ_MORE = [1, 2, 3, 4, 48];
const DUR_CHIPS = ['3 días', '5 días', '7 días', '10 días'];
const UNITS = ['mg', 'mcg', 'g', 'UI', 'mEq', 'mmol', 'ml', 'gotas', 'comp', 'cáps', 'sobres', 'sup', 'puls', 'inh', 'amp', 'aplic'];
const PERS = [['kg/día', 'por kg/día'], ['kg/dosis', 'por kg/dosis'], ['dosis fija', 'fija']];
const PERS_MORE = [['kg/h', 'por kg/h (perfusión)'], ['kg/min', 'por kg/min (perfusión)'], ['tramos', 'solo tramos de peso']];
const ROUTE_OF = { Oral: 'VO', Sublingual: 'SL', 'Intravenosa (IV)': 'IV', 'IV / IM': 'IV', 'IV / SC': 'IV', 'IV / IM / SC': 'IV', 'Intramuscular (IM)': 'IM', 'IM / SC': 'IM',
  'Subcutánea (SC)': 'SC', Inhalada: 'Inhalado', Nebulizada: 'Nebulizado', Intranasal: 'Intranasal', Tópica: 'Tópico', Rectal: 'Rectal', Oftálmica: 'Oftálmica', Ótica: 'Ótica',
  Vaginal: 'Vaginal', Transdérmica: 'Transdérmico' };
const n2 = (x) => { const v = parseNum(x); return v > 0 ? v : null; };
/** Estado del formulario a partir de una pauta (cálculo guardado, perKg, el texto si se entiende o los campos de la plantilla) */
function regForm(r) {
  const f = { ind: str(r.indication), pres: '', lo: '', hi: '', unit: 'mg', per: 'kg/día', freqs: [], freq: null, once: false, freqText: '', dur: '', maxDose: '', maxDay: '',
    route: str(r.route), brackets: [], lineAuto: r.lineAuto !== false, line: str(r.line), text: str(r.text), textManual: false, def: str(r.calcDef?.['0'] ?? ''), fromText: false };
  let c = normCalc(r.calc) || (hasPerKg(r) ? calcOf({ ...r, calc: null }) : null);
  if (!c && r.calcAuto !== false) { const t = calcFromReg(r); if (t?.calc) { c = t.calc; f.fromText = true; } }
  if (c) {
    Object.assign(f, { lo: c.per === 'tramos' ? '' : fmt(c.amount.lo), hi: c.amount.hi > c.amount.lo ? fmt(c.amount.hi) : '', unit: c.unit, per: c.per, freqs: [...c.freqs], freq: c.freq,
      once: !!c.once, freqText: c.freqText || '', dur: c.duration || '', maxDose: c.maxDose || '', maxDay: c.maxDay || '', route: c.route || f.route, pres: c.presPref || str(r.pres),
      brackets: (c.brackets || []).map((b) => ({ fromKg: b.fromKg ? fmt(b.fromKg) : '', toKg: b.toKg != null ? fmt(b.toKg) : '', dose: fmt(b.dose), unit: b.unit })) });
  } else {
    const m = /^(\d+(?:[.,]\d+)?)(?:\s*[-–]\s*(\d+(?:[.,]\d+)?))?\s*([a-záéíóúµ]+)\.?$/i.exec(one(r.dose));
    if (m && UNITS.includes(m[3].toLowerCase().replace('caps', 'cáps'))) Object.assign(f, { lo: m[1], hi: m[2] || '', unit: m[3].toLowerCase().replace('caps', 'cáps'), per: 'dosis fija' });
    const fh = freqHours(str(r.freq));
    if (fh.length) f.freqs = fh; else if (/dosis [uú]nica/i.test(str(r.freq))) f.once = true; else f.freqText = str(r.freq);
    Object.assign(f, { dur: str(r.duration), maxDose: str(r.max).replace(/^m[aá]x(\.|imo|ima)?\s*/i, ''), pres: str(r.pres) });
  }
  return f;
}
/** Pauta que sale del formulario: { calc | null, dose, freq… } */
function regBuild(f, d) {
  const route = one(f.route) || ROUTE_OF[f.pres ? presGroup(d, f.pres) : ''] || '';
  const tramos = f.per === 'tramos';
  const calcUnit = CALC_UNITS.includes(f.unit) || ['UI', 'mEq'].includes(f.unit);
  const freq = f.freqs.includes(f.freq) ? f.freq : f.freqs.length === 1 ? f.freqs[0] : null;
  let c = null;
  if ((tramos && f.brackets.length) || (n2(f.lo) && calcUnit)) {
    c = normCalc({ amount: { lo: tramos ? '' : f.lo, hi: f.hi }, unit: f.unit, per: tramos ? null : f.per, freqs: f.freqs, freq, once: f.once, freqText: f.freqText,
      duration: one(f.dur), maxDose: one(f.maxDose), maxDay: one(f.maxDay), route, presPref: f.pres,
      brackets: f.brackets.map((b) => ({ fromKg: b.fromKg || 0, toKg: b.toKg, dose: b.dose, unit: b.unit || f.unit })) });
  }
  const dose = n2(f.lo) ? `${one(f.lo)}${n2(f.hi) ? `-${one(f.hi)}` : ''} ${f.unit}` : '';
  const freqTxt = f.once ? 'dosis única' : f.freqs.length ? `cada ${f.freqs.map(fmt).join('-')} h` : one(f.freqText);
  const max = [one(f.maxDose) ? `máx ${one(f.maxDose)}/toma` : '', one(f.maxDay) ? `máx ${one(f.maxDay)}/día` : ''].filter(Boolean).join(', ');
  const text = c ? calcText(c) : [[dose, freqTxt].filter(Boolean).join(' '), one(f.dur), max].filter(Boolean).join(', ');
  return { c, route, dose, freqTxt, max, text };
}
/** opts.indication (v1.44.0): «＋ Vía o dosis» de una indicación = pauta nueva con ese título */
export async function editReg(id, regIdx = null, opts = {}) {
  const d = store.drugs.get(id);
  if (!d) return;
  const isNew = regIdx == null;
  const inInd = isNew && !!one(opts.indication);
  const r = isNew ? { id: api.regId(), indication: one(opts.indication), type: '', text: '', pres: '', route: '', lineAuto: true, line: '' } : clone(d.regimens[regIdx]);
  if (!r) return;
  const name = d.name || '';
  const f = regForm(r);
  // v2.48.0: ámbito de la pauta (adulto): Urgencias · AP · los dos
  const adultD = profOf(d) !== 'ped';
  f.scope = regScope(r) || (isNew ? ((() => { try { const v = localStorage.getItem('drfolio.regScope'); return v === 'urg' || v === 'ap' ? v : ''; } catch { return ''; } })()) : '');
  const scBox = el('div', { class: 'dc-chips rform-chips' });
  f.textManual = !!one(f.text) && one(f.text) !== regBuild(f, d).text;
  const tables = tablesOf(d).map((t) => ({ id: t.id, title: t.title, on: t.regId === r.id }));
  const preview = el('div', { class: 'line-preview', 'aria-live': 'polite' });
  const warn = el('p', { class: 'rform-warn small hidden' });
  f.note = str(r.note);
  const regObj = (b) => ({ ...r, indication: one(f.ind), note: one(f.note), pres: f.pres, route: b.route, type: '', text: f.textManual ? f.text : b.text, calc: b.c || undefined, calcAuto: b.c ? undefined : false,
    dose: b.c ? '' : b.dose, freq: b.c ? '' : b.freqTxt, duration: b.c ? '' : one(f.dur), max: b.c ? '' : b.max, lineAuto: f.lineAuto, line: f.line });
  const sync = () => {
    const b = regBuild(f, d);
    const ro = regObj(b);
    const line = !f.lineAuto ? one(f.line) : b.c ? calcPlainLine(name, ro) : (b.dose || f.textManual ? api.genLine(name, ro) : '');
    preview.replaceChildren(el('span', { class: 'lp-lbl' }, icon('copy'), f.lineAuto ? ' Se copiará:' : ' Se copiará (retocada a mano):'),
      line ? el('span', { class: 'lp-txt' }, line) : el('span', { class: 'lp-txt lp-empty' }, 'Escribe la dosis para ver lo que se copiará'));
    const msg = [f.textManual ? 'El texto de la dosis está escrito a mano (Más opciones): no cambia al tocar los campos.' : '',
      f.fromText ? 'Rellenado leyendo el texto de la dosis: revísalo antes de guardar.' : '',
      n2(f.lo) && !b.c && !['comp', 'cáps', 'sobres', 'sup', 'puls', 'inh', 'amp', 'aplic', 'gotas'].includes(f.unit) ? '' : ''].filter(Boolean).join(' ');
    warn.textContent = msg; warn.classList.toggle('hidden', !msg);
    autoRoute.textContent = one(f.route) ? '' : b.route ? `Automática: ${b.route}` : '';
  };
  const ph = (t) => `p. ej. ${t}`;
  const inp = (k, placeholder, attrs = {}) => { const i = el('input', { type: 'text', value: f[k], placeholder, autocomplete: 'off', maxlength: 80, ...attrs }); i.addEventListener('input', () => { f[k] = i.value; sync(); }); return i; };
  const num = (k, placeholder) => inp(k, placeholder, { inputmode: 'decimal', class: 'rf-num', maxlength: 10 });
  const row = (label, ...ctrl) => el('div', { class: 'rf rform-row' }, el('span', { class: 'rf-lbl' }, label), ...ctrl);
  // Presentación
  const presSel = el('select', { 'aria-label': 'Presentación' }, el('option', { value: '' }, '— sin presentación —'), ...(d.presentations || []).map((p) => el('option', { value: p }, p)));
  if (f.pres && !(d.presentations || []).includes(f.pres)) presSel.append(el('option', { value: f.pres }, f.pres));
  presSel.value = f.pres;
  presSel.addEventListener('change', () => { f.pres = presSel.value; sync(); });
  // Dosis
  const unitSel = el('select', { 'aria-label': 'Unidad' }, ...[...new Set([...UNITS, f.unit])].map((u) => el('option', { value: u }, u)));
  unitSel.value = f.unit;
  unitSel.addEventListener('change', () => { f.unit = unitSel.value; sync(); });
  const perSel = el('select', { 'aria-label': 'Por' }, ...PERS.map(([v, l]) => el('option', { value: v }, l)), el('optgroup', { label: 'Otras' }, ...PERS_MORE.map(([v, l]) => el('option', { value: v }, l))));
  perSel.value = f.per;
  perSel.addEventListener('change', () => { f.per = perSel.value; sync(); drawMore(); });
  // Posología
  const fqBox = el('div', { class: 'dc-chips rform-chips' });
  const drawFq = () => fqBox.replaceChildren(...FREQ_CHIPS.map((h) => chipBtn(`c/${h} h`, f.freqs.includes(h), () => togFq(h))),
    chipBtn('Dosis única', f.once, () => { f.once = !f.once; if (f.once) { f.freqs = []; f.freq = null; } drawFq(); sync(); }));
  const togFq = (h) => { f.once = false; f.freqs = f.freqs.includes(h) ? f.freqs.filter((x) => x !== h) : [...f.freqs, h].sort((a, b) => a - b); drawFq(); drawMore(); sync(); };
  const chipBtn = (label, on, onclick) => el('button', { type: 'button', class: `chip toggle big ${on ? 'on' : ''}`, 'aria-pressed': String(on), onclick }, label);
  // v1.45.0: Administración, como el Chuletario: Bolo (IV, IM, intranasal, SC, IO) o Perfusión (IV)
  const admBox = el('div', { class: 'dc-chips rform-chips rform-adm' });
  const ADM = [['Bolo IV', 'IV'], ['Bolo IM', 'IM'], ['Bolo IN', 'Intranasal'], ['Bolo SC', 'SC'], ['Bolo IO', 'IO'], ['Perfusión IV', 'Perfusión IV'], ['VO', 'VO']];
  const drawAdm = () => admBox.replaceChildren(...ADM.map(([l, v]) => chipBtn(l, one(f.route) === v, () => {
    f.route = one(f.route) === v ? '' : v;
    if (f.route === 'Perfusión IV' && (f.per === 'kg/día' || f.per === 'kg/dosis')) { f.per = 'kg/h'; perSel.value = f.per; }
    drawAdm(); drawMore(); sync();
  })));
  // Duración
  const durIn = inp('dur', ph('14 días'), { class: 'rf-dur', 'aria-label': 'Otra duración' });
  if (DUR_CHIPS.includes(one(f.dur))) durIn.value = ''; // la de un chip no se repite en el campo libre
  const durBox = el('div', { class: 'dc-chips rform-chips' });
  const drawDur = () => durBox.replaceChildren(...DUR_CHIPS.map((t) => chipBtn(t.replace(' días', ' d'), one(f.dur) === t, () => { f.dur = one(f.dur) === t ? '' : t; durIn.value = ''; drawDur(); sync(); })), durIn);
  durIn.addEventListener('input', drawDur);
  // Más opciones
  const autoRoute = el('span', { class: 'muted small' });
  const more = el('div', { class: 'rform-more' });
  const drawMore = () => {
    const bRow = (b, i) => {
      const x = (k, p, w) => { const e = el('input', { type: 'text', inputmode: k === 'unit' ? 'text' : 'decimal', value: b[k], placeholder: p, autocomplete: 'off', maxlength: 12, style: `width:${w}`, 'aria-label': p }); e.addEventListener('input', () => { b[k] = e.value.trim(); sync(); }); return e; };
      return el('div', { class: 'br-row' }, 'de', x('fromKg', '0', '56px'), 'a', x('toKg', '∞', '56px'), 'kg →', x('dose', 'dosis', '64px'), x('unit', f.unit, '60px'),
        el('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Quitar este tramo', onclick: () => { f.brackets.splice(i, 1); drawMore(); sync(); } }, icon('trash-2')));
    };
    const lineTa = el('textarea', { rows: 2, placeholder: ph('Amoxicilina 250 mg/5 ml: …') }); lineTa.value = f.line;
    lineTa.addEventListener('input', () => { f.line = lineTa.value; sync(); });
    const textTa = el('textarea', { rows: 2, placeholder: ph('0,6-1 mg IV cada 3-5 min') }); textTa.value = f.textManual ? f.text : '';
    textTa.addEventListener('input', () => { f.text = textTa.value; f.textManual = !!one(textTa.value); sync(); });
    more.replaceChildren(...[
      row('Tramos de peso', ...f.brackets.map(bRow), el('button', { class: 'btn sm', type: 'button', onclick: () => { const l = f.brackets[f.brackets.length - 1]; f.brackets.push({ fromKg: l?.toKg || '', toKg: '', dose: '', unit: f.unit }); drawMore(); sync(); } }, '＋ Tramo'),
        el('span', { class: 'muted small' }, 'Si el peso cae en un tramo, se usa su dosis.')),
      row('Otras frecuencias', el('div', { class: 'dc-chips' }, ...FREQ_MORE.map((h) => chipBtn(`c/${h} h`, f.freqs.includes(h), () => togFq(h)))),
        f.freqs.length > 1 ? el('div', { class: 'dc-chips' }, el('span', { class: 'muted small' }, 'Habitual:'), ...f.freqs.map((h) => chipBtn(`c/${h} h`, f.freq === h, () => { f.freq = f.freq === h ? null : h; drawMore(); sync(); }))) : null,
        f.freqs.length || f.once ? null : inp('freqText', ph('cada 20 min, 3 tandas'))),
      row('Vía', (() => { const i = inp('route', ph('VO'), { list: 'drug-route-dl', maxlength: 30 }); i.addEventListener('input', drawAdm); return i; })(), autoRoute),
      row('Línea para copiar retocada a mano', el('label', { class: 'chk' }, el('input', { type: 'checkbox', checked: !f.lineAuto || null, onchange: (e) => { f.lineAuto = !e.target.checked; if (!f.lineAuto && !one(f.line)) { f.line = preview.querySelector('.lp-txt:not(.lp-empty)')?.textContent || ''; } drawMore(); sync(); } }), ' Escribirla yo'),
        f.lineAuto ? null : lineTa),
      row('Texto de la dosis escrito a mano', textTa, el('span', { class: 'muted small' }, 'Vacío = se genera de los campos.')),
      tables.length ? row('Tablas por peso de esta indicación', ...tables.map((t) => el('label', { class: 'chk' }, el('input', { type: 'checkbox', checked: t.on || null, onchange: (e) => { t.on = e.target.checked; } }), ` ${t.title}`))) : null,
      f.per === 'dosis fija' || f.per === 'tramos' ? null : row('Dosis predeterminada (la que usa la calculadora)', el('div', { class: 'ped-row' }, num('def', ph('85')), el('span', { class: 'muted' }, `${f.unit}/${f.per}`)))].filter(Boolean));
  };
  const drawSc = () => scBox.replaceChildren(...[['urg', 'Urgencias'], ['ap', 'Atención Primaria'], ['', 'Los dos']].map(([k, l]) => chipBtn(l, f.scope === k, () => { f.scope = k; drawSc(); })));
  drawSc();
  drawFq(); drawDur(); drawAdm(); drawMore();
  sync();
  // v1.44.0: las indicaciones que ya tiene la ficha, para elegir una y que la pauta vaya dentro
  const indList = el('datalist', { id: 'reg-ind-dl' }, ...indGroups(d.regimens || []).map((g) => g.title).filter(Boolean).map((t) => el('option', { value: t })));
  const res = await sheet(inInd ? `Nueva vía o dosis · ${one(opts.indication)}` : isNew ? 'Nueva indicación' : 'Editar indicación', [
    el('div', { class: 'line-box' }, preview, warn),
    el('div', { class: 'rform' },
      row('Indicación', inp('ind', ph('OMA'), { maxlength: 200, list: 'reg-ind-dl' }), indList,
        inInd ? el('span', { class: 'muted small' }, 'Otra vía o dosis dentro de esta indicación.') : null),
      row('Detalle (opcional)', inp('note', ph('< 2 años · sin vía · fuera de ficha'), { maxlength: 160 })),
      adultD ? row('Ámbito', scBox) : null,
      row('Administración', admBox),
      row('Presentación', presSel),
      row('Dosis', el('div', { class: 'rform-dose' }, num('lo', ph('80')), el('span', { class: 'muted' }, '–'), num('hi', ph('90')), unitSel, perSel)),
      row('Posología', fqBox),
      row('Duración', durBox),
      row('Máximo (opcional)', el('div', { class: 'rform-dose' }, inp('maxDose', ph('1 g por toma')), inp('maxDay', ph('3 g al día')))),
      el('details', { class: 'reg-more rform-moresec', open: (f.brackets.length || !f.lineAuto || f.textManual || one(f.def)) ? true : null }, el('summary', {}, 'Más opciones'), more))
  ], {
    autofocus: isNew ? undefined : false,
    saveLabel: isNew ? 'Añadir' : 'Guardar',
    danger: isNew ? null : { label: 'Eliminar', onClick: async () => confirm('Eliminar indicación', `¿Eliminar «${d.regimens[regIdx].indication || 'esta pauta'}»? Podrás deshacerlo.`, { okLabel: 'Eliminar', danger: true }) },
    onSave: () => { const b = regBuild(f, d); if (!one(f.ind) && !b.dose && !b.c && !f.textManual) { toast('Escribe al menos la indicación o la dosis', 'error'); return false; } return true; }
  });
  const cur = store.drugs.get(id);
  if (!cur) return;
  const regs = clone(cur.regimens || []);
  if (res === 'del') {
    const i = regs.findIndex((x) => x.id === r.id);
    if (i < 0) return;
    regs.splice(i, 1);
    saveFields(id, { regimens: regs, ...((cur.resources || []).length ? { resources: fixRegIds(cur.resources, regs) } : {}) }, 'Indicación eliminada');
    return;
  }
  if (res !== 'ok') return;
  const b = regBuild(f, d);
  const out = { ...regObj(b), text: f.textManual ? one(f.text) : b.text, line: f.lineAuto ? '' : one(f.line), type: (one(f.route) === one(r.route) && r.type) || TYPE_OF_ROUTE[b.route] || r.type || '' };
  delete out.perKg; delete out.perKgUnit;
  if (b.c) delete out.calcAuto; else { delete out.calc; out.calcAuto = false; }
  for (const k of ['dose', 'freq', 'duration', 'max', 'note']) if (!out[k]) delete out[k];
  if (adultD && f.scope) out.scope = f.scope; else delete out.scope;
  const dv = n2(f.def);
  if (b.c && dv && b.c.per !== 'dosis fija' && b.c.per !== 'tramos') out.calcDef = { 0: dv }; else delete out.calcDef;
  const i = regs.findIndex((x) => x.id === r.id);
  if (i >= 0) regs[i] = out;
  else {
    // v1.44.0: la pauta nueva va al final de su indicación (si ya existe), no al final de la ficha
    const k = indKey(out.indication);
    let at = -1;
    regs.forEach((x, j) => { if (k && indKey(x.indication) === k) at = j; });
    if (at >= 0) regs.splice(at + 1, 0, out); else regs.push(out);
  }
  const patch = { regimens: regs };
  if (tables.some((t) => t.on !== (tablesOf(cur).find((x) => x.id === t.id)?.regId === r.id))) {
    patch.tables = (cur.tables || []).map((t) => { const x = tables.find((y) => y.id === t.id); if (!x) return t; const n = { ...t }; if (x.on) n.regId = r.id; else if (n.regId === r.id) delete n.regId; return n; });
  }
  saveFields(id, patch, isNew ? 'Indicación añadida ✓' : 'Guardado ✓');
}
const TYPE_OF_ROUTE = { VO: 'VO', IV: 'IV', IM: 'IM', SC: 'SC', SL: 'SL', Intranasal: 'Intranasal', Nebulizado: 'Nebulizado', Inhalado: 'Inhalado', Rectal: 'Rectal', Tópico: 'Tópico', Transdérmico: 'Transdérmico', 'IM/IV': 'IM', 'IV/IM': 'IV', IO: 'IO', 'Perfusión IV': 'Perfusión', Perfusión: 'Perfusión' };

/** Lápiz de la sección Indicaciones (v1.44.0): agrupado por indicación como la ficha. Renombrar una indicación cambia
 *  todas sus pautas; flechas para ordenar indicaciones y, dentro, sus vías/dosis; «＋ Vía o dosis» y «＋ Indicación». */
export async function editRegs(id) {
  const d = store.drugs.get(id);
  if (!d) return;
  const groups = indGroups(clone(d.regimens || [])).map((g) => ({ title: g.title, orig: g.title, items: g.items }));
  const box = el('div', { class: 'regs-order' });
  let openIdx = null;
  const submit = (e) => e.currentTarget.closest('.modal').querySelector('.modal-foot .btn.primary').click();
  const ib = (ic, label, onclick) => el('button', { class: 'icon-btn', type: 'button', title: label, 'aria-label': label, onclick }, icon(ic));
  const swap = (a, i, j) => { [a[i], a[j]] = [a[j], a[i]]; render(); };
  const render = () => box.replaceChildren(...(groups.length ? groups.map((g, gi) => {
    const name = el('input', { type: 'text', value: g.title, placeholder: 'Indicación', maxlength: 200, 'aria-label': 'Nombre de la indicación' });
    name.addEventListener('input', () => { g.title = name.value; });
    return el('div', { class: 'ro-group' },
      el('div', { class: 'ro-ghead' }, name,
        gi > 0 ? ib('arrow-up', 'Subir la indicación', () => swap(groups, gi, gi - 1)) : null,
        gi < groups.length - 1 ? ib('arrow-down', 'Bajar la indicación', () => swap(groups, gi, gi + 1)) : null),
      ...g.items.map((r, i) => el('div', { class: `ro-row reg t-${typeSlug(r.type || '')}` },
        el('div', { class: 'ro-txt' }, el('b', {}, [r.type || r.route || 'Pauta', str(r.note).trim()].filter(Boolean).join(' · ')), el('span', { class: 'muted small' }, ` ${str(r.text || r.dose).slice(0, 70)}`)),
        i > 0 ? ib('arrow-up', 'Subir', () => swap(g.items, i, i - 1)) : null,
        i < g.items.length - 1 ? ib('arrow-down', 'Bajar', () => swap(g.items, i, i + 1)) : null,
        ib('pencil', 'Editar esta vía o dosis', (e) => { openIdx = r.id; submit(e); }),
        ib('trash-2', 'Quitar esta vía o dosis', () => { g.items.splice(i, 1); if (!g.items.length) groups.splice(gi, 1); render(); }))),
      el('button', { class: 'btn sm ro-add', type: 'button', onclick: (e) => { openIdx = `__add:${gi}`; submit(e); } }, '＋ Vía o dosis'));
  }) : [el('p', { class: 'muted small' }, 'Sin indicaciones.')]));
  render();
  const res = await sheet('Indicaciones', [el('p', { class: 'muted small' }, 'Cambia el nombre de una indicación (se cambia en todas sus vías y dosis), ordénalas con las flechas o toca el lápiz para editar una.'), box,
    el('button', { class: 'btn sm', type: 'button', onclick: (e) => { openIdx = '__new'; submit(e); } }, '＋ Indicación')]);
  if (res !== 'ok') return;
  const cur = store.drugs.get(id);
  const regs = groups.flatMap((g) => g.items.map((r) => renamed(r, one(g.title) || g.orig)));
  const changed = JSON.stringify(regs) !== JSON.stringify(cur.regimens || []);
  if (changed) saveFields(id, { regimens: regs, ...((cur.resources || []).length ? { resources: fixRegIds(cur.resources, regs) } : {}) });
  const after = changed ? regs : (cur.regimens || []);
  if (openIdx === '__new') editReg(id, null);
  else if (openIdx?.startsWith('__add:')) { const g = groups[Number(openIdx.slice(6))]; if (g) editReg(id, null, { indication: one(g.title) || g.orig }); }
  else if (openIdx) { const k = after.findIndex((x) => x.id === openIdx); if (k >= 0) setTimeout(() => editReg(id, k), changed ? 50 : 0); }
}
/** Pauta con otro título (guarda el de antes en `indOrig` para que importar otra vez no la repita) */
function renamed(r, title) {
  if (one(r.indication) === title) return r;
  const out = { ...r, indication: title };
  if (!r.indOrig && one(r.indication)) out.indOrig = r.indication;
  return out;
}
/** v1.44.0: lápiz del título de una indicación en la ficha: renombrarla (todas sus vías y dosis a la vez) */
export async function renameInd(id, regId) {
  const d = store.drugs.get(id);
  const r0 = d && (d.regimens || []).find((x) => x.id === regId);
  if (!r0) return;
  const k = indKey(r0.indication);
  const items = (d.regimens || []).filter((x) => indKey(x.indication) === k);
  const inp = el('input', { type: 'text', value: str(r0.indication), maxlength: 200, 'aria-label': 'Nombre de la indicación' });
  const others = indGroups(d.regimens || []).filter((g) => g.key !== k).map((g) => g.title);
  const res = await sheet('Renombrar indicación', [
    el('label', { class: 'rf' }, 'Nombre', inp),
    el('p', { class: 'muted small' }, `Se cambia en ${items.length === 1 ? 'su vía o dosis' : `sus ${items.length} vías o dosis`}: ${items.map((x) => x.type || x.route || 'pauta').join(' · ')}.`),
    others.length ? el('p', { class: 'muted small' }, 'Si le pones el nombre de otra indicación de la ficha, se juntan.') : null
  ], { onSave: () => { if (!one(inp.value)) { toast('Escribe el nombre', 'error'); return false; } return true; } });
  if (res !== 'ok') return;
  const cur = store.drugs.get(id);
  if (!cur) return;
  const title = one(inp.value);
  if (title === one(r0.indication)) return;
  let regs = (cur.regimens || []).map((x) => (indKey(x.indication) === k ? renamed(x, title) : x));
  // si se junta con otra, sus pautas quedan seguidas (en el sitio de la primera)
  const nk = indKey(title);
  const at = regs.findIndex((x) => indKey(x.indication) === nk);
  const mine = regs.filter((x) => indKey(x.indication) === nk);
  regs = regs.filter((x) => indKey(x.indication) !== nk);
  regs.splice(at, 0, ...mine);
  saveFields(id, { regimens: regs }, `Indicación renombrada: ${title} ✓`);
}

// ====================== Listas: observaciones, contraindicaciones, sueros y compatibilidad ======================
const LIST_TITLES = { observations: 'Observaciones', contraindications: 'Contraindicaciones' };
export async function editList(id, k) {
  const d = store.drugs.get(id);
  if (!d) return;
  if (k === 'compat') return editCompat(id);
  if (k === 'obs') { // v1.36.0: observaciones y contraindicaciones, en la misma hoja
    const mk = (f, ph) => { const t = el('textarea', { rows: 5, placeholder: ph }); t.value = (d[f] || []).join('\n'); return t; };
    const o = mk('observations', 'Una por línea'), c = mk('contraindications', 'Una por línea');
    if (await sheet('Observaciones y contraindicaciones', [el('label', { class: 'rf' }, 'Observaciones (una por línea)', o), el('label', { class: 'rf' }, 'Contraindicaciones (una por línea)', c)]) !== 'ok') return;
    saveFields(id, { observations: lines(o.value), contraindications: lines(c.value) });
    return;
  }
  const ta = el('textarea', { rows: 8, placeholder: 'Una por línea' });
  ta.value = (d[k] || []).join('\n');
  if (await sheet(LIST_TITLES[k], [el('label', { class: 'rf' }, el('span', { class: 'muted small' }, 'Una por línea'), ta)]) !== 'ok') return;
  saveFields(id, { [k]: lines(ta.value) });
}
async function editCompat(id) {
  const d = store.drugs.get(id);
  const fl = el('input', { type: 'text', list: 'drug-fluid-dl', placeholder: 'SSF, SG5 %… (separados por comas)', autocomplete: 'off' });
  fl.value = (d.fluids || []).join(', ');
  const quick = el('div', { class: 'chips' }, ...FLUIDS.map((f) => el('button', { type: 'button', class: 'chip', onclick: () => {
    const [next, n] = mergeList(csv(fl.value), [f]); if (n) fl.value = next.join(', ');
  } }, `＋ ${f}`)));
  const ta = el('textarea', { rows: 5, placeholder: 'Fármacos compatibles en Y (uno por línea)' });
  ta.value = (d.compat || []).join('\n');
  if (await sheet('Sueros y compatibilidad', [el('label', { class: 'rf' }, 'Sueros compatibles', fl), quick, el('label', { class: 'rf' }, 'Compatibilidad en Y (uno por línea)', ta)]) !== 'ok') return;
  saveFields(id, { fluids: mergeList([], csv(fl.value))[0], compat: lines(ta.value) });
}

// ====================== Enlaces y bibliografía ======================
export async function editRes(id) {
  const d = store.drugs.get(id);
  if (!d) return;
  const before = clone(d.resources || []);
  const state = { list: clone(d.resources || []), regs: () => d.regimens || [], owner: { drugId: id }, added: [] };
  const r = await sheet('Enlaces y bibliografía', [el('p', { class: 'muted small' }, 'Las calculadoras salen también como botones arriba de la ficha.'), api.resEditor(state)]);
  if (r !== 'ok') { api.ctx.dropFiles(state.added); return; }
  const list = api.cleanResList(state.list, d.regimens || []);
  const keep = new Set(resFileIds(list));
  saveFields(id, { resources: list }, 'Guardado ✓', { dropLater: [...resFileIds(before), ...state.added].filter((x) => !keep.has(x)) });
}

export const sameText = (a, b) => norm(a).trim() === norm(b).trim();
export { lineOf };

// ====================== Tablas por peso (v1.33.0) ======================
/** Lápiz de «Tablas por peso»: título, orden, quitar y «＋ Añadir imagen» (foto o captura de la tabla) */
export async function editTables(id) {
  const d = store.drugs.get(id);
  if (!d) return;
  const before = tablesOf(d);
  const list = clone(before);
  const added = [];
  const box = el('div', { class: 'tables-edit' });
  const fileIn = el('input', { type: 'file', accept: 'image/*', hidden: true });
  const render = () => box.replaceChildren(...(list.length ? list.map((t, i) => {
    const img = el('img', { alt: '' });
    fileUrl(t.fileId).then((u) => { img.src = u; }, () => {});
    const title = el('input', { type: 'text', value: t.title || '', maxlength: 150, placeholder: 'Título (p. ej. Tabla por peso · suspensión 100 mg/5 ml)', 'aria-label': 'Título' });
    title.addEventListener('input', () => { t.title = title.value; });
    // v1.36.0: tabla de una indicación concreta (sale junto a esa pauta y en la calculadora al elegirla)
    const regs = d.regimens || [];
    const sel = regs.length ? el('select', { 'aria-label': 'Indicación de la tabla' }, el('option', { value: '' }, 'Todas las indicaciones'),
      ...regs.map((r, k) => el('option', { value: r.id }, r.indication || `Indicación ${k + 1}`))) : null;
    if (sel) { sel.value = regs.some((r) => r.id === t.regId) ? t.regId : ''; sel.addEventListener('change', () => { if (sel.value) t.regId = sel.value; else delete t.regId; }); }
    const mv = (dir) => { [list[i], list[i + dir]] = [list[i + dir], list[i]]; render(); };
    return el('div', { class: 'te-row' }, el('div', { class: 'te-thumb' }, img), el('div', { class: 'te-main' }, title, sel,
      el('div', { class: 'te-btns' },
        i > 0 ? el('button', { class: 'icon-btn', type: 'button', title: 'Subir', 'aria-label': 'Subir', onclick: () => mv(-1) }, icon('arrow-up')) : null,
        i < list.length - 1 ? el('button', { class: 'icon-btn', type: 'button', title: 'Bajar', 'aria-label': 'Bajar', onclick: () => mv(1) }, icon('arrow-down')) : null,
        el('button', { class: 'icon-btn', type: 'button', title: 'Quitar', 'aria-label': 'Quitar esta tabla', onclick: () => { list.splice(i, 1); render(); } }, icon('trash-2')))));
  }) : [el('p', { class: 'muted small' }, 'Añade una foto o captura de la tabla de dosis por peso. Se ve en la ficha y se amplía al tocarla.')]));
  fileIn.addEventListener('change', async () => {
    const f = fileIn.files[0];
    fileIn.value = '';
    if (!f) return;
    try {
      toast('Subiendo imagen…');
      const blob = f.size > 4 * 1024 * 1024 ? await compressImage(f) : f; // las tablas necesitan nitidez: solo se reduce si es muy grande
      const fileId = await saveFile(blob, { drugId: id, name: f.name, kind: 'image' });
      added.push(fileId);
      list.push({ id: `t${api.regId()}`, fileId, title: f.name.replace(/\.[a-z0-9]+$/i, ''), key: `u-${fileId}` });
      render();
    } catch (e) { toast(e.message, 'error', 5000); }
  });
  render();
  const r = await sheet('Imágenes (tablas por peso, algoritmos, fotos…)', [box, fileIn, el('button', { class: 'btn sm', type: 'button', onclick: () => fileIn.click() }, '＋ Añadir imagen')]);
  if (r !== 'ok') { api.ctx.dropFiles(added); return; }
  const ids = new Set((store.drugs.get(id)?.regimens || []).map((r) => r.id));
  const out = list.map((t) => { const x = { ...t, title: one(t.title) }; if (!ids.has(x.regId)) delete x.regId; return x; });
  const keep = new Set(out.map((t) => t.fileId));
  saveFields(id, { tables: out }, 'Guardado ✓', { dropLater: [...before.map((t) => t.fileId), ...added].filter((x) => !keep.has(x)) });
}
