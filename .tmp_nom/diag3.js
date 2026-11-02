const db = require('../lib/db');
(async () => {
  const det = await db.obtenerDetalleCorte('c_1791313768546');
  console.log('filas guardadas', det.length);
  det.filter(f=>['p_1790725806450','p_1786113501617'].includes(f.proyectoId)).forEach(f=>console.log(JSON.stringify(f)));
  process.exit(0);
})().catch(e=>{console.error(e);process.exit(1)});
