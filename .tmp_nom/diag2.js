const db = require('../lib/db');
const { calcularDetalle } = require('../components/nomina/VistaNomina');
(async () => {
  const data = await db.loadAllData();
  const cortes = await (db.listarCortes?db.listarCortes():Promise.resolve([])).catch(e=>[]);
  console.log('cortes', JSON.stringify(cortes.slice?cortes.slice(0,4):cortes).slice(0,800));
  const corte = { id: 'c_1791313768546', fechaInicio: '2026-10-01', fechaFin: '2026-10-14' };
  const pid = new Map(data.proyectos.map(p => [p.id, p]));
  const js = (await db.listarJornadasEnRango(corte.fechaInicio, corte.fechaFin)).map(j => ({ ...j, proyecto: pid.get(j.proyectoId) })).filter(j => j.proyecto);
  const filas = await calcularDetalle(js, data, corte, []);
  filas.filter(f=>['p_1790725806450','p_1786113501617'].includes(f.proyectoId)).forEach(f=>console.log(f.personaNombre,f.proyectoNombre,f.modoPago,f.m2Producidos,f.montoBase));
  process.exit(0);
})().catch(e=>{console.error(e);process.exit(1)});
