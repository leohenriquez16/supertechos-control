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
// Odoo se consulta con prefijo y las llaves lo llevan (PG-C1225 ≠ ST-C1225). Se miran la cotización
// original y sus sub-cotizaciones. Si una fuente no cargó, la obra nunca sale «Lista».

import { diasEntre } from './planMaestros.js';
import { refsDeObra } from './refsObra.js';
import { claveCotizacion } from './requisiciones.js';

export const DIAS_ALERTA_ARRANQUE = 2; // Leo 9-dic-2026: 2 días antes del inicio
export const REQ_ENVIADA = ['en_ruta', 'entregada'];
export const REQ_ABIERTA = ['pendiente', 'preparando', 'lista'];
const ES_SITES = /sites|towers/i;
export const numRef = (ref) => String(ref || '').replace(/\D+/g, '');
export const ESTADOS_ARRANQUE = ['aprobado', 'planificado'];

/**
 * @param p        proyecto
 * @param fuentes  { reqs: [{estado}] | null, cobros: {porClave} | null, salidas: {porClave} | null }
 *                 (llaves con prefijo, ej. 'ST5442' — /api/odoo/... con prefijo=1)
 * @param inicio   resultado de fechaInicioObra(p, hoy) (o null)
 */
export function listaParaArrancar(p, { reqs = null, cobros = null, salidas = null } = {}, inicio = null, hoy) {
  if (!p || !ESTADOS_ARRANQUE.includes(p.estado)) return null;
  // La original y sus sub-cotizaciones (el anticipo o el material pueden ir contra cualquiera)
  const claves = refsDeObra(p).map(claveCotizacion).filter(Boolean);
  if (!claves.length) return null; // sin cotización no hay cómo consultar Odoo: callar
  const items = [];
  const esSites = ES_SITES.test(p.cliente || '');

  if (salidas !== null) {
    const salio = claves.some(k => (salidas[k]?.productos || []).length);
    const r = reqs || [];
    const enviada = r.some(x => REQ_ENVIADA.includes(x.estado));
    const abierta = r.some(x => REQ_ABIERTA.includes(x.estado));
    // Sin requisiciones cargadas solo se puede afirmar «ya salió»; «falta» sería en falso
    if (salio || reqs !== null) {
      const estado = salio || enviada ? 'ok' : abierta ? 'pedido' : 'falta';
      items.push({ k: 'material', icon: '📦', estado,
        texto: estado === 'ok' ? (salio ? 'Material: ya salió del almacén' : 'Material: requisición en ruta/entregada')
          : estado === 'pedido' ? 'Material: pedido, sin despachar' : 'Material: no se ha pedido' });
    }
  }

  if (cobros !== null && !esSites) {
    const cobrado = claves.reduce((s, k) => s + (Number(cobros[k]?.anticipos) || 0) + (Number(cobros[k]?.cobrado) || 0), 0);
    const estado = cobrado > 0 ? 'ok' : 'falta';
    items.push({ k: 'anticipo', icon: '💵', estado,
      texto: estado === 'ok' ? 'Anticipo: hay cobros en Odoo' : 'Anticipo: sin cobros en Odoo' });
  }

  if (!items.length) return null;
  // ¿Se pudo revisar todo lo que aplica? Si una fuente no cargó, nunca se declara «Lista».
  const completo = items.some(i => i.k === 'material') && (esSites || items.some(i => i.k === 'anticipo'));
  const listos = items.filter(i => i.estado === 'ok').length;
  const faltan = items.filter(i => i.estado !== 'ok');
  const dias = inicio?.fecha && hoy ? diasEntre(hoy, inicio.fecha) : null;
  // Bloqueada = le falta algo y arranca en ≤2 días (o su fecha ya pasó)
  const bloqueada = faltan.length > 0 && dias != null && dias <= DIAS_ALERTA_ARRANQUE;
  return { items, listos, total: items.length, faltan, lista: faltan.length === 0 && completo, completo, bloqueada, dias };
}
