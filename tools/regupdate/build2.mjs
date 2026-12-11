// v2.45.0: archivo «Actualizar desde la ficha técnica» para importar en la app (Vademécum → Herramientas → Importar):
// por ficha, lo del Chuletario de Urgencias (indicaciones, contraindicaciones, observaciones, sueros) y lo ya calculado de
// la ficha técnica de CIMA (prepareFt de drugsync.js: listas, indicaciones, presentaciones comercializadas).
// 1) NODE_USE_ENV_PROXY=1 node --import ./tools/cima/stub-loader.mjs tools/regupdate/cima2.mjs   (descarga, con caché)
// 2) node --import ./tools/cima/stub-loader.mjs tools/regupdate/build2.mjs → ficha-tecnica-actualizada.json + informe2.md
// No se sube al repositorio (contenido de terceros): se le pasa a Adrián.
import fs from 'node:fs';
const { prepareFt } = await import('../../public/js/drugsync.js');
const R = (f) => JSON.parse(fs.readFileSync(new URL(f, import.meta.url)));
const tpl = R('../../public/plantillas/vademecum-ap-urgencias-montana.json');
const adult = (tpl.drugs || tpl).filter((d) => d.profile !== 'ped').map((d) => ({ ...d, presentations: (d.presentations || []).map((p) => (typeof p === 'string' ? p : p.text)) }));
const chu = R('./chuletario.json');
const cima = R('./cima-full.json');
const ped = R('./ped.json');
const nrm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const ALIAS = {
  'acetilcisteina': 'N-acetilcisteína', 'cloracepato dipotasico': 'Clorazepato dipotásico', 'gluconato de calcio': 'Gluconato cálcico 10%',
  'magnesio sulfato': 'Sulfato de magnesio', 'meperidina petidina': 'Petidina', 'morfico cloruro': 'Morfina', 'potasio cloruro': 'Cloruro potásico',
  'urapidilo': 'Urapidil', 'valproico acido': 'Valproato sódico', 'oxido nitroso n2o': 'Óxido nitroso/oxígeno 50%', 'bicarbonato': 'Bicarbonato sódico 1 M',
  'insulina rapida': 'Insulina regular', 'amoxicilina clavulanico': 'Amoxicilina/ácido clavulánico', 'glucosa 50': 'Glucosa', 'metamizol magnesico': 'Metamizol',
  'hidroxocobalamina antidoto': 'Hidroxocobalamina', 'protamina sulfato': 'Protamina', 'tiamina vitamina b1': 'Tiamina (vitamina B1)',
  'bromuro de ipratropio': 'Bromuro de ipratropio', 'heparina sodica': 'Heparina sódica', 'piridoxina vitamina b6': 'Piridoxina (vitamina B6)',
  'tenecteplasa tnk': 'Tenecteplasa', 'tiopental sodico': 'Tiopental sódico', 'vasopresina argipresina': 'Vasopresina', 'suero salino hipertonico 7 5': 'Suero salino hipertónico 7,5%',
  'acetil salicilato de lisina': 'Acetilsalicilato de lisina'
};
const byN = new Map(adult.map((d) => [nrm(d.name), d]));
const pretty = (s) => { const t = String(s).replace(/\s+/g, ' ').trim(); return t.charAt(0).toUpperCase() + t.slice(1).toLowerCase(); };
// ---- Chuletario → pautas
const ROUTE_WORD = [
  [/^(iv|ev|intravenos\w*|endovenos\w*|v[ií]a endovenosa\w*|v[ií]a intravenosa)\b/i, 'Bolo'], [/^(io|intra[oó]se\w*)\b/i, 'IO'],
  [/^(im|ims|intramuscular\w*)\b/i, 'IM'], [/^(sc|sbc|subcut\w*)\b/i, 'SC'], [/^(in|intranasal\w*|nasal)\b/i, 'Intranasal'],
  [/^(neb\w*)/i, 'Nebulizado'], [/^(inhal\w*|aerosol)/i, 'Inhalado'], [/^(vo|oral)\b/i, 'VO'], [/^(rectal)\b/i, 'Rectal'], [/^(perfusi[oó]n\w*)/i, 'Perfusión']
];
function typeOfText(t, base) {
  const s = ` ${t} `;
  const iv = /\b(IV|EV|intraven|endoven|IO)\b/i.test(s), im = /\b(IM|ims|intramusc)/i.test(s), sc = /\b(SC|SBC|subcut)/i.test(s);
  if (base === 'Perfusión') return 'Perfusión';
  if (!iv && im && !sc) return 'IM';
  if (!iv && sc && !im) return 'SC';
  if (!iv && /\b(IN|intranasal)\b/.test(s)) return 'Intranasal';
  if (!iv && /nebuliz/i.test(s)) return 'Nebulizado';
  if (!iv && /\bVO\b|v[ií]a oral/i.test(s)) return 'VO';
  return base;
}
const shortTitle = (t) => {
  let s = String(t || '').replace(/\s+/g, ' ').replace(/[.:;,\s]+$/, '').trim();
  if (s.length > 90) { const cut = s.slice(0, 90).search(/[.;:](\s|$)(?!.*[.;:](\s|$))/); s = cut > 25 ? s.slice(0, cut) : `${s.slice(0, 88).replace(/\s+\S*$/, '')}…`; }
  return s.charAt(0).toUpperCase() + s.slice(1);
};
function chuRegs(ch) {
  const out = [];
  for (const ind of ch.ind) {
    const title = shortTitle(ind.title);
    if (!ind.items.length) {
      if (ind.title.length <= 300 && /\d/.test(ind.title) && /^otros/i.test(ind.title)) out.push({ indication: 'Otros usos', type: '', text: ind.title.replace(/^otros\s*:?\s*/i, '').trim() });
      continue;
    }
    let last = null;
    for (const it of ind.items) {
      const body = (it.dose || it.text || '').trim();
      if (!body) continue;
      if (!it.label) { // nota: va con la pauta anterior
        if (last) { const n = body.replace(/\n+/g, ' · '); last.text = `${last.text} · ${n}`.slice(0, 600); }
        else { const t = body.replace(/\n+/g, ' · '); last = { indication: title, type: typeOfText(t, 'Bolo'), text: t }; out.push(last); }
        continue;
      }
      const base = /perfus/i.test(it.label) ? 'Perfusión' : 'Bolo';
      const lines = body.split(/\n+/).map((l) => l.trim()).filter(Boolean);
      const multi = lines.length > 1 && lines.every((l) => /^[^:]{1,60}:\s*\S/.test(l));
      if (multi) {
        for (const l of lines) {
          const [lab, ...rest] = l.split(':');
          const txt = rest.join(':').trim();
          let type = base, note = '';
          const lw = lab.trim();
          const rw = ROUTE_WORD.find(([re]) => re.test(lw.replace(/^v[ií]a\s+/i, '')));
          if (rw) { type = rw[1]; note = lw.replace(/^v[ií]a\s+/i, '').replace(rw[0], '').replace(/^\s*(y|o)?\s*/, '').trim(); }
          else { type = typeOfText(lw + ' ' + txt, base); note = lw; }
          if (/perfus/i.test(lw)) type = 'Perfusión';
          last = { indication: title, type, text: txt, ...(note ? { note: note.slice(0, 60) } : {}) };
          out.push(last);
        }
      } else {
        last = { indication: title, type: typeOfText(body, base), text: body.replace(/\n+/g, ' · ') };
        out.push(last);
      }
    }
  }
  return out;
}

const byChu = new Map();
for (const ch of chu) {
  const k = nrm(ch.name);
  if (byChu.has(k)) continue;
  const tname = byN.has(k) ? byN.get(k).name : ALIAS[k] && byN.has(nrm(ALIAS[k])) ? ALIAS[k] : (ALIAS[k] || pretty(ch.name));
  byChu.set(k, { ch, tname });
}
const FLUID = { ssf: 'SSF 0,9 %', 'sg5%': 'SG 5 %', sg5: 'SG 5 %', 'sg10%': 'SG 10 %', sgs: 'SGS', 'ringer lactato': 'Ringer lactato', rl: 'Ringer lactato' };
const chuOf = (ch, at) => ch ? { regs: chuRegs(ch), ci: ch.ci || [], obs: ch.obs || [], fluids: (ch.sueros || []).map((s) => FLUID[String(s).toLowerCase().replace(/\s+/g, '')] || FLUID[String(s).toLowerCase()] || s), at } : null;
const now = Date.now();
const items = [], rep = [];
const seen = new Set();
const chuFor = (name) => [...byChu.values()].find((x) => nrm(x.tname) === nrm(name));
for (const d of adult) {
  const c = chuFor(d.name);
  if (c) seen.add(nrm(c.ch.name));
  const chuD = chuOf(c?.ch, now);
  const ft = cima[d.name];
  const pre = prepareFt(d, ft?.main ? ft : null, chuD);
  if (!pre.main && !chuD) { rep.push([d.name, 'adulto', 'sin ficha técnica ni Chuletario']); continue; }
  items.push({ name: d.name, profile: 'adult', ...(chuD ? { chu: chuD } : {}), pre });
  rep.push([d.name, 'adulto', [chuD ? 'Chuletario' : '', pre.main ? `CIMA: ${pre.main.nombre}` : ''].filter(Boolean).join(' + '),
    `${pre.lists.contraindications.length} CI · ${pre.lists.observations.length} obs · ${pre.lists.fluids.length} sueros · ${pre.ftRegs.length} pautas FT · ${pre.cima.length} pres.`]);
}
for (const { ch, tname } of byChu.values()) {
  if (seen.has(nrm(ch.name))) continue;
  const d = { name: tname, presentations: [] };
  const chuD = chuOf(ch, now);
  const ft = cima[tname];
  items.push({ name: tname, profile: 'adult', chu: chuD, pre: prepareFt(d, ft?.main ? ft : null, chuD), extra: true });
}
for (const name of Object.keys(ped)) {
  const ft = cima[name];
  if (!ft?.main) { rep.push([name, 'pediátrico', 'sin ficha técnica']); continue; }
  const pre = prepareFt({ name, profile: 'ped', presentations: [] }, ft, null);
  items.push({ name, profile: 'ped', pre });
  rep.push([name, 'pediátrico', `CIMA: ${pre.main.nombre}`, `${pre.lists.contraindications.length} CI · ${pre.lists.observations.length} obs`]);
}
const doc = { format: 'drfolio-vademecum', ftSync: 1, made: new Date().toISOString().slice(0, 10),
  sources: { chu: 'Chuletario de Urgencias (C. M. Prados Arredondo, CC BY-NC-SA 4.0)', cima: 'Ficha técnica (CIMA, AEMPS)' }, drugs: items };
fs.writeFileSync(new URL('./ficha-tecnica-actualizada.json', import.meta.url), JSON.stringify(doc));
fs.writeFileSync(new URL('./informe2.md', import.meta.url), ['| Ficha | Perfil | Fuente | Qué trae |', '|---|---|---|---|', ...rep.map((r) => `| ${r.join(' | ')} |`)].join('\n') + '\n');
console.log('fichas', items.length, '· KB', Math.round(fs.statSync(new URL('./ficha-tecnica-actualizada.json', import.meta.url)).size / 1024));
