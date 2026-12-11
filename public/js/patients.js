// Pacientes (v1.63.0): lógica sin DOM ni Firebase (pruebas: node tools/tests/patients.test.mjs).
//
// REGLA FIJA (CLAUDE.md «Datos de pacientes identificables: no»): nunca nombre, apellidos, CIA/AR, NHC, DNI/NIE, teléfono,
// dirección, fecha de nacimiento ni fotos. `findPII` detecta lo que lo parece y la interfaz no deja guardar.
// Al paciente se le busca después en OMI-AP o en la historia clínica con la referencia libre («Guardia 3/12 · box 4 · NAC»).
//
// Datos (Firestore, users/{uid}/):
//   patients/{id}  { ref, scope: 'ap'|'guardia'|'061', age: número|null, sex: 'H'|'M'|'', reason, tags: [texto],
//                    status: 'active'|'waiting'|'closed', reviewAt: 'AAAA-MM-DD'|'', closedAt, createdAt, updatedAt,
//                    pend: [{ id, kind, text, due: 'AAAA-MM-DD'|'', done, doneAt, result }] }
//   patientEntries/{id} { patientId, date: 'AAAA-MM-DD', text, tx (cambios de tratamiento), vitals: {tas, tad, fc, sat, glu, peso, temp, fr, inr},
//                    drugs: [drugId], scales: [{ id, text }], createdAt, updatedAt }

export const SCOPES = [
  { id: 'ap', name: 'AP', long: 'Atención Primaria' },
  { id: 'guardia', name: 'Guardia', long: 'Guardia' },
  { id: '061', name: '061', long: '061 / urgencias extrahospitalarias' }
];
export const STATUSES = [
  { id: 'active', name: 'Activo' },
  { id: 'waiting', name: 'Pendiente de resultados' },
  { id: 'closed', name: 'Cerrado' }
];
export const SEXES = [{ id: 'H', name: 'Hombre' }, { id: 'M', name: 'Mujer' }];
export const PEND_KINDS = [
  { id: 'lab', name: 'Analítica', icon: 'test-tube' },
  { id: 'culture', name: 'Cultivo', icon: 'microscope' },
  { id: 'image', name: 'Imagen', icon: 'scan-line' },
  { id: 'consult', name: 'Interconsulta', icon: 'stethoscope' },
  { id: 'call', name: 'Llamada', icon: 'phone' },
  { id: 'other', name: 'Otro', icon: 'ellipsis' }
];
export const pendKind = (id) => PEND_KINDS.find((k) => k.id === id) || PEND_KINDS[PEND_KINDS.length - 1];
export const scopeOf = (id) => SCOPES.find((s) => s.id === id) || SCOPES[0];
export const statusOf = (id) => STATUSES.find((s) => s.id === id) || STATUSES[0];

/** Constantes de la evolución. TA se guarda como tas/tad. min/max = límites para no guardar disparates */
export const VITALS = [
  { id: 'ta', name: 'TA', unit: 'mmHg', keys: ['tas', 'tad'], ph: '130/80' },
  { id: 'fc', name: 'FC', unit: 'lpm', min: 20, max: 250, ph: '75' },
  { id: 'sat', name: 'Sat O₂', unit: '%', min: 50, max: 100, ph: '97' },
  { id: 'glu', name: 'Glucemia', unit: 'mg/dL', min: 10, max: 1500, ph: '110' },
  { id: 'peso', name: 'Peso', unit: 'kg', min: 0.3, max: 400, ph: '72,5' },
  { id: 'temp', name: 'Tª', unit: '°C', min: 30, max: 45, ph: '36,8' },
  { id: 'fr', name: 'FR', unit: 'rpm', min: 4, max: 80, ph: '16' },
  { id: 'inr', name: 'INR', unit: '', min: 0.5, max: 15, ph: '2,5' }
];
export const vitalOf = (id) => VITALS.find((v) => v.id === id) || null;

// ====================== Datos identificables ======================
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'setiembre', 'octubre', 'noviembre', 'diciembre'];
const strip = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Palabras con mayúscula que NO son nombres (medicina, servicios, días…): no cuentan para «dos palabras con mayúscula» */
const STOP = new Set(`
el la los las un una unos unas en con sin por para de del al se no si sí que y o u a ante bajo tras desde hasta entre hacia segun durante
paciente pacientes varon mujer hombre nino nina bebe lactante adolescente anciano anciana adulto adulta senor senora
control controles revisar revision revisado ver llamar pedir valorar repetir solicitar seguimiento pendiente pendientes resultado resultados
cita citar derivar derivado derivada alta ingreso ingresa ingresado ingresada acude consulta domicilio aviso urgente
guardia box cupo centro salud hospital clinico clinica universitario universitaria servicio unidad planta urgencias urgencia
atencion primaria especializada continuada medicina interna familiar comunitaria general medico medica enfermeria enfermera enfermero
cardiologia neumologia digestivo nefrologia neurologia endocrino endocrinologia reumatologia dermatologia oftalmologia otorrino orl
traumatologia cirugia urologia ginecologia obstetricia pediatria psiquiatria hematologia oncologia geriatria rehabilitacion radiologia
infecciosas alergologia vascular paliativos esad uci uvi samu radiodiagnostico laboratorio analisis microbiologia anatomia patologica
diabetes mellitus tipo insuficiencia cardiaca renal hepatica respiratoria cronica aguda enfermedad sindrome hipertension arterial
fibrilacion auricular cardiopatia isquemica infarto ictus neumonia bronquitis bronquiolitis asma epoc gripe covid sars
dolor toracico abdominal fiebre tos disnea sincope mareo cefalea vomitos diarrea astenia edemas
analitica hemograma bioquimica orina urocultivo hemocultivo cultivo coprocultivo serologia gasometria troponina dimero pcr
radiografia ecografia ecocardiograma electrocardiograma ecg holter mapa espirometria escaner resonancia tac mamografia endoscopia colonoscopia
torax abdomen craneal cerebral lumbar cervical dorsal pelvis rodilla tobillo hombro cadera
rx eco tc rm
interconsulta llamada imagen otro otros otra otras nota notas evolucion tratamiento cambio cambios constantes
lunes martes miercoles jueves viernes sabado domingo hoy manana ayer semana mes ano dia
san santa santo virgen nuestra senora
escala glasgow curb centor mcisaac wells perc chads vasc has bled nihss ottawa westley wood downes ferres apgar tanner barthel pfeiffer braden eva flacc qsofa
aragon zaragoza huesca teruel espana madrid barcelona
`.split(/\s+/).filter(Boolean));

/** Nombres de pila frecuentes (sin los que también son palabras comunes: Rosa, Pilar, Dolores, Luz, Paz, Sol…) */
const FIRST = new Set(`
antonio jose manuel francisco juan david javier daniel carlos jesus alejandro miguel rafael pedro pablo angel sergio fernando jorge luis
alberto alvaro adrian diego raul ivan enrique ruben ramon vicente andres joaquin oscar santiago eduardo victor roberto jaime mario
ignacio marcos alfonso salvador ricardo emilio guillermo gabriel mariano gonzalo julio agustin tomas felix hugo martin lucas mateo leo
alejandro nicolas samuel aitor iker unai gorka jon asier mikel xavier jordi josep joan pau marc
maria carmen josefa isabel ana laura cristina marta antonia francisca lucia elena manuela raquel sara paula teresa beatriz nuria silvia
julia irene patricia andrea rocio monica alba angela sonia sandra marina susana yolanda margarita natalia inmaculada eva noelia claudia
carla esther veronica nerea ines alicia lorena miriam montserrat estefania sofia martina valeria daniela alejandra aitana carlota olivia
emma noa chloe ainhoa leire uxue amaia maite begona itziar arantxa nekane
`.split(/\s+/).filter(Boolean));

const CAP = /^\p{Lu}\p{Ll}{2,}$/u;          // «Pérez»: mayúscula + 2 o más minúsculas
const CONNECT = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'i']);

/** Fechas completas (dd/mm/aa[aa] o «3 de mayo de 1958»). Devuelve [{index, text, year}] */
function fullDates(s) {
  const out = [];
  const re1 = /(?<![\d/.\-])(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4}|\d{2})(?![\d/.\-])/g;
  let m;
  while ((m = re1.exec(s))) {
    const d = +m[1], mo = +m[2];
    if (d < 1 || d > 31 || mo < 1 || mo > 12) continue;
    out.push({ index: m.index, text: m[0], y: m[3] });
  }
  const re2 = new RegExp(`(?<!\\d)(\\d{1,2})\\s+(?:de\\s+)?(${MONTHS.join('|')})\\s+(?:de\\s+|del\\s+)?(\\d{4}|\\d{2})(?!\\d)`, 'gi');
  while ((m = re2.exec(strip(s)))) out.push({ index: m.index, text: s.slice(m.index, m.index + m[0].length), y: m[3] });
  return out;
}
const fullYear = (y, now) => {
  if (y.length === 4) return +y;
  const yy = +y, cur = now.getFullYear() % 100;
  return yy <= cur + 1 ? 2000 + yy : 1900 + yy;
};
const BIRTH_KW = /(nac|naci|f\.?\s?n\.?|fdn|dob|cumple|edad)[a-z.]*\s*[:.]?\s*(el|en|dia)?\s*$/i;

/**
 * Busca lo que parece un dato identificable. Devuelve [{kind, text, label}] (vacío = se puede guardar).
 * known = Set de palabras en minúscula y sin tildes que no son nombres (fármacos, marcas…): no cuentan como nombre.
 */
export function findPII(text, { known = null, now = new Date() } = {}) {
  const s = String(text || '');
  if (!s.trim()) return [];
  const hits = [];
  const add = (kind, t, label) => { t = String(t).trim(); if (t && !hits.some((h) => h.text === t)) hits.push({ kind, text: t, label }); };

  // Correo
  for (const m of s.matchAll(/[\w.+-]+@[\w-]+\.[\w.]+/g)) add('email', m[0], 'correo electrónico');
  // Documentos e historias con su palabra clave delante (aunque tengan pocas cifras)
  for (const m of s.matchAll(/\b(NHC|N\.H\.C\.?|CIA|CIP|SIP|DNI|NIE|NIF|NUSS|NASS|TIS|AR|n[º°]\s*(?:de\s+)?historia|historia\s+(?:cl[ií]nica\s+)?n[º°o.]?|tarjeta\s+sanitaria)\s*[:#nº°.\-]*\s*[A-Z]{0,3}[\s.\-]?\d[\d\s.\-]{2,}/giu)) {
    add('id', m[0], 'número de documento o de historia (CIA, NHC, DNI…)');
  }
  // NIE (X/Y/Z + 7 cifras + letra) y DNI (8 cifras + letra)
  for (const m of s.matchAll(/\b[XYZ][\s.\-]?\d{7}[\s.\-]?[A-Z]\b/gi)) add('id', m[0], 'NIE');
  for (const m of s.matchAll(/\b\d{1,2}\.?\d{3}\.?\d{3}[\s\-]?[A-HJ-NP-TV-Z]\b/gi)) add('id', m[0], 'DNI');
  // Teléfonos españoles: 600 123 456 · 600 12 34 56 · 976 12 34 56 · 91 123 45 67 · +34…
  const pre = '(?:(?:\\+|00)\\s?34[\\s.\\-]?)?';
  for (const re of [
    new RegExp(`${pre}(?<!\\d)[6789]\\d{2}([\\s.\\-]?)\\d{3}\\1\\d{3}(?!\\d)`, 'g'),
    new RegExp(`${pre}(?<!\\d)[6789]\\d{2}([\\s.\\-]?)\\d{2}\\1\\d{2}\\1\\d{2}(?!\\d)`, 'g'),
    new RegExp(`${pre}(?<!\\d)[89]\\d([\\s.\\-]?)\\d{3}\\1\\d{2}\\1\\d{2}(?!\\d)`, 'g'),
    /(?:\+|00)\s?34[\s.\-]?\d(?:[\s.\-]?\d){8}/g
  ]) for (const m of s.matchAll(re)) add('phone', m[0], 'teléfono');
  // Fechas completas: de nacimiento si lo dice delante o si son de hace más de un año
  const dates = fullDates(s);
  for (const d of dates) {
    const before = s.slice(Math.max(0, d.index - 25), d.index);
    const y = fullYear(d.y, now);
    if (BIRTH_KW.test(before) || y < now.getFullYear() - 1) add('birth', d.text, 'fecha completa (¿de nacimiento?): escribe solo el año o mes/año');
  }
  // Números de 8 o más cifras (CIA, NHC, DNI, teléfonos…), sin contar las fechas
  let rest = s;
  for (const d of dates) rest = rest.replace(d.text, ' '.repeat(d.text.length));
  for (const m of rest.matchAll(/\d(?:[.\-]?\d){7,}/g)) add('number', m[0], 'número de 8 o más cifras (CIA, NHC, DNI, teléfono…)');
  // Dirección
  for (const m of s.matchAll(/(?:^|[\s(,;])((?:c\/|c\.\s|calle|avda\.?|avd\.?|avenida|plaza|pza\.?|paseo|pso\.?|camino|carretera|ctra\.?|urbanizaci[oó]n|urb\.)\s*[^\s,;.]+[^\n,;]{0,30}?\d+)/giu)) {
    add('address', m[1], 'dirección');
  }
  // Nombres: dos palabras seguidas con mayúscula («Juan Pérez», «García López») o un nombre de pila frecuente
  const isKnown = (w) => known && known.has(strip(w));
  const toks = [...s.matchAll(/\p{L}+|[^\p{L}]+/gu)].map((m) => ({ t: m[0], i: m.index }));
  const capOk = (w) => CAP.test(w) && !STOP.has(strip(w)) && !isKnown(w);
  for (let i = 0; i < toks.length; i++) {
    const w = toks[i].t;
    if (!/\p{L}/u.test(w)) continue;
    let first = CAP.test(w) && FIRST.has(strip(w)) && !isKnown(w);
    if (first) {
      // «Hospital San Jorge», «Virgen María»: no es el nombre de un paciente
      let k = i - 1; while (k >= 0 && /^[ \t]+$/.test(toks[k].t)) k--;
      if (k >= 0 && /^(san|santa|santo|sant|virgen)$/.test(strip(toks[k].t))) first = false;
    }
    if (!first && !capOk(w)) continue;
    // siguiente palabra (saltando espacios y conectores «de», «del», «la», «y»)
    let j = i + 1, end = i;
    while (j < toks.length) {
      const t = toks[j].t;
      if (/^[ \t]+$/.test(t)) { j++; continue; }
      if (CONNECT.has(t)) { j++; continue; }
      if (capOk(t)) end = j;
      break;
    }
    if (end > i) {
      add('name', s.slice(toks[i].i, toks[end].i + toks[end].t.length), first ? 'nombre y apellido' : 'dos palabras con mayúscula (¿nombre y apellido?)');
      i = end;
    } else if (first) add('name', w, 'nombre');
  }
  return hits;
}

/** Revisa varios campos a la vez: [{field, label, hits}] solo los que tienen algo */
export function checkFields(fields, opts) {
  return Object.entries(fields).map(([field, v]) => ({ field, hits: findPII(v, opts) })).filter((x) => x.hits.length);
}
/** Texto del aviso */
export function piiMessage(problems, labels = {}) {
  return problems.map(({ field, hits }) => `${labels[field] || field}: ${hits.map((h) => `«${h.text}» (${h.label})`).join(', ')}`).join('\n');
}

// ====================== Fechas ======================
const pad = (n) => String(n).padStart(2, '0');
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const validDay = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(new Date(`${v}T12:00:00`).getTime());
export function addDays(key, n) {
  const d = new Date(`${key}T12:00:00`);
  d.setDate(d.getDate() + n);
  return dayKey(d);
}
export function addMonths(key, n) {
  const d = new Date(`${key}T12:00:00`);
  const day = d.getDate();
  d.setDate(1); d.setMonth(d.getMonth() + n);
  d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  return dayKey(d);
}
export const daysBetween = (a, b) => Math.round((new Date(`${b}T12:00:00`) - new Date(`${a}T12:00:00`)) / 86400000);
const MONTH_SHORT = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
/** «3 dic» (o «3 dic 2025» si no es este año) */
export function fmtDay(key, today = dayKey()) {
  if (!validDay(key)) return '';
  const [y, m, d] = key.split('-').map(Number);
  return `${d} ${MONTH_SHORT[m - 1]}${String(y) !== today.slice(0, 4) ? ` ${y}` : ''}`;
}
/** «hoy», «mañana», «ayer», «hace 3 días», «en 5 días», o la fecha */
export function relDay(key, today = dayKey()) {
  if (!validDay(key)) return '';
  const n = daysBetween(today, key);
  if (n === 0) return 'hoy';
  if (n === 1) return 'mañana';
  if (n === -1) return 'ayer';
  if (n < 0 && n > -31) return `hace ${-n} días`;
  if (n > 0 && n < 31) return `en ${n} días`;
  return fmtDay(key, today);
}

// ====================== Estado de un paciente ======================
export const openPend = (p) => (Array.isArray(p?.pend) ? p.pend.filter((x) => !x.done) : []);
/** Próxima fecha: la de «Revisar el día» o la de un pendiente sin hacer (la más temprana). '' si no hay */
export function dueOf(p) {
  if (!p || p.status === 'closed') return '';
  const days = [p.reviewAt, ...openPend(p).map((x) => x.due)].filter(validDay).sort();
  return days[0] || '';
}
/** 'late' (atrasado) · 'today' · 'soon' (≤ 7 días) · 'later' · 'none' */
export function dueState(p, today = dayKey()) {
  const d = dueOf(p);
  if (!d) return 'none';
  if (d < today) return 'late';
  if (d === today) return 'today';
  return daysBetween(today, d) <= 7 ? 'soon' : 'later';
}
export const isWaiting = (p) => p.status === 'waiting' || (p.status !== 'closed' && openPend(p).length > 0);
/** Recuento para Inicio: { today, late } */
export function homeCounts(list, today = dayKey()) {
  let t = 0, l = 0;
  for (const p of list) { const s = dueState(p, today); if (s === 'today') t++; else if (s === 'late') l++; }
  return { today: t, late: l };
}

export const FILTERS = [
  { id: 'open', name: 'Activos' },
  { id: 'today', name: 'Hoy' },
  { id: 'late', name: 'Atrasados' },
  { id: 'waiting', name: 'Pendientes de resultados' },
  { id: 'ap', name: 'AP' },
  { id: 'guardia', name: 'Guardia' },
  { id: 'closed', name: 'Cerrados' }
];
/** ¿Entra el paciente en el filtro? «Guardia» incluye 061. Los cerrados solo salen en «Cerrados». */
export function filterOk(p, f, today = dayKey()) {
  if (f === 'closed') return p.status === 'closed';
  if (p.status === 'closed') return false;
  if (f === 'open') return true;
  if (f === 'today' || f === 'late') return dueState(p, today) === f;
  if (f === 'waiting') return isWaiting(p);
  if (f === 'ap') return p.scope === 'ap';
  if (f === 'guardia') return p.scope === 'guardia' || p.scope === '061';
  return true;
}
const RANK = { late: 0, today: 1, soon: 2, later: 3, none: 4 };
/** Orden: atrasados, hoy, próximos (por fecha), sin fecha (más recientes primero). Cerrados: los cerrados más recientemente primero */
export function sortPatients(list, today = dayKey()) {
  return [...list].sort((a, b) => {
    if (a.status === 'closed' || b.status === 'closed') return (b.closedAt || 0) - (a.closedAt || 0);
    const sa = dueState(a, today), sb = dueState(b, today);
    if (RANK[sa] !== RANK[sb]) return RANK[sa] - RANK[sb];
    const da = dueOf(a), db = dueOf(b);
    if (da !== db) return da < db ? -1 : 1;
    return (b.updatedAt || 0) - (a.updatedAt || 0);
  });
}
/** Texto donde se busca (sin tildes ni mayúsculas) */
export function patientText(p, entries = []) {
  return strip([p.ref, p.reason, scopeOf(p.scope).name, ...(p.tags || []), ...(p.pend || []).flatMap((x) => [x.text, x.result, pendKind(x.kind).name]),
    ...entries.flatMap((e) => [e.text, e.tx, ...(e.scales || []).map((s) => s.text)])].filter(Boolean).join(' '));
}
export const patientMatches = (p, words, entries = []) => { const t = patientText(p, entries); return words.every((w) => t.includes(strip(w))); };

/** Cerrados hace más de N meses (para «Borrar cerrados de más de N meses») */
export function oldClosed(list, months = 6, now = Date.now()) {
  const d = new Date(now); d.setMonth(d.getMonth() - months);
  return list.filter((p) => p.status === 'closed' && (p.closedAt || p.updatedAt || 0) < d.getTime());
}

// ====================== Constantes ======================
const numOf = (v) => {
  const n = Number(String(v ?? '').trim().replace(',', '.'));
  return Number.isFinite(n) && String(v ?? '').trim() !== '' ? n : null;
};
/** Lee la TA «130/80» → {tas, tad} o null */
export function parseTA(v) {
  const m = String(v || '').trim().match(/^(\d{2,3})\s*[/\-]\s*(\d{2,3})$/);
  if (!m) return null;
  const tas = +m[1], tad = +m[2];
  if (tas < 40 || tas > 300 || tad < 20 || tad > 200 || tad >= tas) return null;
  return { tas, tad };
}
/** Lee los campos escritos ({ta: '130/80', fc: '75', …}) → {vitals, bad: [nombres no válidos]} */
export function readVitals(raw) {
  const vitals = {}, bad = [];
  for (const v of VITALS) {
    const s = String(raw?.[v.id] ?? '').trim();
    if (!s) continue;
    if (v.id === 'ta') { const t = parseTA(s); if (t) Object.assign(vitals, t); else bad.push(v.name); continue; }
    const n = numOf(s);
    if (n === null || n < v.min || n > v.max) bad.push(v.name); else vitals[v.id] = n;
  }
  return { vitals, bad };
}
const fmtNum = (n) => String(Math.round(n * 10) / 10).replace('.', ',');
/** Valor para mostrar: «130/80», «36,8» */
export function vitalText(vitals, id) {
  if (!vitals) return '';
  if (id === 'ta') return vitals.tas && vitals.tad ? `${vitals.tas}/${vitals.tad}` : '';
  return typeof vitals[id] === 'number' ? fmtNum(vitals[id]) : '';
}
/** Serie de una constante por fecha (de la más antigua a la más reciente): [{date, v, v2?}] */
export function vitalSeries(entries, id) {
  return [...entries].filter((e) => e.vitals && (id === 'ta' ? e.vitals.tas && e.vitals.tad : typeof e.vitals[id] === 'number'))
    .sort((a, b) => (a.date === b.date ? (a.createdAt || 0) - (b.createdAt || 0) : a.date < b.date ? -1 : 1))
    .map((e) => (id === 'ta' ? { date: e.date, v: e.vitals.tas, v2: e.vitals.tad } : { date: e.date, v: e.vitals[id] }));
}
export { fmtNum };

/** Línea corta de un paciente: «Guardia · 67 a · H · NAC» */
/** Iniciales para el avatar (v1.69.0): «A.M.S. · DM2» → AMS · «AMS» → AMS · «Guardia 3/12 · box 4» → GB (máx. 3) */
export function initialsOf(ref) {
  const r = String(ref || '').trim();
  const dots = r.match(/^((?:\p{Lu}\.\s*){1,4})/u);
  if (dots) return dots[1].replace(/[.\s]/g, '').slice(0, 3);
  const caps = r.match(/^(\p{Lu}{2,4})(?![\p{L}])/u);
  if (caps) return caps[1].slice(0, 3);
  const w = r.split(/[^\p{L}]+/u).filter(Boolean).slice(0, 2);
  return w.map((x) => x[0].toUpperCase()).join('') || '?';
}

/** Avatar con emoji (v1.74.0) según edad (años) y sexo. Bebé < 2 · niño/a 2–12 · adolescente 13–17 · adulto 18–64 · mayor ≥ 65.
 *  Sin sexo: 🧒 / 🧑 / 🧓 según la edad · sin edad: 👨 / 👩 / 🧑. `age` opcional (p. ej. la calculada con la fecha de nacimiento). */
export function patientEmoji(p, age) {
  const a0 = age ?? p?.age;
  const a = a0 === null || a0 === undefined || a0 === '' || !Number.isFinite(Number(a0)) || Number(a0) < 0 ? null : Number(a0);
  const sx = p?.sex === 'H' ? 'H' : p?.sex === 'M' ? 'M' : '';
  const pick = (h, m, x) => (sx === 'H' ? h : sx === 'M' ? m : x);
  if (a === null) return pick('👨', '👩', '🧑');
  if (a < 2) return '👶';
  if (a <= 12) return pick('👦', '👧', '🧒');
  if (a <= 17) return '🧑';
  if (a <= 64) return pick('👨', '👩', '🧑');
  return pick('👴', '👵', '🧓');
}

export function patientLine(p) {
  return [scopeOf(p.scope).name, Number(p.age) >= 0 && p.age !== null && p.age !== '' ? `${p.age} a` : '', p.sex === 'H' ? 'H' : p.sex === 'M' ? 'M' : '', p.reason].filter(Boolean).join(' · ');
}

// ====================== Identificación solo en este dispositivo (v1.65.0, ver patlocal.js) ======================
// CIA/AR, fecha de nacimiento y teléfonos NO van nunca a Firebase ni a la copia: se guardan cifrados con un PIN en el dispositivo.
/** Edad a partir de la fecha de nacimiento ('AAAA-MM-DD') → { y, m, d, text } o null. < 2 años en meses; < 1 mes en días. */
export function ageFrom(dob, now = new Date()) {
  if (!validDay(dob)) return null;
  const [Y, M, D] = dob.split('-').map(Number);
  const ny = now.getFullYear(), nm = now.getMonth() + 1, nd = now.getDate();
  if (Y > ny || (Y === ny && (M > nm || (M === nm && D > nd)))) return null; // en el futuro
  let months = (ny - Y) * 12 + (nm - M) - (nd < D ? 1 : 0);
  const y = Math.floor(months / 12);
  if (y > 130) return null;
  const days = daysBetween(dob, dayKey(now));
  const text = y >= 2 ? `${y} años` : months >= 1 ? `${months} ${months === 1 ? 'mes' : 'meses'}` : `${days} ${days === 1 ? 'día' : 'días'}`;
  return { y, m: months, d: days, text };
}
/** Fecha de nacimiento válida (no futura, ≤ 130 años) */
export const dobOk = (v, now = new Date()) => !!ageFrom(v, now);

export const PHONE_KINDS = [{ id: 'movil', name: 'Móvil' }, { id: 'fijo', name: 'Fijo' }];
/** Solo cifras (y + inicial). '' si no parece un teléfono (6-15 cifras). */
export function normPhone(v) {
  let s = String(v || '').trim().replace(/[^\d+]/g, '');
  s = s.replace(/(?!^)\+/g, '');
  if (s.startsWith('00')) s = `+${s.slice(2)}`;
  const digits = s.replace(/\D/g, '');
  return digits.length >= 6 && digits.length <= 15 ? s : '';
}
/** Móvil o fijo por la primera cifra (España: 6/7 móvil, 8/9 fijo) */
export function phoneKind(v) {
  const n = normPhone(v).replace(/^\+34/, '');
  return /^[67]/.test(n) ? 'movil' : /^[89]/.test(n) ? 'fijo' : '';
}
/** «612 345 678», «976 12 34 56», «+34 612 345 678» */
export function fmtPhone(v) {
  const s = normPhone(v);
  if (!s) return String(v || '');
  const pre = s.startsWith('+34') ? '+34 ' : '';
  const n = pre ? s.slice(3) : s;
  if (/^\d{9}$/.test(n)) return pre + (/^[67]/.test(n) ? n.replace(/(\d{3})(\d{3})(\d{3})/, '$1 $2 $3') : n.replace(/(\d{3})(\d{2})(\d{2})(\d{2})/, '$1 $2 $3 $4'));
  return s;
}
/** CIA/AR: mayúsculas, sin espacios ni guiones, ≤ 24 caracteres */
export const normCIA = (v) => String(v || '').toUpperCase().replace(/[\s.\-/]/g, '').replace(/[^A-Z0-9]/g, '').slice(0, 24);
/** Ficha local saneada: { cia, dob, phones: [{kind, num, note}] } */
export function cleanLocal(r) {
  const phones = (Array.isArray(r?.phones) ? r.phones : []).map((x) => {
    const num = normPhone(x?.num);
    return num ? { kind: PHONE_KINDS.some((k) => k.id === x.kind) ? x.kind : (phoneKind(num) || 'movil'), num, note: String(x?.note || '').trim().slice(0, 40) } : null;
  }).filter(Boolean).slice(0, 8);
  return { cia: normCIA(r?.cia), dob: validDay(r?.dob) && dobOk(r.dob) ? r.dob : '', phones };
}
export const localEmpty = (r) => !r || (!r.cia && !r.dob && !(r.phones || []).length);

// ---------- Listas propias (v2.29.0): «Guardia 12/12», «Domicilios», «Consulta martes»… ----------
// settings/patientLists = { lists: [{id, name}], updatedAt }; cada paciente lleva lists: [ids] (puede estar en varias)
export const LIST_MAX = 40;
export const LIST_COLORS = ['#0e7490', '#c2410c', '#7c3aed', '#15803d', '#be185d', '#b45309', '#1d4ed8', '#0f766e'];
export const listColor = (lists, id) => LIST_COLORS[Math.max(0, lists.findIndex((l) => l.id === id)) % LIST_COLORS.length];
/** Sanea la lista de listas (también al restaurar): nombres cortos, sin repetir id */
export function cleanLists(raw) {
  const seen = new Set();
  return (Array.isArray(raw) ? raw : []).filter((l) => l && typeof l === 'object' && typeof l.id === 'string' && /^[A-Za-z0-9_-]{1,24}$/.test(l.id))
    .filter((l) => !seen.has(l.id) && seen.add(l.id))
    .map((l) => ({ id: l.id, name: String(l.name || '').trim().slice(0, 40) || 'Lista' })).slice(0, LIST_MAX);
}
export const listIdsOf = (p) => (Array.isArray(p?.lists) ? p.lists.filter((x) => typeof x === 'string') : []);
export const inList = (p, id) => !id || listIdsOf(p).includes(id);
/** Ids de listas de un paciente al guardar/restaurar: solo cadenas válidas y sin repetir */
export const cleanListIds = (v) => [...new Set((Array.isArray(v) ? v : []).filter((x) => typeof x === 'string' && /^[A-Za-z0-9_-]{1,24}$/.test(x)))].slice(0, LIST_MAX);
