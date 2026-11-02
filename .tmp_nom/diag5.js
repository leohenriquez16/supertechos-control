const {supabase}=require('../lib/supabase');
(async()=>{
 const r=await supabase.from('reportes').select('id,proyecto_id,fecha,tarea_id,m2,retroactivo,excluir_nomina,atraso_estado,atraso_dias,atraso_motivo,atraso_resuelto_por,atraso_resuelto_at,created_at').in('proyecto_id',['p_1790725806450','p_1786113501617']).gte('fecha','2026-10-01');
 r.data.forEach(x=>console.log(JSON.stringify(x)));
 process.exit(0);
})();
