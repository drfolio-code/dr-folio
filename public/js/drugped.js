// Dosis pediátricas por peso (v1.32.0). Sin DOM ni Firebase: se prueba con node.
// Pauta pediátrica: campos opcionales perKg («15»), perKgUnit («mg»), max (dosis máxima absoluta, «1 g»), freq.
// Con el peso: dosis = perKg × kg, limitada a la máxima (capped), y volumen si la presentación dice la concentración
// («100 mg/ml», «250 mg/5 ml», «1 g/10 ml»).
export const PERKG_UNITS = ['mg', 'mcg', 'g', 'UI', 'mEq', 'mmol', 'ml', 'gotas'];
const str = (x) => (x == null ? '' : String(x));
const FACT = { g: 1000, mg: 1, mcg: 0.001, 'µg': 0.001, ug: 0.001, ng: 0.000001 };
const unitKey = (u) => { const k = str(u).trim().toLowerCase().replace('μ', 'µ'); return k === 'µg' || k === 'ug' || /^microgramos?$/.test(k) ? 'mcg' : /^miligramos?$/.test(k) ? 'mg' : k; };

/** «1,5» → 1.5 · «1.000» → 1000 (punto de miles si hay 3 cifras detrás) · nada → NaN */
export function parseNum(s) {
  if (typeof s === 'number') return s; // v2.120.0: un número ya es un número (0.025 no son «25» con punto de miles)
  let t = str(s).trim().replace(/\s+/g, '');
  if (!t) return NaN;
  if (/^[1-9]\d{0,2}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  return Number(t.replace(',', '.'));
}
/** Cambia de unidad (solo mg / mcg / g entre sí). null si no se puede. */
export function convert(v, from, to) {
  const a = unitKey(from), b = unitKey(to);
  if (a === b) return v;
  if (FACT[a] != null && FACT[b] != null) return (v * FACT[a]) / FACT[b];
  return null;
}
/** Primera cantidad de un texto: «1 g», «máx 500 mg/dosis», «4000 UI» → {v, unit} */
export function parseAmount(text) {
  const m = str(text).match(/(\d+(?:[.,]\d+)?)\s*(mg|mcg|µg|μg|ug|g|UI|U|mEq|mmol|ml|mL|gotas)\b/i);
  if (!m) return null;
  return { v: parseNum(m[1]), unit: unitKey(m[2]) === 'u' ? 'ui' : unitKey(m[2]) };
}
const CONC_RE = /(\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:[.,]\d+)?)\s*(mg|mcg|µg|μg|ug|g|UI|mEq|mmol)\s*(?:\/\s*\d+(?:[.,]\d+)?\s*(?:mg|mcg|µg|μg|ug|g)\s*)?\/\s*(\d+(?:[.,]\d+)?)?\s*m[lL]\b/i;
const AMT_G = /(\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:[.,]\d+)?)\s*(mg|mcg|µg|μg|ug|g|UI|mEq|mmol)\b(?!\s*\/)/gi;
const VOL_G = /(?<![\/\d.,])(\d+(?:[.,]\d+)?)\s*m[lL]\b/g;
const P_CONT = [[/\bamp(olla)?s?\b|\bamp\./, 'ampolla'], [/\bvial(es)?\b/, 'vial'], [/\bjeringas?\b/, 'jeringa'], [/\bplumas?\b/, 'pluma'], [/\bbolsas?\b/, 'bolsa'],
  [/\bautoinyector/, 'autoinyector'], [/\bcarpule/, 'carpule'], [/\bfrascos?\b/, 'frasco']];
const P_SOLID = [[/\bcomp(rimidos?)?\b|\bcomp\./, 'comprimido'], [/\bc[aá]ps(ulas?)?\b/, 'cápsula'], [/\bsobres?\b/, 'sobre'], [/\bsup(ositorios?)?\b/, 'supositorio'], [/\bparches?\b/, 'parche']];
const P_LIQ = /\b(amp|ampollas?|vial(es)?|jeringas?|plumas?|bolsas?|carpule|autoinyector|frascos?|sol|soluci[oó]n|susp|suspensi[oó]n|jarabe|gotas|inyect\w*|perfus\w*|iny|ml)\b/;
/** Unidad para mostrar, como el Chuletario: µg, UI, mEq, mL */
export const showUnit = (u) => ({ mcg: 'µg', 'µg': 'µg', ug: 'µg', ui: 'UI', u: 'UI', meq: 'mEq', mmol: 'mmol', ml: 'mL', g: 'g', mg: 'mg', ng: 'ng' }[unitKey(u)] || str(u));
/**
 * Cantidad y volumen de una presentación (v1.46.0). Entiende «15 mg/3 ml amp», «amp. 500 mg/10 ml», «ampolla 10 ml 500 mg»,
 * «1 ampolla = 10 mL = 50 mg, 1 mL = 5 mg», «Ampollas 10 mL con 5 mg… (1 mL = 0,5 mg)», «jeringa 40 mg/0,4 ml», «lidocaína 2 % amp 10 ml»,
 * «100 mg/ml sol. oral» (solo concentración) y «vial 1 g» (inyectable sin volumen: noVol). Nunca inventa un volumen.
 * → { liquid, container, ml (volumen del envase, 0 si no se sabe), amount (en el envase o null), unit, perMl, noVol, text }
 */
export function presParse(p) {
  const t = str(p).replace(/μ/g, 'µ');
  const n = deacc(t);
  if (!t.trim()) return null;
  const container = P_CONT.find(([re]) => re.test(n))?.[1] || '';
  const solid = P_SOLID.find(([re]) => re.test(n))?.[1] || '';
  const liquidish = !solid && P_LIQ.test(n);
  let perMl = 0, unit = '', ml = 0, amount = null;
  const m = t.match(CONC_RE);
  if (m) {
    const a = parseNum(m[1]), v = m[3] ? parseNum(m[3]) : 0;
    unit = unitKey(m[2]);
    if (a > 0) {
      perMl = a / (v > 0 ? v : 1);
      if (v > 0 && (v !== 1 || /\/\s*1\s*m[lL]/.test(m[0]))) { ml = v; amount = a; }
      else { // «X mg/ml»: volumen del envase solo si está escrito aparte («… amp 10 ml»)
        const rest = t.replace(m[0], ' ');
        const vv = [...rest.matchAll(VOL_G)].map((x) => parseNum(x[1])).filter((x) => x > 0);
        if (vv.length && container) { ml = vv[0]; amount = perMl * ml; }
      }
    }
  }
  if (!perMl && !solid) {
    const pc = n.match(/(\d+(?:[.,]\d+)?)\s*%/);
    const vols = [...t.matchAll(VOL_G)].map((x) => parseNum(x[1])).filter((x) => x > 0);
    const amts = [...t.matchAll(AMT_G)].map((x) => ({ v: parseNum(x[1]), u: unitKey(x[2]) })).filter((x) => x.v > 0);
    if (amts.length && vols.length && liquidish) { amount = amts[0].v; unit = amts[0].u; ml = vols[0]; perMl = amount / ml; }
    else if (pc && vols.length && liquidish && parseNum(pc[1]) > 0) { perMl = parseNum(pc[1]) * 10; unit = 'mg'; ml = vols[0]; amount = perMl * ml; }
    else if (pc && liquidish && !amts.length && parseNum(pc[1]) > 0) { perMl = parseNum(pc[1]) * 10; unit = 'mg'; } // «2% amp» = 20 mg/mL (sin el volumen del envase)
    else if (amts.length && container) return { liquid: false, noVol: true, container, amount: amts[0].v, unit: amts[0].u, ml: 0, perMl: 0, text: '' };
  }
  if (perMl > 0) {
    const U = showUnit(unit);
    const small = unit === 'g' && perMl < 1; // «1 g/100 ml» → «1 mL = 10 mg» (no «0,01 g»)
    const one = `1 mL = ${fmt(small ? perMl * 1000 : perMl)} ${small ? 'mg' : U}`;
    const text = container && ml > 0 ? `1 ${container} = ${fmt(ml)} mL = ${fmt(amount)} ${U}${ml !== 1 ? `, ${one}` : ''}`
      : ml > 1 ? `${fmt(ml)} mL = ${fmt(amount)} ${U}, ${one}` : one;
    return { liquid: true, container, ml, amount, unit, perMl, noVol: false, text };
  }
  if (solid) {
    const mc = t.match(/(\d+(?:[.,]\d+)?)\s*(mg|mcg|µg|ug|g|UI)?\s*\/\s*\d+(?:[.,]\d+)?\s*(mg|mcg|µg|ug|g|UI)\b/i); // «875/125 mg» → el primero
    const a = mc ? [mc[0], mc[1], mc[2] || mc[3]] : t.match(/(\d+(?:[.,]\d+)?)\s*(mg|mcg|µg|ug|g|UI)\b/i);
    if (a) return { liquid: false, noVol: false, container: solid, amount: parseNum(a[1]), unit: unitKey(a[2]), ml: 0, perMl: 0, text: `1 ${solid} = ${fmt(parseNum(a[1]))} ${showUnit(a[2])}` };
  }
  return null;
}
/** Concentración de una presentación: «100 mg/ml» · «250 mg/5 ml» · «1 g/10 ml» → {perMl, unit} */
export function concOf(pres) {
  // v1.40.0: combinaciones «250 mg/62,5 mg/5 ml», «8 mg/40 mg/ml» → la del PRIMER componente (antes salía la del segundo)
  const m = str(pres).match(CONC_RE);
  if (!m) { const x = presParse(pres); return x?.liquid && x.perMl > 0 ? { perMl: x.perMl, unit: unitKey(x.unit) } : null; } // v1.46.0: «ampolla 10 ml 500 mg», «1 ampolla = 3 mL = 15 mg», «2 %»
  const amount = parseNum(m[1]);
  const ml = m[3] ? parseNum(m[3]) : 1;
  if (!(amount > 0) || !(ml > 0)) return null;
  return { perMl: amount / ml, unit: unitKey(m[2]) };
}
/** Número bonito en español: 300 · 7,5 · 0,25 (sin ceros de más) */
export function fmt(n) {
  if (!Number.isFinite(n)) return '';
  const d = n >= 100 ? 0 : n >= 10 ? 1 : n >= 1 ? 2 : 3;
  return String(Number(n.toFixed(d))).replace('.', ',');
}
export const hasPerKg = (r) => parseNum(r?.perKg) > 0;
/** Peso válido (kg): 0,3–200 */
export const validKg = (kg) => Number.isFinite(kg) && kg >= 0.3 && kg <= 200;

/**
 * Cálculo de una pauta con el peso. Devuelve null si la pauta no es por kg o no hay peso válido.
 * { perKg, unit, raw (sin tope), dose, capped, max {v, unit} | null, vol (ml) | null, conc }
 */
export function pedCalc(r, kg, pres = r?.pres) {
  const perKg = parseNum(r?.perKg);
  if (!(perKg > 0) || !validKg(kg)) return null;
  const unit = str(r.perKgUnit).trim() || 'mg';
  const raw = perKg * kg;
  let dose = raw, capped = false;
  const mx = parseAmount(r.max);
  const maxV = mx ? convert(mx.v, mx.unit, unit) : null;
  if (maxV != null && maxV > 0 && raw > maxV) { dose = maxV; capped = true; }
  const conc = concOf(pres);
  let vol = null;
  if (conc && unitKey(unit) !== 'ml') {
    const per = convert(conc.perMl, conc.unit, unit);
    if (per && per > 0) vol = dose / per;
  }
  return { perKg, unit, raw, dose, capped, max: maxV != null ? { v: maxV, unit } : null, vol, conc };
}

/** Texto de la dosis calculada: «300 mg (3 ml)» */
export const doseText = (c) => (c ? `${fmt(c.dose)} ${c.unit}${c.vol != null ? ` (${fmt(c.vol)} ml)` : ''}` : '');

/** Línea para el informe con la dosis calculada:
 *  «Paracetamol 100 mg/ml sol oral: 300 mg (3 ml) VO cada 6 h — 15 mg/kg, peso 20 kg» (+ «, dosis máxima» si se aplicó el tope) */
export function pedLine(name, r, kg) {
  const c = pedCalc(r, kg);
  if (!c) return textLine(name, r, kg); // v1.34.2: sin «Dosis por kg», con lo que diga el texto
  const head = [str(name).trim(), str(r.pres).trim()].filter(Boolean).join(' ');
  const dur = str(r.duration).trim();
  // v1.39.8: misma norma que calcLine (solo lo que hay que dar, sin mg/kg ni peso)
  const give = c.vol != null ? `${fmt(c.vol)} ml` : `${fmt(c.dose)} ${c.unit}`;
  const parts = [give, str(r.route).trim(), str(r.freq).trim(), dur ? (/^\d/.test(dur) ? `durante ${dur}` : dur) : ''].filter(Boolean);
  return `${head}${head ? ': ' : ''}${parts.join(' ')}`;
}

// ====================== Cálculo a partir del texto de la dosis (v1.34.2) ======================
// Para las pautas sin «Dosis por kg» (p. ej. las de la Guía de Aragón: «60 mg/kg/día», «0,2-0,5 mg/kg», «200 μg/kg»):
// se leen las dosis por kg del texto y se multiplican por el peso. Sin tope (la máxima no está en el texto):
// se avisa de comprobarla en la tabla por peso.
/** Resultado con el peso: «= 1200 mg/día» · «= 4–10 mg/dosis» (null si no hay peso o no hay dosis por kg en el texto) */
export function textCalc(text, kg) {
  if (!validKg(kg)) return null;
  const list = perKgInText(text);
  if (!list.length) return null;
  return list.map((x) => {
    const lo = x.lo * kg, hi = x.hi * kg;
    return { ...x, dlo: lo, dhi: hi, out: `${fmt(lo)}${hi !== lo ? `–${fmt(hi)}` : ''} ${x.unit}/${x.per}` };
  });
}
/** Línea para el informe con el cálculo del texto: «Paracetamol: 60 mg/kg/día → 1200 mg/día (peso 20 kg)» */
export function textLine(name, r, kg) {
  const c = textCalc(r?.text || r?.dose, kg);
  if (!c) return '';
  const head = [str(name).trim(), str(r.pres).trim()].filter(Boolean).join(' ');
  return `${head}${head ? ': ' : ''}${c.map((x) => `${x.src} → ${x.out}`).join('; ')} (peso ${fmt(kg)} kg)`;
}

// ====================== Calculadora de dosis (v1.37.0 → asistente v1.39.0) ======================
// Campo opcional `calc` en cada pauta (= una indicación o patología):
//   { amount: {lo, hi, usual?}, unit, per: 'kg/día'|'kg/dosis'|'kg/h'|'kg/min'|'dosis fija'|'tramos',
//     freqs: [h…] (permitidas; [] = no lo dice: se ofrecen todas, ninguna marcada), freq (habitual), once (dosis única),
//     maxDose, maxDay, duration, route, presPref (presentación preferida),
//     brackets: [{fromKg, toKg, dose, unit, freq, gt, lt}] (dosis por tramos de peso: con el peso se elige el tramo) }
// Compatible con perKg/perKgUnit/max (v1.32.0) y con las dosis por kg del texto: calcListOf()/calcOf() dan siempre
// el mismo objeto. Nunca se inventan dosis ni máximas: solo lo que dice el texto, la tabla o el editor.
export const CALC_UNITS = ['mg', 'mcg', 'g', 'ng', 'UI', 'mEq', 'mmol', 'ml', 'gotas'];
export const CALC_PER = ['kg/día', 'kg/dosis', 'kg/h', 'kg/min', 'dosis fija'];
export const CALC_FREQS = [1, 2, 3, 4, 6, 8, 12, 24, 48];
/** Frecuencias que se ofrecen cuando la pauta no dice ninguna */
export const COMMON_FREQS = [4, 6, 8, 12, 24];
const PER_OF = { día: 'kg/día', dosis: 'kg/dosis', h: 'kg/h', min: 'kg/min' };
const cleanUnit = (u) => {
  const k = unitKey(u);
  if (k === 'ui' || k === 'u') return 'UI';
  if (k === 'meq') return 'mEq';
  if (k === 'gota' || k === 'gotas') return 'gotas';
  return CALC_UNITS.includes(k) ? k : '';
};
const deacc = (s) => str(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/μ/g, 'µ');
const NUMW = { una: 1, un: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6 };
const numw = (s) => NUMW[s] ?? parseNum(s);
const W = '(\\d|una|uno|un|dos|tres|cuatro|seis)';

/** Frecuencias en horas: «cada 8 h» → [8] · «cada 6-8 horas» → [6, 8] · «c/12h» · «/8 h» · «3 veces al día» → [8] ·
 *  «en 2-3 dosis» → [8, 12] · «repartido en 3 tomas» → [8] · «1 vez al día» → [24] · «1 ó 2 dosis al día» → [12, 24] */
export function freqHours(text) {
  const t = deacc(text).replace(/\bó\b/g, 'o');
  const out = new Set();
  for (const m of t.matchAll(/(?:cada|c\/|\/)\s*(\d+(?:[.,]\d+)?)(?:\s*(?:-|–|a|o)\s*(\d+(?:[.,]\d+)?))?\s*(?:h\b|hrs?\b|horas?\b)/g)) {
    const a = parseNum(m[1]), b = m[2] ? parseNum(m[2]) : a;
    const lo = Math.min(a, b), hi = Math.max(a, b);
    for (const h of COMMON_FREQS) if (h >= lo && h <= hi) out.add(h);
    for (const h of [lo, hi]) if (h > 0 && h <= 48) out.add(h);
  }
  const times = (a, b) => { const x = numw(a), y = b ? numw(b) : x; for (let n = Math.min(x, y); n <= Math.max(x, y); n++) if (n >= 1 && n <= 12 && Number.isInteger(24 / n)) out.add(24 / n); }; // v2.123.0: sin «cada 4,8 h»
  for (const m of t.matchAll(new RegExp(`(?<![\\d.,])${W}(?:\\s*(?:-|–|a|o|y)\\s*${W})?\\s*(?:veces|vez|tomas?|dosis)\\s*(?:al|\\/|por|cada|a|en el)\\s*dia`, 'g'))) times(m[1], m[2]);
  for (const m of t.matchAll(new RegExp(`\\b(?:en|repartid[oa]s?\\s+en|dividid[oa]s?\\s+en|administrad[oa]s?\\s+en)\\s+${W}(?:\\s*(?:-|–|a|o|y)\\s*${W})?\\s*(?:veces|tomas?|dosis)\\b`, 'g'))) times(m[1], m[2]);
  if (/\b(una vez al dia|cada dia|al dia en una|diari[oa]s?)\b/.test(t)) out.add(24);
  return [...out].filter((h) => h > 0).sort((a, b) => a - b);
}
const onceIn = (text) => /\b(dosis|toma) unica\b|\bunica (dosis|toma)\b|\bdosis de carga\b/.test(deacc(text));

/** Saneado de `calc` (datos guardados o importados). null si no sirve para calcular. */
export function normCalc(c) {
  if (!c || typeof c !== 'object') return null;
  const brackets = normBrackets(c.brackets);
  const lo = parseNum(c.amount?.lo ?? c.lo ?? (typeof c.amount === 'object' ? '' : c.amount)), hiRaw = parseNum(c.amount?.hi ?? c.hi);
  const hi = hiRaw > 0 ? hiRaw : lo;
  let per = CALC_PER.includes(c.per) ? c.per : null;
  if (!(lo > 0) || !per) { if (!brackets.length) return null; per = 'tramos'; }
  const unit = cleanUnit(c.unit) || (brackets[0]?.unit && cleanUnit(brackets[0].unit)) || 'mg';
  const freqs = [...new Set((Array.isArray(c.freqs) ? c.freqs : []).map(Number).filter((h) => h > 0 && h <= 48))].sort((a, b) => a - b);
  const f = Number(c.freq);
  const out = { amount: per === 'tramos' ? { lo: 0, hi: 0 } : { lo: Math.min(lo, hi), hi: Math.max(lo, hi) }, unit, per, freqs, freq: freqs.includes(f) ? f : (freqs.length === 1 ? freqs[0] : null) };
  if (!out.freq && f > 0 && f <= 48) { out.freqs = [...new Set([...freqs, f])].sort((a, b) => a - b); out.freq = f; }
  const us = parseNum(c.amount?.usual ?? c.usual);
  if (us > 0 && per !== 'tramos') out.amount.usual = us; // v1.39.7: la habitual puede ser tuya, aunque salga del rango de la guía
  if (c.once) { out.once = true; out.freqs = []; out.freq = null; }
  for (const k of ['maxDose', 'maxDay', 'duration']) { const v = str(c[k]).replace(/\s+/g, ' ').trim().slice(0, 60); if (v) out[k] = v; }
  const route = str(c.route).replace(/\s+/g, ' ').trim().slice(0, 30); if (route) out.route = route;
  const pp = str(c.presPref).replace(/\s+/g, ' ').trim().slice(0, 160); if (pp) out.presPref = pp;
  // v1.40.0: frecuencia que no son horas («cada 20 min (3 tandas)», «repetir a los 5-15 min»): solo se muestra y se copia
  const ft = str(c.freqText).replace(/\s+/g, ' ').trim().slice(0, 100); if (ft && !out.freq && !out.once) out.freqText = ft;
  if (brackets.length) out.brackets = brackets;
  return out;
}
function normBrackets(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const b of list) {
    if (!b || typeof b !== 'object') continue;
    const from = parseNum(b.fromKg), to = parseNum(b.toKg), dose = parseNum(b.dose);
    if (!(dose > 0) || (!(from >= 0) && !(to > 0))) continue;
    const x = { fromKg: from >= 0 ? from : 0, toKg: to > 0 ? to : null, dose, unit: str(b.unit).trim().slice(0, 12) || 'mg' };
    const fq = Number(b.freq); if (fq > 0 && fq <= 48) x.freq = fq;
    if (b.gt) x.gt = true;
    if (b.lt) x.lt = true;
    if (x.toKg != null && x.toKg < x.fromKg) continue;
    out.push(x);
  }
  return out.sort((a, b) => a.fromKg - b.fromKg).slice(0, 12);
}
/** Tramo de peso que corresponde a un peso (null si ninguno) */
export function bracketFor(c, kg) {
  if (!c?.brackets?.length || !validKg(kg)) return null;
  return c.brackets.find((b) => (b.gt ? kg > b.fromKg : kg >= b.fromKg) && (b.toKg == null || (b.lt ? kg < b.toKg : kg <= b.toKg))) || null;
}
export const bracketTxt = (b) => `${b.toKg == null ? `${b.gt ? '>' : '≥'} ${fmt(b.fromKg)}` : b.fromKg > 0 ? `${fmt(b.fromKg)}–${fmt(b.toKg)}` : `${b.lt ? '<' : '≤'} ${fmt(b.toKg)}`} kg`;

// ---------- Lector del texto de la dosis ----------
const UNIT = '(microgramos?|miligramos?|mg|mcg|µg|ug|ng|g|UI|U|mEq|mmol|ml|gotas?)';
// «40-90 mg/kg/día» · «40 a 50 mg por kg y día» · «10 mg/kg/8 h» · «0,1 UI/kg/h» · «5-20 µg/kg/min» · «1,5 mg/kg/toma» · «200 μg/kg»
const KG_RE = new RegExp(`(\\d+(?:[.,]\\d+)?)((?:\\s*(?:-|–|a)\\s*\\d+(?:[.,]\\d+)?)*)\\s*${UNIT}\\s*(?:\\/|por|x)\\s*kg\\b` +
  `(?:\\s*(?:\\/|al|y|por|cada|de|a la)?\\s*(d[ií]as?\\b|d\\b|24\\s*h(?:oras)?\\b|dosis\\b|toma\\b|(\\d+(?:[.,]\\d+)?)\\s*h(?:oras)?\\b|h(?:ora)?\\b|min(?:uto)?\\b|%))?`, 'gi');
/** Dosis por kg del texto, con su posición: [{lo, hi, unit, per, freq, index, end, src}] (sin las que son máximas) */
// v2.122.0: notación de las fichas técnicas «2 mg.kg-1», «0,6 mg kg⁻¹», «µg.kg-1.min-1», «50 UI anti-Xa por kg» → «/kg», «/min»
export const kgNotation = (t) => str(t).replace(/μ/g, 'µ')
  .replace(/\s*[.·]?\s*kg\s*(?:-|−|⁻)\s*(?:1|¹)(?!\d)/gi, '/kg').replace(/\s*[.·]?\s*(min|h)\s*(?:-|−|⁻)\s*(?:1|¹)(?!\d)/gi, '/$1')
  .replace(/\b(UI|U)\s+anti-?\s*Xa\b/gi, '$1')
  .replace(/(\/\s*kg|por\s+kg)\s+de\s+peso(?:\s+corporal)?/gi, '$1') // «mg/kg de peso corporal por hora» → «mg/kg por hora»
  .replace(/(\/\s*kg)\s+(?:por|a la|cada)\s+hora\b/gi, '$1/h').replace(/(\/\s*kg)\s+(?:por|al|cada)\s+minuto\b/gi, '$1/min')
  .replace(/(\/\s*kg)(\s+como\s+dosis\s+(?:individual|[uú]nica)|\s+por\s+(?:dosis|toma))/gi, '$1/dosis$2'); // «7-10 mg/kg como dosis individual»
function kgMatches(text) {
  const t = kgNotation(text);
  const out = [];
  for (const m of t.matchAll(KG_RE)) {
    const nums = [m[1], ...(m[2].match(/\d+(?:[.,]\d+)?/g) || [])].map(parseNum).filter((n) => n > 0);
    if (!nums.length) continue;
    const before = deacc(t.slice(Math.max(0, m.index - 22), m.index));
    if (/(m[aá]x\w*\.?|superar|sobrepasar|≤|hasta un)\s*:?\s*(de\s*)?(los\s*)?$/.test(before)) continue; // es una máxima
    const sfx = deacc(m[4] || '');
    let per = 'dosis', freq = null;
    if (sfx === '%') per = '%';
    else if (/^(dias?|d|24\s*h(oras)?)$/.test(sfx)) per = 'día'; // v2.47.0: «dosis» no es «d»
    else if (m[5]) { freq = parseNum(m[5]); if (freq === 24) { per = 'día'; freq = null; } }
    else if (/^h/.test(sfx)) per = 'h';
    else if (/^min/.test(sfx)) per = 'min';
    out.push({ lo: Math.min(...nums), hi: Math.max(...nums), unit: cleanUnit(m[3]), per, freq, index: m.index, end: m.index + m[0].length, src: m[0].trim() });
  }
  // v2.120.0: «0,1 ml/kg de solución 1:10.000 (10 µg/kg)»: los ml dependen de la dilución; si el texto da la dosis en masa, manda esa
  if (out.some((x) => x.unit !== 'ml' && x.unit !== 'gotas') && out.some((x) => x.unit === 'ml') && /\d\s*:\s*\d|soluci[oó]n|diluid|\(/i.test(t)) return out.filter((x) => x.unit !== 'ml');
  return out;
}
/** Dosis por kg que aparecen en un texto (v1.34.2): [{lo, hi, unit, per: 'día'|'dosis'|'h'|'min', src}] */
export function perKgInText(text) {
  return kgMatches(text).filter((x) => x.per !== '%' && x.unit).map(({ lo, hi, unit, per, src }) => ({ lo, hi, unit, per, src }));
}
/** Máximas que dice el texto. Solo las que dicen si son por toma o por día; «máx 12 mg» sin más solo cuenta como
 *  máxima por toma si la dosis es por toma (kg/dosis o fija). Nunca se suponen. */
const MAX_RE = /(?:dosis\s+m[aá]xima(?:\s+de)?|m[aá]x(?:\.|imo|ima)?(?:\s+de)?|sin\s+(?:superar|sobrepasar)(?:\s+(?:los|las))?|no\s+(?:superar|sobrepasar)(?:\s+(?:los|las))?|≤)\s*:?\s*(\d+(?:[.,]\d+)*)\s*(mg|mcg|µg|μg|ng|g|UI|mEq|mmol|ml)\b(?!\s*\/\s*kg)\s*(?:\/\s*|al\s+|por\s+|cada\s+|en\s+|a\s+la\s+)?(d[ií]a|24\s*h|dosis|toma)?/gi;
function maxesInText(text, per = '') {
  const out = {};
  for (const m of str(text).matchAll(MAX_RE)) {
    const v = `${m[1]} ${cleanUnit(m[2]) || m[2]}`;
    let k = m[3] ? (/^(d[ií]a|24)/i.test(m[3]) ? 'maxDay' : 'maxDose') : (per === 'kg/dosis' || per === 'dosis fija' ? 'maxDose' : '');
    if (!k) continue;
    if (out[k] && out[k] !== v) return { ambiguous: true };
    out[k] = v;
  }
  return out;
}
/** Campo «máx» de la pauta (plantilla): «4 g/día · < 50 kg…» → maxDay · «4.500 mg» → maxDose si la dosis es por toma */
function maxField(s, per) {
  const first = str(s).split(/[·;(]/)[0].trim();
  if (!first || /\/\s*kg/i.test(first)) return {};
  const a = first.match(/^(?:m[aá]x\w*\.?\s*:?\s*)?(\d+(?:[.,]\d+)*)\s*(mg|mcg|µg|μg|ng|g|UI|mEq|mmol|ml)\b\s*(.*)$/i);
  if (!a) return {};
  const v = `${a[1]} ${cleanUnit(a[2]) || a[2]}`, rest = deacc(a[3]);
  if (/^(\/\s*|al |en |por )?(dia|24\s*h)/.test(rest)) return { maxDay: v };
  if (/^(\/\s*|por )?(dosis|toma)/.test(rest)) return { maxDose: v };
  return per === 'kg/dosis' || per === 'dosis fija' ? (rest ? {} : { maxDose: v }) : {};
}
const durationIn = (text) => { const m = str(text).match(/(?:durante|x)\s+(\d+(?:\s*(?:[-–]|a)\s*\d+)?\s*(?:d[ií]as?|semanas?|meses?))/i); return m ? m[1].replace(/\s+a\s+/, '-') : ''; };

// Tramos de peso: «< 10 kg: 2,5 ml; 10-20 kg: 5 ml; > 20 kg: 10 ml» · «10 mg (> 40 kg); 5 mg (13-40 kg)»
const DUNIT = '(mg|mcg|µg|g|UI|ml|gotas|comp\\w*|sobres?|sup\\w*|puls\\w*|inh\\w*|amp\\w*)';
const KGB = '(?:(<|≤|menos de|hasta)\\s*(\\d+(?:[.,]\\d+)?)|(>|≥|mas de|más de|mayores? de|a partir de)\\s*(\\d+(?:[.,]\\d+)?)|(?:de\\s+)?(\\d+(?:[.,]\\d+)?)\\s*(?:-|–|a)\\s*(\\d+(?:[.,]\\d+)?))\\s*kg';
const BR1 = new RegExp(`${KGB}\\s*\\)?\\s*[:=→,]?\\s*(\\d+(?:[.,]\\d+)?)\\s*${DUNIT}(?!\\s*\\/\\s*kg)`, 'gi');
const BR2 = new RegExp(`(\\d+(?:[.,]\\d+)?)\\s*${DUNIT}(?!\\s*\\/\\s*kg)\\s*\\(\\s*(?:si\\s+)?${KGB}\\s*\\)`, 'gi');
function bracketsIn(text) {
  const t = str(text).replace(/μ/g, 'µ');
  const mk = (lt, ltv, gt, gtv, a, b, dose, unit, idx) => {
    const x = lt ? { fromKg: 0, toKg: parseNum(ltv), lt: /^<|menos/.test(lt) } : gt ? { fromKg: parseNum(gtv), toKg: null, gt: /^>|mas|más|mayor/.test(gt) } : { fromKg: parseNum(a), toKg: parseNum(b) };
    const u = deacc(unit);
    x.dose = parseNum(dose);
    x.unit = /^comp/.test(u) ? 'comp' : /^sob/.test(u) ? 'sobre' : /^sup/.test(u) ? 'sup' : /^puls/.test(u) ? 'puls' : /^inh/.test(u) ? 'inh' : /^amp/.test(u) ? 'amp' : cleanUnit(unit) || unit;
    const tail = t.slice(idx, idx + 60).split(/[;\n]/)[0];
    const fr = freqHours(tail);
    if (fr.length === 1) x.freq = fr[0];
    return x;
  };
  const list = [];
  for (const m of t.matchAll(BR1)) list.push(mk(m[1], m[2], m[3], m[4], m[5], m[6], m[7], m[8], m.index));
  if (list.length < 2) { list.length = 0; for (const m of t.matchAll(BR2)) list.push(mk(m[3], m[4], m[5], m[6], m[7], m[8], m[1], m[2], m.index)); }
  return list.length >= 2 ? normBrackets(list) : [];
}

/** Etiqueta de un trozo de texto: «Neumonía: 90 mg/kg/día…» → «Neumonía» · «Menores de 6 meses a 10 mg/kg» → «Menores de 6 meses» */
function labelOf(prefix, scope) {
  const strip = (x) => str(x).replace(/\([^)]*\)?/g, ' ').replace(/\s+/g, ' ').replace(/^[\s,;:.+·\-–]+|[\s,;:.+·\-–(]+$/g, '')
    .replace(/\b(a|en)?\s*(dosis|dosificad[oa])\s*(de|:)?\s*$/i, '').replace(/\b(a|con|de)\s*$/i, '')
    .replace(/^(y|o|e|después|despues|y después|luego)\s+/i, '').replace(/^(en|para)\s+(el|la|los|las)?\s*/i, '').trim();
  let l = strip(prefix);
  if (l.length > 48) l = strip(l.split(/[,:]/).filter((x) => x.trim().length >= 3).pop() || l);
  if (l.length > 48) l = `${l.slice(0, 46).replace(/\s+\S*$/, '')}…`;
  if (l.length >= 3) return l[0].toUpperCase() + l.slice(1);
  return str(scope).split(/[,;.(]/)[0].trim().slice(0, 48);
}

/**
 * Cálculos de un texto. Varias dosis por kg en un mismo texto → varios cálculos (con su etiqueta).
 * opts = { freqText (campo frecuencia), max (campo máx), duration }.
 * Devuelve [{ label, calc, sure }]; sure = se entiende sin duda (para la migración silenciosa).
 */
export function calcsFromText(text, { freqText = '', max = '', duration = '' } = {}) {
  const t = str(text).replace(/μ/g, 'µ');
  const all = kgMatches(t);
  const list = all.filter((x) => x.per !== '%' && x.unit);
  const extraF = freqHours(freqText);
  if (!list.length) {
    const br = bracketsIn(`${t} ${str(freqText)}`);
    if (!br.length) return fixedFromText(t, { freqText, max, duration });
    const freqs = [...new Set([...br.map((b) => b.freq).filter(Boolean), ...extraF])].sort((a, b) => a - b);
    const calc = normCalc({ per: 'tramos', brackets: br, unit: br[0].unit, freqs, freq: freqs.length === 1 ? freqs[0] : null, duration: duration || durationIn(t), once: onceIn(t) });
    return calc ? [{ label: '', calc, sure: false }] : [];
  }
  const one = list.length === 1;
  // límites de cada trozo: frases, «;», «+», saltos de línea
  const seps = [...t.matchAll(/[;\n+]|\.(?=\s+[A-ZÁÉÍÓÚÑ¿¡<>])|,\s+(?=\d)/g)].map((m) => m.index);
  const out = [];
  list.forEach((x, i) => {
    const sepBefore = Math.max(-1, ...seps.filter((s) => s < x.index));
    const prevEnd = i ? list[i - 1].end : 0;
    const start = Math.max(prevEnd, sepBefore + 1);
    const nextStart = i < list.length - 1 ? list[i + 1].index : t.length;
    const sepAfter = seps.find((s) => s >= x.end && s < nextStart);
    const scope = one ? t : t.slice(x.index, sepAfter ?? nextStart);
    const label = one ? '' : labelOf(t.slice(start, x.index), t.slice(x.index, sepAfter ?? nextStart));
    const per = PER_OF[x.per];
    let freqs = x.freq ? [x.freq] : freqHours(scope);
    if (!freqs.length && one) freqs = extraF;
    const once = !freqs.length && (onceIn(scope) || (one && onceIn(freqText)));
    // «máx 12 mg» sin «por toma/día» solo es por toma si la dosis es por toma y sin frecuencia (dosis única o «repetir»)
    const mper = per === 'kg/dosis' && !freqs.length ? per : '';
    const mx = { ...maxField(max, mper), ...maxesInText(scope, mper) };
    const calc = normCalc({ amount: { lo: x.lo, hi: x.hi }, unit: x.unit, per, freqs, freq: freqs.length === 1 ? freqs[0] : null,
      maxDose: mx.maxDose, maxDay: mx.maxDay, duration: duration || durationIn(scope), once });
    if (!calc) return;
    const sure = one && all.length === 1 && !mx.ambiguous && (per !== 'kg/día' || freqs.length > 0);
    out.push({ label, calc, sure });
  });
  // sin repetir (misma dosis, unidad, por y frecuencias)
  const seen = new Set();
  return out.filter((o) => { const k = JSON.stringify([o.calc.amount, o.calc.unit, o.calc.per, o.calc.freqs]); if (seen.has(k)) return false; seen.add(k); return true; });
}
/** v2.123.0: dosis fija al principio del texto («6 mg», «0,4-0,8 mg», «1 g c/6-8 h · máx 4 g/día», «300 µg»): la calculadora
 *  la pasa a mL o a comprimidos. No: dosis al día o por hora (el reparto lo decide quien prescribe), en mL o gotas (dependen
 *  de la presentación), ni textos que no empiezan por la dosis. */
const FIX_RE = new RegExp(`^\\s*(?:(?:dosis(?:\\s+(?:de carga|inicial|recomendada|habitual))?|de carga|inicial|1\\s*(?:º|er|\\.er)\\s*bolo|bolo(?:\\s+iv)?(?:\\s+de)?|perfusi[oó]n intravenosa(?:\\s+de)?|la dosis recomendada es(?:\\s+de)?|ataque agudo)\\s*:?\\s*)?(\\d+(?:[.,]\\d+)*)(?:\\s*(?:-|–|a)\\s*(\\d+(?:[.,]\\d+)*))?\\s*${UNIT}(?![a-zñ])`, 'i');
function fixedFromText(t, { freqText = '', max = '', duration = '' } = {}) {
  const m = t.match(FIX_RE);
  if (!m) return [];
  const unit = cleanUnit(m[3]);
  if (!unit || unit === 'ml' || unit === 'gotas') return [];
  const after = deacc(t.slice(m[0].length, m[0].length + 40));
  if (/^\s*(\/\s*(dia|d\b|24|h\b|hora|min\b|minuto|kg|m2|ml|l\b|bolo)|por\s+(dia|kg|hora|minuto|m2)|al\s+dia|diari|cada\s+24|en\s+\d+\s*(tomas|dosis|veces)|x\s*kg)/.test(after)) return []; // «1 mg/3-5 min» sí (repetir)
  const lo = parseNum(m[1]), hi = m[2] ? parseNum(m[2]) : lo;
  if (!(lo > 0) || !(hi >= lo) || hi > lo * 20) return [];
  let freqs = freqHours(t); if (!freqs.length) freqs = freqHours(freqText);
  const mx = { ...maxField(max, 'dosis fija'), ...maxesInText(t.slice(m[0].length), 'dosis fija') };
  const calc = normCalc({ amount: { lo, hi }, unit, per: 'dosis fija', freqs, freq: freqs.length === 1 ? freqs[0] : null,
    maxDose: mx.maxDose, maxDay: mx.maxDay, duration: duration || durationIn(t), once: !freqs.length && onceIn(t) });
  return calc ? [{ label: '', calc, sure: false }] : [];
}
/** `calc` a partir del texto (migración y «Rellenar desde el texto»): el primero. { calc, sure } | null */
export function calcFromText(text, opts = {}) {
  const l = calcsFromText(text, opts);
  if (!l.length) return null;
  return { calc: l[0].calc, sure: l.length === 1 && l[0].sure };
}
const regText = (r) => str(r?.text).trim() || str(r?.dose).trim();
const regOpts = (r) => ({ freqText: str(r?.text).trim() ? '' : str(r?.freq), max: r?.max, duration: str(r?.duration) });
/** `calc` leído de los campos de una pauta (texto de la dosis, o dosis + frecuencia + máx de la plantilla) */
export const calcFromReg = (r) => calcFromText(regText(r), regOpts(r));
/** Vía de una pauta para el resultado (VO, IV, IM…) */
export function routeOf(r, c) {
  const v = str(c?.route).trim() || str(r?.route).trim();
  if (v && v.length <= 14) return v;
  const t = str(r?.type).trim();
  if (/^(VO|IV|IM|SC|SL|VR|IO|Intranasal|Nebulizado|Inhalada|Rectal|Bolo|Perfusión)$/i.test(t)) return t === 'Bolo' ? 'IV' : t === 'Perfusión' ? 'IV' : t;
  return v ? v.split(/[\s(,;]+/)[0] : '';
}

/** Descripción corta de un cálculo: «80–90 mg/kg/día cada 8 h, máx 1 g/toma» */
export function calcDesc(c) {
  if (!c) return '';
  if (c.per === 'tramos') return `Por tramos de peso: ${c.brackets.map((b) => `${bracketTxt(b)} → ${fmt(b.dose)} ${b.unit}${b.freq ? ` c/${fmt(b.freq)} h` : ''}`).join('; ')}`;
  const a = `${fmt(c.amount.lo)}${c.amount.hi > c.amount.lo ? `–${fmt(c.amount.hi)}` : ''} ${c.unit}${c.per === 'dosis fija' ? '' : `/${c.per}`}`;
  const f = c.per === 'kg/h' || c.per === 'kg/min' ? '' : c.once ? 'dosis única' : c.freqs.length ? `cada ${c.freqs.map(fmt).join('-')} h` : '';
  const mx = [c.maxDose ? `máx ${c.maxDose}/toma` : '', c.maxDay ? `máx ${c.maxDay}/día` : ''].filter(Boolean).join(', ');
  return [[a, f].filter(Boolean).join(' '), mx].filter(Boolean).join(', ') + (c.duration ? ` durante ${c.duration}` : '');
}
/**
 * Cálculos de una pauta: [{ key, label, c }]. El campo calc (revisado o automático), o perKg (v1.32.0), o el texto
 * (varias dosis por kg en el texto → varios, con su etiqueta). [] si no es por peso.
 */
export function calcListOf(r) {
  if (!r) return [];
  const id = r.id || 'r';
  const c = normCalc(r.calc);
  if (c) return [{ key: id, label: '', c: withDef({ ...c, src: 'calc', auto: !!r.calcAuto }, r, 0) }];
  const pk = parseNum(r.perKg);
  if (pk > 0) {
    const freqs = freqHours(`${str(r.freq)} ${str(r.text)}`);
    const mx = parseAmount(r.max);
    const x = normCalc({ amount: { lo: pk, hi: pk }, unit: r.perKgUnit || 'mg', per: 'kg/dosis', freqs, freq: freqs.length === 1 ? freqs[0] : null,
      maxDose: mx ? `${mx.v} ${mx.unit}` : '', duration: r.duration });
    return x ? [{ key: id, label: '', c: withDef({ ...x, src: 'perKg', auto: false }, r, 0) }] : [];
  }
  if (r.calcAuto === false) return []; // quitado a mano en el editor
  return calcsFromText(regText(r), regOpts(r)).map((x, i) => ({ key: i ? `${id}~${i}` : id, label: x.label, c: withDef({ ...x.calc, src: 'text', auto: true }, r, i) }));
}
/** v1.39.7: dosis predeterminada tuya (r.calcDef = { "0": 15, "1": 20 }, por nº de cálculo de la pauta): pasa a ser la
 *  habitual. c.guideUsual = la habitual de la guía o del editor (para «Volver a la de la guía»). */
function withDef(c, r, i) {
  if (c.per === 'tramos') return c;
  c.guideUsual = c.amount.usual || null;
  const v = parseNum(r?.calcDef?.[i]);
  if (v > 0) { c.amount = { ...c.amount, usual: v }; c.userDef = true; }
  return c;
}
/** Cálculo efectivo de una pauta (el primero). null si no es por peso. */
export function calcOf(r) { return calcListOf(r)[0]?.c || null; }
export const needsKg = (c) => !!c && c.per !== 'dosis fija';
/** Por qué una pauta no se puede calcular (para el informe y la ficha). '' si se calcula o no es por peso. */
export function noCalcReason(r) {
  if (!r || calcListOf(r).length) return '';
  if (str(r.noCalc).trim()) return str(r.noCalc).trim(); // v1.40.0: motivo guardado (Guía de Aragón: por edad, en pulsaciones…)
  const t = deacc([regText(r), r.freq].join(' '));
  const m = deacc(r.max);
  if (/\/\s*m\s*[2²]\b|\bm2\b|superficie corporal/.test(t)) return 'Dosis por superficie corporal (mg/m²)';
  if (/tablas? por peso/.test(t)) return 'Solo en la tabla por peso (imagen)';
  if (/(anos|meses|lactantes)\b/.test(t) && /\d\s*(mg|ml|comp|gotas|puls|sobres?|mcg|µg|inh)\b/.test(t) && !/\/\s*kg/.test(t)) return 'Dosis fija por edad (sin peso)';
  if (r.calcAuto === false) return 'Cálculo quitado a mano';
  if (/kg\s*\/\s*%|%\s*(de\s*)?s\.?c\.?q/.test(`${t} ${m}`)) return 'Necesita otro dato (% de superficie quemada)';
  if (/(m[aá]x\w*|≤|superar)[^/]{0,20}\/\s*kg/.test(t)) return 'La dosis por kg es la máxima, no la pauta';
  if (!/\/\s*kg|por kg/.test(t) && /\/\s*kg/.test(m)) return 'La dosis por kg está en «máx», no en la pauta';
  if (/\/\s*kg|por kg/.test(t)) return 'Dosis por kg que no se entiende';
  if (/\bkg\b/.test(`${t} ${m}`)) return 'Dosis fija según el peso (un solo tramo)';
  return '';
}
/** ¿La pauta se resuelve con una tabla (mg/m², por edad, solo tabla)? → «Dosis por tramos: ver tabla por peso» */
export const tableOnly = (r) => /superficie|edad|tabla/.test(noCalcReason(r));

/** Presentaciones útiles para la calculadora: líquidos con concentración y formas sólidas con dosis por unidad */
export function presOptions(list) {
  const out = [];
  for (const p of (Array.isArray(list) ? list : [])) {
    const conc = concOf(p);
    if (conc) {
      const o = { p, kind: 'liq', perMl: conc.perMl, unit: conc.unit === 'ui' ? 'UI' : conc.unit };
      const gpm = dropsPerMl(p); if (gpm) o.drops = gpm; // v2.47.0: gotas (1 ml = 20 gotas si no dice otra cosa)
      out.push(o); continue;
    }
    // v1.40.0: «500 mg/125 mg comp.», «250/100 mg comp.» → la cantidad del PRIMER componente
    const mc = str(p).match(/(\d+(?:[.,]\d+)?)\s*(mg|mcg|µg|μg|g|UI)?\s*\/\s*\d+(?:[.,]\d+)?\s*(mg|mcg|µg|μg|g|UI)\b(?!\s*\/)/i);
    const m = mc ? [mc[0], mc[1], mc[2] || mc[3]] : str(p).match(/(\d+(?:[.,]\d+)?)\s*(mg|mcg|µg|μg|g|UI)\b(?!\s*\/)/i);
    const form = str(p).toLowerCase();
    const solid = form.match(/\b(comp|comprimidos?|cáps|caps|cápsulas?|capsulas?|sobres?|sup|supositorios?|grageas?|tabletas?)\b/);
    if (m && solid) {
      const w = solid[1];
      const name = /^comp|^tab|^grag/.test(w) ? 'comp' : /^c[aá]ps/.test(w) ? 'cáps' : /^sob/.test(w) ? 'sobre' : 'sup';
      out.push({ p, kind: 'unit', amount: parseNum(m[1]), unit: unitKey(m[2]) === 'ui' ? 'UI' : unitKey(m[2]), form: name, half: name === 'comp' && !/(recubierto|liberaci|retard|gastrorresist|bucodispers)/.test(form) });
    }
  }
  return out;
}
/** v2.47.0: gotas por ml de una presentación en gotas («1 ml = 20 gotas»; si no lo dice, 20) o 0 si no es en gotas */
export function dropsPerMl(p) {
  const t = str(p).toLowerCase();
  if (!/\bgotas?\b/.test(t)) return 0;
  const m = t.match(/(\d+)\s*gotas?\s*(?:=|equivalen a|por)\s*1\s*ml/) || t.match(/1\s*ml\s*(?:=|equivale a)\s*(\d+)\s*gotas?/);
  const n = m ? Number(m[1]) : 20;
  return n > 0 && n < 100 ? n : 20;
}
/** Cantidad por kg elegida: 'min' | 'usual' | 'mid' | 'max' o un número */
export function pickAmount(c, level = 'usual') {
  const { lo, hi, usual } = c.amount;
  if (typeof level === 'number' && level > 0) return level; // v1.39.7: dosis escrita a mano (puede salir del rango)
  if (level === 'min') return lo;
  if (level === 'max') return hi;
  if (level === 'usual' && usual) return usual;
  return (lo + hi) / 2;
}
/** Nivel por defecto: la habitual si la hay; si no, la media del rango */
export const defaultLevel = (c) => (c?.amount?.usual ? 'usual' : 'mid');
const toUnit = (txt, unit) => { const a = parseAmount(txt); if (!a) { const n = parseNum(txt); return n > 0 ? n : null; } return convert(a.v, a.unit === 'ui' ? 'UI' : a.unit, unit) ?? (unitKey(a.unit) === unitKey(unit) ? a.v : null); };
const r1 = (n) => Math.round(n * 10) / 10;
const pct = (a, b) => (b ? Math.round(((a - b) / b) * 1000) / 10 : 0);

/**
 * Dosis por toma. opts = { kg, level, freq (h), pres (texto o opción de presOptions) }.
 * Devuelve null si falta el peso (cuando hace falta) o el cálculo no es válido:
 * { per, unit, amt, nDoses, perDoseRaw, perDose, perDayRaw, perDay, needFreq, cappedDose, cappedDay, noMax, maxDose, maxDay,
 *   perHour, vol, volR, volHalf, volDiff, units {n, exact, form, ok, diff}, given, steps, freq, bracket, noBracket }
 */
export function doseCalc(c, { kg = 0, level = null, freq = null, pres = null } = {}) {
  c = c && c.amount ? c : normCalc(c);
  if (!c) return null;
  if (needsKg(c) && !validKg(kg)) return null;
  let unit = c.unit;
  const f0 = Number(freq) > 0 ? Number(freq) : c.freq || (c.freqs.length === 1 ? c.freqs[0] : null);
  const out = { per: c.per, unit, amt: 0, freq: c.once ? null : f0, nDoses: null, cappedDose: false, cappedDay: false, steps: [] };
  // Tramos de peso: con el peso se elige el tramo y se calcula como una dosis fija
  const br = bracketFor(c, kg);
  if (c.per === 'tramos' && !br) {
    return { ...out, noBracket: true, perDose: null, noMax: true, steps: [`${fmt(kg)} kg no está en ningún tramo (${c.brackets.map(bracketTxt).join(' · ')})`] };
  }
  let per = c.per, amt;
  if (br) {
    per = 'dosis fija'; amt = br.dose; unit = br.unit || unit; out.unit = unit; out.bracket = br;
    if (br.freq && !(Number(freq) > 0)) out.freq = br.freq;
    out.steps.push(`Tramo ${bracketTxt(br)}: ${fmt(br.dose)} ${unit}`);
  } else amt = pickAmount(c, level || defaultLevel(c));
  out.amt = amt; out.per = per;
  if (!br && c.per !== 'tramos') out.outRange = amt < c.amount.lo - 1e-9 || amt > c.amount.hi + 1e-9; // fuera del rango de la guía
  const f = out.freq;
  const nDoses = f ? 24 / f : null;
  out.nDoses = nDoses;
  const U = (n) => `${fmt(n)} ${unit}`;
  if (per === 'kg/h' || per === 'kg/min') {
    const pu = per === 'kg/h' ? 'h' : 'min';
    out.perDoseRaw = amt * kg;
    out.steps.push(`${fmt(amt)} ${unit}/kg/${pu} × ${fmt(kg)} kg = ${U(out.perDoseRaw)}/${pu}`);
  } else if (per === 'kg/día') {
    out.perDayRaw = amt * kg;
    out.steps.push(`${fmt(amt)} ${unit}/kg/día × ${fmt(kg)} kg = ${U(out.perDayRaw)}/día`);
    if (nDoses) { out.perDoseRaw = out.perDayRaw / nDoses; out.steps.push(`÷ ${fmt(nDoses)} ${nDoses === 1 ? 'toma' : 'tomas'} = ${U(out.perDoseRaw)} cada ${fmt(f)} h`); }
    else { out.needFreq = true; out.perDoseRaw = null; }
  } else if (per === 'kg/dosis') {
    out.perDoseRaw = amt * kg; out.perDayRaw = nDoses ? out.perDoseRaw * nDoses : null;
    out.steps.push(`${fmt(amt)} ${unit}/kg × ${fmt(kg)} kg = ${U(out.perDoseRaw)}${f ? ` cada ${fmt(f)} h` : ' por dosis'}`);
  } else {
    out.perDoseRaw = amt; out.perDayRaw = nDoses ? amt * nDoses : null;
    if (!br) out.steps.push(`Dosis fija: ${U(amt)}${f ? ` cada ${fmt(f)} h` : ''}`);
  }
  const maxDose = c.maxDose && !br ? toUnit(c.maxDose, unit) : null;
  const maxDay = c.maxDay && !br ? toUnit(c.maxDay, unit) : null;
  out.maxDose = maxDose; out.maxDay = maxDay;
  out.noMax = !br && maxDose == null && maxDay == null;
  if (out.needFreq) {
    // por día sin frecuencia elegida: total del día (con su tope) y se pide la frecuencia
    out.perDay = maxDay != null && out.perDayRaw > maxDay + 1e-9 ? maxDay : out.perDayRaw;
    if (out.perDay !== out.perDayRaw) { out.cappedDay = true; out.steps.push(`→ tope al día: ${U(maxDay)}`); }
    out.perDose = null; out.given = null;
    return out;
  }
  let perDose = out.perDoseRaw;
  const isRate = per === 'kg/h' || per === 'kg/min';
  if (maxDose != null && perDose > maxDose + 1e-9) { perDose = maxDose; out.cappedDose = true; out.steps.push(`→ tope por ${isRate ? (per === 'kg/h' ? 'hora' : 'minuto') : 'toma'}: ${U(maxDose)}`); }
  if (maxDay != null && nDoses && !isRate && perDose * nDoses > maxDay + 1e-9) { perDose = maxDay / nDoses; out.cappedDay = true; out.steps.push(`→ tope al día: ${U(maxDay)} ÷ ${fmt(nDoses)} = ${U(perDose)}`); }
  out.perDose = perDose;
  out.perDay = nDoses && !isRate ? perDose * nDoses : null;
  if (per === 'kg/min') out.perHour = perDose * 60;
  if (per === 'kg/h') out.perHour = perDose;
  out.given = perDose;
  // Presentación: volumen (ml; en perfusión, ml/h) o unidades (comprimidos…)
  const opt = typeof pres === 'string' ? presOptions([pres])[0] : pres;
  if (unitKey(unit) === 'gotas' && !isRate) {
    // v2.47.0: la dosis ya viene en gotas: se dan gotas enteras (y los ml/mg si la presentación lo dice)
    const n = Math.max(1, Math.round(perDose));
    out.drops = n; out.given = n;
    if (opt && opt.kind === 'liq') {
      const gpm = opt.drops || 20;
      out.dropMl = r1(n / gpm); out.conc = opt.p;
      if (opt.perMl > 0) { out.dropMg = Math.round((n / gpm) * opt.perMl * 10) / 10; out.dropUnit = opt.unit; }
      out.steps.push(`→ ${n} gotas de ${opt.p} (${fmt(out.dropMl)} ml${out.dropMg ? ` = ${fmt(out.dropMg)} ${opt.unit}` : ''}; ${gpm} gotas = 1 ml)`);
    }
    return out;
  }
  if (opt && opt.kind === 'liq' && unitKey(unit) !== 'ml') {
    const pml = convert(opt.perMl, opt.unit, unit) ?? (unitKey(opt.unit) === unitKey(unit) ? opt.perMl : null);
    if (pml > 0) {
      out.vol = (isRate ? out.perHour : perDose) / pml; out.volR = r1(out.vol);
      if (!(out.volR > 0)) out.volR = Math.round(out.vol * 100) / 100;
      const h = Math.round(out.vol * 2) / 2;
      if (!isRate && h > 0 && h !== out.volR && Math.abs(h - out.vol) / out.vol <= 0.05) { out.volHalf = h; out.volDiff = pct(h, out.vol); }
      out.conc = opt.p;
      // v2.90.0: la división a la vista: «10 mg ÷ 5 mg/ml = 2 ml (15 mg/3 ml amp)»
      out.steps.push(`${U(isRate ? out.perHour : perDose)}${isRate ? '/h' : ''} ÷ ${fmt(Math.round(pml * 1000) / 1000)} ${unit}/ml = ${fmt(out.volR)} ml${isRate ? '/h' : ''} (${opt.p})`);
      if (opt.drops && !isRate) { // v2.47.0: presentación en gotas → gotas enteras
        let n = Math.round(out.vol * opt.drops);
        const each = pml / opt.drops;
        if (maxDose != null && n * each > maxDose + 1e-9) n = Math.floor(maxDose / each);
        if (maxDay != null && nDoses && n * each * nDoses > maxDay + 1e-9) n = Math.floor(maxDay / nDoses / each);
        if (n >= 1) {
          out.drops = n; out.given = n * each; out.dropMl = out.volR;
          out.steps.push(`= ${n} gotas (${opt.drops} gotas = 1 ml; 1 gota = ${fmt(Math.round(each * 100) / 100)} ${unit})`);
        }
      }
    }
  } else if (opt && opt.kind === 'unit' && !isRate) {
    const each = convert(opt.amount, opt.unit, unit) ?? (unitKey(opt.unit) === unitKey(unit) ? opt.amount : null);
    if (each > 0) {
      const exact = perDose / each;
      const step = opt.half ? 0.5 : 1;
      let n = Math.round(exact / step) * step;
      if (maxDose != null && n * each > maxDose + 1e-9) n = Math.floor(maxDose / each / step) * step; // nunca por encima del tope
      if (maxDay != null && nDoses && n * each * nDoses > maxDay + 1e-9) n = Math.floor(maxDay / nDoses / each / step) * step;
      const ok = n > 0 && Math.abs(n * each - perDose) / perDose <= 0.1;
      out.units = { n, exact, form: opt.form, half: opt.half, ok, each, diff: pct(n * each, perDose) };
      if (ok) out.given = n * each; // si no cuadra (±10 %), se da la dosis en mg y se avisa: nunca se redondea a una dosis muy distinta
      out.conc = opt.p;
      out.steps.push(ok ? `→ ${unitsText(out.units)} de ${opt.p}${Math.abs(out.units.diff) >= 0.5 ? ` (${out.units.diff > 0 ? '+' : ''}${fmt(out.units.diff)} %)` : ''}` : `→ con ${opt.p} serían ${fmt(exact)} ${opt.form} (no cuadra)`);
    }
  }
  return out;
}
/**
 * Presentaciones ordenadas para un cálculo: la preferida (presPref) primero; luego la que da un volumen
 * o un nº de comprimidos más fácil de medir (1–10 ml; ½–2 comprimidos que cuadran).
 */
export function rankPres(c, opts, args = {}) {
  const list = [...(opts || [])];
  const pref = norm2(c?.presPref);
  const score = (o) => {
    if (pref && norm2(o.p) === pref) return -100;
    if (!c || (needsKg(c) && !validKg(args.kg))) return 0;
    const x = doseCalc(c, { ...args, pres: o });
    if (!x || x.perDose == null) return 0;
    if (x.vol != null) { const v = x.vol; return v >= 1 && v <= 10 ? Math.abs(Math.log(v / 4)) : 3 + Math.abs(Math.log(v / 4)); }
    if (x.units) return x.units.ok ? (x.units.n >= 0.5 && x.units.n <= 2 ? Math.abs(x.units.diff) / 100 : 2 + x.units.n / 10) : 8;
    return 9;
  };
  return list.map((o, i) => ({ o, s: score(o), i })).sort((a, b) => a.s - b.s || a.i - b.i).map((x) => x.o);
}
const norm2 = (s) => deacc(s).replace(/\s+/g, ' ').trim();
/** «1½ comp», «2 cáps», «½ comp» */
export function unitsText(u) {
  if (!u) return '';
  const whole = Math.floor(u.n), half = u.n - whole >= 0.5;
  const num = `${whole || ''}${half ? '½' : ''}` || '0';
  return `${num} ${u.form}`;
}
const freqTxt = (h) => (h ? `cada ${fmt(h)} h` : '');
const rate = (x) => (x.per === 'kg/h' ? '/h' : x.per === 'kg/min' ? '/min' : '');
/** Resultado principal: «5,3 ml (533 mg)» · «1½ comp (750 mg)» · «533 mg» · perfusión: «1,2 ml/h (12 mg/h)» · por día sin frecuencia: «1200 mg/día» */
export function doseMain(x) {
  if (!x) return '';
  const u = x.unit, h = rate(x);
  if (x.noBracket) return 'fuera de los tramos';
  if (x.needFreq) return `${fmt(x.perDay)} ${u}/día`;
  if (x.drops) return unitKey(u) === 'gotas' ? `${x.drops} gotas${x.dropMg ? ` (${fmt(x.dropMg)} ${x.dropUnit})` : ''}` : `${x.drops} gotas (${fmt(x.given)} ${u})`;
  if (x.vol != null) return h ? `${fmt(x.volR)} ml/h (${fmt(x.perDose)} ${u}${h})` : `${fmt(x.volR)} ml (${fmt(x.perDose)} ${u})`;
  if (x.units && x.units.ok) return `${unitsText(x.units)} (${fmt(x.given)} ${u})`;
  return `${fmt(x.perDose)} ${u}${h}`;
}
/** Resultado corto para la pauta: «5,3 ml c/8 h» · «1½ comp c/12 h» · «1200 mg/día» */
export function doseShort(x) {
  if (!x) return '';
  if (x.noBracket || x.needFreq) return doseMain(x);
  const h = rate(x);
  const main = x.drops ? `${x.drops} gotas` : x.vol != null ? `${fmt(x.volR)} ml${h}` : x.units?.ok ? unitsText(x.units) : `${fmt(x.perDose)} ${x.unit}${h}`;
  return `${main}${!h && x.freq ? ` c/${fmt(x.freq)} h` : ''}`;
}
/** Línea para el informe: «Amoxicilina 250 mg/5 ml susp.: 5,3 ml (533 mg) VO cada 8 h durante 10 días — 80 mg/kg/día, 20 kg» */
/** v1.39.8: lo que se escribe en el informe: solo lo que hay que dar (ml, comprimidos…); los mg solo si no hay presentación */
export function reportDose(x) {
  if (!x) return '';
  const h = rate(x);
  if (x.drops) return `${x.drops} gotas`;
  if (x.vol != null) return `${fmt(x.volR)} ml${h}`;
  if (x.units && x.units.ok) return unitsText(x.units);
  return `${fmt(x.perDose)} ${x.unit}${h}`;
}
/**
 * Línea para el informe (v1.39.8, norma de Adrián): «Paracetamol 100 mg/ml sol. oral: 2,3 ml VO cada 6 h».
 * Nombre + presentación: lo que hay que dar + vía + frecuencia (+ duración si la pauta la tiene).
 * Sin los mg equivalentes, sin la dosis por kg, sin el peso y sin avisos (esos se ven en la calculadora).
 */
export function calcLine(name, r, c, x, kg) { // eslint-disable-line no-unused-vars
  if (!x || x.noBracket) return '';
  // v1.40.0: dosis en ml (tramos de salbutamol nebulizado…): la presentación preferida, que es la que dice los ml
  const head = [str(name).trim(), str(x.conc || (unitKey(x.unit) === 'ml' ? c.presPref : '') || '').trim()].filter(Boolean).join(' ');
  const route = routeOf(r, c);
  const dur = str(c.duration || r?.duration).trim();
  const when = x.needFreq ? '' : rate(x) ? 'en perfusión' : x.freq ? freqTxt(x.freq) : c.once ? 'dosis única' : c.freqText || '';
  const parts = [reportDose(x), route, when, dur ? (/^\d/.test(dur) ? `durante ${dur}` : dur) : ''].filter(Boolean);
  return `${head}${head ? ': ' : ''}${parts.join(' ')}`;
}
/** Línea de una pauta con el peso y las opciones habituales (botón Copiar de la pauta, lineOf con kg) */
export function regCalcLine(name, r, kg, presentations = []) {
  const c = calcOf(r);
  if (!c || (needsKg(c) && !validKg(kg))) return '';
  const opts = presOptions(r?.pres ? [r.pres] : presentations);
  const x = doseCalc(c, { kg, freq: c.freq, pres: rankPres(c, opts, { kg })[0] || null });
  return x && !x.needFreq ? calcLine(name, r, c, x, kg) : '';
}

// ---------- v1.40.0: texto esquemático de una pauta y línea sin peso ----------
const rng = (a) => `${fmt(a.lo)}${a.hi > a.lo ? `-${fmt(a.hi)}` : ''}`;
const bkTxt = (b) => `${b.toKg == null ? `> ${fmt(b.fromKg)}` : b.fromKg > 0 ? `${fmt(b.fromKg)}-${fmt(b.toKg)}` : `< ${fmt(b.toKg)}`} kg: ${fmt(b.dose)} ${b.unit}`;
/** Dosis de un cálculo: «80-90 mg/kg/día» · «0,6 mg/kg/dosis» · «100 mg» · «< 10 kg: 0,3 ml; 10-20 kg: 0,5 ml; > 20 kg: 1 ml» */
export function calcAmountText(c) {
  c = c && c.amount && Array.isArray(c.freqs) ? c : normCalc(c);
  if (!c) return '';
  if (c.per === 'tramos') return c.brackets.map(bkTxt).join('; ');
  return `${rng(c.amount)} ${c.unit}${c.per === 'dosis fija' ? '' : `/${c.per}`}`;
}
/** «6-8» (dos) · «8, 12 o 24» (más) */
const hoursList = (l) => (l.length <= 2 ? l.map(fmt).join('-') : `${l.slice(0, -1).map(fmt).join(', ')} o ${fmt(l[l.length - 1])}`);
/** Frecuencia: «cada 12 h» (la habitual) · «cada 6-8 h» · «dosis única» · el texto libre */
export function calcFreqText(c, { all = false } = {}) {
  if (!c || c.per === 'kg/h' || c.per === 'kg/min') return '';
  if (c.once) return 'dosis única';
  if (c.freq && !all) return `cada ${fmt(c.freq)} h`;
  if (c.freqs.length) return `cada ${hoursList(c.freqs)} h`;
  return c.freqText || '';
}
/** Texto corto de la pauta (lo que se ve en la ficha), solo con los campos: «80-90 mg/kg/día cada 8-12 h, 10 días, máx 3 g/día» */
export function calcText(c) {
  c = c && c.amount && Array.isArray(c.freqs) ? c : normCalc(c);
  if (!c) return '';
  const mx = [c.maxDose ? `máx ${c.maxDose}/toma` : '', c.maxDay ? `máx ${c.maxDay}/día` : ''].filter(Boolean);
  return [[calcAmountText(c), calcFreqText(c, { all: true })].filter(Boolean).join(' '), c.duration || '', ...mx].filter(Boolean).join(', ');
}
/**
 * Línea para el informe SIN peso (v1.40.0): «Amoxicilina 250 mg/5 ml susp.: 80-90 mg/kg/día VO cada 8 h durante 10 días».
 * Nombre + presentación preferida: dosis + vía + frecuencia (la habitual o las permitidas) + duración. Sin máximas.
 */
export function calcPlainLine(name, r, c = calcOf(r)) {
  if (!c) return '';
  const head = [str(name).trim(), str(c.presPref || r?.pres).trim()].filter(Boolean).join(' ');
  const dur = str(c.duration || r?.duration).trim();
  const parts = [calcAmountText(c), routeOf(r, c), calcFreqText(c), dur ? (/^\d/.test(dur) ? `durante ${dur}` : dur) : ''].filter(Boolean);
  return `${head}${head ? ': ' : ''}${parts.join(' ')}`;
}
/** ¿La pauta tiene un cálculo estructurado (guardado y revisado, no leído del texto)? Entonces se copia con calcPlainLine. */
export const structuredCalc = (r) => !!r && r.calcAuto !== true && !!normCalc(r.calc);

// ---------- Peso por talla: «Fórmulas Bilbao» (Ballesteros-Peña S et al., Grupo WEST. Enferm Clin. 2021;31:45-50,
// doi:10.1016/j.enfcli.2019.12.012). Validadas en 780 niños de urgencias (talla 55-139,9 cm): error < 10 % en el 62 %
// y < 20 % en el 93 %, mejor que APLS, ERC, Argall, BestGuess o Luscombe (por edad).
//   55-114,9 cm:  (talla − 55) / 4 + CC   · CC delgado 4 · normal 5 · grande 6
//   115-139,9 cm: (talla − 115) / 2 + CC  · CC delgado 18 · normal 22 · grande 28
// Resultado redondeado a múltiplos de 0,25 kg (como el estudio). Fuera de 55-139,9 cm → 0 (no validadas).
export const BUILDS = [['thin', 'Delgado'], ['normal', 'Normal'], ['big', 'Grande']];
const BILBAO_CC = { thin: [4, 18], normal: [5, 22], big: [6, 28] };
export function kgByHeight(cm, build = 'normal') {
  const h = typeof cm === 'number' ? cm : parseNum(cm);
  if (!Number.isFinite(h) || h < 55 || h >= 140) return 0;
  const cc = BILBAO_CC[build] || BILBAO_CC.normal;
  const v = h < 115 ? (h - 55) / 4 + cc[0] : (h - 115) / 2 + cc[1];
  return Math.round(v * 4) / 4;
}

// ---------- Peso por edad y aproximado (v1.48.0; v1.67.0: aquí para Escalas y pruebas) ----------
// Peso aproximado por tipo de paciente: el de la app «Urgencias pediátricas GIDEP/WEST» (capturas de Adrián)
export const PED_TYPES = [
  ['Neonato', '1-28 días o 3-5 kg', 4], ['Lactante pequeño', '1-6 meses o 6-7 kg', 6.5], ['Lactante', '7-11 meses o 8-9 kg', 8.5],
  ['Preescolar pequeño', '1 año o 10-11 kg', 10.5], ['Preescolar', '2-3 años o 12-14 kg', 13], ['Niño pequeño', '4-5 años o 15-18 kg', 16.5],
  ['Niño', '6-7 años o 19-23 kg', 21], ['Niño grande', '8-9 años o 24-29 kg', 26.5], ['Prepúber', '10 años o 30-36 kg', 33],
  ['(Pre)adolescente', '11-14 años; 37-50 kg', 43.5]];
/** Peso por edad (GIDEP/WEST): APLS 2011 0-12 meses 0,5 × meses + 4 · 1-5 años 2 × años + 8 · 6-12 años 3 × años + 7; BestGuess 13-14 años 4 × años */
export function kgByAge(years, months = 0) {
  const m = (Number(years) || 0) * 12 + (Number(months) || 0);
  if (!(m >= 0) || m > 14 * 12 + 11) return 0;
  if (m <= 12) return Math.round((0.5 * m + 4) * 10) / 10;
  const y = Math.floor(m / 12);
  return y <= 5 ? 2 * y + 8 : y <= 12 ? 3 * y + 7 : 4 * y;
}
/**
 * v1.67.0 (Escalas → «Peso pediátrico»): w = { mode: 'height'|'age'|'approx', cm, build, years, months, type (índice de PED_TYPES) }
 * → { kg, src (para la calculadora), line (para copiar), hint (si falta o está fuera de rango) }
 */
export function estimateWeight(w = {}) {
  const kgTxt = (v) => String(Math.round(v * 100) / 100).replace('.', ',');
  if (w.mode === 'approx') {
    const t = PED_TYPES[w.type];
    if (!t) return { kg: 0, hint: 'Elige el tipo de paciente' };
    return { kg: t[2], src: `aproximado · ${t[0]}`, line: `Peso aproximado: ${kgTxt(t[2])} kg (${t[0].toLowerCase()}, ${t[1]})` };
  }
  if (w.mode === 'age') {
    const yr = String(w.years ?? '').trim(), mo = String(w.months ?? '').trim();
    if (!yr && !mo) return { kg: 0, hint: 'Escribe la edad' };
    if (!/^\d{0,2}$/.test(yr) || !/^\d{0,2}$/.test(mo)) return { kg: 0, hint: 'De 0 a 14 años' };
    const y = Number(yr) || 0, m = Number(mo) || 0, v = kgByAge(y, m);
    if (!v) return { kg: 0, hint: 'De 0 a 14 años' };
    const age = [y ? `${y} ${y === 1 ? 'año' : 'años'}` : '', m ? `${m} ${m === 1 ? 'mes' : 'meses'}` : ''].filter(Boolean).join(' y ') || '0 meses';
    const how = y * 12 + m > 12 * 12 + 11 ? 'BestGuess' : 'APLS';
    return { kg: v, src: `estimado por edad · ${age}`, line: `Peso estimado por edad: ${kgTxt(v)} kg (${age}; fórmula ${how})` };
  }
  const raw = String(w.cm ?? '').trim();
  if (!raw) return { kg: 0, hint: 'Escribe la talla' };
  const v = /^\d{2,3}([.,]\d)?$/.test(raw) ? kgByHeight(raw, w.build) : 0;
  if (!v) return { kg: 0, hint: 'De 55 a 139,9 cm' };
  const b = (BUILDS.find((x) => x[0] === (w.build || 'normal')) || BUILDS[1])[1].toLowerCase();
  const cm = raw.replace('.', ',');
  return { kg: v, src: `estimado por talla · ${cm} cm, ${b}`, line: `Peso estimado por talla: ${kgTxt(v)} kg (${cm} cm, complexión ${b}; fórmulas Bilbao)` };
}
