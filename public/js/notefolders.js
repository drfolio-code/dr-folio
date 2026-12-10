// v2.15.0 · Carpetas sugeridas para Apuntes (sin DOM; pruebas en tools/tests/notefolders.test.mjs)
//
// Criterio (acordado con Adrián en v2.7.0 y revisado aquí):
// - Tres niveles como mucho: Área › Grupo › Tema. Las áreas y los grupos se sugieren; los temas los crea él.
// - Una enfermedad va en su aparato. Un síntoma (cómo enfocarlo, diagnóstico diferencial) va en «Síntomas y
//   diagnóstico diferencial». Lo que hay que hacer en los primeros minutos va en «Urgencias y emergencias».
// - El sitio donde se usa (AP, Urgencias, 061, rural, montaña) va en etiquetas, nunca en carpetas.
// - Áreas pensadas para un residente de MFyC (programa de la especialidad: áreas clínicas, atención a grupos
//   de población, familia y comunidad, gestión y formación), con urgencias, 061, medio rural y montaña.
//
// Formato: { area, alias: [nombres antiguos o equivalentes], groups: [{ name, ej: 'ejemplos de temas', alias }] }
// `alias` sirve para reconocer carpetas que ya existen con otro nombre (no se crean repetidas).

export const NOTE_AREAS = [
  { area: 'Urgencias y emergencias', alias: ['Emergencias', 'Urgencias'], groups: [
    { name: 'Soporte vital', ej: 'RCP básica y avanzada, cuidados posparada' },
    { name: 'Vía aérea y ventilación', ej: 'Secuencia rápida, dispositivos supraglóticos, VMNI', alias: ['Vía aérea'] },
    { name: 'Shock y sepsis', ej: 'Tipos de shock, sepsis, fluidos y vasoactivos', alias: ['Shock'] },
    { name: 'Politrauma', ej: 'ABCDE, TCE grave, hemorragia masiva' },
    { name: 'Analgesia y sedación', ej: 'Sedoanalgesia para procedimientos, dolor agudo' },
    { name: 'Atención prehospitalaria y 061', ej: 'Triaje, transporte sanitario, incidentes con múltiples víctimas' }
  ] },
  { area: 'Síntomas y diagnóstico diferencial', alias: ['Diagnóstico diferencial', 'Síntomas'], groups: [
    { name: 'Dolor', ej: 'Dolor torácico, abdominal, lumbar' },
    { name: 'Síntomas cardiorrespiratorios', ej: 'Disnea, síncope, palpitaciones, edemas, tos crónica' },
    { name: 'Síntomas neurológicos', ej: 'Cefalea, mareo, bajo nivel de conciencia, pérdida de fuerza' },
    { name: 'Síntomas generales', ej: 'Fiebre sin foco, astenia, pérdida de peso, adenopatías, prurito' },
    { name: 'Alteraciones analíticas', ej: 'Anemia, hipertransaminasemia, hiperpotasemia, elevación de PCR' }
  ] },
  { area: 'Cardiovascular', groups: [
    { name: 'Riesgo cardiovascular', ej: 'HTA, dislipemia, SCORE2, tabaco', alias: ['HTA', 'Factores de riesgo'] },
    { name: 'Cardiopatía isquémica', ej: 'SCA, angina estable, seguimiento tras infarto' },
    { name: 'Insuficiencia cardiaca' },
    { name: 'Arritmias', ej: 'Fibrilación auricular, TSV, bradiarritmias' },
    { name: 'Válvulas, miocardio y pericardio', ej: 'Valvulopatías, pericarditis, endocarditis' },
    { name: 'Enfermedad vascular', ej: 'TVP, arteriopatía periférica, aneurisma de aorta, varices' },
    { name: 'Anticoagulación y antiagregación', ej: 'Inicio, cambios, puente, sangrado' }
  ] },
  { area: 'Respiratorio', groups: [
    { name: 'Asma' }, { name: 'EPOC' },
    { name: 'Infecciones respiratorias', ej: 'Neumonía, gripe, COVID, bronquitis' },
    { name: 'Tromboembolismo pulmonar' },
    { name: 'Pleura, nódulo y otros', ej: 'Derrame, neumotórax, nódulo pulmonar, EPID, apnea del sueño' }
  ] },
  { area: 'Digestivo', groups: [
    { name: 'Esófago y estómago', ej: 'ERGE, dispepsia, Helicobacter' },
    { name: 'Intestino', ej: 'Diarrea, estreñimiento, colon irritable, EII' },
    { name: 'Hígado, vías biliares y páncreas', ej: 'Cirrosis, cólico biliar, pancreatitis', alias: ['Hígado y vías biliares'] },
    { name: 'Hemorragia digestiva' },
    { name: 'Abdomen agudo y proctología', ej: 'Apendicitis, obstrucción, hemorroides, fisura' }
  ] },
  { area: 'Neurología', groups: [
    { name: 'Ictus y AIT', alias: ['Ictus'] },
    { name: 'Cefaleas' },
    { name: 'Epilepsia y crisis', alias: ['Epilepsia'] },
    { name: 'Vértigo y mareo', alias: ['Vértigo'] },
    { name: 'Demencias y deterioro cognitivo', alias: ['Demencias'] },
    { name: 'Parkinson y movimientos anormales', ej: 'Parkinson, temblor esencial' },
    { name: 'Nervio periférico y músculo', ej: 'Polineuropatía, Guillain-Barré, parálisis facial' }
  ] },
  { area: 'Nefrourología', alias: ['Nefrología', 'Urología'], groups: [
    { name: 'Enfermedad renal y fracaso renal', ej: 'ERC, fracaso renal agudo, ajuste de fármacos', alias: ['Insuficiencia renal'] },
    { name: 'Iones y ácido-base', ej: 'Sodio, potasio, gasometría', alias: ['Iones'] },
    { name: 'Infecciones urinarias' },
    { name: 'Litiasis y cólico renal', alias: ['Litiasis'] },
    { name: 'Próstata y síntomas urinarios', ej: 'HBP, STUI, PSA, incontinencia', alias: ['Próstata'] },
    { name: 'Urgencias urológicas', ej: 'Retención urinaria, escroto agudo, hematuria' }
  ] },
  { area: 'Endocrino y metabolismo', alias: ['Endocrino'], groups: [
    { name: 'Diabetes', ej: 'Tratamiento, insulinas, complicaciones agudas' },
    { name: 'Tiroides' },
    { name: 'Obesidad y nutrición', alias: ['Dislipemia y obesidad'] },
    { name: 'Osteoporosis y metabolismo óseo', ej: 'Osteoporosis, calcio, vitamina D' },
    { name: 'Suprarrenal e hipófisis', ej: 'Insuficiencia suprarrenal, corticoides' }
  ] },
  { area: 'Infecciosas', alias: ['Enfermedades infecciosas'], groups: [
    { name: 'Uso de antibióticos', ej: 'Elección empírica, alergia a betalactámicos, duración' },
    { name: 'Piel y partes blandas', ej: 'Celulitis, abscesos, herpes zóster' },
    { name: 'ITS y VIH', alias: ['ITS'] },
    { name: 'Viajero e infecciones importadas', ej: 'Consejo al viajero, fiebre al regreso' },
    { name: 'Tuberculosis y otras', ej: 'TBC, zoonosis, parasitosis' }
  ] },
  { area: 'Hematología y oncología', alias: ['Hematología', 'Oncología'], groups: [
    { name: 'Anemias' },
    { name: 'Coagulación y plaquetas', ej: 'Trombopenia, alteraciones de la coagulación', alias: ['Coagulación'] },
    { name: 'Hemopatías', ej: 'Leucemias, linfomas, gammapatías' },
    { name: 'Oncología en AP', ej: 'Sospecha y derivación, efectos del tratamiento, urgencias oncológicas' }
  ] },
  { area: 'Locomotor y reumatología', alias: ['Locomotor y trauma', 'Locomotor', 'Traumatología'], groups: [
    { name: 'Columna', ej: 'Lumbalgia, cervicalgia, ciática' },
    { name: 'Hombro y miembro superior', ej: 'Hombro doloroso, codo, muñeca y mano' },
    { name: 'Cadera y miembro inferior', ej: 'Cadera, rodilla, tobillo y pie', alias: ['Rodilla y miembro inferior'] },
    { name: 'Fracturas y luxaciones', ej: 'Fracturas frecuentes, criterios de derivación' },
    { name: 'Partes blandas y deporte', ej: 'Tendinopatías, esguinces, roturas musculares' },
    { name: 'Reumatología', ej: 'Artrosis, gota, artritis, polimialgia' }
  ] },
  { area: 'Dermatología', groups: [
    { name: 'Eccemas y dermatitis', ej: 'Dermatitis atópica, de contacto, seborreica, psoriasis' },
    { name: 'Infecciones de la piel', ej: 'Micosis, verrugas, impétigo, escabiosis' },
    { name: 'Lesiones pigmentadas y tumores', ej: 'Nevus, melanoma, carcinomas, queratosis' },
    { name: 'Acné, rosácea, pelo y uñas' },
    { name: 'Urticaria y reacciones a fármacos' },
    { name: 'Heridas, quemaduras y úlceras', ej: 'Úlceras por presión y vasculares, quemaduras' }
  ] },
  { area: 'Otorrinolaringología', alias: ['ORL'], groups: [
    { name: 'Oído', ej: 'Otitis, tapón, hipoacusia súbita, acúfenos' },
    { name: 'Nariz y senos', ej: 'Epistaxis, rinitis, sinusitis' },
    { name: 'Faringe, laringe y cuello', ej: 'Faringoamigdalitis, disfonía, masas cervicales' },
    { name: 'Boca y dientes', ej: 'Aftas, infección dental' }
  ] },
  { area: 'Oftalmología', groups: [
    { name: 'Ojo rojo', ej: 'Conjuntivitis, queratitis, uveítis, glaucoma agudo' },
    { name: 'Pérdida de visión', ej: 'Súbita y progresiva' },
    { name: 'Traumatismos y cuerpos extraños' },
    { name: 'Párpados y vía lagrimal', ej: 'Orzuelo, chalazión, blefaritis' }
  ] },
  { area: 'Salud de la mujer', alias: ['Ginecología y obstetricia', 'Ginecología'], groups: [
    { name: 'Embarazo y puerperio', ej: 'Control, fármacos, urgencias obstétricas, lactancia', alias: ['Embarazo'] },
    { name: 'Anticoncepción', ej: 'Métodos, anticoncepción de urgencia' },
    { name: 'Menopausia' },
    { name: 'Patología ginecológica', ej: 'Sangrado anómalo, vulvovaginitis, dolor pélvico' },
    { name: 'Mama' }
  ] },
  { area: 'Pediatría', groups: [
    { name: 'Niño sano', ej: 'Revisiones, desarrollo, alimentación, vacunas infantiles' },
    { name: 'Fiebre e infecciones', ej: 'Fiebre sin foco, OMA, faringitis, ITU', alias: ['Fiebre'] },
    { name: 'Respiratorio', ej: 'Bronquiolitis, laringitis, crisis asmática' },
    { name: 'Digestivo', ej: 'Gastroenteritis y deshidratación, dolor abdominal' },
    { name: 'Urgencias pediátricas', ej: 'RCP pediátrica, convulsión febril, intoxicaciones' },
    { name: 'Piel, ortopedia y otros', ej: 'Exantemas, cojera, adolescencia' }
  ] },
  { area: 'Salud mental', groups: [
    { name: 'Ansiedad y depresión' },
    { name: 'Psicosis y trastorno bipolar' },
    { name: 'Urgencias psiquiátricas', ej: 'Agitación, riesgo suicida, ingreso involuntario' },
    { name: 'Adicciones', ej: 'Alcohol, tabaco, otras drogas, deshabituación' },
    { name: 'Sueño', ej: 'Insomnio, uso de hipnóticos' },
    { name: 'Conducta alimentaria y otros' }
  ] },
  { area: 'Geriatría y paliativos', groups: [
    { name: 'Valoración geriátrica y fragilidad', alias: ['Fragilidad'] },
    { name: 'Síndromes geriátricos', ej: 'Caídas, delirium, incontinencia, inmovilidad' },
    { name: 'Polimedicación y deprescripción' },
    { name: 'Cuidados paliativos', ej: 'Control de síntomas, sedación paliativa, últimos días', alias: ['Paliativos'] },
    { name: 'Atención domiciliaria' }
  ] },
  { area: 'Prevención y salud comunitaria', alias: ['Prevención'], groups: [
    { name: 'Cribados', ej: 'PAPPS: cáncer colorrectal, cérvix, mama, riesgo CV' },
    { name: 'Vacunas del adulto', alias: ['Vacunas'] },
    { name: 'Estilos de vida', ej: 'Ejercicio, alimentación, consejo breve' },
    { name: 'Atención familiar y comunitaria', ej: 'Entrevista clínica, genograma, recursos de la zona' },
    { name: 'Violencia y maltrato', ej: 'Violencia de género, maltrato infantil y al mayor' }
  ] },
  { area: 'Toxicología y medio ambiente', alias: ['Toxicología y agentes físicos', 'Toxicología'], groups: [
    { name: 'Intoxicaciones', ej: 'Fármacos, alcohol, drogas, monóxido de carbono, antídotos' },
    { name: 'Mordeduras y picaduras', ej: 'Víbora, himenópteros, garrapatas, perro' },
    { name: 'Calor, frío y altura', ej: 'Golpe de calor, hipotermia, congelaciones, mal de altura' },
    { name: 'Ahogamiento, electricidad y rayo' },
    { name: 'Rescate en montaña', ej: 'Valoración en el medio, inmovilización, evacuación' }
  ] },
  { area: 'Pruebas complementarias', alias: ['Pruebas e imagen', 'Pruebas'], groups: [
    { name: 'ECG' },
    { name: 'Radiología', ej: 'Radiografía de tórax, abdomen, huesos; TC' },
    { name: 'Ecografía clínica', ej: 'POCUS, eFAST', alias: ['Ecografía'] },
    { name: 'Analítica', ej: 'Interpretación, valores de referencia, gasometría' },
    { name: 'Otras pruebas', ej: 'Espirometría, MAPA, índice tobillo-brazo, retinografía' }
  ] },
  { area: 'Técnicas y procedimientos', alias: ['Técnicas'], groups: [
    { name: 'Heridas y suturas' },
    { name: 'Cirugía menor', ej: 'Lesiones cutáneas, uña encarnada, abscesos' },
    { name: 'Infiltraciones' },
    { name: 'Vendajes e inmovilizaciones' },
    { name: 'Sondas, vías y drenajes', ej: 'Sondaje vesical y nasogástrico, vía intraósea, paracentesis' }
  ] },
  { area: 'Farmacología', groups: [
    { name: 'Situaciones especiales', ej: 'Embarazo, lactancia, insuficiencia renal o hepática, anciano' },
    { name: 'Interacciones y efectos adversos' },
    { name: 'Dolor y opioides', ej: 'Escalera analgésica, rotación de opioides, equivalencias' },
    { name: 'Equivalencias y conversiones', ej: 'Corticoides, benzodiacepinas, insulinas' }
  ] },
  { area: 'Gestión y trámites', alias: ['Gestión', 'Burocracia'], groups: [
    { name: 'Incapacidad temporal', ej: 'Bajas, duración orientativa, mutuas' },
    { name: 'Documentos médico-legales', ej: 'Parte de lesiones, certificado de defunción, informes' },
    { name: 'Receta y visados' },
    { name: 'Bioética y derechos del paciente', ej: 'Consentimiento, voluntades anticipadas, eutanasia, confidencialidad' },
    { name: 'Organización del centro', ej: 'Circuitos, agendas, derivaciones' }
  ] },
  { area: 'Residencia y formación', alias: ['Residencia', 'Formación', 'Docencia'], groups: [
    { name: 'Guardias', ej: 'Organización, a quién llamar, circuitos del hospital' },
    { name: 'Rotaciones' },
    { name: 'Investigación y MBE', ej: 'Búsqueda bibliográfica, lectura crítica, estadística' },
    { name: 'Sesiones, cursos y congresos' },
    { name: 'Libro del residente y evaluación' }
  ] }
];

export const normName = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
/** ¿El nombre de una carpeta corresponde a esta área o grupo (nombre o nombres equivalentes)? */
export const sameName = (folderName, item) => [item.area || item.name, ...(item.alias || [])].some((n) => normName(n) === normName(folderName));

/**
 * «¿Dónde va?»: áreas y grupos que encajan con lo escrito (en el nombre o en los ejemplos).
 * Devuelve [{area, group|null, score}] ordenado (el nombre pesa más que los ejemplos).
 */
export function whereGoes(query, areas = NOTE_AREAS) {
  const words = normName(query).split(' ').filter((w) => w.length >= 2);
  if (!words.length) return [];
  const out = [];
  const scoreOf = (name, ej, alias) => {
    const n = normName([name, ...(alias || [])].join(' ')), e = normName(ej || '');
    let s = 0;
    for (const w of words) {
      if (n.includes(w)) s += 3;
      else if (e.includes(w)) s += 2;
      else return 0;
    }
    return s;
  };
  for (const a of areas) {
    const sa = scoreOf(a.area, '', a.alias);
    if (sa) out.push({ area: a.area, group: null, score: sa });
    for (const g of a.groups) {
      const sg = scoreOf(g.name, g.ej, g.alias);
      if (sg) out.push({ area: a.area, group: g.name, score: sg + 0.5 });
    }
  }
  return out.sort((x, y) => y.score - x.score);
}
