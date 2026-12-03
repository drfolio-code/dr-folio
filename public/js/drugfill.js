// v1.54.0: volúmenes de ampollas y viales que faltaban, sacados de la ficha técnica de CIMA (AEMPS, consultado 2026-12).
// Solo cambia el TEXTO de la presentación (y las pautas, marcas, vía/forma y dilución que la usaban). Nunca dosis.
import { writeBatch } from '../vendor/libs.js';
import { db } from './db.js';
import { store, commitBatch, ref } from './store.js';
import { el } from './util.js';
import { toast, modal, undoToast } from './ui.js';
import { liveDrugs, drugKey } from './drugbody.js';
import { addQuota, budget } from './backup.js';

// Fármaco (plantilla) → { presentación antigua: presentación con volumen }. Fuente: CIMA, ficha técnica (secciones 2, 6.5 y 6.6).
export const PRES_FILL = {
 "Lidocaína": { "1% amp (10 mg/ml)": "1% amp 10 ml (100 mg/10 ml)", "2% amp (20 mg/ml)": "2% amp 10 ml (200 mg/10 ml)" },
 "Metilprednisolona": { "40 mg vial": "40 mg/2 ml vial (reconstituido)", "125 mg vial": "125 mg/2 ml vial (reconstituido)" },
 "Amoxicilina/ácido clavulánico": { "1 g/200 mg vial IV": "1 g/200 mg/20 ml vial IV (reconstituido)", "2 g/200 mg vial IV": "2 g/200 mg/20 ml vial IV (reconstituido; diluir en 100 ml)" },
 "Ceftriaxona": { "1 g vial IV": "1 g/10 ml vial IV (reconstituido)", "1 g vial IM": "1 g/3,5 ml vial IM (reconstituido con lidocaína 1%)", "2 g vial IV": "2 g/40 ml vial IV (perfusión, reconstituido)" },
 "Insulina glargina": { "100 UI/ml pluma SoloStar": "300 UI/3 ml pluma SoloStar (100 UI/ml)" },
 "Glucagón": { "1 mg vial + jeringa": "1 mg/1 ml vial + jeringa (reconstituido)" },
 "Mepivacaína": { "1% amp": "1% amp 10 ml (100 mg/10 ml)", "2% amp": "2% amp 2 ml (40 mg/2 ml)" },
 "Bupivacaína": { "0,25% amp": "0,25% amp 10 ml (25 mg/10 ml)", "0,5% amp": "0,5% amp 10 ml (50 mg/10 ml)" },
 "Heparina sódica": { "1% (1.000 UI/ml) vial": "5.000 UI/5 ml vial (1%, 1.000 UI/ml)", "5% (5.000 UI/ml) vial": "25.000 UI/5 ml vial (5%, 5.000 UI/ml)" },
 "Hidrocortisona": { "100 mg vial": "100 mg/2 ml vial (reconstituido)" },
 "Penicilina G benzatina": { "1.200.000 UI vial": "1.200.000 UI/4,8 ml vial (reconstituido con 4 ml)" },
 "Pantoprazol": { "40 mg vial IV": "40 mg/10 ml vial IV (reconstituido)" },
 "Liraglutida": { "6 mg/ml pluma": "18 mg/3 ml pluma (6 mg/ml)" },
 "Insulina regular": { "100 UI/ml vial": "1.000 UI/10 ml vial (100 UI/ml)" },
 "Valproato sódico": { "400 mg vial IV": "400 mg/4 ml vial IV (reconstituido, 100 mg/ml)" },
 "Complejo protrombínico": { "500 UI vial": "500 UI/20 ml vial (reconstituido)", "1.000 UI vial": "1.000 UI/40 ml vial (reconstituido)" },
 "Colecalciferol (vitamina D3)": { "25.000 UI ampolla bebible": "25.000 UI/2,5 ml ampolla bebible" },
 "Betametasona": { "6 mg/ml vial": "12 mg/2 ml vial (6 mg/ml)" },
 "Hidroxocobalamina": { "5 g vial": "5 g/200 ml vial (reconstituido)" },
 "Omeprazol": { "40 mg vial IV": "40 mg/100 ml vial IV (perfusión, reconstituido)" },
 "Olanzapina": { "10 mg vial IM": "10 mg/2 ml vial IM (reconstituido, 5 mg/ml)" },
 "Iloprost": { "20 mcg/ml amp IV (uso hospitalario)": "50 mcg/0,5 ml amp IV (uso hospitalario)" },
 "Cloruro potásico": { "2 mEq/ml amp": "2 mEq/ml amp 10 ml (20 mEq/10 ml)" }
};
const k = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const FILL = new Map(Object.entries(PRES_FILL).map(([n, m]) => [drugKey(n), new Map(Object.entries(m).map(([a, b]) => [k(a), b]))]));

/** Cambios para una ficha adulta: { patch, pairs: [[antes, después]] } o null */
export function planFill(d) {
  const m = FILL.get(drugKey(d.name));
  if (!m) return null;
  const pairs = [];
  const to = (p) => { const n = m.get(k(p)); return n && n !== p ? n : null; };
  const presentations = (d.presentations || []).map((p) => { const n = to(p); if (n) pairs.push([p, n]); return n || p; });
  if (!pairs.length) return null;
  const ren = (p) => to(p) || p;
  const patch = { presentations };
  if ((d.presBrands || []).length) patch.presBrands = d.presBrands.map((e) => ({ ...e, p: ren(e.p) }));
  if ((d.presInfo || []).length) patch.presInfo = d.presInfo.map((e) => ({ ...e, p: ren(e.p) }));
  if ((d.regimens || []).some((r) => r && (to(r.pres) || to(r.calc?.presPref)))) {
    patch.regimens = d.regimens.map((r) => !r ? r : { ...r, ...(to(r.pres) ? { pres: to(r.pres) } : {}), ...(r.calc && to(r.calc.presPref) ? { calc: { ...r.calc, presPref: to(r.calc.presPref) } } : {}) });
  }
  if (d.infusion?.pres && to(d.infusion.pres)) patch.infusion = { ...d.infusion, pres: to(d.infusion.pres) };
  return { patch, pairs };
}

export function fillPending() { return liveDrugs('adult').filter((d) => !d.trashed && planFill(d)).length; }

async function write(list) {
  let batch = writeBatch(db), n = 0;
  for (const [id, data] of list) {
    batch.set(ref('drugs', id), data, { merge: true }); // sin updatedAt: no cuenta como editada
    if (++n >= 400) { await commitBatch(batch); batch = writeBatch(db); n = 0; }
  }
  if (n) await commitBatch(batch);
  if (list.length) addQuota(list.length, 0);
}

/** Muestra lo que cambia y lo aplica (con «Deshacer»). refresh(id) repinta la ficha. */
export async function runFill(refresh = () => {}) {
  const plans = liveDrugs('adult').filter((d) => !d.trashed).map((d) => ({ d, p: planFill(d) })).filter((x) => x.p);
  if (!plans.length) { toast('No hay volúmenes de CIMA por completar en tus fichas ✓', 'ok'); return false; }
  const rows = plans.flatMap(({ d, p }) => p.pairs.map(([a, b], i) => el('tr', {}, el('td', {}, i ? '' : d.name), el('td', { class: 'muted' }, a), el('td', {}, el('b', {}, b)))));
  const ok = await modal({
    title: 'Completar volúmenes (CIMA)',
    body: [
      el('p', {}, `${plans.length} ficha(s). Volúmenes tomados de la ficha técnica de CIMA (AEMPS). En los polvos, el volumen es el de reconstitución que indica la ficha técnica. Solo cambia el texto de la presentación: las dosis no se tocan.`),
      el('div', { class: 'pa-list' }, el('table', { class: 'bk-table' }, el('tbody', {}, ...rows)))],
    actions: [{ label: 'Cancelar', value: false }, { label: 'Completar', value: true, primary: true }]
  });
  if (!ok) return false;
  if (budget().w < plans.length + 20) { toast('Hoy ya no quedan escrituras suficientes en el plan gratuito. Prueba mañana.', 'error', 6000); return false; }
  const prev = plans.map(({ d, p }) => [d.id, Object.fromEntries(Object.keys(p.patch).map((f) => [f, d[f] ?? null]))]);
  await write(plans.map(({ d, p }) => [d.id, p.patch]));
  for (const { d } of plans) refresh(d.id);
  undoToast(`${plans.length} ficha(s) con el volumen completado ✓`, async () => {
    await write(prev);
    for (const [id] of prev) refresh(id);
    toast('Deshecho ✓', 'ok', 1600);
  }, 20000);
  return true;
}
