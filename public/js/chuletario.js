// Ficha de fármaco ampliada (v1.22.0). «Pegar del Chuletario» (lector parseChuletario) se eliminó en v1.43.0.
// Este módulo no toca la interfaz ni Firebase: solo constantes de los campos de la ficha.
//
//
// Campos nuevos de drugs/{id} (todos opcionales; las fichas antiguas siguen igual):
//   pregnancy { cat: ''|'A'|'B'|'C'|'D'|'X'|'N' (N = nota/precaución), note }
//   fluids[]            sueros compatibles (chips: SSF, SG5 %, Ringer…)
//   observations[]      contraindications[]      compat[] (compatibilidad en Y)
//   scopes[]            'ap' | 'urg' | 'mont'  (Atención Primaria / Urgencias / Rescate de montaña)
//   source { text, url }
//   regimens[].type     etiqueta de tipo (Bolo, Perfusión, IM…)   regimens[].text = dosis tal cual

const nrm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const clean = (s) => String(s || '').replace(/[   ]/g, ' ').replace(/[ \t]+/g, ' ').trim();

export const PREG_CATS = [['', '—'], ['A', 'A'], ['B', 'B'], ['C', 'C'], ['D', 'D'], ['X', 'X'], ['N', 'Nota / Precaución']];
export const pregLabel = (p) => (!p?.cat ? '' : p.cat === 'N' ? 'Embarazo (precaución)' : `Embarazo (Cat. ${p.cat})`);

export const SCOPES = [['ap', 'Atención Primaria', 'AP'], ['urg', 'Urgencias', 'Urg.'], ['mont', 'Rescate de montaña', 'Montaña']];
export const scopeName = (k) => SCOPES.find((s) => s[0] === k)?.[1] || k;
/** «AP», «Atención primaria», «Urgencias», «Montaña», «Rescate»… → 'ap' | 'urg' | 'mont' */
export function scopeKey(x) {
  const s = nrm(x).trim();
  if (/^(ap|aps|atencion primaria|primaria|centro de salud)$/.test(s)) return 'ap';
  if (/^(urg|urgencias|urgencia|emergencias|hospital)$/.test(s)) return 'urg';
  if (/^(mont|montana|rescate|rescate de montana|rescate en montana|monte)$/.test(s)) return 'mont';
  return '';
}

export const FLUIDS = ['SSF', 'SG5 %', 'SG10 %', 'SGS', 'Ringer lactato', 'Plasmalyte', 'Agua para inyección'];

/** Etiquetas de tipo de las indicaciones (como en el Chuletario) */
export const REG_TYPES = ['Bolo', 'Perfusión', 'IV', 'IM', 'SC', 'VO', 'SL', 'Intranasal', 'Nebulizado', 'Inhalado', 'IO', 'Rectal', 'Tópico', 'Carga', 'Mantenimiento', 'Endotraqueal', 'Transdérmico'];
const TYPE_ALIASES = {
  'bolo': 'Bolo', 'bolo iv': 'Bolo', 'bolus': 'Bolo', 'iv directa': 'Bolo', 'bolo lento': 'Bolo',
  'perfusion': 'Perfusión', 'perfusion continua': 'Perfusión', 'perfusion iv': 'Perfusión', 'infusion': 'Perfusión', 'pc': 'Perfusión', 'bic': 'Perfusión',
  'iv': 'IV', 'iv lenta': 'IV', 'intravenosa': 'IV', 'im': 'IM', 'intramuscular': 'IM', 'sc': 'SC', 'subcutanea': 'SC', 'subcutaneo': 'SC',
  'vo': 'VO', 'oral': 'VO', 'via oral': 'VO', 'sl': 'SL', 'sublingual': 'SL', 'in': 'Intranasal', 'intranasal': 'Intranasal', 'nasal': 'Intranasal',
  'nebulizado': 'Nebulizado', 'nebulizada': 'Nebulizado', 'nebulizacion': 'Nebulizado', 'neb': 'Nebulizado',
  'inhalado': 'Inhalado', 'inhalada': 'Inhalado', 'inhalacion': 'Inhalado', 'io': 'IO', 'intraosea': 'IO', 'intraoseo': 'IO',
  'rectal': 'Rectal', 'vr': 'Rectal', 'topico': 'Tópico', 'topica': 'Tópico', 'carga': 'Carga', 'dosis de carga': 'Carga',
  'mantenimiento': 'Mantenimiento', 'dosis de mantenimiento': 'Mantenimiento', 'endotraqueal': 'Endotraqueal', 'et': 'Endotraqueal',
  'transdermico': 'Transdérmico', 'transdermica': 'Transdérmico', 'bucal': 'Bucal', 'intradermica': 'Intradérmica', 'epidural': 'Epidural'
};
/** Texto de una etiqueta → etiqueta normalizada, o '' si no lo es */
export function regType(x) {
  const s = nrm(clean(x)).replace(/[.:·]+$/, '').trim();
  return TYPE_ALIASES[s] || '';
}
/** Clase CSS del color de la etiqueta */
export function typeSlug(t) {
  const s = nrm(t).replace(/[^a-z]+/g, '');
  return ['bolo', 'perfusion', 'iv', 'im', 'sc', 'vo', 'sl', 'intranasal', 'nebulizado', 'inhalado', 'io', 'rectal', 'topico', 'carga', 'mantenimiento'].includes(s) ? s : 'otro';
}

export const CHULETARIO_SOURCE = { text: 'Chuletario de Urgencias · C. M. Prados Arredondo', url: 'https://www.chuletariodeurgencias.es' };

