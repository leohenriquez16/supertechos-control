import { liquidacionesValidas, costoFueraDeRango, liquidacionAFecha, costoLiquidacionFijo } from './helpers/costoLiquidacion.js';
import { claveCotizacion, numeroDeCodigo, codigoRequisicion, agruparSalidasPorPedido, fechaOdooAIso, origenMencionaCotizacion } from './helpers/requisiciones.js';
// lib/odoo.js
// Cliente para comunicarse con la API de Odoo 17 Enterprise
// Usa XML-RPC (estándar de Odoo)
// v8.10.23: Soporte completo para secciones (áreas) y campo x_studio_referencias

/**
 * Hace una llamada al API XML-RPC de Odoo
 */
async function odooCall(url, db, uid, apiKey, model, method, args = [], kwargs = {}) {
  const xmlBody = `<?xml version='1.0'?>
<methodCall>
  <methodName>execute_kw</methodName>
  <params>
    <param><value><string>${db}</string></value></param>
    <param><value><int>${uid}</int></value></param>
    <param><value><string>${apiKey}</string></value></param>
    <param><value><string>${model}</string></value></param>
    <param><value><string>${method}</string></value></param>
    <param><value>${valueToXml(args)}</value></param>
    <param><value>${valueToXml(kwargs)}</value></param>
  </params>
</methodCall>`;

  const response = await fetch(`${url}/xmlrpc/2/object`, {
    method: 'POST',
    headers: { 'Content-Type': 'text/xml' },
    body: xmlBody,
  });

  if (!response.ok) {
    throw new Error(`Odoo HTTP error: ${response.status}`);
  }

  const text = await response.text();

  if (text.includes('<fault>')) {
    const errorMatch = text.match(/<string>([^<]+)<\/string>/);
    throw new Error(`Odoo error: ${errorMatch ? errorMatch[1] : 'unknown'}`);
  }

  return parseOdooResponse(text);
}

/**
 * Autentica con Odoo y obtiene el UID del usuario
 */
async function odooAuthenticate(url, db, username, apiKey) {
  const xmlBody = `<?xml version='1.0'?>
<methodCall>
  <methodName>authenticate</methodName>
  <params>
    <param><value><string>${db}</string></value></param>
    <param><value><string>${username}</string></value></param>
    <param><value><string>${apiKey}</string></value></param>
    <param><value><struct></struct></value></param>
  </params>
</methodCall>`;

  const response = await fetch(`${url}/xmlrpc/2/common`, {
    method: 'POST',
    headers: { 'Content-Type': 'text/xml' },
    body: xmlBody,
  });

  if (!response.ok) {
    throw new Error(`Odoo auth HTTP error: ${response.status}`);
  }

  const text = await response.text();

  if (text.includes('<fault>')) {
    throw new Error('Odoo authentication failed');
  }

  const uidMatch = text.match(/<int>(\d+)<\/int>/);
  if (!uidMatch) {
    throw new Error('Could not parse UID from Odoo response');
  }

  const uid = parseInt(uidMatch[1]);
  if (uid === 0 || isNaN(uid)) {
    throw new Error('Invalid credentials (uid=0)');
  }

  return uid;
}

// Convierte un valor JS a XML-RPC
function valueToXml(value) {
  if (value === null || value === undefined) {
    return '<nil/>';
  }
  if (typeof value === 'boolean') {
    return `<boolean>${value ? 1 : 0}</boolean>`;
  }
  if (typeof value === 'number') {
    return Number.isInteger(value)
      ? `<int>${value}</int>`
      : `<double>${value}</double>`;
  }
  if (typeof value === 'string') {
    const escaped = value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    return `<string>${escaped}</string>`;
  }
  if (Array.isArray(value)) {
    const items = value.map(v => `<value>${valueToXml(v)}</value>`).join('');
    return `<array><data>${items}</data></array>`;
  }
  if (typeof value === 'object') {
    const members = Object.entries(value)
      .map(([k, v]) => `<member><name>${k}</name><value>${valueToXml(v)}</value></member>`)
      .join('');
    return `<struct>${members}</struct>`;
  }
  return '<nil/>';
}

// Parser XML-RPC simplificado para responses
function parseOdooResponse(xml) {
  const valueMatch = xml.match(/<methodResponse>\s*<params>\s*<param>\s*<value>([\s\S]+)<\/value>\s*<\/param>/);
  if (!valueMatch) {
    throw new Error('Could not parse Odoo response');
  }
  return parseXmlValue(valueMatch[1].trim());
}

function parseXmlValue(xml) {
  xml = xml.trim();

  // Array
  const arrayMatch = xml.match(/^<array>\s*<data>([\s\S]*)<\/data>\s*<\/array>$/);
  if (arrayMatch) {
    const content = arrayMatch[1];
    return extractValues(content);
  }

  // Struct (objeto)
  if (xml.startsWith('<struct>')) {
    const obj = {};
    const inner = xml.slice('<struct>'.length, -'</struct>'.length);
    let pos = 0;
    while (pos < inner.length) {
      const memberStart = inner.indexOf('<member>', pos);
      if (memberStart === -1) break;
      const memberEnd = findMatchingClose(inner, memberStart, 'member');
      const memberContent = inner.slice(memberStart + '<member>'.length, memberEnd);
      const nameMatch = memberContent.match(/<name>([^<]+)<\/name>/);
      const valueStart = memberContent.indexOf('<value>');
      const valueEnd = findMatchingClose(memberContent, valueStart, 'value');
      const valueContent = memberContent.slice(valueStart + '<value>'.length, valueEnd);
      if (nameMatch) {
        obj[nameMatch[1]] = parseXmlValue(valueContent);
      }
      pos = memberEnd + '</member>'.length;
    }
    return obj;
  }

  // Tipos simples
  let m;
  if ((m = xml.match(/^<int>(-?\d+)<\/int>$/))) return parseInt(m[1]);
  if ((m = xml.match(/^<i4>(-?\d+)<\/i4>$/))) return parseInt(m[1]);
  if ((m = xml.match(/^<double>(-?[\d.]+)<\/double>$/))) return parseFloat(m[1]);
  if ((m = xml.match(/^<boolean>([01])<\/boolean>$/))) return m[1] === '1';
  if ((m = xml.match(/^<string>([\s\S]*)<\/string>$/))) {
    return m[1]
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&');
  }
  if (xml === '<nil/>' || xml === '') return null;

  return xml;
}

function findMatchingClose(text, openIdx, tag) {
  const openTag = `<${tag}>`;
  const closeTag = `</${tag}>`;
  let depth = 1;
  let pos = openIdx + openTag.length;
  while (depth > 0 && pos < text.length) {
    const nextOpen = text.indexOf(openTag, pos);
    const nextClose = text.indexOf(closeTag, pos);
    if (nextClose === -1) return -1;
    if (nextOpen !== -1 && nextOpen < nextClose) {
      depth++;
      pos = nextOpen + openTag.length;
    } else {
      depth--;
      if (depth === 0) return nextClose;
      pos = nextClose + closeTag.length;
    }
  }
  return -1;
}

function extractValues(content) {
  const result = [];
  let pos = 0;
  while (pos < content.length) {
    const valueStart = content.indexOf('<value>', pos);
    if (valueStart === -1) break;
    const valueEnd = findMatchingClose(content, valueStart, 'value');
    if (valueEnd === -1) break;
    const valueContent = content.slice(valueStart + '<value>'.length, valueEnd);
    result.push(parseXmlValue(valueContent));
    pos = valueEnd + '</value>'.length;
  }
  return result;
}

// ============================================================
// FUNCIONES PÚBLICAS
// ============================================================

/**
 * Lista cotizaciones aprobadas con sus secciones (áreas) y líneas de producto
 * v8.10.23: Incluye display_type para identificar secciones y notas
 */
// v8.63.0 (reclamaciones): cotizaciones de UN cliente en Odoo — para amarrar
// reclamaciones de obras viejas que existían antes del ERP. Solo lectura.
export async function buscarCotizacionesClienteOdoo(q) {
  const url = process.env.ODOO_URL, db = process.env.ODOO_DB;
  const username = process.env.ODOO_USERNAME, apiKey = process.env.ODOO_API_KEY;
  if (!url || !db || !username || !apiKey) throw new Error('Faltan variables ODOO_*');
  const uid = await odooAuthenticate(url, db, username, apiKey);
  const rows = await odooCall(url, db, uid, apiKey, 'sale.order', 'search_read',
    // v8.74.1: también por número de cotización ("5338" → ST-C5338)
    [['|', ['partner_id.name', 'ilike', q], ['name', 'ilike', q], ['state', 'in', ['sale', 'done']]]],
    { fields: ['name', 'partner_id', 'date_order', 'amount_total', 'company_id'], limit: 25, order: 'date_order desc' });
  return rows.map(r => ({
    referencia: r.name, cliente: r.partner_id ? r.partner_id[1] : '', partnerId: r.partner_id ? r.partner_id[0] : null,
    fecha: (r.date_order || '').slice(0, 10), monto: r.amount_total || 0,
    empresa: r.company_id ? r.company_id[1] : '',
  }));
}

export async function listarCotizacionesAprobadas() {
  const url = process.env.ODOO_URL;
  const db = process.env.ODOO_DB;
  const username = process.env.ODOO_USERNAME;
  const apiKey = process.env.ODOO_API_KEY;

  if (!url || !db || !username || !apiKey) {
    throw new Error('Faltan variables de entorno: ODOO_URL, ODOO_DB, ODOO_USERNAME, ODOO_API_KEY');
  }

  const uid = await odooAuthenticate(url, db, username, apiKey);

  // Leer cotizaciones confirmadas (state='sale')
  const cotizaciones = await odooCall(url, db, uid, apiKey, 'sale.order', 'search_read',
    [[['state', '=', 'sale']]],
    {
      // v8.17.45: incluir company_id para detectar si la cotización es de
      // Super Techos o Prouco (en Odoo cada empresa tiene su company_id).
      // v8.27.73: incluir currency_id — hay cotizaciones en USD y el importador
      // debe convertir el valor a RD$ (antes tomaba el número USD como pesos).
      fields: ['name', 'partner_id', 'date_order', 'amount_total', 'order_line', 'state', 'client_order_ref', 'x_studio_referencias', 'company_id', 'currency_id'],
      limit: 50,
      order: 'date_order desc',
    }
  );

  // v8.27.73: tasa USD→DOP del día según Odoo (DOP es la moneda base, rate=1).
  let tasaUsd = null;
  try {
    const cur = await odooCall(url, db, uid, apiKey, 'res.currency', 'search_read',
      [[['name', '=', 'USD']]], { fields: ['rate'], limit: 1 });
    const rate = Number(cur?.[0]?.rate || 0);
    if (rate > 0) tasaUsd = Math.round((1 / rate) * 100) / 100; // p.ej. 59.95
  } catch (_) { /* sin tasa → el importador avisa */ }

  // Leer TODAS las líneas incluyendo secciones y notas
  const lineIds = cotizaciones.flatMap(c => c.order_line || []);
  let lineas = [];
  if (lineIds.length > 0) {
    // Leer en lotes de 200 para evitar timeouts
    for (let i = 0; i < lineIds.length; i += 200) {
      const batch = lineIds.slice(i, i + 200);
      const batchResult = await odooCall(url, db, uid, apiKey, 'sale.order.line', 'read',
        [batch],
        { fields: ['order_id', 'product_id', 'name', 'product_uom_qty', 'price_unit', 'price_subtotal', 'display_type', 'sequence'] }
      );
      lineas = lineas.concat(batchResult);
    }
  }

  // Mapear líneas a sus cotizaciones
  const lineasPorOrden = {};
  for (const linea of lineas) {
    const orderId = Array.isArray(linea.order_id) ? linea.order_id[0] : linea.order_id;
    if (!lineasPorOrden[orderId]) lineasPorOrden[orderId] = [];
    lineasPorOrden[orderId].push(linea);
  }

  // v8.17.45: helper para mapear company_id de Odoo a nuestra clave interna.
  // El company_id de Odoo viene como [id, nombre]. Si el nombre incluye "SUPER
  // TECHOS" → super_techos. Si incluye "PROUCO" → prouco. Si no, null y el
  // admin lo asigna manualmente.
  const inferirEmpresaEmisora = (companyId) => {
    if (!Array.isArray(companyId)) return null;
    const nombre = String(companyId[1] || '').toUpperCase();
    if (nombre.includes('PROUCO')) return 'prouco';
    if (nombre.includes('SUPER TECHOS') || nombre.includes('LH SUPER')) return 'super_techos';
    return null;
  };

  // Combinar y estructurar con áreas
  return cotizaciones.map(c => {
    const lineasOrden = (lineasPorOrden[c.id] || []).sort((a, b) => (a.sequence || 0) - (b.sequence || 0));
    
    // Agrupar por secciones (áreas)
    const areas = [];
    let areaActual = null;

    for (const l of lineasOrden) {
      const tipo = l.display_type || false;
      
      if (tipo === 'line_section') {
        // Nueva área/sección
        areaActual = {
          nombre: l.name || 'Sin nombre',
          productos: [],
          notas: [],
        };
        areas.push(areaActual);
      } else if (tipo === 'line_note') {
        // Nota — agregar al área actual o como nota general
        if (areaActual) {
          areaActual.notas.push(l.name || '');
        }
      } else {
        // Línea de producto
        const producto = {
          id: l.id,
          nombre: l.name || '',
          producto: Array.isArray(l.product_id) ? l.product_id[1] : '',
          productoId: Array.isArray(l.product_id) ? l.product_id[0] : null,
          cantidad: l.product_uom_qty || 0,
          precioUnitario: l.price_unit || 0,
          subtotal: l.price_subtotal || 0,
        };
        
        if (areaActual) {
          areaActual.productos.push(producto);
        } else {
          // Producto sin sección — crear área "General"
          if (areas.length === 0 || areas[areas.length - 1].nombre !== 'General') {
            areaActual = { nombre: 'General', productos: [], notas: [] };
            areas.push(areaActual);
          }
          areas[areas.length - 1].productos.push(producto);
        }
      }
    }

    // Calcular m² por área (el mayor qty de producto en esa sección, excluyendo movilización)
    for (const area of areas) {
      const productosM2 = area.productos.filter(p => 
        !p.producto.toLowerCase().includes('movilización') &&
        !p.producto.toLowerCase().includes('movilizacion') &&
        !p.producto.toLowerCase().includes('transporte') &&
        !p.producto.toLowerCase().includes('precio ajustado') &&
        !p.producto.toLowerCase().includes('down payment')
      );
      area.m2 = productosM2.length > 0 
        ? Math.max(...productosM2.map(p => p.cantidad))
        : (area.productos.length > 0 ? area.productos[0].cantidad : 0);
    }

    return {
      id: c.id,
      referencia: c.name,
      referenciaCliente: c.client_order_ref || '',
      referencias: c.x_studio_referencias || '',
      cliente: Array.isArray(c.partner_id) ? c.partner_id[1] : '',
      clienteId: Array.isArray(c.partner_id) ? c.partner_id[0] : null,
      fechaOrden: c.date_order,
      montoTotal: c.amount_total,
      estado: c.state,
      // v8.27.73: moneda de la cotización + tasa USD→DOP del día (para convertir al importar)
      moneda: Array.isArray(c.currency_id) ? c.currency_id[1] : 'DOP',
      tasaUsd,
      // v8.17.45: empresa de nuestro lado que emitió la cotización
      empresaEmisora: inferirEmpresaEmisora(c.company_id),
      empresaOdoo: Array.isArray(c.company_id) ? c.company_id[1] : null,
      areas,
    };
  });
}

/**
 * Obtiene el detalle completo de una cotización específica por ID
 */
export async function obtenerCotizacion(cotizacionId) {
  const url = process.env.ODOO_URL;
  const db = process.env.ODOO_DB;
  const username = process.env.ODOO_USERNAME;
  const apiKey = process.env.ODOO_API_KEY;

  if (!url || !db || !username || !apiKey) {
    throw new Error('Faltan variables de entorno');
  }

  const uid = await odooAuthenticate(url, db, username, apiKey);

  const cotizaciones = await odooCall(url, db, uid, apiKey, 'sale.order', 'read',
    [[cotizacionId]],
    { fields: ['name', 'partner_id', 'date_order', 'amount_total', 'order_line', 'state', 'client_order_ref', 'x_studio_referencias'] }
  );

  if (!cotizaciones || cotizaciones.length === 0) {
    throw new Error('Cotización no encontrada');
  }

  const c = cotizaciones[0];
  const lineas = await odooCall(url, db, uid, apiKey, 'sale.order.line', 'read',
    [c.order_line],
    { fields: ['order_id', 'product_id', 'name', 'product_uom_qty', 'price_unit', 'price_subtotal', 'display_type', 'sequence'] }
  );

  lineas.sort((a, b) => (a.sequence || 0) - (b.sequence || 0));

  const areas = [];
  let areaActual = null;

  for (const l of lineas) {
    const tipo = l.display_type || false;
    if (tipo === 'line_section') {
      areaActual = { nombre: l.name || 'Sin nombre', productos: [], notas: [] };
      areas.push(areaActual);
    } else if (tipo === 'line_note') {
      if (areaActual) areaActual.notas.push(l.name || '');
    } else {
      const producto = {
        id: l.id,
        nombre: l.name || '',
        producto: Array.isArray(l.product_id) ? l.product_id[1] : '',
        productoId: Array.isArray(l.product_id) ? l.product_id[0] : null,
        cantidad: l.product_uom_qty || 0,
        precioUnitario: l.price_unit || 0,
        subtotal: l.price_subtotal || 0,
      };
      if (areaActual) {
        areaActual.productos.push(producto);
      } else {
        if (areas.length === 0 || areas[areas.length - 1].nombre !== 'General') {
          areaActual = { nombre: 'General', productos: [], notas: [] };
          areas.push(areaActual);
        }
        areas[areas.length - 1].productos.push(producto);
      }
    }
  }

  for (const area of areas) {
    const productosM2 = area.productos.filter(p =>
      !p.producto.toLowerCase().includes('movilización') &&
      !p.producto.toLowerCase().includes('movilizacion') &&
      !p.producto.toLowerCase().includes('transporte') &&
      !p.producto.toLowerCase().includes('precio ajustado') &&
      !p.producto.toLowerCase().includes('down payment')
    );
    area.m2 = productosM2.length > 0
      ? Math.max(...productosM2.map(p => p.cantidad))
      : (area.productos.length > 0 ? area.productos[0].cantidad : 0);
  }

  return {
    id: c.id,
    referencia: c.name,
    referenciaCliente: c.client_order_ref || '',
    referencias: c.x_studio_referencias || '',
    cliente: Array.isArray(c.partner_id) ? c.partner_id[1] : '',
    clienteId: Array.isArray(c.partner_id) ? c.partner_id[0] : null,
    fechaOrden: c.date_order,
    montoTotal: c.amount_total,
    estado: c.state,
    areas,
  };
}

// v8.74.3: la misma lectura, buscando la cotización por su referencia.
export async function obtenerCotizacionPorRef(ref) {
  const url = process.env.ODOO_URL, db = process.env.ODOO_DB;
  const username = process.env.ODOO_USERNAME, apiKey = process.env.ODOO_API_KEY;
  if (!url || !db || !username || !apiKey) throw new Error('Faltan variables ODOO_*');
  const uid = await odooAuthenticate(url, db, username, apiKey);
  const ids = await odooCall(url, db, uid, apiKey, 'sale.order', 'search', [[['name', '=', ref]]], { limit: 1 });
  if (!ids || !ids.length) throw new Error('Cotización no encontrada');
  return obtenerCotizacion(ids[0]);
}

/**
 * Obtiene los datos completos de un partner (cliente) de Odoo por ID
 */
export async function obtenerPartner(partnerId) {
  const url = process.env.ODOO_URL;
  const db = process.env.ODOO_DB;
  const username = process.env.ODOO_USERNAME;
  const apiKey = process.env.ODOO_API_KEY;

  if (!url || !db || !username || !apiKey) {
    throw new Error('Faltan variables de entorno: ODOO_URL, ODOO_DB, ODOO_USERNAME, ODOO_API_KEY');
  }

  const uid = await odooAuthenticate(url, db, username, apiKey);

  const partners = await odooCall(url, db, uid, apiKey, 'res.partner', 'read',
    [[partnerId]],
    { fields: ['name', 'vat', 'company_type', 'street', 'street2', 'city', 'phone', 'mobile', 'email', 'comment', 'parent_id', 'commercial_partner_id'] }
  );

  if (!partners || partners.length === 0) {
    throw new Error('Partner no encontrado en Odoo');
  }

  let p = partners[0];
  // v8.85.0: la cotización suele estar a nombre de un CONTACTO de la empresa ("TOWERS…, Marlix
  // Martínez"). El cliente es la empresa (commercial_partner_id); la persona va como contacto.
  let contacto = null;
  const comId = Array.isArray(p.commercial_partner_id) ? p.commercial_partner_id[0] : null;
  if (comId && comId !== p.id) {
    contacto = { nombre: String(p.name || '').split(',').pop().trim(), telefono: p.phone || p.mobile || null, email: p.email || null, odooPartnerId: p.id };
    const emp = await odooCall(url, db, uid, apiKey, 'res.partner', 'read', [[comId]],
      { fields: ['name', 'vat', 'company_type', 'street', 'street2', 'city', 'phone', 'mobile', 'email', 'comment'] });
    if (emp?.[0]) p = emp[0];
  }
  const direccion = [p.street, p.street2, p.city].filter(Boolean).join(', ');
  const telefono = p.phone || p.mobile || '';

  return {
    odooPartnerId: p.id,
    nombre: p.name || '',
    rnc: p.vat || '',
    tipo: p.company_type === 'person' ? 'persona' : 'empresa',
    direccion,
    telefonoPrincipal: telefono,
    emailPrincipal: p.email || '',
    nota: p.comment || '',
    contacto, // v8.85.0: persona de la empresa (o null)
  };
}

/**
 * v8.17.67: Busca facturas (account.move) ligadas a un Sale Order de Odoo.
 * Recibe `referenciaOdoo` (ej "S00123") o el id numérico del SO.
 * Devuelve array con cada factura POSTED encontrada:
 *   { id, numero, fecha, monto_total, estado, monto_pagado, ref_so }
 * Devuelve [] si no hay facturas o si el SO no existe.
 */
export async function buscarFacturasDeSO(referenciaOdoo) {
  const url = process.env.ODOO_URL;
  const db = process.env.ODOO_DB;
  const username = process.env.ODOO_USERNAME;
  const apiKey = process.env.ODOO_API_KEY;
  if (!url || !db || !username || !apiKey) {
    throw new Error('Faltan variables de entorno de Odoo');
  }
  const uid = await odooAuthenticate(url, db, username, apiKey);

  // 1) Resolver SO: puede venir como id numérico o como name "S00123"
  let soId = null;
  if (typeof referenciaOdoo === 'number') {
    soId = referenciaOdoo;
  } else {
    const sos = await odooCall(url, db, uid, apiKey, 'sale.order', 'search_read',
      [[['name', '=', String(referenciaOdoo)]]],
      { fields: ['id', 'name', 'invoice_ids'], limit: 1 }
    );
    if (!sos || sos.length === 0) return [];
    soId = sos[0].id;
  }

  // 2) Leer el SO con sus invoice_ids
  const sos = await odooCall(url, db, uid, apiKey, 'sale.order', 'read',
    [[soId]],
    { fields: ['name', 'invoice_ids'] }
  );
  if (!sos || sos.length === 0) return [];
  const invoiceIds = sos[0].invoice_ids || [];
  if (invoiceIds.length === 0) return [];

  // 3) Leer las facturas. Filtramos por state='posted' (las draft se ignoran).
  const facturas = await odooCall(url, db, uid, apiKey, 'account.move', 'read',
    [invoiceIds],
    { fields: ['name', 'invoice_date', 'amount_total', 'amount_residual', 'state', 'move_type'] }
  );

  return (facturas || [])
    .filter(f => f.state === 'posted' && (f.move_type === 'out_invoice' || f.move_type === 'out_refund'))
    .map(f => ({
      id: f.id,
      numero: f.name || '',
      fecha: f.invoice_date || null,
      monto_total: Number(f.amount_total || 0),
      monto_pagado: Number(f.amount_total || 0) - Number(f.amount_residual || 0),
      estado: f.state,
      tipo: f.move_type,
      ref_so: sos[0].name,
    }))
    .sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));
}

/**
 * Lista las facturas de VENTA posteadas de una empresa en un mes dado.
 * Fuente del reporte 607 (DGII) durante la transición a facturación nativa.
 *
 * @param {'super_techos'|'prouco'} empresa
 * @param {number} anio  (ej. 2026)
 * @param {number} mes   (1..12)
 * Devuelve array normalizado: { id, ncf, ncfModificado, rncCliente,
 *   clienteNombre, fecha, subtotal, itbis, total, tipo }.
 */
export async function listarFacturasVenta(empresa, anio, mes) {
  const url = process.env.ODOO_URL;
  const db = process.env.ODOO_DB;
  const username = process.env.ODOO_USERNAME;
  const apiKey = process.env.ODOO_API_KEY;
  if (!url || !db || !username || !apiKey) {
    throw new Error('Faltan variables de entorno de Odoo');
  }
  const uid = await odooAuthenticate(url, db, username, apiKey);

  // RNC de la empresa informante (para resolver su company_id en Odoo).
  const rncEmpresa = empresa === 'prouco' ? '131515541' : '130774331';

  // Resolver company_id por RNC (vat). Si no se encuentra, no se filtra por
  // empresa (mejor devolver de más y que el contador filtre, que romper).
  let companyId = null;
  try {
    const companies = await odooCall(url, db, uid, apiKey, 'res.company', 'search_read',
      [[]], { fields: ['id', 'name', 'vat'] });
    const norm = (v) => String(v || '').replace(/\D/g, '');
    const match = (companies || []).find(c => norm(c.vat) === rncEmpresa);
    if (match) companyId = match.id;
  } catch (_) { /* sigue sin filtro de empresa */ }

  // Rango del mes [primer día, último día].
  const desde = `${anio}-${String(mes).padStart(2, '0')}-01`;
  const ultimoDia = new Date(anio, mes, 0).getDate();
  const hasta = `${anio}-${String(mes).padStart(2, '0')}-${String(ultimoDia).padStart(2, '0')}`;

  const domain = [
    ['move_type', 'in', ['out_invoice', 'out_refund']],
    ['state', '=', 'posted'],
    ['invoice_date', '>=', desde],
    ['invoice_date', '<=', hasta],
  ];
  if (companyId) domain.push(['company_id', '=', companyId]);

  // Campos base + NCF de la localización dominicana. Si el campo l10n no
  // existe en esta instancia, Odoo lanza fault → reintentamos sin él.
  const camposBase = ['id', 'name', 'ref', 'invoice_date', 'amount_untaxed', 'amount_tax', 'amount_total', 'move_type', 'partner_id'];
  let facturas;
  try {
    facturas = await odooCall(url, db, uid, apiKey, 'account.move', 'search_read',
      [domain], { fields: [...camposBase, 'l10n_latam_document_number'], order: 'invoice_date asc' });
  } catch (_) {
    facturas = await odooCall(url, db, uid, apiKey, 'account.move', 'search_read',
      [domain], { fields: camposBase, order: 'invoice_date asc' });
  }
  if (!facturas || facturas.length === 0) return [];

  // RNC del cliente: leer res.partner.vat para los partners involucrados.
  const partnerIds = [...new Set(facturas.map(f => Array.isArray(f.partner_id) ? f.partner_id[0] : null).filter(Boolean))];
  const vatPorPartner = {};
  if (partnerIds.length > 0) {
    const partners = await odooCall(url, db, uid, apiKey, 'res.partner', 'read',
      [partnerIds], { fields: ['id', 'vat'] });
    for (const p of partners || []) vatPorPartner[p.id] = p.vat || '';
  }

  return facturas.map(f => {
    const pid = Array.isArray(f.partner_id) ? f.partner_id[0] : null;
    const pnombre = Array.isArray(f.partner_id) ? f.partner_id[1] : '';
    return {
      id: f.id,
      ncf: f.l10n_latam_document_number || f.ref || f.name || '',
      ncfModificado: '',
      rncCliente: pid ? (vatPorPartner[pid] || '') : '',
      clienteNombre: pnombre,
      fecha: f.invoice_date || null,
      subtotal: Number(f.amount_untaxed || 0),
      itbis: Number(f.amount_tax || 0),
      total: Number(f.amount_total || 0),
      tipo: f.move_type,
    };
  });
}

// v8.26.1: [Contabilidad Fase 2] credenciales + company_id por RNC (helper común).
async function odooConexionEmpresa(empresa) {
  const url = process.env.ODOO_URL, db = process.env.ODOO_DB;
  const username = process.env.ODOO_USERNAME, apiKey = process.env.ODOO_API_KEY;
  if (!url || !db || !username || !apiKey) throw new Error('Faltan variables de entorno de Odoo');
  const uid = await odooAuthenticate(url, db, username, apiKey);
  const rncEmpresa = empresa === 'prouco' ? '131515541' : '130774331';
  let companyId = null;
  try {
    const companies = await odooCall(url, db, uid, apiKey, 'res.company', 'search_read', [[]], { fields: ['id', 'name', 'vat'] });
    const norm = (v) => String(v || '').replace(/\D/g, '');
    const match = (companies || []).find(c => norm(c.vat) === rncEmpresa);
    if (match) companyId = match.id;
  } catch (_) { /* sin filtro de empresa */ }
  return { url, db, uid, apiKey, companyId };
}

// v8.26.1: catálogo de cuentas + diarios de la empresa, leídos de Odoo (read-only).
export async function listarCatalogoContableOdoo(empresa) {
  const { url, db, uid, apiKey, companyId } = await odooConexionEmpresa(empresa);
  const domain = companyId ? [['company_id', '=', companyId]] : [];
  const cuentas = await odooCall(url, db, uid, apiKey, 'account.account', 'search_read',
    [domain], { fields: ['id', 'code', 'name', 'account_type', 'deprecated'], limit: 3000, order: 'code asc' });
  const diarios = await odooCall(url, db, uid, apiKey, 'account.journal', 'search_read',
    [domain], { fields: ['id', 'code', 'name', 'type'], limit: 200, order: 'type asc, code asc' });
  return {
    cuentas: (cuentas || []).map(c => ({ odooId: c.id, codigo: c.code || '', nombre: c.name || '', tipo: c.account_type || '', activa: !c.deprecated })),
    diarios: (diarios || []).map(d => ({ odooId: d.id, codigo: d.code || '', nombre: d.name || '', tipo: d.type || '' })),
  };
}

// v8.26.1: facturas PENDIENTES de pago/cobro (CxP = in_invoice, CxC = out_invoice),
// posteadas, con saldo (not_paid/partial). Para las vistas Cuentas por Pagar/Cobrar.
export async function listarFacturasPendientesOdoo(empresa, tipo) {
  const { url, db, uid, apiKey, companyId } = await odooConexionEmpresa(empresa);
  const moveType = tipo === 'cxc' ? 'out_invoice' : 'in_invoice';
  const domain = [
    ['move_type', '=', moveType],
    ['state', '=', 'posted'],
    ['payment_state', 'in', ['not_paid', 'partial']],
  ];
  if (companyId) domain.push(['company_id', '=', companyId]);
  const facturas = await odooCall(url, db, uid, apiKey, 'account.move', 'search_read',
    [domain], {
      // v8.27.76: + currency_id — hay CxP en USD (Sherwin, Lucas, Crown…) que se mostraban
      // como RD$ y subestimaban el total (~US$300k pendientes).
      fields: ['id', 'name', 'partner_id', 'invoice_date', 'invoice_date_due', 'amount_total', 'amount_residual', 'l10n_latam_document_number', 'payment_state', 'currency_id'],
      limit: 1000, order: 'invoice_date_due asc',
    });
  // v8.27.76: tasa USD→DOP del día (DOP es base, rate=1)
  let tasaUsd = null;
  try {
    const cur = await odooCall(url, db, uid, apiKey, 'res.currency', 'search_read',
      [[['name', '=', 'USD']]], { fields: ['rate'], limit: 1 });
    const rate = Number(cur?.[0]?.rate || 0);
    if (rate > 0) tasaUsd = Math.round((1 / rate) * 100) / 100;
  } catch (_) { /* sin tasa → factor 1 y se muestra la moneda igual */ }
  return (facturas || []).map(f => {
    const moneda = Array.isArray(f.currency_id) ? f.currency_id[1] : 'DOP';
    const factor = moneda === 'USD' && tasaUsd ? tasaUsd : 1;
    return {
      id: f.id,
      documento: f.name || '',
      ncf: f.l10n_latam_document_number || '',
      tercero: Array.isArray(f.partner_id) ? f.partner_id[1] : '',
      fecha: f.invoice_date || null,
      vence: f.invoice_date_due || f.invoice_date || null,
      moneda,            // 'DOP' | 'USD' | …
      tasaUsd: moneda === 'USD' ? tasaUsd : null,
      totalOriginal: Number(f.amount_total || 0),       // en la moneda de la factura
      pendienteOriginal: Number(f.amount_residual || 0),
      total: Number(f.amount_total || 0) * factor,      // en RD$ (para totales)
      pendiente: Number(f.amount_residual || 0) * factor,
      estadoPago: f.payment_state, // not_paid | partial
    };
  });
}

// v8.28.0: saldos EN LIBROS de las cuentas de liquidez (asset_cash) + tasa USD del
// día. Para el tab Flujo de Caja: se muestran como referencia — mientras los bancos
// sigan sin conciliar en Odoo, la disponibilidad real se captura a mano en el flujo.
// v8.110.0: [Flujo de Caja] Disponibilidad bancaria por cuenta, leída de Odoo.
// Desde dic-2026 los bancos se concilian a diario, así que el saldo en libros de
// cada diario bancario es el saldo del banco hasta el último extracto cargado.
// Solo cuentan los diarios que son cuentas bancarias de verdad (nombre empieza por
// "Banco"); quedan fuera diarios puente ("Diario"), registros viejos (Lafise) y
// cuentas sin uso (Ademi). `alDiaHasta` = fecha del último movimiento del banco
// cargado en Odoo: dice hasta cuándo llegan los movimientos conocidos.
//
// v8.120.2: el semáforo de frescura NO puede usar `alDiaHasta`. Una cuenta de poco
// movimiento (ej. Banreservas ST) se ponía amarilla o roja sola por simple
// inactividad, aunque el extracto estuviera cargado al día: "sin movimientos desde
// el 15" se leía igual que "sin extracto desde el 15". `cargadoEl` responde la
// pregunta correcta —¿cuándo fue la última vez que entró data de este banco?— y es
// lo que manda el color. Se usa la fecha de creación del registro más reciente
// (fecha de importación/conciliación), no la fecha de la transacción.
// Nota Odoo 17: `account.bank.statement.date` es calculado a partir de las líneas,
// así que leer el extracto daría la misma fecha que el último movimiento.
const DIARIO_NO_DISPONIBLE = /diario|lafise|ademi/i;

// `create_date` de Odoo viene en UTC sin marca ("2026-12-17 14:23:01"); se pasa al
// día local para que una carga de la tarde no cuente como del día siguiente.
export const fechaLocalDeUtc = (s) => {
  if (!s) return null;
  const d = new Date(String(s).replace(' ', 'T') + 'Z');
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santo_Domingo' }).format(d);
};

export async function listarDisponibilidadBancariaOdoo(empresa) {
  const { url, db, uid, apiKey, companyId } = await odooConexionEmpresa(empresa);
  const domJ = [['type', '=', 'bank']];
  if (companyId) domJ.push(['company_id', '=', companyId]);
  const diarios = (await odooCall(url, db, uid, apiKey, 'account.journal', 'search_read',
    [domJ], { fields: ['id', 'name', 'bank_acc_number', 'currency_id', 'default_account_id'], limit: 200, order: 'name asc' }) || [])
    .filter(d => /^banco/i.test(d.name || '') && !DIARIO_NO_DISPONIBLE.test(d.name || '') && Array.isArray(d.default_account_id));

  let tasaUsd = null;
  try {
    const cur = await odooCall(url, db, uid, apiKey, 'res.currency', 'search_read',
      [[['name', '=', 'USD']]], { fields: ['rate'], limit: 1 });
    const rate = Number(cur?.[0]?.rate || 0);
    if (rate > 0) tasaUsd = Math.round((1 / rate) * 100) / 100;
  } catch (_) { /* sin tasa → el cliente usa la última conocida */ }

  const cuentas = await Promise.all(diarios.map(async (d) => {
    const domL = [['account_id', '=', d.default_account_id[0]], ['parent_state', '=', 'posted']];
    if (companyId) domL.push(['company_id', '=', companyId]);
    // Dos lecturas distintas sobre las mismas líneas: la de fecha mayor (último
    // movimiento) y la creada más recientemente (última carga). No tienen por qué
    // ser la misma línea: un extracto cargado hoy puede traer movimientos viejos.
    const [grupos, ultima, ultimaCarga] = await Promise.all([
      odooCall(url, db, uid, apiKey, 'account.move.line', 'read_group',
        [domL, ['balance:sum', 'amount_currency:sum'], []], {}),
      odooCall(url, db, uid, apiKey, 'account.bank.statement.line', 'search_read',
        [[['journal_id', '=', d.id]]], { fields: ['date'], order: 'date desc, id desc', limit: 1 }),
      odooCall(url, db, uid, apiKey, 'account.bank.statement.line', 'search_read',
        [[['journal_id', '=', d.id]]], { fields: ['create_date'], order: 'create_date desc, id desc', limit: 1 }),
    ]);
    const g = grupos?.[0] || {};
    const moneda = Array.isArray(d.currency_id) ? d.currency_id[1] : 'DOP';
    const enUsd = moneda === 'USD';
    // USD: el saldo en dólares es la suma en moneda de la cuenta; se convierte a la
    // tasa de HOY (el balance en RD$ de Odoo está a tasas históricas).
    const saldo = Number((enUsd ? g.amount_currency : g.balance) || 0);
    const numero = (String(d.bank_acc_number || '').match(/\d{6,}/) || (d.name || '').match(/\d{6,}/) || [''])[0];
    return {
      diarioId: d.id,
      nombre: (d.name || '').replace(/\s*[-–]?\s*\d{6,}\s*$/, '').trim() || d.name,
      numero,
      moneda,
      saldo: Math.round(saldo * 100) / 100,
      alDiaHasta: ultima?.[0]?.date || null,
      // Si `create_date` faltara o no parseara, se cae al último movimiento: peor
      // señal, pero nunca un rojo falso de "sin extracto" en una cuenta que sí tiene.
      cargadoEl: fechaLocalDeUtc(ultimaCarga?.[0]?.create_date) || ultima?.[0]?.date || null,
    };
  }));

  return {
    tasaUsd,
    // Fuera los diarios vacíos (duplicados o sin uso): sin saldo y sin extractos.
    cuentas: cuentas.filter(c => c.saldo !== 0 || c.alDiaHasta),
  };
}

// v8.27.50: cuentas analíticas (proyectos) de Odoo, read-only. Se usan para
// resolver el "número azul" (ej. ST-C5737, PG-C1269) al ID de la cuenta y armar
// el JSON de analytic_distribution que Odoo exige en la importación de facturas.
// En Odoo el identificador vive en `name` (a veces con prefijo "32004334: ST-C5321").
export async function listarCuentasAnaliticasOdoo() {
  const url = process.env.ODOO_URL;
  const db = process.env.ODOO_DB;
  const username = process.env.ODOO_USERNAME;
  const apiKey = process.env.ODOO_API_KEY;
  if (!url || !db || !username || !apiKey) {
    throw new Error('Faltan variables de entorno de Odoo');
  }
  const uid = await odooAuthenticate(url, db, username, apiKey);
  const cuentas = await odooCall(url, db, uid, apiKey, 'account.analytic.account', 'search_read',
    [[]], { fields: ['id', 'name'], limit: 5000, order: 'name asc' });
  return (cuentas || []).map(c => ({ id: c.id, name: c.name || '' }));
}

// v8.27.51: productos de COMPRA (purchase_ok) activos, read-only. El export los usa
// para resolver el concepto al NOMBRE EXACTO del producto de Odoo (el match del import
// es case-sensitive y algunos tienen sufijo, ej. "Materiales Varios (copia)").
export async function listarProductosCompraOdoo() {
  const url = process.env.ODOO_URL;
  const db = process.env.ODOO_DB;
  const username = process.env.ODOO_USERNAME;
  const apiKey = process.env.ODOO_API_KEY;
  if (!url || !db || !username || !apiKey) throw new Error('Faltan variables de entorno de Odoo');
  const uid = await odooAuthenticate(url, db, username, apiKey);
  // v8.27.53: el name de producto es TRADUCIBLE. El mismo producto (id 70) se llama "Gas"
  // en en_US y "GENERICO - Gas" en es_DO. Traemos AMBOS idiomas y los devolvemos como
  // aliases (id repetido con distintos nombres) para que el resolver matchee el concepto
  // de la IA (en inglés) y el mapeo del usuario (en español) → el mismo id.
  const dom = [['purchase_ok', '=', true], ['active', '=', true]];
  const [en, es] = await Promise.all([
    odooCall(url, db, uid, apiKey, 'product.product', 'search_read', [dom],
      { fields: ['id', 'name'], limit: 3000, order: 'name asc', context: { lang: 'en_US' } }),
    odooCall(url, db, uid, apiKey, 'product.product', 'search_read', [dom],
      { fields: ['id', 'name'], limit: 3000, order: 'name asc', context: { lang: 'es_DO' } }),
  ]);
  const seen = new Set();
  const out = [];
  for (const p of [...(en || []), ...(es || [])]) {
    const nombre = p.name || '';
    const key = `${p.id}::${nombre.toLowerCase()}`;
    if (!nombre || seen.has(key)) continue;
    seen.add(key);
    out.push({ id: p.id, name: nombre });
  }

  // v8.27.55: cuenta de gasto EFECTIVA por producto y por compañía. Odoo NO autocompleta
  // account_id al importar por CSV → la línea viola el check si va sin cuenta. Cuenta =
  // property_account_expense_id del producto (company-dependent) o, si no, la de su categoría
  // (property_account_expense_categ_id). Los ids de cuenta difieren por compañía.
  const ids = [...new Set((en || []).map(p => p.id))];
  const EMPRESAS = [{ key: 'super_techos', cid: 1 }, { key: 'prouco', cid: 2 }];
  const cuentas = {};       // { productId: { super_techos: accId, prouco: accId } }
  const cuentaDefault = {}; // { super_techos: accId, prouco: accId } (categoría "All / Saleable" = id 1)
  // v8.27.58: impuestos ITBIS de compra por compañía. El 18% es "precio incluido" → se manda
  // con price_unit=total y Odoo extrae el ITBIS por dentro (total exacto). Exento = 0%.
  const impuestos = {};     // { super_techos: {itbis18, exento}, prouco: {itbis18, exento} }
  for (const { key, cid } of EMPRESAS) {
    const cctx = { company_id: cid, allowed_company_ids: [cid] };
    const rows = ids.length
      ? await odooCall(url, db, uid, apiKey, 'product.product', 'read', [ids],
          { fields: ['id', 'property_account_expense_id', 'categ_id'], context: cctx })
      : [];
    const catIds = [...new Set((rows || []).map(r => (Array.isArray(r.categ_id) ? r.categ_id[0] : null)).filter(Boolean))];
    catIds.push(1); // categoría default "All / Saleable"
    const catRows = await odooCall(url, db, uid, apiKey, 'product.category', 'read', [[...new Set(catIds)]],
      { fields: ['id', 'property_account_expense_categ_id'], context: cctx });
    const catExp = {};
    for (const c of (catRows || [])) catExp[c.id] = Array.isArray(c.property_account_expense_categ_id) ? c.property_account_expense_categ_id[0] : null;
    cuentaDefault[key] = catExp[1] || null;
    for (const r of (rows || [])) {
      const prodExp = Array.isArray(r.property_account_expense_id) ? r.property_account_expense_id[0] : null;
      const catId = Array.isArray(r.categ_id) ? r.categ_id[0] : null;
      const acc = prodExp || (catId ? catExp[catId] : null) || null;
      if (!cuentas[r.id]) cuentas[r.id] = {};
      cuentas[r.id][key] = acc;
    }
    // v8.27.58: impuestos de compra por compañía (18% precio-incluido + Exento) por nombre.
    const tx = await odooCall(url, db, uid, apiKey, 'account.tax', 'search_read',
      [[['type_tax_use', '=', 'purchase'], ['company_id', '=', cid], ['name', 'in', ['18% ITBIS Incl. Compras', 'Exento ITBIS Compras']]]],
      { fields: ['id', 'name'], context: cctx });
    const porNombre = {};
    for (const t of (tx || [])) porNombre[t.name] = t.id;
    impuestos[key] = { itbis18: porNombre['18% ITBIS Incl. Compras'] || null, exento: porNombre['Exento ITBIS Compras'] || null };
  }
  return { productos: out, cuentas, cuentaDefault, impuestos };
}

// v8.27.51: busca proveedores por RNC (vat) para resolver el NOMBRE EXACTO en Odoo y
// evitar duplicados / fallos de match por nombre. Recibe array de RNC (dígitos).
export async function buscarProveedoresPorRncOdoo(rncs = []) {
  const digits = [...new Set((rncs || []).map(r => String(r || '').replace(/\D/g, '')).filter(Boolean))];
  if (digits.length === 0) return [];
  const url = process.env.ODOO_URL;
  const db = process.env.ODOO_DB;
  const username = process.env.ODOO_USERNAME;
  const apiKey = process.env.ODOO_API_KEY;
  if (!url || !db || !username || !apiKey) throw new Error('Faltan variables de entorno de Odoo');
  const uid = await odooAuthenticate(url, db, username, apiKey);
  const partners = await odooCall(url, db, uid, apiKey, 'res.partner', 'search_read',
    [[['vat', 'in', digits]]],
    { fields: ['id', 'name', 'vat', 'supplier_rank'], limit: 2000 });
  return (partners || []).map(p => ({ id: p.id, name: p.name || '', vat: p.vat || '', supplier_rank: p.supplier_rank || 0 }));
}

// v8.27.57: adjunta la FOTO de una factura de gasto a su bill en Odoo (ir.attachment).
// Casa la factura por `ref` (= NCF, que se importó) + compañía. ESCRIBE en Odoo (autorizado
// solo para adjuntos). No duplica: si ya hay un adjunto con ese nombre, no lo repite.
export async function adjuntarFotoFacturaOdoo({ empresa, ref, base64, filename, mimetype }) {
  if (!ref) return { ok: false, error: 'sin ref (NCF)' };
  if (!base64) return { ok: false, error: 'sin imagen' };
  const { url, db, uid, apiKey, companyId } = await odooConexionEmpresa(empresa);
  const domain = [['move_type', '=', 'in_invoice'], ['ref', '=', ref]];
  if (companyId) domain.push(['company_id', '=', companyId]);
  const moves = await odooCall(url, db, uid, apiKey, 'account.move', 'search_read',
    [domain], { fields: ['id'], limit: 1, order: 'id desc' });
  if (!moves || moves.length === 0) return { ok: true, adjuntado: false, motivo: 'factura no encontrada en Odoo' };
  const moveId = moves[0].id;
  const nombre = filename || `${ref}.jpg`;
  const existentes = await odooCall(url, db, uid, apiKey, 'ir.attachment', 'search_read',
    [[['res_model', '=', 'account.move'], ['res_id', '=', moveId], ['name', '=', nombre]]],
    { fields: ['id'], limit: 1 });
  if (existentes && existentes.length > 0) return { ok: true, adjuntado: false, motivo: 'ya estaba adjunta', moveId };
  const attId = await odooCall(url, db, uid, apiKey, 'ir.attachment', 'create',
    [{ name: nombre, datas: base64, res_model: 'account.move', res_id: moveId, type: 'binary', mimetype: mimetype || 'image/jpeg' }]);
  return { ok: true, adjuntado: true, moveId, attachmentId: attId };
}

// v8.27.61: verifica que las facturas exportadas ENTRARON en Odoo. Casa por ref (=NCF) +
// compañía; devuelve por NCF si existe el bill, su estado, monto y si tiene foto adjunta.
// Read-only. items = [{ncf, empresa}].
export async function verificarFacturasEnOdoo(items = []) {
  const url = process.env.ODOO_URL;
  const db = process.env.ODOO_DB;
  const username = process.env.ODOO_USERNAME;
  const apiKey = process.env.ODOO_API_KEY;
  if (!url || !db || !username || !apiKey) throw new Error('Faltan variables de entorno de Odoo');
  const uid = await odooAuthenticate(url, db, username, apiKey);

  const rncEmpresa = { super_techos: '130774331', prouco: '131515541' };
  const norm = (v) => String(v || '').replace(/\D/g, '');
  let companies = [];
  try { companies = await odooCall(url, db, uid, apiKey, 'res.company', 'search_read', [[]], { fields: ['id', 'vat'] }); } catch { /* sin filtro */ }
  const compId = (empresa) => { const m = (companies || []).find((c) => norm(c.vat) === rncEmpresa[empresa]); return m ? m.id : null; };

  const porEmpresa = {};
  for (const it of items) {
    const ncf = String(it?.ncf || '').trim();
    if (!ncf) continue;
    const emp = it?.empresa || '';
    (porEmpresa[emp] = porEmpresa[emp] || new Set()).add(ncf);
  }

  const resultado = {}; // ncf -> {found, moveId, name, state, montoOdoo, adjuntos}
  for (const [emp, refsSet] of Object.entries(porEmpresa)) {
    const refs = [...refsSet];
    const domain = [['move_type', '=', 'in_invoice'], ['ref', 'in', refs]];
    const cid = compId(emp);
    if (cid) domain.push(['company_id', '=', cid]);
    const moves = await odooCall(url, db, uid, apiKey, 'account.move', 'search_read',
      [domain], { fields: ['id', 'name', 'ref', 'state', 'amount_total'], order: 'id desc', limit: 2000 });
    const moveIds = (moves || []).map((mv) => mv.id);
    const attByMove = {};
    if (moveIds.length) {
      const atts = await odooCall(url, db, uid, apiKey, 'ir.attachment', 'search_read',
        [[['res_model', '=', 'account.move'], ['res_id', 'in', moveIds]]], { fields: ['res_id'], limit: 5000 });
      for (const a of (atts || [])) attByMove[a.res_id] = (attByMove[a.res_id] || 0) + 1;
    }
    const porRef = {};
    for (const mv of (moves || [])) { if (!porRef[mv.ref]) porRef[mv.ref] = mv; }
    for (const ncf of refs) {
      const mv = porRef[ncf];
      resultado[ncf] = mv
        ? { found: true, empresa: emp, moveId: mv.id, name: mv.name || '', state: mv.state, montoOdoo: Number(mv.amount_total || 0), adjuntos: attByMove[mv.id] || 0 }
        : { found: false, empresa: emp };
    }
  }
  return resultado;
}

// v8.27.63: valida el proveedor contra Odoo al capturar. Devuelve el partner que tiene ese
// RNC (porRnc) y los partners cuyo nombre se parece (porNombre). El modal cruza ambos para
// avisar/corregir cuando la IA lee mal el RNC o el nombre. Read-only.
export async function validarProveedorOdoo({ rnc, nombre } = {}) {
  const url = process.env.ODOO_URL;
  const db = process.env.ODOO_DB;
  const username = process.env.ODOO_USERNAME;
  const apiKey = process.env.ODOO_API_KEY;
  if (!url || !db || !username || !apiKey) throw new Error('Faltan variables de entorno de Odoo');
  const uid = await odooAuthenticate(url, db, username, apiKey);
  const rncD = String(rnc || '').replace(/\D/g, '');
  const nom = String(nombre || '').trim();

  let porRnc = null;
  if (rncD) {
    const r = await odooCall(url, db, uid, apiKey, 'res.partner', 'search_read',
      [[['vat', '=', rncD]]], { fields: ['id', 'name', 'vat', 'supplier_rank'], limit: 5 });
    if (r && r.length) { r.sort((a, b) => (b.supplier_rank || 0) - (a.supplier_rank || 0)); porRnc = { id: r[0].id, name: r[0].name || '', vat: r[0].vat || '' }; }
  }

  let porNombre = [];
  if (nom.length >= 4) {
    const r = await odooCall(url, db, uid, apiKey, 'res.partner', 'search_read',
      [[['name', 'ilike', nom], ['supplier_rank', '>', 0]]], { fields: ['id', 'name', 'vat'], limit: 5 });
    porNombre = (r || []).map((p) => ({ id: p.id, name: p.name || '', vat: p.vat || '' }));
  }

  return { porRnc, porNombre };
}

/**
 * Test simple: solo verifica que las credenciales funcionen
 */
export async function testConexion() {
  const url = process.env.ODOO_URL;
  const db = process.env.ODOO_DB;
  const username = process.env.ODOO_USERNAME;
  const apiKey = process.env.ODOO_API_KEY;

  if (!url) return { ok: false, error: 'Falta ODOO_URL en variables de entorno' };
  if (!db) return { ok: false, error: 'Falta ODOO_DB en variables de entorno' };
  if (!username) return { ok: false, error: 'Falta ODOO_USERNAME en variables de entorno' };
  if (!apiKey) return { ok: false, error: 'Falta ODOO_API_KEY en variables de entorno' };

  try {
    const uid = await odooAuthenticate(url, db, username, apiKey);
    return { ok: true, uid, db, url, username };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

// ============================================================
// v8.30.2: Resumen de actividad por usuario (tablero Carga y Actividad)
// SOLO LECTURA — cuenta quién creó qué en Odoo en el rango, usando el
// create_uid/create_date que Odoo guarda en todos los registros.
// ============================================================
export async function resumenActividadOdoo(desde) {
  const url = process.env.ODOO_URL;
  const db = process.env.ODOO_DB;
  const username = process.env.ODOO_USERNAME;
  const apiKey = process.env.ODOO_API_KEY;
  if (!url || !db || !username || !apiKey) {
    throw new Error('Faltan variables de entorno de Odoo');
  }
  const uid = await odooAuthenticate(url, db, username, apiKey);

  const porUsuario = async (model, dom = []) => {
    try {
      const r = await odooCall(url, db, uid, apiKey, model, 'read_group',
        [[...dom, ['create_date', '>=', desde]], ['create_uid'], ['create_uid']], { lazy: false });
      const out = {};
      (r || []).forEach(x => { if (x.create_uid) out[x.create_uid[1]] = x.__count; });
      return out;
    } catch (e) { return { _error: String(e?.message || e).slice(0, 80) }; }
  };

  const [ocs, factProv, factCli, contactos, pagos, banco] = await Promise.all([
    porUsuario('purchase.order'),
    porUsuario('account.move', [['move_type', '=', 'in_invoice']]),
    porUsuario('account.move', [['move_type', '=', 'out_invoice']]),
    porUsuario('res.partner'),
    porUsuario('account.payment'),
    porUsuario('account.bank.statement.line'),
  ]);

  // Ciclo OC: borrador → confirmada (horas promedio)
  let cicloOcHoras = null;
  try {
    const rows = await odooCall(url, db, uid, apiKey, 'purchase.order', 'search_read',
      [[['create_date', '>=', desde], ['state', '=', 'purchase'], ['date_approve', '!=', false]]],
      { fields: ['create_date', 'date_approve'], limit: 300 });
    const difs = (rows || []).map(o => (new Date(o.date_approve + 'Z') - new Date(o.create_date + 'Z')) / 3600000).filter(h => h >= 0);
    if (difs.length) cicloOcHoras = difs.reduce((s, h) => s + h, 0) / difs.length;
  } catch (e) { /* opcional */ }

  // Cola: OCs en borrador ahora mismo
  let ocsEnBorrador = null;
  try {
    ocsEnBorrador = await odooCall(url, db, uid, apiKey, 'purchase.order', 'search_count', [[['state', '=', 'draft']]], {});
  } catch (e) { /* opcional */ }

  return { ocs, factProv, factCli, contactos, pagos, banco, cicloOcHoras, ocsEnBorrador };
}

// v8.31.0: estado de cotizaciones (sale.order) por referencia — para cerrar el
// proceso de levantamiento cuando la cotización sale ENVIADA en Odoo.
export async function estadoCotizacionesOdoo(refs) {
  const url = process.env.ODOO_URL;
  const db = process.env.ODOO_DB;
  const username = process.env.ODOO_USERNAME;
  const apiKey = process.env.ODOO_API_KEY;
  if (!url || !db || !username || !apiKey || !refs?.length) return {};
  const uid = await odooAuthenticate(url, db, username, apiKey);
  const rows = await odooCall(url, db, uid, apiKey, 'sale.order', 'search_read',
    [[['name', 'in', refs]]], { fields: ['name', 'state'] });
  const out = {};
  (rows || []).forEach(r => { out[r.name] = r.state; }); // draft | sent | sale | cancel
  return out;
}

// ============================================================
// v8.32.0: Analíticas ↔ proyectos — match por convención de nombre.
// La analítica se llama empezando por la referencia de la cot ORIGINAL
// (ST-C1234…). Devuelve, por referencia: la analítica que matchea y TODAS
// las cotizaciones (sale.order confirmadas o enviadas) que apuntan a esa
// analítica — la original y sus SUB-COTIZACIONES.
// ============================================================
export async function matchAnaliticasProyectos(referencias) {
  const url = process.env.ODOO_URL;
  const db = process.env.ODOO_DB;
  const username = process.env.ODOO_USERNAME;
  const apiKey = process.env.ODOO_API_KEY;
  if (!url || !db || !username || !apiKey || !referencias?.length) return {};
  const uid = await odooAuthenticate(url, db, username, apiKey);

  // Todas las analíticas (una vez) → match por prefijo de nombre.
  const analiticas = await odooCall(url, db, uid, apiKey, 'account.analytic.account', 'search_read',
    [[]], { fields: ['id', 'name'], limit: 5000 });
  const porRef = {};
  const idsAnaliticas = [];
  referencias.forEach(ref => {
    const r = String(ref).trim().toUpperCase();
    const a = (analiticas || []).find(x => (x.name || '').trim().toUpperCase().startsWith(r));
    porRef[ref] = { analiticaId: a?.id || null, analiticaNombre: a?.name || null, cotizaciones: [] };
    if (a?.id) idsAnaliticas.push(a.id);
  });
  if (!idsAnaliticas.length) return porRef;

  // Cotizaciones (SO) que apuntan a esas analíticas — original + sub-cots.
  let sos = [];
  try {
    sos = await odooCall(url, db, uid, apiKey, 'sale.order', 'search_read',
      [[['analytic_account_id', 'in', idsAnaliticas], ['state', 'in', ['sent', 'sale']]]],
      { fields: ['name', 'amount_untaxed', 'amount_total', 'state', 'analytic_account_id'], limit: 2000 });
  } catch (e) {
    // instancias sin el campo en SO — devolvemos solo el match de analíticas
    return porRef;
  }
  Object.values(porRef).forEach(v => {
    if (!v.analiticaId) return;
    v.cotizaciones = (sos || []).filter(s => s.analytic_account_id && s.analytic_account_id[0] === v.analiticaId)
      .map(s => ({ ref: s.name, monto: s.amount_untaxed, montoConItbis: s.amount_total, estado: s.state }));
  });
  return porRef;
}

// ============================================================
// v8.39.0: ORDEN DE COMPRA en BORRADOR desde una cotización leída por la IA.
// Crea purchase.order state=draft (Lily la revisa/completa en Odoo antes de
// confirmar — nada se confirma solo). Proveedor: por RNC primero, luego por
// nombre; productos: match por similitud purchase_ok, y lo que no matchea va
// en las notas de la OC para que compras lo complete a mano.
// ============================================================
export async function crearOrdenCompraBorradorOdoo({ empresa, proveedorRnc, proveedorNombre, lineas = [], origin = '', notas = '' }) {
  const { url, db, uid, apiKey, companyId } = await odooConexionEmpresa(empresa);

  // 1 · Proveedor: RNC exacto → nombre ilike. Sin proveedor no hay OC.
  let partner = null;
  const rncDigits = String(proveedorRnc || '').replace(/\D/g, '');
  if (rncDigits) {
    const ps = await odooCall(url, db, uid, apiKey, 'res.partner', 'search_read',
      [[['vat', 'in', [rncDigits]]]], { fields: ['id', 'name'], limit: 1 });
    if (ps && ps.length) partner = ps[0];
  }
  if (!partner && proveedorNombre) {
    const ps = await odooCall(url, db, uid, apiKey, 'res.partner', 'search_read',
      [[['name', 'ilike', proveedorNombre], ['supplier_rank', '>', 0]]], { fields: ['id', 'name'], limit: 1 });
    if (ps && ps.length) partner = ps[0];
    if (!partner) {
      const ps2 = await odooCall(url, db, uid, apiKey, 'res.partner', 'search_read',
        [[['name', 'ilike', proveedorNombre]]], { fields: ['id', 'name'], limit: 1 });
      if (ps2 && ps2.length) partner = ps2[0];
    }
  }
  if (!partner) {
    return { ok: false, error: `Proveedor no encontrado en Odoo: "${proveedorNombre || proveedorRnc || '—'}". Créalo en Odoo (con su RNC) y reintenta.` };
  }

  // 2 · Productos: por cada línea, match ilike con las primeras palabras significativas.
  const sinMatch = [];
  const orderLines = [];
  for (const ln of lineas) {
    const desc = String(ln.descripcion || '').trim();
    if (!desc) continue;
    const palabras = desc.split(/\s+/).filter(w => w.length > 2).slice(0, 2).join('%');
    let prod = null;
    if (palabras) {
      const prods = await odooCall(url, db, uid, apiKey, 'product.product', 'search_read',
        [[['purchase_ok', '=', true], ['active', '=', true], ['name', 'ilike', palabras]]],
        { fields: ['id', 'name'], limit: 1 });
      if (prods && prods.length) prod = prods[0];
    }
    if (prod) {
      orderLines.push([0, 0, {
        product_id: prod.id, name: desc,
        product_qty: Number(ln.cantidad) > 0 ? Number(ln.cantidad) : 1,
        ...(Number(ln.precioUnitario) > 0 ? { price_unit: Number(ln.precioUnitario) } : {}),
      }]);
    } else {
      sinMatch.push(`${desc}${ln.cantidad ? ` (${ln.cantidad})` : ''}${ln.precioUnitario ? ` @ ${ln.precioUnitario}` : ''}`);
    }
  }
  if (orderLines.length === 0 && sinMatch.length === 0) {
    return { ok: false, error: 'La cotización no tiene líneas legibles.' };
  }

  // 3 · Crear la OC en borrador (state draft por defecto).
  const notasFinal = [notas, sinMatch.length ? `⚠ Renglones SIN producto en Odoo (agregar a mano):\n- ${sinMatch.join('\n- ')}` : '']
    .filter(Boolean).join('\n\n');
  const vals = {
    partner_id: partner.id,
    ...(companyId ? { company_id: companyId } : {}),
    ...(origin ? { origin } : {}),
    ...(notasFinal ? { notes: notasFinal } : {}),
    ...(orderLines.length ? { order_line: orderLines } : {}),
  };
  const ocId = await odooCall(url, db, uid, apiKey, 'purchase.order', 'create', [vals]);
  const oc = await odooCall(url, db, uid, apiKey, 'purchase.order', 'read', [[ocId]], { fields: ['name', 'state'] });
  return {
    ok: true, id: ocId, name: (oc && oc[0]?.name) || String(ocId), estado: (oc && oc[0]?.state) || 'draft',
    proveedor: partner.name, lineas: orderLines.length, sinMatch,
  };
}

// v8.41.0: buscar SUPLIDORES en Odoo por nombre o RNC — para vincular la entidad
// suplidor del ERP con su res.partner (espejo: el nombre se alinea al de Odoo).
export async function buscarSuplidoresOdoo(q) {
  const url = process.env.ODOO_URL, db = process.env.ODOO_DB;
  const username = process.env.ODOO_USERNAME, apiKey = process.env.ODOO_API_KEY;
  if (!url || !db || !username || !apiKey) throw new Error('Faltan variables de entorno de Odoo');
  const uid = await odooAuthenticate(url, db, username, apiKey);
  const digits = String(q || '').replace(/\D/g, '');
  const dom = digits.length >= 9
    ? [['vat', 'ilike', digits]]
    : [['supplier_rank', '>', 0], ['name', 'ilike', String(q || '').trim()]];
  const ps = await odooCall(url, db, uid, apiKey, 'res.partner', 'search_read',
    [dom], { fields: ['id', 'name', 'vat', 'supplier_rank'], limit: 8 });
  return (ps || []).map(p => ({ id: p.id, name: p.name || '', vat: p.vat || '' }));
}

// v8.46.0: COSTOS REALES por cuenta analítica (rentabilidad por obra).
// Lee account.analytic.line de la(s) cuenta(s): las compras/facturas de proveedor
// imputadas a la obra entran con amount NEGATIVO; ingresos con positivo.
// Devuelve total de costo (positivo) + desglose por línea para el detalle.
export async function costosAnaliticaOdoo(analiticaIds) {
  const url = process.env.ODOO_URL;
  const db = process.env.ODOO_DB;
  const username = process.env.ODOO_USERNAME;
  const apiKey = process.env.ODOO_API_KEY;
  if (!url || !db || !username || !apiKey) throw new Error('Faltan variables de entorno de Odoo');
  const ids = (Array.isArray(analiticaIds) ? analiticaIds : [analiticaIds])
    .map(n => Number(n)).filter(n => n > 0);
  if (!ids.length) return { totalCosto: 0, totalIngreso: 0, lineas: [] };
  const uid = await odooAuthenticate(url, db, username, apiKey);
  const rows = await odooCall(url, db, uid, apiKey, 'account.analytic.line', 'search_read',
    [[['account_id', 'in', ids]]],
    { fields: ['id', 'date', 'name', 'amount', 'product_id', 'partner_id', 'account_id'], limit: 5000, order: 'date asc' });
  let totalCosto = 0, totalIngreso = 0;
  const lineas = (rows || []).map(l => {
    const amount = Number(l.amount) || 0;
    if (amount < 0) totalCosto += -amount; else totalIngreso += amount;
    return {
      id: l.id, fecha: l.date || '', concepto: l.name || '',
      monto: amount,
      producto: Array.isArray(l.product_id) ? l.product_id[1] : null,
      proveedor: Array.isArray(l.partner_id) ? l.partner_id[1] : null,
      cuenta: Array.isArray(l.account_id) ? l.account_id[1] : null,
    };
  });
  return { totalCosto: Math.round(totalCosto * 100) / 100, totalIngreso: Math.round(totalIngreso * 100) / 100, lineas };
}

// v8.47.0: SALIDAS DE ALMACÉN por referencia de cotización (rentabilidad por obra).
// Los despachos a obra se registran en Odoo como delivery orders (stock.picking
// outgoing, done) con la referencia en `origin` (a veces con formato libre:
// "ST 5716" vs "ST-C5716"). Buscamos por el número de la referencia y agregamos
// las cantidades hechas por producto.
// v8.49.5: salidas de almacén PENDIENTES en Odoo — las entregas que generan las ventas
// confirmadas (stock.picking outgoing, sin hacer). El módulo Almacén las importa como
// despachos para alistar con firma. READ-ONLY: no se escribe nada en Odoo.
export async function salidasPendientesOdoo() {
  const url = process.env.ODOO_URL;
  const db = process.env.ODOO_DB;
  const username = process.env.ODOO_USERNAME;
  const apiKey = process.env.ODOO_API_KEY;
  if (!url || !db || !username || !apiKey) throw new Error('Faltan variables de entorno de Odoo');
  const uid = await odooAuthenticate(url, db, username, apiKey);
  // Solo desde HOY en adelante (pedido de Leo 2026-08-28): Odoo arrastra ~76 entregas
  // sin validar desde 2021-22 y no queremos halar nada viejo — limpieza aparte.
  const desde = '2026-08-28';
  const picks = await odooCall(url, db, uid, apiKey, 'stock.picking', 'search_read',
    [[['picking_type_id.code', '=', 'outgoing'], ['state', 'in', ['confirmed', 'assigned', 'waiting']], ['scheduled_date', '>=', desde]]],
    { fields: ['id', 'name', 'origin', 'scheduled_date', 'partner_id', 'state', 'company_id'], limit: 100, order: 'scheduled_date desc' });
  if (!picks || !picks.length) return { pendientes: [] };
  const ids = picks.map(p => p.id);
  const moves = await odooCall(url, db, uid, apiKey, 'stock.move', 'search_read',
    [[['picking_id', 'in', ids], ['state', 'not in', ['done', 'cancel']]]],
    { fields: ['picking_id', 'product_id', 'product_uom_qty', 'product_uom'], limit: 2000 });
  const porPick = {};
  (moves || []).forEach(m => {
    const pid = Array.isArray(m.picking_id) ? m.picking_id[0] : m.picking_id;
    (porPick[pid] = porPick[pid] || []).push({
      descripcion: Array.isArray(m.product_id) ? m.product_id[1] : String(m.product_id || ''),
      cantidad: Number(m.product_uom_qty) || null,
      unidad: Array.isArray(m.product_uom) ? m.product_uom[1] : '',
    });
  });
  return {
    pendientes: picks.map(p => ({
      pickingId: p.id, name: p.name, origin: p.origin || '',
      cliente: Array.isArray(p.partner_id) ? p.partner_id[1] : '',
      fecha: (p.scheduled_date || '').slice(0, 10), estado: p.state,
      empresa: Array.isArray(p.company_id) ? p.company_id[1] : '',
      items: porPick[p.id] || [],
    })),
  };
}

// v8.76: conPrefijo → solo las salidas cuyo "Documento origen" trae la cotización con su
// prefijo y número exacto (PG-C1225 no suma "ST 1225" ni "ST 12250"). Lo usan Materiales y
// "Pedir al almacén"; Rentabilidad sigue igual (sin la opción).
const INSUGUARD_LONA_ID = 1911; // INSUTECH INSUGRAND 4KG MINERAL GRIS
const LONA_EQUIVALENTE_RE = /\b(BITUGUARD|BITUNIL|NILOBIT)\b/i;

export async function salidasAlmacenOdoo(referencias, { agruparPorReferencia = false, conPrefijo = false } = {}) {
  const url = process.env.ODOO_URL;
  const db = process.env.ODOO_DB;
  const username = process.env.ODOO_USERNAME;
  const apiKey = process.env.ODOO_API_KEY;
  if (!url || !db || !username || !apiKey) throw new Error('Faltan variables de entorno de Odoo');
  const refs = (Array.isArray(referencias) ? referencias : [referencias]).filter(Boolean);
  // número de la ref: "ST-C5716" -> "5716" (los pickings usan "ST 5716", "ST-C5716", etc.)
  const numeros = [...new Set(refs.map(r => String(r).replace(/\D+/g, '')).filter(n => n.length >= 3))];
  const vacio = agruparPorReferencia ? { porReferencia: {} } : { pickings: [], productos: [] };
  if (!numeros.length) return vacio;
  const uid = await odooAuthenticate(url, db, username, apiKey);
  const dominio = ['&', ['state', '=', 'done'], ['picking_type_id.code', '=', 'outgoing']];
  if (numeros.length === 1) dominio.push(['origin', 'ilike', numeros[0]]);
  else {
    for (let i = 0; i < numeros.length - 1; i++) dominio.push('|');
    numeros.forEach(n => dominio.push(['origin', 'ilike', n]));
  }
  const picksOdoo = await odooCall(url, db, uid, apiKey, 'stock.picking', 'search_read', [dominio],
    conPrefijo
      ? { fields: ['id', 'name', 'origin', 'date_done', 'partner_id'], limit: 2000, order: 'date_done desc' }
      : { fields: ['id', 'name', 'origin', 'date_done', 'partner_id'], limit: agruparPorReferencia ? 2000 : 200, order: 'date_done asc' });
  const clavesPrefijo = conPrefijo ? [...new Set(refs.map(claveCotizacion).filter(Boolean))] : [];
  // v8.108.0: el filtro de prefijo aplica también agrupado (antes una PG 1225 contaba para la ST-C1225)
  const picks = conPrefijo
    ? (picksOdoo || []).filter(p => clavesPrefijo.some(k => origenMencionaCotizacion(p.origin, k)))
    : picksOdoo;
  if (!picks || !picks.length) return vacio;
  const ids = picks.map(p => p.id);
  // v8.74.15: devoluciones de la obra al almacén (picking de entrada con return_id = la
  // salida). Restan cantidad y costo. Si el campo no existe en esta versión, se ignoran.
  let devs = [];
  try {
    devs = await odooCall(url, db, uid, apiKey, 'stock.picking', 'search_read',
      [[['state', '=', 'done'], ['return_id', 'in', ids]]], { fields: ['id', 'return_id'], limit: 2000 }) || [];
  } catch (e) { devs = []; }
  const pickDeDev = {};
  devs.forEach(d => { pickDeDev[d.id] = Array.isArray(d.return_id) ? d.return_id[0] : d.return_id; });
  const moves = await odooCall(url, db, uid, apiKey, 'stock.move', 'search_read',
    [[['picking_id', 'in', [...ids, ...devs.map(d => d.id)]], ['state', '=', 'done']]],
    { fields: ['id', 'picking_id', 'product_id', 'product_uom_qty', 'quantity', 'product_qty', 'date', 'product_uom'], limit: 10000 });
  // v8.74.15: costo real de cada movimiento = suma CON SIGNO de sus capas de valoración
  // (FIFO + correcciones por stock negativo). Si da 0 (producto sin costo cargado), se usa
  // el costo actual del producto × cantidad en la unidad del producto.
  const valorPorMove = {};
  try {
    const capas = await odooCall(url, db, uid, apiKey, 'stock.valuation.layer', 'search_read',
      [[['stock_move_id', 'in', (moves || []).map(m => m.id)]]], { fields: ['stock_move_id', 'value'], limit: 20000 });
    (capas || []).forEach(c => {
      const mid = Array.isArray(c.stock_move_id) ? c.stock_move_id[0] : c.stock_move_id;
      valorPorMove[mid] = (valorPorMove[mid] || 0) + (Number(c.value) || 0);
    });
  } catch (e) { /* sin acceso a valoración: se sigue con el costo del producto */ }
  const prodIds = [...new Set((moves || []).map(m => Array.isArray(m.product_id) ? m.product_id[0] : null).filter(Boolean))];
  const costoProducto = {}, metodoProducto = {};
  if (prodIds.length) {
    try {
      const prods = await odooCall(url, db, uid, apiKey, 'product.product', 'read', [prodIds], { fields: ['standard_price', 'cost_method'] });
      (prods || []).forEach(p => { costoProducto[p.id] = Number(p.standard_price) || 0; metodoProducto[p.id] = p.cost_method || null; });
    } catch (e) { /* idem */ }
  }
  // v8.74.15: productos con costo ESTÁNDAR (ej. categoría Cementicios) o sin valoración:
  // Odoo los valora al costo escrito a mano (o en 0), no al de la compra. Para ellos el costo
  // real es el de la última OC confirmada en pesos antes de la salida, sin ITBIS
  // (price_subtotal / cantidad). Caso: Planiseal 88 de Paez Perez a 1,694.92 vs 2,100 en Odoo.
  const ocsPorProducto = {};
  if (prodIds.length) {
    try {
      const pols = await odooCall(url, db, uid, apiKey, 'purchase.order.line', 'search_read',
        [[['product_id', 'in', prodIds], ['state', 'in', ['purchase', 'done']], ['product_qty', '>', 0]]],
        { fields: ['product_id', 'order_id', 'product_qty', 'price_subtotal', 'currency_id', 'date_order'], order: 'date_order desc', limit: 5000 });
      (pols || []).forEach(l => {
        const pid = Array.isArray(l.product_id) ? l.product_id[0] : l.product_id;
        const moneda = Array.isArray(l.currency_id) ? l.currency_id[1] : '';
        if (moneda && moneda !== 'DOP') return; // OCs en dólares: su costo real va por landed cost (FIFO)
        const unit = (Number(l.price_subtotal) || 0) / (Number(l.product_qty) || 1);
        if (!(unit > 0)) return;
        (ocsPorProducto[pid] ||= []).push({ fecha: l.date_order || '', unit, oc: Array.isArray(l.order_id) ? l.order_id[1] : '' });
      });
    } catch (e) { /* sin acceso a compras: se sigue con la valoración / costo del producto */ }
  }
  // date_order en la línea es relacionado (no almacenado): Odoo no ordena por él → se ordena aquí.
  Object.values(ocsPorProducto).forEach(l => l.sort((x, y) => (y.fecha > x.fecha ? 1 : y.fecha < x.fecha ? -1 : 0)));
  // v8.74.16: entradas grandes por carga (liquidaciones) para corregir salidas mal valoradas.
  const entradasPorProducto = {};
  if (prodIds.length) {
    try {
      const ent = await odooCall(url, db, uid, apiKey, 'stock.valuation.layer', 'search_read',
        [[['product_id', 'in', prodIds], ['quantity', '>=', 10], ['stock_move_id.picking_type_id.code', '=', 'incoming']]],
        { fields: ['product_id', 'create_date', 'unit_cost', 'description'], limit: 5000 });
      (ent || []).forEach(e => {
        const pid = Array.isArray(e.product_id) ? e.product_id[0] : e.product_id;
        (entradasPorProducto[pid] ||= []).push({ fecha: e.create_date || '', unit: Number(e.unit_cost) || 0, ref: String(e.description || '').split(' - ')[0] });
      });
    } catch (e) { /* sin acceso: se sigue sin corrección */ }
  }
  // v8.103.1: costo CON IMPORTACIÓN por carga. Los gastos de importación (landed cost) entran a
  // Odoo como capas de ajuste (cantidad 0) amarradas a la capa de entrada. Las cargas viejas
  // (antes de oct-2026) no los tienen, y FIFO las saca a precio de factura (ej. lona Insugrand
  // a 1,052.25 vs ~1,569 real en C5893). Si la salida sale >12% por debajo del costo con
  // importación de la carga vigente, se usa ese costo. Solo salidas desde 1-jul-2026 (decisión de Leo 25-nov). Solo ERP: Odoo no se toca.
  const importacionPorProducto = {};
  if (prodIds.length) {
    try {
      const capasIn = await odooCall(url, db, uid, apiKey, 'stock.valuation.layer', 'search_read',
        [[['product_id', 'in', prodIds], ['quantity', '>=', 10], ['stock_move_id.picking_type_id.code', '=', 'incoming']]],
        { fields: ['id', 'product_id', 'create_date', 'quantity', 'value', 'description'], limit: 5000 });
      const idsIn = (capasIn || []).map(c => c.id);
      const ajustes = idsIn.length ? await odooCall(url, db, uid, apiKey, 'stock.valuation.layer', 'search_read',
        [[['stock_valuation_layer_id', 'in', idsIn], ['stock_landed_cost_id', '!=', false]]],
        { fields: ['stock_valuation_layer_id', 'value'], limit: 20000 }) : [];
      const extra = {};
      (ajustes || []).forEach(a => { const k = Array.isArray(a.stock_valuation_layer_id) ? a.stock_valuation_layer_id[0] : a.stock_valuation_layer_id; extra[k] = (extra[k] || 0) + (Number(a.value) || 0); });
      (capasIn || []).forEach(c => {
        if (!(extra[c.id] > 0) || !(Number(c.quantity) > 0)) return;
        const pid = Array.isArray(c.product_id) ? c.product_id[0] : c.product_id;
        (importacionPorProducto[pid] ||= []).push({ fecha: c.create_date || '', unit: ((Number(c.value) || 0) + extra[c.id]) / Number(c.quantity), ref: String(c.description || '').split(' - ')[0] });
      });
      Object.values(importacionPorProducto).forEach(l => l.sort((x, y) => (x.fecha < y.fecha ? -1 : x.fecha > y.fecha ? 1 : 0)));
    } catch (e) { /* sin acceso a landed cost: se sigue sin esta corrección */ }
  }
  const liqPorProducto = {};
  Object.entries(entradasPorProducto).forEach(([pid, ent]) => { liqPorProducto[pid] = liquidacionesValidas(ent); });
  const ocAntesDe = (pid, fecha) => {
    const lista = ocsPorProducto[pid] || []; // ordenada de la más reciente a la más vieja
    return lista.find(o => !fecha || o.fecha <= fecha) || lista[lista.length - 1] || null;
  };
  // v8.84.1: lonas de otras marcas (Bituguard, Bitunil/Nilobit) se valoran al costo ACTUAL
  // del Insuguard 4KG Mineral Gris (decisión de Leo 19-nov-2026): es la lona que se repone.
  let costoLonaInsuguard = 0;
  try {
    const ins = await odooCall(url, db, uid, apiKey, 'product.product', 'read', [[INSUGUARD_LONA_ID]], { fields: ['standard_price'] });
    costoLonaInsuguard = Number(ins?.[0]?.standard_price) || 0;
  } catch (e) { /* sin costo de referencia: se usa la valoración normal */ }
  const pickPorId = Object.fromEntries(picks.map(p => [p.id, p]));
  const numerosDe = (origin) => numeros.filter(n => new RegExp(`(^|\\D)${n}(\\D|$)`).test(origin || ''));
  const grupos = {}; // clave → { productos: {nombre: {...}} }
  const r2o = (n) => Math.round(n * 100) / 100;
  (moves || []).forEach(m => {
    const pickId = Array.isArray(m.picking_id) ? m.picking_id[0] : m.picking_id;
    const esDev = pickDeDev[pickId] != null;
    const pickSalida = pickPorId[esDev ? pickDeDev[pickId] : pickId];
    if (!pickSalida) return;
    const nombre = Array.isArray(m.product_id) ? m.product_id[1] : String(m.product_id || '');
    const pid = Array.isArray(m.product_id) ? m.product_id[0] : null;
    const qty = Number(m.quantity != null ? m.quantity : m.product_uom_qty) || 0;
    const qtyProd = Number(m.product_qty) || qty;
    const valor = Math.abs(valorPorMove[m.id] || 0);
    // Producto FIFO con la salida valorada fuera de rango (o en 0) → costo de la liquidación
    // de su carga. Producto a costo estándar → última OC en pesos.
    const liq = liqPorProducto[pid];
    const unitSalida = qtyProd > 0 ? valor / qtyProd : 0;
    const usarLiq = metodoProducto[pid] !== 'standard' && liq?.ref != null && costoFueraDeRango(unitSalida, liq.ref);
    const entLiq = usarLiq ? liquidacionAFecha(liq.validas, m.date) : null;
    const oc = !entLiq && (metodoProducto[pid] === 'standard' || !(valor > 0)) ? ocAntesDe(pid, m.date) : null;
    // v8.74.20: costo fijo de la última liquidación (productos que Odoo saca a costo viejo).
    // Se apaga solo: si Odoo ya valora la salida a ±3% de la liquidación, manda Odoo.
    const fijoCand = costoLiquidacionFijo(nombre, m.date);
    const fijo = fijoCand && !(unitSalida > 0 && Math.abs(unitSalida / fijoCand.unit - 1) <= 0.03) ? fijoCand : null;
    const esLonaEquiv = costoLonaInsuguard > 0 && LONA_EQUIVALENTE_RE.test(nombre);
    const impCand = !esLonaEquiv && !fijo && !entLiq && !oc && valor > 0 && metodoProducto[pid] !== 'standard'
      ? liquidacionAFecha(importacionPorProducto[pid], m.date) : null;
    const imp = impCand && String(m.date || '').slice(0, 10) >= '2026-07-01' && unitSalida > 0 && unitSalida < impCand.unit * 0.88 ? impCand : null;
    const costo = esLonaEquiv ? qtyProd * costoLonaInsuguard : fijo ? qtyProd * fijo.unit : entLiq ? qtyProd * entLiq.unit : oc ? qtyProd * oc.unit : imp ? qtyProd * imp.unit : (valor > 0 ? valor : qtyProd * (costoProducto[pid] || 0));
    const fuenteCosto = esLonaEquiv ? 'costo Insuguard actual' : fijo ? fijo.ref : entLiq ? `liquidación ${entLiq.ref}` : oc ? `OC ${oc.oc}` : imp ? `costo con importación ${imp.ref}` : (valor > 0 ? 'valoración Odoo' : (costoProducto[pid] > 0 ? 'costo del producto' : null));
    const signo = esDev ? -1 : 1;
    // v8.109.0: agrupado + prefijo → la clave lleva el prefijo (ST1225 ≠ PG1225)
    const claves = !agruparPorReferencia ? ['_']
      : conPrefijo ? clavesPrefijo.filter(k => origenMencionaCotizacion(pickSalida.origin, k)).slice(0, 1)
      : numerosDe(pickSalida.origin).slice(0, 1);
    claves.forEach(k => {
      const g = grupos[k] || (grupos[k] = {});
      if (!g[nombre]) g[nombre] = { producto: nombre, productoId: pid, unidad: Array.isArray(m.product_uom) ? m.product_uom[1] : '', cantidad: 0, costoRd: 0, fuentesCosto: [] }; // v8.76: productoId y unidad para amarrar "ya salió" por material
      if (fuenteCosto && !esDev && !g[nombre].fuentesCosto.includes(fuenteCosto)) g[nombre].fuentesCosto.push(fuenteCosto);
      g[nombre].cantidad = r2o(g[nombre].cantidad + signo * qty);
      g[nombre].costoRd = r2o(g[nombre].costoRd + signo * costo);
    });
  });
  const lista = (g) => Object.values(g || {}).filter(x => x.cantidad > 0 || x.costoRd > 0).sort((a, b) => b.cantidad - a.cantidad);
  if (agruparPorReferencia) {
    const porReferencia = {};
    Object.entries(grupos).forEach(([n, g]) => { porReferencia[n] = { productos: lista(g) }; });
    return { porReferencia };
  }
  return {
    pickings: picks.map(p => ({ id: p.id, name: p.name, origin: p.origin || '', fecha: p.date_done || '' })),
    productos: lista(grupos._),
  };
}

// ============================================================
// v8.76: salidas de almacén (stock.picking outgoing) para amarrar PEDIDOS de material.
// SOLO LECTURA (search_read). Trae TODAS las salidas no canceladas (hechas y abiertas,
// incluido borrador) creadas o validadas desde `desde` (YYYY-MM-DD) cuyo "Documento origen" menciona
// una cotización (ST-C5867 → "ST 5867", "ST-C5867"…; ST y PG se separan por el prefijo
// escrito en el origen, no por la empresa) o un código de pedido (REQ-0142).
// → { porReferencia: { 'ST5867': [salida] }, porCodigo: { 'REQ-0142': [salida] } }
//   salida = { id, name, origin, state, fecha (ISO de creación), fechaHecha (ISO|null),
//              productos: [{ producto, productoId, cantidad, unidad }] }
//   cantidad: lo hecho si la salida está validada; lo pedido si sigue abierta.
// ============================================================
export async function salidasPorPedidos(refs = [], codigos = [], desde = null) {
  const url = process.env.ODOO_URL, db = process.env.ODOO_DB;
  const username = process.env.ODOO_USERNAME, apiKey = process.env.ODOO_API_KEY;
  if (!url || !db || !username || !apiKey) throw new Error('Faltan variables de entorno de Odoo');
  const claves = [...new Set((refs || []).map(claveCotizacion).filter(Boolean))];
  const cods = [...new Set((codigos || []).map(c => codigoRequisicion(numeroDeCodigo(c))).filter(Boolean))];
  const vacio = agruparSalidasPorPedido([], claves, cods);
  if (!claves.length && !cods.length) return vacio;
  // Filtro grueso en Odoo (origin ilike número / 'REQ'); el fino lo hace agruparSalidasPorPedido.
  const terminos = [...new Set([...claves.map(k => k.replace(/\D+/g, '')), ...(cods.length ? ['REQ'] : [])])];
  const dominio = [['picking_type_id.code', '=', 'outgoing'], ['state', '!=', 'cancel']];
  // Creada desde `desde` O validada desde `desde`: un AL/OUT creado al confirmar la venta
  // (semanas antes) y validado después del pedido también cuenta.
  if (desde && /^\d{4}-\d{2}-\d{2}$/.test(desde)) dominio.push('|', ['create_date', '>=', `${desde} 00:00:00`], ['date_done', '>=', `${desde} 00:00:00`]);
  for (let i = 0; i < terminos.length - 1; i++) dominio.push('|');
  terminos.forEach(t => dominio.push(['origin', 'ilike', t]));
  const uid = await odooAuthenticate(url, db, username, apiKey);
  const picks = await odooCall(url, db, uid, apiKey, 'stock.picking', 'search_read', [dominio],
    { fields: ['id', 'name', 'origin', 'state', 'create_date', 'date_done', 'backorder_id'], limit: 2000, order: 'create_date desc' });
  if (!picks || !picks.length) return vacio;
  const moves = await odooCall(url, db, uid, apiKey, 'stock.move', 'search_read',
    [[['picking_id', 'in', picks.map(p => p.id)], ['state', '!=', 'cancel']]],
    { fields: ['picking_id', 'product_id', 'product_uom_qty', 'quantity', 'product_uom', 'state'], limit: 20000 });
  const porPick = {};
  (moves || []).forEach(m => {
    const pid = Array.isArray(m.picking_id) ? m.picking_id[0] : m.picking_id;
    const hecho = m.state === 'done';
    const cant = Number(hecho && m.quantity != null ? m.quantity : m.product_uom_qty) || 0;
    (porPick[pid] ||= []).push({
      producto: Array.isArray(m.product_id) ? m.product_id[1] : String(m.product_id || ''),
      productoId: Array.isArray(m.product_id) ? m.product_id[0] : null,
      cantidad: Math.round(cant * 100) / 100,
      unidad: Array.isArray(m.product_uom) ? m.product_uom[1] : '',
    });
  });
  const salidas = picks.map(p => ({
    id: p.id, name: p.name, origin: p.origin || '', state: p.state,
    fecha: fechaOdooAIso(p.create_date), fechaHecha: fechaOdooAIso(p.date_done),
    backorderDe: Array.isArray(p.backorder_id) ? p.backorder_id[0] : null, // v8.84: salida madre
    productos: porPick[p.id] || [],
  }));
  return agruparSalidasPorPedido(salidas, claves, cods);
}

// ============================================================
// v8.62.0: cotizaciones con sus líneas para la sincronización diaria obra ↔ Odoo (solo lectura).
// Devuelve { [ref]: { state, amount_total, amount_untaxed, moneda, lineas } } + tasaUsd del día.
// ============================================================
export async function cotizacionesParaSync(refs = []) {
  const url = process.env.ODOO_URL, db = process.env.ODOO_DB;
  const username = process.env.ODOO_USERNAME, apiKey = process.env.ODOO_API_KEY;
  if (!url || !db || !username || !apiKey) throw new Error('Faltan variables de entorno de Odoo');
  const uid = await odooAuthenticate(url, db, username, apiKey);
  const out = {};
  if (!refs.length) return { cotizaciones: out, tasaUsd: null };
  const sos = await odooCall(url, db, uid, apiKey, 'sale.order', 'search_read',
    [[['name', 'in', refs]]], { fields: ['name', 'state', 'amount_total', 'amount_untaxed', 'currency_id', 'order_line', 'write_date'] });
  const lineIds = (sos || []).flatMap(s => s.order_line || []);
  const lineas = lineIds.length ? await odooCall(url, db, uid, apiKey, 'sale.order.line', 'read', [lineIds],
    { fields: ['order_id', 'name', 'product_uom_qty', 'price_unit', 'price_subtotal', 'display_type', 'product_uom', 'sequence'] }) : [];
  const porSo = {};
  (lineas || []).forEach(l => { const k = Array.isArray(l.order_id) ? l.order_id[0] : l.order_id; (porSo[k] = porSo[k] || []).push(l); });
  (sos || []).forEach(s => {
    out[s.name] = {
      state: s.state, amount_total: s.amount_total, amount_untaxed: s.amount_untaxed, writeDate: s.write_date,
      moneda: Array.isArray(s.currency_id) ? s.currency_id[1] : 'DOP',
      lineas: (porSo[s.id] || []).sort((a, b) => (a.sequence || 0) - (b.sequence || 0) || a.id - b.id),
    };
  });
  let tasaUsd = null;
  try {
    const cur = await odooCall(url, db, uid, apiKey, 'res.currency', 'search_read', [[['name', '=', 'USD']]], { fields: ['rate'], limit: 1 });
    const rate = Number(cur?.[0]?.rate || 0); if (rate > 0) tasaUsd = Math.round((1 / rate) * 100) / 100;
  } catch { /* sin tasa: las USD quedan a revisar */ }
  return { cotizaciones: out, tasaUsd };
}

// v8.74.0: Resumen mensual Aprobado vs Facturado (solo lectura) para la vista de Producción.
//   Aprobado = sale.order confirmadas (sale/done) con date_order en el año (en Odoo 17 queda en la
//   fecha de confirmación), amount_untaxed; USD → RD$ con la tasa de res.currency (igual que
//   listarCotizacionesAprobadas). Facturado = account.move de venta publicadas por invoice_date,
//   amount_untaxed_signed (ya en RD$ y las notas de crédito restan). Empresa por company_id.
export async function resumenMensualOdoo(anio) {
  const url = process.env.ODOO_URL, db = process.env.ODOO_DB;
  const username = process.env.ODOO_USERNAME, apiKey = process.env.ODOO_API_KEY;
  if (!url || !db || !username || !apiKey) throw new Error('Faltan variables ODOO_*');
  const uid = await odooAuthenticate(url, db, username, apiKey);
  const desde = `${anio}-01-01`, hasta = `${Number(anio) + 1}-01-01`;
  let tasaUsd = null;
  try {
    const cur = await odooCall(url, db, uid, apiKey, 'res.currency', 'search_read',
      [[['name', '=', 'USD']]], { fields: ['rate'], limit: 1 });
    const rate = Number(cur?.[0]?.rate || 0);
    if (rate > 0) tasaUsd = Math.round((1 / rate) * 100) / 100;
  } catch (_) { /* sin tasa: los USD quedan sin convertir y se avisa */ }
  const empresa = (c) => (/PROUCO/i.test(Array.isArray(c) ? c[1] : '') ? 'pg' : 'st');
  const ordenes = await odooCall(url, db, uid, apiKey, 'sale.order', 'search_read',
    [[['state', 'in', ['sale', 'done']], ['date_order', '>=', desde], ['date_order', '<', hasta]]],
    { fields: ['date_order', 'amount_untaxed', 'currency_id', 'company_id'] });
  const facturas = await odooCall(url, db, uid, apiKey, 'account.move', 'search_read',
    [[['move_type', 'in', ['out_invoice', 'out_refund']], ['state', '=', 'posted'], ['invoice_date', '>=', desde], ['invoice_date', '<', hasta]]],
    { fields: ['invoice_date', 'amount_untaxed_signed', 'company_id'] });
  let usdSinTasa = 0;
  return {
    tasaUsd,
    aprobado: (ordenes || []).map(o => {
      const usd = Array.isArray(o.currency_id) && o.currency_id[1] === 'USD';
      if (usd && !tasaUsd) usdSinTasa++;
      return { fecha: String(o.date_order || '').slice(0, 10), empresa: empresa(o.company_id), monto: Number(o.amount_untaxed || 0) * (usd && tasaUsd ? tasaUsd : 1) };
    }),
    facturado: (facturas || []).map(f => ({ fecha: String(f.invoice_date || '').slice(0, 10), empresa: empresa(f.company_id), monto: Number(f.amount_untaxed_signed || 0) })),
    usdSinTasa,
  };
}

// ============================================================
// v8.74.25: historial Odoo de un cliente para su ficha 360 (solo lectura).
// Busca el partner por RNC (vat) y, si no hay, por nombre; trae todas las cotizaciones
// (sale.order, cualquier estado salvo cancelada) y las facturas / notas de crédito publicadas
// de la empresa y sus contactos (commercial_partner_id).
// ============================================================
export async function historialClienteOdoo({ rnc = '', nombre = '', partnerId = null, refs = [] } = {}) {
  const url = process.env.ODOO_URL, db = process.env.ODOO_DB;
  const username = process.env.ODOO_USERNAME, apiKey = process.env.ODOO_API_KEY;
  if (!url || !db || !username || !apiKey) throw new Error('Faltan variables ODOO_*');
  const uid = await odooAuthenticate(url, db, username, apiKey);
  const dig = String(rnc || '').replace(/\D/g, '');
  const F = { fields: ['id', 'name', 'commercial_partner_id'], limit: 50, context: { active_test: false } };
  let partners = [];
  // v8.85.1: 1) ID de Odoo guardado en el cliente
  if (Number(partnerId) > 0) partners = await odooCall(url, db, uid, apiKey, 'res.partner', 'search_read', [[['id', '=', Number(partnerId)]]], F) || [];
  // 2) RNC
  if (dig.length >= 9) {
    partners = partners.concat(await odooCall(url, db, uid, apiKey, 'res.partner', 'search_read',
      [[['vat', 'ilike', dig]]], F) || []);
  }
  // 3) los clientes de las cotizaciones de sus obras en el ERP
  const refsOk = (refs || []).map(r => String(r).trim()).filter(Boolean);
  if (refsOk.length) {
    const sos = await odooCall(url, db, uid, apiKey, 'sale.order', 'search_read', [[['name', 'in', refsOk]]], { fields: ['partner_id'], limit: 200 }) || [];
    const pids = [...new Set(sos.map(o => Array.isArray(o.partner_id) ? o.partner_id[0] : null).filter(Boolean))];
    if (pids.length) partners = partners.concat(await odooCall(url, db, uid, apiKey, 'res.partner', 'search_read', [[['id', 'in', pids]]], F) || []);
  }
  // 4) nombre aproximado: "CANAVIEW REALTY" = "CANAVIEW REALTY SRL" (sin SRL/SAS, puntos, acentos, paréntesis)
  if (!partners.length && String(nombre || '').trim().length >= 3) {
    const { normNombreCliente } = await import('./helpers/clienteMatch.js');
    const k = normNombreCliente(nombre);
    const base = k.split(' ').slice(0, 2).join(' ');
    if (base.length >= 3) {
      const cand = await odooCall(url, db, uid, apiKey, 'res.partner', 'search_read',
        [[['name', 'ilike', base], ['is_company', '=', true]]], { ...F, limit: 200 }) || [];
      partners = cand.filter(p => normNombreCliente(p.name) === k);
    }
  }
  const ids = [...new Set(partners.map(p => (Array.isArray(p.commercial_partner_id) ? p.commercial_partner_id[0] : p.id)))];
  if (!ids.length) return { encontrado: false, partners: [], cotizaciones: [], facturas: [] };
  const m2o = (v) => (Array.isArray(v) ? v[1] : '');
  const [sos, invs] = await Promise.all([
    odooCall(url, db, uid, apiKey, 'sale.order', 'search_read',
      [[['partner_id.commercial_partner_id', 'in', ids], ['state', '!=', 'cancel']]],
      { fields: ['name', 'date_order', 'state', 'amount_untaxed', 'amount_total', 'currency_id', 'company_id', 'invoice_status', 'user_id', 'client_order_ref'], limit: 500, order: 'date_order desc' }),
    odooCall(url, db, uid, apiKey, 'account.move', 'search_read',
      [[['commercial_partner_id', 'in', ids], ['move_type', 'in', ['out_invoice', 'out_refund']], ['state', '=', 'posted']]],
      { fields: ['name', 'invoice_date', 'invoice_date_due', 'move_type', 'amount_untaxed_signed', 'amount_total_signed', 'amount_residual_signed', 'payment_state', 'invoice_origin', 'company_id', 'currency_id', 'ref', 'l10n_latam_document_number'], limit: 1000, order: 'invoice_date desc' }),
  ]);
  return {
    encontrado: true,
    partners: [...new Map(partners.map(p => [p.id, { id: p.id, nombre: p.name }])).values()],
    cotizaciones: (sos || []).map(s => ({
      referencia: s.name, fecha: (s.date_order || '').slice(0, 10), estado: s.state,
      montoSinItbis: Number(s.amount_untaxed) || 0, montoTotal: Number(s.amount_total) || 0,
      moneda: m2o(s.currency_id), empresa: m2o(s.company_id), facturacion: s.invoice_status,
      vendedor: m2o(s.user_id), refCliente: s.client_order_ref || '',
    })),
    facturas: (invs || []).map(f => ({
      numero: f.name, fecha: f.invoice_date || '', vence: f.invoice_date_due || '',
      tipo: f.move_type === 'out_refund' ? 'nota_credito' : 'factura',
      montoSinItbis: Number(f.amount_untaxed_signed) || 0, montoTotal: Number(f.amount_total_signed) || 0,
      pendiente: Number(f.amount_residual_signed) || 0, estadoPago: f.payment_state,
      origen: f.invoice_origin || '', empresa: m2o(f.company_id), moneda: m2o(f.currency_id), ncf: f.l10n_latam_document_number || '',
    })),
  };
}

// ============================================================
// v8.83.0: facturado y cobrado por número de cotización (portafolio de rentabilidad).
// Facturas de venta posteadas cuyo origen trae la cotización (ST-C5173) +
// anticipos: pagos entrantes sin conciliar con el número en la referencia ("AVANCE C5893").
// Devuelve { porReferencia: { '5173': { facturado, facturadoSinItbis, cobrado, cobradoSinItbis, anticipos, facturas } } }
// ============================================================
export async function cobrosPorReferenciaOdoo(referencias = [], { conPrefijo = false } = {}) {
  const url = process.env.ODOO_URL, db = process.env.ODOO_DB, username = process.env.ODOO_USERNAME, apiKey = process.env.ODOO_API_KEY;
  if (!url || !db || !username || !apiKey) throw new Error('Faltan variables de entorno de Odoo');
  const numeros = [...new Set(referencias.map(r => String(r).replace(/\D+/g, '')).filter(n => n.length >= 3))];
  const out = {};
  if (!numeros.length) return { porReferencia: out };
  const uid = await odooAuthenticate(url, db, username, apiKey);
  const orDe = (campo) => { const d = []; for (let i = 0; i < numeros.length - 1; i++) d.push('|'); numeros.forEach(n => d.push([campo, 'ilike', n])); return d; };
  // v8.108.0: conPrefijo → solo cuenta si el texto nombra la cotización con su prefijo (PG-C5173 ≠ ST-C5173)
  const claves = conPrefijo ? [...new Set(referencias.map(claveCotizacion).filter(Boolean))] : [];
  const numsEn = conPrefijo
    ? (txt) => claves.filter(k => origenMencionaCotizacion(txt, k)) // la clave con prefijo (ST1225) es la llave de la respuesta
    : (txt) => (String(txt || '').match(/\d{3,}/g) || []).filter(n => numeros.includes(n));
  const slot = (n) => (out[n] ||= { facturado: 0, facturadoSinItbis: 0, cobrado: 0, cobradoSinItbis: 0, anticipos: 0, facturas: 0 });
  const r2 = (v) => Math.round(v * 100) / 100;

  const facturas = await odooCall(url, db, uid, apiKey, 'account.move', 'search_read',
    [['&', '&', ['state', '=', 'posted'], ['move_type', 'in', ['out_invoice', 'out_refund']], ...orDe('invoice_origin')]],
    { fields: ['invoice_origin', 'move_type', 'amount_total', 'amount_untaxed', 'amount_residual'] });
  for (const f of facturas || []) {
    const ns = [...new Set(numsEn(f.invoice_origin))];
    if (!ns.length) continue;
    const sg = f.move_type === 'out_refund' ? -1 : 1;
    const tot = Number(f.amount_total) || 0, base = Number(f.amount_untaxed) || 0;
    const pag = tot - (Number(f.amount_residual) || 0);
    const k = base && tot ? base / tot : 1;
    for (const n of ns) { // si la factura trae varias cotizaciones, se reparte en partes iguales
      const s = slot(n), q = 1 / ns.length;
      s.facturado = r2(s.facturado + sg * tot * q); s.facturadoSinItbis = r2(s.facturadoSinItbis + sg * base * q);
      s.cobrado = r2(s.cobrado + sg * pag * q); s.cobradoSinItbis = r2(s.cobradoSinItbis + sg * pag * k * q);
      s.facturas += 1;
    }
  }
  const pagos = await odooCall(url, db, uid, apiKey, 'account.payment', 'search_read',
    [['&', '&', ['state', '=', 'posted'], ['payment_type', '=', 'inbound'], ...orDe('ref')]],
    { fields: ['ref', 'amount', 'reconciled_invoice_ids'] });
  for (const p of pagos || []) {
    if ((p.reconciled_invoice_ids || []).length) continue; // ya cuenta dentro de la factura
    const ns = [...new Set(numsEn(p.ref))];
    for (const n of ns) {
      const s = slot(n), a = (Number(p.amount) || 0) / ns.length;
      s.anticipos = r2(s.anticipos + a); s.cobrado = r2(s.cobrado + a); s.cobradoSinItbis = r2(s.cobradoSinItbis + a / 1.18);
    }
  }
  return { porReferencia: out };
}

// ============================================================
// v8.87.0: datos de Odoo (RR.HH.) de UN empleado que ya existe en el ERP — solo lectura.
// Match por cédula (solo dígitos) y, si no, por nombre normalizado. Odoo no crea nada en el ERP.
// conMontos=false → no devuelve salario ni volantes (los pide solo owner/nomina).
// ============================================================
export async function empleadoOdoo({ cedula = '', nombre = '', conMontos = false } = {}) {
  const url = process.env.ODOO_URL, db = process.env.ODOO_DB;
  const username = process.env.ODOO_USERNAME, apiKey = process.env.ODOO_API_KEY;
  if (!url || !db || !username || !apiKey) throw new Error('Faltan variables ODOO_*');
  const uid = await odooAuthenticate(url, db, username, apiKey);
  const dig = (x) => String(x || '').replace(/\D/g, '');
  const norm = (x) => String(x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z ]/g, ' ').replace(/\s+/g, ' ').trim();
  const campos = ['name', 'job_title', 'job_id', 'department_id', 'parent_id', 'work_email', 'work_phone', 'mobile_phone',
    'identification_id', 'birthday', 'first_contract_date', 'active', 'company_id', 'employee_type', 'emergency_contact', 'emergency_phone'];
  const todos = await odooCall(url, db, uid, apiKey, 'hr.employee', 'search_read', [[]],
    { fields: campos, context: { active_test: false }, limit: 2000 }) || [];
  const c = dig(cedula);
  let emp = c.length >= 8 ? todos.find(e => dig(e.identification_id) === c) : null;
  let via = emp ? 'cedula' : null;
  if (!emp && norm(nombre).length >= 5) {
    const n = norm(nombre);
    const cands = todos.filter(e => norm(e.name) === n);
    if (cands.length === 1) { emp = cands[0]; via = 'nombre'; }
  }
  if (!emp) return { encontrado: false };
  const m2o = (v) => (Array.isArray(v) ? v[1] : null);
  const out = {
    encontrado: true, via, id: emp.id, nombre: emp.name, puesto: emp.job_title || m2o(emp.job_id),
    departamento: m2o(emp.department_id), supervisor: m2o(emp.parent_id), empresa: m2o(emp.company_id),
    cedula: emp.identification_id || null, email: emp.work_email || null, telefono: emp.mobile_phone || emp.work_phone || null,
    nacimiento: emp.birthday || null, inicioContrato: emp.first_contract_date || null, activo: emp.active !== false,
    tipo: emp.employee_type || null, emergencia: emp.emergency_contact ? `${emp.emergency_contact}${emp.emergency_phone ? ' · ' + emp.emergency_phone : ''}` : null,
    contrato: null, volantes: [],
  };
  const contratos = await odooCall(url, db, uid, apiKey, 'hr.contract', 'search_read',
    [[['employee_id', '=', emp.id], ['state', 'in', ['open', 'close']]]],
    { fields: ['name', 'state', 'date_start', 'date_end', 'wage', 'structure_type_id', 'job_id'], order: 'date_start desc', limit: 5 }) || [];
  const vigente = contratos.find(k => k.state === 'open') || contratos[0];
  if (vigente) {
    out.contrato = { estado: vigente.state, inicio: vigente.date_start, fin: vigente.date_end || null, estructura: m2o(vigente.structure_type_id), puesto: m2o(vigente.job_id) };
    if (conMontos) out.contrato.salario = Number(vigente.wage) || 0;
    if (!out.inicioContrato) out.inicioContrato = contratos[contratos.length - 1].date_start;
  }
  if (conMontos) {
    const vol = await odooCall(url, db, uid, apiKey, 'hr.payslip', 'search_read',
      [[['employee_id', '=', emp.id], ['state', 'in', ['done', 'paid', 'verify']]]],
      { fields: ['number', 'date_from', 'date_to', 'state', 'net_wage', 'basic_wage', 'gross_wage'], order: 'date_to desc', limit: 60 }) || [];
    out.volantes = vol.map(v => ({ numero: v.number, desde: v.date_from, hasta: v.date_to, estado: v.state, neto: Number(v.net_wage) || 0, bruto: Number(v.gross_wage) || 0 }));
  }
  return out;
}

// ============================================================
// v8.88.0: cotizaciones de un cliente, para el tablero de Programas
// (Sites). El amarre locación ↔ cotización por código de antena lo hace
// amarrarCotizacionesOdoo (lib/helpers/programaSites.js). SOLO LECTURA.
// → [{ nombre, estado (todas, también draft/cancel), fecha: ISO UTC, texto, montoSinItbis }]
// ============================================================
const cacheCotizacionesPrograma = new Map(); // cliente → { at, filas } (5 min por instancia; 1 min si falló)
export async function cotizacionesProgramaOdoo(cliente, { timeoutMs = 0 } = {}) {
  const nombre = String(cliente || '').trim();
  if (nombre.length < 4) return [];
  const enCache = cacheCotizacionesPrograma.get(nombre);
  if (enCache && Date.now() - enCache.at < (enCache.fallo ? 60 * 1000 : 5 * 60 * 1000)) {
    if (enCache.fallo) throw new Error('Odoo no respondió hace poco');
    return enCache.filas;
  }
  const leer = leerCotizacionesPrograma(nombre);
  // el portal del cliente no puede quedarse esperando a Odoo: si tarda, sigue sin él
  const conTope = timeoutMs > 0
    ? Promise.race([leer, new Promise((_, rej) => setTimeout(() => rej(new Error('Odoo tardó demasiado')), timeoutMs))])
    : leer;
  try {
    const filas = await conTope;
    cacheCotizacionesPrograma.set(nombre, { at: Date.now(), filas });
    return filas;
  } catch (e) {
    cacheCotizacionesPrograma.set(nombre, { at: Date.now(), fallo: true });
    throw e;
  }
}

async function leerCotizacionesPrograma(nombre) {
  const url = process.env.ODOO_URL, db = process.env.ODOO_DB;
  const username = process.env.ODOO_USERNAME, apiKey = process.env.ODOO_API_KEY;
  if (!url || !db || !username || !apiKey) throw new Error('Faltan variables de entorno de Odoo');
  const uid = await odooAuthenticate(url, db, username, apiKey);
  const rows = await odooCall(url, db, uid, apiKey, 'sale.order', 'search_read',
    // todas (también borradores y canceladas): el helper decide cuáles cuentan y así sabe
    // si la que tiene la locación sigue siendo de Odoo. Las más nuevas primero por si topa.
    [[['partner_id.commercial_partner_id.name', 'ilike', nombre]]],
    { fields: ['name', 'state', 'date_order', 'referencia', 'client_order_ref', 'amount_untaxed'], limit: 2000, order: 'date_order desc' });
  // date_order viene en UTC sin zona ("2026-10-06 14:03:00"): se guarda como instante UTC
  const instante = (d) => (typeof d === 'string' && d ? d.replace(' ', 'T') + 'Z' : null);
  return (rows || []).map(r => ({
    nombre: r.name, estado: r.state, fecha: instante(r.date_order),
    texto: [r.referencia, r.client_order_ref].filter(v => typeof v === 'string' && v).join(' · '),
    montoSinItbis: Number(r.amount_untaxed) || 0,
  }));
}

// v8.100.0: venta sin ITBIS de varias cotizaciones (liquidación Recubre). READ-ONLY.
export async function ventasCotizacionesOdoo(nombres) {
  const url = process.env.ODOO_URL, db = process.env.ODOO_DB, username = process.env.ODOO_USERNAME, apiKey = process.env.ODOO_API_KEY;
  if (!url || !db || !username || !apiKey) throw new Error('Faltan variables de entorno de Odoo');
  const lista = [...new Set((nombres || []).filter(Boolean))];
  if (!lista.length) return {};
  const uid = await odooAuthenticate(url, db, username, apiKey);
  const so = await odooCall(url, db, uid, apiKey, 'sale.order', 'search_read', [[['name', 'in', lista]]],
    { fields: ['name', 'state', 'amount_untaxed', 'amount_total', 'invoice_status'], limit: 500 }) || [];
  const out = {};
  so.forEach(s => { out[s.name] = { estado: s.state, ventaSinItbis: Number(s.amount_untaxed) || 0, total: Number(s.amount_total) || 0, facturacion: s.invoice_status }; });
  return out;
}


// ============================================================
// v8.115.0: facturas y cobros de UNA cotización (con prefijo: ST-C5829 ≠ PG-C5829) — para
// la pantalla de cubicaciones: qué se facturó, qué se pagó y en qué fecha. Solo lectura.
// ============================================================
export async function pagosDeCotizacionOdoo(referencia) {
  const url = process.env.ODOO_URL, db = process.env.ODOO_DB, username = process.env.ODOO_USERNAME, apiKey = process.env.ODOO_API_KEY;
  if (!url || !db || !username || !apiKey) throw new Error('Faltan variables de entorno de Odoo');
  const clave = claveCotizacion(referencia);
  const num = String(referencia || '').replace(/\D+/g, '');
  if (!clave || num.length < 3) return { facturas: [], pagos: [] };
  const uid = await odooAuthenticate(url, db, username, apiKey);
  const m2o = (v) => (Array.isArray(v) ? v[1] : null);
  const facs = (await odooCall(url, db, uid, apiKey, 'account.move', 'search_read',
    [[['state', '=', 'posted'], ['move_type', 'in', ['out_invoice', 'out_refund']], ['invoice_origin', 'ilike', num]]],
    { fields: ['name', 'invoice_date', 'invoice_origin', 'move_type', 'amount_total', 'amount_untaxed', 'amount_residual', 'payment_state', 'l10n_latam_document_number'], order: 'invoice_date asc' }) || [])
    .filter(f => origenMencionaCotizacion(f.invoice_origin, clave));
  const idsFac = facs.map(f => f.id);
  const dominioPagos = idsFac.length
    ? [['state', '=', 'posted'], ['payment_type', '=', 'inbound'], '|', ['ref', 'ilike', num], ['reconciled_invoice_ids', 'in', idsFac]]
    : [['state', '=', 'posted'], ['payment_type', '=', 'inbound'], ['ref', 'ilike', num]];
  // Cliente de la cotización: un pago que dice solo «C5829» (sin ST-/PG-) cuenta si es del mismo cliente
  let com = null;
  try {
    const so = await odooCall(url, db, uid, apiKey, 'sale.order', 'search_read', [[['name', '=', String(referencia).trim()]]], { fields: ['partner_id'], limit: 1 });
    const pid = Array.isArray(so?.[0]?.partner_id) ? so[0].partner_id[0] : null;
    if (pid) {
      const pp = await odooCall(url, db, uid, apiKey, 'res.partner', 'read', [[pid]], { fields: ['commercial_partner_id'] });
      com = Array.isArray(pp?.[0]?.commercial_partner_id) ? pp[0].commercial_partner_id[0] : pid;
    }
  } catch { /* sin cliente: solo referencias con prefijo */ }
  const reSinPrefijo = new RegExp(`(^|[^A-Z0-9])C[\\s\\-_]*0*${num}(?!\\d)`, 'i');
  // v8.115.0 (Leo): primero por CLIENTE — todos sus cobros — y luego se clasifican:
  // de esta cotización (la nombra o paga una de sus facturas), sueltos (sin factura y sin otra
  // cotización en la referencia) u otra cotización (no se ofrecen). Sin cliente: por referencia.
  const campos = ['name', 'date', 'amount', 'ref', 'journal_id', 'reconciled_invoice_ids', 'currency_id'];
  const base = [['state', '=', 'posted'], ['payment_type', '=', 'inbound']];
  const delCliente = com
    ? (await odooCall(url, db, uid, apiKey, 'account.payment', 'search_read', [[...base, ['partner_id', 'child_of', com]]], { fields: campos, order: 'date asc', limit: 1000 }) || [])
    : [];
  const porRef = (await odooCall(url, db, uid, apiKey, 'account.payment', 'search_read', [dominioPagos], { fields: campos, order: 'date asc' }) || [])
    .filter(p => !delCliente.some(c => c.id === p.id));
  const esDeEsta = (p, mismoCliente) => (p.reconciled_invoice_ids || []).some(id => idsFac.includes(id)) || origenMencionaCotizacion(p.ref, clave)
    || (mismoCliente && reSinPrefijo.test(p.ref || '') && !/(ST|PG)[\s\-_]*C/i.test(p.ref || ''));
  const pags = [...delCliente.filter(p => esDeEsta(p, true)), ...porRef.filter(p => esDeEsta(p, false))]
    .sort((x, y) => String(x.date).localeCompare(String(y.date)));
  const sueltos = delCliente.filter(p => !esDeEsta(p, true) && !(p.reconciled_invoice_ids || []).length && !/C-?\s?\d{3,}/i.test(p.ref || ''))
    .sort((x, y) => String(y.date).localeCompare(String(x.date)));
  return {
    sueltos: sueltos.map(p => ({ id: p.id, numero: p.name, fecha: p.date, monto: Number(p.amount) || 0, ref: p.ref || '', diario: m2o(p.journal_id), moneda: m2o(p.currency_id), facturaIds: [], suelto: true })),
    facturas: facs.map(f => ({
      id: f.id, numero: f.name, ncf: f.l10n_latam_document_number || null, fecha: f.invoice_date,
      total: (f.move_type === 'out_refund' ? -1 : 1) * (Number(f.amount_total) || 0), subtotal: Number(f.amount_untaxed) || 0,
      pendiente: Number(f.amount_residual) || 0, estadoPago: f.payment_state, notaCredito: f.move_type === 'out_refund',
    })),
    pagos: pags.map(p => ({
      id: p.id, numero: p.name, fecha: p.date, monto: Number(p.amount) || 0, ref: p.ref || '', diario: m2o(p.journal_id),
      moneda: m2o(p.currency_id), facturaIds: (p.reconciled_invoice_ids || []).filter(id => idsFac.includes(id)),
    })),
  };
}

// v8.119.0: líneas de una cotización con su precio NETO por unidad (price_subtotal ÷ cantidad:
// descuento aplicado, sin ITBIS) y la sección a la que pertenecen. Si la cotización está en USD
// se convierte a RD$ con la tasa de la orden (currency_rate).
export async function lineasCotizacionOdoo(referencia) {
  const url = process.env.ODOO_URL, db = process.env.ODOO_DB, username = process.env.ODOO_USERNAME, apiKey = process.env.ODOO_API_KEY;
  if (!url || !db || !username || !apiKey) throw new Error('Faltan variables de entorno de Odoo');
  const uid = await odooAuthenticate(url, db, username, apiKey);
  const so = await odooCall(url, db, uid, apiKey, 'sale.order', 'search_read', [[['name', '=', String(referencia || '').trim()]]],
    { fields: ['order_line', 'currency_id', 'currency_rate', 'amount_untaxed'], limit: 1 });
  if (!so?.length) return { encontrada: false, lineas: [] };
  const usd = Array.isArray(so[0].currency_id) && /USD/i.test(so[0].currency_id[1] || '');
  const tasa = usd ? (Number(so[0].currency_rate) > 0 ? 1 / Number(so[0].currency_rate) : 0) : 1;
  const ls = so[0].order_line?.length ? await odooCall(url, db, uid, apiKey, 'sale.order.line', 'read', [so[0].order_line],
    { fields: ['name', 'product_uom_qty', 'price_unit', 'discount', 'price_subtotal', 'display_type', 'sequence'] }) : [];
  ls.sort((a, b) => (a.sequence || 0) - (b.sequence || 0) || a.id - b.id);
  let seccion = '';
  const lineas = [];
  for (const l of ls) {
    if (l.display_type === 'line_section') { seccion = String(l.name || '').split('\n')[0]; continue; }
    if (l.display_type) continue;
    const q = Number(l.product_uom_qty) || 0;
    lineas.push({
      seccion, nombre: String(l.name || '').split('\n')[0], cantidad: q,
      precioUnitario: Number(l.price_unit) || 0, descuento: Number(l.discount) || 0,
      precioNeto: q > 0 ? Math.round(((Number(l.price_subtotal) || 0) / q) * tasa * 100) / 100 : 0,
    });
  }
  return { encontrada: true, moneda: usd ? 'USD' : 'DOP', lineas };
}
