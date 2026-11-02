// Cuadro comparativo de cotizaciones (varios proveedores sobre el mismo formato del portal) y su exportación a Excel
// con fórmulas visibles. Reglas: los totales se calculan con las cantidades del levantamiento (no con las del archivo),
// una cotización con partidas sin precio no compite por el menor total, y el menor precio unitario se marca por partida.
import { hoja, libro, empaquetar, descargarBlob, logoPortal, nombreSeguro, letra, X } from './xlsxWriter.js';
import { fechaLarga } from './comun.js';

export const ITBIS = 0.18;
export function armarComparativo(cotizaciones) {
  if (!cotizaciones || !cotizaciones.length) return null;
  const base = cotizaciones[0].manifiesto, clave = base.clave;
  const proveedores = cotizaciones.map((c, i) => ({ i, archivo: c.archivo || '', ...c.oferente, nombre: c.oferente.proveedor || c.archivo || `Proveedor ${i + 1}`, mismoPaquete: c.manifiesto.clave === clave, alertas: c.alertas || [], notas: (c.oficinas || []).map(o => o.notas).filter(Boolean).join(' · ') }));
  const oficinas = base.oficinas.map(o => {
    const filas = o.partidas.map(p => {
      const celdas = cotizaciones.map(c => {
        const co = (c.oficinas || []).find(x => x.codigo === o.codigo), pp = co && co.partidas.find(x => x.id === p.id);
        const precio = pp && pp.precio != null ? pp.precio : null, total = precio != null && p.cantidad != null ? Math.round(precio * p.cantidad * 100) / 100 : null;
        return { precio, total, alterada: !!(pp && pp.alterada), obs: pp ? pp.obs : '', faltante: !pp };
      });
      const precios = celdas.map(c => c.precio).filter(v => v != null);
      const min = precios.length ? Math.min(...precios) : null;
      celdas.forEach(c => { c.menor = min != null && c.precio === min && precios.length > 1; });
      return { ...p, celdas, min };
    });
    return { ...o, filas, subtotales: cotizaciones.map((_, i) => Math.round(filas.reduce((t, f) => t + (f.celdas[i].total || 0), 0) * 100) / 100) };
  });
  proveedores.forEach(pv => {
    const i = pv.i;
    pv.subtotal = Math.round(oficinas.reduce((t, o) => t + o.subtotales[i], 0) * 100) / 100;
    pv.sinPrecio = oficinas.reduce((t, o) => t + o.filas.filter(f => f.cantidad != null && f.celdas[i].precio == null).length, 0);
    pv.alteradas = oficinas.reduce((t, o) => t + o.filas.filter(f => f.celdas[i].alterada).length, 0);
    pv.completa = pv.mismoPaquete && pv.sinPrecio === 0 && pv.subtotal > 0;
    pv.itbis = Math.round(pv.subtotal * ITBIS * 100) / 100; pv.total = Math.round((pv.subtotal + pv.itbis) * 100) / 100;
  });
  const completos = proveedores.filter(p => p.completa), menorTotal = completos.length ? Math.min(...completos.map(p => p.total)) : null;
  proveedores.forEach(p => { p.pctSobreMenor = menorTotal != null && p.completa ? p.total / menorTotal - 1 : null; });
  const ranking = [...proveedores].sort((a, b) => (a.completa === b.completa ? a.total - b.total : a.completa ? -1 : 1)).map(p => p.i);
  ranking.forEach((i, pos) => { proveedores[i].posicion = proveedores[i].completa ? pos + 1 : null; });
  // Partidas más baratas por proveedor (cuántas veces tiene el menor precio)
  proveedores.forEach(p => { p.menores = oficinas.reduce((t, o) => t + o.filas.filter(f => f.celdas[p.i].menor).length, 0); });
  return { clave, tipo: base.tipo, titulo: base.titulo, emitido: base.emitido, solicitud: base.solicitud || null, oficinas, proveedores, ranking, menorTotal, nPartidas: oficinas.reduce((t, o) => t + o.filas.length, 0) };
}

const fmtCant = v => Math.round(v * 100) / 100;
// Excel del comparativo: una fila por partida, dos columnas por proveedor (precio unitario y total con fórmula), menor precio con MIN.
export function construirComparativoXlsx(cmp, logo) {
  const P = cmp.proveedores, nP = P.length;
  const FIJAS = ['#', 'Oficina', 'Nivel', 'Sección', 'Área / partida', 'Tipo de pintura', 'Ud.', 'Cantidad'], NF = FIJAS.length;
  const colP = i => NF + i * 2, colT = i => NF + i * 2 + 1, colMin = NF + nP * 2, U = colMin;
  const h = hoja();
  h.fila(1, 30); h.fila(2, 16); h.fila(3, 16); h.fila(4, 4);
  h.str(3, 1, 'CUADRO COMPARATIVO DE COTIZACIONES — TRABAJOS DE PINTURA', X.titulo); h.merge(3, 1, U, 1);
  h.str(3, 2, 'Programa Nacional de Pintura · Oficinas Comerciales · Banreservas', X.subtitulo); h.merge(3, 2, U, 2);
  h.str(3, 3, `${cmp.titulo}${cmp.emitido ? ' · solicitud emitida el ' + fechaLarga(cmp.emitido) : ''} · ${nP} ${nP === 1 ? 'cotización' : 'cotizaciones'} · cantidades del levantamiento`, X.oficina); h.merge(3, 3, U, 3);
  for (let c = 0; c <= U; c++) h.estilo(c, 4, X.franja);
  // Fila 6: nombre de cada proveedor sobre sus dos columnas; fila 7: encabezados
  h.fila(6, 30); h.fila(7, 28);
  for (let c = 0; c < NF; c++) { h.estilo(c, 6, X.cabecera2); h.str(c, 7, FIJAS[c], X.cabecera); }
  P.forEach((p, i) => { h.str(colP(i), 6, p.nombre, X.cabecera2); h.merge(colP(i), 6, colT(i), 6); h.str(colP(i), 7, 'Precio unit. (RD$)', X.cabecera); h.str(colT(i), 7, 'Total (RD$)', X.cabecera); });
  h.str(colMin, 6, '', X.cabecera2); h.str(colMin, 7, 'Menor precio unit.', X.cabecera);
  let r = 8; const filasPartida = []; const subOfi = [];
  cmp.oficinas.forEach(o => {
    h.fila(r, 18); h.str(0, r, `OFICINA ${o.codigo} · ${String(o.nombre).toUpperCase()}`, X.banda); for (let c = 1; c <= U; c++) h.estilo(c, r, X.banda); h.merge(0, r, U, r); r++;
    const r0 = r;
    o.filas.forEach((f, k) => {
      h.fila(r, Math.max(18, 13 * Math.ceil(Math.max(1, String(f.nombre || '').length / 50, String(f.seccion || '').length / 20))));
      h.num(0, r, k + 1, X.centro); h.str(1, r, o.nombre, X.texto); h.str(2, r, f.nivel, X.texto); h.str(3, r, f.seccion, X.texto); h.str(4, r, f.nombre, X.texto); h.str(5, r, f.tipo, X.texto); h.str(6, r, f.ud, X.centro);
      if (f.cantidad != null) h.num(7, r, fmtCant(f.cantidad), X.cantidad); else h.str(7, r, 'por medir', X.centro);
      f.celdas.forEach((c, i) => {
        if (c.precio == null) { h.str(colP(i), r, f.cantidad == null ? '—' : 'sin precio', f.cantidad == null ? X.centro : X.alerta); h.str(colT(i), r, '', X.cantidad); }
        else { h.num(colP(i), r, c.precio, c.menor ? X.minimo : c.alterada ? X.alterada : X.cantidad); h.form(colT(i), r, `IFERROR(${letra(7)}${r}*${letra(colP(i))}${r},0)`, X.total, c.total || 0); }
      });
      const rangoPrecios = nP ? P.map((_, i) => `${letra(colP(i))}${r}`).join(',') : '0';
      h.form(colMin, r, `IFERROR(MIN(${rangoPrecios}),"")`, X.cantidad, f.min || 0);
      filasPartida.push(r); r++;
    });
    h.fila(r, 20); h.str(0, r, `Subtotal oficina ${o.codigo} (RD$)`, X.subtotalEtq); for (let c = 1; c < NF; c++) h.estilo(c, r, X.subtotalEtq); h.merge(0, r, NF - 1, r);
    P.forEach((_, i) => { h.estilo(colP(i), r, X.subtotalEtq); h.form(colT(i), r, o.filas.length ? `SUM(${letra(colT(i))}${r0}:${letra(colT(i))}${r - 1})` : '0', X.subtotalVal, o.subtotales[i]); });
    h.estilo(colMin, r, X.subtotalEtq); subOfi.push(r); r++;
  });
  const totalFila = (etq, fn, sEtq, sVal, ht = 20) => { h.fila(r, ht); h.str(0, r, etq, sEtq); for (let c = 1; c < NF; c++) h.estilo(c, r, sEtq); h.merge(0, r, NF - 1, r); P.forEach((p, i) => { h.estilo(colP(i), r, sEtq); fn(i, p, colT(i)); }); h.estilo(colMin, r, sEtq); return r++; };
  const rSub = totalFila('Subtotal (RD$)', (i, p, c) => h.form(c, r, subOfi.length ? subOfi.map(x => `${letra(c)}${x}`).join('+') : '0', X.subtotalVal, p.subtotal), X.subtotalEtq, X.subtotalVal);
  const rItbis = totalFila('ITBIS (18 %)', (i, p, c) => h.form(c, r, `${letra(c)}${rSub}*0.18`, X.subtotalVal, p.itbis), X.subtotalEtq, X.subtotalVal);
  const rTotal = totalFila('TOTAL (RD$)', (i, p, c) => h.form(c, r, `${letra(c)}${rSub}+${letra(c)}${rItbis}`, X.totalVal, p.total), X.totalEtq, X.totalVal, 24);
  const totales = P.map((_, i) => `${letra(colT(i))}${rTotal}`).join(',');
  totalFila('Diferencia sobre el menor total', (i, p, c) => (p.completa ? h.form(c, r, `IFERROR(${letra(c)}${rTotal}/MIN(${totales})-1,"")`, X.pct, p.pctSobreMenor || 0) : h.str(c, r, 'incompleta', X.alerta)), X.subtotalEtq, X.pct);
  totalFila('Posición', (i, p, c) => (p.posicion ? h.num(c, r, p.posicion, X.numero) : h.str(c, r, 'no compite', X.alerta)), X.subtotalEtq, X.numero);
  totalFila('Partidas con el menor precio', (i, p, c) => h.num(c, r, p.menores, X.numero), X.subtotalEtq, X.numero);
  totalFila('Partidas sin precio', (i, p, c) => (p.sinPrecio ? h.num(c, r, p.sinPrecio, X.alterada) : h.num(c, r, 0, X.numero)), X.subtotalEtq, X.numero);
  totalFila('Cantidades alteradas', (i, p, c) => (p.alteradas ? h.num(c, r, p.alteradas, X.alterada) : h.num(c, r, 0, X.numero)), X.subtotalEtq, X.numero);
  totalFila('Tiempo de ejecución (días)', (i, p, c) => (p.ejecucion != null ? h.num(c, r, p.ejecucion, X.numero) : h.str(c, r, '—', X.centro)), X.subtotalEtq, X.numero);
  totalFila('Garantía ofrecida (años)', (i, p, c) => (p.garantia != null ? h.num(c, r, p.garantia, X.numero) : h.str(c, r, '—', X.centro)), X.subtotalEtq, X.numero);
  totalFila('Validez de la oferta (días)', (i, p, c) => (p.validez != null ? h.num(c, r, p.validez, X.numero) : h.str(c, r, '—', X.centro)), X.subtotalEtq, X.numero);
  totalFila('Fecha de cotización', (i, p, c) => h.str(c, r, p.fecha || '—', X.centro), X.subtotalEtq, X.centro);
  r++;
  h.str(0, r, 'Totales con fórmulas sobre las cantidades del levantamiento. Celdas verdes: menor precio unitario de la partida. Celdas rojas: el proveedor alteró la cantidad en su archivo (se ignora). "sin precio": partida no cotizada.', X.pie); h.merge(0, r, U, r);
  const cols = [5, 18, 14, 16, 38, 17, 6, 11, ...P.flatMap(() => [15, 16]), 15];
  // Hoja "Proveedores": datos de contacto y notas de cada oferente
  const hp = hoja(); const HP = ['#', 'Proveedor', 'RNC', 'Contacto', 'Teléfono', 'Correo', 'Fecha', 'Validez (días)', 'Ejecución (días)', 'Garantía (años)', 'Subtotal (RD$)', 'ITBIS (RD$)', 'Total (RD$)', 'Posición', 'Archivo', 'Notas del oferente'];
  hp.fila(1, 24); hp.str(0, 1, 'PROVEEDORES QUE COTIZARON', X.titulo); hp.merge(0, 1, HP.length - 1, 1);
  hp.fila(3, 28); HP.forEach((t, c) => hp.str(c, 3, t, X.cabecera));
  cmp.ranking.forEach((i, k) => { const p = P[i], rr = 4 + k; hp.fila(rr, 20);
    [[0, k + 1, 'num'], [1, p.nombre], [2, p.rnc], [3, p.contacto], [4, p.telefono], [5, p.correo], [6, p.fecha], [7, p.validez, 'num'], [8, p.ejecucion, 'num'], [9, p.garantia, 'num'], [10, p.subtotal, 'money'], [11, p.itbis, 'money'], [12, p.total, 'money'], [13, p.posicion, 'num'], [14, p.archivo], [15, p.notas]].forEach(([c, v, t]) => {
      if (t === 'money') hp.num(c, rr, v || 0, X.cantidad); else if (t === 'num') (v != null ? hp.num(c, rr, v, X.numero) : hp.str(c, rr, '—', X.centro)); else hp.str(c, rr, v || '', X.texto); }); });
  return libro({ hojas: [{ nombre: 'Comparativo', xml: h.xml({ cols, dibujo: !!logo, seleccionada: true, congelar: 7 }) }, { nombre: 'Proveedores', xml: hp.xml({ cols: [5, 28, 14, 20, 14, 26, 12, 10, 10, 10, 16, 14, 16, 9, 30, 50] }) }], logo });
}
export const nombreComparativo = cmp => nombreSeguro(`Cuadro comparativo - ${cmp.titulo}${cmp.emitido ? ' - ' + cmp.emitido : ''}.xlsx`);
export async function descargarComparativo(cmp) {
  const blob = await empaquetar(construirComparativoXlsx(cmp, await logoPortal()), 'blob');
  descargarBlob(blob, nombreComparativo(cmp));
}
