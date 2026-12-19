// v2.65.0: carpetas del Vademécum por grupo farmacológico (código ATC de la ficha técnica de CIMA), sin DOM.
// Grupo › Subgrupo › Familia (máx. 3 niveles). Gana el prefijo ATC más largo. Los grupos de primer nivel son los
// mismos nombres que CATALOG (drugreorg.js), así se aprovechan las carpetas que ya existen.
// Para añadir una familia: una línea [prefijo, 'Grupo › Subgrupo › Familia'].
const RAW = [
  // ---- Analgesia y anestesia
  ['N02B', 'Analgesia y anestesia › Analgésicos no opioides'],
  ['N02BE', 'Analgesia y anestesia › Analgésicos no opioides › Paracetamol'],
  ['N02BB', 'Analgesia y anestesia › Analgésicos no opioides › Metamizol'],
  ['N02BG', 'Analgesia y anestesia › Analgésicos no opioides › Otros'],
  ['N02BF', 'Neurología y psiquiatría › Neurología › Dolor neuropático'],
  ['M01A', 'Analgesia y anestesia › AINE'],
  ['M01AE', 'Analgesia y anestesia › AINE › Propiónicos (ibuprofeno, naproxeno…)'],
  ['M01AB', 'Analgesia y anestesia › AINE › Acéticos (diclofenaco, ketorolaco…)'],
  ['M01AC', 'Analgesia y anestesia › AINE › Oxicams'],
  ['M01AH', 'Analgesia y anestesia › AINE › Coxibs'],
  ['N02A', 'Analgesia y anestesia › Opioides'],
  ['N02AA', 'Analgesia y anestesia › Opioides › Morfina y oxicodona'],
  ['N02AB', 'Analgesia y anestesia › Opioides › Fentanilo y petidina'],
  ['N02AE', 'Analgesia y anestesia › Opioides › Buprenorfina'],
  ['N02AX', 'Analgesia y anestesia › Opioides › Tramadol y tapentadol'],
  ['N02AJ', 'Analgesia y anestesia › Opioides › Combinaciones con paracetamol'],
  ['N01A', 'Analgesia y anestesia › Anestesia y sedación › Anestésicos generales'],
  ['N01AH', 'Analgesia y anestesia › Opioides › Fentanilo y petidina'],
  ['N05CD08', 'Analgesia y anestesia › Anestesia y sedación › Sedantes'],
  ['N01B', 'Analgesia y anestesia › Anestésicos locales'],
  ['M03A', 'Analgesia y anestesia › Anestesia y sedación › Relajantes neuromusculares'],
  // ---- Cardiovascular
  ['C01A', 'Cardiovascular › Antiarrítmicos › Digoxina'],
  ['C01B', 'Cardiovascular › Antiarrítmicos'],
  ['C01BC', 'Cardiovascular › Antiarrítmicos › Clase IC (flecainida)'],
  ['C01BD', 'Cardiovascular › Antiarrítmicos › Clase III (amiodarona)'],
  ['C01EB10', 'Cardiovascular › Antiarrítmicos › Adenosina'],
  ['A03BA01', 'Cardiovascular › Antiarrítmicos › Atropina'],
  ['C01C', 'Cardiovascular › Vasoactivos e inotrópicos'],
  ['C01D', 'Cardiovascular › Cardiopatía isquémica › Nitratos'],
  ['C01E', 'Cardiovascular › Cardiopatía isquémica › Otros antianginosos'],
  ['C02', 'Cardiovascular › Antihipertensivos › Alfabloqueantes y otros'],
  ['C03', 'Cardiovascular › Diuréticos'],
  ['C03C', 'Cardiovascular › Diuréticos › De asa'],
  ['C03A', 'Cardiovascular › Diuréticos › Tiazidas y similares'],
  ['C03B', 'Cardiovascular › Diuréticos › Tiazidas y similares'],
  ['C03D', 'Cardiovascular › Diuréticos › Ahorradores de potasio'],
  ['C07', 'Cardiovascular › Antihipertensivos › Betabloqueantes'],
  ['C08', 'Cardiovascular › Antihipertensivos › Calcioantagonistas'],
  ['C08D', 'Cardiovascular › Antiarrítmicos › Verapamilo y diltiazem'],
  ['C09A', 'Cardiovascular › Antihipertensivos › IECA'],
  ['C09B', 'Cardiovascular › Antihipertensivos › IECA'],
  ['C09C', 'Cardiovascular › Antihipertensivos › ARA-II'],
  ['C09D', 'Cardiovascular › Antihipertensivos › ARA-II'],
  ['C09DX04', 'Cardiovascular › Insuficiencia cardiaca'],
  ['C10', 'Cardiovascular › Hipolipemiantes'],
  ['C10AA', 'Cardiovascular › Hipolipemiantes › Estatinas'],
  ['C10AB', 'Cardiovascular › Hipolipemiantes › Fibratos'],
  ['C10AX', 'Cardiovascular › Hipolipemiantes › Ezetimiba y otros'],
  ['C04', 'Cardiovascular › Vasodilatadores periféricos'],
  ['C05', 'Digestivo › Hemorroides y venoso'],
  // ---- Sangre
  ['B01AA', 'Sangre y anticoagulación › Anticoagulantes › Antivitamina K'],
  ['B01AB', 'Sangre y anticoagulación › Anticoagulantes › Heparinas'],
  ['B01AE', 'Sangre y anticoagulación › Anticoagulantes › Anticoagulantes orales directos'],
  ['B01AF', 'Sangre y anticoagulación › Anticoagulantes › Anticoagulantes orales directos'],
  ['B01AC', 'Sangre y anticoagulación › Antiagregantes'],
  ['B01AC11', 'Cardiovascular › Vasodilatadores periféricos'],
  ['B01AD', 'Sangre y anticoagulación › Trombolíticos'],
  ['B02', 'Sangre y anticoagulación › Hemostáticos y reversores'],
  ['V03AB14', 'Sangre y anticoagulación › Hemostáticos y reversores'],
  ['V03AB37', 'Sangre y anticoagulación › Hemostáticos y reversores'],
  ['B03A', 'Sangre y anticoagulación › Antianémicos › Hierro'],
  ['B03B', 'Sangre y anticoagulación › Antianémicos › Vitamina B12 y ácido fólico'],
  ['B05', 'Sueros y electrolitos'],
  ['B05BA', 'Sueros y electrolitos › Sueros'],
  ['B05BB', 'Sueros y electrolitos › Sueros'],
  ['B05X', 'Sueros y electrolitos › Electrolitos'],
  ['B05XA06', 'Digestivo › Laxantes › Enemas'],
  ['A12', 'Sueros y electrolitos › Electrolitos'],
  // ---- Respiratorio
  ['R03AC', 'Respiratorio › Broncodilatadores › Beta-2 agonistas'],
  ['R03BB', 'Respiratorio › Broncodilatadores › Anticolinérgicos'],
  ['R03AL', 'Respiratorio › Broncodilatadores › Combinaciones LAMA/LABA'],
  ['R03AK', 'Respiratorio › Corticoides inhalados y combinaciones'],
  ['R03BA', 'Respiratorio › Corticoides inhalados y combinaciones'],
  ['R03D', 'Respiratorio › Antileucotrienos y otros'],
  ['R05C', 'Respiratorio › Tos › Mucolíticos'],
  ['R05D', 'Respiratorio › Tos › Antitusivos'],
  ['R01', 'Oftalmología y ORL › Nasales'],
  ['R02', 'Oftalmología y ORL › Boca y garganta'],
  ['V03AN', 'Respiratorio › Oxigenoterapia'],
  // ---- Alergia
  ['R06', 'Alergia e inmunología › Antihistamínicos'],
  ['R06AA02', 'Digestivo › Antieméticos y procinéticos'],
  ['R06AA59', 'Urología y ginecología › Embarazo y obstetricia'],
  ['L04', 'Alergia e inmunología › Inmunosupresores'],
  // ---- Digestivo
  ['A01', 'Oftalmología y ORL › Boca y garganta'],
  ['A01AB', 'Antiinfecciosos › Antifúngicos'],
  ['A02A', 'Digestivo › Antiácidos e IBP › Antiácidos'],
  ['A02B', 'Digestivo › Antiácidos e IBP › IBP y anti-H2'],
  ['A03A', 'Digestivo › Espasmolíticos y antiflatulentos'],
  ['A03B', 'Digestivo › Espasmolíticos y antiflatulentos'],
  ['A03F', 'Digestivo › Antieméticos y procinéticos'],
  ['A04', 'Digestivo › Antieméticos y procinéticos'],
  ['A06', 'Digestivo › Laxantes'],
  ['A06AG', 'Digestivo › Laxantes › Enemas'],
  ['A07A', 'Antiinfecciosos › Antifúngicos'],
  ['A07B', 'Antídotos'],
  ['A07C', 'Digestivo › Antidiarreicos y rehidratación'],
  ['A07D', 'Digestivo › Antidiarreicos y rehidratación'],
  ['A07X', 'Digestivo › Antidiarreicos y rehidratación'],
  ['A07E', 'Digestivo › Enfermedad inflamatoria intestinal'],
  ['A07F', 'Digestivo › Probióticos'],
  ['A05', 'Digestivo › Hígado y vías biliares'],
  // ---- Endocrino
  ['A10A', 'Endocrino y metabolismo › Insulinas'],
  ['A10AB', 'Endocrino y metabolismo › Insulinas › Rápidas'],
  ['A10AC', 'Endocrino y metabolismo › Insulinas › Intermedias'],
  ['A10AD', 'Endocrino y metabolismo › Insulinas › Mezclas'],
  ['A10AE', 'Endocrino y metabolismo › Insulinas › Basales'],
  ['A10B', 'Endocrino y metabolismo › Antidiabéticos no insulínicos'],
  ['A10BA', 'Endocrino y metabolismo › Antidiabéticos no insulínicos › Metformina'],
  ['A10BB', 'Endocrino y metabolismo › Antidiabéticos no insulínicos › Sulfonilureas y glinidas'],
  ['A10BX02', 'Endocrino y metabolismo › Antidiabéticos no insulínicos › Sulfonilureas y glinidas'],
  ['A10BH', 'Endocrino y metabolismo › Antidiabéticos no insulínicos › iDPP-4'],
  ['A10BD', 'Endocrino y metabolismo › Antidiabéticos no insulínicos › iDPP-4'],
  ['A10BK', 'Endocrino y metabolismo › Antidiabéticos no insulínicos › iSGLT2'],
  ['A10BJ', 'Endocrino y metabolismo › Antidiabéticos no insulínicos › arGLP-1'],
  ['H04', 'Endocrino y metabolismo › Hipoglucemia'],
  ['H02', 'Endocrino y metabolismo › Corticoides sistémicos'],
  ['H03', 'Endocrino y metabolismo › Tiroides'],
  ['H01', 'Endocrino y metabolismo › Hormonas hipofisarias'],
  ['H01BB', 'Urología y ginecología › Embarazo y obstetricia'],
  ['A11', 'Endocrino y metabolismo › Vitaminas'],
  ['A12AX', 'Aparato locomotor › Osteoporosis'],
  // ---- Antiinfecciosos
  ['J01C', 'Antiinfecciosos › Antibacterianos › Penicilinas'],
  ['J01D', 'Antiinfecciosos › Antibacterianos › Cefalosporinas'],
  ['J01DH', 'Antiinfecciosos › Antibacterianos › Carbapenems'],
  ['J01F', 'Antiinfecciosos › Antibacterianos › Macrólidos y clindamicina'],
  ['J01M', 'Antiinfecciosos › Antibacterianos › Quinolonas'],
  ['J01A', 'Antiinfecciosos › Antibacterianos › Tetraciclinas'],
  ['J01E', 'Antiinfecciosos › Antibacterianos › Sulfamidas (cotrimoxazol)'],
  ['J01G', 'Antiinfecciosos › Antibacterianos › Aminoglucósidos'],
  ['J01X', 'Antiinfecciosos › Antibacterianos › Otros (fosfomicina, nitrofurantoína…)'],
  ['P01AB', 'Antiinfecciosos › Antibacterianos › Otros (fosfomicina, nitrofurantoína…)'],
  ['J04', 'Antiinfecciosos › Antituberculosos'],
  ['J05', 'Antiinfecciosos › Antivirales'],
  ['J02', 'Antiinfecciosos › Antifúngicos'],
  ['P01', 'Antiinfecciosos › Antiparasitarios'],
  ['P01B', 'Antiinfecciosos › Antipalúdicos'],
  ['P02', 'Antiinfecciosos › Antiparasitarios'],
  ['J06', 'Antiinfecciosos › Vacunas e inmunoglobulinas'],
  ['J07', 'Antiinfecciosos › Vacunas e inmunoglobulinas'],
  // ---- Neurología y psiquiatría
  ['N03', 'Neurología y psiquiatría › Neurología › Anticonvulsivantes'],
  ['N04', 'Neurología y psiquiatría › Neurología › Antiparkinsonianos'],
  ['N02C', 'Neurología y psiquiatría › Neurología › Migraña'],
  ['N06D', 'Neurología y psiquiatría › Neurología › Demencia'],
  ['N07C', 'Neurología y psiquiatría › Neurología › Vértigo'],
  ['N07B', 'Neurología y psiquiatría › Psiquiatría › Adicciones'],
  ['N05A', 'Neurología y psiquiatría › Psiquiatría › Antipsicóticos'],
  ['N05B', 'Neurología y psiquiatría › Psiquiatría › Ansiolíticos'],
  ['N05C', 'Neurología y psiquiatría › Psiquiatría › Hipnóticos'],
  ['N05CM02', 'Neurología y psiquiatría › Psiquiatría › Adicciones'],
  ['N06A', 'Neurología y psiquiatría › Psiquiatría › Antidepresivos'],
  ['N06AB', 'Neurología y psiquiatría › Psiquiatría › Antidepresivos › ISRS'],
  ['N06B', 'Neurología y psiquiatría › Psiquiatría › TDAH'],
  // ---- Dermatología
  ['D01', 'Dermatología › Antifúngicos tópicos'],
  ['D01B', 'Antiinfecciosos › Antifúngicos'],
  ['D06', 'Dermatología › Antibióticos tópicos'],
  ['D06BA', 'Dermatología › Heridas y quemaduras'],
  ['D07', 'Dermatología › Corticoides tópicos'],
  ['D08', 'Dermatología › Antisépticos'],
  ['D10', 'Dermatología › Acné'],
  ['D02', 'Dermatología › Emolientes'],
  ['D03', 'Dermatología › Heridas y quemaduras'],
  ['D05', 'Dermatología › Psoriasis'],
  ['P03', 'Dermatología › Pediculicidas y escabicidas'],
  ['P02CF', 'Dermatología › Pediculicidas y escabicidas'],
  // ---- Oftalmología y ORL
  ['S01', 'Oftalmología y ORL › Oftalmológicos'],
  ['S01A', 'Oftalmología y ORL › Oftalmológicos › Antiinfecciosos'],
  ['S01C', 'Oftalmología y ORL › Oftalmológicos › Antiinfecciosos'],
  ['S01E', 'Oftalmología y ORL › Oftalmológicos › Glaucoma'],
  ['S01EC01', 'Cardiovascular › Diuréticos'], // acetazolamida (comprimidos: diurético, mal de altura)
  ['S01F', 'Oftalmología y ORL › Oftalmológicos › Diagnóstico y anestésicos'],
  ['S01H', 'Oftalmología y ORL › Oftalmológicos › Diagnóstico y anestésicos'],
  ['S01J', 'Oftalmología y ORL › Oftalmológicos › Diagnóstico y anestésicos'],
  ['S01G', 'Oftalmología y ORL › Oftalmológicos › Antialérgicos'],
  ['S01X', 'Oftalmología y ORL › Oftalmológicos › Lágrimas artificiales'],
  ['S02', 'Oftalmología y ORL › Óticos'],
  // ---- Urología y ginecología
  ['G01', 'Urología y ginecología › Antiinfecciosos ginecológicos'],
  ['G02', 'Urología y ginecología › Embarazo y obstetricia'],
  ['G03A', 'Urología y ginecología › Anticoncepción'],
  ['G03AD', 'Urología y ginecología › Anticoncepción › De urgencia'],
  ['G03', 'Urología y ginecología › Hormonas sexuales'],
  ['G04BD', 'Urología y ginecología › Urología › Vejiga hiperactiva'],
  ['G04BE', 'Urología y ginecología › Urología › Disfunción eréctil'],
  ['G04C', 'Urología y ginecología › Urología › Hiperplasia de próstata'],
  ['H01BA02', 'Urología y ginecología › Urología › Enuresis'],
  // ---- Aparato locomotor
  ['M02', 'Aparato locomotor › Tópicos'],
  ['M03B', 'Aparato locomotor › Relajantes musculares'],
  ['M04', 'Aparato locomotor › Gota'],
  ['M05', 'Aparato locomotor › Osteoporosis'],
  // ---- Antídotos y otros
  ['V03AB', 'Antídotos'],
  ['V03AB21', 'Antídotos'],
  ['J06AA03', 'Antídotos'],
  ['V06', 'Nutrición y fórmulas'],
  ['L01', 'Oncología'],
  ['L02', 'Oncología'],
  // v2.72.0: si no hay nada más concreto, el grupo general (así ningún fármaco de CIMA se queda sin carpeta)
  ['A', 'Digestivo'], ['A16', 'Endocrino y metabolismo'], ['B', 'Sangre y anticoagulación'],
  ['B03', 'Sangre y anticoagulación › Antianémicos'], ['C', 'Cardiovascular'], ['D', 'Dermatología'],
  ['G', 'Urología y ginecología'], ['G04', 'Urología y ginecología › Urología'], ['H', 'Endocrino y metabolismo'],
  ['J', 'Antiinfecciosos'], ['L', 'Oncología'], ['L03', 'Alergia e inmunología'], ['M', 'Aparato locomotor'],
  ['N', 'Neurología y psiquiatría'], ['P', 'Antiinfecciosos › Antiparasitarios'], ['R', 'Respiratorio'],
  ['R05', 'Respiratorio › Tos'], ['S', 'Oftalmología y ORL'], ['V03', 'Antídotos'],
  ['Z', 'Productos sanitarios']
];
export const ATC_TREE = RAW.map(([p, path]) => [p, path.split(' › ')]).sort((a, b) => b[0].length - a[0].length);
/** Ruta de carpetas (array de nombres) para un código ATC; null si no está en el árbol */
export function atcPath(code) {
  const c = String(code || '').toUpperCase().trim();
  if (!c) return null;
  for (const [p, path] of ATC_TREE) if (c.startsWith(p)) return path;
  return null;
}
/** Grupos de primer nivel del árbol (para saber qué carpetas son «estándar») */
export const ATC_TOPS = [...new Set(RAW.map(([, p]) => p.split(' › ')[0]))];
/** Todas las rutas (para saber qué subcarpetas son estándar) */
export const ATC_PATHS = new Set(RAW.flatMap(([, p]) => { const a = p.split(' › '); return a.map((_, i) => a.slice(0, i + 1).join(' › ')); }));
/** Código ATC (nivel 5 o el más fino) de un medicamento de CIMA por su nº de registro */
export async function fetchAtc(nreg, fetchFn = fetch) {
  if (!/^\d+$/.test(String(nreg || ''))) return '';
  const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const t = ctl ? setTimeout(() => ctl.abort(), 12000) : 0;
  try {
    const r = await fetchFn(`https://cima.aemps.es/cima/rest/medicamento?nregistro=${nreg}`, { credentials: 'omit', ...(ctl ? { signal: ctl.signal } : {}) });
    if (!r.ok) return '';
    const j = await r.json();
    const a = (Array.isArray(j?.atcs) ? j.atcs : []).filter((x) => x && x.codigo);
    a.sort((x, y) => (y.nivel || y.codigo.length) - (x.nivel || x.codigo.length));
    return a[0]?.codigo || '';
  } catch { return ''; } finally { if (t) clearTimeout(t); }
}
/** v2.72.0: ¿es el ATC de una forma tópica (gel, crema, colirio, gotas óticas, spray nasal, óvulos, colutorio…)? */
export function isTopicalAtc(code) {
  const c = String(code || '').toUpperCase();
  if (c.startsWith('S01EC01')) return false; // acetazolamida (comprimidos)
  return /^(D(?!01B|05B|10B)|M02|S0[123]|R01|R02|G01|A01|C05)/.test(c);
}
/**
 * v2.72.0: el ATC que corresponde al fármaco mirando varios medicamentos de CIMA: si la ficha tiene presentaciones
 * por vía general (oral, inyectable…), el primero que no sea tópico (ibuprofeno → M01AE01, no el del gel M02AA13).
 */
export async function bestAtc(nregs, systemic = true, fetchFn = fetch) {
  const seen = [];
  for (const n of [...new Set(nregs.filter(Boolean))].slice(0, 6)) {
    const c = await fetchAtc(n, fetchFn);
    if (!c) continue;
    if (!systemic || !isTopicalAtc(c)) return c;
    seen.push(c);
  }
  return seen[0] || '';
}
