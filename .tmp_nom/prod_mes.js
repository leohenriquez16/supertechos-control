const db = require('../lib/db');
const { filasProduccion } = require('../lib/helpers/produccion');
(async () => {
  const data = await db.loadAllData();
  const filas = filasProduccion({ reportes: data.reportes, proyectos: data.proyectos, sistemas: data.sistemas });
  const r = {};
  for (const f of filas) {
    if (f.retro) continue;
    const m = String(f.fecha).slice(0, 7); if (m < '2026-01') continue;
    const ref = (data.proyectos.find(p => p.id === f.proyectoId) || {}).referenciaOdoo || '';
    const e = ref.startsWith('PG') ? 'PG' : 'ST';
    r[m] = r[m] || { ST: 0, PG: 0 }; r[m][e] += f.rdSinItbis;
  }
  console.log(JSON.stringify(r));
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
