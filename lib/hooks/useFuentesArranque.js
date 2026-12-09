'use client';
// v8.108.0: carga una vez (y guarda 10 min) lo que necesita «¿Lista para arrancar?»:
// requisiciones del ERP y cobros + salidas de almacén de Odoo para las obras por arrancar.
// Devuelve { reqs: {proyectoId: [{estado}]}, cobros, salidas } — null en la fuente que falló.

import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../supabase';
import { ESTADOS_ARRANQUE } from '../helpers/listaArranque';
import { refsDeObra } from '../helpers/refsObra';

const TTL = 10 * 60 * 1000;
let cache = { clave: '', at: 0, valor: null, promesa: null };

async function cargar(proyectos) {
  const ids = proyectos.map(p => p.id);
  const refs = [...new Set(proyectos.flatMap(refsDeObra))];
  const reqP = (async () => {
    const out = {};
    for (let i = 0; i < ids.length; i += 150) {
      const { data, error } = await supabase.from('requisiciones').select('proyecto_id, estado').in('proyecto_id', ids.slice(i, i + 150));
      if (error) throw error;
      for (const r of data || []) (out[r.proyecto_id] ||= []).push({ estado: r.estado });
    }
    return out;
  })().catch(() => null);
  const odoo = async (url) => {
    if (!refs.length) return {};
    const r = await fetch(url + encodeURIComponent(refs.join(',')));
    if (!r.ok) throw new Error('odoo');
    return (await r.json()).porReferencia || {};
  };
  const [reqs, cobros, salidas] = await Promise.all([
    reqP,
    odoo('/api/odoo/cobros?prefijo=1&refs=').catch(() => null),
    odoo('/api/odoo/salidas-almacen?agrupar=1&prefijo=1&refs=').catch(() => null),
  ]);
  return { reqs, cobros, salidas };
}

export function useFuentesArranque(proyectos) {
  // Pasar SIEMPRE la lista completa (data.proyectos), no la filtrada por búsqueda: si no, cada tecla recarga Odoo.
  const porArrancar = useMemo(() => (proyectos || []).filter(p => ESTADOS_ARRANQUE.includes(p.estado) && !p.archivado), [proyectos]);
  const clave = porArrancar.map(p => p.id + ':' + refsDeObra(p).join('+')).sort().join(',');
  const fresco = () => cache.clave === clave && cache.valor && Date.now() - cache.at < TTL;
  const [estado, setEstado] = useState(() => ({ clave, valor: fresco() ? cache.valor : null }));
  useEffect(() => {
    if (!porArrancar.length) { setEstado({ clave, valor: { reqs: {}, cobros: {}, salidas: {} } }); return; }
    if (fresco()) { setEstado({ clave, valor: cache.valor }); return; }
    let vivo = true;
    // Clave nueva o cache vencido → carga nueva (una sola a la vez por clave)
    const enCurso = cache.clave === clave && cache.promesa && !cache.valor;
    if (!enCurso) {
      const promesa = cargar(porArrancar);
      cache = { clave, at: 0, valor: null, promesa };
      // Si alguna fuente falló no se da por buena: el próximo montaje reintenta
      promesa.then(v => { if (cache.promesa === promesa) { cache.valor = v; cache.at = (v.reqs && v.cobros && v.salidas) ? Date.now() : 0; } }).catch(() => {});
    }
    cache.promesa.then(v => { if (vivo) setEstado({ clave, valor: v }); }).catch(() => {});
    return () => { vivo = false; };
  }, [clave]); // eslint-disable-line react-hooks/exhaustive-deps
  // Mientras carga una clave nueva no se usa el valor de la anterior (marcaría «falta» en falso)
  return estado.clave === clave ? estado.valor : null;
}

/** ¿Cargaron todas las fuentes? (para no mostrar «0 bloqueadas» cuando en realidad no hay datos) */
export const fuentesCompletas = (f) => !!(f && f.reqs && f.cobros && f.salidas);

/** Fuentes de un proyecto para listaParaArrancar() */
export const fuentesDe = (f, p) => f ? { reqs: f.reqs ? (f.reqs[p.id] || []) : null, cobros: f.cobros, salidas: f.salidas } : {};
