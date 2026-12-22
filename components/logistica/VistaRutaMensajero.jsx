'use client';

// v8.121.0: Ruta del mensajero — SOLO LECTURA (la pidió Leo para Lily).
// Muestra, por día, las paradas del mensajero, por dónde anduvo (GPS) y dónde está ahora.
// Mensajero = responsable de un vehículo tipo «motor» de la flota (sin nombres fijos: si
// cambia la persona, basta cambiar el responsable en Vehículos). Armar o editar la ruta
// sigue siendo en Rutas (admin / almacén); aquí no hay ningún botón que escriba.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, RefreshCw, ChevronLeft, ChevronRight, Bike } from 'lucide-react';
import * as db from '../../lib/db';
import { toast } from '../../lib/toast';
import { esViajeCancelado } from '../../lib/helpers/rutas';
import { reducirPuntos, sumarDias } from '../../lib/helpers/rutasOficina';
import { llamarApi } from './rutas/llamarApi';
import MapaRuta from './rutas/MapaRuta';
import ListaParadas from './rutas/ListaParadas';

const hoyRD = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santo_Domingo' }).format(new Date());
const hora = (iso) => iso ? new Date(iso).toLocaleTimeString('es-DO', { hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'America/Santo_Domingo' }) : null;
const diaLargo = (f) => new Date(f + 'T12:00:00').toLocaleDateString('es-DO', { weekday: 'long', day: 'numeric', month: 'long' });
const ESTADO = { planificado: 'Sin salir', en_curso: 'En la calle', completado: 'Terminada' };
const REFRESCO = 60 * 1000;
const nada = () => {};

export default function VistaRutaMensajero({ data }) {
  const [fecha, setFecha] = useState(hoyRD());
  const [viajes, setViajes] = useState([]);
  const [codigos, setCodigos] = useState({});
  const [gps, setGps] = useState([]);
  const [gpsFallo, setGpsFallo] = useState(false);
  const [recorrido, setRecorrido] = useState([]);
  const [loading, setLoading] = useState(true);
  const [viajeSel, setViajeSel] = useState(null);
  const pedido = useRef(0);

  const motores = useMemo(() => (data.vehiculos || []).filter(v => v.tipo === 'motor' && v.activo !== false), [data.vehiculos]);
  const idsMotor = useMemo(() => new Set(motores.map(v => v.id)), [motores]);
  const idsMensajero = useMemo(() => new Set(motores.map(v => v.responsableId).filter(Boolean)), [motores]);
  const esHoy = fecha === hoyRD();

  const recargar = async ({ silencioso = false } = {}) => {
    const mio = ++pedido.current;
    if (!silencioso) setLoading(true);
    try {
      const vs = (await db.listarViajes({ fecha }))
        .filter(v => !esViajeCancelado(v) && (idsMotor.has(v.vehiculoId) || idsMensajero.has(v.choferId)));
      const ids = [...new Set(vs.flatMap(v => v.paradas.map(p => p.requisicionId)).filter(Boolean))];
      const reqs = ids.length ? await db.listarRequisiciones({ ids }).catch(() => []) : [];
      if (mio !== pedido.current) return; // ya se pidió otra fecha
      setViajes(vs);
      setCodigos(Object.fromEntries(reqs.filter(r => r.codigo).map(r => [r.id, r.codigo])));
    } catch (e) { if (!silencioso) toast.error('No se pudo cargar la ruta: ' + (e?.message || e)); }
    if (mio === pedido.current) setLoading(false);
  };

  const viaje = viajes.find(v => v.id === viajeSel) || viajes[0] || null;
  // El motor de la ruta abierta; si ese día no hay ruta, el del mensajero (igual se ve dónde está).
  const motor = motores.find(m => m.id === viaje?.vehiculoId) || motores.find(m => m.responsableId === viaje?.choferId) || motores[0] || null;
  const motorId = motor?.gpsDeviceId ? motor.id : null;

  const cargarGps = async (vigente = () => true) => {
    if (!motorId || fecha > hoyRD()) { setRecorrido([]); setGps([]); setGpsFallo(false); return; }
    const [h, p] = await Promise.allSettled([
      llamarApi('GET', `/api/gps/historial?vehiculoId=${encodeURIComponent(motorId)}&fecha=${fecha}`),
      esHoy ? llamarApi('GET', '/api/gps/posiciones') : Promise.resolve({ dispositivos: [] }),
    ]);
    if (!vigente()) return;
    setGpsFallo(h.status === 'rejected' || p.status === 'rejected');
    if (h.status === 'fulfilled') setRecorrido(reducirPuntos(h.value?.puntos || []));
    if (p.status === 'fulfilled') setGps((p.value?.dispositivos || []).filter(d => String(d.id) === String(motor.gpsDeviceId)));
  };

  useEffect(() => {
    setViajes([]); recargar();
    if (!esHoy) return;
    const id = setInterval(() => recargar({ silencioso: true }), REFRESCO);
    return () => clearInterval(id);
    // eslint-disable-next-line
  }, [fecha, idsMotor, idsMensajero]);
  useEffect(() => {
    let vivo = true;
    setRecorrido([]); setGps([]);
    cargarGps(() => vivo);
    const id = esHoy ? setInterval(() => cargarGps(() => vivo), REFRESCO) : null;
    return () => { vivo = false; if (id) clearInterval(id); };
    // eslint-disable-next-line
  }, [fecha, motorId]);

  const nombreObra = (pid) => { const p = (data.proyectos || []).find(x => x.id === pid); return p ? ([p.referenciaOdoo, p.cliente || p.nombre].filter(Boolean).join(' · ') || pid) : pid; };
  const mensajero = viaje?.choferNombre || (data.personal || []).find(p => p.id === motor?.responsableId)?.nombre || '';
  const activas = (viaje?.paradas || []).filter(p => p.estado !== 'cancelada');
  const hechas = activas.filter(p => p.estado === 'completada').length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex-1 min-w-[220px]">
          <h1 className="text-2xl font-black flex items-center gap-2"><Bike className="w-6 h-6 text-red-500" /> Ruta del mensajero</h1>
          <div className="text-sm text-zinc-400">{[mensajero, motor && `${motor.marca} ${motor.modelo}`].filter(Boolean).join(' · ')}</div>
        </div>
        <div className="flex items-center gap-1">
          <button onClick={() => setFecha(sumarDias(fecha, -1))} aria-label="Día anterior" className="p-2 border border-zinc-700 rounded-card hover:border-zinc-500"><ChevronLeft className="w-4 h-4" /></button>
          <input type="date" value={fecha} onChange={e => e.target.value && setFecha(e.target.value)} className="bg-zinc-900 border border-zinc-700 rounded-card px-2 py-1.5 text-sm" />
          <button onClick={() => setFecha(sumarDias(fecha, 1))} aria-label="Día siguiente" className="p-2 border border-zinc-700 rounded-card hover:border-zinc-500"><ChevronRight className="w-4 h-4" /></button>
          {!esHoy && <button onClick={() => setFecha(hoyRD())} className="px-3 py-1.5 text-xs font-bold border border-zinc-700 rounded-card hover:border-zinc-500">Hoy</button>}
          <button onClick={() => { recargar(); cargarGps(); }} aria-label="Actualizar" className="p-2 border border-zinc-700 rounded-card hover:border-zinc-500"><RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /></button>
        </div>
      </div>

      {!motores.length && <div className="text-sm text-zinc-400">No hay ningún motor activo en Vehículos. Registra el motor con el mensajero como responsable.</div>}

      <div className="grid lg:grid-cols-[minmax(0,1fr)_400px] gap-4">
        <div className="min-w-0">
          <MapaRuta viaje={viaje} proyectos={data.proyectos || []} nombreObra={nombreObra} listas={[]} diligencias={[]}
            gpsUnidades={gps} vehiculos={data.vehiculos || []} recorrido={recorrido} puntoMapa={null} onMapClick={null} height={460} />
          {gpsFallo && <div className="text-xs text-amber-400 mt-2">El GPS no respondió ahora; las paradas sí están al día.</div>}
        </div>
        <div className="space-y-2 min-w-0">
          <div className="text-sm font-bold first-letter:uppercase">{diaLargo(fecha)}</div>
          {viajes.length > 1 && (
            <div className="flex gap-1 flex-wrap">
              {viajes.map((v, i) => <button key={v.id} onClick={() => setViajeSel(v.id)} className={`text-xs font-bold px-2.5 py-1 border rounded-card ${v.id === viaje?.id ? 'border-red-600 text-white bg-zinc-900' : 'border-zinc-700 text-zinc-400'}`}>Ruta {i + 1}</button>)}
            </div>
          )}
          {loading && !viaje ? <div className="flex items-center gap-2 text-sm text-zinc-400"><Loader2 className="w-4 h-4 animate-spin" /> Cargando…</div>
            : !viaje ? <div className="border border-dashed border-zinc-700 rounded-card p-5 text-center text-sm text-zinc-400">El mensajero no tiene ruta este día.</div>
              : <>
                <div className="text-xs text-zinc-400">
                  {[ESTADO[viaje.estado] || viaje.estado, `${hechas} de ${activas.length} paradas hechas`, hora(viaje.horaInicio) && `salió ${hora(viaje.horaInicio)}`, hora(viaje.horaFin) && `terminó ${hora(viaje.horaFin)}`].filter(Boolean).join(' · ')}
                </div>
                {viaje.paradas.length
                  ? <ListaParadas viaje={viaje} proyectos={data.proyectos || []} nombreObra={nombreObra} codigoReq={(id) => codigos[id] || null}
                      editable={false} puedeMarcar={false} gpsRevisado={!!viaje.gpsRevisadoAt} onReordenar={nada} onMarcarHecha={nada} onQuitar={nada} />
                  : <div className="border border-dashed border-zinc-700 rounded-card p-5 text-center text-sm text-zinc-400">La ruta está creada, pero todavía no tiene paradas.</div>}
              </>}
        </div>
      </div>
    </div>
  );
}
