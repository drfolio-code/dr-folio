// Pruebas de drugftfill.js (indicaciones y dosis desde la ficha técnica). node tools/tests/drugftfill.test.mjs
import { htmlBlocks, ftIndications, ftPosology, cleanTitle, proposeFromFt, matchTitle, condense } from '../../public/js/drugftfill.js';
let n = 0;
const ok = (c, m) => { if (!c) throw new Error(m); n++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}: ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`);

// Ibuprofeno 600 (FT 70039, formato real de CIMA)
const IBU41 = '<p class="MsoNormal">En adultos y adolescentes a partir de 14 años:</p><ul><li>Tratamiento sintomático de la fiebre.</li><li>Tratamiento del dolor de intensidad moderada incluida la migraña.</li><li>Tratamiento sintomático de: artritis (incluyendo la artritis reumatoide juvenil), artrosis, espondilitis anquilosante y de la inflamación no reumática.</li><li>Alivio de la sintomatología en la dismenorrea primaria.</li></ul>';
const IBU42 = '<h1>Posología y forma de administración</h1><h1>Posología</h1><div><p>Se debe utilizar la dosis eficaz más baja durante el menor tiempo necesario para aliviar los síntomas (ver sección 4.4).</p><p>&#xa0;</p><p><em>Adultos y adolescentes mayores de 14 años</em></p><p>La dosis recomendada en adultos y adolescentes a partir de 14 años es de un comprimido (600 mg) cada 6 a 8 horas, dependiendo de la intensidad del cuadro y de la respuesta al tratamiento. En adultos la dosis máxima diaria es de 2.400 mg mientras que en adolescentes de 14 a 18 años es de 1.600 mg.</p><p><em>En procesos inflamatorios</em> la dosis diaria recomendada es de 1.200 - 1.800 mg de ibuprofeno, administrados en varias dosis. La dosis máxima diaria no debe exceder de 2.400 mg.</p><p><em>En procesos dolorosos y cuadros febriles</em>, la dosis diaria recomendada es de 800 - 1.600 mg, administrados en varias dosis.</p><p><em>En la dismenorrea primaria,</em> se recomienda una dosis de 400 mg de ibuprofeno hasta el alivio del dolor, y una dosis máxima diaria de 1.200 mg.</p><p><em>Población pediátrica</em></p><p>No se recomienda el uso de este medicamento en niños ni en adolescentes menores de 14 años. En artritis reumatoide juvenil, se pueden administrar hasta 40mg/kg de peso corporal por día en dosis divididas.</p><p><em>Pacientes de edad avanzada</em></p><p>Se recomienda emplear la dosis eficaz más baja, 200 mg.</p><p><em>Insuficiencia renal</em></p><p>Reducir la dosis inicial a 400 mg.</p></div><h1>Forma de administración</h1><div><p>Tome 1 comprimido con agua.</p></div>';

eq(ftIndications(IBU41), ['Fiebre', 'Dolor de intensidad moderada', 'Artritis', 'Dismenorrea primaria'], 'indicaciones ibuprofeno');
const pos = ftPosology(IBU42, 'Ibuprofeno');
ok(pos.filter((x) => x.pop === 'adult').length === 4, `4 dosis de adulto (${pos.length})`);
ok(pos.some((x) => x.pop === 'ped' && /40mg\/kg/.test(x.text)), 'pediátrica con mg/kg');
ok(!pos.some((x) => /200 mg|400 mg\./.test(x.text) && /edad|inicial/.test(x.text)), 'sin ancianos ni insuficiencia renal');
ok(!pos.some((x) => /Tome 1 comprimido/.test(x.text)), 'sin forma de administración');
ok(!/dependiendo/.test(pos[0].text), 'sin «dependiendo de…»');
ok(!/de ibuprofeno/.test(pos[1].text), 'sin «de ibuprofeno»');
eq(pos[1].label, 'Procesos inflamatorios', 'etiqueta procesos inflamatorios');

// Amoxicilina (tabla Indicación | Dosis con celdas que abarcan varias filas)
const AMX42 = '<h1>Posología</h1><div><p><strong>Adultos y niños ≥</strong><strong>40</strong><strong>kg</strong></p><table><tr><td><p><strong>Indicación*</strong></p></td><td><p><strong>Dosis*</strong></p></td></tr><tr><td><p>Sinusitis bacteriana aguda</p></td><td rowspan="3"><p>De 250 mg a 500 mg cada 8 horas o de 750 mg a 1 g cada 12 horas.</p></td></tr><tr><td><p>Pielonefritis aguda</p></td></tr><tr><td><p>Cistitis aguda</p></td></tr><tr><td><p>Neumonía adquirida en la comunidad</p></td><td><p>De 500 mg a 1 g cada 8 horas</p></td></tr><tr><td><p><strong>*</strong>Se deben tener en cuenta las recomendaciones oficiales.</p></td></tr></table><p><strong>Niños &lt;</strong><strong>40</strong><strong>kg</strong></p><table><tr><td><p>Indicación+</p></td><td><p>Dosis+</p></td></tr><tr><td><p>Otitis media aguda</p></td><td><p>De 40 a 90 mg/kg/día en dosis divididas*</p></td></tr></table><p><strong>Insuficiencia renal</strong></p><table><tr><td>10 a 30</td><td>máximo 500 mg dos veces al día</td></tr></table></div>';
const pa = ftPosology(AMX42, 'Amoxicilina');
eq(pa.filter((x) => x.pop === 'adult').map((x) => x.label), ['Sinusitis bacteriana aguda', 'Pielonefritis aguda', 'Cistitis aguda', 'Neumonía adquirida en la comunidad'], 'filas de la tabla de adultos');
ok(pa.filter((x) => x.pop === 'adult')[2].text.startsWith('De 250 mg'), 'la dosis de la celda que abarca varias filas');
eq(pa.filter((x) => x.pop === 'ped').map((x) => [x.label, x.text]), [['Otitis media aguda', 'De 40 a 90 mg/kg/día en dosis divididas']], 'pediátrica de la tabla');
ok(!pa.some((x) => /dos veces al día/.test(x.text)), 'sin insuficiencia renal');

// Títulos
eq(cleanTitle('Tratamiento de la hipertensión arterial esencial.'), 'Hipertensión arterial esencial', 'título hipertensión');
eq(cleanTitle('Profilaxis de la endocarditis'), 'Profilaxis de la endocarditis', 'profilaxis se queda');
eq(matchTitle('Otitis media aguda', ['Neumonía', 'Otitis media']), 'Otitis media', 'se usa el título de la ficha');
eq(condense('Dosis única de 2 g por vía oral, de 30 a 60 minutos antes del procedimiento (ver sección 4.4).'), 'Dosis única de 2 g por vía oral, de 30 a 60 minutos antes del procedimiento.', 'condense');

// Propuestas: no repite lo que ya hay y usa los nombres de la ficha
const d = { name: 'Ibuprofeno', regimens: [{ id: 'a', indication: 'Dolor', type: 'VO', text: '400-600 mg cada 6-8 h' }] };
const props = proposeFromFt(d, [{ n: '70039', name: 'Ibuprofeno Cinfa 600 mg', pres: ['600 mg comp.'], type: 'VO', s41: IBU41, s42: IBU42 }], { profile: 'adult' });
ok(props.length === 4, `4 propuestas (${props.length})`);
ok(props.some((p) => p.r.indication === 'Dolor' && p.state === 'have'), '«procesos dolorosos» va a tu «Dolor» y se marca como «ya tienes»');
ok(props.every((p) => p.r.type === 'VO' && p.r.pres === '600 mg comp.' && p.r.src === 'ft'), 'vía, presentación y origen');
const ped = proposeFromFt({ name: 'Ibuprofeno', profile: 'ped', regimens: [] }, [{ n: '70039', name: 'x', pres: [], type: 'VO', s41: IBU41, s42: IBU42 }], { profile: 'ped' });
ok(ped.length === 1 && /40mg\/kg/.test(ped[0].r.text) && /artritis/i.test(ped[0].r.indication), `pediátrico: ${JSON.stringify(ped.map((p) => p.r.indication))}`);
const again = proposeFromFt({ name: 'Ibuprofeno', regimens: props.map((p) => p.r) }, [{ n: '70039', name: 'x', pres: [], type: 'VO', s41: IBU41, s42: IBU42 }]);
ok(again.length === 0, 'si ya se añadieron, no se proponen otra vez');
console.log(`${n} comprobaciones OK`);
