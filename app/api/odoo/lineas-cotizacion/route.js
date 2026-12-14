// v8.119.0: líneas de una cotización con precio neto (descuento aplicado, sin ITBIS).
// GET /api/odoo/lineas-cotizacion?ref=ST-C5867 → { encontrada, moneda, lineas: [...] }
import { NextResponse } from 'next/server';
import { lineasCotizacionOdoo } from '../../../../lib/odoo';

export const dynamic = 'force-dynamic';

export async function GET(req) {
  try {
    const ref = (new URL(req.url).searchParams.get('ref') || '').trim();
    if (!ref) return NextResponse.json({ error: 'ref requerido' }, { status: 400 });
    return NextResponse.json(await lineasCotizacionOdoo(ref));
  } catch (e) {
    return NextResponse.json({ error: e?.message || 'Error Odoo' }, { status: 500 });
  }
}
