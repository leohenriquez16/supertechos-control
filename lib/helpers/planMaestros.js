// v8.107.0: Plan por maestro — cuándo se libera cada maestro y cuándo arranca cada obra en cola.
//
// Todo se calcula con datos que ya existen (nada se teclea salvo asignar el maestro):
// - Ritmo por sistema: mediana de m² por día de obra en los reportes de los últimos 6 meses
//   (por área y día se toma la tarea de más m², para no sumar capas), × FACTOR_RITMO porque los
//   reportes cubren ~27% menos días de los trabajados (medido 9-dic-2026).
// - En ejecución: días que faltan = m² pendientes ÷ ritmo. El maestro queda libre al terminar.
// - En cola (aprobada/planificada con maestro): arranca cuando el maestro se libera, o en su
//   fecha planificada si es más tarde. Si la planificada es antes de que se libere → choque.
// - Paradas: NO ocupan al maestro (no hay fecha de reanudación); salen aparte.
// Días hábiles = lunes a sábado.

import { fechaInicioObra } from './fechaInicioObra.js';

export const FACTOR_RITMO = 0.75;
export const RITMO_MINIMO = 20; // m²/día, piso para sistemas lentos o datos raros
const VENTANA_DIAS = 183;
const MIN_OBS = 5;

const ms = (f) => Date.parse(f + 'T12:00:00Z');
export const diasEntre = (a, b) => Math.round((ms(b) - ms(a)) / 86400000);
export const sumarDias = (f, n) => new Date(ms(f) + n * 86400000).toISOString().slice(0, 10);
const esDomingo = (f) => new Date(ms(f)).getUTCDay() === 0;

// Primer día hábil desde f (inclusive)
export const habilDesde = (f) => (esDomingo(f) ? sumarDias(f, 1) : f);
// Día hábil en que termina un trabajo de n días hábiles que arranca en f (n >= 1)
export function finHabil(f, n) {
  let d = habilDesde(f), quedan = Math.max(1, Math.ceil(n)) - 1;
  while (quedan > 0) { d = sumarDias(d, 1); if (!esDomingo(d)) quedan--; }
  return d;
}
const siguienteHabil = (f) => habilDesde(sumarDias(f, 1));

const mediana = (xs) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b), m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

const m2Rep = (r) => Number(r.m2 ?? (r.rollos ? r.rollos * 8.5 : 0)) || 0;

/** { [sistemaId]: { ritmo, obs, propio } , _global } — m²/día de obra, ya con FACTOR_RITMO */
export function ritmoPorSistema({ proyectos, reportes, hoy }) {
  const desde = sumarDias(hoy, -VENTANA_DIAS);
  const sisDeArea = new Map();
  for (const p of proyectos || []) for (const a of p.areas || []) sisDeArea.set(p.id + '|' + a.id, a.sistemaId || p.sistema);
  const porAreaDia = new Map(); // proyecto|area|fecha → max m²
  for (const r of reportes || []) {
    const f = String(r.fechaProduccion || r.fecha || '').slice(0, 10);
    if (!f || f < desde || f > hoy || r.retroactivo || r.reparacion || r.atrasoEstado === 'rechazado') continue;
    const v = m2Rep(r); if (v <= 0) continue;
    const k = r.proyectoId + '|' + r.areaId + '|' + f;
    porAreaDia.set(k, Math.max(porAreaDia.get(k) || 0, v));
  }
  const porObraDiaSis = new Map(); // proyecto|fecha|sistema → m²
  for (const [k, v] of porAreaDia) {
    const [pid, aid, f] = k.split('|');
    const sid = sisDeArea.get(pid + '|' + aid); if (!sid) continue;
    const kk = pid + '|' + f + '|' + sid;
    porObraDiaSis.set(kk, (porObraDiaSis.get(kk) || 0) + v);
  }
  const lista = {}; const todos = [];
  for (const [k, v] of porObraDiaSis) { const sid = k.split('|')[2]; (lista[sid] ||= []).push(v); todos.push(v); }
  const global = Math.max(RITMO_MINIMO, (mediana(todos) || 100) * FACTOR_RITMO);
  const out = { _global: { ritmo: global, obs: todos.length, propio: true } };
  for (const [sid, xs] of Object.entries(lista)) {
    out[sid] = xs.length >= MIN_OBS
      ? { ritmo: Math.max(RITMO_MINIMO, mediana(xs) * FACTOR_RITMO), obs: xs.length, propio: true }
      : { ritmo: global, obs: xs.length, propio: false };
  }
  return out;
}

const ritmoDe = (ritmos, sid) => (ritmos[sid] || ritmos._global).ritmo;

/** Días hábiles que faltan (o que dura, si avancePct = 0) según m² y ritmo de cada área. */
export function diasRestantes(p, avancePct, ritmos) {
  const fr = Math.max(0, 1 - (Number(avancePct) || 0) / 100);
  let dias = 0, m2 = 0;
  for (const a of p.areas || []) {
    const pend = (Number(a.m2) || 0) * fr;
    m2 += pend;
    dias += pend / ritmoDe(ritmos, a.sistemaId || p.sistema);
  }
  return { dias: Math.max(1, Math.ceil(dias)), m2Pendientes: m2 };
}

const ES_SITES = /sites|towers/i;
const fAprob = (p) => String(p.fechaAprobacion || p.createdAt || '9999').slice(0, 10);

/**
 * @param avanceDe (p) => porcentaje 0-100 (se inyecta para no acoplar a calculos.js)
 */
export function planificarMaestros({ proyectos, reportes, personal, hoy, avanceDe }) {
  const ritmos = ritmoPorSistema({ proyectos, reportes, hoy });
  const vivas = (proyectos || []).filter(p => !p.archivado);
  const activos = new Map((personal || [])
    .filter(x => (x.roles || []).includes('maestro') && x.activo !== false)
    .map(x => [x.id, x]));
  const maestros = new Map();
  const fila = (id) => {
    if (!maestros.has(id)) {
      const per = activos.get(id) || (personal || []).find(x => x.id === id);
      maestros.set(id, { id, nombre: per?.nombre || 'Maestro', enCurso: [], cola: [], paradas: [], libreDesde: habilDesde(hoy) });
    }
    return maestros.get(id);
  };
  for (const id of activos.keys()) fila(id);

  // 1) En ejecución: ocupan al maestro una tras otra desde hoy
  const enEjec = vivas.filter(p => p.estado === 'en_ejecucion' && p.maestroId)
    .sort((a, b) => String(a.fecha_inicio || '').localeCompare(String(b.fecha_inicio || '')));
  for (const p of enEjec) {
    const m = fila(p.maestroId);
    const pct = avanceDe(p);
    const { dias, m2Pendientes } = diasRestantes(p, pct, ritmos);
    const ini = m.enCurso.length ? siguienteHabil(m.libreDesde) : habilDesde(hoy);
    const fin = finHabil(ini, dias);
    m.enCurso.push({ p, ini, fin, dias, pct, m2Pendientes, realIni: p.fecha_inicio || null });
    m.libreDesde = siguienteHabil(fin);
  }

  // 2) Paradas: no ocupan
  for (const p of vivas.filter(p => p.estado === 'parado' && p.maestroId)) fila(p.maestroId).paradas.push(p);

  // 3) Cola con maestro: aprobadas/planificadas, por fecha planificada y luego aprobación
  const enCola = vivas.filter(p => ['aprobado', 'planificado'].includes(p.estado));
  const conMaestro = enCola.filter(p => p.maestroId)
    .map(p => ({ p, plan: fechaInicioObra(p, hoy)?.fecha || null }))
    .sort((a, b) => String(a.plan || '9999').localeCompare(String(b.plan || '9999')) || fAprob(a.p).localeCompare(fAprob(b.p)));
  for (const { p, plan } of conMaestro) {
    const m = fila(p.maestroId);
    const { dias, m2Pendientes } = diasRestantes(p, 0, ritmos);
    const libre = m.libreDesde;
    const ini = plan && plan > libre ? habilDesde(plan) : libre;
    const fin = finHabil(ini, dias);
    const choque = !!plan && plan < libre && plan >= hoy;
    const vencida = !!plan && plan < hoy;
    m.cola.push({ p, ini, fin, dias, m2Pendientes, plan, choque, vencida });
    m.libreDesde = siguienteHabil(fin);
  }

  // 4) Por asignar: sin maestro, las más viejas arriba; Sites aparte
  const sinMaestro = enCola.filter(p => !p.maestroId).sort((a, b) => fAprob(a).localeCompare(fAprob(b)));
  const porAsignar = sinMaestro.filter(p => !ES_SITES.test(p.cliente || ''))
    .map(p => ({ p, diasEsperando: Math.max(0, diasEntre(fAprob(p), hoy)), ...diasRestantes(p, 0, ritmos) }));
  const sites = sinMaestro.filter(p => ES_SITES.test(p.cliente || ''))
    .map(p => ({ p, diasEsperando: Math.max(0, diasEntre(fAprob(p), hoy)), ...diasRestantes(p, 0, ritmos) }));

  const lista = [...maestros.values()].sort((a, b) =>
    a.libreDesde.localeCompare(b.libreDesde) || a.nombre.localeCompare(b.nombre));
  return { maestros: lista, porAsignar, sites, ritmos };
}

/** Fecha de inicio que tendría p si se le asigna al maestro m (al final de su cola). */
export function inicioSiAsigno(m, p, hoy) {
  const plan = fechaInicioObra(p, hoy)?.fecha || null;
  return plan && plan > m.libreDesde ? habilDesde(plan) : m.libreDesde;
}
