// Helpers compartidos del portal Programa Nacional de Pintura (página, vista de cotizaciones y generadores de Excel).
// Solo datos y formato: nada de React aquí.
export const BR = { azul: '#264E72', naranja: '#F89420', celeste: '#00AEF0', acento: '#34589C', gris: '#63666A', borde: '#D5DDE5', fondo: '#F1F3F6', texto: '#212529' };
export const FONT = 'Metropolis, Montserrat, "Segoe UI", Helvetica, Arial, sans-serif';
export const f2 = v => Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const f0 = v => Number(v || 0).toLocaleString('en-US', { maximumFractionDigits: 0 });
// Búsqueda sin tildes ni mayúsculas: "caceres" encuentra "Cáceres" (y al revés).
export const sinTildes = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
// Partidas que no son superficie (ML / UND / PA): la cantidad viene en el nombre "(75 ML)".
export const unidad = a => { const m = /\(([\d.,]+)\s*(ML|UND|UD|PA)\)\s*$/i.exec(a.area || ''); return m ? { qty: m[1], ud: m[2].toUpperCase(), nombre: a.area.replace(m[0], '').trim() } : null; };
export const areasDe = b => (b.groups || []).flatMap(g => g.sections.flatMap(s => s.areas));
// Resumen por tipo de pintura de una oficina (o de varias): m² / ML / UND.
export function resumenPintura(list) {
  const m = {};
  list.forEach(b => areasDe(b).forEach(a => {
    const t = a.tipo || 'Por definir'; m[t] = m[t] || { M2: 0, ML: 0, UND: 0 };
    const u = a.m2 ? null : unidad(a);
    if (u) m[t][u.ud === 'ML' ? 'ML' : 'UND'] += parseFloat(u.qty.replace(',', '')) || 0; else m[t].M2 += a.m2 || 0;
  }));
  return Object.entries(m).sort((x, y) => y[1].M2 - x[1].M2);
}
export const TIPO_OFICINA = { Unp: 'UNP', Pb: 'PB', 'Extension De Caja': 'Extensión de caja', 'Centro De Caja': 'Centro de caja' };
export const tipoLabel = t => (t ? TIPO_OFICINA[t] || t : '');
// Datos de una oficina para el formato de cotización: partidas con id estable (índices nivel/sección/área del levantamiento).
export function datosCotizacion(b) {
  const partida = (a, id) => { const u = a.m2 ? null : unidad(a); return { id, nombre: u ? u.nombre : a.area, tipo: (a.tipo || 'Por definir') + (a.uso ? ' (' + a.uso.toLowerCase() + ')' : ''), ud: u ? (u.ud === 'UD' ? 'UND' : u.ud) : 'm²', cantidad: u ? (parseFloat(u.qty.replace(/,/g, '')) || null) : a.m2 == null ? null : Math.round(a.m2 * 100) / 100, obs: a.obs || '' }; };
  return { codigo: b.codigo, nombre: b.nombre, zona: b.municipio || '', tipo: tipoLabel(b.tipo) || '', provincia: b.provincia || '', direccion: b.direccion || '', fecha: b.fecha_levantamiento || '', m2: b.m2 || 0, n: b.n || 0,
    grupos: (b.groups || []).map((g, gi) => ({ nombre: g.name, secciones: g.sections.map((s, si) => ({ nombre: s.name, partidas: s.areas.map((a, ai) => partida(a, `${gi}/${si}/${ai}`)) })) })), resumen: resumenPintura([b]) };
}
export const hoyISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export const fechaLarga = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || '')); return m ? `${parseInt(m[3], 10)} de ${['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'][parseInt(m[2], 10) - 1]} de ${m[1]}` : String(iso || ''); };
