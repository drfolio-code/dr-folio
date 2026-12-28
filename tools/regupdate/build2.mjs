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
  if (/^[^.;]*?\d\s*(?:mg|µg|mcg|UI|g)\s*\/\s*(?:kg\s*\/\s*)?(?:min|h)\b/i.test(t)) return 'Perfusión'; // v2.123.0: «2-10 µg/min IV» es una perfusión
  if (/sublingual|bajo la lengua/i.test(s)) return 'SL';
  if (!iv && im) return 'IM'; // v2.123.0: «IM/SBC» → IM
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
// v2.46.0: pautas cortas (solo la dosis); las explicaciones van a «Mis notas»
const bullets = (t) => String(t || '').replace(/\s+/g, ' ').trim().split(/(?<=[.;])\s+(?=[A-ZÁÉÍÓÚÑ¿(«0-9])/)
  .map((x) => x.replace(/[.;]\s*$/, '').trim()).filter((x) => x.length > 3).map((x) => (x.length > 170 ? `${x.slice(0, 168).replace(/\s+\S*$/, '')}…` : x));
const isDoseNote = (x) => /\d/.test(x) && x.length <= 70;
function chuRegs(ch) {
  const out = [], notes = new Map();
  const note = (h, t) => { if (!notes.has(h)) notes.set(h, []); for (const b of bullets(t)) if (!notes.get(h).includes(b)) notes.get(h).push(b); };
  const shortText = (h, body) => {
    const t = body.replace(/\s+/g, ' ').trim();
    if (t.length <= 110) return t;
    // la dosis y lo que sea dosis corta (máximos, 2.ª dosis); el resto, a «Mis notas»
    const parts = t.split(/\s*·\s*/).filter(Boolean).flatMap(bullets);
    let out = parts[0] || t;
    if (out.length > 110) { note(h, out.slice(108)); out = `${out.slice(0, 108).replace(/\s+\S*$/, '')}…`; }
    for (const x of parts.slice(1)) { if (isDoseNote(x) && out.length + x.length + 3 <= 120) out += ` · ${x}`; else note(h, x); }
    return out;
  };
  for (const ind of ch.ind) {
    const title = shortTitle(ind.title);
    if (!ind.items.length) {
      if (/^otros/i.test(ind.title) && /\d/.test(ind.title)) {
        const t = ind.title.replace(/^otros\s*:?\s*/i, '').trim();
        if (t.length <= 110) out.push({ indication: 'Otros usos', type: '', text: t }); else note('Otros usos', t);
      }
      continue;
    }
    let last = null;
    for (const it of ind.items) {
      const body = (it.dose || it.text || '').trim();
      if (!body) continue;
      if (!it.label) { // nota: si es una dosis corta va con la pauta; si no, a «Mis notas»
        const n = body.replace(/\n+/g, ' · ');
        if (last && isDoseNote(n) && last.text.length + n.length + 3 <= 120) last.text = `${last.text} · ${n}`;
        else if (!last && /\d/.test(n)) { last = { indication: title, type: typeOfText(n, 'Bolo'), text: shortText(title, n) }; out.push(last); }
        else note(title, n);
        continue;
      }
      const base = /perfus/i.test(it.label) ? 'Perfusión' : 'Bolo';
      const lines = body.split(/\n+/).map((l) => l.trim()).filter(Boolean);
      const multi = lines.length > 1 && lines.every((l) => /^[^:]{1,60}:\s*\S/.test(l));
      if (multi) {
        for (const l of lines) {
          const [lab, ...rest] = l.split(':');
          const txt = rest.join(':').trim();
          let type = base, nt = '';
          const lw = lab.trim();
          const rw = ROUTE_WORD.find(([re]) => re.test(lw.replace(/^v[ií]a\s+/i, '')));
          if (rw) { type = rw[1]; nt = lw.replace(/^v[ií]a\s+/i, '').replace(rw[0], '').replace(/^\s*(y|o)?\s*/, '').trim(); }
          else { type = typeOfText(lw + ' ' + txt, base); nt = lw; }
          if (/perfus/i.test(lw)) type = 'Perfusión';
          last = { indication: title, type, text: shortText(title, txt), ...(nt ? { note: nt.slice(0, 40) } : {}) };
          out.push(last);
        }
      } else {
        last = { indication: title, type: typeOfText(body, base), text: shortText(title, body.replace(/\n+/g, ' · ')) };
        out.push(last);
      }
    }
  }
  return { regs: out, notes };
}
const byChu = new Map();
for (const ch of chu) {
  const k = nrm(ch.name);
  if (byChu.has(k)) continue;
  const tname = byN.has(k) ? byN.get(k).name : ALIAS[k] && byN.has(nrm(ALIAS[k])) ? ALIAS[k] : (ALIAS[k] || pretty(ch.name));
  byChu.set(k, { ch, tname });
}
const FLUID = { ssf: 'SSF 0,9 %', 'sg5%': 'SG 5 %', sg5: 'SG 5 %', 'sg10%': 'SG 10 %', sgs: 'SGS', 'ringer lactato': 'Ringer lactato', rl: 'Ringer lactato' };
const chuOf = (ch, at) => {
  if (!ch) return null;
  const { regs, notes } = chuRegs(ch);
  const gen = [...(ch.obs || []).flatMap(bullets)];
  if (ch.emb) gen.push(String(ch.emb).replace(/^Embarazo\s*\(Cat\.\s*([A-Z])\)/i, 'Embarazo: categoría $1'));
  let groups = [...(gen.length ? [{ h: '', items: gen.slice(0, 12) }] : []), ...[...notes].map(([h, items]) => ({ h, items: items.slice(0, 8) }))];
  if (groups.length === 1 && groups[0].items.length === 1 && /^Embarazo:/.test(groups[0].items[0])) groups = []; // solo la categoría: no merece notas
  return { regs, ci: ch.ci || [], obs: ch.obs || [], notes: groups, fluids: (ch.sueros || []).map((s) => FLUID[String(s).toLowerCase().replace(/\s+/g, '')] || FLUID[String(s).toLowerCase()] || s), at };
};
const now = Date.now();
/** v2.57.0: sueros: primero los del Chuletario de Urgencias, luego los de la ficha técnica que falten */
function withChuFluids(pre, chuD) {
  const ok = (chuD?.fluids || []).filter((f) => /^(SSF|SG|SGS|Ringer)/.test(f));
  if (ok.length) pre.lists.fluids = [...new Set([...ok, ...(pre.lists.fluids || [])])];
  return pre;
}
const items = [], rep = [];
const seen = new Set();
const chuFor = (name) => [...byChu.values()].find((x) => nrm(x.tname) === nrm(name));
for (const d of adult) {
  const c = chuFor(d.name);
  if (c) seen.add(nrm(c.ch.name));
  const chuD = chuOf(c?.ch, now);
  const ft = cima[d.name];
  const pre = prepareFt(d, ft?.main ? ft : null, chuD);
  withChuFluids(pre, chuD);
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
  items.push({ name: tname, profile: 'adult', chu: chuD, pre: withChuFluids(prepareFt(d, ft?.main ? ft : null, chuD), chuD), extra: true });
}
const pedNames = [...new Set([...Object.keys(ped), ...fs.readFileSync(new URL('../guia_aragon/pautas.txt', import.meta.url), 'utf8').split('\n').filter((l) => l.startsWith('@')).map((l) => l.slice(1).trim())])];
for (const name of pedNames) {
  const ft = cima[name];
  const guia = (ped[name] || []).map((r) => ({ ...r })); // v2.48.0: el pediátrico, con la Guía de Aragón
  if (!ft?.main && !guia.length) { rep.push([name, 'pediátrico', 'sin ficha técnica ni guía']); continue; }
  const pre = prepareFt({ name, profile: 'ped', presentations: [] }, ft?.main ? ft : null, null);
  { const c = chuFor(name); withChuFluids(pre, c ? chuOf(c.ch, now) : null); } // v2.57.0: los sueros del Chuletario también en el pediátrico
  items.push({ name, profile: 'ped', pre, ...(guia.length ? { chu: { regs: guia, at: now } } : {}) });
  rep.push([name, 'pediátrico', `${guia.length ? 'Guía + ' : ''}CIMA: ${pre.main?.nombre || '—'}`, `${pre.lists.contraindications.length} CI · ${pre.lists.observations.length} obs · ${pre.ftRegs.length} pautas FT · ${pre.cima.length} pres.`]);
}
const doc = { format: 'drfolio-vademecum', ftSync: 1, reset: true, made: new Date().toISOString().slice(0, 10),
  sources: { chu: 'Chuletario de Urgencias (C. M. Prados Arredondo, CC BY-NC-SA 4.0)', cima: 'Ficha técnica (CIMA, AEMPS)' }, drugs: items };
fs.writeFileSync(new URL('./ficha-tecnica-actualizada.json', import.meta.url), JSON.stringify(doc));
fs.writeFileSync(new URL('./informe2.md', import.meta.url), ['| Ficha | Perfil | Fuente | Qué trae |', '|---|---|---|---|', ...rep.map((r) => `| ${r.join(' | ')} |`)].join('\n') + '\n');
console.log('fichas', items.length, '· KB', Math.round(fs.statSync(new URL('./ficha-tecnica-actualizada.json', import.meta.url)).size / 1024));
