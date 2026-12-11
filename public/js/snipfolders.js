// v2.20.0 · Carpetas sugeridas para Prerredactados (sin DOM; pruebas en tools/tests/notefolders.test.mjs)
//
// Por tipo de texto y, en tratamientos, por aparato con los MISMOS nombres que las áreas de Apuntes (así un
// prerredactado incrustado desde un apunte de Dermatología cae en «Tratamientos › Dermatología»).
// Lo frecuente no lleva carpeta propia: se marca con ⭐ Favoritos (y sale en «Más usados»).
// Pediatría, aparte (dosis y textos distintos). Nombres de prerredactado: «Patología · variante».
//
// Formato igual que NOTE_AREAS: { area, alias?, groups: [{ name, ej?, alias? }] }. `ej` = ejemplos de
// prerredactados (solo de guía: no se crean como carpetas).

const g = (name, ej = [], alias) => ({ name, temas: [], ej, ...(alias ? { alias } : {}) });

export const SNIP_AREAS = [
  { area: 'Tratamientos', alias: ['Tratamiento', 'Pautas'], groups: [
    g('Cardiovascular', ['HTA · Inicio de tratamiento', 'Dislipemia · Estatina']),
    g('Respiratorio', ['Asma · Crisis leve', 'EPOC · Agudización', 'Bronquitis aguda']),
    g('Digestivo', ['Gastroenteritis · Adulto', 'ERGE', 'Estreñimiento']),
    g('Neurología', ['Migraña · Crisis', 'Vértigo periférico']),
    g('Nefrourología', ['ITU · Cistitis no complicada mujer', 'Cólico renal']),
    g('Endocrino y metabolismo', ['DM2 · Inicio de metformina', 'Hipotiroidismo']),
    g('Infecciosas', ['Faringoamigdalitis estreptocócica', 'Herpes zóster']),
    g('Hematología y oncología', ['Anemia ferropénica · Hierro oral']),
    g('Locomotor y traumatología', ['Lumbalgia aguda', 'Esguince de tobillo']),
    g('Reumatología', ['Gota · Crisis', 'Artrosis']),
    g('Dermatología', ['Acné · Leve', 'Acné · Moderado', 'Dermatitis atópica · Brote']),
    g('Alergia', ['Urticaria aguda', 'Rinitis alérgica']),
    g('Otorrinolaringología', ['Otitis externa', 'Sinusitis aguda']),
    g('Oftalmología', ['Conjuntivitis bacteriana', 'Orzuelo']),
    g('Salud de la mujer', ['Candidiasis vulvovaginal', 'Anticoncepción de urgencia']),
    g('Salud mental', ['Insomnio · Higiene del sueño', 'Ansiedad · Inicio de ISRS']),
    g('Geriatría', ['Deprescripción']),
    g('Cuidados paliativos', ['Dolor · Opioides', 'Sedación paliativa']),
    g('Urgencias y emergencias', ['Anafilaxia', 'Crisis hipertensiva']),
    g('Toxicología', ['Intoxicación por paracetamol']),
    g('Montaña, rescate y medio natural', ['Mal agudo de montaña', 'Hipotermia leve'])
  ] },
  { area: 'Pediatría', alias: ['Pediatria', 'Niños'], groups: [
    g('Tratamientos', ['Fiebre · Antitérmicos', 'OMA · Amoxicilina', 'Bronquiolitis · Medidas']),
    g('Exploración', ['Exploración normal del lactante', 'Exploración normal del niño']),
    g('Revisiones del niño sano', ['Revisión 15 meses', 'Calendario vacunal']),
    g('Consejos a padres', ['Fiebre · Cuándo volver', 'Gastroenteritis · Rehidratación oral']),
    g('Informes y derivaciones', ['Derivación a urgencias pediátricas'])
  ] },
  { area: 'Exploración física', alias: ['Exploración', 'Exploraciones'], groups: [
    g('General', ['Exploración física normal (completa)']),
    g('Cardiorrespiratoria', ['AC y AP normales']),
    g('Abdominal', ['Abdomen normal']),
    g('Neurológica', ['Exploración neurológica normal', 'Pares craneales']),
    g('Locomotor', ['Hombro', 'Rodilla', 'Columna lumbar']),
    g('ORL', ['Otoscopia normal', 'Orofaringe']),
    g('Oftalmológica', ['Ojo rojo']),
    g('Piel y mucosas', ['Descripción de lesiones']),
    g('Ginecológica y mama'),
    g('Urológica'),
    g('Psicopatológica', ['Exploración psicopatológica normal'])
  ] },
  { area: 'Plantillas de visita', alias: ['Plantillas', 'Visitas'], groups: [
    g('Primera visita y anamnesis', ['Anamnesis completa', 'Antecedentes']),
    g('Crónicos', ['HTA · Control', 'DM2 · Control', 'EPOC · Control', 'Anticoagulación · Control']),
    g('Revisiones preventivas', ['Salud del adulto', 'Valoración geriátrica']),
    g('Domicilio y paliativos', ['Visita domiciliaria']),
    g('Urgencias y guardia', ['Evolución en observación', 'Reevaluación'])
  ] },
  { area: 'Informes y derivaciones', alias: ['Informes', 'Derivaciones'], groups: [
    g('Interconsultas', ['Derivación a Dermatología', 'Derivación a Cardiología']),
    g('Derivación a urgencias', ['Derivación al hospital']),
    g('Informes clínicos', ['Informe de alta de urgencias', 'Informe para otro médico']),
    g('Traslado y 061', ['Informe de asistencia prehospitalaria'])
  ] },
  { area: 'Trámites', alias: ['Gestión y trámites', 'Burocracia'], groups: [
    g('Incapacidad temporal', ['Baja', 'Confirmación', 'Alta']),
    g('Recetas y visados'),
    g('Certificados y justificantes', ['Justificante de asistencia', 'Certificado de salud']),
    g('Dependencia y servicios sociales')
  ] },
  { area: 'Consejos y altas', alias: ['Consejos', 'Altas'], groups: [
    g('Alta de urgencias', ['Signos de alarma · Cefalea', 'Signos de alarma · Dolor abdominal']),
    g('Consejos de salud', ['Dieta mediterránea', 'Dejar de fumar']),
    g('Hojas de cuidados')
  ] }
];

/** Ruta de carpetas de Prerredactados donde va por defecto el prerredactado incrustado desde un apunte.
 *  notePath = nombres de las carpetas del apunte (de la raíz hacia dentro). */
export function embedFolderPath(notePath = []) {
  const area = (notePath[0] || '').trim();
  const n = area.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  if (n.startsWith('pediatr')) return ['Pediatría', 'Tratamientos'];
  return area ? ['Tratamientos', area] : ['Tratamientos'];
}
