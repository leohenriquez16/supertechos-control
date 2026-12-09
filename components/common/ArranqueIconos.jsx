'use client';
// v8.108.0: íconos de «¿Lista para arrancar?» (kanban y Plan por maestro).
// Verde = listo, ámbar = pedido, gris = falta; en rojo si arranca en ≤5 días y le falta algo.
import React from 'react';

const ARRANQUE_CLS = { ok: 'text-green-400', pedido: 'text-amber-400', falta: 'text-zinc-600 grayscale opacity-60' };
export default function ArranqueIconos({ a, className = '' }) {
  const titulo = a.items.map(i => (i.estado === 'ok' ? '✓ ' : '✗ ') + i.texto).join('\n') + (a.bloqueada ? `\nArranca ${a.dias < 0 ? 'con la fecha vencida' : a.dias === 0 ? 'hoy' : `en ${a.dias} día${a.dias === 1 ? '' : 's'}`} y le falta: ${a.faltan.map(i => i.k).join(', ')}` : '');
  return (
    <div className={`mt-1 flex items-center gap-1.5 text-[10px] ${className}`} title={titulo}>
      {a.items.map(i => <span key={i.k} className={`${ARRANQUE_CLS[i.estado]} ${i.estado === 'falta' && a.bloqueada ? '!opacity-100 !grayscale-0' : ''}`}>{i.icon}</span>)}
      <span className={`tabular-nums font-bold ${a.lista ? 'text-green-400' : a.bloqueada ? 'text-red-400' : 'text-zinc-500'}`}>
        {a.lista ? 'Lista' : a.bloqueada ? `Bloqueada · ${a.listos}/${a.total}` : `${a.listos}/${a.total}`}
      </span>
    </div>
  );
}

