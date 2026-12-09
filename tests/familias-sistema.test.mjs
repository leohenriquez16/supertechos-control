import { familiaDeSistema as f, experienciaMaestros, aptitud, familiasDeObra } from '../lib/helpers/familiasSistema.js';
let ok = 0, ko = 0; const t = (n, c) => { if (c) ok++; else { ko++; console.error('FALLA:', n, ); } };
const casos = {
  'Silicona Sobre Lona Asfaltica': 'silicona_lona', 'Ever Silic HS (Silicona Sobre Lona Asfáltica)': 'silicona_lona',
  'Lona Asfáltica 4KG Mineral Gris': 'lona', 'Mantenimiento Lona Asfaltica Lisa': 'lona', 'Reparación de Lona Asfaltica': 'lona',
  'Silicona Sobre Concreto': 'silicona_concreto', 'Sistema Silicona Sobre Concreto - Espuma': 'silicona_concreto',
  'Sellado de Juntas con Lucas SeamSelar 5500 y recubrimiento en silicona Lucas 8000': 'silicona_concreto',
  'Sistema Acrílico Polybrite 44': 'acrilico', 'Sistema Acrílico CHOVAIMPER PUR 203': 'acrilico',
  'Ever Thane HS Plus FR (Sistema Base de Poliuretano Liquido)': 'poliuretano', 'Sistema de Poliuretano Liquido Everthane': 'poliuretano',
  ' AP - 1 Pulgada. Aplicación de espuma de poliuretano, espesor promedio. BASF Skytite C1 2.5 Series': 'espuma', 'Mantenimineto Espuma de Poliuretano': 'espuma',
  'Planiseal 88': 'cementicio', 'Sikalastic 1K Cementicio': 'cementicio', 'AP Impac Cemenflex (Bicomponente)': 'cementicio', 'Sistema de Impermeabilización Baños Las Parras': 'cementicio',
  'Pisos Epoxicos': 'pisos', 'Sistema Uretano Cemento T100': 'pisos', 'Sistema Uretano Cemento 6mm Crown 838': 'pisos', 'Sistema de uretano cemento de mantenimiento C 810 ': 'pisos',
  'Sellador de uretano para paredes epoxica': 'pisos', 'Curva Sanitaria ': 'pisos', 'Pulido diamantado de concreto': 'pisos',
  'Sistema de Pintura con Imprimador y Dos Manos': 'pintura',
  'Limpieza y Bote': null, 'Lavado a Presion': null, 'Sellado de Juntas con Vulkem 45': null, 'Demolición y bote de ceramica ': null,
};
for (const [n, e] of Object.entries(casos)) t(`${n} → ${e}`, f(n) === e);
const sis = { s1: { nombre: 'Silicona Sobre Lona Asfaltica' }, s2: { nombre: 'Lona Asfáltica 4KG Mineral Gris' }, s3: { nombre: 'Pisos Epoxicos' } };
const exp = experienciaMaestros([
  { maestroId: 'a', estado: 'facturado', areas: [{ sistemaId: 's1' }] },
  { maestroId: 'b', estado: 'facturado', areas: [{ sistemaId: 's2' }] },
  { maestroId: 'b', estado: 'aprobado', areas: [{ sistemaId: 's3' }] },
], sis);
t('silicona sobre lona implica lona', exp.a.silicona_lona === 1 && exp.a.lona === 1);
t('lona no implica silicona sobre lona', !aptitud(exp, 'b', ['silicona_lona']).apto && aptitud(exp, 'a', ['lona']).apto);
t('la cola no cuenta como experiencia', !exp.b.pisos);
t('familias de obra multi-área', familiasDeObra({ areas: [{ sistemaId: 's1' }, { sistemaId: 's3' }] }, sis).length === 2);
console.log(`${ok} ok, ${ko} fallas`); if (ko) process.exit(1);
