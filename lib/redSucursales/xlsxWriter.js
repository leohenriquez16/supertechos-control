// Escritor mínimo de .xlsx (OOXML) para el portal: sin dependencias aparte de jszip, corre en el navegador y en Node.
// Lo usan el formato de cotización (una oficina o paquete) y el cuadro comparativo. Identidad Banreservas.
// API: hoja() → { fila, str, num, form, estilo, merge, xml }, X (índices de estilos), libro({ hojas, logo }) → partes,
//      empaquetar(partes, tipo) → Blob/Uint8Array, descargarBlob(blob, nombre).

export const AZUL = 'FF264E72', NARANJA = 'FFF89420', GRIS = 'FF63666A', TEXTO = 'FF212529', BORDE = 'FFD5DDE5', BLANCO = 'FFFFFFFF';
const CELESTE_SUAVE = 'FFE6F6FD', ENTRADA = 'FFFFF9EC', FONDO = 'FFF7F9FB', FONDO2 = 'FFEEF2F6', VERDE_SUAVE = 'FFE3F5E9', AMARILLO = 'FFFFF4CC', ROJO_SUAVE = 'FFFDE8E8', VERDE = 'FF1F7A43', ROJO = 'FFB42318';
// Escapa XML y elimina los caracteres de control que XML 1.0 no admite (Excel rechazaría el archivo).
export const esc = s => String(s == null ? '' : s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const letra = c => { let s = ''; c += 1; while (c > 0) { const m = (c - 1) % 26; s = String.fromCharCode(65 + m) + s; c = Math.floor((c - 1) / 26); } return s; };
export const ref = (c, r) => letra(c) + r; // c: columna 0-based, r: fila 1-based
// Nombre de hoja válido para Excel: sin []:*?/\ ni apóstrofos, máximo 31 caracteres.
export const nombreHoja = s => String(s).replace(/[[\]:*?/\\]/g, ' ').replace(/'/g, '’').replace(/\s+/g, ' ').trim().slice(0, 31) || 'Hoja';
export const refHoja = (hoja, celda) => `'${String(hoja).replace(/'/g, "''")}'!${celda}`;

// --- estilos
const FUENTES = [
  { sz: 10, color: TEXTO }, { b: 1, sz: 14, color: AZUL }, { sz: 10, color: GRIS }, { b: 1, sz: 11, color: AZUL }, { b: 1, sz: 10, color: AZUL },
  { b: 1, sz: 9.5, color: BLANCO }, { i: 1, sz: 9, color: GRIS }, { b: 1, sz: 10, color: BLANCO }, { b: 1, sz: 10, color: TEXTO }, { sz: 9.5, color: TEXTO },
  { sz: 9.5, color: GRIS }, { b: 1, sz: 9.5, color: TEXTO }, { b: 1, sz: 9.5, color: VERDE }, { b: 1, sz: 9.5, color: ROJO },
];
const RELLENOS = [null, null, NARANJA, AZUL, CELESTE_SUAVE, ENTRADA, FONDO, FONDO2, VERDE_SUAVE, AMARILLO, ROJO_SUAVE];
const BORDES = [null, BORDE, NARANJA];
export const X = { base: 0, titulo: 1, subtitulo: 2, oficina: 3, franja: 4, etiqueta: 5, valor: 6, bloque: 7, entrada: 8, instruccion: 9, cabecera: 10, texto: 11, centro: 12, cantidad: 13, precio: 14, total: 15, banda: 16, subtotalEtq: 17, subtotalVal: 18, totalEtq: 19, totalVal: 20, notas: 21, pie: 22, obsOferente: 23, notaLev: 24, negrita: 25, minimo: 26, alerta: 27, alterada: 28, pct: 29, cabecera2: 30, numero: 31, valorWrap: 32 };
const XF = [
  { font: 0 }, { font: 1, al: 'left' }, { font: 2, al: 'left' }, { font: 3, al: 'left' }, { fill: 2 }, { font: 4, al: 'left' }, { font: 0, al: 'left', wrap: 1 },
  { font: 4, fill: 4, al: 'left' }, { font: 0, fill: 5, border: 2, al: 'left', wrap: 1, libre: 1 }, { font: 6, al: 'left', wrap: 1 },
  { font: 5, fill: 3, border: 1, al: 'center', wrap: 1 }, { font: 9, border: 1, al: 'left', wrap: 1 }, { font: 9, border: 1, al: 'center' }, { font: 9, border: 1, al: 'right', fmt: 164 },
  { font: 9, fill: 5, border: 2, al: 'right', fmt: 164, libre: 1 }, { font: 11, fill: 6, border: 1, al: 'right', fmt: 164 }, { font: 7, fill: 2, al: 'left' },
  { font: 4, fill: 7, border: 1, al: 'right' }, { font: 4, fill: 7, border: 1, al: 'right', fmt: 164 }, { font: 7, fill: 3, border: 1, al: 'right' }, { font: 7, fill: 3, border: 1, al: 'right', fmt: 164 },
  { font: 0, fill: 5, border: 2, al: 'left', wrap: 1, libre: 1, top: 1 }, { font: 6, al: 'left' }, { font: 9, fill: 5, border: 1, al: 'left', wrap: 1, libre: 1 }, { font: 10, border: 1, al: 'left', wrap: 1 }, { font: 8, al: 'left' },
  { font: 12, fill: 8, border: 1, al: 'right', fmt: 164 }, { font: 9, fill: 9, border: 1, al: 'center', wrap: 1 }, { font: 13, fill: 10, border: 1, al: 'right', fmt: 164 }, { font: 9, border: 1, al: 'right', fmt: 165 },
  { font: 4, fill: 7, border: 1, al: 'center', wrap: 1 }, { font: 9, border: 1, al: 'right' }, { font: 0, al: 'left', wrap: 1, top: 1 },
];
export function estilosXml() {
  const fonts = FUENTES.map(f => `<font>${f.b ? '<b/>' : ''}${f.i ? '<i/>' : ''}<sz val="${f.sz}"/><color rgb="${f.color}"/><name val="Arial"/><family val="2"/></font>`).join('');
  const fills = RELLENOS.map((c, i) => (i === 0 ? '<fill><patternFill patternType="none"/></fill>' : i === 1 ? '<fill><patternFill patternType="gray125"/></fill>' : `<fill><patternFill patternType="solid"><fgColor rgb="${c}"/><bgColor indexed="64"/></patternFill></fill>`)).join('');
  const borders = BORDES.map(c => (c ? `<border>${['left', 'right', 'top', 'bottom'].map(l => `<${l} style="thin"><color rgb="${c}"/></${l}>`).join('')}<diagonal/></border>` : '<border><left/><right/><top/><bottom/><diagonal/></border>')).join('');
  const xfs = XF.map(x => `<xf numFmtId="${x.fmt || 0}" fontId="${x.font || 0}" fillId="${x.fill || 0}" borderId="${x.border || 0}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1" applyProtection="1"><alignment horizontal="${x.al || 'general'}" vertical="${x.top ? 'top' : 'center'}"${x.wrap ? ' wrapText="1"' : ''}/><protection locked="${x.libre ? 0 : 1}"/></xf>`).join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="164" formatCode="#,##0.00"/><numFmt numFmtId="165" formatCode="0.0%"/></numFmts><fonts count="${FUENTES.length}">${fonts}</fonts><fills count="${RELLENOS.length}">${fills}</fills><borders count="${BORDES.length}">${borders}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${XF.length}">${xfs}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
}

// --- hoja en memoria → XML de worksheet
export function hoja() {
  const filas = new Map(), merges = [];
  const fila = (r, ht) => { if (!filas.has(r)) filas.set(r, { ht: null, cells: new Map() }); const f = filas.get(r); if (ht) f.ht = ht; return f; };
  const set = (c, r, v, s, tipo) => { fila(r).cells.set(c, { v, s, tipo }); };
  const str = (c, r, v, s) => set(c, r, v, s, 'str');
  const num = (c, r, v, s) => set(c, r, v, s, 'num');
  const form = (c, r, f, s, cache = 0) => set(c, r, { f, cache }, s, 'f');
  const estilo = (c, r, s) => { const f = fila(r); if (f.cells.has(c)) f.cells.get(c).s = s; else set(c, r, null, s, 'vacia'); };
  const merge = (c1, r1, c2, r2) => { merges.push(`${ref(c1, r1)}:${ref(c2, r2)}`); const s0 = fila(r1).cells.get(c1) ? fila(r1).cells.get(c1).s : undefined; for (let c = c1; c <= c2; c++) for (let r = r1; r <= r2; r++) if (!fila(r).cells.has(c)) set(c, r, null, s0, 'vacia'); };
  const xml = ({ cols = [], proteger = false, dibujo = false, seleccionada = false, congelar = 0 } = {}) => {
    const rows = [...filas.keys()].sort((a, b) => a - b).map(r => {
      const f = filas.get(r);
      const cells = [...f.cells.keys()].sort((a, b) => a - b).map(c => {
        const k = f.cells.get(c), R = ref(c, r), s = k.s != null ? ` s="${k.s}"` : '';
        if (k.tipo === 'str') return `<c r="${R}"${s} t="inlineStr"><is><t xml:space="preserve">${esc(k.v)}</t></is></c>`;
        if (k.tipo === 'num') return `<c r="${R}"${s}><v>${k.v}</v></c>`;
        if (k.tipo === 'f') return `<c r="${R}"${s}><f>${esc(k.v.f)}</f><v>${k.v.cache}</v></c>`;
        return `<c r="${R}"${s}/>`;
      }).join('');
      return `<row r="${r}"${f.ht ? ` ht="${f.ht}" customHeight="1"` : ''}>${cells}</row>`;
    }).join('');
    const pane = congelar ? `<pane ySplit="${congelar}" topLeftCell="A${congelar + 1}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A${congelar + 1}" sqref="A${congelar + 1}"/>` : '';
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0" showGridLines="0"${seleccionada ? ' tabSelected="1"' : ''}>${pane}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/>${cols.length ? `<cols>${cols.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>` : ''}<sheetData>${rows}</sheetData>${proteger ? '<sheetProtection sheet="1" objects="1" scenarios="1" formatColumns="0" formatRows="0"/>' : ''}${merges.length ? `<mergeCells count="${merges.length}">${merges.map(m => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : ''}<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup orientation="landscape" paperSize="1" fitToWidth="1" fitToHeight="0"/>${dibujo ? '<drawing r:id="rId1"/>' : ''}</worksheet>`;
  };
  return { fila, str, num, form, estilo, merge, xml };
}

// --- libro: hojas [{ nombre, xml, oculta }] (+ logo PNG en la primera hoja) → partes del paquete OOXML
export function libro({ hojas, logo }) {
  const tipoHoja = 'application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml';
  const partes = {
    '[Content_Types].xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${hojas.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${tipoHoja}"/>`).join('')}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${logo ? '<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>' : ''}</Types>`,
    '_rels/.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView xWindow="0" yWindow="0" windowWidth="24000" windowHeight="13000" activeTab="0"/></bookViews><sheets>${hojas.map((h, i) => `<sheet name="${esc(h.nombre)}" sheetId="${i + 1}"${h.oculta ? ' state="hidden"' : ''} r:id="rId${i + 1}"/>`).join('')}</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`,
    'xl/_rels/workbook.xml.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${hojas.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${hojas.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': estilosXml(),
  };
  hojas.forEach((h, i) => { partes[`xl/worksheets/sheet${i + 1}.xml`] = h.xml; });
  if (logo) {
    const px = 9525, ancho = 190, alto = Math.round(ancho * (logo.alto || 55) / (logo.ancho || 246));
    partes['xl/media/image1.png'] = logo.bytes;
    partes['xl/drawings/drawing1.xml'] = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><xdr:oneCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:colOff>50000</xdr:colOff><xdr:row>0</xdr:row><xdr:rowOff>50000</xdr:rowOff></xdr:from><xdr:ext cx="${ancho * px}" cy="${alto * px}"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="2" name="Logo Banreservas"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${ancho * px}" cy="${alto * px}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor></xdr:wsDr>`;
    partes['xl/drawings/_rels/drawing1.xml.rels'] = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image1.png"/></Relationships>`;
    partes['xl/worksheets/_rels/sheet1.xml.rels'] = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/></Relationships>`;
  }
  return partes;
}
export async function empaquetar(partes, tipo = 'blob') {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  Object.entries(partes).forEach(([ruta, contenido]) => zip.file(ruta, contenido));
  return zip.generateAsync({ type: tipo, compression: 'DEFLATE', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
export const nombreSeguro = s => String(s).replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();
export function descargarBlob(blob, nombre) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nombre; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
// Logo del portal para la primera hoja (si falla, el archivo sale sin logo pero completo).
export async function logoPortal() {
  try { const r = await fetch('/rs-brand/banreservas-logo.png'); if (r.ok && /image\/png/i.test(r.headers.get('content-type') || '')) return { bytes: await r.arrayBuffer(), ancho: 246, alto: 55 }; } catch { /* sin logo */ }
  return null;
}
// JSON en varias celdas de la columna A (Excel limita cada celda a 32,767 caracteres).
export const trozosJson = obj => { const s = JSON.stringify(obj), out = []; for (let i = 0; i < s.length; i += 30000) out.push(s.slice(i, i + 30000)); return out; };
