// app/api/red-sucursales/foto/route.js
// Portal Programa Nacional de Pintura (Banreservas): carga de fotos a los "espacios" de una oficina
// (fachada principal, jardines, vista aérea del techo). Guarda en public/rs-fotos/<código>/<espacio>/ y
// lleva el índice en public/rs-fotos/<código>/extras.json, que la página lee al abrir la ficha.
// Solo funciona en el servidor LOCAL (disco escribible y petición desde localhost): en Vercel o desde otra
// máquina responde 403. La foto llega ya comprimida desde el navegador (JPEG ≤ 1600 px + miniatura).
import { promises as fs } from 'fs';
import path from 'path';
import { SUCURSALES_TODAS } from '../../../../lib/redSucursales/seed';

export const dynamic = 'force-dynamic';

const ESPACIOS = { portada: 'unica', jardines: 'lista', techo: 'lista' };
const MAX_BYTES = 8 * 1024 * 1024, MAX_THUMB = 1024 * 1024;
const RE_CODIGO = /^\d{1,6}$/; // las regionales tienen código de 5 dígitos (p. ej. 41301)
const base = codigo => path.join(process.cwd(), 'public', 'rs-fotos', codigo);
const json = (body, status = 200) => Response.json(body, { status });

function habilitado(request) {
  if (process.env.VERCEL || process.env.RS_FOTOS_UPLOAD === '0') return false;
  const host = (request.headers.get('host') || '').toLowerCase();
  return /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host);
}
async function leerExtras(codigo) {
  try { const j = JSON.parse(await fs.readFile(path.join(base(codigo), 'extras.json'), 'utf8')); return j && typeof j === 'object' ? j : {}; } catch { return {}; }
}
// Escritura atómica (archivo temporal + rename) para no dejar un índice a medias.
async function guardarExtras(codigo, extras) {
  const dest = path.join(base(codigo), 'extras.json'), tmp = dest + '.tmp';
  await fs.writeFile(tmp, JSON.stringify(extras, null, 1)); await fs.rename(tmp, dest);
}
const borrarArchivos = async src => { for (const f of [src, src.replace(/\.jpg$/, '_t.jpg')]) { try { await fs.unlink(path.join(process.cwd(), 'public', f)); } catch { /* ya no existe */ } } };
// Las operaciones se serializan: dos cargas seguidas no se pisan la numeración ni el índice.
let cola = Promise.resolve();
const enCola = fn => { const p = cola.then(fn, fn); cola = p.catch(() => {}); return p; };

export async function GET(request) {
  return json({ enabled: habilitado(request) });
}

export async function POST(request) {
  try {
    if (!habilitado(request)) return json({ ok: false, error: 'La carga de fotos solo está habilitada en el servidor local.' }, 403);
    let form;
    try { form = await request.formData(); } catch { return json({ ok: false, error: 'No llegó la foto.' }, 400); }
    const codigo = String(form.get('codigo') || '').trim();
    const espacio = String(form.get('espacio') || '').trim();
    const foto = form.get('foto'), thumb = form.get('thumb');
    if (!RE_CODIGO.test(codigo) || !SUCURSALES_TODAS.some(b => b.codigo === codigo)) return json({ ok: false, error: 'Oficina no encontrada.' }, 404);
    if (!ESPACIOS[espacio]) return json({ ok: false, error: 'Espacio no válido.' }, 400);
    if (!foto || typeof foto === 'string' || !thumb || typeof thumb === 'string') return json({ ok: false, error: 'No llegó la foto.' }, 400);
    if (foto.size > MAX_BYTES || foto.type !== 'image/jpeg') return json({ ok: false, error: 'La foto debe ser JPEG de hasta 8 MB.' }, 400);
    if (thumb.size > MAX_THUMB || thumb.type !== 'image/jpeg') return json({ ok: false, error: 'La miniatura debe ser JPEG de hasta 1 MB.' }, 400);
    const [bytesFoto, bytesThumb] = [Buffer.from(await foto.arrayBuffer()), Buffer.from(await thumb.arrayBuffer())];

    return await enCola(async () => {
      const dir = path.join(base(codigo), espacio);
      await fs.mkdir(dir, { recursive: true });
      const existentes = (await fs.readdir(dir)).filter(n => /^\d+\.jpg$/.test(n)).map(n => parseInt(n, 10));
      const nn = String((existentes.length ? Math.max(...existentes) : 0) + 1).padStart(2, '0');
      await fs.writeFile(path.join(dir, nn + '.jpg'), bytesFoto);
      await fs.writeFile(path.join(dir, nn + '_t.jpg'), bytesThumb);
      const item = { src: `/rs-fotos/${codigo}/${espacio}/${nn}.jpg`, thumb: `/rs-fotos/${codigo}/${espacio}/${nn}_t.jpg` };
      const extras = await leerExtras(codigo);
      if (ESPACIOS[espacio] === 'unica') { const anterior = extras[espacio]; extras[espacio] = item; if (anterior && anterior.src) await borrarArchivos(anterior.src); }
      else extras[espacio] = [...(Array.isArray(extras[espacio]) ? extras[espacio] : []), item];
      await guardarExtras(codigo, extras);
      return json({ ok: true, item, extras });
    });
  } catch (e) {
    return json({ ok: false, error: 'No se pudo guardar la foto en el servidor.' }, 500);
  }
}

export async function DELETE(request) {
  try {
    if (!habilitado(request)) return json({ ok: false, error: 'Solo disponible en el servidor local.' }, 403);
    const { searchParams } = new URL(request.url);
    const codigo = String(searchParams.get('codigo') || ''), espacio = String(searchParams.get('espacio') || ''), src = String(searchParams.get('src') || '');
    // src estricto: solo archivos NN.jpg dentro de la carpeta del espacio (sin "..", sin otras rutas).
    if (!RE_CODIGO.test(codigo) || !ESPACIOS[espacio] || !new RegExp(`^/rs-fotos/${codigo}/${espacio}/\\d{2,4}\\.jpg$`).test(src)) return json({ ok: false, error: 'Solicitud no válida.' }, 400);
    return await enCola(async () => {
      const extras = await leerExtras(codigo);
      let habia = false;
      if (ESPACIOS[espacio] === 'unica') { if (extras[espacio] && extras[espacio].src === src) { delete extras[espacio]; habia = true; } }
      else { const lista = Array.isArray(extras[espacio]) ? extras[espacio] : []; habia = lista.some(f => f.src === src); extras[espacio] = lista.filter(f => f.src !== src); }
      if (!habia) return json({ ok: false, error: 'Esa foto no está entre las agregadas desde el portal.' }, 404);
      await guardarExtras(codigo, extras);
      await borrarArchivos(src);
      return json({ ok: true, extras });
    });
  } catch (e) {
    return json({ ok: false, error: 'No se pudo quitar la foto.' }, 500);
  }
}
