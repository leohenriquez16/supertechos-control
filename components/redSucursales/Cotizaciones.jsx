'use client';
// Vista "Cotizaciones" del portal Programa Nacional de Pintura (Banreservas):
//  1) arma un paquete de oficinas levantadas y descarga la solicitud de cotización en Excel, con el correo listo para Outlook;
//  2) recibe los Excel devueltos por los proveedores y los lee en el navegador (manifiesto oculto "_portal");
//  3) arma el cuadro comparativo (menor precio por partida, totales, plazo, garantía) y lo exporta con fórmulas visibles.
// Nada sale de la computadora del usuario: no hay servidor, ni envío automático, ni historial; el cuadro se exporta.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BR, f2, datosCotizacion, hoyISO, fechaLarga } from '../../lib/redSucursales/comun';

const CONDICIONES = 'Precios en pesos dominicanos (RD$) sin ITBIS, por partida y según las cantidades del levantamiento publicado en el portal. Incluir materiales, mano de obra, equipos, andamios, protección de mobiliario y limpieza final. Indicar validez de la oferta, tiempo de ejecución y garantía ofrecida. La visita a cada oficina se coordina con el contacto indicado.';
const CLAVE_LS = 'rs-cotizaciones-solicitud';
const card = { background: '#fff', border: '1px solid ' + BR.borde };
const input = 'bg-white text-[13px] px-3 py-2 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-[#00AEF0] w-full';
const inputSt = { border: '1.5px solid ' + BR.borde, color: BR.texto };
const btn = (primario, deshabilitado) => ({ className: 'inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-[12.5px] font-bold disabled:opacity-50', style: primario ? { background: BR.naranja, color: '#fff' } : { background: '#fff', color: BR.azul, border: '1.5px solid ' + BR.azul }, disabled: !!deshabilitado });
const Paso = ({ n, titulo, children, aside }) => (
  <section className="rounded-xl p-4 mb-4" style={card}>
    <div className="flex items-start justify-between gap-3 flex-wrap mb-3">
      <div className="flex items-center gap-2.5"><span className="w-7 h-7 rounded-full flex items-center justify-center font-black text-white text-[13px] flex-none" style={{ background: BR.naranja }}>{n}</span><div className="font-black text-[15px]" style={{ color: BR.azul }}>{titulo}</div></div>
      {aside}
    </div>
    {children}
  </section>
);
const Chip = ({ color = BR.gris, bg = '#F1F3F6', border = BR.borde, children }) => <span className="inline-block text-[10.5px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap" style={{ color, background: bg, border: '1px solid ' + border }}>{children}</span>;
const Etq = ({ children }) => <div className="text-[9.5px] uppercase tracking-wider font-semibold mb-1" style={{ color: BR.gris }}>{children}</div>;
const bc = { borderColor: '#EDF1F5' };

export default function Cotizaciones({ oficinas }) {
  const [sel, setSel] = useState(() => new Set(oficinas.length <= 3 ? oficinas.map(b => b.id) : []));
  const [sol, setSol] = useState({ fechaLimite: '', contacto: '', correo: '', telefono: '', condiciones: CONDICIONES, destinatarios: '' });
  const [cargado, setCargado] = useState(false);
  // Los datos de la solicitud se recuerdan en este navegador (conveniencia, no es un registro).
  useEffect(() => { try { const j = JSON.parse(localStorage.getItem(CLAVE_LS) || 'null'); if (j && typeof j === 'object') setSol(s => ({ ...s, ...j })); } catch { /* sin datos guardados */ } setCargado(true); }, []);
  useEffect(() => { if (!cargado) return; try { localStorage.setItem(CLAVE_LS, JSON.stringify(sol)); } catch { /* sin almacenamiento */ } }, [sol, cargado]);
  const [estadoDescarga, setEstadoDescarga] = useState('');
  const [cotizaciones, setCotizaciones] = useState([]); const [errores, setErrores] = useState([]); const [leyendo, setLeyendo] = useState(false); const [arrastre, setArrastre] = useState(false);
  const [cmp, setCmp] = useState(null); const [estadoExport, setEstadoExport] = useState(''); const fileRef = useRef(null);
  const elegidas = useMemo(() => oficinas.filter(b => sel.has(b.id)), [oficinas, sel]);
  const m2 = elegidas.reduce((t, b) => t + (b.m2 || 0), 0), nPart = elegidas.reduce((t, b) => t + (b.n || 0), 0);
  const toggle = id => setSel(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const campo = k => e => setSol(s => ({ ...s, [k]: e.target.value }));
  const paquete = () => ({ emitido: hoyISO(), fechaLimite: sol.fechaLimite, contacto: sol.contacto, correo: sol.correo, telefono: sol.telefono, condiciones: sol.condiciones, oficinas: elegidas.map(datosCotizacion) });
  const descargar = async () => {
    if (!elegidas.length) return; setEstadoDescarga('Generando…');
    try { const { descargarPaquete } = await import('../../lib/redSucursales/cotizacionXlsx'); await descargarPaquete(paquete()); setEstadoDescarga(''); }
    catch { setEstadoDescarga('No se pudo generar el archivo'); }
  };
  // Correo de solicitud: se abre en el programa de correo del usuario con asunto y texto; el Excel se adjunta a mano.
  const destinatarios = sol.destinatarios.split(/[;,\s]+/).map(s => s.trim()).filter(Boolean);
  const redactarCorreo = () => {
    const lista = elegidas.map(b => `- ${b.codigo} · ${b.nombre}${b.municipio ? ' (Zona ' + b.municipio + ')' : ''} · ${f2(b.m2)} m² · ${b.n} partidas`).join('\n');
    const asunto = `Solicitud de cotización – Trabajos de pintura – ${elegidas.length === 1 ? 'Oficina ' + elegidas[0].codigo + ' ' + elegidas[0].nombre : elegidas.length + ' oficinas'} – Banreservas`;
    const cuerpo = ['Estimados señores:', '', `Les invitamos a cotizar los trabajos de pintura de ${elegidas.length === 1 ? 'la siguiente oficina' : 'las siguientes oficinas'} del Programa Nacional de Pintura de Banreservas:`, lista, '',
      'Adjunto el formato de cotización en Excel. Favor completar únicamente las celdas de fondo claro (sus datos, el precio unitario de cada partida, observaciones y notas) y devolver el mismo archivo Excel. Las partidas, cantidades y tipos de pintura son fijos e iguales para todos los oferentes.', '',
      sol.fechaLimite ? `Fecha límite de entrega: ${fechaLarga(sol.fechaLimite)}.` : '', [sol.contacto, sol.correo, sol.telefono].filter(Boolean).length ? `Contacto: ${[sol.contacto, sol.correo, sol.telefono].filter(Boolean).join(' · ')}` : '', '',
      sol.condiciones ? 'Condiciones:\n' + sol.condiciones : '', '', 'Atentamente,', sol.contacto || 'Gerencia de Mantenimiento', 'Banreservas'].join('\n').replace(/\n{3,}/g, '\n\n');
    window.location.href = `mailto:${destinatarios.join(',')}?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(cuerpo)}`;
  };
  const leerArchivos = async files => {
    const lista = [...files].filter(f => /\.xlsx$/i.test(f.name));
    if (!lista.length) { setErrores([{ archivo: '', texto: 'Solo se aceptan los archivos Excel (.xlsx) devueltos por los proveedores.' }]); return; }
    setLeyendo(true); const nuevas = [], errs = [];
    try {
      const { leerCotizacionXlsx } = await import('../../lib/redSucursales/cotizacionLeer');
      for (const f of lista) { try { const q = await leerCotizacionXlsx(await f.arrayBuffer()); q.archivo = f.name; nuevas.push(q); } catch (e) { errs.push({ archivo: f.name, texto: e.message || 'No se pudo leer el archivo' }); } }
    } catch { errs.push({ archivo: '', texto: 'No se pudo cargar el lector de archivos.' }); }
    setCotizaciones(c => [...c.filter(x => !nuevas.some(n => n.archivo === x.archivo)), ...nuevas]); // el mismo archivo subido de nuevo reemplaza al anterior
    setErrores(errs); setLeyendo(false); if (fileRef.current) fileRef.current.value = '';
  };
  const quitar = archivo => setCotizaciones(c => c.filter(x => x.archivo !== archivo));
  useEffect(() => { let vivo = true; if (!cotizaciones.length) { setCmp(null); return undefined; } import('../../lib/redSucursales/comparativo').then(m => { if (vivo) setCmp(m.armarComparativo(cotizaciones)); }); return () => { vivo = false; }; }, [cotizaciones]);
  const exportar = async () => { if (!cmp) return; setEstadoExport('Generando…'); try { const { descargarComparativo } = await import('../../lib/redSucursales/comparativo'); await descargarComparativo(cmp); setEstadoExport(''); } catch { setEstadoExport('No se pudo generar el archivo'); } };
  const nP = cmp ? cmp.proveedores.length : 0;
  const estiloPrecio = (c, f) => (c.menor ? { background: '#E3F5E9', color: '#1F7A43', fontWeight: 700 } : c.alterada ? { background: '#FDE8E8', color: '#B42318' } : c.precio == null && f.cantidad != null ? { background: '#FFF4CC', color: '#7A4A12' } : {});
  const filasTotales = cmp ? [['Subtotal (RD$)', p => f2(p.subtotal)], ['ITBIS (18 %)', p => f2(p.itbis)], ['TOTAL (RD$)', p => f2(p.total), true], ['Diferencia sobre el menor total', p => (p.pctSobreMenor == null ? (p.completa ? '—' : 'no compite') : (p.pctSobreMenor * 100).toFixed(1) + ' %')], ['Partidas con el menor precio', p => p.menores], ['Partidas sin precio', p => p.sinPrecio], ['Cantidades alteradas', p => p.alteradas], ['Tiempo de ejecución (días)', p => p.ejecucion ?? '—'], ['Garantía ofrecida (años)', p => p.garantia ?? '—'], ['Validez de la oferta (días)', p => p.validez ?? '—'], ['Fecha de cotización', p => p.fecha || '—']] : [];

  return (
    <div>
      <div className="mb-4"><div className="font-black text-[17px]" style={{ color: BR.azul }}>Solicitud de cotización y cuadro comparativo</div><div className="text-[12px]" style={{ color: BR.gris }}>Arme el paquete, envíe el mismo formato a todos los proveedores, suba los archivos que devuelvan y compare. Todo ocurre en esta computadora: ningún archivo se envía a un servidor.</div></div>

      <Paso n={1} titulo="Paquete de oficinas a cotizar" aside={<div className="text-[11.5px] font-semibold" style={{ color: BR.gris }}>{elegidas.length} {elegidas.length === 1 ? 'oficina' : 'oficinas'} · {f2(m2)} m² · {nPart} partidas</div>}>
        {oficinas.length === 0 ? <div className="text-[12.5px]" style={{ color: BR.gris }}>Todavía no hay oficinas con levantamiento para cotizar.</div> : (
          <div className="grid grid-cols-1 lg:grid-cols-[minmax(280px,40%)_1fr] gap-4">
            <div>
              <div className="flex items-center justify-between mb-1.5"><Etq>Oficinas con levantamiento</Etq><div className="flex gap-2 text-[11px] font-bold" style={{ color: BR.azul }}><button onClick={() => setSel(new Set(oficinas.map(b => b.id)))}>Todas</button><button onClick={() => setSel(new Set())}>Ninguna</button></div></div>
              <div className="rounded-lg overflow-y-auto max-h-[320px]" style={{ border: '1px solid ' + BR.borde }}>
                {oficinas.map(b => (
                  <label key={b.id} className="flex items-center gap-2.5 px-3 py-2 border-b last:border-0 cursor-pointer hover:bg-[#F7F9FB]" style={bc}>
                    <input type="checkbox" checked={sel.has(b.id)} onChange={() => toggle(b.id)} className="accent-[#264E72]" />
                    <span className="flex-1 min-w-0"><span className="block font-bold text-[13px] truncate" style={{ color: BR.azul }}>{b.nombre}</span><span className="block text-[11px] truncate" style={{ color: BR.gris }}>Oficina {b.codigo}{b.municipio ? ' · Zona ' + b.municipio : ''} · {b.n} partidas</span></span>
                    <span className="font-mono text-[12.5px] flex-none" style={{ color: BR.texto }}>{f2(b.m2)} <i className="not-italic text-[9px]" style={{ color: BR.gris }}>m²</i></span>
                  </label>))}
              </div>
            </div>
            <div>
              <Etq>Datos de la solicitud (van en el Excel y en el correo)</Etq>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-2">
                <div><label className="text-[11px] font-semibold" style={{ color: BR.gris }}>Fecha límite</label><input type="date" value={sol.fechaLimite} onChange={campo('fechaLimite')} className={input} style={inputSt} /></div>
                <div><label className="text-[11px] font-semibold" style={{ color: BR.gris }}>Contacto</label><input value={sol.contacto} onChange={campo('contacto')} placeholder="Nombre" className={input} style={inputSt} /></div>
                <div><label className="text-[11px] font-semibold" style={{ color: BR.gris }}>Correo</label><input value={sol.correo} onChange={campo('correo')} placeholder="correo@banreservas.com" className={input} style={inputSt} type="email" /></div>
                <div><label className="text-[11px] font-semibold" style={{ color: BR.gris }}>Teléfono</label><input value={sol.telefono} onChange={campo('telefono')} placeholder="809-000-0000" className={input} style={inputSt} /></div>
              </div>
              <label className="text-[11px] font-semibold" style={{ color: BR.gris }}>Condiciones de la solicitud</label>
              <textarea value={sol.condiciones} onChange={campo('condiciones')} rows={3} className={input + ' mb-2'} style={inputSt} />
              <label className="text-[11px] font-semibold" style={{ color: BR.gris }}>Correos de los proveedores (separados por coma; opcional)</label>
              <input value={sol.destinatarios} onChange={campo('destinatarios')} placeholder="ventas@proveedor1.com, cotizaciones@proveedor2.com" className={input + ' mb-3'} style={inputSt} />
              <div className="flex items-center gap-2 flex-wrap">
                <button onClick={descargar} {...btn(true, !elegidas.length || estadoDescarga === 'Generando…')}><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12" /><path d="m7 10 5 5 5-5" /><path d="M5 21h14" /></svg>Descargar solicitud (Excel)</button>
                <button onClick={redactarCorreo} {...btn(false, !elegidas.length)} title="Abre su programa de correo con el asunto y el texto listos; adjunte el Excel descargado">Redactar correo de solicitud</button>
                {estadoDescarga && <span className="text-[11.5px]" style={{ color: estadoDescarga === 'Generando…' ? BR.gris : '#B42318' }}>{estadoDescarga}</span>}
              </div>
              <div className="text-[11px] mt-2" style={{ color: BR.gris }}>El Excel lleva una hoja por oficina con las partidas, cantidades y tipos de pintura bloqueados, una hoja de resumen y los datos de la solicitud. El correo se abre en su programa de correo: adjunte el archivo descargado antes de enviarlo.</div>
            </div>
          </div>)}
      </Paso>

      <Paso n={2} titulo="Cotizaciones recibidas" aside={cotizaciones.length > 0 && <div className="text-[11.5px] font-semibold" style={{ color: BR.gris }}>{cotizaciones.length} {cotizaciones.length === 1 ? 'archivo' : 'archivos'}</div>}>
        <div onDragOver={e => { e.preventDefault(); setArrastre(true); }} onDragLeave={() => setArrastre(false)} onDrop={e => { e.preventDefault(); setArrastre(false); leerArchivos(e.dataTransfer.files); }}
          className="rounded-lg px-4 py-5 text-center mb-3" style={{ border: '1.5px dashed ' + (arrastre ? BR.celeste : BR.borde), background: arrastre ? '#E6F6FD' : '#F7F9FB' }}>
          <div className="text-[13px] font-semibold mb-1" style={{ color: BR.azul }}>Arrastre aquí los Excel devueltos por los proveedores, o</div>
          <input ref={fileRef} type="file" multiple accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={e => leerArchivos(e.target.files)} className="hidden" id="rs-cotizaciones-archivos" />
          <label htmlFor="rs-cotizaciones-archivos" className="inline-block cursor-pointer rounded-lg px-3.5 py-2 text-[12.5px] font-bold text-white" style={{ background: BR.azul }}>{leyendo ? 'Leyendo…' : 'Elegir archivos'}</label>
          <div className="text-[11px] mt-2" style={{ color: BR.gris }}>Un archivo por proveedor, con el mismo formato que descargó en el paso 1. Los archivos se leen en esta computadora.</div>
        </div>
        {errores.map((e, i) => <div key={i} className="rounded-lg px-3 py-2 text-[12.5px] mb-2" style={{ background: '#FDE8E8', border: '1px solid #F5B5B5', color: '#7A1C1C' }}>{e.archivo && <b className="mr-1.5">{e.archivo}:</b>}{e.texto}</div>)}
        {cotizaciones.length > 0 && <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
          {cotizaciones.map(q => { const pv = cmp && cmp.proveedores.find(p => p.archivo === q.archivo); return (
            <div key={q.archivo} className="rounded-lg px-3 py-2.5" style={{ border: '1px solid ' + BR.borde, background: '#fff' }}>
              <div className="flex items-start justify-between gap-2"><div className="min-w-0"><div className="font-bold text-[13.5px] truncate" style={{ color: BR.azul }}>{q.oferente.proveedor || 'Proveedor sin nombre'}</div><div className="text-[11px] truncate" style={{ color: BR.gris }}>{[q.oferente.rnc && 'RNC ' + q.oferente.rnc, q.oferente.fecha, q.oferente.contacto].filter(Boolean).join(' · ') || q.archivo}</div></div><button onClick={() => quitar(q.archivo)} className="text-[11px] font-bold flex-none" style={{ color: '#B42318' }}>Quitar</button></div>
              <div className="flex items-center justify-between gap-2 mt-2 flex-wrap">
                <div className="flex gap-1 flex-wrap">
                  {pv && !pv.mismoPaquete ? <Chip color="#B42318" bg="#FDE8E8" border="#F5B5B5">Otro paquete</Chip> : pv && pv.completa ? <Chip color="#1F7A43" bg="#E3F5E9" border="#B7E1C4">Completa</Chip> : null}
                  {pv && pv.sinPrecio > 0 && <Chip color="#7A4A12" bg="#FFF4CC" border="#F8D7B3">{pv.sinPrecio} sin precio</Chip>}
                  {pv && pv.alteradas > 0 && <Chip color="#B42318" bg="#FDE8E8" border="#F5B5B5">{pv.alteradas} {pv.alteradas === 1 ? 'cantidad alterada' : 'cantidades alteradas'}</Chip>}
                  {q.alertas.filter(a => a.tipo === 'hoja_faltante').map((a, i) => <Chip key={i} color="#B42318" bg="#FDE8E8" border="#F5B5B5">{a.texto}</Chip>)}
                </div>
                {pv && <div className="font-mono text-[13px] font-bold" style={{ color: BR.texto }}>{f2(pv.total)} <i className="not-italic text-[9px]" style={{ color: BR.gris }}>RD$ con ITBIS</i></div>}
              </div>
              <div className="text-[10.5px] mt-1 truncate" style={{ color: BR.gris }} title={q.archivo}>{q.archivo}</div>
            </div>); })}
        </div>}
      </Paso>

      <Paso n={3} titulo="Cuadro comparativo" aside={cmp && <div className="flex items-center gap-2"><button onClick={exportar} {...btn(true, estadoExport === 'Generando…')}><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12" /><path d="m7 10 5 5 5-5" /><path d="M5 21h14" /></svg>Exportar comparativo (Excel)</button>{estadoExport && <span className="text-[11.5px]" style={{ color: estadoExport === 'Generando…' ? BR.gris : '#B42318' }}>{estadoExport}</span>}</div>}>
        {!cmp ? <div className="text-[12.5px]" style={{ color: BR.gris }}>Suba las cotizaciones recibidas para ver el cuadro.</div> : (
          <>
            <div className="flex items-center gap-3 flex-wrap text-[11.5px] mb-3" style={{ color: BR.gris }}>
              <span><b style={{ color: BR.azul }}>{cmp.titulo}</b>{cmp.emitido ? ' · solicitud emitida el ' + fechaLarga(cmp.emitido) : ''} · {cmp.nPartidas} partidas · cantidades del levantamiento</span>
              <span className="inline-flex items-center gap-1"><span className="inline-block w-3 h-3 rounded" style={{ background: '#E3F5E9', border: '1px solid #B7E1C4' }} />menor precio de la partida</span>
              <span className="inline-flex items-center gap-1"><span className="inline-block w-3 h-3 rounded" style={{ background: '#FFF4CC', border: '1px solid #F8D7B3' }} />sin precio</span>
              <span className="inline-flex items-center gap-1"><span className="inline-block w-3 h-3 rounded" style={{ background: '#FDE8E8', border: '1px solid #F5B5B5' }} />cantidad alterada por el proveedor (se usa la del levantamiento)</span>
            </div>
            <div className="overflow-x-auto rounded-lg" style={{ border: '1px solid ' + BR.borde }}>
              <table className="w-full text-[12.5px]" style={{ borderCollapse: 'separate', borderSpacing: 0, minWidth: 560 + nP * 220 }}>
                <thead>
                  <tr style={{ background: BR.azul, color: '#fff' }}>
                    <th rowSpan={2} className="px-2 py-2 text-left text-[10px] uppercase tracking-wider font-bold align-bottom">Partida</th><th rowSpan={2} className="px-2 py-2 text-center text-[10px] uppercase tracking-wider font-bold align-bottom">Ud.</th><th rowSpan={2} className="px-2 py-2 text-right text-[10px] uppercase tracking-wider font-bold align-bottom">Cantidad</th>
                    {cmp.proveedores.map(p => <th key={p.i} colSpan={2} className="px-2 py-1.5 text-center text-[12px] font-bold border-l" style={{ borderColor: 'rgba(255,255,255,.2)' }}><div className="truncate max-w-[220px] mx-auto" title={p.nombre}>{p.nombre}</div><div className="text-[10px] font-semibold" style={{ color: p.posicion === 1 ? '#8CE2A6' : '#BDCAD4' }}>{p.posicion ? `${p.posicion}º lugar` : p.mismoPaquete ? 'incompleta · no compite' : 'otro paquete · no compite'}</div></th>)}
                  </tr>
                  <tr style={{ background: BR.acento, color: '#fff' }}>{cmp.proveedores.flatMap(p => [<th key={p.i + 'p'} className="px-2 py-1 text-right text-[10px] uppercase tracking-wider font-bold border-l" style={{ borderColor: 'rgba(255,255,255,.2)' }}>Precio unit.</th>, <th key={p.i + 't'} className="px-2 py-1 text-right text-[10px] uppercase tracking-wider font-bold">Total</th>])}</tr>
                </thead>
                <tbody>
                  {cmp.oficinas.map(o => (
                    <React.Fragment key={o.codigo}>
                      <tr style={{ background: '#EEF2F6' }}><td colSpan={3 + 2 * nP} className="px-2 py-1.5 font-bold" style={{ color: BR.azul }}>Oficina {o.codigo} · {o.nombre}</td></tr>
                      {o.filas.map(f => (
                        <tr key={f.id} className="hover:bg-[#F7F9FB]">
                          <td className="px-2 py-1 border-b" style={bc}><div style={{ color: BR.texto }}>{f.nombre}</div><div className="text-[10.5px]" style={{ color: BR.gris }}>{f.nivel} · {f.seccion} · {f.tipo}</div></td>
                          <td className="px-2 py-1 border-b text-center" style={bc}>{f.ud}</td>
                          <td className="px-2 py-1 border-b text-right font-mono" style={bc}>{f.cantidad == null ? <span style={{ color: BR.gris }}>por medir</span> : f2(f.cantidad)}</td>
                          {f.celdas.map((c, i) => (
                            <React.Fragment key={i}>
                              <td className="px-2 py-1 border-b border-l text-right font-mono" style={{ ...bc, ...estiloPrecio(c, f) }} title={c.alterada ? 'El proveedor cambió la cantidad en su archivo; el total usa la cantidad del levantamiento' : c.obs || ''}>{c.precio == null ? (f.cantidad == null ? '—' : 'sin precio') : f2(c.precio)}{c.obs ? <span className="ml-1 cursor-help" style={{ color: BR.celeste }} title={c.obs}>✎</span> : null}</td>
                              <td className="px-2 py-1 border-b text-right font-mono" style={{ ...bc, color: BR.gris }}>{c.total == null ? '—' : f2(c.total)}</td>
                            </React.Fragment>))}
                        </tr>))}
                      <tr style={{ background: '#F7F9FB' }}><td colSpan={3} className="px-2 py-1.5 border-b text-right font-bold" style={{ ...bc, color: BR.azul }}>Subtotal oficina {o.codigo}</td>{o.subtotales.map((s, i) => <React.Fragment key={i}><td className="border-b border-l" style={bc} /><td className="px-2 py-1.5 border-b text-right font-mono font-bold" style={{ ...bc, color: BR.azul }}>{f2(s)}</td></React.Fragment>)}</tr>
                    </React.Fragment>))}
                  {filasTotales.map(([l, fn, fuerte]) => (
                    <tr key={l} style={{ background: fuerte ? BR.azul : '#EEF2F6', color: fuerte ? '#fff' : BR.texto }}><td colSpan={3} className="px-2 py-1.5 text-right font-bold">{l}</td>{cmp.proveedores.map(p => <React.Fragment key={p.i}><td className="border-l" style={{ borderColor: fuerte ? 'rgba(255,255,255,.2)' : '#EDF1F5' }} /><td className="px-2 py-1.5 text-right font-mono font-bold">{fn(p)}</td></React.Fragment>)}</tr>))}
                </tbody>
              </table>
            </div>
            {cmp.proveedores.some(p => p.notas) && <div className="mt-3"><Etq>Notas de los oferentes</Etq>{cmp.proveedores.filter(p => p.notas).map(p => <div key={p.i} className="text-[12px] mb-1" style={{ color: BR.texto }}><b style={{ color: BR.azul }}>{p.nombre}:</b> {p.notas}</div>)}</div>}
            <div className="text-[11px] mt-3" style={{ color: BR.gris }}>Los totales se calculan con las cantidades del levantamiento. Una cotización con partidas sin precio o de otro paquete no compite por el menor total. El Excel exportado trae las mismas cifras con fórmulas visibles.</div>
          </>)}
      </Paso>
    </div>
  );
}
