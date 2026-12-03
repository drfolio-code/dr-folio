// Indicaciones agrupadas como el Chuletario de Urgencias (v1.44.0). Sin DOM ni Firebase: se prueba con node
// (tools/tests/drugind.test.mjs).
// La pauta sigue siendo la unidad (una por vía/tipo y dosis, con su `calc`); en lectura y en la calculadora se agrupan
// por `indication`. «Unificar indicaciones» propone títulos limpios: la vía y el tipo van en la pauta, no en el título
// («Sedación (perfusión)» → «Sedación»; «Crisis convulsiva (sin vía)» + «(con vía)» → «Crisis convulsiva»).
// Nunca cambia dosis, vía, texto ni la línea que se copia: solo `indication`, `note` (lo que sobraba del título),
// `indOrig` (el título de antes, para que importar otra vez no duplique) y el orden.

const str = (x) => (x == null ? '' : String(x));
const nrm = (s) => str(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const tidy = (s) => str(s).replace(/\s+/g, ' ').replace(/^[\s·,;:\-–/]+|[\s·,;:\-–/]+$/g, '').trim();

/** Clave de agrupación en lectura y en la calculadora: el título tal cual (sin tildes/mayúsculas/espacios) */
export const indKey = (t) => nrm(t).replace(/\s+/g, ' ').trim();
/** La dosis general (sin indicación) no se pinta como título */
export const isGeneralInd = (t) => /^(general|dosis \(gu[ií]a de arag[oó]n\))$/i.test(str(t).trim());

/** Grupos por indicación, en el orden en que aparece cada una por primera vez: [{ key, title, items }] */
export function indGroups(regs = []) {
  const out = [], by = new Map();
  for (const r of regs) {
    if (!r) continue;
    const k = indKey(r.indication);
    let g = by.get(k);
    if (!g) { g = { key: k, title: str(r.indication).trim(), items: [] }; by.set(k, g); out.push(g); }
    g.items.push(r);
  }
  return out;
}

// ---------- Palabras de vía / tipo dentro del título ----------
// [patrón (sin tildes, minúsculas), código]. «sin vía» / «con vía» se quitan sin más (la vía de la pauta ya lo dice).
const ROUTE_WORDS = [
  ['(?:bolo|bolos)', 'iv'], ['iv(?: lent[oa])?', 'iv'], ['intravenos[oa](?: lent[oa])?', 'iv'], ['ev', 'iv'],
  ['im', 'im'], ['intramuscular(?: profunda)?', 'im'], ['ims', 'im'],
  ['sc', 'sc'], ['subcutane[oa]', 'sc'], ['io', 'io'], ['intraose[oa]', 'io'],
  ['vo', 'vo'], ['oral', 'vo'], ['via oral', 'vo'],
  ['in', 'nasal'], ['intranasal', 'nasal'], ['nasal', 'nasal'],
  ['nebulizad[oa]', 'nebul'], ['nebulizacion', 'nebul'], ['inhalad[oa]', 'inhal'], ['inhalacion', 'inhal'],
  ['rectal', 'rectal'], ['bucal', 'bucal'], ['sublingual', 'sl'], ['sl', 'sl'],
  ['perfusion(?: continua| iv)?', 'perf'], ['continua', 'perf'], ['en perfusion', 'perf'],
  ['sin via(?: venosa)?', '-'], ['con via(?: venosa)?', '-'], ['sin acceso venoso', '-'], ['con acceso venoso', '-']
];
const ROUTE_RE = new RegExp(`^(?:${ROUTE_WORDS.map(([p]) => p).join('|')})$`);
const codeOf = (w) => { const n = nrm(w).trim(); for (const [p, c] of ROUTE_WORDS) if (new RegExp(`^(?:${p})$`).test(n)) return c; return ''; };
const SAID = {
  iv: /\biv\b|intraven|bolo|\bev\b/, im: /\bim\b|intramus/, sc: /\bsc\b|subcut/, io: /\bio\b|intraos/, vo: /\bvo\b|oral/, nasal: /nasal|\bin\b/,
  nebul: /nebul/, inhal: /inhal/, rectal: /rectal/, bucal: /bucal/, sl: /\bsl\b|sublingual/, perf: /perfus/, '-': /./
};
/** ¿La vía/tipo de la pauta ya dice lo que decía el título? */
const routeSaid = (r, code) => code === '-' || SAID[code]?.test(nrm(`${str(r.route)} ${str(r.type)} ${str(r.calc?.route)}`));
// «IN» solo en mayúsculas (en minúscula es una preposición)
const TAIL_OK = /^(iv|im|ims|sc|io|vo|in|ev|perfusion|en perfusion|continua|sin via( venosa)?|con via( venosa)?|sin acceso venoso|con acceso venoso)$/;
const isRouteWord = (w) => ROUTE_RE.test(nrm(w).trim()) && !(nrm(w).trim() === 'in' && w.trim() !== 'IN');

/** Sinónimos solo para proponer grupos (no para renombrar) */
const synKey = (t) => indKey(t).replace(/[^a-z0-9<>=%\s]/g, ' ').replace(/\b(crisis convulsivas?|convulsion(es)?|crisis epilepticas?)\b/g, 'convulsiones')
  .replace(/\s+/g, ' ').trim();

/**
 * Título → { base, quals[] } : base = lo que queda sin vía ni paréntesis; quals = lo que sobraba y no es la vía de la pauta.
 * «Anafilaxia (IM, ampolla 1 mg/ml)» → { base: 'Anafilaxia', quals: ['ampolla 1 mg/ml'] } (IM ya lo dice la pauta).
 */
export function parseInd(title, r = {}) {
  let t = str(title).trim();
  const quals = [];
  let dropped = false;
  const take = (w) => { const s = tidy(w); if (!s) return; const c = isRouteWord(s) ? codeOf(s) : ''; if (c && routeSaid(r, c)) dropped = true; else quals.push(s); };
  // paréntesis: cada trozo separado por comas
  t = t.replace(/\(([^()]*)\)/g, (_, inner) => { inner.split(/\s*[,;]\s*/).forEach(take); return ' '; });
  // « · transdérmico» (añadido al unir fichas) y « - IV»
  const dot = t.split(/\s+[·–-]\s+/);
  t = dot.shift();
  dot.forEach(take);
  // palabras de vía al final: «Inducción IM», «Sedación consciente IV», «Analgesia sin vía», «Sedación continua»
  for (let guard = 0; guard < 4; guard++) {
    const w = t.trim().split(/\s+/);
    let hit = false;
    for (let n = Math.min(3, w.length - 1); n >= 1; n--) {
      const tail = w.slice(-n).join(' ');
      // al final solo las abreviaturas y «sin/con vía», «perfusión», «continua» (y si la pauta ya lo dice):
      // «Candidiasis oral» o «Congestión nasal» no son la vía
      const c = isRouteWord(tail) && TAIL_OK.test(nrm(tail)) ? codeOf(tail) : '';
      if (c && routeSaid(r, c)) { dropped = true; t = w.slice(0, -n).join(' '); hit = true; break; }
    }
    if (!hit) break;
  }
  return { base: tidy(t.replace(/\s+/g, ' ')), quals, dropped };
}

/** Orden dentro de una indicación (como el Chuletario): bolo/IV, IM, SC, intranasal, VO…, perfusión al final */
const RANK = [[/bolo|\biv\b|intraven|\bio\b|intraos/, 0], [/\bim\b|intramus/, 1], [/\bsc\b|subcut/, 2], [/nasal|bucal/, 3], [/\bsl\b|sublingual/, 4],
  [/\bvo\b|oral/, 5], [/rectal/, 6], [/inhal|nebul/, 7], [/perfus|continu/, 9]];
export function typeRank(r = {}) {
  const t = nrm(str(r.type));
  const v = t || nrm(`${str(r.route)} ${str(r.calc?.route)}`);
  for (const [re, n] of RANK) if (re.test(v)) return n;
  return 8;
}

const joinNote = (a, b) => [str(a).trim(), str(b).trim()].filter(Boolean).filter((x, i, l) => l.findIndex((y) => nrm(y) === nrm(x)) === i).join(' · ');

/**
 * Propuesta para una ficha: { changed, regs (nuevas, mismas ids y dosis), groups: [{ title, items: [{ id, before, note, r }] }] }.
 * names = { claveDeGrupo: 'Nuevo título' } para respetar lo que la persona escriba en la vista previa.
 */
export function planUnify(regs = [], names = {}) {
  const list = regs.filter(Boolean);
  const P = list.map((r) => {
    if (isGeneralInd(r.indication) || !str(r.indication).trim()) return { r, fixed: true, base: str(r.indication).trim(), quals: [], key: indKey(r.indication) };
    const p = parseInd(r.indication, r);
    if (!p.base) return { r, fixed: true, base: str(r.indication).trim(), quals: [], key: indKey(r.indication) };
    return { r, ...p, key: synKey(p.base) };
  });
  const own = (k, self) => P.some((q) => q !== self && !q.fixed && q.key === k);
  for (const p of P) {
    if (p.fixed) continue;
    // «Sedación / crisis» → «Sedación» si otra pauta se llama «Sedación»
    const parts = p.base.split(/\s*\/\s*/);
    if (parts.length > 1 && own(synKey(parts[0]), p)) {
      p.quals.unshift(`también ${parts.slice(1).join(' / ')}`);
      p.base = parts[0]; p.key = synKey(parts[0]); continue;
    }
    // «Sedación para procedimientos» → «Sedación» si otra pauta se llama «Sedación» (la más larga que encaje)
    if (/\//.test(p.base)) continue;
    const w = p.base.split(/\s+/);
    for (let n = w.length - 1; n >= 1; n--) {
      const head = w.slice(0, n).join(' ');
      const k = synKey(head);
      if (k.length >= 3 && own(k, p) && P.some((q) => q !== p && !q.fixed && q.key === k && synKey(q.base) === k)) {
        p.quals.unshift(w.slice(n).join(' '));
        p.base = head; p.key = k; break;
      }
    }
  }
  // grupos en el orden de aparición
  const groups = [], by = new Map();
  for (const p of P) {
    const gk = p.fixed ? `=${p.key}` : p.key;
    let g = by.get(gk);
    if (!g) { g = { key: gk, ps: [] }; by.set(gk, g); groups.push(g); }
    g.ps.push(p);
  }
  const outRegs = [], view = [];
  for (const g of groups) {
    const solo = g.ps.length === 1;
    let title;
    if (g.ps[0].fixed) title = g.ps[0].base;
    else if (solo) { const p = g.ps[0]; title = !p.dropped ? str(p.r.indication).trim() : cap(p.quals.length ? `${p.base} (${p.quals.join(', ')})` : p.base); }
    else title = cap((g.ps.find((p) => p.quals.length === 0) || g.ps.reduce((a, b) => (b.base.length < a.base.length ? b : a))).base);
    if (str(names[g.key]).trim()) title = str(names[g.key]).trim();
    const items = g.ps.map((p, i) => ({ p, i })).sort((a, b) => (g.ps[0].fixed ? 0 : typeRank(a.p.r) - typeRank(b.p.r)) || a.i - b.i).map(({ p }) => {
      const r = p.r;
      const note = p.fixed || solo ? str(r.note).trim() : joinNote(r.note, p.quals.join(', '));
      const nr = { ...r, indication: title };
      if (note) nr.note = note; else delete nr.note;
      if (indKey(title) !== indKey(r.indication) && !r.indOrig) nr.indOrig = str(r.indication);
      outRegs.push(nr);
      return { id: r.id, before: str(r.indication), note, r: nr };
    });
    view.push({ key: g.key, title, items, fixed: !!g.ps[0].fixed });
  }
  const changed = outRegs.some((r, i) => r.id !== list[i].id || str(r.indication) !== str(list[i].indication) || str(r.note) !== str(list[i].note));
  return { changed, regs: changed ? outRegs : list, groups: view };
}


// ---------- Bolo y perfusión (v1.45.0), como el Chuletario; v1.53.0: Bolo = solo IV (o IO) ----------
// Bolo = una dosis IV (o IO). Perfusión = continua (IV). IM, SC, intranasal, VO, inhalado, rectal… van cada una en su
// bloque con su vía. Cada vía tiene un color (leyenda en la ficha): ROUTES / routeKey.
const VIA_CODES = [[/\biv\b|intraven|\bev\b|bolo/, 'IV'], [/\bio\b|intraos/, 'IO'], [/\bim\b|\bims\b|intramus/, 'IM'], [/\bsc\b|subcut/, 'SC'], [/nasal|\bin\b/, 'IN']];
export const VIA_NAMES = { IV: 'Intravenosa', IM: 'Intramuscular', SC: 'Subcutánea', IO: 'Intraósea', IN: 'Intranasal' };
/** Vías con color: clave → { short, name } (el color va en styles.css: .rt-CLAVE) */
export const ROUTES = {
  IV: { short: 'IV', name: 'Intravenosa' }, IO: { short: 'IO', name: 'Intraósea' }, PERF: { short: 'Perfusión', name: 'Perfusión IV continua' },
  IM: { short: 'IM', name: 'Intramuscular' }, SC: { short: 'SC', name: 'Subcutánea' }, IN: { short: 'IN', name: 'Intranasal' },
  VO: { short: 'VO', name: 'Oral' }, SL: { short: 'SL', name: 'Sublingual' }, REC: { short: 'Rectal', name: 'Rectal' },
  INH: { short: 'Inhalada', name: 'Inhalada' }, NEB: { short: 'Nebulizada', name: 'Nebulizada' }, TOP: { short: 'Tópica', name: 'Tópica' },
  OFT: { short: 'Oftálmica', name: 'Oftálmica' }, OT: { short: 'Ótica', name: 'Ótica' }, VAG: { short: 'Vaginal', name: 'Vaginal' },
  TD: { short: 'Transdérmica', name: 'Transdérmica' }, INJ: { short: 'Inyectable', name: 'Inyectable' }, OTRA: { short: '', name: 'Otra' }
};
const OTHER_CODES = [[/\bvo\b|oral|\bpo\b|comp|jarabe|susp/, 'VO'], [/sublingual|\bsl\b/, 'SL'], [/rectal|supos|enema/, 'REC'], [/nebuliz/, 'NEB'],
  [/inhal|\bmdi\b|camara/, 'INH'], [/oftalm|colirio/, 'OFT'], [/otic|\bot\b/, 'OT'], [/vaginal/, 'VAG'], [/transderm|parche/, 'TD'], [/topic|cutane|crema|pomada|gel\b/, 'TOP']];
/** Clave de color de la vía de una presentación agrupada (Oral, Inyectable, Rectal…; presGroupView en drugbody.js) */
export function groupRouteKey(g) {
  const n = nrm(g);
  if (/inyect|^iv|^im|^sc|intraven|intramus|subcut|infiltr|intraartic/.test(n)) return 'INJ';
  for (const [re, k] of OTHER_CODES) if (re.test(n)) return k;
  if (/nasal/.test(n)) return 'IN';
  return 'OTRA';
}
const PERF_TXT = /(mg|mcg|µg|μg|ug|ui|g)\s*\/\s*(kg\s*\/\s*)?(h|hora|min)\b/;
/** { cat: 'bolo' | 'perf' | 'other', via: 'IV' | 'IM' | … | '', label, rk (clave de color de la vía) } */
export function regCat(r = {}) {
  const tr = nrm(`${str(r.type)} ${str(r.route)} ${str(r.calc?.route)}`);
  const per = str(r.calc?.per);
  if (/perfus|continu/.test(tr) || per === 'kg/h' || per === 'kg/min' || PERF_TXT.test(nrm(`${str(r.text)} ${str(r.dose)}`))) return { cat: 'perf', via: 'IV', label: 'Perfusión IV', rk: 'PERF' };
  const t = nrm(str(r.type)).trim();
  const src = t && t !== 'bolo' ? t : nrm(`${str(r.type)} ${str(r.route)}`);
  for (const [re, v] of VIA_CODES) {
    if (!re.test(src)) continue;
    if (v === 'IV' || v === 'IO') return { cat: 'bolo', via: v, label: 'Bolo IV', rk: v };
    return { cat: 'other', via: v, label: VIA_NAMES[v], rk: v };
  }
  if (t === 'bolo') return { cat: 'bolo', via: 'IV', label: 'Bolo IV', rk: 'IV' };
  const label = str(r.type).trim() || str(r.route).trim().split(/[\s(/,]+/)[0] || '';
  const o = nrm(`${label} ${str(r.route)}`);
  const rk = OTHER_CODES.find(([re]) => re.test(o))?.[1] || 'OTRA';
  return { cat: 'other', via: '', label: rk !== 'OTRA' && rk !== 'VO' && ROUTES[rk].short.length > label.length ? ROUTES[rk].short : label, rk };
}
const CAT_RANK = { bolo: 0, other: 1, perf: 2 };
const RK_RANK = ['IV', 'IO', 'IM', 'SC', 'IN', 'VO', 'SL', 'NEB', 'INH', 'REC', 'TOP', 'OFT', 'OT', 'VAG', 'TD', 'OTRA', 'PERF'];
/** Pautas de una indicación en el orden de lectura: bolos (IV, IM, SC, IN…), otras vías y perfusiones al final. Solo vista. */
export function catOrder(items = []) {
  return items.map((r, i) => ({ r, i, c: regCat(r) }))
    .sort((a, b) => CAT_RANK[a.c.cat] - CAT_RANK[b.c.cat] || (a.c.cat === 'other' ? RK_RANK.indexOf(a.c.rk) - RK_RANK.indexOf(b.c.rk) : typeRank(a.r) - typeRank(b.r)) || a.i - b.i);
}
