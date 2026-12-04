// Maletín (v1.60.0): lógica sin DOM ni Firebase (se prueba con node: tools/tests/kits.test.mjs).
//
// Datos (Firestore, users/{uid}/):
//   kits/{id}      { name, color, order, sections [apartados en orden, v1.61.0], tpl (plantilla de origen), reviewAt (revisión en curso desde…|null), lastReviewAt, lastReviewDone, lastReviewTotal, createdAt, updatedAt }
//   kitItems/{id}  { kitId, name, drugId|null, kind: 'drug'|'material', pres, qty (debe haber), have (hay), lot, exp ('AAAA-MM' | ''),
//                    place (apartado), cond [fridge|light|heat|frost] (conservación, v1.61.0), note, checkedAt, prevCheckedAt, createdAt, updatedAt }
// Caducidad «05/2027» = vale hasta el último día de mayo de 2027 (como se lee en el envase).
import { norm } from './util.js';
import { condList, condOf } from './kittemplates.js';

const DAY = 86400000;
export const SOON = 30;   // < 30 días → ámbar
export const LATER = 90;  // < 90 días → amarillo suave

/** Estados de caducidad: orden de gravedad y texto */
export const EXP_STATES = {
  expired: { rank: 0, label: 'Caducado', short: 'Caducado' },
  d30: { rank: 1, label: 'Caduca en < 30 días', short: '< 30 días' },
  d90: { rank: 2, label: 'Caduca en < 90 días', short: '< 90 días' },
  ok: { rank: 3, label: 'En fecha', short: 'Bien' },
  none: { rank: 4, label: 'Sin caducidad', short: 'Sin fecha' }
};

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export const MONTH_NAMES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

const pad = (n) => String(n).padStart(2, '0');
/** Año de 2 cifras → 20xx */
const fullYear = (y) => (y < 100 ? 2000 + y : y);

/**
 * Lee una caducidad escrita de cualquier forma: «05/2027», «5/27», «2027-05», «05-27», «mayo 2027», «may-27», «052027».
 * Devuelve 'AAAA-MM', '' si está vacía o null si no se entiende.
 */
export function parseExp(s) {
  const t = norm(String(s ?? '')).trim().replace(/\s+/g, ' ');
  if (!t) return '';
  let m = t.match(/^(\d{4})[-/. ](\d{1,2})$/);
  if (m) return mk(+m[1], +m[2]);
  m = t.match(/^(\d{1,2})[-/. ](\d{2}|\d{4})$/);
  if (m) return mk(fullYear(+m[2]), +m[1]);
  m = t.match(/^(\d{2})(\d{2}|\d{4})$/);
  if (m) return mk(fullYear(+m[2]), +m[1]);
  m = t.match(/^([a-z]{3,})\.?[-/. ]?(?:de )?(\d{2}|\d{4})$/);
  if (m) {
    const i = MONTHS.findIndex((x) => m[1].startsWith(x));
    if (i >= 0) return mk(fullYear(+m[2]), i + 1);
  }
  return null;
}
function mk(y, mo) {
  if (!(mo >= 1 && mo <= 12) || !(y >= 2000 && y <= 2100)) return null;
  return `${y}-${pad(mo)}`;
}
export const validExp = (exp) => typeof exp === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(exp);

/** «2027-05» → «05/2027» */
export const fmtExp = (exp) => (validExp(exp) ? `${exp.slice(5)}/${exp.slice(0, 4)}` : '');
/** «2027-05» → «mayo 2027» */
export const longExp = (exp) => (validExp(exp) ? `${MONTH_NAMES[+exp.slice(5) - 1]} ${exp.slice(0, 4)}` : '');

/** Último día del mes de caducidad (a las 0 h) */
export function expEnd(exp) {
  if (!validExp(exp)) return null;
  const y = +exp.slice(0, 4), mo = +exp.slice(5);
  return new Date(y, mo, 0); // día 0 del mes siguiente = último día de este
}
const startOfDay = (now) => { const d = new Date(now); d.setHours(0, 0, 0, 0); return d; };

/** Días que quedan hasta el último día del mes (0 = hoy es el último día; < 0 = caducado) */
export function daysLeft(exp, now = Date.now()) {
  const end = expEnd(exp);
  if (!end) return null;
  return Math.round((end - startOfDay(now)) / DAY);
}

/** Estado de caducidad: { key: expired|d30|d90|ok|none, days, text } */
export function expStatus(exp, now = Date.now()) {
  const days = daysLeft(exp, now);
  if (days == null) return { key: 'none', days: null, text: '' };
  const key = days < 0 ? 'expired' : days < SOON ? 'd30' : days < LATER ? 'd90' : 'ok';
  return { key, days, text: leftText(days) };
}
/** «Caducado hace 2 meses» · «Hoy es el último día» · «Quedan 12 días» · «Quedan 3 meses» · «Quedan 2 años» */
export function leftText(days) {
  if (days == null) return '';
  if (days < 0) {
    const a = -days;
    return a < 31 ? `Caducado hace ${a} día${a === 1 ? '' : 's'}` : `Caducado hace ${Math.round(a / 30.4)} mes${Math.round(a / 30.4) === 1 ? '' : 'es'}`;
  }
  if (days === 0) return 'Hoy es el último día';
  if (days < 61) return `Quedan ${days} día${days === 1 ? '' : 's'}`;
  if (days < 730) return `Quedan ${Math.round(days / 30.4)} meses`;
  return `Quedan ${Math.floor(days / 365)} años`;
}

const num = (x) => { const n = Number(x); return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0; };
/** Unidades que faltan (debe haber − hay) */
export const missingOf = (it) => Math.max(0, num(it?.qty) - num(it?.have));

/** Estado completo de un elemento */
export function itemState(it, now = Date.now()) {
  const st = expStatus(it?.exp, now);
  const missing = missingOf(it);
  // Color de la fila: el peor de caducidad y faltas (faltar = ámbar)
  const level = st.key === 'expired' ? 'expired' : st.key === 'd30' || missing ? 'd30' : st.key;
  return { ...st, missing, level };
}

/** ¿Necesita atención? soon = qué caducidades cuentan: 'expired' | 'd30' | 'd90' */
export function needsRestock(it, now = Date.now(), soon = 'd30') {
  const st = itemState(it, now);
  const limit = EXP_STATES[soon]?.rank ?? 1;
  return st.missing > 0 || (st.key !== 'none' && EXP_STATES[st.key].rank <= limit);
}

/** Recuentos de una lista de elementos */
export function summarize(items, now = Date.now()) {
  const s = { total: 0, expired: 0, d30: 0, d90: 0, ok: 0, none: 0, missing: 0, missingUnits: 0 };
  for (const it of items) {
    const st = itemState(it, now);
    s.total++;
    s[st.key]++;
    if (st.missing) { s.missing++; s.missingUnits += st.missing; }
  }
  // Para el aviso de Inicio: caducados + < 30 días, y lo que falta (cada elemento cuenta una vez)
  s.soon = s.expired + s.d30;
  s.alerts = items.filter((it) => needsRestock(it, now, 'd30')).length;
  return s;
}

/** Orden: 'place' (ubicación y nombre) · 'exp' (la que caduca antes primero) · 'name' */
export function sortItems(items, mode = 'place', now = Date.now()) {
  const byName = (a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'es', { sensitivity: 'base', numeric: true })
    || String(a.pres || '').localeCompare(String(b.pres || ''), 'es', { numeric: true });
  const expKey = (it) => (validExp(it.exp) ? it.exp : '9999-99');
  const cmp = mode === 'exp' ? (a, b) => expKey(a).localeCompare(expKey(b)) || byName(a, b)
    : mode === 'name' ? byName
      : (a, b) => placeKey(a).localeCompare(placeKey(b), 'es', { sensitivity: 'base' }) || byName(a, b);
  return [...items].sort(cmp);
}
const placeKey = (it) => (String(it.place || '').trim() ? `0${String(it.place).trim()}` : '1');

/**
 * Grupos por apartado (ubicación): [{place, items}]. order = apartados del maletín en su orden (kits.sections, v1.61.0);
 * los que no están en order van detrás por nombre y «sin apartado» al final.
 */
export function groupByPlace(items, order = []) {
  const out = new Map();
  for (const it of items) {
    const p = String(it.place || '').trim();
    const k = norm(p);
    if (!out.has(k)) out.set(k, { place: p, items: [] });
    out.get(k).items.push(it);
  }
  const rank = new Map((order || []).map((x, i) => [norm(String(x).trim()), i]));
  const r = (g) => (rank.has(norm(g.place)) ? rank.get(norm(g.place)) : Infinity);
  return [...out.values()].sort((a, b) => (!a.place) - (!b.place) || r(a) - r(b) || a.place.localeCompare(b.place, 'es', { sensitivity: 'base' }));
}

/** Calendario de caducidades (v1.61.0): grupos por mes, de la más antigua a la más lejana; sin fecha al final */
export function groupByMonth(items) {
  const out = new Map();
  for (const it of sortItems(items, 'exp')) {
    const k = validExp(it.exp) ? it.exp : '';
    if (!out.has(k)) out.set(k, { exp: k, items: [] });
    out.get(k).items.push(it);
  }
  return [...out.values()];
}

/** Clave para no repetir un elemento al añadir desde una plantilla: nombre + presentación */
export const itemKey = (it) => `${norm(String(it?.name || '').trim())}|${norm(String(it?.pres || '').trim())}`;
/** Elementos de la plantilla que el maletín aún no tiene */
export function missingFromTemplate(existing, tplItems) {
  const have = new Set(existing.map(itemKey));
  const seen = new Set();
  return tplItems.filter((t) => { const k = itemKey(t); if (have.has(k) || seen.has(k)) return false; seen.add(k); return true; });
}

/** Texto de búsqueda de un elemento */
export const itemText = (it, kitName = '') => norm([it.name, it.pres, it.lot, it.note, it.place, fmtExp(it.exp), kitName].filter(Boolean).join(' '));
export const itemMatches = (it, words, kitName = '') => { const s = itemText(it, kitName); return words.every((w) => s.includes(w)); };

/** Nombre completo para listas: «Midazolam 15 mg/3 mL amp» */
export const itemLabel = (it) => [String(it.name || '').trim() || 'Sin nombre', String(it.pres || '').trim()].filter(Boolean).join(' ');

/**
 * Línea de reposición de un elemento (o null si no hace falta nada):
 * «Midazolam 15 mg/3 mL amp: 3 (2 caducados 10/2026 · lote AB12; falta 1)»
 * Se piden las unidades que hay y caducan (hay que cambiarlas) + las que faltan.
 */
export function restockLine(it, now = Date.now(), soon = 'd30') {
  if (!needsRestock(it, now, soon)) return null;
  const st = itemState(it, now);
  const have = num(it.have);
  const limit = EXP_STATES[soon]?.rank ?? 1;
  const expiring = st.key !== 'none' && EXP_STATES[st.key].rank <= limit;
  const change = expiring ? have : 0;
  const total = change + st.missing;
  const why = [];
  if (expiring) {
    const lot = String(it.lot || '').trim();
    const verb = st.key === 'expired' ? (change === 1 ? 'caducado' : 'caducados') : (change === 1 ? 'caduca' : 'caducan');
    why.push(`${change ? `${change} ${verb}` : st.key === 'expired' ? 'caducado' : 'caduca'} ${fmtExp(it.exp)}${lot ? ` · lote ${lot}` : ''}`);
  }
  if (st.missing) why.push(`falta${st.missing === 1 ? '' : 'n'} ${st.missing}`);
  return `${itemLabel(it)}: ${total || '—'} (${why.join('; ')})`;
}

const dateEs = (now) => new Date(now).toLocaleDateString('es-ES', { day: 'numeric', month: 'numeric', year: 'numeric' });

/**
 * Lista de reposición de uno o varios maletines: [{kit, items}] → texto para copiar o enviar.
 * soon: 'expired' (solo caducado) | 'd30' | 'd90'
 */
export function restockText(groups, now = Date.now(), soon = 'd30') {
  const blocks = [];
  let n = 0;
  for (const g of groups) {
    const lines = sortItems(g.items, 'name', now).map((it) => restockLine(it, now, soon)).filter(Boolean);
    if (!lines.length) continue;
    n += lines.length;
    blocks.push([`Reposición — ${g.kit?.name || 'Maletín'} (${dateEs(now)})`, ...lines.map((l) => `- ${l}`)].join('\n'));
  }
  return { text: blocks.join('\n\n'), count: n };
}

/** Lista completa de un maletín (para copiar o el .zip en texto) */
export function inventoryText(kit, items, now = Date.now()) {
  const lines = [`${kit?.name || 'Maletín'} — inventario (${dateEs(now)})`];
  for (const g of groupByPlace(sortItems(items, 'place', now), kit?.sections)) {
    if (g.place) lines.push('', `${g.place}:`);
    else if (lines.length > 1) lines.push('', 'Sin apartado:');
    for (const it of g.items) {
      const st = itemState(it, now);
      const bits = [`${num(it.have)}/${num(it.qty)}`];
      if (validExp(it.exp)) bits.push(`cad. ${fmtExp(it.exp)}${st.key === 'expired' ? ' (CADUCADO)' : ''}`);
      if (it.lot) bits.push(`lote ${it.lot}`);
      const cs = condList(it.cond).map((c) => condOf(c).name.toLowerCase());
      if (cs.length) bits.push(cs.join(', '));
      lines.push(`- ${itemLabel(it)}: ${bits.join(' · ')}`);
    }
  }
  return lines.join('\n');
}

/** Revisión en curso: ¿está marcado este elemento? */
export const isChecked = (it, kit) => !!(kit?.reviewAt && Number(it?.checkedAt) >= Number(kit.reviewAt));
