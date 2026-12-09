'use client';

// v8.107.0: Plan por maestro (reemplaza el Plan de Obras por obra, que no se usaba: 1 de 135
// obras activas tenía fecha de entrega). Una fila por maestro: lo que tiene en ejecución con su
// fin estimado (m² pendientes ÷ ritmo real del sistema), su cola con la fecha de inicio que le
// toca, y «Libre desde». A la derecha, las aprobadas sin maestro (más viejas arriba): se asignan
// y la fecha estimada de inicio se llena sola — esa es la que se le comunica al cliente.
// Cálculo en lib/helpers/planMaestros.js.

import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Calendar, X, Save, ChevronDown, ChevronRight } from 'lucide-react';
import * as db from '../../lib/db';
import { calcAvanceProyecto } from '../../lib/helpers/calculos';
import { hoyRD, fechaCorta } from '../../lib/helpers/fechaInicioObra';
import { planificarMaestros, inicioSiAsigno, finHabil, diasEntre, sumarDias, FACTOR_RITMO, esLaborable, FERIADOS } from '../../lib/helpers/planMaestros';
import { listaParaArrancar } from '../../lib/helpers/listaArranque';
import { fechaInicioObra } from '../../lib/helpers/fechaInicioObra';
import { useFuentesArranque, fuentesDe, fuentesCompletas } from '../../lib/hooks/useFuentesArranque';
import ArranqueIconos from '../common/ArranqueIconos';
import { FAMILIAS, CORTO, familiasDeObra, experienciaMaestros, aptitud, especialidades } from '../../lib/helpers/familiasSistema';

const DIAS_SEM = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const MESES_L = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const diaSem = (f) => new Date(f + 'T12:00:00Z').getUTCDay();
const primeroDeMes = (f) => f.slice(0, 8) + '01';
const sumarMeses = (f, n) => { const [a, m] = f.split('-').map(Number); const d = new Date(Date.UTC(a, m - 1 + n, 1)); return d.toISOString().slice(0, 10); };
// v8.107.0: escalas de la línea de tiempo — Semana (día a día), Mes (calendario), 8 semanas (panorama)
const ESCALAS = {
  semana: { label: 'Semana', inicio: (f) => lunesDe(f), dias: () => 7, mover: (f, n) => sumarDias(f, 7 * n), paso: 'sem' },
  mes: { label: 'Mes', inicio: (f) => primeroDeMes(f), dias: (d) => diasEntre(d, sumarMeses(d, 1)), mover: (f, n) => sumarMeses(f, n), paso: 'mes' },
  ocho: { label: '8 semanas', inicio: (f) => lunesDe(f), dias: () => 56, mover: (f, n) => sumarDias(f, 28 * n), paso: '4 sem' },
};
const lunesDe = (f) => { const d = new Date(f + 'T12:00:00Z'); return sumarDias(f, -((d.getUTCDay() + 6) % 7)); };
const fmtM2 = (n) => Math.round(n).toLocaleString('es-DO');

export default function PlanMaestros({ usuario, data, onVolver, onVerProyecto, onRecargar }) {
  const hoy = hoyRD();
  // v8.109.1: al volver de una obra, el plan queda en la misma vista y fecha
  const guardado = (() => { try { return JSON.parse(sessionStorage.getItem('planMaestros.vista') || 'null'); } catch { return null; } })();
  const [escala, setEscala] = useState(guardado?.escala && ESCALAS[guardado.escala] ? guardado.escala : 'mes');
  const [desde, setDesde] = useState(guardado?.desde || primeroDeMes(hoy));
  useEffect(() => { try { sessionStorage.setItem('planMaestros.vista', JSON.stringify({ escala, desde })); } catch {} }, [escala, desde]);
  const E = ESCALAS[escala];
  const cambiarEscala = (k) => { setEscala(k); setDesde(ESCALAS[k].inicio(hoy)); };
  const [asignando, setAsignando] = useState(null); // { p, maestroId }
  const [guardando, setGuardando] = useState(false);
  const [verSites, setVerSites] = useState(false);
  const [verParadas, setVerParadas] = useState(false);
  const [arrastrando, setArrastrando] = useState(null);

  const plan = useMemo(() => planificarMaestros({
    proyectos: data.proyectos || [], reportes: data.reportes || [], personal: data.personal || [], hoy,
    avanceDe: (p) => {
      const s = data.sistemas?.[p.sistema];
      try { return s ? calcAvanceProyecto(p, data.reportes || [], s, data.sistemas).porcentaje : 0; } catch { return 0; }
    },
  }), [data.proyectos, data.reportes, data.personal, data.sistemas, hoy]);

  // v8.108.0: ¿lista para arrancar? (mismo cálculo que la tarjeta del kanban)
  const fuentes = useFuentesArranque(data.proyectos);
  const arranqueDe = (p) => listaParaArrancar(p, fuentesDe(fuentes, p), fechaInicioObra(p, hoy), hoy);

  // v8.109.0: experiencia de cada maestro por familia (del historial de obras)
  const exp = useMemo(() => experienciaMaestros(data.proyectos || [], data.sistemas || {}), [data.proyectos, data.sistemas]);
  // v8.108.0: capacidad contra demanda
  const resumen = useMemo(() => {
    const activos = plan.maestros.filter(m => m.activo);
    const fin4 = sumarDias(hoy, 27);
    let habiles4 = 0; for (let i = 0; i < 28; i++) if (esLaborable(sumarDias(hoy, i))) habiles4++;
    let ocupados = 0;
    const ocupDe = {};
    for (const m of activos) {
      let o = 0;
      for (const b of [...m.enCurso, ...m.cola]) {
        const a = b.ini > hoy ? b.ini : hoy, z = b.fin < fin4 ? b.fin : fin4;
        for (let d = a; d <= z; d = sumarDias(d, 1)) if (esLaborable(d)) o++;
      }
      ocupDe[m.id] = Math.min(o, habiles4); ocupados += ocupDe[m.id];
    }
    // v8.109.0: por familia — la ocupación global esconde si sobra gente de una familia y falta de otra
    const porFamilia = Object.keys(FAMILIAS).map(f => {
      const aptos = activos.filter(m => (exp[m.id] || {})[f] > 0);
      const cola = plan.porAsignar.filter(x => familiasDeObra(x.p, data.sistemas).includes(f));
      const dias = cola.reduce((s, x) => s + x.dias, 0);
      const ocup = aptos.length ? Math.round(aptos.reduce((s, m) => s + ocupDe[m.id], 0) / (aptos.length * habiles4) * 100) : null;
      const libres = aptos.filter(m => !m.enCurso.length && !m.cola.length);
      return { f, aptos, ocup, obras: cola.length, dias, semanas: aptos.length ? dias / aptos.length / 6 : null, libres };
    }).filter(r => r.aptos.length || r.obras);
    const libresSinObra = activos.filter(m => !m.enCurso.length && !m.cola.length);
    const diasPorAsignar = plan.porAsignar.reduce((s, x) => s + x.dias, 0);
    const m2PorAsignar = plan.porAsignar.reduce((s, x) => s + x.m2Pendientes, 0);
    const n = Math.max(1, activos.length);
    return {
      ocupacion: Math.round((ocupados / Math.max(1, habiles4 * n)) * 100),
      libresSinObra, diasPorAsignar, m2PorAsignar,
      semanasCola: diasPorAsignar / n / 6, nActivos: activos.length, porFamilia,
    };
  }, [plan, hoy, exp, data.sistemas]);
  const textoArranque = (p) => { const a = arranqueDe(p); return !a ? '' : a.lista ? ' · ✅ lista' : a.bloqueada ? ` · 🚫 falta ${a.faltan.map(i => i.k).join(' y ')}` : ` · ${a.listos}/${a.total} listo`; };
  const sinDatosOdoo = !!fuentes && !fuentesCompletas(fuentes);
  const bloqueadas = fuentes ? (data.proyectos || []).filter(p => !p.archivado && arranqueDe(p)?.bloqueada) : null;

  const total = E.dias(desde);
  const hasta = sumarDias(desde, total - 1);
  // Marcas de la cabecera: cada día en Semana; cada lunes (y el 1ro) en Mes y 8 semanas
  const marcas = Array.from({ length: total }, (_, i) => sumarDias(desde, i))
    .filter((f, i) => escala === 'semana' || i === 0 || diaSem(f) === 1)
    .map(f => ({ f, left: (diasEntre(desde, f) / total) * 100,
      label: escala === 'semana' ? `${DIAS_SEM[diaSem(f)]} ${Number(f.slice(8))}` : fechaCorta(f, hoy) }));
  // domingos y feriados sombreados (v8.108.0: feriados en ámbar)
  const domingos = escala === 'ocho' ? [] : Array.from({ length: total }, (_, i) => sumarDias(desde, i)).filter(f => !esLaborable(f));
  const tituloVentana = escala === 'mes' ? `${MESES_L[Number(desde.slice(5, 7)) - 1]} ${desde.slice(0, 4)}` : `${fechaCorta(desde, hoy)} – ${fechaCorta(hasta, hoy)}`;
  const pos = (ini, fin) => {
    const a = Math.max(0, diasEntre(desde, ini)), b = Math.min(total, diasEntre(desde, fin) + 1);
    if (b <= 0 || a >= total) return null;
    return { left: `${(a / total) * 100}%`, width: `${Math.max(1.2, ((b - a) / total) * 100)}%` };
  };
  const hoyPct = (diasEntre(desde, hoy) / total) * 100;
  const nombreObra = (p) => p.cliente || p.nombre || p.referenciaOdoo;
  const refObra = (p) => p.referenciaProyecto || (p.nombre && p.nombre !== p.cliente ? p.nombre : '');
  // v8.107.0: la barra dice qué obra es — ref + cliente arriba, ref de la obra y dato abajo
  // funciones (no componentes): definidas en el render, como componente se remontarían en cada render
  const etiqueta = (p, dato) => (
    <span className="block leading-[13px]">
      <span className="block truncate"><span className="font-mono opacity-80">{p.referenciaOdoo}</span> · {nombreObra(p)}</span>
      <span className="block truncate font-normal opacity-80">{[refObra(p), dato].filter(Boolean).join(' · ')}</span>
    </span>
  );
  const paradasTot = plan.maestros.reduce((s, m) => s + m.paradas.length, 0);
  const maestroSel = asignando ? plan.maestros.find(m => m.id === asignando.maestroId) : null;
  const iniSel = maestroSel ? inicioSiAsigno(maestroSel, asignando.p, hoy) : null;
  const finSel = maestroSel ? finHabil(iniSel, asignando.dias || 1) : null;

  const guardar = async () => {
    if (!maestroSel) { alert('Escoge el maestro.'); return; }
    setGuardando(true);
    try {
      await db.asignarMaestroProyecto(asignando.p.id, maestroSel.id, iniSel);
      setAsignando(null);
      await onRecargar?.();
    } catch (e) { alert('Error: ' + (e?.message || e)); }
    setGuardando(false);
  };

  const abrirAsignar = (item, maestroId = '') => setAsignando({ p: item.p, dias: item.dias, maestroId });

  const tarjetaCola = (item) => (
    <button key={item.p.id} draggable onDragStart={() => setArrastrando(item)} onDragEnd={() => setArrastrando(null)}
      onClick={() => abrirAsignar(item)}
      className="w-full text-left bg-zinc-950 border border-zinc-800 hover:border-blue-500 rounded-card px-2.5 py-1.5">
      <div className="text-[10px] font-mono text-zinc-500">{item.p.referenciaOdoo}</div>
      <div className="text-xs font-bold truncate">{nombreObra(item.p)}</div>
      {refObra(item.p) && <div className="text-[10px] text-zinc-400 truncate">{refObra(item.p)}</div>}
      {familiasDeObra(item.p, data.sistemas).length > 0 && <div className="text-[10px] text-sky-300/80 truncate">{familiasDeObra(item.p, data.sistemas).map(f => FAMILIAS[f]).join(' + ')}</div>}
      {arranqueDe(item.p) && <ArranqueIconos a={arranqueDe(item.p)} className="!mt-0.5" />}
      <div className={`text-[10px] tabular-nums ${item.diasEsperando > 30 ? 'text-red-400' : item.diasEsperando > 15 ? 'text-amber-400' : 'text-zinc-500'}`}>
        {item.diasEsperando} días esperando · {fmtM2(item.m2Pendientes)} m² · ~{item.dias} día{item.dias === 1 ? '' : 's'}
      </div>
    </button>
  );

  return (
    <div className="p-4 md:p-6 space-y-4">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          {onVolver && <button onClick={onVolver} className="text-zinc-500 hover:text-white"><ArrowLeft className="w-4 h-4" /></button>}
          <div>
            <h1 className="text-2xl font-black flex items-center gap-2"><Calendar className="w-6 h-6 text-blue-400" /> Plan por maestro</h1>
            <div className="text-[11px] text-zinc-500">Cuándo se libera cada maestro y cuándo arranca cada obra · fechas estimadas</div>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="flex border border-zinc-700 rounded-card overflow-hidden mr-1">
            {Object.entries(ESCALAS).map(([k, v]) => (
              <button key={k} onClick={() => cambiarEscala(k)} className={`text-xs font-bold px-3 py-1.5 ${escala === k ? 'bg-blue-600 text-white' : 'text-zinc-300 hover:bg-zinc-800'}`}>{v.label}</button>
            ))}
          </div>
          <button onClick={() => setDesde(E.mover(desde, -1))} className="border border-zinc-700 hover:border-blue-500 text-zinc-300 text-xs font-bold px-3 py-1.5 rounded-card">← {E.paso}</button>
          <button onClick={() => setDesde(E.inicio(hoy))} className="border border-zinc-700 hover:border-blue-500 text-zinc-300 text-xs font-bold px-3 py-1.5 rounded-card">Hoy</button>
          <button onClick={() => setDesde(E.mover(desde, 1))} className="border border-zinc-700 hover:border-blue-500 text-zinc-300 text-xs font-bold px-3 py-1.5 rounded-card">{E.paso} →</button>
        </div>
      </div>

      {/* v8.108.0: capacidad contra demanda */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
        <div className="bg-zinc-900 border border-zinc-800 rounded-card px-3 py-2">
          <div className="text-[10px] uppercase tracking-wider text-zinc-500 font-bold">Por asignar</div>
          <div className="text-lg font-black tabular-nums">{plan.porAsignar.length} obras · {fmtM2(resumen.m2PorAsignar)} m²</div>
          <div className="text-[10px] text-zinc-500">~{resumen.diasPorAsignar} días de trabajo · {resumen.semanasCola.toFixed(1)} sem. repartidas entre {resumen.nActivos} maestros{plan.sites.length ? ` · + ${plan.sites.length} Sites` : ''}</div>
        </div>
        <div className={`bg-zinc-900 border rounded-card px-3 py-2 ${resumen.libresSinObra.length ? 'border-amber-600/60' : 'border-zinc-800'}`} title={resumen.libresSinObra.map(m => m.nombre).join('\n')}>
          <div className="text-[10px] uppercase tracking-wider text-zinc-500 font-bold">Maestros sin obra</div>
          <div className={`text-lg font-black tabular-nums ${resumen.libresSinObra.length ? 'text-amber-400' : ''}`}>{resumen.libresSinObra.length}</div>
          <div className="text-[10px] text-zinc-500 truncate">{resumen.libresSinObra.length ? resumen.libresSinObra.map(m => `${m.nombre.split(' ')[0]}${especialidades(exp, m.id).length ? ' · ' + especialidades(exp, m.id).map(f => CORTO[f]).join('/') : ''}`).join(', ') : 'Todos tienen obra'}</div>
        </div>
        <div className="bg-zinc-900 border border-zinc-800 rounded-card px-3 py-2">
          <div className="text-[10px] uppercase tracking-wider text-zinc-500 font-bold">Ocupación próximas 4 semanas</div>
          <div className={`text-lg font-black tabular-nums ${resumen.ocupacion < 60 ? 'text-amber-400' : resumen.ocupacion > 95 ? 'text-red-400' : 'text-green-400'}`}>{resumen.ocupacion}%</div>
          <div className="text-[10px] text-zinc-500">promedio de todos · abajo, por familia de sistema</div>
        </div>
        <div className={`bg-zinc-900 border rounded-card px-3 py-2 ${bloqueadas?.length ? 'border-red-600/60' : 'border-zinc-800'}`} title={(bloqueadas || []).map(p => `${p.referenciaOdoo} · ${p.cliente}`).join('\n')}>
          <div className="text-[10px] uppercase tracking-wider text-zinc-500 font-bold">Bloqueadas por arrancar</div>
          <div className={`text-lg font-black tabular-nums ${bloqueadas?.length ? 'text-red-400' : ''}`}>{bloqueadas ? bloqueadas.length : '…'}</div>
          <div className="text-[10px] text-zinc-500 truncate">{bloqueadas == null ? 'Cargando material y anticipos…' : sinDatosOdoo ? '⚠ No cargaron los datos de Odoo: este número puede estar incompleto' : bloqueadas.length ? bloqueadas.map(p => p.referenciaOdoo).join(', ') : 'Arrancan en ≤2 días con todo listo'}</div>
        </div>
      </div>

      {/* v8.109.0: capacidad por familia de sistema */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-card px-3 py-2 overflow-x-auto">
        <table className="w-full text-[11px] tabular-nums">
          <thead><tr className="text-[10px] uppercase tracking-wider text-zinc-500 text-left">
            <th className="font-bold py-1">Familia</th><th className="font-bold">Maestros que la hacen</th><th className="font-bold">Ocupados 4 sem.</th>
            <th className="font-bold">Por asignar</th><th className="font-bold">Semanas de cola</th><th className="font-bold">Lectura</th>
          </tr></thead>
          <tbody>
            {resumen.porFamilia.map(r => {
              const lectura = !r.aptos.length ? { t: 'Nadie la ha hecho', c: 'text-red-400' }
                : r.semanas > 4 ? { t: 'Falta gente', c: 'text-red-400' }
                : r.libres.length && !r.obras ? { t: 'Sobra gente: no hay obras', c: 'text-amber-400' }
                : r.libres.length && r.obras ? { t: 'Hay libres: asignar', c: 'text-amber-400' }
                : { t: 'Bien', c: 'text-green-400' };
              return (
                <tr key={r.f} className="border-t border-zinc-800">
                  <td className="py-1 font-bold">{FAMILIAS[r.f]}</td>
                  <td className="text-zinc-300" title={r.aptos.map(m => `${m.nombre} · ${(exp[m.id] || {})[r.f]} obras`).join('\n')}>{r.aptos.length}{r.libres.length ? <span className="text-amber-400"> · {r.libres.length} sin obra</span> : null}</td>
                  <td className={r.ocup == null ? 'text-zinc-600' : r.ocup < 60 ? 'text-amber-400' : r.ocup > 95 ? 'text-red-400' : 'text-green-400'}>{r.ocup == null ? '—' : `${r.ocup}%`}</td>
                  <td className="text-zinc-300">{r.obras ? `${r.obras} obra${r.obras === 1 ? '' : 's'} · ~${r.dias} días` : '—'}</td>
                  <td className="text-zinc-300">{r.semanas == null ? '—' : r.semanas.toFixed(1)}</td>
                  <td className={`font-bold ${lectura.c}`}>{lectura.t}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="text-[10px] text-zinc-600 mt-1">Un maestro cuenta en cada familia que ha hecho (sale del historial de obras). Silicona sobre Lona cuenta también como lona. Semanas de cola = días por asignar ÷ maestros de esa familia ÷ 6.</div>
      </div>

      <div className="flex gap-4 items-start flex-col xl:flex-row">
        {/* Línea de tiempo por maestro */}
        <div className="flex-1 min-w-0 bg-zinc-900 border border-zinc-800 rounded-card p-3 overflow-x-auto">
          <div className="min-w-[760px]">
            <div className="flex border-b border-zinc-800 pb-1 mb-1">
              <div className="w-[170px] shrink-0 text-[10px] text-zinc-500 font-bold uppercase">Maestro <span className="normal-case font-normal">· {tituloVentana}</span></div>
              <div className="flex-1 relative h-4">
                {marcas.map(m => <div key={m.f} className={`absolute text-[10px] font-bold whitespace-nowrap ${m.f === hoy ? 'text-red-400' : 'text-zinc-500'}`} style={{ left: `${m.left}%` }}>{m.label}</div>)}
              </div>
            </div>
            {plan.maestros.map(m => {
              const atrasado = m.cola.some(c => c.vencida || c.choque);
              const libreHoy = m.libreDesde <= hoy;
              return (
                <div key={m.id} className={`flex items-stretch border-b border-zinc-800/60 ${arrastrando ? 'hover:bg-blue-950/40' : ''}`}
                  onDragOver={e => { if (arrastrando) e.preventDefault(); }}
                  onDrop={e => { e.preventDefault(); if (arrastrando) abrirAsignar(arrastrando, m.id); setArrastrando(null); }}>
                  <div className="w-[170px] shrink-0 py-1.5 pr-2">
                    <div className="text-xs font-bold truncate">{m.nombre}</div>
                    <div className={`text-[10px] tabular-nums ${atrasado ? 'text-red-400 font-bold' : libreHoy ? 'text-green-400' : 'text-zinc-500'}`}>
                      {atrasado ? 'Atrasado · ' : ''}{libreHoy ? 'Libre hoy' : `Libre ${fechaCorta(m.libreDesde, hoy)}`}
                    </div>
                    {m.paradas.length > 0 && <div className="text-[10px] text-amber-400" title={m.paradas.map(p => p.referenciaOdoo).join(', ')}>⏸ {m.paradas.length} parada{m.paradas.length === 1 ? '' : 's'}</div>}
                  </div>
                  <div className="flex-1 relative min-h-[48px]">
                    {domingos.map(f => <div key={f} title={FERIADOS.has(f) ? 'Feriado' : undefined} className={`absolute top-0 bottom-0 ${FERIADOS.has(f) ? 'bg-amber-500/10' : 'bg-zinc-800/40'}`} style={{ left: `${(diasEntre(desde, f) / total) * 100}%`, width: `${100 / total}%` }} />)}
                    {marcas.map(mk => <div key={mk.f} className="absolute top-0 bottom-0 w-px bg-zinc-800" style={{ left: `${mk.left}%` }} />)}
                    {hoyPct >= 0 && hoyPct <= 100 && <div className="absolute top-0 bottom-0 w-px bg-red-500/60 z-10" style={{ left: `${hoyPct}%` }} />}
                    {m.enCurso.map(c => { const s = pos(c.ini, c.fin); return s && (
                      <button key={c.p.id} onClick={() => onVerProyecto?.(c.p)} style={s}
                        title={`${c.p.referenciaOdoo} ${nombreObra(c.p)} · ${Math.round(c.pct)}% · faltan ${fmtM2(c.m2Pendientes)} m² · fin estimado ${fechaCorta(c.fin, hoy)}`}
                        className="absolute top-1.5 h-[34px] rounded-card bg-blue-600/80 border border-blue-400 text-white text-[10px] font-bold px-1.5 text-left overflow-hidden hover:brightness-125">
                        {etiqueta(c.p, `${Math.round(c.pct)}% · fin ${fechaCorta(c.fin, hoy)}`)}
                      </button>); })}
                    {m.cola.map(c => { const s = pos(c.ini, c.fin); return s && (
                      <button key={c.p.id} onClick={() => onVerProyecto?.(c.p)} style={s}
                        title={`${c.p.referenciaOdoo} ${nombreObra(c.p)} · ${fmtM2(c.m2Pendientes)} m² · inicio estimado ${fechaCorta(c.ini, hoy)}${c.choque ? ` · tenía fecha ${fechaCorta(c.plan, hoy)} pero el maestro no se libera hasta entonces` : ''}${c.vencida ? ` · su fecha (${fechaCorta(c.plan, hoy)}) ya pasó` : ''}`}
                        className={`absolute top-1.5 h-[34px] rounded-card border border-dashed text-[10px] font-bold px-1.5 text-left overflow-hidden hover:brightness-125 ${c.vencida || c.choque ? 'border-red-500 bg-red-950/50 text-red-300' : 'border-zinc-500 bg-zinc-800/60 text-zinc-200'}`}>
                        {etiqueta(c.p, `inicia ${fechaCorta(c.ini, hoy)}${textoArranque(c.p)}`)}
                      </button>); })}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="flex items-center gap-3 flex-wrap text-[10px] text-zinc-500 mt-2">
            <span><span className="inline-block w-3 h-3 rounded-sm bg-blue-600/80 align-middle mr-1" />En ejecución (fin estimado)</span>
            <span><span className="inline-block w-3 h-3 rounded-sm border border-dashed border-zinc-500 align-middle mr-1" />En cola (inicio estimado)</span>
            <span><span className="inline-block w-3 h-3 rounded-sm border border-dashed border-red-500 bg-red-950/50 align-middle mr-1" />Vencida o choca</span>
            <span className="ml-auto">Ritmo: mediana real de cada sistema (últimos 6 meses) × {FACTOR_RITMO} · lunes a sábado · las paradas no ocupan</span>
          </div>
        </div>

        {/* Por asignar */}
        <div className="w-full xl:w-[290px] shrink-0 space-y-3">
          <div className="bg-zinc-900 border border-zinc-800 rounded-card p-3">
            <div className="text-[11px] tracking-widest uppercase font-bold text-amber-400 mb-1">Por asignar ({plan.porAsignar.length})</div>
            <div className="text-[10px] text-zinc-500 mb-2">Las más viejas arriba. Arrástrala a un maestro o tócala para asignar.</div>
            <div className="space-y-1.5">
              {plan.porAsignar.length === 0 && <div className="text-xs text-zinc-500">Nada por asignar.</div>}
              {plan.porAsignar.map(tarjetaCola)}
            </div>
          </div>
          {plan.sites.length > 0 && (
            <div className="bg-zinc-900 border border-zinc-800 rounded-card p-3">
              <button onClick={() => setVerSites(v => !v)} className="w-full flex items-center justify-between text-[11px] tracking-widest uppercase font-bold text-zinc-300">
                <span>Sites ({plan.sites.length}) · {fmtM2(plan.sites.reduce((s, x) => s + x.m2Pendientes, 0))} m²</span>
                {verSites ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
              </button>
              <div className="text-[10px] text-zinc-500 mt-1">Se programan en bloque desde Programas; aquí se pueden asignar una a una.</div>
              {verSites && <div className="space-y-1.5 mt-2">{plan.sites.map(tarjetaCola)}</div>}
            </div>
          )}
          {paradasTot > 0 && (
            <div className="bg-zinc-900 border border-amber-800/50 rounded-card p-3">
              <button onClick={() => setVerParadas(v => !v)} className="w-full flex items-center justify-between text-[11px] tracking-widest uppercase font-bold text-amber-400">
                <span>⏸ Paradas ({paradasTot})</span>
                {verParadas ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
              </button>
              <div className="text-[10px] text-zinc-500 mt-1">No ocupan al maestro en el plan. Para que cuenten, ponles fecha de reanudación o ciérralas.</div>
              {verParadas && (
                <div className="space-y-1 mt-2">
                  {plan.maestros.flatMap(m => m.paradas.map(p => (
                    <button key={p.id} onClick={() => onVerProyecto?.(p)} className="w-full text-left text-[11px] text-zinc-300 hover:text-white truncate">
                      <span className="font-mono text-zinc-500">{p.referenciaOdoo}</span> {nombreObra(p)}{refObra(p) ? ` · ${refObra(p)}` : ''} <span className="text-zinc-500">· {m.nombre.split(' ')[0]}</span>
                    </button>
                  )))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Asignar maestro */}
      {asignando && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4" onClick={() => setAsignando(null)}>
          <div className="bg-zinc-900 border-2 border-blue-600 rounded-card p-4 w-full max-w-sm space-y-3" onClick={e => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[10px] font-mono text-zinc-500">{asignando.p.referenciaOdoo}</div>
                <div className="text-sm font-black truncate">{nombreObra(asignando.p)}</div>
                {refObra(asignando.p) && <div className="text-[11px] text-zinc-400 truncate">{refObra(asignando.p)}</div>}
              </div>
              <button onClick={() => setAsignando(null)} className="text-zinc-500 hover:text-white"><X className="w-4 h-4" /></button>
            </div>
            <label className="text-[11px] text-zinc-400 block">Maestro
              <select value={asignando.maestroId} onChange={e => setAsignando({ ...asignando, maestroId: e.target.value })}
                className="w-full bg-zinc-950 border border-zinc-700 rounded-card px-2 py-2 text-sm mt-1">
                <option value="">— Escoge —</option>
                {(() => {
                  // v8.109.0: arriba los que han hecho las familias de esta obra; abajo, aparte, los que no
                  const fams = familiasDeObra(asignando.p, data.sistemas);
                  const op = (m) => { const a = aptitud(exp, m.id, fams); return (
                    <option key={m.id} value={m.id}>{m.nombre} · {m.libreDesde <= hoy ? 'libre hoy' : `libre ${fechaCorta(m.libreDesde, hoy)}`}{fams.length ? ' · ' + a.detalle.map(d => `${d.obras} obra${d.obras === 1 ? '' : 's'} de ${CORTO[d.f]}`).join(', ') : ''}</option>); };
                  const activos = plan.maestros.filter(m => m.activo);
                  if (!fams.length) return activos.map(op);
                  const si = activos.filter(m => aptitud(exp, m.id, fams).apto), no = activos.filter(m => !aptitud(exp, m.id, fams).apto);
                  return <>
                    <optgroup label={`Han hecho ${fams.map(f => FAMILIAS[f]).join(' + ')}`}>{si.map(op)}</optgroup>
                    <optgroup label="⚠ Nunca la han hecho">{no.map(op)}</optgroup>
                  </>;
                })()}
              </select>
            </label>
            {maestroSel && !aptitud(exp, maestroSel.id, familiasDeObra(asignando.p, data.sistemas)).apto && (
              <div className="bg-amber-950/40 border border-amber-700/60 text-amber-300 rounded-card p-2 text-[11px]">⚠ {maestroSel.nombre.split(' ')[0]} nunca ha hecho {familiasDeObra(asignando.p, data.sistemas).filter(f => !((exp[maestroSel.id] || {})[f] > 0)).map(f => FAMILIAS[f]).join(' ni ')} con nosotros.</div>
            )}
            {maestroSel && (
              <div className="bg-zinc-950 border border-zinc-800 rounded-card p-2.5 text-xs space-y-0.5">
                <div>Inicio estimado: <span className="font-bold text-sky-400">{fechaCorta(iniSel, hoy)}</span></div>
                <div className="text-zinc-500">Terminaría aprox. el {fechaCorta(finSel, hoy)} (~{asignando.dias || 1} día{(asignando.dias || 1) === 1 ? '' : 's'} de trabajo)</div>
                <div className="text-zinc-500">Queda guardada como fecha estimada de inicio de la obra.</div>
              </div>
            )}
            <button onClick={guardar} disabled={guardando || !maestroSel} className="w-full bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-black uppercase py-2.5 rounded-card flex items-center justify-center gap-1.5">
              <Save className="w-3.5 h-3.5" /> {guardando ? 'Guardando…' : 'Asignar'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
