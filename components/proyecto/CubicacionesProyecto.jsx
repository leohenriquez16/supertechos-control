'use client';

// v8.19.98: Cubicaciones mensuales por áreas trabajadas + amortización de avances.
// - Configura: facturación por cubicaciones, retención %, anticipo, amortización %.
// - Nueva cubicación: por área mide m² ejecutado del período (vs m² ya cubicado),
//   calcula subtotal, retención, amortización del anticipo y neto a pagar.
// - Histórico de cubicaciones. Aditivo.

import React, { useEffect, useMemo, useState } from 'react';
import { X, Loader2, Plus, Trash2, Save, Calculator, FileText, Printer, ChevronDown, ChevronRight, Download } from 'lucide-react';
import { membreteHTML, MEMBRETE_CSS } from '../../lib/membrete';
import { descargarPdfDesdeHtml } from '../../lib/htmlAPdf';
import * as db from '../../lib/db';
import { formatRD, formatNum } from '../../lib/helpers/formato';
import { calcAvanceArea } from '../../lib/helpers/calculos';
import { refsDeObra } from '../../lib/helpers/refsObra';

export default function CubicacionesProyecto({ proyecto, usuario, esAdmin, data, onCerrar, onRecargar }) {
  const [loading, setLoading] = useState(true);
  const [cubs, setCubs] = useState([]);
  const [guardando, setGuardando] = useState(false);
  const [nueva, setNueva] = useState(false);
  const [abiertaId, setAbiertaId] = useState(null); // v8.114.0: cubicación del histórico abierta
  const [ocs, setOcs] = useState([]);
  // v8.115.0: facturas y cobros de la cotización en Odoo (solo lectura)
  const [odoo, setOdoo] = useState(null); // { facturas, pagos } | { error }
  const refsOdoo = useMemo(() => refsDeObra(proyecto), [proyecto.referenciaOdoo, proyecto.subCotizaciones]);
  useEffect(() => {
    if (!refsOdoo.length) { setOdoo({ facturas: [], pagos: [] }); return; }
    let vivo = true;
    Promise.all(refsOdoo.map(r => fetch(`/api/odoo/pagos-cotizacion?ref=${encodeURIComponent(r)}`).then(x => x.json())))
      .then(rs => {
        if (!vivo) return;
        const err = rs.find(r => r?.error);
        if (err && rs.every(r => r?.error)) { setOdoo({ error: err.error }); return; }
        const uniq = (arr) => [...new Map(arr.map(o => [o.id, o])).values()];
        setOdoo({ sueltos: uniq(rs.flatMap(r => r.sueltos || [])), facturas: uniq(rs.flatMap(r => r.facturas || [])), pagos: uniq(rs.flatMap(r => r.pagos || [])).sort((a, b) => String(a.fecha).localeCompare(String(b.fecha))) });
      })
      .catch(e => vivo && setOdoo({ error: e?.message || 'Odoo no respondió' }));
    return () => { vivo = false; };
  }, [refsOdoo.join(',')]);
  const pagosDeFactura = (facId) => (odoo?.pagos || []).filter(p => (p.facturaIds || []).includes(facId));
  // v8.115.0: pagos amarrados directo a la cubicación (muchas no se facturan)
  const pagosAmarrados = useMemo(() => new Set(cubs.flatMap(c => (c.pagosOdoo || []).map(p => p.id))), [cubs]);
  const amarrarPago = async (c, pagoId) => {
    const p = [...(odoo?.pagos || []), ...(odoo?.sueltos || [])].find(x => String(x.id) === String(pagoId));
    if (!p) return;
    const pagosOdoo = [...(c.pagosOdoo || []), { id: p.id, numero: p.numero, fecha: p.fecha, monto: p.monto, ref: p.ref || '' }];
    try { await db.actualizarCubicacion(c.id, { pagosOdoo }); await recargar(); } catch (e) { alert('Error: ' + (e?.message || e)); }
  };
  const quitarPago = async (c, pagoId) => {
    try { await db.actualizarCubicacion(c.id, { pagosOdoo: (c.pagosOdoo || []).filter(p => p.id !== pagoId) }); await recargar(); } catch (e) { alert('Error: ' + (e?.message || e)); }
  };
  const amarrarFactura = async (c, facId) => {
    const f = (odoo?.facturas || []).find(x => String(x.id) === String(facId));
    try {
      await db.actualizarCubicacion(c.id, { facturaOdooId: f ? f.id : null, facturaOdooNumero: f ? f.numero : null, fechaFactura: f ? f.fecha : null });
      await recargar();
    } catch (e) { alert('Error: ' + (e?.message || e)); }
  };

  // Config
  const [cfg, setCfg] = useState({
    facturacionPorCubicaciones: !!proyecto.facturacionPorCubicaciones,
    retencionPct: proyecto.retencionPct ?? 5,
    anticipoMonto: proyecto.anticipoMonto ?? '',
    amortizacionPct: proyecto.amortizacionPct ?? '',
    proximaCubicacionFecha: proyecto.proximaCubicacionFecha || '',
  });

  const areas = proyecto.areas || [];
  const totalM2 = areas.reduce((a, ar) => a + (Number(ar.m2) || 0), 0);
  const valorContrato = proyecto.valorCotizacion ?? proyecto.montoFinalCubicado ?? 0;
  // v8.114.0: precio por área. Si el área tiene precio de venta propio, ese (0 = no se cobra: lavado,
  // juntas internas…). Si no, el de la cotización SIN ITBIS repartido entre los m² COTIZADOS de las
  // áreas sin precio propio. Antes se dividía el total CON ITBIS entre todos los m² (C5829 salió a 621).
  const ocsAplicadasMonto = ocs.filter(o => o.estado === 'aplicada').reduce((a, o) => a + (Number(o.montoTotal) || 0), 0);
  const tienePrecio = (ar) => ar.precioVentaM2 !== undefined && ar.precioVentaM2 !== null && ar.precioVentaM2 !== '';
  const m2Cot = (ar) => (ar.m2Cotizado != null && ar.m2Cotizado !== '' ? Number(ar.m2Cotizado) : Number(ar.m2)) || 0;
  const m2SinPrecio = areas.filter(ar => !ar.origenOc && !tienePrecio(ar)).reduce((a, ar) => a + m2Cot(ar), 0);
  const precioBase = m2SinPrecio > 0 && valorContrato ? Math.round(((Number(valorContrato) - ocsAplicadasMonto) / 1.18 / m2SinPrecio) * 100) / 100 : 0;
  const precioArea = (ar) => tienePrecio(ar) ? Number(ar.precioVentaM2) || 0 : precioBase;

  const recargar = async () => {
    setLoading(true);
    try { setCubs(await db.listarCubicaciones(proyecto.id)); } catch (e) { console.warn(e?.message); }
    try { setOcs(await db.listarOrdenesCambio(proyecto.id)); } catch (e) { console.warn('OCs:', e?.message); }
    setLoading(false);
  };
  useEffect(() => { recargar(); /* eslint-disable-next-line */ }, [proyecto.id]);

  // Acumulados de cubicaciones previas.
  // v8.114.0: al editar una cubicación, solo cuentan las ANTERIORES a ella
  const [editando, setEditando] = useState(null); // cubicación que se está modificando
  const cubsPrevias = useMemo(() => editando ? cubs.filter(c => Number(c.numero) < Number(editando.numero)) : cubs, [cubs, editando]);
  const m2AcumPorArea = useMemo(() => {
    const m = {};
    for (const c of cubsPrevias) for (const a of (c.areasCubicadas || [])) m[a.areaId] = (m[a.areaId] || 0) + (Number(a.m2EstePeriodo) || 0);
    return m;
  }, [cubsPrevias]);
  const amortizadoAcum = useMemo(() => cubsPrevias.reduce((a, c) => a + (Number(c.amortizacionMonto) || 0), 0), [cubsPrevias]);
  const retencionAcum = useMemo(() => cubs.reduce((a, c) => a + (Number(c.retencionMonto) || 0), 0), [cubs]);
  const facturadoAcum = useMemo(() => cubs.reduce((a, c) => a + (Number(c.subtotalGeneral) || 0), 0), [cubs]);

  // m² EJECUTADO acumulado por área, tomado del avance real de la obra
  // (% de avance del área × m² del área). Misma data y mismas áreas del proyecto.
  // v8.114.0 (Leo): se cubica la partida COMPLETA, no por tarea: m² terminados = los m² que tienen
  // TODAS las tareas del sistema hechas (el menor de los m² reportados entre tareas).
  const m2EjecutadoObra = (ar) => {
    const sistemas = data?.sistemas || {};
    const sistemaArea = sistemas[ar.sistemaId || proyecto.sistema];
    if (!sistemaArea || !data?.reportes || !(sistemaArea.tareas || []).length) return 0;
    try {
      const { m2PorTarea } = calcAvanceArea(proyecto, ar.id, data.reportes, sistemaArea);
      const min = Math.min(...sistemaArea.tareas.map(t => Math.min(Number(m2PorTarea[t.id]) || 0, Number(ar.m2) || 0)));
      return Math.round(min * 100) / 100;
    } catch { return 0; }
  };


  // Form de nueva cubicación: filas por área. m² del período se precarga del avance:
  // (m² ejecutado en obra) − (m² ya cubicado en períodos anteriores).
  const [filas, setFilas] = useState([]);
  const [fecha, setFecha] = useState(() => new Date().toISOString().split('T')[0]);
  // v8.114.0: cada área se cubica hasta sus m² COTIZADOS; lo que pase de ahí sale abajo como renglón
  // de la orden de cambio («OC-1 · Área Principal (ampliación)»), aunque sea la misma área.
  // v8.115.2: el renglón dice área + sistema («Área Principal · Lavado a Presion»): en C5829 había dos
  // «Área Principal» (EverThane y lavado) y no se sabía cuál era cuál.
  const nombreSistema = (ar) => { const sis = data?.sistemas?.[ar.sistemaId || proyecto.sistema]; return sis?.nombre ? String(sis.nombre).replace(/\s*\(.*\)\s*$/, '').trim() : ''; };
  const nombreArea = (ar) => [ar.nombre || 'Área', nombreSistema(ar)].filter(Boolean).join(' · ');
  const nombreFila = (a) => { const ar = areas.find(x => x.id === a.areaId); return ar ? nombreArea(ar) : a.areaNombre; };
  const filasBase = () => {
    const out = [];
    const exceso = {}; // m² ejecutados por encima de lo cotizado, por área
    for (const ar of areas) {
      if (ar.origenOc) continue; // área creada por una OC: va en su renglón de OC
      const tope = m2Cot(ar);
      const ejec = m2EjecutadoObra(ar);
      exceso[ar.id] = Math.max(0, ejec - tope);
      const yaCubic = m2AcumPorArea[ar.id] || 0;
      const ejecTope = Math.min(ejec, tope);
      out.push({ areaId: ar.id, areaNombre: nombreArea(ar), m2TotalArea: tope, m2AcumuladoAnterior: yaCubic, m2EjecutadoObra: ejecTope,
        m2EstePeriodo: Math.max(0, Math.round((ejecTope - yaCubic) * 100) / 100) || '', precioM2: precioArea(ar), noFacturable: precioArea(ar) === 0 });
    }
    for (const oc of [...ocs].sort((x, y) => x.numero - y.numero)) {
      if (!['aprobada_cliente', 'aplicada'].includes(oc.estado)) continue;
      (oc.lineas || []).forEach((l, i) => {
        const m2 = Number(l.m2) || 0;
        if (m2 <= 0) return; // las rebajas no se cubican
        const key = `oc_${oc.id}_${i}`;
        const arNueva = areas.find(ar => ar.id === l.areaId && ar.origenOc);
        let ejec = 0;
        if (arNueva) ejec = Math.min(m2EjecutadoObra(arNueva), m2);
        else if (l.areaId && exceso[l.areaId] > 0) { ejec = Math.min(exceso[l.areaId], m2); exceso[l.areaId] -= ejec; }
        const yaCubic = m2AcumPorArea[key] || 0;
        out.push({ areaId: key, areaNombre: `OC-${oc.numero} · ${String(l.nombreArea || 'Área').replace(/ \(OC-\d+\)$/, '')} (ampliación)`, m2TotalArea: m2,
          m2AcumuladoAnterior: yaCubic, m2EjecutadoObra: Math.round(ejec * 100) / 100,
          m2EstePeriodo: Math.max(0, Math.round((ejec - yaCubic) * 100) / 100) || '', precioM2: Number(l.precioM2) || 0, ocNumero: oc.numero });
      });
    }
    return out;
  };
  const iniciarNueva = () => {
    setEditando(null);
    setFecha(new Date().toISOString().split('T')[0]);
    setFilas(filasBase());
    setNueva(true);
  };
  // v8.114.0: abrir una cubicación guardada para modificarla (m², precios, fecha).
  // Los acumulados se recalculan contra las cubicaciones anteriores (efecto abajo).
  const editarCubicacion = (c) => {
    if (c.facturaOdooNumero && !confirm(`Esta cubicación ya tiene la factura ${c.facturaOdooNumero}. Si la cambias, hay que corregir la factura en Odoo. ¿Seguir?`)) return;
    setEditando(c);
    setFecha(c.fechaCubicacion || new Date().toISOString().split('T')[0]);
    setNueva(true);
  };
  useEffect(() => {
    if (!editando) return;
    // Renglones guardados primero (con su m² y precio), luego los que falten (ej. una OC aprobada después)
    const base = filasBase();
    const guardadas = (editando.areasCubicadas || []).map(a => {
      const b = base.find(x => x.areaId === a.areaId) || {};
      return { ...b, areaId: a.areaId, areaNombre: b.areaNombre || a.areaNombre, m2TotalArea: b.m2TotalArea ?? a.m2TotalArea,
        m2AcumuladoAnterior: m2AcumPorArea[a.areaId] || 0, m2EjecutadoObra: b.m2EjecutadoObra ?? 0,
        m2EstePeriodo: a.m2EstePeriodo, precioM2: a.precioM2, ...(a.ocNumero ? { ocNumero: a.ocNumero } : {}) };
    });
    const extra = base.filter(b => !guardadas.some(g => g.areaId === b.areaId)).map(b => ({ ...b, m2EstePeriodo: '' }));
    setFilas([...guardadas, ...extra]);
    // eslint-disable-next-line
  }, [editando?.id, m2AcumPorArea]);
  const cancelarForm = () => { setNueva(false); setEditando(null); };
  const setFila = (i, campo, val) => setFilas(prev => prev.map((f, idx) => idx === i ? { ...f, [campo]: val } : f));

  // Cálculo en vivo. Modelo Super Techos: subtotal → +ITBIS 18% → total con ITBIS;
  // retención y amortización del anticipo se calculan SOBRE EL TOTAL CON ITBIS.
  const ITBIS_PCT = 18;
  const calc = useMemo(() => {
    const rows = filas.map(f => {
      const m2 = Number(f.m2EstePeriodo) || 0;
      const precio = Number(f.precioM2) || 0;
      const totalArea = Number(f.m2TotalArea) || 0;
      const ant = Number(f.m2AcumuladoAnterior) || 0;
      const acum = ant + m2;
      const subtotal = Math.round(m2 * precio * 100) / 100;
      return {
        ...f, m2EstePeriodo: m2, precioM2: precio, m2Acumulado: acum, subtotal,
        pctActual: totalArea > 0 ? (m2 / totalArea) * 100 : 0,
        pctAcum: totalArea > 0 ? (acum / totalArea) * 100 : 0,
      };
    });
    const subtotalGeneral = rows.reduce((a, r) => a + r.subtotal, 0);
    const itbisMonto = Math.round(subtotalGeneral * ITBIS_PCT) / 100;
    const totalConItbis = Math.round((subtotalGeneral + itbisMonto) * 100) / 100;
    const retencionMonto = Math.round(totalConItbis * (Number(cfg.retencionPct) || 0)) / 100;
    const anticipo = Number(cfg.anticipoMonto) || 0;
    const amortDisponible = Math.max(0, anticipo - amortizadoAcum);
    const amortizacionMonto = Math.min(Math.round(totalConItbis * (Number(cfg.amortizacionPct) || 0)) / 100, amortDisponible);
    const total = Math.round((totalConItbis - retencionMonto - amortizacionMonto) * 100) / 100;
    return { rows, subtotalGeneral, itbisMonto, totalConItbis, retencionMonto, amortizacionMonto, amortDisponible, total };
  }, [filas, cfg, amortizadoAcum]);

  const guardarConfig = async () => {
    setGuardando(true);
    try { await db.setConfigCubicaciones(proyecto.id, cfg); await onRecargar?.(); }
    catch (e) { alert('Error: ' + (e.message || e)); }
    setGuardando(false);
  };
  const guardarCubicacion = async () => {
    if (calc.subtotalGeneral <= 0) { alert('Ingresa el m² ejecutado de al menos un área.'); return; }
    setGuardando(true);
    try {
      const areasCubicadas = calc.rows.map(r => ({ areaId: r.areaId, areaNombre: r.areaNombre, m2TotalArea: r.m2TotalArea, m2AcumuladoAnterior: r.m2AcumuladoAnterior, m2EstePeriodo: r.m2EstePeriodo, m2Acumulado: r.m2Acumulado, precioM2: r.precioM2, subtotal: r.subtotal, ...(r.ocNumero ? { ocNumero: r.ocNumero } : {}) }));
      const montos = { subtotalGeneral: calc.subtotalGeneral, retencionPct: Number(cfg.retencionPct) || 0, retencionMonto: calc.retencionMonto,
        amortizacionMonto: calc.amortizacionMonto, itbisPct: ITBIS_PCT, itbisMonto: calc.itbisMonto, total: calc.total };
      if (editando) await db.actualizarCubicacion(editando.id, { fechaCubicacion: fecha, areasCubicadas, ...montos });
      else await db.crearCubicacion({ proyectoId: proyecto.id, fechaCubicacion: fecha, areasCubicadas, ...montos, creadoPorId: usuario?.id, creadoPorNombre: usuario?.nombre });
      setNueva(false); setEditando(null); await recargar();
    } catch (e) { alert('Error: ' + (e.message || e)); }
    setGuardando(false);
  };
  const borrar = async (id) => { if (!confirm('¿Eliminar esta cubicación?')) return; try { await db.eliminarCubicacion(id); await recargar(); } catch (e) { alert('Error: ' + (e.message || e)); } };

  // v8.114.0: PDF de una cubicación guardada (hoja timbrada)
  const htmlCubicacion = (c, conPrint) => {
    const esc = (x) => String(x ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const filasC = (c.areasCubicadas || []).filter(a => (Number(a.m2EstePeriodo) || 0) > 0 && (Number(a.precioM2) || 0) > 0);
    const tc = (Number(c.subtotalGeneral) || 0) + (Number(c.itbisMonto) || 0);
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Cubicación ${c.numero} ${esc(proyecto.referenciaOdoo || '')} ${esc(proyecto.cliente || '')}</title><style>
      @page { size: letter; margin: 14mm; } body { font-family: Arial, sans-serif; color: #111; font-size: 12px; } ${conPrint ? '' : 'body { margin: 0; padding: 40px 44px; background: #fff; }'} ${MEMBRETE_CSS}
      h2 { color: #D71920; margin: 0 0 4px; } table { border-collapse: collapse; width: 100%; margin-top: 10px; }
      th, td { border: 1px solid #ccc; padding: 5px 6px; } th { background: #f3f3f3; text-align: left; } td.n { text-align: right; font-variant-numeric: tabular-nums; }
      .tot td { font-weight: bold; } .firmas { display: flex; gap: 40px; margin-top: 60px; } .firmas div { flex: 1; border-top: 1px solid #333; padding-top: 6px; text-align: center; }
    </style></head><body>${membreteHTML(proyecto.company || proyecto.empresaEjecutora)}
      <h2>Cubicación No. ${c.numero}</h2>
      <div><b>Cliente:</b> ${esc(proyecto.cliente || '')} · <b>Cotización:</b> ${esc(proyecto.referenciaOdoo || '')}</div>
      <div><b>Proyecto:</b> ${esc(proyecto.nombre || '')}</div><div><b>Fecha:</b> ${esc(c.fechaCubicacion)}</div>
      <table><tr><th>Partida</th><th style="text-align:right">m² contrato</th><th style="text-align:right">Acum. anterior</th><th style="text-align:right">Este período</th><th style="text-align:right">Acumulado</th><th style="text-align:right">RD$/m²</th><th style="text-align:right">Monto</th></tr>
      ${filasC.map(a => `<tr><td>${esc(nombreFila(a))}</td><td class="n">${formatNum(a.m2TotalArea)}</td><td class="n">${formatNum(a.m2AcumuladoAnterior)}</td><td class="n">${formatNum(a.m2EstePeriodo)}</td><td class="n">${formatNum(a.m2Acumulado)}</td><td class="n">${formatRD(a.precioM2)}</td><td class="n">${formatRD(a.subtotal)}</td></tr>`).join('')}
      <tr class="tot"><td colspan="6" style="text-align:right">Subtotal</td><td class="n">${formatRD(c.subtotalGeneral)}</td></tr>
      <tr><td colspan="6" style="text-align:right">ITBIS (${c.itbisPct || 18}%)</td><td class="n">${formatRD(c.itbisMonto)}</td></tr>
      <tr class="tot"><td colspan="6" style="text-align:right">Total con ITBIS</td><td class="n">${formatRD(tc)}</td></tr>
      ${Number(c.retencionMonto) ? `<tr><td colspan="6" style="text-align:right">Retención (${c.retencionPct || 0}%)</td><td class="n">– ${formatRD(c.retencionMonto)}</td></tr>` : ''}
      ${Number(c.amortizacionMonto) ? `<tr><td colspan="6" style="text-align:right">Amortización del anticipo</td><td class="n">– ${formatRD(c.amortizacionMonto)}</td></tr>` : ''}
      <tr class="tot"><td colspan="6" style="text-align:right">Neto a pagar</td><td class="n">${formatRD(c.total)}</td></tr></table>
      ${(() => { const fac = (odoo?.facturas || []).find(f => String(f.id) === String(c.facturaOdooId)); const pf = fac ? pagosDeFactura(fac.id) : [];
        const ps = [...(c.pagosOdoo || []), ...pf.filter(p => !(c.pagosOdoo || []).some(d => d.id === p.id))];
        const facTxt = fac ? `<b>Factura:</b> ${esc(fac.numero)}${fac.ncf ? ' · NCF ' + esc(fac.ncf) : ''} · ${esc(fac.fecha)}<br>` : '';
        return (fac || ps.length) ? `<div style="margin-top:10px">${facTxt}${ps.length ? '<b>Pagos recibidos:</b> ' + ps.map(p => formatRD(p.monto) + ' el ' + esc(p.fecha)).join(', ') : ''}</div>` : ''; })()}
      <div class="firmas"><div>Por ${proyecto.empresaEjecutora === 'prouco' ? 'Prouco Group Dominicana, SRL' : 'LH Super Techos, SRL'}</div><div>Aprobado por el cliente<br>Nombre, firma y fecha</div></div>
      ${conPrint ? '<script>window.onload = function(){ setTimeout(function(){ window.print(); }, 300); }<\\/script>' : ''}</body></html>`;
  };
  const imprimirCubicacion = (c) => {
    const w = window.open('', '_blank');
    if (!w) { alert('El navegador bloqueó la ventana. Permite ventanas emergentes para imprimir.'); return; }
    w.document.write(htmlCubicacion(c, true));
    w.document.close();
  };
  // v8.116.0: descargar el PDF directo, sin pasar por imprimir
  const [descargando, setDescargando] = useState(null);
  const descargarCubicacion = async (c) => {
    setDescargando(c.id);
    try {
      const nombre = `Cubicacion ${c.numero} ${proyecto.referenciaOdoo || ''} ${proyecto.cliente || ''}`.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim() + '.pdf';
      await descargarPdfDesdeHtml(htmlCubicacion(c, false), nombre);
    } catch (e) { alert('No se pudo generar el PDF: ' + (e?.message || e)); }
    setDescargando(null);
  };

  // v8.115.1: si ya hay cubicaciones se muestran aunque la casilla esté apagada (Agroindustrial
  // se marcó sin «Guardar configuración» y al reabrir desapareció todo)
  const activo = cfg.facturacionPorCubicaciones || cubs.length > 0;
  const toggleActivo = async (v) => {
    const nuevo = { ...cfg, facturacionPorCubicaciones: v };
    setCfg(nuevo);
    try { await db.setConfigCubicaciones(proyecto.id, nuevo); await onRecargar?.(); } // se guarda solo
    catch (e) { alert('Error: ' + (e.message || e)); }
  };
  // v8.115.1: m² que se cobran (sin lavado/juntas con precio 0); OC aparte
  const filasCobro = useMemo(() => filasBase().filter(f => Number(f.precioM2) > 0), [areas, cubs, ocs, data?.reportes, precioBase]); // eslint-disable-line
  const m2Cobrables = filasCobro.reduce((a, f) => a + (Number(f.m2TotalArea) || 0), 0);
  const anticipo = Number(cfg.anticipoMonto) || 0;

  return (
    <div className="fixed inset-0 bg-black/85 z-[70] overflow-y-auto" onClick={onCerrar}>
      <div className="min-h-full p-2 sm:p-4">
        <div className="bg-zinc-950 border-2 border-red-600 rounded-card max-w-3xl mx-auto" onClick={e => e.stopPropagation()}>
          <div className="sticky top-0 bg-zinc-950 border-b-2 border-red-600 px-4 py-3 flex items-center justify-between z-10">
            <div className="min-w-0">
              <div className="font-black text-sm flex items-center gap-2"><Calculator className="w-4 h-4 text-red-500" /> Cubicaciones mensuales</div>
              <div className="text-[11px] text-zinc-500 truncate">{proyecto.cliente} · {formatNum(m2Cobrables)} m² a cobrar · contrato {formatRD(valorContrato)}</div>
            </div>
            <button onClick={onCerrar} className="text-zinc-500 hover:text-white"><X className="w-4 h-4" /></button>
          </div>

          <div className="p-4 space-y-4">
            {/* Configuración */}
            <div className="bg-zinc-900 border border-zinc-800 rounded-card p-3 space-y-2">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" disabled={!esAdmin} checked={!!cfg.facturacionPorCubicaciones} onChange={e => toggleActivo(e.target.checked)} className="w-4 h-4 accent-red-600" />
                <span className="text-sm font-bold">Facturación por cubicaciones mensuales</span>
              </label>
              {activo && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <Campo label="Retención %"><input type="number" disabled={!esAdmin} value={cfg.retencionPct ?? ''} onChange={e => setCfg(c => ({ ...c, retencionPct: e.target.value }))} className="w-full bg-zinc-950 border border-zinc-800 rounded-card px-2 py-1.5 text-white text-xs outline-none focus:border-red-600 disabled:opacity-50" /></Campo>
                  <Campo label="Anticipo RD$"><input type="number" disabled={!esAdmin} value={cfg.anticipoMonto ?? ''} onChange={e => setCfg(c => ({ ...c, anticipoMonto: e.target.value }))} className="w-full bg-zinc-950 border border-zinc-800 rounded-card px-2 py-1.5 text-white text-xs outline-none focus:border-red-600 disabled:opacity-50" /></Campo>
                  <Campo label="Amortización %"><input type="number" disabled={!esAdmin} value={cfg.amortizacionPct ?? ''} onChange={e => setCfg(c => ({ ...c, amortizacionPct: e.target.value }))} className="w-full bg-zinc-950 border border-zinc-800 rounded-card px-2 py-1.5 text-white text-xs outline-none focus:border-red-600 disabled:opacity-50" /></Campo>
                  <Campo label="Próxima fecha"><input type="date" disabled={!esAdmin} value={cfg.proximaCubicacionFecha || ''} onChange={e => setCfg(c => ({ ...c, proximaCubicacionFecha: e.target.value }))} className="w-full bg-zinc-950 border border-zinc-800 rounded-card px-2 py-1.5 text-white text-xs outline-none focus:border-red-600 disabled:opacity-50" /></Campo>
                </div>
              )}
              {esAdmin && <button onClick={guardarConfig} disabled={guardando} className="bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[10px] font-bold uppercase px-3 py-1.5 rounded-card flex items-center gap-1"><Save className="w-3 h-3" /> Guardar configuración</button>}
              {activo && anticipo > 0 && (
                <div className="text-[10px] text-zinc-500">Anticipo {formatRD(anticipo)} · amortizado {formatRD(amortizadoAcum)} · por amortizar <b className="text-amber-300">{formatRD(Math.max(0, anticipo - amortizadoAcum))}</b></div>
              )}
            </div>

            {activo && (
              <>
                {/* Resumen */}
                <div className="grid grid-cols-3 gap-2 text-center">
                  <Kpi label="Cubicaciones" value={cubs.length} />
                  <Kpi label="Facturado (subtotal)" value={formatRD(facturadoAcum)} />
                  <Kpi label="Retención acumulada" value={formatRD(retencionAcum)} />
                </div>
                {/* Control de cortes: lo ya cubicado no se vuelve a cobrar */}
                {(() => {
                  const ejec = filasCobro.reduce((a, f) => a + (Number(f.m2EjecutadoObra) || 0), 0);
                  const cubic = filasCobro.reduce((a, f) => a + (Number(f.m2AcumuladoAnterior) || 0), 0);
                  const pend = filasCobro.reduce((a, f) => a + Math.max(0, (Number(f.m2EjecutadoObra) || 0) - (Number(f.m2AcumuladoAnterior) || 0)), 0);
                  return (
                    <div className="bg-zinc-900 border border-zinc-800 rounded-card p-2.5 text-[11px] flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-zinc-400">Terminado (sistema completo, lo que se cobra) <b className="text-green-400">{formatNum(ejec)} m²</b> · Ya cubicado (cortes) <b className="text-zinc-200">{formatNum(cubic)} m²</b></span>
                      <span className="text-amber-300 font-bold">Pendiente por cubicar: {formatNum(pend)} m²</span>
                    </div>
                  );
                })()}

                {/* Nueva cubicación */}
                {!nueva ? (
                  esAdmin && <button onClick={iniciarNueva} className="w-full bg-red-600 hover:bg-red-700 text-white text-xs font-black uppercase py-2.5 rounded-card flex items-center justify-center gap-1"><Plus className="w-3 h-3" /> Nueva cubicación (#{cubs.length + 1})</button>
                ) : (
                  <div className="bg-zinc-900 border border-zinc-800 rounded-card p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="text-[10px] uppercase tracking-widest text-red-400 font-bold">{editando ? `Modificando cubicación #${editando.numero}` : `Cubicación #${cubs.length + 1}`}</div>
                      <input type="date" value={fecha} onChange={e => setFecha(e.target.value)} className="bg-zinc-950 border border-zinc-800 rounded-card px-2 py-1 text-xs text-white" />
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-[11px]">
                        <thead><tr className="text-zinc-500 uppercase text-[9px] tracking-wider text-left">
                          <th className="py-1 pr-2">Área</th><th className="py-1 px-1 text-right">m² total</th><th className="py-1 px-1 text-right">ya cubic.</th><th className="py-1 px-1 text-right">ejec. obra</th><th className="py-1 px-1 text-right">m² período</th><th className="py-1 px-1 text-right">RD$/m²</th><th className="py-1 px-1 text-right">% avance</th><th className="py-1 pl-1 text-right">Subtotal</th>
                        </tr></thead>
                        <tbody>
                          {calc.rows.map((r, i) => {
                            const rest = r.m2TotalArea - r.m2AcumuladoAnterior;
                            return (
                              <tr key={r.areaId} className="border-t border-zinc-800/60">
                                <td className={`py-1 pr-2 font-bold max-w-[240px] ${r.ocNumero ? 'text-amber-300' : ''}`} title={r.areaNombre}>{r.areaNombre}{r.noFacturable && <div className="text-[9px] text-zinc-500 font-normal">no se cobra (precio 0)</div>}</td>
                                <td className="py-1 px-1 text-right tabular-nums text-zinc-400">{formatNum(r.m2TotalArea)}</td>
                                <td className="py-1 px-1 text-right tabular-nums text-zinc-500">{formatNum(r.m2AcumuladoAnterior)}</td>
                                <td className="py-1 px-1 text-right tabular-nums text-green-400" title="m² ejecutado según el avance de la obra">{formatNum(r.m2EjecutadoObra || 0)}</td>
                                <td className="py-1 px-1 text-right"><input type="number" value={filas[i]?.m2EstePeriodo} onChange={e => setFila(i, 'm2EstePeriodo', e.target.value)} placeholder={`máx ${formatNum(rest)}`} className="w-20 bg-zinc-950 border border-zinc-800 rounded px-1 py-0.5 text-right text-white" /></td>
                                <td className="py-1 px-1 text-right"><input type="number" value={filas[i]?.precioM2} onChange={e => setFila(i, 'precioM2', e.target.value)} className="w-20 bg-zinc-950 border border-zinc-800 rounded px-1 py-0.5 text-right text-white" /></td>
                                <td className="py-1 px-1 text-right tabular-nums text-blue-300">{r.pctAcum.toFixed(1)}%</td>
                                <td className="py-1 pl-1 text-right tabular-nums font-bold">{formatRD(r.subtotal)}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                    {/* Totales */}
                    <div className="bg-zinc-950 border border-zinc-800 rounded-card p-2 text-xs space-y-0.5">
                      <Row k="Subtotal del período" v={formatRD(calc.subtotalGeneral)} />
                      <Row k="ITBIS (18%)" v={'+ ' + formatRD(calc.itbisMonto)} />
                      <div className="border-t border-zinc-800/60 my-0.5" /><Row k="Total con ITBIS" v={formatRD(calc.totalConItbis)} cls="font-bold" />
                      <Row k={`Retención (${cfg.retencionPct || 0}%)`} v={'– ' + formatRD(calc.retencionMonto)} cls="text-amber-300" />
                      <Row k={`Amortización anticipo (${cfg.amortizacionPct || 0}%)`} v={'– ' + formatRD(calc.amortizacionMonto)} cls="text-blue-300" />
                      <div className="border-t border-zinc-800 mt-1 pt-1"><Row k="NETO A PAGAR" v={formatRD(calc.total)} cls="text-green-300 font-black" /></div>
                    </div>
                    <div className="flex gap-2">
                      <button onClick={cancelarForm} className="px-3 bg-zinc-800 text-zinc-400 text-[10px] font-bold uppercase py-2 rounded-card">Cancelar</button>
                      <button onClick={guardarCubicacion} disabled={guardando} className="flex-1 bg-red-600 hover:bg-red-700 disabled:bg-zinc-800 text-white text-[10px] font-black uppercase py-2 rounded-card flex items-center justify-center gap-1">{guardando ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />} {editando ? 'Guardar cambios' : 'Guardar cubicación'}</button>
                    </div>
                  </div>
                )}

                {/* v8.115.0: cobros de Odoo */}
                <div className="bg-zinc-900 border border-zinc-800 rounded-card p-2.5 text-xs">
                  <div className="text-[10px] uppercase tracking-widest text-zinc-500 font-bold mb-1.5">Pagos recibidos (Odoo){refsOdoo.length ? ` · ${refsOdoo.join(', ')}` : ''}</div>
                  {!odoo ? <div className="text-zinc-500 flex items-center gap-1"><Loader2 className="w-3 h-3 animate-spin" /> Consultando Odoo…</div>
                    : odoo.error ? <div className="text-amber-400">No se pudo leer Odoo: {odoo.error}</div>
                    : odoo.pagos.length === 0 ? <div className="text-zinc-600">Sin pagos en Odoo que nombren esta cotización.{(odoo.sueltos || []).length ? ` Hay ${odoo.sueltos.length} cobro(s) del cliente sin referencia que se pueden amarrar a una cubicación.` : ''}</div>
                    : <>
                      {odoo.pagos.map(p => {
                        const facs = (odoo.facturas || []).filter(f => (p.facturaIds || []).includes(f.id)).map(f => f.numero);
                        return (
                          <div key={p.id} className="flex items-center justify-between gap-2 py-0.5 border-t border-zinc-800/60 first:border-0">
                            <span className="text-zinc-300"><b className="tabular-nums">{p.fecha}</b> · {p.numero}{facs.length ? <span className="text-zinc-500"> → {facs.join(', ')}</span> : <span className="text-blue-300"> · anticipo sin factura</span>}{p.ref ? <span className="text-zinc-600"> · {p.ref}</span> : ''}</span>
                            <span className="font-bold text-green-300 tabular-nums whitespace-nowrap">{p.moneda && p.moneda !== 'DOP' ? p.moneda + ' ' : ''}{formatRD(p.monto)}</span>
                          </div>
                        );
                      })}
                      {(odoo.sueltos || []).length > 0 && <div className="text-[10px] text-zinc-500 pt-1">+ {odoo.sueltos.length} cobro(s) del cliente sin factura ni cotización en la referencia: se pueden amarrar a una cubicación.</div>}
                      <div className="flex justify-between pt-1 mt-1 border-t border-zinc-700 font-black"><span>Total cobrado (de esta cotización)</span><span className="text-green-300 tabular-nums">{formatRD(odoo.pagos.reduce((a, p) => a + p.monto, 0))}</span></div>
                    </>}
                </div>

                {/* Histórico */}
                <div>
                  <div className="text-[10px] uppercase tracking-widest text-zinc-500 font-bold mb-2">Histórico ({cubs.length})</div>
                  {loading ? <div className="text-center py-4"><Loader2 className="w-4 h-4 animate-spin text-zinc-500 mx-auto" /></div>
                    : cubs.length === 0 ? <div className="text-xs text-zinc-600">Aún no hay cubicaciones.</div>
                      : <div className="space-y-1.5">{cubs.map(c => {
                        const ab = abiertaId === c.id;
                        return (
                        <div key={c.id} className="bg-zinc-900 border border-zinc-800 rounded-card p-2.5 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <button onClick={() => setAbiertaId(ab ? null : c.id)} className="font-bold flex items-center gap-1 text-left">{ab ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}#{c.numero} · {c.fechaCubicacion}{c.facturaOdooNumero ? <span className="text-[10px] text-zinc-500 ml-2">Fact. {c.facturaOdooNumero}</span> : ''}</button>
                            <div className="flex items-center gap-2"><span className="font-black text-green-300">{formatRD(c.total)}</span>
                              {esAdmin && <button onClick={() => editarCubicacion(c)} title="Modificar" className="text-zinc-500 hover:text-white text-[10px] font-bold uppercase">Modificar</button>}
                              <button onClick={() => descargarCubicacion(c)} disabled={descargando === c.id} title="Descargar PDF" className="text-zinc-400 hover:text-white text-[10px] font-bold uppercase flex items-center gap-1">{descargando === c.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />} PDF</button>
                              <button onClick={() => imprimirCubicacion(c)} title="Imprimir" className="text-zinc-500 hover:text-white"><Printer className="w-3.5 h-3.5" /></button>
                              {esAdmin && <button onClick={() => borrar(c.id)} className="text-zinc-500 hover:text-red-400"><Trash2 className="w-3.5 h-3.5" /></button>}</div>
                          </div>
                          <div className="text-[10px] text-zinc-500 mt-0.5">Subtotal {formatRD(c.subtotalGeneral)} · ITBIS {formatRD(c.itbisMonto)} · retención {formatRD(c.retencionMonto)} · amortización {formatRD(c.amortizacionMonto)} · {(c.areasCubicadas || []).reduce((a, x) => a + (Number(x.m2EstePeriodo) || 0), 0).toFixed(2)} m²</div>
                          {(() => {
                            const fac = (odoo?.facturas || []).find(f => String(f.id) === String(c.facturaOdooId)) || (odoo?.facturas || []).find(f => f.numero === c.facturaOdooNumero);
                            const pagosFac = fac ? pagosDeFactura(fac.id) : [];
                            const directos = c.pagosOdoo || [];
                            const todos = [...directos, ...pagosFac.filter(p => !directos.some(d => d.id === p.id))];
                            const cobrado = todos.reduce((a, p) => a + (Number(p.monto) || 0), 0);
                            const libres = odoo && !odoo.error ? [...(odoo.pagos || []), ...(odoo.sueltos || [])].filter(p => !pagosAmarrados.has(p.id) && !pagosFac.some(x => x.id === p.id)) : [];
                            return (
                              <div className="mt-1 space-y-0.5 text-[10px]">
                                {todos.map(p => (
                                  <div key={p.id} className="flex items-center gap-1.5 text-green-400 font-bold">
                                    ✓ Pagado {formatRD(p.monto)} el {p.fecha} <span className="text-zinc-500 font-normal">{p.numero}{p.ref ? ` · ${p.ref}` : ''}</span>
                                    {esAdmin && directos.some(d => d.id === p.id) && <button onClick={() => quitarPago(c, p.id)} className="text-zinc-600 hover:text-red-400"><X className="w-3 h-3" /></button>}
                                  </div>
                                ))}
                                {todos.length > 0 && cobrado < Number(c.total) - 1 && <div className="text-amber-400 font-bold">Falta por cobrar {formatRD(Number(c.total) - cobrado)}</div>}
                                {todos.length === 0 && <div className="text-amber-400 font-bold">Sin pago amarrado</div>}
                                {esAdmin && odoo && !odoo.error && (
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <select value="" onChange={e => e.target.value && amarrarPago(c, e.target.value)} className="bg-zinc-950 border border-zinc-800 rounded px-1 py-0.5 text-zinc-300 max-w-[260px]">
                                      <option value="">+ Amarrar pago de Odoo…</option>
                                      {libres.map(p => <option key={p.id} value={p.id}>{p.fecha} · {formatRD(p.monto)} · {p.numero}{p.suelto ? ' (cliente, sin ref.)' : ''}{p.ref ? ' · ' + String(p.ref).slice(0, 40) : ''}</option>)}
                                    </select>
                                    <select value={fac?.id || ''} onChange={e => amarrarFactura(c, e.target.value)} className="bg-zinc-950 border border-zinc-800 rounded px-1 py-0.5 text-zinc-400">
                                      <option value="">Factura: no se facturó</option>
                                      {(odoo.facturas || []).filter(f => !f.notaCredito).map(f => <option key={f.id} value={f.id}>{f.numero} · {f.fecha} · {formatRD(f.total)}</option>)}
                                    </select>
                                  </div>
                                )}
                              </div>
                            );
                          })()}
                          {ab && (
                            <div className="overflow-x-auto mt-2">
                              <table className="w-full text-[11px]">
                                <thead><tr className="text-zinc-500 uppercase text-[9px] tracking-wider text-left"><th className="py-1 pr-2">Partida</th><th className="py-1 px-1 text-right">m² total</th><th className="py-1 px-1 text-right">ant.</th><th className="py-1 px-1 text-right">período</th><th className="py-1 px-1 text-right">acum.</th><th className="py-1 px-1 text-right">RD$/m²</th><th className="py-1 pl-1 text-right">Monto</th></tr></thead>
                                <tbody>{(c.areasCubicadas || []).map((a, i) => (
                                  <tr key={i} className="border-t border-zinc-800/60">
                                    <td className={`py-1 pr-2 font-bold ${a.ocNumero ? 'text-amber-300' : ''}`}>{nombreFila(a)}</td>
                                    <td className="py-1 px-1 text-right tabular-nums text-zinc-400">{formatNum(a.m2TotalArea)}</td>
                                    <td className="py-1 px-1 text-right tabular-nums text-zinc-500">{formatNum(a.m2AcumuladoAnterior)}</td>
                                    <td className="py-1 px-1 text-right tabular-nums">{formatNum(a.m2EstePeriodo)}</td>
                                    <td className="py-1 px-1 text-right tabular-nums">{formatNum(a.m2Acumulado)}</td>
                                    <td className="py-1 px-1 text-right tabular-nums">{formatRD(a.precioM2)}</td>
                                    <td className="py-1 pl-1 text-right tabular-nums font-bold">{formatRD(a.subtotal)}</td>
                                  </tr>))}</tbody>
                              </table>
                            </div>
                          )}
                        </div>
                        );
                      })}</div>}
                </div>
              </>
            )}
          </div>
        </div>
      </div>    </div>
  );
}

function Campo({ label, children }) { return <div><div className="text-[9px] uppercase tracking-wider text-zinc-500 font-bold mb-1">{label}</div>{children}</div>; }
function Kpi({ label, value }) { return <div className="bg-zinc-900 border border-zinc-800 rounded-card p-2"><div className="text-sm font-black">{value}</div><div className="text-[9px] uppercase tracking-wider text-zinc-500 font-bold">{label}</div></div>; }
function Row({ k, v, cls = '' }) { return <div className="flex items-center justify-between"><span className="text-zinc-400">{k}</span><span className={`tabular-nums ${cls}`}>{v}</span></div>; }
