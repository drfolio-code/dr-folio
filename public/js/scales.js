// Escalas clínicas (v1.59.0): datos y cálculo, sin DOM ni Firebase (pruebas: node tools/tests/scales.test.mjs).
//
// Cada escala: { id, name, full, aka[] (para buscar), areas[] (urg | ap | ped | ger), desc, items[], bands[] | interpret(ctx),
//   unit ('puntos' | 'errores'), parts ('pos' | 'abbr' | 'none'), copyName, extra(ctx) → [líneas], notes[], source[{text, url}] }
// Ítems:
//   { id, kind: 'choice', label, abbr?, s?, help?, head?, def?, noScore?, show?(sel), opts: [{ p, t, d?, s? }] }  → una opción
//   { id, kind: 'check', label, p (puntos, por defecto 1), s (texto corto para copiar), help?, head? }        → sí / no
// La selección `sel` = { idDelÍtem: índice de la opción (choice) | true (check) }. No se guarda en ningún sitio.
// Niveles de color: ok (verde) · warn (ámbar) · high (naranja) · bad (rojo) · info (azul).

import { doi, pm, fmtN, chk, opt, parseNumTxt, plain } from './scalekit.js';
import { MORE_SCALES } from './scalesmore.js';
import { CALC_SCALES } from './scalecalc.js';
export { fmtN };

// v2.5.0: categorías = aparato o problema clínico (el orden pensado para urgencias, 061 y AP).
// El ámbito (urgencias / consulta) pasa a ser un filtro: SCOPES y sc.scope.
export const AREAS = [
  { id: 'grave', name: 'Paciente grave e infección' },
  { id: 'cv', name: 'Cardiovascular y trombosis' },
  { id: 'resp', name: 'Respiratorio' },
  { id: 'neuro', name: 'Neurología' },
  { id: 'trauma', name: 'Trauma' },
  { id: 'dig', name: 'Digestivo e hígado' },
  { id: 'renal', name: 'Riñón, iones y laboratorio' },
  { id: 'endo', name: 'Endocrino y metabolismo' },
  { id: 'farm', name: 'Dolor, sedación y fármacos' },
  { id: 'ped', name: 'Pediatría' },
  { id: 'ger', name: 'Geriatría y funcional' },
  { id: 'sm', name: 'Salud mental y adicciones' }
];
export const SCOPES = [{ id: 'urg', name: 'Urgencias' }, { id: 'ap', name: 'Consulta AP' }];
// Escala → categorías (puede estar en varias). Lo que no esté aquí usa su campo `areas`.
const SYS = {
  qsofa: ['grave'], news2: ['grave'], curb65: ['resp', 'grave'], centor: ['resp'],
  'wells-tvp': ['cv'], 'wells-tep': ['cv'], perc: ['cv'], cha2ds2vasc: ['cv'], hasbled: ['cv'], heart: ['cv'], csrs: ['cv'],
  pesi: ['cv'], spesi: ['cv'], qtc: ['cv'], score2: ['cv'], itb: ['cv'], pam: ['cv', 'grave'],
  mmrc: ['resp'], westley: ['resp', 'ped'], 'wood-downes': ['resp', 'ped'], pulmonary: ['resp', 'ped'],
  glasgow: ['neuro', 'grave'], nihss: ['neuro'], race: ['neuro'], rankin: ['neuro', 'ger'], 'ottawa-hsa': ['neuro'],
  cchr: ['trauma', 'neuro'], nexus: ['trauma'], ccspine: ['trauma'], 'ottawa-tobillo': ['trauma'], 'ottawa-rodilla': ['trauma'],
  pecarn: ['trauma', 'ped'], parkland: ['trauma', 'grave'],
  gbs: ['dig'], childpugh: ['dig'], alvarado: ['dig'], pas: ['dig', 'ped'],
  ckdepi: ['renal'], cockcroft: ['renal'], aniongap: ['renal'], nacorr: ['renal'], cacorr: ['renal'], osm: ['renal'],
  tirads: ['endo'], findrisc: ['endo', 'cv'], imc: ['endo'],
  eva: ['farm'], flacc: ['farm', 'ped'], rass: ['farm', 'grave'],
  apgar: ['ped'], tanner: ['ped'], pesoped: ['ped'], cds: ['ped', 'dig'],
  barthel: ['ger'], pfeiffer: ['ger'], braden: ['ger'], lawton: ['ger'], downton: ['ger'], gijon: ['ger'], frail: ['ger'], '4at': ['ger', 'neuro'],
  ciwa: ['sm'], auditc: ['sm'], fagerstrom: ['sm'], phq9: ['sm'], gad7: ['sm'], gds15: ['sm', 'ger']
};

/** Escalas y cuestionarios con derechos de autor: no se reproducen, solo enlace a la fuente oficial */
export const EXTERNAL = [
  { name: 'MMSE / Mini-Examen Cognoscitivo (MEC)', aka: 'deterioro cognitivo demencia lobo folstein', url: 'https://www.parinc.com/products/MMSE-2' },
  { name: 'MoCA (Montreal Cognitive Assessment)', aka: 'deterioro cognitivo demencia', url: 'https://mocacognition.com' },
  { name: 'CAT (COPD Assessment Test)', aka: 'epoc', url: 'https://www.catestonline.org' },
  { name: 'STOP-BANG (apnea del sueño)', aka: 'saos apnea ronquido', url: 'http://www.stopbang.ca' },
  { name: 'MNA-SF (valoración nutricional)', aka: 'desnutricion nutricion anciano', url: 'https://www.mna-elderly.com' },
  { name: 'Escala de somnolencia de Epworth', aka: 'sueño somnolencia apnea', url: 'https://epworthsleepinessscale.com' },
  { name: 'Clinical Frailty Scale (Rockwood)', aka: 'fragilidad', url: 'https://www.dal.ca/sites/gmr/our-tools/clinical-frailty-scale.html' }
];

// Herramientas externas (apps o webs de terceros): solo enlace, se abren aparte.
// url = web · ios = App Store · android = Google Play (la tienda muestra «Abrir» si ya está instalada)
export const TOOLS = [
  {
    name: 'LipidWise', desc: 'Riesgo CV (SCORE2) y tratamiento hipolipemiante', aka: 'lipidos colesterol dislipemia ldl hipercolesterolemia riesgo cardiovascular estatinas score2',
    url: 'https://www.lipidwise.es', ios: 'https://apps.apple.com/es/app/lipidwise/id6748886450',
    android: 'https://play.google.com/store/search?q=LipidWise&c=apps', shortcut: 'LipidWise', area: 'cv', scope: ['ap']
  }
];
// v2.4.0: tipos de herramienta (vista «Por tipo»). Una escala nueva puede llevar kind: 'conv' (conversor).
export const TYPES = [
  { id: 'scale', name: 'Escalas', ic: 'gauge' },
  { id: 'calc', name: 'Calculadoras', ic: 'calculator' },
  { id: 'conv', name: 'Conversores', ic: 'arrow-left-right' },
  { id: 'app', name: 'Apps y webs externas', ic: 'smartphone' }
];
export const typeOf = (sc) => sc.kind || (sc.calc || sc.tool ? 'calc' : 'scale');
export function searchTools(words) {
  const ws = words.map(normTxt).filter(Boolean);
  return TOOLS.filter((x) => ws.every((w) => normTxt(`${x.name} ${x.desc} ${x.aka}`).includes(w)));
}

export const SCALES = [
  // ---------------------------------------------------------------- Glasgow
  {
    id: 'glasgow', updated: 'Teasdale 2014', name: 'Glasgow', full: 'Escala de coma de Glasgow (GCS)', aka: ['gcs', 'coma', 'conciencia', 'tce', 'traumatismo craneal'],
    areas: ['urg'], desc: 'Nivel de conciencia (3-15)', parts: 'abbr',
    items: [
      { id: 'edad', kind: 'choice', label: 'Edad', noScore: true, def: 0, opts: [opt(0, '2 años o más'), opt(0, 'Menor de 2 años (pediátrico)')] },
      { id: 'o', kind: 'choice', label: 'Apertura ocular', abbr: 'O', opts: [opt(4, 'Espontánea'), opt(3, 'Al sonido / a la orden'), opt(2, 'A la presión / al dolor'), opt(1, 'Ninguna')] },
      { id: 'vp', kind: 'choice', label: 'Respuesta verbal (< 2 años)', abbr: 'V', show: (s) => s.edad === 1, opts: [opt(5, 'Balbucea, sonríe, sigue sonidos y objetos'), opt(4, 'Llanto irritable, consolable'), opt(3, 'Llanto o gritos al dolor'), opt(2, 'Quejido al dolor'), opt(1, 'Ninguna')] },
      { id: 'v', kind: 'choice', label: 'Respuesta verbal', abbr: 'V', show: (s) => s.edad !== 1, opts: [opt(5, 'Orientada'), opt(4, 'Confusa'), opt(3, 'Palabras inapropiadas'), opt(2, 'Sonidos incomprensibles'), opt(1, 'Ninguna')] },
      { id: 'mp', kind: 'choice', label: 'Respuesta motora (< 2 años)', abbr: 'M', show: (s) => s.edad === 1, opts: [opt(6, 'Movimientos espontáneos con intención'), opt(5, 'Retirada al tocarle'), opt(4, 'Retirada al dolor'), opt(3, 'Flexión anormal (decorticación)'), opt(2, 'Extensión (descerebración)'), opt(1, 'Ninguna')] },
      { id: 'm', kind: 'choice', label: 'Respuesta motora', abbr: 'M', show: (s) => s.edad !== 1, opts: [opt(6, 'Obedece órdenes'), opt(5, 'Localiza el dolor'), opt(4, 'Retirada (flexión normal)'), opt(3, 'Flexión anormal (decorticación)'), opt(2, 'Extensión (descerebración)'), opt(1, 'Ninguna')] }
    ],
    bands: [
      { max: 8, level: 'bad', label: 'Grave (≤ 8)', text: 'TCE grave. Con ≤ 8 valora aislar la vía aérea.' },
      { max: 12, level: 'high', label: 'Moderado (9-12)', text: 'TCE moderado.' },
      { max: 14, level: 'warn', label: 'Leve (13-14)', text: 'TCE leve con alteración del nivel de conciencia.' },
      { max: 15, level: 'ok', label: 'Normal (15)', text: 'Conciencia normal (en un TCE: leve).' }
    ],
    notes: [
      'Puntúa la mejor respuesta. Anota siempre los tres componentes (O V M), no solo el total.',
      'Si un componente no se puede valorar (intubado, edema palpebral…), anótalo como «NV» y no lo sumes.',
      'En menores de 2 años elige «Menor de 2 años»: cambian la respuesta verbal y la motora (Glasgow pediátrico). Los cortes son los mismos.',
      'GCS-P: resta al total 1 punto si una pupila no reacciona y 2 si no reacciona ninguna (Brennan 2018).'
    ],
    copy: (c, r) => `${c.sel.edad === 1 ? 'Glasgow pediátrico' : 'Glasgow'}: ${c.scoreText} (${c.partsText}) — ${plain(r.label)}`,
    source: [
      { text: 'Teasdale G, Jennett B. Assessment of coma and impaired consciousness. A practical scale. Lancet. 1974;2(7872):81-4.', url: doi('10.1016/S0140-6736(74)91639-0') },
      { text: 'Teasdale G, et al. The Glasgow Coma Scale at 40 years: standing the test of time. Lancet Neurol. 2014;13(8):844-54.', url: doi('10.1016/S1474-4422(14)70120-6') },
      { text: 'James HE. Neurologic evaluation and support in the child with an acute brain insult. Pediatr Ann. 1986;15(1):16-22 (Glasgow pediátrico).', url: pm('James Neurologic evaluation and support in the child with an acute brain insult Pediatr Ann 1986') },
      { text: 'Brennan PM, Murray GD, Teasdale GM. Simplifying the use of prognostic information in traumatic brain injury. Part 1: the GCS-Pupils score. J Neurosurg. 2018;128(6):1612-20.', url: doi('10.3171/2017.12.JNS172780') }
    ]
  },

  // ---------------------------------------------------------------- qSOFA
  {
    id: 'qsofa', updated: 'Sepsis-3 2016 · Surviving Sepsis 2021', name: 'qSOFA', full: 'quick SOFA (Sepsis-3)', aka: ['sepsis', 'sofa', 'infeccion'], areas: ['urg', 'ap'],
    desc: 'Riesgo de mala evolución en sospecha de infección',
    items: [
      chk('fr', 'Frecuencia respiratoria ≥ 22 rpm', 'FR ≥ 22'),
      chk('mental', 'Alteración del nivel de conciencia (Glasgow < 15)', 'alteración mental'),
      chk('pas', 'Presión arterial sistólica ≤ 100 mmHg', 'PAS ≤ 100')
    ],
    bands: [
      { max: 1, level: 'ok', label: 'qSOFA negativo (< 2)', text: 'No descarta sepsis: si la sospechas, reevalúa y valora el SOFA completo.' },
      { max: 3, level: 'bad', label: 'qSOFA positivo (≥ 2)', text: 'Alto riesgo de mala evolución (mortalidad hospitalaria ≈ 3-14 veces mayor). Busca disfunción orgánica (SOFA) y trata como sepsis.' }
    ],
    notes: [
      'Solo en adultos con sospecha de infección, fuera de la UCI.',
      'No la uses sola para el cribado de sepsis: la Surviving Sepsis Campaign 2021 lo desaconseja porque se le escapan muchos casos (baja sensibilidad). Para cribar y vigilar, mejor NEWS2.',
      'Un qSOFA negativo no descarta sepsis.'
    ],
    links: ['news2'],
    source: [
      { text: 'Seymour CW, et al. Assessment of clinical criteria for sepsis: for the Third International Consensus Definitions for Sepsis and Septic Shock (Sepsis-3). JAMA. 2016;315(8):762-74.', url: doi('10.1001/jama.2016.0288') },
      { text: 'Singer M, et al. The Third International Consensus Definitions for Sepsis and Septic Shock (Sepsis-3). JAMA. 2016;315(8):801-10.', url: doi('10.1001/jama.2016.0287') },
      { text: 'Evans L, et al. Surviving Sepsis Campaign: international guidelines for management of sepsis and septic shock 2021. Crit Care Med. 2021;49(11):e1063-143.', url: doi('10.1097/CCM.0000000000005337') }
    ]
  },

  // ---------------------------------------------------------------- CURB-65
  {
    id: 'curb65', updated: 'Lim 2003 · BTS 2009', name: 'CURB-65', full: 'CURB-65 (gravedad de la neumonía)', aka: ['crb65', 'crb-65', 'neumonia', 'nac', 'curb'], areas: ['urg', 'ap'],
    desc: 'Gravedad de la neumonía adquirida en la comunidad',
    items: [
      chk('c', 'Confusión (desorientación nueva en persona, lugar o tiempo)', 'confusión'),
      chk('u', 'Urea > 42 mg/dl (> 7 mmol/l; BUN > 19 mg/dl)', 'urea'),
      chk('r', 'Frecuencia respiratoria ≥ 30 rpm', 'FR ≥ 30'),
      chk('b', 'PAS < 90 mmHg o PAD ≤ 60 mmHg', 'hipotensión'),
      chk('e', 'Edad ≥ 65 años', 'edad ≥ 65')
    ],
    bands: [
      { max: 1, level: 'ok', label: 'Riesgo bajo', text: 'Mortalidad a 30 días ≈ 1,5 %. Tratamiento ambulatorio si no hay otros motivos de ingreso.' },
      { max: 2, level: 'warn', label: 'Riesgo intermedio', text: 'Mortalidad ≈ 9 %. Valora ingreso hospitalario (o ingreso corto / hospitalización a domicilio vigilada).' },
      { max: 5, level: 'bad', label: 'Riesgo alto', text: 'Mortalidad ≈ 22 %. Ingreso; con 4-5 puntos valora UCI.' }
    ],
    extra: (c) => {
      const crb = c.score - (c.pts.u || 0);
      const t = crb === 0 ? 'riesgo bajo: tratamiento domiciliario' : crb <= 2 ? 'riesgo intermedio: valora derivar al hospital' : 'riesgo alto: ingreso urgente';
      return [`CRB-65 (sin urea, para AP): ${crb} — ${t}.`];
    },
    notes: ['Es una ayuda: valora también la saturación, la comorbilidad, la situación social y la tolerancia oral.', 'En AP usa el CRB-65 (no necesita la urea): aparece debajo del resultado.', 'Las guías americanas (ATS/IDSA 2019) prefieren el PSI/PORT para decidir el ingreso.'],
    source: [
      { text: 'Lim WS, et al. Defining community acquired pneumonia severity on presentation to hospital: an international derivation and validation study. Thorax. 2003;58(5):377-82.', url: doi('10.1136/thorax.58.5.377') },
      { text: 'Lim WS, et al. BTS guidelines for the management of community acquired pneumonia in adults: update 2009. Thorax. 2009;64 Suppl 3:iii1-55 (CRB-65).', url: doi('10.1136/thx.2009.121434') }
    ]
  },

  // ---------------------------------------------------------------- Centor / McIsaac
  {
    id: 'centor', updated: 'McIsaac 1998 · consenso español 2020', name: 'Centor / McIsaac', full: 'Criterios de Centor modificados por McIsaac (faringoamigdalitis)', aka: ['mcisaac', 'faringitis', 'faringoamigdalitis', 'amigdalitis', 'estreptococo', 'strep'],
    areas: ['ap', 'urg', 'ped'], desc: 'Probabilidad de faringitis estreptocócica',
    items: [
      chk('t', 'Temperatura > 38 °C', 'fiebre'),
      chk('tos', 'Ausencia de tos', 'sin tos'),
      chk('ade', 'Adenopatías cervicales anteriores dolorosas o aumentadas', 'adenopatías'),
      chk('ex', 'Inflamación o exudado amigdalar', 'exudado'),
      { id: 'edad', kind: 'choice', label: 'Edad', opts: [opt(1, '3-14 años', null, 'edad 3-14'), opt(0, '15-44 años'), opt(-1, '≥ 45 años', null, 'edad ≥ 45')] }
    ],
    bands: [
      { max: 1, level: 'ok', label: 'Riesgo bajo', text: 'Probabilidad de estreptococo ≈ 1-10 %. Ni test rápido ni antibiótico.' },
      { max: 3, level: 'warn', label: 'Riesgo intermedio', text: 'Probabilidad ≈ 17-35 %. Test rápido de estreptococo (TDR): antibiótico solo si es positivo.' },
      { max: 5, level: 'high', label: 'Riesgo alto', text: 'Probabilidad ≈ 51 %. TDR y antibiótico si es positivo (sin TDR disponible, valora tratamiento empírico).' }
    ],
    extra: (c) => [`Centor (sin la edad): ${c.score - (c.pts.edad || 0)} de 4.`],
    notes: [
      'La puntuación de McIsaac incluye la edad (de −1 a 5). No se aplica en menores de 3 años (la faringitis estreptocócica es rara).',
      'En niños la puntuación orienta poco: el consenso pediátrico español aconseja el test rápido (TDR) si la clínica es compatible, y antibiótico solo si es positivo.',
      'Alternativa: FeverPAIN (NICE NG84).'
    ],
    source: [
      { text: 'Centor RM, et al. The diagnosis of strep throat in adults in the emergency room. Med Decis Making. 1981;1(3):239-46.', url: doi('10.1177/0272989X8100100304') },
      { text: 'McIsaac WJ, White D, Tannenbaum D, Low DE. A clinical score to reduce unnecessary antibiotic use in patients with sore throat. CMAJ. 1998;158(1):75-83.', url: pm('McIsaac clinical score to reduce unnecessary antibiotic use sore throat CMAJ 1998') },
      { text: 'Cots JM, et al. Recomendaciones para el manejo de la faringoamigdalitis aguda del adulto. Aten Primaria. 2015;47(8):532-43.', url: pm('Cots Recomendaciones manejo faringoamigdalitis aguda adulto Aten Primaria 2015') },
      { text: 'Piñeiro Pérez R, et al. Actualización del documento de consenso sobre el diagnóstico y tratamiento de la faringoamigdalitis aguda. An Pediatr (Barc). 2020;93(3):206.e1-8.', url: pm('Piñeiro Pérez actualización documento de consenso faringoamigdalitis aguda An Pediatr 2020') }
    ]
  },

  // ---------------------------------------------------------------- Wells TVP
  {
    id: 'wells-tvp', updated: 'Wells 2003 · NICE NG158 2023', name: 'Wells TVP', full: 'Escala de Wells para trombosis venosa profunda', aka: ['tvp', 'trombosis', 'tromboembolismo', 'dvt', 'wells'], areas: ['urg', 'ap', 'cv'],
    desc: 'Probabilidad clínica de TVP',
    items: [
      chk('cancer', 'Cáncer activo (tratamiento en los últimos 6 meses o paliativo)', 'cáncer'),
      chk('paresia', 'Parálisis, paresia o inmovilización con yeso de la pierna', 'inmovilización de la pierna'),
      chk('cama', 'Encamamiento ≥ 3 días o cirugía mayor en las últimas 12 semanas', 'encamamiento/cirugía'),
      chk('dolor', 'Dolor a la palpación en el trayecto del sistema venoso profundo', 'dolor en trayecto venoso'),
      chk('pierna', 'Tumefacción de toda la pierna', 'tumefacción de toda la pierna'),
      chk('pant', 'Perímetro de la pantorrilla > 3 cm respecto a la otra (10 cm bajo la tuberosidad tibial)', 'pantorrilla > 3 cm'),
      chk('fovea', 'Edema con fóvea en la pierna sintomática', 'edema con fóvea'),
      chk('venas', 'Venas superficiales colaterales (no varicosas)', 'venas colaterales'),
      chk('previa', 'TVP previa documentada', 'TVP previa'),
      chk('alt', 'Diagnóstico alternativo igual o más probable que la TVP', 'diagnóstico alternativo', -2)
    ],
    bands: [
      { max: 1, level: 'ok', label: 'TVP improbable (< 2)', text: 'Pide D-dímero: si es negativo, se descarta la TVP; si es positivo, ecografía.' },
      { max: 9, level: 'bad', label: 'TVP probable (≥ 2)', text: 'Ecografía venosa (si es negativa, D-dímero o repetir la ecografía en 1 semana).' }
    ],
    source: [
      { text: 'Wells PS, et al. Evaluation of D-dimer in the diagnosis of suspected deep-vein thrombosis. N Engl J Med. 2003;349(13):1227-35.', url: doi('10.1056/NEJMoa023153') },
      { text: 'NICE. Venous thromboembolic diseases: diagnosis, management and thrombophilia testing (NG158). 2020, actualizada 2023.', url: 'https://www.nice.org.uk/guidance/ng158' }
    ],
    notes: ['D-dímero ajustado por edad: en mayores de 50 años, el corte es edad × 10 µg/l (FEU).', 'Con TVP probable y ecografía no disponible en 4 h, valora anticoagular mientras.']
  },

  // ---------------------------------------------------------------- Wells TEP
  {
    id: 'wells-tep', updated: 'ESC 2019', name: 'Wells TEP', full: 'Escala de Wells para tromboembolismo pulmonar', aka: ['tep', 'embolia', 'tromboembolismo pulmonar', 'pe', 'wells'], areas: ['urg', 'cv'],
    desc: 'Probabilidad clínica de TEP',
    items: [
      chk('tvp', 'Signos clínicos de TVP (tumefacción y dolor a la palpación venosa)', 'signos de TVP', 3),
      chk('alt', 'El TEP es el diagnóstico más probable', 'TEP el más probable', 3),
      chk('fc', 'Frecuencia cardiaca > 100 lpm', 'FC > 100', 1.5),
      chk('inmov', 'Inmovilización ≥ 3 días o cirugía en las 4 semanas previas', 'inmovilización/cirugía', 1.5),
      chk('previo', 'TVP o TEP previos', 'TVP/TEP previos', 1.5),
      chk('hemo', 'Hemoptisis', 'hemoptisis'),
      chk('cancer', 'Cáncer (tratamiento en los últimos 6 meses o paliativo)', 'cáncer')
    ],
    bands: [
      { max: 1.5, level: 'ok', label: 'Probabilidad baja (< 2)', text: 'Aplica la regla PERC; si no se cumple, D-dímero.' },
      { max: 6, level: 'warn', label: 'Probabilidad moderada (2-6)', text: 'D-dímero (de alta sensibilidad); si es positivo, angio-TC.' },
      { max: 12.5, level: 'bad', label: 'Probabilidad alta (> 6)', text: 'Angio-TC directamente (sin D-dímero). Valora anticoagular mientras.' }
    ],
    extra: (c) => [c.score > 4 ? 'En dos niveles: TEP probable (> 4) → angio-TC.' : 'En dos niveles: TEP improbable (≤ 4) → D-dímero; si es negativo, se descarta.'],
    notes: ['D-dímero ajustado por edad (> 50 años: edad × 10 µg/l) o el algoritmo YEARS: la guía ESC 2019 admite los dos para evitar angio-TC.', 'En embarazadas, usa el algoritmo YEARS adaptado (ESC 2019).'],
    links: ['perc', 'pesi', 'spesi'],
    source: [
      { text: 'Wells PS, et al. Derivation of a simple clinical model to categorize patients probability of pulmonary embolism: increasing the models utility with the SimpliRED D-dimer. Thromb Haemost. 2000;83(3):416-20.', url: pm('Wells Derivation of a simple clinical model to categorize patients probability of pulmonary embolism SimpliRED 2000') },
      { text: 'van Belle A, et al. Effectiveness of managing suspected pulmonary embolism using an algorithm combining clinical probability, D-dimer testing, and computed tomography. JAMA. 2006;295(2):172-9 (dos niveles, > 4).', url: doi('10.1001/jama.295.2.172') },
      { text: 'Konstantinides SV, et al. 2019 ESC Guidelines for the diagnosis and management of acute pulmonary embolism. Eur Heart J. 2020;41(4):543-603.', url: doi('10.1093/eurheartj/ehz405') }
    ]
  },

  // ---------------------------------------------------------------- PERC
  {
    id: 'perc', updated: 'PROPER (JAMA 2018)', name: 'PERC', full: 'Regla PERC (Pulmonary Embolism Rule-out Criteria)', aka: ['tep', 'embolia', 'descartar tep', 'dimero'], areas: ['urg', 'cv'],
    desc: 'Descartar TEP sin D-dímero (probabilidad baja)', unit: 'criterios',
    items: [
      chk('edad', 'Edad ≥ 50 años', 'edad ≥ 50'),
      chk('fc', 'Frecuencia cardiaca ≥ 100 lpm', 'FC ≥ 100'),
      chk('sat', 'SatO₂ < 95 % (aire ambiente)', 'SatO₂ < 95 %'),
      chk('pierna', 'Tumefacción unilateral de la pierna', 'tumefacción unilateral'),
      chk('hemo', 'Hemoptisis', 'hemoptisis'),
      chk('cx', 'Cirugía o traumatismo en las 4 semanas previas (con anestesia general u hospitalización)', 'cirugía/trauma reciente'),
      chk('previo', 'TVP o TEP previos', 'TVP/TEP previos'),
      chk('horm', 'Tratamiento hormonal (anticonceptivos, THS o estrógenos)', 'estrógenos')
    ],
    bands: [
      { max: 0, level: 'ok', label: 'PERC negativo', text: 'Con probabilidad clínica baja (< 15 %), se descarta el TEP sin D-dímero.' },
      { max: 8, level: 'warn', label: 'PERC positivo', text: 'No se puede descartar con la regla: pide D-dímero.' }
    ],
    notes: ['Úsala solo si tu impresión clínica es de probabilidad baja (< 15 %, o Wells < 2). Si no, no sirve.'],
    source: [
      { text: 'Kline JA, et al. Clinical criteria to prevent unnecessary diagnostic testing in emergency department patients with suspected pulmonary embolism. J Thromb Haemost. 2004;2(8):1247-55.', url: doi('10.1111/j.1538-7836.2004.00790.x') },
      { text: 'Freund Y, et al. Effect of the Pulmonary Embolism Rule-Out Criteria on subsequent thromboembolic events among low-risk emergency department patients: the PROPER randomized clinical trial. JAMA. 2018;319(6):559-66.', url: doi('10.1001/jama.2017.21904') }
    ]
  },

  // ---------------------------------------------------------------- CHA2DS2-VASc
  {
    id: 'cha2ds2vasc', updated: 'ESC 2024', name: 'CHA₂DS₂-VA', full: 'CHA₂DS₂-VA (riesgo de ictus en fibrilación auricular, ESC 2024)',
    aka: ['cha2ds2-vasc', 'cha2ds2vasc', 'chads', 'cha2ds2', 'chadsvasc', 'chads2', 'fibrilacion auricular', 'fa', 'anticoagulacion', 'anticoagular', 'ictus', 'flutter'],
    areas: ['ap', 'urg', 'cv'], desc: 'Riesgo de ictus en la FA: ¿anticoagular? (antes CHA₂DS₂-VASc)',
    items: [
      chk('ic', 'Insuficiencia cardiaca (cualquier FEVI) o disfunción ventricular izquierda', 'IC'),
      chk('hta', 'Hipertensión arterial (o tratamiento antihipertensivo)', 'HTA'),
      { id: 'edad', kind: 'choice', label: 'Edad', opts: [opt(0, '< 65 años'), opt(1, '65-74 años', null, 'edad 65-74'), opt(2, '≥ 75 años', null, 'edad ≥ 75')] },
      chk('dm', 'Diabetes mellitus', 'DM'),
      chk('ictus', 'Ictus, AIT o tromboembolismo arterial previo', 'ictus/AIT previo', 2),
      chk('vasc', 'Enfermedad vascular (IAM previo, arteriopatía periférica o placa aórtica)', 'enfermedad vascular')
    ],
    bands: [
      { max: 0, level: 'ok', label: 'Riesgo bajo (0)', text: 'No se recomienda anticoagular. Reevalúa el riesgo periódicamente.' },
      { max: 1, level: 'warn', label: 'Considerar anticoagulación (1)', text: 'Se debe considerar la anticoagulación oral (ESC 2024, clase IIa), decidiendo con el paciente.' },
      { max: 8, level: 'bad', label: 'Anticoagulación recomendada (≥ 2)', text: 'Se recomienda anticoagulación oral (ESC 2024, clase I), con ACOD de elección salvo contraindicación (prótesis mecánica o estenosis mitral moderada-grave: AVK).' }
    ],
    notes: [
      'La ESC 2024 sustituye el CHA₂DS₂-VASc por el CHA₂DS₂-VA: el sexo femenino ya no suma. Los cortes son iguales para hombres y mujeres.',
      'En miocardiopatía hipertrófica o amiloidosis cardiaca con FA se anticoagula sea cual sea la puntuación.',
      'El riesgo de sangrado (HAS-BLED) no es motivo para no anticoagular: sirve para corregir los factores modificables.'
    ],
    links: ['hasbled'],
    source: [
      { text: 'Van Gelder IC, et al. 2024 ESC Guidelines for the management of atrial fibrillation. Eur Heart J. 2024;45(36):3314-414.', url: doi('10.1093/eurheartj/ehae176') },
      { text: 'Lip GY, et al. Refining clinical risk stratification for predicting stroke and thromboembolism in atrial fibrillation using a novel risk factor-based approach: the Euro Heart Survey on atrial fibrillation. Chest. 2010;137(2):263-72 (CHA₂DS₂-VASc original).', url: doi('10.1378/chest.09-1584') }
    ]
  },

  // ---------------------------------------------------------------- HAS-BLED
  {
    id: 'hasbled', updated: 'ESC 2024', name: 'HAS-BLED', full: 'HAS-BLED (riesgo de sangrado con anticoagulación)', aka: ['sangrado', 'hemorragia', 'anticoagulacion', 'fibrilacion auricular', 'fa'], areas: ['ap', 'urg', 'cv'],
    desc: 'Riesgo de hemorragia mayor a 1 año en la FA',
    items: [
      chk('h', 'Hipertensión no controlada (PAS > 160 mmHg)', 'HTA no controlada'),
      chk('renal', 'Función renal alterada (diálisis, trasplante o creatinina ≥ 2,26 mg/dl)', 'función renal'),
      chk('hep', 'Función hepática alterada (cirrosis, o bilirrubina > 2× y GOT/GPT/FA > 3× el normal)', 'función hepática'),
      chk('s', 'Ictus previo', 'ictus previo'),
      chk('b', 'Sangrado previo o predisposición (p. ej., anemia)', 'sangrado previo'),
      chk('l', 'INR lábil (tiempo en rango < 60 %)', 'INR lábil'),
      chk('e', 'Edad > 65 años', 'edad > 65'),
      chk('d', 'Fármacos que aumentan el sangrado (antiagregantes, AINE)', 'antiagregantes/AINE'),
      chk('alc', 'Alcohol (≥ 8 bebidas a la semana)', 'alcohol')
    ],
    bands: [
      { max: 2, level: 'ok', label: 'Riesgo bajo-moderado (0-2)', text: 'Corrige los factores de sangrado modificables (HTA, AINE o antiagregantes innecesarios, alcohol, INR lábil).' },
      { max: 9, level: 'high', label: 'Riesgo alto (≥ 3)', text: 'Corrige los factores modificables y haz un seguimiento más estrecho. Una puntuación alta NO es motivo para no anticoagular.' }
    ],
    notes: [
      'ESC 2024: lo que se recomienda es identificar y corregir los factores de sangrado modificables (clase I).',
      'Las escalas de riesgo de sangrado no deben usarse para decidir si se empieza o se retira la anticoagulación (clase III): el beneficio de anticoagular suele ser mayor.'
    ],
    links: ['cha2ds2vasc'],
    source: [
      { text: 'Pisters R, et al. A novel user-friendly score (HAS-BLED) to assess 1-year risk of major bleeding in patients with atrial fibrillation: the Euro Heart Survey. Chest. 2010;138(5):1093-100.', url: doi('10.1378/chest.10-0134') },
      { text: 'Van Gelder IC, et al. 2024 ESC Guidelines for the management of atrial fibrillation. Eur Heart J. 2024;45(36):3314-414.', url: doi('10.1093/eurheartj/ehae176') }
    ]
  },

  // ---------------------------------------------------------------- NIHSS
  {
    id: 'nihss', updated: 'NINDS · ESO 2021', name: 'NIHSS', full: 'NIH Stroke Scale (gravedad del ictus)', aka: ['ictus', 'stroke', 'avc', 'acv', 'codigo ictus', 'nih'], areas: ['urg'],
    desc: 'Gravedad del déficit neurológico en el ictus (0-42)', fillZero: true,
    items: [
      { id: '1a', kind: 'choice', label: '1a. Nivel de conciencia', abbr: '1a', opts: [opt(0, 'Alerta'), opt(1, 'Somnoliento (responde a estímulos leves)'), opt(2, 'Estuporoso (necesita estímulos repetidos o dolorosos)'), opt(3, 'Coma (solo respuestas reflejas o ninguna)')] },
      { id: '1b', kind: 'choice', label: '1b. Preguntas (mes y edad)', abbr: '1b', opts: [opt(0, 'Ambas correctas'), opt(1, 'Una correcta'), opt(2, 'Ninguna correcta')] },
      { id: '1c', kind: 'choice', label: '1c. Órdenes (abrir y cerrar los ojos, apretar la mano)', abbr: '1c', opts: [opt(0, 'Ambas correctas'), opt(1, 'Una correcta'), opt(2, 'Ninguna correcta')] },
      { id: '2', kind: 'choice', label: '2. Mirada conjugada', abbr: '2', opts: [opt(0, 'Normal'), opt(1, 'Parálisis parcial'), opt(2, 'Desviación forzada')] },
      { id: '3', kind: 'choice', label: '3. Campos visuales', abbr: '3', opts: [opt(0, 'Normal'), opt(1, 'Hemianopsia parcial'), opt(2, 'Hemianopsia completa'), opt(3, 'Hemianopsia bilateral (ceguera cortical)')] },
      { id: '4', kind: 'choice', label: '4. Paresia facial', abbr: '4', opts: [opt(0, 'Normal'), opt(1, 'Leve (asimetría al sonreír)'), opt(2, 'Parcial (parte inferior de la cara)'), opt(3, 'Completa (superior e inferior)')] },
      { id: '5a', kind: 'choice', label: '5a. Brazo izquierdo (10 s)', abbr: '5a', opts: [opt(0, 'No claudica'), opt(1, 'Claudica (cae antes de 10 s, sin tocar la cama)'), opt(2, 'Algún esfuerzo contra la gravedad'), opt(3, 'Sin esfuerzo contra la gravedad'), opt(4, 'Ningún movimiento')] },
      { id: '5b', kind: 'choice', label: '5b. Brazo derecho (10 s)', abbr: '5b', opts: [opt(0, 'No claudica'), opt(1, 'Claudica (cae antes de 10 s, sin tocar la cama)'), opt(2, 'Algún esfuerzo contra la gravedad'), opt(3, 'Sin esfuerzo contra la gravedad'), opt(4, 'Ningún movimiento')] },
      { id: '6a', kind: 'choice', label: '6a. Pierna izquierda (5 s)', abbr: '6a', opts: [opt(0, 'No claudica'), opt(1, 'Claudica (cae antes de 5 s, sin tocar la cama)'), opt(2, 'Algún esfuerzo contra la gravedad'), opt(3, 'Sin esfuerzo contra la gravedad'), opt(4, 'Ningún movimiento')] },
      { id: '6b', kind: 'choice', label: '6b. Pierna derecha (5 s)', abbr: '6b', opts: [opt(0, 'No claudica'), opt(1, 'Claudica (cae antes de 5 s, sin tocar la cama)'), opt(2, 'Algún esfuerzo contra la gravedad'), opt(3, 'Sin esfuerzo contra la gravedad'), opt(4, 'Ningún movimiento')] },
      { id: '7', kind: 'choice', label: '7. Ataxia de miembros', abbr: '7', opts: [opt(0, 'Ausente'), opt(1, 'En un miembro'), opt(2, 'En dos miembros')] },
      { id: '8', kind: 'choice', label: '8. Sensibilidad', abbr: '8', opts: [opt(0, 'Normal'), opt(1, 'Hipoestesia leve-moderada'), opt(2, 'Hipoestesia grave o anestesia')] },
      { id: '9', kind: 'choice', label: '9. Lenguaje', abbr: '9', opts: [opt(0, 'Normal'), opt(1, 'Afasia leve-moderada'), opt(2, 'Afasia grave'), opt(3, 'Mutismo o afasia global')] },
      { id: '10', kind: 'choice', label: '10. Disartria', abbr: '10', opts: [opt(0, 'Normal'), opt(1, 'Leve-moderada'), opt(2, 'Grave o anartria')] },
      { id: '11', kind: 'choice', label: '11. Extinción e inatención (negligencia)', abbr: '11', opts: [opt(0, 'Normal'), opt(1, 'En una modalidad'), opt(2, 'En más de una modalidad o hemi-inatención grave')] }
    ],
    bands: [
      { max: 0, level: 'ok', label: 'Sin déficit', text: 'Sin déficit medible con la escala.' },
      { max: 4, level: 'warn', label: 'Ictus leve (1-4)', text: 'Déficit leve. Valora igualmente el código ictus si es incapacitante.' },
      { max: 15, level: 'high', label: 'Ictus moderado (5-15)', text: 'Déficit moderado.' },
      { max: 20, level: 'bad', label: 'Moderado-grave (16-20)', text: 'Déficit moderado-grave.' },
      { max: 42, level: 'bad', label: 'Ictus grave (21-42)', text: 'Déficit grave.' }
    ],
    notes: [
      'Puntúa lo que ves, no lo que crees que tiene. No vuelvas atrás para cambiar respuestas.',
      'Miembro amputado o con fusión articular: «no valorable» (puntúa 0 y anótalo).',
      'Las categorías de gravedad son orientativas (no hay un único corte oficial).',
      'Fuera del hospital (061), para sospechar una oclusión de gran vaso usa la escala RACE.'
    ],
    links: ['race', 'rankin'],
    source: [
      { text: 'Brott T, et al. Measurements of acute cerebral infarction: a clinical examination scale. Stroke. 1989;20(7):864-70.', url: doi('10.1161/01.str.20.7.864') },
      { text: 'National Institute of Neurological Disorders and Stroke. NIH Stroke Scale.', url: 'https://www.stroke.nih.gov/documents/NIH_Stroke_Scale_508C.pdf' }
    ]
  },

  // ---------------------------------------------------------------- Ottawa tobillo y pie
  {
    id: 'ottawa-tobillo', updated: 'Stiell 1993 · Bachmann (BMJ 2003)', name: 'Ottawa tobillo y pie', full: 'Reglas de Ottawa para el tobillo y el pie', aka: ['ottawa', 'tobillo', 'esguince', 'pie', 'radiografia', 'rx', 'fractura'],
    areas: ['urg', 'ap'], desc: '¿Radiografía de tobillo o de pie?', noScore: true,
    items: [
      chk('mlat', 'Dolor a la palpación en el borde posterior o la punta del maléolo lateral (6 cm distales)', 'maléolo lateral', 1, { head: 'Tobillo (con dolor en la zona maleolar)' }),
      chk('mmed', 'Dolor a la palpación en el borde posterior o la punta del maléolo medial (6 cm distales)', 'maléolo medial'),
      chk('m5', 'Dolor a la palpación en la base del 5.º metatarsiano', 'base del 5.º MT', 1, { head: 'Pie (con dolor en el mediopié)' }),
      chk('nav', 'Dolor a la palpación en el escafoides (navicular)', 'escafoides'),
      chk('carga', 'Incapacidad para cargar peso (4 pasos) justo tras la lesión y en la consulta', 'no carga', 1, { head: 'Tobillo y pie' })
    ],
    interpret: (c) => {
      const tob = !!(c.sel.mlat || c.sel.mmed || c.sel.carga);
      const pie = !!(c.sel.m5 || c.sel.nav || c.sel.carga);
      const label = tob && pie ? 'Rx de tobillo y de pie' : tob ? 'Rx de tobillo' : pie ? 'Rx de pie' : 'No precisa radiografía';
      return {
        level: tob || pie ? 'warn' : 'ok', label,
        text: tob || pie ? 'Cumple criterios de Ottawa: pide la radiografía indicada.' : 'Ningún criterio: la radiografía no está indicada (sensibilidad ≈ 98-100 % para fractura).'
      };
    },
    copy: (c, r) => `Ottawa tobillo y pie: ${c.positives.length ? `${r.label} indicada` : 'sin criterios, no precisa radiografía'}${c.positives.length ? ` (${c.positives.join(', ')})` : ''}`,
    notes: ['Validadas en adultos; también se usan en niños > 5-6 años. No aplicar con intoxicación, lesiones que distraen, alteración de la sensibilidad o embarazo.'],
    source: [
      { text: 'Stiell IG, et al. A study to develop clinical decision rules for the use of radiography in acute ankle injuries. Ann Emerg Med. 1992;21(4):384-90.', url: doi('10.1016/s0196-0644(05)82656-3') },
      { text: 'Stiell IG, et al. Decision rules for the use of radiography in acute ankle injuries. Refinement and prospective validation. JAMA. 1993;269(9):1127-32.', url: doi('10.1001/jama.1993.03500090063034') }
    ]
  },

  // ---------------------------------------------------------------- Ottawa rodilla
  {
    id: 'ottawa-rodilla', updated: 'Stiell 1996', name: 'Ottawa rodilla', full: 'Regla de Ottawa para la rodilla', aka: ['ottawa', 'rodilla', 'radiografia', 'rx', 'fractura'], areas: ['urg', 'ap'],
    desc: '¿Radiografía de rodilla tras un traumatismo?', noScore: true,
    items: [
      chk('edad', 'Edad ≥ 55 años', 'edad ≥ 55'),
      chk('rotula', 'Dolor aislado a la palpación de la rótula (sin otro dolor óseo en la rodilla)', 'dolor en rótula'),
      chk('perone', 'Dolor a la palpación de la cabeza del peroné', 'cabeza del peroné'),
      chk('flex', 'Incapacidad para flexionar la rodilla a 90°', 'no flexiona 90°'),
      chk('carga', 'Incapacidad para cargar peso (4 pasos) justo tras la lesión y en la consulta', 'no carga')
    ],
    interpret: (c) => (c.positives.length
      ? { level: 'warn', label: 'Rx de rodilla', text: 'Cumple algún criterio de Ottawa: pide radiografía de rodilla.' }
      : { level: 'ok', label: 'No precisa radiografía', text: 'Ningún criterio: la radiografía no está indicada.' }),
    copy: (c) => `Ottawa rodilla: ${c.positives.length ? `Rx indicada (${c.positives.join(', ')})` : 'sin criterios, no precisa radiografía'}`,
    notes: ['Validada en adultos (≥ 18 años) con traumatismo agudo de rodilla.'],
    source: [
      { text: 'Stiell IG, et al. Prospective validation of a decision rule for the use of radiography in acute knee injuries. JAMA. 1996;275(8):611-5.', url: doi('10.1001/jama.1996.03530320035031') }
    ]
  },

  // ---------------------------------------------------------------- Westley
  {
    id: 'westley', updated: 'Bjornson 2013 · SEUP', name: 'Westley', full: 'Escala de Westley (laringitis aguda / crup)', aka: ['laringitis', 'crup', 'croup', 'estridor'], areas: ['ped', 'urg'],
    desc: 'Gravedad de la laringitis (0-17)',
    items: [
      { id: 'estridor', kind: 'choice', label: 'Estridor', s: 'estridor', opts: [opt(0, 'No'), opt(1, 'Con agitación'), opt(2, 'En reposo')] },
      { id: 'tiraje', kind: 'choice', label: 'Tiraje', s: 'tiraje', opts: [opt(0, 'No'), opt(1, 'Leve'), opt(2, 'Moderado'), opt(3, 'Grave')] },
      { id: 'aire', kind: 'choice', label: 'Entrada de aire', s: 'entrada de aire', opts: [opt(0, 'Normal'), opt(1, 'Disminuida'), opt(2, 'Muy disminuida')] },
      { id: 'cianosis', kind: 'choice', label: 'Cianosis', s: 'cianosis', opts: [opt(0, 'No'), opt(4, 'Con agitación'), opt(5, 'En reposo')] },
      { id: 'conc', kind: 'choice', label: 'Nivel de conciencia', s: 'conciencia', opts: [opt(0, 'Normal'), opt(5, 'Desorientado')] }
    ],
    bands: [
      { max: 2, level: 'ok', label: 'Leve (≤ 2)', text: 'Dexametasona oral 0,15-0,6 mg/kg (dosis única). Alta con pautas.' },
      { max: 5, level: 'warn', label: 'Moderada (3-5)', text: 'Dexametasona; observa la evolución. Adrenalina nebulizada si estridor en reposo o tiraje que no mejora.' },
      { max: 11, level: 'bad', label: 'Grave (6-11)', text: 'Adrenalina nebulizada + dexametasona. Observación ≥ 2-4 h tras la adrenalina; valora ingreso.' },
      { max: 17, level: 'bad', label: 'Fallo respiratorio inminente (≥ 12)', text: 'Adrenalina nebulizada, oxígeno y aviso a UCI pediátrica.' }
    ],
    notes: ['Algunos protocolos españoles usan otros cortes (leve ≤ 2, moderada 3-7, grave ≥ 8). Aquí, los de Bjornson y Johnson (CMAJ 2013).'],
    source: [
      { text: 'Westley CR, Cotton EK, Brooks JG. Nebulized racemic epinephrine by IPPB for the treatment of croup: a double-blind study. Am J Dis Child. 1978;132(5):484-7.', url: pm('Westley Nebulized racemic epinephrine by IPPB for the treatment of croup 1978') },
      { text: 'Bjornson CL, Johnson DW. Croup in children. CMAJ. 2013;185(15):1317-23.', url: doi('10.1503/cmaj.121645') }
    ]
  },

  // ---------------------------------------------------------------- Wood-Downes-Ferrés
  {
    id: 'wood-downes', updated: 'Protocolo AEP 2017', name: 'Wood-Downes', full: 'Escala de Wood-Downes modificada por Ferrés (bronquiolitis)', aka: ['bronquiolitis', 'ferres', 'wood downes', 'sibilancias', 'lactante'],
    areas: ['ped', 'urg'], desc: 'Gravedad de la bronquiolitis (0-14)',
    items: [
      { id: 'sib', kind: 'choice', label: 'Sibilancias', s: 'sibilancias', opts: [opt(0, 'No'), opt(1, 'Final de la espiración'), opt(2, 'Toda la espiración'), opt(3, 'Inspiración y espiración')] },
      { id: 'tiraje', kind: 'choice', label: 'Tiraje', s: 'tiraje', opts: [opt(0, 'No'), opt(1, 'Subcostal e intercostal inferior'), opt(2, 'Además supraclavicular y aleteo nasal'), opt(3, 'Además intercostal superior y supraesternal')] },
      { id: 'fr', kind: 'choice', label: 'Frecuencia respiratoria', s: 'FR', opts: [opt(0, '< 30 rpm'), opt(1, '31-45 rpm'), opt(2, '46-60 rpm'), opt(3, '> 60 rpm')] },
      { id: 'fc', kind: 'choice', label: 'Frecuencia cardiaca', s: 'FC', opts: [opt(0, '< 120 lpm'), opt(1, '> 120 lpm')] },
      { id: 'vent', kind: 'choice', label: 'Ventilación (entrada de aire)', s: 'ventilación', opts: [opt(0, 'Buena, simétrica'), opt(1, 'Regular, simétrica'), opt(2, 'Muy disminuida'), opt(3, 'Tórax silente (sin sibilancias)')] },
      { id: 'cian', kind: 'choice', label: 'Cianosis', s: 'cianosis', opts: [opt(0, 'No'), opt(1, 'Sí')] }
    ],
    bands: [
      { max: 3, level: 'ok', label: 'Leve (≤ 3)', text: 'Bronquiolitis leve: manejo domiciliario si come bien y no hay factores de riesgo.' },
      { max: 7, level: 'warn', label: 'Moderada (4-7)', text: 'Bronquiolitis moderada: observación; valora ingreso según saturación, alimentación y factores de riesgo.' },
      { max: 14, level: 'bad', label: 'Grave (8-14)', text: 'Bronquiolitis grave: ingreso; valora UCI pediátrica.' }
    ],
    notes: ['Valora la saturación, la alimentación, la edad (< 6-12 semanas) y los factores de riesgo además de la puntuación. Aspira las secreciones antes de puntuar.'],
    source: [
      { text: 'Wood DW, Downes JJ, Lecks HI. A clinical scoring system for the diagnosis of respiratory failure. Preliminary report on childhood status asthmaticus. Am J Dis Child. 1972;123(3):227-8.', url: pm('Wood Downes Lecks clinical scoring system diagnosis respiratory failure status asthmaticus 1972') },
      { text: 'García García ML, Korta Murua J, Callejón Callejón A. Bronquiolitis aguda viral. Protoc diagn ter pediatr. 2017;1:85-102 (modificación de Ferrés).', url: 'https://www.aeped.es/documentos/protocolos-neumologia' }
    ]
  },

  // ---------------------------------------------------------------- Apgar
  {
    id: 'apgar', updated: 'AAP/ACOG 2015', name: 'Apgar', full: 'Test de Apgar (recién nacido)', aka: ['recien nacido', 'neonato', 'rn', 'parto'], areas: ['ped', 'urg'],
    desc: 'Adaptación del recién nacido (1, 5 y 10 min)', parts: 'abbr',
    items: [
      { id: 'min', kind: 'choice', label: 'Minuto', noScore: true, def: 0, opts: [opt(0, '1 min'), opt(0, '5 min'), opt(0, '10 min')] },
      { id: 'fc', kind: 'choice', label: 'Frecuencia cardiaca', abbr: 'FC', opts: [opt(0, 'Ausente'), opt(1, '< 100 lpm'), opt(2, '≥ 100 lpm')] },
      { id: 'resp', kind: 'choice', label: 'Esfuerzo respiratorio', abbr: 'R', opts: [opt(0, 'Ausente'), opt(1, 'Lento, irregular'), opt(2, 'Bueno, llanto')] },
      { id: 'tono', kind: 'choice', label: 'Tono muscular', abbr: 'T', opts: [opt(0, 'Flácido'), opt(1, 'Cierta flexión'), opt(2, 'Movimiento activo')] },
      { id: 'refl', kind: 'choice', label: 'Respuesta refleja (a la sonda o al estímulo)', abbr: 'Rf', opts: [opt(0, 'Sin respuesta'), opt(1, 'Mueca'), opt(2, 'Llanto, tos o estornudo')] },
      { id: 'color', kind: 'choice', label: 'Color', abbr: 'C', opts: [opt(0, 'Azul o pálido'), opt(1, 'Cuerpo rosado, extremidades azules'), opt(2, 'Completamente rosado')] }
    ],
    bands: [
      { max: 3, level: 'bad', label: 'Bajo (0-3)', text: 'Precisa reanimación inmediata (no esperes al Apgar para empezar).' },
      { max: 6, level: 'warn', label: 'Moderadamente anormal (4-6)', text: 'Puede necesitar estimulación y soporte respiratorio. Repite a los 5 min (y cada 5 min hasta 20 si < 7).' },
      { max: 10, level: 'ok', label: 'Tranquilizador (7-10)', text: 'Buena adaptación.' }
    ],
    copy: (c, r) => `Apgar ${c.optText('min')}: ${c.score} (${c.partsText}) — ${r.label.replace(/ \(.*\)$/, '').toLowerCase()}`,
    notes: ['La reanimación no se retrasa para calcular el Apgar del primer minuto.'],
    source: [
      { text: 'Apgar V. A proposal for a new method of evaluation of the newborn infant. Curr Res Anesth Analg. 1953;32(4):260-7.', url: pm('Apgar proposal for a new method of evaluation of the newborn infant 1953') },
      { text: 'American Academy of Pediatrics, ACOG. The Apgar Score. Pediatrics. 2015;136(4):819-22.', url: doi('10.1542/peds.2015-2651') }
    ]
  },

  // ---------------------------------------------------------------- Tanner
  {
    id: 'tanner', updated: 'Marshall y Tanner 1969-1970', name: 'Tanner', full: 'Estadios de Tanner (desarrollo puberal)', aka: ['pubertad', 'desarrollo puberal', 'telarquia', 'pubarquia', 'marshall'], areas: ['ped', 'ap'],
    desc: 'Estadio de desarrollo puberal (I-V)', noScore: true,
    items: [
      { id: 'sexo', kind: 'choice', label: 'Sexo', noScore: true, opts: [opt(0, 'Niña'), opt(0, 'Niño')] },
      {
        id: 'mama', kind: 'choice', label: 'Mamas (M)', show: (s) => s.sexo === 0, opts: [
          opt(1, 'M1 · Prepuberal', 'Solo elevación de la papila.'),
          opt(2, 'M2 · Botón mamario', 'Elevación de mama y papila; aumento de la areola (telarquia).'),
          opt(3, 'M3', 'Mayor aumento de mama y areola, sin separación de sus contornos.'),
          opt(4, 'M4', 'La areola y la papila forman un montículo sobre la mama.'),
          opt(5, 'M5 · Adulta', 'Solo se proyecta la papila; la areola vuelve al contorno de la mama.')]
      },
      {
        id: 'gen', kind: 'choice', label: 'Genitales (G)', show: (s) => s.sexo === 1, opts: [
          opt(1, 'G1 · Prepuberal', 'Testículos, escroto y pene como en la infancia.'),
          opt(2, 'G2', 'Aumento de testículos (≥ 4 ml) y escroto; piel del escroto más fina y enrojecida.'),
          opt(3, 'G3', 'Aumento del pene, sobre todo en longitud; siguen creciendo testículos y escroto.'),
          opt(4, 'G4', 'Pene más largo y ancho, desarrollo del glande; escroto más oscuro.'),
          opt(5, 'G5 · Adulto', 'Genitales de tamaño y forma adultos.')]
      },
      {
        id: 'vello', kind: 'choice', label: 'Vello púbico (P)', show: (s) => s.sexo != null, opts: [
          opt(1, 'P1 · Prepuberal', 'Sin vello púbico (como en el abdomen).'),
          opt(2, 'P2', 'Vello escaso, largo, poco pigmentado, en labios mayores o en la base del pene.'),
          opt(3, 'P3', 'Más oscuro, grueso y rizado; se extiende escasamente por el pubis.'),
          opt(4, 'P4', 'Tipo adulto, pero en menor superficie; no llega a los muslos.'),
          opt(5, 'P5 · Adulto', 'Adulto en cantidad y distribución; se extiende a la cara interna de los muslos.')]
      }
    ],
    interpret: (c) => {
      const girl = c.sel.sexo === 0;
      const g = girl ? c.pts.mama : c.pts.gen;
      const label = `${girl ? 'M' : 'G'}${g} · P${c.pts.vello}`;
      return {
        level: 'info', label,
        text: g >= 2 ? `Pubertad iniciada (${girl ? 'telarquia' : 'aumento testicular'}).` : 'Prepuberal.'
      };
    },
    copy: (c) => {
      const girl = c.sel.sexo === 0;
      return `Tanner (${girl ? 'niña' : 'niño'}): ${girl ? `mamas M${c.pts.mama}` : `genitales G${c.pts.gen}`}, vello púbico P${c.pts.vello}`;
    },
    notes: [
      'Pubertad precoz: inicio antes de los 8 años en niñas o de los 9 en niños. Retraso: sin inicio a los 13 años en niñas o a los 14 en niños.',
      'El primer signo es la telarquia (M2) en niñas y el aumento testicular (≥ 4 ml, G2) en niños.'
    ],
    source: [
      { text: 'Marshall WA, Tanner JM. Variations in pattern of pubertal changes in girls. Arch Dis Child. 1969;44(235):291-303.', url: doi('10.1136/adc.44.235.291') },
      { text: 'Marshall WA, Tanner JM. Variations in the pattern of pubertal changes in boys. Arch Dis Child. 1970;45(239):13-23.', url: doi('10.1136/adc.45.239.13') }
    ]
  },

  // ---------------------------------------------------------------- Barthel
  {
    id: 'barthel', updated: 'Shah 1989 · Cid-Ruzafa 1997', name: 'Barthel', full: 'Índice de Barthel (actividades básicas de la vida diaria)', aka: ['abvd', 'dependencia', 'funcional', 'actividades basicas'], areas: ['ger', 'ap'],
    desc: 'Dependencia para las actividades básicas (0-100)', parts: 'none',
    items: [
      { id: 'comer', kind: 'choice', label: 'Comer', opts: [opt(10, 'Independiente'), opt(5, 'Necesita ayuda (cortar, extender mantequilla…)'), opt(0, 'Dependiente')] },
      { id: 'lavarse', kind: 'choice', label: 'Lavarse (bañarse o ducharse)', opts: [opt(5, 'Independiente'), opt(0, 'Dependiente')] },
      { id: 'vestirse', kind: 'choice', label: 'Vestirse', opts: [opt(10, 'Independiente'), opt(5, 'Necesita ayuda'), opt(0, 'Dependiente')] },
      { id: 'arreglarse', kind: 'choice', label: 'Arreglarse (cara, pelo, afeitado, dientes)', opts: [opt(5, 'Independiente'), opt(0, 'Dependiente')] },
      { id: 'depos', kind: 'choice', label: 'Deposiciones', opts: [opt(10, 'Continente'), opt(5, 'Accidente ocasional (≤ 1 a la semana)'), opt(0, 'Incontinente')] },
      { id: 'mic', kind: 'choice', label: 'Micción', opts: [opt(10, 'Continente'), opt(5, 'Accidente ocasional (≤ 1 al día)'), opt(0, 'Incontinente')] },
      { id: 'retrete', kind: 'choice', label: 'Usar el retrete', opts: [opt(10, 'Independiente'), opt(5, 'Necesita ayuda'), opt(0, 'Dependiente')] },
      { id: 'trasl', kind: 'choice', label: 'Trasladarse (sillón-cama)', opts: [opt(15, 'Independiente'), opt(10, 'Mínima ayuda'), opt(5, 'Gran ayuda (puede estar sentado)'), opt(0, 'Dependiente')] },
      { id: 'deamb', kind: 'choice', label: 'Deambular', opts: [opt(15, 'Independiente (50 m)'), opt(10, 'Necesita ayuda'), opt(5, 'Independiente en silla de ruedas'), opt(0, 'Dependiente')] },
      { id: 'esc', kind: 'choice', label: 'Subir y bajar escaleras', opts: [opt(10, 'Independiente'), opt(5, 'Necesita ayuda'), opt(0, 'Dependiente')] }
    ],
    bands: [
      { max: 15, level: 'bad', label: 'Dependencia total (< 20)', text: '' },
      { max: 35, level: 'bad', label: 'Dependencia grave (20-35)', text: '' },
      { max: 55, level: 'high', label: 'Dependencia moderada (40-55)', text: '' },
      { max: 95, level: 'warn', label: 'Dependencia leve (≥ 60)', text: '' },
      { max: 100, level: 'ok', label: 'Independiente (100)', text: '' }
    ],
    copy: (c, r) => `Barthel: ${c.score}/100 — ${r.label.replace(/ \(.*\)$/, '').toLowerCase()}`,
    notes: ['Puntúa lo que hace, no lo que podría hacer. En silla de ruedas el máximo es 90.', 'Otra clasificación habitual: 0-20 total · 21-60 grave · 61-90 moderada · 91-99 escasa · 100 independiente.'],
    source: [
      { text: 'Mahoney FI, Barthel DW. Functional evaluation: the Barthel Index. Md State Med J. 1965;14:61-5.', url: pm('Mahoney Barthel Functional evaluation the Barthel Index 1965') },
      { text: 'Cid-Ruzafa J, Damián-Moreno J. Valoración de la discapacidad física: el índice de Barthel. Rev Esp Salud Pública. 1997;71(2):127-37.', url: pm('Cid-Ruzafa Valoracion de la discapacidad fisica indice de Barthel') }
    ]
  },

  // ---------------------------------------------------------------- Pfeiffer
  {
    id: 'pfeiffer', updated: 'Validación española 2001', name: 'Pfeiffer', full: 'Cuestionario de Pfeiffer (SPMSQ)', aka: ['spmsq', 'deterioro cognitivo', 'demencia', 'memoria', 'cognitivo'], areas: ['ger', 'ap'],
    desc: 'Cribado de deterioro cognitivo (errores)', unit: 'errores', checkLabel: 'Error',
    items: [
      { id: 'edu', kind: 'choice', label: 'Nivel de estudios', noScore: true, def: 1, opts: [opt(0, 'Sin estudios primarios'), opt(0, 'Primarios o medios'), opt(0, 'Superiores')] },
      chk('fecha', '¿Qué día es hoy? (día, mes y año)', 'fecha', 1, { head: 'Marca cada respuesta errónea' }),
      chk('semana', '¿Qué día de la semana es hoy?', 'día de la semana'),
      chk('lugar', '¿Dónde estamos ahora? (lugar o edificio)', 'lugar'),
      chk('tel', '¿Cuál es su número de teléfono? (o su dirección, si no tiene)', 'teléfono'),
      chk('edad', '¿Cuántos años tiene?', 'edad'),
      chk('nac', '¿Cuál es su fecha de nacimiento?', 'fecha de nacimiento'),
      chk('pres', '¿Quién es ahora el presidente del Gobierno?', 'presidente'),
      chk('ant', '¿Quién fue el anterior presidente?', 'anterior presidente'),
      chk('madre', '¿Cuáles son los dos apellidos de su madre?', 'apellidos de la madre'),
      chk('resta', 'Restar de 3 en 3 desde 20 (cualquier fallo = error)', 'restas')
    ],
    interpret: (c) => {
      const adj = Math.max(0, c.score + (c.sel.edu === 0 ? -1 : (c.sel.edu ?? 1) === 2 ? 1 : 0));
      const b = adj <= 2 ? { level: 'ok', label: 'Normal (0-2)', text: 'Sin deterioro cognitivo.' }
        : adj <= 4 ? { level: 'warn', label: 'Deterioro leve (3-4)', text: 'Posible deterioro cognitivo leve: completa la valoración.' }
          : adj <= 7 ? { level: 'high', label: 'Deterioro moderado (5-7)', text: 'Deterioro cognitivo moderado.' }
            : { level: 'bad', label: 'Deterioro grave (8-10)', text: 'Deterioro cognitivo grave.' };
      return { ...b, adj };
    },
    extra: (c, r) => (r.adj !== c.score ? [`Ajustado por estudios: ${r.adj} errores (${c.sel.edu === 0 ? 'sin estudios primarios: se permite 1 error más' : 'estudios superiores: se permite 1 error menos'}).`] : []),
    copy: (c, r) => `Pfeiffer: ${c.score} error${c.score === 1 ? '' : 'es'}${r.adj !== c.score ? ` (${r.adj} ajustado por estudios)` : ''} — ${r.label.replace(/ \(.*\)$/, '').toLowerCase()}`,
    notes: ['Punto de corte: 3 o más errores (validación española). Es un cribado: si es positivo, completa con otras pruebas (MEC/MMSE…).'],
    source: [
      { text: 'Pfeiffer E. A short portable mental status questionnaire for the assessment of organic brain deficit in elderly patients. J Am Geriatr Soc. 1975;23(10):433-41.', url: doi('10.1111/j.1532-5415.1975.tb00927.x') },
      { text: 'Martínez de la Iglesia J, et al. Adaptación y validación al castellano del cuestionario de Pfeiffer (SPMSQ) para detectar la existencia de deterioro cognitivo en personas mayores de 65 años. Med Clin (Barc). 2001;117(4):129-34.', url: pm('Martinez de la Iglesia Adaptacion validacion castellano cuestionario Pfeiffer SPMSQ') }
    ]
  },

  // ---------------------------------------------------------------- Braden
  {
    id: 'braden', updated: 'Bergstrom 1987 · GNEAUPP', name: 'Braden', full: 'Escala de Braden (riesgo de úlceras por presión)', aka: ['upp', 'ulceras por presion', 'escaras', 'lesiones por presion', 'enfermeria'], areas: ['ger', 'ap'],
    desc: 'Riesgo de úlceras por presión (6-23)', parts: 'none',
    items: [
      { id: 'perc', kind: 'choice', label: 'Percepción sensorial', opts: [opt(1, 'Completamente limitada'), opt(2, 'Muy limitada'), opt(3, 'Ligeramente limitada'), opt(4, 'Sin limitaciones')] },
      { id: 'hum', kind: 'choice', label: 'Exposición a la humedad', opts: [opt(1, 'Constantemente húmeda'), opt(2, 'A menudo húmeda'), opt(3, 'Ocasionalmente húmeda'), opt(4, 'Raramente húmeda')] },
      { id: 'act', kind: 'choice', label: 'Actividad', opts: [opt(1, 'Encamado'), opt(2, 'En silla'), opt(3, 'Deambula ocasionalmente'), opt(4, 'Deambula frecuentemente')] },
      { id: 'mov', kind: 'choice', label: 'Movilidad', opts: [opt(1, 'Completamente inmóvil'), opt(2, 'Muy limitada'), opt(3, 'Ligeramente limitada'), opt(4, 'Sin limitaciones')] },
      { id: 'nut', kind: 'choice', label: 'Nutrición', opts: [opt(1, 'Muy pobre'), opt(2, 'Probablemente inadecuada'), opt(3, 'Adecuada'), opt(4, 'Excelente')] },
      { id: 'fric', kind: 'choice', label: 'Roce y peligro de lesiones (fricción)', opts: [opt(1, 'Problema'), opt(2, 'Problema potencial'), opt(3, 'Sin problema aparente')] }
    ],
    bands: [
      { max: 9, level: 'bad', label: 'Riesgo muy alto (≤ 9)', text: 'Medidas de prevención intensivas (superficie especial, cambios posturales, nutrición).' },
      { max: 12, level: 'bad', label: 'Riesgo alto (10-12)', text: 'Medidas de prevención: superficie especial, cambios posturales, cuidado de la piel.' },
      { max: 14, level: 'high', label: 'Riesgo moderado (13-14)', text: 'Medidas de prevención y cambios posturales.' },
      { max: 18, level: 'warn', label: 'Riesgo bajo (15-18)', text: 'Medidas de prevención básicas y reevaluación periódica.' },
      { max: 23, level: 'ok', label: 'Sin riesgo (19-23)', text: 'Reevalúa si cambia su situación.' }
    ],
    copy: (c, r) => `Braden: ${c.score} — ${r.label.replace(/ \(.*\)$/, '').toLowerCase()}`,
    notes: ['A menor puntuación, mayor riesgo.', 'GNEAUPP: en mayores de 75 años se considera riesgo bajo hasta 18; en menores de 75, hasta 16.'],
    source: [
      { text: 'Bergstrom N, Braden BJ, Laguzza A, Holman V. The Braden Scale for predicting pressure sore risk. Nurs Res. 1987;36(4):205-10.', url: pm('Bergstrom Braden Scale for predicting pressure sore risk 1987') },
      { text: 'Ayello EA, Braden B. How and why to do pressure ulcer risk assessment. Adv Skin Wound Care. 2002;15(3):125-31 (categorías de riesgo).', url: pm('Ayello Braden How and why to do pressure ulcer risk assessment 2002') }
    ]
  },

  // ---------------------------------------------------------------- EVA / ENV
  {
    id: 'eva', updated: 'Hawker 2011', name: 'EVA / ENV del dolor', full: 'Escala visual analógica / numérica del dolor (0-10)', aka: ['dolor', 'eva', 'env', 'analgesia', 'escala numerica'], areas: ['urg', 'ap', 'ger'],
    desc: 'Intensidad del dolor que refiere el paciente (0-10)', parts: 'none',
    items: [{ id: 'eva', kind: 'choice', label: 'Del 0 (sin dolor) al 10 (el peor dolor imaginable)', grid: 'num', opts: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => opt(n, String(n))) }],
    bands: [
      { max: 0, level: 'ok', label: 'Sin dolor', text: '' },
      { max: 3, level: 'warn', label: 'Dolor leve (1-3)', text: '' },
      { max: 6, level: 'high', label: 'Dolor moderado (4-6)', text: '' },
      { max: 10, level: 'bad', label: 'Dolor intenso (7-10)', text: '' }
    ],
    copy: (c, r) => `EVA: ${c.score}/10 — ${r.label.replace(/ \(.*\)$/, '').toLowerCase()}`,
    notes: ['A partir de unos 7-8 años. En niños pequeños o personas que no se comunican, usa la FLACC.'],
    source: [
      { text: 'Hawker GA, Mian S, Kendzerska T, French M. Measures of adult pain: VAS, NRS, MPQ, SF-MPQ, CPGS, SF-36 BPS, and ICOAP. Arthritis Care Res (Hoboken). 2011;63 Suppl 11:S240-52.', url: doi('10.1002/acr.20543') }
    ]
  },

  // ---------------------------------------------------------------- FLACC
  {
    id: 'flacc', updated: 'Merkel 1997', name: 'FLACC', full: 'Escala FLACC (dolor en niños pequeños)', aka: ['dolor', 'dolor pediatrico', 'analgesia', 'face legs activity cry consolability'], areas: ['ped', 'urg'],
    desc: 'Dolor por conducta (2 meses - 7 años o sin comunicación)',
    items: [
      { id: 'cara', kind: 'choice', label: 'Cara', s: 'cara', opts: [opt(0, 'Sin expresión especial o sonrisa'), opt(1, 'Mueca o ceño fruncido ocasional; retraído, desinteresado'), opt(2, 'Ceño fruncido frecuente o constante, mandíbula apretada, temblor del mentón')] },
      { id: 'piernas', kind: 'choice', label: 'Piernas', s: 'piernas', opts: [opt(0, 'Posición normal o relajadas'), opt(1, 'Inquietas, intranquilas, tensas'), opt(2, 'Pataleo o piernas encogidas')] },
      { id: 'act', kind: 'choice', label: 'Actividad', s: 'actividad', opts: [opt(0, 'Tranquilo, posición normal, se mueve con facilidad'), opt(1, 'Se retuerce, se balancea, tenso'), opt(2, 'Arqueado, rígido o con sacudidas')] },
      { id: 'llanto', kind: 'choice', label: 'Llanto', s: 'llanto', opts: [opt(0, 'No llora (despierto o dormido)'), opt(1, 'Gemidos o lloriqueos, queja ocasional'), opt(2, 'Llanto continuo, gritos o sollozos, quejas frecuentes')] },
      { id: 'consuelo', kind: 'choice', label: 'Consolabilidad', s: 'consuelo', opts: [opt(0, 'Contento, relajado'), opt(1, 'Se tranquiliza con caricias, abrazos o hablándole; se le puede distraer'), opt(2, 'Difícil de consolar o tranquilizar')] }
    ],
    bands: [
      { max: 0, level: 'ok', label: 'Relajado, sin dolor', text: '' },
      { max: 3, level: 'warn', label: 'Malestar o dolor leve (1-3)', text: '' },
      { max: 6, level: 'high', label: 'Dolor moderado (4-6)', text: '' },
      { max: 10, level: 'bad', label: 'Dolor intenso (7-10)', text: '' }
    ],
    notes: ['Observa 1-5 minutos (despierto) o más tiempo (dormido).'],
    source: [
      { text: 'Merkel SI, Voepel-Lewis T, Shayevitz JR, Malviya S. The FLACC: a behavioral scale for scoring postoperative pain in young children. Pediatr Nurs. 1997;23(3):293-7.', url: pm('Merkel FLACC behavioral scale scoring postoperative pain young children 1997') }
    ]
  },
  // ---------------------------------------------------------------- Peso pediátrico (v1.67.0; herramienta, no puntúa)
  {
    id: 'pesoped', updated: 'Grupo WEST 2021', tool: 'weight', name: 'Peso pediátrico', full: 'Estimación del peso en urgencias pediátricas',
    aka: ['peso', 'talla', 'estatura', 'kg', 'bilbao', 'apls', 'west', 'gidep', 'bestguess', 'estimacion', 'complexion', 'niño', 'nino'],
    areas: ['ped', 'urg'], desc: 'Por talla (fórmulas Bilbao), por edad o aproximado', noScore: true, items: [],
    notes: [
      'Si puedes pesarlo o los padres saben el peso reciente, usa ese («Conocido» en la calculadora del Vademécum).',
      'Mejor por talla que por edad: con las fórmulas Bilbao el error fue < 10 % en el 62 % y < 20 % en el 93 % de 780 niños de urgencias; las fórmulas por edad (APLS, ERC, BestGuess…) aciertan menos.',
      'Talla de 55 a 139,9 cm con cinta métrica, tumbado o de pie. La complexión es a ojo: delgado, normal o grande/sobrepeso (73 % fueron «normal»).',
      'Validadas en niños del País Vasco (poca obesidad infantil): en un niño con obesidad pueden quedarse cortas.',
      'Por edad: hasta 12 meses 0,5 × meses + 4 · 1-5 años 2 × años + 8 · 6-12 años 3 × años + 7 (APLS) · 13-14 años 4 × años (BestGuess).'
    ],
    source: [
      { text: 'Ballesteros-Peña S, et al. (Grupo WEST). Desarrollo y validación de una fórmula de estimación del peso para emergencias pediátricas. Enferm Clin. 2021;31(1):45-50.', url: doi('10.1016/j.enfcli.2019.12.012') },
      { text: 'Advanced Paediatric Life Support (APLS): the practical approach. 5.ª ed. Wiley-Blackwell; 2011.', url: pm('APLS weight estimation formula children') }
    ]
  },
  ...MORE_SCALES,
  ...CALC_SCALES
];
for (const sc of SCALES) {
  sc.scope = (sc.scope || sc.areas || []).filter((a) => a === 'urg' || a === 'ap');
  if (!sc.scope.length) sc.scope = ['urg', 'ap'];
  sc.areas = SYS[sc.id] || (sc.areas || []).filter((a) => AREAS.some((x) => x.id === a));
}

export const scaleById = (id) => SCALES.find((s) => s.id === id) || null;

// ====================== Cálculo ======================
const valOf = (it, sel) => (sel[it.id] ?? it.def);
/** Ítems visibles con la selección actual (Tanner: mamas o genitales según el sexo) */
export const visibleItems = (sc, sel = {}) => sc.items.filter((it) => !it.show || it.show(sel));

/**
 * Lee un campo numérico: { txt, val (en la unidad base) | null, bad (texto escrito pero no válido o fuera de rango), unit }.
 * La unidad elegida va en sel[id + '~u'] (índice de it.units).
 */
export function numValue(it, sel = {}) {
  const txt = String(sel[it.id] ?? '').trim();
  const ui = it.units ? Math.min(Number(sel[`${it.id}~u`]) || 0, it.units.length - 1) : 0;
  const u = it.units ? it.units[ui] : { u: it.unit, f: 1 };
  if (!txt) return { txt, val: null, bad: false, unit: u.u, ui };
  const n = parseNumTxt(txt);
  if (!Number.isFinite(n)) return { txt, val: null, bad: true, unit: u.u, ui };
  const v = n * u.f;
  const ok = v >= it.min && v <= it.max;
  return { txt, val: ok ? v : null, bad: !ok, unit: u.u, ui, shown: n };
}
/** Rango admitido en la unidad elegida: «de 0,2 a 20 mg/dl» */
export function numRange(it, sel = {}) {
  const { ui } = numValue(it, sel);
  const u = it.units ? it.units[ui] : { u: it.unit, f: 1 };
  const r = (x) => fmtN(Math.round((x / u.f) * 100) / 100);
  return `de ${r(it.min)} a ${r(it.max)}${u.u ? ` ${u.u}` : ''}`;
}

/**
 * Evalúa una escala. Devuelve { score, done, missing[], bad[], v{}, pts{}, positives[], partsText, level, label, text,
 * extra[], scoreText, big?, bigUnit? }. `done` = todas las preguntas de opción contestadas y los números obligatorios
 * válidos (las de sí/no cuentan como «no» si no se marcan).
 */
export function evaluate(sc, sel = {}) {
  const s = { ...sel };
  for (const it of sc.items) if (it.kind === 'choice' && s[it.id] == null && it.def != null) s[it.id] = it.def;
  const items = visibleItems(sc, s);
  const v = {};
  const bad = [];
  const missing = [];
  for (const it of items) {
    if (it.kind === 'choice' && s[it.id] == null) missing.push(it);
    else if (it.kind === 'num') {
      const x = numValue(it, s);
      v[it.id] = x.val;
      if (x.bad) bad.push(it);
      if (x.val == null && (!it.optional || x.bad)) missing.push(it);
    }
  }
  const pts = {};
  const positives = [];
  const partsArr = [];
  let score = 0;
  for (const it of items) {
    let p = 0;
    if (it.kind === 'choice') {
      const o = it.opts[valOf(it, s)];
      if (!o) continue;
      p = o.p;
      if (!it.noScore) {
        if (sc.parts === 'abbr') partsArr.push(`${it.abbr}${fmtN(p)}`);
        else if (o.s) partsArr.push(o.s);
        else if (p !== 0 && (it.abbr || it.s)) partsArr.push(`${it.abbr || it.s} ${fmtN(p)}`);
      }
    } else if (it.kind === 'check' && s[it.id]) {
      p = it.p ?? 1;
      positives.push(it.s || it.label);
      partsArr.push(it.s || it.label);
    } else if (it.kind === 'num') {
      p = it.add && v[it.id] != null ? v[it.id] : 0;
    }
    pts[it.id] = p;
    if (!it.noScore) score += p;
  }
  score = Math.round(score * 10) / 10;
  const ctx = {
    sc, sel: s, items, pts, v, score, missing, bad, done: !missing.length, positives,
    partsText: sc.parts === 'none' ? '' : partsArr.join(sc.parts === 'abbr' ? ' ' : ', '),
    optText: (id) => { const it = sc.items.find((x) => x.id === id); return it?.opts[valOf(it, s)]?.t || ''; }
  };
  let r = { level: 'info', label: '', text: '' };
  if (ctx.done) {
    if (sc.interpret) r = sc.interpret(ctx);
    else {
      const b = (sc.bands || []).find((x) => score <= x.max) || sc.bands?.[sc.bands.length - 1];
      if (b) r = { level: b.level, label: b.label, text: b.text };
    }
  }
  const extra = ctx.done && sc.extra ? sc.extra(ctx, r) : [];
  const unit = sc.unit || 'puntos';
  const one = unit === 'puntos' ? 'punto' : unit === 'errores' ? 'error' : unit === 'criterios' ? 'criterio' : unit;
  return { ...ctx, ...r, extra, unit, scoreText: `${fmtN(score)} ${score === 1 ? one : unit}` };
}

/** Puntuación máxima posible (para «2 / 5»); null si la escala no da puntos o suma un número (PESI) */
export function maxScore(sc, sel = {}) {
  if (sc.noScore || sc.noMax) return null;
  let m = 0;
  for (const it of visibleItems(sc, sel)) {
    if (it.noScore) continue;
    if (it.kind === 'num') { if (it.add) return null; continue; }
    if (it.kind === 'choice') m += Math.max(...it.opts.map((o) => o.p));
    else if ((it.p ?? 1) > 0) m += it.p ?? 1;
  }
  return m;
}

/** Línea para el informe: «CURB-65: 2 puntos (confusión, urea) — riesgo intermedio». Vacía si faltan respuestas. */
export function copyText(sc, sel = {}) {
  const r = evaluate(sc, sel);
  if (!r.done) return '';
  if (sc.copy) return sc.copy(r, r);
  const label = r.label.replace(/ \([^)]*\)$/, '');
  const lc = label.charAt(0).toLowerCase() + label.slice(1);
  return `${sc.copyName || sc.name}: ${r.scoreText}${r.partsText ? ` (${r.partsText})` : ''} — ${/^(qSOFA|[A-ZÁÉÍÓÚ0-9]{2})/.test(label) ? label : lc}`;
}

// ====================== Buscar ======================
const normTxt = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/₂/g, '2').replace(/₀/g, '0');
const haystack = new Map();
/** Texto donde se busca: nombre, nombre completo, sinónimos, descripción y preguntas */
export function scaleText(sc) {
  if (!haystack.has(sc.id)) {
    haystack.set(sc.id, normTxt([sc.name, sc.full, sc.desc, ...(sc.aka || []), ...sc.items.map((i) => i.label)].join(' ')));
  }
  return haystack.get(sc.id);
}
/** Escalas que contienen todas las palabras (sin tildes ni mayúsculas); primero las que empiezan por lo buscado */
/** Enlaces externos (escalas con derechos de autor) que contienen todas las palabras */
export function searchExternal(words) {
  const ws = words.map(normTxt).filter(Boolean);
  return EXTERNAL.filter((x) => ws.every((w) => normTxt(`${x.name} ${x.aka}`).includes(w)));
}
export function searchScales(words, list = SCALES) {
  const ws = words.map(normTxt).filter(Boolean);
  if (!ws.length) return list.slice();
  const hit = list.filter((sc) => ws.every((w) => scaleText(sc).includes(w)));
  const rank = (sc) => {
    const n = normTxt(sc.name);
    if (n.startsWith(ws[0])) return 0;
    if ((sc.aka || []).some((a) => normTxt(a).startsWith(ws[0]))) return 1;
    if (normTxt(sc.full).includes(ws[0])) return 2;
    return 3;
  };
  return hit.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, 'es'));
}
