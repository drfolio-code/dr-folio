// Indicaciones y dosis desde la ficha técnica de CIMA (v2.34.0). Sin DOM ni Firebase: se prueba con node
// (tools/tests/drugftfill.test.mjs).
// Lee el apartado 4.1 (indicaciones) y el 4.2 (posología) de la ficha técnica y propone pautas para la ficha del
// Vademécum: una por indicación y vía, con el texto de la dosis tal cual (limpio), agrupadas como el Chuletario
// (si la indicación ya existe en la ficha con otro nombre parecido, se usa el nombre de la ficha). Adulto: la
// posología de adultos; pediátrico: la de «Población pediátrica / niños». Nunca cambia lo que ya hay: solo añade.

const str = (x) => (x == null ? '' : String(x));
const nrm = (s) => str(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const sp = (s) => str(s).replace(/[\s ]+/g, ' ').trim();

const ENT = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú',
  Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú', ntilde: 'ñ', Ntilde: 'Ñ', uuml: 'ü', Uuml: 'Ü', iexcl: '¡', iquest: '¿',
  ldquo: '“', rdquo: '”', laquo: '«', raquo: '»', lsquo: '‘', rsquo: '’', micro: 'µ', deg: '°', plusmn: '±', le: '≤', ge: '≥', middot: '·',
  ndash: '–', mdash: '—', ordm: 'º', ordf: 'ª', times: '×', bull: '•', hellip: '…', reg: '®', trade: '™', frac12: '½', frac14: '¼', sup2: '²' };
export function decode(s) {
  return str(s).replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&([a-z0-9]+);/gi, (m, n) => (n in ENT ? ENT[n] : m));
}
const DOSE_RE = /\d[\d.,]*\s*(?:-|–|a|y)?\s*\d*[\d.,]*\s*(?:mg|g|mcg|µg|μg|microgramos?|ui|unidades|mmol|meq|ml|gotas|comprimidos?|c[aá]psulas?|sobres?|puffs?|pulsaci(?:[oó]n|ones)|inhalaci(?:[oó]n|ones)|aplicaci(?:[oó]n|ones)|pulverizaci(?:[oó]n|ones)|parches?|gotas?|supositorios?|ampollas?|viales?)(?![a-záéíóú])/i;
// v2.122.0: dosis escritas con palabras («Una cápsula al día», «dos inhalaciones»): se pasan a cifras antes de leerlas
const W_UNITS = 'comprimidos?|c[aá]psulas?|sobres?|inhalaci(?:[oó]n|ones)|pulsaci(?:[oó]n|ones)|aplicaci(?:[oó]n|ones)|supositorios?|parches?|pulverizaci(?:[oó]n|ones)|ampollas?|pastillas?|dosis|viales?|jeringas?|plumas?';
const W_NUM = { un: '1', una: '1', uno: '1', dos: '2', tres: '3', cuatro: '4', media: '0,5', medio: '0,5' };
const W_RE = new RegExp(`\\b(un[ao]?|dos|tres|cuatro|media|medio)\\s+(${W_UNITS})\\b`, 'gi');
export const wordDoses = (t) => String(t || '').replace(W_RE, (m, n, u) => (/^dosis$/i.test(u) ? m : `${W_NUM[n.toLowerCase()]} ${u}`));
const text = (h) => sp(decode(str(h).replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, ' ')));

const BLOCK_RE = /<(h[1-6]|p|li|div)\b[^>]*>([\s\S]*?)(?=<\/?(?:h[1-6]|p|li|div|ul|ol|table)\b|$)/gi;
function flowBlocks(h, out) {
  let m;
  BLOCK_RE.lastIndex = 0;
  while ((m = BLOCK_RE.exec(h))) {
    const tag = m[1].toLowerCase(), inner = m[2];
    const t = text(inner);
    if (!t) continue;
    if (/^h\d$/.test(tag)) { out.push({ h: true, text: t }); continue; }
    // lo destacado al principio (cursiva, negrita o subrayado; a veces en varios trozos seguidos: «Niños <» «40» «kg»)
    let label = '';
    const lm = /^\s*(?:<(?:span|font|a)\b[^>]*>\s*)*((?:<(em|i|u|b|strong)\b[^>]*>[\s\S]*?<\/\2>\s*(?:<\/?(?:span|font)\b[^>]*>\s*)*)+)/i.exec(inner);
    if (lm) {
      const l = text(lm[1]);
      if (l && l.length <= 140) label = l.replace(/[:,.]\s*$/, '').trim();
      // v2.120.0: una negrita que corta un número («… es de 0» + «,01 mg/kg») no es una etiqueta
      if (label && /\d$/.test(l.trim()) && /^\s*[.,]\d/.test(t.slice(t.indexOf(l.trim()) + l.trim().length))) label = '';
    }
    const rest = label && t.startsWith(label) ? sp(t.slice(label.length)).replace(/^[:,.;\s]+/, '') : label ? sp(t.replace(label, '')).replace(/^[:,.;\s]+/, '') : t;
    out.push({ li: tag === 'li', label, text: rest, full: t });
  }
}
const WEIGHT_AGE = /^\s*(?:[<>≤≥]|de|desde|entre|hasta|menos de|m[aá]s de|mayores de|menores de)?\s*\d[\d.,]*\s*(?:(?:-|–|a|y)\s*\d[\d.,]*\s*)?(?:kg|a[nñ]os|meses|semanas)\b/i;
function tableBlocks(t, out) {
  let prevDose = '';
  for (const row of t.match(/<tr\b[\s\S]*?<\/tr>/gi) || []) {
    const cells = (row.match(/<t[dh]\b[\s\S]*?<\/t[dh]>/gi) || []).map((c) => text(c)).filter((c) => c);
    if (!cells.length) continue;
    const first = cells[0];
    if (/^(?:indicaci[oó]n|dosis|posolog[ií]a|pauta)\W*$/i.test(first)) continue;
    if (/^[*+#†‡]/.test(first)) { prevDose = ''; continue; }
    if (cells.length >= 2) {
      const dose = cells.slice(1).join(' · ').replace(/[*+#†‡]+(?=\s|$)/g, '').trim();
      if (!DOSE_RE.test(dose)) { prevDose = ''; out.push({ label: first, text: '', full: first, tr: true, head: true }); continue; }
      prevDose = dose;
      out.push({ tr: true, label: WEIGHT_AGE.test(first) ? '' : first.replace(/\s*\((?:ver|véase)[^)]*\)/gi, ''), text: WEIGHT_AGE.test(first) ? `${first}: ${dose}` : dose, full: `${first} ${dose}` });
    } else if (prevDose && !DOSE_RE.test(first) && first.length < 120) {
      out.push({ tr: true, label: first.replace(/\s*\((?:ver|véase)[^)]*\)/gi, ''), text: prevDose, full: `${first} ${prevDose}` });
    } else {
      prevDose = '';
      flowBlocks(row, out);
    }
  }
}
/**
 * HTML de un apartado → bloques [{ h (título), li (punto de lista), tr (fila de tabla), label (lo destacado al principio
 * o la 1.ª columna), text }]. Tablas «Indicación | Dosis» (con celdas que abarcan varias filas) y por peso o edad.
 */
export function htmlBlocks(html) {
  const h = str(html).replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ');
  const out = [];
  let last = 0;
  for (const m of h.matchAll(/<table\b[\s\S]*?<\/table>/gi)) {
    flowBlocks(h.slice(last, m.index), out);
    tableBlocks(m[0], out);
    last = m.index + m[0].length;
  }
  flowBlocks(h.slice(last), out);
  return out;
}

// ---------- 4.1 Indicaciones ----------
const IND_PREFIX = /^(?:el |la )?(?:tratamiento|alivio|control|manejo)(?: sintom[aá]tico| a corto plazo| agudo| de mantenimiento| local| t[oó]pico)*(?: (?:de(?:l| la| los| las)?|en(?: el| la| los| las)?))?\s+/i;
const SINTOM = /^(?:la )?(?:sintomatolog[ií]a|s[ií]ntomas)(?: (?:de(?:l| la| los| las)?|en(?: el| la| los| las)?|asociad[oa]s? a))?\s+/i;
/** «Tratamiento sintomático de la fiebre.» → «Fiebre»; «Alivio de la sintomatología en la dismenorrea primaria» → «Dismenorrea primaria» */
export function cleanTitle(t) {
  let s = sp(t).replace(/[.;]+$/, '');
  const colon = s.indexOf(':');
  if (colon > 0 && colon < s.length - 3) {
    const before = s.slice(0, colon).trim();
    s = /\b(de|del|en|como)$/i.test(before) || IND_PREFIX.test(`${before} `) ? s.slice(colon + 1).trim() : before;
  }
  s = s.replace(IND_PREFIX, '').replace(SINTOM, '').replace(/^(?:el |la |los |las )/i, '');
  s = s.replace(/\s*\((?:ver|véase)[^)]*\)/gi, '').replace(/\s+(?:incluid[oa]s?|incluyendo|en pacientes|en adultos|en niños)\b[\s\S]*$/i, '');
  if (s.length > 60) s = s.split(/\s*[,(]\s*/)[0];
  if (s.length > 70) s = `${s.slice(0, 68).replace(/\s+\S*$/, '')}…`;
  return cap(s.trim());
}
/** Indicaciones del 4.1 (títulos cortos, sin repetir) */
export function ftIndications(html) {
  const bl = htmlBlocks(html);
  const items = bl.filter((b) => b.li).map((b) => b.full);
  const src = items.length ? items : bl.filter((b) => !b.h && !/:\s*$/.test(b.full) && b.full.length < 300).map((b) => b.full);
  const out = [];
  for (const t of src) {
    const c = cleanTitle(t);
    if (c && c.length >= 3 && !out.some((x) => nrm(x) === nrm(c))) out.push(c);
  }
  return out.slice(0, 12);
}

// ---------- 4.2 Posología ----------
const POP_PED = /pedi[aá]tric|\bni[nñ]os?\b|\bni[nñ]as?\b|lactantes|neonat|reci[eé]n nacid|menores de \d|adolescentes? (?:de|entre) \d+ (?:a|y) 1[0-7]|\binfantil/i;
const POP_ADULT = /\badult|mayores de 1[2-8] a[nñ]os|a partir de 1[2-8] a[nñ]os/i;
const POP_SKIP = /edad avanzada|ancian|mayores de (?:6[5-9]|7\d|8\d) a[nñ]os|insuficiencia (?:renal|hep[aá]tica)|funci[oó]n (?:renal|hep[aá]tica)|alteraci[oó]n (?:renal|hep[aá]tica)|di[aá]lisis|hemodi[aá]lisis|forma de administraci|modo de administraci|instrucciones|precauciones|duraci[oó]n del tratamiento|interrupci[oó]n|cambio de|sobredosis|olvid|embaraz|lactancia/i;
const MODE_SKIP = /forma de administraci|modo de administraci|instrucciones|precauciones que se deben/i;
const FILLER = [
  /\s*,?\s*dependiendo de(?:l)? (?:la |el |los |las )?(?:intensidad|gravedad|severidad|respuesta|edad|peso)[^.;]*/gi,
  /\s*\((?:ver|véase|v[eé]ase) (?:secci[oó]n|apartado)[^)]*\)/gi,
  /^(?:en (?:los |las )?)?(?:adultos?|ni[nñ]os|pacientes)[^.:]{0,40}?(?<!\d),(?!\d)\s*/i,
  [/\b(?:la )?dosis diaria (?:habitual |usual )?recomendada(?: (?:en|para) [^.]{0,60}?)? es(?: de)?\s+/gi, 'Dosis diaria: '],
  /\b(?:la )?dosis (?:inicial |habitual |usual )?recomendada(?: (?:en|para) [^.]{0,60}?)? es(?: de)?\s+/gi,
  /\bse recomienda(?: (?:administrar|una dosis de|una dosis|la administraci[oó]n de))?\s+/gi
];
/** Texto de una dosis más corto: sin «dependiendo de…», «(ver sección…)», «de <principio activo>» tras la cantidad */
export function condense(t, name = '') {
  let s = wordDoses(sp(t));
  const sentences = s.split(/(?<=[.;])\s+(?=[A-ZÁÉÍÓÚ])/);
  const keep = sentences.filter((x) => DOSE_RE.test(x) || /cada \d|veces al d[ií]a|\bal d[ií]a\b|m[aá]xim/i.test(x));
  s = (keep.length ? keep : sentences).join(' ');
  for (const re of FILLER) s = Array.isArray(re) ? s.replace(re[0], re[1]) : s.replace(re, ' ');
  s = s.replace(/(\d)\s+([-–])\s+(\d)/g, '$1$2$3')
    .replace(/\b(?:la |una )?dosis m[aá]xima diaria (?:no debe (?:exceder|superar|sobrepasar)(?:se)?(?: de)?|es(?: de)?|de)\s+([\d.,]+(?:\s*[-–]\s*[\d.,]+)?\s*(?:mg|g|mcg|µg|ui|ml)\b)/gi, 'máx. $1/día')
    .replace(/\b(?:la )?dosis m[aá]xima (?:por toma |por dosis )?(?:no debe (?:exceder|superar)(?:se)?(?: de)?|es(?: de)?|de)\s+([\d.,]+\s*(?:mg|g|mcg|µg|ui|ml)\b)/gi, 'máx. $1');
  const nm = nrm(name).split(/\s+/)[0];
  if (nm && nm.length >= 4) {
    s = s.replace(new RegExp(`((?:mg|g|mcg|µg|ui|ml)\\b)\\s+(?:de\\s+)?${nm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[a-z]*`, 'gi'), '$1');
    const s2 = nrm(s);
    let idx = s2.indexOf(` de ${nm}`);
    while (idx >= 0) { s = s.slice(0, idx) + s.slice(idx + 4 + nm.length).replace(/^[a-záéíóú]*/i, ''); idx = nrm(s).indexOf(` de ${nm}`); }
  }
  s = sp(s).replace(/\s+([,.;])/g, '$1').replace(/^[,;:\s]+/, '').replace(/([.;]\s+)máx\./g, '$1Máx.');
  if (s.length > 260) { const cut = s.slice(0, 260); s = `${cut.slice(0, Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('; '), 180) + 1).trim()}…`; }
  return cap(s);
}
/** Vía que dice el texto (si la dice) → tipo de pauta */
export function routeInText(t) {
  const n = nrm(t);
  if (/perfusi[oó]n (?:intravenosa )?continua|perfusion continua/.test(n)) return 'Perfusión';
  if (/intraven|\bi\.?v\.?\b|\bev\b/.test(n)) return 'IV';
  if (/intramus|\bi\.?m\.?\b/.test(n)) return 'IM';
  if (/subcut|\bs\.?c\.?\b/.test(n)) return 'SC';
  if (/intranasal|via nasal/.test(n)) return 'Intranasal';
  if (/nebuliz/.test(n)) return 'Nebulizado';
  if (/rectal/.test(n)) return 'Rectal';
  if (/sublingual/.test(n)) return 'SL';
  if (/via oral|por via oral|\bv\.?o\.?\b/.test(n)) return 'VO';
  return '';
}
/**
 * Párrafos con dosis del 4.2: [{ pop: 'adult' | 'ped', label (indicación si la dice), text, route }].
 * Lo de ancianos, insuficiencia renal/hepática y la forma de administración no se propone (va en «Leer aquí»).
 */
export function ftPosology(html, name = '') {
  const out = [];
  let pop = 'adult', ind = '', mode = 'dose', pedDose = false, pedNo = false;
  for (const b0 of htmlBlocks(html)) {
    const b = { ...b0, text: wordDoses(b0.text), full: wordDoses(b0.full) };
    if (b.tr && !b.head) {
      if (mode !== 'dose' || !DOSE_RE.test(b.text)) continue;
      if (/^[\d.,]+\s*(?:mg|g|µg|mcg|microgramos?|ui|ml|mmol|meq)\.?$/i.test(sp(b.label))) continue; // v2.122.0: tabla de equivalencias «0,1 mg | 1 gota»
      if (/^(?:semanas?|d[ií]as?|mes(?:es)?)\s+\d/i.test(sp(b.label))) continue; // tablas de ajuste semana a semana
      const pp = POP_PED.test(b.full) && !POP_ADULT.test(b.full) ? 'ped' : pop;
      out.push({ pop: pp, label: b.label ? indFromLabel(b.label) || b.label : ind, text: condense(b.text, name), route: routeInText(b.text) });
      continue;
    }
    const head = b.h ? b.text : b.label;
    const whole = b.h || (b.label && !b.text);
    if (head) {
      if (MODE_SKIP.test(head)) { mode = 'skip'; ind = ''; if (whole) continue; }
      else if (/^posolog[ií]a\b/i.test(head)) { mode = 'dose'; if (whole) continue; }
      if (POP_SKIP.test(head) && !MODE_SKIP.test(head) && !POP_ADULT.test(head)) { mode = 'pop-skip'; ind = ''; if (whole) continue; }
      else if (POP_PED.test(head) && !POP_ADULT.test(head)) { pop = 'ped'; pedDose = false; pedNo = false; mode = 'dose'; ind = indFromLabel(head); if (whole) continue; }
      else if (POP_ADULT.test(head) && !/\b(?:en|para) (?:el|la|los|las) (?!adultos)/i.test(head)) { pop = 'adult'; mode = 'dose'; ind = indFromLabel(head); if (whole) continue; }
      else if (mode !== 'skip' && !MODE_SKIP.test(head)) {
        if (mode === 'pop-skip') mode = 'dose';
        // v2.122.0: un apartado pediátrico sin dosis («experiencia limitada en niños») no hace pediátrico lo que viene después
        if (pop === 'ped' && !pedDose && pedNo && whole) pop = 'adult';
        ind = indFromLabel(head); if (whole) continue;
      }
    }
    if (mode !== 'dose') continue;
    const body = b.label ? b.text : b.full || b.text;
    if (pop === 'ped' && /experiencia (?:es )?limitada|no se ha(?:n)? establecido|no hay (?:datos|experiencia|ninguna indicaci)|no se recomienda|no est[aá] indicad|no debe (?:usarse|utilizarse|administrarse)/i.test(body)) pedNo = true;
    if (!DOSE_RE.test(body)) continue;
    if (/^no se (?:recomienda|debe)|no est[aá] (?:indicad|recomendad)|no se ha (?:establecido|estudiado)/i.test(body) && !/(?:mg|ml|ui)\s*\/\s*kg/i.test(body)) continue;
    const p = POP_PED.test(body.slice(0, 80)) && !POP_ADULT.test(body.slice(0, 80)) ? 'ped' : pop;
    if (p === 'ped' && pop === 'ped') pedDose = true;
    const lead = !b.label && !ind ? /^(?:en|para) (?:el |la |los |las )?([^,.;:]{4,60})(?<!\d),(?!\d)/i.exec(body) : null;
    out.push({ pop: p, label: lead ? indFromLabel(lead[1]) : ind, text: condense(body, name), route: routeInText(body) });
  }
  return out;
}
const POP_WORDS = /\b(?:en |para )?(?:(?:los |las )?(?:adultos?|ni[nñ]os?|ni[nñ]as|adolescentes|lactantes|pacientes|poblaci[oó]n pedi[aá]trica)(?:\s*(?:y|,|o)\s*)?)+(?:\s*(?:[<>≤≥]|de|con|mayores de|menores de|a partir de|entre|hasta)?\s*\d[\d.,]*\s*(?:(?:a|y|-|–)\s*\d[\d.,]*\s*)?(?:kg|a[nñ]os|meses)?(?: de (?:edad|peso(?: corporal)?))?)*/gi;
const LABEL_JUNK = /^(?:en |para |de )?(?:el |la |los |las )?(?:tratamiento (?:de(?:l| la| los| las)? ?)?)?/i;
function indFromLabel(l) {
  let s = sp(l).replace(/[:,.]+$/, '');
  s = s.replace(POP_WORDS, ' ').replace(/\s+/g, ' ').trim();
  s = s.replace(LABEL_JUNK, '').replace(/^(?:en |de |con )/i, '').trim();
  if (!s || s.replace(/[^a-záéíóúñ]/gi, '').length < 4 || /^(?:dosis|posolog[ií]a|pautas?|tratamiento|general)$/i.test(s)) return '';
  return cap(s.length > 70 ? `${s.slice(0, 68).replace(/\s+\S*$/, '')}…` : s);
}

// ---------- Unir con lo que ya hay (como el Chuletario) ----------
const STOP = new Set(['tratamiento', 'sintomatico', 'dosis', 'pacientes', 'adultos', 'procesos', 'cuadros', 'intensidad', 'moderada', 'moderado',
  'leve', 'agudo', 'aguda', 'cronico', 'cronica', 'otros', 'como', 'para', 'entre', 'desde', 'hasta', 'mayores', 'menores', 'alivio', 'control',
  'sintomas', 'sintomatologia', 'asociado', 'asociada', 'incluida', 'incluido', 'debido', 'causado', 'casos']);
const stems = (t) => new Set(nrm(t).replace(/[^a-z0-9ñ\s]/g, ' ').split(/\s+/).filter((w) => w.length >= 4 && !STOP.has(w)).map((w) => w.slice(0, 5)));
const overlap = (a, b) => { let n = 0; for (const x of a) if (b.has(x)) n++; return n; };
/** El mejor título entre los candidatos (los de la ficha primero), o '' */
export function matchTitle(label, cands) {
  const s = stems(label);
  if (!s.size) return '';
  let best = '', score = 0;
  for (const c of cands) {
    const o = overlap(s, stems(c));
    if (o > score) { score = o; best = c; }
  }
  return score ? best : '';
}
const sig = (t) => nrm(t).replace(/[^a-z0-9]/g, '');
/** Tipo de la pauta según la vía de la presentación (presGroup) */
export function typeOfGroup(g) {
  const n = nrm(g);
  if (/^oral/.test(n)) return 'VO';
  if (/sublingual/.test(n)) return 'SL';
  if (/rectal/.test(n)) return 'Rectal';
  if (/nebuliz/.test(n)) return 'Nebulizado';
  if (/inhal/.test(n)) return 'Inhalado';
  if (/nasal/.test(n)) return 'Intranasal';
  if (/^intraven|^iv\b/.test(n)) return 'IV';
  if (/^intramus|^im\b/.test(n)) return 'IM';
  if (/^subcut|^sc\b/.test(n)) return 'SC';
  if (/topic|oft|otic|vaginal|transderm/.test(n)) return cap(g.split(/\s/)[0]);
  return '';
}

/**
 * Propuestas para una ficha. docs = [{ n, name, pres: [presentaciones], type (vía por defecto), s41, s42 }].
 * profile = 'adult' | 'ped'. regs = las pautas que ya tiene.
 * Devuelve [{ key, r (pauta nueva), state: 'new' | 'have' (ya hay una pauta de esa indicación y vía), from (medicamento) }].
 */
export function proposeFromFt(d, docs, { profile = 'adult', regs = d?.regimens || [] } = {}) {
  const name = str(d?.name);
  const mine = [...new Set(regs.map((r) => sp(r.indication)).filter((t) => t && !/^(general|dosis \(gu[ií]a)/i.test(t)))];
  const props = [], seen = new Set(regs.map((r) => sig(r.text || r.dose)));
  for (const doc of docs) {
    const inds = ftIndications(doc.s41);
    const cands = [...mine, ...inds];
    for (const e of ftPosology(doc.s42, name)) {
      if (e.pop !== (profile === 'ped' ? 'ped' : 'adult')) continue;
      let title = e.label ? (matchTitle(e.label, cands) || e.label) : (matchTitle(e.text, cands) || (inds.length === 1 ? inds[0] : 'General'));
      // si el título nuevo se parece a uno tuyo, el tuyo (como «Unificar indicaciones»)
      title = matchTitle(title, mine) || title;
      const type = e.route || doc.type || '';
      const k = sig(e.text);
      if (!k || seen.has(k) || seen.has(`${sig(title)}|${k}`)) continue;
      seen.add(`${sig(title)}|${k}`);
      const same = props.find((p) => sig(p.r.indication) === sig(title) && p.r.type === type && p.from === doc.name);
      if (same) { if (same.r.text.length + e.text.length < 360) same.r.text = `${same.r.text} ${e.text}`; continue; }
      const have = regs.some((r) => sig(r.indication) === sig(title) && (sig(r.type) === sig(type) || !type));
      props.push({ key: `${doc.n}|${props.length}`, from: doc.name, state: have ? 'have' : 'new',
        r: { indication: title, type, route: type === 'Perfusión' ? 'IV' : type, pres: doc.pres?.[0] || '', text: e.text, src: 'ft', ftN: doc.n } });
    }
  }
  return props;
}
