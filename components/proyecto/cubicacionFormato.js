// v8.117.0: formato de cubicación tipo contratista (como la de Malespin / Hospital Antonio Musa):
// hoja horizontal, partidas agrupadas por área con su valor de contrato, m² por tarea (de los
// reportes de obra, solo referencia) y tres bloques: acumulada anterior, este período y acumulada
// actual, cada uno con % y RD$. Se cobra la PARTIDA COMPLETA (decisión de Leo 14-dic-2026): los %
// salen de los m² cubicados, no de los pesos de las tareas. Mismo modelo para PDF y Excel.

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const esc = (x) => String(x ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const num = (n, d = 2) => (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const pct = (n) => `${(Number(n) || 0).toFixed(1)}%`;

/**
 * @param c            cubicación guardada (areasCubicadas, subtotalGeneral, itbisMonto, retencionMonto, amortizacionMonto, total…)
 * @param previas      cubicaciones anteriores a `c` (para los acumulados de retención/amortización)
 * @param proyecto, sistemas, reportes, ocs, calcAvanceArea
 */
export function armarModeloCubicacion({ c, previas = [], proyecto, sistemas = {}, reportes = [], ocs = [], calcAvanceArea }) {
  const areas = proyecto.areas || [];
  const m2Cot = (ar) => (ar.m2Cotizado != null && ar.m2Cotizado !== '' ? Number(ar.m2Cotizado) : Number(ar.m2)) || 0;
  const sistemaDe = (ar) => sistemas[ar?.sistemaId || proyecto.sistema];
  const nombreSis = (ar) => String(sistemaDe(ar)?.nombre || '').replace(/\s*\(.*\)\s*$/, '').trim();
  const m2Tareas = (ar) => {
    const sis = sistemaDe(ar);
    if (!ar || !sis?.tareas?.length || !calcAvanceArea) return {};
    try { return calcAvanceArea(proyecto, ar.id, reportes, sis).m2PorTarea || {}; } catch { return {}; }
  };

  const tareasCols = []; // unión de tareas (por nombre) de las partidas que se cobran
  const addTareas = (ar) => (sistemaDe(ar)?.tareas || []).forEach(t => {
    const n = String(t.nombre || '').trim();
    if (n && !tareasCols.some(x => x.nombre.toLowerCase() === n.toLowerCase())) tareasCols.push({ nombre: n, peso: Number(t.peso) || 0 });
  });

  const grupos = [];
  const grupo = (nombre) => { let g = grupos.find(x => x.nombre === nombre); if (!g) { g = { nombre, filas: [] }; grupos.push(g); } return g; };

  for (const a of (c.areasCubicadas || [])) {
    const pu = Number(a.precioM2) || 0;
    if (pu <= 0) continue; // lavado, juntas internas… no se cobran
    let ar = areas.find(x => x.id === a.areaId);
    let desc, tareasM2 = {};
    const oc = String(a.areaId || '').startsWith('oc_') ? ocs.find(o => String(a.areaId).startsWith(`oc_${o.id}_`)) : null;
    if (oc) {
      const i = Number(String(a.areaId).split('_').pop());
      const l = (oc.lineas || [])[i] || {};
      ar = areas.find(x => x.id === l.areaId) || null;
      desc = `${nombreSis(ar) || 'Ampliación'} — OC-${oc.numero} (ampliación)`;
      if (ar) {
        const t = m2Tareas(ar); const base = ar.origenOc ? 0 : m2Cot(ar);
        (sistemaDe(ar)?.tareas || []).forEach(tt => { tareasM2[tt.nombre] = Math.min(Math.max(0, (Number(t[tt.id]) || 0) - base), Number(a.m2TotalArea) || 0); });
      }
    } else {
      desc = nombreSis(ar) || a.areaNombre || 'Partida';
      if (ar) {
        const t = m2Tareas(ar); const tope = m2Cot(ar);
        (sistemaDe(ar)?.tareas || []).forEach(tt => { tareasM2[tt.nombre] = Math.min(Number(t[tt.id]) || 0, tope); });
      }
    }
    if (ar) addTareas(ar);
    const cant = Number(a.m2TotalArea) || 0;
    const ant = Number(a.m2AcumuladoAnterior) || 0, act = Number(a.m2EstePeriodo) || 0;
    grupo(String(ar?.nombre || a.areaNombre || 'Área').replace(/ \(OC-\d+\)$/, '')).filas.push({
      desc, cant, pu, valor: r2(cant * pu), tareasM2,
      ant, act, acum: ant + act,
      antRD: r2(ant * pu), actRD: r2(act * pu), acumRD: r2((ant + act) * pu),
    });
  }
  for (const g of grupos) {
    g.valor = r2(g.filas.reduce((s, f) => s + f.valor, 0));
    g.antRD = r2(g.filas.reduce((s, f) => s + f.antRD, 0));
    g.actRD = r2(g.filas.reduce((s, f) => s + f.actRD, 0));
    g.acumRD = r2(g.filas.reduce((s, f) => s + f.acumRD, 0));
  }
  const sum = (k) => r2(grupos.reduce((s, g) => s + g[k], 0));
  const itbisPct = Number(c.itbisPct) || 18;
  const bloque = (sub, ret, amort) => {
    const itbis = r2(sub * itbisPct / 100), total = r2(sub + itbis);
    return { sub, itbis, total, ret: r2(ret), amort: r2(amort), neto: r2(total - ret - amort) };
  };
  const contratoSub = sum('valor');
  const prevRet = previas.reduce((s, x) => s + (Number(x.retencionMonto) || 0), 0);
  const prevAmort = previas.reduce((s, x) => s + (Number(x.amortizacionMonto) || 0), 0);
  const actual = { sub: r2(c.subtotalGeneral), itbis: r2(c.itbisMonto), total: r2((Number(c.subtotalGeneral) || 0) + (Number(c.itbisMonto) || 0)),
    ret: r2(c.retencionMonto), amort: r2(c.amortizacionMonto), neto: r2(c.total) };
  const anterior = bloque(sum('antRD'), prevRet, prevAmort);
  const acumulada = bloque(sum('acumRD'), prevRet + actual.ret, prevAmort + actual.amort);
  return {
    numero: c.numero, fecha: c.fechaCubicacion, itbisPct, retencionPct: Number(c.retencionPct) || 0,
    proyecto: proyecto.nombre || '', cliente: proyecto.cliente || '', cotizacion: proyecto.referenciaOdoo || '',
    contratista: proyecto.empresaEjecutora === 'prouco' ? 'Prouco Group Dominicana, SRL' : 'LH Super Techos, SRL',
    tareasCols, grupos, contrato: bloque(contratoSub, 0, 0), anterior, actual, acumulada,
    // v8.117.0: cómo va el anticipo (nota al pie)
    anticipo: Number(proyecto.anticipoMonto) > 0 ? {
      monto: r2(proyecto.anticipoMonto), pct: Number(proyecto.amortizacionPct) || 0,
      anterior: r2(prevAmort), estaCub: r2(actual.amort), acumulado: r2(prevAmort + actual.amort),
      pendiente: r2(Math.max(0, Number(proyecto.anticipoMonto) - prevAmort - actual.amort)),
      pctContrato: contratoSub > 0 ? (Number(proyecto.anticipoMonto) / (contratoSub * (1 + itbisPct / 100))) * 100 : 0,
    } : null,
  };
}

const pctDe = (rd, base) => (base > 0 ? (rd / base) * 100 : 0);

export function htmlCubicacionFormato(m, { membrete = '', membreteCss = '', conPrint = false } = {}) {
  const pa = (v) => (m.anticipo?.monto > 0 ? `${((v / m.anticipo.monto) * 100).toFixed(2)}%` : '');
  const T = m.tareasCols;
  const fila = (f, i, gi) => `<tr>
    <td class="c">${gi + 1}.${i + 1}</td><td>${esc(f.desc)}</td><td class="n">${num(f.cant)}</td><td class="n">${num(f.pu)}</td><td class="n">${num(f.valor)}</td>
    ${T.map(t => { const v = f.tareasM2[t.nombre]; return `<td class="n t">${v == null ? '' : num(v, 0)}</td>`; }).join('')}
    <td class="n s">${pct(pctDe(f.antRD, f.valor))}</td><td class="n">${f.antRD ? num(f.antRD) : '–'}</td>
    <td class="n s">${pct(pctDe(f.actRD, f.valor))}</td><td class="n b">${f.actRD ? num(f.actRD) : '–'}</td>
    <td class="n s">${pct(pctDe(f.acumRD, f.valor))}</td><td class="n">${num(f.acumRD)}</td></tr>`;
  const grupoHtml = (g, gi) => `<tr class="g"><td class="c">${gi + 1}.00</td><td>${esc(g.nombre)}</td><td></td><td></td><td class="n">${num(g.valor)}</td>
    ${T.map(() => '<td></td>').join('')}
    <td class="n s">${pct(pctDe(g.antRD, g.valor))}</td><td class="n">${num(g.antRD)}</td>
    <td class="n s">${pct(pctDe(g.actRD, g.valor))}</td><td class="n">${num(g.actRD)}</td>
    <td class="n s">${pct(pctDe(g.acumRD, g.valor))}</td><td class="n">${num(g.acumRD)}</td></tr>` + g.filas.map((f, i) => fila(f, i, gi)).join('');
  const pie = (k, label, extra = '') => `<tr class="p${extra}"><td colspan="4">${label}</td><td class="n">${k === 'ret' || k === 'amort' ? '' : num(m.contrato[k])}</td>
    ${T.length ? `<td colspan="${T.length}"></td>` : ''}
    <td></td><td class="n">${m.anterior[k] ? (k === 'ret' || k === 'amort' ? '– ' : '') + num(m.anterior[k]) : '–'}</td>
    <td></td><td class="n">${m.actual[k] ? (k === 'ret' || k === 'amort' ? '– ' : '') + num(m.actual[k]) : '–'}</td>
    <td></td><td class="n">${m.acumulada[k] ? (k === 'ret' || k === 'amort' ? '– ' : '') + num(m.acumulada[k]) : '–'}</td></tr>`;
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Cubicación ${m.numero} ${esc(m.cotizacion)} ${esc(m.cliente)}</title><style>
    @page { size: letter landscape; margin: 10mm; }
    body { font-family: Arial, sans-serif; color: #111; font-size: 9px; line-height: 1.35; ${conPrint ? '' : 'margin: 0; padding: 28px 30px; background: #fff;'} }
    ${membreteCss}
    .enc { border-collapse: collapse; margin-bottom: 8px; } .enc td { border: 1px solid #999; padding: 4px 6px; font-size: 10px; line-height: 1.4; vertical-align: middle; } .enc td.k { background: #F7D9C4; font-weight: bold; }
    table.cub { border-collapse: collapse; width: 100%; }
    .cub th, .cub td { border: 1px solid #bbb; padding: 3px 4px 4px; white-space: nowrap; line-height: 1.35; vertical-align: middle; }
    .cub th { background: #F7D9C4; font-size: 8.5px; text-align: center; }
    .cub th.blk { background: #E9B99A; }
    .cub td.n { text-align: right; font-variant-numeric: tabular-nums; } .cub td.c { text-align: center; }
    .cub td.t { color: #555; } .cub td.s { color: #555; } .cub td.b { font-weight: bold; }
    .cub tr.g td { background: #C9DAF0; font-weight: bold; }
    .cub tr.p td { font-weight: bold; background: #f4f4f4; } .cub tr.pn td { background: #DDEFD3; font-size: 10px; }
    .firmas { display: flex; gap: 60px; margin-top: 40px; } .firmas div { flex: 1; border-top: 1px solid #333; padding-top: 5px; text-align: center; font-size: 10px; }
  </style></head><body>${membrete}
  <table class="enc"><tr><td class="k">Proyecto:</td><td style="min-width:260px">${esc(m.proyecto)}</td><td class="k">Contratista:</td><td>${esc(m.contratista)}</td></tr>
    <tr><td class="k">Cliente:</td><td>${esc(m.cliente)}</td><td class="k">Cotización:</td><td>${esc(m.cotizacion)}</td></tr>
    <tr><td class="k">Cubicación No.:</td><td>${String(m.numero).padStart(3, '0')}</td><td class="k">Fecha:</td><td>${esc(m.fecha)}</td></tr></table>
  <table class="cub">
    <tr><th rowspan="2">No.</th><th rowspan="2" style="min-width:200px">DESCRIPCIÓN</th><th rowspan="2">CANT.<br>(m²)</th><th rowspan="2">P.U.<br>(RD$)</th><th rowspan="2">VALOR<br>(RD$)</th>
      ${T.length ? `<th colspan="${T.length}" class="blk">Avance en obra por tarea (m²)</th>` : ''}
      <th colspan="2" class="blk">Acumulada anterior</th><th colspan="2" class="blk">Esta cubicación</th><th colspan="2" class="blk">Acumulada actual</th></tr>
    <tr>${T.map(t => `<th>${esc(t.nombre)}${t.peso ? `<br>${t.peso}%` : ''}</th>`).join('')}<th>%</th><th>RD$</th><th>%</th><th>RD$</th><th>%</th><th>RD$</th></tr>
    ${m.grupos.map(grupoHtml).join('')}
    ${pie('sub', 'SUBTOTAL (COSTOS DIRECTOS)')}
    ${pie('itbis', `ITBIS (${m.itbisPct}%)`)}
    ${pie('total', 'TOTAL CON ITBIS')}
    ${(m.actual.ret || m.acumulada.ret) ? pie('ret', `RETENCIÓN (${m.retencionPct}%)`) : ''}
    ${(m.actual.amort || m.acumulada.amort) ? pie('amort', 'AMORTIZACIÓN DEL ANTICIPO') : ''}
    ${pie('neto', 'NETO A PAGAR', ' pn')}
  </table>
  ${m.anticipo ? `<table class="enc" style="margin-top:10px"><tr><td class="k" colspan="3">Amortización del anticipo (${m.anticipo.pct}% del total con ITBIS de cada cubicación)</td></tr>
    <tr><td></td><td class="k" style="text-align:right">RD$</td><td class="k" style="text-align:right">% del anticipo</td></tr>
    <tr><td>Anticipo recibido${m.anticipo.pctContrato ? ` (${m.anticipo.pctContrato.toFixed(2)}% del contrato con ITBIS)` : ''}</td><td style="text-align:right">RD$ ${num(m.anticipo.monto)}</td><td style="text-align:right">100.00%</td></tr>
    <tr><td>Amortizado en cubicaciones anteriores</td><td style="text-align:right">RD$ ${num(m.anticipo.anterior)}</td><td style="text-align:right">${pa(m.anticipo.anterior)}</td></tr>
    <tr><td>Amortizado en esta cubicación</td><td style="text-align:right">RD$ ${num(m.anticipo.estaCub)}</td><td style="text-align:right">${pa(m.anticipo.estaCub)}</td></tr>
    <tr><td><b>Total amortizado</b></td><td style="text-align:right"><b>RD$ ${num(m.anticipo.acumulado)}</b></td><td style="text-align:right"><b>${pa(m.anticipo.acumulado)}</b></td></tr>
    <tr><td><b>Pendiente por amortizar</b></td><td style="text-align:right;background:#FFF1C9"><b>RD$ ${num(m.anticipo.pendiente)}</b></td><td style="text-align:right;background:#FFF1C9"><b>${pa(m.anticipo.pendiente)}</b></td></tr></table>` : ''}
  <div style="margin-top:6px;color:#666">Se cubican los m² con el sistema completo terminado. Las columnas por tarea son el avance reportado en obra.</div>
  <div class="firmas"><div>Por ${esc(m.contratista)}</div><div>Revisado y aprobado por el cliente<br>Nombre, firma y fecha</div></div>
  ${conPrint ? '<script>window.onload = function(){ setTimeout(function(){ window.print(); }, 300); }<\/script>' : ''}
  </body></html>`;
}

// ---------- Excel (ExcelJS desde CDN, igual que html2canvas) ----------
function cargarExcelJS() {
  return new Promise((resolve, reject) => {
    if (typeof window !== 'undefined' && window.ExcelJS) return resolve(window.ExcelJS);
    const s = document.createElement('script');
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js';
    s.onload = () => resolve(window.ExcelJS);
    s.onerror = () => reject(new Error('No se pudo cargar ExcelJS'));
    document.head.appendChild(s);
  });
}

export async function descargarExcelCubicacion(m, nombreArchivo, { logoUrl = null, empresa = '' } = {}) {
  const ExcelJS = await cargarExcelJS();
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(`Cub ${String(m.numero).padStart(3, '0')}`, { pageSetup: { orientation: 'landscape', paperSize: 1, fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
  const T = m.tareasCols;
  const nT = T.length;
  const colAnt = 6 + nT; // primera columna de «Acumulada anterior»
  const ncols = colAnt + 5;
  const SALMON = 'FFF7D9C4', SALMON2 = 'FFE9B99A', AZUL = 'FFC9DAF0', VERDE = 'FFDDEFD3', GRIS = 'FFF4F4F4';
  const fill = (c, argb) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb } }; };
  const borde = { top: { style: 'thin', color: { argb: 'FFBBBBBB' } }, left: { style: 'thin', color: { argb: 'FFBBBBBB' } }, bottom: { style: 'thin', color: { argb: 'FFBBBBBB' } }, right: { style: 'thin', color: { argb: 'FFBBBBBB' } } };
  const RD = '#,##0.00', M2 = '#,##0.00', PCT = '0.0%';

  ws.columns = [{ width: 15 }, { width: 46 }, { width: 11 }, { width: 11 }, { width: 15 }, ...T.map(() => ({ width: 11 })), { width: 8 }, { width: 15 }, { width: 8 }, { width: 15 }, { width: 8 }, { width: 15 }];
  const enc = [['Proyecto:', m.proyecto, 'Contratista:', m.contratista], ['Cliente:', m.cliente, 'Cotización:', m.cotizacion], ['Cubicación No.:', String(m.numero).padStart(3, '0'), 'Fecha:', m.fecha]];
  // v8.117.1: logo de la empresa arriba (filas 1-4)
  const OFF = 4;
  if (logoUrl) {
    try {
      const blob = await (await fetch(logoUrl)).blob();
      const b64 = await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.onerror = rej; fr.readAsDataURL(blob); });
      const img = await new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = URL.createObjectURL(blob); });
      const alto = 56, ancho = img ? Math.round(alto * img.naturalWidth / img.naturalHeight) : 78;
      const id = wb.addImage({ base64: b64, extension: 'png' });
      ws.addImage(id, { tl: { col: 0.15, row: 0.15 }, ext: { width: Math.min(ancho, 100), height: alto } });
    } catch { /* sin logo si no carga */ }
  }
  if (empresa) { const c = ws.getRow(2).getCell(2); c.value = empresa; c.font = { bold: true, size: 14, color: { argb: 'FFCC0000' } }; }
  const t = ws.getRow(3).getCell(2); t.value = `CUBICACIÓN No. ${String(m.numero).padStart(3, '0')}`; t.font = { bold: true, size: 11 };
  enc.forEach((e, i) => {
    const r = ws.getRow(i + 1 + OFF);
    r.getCell(1).value = e[0]; 
    r.getCell(2).value = e[1];
    r.getCell(3).value = e[2]; ws.mergeCells(i + 1 + OFF, 3, i + 1 + OFF, 4);
    r.getCell(5).value = e[3];
    [1, 3].forEach(k => { fill(r.getCell(k), SALMON); r.getCell(k).font = { bold: true }; });
    [1, 2, 3, 5].forEach(k => { r.getCell(k).border = borde; });
  });
  const h1 = 5 + OFF, h2 = 6 + OFF;
  const set = (r, c, v, opts = {}) => { const cell = ws.getRow(r).getCell(c); cell.value = v; Object.assign(cell, opts); cell.border = borde; return cell; };
  ['No.', 'DESCRIPCIÓN', 'CANT. (m²)', 'P.U. (RD$)', 'VALOR (RD$)'].forEach((t, i) => { set(h1, i + 1, t); ws.mergeCells(h1, i + 1, h2, i + 1); });
  if (nT) { set(h1, 6, 'Avance en obra por tarea (m²)'); ws.mergeCells(h1, 6, h1, 5 + nT); T.forEach((t, i) => set(h2, 6 + i, t.peso ? `${t.nombre} (${t.peso}%)` : t.nombre)); }
  [['Acumulada anterior', colAnt], ['Esta cubicación', colAnt + 2], ['Acumulada actual', colAnt + 4]].forEach(([t, c]) => { set(h1, c, t); ws.mergeCells(h1, c, h1, c + 1); set(h2, c, '%'); set(h2, c + 1, 'RD$'); });
  for (let c = 1; c <= ncols; c++) for (const r of [h1, h2]) { const cell = ws.getRow(r).getCell(c); fill(cell, c >= 6 ? SALMON2 : SALMON); cell.font = { bold: true, size: 9 }; cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }; cell.border = borde; }
  ws.getRow(h2).height = 28;

  let r = h2 + 1;
  const filasValor = []; // para fórmulas de total
  m.grupos.forEach((g, gi) => {
    const rg = r++;
    const primera = r, ultima = r + g.filas.length - 1;
    set(rg, 1, `${gi + 1}.00`); set(rg, 2, g.nombre); set(rg, 3, null); set(rg, 4, null);
    set(rg, 5, { formula: `SUM(E${primera}:E${ultima})` }, { numFmt: RD });
    T.forEach((_, i) => set(rg, 6 + i, null));
    [colAnt + 1, colAnt + 3, colAnt + 5].forEach(c => {
      const L = ws.getColumn(c).letter;
      set(rg, c, { formula: `SUM(${L}${primera}:${L}${ultima})` }, { numFmt: RD });
      set(rg, c - 1, { formula: `IF(E${rg}=0,0,${L}${rg}/E${rg})` }, { numFmt: PCT });
    });
    for (let c = 1; c <= ncols; c++) { fill(ws.getRow(rg).getCell(c), AZUL); ws.getRow(rg).getCell(c).font = { bold: true }; }
    g.filas.forEach((f, i) => {
      set(r, 1, `${gi + 1}.${i + 1}`); set(r, 2, f.desc);
      set(r, 3, f.cant, { numFmt: M2 }); set(r, 4, f.pu, { numFmt: RD });
      set(r, 5, { formula: `C${r}*D${r}` }, { numFmt: RD });
      T.forEach((t, k) => set(r, 6 + k, f.tareasM2[t.nombre] ?? null, { numFmt: '#,##0' }));
      // m² de cada bloque como % del contrato; RD$ = % × valor
      [[f.ant, colAnt], [f.act, colAnt + 2], [f.acum, colAnt + 4]].forEach(([m2, c]) => {
        set(r, c, f.cant > 0 ? m2 / f.cant : 0, { numFmt: PCT });
        const L = ws.getColumn(c).letter;
        set(r, c + 1, { formula: `ROUND(${L}${r}*E${r},2)` }, { numFmt: RD });
      });
      ws.getRow(r).getCell(colAnt + 3).font = { bold: true };
      r++;
    });
    filasValor.push(rg);
  });
  r++;
  const refs = (col) => filasValor.map(x => `${col}${x}`).join(',');
  const L = (c) => ws.getColumn(c).letter;
  const pieFila = (label, fn, final = false) => {
    set(r, 1, label); ws.mergeCells(r, 1, r, 4);
    set(r, 5, fn('E'), { numFmt: RD });
    [colAnt + 1, colAnt + 3, colAnt + 5].forEach(c => set(r, c, fn(L(c)), { numFmt: RD }));
    for (let c = 1; c <= ncols; c++) { const cell = ws.getRow(r).getCell(c); fill(cell, final ? VERDE : GRIS); cell.font = { bold: true }; cell.border = borde; }
    return r++;
  };
  const rSub = pieFila('SUBTOTAL (COSTOS DIRECTOS)', (col) => ({ formula: `SUM(${refs(col)})` }));
  const rItb = pieFila(`ITBIS (${m.itbisPct}%)`, (col) => ({ formula: `ROUND(${col}${rSub}*${m.itbisPct / 100},2)` }));
  const rTot = pieFila('TOTAL CON ITBIS', (col) => ({ formula: `${col}${rSub}+${col}${rItb}` }));
  const conRet = m.actual.ret || m.acumulada.ret, conAm = m.actual.amort || m.acumulada.amort;
  const rRet = conRet ? pieFila(`RETENCIÓN (${m.retencionPct}%)`, (col) => col === 'E' ? null : (col === L(colAnt + 1) ? m.anterior.ret : col === L(colAnt + 3) ? m.actual.ret : m.acumulada.ret)) : null;
  const rAm = conAm ? pieFila('AMORTIZACIÓN DEL ANTICIPO', (col) => col === 'E' ? null : (col === L(colAnt + 1) ? m.anterior.amort : col === L(colAnt + 3) ? m.actual.amort : m.acumulada.amort)) : null;
  pieFila('NETO A PAGAR', (col) => col === 'E' ? { formula: `E${rTot}` } : ({ formula: `${col}${rTot}${rRet ? `-${col}${rRet}` : ''}${rAm ? `-${col}${rAm}` : ''}` }), true);
  r += 1;
  if (m.anticipo) {
    const a = m.anticipo;
    const filasA = [[`Amortización del anticipo (${a.pct}% del total con ITBIS de cada cubicación)`, null],
      [`Anticipo recibido${a.pctContrato ? ` (${a.pctContrato.toFixed(2)}% del contrato con ITBIS)` : ''}`, a.monto], ['Amortizado en cubicaciones anteriores', a.anterior], ['Amortizado en esta cubicación', a.estaCub]];
    const r0 = r;
    filasA.forEach(([t, v], i) => {
      set(r, 2, t); const cv = set(r, 3, v, { numFmt: RD }); ws.mergeCells(r, 3, r, 5);
      if (i === 0) { fill(ws.getRow(r).getCell(2), SALMON); ws.getRow(r).getCell(2).font = { bold: true }; set(r, 6, '% del anticipo', { font: { bold: true } }); fill(ws.getRow(r).getCell(6), SALMON); }
      else set(r, 6, { formula: `IF($C$${r0 + 1}=0,0,C${r}/$C$${r0 + 1})` }, { numFmt: '0.00%' });
      void cv; r++;
    });
    set(r, 2, 'Total amortizado', { font: { bold: true } }); set(r, 3, { formula: `C${r0 + 2}+C${r0 + 3}` }, { numFmt: RD, font: { bold: true } }); ws.mergeCells(r, 3, r, 5);
    set(r, 6, { formula: `IF($C$${r0 + 1}=0,0,C${r}/$C$${r0 + 1})` }, { numFmt: '0.00%', font: { bold: true } }); r++;
    set(r, 2, 'Pendiente por amortizar', { font: { bold: true } }); const cp = set(r, 3, { formula: `MAX(0,C${r0 + 1}-C${r - 1})` }, { numFmt: RD, font: { bold: true } }); fill(cp, 'FFFFF1C9'); ws.mergeCells(r, 3, r, 5);
    fill(set(r, 6, { formula: `IF($C$${r0 + 1}=0,0,C${r}/$C$${r0 + 1})` }, { numFmt: '0.00%', font: { bold: true } }), 'FFFFF1C9'); r += 2;
  }
  ws.getRow(r).getCell(2).value = 'Se cubican los m² con el sistema completo terminado. Las columnas por tarea son el avance reportado en obra.';
  ws.getRow(r).getCell(2).font = { italic: true, color: { argb: 'FF666666' }, size: 9 };
  ws.views = [{ state: 'frozen', xSplit: 2, ySplit: h2 }];

  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = nombreArchivo;
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
