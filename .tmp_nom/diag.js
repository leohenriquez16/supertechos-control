const db = require('../lib/db');
const { calcularDetalle } = require('../components/nomina/VistaNomina');
(async () => {
  const data = await db.loadAllData();
  const out={};
  for (const cod of ['C5759','C5761']) {
    const p = data.proyectos.find(x => JSON.stringify(x).includes(cod));
    if(!p){out[cod]='NO';continue;}
    const sis=[...new Set([p.sistema,...(p.areas||[]).map(a=>a.sistemaId)])].map(s=>data.sistemas[s]).filter(Boolean).map(s=>({id:s.id,nombre:s.nombre,tareas:(s.tareas||[]).map(t=>({id:t.id,n:t.nombre,peso:t.peso,rep:t.reporta}))}));
    const reps=data.reportes.filter(r=>r.proyectoId===p.id).map(r=>({id:r.id,f:r.fecha,area:r.areaId,t:r.tareaId,m2:r.m2,cant:r.cantidad,ex:r.excluirNomina,retro:r.retroactivo,cre:r.createdAt||r.creadoEn, keys:Object.keys(r).join(',')}));
    const cd=await db.listarCostosDia(p.id).catch(e=>e.message);
    const corte={id:'x',fechaInicio:'2026-09-01',fechaFin:'2026-10-31'};
    const js=(await db.listarJornadasEnRango(corte.fechaInicio,corte.fechaFin)).filter(j=>j.proyectoId===p.id).map(j=>({...j,proyecto:p}));
    const filas=await calcularDetalle(js,data,corte,[]);
    out[cod]={proy:{id:p.id,nombre:p.nombre,modo:p.modoPagoManoObra,maestro:p.maestroId,precioFijo:p.precioM2FijoMaestro,preciosTareasM2:p.preciosTareasM2,preciosMO:p.preciosManoObraTareas,maestrosTareas:p.maestrosTareas,paquetes:p.paquetesPago,areas:(p.areas||[]).map(a=>({id:a.id,n:a.nombre,m2:a.m2,sis:a.sistemaId,maestro:a.maestroAreaId}))},sis,reps,cd,jornadas:js.length,filas:filas.map(f=>{const {...g}=f;return g;})};
  }
  require('fs').writeFileSync('.tmp_nom/diag.json', JSON.stringify(out,null,1));
  process.exit(0);
})().catch(e=>{console.error(e);process.exit(1)});
