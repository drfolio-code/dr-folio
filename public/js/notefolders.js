// v2.16.0 · Carpetas sugeridas para Apuntes (sin DOM; pruebas en tools/tests/notefolders.test.mjs)
//
// Pensadas para Adrián: médico de familia (AP), con urgencias, 061 y medicina de rescate en montaña.
// Tres niveles como mucho: Área › Grupo › Tema. Las áreas y los grupos son el armazón; los temas son la lista
// de apuntes que irán saliendo (se pueden crear ya como carpetas o dejarlos como guía).
//
// Dónde va cada cosa:
// - Una enfermedad va en su aparato, con su manejo urgente incluido (el SCA va en Cardiovascular).
// - Cómo enfocar un síntoma o una alteración analítica → «Síntomas y diagnóstico diferencial».
// - Lo transversal de los primeros minutos (RCP, vía aérea, shock, trauma grave, 061) → «Urgencias y emergencias».
// - Lo propio del medio (frío, altura, avalanchas, rescate) → «Montaña, rescate y medio natural».
// - El sitio donde se usa (AP, Urgencias, 061, montaña) va además en etiquetas.
// - Sin cajones de sastre: ningún grupo se llama «otros».
//
// Formato: { area, alias?, groups: [{ name, temas: [...], alias? }] }. `alias` = nombres antiguos o equivalentes
// para reconocer carpetas que ya existen (no se crean repetidas).

const g = (name, temas = [], alias) => ({ name, temas, ...(alias ? { alias } : {}) });

export const NOTE_AREAS = [
  { area: 'Urgencias y emergencias', alias: ['Emergencias', 'Urgencias'], groups: [
    g('Soporte vital', ['RCP básica y DEA', 'Soporte vital avanzado', 'Soporte vital pediátrico y neonatal', 'Cuidados posparada', 'Decisiones y ética en RCP']),
    g('Vía aérea y ventilación', ['Manejo básico de la vía aérea', 'Secuencia rápida de intubación', 'Vía aérea difícil', 'Oxigenoterapia', 'Ventilación no invasiva', 'Ventilación mecánica básica'], ['Vía aérea']),
    g('Shock y sepsis', ['Shock: valoración y tipos', 'Sepsis y shock séptico', 'Fluidoterapia', 'Fármacos vasoactivos'], ['Shock']),
    g('Trauma grave', ['Valoración primaria ABCDE', 'Traumatismo craneoencefálico', 'Trauma torácico', 'Trauma abdominal', 'Trauma pélvico y de extremidades', 'Lesión medular', 'Hemorragia masiva', 'Gran quemado'], ['Politrauma', 'Trauma']),
    g('Analgesia y sedación', ['Analgesia en urgencias', 'Sedoanalgesia para procedimientos', 'Bloqueos nerviosos']),
    g('Atención prehospitalaria y 061', ['Triaje', 'Seguridad en la escena', 'Transporte sanitario', 'Transporte interhospitalario', 'Regulación y coordinación', 'Incidentes con múltiples víctimas'], ['061', 'Prehospitalaria'])
  ] },
  { area: 'Síntomas y diagnóstico diferencial', alias: ['Diagnóstico diferencial', 'Síntomas'], groups: [
    g('Dolor', ['Dolor torácico', 'Dolor abdominal', 'Dolor lumbar', 'Dolor articular', 'Dolor crónico']),
    g('Síntomas cardiorrespiratorios', ['Disnea', 'Síncope', 'Palpitaciones', 'Edemas', 'Tos crónica', 'Hemoptisis']),
    g('Síntomas neurológicos', ['Cefalea', 'Mareo', 'Alteración del nivel de conciencia', 'Pérdida de fuerza', 'Parestesias', 'Temblor']),
    g('Síntomas digestivos', ['Náuseas y vómitos', 'Disfagia', 'Diarrea', 'Estreñimiento', 'Ictericia', 'Rectorragia']),
    g('Síntomas generales', ['Fiebre sin foco', 'Astenia', 'Pérdida de peso', 'Adenopatías', 'Prurito', 'Sudoración nocturna']),
    g('Alteraciones analíticas', ['Anemia', 'Hipertransaminasemia', 'Alteraciones del sodio y el potasio', 'Elevación de PCR y VSG', 'Proteinuria y hematuria', 'Leucocitosis y leucopenia'])
  ] },
  { area: 'Cardiovascular', groups: [
    g('Riesgo cardiovascular', ['Cálculo del riesgo (SCORE2)', 'Prevención secundaria', 'Ejercicio y dieta en el riesgo CV'], ['Factores de riesgo']),
    g('Hipertensión arterial', ['Diagnóstico, AMPA y MAPA', 'Tratamiento', 'HTA resistente', 'Urgencia y emergencia hipertensiva'], ['HTA']),
    g('Dislipemia', ['Objetivos de LDL', 'Estatinas y otros hipolipemiantes', 'Hipertrigliceridemia']),
    g('Cardiopatía isquémica', ['SCA con elevación del ST', 'SCA sin elevación del ST', 'Angina estable', 'Seguimiento tras un infarto']),
    g('Insuficiencia cardiaca', ['Insuficiencia cardiaca crónica', 'Descompensación y edema agudo de pulmón', 'Tratamiento que cambia el pronóstico']),
    g('Arritmias', ['Fibrilación y flutter auricular', 'Taquicardias supraventriculares', 'Taquicardias ventriculares', 'Bradiarritmias y bloqueos', 'Marcapasos y DAI', 'QT largo']),
    g('Válvulas, miocardio y pericardio', ['Estenosis aórtica', 'Insuficiencia mitral', 'Prótesis valvulares', 'Endocarditis', 'Pericarditis y taponamiento', 'Miocarditis y miocardiopatías']),
    g('Enfermedad arterial', ['Arteriopatía periférica', 'Isquemia arterial aguda', 'Aneurisma de aorta', 'Síndrome aórtico agudo'], ['Enfermedad vascular']),
    g('Enfermedad venosa', ['Trombosis venosa profunda', 'Trombosis venosa superficial', 'Insuficiencia venosa y varices']),
    g('Anticoagulación y antiagregación', ['Anticoagulantes de acción directa', 'Acenocumarol e INR', 'Terapia puente y cirugía', 'Sangrado en el anticoagulado', 'Antiagregación'])
  ] },
  { area: 'Respiratorio', groups: [
    g('Asma', ['Diagnóstico', 'Tratamiento de mantenimiento', 'Crisis asmática', 'Inhaladores y técnica']),
    g('EPOC', ['Diagnóstico y clasificación', 'Tratamiento en fase estable', 'Agudización', 'Oxigenoterapia domiciliaria']),
    g('Infecciones respiratorias', ['Catarro y gripe', 'COVID-19', 'Bronquitis aguda', 'Neumonía', 'Tos ferina']),
    g('Tromboembolismo pulmonar', ['Sospecha y diagnóstico', 'Tratamiento']),
    g('Pleura', ['Derrame pleural', 'Neumotórax']),
    g('Nódulo y cáncer de pulmón', ['Nódulo pulmonar', 'Cáncer de pulmón']),
    g('Enfermedades intersticiales y bronquiectasias', ['Enfermedad pulmonar intersticial', 'Bronquiectasias', 'Sarcoidosis']),
    g('Sueño e insuficiencia respiratoria', ['Apnea obstructiva del sueño', 'Insuficiencia respiratoria crónica'])
  ] },
  { area: 'Digestivo', groups: [
    g('Esófago y estómago', ['Reflujo gastroesofágico', 'Dispepsia', 'Helicobacter pylori', 'Úlcera péptica']),
    g('Intestino', ['Gastroenteritis aguda', 'Colon irritable', 'Enfermedad inflamatoria intestinal', 'Celiaquía', 'Diverticulitis']),
    g('Hígado', ['Hepatitis víricas', 'Hígado graso', 'Cirrosis y sus complicaciones', 'Hepatopatía alcohólica'], ['Hígado, vías biliares y páncreas', 'Hígado y vías biliares']),
    g('Vías biliares y páncreas', ['Cólico biliar y colecistitis', 'Colangitis', 'Pancreatitis aguda']),
    g('Hemorragia digestiva', ['Hemorragia digestiva alta', 'Hemorragia digestiva baja']),
    g('Abdomen agudo', ['Apendicitis', 'Obstrucción intestinal', 'Isquemia mesentérica', 'Hernias complicadas'], ['Abdomen agudo y proctología']),
    g('Proctología', ['Hemorroides', 'Fisura anal', 'Absceso y fístula perianal', 'Sinus pilonidal'])
  ] },
  { area: 'Neurología', groups: [
    g('Ictus y AIT', ['Código ictus', 'Ataque isquémico transitorio', 'Hemorragia cerebral', 'Hemorragia subaracnoidea', 'Prevención secundaria'], ['Ictus']),
    g('Cefaleas', ['Migraña', 'Cefalea tensional', 'Cefalea en racimos', 'Signos de alarma']),
    g('Epilepsia y crisis', ['Primera crisis', 'Estatus epiléptico', 'Fármacos antiepilépticos'], ['Epilepsia']),
    g('Vértigo y mareo', ['VPPB y maniobras', 'Neuritis vestibular', 'Vértigo central'], ['Vértigo']),
    g('Demencias y deterioro cognitivo', ['Deterioro cognitivo leve', 'Enfermedad de Alzheimer', 'Síntomas conductuales de la demencia'], ['Demencias']),
    g('Parkinson y movimientos anormales', ['Enfermedad de Parkinson', 'Temblor esencial']),
    g('Nervio periférico y músculo', ['Parálisis facial', 'Polineuropatías', 'Síndrome de Guillain-Barré', 'Túnel carpiano y otros atrapamientos', 'Miastenia']),
    g('Infecciones y desmielinizantes', ['Meningitis', 'Encefalitis', 'Esclerosis múltiple'])
  ] },
  { area: 'Nefrourología', alias: ['Nefrología', 'Urología'], groups: [
    g('Enfermedad renal crónica', ['Estadios y seguimiento', 'Ajuste de fármacos', 'Cuándo derivar'], ['Enfermedad renal y fracaso renal', 'Insuficiencia renal']),
    g('Fracaso renal agudo'),
    g('Iones y ácido-base', ['Hiponatremia', 'Hipernatremia', 'Hipopotasemia', 'Hiperpotasemia', 'Gasometría'], ['Iones']),
    g('Infecciones urinarias', ['Cistitis', 'Pielonefritis', 'ITU en el varón y prostatitis', 'Bacteriuria asintomática', 'ITU en el portador de sonda']),
    g('Litiasis y cólico renal', [], ['Litiasis']),
    g('Próstata y vejiga', ['Hiperplasia benigna de próstata', 'PSA y cáncer de próstata', 'Incontinencia urinaria', 'Vejiga hiperactiva'], ['Próstata y síntomas urinarios', 'Próstata']),
    g('Urgencias urológicas', ['Retención urinaria', 'Escroto agudo', 'Hematuria', 'Priapismo']),
    g('Salud sexual masculina', ['Disfunción eréctil', 'Eyaculación precoz'])
  ] },
  { area: 'Endocrino y metabolismo', alias: ['Endocrino'], groups: [
    g('Diabetes', ['Diagnóstico y objetivos', 'Antidiabéticos no insulínicos', 'Insulinización', 'Complicaciones crónicas', 'Pie diabético']),
    g('Urgencias en diabetes', ['Hipoglucemia', 'Cetoacidosis', 'Estado hiperosmolar', 'Diabetes y enfermedad intercurrente']),
    g('Tiroides', ['Hipotiroidismo', 'Hipertiroidismo', 'Nódulo tiroideo', 'Tiroides y embarazo']),
    g('Obesidad y nutrición', ['Obesidad', 'Desnutrición', 'Suplementos y nutrición enteral'], ['Dislipemia y obesidad']),
    g('Metabolismo óseo y calcio', ['Osteoporosis', 'Hipercalcemia e hipocalcemia', 'Vitamina D'], ['Osteoporosis y metabolismo óseo']),
    g('Suprarrenal e hipófisis', ['Insuficiencia suprarrenal', 'Tratamiento y retirada de corticoides', 'Incidentaloma suprarrenal'])
  ] },
  { area: 'Infecciosas', alias: ['Enfermedades infecciosas'], groups: [
    g('Uso de antibióticos', ['Antibioterapia empírica', 'Alergia a betalactámicos', 'Duración de los tratamientos'], ['Antibióticos']),
    g('Piel y partes blandas', ['Celulitis y erisipela', 'Abscesos', 'Herpes zóster', 'Mordeduras infectadas']),
    g('Infecciones de transmisión sexual', ['Uretritis y cervicitis', 'Sífilis', 'Herpes genital', 'Profilaxis postexposición'], ['ITS', 'ITS y VIH']),
    g('VIH', ['Diagnóstico', 'Paciente con VIH en AP', 'Profilaxis preexposición']),
    g('Tuberculosis', ['Infección tuberculosa latente', 'Enfermedad tuberculosa', 'Estudio de contactos'], ['Tuberculosis y otras']),
    g('Viajero e infecciones importadas', ['Consejo al viajero', 'Fiebre al regreso', 'Paludismo']),
    g('Zoonosis y parásitos', ['Fiebre botonosa y rickettsiosis', 'Enfermedad de Lyme', 'Brucelosis', 'Parasitosis intestinales'])
  ] },
  { area: 'Hematología y oncología', alias: ['Hematología', 'Oncología'], groups: [
    g('Anemias', ['Anemia ferropénica', 'Déficit de B12 y fólico', 'Anemia de trastornos crónicos', 'Hemólisis']),
    g('Hemostasia y plaquetas', ['Trombopenia', 'Alteraciones de la coagulación', 'Hemofilia y von Willebrand'], ['Coagulación y plaquetas', 'Coagulación']),
    g('Hemopatías', ['Leucemias', 'Linfomas', 'Gammapatías monoclonales', 'Poliglobulia y trombocitosis']),
    g('Transfusión', ['Hemoderivados e indicaciones', 'Reacciones transfusionales']),
    g('Oncología en AP', ['Sospecha y vías rápidas', 'Seguimiento del superviviente', 'Efectos adversos del tratamiento'], ['Oncología']),
    g('Urgencias oncológicas', ['Neutropenia febril', 'Compresión medular', 'Síndrome de vena cava superior', 'Hipercalcemia tumoral'])
  ] },
  { area: 'Locomotor y traumatología', alias: ['Locomotor y reumatología', 'Locomotor y trauma', 'Locomotor', 'Traumatología'], groups: [
    g('Columna', ['Lumbalgia', 'Ciática', 'Cervicalgia', 'Dorsalgia', 'Fractura vertebral']),
    g('Hombro', ['Hombro doloroso', 'Luxación de hombro', 'Fractura de clavícula y húmero'], ['Hombro y miembro superior']),
    g('Codo, muñeca y mano', ['Epicondilitis', 'Fracturas de muñeca', 'Lesiones de la mano y los dedos', 'Dedo en resorte y De Quervain']),
    g('Cadera y pelvis', ['Coxalgia', 'Fractura de cadera'], ['Cadera y miembro inferior', 'Rodilla y miembro inferior']),
    g('Rodilla', ['Gonalgia', 'Lesiones de menisco y ligamentos', 'Derrame articular']),
    g('Tobillo y pie', ['Esguince de tobillo', 'Fascitis plantar', 'Metatarsalgia', 'Fracturas de tobillo y pie']),
    g('Fracturas y luxaciones', ['Principios de tratamiento', 'Criterios de derivación', 'Síndrome compartimental']),
    g('Lesiones deportivas', ['Roturas musculares', 'Tendinopatías', 'Vuelta a la actividad'], ['Partes blandas y deporte'])
  ] },
  { area: 'Reumatología', groups: [
    g('Artrosis'),
    g('Artritis', ['Monoartritis aguda', 'Gota y pseudogota', 'Artritis reumatoide', 'Espondiloartritis']),
    g('Polimialgia y vasculitis', ['Polimialgia reumática', 'Arteritis de células gigantes', 'Otras vasculitis']),
    g('Enfermedades del tejido conectivo', ['Lupus', 'Síndrome de Sjögren', 'Esclerodermia']),
    g('Fibromialgia y dolor crónico')
  ] },
  { area: 'Dermatología', groups: [
    g('Eccemas y dermatitis', ['Dermatitis atópica', 'Dermatitis de contacto', 'Dermatitis seborreica']),
    g('Psoriasis y lesiones descamativas', ['Psoriasis', 'Pitiriasis rosada', 'Liquen plano']),
    g('Infecciones de la piel', ['Micosis superficiales', 'Verrugas y moluscos', 'Impétigo', 'Escabiosis y pediculosis']),
    g('Lesiones pigmentadas y tumores', ['Nevus y dermatoscopia', 'Melanoma', 'Carcinoma basocelular y epidermoide', 'Queratosis actínicas y seborreicas']),
    g('Acné y rosácea'),
    g('Pelo y uñas', ['Alopecias', 'Onicomicosis', 'Uña encarnada']),
    g('Urticaria y reacciones a fármacos', ['Urticaria aguda y crónica', 'Toxicodermias graves']),
    g('Heridas, úlceras y quemaduras', ['Úlceras por presión', 'Úlceras vasculares', 'Quemaduras', 'Cura en ambiente húmedo'])
  ] },
  { area: 'Alergia', alias: ['Alergología', 'Alergia e inmunología'], groups: [
    g('Anafilaxia', ['Tratamiento', 'Autoinyector de adrenalina']),
    g('Alergia a fármacos', ['Alergia a antibióticos', 'Alergia a AINE']),
    g('Alergia alimentaria y a himenópteros'),
    g('Rinitis y conjuntivitis alérgica'),
    g('Angioedema', ['Angioedema por IECA', 'Angioedema hereditario'])
  ] },
  { area: 'Otorrinolaringología', alias: ['ORL'], groups: [
    g('Oído', ['Otitis externa', 'Otitis media', 'Tapón de cerumen', 'Hipoacusia súbita', 'Acúfenos']),
    g('Nariz y senos', ['Epistaxis', 'Rinitis', 'Sinusitis', 'Cuerpo extraño nasal']),
    g('Faringe y laringe', ['Faringoamigdalitis', 'Absceso periamigdalino', 'Disfonía'], ['Faringe, laringe y cuello']),
    g('Cuello y glándulas salivales', ['Masas cervicales', 'Parotiditis y sialolitiasis']),
    g('Boca y dientes', ['Aftas y lesiones orales', 'Infección odontógena', 'Traumatismo dental'])
  ] },
  { area: 'Oftalmología', groups: [
    g('Ojo rojo', ['Conjuntivitis', 'Queratitis', 'Uveítis', 'Glaucoma agudo', 'Hiposfagma']),
    g('Pérdida de visión', ['Pérdida de visión súbita', 'Pérdida de visión progresiva', 'Retinopatía diabética']),
    g('Traumatismos y cuerpos extraños', ['Cuerpo extraño corneal', 'Erosión corneal', 'Causticación', 'Traumatismo ocular']),
    g('Párpados y vía lagrimal', ['Orzuelo y chalazión', 'Blefaritis', 'Dacriocistitis'])
  ] },
  { area: 'Salud de la mujer', alias: ['Ginecología y obstetricia', 'Ginecología'], groups: [
    g('Embarazo', ['Control del embarazo', 'Fármacos en el embarazo', 'Urgencias obstétricas', 'Parto extrahospitalario']),
    g('Puerperio y lactancia', ['Problemas del puerperio', 'Lactancia materna'], ['Embarazo y puerperio']),
    g('Anticoncepción', ['Métodos hormonales', 'DIU e implante', 'Anticoncepción de urgencia']),
    g('Menopausia'),
    g('Patología ginecológica', ['Sangrado uterino anómalo', 'Vulvovaginitis', 'Dolor pélvico', 'Amenorrea']),
    g('Mama', ['Nódulo mamario', 'Mastalgia', 'Mastitis'])
  ] },
  { area: 'Pediatría', groups: [
    g('Niño sano', ['Revisiones del niño sano', 'Desarrollo psicomotor', 'Alimentación', 'Calendario vacunal infantil']),
    g('Recién nacido y lactante', ['Ictericia neonatal', 'Cólico y llanto del lactante', 'Problemas del cordón y la piel']),
    g('Fiebre e infecciones', ['Fiebre sin foco', 'Otitis media aguda', 'Faringoamigdalitis', 'Infección urinaria', 'Exantemas'], ['Fiebre']),
    g('Respiratorio', ['Bronquiolitis', 'Laringitis', 'Asma y sibilancias', 'Neumonía']),
    g('Digestivo', ['Gastroenteritis y deshidratación', 'Dolor abdominal', 'Estreñimiento', 'Reflujo']),
    g('Urgencias pediátricas', ['RCP pediátrica', 'Convulsión febril', 'Intoxicaciones', 'Traumatismo craneal', 'Sospecha de maltrato']),
    g('Ortopedia infantil', ['Cojera', 'Pronación dolorosa', 'Pie plano y alteraciones de la marcha']),
    g('Adolescencia', ['Entrevista al adolescente', 'Salud sexual', 'Consumo de tóxicos'])
  ] },
  { area: 'Salud mental', groups: [
    g('Ansiedad', ['Trastorno de ansiedad generalizada', 'Crisis de pánico', 'Fobias']),
    g('Depresión', ['Diagnóstico y tratamiento', 'Depresión resistente']),
    g('Psicosis y trastorno bipolar', ['Primer episodio psicótico', 'Esquizofrenia', 'Trastorno bipolar']),
    g('Urgencias psiquiátricas', ['Agitación', 'Riesgo suicida', 'Ingreso involuntario']),
    g('Adicciones', ['Alcohol', 'Tabaco', 'Cannabis', 'Opioides', 'Benzodiacepinas']),
    g('Sueño', ['Insomnio', 'Uso de hipnóticos']),
    g('Trastornos de la conducta alimentaria'),
    g('Psicofármacos', ['Antidepresivos', 'Benzodiacepinas', 'Antipsicóticos', 'Eutimizantes']),
    g('Duelo y crisis vitales')
  ] },
  { area: 'Geriatría', alias: ['Geriatría y paliativos'], groups: [
    g('Valoración geriátrica y fragilidad', ['Valoración integral', 'Fragilidad'], ['Fragilidad']),
    g('Síndromes geriátricos', ['Caídas', 'Delirium', 'Incontinencia', 'Inmovilidad', 'Disfagia']),
    g('Polimedicación y deprescripción'),
    g('Atención domiciliaria y residencias')
  ] },
  { area: 'Cuidados paliativos', alias: ['Paliativos'], groups: [
    g('Control de síntomas', ['Dolor', 'Disnea', 'Náuseas y vómitos', 'Estreñimiento', 'Delirium']),
    g('Vía subcutánea e infusores'),
    g('Sedación paliativa'),
    g('Últimos días y duelo', ['Situación de últimos días', 'Comunicación de malas noticias', 'Duelo'])
  ] },
  { area: 'Prevención y salud comunitaria', alias: ['Prevención'], groups: [
    g('Cribados', ['Cáncer colorrectal', 'Cáncer de cérvix', 'Cáncer de mama', 'Otros cribados del PAPPS']),
    g('Vacunas del adulto', ['Calendario del adulto', 'Grupos de riesgo', 'Vacunas del viajero'], ['Vacunas']),
    g('Estilos de vida', ['Actividad física', 'Alimentación', 'Consejo breve', 'Alcohol de riesgo']),
    g('Atención familiar', ['Entrevista clínica', 'Genograma', 'Ciclo vital familiar'], ['Atención familiar y comunitaria']),
    g('Salud comunitaria', ['Recursos de la zona', 'Actividades comunitarias']),
    g('Violencia y maltrato', ['Violencia de género', 'Maltrato infantil', 'Maltrato a la persona mayor']),
    g('Salud laboral')
  ] },
  { area: 'Toxicología', alias: ['Toxicología y medio ambiente', 'Toxicología y agentes físicos'], groups: [
    g('Manejo general del intoxicado', ['Valoración inicial', 'Descontaminación', 'Antídotos']),
    g('Intoxicación por fármacos', ['Paracetamol', 'Benzodiacepinas', 'Antidepresivos', 'Digoxina']),
    g('Alcohol y drogas de abuso', ['Intoxicación etílica', 'Abstinencia alcohólica', 'Estimulantes', 'Opioides']),
    g('Gases y humo', ['Monóxido de carbono', 'Inhalación de humo y cianuro']),
    g('Productos domésticos e industriales', ['Cáusticos', 'Hidrocarburos', 'Pesticidas']),
    g('Setas y plantas')
  ] },
  { area: 'Montaña, rescate y medio natural', alias: ['Montaña', 'Rescate', 'Medicina de montaña', 'Rescate en montaña'], groups: [
    g('Frío', ['Hipotermia', 'Congelaciones', 'Lesiones por frío no congelante']),
    g('Calor', ['Golpe de calor', 'Agotamiento por calor', 'Hiponatremia del ejercicio'], ['Calor, frío y altura']),
    g('Altitud', ['Mal agudo de montaña', 'Edema cerebral de altura', 'Edema pulmonar de altura', 'Prevención y aclimatación']),
    g('Avalanchas'),
    g('Rayo, ahogamiento y electricidad', [], ['Ahogamiento, electricidad y rayo']),
    g('Mordeduras y picaduras', ['Víboras', 'Himenópteros', 'Garrapatas', 'Arañas y escorpiones', 'Perros y otros mamíferos']),
    g('Trauma en montaña', ['Valoración en el medio', 'Inmovilización improvisada', 'Analgesia en el medio', 'Hemorragia y torniquete']),
    g('Rescate y evacuación', ['Organización del rescate', 'Rescate con helicóptero', 'Triaje en montaña', 'Comunicaciones'], ['Rescate en montaña']),
    g('Botiquín y expediciones', ['Botiquín de montaña', 'Consejo al montañero', 'Patología de expedición'])
  ] },
  { area: 'Pruebas complementarias', alias: ['Pruebas e imagen', 'Pruebas'], groups: [
    g('ECG', ['Lectura sistemática', 'Isquemia', 'Arritmias', 'Trastornos de la conducción']),
    g('Radiología', ['Radiografía de tórax', 'Radiografía de abdomen', 'Radiología osteoarticular', 'TC craneal']),
    g('Ecografía clínica', ['Ecografía a pie de cama (POCUS)', 'eFAST', 'Ecografía en AP'], ['Ecografía']),
    g('Analítica', ['Interpretación general', 'Gasometría', 'Orina y sedimento']),
    g('Pruebas funcionales', ['Espirometría', 'AMPA y MAPA', 'Índice tobillo-brazo', 'Holter', 'Retinografía'], ['Otras pruebas'])
  ] },
  { area: 'Técnicas y procedimientos', alias: ['Técnicas'], groups: [
    g('Heridas y suturas', ['Valoración de la herida', 'Técnicas de sutura', 'Pegamento y tiras', 'Profilaxis antitetánica']),
    g('Cirugía menor', ['Extirpación de lesiones cutáneas', 'Uña encarnada', 'Drenaje de abscesos']),
    g('Infiltraciones', ['Hombro', 'Rodilla', 'Codo y mano', 'Pie']),
    g('Vendajes e inmovilizaciones', ['Férulas', 'Vendajes funcionales']),
    g('Sondajes', ['Sondaje vesical', 'Sondaje nasogástrico'], ['Sondas, vías y drenajes']),
    g('Accesos vasculares', ['Vía periférica', 'Vía intraósea']),
    g('Punciones', ['Paracentesis', 'Toracocentesis', 'Artrocentesis', 'Punción lumbar'])
  ] },
  { area: 'Farmacología', groups: [
    g('Situaciones especiales', ['Embarazo', 'Lactancia', 'Insuficiencia renal', 'Insuficiencia hepática', 'Anciano']),
    g('Interacciones y efectos adversos'),
    g('Dolor y opioides', ['Escalera analgésica', 'Rotación de opioides', 'Dolor neuropático']),
    g('Corticoides', ['Equivalencias', 'Pautas de descenso']),
    g('Equivalencias y conversiones', ['Benzodiacepinas', 'Insulinas', 'Opioides'])
  ] },
  { area: 'Gestión y trámites', alias: ['Gestión', 'Burocracia'], groups: [
    g('Incapacidad temporal', ['Bajas y altas', 'Duración orientativa', 'Mutuas e inspección']),
    g('Documentos médico-legales', ['Parte de lesiones', 'Certificado de defunción', 'Informes y certificados']),
    g('Receta y visados'),
    g('Bioética y derechos del paciente', ['Consentimiento informado', 'Voluntades anticipadas', 'Eutanasia', 'Confidencialidad', 'Menor maduro']),
    g('Organización del centro', ['Circuitos y derivaciones', 'Agenda y demanda'])
  ] },
  { area: 'Residencia y formación', alias: ['Residencia', 'Formación', 'Docencia'], groups: [
    g('Guardias', ['Organización de la guardia', 'A quién llamar', 'Circuitos del hospital']),
    g('Rotaciones'),
    g('Investigación y MBE', ['Búsqueda bibliográfica', 'Lectura crítica', 'Estadística', 'Proyectos de investigación']),
    g('Sesiones, cursos y congresos'),
    g('Libro del residente y evaluación')
  ] }
];

export const normName = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
/** ¿El nombre de una carpeta corresponde a esta área o grupo (nombre o nombres equivalentes)? */
export const sameName = (folderName, item) => [item.area || item.name, ...(item.alias || [])].some((n) => normName(n) === normName(folderName));

/**
 * «¿Dónde va?»: áreas, grupos y temas que encajan con lo escrito.
 * Devuelve [{area, group|null, tema|null, score}] ordenado (cuanto más concreto y más exacto, antes).
 */
export function whereGoes(query, areas = NOTE_AREAS) {
  const words = normName(query).split(' ').filter((w) => w.length >= 2);
  if (!words.length) return [];
  const out = [];
  const scoreOf = (...names) => {
    const n = normName(names.flat().filter(Boolean).join(' '));
    let s = 0;
    for (const w of words) {
      if (new RegExp(`(^| )${w}`).test(n)) s += 3; else if (n.includes(w)) s += 2; else return 0;
    }
    return s;
  };
  for (const a of areas) {
    const sa = scoreOf(a.area, a.alias || []);
    if (sa) out.push({ area: a.area, group: null, tema: null, score: sa });
    for (const g of a.groups) {
      const sg = scoreOf(g.name, g.alias || []);
      if (sg) out.push({ area: a.area, group: g.name, tema: null, score: sg + 0.5 });
      for (const t of g.temas || []) {
        const st = scoreOf(t);
        if (st) out.push({ area: a.area, group: g.name, tema: t, score: st + 1 });
      }
    }
  }
  return out.sort((x, y) => y.score - x.score);
}
