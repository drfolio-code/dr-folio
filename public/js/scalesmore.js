// Escalas nuevas (v1.75.0): Urgencias, Pediatría, AP, Salud mental y Geriatría. Mismo formato que scales.js.
// Los ítems, puntos y cortes salen del artículo original o de la guía vigente (ver `source` de cada una).
// Textos escritos para Dr.Folio (no copiados de calculadoras ni de webs). Sin DOM ni Firebase.
import { doi, pm, chk, opt, ch, num, yn, plain } from './scalekit.js';

const freq4 = [opt(0, 'Nunca'), opt(1, 'Varios días'), opt(2, 'Más de la mitad de los días'), opt(3, 'Casi todos los días')];
const n07 = [0, 1, 2, 3, 4, 5, 6, 7].map((n) => opt(n, String(n)));
const maxPts = (c) => Math.max(0, ...Object.entries(c.pts).filter(([k]) => !c.sc.items.find((i) => i.id === k)?.noScore).map(([, p]) => p));
const has = (c, ...ids) => ids.some((id) => c.sel[id] === true && c.items.some((i) => i.id === id));
/** ACR TI-RADS: qué hacer en cada categoría (cm de PAAF y de seguimiento) */
const TIRADS = {
  1: { name: 'Benigno', level: 'ok', todo: 'Ni PAAF ni seguimiento.' },
  2: { name: 'No sospechoso', level: 'ok', todo: 'Ni PAAF ni seguimiento.' },
  3: { name: 'Levemente sospechoso', level: 'warn', fna: 2.5, fu: 1.5, when: 'a 1, 3 y 5 años', todo: 'PAAF si ≥ 2,5 cm; seguimiento si ≥ 1,5 cm (a 1, 3 y 5 años).' },
  4: { name: 'Moderadamente sospechoso', level: 'high', fna: 1.5, fu: 1, when: 'a 1, 2, 3 y 5 años', todo: 'PAAF si ≥ 1,5 cm; seguimiento si ≥ 1 cm (a 1, 2, 3 y 5 años).' },
  5: { name: 'Muy sospechoso', level: 'bad', fna: 1, fu: 0.5, when: 'cada año durante 5 años', todo: 'PAAF si ≥ 1 cm; seguimiento si ≥ 0,5 cm (cada año durante 5 años).' }
};
const listed = (c) => (c.positives.length ? ` (${c.positives.join(', ')})` : '');

export const MORE_SCALES = [
  // ================================================================ URGENCIAS
  // ---------------------------------------------------------------- HEART
  {
    id: 'heart', updated: 'Backus 2013 · ESC 2023', name: 'HEART', full: 'HEART (dolor torácico en urgencias)',
    aka: ['dolor toracico', 'dolor torácico', 'sindrome coronario', 'sca', 'angina', 'infarto', 'iam', 'troponina', 'mace'],
    areas: ['urg', 'cv'], desc: 'Riesgo de evento cardiaco grave a 6 semanas', parts: 'abbr',
    items: [
      ch('h', 'Historia (anamnesis)', [opt(0, 'Poco sospechosa'), opt(1, 'Moderadamente sospechosa'), opt(2, 'Muy sospechosa', 'Dolor opresivo, irradiado, con esfuerzo, con cortejo vegetativo, que cede con nitratos…')], { abbr: 'H' }),
      ch('e', 'ECG', [opt(0, 'Normal'), opt(1, 'Alteración inespecífica de la repolarización', 'Incluye BRI, HVI, marcapasos o alteraciones previas conocidas'), opt(2, 'Descenso del ST significativo', 'Sin BRI, HVI ni digoxina')], { abbr: 'E' }),
      ch('a', 'Edad', [opt(0, '< 45 años'), opt(1, '45-64 años'), opt(2, '≥ 65 años')], { abbr: 'A' }),
      ch('r', 'Factores de riesgo', [opt(0, 'Ninguno'), opt(1, '1 o 2 factores'), opt(2, '≥ 3 factores o enfermedad aterosclerótica conocida', 'IAM, revascularización, ictus/AIT o arteriopatía periférica')], { abbr: 'R', help: 'HTA, hipercolesterolemia, diabetes, obesidad (IMC > 30), tabaquismo (actual o < 3 meses) y antecedentes familiares de cardiopatía isquémica precoz.' }),
      ch('t', 'Troponina (inicial)', [opt(0, '≤ límite normal'), opt(1, '1-3 veces el límite normal'), opt(2, '> 3 veces el límite normal')], { abbr: 'T' })
    ],
    bands: [
      { max: 3, level: 'ok', label: 'Riesgo bajo (0-3)', text: 'Evento cardiaco grave a 6 semanas ≈ 1,7 %. Si la troponina seriada es normal, se puede valorar el alta con seguimiento.' },
      { max: 6, level: 'warn', label: 'Riesgo intermedio (4-6)', text: 'Evento ≈ 16,6 %. Observación, troponinas seriadas y valoración por cardiología o prueba de isquemia.' },
      { max: 10, level: 'bad', label: 'Riesgo alto (7-10)', text: 'Evento ≈ 50 %. Ingreso y manejo como síndrome coronario agudo (valorar estrategia invasiva precoz).' }
    ],
    notes: [
      'No sirve con elevación del ST (código infarto) ni para decidir sola: la ESC 2023 se basa en la troponina de alta sensibilidad a las 0 y 1-2 h.',
      'Con riesgo bajo, la «T» debe ser normal también en la troponina seriada antes del alta.'
    ],
    source: [
      { text: 'Six AJ, Backus BE, Kelder JC. Chest pain in the emergency room: value of the HEART score. Neth Heart J. 2008;16(6):191-6.', url: doi('10.1007/BF03086144') },
      { text: 'Backus BE, et al. A prospective validation of the HEART score for chest pain patients at the emergency department. Int J Cardiol. 2013;168(3):2153-8.', url: doi('10.1016/j.ijcard.2013.01.255') },
      { text: 'Byrne RA, et al. 2023 ESC Guidelines for the management of acute coronary syndromes. Eur Heart J. 2023;44(38):3720-826.', url: doi('10.1093/eurheartj/ehad191') }
    ]
  },

  // ---------------------------------------------------------------- NEWS2
  {
    id: 'news2', updated: 'Royal College of Physicians 2017', name: 'NEWS2', full: 'National Early Warning Score 2',
    aka: ['news', 'alerta temprana', 'deterioro', 'sepsis', 'constantes', 'triaje', 'gravedad', 'early warning'],
    areas: ['urg', 'ap'], desc: 'Gravedad y deterioro clínico por constantes (adultos)',
    items: [
      ch('fr', 'Frecuencia respiratoria (rpm)', [opt(3, '≤ 8'), opt(1, '9-11'), opt(0, '12-20'), opt(2, '21-24'), opt(3, '≥ 25')], { s: 'FR' }),
      ch('esc', 'Escala de SpO₂', [opt(0, 'Escala 1 (habitual)'), opt(0, 'Escala 2 (hipercapnia: objetivo 88-92 %)')], { noScore: true, def: 0, help: 'La escala 2 solo si un médico ha fijado un objetivo de 88-92 % (p. ej., EPOC con hipercapnia).' }),
      ch('sat1', 'SpO₂ (%)', [opt(3, '≤ 91'), opt(2, '92-93'), opt(1, '94-95'), opt(0, '≥ 96')], { s: 'SpO₂', show: (s) => s.esc !== 1 }),
      ch('sat2', 'SpO₂ (%) · escala 2', [opt(3, '≤ 83'), opt(2, '84-85'), opt(1, '86-87'), opt(0, '88-92, o ≥ 93 sin oxígeno'), opt(1, '93-94 con oxígeno'), opt(2, '95-96 con oxígeno'), opt(3, '≥ 97 con oxígeno')], { s: 'SpO₂', show: (s) => s.esc === 1 }),
      ch('o2', 'Oxígeno', [opt(0, 'Aire ambiente'), opt(2, 'Oxígeno suplementario')], { s: 'O₂' }),
      ch('pas', 'Presión arterial sistólica (mmHg)', [opt(3, '≤ 90'), opt(2, '91-100'), opt(1, '101-110'), opt(0, '111-219'), opt(3, '≥ 220')], { s: 'PAS' }),
      ch('fc', 'Frecuencia cardiaca (lpm)', [opt(3, '≤ 40'), opt(1, '41-50'), opt(0, '51-90'), opt(1, '91-110'), opt(2, '111-130'), opt(3, '≥ 131')], { s: 'FC' }),
      ch('conc', 'Nivel de conciencia', [opt(0, 'Alerta'), opt(3, 'Confusión nueva, o responde solo a la voz, al dolor o no responde')], { s: 'conciencia' }),
      ch('temp', 'Temperatura (°C)', [opt(3, '≤ 35,0'), opt(1, '35,1-36,0'), opt(0, '36,1-38,0'), opt(1, '38,1-39,0'), opt(2, '≥ 39,1')], { s: 'Tª' })
    ],
    interpret: (c) => {
      if (c.score >= 7) return { level: 'bad', label: 'Riesgo alto (≥ 7)', text: 'Respuesta de emergencia: valoración inmediata por un equipo con capacidad de cuidados críticos y monitorización continua.' };
      if (c.score >= 5) return { level: 'high', label: 'Riesgo medio (5-6)', text: 'Respuesta urgente: valoración médica urgente y constantes como mínimo cada hora. Umbral para sospechar sepsis.' };
      if (maxPts(c) >= 3) return { level: 'warn', label: 'Riesgo bajo-medio (3 en un parámetro)', text: 'Un parámetro en rojo: valoración médica urgente y constantes como mínimo cada hora.' };
      if (c.score >= 1) return { level: 'ok', label: 'Riesgo bajo (1-4)', text: 'Valoración por enfermería; constantes como mínimo cada 4-6 h.' };
      return { level: 'ok', label: 'Riesgo bajo (0)', text: 'Constantes como mínimo cada 12 h.' };
    },
    cuts: [
      { level: 'ok', label: '0 · Riesgo bajo', text: 'Constantes cada 12 h.' },
      { level: 'ok', label: '1-4 · Riesgo bajo', text: 'Constantes cada 4-6 h.' },
      { level: 'warn', label: '3 en un solo parámetro · Riesgo bajo-medio', text: 'Valoración médica urgente.' },
      { level: 'high', label: '5-6 · Riesgo medio', text: 'Respuesta urgente, constantes cada hora.' },
      { level: 'bad', label: '≥ 7 · Riesgo alto', text: 'Respuesta de emergencia.' }
    ],
    notes: [
      'Para adultos (≥ 16 años). No validada en embarazadas ni en niños.',
      'Es el cribado de sepsis que prefiere la Surviving Sepsis Campaign 2021 frente al qSOFA.',
      'Cualquier preocupación clínica cuenta aunque la puntuación sea baja.'
    ],
    links: ['qsofa'],
    source: [
      { text: 'Royal College of Physicians. National Early Warning Score (NEWS) 2: standardising the assessment of acute-illness severity in the NHS. London: RCP; 2017.', url: 'https://www.rcp.ac.uk/improving-care/resources/national-early-warning-score-news-2/' },
      { text: 'Evans L, et al. Surviving Sepsis Campaign: international guidelines for management of sepsis and septic shock 2021. Crit Care Med. 2021;49(11):e1063-143.', url: doi('10.1097/CCM.0000000000005337') }
    ]
  },

  // ---------------------------------------------------------------- Canadian CT Head Rule
  {
    id: 'cchr', updated: 'Stiell 2001 · NICE NG232 2023', name: 'Canadian CT Head Rule', full: 'Regla canadiense de TC craneal (TCE leve)',
    aka: ['tce', 'traumatismo craneal', 'traumatismo craneoencefalico', 'tc craneal', 'tac', 'golpe en la cabeza', 'canadian', 'cabeza'],
    areas: ['urg'], desc: '¿TC craneal en el TCE leve del adulto?', noScore: true,
    items: [
      chk('gcs2h', 'Glasgow < 15 a las 2 h del traumatismo', 'GCS < 15 a las 2 h', 1, { head: 'Riesgo alto (necesidad de neurocirugía)' }),
      chk('abierta', 'Sospecha de fractura abierta o hundida', 'sospecha de fractura abierta/hundida'),
      chk('base', 'Signos de fractura de la base del cráneo', 'signos de fractura de base', 1, { help: 'Hemotímpano, ojos de mapache, otorrea o rinorrea de LCR, signo de Battle.' }),
      chk('vom', 'Vómitos (2 o más episodios)', 'vómitos ≥ 2'),
      chk('edad', 'Edad ≥ 65 años', 'edad ≥ 65'),
      chk('amnesia', 'Amnesia de lo ocurrido antes del golpe ≥ 30 min', 'amnesia retrógrada ≥ 30 min', 1, { head: 'Riesgo medio (lesión cerebral en la TC)' }),
      chk('mec', 'Mecanismo peligroso', 'mecanismo peligroso', 1, { help: 'Peatón atropellado, salir despedido del vehículo, caída desde > 1 m o > 5 escalones.' })
    ],
    interpret: (c) => {
      if (has(c, 'gcs2h', 'abierta', 'base', 'vom', 'edad')) return { level: 'bad', label: 'TC indicada (riesgo alto)', text: 'Riesgo de necesitar intervención neuroquirúrgica: TC craneal.' };
      if (has(c, 'amnesia', 'mec')) return { level: 'warn', label: 'TC indicada (riesgo medio)', text: 'Riesgo de lesión cerebral en la TC: TC craneal.' };
      return { level: 'ok', label: 'No precisa TC', text: 'Ningún criterio: TC no indicada por la regla. Alta con hoja de signos de alarma y acompañado.' };
    },
    copy: (c, r) => `Canadian CT Head Rule: ${plain(r.label)}${listed(c)}`,
    notes: [
      'Solo para TCE leve: Glasgow 13-15 con pérdida de conciencia, amnesia o desorientación presenciadas, en ≥ 16 años.',
      'No se aplica si toma anticoagulantes o tiene un trastorno de la coagulación (NICE 2023: TC en las primeras 8 h), convulsión tras el golpe, déficit focal, embarazo o Glasgow < 13.'
    ],
    source: [
      { text: 'Stiell IG, et al. The Canadian CT Head Rule for patients with minor head injury. Lancet. 2001;357(9266):1391-6.', url: doi('10.1016/S0140-6736(00)04561-X') },
      { text: 'NICE. Head injury: assessment and early management (NG232). 2023.', url: 'https://www.nice.org.uk/guidance/ng232' }
    ]
  },

  // ---------------------------------------------------------------- NEXUS
  {
    id: 'nexus', updated: 'Hoffman 2000', name: 'NEXUS', full: 'Criterios NEXUS (columna cervical)',
    aka: ['cervical', 'columna cervical', 'cuello', 'collarin', 'radiografia cervical', 'latigazo', 'trauma'],
    areas: ['urg'], desc: '¿Prueba de imagen de columna cervical tras un traumatismo?', noScore: true,
    items: [
      chk('linea', 'Dolor a la palpación en la línea media posterior del cuello', 'dolor en línea media', 1, { head: 'Marca lo que tenga' }),
      chk('focal', 'Déficit neurológico focal', 'déficit focal'),
      chk('alerta', 'Nivel de conciencia alterado', 'conciencia alterada'),
      chk('intox', 'Signos de intoxicación (alcohol, drogas)', 'intoxicación'),
      chk('distrac', 'Lesión dolorosa que distrae (fractura de un hueso largo, quemadura extensa…)', 'lesión que distrae')
    ],
    interpret: (c) => (c.positives.length
      ? { level: 'warn', label: 'Imagen indicada', text: 'Cumple algún criterio: no se puede descartar lesión cervical clínicamente. Inmoviliza y pide imagen (TC en adultos de riesgo).' }
      : { level: 'ok', label: 'No precisa imagen', text: 'Ningún criterio: se puede retirar la inmovilización sin pruebas de imagen.' }),
    copy: (c, r) => `NEXUS: ${plain(r.label)}${listed(c)}`,
    notes: ['En mayores de 65 años la sensibilidad baja: la regla canadiense es más sensible y específica.'],
    links: ['ccspine'],
    source: [
      { text: 'Hoffman JR, et al. Validity of a set of clinical criteria to rule out injury to the cervical spine in patients with blunt trauma. N Engl J Med. 2000;343(2):94-9.', url: doi('10.1056/NEJM200007133430203') }
    ]
  },

  // ---------------------------------------------------------------- Canadian C-Spine
  {
    id: 'ccspine', updated: 'Stiell 2001', name: 'Canadian C-Spine', full: 'Regla canadiense de la columna cervical',
    aka: ['cervical', 'columna cervical', 'cuello', 'collarin', 'radiografia cervical', 'latigazo', 'canadian', 'trauma'],
    areas: ['urg'], desc: '¿Imagen cervical en el paciente alerta y estable?', noScore: true,
    items: [
      chk('edad', 'Edad ≥ 65 años', 'edad ≥ 65', 1, { head: '1. ¿Algún factor de riesgo alto?' }),
      chk('mec', 'Mecanismo peligroso', 'mecanismo peligroso', 1, { help: 'Caída desde ≥ 1 m o 5 escalones, carga axial (zambullida), accidente a > 100 km/h, vuelco o salir despedido, vehículo de motor recreativo, accidente de bicicleta.' }),
      chk('par', 'Parestesias en las extremidades', 'parestesias'),
      ch('bajo', '2. ¿Algún factor de bajo riesgo que permita explorar la movilidad?', [opt(0, 'Sí'), opt(0, 'No')], {
        noScore: true, show: (s) => !s.edad && !s.mec && !s.par,
        help: 'Colisión por alcance simple, sentado en urgencias, ha caminado en algún momento, dolor cervical de comienzo tardío o sin dolor en la línea media.'
      }),
      ch('rot', '3. ¿Gira activamente el cuello 45° a cada lado?', [opt(0, 'Sí'), opt(0, 'No')], { noScore: true, show: (s) => !s.edad && !s.mec && !s.par && s.bajo === 0 })
    ],
    interpret: (c) => {
      if (c.positives.length) return { level: 'warn', label: 'Imagen indicada', text: 'Factor de riesgo alto: prueba de imagen cervical.' };
      if (c.sel.bajo === 1) return { level: 'warn', label: 'Imagen indicada', text: 'Sin factores de bajo riesgo no se puede explorar la movilidad con seguridad: prueba de imagen.' };
      if (c.sel.rot === 1) return { level: 'warn', label: 'Imagen indicada', text: 'No gira el cuello 45° a cada lado: prueba de imagen.' };
      return { level: 'ok', label: 'No precisa imagen', text: 'Gira el cuello sin problema: se puede retirar la inmovilización sin pruebas.' };
    },
    copy: (c, r) => `Canadian C-Spine: ${plain(r.label)}${listed(c)}`,
    notes: ['Solo en adultos alerta (Glasgow 15) y estables tras un traumatismo. No aplicable en < 16 años, déficit neurológico o lesión vertebral previa.'],
    links: ['nexus'],
    source: [
      { text: 'Stiell IG, et al. The Canadian C-spine rule for radiography in alert and stable trauma patients. JAMA. 2001;286(15):1841-8.', url: doi('10.1001/jama.286.15.1841') }
    ]
  },

  // ---------------------------------------------------------------- Canadian Syncope Risk Score
  {
    id: 'csrs', updated: 'CMAJ 2016 · ESC 2018', name: 'Canadian Syncope', full: 'Canadian Syncope Risk Score (síncope en urgencias)',
    aka: ['sincope', 'síncope', 'desmayo', 'perdida de conocimiento', 'san francisco', 'csrs'],
    areas: ['urg', 'cv'], desc: 'Riesgo de evento grave a 30 días tras un síncope', noMax: true,
    items: [
      chk('vaso', 'Predisposición a síncope vasovagal (calor, gente, dolor, emoción, mucho tiempo de pie)', 'predisposición vasovagal', -1, { head: 'Clínica' }),
      chk('card', 'Antecedente de cardiopatía (coronaria, arritmia, IC o valvulopatía)', 'cardiopatía', 1),
      chk('pas', 'PAS < 90 o > 180 mmHg en algún momento en urgencias', 'PAS < 90 o > 180', 2),
      chk('trop', 'Troponina elevada (> percentil 99)', 'troponina elevada', 2, { head: 'Pruebas' }),
      chk('eje', 'Eje del QRS anormal (< −30° o > 100°)', 'eje anormal', 1),
      chk('qrs', 'QRS > 130 ms', 'QRS > 130 ms', 1),
      chk('qt', 'QTc > 480 ms', 'QTc > 480 ms', 2),
      ch('dx', 'Diagnóstico en urgencias', [opt(-2, 'Síncope vasovagal', null, 'vasovagal'), opt(0, 'Ni vasovagal ni cardiaco'), opt(2, 'Síncope cardiaco', null, 'cardiaco')])
    ],
    bands: [
      { max: -2, level: 'ok', label: 'Riesgo muy bajo (−3 a −2)', text: 'Evento grave a 30 días ≈ 0,4-0,7 %. Alta.' },
      { max: 0, level: 'ok', label: 'Riesgo bajo (−1 a 0)', text: 'Evento ≈ 1,2-1,9 %. Alta en la mayoría.' },
      { max: 3, level: 'warn', label: 'Riesgo medio (1-3)', text: 'Evento ≈ 3,1-8,1 %. Observación y valorar monitorización.' },
      { max: 5, level: 'high', label: 'Riesgo alto (4-5)', text: 'Evento ≈ 12,9-19,7 %. Monitorización e ingreso o unidad de síncope.' },
      { max: 11, level: 'bad', label: 'Riesgo muy alto (≥ 6)', text: 'Evento ≈ 28,9-83,6 %. Ingreso con monitorización.' }
    ],
    notes: [
      'Se puntúa al final de la valoración en urgencias (con ECG y troponina).',
      'La guía ESC 2018 de síncope pide no usar ninguna escala sola para decidir el alta. Se ha preferido a la San Francisco, cuya validación externa fue mala.'
    ],
    source: [
      { text: 'Thiruganasambandamoorthy V, et al. Development of the Canadian Syncope Risk Score to predict serious adverse events after emergency department assessment of syncope. CMAJ. 2016;188(12):E289-98.', url: doi('10.1503/cmaj.151469') },
      { text: 'Brignole M, et al. 2018 ESC Guidelines for the diagnosis and management of syncope. Eur Heart J. 2018;39(21):1883-948.', url: doi('10.1093/eurheartj/ehy037') }
    ]
  },

  // ---------------------------------------------------------------- Glasgow-Blatchford
  {
    id: 'gbs', updated: 'ESGE 2021', name: 'Glasgow-Blatchford', full: 'Glasgow-Blatchford (hemorragia digestiva alta)',
    aka: ['blatchford', 'hda', 'hemorragia digestiva', 'sangrado digestivo', 'melenas', 'hematemesis', 'gbs'],
    areas: ['urg'], desc: '¿Alta sin endoscopia urgente en la HDA?',
    items: [
      ch('sexo', 'Sexo', [opt(0, 'Hombre'), opt(0, 'Mujer')], { noScore: true }),
      ch('urea', 'Urea en sangre', [opt(0, '< 39 mg/dl (< 6,5 mmol/l)'), opt(2, '39-47 mg/dl (6,5-7,9)'), opt(3, '48-59 mg/dl (8-9,9)'), opt(4, '60-149 mg/dl (10-24,9)'), opt(6, '≥ 150 mg/dl (≥ 25)')], { s: 'urea' }),
      ch('hbh', 'Hemoglobina (g/dl)', [opt(0, '≥ 13'), opt(1, '12-12,9'), opt(3, '10-11,9'), opt(6, '< 10')], { s: 'Hb', show: (s) => s.sexo === 0 }),
      ch('hbm', 'Hemoglobina (g/dl)', [opt(0, '≥ 12'), opt(1, '10-11,9'), opt(6, '< 10')], { s: 'Hb', show: (s) => s.sexo === 1 }),
      ch('pas', 'Presión arterial sistólica (mmHg)', [opt(0, '≥ 110'), opt(1, '100-109'), opt(2, '90-99'), opt(3, '< 90')], { s: 'PAS' }),
      chk('fc', 'Frecuencia cardiaca ≥ 100 lpm', 'FC ≥ 100'),
      chk('melena', 'Melenas', 'melenas'),
      chk('sincope', 'Síncope', 'síncope', 2),
      chk('hepat', 'Hepatopatía (antecedente o datos clínicos/analíticos)', 'hepatopatía', 2),
      chk('ic', 'Insuficiencia cardiaca', 'IC', 2)
    ],
    bands: [
      { max: 1, level: 'ok', label: 'Riesgo muy bajo (0-1)', text: 'ESGE 2021: se puede dar el alta sin endoscopia urgente ni ingreso, con endoscopia ambulatoria.' },
      { max: 23, level: 'high', label: 'No es de bajo riesgo (≥ 2)', text: 'Ingreso y endoscopia en las primeras 24 h tras la reanimación. Cuanto más alta, más probable la necesidad de transfusión, endoscopia terapéutica o cirugía.' }
    ],
    notes: ['La urea se convierte así: mmol/l × 6 = mg/dl. No incluye la endoscopia (a diferencia del Rockall completo).'],
    source: [
      { text: 'Blatchford O, Murray WR, Blatchford M. A risk score to predict need for treatment for upper-gastrointestinal haemorrhage. Lancet. 2000;356(9238):1318-21.', url: doi('10.1016/S0140-6736(00)02816-6') },
      { text: 'Gralnek IM, et al. Endoscopic diagnosis and management of nonvariceal upper gastrointestinal hemorrhage (NVUGIH): ESGE Guideline – Update 2021. Endoscopy. 2021;53(3):300-32.', url: doi('10.1055/a-1369-5274') }
    ]
  },

  // ---------------------------------------------------------------- PESI
  {
    id: 'pesi', updated: 'ESC 2019', name: 'PESI', full: 'PESI (Pulmonary Embolism Severity Index)',
    aka: ['tep', 'embolia', 'tromboembolismo pulmonar', 'pronostico tep', 'mortalidad tep'],
    areas: ['urg', 'cv'], desc: 'Mortalidad a 30 días en el TEP', noMax: true,
    items: [
      num('edad', 'Edad', 'años', 18, 110, { dec: 0, add: true }),
      ch('sexo', 'Sexo', [opt(10, 'Hombre', null, 'hombre'), opt(0, 'Mujer')]),
      chk('cancer', 'Cáncer (activo o en los últimos 6 meses)', 'cáncer', 30),
      chk('ic', 'Insuficiencia cardiaca crónica', 'IC', 10),
      chk('pulm', 'Enfermedad pulmonar crónica', 'neumopatía', 10),
      chk('fc', 'Frecuencia cardiaca ≥ 110 lpm', 'FC ≥ 110', 20),
      chk('pas', 'PAS < 100 mmHg', 'PAS < 100', 30),
      chk('fr', 'Frecuencia respiratoria ≥ 30 rpm', 'FR ≥ 30', 20),
      chk('temp', 'Temperatura < 36 °C', 'Tª < 36', 20),
      chk('mental', 'Alteración del estado mental (desorientación, letargia, estupor, coma)', 'alteración mental', 60),
      chk('sat', 'SatO₂ < 90 % (con o sin oxígeno)', 'SatO₂ < 90 %', 20)
    ],
    bands: [
      { max: 65, level: 'ok', label: 'Clase I (≤ 65)', text: 'Riesgo muy bajo: mortalidad a 30 días 0-1,6 %.' },
      { max: 85, level: 'ok', label: 'Clase II (66-85)', text: 'Riesgo bajo: mortalidad 1,7-3,5 %.' },
      { max: 105, level: 'warn', label: 'Clase III (86-105)', text: 'Riesgo intermedio: mortalidad 3,2-7,1 %.' },
      { max: 125, level: 'high', label: 'Clase IV (106-125)', text: 'Riesgo alto: mortalidad 4,0-11,4 %.' },
      { max: 999, level: 'bad', label: 'Clase V (> 125)', text: 'Riesgo muy alto: mortalidad 10,0-24,5 %.' }
    ],
    copy: (c, r) => `PESI: ${c.score} puntos — ${r.label.replace(/ \(.*\)$/, '')} (${plain(r.text.split(':')[0])})`,
    notes: ['Clases I-II = TEP de riesgo bajo (ESC 2019): valora tratamiento ambulatorio o alta precoz si no hay disfunción del ventrículo derecho ni otros problemas (Hestia).'],
    links: ['spesi', 'wells-tep'],
    source: [
      { text: 'Aujesky D, et al. Derivation and validation of a prognostic model for pulmonary embolism. Am J Respir Crit Care Med. 2005;172(8):1041-6.', url: doi('10.1164/rccm.200506-862OC') },
      { text: 'Konstantinides SV, et al. 2019 ESC Guidelines for the diagnosis and management of acute pulmonary embolism. Eur Heart J. 2020;41(4):543-603.', url: doi('10.1093/eurheartj/ehz405') }
    ]
  },

  // ---------------------------------------------------------------- sPESI
  {
    id: 'spesi', updated: 'ESC 2019', name: 'sPESI', full: 'PESI simplificado (sPESI)',
    aka: ['tep', 'embolia', 'tromboembolismo pulmonar', 'pesi simplificado', 'pronostico tep'],
    areas: ['urg', 'cv'], desc: 'Mortalidad a 30 días en el TEP (versión corta)',
    items: [
      chk('edad', 'Edad > 80 años', 'edad > 80'),
      chk('cancer', 'Cáncer (activo o en los últimos 6 meses)', 'cáncer'),
      chk('cp', 'Enfermedad cardiopulmonar crónica (IC o neumopatía crónica)', 'cardiopulmonar crónica'),
      chk('fc', 'Frecuencia cardiaca ≥ 110 lpm', 'FC ≥ 110'),
      chk('pas', 'PAS < 100 mmHg', 'PAS < 100'),
      chk('sat', 'SatO₂ < 90 %', 'SatO₂ < 90 %')
    ],
    bands: [
      { max: 0, level: 'ok', label: 'Riesgo bajo (0)', text: 'Mortalidad a 30 días ≈ 1,0 %. Valora tratamiento ambulatorio o alta precoz (ESC 2019).' },
      { max: 6, level: 'bad', label: 'Riesgo alto (≥ 1)', text: 'Mortalidad ≈ 10,9 %. Ingreso; valora la función del ventrículo derecho y la troponina (riesgo intermedio-bajo o intermedio-alto).' }
    ],
    links: ['pesi'],
    source: [
      { text: 'Jiménez D, et al. Simplification of the Pulmonary Embolism Severity Index for prognostication in patients with acute symptomatic pulmonary embolism. Arch Intern Med. 2010;170(15):1383-9.', url: doi('10.1001/archinternmed.2010.199') },
      { text: 'Konstantinides SV, et al. 2019 ESC Guidelines for the diagnosis and management of acute pulmonary embolism. Eur Heart J. 2020;41(4):543-603.', url: doi('10.1093/eurheartj/ehz405') }
    ]
  },

  // ---------------------------------------------------------------- Ottawa HSA
  {
    id: 'ottawa-hsa', updated: 'Perry 2013 · CMAJ 2017', name: 'Ottawa HSA', full: 'Regla de Ottawa para la hemorragia subaracnoidea',
    aka: ['cefalea', 'dolor de cabeza', 'hsa', 'hemorragia subaracnoidea', 'trueno', 'aneurisma', 'ottawa'],
    areas: ['urg'], desc: 'Cefalea aguda intensa: ¿descartar HSA?', noScore: true,
    items: [
      chk('edad', 'Edad ≥ 40 años', 'edad ≥ 40', 1, { head: 'Marca lo que tenga' }),
      chk('cuello', 'Dolor o rigidez de cuello', 'dolor/rigidez de cuello'),
      chk('pc', 'Pérdida de conciencia presenciada', 'pérdida de conciencia'),
      chk('esfuerzo', 'Comienzo durante un esfuerzo', 'comienzo con esfuerzo'),
      chk('trueno', 'Cefalea en trueno (máxima intensidad al instante)', 'cefalea en trueno'),
      chk('flex', 'Limitación de la flexión del cuello en la exploración', 'flexión limitada')
    ],
    interpret: (c) => (c.positives.length
      ? { level: 'bad', label: 'No se puede descartar HSA', text: 'Cumple algún criterio: TC craneal (si es en las primeras 6 h y es normal, se descarta; si no, valora punción lumbar o angio-TC).' }
      : { level: 'ok', label: 'HSA descartada por la regla', text: 'Ningún criterio: sensibilidad ≈ 100 %. No precisa más pruebas para descartar HSA.' }),
    copy: (c, r) => `Regla de Ottawa HSA: ${plain(r.label)}${listed(c)}`,
    notes: [
      'Solo para personas alerta de ≥ 15 años con cefalea nueva e intensa, no traumática, que llega al máximo en ≤ 1 h.',
      'No se aplica si hay déficit neurológico nuevo, aneurisma, HSA o tumor cerebral previos, o cefaleas parecidas repetidas (≥ 3 en ≥ 6 meses).'
    ],
    source: [
      { text: 'Perry JJ, et al. Clinical decision rules to rule out subarachnoid hemorrhage for acute headache. JAMA. 2013;310(12):1248-55.', url: doi('10.1001/jama.2013.278018') },
      { text: 'Perry JJ, et al. Validation of the Ottawa Subarachnoid Hemorrhage Rule in patients with acute headache. CMAJ. 2017;189(45):E1379-85.', url: doi('10.1503/cmaj.170072') }
    ]
  },

  // ---------------------------------------------------------------- Alvarado
  {
    id: 'alvarado', updated: 'Alvarado 1986 · WSES 2020', name: 'Alvarado', full: 'Escala de Alvarado (apendicitis aguda)',
    aka: ['apendicitis', 'apendice', 'dolor abdominal', 'fosa iliaca derecha', 'fid', 'mantrels'],
    areas: ['urg', 'ap'], desc: 'Probabilidad de apendicitis (0-10)',
    items: [
      chk('mig', 'Dolor que migra a la fosa ilíaca derecha', 'migración del dolor', 1, { head: 'Síntomas' }),
      chk('anor', 'Anorexia', 'anorexia'),
      chk('nau', 'Náuseas o vómitos', 'náuseas/vómitos'),
      chk('dolor', 'Dolor a la palpación en la fosa ilíaca derecha', 'dolor en FID', 2, { head: 'Exploración' }),
      chk('reb', 'Rebote (Blumberg)', 'rebote'),
      chk('temp', 'Temperatura ≥ 37,3 °C', 'Tª ≥ 37,3'),
      chk('leuco', 'Leucocitos > 10.000/mm³', 'leucocitosis', 2, { head: 'Analítica' }),
      chk('desv', 'Neutrófilos > 75 % (desviación izquierda)', 'neutrofilia')
    ],
    bands: [
      { max: 4, level: 'ok', label: 'Poco probable (0-4)', text: 'Apendicitis poco probable. Reevalúa si persiste el dolor.' },
      { max: 6, level: 'warn', label: 'Posible (5-6)', text: 'Observación y prueba de imagen (ecografía).' },
      { max: 8, level: 'high', label: 'Probable (7-8)', text: 'Valoración por cirugía.' },
      { max: 10, level: 'bad', label: 'Muy probable (9-10)', text: 'Valoración quirúrgica.' }
    ],
    notes: ['Sirve sobre todo para descartar (≤ 4). La guía WSES 2020 prefiere AIR o AAS para clasificar y pide imagen en los casos intermedios. En niños usa el Pediatric Appendicitis Score.'],
    links: ['pas'],
    source: [
      { text: 'Alvarado A. A practical score for the early diagnosis of acute appendicitis. Ann Emerg Med. 1986;15(5):557-64.', url: doi('10.1016/S0196-0644(86)80993-3') },
      { text: 'Di Saverio S, et al. Diagnosis and treatment of acute appendicitis: 2020 update of the WSES Jerusalem guidelines. World J Emerg Surg. 2020;15(1):27.', url: doi('10.1186/s13017-020-00306-3') }
    ]
  },

  // ---------------------------------------------------------------- CIWA-Ar
  {
    id: 'ciwa', updated: 'Sullivan 1989', name: 'CIWA-Ar', full: 'CIWA-Ar (síndrome de abstinencia alcohólica)',
    aka: ['abstinencia', 'alcohol', 'delirium tremens', 'deprivacion', 'ciwa', 'alcoholico'],
    areas: ['urg', 'sm'], desc: 'Gravedad de la abstinencia alcohólica (0-67)', parts: 'none',
    items: [
      ch('nau', 'Náuseas y vómitos', n07, { grid: 'num', help: '0 nada · 1 náuseas leves sin vómitos · 4 náuseas intermitentes con arcadas · 7 náuseas constantes y vómitos frecuentes' }),
      ch('tem', 'Temblor (brazos extendidos, dedos separados)', n07, { grid: 'num', help: '0 nada · 1 no visible, se nota al tocar · 4 moderado con los brazos extendidos · 7 intenso aun sin extenderlos' }),
      ch('sud', 'Sudoración', n07, { grid: 'num', help: '0 nada · 1 apenas, palmas húmedas · 4 gotas en la frente · 7 empapado' }),
      ch('ans', 'Ansiedad', n07, { grid: 'num', help: '0 tranquilo · 1 algo ansioso · 4 bastante ansioso o en guardia · 7 como en una crisis de pánico' }),
      ch('agi', 'Agitación', n07, { grid: 'num', help: '0 normal · 1 algo más activo de lo normal · 4 inquieto, se mueve mucho · 7 no para quieto o va de un lado a otro' }),
      ch('tac', 'Alteraciones del tacto (picor, hormigueo, quemazón, «bichos» en la piel)', n07, { grid: 'num', help: '0 nada · 1 muy leves · 2 leves · 3 moderadas · 4 alucinaciones moderadas · 5 intensas · 6 muy intensas · 7 continuas' }),
      ch('aud', 'Alteraciones del oído (ruidos que molestan o asustan, oír cosas)', n07, { grid: 'num', help: '0 nada · 1 muy leves · 2 leves · 3 moderadas · 4 alucinaciones moderadas · 5 intensas · 6 muy intensas · 7 continuas' }),
      ch('vis', 'Alteraciones de la vista (luz que molesta, colores distintos, ver cosas)', n07, { grid: 'num', help: '0 nada · 1 muy leves · 2 leves · 3 moderadas · 4 alucinaciones moderadas · 5 intensas · 6 muy intensas · 7 continuas' }),
      ch('cef', 'Cefalea o sensación de presión en la cabeza', n07, { grid: 'num', help: '0 nada · 1 muy leve · 2 leve · 3 moderada · 4 bastante intensa · 5 intensa · 6 muy intensa · 7 extrema' }),
      ch('ori', 'Orientación', [opt(0, 'Orientado, suma bien de forma seguida'), opt(1, 'No suma seguido o duda de la fecha'), opt(2, 'Se equivoca de fecha en ≤ 2 días'), opt(3, 'Se equivoca de fecha en > 2 días'), opt(4, 'Desorientado en lugar o persona')])
    ],
    bands: [
      { max: 9, level: 'ok', label: 'Abstinencia leve (≤ 9)', text: 'Suele no necesitar fármacos. Reevalúa cada 4-8 h.' },
      { max: 15, level: 'warn', label: 'Abstinencia moderada (10-15)', text: 'Benzodiacepinas según síntomas. Reevalúa cada 1-2 h hasta < 10.' },
      { max: 67, level: 'bad', label: 'Abstinencia grave (≥ 16)', text: 'Alto riesgo de convulsiones y delirium tremens: tratamiento con benzodiacepinas, vigilancia estrecha y valorar ingreso (> 20: muy alto riesgo).' }
    ],
    notes: [
      'Necesita que el paciente pueda comunicarse. No sirve para diagnosticar: otros cuadros (infección, hipoglucemia, TCE, otras drogas) dan síntomas parecidos.',
      'Algunos protocolos ponen el primer corte en 8. Añade tiamina antes de la glucosa.'
    ],
    source: [
      { text: 'Sullivan JT, et al. Assessment of alcohol withdrawal: the revised Clinical Institute Withdrawal Assessment for Alcohol scale (CIWA-Ar). Br J Addict. 1989;84(11):1353-7.', url: doi('10.1111/j.1360-0443.1989.tb00737.x') }
    ]
  },

  // ---------------------------------------------------------------- RACE
  {
    id: 'race', updated: 'Pérez de la Ossa 2014', name: 'RACE', full: 'Escala RACE (oclusión de gran vaso en el ictus)',
    aka: ['ictus', 'codigo ictus', 'stroke', 'oclusion de gran vaso', 'trombectomia', 'prehospitalaria', '061'],
    areas: ['urg'], desc: 'Sospecha de oclusión de gran vaso fuera del hospital (0-9)', parts: 'none',
    items: [
      ch('lado', 'Lado de la debilidad', [opt(0, 'Derecho (valora afasia)'), opt(0, 'Izquierdo (valora agnosia)')], { noScore: true }),
      ch('facial', 'Parálisis facial', [opt(0, 'Ausente'), opt(1, 'Leve (asimetría ligera)'), opt(2, 'Moderada o grave (parálisis completa de un lado)')]),
      ch('brazo', 'Brazo (sostenerlo levantado)', [opt(0, 'Normal o leve (aguanta > 10 s)'), opt(1, 'Moderada (cae antes de 10 s)'), opt(2, 'Grave (no lo levanta contra la gravedad)')]),
      ch('pierna', 'Pierna (sostenerla levantada)', [opt(0, 'Normal o leve (aguanta > 5 s)'), opt(1, 'Moderada (cae antes de 5 s)'), opt(2, 'Grave (no la levanta contra la gravedad)')]),
      ch('mirada', 'Desviación de la mirada y la cabeza', [opt(0, 'Ausente'), opt(1, 'Presente (ojos o cabeza desviados a un lado)')]),
      ch('afasia', 'Afasia: «cierre los ojos» y «cierre el puño»', [opt(0, 'Hace las dos órdenes'), opt(1, 'Hace una'), opt(2, 'No hace ninguna')], { show: (s) => s.lado === 0 }),
      ch('agnosia', 'Agnosia: «¿de quién es este brazo?» y «¿puede mover el brazo?»', [opt(0, 'Reconoce el brazo y el déficit'), opt(1, 'No reconoce uno de los dos'), opt(2, 'No reconoce ninguno')], { show: (s) => s.lado === 1 })
    ],
    bands: [
      { max: 4, level: 'warn', label: 'Gran vaso poco probable (0-4)', text: 'Sigue el código ictus: traslado al hospital de referencia más cercano.' },
      { max: 9, level: 'bad', label: 'Sospecha de oclusión de gran vaso (≥ 5)', text: 'Activa el código ictus y valora traslado directo a un centro con trombectomía según el protocolo de tu comunidad.' }
    ],
    notes: ['Con ≥ 5: sensibilidad ≈ 85 % y especificidad ≈ 68 % para oclusión de gran vaso.'],
    links: ['nihss'],
    source: [
      { text: 'Pérez de la Ossa N, et al. Design and validation of a prehospital stroke scale to predict large arterial occlusion: the rapid arterial occlusion evaluation scale. Stroke. 2014;45(1):87-91.', url: doi('10.1161/STROKEAHA.113.003071') }
    ]
  },

  // ---------------------------------------------------------------- Rankin modificada
  {
    id: 'rankin', updated: 'van Swieten 1988', name: 'Rankin modificada', full: 'Escala de Rankin modificada (mRS)',
    aka: ['mrs', 'rankin', 'ictus', 'discapacidad', 'situacion basal', 'dependencia'],
    areas: ['urg', 'ger'], desc: 'Grado de discapacidad o situación previa (0-5)', parts: 'none',
    items: [ch('mrs', 'Situación del paciente', [
      opt(0, '0 · Sin síntomas'),
      opt(1, '1 · Sin discapacidad importante', 'Tiene síntomas pero hace sus tareas y actividades habituales.'),
      opt(2, '2 · Discapacidad leve', 'No hace todo lo de antes, pero se vale por sí mismo.'),
      opt(3, '3 · Discapacidad moderada', 'Necesita algo de ayuda, pero camina sin ayuda.'),
      opt(4, '4 · Discapacidad moderadamente grave', 'No camina sin ayuda ni atiende sus necesidades sin ayuda.'),
      opt(5, '5 · Discapacidad grave', 'Encamado, incontinente, necesita cuidados continuos.')])],
    bands: [
      { max: 1, level: 'ok', label: 'Independiente (0-1)', text: '' },
      { max: 2, level: 'ok', label: 'Discapacidad leve (2)', text: 'Independiente para las actividades básicas.' },
      { max: 3, level: 'warn', label: 'Discapacidad moderada (3)', text: '' },
      { max: 5, level: 'bad', label: 'Dependiente (4-5)', text: '' }
    ],
    copy: (c, r) => `Rankin modificada: ${c.score} — ${plain(r.label)}`,
    notes: ['En el código ictus se pregunta por la situación previa: con Rankin ≤ 2 la persona suele ser candidata a tratamiento de reperfusión.'],
    source: [
      { text: 'van Swieten JC, et al. Interobserver agreement for the assessment of handicap in stroke patients. Stroke. 1988;19(5):604-7.', url: doi('10.1161/01.str.19.5.604') }
    ]
  },

  // ---------------------------------------------------------------- RASS
  {
    id: 'rass', updated: 'Sessler 2002', name: 'RASS', full: 'Richmond Agitation-Sedation Scale',
    aka: ['sedacion', 'agitacion', 'richmond', 'nivel de sedacion', 'paliativos', 'delirium'],
    areas: ['urg', 'ger'], desc: 'Nivel de agitación o sedación (+4 a −5)', parts: 'none',
    items: [ch('rass', 'Observa 30 s; si no está alerta, háblale y después estímulo físico', [
      opt(4, '+4 · Combativo', 'Violento, peligro inmediato para el personal.'),
      opt(3, '+3 · Muy agitado', 'Se arranca tubos o catéteres; agresivo.'),
      opt(2, '+2 · Agitado', 'Movimientos frecuentes sin propósito; lucha con el respirador.'),
      opt(1, '+1 · Inquieto', 'Ansioso, pero sin movimientos agresivos.'),
      opt(0, '0 · Alerta y tranquilo'),
      opt(-1, '−1 · Somnoliento', 'No del todo alerta; se mantiene despierto > 10 s al llamarle.'),
      opt(-2, '−2 · Sedación ligera', 'Se despierta brevemente con la voz (contacto visual < 10 s).'),
      opt(-3, '−3 · Sedación moderada', 'Se mueve o abre los ojos con la voz, sin contacto visual.'),
      opt(-4, '−4 · Sedación profunda', 'No responde a la voz; se mueve o abre los ojos con estímulo físico.'),
      opt(-5, '−5 · No despertable', 'No responde a la voz ni al estímulo físico.')])],
    bands: [
      { max: -4, level: 'bad', label: 'Sedación profunda (−4 a −5)', text: '' },
      { max: -3, level: 'high', label: 'Sedación moderada (−3)', text: '' },
      { max: -1, level: 'warn', label: 'Sedación ligera (−1 a −2)', text: '' },
      { max: 0, level: 'ok', label: 'Alerta y tranquilo (0)', text: '' },
      { max: 1, level: 'warn', label: 'Inquieto (+1)', text: '' },
      { max: 4, level: 'bad', label: 'Agitado o combativo (+2 a +4)', text: '' }
    ],
    copy: (c) => `RASS: ${c.score > 0 ? '+' : ''}${String(c.score).replace('-', '−')} (${c.optText('rass').replace(/^.*· /, '').toLowerCase()})`,
    notes: ['En sedación paliativa el objetivo suele ser −2 a −4. Con RASS ≥ −3 se puede valorar el delirium (4AT, CAM).'],
    links: ['4at'],
    source: [
      { text: 'Sessler CN, et al. The Richmond Agitation-Sedation Scale: validity and reliability in adult intensive care unit patients. Am J Respir Crit Care Med. 2002;166(10):1338-44.', url: doi('10.1164/rccm.2107138') }
    ]
  },

  // ================================================================ PEDIATRÍA
  // ---------------------------------------------------------------- PECARN
  {
    id: 'pecarn', updated: 'Kuppermann 2009', name: 'PECARN TCE', full: 'Regla PECARN (traumatismo craneal en niños)',
    aka: ['tce', 'traumatismo craneal', 'golpe en la cabeza', 'niño', 'tc craneal', 'tac', 'pediatrico', 'cabeza'],
    areas: ['ped', 'urg'], desc: '¿TC craneal en el TCE leve del niño (Glasgow 14-15)?', noScore: true,
    items: [
      ch('edad', 'Edad', [opt(0, 'Menor de 2 años'), opt(0, '2 años o más')], { noScore: true }),
      chk('a_gcs', 'Glasgow ≤ 14 u otros signos de alteración mental', 'alteración mental/GCS ≤ 14', 1, { head: 'Riesgo alto', show: (s) => s.edad === 0, help: 'Agitación, somnolencia, preguntas repetitivas o respuesta lenta.' }),
      chk('a_frac', 'Fractura craneal palpable', 'fractura palpable', 1, { show: (s) => s.edad === 0 }),
      chk('a_hem', 'Hematoma del cuero cabelludo no frontal (occipital, parietal o temporal)', 'hematoma no frontal', 1, { head: 'Riesgo intermedio', show: (s) => s.edad === 0 }),
      chk('a_pc', 'Pérdida de conciencia ≥ 5 s', 'pérdida de conciencia ≥ 5 s', 1, { show: (s) => s.edad === 0 }),
      chk('a_mec', 'Mecanismo grave', 'mecanismo grave', 1, { show: (s) => s.edad === 0, help: 'Accidente de tráfico con salida despedido, vuelco o fallecido; peatón o ciclista sin casco atropellado; caída > 0,9 m; golpe con objeto a gran velocidad.' }),
      chk('a_normal', 'No se comporta con normalidad según los padres', 'no actúa con normalidad', 1, { show: (s) => s.edad === 0 }),
      chk('b_gcs', 'Glasgow ≤ 14 u otros signos de alteración mental', 'alteración mental/GCS ≤ 14', 1, { head: 'Riesgo alto', show: (s) => s.edad === 1, help: 'Agitación, somnolencia, preguntas repetitivas o respuesta lenta.' }),
      chk('b_base', 'Signos de fractura de la base del cráneo', 'signos de fractura de base', 1, { show: (s) => s.edad === 1 }),
      chk('b_pc', 'Pérdida de conciencia (cualquiera)', 'pérdida de conciencia', 1, { head: 'Riesgo intermedio', show: (s) => s.edad === 1 }),
      chk('b_vom', 'Vómitos', 'vómitos', 1, { show: (s) => s.edad === 1 }),
      chk('b_mec', 'Mecanismo grave', 'mecanismo grave', 1, { show: (s) => s.edad === 1, help: 'Accidente de tráfico con salida despedido, vuelco o fallecido; peatón o ciclista sin casco atropellado; caída > 1,5 m; golpe con objeto a gran velocidad.' }),
      chk('b_cef', 'Cefalea intensa', 'cefalea intensa', 1, { show: (s) => s.edad === 1 })
    ],
    interpret: (c) => {
      const young = c.sel.edad === 0;
      if (has(c, 'a_gcs', 'a_frac', 'b_gcs', 'b_base')) return { level: 'bad', label: 'TC recomendada', text: `Riesgo de lesión cerebral importante ≈ ${young ? '4,4' : '4,3'} %.` };
      if (has(c, 'a_hem', 'a_pc', 'a_mec', 'a_normal', 'b_pc', 'b_vom', 'b_mec', 'b_cef')) {
        return { level: 'warn', label: 'Observación o TC', text: 'Riesgo ≈ 0,9 %. Decide según cuántos hallazgos tenga, si empeora en la observación, la experiencia, la preferencia de los padres' + (young ? ' y la edad (< 3 meses: más a favor de la TC).' : '.') };
      }
      return { level: 'ok', label: 'No precisa TC', text: `Riesgo muy bajo (< ${young ? '0,02' : '0,05'} %). Alta con hoja de signos de alarma.` };
    },
    copy: (c, r) => `PECARN (${c.sel.edad === 0 ? '< 2 años' : '≥ 2 años'}): ${plain(r.label)}${listed(c)}`,
    notes: ['Solo en TCE leve (Glasgow 14-15) en las primeras 24 h. No aplicable en lesiones penetrantes, tumor o derivación ventricular, coagulopatía o TC hecha antes.'],
    source: [
      { text: 'Kuppermann N, et al. Identification of children at very low risk of clinically-important brain injuries after head trauma: a prospective cohort study. Lancet. 2009;374(9696):1160-70.', url: doi('10.1016/S0140-6736(09)61558-0') }
    ]
  },

  // ---------------------------------------------------------------- Pediatric Appendicitis Score
  {
    id: 'pas', updated: 'Samuel 2002', name: 'Pediatric Appendicitis Score', full: 'Pediatric Appendicitis Score (PAS, Samuel)',
    aka: ['apendicitis', 'apendice', 'dolor abdominal', 'niño', 'fosa iliaca derecha', 'samuel'],
    areas: ['ped', 'urg'], desc: 'Probabilidad de apendicitis en niños (0-10)',
    items: [
      chk('tos', 'Dolor en fosa ilíaca derecha al toser, saltar o a la percusión', 'dolor al toser/saltar', 2),
      chk('anor', 'Anorexia', 'anorexia'),
      chk('fiebre', 'Fiebre ≥ 38 °C', 'fiebre'),
      chk('nau', 'Náuseas o vómitos', 'náuseas/vómitos'),
      chk('fid', 'Dolor a la palpación en la fosa ilíaca derecha', 'dolor en FID', 2),
      chk('leuco', 'Leucocitos > 10.000/mm³', 'leucocitosis'),
      chk('neut', 'Neutrófilos > 7.500/mm³', 'neutrofilia'),
      chk('mig', 'Dolor que migra a la fosa ilíaca derecha', 'migración del dolor')
    ],
    bands: [
      { max: 3, level: 'ok', label: 'Riesgo bajo (≤ 3)', text: 'Apendicitis poco probable: observación o alta con signos de alarma.' },
      { max: 6, level: 'warn', label: 'Indeterminado (4-6)', text: 'Ecografía y/u observación con reevaluación.' },
      { max: 10, level: 'bad', label: 'Riesgo alto (≥ 7)', text: 'Valoración por cirugía pediátrica.' }
    ],
    source: [
      { text: 'Samuel M. Pediatric appendicitis score. J Pediatr Surg. 2002;37(6):877-81.', url: doi('10.1053/jpsu.2002.32893') }
    ]
  },

  // ---------------------------------------------------------------- Pulmonary Score
  {
    id: 'pulmonary', updated: 'GEMA 5.4 (2024)', name: 'Pulmonary Score', full: 'Pulmonary Score (crisis de asma en niños)',
    aka: ['asma', 'crisis asmatica', 'broncoespasmo', 'sibilancias', 'niño', 'pulmonary', 'gema'],
    areas: ['ped', 'urg', 'ap'], desc: 'Gravedad de la crisis de asma (0-9) y SatO₂',
    items: [
      ch('edad', 'Edad', [opt(0, 'Menor de 6 años'), opt(0, '6 años o más')], { noScore: true }),
      ch('fr6', 'Frecuencia respiratoria (rpm)', [opt(0, '≤ 30'), opt(1, '31-45'), opt(2, '46-60'), opt(3, '> 60')], { s: 'FR', show: (s) => s.edad === 0 }),
      ch('frm', 'Frecuencia respiratoria (rpm)', [opt(0, '≤ 20'), opt(1, '21-35'), opt(2, '36-50'), opt(3, '> 50')], { s: 'FR', show: (s) => s.edad === 1 }),
      ch('sib', 'Sibilancias', [opt(0, 'No'), opt(1, 'Final de la espiración (con fonendo)'), opt(2, 'Toda la espiración (con fonendo)'), opt(3, 'Inspiración y espiración, sin fonendo', 'Si no hay sibilancias porque apenas entra aire, puntúa 3.')], { s: 'sibilancias' }),
      ch('musc', 'Uso del esternocleidomastoideo', [opt(0, 'No'), opt(1, 'Incremento leve'), opt(2, 'Aumentado'), opt(3, 'Actividad máxima')], { s: 'ECM' }),
      ch('sat', 'SatO₂ (aire ambiente)', [opt(0, 'No medida'), opt(0, '> 94 %'), opt(0, '91-94 %'), opt(0, '< 91 %')], { noScore: true, def: 0 })
    ],
    interpret: (c) => {
      const byScore = c.score <= 3 ? 0 : c.score <= 6 ? 1 : 2;
      const bySat = c.sel.sat === 3 ? 2 : c.sel.sat === 2 ? 1 : 0;
      const g = Math.max(byScore, bySat);
      const out = [
        { level: 'ok', label: 'Crisis leve', text: 'Salbutamol inhalado con cámara (2-4 pulsaciones, hasta 3 tandas en 1 h). Valora corticoide oral si no responde.' },
        { level: 'warn', label: 'Crisis moderada', text: 'Salbutamol con cámara o nebulizado, corticoide sistémico y oxígeno si SatO₂ < 94 %. Reevalúa a los 15-20 min.' },
        { level: 'bad', label: 'Crisis grave', text: 'Oxígeno, salbutamol + bromuro de ipratropio nebulizados, corticoide sistémico. Valora derivación hospitalaria o UCI.' }
      ][g];
      return { ...out, text: (bySat > byScore ? 'La SatO₂ indica más gravedad que la puntuación: manda la más grave. ' : '') + out.text };
    },
    cuts: [
      { level: 'ok', label: 'Leve: 0-3 puntos o SatO₂ > 94 %', text: '' },
      { level: 'warn', label: 'Moderada: 4-6 puntos o SatO₂ 91-94 %', text: '' },
      { level: 'bad', label: 'Grave: 7-9 puntos o SatO₂ < 91 %', text: 'Si no coinciden, se toma la más grave.' }
    ],
    copy: (c, r) => `Pulmonary Score: ${c.score} ${c.score === 1 ? 'punto' : 'puntos'}${c.sel.sat ? `, SatO₂ ${c.optText('sat')}` : ''} — ${plain(r.label)}`,
    source: [
      { text: 'Smith SR, Baty JD, Hodge D 3rd. Validation of the pulmonary score: an asthma severity score for children. Acad Emerg Med. 2002;9(2):99-104.', url: doi('10.1197/aemj.9.2.99') },
      { text: 'GEMA 5.4. Guía Española para el Manejo del Asma. 2024.', url: 'https://www.gemasma.com' }
    ]
  },

  // ---------------------------------------------------------------- Escala clínica de deshidratación
  {
    id: 'cds', updated: 'Friedman 2004', name: 'Deshidratación (CDS)', full: 'Clinical Dehydration Scale (gastroenteritis en niños)',
    aka: ['deshidratacion', 'gastroenteritis', 'diarrea', 'vomitos', 'niño', 'lactante', 'cds', 'friedman'],
    areas: ['ped', 'ap', 'urg'], desc: 'Grado de deshidratación de 1 a 36 meses (0-8)', parts: 'none',
    items: [
      ch('asp', 'Aspecto general', [opt(0, 'Normal'), opt(1, 'Sediento, inquieto o letárgico pero irritable al tocarle'), opt(2, 'Somnoliento, hipotónico, frío o sudoroso (± comatoso)')]),
      ch('ojos', 'Ojos', [opt(0, 'Normales'), opt(1, 'Algo hundidos'), opt(2, 'Muy hundidos')]),
      ch('muc', 'Mucosas (lengua)', [opt(0, 'Húmedas'), opt(1, 'Pegajosas'), opt(2, 'Secas')]),
      ch('lag', 'Lágrimas', [opt(0, 'Presentes'), opt(1, 'Disminuidas'), opt(2, 'Ausentes')])
    ],
    bands: [
      { max: 0, level: 'ok', label: 'Sin deshidratación (0)', text: 'Pérdida < 3 %. Rehidratación oral en casa.' },
      { max: 4, level: 'warn', label: 'Deshidratación leve-moderada (1-4)', text: 'Pérdida 3-6 %. Solución de rehidratación oral en pequeñas tomas; observa la tolerancia.' },
      { max: 8, level: 'bad', label: 'Deshidratación moderada-grave (5-8)', text: 'Pérdida ≥ 6 %. Valora rehidratación intravenosa o por sonda y derivación.' }
    ],
    source: [
      { text: 'Friedman JN, Goldman RD, Srivastava R, Parkin PC. Development of a clinical dehydration scale for use in children between 1 and 36 months of age. J Pediatr. 2004;145(2):201-7.', url: doi('10.1016/j.jpeds.2004.05.035') }
    ]
  },

  // ================================================================ ATENCIÓN PRIMARIA
  // ---------------------------------------------------------------- FINDRISC
  {
    id: 'findrisc', updated: 'Lindström 2003 · validación española 2012', name: 'FINDRISC', full: 'FINDRISC (riesgo de diabetes tipo 2)',
    aka: ['diabetes', 'dm2', 'riesgo de diabetes', 'prediabetes', 'cribado diabetes', 'findrisk'],
    areas: ['ap', 'cv'], desc: 'Riesgo de diabetes tipo 2 a 10 años (0-26)',
    items: [
      ch('sexo', 'Sexo', [opt(0, 'Hombre'), opt(0, 'Mujer')], { noScore: true }),
      ch('edad', 'Edad', [opt(0, '< 45 años'), opt(2, '45-54 años'), opt(3, '55-64 años'), opt(4, '> 64 años')], { s: 'edad' }),
      ch('imc', 'IMC (kg/m²)', [opt(0, '< 25'), opt(1, '25-30'), opt(3, '> 30')], { s: 'IMC' }),
      ch('cinh', 'Perímetro de cintura', [opt(0, '< 94 cm'), opt(3, '94-102 cm'), opt(4, '> 102 cm')], { s: 'cintura', show: (s) => s.sexo === 0 }),
      ch('cinm', 'Perímetro de cintura', [opt(0, '< 80 cm'), opt(3, '80-88 cm'), opt(4, '> 88 cm')], { s: 'cintura', show: (s) => s.sexo === 1 }),
      ch('act', '¿Hace al menos 30 min de actividad física al día?', [opt(0, 'Sí'), opt(2, 'No', null, 'sedentarismo')]),
      ch('fruta', '¿Come fruta, verdura u hortalizas todos los días?', [opt(0, 'Sí'), opt(1, 'No', null, 'poca fruta/verdura')]),
      ch('hta', '¿Toma medicación para la tensión?', [opt(0, 'No'), opt(2, 'Sí', null, 'antihipertensivos')]),
      ch('glu', '¿Le han encontrado alguna vez la glucosa alta? (análisis, enfermedad, embarazo)', [opt(0, 'No'), opt(5, 'Sí', null, 'glucemia alta previa')]),
      ch('fam', '¿Algún familiar con diabetes?', [opt(0, 'No'), opt(3, 'Abuelos, tíos o primos hermanos', null, 'familiares de 2.º grado'), opt(5, 'Padres, hermanos o hijos', null, 'familiares de 1.er grado')])
    ],
    bands: [
      { max: 6, level: 'ok', label: 'Riesgo bajo (< 7)', text: '≈ 1 de cada 100 desarrollará diabetes en 10 años.' },
      { max: 11, level: 'ok', label: 'Riesgo ligeramente elevado (7-11)', text: '≈ 1 de cada 25. Consejo sobre dieta y ejercicio.' },
      { max: 14, level: 'warn', label: 'Riesgo moderado (12-14)', text: '≈ 1 de cada 6. Pide glucemia basal o HbA1c y refuerza estilo de vida.' },
      { max: 20, level: 'high', label: 'Riesgo alto (15-20)', text: '≈ 1 de cada 3. Glucemia basal o HbA1c para descartar diabetes o prediabetes.' },
      { max: 26, level: 'bad', label: 'Riesgo muy alto (> 20)', text: '≈ 1 de cada 2. Glucemia basal o HbA1c.' }
    ],
    copy: (c, r) => `FINDRISC: ${c.score} puntos — ${plain(r.label)}`,
    notes: ['En España suele usarse ≥ 15 como corte para pedir analítica (validación española: ≥ 13-15 según el estudio).'],
    source: [
      { text: 'Lindström J, Tuomilehto J. The diabetes risk score: a practical tool to predict type 2 diabetes risk. Diabetes Care. 2003;26(3):725-31.', url: doi('10.2337/diacare.26.3.725') },
      { text: 'Soriguer F, et al. Validación del FINDRISC (FINnish Diabetes RIsk SCore) para la predicción del riesgo de diabetes tipo 2 en una población del sur de España. Estudio Pizarra. Med Clin (Barc). 2012;138(9):371-6.', url: pm('Soriguer Validación del FINDRISC Estudio Pizarra Med Clin 2012') }
    ]
  },

  // ---------------------------------------------------------------- AUDIT-C
  {
    id: 'auditc', updated: 'Bush 1998 · cortes PAPPS', name: 'AUDIT-C', full: 'AUDIT-C (consumo de riesgo de alcohol)',
    aka: ['alcohol', 'bebida', 'consumo de riesgo', 'audit', 'ube', 'alcoholismo'],
    areas: ['ap', 'sm'], desc: 'Cribado de consumo de riesgo de alcohol (0-12)', parts: 'none',
    items: [
      ch('sexo', 'Sexo', [opt(0, 'Hombre'), opt(0, 'Mujer')], { noScore: true }),
      ch('q1', '¿Con qué frecuencia toma alguna bebida con alcohol?', [opt(0, 'Nunca'), opt(1, 'Una vez al mes o menos'), opt(2, '2-4 veces al mes'), opt(3, '2-3 veces a la semana'), opt(4, '4 o más veces a la semana')]),
      ch('q2', '¿Cuántas consumiciones (UBE) toma un día normal que bebe?', [opt(0, '1 o 2'), opt(1, '3 o 4'), opt(2, '5 o 6'), opt(3, '7 a 9'), opt(4, '10 o más')], { help: '1 UBE = 10 g: una caña, un vino o un chupito. 2 UBE: una copa o un combinado.' }),
      ch('q3', '¿Con qué frecuencia toma 6 o más consumiciones en una sola ocasión?', [opt(0, 'Nunca'), opt(1, 'Menos de una vez al mes'), opt(2, 'Mensualmente'), opt(3, 'Semanalmente'), opt(4, 'A diario o casi')])
    ],
    interpret: (c) => {
      const cut = c.sel.sexo === 1 ? 4 : 5;
      return c.score >= cut
        ? { level: 'bad', label: `Consumo de riesgo (≥ ${cut})`, text: 'Haz una intervención breve. Completa con el AUDIT entero si sospechas dependencia.' }
        : { level: 'ok', label: `Sin consumo de riesgo (< ${cut})`, text: 'Refuerza: cuanto menos alcohol, mejor.' };
    },
    cuts: [
      { level: 'bad', label: 'Hombres ≥ 5 · Mujeres ≥ 4', text: 'Consumo de riesgo.' },
      { level: 'ok', label: 'Por debajo', text: 'Sin consumo de riesgo.' }
    ],
    copy: (c, r) => `AUDIT-C: ${c.score} puntos — ${plain(r.label)}`,
    notes: ['Si la puntuación viene solo de la pregunta 1 (las otras dos a 0), probablemente bebe por debajo de los límites: revisa el consumo.'],
    source: [
      { text: 'Bush K, et al. The AUDIT alcohol consumption questions (AUDIT-C): an effective brief screening test for problem drinking. Arch Intern Med. 1998;158(16):1789-95.', url: doi('10.1001/archinte.158.16.1789') },
      { text: 'Gual A, et al. AUDIT-3 and AUDIT-4: effectiveness of two short forms of the alcohol use disorders identification test. Alcohol Alcohol. 2002;37(6):591-6.', url: doi('10.1093/alcalc/37.6.591') }
    ]
  },

  // ---------------------------------------------------------------- Fagerström
  {
    id: 'fagerstrom', updated: 'Heatherton 1991', name: 'Fagerström', full: 'Test de Fagerström (dependencia de la nicotina)',
    aka: ['tabaco', 'fumar', 'nicotina', 'tabaquismo', 'dejar de fumar', 'ftnd', 'cigarrillos'],
    areas: ['ap', 'sm'], desc: 'Grado de dependencia de la nicotina (0-10)', parts: 'none',
    items: [
      ch('q1', '¿Cuánto tarda en fumar el primer cigarrillo tras despertarse?', [opt(3, '≤ 5 minutos'), opt(2, '6-30 minutos'), opt(1, '31-60 minutos'), opt(0, 'Más de 60 minutos')]),
      yn('q2', '¿Le cuesta no fumar donde está prohibido (cine, hospital…)?', 1),
      ch('q3', '¿Qué cigarrillo le costaría más dejar?', [opt(1, 'El primero de la mañana'), opt(0, 'Cualquier otro')]),
      ch('q4', '¿Cuántos cigarrillos fuma al día?', [opt(0, '10 o menos'), opt(1, '11-20'), opt(2, '21-30'), opt(3, '31 o más')]),
      yn('q5', '¿Fuma más en las primeras horas tras despertarse que el resto del día?', 1),
      yn('q6', '¿Fuma aunque esté tan enfermo que pase la mayor parte del día en la cama?', 1)
    ],
    bands: [
      { max: 3, level: 'ok', label: 'Dependencia baja (0-3)', text: '' },
      { max: 6, level: 'warn', label: 'Dependencia moderada (4-6)', text: 'Suele beneficiarse de tratamiento farmacológico.' },
      { max: 10, level: 'bad', label: 'Dependencia alta (7-10)', text: 'Tratamiento farmacológico (vareniclina, citisiniclina, terapia sustitutiva) y apoyo intensivo.' }
    ],
    notes: ['Los cortes varían entre guías; aquí los más usados en España.'],
    source: [
      { text: 'Heatherton TF, et al. The Fagerström Test for Nicotine Dependence: a revision of the Fagerström Tolerance Questionnaire. Br J Addict. 1991;86(9):1119-27.', url: doi('10.1111/j.1360-0443.1991.tb01879.x') }
    ]
  },

  // ---------------------------------------------------------------- Child-Pugh
  {
    id: 'childpugh', updated: 'Pugh 1973', name: 'Child-Pugh', full: 'Clasificación de Child-Pugh (cirrosis)',
    aka: ['cirrosis', 'hepatopatia', 'child', 'insuficiencia hepatica', 'higado'],
    areas: ['ap', 'urg'], desc: 'Gravedad y pronóstico de la cirrosis (5-15)',
    items: [
      ch('bili', 'Bilirrubina total', [opt(1, '< 2 mg/dl (< 34 µmol/l)'), opt(2, '2-3 mg/dl (34-50)'), opt(3, '> 3 mg/dl (> 50)')], { s: 'bilirrubina' }),
      ch('alb', 'Albúmina', [opt(1, '> 3,5 g/dl'), opt(2, '2,8-3,5 g/dl'), opt(3, '< 2,8 g/dl')], { s: 'albúmina' }),
      ch('inr', 'INR', [opt(1, '< 1,7'), opt(2, '1,7-2,3'), opt(3, '> 2,3')], { s: 'INR' }),
      ch('asc', 'Ascitis', [opt(1, 'No'), opt(2, 'Leve o controlada con diuréticos'), opt(3, 'Moderada-grave o refractaria')], { s: 'ascitis' }),
      ch('ence', 'Encefalopatía', [opt(1, 'No'), opt(2, 'Grado I-II (o controlada con tratamiento)'), opt(3, 'Grado III-IV')], { s: 'encefalopatía' })
    ],
    bands: [
      { max: 6, level: 'ok', label: 'Clase A (5-6)', text: 'Enfermedad compensada. Supervivencia ≈ 100 % al año y 85 % a los 2 años.' },
      { max: 9, level: 'high', label: 'Clase B (7-9)', text: 'Afectación funcional importante. Supervivencia ≈ 80 % al año y 60 % a los 2 años.' },
      { max: 15, level: 'bad', label: 'Clase C (10-15)', text: 'Enfermedad descompensada. Supervivencia ≈ 45 % al año y 35 % a los 2 años. Valora trasplante.' }
    ],
    copy: (c, r) => `Child-Pugh: ${c.score} puntos — ${r.label.replace(/ \(.*\)$/, '')}`,
    notes: ['Para ajustar fármacos, las fichas técnicas suelen dar la dosis por clase A, B o C. Para el trasplante se usa el MELD.'],
    source: [
      { text: 'Pugh RN, et al. Transection of the oesophagus for bleeding oesophageal varices. Br J Surg. 1973;60(8):646-9.', url: doi('10.1002/bjs.1800600817') }
    ]
  },

  // ---------------------------------------------------------------- mMRC
  {
    id: 'mmrc', updated: 'GOLD 2025', name: 'mMRC', full: 'Escala de disnea mMRC',
    aka: ['disnea', 'epoc', 'ahogo', 'mrc', 'gold', 'falta de aire'],
    areas: ['ap'], desc: 'Grado de disnea en la EPOC (0-4)', parts: 'none',
    items: [ch('g', 'Qué frase le describe mejor', [
      opt(0, 'Grado 0', 'Solo me ahogo con ejercicio intenso.'),
      opt(1, 'Grado 1', 'Me ahogo al andar deprisa en llano o al subir una cuesta poco pronunciada.'),
      opt(2, 'Grado 2', 'Ando más despacio que la gente de mi edad en llano por el ahogo, o tengo que pararme a respirar andando a mi paso.'),
      opt(3, 'Grado 3', 'Tengo que pararme a respirar tras andar unos 100 m o pocos minutos en llano.'),
      opt(4, 'Grado 4', 'El ahogo no me deja salir de casa, o me ahogo al vestirme o desvestirme.')])],
    bands: [
      { max: 1, level: 'ok', label: 'Menos síntomas (0-1)', text: 'GOLD: grupo A si no hay exacerbaciones relevantes.' },
      { max: 4, level: 'warn', label: 'Más síntomas (≥ 2)', text: 'GOLD: grupo B si no hay exacerbaciones relevantes (valora doble broncodilatación).' }
    ],
    copy: (c, r) => `mMRC: grado ${c.score} — ${plain(r.label)}`,
    notes: ['Con ≥ 2 exacerbaciones moderadas o 1 que requirió ingreso en el último año: grupo E, sea cual sea la disnea.'],
    source: [
      { text: 'Bestall JC, et al. Usefulness of the Medical Research Council (MRC) dyspnoea scale as a measure of disability in patients with chronic obstructive pulmonary disease. Thorax. 1999;54(7):581-6.', url: doi('10.1136/thx.54.7.581') },
      { text: 'Global Initiative for Chronic Obstructive Lung Disease (GOLD). Global strategy for prevention, diagnosis and management of COPD: 2025 report.', url: 'https://goldcopd.org' }
    ]
  },

  // ================================================================ SALUD MENTAL
  // ---------------------------------------------------------------- PHQ-9
  {
    id: 'phq9', updated: 'Kroenke 2001', name: 'PHQ-9', full: 'PHQ-9 (cuestionario de salud del paciente: depresión)',
    aka: ['depresion', 'animo', 'tristeza', 'phq', 'suicidio', 'salud mental'],
    areas: ['ap', 'sm'], desc: 'Cribado y gravedad de la depresión (0-27)', parts: 'none',
    items: [
      ch('i1', '1. Poco interés o placer en hacer cosas', freq4, { head: 'En las últimas 2 semanas, ¿con qué frecuencia le ha pasado…?' }),
      ch('i2', '2. Sentirse decaído/a, deprimido/a o sin esperanza', freq4),
      ch('i3', '3. Dificultad para dormir o mantenerse dormido/a, o dormir demasiado', freq4),
      ch('i4', '4. Sentirse cansado/a o con poca energía', freq4),
      ch('i5', '5. Poco apetito o comer en exceso', freq4),
      ch('i6', '6. Sentirse mal consigo mismo/a: que es un fracaso o que ha decepcionado a su familia o a sí mismo/a', freq4),
      ch('i7', '7. Dificultad para concentrarse (leer, ver la televisión)', freq4),
      ch('i8', '8. Moverse o hablar tan despacio que otros lo notan, o lo contrario: estar tan inquieto/a que se mueve mucho más de lo normal', freq4),
      ch('i9', '9. Pensar que estaría mejor muerto/a o en hacerse daño de algún modo', freq4)
    ],
    bands: [
      { max: 4, level: 'ok', label: 'Mínima (0-4)', text: 'Sin depresión o síntomas mínimos.' },
      { max: 9, level: 'warn', label: 'Leve (5-9)', text: 'Vigilancia activa; repite en el seguimiento.' },
      { max: 14, level: 'high', label: 'Moderada (10-14)', text: '≥ 10 sugiere depresión mayor: confirma con la entrevista clínica y plan de tratamiento.' },
      { max: 19, level: 'bad', label: 'Moderadamente grave (15-19)', text: 'Tratamiento activo (psicoterapia y/o farmacológico).' },
      { max: 27, level: 'bad', label: 'Grave (20-27)', text: 'Tratamiento activo y valorar derivación a salud mental.' }
    ],
    extra: (c) => (c.pts.i9 > 0 ? ['⚠ Pregunta 9 positiva: valora hoy el riesgo de suicidio, sea cual sea la puntuación total.'] : []),
    copy: (c, r) => `PHQ-9: ${c.score} puntos — depresión ${plain(r.label)}${c.pts.i9 > 0 ? '; ítem 9 positivo' : ''}`,
    notes: ['Es un cuestionario: el diagnóstico es clínico. Uso libre, sin permiso (Pfizer).'],
    source: [
      { text: 'Kroenke K, Spitzer RL, Williams JB. The PHQ-9: validity of a brief depression severity measure. J Gen Intern Med. 2001;16(9):606-13.', url: doi('10.1046/j.1525-1497.2001.016009606.x') },
      { text: 'Diez-Quevedo C, et al. Validation and utility of the Patient Health Questionnaire in diagnosing mental disorders in 1003 general hospital Spanish inpatients. Psychosom Med. 2001;63(4):679-86.', url: doi('10.1097/00006842-200107000-00021') }
    ]
  },

  // ---------------------------------------------------------------- GAD-7
  {
    id: 'gad7', updated: 'Spitzer 2006 · validación española 2010', name: 'GAD-7', full: 'GAD-7 (ansiedad generalizada)',
    aka: ['ansiedad', 'nervios', 'angustia', 'gad', 'salud mental', 'preocupacion'],
    areas: ['ap', 'sm'], desc: 'Cribado y gravedad de la ansiedad (0-21)', parts: 'none',
    items: [
      ch('i1', '1. Sentirse nervioso/a, ansioso/a o con los nervios de punta', freq4, { head: 'En las últimas 2 semanas, ¿con qué frecuencia le ha pasado…?' }),
      ch('i2', '2. No poder dejar de preocuparse o no poder controlar la preocupación', freq4),
      ch('i3', '3. Preocuparse demasiado por distintas cosas', freq4),
      ch('i4', '4. Dificultad para relajarse', freq4),
      ch('i5', '5. Estar tan inquieto/a que le cuesta quedarse quieto/a', freq4),
      ch('i6', '6. Molestarse o irritarse con facilidad', freq4),
      ch('i7', '7. Sentir miedo, como si fuera a pasar algo terrible', freq4)
    ],
    bands: [
      { max: 4, level: 'ok', label: 'Mínima (0-4)', text: '' },
      { max: 9, level: 'warn', label: 'Leve (5-9)', text: 'Vigilancia y medidas generales.' },
      { max: 14, level: 'high', label: 'Moderada (10-14)', text: '≥ 10 sugiere trastorno de ansiedad: confirma con la entrevista clínica.' },
      { max: 21, level: 'bad', label: 'Grave (15-21)', text: 'Tratamiento activo y valorar derivación.' }
    ],
    copy: (c, r) => `GAD-7: ${c.score} puntos — ansiedad ${plain(r.label)}`,
    notes: ['Uso libre, sin permiso (Pfizer). También detecta pánico, ansiedad social y estrés postraumático, con menos precisión.'],
    source: [
      { text: 'Spitzer RL, Kroenke K, Williams JB, Löwe B. A brief measure for assessing generalized anxiety disorder: the GAD-7. Arch Intern Med. 2006;166(10):1092-7.', url: doi('10.1001/archinte.166.10.1092') },
      { text: 'García-Campayo J, et al. Cultural adaptation into Spanish of the generalized anxiety disorder-7 (GAD-7) scale as a screening tool. Health Qual Life Outcomes. 2010;8:8.', url: doi('10.1186/1477-7525-8-8') }
    ]
  },

  // ---------------------------------------------------------------- GDS-15 (Yesavage)
  {
    id: 'gds15', updated: 'Sheikh y Yesavage 1986 · validación española 2002', name: 'Yesavage (GDS-15)', full: 'Escala de depresión geriátrica de Yesavage abreviada (GDS-15)',
    aka: ['depresion', 'yesavage', 'gds', 'anciano', 'mayor', 'animo', 'geriatrica'],
    areas: ['ger', 'sm', 'ap'], desc: 'Cribado de depresión en mayores (0-15)', parts: 'none',
    items: [
      yn('q1', '1. ¿Está satisfecho/a con su vida?', 0, 1, { head: 'Pregunte por cómo se ha sentido la última semana' }),
      yn('q2', '2. ¿Ha dejado muchas de sus actividades e intereses?', 1),
      yn('q3', '3. ¿Siente que su vida está vacía?', 1),
      yn('q4', '4. ¿Se aburre a menudo?', 1),
      yn('q5', '5. ¿Está de buen humor la mayor parte del tiempo?', 0, 1),
      yn('q6', '6. ¿Teme que le vaya a pasar algo malo?', 1),
      yn('q7', '7. ¿Se siente feliz la mayor parte del tiempo?', 0, 1),
      yn('q8', '8. ¿Se siente a menudo desamparado/a?', 1),
      yn('q9', '9. ¿Prefiere quedarse en casa a salir y hacer cosas nuevas?', 1),
      yn('q10', '10. ¿Cree que tiene más problemas de memoria que la mayoría?', 1),
      yn('q11', '11. ¿Cree que es maravilloso estar vivo/a?', 0, 1),
      yn('q12', '12. ¿Se siente inútil tal como está ahora?', 1),
      yn('q13', '13. ¿Se siente lleno/a de energía?', 0, 1),
      yn('q14', '14. ¿Siente que su situación no tiene solución?', 1),
      yn('q15', '15. ¿Cree que la mayoría de la gente está mejor que usted?', 1)
    ],
    bands: [
      { max: 4, level: 'ok', label: 'Normal (0-4)', text: '' },
      { max: 9, level: 'warn', label: 'Probable depresión (5-9)', text: 'Completa la valoración clínica.' },
      { max: 15, level: 'bad', label: 'Depresión establecida (≥ 10)', text: 'Valoración clínica y tratamiento.' }
    ],
    copy: (c, r) => `Yesavage (GDS-15): ${c.score} puntos — ${plain(r.label)}`,
    notes: ['Puntúa 1 cada respuesta que indica depresión (en las preguntas 1, 5, 7, 11 y 13, el «No»). De dominio público. Poco fiable con deterioro cognitivo moderado-grave.'],
    source: [
      { text: 'Sheikh JI, Yesavage JA. Geriatric Depression Scale (GDS): recent evidence and development of a shorter version. Clin Gerontol. 1986;5(1-2):165-73.', url: doi('10.1300/J018v05n01_09') },
      { text: 'Martínez de la Iglesia J, et al. Versión española del cuestionario de Yesavage abreviado (GDS) para el despistaje de depresión en mayores de 65 años: adaptación y validación. Medifam. 2002;12(10):620-30.', url: pm('Martínez de la Iglesia versión española cuestionario Yesavage abreviado GDS') }
    ]
  },

  // ================================================================ GERIATRÍA
  // ---------------------------------------------------------------- Lawton-Brody
  {
    id: 'lawton', updated: 'Lawton y Brody 1969', name: 'Lawton-Brody', full: 'Índice de Lawton-Brody (actividades instrumentales)',
    aka: ['aivd', 'actividades instrumentales', 'dependencia', 'funcional', 'lawton', 'autonomia'],
    areas: ['ger', 'ap'], desc: 'Actividades instrumentales de la vida diaria (0-8)', parts: 'none',
    items: [
      ch('tel', 'Usar el teléfono', [opt(1, 'Por iniciativa propia, marca sin ayuda'), opt(1, 'Marca solo unos pocos números conocidos'), opt(1, 'Contesta, pero no marca'), opt(0, 'No lo usa')]),
      ch('compras', 'Hacer la compra', [opt(1, 'Hace todas las compras solo/a'), opt(0, 'Solo pequeñas compras'), opt(0, 'Necesita compañía para comprar'), opt(0, 'Incapaz de comprar')]),
      ch('comida', 'Preparar la comida', [opt(1, 'Planifica, prepara y sirve comidas adecuadas'), opt(0, 'Las prepara si le dan los ingredientes'), opt(0, 'Calienta o sirve, pero sin una dieta adecuada'), opt(0, 'Necesita que se la preparen y sirvan')]),
      ch('casa', 'Cuidar la casa', [opt(1, 'Solo/a o con ayuda ocasional'), opt(1, 'Tareas ligeras (fregar, hacer la cama)'), opt(1, 'Tareas ligeras, pero sin una limpieza aceptable'), opt(1, 'Necesita ayuda en todas las tareas'), opt(0, 'No participa en ninguna')]),
      ch('ropa', 'Lavar la ropa', [opt(1, 'Lava toda su ropa'), opt(1, 'Solo prendas pequeñas'), opt(0, 'Otra persona lava toda su ropa')]),
      ch('trans', 'Usar el transporte', [opt(1, 'Viaja solo/a en transporte público o conduce'), opt(1, 'Pide un taxi, pero no usa otro transporte'), opt(1, 'Transporte público acompañado/a'), opt(0, 'Solo en taxi o coche, con ayuda'), opt(0, 'No viaja')]),
      ch('med', 'Su medicación', [opt(1, 'La toma a su hora y en su dosis, sin ayuda'), opt(0, 'La toma si se la preparan antes'), opt(0, 'No es capaz de tomarla')]),
      ch('dinero', 'Manejar el dinero', [opt(1, 'Se encarga de sus asuntos económicos'), opt(1, 'Compras diarias, pero necesita ayuda con el banco'), opt(0, 'Incapaz de manejar dinero')])
    ],
    bands: [
      { max: 1, level: 'bad', label: 'Dependencia total (0-1)', text: '' },
      { max: 3, level: 'bad', label: 'Dependencia grave (2-3)', text: '' },
      { max: 5, level: 'high', label: 'Dependencia moderada (4-5)', text: '' },
      { max: 7, level: 'warn', label: 'Dependencia leve (6-7)', text: '' },
      { max: 8, level: 'ok', label: 'Independiente (8)', text: '' }
    ],
    copy: (c, r) => `Lawton-Brody: ${c.score}/8 — ${plain(r.label)}`,
    notes: ['Puntúa lo que hace, no lo que podría hacer. Antes, en los hombres solo se puntuaban 5 actividades (sin comida, casa ni ropa); hoy se recomienda puntuar las 8 a todos.'],
    source: [
      { text: 'Lawton MP, Brody EM. Assessment of older people: self-maintaining and instrumental activities of daily living. Gerontologist. 1969;9(3):179-86.', url: doi('10.1093/geront/9.3_Part_1.179') },
      { text: 'Vergara I, et al. Validation of the Spanish version of the Lawton IADL Scale for its application in elderly people. Health Qual Life Outcomes. 2012;10:130.', url: doi('10.1186/1477-7525-10-130') }
    ]
  },

  // ---------------------------------------------------------------- Downton
  {
    id: 'downton', updated: 'Downton 1993', name: 'Downton', full: 'Escala de Downton (riesgo de caídas)',
    aka: ['caidas', 'caída', 'riesgo de caidas', 'fragilidad', 'anciano', 'enfermeria'],
    areas: ['ger', 'ap'], desc: 'Riesgo de caídas (0-11)',
    items: [
      chk('caidas', 'Caídas previas', 'caídas previas', 1, { head: 'Caídas' }),
      chk('tranq', 'Tranquilizantes o sedantes', 'sedantes', 1, { head: 'Medicación' }),
      chk('diur', 'Diuréticos', 'diuréticos'),
      chk('hta', 'Hipotensores (no diuréticos)', 'hipotensores'),
      chk('park', 'Antiparkinsonianos', 'antiparkinsonianos'),
      chk('antidep', 'Antidepresivos', 'antidepresivos'),
      chk('vis', 'Alteración visual', 'déficit visual', 1, { head: 'Déficits sensoriales' }),
      chk('aud', 'Alteración auditiva', 'déficit auditivo'),
      chk('ext', 'Alteración de las extremidades (ictus, neuropatía…)', 'déficit en extremidades'),
      chk('conf', 'Confusión', 'confusión', 1, { head: 'Estado mental' }),
      ch('marcha', 'Deambulación', [opt(0, 'Normal'), opt(1, 'Segura con ayuda', null, 'marcha con ayuda'), opt(1, 'Insegura, con o sin ayuda', null, 'marcha insegura'), opt(1, 'Imposible', null, 'no camina')])
    ],
    bands: [
      { max: 2, level: 'ok', label: 'Riesgo bajo (0-2)', text: '' },
      { max: 11, level: 'bad', label: 'Riesgo alto (≥ 3)', text: 'Plan de prevención de caídas: revisa la medicación, la vista, el calzado y el domicilio; ejercicio de fuerza y equilibrio.' }
    ],
    source: [
      { text: 'Downton JH. Falls in the elderly. London: Edward Arnold; 1993.', url: pm('Downton fall risk index') },
      { text: 'Rosendahl E, et al. Prediction of falls among older people in residential care facilities by the Downton index. Aging Clin Exp Res. 2003;15(2):142-7.', url: doi('10.1007/BF03324492') }
    ]
  },

  // ---------------------------------------------------------------- Gijón
  {
    id: 'gijon', updated: 'García González 1999', name: 'Gijón', full: 'Escala de valoración sociofamiliar de Gijón',
    aka: ['social', 'sociofamiliar', 'trabajo social', 'riesgo social', 'soledad', 'anciano', 'gijon'],
    areas: ['ger', 'ap'], desc: 'Riesgo social en mayores (5-25)', parts: 'none',
    items: [
      ch('fam', 'Situación familiar', [opt(1, 'Vive con la familia, sin dependencia física ni psíquica'), opt(2, 'Vive con su pareja de edad parecida'), opt(3, 'Vive con familia o pareja y tiene algún grado de dependencia'), opt(4, 'Vive solo/a y tiene hijos cerca'), opt(5, 'Vive solo/a, sin hijos o con hijos lejos')]),
      ch('eco', 'Situación económica', [opt(1, 'Más de 1,5 veces el salario mínimo'), opt(2, 'Entre el salario mínimo y 1,5 veces'), opt(3, 'Entre la pensión mínima contributiva y el salario mínimo'), opt(4, 'Pensión no contributiva o similar'), opt(5, 'Sin ingresos o menos que lo anterior')]),
      ch('viv', 'Vivienda', [opt(1, 'Adecuada a sus necesidades'), opt(2, 'Barreras arquitectónicas (escalones, puertas estrechas, baño…)'), opt(3, 'Humedad, mala higiene o equipamiento inadecuado (sin baño completo, agua caliente o calefacción)'), opt(4, 'Sin ascensor o sin teléfono'), opt(5, 'Inadecuada (infravivienda, en ruina, sin lo mínimo)')]),
      ch('rel', 'Relaciones sociales', [opt(1, 'Tiene relaciones sociales'), opt(2, 'Solo con la familia y los vecinos'), opt(3, 'Solo con la familia o con los vecinos'), opt(4, 'No sale de casa, pero recibe visitas'), opt(5, 'No sale y no recibe visitas')]),
      ch('apoyo', 'Apoyo de la red social', [opt(1, 'Con apoyo familiar o vecinal'), opt(2, 'Voluntariado o ayuda a domicilio'), opt(3, 'Sin apoyo'), opt(4, 'Pendiente de ingreso en residencia'), opt(5, 'Necesita cuidados permanentes')])
    ],
    bands: [
      { max: 9, level: 'ok', label: 'Situación social buena o aceptable (5-9)', text: '' },
      { max: 14, level: 'warn', label: 'Riesgo social (10-14)', text: 'Valora derivar a trabajo social.' },
      { max: 25, level: 'bad', label: 'Problema social (≥ 15)', text: 'Deriva a trabajo social.' }
    ],
    copy: (c, r) => `Escala de Gijón: ${c.score} puntos — ${plain(r.label)}`,
    source: [
      { text: 'García González JV, et al. Evaluación de la fiabilidad y validez de una escala de valoración social en el anciano. Aten Primaria. 1999;23(7):434-40.', url: pm('García González Evaluación de la fiabilidad y validez de una escala de valoración social en el anciano Aten Primaria 1999') }
    ]
  },

  // ---------------------------------------------------------------- FRAIL
  {
    id: 'frail', updated: 'Morley 2012', name: 'FRAIL', full: 'Escala FRAIL (fragilidad)',
    aka: ['fragilidad', 'fragil', 'anciano', 'sarcopenia', 'prefragil'],
    areas: ['ger', 'ap'], desc: 'Cribado de fragilidad (0-5)',
    items: [
      chk('f', 'Fatiga: se siente cansado/a todo o casi todo el tiempo (último mes)', 'fatiga'),
      chk('r', 'Resistencia: le cuesta subir 10 escalones sin descansar y sin ayuda', 'resistencia'),
      chk('a', 'Deambulación: le cuesta andar 100 m sin descansar y sin ayuda', 'deambulación'),
      chk('i', 'Enfermedades: tiene 5 o más (HTA, DM, cáncer, EPOC, IAM, IC, angina, asma, artrosis, ictus, ERC)', '≥ 5 enfermedades'),
      chk('l', 'Pérdida de peso: > 5 % en el último año sin buscarlo', 'pérdida de peso')
    ],
    bands: [
      { max: 0, level: 'ok', label: 'Robusto (0)', text: '' },
      { max: 2, level: 'warn', label: 'Prefrágil (1-2)', text: 'Ejercicio multicomponente, revisión de la nutrición y de la medicación.' },
      { max: 5, level: 'bad', label: 'Frágil (3-5)', text: 'Valoración geriátrica integral, ejercicio multicomponente y nutrición.' }
    ],
    notes: ['El documento de consenso del Ministerio de Sanidad sobre fragilidad recomienda también la velocidad de la marcha o el SPPB.'],
    source: [
      { text: 'Morley JE, Malmstrom TK, Miller DK. A simple frailty questionnaire (FRAIL) predicts outcomes in middle aged African Americans. J Nutr Health Aging. 2012;16(7):601-8.', url: doi('10.1007/s12603-012-0084-2') }
    ]
  },

  // ---------------------------------------------------------------- 4AT
  {
    id: '4at', updated: 'Bellelli 2014', name: '4AT', full: '4AT (cribado rápido de delirium)',
    aka: ['delirium', 'confusion', 'sindrome confusional', 'cuatro at', 'anciano', 'cognitivo'],
    areas: ['ger', 'urg'], desc: 'Cribado de delirium en 2 minutos (0-12)',
    items: [
      ch('alerta', '1. Nivel de alerta', [opt(0, 'Normal (o agitado brevemente al despertar y luego normal)'), opt(4, 'Alterado (somnolencia clara o agitación)', null, 'alerta alterada')]),
      ch('amt4', '2. AMT4: edad, fecha de nacimiento, lugar y año', [opt(0, 'Sin errores'), opt(1, '1 error', null, 'AMT4 1 error'), opt(2, '2 o más errores, o no se puede evaluar', null, 'AMT4 ≥ 2 errores')]),
      ch('aten', '3. Atención: los meses del año hacia atrás', [opt(0, 'Dice 7 meses o más bien'), opt(1, 'Empieza, pero < 7 meses, o se niega', null, 'atención alterada'), opt(2, 'No se puede evaluar (no puede empezar)', null, 'atención no evaluable')]),
      ch('agudo', '4. Cambio agudo o curso fluctuante (en las 2 últimas semanas y aún presente en las últimas 24 h)', [opt(0, 'No'), opt(4, 'Sí', null, 'cambio agudo/fluctuante')])
    ],
    bands: [
      { max: 0, level: 'ok', label: 'Delirium o deterioro grave poco probables (0)', text: 'Si el cambio agudo es reciente, el delirium aún es posible.' },
      { max: 3, level: 'warn', label: 'Posible deterioro cognitivo (1-3)', text: 'Valora más a fondo la cognición.' },
      { max: 12, level: 'bad', label: 'Posible delirium (≥ 4)', text: 'Posible delirium con o sin deterioro cognitivo: busca la causa (infección, fármacos, retención urinaria, deshidratación…).' }
    ],
    notes: ['Uso libre (the4at.com). No necesita formación especial.'],
    links: ['rass'],
    source: [
      { text: 'Bellelli G, et al. Validation of the 4AT, a new instrument for rapid delirium screening: a study in 234 hospitalised older people. Age Ageing. 2014;43(4):496-502.', url: doi('10.1093/ageing/afu021') },
      { text: 'Tieges Z, et al. Diagnostic accuracy of the 4AT for delirium detection in older adults: systematic review and meta-analysis. Age Ageing. 2021;50(3):733-43.', url: doi('10.1093/ageing/afaa224') }
    ]
  },

  // ---------------------------------------------------------------- ACR TI-RADS (v2.1.0)
  {
    id: 'tirads', updated: 'ACR TI-RADS 2017', name: 'ACR TI-RADS', full: 'ACR TI-RADS (nódulo tiroideo en la ecografía)',
    aka: ['tirads', 'ti-rads', 't-rads', 'trads', 'nodulo tiroideo', 'tiroides', 'ecografia tiroidea', 'bocio', 'paaf', 'eco tiroides', 'nodulo'],
    areas: ['ap'], desc: '¿PAAF o seguimiento de un nódulo tiroideo? (TR1-TR5)', noMax: true, parts: 'none',
    items: [
      ch('comp', 'Composición', [opt(0, 'Quístico o casi completamente quístico', null, 'quístico'), opt(0, 'Espongiforme', '> 50 % de pequeños espacios quísticos: no se suman más puntos', 'espongiforme'),
        opt(1, 'Mixto quístico y sólido', 'Puntúa la parte sólida en lo demás', 'mixto'), opt(2, 'Sólido o casi completamente sólido', 'También si no se puede valorar', 'sólido')], { head: 'Elige una en cada apartado' }),
      ch('eco', 'Ecogenicidad', [opt(0, 'Anecoico', null, 'anecoico'), opt(1, 'Hiperecoico o isoecoico', null, 'iso/hiperecoico'), opt(2, 'Hipoecoico', null, 'hipoecoico'),
        opt(3, 'Muy hipoecoico', 'Más que la musculatura del cuello', 'muy hipoecoico')], { show: (s) => s.comp !== 1 }),
      ch('forma', 'Forma (en el plano transversal)', [opt(0, 'Más ancho que alto'), opt(3, 'Más alto que ancho', null, 'más alto que ancho')], { show: (s) => s.comp !== 1 }),
      ch('margen', 'Margen', [opt(0, 'Liso'), opt(0, 'Mal definido'), opt(2, 'Lobulado o irregular', null, 'margen lobulado/irregular'),
        opt(3, 'Extensión extratiroidea', null, 'extensión extratiroidea')], { show: (s) => s.comp !== 1 }),
      chk('macro', 'Macrocalcificaciones', 'macrocalcificaciones', 1, { head: 'Focos ecogénicos (marca todos los que haya; ninguno o artefacto en cola de cometa grande = 0)', show: (s) => s.comp !== 1 }),
      chk('rim', 'Calcificaciones periféricas (en anillo)', 'calcificación periférica', 2, { show: (s) => s.comp !== 1 }),
      chk('punt', 'Focos ecogénicos puntiformes', 'focos puntiformes', 3, { show: (s) => s.comp !== 1 }),
      num('tam', 'Diámetro mayor del nódulo', 'cm', 0.1, 10, { units: [{ u: 'cm', f: 1 }, { u: 'mm', f: 0.1 }], optional: true, head: 'Tamaño (opcional: dice si toca PAAF o seguimiento)' })
    ],
    interpret: (c) => {
      const p = c.score;
      const tr = p <= 1 ? 1 : p === 2 ? 2 : p === 3 ? 3 : p <= 6 ? 4 : 5;
      const T = TIRADS[tr];
      const cm = c.v.tam;
      let todo = T.todo;
      if (cm != null && T.fna) {
        const f = (n) => String(n).replace('.', ',');
        todo = cm >= T.fna ? `${f(cm)} cm ≥ ${f(T.fna)} cm: PAAF.`
          : cm >= T.fu ? `${f(cm)} cm ≥ ${f(T.fu)} cm: seguimiento ecográfico ${T.when} (sin PAAF).`
            : `${f(cm)} cm < ${f(T.fu)} cm: ni PAAF ni seguimiento por tamaño.`;
      }
      return { level: T.level, label: `TR${tr} · ${T.name}`, text: `${p} ${p === 1 ? 'punto' : 'puntos'}. ${todo}`, todo };
    },
    copy: (c, r) => {
      const feats = c.items.filter((it) => it.kind === 'choice' && c.pts[it.id] > 0).map((it) => it.opts[c.sel[it.id]]?.s).filter(Boolean);
      if (c.sel.comp === 1) feats.push('espongiforme');
      const all = [...feats, ...c.positives];
      const cm = c.v.tam != null ? `, ${String(c.v.tam).replace('.', ',')} cm` : '';
      return `ACR TI-RADS: TR${r.label.slice(2, 3)} (${c.score} ${c.score === 1 ? 'punto' : 'puntos'}${all.length ? `: ${all.join(', ')}` : ''}${cm}) — ${r.todo}`;
    },
    cuts: [
      { level: 'ok', label: 'TR1 · Benigno (0 puntos)', text: 'Ni PAAF ni seguimiento.' },
      { level: 'ok', label: 'TR2 · No sospechoso (2 puntos)', text: 'Ni PAAF ni seguimiento.' },
      { level: 'warn', label: 'TR3 · Levemente sospechoso (3 puntos)', text: 'PAAF si ≥ 2,5 cm · seguimiento si ≥ 1,5 cm (a 1, 3 y 5 años).' },
      { level: 'high', label: 'TR4 · Moderadamente sospechoso (4-6)', text: 'PAAF si ≥ 1,5 cm · seguimiento si ≥ 1 cm (a 1, 2, 3 y 5 años).' },
      { level: 'bad', label: 'TR5 · Muy sospechoso (≥ 7)', text: 'PAAF si ≥ 1 cm · seguimiento si ≥ 0,5 cm (cada año durante 5 años).' }
    ],
    notes: [
      'Se elige una opción en cada uno de los cuatro primeros apartados y todos los focos ecogénicos que haya; se suman los puntos.',
      'Espongiforme: no se suman más puntos (TR1). Mixto: la ecogenicidad es la de la parte sólida.',
      'Si un nódulo crece ≥ 20 % en dos diámetros (y ≥ 2 mm) o ≥ 50 % de volumen, o sube de categoría, valora PAAF. Se puede parar el seguimiento a los 5 años si no cambia.',
      'Con varios nódulos, como mucho 2 PAAF: las de los nódulos con más puntos que cumplan el tamaño.',
      'Las sociedades europeas usan también la EU-TIRADS (5 categorías, cortes de PAAF 2/1,5/1 cm).'
    ],
    source: [
      { text: 'Tessler FN, et al. ACR Thyroid Imaging, Reporting and Data System (TI-RADS): White Paper of the ACR TI-RADS Committee. J Am Coll Radiol. 2017;14(5):587-95.', url: doi('10.1016/j.jacr.2017.01.046') },
      { text: 'Tessler FN, et al. Thyroid Imaging Reporting and Data System (TI-RADS): a user’s guide. Radiology. 2018;287(1):29-36.', url: doi('10.1148/radiol.2017171240') }
    ]
  }
];
