// v8.106.0: fecha de inicio visible en la tarjeta del kanban y en el encabezado de la obra.
//
// Antes de arrancar (aprobado / planificado) la fecha que manda es la planificada:
// la mayor entre fecha_estimada_inicio (la que se le promete al cliente, ModalEditarProyecto)
// y fecha_inicio (la que pone Plan de Obras / Programar en bloque). Se toma la mayor porque
// cuando se reprograma solo se suele tocar una de las dos.
// Ya arrancada, se muestra la fecha real (fecha_inicio).

const ANTES_DE_ARRANCAR = ['aprobado', 'planificado'];
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

export function hoyRD(ahora = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santo_Domingo' }).format(ahora);
}

// Acepta 'YYYY-MM-DD' o ISO completo; descarta fechas absurdas (p. ej. '0006-05-02').
function soloFecha(v) {
  if (!v || typeof v !== 'string') return null;
  const f = v.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f)) return null;
  const anio = Number(f.slice(0, 4));
  if (anio < 2020 || anio > 2100) return null;
  return f;
}

function diasEntre(desde, hasta) {
  return Math.round((Date.parse(hasta + 'T12:00:00Z') - Date.parse(desde + 'T12:00:00Z')) / 86400000);
}

export function fechaCorta(f, hoy) {
  const [a, m, d] = f.split('-').map(Number);
  const base = `${d} ${MESES[m - 1]}`;
  return hoy && hoy.slice(0, 4) === f.slice(0, 4) ? base : `${base} ${String(a).slice(2)}`;
}

/**
 * @returns {null | { tipo: 'sin_fecha'|'vencida'|'hoy'|'manana'|'proxima'|'iniciada',
 *   fecha: string|null, dias: number|null, texto: string, detalle: string, nivel: 'rojo'|'ambar'|'ok'|'neutro' }}
 */
export function fechaInicioObra(p, hoy = hoyRD()) {
  if (!p) return null;
  const real = soloFecha(p.fecha_inicio ?? p.fechaInicio);
  if (!ANTES_DE_ARRANCAR.includes(p.estado)) {
    if (!real) return null;
    return { tipo: 'iniciada', fecha: real, dias: diasEntre(real, hoy), texto: `Inició ${fechaCorta(real, hoy)}`, detalle: 'Fecha real de inicio', nivel: 'neutro' };
  }
  const candidatas = [soloFecha(p.fechaEstimadaInicio), real].filter(Boolean).sort();
  const plan = candidatas[candidatas.length - 1] || null;
  if (!plan) {
    return { tipo: 'sin_fecha', fecha: null, dias: null, texto: 'Sin fecha de inicio', detalle: 'Ponle fecha planificada para poder avisarle al cliente', nivel: 'ambar' };
  }
  const dias = diasEntre(hoy, plan);
  const fc = fechaCorta(plan, hoy);
  if (dias < 0) {
    const n = -dias;
    return { tipo: 'vencida', fecha: plan, dias, texto: `Inicio vencido · ${fc}`, detalle: `Tenía que arrancar hace ${n} día${n === 1 ? '' : 's'} y no ha arrancado`, nivel: 'rojo' };
  }
  if (dias === 0) return { tipo: 'hoy', fecha: plan, dias, texto: 'Inicia hoy', detalle: `Inicio planificado ${fc}`, nivel: 'ok' };
  if (dias === 1) return { tipo: 'manana', fecha: plan, dias, texto: 'Inicia mañana', detalle: `Inicio planificado ${fc}`, nivel: 'ok' };
  return { tipo: 'proxima', fecha: plan, dias, texto: `Inicia ${fc}`, detalle: `Inicio planificado, en ${dias} días`, nivel: 'ok' };
}
