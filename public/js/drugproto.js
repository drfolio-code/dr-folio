// v2.124.0: diluciones estándar de perfusión de cada fármaco (sin DOM; pruebas en tools/tests/drugproto.test.mjs).
// Vienen del «Protocolo de perfusiones intravenosas» (Servicio de Cuidados Críticos y Urgencias, H. Juan Ramón Jiménez,
// Huelva) revisado con la ficha técnica actual (CIMA): rango de dosis de la ficha técnica y, si el protocolo no la cumple,
// la dilución de la ficha técnica, y cada dilución dice su fuente (protocolo · ficha técnica · guías). Se importan con «perfusiones.json» (no está en el repositorio) y se guardan en
// drugs.perfProto = { rate: {lo, hi, unit, steps}, dils: [{id, label, pump, amount, unit, vol, prep, src, warn}],
//                     loads: [{label, dose, unit, min, max}], notes: [], src, at }.
// La pestaña «Perfusiones» de la calculadora enseña las diluciones (un toque = cargarla) y una tabla dosis × peso → mL/h.
import { perfCalc, RATE_UNITS } from './drugperf.js';
import { convert } from './drugped.js';

const str = (x) => (x == null ? '' : String(x));
const num = (x) => { const v = Number(x); return Number.isFinite(v) && v > 0 ? v : 0; };
const txt = (x, n = 300) => str(x).replace(/\s+/g, ' ').trim().slice(0, n);
const UNITS = ['mg', 'mcg', 'g', 'UI'];
/** Fuente de cada dilución: protocolo (el libro) · ficha técnica (CIMA) · guías clínicas o práctica habitual */
export const SRCS = ['proto', 'ft', 'guia'];
export const SRC_NAME = { proto: 'Protocolo', ft: 'Ficha técnica', guia: 'Guías' };
/** ¿Esta velocidad sale del rango de la ficha técnica? (sin rango de la ficha técnica = no se sabe → false) */
export const offFt = (rate, v) => !!rate?.ft && v > 0 && (v < rate.ft.lo * 0.999 || v > rate.ft.hi * 1.001);
const LOAD_UNITS = ['mg/kg', 'mcg/kg', 'UI/kg', 'mg', 'mcg', 'UI', 'g'];
/** Pesos de las columnas de la tabla (como el protocolo) */
export const PROTO_WEIGHTS = [50, 60, 70, 80, 90, 100];

/** Sanea lo guardado (también al restaurar una copia) */
export function cleanPerfProto(p) {
  if (!p || typeof p !== 'object') return null;
  const r = p.rate && typeof p.rate === 'object' ? p.rate : null;
  const rate = r && RATE_UNITS.includes(r.unit) && num(r.lo) ? {
    lo: num(r.lo), hi: Math.max(num(r.lo), num(r.hi)), unit: r.unit,
    steps: (Array.isArray(r.steps) ? r.steps : []).map(num).filter(Boolean).slice(0, 16),
    ft: r.ft && num(r.ft.hi) ? { lo: num(r.ft.lo), hi: num(r.ft.hi) } : null, // rango de la ficha técnica (null = no lo da)
    note: txt(r.note, 160)
  } : null;
  const dils = (Array.isArray(p.dils) ? p.dils : []).slice(0, 6).map((x, i) => (x && num(x.amount) && num(x.vol) && UNITS.includes(x.unit) ? {
    id: txt(x.id, 20) || `d${i + 1}`, label: txt(x.label, 60), pump: x.pump === 'jeringa' ? 'jeringa' : 'normal',
    amount: num(x.amount), unit: x.unit, vol: num(x.vol), prep: txt(x.prep), src: SRCS.includes(x.src) ? x.src : 'proto', warn: txt(x.warn, 200)
  } : null)).filter(Boolean);
  const loads = (Array.isArray(p.loads) ? p.loads : []).slice(0, 6).map((x) => (x && num(x.dose) && LOAD_UNITS.includes(x.unit) ? {
    label: txt(x.label, 60), dose: num(x.dose), unit: x.unit, min: num(x.min), max: num(x.max)
  } : null)).filter(Boolean);
  if (!rate && !loads.length) return null;
  if (!dils.length) return null;
  return { rate, dils, loads, notes: (Array.isArray(p.notes) ? p.notes : []).map((n) => txt(n, 260)).filter(Boolean).slice(0, 8),
    src: txt(p.src, 200), at: num(p.at) || 0 };
}

/** Concentración de una dilución en la unidad de masa dada (mg/mL…) */
export function dilConc(dil, mass = dil.unit) {
  const a = convert(dil.amount, dil.unit, mass);
  return a == null ? null : a / dil.vol;
}

/** mL/h para una velocidad con esa dilución (null si no se puede) */
export function protoMlh(dil, rate, unit, kg = 0) {
  const r = perfCalc({ amount: dil.amount, amountUnit: dil.unit, vol: dil.vol, rate, rateUnit: unit, kg });
  return r && Number.isFinite(r.mlh) ? r.mlh : null;
}

/** Redondeo para la tabla: 1 decimal (las bombas se programan en 0,1 mL/h); entero desde 100 mL/h */
export const roundMlh = (v) => (v == null ? null : v < 100 ? Math.round(v * 10) / 10 : Math.round(v));

/**
 * Tabla dosis × peso: { perKg, weights, rows: [{rate, cells: [mL/h]}] }.
 * Si la dosis no va por kg, una sola columna (sin peso). kg = peso del paciente: se añade su columna si no está.
 */
export function protoTable(proto, dil, kg = 0) {
  const rate = proto?.rate;
  if (!rate || !dil) return null;
  const perKg = /\/kg\//.test(rate.unit);
  const steps = rate.steps.length ? rate.steps : [rate.lo, rate.hi].filter((v, i, a) => a.indexOf(v) === i);
  let weights = perKg ? [...PROTO_WEIGHTS] : [0];
  if (perKg && kg > 0 && !weights.includes(kg)) weights = [...weights, kg].sort((a, b) => a - b);
  return { perKg, weights, kg: perKg && kg > 0 ? kg : 0, rows: steps.map((v) => ({ rate: v, off: offFt(rate, v), cells: weights.map((w) => roundMlh(protoMlh(dil, v, rate.unit, w))) })) };
}

/**
 * Dosis de carga en perfusión corta: con el peso → { amount (en la unidad de la dilución), capped, ml (de la dilución), mlh, min }.
 * La dosis por kg se limita al máximo (en la misma unidad de masa). Sin peso y por kg → { needKg }.
 */
export function protoLoad(load, dil, kg = 0) {
  if (!load || !dil) return null;
  const perKg = /\/kg$/.test(load.unit);
  if (perKg && !(kg > 0)) return { needKg: true };
  const mass = load.unit.replace('/kg', '');
  let dose = perKg ? load.dose * kg : load.dose;
  let capped = false;
  if (load.max > 0 && dose > load.max) { dose = load.max; capped = true; }
  const inDil = convert(dose, mass, dil.unit);
  if (inDil == null) return null;
  const ml = inDil / (dil.amount / dil.vol);
  return { dose, mass, capped, ml, fits: ml <= dil.vol * 1.001, mlh: load.min > 0 ? ml / (load.min / 60) : null, min: load.min };
}

/** ¿Lo que está en la calculadora es esta dilución? */
export const isDil = (dil, S) => !!dil && Math.abs(num(S.amount) - dil.amount) < 1e-9 && Math.abs(num(S.vol) - dil.vol) < 1e-9 && (S.amountUnit || dil.unit) === dil.unit;
