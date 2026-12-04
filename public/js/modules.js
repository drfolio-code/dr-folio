// Módulos de Dr.Folio. De aquí salen la pantalla de Inicio, la franja de iconos (tablet/PC),
// la barra inferior (móvil) y la hoja «Más». Para añadir uno nuevo: una línea más aquí. Cuando esté listo,
// cambia status a 'active' y pon en `route` la ruta que abre su vista (ver parseHash en app.js).
//   id      identificador interno (= sección: 'notes' | 'snippets' | …)
//   name    nombre visible
//   short   (opcional) nombre corto para la barra inferior del móvil
//   icon    nombre del icono SVG (Lucide, ver js/icons.js y tools/build-icons.mjs)
//   desc    una línea de descripción
//   route   ruta (#/...) que abre el módulo
//   status  'active' | 'soon' (Próximamente: visible pero desactivado)
//   count   (opcional) clave para mostrar un recuento: 'notes' | 'snippets' | 'drugs' | 'chat' (mensajes nuevos) | 'scales' | 'kits' (avisos) | 'patients' (hoy + atrasados)
//   tab     (opcional) true = se puede elegir como «sección fija» de la barra inferior del móvil (v1.19.0).
//           La barra es siempre: Inicio · [sección fija] · ＋ Crear · Buscar · Más. El resto, en «Más».
export const MODULES = [
  // v1.64.0: orden por defecto (Inicio en 2 columnas): Notas · Prerredactados / Vademécum · Escalas / Maletín · Pacientes / Chat
  { id: 'notes', name: 'Notas', icon: 'notebook-text', desc: 'Carpetas, etiquetas, bibliografía y PDFs', route: '#/notas', status: 'active', count: 'notes', tab: true },
  { id: 'snippets', name: 'Prerredactados', short: 'Prerredact.', icon: 'clipboard-list', desc: 'Textos para copiar con campos a rellenar', route: '#/snippets', status: 'active', count: 'snippets', tab: true },
  { id: 'drugs', name: 'Vademécum', icon: 'pill', desc: 'Tus fármacos: pautas para copiar al informe', route: '#/vademecum', status: 'active', count: 'drugs', tab: true },
  // v1.59.0 (nombre provisional): escalas de AP y urgencias con resultado en directo y Copiar (scales.js + scaleui.js)
  { id: 'scales', name: 'Escalas', icon: 'gauge', desc: 'Glasgow, CURB-65, Wells, CHA₂DS₂-VASc… con su interpretación', route: '#/escalas', status: 'active', count: 'scales', tab: true },
  // v1.60.0 (nombre provisional): fármacos y material del maletín o la mochila, caducidades y reposición (kits.js + kitui.js)
  { id: 'kits', name: 'Maletín', icon: 'briefcase-medical', desc: 'Qué llevas en el maletín o la mochila: caducidades y reposición', route: '#/maletin', status: 'active', count: 'kits', tab: true },
  // v1.63.0: recordatorios de pacientes (sin datos identificables) — patients.js + patui.js
  { id: 'patients', name: 'Pacientes', short: 'Pacientes', icon: 'user-round-search', desc: 'Pacientes a revisar: pendientes, resultados y evolución', route: '#/pacientes', status: 'active', count: 'patients', tab: true },
  { id: 'chat', name: 'Chat personal', short: 'Chat', icon: 'message-circle', desc: 'Envíate textos, fotos y documentos entre dispositivos', route: '#/chat', status: 'active', count: 'chat', tab: true }
];

// Sección fija de la barra inferior por defecto (se cambia en Más → «Personalizar barra» o en Ajustes; drfolio.tabFixed)
export const TAB_DEFAULT = 'notes';

// Accesos fijos de la navegación (no son módulos): siempre al principio y al final.
export const NAV_HOME = { id: 'home', name: 'Inicio', icon: 'house', route: '#/inicio' };
export const NAV_SEARCH = { id: 'search', name: 'Buscar', icon: 'search', route: '#/buscar' };
export const NAV_MORE = { id: 'more', name: 'Más', icon: 'circle-ellipsis' }; // solo en la barra inferior del móvil

// v1.64.0: orden y módulos visibles elegidos por la persona (Ajustes → «Módulos» o Más → «Ordenar módulos»).
// Por dispositivo (localStorage), como la sección fija de la barra. Inicio, la franja y «Más» siguen este orden.
const ORDER_KEY = 'drfolio.modOrder';
const HIDE_KEY = 'drfolio.modHidden';
const readList = (k) => { try { const v = JSON.parse(localStorage.getItem(k) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
export const hiddenModules = () => readList(HIDE_KEY).filter((id) => MODULES.some((m) => m.id === id));
/** Módulos en el orden elegido (los nuevos, al final en su orden por defecto). all = también los ocultos */
export function modulesInOrder({ all = false } = {}) {
  const saved = readList(ORDER_KEY);
  const byId = new Map(MODULES.map((m) => [m.id, m]));
  const list = [...saved.filter((id) => byId.has(id)), ...MODULES.map((m) => m.id).filter((id) => !saved.includes(id))].map((id) => byId.get(id));
  const hidden = new Set(hiddenModules());
  return all ? list : list.filter((m) => !hidden.has(m.id));
}
export function setModuleOrder(ids) { localStorage.setItem(ORDER_KEY, JSON.stringify(ids)); }
export function setModuleHidden(ids) { localStorage.setItem(HIDE_KEY, JSON.stringify(ids)); }
export function resetModules() { localStorage.removeItem(ORDER_KEY); localStorage.removeItem(HIDE_KEY); }
