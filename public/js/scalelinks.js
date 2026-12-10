// Escalas mencionadas en apuntes y prerredactados (v2.11.0).
// Solo nombres propios inequívocos (siglas y epónimos): nunca términos clínicos sueltos como «dolor torácico»,
// que se marcarían por todas partes. Un nombre que sirve para varias escalas («Wells», «Ottawa») no se marca solo.
// Sin DOM ni Firebase: pruebas en tools/tests/scalelinks.test.mjs.
import { SCALES } from './scales.js';
import { buildTermIndex, findDrugMentions } from './druglinks.js';

export const DETECT = {
  glasgow: ['Glasgow', 'escala de coma de Glasgow', 'GCS'],
  qsofa: ['qSOFA'],
  curb65: ['CURB-65', 'CURB65', 'CRB-65', 'CRB65'],
  centor: ['Centor', 'McIsaac'],
  'wells-tvp': ['Wells TVP', 'Wells para TVP', 'Wells de TVP'],
  'wells-tep': ['Wells TEP', 'Wells para TEP', 'Wells de TEP'],
  perc: ['PERC'],
  cha2ds2vasc: ['CHA2DS2-VA', 'CHA₂DS₂-VA', 'CHA2DS2-VASc', 'CHA₂DS₂-VASc', 'CHA2DS2VASc', 'CHA2DS2', 'CHADS2', 'CHADS-VASc'],
  hasbled: ['HAS-BLED', 'HASBLED'],
  nihss: ['NIHSS'],
  'ottawa-tobillo': ['Ottawa tobillo', 'Ottawa de tobillo', 'reglas de Ottawa de tobillo'],
  'ottawa-rodilla': ['Ottawa rodilla', 'Ottawa de rodilla'],
  westley: ['Westley'],
  'wood-downes': ['Wood-Downes', 'Wood Downes', 'Wood-Downes-Ferrés'],
  apgar: ['Apgar'],
  tanner: ['Tanner'],
  barthel: ['Barthel'],
  pfeiffer: ['Pfeiffer', 'SPMSQ'],
  braden: ['Braden'],
  flacc: ['FLACC'],
  heart: ['HEART score', 'escala HEART'],
  news2: ['NEWS2', 'NEWS 2'],
  cchr: ['Canadian CT Head', 'Canadian CT Head Rule'],
  nexus: ['NEXUS'],
  ccspine: ['Canadian C-Spine'],
  csrs: ['Canadian Syncope', 'CSRS'],
  gbs: ['Glasgow-Blatchford', 'Blatchford'],
  pesi: ['PESI'],
  spesi: ['sPESI'],
  'ottawa-hsa': ['Ottawa HSA'],
  alvarado: ['Alvarado'],
  ciwa: ['CIWA-Ar', 'CIWA'],
  race: ['escala RACE'],
  rankin: ['Rankin', 'Rankin modificada'],
  rass: ['RASS'],
  pecarn: ['PECARN'],
  pas: ['Pediatric Appendicitis Score'],
  pulmonary: ['Pulmonary Score'],
  findrisc: ['FINDRISC', 'FINDRISK'],
  auditc: ['AUDIT-C'],
  fagerstrom: ['Fagerström', 'Fagerstrom'],
  childpugh: ['Child-Pugh', 'Child Pugh'],
  mmrc: ['mMRC'],
  phq9: ['PHQ-9', 'PHQ9'],
  gad7: ['GAD-7', 'GAD7'],
  gds15: ['Yesavage', 'GDS-15'],
  lawton: ['Lawton-Brody', 'Lawton'],
  downton: ['Downton'],
  gijon: ['escala de Gijón', 'escala sociofamiliar de Gijón'],
  frail: ['escala FRAIL'],
  '4at': ['4AT'],
  tirads: ['TI-RADS', 'TIRADS'],
  ckdepi: ['CKD-EPI'],
  cockcroft: ['Cockcroft-Gault', 'Cockcroft'],
  qtc: ['QTc'],
  score2: ['SCORE2', 'SCORE2-OP'],
  parkland: ['Parkland']
};

let cache = null;
/** Índice de nombres de escalas (se calcula una vez) */
export function scaleIndex() {
  if (cache) return cache;
  const entries = SCALES.filter((s) => DETECT[s.id]).map((s) => ({ id: s.id, name: DETECT[s.id][0], terms: DETECT[s.id] }));
  cache = buildTermIndex(entries, 3);
  for (const v of cache.map.values()) v.name = SCALES.find((s) => s.id === v.id)?.name || v.name;
  return cache;
}
/** Menciones de escalas en un texto: [{start, end, id, name}] */
export const findScaleMentions = (text) => findDrugMentions(text, scaleIndex());
