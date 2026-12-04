// Identificación de pacientes CIFRADA DE EXTREMO A EXTREMO (v1.67.0): CIA/AR, fecha de nacimiento y teléfonos.
// - Cada paciente lleva `idx = {iv, ct, k}`: AES-GCM 256 con la clave de datos (DEK) y el id del paciente como dato
//   asociado (no se puede pasar el cifrado de un paciente a otro). Firebase y la copia de seguridad solo ven texto ilegible.
// - La DEK es aleatoria y se guarda envuelta en `settings/patientKey` con una clave que sale de la FRASE DE ACCESO
//   (PBKDF2-SHA256, 600.000 vueltas, sal aleatoria). La frase nunca se guarda ni se envía. Cambiar la frase = volver a envolver
//   la DEK (los datos no cambian).
// - En un dispositivo de confianza se puede añadir un PIN (6-8 cifras): la DEK envuelta con el PIN se guarda solo en ese
//   dispositivo (IndexedDB `drfolio-patlocal`, clave `pin`). 5 PIN fallidos → se borra el PIN y se pide la frase.
// - Descifrado solo en memoria; se bloquea a los 15 min sin usarlo, al volver a la app tras un rato y al cerrar sesión.
// - Compatibilidad v1.65.0: lo guardado «solo en este dispositivo» (`meta.vault` + `recs`) se pasa a `idx` con `legacy*`.
import { store, put, patch, remove } from './store.js';
import { cleanLocal, localEmpty } from './patients.js';

const DB = 'drfolio-patlocal';
const KEY_DOC = 'patientKey';
const ITER_PASS = 600000;
const ITER_PIN = 300000;
const ITER_LEGACY = 250000;
const enc = new TextEncoder();
const dec = new TextDecoder();
let dek = null;            // CryptoKey de datos mientras está desbloqueado
let dekRaw = null;         // bytes de la DEK (para envolverla con un PIN o con otra frase); solo en memoria
let cache = new Map();     // pid → { ct, data } descifrado
const pending = new Set();
let fails = 0, waitUntil = 0, pinFails = 0;
let lockTimer = null;
const LOCK_MS = 15 * 60 * 1000;
const listeners = new Set();
let pinRec;                // undefined = sin leer · null = no hay · objeto

export const supported = () => !!globalThis.crypto?.subtle;
export const onLocalChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = () => listeners.forEach((fn) => { try { fn(); } catch (e) { console.warn(e); } });

// ---------- utilidades ----------
const b64 = (u8) => { let s = ''; const a = new Uint8Array(u8); for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode(...a.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const rnd = (n) => crypto.getRandomValues(new Uint8Array(n));
async function deriveKey(secret, salt, iter) {
  const base = await crypto.subtle.importKey('raw', enc.encode(String(secret).normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function sealBytes(k, bytes, aad) {
  const iv = rnd(12);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(aad) }, k, bytes);
  return { iv: b64(iv), ct: b64(ct) };
}
async function openBytes(k, box, aad) {
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv), additionalData: enc.encode(aad) }, k, unb64(box.ct)));
}
const importDek = (raw) => crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);

// ---------- IndexedDB local (PIN y datos antiguos de v1.65.0) ----------
function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('meta'); d.createObjectStore('recs'); };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function idbDo(stores, mode, fn) {
  const d = await idb();
  try {
    return await new Promise((res, rej) => {
      const t = d.transaction(stores, mode);
      const out = fn(...[stores].flat().map((s) => t.objectStore(s)));
      t.oncomplete = () => res(out instanceof IDBRequest ? out.result : out);
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error);
    });
  } finally { d.close(); }
}
const hasIDB = () => typeof indexedDB !== 'undefined';
async function readPin() {
  if (pinRec === undefined) {
    try { pinRec = hasIDB() ? (await idbDo('meta', 'readonly', (s) => s.get('pin'))) || null : null; } catch (e) { console.warn(e); pinRec = null; }
  }
  return pinRec;
}

// ---------- estado ----------
const meta = () => store.settings.get(KEY_DOC) || null;
const metaOk = (m) => !!(m && m.salt && m.wrapped?.iv && m.wrapped?.ct && m.keyId);
/** ¿Están cargados los ajustes para saber si hay clave? */
export const keyKnown = () => !!store.loaded?.settings;
/** ¿Hay frase de acceso creada (en cualquier dispositivo)? */
export const hasKey = () => metaOk(meta());
export const isUnlocked = () => !!dek;
export const passOk = (p) => String(p || '').trim().length >= 12;
export const pinOk = (p) => /^\d{6,8}$/.test(String(p || ''));
/** ¿Este dispositivo tiene PIN válido para la clave actual? (leer antes con loadPin) */
export const pinReady = () => !!(pinRec && hasKey() && pinRec.keyId === meta().keyId);
export const loadPin = () => readPin();

function touch() { clearTimeout(lockTimer); lockTimer = setTimeout(lock, LOCK_MS); }
function setDek(key, raw) { dek = key; dekRaw = raw; cache = new Map(); fails = 0; pinFails = 0; touch(); emit(); }

/** Crea la frase de acceso (primera vez, en cualquier dispositivo). Queda desbloqueado. */
export async function createKey(pass) {
  if (!passOk(pass)) throw new Error('La frase de acceso debe tener al menos 12 caracteres');
  if (!keyKnown()) throw new Error('Espera a que carguen los datos');
  if (hasKey()) throw new Error('Ya hay una frase de acceso: desbloquea con ella');
  const raw = rnd(32);
  const salt = rnd(16);
  const keyId = b64(rnd(9));
  const kek = await deriveKey(pass, salt, ITER_PASS);
  const wrapped = await sealBytes(kek, raw, `drfolio-dek:${keyId}`);
  const now = Date.now();
  put('settings', KEY_DOC, { v: 1, salt: b64(salt), iter: ITER_PASS, wrapped, keyId, createdAt: now, updatedAt: now });
  setDek(await importDek(raw), raw);
}

/** Desbloquea con la frase → true/false */
export async function unlockPass(pass) {
  const m = meta();
  if (!metaOk(m)) return false;
  if (Date.now() < waitUntil) throw new Error(`Demasiados intentos. Espera ${Math.ceil((waitUntil - Date.now()) / 1000)} s.`);
  let raw;
  try {
    const kek = await deriveKey(pass, unb64(m.salt), m.iter || ITER_PASS);
    raw = await openBytes(kek, m.wrapped, `drfolio-dek:${m.keyId}`);
  } catch {
    fails++;
    if (fails >= 5) waitUntil = Date.now() + Math.min(300, 15 * 2 ** (fails - 5)) * 1000;
    return false;
  }
  setDek(await importDek(raw), raw);
  return true;
}

/** Desbloquea con el PIN de este dispositivo → true/false. Tras 5 fallos se borra el PIN. */
export async function unlockPin(pin) {
  await readPin();
  if (!pinReady()) return false;
  try {
    const k = await deriveKey(pin, unb64(pinRec.salt), pinRec.iter || ITER_PIN);
    const raw = await openBytes(k, pinRec.wrapped, `drfolio-pin:${pinRec.keyId}`);
    setDek(await importDek(raw), raw);
    return true;
  } catch {
    pinFails++;
    if (pinFails >= 5) { await forgetPin(); throw new Error('5 PIN incorrectos: se ha borrado el PIN de este dispositivo. Usa la frase de acceso.'); }
    return false;
  }
}

/** Guarda un PIN en este dispositivo (desbloqueado y no en ordenador público) */
export async function setPin(pin) {
  if (!dekRaw) throw new Error('Desbloquea primero');
  if (!pinOk(pin)) throw new Error('El PIN son de 6 a 8 cifras');
  const keyId = meta().keyId;
  const salt = rnd(16);
  const k = await deriveKey(pin, salt, ITER_PIN);
  const rec = { v: 1, keyId, salt: b64(salt), iter: ITER_PIN, wrapped: await sealBytes(k, dekRaw, `drfolio-pin:${keyId}`), createdAt: Date.now() };
  await idbDo('meta', 'readwrite', (s) => s.put(rec, 'pin'));
  pinRec = rec; pinFails = 0;
  emit();
}
export async function forgetPin() {
  pinRec = null;
  try { if (hasIDB()) await idbDo('meta', 'readwrite', (s) => s.delete('pin')); } catch (e) { console.warn(e); }
  emit();
}

/** Cambia la frase de acceso (los datos no cambian; los PIN siguen valiendo) */
export async function changePass(oldPass, newPass) {
  if (!passOk(newPass)) throw new Error('La frase nueva debe tener al menos 12 caracteres');
  if (!await unlockPass(oldPass)) throw new Error('La frase actual no es correcta');
  const m = meta();
  const salt = rnd(16);
  const kek = await deriveKey(newPass, salt, ITER_PASS);
  const wrapped = await sealBytes(kek, dekRaw, `drfolio-dek:${m.keyId}`);
  patch('settings', KEY_DOC, { salt: b64(salt), iter: ITER_PASS, wrapped, updatedAt: Date.now() });
}

export function lock() {
  clearTimeout(lockTimer);
  if (!dek && !cache.size) return;
  dek = null; dekRaw = null; cache = new Map();
  emit();
}

// ---------- datos de un paciente ----------
/** Cifra { cia, dob, phones } para el paciente pid → { iv, ct, k } o null si está vacío */
export async function sealIds(pid, data) {
  if (!dek) throw new Error('Desbloquea primero');
  const r = cleanLocal(data);
  if (localEmpty(r)) return null;
  const box = await sealBytes(dek, enc.encode(JSON.stringify(r)), `drfolio-pat:${pid}`);
  cache.set(pid, { ct: box.ct, data: r });
  touch();
  return { ...box, k: meta().keyId };
}
/** Identificación descifrada: null = no hay / bloqueado · undefined = descifrando · { error } si no se puede */
export function idsOf(p) {
  if (!dek || !p) return null;
  const box = p.idx;
  if (!box?.ct || !box?.iv) return null;
  touch();
  const c = cache.get(p.id);
  if (c && c.ct === box.ct) return c.data;
  if (!pending.has(p.id)) {
    pending.add(p.id);
    openIds(p.id, box).then((data) => { cache.set(p.id, { ct: box.ct, data }); }).finally(() => { pending.delete(p.id); emit(); });
  }
  return undefined;
}
async function openIds(pid, box) {
  try { return cleanLocal(JSON.parse(dec.decode(await openBytes(dek, box, `drfolio-pat:${pid}`)))); } catch (e) { console.warn('patlocal: no se pudo descifrar', pid, e); return { error: true }; }
}
/** Descifra todos (para buscar por CIA o teléfono) */
export async function openAll(list) {
  if (!dek) return;
  await Promise.all(list.filter((p) => p.idx?.ct && cache.get(p.id)?.ct !== p.idx.ct).map(async (p) => {
    cache.set(p.id, { ct: p.idx.ct, data: await openIds(p.id, p.idx) });
  }));
  emit();
}
/** Caché sin pedir descifrar (buscador) */
export const idsCached = (p) => (dek && p?.idx?.ct && cache.get(p.id)?.ct === p.idx.ct ? cache.get(p.id).data : null);

/** Olvidé la frase: borra la clave y la identificación de todos los pacientes (lo clínico no cambia) */
export async function wipeKey(patients) {
  lock();
  for (const p of patients) if (p.idx) patch('patients', p.id, { idx: null });
  remove('settings', KEY_DOC);
  await forgetPin();
}

// ---------- datos antiguos «solo en este dispositivo» (v1.65.0) ----------
/** Nº de pacientes con identificación antigua en este dispositivo */
export async function legacyCount() {
  if (!hasIDB()) return 0;
  try {
    const vault = await idbDo('meta', 'readonly', (s) => s.get('vault'));
    if (!vault) return 0;
    return await idbDo('recs', 'readonly', (s) => s.count());
  } catch { return 0; }
}
/** Lee los datos antiguos con el PIN antiguo → Map(pid → datos) o null si el PIN no vale */
export async function legacyRead(pin) {
  const vault = await idbDo('meta', 'readonly', (s) => s.get('vault'));
  if (!vault) return new Map();
  const oldOpen = async (k, box) => JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv) }, k, unb64(box.ct))));
  let k;
  try {
    k = await deriveKey(pin, unb64(vault.salt), vault.iter || ITER_LEGACY);
    if ((await oldOpen(k, vault.check))?.ok !== 'drfolio') return null;
  } catch { return null; }
  const d = await idb();
  const rows = await new Promise((res, rej) => {
    const t = d.transaction('recs', 'readonly'); const s = t.objectStore('recs');
    const ks = s.getAllKeys(); const vs = s.getAll();
    t.oncomplete = () => res(ks.result.map((key, i) => [key, vs.result[i]])); t.onerror = () => rej(t.error);
  }).finally(() => d.close());
  const m = new Map();
  for (const [pid, box] of rows) { try { m.set(pid, cleanLocal(await oldOpen(k, box))); } catch { /* ilegible */ } }
  return m;
}
export async function legacyWipe() {
  if (!hasIDB()) return;
  try { await idbDo(['meta', 'recs'], 'readwrite', (m, r) => { m.delete('vault'); r.clear(); }); } catch (e) { console.warn(e); }
  emit();
}
