'use client';
// Programa Nacional de Pintura — Oficinas Comerciales Banreservas.
// Portal de ENTREGA AL CLIENTE (uso del banco): toda la información de cada oficina en un solo lugar —
// tablero nacional por zona, mapa + directorio y ficha por oficina (fachada, datos, pintura por nivel y área,
// jardines, vista aérea del techo, documentos). Sin seguimiento de estatus: el banco pidió solo la información.
// 100% offline con la semilla embebida; las fotos agregadas desde el portal van a public/rs-fotos/<código>/extras.json.
// Identidad visual de Banreservas (azul #264E72 · naranja #F89420 · celeste #00AEF0).
import React, { useMemo, useState, useRef, useEffect, createContext, useContext, useCallback } from 'react';
import dynamic from 'next/dynamic';
import { SUCURSALES, PAINT, TOTAL_M2 } from '../../lib/redSucursales/seed';
import { datosCotizacion, hoyISO } from '../../lib/redSucursales/comun';

const BR = { azul: '#264E72', naranja: '#F89420', celeste: '#00AEF0', acento: '#34589C', gris: '#63666A', borde: '#D5DDE5', fondo: '#F1F3F6', texto: '#212529' };
const FONT = 'Metropolis, Montserrat, "Segoe UI", Helvetica, Arial, sans-serif';
// Vista "Cotizaciones": paquete de licitación, recepción de los Excel devueltos y cuadro comparativo (todo en el navegador).
const Cotizaciones = dynamic(() => import('../../components/redSucursales/Cotizaciones'), { ssr: false, loading: () => <div className="text-sm p-4" style={{ color: '#63666A' }}>Cargando…</div> });
const Mapa = dynamic(() => import('../../components/redSucursales/MapaRDOffline'), {
  ssr: false, loading: () => <div className="w-full h-full flex items-center justify-center text-sm" style={{ background: '#F7F9FB', color: BR.gris }}>Cargando mapa…</div>,
});
const f2 = v => Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const f0 = v => Number(v || 0).toLocaleString('en-US', { maximumFractionDigits: 0 });
// Búsqueda sin tildes ni mayúsculas: "caceres" encuentra "Cáceres" (y al revés).
const sinTildes = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
// Qué información hay de cada oficina (no es un estatus de obra: el banco solo quiere la información disponible).
const ESTADO = {
  levantada: { label: 'Levantada', color: '#00AEF0', orden: 0, desc: 'Medidas y fotos disponibles' },
  en_proceso: { label: 'Fotos disponibles', color: '#F89420', orden: 1, desc: 'Fotos por área; medidas en proceso' },
  pendiente: { label: 'Sin levantamiento', color: '#BDCAD4', orden: 2, desc: 'Todavía sin levantamiento' },
};
const FotoCtx = createContext(() => {});
const InternoCtx = createContext(false);
const ExtrasCtx = createContext({ get: () => ({}), reload: () => {}, upload: false });
// Partidas que no son superficie (ML / UND / PA): la cantidad viene en el nombre "(75 ML)".
const unidad = a => { const m = /\(([\d.,]+)\s*(ML|UND|UD|PA)\)\s*$/i.exec(a.area || ''); return m ? { qty: m[1], ud: m[2].toUpperCase(), nombre: a.area.replace(m[0], '').trim() } : null; };
const areasDe = b => (b.groups || []).flatMap(g => g.sections.flatMap(s => s.areas));
// Resumen por tipo de pintura de una oficina (o de varias): m² / ML / UND.
function resumenPintura(list) {
  const m = {};
  list.forEach(b => areasDe(b).forEach(a => {
    const t = a.tipo || 'Por definir'; m[t] = m[t] || { M2: 0, ML: 0, UND: 0 };
    const u = a.m2 ? null : unidad(a);
    if (u) m[t][u.ud === 'ML' ? 'ML' : 'UND'] += parseFloat(u.qty.replace(',', '')) || 0; else m[t].M2 += a.m2 || 0;
  }));
  return Object.entries(m).sort((x, y) => y[1].M2 - x[1].M2);
}
// Comprime en el navegador antes de subir (regla de la casa: toda foto se comprime al subir).
function comprimir(file, maxLado, calidad) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file); const img = new Image();
    img.onload = () => {
      const k = Math.min(1, maxLado / Math.max(img.width, img.height)); const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      c.toBlob(b => (b ? resolve(b) : reject(new Error('No se pudo procesar la imagen'))), 'image/jpeg', calidad);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Archivo de imagen no válido')); }; img.src = url;
  });
}

// --- Ejecución de los trabajos (solo mientras la oficina está en ejecución): inicio + plazo (120 días) → fin,
// proyección lineal del avance vs % ejecutado reportado. Datos en b.ejecucion = { inicio:'AAAA-MM-DD', dias, avances:[{fecha, pct, nota}], terminado? }.
const DIA = 86400000, MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const parseFecha = s => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, m - 1, d); };
const fmtFecha = d => `${String(d.getDate()).padStart(2, '0')}-${MESES[d.getMonth()]}-${d.getFullYear()}`;
const addDias = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const pct = v => Math.round(v * 100) + '%';
function calcEjecucion(e, hoy) {
  const inicio = parseFecha(e.inicio), dias = e.dias || 120, fin = e.fin ? parseFecha(e.fin) : addDias(inicio, dias);
  const avances = [...(e.avances || [])].sort((a, b) => a.fecha.localeCompare(b.fecha)); const ultimo = avances[avances.length - 1];
  const terminado = e.terminado ? parseFecha(e.terminado) : null;
  const ejecutado = terminado ? 1 : ultimo ? Math.min(1, ultimo.pct / 100) : 0;
  const diasReales = Math.max(0, Math.round(((terminado || hoy) - inicio) / DIA)); // días desde el inicio (sin tope)
  const transcurridos = Math.min(dias, diasReales);
  const proyectado = terminado ? 1 : transcurridos / dias;
  const vencido = !terminado && diasReales > dias ? diasReales - dias : 0; // días pasados del plazo sin terminar
  const estimadoFin = ejecutado > 0 && ejecutado < 1 && !terminado && diasReales > 0 ? addDias(inicio, Math.round(diasReales / ejecutado)) : null;
  return { inicio, fin, dias, avances, ultimo, ejecutado, proyectado, transcurridos, diasReales, vencido, restantes: Math.max(0, dias - transcurridos), desvio: ejecutado - proyectado, estimadoFin, terminado, iniciado: hoy >= inicio };
}
const TIPO_OFICINA = { Unp: 'UNP', Pb: 'PB', 'Extension De Caja': 'Extensión de caja', 'Centro De Caja': 'Centro de caja' };
const tipoLabel = t => (t ? TIPO_OFICINA[t] || t : '');
function GraficoAvance({ c }) {
  const W = 600, Hh = 170, pl = 38, pr = 14, pt = 12, pb = 26, iw = W - pl - pr, ih = Hh - pt - pb;
  const x = d => pl + (Math.max(0, Math.min(c.dias, d)) / c.dias) * iw, y = p => pt + (1 - p) * ih;
  const pts = [[0, 0], ...c.avances.map(a => [Math.round((parseFecha(a.fecha) - c.inicio) / DIA), Math.min(1, a.pct / 100)]), ...(c.terminado ? [[Math.min(c.dias, c.diasReales), 1]] : [])];
  const path = pts.map(([d, p], i) => (i ? 'L' : 'M') + x(d).toFixed(1) + ' ' + y(p).toFixed(1)).join(' ');
  return (
    <svg viewBox={`0 0 ${W} ${Hh}`} className="w-full" style={{ maxHeight: 230 }} role="img" aria-label="Avance proyectado vs ejecutado">
      {[0, .25, .5, .75, 1].map(p => <g key={p}><line x1={pl} x2={W - pr} y1={y(p)} y2={y(p)} stroke="#E8EDF2" /><text x={pl - 6} y={y(p) + 3.5} fontSize="10" textAnchor="end" fill={BR.gris}>{Math.round(p * 100)}%</text></g>)}
      {[0, .25, .5, .75, 1].map(f => Math.round(f * c.dias)).map((d, i) => <text key={i} x={x(d)} y={Hh - 8} fontSize="10" textAnchor="middle" fill={BR.gris}>día {d}</text>)}
      <line x1={x(0)} y1={y(0)} x2={x(c.dias)} y2={y(1)} stroke="#9FB0C0" strokeWidth="2" strokeDasharray="6 4" />
      {c.iniciado && !c.terminado && <line x1={x(c.transcurridos)} x2={x(c.transcurridos)} y1={pt} y2={pt + ih} stroke={BR.naranja} strokeWidth="1.5" strokeDasharray="3 3" />}
      <path d={path} fill="none" stroke={BR.celeste} strokeWidth="3" strokeLinejoin="round" />
      {pts.slice(1).map(([d, p], i) => <circle key={i} cx={x(d)} cy={y(p)} r="4" fill="#fff" stroke={BR.celeste} strokeWidth="2.5" />)}
      {c.iniciado && !c.terminado && <circle cx={x(c.transcurridos)} cy={y(c.proyectado)} r="4.5" fill={BR.naranja} />}
    </svg>
  );
}
function Ejecucion({ b }) {
  const { hoy } = useContext(ExtrasCtx);
  if (!hoy || !b.ejecucion) return null;
  const c = calcEjecucion(b.ejecucion, hoy);
  const kpis = [['Inicio', fmtFecha(c.inicio)], ['Fin programado', `${fmtFecha(c.fin)} · ${c.dias} días`], ['Días transcurridos', !c.iniciado ? 'No ha iniciado' : c.terminado ? `${c.diasReales} (terminado)` : c.vencido ? `${c.diasReales} · plazo vencido hace ${c.vencido} días` : `${c.transcurridos} de ${c.dias} (faltan ${c.restantes})`],
    ['Proyectado a hoy', pct(c.proyectado)], ['Ejecutado', pct(c.ejecutado) + (c.ultimo ? ' · ' + fmtFecha(parseFecha(c.ultimo.fecha)) : '')], ['Diferencia', `${c.desvio >= 0 ? '+' : ''}${Math.round(c.desvio * 100)} pts ${c.desvio >= 0 ? '(adelanto)' : '(atraso)'}`]];
  const Barra = ({ l, v, color }) => <div className="flex items-center gap-2 text-[12px]"><span className="w-24 flex-none font-semibold" style={{ color: BR.gris }}>{l}</span><span className="flex-1 h-3 rounded overflow-hidden" style={{ background: '#E8EDF2' }}><span className="block h-full rounded" style={{ width: pct(v), background: color }} /></span><span className="w-12 text-right font-mono font-bold" style={{ color: BR.texto }}>{pct(v)}</span></div>;
  return (
    <div>
      {c.terminado ? <div className="mb-3 rounded-lg px-3 py-2 text-[12.5px]" style={{ background: '#E6F6FD', border: '1px solid #B9E6F8', color: BR.azul }}>Trabajos terminados el <b>{fmtFecha(c.terminado)}</b>.</div>
        : !c.iniciado ? <div className="mb-3 rounded-lg px-3 py-2 text-[12.5px]" style={{ background: '#FFF4E8', border: '1px solid #F8D7B3', color: '#7A4A12' }}>Los trabajos inician el <b>{fmtFecha(c.inicio)}</b>; plazo de {c.dias} días hasta el {fmtFecha(c.fin)}.</div>
        : c.vencido ? <div className="mb-3 rounded-lg px-3 py-2 text-[12.5px]" style={{ background: '#FDE8E8', border: '1px solid #F5B5B5', color: '#7A1C1C' }}>El plazo venció el <b>{fmtFecha(c.fin)}</b> (hace {c.vencido} días) con un avance ejecutado de <b>{pct(c.ejecutado)}</b>.</div> : null}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mb-3">
        {kpis.map(([l, v]) => <div key={l} className="rounded-lg px-2.5 py-1.5" style={{ background: '#F7F9FB', border: '1px solid ' + BR.borde }}><div className="text-[9px] uppercase tracking-wider font-semibold" style={{ color: BR.gris }}>{l}</div><div className="text-[12.5px] font-mono" style={{ color: l === 'Diferencia' ? (c.desvio >= 0 ? '#1F7A43' : '#B42318') : BR.texto }}>{v}</div></div>)}
      </div>
      <div className="flex flex-col gap-1.5 mb-3"><Barra l="Proyectado" v={c.proyectado} color="#9FB0C0" /><Barra l="Ejecutado" v={c.ejecutado} color={BR.celeste} /></div>
      <div className="rounded-lg p-2" style={{ border: '1px solid ' + BR.borde }}>
        <GraficoAvance c={c} />
        <div className="flex flex-wrap gap-4 px-1 text-[10.5px] font-semibold" style={{ color: BR.gris }}><span><span className="inline-block w-5 border-t-2 border-dashed align-middle mr-1.5" style={{ borderColor: '#9FB0C0' }} />Proyección (plan a {c.dias} días)</span><span><span className="inline-block w-5 border-t-[3px] align-middle mr-1.5" style={{ borderColor: BR.celeste }} />Ejecutado</span><span><span className="inline-block w-2.5 h-2.5 rounded-full align-middle mr-1.5" style={{ background: BR.naranja }} />Hoy</span></div>
      </div>
      {c.estimadoFin && <div className="mt-2 text-[12.5px]" style={{ color: BR.texto }}>Al ritmo actual los trabajos terminarían el <b>{fmtFecha(c.estimadoFin)}</b>{c.estimadoFin > c.fin ? <span style={{ color: '#B42318' }}> ({Math.round((c.estimadoFin - c.fin) / DIA)} días después de lo programado)</span> : c.estimadoFin < c.fin ? <span style={{ color: '#1F7A43' }}> ({Math.round((c.fin - c.estimadoFin) / DIA)} días antes de lo programado)</span> : <span> (en fecha)</span>}.</div>}
      {c.avances.length > 0 && <table className="w-full text-[12.5px] mt-3" style={{ borderCollapse: 'separate', borderSpacing: 0 }}>
        <thead><tr style={{ background: BR.azul, color: '#fff' }}>{['Fecha', 'Ejecutado', 'Proyectado', 'Detalle'].map((h, i) => <th key={h} className={'px-2.5 py-1.5 text-[10px] uppercase tracking-wider font-bold ' + (i === 1 || i === 2 ? 'text-right' : 'text-left')}>{h}</th>)}</tr></thead>
        <tbody>{[...c.avances].reverse().map((a, i) => { const d = Math.max(0, Math.min(c.dias, Math.round((parseFecha(a.fecha) - c.inicio) / DIA))); return (
          <tr key={i} style={{ background: i % 2 ? '#F7F9FB' : '#fff' }}><td className="px-2.5 py-1.5 border-b font-mono" style={{ borderColor: BR.borde }}>{fmtFecha(parseFecha(a.fecha))}</td><td className="px-2.5 py-1.5 border-b text-right font-mono font-bold" style={{ borderColor: BR.borde, color: BR.azul }}>{a.pct}%</td><td className="px-2.5 py-1.5 border-b text-right font-mono" style={{ borderColor: BR.borde, color: BR.gris }}>{pct(d / c.dias)}</td><td className="px-2.5 py-1.5 border-b" style={{ borderColor: BR.borde, color: BR.gris }}>{a.nota || ''}</td></tr>); })}
        </tbody></table>}
    </div>
  );
}

const Dot = ({ tipo, sm }) => <span className={sm ? 'inline-block w-[9px] h-[9px] rounded-[2px] mr-1.5 align-[-1px]' : 'inline-block w-[10px] h-[10px] rounded-[3px] flex-none'} style={{ background: PAINT[tipo] || PAINT['Por definir'], border: tipo === 'Por definir' ? '2px dashed #9aa5b1' : '2px solid transparent' }} />;
const CamIcon = ({ s = 11 }) => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z" /><circle cx="12" cy="13" r="3.5" /></svg>;
const Cam = ({ n }) => <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded-full flex-none" style={{ color: BR.azul, background: '#E6F6FD', border: '1px solid #B9E6F8' }}><CamIcon />{n}</span>;
const Badge = ({ estado }) => <span className="inline-block text-[9.5px] tracking-widest uppercase font-bold px-2 py-0.5 rounded-full" style={{ background: ESTADO[estado].color, color: estado === 'pendiente' ? BR.azul : '#fff' }}>{ESTADO[estado].label}</span>;
const H = ({ children, mt = 'mt-4' }) => <div className={'text-[10.5px] tracking-[1.5px] uppercase font-bold mb-1.5 ' + mt} style={{ color: BR.azul }}>{children}</div>;
const Medida = ({ a, cls }) => {
  const u = a.m2 ? null : unidad(a);
  if (u) return <span className={cls}>{u.qty}<i className="not-italic text-[9px] ml-0.5" style={{ color: BR.gris }}>{u.ud}</i></span>;
  if (a.m2 == null) return <span className={cls + ' !font-sans text-[11px]'} style={{ color: BR.gris }}>por medir</span>;
  return <span className={cls}>{f2(a.m2)}<i className="not-italic text-[9px] ml-0.5" style={{ color: BR.gris }}>m²</i></span>;
};
function Galeria({ fotos, titulo, cols = 'grid-cols-4', onBorrar, borrables }) {
  const verFoto = useContext(FotoCtx);
  if (!fotos || !fotos.length) return null;
  return (
    <div className={'grid gap-1.5 ' + cols}>
      {fotos.map((f, i) => (
        <div key={f.src || i} className="relative group">
          <button onClick={() => verFoto(fotos, i, titulo)} className="w-full aspect-[4/3] rounded-md overflow-hidden border outline-none focus-visible:ring-2 focus-visible:ring-[#00AEF0]" style={{ borderColor: BR.borde }} aria-label={`Ver foto ${i + 1} de ${titulo}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={f.thumb || f.src} alt={titulo + ' ' + (i + 1)} loading="lazy" className="w-full h-full object-cover group-hover:scale-105 transition-transform" />
          </button>
          {onBorrar && borrables && borrables.has(f.src) && <button onClick={() => onBorrar(f)} title="Quitar foto" aria-label="Quitar foto" className="absolute top-1 right-1 w-6 h-6 rounded-full text-[13px] font-black leading-none bg-white/95 shadow" style={{ color: '#B42318', border: '1px solid #F5B5B5' }}>×</button>}
        </div>))}
    </div>
  );
}

// Detalle de una partida (fotos, medidas y observación): lo usan la ficha y la vista de base de datos.
function DetalleArea({ a }) {
  const fotos = a.fotos || [], u = a.m2 ? null : unidad(a);
  return (
    <>
      {fotos.length > 0 && <div className="mb-2.5"><Galeria fotos={fotos} titulo={a.area} /></div>}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {[['Perímetro', a.p == null ? '—' : f2(a.p) + ' m'], ['Altura', a.h == null ? '—' : f2(a.h) + ' m'], [u ? 'Cantidad' : 'Superficie', u ? u.qty + ' ' + u.ud : a.m2 == null ? 'por medir' : f2(a.m2) + ' m²'], ['Acabado', null]].map(([l, v]) => (
          <div key={l} className="rounded-lg px-2.5 py-1.5" style={{ background: '#F7F9FB', border: '1px solid ' + BR.borde }}>
            <div className="text-[9px] uppercase tracking-wider font-semibold" style={{ color: BR.gris }}>{l}</div>
            <div className="font-mono text-[13px] flex items-center" style={{ color: BR.texto }}>{v ?? <><Dot tipo={a.tipo} sm />{a.tipo}</>}</div>
          </div>))}
      </div>
      {a.obs && <div className="mt-2 rounded-lg px-2.5 py-1.5 text-[12.5px]" style={{ background: '#FFF4E8', border: '1px solid #F8D7B3', color: '#7A4A12' }}><b className="mr-1.5">Observación:</b>{a.obs}</div>}
    </>
  );
}
function Area({ a, maxa, defaultOpen }) {
  const [open, setOpen] = useState(!!defaultOpen);
  const fotos = a.fotos || [], u = a.m2 ? null : unidad(a);
  const w = a.m2 ? Math.max(2, (a.m2 / (maxa || 1)) * 100) : 0;
  return (
    <div className="border-b last:border-0" style={{ borderColor: '#EDF1F5' }}>
      <button onClick={() => setOpen(o => !o)} className="w-full flex items-center gap-2.5 py-2 px-1 text-left hover:bg-[#F7F9FB]">
        <Dot tipo={a.tipo} />
        <span className="text-[13px] flex-none max-w-[210px] truncate" style={{ color: BR.texto }} title={a.area}>{u ? u.nombre : a.area}</span>
        {fotos.length > 0 && <Cam n={fotos.length} />}
        <span className="flex-1 h-1 rounded overflow-hidden min-w-[18px]" style={{ background: '#E8EDF2' }}><span className="block h-full rounded" style={{ width: w + '%', background: BR.celeste }} /></span>
        <Medida a={a} cls="font-mono text-[12.5px] flex-none min-w-[78px] text-right" />
        <span className={'font-black text-[12px] w-3 text-center transition-transform ' + (open ? 'rotate-90' : '')} style={{ color: open ? BR.naranja : BR.borde }}>›</span>
      </button>
      {open && <div className="pb-3 pl-6 pr-1"><DetalleArea a={a} /></div>}
    </div>
  );
}
function Section({ s, maxsec, defaultOpen }) {
  const [open, setOpen] = useState(!!defaultOpen);
  const w = s.m2 ? (s.m2 / (maxsec || 1)) * 100 : 0, maxa = Math.max(...s.areas.map(a => a.m2 || 0), 1);
  const nf = s.areas.reduce((t, a) => t + (a.fotos ? a.fotos.length : 0), 0);
  return (
    <div className="border-t" style={{ borderColor: '#EDF1F5' }}>
      <button onClick={() => setOpen(o => !o)} className="w-full flex items-center gap-2.5 py-2.5 px-1 text-left hover:bg-[#F7F9FB]">
        <span className={'font-black text-[12px] w-3 text-center transition-transform ' + (open ? 'rotate-90' : '')} style={{ color: BR.naranja }}>›</span>
        <span className="font-bold text-[13.5px] flex-none max-w-[200px] truncate" style={{ color: BR.azul }} title={s.name}>{s.name}</span>
        <span className="text-[10px] px-1.5 rounded-full flex-none" style={{ color: BR.gris, background: '#F1F3F6', border: '1px solid ' + BR.borde }}>{s.n}</span>
        {nf > 0 && <Cam n={nf} />}
        <span className="flex-1 h-1.5 rounded overflow-hidden min-w-[24px]" style={{ background: '#E8EDF2' }}><span className="block h-full rounded" style={{ width: w.toFixed(1) + '%', background: 'linear-gradient(90deg,#00AEF0,#264E72)' }} /></span>
        {s.m2 ? <span className="font-mono text-[13px] flex-none min-w-[84px] text-right" style={{ color: BR.texto }}>{f2(s.m2)}<i className="not-italic text-[10px] ml-0.5" style={{ color: BR.gris }}>m²</i></span>
              : <span className="text-[11px] flex-none min-w-[84px] text-right" style={{ color: BR.gris }}>{nf > 0 ? 'por medir' : '—'}</span>}
      </button>
      {open && <div className="ml-3 mr-1 mb-2 pl-3 border-l-2" style={{ borderColor: BR.naranja }}>{s.areas.map((a, i) => <Area key={i} a={a} maxa={maxa} defaultOpen={defaultOpen && a.fotos && a.fotos.length > 0} />)}</div>}
    </div>
  );
}
function Tree({ groups, expandAll }) {
  return groups.map(g => {
    const maxsec = Math.max(...g.sections.map(s => s.m2 || 0), 1);
    return (
      <div key={g.name} className="mb-2">
        <div className="flex items-center gap-2.5 py-2.5 px-1"><span className="font-black text-[14.5px] flex-1" style={{ color: BR.texto }}>{g.name}</span>
          {g.m2 ? <span className="font-mono text-[14px]" style={{ color: BR.texto }}>{f2(g.m2)} <i className="not-italic text-[10px]" style={{ color: BR.gris }}>m²</i></span> : g.fotos ? <Cam n={g.fotos} /> : null}</div>
        <div className="px-0.5">{g.sections.map((s, i) => <Section key={i} s={s} maxsec={maxsec} defaultOpen={expandAll} />)}</div>
      </div>
    );
  });
}
function TablaPintura({ rows }) {
  if (!rows.length) return null;
  const tot = k => rows.reduce((t, [, v]) => t + v[k], 0);
  return (
    <table className="w-full text-[12.5px]" style={{ borderCollapse: 'separate', borderSpacing: 0 }}>
      <thead><tr style={{ background: BR.azul, color: '#fff' }}>
        {['Tipo de pintura', 'm²', 'ML', 'UND'].map((h, i) => <th key={h} className={'px-2.5 py-1.5 text-[10px] uppercase tracking-wider font-bold ' + (i ? 'text-right' : 'text-left') + (i === 0 ? ' rounded-tl-lg' : i === 3 ? ' rounded-tr-lg' : '')}>{h}</th>)}
      </tr></thead>
      <tbody>{rows.map(([t, v], i) => (
        <tr key={t} style={{ background: i % 2 ? '#F7F9FB' : '#fff' }}>
          <td className="px-2.5 py-1.5 border-b" style={{ borderColor: BR.borde, color: BR.texto }}><Dot tipo={t} sm />{t}</td>
          {['M2', 'ML', 'UND'].map(k => <td key={k} className="px-2.5 py-1.5 text-right font-mono border-b" style={{ borderColor: BR.borde, color: v[k] ? BR.texto : BR.borde }}>{v[k] ? (k === 'M2' ? f2(v[k]) : f0(v[k])) : '—'}</td>)}
        </tr>))}
        <tr style={{ background: '#EEF2F6' }}><td className="px-2.5 py-1.5 font-bold" style={{ color: BR.azul }}>Total</td>
          {['M2', 'ML', 'UND'].map(k => <td key={k} className="px-2.5 py-1.5 text-right font-mono font-bold" style={{ color: BR.azul }}>{tot(k) ? (k === 'M2' ? f2(tot(k)) : f0(tot(k))) : '—'}</td>)}</tr>
      </tbody>
    </table>
  );
}

// Botón "Agregar foto": comprime en el navegador y la sube al espacio indicado de la oficina.
function AgregarFoto({ codigo, espacio, label = 'Agregar foto', onDone }) {
  const [estado, setEstado] = useState(''); const ref = useRef(null);
  const subir = async e => {
    const file = e.target.files && e.target.files[0]; e.target.value = ''; if (!file) return;
    setEstado('Subiendo…');
    try {
      const [foto, thumb] = await Promise.all([comprimir(file, 1600, 0.82), comprimir(file, 420, 0.75)]);
      const fd = new FormData(); fd.append('codigo', codigo); fd.append('espacio', espacio); fd.append('foto', foto, 'foto.jpg'); fd.append('thumb', thumb, 'thumb.jpg');
      const r = await fetch('/api/red-sucursales/foto', { method: 'POST', body: fd }); const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) throw new Error(j.error || 'No se pudo subir la foto');
      setEstado(''); onDone && onDone(j.extras);
    } catch (err) { setEstado(err.message || 'Error al subir'); }
  };
  return (
    <span className="inline-flex items-center gap-2">
      <input ref={ref} type="file" accept="image/*" className="hidden" onChange={subir} />
      <button onClick={() => ref.current && ref.current.click()} disabled={estado === 'Subiendo…'} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-bold text-white disabled:opacity-60" style={{ background: BR.naranja }}><CamIcon s={13} />{label}</button>
      {estado && <span className="text-[11.5px]" style={{ color: estado === 'Subiendo…' ? BR.gris : '#B42318' }}>{estado}</span>}
    </span>
  );
}
// Espacio para una foto o un grupo de fotos (fachada principal, jardines, techo): muestra lo que hay y deja el área para subir más.
function Espacio({ codigo, espacio, titulo, vacio, fotos, unica, children }) {
  const { reload, upload, get } = useContext(ExtrasCtx); const verFoto = useContext(FotoCtx);
  const [errorBorrar, setErrorBorrar] = useState('');
  const borrar = async f => {
    if (!window.confirm('¿Quitar esta foto del portal?')) return;
    try {
      const r = await fetch(`/api/red-sucursales/foto?codigo=${codigo}&espacio=${espacio}&src=${encodeURIComponent(f.src)}`, { method: 'DELETE' }); const j = await r.json();
      if (j.ok) { setErrorBorrar(''); reload(codigo, j.extras); } else setErrorBorrar(j.error || 'No se pudo quitar la foto');
    } catch { setErrorBorrar('No se pudo quitar la foto'); }
  };
  const lista = fotos || [];
  const subidas = get(codigo)[espacio]; const borrables = new Set((Array.isArray(subidas) ? subidas : subidas ? [subidas] : []).map(f => f.src)); // solo las agregadas desde el portal
  return (
    <div className="rounded-xl p-3" style={{ background: lista.length ? '#fff' : '#F7F9FB', border: (lista.length ? '1px solid ' : '1.5px dashed ') + BR.borde }}>
      <div className="flex items-center justify-between gap-2 flex-wrap mb-2">
        <div className="text-[10.5px] tracking-[1.5px] uppercase font-bold" style={{ color: BR.azul }}>{titulo}{lista.length > 0 && <span className="ml-2 normal-case tracking-normal font-semibold" style={{ color: BR.gris }}>{lista.length} {lista.length === 1 ? 'foto' : 'fotos'}</span>}</div>
        {upload && (!unica || !lista.length) && <AgregarFoto codigo={codigo} espacio={espacio} label={unica ? 'Subir foto' : 'Agregar foto'} onDone={ex => reload(codigo, ex)} />}
        {upload && unica && lista.length > 0 && <AgregarFoto codigo={codigo} espacio={espacio} label="Cambiar foto" onDone={ex => reload(codigo, ex)} />}
      </div>
      {unica && lista.length > 0 ? (
        <button onClick={() => verFoto(lista, 0, titulo)} className="block w-full max-w-[520px] aspect-[4/3] rounded-lg overflow-hidden border" style={{ borderColor: BR.borde }} title="Ver la foto completa">
          {/* Formato 4:3 (igual que las miniaturas de las galerías), no una franja ancha: la fachada se ve completa y proporcionada. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={lista[0].src} alt={titulo} className="w-full h-full object-cover" /></button>
      ) : lista.length > 0 ? <Galeria fotos={lista} titulo={titulo} onBorrar={upload ? borrar : null} borrables={borrables} />
      : <div className="flex items-center gap-3 py-3 px-1" style={{ color: BR.gris }}><span className="w-10 h-10 rounded-lg flex items-center justify-center flex-none" style={{ background: '#fff', border: '1px solid ' + BR.borde, color: BR.borde }}><CamIcon s={20} /></span><span className="text-[12.5px] leading-snug">{vacio}</span></div>}
      {errorBorrar && <div className="mt-2 text-[11.5px]" style={{ color: '#B42318' }}>{errorBorrar}</div>}
      {children}
    </div>
  );
}
// Vista satelital del techo (Google Maps, sin clave). Se carga solo cuando el banco la pide; requiere internet.
function VistaSatelital({ b }) {
  const [ver, setVer] = useState(false); const ref = useRef(null);
  useEffect(() => { if (ver && ref.current) ref.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }, [ver]);
  if (b.lat == null || b.lng == null) return <div className="text-[12.5px]" style={{ color: BR.gris }}>Esta oficina no tiene coordenadas registradas.</div>;
  const q = `${b.lat},${b.lng}`;
  return (
    <div className="mt-3" ref={ref}>
      <div className="flex items-center justify-between gap-2 flex-wrap mb-2">
        <div className="text-[12.5px]" style={{ color: BR.gris }}>Imagen satelital del techo y su entorno, centrada en la oficina (requiere conexión a internet).</div>
        <div className="flex gap-2">
          {!ver && <button onClick={() => setVer(true)} className="rounded-lg px-3 py-1.5 text-[12px] font-bold text-white" style={{ background: BR.azul }}>Ver imagen satelital</button>}
          <a href={`https://www.google.com/maps/@?api=1&map_action=map&center=${q}&zoom=19&basemap=satellite`} target="_blank" rel="noreferrer" className="rounded-lg px-3 py-1.5 text-[12px] font-bold" style={{ color: BR.azul, border: '1.5px solid ' + BR.azul }}>Abrir en Google Maps</a>
        </div>
      </div>
      {ver && <div className="rounded-lg overflow-hidden border" style={{ borderColor: BR.borde, background: '#E3E9EF' }}>
        {/* Embed sin clave de Google Maps (pb: !5e1 = satélite, !6i19 = zoom 19). Se monta solo al pulsar el botón. */}
        <iframe title={'Vista satelital ' + b.nombre} src={`https://www.google.com/maps/embed?origin=mfe&pb=!1m4!2m1!1s${q}!5e1!6i19`} className="w-full" style={{ height: 380, border: 0 }} referrerPolicy="no-referrer-when-downgrade" allowFullScreen />
        <div className="px-2.5 py-1.5 text-[11px]" style={{ color: BR.gris }}>La imagen satelital requiere conexión a internet. Fuente: Google Maps.</div>
      </div>}
    </div>
  );
}

function Card({ b, sel, open, onToggle, expandAll }) {
  const lev = b.estado === 'levantada', proc = b.estado === 'en_proceso';
  const interno = useContext(InternoCtx); const { get, hoy } = useContext(ExtrasCtx);
  const ex = get(b.codigo); const portada = ex.portada || b.portada || null;
  const ejec = b.ejecucion && hoy ? calcEjecucion(b.ejecucion, hoy) : null;
  const enEjecucion = !!b.ejecucion && !b.ejecucion.terminado; // la pestaña de avance solo mientras duran los trabajos
  const [tab, setTab] = useState(enEjecucion ? 'ejecucion' : 'pintura');
  const [copiado, setCopiado] = useState(false); const [enlaceVisible, setEnlaceVisible] = useState('');
  // Copia el enlace directo; si el navegador no permite el portapapeles, muestra el enlace para copiarlo a mano.
  const copiarEnlace = async () => {
    const url = `${window.location.origin}/red-sucursales?open=${b.codigo}`; let ok = false;
    try { await navigator.clipboard.writeText(url); ok = true; } catch { /* se intenta el método clásico */ }
    if (!ok) { try { const ta = document.createElement('textarea'); ta.value = url; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); ok = document.execCommand('copy'); document.body.removeChild(ta); } catch { ok = false; } }
    if (ok) { setEnlaceVisible(''); setCopiado(true); setTimeout(() => setCopiado(false), 2000); } else setEnlaceVisible(url);
  };
  // Control interno (no visible al banco): todo levantamiento lleva foto de fachada con vista total.
  const falta = interno && (lev || proc) && !portada;
  const pint = useMemo(() => (lev ? resumenPintura([b]) : []), [b, lev]);
  const jardines = b.jardines || [], fotosJardines = [...(ex.jardines || []), ...jardines.flatMap(j => j.fotos || [])];
  const fotosTecho = [...((b.techo && b.techo.fotos) || []), ...(ex.techo || [])];
  const TABS = [...(enEjecucion ? [['ejecucion', 'Ejecución de los trabajos']] : []), ['pintura', 'Pintura'], ['jardines', 'Jardines'], ['techo', 'Vista aérea del techo'], ...(b.docs && b.docs.length ? [['docs', 'Documentos']] : [])];
  const tabStyle = k => (tab === k ? { background: BR.azul, color: '#fff' } : { color: BR.azul, background: '#fff', border: '1px solid ' + BR.borde });
  return (
    <div id={'c-' + b.id} className="rounded-xl mb-2.5 overflow-hidden scroll-mt-3 bg-white" style={{ border: '1px solid ' + (sel ? BR.naranja : BR.borde), boxShadow: sel ? '0 0 0 3px rgba(248,148,32,.25)' : '0 1px 2px rgba(38,78,114,.06)' }}>
      <button onClick={onToggle} className="w-full flex items-center gap-3 px-4 py-3.5 text-left">
        {portada
          /* eslint-disable-next-line @next/next/no-img-element */
          ? <img src={portada.thumb || portada.src} alt={'Fachada ' + b.nombre} className="w-9 h-9 rounded-lg flex-none object-cover border-2" style={{ borderColor: ESTADO[b.estado].color }} />
          : <div className="w-9 h-9 rounded-lg flex-none flex items-center justify-center font-black text-[15px]" style={{ background: ESTADO[b.estado].color, color: b.estado === 'pendiente' ? BR.azul : '#fff' }}>{b.nombre[0]}</div>}
        <div className="flex-1 min-w-0">
          <div className="font-black text-[15.5px] truncate" style={{ color: BR.azul }}>{b.nombre}</div>
          <div className="text-[12px] truncate" style={{ color: BR.gris }}><b className="font-semibold" style={{ color: BR.texto }}>Oficina {b.codigo}</b>{b.municipio ? ' · Zona ' + b.municipio : ''}{b.tipo ? ' · ' + tipoLabel(b.tipo) : ''}{falta &&<span className="ml-2 text-[9px] tracking-wider uppercase font-bold px-1.5 py-0.5 rounded-full" style={{ background: '#FDE8E8', color: '#B42318', border: '1px solid #F5B5B5' }}>Falta foto de fachada</span>}</div>
        </div>
        <div className="text-right flex-none">
          {lev ? <><div className="font-mono font-bold text-[15px]" style={{ color: BR.texto }}>{f2(b.m2)}<i className="not-italic text-[10px] ml-0.5" style={{ color: BR.gris }}>m²</i></div>
              {ejec ? <span className="inline-block text-[9.5px] tracking-wider uppercase font-bold px-2 py-0.5 rounded-full text-white" style={{ background: ejec.terminado ? '#1F7A43' : BR.naranja }}>{ejec.terminado ? 'Trabajos terminados' : ejec.iniciado ? `En ejecución · ${pct(ejec.ejecutado)}` : 'Inicia ' + fmtFecha(ejec.inicio)}</span>
                    : <span className="text-[10px] font-semibold" style={{ color: BR.gris }}>{b.n} partidas · {fotosDeOficina(b, ex).length} fotos</span>}</>
           : proc ? <><div className="font-mono font-bold text-[15px]" style={{ color: BR.texto }}>{b.fotos}<i className="not-italic text-[10px] ml-1" style={{ color: BR.gris }}>fotos</i></div><Badge estado="en_proceso" /></>
           : <Badge estado="pendiente" />}
        </div>
        <span className={'font-black text-[16px] flex-none transition-transform ' + (open ? 'rotate-90' : '')} style={{ color: BR.naranja }}>›</span>
      </button>
      {open && <div className="border-t px-3.5 pb-4 pt-3" style={{ borderColor: BR.borde }}>
        <Espacio codigo={b.codigo} espacio="portada" titulo="Fachada principal" unica fotos={portada ? [portada] : []} vacio="Foto de la fachada principal con vista completa del edificio. Pendiente de registro." />
        {falta && <div className="mt-2 rounded-lg px-3 py-2 text-[12.5px]" style={{ background: '#FDE8E8', border: '1px solid #F5B5B5', color: '#7A1C1C' }}><b className="mr-1.5">Interno:</b>falta la foto de fachada con vista total del edificio (de frente, edificio completo).</div>}
        <div className="flex items-end justify-between gap-2"><H>Datos de la oficina</H><button onClick={copiarEnlace} className="text-[10.5px] font-bold px-2 py-0.5 rounded transition-colors" style={copiado ? { color: '#fff', background: '#1F7A43', border: '1px solid #1F7A43' } : { color: BR.azul, border: '1px solid ' + BR.borde }} title="Copia el enlace directo a esta oficina" aria-live="polite">{copiado ? '✓ Enlace copiado' : 'Copiar enlace'}</button></div>
        {enlaceVisible && <div className="mb-2 flex items-center gap-2"><input readOnly value={enlaceVisible} onFocus={e => e.target.select()} aria-label="Enlace directo a esta oficina" className="flex-1 text-[12px] font-mono px-2 py-1 rounded bg-white" style={{ border: '1px solid ' + BR.borde, color: BR.texto }} /><button onClick={() => setEnlaceVisible('')} className="text-[10.5px] font-bold" style={{ color: BR.gris }}>Cerrar</button></div>}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {[['Dirección', b.direccion || '—'], ['Provincia', b.provincia], ['Zona', b.municipio || '—'], ['Tipo', tipoLabel(b.tipo) || '—'], ['Levantamiento', lev ? (b.fecha_levantamiento || 'Completado') : proc ? 'Fotos disponibles' : 'Sin levantamiento']].map(([l, v]) => (
            <div key={l} className={'rounded-lg px-2.5 py-1.5' + (l === 'Dirección' ? ' col-span-2 sm:col-span-4' : '')} style={{ background: '#F7F9FB', border: '1px solid ' + BR.borde }}>
              <div className="text-[9px] uppercase tracking-wider font-semibold" style={{ color: BR.gris }}>{l}</div>
              <div className="text-[12.5px] leading-snug" style={{ color: BR.texto }}>{v}</div>
            </div>))}
        </div>
        <div className="flex flex-wrap gap-1.5 mt-4 mb-3">{TABS.map(([k, l]) => <button key={k} onClick={() => setTab(k)} className="text-[12px] font-bold px-3 py-1.5 rounded-lg" style={tabStyle(k)}>{l}</button>)}</div>
        {tab === 'ejecucion' && <Ejecucion b={b} />}
        {tab === 'pintura' && ((lev || proc) ? <>
          {lev && b.groups && <div className="mb-3 rounded-lg px-3 py-2 flex items-center justify-between gap-3 flex-wrap" style={{ background: '#F7F9FB', border: '1px solid ' + BR.borde }}>
            <div className="text-[12px] flex-1 min-w-[220px]" style={{ color: BR.gris }}><b className="font-bold" style={{ color: BR.azul }}>Para cotizar con varios proveedores:</b> descargue el listado de partidas con cantidades y tipos de pintura; todos los oferentes llenan el mismo formato y solo completan precios y observaciones.</div>
            <BotonCotizacion b={b} />
          </div>}
          {proc && <div className="mb-3 rounded-lg px-3 py-2 text-[12.5px]" style={{ background: '#FFF4E8', border: '1px solid #F8D7B3', color: '#7A4A12' }}>El registro fotográfico por área ya está disponible; las superficies se publicarán al completarse la medición.{interno && b.levantado_por ? ' (Interno: fotos de ' + b.levantado_por + '.)' : ''}</div>}
          {pint.length > 0 && <><H mt="mt-1">Resumen por tipo de pintura</H><TablaPintura rows={pint} /></>}
          <H>Áreas por nivel</H>
          {b.groups ? <Tree groups={b.groups} expandAll={expandAll} /> : <div className="text-[12.5px]" style={{ color: BR.gris }}>Las áreas se publicarán al completarse la medición.</div>}</>
         : <div className="py-4 text-center text-[13px] rounded-lg" style={{ background: '#F7F9FB', border: '1px dashed ' + BR.borde, color: BR.gris }}><b className="block font-black text-[14px] mb-0.5" style={{ color: BR.azul }}>Sin levantamiento de pintura</b>Las áreas, superficies y fotos de esta oficina aparecerán aquí cuando se realice el levantamiento.</div>)}
        {tab === 'jardines' && <>
          {jardines.length > 0 && <>
            <table className="w-full text-[12.5px] mb-3" style={{ borderCollapse: 'separate', borderSpacing: 0 }}>
              <thead><tr style={{ background: BR.azul, color: '#fff' }}>{['Jardín / área verde', 'Tipo', 'Medida', 'Observación'].map((h, i) => <th key={h} className={'px-2.5 py-1.5 text-[10px] uppercase tracking-wider font-bold ' + (i === 2 ? 'text-right' : 'text-left')}>{h}</th>)}</tr></thead>
              <tbody>{jardines.map((j, i) => (
                <tr key={i} style={{ background: i % 2 ? '#F7F9FB' : '#fff' }}>
                  <td className="px-2.5 py-1.5 border-b" style={{ borderColor: BR.borde }}>{j.nombre}</td><td className="px-2.5 py-1.5 border-b" style={{ borderColor: BR.borde, color: BR.gris }}>{j.tipo || '—'}</td>
                  <td className="px-2.5 py-1.5 border-b text-right font-mono" style={{ borderColor: BR.borde }}>{j.m2 != null ? f2(j.m2) + ' m²' : j.ml != null ? f2(j.ml) + ' ML' : 'por medir'}</td>
                  <td className="px-2.5 py-1.5 border-b" style={{ borderColor: BR.borde, color: BR.gris }}>{j.obs || ''}</td>
                </tr>))}
                {jardines.some(j => j.m2 != null) && <tr style={{ background: '#EEF2F6' }}><td className="px-2.5 py-1.5 font-bold" colSpan={2} style={{ color: BR.azul }}>Total jardines</td><td className="px-2.5 py-1.5 text-right font-mono font-bold" style={{ color: BR.azul }}>{f2(jardines.reduce((t, j) => t + (j.m2 || 0), 0))} m²</td><td /></tr>}
              </tbody>
            </table></>}
          <Espacio codigo={b.codigo} espacio="jardines" titulo="Fotos de jardines y áreas verdes" fotos={fotosJardines} vacio={jardines.length ? 'Sin fotos registradas todavía.' : 'Esta oficina no tiene jardines registrados. Si los tiene, aquí aparecerán sus fotos y medidas.'} />
        </>}
        {tab === 'techo' && <>
          {b.techo && (b.techo.m2 != null || b.techo.obs) && <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3">
            {[['Área del techo', b.techo.m2 != null ? f2(b.techo.m2) + ' m²' : '—'], ['Tipo de cubierta', b.techo.tipo || '—'], ['Observación', b.techo.obs || '—']].map(([l, v]) => (
              <div key={l} className="rounded-lg px-2.5 py-1.5" style={{ background: '#F7F9FB', border: '1px solid ' + BR.borde }}><div className="text-[9px] uppercase tracking-wider font-semibold" style={{ color: BR.gris }}>{l}</div><div className="text-[12.5px]" style={{ color: BR.texto }}>{v}</div></div>))}
          </div>}
          <Espacio codigo={b.codigo} espacio="techo" titulo="Fotos aéreas del techo" fotos={fotosTecho} vacio="Sin fotos aéreas registradas todavía (dron o vista desde altura). Mientras tanto, la imagen satelital muestra el techo y su entorno.">
            <VistaSatelital b={b} />
          </Espacio>
        </>}
        {tab === 'docs' && <div className="flex flex-wrap gap-2">{b.docs.map(d => (
          <a key={d.href} href={d.href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-[12.5px] font-semibold hover:opacity-90" style={{ background: '#fff', border: '1.5px solid ' + BR.azul, color: BR.azul }}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6" /></svg>{d.nombre}</a>))}</div>}
      </div>}
    </div>
  );
}

function Visor({ v, onClose, onMove }) {
  useEffect(() => {
    const k = e => { if (e.key === 'Escape') onClose(); if (e.key === 'ArrowRight') onMove(1); if (e.key === 'ArrowLeft') onMove(-1); };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, [onClose, onMove]);
  const f = v.fotos[v.i];
  return (
    <div className="fixed inset-0 z-[9999] flex flex-col" style={{ background: 'rgba(16,30,45,.96)' }} onClick={onClose} role="dialog" aria-label="Visor de fotos">
      <div className="flex items-center justify-between px-5 py-3 text-white flex-none" onClick={e => e.stopPropagation()}>
        <div><div className="font-black text-[15px]">{v.titulo}</div><div className="text-[11px]" style={{ color: '#BDCAD4' }}>Foto {v.i + 1} de {v.fotos.length}</div></div>
        <button onClick={onClose} className="rounded-lg px-3 py-1 text-[12px] font-bold uppercase tracking-wider" style={{ border: '2px solid ' + BR.naranja }}>Cerrar</button>
      </div>
      <div className="flex-1 min-h-0 flex items-center justify-center gap-3 px-3 pb-5">
        <button onClick={e => { e.stopPropagation(); onMove(-1); }} aria-label="Anterior" className="flex-none w-11 h-11 rounded-full text-white text-xl font-black" style={{ background: BR.azul, border: '2px solid ' + BR.celeste }}>‹</button>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={f.src} alt={v.titulo} onClick={e => e.stopPropagation()} className="max-h-full max-w-[calc(100%-7rem)] object-contain rounded-lg" />
        <button onClick={e => { e.stopPropagation(); onMove(1); }} aria-label="Siguiente" className="flex-none w-11 h-11 rounded-full text-white text-xl font-black" style={{ background: BR.azul, border: '2px solid ' + BR.celeste }}>›</button>
      </div>
    </div>
  );
}

// --- Vista "Base de datos": árbol desplegable Zona → Oficina → Nivel → Sección → Área (partida).
// Cada fila se despliega con un clic; las fotos de cualquier nivel se abren con un clic en su contador.
const fotosDeArea = a => a.fotos || [];
const fotosDeOficina = (b, ex) => { const p = (ex && ex.portada) || b.portada; return [...(p ? [p] : []), ...areasDe(b).flatMap(fotosDeArea), ...((ex && ex.jardines) || []), ...(b.jardines || []).flatMap(j => j.fotos || []), ...((b.techo && b.techo.fotos) || []), ...((ex && ex.techo) || [])]; };
const sangria = nivel => `calc(8px + ${nivel} * clamp(9px, 2.4vw, 18px))`; // sangría por nivel del árbol: menor en pantallas angostas
function FilaBD({ nivel, abierto, onToggle, icono, nombre, extra, detalle, oficinas, levantadas, partidas, fotos, onFotos, medida, fondo, color, peso, tam }) {
  const bc = { borderColor: '#EDF1F5' }, td = 'py-1.5 px-1.5 sm:px-2 border-b align-middle';
  const n = v => (v == null || v === '' || v === 0 ? <span style={{ color: BR.borde }}>—</span> : v);
  return (
    <tr className="cursor-pointer hover:bg-[#F3F6F9]" style={{ background: fondo || '#fff' }} onClick={onToggle}>
      <td className={td} style={{ ...bc, paddingLeft: sangria(nivel) }}>
        <div className="flex items-center gap-2 min-w-0">
          <button onClick={e => { e.stopPropagation(); onToggle(); }} aria-expanded={abierto} aria-label={(abierto ? 'Contraer ' : 'Desplegar ') + nombre} className={'font-black text-[13px] w-4 flex-none text-center transition-transform ' + (abierto ? 'rotate-90' : '')} style={{ color: BR.naranja }}>›</button>
          {icono}
          <span className="min-w-0 truncate max-w-[30vw] sm:max-w-[min(34vw,560px)]" style={{ color: color || BR.texto, fontWeight: peso || 600, fontSize: tam || 12.5 }} title={nombre}>{nombre}</span>
          {extra && <span className="hidden sm:contents">{extra}</span>}
        </div>
      </td>
      <td className={td + ' hidden lg:table-cell text-[11.5px]'} style={{ ...bc, color: BR.gris }}>{detalle || ''}</td>
      <td className={td + ' hidden md:table-cell text-right font-mono'} style={bc}>{n(oficinas)}</td>
      <td className={td + ' hidden md:table-cell text-right font-mono'} style={{ ...bc, color: BR.celeste }}>{n(levantadas)}</td>
      <td className={td + ' hidden md:table-cell text-right font-mono'} style={bc}>{n(partidas)}</td>
      <td className={td + ' text-right'} style={bc}>{fotos > 0 ? <button onClick={e => { e.stopPropagation(); onFotos(); }} title="Ver las fotos" aria-label={`Ver ${fotos} fotos de ${nombre}`} className="inline-flex rounded-full outline-none hover:opacity-80 focus-visible:ring-2 focus-visible:ring-[#00AEF0]"><Cam n={fotos} /></button> : <span style={{ color: BR.borde }}>—</span>}</td>
      <td className={td + ' text-right font-mono whitespace-nowrap'} style={bc}>{medida}</td>
    </tr>
  );
}
function VistaDatos({ list, q, filtros, onLimpiar, onFicha, inicial }) {
  const verFoto = useContext(FotoCtx); const { get } = useContext(ExtrasCtx);
  const [abiertos, setAbiertos] = useState(() => new Set());
  const modelo = useMemo(() => {
    const m = new Map();
    list.forEach(b => {
      const z = b.municipio || 'Sin zona';
      if (!m.has(z)) m.set(z, { nombre: z, oficinas: [], provincias: new Set(), lev: 0, m2: 0, n: 0, fotos: [] });
      const zz = m.get(z), fo = fotosDeOficina(b, get(b.codigo));
      zz.oficinas.push({ b, fotos: fo }); zz.provincias.add(b.provincia); if (b.estado === 'levantada') { zz.lev++; zz.m2 += b.m2 || 0; } zz.n += b.n || 0; zz.fotos.push(...fo);
    });
    return [...m.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  }, [list, get]);
  // Con un enlace directo (?vista=datos&open=249) se despliega la cadena hasta esa oficina.
  useEffect(() => {
    if (!inicial) return; const b = SUCURSALES.find(x => x.id === inicial); if (!b) return;
    setAbiertos(s => { const n = new Set(s); n.add('z:' + (b.municipio || 'Sin zona')); n.add('o:' + b.id); (b.groups || []).forEach((g, gi) => n.add(`g:${b.id}/${gi}`)); return n; });
  }, [inicial]);
  const esta = k => abiertos.has(k) || (!!q && k.startsWith('z:')); // con búsqueda activa las zonas se ven desplegadas
  const tg = k => setAbiertos(s => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const tgOficina = b => setAbiertos(s => { const n = new Set(s), k = 'o:' + b.id; if (n.has(k)) n.delete(k); else { n.add(k); (b.groups || []).forEach((g, gi) => n.add(`g:${b.id}/${gi}`)); } return n; });
  const desplegarTodo = () => setAbiertos(() => { const n = new Set(); modelo.forEach(z => { n.add('z:' + z.nombre); z.oficinas.forEach(({ b }) => { if (b.groups) { n.add('o:' + b.id); b.groups.forEach((g, gi) => { n.add(`g:${b.id}/${gi}`); g.sections.forEach((s, si) => n.add(`s:${b.id}/${gi}/${si}`)); }); } }); }); return n; });
  const contraerTodo = () => setAbiertos(new Set());
  const tot = { of: list.length, lev: list.filter(b => b.estado === 'levantada').length, n: list.reduce((t, b) => t + (b.n || 0), 0), fotos: modelo.reduce((t, z) => t + z.fotos.length, 0), m2: list.reduce((t, b) => t + (b.estado === 'levantada' ? b.m2 || 0 : 0), 0) };
  const m2 = v => (v ? <>{f2(v)}<i className="not-italic text-[9px] ml-0.5" style={{ color: BR.gris }}>m²</i></> : <span style={{ color: BR.borde }}>—</span>);
  const chip = (t, bg) => <span className="text-[10px] font-semibold px-1.5 rounded-full flex-none" style={{ color: BR.gris, background: bg, border: '1px solid ' + BR.borde }}>{t}</span>;
  const COLS = ['Zona › Oficina › Nivel › Sección › Área', 'Detalle', 'Oficinas', 'Levantadas', 'Partidas', 'Fotos', 'Medida'];
  const etq = (l, v) => <span><b className="font-semibold" style={{ color: BR.texto }}>{l}:</b> {v}</span>;
  return (
    <section className="bg-white rounded-xl max-w-[1400px] mx-auto" style={{ border: '1px solid ' + BR.borde }}>
      <div className="flex items-start justify-between gap-3 flex-wrap px-4 pt-3 pb-2">
        <div>
          <div className="font-black text-[15px]" style={{ color: BR.azul }}>Base de datos del programa</div>
          <div className="text-[11.5px]" style={{ color: BR.gris }}>Despliegue cada zona para ver sus oficinas y cada oficina levantada para llegar a sus niveles, secciones y áreas. Las fotos se abren con un clic en el contador; cada área muestra su detalle al desplegarla.</div>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap text-[11px] font-semibold" style={{ color: BR.gris }}>
          <span>{list.length} {list.length === 1 ? 'oficina' : 'oficinas'}</span>
          {filtros && <button onClick={onLimpiar} className="px-2 py-0.5 rounded-full" style={{ background: '#fff', border: '1px solid ' + BR.borde, color: BR.azul }}>Quitar filtros</button>}
          <button onClick={desplegarTodo} className="px-2.5 py-1 rounded-lg text-white" style={{ background: BR.azul }}>Desplegar todo</button>
          <button onClick={contraerTodo} className="px-2.5 py-1 rounded-lg" style={{ color: BR.azul, border: '1px solid ' + BR.borde }}>Contraer todo</button>
        </div>
      </div>
      <table className="w-full text-[12.5px]" style={{ borderCollapse: 'separate', borderSpacing: 0 }}>
        <thead className="sticky top-0 z-10"><tr style={{ background: BR.azul, color: '#fff' }}>{COLS.map((h, i) => <th key={h} className={'px-2 py-2 text-[10px] uppercase tracking-wider font-bold whitespace-nowrap ' + (i < 2 ? 'text-left' : 'text-right') + (i === 1 ? ' hidden lg:table-cell' : i >= 2 && i <= 4 ? ' hidden md:table-cell' : '')}>{i === 0 ? <><span className="sm:hidden">Zona › Oficina › Área</span><span className="hidden sm:inline">{h}</span></> : h}</th>)}</tr></thead>
        <tbody>
          {modelo.map(z => { const kz = 'z:' + z.nombre, az = esta(kz); return (
            <React.Fragment key={z.nombre}>
              <FilaBD nivel={0} abierto={az} onToggle={() => tg(kz)} nombre={z.nombre} extra={chip('Zona', '#fff')} detalle={`${z.provincias.size} ${z.provincias.size === 1 ? 'provincia' : 'provincias'}: ${[...z.provincias].join(', ')}`} oficinas={z.oficinas.length} levantadas={z.lev} partidas={z.n} fotos={z.fotos.length} onFotos={() => verFoto(z.fotos, 0, 'Zona ' + z.nombre)} medida={m2(z.m2)} fondo="#F7F9FB" color={BR.azul} peso={800} tam={13.5} />
              {az && z.oficinas.map(({ b, fotos }) => { const ko = 'o:' + b.id, ao = abiertos.has(ko), lev = b.estado === 'levantada', ex = get(b.codigo), p = ex.portada || b.portada; return (
                <React.Fragment key={b.id}>
                  <FilaBD nivel={1} abierto={ao} onToggle={() => tgOficina(b)} nombre={b.nombre}
                    icono={p /* eslint-disable-next-line @next/next/no-img-element */
                      ? <img src={p.thumb || p.src} alt="" className="w-6 h-6 rounded object-cover flex-none border" style={{ borderColor: BR.borde }} />
                      : <span className="w-6 h-6 rounded flex-none flex items-center justify-center text-[11px] font-black" style={{ background: ESTADO[b.estado].color, color: b.estado === 'pendiente' ? BR.azul : '#fff' }}>{b.nombre[0]}</span>}
                    extra={<span className="text-[11px] flex-none" style={{ color: BR.gris }}>Oficina {b.codigo}</span>} detalle={[tipoLabel(b.tipo), b.provincia].filter(Boolean).join(' · ')}
                    levantadas={<Badge estado={b.estado} />} partidas={b.n} fotos={fotos.length} onFotos={() => verFoto(fotos, 0, b.nombre)} medida={m2(lev ? b.m2 : 0)} />
                  {ao && <tr style={{ background: '#FBFCFD' }}><td colSpan={7} className="px-2 py-2 border-b" style={{ borderColor: '#EDF1F5', paddingLeft: sangria(2) }}>
                    <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[12px]" style={{ color: BR.gris, width: 0, minWidth: '100%' }}>
                      {etq('Dirección', b.direccion || '—')}{etq('Provincia', b.provincia)}{etq('Tipo', tipoLabel(b.tipo) || '—')}{etq('Levantamiento', lev ? (b.fecha_levantamiento || 'Completado') : b.estado === 'en_proceso' ? 'Fotos disponibles' : 'Sin levantamiento')}
                      {(b.docs || []).map(d => <a key={d.href} href={d.href} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()} className="font-semibold underline" style={{ color: BR.azul }}>{d.nombre}</a>)}
                      <span className="ml-auto flex items-center gap-2 flex-wrap">{lev && b.groups && <BotonCotizacion b={b} />}<button onClick={e => { e.stopPropagation(); onFicha(b.id); }} className="rounded-lg px-2.5 py-1 text-[11.5px] font-bold text-white" style={{ background: BR.azul }}>Ver ficha completa</button></span>
                    </div>
                  </td></tr>}
                  {ao && (b.groups || []).map((g, gi) => { const kg = `g:${b.id}/${gi}`, ag = abiertos.has(kg), fg = g.sections.flatMap(s => s.areas).flatMap(fotosDeArea); return (
                    <React.Fragment key={kg}>
                      <FilaBD nivel={2} abierto={ag} onToggle={() => tg(kg)} nombre={g.name} extra={chip('Nivel', '#F1F3F6')} detalle={g.desc || ''} partidas={g.n} fotos={fg.length} onFotos={() => verFoto(fg, 0, b.nombre + ' · ' + g.name)} medida={m2(g.m2)} color={BR.azul} peso={700} />
                      {ag && g.sections.map((s, si) => { const ks = `s:${b.id}/${gi}/${si}`, as = abiertos.has(ks), fs = s.areas.flatMap(fotosDeArea); return (
                        <React.Fragment key={ks}>
                          <FilaBD nivel={3} abierto={as} onToggle={() => tg(ks)} nombre={s.name} detalle={`${s.n} ${s.n === 1 ? 'partida' : 'partidas'}`} partidas={s.n} fotos={fs.length} onFotos={() => verFoto(fs, 0, b.nombre + ' · ' + s.name)} medida={m2(s.m2)} peso={700} />
                          {as && s.areas.map((a, ai) => { const ka = `a:${b.id}/${gi}/${si}/${ai}`, aa = abiertos.has(ka), u = a.m2 ? null : unidad(a), fa = fotosDeArea(a); return (
                            <React.Fragment key={ka}>
                              <FilaBD nivel={4} abierto={aa} onToggle={() => tg(ka)} nombre={u ? u.nombre : a.area} icono={<Dot tipo={a.tipo} />} detalle={a.tipo || 'Por definir'} fotos={fa.length} onFotos={() => verFoto(fa, 0, a.area)} medida={<Medida a={a} cls="font-mono text-[12.5px]" />} peso={500} />
                              {aa && <tr style={{ background: '#FBFCFD' }}><td colSpan={7} className="px-2 py-2.5 border-b" style={{ borderColor: '#EDF1F5', paddingLeft: sangria(4) }}><div className="max-w-[900px]" style={{ width: 0, minWidth: 'min(100%, 900px)' }}><DetalleArea a={a} /></div></td></tr>}
                            </React.Fragment>); })}
                        </React.Fragment>); })}
                    </React.Fragment>); })}
                </React.Fragment>); })}
            </React.Fragment>); })}
          {modelo.length === 0 && <tr><td colSpan={7} className="px-4 py-6 text-center text-[13px]" style={{ color: BR.gris }}>Ninguna oficina coincide con los filtros.</td></tr>}
          <tr style={{ background: '#EEF2F6' }}>
            <td className="py-2 px-2 font-bold" style={{ color: BR.azul, paddingLeft: 32 }}>Total</td>
            <td className="hidden lg:table-cell" />
            <td className="py-2 px-2 text-right font-mono font-bold hidden md:table-cell">{tot.of}</td>
            <td className="py-2 px-2 text-right font-mono font-bold hidden md:table-cell" style={{ color: BR.celeste }}>{tot.lev}</td>
            <td className="py-2 px-2 text-right font-mono font-bold hidden md:table-cell">{tot.n}</td>
            <td className="py-2 px-2 text-right font-mono font-bold">{tot.fotos}</td>
            <td className="py-2 px-2 text-right font-mono font-bold whitespace-nowrap" style={{ color: BR.azul }}>{m2(tot.m2)}</td>
          </tr>
        </tbody>
      </table>
    </section>
  );
}

// --- Formato de cotización por oficina (Excel generado en el navegador, ver lib/redSucursales/cotizacionXlsx.js):
// el mismo listado de partidas, cantidades y tipos de pintura para todos los oferentes; cada proveedor solo llena precios y observaciones.
function BotonCotizacion({ b }) {
  const [estado, setEstado] = useState('');
  const bajar = async e => {
    e.stopPropagation(); setEstado('Generando…');
    try { const { descargarCotizacion } = await import('../../lib/redSucursales/cotizacionXlsx'); await descargarCotizacion(datosCotizacion(b), hoyISO()); setEstado(''); }
    catch (err) { setEstado('No se pudo generar el archivo'); }
  };
  return (
    <span className="inline-flex items-center gap-2">
      <button onClick={bajar} disabled={estado === 'Generando…'} title="Descarga el listado de partidas con cantidades y tipos de pintura para que todos los proveedores coticen sobre lo mismo" className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-bold text-white disabled:opacity-60" style={{ background: BR.naranja }}>
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12" /><path d="m7 10 5 5 5-5" /><path d="M5 21h14" /></svg>Formato de cotización (Excel)
      </button>
      {estado && <span className="text-[11.5px]" style={{ color: estado === 'Generando…' ? BR.gris : '#B42318' }}>{estado}</span>}
    </span>
  );
}

// Selector de zonas con casillas: se pueden elegir varias; vacío = todas.
function SelectorZonas({ zonas, sel, onChange, total, className, style }) {
  const [open, setOpen] = useState(false);
  useEffect(() => { if (!open) return; const k = e => { if (e.key === 'Escape') setOpen(false); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [open]);
  const n = zonas.filter(z => sel.has(z[0])).reduce((t, z) => t + z[1].n, 0);
  const label = sel.size === 0 ? `Todas las zonas (${total})` : sel.size === 1 ? `${[...sel][0]} (${n})` : `${sel.size} zonas (${n})`;
  const toggle = z => { const s = new Set(sel); if (s.has(z)) s.delete(z); else s.add(z); onChange(s); };
  return (
    <div className="relative">
      <button onClick={() => setOpen(o => !o)} className={className + ' flex items-center gap-2'} style={style} aria-haspopup="listbox" aria-expanded={open}>{label}<span className="text-[10px]" style={{ color: BR.gris }}>▼</span></button>
      {open && <>
        <div className="fixed inset-0 z-20" onClick={() => setOpen(false)} />
        <div className="absolute left-0 z-30 mt-1 bg-white rounded-lg shadow-xl p-2 min-w-[250px] max-h-[70vh] overflow-y-auto" style={{ border: '1px solid ' + BR.borde }} role="listbox" aria-multiselectable="true">
          <div className="flex items-center justify-between px-1 pb-1.5 mb-1 border-b" style={{ borderColor: BR.borde }}>
            <button onClick={() => onChange(new Set())} className="text-[11px] font-bold" style={{ color: BR.azul }}>Todas las zonas</button>
            <button onClick={() => setOpen(false)} className="text-[11px] font-bold px-2 py-0.5 rounded text-white" style={{ background: BR.naranja }}>Listo</button>
          </div>
          {zonas.map(([z, v]) => (
            <label key={z} className="flex items-center gap-2 py-1 px-1 rounded cursor-pointer hover:bg-[#F7F9FB] text-[12.5px] font-semibold" style={{ color: BR.texto }}>
              <input type="checkbox" checked={sel.has(z)} onChange={() => toggle(z)} className="accent-[#264E72]" />{z}<span className="ml-auto text-[11px] font-normal" style={{ color: BR.gris }}>{v.n}</span>
            </label>))}
        </div></>}
    </div>
  );
}

// Descarga un CSV con BOM (abre directo en Excel). El código de oficina va como fórmula ="010" para conservar los ceros iniciales.
function descargarCSV(nombre, head, rows) {
  const csv = '﻿' + [head, ...rows].map(r => r.map(v => '"' + String(v ?? '').replace(/"/g, '""') + '"').join(',')).join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); a.download = nombre; a.click();
}
// Exportación para el banco: una fila por oficina.
function exportarCSV(list) {
  const head = ['Código', 'Oficina', 'Tipo', 'Zona', 'Provincia', 'Dirección', 'Levantamiento', 'Fecha', 'm² levantados', 'Partidas', 'Fotos'];
  const rows = list.map(b => [`="${b.codigo}"`, b.nombre, tipoLabel(b.tipo) || '', b.municipio || '', b.provincia, b.direccion || '', ESTADO[b.estado].label, b.fecha_levantamiento || '', b.estado === 'levantada' ? f2(b.m2).replace(/,/g, '') : '', b.n || '', fotosDeOficina(b).length || '']);
  descargarCSV('Programa Nacional de Pintura - Oficinas.csv', head, rows);
}
// Base de datos completa: una fila por partida (zona → oficina → nivel → sección → área, con tipo de pintura y medidas).
function exportarBaseDatos(list) {
  const head = ['Zona', 'Código', 'Oficina', 'Tipo de oficina', 'Provincia', 'Dirección', 'Levantamiento', 'Fecha', 'Nivel', 'Sección', 'Área / partida', 'Tipo de pintura', 'm²', 'ML', 'UND', 'Perímetro (m)', 'Altura (m)', 'Fotos', 'Observación'];
  const rows = [];
  list.forEach(b => {
    const base = [b.municipio || '', `="${b.codigo}"`, b.nombre, tipoLabel(b.tipo) || '', b.provincia, b.direccion || '', ESTADO[b.estado].label, b.fecha_levantamiento || ''];
    const partidas = (b.groups || []).flatMap(g => g.sections.flatMap(s => s.areas.map(a => [g.name, s.name, a])));
    if (!partidas.length) { rows.push([...base, '', '', '', '', '', '', '', '', '', fotosDeOficina(b).length || '', '']); return; }
    partidas.forEach(([g, s, a]) => {
      const u = a.m2 ? null : unidad(a), qty = u ? u.qty.replace(/,/g, '') : '';
      rows.push([...base, g, s, u ? u.nombre : a.area, a.tipo || '', a.m2 ? a.m2.toFixed(2) : '', u && u.ud === 'ML' ? qty : '', u && u.ud !== 'ML' ? qty : '', a.p == null ? '' : a.p, a.h == null ? '' : a.h, (a.fotos || []).length || '', a.obs || '']);
    });
  });
  descargarCSV('Programa Nacional de Pintura - Base de datos.csv', head, rows);
}

export default function RedSucursalesPage() {
  const [vista, setVista] = useState('tablero');
  const [zonasSel, setZonasSel] = useState(() => new Set()); const [estado, setEstado] = useState('Todos'); const [q, setQ] = useState(''); const [sel, setSel] = useState(null); const [open, setOpen] = useState(() => new Set());
  const [urlOpen, setUrlOpen] = useState(null); const [visor, setVisor] = useState(null); const [interno, setInterno] = useState(false);
  const [extras, setExtras] = useState({}); const [upload, setUpload] = useState(false); const [hoy, setHoy] = useState(null);
  const [mapaExpandido, setMapaExpandido] = useState(false); // el usuario puede volver a ampliar el mapa con una ficha abierta
  useEffect(() => { const d = new Date(); setHoy(new Date(d.getFullYear(), d.getMonth(), d.getDate())); }, []); // fecha de hoy (sin hora) fijada en el navegador para no desfasar el render del servidor
  const enEjecucion = useMemo(() => SUCURSALES.filter(b => b.ejecucion && !b.ejecucion.terminado), []); // solo durante la ejecución
  const estadosPresentes = useMemo(() => Object.entries(ESTADO).filter(([k]) => SUCURSALES.some(b => b.estado === k)), []);
  const listRef = useRef(null);
  const zonas = useMemo(() => {
    const m = {}; SUCURSALES.forEach(b => { const z = b.municipio || 'Sin zona'; m[z] = m[z] || { n: 0, lev: 0, m2: 0 }; m[z].n++; if (b.estado === 'levantada') { m[z].lev++; m[z].m2 += b.m2 || 0; } });
    return Object.entries(m).sort((a, b) => a[0].localeCompare(b[0], 'es'));
  }, []);
  const provs = useMemo(() => new Set(SUCURSALES.map(b => b.provincia)).size, []);
  const list = useMemo(() => {
    const qq = sinTildes(q.trim());
    return SUCURSALES.filter(b => (zonasSel.size === 0 || zonasSel.has(b.municipio)) && (estado === 'Todos' || (estado === 'con' ? b.estado !== 'pendiente' : b.estado === 'pendiente')) && (!qq || sinTildes([b.nombre, b.provincia, b.municipio, b.codigo, b.direccion, b.tipo].join(' ')).includes(qq)))
      .sort((a, b) => ESTADO[a.estado].orden - ESTADO[b.estado].orden || a.nombre.localeCompare(b.nombre, 'es'));
  }, [zonasSel, estado, q]);
  // Oficinas de las zonas elegidas: el mapa se encuadra en ellas (con "todas" vuelve al país completo).
  const foco = useMemo(() => (zonasSel.size ? SUCURSALES.filter(b => zonasSel.has(b.municipio)) : null), [zonasSel]);
  const levantadas = useMemo(() => SUCURSALES.filter(b => b.estado === 'levantada'), []);
  const cotizables = useMemo(() => levantadas.filter(b => b.groups && b.groups.length), [levantadas]); // oficinas con partidas para cotizar
  const nLev = levantadas.length, nFotos = SUCURSALES.reduce((t, b) => t + fotosDeOficina(b, extras[b.codigo]).length, 0); // mismo criterio que la base de datos y la ficha
  const nSinFachada = SUCURSALES.filter(b => b.estado !== 'pendiente' && !b.portada && !(extras[b.codigo] && extras[b.codigo].portada)).length;
  const pintTotal = useMemo(() => resumenPintura(levantadas), [levantadas]);
  // Lleva la ficha abierta al tope de la columna (la ficha pasa a tener prioridad sobre el mapa).
  const enfocarFicha = id => setTimeout(() => { const el = document.getElementById('c-' + id), c = listRef.current; if (el && c) c.scrollTo({ top: c.scrollTop + el.getBoundingClientRect().top - c.getBoundingClientRect().top - 8, behavior: 'smooth' }); }, 120);
  const seleccionar = (id, fromMap) => { setSel(id); setVista('mapa'); if (fromMap) { setOpen(o => new Set(o).add(id)); setMapaExpandido(false); enfocarFicha(id); } };
  // Fotos agregadas desde el portal (public/rs-fotos/<código>/extras.json) para las oficinas con levantamiento.
  const cargarExtras = useCallback(async codigo => {
    let j = {}; // sin extras.json (404) se guarda {} para no volver a pedirlo
    try { const r = await fetch(`/rs-fotos/${codigo}/extras.json`, { cache: 'no-store' }); if (r.ok) j = await r.json(); } catch { /* sin extras */ }
    setExtras(e => ({ ...e, [codigo]: j }));
  }, []);
  useEffect(() => {
    SUCURSALES.filter(b => b.estado !== 'pendiente').forEach(b => cargarExtras(b.codigo));
    fetch('/api/red-sucursales/foto').then(r => r.json()).then(j => setUpload(!!j.enabled)).catch(() => setUpload(false));
  }, [cargarExtras]);
  // ?open=<código|id> abre y enfoca una oficina al cargar (links compartibles). ?vista=mapa|datos abre esa vista. ?interno=1 muestra controles internos.
  useEffect(() => {
    const qs = new URLSearchParams(window.location.search); setInterno(qs.get('interno') === '1');
    const v = qs.get('vista'); if (v === 'mapa' || v === 'datos' || v === 'cotizaciones') setVista(v);
    const p = qs.get('open'); if (!p) return;
    const b = SUCURSALES.find(x => x.codigo === p || x.codigo === p.padStart(3, '0') || x.id === p || x.id === 'br-' + p); if (b) { setUrlOpen(b.id); cargarExtras(b.codigo); if (v === 'datos') setSel(b.id); else seleccionar(b.id, true); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const toggle = id => {
    const abre = !open.has(id);
    setOpen(o => { const n = new Set(o); if (abre) n.add(id); else n.delete(id); return n; }); setSel(id);
    if (abre) { setMapaExpandido(false); enfocarFicha(id); }
    const b = SUCURSALES.find(x => x.id === id); if (b && !extras[b.codigo]) cargarExtras(b.codigo);
  };
  const fichaActiva = open.size > 0 && !mapaExpandido; // con una ficha abierta el mapa se reduce y la ficha manda
  const verFoto = useCallback((fotos, i, titulo) => setVisor({ fotos, i, titulo }), []);
  const cerrar = useCallback(() => setVisor(null), []);
  const mover = useCallback(d => setVisor(v => v && { ...v, i: (v.i + d + v.fotos.length) % v.fotos.length }), []);
  // Los botones de subir/quitar fotos solo en modo interno (?interno=1) y con la API habilitada: el banco ve el espacio, no el control.
  const extrasApi = useMemo(() => ({ get: c => extras[c] || {}, reload: (c, j) => (j ? setExtras(e => ({ ...e, [c]: j })) : cargarExtras(c)), upload: upload && interno, hoy }), [extras, upload, interno, cargarExtras, hoy]);
  const irZona = z => { setZonasSel(new Set([z])); setEstado('Todos'); setVista('mapa'); };
  const input = 'bg-white text-[13px] font-semibold px-3 py-2 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-[#00AEF0]';
  const inputSt = { border: '1.5px solid ' + BR.borde, color: BR.texto };
  const th = 'py-1.5 px-2 text-[10px] uppercase tracking-wider font-bold border-b';

  return (
    <InternoCtx.Provider value={interno}><FotoCtx.Provider value={verFoto}><ExtrasCtx.Provider value={extrasApi}>
    <div className="min-h-screen flex flex-col" style={{ height: '100vh', background: BR.fondo, color: BR.texto, fontFamily: FONT }}>
      <header className="flex-none" style={{ background: BR.azul }}>
        <div className="px-5 py-2.5 flex items-center justify-between gap-4 flex-wrap" style={{ borderBottom: '3px solid ' + BR.naranja }}>
          <div className="flex items-center gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/rs-brand/logo-footer.png" alt="Banreservas" className="h-8" />
            <div className="hidden sm:block w-px h-8" style={{ background: 'rgba(255,255,255,.25)' }} />
            <div><div className="font-black text-[17px] leading-none text-white tracking-tight">Programa Nacional de Pintura</div><div className="text-[11.5px] font-semibold mt-0.5" style={{ color: '#BDCAD4' }}>Oficinas Comerciales · Gestión de Mantenimiento</div></div>
          </div>
          <nav className="flex items-center gap-1">
            {[['tablero', 'Tablero nacional'], ['mapa', 'Mapa y oficinas'], ['datos', 'Base de datos'], ['cotizaciones', 'Cotizaciones']].map(([k, l]) => (
              <button key={k} onClick={() => setVista(k)} className="text-[12.5px] font-bold px-3.5 py-1.5 rounded-lg transition-colors" style={vista === k ? { background: BR.naranja, color: '#fff' } : { color: '#fff', background: 'rgba(255,255,255,.08)' }}>{l}</button>))}
            {vista !== 'cotizaciones' && <button onClick={() => (vista === 'datos' ? exportarBaseDatos(list) : exportarCSV(vista === 'tablero' ? SUCURSALES : list))} className="text-[12.5px] font-bold px-3.5 py-1.5 rounded-lg ml-2" style={{ color: BR.azul, background: '#fff' }} title={vista === 'tablero' ? 'Exporta todas las oficinas (CSV para Excel)' : vista === 'datos' ? 'Exporta la base de datos de las oficinas filtradas: una fila por partida (CSV para Excel)' : 'Exporta las oficinas filtradas (CSV para Excel)'}>Exportar Excel</button>}
          </nav>
        </div>
        <div className="px-5 py-2.5 flex items-center gap-2.5 flex-wrap bg-white" style={{ borderBottom: '1px solid ' + BR.borde }}>
          <div className="flex gap-5 mr-2 flex-wrap gap-y-2">
            {[[SUCURSALES.length, 'Oficinas'], [zonas.length, 'Zonas'], [provs, 'Provincias'], [nLev, 'Levantadas'], [f0(TOTAL_M2), 'm² levantados'], [nFotos, 'Fotos']].map(([n, l]) => (
              <div key={l}><div className="font-mono font-bold text-[20px] leading-none" style={{ color: BR.azul }}>{n}</div><div className="text-[9.5px] tracking-[1.3px] uppercase font-semibold mt-0.5" style={{ color: BR.gris }}>{l}</div></div>))}
          </div>
          {(vista === 'mapa' || vista === 'datos') && <>
            <SelectorZonas zonas={zonas} sel={zonasSel} onChange={setZonasSel} total={SUCURSALES.length} className={input} style={inputSt} />
            <select value={estado} onChange={e => setEstado(e.target.value)} className={input} style={inputSt} aria-label="Filtrar por levantamiento">
              <option value="Todos">Todas las oficinas</option>
              <option value="con">Con levantamiento</option>
              <option value="sin">Sin levantamiento</option>
            </select>
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar oficina, código, zona, provincia…" className={input + ' min-w-[250px]'} style={inputSt} aria-label="Buscar oficina" type="search" />
          </>}
          <div className="ml-auto flex items-center gap-4 text-[11px] font-semibold flex-wrap" style={{ color: BR.gris }}>
            {estadosPresentes.map(([k, v]) => <span key={k} title={v.desc}><span className="inline-block w-[9px] h-[9px] rounded-full mr-1.5" style={{ background: v.color }} />{v.label}</span>)}
            {interno && nSinFachada > 0 && <span className="rounded px-2 py-0.5" style={{ background: '#FDE8E8', color: '#B42318', border: '1px solid #F5B5B5' }}>{nSinFachada} sin foto de fachada</span>}
          </div>
        </div>
      </header>

      {vista === 'tablero' ? (
        <main className="flex-1 min-h-0 overflow-y-auto px-5 py-4">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 max-w-[1400px] mx-auto">
            {enEjecucion.length > 0 && hoy && <section className="lg:col-span-3 bg-white rounded-xl p-4" style={{ border: '1px solid ' + BR.borde }}>
              <div className="flex items-end justify-between flex-wrap gap-2 mb-2"><div className="font-black text-[15px]" style={{ color: BR.azul }}>Trabajos en ejecución</div><div className="text-[11.5px]" style={{ color: BR.gris }}>Avance proyectado según el plazo de cada oficina frente al avance ejecutado reportado.</div></div>
              <table className="w-full text-[12.5px]">
                <thead><tr style={{ color: BR.gris }}>{['Oficina', 'Inicio', 'Fin programado', 'Día', 'Proyectado', 'Ejecutado', 'Diferencia'].map((h, i) => <th key={h} className={th + (i > 2 ? ' text-right' : ' text-left')} style={{ borderColor: BR.borde }}>{h}</th>)}</tr></thead>
                <tbody>{enEjecucion.map(b => { const c = calcEjecucion(b.ejecucion, hoy); const td = { borderColor: '#EDF1F5' }; return (
                  <tr key={b.id} className="hover:bg-[#F7F9FB] cursor-pointer" onClick={() => seleccionar(b.id, true)}>
                    <td className="py-1.5 px-2 font-semibold border-b" style={{ ...td, color: BR.azul }}>{b.nombre} <span className="font-normal" style={{ color: BR.gris }}>· {b.codigo}</span></td>
                    <td className="py-1.5 px-2 font-mono border-b" style={td}>{fmtFecha(c.inicio)}</td><td className="py-1.5 px-2 font-mono border-b" style={td}>{fmtFecha(c.fin)}</td>
                    <td className="py-1.5 px-2 text-right font-mono border-b" style={td}>{c.terminado ? 'Terminado' : c.iniciado ? `${c.transcurridos}/${c.dias}` : '—'}</td>
                    <td className="py-1.5 px-2 text-right border-b" style={td}><div className="flex items-center gap-2 justify-end"><span className="w-20 h-1.5 rounded overflow-hidden" style={{ background: '#E8EDF2' }}><span className="block h-full rounded" style={{ width: pct(c.proyectado), background: '#9FB0C0' }} /></span><span className="font-mono w-10 text-right">{pct(c.proyectado)}</span></div></td>
                    <td className="py-1.5 px-2 text-right border-b" style={td}><div className="flex items-center gap-2 justify-end"><span className="w-20 h-1.5 rounded overflow-hidden" style={{ background: '#E8EDF2' }}><span className="block h-full rounded" style={{ width: pct(c.ejecutado), background: BR.celeste }} /></span><span className="font-mono w-10 text-right font-bold" style={{ color: BR.azul }}>{pct(c.ejecutado)}</span></div></td>
                    <td className="py-1.5 px-2 text-right font-mono font-bold border-b" style={{ ...td, color: c.desvio >= 0 ? '#1F7A43' : '#B42318' }}>{c.desvio >= 0 ? '+' : ''}{Math.round(c.desvio * 100)} pts</td>
                  </tr>); })}</tbody>
              </table>
            </section>}
            <section className="lg:col-span-2 bg-white rounded-xl p-4" style={{ border: '1px solid ' + BR.borde }}>
              <div className="flex items-end justify-between flex-wrap gap-2 mb-2"><div className="font-black text-[15px]" style={{ color: BR.azul }}>Oficinas por zona</div><div className="text-[11.5px]" style={{ color: BR.gris }}>Seleccione una zona para ver sus oficinas en el mapa.</div></div>
              <table className="w-full text-[12.5px]">
                <thead><tr style={{ color: BR.gris }}>{['Zona', 'Oficinas', 'Levantadas', 'm² levantados'].map((h, i) => <th key={h} className={th + (i ? ' text-right' : ' text-left')} style={{ borderColor: BR.borde }}>{h}</th>)}</tr></thead>
                <tbody>
                  {zonas.map(([z, v]) => { const td = { borderColor: '#EDF1F5' }; return (
                    <tr key={z} className="hover:bg-[#F7F9FB] cursor-pointer" onClick={() => irZona(z)} title={'Ver oficinas de ' + z}>
                      <td className="py-1.5 px-2 font-semibold border-b" style={{ ...td, color: BR.azul }}>{z}</td>
                      <td className="py-1.5 px-2 text-right font-mono border-b" style={td}>{v.n}</td>
                      <td className="py-1.5 px-2 text-right font-mono border-b" style={{ ...td, color: v.lev ? BR.celeste : BR.borde }}>{v.lev}</td>
                      <td className="py-1.5 px-2 text-right font-mono border-b" style={{ ...td, color: v.m2 ? BR.texto : BR.borde }}>{v.m2 ? f2(v.m2) : '—'}</td>
                    </tr>); })}
                  <tr style={{ background: '#EEF2F6' }}><td className="py-1.5 px-2 font-bold" style={{ color: BR.azul }}>Total nacional</td><td className="py-1.5 px-2 text-right font-mono font-bold">{SUCURSALES.length}</td><td className="py-1.5 px-2 text-right font-mono font-bold">{nLev}</td><td className="py-1.5 px-2 text-right font-mono font-bold">{f2(TOTAL_M2)}</td></tr>
                </tbody>
              </table>
            </section>
            <div className="flex flex-col gap-4">
              <section className="bg-white rounded-xl p-4" style={{ border: '1px solid ' + BR.borde }}>
                <div className="font-black text-[15px] mb-0.5" style={{ color: BR.azul }}>Superficies levantadas</div>
                <div className="text-[11.5px] mb-2.5" style={{ color: BR.gris }}>Consolidado nacional por tipo de pintura ({nLev} {nLev === 1 ? 'oficina' : 'oficinas'}).</div>
                {pintTotal.length ? <TablaPintura rows={pintTotal} /> : <div className="text-[12.5px]" style={{ color: BR.gris }}>Sin superficies medidas todavía.</div>}
              </section>
              <section className="bg-white rounded-xl p-4" style={{ border: '1px solid ' + BR.borde }}>
                <div className="font-black text-[15px] mb-2" style={{ color: BR.azul }}>Oficinas levantadas</div>
                {levantadas.length ? levantadas.map(b => { const p = (extras[b.codigo] && extras[b.codigo].portada) || b.portada; return (
                  <button key={b.id} onClick={() => seleccionar(b.id, true)} className="w-full flex items-center gap-3 py-2 text-left border-b last:border-0 hover:bg-[#F7F9FB] rounded" style={{ borderColor: '#EDF1F5' }}>
                    {p /* eslint-disable-next-line @next/next/no-img-element */
                      ? <img src={p.thumb || p.src} alt={b.nombre} className="w-8 h-8 rounded-lg object-cover flex-none" />
                      : <span className="w-8 h-8 rounded-lg flex items-center justify-center font-black text-white text-[13px] flex-none" style={{ background: ESTADO.levantada.color }}>{b.nombre[0]}</span>}
                    <span className="flex-1 min-w-0"><span className="block font-bold text-[13px] truncate" style={{ color: BR.azul }}>{b.nombre}</span><span className="block text-[11px] truncate" style={{ color: BR.gris }}>Oficina {b.codigo} · {b.municipio}{b.fecha_levantamiento ? ' · ' + b.fecha_levantamiento : ''}</span></span>
                    <span className="font-mono text-[13px] flex-none" style={{ color: BR.texto }}>{f2(b.m2)} <i className="not-italic text-[9px]" style={{ color: BR.gris }}>m²</i></span>
                  </button>); }) : <div className="text-[12.5px]" style={{ color: BR.gris }}>Ninguna todavía.</div>}
              </section>
            </div>
          </div>
          <div className="text-center text-[10.5px] mt-5 mb-2" style={{ color: BR.gris }}>Programa Nacional de Pintura · Oficinas Comerciales · Banreservas</div>
        </main>
      ) : vista === 'cotizaciones' ? (
        <main className="flex-1 min-h-0 overflow-y-auto px-5 py-4">
          <div className="max-w-[1400px] mx-auto"><Cotizaciones oficinas={cotizables} /></div>
          <div className="text-center text-[10.5px] mt-5 mb-2" style={{ color: BR.gris }}>Programa Nacional de Pintura · Oficinas Comerciales · Banreservas</div>
        </main>
      ) : vista === 'datos' ? (
        <main className="flex-1 min-h-0 overflow-y-auto px-2.5 sm:px-5 pb-4">{/* sin padding superior: la cabecera fija de la tabla pega al borde */}
          <div className="h-4" />
          <VistaDatos list={list} q={q} filtros={!!(zonasSel.size || estado !== 'Todos' || q)} onLimpiar={() => { setZonasSel(new Set()); setEstado('Todos'); setQ(''); }} onFicha={id => seleccionar(id, true)} inicial={urlOpen} />
          <div className="text-center text-[10.5px] mt-5 mb-2" style={{ color: BR.gris }}>Programa Nacional de Pintura · Oficinas Comerciales · Banreservas</div>
        </main>
      ) : (
        <main className={'flex-1 grid grid-cols-1 min-h-0 transition-[grid-template-columns] duration-300 ' + (fichaActiva ? 'md:grid-cols-[minmax(230px,26%)_1fr]' : 'md:grid-cols-2')}>
          <div className={'transition-[height] duration-300 ' + (fichaActiva ? 'h-[150px] md:h-auto md:min-h-0' : 'min-h-[320px]')} style={{ borderRight: '1px solid ' + BR.borde }}>
            <Mapa sucursales={list} selId={sel} onSeleccionar={seleccionar} foco={foco} compacto={fichaActiva} expandido={mapaExpandido} onExpandir={open.size > 0 ? () => setMapaExpandido(e => !e) : null} />
          </div>
          <div ref={listRef} className="overflow-y-auto px-4 py-4">
            <div className="text-[11.5px] tracking-[1.5px] uppercase font-bold mb-3 flex items-center gap-2 flex-wrap" style={{ color: BR.gris }}>{list.length} {list.length === 1 ? 'oficina' : 'oficinas'}{zonasSel.size ? ' · ' + (zonasSel.size === 1 ? 'zona ' : 'zonas ') + [...zonasSel].join(', ') : ''}{estado === 'con' ? ' · con levantamiento' : estado === 'sin' ? ' · sin levantamiento' : ''}
              {(zonasSel.size || estado !== 'Todos' || q) ? <button onClick={() => { setZonasSel(new Set()); setEstado('Todos'); setQ(''); }} className="text-[10px] normal-case tracking-normal px-2 py-0.5 rounded-full" style={{ background: '#fff', border: '1px solid ' + BR.borde, color: BR.azul }}>Quitar filtros</button> : null}</div>
            {list.map(b => <Card key={b.id} b={b} sel={sel === b.id} open={open.has(b.id)} onToggle={() => toggle(b.id)} expandAll={urlOpen === b.id} />)}
          </div>
        </main>
      )}
      {visor && <Visor v={visor} onClose={cerrar} onMove={mover} />}
    </div>
    </ExtrasCtx.Provider></FotoCtx.Provider></InternoCtx.Provider>
  );
}
