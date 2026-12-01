// lib/modeloIA.js
// v8.103.3: UN solo lugar para el modelo de IA del ERP. El 30-nov-2026 Anthropic retiró
// claude-sonnet-4-5-20250929 y TODA la IA del ERP dejó de funcionar (leer OC de Sites,
// facturas y comprobantes de caja chica, estados de cuenta, reportes por audio, asistente,
// inspecciones de vehículos, generar OC). Antes el modelo estaba escrito en 19 lugares.
//
// Claude Sonnet 5.5 es el sucesor del mismo nivel (más barato: US$2 / US$10 por millón de
// tokens de entrada / salida, antes US$3 / US$15). Diferencias con Sonnet 4.5 que importan aquí:
// - Por defecto "piensa" antes de responder y devuelve bloques `thinking` en `content`.
//   Estas rutas son extracciones de una sola vuelta con límite de 60 s en Vercel, así que van
//   sin pensamiento extendido: `thinking: { type: 'between_tools' }` (el nivel más bajo de este
//   modelo; `disabled` da error 400), que solo se acepta con esfuerzo `high` o menor.
// - No acepta respuesta pre-llenada (último mensaje del asistente) ni `temperature`/`top_p`.
//   Ninguna ruta los usa.
// Leer la respuesta siempre con textoRespuestaIA (une los bloques `text`), nunca content[0].

export const MODELO_IA = 'claude-sonnet-5-5';

/** Parámetros comunes de cada llamada a /v1/messages (además de model, max_tokens y messages). */
export const PARAMS_IA = {
  thinking: { type: 'between_tools' },
  output_config: { effort: 'high' },
};

/** Precio por millón de tokens (US$) para el medidor de consumo. */
export const PRECIOS_IA = {
  'claude-sonnet-5-5': { entrada: 2, salida: 10 },
  'claude-sonnet-4-5-20250929': { entrada: 3, salida: 15 },
};
export const PRECIO_IA_DEFECTO = PRECIOS_IA['claude-sonnet-4-5-20250929'];

export function costoUsdIA(modelo, inputTokens, outputTokens) {
  const p = PRECIOS_IA[modelo] || PRECIO_IA_DEFECTO;
  return ((Number(inputTokens) || 0) / 1e6) * p.entrada + ((Number(outputTokens) || 0) / 1e6) * p.salida;
}

/** Texto de una respuesta de /v1/messages: une los bloques `text` (ignora `thinking`). */
export function textoRespuestaIA(data) {
  return (data?.content || []).filter(c => c?.type === 'text').map(c => c.text).join('').trim();
}
