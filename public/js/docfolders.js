// Carpetas de los documentos (v2.6.0): Protocolos, Consentimientos y Hojas para el paciente. Sin DOM ni Firebase
// (pruebas en tools/tests/docfolders.test.mjs). Cada documento guarda su ruta en el campo `folder` («Urgencias › Cardio»);
// las carpetas vacías que se crean a mano se recuerdan en settings/docFolders { protocols: [rutas], consents: [...], sheets: [...] }.
import { cleanFolder } from './docs.js';

export const SEP = ' › ';
export const FOLDER_KINDS = ['protocols', 'consents', 'sheets'];

export const partsOf = (p) => (cleanFolder(p) ? cleanFolder(p).split(SEP) : []);
export const nameOf = (p) => partsOf(p).slice(-1)[0] || '';
export const parentOf = (p) => partsOf(p).slice(0, -1).join(SEP);
export const joinPath = (parent, name) => cleanFolder([...partsOf(parent), String(name || '').replace(/[›>/»]/g, ' ')].join(SEP));
/** ¿`p` es `base` o está dentro de ella? ('' = raíz: todo) */
export const isUnder = (p, base) => !base || p === base || (p || '').startsWith(base + SEP);
/** Cambia el principio de la ruta: «A › B › C», de «A › B» a «X» → «X › C» */
export function reprefix(p, from, to) {
  if (!from || !isUnder(p, from)) return p;
  const rest = p === from ? '' : p.slice(from.length + SEP.length);
  return cleanFolder([to, rest].filter(Boolean).join(SEP));
}

/** Todas las rutas que existen (las de los documentos, las guardadas y sus carpetas padre) */
export function allPaths(docPaths = [], saved = []) {
  const out = new Set();
  for (const raw of [...docPaths, ...saved]) {
    const ps = partsOf(raw);
    for (let i = 1; i <= ps.length; i++) out.add(ps.slice(0, i).join(SEP));
  }
  return out;
}
const cmp = (a, b) => a.localeCompare(b, 'es', { sensitivity: 'base', numeric: true });

/**
 * Carpetas que cuelgan directamente de `parent`, con el nº de documentos (contando subcarpetas) y de subcarpetas.
 * docPaths: la ruta de cada documento ('' = sin carpeta).
 */
export function childrenOf(parent, docPaths = [], saved = []) {
  const paths = allPaths(docPaths, saved);
  const depth = partsOf(parent).length;
  const kids = [...paths].filter((p) => partsOf(p).length === depth + 1 && isUnder(p, parent)).sort((a, b) => cmp(nameOf(a), nameOf(b)));
  return kids.map((path) => ({
    path, name: nameOf(path),
    count: docPaths.filter((d) => isUnder(cleanFolder(d), path)).length,
    subs: [...paths].filter((p) => parentOf(p) === path).length
  }));
}
/** Documentos que están justo en esa carpeta (no en sus subcarpetas) */
export const directIn = (path, docPaths) => docPaths.map((p, i) => (cleanFolder(p) === (path || '') ? i : -1)).filter((i) => i >= 0);

/** Lista guardada tras renombrar o mover una carpeta (las rutas de dentro también cambian) */
export const renameSaved = (saved = [], from, to) => [...new Set(saved.map((p) => reprefix(cleanFolder(p), from, to)).filter(Boolean))];
/** Lista guardada sin esa carpeta ni lo de dentro */
export const dropSaved = (saved = [], path) => saved.map(cleanFolder).filter((p) => p && !isUnder(p, path));
/** ¿Se puede mover `from` dentro de `to`? (no dentro de sí misma ni a donde ya está) */
export const canMoveInto = (from, to) => !!from && !isUnder(to, from) && parentOf(from) !== (to || '');
