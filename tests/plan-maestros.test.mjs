import { planificarMaestros, finHabil, ritmoPorSistema, FACTOR_RITMO } from '../lib/helpers/planMaestros.js';
let ok = 0, ko = 0; const t = (n, c) => { if (c) ok++; else { ko++; console.error('FALLA:', n); } };
const H = '2026-12-09'; // miércoles
t('fin hábil salta domingo', finHabil('2026-12-11', 3, { lluvia: false }) === '2026-12-14'); // vie, sáb, (dom), lun
t('feriados: 24 y 25 dic no cuentan', finHabil('2026-12-23', 2, { lluvia: false }) === '2026-12-26');
t('feriado movible: Reyes 2027 pasa al lunes 4', finHabil('2027-01-02', 2, { lluvia: false }) === '2027-01-05');
t('lluvia: 10 días en octubre (15%) toman 12 hábiles', finHabil('2027-10-04', 10) === '2027-10-16');
t('inicio en domingo pasa a lunes', finHabil('2026-12-13', 1, { lluvia: false }) === '2026-12-14');
// ritmo: 6 días de 100 m² en sistema s
const reps = Array.from({ length: 6 }, (_, i) => ({ proyectoId: 'h', areaId: 'a', tareaId: 't', fecha: `2026-11-0${i + 1}`, m2: 100 }));
reps.push({ proyectoId: 'h', areaId: 'a', tareaId: 't2', fecha: '2026-11-01', m2: 40 }); // otra capa mismo día: no suma
const hist = { id: 'h', estado: 'facturado', areas: [{ id: 'a', m2: 600, sistemaId: 's' }] };
const r = ritmoPorSistema({ proyectos: [hist], reportes: reps, hoy: H });
t('ritmo = mediana × factor', r.s.ritmo === 100 * FACTOR_RITMO && r.s.propio);
const personal = [{ id: 'm1', nombre: 'Natanael', roles: ['maestro'] }, { id: 'm2', nombre: 'Luis', roles: ['maestro'] }];
const ejec = { id: 'e', estado: 'en_ejecucion', maestroId: 'm1', fecha_inicio: '2026-12-01', areas: [{ id: 'a', m2: 300, sistemaId: 's' }] };
const cola1 = { id: 'c1', estado: 'aprobado', maestroId: 'm1', fechaAprobacion: '2026-11-01', areas: [{ id: 'a', m2: 150, sistemaId: 's' }] };
const cola2 = { id: 'c2', estado: 'planificado', maestroId: 'm2', fechaEstimadaInicio: '2026-12-07', areas: [{ id: 'a', m2: 75, sistemaId: 's' }] };
const par = { id: 'x', estado: 'parado', maestroId: 'm2', areas: [{ id: 'a', m2: 5000 }] };
const sinM = { id: 'n', estado: 'aprobado', cliente: 'ROOFTEC', fechaAprobacion: '2026-10-30', areas: [{ id: 'a', m2: 86, sistemaId: 's' }] };
const site = { id: 'st', estado: 'aprobado', cliente: 'TOWERS & SITES', fechaAprobacion: '2026-10-31', areas: [{ id: 'a', m2: 100 }] };
const out = planificarMaestros({ proyectos: [hist, ejec, cola1, cola2, par, sinM, site], reportes: reps, personal, hoy: H, avanceDe: (p) => p.id === 'e' ? 50 : 0 });
const m1 = out.maestros.find(m => m.id === 'm1'), m2 = out.maestros.find(m => m.id === 'm2');
t('en curso: 150 m² pend / 75 = 2 días (con 5% lluvia de dic → 3 hábiles)', m1.enCurso[0].dias === 2 && m1.enCurso[0].fin === '2026-12-11');
t('cola arranca cuando se libera', m1.cola[0].ini === '2026-12-12' && m1.cola[0].dias === 2 && m1.cola[0].fin === '2026-12-15');
t('libre después de la cola (salta domingo)', m1.libreDesde === '2026-12-16');
t('parada no ocupa', m2.paradas.length === 1 && m2.enCurso.length === 0);
t('planificada vencida arranca hoy y se marca', m2.cola[0].vencida && m2.cola[0].ini === H);
t('por asignar sin Sites', out.porAsignar.length === 1 && out.porAsignar[0].p.id === 'n' && out.porAsignar[0].diasEsperando === 40);
t('Sites aparte', out.sites.length === 1);
t('orden: se libera primero arriba', out.maestros[0].id === 'm2');
console.log(`${ok} ok, ${ko} fallas`); if (ko) process.exit(1);
