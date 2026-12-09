// v8.108.0: «¿Lista para arrancar?» — lo que tiene que estar antes de que una obra aprobada o
// planificada arranque. Mismo cálculo en la tarjeta del kanban y en el Plan por maestro.
//
// Solo con datos que ya existen:
// - 📦 Material: salida de almacén en Odoo con la cotización (AL/OUT) o requisición del ERP
//   en ruta / entregada = listo; requisición abierta = pedido; nada = falta.
// - 💵 Anticipo: cobros de Odoo contra la cotización (pago suelto o factura cobrada) > 0.
//   Sites/Towers no lleva (contrato a crédito).
// Pendiente (sin dato todavía): carta de acceso, OC/respaldo, cliente confirmó la fecha.
// Un ítem cuya fuente no cargó (Odoo caído) no se muestra: mejor callar que marcar falta en falso.
// Odoo se consulta con prefijo (PG-C1225 ≠ ST-C1225); si las dos están por arrancar a la vez comparten
// número y se cruzan — hoy las secuencias están lejos (PG ~1300, ST ~5900).

import { diasEntre } from './planMaestros.js';

export const DIAS_ALERTA_ARRANQUE = 2; // Leo 9-dic-2026: 2 días antes del inicio
export const REQ_ENVIADA = ['en_ruta', 'entregada'];
export const REQ_ABIERTA = ['pendiente', 'preparando', 'lista'];
const ES_SITES = /sites|towers/i;
export const numRef = (ref) => String(ref || '').replace(/\D+/g, '');
export const ESTADOS_ARRANQUE = ['aprobado', 'planificado'];

/**
 * @param p        proyecto
 * @param fuentes  { reqs: [{estado}] | null, cobros: {porNumero} | null, salidas: {porNumero} | null }
 * @param inicio   resultado de fechaInicioObra(p, hoy) (o null)
 */
export function listaParaArrancar(p, { reqs = null, cobros = null, salidas = null } = {}, inicio = null, hoy) {
  if (!p || !ESTADOS_ARRANQUE.includes(p.estado)) return null;
  const n = numRef(p.referenciaOdoo);
  const items = [];

  // Sin las salidas de Odoo no se opina: casi todo el material sale por Odoo, no por requisición.
  if (salidas !== null) {
    const r = reqs || [];
    const salio = !!(salidas && n && (salidas[n]?.productos || []).length);
    const enviada = r.some(x => REQ_ENVIADA.includes(x.estado));
    const abierta = r.some(x => REQ_ABIERTA.includes(x.estado));
    const estado = salio || enviada ? 'ok' : abierta ? 'pedido' : 'falta';
    items.push({ k: 'material', icon: '📦', estado,
      texto: estado === 'ok' ? (salio ? 'Material: ya salió del almacén' : 'Material: requisición en ruta/entregada')
        : estado === 'pedido' ? 'Material: pedido, sin despachar' : 'Material: no se ha pedido' });
  }

  if (cobros !== null && !ES_SITES.test(p.cliente || '')) {
    const c = (n && cobros[n]) || null;
    const cobrado = c ? (Number(c.anticipos) || 0) + (Number(c.cobrado) || 0) : 0;
    const estado = cobrado > 0 ? 'ok' : 'falta';
    items.push({ k: 'anticipo', icon: '💵', estado,
      texto: estado === 'ok' ? 'Anticipo: hay cobros en Odoo' : 'Anticipo: sin cobros en Odoo' });
  }

  if (!items.length) return null;
  const listos = items.filter(i => i.estado === 'ok').length;
  const faltan = items.filter(i => i.estado !== 'ok');
  const dias = inicio?.fecha && hoy ? diasEntre(hoy, inicio.fecha) : null;
  // Bloqueada = le falta algo y arranca en ≤2 días (o su fecha ya pasó)
  const bloqueada = faltan.length > 0 && dias != null && dias <= DIAS_ALERTA_ARRANQUE;
  return { items, listos, total: items.length, faltan, lista: faltan.length === 0, bloqueada, dias };
}
