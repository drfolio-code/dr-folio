// v2.123.0: «chuletario-urgencias.json» para importar en la app (Vademécum → Herramientas → Importar): por ficha adulta, lo del
// Chuletario de Urgencias (pautas de urgencias). La app lo guarda en cada ficha (d.chu) y la actualización en segundo plano
// rehace sus indicaciones: urgencias del Chuletario + consulta de la ficha técnica (en línea).
// 1) chuletario.json (lectura del Chuletario con Playwright: {name, ind: [{title, items: [{label, dose}]}], obs, ci, sueros, emb})
// 2) node tools/regupdate/build3.mjs → chuletario-urgencias.json. No se sube al repositorio (contenido de terceros, CC BY-NC-SA).
import fs from 'node:fs';
const R = (f) => JSON.parse(fs.readFileSync(new URL(f, import.meta.url)));
const tpl = R('../../public/plantillas/vademecum-ap-urgencias-montana.json');
const adult = (tpl.drugs || tpl).filter((d) => d.profile !== 'ped').map((d) => ({ ...d, presentations: (d.presentations || []).map((p) => (typeof p === 'string' ? p : p.text)) }));
const chu = R('./chuletario.json');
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
const items = [];
for (const { ch, tname } of byChu.values()) {
  // v2.123.0: cada pauta empieza por la dosis («Dosis de carga: 30-60 mg IV» → «30-60 mg IV», detalle «carga»); sin dosis cerca
  // del principio, o si es «No recomendado», «Diluir…», «Reconstituir…», no es una pauta (va en la ficha)
  const DOSE = /\d+(?:[.,]\d+)?(?:\s*(?:-|–|a)\s*\d+(?:[.,]\d+)?)?\s*(?:mg|g|gr|gramos?|µg|μg|mcg|microgramos?|miliUI|UI|U\.I\.|U|mEq|mmol|ml|mL|ng|amp\w*)\b/i;
  const NOT = /^(no\b|actualmente|diluir|reconstituir|secar|presionar|seg[uú]n|calcular|se administra|ajustada|por perfusi|algunos|se recomienda|posteriormente|seguir|mente|reducir|empezar|pauta habitual|suero)/i;
  const LAB = [[/carga/i, 'carga'], [/inici|comenzar/i, 'inicio'], [/manten/i, 'mantenimiento']];
  const regs = [];
  for (const r of chuRegs(ch).regs) {
    const t = String(r.text || '').trim();
    const m = t.match(DOSE);
    if (!m || m.index > 60) continue;
    const pre = t.slice(0, m.index);
    if (/\d/.test(pre)) { if (!NOT.test(t)) regs.push(r); continue; }
    if (NOT.test(pre.trim())) continue;
    const lab = (LAB.find(([re]) => re.test(pre)) || [])[1] || '';
    regs.push({ ...r, text: t.slice(m.index), ...(lab && !r.note ? { note: lab } : {}) });
  }
  // fármacos sin forma inyectable (clopidogrel, alprazolam…): lo que el Chuletario llama «bolo» es por boca
  const tp = byN.get(nrm(tname))?.presentations || [];
  if (tp.length && !tp.some((p) => /amp|vial|iny|jering|perfus|pluma|bolsa|\biv\b|\bim\b/i.test(p))) for (const r of regs) if (r.type === 'Bolo') r.type = /sublingual|\bSL\b/i.test(r.text) ? 'SL' : 'VO';
  if (!regs.length) continue;
  items.push({ name: tname, profile: 'adult', chu: { regs, ci: ch.ci || [], obs: ch.obs || [], notes: [], fluids: (ch.sueros || []).map((s) => FLUID[String(s).toLowerCase().replace(/\s+/g, '')] || s), at: now } });
}
const doc = { format: 'drfolio-vademecum', chuStore: 1, made: new Date().toISOString().slice(0, 10),
  sources: { chu: 'Chuletario de Urgencias (C. M. Prados Arredondo, CC BY-NC-SA 4.0)' }, drugs: items };
fs.writeFileSync(new URL('./chuletario-urgencias.json', import.meta.url), JSON.stringify(doc));
console.log('fichas', items.length, '· pautas', items.reduce((n, x) => n + x.chu.regs.length, 0));
