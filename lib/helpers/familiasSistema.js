// v8.109.0: familias de sistema y experiencia de cada maestro (validado con Leo 9-dic-2026).
// La destreza es por familia: quien pone lona de 4 kg pone la de 5 kg. Silicona sobre Lona es su
// propia familia y el maestro pone también la lona → haberla hecho cuenta como experiencia en lona
// (al revés no). Limpieza, lavado, demolición y juntas no son especialidad.
// La experiencia sale del historial de obras (nada se teclea).

export const FAMILIAS = {
  silicona_lona: 'Silicona sobre Lona',
  lona: 'Lona asfáltica',
  silicona_concreto: 'Silicona sobre concreto/espuma',
  acrilico: 'Acrílicos',
  poliuretano: 'Poliuretano líquido',
  espuma: 'Espuma de poliuretano',
  cementicio: 'Cementicios y baños',
  pisos: 'Pisos industriales',
  pintura: 'Pintura',
};
export const CORTO = { silicona_lona: 'silicona/lona', lona: 'lona', silicona_concreto: 'silicona', acrilico: 'acrílico', poliuretano: 'poliuretano', espuma: 'espuma', cementicio: 'cementicios', pisos: 'pisos', pintura: 'pintura' };
// Haber hecho la familia clave cuenta también como experiencia en estas
export const IMPLICA = { silicona_lona: ['lona'] };

const REGLAS = [
  [/silic|every-silc/i, (n) => (/lona/i.test(n) ? 'silicona_lona' : 'silicona_concreto')],
  [/lona/i, 'lona'],
  [/lucas\s*8000/i, 'silicona_concreto'],
  [/acr[ií]lic|polybrite|chovaimper/i, 'acrilico'],
  [/espuma|skytite|ultra-?thane/i, 'espuma'],
  [/ep[oó]xic|uretano\s+cemento|autonivel|curva sanitaria|as[eé]ptico|pulido|ardex|conseal|crown|\bt100\b|c\s*810|estucado/i, 'pisos'],
  [/thane|poliuretano/i, 'poliuretano'],
  [/planiseal|sikalastic|aquaseal|cemenflex|mortero|ba[ñn]os|cementicio/i, 'cementicio'],
  [/pintura/i, 'pintura'],
];

export function familiaDeSistema(nombre) {
  const n = String(nombre || '');
  for (const [re, f] of REGLAS) if (re.test(n)) return typeof f === 'function' ? f(n) : f;
  return null;
}

/** Familias que pide una obra (por las áreas y su sistema). */
export function familiasDeObra(p, sistemas = {}) {
  const out = new Set();
  const ids = (p.areas || []).length ? p.areas.map(a => a.sistemaId || p.sistema) : [p.sistema];
  for (const id of ids) { const f = familiaDeSistema(sistemas[id]?.nombre || id); if (f) out.add(f); }
  return [...out];
}

/** { maestroId: { familia: nº de obras } } con todo el historial (incluye las implicadas). */
export function experienciaMaestros(proyectos = [], sistemas = {}) {
  const exp = {};
  for (const p of proyectos) {
    if (!p.maestroId || ['aprobado', 'planificado'].includes(p.estado)) continue; // la cola no es experiencia
    const e = (exp[p.maestroId] ||= {});
    const fs = new Set();
    for (const f of familiasDeObra(p, sistemas)) { fs.add(f); for (const g of IMPLICA[f] || []) fs.add(g); }
    for (const f of fs) e[f] = (e[f] || 0) + 1;
  }
  return exp;
}

/** ¿El maestro ha hecho todas las familias que pide la obra? → { apto, detalle: [{f, obras}] } */
export function aptitud(exp, maestroId, familias) {
  const e = exp[maestroId] || {};
  const detalle = familias.map(f => ({ f, obras: e[f] || 0 }));
  return { apto: detalle.every(d => d.obras > 0), detalle };
}

/** Familias principales de un maestro (las de más obras), para «Arturo · lona». */
export function especialidades(exp, maestroId, max = 2) {
  return Object.entries(exp[maestroId] || {}).sort((a, b) => b[1] - a[1]).slice(0, max).map(([f]) => f);
}
