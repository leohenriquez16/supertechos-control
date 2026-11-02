const db = require('../lib/db');
const { calcularDetalle } = require('../components/nomina/VistaNomina');
(async () => {
  const data = await db.loadAllData();
  const corte = { id: 'c_1791313768546', fechaInicio: '2026-10-01', fechaFin: '2026-10-14', estado: 'abierto' };
  const aj = (await db.listarAjustes({ sinCorte: true }).catch(() => [])).filter(a => a.fecha >= corte.fechaInicio && a.fecha <= corte.fechaFin);
  const pid = new Map(data.proyectos.map(p => [p.id, p]));
  const js = (await db.listarJornadasEnRango(corte.fechaInicio, corte.fechaFin)).map(j => ({ ...j, proyecto: pid.get(j.proyectoId) })).filter(j => j.proyecto);
  const filas = await calcularDetalle(js, data, corte, aj);
  const per = {};
  for (const f of filas) { const n = data.personal.find(p => p.id === f.personaId)?.nombre || f.personaId; per[n] = (per[n] || 0) + (f.montoTotal || 0); }
  require('fs').writeFileSync('.tmp_nom/out.json', JSON.stringify({ per, ajustes: aj.length, total: filas.reduce((s, f) => s + (f.montoTotal || 0), 0) }, null, 1));
  console.log('ok', filas.length);
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
