// v8.120.0 — Fotos derechas en la cámara en ráfaga.
//
// La cámara en ráfaga (CamaraRafaga) copia el cuadro del video tal como lo pinta la pantalla. Si el iPad tiene el
// giro de pantalla bloqueado (o la app no gira) y el técnico lo agarra de lado, la foto sale de lado, y como sale de
// un <canvas> no lleva la etiqueta de orientación que sí trae la cámara nativa: nadie puede enderezarla después
// sin mirarla. Aquí se lee la gravedad (devicemotion) para saber cómo está agarrado el equipo al disparar y se
// gira la foto antes de guardarla.
//
// Ángulos: grados del equipo girado en sentido HORARIO desde vertical (como se ve de frente):
//   0 = vertical normal, 90 = acostado con la parte de arriba a la derecha, 180 = de cabeza, 270 = arriba a la izquierda.

// Gravedad (accelerationIncludingGravity) → cómo está agarrado. `signo` = +1 si en vertical normal la «y» sale
// positiva (lo que dice la norma; Chrome/Android), −1 si sale negativa (Safari en iPhone/iPad).
// Devuelve null si el equipo está casi acostado sobre una mesa (mirando al piso o al techo): ahí no se sabe.
export function giroFisico(g, signo = 1) {
  if (!g || g.x == null || g.y == null) return null;
  const x = g.x * signo, y = g.y * signo;
  const plano = Math.hypot(x, y);
  if (plano < 3.5) return null; // < ~20° de inclinación: casi acostado
  if (Math.abs(y) >= Math.abs(x)) return y > 0 ? 0 : 180;
  // Girado a la derecha (horario): la parte de arriba del equipo queda a la derecha y el lado izquierdo mira
  // hacia arriba → la gravedad «sube» por −x.
  return x < 0 ? 90 : 270;
}

// Calibra el signo con deviceorientation: beta ≈ 90° es el equipo parado vertical normal (igual en todos los
// navegadores). Si en ese momento la «y» de la gravedad es grande, su signo es el del navegador.
export function signoDesdeBeta(beta, y) {
  if (beta == null || y == null) return null;
  if (beta < 50 || beta > 130 || Math.abs(y) < 6) return null;
  return y > 0 ? 1 : -1;
}

// Giro de la PANTALLA (lo que el navegador ya giró el video): screen.orientation.angle va en sentido antihorario
// del equipo (90 = arriba a la izquierda), window.orientation igual.
export function giroInterfaz(angle) {
  const a = Number(angle);
  if (!Number.isFinite(a)) return 0;
  return ((360 - (((Math.round(a / 90) * 90) % 360) + 360) % 360) % 360);
}

// Cuánto hay que girar la foto (horario) para que quede derecha.
export function giroNecesario(fisico, interfaz = 0) {
  if (fisico == null) return 0;
  const g = (((fisico - interfaz) % 360) + 360) % 360;
  // Nunca se voltea sola 180°: al apuntar al plafón el equipo pasa de la vertical y el sensor lo lee «de cabeza».
  // Una foto de verdad de cabeza se arregla con el botón «Girar».
  return g === 180 ? 0 : g;
}

const esIOS = () => typeof navigator !== 'undefined'
  && (/iPad|iPhone|iPod/.test(navigator.userAgent || '') || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

// iOS 13+ pide permiso para leer el movimiento y solo se puede pedir dentro de un toque del usuario.
// Llamar en el onClick que abre la cámara. Nunca falla: sin permiso la cámara funciona igual que antes.
export async function pedirPermisoMovimiento() {
  try {
    const DM = typeof window !== 'undefined' ? window.DeviceMotionEvent : null;
    if (DM && typeof DM.requestPermission === 'function') await DM.requestPermission();
    const DO = typeof window !== 'undefined' ? window.DeviceOrientationEvent : null;
    if (DO && typeof DO.requestPermission === 'function') await DO.requestPermission();
  } catch { /* sin permiso: sigue sin girar */ }
}

// Escucha el sensor mientras la cámara está abierta. giro() = grados horarios a aplicar a la foto que se toma ya.
export function seguirOrientacion() {
  if (typeof window === 'undefined') return { giro: () => 0, detener: () => {} };
  let signo = esIOS() ? -1 : 1;
  let ultimo = null; // último giro físico seguro (si apunta al piso se queda el anterior)
  let beta = null;
  const onOri = (e) => { beta = e.beta; };
  const onMov = (e) => {
    const g = e.accelerationIncludingGravity;
    if (!g) return;
    const s = signoDesdeBeta(beta, g.y);
    if (s) signo = s;
    const f = giroFisico(g, signo);
    if (f != null) ultimo = f;
  };
  window.addEventListener('deviceorientation', onOri);
  window.addEventListener('devicemotion', onMov);
  return {
    giro: () => {
      const ang = window.screen?.orientation?.angle ?? window.orientation ?? 0;
      return giroNecesario(ultimo, giroInterfaz(ang));
    },
    detener: () => {
      window.removeEventListener('deviceorientation', onOri);
      window.removeEventListener('devicemotion', onMov);
    },
  };
}

// Dibuja una imagen/video girada (horario) en un canvas nuevo. ancho/alto = tamaño de la fuente ya escalada.
export function canvasGirado(fuente, ancho, alto, grados = 0) {
  const g = (((grados % 360) + 360) % 360);
  const c = document.createElement('canvas');
  const lado = g === 90 || g === 270;
  c.width = lado ? alto : ancho; c.height = lado ? ancho : alto;
  const ctx = c.getContext('2d');
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate((g * Math.PI) / 180);
  ctx.drawImage(fuente, -ancho / 2, -alto / 2, ancho, alto);
  return c;
}

// Gira un JPEG ya guardado (botón «Girar» de la foto). Devuelve un Blob JPEG.
export async function girarBlob(blob, grados = 90, calidad = 0.85) {
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const c = canvasGirado(img, img.naturalWidth, img.naturalHeight, grados);
    return await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('No se pudo girar la foto'))), 'image/jpeg', calidad));
  } finally { URL.revokeObjectURL(url); }
}
