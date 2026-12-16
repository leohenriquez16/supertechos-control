'use client';

// v8.19.5: PhotoCapture — captura y gestión de fotos para un campo del template.
//
// Asociación foto ↔ campo:
//   - photo_type = field.id (ej. 'exterior_pano', 'damage_detail')
//   - visit_id + area_id (null si es sección general) ubican la foto en el árbol.
//
// Subida: <input type="file" capture="environment"> → cámara nativa en móvil.
// Lista existentes con signed URLs (bucket privado).

import React, { useEffect, useRef, useState } from 'react';
import { Camera, Loader2, Trash2, AlertCircle, Image as ImageIcon, RotateCw } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { subirFotoSurvey, getSignedUrlFotoSurvey, girarFotoSurvey } from '../../lib/surveys';
import CamaraRafaga, { camaraEnVivoDisponible } from './CamaraRafaga'; // v8.97.0: varias fotos seguidas
import { pedirPermisoMovimiento } from '../../lib/helpers/orientacionCamara'; // v8.120.0: fotos derechas

// v8.94.0: fotos subiendo en este momento (en todo el formulario). El formulario no deja pausar ni cerrar
// mientras haya alguna: al salir, la subida se cortaría y la foto se perdería sin aviso.
let subidasEnCurso = 0;
export const fotosSubiendo = () => subidasEnCurso;

export default function PhotoCapture({ visitId, areaId = null, field, value, onChange }) {
  // value = array de objetos { id, storage_path, signedUrl?, caption?, is_critical? }
  const [items, setItems] = useState(Array.isArray(value) ? value : []);
  const [subiendo, setSubiendo] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);
  const [arrastrando, setArrastrando] = useState(false); // v8.25.25: drag&drop desde la computadora
  const inputRef = useRef(null);
  const camaraRef = useRef(null);
  const [rafaga, setRafaga] = useState(false); // v8.97.0
  const [progreso, setProgreso] = useState(null); // { hecho, total }
  const itemsRef = useRef(items);
  itemsRef.current = items;
  // v8.94.0: si la tarjeta se cerró mientras subía y la subida falla, el error no tiene dónde mostrarse: se avisa.
  const montadoRef = useRef(true);
  useEffect(() => () => { montadoRef.current = false; }, []);

  // Cargar fotos existentes asociadas a este field.id si aún no las tenemos
  useEffect(() => {
    let cancelado = false;
    (async () => {
      if (!visitId) return;
      try {
        const q = supabase
          .schema('surveys')
          .from('photos')
          .select('*')
          .eq('visit_id', visitId)
          .eq('photo_type', field.id);
        if (areaId) q.eq('area_id', areaId);
        else q.is('area_id', null);
        const { data, error } = await q.order('taken_at', { ascending: true });
        if (error) {
          if (!cancelado) setErrorMsg(error.message);
          return;
        }
        if (cancelado) return;
        // Resolver signed URLs en paralelo
        const conUrl = await Promise.all((data || []).map(async (p) => ({
          ...p,
          signedUrl: await getSignedUrlFotoSurvey(p.storage_path, 3600),
        })));
        if (!cancelado) {
          setItems(conUrl);
          onChange?.(conUrl);
        }
      } catch (e) {
        if (!cancelado) setErrorMsg(e?.message || String(e));
      }
    })();
    return () => { cancelado = true; };
  }, [visitId, areaId, field.id]);

  const handleArchivos = async (files) => {
    if (!files || files.length === 0) return;
    if (!visitId) {
      setErrorMsg('Falta visit_id. Inicia el levantamiento primero.');
      return;
    }
    setSubiendo(true);
    setErrorMsg(null);
    subidasEnCurso++;
    const nuevos = [];
    let fallidas = 0;
    try {
      const lista = Array.from(files).filter((f) => f.type?.startsWith('image/'));
      let hecho = 0;
      setProgreso({ hecho: 0, total: lista.length });
      for (const file of lista) {
        if (!file.type?.startsWith('image/')) continue;
        // v8.97.0: si una falla, las demás siguen subiendo y las que sí subieron no se pierden.
        try {
          const row = await subirFotoSurvey({
            visitId,
            areaId,
            file,
            photoType: field.id,
          });
          const signedUrl = await getSignedUrlFotoSurvey(row.storage_path, 3600);
          nuevos.push({ ...row, signedUrl });
          setProgreso({ hecho: ++hecho, total: lista.length });
        } catch (e) {
          fallidas++;
          console.warn('PhotoCapture subida:', e?.message || e);
        }
      }
      if (fallidas) {
        const msg = `No se ${fallidas === 1 ? 'pudo subir 1 foto' : `pudieron subir ${fallidas} fotos`}. Vuelve a tomarla${fallidas === 1 ? '' : 's'}.`;
        if (montadoRef.current) setErrorMsg(msg);
        else alert(`«${field.label || 'Fotos'}»: ${msg}`);
      }
    } finally {
      if (nuevos.length) {
        const merged = [...itemsRef.current, ...nuevos];
        itemsRef.current = merged;
        setItems(merged);
        onChange?.(merged);
      }
      subidasEnCurso = Math.max(0, subidasEnCurso - 1);
      setSubiendo(false);
      setProgreso(null);
      if (inputRef.current) inputRef.current.value = '';
      if (camaraRef.current) camaraRef.current.value = '';
    }
  };

  const eliminar = async (photo) => {
    if (!confirm('¿Eliminar esta foto?')) return;
    try {
      const { error: delErr } = await supabase
        .schema('surveys')
        .from('photos')
        .delete()
        .eq('id', photo.id);
      if (delErr) throw delErr;
      // No borramos del bucket — política UPDATE/DELETE solo admin en storage.
      // La fila de surveys.photos borrada hace que no se muestre.
      const filtrados = items.filter(p => p.id !== photo.id);
      setItems(filtrados);
      onChange?.(filtrados);
    } catch (e) {
      setErrorMsg(e?.message || String(e));
    }
  };

  // v8.120.0: «Girar» 90° horario. Se guarda en el ERP, así sale derecha en todo (PDF, plataforma del banco).
  const [girando, setGirando] = useState(null); // id de la foto que se está girando
  const girar = async (photo) => {
    if (girando) return;
    setGirando(photo.id);
    setErrorMsg(null);
    try {
      const row = await girarFotoSurvey(photo, 90);
      const signedUrl = await getSignedUrlFotoSurvey(row.storage_path, 3600);
      const nuevos = itemsRef.current.map((p) => (p.id === photo.id ? { ...p, ...row, signedUrl } : p));
      itemsRef.current = nuevos;
      setItems(nuevos);
      onChange?.(nuevos);
    } catch (e) {
      setErrorMsg(`No se pudo girar la foto: ${e?.message || e}`);
    } finally {
      setGirando(null);
    }
  };

  const minOk = !field.min || items.length >= field.min;
  const maxAlcanzado = field.max != null && items.length >= field.max;

  return (
    <div>
      <div className="flex items-center gap-1 mb-1">
        <span className="text-[11px] uppercase tracking-wider text-zinc-400 font-bold">
          {field.label}
        </span>
        {field.required && <span className="text-red-500 text-[11px]">*</span>}
        <span className="text-[10px] text-zinc-500 ml-1">
          {items.length}{field.max ? ` / ${field.max}` : ''}
        </span>
        {!minOk && (
          <span className="text-[10px] text-amber-400 ml-1 flex items-center gap-0.5">
            <AlertCircle className="w-3 h-3" /> mínimo {field.min}
          </span>
        )}
      </div>

      {/* Grid de previews */}
      {items.length > 0 && (
        <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 mb-2">
          {items.map(p => (
            <div key={p.id} className="relative group bg-zinc-900 border border-zinc-800 rounded-card aspect-square overflow-hidden">
              {p.signedUrl ? (
                <img src={p.signedUrl} alt={p.caption || ''} className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-zinc-600">
                  <ImageIcon className="w-6 h-6" />
                </div>
              )}
              <button
                onClick={() => eliminar(p)}
                className="absolute top-1 right-1 bg-black/70 hover:bg-red-700 text-white p-1 opacity-0 group-hover:opacity-100 transition-opacity"
                title="Eliminar"
              >
                <Trash2 className="w-3 h-3" />
              </button>
              {/* v8.120.0: siempre visible (en el iPad no hay «hover»). Cada toque gira 90° a la derecha. */}
              <button
                type="button"
                onClick={() => girar(p)}
                disabled={!!girando}
                className="absolute bottom-1 left-1 bg-black/70 hover:bg-blue-700 text-white p-1.5 rounded-full disabled:opacity-60"
                title="Girar a la derecha"
                aria-label="Girar foto a la derecha"
              >
                {girando === p.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <RotateCw className="w-4 h-4" />}
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Captura: cámara, galería/archivo y arrastrar (drag&drop) */}
      {!maxAlcanzado && (
        <div
          onDragOver={(e) => { e.preventDefault(); if (!subiendo) setArrastrando(true); }}
          onDragLeave={() => setArrastrando(false)}
          onDrop={(e) => { e.preventDefault(); setArrastrando(false); handleArchivos(e.dataTransfer.files); }}
          className={`w-full bg-zinc-900 border-2 border-dashed px-4 py-3 text-center transition-colors ${arrastrando ? 'border-red-500 bg-red-600/10' : 'border-zinc-700'} ${subiendo ? 'opacity-60' : ''}`}
        >
          <div className="grid grid-cols-2 gap-2 text-sm">
            {/* v8.97.0: «Cámara» abre la cámara en ráfaga (varias fotos y se suben juntas); sin soporte, la del teléfono */}
            <input ref={camaraRef} type="file" accept="image/*" capture="environment" multiple disabled={subiendo} onChange={(e) => handleArchivos(e.target.files)} className="hidden" />
            <button type="button" disabled={subiendo}
              onClick={() => { if (camaraEnVivoDisponible()) { pedirPermisoMovimiento(); setRafaga(true); } else camaraRef.current?.click(); }}
              className={`flex flex-col items-center justify-center gap-1.5 font-bold text-zinc-200 bg-zinc-950 border-2 border-zinc-700 hover:border-red-600 rounded-card py-5 ${subiendo ? 'cursor-wait' : 'cursor-pointer'}`}>
              <Camera className="w-7 h-7 text-red-500" /> Cámara
              <span className="text-[10px] font-normal text-zinc-500 -mt-1">varias seguidas</span>
            </button>
            <label className={`flex flex-col items-center justify-center gap-1.5 font-bold text-zinc-200 bg-zinc-950 border-2 border-zinc-700 hover:border-blue-500 rounded-card py-5 ${subiendo ? 'cursor-wait' : 'cursor-pointer'}`}>
              <input ref={inputRef} type="file" accept="image/*" multiple disabled={subiendo} onChange={(e) => handleArchivos(e.target.files)} className="hidden" />
              <ImageIcon className="w-7 h-7 text-blue-400" /> Galería / archivo
            </label>
          </div>
          <div className="text-[10px] text-zinc-500 mt-1.5 flex items-center justify-center gap-1">
            {subiendo ? <><Loader2 className="w-3 h-3 animate-spin text-red-500" /> {progreso && progreso.total > 1 ? `Subiendo ${Math.min(progreso.hecho + 1, progreso.total)} de ${progreso.total}…` : 'Subiendo…'}</> : 'o arrastra imágenes aquí (desde la computadora)'}
          </div>
          {field.required_labels && (
            <div className="text-[10px] text-zinc-500 mt-1">Sugeridas: {field.required_labels.join(', ')}</div>
          )}
        </div>
      )}

      {rafaga && (
        <CamaraRafaga
          titulo={field.label}
          maximo={field.max != null ? Math.max(0, field.max - items.length) : null}
          onCerrar={() => setRafaga(false)}
          onUsarNativa={() => { setRafaga(false); camaraRef.current?.click(); }}
          onListo={(files) => { setRafaga(false); handleArchivos(files); }}
        />
      )}

      {errorMsg && (
        <div className="mt-2 text-[11px] text-red-400">{errorMsg}</div>
      )}
    </div>
  );
}
