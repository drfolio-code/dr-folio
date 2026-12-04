// Ayudas comunes para definir escalas (v1.75.0). Sin DOM ni Firebase: las usan scales.js, scalesmore.js y scalecalc.js.
export const doi = (d) => `https://doi.org/${d}`;
export const pm = (q) => `https://pubmed.ncbi.nlm.nih.gov/?term=${encodeURIComponent(q)}`;
/** Número con coma decimal y como mucho `d` decimales (1,5) */
export const fmtD = (n, d = 1) => {
  const f = 10 ** d;
  return String(Math.round(n * f) / f).replace('.', ',');
};
/** Número con coma decimal (un decimal como mucho) */
export const fmtN = (n) => (Number.isInteger(n) ? String(n) : fmtD(n, 1));
/** Casilla sí / no */
export const chk = (id, label, s, p = 1, extra = {}) => ({ id, kind: 'check', label, s, p, ...extra });
/** Opción de una pregunta: puntos, texto, descripción, texto corto para copiar */
export const opt = (p, t, d, s) => ({ p, t, ...(d ? { d } : {}), ...(s ? { s } : {}) });
/** Pregunta de opción */
export const ch = (id, label, opts, extra = {}) => ({ id, kind: 'choice', label, opts, ...extra });
/**
 * Campo numérico: { id, kind: 'num', label, unit, min, max, dec (decimales admitidos), units?: [{u, f}] (unidades
 * alternativas: valor × f = unidad base; la primera es la base), optional?, add? (suma el valor a la puntuación), help? }.
 * min y max van en la unidad base.
 */
export const num = (id, label, unit, min, max, extra = {}) => ({ id, kind: 'num', label, unit, min, max, dec: 1, ...extra });
/** Lee un número escrito con coma o punto; NaN si no lo es */
export const parseNumTxt = (s) => {
  const t = String(s ?? '').trim().replace(/\s/g, '').replace(',', '.');
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
};
/** Sí / No con puntos (cuestionarios) */
export const yn = (id, label, pYes, pNo = 0, extra = {}) => ch(id, label, [opt(pYes, 'Sí'), opt(pNo, 'No')], extra);
/** Primera letra en minúscula (salvo siglas: «TC», «HSA») */
export const lc1 = (t) => (/^[A-ZÁÉÍÓÚÑ]{2}/.test(t) ? t : t.charAt(0).toLowerCase() + t.slice(1));
/** Etiqueta sin el paréntesis final: «Riesgo bajo (0-3)» → «riesgo bajo» */
export const plain = (label) => lc1(String(label || '').replace(/ \([^)]*\)$/, ''));
