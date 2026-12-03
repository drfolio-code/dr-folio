// Pestaña «Dosis» (v1.45.0): equivalencias de cada presentación («1 ampolla = 3 ml = 15 mg · 1 ml = 5 mg») y calculadora
// de perfusiones como el Chuletario (fármaco en la dilución, volumen, velocidad → ml/h, concentración, necesidades,
// goteo, tiempo total y equivalencias). Sin DOM ni Firebase: pruebas en tools/tests/drugperf.test.mjs.
import { parseNum, fmt, convert, calcListOf, presParse, showUnit } from './drugped.js';

const str = (x) => (x == null ? '' : String(x));
const nrm = (s) => str(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const uk = (u) => { const k = str(u).trim().toLowerCase().replace('μ', 'µ'); return k === 'µg' || k === 'ug' || k === 'mcg' ? 'mcg' : k === 'ui' ? 'UI' : k; };

// ---------- Equivalencias de una presentación ----------
/**
 * Como el Chuletario: «15 mg/3 ml amp» → { container: 'ampolla', ml: 3, amount: 15, unit: 'mg', perMl: 5, text: '1 ampolla = 3 mL = 15 mg, 1 mL = 5 mg' }
 * «250 mg/5 ml susp.» → '5 mL = 250 mg, 1 mL = 50 mg' · «500 mg comp.» → '1 comprimido = 500 mg' · «vial 1 g» → noVol (sin texto)
 * (lector: presParse en drugped.js, v1.46.0)
 */
/** v1.46.0: inyectables (ampollas, viales, jeringas…). Los autoinyectores van por dosis fija: no cuentan */
const INJ = /\b(amp(olla)?s?|vial(es)?|jeringas?|plumas?|carpule|iny|inyect\w*)\b/;
const deac = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
export const isInjectablePres = (p) => INJ.test(deac(p).replace(/amp\./g, 'amp ')) && !/autoinyector/.test(deac(p));
/**
 * v1.46.0: presentaciones inyectables que hay que completar (nunca se inventa el volumen):
 * [{ p, why: 'novol' (sin volumen: «vial 1 g») | 'nocont' (solo «5 mg/ml»: da los mL pero no las ampollas) | 'unknown' }]
 */
export function presIssues(list = []) {
  const out = [];
  for (const p of list || []) {
    if (!isInjectablePres(p)) continue;
    if (/\bpluma/.test(deac(p)) && !/\/\s*ml/.test(deac(p))) continue; // v1.54.0: plumas de dosis fija (semaglutida 1 mg): no hace falta el volumen
    const x = presParse(p);
    if (!x) out.push({ p, why: 'unknown' });
    else if (x.noVol || !x.liquid) out.push({ p, why: 'novol' });
    else if (!(x.ml > 0 && x.container)) out.push({ p, why: 'nocont' });
  }
  return out;
}
export const ISSUE_TXT = { novol: 'falta el volumen', nocont: 'falta el volumen del envase', unknown: 'no se entiende' };
export function presEquiv(p) {
  const x = presParse(p);
  if (!x || x.noVol) return null;
  return { ...x, unit: x.unit === 'ui' ? 'UI' : x.unit };
}
export { presParse, showUnit };

// ---------- Perfusiones ----------
export const RATE_UNITS = ['mg/kg/h', 'mcg/kg/min', 'mcg/kg/h', 'mg/kg/min', 'mg/h', 'mg/min', 'mcg/min', 'mcg/h', 'UI/kg/h', 'UI/h', 'UI/min'];
const parseRateUnit = (u) => { const m = str(u).match(/^(mg|mcg|UI|g)(\/kg)?\/(h|min)$/); return m ? { mass: m[1], perKg: !!m[2], time: m[3] } : null; };
const RATE_RE = /(\d+(?:[.,]\d+)?)(?:\s*[-–a]\s*(\d+(?:[.,]\d+)?))?\s*(mg|mcg|µg|μg|ug|UI|g)\s*\/\s*(kg\s*\/\s*)?(h|hora|min)\b/i;
/** ¿Es una perfusión? (tipo o vía «Perfusión», o dosis por hora / por minuto) */
export function isPerf(r = {}) {
  if (/perfus|continu/.test(nrm(`${str(r.type)} ${str(r.route)} ${str(r.calc?.route)}`))) return true;
  return calcListOf(r).some((e) => e.c.per === 'kg/h' || e.c.per === 'kg/min');
}
/**
 * Velocidad de la pauta: { lo, hi, usual, unit: 'mg/kg/h' … } o null.
 * Del cálculo guardado (kg/h, kg/min) o del texto («2-10 µg/min», «0,05-0,4 mg/kg/h»).
 */
export function perfRateOf(r = {}) {
  const e = calcListOf(r).find((x) => x.c.per === 'kg/h' || x.c.per === 'kg/min');
  if (e) {
    const c = e.c;
    const mass = uk(c.unit);
    if (!['mg', 'mcg', 'UI', 'g'].includes(mass)) return null;
    return { lo: c.amount.lo, hi: c.amount.hi, usual: c.amount.usual || null, unit: `${mass}/kg/${c.per === 'kg/h' ? 'h' : 'min'}`, max: c.maxDose || '' };
  }
  const m = [r.text, r.dose].map(str).join(' ').match(RATE_RE);
  if (!m) return null;
  const lo = parseNum(m[1]), hi = m[2] ? parseNum(m[2]) : lo;
  if (!(lo > 0)) return null;
  return { lo, hi: Math.max(lo, hi), usual: null, unit: `${uk(m[3])}${m[4] ? '/kg' : ''}/${/^h/.test(m[5]) ? 'h' : 'min'}`, max: '' };
}
/** Velocidad en otra unidad (para las equivalencias). null si no se puede (falta el peso, UI ↔ mg…) */
export function rateIn(v, from, to, kg = 0) {
  const a = parseRateUnit(from), b = parseRateUnit(to);
  if (!a || !b || !(v >= 0)) return null;
  let x = v;
  if (a.perKg && !b.perKg) { if (!(kg > 0)) return null; x *= kg; }
  if (!a.perKg && b.perKg) { if (!(kg > 0)) return null; x /= kg; }
  if (a.time === 'min' && b.time === 'h') x *= 60;
  if (a.time === 'h' && b.time === 'min') x /= 60;
  if (a.mass !== b.mass) { const y = convert(x, a.mass, b.mass); if (y == null) return null; x = y; }
  return x;
}
/** «12 h 3 min» */
export function fmtHours(h) {
  if (!Number.isFinite(h) || h <= 0) return '';
  const tot = Math.round(h * 60);
  const H = Math.floor(tot / 60), M = tot % 60;
  if (H >= 72) return `${fmt(Math.round(h / 24 * 10) / 10)} días`;
  return H ? `${H} h${M ? ` ${M} min` : ''}` : `${M} min`;
}
/**
 * Perfusión: amount (cantidad de fármaco en la dilución, en amountUnit) en vol ml, a rate (rateUnit) con kg.
 * → { conc, concUnit, need (masa/h en la unidad de la velocidad), needUnit, mlh, gtt (gotas/min, 20 gotas = 1 ml), ugtt (microgotas/min), hours, needKg }
 */
export function perfCalc({ amount, amountUnit = 'mg', vol, rate, rateUnit = 'mg/kg/h', kg = 0 }) {
  const ru = parseRateUnit(rateUnit);
  if (!ru || !(amount > 0) || !(vol > 0) || !(rate >= 0)) return null;
  if (ru.perKg && !(kg > 0)) return { needKg: true };
  const perH = rateIn(rate, rateUnit, `${ru.mass}/h`, kg);         // masa/h en la unidad de la velocidad
  const inDil = convert(amount, uk(amountUnit), ru.mass);           // fármaco de la dilución en esa unidad
  if (perH == null || inDil == null) return { badUnit: true };
  const concR = inDil / vol;                                        // masa/ml (unidad de la velocidad)
  const mlh = perH / concR;
  return {
    conc: amount / vol, concUnit: `${uk(amountUnit)}/ml`, need: perH, needUnit: `${ru.mass}/h`,
    mlh, mlhR: Math.round(mlh * 10) / 10, gtt: Math.round(mlh / 3), ugtt: Math.round(mlh * 10) / 10, hours: mlh > 0 ? vol / (Math.round(mlh * 10) / 10 || mlh) : Infinity
  };
}
/** Las unidades de velocidad que tienen sentido para esa masa (mg/mcg ↔; UI aparte) */
export const rateUnitsFor = (unit) => (/^UI/.test(unit) ? RATE_UNITS.filter((u) => u.startsWith('UI')) : RATE_UNITS.filter((u) => !u.startsWith('UI')));
/** Unidad de velocidad para mostrar (µg en vez de mcg) */
export const rateLabel = (u) => String(u).replace(/mcg/g, 'µg');
/** Volúmenes de dilución habituales */
export const DIL_VOLS = [20, 50, 100, 250, 500];
