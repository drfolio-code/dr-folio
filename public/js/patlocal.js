// Identificación de pacientes SOLO EN ESTE DISPOSITIVO (v1.64.0): CIA/AR, fecha de nacimiento y teléfonos.
// Nunca se suben a Firebase ni van en la copia de seguridad. Se guardan cifrados (AES-GCM 256) en IndexedDB
// `drfolio-patlocal` con una clave que sale del PIN (PBKDF2-SHA256, 250.000 vueltas, sal aleatoria). El PIN no se guarda:
// solo un «testigo» cifrado para saber si es el correcto. La clave vive en memoria mientras está desbloqueado.
import { cleanLocal, localEmpty } from './patients.js';

const DB = 'drfolio-patlocal';
const ITER = 250000;
const enc = new TextEncoder();
const dec = new TextDecoder();
let key = null;            // CryptoKey mientras está desbloqueado
let cache = new Map();     // pid → { cia, dob, phones } (descifrado, solo en memoria)
let vaultMeta;             // undefined = sin leer · null = no hay PIN · objeto
let fails = 0, waitUntil = 0;
const listeners = new Set();
let lockTimer = null;
const LOCK_MS = 15 * 60 * 1000; // se bloquea solo tras 15 min sin usarlo

export const supported = () => typeof indexedDB !== 'undefined' && !!globalThis.crypto?.subtle;
export const onLocalChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = () => listeners.forEach((fn) => { try { fn(); } catch (e) { console.warn(e); } });

function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('meta'); d.createObjectStore('recs'); };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function tx(store, mode, fn) {
  const d = await idb();
  try {
    return await new Promise((res, rej) => {
      const t = d.transaction(store, mode);
      const out = fn(t.objectStore(store));
      t.oncomplete = () => res(out instanceof IDBRequest ? out.result : out);
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error);
    });
  } finally { d.close(); }
}
const getAll = async (store) => {
  const d = await idb();
  try {
    return await new Promise((res, rej) => {
      const t = d.transaction(store, 'readonly');
      const s = t.objectStore(store);
      const keys = s.getAllKeys(); const vals = s.getAll();
      t.oncomplete = () => res(keys.result.map((k, i) => [k, vals.result[i]]));
      t.onerror = () => rej(t.error);
    });
  } finally { d.close(); }
};

const b64 = (u8) => btoa(String.fromCharCode(...new Uint8Array(u8)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function derive(pin, salt, iter = ITER) {
  const base = await crypto.subtle.importKey('raw', enc.encode(String(pin)), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function seal(k, obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, enc.encode(JSON.stringify(obj)));
  return { iv: b64(iv), ct: b64(ct) };
}
async function open(k, box) {
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv) }, k, unb64(box.ct));
  return JSON.parse(dec.decode(pt));
}

/** ¿Hay PIN creado en este dispositivo? */
export async function hasVault() {
  if (vaultMeta === undefined) {
    try { vaultMeta = supported() ? (await tx('meta', 'readonly', (s) => s.get('vault'))) || null : null; } catch (e) { console.warn(e); vaultMeta = null; }
  }
  return !!vaultMeta;
}
export const vaultKnown = () => vaultMeta !== undefined;
export const vaultExists = () => !!vaultMeta;
export const isUnlocked = () => !!key;
/** Nº de pacientes con datos en este dispositivo (solo desbloqueado) */
export const localCount = () => [...cache.values()].filter((r) => !localEmpty(r)).length;

export const pinOk = (pin) => /^\d{4,8}$/.test(String(pin || ''));

/** Crea el PIN (si no había). Queda desbloqueado. */
export async function setupPin(pin) {
  if (!pinOk(pin)) throw new Error('El PIN son de 4 a 8 cifras');
  if (await hasVault()) throw new Error('Ya hay un PIN en este dispositivo');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const k = await derive(pin, salt);
  const meta = { v: 1, salt: b64(salt), iter: ITER, check: await seal(k, { ok: 'drfolio' }), createdAt: Date.now() };
  await tx('meta', 'readwrite', (s) => s.put(meta, 'vault'));
  vaultMeta = meta; key = k; cache = new Map(); fails = 0;
  touch(); emit();
}

/** Desbloquea con el PIN → true/false. Tras 5 fallos, espera creciente. */
export async function unlock(pin) {
  if (!await hasVault()) return false;
  const now = Date.now();
  if (now < waitUntil) throw new Error(`Demasiados intentos. Espera ${Math.ceil((waitUntil - now) / 1000)} s.`);
  let k;
  try {
    k = await derive(pin, unb64(vaultMeta.salt), vaultMeta.iter || ITER);
    const c = await open(k, vaultMeta.check);
    if (c?.ok !== 'drfolio') throw new Error('PIN');
  } catch {
    fails++;
    if (fails >= 5) waitUntil = Date.now() + Math.min(300, 15 * 2 ** (fails - 5)) * 1000;
    return false;
  }
  fails = 0; key = k;
  const m = new Map();
  for (const [pid, box] of await getAll('recs')) {
    try { m.set(pid, cleanLocal(await open(k, box))); } catch (e) { console.warn('patlocal: no se pudo leer', pid, e); }
  }
  cache = m;
  touch(); emit();
  return true;
}

/** Bloquea: olvida la clave y lo descifrado */
export function lock() {
  if (!key && !cache.size) return;
  key = null; cache = new Map();
  clearTimeout(lockTimer);
  emit();
}
function touch() {
  clearTimeout(lockTimer);
  lockTimer = setTimeout(lock, LOCK_MS);
}

/** Datos de un paciente (solo desbloqueado) → { cia, dob, phones } o null */
export function getLocal(pid) {
  if (!key) return null;
  touch();
  return cache.get(pid) || null;
}

/** Guarda (o borra si queda vacío) los datos de un paciente */
export async function putLocal(pid, data) {
  if (!key) throw new Error('Desbloquea con el PIN primero');
  const r = cleanLocal(data);
  if (localEmpty(r)) { await dropLocal(pid); return; }
  const box = await seal(key, r);
  await tx('recs', 'readwrite', (s) => s.put(box, pid));
  cache.set(pid, r);
  touch(); emit();
}

/** Borra los datos de estos pacientes (también bloqueado: no hace falta el PIN para borrar) */
export async function dropLocal(...ids) {
  const list = ids.flat().filter(Boolean);
  if (!list.length || !supported()) return;
  try { await tx('recs', 'readwrite', (s) => { list.forEach((id) => s.delete(id)); }); } catch (e) { console.warn(e); }
  list.forEach((id) => cache.delete(id));
  emit();
}

/** Quita los datos de pacientes que ya no existen (borrados desde otro dispositivo). keep = Set de ids vivos. */
export async function pruneLocal(keep) {
  if (!supported() || !await hasVault()) return 0;
  let ids;
  try { ids = (await getAll('recs')).map(([k]) => k); } catch { return 0; }
  const gone = ids.filter((id) => !keep.has(id));
  if (gone.length) await dropLocal(gone);
  return gone.length;
}

/** Cambia el PIN (vuelve a cifrar todo) */
export async function changePin(oldPin, newPin) {
  if (!pinOk(newPin)) throw new Error('El PIN son de 4 a 8 cifras');
  if (!await unlock(oldPin)) throw new Error('El PIN actual no es correcto');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const k = await derive(newPin, salt);
  const meta = { v: 1, salt: b64(salt), iter: ITER, check: await seal(k, { ok: 'drfolio' }), createdAt: vaultMeta.createdAt || Date.now() };
  const boxes = [];
  for (const [pid, r] of cache) boxes.push([pid, await seal(k, r)]);
  const d = await idb();
  try {
    await new Promise((res, rej) => {
      const t = d.transaction(['meta', 'recs'], 'readwrite');
      t.objectStore('meta').put(meta, 'vault');
      const rs = t.objectStore('recs');
      rs.clear();
      boxes.forEach(([pid, b]) => rs.put(b, pid));
      t.oncomplete = res; t.onerror = () => rej(t.error);
    });
  } finally { d.close(); }
  vaultMeta = meta; key = k;
  touch(); emit();
}

/** Borra el PIN y TODOS los datos de identificación de este dispositivo */
export async function wipeAll() {
  key = null; cache = new Map(); vaultMeta = null; fails = 0; waitUntil = 0;
  clearTimeout(lockTimer);
  try { await new Promise((res) => { const r = indexedDB.deleteDatabase(DB); r.onsuccess = r.onerror = r.onblocked = () => res(); }); } catch (e) { console.warn(e); }
  emit();
}
