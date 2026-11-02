// Lee en el navegador (o en Node) un formato de cotización devuelto por un proveedor (.xlsx generado por el portal).
// Se apoya en la hoja oculta "_portal" (manifiesto) para saber qué celda es qué; verifica que las cantidades no
// hayan sido alteradas y extrae precios unitarios, observaciones, notas y datos del oferente.
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
export const desesc = s => String(s == null ? '' : s).replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENT[e.toLowerCase()] || m));
const attrs = s => { const o = {}; for (const m of String(s).matchAll(/([\w:.-]+)\s*=\s*"([^"]*)"/g)) o[m[1]] = m[2]; return o; };
const textos = xml => [...String(xml).matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map(m => desesc(m[1])).join('');
// Celdas de una hoja: Map "A1" → valor (número, texto o booleano). sst = cadenas compartidas.
export function celdasDeHoja(xml, sst) {
  const out = new Map();
  for (const m of String(xml).matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
    const a = attrs(m[1]), inner = m[2] || ''; if (!a.r) continue;
    const v = /<v>([\s\S]*?)<\/v>/.exec(inner); const t = a.t;
    let val = null;
    if (t === 's') val = v ? sst[parseInt(v[1], 10)] ?? '' : '';
    else if (t === 'inlineStr') val = textos(inner);
    else if (t === 'str' || t === 'e') val = v ? desesc(v[1]) : '';
    else if (t === 'b') val = v ? v[1] === '1' : false;
    else if (v) { const n = parseFloat(v[1]); val = Number.isFinite(n) ? n : null; }
    if (val !== null && val !== '') out.set(a.r, val);
  }
  return out;
}
export const numero = v => { if (typeof v === 'number') return Number.isFinite(v) ? v : null; if (typeof v !== 'string') return null; const s = v.replace(/RD\$|US\$|\$|\s/gi, '').replace(/,/g, ''); if (!s) return null; const n = parseFloat(s); return Number.isFinite(n) ? n : null; };
const texto = v => (v == null ? '' : typeof v === 'number' ? (Number.isInteger(v) ? String(v) : String(v)) : String(v).trim());
// Fecha escrita por el oferente: número de serie de Excel → AAAA-MM-DD; texto tal cual.
const fecha = v => { if (typeof v === 'number' && v > 20000 && v < 80000) { const d = new Date(Math.round((v - 25569) * 86400000)); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`; } return texto(v); };

export async function leerCotizacionXlsx(data) {
  const { default: JSZip } = await import('jszip');
  let zip; try { zip = await JSZip.loadAsync(data); } catch { throw new Error('El archivo no es un Excel (.xlsx) válido.'); }
  const leer = async p => { const f = zip.file(p); return f ? f.async('string') : null; };
  const wb = await leer('xl/workbook.xml'); if (!wb) throw new Error('El archivo no es un Excel (.xlsx) válido.');
  const rels = (await leer('xl/_rels/workbook.xml.rels')) || ''; const relMap = {};
  for (const m of rels.matchAll(/<Relationship\b([^>]*?)\/?>/g)) { const a = attrs(m[1]); if (a.Id && a.Target) relMap[a.Id] = a.Target; }
  const hojas = [];
  for (const m of wb.matchAll(/<sheet\b([^>]*?)\/?>/g)) { const a = attrs(m[1]); const target = relMap[a['r:id']] || ''; hojas.push({ nombre: desesc(a.name || ''), ruta: target.startsWith('/') ? target.slice(1) : 'xl/' + target.replace(/^\.?\//, '') }); }
  const sstXml = (await leer('xl/sharedStrings.xml')) || '';
  const sst = [...sstXml.matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => textos(m[1]));
  const hojaPorNombre = async nombre => { const h = hojas.find(x => x.nombre === nombre); if (!h) return null; const xml = await leer(h.ruta); return xml ? celdasDeHoja(xml, sst) : null; };
  const port = await hojaPorNombre('_portal');
  if (!port) throw new Error('Este Excel no fue generado por el portal (no tiene la hoja de control "_portal"), por eso no se puede comparar.');
  let json = ''; for (let i = 1; port.has('A' + i); i++) json += String(port.get('A' + i));
  let manifiesto; try { manifiesto = JSON.parse(json); } catch { throw new Error('La hoja de control del archivo está dañada.'); }
  const alertas = [];
  if (manifiesto.v !== 1) alertas.push({ tipo: 'version', texto: `Formato de una versión distinta del portal (v${manifiesto.v}).` });
  // Datos del oferente
  const ho = (await hojaPorNombre(manifiesto.oferente.hoja)) || new Map(); const c = manifiesto.oferente.celdas;
  const oferente = { proveedor: texto(ho.get(c.proveedor)), rnc: texto(ho.get(c.rnc)), fecha: fecha(ho.get(c.fecha)), contacto: texto(ho.get(c.contacto)), telefono: texto(ho.get(c.telefono)), correo: texto(ho.get(c.correo)), validez: numero(ho.get(c.validez)), ejecucion: numero(ho.get(c.ejecucion)), garantia: numero(ho.get(c.garantia)) };
  if (!oferente.proveedor) alertas.push({ tipo: 'sin_proveedor', texto: 'No escribió el nombre del proveedor.' });
  // Partidas por oficina
  const oficinas = [];
  for (const o of manifiesto.oficinas) {
    const hs = await hojaPorNombre(o.hoja);
    if (!hs) { alertas.push({ tipo: 'hoja_faltante', texto: `Falta la hoja "${o.hoja}" (oficina ${o.codigo}).`, oficina: o.codigo }); oficinas.push({ codigo: o.codigo, nombre: o.nombre, hoja: o.hoja, faltante: true, partidas: o.partidas.map(p => ({ id: p.id, precio: null, cantidadRecibida: null, alterada: false, obs: '' })), notas: '' }); continue; }
    let alteradas = 0, sinPrecio = 0;
    const partidas = o.partidas.map(p => {
      const cant = numero(hs.get(o.colCantidad + p.fila)), precio = numero(hs.get(o.colPrecio + p.fila));
      const alterada = p.cantidad != null && (cant == null || Math.abs(cant - p.cantidad) > 0.005);
      if (alterada) alteradas++; if (p.cantidad != null && (precio == null || precio < 0)) sinPrecio++;
      return { id: p.id, precio: precio != null && precio >= 0 ? precio : null, cantidadRecibida: cant, alterada, obs: texto(hs.get(o.colObs + p.fila)) };
    });
    if (alteradas) alertas.push({ tipo: 'cantidad_alterada', texto: `${alteradas} ${alteradas === 1 ? 'cantidad alterada' : 'cantidades alteradas'} en la oficina ${o.codigo}; el comparativo usa las cantidades del levantamiento.`, oficina: o.codigo, n: alteradas });
    if (sinPrecio) alertas.push({ tipo: 'sin_precio', texto: `${sinPrecio} ${sinPrecio === 1 ? 'partida sin precio' : 'partidas sin precio'} en la oficina ${o.codigo}.`, oficina: o.codigo, n: sinPrecio });
    oficinas.push({ codigo: o.codigo, nombre: o.nombre, hoja: o.hoja, faltante: false, partidas, notas: texto(hs.get(o.celdas.notas)) });
  }
  return { manifiesto, oferente, oficinas, alertas };
}
