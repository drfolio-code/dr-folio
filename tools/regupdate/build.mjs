// Indicaciones nuevas del Vademécum solo de: Chuletario de Urgencias (urgencias, parenteral) + ficha técnica de CIMA (resto de vías
// y fármacos que no están en el Chuletario) + Guía de Aragón (pediátrico). → indicaciones-actualizadas.json (regUpdate: 1)
// node --import ./tools/cima/stub-loader.mjs tools/regupdate/build.mjs
import fs from 'node:fs';
const { proposeFromFt, typeOfGroup } = await import('../../public/js/drugftfill.js');
const { presGroup } = await import('../../public/js/drugbody.js');
const { planUnify } = await import('../../public/js/drugind.js');
const R = (f) => JSON.parse(fs.readFileSync(new URL(f, import.meta.url)));
const tpl = R('../../public/plantillas/vademecum-ap-urgencias-montana.json');
const adult = (tpl.drugs || tpl).filter((d) => d.profile !== 'ped').map((d) => ({ ...d, presentations: (d.presentations || []).map((p) => (typeof p === 'string' ? p : p.text)) }));
const chu = R('./chuletario.json');
const cima = R('./cima-data.json');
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
// ---- vías que cubre el Chuletario (parenteral y urgencias): de CIMA solo se añaden las otras
const PAREN = new Set(['Bolo', 'IV', 'IO', 'IM', 'SC', 'Intranasal', 'Perfusión', 'Nebulizado', 'Inhalado']);
const docsOf = (d) => (cima[d.name]?.docs || []).map((x) => ({ ...x, type: typeOfGroup(presGroup(d, (x.pres || [])[0] || (d.presentations || [])[0] || '')) || '' }));
/** De la ficha técnica: títulos limpios, sin repetir la misma dosis (se juntan los títulos), solo con dosis, máx. 6 */
function simplifyFt(list) {
  const out = [];
  for (const r0 of list) {
    let t = String(r0.indication || 'General').replace(/^[-–•·\s]+/, '').replace(/[.:;,\s…]+$/, '').trim();
    t = t.replace(/^.*?\b(est[aá]n?\s+)?indicad[oa]s?\s+(en|para)\s+(el\s+)?(tratamiento\s+(sintom[aá]tico\s+)?(de|del)\s+)?(la|el|los|las)?\s*/i, '').trim();
    t = t ? t.charAt(0).toUpperCase() + t.slice(1) : 'General';
    if (/^(este|esta) medicamento/i.test(t)) t = 'General';
    const r = { ...r0, indication: t };
    if (!/\d/.test(r.text || '') || /:\s*$/.test(r.text) || String(r.text).length < 12) continue;
    if (out.some((x) => x.type === r.type && nrm(x.indication) === nrm(r.indication))) continue;
    if (/ml\/min|insuficiencia|renal|hep[aá]tic|ancian|edad avanzada|di[aá]lisis|alcoholismo|desnutri|deshidrat/i.test(r.indication)) continue;
    if (r.indication.length > 70 || /^\(|\bpeso\b|\bkg\b|^\d/.test(r.indication)) r.indication = 'General';
    const key = nrm(r.text).slice(0, 120) + '|' + (r.type || '');
    const same = out.find((x) => x._k === key);
    if (same) { if (!nrm(same.indication).includes(nrm(r.indication)) && same.indication.length + r.indication.length < 90) same.indication = same.indication === 'General' ? r.indication : `${same.indication} · ${r.indication}`; continue; }
    out.push({ ...r, _k: key });
  }
  // «General» solo si no hay otra cosa de esa vía
  const res = [...out.filter((r) => r.indication === 'General'), ...out.filter((r) => r.indication !== 'General')];
  return res.slice(0, 6).map(({ _k, ...r }) => r);
}
function finish(regs) {
  regs = regs.map((r, i) => ({ id: `r${Date.now().toString(36)}${i}`, ...r }));
  const plan = planUnify(regs);
  return plan.changed ? plan.regs : regs;
}
const items = [], report = { chu: 0, cima: 0, both: 0, none: [], chuNotInTpl: [] };
const usedChu = new Set();
const chuByName = new Map();
for (const ch of chu) {
  const k = nrm(ch.name);
  if (chuByName.has(k)) continue;
  const tname = byN.has(k) ? byN.get(k).name : ALIAS[k] && byN.has(nrm(ALIAS[k])) ? ALIAS[k] : null;
  chuByName.set(k, { ch, tname: tname || ALIAS[k] || pretty(ch.name) });
}
const chuForTpl = new Map([...chuByName.values()].filter((x) => byN.has(nrm(x.tname))).map((x) => [x.tname, x.ch]));
const SRC_CHU = 'Chuletario de Urgencias (C. M. Prados Arredondo, CC BY-NC-SA 4.0)';
for (const d of adult) {
  const ch = chuForTpl.get(d.name);
  let regs = ch ? chuRegs(ch).map((r) => ({ ...r, src: 'chu' })) : [];
  const docs = docsOf(d);
  let ft = [];
  if (docs.length) {
    ft = proposeFromFt(d, docs, { profile: 'adult', regs: [] }).map((p) => p.r);
    if (ch) ft = ft.filter((r) => r.type && (!PAREN.has(r.type) || (r.type === 'SC' && !regs.some((x) => x.type === 'SC')))); // con Chuletario: de la ficha técnica solo VO, rectal, tópica…
    ft = simplifyFt(ft).slice(0, ch ? 3 : 6);
  }
  regs = [...regs, ...ft];
  if (!regs.length) { report.none.push(d.name); continue; }
  if (ch && ft.length) report.both++; else if (ch) report.chu++; else report.cima++;
  if (ch) usedChu.add(nrm(ch.name));
  items.push({ name: d.name, profile: 'adult', regimens: finish(regs), from: [ch ? 'chu' : '', ft.length ? 'cima' : ''].filter(Boolean) });
}
// del Chuletario que no está en la plantilla (por si lo tienes con ese nombre)
for (const { ch, tname } of chuByName.values()) {
  if (usedChu.has(nrm(ch.name))) continue;
  const regs = chuRegs(ch).map((r) => ({ ...r, src: 'chu' }));
  if (!regs.length) continue;
  report.chuNotInTpl.push(tname);
  items.push({ name: tname, profile: 'adult', regimens: finish(regs), from: ['chu'], extra: true });
}
// pediátrico: Guía de Aragón
let nPed = 0;
for (const [name, regs] of Object.entries(ped)) {
  items.push({ name, profile: 'ped', regimens: finish(regs.map((r) => ({ ...r, src: 'aragon' }))), from: ['aragon'] });
  nPed++;
}
const doc = { format: 'drfolio-vademecum', regUpdate: 1, made: new Date().toISOString().slice(0, 10),
  sources: { chu: SRC_CHU, cima: 'Ficha técnica (CIMA, AEMPS)', aragon: 'Guía de dosificación pediátrica de Aragón (2021)' }, drugs: items };
fs.writeFileSync(new URL('./indicaciones-actualizadas.json', import.meta.url), JSON.stringify(doc));
console.log('adulto: Chuletario', report.chu, '· Chuletario + CIMA', report.both, '· solo CIMA', report.cima, '· sin fuente', report.none.length);
console.log('pediátrico', nPed, '· Chuletario fuera de la plantilla', report.chuNotInTpl.length);
fs.writeFileSync(new URL('./informe.json', import.meta.url), JSON.stringify(report, null, 1));
