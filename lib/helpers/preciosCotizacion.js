// v8.119.0: precio de venta por m² de cada área = el de SU línea en la cotización de Odoo
// (price_subtotal ÷ cantidad: con el descuento aplicado y sin ITBIS). Nunca el precio de
// catálogo del sistema ni el promedio del contrato.
//
// Empareja cada área con una línea: misma cantidad (±1%) contra los m² cotizados del área y,
// entre esas, la que más se parece por nombre (sistema + nombre del área vs. texto y sección
// de la línea). Cada línea se usa una sola vez. Si nada se parece por nombre, solo se acepta
// cuando hay UNA línea con esa cantidad y UNA área que la reclame.

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const VACIAS = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'y', 'en', 'a', 'con', 'sobre', 'sistema', 'base', 'ap', 'area', 'para', 'por', 'm2', 'kg']);
const tokens = (s) => new Set(norm(s).split(/[^a-z0-9]+/).filter(t => t.length > 2 && !VACIAS.has(t)));
const parecido = (a, b) => { const A = tokens(a), B = tokens(b); let n = 0; A.forEach(t => { if (B.has(t)) n++; }); return n; };
const m2Cot = (ar) => (ar.m2Cotizado != null && ar.m2Cotizado !== '' ? Number(ar.m2Cotizado) : Number(ar.m2)) || 0;

/**
 * @param areas    áreas del proyecto
 * @param lineas   [{ seccion, nombre, cantidad, precioNeto }]
 * @param sistemas { id: { nombre } }
 * @returns { [areaId]: { precio, linea } }
 */
export function preciosAreasDesdeCotizacion(areas = [], lineas = [], sistemas = {}) {
  const cands = [];
  areas.forEach(ar => {
    const q = m2Cot(ar);
    if (!(q > 0)) return;
    const sis = sistemas?.[ar.sistemaId]?.nombre || '';
    lineas.forEach((l, i) => {
      const c = Number(l.cantidad) || 0;
      if (!(c > 0) || !(Number(l.precioNeto) > 0) || Math.abs(c - q) > q * 0.01) return;
      const score = parecido(sis, l.nombre) * 3 + parecido(ar.nombre, `${l.seccion || ''} ${l.nombre}`) * 2;
      cands.push({ areaId: ar.id, i, score, precio: Number(l.precioNeto) });
    });
  });
  const out = {}, usadas = new Set();
  cands.sort((a, b) => b.score - a.score || b.precio - a.precio);
  for (const c of cands) {
    if (out[c.areaId] || usadas.has(c.i)) continue;
    if (c.score === 0) {
      const mismasLineas = cands.filter(x => x.areaId === c.areaId && !usadas.has(x.i)).length;
      const mismasAreas = cands.filter(x => x.i === c.i && !out[x.areaId]).length;
      if (mismasLineas !== 1 || mismasAreas !== 1) continue;
    }
    out[c.areaId] = { precio: Math.round(c.precio * 100) / 100, linea: lineas[c.i] };
    usadas.add(c.i);
  }
  return out;
}
