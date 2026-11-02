const {supabase}=require('../lib/supabase');
(async()=>{
 const r=await supabase.from('tickets_soporte').select('*').in('id',['tk_1792078932024xzv5','tk_1792186784755xnax']); console.log(JSON.stringify(r.data||r.error,null,1).slice(0,5000));
 const a=await supabase.from('audit_logs').select('*').gte('timestamp','2026-10-01').order('timestamp',{ascending:true}).limit(5000);
 if(a.error) console.log(a.error.message); else { const f=a.data.filter(x=>JSON.stringify(x).match(/p_1790725806450|p_1786113501617|C5759|C5761/)); f.forEach(x=>console.log(x.timestamp,x.accion,x.usuario||x.usuario_nombre,JSON.stringify(x.detalle||x.datos||x).slice(0,400))); }
 process.exit(0);
})();
