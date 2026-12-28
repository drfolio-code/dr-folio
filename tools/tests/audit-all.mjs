// v2.120.0: auditoría de TODO el Vademécum tal como lo deja la app: para cada ficha (plantilla adulta + Guía de Aragón),
// lo que pondría la actualización automática (prepareFt + syncDrug con los datos de CIMA) y lo que haría la calculadora
// con un peso de ejemplo (75 kg adulto · 18 kg niño) en cada indicación, vía, frecuencia y presentación.
// NODE_USE_ENV_PROXY=1 NOSEC=1 OUT=./cima-audit.json node --import ./tools/cima/stub-loader.mjs tools/regupdate/cima2.mjs
// node --import ./tools/cima/stub-loader.mjs tools/tests/audit-all.mjs [informe.md]
import fs from 'node:fs';
const { prepareFt, syncDrug } = await import('../../public/js/drugsync.js');
const { calcListOf, presOptions, doseCalc, needsKg, isRate: _r } = await import('../../public/js/drugped.js').then((m) => ({ ...m, isRate: null }));
const { regCat } = await import('../../public/js/drugind.js');
const { presGroup } = await import('../../public/js/drugbody.js');
const U = (f) => new URL(f, import.meta.url);
const J = (f) => JSON.parse(fs.readFileSync(f));
const cimaF = ['../regupdate/cima-audit.json', '../regupdate/cima-full.json'].map(U).find((f) => fs.existsSync(f));
const cima = cimaF ? J(cimaF) : {};
const tpl = J(U('../../public/plantillas/vademecum-ap-urgencias-montana.json'));
const pedF = [U('../regupdate/ped.json'), '/tmp/ped.json'].find((f) => fs.existsSync(f));
const ped = pedF ? J(pedF) : {};
const str = (x) => (x == null ? '' : String(x));
const GROUP_RK = { Oral: 'VO', Sublingual: 'SL', IV: 'IV', 'IV / IM': 'IV', 'IV / SC': 'IV', Inyectable: 'IV', IM: 'IM', SC: 'SC', Intranasal: 'IN', Rectal: 'REC', Inhalada: 'INH', Nebulizada: 'NEB', 'Tópica': 'TOP', 'Oftálmica': 'OFT', 'Ótica': 'OT', Vaginal: 'VAG', 'Transdérmica': 'TD' };
const isRate = (c) => c.per === 'kg/h' || c.per === 'kg/min';
const UNIT_OK = (o, c) => { const a = String(o.unit).toLowerCase(), b = String(c.unit).toLowerCase(); const m = ['g', 'mg', 'mcg', 'µg', 'ng']; return a === b || (m.includes(a) && m.includes(b)) || (b === 'ml' && o.kind === 'liq') || (b === 'gotas' && o.drops); };

const rows = [];
const probs = {};
const add = (name, kind, t) => { (probs[name] ||= []).push({ kind, t }); };
const stat = { fichas: 0, pautas: 0, calc: 0, ok: 0, sinPautas: 0, pedFichas: 0, pedConCalc: 0, pedSinCalc: [] };

function viaOf(d, r, c) {
  const k = regCat({ ...r, route: str(r.route) || str(c?.route) });
  if (k.rk && k.rk !== 'OTRA') return k.rk;
  const p = (d.presentations || []).find((x) => x === r.pres || x === c?.presPref);
  const g = p ? presGroup(d, p) : '';
  if (GROUP_RK[g]) return GROUP_RK[g];
  const gs = [...new Set((d.presentations || []).map((x) => presGroup(d, x)).filter((x) => GROUP_RK[x]))];
  return gs.length === 1 ? GROUP_RK[gs[0]] : '';
}

function audit(d0, profile) {
  const name = d0.name;
  const ft = cima[name];
  const d = { ...d0, id: 'x', profile, createdAt: 0, updatedAt: 0, regimens: d0.regimens || [], presentations: (d0.presentations || []).map((p) => (typeof p === 'string' ? p : p.text)) };
  let out = d;
  try {
    const pre = prepareFt(d, ft?.main ? ft : null, null);
    const chu = profile === 'ped' ? { regs: (ped[name] || []).map((r) => ({ ...r })) } : null;
    const res = syncDrug({ ...d, chu }, { pre, chu, tpl: profile === 'ped' ? null : d0, reset: true, now: 1 });
    out = { ...d, ...res.patch };
  } catch (e) { add(name, 'error', `syncDrug: ${e.message}`); }
  stat.fichas++;
  const regs = out.regimens || [];
  if (!regs.length) { stat.sinPautas++; add(name, 'sin-pautas', ft?.main ? 'la ficha técnica no da una posología que se entienda' : (ft?.skip ? 'agrupa productos' : 'sin ficha técnica en CIMA')); }
  const kg = profile === 'ped' ? 18 : 75;
  if (profile === 'ped') { stat.pedFichas++; if (regs.some((r) => calcListOf(r).length)) stat.pedConCalc++; else stat.pedSinCalc.push(name); }
  const opts = presOptions(out.presentations || []);
  const seen = new Map();
  for (const r of regs) {
    stat.pautas++;
    const ind = str(r.indication).trim();
    if (!ind) add(name, 'titulo', 'pauta sin indicación');
    if (ind.length > 40) add(name, 'titulo', `indicación larga: «${ind}»`);
    const via = viaOf(out, r, r.calc);
    const k = `${ind.toLowerCase()}|${via}|${str(r.text)}`;
    if (seen.has(k)) add(name, 'repetida', `«${ind}» ${via} repetida`); seen.set(k, 1);
    const list = calcListOf(r);
    const perKg = /\/\s*kg/i.test(`${str(r.text)} ${str(r.dose)}`);
    if (!list.length) {
      if (perKg && !r.noCalc) add(name, 'no-calcula', `«${ind}»: «${str(r.text).slice(0, 70)}» tiene dosis por kg pero no se calcula`);
      continue;
    }
    if (!via) add(name, 'via', `«${ind}»: no se sabe la vía`);
    for (const e of list) {
      stat.calc++;
      const c = e.c;
      if (c.per === 'tramos') { stat.ok++; continue; }
      { // dosis por kg fuera de lo razonable (suele ser un número o una unidad mal leídos)
        const mgf = { g: 1000, mg: 1, mcg: 0.001, ng: 1e-6 }[c.unit];
        const hiMg = mgf ? c.amount.hi * mgf : 0;
        const lim = { 'kg/dosis': 50, 'kg/día': 300, 'kg/h': 10, 'kg/min': 0.2 }[c.per];
        if (lim && hiMg > lim) add(name, 'raro', `«${ind}» ${via}: ${c.amount.lo}-${c.amount.hi} ${c.unit}/${c.per} (¿bien leído?) · «${str(r.text).slice(0, 60)}»`);
      }
      const fo = isRate(c) || c.once ? [] : c.freqs.length ? c.freqs : [8];
      const po = opts.filter((o) => UNIT_OK(o, c));
      if (!po.length && !isRate(c) && c.unit !== 'ml' && via !== 'INH' && via !== 'NEB') add(name, 'sin-pres', `«${ind}» ${via}: ninguna presentación en ${c.unit} para medir la dosis`);
      let bad = false;
      for (const f of (fo.length ? fo : [null])) {
        for (const lvl of ['min', 'max']) {
          const x = doseCalc(c, { kg: needsKg(c) ? kg : 0, level: lvl, freq: f, pres: po[0] || null });
          if (!x) { bad = true; add(name, 'falla', `«${ind}» ${via}: no da resultado`); break; }
          const v = x.perDose ?? x.perDay;
          if (!(v > 0) || !Number.isFinite(v)) { bad = true; add(name, 'falla', `«${ind}» ${via} c/${f} h: resultado ${v}`); break; }
          if (x.vol != null && (x.volR > 120 || x.volR < 0.05) && !isRate(c)) { bad = true; add(name, 'volumen', `«${ind}» ${via} (${kg} kg, ${lvl}): ${x.volR} mL con ${po[0]?.p}`); }
          if (x.units && !x.units.ok && x.units.exact > 8) { bad = true; add(name, 'unidades', `«${ind}» ${via}: ${x.units.exact} ${x.units.form} con ${po[0]?.p}`); }
          if (c.maxDose && x.perDoseRaw > 0 && x.cappedDose && x.perDoseRaw > 3 * (x.maxDose || Infinity) && lvl === 'min') add(name, 'tope', `«${ind}» ${via}: la dosis mínima (${x.perDoseRaw} ${x.unit}) triplica el máximo (${c.maxDose}) → ¿unidad o «por día/por dosis» mal leído?`);
        }
        if (bad) break;
      }
      if (!bad) stat.ok++;
    }
  }
}

for (const d of (tpl.drugs || tpl).filter((x) => x.profile !== 'ped')) audit(d, 'adult');
for (const name of Object.keys(ped)) audit({ name, presentations: [], regimens: [] }, 'ped');

const kinds = {};
for (const l of Object.values(probs)) for (const p of l) kinds[p.kind] = (kinds[p.kind] || 0) + 1;
const lines = [`# Auditoría del Vademécum (calculadora e indicaciones)`, '', `Datos de CIMA: ${cimaF ? cimaF.pathname.split('/').pop() : 'ninguno'} · ${Object.keys(cima).length} fármacos`, '',
  `- Fichas: ${stat.fichas} · pautas: ${stat.pautas} · cálculos: ${stat.calc} · sin fallos: ${stat.ok} · sin pautas: ${stat.sinPautas}`,
  `- Pediatría: ${stat.pedFichas} fichas · con cálculo por peso: ${stat.pedConCalc} · sin cálculo: ${stat.pedSinCalc.join(', ')}`,
  `- Problemas por tipo: ${Object.entries(kinds).map(([k, v]) => `${k} ${v}`).join(' · ') || 'ninguno'}`, ''];
for (const [n, l] of Object.entries(probs).sort()) { lines.push(`## ${n}`); for (const p of l) lines.push(`- [${p.kind}] ${p.t}`); lines.push(''); }
const outF = process.argv[2];
if (outF) fs.writeFileSync(outF, lines.join('\n'));
console.log(lines.slice(0, 6).join('\n'));
if (process.env.SHOW) for (const [n, l] of Object.entries(probs)) for (const p of l) if (!process.env.SHOW.length || process.env.SHOW.split(',').includes(p.kind)) console.log(n, '·', p.kind, '·', p.t);
