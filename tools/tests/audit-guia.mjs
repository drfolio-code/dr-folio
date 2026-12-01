// Auditoría del archivo de la Guía de Aragón v3 (v1.40.0): por ficha, nº de indicaciones, si todas calculan con el peso
// y qué falta. Comprueba además que el texto de cada pauta es el generado de sus campos (calcText) y que la
// presentación preferida existe y sirve para la unidad del cálculo.
// Uso: node tools/tests/audit-guia.mjs [informe.md]   (necesita tools/guia_aragon/guia-pediatrica-aragon.json)
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const lib = await import(pathToFileURL(path.join(ROOT, 'public/js/drugped.js')).href);
const { calcListOf, noCalcReason, doseCalc, presOptions, rankPres, calcText, calcPlainLine, regCalcLine, normCalc, needsKg, doseShort } = lib;
const file = path.join(ROOT, 'tools/guia_aragon/guia-pediatrica-aragon.json');
if (!fs.existsSync(file)) { console.log('No está tools/guia_aragon/guia-pediatrica-aragon.json (python3 tools/guia_aragon/build.py)'); process.exit(0); }
const drugs = JSON.parse(fs.readFileSync(file, 'utf8')).drugs;
const presText = (p) => (typeof p === 'string' ? p : p.text);
// como lo guarda la importación (normRegimen): calc saneado; sin calc → calcAuto false + noCalc
const asReg = (r, i) => ({ id: `r${i}`, ...r, calc: normCalc(r.calc) || undefined });
const KG = [4, 10, 20, 35];
const rows = [], errors = [];
let nReg = 0, nCalc = 0, nOk = 0;
for (const d of drugs) {
  const pres = (d.presentations || []).map(presText);
  const regs = (d.regimens || []).map(asReg);
  const missing = [];
  let calcs = 0, ok = 0;
  for (const r of regs) {
    nReg++;
    const list = calcListOf(r);
    if (!list.length) { missing.push(`${r.indication}: ${noCalcReason(r) || 'sin cálculo'}`); continue; }
    calcs++; nCalc++;
    const c = list[0].c;
    if (r.calc && calcText(r.calc) !== r.text) errors.push(`${d.name} · ${r.indication}: texto «${r.text}» ≠ campos «${calcText(r.calc)}»`);
    if (c.presPref && !pres.includes(c.presPref)) errors.push(`${d.name} · ${r.indication}: presentación preferida «${c.presPref}» no está en la ficha`);
    const opts = presOptions(c.presPref ? [c.presPref] : pres);
    if (c.presPref && !opts.length && c.unit !== 'ml' && !/comp|cáps|sobre/.test(c.unit)) missing.push(`${r.indication}: la presentación no dice ml ni unidades (resultado en ${c.unit})`);
    // con el peso: ¿da la dosis por toma? (con la frecuencia habitual o la primera permitida)
    const good = KG.some((kg) => {
      const x = doseCalc(c, { kg, freq: c.freq || c.freqs[0] || null, pres: rankPres(c, opts, { kg })[0] || null });
      return x && !x.noBracket && !x.needFreq && x.perDose > 0;
    });
    if (good) { ok++; nOk++; } else missing.push(`${r.indication}: no da la dosis por toma (¿tramos sin ese peso?)`);
    if (c.freqs.length > 1 && !c.freq) missing.push(`${r.indication}: frecuencia a elegir (${c.freqs.join(' o ')} h)`);
  }
  const all = regs.length && calcs === regs.length && ok === calcs;
  rows.push({ name: d.name, n: regs.length, calcs, ok, all, missing });
}
const esc = (s) => String(s || '').replace(/\|/g, '\\|');
const md = ['# Auditoría · Guía de Aragón v3', '',
  `${drugs.length} fichas · ${nReg} indicaciones · ${nCalc} con cálculo por peso o dosis fija · ${nOk} dan la dosis por toma con el peso`, '',
  '| Ficha | Indicaciones | ¿Todas calculan? | Qué falta |', '|---|---|---|---|',
  ...rows.map((x) => `| ${esc(x.name)} | ${x.n} | ${!x.n ? '— (la guía no da dosis)' : x.all ? 'Sí' : x.calcs ? `${x.ok} de ${x.n}` : 'No'} | ${esc(x.missing.join(' · ')) || ''} |`)];
if (errors.length) md.push('', '## Errores', ...errors.map((e) => `- ${e}`));
// Ejemplos de lo que se copia (amoxicilina)
const amox = drugs.find((d) => d.name === 'Amoxicilina');
if (amox) {
  md.push('', '## Copiar · Amoxicilina', '');
  for (const r0 of amox.regimens) {
    const r = asReg(r0, 0);
    md.push(`- ${r.indication}: «${calcPlainLine(amox.name, r)}» · 20 kg: «${regCalcLine(amox.name, r, 20, amox.presentations.map(presText))}»`);
  }
}
const out = process.argv[2];
if (out) fs.writeFileSync(out, md.join('\n') + '\n');
console.log(`${drugs.length} fichas · ${nReg} indicaciones · ${nCalc} con cálculo · ${nOk} calculan · ${rows.filter((x) => x.all).length} fichas con todas · ${errors.length} errores`);
if (errors.length) { console.log(errors.join('\n')); process.exitCode = 1; }
void needsKg; void doseShort;
