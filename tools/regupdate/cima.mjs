// Descarga (con caché) de CIMA: medicamentos de cada ficha adulta de la plantilla + apartados 4.1 y 4.2 de sus fichas técnicas.
// node --import ./tools/cima/stub-loader.mjs tools/regupdate/cima.mjs   (con NODE_USE_ENV_PROXY=1)
import fs from 'node:fs';
import crypto from 'node:crypto';
const { findFtAll, ftSearchable, ftSection } = await import('../../public/js/drugft.js');
const { presGroup, presBrandsOf } = await import('../../public/js/drugbody.js');
const DIR = new URL('./cache/', import.meta.url).pathname; fs.mkdirSync(DIR, { recursive: true });
const cfetch = async (url) => {
  const f = DIR + crypto.createHash('md5').update(url).digest('hex') + '.json';
  if (fs.existsSync(f)) { const t = fs.readFileSync(f, 'utf8'); return { ok: true, status: 200, json: async () => JSON.parse(t) }; }
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url);
      if (r.ok) { const t = await r.text(); fs.writeFileSync(f, t); await new Promise((s) => setTimeout(s, 150)); return { ok: true, status: 200, json: async () => JSON.parse(t) }; }
      if (r.status === 404 || r.status === 204) return { ok: false, status: r.status, json: async () => ({}) };
    } catch (e) { /* reintento */ }
    await new Promise((s) => setTimeout(s, 1000 * (i + 1)));
  }
  return { ok: false, status: 0, json: async () => ({}) };
};
const tpl = JSON.parse(fs.readFileSync(new URL('../../public/plantillas/vademecum-ap-urgencias-montana.json', import.meta.url)));
const drugs = (tpl.drugs || tpl).filter((d) => d.profile !== 'ped');
const out = {};
let i = 0;
for (const d0 of drugs) {
  const d = { ...d0, presentations: (d0.presentations || []).map((p) => (typeof p === 'string' ? p : p.text)) };
  i++;
  if (!ftSearchable(d.name)) { out[d.name] = { skip: 'agrupa' }; continue; }
  try {
    const groups = [...new Set(d.presentations.map((p) => presGroup(d, p)))];
    const r = await findFtAll(d, groups, cfetch, (p) => presBrandsOf(d, p));
    const docs = [];
    const add = (n, name, pres) => { if (!n || docs.some((x) => x.n === n)) { const x = docs.find((y) => y.n === n); if (x && pres) x.pres.push(pres); return; } if (docs.length < 4) docs.push({ n, name, pres: pres ? [pres] : [] }); };
    if (r.main) add(r.main.nregistro, r.main.nombre, '');
    for (const x of r.pres) add(x.n, x.name, x.p);
    for (const doc of docs) {
      doc.s41 = await ftSection(doc.n, '4.1', cfetch).catch(() => '');
      doc.s42 = await ftSection(doc.n, '4.2', cfetch).catch(() => '');
    }
    out[d.name] = { docs, presFt: r.pres };
  } catch (e) { out[d.name] = { error: String(e) }; }
  if (i % 20 === 0) console.log(i, '/', drugs.length);
}
fs.writeFileSync(new URL('./cima-data.json', import.meta.url), JSON.stringify(out));
console.log('ok', Object.keys(out).length);
