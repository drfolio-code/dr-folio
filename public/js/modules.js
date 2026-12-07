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
// v1.77.0: bloques de Inicio (`group`): 'texts' Mis textos · 'consult' Consulta clínica · 'follow' Seguimiento · 'other' (fuera de la rejilla: Chat)
//   «Ordenar módulos» ordena dentro de cada bloque. `sub` = subtítulo corto en Inicio.
export const GROUPS = [
  { id: 'texts', name: 'Mis textos' },
  { id: 'consult', name: 'Consulta clínica' },
  { id: 'follow', name: 'Seguimiento' },
  { id: 'other', name: 'Otros' }
];
export const MODULES = [
  { id: 'snippets', group: 'texts', name: 'Prerredactados', short: 'Prerredact.', icon: 'clipboard-list', sub: 'Para copiar', desc: 'Textos para copiar con campos a rellenar', route: '#/snippets', status: 'active', count: 'snippets', tab: true },
  { id: 'notes', group: 'texts', name: 'Apuntes', icon: 'notebook-text', sub: 'Tus notas', desc: 'Carpetas, etiquetas, bibliografía y PDFs', route: '#/notas', status: 'active', count: 'notes', tab: true },
  // Fase 4: hojas y consejos para el paciente + consentimientos
  { id: 'patinfo', group: 'texts', name: 'Info paciente', short: 'Info pac.', icon: 'file-heart', sub: 'Hojas y consentimientos', desc: 'Hojas, consejos y consentimientos para el paciente', route: '#/info', status: 'active', tab: true },
  { id: 'drugs', group: 'consult', name: 'Vademécum', icon: 'pill', sub: 'Dosis y pautas', desc: 'Tus fármacos: pautas para copiar al informe', route: '#/vademecum', status: 'active', count: 'drugs', tab: true },
  // v1.59.0: escalas de AP y urgencias con resultado en directo y Copiar (scales.js + scaleui.js)
  { id: 'scales', group: 'consult', name: 'Escalas y herramientas', short: 'Escalas', icon: 'gauge', sub: 'Calculadoras, conversores y apps', desc: 'Escalas, calculadoras, conversores y enlaces a apps externas', route: '#/escalas', status: 'active', count: 'scales', tab: true },
  // Fase 3: protocolos de tu hospital o centro (PDF o enlace)
  { id: 'protocols', group: 'consult', name: 'Protocolos', icon: 'file-text', sub: 'De tu centro', desc: 'Protocolos por lugar y carpeta: PDF o enlace', route: '#/protocolos', status: 'active', tab: true },
  // Fase 5: guías, libros y artículos (enlaces a Drive o PDF en el móvil)
  { id: 'library', group: 'consult', name: 'Biblioteca', icon: 'library-big', sub: 'Guías y artículos', desc: 'Guías, libros y artículos: Drive o PDF sin conexión', route: '#/biblioteca', status: 'active', tab: true },
  // v1.63.0: recordatorios de pacientes (sin datos identificables) — patients.js + patui.js
  { id: 'patients', group: 'follow', name: 'Pacientes', short: 'Pacientes', icon: 'user-round-search', sub: 'A revisar', desc: 'Pacientes a revisar: pendientes, resultados y evolución', route: '#/pacientes', status: 'active', count: 'patients', tab: true },
  // v1.60.0: fármacos y material del maletín o la mochila, caducidades y reposición (kits.js + kitui.js)
  { id: 'kits', group: 'follow', name: 'Maletín', icon: 'briefcase-medical', sub: 'Caducidades', desc: 'Qué llevas en el maletín o la mochila: caducidades y reposición', route: '#/maletin', status: 'active', count: 'kits', tab: true },
  // v1.77.0: el Chat sale de la rejilla de Inicio (está en la cabecera), sigue en la franja y en «Más»
  { id: 'chat', group: 'other', name: 'Chat personal', short: 'Chat', icon: 'message-circle', sub: 'Entre dispositivos', desc: 'Envíate textos, fotos y documentos entre dispositivos', route: '#/chat', status: 'active', count: 'chat', tab: true }
];

// Sección fija de la barra inferior por defecto (se cambia en Más → «Personalizar barra» o en Ajustes; drfolio.tabFixed)
export const TAB_DEFAULT = 'drugs'; // v1.77.0: Inicio · Vademécum · ＋ Crear · Buscar · Más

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
/** Módulos en el orden elegido, por bloques (dentro de cada bloque, el orden guardado; los nuevos, al final). all = también los ocultos */
export function modulesInOrder({ all = false, group = null } = {}) {
  const saved = readList(ORDER_KEY);
  const byId = new Map(MODULES.map((m) => [m.id, m]));
  const flat = [...saved.filter((id) => byId.has(id)), ...MODULES.map((m) => m.id).filter((id) => !saved.includes(id))].map((id) => byId.get(id));
  const gi = (m) => GROUPS.findIndex((g) => g.id === m.group);
  const list = flat.map((m, i) => ({ m, i })).sort((a, b) => gi(a.m) - gi(b.m) || a.i - b.i).map((x) => x.m)
    .filter((m) => !group || m.group === group);
  const hidden = new Set(hiddenModules());
  return all ? list : list.filter((m) => !hidden.has(m.id));
}
export function setModuleOrder(ids) { localStorage.setItem(ORDER_KEY, JSON.stringify(ids)); }
export function setModuleHidden(ids) { localStorage.setItem(HIDE_KEY, JSON.stringify(ids)); }
export function resetModules() { localStorage.removeItem(ORDER_KEY); localStorage.removeItem(HIDE_KEY); }
