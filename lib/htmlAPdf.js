// v8.116.0: HTML → PDF descargado directo (sin diálogo de imprimir). Mismo método que el
// levantamiento (html2canvas + jsPDF). Para documentos cortos: cubicaciones, órdenes de cambio.
import { jsPDF } from 'jspdf';

function cargarHtml2Canvas() {
  return new Promise((resolve, reject) => {
    if (typeof window !== 'undefined' && window.html2canvas) return resolve(window.html2canvas);
    const s = document.createElement('script');
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js';
    s.onload = () => resolve(window.html2canvas);
    s.onerror = () => reject(new Error('No se pudo cargar html2canvas'));
    document.head.appendChild(s);
  });
}

// Reemplaza cada URL http(s) de <img src="..."> y de background-image:url('...') por un
// data URI (base64) para que el canvas no quede "tainted" por CORS al rasterizar. Todas
// las fuentes de imagen (Supabase firmado, Mapbox, Yandex) permiten CORS. Si una falla,
// deja el src tal cual.
async function inlineImagenes(html) {
  const urls = [...new Set([
    ...[...html.matchAll(/src="(https?:\/\/[^"]+)"/g)].map(m => m[1]),
    ...[...html.matchAll(/url\('(https?:\/\/[^']+)'\)/g)].map(m => m[1]), // v8.72.0: fotos con background-image
  ])];
  for (const escapedUrl of urls) {
    const realUrl = escapedUrl.replace(/&amp;/g, '&');
    try {
      const blob = await (await fetch(realUrl)).blob();
      const dataUri = await new Promise((res, rej) => {
        const r = new FileReader();
        r.onload = () => res(r.result); r.onerror = rej;
        r.readAsDataURL(blob);
      });
      html = html.split(escapedUrl).join(dataUri);
    } catch { /* imagen que no carga: se queda con el src original */ }
  }
  return html;
}

// Rasteriza el HTML en un iframe oculto y lo descarga como PDF (carta, con margen).
export async function descargarPdfDesdeHtml(html, nombreArchivo, { horizontal = false } = {}) {
  const anchoPx = horizontal ? 1500 : 800;
  const inlined = await inlineImagenes(html);
  const iframe = document.createElement('iframe');
  iframe.style.cssText = `position:fixed;left:-99999px;top:0;width:${anchoPx}px;height:10px;border:0;`;
  document.body.appendChild(iframe);
  try {
    const doc = iframe.contentDocument;
    doc.open(); doc.write(inlined); doc.close();
    await new Promise((r) => { if (doc.readyState === 'complete') r(); else iframe.onload = () => r(); });
    await new Promise((r) => setTimeout(r, 400)); // asentar layout/fuentes
    const html2canvas = await cargarHtml2Canvas();
    const canvas = await html2canvas(doc.body, { scale: 2, backgroundColor: '#ffffff', useCORS: true, windowWidth: anchoPx, width: anchoPx });
    const imgData = canvas.toDataURL('image/jpeg', 0.92);
    const pdf = new jsPDF(horizontal ? 'l' : 'p', 'mm', 'letter');
    const pageW = horizontal ? 279.4 : 215.9, pageH = horizontal ? 215.9 : 279.4;
    const imgH = (canvas.height * pageW) / canvas.width;
    let heightLeft = imgH, position = 0;
    pdf.addImage(imgData, 'JPEG', 0, position, pageW, imgH);
    heightLeft -= pageH;
    while (heightLeft > 0) {
      position -= pageH;
      pdf.addPage();
      pdf.addImage(imgData, 'JPEG', 0, position, pageW, imgH);
      heightLeft -= pageH;
    }
    pdf.save(nombreArchivo);
  } finally {
    setTimeout(() => { try { document.body.removeChild(iframe); } catch {} }, 100);
  }
}

