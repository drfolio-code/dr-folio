// Plantillas del Maletín (v1.61.0): tipos de maletín para empezar (todo se puede editar después).
// Sin DOM ni Firebase (pruebas en tools/tests/kits.test.mjs).
//
// Formato: { id, name, icon, desc, sections: [{ name, kind: 'drug'|'material', items: [[nombre, presentación, cantidad, opciones?]] }] }
// opciones: { c: conservación ('f' nevera · 'l' proteger de la luz · 'h' evitar calor · 'z' no congelar; se combinan: 'lz'),
//             d: principio activo para enlazar la ficha del Vademécum (si no, el nombre), n: nota, k: tipo si no es el del apartado }
// Las plantillas propias se guardan con el mismo formato en settings/kitTemplates { list: [...] }.

export const CONDS = [
  { id: 'fridge', key: 'f', icon: 'thermometer-snowflake', name: 'Nevera', long: 'Nevera (2–8 °C)' },
  { id: 'light', key: 'l', icon: 'sun', name: 'Sin luz', long: 'Proteger de la luz' },
  { id: 'heat', key: 'h', icon: 'flame', name: 'Sin calor', long: 'Evitar el calor (< 25–30 °C)' },
  { id: 'frost', key: 'z', icon: 'snowflake', name: 'No congelar', long: 'No congelar' }
];
const COND_BY_KEY = Object.fromEntries(CONDS.map((c) => [c.key, c.id]));
export const condOf = (id) => CONDS.find((c) => c.id === id) || null;
/** 'lz' → ['light', 'frost'] */
export const condsFromKeys = (s = '') => [...new Set([...String(s)].map((k) => COND_BY_KEY[k]).filter(Boolean))];
/** Conservación válida de un elemento (lista de ids conocidos) */
export const condList = (x) => (Array.isArray(x) ? [...new Set(x.filter((c) => CONDS.some((k) => k.id === c)))] : []);

const S = (name, kind, items) => ({ name, kind, items });
const LIGHT = { c: 'l' };

// ---------------------------------------------------------------- Rural (lista del PDF de Adrián, ordenada por apartados)
const RURAL = {
  id: 'rural', name: 'Maletín de rural', icon: 'house-plus',
  desc: 'Atención Primaria rural y domicilios: documentación, diagnóstico, fármacos (parenteral, otras vías y oral) y kits SC, sutura, circulatorio, respiratorio y urológico.',
  sections: [
    S('Documentación y gestión', 'material', [
      ['Bolígrafo negro', '', 1], ['Bolígrafo azul', '', 1], ['Contenedor de residuos', '', 1], ['Hojas de derivación', '', 10],
      ['Hojas de petición', '', 10], ['Pilas AA (recambio)', '', 4], ['Pilas AAA (recambio)', '', 2], ['Recetas', '', 10],
      ['Solución antiséptica', '', 1], ['Sello y tinta', '', 1]
    ]),
    S('Fungibles diagnósticos', 'material', [
      ['Depresores', '', 5], ['Espéculos de otoscopio', '', 10], ['Fluoresceína', '', 2], ['Frasco estéril para orina', '', 1],
      ['Lancetas', '', 10], ['Lubricante urológico', '', 1], ['Tiras reactivas de glucómetro', '', 50], ['Tiras reactivas de orina', 'envase', 1],
      ['Vaselina', '', 1]
    ]),
    S('Instrumentos para el diagnóstico', 'material', [
      ['Fonendoscopio', '', 1], ['Glucómetro', '', 1], ['Linterna y luz azul', '', 1], ['Manta isotérmica', '', 1],
      ['Martillo de reflejos', '', 1], ['Oftalmoscopio', '', 0, { n: 'Opcional (0 en la lista)' }], ['Otoscopio', '', 1], ['Pinza', '', 1],
      ['Pulsioxímetro', '', 1], ['Compresor elástico (Smarch)', '', 1], ['Tensiómetro electrónico', '', 1], ['Termómetro', '', 1], ['Tijera', '', 1]
    ]),
    S('Fungibles terapéuticos', 'material', [
      ['Agujas 0,8 × 40 mm', '', 4], ['Agujas subcutáneas', '', 2], ['Apósitos estériles', '', 2], ['Cánula de Guedel lactante', '', 1],
      ['Cánula de Guedel niño', '', 1], ['Cánula de Guedel adulto', '', 1], ['Clorhexidina o povidona yodada', '', 1], ['Compresas', '', 1],
      ['Esparadrapo', '', 1], ['Gasas estériles', '', 2], ['Guantes estériles (pares)', '', 2], ['Guantes no estériles (pares)', '', 4],
      ['Hoja de bisturí', '', 1], ['Jeringas de 2 mL', '', 2], ['Jeringas de 5 mL', '', 2], ['Mascarilla', '', 1],
      ['Puntos de aproximación', '', 1], ['Seda 3/0', '', 1], ['Seda 5/0', '', 1], ['Sistema de vías', '', 1],
      ['Suero fisiológico', '100 mL', 1], ['Taponamiento nasal', '', 1], ['Torniquete hemostático', '', 1], ['Venda', '', 1]
    ]),
    S('Fármacos vía parenteral', 'drug', [
      ['Adrenalina', '1 mg/1 mL amp', 2, LIGHT],
      ['Anestésico local', 'amp', 1, { c: 'l', d: 'Mepivacaína', n: 'p. ej. mepivacaína 2 %' }],
      ['Atropina', '1 mg/1 mL amp', 2, LIGHT],
      ['Biperideno', '5 mg/1 mL amp', 1, LIGHT],
      ['Butilescopolamina', '20 mg/1 mL amp', 2, { n: 'Buscapina' }],
      ['Ceftriaxona', '1 g vial', 1],
      ['Clorpromazina', '25 mg/5 mL amp', 1, LIGHT],
      ['Dexametasona', '4 mg/1 mL amp', 2, LIGHT],
      ['Dexclorfeniramina', '5 mg/1 mL amp', 2, LIGHT],
      ['Dexketoprofeno', '50 mg/2 mL amp', 1, LIGHT],
      ['Diazepam', '10 mg/2 mL amp', 2, LIGHT],
      ['Diclofenaco', '75 mg/3 mL amp', 1],
      ['Flumazenilo', '0,5 mg/5 mL amp', 2],
      ['Furosemida', '20 mg/2 mL amp', 2, LIGHT],
      ['Glucagón', '1 mg vial (kit)', 1, { c: 'f', n: 'Nevera. Si lo llevas fuera, anota la fecha: la caducidad se acorta' }],
      ['Glucosa 50 %', '20 mL amp', 2, { d: 'Glucosa' }],
      ['Glucosa 33 %', '10 mL amp', 1, { d: 'Glucosa' }],
      ['Haloperidol', '5 mg/1 mL amp', 1],
      ['Enoxaparina', '40 mg jeringa', 1, { n: 'HBPM (en la lista: «40 u»)' }],
      ['Enoxaparina', '60 mg jeringa', 1, { n: 'HBPM (en la lista: «60 u»)' }],
      ['Insulina rápida', 'pluma', 1, { c: 'f', n: 'Nevera. Una vez abierta, a temperatura ambiente unas semanas (mira la ficha técnica)' }],
      ['Agujas para pluma de insulina', '', 2, { k: 'material' }],
      ['Metamizol', '2 g/5 mL amp', 2],
      ['Metilprednisolona', '20 mg vial', 2],
      ['Metilprednisolona', '40 mg vial', 2],
      ['Metoclopramida', '10 mg/2 mL amp', 2, LIGHT],
      ['Midazolam', 'amp', 1],
      ['Morfina', '10 mg/1 mL amp', 1, { c: 'l', n: 'Estupefaciente: custodia y registro' }],
      ['Naloxona', '0,4 mg/1 mL amp', 2, LIGHT],
      ['Sulpirida', '100 mg/2 mL amp', 1],
      ['Tiamina', '100 mg/1 mL amp', 1, LIGHT],
      ['Tramadol', '100 mg/2 mL amp', 1]
    ]),
    S('Fármacos de otras vías (rectal, inhalada, tópica, ocular)', 'drug', [
      ['Diazepam rectal', '5 mg microenema', 1, { c: 'l', d: 'Diazepam' }],
      ['Diazepam rectal', '10 mg microenema', 1, { c: 'l', d: 'Diazepam' }],
      ['Salbutamol', '100 µg inhalador', 1, LIGHT],
      ['Nitroglicerina', 'spray sublingual', 1],
      ['Colirio anestésico', 'unidad', 1, { d: 'Tetracaína' }],
      ['Mupirocina', 'pomada (envase)', 1],
      ['Sulfadiazina de plata', 'crema (envase)', 1]
    ]),
    S('Fármacos vía oral', 'drug', [
      ['AAS', '500 mg comp', 4, { d: 'Ácido acetilsalicílico' }], ['Alprazolam', '0,5 mg comp', 2], ['Amoxicilina', '500 mg cáps', 10],
      ['Captopril', '25 mg comp', 4], ['Dexametasona', '4 mg comp', 4], ['Diazepam', '5 mg comp', 2], ['Diclofenaco', '50 mg comp', 6],
      ['Furosemida', '40 mg comp', 6], ['Lorazepam', '1 mg comp', 2], ['Metamizol', '575 mg cáps', 6], ['Metoclopramida', '10 mg comp', 2],
      ['Nitroglicerina', '0,4 mg comp sublingual', 2], ['Omeprazol', '20 mg cáps', 4], ['Ondansetrón', '4 mg bucodispersable', 2],
      ['Paracetamol', '500 mg comp', 10], ['Prednisona', '30 mg comp', 6], ['Sulpirida', '50 mg cáps', 4], ['Tramadol', '100 mg comp', 2]
    ]),
    S('Kit vía subcutánea', 'material', [
      ['Agujas de carga', '', 5], ['Apósito transparente', '', 1], ['Esparadrapo', '', 1], ['Gasas estériles', '', 2], ['Guantes (pares)', '', 4],
      ['Infusor elastomérico 48 h', '', 1], ['Jeringas de 5 mL', '', 5], ['Llave de 3 vías', '', 1], ['Palomilla / catéter subcutáneo', '', 2],
      ['Povidona yodada', '', 1], ['Rotulador permanente', '', 1], ['Tapones de jeringa', '', 5],
      ['Butilescopolamina', '20 mg/1 mL amp', 5, { k: 'drug', n: 'Buscapina' }], ['Haloperidol', '5 mg/1 mL amp', 3, { k: 'drug' }],
      ['Levomepromazina', '25 mg/1 mL amp', 3, { k: 'drug', c: 'l' }], ['Metoclopramida', '10 mg/2 mL amp', 3, { k: 'drug', c: 'l' }],
      ['Midazolam', '15 mg/3 mL amp', 3, { k: 'drug' }], ['Morfina', '10 mg/1 mL amp', 5, { k: 'drug', c: 'l', n: 'Estupefaciente: custodia y registro' }],
      ['Suero fisiológico', '100 mL', 1], ['Suero fisiológico', '5 mL amp', 3]
    ]),
    S('Kit sutura y trauma', 'material', [
      ['Mango de bisturí', '', 1], ['Compresas', '', 4], ['Campo estéril', '', 1], ['Esparadrapo', '', 1], ['Gasas estériles', '', 8],
      ['Grapadora de piel', '', 1], ['Guantes (pares)', '', 4], ['Guantes estériles (pares)', '', 2], ['Hilo reabsorbible', '', 1],
      ['Hojas de bisturí', '', 2], ['Mepivacaína 2 %', 'amp', 4, { k: 'drug', d: 'Mepivacaína' }], ['Pegamento tisular', '', 1],
      ['Pinza con dientes', '', 1], ['Pinza mosquito y Kocher', '', 1], ['Pinza sin dientes', '', 1], ['Portaagujas', '', 1],
      ['Povidona yodada', '', 4], ['Rasuradora', '', 1], ['Sedas 3/0, 4/0 y 5/0', '', 3], ['Tijera curva punta roma', '', 1],
      ['Tijera recta punta fina', '', 1], ['Tiras de aproximación', '', 2], ['Velband', '', 1], ['Venda cohesiva', '', 2], ['Venda de crepé', '', 2]
    ]),
    S('Kit circulatorio', 'material', [
      ['Abocath nº 16, 18, 20 y 22', '', 4], ['Agujas IM', '', 4], ['Agujas IV', '', 2], ['Apósito transparente', '', 1],
      ['Compresor elástico (Smarch)', '', 1], ['Jeringas de 2, 5 y 10 mL', '', 3], ['Llave de 3 vías', '', 1], ['Palomillas 21, 23 y 25 G', '', 3],
      ['Sistema de gotero', '', 1], ['Suero fisiológico', '100 mL', 1],
      ['Suero glucosado', '100 mL', 1, { n: 'En la lista pone «50 % 100 cc»: comprueba si es al 5 %' }],
      ['Suero fisiológico', '500 mL', 1], ['Tapón de llave', '', 2]
    ]),
    S('Kit respiratorio', 'material', [
      ['Cámara de inhalación', '', 1], ['Gafas nasales adulto', '', 1], ['Gafas nasales infantil', '', 1],
      ['Mascarilla de nebulización adulto', '', 1], ['Mascarilla de nebulización infantil', '', 1],
      ['Mascarilla con reservorio adulto', '', 1], ['Mascarilla con reservorio infantil', '', 1], ['Suero fisiológico', '5 mL amp', 5],
      ['Ventimask adulto', '', 1], ['Ventimask infantil', '', 1],
      ['Budesonida', '0,25 mg/mL ampolla para nebulizar', 2, { k: 'drug', c: 'l' }], ['Budesonida', '0,5 mg/mL ampolla para nebulizar', 2, { k: 'drug', c: 'l' }],
      ['Bromuro de ipratropio', '250 µg ampolla para nebulizar', 2, { k: 'drug', c: 'l', d: 'Ipratropio' }],
      ['Bromuro de ipratropio', 'inhalador presurizado', 1, { k: 'drug', d: 'Ipratropio' }],
      ['Budesonida', 'inhalador presurizado', 1, { k: 'drug' }], ['Salbutamol', 'inhalador presurizado 100 µg', 1, { k: 'drug', c: 'l' }],
      ['Salbutamol', '2,5 mg/2,5 mL ampolla para nebulizar', 2, { k: 'drug', c: 'l' }], ['Salbutamol', '5 mg/mL solución para nebulizar', 2, { k: 'drug', c: 'l' }]
    ]),
    S('Kit urológico', 'material', [
      ['Bolsa colectora', '', 1], ['Campo estéril', '', 1], ['Guantes estériles (par)', '', 1], ['Jeringa de 10 mL', '', 1],
      ['Lubricante urológico', '', 1], ['Pinza', '', 1], ['Sonda Foley nº 14–20', '', 1], ['Suero fisiológico', '100 mL', 1], ['Tapón de sonda', '', 1]
    ])
  ]
};

// ---------------------------------------------------------------- Rescate de montaña (equipo sanitario de intervención)
const RESCATE = {
  id: 'rescate', name: 'Rescate de montaña', icon: 'mountain-snow',
  desc: 'Mochila sanitaria de intervención: valoración, vía aérea, hemorragias, inmovilización, hipotermia, accesos vasculares y fármacos de rescate. Con frío, lleva los fármacos en un bolsillo interior.',
  sections: [
    S('Valoración y monitorización', 'material', [
      ['Fonendoscopio', '', 1], ['Pulsioxímetro', '', 1], ['Tensiómetro manual', '', 1], ['Termómetro de lectura baja (hipotermia)', '', 1],
      ['Glucómetro', '', 1], ['Tiras de glucómetro', '', 10], ['Lancetas', '', 10], ['Linterna frontal y pilas de recambio', '', 1],
      ['Tijera de trauma', '', 1], ['Rotulador permanente', '', 1], ['Tarjetas de triaje', '', 10]
    ]),
    S('Vía aérea y ventilación', 'material', [
      ['Cánulas de Guedel (tallas 0–4)', 'juego', 1], ['Balón autoinflable adulto', '', 1], ['Balón autoinflable pediátrico', '', 1],
      ['Mascarillas faciales adulto y niño', '', 2], ['Mascarilla con reservorio adulto', '', 1], ['Mascarilla con reservorio infantil', '', 1],
      ['Aspirador manual', '', 1], ['Dispositivo supraglótico (tallas 3, 4 y 5)', 'juego', 1], ['Gafas nasales', '', 2],
      ['Botella de oxígeno portátil', '', 1, { n: 'Comprueba la presión en cada revisión' }]
    ]),
    S('Hemorragias y heridas', 'material', [
      ['Torniquete tipo CAT', '', 2], ['Vendaje de emergencia (israelí)', '', 2], ['Gasa hemostática', '', 2], ['Gasas estériles', '', 10],
      ['Parche torácico valvulado', '', 2], ['Clorhexidina', 'monodosis', 4], ['Suero fisiológico para lavado', '100 mL', 2, { c: 'z' }],
      ['Esparadrapo', '', 1], ['Vendas de crepé', '', 4], ['Venda cohesiva', '', 2], ['Guantes de nitrilo (pares)', '', 10]
    ]),
    S('Inmovilización', 'material', [
      ['Férula maleable (tipo SAM)', '', 2], ['Collarín cervical regulable', '', 1], ['Férula de tracción', '', 1, { n: 'Si va en la mochila' }],
      ['Pañuelos triangulares', '', 2], ['Cinchas', '', 2]
    ]),
    S('Hipotermia y protección', 'material', [
      ['Manta térmica', '', 3], ['Bolsa o funda de hipotermia', '', 1], ['Calentadores químicos', '', 6], ['Gorro', '', 1]
    ]),
    S('Accesos vasculares y sueros', 'material', [
      ['Abocath 14, 16, 18 y 20 G', '', 4], ['Dispositivo intraóseo', '', 1], ['Agujas intraóseas', '', 2], ['Sistema de suero', '', 2],
      ['Llave de 3 vías', '', 2], ['Jeringas de 2, 5 y 10 mL', '', 6], ['Agujas IM', '', 6], ['Compresor', '', 1], ['Apósito transparente', '', 2],
      ['Suero fisiológico', '500 mL', 2, { c: 'z', n: 'Calentar antes de infundir si es posible' }], ['Atomizador nasal (MAD)', '', 2]
    ]),
    S('Fármacos de rescate', 'drug', [
      ['Adrenalina', '1 mg/1 mL amp', 5, { c: 'lz' }], ['Amiodarona', '150 mg/3 mL amp', 2], ['Atropina', '1 mg/1 mL amp', 3, LIGHT],
      ['Fentanilo', '150 µg/3 mL amp', 3, { c: 'l', n: 'Estupefaciente. Intranasal con el atomizador' }],
      ['Ketamina', '500 mg/10 mL vial', 1, { n: 'Custodia' }], ['Midazolam', '15 mg/3 mL amp', 3], ['Morfina', '10 mg/1 mL amp', 2, { c: 'l', n: 'Estupefaciente' }],
      ['Metamizol', '2 g/5 mL amp', 2], ['Paracetamol', '1 g/100 mL frasco', 1, { c: 'z' }], ['Dexketoprofeno', '50 mg/2 mL amp', 2, LIGHT],
      ['Ondansetrón', '4 mg/2 mL amp', 2, LIGHT], ['Ácido tranexámico', '500 mg/5 mL amp', 4], ['Naloxona', '0,4 mg/1 mL amp', 2, LIGHT],
      ['Dexametasona', '4 mg/1 mL amp', 3, LIGHT], ['Metilprednisolona', '40 mg vial', 2], ['Dexclorfeniramina', '5 mg/1 mL amp', 2, LIGHT],
      ['Glucosa 50 %', '20 mL amp', 2, { d: 'Glucosa' }], ['Glucagón', '1 mg vial (kit)', 1, { c: 'fz', n: 'Si sale de la nevera, anota la fecha: la caducidad se acorta' }],
      ['Salbutamol', '100 µg inhalador', 1, { c: 'lz' }], ['Nitroglicerina', '0,4 mg comp sublingual', 2],
      ['AAS', '500 mg comp', 4, { d: 'Ácido acetilsalicílico' }], ['Ondansetrón', '4 mg bucodispersable', 4],
      ['Acetazolamida', '250 mg comp', 10, { n: 'Mal agudo de montaña' }], ['Dexametasona', '4 mg comp', 6, { n: 'Mal agudo de montaña grave / edema cerebral de altura' }],
      ['Nifedipino', '30 mg comp liberación prolongada', 6, { n: 'Edema pulmonar de altura' }]
    ]),
    S('Documentación', 'material', [
      ['Hojas de asistencia', '', 10], ['Bolígrafos', '', 2], ['Bolsa para residuos y contenedor de agujas', '', 1]
    ])
  ]
};

// ---------------------------------------------------------------- Mis actividades de montaña (botiquín personal)
const ACTIVIDADES = {
  id: 'actividades', name: 'Mis actividades de montaña', icon: 'mountain',
  desc: 'Botiquín personal para salidas y expediciones: heridas y ampollas, frío, fármacos básicos y de altitud. Ajusta las cantidades a los días y a las personas.',
  sections: [
    S('Heridas y ampollas', 'material', [
      ['Apósitos para ampollas (hidrocoloide)', '', 6], ['Tiras de aproximación', '', 6], ['Apósitos adhesivos variados', '', 10],
      ['Gasas estériles', '', 6], ['Clorhexidina', 'monodosis', 4], ['Suero fisiológico', '5 mL monodosis', 5, { c: 'z' }],
      ['Esparadrapo de tela', '', 1], ['Venda cohesiva', '', 1], ['Guantes de nitrilo (pares)', '', 2], ['Pinzas', '', 1], ['Tijera pequeña', '', 1]
    ]),
    S('Frío e inmovilización', 'material', [
      ['Manta térmica', '', 2], ['Calentadores químicos', '', 4], ['Férula maleable (tipo SAM)', '', 1], ['Pañuelo triangular', '', 1]
    ]),
    S('Fármacos', 'drug', [
      ['Paracetamol', '1 g comp', 10], ['Ibuprofeno', '600 mg comp', 10], ['Loperamida', '2 mg comp', 6],
      ['Ondansetrón', '4 mg bucodispersable', 4], ['Cetirizina', '10 mg comp', 6], ['Omeprazol', '20 mg cáps', 6],
      ['Sales de rehidratación oral', 'sobres', 4], ['Salbutamol', '100 µg inhalador', 1, { c: 'lz' }],
      ['Adrenalina autoinyector', '0,3 mg', 1, { c: 'lhz', d: 'Adrenalina', n: 'Si hay riesgo de anafilaxia en el grupo' }],
      ['Amoxicilina/ácido clavulánico', '875/125 mg comp', 14, { n: 'Expediciones lejos de asistencia' }],
      ['Colirio lubricante', 'monodosis', 5]
    ]),
    S('Altitud', 'drug', [
      ['Acetazolamida', '250 mg comp', 10, { n: 'Prevención y tratamiento del mal agudo de montaña' }],
      ['Dexametasona', '4 mg comp', 6, { n: 'Mal agudo de montaña grave / edema cerebral de altura' }],
      ['Nifedipino', '30 mg comp liberación prolongada', 6, { n: 'Edema pulmonar de altura' }]
    ]),
    S('Sol y otros', 'material', [
      ['Protector solar FPS 50', '', 1, { c: 'h' }], ['Protector labial con filtro', '', 1, { c: 'h' }], ['Repelente de insectos', '', 1],
      ['Pastillas potabilizadoras', '', 10], ['Linterna frontal y pilas', '', 1], ['Silbato', '', 1]
    ])
  ]
};

export const KIT_TEMPLATES = [RURAL, RESCATE, ACTIVIDADES];

/**
 * Elementos de una plantilla, listos para guardar (sin kitId ni fechas):
 * { name, pres, qty, kind, cond[], note, place, drugName }
 */
export function templateItems(tpl) {
  const out = [];
  for (const s of tpl?.sections || []) {
    for (const row of s.items || []) {
      const [name, pres = '', qty = 1, o = {}] = row;
      out.push({
        name: String(name), pres: String(pres || ''), qty: Math.max(0, Math.floor(Number(qty) || 0)),
        kind: o.k || s.kind || 'material', cond: condsFromKeys(o.c), note: o.n || '', place: s.name, drugName: o.d || ''
      });
    }
  }
  return out;
}

/** Plantilla a partir de un maletín (para «Guardar como plantilla»): apartados en su orden y elementos sin lote ni caducidad */
export function templateFromKit(kit, items, { id, name, desc = '' }) {
  const order = [...(kit?.sections || [])];
  for (const it of items) { const p = String(it.place || '').trim(); if (p && !order.includes(p)) order.push(p); }
  const keyOf = (c) => CONDS.filter((k) => condList(c).includes(k.id)).map((k) => k.key).join('');
  const sec = (nm) => items.filter((it) => String(it.place || '').trim() === nm).map((it) => {
    const o = {};
    const c = keyOf(it.cond); if (c) o.c = c;
    if (it.note) o.n = it.note;
    o.k = it.kind === 'material' ? 'material' : 'drug';
    return [it.name || '', it.pres || '', Number(it.qty) || 0, o];
  });
  const sections = order.map((nm) => ({ name: nm, kind: 'material', items: sec(nm) })).filter((s) => s.items.length);
  const loose = sec('');
  if (loose.length) sections.push({ name: 'Sin apartado', kind: 'material', items: loose });
  return { id, name, icon: 'layout-template', desc, own: true, sections };
}
