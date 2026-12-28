// v2.45.0: descarga (con caché) de CIMA para «Actualizar desde la ficha técnica»: medicamentos comercializados de cada
// ficha (plantilla adulta + Guía de Aragón + Chuletario) y los apartados 4.1–6.6 de su ficha técnica.
// NODE_USE_ENV_PROXY=1 node --import ./tools/cima/stub-loader.mjs tools/regupdate/cima2.mjs  → cima-full.json
import fs from 'node:fs';
import crypto from 'node:crypto';
const { findFtAll, ftSearchable, ftSection, ftTerm, fetchCima, pedDocs } = await import('../../public/js/drugft.js');
const { presGroup, presBrandsOf } = await import('../../public/js/drugbody.js');
const DIR = new URL('./cache/', import.meta.url).pathname; fs.mkdirSync(DIR, { recursive: true });
const cfetch = async (url) => {
  const f = DIR + crypto.createHash('md5').update(url).digest('hex') + '.json';
  if (fs.existsSync(f)) { const t = fs.readFileSync(f, 'utf8'); return { ok: true, status: 200, json: async () => JSON.parse(t) }; }
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url);
      if (r.ok) { const t = await r.text(); fs.writeFileSync(f, t); await new Promise((s) => setTimeout(s, 120)); return { ok: true, status: 200, json: async () => JSON.parse(t) }; }
      if (r.status === 404 || r.status === 204) { fs.writeFileSync(f, '[]'); return { ok: true, status: 200, json: async () => [] }; }
    } catch (e) { /* reintento */ }
    await new Promise((s) => setTimeout(s, 1000 * (i + 1)));
  }
  return { ok: false, status: 0, json: async () => ({}) };
};
const R = (f) => JSON.parse(fs.readFileSync(new URL(f, import.meta.url)));
const tpl = R('../../public/plantillas/vademecum-ap-urgencias-montana.json');
const list = (tpl.drugs || tpl).map((d) => ({ ...d, presentations: (d.presentations || []).map((p) => (typeof p === 'string' ? p : p.text)) }));
const names = new Set(list.map((d) => d.name));
const pedNames = [...new Set([...(fs.existsSync(new URL('./ped.json', import.meta.url)) ? Object.keys(R('./ped.json')) : []), ...fs.readFileSync(new URL('../guia_aragon/pautas.txt', import.meta.url), 'utf8').split('\n').filter((l) => l.startsWith('@')).map((l) => l.slice(1).trim())])];
const pedSet = new Set(pedNames);
for (const n of pedNames) if (!names.has(n)) { names.add(n); list.push({ name: n, presentations: [] }); }
const SECS = ['4.3', '4.4', '4.5', '4.6', '4.8', '4.9', '6.2', '6.6'];
const slim = (m) => ({ nregistro: m.nregistro, nombre: m.nombre, generico: m.generico, comerc: m.comerc, vtm: m.vtm, formaFarmaceutica: m.formaFarmaceutica,
  formaFarmaceuticaSimplificada: m.formaFarmaceuticaSimplificada, viasAdministracion: m.viasAdministracion, dosis: m.dosis, docs: m.docs });
const out = {};
let i = 0;
for (const d of list) {
  i++;
  if (!ftSearchable(d.name)) { out[d.name] = { skip: 'agrupa' }; continue; }
  try {
    const all = await fetchCima(ftTerm(d.name), cfetch, { name: d.name });
    const groups = [...new Set(d.presentations.map((p) => presGroup(d, p)))];
    const r = await findFtAll(d, groups, cfetch, (p) => presBrandsOf(d, p));
    const docs = [];
    const add = (n, name, pres) => { if (!n) return; const x = docs.find((y) => y.n === n); if (x) { if (pres) x.pres.push(pres); return; } if (docs.length < 6) docs.push({ n, name, pres: pres ? [pres] : [] }); };
    if (pedSet.has(d.name)) for (const m of pedDocs(all, ftTerm(d.name), 3, d.name)) add(m.nregistro, m.nombre, '');
    if (r.main) add(r.main.nregistro, r.main.nombre, '');
    for (const x of r.pres) add(x.n, x.name, x.p);
    for (const doc of docs) {
      doc.s41 = await ftSection(doc.n, '4.1', cfetch).catch(() => '');
      doc.s42 = await ftSection(doc.n, '4.2', cfetch).catch(() => '');
    }
    const sec = {};
    if (r.main && !process.env.NOSEC) for (const s of SECS) sec[s] = await ftSection(r.main.nregistro, s, cfetch).catch(() => '');
    out[d.name] = { main: r.main, presFt: r.pres, dates: r.dates, docs, sec, all: all.map(slim) };
  } catch (e) { out[d.name] = { error: String(e) }; }
  if (i % 25 === 0) console.log(i, '/', list.length);
}
fs.writeFileSync(new URL(process.env.OUT || './cima-full.json', import.meta.url), JSON.stringify(out));
console.log('ok', Object.keys(out).length);
