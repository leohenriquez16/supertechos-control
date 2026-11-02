'use client';
// Mapa de República Dominicana 100% offline: contorno real (GeoJSON embebido), sin tiles ni red.
// Celeste = levantada · naranja = fotos disponibles · gris = sin levantamiento. Misma proyección para el país y para cada oficina.
// Zoom: `foco` (lista de oficinas) encuadra el mapa en ellas (p. ej. la zona elegida); botones + / − / país completo,
// rueda del ratón y arrastre para moverse. El viewBox se anima con requestAnimationFrame.
import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import rdGeo from '../../lib/redSucursales/rd-geo.json';

// Identidad Banreservas: celeste = levantada · naranja = en proceso · gris azulado = pendiente.
const COLOR = { levantada: '#00AEF0', en_proceso: '#F89420', pendiente: '#9FB0C0' };
const f2 = v => Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const PAD = 26, VB_W = 1000, MIN_W = VB_W * 0.02; // MIN_W = zoom máximo (≈50×): una zona metro llena el encuadre

function buildProjection(geo) {
  let minLng = 999, minLat = 999, maxLng = -999, maxLat = -999;
  const scan = a => { if (typeof a[0] === 'number') { const [x, y] = a; if (x < minLng) minLng = x; if (x > maxLng) maxLng = x; if (y < minLat) minLat = y; if (y > maxLat) maxLat = y; } else a.forEach(scan); };
  geo.features.forEach(f => scan(f.geometry.coordinates));
  const cosLat = Math.cos(((minLat + maxLat) / 2) * Math.PI / 180);
  const S = (VB_W - 2 * PAD) / ((maxLng - minLng) * cosLat);
  const VB_H = (maxLat - minLat) * S + 2 * PAD;
  return { VB_H, project: (lng, lat) => [PAD + (lng - minLng) * cosLat * S, PAD + (maxLat - lat) * S] };
}
function toPaths(geo, project) {
  const out = [];
  for (const f of geo.features) {
    const polys = f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : [f.geometry.coordinates];
    for (const poly of polys) for (const ring of poly) {
      out.push(ring.map(([lng, lat], i) => { const [x, y] = project(lng, lat); return (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1); }).join(' ') + 'Z');
    }
  }
  return out;
}
// Mantiene la proporción del país y no deja salir el encuadre demasiado del mapa.
const clampVB = (vb, VB_H) => {
  const w = Math.min(VB_W, Math.max(MIN_W, vb.w)), h = w * VB_H / VB_W;
  return { x: Math.min(Math.max(vb.x, -w * 0.3), VB_W - w * 0.7), y: Math.min(Math.max(vb.y, -h * 0.3), VB_H - h * 0.7), w, h };
};
const fitBox = (pts, VB_H) => {
  if (!pts.length) return { x: 0, y: 0, w: VB_W, h: VB_H };
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  pts.forEach(([x, y]) => { if (x < x1) x1 = x; if (x > x2) x2 = x; if (y < y1) y1 = y; if (y > y2) y2 = y; });
  const w = Math.min(VB_W, Math.max((x2 - x1) * 1.4, (y2 - y1) * 1.4 * VB_W / VB_H, MIN_W)), h = w * VB_H / VB_W;
  return clampVB({ x: (x1 + x2) / 2 - w / 2, y: (y1 + y2) / 2 - h / 2, w, h }, VB_H);
};

export default function MapaRDOffline({ sucursales, selId, onSeleccionar, foco, compacto, expandido, onExpandir }) {
  const [hover, setHover] = useState(null);
  const { project, VB_H, paths } = useMemo(() => { const { project, VB_H } = buildProjection(rdGeo); return { project, VB_H, paths: toPaths(rdGeo, project) }; }, []);
  const FULL = useMemo(() => ({ x: 0, y: 0, w: VB_W, h: VB_H }), [VB_H]);
  const [vb, setVB] = useState(FULL);
  const vbRef = useRef(vb); vbRef.current = vb;
  const svgRef = useRef(null), boxRef = useRef(null), animRef = useRef(0), drag = useRef(null);
  const k = vb.w / VB_W; // factor para que puntos y trazos midan lo mismo en pantalla a cualquier zoom

  const irA = useCallback((target, ms = 420) => {
    cancelAnimationFrame(animRef.current);
    const from = vbRef.current, t0 = performance.now();
    const step = now => {
      const t = Math.min(1, (now - t0) / ms), e = 1 - Math.pow(1 - t, 3);
      setVB({ x: from.x + (target.x - from.x) * e, y: from.y + (target.y - from.y) * e, w: from.w + (target.w - from.w) * e, h: from.h + (target.h - from.h) * e });
      if (t < 1) animRef.current = requestAnimationFrame(step);
    };
    animRef.current = requestAnimationFrame(step);
  }, []);
  // Encuadre automático: cambia cuando cambia la selección de zonas (foco) → zona(s) elegidas o país completo.
  const focoKey = foco ? foco.map(s => s.id).join(',') : '';
  useEffect(() => {
    const pts = foco ? foco.filter(s => s.lat != null && s.lng != null).map(s => project(s.lng, s.lat)) : [];
    irA(pts.length ? fitBox(pts, VB_H) : FULL);
  }, [focoKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => cancelAnimationFrame(animRef.current), []);
  // Si el punto bajo el ratón desaparece de la lista (filtro), el tooltip no se queda colgado.
  useEffect(() => { if (hover && !sucursales.some(s => s.id === hover.s.id)) setHover(null); }, [sucursales, hover]);
  // Con una ficha abierta (mapa reducido) el encuadre se centra en esa oficina si quedó fuera de la vista.
  useEffect(() => {
    if (!compacto || !selId) return;
    const s = sucursales.find(x => x.id === selId); if (!s || s.lat == null) return;
    const [px, py] = project(s.lng, s.lat), v = vbRef.current, m = 0.08;
    const fuera = px < v.x + v.w * m || px > v.x + v.w * (1 - m) || py < v.y + v.h * m || py > v.y + v.h * (1 - m);
    if (fuera) irA(clampVB({ x: px - v.w / 2, y: py - v.h / 2, w: v.w, h: v.h }, VB_H));
  }, [selId, compacto]); // eslint-disable-line react-hooks/exhaustive-deps

  const svgPoint = (clientX, clientY) => { const svg = svgRef.current, pt = svg.createSVGPoint(); pt.x = clientX; pt.y = clientY; return pt.matrixTransform(svg.getScreenCTM().inverse()); };
  const zoomAt = useCallback((factor, p) => {
    cancelAnimationFrame(animRef.current);
    const v = vbRef.current, w = Math.min(VB_W, Math.max(MIN_W, v.w * factor)), r = w / v.w;
    const c = p || { x: v.x + v.w / 2, y: v.y + v.h / 2 };
    setVB(clampVB({ x: c.x - (c.x - v.x) * r, y: c.y - (c.y - v.y) * r, w, h: w * VB_H / VB_W }, VB_H));
  }, [VB_H]);
  // Rueda del ratón: listener no pasivo para poder evitar el scroll de la página.
  useEffect(() => {
    const svg = svgRef.current; if (!svg) return;
    const onWheel = e => { e.preventDefault(); zoomAt(Math.exp(e.deltaY * 0.0015), svgPoint(e.clientX, e.clientY)); };
    svg.addEventListener('wheel', onWheel, { passive: false }); return () => svg.removeEventListener('wheel', onWheel);
  }, [zoomAt]);
  // Arrastre para mover el encuadre (ratón o dedo). Un clic sin mover sigue seleccionando la oficina.
  const onPointerDown = e => { if (e.button != null && e.button !== 0) return; const a = svgRef.current.getScreenCTM().a; drag.current = { x: e.clientX, y: e.clientY, vb: vbRef.current, a, moved: false }; };
  const onPointerMove = e => {
    const d = drag.current; if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 4) return;
    d.moved = true; cancelAnimationFrame(animRef.current);
    setVB(clampVB({ x: d.vb.x - dx / d.a, y: d.vb.y - dy / d.a, w: d.vb.w, h: d.vb.h }, VB_H));
  };
  const onPointerUp = () => { const d = drag.current; drag.current = null; if (d && d.moved) setTimeout(() => { drag.current = null; }, 0); };
  const seleccionarDot = (s, e) => { if (drag.current && drag.current.moved) return; e.stopPropagation(); onSeleccionar && onSeleccionar(s.id, true); };
  const entrar = (s, e) => { const r = e.currentTarget.getBoundingClientRect(), c = boxRef.current.getBoundingClientRect(); setHover({ s, left: r.left + r.width / 2 - c.left, top: r.top - c.top }); };

  const conGeo = sucursales.filter(s => s.lat != null && s.lng != null);
  const pend = conGeo.filter(s => s.estado === 'pendiente'), proc = conGeo.filter(s => s.estado === 'en_proceso'), lev = conGeo.filter(s => s.estado === 'levantada');
  // Al acercar hay espacio: los puntos crecen en pantalla (hasta 2.5× los pendientes, 1.7× los levantados).
  const boost = Math.min(3, 1 + 0.8 * Math.log2(Math.max(1, 1 / k)));
  const dot = (s) => {
    const [cx, cy] = project(s.lng, s.lat); const isLev = s.estado !== 'pendiente'; const isSel = s.id === selId;
    const bb = isLev ? Math.min(boost, 1.8) : boost, r = (isLev ? 6.5 : 3.2) * k * bb;
    return (
      <g key={s.id} style={{ cursor: 'pointer' }} onPointerEnter={e => entrar(s, e)} onPointerLeave={() => setHover(null)} onClick={e => seleccionarDot(s, e)}>
        {isSel && <circle cx={cx} cy={cy} r={r + 6 * k * bb} fill="none" stroke="#F89420" strokeWidth={2.5 * k} />}
        <circle cx={cx} cy={cy} r={r + (isLev ? 2.2 : 1.2) * k * bb} fill="#ffffff" />
        <circle cx={cx} cy={cy} r={r} fill={COLOR[s.estado] || COLOR.pendiente} opacity={isLev ? 1 : 0.85} filter={isLev ? 'url(#rd-glow)' : undefined}>
          {(hover?.s.id === s.id || isSel) && <animate attributeName="r" from={r} to={r + 2 * k * bb} dur="0.7s" repeatCount="indefinite" />}
        </circle>
      </g>
    );
  };
  const zoomed = vb.w < VB_W - 0.5;
  const btn = (compacto ? 'w-7 h-7 text-[13px] ' : 'w-9 h-9 text-[16px] ') + 'rounded-lg bg-white font-black leading-none flex items-center justify-center shadow-sm disabled:opacity-40';
  const btnSt = { color: '#264E72', border: '1px solid #D5DDE5' };

  return (
    <div ref={boxRef} className="relative w-full h-full flex items-center justify-center p-3 select-none" style={{ background: '#F7F9FB', touchAction: 'none' }}>
      <svg ref={svgRef} viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} className="w-full" style={{ maxHeight: '100%', cursor: drag.current ? 'grabbing' : 'grab' }}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onPointerLeave={onPointerUp}>
        <defs><filter id="rd-glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation={4 * k} result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter></defs>
        {paths.map((d, i) => <path key={i} d={d} fill="#E3E9EF" stroke="#264E72" strokeWidth={1.1 * k} strokeLinejoin="round" />)}
        {pend.map(dot)}{lev.map(dot)}{proc.map(dot)}
      </svg>
      <div className={'absolute flex z-10 ' + (compacto ? 'top-2 right-2 flex-row gap-1' : 'top-3 right-3 flex-col gap-1.5')}>
        {onExpandir && <button onClick={onExpandir} className={btn} style={btnSt} title={expandido ? 'Reducir el mapa' : 'Ampliar el mapa'} aria-label={expandido ? 'Reducir el mapa' : 'Ampliar el mapa'}>{expandido ? '⤡' : '⤢'}</button>}
        <button onClick={() => zoomAt(0.6)} className={btn} style={btnSt} title="Acercar" aria-label="Acercar">+</button>
        <button onClick={() => zoomAt(1 / 0.6)} className={btn} style={btnSt} title="Alejar" aria-label="Alejar" disabled={!zoomed}>−</button>
        <button onClick={() => irA(FULL)} className={btn + (compacto ? ' text-[9px]' : ' text-[11px]')} style={btnSt} title="Ver todo el país" aria-label="Ver todo el país" disabled={!zoomed}>RD</button>
      </div>
      {!compacto && zoomed && foco && foco.length > 0 && <div className="absolute bottom-3 left-3 text-[10.5px] font-semibold px-2 py-1 rounded-md bg-white/90" style={{ color: '#63666A', border: '1px solid #D5DDE5' }}>Encuadre: {foco.length} {foco.length === 1 ? 'oficina' : 'oficinas'} · arrastra para mover, rueda para acercar</div>}
      {hover && (
        <div className="absolute pointer-events-none bg-white rounded-lg shadow-xl px-3 py-2 z-10" style={{ border: '1px solid #D5DDE5', left: hover.left, top: hover.top, transform: 'translate(-50%, -110%)', minWidth: 200, color: '#212529' }}>
          <div className="text-[9px] uppercase tracking-wider" style={{ color: '#63666A' }}>{hover.s.codigo ? 'Oficina ' + hover.s.codigo + ' · ' : ''}{hover.s.municipio || hover.s.provincia}</div>
          <div className="text-sm font-black" style={{ color: '#264E72' }}>{hover.s.nombre}</div>
          <div className="text-[11px] mt-0.5 font-semibold" style={{ color: hover.s.estado === 'levantada' ? '#0089BD' : hover.s.estado === 'en_proceso' ? '#C66F0C' : '#63666A' }}>
            {hover.s.estado === 'levantada' ? f2(hover.s.m2) + ' m² · ' + hover.s.n + ' partidas' : hover.s.estado === 'en_proceso' ? hover.s.fotos + ' fotos · medición en curso' : 'Sin levantamiento'}
          </div>
        </div>
      )}
    </div>
  );
}
