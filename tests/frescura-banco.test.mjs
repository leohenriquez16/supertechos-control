// v8.120.2: el semáforo del Flujo de Caja mide cuándo entró data del banco
// (`create_date` de la línea de extracto), no la fecha del último movimiento.
// Odoo devuelve `create_date` en UTC sin marca: hay que leerlo como UTC y pasarlo
// al día de Santo Domingo (UTC-4), o una carga de la tarde cuenta como del día
// siguiente y la cuenta sale "más fresca" de lo que es.
import { fechaLocalDeUtc } from '../lib/odoo.js';
let ok = 0, ko = 0; const t = (n, c) => { if (c) ok++; else { ko++; console.error('FALLA:', n); } };

t('mediodía UTC = mismo día local', fechaLocalDeUtc('2026-12-17 14:23:01') === '2026-12-17');
t('madrugada UTC sigue siendo el día anterior local', fechaLocalDeUtc('2026-12-18 01:00:00') === '2026-12-17');
t('justo antes de medianoche local', fechaLocalDeUtc('2026-12-18 03:59:59') === '2026-12-17');
t('justo en medianoche local', fechaLocalDeUtc('2026-12-18 04:00:00') === '2026-12-18');
t('se lee como UTC, no como hora local del servidor', fechaLocalDeUtc('2026-12-17 00:30:00') === '2026-12-16');
t('cambio de mes', fechaLocalDeUtc('2026-12-01 02:00:00') === '2026-11-30');
t('cambio de año', fechaLocalDeUtc('2027-01-01 03:00:00') === '2026-12-31');

t('sin valor = null', fechaLocalDeUtc(null) === null);
t('vacío = null', fechaLocalDeUtc('') === null);
t('basura = null (no fecha inválida)', fechaLocalDeUtc('no-es-fecha') === null);
t('formato ISO con T también sirve', fechaLocalDeUtc('2026-12-17T14:23:01') === '2026-12-17');

console.log(`${ok} ok, ${ko} fallas`); if (ko) process.exit(1);
