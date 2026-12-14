// v8.115.0: facturas y cobros de una cotización en Odoo (cubicaciones).
// GET /api/odoo/pagos-cotizacion?ref=ST-C5829 → { facturas: [...], pagos: [...] }
import { NextResponse } from 'next/server';
import { pagosDeCotizacionOdoo } from '../../../../lib/odoo';

export const dynamic = 'force-dynamic';

export async function GET(req) {
  try {
    const ref = (new URL(req.url).searchParams.get('ref') || '').trim();
    if (!ref) return NextResponse.json({ error: 'ref requerido' }, { status: 400 });
    return NextResponse.json(await pagosDeCotizacionOdoo(ref));
  } catch (e) {
    return NextResponse.json({ error: e?.message || 'Error Odoo' }, { status: 500 });
  }
}
