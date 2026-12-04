// Calculadoras (v1.75.0): campos numéricos con unidad y rango (kind: 'num'). Mismo formato que scales.js; el resultado
// lleva `big` (número grande de la barra de abajo) y `bigUnit`. Fórmulas de la publicación original o de la guía vigente.
// Sin DOM ni Firebase: se prueban con node (tools/tests/scales.test.mjs).
import { doi, pm, ch, opt, num, fmtD, lc1 } from './scalekit.js';

const sex = (extra = {}) => ch('sexo', 'Sexo', [opt(0, 'Hombre'), opt(0, 'Mujer')], { noScore: true, ...extra });
const CREAT = { units: [{ u: 'mg/dl', f: 1 }, { u: 'µmol/l', f: 1 / 88.4 }], dec: 2 };
const GLU = { units: [{ u: 'mg/dl', f: 1 }, { u: 'mmol/l', f: 18 }], dec: 1 };

// ---------------------------------------------------------------- Fórmulas (exportadas para las pruebas)
/** CKD-EPI 2021 sin raza (Inker, NEJM 2021). Creatinina en mg/dl. ml/min/1,73 m² */
export function ckdEpi2021(scr, age, female) {
  const k = female ? 0.7 : 0.9;
  const a = female ? -0.241 : -0.302;
  return 142 * Math.min(scr / k, 1) ** a * Math.max(scr / k, 1) ** -1.2 * 0.9938 ** age * (female ? 1.012 : 1);
}
/** Cockcroft-Gault (1976). ml/min */
export const cockcroft = (age, kg, scr, female) => ((140 - age) * kg) / (72 * scr) * (female ? 0.85 : 1);
/** QTc en ms con QT en ms y FC en lpm */
export const bazett = (qt, hr) => qt / Math.sqrt(60 / hr);
export const fridericia = (qt, hr) => qt / Math.cbrt(60 / hr);
/** Estadio KDIGO del filtrado */
export function kdigo(g) {
  if (g >= 90) return { level: 'ok', label: 'G1 (≥ 90)', text: 'Filtrado normal o alto (ERC solo si hay daño renal: albuminuria, sedimento, imagen…).' };
  if (g >= 60) return { level: 'ok', label: 'G2 (60-89)', text: 'Ligeramente disminuido (ERC solo si hay daño renal).' };
  if (g >= 45) return { level: 'warn', label: 'G3a (45-59)', text: 'Descenso leve-moderado. Revisa las dosis de los fármacos.' };
  if (g >= 30) return { level: 'high', label: 'G3b (30-44)', text: 'Descenso moderado-grave. Ajusta fármacos y valora derivar a nefrología.' };
  if (g >= 15) return { level: 'bad', label: 'G4 (15-29)', text: 'Descenso grave: deriva a nefrología.' };
  return { level: 'bad', label: 'G5 (< 15)', text: 'Fallo renal.' };
}

// SCORE2 / SCORE2-OP (ESC 2021), región de riesgo BAJO (España). Coeficientes del material suplementario.
const S2 = {
  m: { age: 0.3742, smk: 0.6012, sbp: 0.2777, tc: 0.1458, hdl: -0.2698, aSmk: -0.0755, aSbp: -0.0255, aTc: -0.0281, aHdl: 0.0426, s0: 0.9605, c1: -0.5699, c2: 0.7476 },
  f: { age: 0.4648, smk: 0.7744, sbp: 0.3131, tc: 0.1002, hdl: -0.2606, aSmk: -0.1088, aSbp: -0.0277, aTc: -0.0226, aHdl: 0.0613, s0: 0.9776, c1: -0.7380, c2: 0.7019 }
};
const OP = {
  m: { age: 0.0634, smk: 0.3524, sbp: 0.0094, tc: 0.0850, hdl: -0.3564, aSmk: -0.0247, aSbp: -0.0005, aTc: 0.0073, aHdl: 0.0091, s0: 0.7576, mean: 0.0929, c1: -0.34, c2: 1.19 },
  f: { age: 0.0789, smk: 0.4921, sbp: 0.0102, tc: 0.0605, hdl: -0.3040, aSmk: -0.0255, aSbp: -0.0004, aTc: -0.0009, aHdl: 0.0154, s0: 0.8082, mean: 0.2290, c1: -0.52, c2: 1.01 }
};
/**
 * Riesgo de evento cardiovascular (mortal o no) a 10 años en %, región de riesgo bajo. Sin diabetes (para diabéticos:
 * SCORE2-Diabetes). Colesterol total y HDL en mmol/l. SCORE2 de 40 a 69 años, SCORE2-OP de 70 a 89.
 */
export function score2({ age, female, smoker, sbp, tc, hdl }) {
  const op = age >= 70;
  const k = (op ? OP : S2)[female ? 'f' : 'm'];
  const sm = smoker ? 1 : 0;
  let lp, unc;
  if (!op) {
    const a = (age - 60) / 5, s = (sbp - 120) / 20, t = tc - 6, h = (hdl - 1.3) / 0.5;
    lp = k.age * a + k.smk * sm + k.sbp * s + k.tc * t + k.hdl * h + k.aSmk * a * sm + k.aSbp * a * s + k.aTc * a * t + k.aHdl * a * h;
    unc = 1 - k.s0 ** Math.exp(lp);
  } else {
    const a = age - 73, s = sbp - 150, t = tc - 6, h = hdl - 1.4;
    lp = k.age * a + k.smk * sm + k.sbp * s + k.tc * t + k.hdl * h + k.aSmk * a * sm + k.aSbp * a * s + k.aTc * a * t + k.aHdl * a * h;
    unc = 1 - k.s0 ** Math.exp(lp - k.mean);
  }
  return 100 * (1 - Math.exp(-Math.exp(k.c1 + k.c2 * Math.log(-Math.log(1 - unc)))));
}
/** Categoría de riesgo de la ESC 2021 según la edad */
export function score2Band(risk, age) {
  const [lo, hi] = age < 50 ? [2.5, 7.5] : age < 70 ? [5, 10] : [7.5, 15];
  const f = (x) => fmtD(x, 1);
  if (risk < lo) return { level: 'ok', label: `Riesgo bajo-moderado (< ${f(lo)} %)`, text: 'En general no se recomienda tratar los factores de riesgo con fármacos (salvo PA o LDL muy altos). Estilo de vida.' };
  if (risk < hi) return { level: 'warn', label: `Riesgo alto (${f(lo)} a < ${f(hi)} %)`, text: 'Se debe considerar tratar los factores de riesgo (PA, LDL), teniendo en cuenta los modificadores, la fragilidad y la preferencia del paciente.' };
  return { level: 'bad', label: `Riesgo muy alto (≥ ${f(hi)} %)`, text: 'Se recomienda tratar los factores de riesgo (PA, LDL).' };
}

export const CALC_SCALES = [
  // ---------------------------------------------------------------- CKD-EPI 2021
  {
    id: 'ckdepi', updated: 'KDIGO 2024', name: 'Filtrado CKD-EPI', full: 'Filtrado glomerular estimado CKD-EPI 2021 (sin raza)',
    aka: ['filtrado', 'fge', 'tfg', 'egfr', 'riñon', 'rinon', 'renal', 'creatinina', 'erc', 'insuficiencia renal', 'ckd', 'kdigo'],
    areas: ['calc', 'ap', 'urg'], desc: 'Filtrado glomerular a partir de la creatinina', noScore: true, calc: true,
    items: [
      num('cr', 'Creatinina', 'mg/dl', 0.1, 20, CREAT),
      num('edad', 'Edad', 'años', 18, 110, { dec: 0 }),
      sex()
    ],
    interpret: (c) => {
      const g = ckdEpi2021(c.v.cr, c.v.edad, c.sel.sexo === 1);
      return { ...kdigo(g), big: fmtD(g, 0), bigUnit: 'ml/min/1,73 m²', g };
    },
    copy: (c, r) => `FGe (CKD-EPI 2021): ${r.big} ml/min/1,73 m² — ${r.label.replace(/ \(.*\)$/, '')}`,
    cuts: [
      { level: 'ok', label: 'G1 ≥ 90 · G2 60-89', text: '' }, { level: 'warn', label: 'G3a 45-59', text: '' },
      { level: 'high', label: 'G3b 30-44', text: '' }, { level: 'bad', label: 'G4 15-29 · G5 < 15', text: '' }
    ],
    notes: [
      'Ecuación de 2021 sin el factor de raza, la que recomienda KDIGO 2024. Solo en adultos con creatinina estable (no en el fracaso renal agudo).',
      'Para el diagnóstico de ERC hacen falta 3 meses y la albuminuria (cociente albúmina/creatinina).',
      'Para ajustar dosis de fármacos, muchas fichas técnicas usan el aclaramiento de Cockcroft-Gault.'
    ],
    links: ['cockcroft'],
    source: [
      { text: 'Inker LA, et al. New creatinine- and cystatin C-based equations to estimate GFR without race. N Engl J Med. 2021;385(19):1737-49.', url: doi('10.1056/NEJMoa2102953') },
      { text: 'KDIGO 2024 Clinical Practice Guideline for the Evaluation and Management of Chronic Kidney Disease. Kidney Int. 2024;105(4S):S117-314.', url: doi('10.1016/j.kint.2023.10.018') }
    ]
  },

  // ---------------------------------------------------------------- Cockcroft-Gault
  {
    id: 'cockcroft', updated: 'Cockcroft y Gault 1976', name: 'Cockcroft-Gault', full: 'Aclaramiento de creatinina (Cockcroft-Gault)',
    aka: ['aclaramiento', 'clcr', 'filtrado', 'riñon', 'rinon', 'renal', 'creatinina', 'ajuste de dosis', 'dosis renal'],
    areas: ['calc', 'ap', 'urg'], desc: 'Aclaramiento de creatinina para ajustar fármacos', noScore: true, calc: true,
    items: [
      num('edad', 'Edad', 'años', 18, 110, { dec: 0 }),
      num('peso', 'Peso', 'kg', 25, 300),
      num('cr', 'Creatinina', 'mg/dl', 0.1, 20, CREAT),
      sex()
    ],
    interpret: (c) => {
      const v = cockcroft(c.v.edad, c.v.peso, c.v.cr, c.sel.sexo === 1);
      const b = v >= 60 ? { level: 'ok', label: 'Aclaramiento ≥ 60 ml/min', text: 'Normalmente no hace falta ajustar la dosis.' }
        : v >= 30 ? { level: 'warn', label: 'Aclaramiento 30-59 ml/min', text: 'Revisa la ficha técnica: muchos fármacos necesitan ajuste.' }
          : v >= 15 ? { level: 'high', label: 'Aclaramiento 15-29 ml/min', text: 'Ajusta o evita los fármacos de eliminación renal.' }
            : { level: 'bad', label: 'Aclaramiento < 15 ml/min', text: 'Muchos fármacos están contraindicados.' };
      return { ...b, big: fmtD(v, 0), bigUnit: 'ml/min' };
    },
    copy: (c, r) => `ClCr (Cockcroft-Gault): ${r.big} ml/min (${fmtD(c.v.peso, 1)} kg)`,
    notes: [
      'Usa el peso real. En obesidad (IMC > 30) sobreestima: valora el peso ideal o el ajustado.',
      'No está normalizado por superficie corporal (ml/min, no ml/min/1,73 m²).'
    ],
    links: ['ckdepi'],
    source: [
      { text: 'Cockcroft DW, Gault MH. Prediction of creatinine clearance from serum creatinine. Nephron. 1976;16(1):31-41.', url: doi('10.1159/000180580') }
    ]
  },

  // ---------------------------------------------------------------- QTc
  {
    id: 'qtc', updated: 'AHA/ACCF/HRS 2009 · ESC 2022', name: 'QTc', full: 'QT corregido (Bazett y Fridericia)',
    aka: ['qt', 'qt largo', 'qt corregido', 'ecg', 'electrocardiograma', 'bazett', 'fridericia', 'arritmia', 'torsade'],
    areas: ['calc', 'cv', 'urg'], desc: 'QT corregido por la frecuencia cardiaca', noScore: true, calc: true,
    items: [
      num('qt', 'QT medido', 'ms', 200, 700, { dec: 0 }),
      num('fc', 'Frecuencia cardiaca', 'lpm', 30, 200, { dec: 0 }),
      sex()
    ],
    interpret: (c) => {
      const f = fridericia(c.v.qt, c.v.fc);
      const b = bazett(c.v.qt, c.v.fc);
      const lim = c.sel.sexo === 1 ? 460 : 450;
      const r = f > 500 ? { level: 'bad', label: 'QTc muy prolongado (> 500 ms)', text: 'Alto riesgo de torsade de pointes: retira fármacos que alargan el QT, corrige K y Mg, monitoriza.' }
        : f > lim ? { level: 'warn', label: `QTc prolongado (> ${lim} ms)`, text: 'Revisa fármacos que alargan el QT e iones (K, Mg, Ca).' }
          : f <= 360 ? { level: 'info', label: 'QTc corto (≤ 360 ms)', text: 'Valora síndrome de QT corto si hay clínica o antecedentes.' }
            : { level: 'ok', label: 'QTc normal', text: '' };
      return { ...r, big: fmtD(f, 0), bigUnit: 'ms (Fridericia)', f, b };
    },
    extra: (c, r) => [`Bazett: ${fmtD(r.b, 0)} ms · Fridericia: ${fmtD(r.f, 0)} ms (RR ${fmtD(60 / c.v.fc, 2)} s).`,
      ...(c.v.fc > 90 || c.v.fc < 60 ? ['Con la FC fuera de 60-90 lpm, Bazett se equivoca más: fíate del de Fridericia.'] : [])],
    copy: (c, r) => `QTc: ${fmtD(r.f, 0)} ms (Fridericia), ${fmtD(r.b, 0)} ms (Bazett), FC ${c.v.fc} lpm — ${lc1(r.label.replace(/ \(.*\)$/, ''))}`,
    cuts: [
      { level: 'ok', label: 'Normal: ≤ 450 ms (hombres) / ≤ 460 ms (mujeres)', text: '' },
      { level: 'warn', label: 'Prolongado: por encima', text: '' },
      { level: 'bad', label: '> 500 ms', text: 'Alto riesgo de arritmia.' },
      { level: 'info', label: '≤ 360 ms', text: 'QT corto.' }
    ],
    notes: ['Mide el QT en II o V5 (el más largo), del inicio del QRS al final de la T, mejor la media de 3 latidos. Con QRS > 120 ms el QTc sobreestima.'],
    source: [
      { text: 'Bazett HC. An analysis of the time-relations of electrocardiograms. Heart. 1920;7:353-70.', url: pm('Bazett analysis of the time-relations of electrocardiograms') },
      { text: 'Fridericia LS. Die Systolendauer im Elektrokardiogramm bei normalen Menschen und bei Herzkranken. Acta Med Scand. 1920;53:469-86.', url: pm('Fridericia Systolendauer Elektrokardiogramm 1920') },
      { text: 'Rautaharju PM, et al. AHA/ACCF/HRS recommendations for the standardization and interpretation of the electrocardiogram: part IV: the ST segment, T and U waves, and the QT interval. J Am Coll Cardiol. 2009;53(11):982-91.', url: doi('10.1016/j.jacc.2008.12.014') }
    ]
  },

  // ---------------------------------------------------------------- Anion gap
  {
    id: 'aniongap', updated: 'Kraut y Madias 2007', name: 'Anion gap', full: 'Anion gap (hiato aniónico), corregido por albúmina',
    aka: ['anion gap', 'hiato anionico', 'acidosis metabolica', 'gasometria', 'bicarbonato', 'cetoacidosis', 'lactato'],
    areas: ['calc', 'urg'], desc: 'Hiato aniónico en la acidosis metabólica', noScore: true, calc: true,
    items: [
      num('na', 'Sodio', 'mEq/l', 100, 190, { dec: 0 }),
      num('cl', 'Cloro', 'mEq/l', 60, 150, { dec: 0 }),
      num('hco3', 'Bicarbonato', 'mEq/l', 1, 60),
      num('alb', 'Albúmina (opcional)', 'g/dl', 0.5, 6.5, { optional: true, help: 'Si está baja, el anion gap sale falsamente normal.' })
    ],
    interpret: (c) => {
      const ag = c.v.na - c.v.cl - c.v.hco3;
      const cor = c.v.alb != null ? ag + 2.5 * (4 - c.v.alb) : null;
      const v = cor ?? ag;
      const r = v > 20 ? { level: 'bad', label: 'Anion gap muy elevado (> 20)', text: 'Acidosis con anion gap elevado casi segura: lactato, cetoacidosis, insuficiencia renal, tóxicos (metanol, etilenglicol, salicilatos).' }
        : v > 12 ? { level: 'warn', label: 'Anion gap elevado (> 12)', text: 'Piensa en lactato, cetoacidosis, insuficiencia renal o tóxicos.' }
          : v < 3 ? { level: 'info', label: 'Anion gap bajo (< 3)', text: 'Revisa errores de laboratorio, hipoalbuminemia, mieloma, litio.' }
            : { level: 'ok', label: 'Anion gap normal (3-12)', text: 'Con acidosis: hiperclorémica (diarrea, acidosis tubular renal, sueros salinos).' };
      return { ...r, big: fmtD(v, 1), bigUnit: cor != null ? 'mEq/l (corregido)' : 'mEq/l', ag, cor };
    },
    extra: (c, r) => (r.cor != null ? [`Sin corregir: ${fmtD(r.ag, 1)} · corregido por albúmina ${fmtD(c.v.alb, 1)} g/dl: ${fmtD(r.cor, 1)} mEq/l.`] : []),
    copy: (c, r) => `Anion gap: ${fmtD(r.ag, 1)} mEq/l${r.cor != null ? ` (corregido por albúmina: ${fmtD(r.cor, 1)})` : ''} — ${r.label.replace(/ \(.*\)$/, '').replace(/^Anion gap /, '')}`,
    notes: ['Fórmula sin potasio: Na − (Cl + HCO₃). El rango normal depende del laboratorio (≈ 3-12 con los analizadores actuales).', 'Corrección: + 2,5 por cada g/dl de albúmina por debajo de 4.'],
    source: [
      { text: 'Kraut JA, Madias NE. Serum anion gap: its uses and limitations in clinical medicine. Clin J Am Soc Nephrol. 2007;2(1):162-74.', url: doi('10.2215/CJN.03020906') },
      { text: 'Figge J, Jabor A, Kazda A, Fencl V. Anion gap and hypoalbuminemia. Crit Care Med. 1998;26(11):1807-10.', url: doi('10.1097/00003246-199811000-00019') }
    ]
  },

  // ---------------------------------------------------------------- Sodio corregido
  {
    id: 'nacorr', updated: 'Hillier 1999', name: 'Sodio corregido', full: 'Sodio corregido por la glucemia',
    aka: ['sodio', 'natremia', 'hiponatremia', 'hiperglucemia', 'cetoacidosis', 'situacion hiperosmolar', 'na corregido'],
    areas: ['calc', 'urg'], desc: 'Sodio real con hiperglucemia', noScore: true, calc: true,
    items: [
      num('na', 'Sodio medido', 'mEq/l', 100, 190, { dec: 0 }),
      num('glu', 'Glucemia', 'mg/dl', 20, 2000, GLU)
    ],
    interpret: (c) => {
      const d = Math.max(0, c.v.glu - 100) / 100;
      const hil = c.v.na + 2.4 * d;
      const katz = c.v.na + 1.6 * d;
      const r = hil < 135 ? { level: 'warn', label: 'Hiponatremia real (< 135)', text: 'Además de la hiperglucemia hay hiponatremia verdadera.' }
        : hil > 145 ? { level: 'high', label: 'Hipernatremia (> 145)', text: 'Déficit de agua libre: ojo al bajar la glucosa, el sodio subirá.' }
          : { level: 'ok', label: 'Sodio corregido normal (135-145)', text: 'La hiponatremia medida se explica por la hiperglucemia.' };
      return { ...r, big: fmtD(hil, 0), bigUnit: 'mEq/l', hil, katz };
    },
    extra: (c, r) => [`Hillier (2,4 por cada 100 mg/dl): ${fmtD(r.hil, 1)} · Katz (1,6): ${fmtD(r.katz, 1)} mEq/l.`],
    copy: (c, r) => `Na corregido por glucemia: ${fmtD(r.hil, 0)} mEq/l (Hillier; Katz ${fmtD(r.katz, 0)}), Na medido ${c.v.na}, glucemia ${fmtD(c.v.glu, 0)} mg/dl`,
    notes: ['Hillier (2,4) es más exacto con glucemias > 400 mg/dl; Katz (1,6) es la clásica. Con glucemia ≤ 100 no hay corrección.'],
    source: [
      { text: 'Katz MA. Hyperglycemia-induced hyponatremia—calculation of expected serum sodium depression. N Engl J Med. 1973;289(16):843-4.', url: doi('10.1056/NEJM197310182891607') },
      { text: 'Hillier TA, Abbott RD, Barrett EJ. Hyponatremia: evaluating the correction factor for hyperglycemia. Am J Med. 1999;106(4):399-403.', url: doi('10.1016/S0002-9343(99)00055-8') }
    ]
  },

  // ---------------------------------------------------------------- Calcio corregido
  {
    id: 'cacorr', updated: 'Payne 1973', name: 'Calcio corregido', full: 'Calcio corregido por la albúmina',
    aka: ['calcio', 'calcemia', 'hipocalcemia', 'hipercalcemia', 'albumina', 'ca corregido'],
    areas: ['calc', 'urg', 'ap'], desc: 'Calcio total ajustado a la albúmina', noScore: true, calc: true,
    items: [
      num('ca', 'Calcio total', 'mg/dl', 3, 20, { units: [{ u: 'mg/dl', f: 1 }, { u: 'mmol/l', f: 4.008 }], dec: 2 }),
      num('alb', 'Albúmina', 'g/dl', 0.5, 6.5)
    ],
    interpret: (c) => {
      const v = c.v.ca + 0.8 * (4 - c.v.alb);
      const r = v >= 14 ? { level: 'bad', label: 'Hipercalcemia grave (≥ 14)', text: 'Urgencia: sueroterapia, valorar bifosfonato o calcitonina.' }
        : v > 10.5 ? { level: 'warn', label: 'Hipercalcemia (> 10,5)', text: 'Estudia PTH, vitamina D, neoplasia, fármacos (tiazidas, litio).' }
          : v < 8.5 ? { level: 'warn', label: 'Hipocalcemia (< 8,5)', text: 'Confirma con calcio iónico. Revisa Mg, PTH, vitamina D, función renal.' }
            : { level: 'ok', label: 'Calcio corregido normal (8,5-10,5)', text: '' };
      return { ...r, big: fmtD(v, 1), bigUnit: 'mg/dl', mmol: v / 4.008 };
    },
    extra: (c, r) => [`= ${fmtD(r.mmol, 2)} mmol/l.`],
    copy: (c, r) => `Ca corregido por albúmina: ${r.big} mg/dl (Ca ${fmtD(c.v.ca, 1)}, albúmina ${fmtD(c.v.alb, 1)}) — ${lc1(r.label.replace(/ \(.*\)$/, ''))}`,
    notes: ['Calcio corregido = Ca + 0,8 × (4 − albúmina). Es una aproximación: si importa, pide calcio iónico (mejor en la ERC avanzada o en el paciente crítico).'],
    source: [
      { text: 'Payne RB, Little AJ, Williams RB, Milner JR. Interpretation of serum calcium in patients with abnormal serum proteins. Br Med J. 1973;4(5893):643-6.', url: doi('10.1136/bmj.4.5893.643') }
    ]
  },

  // ---------------------------------------------------------------- Osmolalidad
  {
    id: 'osm', updated: 'Fórmula clásica', name: 'Osmolalidad', full: 'Osmolalidad plasmática calculada y gap osmolar',
    aka: ['osmolalidad', 'osmolaridad', 'gap osmolar', 'hiperosmolar', 'intoxicacion', 'metanol', 'etilenglicol', 'osm'],
    areas: ['calc', 'urg'], desc: 'Osmolalidad calculada (con urea, como dan los laboratorios españoles)', noScore: true, calc: true,
    items: [
      num('na', 'Sodio', 'mEq/l', 100, 190, { dec: 0 }),
      num('glu', 'Glucemia', 'mg/dl', 20, 2000, GLU),
      num('urea', 'Urea', 'mg/dl', 5, 600, { units: [{ u: 'mg/dl', f: 1 }, { u: 'mmol/l', f: 6.006 }] }),
      num('med', 'Osmolalidad medida (opcional)', 'mOsm/kg', 200, 450, { optional: true, dec: 0, help: 'Para calcular el gap osmolar.' })
    ],
    interpret: (c) => {
      const v = 2 * c.v.na + c.v.glu / 18 + c.v.urea / 6;
      const gap = c.v.med != null ? c.v.med - v : null;
      const r = gap != null && gap > 10 ? { level: 'bad', label: 'Gap osmolar elevado (> 10)', text: 'Sospecha osmoles no medidos: metanol, etilenglicol, etanol, manitol…' }
        : v > 320 ? { level: 'bad', label: 'Hiperosmolalidad grave (> 320)', text: 'Típica de la situación hiperglucémica hiperosmolar.' }
          : v > 295 ? { level: 'warn', label: 'Hiperosmolalidad (> 295)', text: '' }
            : v < 275 ? { level: 'warn', label: 'Hipoosmolalidad (< 275)', text: '' }
              : { level: 'ok', label: 'Osmolalidad normal (275-295)', text: '' };
      return { ...r, big: fmtD(v, 0), bigUnit: 'mOsm/kg', v, gap };
    },
    extra: (c, r) => (r.gap != null ? [`Gap osmolar: ${fmtD(r.gap, 0)} mOsm/kg (normal < 10).`] : []),
    copy: (c, r) => `Osmolalidad calculada: ${fmtD(r.v, 0)} mOsm/kg${r.gap != null ? `, gap osmolar ${fmtD(r.gap, 0)}` : ''} — ${lc1(r.label.replace(/ \(.*\)$/, ''))}`,
    notes: ['Fórmula: 2 × Na + glucosa/18 + urea/6 (con urea en mg/dl; con BUN se divide entre 2,8). La osmolalidad «eficaz» no cuenta la urea.'],
    source: [
      { text: 'Purssell RA, Lynd LD, Koga Y. The use of the osmole gap as a screening test for the presence of exogenous substances. Toxicol Rev. 2004;23(3):189-202.', url: pm('Purssell use of the osmole gap as a screening test exogenous substances') }
    ]
  },

  // ---------------------------------------------------------------- PAM
  {
    id: 'pam', updated: 'Surviving Sepsis 2021', name: 'Presión arterial media', full: 'Presión arterial media (PAM)',
    aka: ['pam', 'tam', 'tension arterial media', 'presion media', 'shock', 'sepsis', 'hipotension'],
    areas: ['calc', 'urg'], desc: 'PAM a partir de la sistólica y la diastólica', noScore: true, calc: true,
    items: [
      num('pas', 'Presión sistólica', 'mmHg', 40, 300, { dec: 0 }),
      num('pad', 'Presión diastólica', 'mmHg', 20, 200, { dec: 0 })
    ],
    interpret: (c) => {
      if (c.v.pad >= c.v.pas) return { level: 'info', label: 'Revisa los datos', text: 'La diastólica debe ser menor que la sistólica.', big: '—', bigUnit: 'mmHg', invalid: true };
      const v = (c.v.pas + 2 * c.v.pad) / 3;
      const r = v < 65 ? { level: 'bad', label: 'PAM < 65 mmHg', text: 'Hipoperfusión: en el shock séptico el objetivo inicial es PAM ≥ 65 mmHg.' }
        : v > 110 ? { level: 'warn', label: 'PAM > 110 mmHg', text: 'Presión elevada.' }
          : { level: 'ok', label: 'PAM 65-110 mmHg', text: '' };
      return { ...r, big: fmtD(v, 0), bigUnit: 'mmHg' };
    },
    copy: (c, r) => (r.invalid ? '' : `PAM: ${r.big} mmHg (TA ${c.v.pas}/${c.v.pad})`),
    notes: ['PAM = (PAS + 2 × PAD) / 3. Es una estimación: con frecuencias cardiacas altas se acerca más a la media simple.'],
    source: [
      { text: 'Evans L, et al. Surviving Sepsis Campaign: international guidelines for management of sepsis and septic shock 2021. Crit Care Med. 2021;49(11):e1063-143.', url: doi('10.1097/CCM.0000000000005337') }
    ]
  },

  // ---------------------------------------------------------------- IMC
  {
    id: 'imc', updated: 'OMS 2000', name: 'IMC', full: 'Índice de masa corporal (adultos)',
    aka: ['imc', 'bmi', 'obesidad', 'sobrepeso', 'peso', 'talla', 'indice de masa corporal', 'delgadez'],
    areas: ['calc', 'ap'], desc: 'Peso / talla² en adultos', noScore: true, calc: true,
    items: [
      num('peso', 'Peso', 'kg', 20, 350),
      num('talla', 'Talla', 'cm', 100, 250, { dec: 0 })
    ],
    interpret: (c) => {
      const v = c.v.peso / (c.v.talla / 100) ** 2;
      const r = v < 18.5 ? { level: 'warn', label: 'Bajo peso (< 18,5)', text: '' }
        : v < 25 ? { level: 'ok', label: 'Normal (18,5-24,9)', text: '' }
          : v < 30 ? { level: 'warn', label: 'Sobrepeso (25-29,9)', text: '' }
            : v < 35 ? { level: 'high', label: 'Obesidad grado I (30-34,9)', text: '' }
              : v < 40 ? { level: 'bad', label: 'Obesidad grado II (35-39,9)', text: '' }
                : { level: 'bad', label: 'Obesidad grado III (≥ 40)', text: '' };
      return { ...r, big: fmtD(v, 1), bigUnit: 'kg/m²' };
    },
    copy: (c, r) => `IMC: ${r.big} kg/m² (${fmtD(c.v.peso, 1)} kg, ${c.v.talla} cm) — ${lc1(r.label.replace(/ \(.*\)$/, ''))}`,
    notes: ['Solo en adultos: en niños y adolescentes usa las tablas de percentiles por edad y sexo. En mayores de 65 años un IMC algo más alto (hasta ≈ 27) no es perjudicial.'],
    source: [
      { text: 'World Health Organization. Obesity: preventing and managing the global epidemic. WHO Technical Report Series 894. Geneva: WHO; 2000.', url: 'https://iris.who.int/handle/10665/42330' }
    ]
  },

  // ---------------------------------------------------------------- SCORE2 / SCORE2-OP
  {
    id: 'score2', updated: 'ESC 2021', name: 'SCORE2 / SCORE2-OP', full: 'SCORE2 y SCORE2-OP (riesgo cardiovascular a 10 años, ESC 2021)',
    aka: ['riesgo cardiovascular', 'rcv', 'score', 'score2', 'score2-op', 'prevencion cardiovascular', 'colesterol', 'estatina'],
    areas: ['ap', 'cv', 'calc'], desc: 'Riesgo de evento cardiovascular a 10 años (40-89 años, sin diabetes)', noScore: true, calc: true,
    items: [
      num('edad', 'Edad', 'años', 40, 89, { dec: 0, help: '40-69 años: SCORE2 · 70-89 años: SCORE2-OP.' }),
      sex(),
      ch('fuma', 'Fumador actual', [opt(0, 'No'), opt(0, 'Sí')], { noScore: true }),
      num('pas', 'Presión sistólica', 'mmHg', 90, 220, { dec: 0 }),
      num('ct', 'Colesterol total', 'mg/dl', 2, 15, { units: [{ u: 'mg/dl', f: 1 / 38.67 }, { u: 'mmol/l', f: 1 }], dec: 1 }),
      num('hdl', 'Colesterol HDL', 'mg/dl', 0.3, 3.5, { units: [{ u: 'mg/dl', f: 1 / 38.67 }, { u: 'mmol/l', f: 1 }], dec: 1 })
    ],
    interpret: (c) => {
      const risk = score2({ age: c.v.edad, female: c.sel.sexo === 1, smoker: c.sel.fuma === 1, sbp: c.v.pas, tc: c.v.ct, hdl: c.v.hdl });
      return { ...score2Band(risk, c.v.edad), big: fmtD(risk, 1), bigUnit: '% a 10 años', risk, op: c.v.edad >= 70 };
    },
    extra: (c, r) => [`${r.op ? 'SCORE2-OP' : 'SCORE2'}, región de riesgo bajo (España). Edad ${c.v.edad} años: ${c.v.edad < 50 ? 'corte 2,5 % y 7,5 %' : c.v.edad < 70 ? 'corte 5 % y 10 %' : 'corte 7,5 % y 15 %'}.`],
    copy: (c, r) => `${r.op ? 'SCORE2-OP' : 'SCORE2'}: ${r.big} % a 10 años — ${lc1(r.label.replace(/ \(.*\)$/, ''))}`,
    cuts: [
      { level: 'info', label: '< 50 años', text: 'Bajo-moderado < 2,5 % · alto 2,5 a < 7,5 % · muy alto ≥ 7,5 %' },
      { level: 'info', label: '50-69 años', text: 'Bajo-moderado < 5 % · alto 5 a < 10 % · muy alto ≥ 10 %' },
      { level: 'info', label: '≥ 70 años (SCORE2-OP)', text: 'Bajo-moderado < 7,5 % · alto 7,5 a < 15 % · muy alto ≥ 15 %' }
    ],
    notes: [
      'Solo en prevención primaria. No se usa con enfermedad cardiovascular establecida, diabetes (usa SCORE2-Diabetes), ERC moderada-grave, hipercolesterolemia familiar o un factor de riesgo muy alto: ya son de riesgo alto o muy alto.',
      'España está en la región de riesgo bajo de la ESC: así se calcula aquí. El PAPPS recomienda SCORE2 / SCORE2-OP.',
      'Riesgo de evento mortal y no mortal (IAM, ictus): no es comparable con el SCORE antiguo (solo mortalidad).'
    ],
    source: [
      { text: 'SCORE2 working group and ESC Cardiovascular risk collaboration. SCORE2 risk prediction algorithms: new models to estimate 10-year risk of cardiovascular disease in Europe. Eur Heart J. 2021;42(25):2439-54.', url: doi('10.1093/eurheartj/ehab309') },
      { text: 'SCORE2-OP working group and ESC Cardiovascular risk collaboration. SCORE2-OP risk prediction algorithms: estimating incident cardiovascular event risk in older persons in four geographical risk regions. Eur Heart J. 2021;42(25):2455-67.', url: doi('10.1093/eurheartj/ehab312') },
      { text: 'Visseren FLJ, et al. 2021 ESC Guidelines on cardiovascular disease prevention in clinical practice. Eur Heart J. 2021;42(34):3227-337.', url: doi('10.1093/eurheartj/ehab484') }
    ]
  },

  // ---------------------------------------------------------------- Índice tobillo-brazo
  {
    id: 'itb', updated: 'ESC 2024', name: 'Índice tobillo-brazo', full: 'Índice tobillo-brazo (ITB)',
    aka: ['itb', 'tobillo brazo', 'arteriopatia periferica', 'eap', 'claudicacion', 'doppler', 'isquemia'],
    areas: ['ap', 'cv', 'calc'], desc: 'Enfermedad arterial periférica con doppler', noScore: true, calc: true,
    items: [
      num('bd', 'Brazo derecho (sistólica)', 'mmHg', 50, 300, { dec: 0 }),
      num('bi', 'Brazo izquierdo (sistólica)', 'mmHg', 50, 300, { dec: 0 }),
      num('td', 'Tobillo derecho (la mayor: pedia o tibial posterior)', 'mmHg', 0, 400, { dec: 0 }),
      num('ti', 'Tobillo izquierdo (la mayor: pedia o tibial posterior)', 'mmHg', 0, 400, { dec: 0 })
    ],
    interpret: (c) => {
      const b = Math.max(c.v.bd, c.v.bi);
      const d = c.v.td / b, i = c.v.ti / b;
      const cat = (x) => (x > 1.4 ? 5 : x < 0.4 ? 0 : x <= 0.9 ? 1 : x < 1 ? 2 : 3);
      const rank = [0, 1, 2, 4, 4, 3]; // peor primero: grave, EAP, límite, no compresible, normal
      const w = [d, i].sort((x, y) => rank[cat(x)] - rank[cat(y)] || x - y)[0];
      const r = w > 1.4 ? { level: 'info', label: 'Arterias no compresibles (> 1,40)', text: 'Calcificación arterial (diabetes, ERC): el ITB no es valorable. Usa el índice dedo-brazo.' }
        : w < 0.4 ? { level: 'bad', label: 'EAP grave (< 0,40)', text: 'Posible isquemia crítica: deriva a cirugía vascular.' }
          : w <= 0.9 ? { level: 'high', label: 'Enfermedad arterial periférica (≤ 0,90)', text: 'Diagnóstico de EAP: riesgo cardiovascular alto (antiagregación, estatina, control de factores, ejercicio).' }
            : w < 1 ? { level: 'warn', label: 'Límite (0,91-0,99)', text: 'Valora una prueba de esfuerzo si hay clínica.' }
              : { level: 'ok', label: 'Normal (1,00-1,40)', text: '' };
      return { ...r, big: fmtD(w, 2), bigUnit: '', d, i };
    },
    extra: (c, r) => [`Derecho: ${fmtD(r.d, 2)} · Izquierdo: ${fmtD(r.i, 2)} (se divide por la presión del brazo más alta).`],
    copy: (c, r) => `ITB: derecho ${fmtD(r.d, 2)}, izquierdo ${fmtD(r.i, 2)} — ${lc1(r.label.replace(/ \(.*\)$/, ''))}`,
    notes: ['Con el paciente tumbado 5-10 min, manguito y doppler. ITB de cada pierna = la mayor presión del tobillo / la mayor de los dos brazos.'],
    source: [
      { text: 'Mazzolai L, et al. 2024 ESC Guidelines for the management of peripheral arterial and aortic diseases. Eur Heart J. 2024;45(36):3538-700.', url: doi('10.1093/eurheartj/ehae179') }
    ]
  },

  // ---------------------------------------------------------------- Parkland
  {
    id: 'parkland', updated: 'ISBI 2016', name: 'Parkland', full: 'Fórmula de Parkland (sueros en el gran quemado)',
    aka: ['quemado', 'quemadura', 'quemaduras', 'scq', 'superficie corporal quemada', 'sueroterapia', 'baxter', 'ringer'],
    areas: ['calc', 'urg'], desc: 'Ringer lactato las primeras 24 h según peso y % quemado', noScore: true, calc: true,
    items: [
      num('peso', 'Peso', 'kg', 3, 250),
      num('scq', 'Superficie quemada (2.º grado profundo y 3.º)', '%', 1, 100, { dec: 0, help: 'No cuentes las de primer grado. Regla de los 9 en adultos; palma del paciente ≈ 1 %.' })
    ],
    interpret: (c) => {
      const tot = 4 * c.v.peso * c.v.scq;
      const lo = 2 * c.v.peso * c.v.scq;
      const ind = c.v.scq >= 15;
      return {
        level: ind ? 'warn' : 'info', label: ind ? 'Reposición indicada' : 'Por debajo del umbral habitual',
        text: ind ? 'Mitad en las primeras 8 h desde la quemadura (no desde la llegada) y el resto en 16 h. Ajusta por diuresis.' : 'En adultos suele empezarse con ≥ 15-20 % (en niños, ≥ 10 %). Valora la vía oral.',
        big: fmtD(tot, 0), bigUnit: 'ml en 24 h', tot, lo
      };
    },
    extra: (c, r) => [
      `Primeras 8 h: ${fmtD(r.tot / 2, 0)} ml (${fmtD(r.tot / 16, 0)} ml/h) · siguientes 16 h: ${fmtD(r.tot / 2, 0)} ml (${fmtD(r.tot / 32, 0)} ml/h).`,
      `Con 2 ml/kg/% (inicio que aconsejan hoy muchas guías): ${fmtD(r.lo, 0)} ml en 24 h (${fmtD(r.lo / 16, 0)} ml/h las primeras 8 h).`
    ],
    copy: (c, r) => `Parkland (${fmtD(c.v.peso, 1)} kg, SCQ ${c.v.scq} %): ${fmtD(r.tot, 0)} ml de Ringer lactato en 24 h — ${fmtD(r.tot / 2, 0)} ml en las primeras 8 h (${fmtD(r.tot / 16, 0)} ml/h)`,
    notes: [
      'Es un punto de partida: ajusta el ritmo para una diuresis de 0,5 ml/kg/h en adultos (1 ml/kg/h en niños < 30 kg). Evita el exceso de líquidos.',
      'En niños < 30 kg añade los sueros de mantenimiento con glucosa.',
      'Las 8 h se cuentan desde la hora de la quemadura: si llega tarde, reparte lo de las primeras 8 h en el tiempo que quede.'
    ],
    source: [
      { text: 'Baxter CR, Shires T. Physiological response to crystalloid resuscitation of severe burn trauma. Ann N Y Acad Sci. 1968;150(3):874-94.', url: doi('10.1111/j.1749-6632.1968.tb14738.x') },
      { text: 'ISBI Practice Guidelines Committee. ISBI Practice Guidelines for Burn Care. Burns. 2016;42(5):953-1021.', url: doi('10.1016/j.burns.2016.05.013') }
    ]
  }
];
