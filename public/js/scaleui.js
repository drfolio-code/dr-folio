// Escalas clínicas (v1.59.0): lista con buscador y favoritas, escala con botones grandes, resultado en directo y Copiar.
// Los datos y el cálculo están en scales.js. Las respuestas NO se guardan: viven solo en memoria mientras la escala
// está abierta y se borran al abrir otra, al salir de Escalas o al volver a Inicio (clearScales).
// Favoritas: settings/scales { fav: [ids], updatedAt } (comunes a todos los dispositivos; no son datos de pacientes).
import { store, put } from './store.js';
import { el, $, norm } from './util.js';
import { icon } from './icons.js';
import { toast } from './ui.js';
import { SCALES, AREAS, scaleById, evaluate, copyText, maxScore, searchScales, searchExternal, visibleItems, fmtN, numValue, numRange } from './scales.js';
import { BUILDS, PED_TYPES, estimateWeight } from './drugped.js';

const W0 = () => ({ mode: 'height', cm: '', build: 'normal', years: '', months: '', type: null });
const V = { q: '', filter: 'all', openId: null, sel: {}, w: W0(), built: false };
let ctx = { open: () => {}, close: () => {}, copy: async () => {}, useWeight: () => {} };

/** ctx: { open(id) — navega a #/escalas/ID, close() — vuelve a la lista, copy(texto, botón), useWeight(kg, origen) — al Vademécum } */
export function initScales(c) { ctx = { ...ctx, ...c }; }

// ---------- Favoritas ----------
const LS = 'drfolio.scaleFav';
function favs() {
  const s = store.settings?.get('scales');
  if (Array.isArray(s?.fav)) return s.fav;
  try { return JSON.parse(localStorage.getItem(LS) || '[]'); } catch { return []; }
}
const isFav = (id) => favs().includes(id);
function toggleFav(id) {
  const cur = favs();
  const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
  try { localStorage.setItem(LS, JSON.stringify(next)); } catch { /* nada */ }
  if (store.uid) put('settings', 'scales', { fav: next, updatedAt: Date.now() });
  else store.settings?.set('scales', { fav: next });
  renderScales();
}
/** Llamar cuando cambian los ajustes comunes (favoritas desde otro dispositivo) */
export function scalesSettingsChanged() { if (V.built && document.getElementById('app')?.dataset.section === 'scales') renderList(); }

/** Olvida las respuestas, la búsqueda y la escala abierta (al salir o al volver a Inicio) */
export function clearScales() {
  V.sel = {}; V.w = W0(); V.openId = null; V.q = ''; V.filter = 'all';
  const i = document.getElementById('sc-search');
  if (i) i.value = '';
}

/** Se muestra la sección (id = escala abierta o null = lista) */
export function scalesShown(id) {
  build();
  const sc = id ? scaleById(id) : null;
  if ((sc?.id || null) !== V.openId) { V.sel = {}; V.w = W0(); V.openId = sc?.id || null; $('#sc-scroll').scrollTop = 0; }
  renderScales();
}

// ---------- Tarjeta para Buscar ----------
export function scaleCard(sc, { onOpen }) {
  return el('div', { class: 'note-card scale-card', role: 'button', tabindex: '0', onclick: () => onOpen(sc.id), onkeydown: (e) => { if (e.key === 'Enter') onOpen(sc.id); } },
    el('div', { class: 't' }, isFav(sc.id) ? icon('star', 'fav-mark') : null, el('span', {}, sc.name)),
    el('div', { class: 's' }, sc.desc),
    el('div', { class: 'm' }, icon('gauge'), el('span', {}, `Escalas · ${sc.full}`)));
}
export const scaleSearch = (words) => searchScales(words);

// ---------- Estructura ----------
function build() {
  if (V.built) return;
  V.built = true;
  const box = $('#scales');
  const search = el('input', {
    type: 'search', id: 'sc-search', placeholder: 'Busca una escala', autocomplete: 'off', enterkeyhint: 'search', 'aria-label': 'Buscar escala',
    oninput: (e) => { V.q = e.target.value; renderList(); },
    onkeydown: (e) => { if (e.key === 'Enter') { const f = listed()[0]; if (f) { e.target.blur(); ctx.open(f.id); } } }
  });
  box.replaceChildren(
    el('div', { class: 'home-head sc-head' },
      el('button', { class: 'icon-btn sc-back', type: 'button', id: 'sc-back', 'aria-label': 'Volver a la lista', title: 'Volver a la lista', onclick: () => ctx.close() }, icon('arrow-left')),
      el('h2', { id: 'sc-title' }),
      el('span', { class: 'spacer' }),
      el('button', { class: 'icon-btn sc-fav', type: 'button', id: 'sc-fav', onclick: () => V.openId && toggleFav(V.openId) }, icon('star'))),
    el('div', { class: 'sc-body' },
      el('div', { class: 'sc-listpane' },
        el('div', { class: 'sc-searchbar' }, search, el('div', { class: 'find-filters sc-filters', id: 'sc-filters', role: 'tablist', 'aria-label': 'Filtrar escalas' })),
        el('div', { class: 'sc-list', id: 'sc-list' })),
      el('div', { class: 'sc-detail' },
        el('div', { class: 'sc-scroll', id: 'sc-scroll' }, el('div', { class: 'sc-inner', id: 'sc-inner' })),
        el('div', { class: 'sc-result', id: 'sc-result', 'aria-live': 'polite' }))));
}

function listed() {
  const words = norm(V.q.trim()).split(/\s+/).filter(Boolean);
  let list = searchScales(words);
  if (V.filter === 'fav') list = list.filter((s) => isFav(s.id));
  else if (V.filter !== 'all') list = list.filter((s) => s.areas.includes(V.filter));
  if (!words.length) {
    const f = favs();
    list.sort((a, b) => (f.includes(b.id) - f.includes(a.id)) || a.name.localeCompare(b.name, 'es'));
  }
  return list;
}

export function renderScales() {
  if (!V.built) return;
  const sc = scaleById(V.openId);
  $('#scales').classList.toggle('open', !!sc);
  $('#sc-title').replaceChildren(icon('gauge'), el('span', {}, sc ? sc.name : 'Escalas'));
  $('#sc-title').classList.toggle('in-detail', !!sc);
  const fb = $('#sc-fav');
  fb.classList.toggle('hidden', !sc);
  if (sc) {
    const on = isFav(sc.id);
    fb.classList.toggle('on', on);
    fb.title = on ? 'Quitar de favoritas' : 'Añadir a favoritas';
    fb.setAttribute('aria-label', fb.title);
    fb.setAttribute('aria-pressed', String(on));
  }
  renderList();
  renderDetail();
}

function renderList() {
  const fav = favs();
  const chip = (id, label) => el('button', {
    class: `find-chip ${V.filter === id ? 'on' : ''}`, type: 'button', role: 'tab', 'aria-selected': String(V.filter === id),
    onclick: () => { V.filter = id; renderList(); }
  }, label);
  $('#sc-filters').replaceChildren(chip('all', 'Todas'), chip('fav', [icon('star'), ' Favoritas']), ...AREAS.map((a) => chip(a.id, a.name)));
  const list = listed();
  const rows = list.map((sc) => {
    const on = fav.includes(sc.id);
    return el('div', { class: `sc-row ${sc.id === V.openId ? 'active' : ''}` },
      el('button', { class: 'sc-row-main', type: 'button', onclick: () => ctx.open(sc.id) },
        el('span', { class: 'n' }, sc.name), el('span', { class: 'd' }, sc.desc)),
      el('button', {
        class: `icon-btn sc-row-star ${on ? 'on' : ''}`, type: 'button', title: on ? 'Quitar de favoritas' : 'Añadir a favoritas',
        'aria-label': `${on ? 'Quitar de' : 'Añadir a'} favoritas: ${sc.name}`, 'aria-pressed': String(on), onclick: () => toggleFav(sc.id)
      }, icon('star')));
  });
  const words = norm(V.q.trim()).split(/\s+/).filter(Boolean);
  const ext = V.filter === 'all' ? (words.length ? searchExternal(words) : []) : [];
  const extBox = ext.length ? [el('div', { class: 'sc-ext' }, el('div', { class: 'sc-h2' }, 'Con derechos de autor (solo enlace)'),
    ...ext.map((x) => el('a', { class: 'sc-ext-a', href: x.url, target: '_blank', rel: 'noopener noreferrer' }, icon('external-link'), el('span', {}, x.name))))] : [];
  $('#sc-list').replaceChildren(...(rows.length || ext.length ? [...rows, ...extBox] : [el('div', { class: 'list-empty' },
    V.filter === 'fav' && !V.q ? 'Aún no tienes favoritas: toca ☆ junto a una escala.' : `Sin resultados para «${V.q.trim()}».`)]));
}

// ---------- Escala abierta ----------
const ptsTxt = (p) => (p > 0 ? `+${fmtN(p)}` : fmtN(p));

function renderDetail() {
  const sc = scaleById(V.openId);
  const inner = $('#sc-inner');
  const res = $('#sc-result');
  if (!sc) {
    inner.replaceChildren(el('div', { class: 'sc-empty' }, el('p', { class: 'big' }, icon('gauge')),
      el('p', {}, 'Elige una escala de la lista.'), el('p', { class: 'small muted' }, 'Las respuestas no se guardan: se borran al salir.')));
    res.replaceChildren(); res.className = 'sc-result hidden';
    return;
  }
  if (sc.tool === 'weight') { renderWeightTool(sc); return; }
  const r = evaluate(sc, V.sel);
  const items = visibleItems(sc, r.sel);
  const blocks = [];
  blocks.push(el('div', { class: 'sc-top' }, el('h3', {}, sc.full), el('p', { class: 'muted' }, sc.desc),
    sc.updated ? el('p', { class: 'sc-upd' }, icon('calendar-check'), ` Actualizada: ${sc.updated}`) : null));
  for (const it of items) {
    if (it.head) blocks.push(el('div', { class: 'sc-h2' }, it.head));
    blocks.push(it.kind === 'check' ? checkItem(sc, it) : it.kind === 'num' ? numItem(sc, it, r) : choiceItem(sc, it, r));
  }
  if (sc.fillZero && r.missing.length && r.missing.length < items.length) {
    blocks.push(el('button', {
      class: 'btn sm sc-fill', type: 'button',
      onclick: () => { for (const it of r.missing) { const i = it.opts.findIndex((o) => o.p === 0); if (i >= 0) V.sel[it.id] = i; } renderDetail(); }
    }, `Lo que falta (${r.missing.length}) = normal (0)`));
  }
  // Interpretación completa (se repinta sola al escribir números: liveUpdate)
  blocks.push(el('div', { id: 'sc-live' }, ...interpBlock(r)));
  // Interpretación de todos los tramos (referencia)
  const cuts = sc.bands?.length ? sc.bands : sc.cuts;
  if (cuts?.length) {
    blocks.push(el('details', { class: 'sc-bands' }, el('summary', {}, 'Puntos de corte'),
      el('ul', {}, ...cuts.map((b) => el('li', { class: `lv-${b.level}` }, el('b', {}, b.label), b.text ? ` — ${b.text}` : '')))));
  }
  if (sc.notes?.length) blocks.push(el('div', { class: 'sc-notes' }, el('div', { class: 'sc-h2' }, 'A tener en cuenta'), el('ul', {}, ...sc.notes.map((x) => el('li', {}, x)))));
  const rel = (sc.links || []).map(scaleById).filter(Boolean);
  if (rel.length) {
    blocks.push(el('div', { class: 'sc-links' }, el('div', { class: 'sc-h2' }, 'Ver también'),
      el('div', { class: 'sc-link-row' }, ...rel.map((x) => el('button', { class: 'btn sm sc-link', type: 'button', onclick: () => ctx.open(x.id) }, icon('gauge'), el('span', {}, x.name))))));
  }
  blocks.push(el('div', { class: 'sc-source' }, el('div', { class: 'sc-h2' }, 'Fuente'),
    ...sc.source.map((s) => el('p', {}, s.text, ' ', el('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer' }, icon('external-link'), ' Ver')))));
  blocks.push(el('p', { class: 'sc-priv muted small' }, icon('lock'), ' No se guarda nada: las respuestas se borran al salir de la escala.'));
  inner.replaceChildren(...blocks);
  renderResult(sc, r);
}

function interpBlock(r) {
  if (!r.done) return [];
  return [el('div', { class: `sc-interp lv-${r.level}` },
    el('div', { class: 'sc-interp-l' }, r.label),
    r.text ? el('p', {}, r.text) : null,
    ...r.extra.map((x) => el('p', { class: 'sc-extra' }, x)))];
}

/** Al escribir un número: repinta el resultado, la interpretación y el aviso del campo sin perder el foco */
function liveUpdate(sc, it) {
  const r = evaluate(sc, V.sel);
  $('#sc-live')?.replaceChildren(...interpBlock(r));
  const box = document.querySelector(`#sc-inner [data-it="${CSS.escape(it.id)}"]`);
  if (box) {
    const x = numValue(it, V.sel);
    box.classList.toggle('done', x.val != null);
    box.classList.toggle('bad', x.bad);
    const msg = box.querySelector('.sc-nerr');
    if (msg) msg.textContent = x.bad ? `Fuera de rango o no válido: ${numRange(it, V.sel)}` : '';
  }
  renderResult(sc, r);
}

function numItem(sc, it, r) {
  const x = numValue(it, r.sel);
  const input = el('input', {
    type: 'text', inputmode: 'decimal', autocomplete: 'off', enterkeyhint: 'next', placeholder: '—', value: x.txt,
    'aria-label': `${it.label} (${x.unit || ''})`, maxlength: 7,
    oninput: (e) => { V.sel[it.id] = e.target.value; liveUpdate(sc, it); },
    onkeydown: (e) => {
      if (e.key !== 'Enter') return;
      const all = [...document.querySelectorAll('#sc-inner .sc-num input')];
      const nx = all[all.indexOf(e.target) + 1];
      if (nx) nx.focus(); else e.target.blur();
    }
  });
  const unit = it.units
    ? el('div', { class: 'sc-units', role: 'radiogroup', 'aria-label': `Unidad de ${it.label}` }, ...it.units.map((u, i) => el('button', {
      type: 'button', class: `sc-unit ${x.ui === i ? 'on' : ''}`, role: 'radio', 'aria-checked': String(x.ui === i),
      onclick: () => { V.sel[`${it.id}~u`] = i; renderDetail(); }
    }, u.u)))
    : el('span', { class: 'sc-unit-t' }, it.unit);
  return el('div', { class: `sc-item sc-num ${x.val != null ? 'done' : ''} ${x.bad ? 'bad' : ''}`, dataset: { it: it.id } },
    el('div', { class: 'sc-q' }, el('span', { class: 'sc-ql' }, it.label)),
    el('div', { class: 'sc-nrow' }, input, unit),
    el('div', { class: 'sc-help muted small' }, it.help ? `${it.help} · ` : '', `De ${numRange(it, r.sel).slice(3)}`),
    el('div', { class: 'sc-nerr', 'aria-live': 'polite' }, x.bad ? `Fuera de rango o no válido: ${numRange(it, r.sel)}` : ''));
}

function choiceItem(sc, it, r) {
  const cur = r.sel[it.id];
  const answered = cur != null;
  const p = answered ? it.opts[cur].p : null;
  return el('div', { class: `sc-item ${answered ? 'done' : ''}`, dataset: { it: it.id } },
    el('div', { class: 'sc-q' }, el('span', { class: 'sc-ql' }, it.label),
      answered && !it.noScore && !sc.noScore ? el('span', { class: 'sc-qv' }, fmtN(p)) : null),
    it.help ? el('div', { class: 'sc-help muted small' }, it.help) : null,
    el('div', { class: `sc-opts ${it.grid === 'num' ? `num n${it.opts.length}` : ''} ${it.opts.some((o) => o.d) ? 'desc' : ''} ${it.opts.length <= 3 && !it.opts.some((o) => o.d || o.t.length > 22) ? 'few' : ''}`, role: 'radiogroup', 'aria-label': it.label },
      ...it.opts.map((o, i) => el('button', {
        class: `sc-opt ${cur === i ? 'on' : ''}`, type: 'button', role: 'radio', 'aria-checked': String(cur === i),
        onclick: () => { V.sel[it.id] = i; renderDetail(); }
      }, el('span', { class: 't' }, o.t), o.d ? el('span', { class: 'd' }, o.d) : null,
      it.noScore || sc.noScore || it.grid === 'num' ? null : el('span', { class: 'p' }, fmtN(o.p))))));
}

function checkItem(sc, it) {
  const on = !!V.sel[it.id];
  const p = it.p ?? 1;
  return el('button', {
    class: `sc-check ${on ? 'on' : ''} ${p < 0 ? 'neg' : ''}`, type: 'button', role: 'checkbox', 'aria-checked': String(on), dataset: { it: it.id },
    onclick: () => { if (on) delete V.sel[it.id]; else V.sel[it.id] = true; renderDetail(); }
  }, el('span', { class: 'box' }, on ? icon('check') : null), el('span', { class: 't' }, it.label),
  sc.noScore ? null : el('span', { class: 'p' }, sc.checkLabel ? (on ? sc.checkLabel : '') : ptsTxt(p)));
}

function renderResult(sc, r) {
  const res = $('#sc-result');
  const total = visibleItems(sc, r.sel).filter((i) => i.kind === 'choice' || (i.kind === 'num' && !i.optional)).length;
  const mx = maxScore(sc, r.sel);
  res.className = `sc-result ${r.done ? `lv-${r.level}` : 'pending'}`;
  const score = r.done && r.big != null ? el('div', { class: 'sc-score sc-big' }, el('b', {}, r.big), el('span', {}, r.bigUnit || ''))
    : sc.calc ? el('div', { class: 'sc-score sc-big' }, el('b', {}, '—'))
      : sc.noScore ? null : el('div', { class: 'sc-score' }, el('b', {}, fmtN(r.score)),
    el('span', {}, sc.unit === 'errores' ? (r.score === 1 ? 'error' : 'errores') : sc.unit === 'criterios' ? (r.score === 1 ? 'criterio' : 'criterios') : mx != null ? `/ ${fmtN(mx)}` : ''));
  const label = r.done
    ? el('div', { class: 'sc-rl' }, el('b', {}, r.label), r.text ? el('span', { class: 'sc-rt' }, r.text) : null)
    : el('div', { class: 'sc-rl' }, el('b', {}, r.bad.length ? `Revisa ${r.bad.length === 1 ? 'un dato' : `${r.bad.length} datos`}` : `Faltan ${r.missing.length} de ${total}`),
      el('button', { class: 'link sc-next', type: 'button', onclick: () => goMissing(r) }, 'Ir a la siguiente'));
  const line = r.done ? copyText(sc, V.sel) : '';
  const copy = el('button', {
    class: 'btn primary sc-copy', type: 'button', disabled: !line, title: line || 'Completa la escala para copiar',
    onclick: (e) => ctx.copy(line, e.currentTarget)
  }, icon('copy'), el('span', {}, ' Copiar'));
  const reset = el('button', {
    class: 'icon-btn sc-reset', type: 'button', title: 'Borrar respuestas', 'aria-label': 'Borrar respuestas',
    disabled: !Object.keys(V.sel).length, onclick: () => { V.sel = {}; renderDetail(); $('#sc-scroll').scrollTop = 0; toast('Respuestas borradas', '', 1400); }
  }, icon('rotate-ccw'));
  res.replaceChildren(score || el('span'), label, el('div', { class: 'sc-ract' }, reset, copy));
}

function goMissing(r) {
  const it = r.missing[0];
  const box = it && document.querySelector(`#sc-inner [data-it="${CSS.escape(it.id)}"]`);
  if (!box) return;
  box.scrollIntoView({ behavior: 'smooth', block: 'center' });
  box.querySelector('input')?.focus({ preventScroll: true });
  box.classList.add('flash');
  setTimeout(() => box.classList.remove('flash'), 1200);
}

// ---------- Peso pediátrico (v1.67.0): por talla (fórmulas Bilbao) · por edad · aproximado ----------
// Nada se guarda: V.w vive en memoria y se borra como las respuestas de las escalas.
const kgTxt = (v) => String(Math.round(v * 100) / 100).replace('.', ',');
function scaleFoot(sc) {
  return [
    el('details', { class: 'sc-bands' }, el('summary', {}, 'A tener en cuenta'), el('ul', {}, ...sc.notes.map((x) => el('li', {}, x)))),
    el('div', { class: 'sc-source' }, el('div', { class: 'sc-h2' }, 'Fuente'),
      ...sc.source.map((s) => el('p', {}, s.text, ' ', el('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer' }, icon('external-link'), ' Ver')))),
    el('p', { class: 'sc-priv muted small' }, icon('lock'), ' No se guarda nada: se borra al salir.')];
}
function renderWeightTool(sc) {
  const w = V.w;
  const seg = (k, ic, t) => el('button', {
    type: 'button', class: `wp-seg ${w.mode === k ? 'on' : ''}`, 'aria-pressed': String(w.mode === k),
    onclick: () => { if (w.mode !== k) { w.mode = k; renderWeightTool(sc); } }
  }, icon(ic), el('span', {}, t));
  const num = (key, label, max, mode = 'numeric') => el('input', {
    type: 'text', inputmode: mode, maxlength: max, placeholder: '—', 'aria-label': label, autocomplete: 'off', value: w[key],
    oninput: (e) => { w[key] = e.target.value; weightResult(sc); },
    onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); }
  });
  let panel, first = null;
  if (w.mode === 'height') {
    first = num('cm', 'Talla en cm', 5, 'decimal');
    const chips = BUILDS.map(([k, t]) => el('button', {
      type: 'button', class: `sc-opt ${w.build === k ? 'on' : ''}`, role: 'radio', 'aria-checked': String(w.build === k), 'data-b': k,
      onclick: () => { w.build = k; for (const c of chips) { const on = c.dataset.b === k; c.classList.toggle('on', on); c.setAttribute('aria-checked', String(on)); } weightResult(sc); }
    }, el('span', { class: 't' }, t)));
    panel = [
      el('div', { class: 'sc-item done' }, el('div', { class: 'sc-q' }, el('span', { class: 'sc-ql' }, 'Talla')),
        el('div', { class: 'wp-est sc-wnum' }, el('label', {}, first, el('span', {}, 'cm'))),
        el('div', { class: 'sc-help muted small' }, 'De 55 a 139,9 cm')),
      el('div', { class: 'sc-item done' }, el('div', { class: 'sc-q' }, el('span', { class: 'sc-ql' }, 'Complexión (a ojo)')),
        el('div', { class: 'sc-opts few', role: 'radiogroup', 'aria-label': 'Complexión' }, ...chips))];
  } else if (w.mode === 'age') {
    first = num('years', 'Años', 2);
    panel = [el('div', { class: 'sc-item done' }, el('div', { class: 'sc-q' }, el('span', { class: 'sc-ql' }, 'Edad')),
      el('div', { class: 'wp-est sc-wnum' }, el('label', {}, first, el('span', {}, 'años')), el('label', {}, num('months', 'Meses', 2), el('span', {}, 'meses'))),
      el('div', { class: 'sc-help muted small' }, 'De 0 a 14 años. Menos fiable que por talla.'))];
  } else {
    panel = [el('div', { class: 'wp-list sc-wtypes' }, ...PED_TYPES.map(([n, r, v], i) => el('button', {
      type: 'button', class: `wp-type ${w.type === i ? 'on' : ''}`, 'data-i': i,
      onclick: () => { w.type = i; for (const b of document.querySelectorAll('#sc-inner .wp-type')) b.classList.toggle('on', Number(b.dataset.i) === i); weightResult(sc); }
    }, el('span', { class: 'wp-tn' }, el('b', {}, n), el('small', {}, r)), el('span', { class: 'wp-kg' }, `${kgTxt(v)} kg`))))];
  }
  $('#sc-inner').replaceChildren(
    el('div', { class: 'sc-top' }, el('h3', {}, sc.full), el('p', { class: 'muted' }, sc.desc)),
    el('div', { class: 'wp-segs sc-wsegs', role: 'group', 'aria-label': 'Cómo estimar el peso' },
      seg('height', 'arrow-up', 'Por talla'), seg('age', 'calculator', 'Por edad'), seg('approx', 'list', 'Aproximado')),
    ...panel, ...scaleFoot(sc));
  weightResult(sc);
  if (first && !first.value && window.matchMedia('(pointer: fine)').matches) requestAnimationFrame(() => first.focus());
}
function weightResult() {
  const r = estimateWeight(V.w);
  const res = $('#sc-result');
  res.className = `sc-result sc-wres ${r.kg ? 'lv-info' : 'pending'}`;
  const any = V.w.cm || V.w.years || V.w.months || V.w.type != null || V.w.build !== 'normal';
  const reset = el('button', {
    class: 'icon-btn sc-reset', type: 'button', title: 'Borrar', 'aria-label': 'Borrar', disabled: !any,
    onclick: () => { V.w = { ...W0(), mode: V.w.mode }; renderDetail(); }
  }, icon('rotate-ccw'));
  const copy = el('button', {
    class: 'btn sc-copy', type: 'button', disabled: !r.kg, title: r.line || 'Primero estima el peso', onclick: (e) => ctx.copy(r.line, e.currentTarget)
  }, icon('copy'), el('span', {}, ' Copiar'));
  const use = el('button', {
    class: 'btn primary sc-copy', type: 'button', disabled: !r.kg, title: 'Usar este peso en la calculadora de dosis del Vademécum',
    onclick: () => ctx.useWeight(r.kg, r.src)
  }, icon('pill'), el('span', {}, ' Usar en dosis'));
  res.replaceChildren(
    el('div', { class: 'sc-score' }, el('b', {}, r.kg ? kgTxt(r.kg) : '—'), el('span', {}, 'kg')),
    el('div', { class: 'sc-rl' }, el('b', {}, r.kg ? (V.w.mode === 'approx' ? 'Peso aproximado' : 'Peso estimado') : r.hint),
      r.kg ? el('span', { class: 'sc-rt' }, r.src.replace(/^[^·]*· /, '')) : null),
    el('div', { class: 'sc-ract' }, reset, copy, use));
}

export const scalesCount = () => SCALES.length;
