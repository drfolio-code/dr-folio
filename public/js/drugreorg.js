// Nueva organización del Vademécum por grupo terapéutico (v1.30.0, plantilla v5): asistente «Revisar».
// Solo cambia la carpeta (folderId) de las fichas que están en carpetas de la plantilla, nunca su contenido.
// Las carpetas creadas por el usuario (y lo que hay dentro) no se tocan. Las carpetas antiguas de la plantilla que
// quedan vacías se borran. Antes se descarga una copia de seguridad completa (como «Reemplazar» al restaurar).
// El mapeo (fármaco → carpeta y carpeta antigua → carpeta nueva) viene en la propia plantilla (tools/mk_template5.py).
import { writeBatch } from '../vendor/libs.js';
import { db } from './db.js';
import { store, put, newId, childFolders, folderPath, ref, commitBatch } from './store.js';
import { el, norm, download, $ } from './util.js';
import { toast, modal } from './ui.js';
import { icon } from './icons.js';
import { drugKey, baseKey, ensureScopeTag, presGroup } from './drugbody.js';
import { addQuota, budget, buildBackup } from './backup.js';
import { atcPath, ATC_TOPS, ATC_PATHS, OLD_ATC_PATHS, isTopicalAtc } from './drugatc.js';
import { ATC_BY_NAME } from './drugatcdata.js';

export const REORG_VERSION = 1;
export const UNSORTED = 'Sin clasificar';
const SEP = ' › ';
// Carpetas principales de la organización antigua (v2–v4) que ya no existen en la nueva: si queda alguna, sale el aviso
const OLD_TOPS = ['Montaña y rescate', 'Soporte vital y urgencias', 'Hematología', 'Musculoesquelético', 'Urología', 'Ginecología y obstetricia', 'Alergia', 'Antídotos y toxicología'];
const DF = () => store.drugFolders;
const st = () => store.settings?.get('vademecum') || {};
const nk = (s) => norm(String(s || '')).replace(/\s+/g, ' ').trim();
const pathOf = (id) => folderPath(id, DF()).map((f) => f.name).join(SEP);

/** ¿Sale el aviso «Nueva organización por carpetas»? (solo perfil adulto: las carpetas pediátricas son aparte) */
export function reorgPending() {
  if (!store.loaded.settings || !store.loaded.drugFolders || !store.loaded.drugs) return false;
  const s = st();
  if ((s.reorg || 0) >= REORG_VERSION || (s.reorgDismissed || 0) >= REORG_VERSION) return false;
  const tops = new Set(OLD_TOPS.map(nk));
  return [...DF().values()].some((f) => !f.parentId && f.profile !== 'ped' && tops.has(nk(f.name)));
}
export function dismissReorg() { put('settings', 'vademecum', { reorgDismissed: REORG_VERSION, updatedAt: Date.now() }); }

/** Carpeta con esa ruta de nombres (sin crearla) */
function findPath(names) {
  let parent = null, f = null;
  for (const n of names) {
    f = childFolders(parent, DF()).find((x) => nk(x.name) === nk(n) && x.profile !== 'ped');
    if (!f) return null;
    parent = f.id;
  }
  return f;
}

/** Plan (no escribe nada). tpl = plantilla v5 ya leída. */
export function planReorg(tpl) {
  const R = tpl.reorg || {};
  const fmap = R.folderMap || {};
  const structure = R.structure || [];
  const byName = new Map(), byBase = new Map();
  for (const [name, x] of Object.entries(R.drugFolders || {})) { byName.set(drugKey(name), x.to); if (!byBase.has(baseKey(name))) byBase.set(baseKey(name), x.to); }
  // Rutas de la plantilla (antiguas y nuevas) y sus carpetas principales: lo demás es tuyo y no se toca
  const tplPaths = new Set();
  for (const p of [...Object.keys(fmap), ...structure]) { const parts = p.split(SEP); for (let i = 1; i <= parts.length; i++) tplPaths.add(nk(parts.slice(0, i).join(SEP))); }
  const isTpl = (path) => tplPaths.has(nk(path));
  const mountain = new Set((R.mountainFolders || ['Montaña y rescate']).map(nk));
  const moves = [];
  let kept = 0;
  for (const d of store.drugs.values()) {
    if (d.profile === 'ped') continue;
    if (!d.folderId || !DF().has(d.folderId)) continue;
    const from = pathOf(d.folderId);
    if (!isTpl(from)) { kept++; continue; }
    const fk = Object.keys(fmap).find((k) => nk(k) === nk(from));
    const to = byName.get(drugKey(d.name)) || byBase.get(baseKey(d.name)) || (fk && fmap[fk]) || (structure.some((p) => nk(p) === nk(from)) ? from : UNSORTED);
    const mont = mountain.has(nk(from.split(SEP)[0]));
    if (nk(to) === nk(from)) continue;
    moves.push({ d, from, to, mont, unsorted: to === UNSORTED });
  }
  // Carpetas nuevas que hay que crear
  const need = new Set(moves.map((m) => m.to));
  const create = [...need].filter((p) => !findPath(p.split(SEP)));
  // Carpetas de la plantilla que se quedan vacías (de abajo arriba): sin fichas (ni en la papelera), sin subcarpetas
  // que se queden y sin enlaces propios. Las de la organización nueva no se borran aunque estén vacías.
  const leaving = new Map(); // folderId → nº de fichas que se van
  for (const m of moves) leaving.set(m.d.folderId, (leaving.get(m.d.folderId) || 0) + 1);
  const count = new Map();
  for (const d of store.drugs.values()) if (d.folderId) count.set(d.folderId, (count.get(d.folderId) || 0) + 1);
  const isNew = (path) => structure.some((p) => nk(p) === nk(path) || nk(p).startsWith(`${nk(path)}${SEP}`)) || nk(path) === nk(UNSORTED);
  const del = new Set();
  const depth = (f) => folderPath(f.id, DF()).length;
  const folders = [...DF().values()].filter((f) => f.profile !== 'ped').sort((a, b) => depth(b) - depth(a));
  for (const f of folders) {
    const path = pathOf(f.id);
    if (!isTpl(path) || isNew(path)) continue;
    const left = (count.get(f.id) || 0) - (leaving.get(f.id) || 0);
    const subs = childFolders(f.id, DF()).filter((c) => !del.has(c.id));
    if (left <= 0 && !subs.length && !(f.resources || []).length) del.add(f.id);
  }
  // Resumen: carpeta antigua → nueva con el nº de fichas
  const pairs = new Map();
  for (const m of moves) { const k = `${m.from}\u0000${m.to}`; pairs.set(k, (pairs.get(k) || 0) + 1); }
  return { moves, create, del: [...del], kept, pairs: [...pairs].map(([k, n]) => { const [from, to] = k.split('\u0000'); return { from, to, n }; }).sort((a, b) => a.to.localeCompare(b.to, 'es') || a.from.localeCompare(b.from, 'es')), structure };
}

/** Crea (en el lote) la carpeta con esa ruta si no existe. Devuelve su id. */
function ensurePath(path, batch, structure, created) {
  let parent = null;
  const parts = path.split(SEP);
  parts.forEach((name, i) => {
    let f = childFolders(parent, DF()).find((x) => nk(x.name) === nk(name) && x.profile !== 'ped');
    if (!f) {
      const id = newId('drugFolders');
      const now = Date.now();
      const sub = parts.slice(0, i + 1).join(SEP);
      const k = structure.findIndex((p) => nk(p) === nk(sub) || nk(p).startsWith(`${nk(sub)}${SEP}`));
      const data = { name, parentId: parent, color: null, order: (k >= 0 ? k : 900) * 1000 + i, createdAt: now, updatedAt: now };
      DF().set(id, { id, ...data });
      batch.set(ref('drugFolders', id), data);
      created.push(sub);
      f = { id };
    }
    parent = f.id;
  });
  return parent;
}

/** Asistente: descarga la plantilla, enseña la vista previa y, si se acepta, hace copia y reorganiza */
export async function openReorg(ctx) {
  if (!navigator.onLine) { toast('Hace falta conexión para reorganizar (se descarga la plantilla y se hace una copia antes).', 'error', 5000); return; }
  let tpl;
  try {
    const r = await fetch(ctx.templateUrl, { cache: 'no-cache' });
    if (!r.ok) throw new Error(String(r.status));
    tpl = await r.json();
  } catch { toast('No se pudo descargar la plantilla (¿sin conexión?)', 'error', 5000); return; }
  if (!tpl.reorg) { toast('La plantilla no trae la organización nueva. Recarga la app e inténtalo otra vez.', 'error', 5000); return; }
  const plan = planReorg(tpl);
  if (!plan.moves.length && !plan.del.length) {
    put('settings', 'vademecum', { reorg: REORG_VERSION, updatedAt: Date.now() });
    toast('Tu Vademécum ya está organizado por grupo terapéutico ✓', 'ok');
    ctx.render();
    return;
  }
  const unsorted = plan.moves.filter((m) => m.unsorted).length;
  const rows = plan.pairs.map((p) => el('tr', {}, el('td', {}, p.from), el('td', { class: 'ro-arrow' }, '→'), el('td', {}, el('b', {}, p.to)), el('td', { class: 'num' }, String(p.n))));
  const ok = await modal({
    title: 'Nueva organización por carpetas',
    cls: 'reorg-modal',
    wide: true,
    body: [
      el('p', {}, 'Carpetas por grupo terapéutico, una sola carpeta por fármaco y pocas subcarpetas. Las carpetas por contexto (Montaña y rescate, Soporte vital) desaparecen: ese contexto va en las etiquetas (ámbito).'),
      el('table', { class: 'bk-table' }, el('tbody', {},
        el('tr', {}, el('td', {}, 'Fichas que cambian de carpeta'), el('td', {}, String(plan.moves.length))),
        el('tr', {}, el('td', {}, 'Carpetas nuevas'), el('td', {}, String(plan.create.length))),
        el('tr', {}, el('td', {}, 'Carpetas antiguas vacías que se borran'), el('td', {}, String(plan.del.length))),
        unsorted ? el('tr', {}, el('td', {}, `No reconocidas → «${UNSORTED}»`), el('td', {}, String(unsorted))) : null,
        plan.kept ? el('tr', {}, el('td', {}, 'En carpetas tuyas: no se tocan'), el('td', {}, String(plan.kept))) : null)),
      el('p', { class: 'bk-warn' }, icon('folder-input'), ' Solo cambia la carpeta de cada ficha: el contenido (pautas, notas, revisada…) no se toca. Antes se descarga una copia de seguridad completa.'),
      el('div', { class: 'reorg-scroll' }, el('table', { class: 'reorg-table' }, el('thead', {}, el('tr', {}, el('th', {}, 'Carpeta antigua'), el('th', {}), el('th', {}, 'Carpeta nueva'), el('th', {}, 'Fichas'))), el('tbody', {}, ...rows)))
    ],
    actions: [{ label: 'Ahora no', value: 'later' }, { label: 'Hacer copia y reorganizar', primary: true, value: 'go' }]
  });
  if (ok === 'later') { dismissReorg(); ctx.render(); toast('Puedes hacerlo cuando quieras: Vademécum ⋯ → «Reorganizar carpetas…»', 'ok', 4500); return; }
  if (ok !== 'go') return;
  const ops = plan.moves.length + plan.create.length * 2 + plan.del.length + 5;
  if (budget().w < ops) { toast('Hoy ya casi no quedan escrituras del plan gratuito. Inténtalo mañana.', 'error', 6000); return; }
  // Copia de seguridad antes (si falla, no se reorganiza)
  toast('Haciendo copia de seguridad…', '', 6000);
  try {
    const { blob } = await buildBackup({ withFiles: true });
    const d = new Date();
    const p2 = (n) => String(n).padStart(2, '0');
    download(`drfolio-copia-antes-de-reorganizar-${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}.json`, blob);
  } catch (e) { toast(`No se pudo hacer la copia: ${e.message || e}. No se ha cambiado nada.`, 'error', 7000); return; }
  ctx.flush();
  let batch = writeBatch(db), n = 0;
  const flush = () => { if (n >= 400) { commitBatch(batch); batch = writeBatch(db); n = 0; } };
  const created = [];
  const ids = new Map();
  for (const p of new Set(plan.moves.map((m) => m.to))) { ids.set(p, ensurePath(p, batch, plan.structure, created)); n += 2; flush(); }
  for (const m of plan.moves) {
    const x = { folderId: ids.get(m.to) };
    if (m.mont) x.mountainFolder = true; // estaba en «Montaña y rescate»: tendrá la etiqueta «Montaña»
    // v2.73.0: sin etiquetas en el Vademécum
    batch.set(ref('drugs', m.d.id), x, { merge: true });
    Object.assign(m.d, x);
    n++; flush();
  }
  for (const id of plan.del) { batch.delete(ref('drugFolders', id)); DF().delete(id); n++; flush(); }
  await commitBatch(batch);
  addQuota(plan.moves.length + created.length, plan.del.length);
  put('settings', 'vademecum', { reorg: REORG_VERSION, updatedAt: Date.now() });
  toast(`Reorganizado ✓ ${plan.moves.length} ficha(s) movida(s), ${created.length} carpeta(s) nueva(s), ${plan.del.length} borrada(s)`, 'ok', 5000);
  ctx.render();
}

// ====================== Carpetas pediátricas (v1.32.0) ======================
/** La misma estructura de grupos terapéuticos que la plantilla v5 (tools/mk_template5.py → STRUCTURE) */
export const GROUPS = [
  'Analgesia y anestesia › Analgésicos', 'Analgesia y anestesia › AINE', 'Analgesia y anestesia › Opioides', 'Analgesia y anestesia › Anestésicos locales y sedación',
  'Cardiovascular › Antihipertensivos y diuréticos', 'Cardiovascular › Antiarrítmicos y vasoactivos',
  'Cardiovascular › Cardiopatía isquémica e insuficiencia cardiaca', 'Cardiovascular › Hipolipemiantes',
  'Respiratorio', 'Digestivo',
  'Antiinfecciosos › Antibacterianos', 'Antiinfecciosos › Antivirales, antifúngicos y antiparasitarios', 'Antiinfecciosos › Vacunas e inmunoglobulinas',
  'Neurología y psiquiatría › Neurología', 'Neurología y psiquiatría › Psiquiatría',
  'Endocrino y metabolismo', 'Sangre y anticoagulación', 'Alergia e inmunología', 'Dermatología', 'Oftalmología y ORL',
  'Urología y ginecología', 'Aparato locomotor', 'Sueros y electrolitos', 'Antídotos'
];
// ====================== Carpetas estándar (v1.34.0): las mismas en adulto y pediátrico ======================
/**
 * Catálogo de carpetas del Vademécum. `subs` = subcarpetas de la plantilla (se crean con «Carpetas estándar»);
 * `extra` = subcarpetas sugeridas al crear una carpeta a mano (no se crean solas). Los nombres de la plantilla v5
 * no cambian (las fichas y la reorganización los usan).
 */
const LEGACY_CATALOG = [
  { name: 'Analgesia y anestesia', subs: ['Analgésicos', 'AINE', 'Opioides', 'Anestésicos locales y sedación'], extra: ['Relajantes neuromusculares'] },
  { name: 'Cardiovascular', subs: ['Antihipertensivos y diuréticos', 'Antiarrítmicos y vasoactivos', 'Cardiopatía isquémica e insuficiencia cardiaca', 'Hipolipemiantes'] },
  { name: 'Respiratorio', subs: [], extra: ['Broncodilatadores', 'Corticoides inhalados y combinaciones', 'Antitusivos y mucolíticos', 'Rinitis y descongestivos', 'Oxigenoterapia'] },
  { name: 'Digestivo', subs: [], extra: ['Antiácidos e IBP', 'Antieméticos', 'Laxantes', 'Antidiarreicos y rehidratación', 'Espasmolíticos y antiflatulentos', 'Probióticos'] },
  { name: 'Antiinfecciosos', subs: ['Antibacterianos', 'Antivirales, antifúngicos y antiparasitarios', 'Vacunas e inmunoglobulinas'], extra: ['Antituberculosos', 'Antipalúdicos'] },
  { name: 'Neurología y psiquiatría', subs: ['Neurología', 'Psiquiatría'], extra: ['Anticonvulsivantes', 'Migraña', 'Vértigo', 'TDAH', 'Sueño'] },
  { name: 'Endocrino y metabolismo', subs: [], extra: ['Antidiabéticos', 'Insulinas', 'Corticoides sistémicos', 'Tiroides', 'Vitaminas y minerales'] },
  { name: 'Sangre y anticoagulación', subs: [], extra: ['Antiagregantes', 'Anticoagulantes', 'Antianémicos', 'Hemostáticos y reversores'] },
  { name: 'Alergia e inmunología', subs: [], extra: ['Antihistamínicos', 'Anafilaxia'] },
  { name: 'Dermatología', subs: [], extra: ['Corticoides tópicos', 'Antiinfecciosos tópicos', 'Acné', 'Pediculicidas y escabicidas', 'Heridas y quemaduras'] },
  { name: 'Oftalmología y ORL', subs: [], extra: ['Oftalmológicos', 'Óticos', 'Nasales', 'Boca y garganta'] },
  { name: 'Urología y ginecología', subs: [], extra: ['Urología', 'Anticoncepción', 'Embarazo y obstetricia', 'Enuresis'] },
  { name: 'Aparato locomotor', subs: [], extra: ['Gota', 'Osteoporosis', 'Relajantes musculares', 'Infiltraciones'] },
  { name: 'Sueros y electrolitos', subs: [] },
  { name: 'Antídotos', subs: [] },
  // v1.34.0: grupos nuevos (no estaban en la plantilla)
  { name: 'Nutrición y fórmulas', subs: [], extra: ['Fórmulas infantiles', 'Suplementos'], nuevo: true },
  { name: 'Cuidados paliativos', subs: [], extra: ['Dolor', 'Síntomas digestivos', 'Disnea', 'Sedación paliativa'], nuevo: true },
  { name: 'Productos sanitarios', subs: [], extra: ['Cámaras de inhalación', 'Material de curas'], nuevo: true }
];
/** v2.74.0: carpetas estándar = la clasificación farmacológica (grupos y sus familias de drugatc.js) */
export const CATALOG = ATC_TOPS.map((name) => ({ name, subs: [...new Set([...ATC_PATHS].map((p) => p.split(SEP)).filter((a) => a.length === 2 && a[0] === name).map((a) => a[1]))], extra: [] }));

const otherProf = (p) => (p === 'ped' ? 'adult' : 'ped');
const profFolders = (p) => [...DF().values()].filter((f) => (f.profile === 'ped' ? 'ped' : 'adult') === p);
const childOf = (p, parent, name) => profFolders(p).find((x) => (x.parentId || null) === parent && nk(x.name) === nk(name));
const pathNames = (id) => folderPath(id, DF()).map((f) => f.name);

/**
 * Nombre para una carpeta nueva del Vademécum (sustituye al cuadro de texto): sugerencias de la lista estándar y de
 * las carpetas del otro perfil en el mismo sitio (para que adulto y pediátrico sean iguales), o un nombre libre.
 * Devuelve el nombre o null.
 */
export async function pickFolderName(parentId, profile) {
  const path = parentId ? pathNames(parentId) : [];
  const g = path.length === 1 ? CATALOG.find((c) => nk(c.name) === nk(path[0])) : null;
  let sugg = !parentId ? CATALOG.map((c) => c.name) : g ? [...g.subs, ...(g.extra || [])] : [];
  // las del otro perfil en la misma ruta
  let op = null;
  for (const n of path) { op = childOf(otherProf(profile), op ? op.id : null, n); if (!op) break; }
  const other = !parentId || op ? profFolders(otherProf(profile)).filter((f) => (f.parentId || null) === (parentId ? op?.id || '§' : null)).map((f) => f.name) : [];
  const seen = new Set();
  sugg = [...sugg, ...other].filter((n) => { const k = nk(n); if (seen.has(k)) return false; seen.add(k); return true; });
  const exists = (n) => !!childOf(profile, parentId || null, n);
  const input = el('input', { type: 'text', maxlength: 100, placeholder: parentId ? 'Nombre de la subcarpeta' : 'Nombre de la carpeta', autocomplete: 'off' });
  let chosen = null;
  const otherSet = new Set(other.map(nk));
  const chips = el('div', { class: 'fname-sugg' }, ...sugg.map((n) => {
    const has = exists(n);
    return el('button', { type: 'button', class: `chip ${has ? 'done' : ''}`, disabled: has, title: has ? 'Ya existe' : otherSet.has(nk(n)) ? `Existe en el ${profile === 'ped' ? 'adulto' : 'pediátrico'}` : '',
      onclick: (e) => { chosen = n; input.value = n; e.currentTarget.closest('.modal').querySelector('.modal-foot .btn.primary').click(); } },
    has ? icon('check') : null, n, !has && otherSet.has(nk(n)) && !CATALOG.some((c) => nk(c.name) === nk(n)) ? el('span', { class: 'muted small' }, ` · ${profile === 'ped' ? 'adulto' : 'pediátrico'}`) : null);
  }));
  const res = await modal({
    title: parentId ? `Nueva subcarpeta en «${path[path.length - 1]}»` : 'Nueva carpeta del Vademécum',
    body: [
      sugg.length ? el('p', { class: 'muted small' }, 'Elige una carpeta estándar (la misma organización en adulto y pediátrico) o escribe otro nombre.') : null,
      sugg.length ? chips : null,
      el('label', { class: 'rf' }, sugg.length ? 'Otro nombre' : 'Nombre', input)
    ],
    actions: [{ label: 'Cancelar' }, { label: 'Crear', primary: true, value: 'ok', onClick: () => { if (!input.value.trim()) { toast('Elige o escribe un nombre', 'error'); return false; } return true; } }],
    autofocus: !sugg.length && !matchMedia('(pointer: coarse)').matches
  });
  if (res !== 'ok') return null;
  const name = (chosen || input.value).replace(/[\/>›]/g, '-').replace(/\s+/g, ' ').trim().slice(0, 100);
  if (exists(name)) { toast(`Ya tienes «${name}» aquí`, 'error'); return null; }
  return name;
}

/** «Carpetas estándar…» (adulto o pediátrico): elige qué grupos y subcarpetas crear; las del otro perfil también se ofrecen */
export async function createStdFolders(ctx, profile) {
  const tops = CATALOG.map((c) => ({ name: c.name, subs: [...c.subs], std: new Set(c.subs.map(nk)), nuevo: !!c.nuevo }));
  // carpetas del otro perfil que no están en el catálogo (para igualar los dos perfiles)
  for (const f of profFolders(otherProf(profile)).filter((x) => !x.parentId)) {
    let g = tops.find((t) => nk(t.name) === nk(f.name));
    if (!g) tops.push(g = { name: f.name, subs: [], std: new Set(), fromOther: true });
    for (const c of profFolders(otherProf(profile)).filter((x) => x.parentId === f.id)) if (!g.subs.some((s) => nk(s) === nk(c.name))) g.subs.push(c.name);
  }
  const checks = [];
  const box = el('div', { class: 'ped-groups' });
  for (const g of tops) {
    const top = childOf(profile, null, g.name);
    const c = el('input', { type: 'checkbox', checked: false, disabled: !!top });
    const subs = g.subs.map((sname) => {
      const sx = top && childOf(profile, top.id, sname);
      const sc = el('input', { type: 'checkbox', checked: false, disabled: !!sx });
      const std = g.std.has(nk(sname));
      checks.push({ top: g.name, sub: sname, c: sc, parent: c, std });
      return el('label', { class: 'sub' }, sc, ` ${sname}${sx ? ' (ya está)' : ''}`, !std && !sx ? el('span', { class: 'muted small' }, ` · del ${profile === 'ped' ? 'adulto' : 'pediátrico'}`) : null);
    });
    c.addEventListener('change', () => { for (const x of checks) if (x.parent === c && !x.c.disabled && (x.std || g.fromOther)) x.c.checked = c.checked; });
    checks.push({ top: g.name, c });
    box.append(el('label', {}, c, el('b', {}, ` ${g.name}`), top ? el('span', { class: 'muted small' }, ' (ya está)') : null,
      g.nuevo ? el('span', { class: 'prof-badge' }, 'nuevo') : null, g.fromOther ? el('span', { class: 'muted small' }, ` · del ${profile === 'ped' ? 'adulto' : 'pediátrico'}`) : null), ...subs);
  }
  const all = el('button', { class: 'btn sm', type: 'button', onclick: () => { for (const x of checks) if (!x.c.disabled) x.c.checked = true; } }, 'Marcar todas las que faltan');
  const ok = await modal({
    title: `Carpetas estándar · ${profile === 'ped' ? 'Pediátrico' : 'Adulto'}`,
    body: [el('p', { class: 'muted small' }, 'La misma organización por grupo terapéutico en adulto y pediátrico. Las que ya tienes salen marcadas «ya está». Las subcarpetas son opcionales: al crear una carpeta a mano se sugieren más.'), all, box],
    actions: [{ label: 'Cancelar' }, { label: 'Crear', primary: true, value: true }]
  });
  if (!ok) return;
  const want = checks.filter((x) => x.c.checked && !x.c.disabled);
  if (!want.length) return;
  const batch = writeBatch(db);
  let n = 0;
  const now = Date.now();
  const make = (name, parentId, order) => {
    const id = newId('drugFolders');
    const data = { name, parentId, color: null, order, createdAt: now, updatedAt: now, ...(profile === 'ped' ? { profile: 'ped' } : {}) };
    DF().set(id, { id, ...data });
    batch.set(ref('drugFolders', id), data);
    n++;
    return id;
  };
  for (const x of want) {
    const gi = Math.max(0, tops.findIndex((t) => t.name === x.top));
    const top = childOf(profile, null, x.top);
    const topId = top ? top.id : make(x.top, null, gi * 1000);
    if (x.sub && !childOf(profile, topId, x.sub)) make(x.sub, topId, gi * 1000 + (tops[gi].subs.indexOf(x.sub) + 1));
  }
  await commitBatch(batch);
  addQuota(n, 0);
  toast(`${n} carpeta(s) creada(s)`, 'ok');
  ctx.render();
}
/** Compatibilidad: el pediátrico usa las mismas carpetas estándar */
export const createPedFolders = (ctx) => createStdFolders(ctx, 'ped');

// ====================== Carpetas por grupo farmacológico (ATC de la ficha técnica, v2.65.0) ======================
const profOfD = (x) => (x.profile === 'ped' ? 'ped' : 'adult');
let atcIx = null;

const atcTried = new Set(); // v2.72.0: fichas ya consultadas en CIMA en esta sesión
/** Código ATC de una ficha: el suyo (lo pone la comprobación en CIMA) o el de la tabla de la plantilla/guía */
export function atcOf(d) {
  // v2.71.0: manda la tabla revisada (la ficha técnica guardada podía ser la de un gel o un colirio: ibuprofeno → M02AA13)
  return atcTable(d, !d?.atc) || d?.atc || '';
}
/** v2.77.0: «Paracetamol pediátrico gotas» → «Paracetamol»: quita palabras del final hasta que coincide (no en combinaciones) */
function prefixAtc(nm) {
  if (!nm || /[/+]/.test(nm)) return '';
  const w = nm.split(/\s+/).filter(Boolean);
  for (let i = w.length - 1; i >= 1; i--) {
    const k = w.slice(0, i).join(' ');
    if (k.replace(/[^a-záéíóúñü]/gi, '').length < 5) break;
    const c = atcIx.get(drugKey(k));
    if (c) return c;
  }
  return '';
}
function atcTable(d, base = true) {
  if (!atcIx) { atcIx = new Map(); for (const [n, c] of Object.entries(ATC_BY_NAME)) { if (!c) continue; atcIx.set(drugKey(n), c); if (baseKey(n)) atcIx.set(`b:${baseKey(n)}`, c); } }
  const nm = d?.name || '', bare = nm.replace(/\([^)]*\)/g, ' ').replace(/\s+\d[\s\S]*$/, '').trim(); // v2.75.0: «Amoxicilina (VO)», «Amoxicilina 500 mg»
  return atcIx.get(drugKey(nm)) || (bare && bare !== nm ? atcIx.get(drugKey(bare)) : '') || prefixAtc(bare || nm) || (base && baseKey(d?.name || '') ? atcIx.get(`b:${baseKey(d.name)}`) : '') || '';
}
/** ¿La carpeta es de la organización estándar (no creada por ti)? Sin carpeta o «Sin clasificar» también cuentan */
const STD_NAMES = new Set([...[...LEGACY_CATALOG, ...CATALOG].flatMap((c) => [nk(c.name), ...c.subs.map((x) => `${nk(c.name)}${SEP}${nk(x)}`), ...(c.extra || []).map((x) => `${nk(c.name)}${SEP}${nk(x)}`)]), ...[...ATC_PATHS, ...OLD_ATC_PATHS].map((p) => p.split(SEP).map(nk).join(SEP))]);
const OLD = new Set([...OLD_TOPS, UNSORTED].map(nk));
export function isStdFolder(id) {
  if (!id) return true;
  const names = pathNames(id).map(nk);
  if (!names.length) return true;
  if (OLD.has(names[0])) return true;
  return names.every((_, i) => STD_NAMES.has(names.slice(0, i + 1).join(SEP)));
}
/** Plan: a qué carpeta va cada ficha según su ATC (solo las que están en carpetas estándar o sin carpeta) */
export function planAtc(drugs, { all = false } = {}) {
  const moves = [], none = [], kept = [];
  // una familia (3.er nivel) con un solo fármaco no merece carpeta: ese fármaco va en el subgrupo
  const want = new Map(), cnt = new Map();
  for (const d of drugs) { if (d.trashed) continue; const p = atcPath(atcOf(d)); if (!p) continue; want.set(d.id, p); const k = `${profOfD(d)}|${p.join(SEP)}`; cnt.set(k, (cnt.get(k) || 0) + 1); }
  // v2.74.0: cada fármaco en su subfamilia aunque sea el único (una carpeta tiene o carpetas o fármacos, nunca las dos)
  for (const d of drugs) {
    if (d.trashed) continue;
    let path = want.get(d.id) || null;
    // v2.77.0: sin grupo (CIMA aún no lo ha dado) → «Sin clasificar», nunca suelta; se recoloca sola cuando lo tenga
    if (!path) { none.push(d); path = [UNSORTED]; }
    if (!isStdFolder(d.folderId) && !all) { kept.push(d); continue; }
    const cur = d.folderId ? pathNames(d.folderId).map(nk).join(SEP) : '';
    if (cur === path.map(nk).join(SEP)) continue;
    moves.push({ d, path, prof: profOfD(d) });
  }
  return { moves, none, kept };
}
function ensureAtcPath(path, profile, batch, created) {
  let parent = null;
  path.forEach((name, i) => {
    let f = childOf(profile, parent, name);
    if (!f) {
      const id = newId('drugFolders');
      const now = Date.now();
      const top = ATC_TOPS.findIndex((t) => nk(t) === nk(path[0]));
      const data = { name, parentId: parent, color: null, order: (i ? 500 : (top >= 0 ? top : 90)) * 1000, createdAt: now, updatedAt: now, ...(profile === 'ped' ? { profile: 'ped' } : {}) };
      DF().set(id, { id, ...data });
      batch.set(ref('drugFolders', id), data);
      created.push(path.slice(0, i + 1).join(SEP));
      f = { id };
    }
    parent = f.id;
  });
  return parent;
}
/** Carpetas estándar que quedan vacías (sin fichas, sin subcarpetas y sin enlaces propios) */
function emptyStd(moved, ok = isStdFolder) {
  const live = [...store.drugs.values()].filter((d) => !d.trashed);
  const used = new Set(live.map((d) => moved.get(d.id) ?? d.folderId).filter(Boolean));
  const del = [];
  let again = true;
  const gone = new Set();
  while (again) {
    again = false;
    for (const f of DF().values()) {
      if (gone.has(f.id) || used.has(f.id) || (f.resources || []).length) continue;
      if (!ok(f.id)) continue;
      if ([...DF().values()].some((x) => x.parentId === f.id && !gone.has(x.id))) continue;
      // v2.79.0: las fichas de la papelera ya no frenan el borrado (salen de la carpeta; al restaurarlas se clasifican solas)
      gone.add(f.id); del.push(f.id); again = true;
    }
  }
  return del;
}
/**
 * Asistente «Organizar por grupo farmacológico»: rellena el código ATC que falte desde CIMA (ctx.fetchAtc), enseña
 * cuántas fichas se mueven, hace copia y mueve. Sin updatedAt (no cuenta como editada). auto = sin preguntar
 * (solo fichas sin carpeta o en «Sin clasificar», como hace la app sola al conocer el ATC).
 */
export async function openAtcOrg(ctx, { auto = false } = {}) {
  const drugs = [...store.drugs.values()].filter((d) => !d.trashed);
  const atcPatch = new Map();
  if (navigator.onLine && ctx.fetchAtc) {
    // v2.72.0: también las que tienen guardado el grupo de un gel, colirio o spray pero se usan por vía oral o inyectable
    const suspect = (d) => !atcTable(d) && isTopicalAtc(d.atc) && ctx.systemic?.(d);
    let miss = drugs.filter((d) => !atcOf(d) || suspect(d));
    if (auto) miss = miss.filter((d) => !atcTried.has(d.id)).slice(0, 25); // en automático, pocas cada vez y sin aviso
    miss.forEach((d) => atcTried.add(d.id));
    if (auto) { for (const d of miss) { const c = await ctx.fetchAtc(d); if (c && c !== d.atc) { atcPatch.set(d.id, c); d.atc = c; } } }
    else if (miss.length) {
      let i = 0;
      const t = el('div', { class: 'toast' }, `Buscando el grupo farmacológico en CIMA… 0/${miss.length}`);
      $('#toast-root')?.append(t);
      for (const d of miss) {
        const c = await ctx.fetchAtc(d);
        if (c && c !== d.atc) { atcPatch.set(d.id, c); d.atc = c; }
        i++;
        t.textContent = `Buscando el grupo farmacológico en CIMA… ${i}/${miss.length}`;
      }
      t.remove();
    }
  }
  // las que tienen ATC de la tabla pero no guardado: se guarda también (así la app lo sabe aunque cambie el nombre)
  for (const d of drugs) if (atcOf(d) && d.atc !== atcOf(d)) atcPatch.set(d.id, atcOf(d)); // v2.71.0: también corrige el guardado
  // v2.70.0: también en automático se coloca todo lo que está en carpetas estándar (antes solo lo que no tenía carpeta)
  // v2.75.0: en automático se clasifica todo (también lo que estaba en carpetas propias o antiguas): solo farmacológico
  let plan = planAtc(drugs, { all: auto });
  if (auto && budget().w < plan.moves.length * 2 + 300) return;
  const moved = new Map(plan.moves.map((m) => [m.d.id, '§']));
  // carpetas que serán destino (y sus padres) no se borran aunque ahora estén vacías
  const calcDel = () => {
    const keep = new Set(plan.moves.flatMap((m) => m.path.map((_, i) => `${m.prof}|${m.path.slice(0, i + 1).map(nk).join(SEP)}`)));
    // v2.78.0: en automático se borran todas las carpetas vacías de los dos perfiles (también las de nombres antiguos),
    // salvo las que tienen enlaces y bibliografía y las creadas hace menos de 10 min (por si vas a meter algo)
    const fresh = (id) => Date.now() - (DF().get(id)?.createdAt || 0) < 10 * 60e3;
    return emptyStd(moved, auto ? (id) => !fresh(id) : isStdFolder).filter((id) => { const f = DF().get(id); return !keep.has(`${f?.profile === 'ped' ? 'ped' : 'adult'}|${pathNames(id).map(nk).join(SEP)}`); });
  };
  let del = calcDel();
  if (!plan.moves.length && !del.length && (auto || !plan.kept.length)) {
    if (atcPatch.size) await writeAtc(atcPatch);
    if (!auto) toast(`Ya está todo ordenado por grupo farmacológico ✓${plan.none.length ? ` · ${plan.none.length} sin grupo en CIMA` : ''}`, 'ok', 4500);
    if (!auto || !store.settings?.get('vademecum')?.atcOrg) put('settings', 'vademecum', { atcOrg: 1, updatedAt: Date.now() });
    return;
  }
  if (!auto) {
    const byPath = new Map();
    for (const m of plan.moves) { const k = `${m.prof === 'ped' ? 'Pediátrico · ' : ''}${m.path.join(SEP)}`; (byPath.get(k) || byPath.set(k, []).get(k)).push(m.d.name); }
    const rows = [...byPath.entries()].sort((a, b) => a[0].localeCompare(b[0], 'es')).map(([k, ns]) => el('tr', {}, el('td', {}, el('b', {}, k), el('div', { class: 'muted small' }, ns.slice(0, 8).join(', ') + (ns.length > 8 ? ` y ${ns.length - 8} más` : '')))));
    const keepBox = el('input', { type: 'checkbox' });
    const ok = await modal({
      title: 'Organizar por grupo farmacológico',
      cls: 'reorg-modal', wide: true,
      body: [
        el('p', {}, 'Cada fármaco va a la carpeta de su grupo según la clasificación ATC de su ficha técnica (CIMA): Grupo › Subgrupo › Familia. Las fichas nuevas se colocan solas.'),
        el('table', { class: 'bk-table' }, el('tbody', {},
          el('tr', {}, el('td', {}, 'Fichas que cambian de carpeta'), el('td', {}, String(plan.moves.length))),
          el('tr', {}, el('td', {}, 'Carpetas vacías que se borran'), el('td', {}, String(del.length))),
          plan.kept.length ? el('tr', {}, el('td', {}, 'En carpetas tuyas: no se tocan'), el('td', {}, String(plan.kept.length))) : null,
          plan.kept.length ? el('tr', {}, el('td', { colspan: 2 }, el('label', { class: 'atc-all' }, keepBox, ` Mover también estas ${plan.kept.length} a su grupo (${plan.kept.slice(0, 4).map((d) => d.name).join(', ')}${plan.kept.length > 4 ? '…' : ''})`))) : null,
          plan.none.length ? el('tr', {}, el('td', {}, 'Sin grupo en CIMA: se quedan donde están', el('div', { class: 'muted small' }, plan.none.slice(0, 6).map((d) => d.name).join(', ') + (plan.none.length > 6 ? '…' : ''))), el('td', {}, String(plan.none.length))) : null)),
        el('p', { class: 'bk-warn' }, icon('folder-input'), ' Solo cambia la carpeta: el contenido de las fichas no se toca. Antes se descarga una copia de seguridad.'),
        el('div', { class: 'reorg-scroll' }, el('table', { class: 'reorg-table' }, el('tbody', {}, ...rows)))
      ],
      actions: [{ label: 'Cancelar' }, { label: 'Hacer copia y organizar', primary: true, value: 'go' }]
    });
    if (ok !== 'go') { if (atcPatch.size) await writeAtc(atcPatch); return; }
    if (keepBox.checked) { // v2.70.0: también las que estaban en carpetas tuyas
      plan = planAtc(drugs, { all: true });
      for (const m of plan.moves) moved.set(m.d.id, '§');
      del = calcDel();
    }
    if (budget().w < plan.moves.length * 2 + 200) { toast('Hoy ya casi no quedan escrituras del plan gratuito. Inténtalo mañana.', 'error', 6000); return; }
    toast('Haciendo copia de seguridad…', '', 6000);
    try {
      const { blob } = await buildBackup({ withFiles: true });
      const dt = new Date(); const p2 = (n) => String(n).padStart(2, '0');
      download(`drfolio-copia-antes-de-organizar-${dt.getFullYear()}-${p2(dt.getMonth() + 1)}-${p2(dt.getDate())}-${p2(dt.getHours())}${p2(dt.getMinutes())}.json`, blob);
    } catch (e) { toast(`No se pudo hacer la copia: ${e.message || e}. No se ha cambiado nada.`, 'error', 7000); return; }
  }
  ctx.flush?.();
  let batch = writeBatch(db), n = 0;
  const flush = () => { if (n >= 400) { commitBatch(batch); batch = writeBatch(db); n = 0; } };
  const created = [];
  for (const m of plan.moves) {
    const fid = ensureAtcPath(m.path, m.prof, batch, created);
    const x = { folderId: fid };
    if (atcPatch.has(m.d.id)) { x.atc = atcPatch.get(m.d.id); atcPatch.delete(m.d.id); }
    batch.set(ref('drugs', m.d.id), x, { merge: true });
    Object.assign(m.d, x);
    n += 2; flush();
  }
  for (const [id, atc] of atcPatch) { batch.set(ref('drugs', id), { atc }, { merge: true }); n++; flush(); }
  const delSet = new Set(del);
  for (const d of store.drugs.values()) if (d.trashed && delSet.has(d.folderId)) { batch.set(ref('drugs', d.id), { folderId: null }, { merge: true }); d.folderId = null; n++; flush(); }
  for (const id of del) { batch.delete(ref('drugFolders', id)); DF().delete(id); n++; flush(); }
  await commitBatch(batch);
  addQuota(plan.moves.length + created.length + atcPatch.size, del.length);
  put('settings', 'vademecum', { atcOrg: 1, updatedAt: Date.now() });
  if (!auto || plan.moves.length) toast(auto ? `${plan.moves.length} ficha(s) colocada(s) en su grupo farmacológico ✓` : `Organizado ✓ ${plan.moves.length} ficha(s) movida(s), ${created.length} carpeta(s) nueva(s), ${del.length} borrada(s)`, 'ok', 5000);
  ctx.render?.();
}
async function writeAtc(map) {
  let batch = writeBatch(db), n = 0;
  for (const [id, atc] of map) { batch.set(ref('drugs', id), { atc }, { merge: true }); const d = store.drugs.get(id); if (d) d.atc = atc; if (++n >= 400) { await commitBatch(batch); batch = writeBatch(db); n = 0; } }
  if (n) await commitBatch(batch);
  addQuota(map.size, 0);
}

/**
 * v2.66.0: carpeta de una ficha nueva por su ATC (crea las que falten). La familia (3.er nivel) solo si ya existe
 * su carpeta o hay otro fármaco de esa familia; si no, el subgrupo. → id de carpeta | null
 */
export async function atcFolderFor(d) {
  const path = atcPath(atcOf(d));
  if (!path) return null;
  const prof = d.profile === 'ped' ? 'ped' : 'adult';
  const p = path; // v2.74.0: siempre la subfamilia completa
  const batch = writeBatch(db), created = [];
  const id = ensureAtcPath(p, prof, batch, created);
  if (created.length) await commitBatch(batch);
  return id;
}

/* v2.82.0: «También aquí». Un fármaco vive en su grupo farmacológico, pero sus presentaciones de uso local
   (colirio, gotas óticas, nasal, crema o gel, vaginal) se citan también en la carpeta de esa vía. Solo vista:
   no se duplica ni se mueve nada, y solo sale en carpetas que ya existen. */
const LOCAL = [
  // [vía de presGroup, etiqueta, [[clase, ruta destino]]]
  ['Oftálmica', 'colirio', [['anti', 'Oftalmología y ORL › Oftalmológicos › Antibióticos'], ['cort', 'Oftalmología y ORL › Oftalmológicos › Corticoides'],
    ['ahist', 'Oftalmología y ORL › Oftalmológicos › Antialérgicos'], ['anest', 'Oftalmología y ORL › Oftalmológicos › Anestésicos'],
    ['vir', 'Oftalmología y ORL › Oftalmológicos › Otros oftalmológicos'], ['fung', 'Oftalmología y ORL › Oftalmológicos › Otros oftalmológicos'],
    ['nsaid', 'Oftalmología y ORL › Oftalmológicos › Otros oftalmológicos']]],
  ['Ótica', 'gotas óticas', [['anti', 'Oftalmología y ORL › Óticos'], ['cort', 'Oftalmología y ORL › Óticos'], ['fung', 'Oftalmología y ORL › Óticos']]],
  ['Intranasal', 'nasal', [['cort', 'Oftalmología y ORL › Nasales › Corticoides'], ['ahist', 'Oftalmología y ORL › Nasales › Otros nasales']]],
  ['Tópica', 'tópico', [['anti', 'Dermatología › Antibióticos tópicos'], ['fung', 'Dermatología › Antifúngicos tópicos'], ['cort', 'Dermatología › Corticoides tópicos'],
    ['nsaid', 'Aparato locomotor › Tópicos'], ['anest', 'Dermatología › Antipruriginosos'], ['vir', 'Dermatología › Otros dermatológicos']]],
  ['Vaginal', 'vaginal', [['anti', 'Urología y ginecología › Antiinfecciosos vaginales'], ['fung', 'Urología y ginecología › Antiinfecciosos vaginales']]]
];
const CLASS_RE = [
  ['anti', /^(J01|J04|P01AB|D06A|D06BX|S01A[A-C]|S02AA|S03AA|G01AA)/], ['fung', /^(J02|D01|G01AF|A01AB|A07AC)/], ['vir', /^(J05|D06BB|S01AD)/],
  ['cort', /^(H02|D07|S01B[AB]|S02B|R01AD|R03BA|A07EA)/], ['ahist', /^(R06|S01G)/], ['nsaid', /^(M01|M02|N02B|S01BC)/], ['anest', /^(N01B|D04AB|S01H)/]
];
/** Rutas (texto «A › B») donde la ficha debe citarse también, con su etiqueta: [{path, label}] */
export function localAlso(d) {
  const code = String(atcOf(d) || '').toUpperCase();
  if (!code) return [];
  const cls = CLASS_RE.find(([, re]) => re.test(code))?.[0];
  if (!cls) return [];
  const own = atcPath(code)?.[0] || '';
  const groups = new Set((d.presentations || []).map((p) => presGroup(d, p)));
  const out = [];
  for (const [g, label, map] of LOCAL) {
    if (!groups.has(g)) continue;
    const path = map.find(([c]) => c === cls)?.[1];
    if (!path || path.split(SEP)[0] === own) continue; // ya vive en ese grupo
    if (!out.some((x) => x.path === path)) out.push({ path, label });
    else { const x = out.find((y) => y.path === path); if (!x.label.includes(label)) x.label += `, ${label}`; }
  }
  return out;
}
/** Fármacos que se citan también en esta carpeta (del mismo perfil y que no viven en ella) */
export function alsoHere(folderId, drugs) {
  if (!folderId) return [];
  const f = DF().get(folderId);
  if (!f) return [];
  const key = pathNames(folderId).map(nk).join(SEP);
  const prof = f.profile === 'ped' ? 'ped' : 'adult';
  const out = [];
  for (const d of drugs) {
    if (d.trashed || d.folderId === folderId || profOfD(d) !== prof) continue;
    const hit = localAlso(d).find((x) => x.path.split(SEP).map(nk).join(SEP) === key);
    if (hit) out.push({ d, label: hit.label });
  }
  return out.sort((a, b) => (a.d.name || '').localeCompare(b.d.name || '', 'es'));
}
