// Identificación de pacientes CIFRADA DE EXTREMO A EXTREMO (v1.67.0): CIA/AR, fecha de nacimiento y teléfonos.
// - Cada paciente lleva `idx = {iv, ct, k}`: AES-GCM 256 con la clave de datos (DEK) y el id del paciente como dato
//   asociado (no se puede pasar el cifrado de un paciente a otro). Firebase y la copia de seguridad solo ven texto ilegible.
// - La DEK es aleatoria y se guarda envuelta en `settings/patientKey` con una clave que sale de la FRASE DE ACCESO
//   (PBKDF2-SHA256, 600.000 vueltas, sal aleatoria). La frase nunca se guarda ni se envía. Cambiar la frase = volver a envolver
//   la DEK (los datos no cambian).
// - En un dispositivo de confianza se puede añadir un PIN (6-8 cifras): la DEK envuelta con el PIN se guarda solo en ese
//   dispositivo (IndexedDB `drfolio-patlocal`, clave `pin`). 5 PIN fallidos → se borra el PIN y se pide la frase.
// - Descifrado solo en memoria; se bloquea a los 15 min sin usarlo, al volver a la app tras un rato y al cerrar sesión.
// - v1.68.0: en lugar de una frase, un CÓDIGO DE RECUPERACIÓN aleatorio (meta.mode = 'recovery', 24 caracteres, se imprime
//   y se guarda) + Face ID / huella en el móvil (WebAuthn con la extensión PRF: la clave que sale del Face ID envuelve la DEK,
//   en IndexedDB clave `bio`) + «Aprobar desde el móvil» para los demás dispositivos: el otro dispositivo publica una clave
//   pública ECDH (P-256) en `settings/unlockReq` y enseña un código de 4 cifras (sale de la huella SHA-256 de esa clave); el
//   móvil enseña el mismo código, se aprueba con Face ID y devuelve la DEK cifrada solo para esa clave (ECDH + HKDF +
//   AES-GCM). Firebase solo ve claves públicas y texto cifrado. La petición caduca a los 3 min.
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
let bioRec;                // igual, para Face ID / huella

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
  if (pinRec === undefined || bioRec === undefined) {
    // v1.74.1: en iOS, al volver del segundo plano, abrir IndexedDB a veces falla una vez («connection lost»): se reintenta
    // y, si sigue fallando, NO se da por perdido el Face ID/PIN (se vuelve a leer la próxima vez).
    for (let i = 0; i < 3; i++) {
      try {
        const [a, b] = hasIDB() ? await idbDo('meta', 'readonly', (s) => [s.get('pin'), s.get('bio')]) : [null, null];
        pinRec = a?.result || null; bioRec = b?.result || null;
        break;
      } catch (e) { console.warn(e); await new Promise((r) => setTimeout(r, 250 * (i + 1))); }
    }
    if (pinRec === undefined || bioRec === undefined) return null;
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
export async function createKey(pass, { mode = 'pass' } = {}) {
  if (mode === 'recovery') pass = normRecovery(pass);
  if (!passOk(pass)) throw new Error('La frase de acceso debe tener al menos 12 caracteres');
  if (!keyKnown()) throw new Error('Espera a que carguen los datos');
  if (hasKey()) throw new Error('Ya hay una frase de acceso: desbloquea con ella');
  const raw = rnd(32);
  const salt = rnd(16);
  const keyId = b64(rnd(9));
  const kek = await deriveKey(pass, salt, ITER_PASS);
  const wrapped = await sealBytes(kek, raw, `drfolio-dek:${keyId}`);
  const now = Date.now();
  put('settings', KEY_DOC, { v: 1, mode, salt: b64(salt), iter: ITER_PASS, wrapped, keyId, createdAt: now, updatedAt: now });
  setDek(await importDek(raw), raw);
}

/** Desbloquea con la frase → true/false */
export async function unlockPass(pass) {
  const m = meta();
  if (!metaOk(m)) return false;
  if (Date.now() < waitUntil) throw new Error(`Demasiados intentos. Espera ${Math.ceil((waitUntil - Date.now()) / 1000)} s.`);
  let raw;
  try {
    const kek = await deriveKey(m.mode === 'recovery' ? normRecovery(pass) : pass, unb64(m.salt), m.iter || ITER_PASS);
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
    if (pinFails >= 5) { await forgetPin(); throw new Error('5 PIN incorrectos: se ha borrado el PIN de este dispositivo. Usa otra forma de desbloquear.'); }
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

// ---------- código de recuperación (v1.68.0) ----------
const B32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // Crockford: sin I, L, O, U
/** ¿La clave usa código de recuperación (y no frase)? */
export const usesRecovery = () => meta()?.mode === 'recovery';
/** Normaliza lo escrito: mayúsculas, sin guiones ni espacios, O→0, I/L→1 */
export const normRecovery = (s) => String(s || '').toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
/** Código nuevo de 24 caracteres (120 bits) en grupos de 4: «7K2M-…» */
export function newRecoveryCode() {
  const r = rnd(24);
  const c = [...r].map((x) => B32[x & 31]).join('');
  return c.match(/.{4}/g).join('-');
}
/** Sustituye la frase (o el código anterior) por un código de recuperación nuevo. Hay que estar desbloqueado. */
export async function setRecovery(code) {
  if (!dekRaw) throw new Error('Desbloquea primero');
  const m = meta();
  const salt = rnd(16);
  const kek = await deriveKey(normRecovery(code), salt, ITER_PASS);
  const wrapped = await sealBytes(kek, dekRaw, `drfolio-dek:${m.keyId}`);
  patch('settings', KEY_DOC, { mode: 'recovery', salt: b64(salt), iter: ITER_PASS, wrapped, updatedAt: Date.now() });
}

// ---------- Face ID / huella (WebAuthn PRF, v1.68.0) ----------
const PRF_INFO = enc.encode('drfolio-bio-v1');
async function prfKey(out) {
  const base = await crypto.subtle.importKey('raw', out, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: PRF_INFO }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
/** ¿Este navegador puede usar Face ID / huella? */
export async function bioSupported() {
  try {
    if (!globalThis.PublicKeyCredential || !navigator.credentials?.create) return false;
    return !!await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch { return false; }
}
/** ¿Este dispositivo tiene Face ID activado para la clave actual? (leer antes con loadPin) */
export const bioReady = () => !!(bioRec && hasKey() && bioRec.keyId === meta().keyId);
const bioErr = (e) => {
  if (e?.name === 'NotAllowedError' || e?.name === 'AbortError') return Object.assign(new Error('Cancelado'), { cancelled: true });
  return e;
};
async function prfGet(credId, salt) {
  const cred = await navigator.credentials.get({ publicKey: {
    challenge: rnd(32), rpId: location.hostname, timeout: 60000, userVerification: 'required',
    allowCredentials: [{ type: 'public-key', id: unb64(credId) }],
    extensions: { prf: { eval: { first: unb64(salt) } } }
  } });
  const out = cred?.getClientExtensionResults?.().prf?.results?.first;
  if (!out) throw new Error('Este navegador no permite usar Face ID aquí (falta PRF). Usa un PIN.');
  return out;
}
/**
 * Activa Face ID / huella en este dispositivo. Hay que estar desbloqueado.
 * → 'ok' · 'again' (el navegador pide confirmar otra vez: llamar a bioFinish() desde un botón)
 */
let bioPending = null;
export async function bioSetup() {
  if (!dekRaw) throw new Error('Desbloquea primero');
  const salt = rnd(32);
  let cred;
  try {
    cred = await navigator.credentials.create({ publicKey: {
      rp: { name: 'Dr.Folio', id: location.hostname },
      user: { id: rnd(16), name: 'Dr.Folio · pacientes', displayName: 'Dr.Folio · identificación de pacientes' },
      challenge: rnd(32), timeout: 60000,
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'preferred' },
      extensions: { prf: { eval: { first: salt } } }
    } });
  } catch (e) { throw bioErr(e); }
  const ext = cred?.getClientExtensionResults?.().prf;
  if (ext && ext.enabled === false) throw new Error('Este navegador no permite usar Face ID para cifrar. Usa un PIN.');
  bioPending = { credId: b64(cred.rawId), salt: b64(salt) };
  if (ext?.results?.first) { await bioStore(ext.results.first); return 'ok'; }
  return 'again';
}
/** Segundo paso de bioSetup (desde un toque: Safari lo exige) */
export async function bioFinish() {
  if (!bioPending) throw new Error('Vuelve a empezar');
  let out;
  try { out = await prfGet(bioPending.credId, bioPending.salt); } catch (e) { throw bioErr(e); }
  await bioStore(out);
}
async function bioStore(out) {
  const keyId = meta().keyId;
  const k = await prfKey(out);
  const rec = { v: 1, keyId, ...bioPending, wrapped: await sealBytes(k, dekRaw, `drfolio-bio:${keyId}`), createdAt: Date.now() };
  await idbDo('meta', 'readwrite', (s) => s.put(rec, 'bio'));
  bioRec = rec; bioPending = null;
  emit();
}
/** Desbloquea con Face ID → true. Lanza { cancelled } si se cancela. */
export async function bioUnlock() {
  await readPin();
  if (!bioReady()) return false;
  let out;
  try { out = await prfGet(bioRec.credId, bioRec.salt); } catch (e) { throw bioErr(e); }
  const raw = await openBytes(await prfKey(out), bioRec.wrapped, `drfolio-bio:${bioRec.keyId}`);
  setDek(await importDek(raw), raw);
  return true;
}
export async function bioForget() {
  bioRec = null;
  try { if (hasIDB()) await idbDo('meta', 'readwrite', (s) => s.delete('bio')); } catch (e) { console.warn(e); }
  emit();
}

// ---------- aprobar desde el móvil (v1.68.0) ----------
const REQ_DOC = 'unlockReq';
const REQ_MS = 3 * 60 * 1000;
const tabId = b64(rnd(9));
const ECDH = { name: 'ECDH', namedCurve: 'P-256' };
/** Código de 4 cifras que sale de la clave pública (lo enseñan los dos dispositivos) */
export async function reqCode(pub) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', unb64(pub)));
  return String(((h[0] << 16) | (h[1] << 8) | h[2]) % 10000).padStart(4, '0');
}
async function xferKey(priv, pubB64, rid) {
  const pub = await crypto.subtle.importKey('raw', unb64(pubB64), ECDH, false, []);
  const bits = await crypto.subtle.deriveBits({ name: 'ECDH', public: pub }, priv, 256);
  const base = await crypto.subtle.importKey('raw', bits, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: enc.encode(rid), info: enc.encode('drfolio-xfer-v1') }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
/** Petición pendiente de otro dispositivo (o null) */
export function pendingReq() {
  const r = store.settings?.get(REQ_DOC);
  if (!r || r.status !== 'pending' || r.tab === tabId || !r.pub || !r.id) return null;
  if (Date.now() > (r.expiresAt || 0) + 60000) return null;
  return r;
}
/**
 * Pide acceso desde este dispositivo. → { code, done: Promise<'ok'|'denied'|'expired'|'cancel'>, cancel() }
 */
export async function requestUnlock(label) {
  if (!hasKey()) throw new Error('Todavía no hay clave');
  const kp = await crypto.subtle.generateKey(ECDH, false, ['deriveBits']);
  const pub = b64(await crypto.subtle.exportKey('raw', kp.publicKey));
  const id = b64(rnd(9)).replace(/[+/=]/g, 'x');
  const now = Date.now();
  put('settings', REQ_DOC, { id, tab: tabId, pub, label: String(label || '').slice(0, 80), status: 'pending', resp: null, createdAt: now, expiresAt: now + REQ_MS, updatedAt: now });
  const code = await reqCode(pub);
  let stop = false, timer = null;
  const done = new Promise((res) => {
    const end = (v) => { stop = true; clearInterval(timer); res(v); };
    timer = setInterval(async () => {
      if (stop) return;
      const r = store.settings?.get(REQ_DOC);
      if (!r || r.id !== id) return end('cancel');
      if (r.status === 'denied') { remove('settings', REQ_DOC); return end('denied'); }
      if (Date.now() > now + REQ_MS) { remove('settings', REQ_DOC); return end('expired'); }
      if (r.status === 'approved' && r.resp?.pub) {
        stop = true;
        try {
          const k = await xferKey(kp.privateKey, r.resp.pub, id);
          const raw = await openBytes(k, r.resp, `drfolio-xfer:${id}:${meta().keyId}`);
          setDek(await importDek(raw), raw);
          remove('settings', REQ_DOC);
          end('ok');
        } catch (e) { console.warn(e); remove('settings', REQ_DOC); end('denied'); }
      }
    }, 600);
  });
  return { code, done, cancel: () => { if (stop) return; stop = true; clearInterval(timer); const r = store.settings?.get(REQ_DOC); if (r?.id === id) remove('settings', REQ_DOC); } };
}
/** Aprueba la petición (este dispositivo tiene que estar desbloqueado) */
export async function approveReq(req) {
  if (!dekRaw) throw new Error('Desbloquea primero');
  const cur = store.settings?.get(REQ_DOC);
  if (!cur || cur.id !== req.id || cur.pub !== req.pub || cur.status !== 'pending') throw new Error('La petición ya no está');
  const kp = await crypto.subtle.generateKey(ECDH, false, ['deriveBits']);
  const k = await xferKey(kp.privateKey, req.pub, req.id);
  const box = await sealBytes(k, dekRaw, `drfolio-xfer:${req.id}:${meta().keyId}`);
  patch('settings', REQ_DOC, { status: 'approved', resp: { ...box, pub: b64(await crypto.subtle.exportKey('raw', kp.publicKey)) }, updatedAt: Date.now() });
}
export function denyReq(req) {
  const cur = store.settings?.get(REQ_DOC);
  if (cur?.id === req.id) patch('settings', REQ_DOC, { status: 'denied', updatedAt: Date.now() });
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
  await bioForget();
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
