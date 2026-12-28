// lib/constants.js
// Constantes globales del ERP Super Techos
export const APP_VERSION = '8.121.1';
// v8.121.1: [Coordinación] el técnico que es supervisor (ej. Wilfin) también ve en su Inicio las oficinas programadas para los próximos días, con la fecha y Waze; antes solo aparecían el mismo día. La tarjeta «Mis oficinas de hoy» pasa a llamarse «Mis oficinas de Banreservas».
// v8.121.0: [Rutas] «Ruta del mensajero» para el rol facturas (Lily): paradas del día, recorrido y posición GPS del motor; puede agregar paradas y crear la ruta del día (no quita, reordena ni marca hechas). El mensajero es el responsable del vehículo tipo motor.
// v8.120.1: [Correos] el reporte diario de obras usaba una lista de obras vieja guardada en caché (salían paradas, finalizadas y facturadas, y faltaban las activas). Ahora consulta en vivo. Mismo arreglo en el correo de la Torre de Control, el contador de solicitudes y el estado de Odoo de la Torre.
// v8.120.0: [Levantamientos] Fotos derechas. La cámara «varias seguidas» copiaba el cuadro del video sin saber cómo se agarraba el iPad: con el giro de pantalla bloqueado y el iPad de lado, la foto salía de lado (28 de 247 en las 9 oficinas de Banreservas, todas con la parte de arriba a la izquierda). Ahora lee el sensor de movimiento al disparar y guarda la foto ya derecha (iOS pide permiso una vez al abrir la cámara; sin permiso funciona como antes). Además, botón «Girar» (↻ 90° a la derecha) en cada foto del formulario: se guarda en el ERP con una ruta nueva, así queda derecha en todo (formulario, PDF y plataforma del banco). Cálculo en lib/helpers/orientacionCamara.js.
// v8.119.0: [Cubicaciones] el área sin precio propio toma el precio de SU línea en la cotización de Odoo (price_subtotal ÷ cantidad: descuento aplicado, sin ITBIS; ITBIS abajo). El promedio del contrato queda como último recurso. Nuevo /api/odoo/lineas-cotizacion + lib/helpers/preciosCotizacion.js.
// v8.118.0: [Órdenes de cambio] al aplicar una OC entra sola al presupuesto de obra: suma m² y venta a la partida del sistema (o crea partida), recalcula cantidades y costo de materiales y la MDO por m²; si el presupuesto está aprobado crea versión nueva en borrador. Aviso en Rentabilidad para meter OC ya aplicadas. Fix: valorCotizacion (con ITBIS) sumaba la OC sin ITBIS. [Cubicaciones] PDF: texto ya no sale cortado.
// v8.117.2: [Cubicaciones] la nota del anticipo (PDF y Excel) lleva porcentajes: % del contrato con ITBIS que fue el anticipo, y % del anticipo amortizado antes, en esta cubicación, total y pendiente.
// v8.117.1: [Cubicaciones] el Excel de la cubicación lleva el logo de la empresa (Super Techos / Prouco) y el título arriba.
// v8.117.0: [Cubicaciones] formato tipo contratista (como la de Malespin): hoja horizontal con partidas por área, valor de contrato, m² por tarea de los reportes (referencia), y acumulada anterior / esta cubicación / acumulada actual con % y RD$; pie con ITBIS, retención, amortización y neto. Se cobra la partida completa. Botones PDF y Excel (ExcelJS, con fórmulas).
// v8.116.0: [Cubicaciones] botón «PDF» que descarga la cubicación directo como PDF (hoja timbrada, sin pasar por imprimir); la impresora queda para imprimir. Helper lib/htmlAPdf.js.
// v8.115.2: [Cubicaciones] cada renglón dice área + sistema («Área Principal · Ever Thane HS Plus FR» / «· Lavado a Presion») en el formulario, el histórico y el PDF (dos «Área Principal» en ST-C5829 no se distinguían).
// v8.115.1: [Cubicaciones] la casilla «Facturación por cubicaciones» se guarda sola y, si ya hay cubicaciones, todo se muestra aunque esté apagada (Agroindustrial desaparecía al reabrir); encabezado y control de cortes cuentan solo los m² que se cobran (sin lavado/juntas a precio 0, OC aparte); pagos sin factura dicen «anticipo sin factura».
// v8.115.0: [Cubicaciones] pagos de Odoo a la vista: arriba los cobros de la cotización (fecha, número, factura o anticipo, total cobrado); en cada cubicación se amarran los PAGOS de Odoo directo (muchas no se facturan; se ofrecen también cobros del cliente sin factura ni cotización en la referencia) y, si la hay, su factura; muestra «Pagado RD$X el fecha» y lo que falta (columna pagos_odoo); sale también en el PDF. Solo lectura de Odoo (/api/odoo/pagos-cotizacion).
// v8.114.0: [Cubicaciones] se cubica la partida completa (m² con TODAS las tareas del sistema terminadas, no el % ponderado por tarea); cada área hasta sus m² cotizados y lo que pase sale abajo como renglón de la orden de cambio («OC-1 · Área Principal (ampliación)») a su precio; precio base de la cotización SIN ITBIS entre los m² cotizados (antes dividía el total con ITBIS entre todos los m², ST-C5829 salió a RD$621); áreas con precio 0 dicen «no se cobra». Histórico: cada cubicación se abre con su tabla, se puede «Modificar» (m², precios, fecha; acumulados contra las anteriores; avisa si ya tiene factura) y sale en PDF timbrado.
// v8.113.0: [Órdenes de cambio] «Abrir» cada orden ya hecha: en borrador se edita tipo, motivo y líneas; en cualquier estado se le ponen notas (salen en el PDF) y se adjuntan archivos (OC firmada, fotos comprimidas, planos). Columnas notas/adjuntos en ordenes_cambio.
// v8.112.1: [Órdenes de cambio] botón «Imprimir PDF» en cada orden: hoja timbrada con la tabla de áreas, m², precio y total, y espacio para la firma del cliente (pedido de Leo).
// v8.112.0: [Importaciones] R.M. Lucas no se recibe en Odoo en Miami: el dock receipt (DR) que Antillean manda por correo marca la carga «En consolidador (Miami)» con su número de DR y fecha; el BL que cita ese DR se amarra a la misma carga.
// v8.111.0: [Importaciones] R.M. Lucas en el módulo: estado «En consolidador (Miami)», proveedores a crédito (alerta por vencimiento de la factura, no por la llegada) y anticipo que no cuenta lo aplicado a otra OC.
// v8.109.3: [Reportes] PDF del reporte de avance ya no se queda en «Generando PDF…» en Safari con reportes largos: baja la escala del canvas para caber en el límite del navegador, tiempo límite y mensaje claro.
// v8.109.2: [Planificación] Plan por maestro: los maestros más cargados (se liberan más tarde) arriba; los libres abajo (pedido de Leo).
// v8.109.1: [Rentabilidad] cada salida de Odoo va a la línea de material que mejor coincide, no a la primera (Bright White caía en Base Gray en ST-C5829).
// v8.109.0: [Planificación] Maestros por familia de sistema (validado con Leo): Silicona sobre Lona, Lona, Silicona sobre concreto/espuma, Acrílicos, Poliuretano líquido, Espuma, Cementicios y baños, Pisos industriales y Pintura. La experiencia sale del historial de obras; haber hecho Silicona sobre Lona cuenta como lona (el maestro pone la lona). Al asignar, arriba los que han hecho la familia de la obra («12 obras de lona»), abajo aparte los que nunca, con aviso. Tabla de capacidad por familia (maestros, ocupación 4 semanas, por asignar, semanas de cola, lectura) porque la ocupación global esconde si sobra gente de una familia y falta de otra. Cálculo en lib/helpers/familiasSistema.js. Al abrir una obra desde el plan, «Volver» regresa al plan en la misma vista (Semana/Mes/8 semanas) y fecha.
// v8.108.0: [Planificación] «¿Lista para arrancar?» en las tarjetas de Aprobado y Planificado del kanban y en el Plan por maestro: 📦 material (salida de almacén en Odoo con la cotización o requisición en ruta/entregada; ámbar si solo está pedida) y 💵 anticipo (cobros en Odoo contra la cotización; Sites no lleva). Si arranca en ≤2 días y le falta algo, la tarjeta se pone roja («Bloqueada»). Filtro en el kanban: Bloqueadas / Listas. El plan ahora salta feriados de RD (Ley 139-97; 24 y 31 dic sin trabajo) y descuenta lluvia por mes (5–15% de días perdidos). Arriba del plan: obras por asignar en m² y días, maestros sin obra, ocupación de las próximas 4 semanas y bloqueadas por arrancar. Cálculo en lib/helpers/listaArranque.js.
// v8.107.0: [Planificación] Plan de Obras pasa a ser «Plan por maestro»: una fila por maestro con lo que tiene en ejecución (fin estimado = m² pendientes ÷ ritmo real de su sistema, mediana de reportes × 0.75, lunes a sábado), su cola de aprobadas con la fecha de inicio que le toca y «Libre desde». A la derecha las aprobadas sin maestro, las más viejas arriba (Sites aparte): se arrastran o se tocan para asignar y la fecha estimada de inicio se llena sola. Las paradas no ocupan al maestro y salen aparte. Vista por Semana (día a día), Mes (calendario, por defecto) y 8 semanas. Cada barra dice ref, cliente y referencia de la obra. Cálculo en lib/helpers/planMaestros.js. El Plan de Obras anterior (barra por obra con fecha de entrega) no se usaba: 1 de 135 obras activas tenía fecha de entrega.
// v8.106.0: [Obras] Fecha de inicio a la vista. En la tarjeta del kanban (📅) y en el encabezado de la obra: antes de arrancar, la planificada (la mayor entre fecha estimada y fecha de inicio) — azul si viene, roja «Inicio vencido» si pasó y no arrancó, ámbar «Sin fecha de inicio» si no tiene; ya arrancada, «Inició …» con la real. En el encabezado el admin la cambia con un clic. Fechas absurdas (año < 2020) se ignoran. La columna Aprobado del kanban va por orden de aprobación, la más vieja arriba. Al importar de Odoo la fecha de aprobación ya no se pisa con la de carga: queda la de la cotización confirmada.
// v8.105.1: [Coordinación] Estado «Incompleta»: oficina que empezaron (levantamiento abierto) y cuyo día de visita pasó sin terminarla (caso UNP Junta Central Electoral: 13 áreas, 479 m², salía «Programada»). «En proceso» queda para el mismo día. Bandeja de Atención «Incompletas», botón «Completar» del técnico. Migración 154: la oficina pasa a in_progress al crearse su visita desde CUALQUIER entrada (antes solo desde «Mis oficinas de hoy») + corrige las 3 que estaban a medias.
// v8.105.0: [Levantamiento pintura] Paredes una por una: en las superficies en m² que no son techo se pone el largo de cada pared (botón «+ Pared» o escribir «+»), el formulario suma el perímetro y se multiplica por una sola altura. Se guarda cada largo (data.superficies[].largos) y la ficha/PDF muestran el detalle. Las filas viejas (solo largo_m) siguen igual.
// v8.104.0: [Coordinación] Botón «Abrir formulario» en la ficha de cada oficina (ojito) para Edwin y Leo: entran al formulario de CUALQUIER oficina de la campaña sin reasignarla (enseñar a un técnico, completar o corregir). Antes solo se abría desde «Mis oficinas de hoy», que muestra únicamente las asignadas a quien mira. No cambia el técnico ni el estado. Además: el total de m² de cada visita (visits.total_measured_m2) lo calcula la base con un trigger (migración 153) — antes quedaba en 0 con el formulario de pintura; suma las superficies de cada área y salta las marcadas «no se pinta».
// v8.103.3: [IA] Anthropic retiró el modelo claude-sonnet-4-5-20250929 el 30-nov-2026 y TODA la IA del ERP dejó de responder (leer OC de Sites, facturas y comprobantes de caja chica, estados de cuenta, reporte por audio, asistente, inspecciones de vehículos, generar OC). Pasa a Claude Sonnet 5.5 (claude-sonnet-5-5), definido en un solo lugar (lib/modeloIA.js) sin pensamiento extendido (thinking between_tools, esfuerzo high), y la respuesta se lee uniendo los bloques de texto. El medidor de consumo valora cada llamada con el precio de su modelo (Sonnet 5.5: US$2/US$10 por millón). La ficha de la sucursal ya no disfraza un fallo de la IA como "No se encontró el número de la orden de compra": dice que falló la lectura. Y la OC de Sites con el código cortado a 6 caracteres ("…BONAO-DO-03-MN", OC 4500160546) se acepta si el nombre del sitio coincide.
// v8.103.0: [Recubre] Liquidación Recubre: venta − materiales (Odoo) − MDO, beneficio 50/50, factura de Recubre y corte mensual (antes rama v8.100.0).
// v8.102.0: [Programas / Sites] La OC del cliente ya no se rechaza por dos falsos errores. (1) Código del sitio cortado por el SAP a 7 caracteres ("LAS CARRERAS (SANTIAGO)-DO-03-SG-0", "KM 12 CARRETERA SANCHEZ-DO-01-SD-0"): si el nombre del sitio coincide, ese prefijo basta; sin nombre sigue haciendo falta el código largo. (2) Montos: la OC trae el subtotal sin ITBIS y la cotización del ERP casi siempre está con ITBIS; ahora cada monto se prueba también sin ITBIS (÷1.18), en vez de decir «La OC es menor que lo cotizado». Destraba Las Carreras 4500157217, KM 12 4500154230 y Manoguayabo 4500157228. Una OC de otro sitio o menor de verdad se sigue rechazando.
// v8.99.0: [Levantamientos / Pintura] PARQUEO simplificado: «¿Tiene parqueo?» y, si tiene, cantidad de parqueos (de ahí se estiman las líneas: (n + 1) × 5 ml, o lo medido si se midió), flechas (cantidad y tipo), parqueos de discapacitados (sí/no y cantidad), bordillos (sí/no y ml) y fotos. Suma solo al resumen por tipo de pintura (tráfico / pavimont) y sale en la ficha y el PDF. El bloque de áreas de parqueo queda para parqueo techado o sótano. Observaciones por área sin «grietas, humedad» (ahora: color distinto al estándar, difícil acceso, andamio). En oficinas de campaña, botón «No se pudo levantar» dentro del formulario (motivo + nota; queda para reprogramar).
// v8.98.0: [Levantamientos] Cámara en ráfaga: gran angular 0.5x cuando el equipo lo tiene (abre directo en 0.5x; botones 0.5x / 1x) y formato 4:3 a la máxima resolución del teléfono (antes 16:9 a 1920, que recortaba arriba y abajo). El 0.5x es otro lente, no zoom digital: no baja la calidad.
// v8.97.0: [Levantamientos] Cámara en ráfaga: «Cámara» queda abierta para tomar varias fotos seguidas (contador, miniaturas, borrar) y «Listo» las sube todas juntas, con «Subiendo X de N». Si una falla, las demás se guardan igual. Sin acceso a la cámara, usa la del teléfono. Además, «+ Agregar comentario» en cada área del formulario (data._comentario): se ve en la ficha de la oficina y en el PDF del levantamiento.
// v8.96.0: [Coordinación] Rol «Solo campañas»: técnico externo (ej. Banreservas) que entra y ve SOLO sus oficinas asignadas (hoy, para corregir, atrasadas y próximas) — sin proyectos, citas, reclamaciones ni asistente. El equipo de técnicos se guarda en la campaña (metadata.equipo_ids), igual para Edwin y Leo. En Coordinación sale «Mis oficinas de hoy» para quien coordina y también levanta.
// v8.95.2: [Levantamientos / Pintura] Se quita «Restricciones para ejecutar» del formulario de pintura de sucursal (por ahora no hace falta). La plantilla se actualiza en la base con migrations/151 (idempotente).
// v8.95.1: [Coordinación] El mapa ya no tapa la barra «Asignar y programar», su ventana ni la ficha de la oficina que se abre (las capas del mapa quedaban encima).
// v8.95.0: [Levantamientos / Coordinación] Las campañas de levantamiento (pintura de las oficinas de Banreservas) se manejan como un proyecto aparte que no sale en el Kanban, la Torre, los KPIs/bonos ni «Citas de hoy», y nunca pasa a Realizado. Nueva pantalla «Coordinación» (admin/dueño): oficinas en lista y mapa, asignar y programar en lote (técnico, día y franja mañana/tarde), confirmar cita, agenda por técnico y semana, avance por zona, bandeja de atención (atrasadas, falta info, no pude, devueltas, sin ubicación) y «Por revisar» con Validar / Devolver (nota obligatoria). En el Inicio del técnico, tarjeta «Mis oficinas de hoy» (Hoy por franja, Para corregir con la nota en rojo, Atrasadas) con Waze, Llamar, botón grande Iniciar/Seguir/Corregir/Ver que abre el formulario a pantalla completa, y «No pude levantar» con motivo. «Falta info» = jardín o techo pendiente. Migración 152 (solo agrega columnas; va ANTES del deploy). [Manual IA] actualizado.
// v8.94.0: [Levantamientos / Pintura] Nueva plantilla «Levantamiento Pintura de Sucursal» (paint-v2), pensada para iPad: se captura por zona (Exterior, Sótano/Parqueo, Interiores por nivel) y cada área trae su tabla de superficies con el tipo de pintura por superficie; el total (m², ml o und) se calcula solo, «Siguiente» salta a la próxima casilla, acepta coma decimal y avisa en amarillo las medidas fuera de rango. La foto de FACHADA con vista total es obligatoria para cerrar (ni «Cerrar sin completar» la salta). Un área se puede marcar «No se pinta» con su motivo. Jardines y techo / vista aérea se levantan en la visita o se dejan «Pendiente para otra visita» con su motivo, y eso queda visible en el resumen, la ficha y el PDF. Antes de cerrar se confirma el resumen por tipo de pintura. Una oficina = un levantamiento: al volver a entrar se sigue el mismo (completar lo pendiente o corregir) en vez de abrir uno en blanco; al finalizar la oficina queda Completada (los pendientes de jardines o techo siguen visibles) y con «Cerrar sin completar» En proceso; el proyecto pasa a Realizado cuando TODAS sus oficinas están completas. Mejoras para todos los levantamientos: antes de cerrar se sube lo que quedó pendiente y solo cierra si llegó al servidor (sin señal avisa; si el sistema rechaza un dato, dice cuál); una foto que termina de subir ya no borra lo que se llenó mientras tanto; no se puede pausar ni cerrar con una foto subiendo; si falla una lectura al abrir sale «Reintentar» en vez de crear una visita en blanco; un nombre de área corregido ya no vuelve al anterior; volver a cerrar una visita no regresa el proyecto desde Cotización a Realizado. «Pintura» y «Pintura de Sucursal» no comparten áreas: cambiar de formulario no borra ni pone en 0 lo medido. Ficha y PDF muestran el resumen por tipo de pintura (m², ml y und). Migración 151: solo agrega la plantilla, inactiva; se activa aparte después del despliegue.
// v8.93.0: [Programas / Sites] Candados y accesos. Cada locación tiene su candado (BEST, Teleporte/Bluetooth, iLoq, NFC, Multilock, Yale + Bluetooth, privado) y el estado del acceso (falta pedir → pedido hace N días → llave asignada), visibles en las tarjetas de «Sin programar», «Programado» y «En ejecución». «Pedir acceso» abre la carta de acceso de la obra (personal y vehículo) con el texto para Sites y, al enviarla, marca el acceso como pedido; «llave asignada» lo cierra. Panel «Usuarios de llave Teleporte / iLoq»: quién tiene usuario en la app del candado; si nadie de la cuadrilla de la obra lo tiene, la tarjeta lo dice en rojo. En la ficha: candado (con la regla de Sites: no reemplazar, retirar ni modificar) y acceso. Migración 150 (candado_tipo/nota, acceso_pedido_at/asignado_at/nota, tabla programa_llaves).
// v8.92.0: [Programas / Sites] Se acabaron los levantamientos: el tablero interno va de la cotización al cobro. Columnas: Esperando aprobación → Aprobado · falta la obra → Sin programar → Programado · por arrancar → En ejecución (las paradas, marcadas) → Terminado · por recibir → Recibido · por facturar → Facturado · por cobrar → Cobrado («Por cotizar» solo aparece si queda alguna). Mapa y «Por zona» con los mismos colores. «Fuera del programa»: desde la ficha se saca una locación (con motivo) o se devuelve; sale del tablero, de los totales y del portal del cliente, y queda listada aparte. El portal sigue con sus etapas. Migración 149 (fuera_programa, fuera_motivo, fuera_at).
// v8.91.0: [Programas / Sites] Gestión de la ejecución. (1) Programar en bloque: en «Aprobado · por programar» (techo) y en «Espera el techo / Lista para Recubre» (pintura) se eligen varias locaciones y se les pone supervisor, maestro opcional e inicio/fin planificados (fecha_inicio / fecha_entrega de la obra, las mismas de «Plan de Obras»; el estado no cambia). Cada tarjeta dice «Sin programar», «Programada 25 nov – 28 nov · supervisor» o, en rojo, «Debió arrancar el …». (2) Recepción: Sites solo recibe techo y pintura juntos — en «Terminado» cada sitio dice «Listo techo y pintura» o «Solo techo» (los listos primero, con conteo). (3) «Con reservas» (correcciones tras la visita de recepción, se registran en la ficha) y «Reincidencia» (reclamación activa de la obra), con los términos de Sites. (4) Valor en dinero sin ITBIS (de Odoo) arriba de cada columna, en techos y en Recubre, y el total del programa arriba, con cuántas no tienen monto. Migración 148 (reservas_abiertas, reservas_nota, reservas_desde).
// v8.90.0: [Programas / Sites] Pintura interior (Recubre) con su propio estado. Cada locación amarra aparte su obra de pintura («Techo … - Resane y Pintura» / «Servicio de Pintura …») y su cotización de pintura de Odoo por el código de la antena; la obra de pintura ya no puede quedar como obra principal. Nueva pestaña «Pintura · Recubre» con 6 columnas (Cotizada · por aprobar → Aprobada · espera el techo → Lista para Recubre → Recubre trabajando → Terminada → Entregada): «Lista» = techo terminado, para coordinar a Recubre. La tarjeta del tablero y la ficha muestran el estado de la pintura. «Aprobada» sale de la OC de Sites (renglones de resane/imprimador/pintura) o de la obra de pintura; en la ficha se puede marcar o quitar a mano. Interno: el portal del cliente no lo muestra. Migración 147 (proyecto_pintura_id, cotizacion_pintura_ref, cotizacion_pintura_monto, pintura_aprobada, pintura_aprobada_at).
// v8.88.0: [Programas / Sites] Cada locación se amarra también con su cotización de Odoo por el código de la antena (DO-xx-…), aunque no tenga levantamiento en el ERP: si hay una cotización enviada o confirmada del cliente con ese código en la Referencia, la locación pasa a «Esperando aprobación» con su número, monto sin ITBIS y fecha (luz verde «Cotización en Odoo (sin levantamiento en el ERP)»). Manda la de «Antena …» sobre la de «Techo …» y, si hay varias versiones, la más reciente. No pisa locaciones que ya tienen cotización, obra o aprobación; el levantamiento del ERP sigue mandando. Corre al abrir el programa en el ERP y en el portal del cliente (lectura de Odoo, 5 min de caché). 20-nov: 9 antenas de Towers cotizadas por Odoo seguían en «Pendiente coordinar» (corregidas a mano; respaldo zz_bk_programa_locaciones_20261120).
// v8.84.0: [Almacén / Rutas] La salida de Odoo se amarra al pedido SIN que el almacén tenga que escribir el REQ: por la cotización de la obra, solo hacia adelante (pedidos desde el 19-nov y salidas posteriores; nunca el histórico). Solo pedidos abiertos; la salida va al pedido que comparte sus productos; si hay duda, el pedido muestra «¿AL/OUT/…?» y la oficina o el almacén eligen «Es de este» / «No» (una salida no se puede elegir para dos pedidos). Backorders abiertos siguen a su salida madre; los ya validados se reparten como salida nueva. Una salida validada tarde que puede ser de un pedido que ya salió queda en duda. El REQ en el Documento origen sigue mandando si está. La salida automática sigue SOLO con el REQ; lo amarrado por cotización avisa «Odoo ya validó esta salida» y «Salió» lo marca una persona; «Deshacer salida» descarta esas salidas. Las salidas ya amarradas no se ofrecen en «Ventas de Odoo por entregar». Rutas usa el mismo reparto que Almacén. Migración 146 (requisiciones.odoo_pickings_fijos / odoo_pickings_descartados).
// v8.81.0: [Almacén / Rutas] Salidas de almacén fase 2. El pedido avanza solo al marcar renglones (pendiente → preparando → LISTA con el último). «Salió · ¿quién lo lleva?» (almacén u oficina): cualquier persona, foto opcional, con o sin ruta; el pedido pasa a En ruta y quitar la parada o cancelar la ruta ya no lo devuelve a Lista si ya salió. Al arrancar la ruta el chofer registra la salida con su nombre. Amarre con Odoo SOLO por código REQ exacto (ya no por cotización): si la AL/OUT con el REQ está hecha, la salida se registra sola. La obra marca «Llegó a la obra» en salidas sin ruta. Panel de tiempos por paso desde el 19-nov. En Rutas puede manejar cualquier persona activa. Migración 145 (requisiciones.salida_*/llevado_por_*). Limpieza 19-nov: 75 pedidos viejos cerrados como cierre administrativo (respaldo zz_bk_requisiciones_cierre_20261119).
// v8.80.0: [Importaciones / Inventario] El pronóstico suma la demanda de las obras aprobadas (aprobado, planificado, en ejecución): por obra, lo que requiere el presupuesto aprobado o, si no hay, m² ÷ rendimiento del sistema, menos lo que ya salió en Odoo a su cuenta analítica. Cada semana descuenta lo mayor entre el consumo promedio y lo que piden las obras (para no contar doble). Nueva columna «Obras aprobadas» y detalle por obra. Por ahora solo Insugrand 4KG y 5KG Mineral Gris (sin lisas ni primer).
// v8.79.0: [Importaciones] Pestaña «Inventario y llegadas»: por producto importado (Insutech) existencia y salidas de Odoo, lo que viene en camino con su fecha de llegada, consumo promedio (3/6/12 meses), semanas de cobertura, fecha en que se acaba y alerta si se acaba antes de la próxima llegada. Clic en el producto: gráfico del saldo proyectado 26 semanas con las llegadas, salidas por mes y existencia por almacén.
// v8.78.0: [Logística] Nueva vista «Importaciones»: una fila por carga (OC de Odoo de proveedor del exterior, empieza con Insutech) con estado (producción → tránsito → puerto → almacén), pagos (anticipo, saldo, vencimiento), factura y recepción de Odoo, contenedor/BL y tracking de la naviera (MSC) con ETA real, cambios de ETA y alertas (saldo sin pagar cerca de la llegada, ETA vencida, embarcada sin factura). Los documentos que manda el proveedor por correo (proforma, factura comercial, packing list, BL) se archivan solos en la carpeta Dropbox de la carga y llenan BL/contenedor/factura comercial. En cada carga: checklist de documentos y pagos (proveedor → naviera → aduana/puerto → entrega en Noxida) que se marca solo con lo que hay en la carpeta, y botones de correo estándar (documentos al aduanero Pick n Send, comprobantes a Insutech/MSC/Portcollect/DPH, pedir faltantes, coordinar entrega en Noxida) que salen desde el correo de quien los manda, con copia a Leo. Se llena sola cada 15 min desde la Mac.
// v8.77.0: [Rentabilidad / Órdenes de cambio] Metros ejecutados de más: la Rentabilidad de cada obra muestra por área lo reportado por encima de lo contratado (cotizado + órdenes de cambio aplicadas), cuánto es en RD$ al mismo precio por m², si ya tiene orden de cambio en trámite, y el margen si se cobra; botón para crear la orden de cambio en borrador. El portafolio suma "Metros de más sin cobrar". Decisiones de Leo: el exceso se paga al maestro (la MDO real ya no se topa en los m² del área), tolerancia 5%, mismo precio por m², lo anterior al 20-nov se da por perdido, aplican órdenes de cambio el owner y el rol nuevo 'ordenes_cambio'. Cada área guarda su m² cotizado (m2Cotizado, se congela al primer guardado) y se registra en auditoría cada cambio de m²; subir los m² de un área con avances pide confirmación y recomienda la orden de cambio. Al cargar un avance (normal o en lote) avisa si ya hay uno igual el mismo día (lib/helpers/excesoM2.js). El exceso se mide en m² físicos (la tarea que más lleva) para que la orden de cambio, al aplicarse, lo deje en cero; la venta suma las órdenes de cambio aplicadas después del presupuesto. Metros DE MENOS: en áreas terminadas (obra finalizada o área marcada Completada) lo ejecutado por debajo de lo contratado (más de 5%) se resta de la venta y se puede crear una orden de cambio de rebaja (m² negativos, tipo 'disminucion'). Las salidas de almacén de Odoo se buscan con la cotización original y sus sub-cotizaciones (ampliaciones del mismo proyecto con la misma analítica) en Rentabilidad, portafolio y Materiales (lib/helpers/refsObra.js).
// v8.76.0: [Almacén / Rutas] «Pedir al almacén» desde la pestaña Materiales (solo oficina): la cantidad sale del presupuesto aprobado o del sistema, menos lo que ya salió en Odoo y lo ya pedido. Cada pedido tiene número REQ-xxxx (ponerlo en el «Documento origen» de la salida en Odoo) y se ve su salida AL/OUT. «Por montar» en Rutas es una lista clara con REQ, AL/OUT, obra completa e ítems. Materiales muestra lo que salió según Odoo. El buscador de paradas se abre grande y en pantallas medianas el mapa de Rutas va arriba a lo ancho.
// v8.75.3: [Vehículos] La ficha del vehículo es más ancha y la sección de visitas cabe bien: top obras en tarjetas (obra arriba, cliente abajo) y la tabla con columnas fijas Fecha / Obra / Cliente / Llegada / Salida / Horas, cortando el texto largo (se ve completo al pasar el mouse).
// v8.75.2: [Clientes] No más clientes duplicados: al crear una obra (o aprobar una solicitud o traer un cliente de Odoo) el cliente se busca en la base por ID de Odoo, RNC y nombre normalizado (sin SRL/SAS, puntos, comas ni acentos) antes de crear uno nuevo (lib/helpers/clienteMatch.js, db.buscarClienteExistente). Antes comparaba el nombre exacto contra una lista en memoria. Se fusionaron 25 grupos duplicados (31 copias archivadas; log en clientes_fusion_log).
// v8.75.1: [Rutas / GPS] El historial de Pressto viene en hora local de RD (no UTC): se corrigen 4 horas de desfase en el recorrido y en la detección de paradas visitadas.
// v8.75.0: [Rutas] Pantalla de despacho para armar rutas (carriles del día, mapa grande, buscador único de paradas, arrastrar para ordenar, editar chofer/vehículo/fecha, duplicar). Chofer: Waze y Google Maps por parada y toda la ruta, Finalizado con foto en entregas. GPS: el historial del camión marca solas las paradas visitadas y se dibuja el recorrido real. Endpoints de GPS ahora piden sesión.
// v8.74.26: [GPS / Clientes] Visitas DIARIAS de la flota a cada obra: nueva tabla vehiculo_gps_visitas (vehículo × día × obra con llegada, salida, horas en horario laboral y paradas), la llena ~/erp-agente/gps/actualizar_erp.py desde jul-2026. La pestaña Visitas de la ficha del cliente muestra cada día con vehículo, hora de llegada y salida en vez del total mensual. db.listarGpsVisitas(). La ficha de cada vehículo tiene la sección «Visitas a obras (GPS)»: por mes, días, obras y horas, top 5 obras y el detalle día por día (obra, cliente, llegada, salida, horas).
// v8.74.25: [Clientes] Ficha 360 del cliente: encabezado (tipo, RNC copiable, teléfono, correo, dirección, cliente desde, alertas de obras activas y reclamaciones abiertas), 8 KPIs (obras, cotizado y facturado en Odoo, por cobrar y vencido, garantías vigentes, reclamaciones, visitas, última actividad) y pestañas: Obras (clic abre la obra), Cotizaciones Odoo, Facturas Odoo (NCF, pendiente, vencidas en rojo), Garantías, Reclamaciones y Visitas (GPS de la flota por mes + viajes de logística, con vehículo). A la derecha contactos (llamar, WhatsApp, correo) y ubicaciones (lista o mapa). Nueva API /api/odoo/cliente-historial (busca el partner por RNC o nombre; solo lectura).
// v8.74.24: [Clientes] En la ficha del cliente, Ubicaciones tiene botón Lista / Mapa: todas sus localidades en un mapa (GPS propio o, si no tiene, el de su proyecto), verde con proyectos y rojo sin proyectos; clic en el punto abre la ubicación. Debajo, las que no tienen GPS con link para asignárselo.
// v8.74.23: [Clientes / Ubicaciones] Las listas son tablas tipo base de datos, ordenables por columna y con encabezado fijo. Clientes: RNC, tipo, contacto principal, teléfono, correo, # contactos, # ubicaciones, proyectos (activos), valor de obras y último proyecto; buscador en la misma línea del título. Ubicaciones: localidad, cliente, ciudad/sector, dirección, contacto, GPS (✓ propio / proy. / ✗), levantamientos, proyectos, garantías, mantenimientos, reclamaciones y última actividad.
// v8.74.22: [Vehículos] La hoja Flota GPS muestra el combustible de cada vehículo (facturas de TotalEnergies en Odoo por tarjeta): gastado, galones, tanqueos, km por galón y costo por km, con el detalle de cada tanqueo. Alertas nuevas: vehículo que tanquea sin recorrido en el GPS y rendimiento muy bajo. Histórico de julio a noviembre cargado y actualización diaria automática.
// v8.74.21: [Sistemas] Configuración › Sistemas muestra pestañas por categoría como las hojas de «Costos por Sistema» (Lonas Granuladas, Lonas Lisas, Mantenimientos, Siliconas, Acrílicos, Cementicios, Poliuretanos Líquidos, Espuma, Pisos, Pulidos y Acabados, Juntas, Limpiezas y Preparaciones) con su conteo, más «Todas» y «Sin categoría». La pestaña se recuerda en el dispositivo y un sistema nuevo nace en la categoría abierta. Buscador arriba: busca por nombre del sistema, sus materiales y keywords, sin importar acentos, en todas las categorías.
// v8.74.20: [Rentabilidad] Lucas #1015 Bleed Blocker, Lucas #9500 y Silicona Lucas Justo salen de almacén al costo de la última liquidación (5,918.07 / 6,028.71 / 6,915.13) desde el 1-jul-2026 en todas las obras: Odoo los sigue sacando al costo de factura sin importación (5,612 / 6,048.98 / 6,557.50). Se apaga solo por salida cuando Odoo ya la valora a ±3% de la liquidación (hoy el 9500 ya cuadra y sigue con el costo de Odoo).
// v8.74.19: [Mano de obra] En «Costo por día del personal asignado» cada persona muestra los días trabajados en la obra, el total (días × costo/día), lo pagado en cortes pagados (y lo que está en un corte cerrado sin pagar) y el pendiente. Al pagar un corte se refleja ahí mismo.
// v8.74.18: [Rentabilidad] Las escobas también van a Material Gastable.
// v8.74.17: [Rentabilidad] Los palos de escoba también van a Material Gastable.
// v8.74.16: [Rentabilidad] Si una salida de almacén quedó valorada en Odoo muy fuera de lo normal (menos de la mitad o más del doble del costo de las cargas del producto), se usa el costo de la liquidación de la carga vigente a esa fecha. Caso: Bituguard 3KG valorado a RD$14.70 porque la OC P01445 de Bitunil se digitó en pesos con precios en dólares; ahora sale a RD$835.25 / RD$890.60.
// v8.74.15: [Rentabilidad] (1) Costo REAL de Odoo: lo que sale del almacén vale su costo de inventario (FIFO con importación); los productos a costo estándar o sin costo (ej. Cementicios) toman la última OC en pesos antes de la salida, sin ITBIS. La proyección usa la cantidad presupuestada al costo real. (2) Fila «Material Gastable» en gastos de obra: brochas, motas, porta rolos, guantes, lentes, cuchillas y aparatos, con cantidad y costo de cada artículo. (3) Las salidas de Odoo casan mejor con el material del presupuesto (4 kg = 4KG, lisa = liso, lona 4 mm = 5 KG) y cuentan las palabras clave agregadas después. (4) Se restan las devoluciones al almacén y el portafolio usa los mismos costos que la ficha.
// v8.74.14: [Rentabilidad] Debajo del nombre de cada obra salen el cliente con el número de cotización y, en otra línea, el nombre de la locación del cliente (o «Sin locación» si no tiene una asignada).
// v8.74.13: [Pantalla] Pantalla blanca: botón «Pantalla blanca / Pantalla oscura» al pie del menú, se recuerda por dispositivo. Los PDFs, cartas y firmas se siguen viendo en papel blanco; las páginas públicas (solicitud, programas, calificar) no cambian.
// v8.74.12: [Navegación] Refrescar o reabrir la app ya no manda al inicio: la pantalla, la obra y la pestaña quedan en la dirección (?v=…&p=…&t=…) y en el dispositivo por 2 horas. El botón «atrás» del navegador vuelve a la pantalla anterior y el link de una obra se puede compartir. Al restaurar se chequean los permisos del usuario; un formulario de reporte a medias no se reabre (vuelve a la obra).
// v8.74.11: [Rentabilidad] La proyección de materiales ya no se extrapola por el avance (despachado ÷ avance). El material se despacha por adelantado y eso proyectaba sobrecostos falsos (ej. lona completa despachada al 52% de avance proyectaba el doble). Ahora proyecta el mayor entre presupuesto y despachado, y marca aparte cuando lo despachado pasa del presupuesto.
// v8.74.9: [Levantamientos] Nuevo botón "Avisar visita" en Acciones rápidas: le avisa al cliente quién hará el levantamiento (nombre, cédula, teléfono y fecha de la cita) por WhatsApp, por correo con la carta en PDF, o bajando la carta. Reusa la carta de acceso de Obras con el texto adaptado.
// v8.74.8: [Levantamientos] La cita guardada sin fecha (solo "tarde", "mañana"…) salía como "Sin agendar". Ahora se ve con su horario y "Sin fecha" en rojo, y el editor ya no deja guardarla sin fecha (salvo "cualquier día").
// v8.74.7: [Reclamaciones] Arregla el buscador de cliente de "Nueva reclamación", que daba error al escribir (se había perdido una línea en v8.74.5).
// v8.74.6: [Reclamaciones] Se asigna un supervisor desde la ficha (y se filtra por supervisor en el kanban); al supervisor le aparecen sus reclamaciones por visitar en Inicio, con la fecha de visita, igual que las citas de levantamiento.
// v8.74.5: [Reclamaciones] El cliente que se crea desde una cotización de Odoo se puede renombrar antes de crearlo; "Clasificar ahora" busca por número de cotización y, si está a otro nombre, deja pasar la reclamación a ese cliente o mantener el suyo.
// v8.74.4: [Reclamaciones] La garantía de Ever Silic HS sobre lona se registra con el sistema genérico "Silicona Sobre Lona Asfaltica".
// v8.74.3: [Reclamaciones] Nueva reclamación exige la locación (elegir o crear ahí mismo) y, si la obra es de antes del ERP (cotización de Odoo), registrar su garantía; el sistema y los m² se leen de la cotización.
// v8.74.2: [Reclamaciones] Agregar contacto del cliente desde la misma Nueva reclamación; la cotización de Odoo elegida por número se ve marcada.
// v8.74.1: [Reclamaciones] Nueva reclamación se abre por número de cotización: "5338" encuentra ST-C5338 (obra del ERP o cotización vieja de Odoo) y trae cliente + trabajo de una vez.
// v8.74.0: [Producción] Sección plegable "Resumen mensual" del año: Aprobado (cotizaciones
//     confirmadas en Odoo, ST/PG/#), Facturado (facturas de venta publicadas menos notas de
//     crédito, ST/PG) y Ejecutado (producción del ERP, ST/PG) por mes, sin ITBIS, con
//     "ejecutado sin facturar" y fila de totales. Endpoint de solo lectura
//     /api/odoo/resumen-mensual; lógica pura en lib/helpers/resumenMensual.js.
// v8.73.1: [Producción] Pestaña "Por cliente" en el desglose (nombres de cliente normalizados).
// v8.73.0: [Producción] Al tocar un día/semana/quincena/mes, desglose con pestañas por obra
//     (expandible a sus reportes), supervisor, maestro (días y RD$/día), sistema y empresa
//     (ST-/PG-). Tarjetas con variación vs periodo anterior equivalente, promedio por día hábil
//     y proyección al cierre del mes; alerta de obras en ejecución sin producción hace 3+ días.
//     Lógica pura en lib/helpers/produccionDesglose.js; la fórmula de RD$ no cambia.
// v8.72.5: [Programas] OC con el nombre del sitio pegado al código (FIGECA-DO-01-DN-00039-01):
//     se extrae solo el código antes de comparar.
// v8.72.4: [Programas] OC con código de sitio cortado a menos de 11 caracteres (La Fuente,
//     DO-03-SG-0099): se acepta si además el nombre del sitio coincide.
// v8.72.3: [Garantías] La carta original usaba la duración por defecto del tipo (5 años) e
//     ignoraba lo elegido. Ahora se escribe los años al emitir; default = sistema, Towers and
//     Sites 10 años (mismo contrato), si no el tipo.
// v8.72.2: [Programas] La OC del cliente se rechazaba por dos cosas que no eran errores (ticket Miguel):
//     (a) una OC con techo + pintura del mismo sitio no cuadraba con la cotización del techo sola.
//         Ahora validarOC cuadra el subtotal contra cualquier combinación de las cotizaciones del
//         sitio (db.cotizacionesDelSitio busca la obra de pintura por código o nombre) o contra una
//         partida de la OC (la IA ahora lee las partidas). Tolerancia 2%. Una OC MENOR que la
//         cotización de la sucursal se rechaza diciendo qué se esperaba y qué se leyó; una mayor
//         que no cuadra queda en aviso (OC con adicionales, p. ej. El Almirante).
//     (b) el SAP del cliente corta los nombres largos y el código del sitio llegaba truncado.
//         codigoCoincide acepta prefijo con ≥11 caracteres normalizados; también lo busca dentro
//         del nombre del sitio. Un código de otra antena se sigue rechazando.
//   [Garantías/Entrega] ST-C5759: la carta y el informe final contaban el lavado a presión como
//     otra superficie. esSistemaAuxiliar (lavado/limpieza/preparación) sale de la suma del informe y
//     la carta usa m2SistemaGarantizado: solo las áreas del sistema garantizado (249.6 m²). La lista
//     de garantías recalcula desde la obra (la fila guardada sigue en 499.2: no se tocó la base).
// v8.72.1: [Levantamientos] Las fotos salían estiradas en el PDF del informe.
//     html2canvas 1.4.1 —con el que se rasteriza el informe— NO implementa object-fit:
//     no hay una sola mención en su código, y dibuja cada imagen con
//     drawImage(img, 0,0, anchoReal,altoReal, x,y, anchoCaja,altoCaja), o sea la imagen
//     entera deformada hasta llenar la caja, sin recortar nada.
//     En la galería la celda mide ~249 × 110 px y una foto de iPhone es 4:3: medido con un
//     círculo de prueba, salía 274 × 162 px cuando debía ser 274 × 220 — aplastada al 59%
//     de su altura. La portada (375 × 300) se salvaba de casualidad porque su proporción
//     casi coincide con 4:3, y las panorámicas nunca estuvieron mal porque usan height:auto.
//     Las miniaturas pasan de <img object-fit:cover> a <div background-image> con
//     background-size:cover, que html2canvas sí implementa (constantes COVER/CONTAIN
//     propias): ahora recorta en vez de deformar. Verificado con html2canvas real: el
//     mismo círculo sale 274 × 220. inlineImagenes() también lee las URL de url('…') para
//     que las fotos sigan convirtiéndose a data URI y el canvas no quede tainted por CORS.
// v8.72.0: [Entrega de obra] La carta de garantía salía con el sistema equivocado.
//     El botón de la v8.71.0 le pasaba a tipoSugeridoParaSistema() el NOMBRE del sistema,
//     pero esa función recibe el OBJETO: lee sistema.data.nombre, sistema.nombre y su id.
//     Con un string ningún campo resolvía, el nombre quedaba vacío y devolvía siempre su
//     default, 'imper_liquida'. La primera carta emitida con ese botón habría dicho
//     "impermeabilización líquida, estanqueidad, 60 meses" para cualquier sistema: silicona
//     sobre lona (anulando el texto propio de la v8.68.0), piso epóxico, estucado — o un
//     lavado de techo, garantizando cinco años de estanqueidad por lavar.
//     Ninguna carta salió mal: las 7 garantías del 21-oct se crearon por el flujo anterior
//     y tienen su tipo correcto. El error esperaba al primer uso del botón.
//     Una línea en ModalEntregaGarantia.jsx + tests/garantia-tipo-sistema.test.mjs, que
//     cubre los sistemas reales del catálogo (silicona sobre lona por id y por nombre,
//     lavado, epóxico, cementicio, membrana, acrílico) y deja documentada la regresión.
// v8.71.0: [Entrega de obra] Carta de garantía desde la obra, en borrador o en original.
//     Antes la garantía solo nacía cuando la obra tocaba 'finalizado_recibido_conforme',
//     así que para sacar una carta había que forzar el estado y devolverlo: el 21-oct
//     Miguel hizo eso con 3 obras en 20 minutos y las 3 garantías quedaron arrancando ese
//     día, aunque las obras terminaron 10, 12 y 14 días antes.
//     Ahora, botón "Carta de garantía" en la obra terminada (junto a Reporte final):
//     · BORRADOR — se saca cuando sea, con marca de agua, sin crear la garantía ni tocar
//       el estado. Dice que la vigencia arranca el día de la entrega.
//     · ORIGINAL — se habilita cuando Odoo dice que la factura está saldada, y crea la
//       garantía con fecha de inicio = FECHA DE ENTREGA, no la del pago ni la del clic.
//     El saldo se consulta a Odoo porque el ERP no lo tiene: 0 de 188 obras llegan al
//     estado 'cobrado' y ninguna tiene fecha_cobro. Nuevo lib/helpers/entregaObra.js
//     (fechaEntregaObra, estadoPagoObra, cartaQueToca) + app/api/obra/estado-entrega.
//     crearGarantiaDesdeProyecto acepta fechaInicio. Hoy saldrían 20 cartas originales.
// v8.70.0: [Programas · Sites] Las locaciones se quedaban en "Coordinado para levantar"
//     aunque el levantamiento ya estuviera hecho y cotizado. Dos fallas encadenadas:
//     (1) amarrarLocaciones() copiaba la fecha de la visita y la referencia de cotización
//     SOLO al amarrar el levantamiento por primera vez (todo dentro de `if
//     (!loc.levantamientoId)`), y la visita ocurre después del amarre; ahora se relee el
//     levantamiento ya amarrado y se copia lo que falte en cada sincronización.
//     (2) listarLocacionesPrograma() buscaba el levantamiento en `proyectos`, pero los
//     levantamientos viven en el esquema `surveys`: el contexto quedaba vacío y la etapa
//     nunca subía. Ahora se leen de surveys.projects (realizado_at → fechaMedicion).
//     Efecto: 6 locaciones del programa Sites 2026 que llevaban 14 días marcadas como
//     "falta la visita" pasan a "Cotizado · falta que el cliente apruebe", que es donde
//     se les da seguimiento (ST-C5922/5923/5924/5930/5931/5932).
// v8.69.0: [Ticket de Miguel · ST-C5759] La carta de garantía y el reporte final de obra
//     duplicaban el metraje. Causa: cuando un mismo techo lleva dos sistemas con precios
//     distintos (silicona sobre lona a RD$1,300 + lavado a RD$50), la superficie se carga
//     como DOS áreas para poder cotizar y pagar cada trabajo — y los documentos sumaban
//     las dos. La ST-C5759 decía 499.2 m² sobre un techo de 249.6. Afecta 34 obras
//     activas; el Hotel Boutique Dalan decía 8,899.61 m² sobre 5,523.46 reales.
//     Nuevo helper `superficieRealObra(areas)` en lib/helpers/calculos.js: cuenta una
//     sola vez las áreas que son la misma superficie (mismo nombre y mismos m²); dos
//     áreas con nombres distintos siguen sumando. Es la medida de superficie FÍSICA,
//     para documentos al cliente — NO para cotizar ni pagar, donde cada área vale aparte.
//     Lo usan crearGarantiaDesdeProyecto (lib/db.js) y ModalReporteFinalPDF. La carta
//     además recalcula desde las áreas de la obra en vez de leer el m² guardado, así las
//     14 garantías emitidas antes del fix salen bien al regenerarse, sin reemitir nada.
// v8.68.0: [Tickets Gotera] Rutas (Erisdania): "Cancelar viaje" con motivo obligatorio
//     (paradas pendientes → canceladas, pedidos a 'lista', retiros a 'sin_planificar',
//     nada se borra), "✓ Hecha" por parada desde oficina (queda en la nota quién y que
//     fue desde oficina) y filtros Del día / Viejos sin cerrar / Cancelados; el chofer ya
//     no ve viajes cancelados. Lógica en lib/helpers/rutas.js (+ tests).
//     Garantías (Miguel): tipo "Silicona sobre lona asfáltica" con su cobertura y
//     condiciones; se sugiere solo para el sistema s_1776642312281. La carta toma la
//     cobertura/condición del catálogo si la fila no la trae.
//     Reclamaciones (Edwin): "Generar informe de visita" → PDF con membrete, hallazgo,
//     causa, trabajo, fotos con pie y firma; se puede guardar como informe entregado
//     (misma subida y misma función que el informe manual). lib/helpers/informeVisita.js.
// v8.67.0: [Compras] Vista nueva "Compras" (Logística): todos los renglones pedidos que
//     no están en almacén (solicitado → cotizado → esperando aprobación → comprado) con
//     KPIs por estado y el más viejo esperando, modo "Por estado" y "Por artículo"
//     (agrupa por nombre normalizado sumando cantidades), filtros obra/urgente/texto y
//     cambio de estado en línea. Lo de "comprar en ruta"/"maestro lo compra" va aparte.
//     Lógica en lib/helpers/compras.js (+ tests). Menú de Lily: "Almacén" + "Compras".
// v8.66.0: [Tickets Gotera 19-oct] Check-in ya no sale 4h adelantado (hora UTC sin Z) y
//     usa la fecha RD · "Personal en obra ahora" del Dashboard con jornadas abiertas
//     de hoy/ayer (fecha RD) · el primer GPS ya no fija la ubicación de la obra · aviso
//     en vez de esconder "Reportar avance" si la obra no está en ejecución ·
//     Reclamaciones: selector de ETAPA en el detalle (iPad/teléfono) con fecha de visita
//     en línea y resaltado del bloque Resolución si falta evidencia · columnas de
//     tabla de medidas como texto se normalizan · valor de la obra por precios de área
//     (y ya no exige valor de cotización si sale de las áreas) · carta de garantía con
//     "Dirigida a" editable y razón social sin dirección · alerta de compras a Yamel
//     (ALERTA_COMPRAS_TO) · Rutas: foco automático en el lugar de la parada.
// v8.65.1: [Rendimiento] Los reportes de avance se cargan en paralelo (antes página por
//     página en serie: ~0.7 s por cada 1,000 y el histórico crece) con orden estable
//     (fecha+id) para no duplicar ni saltar filas. Avatares comprimidos a ~20 KB en la base.
//     Se apaga el correo por cada avance reportado (llenaba el plan de Resend; el resumen
//     diario "Reportes de obra al día" sigue saliendo).
// v8.65.0: [Reclamaciones · ciclo completo] El ciclo tiene puertas y triage:
//     (1) TOMARLA (abierta→en proceso) exige FECHA DE VISITA (campo 📅 en el
//     detalle; aplica también al drag&drop del kanban). (2) CERRARLA exige
//     evidencia: ≥1 foto + qué se hizo + CAUSA RAÍZ (catálogo de 6 — la
//     estadística de calidad; migración 142). (3) TRIAGE: panel "Clasificar
//     ahora" en el detalle para amarrar obra ERP o cotización de Odoo después
//     de creada (actualizarReclamacion ahora acepta proyecto/referencia/
//     ubicación/garantía), y la Torre suma KPI + aviso "🧷 por clasificar"
//     (meta 24h, rojo al vencer) y "📅 en proceso sin visita". (4) CSAT
//     AUTOMÁTICO: al marcar resuelta se genera la encuesta sola y el link
//     queda en la bitácora. Bonus: fecha_resuelta manual ya no se pisa.
// v8.64.0: [Planificación] ¿Dónde está la gente? — solo obras con gente, por
//     equipo de supervisor, frecuentes primero (#328).
// v8.63.0: [Reclamaciones amarradas al trabajo] El form de nueva reclamación ahora
//     tiene el paso central "¿De cuál trabajo es?" (obligatorio): las OBRAS del
//     cliente en el ERP (con 📍 ubicación y 🛡 garantía a la vista — elegirla
//     auto-llena ubicación, garantía y RESPONSABLE = supervisor de la obra), el
//     botón "🔎 buscar cotizaciones viejas en Odoo" para obras de antes del ERP
//     (guarda la referencia), o "⚠ no identificado" explícito para triage en 24h.
//     Hallazgo: 16/16 reclamaciones de 90 días sin obra, 0/18 históricas con
//     responsable — el form nunca lo exigió; la gente llena lo que se le pide.
//     Endpoint nuevo /api/odoo/cotizaciones-cliente (solo lectura).
// v8.62.0: [Sincronización diaria obra ↔ cotización de Odoo]
//     • Cron 9:00 a.m. (13:00 UTC): compara cada obra abierta con su cotización. Aplica solo lo
//       seguro y lo deja en el historial: valor (si cambia ≤25%, nunca en US$), ITBIS, precio de
//       un área (≤50% o si no tenía), m² antes de arrancar la obra (sin bajar de lo reportado).
//     • A revisar (franja en la obra + correo diario): cambios grandes de valor/precio, m² de obras
//       ya arrancadas, m² por debajo de lo reportado, partidas medibles sin área, cotización
//       cancelada. "Revisado" lo quita y no vuelve a salir mientras Odoo no cambie ese dato.
//     • Obras excluidas: sync_odoo_excluido (Las Parras ST-C4888 y PG-C1104). Migración 141.
//     • Aviso "obras que valen RD$0": respeta la exclusión y no marca áreas con precio 0 a propósito
//       (incluidas en otra partida, p. ej. lavado dentro del precio de la silicona).
// v8.61.4: [Sistemas con historial y aviso de impacto]
//     • Guardar sistemas deja en el historial quién guardó y qué cambió (tareas agregadas/quitadas/
//       renombradas, pesos, precio). Antes no quedaba rastro (caso Polybrite 44, 5-oct).
//     • Al guardar un sistema: aviso con las obras abiertas cuyo avance cambia (ej. 100% → 50%).
//     • No se puede quitar una tarea que tiene reportes de avance, ni eliminar un sistema que usan
//       obras abiertas.
// v8.61.3: [Precio de cada área desde la cotización]
//     • Crear obra con IA (PDF): el precio por m² que la IA lee de cada partida se guarda en el área
//       aunque el sistema ya exista (antes se botaba y quedaba el precio del catálogo, a veces RD$0).
//     • Importar desde Odoo: cada área guarda su precio = subtotal de la sección ÷ m² (en RD$).
//     • Datos: 8 obras corregidas con los precios/valores de Odoo (Las Parras se dejaron a propósito).
// v8.61.2: [Obras que valen RD$0]
//     • Una sola regla de "valor" (sistema, tareas, áreas, m², precio de venta en las áreas, valor
//       de la cotización) para el candado de arranque y el correo diario (antes eran dos copias).
//     • Nuevo: no se puede planificar/arrancar una obra cuyas áreas no tienen precio de venta.
//     • Correo diario: sección "💸 Obras que valen RD$0" para planificadas, en ejecución y paradas.
// v8.61.1: [FIX urgente] La pestaña Jornada de la obra se caía ("Algo salió mal", React #310):
//     el cálculo de presentes recientes (v8.59.7) estaba después del return de "cargando".
// v8.61.0: [Reportes atrasados + avance de arranque]
//     • Reporte con más de 3 días de atraso: se pide el motivo y queda pendiente de aprobación
//       (Miguel/Erisdania, bandeja arriba de Nómina). Sin aprobar no cuenta en nómina ni producción.
//       Cada aprobación le llega por correo a Leo (CC Miguel). Rechazados no suman avance.
//     • Mes cerrado (después del día 5 del mes siguiente): el atraso aprobado cuenta en la
//       producción del mes de la aprobación (reportes.fecha_produccion).
//     • No se reporta con fecha anterior a la entrada de la obra al ERP: eso va como "avance de
//       arranque" (pestaña Avance, solo oficina): suma al % pero no a producción ni nómina.
//     • Todo lo aplica el trigger reportes_controla_atraso (migración 140), también por API.
// v8.60.0: [Producción en dinero — una sola fórmula, con ITBIS]
//     • lib/helpers/produccion.js: obra, dashboard Producción y bonos usan la MISMA fórmula
//       (tope de m² por área, escala al valor cotizado, retoques fuera, rollos→m²). Antes el
//       dashboard y bonos no topaban ni escalaban, y no contaban obras archivadas.
//     • ITBIS real por cotización (proyectos.itbis_factor desde Odoo: 141 al 18%, 27 exentas,
//       19 parciales). Producción se muestra CON ITBIS; sin ITBIS de referencia. Bonos: sin ITBIS.
//     • Ficha de la obra: Producido (con ITBIS) + hoy y mes.
// v8.59.9: rol "Nómina" — puede configurar forma de pago (por día / su maestro / precio ajustado)
//     y registrar el avance % del precio ajustado en las obras, sin ser admin.
// v8.59.8: [Precio ajustado]
//     • Nueva forma de pago por persona y obra: monto total acordado (precio ajustado). La oficina
//       registra el avance a mano en % (solo sube, máx. 100, queda quién y cuándo) en la Jornada de
//       la obra. Cada corte paga monto × (avance al cierre − avance antes del corte), aunque el
//       maestro no tenga jornadas en ese corte. Sin retención (por ahora).
//     • Tabla avances_ajustados + costos_dia_proyecto.monto_ajustado (migración 139).
//     • Semáforo: precio ajustado sin monto = bloqueante.
// v8.59.7: [Personal sin duplicados + forma de pago en la obra]
//     • Al invitar al app o crear una persona, el ERP busca fichas parecidas (nombre, cédula o
//       teléfono con un dígito distinto) y ofrece "Es esta" antes de crear otra (caso Gerbacio).
//     • En Jornada de la obra: aviso de quién cobra por día sin monto (cobraría RD$0). Admin lo
//       resuelve ahí (por día RD$ / lo paga su maestro); el supervisor en campo solo ve el aviso.
//       Ayudantes de obras por m² no se preguntan: su arreglo es con su maestro.
//     • Nuevo modo por persona 'maestro' (lo paga su maestro): RD$0 para la empresa, sin alerta.
// v8.59.7: [Levantamientos · la fecha de la visita se ve en la tarjeta] En el tablero, la tarjeta
//     solo mostraba el tiempo en la etapa (🕐 hoy, 5 h), así que para saber PARA CUÁNDO quedó una
//     visita agendada había que abrirla. Ahora la tarjeta trae un chip con la fecha de la cita y su
//     modalidad (hora fija, mañana, tarde, cualquier hora, restringida), con ✓ si está confirmada:
//     ámbar si es HOY, rojo si la fecha ya pasó y la visita sigue pendiente, azul si está por
//     venir, turquesa para las de "cualquier día" y gris cuando el levantamiento ya se realizó
//     (ahí la fecha es historia, no un atraso). Y al revés: la tarjeta que está en Agendado SIN
//     fecha muestra un chip punteado "sin fecha", que es justo lo que falta por coordinar.
//     El dato ya venía en la consulta (fecha_visita_programada); solo no se pintaba. Sin migración.
// v8.59.6: [Caja chica · el selector de Yamel tampoco ofrece obras cerradas]
//     • La asignación de obra en la tabla de aprobación y en la revisión rápida usaba otra lista
//       (solo escondía archivadas). Ahí se asignó PG-C1296 en vez de PG-C1269 (dígitos invertidos).
//     • Ese selector ahora muestra código + nombre de la obra, no solo el código.
//     • Reporte masivo: "Otro proyecto" ya no es un Nº escrito a mano que el admin adivina después;
//       se busca en la lista de obras abiertas (queda marcado obra_fuera_de_asignacion). El Nº a mano
//       solo queda para obras que no están en el ERP ("No aparece en la lista").
// v8.59.5: [Caja chica · no más gastos a obras cerradas]
//     • El selector de obra (reportar gasto, masivos, admin, carga masiva) ya no muestra obras
//       facturadas ni recibidas conforme (lib/helpers/obraGastos.js). Antes solo escondía las
//       archivadas y el "último uso" mantenía arriba obras cerradas (caso Cristian / PG-C1296).
//     • En la pantalla de aprobación, un gasto pendiente a obra cerrada sale con "🔒 OBRA CERRADA".
//     • Trigger en la base (migración 138): un gasto con fecha > cierre + 7 días no entra a una obra
//       facturada / recibida conforme, ni por la app ni por API. Solo al crear o al cambiar
//       obra/fecha; los gastos viejos no se tocan.
// v8.59.4: [Correo de obras sin reporte — se evalúa el estado del día, no el de las 10:30] (Gotera:
//     Erisdania 18-sep, Miguel 23-sep) El correo diario tomaba las obras que estaban en ejecución EN
//     EL MOMENTO DE ENVIARSE y les exigía el reporte del día anterior: una obra marcada en ejecución
//     esta mañana salía como "no reportó ayer", cuando ayer todavía no había arrancado. La salida
//     racional era esperar a que pasara el correo para marcarla, y eso es lo que estaba pasando: el
//     63% de los cambios a en_ejecucion de los últimos 6 meses ocurren a las 10:30 o después, 37 de
//     ellos en la hora siguiente al envío. Ahora el cron usa historial_estados (fallback
//     fecha_inicio) para saber desde cuándo cada obra está en ejecución, y separa tres grupos:
//     TRABAJARON Y NO REPORTARON (jornada sin reporte: la falta real, la que cuenta el asunto),
//     SIN JORNADA NI REPORTE (¿se trabajó o está parada?) y ARRANCARON DESPUÉS del día evaluado
//     (informativo, sin regaño, con la hora en que se marcaron). Marcar una obra temprano deja de
//     costar algo. Conserva la sección de nómina de v8.57.0. Sin migración.
// v8.59.3: [Programas · OC firmada y sellada + aprobación del personal]
//     • Miguel sube la OC del cliente SIN firmar en la ficha de la sucursal; la IA la lee y valida
//       (es OC, número no repetido, a nombre de Super Techos, código del sitio correcto, monto vs
//       cotización). Si pasa, el ERP estampa su firma y el sello ST en "RECIBO PEDIDO · PROVEEDOR",
//       guarda original + firmada y la envía al cliente (programas.correos_oc, CC Miguel y Leo).
//       Cada usuario registra su firma una vez (personal.firma_path).
//     • Aprobación del personal: el cliente la sube desde el portal; marca personal_aprobado_at.
//       Sale en "Lo que necesitamos de ustedes" y como alerta en el tablero del ERP.
// v8.59.2: [Programas · coordinación, "desde cuándo" y documentos]
//     • "Esperando autorización" pasa a "Pendiente coordinar levantamiento" y "Por levantar" a
//       "Coordinado para levantar", con el DÍA y la HORA de la visita acordados con el propietario
//       (columnas fecha_visita / hora_visita). El cliente los marca desde el portal y nosotros desde
//       la ficha; si Erisdania ya le puso cita al levantamiento, el amarre la trae sola, y al
//       agendar desde el programa el levantamiento nace con esa cita.
//     • Desde cuándo está cada sucursal en su etapa (y cuántos días): sale de datos reales —
//       coordinación, visita, cotización (nueva columna cotizado_at), aprobación e historial de
//       estados de la obra. Se ve en la tarjeta, en la lista del portal y en las dos fichas.
//     • Documentos por sucursal (tabla programa_documentos, bucket privado proyecto-archivos,
//       carpeta programas/): orden de compra, cotización, autorización del propietario, informe,
//       garantía u otro. El cliente los sube desde el portal (PDF, imágenes, Excel o Word, 15 MB;
//       aviso por correo a operaciones) y nosotros desde la ficha del ERP, con el ojo para
//       mostrarlos u ocultarlos al cliente. Enlaces firmados de 1 hora.
//     • Ficha de la sucursal en el ERP (components/programas/FichaLocacion.jsx): se abre tocando
//       la tarjeta o el pin del mapa.
// v8.59.1: [Programas · ficha del sitio en el portal] Al tocar una locación (en la lista o en el
//     mapa) el cliente abre su ficha: estado con los 8 pasos y sus fechas, datos (dirección,
//     autorización, cotización, inicio de obra, su supervisor, enlace a Google Maps), las acciones,
//     y si ya se levantó: fecha de la visita, sistema recomendado, días estimados, áreas con m² y
//     total, y la galería de fotos con visor (anterior / siguiente). Las fotos están en un bucket
//     PRIVADO: se entregan con URL firmada que vence en 1 hora. No salen las notas internas del
//     levantamiento (riesgos, venta cruzada, notas del levantador) — probado. Nueva ruta
//     /api/programa/[codigo]/locacion/[id]; autenticación del portal compartida en
//     lib/server/portalAuth.js.
// v8.59.0: [Programas · Fase 2 — portal del cliente] Página pública /programa/[código] con clave
//     del programa (se guarda solo su hash, comparación en tiempo constante, 8 intentos por IP cada
//     15 min). El cliente ve primero lo que depende de él (cotizaciones por aprobar, sitios sin
//     autorización del propietario, sitios sin supervisor), después el avance: % entregado, barra
//     por etapa, mapa y lista con línea de tiempo por locación. Desde ahí: marca la luz verde,
//     asigna su supervisor (nombre + teléfono o correo), aprueba o pide cambios a la cotización y
//     deja comentarios. Cada acción queda a nombre de quien entró y le llega por correo a Miguel y
//     Erisdania (CC Leo). La API lee con service_role y solo expone campos de cara al cliente: nada
//     de costos, notas internas ni nómina (probado). El portal también corre el amarre automático.
//     lib/server/portalPrograma.js (13 pruebas) + app/api/programa/[codigo] + app/programa/[codigo].
//     + Etapas más claras: 8 etapas agrupadas en 5 fases (autorización, levantamiento, cotización,
//     ejecución, cierre), cada una con su icono y un color propio sin dos tonos parecidos, nombres
//     que dicen qué falta ("Levantado · por cotizar", "Aprobado · por programar") y a quién le toca.
//     + Confirmación al dar luz verde y "deshacer luz verde" en el tablero.
// v8.58.0: [Programas · campañas multi-sitio] Nuevo módulo para un cliente con muchas locaciones
//     (Towers and Sites: 60 antenas antes de fin de año). Cada locación se amarra a su
//     levantamiento y su obra (ambos viven en `proyectos`) y su ETAPA se deriva, nunca se guarda:
//     sin luz verde → por levantar → levantado → cotizado → por programar → en ejecución →
//     terminado → entregado. Tres vistas: tablero por etapa (con botón de luz verde), mapa con un
//     pin por locación del color de su etapa (Leaflet + OSM), y planificador por zona que agrupa
//     a 8 km lo que está listo para salir, para no cruzar la ciudad por una sola antena. Arriba:
//     cuántas faltan, cuántas esperan al cliente, cuántas nos tocan y cuántas hay que entregar por
//     semana para llegar a la meta. Migración 137 (programas + programa_locaciones) y carga de las
//     60 locaciones del acuerdo, 14 ya enlazadas a su obra. lib/helpers/programaSites.js (17
//     pruebas). Fase 2 pendiente: portal del cliente con enlace y clave.
//     + AMARRE AUTOMÁTICO: al abrir el programa, cada locación busca su levantamiento (esquema
//     surveys) y su obra (proyectos) — por código UT, luego por nombre (con tope de 15 km para no
//     cruzar "Manoguayabo, San Juan" con el de Santo Domingo), luego a menos de 300 m — y la obra
//     por la referencia de Odoo del levantamiento (ST5758 = ST-C5758). Nunca pisa un amarre hecho.
//     Botón "Agendar levantamiento" en la tarjeta: crea el levantamiento ya amarrado, con nombre,
//     código UT, dirección, coordenadas y contacto. Estados reales de obra:
//     finalizado_recibido_conforme y facturado = entregado; finalizado_no_entregado = terminado;
//     parado = por programar.
// v8.57.0: [Personal · carta para abrir cuenta de banco] Botón en los datos bancarios de la ficha:
//     Yamel elige el banco y la empresa, y descarga en PDF la certificación laboral con membrete
//     (nombre, documento, fecha de ingreso, puesto, pago quincenal y, opcional, el ingreso
//     promedio). Nace del plazo de oct-2026 para que cada quien cobre en su propia cuenta: 9
//     personas cobran hoy a través de un compañero. Aviso en la ficha cuando el titular de la
//     cuenta no es la persona. components/common/ModalCartaBanco.jsx.
// v8.57.0: [Nómina · archivo de pago del Banco Popular] El corte cerrado genera el .txt posicional
//     de 320 caracteres que se sube al portal del banco (pago a terceros), con el encabezado, un
//     renglón por persona y los totales. Formato deducido del archivo real del 2-oct-2026 (Prouco,
//     16 pagos, RD$544,222.50): las 23 pruebas lo reproducen carácter por carácter.
//     Quien no tenga los datos bancarios completos queda FUERA del archivo y se avisa por nombre
//     con lo que le falta. Migración 136: personal.banco_codigo (código de 12 posiciones del banco
//     destino) y personal.banco_titular_tipo_doc (el titular puede ser otra persona y tener
//     pasaporte). lib/helpers/archivoBancoPopular.js.
// v8.56.0: [Obras · no se planifica una obra a medias] Pasar a "planificado" (y a "en ejecución")
//     ahora exige la obra completa: maestro, supervisor, fecha de inicio, ubicación, contacto,
//     sistema, áreas con m², valor de la cotización y el precio de mano de obra que su modo de pago
//     necesita (incluido el costo/día del maestro en obras por día). "Aprobado" queda libre: entra
//     desde Odoo con lo que traiga. Antes planificado solo pedía supervisor-o-maestro y fecha
//     estimada: 18 de 20 obras aprobadas estaban sin maestro, supervisor ni fecha, y el hueco salía
//     el día de la nómina. El error dice exactamente qué falta.
//     lib/helpers/requisitosEjecucion.js (12 pruebas).
//     El auto-arranque por primer reporte/check-in no se rompe: la obra se queda en "aprobado"
//     hasta completarla (y el correo diario la lista como incompleta).
// v8.56.0: [Nómina · Semáforo "Listo para nómina"] Antes de cerrar un corte, el ERP ahora revisa y
//     muestra lo que impide calcular bien el pago: obras con avance y SIN jornadas (quien cobra por
//     día no cobraba), jornadas sin ningún reporte, obras sin precio de mano de obra, gente sin
//     costo/día en su obra, avances sin maestro a quién pagárselos, gente que trabajó y queda en
//     RD$0, y quién no tiene datos bancarios. Al cerrar con bloqueantes pide confirmación con la
//     lista. Nace del corte 17-30 sep 2026: 6 obras con reportes y 0 jornadas, y Cristian con 376 m²
//     reportados a quien el ERP daba RD$0 mientras en Odoo se le facturaban RD$60,100.
//     lib/helpers/chequeoNomina.js (puro, 13 pruebas) + components/nomina/PanelListoNomina.jsx.
// v8.55.2: [Personal · fix Gotera] "No me deja agregar personal" (Miguel, bloqueante): al crear una
//     persona, reemplazarPersonal hace un upsert masivo de todo el personal; la fila nueva no trae
//     inspecciones_habilitada ni activo (sí las existentes) y PostgREST las rellenaba con NULL →
//     violaba NOT NULL. Ahora el upsert usa defaultToNull:false (la columna ausente toma su DEFAULT).
// v8.55.0: [Rendimiento en campo · Fase A — carga perezosa de vistas] app/page.jsx cargaba las 52
//     vistas de golpe (72 imports estáticos): el celular bajaba 915 kB al abrir el ERP. Ahora 51
//     vistas/modales/tabs condicionales se cargan BAJO DEMANDA (helper cargarVista sobre
//     next/dynamic) y el cascarón (Sidebar, Toasts, aterrizajes, primitivas, y 7 componentes que
//     igual viajan en el bundle inicial por imports transitivos) queda estático. First Load de '/'
//     baja de 915 kB a ~560 kB (−39%). Resiliencia en campo: si un chunk no baja (señal caída o
//     versión nueva tras un deploy) se muestra "No se pudo cargar · Reintentar" en vez de tumbar la
//     app (antes no había error boundary); modales usan fallback overlay (CargandoModal) sin salto de
//     layout; nuevo app/error.jsx global con "Actualizar app". 2 imports muertos eliminados.
//     Clasificación con doble clasificador + juez y revisión adversaria (3 lentes + refutadores);
//     transformación por script determinista. Fase B (rutas reales → deep links) pendiente.
// v8.54.2: [Comunicación · C2 — Respuestas del cliente (WhatsApp entrante)] El webhook de WhatsApp
//     ahora, cuando el cliente responde y tiene una reclamación ABIERTA reciente (≤7 días), PEGA el
//     mensaje a esa reclamación en vez de crear una nueva (antes duplicaba con cada mensaje). Todo
//     mensaje entrante y el acuse automático saliente quedan en la BITÁCORA de comunicación del
//     ticket (canal whatsapp). Así el ida-y-vuelta con el cliente queda visible en el histórico.
//     Pendiente C2b: correo entrante (depende del agente IMAP local ~/correos-agente escribiendo a
//     Supabase). C4 se integra dentro de la Torre (CSAT ya está; falta última comunicación / sin responder).
// v8.54.1: [Comunicación · C3 — Retroalimentación del cliente (CSAT)] Cada reclamación y
//     levantamiento puede pedir una CALIFICACIÓN al cliente: se genera un link público
//     /calificar/<token> (página branded sin login, 1-5 estrellas + comentario) para compartir
//     por WhatsApp/correo. La respuesta se guarda, aparece en el ticket y en la BITÁCORA (entrante)
//     y alimenta el indicador CSAT dentro de la Torre de Control (no un tablero aparte). Migración
//     135: tabla retroalimentacion_cliente. API pública /api/calificar/[token] (service_role).
//     Componente SolicitarCalificacion en el detalle de reclamación y levantamiento.
// v8.54.0: [Comunicación con el cliente · C1 — Bitácora unificada] El chatter de cada
//     reclamación/levantamiento pasa a ser la BITÁCORA DE COMUNICACIÓN: además de notas internas
//     y eventos, se registra la comunicación con el cliente con CANAL (WhatsApp/Llamada/Correo/
//     Presencial) y DIRECCIÓN (enviado al cliente / recibido del cliente), visible en la línea de
//     tiempo con badges. Se registra SOLO al abrir WhatsApp (reclamaciones y levantamientos) y al
//     entregar el informe de solución. Migración 134: chatter_mensajes.canal/direccion. Helper
//     registrarComunicacion() en lib/chatter.js. Base para C2 (respuestas del cliente), C3 (CSAT)
//     y C4 (tablero de comunicación).
// v8.53.4: [Reclamaciones · contacto amarrado a contactos del cliente] La reclamación ahora
//     referencia a un CONTACTO del cliente (tabla contactos, la misma de los proyectos):
//     - EMPRESA → contacto OBLIGATORIO elegido de sus contactos, con WhatsApp o correo (selector
//       en Nueva reclamación + panel para asignar/cambiar en el detalle). Sin contacto no se crea.
//     - PERSONA → el cliente ES el contacto (su propio teléfono/correo); no se asigna contacto.
//     La Torre y el correo resuelven el contacto por contacto_id (con respaldo ubicación/cliente)
//     y marcan "sin contacto localizable" y "falta asignar contacto". Helper puro
//     lib/helpers/contactoCliente.js. Migración 133: reclamaciones.contacto_id.
// v8.53.3: [fix Torre · Reclamaciones sin nombre] La pestaña Reclamaciones y el correo mostraban
//     "Sin cliente" en casi todas: leían el campo cliente_nombre (casi siempre vacío) en vez de
//     resolver el nombre por cliente_id contra la tabla clientes. Ahora la Torre resuelve el
//     nombre por cliente_id (o el cliente del proyecto) y muestra la UBICACIÓN del cliente
//     (cliente_ubicaciones) a la que está amarrada la reclamación, en la vista y en el correo.
//     TorreControl pasa `data` (clientes/proyectos) a TorreReclamaciones; el cron resuelve
//     cliente + ubicación server-side. Además muestra la PERSONA DE CONTACTO del cliente
//     (WhatsApp/correo, de la ubicación o el cliente) y marca las reclamaciones SIN CONTACTO
//     localizable (ni WS ni correo) en la vista y el correo, para poder dar seguimiento.
// v8.53.2: [Torre de Control · Fase 3B-2 — Reclamaciones en el correo diario] El correo de las
//     7 AM ahora trae, además de Levantamientos, una sección de RECLAMACIONES: activas, vencidas/
//     en riesgo (tabla con severidad/estado/antigüedad vs SLA), RESUELTAS SIN INFORME entregado,
//     nuevas de ayer, informes entregados ayer y tiempo de ciclo del mes (creada → informe
//     entregado). Mismos destinatarios (Edwin, CC Miguel/Leo). Cierra la Fase 3.
// v8.53.1: [Torre de Control · Fase 3B-1 — Reclamaciones] Se replica la Torre para RECLAMACIONES
//     (de creada → el cliente recibe el informe de solución) y se agrega el HITO que faltaba:
//     "Informe de solución entregado al cliente" (fecha + PDF del informe), en el detalle de cada
//     reclamación (panel InformeSolucionReclamacion, sube el PDF al bucket documentos-fotos). SLA
//     POR SEVERIDAD (propuesto): alta 48h · media 5d · baja 10d, medido de la apertura a la entrega
//     del informe. Motor puro lib/helpers/slaReclamaciones.js. Nueva pestaña "Reclamaciones" en la
//     Torre de Control (TorreReclamaciones): activas/vencidas/en riesgo, sub-alerta "RESUELTAS SIN
//     INFORME entregado" (arreglo hecho pero el cliente no lo tiene) y tiempo de ciclo del mes.
//     Migración 132: reclamaciones.informe_entregado_at / informe_url / informe_nombre.
//     Pendiente Fase 3B-2: sección de reclamaciones en el correo diario 7 AM.
// v8.53.0: [Torre de Control · Fase 3A — cerrar el embudo con Odoo] La Torre ahora lee el
//     ESTADO REAL de la cotización en Odoo (draft|sent|sale) por referencia_odoo de los sites,
//     tanto en la vista viva (nueva ruta /api/torre-control/estado-odoo) como en el correo diario.
//     (1) FUGA detectada: levantamientos marcados "Cotización Realizada" pero cuya cotización
//     sigue en BORRADOR en Odoo (nunca enviada al cliente) → alerta en la vista y sección en el
//     correo; el embudo no cuenta como cerrado hasta 'sent'/'sale'. (2) TIEMPO DE CICLO del mes
//     (recepción del formulario → cotización enviada): mediana, promedio, % dentro de 72h y #
//     cotizadas, en la vista y el correo. Motor slaLevantamiento.js gana odooCotState/cotizadaSinEnviar/
//     enviadaOdoo + metricasCiclo(). El auto-cierre desde Odoo ya existía (sincronizarLevantamientosOdoo).
// v8.52.4: [Tickets Gotera 8-sep] (1) Reclamaciones (Edwin): "Bucket not found" al
//     subir fotos — el bucket `documentos-fotos` se usaba desde v8.39 pero nunca se
//     creó en prod (migración 20260910120000, ya aplicada). (2) Almacén (Erisdania):
//     nuevos estados de compra por renglón para lo que NO está en almacén pero no
//     pasa por Compras — 🚚 "se compra en la ruta" y 👷 "maestro lo compra" (caja
//     chica); ninguno dispara el correo a Compras.
// v8.52.3: [fix cron Torre] el correo diario ahora lee solicitudes_levantamiento con
//     SUPABASE_SERVICE_ROLE_KEY (esa tabla tiene RLS) — antes con la llave anon los
//     tickets nuevos y los totales del mes/año salían vacíos.
// v8.52.2: [Torre de Control · correo Fase 2 rediseñado] Correo diario más bonito
//     (encabezado de marca + tarjetas de resumen), tickets NUEVOS con toda su info
//     (tipo servicio/inmueble, área, urgencia, locación, teléfono), INFO DEL PROYECTO
//     junto al cliente en cada fila, y pie con TICKETS DEL MES y DEL AÑO. HTML extraído
//     a lib/helpers/torreControlEmail.js (compartido con la vista previa).
// v8.52.1: [Torre de Control · Fase 2] Correo diario 7:00 AM (cron torre-control-diario,
//     Resend) a Edwin (comercial), CC Miguel Martínez y Leonardo: ATASCADOS (🟡/🔴) con
//     etapa/antigüedad/responsable, cuello de botella, y nuevos/movidos/enviados de ayer.
//     Schedule en vercel.json (0 11 * * * = 7 AM RD). Reusa el motor slaLevantamiento.
// v8.52.0: [Torre de Control de Levantamientos · Fase 1] Vista nueva (menú COMERCIAL,
//     admin/supervisor) con el embudo del formulario → cotización: cada levantamiento
//     con su etapa, ANTIGÜEDAD en la etapa y SEMÁFORO SLA. Política: meta 72h de tiempo
//     controlable; 🔵 pausa cuando la fecha de visita la puso el cliente (visita_por_cliente);
//     sistema complejo → consulta técnica 24h (requiere_consulta_tecnica). Motor puro
//     lib/helpers/slaLevantamiento.js. Migración 131: surveys.stage_history (historial de
//     cambios de etapa, para medir tiempo por etapa) + campos del stop-the-clock/complejos;
//     setEtapaSurvey/finalizar/reabrir ahora registran cada transición. Pendiente Fase 2
//     (correo diario 7 AM a Edwin, CC Miguel/Leo) y Fase 3 (cerrar con cotización 'enviada' Odoo).
// v8.51.6: [Dashboard · KPI de actividad] Tarjeta nueva arriba del Dashboard:
//     "Levantamientos hechos" (survey_status completed/validated) y "Reclamaciones
//     atendidas" (estado ≠ abierta), con toggle Hoy / Semana / Mes. Derivado de datos
//     (db.metricasActividad, últimos 40 días) — sin reportes manuales.
// v8.51.5: [Vehículos · selector] Arriba de las fichas, un selector para elegir un
//     vehículo (abre su ficha y filtra la lista a ese) o "Todos (ver la lista)". El
//     clic en el card para abrir la ficha y el modal ancho ya estaban en 8.51.x.
// v8.51.4: [Rutas · Lugares] El alta de suplidores, sus locaciones y los lugares
//     frecuentes ahora aceptan links CORTOS de Google Maps (maps.app.goo.gl) — se
//     expanden con expandirYExtraer antes de fallar (igual que Proyectos y
//     Levantamientos). Antes daba "No entendí la ubicación" con el link corto.
// v8.51.3: [Bombas para el chofer + alcance de Flota] ⛽ Las bombas de la tarjeta
//     flotilla (TotalEnergies, ordenadas por cercanía, Waze directo) ahora las ve
//     el que MANEJA: botón en "Mi vehículo" (responsables) y en el inicio del
//     chofer. Se RETIRA el menú "Flota" del equipo de campo (decisión Leonardo:
//     cada quien ve SOLO su vehículo; la flota completa es de oficina —
//     módulo Vehículos de admin/almacén). + DOCUMENTOS del vehículo en "Mi
//     vehículo": el responsable abre la matrícula y el seguro desde su celular
//     (para cuando AMET/DIGESETT los pida).
// v8.51.2: [Guardrail nombre de proyecto] El campo "Proyecto" (nombre) se normaliza al
//     guardar/importar: quita el prefijo de código (ST/PG-Cxxxx -), colapsa espacios y,
//     si queda vacío o es solo un teléfono/número, cae al nombre del cliente. Choke point
//     en crearProyecto/actualizarProyecto (lib/db.js) → cubre form e import de Odoo.
//     Helper puro lib/helpers/proyectos.js. (Limpieza de 28 filas existentes ya aplicada en prod.)
// v8.51.0: [Protocolo de averías de vehículos] Caso disparador: un vehículo se
//     sobrecalentó sin proceso escrito. (1) 🚨 "Se dañó / avería" en Mi Vehículo:
//     flujo guiado que muestra PRIMERO el protocolo del síntoma (qué hacer / qué
//     NO — sobrecalentamiento, frenos, goma, no enciende, choque, eléctrico,
//     ruido) y captura gravedad, odómetro, fotos y GPS. Crítica ⇒ vehículo FUERA
//     DE SERVICIO automático (Rutas no lo ofrece) + correo a gerencia. (2) Ciclo
//     de taller trazable: cierre exige diagnóstico/causa raíz, costo, taller y
//     CHECKLIST de retorno a servicio; al cerrar la última crítica el vehículo se
//     reactiva. (3) Inspección mensual con CHECKLIST de niveles obligatorio
//     (coolant, aceite, frenos, correas, gomas, luces, fugas) — ítem en "malo"
//     abre el evento solo. (4) 🖨 Protocolo imprimible para la guantera.
//     (5) Vista FLOTA para TODO el equipo (solo lectura): estado en vivo de cada
//     vehículo (disponible / en taller / fuera de servicio), por qué y desde
//     cuándo — caso "¿está de mantenimiento el KIA?" por WhatsApp. Jonathan
//     registra mantenimiento con "está en el taller AHORA" y el vehículo queda
//     EN TALLER visible para todos. (6) SOLICITUD DE MANTENIMIENTO → CITA (caso
//     Wilfin/KIA): el responsable la pide desde "Mi vehículo" (correo a Erisdania
//     y Miguel), cae a Mis Pendientes → Vehículos, la oficina la programa con
//     "📅 Programar cita" (fecha + taller) y el responsable la ve en su celular.
//     Ciclo: solicitado → 🗓 cita → en taller → resuelto.
//     lib/protocolosAverias.js + migración 130.
// v8.50.6: [Tickets Gotera 7-sep] (1) El SUPERVISOR puede tener su propio modo de
//     pago en la obra (p.ej. POR DÍA) aunque haya varios maestros — entra a la
//     sección "Modo de pago por persona" del editor (antes solo brigadas; caso
//     Osman, ticket Miguel M.). También entran los maestros de brigadas v8.27.22
//     que nunca se incluyeron. Su fila ya no se oculta con el filtro "solo
//     maestros" de la nómina. (2) Nómina: EXCLUIR DEL PAGO cualquier reporte del
//     corte a mano (buscador por obra) con MOTIVO OBLIGATORIO y constancia
//     (migración 129) — para trabajo pagado por adelantado que el detector de
//     duplicados no ve (caso Escuela Despertar). El reporte excluido sigue
//     contando avance y producción.
// v8.50.2: [Tickets Gotera 4-sep] (1) Caja Chica: PROYECTO OBLIGATORIO al reportar
//     gastos (bloqueante Felvison) — modal simple, sin-factura masivo y masivo; sin
//     opción "genérico" (queda "Otro proyecto + Nº cotización"; el modal de admin
//     conserva el escape). (2) Rutas: cuenta como chofer el RESPONSABLE de un vehículo
//     activo aunque no tenga el rol (maestros que llevan materiales — Erisdania).
//     (3) Almacén: 🛒 SOLICITUD DE COMPRA interna sin obra (tipo 'compra', renglones
//     nacen "solicitado a compras", modo retiro, no ensucia Rutas) + FIX: la alerta
//     por correo a compras nunca disparaba (comparaba 'comprar' que no existe).
//     (4) Reclamaciones (Edwin): cambiar estado ahora SÍ mueve la tarjeta (sincroniza
//     odoo_stage) y el drag&drop del Kanban quedó funcional. (5) Reportes: modo
//     🔧 REPARACIÓN/RETOQUE (Miguel M.) — no suma avance, producción, rentabilidad ni
//     nómina (excluir_nomina + datos_ia.reparacion; simple y lote). (6) Garantías:
//     CARTA DE GARANTÍA en PDF con membrete (Miguel M.) — desde la ficha de la garantía
//     y desde Info del proyecto tras "Recibido conforme"; lee la garantía real creada
//     al cambiar de estado (duración, cobertura, condición, mantenimientos obligatorios).
// v8.49.0: [Personal / RR.HH.] Ficha de personal con MEDIDOR DE COMPLETITUD (% + qué
//     campos faltan) y filtros "Solo activos" / "Fichas incompletas" en la lista. El
//     editor de perfil (MiPerfil) ahora captura TODOS los datos RR.HH. que antes solo
//     salían en el onboarding: WhatsApp, fecha nacimiento, tipo de sangre, contacto de
//     emergencia, puesto/departamento y datos bancarios. Nuevo flag `activo` (migración
//     128: marca inactivo al ayudante puro sin PIN y sin jornada en 60 días → 29
//     inactivos). Menú reorganizado: nueva sección PERSONAL/RR.HH. (Personal, Equipo en
//     obra, Estadísticas, Nómina, Bonos, Carga); Clientes/Ubicaciones→Comercial;
//     Garantías→Operación; Configuración solo catálogos. Manual IA actualizado.
// v8.48.0: [Almacén · Alistos: despachos y retiros] El almacén ahora alista no solo
//     pedidos de OBRA sino DESPACHOS/VENTAS de material a un cliente. Botón "Nuevo
//     despacho" (almacén/admin) con MODO DE ENTREGA: 🚚 envío (cae a Rutas como hoy)
//     o 🙋 retiro (el cliente pasa a buscarlo → se firma en el almacén con nombre,
//     cédula, firma y foto opcional; NO va a Rutas). Se extiende `requisiciones`
//     (migración 127: proyecto_id nullable + tipo/modo_entrega/cliente_nombre/
//     referencia + campos de sign-off de retiro). El ERP NO escribe a Odoo: la salida
//     real de inventario se valida allá aparte (regla read-only). Manual IA actualizado.
// v8.47.0: [Rentabilidad · salidas de Odoo + fixes] (1) El REAL de materiales ahora
//     hala las SALIDAS DE ALMACÉN de Odoo (delivery orders done por referencia de
//     cotización, endpoint /api/odoo/salidas-almacen) matcheadas a los materiales del
//     sistema por keywords_odoo/nombre — en Dalan: 397 rollos despachados. (2) La
//     proyección de una línea sin gasto registrado ya NO cae a 0 (mantiene el ppto);
//     materiales con PISO en el presupuesto y subida por ritmo real. (3) MDO proyecta
//     su valor contractual. (4) Caja chica: fix clasificación (leía datosIa pero el
//     mapper entrega datosIA; + keywords gasoil/avitación) y los gastos de caja que
//     son un material del presupuesto (gas propano) van a esa línea — sin doble conteo.
//     Aviso de salidas Odoo sin matchear para mapear con keywords.
// v8.46.2: [Rentabilidad · semáforo 4 bandas] Escala de margen definida por Leonardo:
//     🔴 debajo de 30% · 🟠 30-35% · 🟢 35-45% · ⭐ +45% (con objetivo global 30%).
//     Las bandas se anclan al objetivo del sistema (rojo bajo objetivo, naranja +5,
//     verde +15, estrella de ahí en adelante). Aplica por partida, por obra y en el
//     portafolio (leyenda en el header).
// v8.46.1: [Rentabilidad · acceso y objetivo] (1) Todo lo de rentabilidad (tab de la
//     ficha + portafolio Finanzas) SOLO lo ven el owner y quien tenga el nuevo rol
//     'rentabilidad' (asignable en Personal; para Felvison y Miguel Martínez) — ya no
//     todo admin. (2) Margen objetivo POR SISTEMA: campo "Margen objetivo %" en la
//     ficha del sistema (vacío = usa el global de Configuración); el semáforo por
//     partida usa el del sistema y el de la obra/portafolio el promedio ponderado por
//     venta. (3) Portafolio: esconder obras (ojito por fila, chip "N ocultas",
//     preferencia por usuario en localStorage) en lo que ponen su presupuesto al día.
// v8.46.0: [Rentabilidad por obra] Presupuesto de costos POR PARTIDA por obra
//     (tabla presupuestos_obra, migración 126): se genera desde los costos por
//     sistema + los precios de MDO cuadrados con el maestro (precios_tareas_m2),
//     editable en borrador y CONGELADO con versionado al aprobar (solo 1 vigente).
//     Materiales sin costo quedan "por definir" (manual, en lo que Odoo se pone
//     a la par). La pestaña "Rentabilidad" reemplaza TabCosto en la ficha: ppto |
//     real | proyección por partida (venta neteada de ITBIS), MDO REAL desde
//     nómina (salda el TODO del TabCosto viejo), caja chica clasificada y compras
//     facturadas por cuenta analítica de Odoo como referencia (endpoint nuevo
//     /api/odoo/costos-analitica). + Portafolio "Rentabilidad" en FINANZAS (owner):
//     todas las obras con margen proyectado y semáforo vs margen_objetivo_pct.
// v8.45.2: [Ubicación desde el cliente] Las locaciones del cliente también se
//     ubican con CLIC EN EL MAPA (además del link de Maps/WhatsApp): mapa
//     interactivo dentro del modal de locación, y chip "📍 sin GPS — asignar"
//     en la lista de ubicaciones del cliente que abre el modal con el mapa.
// v8.45.1: [Ubicación desde el detalle] La ubicación también se asigna/corrige
//     DENTRO del levantamiento: botón "📍 Asignar / ✎ Corregir ubicación" en la
//     sección Ubicación, y el recuadro "Sin ubicación" y el aviso ámbar abren el
//     mismo modal (mapa o link de Google Maps → locación del cliente).
// v8.45.0: [Ubicación de levantamientos] Levantamiento SIN ubicación ⇒ chip
//     "📍 sin ubicación" en la tarjeta: se asigna con CLIC EN EL MAPA o pegando
//     el link de Google Maps. La ubicación NACE COMO LOCACIÓN DEL CLIENTE
//     (cliente_ubicaciones — Cliente 360) y queda amarrada al site
//     (ubicacion_id), lista para proyectos, garantías, mantenimientos y
//     reclamaciones. Sin migraciones (modelo de la 040).
// v8.44.1: [Fix] El rol ALMACÉN ve su módulo "Almacén" con nombre propio en el
//     menú (antes solo "Inicio") y chofer/almacén aterrizan en su inicio al
//     restaurar sesión.
// v8.44.0: [Vehículos completos] FICHA COMPLETA (clic en el nombre): toda la info
//     explícita con vencimientos en color, chofer y licencia, 🛡 GARANTÍA
//     (vence/km/casa — vigente ⇒ "mantenimiento en la casa" en ficha y tarjeta) y
//     GPS. "GPS en vivo" funciona con la UNIDAD amarrada (mapa propio, sin
//     iframe). Tab Flota GPS abre con el MAPA EN VIVO de toda la flota y los
//     marcadores son MINI-VEHÍCULOS a escala por tipo (también en Rutas y en el
//     mapa del chofer): 🟢 andando · 🟡 encendido detenido · 🔴 apagado.
//     Migración 125 (garantía).
// v8.43.1: [Legibilidad] Inputs bg-zinc-950 (se fundían con los modales), labels
//     más claros, date/time en color-scheme dark, modal de vehículo aireado.
// v8.43.0: [GPS en vivo] Conexión al API de Pressto (GPSWOX): camiones EN VIVO en
//     el mapa de Rutas, unidad GPS por vehículo (migración 124), "🛰 Tu camión"
//     en la ruta del chofer. lib/gps.js + /api/gps/posiciones (GPS_API_URL/KEY).
// v8.42.0: [Entrega con prueba] GPS OBLIGATORIO en toda parada (obras sin
//     ubicación no se montan; lugar libre exige link de Google Maps) — el chofer
//     ve claro a dónde va. Parada de RECOGIDA acepta DOCUMENTO adjunto (OC /
//     cotización / factura, imagen o PDF) que el chofer muestra al retirar
//     ("📄 Ver documento" en su celular). Y al ENTREGAR en la obra: PRUEBA DE
//     ENTREGA obligatoria — foto del material + FIRMA de quien recibe (pad táctil
//     en el celular del chofer) + nombre; queda visible en Rutas (📷/✍️/recibió X).
//     Migraciones 122 (doc parada) y 123 (prueba de entrega).
// v8.41.1: [Rutas más claras] Nuevo Viaje: se elige SOLO el vehículo de la flota
//     y el chofer responsable entra automático (link "cambiar" si hace falta);
//     tercer tipo "Viaje SUB-CONTRATADO". Nueva parada en flujo 1-2-3: ¿recoger,
//     entregar o RECOGER Y ENTREGAR? (el par crea las 2 paradas encadenadas, ej.
//     suplidor → obra) + buscador "¿dónde?" con SUGERENCIAS en vivo al escribir
//     (obras CON ubicación, suplidores con sus locaciones, puertos, almacenes;
//     texto libre también vale) + ¿qué lleva?.
// v8.41.0: [Suplidores + ruta en mapa + rutas por vehículo] SUPLIDORES como
//     entidad del ERP (espejo de Odoo: 🔗 vincular alinea nombre/RNC y guarda
//     odoo_partner_id) con UNA O VARIAS LOCACIONES; en la parada libre de Rutas
//     se elige el suplidor por nombre y, si tiene varias locaciones, cuál. El
//     CHOFER ve su RUTA DEL DÍA EN EL MAPA con pines numerados en orden y la
//     línea del recorrido (también en el mapa de Rutas para el viaje elegido).
//     Los viajes se amarran al VEHÍCULO REAL de la flota (select al crear) →
//     "🚚 Rutas del vehículo" (futuras y pasadas) en Vehículos y en Mi Vehículo.
//     + Usuario del chofer Miguel Ángel Ventura (Odoo) creado en prod.
//     NOTA: las locaciones de CLIENTE ya existían (cliente_ubicaciones v8.19.54,
//     amarradas a proyectos/levantamientos/garantías/mantenimientos/reclamaciones).
//     Migración 121 (suplidores, suplidor_locaciones, viajes.vehiculo_id).
// v8.40.0: [Diligencias + lugares] MATERIAL SOBRANTE: el maestro lo reporta desde
//     el tab Pedidos con FOTO (comprimida) y listado → queda como RETIRO "sin
//     planificar" en Rutas (recordatorio que no se pierde), se monta en un viaje
//     como recogida y se cierra solo cuando el chofer completa la parada. Rutas
//     además AVISA de los pedidos en preparación en almacén (🔔), tiene vista de
//     MAPA 🗺 (rojo sin asignar / naranja lista / azul en viaje / verde hecha) y
//     LUGARES FRECUENTES 📍 (suplidores, puertos, almacenes fiscales con coords
//     por link de Google Maps; Haina/Caucedo/Sans Soucí precargados) que
//     autollenan la parada libre. Migración 120.
// v8.39.0: [Compras en requisiciones] Renglón sin stock → estado de COMPRA por
//     item (🛒 solicitado a compras → 💲 cotizado → ⏳ esperando aprobación →
//     ✓ comprado) editable en Almacén y visible en la obra. El pedido puede nacer
//     como "🛒 Es una compra" con COTIZACIÓN adjunta (foto/PDF, storage), y con
//     un clic la IA la lee (Claude Vision) y crea la ORDEN DE COMPRA en BORRADOR
//     en Odoo (proveedor por RNC/nombre, productos purchase_ok por similitud, lo
//     no matcheado va a las notas de la OC; nunca se confirma sola). Lily (rol
//     facturas) gana "Almacén · Compras" en su menú. Migración 119.
// v8.38.0: [Desktop-first 3] ALMACÉN y RUTAS a DOS PANELES en lg+ — cola/viajes
//     compactos a la izquierda + detalle sticky a la derecha (checklist de despacho
//     y ruta con paradas siempre a la vista); auto-selección del primero; todo
//     táctil (iPad de Jonathan sin hover). Móvil idéntico. + FINANZAS densas:
//     Nómina (recibos 2-3 col, supervisores 2 col) y Caja Chica (bandeja 2 col,
//     por persona 2 col, por proyecto 2-3 col) — wrappers de presentación sobre
//     los mismos maps, sin tocar el motor de cálculo ni la aprobación.
// v8.37.1: [Vehículos] GPS en vivo (link Pressto embebido + refrescar + hora),
//     Chofer + LICENCIA de conducir con vencimiento (vive en la persona, se ve en
//     la ficha), y módulo de INSPECCIONES mensuales: captura guiada de 6 fotos
//     fijas (alante/lados/atrás/bonete/odómetro/interior), autorización remota
//     (solo Jhonathan) para que el chofer la haga desde el móvil, historial y
//     COMPARACIÓN POR AI de daños/limpieza/km. Migraciones 115-118.
// v8.37.0: [Tareas centro de trabajo] La vista deja de ser una lista plana:
//     (1) RAIL DE CONTEXTOS en desktop — Mis tareas / Superviso / Todas, cada
//     ESPACIO y cada OBRA con tareas, con contadores; el título y la lista siguen
//     al contexto elegido (3 paneles: contextos → lista → detalle). (2) Filtros
//     por responsable (todos) y por obra. (3) FECHAS modernas: modal con
//     calendario oscuro + HORA opcional + fecha PLANIFICADA (📌 cuándo piensas
//     hacerla) + atajos Hoy/Mañana/Próx. lunes — muere el prompt de texto.
//     (4) Detalle: responsable editable con select (avisa por correo), mover la
//     tarea de obra/espacio, e HISTÓRICO (quién la creó, a quién se asignó).
//     (5) Levantamientos: asignar es de Edwin (comercial) y SOLO se exige cuando
//     la visita está coordinada — sin cita no castiga el pendiente ni el KPI.
//     Migración 114 (hora_limite, fecha_planificada, historial).
// v8.36.0: [Desktop-first 2] DASHBOARD en grid de 12 columnas en lg+ (selector de
//     periodo junto a los 4 KPIs que controla; Importar Odoo junto a Tareas
//     pendientes a 2 col; alerta de atascados a 2 col) y DETALLE DE PROYECTO:
//     identidad a la izquierda + panel financiero Avance/Producido/Contrato a la
//     derecha, barra de tabs sticky arriba, Tab Info a 2 columnas (ubicación+mapa
//     junto a cliente/contactos/datos), CTA Reportar ya no cruza toda la pantalla.
//     TODO aditivo con clases lg: — móvil (campo) idéntico.
// v8.35.0: [Desktop-first 1] El ERP como plataforma de computadora (el campo no
//     cambia): (1) MENÚ admin reorganizado por ÁREAS del organigrama — Operación /
//     Comercial / Logística / Finanzas / Configuración / Seguridad (Vehículos pasa
//     a Logística; Levantamientos, Solicitudes y Citas a Comercial). (2) TAREAS
//     piloto de densidad: en pantalla grande la vista es de DOS PANELES — lista +
//     detalle sticky a la derecha (sin modal), fila seleccionada resaltada y
//     descripción visible en la fila; en celular igual que antes. (3) Vistas de
//     oficina liberan ancho en lg+ (Pendientes 2 columnas, Bonos/Almacén/Rutas a
//     6xl, Producción a 7xl, Solicitudes a 5xl).
// v8.34.0: [Tareas nivel Asana 4] ESPACIOS administrativos (proyectos internos):
//     proyectos NO-obra (cierre fiscal, implementación, traspasos) que agrupan
//     tareas con área, responsable, fecha meta y barra de progreso — SIN tocar
//     producción, bonos ni analíticas. Chips 📁 en Tareas, espacio en el modal de
//     crear (excluyente con la obra). + TAREAS RECURRENTES 🔁: obligaciones con
//     fecha fija (TSS, IR-17, 606/607, IT-1, nómina, cierres) que abren su tarea
//     SOLAS N días antes — mensual/quincenal/semanal, atajos del calendario
//     fiscal RD, se generan en el cron diario y al abrir Tareas (id determinístico
//     por ocurrencia = sin duplicados). Migración 113 (proyectos_internos,
//     tareas_recurrentes, tareas.proyecto_interno_id).
// v8.33.4: [Tareas nivel Asana 3] SUBTAREAS (checklist dentro de la tarea, con
//     progreso ☑ 2/5 en la fila) · LIKES 👍 (reconocer/agradecer una tarea) ·
//     PLANTILLAS de tareas por obra (lib/helpers/plantillasTareas.js): 🚀 Arranque
//     de obra, 🏁 Cierre y entrega, 💰 Seguimiento de cobro — se crean en lote
//     desde el tab Tareas del proyecto, asignadas al supervisor de la obra con
//     fechas escalonadas. Migración 112 (subtareas + likes jsonb).
// v8.33.3: [Tareas ↔ Proyectos] Tab "Tareas" en cada obra: las tareas amarradas
//     al proyecto se ven y se CREAN desde la obra misma (proyecto preseleccionado)
//     o desde el módulo Tareas eligiendo el proyecto — mismo dato, dos puertas.
//     Con responsable+supervisor, prioridad, fecha, delegar y aviso por correo.
// v8.33.2: [Tareas nivel Asana 2] Prioridad (🔥 alta/normal/baja, ordena dentro de
//     cada sección) · DETALLE de tarea al hacer clic (descripción completa,
//     prioridad editable, acciones) con COMENTARIOS (hilo 💬 por tarea) ·
//     "INBOX": correo automático al responsable cuando le asignan o delegan una
//     tarea (si su ficha tiene email) · el menú Tareas ahora es visible para
//     TODOS los miembros (antes solo aparecía si tenías tareas asignadas).
//     Migración 111 (tareas.prioridad + comentarios jsonb).
// v8.33.1: [Tareas estilo Asana] La vista de Tareas se rediseña como task manager:
//     secciones por vencimiento colapsables (Vencidas / Para hoy / Esta semana /
//     Más adelante / Sin fecha), buscador, filtros Me tocan / Superviso / Todas
//     (+ filtro por responsable para admin), filas limpias con acciones al hover
//     (completar, delegar ↪, fecha 📅, eliminar) y toggle de Completadas.
//     El componente sale del monolito a components/tareas/VistaTareas.jsx.
// v8.33.0: [Ficha vehicular completa + tareas con supervisor]
//     VEHÍCULOS: ficha ampliada (responsable, tipo, combustible, capacidad,
//     odómetro, vencimientos de placa/marbete y revisión, tag de peaje, estado
//     operativo, próximo mantenimiento) + LOG de eventos por vehículo
//     (mantenimientos, fallas mecánicas, choques, daños, gomas, inspecciones —
//     con costo, taller, estados abierto/en_taller/resuelto). "MI VEHÍCULO":
//     el responsable ve su ficha con alertas de vencimiento y reporta todo desde
//     ahí; el reporte cae al log que administra flota. Mis Pendientes suma el
//     grupo "Vehículos y flota" (eventos abiertos + vencimientos ≤15 días) y
//     FILTRO POR ÁREAS (Proyectos/Logística/Comercial/Postventa/Gerencia/Tareas).
//     TAREAS: además del responsable ahora llevan SUPERVISOR; filtros "Me tocan /
//     Superviso / Todas"; DELEGAR (quien delega queda de supervisor) y cambiar
//     fecha de vencimiento. Migración 110.
// v8.32.2: [Transportación] El rol `almacen` (Jonathan) ADMINISTRA los VEHÍCULOS
//     (flota, matrícula/seguro) — su menú suma Vehículos. La planificación de
//     RUTAS queda con Erisdania con apoyo de Miguel (ambos admin).
// v8.32.1: [Fix analíticas] El valor_cotizacion del ERP incluye ITBIS — la
//     comparación del cron ahora usa amount_total de Odoo (antes amount_untaxed
//     daba falsos descuadres de exactamente 18%). Además los proyectos con valor
//     0 en el ERP se listan aparte ("sin valor en el ERP — Odoo sí lo tiene") en
//     vez de contarse como descuadre. Tolerancia sube a ±2%.
// v8.32.0: [Analíticas Odoo ↔ Proyectos + sub-cotizaciones] Presupuesto 100% al
//     día entre el ERP y la cuenta analítica (Miguel + Felvison responsables).
//     - CONVENCIÓN DE NOMBRE: la analítica en Odoo se nombra EMPEZANDO con la
//       referencia de la cot ORIGINAL (ej. "ST-C1234 - Cliente") → el ERP la
//       encuentra y vincula solo (proyectos.analitica_odoo_id/nombre, migr. 109).
//     - SUB-COTIZACIONES: cotizaciones nuevas del mismo proyecto (ampliación,
//       etapa, orden de cambio) tienen su número propio pero en Odoo se les elige
//       LA MISMA analítica; la sincronización diaria las detecta y registra sola
//       en proyectos.sub_cotizaciones.
//     - DESCUADRES: proyecto sin analítica que matchee, o valor del ERP ≠ suma
//       de las cotizaciones de la analítica (±1%) → correo diario a Miguel y
//       Felvison con el detalle para cuadrarlo.
//     - La tarea de la Orden de Cambio ahora instruye crear la sub-cot eligiendo
//       la analítica original. Manual IA actualizado.
// v8.31.1: [ERP 100% al día] Principio de Leonardo para todos.
//     - KPI nuevo "Proyectos creados completos" (Miguel/Erisdania, 15%): un
//       proyecto aprobado en Odoo queda completo en el ERP EL MISMO DÍA (cliente,
//       contacto, ubicación GPS, áreas con m² y sistema, tareas, valor, equipo).
//       Definición en lib/helpers/proyectoCompleto.js.
//     - NOTIFICACIÓN INMEDIATA: al aprobar (o crear aprobado) un proyecto, se
//       intenta auto-llenar la ubicación DESDE EL LEVANTAMIENTO (site con la misma
//       referencia ST-C…) y si aún falta info se les envía correo al momento a
//       Miguel y Erisdania con la lista exacta de lo que falta.
//     - El correo diario de las 10:30 ahora incluye la sección "🧩 Proyectos
//       aprobados con información incompleta".
//     - KPI nuevo "Caja chica al día" (supervisores con caja, 10%): gasto hecho
//       hoy se reporta hoy o máximo mañana (fecha del gasto vs fecha de captura).
//     Rebalance: supervisor 20/15/15/15/10/15/10 · gerente 10/15/15/15/15/10/10/10.
// v8.31.0: [Bono de Edwin + KPI 48h de equipo] El deber de Edwin (rol de bono
//     'comercial'): recibir toda solicitud, crearla en el ERP y asignarla; los
//     SUPERVISORES realizan el levantamiento; Edwin cotiza el MISMO DÍA; cuando la
//     cotización sale ENVIADA en Odoo el proceso CIERRA solo (cron) y nace la tarea
//     de CONFIRMAR con el cliente que la recibió en ≤24h (asegura su KPI).
//     - KPI COMPARTIDO "Levantamientos ≤48h": todo levantamiento se realiza en
//       ≤48 horas desde que se recibe; pega en el bono de Edwin, TODOS los
//       supervisores (15%), Miguel (10%) y Erisdania cuando tenga bono.
//     - KPIs de Edwin: solicitudes ≤1 día 20 · nada sin asignar 15 · 48h equipo 20
//       · cotización mismo día 25 · recepción confirmada ≤24h 20.
//     - Migración 108: surveys.projects.realizado_at + cotizado_at (se estampan al
//       finalizar levantamiento y al pasar a Cotización Realizada).
//     - Cron sync-facturas ahora también cierra levantamientos con cotización
//       enviada/confirmada en Odoo y crea la tarea de confirmación (a Edwin).
// v8.30.4: [Reportar premia] Promover y premiar antes que castigar:
//     - Celebración al guardar un reporte: "+X m² a tu producción 💰", racha 🔥
//       de días seguidos reportando y Brigada de la Semana 🏆 (auto-cierra en 6s).
//     - Tarjeta de racha + Brigada de la Semana en Mi Producción del maestro.
//     - El SUPERVISOR REVISA los reportes del día desde su Cierre del día:
//       "✓ OK" (visto bueno) o "⚠ Obs" (observación) — queda quién y cuándo
//       (migración 107: reportes.revisado_por_id/nombre/at + observacion).
//     - lib/helpers/reconocimiento.js: racha (lun-sáb, hoy no rompe hasta acabar)
//       y Brigada de la Semana (más días con reporte, desempate por m²).
//     Pendiente (decisión de monto): bono de cumplimiento por quincena.
// v8.30.3: [Alerta de reportes] Cron diario 10:30 AM RD (lun-sáb) que envía a la
//     gerencia (Leonardo + Miguel + Erisdania cuando su ficha tenga email; lista
//     configurable con env ALERTA_REPORTES_EMAILS) el correo de obras EN EJECUCIÓN
//     sin reporte del día anterior — con si hubo jornada ese día (trabajaron y no
//     reportaron vs no se registró) y el último reporte de cada una. Si ayer fue
//     domingo se evalúa el sábado. Regla: reporte del día antes de las 10:30 am
//     del día siguiente. Ruta /api/cron/reporte-diario-obras + cron en vercel.json.
// v8.30.2: [Carga y Actividad] Tablero (menú Finanzas, admin) que mide quién hace
//     qué y cuánto tarda cada cosa, SIN que nadie reporte nada: actividad por
//     persona en el ERP (jornadas, reportes, estados, ajustes, pedidos, paradas,
//     facturas, caja, tareas, cubicaciones, órdenes de cambio) + actividad por
//     usuario en Odoo vía /api/carga solo-lectura (OCs, facturas prov/cliente,
//     pagos, contactos nuevos, líneas de banco) + tiempos de ciclo (pedido→listo,
//     listo→entregado, OC borrador→confirmada) + colas actuales. Rangos 7/30/90
//     días. Para detectar duplicidad de funciones, redistribuir y decidir
//     contrataciones con datos (tabla de señales del organigrama).
// v8.30.1: [Plan de Obras] Planificación de OBRAS en el tiempo (la vista Planificación
//     existente es de personas por día). Línea de tiempo por semanas (10 sem, navegable)
//     de todas las obras activas con su barra inicio→entrega por estado, marcador de
//     hoy, alerta de entregas vencidas, y cola "Sin programar" (toda obra activa
//     necesita fechas — es la cola de planificación del gerente). Clic en la barra =
//     mover fechas; guarda en proyectos.fecha_inicio/fecha_entrega (mismos campos del
//     Cronograma). Menú Operación → "Plan de Obras" (admin). Base del futuro KPI de
//     entregas a tiempo (fecha_entrega = fecha comprometida).
// v8.30.0: [Órdenes de Cambio] Aumentos de volumen y cambios de alcance con
//     constancia (caso La Sirena: el alcance crece y el ERP se queda con la
//     volumetría original). Pestaña "Cambios" del proyecto (admin+supervisor):
//     OC con líneas por área (m² adicionales × precio), correo formal al cliente
//     desde el ERP (o marcar enviada por otra vía), registro de QUIÉN aprobó y por
//     qué vía, y "Aplicar" (admin): suma m² a las áreas / crea áreas nuevas,
//     actualiza valor_cotizacion y crea la tarea de ajustar la cotización en Odoo
//     asignada a facturación. Migración 106 (ordenes_cambio, RLS off). Manual IA
//     actualizado. Regla: sin OC no se ejecuta volumen extra.
// v8.29.2: [Bonos] Rebalance de KPIs para no castigar a operaciones por falta de
//     cartera vendida: Producción baja de 40% a 20% y entra "Obras avanzando" (20%)
//     — % de obras en ejecución con avance reportado en los últimos 5 días (una obra
//     que no puede avanzar por causa externa se marca "parado" con razón y sale del
//     cálculo). Aplica a supervisores y gerente. El KPI de "arranque a tiempo" de
//     obras aprobadas queda pendiente hasta registrar el motivo de espera.
//     GERENTE — 3 KPIs nuevos (pedido de Leonardo): "ERP al día" 15% (obras activas
//     en su estado correcto y con equipo completo), "Terminadas → facturadas" 20%
//     (hacer no basta: +15 días en finalizado sin facturar resta) y "Cubicaciones
//     mensuales" 15% (obras de +30 días en ejecución con cubicación reciente o fecha
//     fijada). Pesos gerente: prod 15 / avance 15 / ERP 15 / facturación 20 /
//     cubicaciones 15 / levantamientos 10 / reclamaciones 10.
// v8.29.1: [Manual IA] manualERP.js aprende los flujos nuevos: Pedidos/requisiciones,
//     Almacén, Rutas, ruta del chofer (horas extras), Mis Pendientes y Mi Bono —
//     el asistente del ERP ya puede explicárselos a cualquier usuario.
// v8.29.0: [Logística] Requisiciones + Rutas + usuario Chofer (adiós WhatsApp y Excel):
//     - Tab "Pedidos" en el proyecto: la obra pide materiales (renglones libres,
//       urgente); ve el estado real: pendiente → preparando → lista → en ruta →
//       entregada.
//     - Vista "Almacén" (admin o rol nuevo `almacen`): cola de requisiciones,
//       marcar renglones despachados y avanzar a LISTA para envío.
//     - Vista "Rutas" (admin): viajes por fecha — camión propio (chofer) o envío
//       pagado; montar requisiciones listas y paradas libres (puertos, almacenes
//       fiscales, suplidores) con orden; resumen de horas por chofer (extras >8h).
//     - Rol nuevo `chofer`: su inicio muestra la ruta del día — inicia jornada,
//       marca cada parada hecha y termina jornada (horas para nómina/extras).
//     - "Mis Pendientes": nuevas reglas de almacén (preparar/coordinar envío).
//     - Migración 105 (requisiciones, requisicion_items, viajes, viaje_paradas).
// v8.28.3: [Mis Pendientes] Task manager del ERP (estilo Asana, sin mantenimiento):
//     las tareas DIARIAS se generan solas por responsable desde el estado real —
//     jornadas sin abrir/cerrar, obras sin reporte hoy, levantamientos asignados
//     (cita vencida), reclamaciones asignadas (+14d), tareas manuales del módulo
//     Tareas, y reglas de gerencia para admin (levantamientos/reclamaciones sin
//     asignar, obras aprobadas sin equipo, corte de nómina vencido). Desaparecen
//     solas cuando lo pendiente se hace en el sistema. Tarjeta en el inicio del
//     supervisor + vista "Mis Pendientes" en el menú (admin). Motor en
//     lib/helpers/pendientes.js — sin migraciones.
// v8.28.2: [Bonos por KPIs] "Mi bono" — bono trimestral variable calculado EN VIVO
//     desde el ERP. Supervisores: jornadas propias (20%), reportes al día (20%),
//     producción de sus obras vs meta (40%), reclamaciones (20%). Gerente de
//     operaciones: producción global, levantamientos a tiempo (≤7d), reclamaciones
//     sin envejecer (+14d) y disciplina de reporte. Gate 70 pts, tope 120 pts.
//     - Tarjeta "Mi bono" en el inicio del supervisor (puntaje y qué le resta, en vivo).
//     - Vista "Bonos" (menú Finanzas, admin): puntajes de todos; el owner configura
//       monto objetivo, meta de producción y rol del bono por persona.
//     - Migración 104 (bonos_config). Motor de cálculo en lib/helpers/bonos.js.
// v8.28.1: [Despeje de Operaciones] (1) Inicio del supervisor: nuevo bloque "Jornadas de
//     hoy" — sus obras en ejecución con estado de jornada y arranque en un toque (GPS +
//     brigada completa preseleccionada); el cierre navega a la obra donde vive el modal
//     de dieta/estadía. (2) "Programar jornada (pasada o futura)" ahora también la puede
//     usar el SUPERVISOR del proyecto (antes solo admin; RLS ya lo permitía).
//     Objetivo: que jornadas las manejen los supervisores y no la gerencia de operaciones.
// v8.27.48: [Facturación] el correo "Listo para facturar" ahora va a yharris@ (Yamel)
//     con copia a mmartinez@, fcalcano@ y ljaime@ (antes iba a todos los admins).
//     Se agrega soporte de CC en /api/enviar-reporte y en db.enviarCorreoReporte.
// v8.27.47: [Facturas → Odoo] el CSV manda el PRODUCTO (invoice_line_ids/product_id, por
//     nombre: Gasoil/Gas/Materiales Varios) para que Odoo reconozca el producto existente y
//     autocomplete cuenta e ITBIS. No crea productos nuevos (ya existen).
// v8.27.46: [Facturas → Odoo] el CSV de importación usa los NOMBRES TÉCNICOS de campo de
//     Odoo como encabezados (move_type, company_id, invoice_date, partner_id,
//     l10n_latam_document_number, currency_id, invoice_line_ids/name, .../price_unit,
//     .../account_id, .../analytic_distribution) → Odoo auto-mapea sin intervención.
//     company_id sale con el nombre exacto de la compañía; tax_ids y tipo de NCF los ajusta
//     contabilidad. Columnas ref_* son informativas.
// v8.27.45: hotfix del build de 8.27.44 (un comentario JSX antes del elemento raíz rompía
//     la compilación). Mismos cambios: scroll del modal + "volver a leer con IA" / re-tomar foto.
// v8.27.44: [Facturas UI] (1) FIX scroll: el modal se alinea arriba (no centrado) y los botones
//     Guardar/Cancelar quedan FIJOS abajo (sticky) — antes el form largo no dejaba alcanzar
//     "Guardar". (2) Botones "Volver a leer con IA" (re-parsea la misma foto/PDF, ej. si leyó
//     mal el e-NCF) y "Re-tomar foto", para corregir rápido sin re-subir.
// v8.27.43: [Facturas → Odoo] (1) ITBIS muestra el MONTO desglosado (la IA lo lee); "incluido"
//     solo cuando la factura no lo desglosa. (2) SUBIR PDF (desde computadora) además de foto:
//     el PDF va sin comprimir, la IA lo lee nativo (Sonnet 4.5), y se guarda/exporta igual.
//     Aplica en subida individual y en carga masiva.
// v8.27.42: [Facturas → Odoo] MONEDA (DOP/USD/EUR): selector en el modal + la IA la lee de
//     la factura + columna moneda en el CSV. Odoo la necesita (hay facturas en US$); el monto
//     se captura tal cual y Odoo convierte con su tasa del día. Migración 101 (default DOP).
// v8.27.41: [Facturas → Odoo] (1) CARGA MASIVA: elegir muchas fotos de una — la IA parsea
//     cada factura y crea borradores para revisar. (2) La IA ahora LEE la cuenta analítica
//     escrita a mano en lapicero azul sobre la factura y la pre-llena (revisable).
// v8.27.40: [Facturas → Odoo] campo "Cuenta analítica" (el número en lapicero azul = el
//     proyecto) en el modal de subir factura + columna cuenta_analitica en el CSV de import.
//     La IA ahora pone el concepto como producto Odoo: "Materiales Varios" (ferretería),
//     "Gasoil"/"Gasolina" (combustible, leído de la factura) o "Gas". Migración 100.
// v8.27.39: [Vehículos] módulo de flota (marca/modelo/año/color/chasis/placa con copiar,
//     matrícula y seguro adjuntos con vencimiento). Elegibles en las cartas de acceso.
//     Accesible por admin y por la capturista (rol 'facturas', Lily).
// v8.27.38: [Personal] FIX: la lista de Gestión de Personal solo agrupaba admin/supervisor/
//     maestro/ayudante, así que una persona con rol dedicado 'Facturas' (Lily) no aparecía
//     aunque estuviera creada. Se agrega el grupo "Facturas" + catch-all "Otros" para que
//     ningún rol quede invisible.
// v8.27.34: [Asistente IA] FIX: usaba el modelo claude-sonnet-4-20250514 (retirado →
//     not_found_error). Actualizado a claude-sonnet-4-5-20250929, el mismo que ya usan
//     las demás funciones de IA del ERP (caja chica, reportes, etc.).
// v8.27.33: [Solicitudes] la tarjeta de la bandeja abre el detalle/edición con un clic en
//     cualquier parte (los botones Aprobar/Descartar y los enlaces no lo disparan).
// v8.27.32: [Solicitudes] fix del modal de ver/editar: altura máxima (92vh) con encabezado y
//     botones fijos y el cuerpo con scroll interno — ya no se recorta la parte de arriba (Cliente).
// v8.27.31: [Solicitudes] el modal de ver/editar es más ancho (max-w-4xl) y muestra un
//     MAPA embebido (Leaflet/OSM) con el pin de la ubicación — se puede tocar para
//     corregir el pin (guarda lat/lng en la solicitud).
// v8.27.30: [Solicitudes] la bandeja permite ABRIR una solicitud ("Ver / editar todos los
//     datos"): modal con todos los campos editables (cliente, locación, trabajo, fotos).
//     Se puede "Guardar" correcciones o "Guardar y aprobar" — al aprobar, el cliente/
//     locación/levantamiento se crean con los datos ya corregidos. API /api/solicitudes
//     acepta accion 'guardar' y 'aprobar' con {cambios} (lista blanca de campos).
// v8.27.29: [Solicitudes] (1) Edwin siempre recibe el correo de aviso al llegar una
//     solicitud nueva (además de los admins). (2) El menú "Solicitudes" muestra un badge
//     rojo con el número de solicitudes NUEVAS (endpoint /api/solicitudes/count, refresca
//     al navegar y cada 60s).
// v8.27.28: [Solicitudes] la vista previa del link ahora usa un banner 1200×630 con el
//     logo real de Super Techos (public/og-solicitud.png) + card grande (summary_large_image).
// v8.27.27: [Solicitudes] vista previa (Open Graph) propia para /solicitud — al compartir
//     el link por WhatsApp/redes muestra "¿Tienes una filtración? Pásanos los datos aquí
//     y te ayudamos" en vez del título interno del ERP (app/solicitud/layout.jsx).
// v8.27.26: [Gotera] (#3) caja chica: la bandeja ordena por fecha de SUBIDA (created_at),
//     no por la fecha de la factura — así una factura con la fecha mal leída por la IA no
//     "desaparece"; + alerta al subir si la fecha es muy vieja/futura. (#9) el supervisor
//     (o admin) agrega/quita operarios de su proyecto desde el tab Equipo, sin esperar al admin.
// v8.27.25: [Gotera quick wins] (1) reporte de metraje: confirmación antes de aplicar todo
//     el pendiente y finalizar la tarea (ticket Miguel H., evita marcarla completa por error).
//     (2) Onboarding acepta PASAPORTE además de cédula (ticket "Caso Onix" — maestros sin
//     cédula). Migración 099 agrega personal.tipo_documento.
// v8.27.24: [Proyectos · Brigadas] (ticket Miguel tk_1782411961144c4ch "brigadas distintas
//     para la asistencia") un proyecto ahora puede tener 2-3 brigadas (cuadrillas), cada
//     una con su maestro y ayudantes (Editar Proyecto → Equipo → "Brigadas / cuadrillas").
//     En Asistencia, cuando hay brigadas la lista de personal presente se agrupa por
//     brigada (con su maestro y un botón "Marcar/Quitar todos"); se guarda qué brigadas
//     estuvieron presentes en la jornada. La nómina NO cambia: el pago sigue por persona.
//     Migración 20260626140000 (proyectos.brigadas jsonb + jornadas.brigadas_presentes).
// v8.27.23: [Solicitudes · Levantamiento público] (ticket Edwin tk_1782313060571gglf)
//     Formulario público /solicitud (sin login) para que clientes pidan un levantamiento:
//     RNC/Cédula (valida formato), ubicación por dirección/GPS/mapa Leaflet, punto de
//     referencia, persona que recibe, acceso al techo, fotos, etc. Cae a una BANDEJA
//     (tabla solicitudes_levantamiento, RLS ON; API service_role /api/solicitud con
//     honeypot + rate-limit). Módulo "Solicitudes" (admin): revisar → aprobar (resuelve/
//     crea cliente + crea locación + genera el levantamiento en el Kanban con su ticket
//     LEV-AAAA-MM-###) o descartar. Regla: exige el # de cotización (ST-C…) para pasar un
//     levantamiento a "Cotización realizada". Migración 20260702130000 + bucket 'solicitudes'.
// v8.27.21: [Nómina · UX] (ticket Miguel "suma todos los m² de todas las tareas y genera
//     confusión") en m²-fijo el m² REPORTADO suma cada paso sobre la misma área (limpieza
//     + imprimación + instalación de un techo de 100 m² → 300 "m²"). En el desglose,
//     impresión y filas compactas ahora se muestra el m² EFECTIVO (área real ponderada,
//     = lo que sustenta el monto). Solo display: el dinero ya venía ponderado y no cambia.
//     Las vistas detalladas ya mostraban ambos (efectivo + "Σ reportados").
// v8.27.20: [Nómina · FIX] (ticket Miguel "copia los ajustes de la quincena anterior en
//     la actual") el preview del corte abierto se calculaba con TODOS los ajustes
//     pendientes (cualquier fecha), no solo los del periodo → los de quincenas viejas aún
//     sin aplicar se sumaban al corte actual e inflaban el total (y ni siquiera salían en
//     la lista de ajustes, que sí filtra por fecha). Ahora el cálculo usa solo los ajustes
//     del rango del corte, igual que cerrarCorte() y que el live-total del dashboard.
// v8.27.19: [Proyectos · FIX] (ticket "se crean dobles y triples") doble/triple clic en
//     "Crear" creaba 2-3 proyectos. El chequeo anti-duplicado leía la lista en memoria
//     que no se actualiza hasta después de crear+recargar → los clics rápidos pasaban
//     todos antes del 1er insert. Fix: guard síncrono (useRef) que bloquea el 2º clic al
//     instante + botón se deshabilita y muestra "Creando…" mientras corre.
// v8.27.18: [Nómina · FIX] los ajustes se atribuían solo por proyecto, no por persona
//     → se apilaban en la 1ª fila del proyecto (caso Pablo Tejas: 19,500 que eran de
//     Vladimir/Santo/Juan Carlos en ST-C5108). Ahora el ajuste cae en la fila de SU
//     dueño (o en su propia fila "(Ajustes)" si no trabajó esa obra el corte).
// v8.27.17: [Nómina · Tipos de pago] (ticket Miguel) — (3.2) PAGO POR PAQUETE: agrupa
//     varias tareas bajo un precio/m² y un maestro (paga una vez sobre los m² del área,
//     proporcional al avance). (4) AJUSTE POR TAREA definido en el proyecto: monto fijo
//     RD$ a un maestro, sale como línea aparte en la nómina. Migración 098.
// v8.27.15: [Design System] Nueva ruta pública /design-system: guía de estilo viva con
//     los tokens reales (tailwind.config: brand/surface/state) y los componentes del
//     producto (botones, badges, Campo+Input, toggle densidad, KPIs, tarjeta de proyecto,
//     fila de tabla editable, modal). Usa el componente real components/common/Badge.
//     Base para subir a Claude Design (claude.ai/design) cuando haya /login.
// v8.27.13: [Nómina · M2 fijo] En Editar Proyecto, modo "M2 fijo (precio propio)", al
//     poner el precio/m² ahora se ve el DESGLOSE por tarea: cada tarea muestra su peso %
//     y los RD$/m² efectivos que asume (ej. pintura 10% → RD$X/m²). Aviso ámbar si los
//     pesos no suman 100%. Esto ya funcionaba en el cálculo (calculos.js, m² ponderados
//     por peso); ahora es VISIBLE al configurar. Responde el ticket de Miguel.
// v8.27.12: [Levantamientos] El campo "# de ticket (Odoo / cliente)" ahora va de
//     PRIMERO en el modal de crear levantamiento (antes del tipo de servicio).
// v8.27.11: [Levantamientos] DOS identificadores: (1) CÓDIGO INTERNO automático
//     LEV-AAAA-MM-### (external_code) y (2) # DE TICKET del CLIENTE / Odoo (manual,
//     nueva columna surveys.sites.referencia_odoo, migración 097 — ej. ST-C5477).
//     En el modal de crear y en Editar datos hay un campo para el ticket de Odoo; el
//     interno se asigna solo. En el detalle se ven ambos badges (interno gris,
//     Odoo azul 🎫).
// v8.27.10: [Levantamientos] Código AUTOMÁTICO al crear: LEV-AAAA-MM-### (correlativo
//     por mes, en hora RD; ej. LEV-2026-06-001). Secuencia atómica en la BD (RPC
//     siguiente_codigo_levantamiento + tabla levantamiento_codigo_contador, migración
//     096). Si se escribe un # manual, se respeta; si se deja vacío, se asigna solo.
//     El código se muestra como badge en el detalle del levantamiento.
// v8.27.9: [Rendimiento arranque] loadAllData ahora hace TODAS las cargas secundarias
//     (permisos, clientes, contactos, checkins, documentos, credenciales, dieta,
//     propiedades, categorías, capacidades, estados de área, asignaciones) en PARALELO
//     en vez de en serie — mucho más rápido en celular de alta latencia (era lo que
//     disparaba el "Error de conexión" del timeout). Timeout subido a 40s de margen.
// v8.27.8: [Rendimiento/arranque] (1) Los avatares (foto_2x2 base64, ~1.6MB) ya NO
//     se traen en la carga inicial: se bajan en SEGUNDO PLANO (cargarAvatares) y se
//     mezclan al llegar, con caché para sobrevivir recargas. Arranque más liviano,
//     clave en celular. (2) Guardia de TIMEOUT en la carga inicial: si no termina en
//     25s (conexión lenta/intermitente), muestra "Reintentar" en vez de quedarse
//     girando "Conectando…" para siempre.
// v8.27.7: [Levantamientos] Se puede poner un "# de ticket" (external_code) al CREAR
//     el levantamiento (modal nuevo) y también editarlo después (Editar datos). Ya
//     se mostraba como badge en el detalle del site; ahora es capturable/editable.
// v8.27.6: [Levantamientos] En el detalle del site ahora se muestra el NOMBRE DEL
//     CLIENTE (empresa, del cliente vinculado o del proyecto) arriba del título, y
//     el CONTACTO del cliente (nombre + cargo + móvil) junto a la localidad — tanto
//     en el header como en el overlay de la foto de portada. La localidad sigue
//     siendo el título.
// v8.27.5: [Gotera/Planificación FIX] No se podía reportar los días de personas que
//     no son maestro/ayudante (p.ej. Yamel, admin que va a obra): la planificación
//     filtraba SOLO maestros/ayudantes. Ahora: (1) quien ya tiene jornada/asignación
//     se muestra aunque su rol sea admin/supervisor; (2) nuevo botón "+ Agregar
//     persona" (admin) que abre un buscador de TODO el personal activo para meterlo a
//     la planificación y reportarle/asignarle días.
// v8.27.4: [Nómina] El "+ Ajuste" permite cargar el ajuste a "🔧 Reclamación
//     (genérico)" en el selector "Cargar a". Marca el ajuste como reclamación
//     (ajustes_nomina.es_reclamacion, migración 095) y cae en la fila "Reclamaciones"
//     del corte, sin requerir una reclamación específica (la tabla aún está vacía).
//     Cuando se desarrolle el módulo de reclamaciones, se podrá elegir la
//     reclamación puntual (reclamacion_id) en vez del genérico.
// v8.27.3: [Gotera/Nómina FIX] Los ajustes "+ Ajuste" SIN proyecto (o de una obra
//     que no está en el ERP, p.ej. pagos de reclamaciones) se absorbían dentro de
//     la fila de la obra con más días y "no se reflejaban" como línea propia. Ahora
//     calcularDetalle los pone en una fila dedicada y VISIBLE por persona:
//     "Reclamaciones" si el ajuste viene de una reclamación, o "(Ajustes)" en
//     general. Los ajustes con un proyecto que SÍ se trabajó siguen yendo a su obra.
// v8.27.2: [Gotera/Nómina FIX] Una persona que trabaja en 2+ obras el MISMO día
//     y cobra POR DÍA cobraba un día por CADA proyecto (doble/triple pago por un
//     solo día calendario). Ahora calcularDetalle deduplica las fechas pago-por-día
//     entre las obras de cada persona: el proyecto con más días conserva la fecha
//     en conflicto y los demás la sueltan, así cobra UN solo día. Los modos m²/tarea
//     no se tocan (pagan por producción, no por día).
// v8.27.1: [Limpieza grande] Eliminado todo lo de planificación estratégica sin
//     uso (0 filas en prod): (1) la sección colapsable "PLANIFICACIÓN" del menú
//     (Disponibilidad, Ausencias, Equipos, Credenciales, Autorizaciones, Brigadas)
//     y sus 6 vistas; (2) el subsistema completo de CREDENCIALES / AUTORIZACIONES /
//     ACCESO A OBRAS DE CLIENTES: el modal "Accesos/Credenciales/Autorizaciones"
//     por persona (3 pestañas) en el módulo Personal, el filtro "por acceso a
//     cliente", la "sugerencia de personal por área" y el motor de elegibilidad.
//     Total ~1900 líneas + ~25 funciones db (equipos/maquinaria, ausencias,
//     brigadas, credenciales, tipos_credenciales, requisitos cliente/ubicación,
//     autorizaciones, accesos). Se conservan: Capacidades técnicas (sistemas que
//     domina cada persona), estados de área y asignaciones de la Planificación real.
// v8.27.0: [Gotera] Nuevo módulo de feedback / reporte de errores del ERP en modo
//     ticket. Cualquier usuario abre un ticket (error o idea), indica módulo +
//     pantalla, impacto (bloqueante/alta/media/baja), adjunta screenshots y nota
//     de voz. El owner/admin lo gestiona en un kanban (Abierto/En proceso/Resuelto/
//     Cerrado), prioriza por impacto, abre la ficha (todo ordenado: quién, rol,
//     qué, módulo, pantalla), copia el ticket al portapapeles o lo resuelve. Al
//     resolver se notifica al solicitante y, al confirmar, pasa a Cerrado. Tabla
//     tickets_soporte (migración 094); adjuntos en buckets documentos-fotos
//     (soporte/) y reportes-audio (soporte/).
// v8.26.13: [Levantamientos] En el detalle del site: (1) nueva tarjeta "Ubicación"
//     con dirección/ciudad/provincia/coordenadas visibles + mini-mapa Leaflet
//     (160px) al lado cuando hay geo (placeholder cuando no). (2) Admin/owner
//     cambian la ETAPA con píldoras clicables arriba en el header (cambio rápido
//     dentro del ticket); el selector de etapa de abajo queda solo para supervisor.
// v8.26.12: [Nómina] Nuevo tipo "Ajuste (suma al pago)" en el modal de Nuevo
//     ajuste — para cargar trabajos puntuales (PA, partidas, reclamaciones) al
//     corte; suma al pago igual que un bono pero queda etiquetado como ajuste.
// v8.26.11: [Nómina] El modal "Nuevo ajuste" permite elegir a QUÉ PROYECTO se
//     carga el ajuste (opcional). Si se elige, el ajuste cae en la fila de esa
//     persona en ESE proyecto dentro del corte (antes siempre iba a la fila con
//     más días). "— Sin proyecto (general) —" mantiene el comportamiento anterior.
// v8.26.10: [Nómina — modo de pago POR BRIGADA] Cada maestro de la obra puede
//     cobrar con su propio tipo de MDO: una brigada por día y otra por m² en la
//     MISMA obra. En Editar Proyecto, sección "Modo de pago por brigada": por
//     maestro (principal/área/tarea) se elige día / m² fijo (con precio propio) /
//     m² por tarea / por tarea. "Por día" se propaga a sus ayudantes (persona.
//     maestroId) con tarifas editables inline. Se persiste como overrides en
//     costos_dia_proyecto (la nómina ya los respeta). Migración 093: costo_dia
//     DEFAULT 0 (el upsert parcial de overrides fallaba si la persona no tenía
//     fila previa — bug latente del selector v8.26.7).
// v8.26.9: [Nómina — maestro responsable POR TAREA] Caso Ayac Mercedes: dos
//     maestros repartiéndose tareas DENTRO de la misma área (Luis demolición,
//     Osman grietas/pulido). Nuevo campo proyectos.maestros_tareas (migración 092,
//     JSONB tareaId→personaId). En Editar Proyecto (modos m²/m² fijo/tarea) aparece
//     "Maestro responsable por tarea (opcional)". La nómina atribuye el m² de cada
//     reporte con prioridad: maestro de la TAREA > maestro del ÁREA > maestro
//     principal. TabManoDeObra muestra el badge "Maestro tarea".
// v8.26.8: [Nómina multi-sistema + reclamaciones pagables]
//     (1) FIX: en nómina, el sistema de cada reporte se resuelve por el ÁREA
//     (area.sistemaId), no solo por el sistema principal del proyecto — antes las
//     tareas de un 2.º sistema (p.ej. cementicio en obra de lona, caso Urtecho)
//     tenían peso 0 y pagaban RD$0 en modo m² fijo. Los pesos ahora se buscan en
//     TODOS los sistemas del proyecto. (2) El selector de modo de pago POR PERSONA
//     suma "Por m² por tarea" y "Por tarea". (3) En Editar Proyecto, los precios
//     por tarea (modos m²/tarea) listan también las tareas de los sistemas de las
//     áreas (etiquetadas con su sistema). (4) RECLAMACIONES PAGABLES: en la ficha
//     de la reclamación, sección "Pago de mano de obra" (owner/admin): días ×
//     tarifa por persona → crea un ajuste de nómina vinculado (migración 091,
//     ajustes_nomina.reclamacion_id) que cae al corte abierto por su fecha; la
//     ficha acumula el costo MDO de la reclamación.
// v8.26.0: [Contabilidad · Fase 1] Nuevo módulo Contabilidad (sección FINANZAS,
//     SOLO el usuario dueño por ahora — en validación con el contador) con reportes
//     DGII: 606 (compras, desde caja chica), 607 (ventas, leídas de Odoo vía
//     /api/contabilidad/ventas-odoo), 608 (NCF anulados) y resumen ITBIS/IT-1, todo
//     por empresa (Super Techos/Prouco). La LÓGICA FISCAL vive en un MÓDULO
//     INDEPENDIENTE Y PORTÁTIL en TypeScript (lib/contadom, @supertechos/contadom,
//     agnóstico de plataforma) que compila a lib/contadom/dist; el ERP solo aporta
//     datos (dgiiAdapter.js) y la descarga. Migración 086 (cont_ncf_secuencias,
//     cont_ncf_anulados). VistaContabilidad con tabs Reportes DGII / NCF anulados /
//     Secuencias NCF. Las secuencias y la facturación nativa se cablean en Fase 3.
// v8.25.47: el m² de "AVANCE DEL PERIODO" del reporte se PONDERA por el peso de la
//     tarea (Σ m² × peso/100) en vez de sumar el m² crudo de cada tarea (capas sobre
//     la misma superficie) — antes inflaba el total.
// v8.25.46: Obras PARADAS — al pasar a "parado" se exige razón + siguiente paso (van
//     al chatter); el cambio de estado se registra en el chatter del proyecto (no solo
//     historial_estados); y en el detalle el chatter sube arriba (banner "OBRA PARADA").
// v8.25.40: Planificación a futuro — al asignar desde una celda del calendario
//     semanal se puede elegir "Hasta (incluido)" para crear una ASIGNACIÓN
//     programada de varios días (asignaciones_personal, estado confirmada, con
//     rol maestro/ayudante/supervisor). Un solo día sigue creando/uniéndose a la
//     jornada como antes. Admin puede asignar a CUALQUIER proyecto activo (antes
//     solo a proyectos donde la persona ya estaba en el equipo).
// v8.22.0: Settings de Notificaciones por módulo+etapa. Por etapa de Proyectos/
//     Levantamientos/Reclamaciones/Garantías se decide si envía correo al CLIENTE y/o
//     INTERNO (roles + lista de correos), con plantilla. Editor de plantillas (asunto+HTML
//     con variables). Tablas email_templates + stage_notif_configs (migración 064). Nueva
//     entrada de menú 'Notificaciones'. (El envío real se cablea en la siguiente fase.)
// v8.21.0: (1) Chatter tipo Odoo — bitácora de eventos (creación, cambios de estado) +
//     notas manuales por entidad. Tabla chatter_mensajes (migración 063), lib/chatter.js,
//     componente ChatterPanel. Montado en el detalle del levantamiento. (2) Correo
//     "Levantamiento recibido" al cliente al crear (Resend; ruta /api/email/levantamiento-
//     recibido con plantilla placeholder PENDIENTE de texto final). En LOCAL no envía.
// v8.20.10: la sugerencia de geocodificación también rellena (si están vacías) la
//     DIRECCIÓN/calle (road + número) y el NOMBRE de la locación cuando el punto cae
//     sobre un lugar con nombre (POI). Usa namedetails de Nominatim.
// v8.20.9: Nueva locación — al fijar la ubicación (link/GPS/mapa) se SUGIEREN sector,
//     ciudad, provincia y país por geocodificación inversa (Nominatim/OSM, sin API key).
//     Solo rellena los campos vacíos (editable). Nueva columna pais en cliente_ubicaciones
//     (migración 062) + campos Sector/Ciudad/Provincia/País en el formulario.
// v8.20.8: Nuevo levantamiento — "Contacto en sitio (quien recibe)" permite elegir un
//     contacto del cliente (dropdown con cargo/teléfono) o, si recibe otra persona,
//     agregarlo manual (nombre + teléfono). Solo para crear el levantamiento.
// v8.20.7: Nueva locación del levantamiento — botón "Elegir en el mapa": abre un mapa
//     (Leaflet + OpenStreetMap, sin API key) para marcar la ubicación con un PIN
//     (click para colocar, arrastrar para ajustar, o "Mi GPS"). Componente reusable
//     MapaPickerModal. Las coordenadas elegidas se guardan en la locación.
// v8.20.6: Opción GENÉRICA / manual. (1) Nueva familia "Genérico / Otro" al crear el
//     levantamiento → usa un template genérico (foto, "¿qué es?" libre, medidas, área
//     manual, fotos, notas) para superficies no convencionales o sin template.
//     (2) En cada familia, el selector de tipo por área incluye "Otro / No convencional"
//     con descripción libre. Migración 061 inserta el template generic-v1.
// v8.20.5: Captura de levantamiento — el TIPO de techo/piso se elige POR ÁREA (no al
//     crear). En cada área aparece un selector de tipo (según la familia: Pisos →
//     tipo de piso; Impermeabilizante/Aislante → tipo de techo). Al agregar otra área
//     se hereda el tipo de la anterior (editable). Badge del tipo en el encabezado del
//     área. En el modal de creación solo se elige la familia.
// v8.20.4: Nuevo levantamiento — el tipo de servicio se elige por FAMILIA (Pisos /
//     Pintura / Impermeabilizante-Aislante) para cuando no se conoce el servicio
//     exacto. Al elegir familia se preselecciona un template general; si se conoce
//     el específico se refina (chips dentro de la familia).
// v8.20.3: Nuevo levantamiento — el cliente se hala de la LISTA de clientes (combobox con
//     búsqueda; opción de crear cliente nuevo si no existe). La dirección crea/usa una
//     LOCACIÓN del cliente (cliente_ubicaciones): si el cliente ya tiene locaciones se
//     elige una existente o se crea nueva (confirmación). Dentro de la locación se pueden
//     agregar ÁREAS tipo proyecto (nombre, m², sistema), guardadas en cliente_ubicaciones.areas
//     (migración 060). El site del levantamiento queda ligado a cliente_id + ubicacion_id.
// v8.20.2: fix modal "Entregar caja chica" — no cabía en pantalla ni scrolleaba con el
//     comprobante IA. Ahora max-h 92vh + overflow-y-auto y encabezado sticky (X visible).
// v8.20.1: cubicaciones — control de cortes: muestra "Pendiente por cubicar" (m²
//     ejecutado en obra − m² ya cubicado en cortes anteriores), confirmando que el
//     pago nuevo solo incluye lo incremental (no recobra lo ya cubicado).
// v8.20.0: las cubicaciones toman el m² del AVANCE de la obra. Por área se precarga
//     "m² del período" = (m² ejecutado según avance: % área × m² área) − (m² ya
//     cubicado), usando las mismas áreas del proyecto. Columna "ejec. obra" visible;
//     editable por si se cubica menos.
// v8.19.99: Cubicaciones ajustadas al modelo real Super Techos (cubicación UASD):
//     ITBIS 18% sobre el subtotal, y retención + amortización del anticipo calculadas
//     SOBRE EL TOTAL CON ITBIS. Por área se ingresa el m² del período y eso alimenta
//     el % de avance (m² acumulado ÷ m² total). Migración 059 (itbis en cubicaciones).
// v8.19.98: Cubicaciones mensuales por áreas trabajadas + amortización de avances.
//     Modal en el proyecto: activar facturación por cubicaciones (retención %,
//     anticipo, amortización %), crear cubicación midiendo m² ejecutado por área vs
//     lo ya cubicado → subtotal, retención, amortización del anticipo y neto a pagar;
//     histórico. Migración 058 + db (setConfigCubicaciones, amortización en CRUD).
// v8.19.97: fix nombre de ubicaciones — las importadas de Odoo tenían como nombre el
//     nombre del cliente (así las nombra Odoo). Se renombraron con su dirección/ciudad
//     (22 en LOCAL) y el import ahora usa calle/ciudad. Selector de reclamación muestra
//     nombre · ciudad.
// v8.19.96: Mis asignaciones — botón "Mi ubicación": pinta tu posición (verde) en el
//     mapa y muestra la DISTANCIA a cada proyecto/levantamiento/reclamación (para ver
//     qué te queda cerca). Usa geolocalización del navegador.
// v8.19.95: Mis asignaciones — chips de estado de proyecto. Por defecto muestra solo
//     activos (planificado/aprobado/en ejecución); el supervisor puede encender
//     Parado, Entregado, Fin. no entregado o Facturado si quiere. Con conteos.
// v8.19.94: fotos de levantamiento — se comprimen antes de subir (comprimirImagenABlob
//     1600px/q0.7: buena calidad, menor tamaño) en subirFotoSurvey. Y se pueden ver
//     desde la ficha de la UBICACIÓN (botón "Fotos" por levantamiento → visor
//     FotosLevantamiento con grid + zoom).
// v8.19.93: fix subir fotos de levantamientos ("new row violates RLS"). Las
//     políticas del bucket surveys-photos eran solo 'authenticated'; en LOCAL el
//     ERP usa anon key sin sesión Supabase. Migración 057: se agrega rol anon a las
//     políticas del bucket (scope solo a surveys-photos). Dev/LOCAL.
// v8.19.92: vista satelital — recarga los polígonos guardados desde la BD al abrir,
//     y permite EDITAR un área: vértices arrastrables (m² se recalcula solo),
//     renombrar y eliminar. Persiste en metadata.poligonos.
// v8.19.91: el OWNER del borrado es el dueño del APP (rol 'owner'), no el levantador.
//     Solo el owner elimina levantamientos y reclamaciones; cualquier otro admin
//     solicita y el owner autoriza/rechaza. Migración 056 (reclamaciones) + helpers
//     db (eliminar/solicitar/cancelar) + UI en ambas fichas.
// v8.19.90: borrado de levantamientos con autorización del owner (versión inicial).
// v8.19.89: Reclamaciones — nueva vista Calendario (agenda por fecha de visita).
//     Kanban de Reclamaciones y de Levantamientos: las columnas usan SIEMPRE las
//     etapas de Odoo en su orden real; los registros locales (sin odoo_stage) se
//     mapean a una etapa de Odoo (ya no aparecen columnas fuera de Odoo).
// v8.19.88: Ubicaciones — las localidades sin GPS propio toman automáticamente las
//     coordenadas de su proyecto (aparecen en el mapa y en la ficha 360). Nota visible.
// v8.19.87: la vista satelital deja elegir la capa: "Satélite (gratis, Esri)" o
//     "Mapbox HD" (si hay NEXT_PUBLIC_MAPBOX_TOKEN). El levantador decide cuál usar.
// v8.19.86: [Levantamientos · Fase 6 OPCIONAL] vista satelital con dibujo de áreas.
//     Capa satelital gratuita (Esri World Imagery, sin token ni dependencias nuevas);
//     dibujo de polígonos tocando vértices; área m² calculada (shoelace) y guardada en
//     metadata.poligonos. Botón "Vista satelital — áreas" (Opcional) en el detalle.
// v8.19.85: el Calendario de Levantamientos ahora también lee RECLAMACIONES (ámbar)
//     y permite agendarlas/reagendarlas. Migración 054 (reclamaciones.fecha_visita_
//     programada) + mapping/update en db.js. Aditivo.
// v8.19.84: [Levantamientos · Fase 5] vista Calendario de visitas. Cuarta vista del
//     módulo (Kanban·Lista·Calendario·Mapa): agenda mensual por fecha_visita_programada
//     coloreada por servicio, con agendar/reagendar/quitar y bandeja "Sin agendar".
//     Respeta los filtros. Migración 053 (fecha_visita_programada) + setter. Aditivo.
// v8.19.83: [Levantamientos · Fase 4] estimación / cotización preliminar. Toma el m²
//     de las áreas + materiales de puntos singulares, precio/m² por línea (editable) y
//     mano de obra → rango monto_estimado_min/max (se guarda en el levantamiento).
//     Componente EstimacionLevantamiento + botón en el detalle del sitio. Aditivo.
// v8.19.82: [Levantamientos · Fase 3] puntos singulares interactivos — marcar
//     bache/AC/desagüe/junta/etc. sobre la foto (pin x,y), leyenda con conteo y
//     estimación automática de materiales adicionales. Tabla surveys.puntos_singulares
//     (mig. 052) + componente PuntosSingulares + botón en el detalle del sitio. Aditivo.
// v8.19.81: [Levantamientos · Fase 2] completitud + regla de cierre. % en vivo en la
//     captura (barra en header + footer), bloqueo de "Cerrar levantamiento" si faltan
//     campos obligatorios o mínimos de fotos (con escape "Cerrar igual" justificado).
//     Persiste porcentaje_completitud al cerrar. Migración 051 (metadata + %). Aditivo.
// v8.19.80: [Levantamientos · Fase 1] plantillas que faltaban — Pulido de Concreto
//     y Reparación Estructural (checklists del brief). Migración 050, aditivo.
// v8.19.79: Hub "Ubicaciones" — unifica TODAS las localidades (cliente_ubicaciones)
//     tengan levantamiento, proyecto, garantía, mantenimiento o reclamación. Lista +
//     Mapa + filtros por actividad + búsqueda; ficha 360 por localidad con todas las
//     secciones. En menú OPERACIÓN, junto a Clientes.
// v8.19.78: botón "Volver" en el modal de Accesos y credenciales (regresa a la
//     ficha de la persona, no solo cerrar).
// v8.19.77: documentos de cumplimiento del Personal. Carta bancaria OBLIGATORIA
//     para registrar cuenta de banco (exigida en el onboarding y subible en el
//     perfil). Papel de buena conducta exigido a operarios. Badges "⚠ Docs" en la
//     lista y aviso en la ficha de la persona. Migración 049.
// v8.19.76: Personal más robusto con datos RR.HH. de Odoo — puesto, departamento,
//     gerente (+ cédula/fecha nac/foto/teléfono/email que ya existían). Campos
//     editables en el form y visibles en la ficha. Migración 048. Enriquecido en
//     LOCAL desde Odoo (27/53 calzan). Solo estructura+datos locales, nada a prod.
// v8.19.75: la ficha de persona muestra un resumen rápido arriba de los botones
//     (proyectos activos / total, ayudantes si es maestro, chips de login y
//     habilitaciones: Levantamientos / Caja chica / Audio IA).
// v8.19.74: Personal — al hacer click en una persona se abre su ficha con todas
//     las acciones adentro (editar, perfil, experiencia, capacidades, accesos,
//     activar, eliminar). En la lista solo quedan los "anuncios" (badges Sin app /
//     Invitado y el botón Activar). Filas más limpias.
// v8.19.73: "Mis asignaciones" también para supervisores (incluye los proyectos
//     donde el usuario es supervisor, además de maestro/ayudante).
// v8.19.72: Vista del maestro "Mis asignaciones" — proyectos + levantamientos +
//     reclamaciones asignadas, con capas que se muestran/ocultan en el mapa y lista
//     con detalle. Levantamientos: campo y badge de ESCALERA (no / normal / larga
//     para subir) visible en lista, kanban, detalle y vista del maestro. Reclamaciones:
//     captura/visualización de "qué y cuándo se hizo" (trabajo_realizado + fecha).
//     Migración 047 (surveys.projects.requiere_escalera, reclamaciones.trabajo_realizado).
// v8.19.71: Levantamientos y Reclamaciones — barra de filtros que aplica a TODAS
//     las vistas (Kanban/Lista/Mapa) y selector "Agrupar por" multidimensional en
//     la Lista. Levantamientos: filtros servicio/empresa/estado/levantador, agrupar
//     por estado/servicio/empresa/levantador. Reclamaciones: filtros estado/
//     severidad/canal, agrupar por estado/severidad/canal/cliente. Contador "N de M"
//     y botón Limpiar.
// v8.19.70: Tipos de garantía + servicios de mantenimiento vendibles
//     (lib/garantiasCatalogo.js). Al cerrar el proyecto se elige el TIPO de
//     garantía (pre-seleccionado por el sistema) que autocompleta duración,
//     inspección obligatoria (por tipo) y cobertura/condición. Mantenimiento
//     obligatorio vencido => garantía SUSPENDIDA (se reactiva al realizarlo).
//     Módulo Garantías: ficha expandible con cobertura/condición y servicios
//     vendibles (ofrecer por WhatsApp). Migración 046 (garantias.tipo/condicion,
//     mantenimientos.obligatorio).
// v8.19.69: (LOCAL) Import de Odoo del flujo completo Cliente→Ubicación→Cotización→
//     Garantía→Mantenimiento. 40 clientes (7 demo con varios contactos + varias
//     direcciones de entrega + cotizaciones aprobadas → 30 garantías + 120
//     mantenimientos), 58 contactos, 74 ubicaciones. Los 59 proyectos locales
//     quedaron enlazados a su cliente (resuelto por referencia_odoo→SO→empresa,
//     deduplicado) y 35 con ubicación auto-asignada. Migración 045 (odoo refs).
//     UI: selector de Ubicación en el detalle del proyecto (asignar/crear).
// v8.19.68: Levantamientos y Reclamaciones — Kanban como vista principal. Vista Lista
//     ahora es tabla densa en desktop (máxima info por fila) + cards en mobile, con
//     toggle "Agrupar por estado" (usa el orden del pipeline de Odoo) y búsqueda.
// v8.19.67: Sidebar — Proyectos · Levantamientos · Reclamaciones agrupados juntos en
//     OPERACIÓN (Reclamaciones movida desde CONFIGURACIÓN). Garantías queda en CONFIG.
// v8.19.66: Reclamaciones — importadas de Odoo Helpdesk (194) con su etapa; Kanban
//     por etapa real del pipeline de reclamaciones (Customer Care). Levantamientos:
//     Kanban usa SOLO las etapas del equipo Levantamientos (ya no mezcla).
// v8.19.65: Kanban de levantamientos con etapas de Odoo en orden + habilitar
//     personal para levantamientos (toggle en perfil) + asignar levantador a un
//     levantamiento (migración 043). Levantamientos v8.19.64: 3 vistas Lista/Kanban/Mapa — Lista, Kanban (por estado del
//     pipeline) y Mapa (pines por ubicación de los sitios con GPS).
// v8.19.63: integración WhatsApp Cloud API (Meta) — lib/whatsapp.js (enviar texto/
//     plantilla) y webhook /api/whatsapp/webhook (verificación + recibir mensajes →
//     crea reclamación canal=whatsapp con match de cliente por teléfono + acuse).
// v8.19.62: Reclamaciones como MÓDULO propio (menú lateral), estilo Levantamientos:
//     Kanban (drag&drop por estado), Lista (con búsqueda), Mapa, ficha de detalle
//     y modal "Nueva reclamación" (cliente/ubicación/proyecto/severidad/canal).
//     Se quitó la pestaña duplicada de Garantías.
// v8.19.61: Garantías — pestaña "Reclamaciones" (todas, agrupadas por estado:
//     abiertas/en proceso/resueltas/cerradas/rechazadas) con avance de estado.
//     Antes solo se veían dentro del detalle de una ubicación.
// v8.19.60: detalle de ubicación = 360 de la localidad. Muestra levantamientos,
//     proyectos con sus áreas y CUÁNDO fueron intervenidas (de los reportes),
//     garantías, mantenimientos y RECLAMACIONES (tabla nueva, migración 042;
//     se puede abrir una reclamación desde ahí).
// v8.19.59: Garantías — vista de CALENDARIO por mes en Mantenimientos (toggle
//     Lista/Calendario). Grilla mensual con conteo por día (rojo=vencido,
//     ámbar=pendiente), navegación de mes, y lista del día/mes seleccionado.
// v8.19.58: Garantías — vistas adicionales: Por cliente, Por ubicación (con
//     detalle de la ubicación: garantías + mantenimientos + mini-mapa) y Mapa
//     (pines por ubicación coloreados por estado, click abre el detalle).
// v8.19.57: Garantías — al entregar (Recibido Conforme) se elige la DURACIÓN de
//     la garantía, la periodicidad de mantenimiento y la cobertura (override del
//     default del sistema). Vista de mantenimientos agrupada por urgencia
//     (Vencidos / Próximos 90 días / Más adelante) con cliente y proyecto reales.
// v8.19.56: fix garantías — la auto-creación ahora vive en db.cambiarEstadoProyecto
//     (cubre TODAS las rutas: Kanban, modal, detalle). Corrige columnas: el sistema
//     es sistema_id y su nombre vive en sistemas.data.nombre. Antes fallaba en
//     silencio y no creaba la garantía.
// v8.19.55: Módulo de Garantías + Mantenimientos (fase 1). Migración 041:
//     tablas garantias y mantenimientos + garantia_meses/mantenimiento_cada_meses
//     en sistemas. La garantía se crea sola al cerrar el proyecto (Recibido
//     Conforme); genera el calendario de mantenimientos según la frecuencia del
//     sistema. Nueva vista "Garantías": vigentes (por cliente/cotización, con
//     estado vigente/por_vencer/vencida) y agenda de "Próximos mantenimientos"
//     con recordatorio al cliente por WhatsApp y marcar realizado.
// v8.19.54: Cliente 360 (fase 1) — ubicaciones/localidades por cliente. Tabla
//     cliente_ubicaciones (migración 040) + proyectos.ubicacion_id + links en
//     surveys.sites para unificar. Helpers CRUD en db.js. En la ficha del cliente
//     ahora se pueden agregar/editar ubicaciones (con GPS por link de Maps/WhatsApp)
//     y se ve el conteo de proyectos por localidad. Base para importar de Odoo,
//     garantías, mantenimientos y reclamaciones por localidad.
// v8.19.53: check-in del levantamiento — al abrir, tras validar la ubicación, pide
//     de una vez la FOTO DE LA FACHADA (card destacada arriba) con opción "Subir
//     más tarde". La foto de fachada sale de la sección general y se captura en el
//     check-in (sin duplicarse). Si se difiere, queda un aviso de pendiente.
// v8.19.52: Levantamiento Impermeabilización v2 + validación de ubicación.
//     Template (migración 039): foto frontal obligatoria, superficies +Densglass
//     /Durock, "rodapié"→"antepecho" dentro de cada área (incluido/separado/altura),
//     patología "ramas de árboles", sistema propuesto opcional, y por área: A/C,
//     tinacos, cantidad y diámetro de desagües (para rejillas) + factor de
//     esponjamiento con foto de la cinta. Código: al abrir el levantamiento se
//     captura el GPS y se valida contra la ubicación que envió el cliente (banner).
// v8.19.51: fix — "Iniciar levantamiento" ya no bloquea si no se resuelve el
//     levantador. surveyor_id de la visita pasa a nullable (migración 038) y
//     crearVisita reintenta sin levantador si el FK a auth.users falla. La visita
//     se crea igual y el supervisor puede capturar.
// v8.19.50: Levantamiento simple — la ubicación ahora se toma del LINK que manda
//     el cliente (Google Maps o ubicación de WhatsApp): se pega el link y se
//     extraen las coordenadas (reusa expandirYExtraer, maneja links cortos). La
//     captura de GPS del técnico queda como opción secundaria.
// v8.19.49: Levantamientos — "Nuevo levantamiento" ahora es el flujo SIMPLE
//     (un techo): un modal de una pantalla crea proyecto + 1 sitio y entra
//     directo a capturar (con captura de GPS). El flujo multi-sitio (Banreservas)
//     pasa a un botón secundario "Multi-sitio". Refleja que el uso principal es
//     el levantamiento individual, no el corporativo.
// v8.19.48: Levantamientos — PDF AUTOCONTENIDO. Botón "Exportar PDF" en cada
//     levantamiento realizado (SurveySiteDetail) → genera un documento con
//     portada, resumen (m²/items/fotos), fotos panorámicas, secciones generales,
//     bloques repetibles (secciones/patologías/puntos singulares con sus fotos y
//     medidas) y notas. Vía window.print() (el usuario guarda como PDF). La meta:
//     que un técnico ejecute la obra solo con este PDF, sin llamar a nadie.
// v8.19.47: Levantamientos — nueva plantilla de checklist de IMPERMEABILIZACIÓN
//     (migración 037, service_line=waterproofing). Reusa el motor de surveys
//     existente: 6 secciones (techo, logística, corporativo, secciones repetibles,
//     patologías con foto obligatoria, puntos singulares). Aparece sola al crear
//     un levantamiento. Primer paso del módulo de levantamientos por servicio.
// v8.19.46: el comprobante de la entrega queda visible/abrible desde la entrada
//     (botón 👁 en la fila + click en la entrega abre la foto), igual que las
//     facturas en los gastos.
// v8.19.45: Caja Chica — las ENTREGAS de dinero ahora exigen comprobante de pago
//     bancario. La IA (nueva ruta /api/caja-chica/parse-comprobante) lee el
//     comprobante y extrae monto, fecha del pago, banco y referencia, y
//     autocompleta el formulario. Alerta si el monto escrito no coincide con el
//     leído. Excepción permitida solo con justificación (queda marcada para
//     auditoría). El comprobante se adjunta a la entrega (foto + datosIA).
//     Evita inventar "entradas" de dinero para cuadrar la caja. Sin migraciones.
// v8.19.44: Galería — el buscador ahora también encuentra fotos por nombre de
//     sistema (primario del proyecto y el de cada área), además de cotización,
//     cliente y referencia.
// v8.19.43: barrido final de redondeo — TODOS los modales (paneles border-2 y
//     border-zinc-700), surveys, onboarding y sub-cards restantes. La app queda
//     consistentemente redondeada de punta a punta. Solo estética.
// v8.19.42: modernización de listas en app/page.jsx — Kanban (tarjetas y
//     columnas con franja redondeada), lista de Personal, Clientes, Categorías
//     y demás cards/modales redondeados (272 contenedores). Solo estética.
// v8.19.41: pulido visual — KPI cards (tabs) y hero cards del dashboard con
//     esquinas redondeadas, sombra de profundidad y número más prominente.
// v8.19.40: Bandeja de Caja Chica modernizada (tarjetas de pendientes y badges
//     ST/Prouco ahora redondeados) + FIX de bug pre-existente: el gráfico
//     "Gastos por semana" no dibujaba las barras (las columnas tomaban altura
//     por contenido por el flex items-end; ahora h-full les da altura real).
// v8.19.39: densificación — footers de TOTALES por columna en tablas desktop:
//     Caja Chica (Movimientos: Σ monto + entregado/gastado) y Nómina (DetalleCorte
//     Por Persona y Por Proyecto: días, m², otros, adelantos, total). Solo lectura,
//     additivo — no altera filtros, sort, edición inline ni ninguna función.
// v8.19.38: 2da pasada de modernización, foco Caja Chica. Redondeo por defecto
//     (CSS base) de botones/inputs/selects en toda la app + transición suave.
//     Pills de estado convertidos en pastillas (rounded-full), popovers y cajas
//     de avatar redondeados. Solo estética — ninguna función alterada.
// v8.19.37: modernización visual (solo estética, sin tocar funciones) —
//     esquinas redondeadas (rounded-card) en tarjetas, tablas, inputs y el
//     toggle de densidad en Caja Chica, Nómina, tabs de proyecto, Propiedades
//     y Dashboard. Conserva todas las funciones (column picker, edición inline,
//     sort, filtros, aprobar/rechazar, visor de factura, etc.).
// v8.19.36: [PROTOTIPO] densificación de listas para desktop + primeros tokens
//     de diseño. Lista de Proyectos: nueva columna "Empresa" (badge ST/Prouco),
//     contacto como subtítulo del cliente, y barra de avance inline con número.
//     Nuevos: tailwind tokens (brand/surface/state, rounded-card) y kit ui Badge.
// v8.19.35: TabAvance — sub-áreas anidadas.
//   • Nuevo botón "+ Sub-área" (cyan) en cada zona del tab Avance.
//   • Modal acepta `padreArea`: nombre/m² libres, sistema hereda del padre.
//   • Almacenamiento: cada área ahora puede tener `padreId` apuntando al padre.
//   • Render recursivo (RenderGrupos + GrupoArea) con sangría visual y
//     borde izquierdo por nivel. Sin límite de profundidad.
//   • Header del padre muestra badge "N sub-áreas" cuando tiene hijos.
//   • Botón "+ Otro sistema aquí" (rojo) sigue funcionando en cada nivel.
// v8.19.34: dos mejoras —
//   • TabAvance: las áreas con el MISMO nombre (creadas vía "otro sistema
//     aquí") ahora se agrupan en UNA sola tarjeta colapsable. Header con
//     mini-donut del avance promedio + "2 sistemas" + producción/contrato
//     total. Al expandir: secciones separadas por sistema con sus barras de
//     tareas. Colapsado deja visible el % promedio.
//   • GaleriaGlobal: mismo lightbox tipo carrete que TabFotos (←/→ flechas,
//     teclado, swipe, contador "X / N", wrap-around).
// v8.19.33: TabFotos — lightbox tipo carrete. Al abrir una foto puedes
//   navegar entre todas sin cerrar:
//   • Flechas ← / → en el modal (con animación en hover).
//   • Teclas ← → del teclado + Esc para cerrar.
//   • Swipe izq/der en móvil (>50px de desplazamiento).
//   • Contador "3 / 12" arriba a la derecha.
//   • Wrap-around: al final de la lista vuelve a la primera.
//   • Hint visible en desktop "← → para navegar · Esc para cerrar".
// v8.19.32: TabCosto — rediseño limpio con secciones colapsables.
//   • Materiales (envíos) — expand muestra lista: nombre, cantidad, costo
//     unitario, subtotal — ordenado por mayor gasto.
//   • Mano de obra — total + nota de "aprox" mientras no integremos cortes.
//   • Caja chica del proyecto AUTO-CLASIFICADA por keywords en:
//     🍽️ Dieta · 🚛 Transporte · 🏨 Hospedaje · 🛠️ Materiales extra · 📋 Otros
//     Cada categoría expand muestra fecha · concepto · monto.
//   • Resumen arriba (Contrato · Costo real · Margen real · Objetivo) usa el
//     NUEVO totalReal = materiales + MO + caja chica (sin doble-count de
//     dieta vía calcDieta).
//   • Footer claro: "auto-clasificación por keywords, MO real próximamente".
// v8.19.31: TabCosto — quitada la columna "Est." (estimado teórico) y los
//   KPIs derivados (Costo teórico, Margen teórico). El cuadro ahora muestra
//   solo cifras reales:
//   • Resumen: Contrato · Costo real · Margen real · Objetivo
//   • Tabla: Concepto + Real (con sub-explicación de la fuente).
//   Los estimados regresan cuando el cálculo sea confiable.
// v8.19.30: Hero "Corte en curso" — cards de Maestros y Proyectos clickeables.
//   • Click en un MAESTRO → abre DetalleCorte en vista "Por persona" con esa
//     persona pre-expandida (vista_inicial_aplicada via useEffect).
//   • Click en un PROYECTO → onVerProyecto(proy, 'mdo') para ajustar el
//     método de pago / costos en Mano de Obra.
//   • "Volver" desde el detalle regresa al hero (corteVisto=null restaura
//     VistaNomina con el dashboard intacto).
//   • Indicador "→" naranja en hover + tooltip en cada card.
// v8.19.29: dos mejoras —
//   • TabManoDeObra: cuando el modo es "Por día", muestra el personal asignado
//     (supervisor, maestro, maestros de área y ayudantes) con sus costos por
//     día configurados. Inline-editable por admin: click → input → Enter
//     guarda con db.guardarCostoDia. Marca en amarillo a los que faltan.
//   • Navegación con stack — el botón "Volver" regresa a la pantalla
//     anterior real (Nómina → proyecto → Volver te devuelve a Nómina), no
//     siempre al dashboard. Implementado con pilaNav en app/page.jsx +
//     helpers navegarA(vista, opts) y volverAtras().
// v8.19.28: TabManoDeObra — el banner "Modo de pago" es editable INLINE por
//   admin. Click → dropdown con las 4 opciones (Por día · m² fijo · m² por
//   tarea · Tarea) → confirmar → guarda con db.actualizarProyecto y refresca.
//   Antes solo se podía cambiar desde "Editar proyecto". Útil para corregir
//   on-the-fly cuando se ve que el cálculo de nómina sale raro.
// v8.19.27: Detalle de corte — los nombres de proyecto son clickeables:
//   • Por persona (expand): "ST-C5509 · CLUB RESIDENCIAL → " abre el proyecto.
//   • Por proyecto (tabla principal): nombre del proyecto en cada fila.
//   onVerProyecto se propaga VistaNomina → DetalleCorte, abre el proyecto en
//   tab 'avance'. Tooltip + flecha en hover.
// v8.19.26: Nómina — banner "proyectos sin costos por día" ahora es accionable.
//   • Toggle (chevron) para expandir/colapsar la lista completa de proyectos.
//   • Cada proyecto es un botón que abre el proyecto directo en el tab
//     "Mano de Obra" (donde se configura el costo por día por persona).
//   • Atajo "+N más" colapsado.
// v8.19.25: TabAvance — dos botones admin:
//   • "+ Nueva área" arriba: crea un área nueva (nombre, m², sistema).
//   • "+ Otro sistema aquí" dentro de cada card de área: crea un trabajo
//     adicional sobre la MISMA área (clona nombre+m², solo cambia sistema).
//   Útil cuando una zona física necesita más de un sistema (ej. limpieza y
//   bote + lona asfáltica sobre el mismo techo).
//   Modal único `ModalNuevaArea` que cubre ambos flujos. Persiste vía
//   db.actualizarProyecto y refresca data global con onRecargar.
// v8.19.24: TabManoDeObra — el KPI "m² Ejecutados" y la barra "Pagado vs
//   ejecutado" ahora usan m2EfectivoPonderado para CUALQUIER modo de pago
//   (antes solo aplicaba a m²_fijo). Refleja el progreso físico real del
//   sistema, sin importar cómo se paga. Fallback al m2Producidos si el
//   proyecto no tiene áreas con m² (no hay "% del proyecto" calculable).
// v8.19.23: nómina — en el drill-down "Por persona" del corte:
//   • Debajo del nombre del proyecto se muestra "Sistema: <nombre>".
//   • La columna "Precio acordado" es editable INLINE — solo para usuarios
//     con rol 'owner'. Soporta m²_fijo (proyecto.precioM2FijoMaestro) y día
//     (costos_dia_proyecto por persona × proyecto). Enter guarda, Esc cancela.
//   • Al guardar se refresca data global + se recomputa el corte (live total y
//     desglose).
// v8.19.22: TabManoDeObra del proyecto — usar m2EfectivoPonderado para el KPI
//   "m² Ejecutados" cuando el modo es m²_fijo (mismo principio que v8.19.21).
//   Antes mostraba la suma cruda de reportes y daba "627% del proyecto"
//   cuando un sistema con 5 pasos se reportaba sobre el mismo área. Ahora
//   refleja el área pintada equivalente al sistema completo (con peso
//   ponderado) + opcionalmente "Σ X reportados" si difiere.
// v8.19.21: nómina — mostrar m² EFECTIVOS, no la suma cruda.
//   `m2Producidos` es Σ m² de TODOS los reportes (puede sumar a 9320 m² si
//   se reportaron 5 pasos sobre 1486 m² físicos). Antes la UI mostraba ese
//   número y confundía. Ahora calcularDetalle expone también `m2Efectivo`
//   (= montoBase / precioFijo para m²_fijo, fallback a la suma para otros
//   modos). La columna m² muestra el efectivo arriba y "Σ X reportados" en
//   pequeño cuando difiere.
// v8.19.20: fix m²_fijo ponderado por peso de tarea + columna "Precio acordado".
// v8.19.20: nómina — fix crítico de cálculo m²_fijo + columna "Precio acordado".
//   ANTES: montoBase = m² × precioFijo (sin importar las tareas reportadas).
//     Si un avance reportaba 2 tareas sobre los mismos 100 m², se cobraba
//     2×100×precio = doble cobro. Y al reportar solo parte del sistema, se
//     cobraba el 100% del precio igual.
//   AHORA: para m²_fijo, montoBase = Σ (m²_tarea × precioFijo × peso_tarea/100).
//     El precio cubre el sistema COMPLETO; si se reporta parcial, se paga el
//     peso% de cada tarea. Fallback al cálculo viejo si el sistema no tiene
//     pesos definidos (back-compat).
//   También: nueva columna "Precio acordado" en el expand de "Por persona"
//   (RD$/m² para m²_fijo, RD$/día para día, "por paso" para m²/tarea).
// v8.19.19: toggle global "Mostrar Mi Producción" + widget MiProduccionCard.
//   - Migration 036 agrega config.mostrar_mi_produccion_nomina (boolean).
//   - VistaNomina (admin) tiene un toggle que la prende/apaga.
//   - Cuando está ON, los maestros ven MiProduccionCard arriba de
//     VistaMiProduccion y los admins arriba del Dashboard. Muestra el
//     acumulado del corte abierto (días, m², monto) con desglose por
//     proyecto y mini-barras. Usa la misma calcularDetalle del nómina.
//   - `calcularDetalle` ahora se exporta desde VistaNomina.
// v8.19.18: nómina — redesign completo de VistaNomina y DetalleCorte.
//   • Hero "Corte en curso" grande con desglose live: top maestros, top
//     proyectos (con barras), progreso del periodo (días).
//   • Banner accionable si hay proyectos sin costos por día configurados.
//   • Histórico (4 stats + 3 tops) colapsado detrás de un acordeón.
//   • Filtros rápidos en pills (Todo · Corte actual · Mes · Año).
//   • Lista de cortes: cards en móvil, TABLA densa en desktop con badges de
//     estado, mini-barras de monto y eliminar inline.
//   • DetalleCorte: "Por persona" y "Por proyecto" responsive (cards móvil +
//     tablas desktop con expand row). Modo de pago con chips de color.
//   • SistemaPasosBreakdown ahora vive dentro del expand row de "Por proyecto".
//   • Sticky bottom bar con el total del corte siempre visible al scrollear.
//   • Helpers reusables: ModoBadge, EstadoBadge, MiniBar, diasEntre.
// v8.19.17: nómina — en DetalleCorte (vista "Por proyecto") cada tarjeta tiene
//   ahora un acordeón "Sistema y pasos" que muestra el sistema aplicado, los
//   pasos (tareas con peso) y el precio por m² al maestro según el modo de
//   pago del proyecto. Da trazabilidad de cómo se arma el monto del recibo.
// v8.19.16: nómina — live total del corte abierto.
//   Antes el dashboard solo mostraba c.totalMonto (persistido al cerrar), por
//   eso los cortes abiertos salían en RD$ 0. Ahora, para cada corte abierto se
//   recomputa el monto en vivo con jornadas+avances+ajustes del periodo (la
//   misma función calcularDetalle del DetalleCorte, movida a nivel de módulo).
//   Nuevo banner "Corte en curso" muestra el acumulado, y la lista de cortes
//   pinta el live total en naranja para los abiertos. Helper nuevo:
//   db.listarJornadasEnRango(desde, hasta).
// v8.19.15: banner global de entorno controlado por NEXT_PUBLIC_ENV_LABEL.
//   Si la var existe, layout renderiza una franja amarilla arriba/centrada
//   ("⚠ Base de datos de pruebas ⚠"). En prod la var no existe → no se
//   muestra. Útil para no confundir local/preview con producción.
// v8.19.14: surveys — nueva vista de SOLO LECTURA "Levantamiento realizado" en
//   SurveySiteDetail. Lista las visitas del site y, por cada una, las áreas
//   agrupadas por piso (block_id) con subtotales y total de m² pared/techo, y
//   marca las áreas "por verificar". Antes el módulo solo permitía capturar,
//   no consultar lo capturado (no había pantalla para ver visitas/áreas).
// v8.19.13: fix historial de asistencia (TabAsistencia) — antes contaba SOLO
//   check-ins GPS e ignoraba las jornadas (personasPresentesIds), por eso salía
//   en 0 aunque hubiera gente. Ahora la presencia por día = unión jornadas +
//   check-ins: "Días trabajados", nueva métrica "Asistencias" (persona·día),
//   conteo de personas por día en el calendario, marca de día doble (2×), y el
//   detalle del día lista a los presentes de la jornada (no solo los de GPS).
//   Además: removida rama muerta `tab === 'jornada'` en app/page.jsx
//   (renderizaba TabAsistencia pero no tenía botón ni nada la activaba).
// v8.19.12: surveys — (1) FIX prod: surveys.* tenía RLS ON solo para
//   authenticated, pero los users usan anon key sin sesión → módulo salía VACÍO.
//   migration 035 alinea surveys con public.* (RLS off + grants anon + storage).
//   (2) rename completo "Nuevo proyecto" → "Nuevo levantamiento".
// v8.19.11: defensa en profundidad — imposible crear ajuste sin signo válido.
//   1. lib/db.js crearMovimientoCajaChica: throw si tipo='ajuste' sin
//      signoAjuste en {-1, +1}. Mensaje sugiere usar tipo='gasto_factura'
//      con sin_factura para casos comunes.
//   2. migrations/034: CHECK constraint en caja_chica_movimientos que
//      rechaza tipo='ajuste' con signo_ajuste NULL/0/cualquier ≠ ±1.
//      Probado: NULL ❌, 0 ❌, -1 ✓, +1 ✓.
//   Aplicado a prod fuera de banda.
// v8.19.10: rol 'owner' (super-admin) + "Ajuste contable" restringido.
// v8.19.10: rol 'owner' (super-admin) + "Ajuste contable" restringido.
//   - Nuevo rol 'owner' agregado al array roles de Leonardo Henriquez
//     (tel 8093837444) directamente en prod.
//   - ModalCrearGastoAdmin: opción "Ajuste contable" SOLO visible si
//     el usuario tiene rol 'owner'. Los otros admins ven solo "Gasto
//     (con o sin factura)" — usan el toggle "Sin factura" existente.
//   - Aviso amarillo cuando se elige Ajuste contable: "usa esto SOLO
//     para correcciones de saldo (errores tipeo, cuadre fin de mes)".
//   - Data fix: 169 ajustes históricos mal-grabados (Osman, Juan Carlos
//     Montero, etc., creados con tipo='ajuste'+signo+1) migrados a
//     tipo='gasto_factura' con datos_ia.sin_factura=true. Saldos
//     ahora restan correctamente. RD\$248,089 corregidos.
// v8.19.9: fix Caja Chica — "Ajuste manual" sumaba en vez de restar.
// v8.19.0: módulo Levantamientos en sitio — schema (PR 3A.1).
//   - Nuevo schema aislado `surveys.*` con 6 tablas:
//     templates, projects, sites, visits, areas, photos.
//   - Enums: service_line, company, project_status, site_status.
//   - Triggers: updated_at + cálculo automático de duración de visita.
//   - RLS HABILITADA en surveys.* (independiente del estado en public.*).
//     Reusa los helpers personal_id_from_auth y persona_tiene_rol (PR 2A).
//   - Storage bucket `surveys-photos` (privado) con policies SELECT/INSERT
//     authenticated + UPDATE/DELETE solo admin.
//   - Adaptaciones vs paquete original: mantiene auth.users(id) UUID porque
//     el bridge personal.auth_user_id existe (PR 2A) y simplifica el flow.
//   - Sin frontend todavía. Eso es PR 3B.
// v8.18.1: fix z-index modales caja chica sobre sidebar
// v8.18.1: fix z-index modales caja chica (ModalGastosProyecto y
//   ModalFacturasProveedor estaban z-40, debajo de la sidebar z-50,
//   lo que cortaba el lado izquierdo del modal). Subidos a z-[60].
//   Bug visible al hacer click en una fila de "caja chica por proyecto".
// v8.18.0: PR 2F — fixes descubiertos en testing local de Fase 2.
//   - supabase/config.toml: [auth] enabled = true (era false desde PR 1.1,
//     incompatible con Fase 2 que requiere auth.users).
//   - supabase/seed.sql: SET search_path + INSERTs prefijados con `public.`
//     (el batch executor del CLI no preserva search_path entre statements);
//     columna contactos.rol → cargo (nombre real en prod); simplificado
//     quitando proyecto/caja_chica con columnas desactualizadas vs prod.
//   - scripts/backfill-auth-users.mjs: quitar refs a personal.archivado
//     (columna no existe en prod).
//   - app/api/auth/login/route.js: idem.
//   - app/api/webauthn/login-finish/route.js: idem.
//   - migrations/027_rls_caja_chica.sql: envolver TODA la lógica de
//     caja_chica_historiales en DO IF EXISTS (la tabla no existe en prod;
//     la VIEW caja_chica_saldos la reemplaza y no requiere RLS propia).
// v8.17.99: Cleanup Fase 2 (PR 2E) — cierre del PR plan.
// v8.17.99: Cleanup Fase 2 (PR 2E) — cierre del PR plan.
//   - scripts/verify-fase2-deploy.mjs: verificación post-deploy.
//     Reporta cuántas personas tienen auth_user_id, qué helper functions
//     están instaladas, qué tablas existen y son accesibles vía service role.
//   - docs/PLAN-FASE2-AUTH-RLS.md actualizado con checklist marcado de
//     PR 2A-2D como hechos.
//   - docs/DESARROLLO.md con el flujo completo de aplicación.
//   - NO hacemos cleanup destructivo (quitar localStorage, etc.) en este PR.
//     Eso requiere que TODOS los users hayan re-logueado con sesión
//     Supabase activa — queda para PR 2F futuro tras periodo de
//     observación en prod.
// v8.17.98: Storage policies endurecidas (PR 2D de Fase 2).
// v8.17.98: Storage policies endurecidas (PR 2D de Fase 2).
//   - migrations/030_storage_policies_endurecidas.sql cubre 3 buckets:
//     caja-chica-facturas, personal-fotos, proyecto-archivos.
//   - SELECT/INSERT: abiertos a anon + authenticated (preserva uploads
//     desde cámara durante transición sin sesión Supabase). La barrera
//     real de visibilidad está en las RLS de las tablas (movimientos,
//     personal, proyectos) — si el user no puede ver el row, no obtiene
//     el foto_path.
//   - UPDATE: solo admin + supervisor.
//   - DELETE: solo admin.
//   - Defensa principal contra borrado accidental de evidencia.
//   - Endurecimiento futuro (migrar paths a auth.uid() en primer segmento)
//     queda para PR 2E o posterior.
//   - Pre-requisitos: 023-029 + backfill + PR 2B desplegado.
// v8.17.97: RLS resto de tablas (PR 2C.6 de Fase 2) — cierre del ciclo RLS.
// v8.17.97: RLS resto de tablas (PR 2C.6 de Fase 2) — CIERRA el ciclo de RLS.
//   - migrations/029_rls_resto.sql cubre:
//     * Cascada de proyecto (cubicaciones, proyecto_archivos,
//       proyecto_contactos, avances_unidades) — vía puede_ver_proyecto().
//     * estadias_empresa: admin / dueño / supervisor.
//     * propiedades_empresa: catálogo (SELECT todos, mods admin).
//     * odoo_cotizaciones_ocultas: admin only.
//     * personal_acceso_cliente / personal_accesos_log: admin + dueño.
//     * audit_logs: INSERT anon+authenticated, SELECT admin, inmutable.
//     * sistemas / categorias_sistemas / config / config_dieta: catálogos
//       (SELECT abierto, mods admin).
//   - Toda tabla creada por migrations 001-022 queda cubierta por RLS.
//   - Sin cambios de aplicación.
//   - Pre-requisitos: 023-028 + backfill + PR 2B desplegado.
// v8.17.96: RLS proyectos + derivadas (PR 2C.5 de Fase 2).
// v8.17.96: RLS proyectos + derivadas (PR 2C.5 de Fase 2).
//   - migrations/028_rls_proyectos_y_derivadas.sql:
//     * Nueva función public.puede_ver_proyecto(text) — encapsula la
//       lógica de visibilidad (admin / supervisor / maestro / ayudante).
//     * proyectos: SELECT vía puede_ver_proyecto. INSERT/DELETE admin.
//       UPDATE admin + supervisor del proyecto.
//     * reportes, envios, jornadas: SELECT/INSERT/UPDATE vía
//       puede_ver_proyecto. DELETE admin. Envios INSERT/UPDATE solo
//       admin + supervisor (no maestro).
//     * ajustes_nomina + detalle_nomina: solo admin + supervisor del
//       proyecto (info financiera, no maestro/ayudante).
//   - Sin cambios de aplicación.
//   - Pre-requisitos: 023-027 + backfill + PR 2B desplegado.
// v8.17.95: RLS caja chica (PR 2C.4 de Fase 2).
// v8.17.95: RLS caja chica (PR 2C.4 de Fase 2).
//   - migrations/027_rls_caja_chica.sql:
//     * caja_chica_movimientos — admin / dueño / supervisor del proyecto ven
//       y mutan. DELETE solo admin.
//     * caja_chica_proveedores — catálogo: SELECT todos autenticados,
//       INSERT/UPDATE admin+supervisor, DELETE admin.
//     * caja_chica_historiales (si la tabla existe) — append-only. SELECT
//       igual que movimientos. INSERT admin+supervisor. Sin UPDATE/DELETE
//       policies → bloqueado por default.
//   - Storage del bucket caja-chica-facturas se trata en PR 2D.
//   - Sin cambios de aplicación.
//   - Pre-requisitos: 023-026 + backfill + PR 2B desplegado + users con sesión.
// v8.17.94: RLS personal (PR 2C.3 de Fase 2).
// v8.17.94: RLS personal (PR 2C.3 de Fase 2).
//   - migrations/026_rls_personal.sql:
//     * SELECT permissive (anon + authenticated). Status quo de
//       visibilidad — loadAllData y muchas pantallas dependen de tener
//       la lista completa. Refactor a endpoints per-feature queda para
//       un PR posterior; por ahora cerramos solo mutaciones.
//     * INSERT solo admin.
//     * UPDATE admin O id = personal_id_from_auth() — habilita
//       guardarPerfil y completarOnboarding cuando un user edita lo suyo.
//     * DELETE solo admin.
//   - Sin cambios de aplicación. Las queries client-side siguen igual.
//   - Pre-requisitos: backfill corrido + sesión Supabase activa (PR 2B).
//     Sin sesión, los UPDATE del propio perfil fallarán (caen fuera de
//     admin Y de id=personal_id_from_auth() porque auth.uid()=null).
// v8.17.93: RLS catálogos públicos (PR 2C.2 de Fase 2).
// v8.17.93: RLS catálogos públicos (PR 2C.2 de Fase 2).
//   - Tablas: permisos_roles, caja_chica_categorias.
//   - migrations/025_rls_catalogos.sql:
//     * ENABLE RLS.
//     * SELECT permissive (anon + authenticated) — catálogos no son sensibles
//       y se leen en loadAllData antes de que la sesión Supabase esté lista.
//     * INSERT/UPDATE/DELETE restringido a admin vía persona_tiene_rol.
//   - Sin cambios de aplicación — las queries cliente siguen igual.
//   - Reversible: ALTER TABLE ... DISABLE ROW LEVEL SECURITY + DROP POLICIES.
// v8.17.92: PRIMER paso de RLS gradual (PR 2C.1 de Fase 2).
//   - Tabla: webauthn_credentials.
//   - migrations/024_rls_webauthn_credentials.sql habilita RLS con
//     policies "dueño o admin" en SELECT/INSERT/UPDATE/DELETE.
//   - app/api/webauthn/register-finish y login-begin migrados de edge+anon
//     a node+service role. Combinado con login-finish (ya en service role
//     desde PR 2B), los 3 endpoints WebAuthn bypassean RLS → el flujo de
//     biometría no depende de sesión Supabase activa.
//   - Las queries client-side de lib/db.js (listarCredencialesPersona,
//     revocarCredencial, etc.) sí caen bajo RLS. Los users sin sesión
//     Supabase verán "Mis credenciales" vacía hasta re-loguear — degrada
//     una pantalla accesoria, no rompe el login.
//   - Pre-requisitos para aplicar: PR 2A migration + backfill + PR 2B deploy.
// v8.17.91: Login + WebAuthn emiten sesión Supabase (PR 2B de Fase 2).
//   - /api/auth/login: tras validar el PIN bcrypt, si la persona tiene
//     auth_user_id, llama auth.admin.generateLink({type:'magiclink'}) y
//     devuelve { persona, otp: { token_hash, type, email } }. Si no, solo
//     devuelve { persona } y el cliente sigue como en PR 2.
//   - /api/webauthn/login-finish: mismo patrón tras verificar la credencial.
//     Cambia a node runtime + service role (antes edge + anon).
//   - lib/db.js loginConTelefono + lib/biometria.js loginConBiometria llaman
//     aplicarSesionSupabaseSiAplica(otp) → supabase.auth.verifyOtp con
//     token_hash. Si verifyOtp falla, log warning pero el login continúa.
//   - lib/db.js exporta logout() — signOut + clear localStorage + clear
//     audit context. app/page.jsx onCerrarSesion ahora delega a db.logout().
//   - Defense in depth: el login NUNCA queda bloqueado por fallos en la
//     emisión de sesión. Funciona idéntico a PR 2 cuando hay fallback.
// v8.17.90: Bridge personal ↔ auth.users (PR 2A de Fase 2 Auth + RLS).
//   - Sin cambios funcionales todavía. Solo deja el terreno listo para que
//     PR 2B (login emite sesión Supabase) tenga contra qué autenticar.
//   - Migration 023_auth_users_bridge.sql:
//     * personal.auth_user_id UUID UNIQUE NULL → bridge a auth.users
//     * personal_id_from_auth() y persona_tiene_rol() — helpers SECURITY
//       DEFINER que las RLS policies de PR 2C+ van a usar.
//   - scripts/backfill-auth-users.mjs idempotente:
//     * Para cada personal activo sin auth_user_id, crea user en auth.users
//       vía Admin API (email sintético si no hay uno real) y vincula.
//     * Password aleatorio (24 chars). NUNCA se usa para login — PR 2B
//       emitirá sesión via Admin API tras validar el PIN bcrypt.
//   - El flujo de login del ERP SIGUE SIENDO el de PR 2 hash-pins. Este
//     PR no toca lib/db.js ni los endpoints /api/auth/*. Es schema-only +
//     backfill operacional.
// v8.17.89: Hashear PINs con bcrypt (Fase 1.3 de roadmap seguridad).
//   - Antes: lib/db.js loginConTelefono y cambiarPin escribían el PIN en
//     plaintext en la columna `personal.pin` desde el browser usando la
//     anon key. Cualquier cliente con esa key podía SELECT * y leer todos
//     los PINs.
//   - Ahora: 3 endpoints nuevos /api/auth/{login,cambiar-pin,invitar}
//     usan service role + bcrypt (cost 10). El cliente nunca recibe el
//     PIN (mapPersonaRow expone `tienePin` boolean en lugar de `pin`).
//   - lib/helpers/personas.js consolida normalizarTelefono + mapPersonaRow
//     compartidos entre lib/db.js y los endpoints.
//   - Migración: el endpoint /api/auth/login detecta PINs legacy (no
//     formato bcrypt) y los re-hashea on-the-fly al primer login válido.
//     scripts/hash-existing-pins.mjs corre una vez como paso operacional
//     para dejar prod limpio.
//   - supabase/seed.sql actualizado con hashes pre-computados. Los PINs
//     locales (1234 / 5678 / 4321) siguen funcionando igual.
//   - reemplazarPersonal ya NO escribe el campo `pin` en el bulk upsert.
//     Si admin teclea un PIN en el form, el frontend dispara cambiarPin
//     en un paso separado tras el upsert (server hashea).
// v8.17.88: Doc de backups corregida — PITR NO está incluido en Pro.
//   PITR es add-on \$100-400/mes según retención + requiere upgrade de compute size.
//   Decisión: seguimos con daily backups (gratis, 7d retención) + backup manual
//   pre-migración (gratis, 1 click). PITR queda para cuando haya cliente con SLA.
//   docs/DESARROLLO.md actualizado: secciones "Antes de mergear" (paso 5),
//   "Si algo sale mal" (paso 8), "Estrategia de backups y restauración",
//   y "¿Cuándo activar PITR?" reemplazan a la sección anterior que asumía
//   incorrectamente PITR-gratis.
// v8.17.87: Setup de desarrollo profesional (Fase 1.1 de roadmap seguridad).
//           NO cambia código de runtime, solo agrega infraestructura para
//           desarrollar sin afectar producción.
//   - supabase/config.toml: configuración de Supabase CLI para DB local Docker.
//   - supabase/seed.sql: datos sintéticos (admin/supervisor/maestros de prueba,
//     1 cliente, 1 sistema, 1 proyecto, 1 entrega de caja chica).
//   - supabase/migrations/.gitkeep: placeholder, baseline se genera localmente.
//   - docs/DESARROLLO.md: workflow completo (setup CLI, DB local, migrations,
//     backup PITR, restauración, convenciones).
//   - package.json: scripts db:start, db:stop, db:reset, db:dump:prod, db:diff.
//   - .gitignore: ignora artefactos del CLI + baseline.sql local.
//   - README.md: link a docs/DESARROLLO.md + estructura del proyecto actualizada.
//   - Decisión revisada: NO usar branch persistente de Supabase ($10/mes) por
//     ahora. La DB local Docker + Vercel preview deploys + backups Supabase Pro
//     cubren el caso sin costo extra. Si más adelante hay otro programador y
//     necesitamos staging compartido, lo retomamos.
// v8.17.86: Fix loop infinito de onboarding (Miguel Hernandez reportó verlo
//           cada vez que se logueaba aunque ya lo había completado).
//   - Causa: cache stale en el cliente (PWA o sesión de browser) mantenía
//     usuario.onboardingCompletado=false en state aunque la DB tuviera true.
//   - Fix defensivo: WizardOnboarding y PantallaCambiarPin hacen ahora un
//     re-fetch puntual contra DB al montar (db.obtenerEstadoOnboardingPersona).
//     Si la DB dice que ya está completo / PIN no es temporal, saltan
//     inmediatamente llamando onListo() sin renderizar el wizard/pantalla.
//   - Mientras verifica, muestra una pantalla neutra con spinner (evita
//     parpadeo del wizard si el guard va a saltarlo en ms).
//   - Audita el skip con accion='persona.wizard_skipped_guard' o
//     'persona.cambio_pin_skipped_guard' + metadata.userAgent, para tener
//     evidencia clara si vuelve a pasar.
//   - Cero migración, cero cambio en data flow normal.
// v8.17.85: Fix modales de caja chica que se recortaban a la izquierda.
//   - ModalGastosProyecto (drill-down de "Por Proyecto") y ModalFacturasProveedor
//     (lista de facturas de un RNC) usaban `position: fixed inset-0` adentro
//     del shell. Por algún containing block del layout (md:ml-60 + nested
//     stacking), el modal se renderizaba desplazado y cortado en la izquierda.
//   - Mismo problema y misma solución que la hover-card del Kanban (v8.17.77):
//     renderizar el modal con React.createPortal directo a document.body para
//     escapar del shell.
// v8.17.84: Categoría disponible para ajustes en Modal Nuevo Gasto Admin.
//   - Antes el select Categoría vivía dentro del bloque condicional
//     `tipo === 'gasto_factura'`. Al elegir "Ajuste manual" desaparecía y el
//     admin no podía categorizar el movimiento.
//   - Movido fuera del condicional. Mismo patrón que v8.17.80 hizo con el
//     campo Empresa receptora.
//   - Aplica para los 3 modos del admin: gasto con factura, gasto sin
//     factura (con sin_factura toggle), y ajuste manual.
//   - Categoría sigue opcional en la validación del admin (admin sabe lo
//     que hace); en la modal del maestro sigue obligatoria para sin
//     factura como hasta ahora.
// v8.17.83: Desglose por empresa para reembolso de caja chica.
//   - lib/helpers/cuadreCajaChica.js: calcDesgloseEmpresa(movimientos, monto)
//     agrupa los gastos aprobados (gasto_factura, dieta, hospedaje) del
//     titular por empresa receptora (super_techos / prouco / sin_asignar) y
//     calcula opcionalmente el aporte proporcional de cada empresa a un
//     monto de reembolso.
//   - Nuevo DesgloseEmpresaReembolso.jsx: componente compartido que muestra
//     el bruto + el aporte proporcional con colores semánticos.
//   - Solo visible en el modal "Entregar Caja Chica" (admin) — debajo del
//     saldo, tras seleccionar persona. Cuando hay monto, recalcula el
//     aporte proporcional de cada caja en vivo.
//     (Decisión: deja de aparecer en "Por Persona" expandida y en el PDF de
//     cuadre — solo el admin lo ve a la hora de pagar.)
// v8.17.82: Fix entrega de caja chica con saldo negativo.
//   - Antes el modal "Entregar Caja Chica" deshabilitaba el botón cuando el
//     titular tenía saldo negativo, con mensaje "debe dinero a la oficina"
//     (contabilísticamente al revés: saldo negativo = oficina le debe AL
//     titular, suele ocurrir cuando el titular adelantó dinero personal).
//   - Ahora se permite la entrega siempre (es exactamente lo que cuadra ese
//     desfasaje) y el banner cambia a informativo ámbar: "La oficina le debe
//     RD$X al titular. Esta entrega cuadra el saldo".
//   - "Saldo tras entrega" se muestra siempre con color verde/ámbar/rojo
//     según vuelva a positivo, siga negativo, o exceda el límite.
// v8.17.81: Bloquear creación de proyectos con referencia Odoo duplicada.
//   - lib/db.js buscarProyectoPorReferenciaOdoo(ref) → consulta existencia.
//   - lib/db.js crearProyecto ahora tira error si ya existe un proyecto con
//     esa referencia (incluye archivados). Última línea de defensa contra
//     duplicados (race conditions, scripts, etc).
//   - NuevoProyecto.jsx: chequeo client-side antes de submit usando la lista
//     de proyectos ya cargada en data. Alert detallada con el proyecto que
//     ya tiene esa ref.
//   - ModalImportarOdoo ya filtraba cotizaciones con refs existentes (sin
//     cambios).
// v8.17.80: Modal Nuevo Gasto Manual permite asignar empresa también en ajustes.
//   - Antes el select de Empresa receptora solo aparecía cuando tipo era
//     'gasto_factura'. Ahora está disponible para 'ajuste' también, así el
//     admin puede atribuir contablemente cualquier movimiento manual.
//   - Label adaptativo según el tipo ("Empresa receptora · ¿a nombre de
//     quién?" vs "Empresa que asume el gasto").
// v8.17.79: "Contrato" del proyecto prioriza valor cotizado.
//   - calcAvanceProyecto y calcAnalisisCosto: valor del contrato ahora es
//     proyecto.valorCotizacion (lo que firmó el cliente, ya sea desde Odoo
//     o desde el PDF) cuando está cargado. Fallback al cálculo derivado
//     m²×precio_sistema si no hay cotización.
//   - produccionRD se escala proporcionalmente para que avance% × contrato
//     siga cuadrando en el KPI del proyecto.
//   - NuevoProyecto: al subir un PDF, valorCotizacion se autocompleta con
//     result.total extraído por la IA. Admin puede editarlo antes de crear.
//   - ModalImportarOdoo ya guardaba cot.montoTotal en valorCotizacion (PR
//     v8.17.63), no necesita cambios.
//   - Afecta: KPI "Contrato" del proyecto, TabCosto (margen), PDF de
//     reporte de avance.
// v8.17.78: Importar Odoo — botón "ocultar" por cotización.
//   - Nueva tabla `odoo_cotizaciones_ocultas` (migración 022, PK=referencia).
//   - lib/db.js: listarCotizacionesOdooOcultas / ocultarCotizacionOdoo /
//     mostrarCotizacionOdoo.
//   - ModalImportarOdoo: botón 👁❌ por fila → prompt motivo → upsert en DB.
//     Header muestra "X ocultas" con link para mostrarlas. En modo "ver
//     ocultas" cada fila tiene un botón restaurar (RotateCcw).
//   - Caso de uso: pedidos de venta de materiales que no son obras se
//     marcan una vez y no vuelven a aparecer en el modal.
// v8.17.77: Fixes adicionales del Kanban rediseñado.
//   - Hover-card renderizada con React.createPortal directo a document.body
//     para escapar de cualquier stacking context que la dejaba detrás de la
//     columna siguiente. El position:fixed del PR anterior no alcanzaba.
//   - Vuelta al texto "👔 supervisor · 🔨 maestro" (first-name) en la card.
//     Los avatares 5×5 introducidos en v8.17.75 no se distinguían bien.
//   - AvatarMini eliminado (ya no se usa en ningún lado).
// v8.17.76: Fixes del Kanban rediseñado.
//   - "Mostrar columnas vacías" pasa a ser el default (antes ocultaba). Así
//     Planificado/Parado siguen visibles aunque no tengan proyectos, y el
//     workflow se lee en orden. Toggle sigue disponible.
//   - Hover-card de la card usa ahora position:fixed con getBoundingClientRect
//     (auto-flip izquierda/derecha + clamp vertical). Antes quedaba clipeada
//     por el overflow-x-auto del contenedor del kanban, escondiéndose detrás
//     de la columna siguiente.
// v8.17.75: Kanban de proyectos rediseñado.
//   - Toolbar tipo Odoo: buscador + chips de filtro (empresa, supervisor,
//     mis proyectos) + dropdown Agrupar por (estado/supervisor/empresa/
//     sistema) + densidad + ocultar columnas vacías.
//   - Headers de columna con franja de color del estado + total RD$ sumado.
//   - Cards rediseñadas: borde lateral con color de empresa ejecutora,
//     avatar mini de supervisor+maestro, progress bar inline (no solo donut),
//     badge días con semáforo, cluster de alertas (📍 location, ⏱ retraso,
//     💸 sobre presupuesto, ☎ contacto).
//   - Hover-card flotante con detalle completo del proyecto sin tener que
//     abrirlo (m² · sistema · fechas · avance · cubicado vs cotizado).
//   - Drop con toast (en vez de alert nativo) + transición CSS suave + drop
//     zone highlight con ring del color de la columna.
// v8.17.74: Bandeja "tipo Odoo" + drill-down por proyecto + sort por fechas.
//   - Bandeja: dropdown "Agrupar por" (persona/proyecto/categoría/empresa/sin
//     agrupar) + filtros (proyecto, categoría) con chips activos. Default
//     mantiene grouping por persona.
//   - Por Proyecto: click en una fila abre ModalGastosProyecto con todos los
//     gastos del proyecto, agrupados por categoría (cards clickeables para
//     filtrar) + tabla detallada (desktop) / cards (mobile). Click en un
//     movimiento abre ModalDetalleMovimiento.
//   - Movimientos: columna nueva "Aprobado el" (aprobadoAt). Sort habilitado
//     en "Creado", "Aprobado el" y "Categoría". El picker de columnas ya tenía
//     "Creado el"; ahora se agrega "Aprobado el".
// v8.17.73: Vista de proveedores muestra facturas + tabla en desktop.
//   - Nuevo ModalFacturasProveedor: lista todas las gasto_factura del RNC del
//     proveedor (tabla desktop, cards mobile). Click en una fila → abre el
//     detalle del movimiento.
//   - VistaProveedoresCajaChica en desktop ahora es tabla (cols: proveedor,
//     RNC, categoría, # facturas, total, última, acciones). Mobile mantiene
//     las cards con densidad ajustable.
//   - lib/db.js listarMovimientosCajaChica acepta filtro `rnc`.
// v8.17.72: Fix 504 Gateway Timeout al subir cotización PDF.
//   - /api/extract-pdf ahora hace streaming: enables stream:true en Anthropic
//     y reenvía los text_delta como texto plano al cliente. Mientras hay bytes
//     fluyendo, el gateway de Vercel no corta con 504.
//   - lib/helpers/pdf.js extraerPDF lee el body como stream, concatena, parsea
//     JSON al final.
// v8.17.71: Fix validación de contacto al cambiar estado a Planificado.
//   - validarRequisitosCambioEstado ahora acepta también los campos legacy de
//     texto del contacto (contacto_cliente_nombre/telefono/email) además del FK
//     contacto_principal_id y la tabla proyecto_contactos.
//   - Proyectos viejos (pre-PR D) tienen el contacto solo en texto plano; el UI
//     los muestra como contacto válido pero la validación los rechazaba.
// v8.17.70: Admin puede convertir gasto a "sin factura" en modal de detalle.
//   - lib/db.js: nueva fn marcarMovimientoSinFactura(id, audit) que limpia
//     proveedor/RNC/NCF y pone datosIA.sin_factura=true. Audita el cambio.
//   - ModalDetalleMovimiento:
//     * Banner naranja sugerencia + CTA cuando no hay foto adjunta ni RNC
//       (caso típico: maestro subió en modal con factura algo informal).
//     * Link discreto debajo de RNC siempre disponible para el admin.
//     * Estado local refleja el cambio sin cerrar el modal → admin marca y
//       aprueba de seguido en una misma sesión.
//     * validarParaAprobar ya usa el sinFactura computado (incluye override).
// v8.17.69: Fix dropdown vacío de ProyectoSelector dentro de modales.
//   - El panel del dropdown ahora se renderiza con position:fixed anclado al rect
//     del botón trigger, calculado con getBoundingClientRect en open + scroll + resize.
//   - Antes quedaba clipped por padres con overflow-y-auto (ej: ModalCrearGastoAdmin
//     donde el dropdown de proyectos se veía vacío porque salía del viewport del modal).
//   - Auto-flip arriba si no hay espacio abajo.
// v8.17.68: PR K2 — modelo de cubicaciones mensuales.
//   - Migración 021: tabla `cubicaciones` + columnas en `proyectos`
//     (facturacion_por_cubicaciones, retencion_pct, proxima_cubicacion_fecha).
//   - lib/db.js: listarCubicaciones, crearCubicacion (auto-numera),
//     actualizarCubicacion, eliminarCubicacion. Mapeo en proyecto load.
//   - Sin UI todavía — K3 trae el modal + alerta visual.
// v8.17.67: PR K1 — auto-marcar proyecto facturado desde Odoo.
//   - lib/odoo.js: helper `buscarFacturasDeSO(referenciaOdoo)` que lee
//     account.move ligadas al sale.order. Filtra posted + out_invoice/refund.
//   - POST /api/odoo/sincronizar-factura: dado un proyectoId, busca facturas
//     y si encuentra alguna posted actualiza estado='facturado',
//     numero_factura, fecha_facturacion, monto_final_cubicado (suma).
//     Si hay múltiples facturas, numero_factura muestra la más reciente
//     con sufijo "+N" indicando cuántas más hay (cubicaciones mensuales).
//   - GET /api/cron/sync-facturas-odoo: protegido con CRON_SECRET, recorre
//     proyectos en estados pre-facturado y aplica la lógica anterior.
//     vercel.json: schedule "0 8 * * *" (diario 8am UTC ≈ 4am DR).
//   - UI TabInfo: botón "🔄 Sincronizar Odoo" (admin) cuando hay
//     referencia_odoo y el proyecto no está en facturado.
// v8.17.66: ModalImportarOdoo ahora usa `date_order` del Sale Order como
//           fecha de aprobación (antes ponía siempre la fecha de hoy).
//           Fallback a hoy si el SO no trae fecha.
// v8.17.65: PR J — Materiales en lista combinada del proyecto.
//   - ModalListaHerramientas se renombra conceptualmente a "Lista de obra"
//     con 2 tabs: Herramientas (cargado por sistema) + Materiales
//     (calculado con sistema.materiales[].rinde_m2 × m² del área).
//   - Materiales se agrupan por nombre, suman cantidades de todas las
//     áreas/sistemas, redondean al .01 superior, indican "modo_consumo"
//     (calculado/reportado).
//   - Botón "Enviar por WhatsApp" envía SOLO el tab activo (texto separado
//     para herramientas vs materiales).
//   - Botón en TabInfo cambia de "🔧 Herramientas" a "🔧 Lista de obra".
//   - Materiales con rinde_m2=0 muestran un warning "⚠ cargar en el sistema".
// v8.17.64: PR H — Gestión documental por proyecto.
//   - Migración 020: tabla `proyecto_archivos` (id, proyecto_id, tipo,
//     nombre, path, mime, tamano_bytes, vinculado_a, descripcion,
//     creado_por_id, created_at) + bucket Storage `proyecto-archivos`.
//   - db.subirArchivoProyecto / listarArchivosProyecto /
//     obtenerUrlArchivoProyecto / eliminarArchivoProyecto.
//   - Auto-upload de cotización: en NuevoProyecto el PDF original que se
//     procesa con IA ahora se guarda como tipo='cotizacion' (antes se
//     descartaba tras extraer datos).
//   - SeccionArchivosProyecto: nueva sección en TabInfo que lista los
//     archivos agrupados por tipo (cotización / envío de materiales /
//     reporte de avance / otro), permite descargar (URL firmada 1h),
//     eliminar (admin), y subir manual con dropdown de tipo.
//   - Para envíos y reportes el upload es MANUAL desde la sección
//     "Archivos" — no se tocaron los modales de esos flujos (evita
//     scope creep). Si más adelante quieren auto-upload ahí, se agrega.
// v8.17.63: PR G — Valor del proyecto desde cotización (Odoo) + cubicado final.
//   - Migración 019: columna `proyectos.valor_cotizacion numeric(14,2)`.
//     `monto_final_cubicado` ya existía.
//   - lib/odoo.js: ya capturaba `montoTotal`. ModalImportarOdoo ahora lo
//     manda como `valorCotizacion` en el payload de creación.
//   - lib/db.js: mapeo read/write de `valorCotizacion` y `montoFinalCubicado`.
//     Validación al pasar a 'facturado': requiere ambos valores cargados.
//   - UI ModalEditarProyecto: campos "Valor cotizado" + "Monto final cubicado".
//   - UI NuevoProyecto: campo "Valor cotizado" (autocompleta desde PDF/Odoo).
//   - UI lista/kanban: prioriza valorCotizacion > montoFinalCubicado > derivado.
//     Tag visual: "cot" (cotización), "cub" (cubicado), nada para derivado.
//     Tooltip con los 3 valores cuando difieren.
// v8.17.62: PR C — Listas de herramientas por sistema + envío WhatsApp.
//   - Sección "Herramientas necesarias" en EditorSistema (módulo Sistemas).
//     Persiste como `sistema.herramientas: [{id, nombre, cantidad, unidad, notas}]`
//     dentro del jsonb `data` de la tabla `sistemas`. Sin migración.
//   - ModalListaHerramientas: combina las listas de los sistemas usados por el
//     proyecto (areas.sistemaId + proyecto.sistema), suma cantidades por nombre
//     case-insensitive, permite editar antes de enviar.
//   - Botón "🔧 Herramientas" en el header del TabInfo (admin only).
//   - WhatsApp: link `wa.me/?text=...` con mensaje pre-armado. Sin API, sin
//     número específico — el usuario elige el grupo destino.
//   Scope reducido: solo herramientas. Materiales se calculan con las
//   fórmulas de rendimiento existentes en sistema.materiales. Servicios
//   extra (limpieza, bote) quedaron fuera de este PR.
// v8.17.61: PR F2 — Lista de Proyectos UX (resto):
//   - Sort INDEPENDIENTE por estado (cada grupo de la lista tiene su
//     propio sort key/dir, persiste en localStorage).
//   - Tooltip enriquecido en la columna "Días" con desglose por etapa
//     pasada: "Aprobado: 5d, Planificado: 3d, En ejecución: 12d".
//     Lazy batch de historial_estados al montar VistaLista.
//   - Columnas redimensionables: drag handle en el borde derecho de
//     cada <th> de la tabla (desktop only). Persiste en localStorage.
//   - scripts/diagnosticar-valor-cero.sql: query SQL para identificar
//     proyectos con valor calculado = 0 y su causa (sin_m2 / sin_sistema
//     / precio_cero). One-shot, sin UI — se ejecuta en el editor de
//     Supabase cuando se quiera revisar.
// v8.17.60: PR F (subset) — Lista de Proyectos UX:
//   - Alerta visual ⚠ en filas/cards/kanban cuando proyecto no tiene
//     location (ubicacionLat/Lng null).
//   - ModalEditarProyecto: warning + confirm al guardar si valorCalc === 0
//     con m2 > 0 (suele significar precio del sistema en 0).
//   Pendiente para PR F2: sort independiente por status, días en cada
//   etapa pasada (requiere historial_estados), columnas redimensionables,
//   script masivo para recalcular valor de proyectos viejos.
// v8.17.59: Nueva etapa "Planificado" entre Aprobado y En Ejecución.
//           - Estado nuevo en ORDEN_ESTADOS + entry en ESTADOS (azul, order 2).
//           - Nuevo campo `proyecto.fecha_estimada_inicio` (migración 018).
//           - Validaciones al pasar a 'planificado': supervisor o maestro
//             asignado + fecha estimada de inicio + location + ≥1 contacto.
//           - 'en_ejecucion' mantiene solo location + contacto (modo pago y
//             dieta_modo tienen defaults DB, no se valida explícito).
//           - UI ModalEditarProyecto: nuevo campo Fecha estimada de inicio.
// v8.17.58: Multi-contactos por proyecto + validaciones de location/contacto.
//           Nueva tabla M:N `proyecto_contactos` (migración 017). El "contacto
//           principal" sigue siendo `proyecto.contacto_principal_id` (compat);
//           los adicionales viven en la nueva tabla. UI: checkboxes "Otros
//           contactos asociados" en ModalEditarProyecto y NuevoProyecto.
//           Validación: db.cambiarEstadoProyecto bloquea pasar a 'en_ejecucion'
//           si falta location (lat/lng) o no hay ningún contacto. PR E sumará
//           'planificado' al mismo set de validación.
// v8.17.57: Caja Chica AI fechas — prompt distingue fecha de emisión vs
//           vencimiento NCF (las facturas dominicanas suelen tener ambas y la
//           IA se confundía). Pasa fecha actual al modelo. Nueva clave
//           `fecha_vencimiento_ncf` en el JSON. Post-proceso: si la fecha
//           extraída está >60d en futuro, mueve a vencimiento NCF y deja
//           emisión en null. Heurística DD/MM vs MM/DD para facturas DR.
// v8.17.56: Caja Chica Detalle — audit log (historial de cambios por movimiento),
//           formato RNC ###-#####-# y monto con comas en display, validación al
//           aprobar (fecha, monto>0, RNC requerido para CF), navegación ↓↑ +
//           autoguardar al pasar al siguiente, sección "Subido por" en header,
//           botón "+ Nuevo gasto" admin con ModalCrearGastoAdmin para registrar
//           gastos manualmente sin pasar por el flujo del maestro.
// v8.17.55: dieta del EQUIPO — debitar a caja del maestro/supervisor responsable.
//           Antes la dieta filtraba por persona.dietaHabilitada individual y
//           debitaba a cada team member. Ahora muestra TODOS los presentes y
//           debita SOLO a la caja del responsable (maestro o supervisor con
//           cajaChicaHabilitada). El concepto del movimiento incluye el nombre
//           del team member que consumió. Manual de dieta actualizado.
// v8.17.54: Materiales del proyecto (tab Materiales → Por Sistema) ahora se
//           renderiza como tabla en desktop con columnas: Material / Requerido
//           / Enviado / Pendiente / Usado / Progreso (bar) / Por área (expandir).
//           Sticky header, sort por columna, bandita de color a la izquierda
//           (verde si todo cubierto, naranja si parcial, rojo si nada enviado).
//           Las filas multi-área son expandibles a sub-filas indentadas.
//           Mobile mantiene las cards como antes.
// v8.17.53: HOTFIX IA factura — Super Techos / Prouco son comprador, no proveedor.
//           Prompt reforzado + post-proceso defensivo en /api/caja-chica/parse-factura.
//           Además: permitir editar empresa receptora aunque la factura sea sin_factura
//           (admin puede atribuir contablemente aunque no haya CF).
// v8.17.52: Avance por unidades (baños/balcones/etc) — log diario + PDF.
//           - Migration 015: tabla `avances_unidades` (proyecto, torre, nivel,
//             espacio, fecha, cantidad, nota, creado_por).
//           - Cada avance creado suma al `completadas` del espacio; eliminado
//             resta. Lib/db con CRUD + helper `reportarAvanceDelDia()`.
//           - Botón "Reportar avance del día" en TabUnidades (maestro/super/admin):
//             modal con fecha + cantidades por espacio.
//           - Botón "Reportar avance de unidades hoy" en TabJornada (cerrar
//             jornada), pre-fija la fecha de la jornada.
//           - PDF de reporte con membrete (logo empresa), tabla por torre/nivel
//             con tipos + barras de progreso, gráfico de barras de los últimos
//             30 días, totales globales.
// v8.17.49: Propiedades de la empresa — apartamento Punta Cana y futuras.
//           - Migration 014: propiedades_empresa + estadias_empresa.
//           - Sidebar → FINANZAS → Propiedades (admin only): tabs Calendario /
//             Lista / Configuración. Configuración con CRUD: nombre, dirección,
//             capacidad, llave/código, notas. Calendario mensual estilo Airbnb.
//             Lista con filtros por propiedad y persona. Modal "Reservar" para
//             planificar varias noches × personas con anticipación.
//           - Modal cerrar jornada: junto a "Hotel RD$900" aparecen botones
//             "🏠 Apartamento PC (gratis)" por cada propiedad activa. Mutuamente
//             excluyente con Hotel. Si eligen apartamento → log de estadía,
//             NO se debita caja chica.
// v8.17.46: paleta de Prouco cambiada de púrpura a verde lumínico (lime-600)
//           + negro, igual al logo. Afecta badges en caja chica movimientos,
//           membrete de la carta de acceso, membrete del reporte de avance,
//           badge de detección de empresa en importar Odoo.
// v8.17.45: al importar cotización desde Odoo, detectar automáticamente
//           la empresa ejecutora (Super Techos / Prouco) desde company_id.
//           Se muestra como badge en el modal de importar y se persiste como
//           empresa_ejecutora del proyecto recién creado. Si Odoo trae un
//           company_id no reconocido o vacío, queda null y el admin lo asigna.
//           El prompt de extracción de cotización por PDF también busca el
//           emisor (alternativa para clientes que suben PDF en lugar de
//           importar de Odoo).
// v8.17.44: carta de acceso unificada con el estilo del reporte de avance —
//           mismo font (Inter sans, 12px), mismo membrete (logo izquierda,
//           label/fecha derecha, borde de color de la empresa).
//           Reporte de avance también reemplaza el cuadrito 'ST' skewed por
//           el logo PNG real, eligiendo entre super_techos / prouco según
//           empresa_ejecutora del proyecto.
// v8.17.43: logos PNG con fondo transparente y bordes recortados (antes tenían
//           bordes blancos gigantes). Se ven mejor integrados en el encabezado
//           de la carta de acceso.
// v8.17.42: Logos de Super Techos y Prouco en el encabezado de la carta de
//           acceso. Layout: logo a la izquierda, razón social/RNC a la derecha,
//           separados por línea horizontal. Archivos en /public/logo-*.png.
// v8.17.41: Carta de acceso del personal al cliente.
//           - Nuevo campo `empresaEjecutora` en proyectos (migration 013).
//           - Tab Info del proyecto: botón "Generar carta" que abre modal.
//           - Modal con selección de personal, firmante editable, preview en
//             vivo del PDF (Letter, jsPDF+html2canvas) y opción de enviar
//             por email al contacto del cliente (endpoint nuevo
//             /api/email/carta-acceso con PDF adjunto via Resend).
//           - Persiste el firmante en localStorage para no escribirlo cada vez.
// v8.17.38: fix layout — el sidebar es fixed (out of flow), por lo que ml-60
//           en el <main> reserva el espacio. Mover el max-w-6xl al inner div
//           para que el outer siempre tenga ml-60 y el inner controle el cap.
// v8.17.37: pantalla grande usa el ancho completo (antes había un cap de
//           max-w-6xl/1152px que dejaba mucho espacio vacío en monitores 1080p+).
//           A partir de lg (1024px) el main fluye full-width con padding lateral
//           generoso. Hasta lg mantiene el cap para tablets.
// v8.17.36: toggle global ✏️ "Editar" en la toolbar al lado de Columnas/Visor.
//           Cuando está activo, TODAS las filas pendientes muestran proyecto y
//           empresa como dropdowns editables al mismo tiempo (ahorra clicks
//           cuando hay que arreglar muchas a la vez). Aprobados/rechazados
//           siguen read-only. Cuando está activo el global, ocultamos el
//           botón ✏️ per-row para no confundir.
// v8.17.35: 🔥 FIX BUG GRANDE — tailwind.config.js solo escaneaba ./app/, NO ./components/.
//           Clases usadas únicamente en componentes (como md:flex en el nuevo wrapper
//           desktop de Caja Chica) NO se generaban, dejando el div siempre en display:none.
//           Resultado: la tabla de Movimientos aparecía completamente vacía en cualquier
//           pantalla. Solución: agregar ./components/**/* y ./lib/**/* al content de Tailwind.
// v8.17.34: defensa contra tabla vacía si columnasVisibles termina en estado raro.
// v8.17.33: Caja Chica Movimientos — edición inline read-only por default.
//           Botón ✏️ por fila (solo pendientes) habilita modo edición.
//           Aprobados/rechazados NO se pueden editar inline (solo via modal).
//           Dropdown de proyecto ahora ordenado por uso más reciente en caja chica.
//           El visor lateral tiene su propio botón "Editar" que muestra los selects.
// v8.17.32: Caja Chica Movimientos — column picker (mostrar/ocultar columnas
//           con extras: RNC, NCF, Categoría, AplicaA, SubTipo, AprobadoPor,
//           CreadoAt) + visor de factura lateral con foto grande, navegación
//           ← → (anterior/siguiente), atajos teclado, edición inline rápida
//           de proyecto/empresa, y botones Aprobar/Rechazar que avanzan
//           automáticamente al siguiente.
// v8.17.31: Caja Chica Movimientos como tabla en desktop con sticky header,
//           sort por columna, inline edit de proyecto y empresa receptora,
//           color band por status, badges de sub-tipo/aplica_a/empresa.
//           Mobile mantiene cards agrupados por fecha.
// v8.17.30: dashboard cards con AutoFitText (no overflow en móvil) +
//           Lista de Proyectos como tabla en desktop con sticky header,
//           sort por columna, inline edit de supervisor/maestro,
//           columna Días en estado, acciones (Editar / Archivar), y
//           toggle de densidad compacto/detallado.

// v8.17.25: RNCs de las dos empresas que reciben facturas de proveedores.
// La AI usa estos para identificar si la factura está dirigida a Super
// Techos o a Prouco. El admin puede corregir manualmente.
export const RNC_SUPER_TECHOS = '130774331';
export const RNC_PROUCO = '131515541';
// v8.17.46: Prouco con paleta negra+verde lumínico (como el logo). Antes era púrpura.
export const EMPRESAS_RECEPTORAS = {
  super_techos: { label: 'Super Techos', rnc: RNC_SUPER_TECHOS, short: 'ST', color: 'bg-red-700',  textColor: 'text-red-300',  borderColor: 'border-red-700' },
  prouco:       { label: 'Prouco',       rnc: RNC_PROUCO,        short: 'P',  color: 'bg-lime-600', textColor: 'text-lime-300', borderColor: 'border-lime-600' },
};
// Mapa RNC → key. Útil para que la AI clasifique al ver el RNC del cliente.
export const RNC_A_EMPRESA = {
  [RNC_SUPER_TECHOS]: 'super_techos',
  [RNC_PROUCO]:        'prouco',
};
