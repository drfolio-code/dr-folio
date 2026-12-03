// Auditoría de presentaciones inyectables (v1.46.0): fichas con ampollas, viales o jeringas sin volumen (no se puede dar
// el volumen del bolo) o con un texto que no se entiende. Nunca se inventan volúmenes: es la lista para completarlas.
// Uso: node tools/tests/audit-pres.mjs [informe.md]
//   Lee la plantilla adulta (public/plantillas/…json) y, si está, la guía pediátrica (tools/guia_aragon/…json).
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { presIssues, presParse, ISSUE_TXT } = await import(pathToFileURL(path.join(ROOT, 'public/js/drugperf.js')).href);
const SOURCES = [
  ['Plantilla adulta', 'public/plantillas/vademecum-ap-urgencias-montana.json'],
  ['Guía pediátrica de Aragón', 'tools/guia_aragon/guia-pediatrica-aragon.json']
];
const presText = (p) => (typeof p === 'string' ? p : p?.text || '');
const out = ['# Presentaciones inyectables por completar', '', 'Generado por `node tools/tests/audit-pres.mjs`. No se inventa ningún volumen: complétalos en la ficha (lápiz de Presentaciones → Cantidad y Volumen).', ''];
let total = 0, okInj = 0;
for (const [name, rel] of SOURCES) {
  const file = path.join(ROOT, rel);
  if (!fs.existsSync(file)) { out.push(`## ${name}`, '', `_No está \`${rel}\`._`, ''); continue; }
  const j = JSON.parse(fs.readFileSync(file, 'utf8'));
  const drugs = Array.isArray(j) ? j : j.drugs || [];
  const rows = [];
  for (const d of drugs) {
    const pres = (d.presentations || []).map(presText);
    const iss = presIssues(pres);
    okInj += pres.filter((p) => presParse(p)?.liquid && presParse(p).ml > 0 && presParse(p).container).length;
    if (iss.length) rows.push([d.name, iss]);
  }
  total += rows.reduce((a, [, i]) => a + i.length, 0);
  out.push(`## ${name}`, '', `${rows.length} fichas con algo por completar (de ${drugs.length}).`, '', '| Fármaco | Presentación | Falta |', '|---|---|---|');
  for (const [n, iss] of rows) for (const x of iss) out.push(`| ${n} | ${x.p.replace(/\|/g, '/')} | ${ISSUE_TXT[x.why]} |`);
  out.push('');
}
const md = out.join('\n');
const dest = process.argv[2];
if (dest) { fs.writeFileSync(dest, md); console.log(`${total} presentaciones por completar · ${okInj} inyectables con volumen → ${dest}`); }
else console.log(md);
