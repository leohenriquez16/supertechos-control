import { giroFisico, signoDesdeBeta, giroInterfaz, giroNecesario } from '../lib/helpers/orientacionCamara.js';
let ok = 0, fallas = 0;
const t = (n, c) => { if (c) ok++; else { fallas++; console.log('FALLA:', n); } };
const G = 9.8;

// Norma (Chrome/Android, signo +1): vertical normal → y = +9.8
t('vertical normal', giroFisico({ x: 0, y: G }, 1) === 0);
t('de cabeza', giroFisico({ x: 0, y: -G }, 1) === 180);
t('arriba a la derecha (horario)', giroFisico({ x: -G, y: 0 }, 1) === 90);
t('arriba a la izquierda', giroFisico({ x: G, y: 0 }, 1) === 270);
t('inclinado hacia atrás sigue vertical', giroFisico({ x: 1, y: 6 }, 1) === 0);
t('acostado sobre la mesa: no se sabe', giroFisico({ x: 0.5, y: 0.8 }, 1) === null);
t('sin datos', giroFisico(null) === null && giroFisico({ x: null, y: 1 }) === null);
// Safari iOS (signo −1): todo invertido
t('iOS vertical normal', giroFisico({ x: 0, y: -G }, -1) === 0);
t('iOS arriba a la derecha', giroFisico({ x: G, y: 0 }, -1) === 90);
t('iOS arriba a la izquierda', giroFisico({ x: -G, y: 0 }, -1) === 270);

// Calibración con beta
t('beta 90 con y negativa → signo −1', signoDesdeBeta(88, -9.5) === -1);
t('beta 90 con y positiva → signo +1', signoDesdeBeta(92, 9.5) === 1);
t('beta 10 (acostado): no calibra', signoDesdeBeta(10, 9.5) === null);
t('y chica: no calibra', signoDesdeBeta(90, 2) === null);

// Pantalla: screen.orientation.angle (antihorario)
t('pantalla 0', giroInterfaz(0) === 0);
t('pantalla 90 = equipo arriba a la izquierda', giroInterfaz(90) === 270);
t('pantalla 270 = arriba a la derecha', giroInterfaz(270) === 90);
t('pantalla -90 (window.orientation) = arriba a la derecha', giroInterfaz(-90) === 90);
t('pantalla 180', giroInterfaz(180) === 180);
t('pantalla basura', giroInterfaz(undefined) === 0);

// Lo que se gira la foto
t('pantalla bloqueada vertical, equipo de lado a la derecha → 90', giroNecesario(90, 0) === 90);
t('pantalla bloqueada vertical, equipo de lado a la izquierda → 270', giroNecesario(270, 0) === 270);
t('pantalla giró con el equipo → 0', giroNecesario(90, giroInterfaz(270)) === 0 && giroNecesario(270, giroInterfaz(90)) === 0);
t('sin sensor → 0', giroNecesario(null, 0) === 0);
t('de cabeza (o apuntando al plafón) no se voltea sola', giroNecesario(180, 0) === 0 && giroNecesario(270, 90) === 0);

console.log(`orientacion-camara: ${ok} ok, ${fallas} fallas`);
if (fallas) process.exit(1);
