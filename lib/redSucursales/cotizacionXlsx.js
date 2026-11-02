// Formatos de cotización del portal (Excel real generado en el navegador, sin servidor):
//  · construirPartes(d, logo): una oficina (hojas "Cotización" y "Resumen por pintura").
//  · construirPaquete(p, logo): paquete de varias oficinas (hoja "Solicitud" con datos del oferente, una hoja por oficina, "Resumen").
// En ambos, las partidas, cantidades y tipos de pintura quedan bloqueados (hoja protegida sin contraseña) y el oferente
// solo llena sus datos, el precio unitario, observaciones y notas. Una hoja oculta "_portal" guarda el manifiesto
// (qué celda es qué) para que el portal lea las cotizaciones devueltas y arme el cuadro comparativo.
import { hoja, libro, empaquetar, descargarBlob, logoPortal, nombreSeguro, nombreHoja, refHoja, trozosJson, X } from './xlsxWriter.js';
import { fechaLarga } from './comun.js';

export const MANIFIESTO_V = 1;
const CELDAS_OFERENTE = { proveedor: 'C9', rnc: 'F9', fecha: 'I9', contacto: 'C10', telefono: 'F10', correo: 'I10', validez: 'C11', ejecucion: 'F11', garantia: 'I11' };
const W = [5, 16, 18, 42, 19, 7, 12, 17, 16, 28, 30], NC = W.length, U = NC - 1; // columnas A–K de la tabla de partidas
export const claveOficinas = codigos => [...codigos].map(String).sort().join('+');
const fmtCant = v => Math.round(v * 100) / 100;
// Alto de fila (puntos) para que el texto envuelto quepa: Excel no auto-ajusta filas con alto fijo ni celdas fusionadas.
export const altoFila = (minimo, ...pares) => Math.max(minimo, 13 * Math.ceil(Math.max(1, ...pares.map(([texto, ancho]) => String(texto || '').length / ancho))));

const bandaCompleta = (h, r, s) => { for (let c = 0; c < NC; c++) h.estilo(c, r, s); h.merge(0, r, U, r); };
// Cabecera de hoja: título, subtítulo y línea de detalle (el logo, si lo hay, va anclado en A1 de la primera hoja).
function cabecera(h, titulo, detalle) {
  h.fila(1, 30); h.fila(2, 16); h.fila(3, 16); h.fila(4, 4);
  h.str(3, 1, titulo, X.titulo); h.merge(3, 1, U, 1);
  h.str(3, 2, 'Programa Nacional de Pintura · Oficinas Comerciales · Banreservas', X.subtitulo); h.merge(3, 2, U, 2);
  h.str(3, 3, detalle, X.oficina); h.merge(3, 3, U, 3);
  for (let c = 0; c < NC; c++) h.estilo(c, 4, X.franja);
}
// Filas de etiqueta/valor fijos: items = [[colEtiqueta, 'Etiqueta:', valor, colFinValor], ...]
const info = (h, r, items) => { h.fila(r, altoFila(18, ...items.map(([c, lab, v, c2]) => [v, 11 * (c2 - c)]))); items.forEach(([c, lab, v, c2]) => { h.str(c, r, lab, X.etiqueta); h.str(c + 1, r, v || '—', X.valor); h.merge(c + 1, r, c2, r); }); };
// Bloque "Datos del oferente" (celdas libres) en las filas 8-11; devuelve las celdas por campo.
function bloqueOferente(h) {
  h.fila(8, 18); h.str(0, 8, 'DATOS DEL OFERENTE', X.bloque); bandaCompleta(h, 8, X.bloque);
  const entrada = (r, items) => { h.fila(r, 20); items.forEach(([c, lab, c2]) => { h.str(c, r, lab, X.etiqueta); for (let k = c + 1; k <= c2; k++) h.estilo(k, r, X.entrada); h.merge(c + 1, r, c2, r); }); };
  entrada(9, [[1, 'Proveedor:', 3], [4, 'RNC:', 6], [7, 'Fecha:', U]]);
  entrada(10, [[1, 'Contacto:', 3], [4, 'Teléfono:', 6], [7, 'Correo:', U]]);
  entrada(11, [[1, 'Validez (días):', 3], [4, 'Ejecución (días):', 6], [7, 'Garantía (años):', U]]);
  return { ...CELDAS_OFERENTE };
}
const INSTRUCCION = 'Complete únicamente las celdas de fondo amarillo claro con borde naranja: sus datos, el precio unitario de cada partida, observaciones y notas. Las partidas, cantidades y tipos de pintura son fijos e iguales para todos los oferentes; los totales se calculan automáticamente. Devuelva este mismo archivo Excel.';
// Tabla de partidas desde la fila r0 (cabecera) con subtotal, ITBIS, total y notas. Devuelve filas y celdas para el manifiesto.
function tablaPartidas(h, d, r0) {
  const HDR = ['#', 'Nivel', 'Sección', 'Área / partida', 'Tipo de pintura', 'Ud.', 'Cantidad', 'Precio unitario (RD$)', 'Total (RD$)', 'Notas del levantamiento', 'Observaciones del oferente'];
  h.fila(r0, 30); HDR.forEach((t, c) => h.str(c, r0, t, X.cabecera));
  let r = r0 + 1, n = 0; const partidas = [];
  d.grupos.forEach(g => {
    h.fila(r, 18); h.str(0, r, String(g.nombre).toUpperCase(), X.banda); bandaCompleta(h, r, X.banda); r++;
    g.secciones.forEach(s => s.partidas.forEach(p => {
      n++; h.fila(r, altoFila(20, [p.nombre, 55], [p.obs, 36], [s.nombre, 23], [g.nombre, 20]));
      h.num(0, r, n, X.centro); h.str(1, r, g.nombre, X.texto); h.str(2, r, s.nombre, X.texto); h.str(3, r, p.nombre, X.texto); h.str(4, r, p.tipo || 'Por definir', X.texto); h.str(5, r, p.ud, X.centro);
      if (p.cantidad != null) h.num(6, r, fmtCant(p.cantidad), X.cantidad); else h.str(6, r, 'por medir', X.centro);
      h.estilo(7, r, X.precio); h.form(8, r, `IFERROR(G${r}*H${r},0)`, X.total);
      if (p.obs) h.str(9, r, p.obs, X.notaLev); else h.estilo(9, r, X.notaLev);
      h.estilo(10, r, X.obsOferente);
      partidas.push({ id: p.id, fila: r, nombre: p.nombre, nivel: g.nombre, seccion: s.nombre, tipo: p.tipo || 'Por definir', ud: p.ud, cantidad: p.cantidad == null ? null : fmtCant(p.cantidad) }); r++;
    }));
  });
  const r1 = partidas.length ? partidas[0].fila : r0 + 1, r2 = partidas.length ? partidas[partidas.length - 1].fila : r0 + 1;
  const totalFila = (etq, formula, sEtq, sVal, ht) => { h.fila(r, ht); h.str(0, r, etq, sEtq); for (let c = 1; c <= 7; c++) h.estilo(c, r, sEtq); h.merge(0, r, 7, r); h.form(8, r, formula, sVal); h.estilo(9, r, sEtq); h.estilo(10, r, sEtq); return r++; };
  const rSub = totalFila('Subtotal (RD$)', partidas.length ? `SUM(I${r1}:I${r2})` : '0', X.subtotalEtq, X.subtotalVal, 20);
  const rItbis = totalFila('ITBIS (18 %)', `I${rSub}*0.18`, X.subtotalEtq, X.subtotalVal, 20);
  const rTotal = totalFila('TOTAL (RD$)', `I${rSub}+I${rItbis}`, X.totalEtq, X.totalVal, 24);
  r++;
  h.fila(r, 18); h.str(0, r, 'NOTAS DEL OFERENTE (alcance, exclusiones, forma de pago, condiciones)', X.bloque); bandaCompleta(h, r, X.bloque); r++;
  const rNotas = r; h.fila(r, 60); for (let c = 0; c < NC; c++) h.estilo(c, r, X.notas); h.merge(0, r, U, r); r += 2;
  return { partidas, rSub, rItbis, rTotal, rNotas, rFin: r };
}
const pie = (h, r) => { h.str(0, r, 'Programa Nacional de Pintura · Oficinas Comerciales · Banreservas · Las cantidades provienen del levantamiento publicado en el portal.', X.pie); h.merge(0, r, U, r); };
const entradaOficina = (d, nombreDeHoja, t) => ({ codigo: d.codigo, nombre: d.nombre, hoja: nombreDeHoja, m2: d.m2 || 0, colCantidad: 'G', colPrecio: 'H', colObs: 'K', celdas: { subtotal: 'I' + t.rSub, itbis: 'I' + t.rItbis, total: 'I' + t.rTotal, notas: 'A' + t.rNotas }, partidas: t.partidas });
// Hoja "Resumen por tipo de pintura" (fija) de una oficina.
function hojaResumenPintura(d) {
  const h2 = hoja();
  h2.fila(1, 24); h2.str(0, 1, 'RESUMEN POR TIPO DE PINTURA', X.titulo); h2.merge(0, 1, 3, 1);
  h2.str(0, 2, `Oficina ${d.codigo} · ${d.nombre} · cantidades del levantamiento`, X.subtitulo); h2.merge(0, 2, 3, 2);
  h2.fila(4, 24); ['Tipo de pintura', 'm²', 'ML', 'UND'].forEach((t, c) => h2.str(c, 4, t, X.cabecera));
  let r = 5; const tot = { M2: 0, ML: 0, UND: 0 };
  (d.resumen || []).forEach(([t, v]) => { h2.fila(r, 18); h2.str(0, r, t, X.texto); ['M2', 'ML', 'UND'].forEach((k, i) => { tot[k] += v[k] || 0; if (v[k]) h2.num(i + 1, r, fmtCant(v[k]), X.cantidad); else h2.str(i + 1, r, '—', X.centro); }); r++; });
  h2.fila(r, 20); h2.str(0, r, 'Total', X.subtotalEtq); ['M2', 'ML', 'UND'].forEach((k, i) => { if (tot[k]) h2.num(i + 1, r, fmtCant(tot[k]), X.subtotalVal); else h2.str(i + 1, r, '—', X.subtotalEtq); });
  return { nombre: 'Resumen por pintura', xml: h2.xml({ cols: [34, 14, 12, 12], proteger: true }) };
}
const hojaManifiesto = m => { const h = hoja(); trozosJson(m).forEach((t, i) => h.str(0, i + 1, t)); return { nombre: '_portal', xml: h.xml(), oculta: true }; };

// --- Una oficina
export function construirPartes(d, logo, emitido = '') {
  const h = hoja();
  cabecera(h, 'FORMATO DE COTIZACIÓN — TRABAJOS DE PINTURA', `Oficina ${d.codigo} · ${d.nombre}${d.zona ? ' · Zona ' + d.zona : ''}`);
  info(h, 5, [[1, 'Oficina:', `${d.nombre} (código ${d.codigo})`, 3], [4, 'Zona:', d.zona, 6], [7, 'Levantamiento:', d.fecha, U]]);
  info(h, 6, [[1, 'Dirección:', d.direccion, 3], [4, 'Tipo:', d.tipo, 6], [7, 'Provincia:', d.provincia, U]]);
  const celdasOferente = bloqueOferente(h);
  h.fila(13, 30); h.str(0, 13, INSTRUCCION, X.instruccion); h.merge(0, 13, U, 13);
  const t = tablaPartidas(h, d, 15); pie(h, t.rFin);
  const manifiesto = { v: MANIFIESTO_V, tipo: 'oficina', emitido, titulo: `Oficina ${d.codigo} · ${d.nombre}`, clave: claveOficinas([d.codigo]), oferente: { hoja: 'Cotización', celdas: celdasOferente }, oficinas: [entradaOficina(d, 'Cotización', t)] };
  return libro({ hojas: [{ nombre: 'Cotización', xml: h.xml({ cols: W, proteger: true, dibujo: !!logo, seleccionada: true }) }, hojaResumenPintura(d), hojaManifiesto(manifiesto)], logo });
}
export const nombreArchivo = d => nombreSeguro(`Formato de cotización - Oficina ${d.codigo} ${d.nombre}.xlsx`);
export async function descargarCotizacion(d, emitido = '') {
  const blob = await empaquetar(construirPartes(d, await logoPortal(), emitido), 'blob');
  descargarBlob(blob, nombreArchivo(d));
}

// --- Paquete de oficinas: p = { emitido, fechaLimite, contacto, correo, telefono, condiciones, oficinas: [datosCotizacion(b)...] }
export function construirPaquete(p, logo) {
  const ofis = p.oficinas || []; const n = ofis.length;
  const nombres = new Set(['Solicitud', 'Resumen', '_portal']);
  const hojasOfi = ofis.map(d => { let base = nombreHoja(`${d.codigo} ${d.nombre}`), nombre = base, k = 2; while (nombres.has(nombre)) nombre = nombreHoja(base.slice(0, 28) + ' ' + k++); nombres.add(nombre); return nombre; });
  // Hoja "Solicitud"
  const h = hoja();
  cabecera(h, 'SOLICITUD DE COTIZACIÓN — TRABAJOS DE PINTURA', `Paquete de ${n} ${n === 1 ? 'oficina' : 'oficinas'}${p.emitido ? ' · emitida el ' + fechaLarga(p.emitido) : ''}`);
  info(h, 5, [[1, 'Fecha límite:', p.fechaLimite ? fechaLarga(p.fechaLimite) : '', 3], [4, 'Contacto:', p.contacto, 6], [7, 'Correo:', p.correo, U]]);
  info(h, 6, [[1, 'Oficinas:', `${n}`, 3], [4, 'Teléfono:', p.telefono, 6], [7, 'Superficie total:', `${ofis.reduce((t, d) => t + (d.m2 || 0), 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m²`, U]]);
  const celdasOferente = bloqueOferente(h);
  h.fila(13, 30); h.str(0, 13, INSTRUCCION + ' Cotice cada oficina en su hoja; el resumen del paquete se calcula solo.', X.instruccion); h.merge(0, 13, U, 13);
  h.fila(15, 24); ['#', 'Código', 'Oficina', 'Zona', 'Dirección', 'Tipo', 'm²', 'Partidas', 'Hoja de cotización'].forEach((t, c) => h.str(c, 15, t, X.cabecera)); h.merge(4, 15, 5, 15); h.merge(8, 15, U, 15);
  let r = 16;
  ofis.forEach((d, i) => { h.fila(r, altoFila(18, [d.direccion, 36], [d.nombre, 22])); h.num(0, r, i + 1, X.centro); h.str(1, r, d.codigo, X.centro); h.str(2, r, d.nombre, X.texto); h.str(3, r, d.zona, X.texto); h.str(4, r, d.direccion, X.texto); h.merge(4, r, 5, r); h.str(6, r, d.tipo, X.texto); h.num(7, r, fmtCant(d.m2 || 0), X.cantidad); h.num(8, r, d.n || 0, X.centro); h.str(9, r, hojasOfi[i], X.texto); h.merge(9, r, U, r); r++; });
  r++;
  h.fila(r, 18); h.str(0, r, 'CONDICIONES DE LA SOLICITUD', X.bloque); bandaCompleta(h, r, X.bloque); r++;
  h.fila(r, Math.max(40, Math.min(200, 14 * (1 + Math.ceil(String(p.condiciones || '').length / 150)) + 14 * (String(p.condiciones || '').split('\n').length - 1)))); h.str(0, r, p.condiciones || 'Sin condiciones adicionales.', X.valorWrap); h.merge(0, r, U, r); r += 2;
  pie(h, r);
  const hojas = [{ nombre: 'Solicitud', xml: h.xml({ cols: W, proteger: true, dibujo: !!logo, seleccionada: true }) }];
  // Una hoja por oficina
  const entradas = [];
  ofis.forEach((d, i) => {
    const ho = hoja();
    cabecera(ho, `OFICINA ${d.codigo} · ${String(d.nombre).toUpperCase()}`, `${d.zona ? 'Zona ' + d.zona + ' · ' : ''}${d.direccion || ''}${d.fecha ? ' · Levantamiento ' + d.fecha : ''}`);
    ho.fila(6, 26); ho.str(0, 6, 'Llene el precio unitario de cada partida (celdas de fondo amarillo claro con borde naranja). Las cantidades y tipos de pintura son fijos. El total de esta oficina pasa automáticamente a la hoja "Resumen".', X.instruccion); ho.merge(0, 6, U, 6);
    const t = tablaPartidas(ho, d, 8); pie(ho, t.rFin);
    hojas.push({ nombre: hojasOfi[i], xml: ho.xml({ cols: W, proteger: true }) });
    entradas.push(entradaOficina(d, hojasOfi[i], t));
  });
  // Hoja "Resumen" con fórmulas a cada hoja de oficina
  const hr = hoja();
  cabecera(hr, 'RESUMEN DEL PAQUETE', `${n} ${n === 1 ? 'oficina' : 'oficinas'} · totales calculados desde cada hoja`);
  hr.fila(6, 24); ['#', 'Código', 'Oficina', 'Zona', 'm²', 'Partidas', 'Subtotal (RD$)', 'ITBIS (RD$)', 'Total (RD$)'].forEach((t, c) => hr.str(c, 6, t, X.cabecera));
  let rr = 7;
  entradas.forEach((e, i) => { hr.fila(rr, 18); hr.num(0, rr, i + 1, X.centro); hr.str(1, rr, e.codigo, X.centro); hr.str(2, rr, e.nombre, X.texto); hr.str(3, rr, ofis[i].zona, X.texto); hr.num(4, rr, fmtCant(e.m2), X.cantidad); hr.num(5, rr, e.partidas.length, X.centro); hr.form(6, rr, refHoja(e.hoja, e.celdas.subtotal), X.total); hr.form(7, rr, refHoja(e.hoja, e.celdas.itbis), X.total); hr.form(8, rr, refHoja(e.hoja, e.celdas.total), X.total); rr++; });
  hr.fila(rr, 24); hr.str(0, rr, 'TOTAL DEL PAQUETE (RD$)', X.totalEtq); for (let c = 1; c <= 5; c++) hr.estilo(c, rr, X.totalEtq); hr.merge(0, rr, 5, rr);
  [6, 7, 8].forEach(c => hr.form(c, rr, entradas.length ? `SUM(${refCol(c)}7:${refCol(c)}${rr - 1})` : '0', X.totalVal));
  const celdasResumen = { subtotal: 'G' + rr, itbis: 'H' + rr, total: 'I' + rr };
  hojas.push({ nombre: 'Resumen', xml: hr.xml({ cols: [5, 10, 34, 18, 12, 10, 18, 16, 18], proteger: true }) });
  const manifiesto = { v: MANIFIESTO_V, tipo: 'paquete', emitido: p.emitido || '', titulo: `Paquete de ${n} ${n === 1 ? 'oficina' : 'oficinas'}`, clave: claveOficinas(ofis.map(d => d.codigo)), solicitud: { fechaLimite: p.fechaLimite || '', contacto: p.contacto || '', correo: p.correo || '', telefono: p.telefono || '' }, oferente: { hoja: 'Solicitud', celdas: celdasOferente }, resumen: { hoja: 'Resumen', celdas: celdasResumen }, oficinas: entradas };
  hojas.push(hojaManifiesto(manifiesto));
  return libro({ hojas, logo });
}
const refCol = c => String.fromCharCode(65 + c);
export const nombrePaquete = p => nombreSeguro(`Solicitud de cotización - Paquete ${(p.oficinas || []).length} oficinas${p.emitido ? ' - ' + p.emitido : ''}.xlsx`);
export async function descargarPaquete(p) {
  const blob = await empaquetar(construirPaquete(p, await logoPortal()), 'blob');
  descargarBlob(blob, nombrePaquete(p));
}
