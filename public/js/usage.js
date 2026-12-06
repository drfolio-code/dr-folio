// «Más usados» de Inicio (v1.77.0): cuántas veces abres cada apunte, prerredactado o info paciente.
// Solo en este dispositivo (localStorage), sin escrituras a Firestore.
//   drfolio.usage = { 'n:ID' | 's:ID' | 'i:ID': [ms, ms, …] }  (las últimas 40 aperturas de cada uno)
// Copiar un prerredactado cuenta como uso. Puntuación: últimos 30 días × 3 + lo anterior × 1 (y lo más reciente primero a igualdad).
const KEY = 'drfolio.usage';
const MAX_HITS = 40;
const MAX_ITEMS = 300;
const DAY = 864e5;

function read() {
  try { const v = JSON.parse(localStorage.getItem(KEY) || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; }
}
function write(m) {
  // Se guardan como mucho MAX_ITEMS (los de menos puntuación salen)
  const keys = Object.keys(m);
  if (keys.length > MAX_ITEMS) {
    const now = Date.now();
    keys.sort((a, b) => score(m[b], now) - score(m[a], now)).slice(MAX_ITEMS).forEach((k) => delete m[k]);
  }
  try { localStorage.setItem(KEY, JSON.stringify(m)); } catch { /* lleno: no pasa nada */ }
}
/** Puntuación de una lista de aperturas (ms) */
export function score(hits = [], now = Date.now()) {
  let s = 0;
  for (const t of hits) s += now - t <= 30 * DAY ? 3 : 1;
  return s;
}
/** Cuenta una apertura (o una copia). kind: 'n' apunte · 's' prerredactado · 'i' info paciente */
export function bump(kind, id) {
  if (!id) return;
  const m = read();
  const k = `${kind}:${id}`;
  const list = Array.isArray(m[k]) ? m[k] : [];
  const now = Date.now();
  // Dos aperturas seguidas en menos de 10 s cuentan una vez (abrir, volver, abrir)
  if (list.length && now - list[list.length - 1] < 10000) return;
  list.push(now);
  m[k] = list.slice(-MAX_HITS);
  write(m);
}
/** Quitar de «Más usados» (se olvida su historial en este dispositivo) */
export function forget(kind, id) {
  const m = read();
  delete m[`${kind}:${id}`];
  write(m);
}
/** Los más usados: [{kind, id, score, last}], de más a menos. exists(kind, id) filtra los borrados. */
export function topUsed(n = 10, exists = () => true) {
  const m = read();
  const now = Date.now();
  return Object.entries(m)
    .map(([k, hits]) => { const i = k.indexOf(':'); return { kind: k.slice(0, i), id: k.slice(i + 1), score: score(hits, now), last: hits[hits.length - 1] || 0 }; })
    .filter((x) => x.score > 0 && exists(x.kind, x.id))
    .sort((a, b) => b.score - a.score || b.last - a.last)
    .slice(0, n);
}
/** Borra todo el historial de uso de este dispositivo */
export function clearUsage() { localStorage.removeItem(KEY); }
