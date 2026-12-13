// app/api/contabilidad/flujo-odoo/route.js
// v8.28.0: [Flujo de Caja] Todo lo que el tab necesita de Odoo en una llamada:
// CxC y CxP pendientes (con vencimiento, para ubicarlas por semana), saldos en
// libros de las cuentas de liquidez (referencia) y tasa USD del día.
// v8.110.0: los saldos ahora son la disponibilidad por cuenta bancaria (ver lib/odoo.js).
// El cliente llama este endpoint porque lib/odoo.js usa process.env.

import { listarFacturasPendientesOdoo, listarDisponibilidadBancariaOdoo } from '../../../../lib/odoo';

export const maxDuration = 60;

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const empresa = searchParams.get('empresa');
    if (!['super_techos', 'prouco'].includes(empresa)) {
      return Response.json({ ok: false, error: 'empresa inválida' }, { status: 400 });
    }

    // allSettled: si los saldos fallan, el flujo sigue sirviendo con CxC/CxP.
    const [cxcR, cxpR, saldosR] = await Promise.allSettled([
      listarFacturasPendientesOdoo(empresa, 'cxc'),
      listarFacturasPendientesOdoo(empresa, 'cxp'),
      listarDisponibilidadBancariaOdoo(empresa),
    ]);
    if (cxcR.status === 'rejected' && cxpR.status === 'rejected') {
      throw new Error(cxcR.reason?.message || 'Error consultando Odoo');
    }

    return Response.json({
      ok: true,
      cxc: cxcR.status === 'fulfilled' ? cxcR.value : [],
      cxp: cxpR.status === 'fulfilled' ? cxpR.value : [],
      bancos: saldosR.status === 'fulfilled' ? saldosR.value.cuentas : null,
      tasaUsd: saldosR.status === 'fulfilled' ? saldosR.value.tasaUsd : null,
      advertencias: [
        ...(cxcR.status === 'rejected' ? ['CxC no disponible: ' + (cxcR.reason?.message || '')] : []),
        ...(cxpR.status === 'rejected' ? ['CxP no disponible: ' + (cxpR.reason?.message || '')] : []),
        ...(saldosR.status === 'rejected' ? ['Disponibilidad bancaria no disponible: ' + (saldosR.reason?.message || '')] : []),
      ],
    });
  } catch (e) {
    return Response.json({ ok: false, error: e?.message || 'Error consultando Odoo' }, { status: 500 });
  }
}
