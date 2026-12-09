'use client';
// v8.108.0: carga una vez (y guarda 10 min) lo que necesita «¿Lista para arrancar?»:
// requisiciones del ERP y cobros + salidas de almacén de Odoo para las obras por arrancar.
// Devuelve { reqs: {proyectoId: [{estado}]}, cobros, salidas } — null en la fuente que falló.

import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../supabase';
import { ESTADOS_ARRANQUE } from '../helpers/listaArranque';

const TTL = 10 * 60 * 1000;
let cache = { clave: '', at: 0, valor: null, promesa: null };

async function cargar(proyectos) {
  const ids = proyectos.map(p => p.id);
  const refs = [...new Set(proyectos.map(p => p.referenciaOdoo).filter(Boolean))];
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
    odoo('/api/odoo/cobros?refs=').catch(() => null),
    odoo('/api/odoo/salidas-almacen?agrupar=1&prefijo=1&refs=').catch(() => null),
  ]);
  return { reqs, cobros, salidas };
}

export function useFuentesArranque(proyectos) {
  const porArrancar = useMemo(() => (proyectos || []).filter(p => ESTADOS_ARRANQUE.includes(p.estado) && !p.archivado), [proyectos]);
  const clave = porArrancar.map(p => p.id + ':' + (p.referenciaOdoo || '')).sort().join(',');
  const [valor, setValor] = useState(() => (cache.clave === clave && Date.now() - cache.at < TTL ? cache.valor : null));
  useEffect(() => {
    if (!porArrancar.length) { setValor({ reqs: {}, cobros: {}, salidas: {} }); return; }
    if (cache.clave === clave && cache.valor && Date.now() - cache.at < TTL) { setValor(cache.valor); return; }
    let vivo = true;
    if (cache.clave !== clave || !cache.promesa) {
      cache = { clave, at: 0, valor: null, promesa: cargar(porArrancar) };
      cache.promesa.then(v => { if (cache.clave === clave) { cache.valor = v; cache.at = Date.now(); } });
    }
    cache.promesa.then(v => { if (vivo) setValor(v); }).catch(() => {});
    return () => { vivo = false; };
  }, [clave]); // eslint-disable-line react-hooks/exhaustive-deps
  return valor; // null mientras carga
}

/** Fuentes de un proyecto para listaParaArrancar() */
export const fuentesDe = (f, p) => f ? { reqs: f.reqs ? (f.reqs[p.id] || []) : null, cobros: f.cobros, salidas: f.salidas } : {};
