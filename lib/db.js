import { supabase } from './supabase';
// v8.56.0: requisitos para arrancar una obra (helper puro, con pruebas).
import { faltantesParaEjecucion } from './helpers/requisitosEjecucion';
import { normalizarTelefono, mapPersonaRow } from './helpers/personas';
import { limpiarNombreProyecto } from './helpers/proyectos'; // v8.51.2: guardrail nombre de obra
import { paradasParaDuplicar } from './helpers/rutasOficina'; // v8.75: duplicar ruta sin entregas fantasma
import { validarFacturaFiscal } from './validacionFiscal';
import { codigoRequisicion } from './helpers/requisiciones'; // v8.76: REQ-0001
import { congelarM2Cotizado } from './helpers/excesoM2'; // v8.77: m² cotizado inmutable por área

// ============================================================
// v8.9.25: Contexto de audit log
// El frontend llama setAuditContext() al login y al cambiar de usuario
// ============================================================
let _auditContext = { usuarioId: null, usuarioNombre: null };
export function setAuditContext(ctx) {
  _auditContext = { usuarioId: ctx?.usuarioId || null, usuarioNombre: ctx?.usuarioNombre || null };
}
function getAuditContext() {
  return _auditContext;
}

// ============================================================
// CARGAR TODOS LOS DATOS
// ============================================================
// v8.27.8: caché de avatares (foto_2x2 base64). loadAllData NO los trae para
// aligerar el arranque; cargarAvatares() los baja en 2.º plano y quedan acá para
// mezclarlos en cada loadAllData (incl. recargas) sin volver a pedir el blob.
let _avataresCache = null;
export async function cargarAvatares() {
  try {
    const { data, error } = await supabase.from('personal').select('id, foto_2x2');
    if (error) return _avataresCache || {};
    const map = {};
    (data || []).forEach(r => { if (r.foto_2x2) map[r.id] = r.foto_2x2; });
    _avataresCache = map;
    return map;
  } catch { return _avataresCache || {}; }
}

// v8.50.4 (ticket Miguel "se borraron los avances"): Supabase corta los SELECT en 1,000
// filas por defecto. Al pasar de 1,000 reportes (hoy ~1,860), las obras viejas dejaban de
// recibir sus reportes y el avance salía en 0% — la data SIEMPRE estuvo completa en la DB.
// Se traen TODOS paginando en bloques de 1,000.
// v8.50.5: helper GENÉRICO contra el tope de 1,000 filas de Supabase. Recibe una
// función que construye la query (se reconstruye por página porque los builders no
// son reutilizables) y devuelve TODAS las filas paginando en bloques de 1,000.
async function fetchSinTope(buildQuery) {
  const PAGE = 1000;
  let todas = [];
  for (let desde = 0; ; desde += PAGE) {
    const { data, error } = await buildQuery().range(desde, desde + PAGE - 1);
    if (error) { if (!todas.length) throw error; break; }
    todas = todas.concat(data || []);
    if (!data || data.length < PAGE) break;
  }
  return todas;
}

async function fetchTodosLosReportes() {
  // v8.65.1: páginas EN PARALELO (antes en serie: ~0.7 s por cada 1,000 reportes, y el
  // histórico crece cada día). Primero el conteo, luego todas las páginas a la vez.
  const PAGE = 1000;
  const { count, error: errCount } = await supabase.from('reportes').select('id', { count: 'exact', head: true });
  if (errCount || count == null) {
    let todos = [];
    for (let desde = 0; ; desde += PAGE) {
      const { data, error } = await supabase.from('reportes').select('*')
        .order('fecha', { ascending: false }).order('id').range(desde, desde + PAGE - 1);
      if (error) return { data: todos, error: todos.length ? null : error };
      todos = todos.concat(data || []);
      if (!data || data.length < PAGE) break;
    }
    return { data: todos, error: null };
  }
  const paginas = Math.max(1, Math.ceil((count + 50) / PAGE)); // +50: margen por reportes creados entre el conteo y la carga
  const res = await Promise.all(Array.from({ length: paginas }, (_, i) =>
    supabase.from('reportes').select('*').order('fecha', { ascending: false }).order('id').range(i * PAGE, i * PAGE + PAGE - 1)));
  const err = res.find(r => r.error)?.error;
  if (err) return { data: [], error: err };
  const vistos = new Set();
  const todos = res.flatMap(r => r.data || []).filter(r => !vistos.has(r.id) && vistos.add(r.id));
  return { data: todos, error: null };
}

export async function loadAllData() {
  try {
    const [personalRes, sistemasRes, proyectosRes, reportesRes, enviosRes, configRes, categoriasCajaRes] = await Promise.all([
      // Seleccionamos campos explícitos para evitar cargar blobs pesados (fotos cédula)
      // v8.17.89: `pin` se sigue trayendo (ahora es hash bcrypt) solo para que
      // mapPersonaRow derive `tienePin`. El cliente NUNCA expone el hash en UI
      // — mapPersonaRow lo descarta. Eliminarlo del SELECT requiere migración
      // a columna generada `tiene_pin` (pendiente para PR de hardening posterior).
      // v8.25.36: NO traer cedula_frente/cedula_reverso (base64 ~5MB) en la carga global.
      // v8.27.8: tampoco foto_2x2 (avatares base64 ~1.6MB) — se cargan en 2.º plano con
      // cargarAvatares() y se mezclan desde _avataresCache; aligera el arranque (clave en celular).
      supabase.from('personal').select('id, nombre, pin, roles, maestro_id, telefono, direccion, cedula_numero, tipo_documento, fecha_ingreso, recomendado_por, email, reporte_audio_habilitado, modo_pago, tarifa_m2, tarifa_dia, caja_chica_habilitada, facturas_habilitada, levantamiento_habilitado, limite_caja_chica, max_transaccion_caja_chica, pin_temporal, onboarding_completado, invitado_at, invitado_por_id, fecha_nacimiento, whatsapp, tipo_sangre, contacto_emergencia_nombre, contacto_emergencia_telefono, contacto_emergencia_relacion, banco, banco_tipo_cuenta, banco_numero_cuenta, banco_titular_nombre, banco_titular_cedula, banco_codigo, banco_titular_tipo_doc, dieta_habilitada, hospedaje_habilitado, inspecciones_habilitada, activo, puesto, departamento, gerente_nombre, licencia_categoria, licencia_vence').order('nombre'),
      supabase.from('sistemas').select('*'),
      fetchSinTope(() => supabase.from('proyectos').select('*').order('created_at', { ascending: false })).then(d => ({ data: d })), // v8.50.5: sin tope 1000
      fetchTodosLosReportes(), // v8.50.4: SIN el tope de 1000 filas de Supabase (ver fetchTodosLosReportes)
      fetchSinTope(() => supabase.from('envios').select('*').order('fecha', { ascending: false })).then(d => ({ data: d })), // v8.50.5: sin tope 1000
      supabase.from('config').select('*').eq('id', 1).single(),
      // v8.13.5: categorías de caja chica editables. Catch silencioso para que la app
      // siga funcionando si la migración aún no se aplicó.
      supabase.from('caja_chica_categorias').select('*').order('orden', { ascending: true })
        .then(r => r, () => ({ data: null })),
    ]);

    // v8.17.89: mapPersonaRow es helper compartido con los endpoints /api/auth/*.
    // Garantiza que el cliente nunca recibe el campo `pin` — solo `tienePin`.
    // v8.27.8: mezcla los avatares ya cargados en 2.º plano (si los hay) para que
    // sobrevivan a recargas sin volver a pedir el blob base64.
    const personal = (personalRes.data || []).map(r => {
      const p = mapPersonaRow(r);
      if (_avataresCache && _avataresCache[r.id]) p.foto2x2 = _avataresCache[r.id];
      return p;
    });

    const sistemas = {};
    // v8.27.79: merge de garantía/mantenimiento (columnas propias) al objeto del sistema —
    // el Reporte Final de Obra las necesita en el cliente.
    (sistemasRes.data || []).forEach(s => {
      sistemas[s.id] = { ...s.data, garantia_meses: s.garantia_meses ?? s.data?.garantia_meses ?? null, mantenimiento_cada_meses: s.mantenimiento_cada_meses ?? s.data?.mantenimiento_cada_meses ?? null };
    });

    const proyectos = (proyectosRes.data || []).filter(p => !p.archivado).map(p => ({
      id: p.id, nombre: p.nombre, cliente: p.cliente,
      referenciaOdoo: p.referencia_odoo, referenciaProyecto: p.referencia_proyecto,
      sistema: p.sistema_id, supervisorId: p.supervisor_id, maestroId: p.maestro_id,
      ayudantesIds: p.ayudantes_ids || [], fecha_inicio: p.fecha_inicio, fecha_entrega: p.fecha_entrega,
      // v8.17.59: fecha tentativa que promete el admin al cliente (distinta de fecha_inicio real)
      fechaEstimadaInicio: p.fecha_estimada_inicio || null,
      // v8.9: cada área puede tener su propio sistemaId. Si no, usa el del proyecto.
      areas: (p.areas || []).map(a => ({ ...a, sistemaId: a.sistemaId || p.sistema_id || null })),
      dieta: p.dieta || { habilitada: false }, // legacy
      dietaDiariaRd: Number(p.dieta_diaria_rd || 0),
      dietaModo: p.dieta_modo || 'manual', // 'auto' | 'manual' | 'desactivada'
      // v8.17.29: nuevos toggles a nivel proyecto (sub-tipos desayuno/comida/cena/hotel)
      aplicaDieta: !!p.aplica_dieta,
      // v8.17.41: empresa que ejecuta y factura el proyecto (Super Techos / Prouco)
      empresaEjecutora: p.empresa_ejecutora || null,
      aplicaHospedaje: !!p.aplica_hospedaje,
      ubicacionLat: p.ubicacion_lat !== null ? Number(p.ubicacion_lat) : null,
      ubicacionLng: p.ubicacion_lng !== null ? Number(p.ubicacion_lng) : null,
      ubicacionRadioM: p.ubicacion_radio_m || 1000,
      ubicacionDireccion: p.ubicacion_direccion || '',
      ubicacionDireccionTexto: p.ubicacion_direccion_texto || '',
      googleMapsLink: p.google_maps_link || '',
      estado: p.estado || 'aprobado',
      itbisFactor: p.itbis_factor != null ? Number(p.itbis_factor) : null, // v8.60.0: total/sin ITBIS de la cotización
      fechaCubicacion: p.fecha_cubicacion || null,
      fechaAprobacion: p.fecha_aprobacion || null,
      // v8.32.0: vínculo con la cuenta analítica de Odoo + sub-cotizaciones detectadas
      analiticaOdooId: p.analitica_odoo_id || null,
      analiticaOdooNombre: p.analitica_odoo_nombre || null,
      subCotizaciones: p.sub_cotizaciones || [],
      syncOdoo: p.sync_odoo || null, syncOdooExcluido: !!p.sync_odoo_excluido, // v8.62.0
      fechaMedicion: p.fecha_medicion || null,
      fechaFacturacion: p.fecha_facturacion || null,
      fechaCobro: p.fecha_cobro || null,
      montoFinalCubicado: p.monto_final_cubicado !== null ? Number(p.monto_final_cubicado) : null,
      // v8.17.63: valor que el cliente firmó en la cotización (Odoo). Inmutable salvo edición admin.
      valorCotizacion: p.valor_cotizacion !== null && p.valor_cotizacion !== undefined ? Number(p.valor_cotizacion) : null,
      // v8.17.68: cubicaciones mensuales
      facturacionPorCubicaciones: !!p.facturacion_por_cubicaciones,
      retencionPct: p.retencion_pct != null ? Number(p.retencion_pct) : null,
      proximaCubicacionFecha: p.proxima_cubicacion_fecha || null,
      anticipoMonto: p.anticipo_monto != null ? Number(p.anticipo_monto) : null,
      amortizacionPct: p.amortizacion_pct != null ? Number(p.amortizacion_pct) : null,
      numeroFactura: p.numero_factura || '',
      contactoClienteNombre: p.contacto_cliente_nombre || '',
      contactoClienteTelefono: p.contacto_cliente_telefono || '',
      contactoClienteEmail: p.contacto_cliente_email || '',
      archivado: p.archivado || false,
      modoPagoManoObra: p.modo_pago_mano_obra || 'dia',
      preciosTareasM2: p.precios_tareas_m2 || {},
      preciosManoObraTareas: p.precios_mano_obra_tareas || {},
      maestrosTareas: p.maestros_tareas || {}, // v8.26.9: maestro responsable por tarea
      paquetesPago: p.paquetes_pago || [], // v8.27.17: pago por paquete (agrupa tareas a un precio/m² y un maestro)
      brigadas: p.brigadas || [], // v8.27.22: cuadrillas del proyecto [{id,nombre,maestroId,ayudantesIds}]
      precioM2FijoMaestro: Number(p.precio_m2_fijo_maestro || 0),
      productosAdicionales: p.productos_adicionales || [],
      tipoAvance: p.tipo_avance || 'tradicional',
      estructuraUnidades: p.estructura_unidades || [],
      cronogramaVisibleMaestro: p.cronograma_visible_maestro !== false,
      // v8.9.10: relaciones con clientes
      clienteId: p.cliente_id || null,
      ubicacionId: p.ubicacion_id || null, // v8.19.54
      contactoPrincipalId: p.contacto_principal_id || null,
      // v8.9.13: pausas
      pausas: p.pausas || [],
      // v8.27.73: proyectos de cotización en USD (el valor en áreas ya está en RD$)
      monedaOrigen: p.moneda_origen || null,
      tasaUsd: p.tasa_usd != null ? Number(p.tasa_usd) : null,
      createdAt: p.created_at, // v8.27.73: para "proyectos nuevos por mes" en Producción
    }));

    const reportes = (reportesRes.data || []).map(r => ({
      id: r.id, proyectoId: r.proyecto_id, areaId: r.area_id, tareaId: r.tarea_id,
      fecha: r.fecha,
      m2: r.m2 !== null ? Number(r.m2) : undefined,
      rollos: r.rollos !== null ? Number(r.rollos) : undefined,
      cubetas: r.cubetas !== null ? Number(r.cubetas) : undefined,
      nota: r.nota, supervisor: r.supervisor, supervisorId: r.supervisor_id,
      // v8.30.4: revisión del supervisor
      revisadoPorId: r.revisado_por_id || null, revisadoPorNombre: r.revisado_por_nombre || null,
      revisadoAt: r.revisado_at || null, observacionSupervisor: r.observacion_supervisor || null,
      // v8.9.11: audio + IA
      audioUrl: r.audio_url || null,
      transcripcion: r.transcripcion || null,
      datosIA: r.datos_ia || {},
      retroactivo: !!r.retroactivo, // v8.27.73: reporte atrasado / carga inicial (excluible del histórico limpio)
      excluirNomina: !!r.excluir_nomina, // v8.27.77: duplicado de trabajo ya pagado → fuera del cálculo de nómina
      excluirNominaMotivo: r.excluir_nomina_motivo || null, // v8.50.3: constancia de por qué se excluyó
      reparacion: !!(r.datos_ia && r.datos_ia.reparacion), // v8.50.0: retoque en área ya trabajada — no suma avance/producción/nómina
      // v8.61.0: avance de arranque + control de atrasos (trigger reportes_controla_atraso)
      arranque: !!r.arranque,
      atrasoEstado: r.atraso_estado || null, atrasoDias: r.atraso_dias ?? null, atrasoMotivo: r.atraso_motivo || null,
      atrasoResueltoPor: r.atraso_resuelto_por || null, atrasoResueltoAt: r.atraso_resuelto_at || null,
      fechaProduccion: r.fecha_produccion || null,
      createdAt: r.created_at,
    }));

    const envios = (enviosRes.data || []).map(e => ({
      id: e.id, proyectoId: e.proyecto_id, materialId: e.material_id,
      cantidad: Number(e.cantidad), fecha: e.fecha, pdfRef: e.pdf_ref,
      costoUnidad: e.costo_unidad !== null ? Number(e.costo_unidad) : null,
      costoTotal: e.costo_total !== null ? Number(e.costo_total) : null,
      areasAsignadas: e.areas_asignadas || [], // v8.9.6
    }));

    const config = configRes.data ? {
      costos_indirectos_pct: Number(configRes.data.costos_indirectos_pct),
      margen_objetivo_pct: Number(configRes.data.margen_objetivo_pct),
      // v8.19.19: toggle global "Mostrar Mi Producción" en dashboard de
      // maestros/admins. Default false hasta que el admin lo prenda.
      mostrarMiProduccionNomina: !!configRes.data.mostrar_mi_produccion_nomina,
      kanbanLevOrden: Array.isArray(configRes.data.kanban_lev_orden) ? configRes.data.kanban_lev_orden : null,
    } : { costos_indirectos_pct: 15, margen_objetivo_pct: 30, mostrarMiProduccionNomina: false, kanbanLevOrden: null };

    // v8.13.5: Categorías de caja chica (con fallback a las 7 default si la tabla aún no existe)
    const categoriasCajaChica = (categoriasCajaRes?.data || []).map(c => ({
      id: c.id, nombre: c.nombre, color: c.color, icono: c.icono || null,
      descripcion: c.descripcion || null, orden: c.orden || 0,
      activa: !!c.activa, isDefault: !!c.is_default,
      // v8.17.29: a qué partida cuenta la categoría ('dieta' | 'hospedaje' | null)
      aplicaA: c.aplica_a || null,
      // v8.27.48: mapeo a Odoo (para el CSV de facturas)
      odooProducto: c.odoo_producto || '', odooCuenta: c.odoo_cuenta || '', odooImpuesto: c.odoo_impuesto || '',
    }));

    // v8.27.9: estas cargas son TODAS independientes → en PARALELO (antes iban en
    // serie, ~9 viajes uno tras otro = lento en celular de alta latencia, podía
    // dispararse el timeout de la carga inicial). Cada una con su propio fallback
    // para tolerar fallas parciales (igual que antes).
    const _safe = (p, def, label) => p.catch(e => { console.warn(`${label} no cargado:`, e?.message); return def; });
    const CONFIG_DIETA_FALLBACK = { desayunoRd: 200, comidaRd: 350, cenaRd: 350, hotelRd: 900, updatedAt: null, updatedPorId: null };
    const [
      permisos, clientes, contactos, checkins, documentos, credenciales,
      configDieta, propiedadesEmpresa, categorias, capacidades, estadosArea, asignaciones,
      vehiculos,
    ] = await Promise.all([
      _safe(listarPermisos(), [], 'Permisos'),
      _safe(listarClientes(false), [], 'Clientes'),
      _safe(listarContactos(), [], 'Contactos'),
      _safe(listarCheckins(), [], 'Checkins'),
      _safe(listarDocumentosProyecto(), [], 'Documentos'),
      _safe(todasCredenciales(), [], 'Credenciales'),
      _safe(obtenerConfigDieta(), CONFIG_DIETA_FALLBACK, 'Config dieta'),
      _safe(listarPropiedadesEmpresa({ soloActivas: true }), [], 'Propiedades'),
      _safe(listarCategorias(), [], 'Categorías'),
      _safe(listarCapacidades(), [], 'Capacidades'),
      _safe(listarEstadosArea(), [], 'Estados de área'),
      _safe(listarAsignaciones(), [], 'Asignaciones'),
      _safe(listarVehiculos(), [], 'Vehículos'),
    ]);

    return {
      personal, sistemas, proyectos, reportes, envios, config, permisos,
      clientes, contactos, checkins, documentos, credenciales,
      categorias, capacidades,
      estadosArea,
      asignaciones, // v8.9.26
      categoriasCajaChica, // v8.13.5
      configDieta, // v8.17.29
      propiedadesEmpresa, // v8.17.49
      vehiculos, // v8.27.38
    };
  } catch (error) {
    console.error('Error cargando datos:', error);
    throw error;
  }
}

// ============================================================
// PERFIL DE PERSONAL (v7.2)
// ============================================================

// v8.25.36: imágenes pesadas del perfil (base64) — bajo demanda al abrir el perfil,
// para no cargarlas en cada arranque del app (ver loadAllData).
export async function obtenerImagenesPersona(personaId) {
  if (!personaId) return null;
  const { data, error } = await supabase
    .from('personal')
    .select('foto_2x2, cedula_frente, cedula_reverso, carta_bancaria, buena_conducta')
    .eq('id', personaId)
    .maybeSingle();
  if (error) { console.warn('obtenerImagenesPersona:', error.message); return null; }
  if (!data) return null;
  return {
    foto2x2: data.foto_2x2 || '',
    cedulaFrente: data.cedula_frente || '',
    cedulaReverso: data.cedula_reverso || '',
    cartaBancaria: data.carta_bancaria || '',
    buenaConducta: data.buena_conducta || '',
  };
}

export async function guardarPerfil(personaId, campos) {
  const updates = {};
  if (campos.foto2x2 !== undefined) updates.foto_2x2 = campos.foto2x2;
  if (campos.cedulaNumero !== undefined) updates.cedula_numero = campos.cedulaNumero;
  if (campos.cedulaFrente !== undefined) updates.cedula_frente = campos.cedulaFrente;
  if (campos.cedulaReverso !== undefined) updates.cedula_reverso = campos.cedulaReverso;
  if (campos.cartaBancaria !== undefined) updates.carta_bancaria = campos.cartaBancaria || null;
  if (campos.buenaConducta !== undefined) updates.buena_conducta = campos.buenaConducta || null;
  if (campos.telefono !== undefined) updates.telefono = campos.telefono;
  if (campos.direccion !== undefined) updates.direccion = campos.direccion;
  if (campos.fechaIngreso !== undefined) updates.fecha_ingreso = campos.fechaIngreso || null;
  if (campos.recomendadoPor !== undefined) updates.recomendado_por = campos.recomendadoPor;
  if (campos.email !== undefined) updates.email = campos.email;
  if (campos.modoPago !== undefined) updates.modo_pago = campos.modoPago;
  if (campos.tarifaM2 !== undefined) updates.tarifa_m2 = campos.tarifaM2 || null;
  if (campos.tarifaDia !== undefined) updates.tarifa_dia = campos.tarifaDia || null;
  if (campos.levantamientoHabilitado !== undefined) updates.levantamiento_habilitado = !!campos.levantamientoHabilitado;
  if (campos.facturasHabilitada !== undefined) updates.facturas_habilitada = !!campos.facturasHabilitada; // v8.27.36
  // v8.49.0: datos RR.HH. completos editables por el admin (antes solo en onboarding)
  if (campos.fechaNacimiento !== undefined) updates.fecha_nacimiento = campos.fechaNacimiento || null;
  if (campos.whatsapp !== undefined) updates.whatsapp = campos.whatsapp ? normalizarTelefono(campos.whatsapp) : null;
  if (campos.tipoSangre !== undefined) updates.tipo_sangre = campos.tipoSangre || null;
  if (campos.contactoEmergenciaNombre !== undefined) updates.contacto_emergencia_nombre = campos.contactoEmergenciaNombre || null;
  if (campos.contactoEmergenciaTelefono !== undefined) updates.contacto_emergencia_telefono = campos.contactoEmergenciaTelefono ? normalizarTelefono(campos.contactoEmergenciaTelefono) : null;
  if (campos.contactoEmergenciaRelacion !== undefined) updates.contacto_emergencia_relacion = campos.contactoEmergenciaRelacion || null;
  if (campos.puesto !== undefined) updates.puesto = campos.puesto || null;
  if (campos.departamento !== undefined) updates.departamento = campos.departamento || null;
  if (campos.banco !== undefined) updates.banco = campos.banco || null;
  if (campos.bancoTipoCuenta !== undefined) updates.banco_tipo_cuenta = campos.bancoTipoCuenta || null;
  if (campos.bancoCodigo !== undefined) updates.banco_codigo = campos.bancoCodigo || null;
  if (campos.bancoTitularTipoDoc !== undefined) updates.banco_titular_tipo_doc = campos.bancoTitularTipoDoc || null;
  if (campos.bancoNumeroCuenta !== undefined) updates.banco_numero_cuenta = campos.bancoNumeroCuenta || null;
  if (campos.bancoTitularNombre !== undefined) updates.banco_titular_nombre = campos.bancoTitularNombre || null;
  if (campos.bancoTitularCedula !== undefined) updates.banco_titular_cedula = campos.bancoTitularCedula || null;
  const { error } = await supabase.from('personal').update(updates).eq('id', personaId);
  if (error) throw error;

  // v8.9.25: audit (solo campos no sensibles en el log para privacidad)
  const ctx = getAuditContext();
  const camposAuditables = { ...campos };
  // quitar datos PII sensibles del log
  delete camposAuditables.cedulaFrente;
  delete camposAuditables.cedulaReverso;
  delete camposAuditables.cedulaNumero;
  delete camposAuditables.foto2x2;
  const cambiosSensible = campos.cedulaNumero !== undefined || campos.cedulaFrente !== undefined || campos.cedulaReverso !== undefined;
  registrarAudit({
    usuarioId: ctx.usuarioId, usuarioNombre: ctx.usuarioNombre,
    accion: 'persona.perfil_editado',
    recursoTipo: 'persona', recursoId: personaId,
    datosDespues: camposAuditables,
    metadata: { incluyeCambiosSensibles: cambiosSensible },
    severidad: cambiosSensible ? 'warning' : 'info',
  });
}

// ============================================================
// FOTOS DE PROYECTO (v7.1)
// ============================================================
export async function listarFotosProyecto(proyectoId) {
  const { data, error } = await supabase
    .from('fotos')
    .select('id, proyecto_id, fecha, area_id, subida_por, subida_por_id, reporte_id, nota, created_at')
    .eq('proyecto_id', proyectoId)
    .order('fecha', { ascending: false })
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []).map(f => ({
    id: f.id, proyectoId: f.proyecto_id, fecha: f.fecha, areaId: f.area_id,
    subidaPor: f.subida_por, subidaPorId: f.subida_por_id, reporteId: f.reporte_id,
    nota: f.nota, createdAt: f.created_at,
  }));
}

export async function obtenerFoto(fotoId) {
  const { data, error } = await supabase.from('fotos').select('data').eq('id', fotoId).single();
  if (error) throw error;
  return data.data;
}

export async function subirFoto(foto) {
  const { error } = await supabase.from('fotos').insert({
    id: foto.id, proyecto_id: foto.proyectoId, fecha: foto.fecha,
    area_id: foto.areaId || null, data: foto.data,
    subida_por: foto.subidaPor, subida_por_id: foto.subidaPorId,
    reporte_id: foto.reporteId || null, nota: foto.nota || null,
    sistema_id: foto.sistemaId || null,
  });
  if (error) throw error;
}

export async function subirFotosLote(fotos) {
  if (!fotos.length) return;
  const rows = fotos.map(foto => ({
    id: foto.id, proyecto_id: foto.proyectoId, fecha: foto.fecha,
    area_id: foto.areaId || null, data: foto.data,
    subida_por: foto.subidaPor, subida_por_id: foto.subidaPorId,
    reporte_id: foto.reporteId || null, nota: foto.nota || null,
    sistema_id: foto.sistemaId || null,
  }));
  const { error } = await supabase.from('fotos').insert(rows);
  if (error) throw error;
}

export async function eliminarFoto(fotoId) {
  const { error } = await supabase.from('fotos').delete().eq('id', fotoId);
  if (error) throw error;
}

// ============================================================
// PROYECTOS
// ============================================================
// v8.17.80: helper para chequear si ya existe un proyecto con esa referencia
// de Odoo. Devuelve el proyecto o null. Usado por crearProyecto (server-side)
// y por NuevoProyecto.jsx (client-side, antes de submit).
export async function buscarProyectoPorReferenciaOdoo(referenciaOdoo) {
  if (!referenciaOdoo || !String(referenciaOdoo).trim()) return null;
  const ref = String(referenciaOdoo).trim();
  const { data, error } = await supabase
    .from('proyectos')
    .select('id, referencia_odoo, cliente, nombre, estado, archivado')
    .eq('referencia_odoo', ref)
    .limit(1);
  if (error) throw error;
  return (data && data[0]) || null;
}

export async function crearProyecto(proy) {
  // v8.17.80: bloqueo de duplicados por referencia Odoo. Server-side por si
  // el cliente saltó la validación o hay race condition entre dos pestañas.
  if (proy.referenciaOdoo && String(proy.referenciaOdoo).trim()) {
    const existente = await buscarProyectoPorReferenciaOdoo(proy.referenciaOdoo);
    if (existente) {
      const nombre = existente.cliente || existente.nombre || existente.id;
      const sufijo = existente.archivado ? ' (archivado)' : '';
      throw new Error(`Ya existe un proyecto con la referencia Odoo "${String(proy.referenciaOdoo).trim()}": ${nombre}${sufijo}. No se puede crear duplicado.`);
    }
  }
  // v8.4: Validar que supervisor_id y maestro_id existan en personal
  let supervisorId = proy.supervisorId || null;
  let maestroId = proy.maestroId || null;
  if (supervisorId || maestroId) {
    const idsAValidar = [supervisorId, maestroId].filter(Boolean);
    const { data: personalValido } = await supabase.from('personal').select('id').in('id', idsAValidar);
    const idsValidos = new Set((personalValido || []).map(p => p.id));
    if (supervisorId && !idsValidos.has(supervisorId)) supervisorId = null;
    if (maestroId && !idsValidos.has(maestroId)) maestroId = null;
  }
  let ayudantesIds = proy.ayudantesIds || [];
  if (ayudantesIds.length > 0) {
    const { data: ayudValidos } = await supabase.from('personal').select('id').in('id', ayudantesIds);
    const idsAyudValidos = new Set((ayudValidos || []).map(p => p.id));
    ayudantesIds = ayudantesIds.filter(id => idsAyudValidos.has(id));
  }

  // v8.106.0: se respeta la fecha que trae la obra (al importar de Odoo = date_order de la
  // cotización confirmada, que es cuando el cliente aprobó). Antes (v8.10.23) se forzaba hoy y
  // pisaba la de Odoo. Sin fecha válida, hoy.
  const estadoInicial = proy.estado || 'aprobado';
  const fechaAprobacion = /^\d{4}-\d{2}-\d{2}/.test(String(proy.fechaAprobacion || ''))
    ? String(proy.fechaAprobacion).slice(0, 10)
    : new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santo_Domingo' }).format(new Date());

  const { error } = await supabase.from('proyectos').insert({
    id: proy.id, nombre: limpiarNombreProyecto(proy.nombre, proy.cliente), cliente: proy.cliente,
    referencia_odoo: proy.referenciaOdoo, referencia_proyecto: proy.referenciaProyecto ? limpiarNombreProyecto(proy.referenciaProyecto, proy.cliente) : proy.referenciaProyecto,
    sistema_id: proy.sistema, supervisor_id: supervisorId, maestro_id: maestroId,
    ayudantes_ids: ayudantesIds,
    fecha_inicio: proy.fecha_inicio, fecha_entrega: proy.fecha_entrega,
    fecha_estimada_inicio: proy.fechaEstimadaInicio || null, // v8.17.59
    // v8.10.22: fecha de aprobación (separada de fecha_inicio)
    fecha_aprobacion: fechaAprobacion,
    // v8.17.63: valor de cotización (típicamente viene de Odoo) y cubicado final
    valor_cotizacion: proy.valorCotizacion != null ? Number(proy.valorCotizacion) : null,
    monto_final_cubicado: proy.montoFinalCubicado != null ? Number(proy.montoFinalCubicado) : null,
    // v8.27.73: cotizaciones en USD — el valor ya viene convertido a RD$; se guarda la
    // moneda de origen y la tasa usada para trazabilidad.
    moneda_origen: proy.monedaOrigen || null,
    tasa_usd: proy.tasaUsd != null ? Number(proy.tasaUsd) : null,
    // v8.9: normalizar sistemaId en cada área (si no tiene, usa el del proyecto)
    areas: congelarM2Cotizado(proy.areas || [], []).map(a => ({ ...a, sistemaId: a.sistemaId || proy.sistema || null })),
    dieta: proy.dieta || { habilitada: false },
    dieta_diaria_rd: Number(proy.dietaDiariaRd) || 0,
    dieta_modo: proy.dietaModo || 'manual',
    // v8.17.29: nuevos toggles (sub-tipos desayuno/comida/cena/hotel)
    aplica_dieta: !!proy.aplicaDieta,
    aplica_hospedaje: !!proy.aplicaHospedaje,
    // v8.17.41: empresa ejecutora (Super Techos / Prouco) — null hasta que admin la asigne
    empresa_ejecutora: proy.empresaEjecutora || null,
    ubicacion_lat: proy.ubicacionLat ?? null,
    ubicacion_lng: proy.ubicacionLng ?? null,
    ubicacion_radio_m: proy.ubicacionRadioM ?? 1000,
    ubicacion_direccion: proy.ubicacionDireccion ?? '',
    ubicacion_direccion_texto: proy.ubicacionDireccionTexto ?? '',
    google_maps_link: proy.googleMapsLink ?? '',
    estado: estadoInicial,
    fecha_cubicacion: proy.fechaCubicacion ?? null,
    contacto_cliente_nombre: proy.contactoClienteNombre ?? '',
    contacto_cliente_telefono: proy.contactoClienteTelefono ?? '',
    contacto_cliente_email: proy.contactoClienteEmail ?? '',
    modo_pago_mano_obra: proy.modoPagoManoObra || 'dia',
    precios_tareas_m2: proy.preciosTareasM2 || {},
    precios_mano_obra_tareas: proy.preciosManoObraTareas || {},
    maestros_tareas: proy.maestrosTareas || {},
    paquetes_pago: proy.paquetesPago || [],
    brigadas: proy.brigadas || [],
    precio_m2_fijo_maestro: proy.precioM2FijoMaestro || 0,
    productos_adicionales: proy.productosAdicionales || [],
    tipo_avance: proy.tipoAvance || 'tradicional',
    estructura_unidades: proy.estructuraUnidades || [],
    cronograma_visible_maestro: proy.cronogramaVisibleMaestro !== false,
    // v8.9.10: relación con clientes
    cliente_id: proy.clienteId || null,
    contacto_principal_id: proy.contactoPrincipalId || null,
    // v8.9.13: pausas
    pausas: proy.pausas || [],
  });
  if (error) throw error;

  // v8.31.1: proyecto nuevo en estado aprobado → chequeo de completitud + aviso
  // inmediato a Miguel/Erisdania si falta info (auto-llena ubicación del levantamiento).
  if ((proy.estado || 'aprobado') === 'aprobado') {
    notificarProyectoIncompleto(proy.id);
  }
}

// v8.108.0: Plan por maestro — guarda SOLO maestro y fecha estimada (no pisa lo demás de la obra).
export async function asignarMaestroProyecto(id, maestroId, fechaEstimadaInicio) {
  const { error } = await supabase.from('proyectos')
    .update({ maestro_id: maestroId || null, fecha_estimada_inicio: fechaEstimadaInicio || null }).eq('id', id);
  if (error) throw error;
}

export async function actualizarProyecto(proy) {
  // v8.4: Validar que supervisor_id y maestro_id existan en personal (evita FK constraint error)
  let supervisorId = proy.supervisorId || null;
  let maestroId = proy.maestroId || null;
  if (supervisorId || maestroId) {
    const idsAValidar = [supervisorId, maestroId].filter(Boolean);
    const { data: personalValido } = await supabase.from('personal').select('id').in('id', idsAValidar);
    const idsValidos = new Set((personalValido || []).map(p => p.id));
    if (supervisorId && !idsValidos.has(supervisorId)) supervisorId = null;
    if (maestroId && !idsValidos.has(maestroId)) maestroId = null;
  }
  // Validar ayudantes también
  let ayudantesIds = proy.ayudantesIds || [];
  if (ayudantesIds.length > 0) {
    const { data: ayudValidos } = await supabase.from('personal').select('id').in('id', ayudantesIds);
    const idsAyudValidos = new Set((ayudValidos || []).map(p => p.id));
    ayudantesIds = ayudantesIds.filter(id => idsAyudValidos.has(id));
  }

  // v8.77.0: congelar el m² cotizado de cada área la primera vez (lo que tenía ANTES de
  // este guardado). Así un área subida a mano o por orden de cambio no borra lo cotizado.
  // Si la lectura falla NO se congela nada en este guardado (si no, un aumento a mano
  // quedaría como "cotizado").
  let areasAntes = null;
  try {
    const { data: actual, error: errAntes } = await supabase.from('proyectos').select('areas').eq('id', proy.id).maybeSingle();
    if (!errAntes) areasAntes = actual?.areas || [];
  } catch { /* areasAntes queda null */ }

  // v8.10.22: incluir fecha_aprobacion en el update
  const updates = {
    nombre: limpiarNombreProyecto(proy.nombre, proy.cliente), cliente: proy.cliente,
    referencia_odoo: proy.referenciaOdoo, referencia_proyecto: proy.referenciaProyecto ? limpiarNombreProyecto(proy.referenciaProyecto, proy.cliente) : proy.referenciaProyecto,
    sistema_id: proy.sistema, supervisor_id: supervisorId, maestro_id: maestroId,
    ayudantes_ids: ayudantesIds,
    fecha_inicio: proy.fecha_inicio, fecha_entrega: proy.fecha_entrega,
    fecha_estimada_inicio: proy.fechaEstimadaInicio || null, // v8.17.59
    // v8.9: normalizar sistemaId en cada área
    areas: (areasAntes ? congelarM2Cotizado(proy.areas || [], areasAntes) : (proy.areas || [])).map(a => ({ ...a, sistemaId: a.sistemaId || proy.sistema || null })),
    dieta: proy.dieta || { habilitada: false },
    dieta_diaria_rd: Number(proy.dietaDiariaRd) || 0,
    dieta_modo: proy.dietaModo || 'manual',
    // v8.17.29: nuevos toggles (sub-tipos desayuno/comida/cena/hotel)
    aplica_dieta: !!proy.aplicaDieta,
    aplica_hospedaje: !!proy.aplicaHospedaje,
    // v8.17.41: empresa ejecutora (Super Techos / Prouco) — null hasta que admin la asigne
    empresa_ejecutora: proy.empresaEjecutora || null,
    ubicacion_lat: proy.ubicacionLat ?? null,
    ubicacion_lng: proy.ubicacionLng ?? null,
    ubicacion_radio_m: proy.ubicacionRadioM ?? 1000,
    ubicacion_direccion: proy.ubicacionDireccion ?? '',
    ubicacion_direccion_texto: proy.ubicacionDireccionTexto ?? '',
    google_maps_link: proy.googleMapsLink ?? '',
    contacto_cliente_nombre: proy.contactoClienteNombre ?? '',
    contacto_cliente_telefono: proy.contactoClienteTelefono ?? '',
    contacto_cliente_email: proy.contactoClienteEmail ?? '',
    modo_pago_mano_obra: proy.modoPagoManoObra || 'dia',
    precios_tareas_m2: proy.preciosTareasM2 || {},
    precios_mano_obra_tareas: proy.preciosManoObraTareas || {},
    maestros_tareas: proy.maestrosTareas || {},
    paquetes_pago: proy.paquetesPago || [],
    brigadas: proy.brigadas || [],
    precio_m2_fijo_maestro: proy.precioM2FijoMaestro || 0,
    productos_adicionales: proy.productosAdicionales || [],
    tipo_avance: proy.tipoAvance || 'tradicional',
    estructura_unidades: proy.estructuraUnidades || [],
    cronograma_visible_maestro: proy.cronogramaVisibleMaestro !== false,
    // v8.9.10: relación con clientes
    cliente_id: proy.clienteId || null,
    contacto_principal_id: proy.contactoPrincipalId || null,
    // v8.9.13: pausas
    pausas: proy.pausas || [],
    updated_at: new Date().toISOString(),
  };
  // v8.10.22: solo actualizar fecha_aprobacion si vino en el payload (no la pisamos con null por accidente)
  if (proy.fechaAprobacion !== undefined) {
    updates.fecha_aprobacion = proy.fechaAprobacion || null;
  }
  // v8.17.63: valor de cotización y cubicado final. Mismo patrón "solo si vino":
  // así no los pisamos con null cuando el caller no los toca.
  if (proy.valorCotizacion !== undefined) {
    updates.valor_cotizacion = proy.valorCotizacion === '' || proy.valorCotizacion == null ? null : Number(proy.valorCotizacion);
  }
  if (proy.montoFinalCubicado !== undefined) {
    updates.monto_final_cubicado = proy.montoFinalCubicado === '' || proy.montoFinalCubicado == null ? null : Number(proy.montoFinalCubicado);
  }
  // v8.17.68: cubicaciones mensuales
  if (proy.facturacionPorCubicaciones !== undefined) {
    updates.facturacion_por_cubicaciones = !!proy.facturacionPorCubicaciones;
  }
  if (proy.retencionPct !== undefined) {
    updates.retencion_pct = proy.retencionPct === '' || proy.retencionPct == null ? null : Number(proy.retencionPct);
  }
  if (proy.proximaCubicacionFecha !== undefined) {
    updates.proxima_cubicacion_fecha = proy.proximaCubicacionFecha || null;
  }
  if (proy.anticipoMonto !== undefined) {
    updates.anticipo_monto = proy.anticipoMonto === '' || proy.anticipoMonto == null ? null : Number(proy.anticipoMonto);
  }
  if (proy.amortizacionPct !== undefined) {
    updates.amortizacion_pct = proy.amortizacionPct === '' || proy.amortizacionPct == null ? null : Number(proy.amortizacionPct);
  }

  const { error } = await supabase.from('proyectos').update(updates).eq('id', proy.id);
  if (error) throw error;
}

// Archivar (soft delete) un proyecto
export async function archivarProyecto(proyectoId, usuarioId) {
  const { error } = await supabase.from('proyectos').update({
    archivado: true,
    archivado_at: new Date().toISOString(),
    archivado_por_id: usuarioId,
  }).eq('id', proyectoId);
  if (error) throw error;
}

export async function restaurarProyecto(proyectoId) {
  const { error } = await supabase.from('proyectos').update({
    archivado: false, archivado_at: null, archivado_por_id: null,
  }).eq('id', proyectoId);
  if (error) throw error;
}

// v8.9.12: Eliminar proyecto PERMANENTEMENTE (con todos sus datos asociados)
// ADVERTENCIA: esta operación NO se puede deshacer.
export async function eliminarProyecto(proyectoId) {
  // v8.9.25: capturar data antes de eliminar
  const { data: proyectoAntes } = await supabase.from('proyectos').select('referencia_odoo, cliente, nombre, estado').eq('id', proyectoId).single();

  // Eliminar en orden por dependencias. Si hay foreign keys con CASCADE, algunos son automáticos.
  // Hacemos deletes explícitos para ser seguros con configuraciones variadas.
  const eliminarTabla = async (tabla, columna = 'proyecto_id') => {
    try {
      await supabase.from(tabla).delete().eq(columna, proyectoId);
    } catch (e) { console.warn(`Error eliminando ${tabla}:`, e); }
  };

  // Datos relacionados
  await eliminarTabla('reportes');
  await eliminarTabla('envios');
  await eliminarTabla('jornadas');
  await eliminarTabla('fotos');
  await eliminarTabla('tareas_abiertas');
  await eliminarTabla('costos_dia');
  await eliminarTabla('dieta_dia');
  await eliminarTabla('nominas');
  await eliminarTabla('comentarios_proyecto');

  // Finalmente el proyecto
  const { error } = await supabase.from('proyectos').delete().eq('id', proyectoId);
  if (error) throw error;

  // v8.9.25: audit log - crítico
  const ctx = getAuditContext();
  registrarAudit({
    usuarioId: ctx.usuarioId, usuarioNombre: ctx.usuarioNombre,
    accion: 'proyecto.eliminado',
    recursoTipo: 'proyecto', recursoId: proyectoId,
    recursoNombre: proyectoAntes ? `${proyectoAntes.referencia_odoo || ''} ${proyectoAntes.cliente || proyectoAntes.nombre || ''}`.trim() : proyectoId,
    datosAntes: proyectoAntes,
    severidad: 'critical',
  });
}

// v8.19.69: asignar/cambiar la localidad del cliente (cliente_ubicaciones) ligada a un proyecto.
export async function asignarUbicacionProyecto(proyectoId, ubicacionId) {
  const { error } = await supabase.from('proyectos')
    .update({ ubicacion_id: ubicacionId || null, updated_at: new Date().toISOString() })
    .eq('id', proyectoId);
  if (error) throw error;
  // v8.84.2: si la ubicación no tiene coordenadas y el proyecto sí, se las pasa
  // (al crear una ubicación nueva desde el proyecto o al escoger una sin pin).
  if (ubicacionId) {
    try {
      const [{ data: u }, { data: p }] = await Promise.all([
        supabase.from('cliente_ubicaciones').select('latitud, longitud').eq('id', ubicacionId).maybeSingle(),
        supabase.from('proyectos').select('ubicacion_lat, ubicacion_lng').eq('id', proyectoId).maybeSingle(),
      ]);
      if (u && u.latitud == null && p?.ubicacion_lat != null && p?.ubicacion_lng != null) {
        await supabase.from('cliente_ubicaciones')
          .update({ latitud: p.ubicacion_lat, longitud: p.ubicacion_lng, updated_at: new Date().toISOString() })
          .eq('id', ubicacionId);
      }
    } catch (e) { console.warn('coords ubicación:', e); }
  }
}

export async function actualizarUbicacionProyecto(proyectoId, lat, lng, direccion) {
  const { error } = await supabase.from('proyectos').update({
    ubicacion_lat: lat,
    ubicacion_lng: lng,
    ubicacion_direccion: direccion || null,
    updated_at: new Date().toISOString(),
  }).eq('id', proyectoId);
  if (error) throw error;
}

// ============================================================
// REPORTES
// ============================================================
const _motivosAtraso = {}; // v8.61.0: motivo de atraso ya contestado en este lote (obra|fecha)
export async function crearReporte(r) {
  // v8.27.73: higiene del histórico de producción.
  // - Fecha FUTURA (typo) → se rechaza con mensaje claro.
  // - Reporte con >7 días de atraso → se marca retroactivo automático (cuenta para nómina,
  //   pero el dashboard de producción lo puede excluir del histórico limpio).
  const hoyLocal = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santo_Domingo' }).format(new Date());
  if (r.fecha && r.fecha > hoyLocal) {
    throw new Error(`La fecha del reporte (${r.fecha}) está en el futuro. Verifica la fecha.`);
  }
  const retro = !!(r.fecha && (new Date(hoyLocal) - new Date(r.fecha)) / 86400000 > 7);
  // v8.61.0: más de 3 días de atraso → queda pendiente de aprobación (lo marca el trigger);
  // aquí solo se pide el motivo, una vez por obra+fecha (el lote no pregunta en cada línea).
  const diasAtraso = r.fecha ? Math.round((new Date(hoyLocal) - new Date(r.fecha)) / 86400000) : 0;
  let motivoAtraso = r.motivoAtraso || null;
  if (!r.arranque && diasAtraso > 3 && !motivoAtraso) {
    const k = r.proyectoId + '|' + r.fecha;
    if (_motivosAtraso[k]) motivoAtraso = _motivosAtraso[k];
    else if (typeof window !== 'undefined') {
      motivoAtraso = (window.prompt(`Este avance es de hace ${diasAtraso} días. Queda pendiente de aprobación de la oficina.\n¿Por qué no se reportó a tiempo?`) || '').trim();
      if (!motivoAtraso) throw new Error('Para un reporte atrasado hay que decir por qué no se reportó a tiempo.');
      _motivosAtraso[k] = motivoAtraso;
    }
  }
  const { error } = await supabase.from('reportes').insert({
    id: r.id, proyecto_id: r.proyectoId, area_id: r.areaId, tarea_id: r.tareaId,
    fecha: r.fecha,
    retroactivo: r.retroactivo != null ? !!r.retroactivo : retro,
    ...(r.arranque ? { arranque: true } : {}), // v8.61.0
    ...(motivoAtraso ? { atraso_motivo: motivoAtraso } : {}),
    m2: r.m2 ?? null, rollos: r.rollos ?? null, cubetas: r.cubetas ?? null,
    nota: r.nota || null, supervisor: r.supervisor, supervisor_id: r.supervisorId,
    // v8.9.11: audio + IA
    audio_url: r.audioUrl || null,
    transcripcion: r.transcripcion || null,
    // v8.50.0 (ticket Miguel M.): reparación/retoque — se marca en datos_ia y queda
    // excluido de nómina desde el origen (el avance/producción lo filtran por el flag).
    datos_ia: { ...(r.datosIA || {}), ...(r.reparacion ? { reparacion: true } : {}) },
    ...(r.reparacion ? { excluir_nomina: true } : {}),
  });
  if (error) throw error;

  // v8.9.25: audit
  const ctx = getAuditContext();
  registrarAudit({
    usuarioId: r.personaId || ctx.usuarioId, usuarioNombre: ctx.usuarioNombre,
    accion: 'reporte.creado',
    recursoTipo: 'reporte', recursoId: r.id,
    datosDespues: { proyectoId: r.proyectoId, fecha: r.fecha, m2: r.m2, areaId: r.areaId },
    severidad: 'info',
  });
}

// v8.27.78: guardar el contacto de REPORTES del cliente (correo/teléfono a quien se le
// envían los reportes de la obra) sin pasar por el update completo del proyecto.
export async function guardarContactoReportesProyecto(proyectoId, { email, telefono, nombre } = {}) {
  const u = { updated_at: new Date().toISOString() };
  if (email !== undefined) u.contacto_cliente_email = email || '';
  if (telefono !== undefined) u.contacto_cliente_telefono = telefono || '';
  if (nombre !== undefined) u.contacto_cliente_nombre = nombre || '';
  const { error } = await supabase.from('proyectos').update(u).eq('id', proyectoId);
  if (error) throw error;
}

// v8.42.3: medidor de consumo de IA — lecturas para el panel (owner).
export async function listarUsoIA({ desde } = {}) {
  let q = supabase.from('ai_usage')
    .select('created_at, funcion, usuario_nombre, modelo, input_tokens, output_tokens')
    .order('created_at', { ascending: false }).limit(5000);
  if (desde) q = q.gte('created_at', desde);
  const { data, error } = await q;
  if (error) { console.warn('listarUsoIA:', error.message); return []; }
  return data || [];
}

// v8.27.77 (ticket Miguel "m² duplicados entre quincenas"): marcar/desmarcar un reporte
// como EXCLUIDO de la nómina (trabajo ya pagado en un corte anterior que se re-reportó).
// v8.50.3: con CONSTANCIA — motivo, quién y cuándo (caso Despertar: pagado por adelantado).
export async function marcarExclusionNominaReporte(reporteId, excluir, { motivo, porId } = {}) {
  const { error } = await supabase.from('reportes')
    .update({
      excluir_nomina: !!excluir,
      excluir_nomina_motivo: excluir ? (motivo || null) : null,
      excluir_nomina_por_id: excluir ? (porId || null) : null,
      excluir_nomina_at: excluir ? new Date().toISOString() : null,
    }).eq('id', reporteId);
  if (error) throw error;
}

// ============================================================
// NOTIFICACIÓN POR CORREO
// ============================================================
export async function enviarCorreoReporte(destinatarios, asunto, html, opciones = {}) {
  try {
    const { cc } = opciones; // v8.27.40: soporte de copia (CC)
    await fetch('/api/enviar-reporte', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ destinatarios, asunto, html, ...(cc ? { cc } : {}) }),
    });
  } catch (e) { console.warn('Correo no enviado:', e); }
}

// ============================================================
// ENVÍOS
// ============================================================
export async function crearEnvio(e) {
  const { error } = await supabase.from('envios').insert({
    id: e.id, proyecto_id: e.proyectoId, material_id: e.materialId,
    cantidad: e.cantidad, fecha: e.fecha, pdf_ref: e.pdfRef || null,
    costo_unidad: e.costoUnidad ?? null,
    costo_total: e.costoTotal ?? null,
    areas_asignadas: e.areasAsignadas || [], // v8.9.6
  });
  if (error) throw error;
}

export async function crearEnviosLote(envios) {
  const rows = envios.map(e => ({
    id: e.id, proyecto_id: e.proyectoId, material_id: e.materialId,
    cantidad: e.cantidad, fecha: e.fecha, pdf_ref: e.pdfRef || null,
    costo_unidad: e.costoUnidad ?? null,
    costo_total: e.costoTotal ?? null,
    areas_asignadas: e.areasAsignadas || [], // v8.9.6
  }));
  const { error } = await supabase.from('envios').insert(rows);
  if (error) throw error;
}

export async function eliminarEnvio(envioId) {
  const { error } = await supabase.from('envios').delete().eq('id', envioId);
  if (error) throw error;
}

// v8.9.7: Actualizar costo de un envío ya registrado
export async function actualizarCostoEnvio(envioId, costoUnidad, cantidad) {
  const costoTotal = (parseFloat(costoUnidad) || 0) * (parseFloat(cantidad) || 0);
  const { error } = await supabase.from('envios').update({
    costo_unidad: parseFloat(costoUnidad) || 0,
    costo_total: costoTotal,
  }).eq('id', envioId);
  if (error) throw error;
}

// ============================================================
// PERSONAL
// ============================================================
export async function reemplazarPersonal(nuevoPersonal) {
  const { data: actuales } = await supabase.from('personal').select('id, nombre');
  const idsActuales = new Set((actuales || []).map(p => p.id));
  const idsNuevos = new Set(nuevoPersonal.map(p => p.id));
  const mapActuales = Object.fromEntries((actuales || []).map(p => [p.id, p]));

  const aEliminar = [...idsActuales].filter(id => !idsNuevos.has(id));
  if (aEliminar.length > 0) {
    await supabase.from('personal').delete().in('id', aEliminar);
  }

  // Upsert solo actualiza campos mandados; no borra foto_2x2, cedula, etc.
  // v8.17.89: el `pin` ya NO se setea aquí. Cambiar PIN va por el endpoint
  // /api/auth/cambiar-pin (server hashea con bcrypt). Si el caller necesita
  // setear el PIN inicial de una persona nueva, debe hacerlo en un paso
  // separado tras este upsert.
  const rows = nuevoPersonal.map(p => ({
    id: p.id, nombre: p.nombre,
    roles: p.roles || [], maestro_id: p.maestroId || null,
    reporte_audio_habilitado: !!p.reporteAudioHabilitado, // v8.9.11
    caja_chica_habilitada: !!p.cajaChicaHabilitada, // v8.12
    facturas_habilitada: !!p.facturasHabilitada, // v8.27.36
    levantamiento_habilitado: !!p.levantamientoHabilitado, // v8.19.65
    limite_caja_chica: p.limiteCajaChica != null && p.limiteCajaChica !== '' ? Number(p.limiteCajaChica) : null,
    max_transaccion_caja_chica: p.maxTransaccionCajaChica != null && p.maxTransaccionCajaChica !== '' ? Number(p.maxTransaccionCajaChica) : null,
    // v8.17.29: dieta + hospedaje a nivel persona
    dieta_habilitada: !!p.dietaHabilitada,
    hospedaje_habilitado: !!p.hospedajeHabilitado,
    ...(p.inspeccionesHabilitada !== undefined ? { inspecciones_habilitada: !!p.inspeccionesHabilitada } : {}),
    // v8.19.76: datos RR.HH. (Odoo). Solo se incluyen si vienen definidos para
    // no pisar con null lo que ya exista (p. ej. tras enriquecer desde Odoo).
    ...(p.puesto !== undefined ? { puesto: p.puesto || null } : {}),
    ...(p.departamento !== undefined ? { departamento: p.departamento || null } : {}),
    ...(p.gerenteNombre !== undefined ? { gerente_nombre: p.gerenteNombre || null } : {}),
    ...(p.activo !== undefined ? { activo: !!p.activo } : {}), // v8.49.0
  }));
  // v8.55.2: defaultToNull:false → en el upsert masivo, la columna que falte en una fila usa su
  // DEFAULT en vez de NULL. Antes la persona NUEVA (sin inspeccionesHabilitada/activo) recibía NULL
  // porque las demás filas sí traían esas columnas → "null value in column inspecciones_habilitada".
  const { error } = await supabase.from('personal').upsert(rows, { defaultToNull: false });
  if (error) throw error;

  // v8.9.25: audit log
  const ctx = getAuditContext();
  aEliminar.forEach(id => {
    registrarAudit({
      usuarioId: ctx.usuarioId, usuarioNombre: ctx.usuarioNombre,
      accion: 'persona.eliminada',
      recursoTipo: 'persona', recursoId: id,
      recursoNombre: mapActuales[id]?.nombre || id,
      severidad: 'critical',
    });
  });
  nuevoPersonal.filter(p => !idsActuales.has(p.id)).forEach(p => {
    registrarAudit({
      usuarioId: ctx.usuarioId, usuarioNombre: ctx.usuarioNombre,
      accion: 'persona.creada',
      recursoTipo: 'persona', recursoId: p.id,
      recursoNombre: p.nombre,
      datosDespues: { nombre: p.nombre, roles: p.roles, maestroId: p.maestroId },
      severidad: 'warning',
    });
  });
}

// v8.9.11: Toggle del flag de reporte con audio IA
export async function actualizarFlagAudioPersonal(personaId, habilitado) {
  const { error } = await supabase.from('personal').update({
    reporte_audio_habilitado: !!habilitado,
  }).eq('id', personaId);
  if (error) throw error;
}

// v8.9.11: Subir audio de reporte a Supabase Storage
export async function subirAudioReporte(blob, proyectoId, reporteId) {
  const path = `${proyectoId}/${reporteId}-${Date.now()}.webm`;
  const { error } = await supabase.storage.from('reportes-audio').upload(path, blob, {
    contentType: 'audio/webm',
    upsert: false,
  });
  if (error) throw error;
  const { data } = supabase.storage.from('reportes-audio').getPublicUrl(path);
  return data.publicUrl;
}

// ============================================================
// v8.27.0: GOTERA — tickets de feedback / reporte de errores del ERP
// ============================================================
function ticketRowToObj(t) {
  return {
    id: t.id, tipo: t.tipo || 'error', titulo: t.titulo || '', descripcion: t.descripcion || '',
    modulo: t.modulo || '', pantalla: t.pantalla || '', impacto: t.impacto || 'media',
    estado: t.estado || 'abierto',
    reportadoPorId: t.reportado_por_id || null, reportadoPorNombre: t.reportado_por_nombre || '',
    reportadoPorRol: t.reportado_por_rol || '',
    screenshots: Array.isArray(t.screenshots) ? t.screenshots : [],
    audioUrl: t.audio_url || null, respuesta: t.respuesta || '',
    resueltoPorId: t.resuelto_por_id || null, notificarSolicitante: !!t.notificar_solicitante,
    createdAt: t.created_at, updatedAt: t.updated_at, resueltoAt: t.resuelto_at || null,
  };
}

// soloMios: lista solo los tickets reportados por usuarioId (para no-owner).
export async function listarTicketsSoporte({ soloMios = false, usuarioId = null } = {}) {
  let q = supabase.from('tickets_soporte').select('*').order('created_at', { ascending: false });
  if (soloMios && usuarioId) q = q.eq('reportado_por_id', usuarioId);
  const { data, error } = await q;
  if (error) throw error;
  return (data || []).map(ticketRowToObj);
}

export async function crearTicketSoporte(t) {
  const id = t.id || ('tk_' + Date.now() + Math.random().toString(36).slice(2, 6));
  const row = {
    id, tipo: t.tipo || 'error', titulo: t.titulo || null, descripcion: t.descripcion || null,
    modulo: t.modulo || null, pantalla: t.pantalla || null, impacto: t.impacto || 'media',
    estado: 'abierto',
    reportado_por_id: t.reportadoPorId || null, reportado_por_nombre: t.reportadoPorNombre || null,
    reportado_por_rol: t.reportadoPorRol || null,
    screenshots: t.screenshots || [], audio_url: t.audioUrl || null,
  };
  const { data, error } = await supabase.from('tickets_soporte').insert(row).select('*').single();
  if (error) throw error;
  return ticketRowToObj(data);
}

export async function actualizarTicketSoporte(id, campos) {
  const u = { updated_at: new Date().toISOString() };
  if (campos.estado !== undefined) {
    u.estado = campos.estado;
    if (campos.estado === 'resuelto') u.resuelto_at = new Date().toISOString();
  }
  if (campos.impacto !== undefined) u.impacto = campos.impacto;
  if (campos.respuesta !== undefined) u.respuesta = campos.respuesta;
  if (campos.resueltoPorId !== undefined) u.resuelto_por_id = campos.resueltoPorId;
  if (campos.notificarSolicitante !== undefined) u.notificar_solicitante = campos.notificarSolicitante;
  const { data, error } = await supabase.from('tickets_soporte').update(u).eq('id', id).select('*').single();
  if (error) throw error;
  return ticketRowToObj(data);
}

export async function eliminarTicketSoporte(id) {
  const { error } = await supabase.from('tickets_soporte').delete().eq('id', id);
  if (error) throw error;
}

// Screenshots → bucket público soporte-adjuntos
export async function subirScreenshotSoporte(blob, ticketId, idx) {
  const path = `${ticketId}/shot-${idx}-${Date.now()}.jpg`;
  const { error } = await supabase.storage.from('soporte-adjuntos').upload(path, blob, {
    contentType: blob.type || 'image/jpeg', upsert: false,
  });
  if (error) throw error;
  const { data } = supabase.storage.from('soporte-adjuntos').getPublicUrl(path);
  return data.publicUrl;
}

// Persistir las URLs de adjuntos (screenshots/audio) tras subirlos a Storage.
export async function guardarAdjuntosTicketSoporte(id, { screenshots, audioUrl } = {}) {
  const u = { updated_at: new Date().toISOString() };
  if (screenshots !== undefined) u.screenshots = screenshots;
  if (audioUrl !== undefined) u.audio_url = audioUrl;
  const { error } = await supabase.from('tickets_soporte').update(u).eq('id', id);
  if (error) throw error;
}

// Nota de voz → bucket público soporte-adjuntos
export async function subirAudioSoporte(blob, ticketId) {
  const path = `${ticketId}/voz-${Date.now()}.webm`;
  const { error } = await supabase.storage.from('soporte-adjuntos').upload(path, blob, {
    contentType: 'audio/webm', upsert: false,
  });
  if (error) throw error;
  const { data } = supabase.storage.from('soporte-adjuntos').getPublicUrl(path);
  return data.publicUrl;
}

// ============================================================
// SISTEMAS
// ============================================================
// v8.62.0: marcar como revisados los pendientes de la sincronización con Odoo de una obra.
export async function marcarSyncOdooRevisado(proyectoId, claves, usuario) {
  const { data } = await supabase.from('proyectos').select('sync_odoo').eq('id', proyectoId).single();
  const s = data?.sync_odoo || {};
  const descartados = [...new Set([...(s.descartados || []), ...claves])];
  const { claveRevisar } = await import('./helpers/syncOdoo.js');
  const revisar = (s.revisar || []).filter(c => !claves.includes(claveRevisar(c)));
  const { error } = await supabase.from('proyectos').update({ sync_odoo: { ...s, revisar, descartados } }).eq('id', proyectoId);
  if (error) throw error;
  registrarAudit({ ...getAuditContext(), accion: 'proyecto.sync_odoo_revisado', recursoTipo: 'proyecto', recursoId: proyectoId,
    metadata: { claves, usuario: usuario?.nombre || null } });
}

export async function guardarSistemas(sistemas) {
  // v8.61.4: se lee la versión anterior para dejar en el historial qué cambió y quién lo guardó
  // (antes no quedaba rastro: caso Acrílico Polybrite 44, 5-oct-2026).
  const { data: actuales } = await supabase.from('sistemas').select('id, data');
  const idsActuales = new Set((actuales || []).map(s => s.id));
  const previos = new Map((actuales || []).map(s => [s.id, s.data || {}]));
  const idsNuevos = new Set(Object.keys(sistemas));

  const aEliminar = [...idsActuales].filter(id => !idsNuevos.has(id));
  if (aEliminar.length > 0) {
    await supabase.from('sistemas').delete().in('id', aEliminar);
  }

  const rows = Object.values(sistemas).map(s => ({
    id: s.id, data: s, updated_at: new Date().toISOString(),
  }));
  const { error } = await supabase.from('sistemas').upsert(rows);
  if (error) throw error;

  try {
    const { diffSistema, resumenDiff } = await import('./helpers/cambiosSistema.js');
    const ctx = getAuditContext();
    const resumen = (s) => ({ nombre: s.nombre, precio_m2: s.precio_m2, tareas: (s.tareas || []).map(t => ({ id: t.id, nombre: t.nombre, peso: t.peso })) });
    Object.values(sistemas).forEach(s => {
      const antes = previos.get(s.id);
      if (!antes) {
        registrarAudit({ ...ctx, accion: 'sistema.creado', recursoTipo: 'sistema', recursoId: s.id, recursoNombre: s.nombre, datosDespues: resumen(s) });
        return;
      }
      const d = diffSistema(antes, s);
      if (!d.hayCambios) return;
      registrarAudit({ ...ctx, accion: 'sistema.editado', recursoTipo: 'sistema', recursoId: s.id, recursoNombre: s.nombre,
        datosAntes: resumen(antes), datosDespues: resumen(s), metadata: { cambios: resumenDiff(d) },
        severidad: d.quitadas.length || d.pesos.length || d.agregadas.length ? 'warning' : 'info' });
    });
    aEliminar.forEach(id => registrarAudit({ ...ctx, accion: 'sistema.eliminado', recursoTipo: 'sistema', recursoId: id,
      recursoNombre: previos.get(id)?.nombre || id, datosAntes: resumen(previos.get(id) || {}), severidad: 'warning' }));
  } catch (e) { console.warn('audit sistemas:', e?.message); }
}

export async function mergeSistemas(sistemasExistentes, sistemasNuevos) {
  const combinado = { ...sistemasExistentes };
  Object.values(sistemasNuevos).forEach(s => { combinado[s.id] = s; });
  await guardarSistemas(combinado);
  return combinado;
}

// ============================================================
// CONFIG
// ============================================================
export async function guardarConfig(config) {
  const payload = {
    costos_indirectos_pct: config.costos_indirectos_pct,
    margen_objetivo_pct: config.margen_objetivo_pct,
    updated_at: new Date().toISOString(),
  };
  // v8.19.19: solo escribimos el toggle si viene definido en el payload (así
  // guardarConfig sigue siendo retro-compatible con quien solo pase los pct).
  if (typeof config.mostrarMiProduccionNomina !== 'undefined') {
    payload.mostrar_mi_produccion_nomina = !!config.mostrarMiProduccionNomina;
  }
  const { error } = await supabase.from('config').update(payload).eq('id', 1);
  if (error) throw error;
}

// v8.25.0: orden custom de columnas del Kanban de Levantamientos.
export async function setKanbanLevOrden(orden) {
  const { error } = await supabase.from('config').update({ kanban_lev_orden: Array.isArray(orden) ? orden : null, updated_at: new Date().toISOString() }).eq('id', 1);
  if (error) throw error;
}

// ============================================================
// JORNADAS (v7.2b)
// ============================================================
export async function listarJornadasProyecto(proyectoId) {
  const { data, error } = await supabase
    .from('jornadas')
    .select('*')
    .eq('proyecto_id', proyectoId)
    .order('fecha', { ascending: false });
  if (error) throw error;
  return (data || []).map(j => ({
    id: j.id, proyectoId: j.proyecto_id, fecha: j.fecha,
    horaInicio: j.hora_inicio, iniciadaPorId: j.iniciada_por_id, iniciadaPorNombre: j.iniciada_por_nombre,
    inicioLat: j.inicio_lat, inicioLng: j.inicio_lng, inicioPrecisionM: j.inicio_precision_m, inicioDistanciaObraM: j.inicio_distancia_obra_m,
    personasPresentesIds: j.personas_presentes_ids || [],
    brigadasPresentes: j.brigadas_presentes || [], // v8.27.22
    horaFin: j.hora_fin, finalizadaPorId: j.finalizada_por_id, finalizadaPorNombre: j.finalizada_por_nombre,
    finLat: j.fin_lat, finLng: j.fin_lng, finPrecisionM: j.fin_precision_m, finDistanciaObraM: j.fin_distancia_obra_m,
    nota: j.nota,
    diaDoble: j.dia_doble || false,
    condicionDia: j.condicion_dia || 'normal',
    condicionNota: j.condicion_nota || '',
  }));
}

// v8.19.16: Una sola query con todas las jornadas en un rango (cualquier proyecto).
// Útil para calcular el live total del corte actual sin loopear ~60 proyectos.
export async function listarJornadasEnRango(desde, hasta) {
  const { data, error } = await supabase
    .from('jornadas')
    .select('*')
    .gte('fecha', desde)
    .lte('fecha', hasta);
  if (error) throw error;
  return (data || []).map(j => ({
    id: j.id, proyectoId: j.proyecto_id, fecha: j.fecha,
    personasPresentesIds: j.personas_presentes_ids || [],
    diaDoble: j.dia_doble || false,
    condicionDia: j.condicion_dia || 'normal',
    // v8.28.2: quién abrió/cerró — para el KPI "jornadas propias" del bono
    iniciadaPorId: j.iniciada_por_id || null,
    finalizadaPorId: j.finalizada_por_id || null,
  }));
}

// v8.9.30: Listar TODAS las jornadas abiertas (sin horaFin) - para "Personal en Obra Ahora"
export async function listarJornadasAbiertas() {
  const { data, error } = await supabase
    .from('jornadas')
    .select('*')
    .is('hora_fin', null)
    .order('hora_inicio', { ascending: false });
  if (error) throw error;
  return (data || []).map(j => ({
    id: j.id, proyectoId: j.proyecto_id, fecha: j.fecha,
    horaInicio: j.hora_inicio, iniciadaPorId: j.iniciada_por_id, iniciadaPorNombre: j.iniciada_por_nombre,
    inicioLat: j.inicio_lat, inicioLng: j.inicio_lng, inicioPrecisionM: j.inicio_precision_m, inicioDistanciaObraM: j.inicio_distancia_obra_m,
    personasPresentesIds: j.personas_presentes_ids || [],
    brigadasPresentes: j.brigadas_presentes || [], // v8.27.22
    horaFin: j.hora_fin, finalizadaPorId: j.finalizada_por_id, finalizadaPorNombre: j.finalizada_por_nombre,
    finLat: j.fin_lat, finLng: j.fin_lng, finPrecisionM: j.fin_precision_m, finDistanciaObraM: j.fin_distancia_obra_m,
    nota: j.nota,
    diaDoble: j.dia_doble || false,
    condicionDia: j.condicion_dia || 'normal',
    condicionNota: j.condicion_nota || '',
  }));
}

export async function obtenerJornadaHoy(proyectoId, fecha) {
  const { data, error } = await supabase
    .from('jornadas')
    .select('*')
    .eq('proyecto_id', proyectoId)
    .eq('fecha', fecha)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return {
    id: data.id, proyectoId: data.proyecto_id, fecha: data.fecha,
    horaInicio: data.hora_inicio, iniciadaPorId: data.iniciada_por_id, iniciadaPorNombre: data.iniciada_por_nombre,
    inicioLat: data.inicio_lat, inicioLng: data.inicio_lng, inicioPrecisionM: data.inicio_precision_m, inicioDistanciaObraM: data.inicio_distancia_obra_m,
    personasPresentesIds: data.personas_presentes_ids || [],
    brigadasPresentes: data.brigadas_presentes || [], // v8.27.22
    horaFin: data.hora_fin, finalizadaPorId: data.finalizada_por_id, finalizadaPorNombre: data.finalizada_por_nombre,
    finLat: data.fin_lat, finLng: data.fin_lng, finPrecisionM: data.fin_precision_m, finDistanciaObraM: data.fin_distancia_obra_m,
    nota: data.nota,
    diaDoble: data.dia_doble || false,
    condicionDia: data.condicion_dia || 'normal',
    condicionNota: data.condicion_nota || '',
  };
}

// v8.27.65: trae la jornada ABIERTA (sin hora_fin) más reciente del proyecto, sin importar
// la fecha. Sirve para que un turno que cruza medianoche siga siendo finalizable a mano
// (antes la vista se ataba a fecha===hoy y "perdía" la jornada al cambiar el día).
export async function obtenerJornadaAbiertaProyecto(proyectoId) {
  const { data, error } = await supabase
    .from('jornadas')
    .select('*')
    .eq('proyecto_id', proyectoId)
    .is('hora_fin', null)
    .order('fecha', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return {
    id: data.id, proyectoId: data.proyecto_id, fecha: data.fecha,
    horaInicio: data.hora_inicio, iniciadaPorId: data.iniciada_por_id, iniciadaPorNombre: data.iniciada_por_nombre,
    inicioLat: data.inicio_lat, inicioLng: data.inicio_lng, inicioPrecisionM: data.inicio_precision_m, inicioDistanciaObraM: data.inicio_distancia_obra_m,
    personasPresentesIds: data.personas_presentes_ids || [],
    brigadasPresentes: data.brigadas_presentes || [],
    horaFin: data.hora_fin, finalizadaPorId: data.finalizada_por_id, finalizadaPorNombre: data.finalizada_por_nombre,
    finLat: data.fin_lat, finLng: data.fin_lng, finPrecisionM: data.fin_precision_m, finDistanciaObraM: data.fin_distancia_obra_m,
    nota: data.nota,
    diaDoble: data.dia_doble || false,
    condicionDia: data.condicion_dia || 'normal',
    condicionNota: data.condicion_nota || '',
  };
}

export async function iniciarJornada(j) {
  const row = {
    id: j.id, proyecto_id: j.proyectoId, fecha: j.fecha,
    hora_inicio: j.horaInicio, iniciada_por_id: j.iniciadaPorId, iniciada_por_nombre: j.iniciadaPorNombre,
    inicio_lat: j.inicioLat ?? null, inicio_lng: j.inicioLng ?? null,
    inicio_precision_m: j.inicioPrecisionM ?? null, inicio_distancia_obra_m: j.inicioDistanciaObraM ?? null,
    personas_presentes_ids: j.personasPresentesIds || [],
    brigadas_presentes: j.brigadasPresentes || [], // v8.27.22
    nota: j.nota || null,
  };
  const { error } = await supabase.from('jornadas').insert(row);
  if (error) throw error;
}

export async function actualizarPersonasJornada(jornadaId, personasIds, brigadasPresentes = null) {
  const patch = {
    personas_presentes_ids: personasIds,
    updated_at: new Date().toISOString(),
  };
  if (brigadasPresentes != null) patch.brigadas_presentes = brigadasPresentes; // v8.27.22
  const { error } = await supabase.from('jornadas').update(patch).eq('id', jornadaId);
  if (error) throw error;
}

export async function finalizarJornada(jornadaId, datos) {
  const { error } = await supabase.from('jornadas').update({
    hora_fin: datos.horaFin,
    finalizada_por_id: datos.finalizadaPorId,
    finalizada_por_nombre: datos.finalizadaPorNombre,
    fin_lat: datos.finLat ?? null,
    fin_lng: datos.finLng ?? null,
    fin_precision_m: datos.finPrecisionM ?? null,
    fin_distancia_obra_m: datos.finDistanciaObraM ?? null,
    condicion_dia: datos.condicionDia || 'normal',
    condicion_nota: datos.condicionNota || null,
    updated_at: new Date().toISOString(),
  }).eq('id', jornadaId);
  if (error) throw error;

  // Auto-debitar dieta de la caja chica del maestro responsable cuando el proyecto
  // tenga dieta_modo='auto'. Idempotente: si ya hay dieta para esta jornada, no duplica.
  try {
    await aplicarDietaAutoSiCorresponde(jornadaId);
  } catch (e) {
    // No bloquea el cierre de la jornada si el debit falla. Lo loggea.
    console.warn('aplicarDietaAuto falló:', e?.message);
  }
}

// Inserta el movimiento de dieta en caja_chica_movimientos si el proyecto está en
// modo 'auto' y aún no se ha cobrado para esa fecha. Devuelve el movimiento creado o null.
export async function aplicarDietaAutoSiCorresponde(jornadaId) {
  const { data: jr } = await supabase.from('jornadas')
    .select('id, fecha, proyecto_id, personas_presentes_ids')
    .eq('id', jornadaId).single();
  if (!jr) return null;

  const { data: proy } = await supabase.from('proyectos')
    .select('id, maestro_id, dieta_diaria_rd, dieta_modo')
    .eq('id', jr.proyecto_id).single();
  if (!proy || proy.dieta_modo !== 'auto') return null;
  const monto = Number(proy.dieta_diaria_rd || 0);
  if (monto <= 0) return null;

  // Titular de la caja: el maestro principal del proyecto. Si no hay, no aplica.
  const titularId = proy.maestro_id;
  if (!titularId) return null;

  // Idempotencia: si ya existe una dieta para este proyecto + persona + fecha, no duplicar.
  const { data: existente } = await supabase.from('caja_chica_movimientos')
    .select('id').eq('persona_id', titularId).eq('proyecto_id', proy.id)
    .eq('fecha', jr.fecha).eq('tipo', 'dieta').limit(1);
  if (existente && existente.length > 0) return null;

  return await crearMovimientoCajaChica({
    personaId: titularId,
    proyectoId: proy.id,
    fecha: jr.fecha,
    tipo: 'dieta',
    monto,
    concepto: 'Dieta diaria automática',
    status: 'aprobado', // automática = pre-aprobada
    aprobadoPorId: null,
    creadoPorId: null,
  });
}

// Versión MANUAL: el maestro/admin marca "consumí dieta de hoy" desde la jornada.
// Hace lo mismo pero sin requerir modo='auto' del proyecto.
export async function registrarDietaManual({ proyectoId, fecha, personaId, creadoPorId = null }) {
  const { data: proy } = await supabase.from('proyectos')
    .select('id, dieta_diaria_rd, dieta_modo').eq('id', proyectoId).single();
  if (!proy) throw new Error('Proyecto no encontrado');
  const monto = Number(proy.dieta_diaria_rd || 0);
  if (monto <= 0) throw new Error('El proyecto no tiene dieta diaria configurada');

  const { data: existente } = await supabase.from('caja_chica_movimientos')
    .select('id').eq('persona_id', personaId).eq('proyecto_id', proy.id)
    .eq('fecha', fecha).eq('tipo', 'dieta').limit(1);
  if (existente && existente.length > 0) {
    throw new Error('Ya hay una dieta registrada para esta fecha en este proyecto');
  }

  return await crearMovimientoCajaChica({
    personaId,
    proyectoId: proy.id,
    fecha,
    tipo: 'dieta',
    monto,
    concepto: 'Dieta diaria (manual)',
    status: 'aprobado',
    creadoPorId,
  });
}

// ============================================================
// v8.17.29 — CONFIG GLOBAL DE DIETA + HOSPEDAJE
// ============================================================
// Una sola fila (id='default') con los montos en RD$ que la empresa paga
// por desayuno/comida/cena/hotel. El admin puede ajustarlos desde
// Configuración → Caja Chica. Si la tabla aún no existe (migración 012 sin
// aplicar), devolvemos defaults para que la UI no truene.
const CONFIG_DIETA_DEFAULTS = {
  desayunoRd: 200,
  comidaRd: 350,
  cenaRd: 350,
  hotelRd: 900,
};

export async function obtenerConfigDieta() {
  try {
    const { data, error } = await supabase
      .from('config_dieta')
      .select('id, desayuno_rd, comida_rd, cena_rd, hotel_rd, updated_at, updated_por_id')
      .eq('id', 'default')
      .maybeSingle();
    if (error) throw error;
    if (!data) return { ...CONFIG_DIETA_DEFAULTS, updatedAt: null, updatedPorId: null };
    return {
      desayunoRd: Number(data.desayuno_rd ?? CONFIG_DIETA_DEFAULTS.desayunoRd),
      comidaRd: Number(data.comida_rd ?? CONFIG_DIETA_DEFAULTS.comidaRd),
      cenaRd: Number(data.cena_rd ?? CONFIG_DIETA_DEFAULTS.cenaRd),
      hotelRd: Number(data.hotel_rd ?? CONFIG_DIETA_DEFAULTS.hotelRd),
      updatedAt: data.updated_at || null,
      updatedPorId: data.updated_por_id || null,
    };
  } catch (e) {
    console.warn('obtenerConfigDieta fallback a defaults:', e?.message);
    return { ...CONFIG_DIETA_DEFAULTS, updatedAt: null, updatedPorId: null };
  }
}

export async function actualizarConfigDieta({ desayunoRd, comidaRd, cenaRd, hotelRd, updatedPorId = null }) {
  const updates = {
    id: 'default',
    updated_at: new Date().toISOString(),
    updated_por_id: updatedPorId,
  };
  if (desayunoRd !== undefined) updates.desayuno_rd = Number(desayunoRd) || 0;
  if (comidaRd !== undefined) updates.comida_rd = Number(comidaRd) || 0;
  if (cenaRd !== undefined) updates.cena_rd = Number(cenaRd) || 0;
  if (hotelRd !== undefined) updates.hotel_rd = Number(hotelRd) || 0;
  const { error } = await supabase
    .from('config_dieta')
    .upsert(updates, { onConflict: 'id' });
  if (error) throw error;
  return await obtenerConfigDieta();
}

// ============================================================
// v8.17.49 — PROPIEDADES DE LA EMPRESA (apartamentos, casas)
// ============================================================
// Maestro de propiedades + log de estadías (persona × noche × propiedad).
// Usado para controlar el apartamento de Punta Cana y futuros.

const propiedadRowToObj = (p) => ({
  id: p.id,
  nombre: p.nombre,
  direccion: p.direccion || '',
  ubicacionLat: p.ubicacion_lat !== null ? Number(p.ubicacion_lat) : null,
  ubicacionLng: p.ubicacion_lng !== null ? Number(p.ubicacion_lng) : null,
  ubicacionDireccionTexto: p.ubicacion_direccion_texto || '',
  googleMapsLink: p.google_maps_link || '',
  capacidad: p.capacidad || 0,
  llaveCodigo: p.llave_codigo || '',
  notas: p.notas || '',
  activo: !!p.activo,
  createdAt: p.created_at,
  updatedAt: p.updated_at,
});

const estadiaRowToObj = (e) => ({
  id: e.id,
  propiedadId: e.propiedad_id,
  personaId: e.persona_id,
  proyectoId: e.proyecto_id || null,
  fecha: e.fecha,
  nota: e.nota || '',
  creadoPorId: e.creado_por_id || null,
  createdAt: e.created_at,
});

export async function listarPropiedadesEmpresa({ soloActivas = false } = {}) {
  try {
    let q = supabase.from('propiedades_empresa').select('*').order('nombre');
    if (soloActivas) q = q.eq('activo', true);
    const { data, error } = await q;
    if (error) throw error;
    return (data || []).map(propiedadRowToObj);
  } catch (e) {
    console.warn('listarPropiedadesEmpresa fallback (sin migration aún?):', e?.message);
    return [];
  }
}

export async function crearPropiedadEmpresa(prop) {
  const id = prop.id || ('prop_' + Date.now() + Math.random().toString(36).slice(2, 6));
  const row = {
    id,
    nombre: prop.nombre,
    direccion: prop.direccion || null,
    ubicacion_lat: prop.ubicacionLat ?? null,
    ubicacion_lng: prop.ubicacionLng ?? null,
    ubicacion_direccion_texto: prop.ubicacionDireccionTexto || null,
    google_maps_link: prop.googleMapsLink || null,
    capacidad: prop.capacidad ? Number(prop.capacidad) : null,
    llave_codigo: prop.llaveCodigo || null,
    notas: prop.notas || null,
    activo: prop.activo !== false,
  };
  const { data, error } = await supabase.from('propiedades_empresa').insert(row).select('*').single();
  if (error) throw error;
  return propiedadRowToObj(data);
}

export async function actualizarPropiedadEmpresa(id, campos) {
  const updates = { updated_at: new Date().toISOString() };
  if (campos.nombre !== undefined) updates.nombre = campos.nombre;
  if (campos.direccion !== undefined) updates.direccion = campos.direccion || null;
  if (campos.ubicacionLat !== undefined) updates.ubicacion_lat = campos.ubicacionLat ?? null;
  if (campos.ubicacionLng !== undefined) updates.ubicacion_lng = campos.ubicacionLng ?? null;
  if (campos.ubicacionDireccionTexto !== undefined) updates.ubicacion_direccion_texto = campos.ubicacionDireccionTexto || null;
  if (campos.googleMapsLink !== undefined) updates.google_maps_link = campos.googleMapsLink || null;
  if (campos.capacidad !== undefined) updates.capacidad = campos.capacidad ? Number(campos.capacidad) : null;
  if (campos.llaveCodigo !== undefined) updates.llave_codigo = campos.llaveCodigo || null;
  if (campos.notas !== undefined) updates.notas = campos.notas || null;
  if (campos.activo !== undefined) updates.activo = !!campos.activo;
  const { error } = await supabase.from('propiedades_empresa').update(updates).eq('id', id);
  if (error) throw error;
}

export async function eliminarPropiedadEmpresa(id) {
  // Hard delete elimina cascada las estadías. Para soft delete usar activo=false.
  const { error } = await supabase.from('propiedades_empresa').delete().eq('id', id);
  if (error) throw error;
}

// Listar estadías. Filtros opcionales: propiedadId, personaId, proyectoId,
// rango de fechas (fechaDesde/fechaHasta).
export async function listarEstadiasEmpresa({ propiedadId = null, personaId = null, proyectoId = null, fechaDesde = null, fechaHasta = null } = {}) {
  try {
    let q = supabase.from('estadias_empresa').select('*').order('fecha', { ascending: false });
    if (propiedadId) q = q.eq('propiedad_id', propiedadId);
    if (personaId) q = q.eq('persona_id', personaId);
    if (proyectoId) q = q.eq('proyecto_id', proyectoId);
    if (fechaDesde) q = q.gte('fecha', fechaDesde);
    if (fechaHasta) q = q.lte('fecha', fechaHasta);
    const { data, error } = await q;
    if (error) throw error;
    return (data || []).map(estadiaRowToObj);
  } catch (e) {
    console.warn('listarEstadiasEmpresa fallback:', e?.message);
    return [];
  }
}

// Crea una o varias estadías. Útil para marcar múltiples noches de varias
// personas al mismo tiempo (ej: lunes-jueves de Juan + Pedro = 6 filas).
export async function crearEstadiaEmpresa({ propiedadId, personaId, proyectoId = null, fecha, nota = null, creadoPorId = null }) {
  const id = 'es_' + Date.now() + Math.random().toString(36).slice(2, 6);
  const row = {
    id,
    propiedad_id: propiedadId,
    persona_id: personaId,
    proyecto_id: proyectoId,
    fecha,
    nota,
    creado_por_id: creadoPorId,
  };
  const { data, error } = await supabase.from('estadias_empresa').insert(row).select('*').single();
  if (error) {
    // Si es violación de uq_estadia_persona_propiedad_fecha, ya existe esa noche → ignorar silencioso.
    if (error.code === '23505') {
      console.log('Estadía ya existe para esta persona+propiedad+fecha — ignorando.');
      return null;
    }
    throw error;
  }
  return estadiaRowToObj(data);
}

export async function eliminarEstadiaEmpresa(id) {
  const { error } = await supabase.from('estadias_empresa').delete().eq('id', id);
  if (error) throw error;
}

// Helper para reservas en rango: crea N noches × M personas en una propiedad.
// Devuelve cuántas se crearon (puede ser menor que N×M si había duplicadas).
export async function crearReservaEnRango({ propiedadId, personasIds, proyectoId = null, fechaDesde, fechaHasta, nota = null, creadoPorId = null }) {
  if (!fechaDesde || !fechaHasta || !Array.isArray(personasIds) || personasIds.length === 0) return 0;
  // Generar todas las fechas en el rango (inclusive)
  const fechas = [];
  const d = new Date(fechaDesde + 'T12:00:00');
  const fin = new Date(fechaHasta + 'T12:00:00');
  while (d <= fin) {
    fechas.push(d.toISOString().split('T')[0]);
    d.setDate(d.getDate() + 1);
  }
  let creadas = 0;
  for (const fecha of fechas) {
    for (const personaId of personasIds) {
      try {
        const r = await crearEstadiaEmpresa({ propiedadId, personaId, proyectoId, fecha, nota, creadoPorId });
        if (r) creadas++;
      } catch (e) { console.warn('Error creando estadía', personaId, fecha, e?.message); }
    }
  }
  return creadas;
}

// ============================================================
// v8.17.52 — AVANCES DE UNIDADES (log diario por espacio)
// ============================================================
// Para proyectos tipoAvance='unidades' (edificios/torres/niveles/espacios),
// permitir reportar cuántas unidades de cada tipo se completaron cada día.
// El campo `espacio.completadas` (en estructuraUnidades jsonb) se mantiene
// sincronizado con la suma de los registros aquí.

const avanceUnidadRowToObj = (a) => ({
  id: a.id,
  proyectoId: a.proyecto_id,
  torreId: a.torre_id,
  nivelId: a.nivel_id,
  espacioId: a.espacio_id,
  tipo: a.tipo || '',
  fecha: a.fecha,
  cantidad: Number(a.cantidad || 0),
  nota: a.nota || '',
  creadoPorId: a.creado_por_id || null,
  createdAt: a.created_at,
});

// Listar avances con filtros opcionales (rango de fechas, proyecto, etc).
export async function listarAvancesUnidades({ proyectoId = null, espacioId = null, torreId = null, nivelId = null, fechaDesde = null, fechaHasta = null } = {}) {
  try {
    let q = supabase.from('avances_unidades').select('*').order('fecha', { ascending: false });
    if (proyectoId) q = q.eq('proyecto_id', proyectoId);
    if (espacioId) q = q.eq('espacio_id', espacioId);
    if (torreId) q = q.eq('torre_id', torreId);
    if (nivelId) q = q.eq('nivel_id', nivelId);
    if (fechaDesde) q = q.gte('fecha', fechaDesde);
    if (fechaHasta) q = q.lte('fecha', fechaHasta);
    const { data, error } = await q;
    if (error) throw error;
    return (data || []).map(avanceUnidadRowToObj);
  } catch (e) {
    console.warn('listarAvancesUnidades fallback (¿migration 015 sin aplicar?):', e?.message);
    return [];
  }
}

// Crea un registro de avance Y suma al `completadas` del espacio correspondiente.
// Devuelve { avance, proyectoActualizado } para que el caller pueda refrescar.
export async function crearAvanceUnidad({ proyectoId, torreId, nivelId, espacioId, tipo, fecha, cantidad, nota = null, creadoPorId = null }) {
  if (!proyectoId || !torreId || !nivelId || !espacioId || !fecha || !cantidad) {
    throw new Error('crearAvanceUnidad: faltan campos obligatorios');
  }
  const cant = Number(cantidad);
  if (!Number.isFinite(cant) || cant <= 0) throw new Error('cantidad debe ser > 0');

  const id = 'av_' + Date.now() + Math.random().toString(36).slice(2, 6);
  const row = {
    id,
    proyecto_id: proyectoId,
    torre_id: torreId,
    nivel_id: nivelId,
    espacio_id: espacioId,
    tipo: tipo || null,
    fecha,
    cantidad: cant,
    nota,
    creado_por_id: creadoPorId,
  };
  const { data, error } = await supabase.from('avances_unidades').insert(row).select('*').single();
  if (error) throw error;

  // Sumar al `completadas` del espacio en estructuraUnidades del proyecto.
  // No usamos triggers para mantenerlo simple — la sincronización es responsabilidad del caller.
  // Si el espacio ya alcanzó `cantidad` máxima, no la pasamos.
  try {
    const { data: proy } = await supabase.from('proyectos').select('estructura_unidades').eq('id', proyectoId).single();
    const estructura = proy?.estructura_unidades || [];
    const nueva = estructura.map(t => {
      if (t.id !== torreId) return t;
      return {
        ...t,
        niveles: (t.niveles || []).map(n => {
          if (n.id !== nivelId) return n;
          return {
            ...n,
            espacios: (n.espacios || []).map(e => {
              if (e.id !== espacioId) return e;
              const nuevaCompletadas = Math.min((e.completadas || 0) + cant, e.cantidad || Infinity);
              return { ...e, completadas: nuevaCompletadas };
            }),
          };
        }),
      };
    });
    await supabase.from('proyectos').update({ estructura_unidades: nueva, updated_at: new Date().toISOString() }).eq('id', proyectoId);
  } catch (e) {
    console.warn('No se pudo actualizar completadas del espacio:', e?.message);
  }

  return avanceUnidadRowToObj(data);
}

// Eliminar un avance y restar del `completadas` del espacio.
export async function eliminarAvanceUnidad(id) {
  // Leer primero para saber qué restar.
  const { data: av } = await supabase.from('avances_unidades').select('*').eq('id', id).single();
  if (!av) return;
  const { error } = await supabase.from('avances_unidades').delete().eq('id', id);
  if (error) throw error;
  // Restar del espacio
  try {
    const { data: proy } = await supabase.from('proyectos').select('estructura_unidades').eq('id', av.proyecto_id).single();
    const estructura = proy?.estructura_unidades || [];
    const nueva = estructura.map(t => {
      if (t.id !== av.torre_id) return t;
      return {
        ...t,
        niveles: (t.niveles || []).map(n => {
          if (n.id !== av.nivel_id) return n;
          return {
            ...n,
            espacios: (n.espacios || []).map(e => {
              if (e.id !== av.espacio_id) return e;
              const nuevaCompletadas = Math.max((e.completadas || 0) - Number(av.cantidad || 0), 0);
              return { ...e, completadas: nuevaCompletadas };
            }),
          };
        }),
      };
    });
    await supabase.from('proyectos').update({ estructura_unidades: nueva, updated_at: new Date().toISOString() }).eq('id', av.proyecto_id);
  } catch (e) {
    console.warn('No se pudo restar completadas del espacio:', e?.message);
  }
}

// Helper para reportar varios espacios de una sola vez (modal "Reportar avance del día").
// avances = [{ torreId, nivelId, espacioId, tipo, cantidad }, ...]
// Si una entrada tiene cantidad <= 0, se ignora.
export async function reportarAvanceDelDia({ proyectoId, fecha, avances, nota = null, creadoPorId = null }) {
  if (!Array.isArray(avances) || avances.length === 0) return [];
  const resultados = [];
  for (const a of avances) {
    if (!a.cantidad || Number(a.cantidad) <= 0) continue;
    try {
      const r = await crearAvanceUnidad({
        proyectoId,
        torreId: a.torreId,
        nivelId: a.nivelId,
        espacioId: a.espacioId,
        tipo: a.tipo,
        fecha,
        cantidad: a.cantidad,
        nota,
        creadoPorId,
      });
      resultados.push(r);
    } catch (e) {
      console.warn('Error creando avance', a, e?.message);
    }
  }
  return resultados;
}

// ============================================================
// ESTADOS DE PROYECTO (v8)
// ============================================================
// v8.17.58/59: estados que requieren validación de location + al menos un contacto.
// PR E (v8.17.59) suma 'planificado' al set.
const ESTADOS_REQUIEREN_LOCATION_Y_CONTACTO = new Set(['planificado', 'en_ejecucion']);

// v8.17.58: valida que un proyecto tenga location + ≥1 contacto antes de pasar
// a ciertos estados. Tira Error con mensaje legible si no cumple. Exportada
// para que la UI pueda mostrar el motivo concreto.
// v8.17.59: además, valida requisitos específicos por estado destino:
//   - 'planificado': supervisor o maestro asignado + fecha_estimada_inicio.
//   - 'en_ejecucion': modo_pago_mano_obra definido + (si aplicaDieta) dieta_modo.
export async function validarRequisitosCambioEstado(proyectoId, estadoNuevo) {
  if (estadoNuevo !== 'planificado' && estadoNuevo !== 'en_ejecucion' && estadoNuevo !== 'facturado') return;

  const { data: p } = await supabase
    .from('proyectos')
    .select('ubicacion_lat, ubicacion_lng, contacto_principal_id, contacto_cliente_nombre, contacto_cliente_telefono, contacto_cliente_email, supervisor_id, maestro_id, fecha_estimada_inicio, valor_cotizacion, monto_final_cubicado')
    .eq('id', proyectoId).single();

  const faltantes = [];

  // Comunes (location + contacto) — aplican a planificado y en_ejecucion
  if (ESTADOS_REQUIEREN_LOCATION_Y_CONTACTO.has(estadoNuevo)) {
    if (p?.ubicacion_lat == null || p?.ubicacion_lng == null) faltantes.push('ubicación (lat/lng)');
    // v8.17.71: además del FK `contacto_principal_id` (sistema nuevo) y la tabla
    // M:N `proyecto_contactos` (PR D), aceptamos los campos legacy de texto
    // (contacto_cliente_nombre/telefono/email). Antes de PR D los proyectos
    // guardaban el contacto directo como texto plano en la tabla proyectos —
    // el UI sigue mostrándolos como contacto válido (carta de acceso, lista,
    // etc), así que la validación tiene que reconocerlos también.
    let tieneContacto = !!p?.contacto_principal_id;
    if (!tieneContacto) {
      const legacy = `${p?.contacto_cliente_nombre || ''}${p?.contacto_cliente_telefono || ''}${p?.contacto_cliente_email || ''}`.trim();
      tieneContacto = !!legacy;
    }
    if (!tieneContacto) {
      const { count } = await supabase
        .from('proyecto_contactos')
        .select('*', { count: 'exact', head: true })
        .eq('proyecto_id', proyectoId);
      tieneContacto = (count || 0) > 0;
    }
    if (!tieneContacto) faltantes.push('al menos un contacto del cliente');
  }



  // v8.56.0: PLANIFICAR una obra exige tenerla completa — ahí es donde se decide quién la
  // hace, cuándo y a qué precio. 'aprobado' sigue libre: entra desde Odoo con lo que traiga.
  // Antes 'planificado' solo pedía supervisor-o-maestro y fecha estimada, y 'en_ejecucion'
  // solo ubicación y contacto: las obras llegaban al techo sin maestro, sin supervisor y
  // sin precio de mano de obra, y el hueco aparecía el día de la nómina (18 de 20 obras
  // aprobadas estaban así en oct-2026). Ejecución mantiene el mismo requisito.
  if (estadoNuevo === 'planificado' || estadoNuevo === 'en_ejecucion') {
    const { data: full } = await supabase.from('proyectos')
      .select('maestro_id, supervisor_id, fecha_inicio, fecha_estimada_inicio, ubicacion_lat, ubicacion_lng, sistema_id, areas, valor_cotizacion, modo_pago_mano_obra, precio_m2_fijo_maestro, precios_tareas_m2, precios_mano_obra_tareas')
      .eq('id', proyectoId).single();
    // El costo/día del maestro vive en costos_dia_proyecto (por obra + persona).
    let costoDiaConfigurado = 0;
    if (full?.maestro_id && ['dia', 'dia_m2'].includes(full?.modo_pago_mano_obra)) {
      const { data: cd } = await supabase.from('costos_dia_proyecto')
        .select('costo_dia').eq('proyecto_id', proyectoId).eq('persona_id', full.maestro_id).maybeSingle();
      costoDiaConfigurado = cd?.costo_dia || 0;
    }
    // v8.61.2: con los sistemas, también exige precio de venta en las áreas (sin él la obra vale RD$0).
    let sistemasObra = null;
    const sidsObra = [...new Set([full?.sistema_id, ...((full?.areas || []).map(a => a.sistemaId))].filter(Boolean))];
    if (sidsObra.length) {
      const { data: ss } = await supabase.from('sistemas').select('id, data').in('id', sidsObra);
      sistemasObra = Object.fromEntries((ss || []).map(s => [s.id, s.data || {}]));
    }
    const faltaObra = faltantesParaEjecucion({
      maestroId: full?.maestro_id, supervisorId: full?.supervisor_id,
      fechaInicio: full?.fecha_inicio, fechaEstimadaInicio: full?.fecha_estimada_inicio,
      ubicacionLat: full?.ubicacion_lat, ubicacionLng: full?.ubicacion_lng,
      sistemaId: full?.sistema_id, areas: full?.areas || [], valorCotizacion: full?.valor_cotizacion,
      modoPagoManoObra: full?.modo_pago_mano_obra, precioM2FijoMaestro: full?.precio_m2_fijo_maestro,
      preciosTareasM2: full?.precios_tareas_m2, preciosManoObraTareas: full?.precios_mano_obra_tareas,
      costoDiaConfigurado,
    }, { tieneContacto: true, sistemas: sistemasObra }); // ubicación y contacto ya se revisaron arriba
    faltaObra.forEach(x => { if (!faltantes.includes(x)) faltantes.push(x); });
  }

  // v8.17.63: pasar a 'facturado' requiere tener cargado tanto el valor de la
  // cotización como el monto final cubicado (real). Sin estos dos, no se puede
  // emitir factura ni calcular margen real.
  if (estadoNuevo === 'facturado') {
    if (p?.valor_cotizacion == null) faltantes.push('valor cotizado (RD$) del proyecto');
    if (p?.monto_final_cubicado == null) faltantes.push('monto final cubicado (RD$)');
  }

  if (faltantes.length > 0) {
    const comoSeLlama = estadoNuevo === 'en_ejecucion' ? 'ARRANCAR la obra'
      : estadoNuevo === 'planificado' ? 'PLANIFICAR la obra' : `pasar a ${estadoNuevo}`;
    throw new Error(`Para ${comoSeLlama} falta:\n\n${faltantes.map(f => '• ' + f).join('\n')}\n\nComplétalo en la ficha de la obra y vuelve a intentarlo.`);
  }
}

export async function cambiarEstadoProyecto(proyectoId, estadoNuevo, usuario, nota, datosExtra = {}) {
  // v8.17.58: validar requisitos antes de tocar nada
  await validarRequisitosCambioEstado(proyectoId, estadoNuevo);

  const { data: actual } = await supabase.from('proyectos').select('estado').eq('id', proyectoId).single();
  const estadoAnterior = actual?.estado;
  const fechaHoy = new Date().toISOString().split('T')[0];

  // v8.19.57: _garantia es meta para crear la garantía, NO una columna de proyectos.
  const { _garantia: opcGarantia = null, ...extraLimpio } = datosExtra || {};
  const updates = { estado: estadoNuevo, updated_at: new Date().toISOString(), ...extraLimpio };
  if (estadoNuevo === 'cubicando' && !datosExtra.fecha_cubicacion) updates.fecha_cubicacion = fechaHoy;
  if (estadoNuevo === 'aprobado' && !datosExtra.fecha_aprobacion) updates.fecha_aprobacion = fechaHoy;
  if (estadoNuevo === 'medido' && !datosExtra.fecha_medicion) updates.fecha_medicion = fechaHoy;
  if (estadoNuevo === 'facturado' && !datosExtra.fecha_facturacion) updates.fecha_facturacion = fechaHoy;
  if (estadoNuevo === 'cobrado' && !datosExtra.fecha_cobro) updates.fecha_cobro = fechaHoy;
  
  const { error } = await supabase.from('proyectos').update(updates).eq('id', proyectoId);
  if (error) throw error;
  
  await supabase.from('historial_estados').insert({
    id: 'h_' + Date.now() + Math.random(),
    proyecto_id: proyectoId,
    estado_anterior: estadoAnterior, estado_nuevo: estadoNuevo,
    cambiado_por_id: usuario?.id, cambiado_por_nombre: usuario?.nombre,
    nota: nota || null,
  });

  // v8.25.46: registrar el cambio de estado en el CHATTER del proyecto (con la razón),
  // para que las explicaciones (sobre todo de "parado") queden visibles en la bitácora.
  try {
    const chatter = await import('./chatter');
    let cuerpo = `Estado → ${estadoNuevo}`;
    if (nota && nota.trim()) cuerpo += `: ${nota.trim()}`;
    await chatter.registrarEvento('proyecto', proyectoId, cuerpo, usuario, { from: estadoAnterior, to: estadoNuevo, evento: 'estado' });
  } catch (e) { console.warn('chatter estado proyecto:', e?.message); }

  // v8.9.25: Audit log
  const { data: proy } = await supabase.from('proyectos').select('referencia_odoo, cliente').eq('id', proyectoId).single();
  registrarAudit({
    usuarioId: usuario?.id, usuarioNombre: usuario?.nombre,
    accion: 'proyecto.estado_cambiado',
    recursoTipo: 'proyecto', recursoId: proyectoId,
    recursoNombre: proy ? `${proy.referencia_odoo || ''} ${proy.cliente || ''}`.trim() : proyectoId,
    datosAntes: { estado: estadoAnterior },
    datosDespues: { estado: estadoNuevo },
    metadata: { nota },
    severidad: estadoNuevo === 'cancelado' || estadoNuevo === 'facturado' ? 'warning' : 'info',
  });

  // v8.19.56: arrancar la garantía al cerrar (CUALQUIER ruta de cambio de estado).
  if (estadoNuevo === 'finalizado_recibido_conforme') {
    try {
      const { data: pFull } = await supabase.from('proyectos')
        .select('id, cliente_id, ubicacion_id, referencia_odoo, sistema_id, valor_cotizacion, areas')
        .eq('id', proyectoId).single();
      if (pFull) {
        const { data: sis } = await supabase.from('sistemas').select('*').eq('id', pFull.sistema_id).maybeSingle();
        await crearGarantiaDesdeProyecto({
          id: pFull.id,
          clienteId: pFull.cliente_id,
          ubicacionId: pFull.ubicacion_id,
          referenciaOdoo: pFull.referencia_odoo,
          sistema: pFull.sistema_id,
          valorCotizacion: pFull.valor_cotizacion,
          areas: pFull.areas || [],
        }, sis, opcGarantia);
      }
    } catch (e) { console.warn('No se pudo crear la garantía:', e?.message); }
  }

  // v8.31.1: proyecto que llega a APROBADO → debe quedar COMPLETO el mismo día.
  // Auto-llena ubicación desde el levantamiento y, si aún falta info, notifica
  // de inmediato a Miguel y Erisdania (fire and forget).
  if (estadoNuevo === 'aprobado') {
    notificarProyectoIncompleto(proyectoId);
  }
}

export async function listarHistorialEstados(proyectoId) {
  const { data, error } = await supabase.from('historial_estados').select('*').eq('proyecto_id', proyectoId).order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

// v8.17.61: batch para Lista de Proyectos. Devuelve un map { proyectoId: [...rows asc por fecha] }.
// Ascending (más antiguo primero) facilita el cálculo de duraciones por etapa.
export async function listarHistorialEstadosBatch(proyectoIds = null) {
  let q = supabase.from('historial_estados').select('proyecto_id, estado_anterior, estado_nuevo, created_at').order('created_at', { ascending: true });
  if (Array.isArray(proyectoIds) && proyectoIds.length > 0) q = q.in('proyecto_id', proyectoIds);
  const { data, error } = await q;
  if (error) throw error;
  const map = {};
  (data || []).forEach(r => {
    if (!map[r.proyecto_id]) map[r.proyecto_id] = [];
    map[r.proyecto_id].push(r);
  });
  return map;
}

// ============================================================
// v8.17.68: CUBICACIONES MENSUALES (proyectos largos)
// ============================================================
// Cada cubicación = "este mes ejecutamos X m² por área", se factura y el
// cliente retiene un % como garantía. Vinculadas al proyecto.

const cubicacionRowToObj = (c) => ({
  id: c.id,
  proyectoId: c.proyecto_id,
  numero: c.numero,
  fechaCubicacion: c.fecha_cubicacion,
  areasCubicadas: c.areas_cubicadas || [],
  subtotalGeneral: Number(c.subtotal_general || 0),
  retencionPct: Number(c.retencion_pct || 0),
  retencionMonto: Number(c.retencion_monto || 0),
  amortizacionMonto: Number(c.amortizacion_monto || 0),
  itbisPct: Number(c.itbis_pct ?? 18),
  itbisMonto: Number(c.itbis_monto || 0),
  total: Number(c.total || 0),
  facturaOdooId: c.factura_odoo_id || null,
  facturaOdooNumero: c.factura_odoo_numero || null,
  pagosOdoo: Array.isArray(c.pagos_odoo) ? c.pagos_odoo : [], // v8.115.0
  fechaFactura: c.fecha_factura || null,
  notas: c.notas || null,
  creadoPorId: c.creado_por_id || null,
  creadoPorNombre: c.creado_por_nombre || null,
  createdAt: c.created_at,
  updatedAt: c.updated_at,
});

export async function listarCubicaciones(proyectoId = null) {
  let q = supabase.from('cubicaciones').select('*').order('numero', { ascending: true });
  if (proyectoId) q = q.eq('proyecto_id', proyectoId);
  const { data, error } = await q;
  if (error) throw error;
  return (data || []).map(cubicacionRowToObj);
}

export async function crearCubicacion(c) {
  // Calcular siguiente número correlativo del proyecto
  const { data: prev } = await supabase
    .from('cubicaciones')
    .select('numero')
    .eq('proyecto_id', c.proyectoId)
    .order('numero', { ascending: false })
    .limit(1);
  const numero = (prev && prev[0] ? Number(prev[0].numero) : 0) + 1;

  const id = c.id || ('cub_' + Date.now() + Math.random().toString(36).slice(2, 6));
  const row = {
    id,
    proyecto_id: c.proyectoId,
    numero,
    fecha_cubicacion: c.fechaCubicacion || new Date().toISOString().split('T')[0],
    areas_cubicadas: c.areasCubicadas || [],
    subtotal_general: Number(c.subtotalGeneral || 0),
    retencion_pct: Number(c.retencionPct || 0),
    retencion_monto: Number(c.retencionMonto || 0),
    amortizacion_monto: Number(c.amortizacionMonto || 0),
    itbis_pct: c.itbisPct != null ? Number(c.itbisPct) : 18,
    itbis_monto: Number(c.itbisMonto || 0),
    total: Number(c.total || 0),
    factura_odoo_id: c.facturaOdooId || null,
    factura_odoo_numero: c.facturaOdooNumero || null,
    fecha_factura: c.fechaFactura || null,
    notas: c.notas || null,
    creado_por_id: c.creadoPorId || null,
    creado_por_nombre: c.creadoPorNombre || null,
  };
  const { data, error } = await supabase.from('cubicaciones').insert(row).select('*').single();
  if (error) throw error;
  return cubicacionRowToObj(data);
}

export async function actualizarCubicacion(id, campos) {
  const updates = { updated_at: new Date().toISOString() };
  if (campos.fechaCubicacion !== undefined) updates.fecha_cubicacion = campos.fechaCubicacion;
  if (campos.areasCubicadas !== undefined) updates.areas_cubicadas = campos.areasCubicadas;
  if (campos.subtotalGeneral !== undefined) updates.subtotal_general = Number(campos.subtotalGeneral);
  if (campos.retencionPct !== undefined) updates.retencion_pct = Number(campos.retencionPct);
  if (campos.retencionMonto !== undefined) updates.retencion_monto = Number(campos.retencionMonto);
  if (campos.amortizacionMonto !== undefined) updates.amortizacion_monto = Number(campos.amortizacionMonto);
  if (campos.itbisPct !== undefined) updates.itbis_pct = Number(campos.itbisPct);
  if (campos.itbisMonto !== undefined) updates.itbis_monto = Number(campos.itbisMonto);
  if (campos.total !== undefined) updates.total = Number(campos.total);
  if (campos.facturaOdooId !== undefined) updates.factura_odoo_id = campos.facturaOdooId;
  if (campos.facturaOdooNumero !== undefined) updates.factura_odoo_numero = campos.facturaOdooNumero;
  if (campos.fechaFactura !== undefined) updates.fecha_factura = campos.fechaFactura;
  if (Array.isArray(campos.pagosOdoo)) updates.pagos_odoo = campos.pagosOdoo; // v8.115.0
  if (campos.notas !== undefined) updates.notas = campos.notas;
  const { error } = await supabase.from('cubicaciones').update(updates).eq('id', id);
  if (error) throw error;
}

export async function eliminarCubicacion(id) {
  const { error } = await supabase.from('cubicaciones').delete().eq('id', id);
  if (error) throw error;
}

// v8.19.98: configuración de cubicaciones del proyecto (toggle + retención +
// anticipo + amortización + próxima fecha). Update puntual (no toca el resto).
export async function setConfigCubicaciones(proyectoId, cfg) {
  const u = { updated_at: new Date().toISOString() };
  if (cfg.facturacionPorCubicaciones !== undefined) u.facturacion_por_cubicaciones = !!cfg.facturacionPorCubicaciones;
  if (cfg.retencionPct !== undefined) u.retencion_pct = cfg.retencionPct === '' || cfg.retencionPct == null ? null : Number(cfg.retencionPct);
  if (cfg.anticipoMonto !== undefined) u.anticipo_monto = cfg.anticipoMonto === '' || cfg.anticipoMonto == null ? null : Number(cfg.anticipoMonto);
  if (cfg.amortizacionPct !== undefined) u.amortizacion_pct = cfg.amortizacionPct === '' || cfg.amortizacionPct == null ? null : Number(cfg.amortizacionPct);
  if (cfg.proximaCubicacionFecha !== undefined) u.proxima_cubicacion_fecha = cfg.proximaCubicacionFecha || null;
  const { error } = await supabase.from('proyectos').update(u).eq('id', proyectoId);
  if (error) throw error;
}

// ============================================================
// TAREAS (v8)
// ============================================================
export async function listarTareas({ completadas = false, asignadaA = null } = {}) {
  let query = supabase.from('tareas').select('*').eq('completada', completadas).order('fecha_limite', { ascending: true, nullsLast: true });
  if (asignadaA) query = query.eq('asignada_a_id', asignadaA);
  const { data, error } = await query;
  if (error) throw error;
  return (data || []).map(t => ({
    id: t.id, proyectoId: t.proyecto_id, tipo: t.tipo, titulo: t.titulo, descripcion: t.descripcion,
    proyectoInternoId: t.proyecto_interno_id || null, // v8.34.0: espacios administrativos
    asignadaAId: t.asignada_a_id, asignadaANombre: t.asignada_a_nombre,
    supervisorId: t.supervisor_id || null, supervisorNombre: t.supervisor_nombre || null, // v8.33.0
    prioridad: t.prioridad || 'normal', comentarios: t.comentarios || [], // v8.33.2
    subtareas: t.subtareas || [], likes: t.likes || [], // v8.33.4
    horaLimite: t.hora_limite || null, fechaPlanificada: t.fecha_planificada || null, // v8.37.0
    historial: t.historial || [], // v8.37.0
    fechaLimite: t.fecha_limite, completada: t.completada, completadaAt: t.completada_at,
    completadaPorId: t.completada_por_id, createdAt: t.created_at,
  }));
}

export async function crearTarea(t) {
  const ctx = getAuditContext();
  // v8.37.0: historial de la tarea — quién la creó y a quién quedó asignada.
  const ahoraIso = new Date().toISOString();
  const quien = ctx.usuarioNombre || t.supervisorNombre || null;
  const historial = [{ tipo: 'creada', por: quien, at: ahoraIso }];
  if (t.asignadaANombre) historial.push({ tipo: 'asignada', a: t.asignadaANombre, por: quien, at: ahoraIso });
  const { error } = await supabase.from('tareas').insert({
    id: t.id, proyecto_id: t.proyectoId, tipo: t.tipo, titulo: t.titulo, descripcion: t.descripcion || null,
    proyecto_interno_id: t.proyectoInternoId || null, // v8.34.0

    asignada_a_id: t.asignadaAId || null, asignada_a_nombre: t.asignadaANombre || null,
    supervisor_id: t.supervisorId || null, supervisor_nombre: t.supervisorNombre || null, // v8.33.0
    prioridad: t.prioridad || 'normal', // v8.33.2
    fecha_limite: t.fechaLimite || null,
    hora_limite: t.horaLimite || null, fecha_planificada: t.fechaPlanificada || null, // v8.37.0
    historial,
  });
  if (error) throw error;
  registrarAudit({
    usuarioId: ctx.usuarioId, usuarioNombre: ctx.usuarioNombre,
    accion: 'tarea.creada',
    recursoTipo: 'tarea', recursoId: t.id, recursoNombre: t.titulo,
    datosDespues: { asignadaA: t.asignadaANombre, fechaLimite: t.fechaLimite },
    severidad: 'info',
  });
}

export async function completarTarea(tareaId, usuarioId) {
  const { error } = await supabase.from('tareas').update({
    completada: true, completada_at: new Date().toISOString(), completada_por_id: usuarioId,
  }).eq('id', tareaId);
  if (error) throw error;
  const ctx = getAuditContext();
  registrarAudit({
    usuarioId: usuarioId || ctx.usuarioId, usuarioNombre: ctx.usuarioNombre,
    accion: 'tarea.completada',
    recursoTipo: 'tarea', recursoId: tareaId,
    severidad: 'info',
  });
}

export async function eliminarTarea(tareaId) {
  const { data: antes } = await supabase.from('tareas').select('titulo, tipo').eq('id', tareaId).single();
  const { error } = await supabase.from('tareas').delete().eq('id', tareaId);
  if (error) throw error;
  const ctx = getAuditContext();
  registrarAudit({
    usuarioId: ctx.usuarioId, usuarioNombre: ctx.usuarioNombre,
    accion: 'tarea.eliminada',
    recursoTipo: 'tarea', recursoId: tareaId, recursoNombre: antes?.titulo || tareaId,
    datosAntes: antes,
    severidad: 'warning',
  });
}

// ============================================================
// ESPACIOS ADMINISTRATIVOS + TAREAS RECURRENTES (v8.34.0)
// Espacios = proyectos internos (cierre fiscal, traspaso, implementación…):
// agrupan tareas SIN tocar producción, bonos ni analíticas de obras.
// Recurrentes = obligaciones con fecha (impuestos, pagos, cierres) que se
// convierten solas en tareas N días antes de la fecha.
// ============================================================
const mapProyectoInterno = (p) => ({
  id: p.id, nombre: p.nombre, area: p.area, descripcion: p.descripcion,
  responsableId: p.responsable_id, responsableNombre: p.responsable_nombre,
  fechaMeta: p.fecha_meta, estado: p.estado || 'activo',
  creadoPorNombre: p.creado_por_nombre, createdAt: p.created_at,
});

export async function listarProyectosInternos({ incluirCerrados = false } = {}) {
  let q = supabase.from('proyectos_internos').select('*').order('created_at', { ascending: false });
  if (!incluirCerrados) q = q.eq('estado', 'activo');
  const { data, error } = await q;
  if (error) throw error;
  return (data || []).map(mapProyectoInterno);
}

export async function crearProyectoInterno(p) {
  const { error } = await supabase.from('proyectos_internos').insert({
    id: p.id, nombre: p.nombre, area: p.area || null, descripcion: p.descripcion || null,
    responsable_id: p.responsableId || null, responsable_nombre: p.responsableNombre || null,
    fecha_meta: p.fechaMeta || null,
    creado_por_id: p.creadoPorId || null, creado_por_nombre: p.creadoPorNombre || null,
  });
  if (error) throw error;
}

export async function actualizarProyectoInterno(id, cambios) {
  const u = {};
  if (cambios.nombre !== undefined) u.nombre = cambios.nombre;
  if (cambios.area !== undefined) u.area = cambios.area || null;
  if (cambios.descripcion !== undefined) u.descripcion = cambios.descripcion || null;
  if (cambios.responsableId !== undefined) { u.responsable_id = cambios.responsableId || null; u.responsable_nombre = cambios.responsableNombre || null; }
  if (cambios.fechaMeta !== undefined) u.fecha_meta = cambios.fechaMeta || null;
  if (cambios.estado !== undefined) u.estado = cambios.estado;
  const { error } = await supabase.from('proyectos_internos').update(u).eq('id', id);
  if (error) throw error;
}

export async function listarTareasRecurrentes() {
  const { mapRecurrente } = await import('./helpers/recurrentes');
  const { data, error } = await supabase.from('tareas_recurrentes').select('*').order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []).map(mapRecurrente);
}

export async function crearTareaRecurrente(r) {
  const { error } = await supabase.from('tareas_recurrentes').insert({
    id: r.id, titulo: r.titulo, descripcion: r.descripcion || null, area: r.area || null,
    proyecto_interno_id: r.proyectoInternoId || null,
    responsable_id: r.responsableId || null, responsable_nombre: r.responsableNombre || null,
    supervisor_id: r.supervisorId || null, supervisor_nombre: r.supervisorNombre || null,
    prioridad: r.prioridad || 'normal', frecuencia: r.frecuencia,
    dia_mes: r.diaMes ?? null, dia_mes_2: r.diaMes2 ?? null, dia_semana: r.diaSemana ?? null,
    dias_aviso: r.diasAviso ?? 3,
    creado_por_id: r.creadoPorId || null, creado_por_nombre: r.creadoPorNombre || null,
  });
  if (error) throw error;
}

export async function actualizarTareaRecurrente(id, cambios) {
  const u = {};
  if (cambios.activo !== undefined) u.activo = cambios.activo;
  if (cambios.titulo !== undefined) u.titulo = cambios.titulo;
  if (cambios.responsableId !== undefined) { u.responsable_id = cambios.responsableId || null; u.responsable_nombre = cambios.responsableNombre || null; }
  if (cambios.diasAviso !== undefined) u.dias_aviso = cambios.diasAviso;
  const { error } = await supabase.from('tareas_recurrentes').update(u).eq('id', id);
  if (error) throw error;
}

export async function eliminarTareaRecurrente(id) {
  const { error } = await supabase.from('tareas_recurrentes').delete().eq('id', id);
  if (error) throw error;
}

// Genera las tareas que tocan hoy (también corre en el cron diario).
export async function generarTareasRecurrentes() {
  const { generarTareasRecurrentesCon } = await import('./helpers/recurrentes');
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santo_Domingo' }).format(new Date());
  return generarTareasRecurrentesCon(supabase, hoy);
}

// ============================================================
// TARIFAS POR PROYECTO (v8.3)
// ============================================================
export async function listarTarifasProyecto(proyectoId) {
  const { data, error } = await supabase.from('tarifas_proyecto').select('*').eq('proyecto_id', proyectoId);
  if (error) throw error;
  return (data || []).map(t => ({
    id: t.id, proyectoId: t.proyecto_id, personaId: t.persona_id,
    modoPago: t.modo_pago,
    tarifaM2: t.tarifa_m2 !== null ? Number(t.tarifa_m2) : null,
    tarifaDia: t.tarifa_dia !== null ? Number(t.tarifa_dia) : null,
    montoAjuste: t.monto_ajuste !== null ? Number(t.monto_ajuste) : null,
  }));
}

export async function guardarTarifaProyecto(proyectoId, personaId, config) {
  const row = {
    id: 'tp_' + proyectoId + '_' + personaId,
    proyecto_id: proyectoId, persona_id: personaId,
    modo_pago: config.modoPago,
    tarifa_m2: config.tarifaM2 ?? null,
    tarifa_dia: config.tarifaDia ?? null,
    monto_ajuste: config.montoAjuste ?? null,
  };
  const { error } = await supabase.from('tarifas_proyecto').upsert(row);
  if (error) throw error;
}

// ============================================================
// AJUSTES DE NÓMINA (adelantos, bonos, dieta extra)
// ============================================================
export async function listarAjustes({ personaId = null, sinCorte = false, proyectoId = null, reclamacionId = null } = {}) {
  let q = supabase.from('ajustes_nomina').select('*').order('fecha', { ascending: false });
  if (personaId) q = q.eq('persona_id', personaId);
  if (proyectoId) q = q.eq('proyecto_id', proyectoId);
  if (reclamacionId) q = q.eq('reclamacion_id', reclamacionId);
  if (sinCorte) q = q.is('aplicado_a_corte_id', null);
  const { data, error } = await q;
  if (error) throw error;
  return (data || []).map(a => ({
    id: a.id, personaId: a.persona_id, fecha: a.fecha, tipo: a.tipo, monto: Number(a.monto),
    concepto: a.concepto, aplicadoACorteId: a.aplicado_a_corte_id,
    proyectoId: a.proyecto_id || null,
    reclamacionId: a.reclamacion_id || null,
    esReclamacion: !!a.es_reclamacion, // v8.27.4: reclamación genérica (sin reclamación específica todavía)
    lineaAparte: !!a.linea_aparte, // v8.27.17: forzar fila propia en la nómina (ajuste por tarea definido en el proyecto)
    creadoPorId: a.creado_por_id, createdAt: a.created_at,
  }));
}

export async function crearAjuste(a) {
  const row = {
    id: a.id, persona_id: a.personaId, fecha: a.fecha, tipo: a.tipo, monto: a.monto,
    concepto: a.concepto || null, creado_por_id: a.creadoPorId || null,
  };
  if (a.proyectoId) row.proyecto_id = a.proyectoId;
  if (a.reclamacionId) row.reclamacion_id = a.reclamacionId;
  if (a.esReclamacion) row.es_reclamacion = true;
  if (a.lineaAparte) row.linea_aparte = true;
  const { error } = await supabase.from('ajustes_nomina').insert(row);
  if (error) throw error;
}

export async function eliminarAjuste(ajusteId) {
  const { error } = await supabase.from('ajustes_nomina').delete().eq('id', ajusteId);
  if (error) throw error;
}

// ============================================================
// CORTES DE NÓMINA
// ============================================================
export async function listarCortes() {
  const { data, error } = await supabase.from('cortes_nomina').select('*').order('fecha_fin', { ascending: false });
  if (error) throw error;
  return (data || []).map(c => ({
    id: c.id, fechaInicio: c.fecha_inicio, fechaFin: c.fecha_fin, estado: c.estado,
    totalMonto: Number(c.total_monto || 0), notas: c.notas,
    cerradoAt: c.cerrado_at, pagadoAt: c.pagado_at, createdAt: c.created_at,
  }));
}

export async function crearCorte(c) {
  const { error } = await supabase.from('cortes_nomina').insert({
    id: c.id, fecha_inicio: c.fechaInicio, fecha_fin: c.fechaFin,
    estado: 'abierto', notas: c.notas || null,
  });
  if (error) throw error;
}

export async function guardarDetalleCorte(detalles) {
  if (!detalles.length) return;
  const rows = detalles.map(d => {
    const row = {
      id: d.id, corte_id: d.corteId, persona_id: d.personaId, persona_nombre: d.personaNombre,
      modo_pago: d.modoPago, dias_trabajados: d.diasTrabajados || 0, m2_producidos: d.m2Producidos || 0,
      proyectos_ajuste: d.proyectosAjuste || [],
      monto_base: d.montoBase || 0, monto_dieta: d.montoDieta || 0,
      monto_adelantos: d.montoAdelantos || 0, monto_otros: d.montoOtros || 0,
      monto_apoyo: d.montoApoyo || 0, nota_apoyo: d.notaApoyo || null,
      monto_total: d.montoTotal || 0, nota: d.nota || null,
    };
    if (d.proyectoId) row.proyecto_id = d.proyectoId;
    return row;
  });
  // Reemplazar: borrar existentes del corte y reinsertar
  await supabase.from('detalle_nomina').delete().eq('corte_id', detalles[0].corteId);
  const { error } = await supabase.from('detalle_nomina').insert(rows);
  if (error) throw error;
}

export async function obtenerDetalleCorte(corteId) {
  const { data, error } = await supabase.from('detalle_nomina').select('*').eq('corte_id', corteId);
  if (error) throw error;
  return (data || []).map(d => ({
    id: d.id, corteId: d.corte_id, personaId: d.persona_id, personaNombre: d.persona_nombre,
    modoPago: d.modo_pago, diasTrabajados: d.dias_trabajados, m2Producidos: Number(d.m2_producidos || 0),
    proyectosAjuste: d.proyectos_ajuste || [],
    proyectoId: d.proyecto_id || null,
    montoBase: Number(d.monto_base || 0), montoDieta: Number(d.monto_dieta || 0),
    montoAdelantos: Number(d.monto_adelantos || 0), montoOtros: Number(d.monto_otros || 0),
    montoApoyo: Number(d.monto_apoyo || 0), notaApoyo: d.nota_apoyo || '',
    montoTotal: Number(d.monto_total || 0), nota: d.nota,
  }));
}

// Devuelve TODOS los detalles guardados, opcionalmente filtrando por proyecto.
// Útil para: estado de pago por proyecto, históricos, dashboard de nómina global.
export async function listarTodosDetalles({ proyectoId = null, personaId = null } = {}) {
  // v8.50.5: sin tope de 1,000 (la nómina histórica crece cada quincena)
  const data = await fetchSinTope(() => {
    let q = supabase.from('detalle_nomina').select('*').order('created_at', { ascending: false });
    if (proyectoId) q = q.eq('proyecto_id', proyectoId);
    if (personaId) q = q.eq('persona_id', personaId);
    return q;
  });
  return (data || []).map(d => ({
    id: d.id, corteId: d.corte_id, personaId: d.persona_id, personaNombre: d.persona_nombre,
    modoPago: d.modo_pago, diasTrabajados: d.dias_trabajados, m2Producidos: Number(d.m2_producidos || 0),
    proyectoId: d.proyecto_id || null,
    montoBase: Number(d.monto_base || 0), montoDieta: Number(d.monto_dieta || 0),
    montoAdelantos: Number(d.monto_adelantos || 0), montoOtros: Number(d.monto_otros || 0),
    montoApoyo: Number(d.monto_apoyo || 0),
    montoTotal: Number(d.monto_total || 0),
  }));
}

// v8.3: Eliminar un recibo individual (detalle_nomina) por id
export async function eliminarReciboNomina(detalleId) {
  const { error } = await supabase.from('detalle_nomina').delete().eq('id', detalleId);
  if (error) throw error;
}

export async function cerrarCorte(corteId, usuarioId, totalMonto) {
  const { error } = await supabase.from('cortes_nomina').update({
    estado: 'cerrado', cerrado_at: new Date().toISOString(), cerrado_por_id: usuarioId, total_monto: totalMonto,
  }).eq('id', corteId);
  if (error) throw error;
  // Marcar ajustes sin corte como aplicados
  const { data: corte } = await supabase.from('cortes_nomina').select('fecha_inicio, fecha_fin').eq('id', corteId).single();
  if (corte) {
    await supabase.from('ajustes_nomina').update({ aplicado_a_corte_id: corteId })
      .is('aplicado_a_corte_id', null)
      .gte('fecha', corte.fecha_inicio).lte('fecha', corte.fecha_fin);
  }
}

export async function marcarCortePagado(corteId) {
  const { error } = await supabase.from('cortes_nomina').update({
    estado: 'pagado', pagado_at: new Date().toISOString(),
  }).eq('id', corteId);
  if (error) throw error;
}

// v8.5: Reabrir corte (cerrado o pagado) para volver a editarlo
export async function reabrirCorte(corteId) {
  const { error } = await supabase.from('cortes_nomina').update({
    estado: 'abierto',
    cerrado_at: null,
    cerrado_por_id: null,
    pagado_at: null,
  }).eq('id', corteId);
  if (error) throw error;
  // Liberar los ajustes que estaban aplicados a este corte
  await supabase.from('ajustes_nomina').update({ aplicado_a_corte_id: null })
    .eq('aplicado_a_corte_id', corteId);
}

// ============================================================
// v8.1: Eliminación de entradas por admin
// ============================================================
export async function eliminarReporte(reporteId) {
  // v8.9.25: capturar antes
  const { data: antes } = await supabase.from('reportes').select('*').eq('id', reporteId).single();
  const { error } = await supabase.from('reportes').delete().eq('id', reporteId);
  if (error) throw error;
  const ctx = getAuditContext();
  registrarAudit({
    usuarioId: ctx.usuarioId, usuarioNombre: ctx.usuarioNombre,
    accion: 'reporte.eliminado',
    recursoTipo: 'reporte', recursoId: reporteId,
    datosAntes: antes, severidad: 'critical',
  });
}

// v8.10.23: Actualizar un reporte existente
export async function actualizarReporte(r) {
  const { error } = await supabase.from('reportes').update({
    area_id: r.areaId,
    tarea_id: r.tareaId,
    fecha: r.fecha,
    m2: r.m2 ?? null,
    rollos: r.rollos ?? null,
    cubetas: r.cubetas ?? null,
    nota: r.nota || null,
    supervisor: r.supervisor,
    supervisor_id: r.supervisorId,
  }).eq('id', r.id);
  if (error) throw error;
}

export async function eliminarJornada(jornadaId) {
  const { error } = await supabase.from('jornadas').delete().eq('id', jornadaId);
  if (error) throw error;
}

export async function eliminarCorteNomina(corteId) {
  const { error } = await supabase.from('cortes_nomina').delete().eq('id', corteId);
  if (error) throw error;
}

export async function marcarDiaDoble(jornadaId, esDoble) {
  const { error } = await supabase.from('jornadas').update({ dia_doble: esDoble }).eq('id', jornadaId);
  if (error) throw error;
}

// ============================================================
// v8.1: Costos de día por persona por proyecto
// ============================================================
export async function listarCostosDia(proyectoId) {
  const { data, error } = await supabase.from('costos_dia_proyecto').select('*').eq('proyecto_id', proyectoId);
  if (error) throw error;
  return (data || []).map(c => ({
    id: c.id, proyectoId: c.proyecto_id, personaId: c.persona_id,
    costoDia: c.costo_dia != null ? Number(c.costo_dia) : null, // v8.50.3: puede nacer sin tarifa (solo modo)
    // v8.26.7: overrides de pago por persona dentro del proyecto
    precioM2: c.precio_m2 != null ? Number(c.precio_m2) : null,
    modoPago: c.modo_pago || null,
    montoAjustado: c.monto_ajustado != null ? Number(c.monto_ajustado) : null, // v8.59.8
  }));
}

export async function guardarCostoDia(proyectoId, personaId, costoDia) {
  const row = {
    id: 'cd_' + proyectoId + '_' + personaId,
    proyecto_id: proyectoId, persona_id: personaId,
    costo_dia: costoDia,
  };
  const { error } = await supabase.from('costos_dia_proyecto').upsert(row);
  if (error) throw error;
}

// v8.26.7: override de pago por (proyecto, persona) — para obras con 2 maestros con
// sistemas/precios distintos. Upsert PARCIAL: solo pisa los campos que se pasan.
// modoPago: 'dia' | 'm2_fijo' | null (null = hereda el modo del proyecto).
export async function guardarPagoPersonaProyecto(proyectoId, personaId, { costoDia, precioM2, modoPago, montoAjustado } = {}) {
  const row = { id: 'cd_' + proyectoId + '_' + personaId, proyecto_id: proyectoId, persona_id: personaId };
  if (montoAjustado !== undefined) row.monto_ajustado = montoAjustado; // v8.59.8
  if (costoDia !== undefined) row.costo_dia = costoDia;
  if (precioM2 !== undefined) row.precio_m2 = precioM2;
  if (modoPago !== undefined) row.modo_pago = modoPago;
  const { error } = await supabase.from('costos_dia_proyecto').upsert(row);
  if (error) throw error;
}

// v8.59.8: precio ajustado — avance manual (%) por obra + persona.
const avanceRow = (a) => ({
  id: a.id, proyectoId: a.proyecto_id, personaId: a.persona_id, fecha: a.fecha, pct: Number(a.pct),
  nota: a.nota || '', registradoPorNombre: a.registrado_por_nombre || '', createdAt: a.created_at,
});
export async function listarAvancesAjustados(proyectoIds) {
  const ids = (Array.isArray(proyectoIds) ? proyectoIds : [proyectoIds]).filter(Boolean);
  if (!ids.length) return [];
  const { data, error } = await supabase.from('avances_ajustados').select('*').in('proyecto_id', ids).order('fecha');
  if (error) throw error;
  return (data || []).map(avanceRow);
}
export async function registrarAvanceAjustado({ proyectoId, personaId, pct, fecha, nota, usuario }) {
  const { data: prev, error: e1 } = await supabase.from('avances_ajustados').select('pct, fecha')
    .eq('proyecto_id', proyectoId).eq('persona_id', personaId);
  if (e1) throw e1;
  const { validarNuevoAvance } = await import('./helpers/precioAjustado.js');
  const problema = validarNuevoAvance((prev || []).map(r => ({ pct: Number(r.pct), fecha: r.fecha })), pct);
  if (problema) throw new Error(problema);
  const row = {
    id: 'aa_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
    proyecto_id: proyectoId, persona_id: personaId, pct: Number(pct),
    fecha: fecha || new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santo_Domingo' }).format(new Date()),
    nota: nota || null, registrado_por_id: usuario?.id || null, registrado_por_nombre: usuario?.nombre || null,
  };
  const { error } = await supabase.from('avances_ajustados').insert(row);
  if (error) throw error;
  return avanceRow({ ...row, created_at: new Date().toISOString() });
}
/** Todas las personas en precio ajustado (para que la nómina las incluya aunque no tengan jornada). */
export async function listarPagosAjustados() {
  const { data, error } = await supabase.from('costos_dia_proyecto').select('proyecto_id, persona_id, monto_ajustado').eq('modo_pago', 'ajustado');
  if (error) throw error;
  return (data || []).map(c => ({ proyectoId: c.proyecto_id, personaId: c.persona_id, montoAjustado: Number(c.monto_ajustado) || 0 }));
}

export async function eliminarCostoDia(proyectoId, personaId) {
  const { error } = await supabase.from('costos_dia_proyecto').delete()
    .eq('proyecto_id', proyectoId).eq('persona_id', personaId);
  if (error) throw error;
}

// ============================================================
// v8.1: Fotos favoritas y todas (global)
// ============================================================
export async function marcarFotoFavorita(fotoId, favorita) {
  const { error } = await supabase.from('fotos').update({ favorita }).eq('id', fotoId);
  if (error) throw error;
}

export async function listarTodasLasFotos({ sistemaId = null, proyectoId = null, favoritasSolo = false, fechaInicio = null, fechaFin = null } = {}) {
  let q = supabase.from('fotos').select('id, proyecto_id, fecha, area_id, subida_por, subida_por_id, reporte_id, nota, created_at, favorita, sistema_id').order('fecha', { ascending: false });
  if (sistemaId) q = q.eq('sistema_id', sistemaId);
  if (proyectoId) q = q.eq('proyecto_id', proyectoId);
  if (favoritasSolo) q = q.eq('favorita', true);
  if (fechaInicio) q = q.gte('fecha', fechaInicio);
  if (fechaFin) q = q.lte('fecha', fechaFin);
  const { data, error } = await q;
  if (error) throw error;
  return (data || []).map(f => ({
    id: f.id, proyectoId: f.proyecto_id, fecha: f.fecha, areaId: f.area_id,
    subidaPor: f.subida_por, subidaPorId: f.subida_por_id, reporteId: f.reporte_id,
    nota: f.nota, createdAt: f.created_at, favorita: f.favorita || false, sistemaId: f.sistema_id,
  }));
}

// ============================================================
// v8.8: Permisos por rol × módulo × acción
// ============================================================
export async function listarPermisos() {
  const { data, error } = await supabase.from('permisos_roles').select('*');
  if (error) { console.warn('permisos_roles no disponible:', error.message); return []; }
  return (data || []).map(p => ({
    id: p.id, rol: p.rol, modulo: p.modulo, accion: p.accion, permitido: p.permitido,
  }));
}

export async function actualizarPermiso(rol, modulo, accion, permitido) {
  // Upsert: si existe actualiza, si no crea
  const { error } = await supabase.from('permisos_roles').upsert(
    { rol, modulo, accion, permitido },
    { onConflict: 'rol,modulo,accion' }
  );
  if (error) throw error;
}

// ============================================================
// v8.9.9: CLIENTES + CONTACTOS
// ============================================================
export async function listarClientes(incluirArchivados = false) {
  let query = supabase.from('clientes').select('*').order('nombre', { ascending: true });
  if (!incluirArchivados) query = query.eq('archivado', false);
  const { data, error } = await query;
  if (error) throw error;
  return (data || []).map(c => ({
    id: c.id,
    nombre: c.nombre,
    rnc: c.rnc || '',
    tipo: c.tipo || 'empresa',
    direccion: c.direccion || '',
    telefonoPrincipal: c.telefono_principal || '',
    emailPrincipal: c.email_principal || '',
    nota: c.nota || '',
    odooPartnerId: c.odoo_partner_id || null,
    archivado: !!c.archivado,
    createdAt: c.created_at,
  }));
}

export async function crearCliente(c) {
  const { error } = await supabase.from('clientes').insert({
    id: c.id,
    nombre: c.nombre,
    rnc: c.rnc || null,
    tipo: c.tipo || 'empresa',
    direccion: c.direccion || null,
    telefono_principal: c.telefonoPrincipal || null,
    email_principal: c.emailPrincipal || null,
    nota: c.nota || null,
    odoo_partner_id: c.odooPartnerId || null,
  });
  if (error) throw error;
}

export async function actualizarCliente(c) {
  const { error } = await supabase.from('clientes').update({
    nombre: c.nombre,
    rnc: c.rnc || null,
    tipo: c.tipo || 'empresa',
    direccion: c.direccion || null,
    telefono_principal: c.telefonoPrincipal || null,
    email_principal: c.emailPrincipal || null,
    nota: c.nota || null,
    odoo_partner_id: c.odooPartnerId || null,
  }).eq('id', c.id);
  if (error) throw error;
}

// v8.75.2: busca en la BASE (no en la lista en memoria) un cliente que ya exista por
// ID de Odoo, RNC o nombre normalizado. Úsalo antes de crear un cliente automáticamente.
export async function buscarClienteExistente(criterio = {}) {
  // v8.85.0: también los archivados — si el nombre/RNC es de uno fusionado, se sigue al principal
  const { data, error } = await supabase.from('clientes').select('id, nombre, rnc, odoo_partner_id, archivado, nota');
  if (error) throw error;
  const { buscarClienteEnLista } = await import('./helpers/clienteMatch.js');
  const c = buscarClienteEnLista(data || [], criterio);
  return c ? { id: c.id, nombre: c.nombre, rnc: c.rnc, odooPartnerId: c.odoo_partner_id } : null;
}

export async function buscarClientePorOdooId(odooPartnerId) {
  if (!odooPartnerId) return null;
  const { data, error } = await supabase.from('clientes').select('*').eq('odoo_partner_id', odooPartnerId).maybeSingle();
  if (error) throw error;
  return data ? { id: data.id, nombre: data.nombre, odooPartnerId: data.odoo_partner_id } : null;
}

export async function findOrCreateClienteDesdeOdoo(partnerData) {
  if (!partnerData?.odooPartnerId) throw new Error('Falta odooPartnerId');
  // v8.85.0: si el partner es una persona de una empresa, obtenerPartner ya devuelve la EMPRESA
  // como cliente y la persona en partnerData.contacto. Además, "Empresa, Persona" se parte aquí.
  const { partirNombreClienteContacto } = await import('./helpers/clienteMatch.js');
  const partes = partirNombreClienteContacto(partnerData.nombre);
  const contacto = partnerData.contacto || (partes.persona ? { nombre: partes.persona } : null);
  const { contacto: _c, ...datos } = { ...partnerData, nombre: partes.empresa };
  const existente = await buscarClienteExistente({ odooPartnerId: datos.odooPartnerId, rnc: datos.rnc, nombre: datos.nombre }); // v8.75.2 + v8.85.0
  let id = existente?.id, creado = false;
  if (!id) {
    id = 'c_' + Date.now();
    await crearCliente({ ...datos, id });
    creado = true;
  }
  const contactoId = contacto?.nombre ? await asegurarContactoCliente(id, contacto) : null;
  return { id, creado, contactoId };
}

// v8.85.0: crea el contacto dentro del cliente si no existe ya uno con ese nombre (un mismo
// contacto puede estar en varios clientes). Devuelve el id del contacto.
export async function asegurarContactoCliente(clienteId, { nombre, telefono = null, email = null, odooPartnerId = null } = {}) {
  if (!clienteId || !String(nombre || '').trim()) return null;
  const norm = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const { data } = await supabase.from('contactos').select('id, nombre').eq('cliente_id', clienteId);
  const ya = (data || []).find(c => norm(c.nombre) === norm(nombre));
  if (ya) return ya.id;
  const id = 'con_' + Date.now() + Math.random().toString(36).slice(2, 7);
  const { error } = await supabase.from('contactos').insert({
    id, cliente_id: clienteId, nombre: String(nombre).trim(), telefono, email,
    odoo_partner_id: odooPartnerId, es_principal: !(data || []).length, created_at: new Date().toISOString(),
  });
  if (error) { console.warn('asegurarContactoCliente:', error.message); return null; }
  return id;
}

export async function archivarCliente(id) {
  const { error } = await supabase.from('clientes').update({ archivado: true }).eq('id', id);
  if (error) throw error;
}

export async function desarchivarCliente(id) {
  const { error } = await supabase.from('clientes').update({ archivado: false }).eq('id', id);
  if (error) throw error;
}

export async function eliminarCliente(id) {
  const { error } = await supabase.from('clientes').delete().eq('id', id);
  if (error) throw error;
}

// ============================================================
// v8.19.54: Ubicaciones/localidades por cliente (Cliente 360)
// ============================================================
function ubicacionRowToObj(u) {
  return {
    id: u.id,
    clienteId: u.cliente_id,
    nombre: u.nombre,
    direccion: u.direccion || '',
    sector: u.sector || '',
    ciudad: u.ciudad || '',
    provincia: u.provincia || '',
    pais: u.pais || '',
    latitud: u.latitud != null ? Number(u.latitud) : null,
    longitud: u.longitud != null ? Number(u.longitud) : null,
    contactoNombre: u.contacto_nombre || '',
    contactoTelefono: u.contacto_telefono || '',
    notas: u.notas || '',
    areas: Array.isArray(u.areas) ? u.areas : [],
    archivado: !!u.archivado,
    createdAt: u.created_at,
  };
}

export async function listarUbicacionesCliente(clienteId = null, incluirArchivadas = false) {
  // v8.50.5: sin tope de 1,000
  const data = await fetchSinTope(() => {
    let q = supabase.from('cliente_ubicaciones').select('*').order('nombre', { ascending: true });
    if (clienteId) q = q.eq('cliente_id', clienteId);
    if (!incluirArchivadas) q = q.eq('archivado', false);
    return q;
  });
  return (data || []).map(ubicacionRowToObj);
}

export async function crearUbicacionCliente(u) {
  const id = u.id || ('ub_' + Date.now() + Math.random().toString(36).slice(2, 7));
  const { data, error } = await supabase.from('cliente_ubicaciones').insert({
    id,
    cliente_id: u.clienteId,
    nombre: u.nombre,
    direccion: u.direccion || null,
    sector: u.sector || null,
    ciudad: u.ciudad || null,
    provincia: u.provincia || null,
    pais: u.pais || null,
    latitud: u.latitud != null && u.latitud !== '' ? Number(u.latitud) : null,
    longitud: u.longitud != null && u.longitud !== '' ? Number(u.longitud) : null,
    contacto_nombre: u.contactoNombre || null,
    contacto_telefono: u.contactoTelefono || null,
    notas: u.notas || null,
    areas: Array.isArray(u.areas) ? u.areas : [],
  }).select('*').single();
  if (error) throw error;
  return ubicacionRowToObj(data);
}

// v8.45.0: actualizar SOLO las coordenadas de una locación (sin tocar el resto).
export async function actualizarCoordsUbicacionCliente(id, lat, lng) {
  const { error } = await supabase.from('cliente_ubicaciones').update({ latitud: Number(lat), longitud: Number(lng) }).eq('id', id);
  if (error) throw error;
}

export async function actualizarUbicacionCliente(u) {
  const { error } = await supabase.from('cliente_ubicaciones').update({
    nombre: u.nombre,
    direccion: u.direccion || null,
    sector: u.sector || null,
    ciudad: u.ciudad || null,
    provincia: u.provincia || null,
    pais: u.pais || null,
    latitud: u.latitud != null && u.latitud !== '' ? Number(u.latitud) : null,
    longitud: u.longitud != null && u.longitud !== '' ? Number(u.longitud) : null,
    contacto_nombre: u.contactoNombre || null,
    contacto_telefono: u.contactoTelefono || null,
    notas: u.notas || null,
    ...(u.areas !== undefined ? { areas: Array.isArray(u.areas) ? u.areas : [] } : {}),
    updated_at: new Date().toISOString(),
  }).eq('id', u.id);
  if (error) throw error;
}

export async function eliminarUbicacionCliente(id) {
  const { error } = await supabase.from('cliente_ubicaciones').update({ archivado: true }).eq('id', id);
  if (error) throw error;
}

// v8.20.3: actualizar SOLO las áreas de una locación (sin tocar el resto).
export async function setAreasUbicacionCliente(id, areas) {
  const { error } = await supabase.from('cliente_ubicaciones')
    .update({ areas: Array.isArray(areas) ? areas : [], updated_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw error;
}

// ============================================================
// v8.19.55: Garantías + Mantenimientos
// ============================================================
function sumarMeses(fechaStr, n) {
  if (!fechaStr) return null;
  const d = new Date(fechaStr + 'T12:00:00');
  if (isNaN(d.getTime())) return null;
  d.setMonth(d.getMonth() + n);
  return d.toISOString().split('T')[0];
}
// Estado derivado de la fecha de vencimiento (umbral "por vencer": 60 días).
function estadoGarantiaPorFecha(fechaVencimiento) {
  if (!fechaVencimiento) return 'vigente';
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  const venc = new Date(fechaVencimiento + 'T12:00:00');
  const dias = Math.round((venc - hoy) / 86400000);
  if (dias < 0) return 'vencida';
  if (dias <= 60) return 'por_vencer';
  return 'vigente';
}
function garantiaRowToObj(g) {
  return {
    id: g.id, codigo: g.codigo, clienteId: g.cliente_id, ubicacionId: g.ubicacion_id,
    proyectoId: g.proyecto_id, referenciaCotizacion: g.referencia_cotizacion,
    sistemaId: g.sistema_id, sistemaNombre: g.sistema_nombre,
    tipo: g.tipo || null, condicion: g.condicion || '',
    fechaInicio: g.fecha_inicio, duracionMeses: g.duracion_meses, fechaVencimiento: g.fecha_vencimiento,
    estado: g.estado, estadoCalc: estadoGarantiaPorFecha(g.fecha_vencimiento),
    cobertura: g.cobertura || '', m2: g.m2 != null ? Number(g.m2) : null, monto: g.monto != null ? Number(g.monto) : null,
    notas: g.notas || '', origen: g.origen, archivado: !!g.archivado, createdAt: g.created_at,
  };
}
function mantenimientoRowToObj(m) {
  return {
    id: m.id, garantiaId: m.garantia_id, clienteId: m.cliente_id, ubicacionId: m.ubicacion_id,
    tipo: m.tipo, fechaProgramada: m.fecha_programada, estado: m.estado,
    obligatorio: m.obligatorio !== false,
    responsableId: m.responsable_id, resultado: m.resultado || '', notas: m.notas || '',
    realizadoAt: m.realizado_at, createdAt: m.created_at,
  };
}

export async function listarGarantias({ incluirArchivadas = false } = {}) {
  // v8.50.5: sin tope de 1,000
  const data = await fetchSinTope(() => {
    let q = supabase.from('garantias').select('*').order('fecha_vencimiento', { ascending: true });
    if (!incluirArchivadas) q = q.eq('archivado', false);
    return q;
  });
  const garantias = (data || []).map(garantiaRowToObj);
  // v8.19.70: suspensión por mantenimiento OBLIGATORIO vencido. Se reactiva sola
  // cuando ese mantenimiento se marca realizado (se recalcula en cada lectura).
  const hoy = new Date().toISOString().split('T')[0];
  const { data: vencidos } = await supabase.from('mantenimientos')
    .select('garantia_id')
    .eq('obligatorio', true)
    .lt('fecha_programada', hoy)
    .in('estado', ['pendiente', 'agendado', 'vencido']);
  const suspIds = new Set((vencidos || []).map(m => m.garantia_id));
  return garantias.map(g => {
    // 'anulada' y 'vencida' (garantía expirada) mandan sobre la suspensión.
    if (suspIds.has(g.id) && g.estado !== 'anulada' && g.estadoCalc !== 'vencida') {
      return { ...g, suspendida: true, estado: 'suspendida', estadoCalc: 'suspendida' };
    }
    return { ...g, suspendida: false };
  });
}

export async function listarMantenimientos({ garantiaId = null, desde = null, hasta = null } = {}) {
  let q = supabase.from('mantenimientos').select('*').order('fecha_programada', { ascending: true });
  if (garantiaId) q = q.eq('garantia_id', garantiaId);
  if (desde) q = q.gte('fecha_programada', desde);
  if (hasta) q = q.lte('fecha_programada', hasta);
  const { data, error } = await q;
  if (error) throw error;
  return (data || []).map(mantenimientoRowToObj);
}

// Genera el calendario de mantenimientos desde fecha_inicio hasta vencimiento,
// cada `cadaMeses`. Marca como 'vencido' los que ya pasaron (backfill retroactivo).
function calcularMantenimientos(garantia, cadaMeses) {
  if (!cadaMeses || cadaMeses <= 0 || !garantia.fechaInicio) return [];
  const hoy = new Date().toISOString().split('T')[0];
  const out = [];
  let n = cadaMeses;
  while (true) {
    const fecha = sumarMeses(garantia.fechaInicio, n);
    if (!fecha || (garantia.fechaVencimiento && fecha > garantia.fechaVencimiento)) break;
    out.push({ fecha, estado: fecha < hoy ? 'vencido' : 'pendiente' });
    n += cadaMeses;
    if (out.length > 120) break; // tope defensivo
  }
  return out;
}

export async function crearGarantia(g, { cadaMeses = null } = {}) {
  const id = g.id || ('gar_' + Date.now() + Math.random().toString(36).slice(2, 6));
  const fechaVencimiento = g.fechaVencimiento || (g.fechaInicio && g.duracionMeses ? sumarMeses(g.fechaInicio, g.duracionMeses) : null);
  const estado = estadoGarantiaPorFecha(fechaVencimiento);
  const row = {
    id, codigo: g.codigo || null, cliente_id: g.clienteId || null, ubicacion_id: g.ubicacionId || null,
    proyecto_id: g.proyectoId || null, referencia_cotizacion: g.referenciaCotizacion || null,
    sistema_id: g.sistemaId || null, sistema_nombre: g.sistemaNombre || null,
    tipo: g.tipo || null, condicion: g.condicion || null,
    fecha_inicio: g.fechaInicio || null, duracion_meses: g.duracionMeses || null, fecha_vencimiento: fechaVencimiento,
    estado, cobertura: g.cobertura || null, m2: g.m2 ?? null, monto: g.monto ?? null,
    notas: g.notas || null, origen: g.origen || 'manual',
  };
  const { data, error } = await supabase.from('garantias').insert(row).select('*').single();
  if (error) throw error;
  const garantia = garantiaRowToObj(data);
  // Generar calendario de mantenimientos OBLIGATORIOS (condición de la garantía).
  if (cadaMeses) {
    const ms = calcularMantenimientos(garantia, cadaMeses).map((m, i) => ({
      id: 'man_' + Date.now() + i + Math.random().toString(36).slice(2, 6),
      garantia_id: garantia.id, cliente_id: garantia.clienteId, ubicacion_id: garantia.ubicacionId,
      tipo: 'inspeccion', obligatorio: true, fecha_programada: m.fecha, estado: m.estado,
    }));
    if (ms.length > 0) { const { error: e2 } = await supabase.from('mantenimientos').insert(ms); if (e2) console.warn('mantenimientos:', e2.message); }
  }
  return garantia;
}

// Crea la garantía a partir de un proyecto cerrado (auto, al pasar a recibido conforme).
export async function crearGarantiaDesdeProyecto(proyecto, sistema, opc = null) {
  if (!proyecto) return null;
  // Evitar duplicar si ya existe garantía para este proyecto.
  const { data: existe } = await supabase.from('garantias').select('id').eq('proyecto_id', proyecto.id).limit(1);
  if (existe && existe.length > 0) return null;
  // v8.70.0: superficie real, no la suma de áreas. Una misma superficie se carga varias
  // veces cuando lleva varios sistemas (silicona + lavado sobre el mismo techo).
  // v8.72.2: los m² del sistema que se garantiza (la silicona), no los del lavado del mismo techo.
  const { m2SistemaGarantizado } = await import('./helpers/calculos.js');
  const m2 = m2SistemaGarantizado(proyecto.areas, proyecto.sistema);
  // v8.19.57: las opciones elegidas al entregar (opc) mandan sobre el default del sistema.
  const duracion = (opc?.duracionMeses ?? null) || sistema?.garantia_meses || sistema?.garantiaMeses || null;
  const sistemaNombre = sistema?.data?.nombre || sistema?.nombre || null;
  const cadaMeses = (opc?.cadaMeses ?? null) || sistema?.mantenimiento_cada_meses || sistema?.mantenimientoCadaMeses || null;
  // v8.71.0: la garantía corre desde la ENTREGA, no desde el día que se emite la carta.
  // Antes se ponía la fecha del clic, y como había que forzar el estado para sacarla,
  // obras terminadas hacía semanas arrancaban su garantía el día del trámite.
  const fechaInicio = opc?.fechaInicio || new Date().toISOString().split('T')[0];
  return crearGarantia({
    clienteId: proyecto.clienteId || null, ubicacionId: proyecto.ubicacionId || null,
    proyectoId: proyecto.id, referenciaCotizacion: proyecto.referenciaOdoo || null,
    sistemaId: proyecto.sistema, sistemaNombre, cobertura: opc?.cobertura || null,
    tipo: opc?.tipo || null, condicion: opc?.condicion || null,
    fechaInicio, duracionMeses: duracion, m2, monto: proyecto.valorCotizacion ?? null,
    origen: 'erp',
  }, { cadaMeses });
}

export async function actualizarMantenimiento(id, campos) {
  const updates = {};
  if (campos.estado !== undefined) updates.estado = campos.estado;
  if (campos.fechaProgramada !== undefined) updates.fecha_programada = campos.fechaProgramada;
  if (campos.responsableId !== undefined) updates.responsable_id = campos.responsableId;
  if (campos.resultado !== undefined) updates.resultado = campos.resultado;
  if (campos.notas !== undefined) updates.notas = campos.notas;
  if (campos.estado === 'realizado') updates.realizado_at = new Date().toISOString();
  const { error } = await supabase.from('mantenimientos').update(updates).eq('id', id);
  if (error) throw error;
}

export async function anularGarantia(id) {
  const { error } = await supabase.from('garantias').update({ archivado: true, estado: 'anulada' }).eq('id', id);
  if (error) throw error;
}

// ============================================================
// v8.19.60: Reclamaciones
// ============================================================
function reclamacionRowToObj(r) {
  return {
    id: r.id, codigo: r.codigo, clienteId: r.cliente_id, ubicacionId: r.ubicacion_id,
    contactoId: r.contacto_id || null, // v8.53.4: contacto del cliente (tabla contactos)
    garantiaId: r.garantia_id, proyectoId: r.proyecto_id, referenciaCotizacion: r.referencia_cotizacion,
    canal: r.canal, descripcion: r.descripcion || '', estado: r.estado, severidad: r.severidad,
    odooStage: r.odoo_stage || null, odooTicketId: r.odoo_ticket_id || null, clienteNombre: r.cliente_nombre || '',
    cubiertaPorGarantia: r.cubierta_por_garantia, asignadoA: r.asignado_a,
    fechaApertura: r.fecha_apertura, fechaResuelta: r.fecha_resuelta, notas: r.notas || '',
    trabajoRealizado: r.trabajo_realizado || '',
    causaRaiz: r.causa_raiz || null, // v8.65.0: por qué reclamó (estadística de calidad)
    // v8.53.1 (Fase 3B): hito informe de solución entregado al cliente
    informeEntregadoAt: r.informe_entregado_at || null,
    informeUrl: r.informe_url || null,
    informeNombre: r.informe_nombre || null,
    fechaVisitaProgramada: r.fecha_visita_programada || null,
    eliminacionSolicitadaPor: r.eliminacion_solicitada_por || null,
    eliminacionSolicitadaPorNombre: r.eliminacion_solicitada_por_nombre || null,
    fotos: Array.isArray(r.fotos) ? r.fotos : [], // v8.49.11: fotos del trabajo (ticket Edwin)
    archivado: !!r.archivado, createdAt: r.created_at,
  };
}
export async function listarReclamaciones({ incluirArchivadas = false } = {}) {
  // v8.50.5: sin tope de 1,000
  const data = await fetchSinTope(() => {
    let q = supabase.from('reclamaciones').select('*').order('fecha_apertura', { ascending: false });
    if (!incluirArchivadas) q = q.eq('archivado', false);
    return q;
  });
  return (data || []).map(reclamacionRowToObj);
}
// v8.51.6: métricas ligeras para el KPI del Dashboard — levantamientos hechos
// (survey_status completed/validated) y reclamaciones atendidas (estado ≠ abierta),
// con la fecha del último cambio. Solo los últimos 40 días para computar hoy/semana/mes.
export async function metricasActividad() {
  const desde = new Date(Date.now() - 40 * 86400000).toISOString();
  let sites = [], recl = [];
  try {
    const { data } = await supabase.schema('surveys').from('sites')
      .select('survey_status, updated_at, project_id').gte('updated_at', desde);
    // v8.95.0: las oficinas de los proyectos-campaña (es_campana) no cuentan en el KPI del Dashboard.
    // Consulta aparte de los ids: si la migración 152 no está, da error → no se filtra nada.
    const { data: camp, error: campErr } = await supabase.schema('surveys').from('projects').select('id').eq('es_campana', true);
    const campIds = new Set(campErr ? [] : (camp || []).map(p => p.id));
    sites = (data || []).filter(s => !campIds.has(s.project_id)).map(({ survey_status, updated_at }) => ({ survey_status, updated_at }));
  } catch (e) { console.warn('metricasActividad sites:', e?.message); }
  try {
    const { data } = await supabase.from('reclamaciones')
      .select('estado, updated_at, fecha_resuelta').gte('updated_at', desde);
    recl = data || [];
  } catch (e) { console.warn('metricasActividad recl:', e?.message); }
  return { sites, reclamaciones: recl };
}
export async function crearReclamacion(r) {
  const id = r.id || ('rec_' + Date.now() + Math.random().toString(36).slice(2, 6));
  const { data, error } = await supabase.from('reclamaciones').insert({
    id, codigo: r.codigo || null, cliente_id: r.clienteId || null, ubicacion_id: r.ubicacionId || null,
    contacto_id: r.contactoId || null, // v8.53.4
    garantia_id: r.garantiaId || null, proyecto_id: r.proyectoId || null, referencia_cotizacion: r.referenciaCotizacion || null,
    canal: r.canal || 'interno', descripcion: r.descripcion || null, estado: r.estado || 'abierta',
    severidad: r.severidad || 'media', asignado_a: r.asignadoA || null, notas: r.notas || null,
  }).select('*').single();
  if (error) throw error;
  return reclamacionRowToObj(data);
}
// v8.49.11 (ticket Edwin): fotos del trabajo realizado en la reclamación.
export async function subirFotoReclamacion(blob, recId) {
  const path = `reclamaciones/${recId}/${Date.now()}.jpg`;
  const { error } = await supabase.storage.from('documentos-fotos').upload(path, blob, { contentType: 'image/jpeg', upsert: false });
  if (error) throw error;
  const { data } = supabase.storage.from('documentos-fotos').getPublicUrl(path);
  return data.publicUrl;
}
export async function guardarFotosReclamacion(id, fotos) {
  const { error } = await supabase.from('reclamaciones').update({ fotos }).eq('id', id);
  if (error) throw error;
}
// v8.19.91: borrado de reclamaciones con autorización del owner del app.
export async function eliminarReclamacion(id) {
  const { error } = await supabase.from('reclamaciones').delete().eq('id', id);
  if (error) throw error;
}
export async function solicitarEliminacionReclamacion(id, persona) {
  const { error } = await supabase.from('reclamaciones').update({
    eliminacion_solicitada_por: persona?.id || null,
    eliminacion_solicitada_por_nombre: persona?.nombre || null,
    eliminacion_solicitada_at: new Date().toISOString(),
  }).eq('id', id);
  if (error) throw error;
}
export async function cancelarSolicitudEliminacionReclamacion(id) {
  const { error } = await supabase.from('reclamaciones').update({
    eliminacion_solicitada_por: null, eliminacion_solicitada_por_nombre: null, eliminacion_solicitada_at: null,
  }).eq('id', id);
  if (error) throw error;
}

export async function actualizarReclamacion(id, campos) {
  const u = { updated_at: new Date().toISOString() };
  // v8.65.0: la fecha de resolución automática solo si no viene una manual en el mismo update.
  if (campos.estado !== undefined) { u.estado = campos.estado; if ((campos.estado === 'resuelta' || campos.estado === 'cerrada') && campos.fechaResuelta === undefined) u.fecha_resuelta = new Date().toISOString().split('T')[0]; }
  // v8.50.0 (ticket Edwin): la etapa Odoo también se actualiza — antes cambiar el estado
  // local NO movía la tarjeta del Kanban porque estadoOdoo() prioriza odoo_stage.
  if (campos.odooStage !== undefined) u.odoo_stage = campos.odooStage || null;
  if (campos.severidad !== undefined) u.severidad = campos.severidad;
  if (campos.asignadoA !== undefined) u.asignado_a = campos.asignadoA;
  if (campos.notas !== undefined) u.notas = campos.notas;
  if (campos.trabajoRealizado !== undefined) u.trabajo_realizado = campos.trabajoRealizado;
  if (campos.causaRaiz !== undefined) u.causa_raiz = campos.causaRaiz || null; // v8.65.0
  // v8.65.0: CLASIFICAR después de creada (triage) — amarrar obra/cotización/ubicación/garantía.
  if (campos.proyectoId !== undefined) u.proyecto_id = campos.proyectoId || null;
  if (campos.referenciaCotizacion !== undefined) u.referencia_cotizacion = campos.referenciaCotizacion || null;
  if (campos.ubicacionId !== undefined) u.ubicacion_id = campos.ubicacionId || null;
  if (campos.garantiaId !== undefined) u.garantia_id = campos.garantiaId || null;
  if (campos.cubiertaPorGarantia !== undefined) u.cubierta_por_garantia = campos.cubiertaPorGarantia;
  if (campos.fechaResuelta !== undefined) u.fecha_resuelta = campos.fechaResuelta || null;
  if (campos.fechaVisitaProgramada !== undefined) u.fecha_visita_programada = campos.fechaVisitaProgramada || null;
  if (campos.descripcion !== undefined) u.descripcion = campos.descripcion;
  if (campos.contactoId !== undefined) u.contacto_id = campos.contactoId || null; // v8.53.4
  if (campos.clienteId !== undefined) u.cliente_id = campos.clienteId || null; // v8.74.5: pasar al cliente de la cotización
  // v8.53.1 (Fase 3B): hito informe de solución entregado al cliente (cierra el ciclo).
  if (campos.informeEntregadoAt !== undefined) u.informe_entregado_at = campos.informeEntregadoAt || null;
  if (campos.informeUrl !== undefined) u.informe_url = campos.informeUrl || null;
  if (campos.informeNombre !== undefined) u.informe_nombre = campos.informeNombre || null;
  const { error } = await supabase.from('reclamaciones').update(u).eq('id', id);
  if (error) throw error;
}

// v8.53.1 (Fase 3B): sube el PDF del informe de solución al Storage y devuelve su URL pública.
export async function subirInformeReclamacion(fileOrBlob, recId, nombre = null) {
  const ext = (nombre && nombre.includes('.')) ? nombre.split('.').pop().toLowerCase() : 'pdf';
  const path = `reclamaciones/${recId}/informe-${Date.now()}.${ext}`;
  const contentType = ext === 'pdf' ? 'application/pdf' : (fileOrBlob?.type || 'application/octet-stream');
  const { error } = await supabase.storage.from('documentos-fotos').upload(path, fileOrBlob, { contentType, upsert: false });
  if (error) throw error;
  const { data } = supabase.storage.from('documentos-fotos').getPublicUrl(path);
  return data.publicUrl;
}

// ============================================================
// v8.54.1 (C3): RETROALIMENTACIÓN DEL CLIENTE (CSAT) por ticket.
// ============================================================
function tokenCalificacion() {
  return (Date.now().toString(36) + Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 6)).replace(/[^a-z0-9]/g, '');
}
function calificacionRowToObj(r) {
  return {
    id: r.id, entityType: r.entity_type, entityId: r.entity_id, token: r.token,
    clienteNombre: r.cliente_nombre || '', contexto: r.contexto || '',
    calificacion: r.calificacion != null ? Number(r.calificacion) : null,
    comentario: r.comentario || '', respondidoAt: r.respondido_at || null,
    creadoPorNombre: r.creado_por_nombre || '', createdAt: r.created_at,
  };
}
// Crea (o reutiliza si ya hay una sin responder) la solicitud de calificación de un ticket.
export async function crearSolicitudCalificacion({ entityType, entityId, clienteNombre = '', contexto = '', creadoPor = null }) {
  // Reutiliza una pendiente para no acumular links del mismo ticket.
  const { data: prev } = await supabase.from('retroalimentacion_cliente')
    .select('*').eq('entity_type', entityType).eq('entity_id', String(entityId)).is('respondido_at', null)
    .order('created_at', { ascending: false }).limit(1);
  if (prev && prev[0]) return calificacionRowToObj(prev[0]);
  const row = {
    id: 'csat_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    entity_type: entityType, entity_id: String(entityId), token: tokenCalificacion(),
    cliente_nombre: clienteNombre || null, contexto: contexto || null,
    creado_por_id: creadoPor?.id || null, creado_por_nombre: creadoPor?.nombre || null,
  };
  const { data, error } = await supabase.from('retroalimentacion_cliente').insert(row).select('*').single();
  if (error) throw error;
  return calificacionRowToObj(data);
}
export async function listarCalificacionesEntidad(entityType, entityId) {
  const { data } = await supabase.from('retroalimentacion_cliente')
    .select('*').eq('entity_type', entityType).eq('entity_id', String(entityId))
    .order('created_at', { ascending: false });
  return (data || []).map(calificacionRowToObj);
}
// Todas las calificaciones (para el CSAT de la Torre). Solo las respondidas importan al promedio.
export async function listarCalificaciones({ entityType = null } = {}) {
  let q = supabase.from('retroalimentacion_cliente').select('*').order('created_at', { ascending: false });
  if (entityType) q = q.eq('entity_type', entityType);
  const data = await fetchSinTope(() => q);
  return (data || []).map(calificacionRowToObj);
}

export async function listarContactos(clienteId = null) {
  let query = supabase.from('contactos').select('*').order('es_principal', { ascending: false }).order('nombre', { ascending: true });
  if (clienteId) query = query.eq('cliente_id', clienteId);
  const { data, error } = await query;
  if (error) throw error;
  return (data || []).map(ct => ({
    id: ct.id,
    clienteId: ct.cliente_id,
    nombre: ct.nombre,
    cargo: ct.cargo || '',
    telefono: ct.telefono || '',
    whatsapp: ct.whatsapp || '',
    email: ct.email || '',
    esPrincipal: !!ct.es_principal,
    nota: ct.nota || '',
  }));
}

export async function crearContacto(ct) {
  // Si viene como principal, desmarcar los otros del mismo cliente
  if (ct.esPrincipal) {
    await supabase.from('contactos').update({ es_principal: false }).eq('cliente_id', ct.clienteId);
  }
  const { error } = await supabase.from('contactos').insert({
    id: ct.id,
    cliente_id: ct.clienteId,
    nombre: ct.nombre,
    cargo: ct.cargo || null,
    telefono: ct.telefono || null,
    whatsapp: ct.whatsapp || null,
    email: ct.email || null,
    es_principal: !!ct.esPrincipal,
    nota: ct.nota || null,
  });
  if (error) throw error;
}

export async function actualizarContacto(ct) {
  if (ct.esPrincipal) {
    await supabase.from('contactos').update({ es_principal: false }).eq('cliente_id', ct.clienteId).neq('id', ct.id);
  }
  const { error } = await supabase.from('contactos').update({
    nombre: ct.nombre,
    cargo: ct.cargo || null,
    telefono: ct.telefono || null,
    whatsapp: ct.whatsapp || null,
    email: ct.email || null,
    es_principal: !!ct.esPrincipal,
    nota: ct.nota || null,
  }).eq('id', ct.id);
  if (error) throw error;
}

export async function eliminarContacto(id) {
  const { error } = await supabase.from('contactos').delete().eq('id', id);
  if (error) throw error;
}

// ============================================================
// v8.17.58: CONTACTOS DEL PROYECTO (tabla M:N proyecto_contactos)
// ============================================================
// Un proyecto puede asociar varios contactos del cliente. El "principal" sigue
// siendo `proyecto.contacto_principal_id` (compat con código existente: carta
// de acceso, cache denormalizado, etc). Los contactos adicionales viven aquí.

// Devuelve los contactos vinculados a un proyecto, ya enriquecidos con los datos
// del contacto (nombre, telefono, etc) — para que la UI no tenga que hacer un
// join extra.
export async function listarContactosProyecto(proyectoId) {
  const { data, error } = await supabase
    .from('proyecto_contactos')
    .select('id, proyecto_id, contacto_id, rol, notas, created_at')
    .eq('proyecto_id', proyectoId);
  if (error) throw error;
  return (data || []).map(r => ({
    id: r.id,
    proyectoId: r.proyecto_id,
    contactoId: r.contacto_id,
    rol: r.rol || null,
    notas: r.notas || null,
    createdAt: r.created_at,
  }));
}

// Reemplaza la lista completa de contactos asociados al proyecto.
// `contactoIds` es un array de IDs de contactos. Borra los que no estén y
// agrega los nuevos. Idempotente para los que ya estaban.
export async function asignarContactosProyecto(proyectoId, contactoIds, usuarioId = null) {
  const ids = Array.isArray(contactoIds) ? Array.from(new Set(contactoIds.filter(Boolean))) : [];
  const actuales = await listarContactosProyecto(proyectoId);
  const actualesSet = new Set(actuales.map(c => c.contactoId));
  const nuevosSet = new Set(ids);

  // Borrar los que ya no están
  const aBorrar = actuales.filter(c => !nuevosSet.has(c.contactoId)).map(c => c.id);
  if (aBorrar.length > 0) {
    const { error } = await supabase.from('proyecto_contactos').delete().in('id', aBorrar);
    if (error) throw error;
  }

  // Insertar los que faltan
  const aAgregar = ids.filter(cid => !actualesSet.has(cid));
  if (aAgregar.length > 0) {
    const rows = aAgregar.map(contactoId => ({
      id: 'pc_' + proyectoId + '_' + contactoId,
      proyecto_id: proyectoId,
      contacto_id: contactoId,
      creado_por_id: usuarioId,
    }));
    const { error } = await supabase.from('proyecto_contactos').upsert(rows, { onConflict: 'proyecto_id,contacto_id' });
    if (error) throw error;
  }
}

// ============================================================
// v8.9.13: PAUSAS DEL PROYECTO
// ============================================================
export async function actualizarPausasProyecto(proyectoId, pausas) {
  const { error } = await supabase.from('proyectos').update({
    pausas: pausas || [],
    updated_at: new Date().toISOString(),
  }).eq('id', proyectoId);
  if (error) throw error;
}

// ============================================================
// v8.9.13: CHECK-INS DE ASISTENCIA
// ============================================================
export async function listarCheckins(proyectoId = null, desde = null, hasta = null) {
  let query = supabase.from('checkins').select('*').order('fecha', { ascending: false });
  if (proyectoId) query = query.eq('proyecto_id', proyectoId);
  if (desde) query = query.gte('fecha', desde);
  if (hasta) query = query.lte('fecha', hasta);
  const { data, error } = await query;
  if (error) throw error;
  return (data || []).map(c => ({
    id: c.id,
    proyectoId: c.proyecto_id,
    personaId: c.persona_id,
    fecha: c.fecha,
    // v8.66.0: hora se guarda sin zona (UTC sin Z) — agregar Z para que no salga 4h adelantada
    hora: c.hora && !/[zZ]|[+-]\d\d:?\d\d$/.test(c.hora) ? c.hora + 'Z' : c.hora,
    ubicacionLat: c.ubicacion_lat !== null ? Number(c.ubicacion_lat) : null,
    ubicacionLng: c.ubicacion_lng !== null ? Number(c.ubicacion_lng) : null,
    ubicacionDistanciaM: c.ubicacion_distancia_m !== null ? Number(c.ubicacion_distancia_m) : null,
    nota: c.nota || '',
    createdAt: c.created_at,
  }));
}

export async function crearCheckin(c) {
  const { error } = await supabase.from('checkins').insert({
    id: c.id,
    proyecto_id: c.proyectoId,
    persona_id: c.personaId,
    fecha: c.fecha,
    hora: c.hora || new Date().toISOString(),
    ubicacion_lat: c.ubicacionLat ?? null,
    ubicacion_lng: c.ubicacionLng ?? null,
    ubicacion_distancia_m: c.ubicacionDistanciaM ?? null,
    nota: c.nota || null,
  });
  if (error) throw error;
}

export async function eliminarCheckin(checkinId) {
  const { error } = await supabase.from('checkins').delete().eq('id', checkinId);
  if (error) throw error;
}

// Verifica si una persona ya hizo check-in hoy en un proyecto
export async function yaHizoCheckinHoy(proyectoId, personaId) {
  const hoy = new Date().toISOString().split('T')[0];
  const { data, error } = await supabase.from('checkins')
    .select('id')
    .eq('proyecto_id', proyectoId)
    .eq('persona_id', personaId)
    .eq('fecha', hoy)
    .maybeSingle();
  if (error) return false;
  return !!data;
}

// ============================================================
// v8.9.15: DOCUMENTOS DEL PROYECTO (Incidentes + Entregas)
// ============================================================
export async function listarDocumentosProyecto(proyectoId = null) {
  let q = supabase.from('documentos_proyecto').select('*').order('fecha', { ascending: false });
  if (proyectoId) q = q.eq('proyecto_id', proyectoId);
  const { data, error } = await q;
  if (error) throw error;
  return (data || []).map(d => ({
    id: d.id,
    proyectoId: d.proyecto_id,
    tipo: d.tipo,
    codigo: d.codigo,
    consecutivo: Number(d.consecutivo),
    fecha: d.fecha,
    areaId: d.area_id || null,
    titulo: d.titulo || '',
    descripcion: d.descripcion || '',
    severidad: d.severidad || null,
    fotos: d.fotos || [],
    m2Entregados: d.m2_entregados !== null ? Number(d.m2_entregados) : null,
    porcentajeAvance: d.porcentaje_avance !== null ? Number(d.porcentaje_avance) : null,
    firmaClienteNombre: d.firma_cliente_nombre || '',
    firmaClienteCedula: d.firma_cliente_cedula || '',
    firmaClienteFecha: d.firma_cliente_fecha || null,
    firmaClienteObservaciones: d.firma_cliente_observaciones || '',
    enviadoAlCliente: !!d.enviado_al_cliente,
    enviadoAt: d.enviado_at || null,
    enviadoPorId: d.enviado_por_id || null,
    enviadoAEmails: d.enviado_a_emails || '',
    creadoPorId: d.creado_por_id,
    creadoPorNombre: d.creado_por_nombre || '',
    createdAt: d.created_at,
    updatedAt: d.updated_at,
  }));
}

// Calcula el siguiente consecutivo para un proyecto + tipo
export async function siguienteConsecutivoDocumento(proyectoId, tipo) {
  const { data, error } = await supabase.from('documentos_proyecto')
    .select('consecutivo')
    .eq('proyecto_id', proyectoId)
    .eq('tipo', tipo)
    .order('consecutivo', { ascending: false })
    .limit(1);
  if (error) throw error;
  return (data && data[0]) ? Number(data[0].consecutivo) + 1 : 1;
}

export async function crearDocumentoProyecto(d) {
  const { error } = await supabase.from('documentos_proyecto').insert({
    id: d.id,
    proyecto_id: d.proyectoId,
    tipo: d.tipo,
    codigo: d.codigo,
    consecutivo: d.consecutivo,
    fecha: d.fecha,
    area_id: d.areaId || null,
    titulo: d.titulo || null,
    descripcion: d.descripcion || null,
    severidad: d.severidad || null,
    fotos: d.fotos || [],
    m2_entregados: d.m2Entregados ?? null,
    porcentaje_avance: d.porcentajeAvance ?? null,
    firma_cliente_nombre: d.firmaClienteNombre || null,
    firma_cliente_cedula: d.firmaClienteCedula || null,
    firma_cliente_fecha: d.firmaClienteFecha || null,
    firma_cliente_observaciones: d.firmaClienteObservaciones || null,
    creado_por_id: d.creadoPorId,
    creado_por_nombre: d.creadoPorNombre || null,
  });
  if (error) throw error;
}

export async function actualizarDocumentoProyecto(d) {
  const { error } = await supabase.from('documentos_proyecto').update({
    titulo: d.titulo || null,
    descripcion: d.descripcion || null,
    severidad: d.severidad || null,
    fotos: d.fotos || [],
    m2_entregados: d.m2Entregados ?? null,
    porcentaje_avance: d.porcentajeAvance ?? null,
    firma_cliente_nombre: d.firmaClienteNombre || null,
    firma_cliente_cedula: d.firmaClienteCedula || null,
    firma_cliente_fecha: d.firmaClienteFecha || null,
    firma_cliente_observaciones: d.firmaClienteObservaciones || null,
    updated_at: new Date().toISOString(),
  }).eq('id', d.id);
  if (error) throw error;
}

export async function marcarDocumentoEnviado(docId, usuarioId, emails) {
  const { error } = await supabase.from('documentos_proyecto').update({
    enviado_al_cliente: true,
    enviado_at: new Date().toISOString(),
    enviado_por_id: usuarioId,
    enviado_a_emails: emails,
  }).eq('id', docId);
  if (error) throw error;
}

export async function eliminarDocumentoProyecto(docId) {
  const { error } = await supabase.from('documentos_proyecto').delete().eq('id', docId);
  if (error) throw error;
}

// Subir foto de documento a Storage
export async function subirFotoDocumento(dataUrl, proyectoId, docId, index) {
  const blob = await (await fetch(dataUrl)).blob();
  const path = `${proyectoId}/${docId}/${index}-${Date.now()}.jpg`;
  const { error } = await supabase.storage.from('documentos-fotos').upload(path, blob, {
    contentType: 'image/jpeg',
    upsert: false,
  });
  if (error) throw error;
  const { data } = supabase.storage.from('documentos-fotos').getPublicUrl(path);
  return data.publicUrl;
}

// Subir audio de foto
export async function subirAudioFotoDocumento(blob, proyectoId, docId, fotoIndex) {
  const path = `${proyectoId}/${docId}/audio-${fotoIndex}-${Date.now()}.webm`;
  const { error } = await supabase.storage.from('documentos-fotos').upload(path, blob, {
    contentType: 'audio/webm',
    upsert: false,
  });
  if (error) throw error;
  const { data } = supabase.storage.from('documentos-fotos').getPublicUrl(path);
  return data.publicUrl;
}

// ============================================================
// v8.9.22: WebAuthn / Biometría
// ============================================================
export async function listarCredencialesPersona(personaId) {
  const { data, error } = await supabase.from('webauthn_credentials')
    .select('*')
    .eq('persona_id', personaId)
    .eq('revocado', false)
    .order('created_at', { ascending: false });
  if (error) { console.warn('webauthn no disponible:', error.message); return []; }
  return (data || []).map(c => ({
    id: c.id,
    personaId: c.persona_id,
    credentialId: c.credential_id,
    publicKey: c.public_key,
    counter: Number(c.counter || 0),
    deviceName: c.device_name || '',
    deviceType: c.device_type || 'other',
    transports: c.transports ? JSON.parse(c.transports) : [],
    createdAt: c.created_at,
    lastUsedAt: c.last_used_at,
  }));
}

export async function todasCredenciales() {
  const { data, error } = await supabase.from('webauthn_credentials')
    .select('*')
    .eq('revocado', false);
  if (error) return [];
  return data || [];
}

export async function guardarCredencial(cred) {
  const { error } = await supabase.from('webauthn_credentials').insert({
    id: cred.id,
    persona_id: cred.personaId,
    credential_id: cred.credentialId,
    public_key: cred.publicKey,
    counter: cred.counter || 0,
    device_name: cred.deviceName || null,
    device_type: cred.deviceType || 'other',
    transports: cred.transports ? JSON.stringify(cred.transports) : null,
  });
  if (error) throw error;
}

export async function actualizarContadorCredencial(credentialId, nuevoContador) {
  const { error } = await supabase.from('webauthn_credentials').update({
    counter: nuevoContador,
    last_used_at: new Date().toISOString(),
  }).eq('credential_id', credentialId);
  if (error) throw error;
}

export async function revocarCredencial(id) {
  const { error } = await supabase.from('webauthn_credentials').update({
    revocado: true,
  }).eq('id', id);
  if (error) throw error;
}

export async function buscarCredencialPorId(credentialId) {
  const { data, error } = await supabase.from('webauthn_credentials')
    .select('*')
    .eq('credential_id', credentialId)
    .eq('revocado', false)
    .maybeSingle();
  if (error) return null;
  return data;
}

// Si existe algún credential activo, la persona tiene Face ID habilitado
export async function personaTieneBiometria(personaId) {
  const { data, error } = await supabase.from('webauthn_credentials')
    .select('id')
    .eq('persona_id', personaId)
    .eq('revocado', false)
    .limit(1);
  if (error) return false;
  return (data || []).length > 0;
}

// ============================================================
// v8.9.23: Planificación estratégica
// ============================================================

// --- CATEGORÍAS DE SISTEMAS ---
export async function listarCategorias() {
  const { data, error } = await supabase.from('categorias_sistemas').select('*').order('orden');
  if (error) { console.warn('categorias no disponibles:', error.message); return []; }
  return (data || []).map(c => ({ id: c.id, nombre: c.nombre, icono: c.icono || '📂', orden: c.orden || 0 }));
}
export async function guardarCategoria(cat) {
  const payload = { id: cat.id, nombre: cat.nombre, icono: cat.icono || '📂', orden: cat.orden || 0 };
  const { error } = await supabase.from('categorias_sistemas').upsert(payload);
  if (error) throw error;
}
export async function eliminarCategoria(id) {
  const { error } = await supabase.from('categorias_sistemas').delete().eq('id', id);
  if (error) throw error;
}

// --- CAPACIDADES (persona_categorias) ---
export async function listarCapacidades() {
  const { data, error } = await supabase.from('persona_categorias').select('*');
  if (error) return [];
  return (data || []).map(x => ({ id: x.id, personaId: x.persona_id, categoriaId: x.categoria_id }));
}
export async function asignarCapacidad(personaId, categoriaId) {
  const id = 'pc_' + Date.now() + Math.random().toString(36).slice(2, 7);
  const { error } = await supabase.from('persona_categorias').insert({
    id, persona_id: personaId, categoria_id: categoriaId,
  });
  if (error && !error.message.includes('duplicate')) throw error;
}
export async function quitarCapacidad(personaId, categoriaId) {
  const { error } = await supabase.from('persona_categorias').delete()
    .eq('persona_id', personaId).eq('categoria_id', categoriaId);
  if (error) throw error;
}

// --- ESTADOS DE ÁREA ---
export async function listarEstadosArea() {
  const { data, error } = await supabase.from('area_estados').select('*');
  if (error) return [];
  return (data || []).map(a => ({
    id: a.id, proyectoId: a.proyecto_id, areaId: a.area_id,
    estado: a.estado, fechaEstimadaDisponible: a.fecha_estimada_disponible,
    fechaInicioReal: a.fecha_inicio_real, fechaFinEstimada: a.fecha_fin_estimada,
    maestroAsignadoId: a.maestro_asignado_id, notasCliente: a.notas_cliente || '',
    actualizadoPorId: a.actualizado_por_id, updatedAt: a.updated_at,
  }));
}
export async function actualizarEstadoArea(proyectoId, areaId, campos) {
  const existente = await supabase.from('area_estados').select('*')
    .eq('proyecto_id', proyectoId).eq('area_id', areaId).maybeSingle();

  const payload = {
    proyecto_id: proyectoId, area_id: areaId,
    estado: campos.estado,
    fecha_estimada_disponible: campos.fechaEstimadaDisponible || null,
    fecha_inicio_real: campos.fechaInicioReal || null,
    fecha_fin_estimada: campos.fechaFinEstimada || null,
    maestro_asignado_id: campos.maestroAsignadoId || null,
    notas_cliente: campos.notasCliente || null,
    actualizado_por_id: campos.actualizadoPorId || null,
    updated_at: new Date().toISOString(),
  };

  if (existente.data) {
    payload.id = existente.data.id;
  } else {
    payload.id = 'ae_' + Date.now() + Math.random().toString(36).slice(2, 7);
  }

  const { error } = await supabase.from('area_estados').upsert(payload);
  if (error) throw error;

  // v8.9.25: audit
  const ctx = getAuditContext();
  registrarAudit({
    usuarioId: campos.actualizadoPorId || ctx.usuarioId, usuarioNombre: ctx.usuarioNombre,
    accion: 'area.estado_cambiado',
    recursoTipo: 'area', recursoId: areaId,
    datosAntes: existente.data ? { estado: existente.data.estado, maestroAsignadoId: existente.data.maestro_asignado_id } : null,
    datosDespues: { estado: campos.estado, maestroAsignadoId: campos.maestroAsignadoId },
    metadata: { proyectoId },
    severidad: 'info',
  });
}

// ============================================================
// v8.9.25: Audit Log
// ============================================================

// Helper central para registrar eventos
export async function registrarAudit(evento) {
  try {
    const id = 'al_' + Date.now() + Math.random().toString(36).slice(2, 7);
    const payload = {
      id,
      timestamp: new Date().toISOString(),
      usuario_id: evento.usuarioId || null,
      usuario_nombre: evento.usuarioNombre || null,
      accion: evento.accion,
      recurso_tipo: evento.recursoTipo || null,
      recurso_id: evento.recursoId || null,
      recurso_nombre: evento.recursoNombre || null,
      datos_antes: evento.datosAntes ? JSON.parse(JSON.stringify(evento.datosAntes)) : null,
      datos_despues: evento.datosDespues ? JSON.parse(JSON.stringify(evento.datosDespues)) : null,
      metadata: evento.metadata ? JSON.parse(JSON.stringify(evento.metadata)) : null,
      severidad: evento.severidad || 'info',
    };
    // Fire and forget - no esperamos ni bloqueamos la UI si falla
    supabase.from('audit_logs').insert(payload).then(({ error }) => {
      if (error) console.warn('Audit log fallo:', error.message);
    });
  } catch (e) {
    console.warn('Error registrando audit:', e.message);
  }
}

// Consultar logs con filtros
export async function consultarAuditLogs({ desde, hasta, usuarioId, accion, recursoTipo, severidad, limite = 200 } = {}) {
  let query = supabase.from('audit_logs').select('*').order('timestamp', { ascending: false }).limit(limite);
  if (desde) query = query.gte('timestamp', desde);
  if (hasta) query = query.lte('timestamp', hasta);
  if (usuarioId) query = query.eq('usuario_id', usuarioId);
  if (accion) query = query.eq('accion', accion);
  if (recursoTipo) query = query.eq('recurso_tipo', recursoTipo);
  if (severidad) query = query.eq('severidad', severidad);

  const { data, error } = await query;
  if (error) { console.warn('consultarAuditLogs:', error.message); return []; }
  return (data || []).map(l => ({
    id: l.id,
    timestamp: l.timestamp,
    usuarioId: l.usuario_id,
    usuarioNombre: l.usuario_nombre,
    accion: l.accion,
    recursoTipo: l.recurso_tipo,
    recursoId: l.recurso_id,
    recursoNombre: l.recurso_nombre,
    datosAntes: l.datos_antes,
    datosDespues: l.datos_despues,
    metadata: l.metadata,
    severidad: l.severidad || 'info',
  }));
}

// Listar acciones distintas (para llenar dropdowns de filtros)
export async function listarAccionesAudit() {
  const { data, error } = await supabase.from('audit_logs').select('accion').limit(1000);
  if (error) return [];
  const unicas = [...new Set((data || []).map(r => r.accion))].sort();
  return unicas;
}

// Purga de logs viejos (ejecutar manual o cron)
export async function purgarAuditLogsAntiguos(diasRetencion = 365) {
  const limite = new Date();
  limite.setDate(limite.getDate() - diasRetencion);
  const { error, count } = await supabase.from('audit_logs').delete({ count: 'exact' }).lt('timestamp', limite.toISOString());
  if (error) throw error;
  return count || 0;
}

// ============================================================
// v8.9.26: Asignaciones de personal a proyectos (Gantt)
// ============================================================
export async function listarAsignaciones({ personaId, proyectoId, desde, hasta } = {}) {
  let query = supabase.from('asignaciones_personal').select('*').order('fecha_desde', { ascending: true });
  if (personaId) query = query.eq('persona_id', personaId);
  if (proyectoId) query = query.eq('proyecto_id', proyectoId);
  if (desde) query = query.gte('fecha_hasta', desde);  // asignaciones que terminan después o en "desde"
  if (hasta) query = query.lte('fecha_desde', hasta);  // que empiezan antes o en "hasta"
  const { data, error } = await query;
  if (error) { console.warn('listarAsignaciones:', error.message); return []; }
  return (data || []).map(a => ({
    id: a.id,
    personaId: a.persona_id,
    proyectoId: a.proyecto_id,
    areaId: a.area_id || null,
    fechaDesde: a.fecha_desde,
    fechaHasta: a.fecha_hasta,
    rol: a.rol || 'maestro',
    estado: a.estado || 'planificada',
    notas: a.notas || '',
    creadoPorId: a.creado_por_id,
    createdAt: a.created_at,
    updatedAt: a.updated_at,
  }));
}

export async function crearAsignacion(a) {
  const id = 'asig_' + Date.now() + Math.random().toString(36).slice(2, 7);
  const { error } = await supabase.from('asignaciones_personal').insert({
    id,
    persona_id: a.personaId,
    proyecto_id: a.proyectoId,
    area_id: a.areaId || null,
    fecha_desde: a.fechaDesde,
    fecha_hasta: a.fechaHasta,
    rol: a.rol || 'maestro',
    estado: a.estado || 'planificada',
    notas: a.notas || null,
    creado_por_id: a.creadoPorId || null,
  });
  if (error) throw error;

  // Audit
  const ctx = getAuditContext();
  registrarAudit({
    usuarioId: a.creadoPorId || ctx.usuarioId,
    usuarioNombre: ctx.usuarioNombre,
    accion: 'asignacion.creada',
    recursoTipo: 'asignacion',
    recursoId: id,
    datosDespues: { personaId: a.personaId, proyectoId: a.proyectoId, fechaDesde: a.fechaDesde, fechaHasta: a.fechaHasta, rol: a.rol },
    severidad: 'info',
  });
  return id;
}

export async function actualizarAsignacion(id, campos) {
  const { data: antes } = await supabase.from('asignaciones_personal').select('*').eq('id', id).single();
  const payload = {};
  if (campos.personaId !== undefined) payload.persona_id = campos.personaId;
  if (campos.proyectoId !== undefined) payload.proyecto_id = campos.proyectoId;
  if (campos.areaId !== undefined) payload.area_id = campos.areaId || null;
  if (campos.fechaDesde !== undefined) payload.fecha_desde = campos.fechaDesde;
  if (campos.fechaHasta !== undefined) payload.fecha_hasta = campos.fechaHasta;
  if (campos.rol !== undefined) payload.rol = campos.rol;
  if (campos.estado !== undefined) payload.estado = campos.estado;
  if (campos.notas !== undefined) payload.notas = campos.notas || null;
  payload.updated_at = new Date().toISOString();

  const { error } = await supabase.from('asignaciones_personal').update(payload).eq('id', id);
  if (error) throw error;

  const ctx = getAuditContext();
  registrarAudit({
    usuarioId: ctx.usuarioId,
    usuarioNombre: ctx.usuarioNombre,
    accion: 'asignacion.editada',
    recursoTipo: 'asignacion',
    recursoId: id,
    datosAntes: antes,
    datosDespues: campos,
    severidad: 'info',
  });
}

export async function eliminarAsignacion(id) {
  const { data: antes } = await supabase.from('asignaciones_personal').select('*').eq('id', id).single();
  const { error } = await supabase.from('asignaciones_personal').delete().eq('id', id);
  if (error) throw error;
  const ctx = getAuditContext();
  registrarAudit({
    usuarioId: ctx.usuarioId,
    usuarioNombre: ctx.usuarioNombre,
    accion: 'asignacion.eliminada',
    recursoTipo: 'asignacion',
    recursoId: id,
    datosAntes: antes,
    severidad: 'warning',
  });
}

// Detectar conflictos: otras asignaciones que solapen fechas
export async function detectarConflictosAsignacion(personaId, fechaDesde, fechaHasta, excluirId = null) {
  let query = supabase.from('asignaciones_personal').select('*')
    .eq('persona_id', personaId)
    .neq('estado', 'cancelada')
    .lte('fecha_desde', fechaHasta)
    .gte('fecha_hasta', fechaDesde);
  if (excluirId) query = query.neq('id', excluirId);
  const { data } = await query;
  return data || [];
}

// ============================================================
// CAJA CHICA + DIETA (módulo nuevo v8.12)
// ============================================================
// Tabla `caja_chica_movimientos` con tipos: entrega | gasto_factura | dieta | ajuste
// Vista `caja_chica_saldos` para balances rápidos.

const cajaChicaRowToObj = (m) => ({
  id: m.id,
  personaId: m.persona_id,
  proyectoId: m.proyecto_id || null,
  fecha: m.fecha,
  tipo: m.tipo,
  monto: Number(m.monto || 0),
  signoAjuste: m.signo_ajuste != null ? Number(m.signo_ajuste) : 1,
  // foto_path = path en bucket de Storage. La URL firmada se obtiene con
  // obtenerUrlFirmadaFotoFactura(path) cuando se quiera mostrar.
  fotoPath: m.foto_path || null,
  tieneFoto: !!m.foto_path,
  proveedor: m.proveedor || null,
  rnc: m.rnc || null,
  concepto: m.concepto || null,
  datosIA: m.datos_ia || {},
  status: m.status,
  motivoRechazo: m.motivo_rechazo || null,
  aprobadoPorId: m.aprobado_por_id || null,
  aprobadoAt: m.aprobado_at || null,
  creadoPorId: m.creado_por_id || null,
  createdAt: m.created_at,
  rotacionGrados: m.rotacion_grados ?? 0, // v8.17.15: rotación persistente de foto
  empresaReceptora: m.empresa_receptora || null, // v8.17.25: 'super_techos' | 'prouco' | null (sin factura)
  // v8.17.29: si el movimiento descuenta de partida (dieta/hospedaje) y sub-tipo (desayuno/comida/cena/hotel)
  aplicaA: m.aplica_a || null,
  subTipo: m.sub_tipo || null,
  // v8.17.56: audit log embebido
  historialCambios: Array.isArray(m.historial_cambios) ? m.historial_cambios : [],
});

const SELECT_CAJA = 'id, persona_id, proyecto_id, fecha, tipo, monto, signo_ajuste, foto_path, proveedor, rnc, concepto, datos_ia, status, motivo_rechazo, aprobado_por_id, aprobado_at, creado_por_id, created_at, rotacion_grados, empresa_receptora, aplica_a, sub_tipo, historial_cambios';
const BUCKET_CAJA = 'caja-chica-facturas';

// Listar movimientos con filtros opcionales.
export async function listarMovimientosCajaChica({
  personaId = null, proyectoId = null, status = null, tipo = null, fechaDesde = null, fechaHasta = null,
  // v8.17.73: filtro por RNC del proveedor — usado en la vista de detalle de proveedor.
  // Filtra por igualdad exacta del campo `rnc`; pasa el RNC ya formateado (ej: '130-77433-1').
  rnc = null,
  // v8.27.26: ordenar por 'fecha' (default, para reportes/cuadre/export por período) o
  // por 'created_at' (fecha de SUBIDA) en las vistas de navegación — así una factura
  // con la fecha mal leída por la IA (año viejo) no se hunde y aparece arriba al subirla.
  ordenarPor = 'fecha',
} = {}) {
  const colOrden = ordenarPor === 'created_at' ? 'created_at' : 'fecha';
  // v8.27.82: Supabase/PostgREST corta en 1,000 filas por defecto. La "Gestión
  // global" ya pasó de 1,000 movimientos, así que el histórico (KPIs, por proyecto,
  // etc.) salía CORTADO a los 1,000 más recientes. Paginamos en lotes de 1,000 para
  // traer TODO. Las llamadas con filtro (persona/proyecto) casi siempre caben en un
  // solo lote, así que no cambia su costo.
  const PAGE = 1000;
  const todos = [];
  for (let desde = 0; ; desde += PAGE) {
    let q = supabase.from('caja_chica_movimientos').select(SELECT_CAJA).order(colOrden, { ascending: false });
    if (personaId) q = q.eq('persona_id', personaId);
    if (proyectoId) q = q.eq('proyecto_id', proyectoId);
    if (status) q = q.eq('status', status);
    if (tipo) q = q.eq('tipo', tipo);
    if (fechaDesde) q = q.gte('fecha', fechaDesde);
    if (fechaHasta) q = q.lte('fecha', fechaHasta);
    if (rnc) q = q.eq('rnc', rnc);
    const { data, error } = await q.range(desde, desde + PAGE - 1);
    if (error) throw error;
    const lote = data || [];
    todos.push(...lote);
    if (lote.length < PAGE) break; // último lote
  }
  return todos.map(cajaChicaRowToObj);
}

// Crea un movimiento. Para gasto_factura con foto, pasa fotoBlob (Blob) o
// fotoDataUrl (string base64); el helper sube a Storage y guarda foto_path.
// v8.25.41: busca un gasto existente con el mismo NCF (para no duplicar la factura).
// Ignora los rechazados (su NCF se puede volver a usar). Devuelve el mov o null.
export async function buscarGastoConNcf(ncf, excluirId = null) {
  const n = (ncf || '').trim();
  if (!n) return null;
  let q = supabase.from('caja_chica_movimientos')
    .select('id, fecha, monto, proveedor, persona_id, status')
    .eq('datos_ia->>ncf', n)
    .neq('status', 'rechazado')
    .limit(1);
  if (excluirId) q = q.neq('id', excluirId);
  const { data, error } = await q;
  if (error) { console.warn('buscarGastoConNcf:', error.message); return null; }
  return (data && data[0]) || null;
}

export async function crearMovimientoCajaChica(mov) {
  // v8.25.41: NCF duplicado → la misma factura subida dos veces duplica el gasto.
  // Se valida ANTES de subir la foto para no dejar archivos huérfanos.
  const ncfNuevo = (mov.datosIA?.ncf || '').trim();
  if (mov.tipo === 'gasto_factura' && ncfNuevo && !mov.datosIA?.sin_factura) {
    const dup = await buscarGastoConNcf(ncfNuevo, mov.id || null);
    if (dup) {
      const err = new Error(`Ya hay un gasto registrado con el NCF ${ncfNuevo} (del ${dup.fecha}, RD$${new Intl.NumberFormat('es-DO').format(dup.monto)}). No se puede duplicar la factura.`);
      err.code = 'NCF_DUPLICADO';
      throw err;
    }
  }
  // v8.19.11: defensa en profundidad — para tipo='ajuste' el caller DEBE
  // pasar signoAjuste explícitamente (-1 = resta, +1 = suma). Sin esto
  // se grababa con default +1 y los gastos sin factura sumaban al saldo
  // en lugar de restar (bug histórico de 169 movs, RD$248,089).
  if (mov.tipo === 'ajuste') {
    const s = Number(mov.signoAjuste);
    if (s !== -1 && s !== 1) {
      throw new Error(
        'crearMovimientoCajaChica: tipo=\"ajuste\" requiere signoAjuste explícito (-1 o +1). ' +
        'Para gastos sin factura usa tipo=\"gasto_factura\" con datosIA.sin_factura=true.'
      );
    }
  }
  const id = mov.id || ('cc_' + Date.now() + Math.random().toString(36).slice(2, 6));
  let fotoPath = mov.fotoPath || null;

  // Si vino una imagen nueva, subirla a Storage primero.
  if (!fotoPath && (mov.fotoBlob || mov.fotoDataUrl)) {
    fotoPath = await subirFotoFacturaStorage({
      blobOrDataUrl: mov.fotoBlob || mov.fotoDataUrl,
      personaId: mov.personaId,
      fecha: mov.fecha || new Date().toISOString().split('T')[0],
      movId: id,
    });
  }

  const row = {
    id,
    persona_id: mov.personaId,
    proyecto_id: mov.proyectoId || null,
    fecha: mov.fecha || new Date().toISOString().split('T')[0],
    tipo: mov.tipo,
    monto: mov.monto,
    signo_ajuste: mov.signoAjuste != null ? mov.signoAjuste : 1,
    foto_path: fotoPath,
    proveedor: mov.proveedor || null,
    rnc: mov.rnc || null,
    concepto: mov.concepto || null,
    datos_ia: mov.datosIA || {},
    status: mov.status || (mov.tipo === 'entrega' ? 'aprobado' : 'pendiente_revision'),
    aprobado_por_id: mov.aprobadoPorId || null,
    aprobado_at: mov.status === 'aprobado' ? new Date().toISOString() : null,
    creado_por_id: mov.creadoPorId || null,
    empresa_receptora: mov.empresaReceptora || null, // v8.17.25
    // v8.17.29: si descuenta de presupuesto de dieta/hospedaje y a qué sub-tipo aplica.
    aplica_a: mov.aplicaA || null,
    sub_tipo: mov.subTipo || null,
  };
  const { data, error } = await supabase.from('caja_chica_movimientos').insert(row).select(SELECT_CAJA).single();
  if (error) throw error;
  return cajaChicaRowToObj(data);
}

// Aprobar / rechazar. Cuando se aprueba un gasto_factura con RNC, hacemos
// upsert en caja_chica_proveedores para que la AI tenga memoria en futuras facturas.
export async function actualizarStatusMovimientoCajaChica(id, { status, motivoRechazo = null, aprobadoPorId = null, aprobadoPorNombre = null }) {
  // v8.27.16: gate de control fiscal — no se puede APROBAR un gasto_factura cuyo
  // RNC o NCF/e-CF esté PRESENTE pero mal formado. (Un campo vacío no bloquea: hay
  // gastos en efectivo sin comprobante.) Defensa en servidor, además de la UI.
  if (status === 'aprobado') {
    const { data: m } = await supabase.from('caja_chica_movimientos')
      .select('tipo, rnc, datos_ia').eq('id', id).single();
    const esFactura = m?.tipo === 'gasto_factura' && !m?.datos_ia?.sin_factura;
    if (esFactura) {
      const v = validarFacturaFiscal({ rnc: m.rnc, ncf: m.datos_ia?.ncf });
      if (!v.ok) {
        const err = new Error('No se puede aprobar: ' + v.errores.map(e => `${e.campo} — ${e.mensaje}`).join('; ') + '. Corrige el dato antes de aprobar.');
        err.code = 'VALIDACION_FISCAL';
        throw err;
      }
    }
  }
  const updates = {
    status,
    motivo_rechazo: status === 'rechazado' ? motivoRechazo : null,
    aprobado_por_id: status === 'aprobado' ? aprobadoPorId : null,
    aprobado_at: status === 'aprobado' ? new Date().toISOString() : null,
  };

  // v8.17.56: registrar cambio de status en historial.
  try {
    const { data: prev } = await supabase
      .from('caja_chica_movimientos')
      .select('status, historial_cambios')
      .eq('id', id)
      .single();
    if (prev && prev.status !== status && aprobadoPorId) {
      const hist = Array.isArray(prev.historial_cambios) ? prev.historial_cambios : [];
      updates.historial_cambios = [
        ...hist,
        {
          fecha: new Date().toISOString(),
          usuarioId: aprobadoPorId,
          usuarioNombre: aprobadoPorNombre || aprobadoPorId,
          campo: 'Status',
          campoKey: 'status',
          antes: prev.status,
          despues: status,
          ...(status === 'rechazado' && motivoRechazo ? { motivoRechazo } : {}),
        },
      ];
    }
  } catch (e) {
    console.warn('No se pudo registrar historial de status:', e?.message);
  }

  const { error } = await supabase.from('caja_chica_movimientos').update(updates).eq('id', id);
  if (error) throw error;

  // Memoria de proveedores: solo cuando se aprueba un gasto_factura con RNC.
  if (status === 'aprobado') {
    try {
      const { data: mov } = await supabase.from('caja_chica_movimientos')
        .select('tipo, rnc, proveedor, monto, fecha, datos_ia')
        .eq('id', id).single();
      if (mov?.tipo === 'gasto_factura' && mov.rnc) {
        await upsertProveedorCajaChica({
          rnc: mov.rnc,
          nombre: mov.proveedor || mov.rnc,
          categoria: mov.datos_ia?.categoria_sugerida || null,
          monto: Number(mov.monto || 0),
          fecha: mov.fecha,
        });
      }
    } catch (e) {
      console.warn('upsertProveedorCajaChica falló (no bloquea aprobación):', e?.message);
    }
  }
}

// Editar campos de un movimiento. Útil cuando el maestro corrige datos que la
// AI extrajo mal, o cuando admin edita después de aprobado.
// Si pasas `usuarioId` y `usuarioNombre`, se registran los cambios diff-style
// en `historial_cambios` (audit log v8.17.56).
export async function actualizarMovimientoCajaChica(id, campos, audit = null) {
  // Mapeo campoJS → { col, label }
  const MAPA = {
    fecha:            { col: 'fecha',              label: 'Fecha' },
    monto:            { col: 'monto',              label: 'Monto' },
    proyectoId:       { col: 'proyecto_id',        label: 'Proyecto' },
    proveedor:        { col: 'proveedor',          label: 'Proveedor' },
    rnc:              { col: 'rnc',                label: 'RNC' },
    concepto:         { col: 'concepto',           label: 'Concepto' },
    empresaReceptora: { col: 'empresa_receptora',  label: 'Empresa receptora' },
    aplicaA:          { col: 'aplica_a',           label: 'Aplica a' },
    subTipo:          { col: 'sub_tipo',           label: 'Sub-tipo' },
  };

  const updates = {};
  for (const [key, def] of Object.entries(MAPA)) {
    if (campos[key] === undefined) continue;
    let val = campos[key];
    // Normalizar strings vacíos a null para campos opcionales
    if (typeof val === 'string' && val === '' && key !== 'fecha') val = null;
    updates[def.col] = val;
  }
  // datosIA tiene tratamiento aparte (no diff fino, solo persiste)
  if (campos.datosIA !== undefined) updates.datos_ia = campos.datosIA;

  if (Object.keys(updates).length === 0) return;

  // Si nos dieron audit info, comparar con valores previos antes de actualizar.
  let entradasHistorial = [];
  if (audit?.usuarioId) {
    const cols = Object.keys(updates).filter(c => c !== 'datos_ia');
    if (cols.length > 0) {
      const { data: prev } = await supabase
        .from('caja_chica_movimientos')
        .select(cols.join(',') + ', historial_cambios')
        .eq('id', id)
        .single();
      const ahora = new Date().toISOString();
      for (const [key, def] of Object.entries(MAPA)) {
        if (campos[key] === undefined) continue;
        const antes = prev?.[def.col];
        const despues = updates[def.col];
        // Comparar con strict equality (null != ''); skip si son iguales.
        const antesNorm = antes ?? null;
        const despuesNorm = despues ?? null;
        if (antesNorm === despuesNorm) continue;
        // Para monto, comparar como número
        if (key === 'monto' && Number(antesNorm) === Number(despuesNorm)) continue;
        entradasHistorial.push({
          fecha: ahora,
          usuarioId: audit.usuarioId,
          usuarioNombre: audit.usuarioNombre || audit.usuarioId,
          campo: def.label,
          campoKey: key,
          antes: antesNorm,
          despues: despuesNorm,
        });
      }
      if (entradasHistorial.length > 0) {
        const hist = Array.isArray(prev?.historial_cambios) ? prev.historial_cambios : [];
        updates.historial_cambios = [...hist, ...entradasHistorial];
      }
    }
  }

  const { error } = await supabase.from('caja_chica_movimientos').update(updates).eq('id', id);
  if (error) throw error;
}

// v8.17.70: Marca un movimiento de tipo gasto_factura como "sin factura"
// (compra informal sin comprobante fiscal). Limpia proveedor y RNC (porque
// dejan de tener sentido), pone datosIA.sin_factura=true y limpia NCF.
// Esto libera la validación al aprobar (RNC ya no es requerido) y deja el
// banner correcto en el modal.
// El cambio queda en historial_cambios si nos pasan audit.
export async function marcarMovimientoSinFactura(id, audit = null) {
  const { data: prev, error: errSel } = await supabase
    .from('caja_chica_movimientos')
    .select('proveedor, rnc, datos_ia, historial_cambios')
    .eq('id', id)
    .single();
  if (errSel) throw errSel;

  const datosIAprev = prev?.datos_ia || {};
  // Ya estaba marcado: no-op.
  if (datosIAprev.sin_factura === true) return;

  const datosIA = { ...datosIAprev, sin_factura: true };
  if ('ncf' in datosIA) datosIA.ncf = null;

  const updates = {
    proveedor: null,
    rnc: null,
    datos_ia: datosIA,
  };

  if (audit?.usuarioId) {
    const hist = Array.isArray(prev?.historial_cambios) ? prev.historial_cambios : [];
    const ahora = new Date().toISOString();
    hist.push({
      fecha: ahora,
      usuarioId: audit.usuarioId,
      usuarioNombre: audit.usuarioNombre || audit.usuarioId,
      campo: 'Tipo de gasto',
      campoKey: 'sinFactura',
      antes: 'Con factura',
      despues: 'Sin factura (compra informal)',
    });
    updates.historial_cambios = hist;
  }

  const { error } = await supabase.from('caja_chica_movimientos').update(updates).eq('id', id);
  if (error) throw error;
}

export async function eliminarMovimientoCajaChica(id) {
  // Eliminar también la foto del bucket si existe.
  const { data: mov } = await supabase.from('caja_chica_movimientos').select('foto_path').eq('id', id).single();
  const { error } = await supabase.from('caja_chica_movimientos').delete().eq('id', id);
  if (error) throw error;
  if (mov?.foto_path) {
    try { await eliminarFotoFacturaStorage(mov.foto_path); }
    catch (e) { console.warn('No se pudo eliminar foto de Storage:', e?.message); }
  }
}

// Saldos por persona desde la vista `caja_chica_saldos`.
// Si pasas personaId, devuelve uno; sin él, devuelve un map { personaId: saldo }.
export async function obtenerSaldoCajaChica(personaId = null) {
  let q = supabase.from('caja_chica_saldos').select('*');
  if (personaId) q = q.eq('persona_id', personaId);
  const { data, error } = await q;
  if (error) throw error;
  const rows = (data || []).map(r => ({
    personaId: r.persona_id,
    saldo: Number(r.saldo || 0),
    saldoProyectado: Number(r.saldo_proyectado || 0),
    pendientes: Number(r.pendientes || 0),
    ultimoMovimientoFecha: r.ultimo_movimiento_fecha || null,
  }));
  if (personaId) return rows[0] || { personaId, saldo: 0, saldoProyectado: 0, pendientes: 0, ultimoMovimientoFecha: null };
  const map = {};
  rows.forEach(r => { map[r.personaId] = r; });
  return map;
}

// Devuelve URL firmada (1h) para ver la foto del movimiento. null si no tiene foto.
export async function obtenerFotoFacturaCajaChica(id) {
  const { data, error } = await supabase.from('caja_chica_movimientos').select('foto_path').eq('id', id).single();
  if (error) throw error;
  if (!data?.foto_path) return null;
  return await obtenerUrlFirmadaFotoFactura(data.foto_path);
}

// ============================================================
// CAJA CHICA — Storage de fotos
// ============================================================
// Path: {año}/{mes}/{personaId}/{fecha}_{movId}.{ext}
// Esto facilita el browsing en Supabase Storage UI por año/mes y por persona.

const dataUrlToBlob = (dataUrl) => {
  const m = String(dataUrl).match(/^data:([^;]+);base64,(.+)$/);
  if (!m) return null;
  const mime = m[1];
  const bytes = atob(m[2]);
  const arr = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) arr[i] = bytes.charCodeAt(i);
  return new Blob([arr], { type: mime });
};

const extFromMime = (mime) => {
  if (mime === 'image/jpeg') return 'jpg';
  if (mime === 'image/png') return 'png';
  if (mime === 'image/webp') return 'webp';
  if (mime === 'image/gif') return 'gif';
  return 'jpg';
};

// Sube una foto al bucket. Devuelve el path guardado.
// Acepta Blob o dataURL base64.
export async function subirFotoFacturaStorage({ blobOrDataUrl, personaId, fecha, movId }) {
  let blob = blobOrDataUrl;
  if (typeof blobOrDataUrl === 'string') {
    blob = dataUrlToBlob(blobOrDataUrl);
    if (!blob) throw new Error('dataURL inválido');
  }
  if (!(blob instanceof Blob)) throw new Error('Foto no es Blob ni dataURL');

  // fecha formato YYYY-MM-DD → año, mes
  const [anio, mes] = (fecha || new Date().toISOString().split('T')[0]).split('-');
  const ext = extFromMime(blob.type);
  const path = `${anio}/${mes}/${personaId}/${fecha}_${movId}.${ext}`;

  const { error } = await supabase.storage.from(BUCKET_CAJA).upload(path, blob, {
    contentType: blob.type || 'image/jpeg',
    upsert: false,
  });
  if (error) throw error;
  return path;
}

// URL firmada por defecto 1 hora.
export async function obtenerUrlFirmadaFotoFactura(path, expiraSegundos = 3600) {
  if (!path) return null;
  const { data, error } = await supabase.storage.from(BUCKET_CAJA).createSignedUrl(path, expiraSegundos);
  if (error) throw error;
  return data?.signedUrl || null;
}

// Eliminar foto del bucket (lo llamamos al eliminar el movimiento).
export async function eliminarFotoFacturaStorage(path) {
  if (!path) return;
  await supabase.storage.from(BUCKET_CAJA).remove([path]);
}

// ============================================================
// v8.27.36: FACTURAS ODOO — captura de facturas de gasto para exportar a Odoo.
// Lily sube foto → IA extrae → revisa → guarda. Admin exporta a Odoo (CSV + fotos).
// ============================================================
const BUCKET_FACTURAS = 'facturas-odoo';

export async function subirFotoFacturaOdoo({ blobOrDataUrl, id, fecha }) {
  let blob = blobOrDataUrl;
  if (typeof blobOrDataUrl === 'string') {
    blob = dataUrlToBlob(blobOrDataUrl);
    if (!blob) throw new Error('dataURL inválido');
  }
  if (!(blob instanceof Blob)) throw new Error('Foto no es Blob ni dataURL');
  const [anio, mes] = (fecha || new Date().toISOString().split('T')[0]).split('-');
  const ext = extFromMime(blob.type);
  const path = `${anio}/${mes}/${id}.${ext}`;
  const { error } = await supabase.storage.from(BUCKET_FACTURAS).upload(path, blob, {
    contentType: blob.type || 'image/jpeg', upsert: true,
  });
  if (error) throw error;
  return path;
}

export async function obtenerUrlFirmadaFacturaOdoo(path, expiraSegundos = 3600) {
  if (!path) return null;
  const { data, error } = await supabase.storage.from(BUCKET_FACTURAS).createSignedUrl(path, expiraSegundos);
  if (error) throw error;
  return data?.signedUrl || null;
}

function mapFacturaOdooRow(r) {
  return {
    id: r.id, empresa: r.empresa, proveedor: r.proveedor, rnc: r.rnc,
    tipoNcf: r.tipo_ncf, ncf: r.ncf, fecha: r.fecha, concepto: r.concepto,
    monto: r.monto != null ? Number(r.monto) : 0,
    itbis: r.itbis != null ? Number(r.itbis) : null,
    itbisModo: r.itbis_modo || 'aparte',
    reembolsable: !!r.reembolsable,
    subtotal: r.subtotal != null ? Number(r.subtotal) : null,
    cuentaGasto: r.cuenta_gasto || null,
    cuentaAnalitica: r.cuenta_analitica || '', // v8.27.40
    moneda: r.moneda || 'DOP', // v8.27.42
    fotoPath: r.foto_path, datosIA: r.datos_ia || null,
    estado: r.estado || 'borrador', exportadaAt: r.exportada_at,
    odooMoveId: r.odoo_move_id || null, verificadaOdooAt: r.verificada_odoo_at || null, // v8.27.61
    fotoOdooAt: r.foto_odoo_at || null, // v8.27.62: foto ya adjuntada en Odoo
    creadoPorId: r.creado_por_id, creadoPorNombre: r.creado_por_nombre,
    createdAt: r.created_at,
  };
}

export async function listarFacturasOdoo({ estado = null } = {}) {
  let q = supabase.from('facturas_odoo').select('*').order('created_at', { ascending: false });
  if (estado) q = q.eq('estado', estado);
  const { data, error } = await q;
  if (error) { console.warn('listarFacturasOdoo:', error.message); return []; }
  return (data || []).map(mapFacturaOdooRow);
}

export async function crearFacturaOdoo(f) {
  const id = f.id || ('fac_' + Date.now() + Math.random().toString(36).slice(2, 7));
  let fotoPath = f.fotoPath || null;
  if (f.fotoDataUrl) fotoPath = await subirFotoFacturaOdoo({ blobOrDataUrl: f.fotoDataUrl, id, fecha: f.fecha });
  const row = {
    id, empresa: f.empresa || null, proveedor: f.proveedor || null, rnc: f.rnc || null,
    tipo_ncf: f.tipoNcf || null, ncf: f.ncf || null, fecha: f.fecha || null,
    concepto: f.concepto || null, monto: Number(f.monto) || 0,
    itbis: f.itbis != null && f.itbis !== '' ? Number(f.itbis) : null,
    itbis_modo: f.itbisModo || 'aparte',
    reembolsable: !!f.reembolsable,
    subtotal: f.subtotal != null && f.subtotal !== '' ? Number(f.subtotal) : null,
    cuenta_gasto: f.cuentaGasto || null,
    cuenta_analitica: f.cuentaAnalitica || null, // v8.27.40: número azul = proyecto para Odoo
    moneda: f.moneda || 'DOP', // v8.27.42: DOP | USD | EUR (Odoo la necesita)
    foto_path: fotoPath, datos_ia: f.datosIA || null,
    estado: f.estado || 'borrador',
    creado_por_id: f.creadoPorId || null, creado_por_nombre: f.creadoPorNombre || null,
  };
  const { data, error } = await supabase.from('facturas_odoo').insert(row).select('*').single();
  if (error) throw error;
  return mapFacturaOdooRow(data);
}

export async function actualizarFacturaOdoo(id, campos) {
  const u = { updated_at: new Date().toISOString() };
  const map = {
    empresa: 'empresa', proveedor: 'proveedor', rnc: 'rnc', tipoNcf: 'tipo_ncf',
    ncf: 'ncf', fecha: 'fecha', concepto: 'concepto', monto: 'monto', itbis: 'itbis',
    itbisModo: 'itbis_modo', reembolsable: 'reembolsable', subtotal: 'subtotal', cuentaGasto: 'cuenta_gasto',
    cuentaAnalitica: 'cuenta_analitica', // v8.27.40
    moneda: 'moneda', // v8.27.42
    estado: 'estado', datosIA: 'datos_ia',
    odooMoveId: 'odoo_move_id', verificadaOdooAt: 'verificada_odoo_at', // v8.27.61
    fotoOdooAt: 'foto_odoo_at', // v8.27.62
  };
  for (const [k, col] of Object.entries(map)) if (campos[k] !== undefined) u[col] = campos[k];
  if (campos.fotoDataUrl) u.foto_path = await subirFotoFacturaOdoo({ blobOrDataUrl: campos.fotoDataUrl, id, fecha: campos.fecha });
  const { data, error } = await supabase.from('facturas_odoo').update(u).eq('id', id).select('*').single();
  if (error) throw error;
  return mapFacturaOdooRow(data);
}

export async function eliminarFacturaOdoo(id) {
  const { data } = await supabase.from('facturas_odoo').select('foto_path').eq('id', id).single();
  if (data?.foto_path) await supabase.storage.from(BUCKET_FACTURAS).remove([data.foto_path]).catch(() => {});
  const { error } = await supabase.from('facturas_odoo').delete().eq('id', id);
  if (error) throw error;
}

export async function marcarFacturasOdooExportadas(ids) {
  if (!ids || !ids.length) return;
  const { error } = await supabase.from('facturas_odoo')
    .update({ estado: 'exportada', exportada_at: new Date().toISOString() }).in('id', ids);
  if (error) throw error;
}

// ============================================================
// v8.27.38: VEHÍCULOS (flota) — datos + docs (matrícula, seguro).
// ============================================================
const BUCKET_VEHICULOS = 'vehiculos-docs';

const vehiculoRowToObj = (r) => ({
  id: r.id, marca: r.marca, modelo: r.modelo,
  anio: r.anio != null ? Number(r.anio) : null,
  color: r.color, chasis: r.chasis, placa: r.placa,
  matriculaPath: r.matricula_path, seguroPath: r.seguro_path,
  seguroAseguradora: r.seguro_aseguradora, seguroVence: r.seguro_vence,
  empresa: r.empresa, notas: r.notas, activo: r.activo !== false,
  // v8.33.0: ficha completa + responsable
  responsableId: r.responsable_id || null, tipo: r.tipo || '',
  capacidadCargaKg: r.capacidad_carga_kg != null ? Number(r.capacidad_carga_kg) : null,
  combustible: r.combustible || '', odometroKm: r.odometro_km != null ? Number(r.odometro_km) : null,
  odometroFecha: r.odometro_fecha || null, matriculaVence: r.matricula_vence || null,
  revisionVence: r.revision_vence || null, tagPeaje: r.tag_peaje || '',
  estadoOperativo: r.estado_operativo || 'activo',
  esParticular: r.es_particular === true, // v8.50.1: carro personal de un empleado
  proximoMantKm: r.proximo_mant_km != null ? Number(r.proximo_mant_km) : null,
  proximoMantFecha: r.proximo_mant_fecha || null,
  gpsUrl: r.gps_url || '', // v8.27.85: enlace de rastreo (Pressto)
  gpsDeviceId: r.gps_device_id ?? null, // v8.43.0: unidad GPS (posición en vivo)
  garantiaVence: r.garantia_vence || null, garantiaKm: r.garantia_km ?? null, // v8.44.0
  garantiaCasa: r.garantia_casa || '', garantiaNotas: r.garantia_notas || '',
  createdAt: r.created_at, updatedAt: r.updated_at,
});

export async function listarVehiculos({ soloActivos = false } = {}) {
  try {
    let q = supabase.from('vehiculos').select('*').order('marca');
    if (soloActivos) q = q.eq('activo', true);
    const { data, error } = await q;
    if (error) throw error;
    return (data || []).map(vehiculoRowToObj);
  } catch (e) { console.warn('listarVehiculos fallback:', e?.message); return []; }
}

// Sube un documento (matrícula/seguro) del vehículo. file = File/Blob (PDF o imagen).
export async function subirDocVehiculo({ file, vehiculoId, tipo }) {
  if (!(file instanceof Blob)) throw new Error('file debe ser File o Blob');
  const ext = extFromMime(file.type) || 'bin';
  const path = `${vehiculoId}/${tipo}_${Date.now()}.${ext}`;
  const { error } = await supabase.storage.from(BUCKET_VEHICULOS).upload(path, file, {
    contentType: file.type || 'application/octet-stream', upsert: true,
  });
  if (error) throw error;
  return path;
}

export async function obtenerUrlDocVehiculo(path, expiraSegundos = 3600) {
  if (!path) return null;
  const { data, error } = await supabase.storage.from(BUCKET_VEHICULOS).createSignedUrl(path, expiraSegundos);
  if (error) throw error;
  return data?.signedUrl || null;
}

export async function crearVehiculo(v) {
  const id = v.id || ('veh_' + Date.now() + Math.random().toString(36).slice(2, 6));
  const row = {
    id, marca: v.marca || null, modelo: v.modelo || null,
    anio: v.anio ? Number(v.anio) : null, color: v.color || null,
    chasis: v.chasis || null, placa: v.placa || null,
    matricula_path: v.matriculaPath || null, seguro_path: v.seguroPath || null,
    seguro_aseguradora: v.seguroAseguradora || null, seguro_vence: v.seguroVence || null,
    empresa: v.empresa || null, notas: v.notas || null, activo: v.activo !== false,
    // v8.33.0
    responsable_id: v.responsableId || null, tipo: v.tipo || null,
    capacidad_carga_kg: v.capacidadCargaKg ? Number(v.capacidadCargaKg) : null,
    combustible: v.combustible || null,
    odometro_km: v.odometroKm ? Number(v.odometroKm) : null,
    odometro_fecha: v.odometroFecha || null,
    matricula_vence: v.matriculaVence || null, revision_vence: v.revisionVence || null,
    tag_peaje: v.tagPeaje || null, estado_operativo: v.estadoOperativo || 'activo',
    proximo_mant_km: v.proximoMantKm ? Number(v.proximoMantKm) : null,
    proximo_mant_fecha: v.proximoMantFecha || null,
    gps_url: v.gpsUrl || null,
    gps_device_id: v.gpsDeviceId ? Number(v.gpsDeviceId) : null, // v8.43.0
    garantia_vence: v.garantiaVence || null, garantia_km: v.garantiaKm ? Number(v.garantiaKm) : null, // v8.44.0
    garantia_casa: v.garantiaCasa || null, garantia_notas: v.garantiaNotas || null,
    es_particular: v.esParticular === true, // v8.50.1
  };
  const { data, error } = await supabase.from('vehiculos').insert(row).select('*').single();
  if (error) throw error;
  return vehiculoRowToObj(data);
}

export async function actualizarVehiculo(id, campos) {
  const u = { updated_at: new Date().toISOString() };
  const map = {
    marca: 'marca', modelo: 'modelo', anio: 'anio', color: 'color', chasis: 'chasis',
    placa: 'placa', matriculaPath: 'matricula_path', seguroPath: 'seguro_path',
    seguroAseguradora: 'seguro_aseguradora', seguroVence: 'seguro_vence',
    empresa: 'empresa', notas: 'notas', activo: 'activo',
    // v8.33.0
    responsableId: 'responsable_id', tipo: 'tipo', capacidadCargaKg: 'capacidad_carga_kg',
    combustible: 'combustible', odometroKm: 'odometro_km', odometroFecha: 'odometro_fecha',
    matriculaVence: 'matricula_vence', revisionVence: 'revision_vence', tagPeaje: 'tag_peaje',
    estadoOperativo: 'estado_operativo', proximoMantKm: 'proximo_mant_km', proximoMantFecha: 'proximo_mant_fecha',
    esParticular: 'es_particular', // v8.50.1
    gpsUrl: 'gps_url', gpsDeviceId: 'gps_device_id', // v8.43.0
    garantiaVence: 'garantia_vence', garantiaKm: 'garantia_km', garantiaCasa: 'garantia_casa', garantiaNotas: 'garantia_notas', // v8.44.0
  };
  for (const [k, col] of Object.entries(map)) {
    if (campos[k] === undefined) continue;
    if (k === 'anio') u[col] = campos[k] ? Number(campos[k]) : null;
    else if (k === 'seguroVence') u[col] = campos[k] || null;
    else if (k === 'activo') u[col] = !!campos[k];
    else u[col] = campos[k] || null;
  }
  const { data, error } = await supabase.from('vehiculos').update(u).eq('id', id).select('*').single();
  if (error) throw error;
  return vehiculoRowToObj(data);
}

export async function eliminarVehiculo(id) {
  const { data } = await supabase.from('vehiculos').select('matricula_path, seguro_path').eq('id', id).single();
  const paths = [data?.matricula_path, data?.seguro_path].filter(Boolean);
  if (paths.length) await supabase.storage.from(BUCKET_VEHICULOS).remove(paths).catch(() => {});
  const { error } = await supabase.from('vehiculos').delete().eq('id', id);
  if (error) throw error;
}

// ============================================================
// v8.35.2: Licencia de conducir del chofer (persona). Vive en la persona
// (personal.licencia_*) y se muestra desde la ficha del vehículo asignado.
// ============================================================
export async function subirDocLicencia({ file, personaId }) {
  if (!(file instanceof Blob)) throw new Error('file debe ser File o Blob');
  const ext = extFromMime(file.type) || 'bin';
  const path = `licencias/${personaId}/lic_${Date.now()}.${ext}`;
  const { error } = await supabase.storage.from('personal-fotos').upload(path, file, {
    contentType: file.type || 'application/octet-stream', upsert: true,
  });
  if (error) throw error;
  return path;
}

export async function obtenerUrlDocLicencia(path, expiraSegundos = 3600) {
  if (!path) return null;
  const { data, error } = await supabase.storage.from('personal-fotos').createSignedUrl(path, expiraSegundos);
  if (error) throw error;
  return data?.signedUrl || null;
}

export async function guardarLicenciaPersona(personaId, { licenciaPath, licenciaCategoria, licenciaVence } = {}) {
  if (!personaId) return null;
  const u = {};
  if (licenciaPath !== undefined) u.licencia_path = licenciaPath || null;
  if (licenciaCategoria !== undefined) u.licencia_categoria = licenciaCategoria || null;
  if (licenciaVence !== undefined) u.licencia_vence = licenciaVence || null;
  if (Object.keys(u).length === 0) return null;
  const { data, error } = await supabase.from('personal').update(u).eq('id', personaId)
    .select('id, licencia_path, licencia_categoria, licencia_vence').single();
  if (error) throw error;
  return { id: data.id, licenciaPath: data.licencia_path || '', licenciaCategoria: data.licencia_categoria || '', licenciaVence: data.licencia_vence || null };
}

// Trae la licencia de varias personas (para mostrar en las tarjetas de vehículos).
export async function obtenerLicenciasDePersonas(ids = []) {
  const limpio = [...new Set((ids || []).filter(Boolean))];
  if (limpio.length === 0) return {};
  const { data, error } = await supabase.from('personal')
    .select('id, nombre, licencia_path, licencia_categoria, licencia_vence').in('id', limpio);
  if (error) { console.warn('obtenerLicenciasDePersonas:', error.message); return {}; }
  const m = {};
  for (const r of (data || [])) m[r.id] = {
    nombre: r.nombre, licenciaPath: r.licencia_path || '',
    licenciaCategoria: r.licencia_categoria || '', licenciaVence: r.licencia_vence || null,
  };
  return m;
}

// ============================================================
// v8.35.3: Inspecciones mensuales de vehículos (fotos estandarizadas por ángulo)
// ============================================================
export const ANGULOS_INSPECCION = [
  { k: 'alante', label: 'Alante (frente)' },
  { k: 'lados', label: 'Lados' },
  { k: 'atras', label: 'Atrás' },
  { k: 'bonete', label: 'Bonete abierto' },
  { k: 'odometro', label: 'Odómetro' },
  { k: 'interior', label: 'Interior' },
];

export async function crearInspeccion({ vehiculoId, fecha, realizadaPorId, realizadaPorNombre, tipo = 'oficina', autorizadaPorId = null, autorizadaPorNombre = null, odometroKm = null, estadoGeneral = null, notas = null, checklist = null }) {
  const id = 'insp_' + Date.now() + Math.random().toString(36).slice(2, 6);
  const row = {
    id, vehiculo_id: vehiculoId, fecha: fecha || new Date().toISOString().slice(0, 10),
    realizada_por_id: realizadaPorId || null, realizada_por_nombre: realizadaPorNombre || null,
    tipo, autorizada_por_id: autorizadaPorId, autorizada_por_nombre: autorizadaPorNombre,
    odometro_km: odometroKm != null && odometroKm !== '' ? Number(odometroKm) : null,
    estado_general: estadoGeneral || null, notas: notas || null,
    ...(checklist ? { checklist } : {}), // v8.51.0: niveles y estado (prevención)
  };
  const { data, error } = await supabase.from('vehiculo_inspecciones').insert(row).select('*').single();
  if (error) throw error;
  return data;
}

export async function subirFotoInspeccion({ file, inspeccionId, angulo }) {
  if (!(file instanceof Blob)) throw new Error('file debe ser File o Blob');
  const ext = extFromMime(file.type) || 'jpg';
  const path = `inspecciones/${inspeccionId}/${angulo}_${Date.now()}.${ext}`;
  const { error } = await supabase.storage.from(BUCKET_VEHICULOS).upload(path, file, {
    contentType: file.type || 'image/jpeg', upsert: true,
  });
  if (error) throw error;
  const { error: dbErr } = await supabase.from('vehiculo_inspeccion_fotos').insert({
    id: 'if_' + Date.now() + Math.random().toString(36).slice(2, 6),
    inspeccion_id: inspeccionId, angulo, storage_path: path,
  });
  if (dbErr) throw dbErr;
  return path;
}

export async function obtenerUrlFotoInspeccion(path, expiraSegundos = 3600) {
  if (!path) return null;
  const { data, error } = await supabase.storage.from(BUCKET_VEHICULOS).createSignedUrl(path, expiraSegundos);
  if (error) throw error;
  return data?.signedUrl || null;
}

export async function listarInspecciones(vehiculoId) {
  const { data, error } = await supabase.from('vehiculo_inspecciones')
    .select('*').eq('vehiculo_id', vehiculoId).order('fecha', { ascending: false }).order('created_at', { ascending: false });
  if (error) throw error;
  const insps = data || [];
  if (insps.length === 0) return [];
  const { data: fotos } = await supabase.from('vehiculo_inspeccion_fotos').select('*').in('inspeccion_id', insps.map(i => i.id));
  const porInsp = {};
  for (const f of (fotos || [])) (porInsp[f.inspeccion_id] = porInsp[f.inspeccion_id] || []).push({ angulo: f.angulo, path: f.storage_path });
  return insps.map(i => ({
    id: i.id, vehiculoId: i.vehiculo_id, fecha: i.fecha,
    realizadaPorNombre: i.realizada_por_nombre, tipo: i.tipo, autorizadaPorNombre: i.autorizada_por_nombre,
    odometroKm: i.odometro_km != null ? Number(i.odometro_km) : null,
    estadoGeneral: i.estado_general, notas: i.notas, createdAt: i.created_at,
    fotos: porInsp[i.id] || [],
  }));
}

export async function autorizarInspeccionRemota({ vehiculoId, autorizadoAId, autorizadoANombre, autorizadaPorId, autorizadaPorNombre, vence = null }) {
  const id = 'ia_' + Date.now() + Math.random().toString(36).slice(2, 6);
  await supabase.from('vehiculo_inspeccion_autorizaciones').update({ activa: false }).eq('vehiculo_id', vehiculoId).eq('activa', true);
  const { data, error } = await supabase.from('vehiculo_inspeccion_autorizaciones').insert({
    id, vehiculo_id: vehiculoId, autorizado_a_id: autorizadoAId || null, autorizado_a_nombre: autorizadoANombre || null,
    autorizada_por_id: autorizadaPorId || null, autorizada_por_nombre: autorizadaPorNombre || null, vence,
  }).select('*').single();
  if (error) throw error;
  return data;
}

export async function listarAutorizacionesInspeccion({ vehiculoId = null } = {}) {
  let q = supabase.from('vehiculo_inspeccion_autorizaciones').select('*').eq('activa', true).is('usada_inspeccion_id', null);
  if (vehiculoId) q = q.eq('vehiculo_id', vehiculoId);
  const { data, error } = await q;
  if (error) { console.warn('listarAutorizacionesInspeccion:', error.message); return []; }
  return data || [];
}

export async function marcarAutorizacionUsada(autorizacionId, inspeccionId) {
  await supabase.from('vehiculo_inspeccion_autorizaciones').update({ usada_inspeccion_id: inspeccionId, activa: false }).eq('id', autorizacionId);
}

export async function revocarAutorizacionInspeccion(id) {
  await supabase.from('vehiculo_inspeccion_autorizaciones').update({ activa: false }).eq('id', id);
}

// ============================================================
// v8.17.64: PROYECTO_ARCHIVOS — blobs crudos por proyecto
// ============================================================
// Cotizaciones, listados de envíos, reportes de avance, etc. Guardados
// como respaldo. Distinto de `documentos_proyecto` (que tiene flujo de
// firma para incidentes/entregas formales).

const BUCKET_ARCHIVOS = 'proyecto-archivos';

const proyectoArchivoRowToObj = (r) => ({
  id: r.id,
  proyectoId: r.proyecto_id,
  tipo: r.tipo,
  nombre: r.nombre,
  path: r.path,
  mime: r.mime || null,
  tamanoBytes: r.tamano_bytes != null ? Number(r.tamano_bytes) : null,
  vinculadoA: r.vinculado_a || null,
  descripcion: r.descripcion || null,
  creadoPorId: r.creado_por_id || null,
  createdAt: r.created_at,
});

// Sube un archivo al bucket + crea la fila en `proyecto_archivos`.
// `file` puede ser un File del browser o un Blob. Devuelve el objeto creado.
export async function subirArchivoProyecto({ proyectoId, tipo, file, vinculadoA = null, descripcion = null, usuarioId = null }) {
  if (!proyectoId) throw new Error('proyectoId requerido');
  if (!tipo) throw new Error('tipo requerido');
  if (!(file instanceof Blob)) throw new Error('file debe ser File o Blob');

  const id = 'pa_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
  const nombreOriginal = (file.name || `archivo.${extFromMime(file.type) || 'bin'}`).replace(/[^a-zA-Z0-9._-]+/g, '_');
  const path = `${proyectoId}/${tipo}/${id}_${nombreOriginal}`;

  const { error: upErr } = await supabase.storage.from(BUCKET_ARCHIVOS).upload(path, file, {
    contentType: file.type || 'application/octet-stream',
    upsert: false,
  });
  if (upErr) throw upErr;

  const { data, error } = await supabase.from('proyecto_archivos').insert({
    id,
    proyecto_id: proyectoId,
    tipo,
    nombre: file.name || nombreOriginal,
    path,
    mime: file.type || null,
    tamano_bytes: file.size || null,
    vinculado_a: vinculadoA,
    descripcion,
    creado_por_id: usuarioId,
  }).select('*').single();
  if (error) {
    // best effort: si falló la fila, intentar borrar el blob para no dejar huérfanos
    try { await supabase.storage.from(BUCKET_ARCHIVOS).remove([path]); } catch {}
    throw error;
  }
  return proyectoArchivoRowToObj(data);
}

// Lista archivos de un proyecto, opcionalmente filtrado por tipo y/o vinculadoA.
export async function listarArchivosProyecto({ proyectoId, tipo = null, vinculadoA = null } = {}) {
  if (!proyectoId) throw new Error('proyectoId requerido');
  let q = supabase.from('proyecto_archivos').select('*').eq('proyecto_id', proyectoId).order('created_at', { ascending: false });
  if (tipo) q = q.eq('tipo', tipo);
  if (vinculadoA) q = q.eq('vinculado_a', vinculadoA);
  const { data, error } = await q;
  if (error) throw error;
  return (data || []).map(proyectoArchivoRowToObj);
}

// URL firmada (1h) para descargar/visualizar el archivo.
export async function obtenerUrlArchivoProyecto(pathOrId, expiraSegundos = 3600) {
  if (!pathOrId) return null;
  // Si parece un id (empieza con 'pa_'), buscar el path primero.
  let path = pathOrId;
  if (pathOrId.startsWith('pa_')) {
    const { data } = await supabase.from('proyecto_archivos').select('path').eq('id', pathOrId).single();
    if (!data?.path) return null;
    path = data.path;
  }
  const { data, error } = await supabase.storage.from(BUCKET_ARCHIVOS).createSignedUrl(path, expiraSegundos);
  if (error) throw error;
  return data?.signedUrl || null;
}

// Borrar archivo (DB + Storage).
export async function eliminarArchivoProyecto(id) {
  const { data: row } = await supabase.from('proyecto_archivos').select('path').eq('id', id).single();
  const { error } = await supabase.from('proyecto_archivos').delete().eq('id', id);
  if (error) throw error;
  if (row?.path) {
    try { await supabase.storage.from(BUCKET_ARCHIVOS).remove([row.path]); }
    catch (e) { console.warn('No se pudo borrar blob de Storage:', e?.message); }
  }
}

// Adjuntar foto a un movimiento existente (caso: gasto reportado sin foto, llega
// v8.17.15: actualizar la rotación persistente de la foto (0|90|180|270).
// Idempotente. Devuelve los grados guardados.
export async function actualizarRotacionFotoCajaChica(movId, grados) {
  const normalizada = ((Number(grados) % 360) + 360) % 360;
  // Solo aceptamos múltiplos de 90 — la migración tiene un CHECK que lo valida
  const validos = [0, 90, 180, 270];
  const final = validos.includes(normalizada) ? normalizada : 0;
  const { error } = await supabase
    .from('caja_chica_movimientos')
    .update({ rotacion_grados: final })
    .eq('id', movId);
  if (error) throw error;
  return final;
}

// la foto por WhatsApp después y el admin la sube).
export async function adjuntarFotoAMovimiento(movId, blobOrDataUrl) {
  const { data: mov } = await supabase.from('caja_chica_movimientos')
    .select('persona_id, fecha, foto_path, datos_ia').eq('id', movId).single();
  if (!mov) throw new Error('Movimiento no encontrado');
  // Si ya tiene foto, la reemplazamos (borramos la vieja después)
  const oldPath = mov.foto_path;
  const newPath = await subirFotoFacturaStorage({
    blobOrDataUrl,
    personaId: mov.persona_id,
    fecha: mov.fecha,
    movId,
  });
  // Limpiar flag foto_por_ws si lo tenía
  const datosIA = { ...(mov.datos_ia || {}) };
  delete datosIA.foto_por_ws;
  const { error } = await supabase.from('caja_chica_movimientos')
    .update({ foto_path: newPath, datos_ia: datosIA })
    .eq('id', movId);
  if (error) throw error;
  if (oldPath) {
    try { await eliminarFotoFacturaStorage(oldPath); } catch {}
  }
  return newPath;
}

// ============================================================
// CAJA CHICA — Proveedores (memoria viva para mejorar la AI)
// ============================================================

// Normaliza RNC: solo dígitos.
const normalizarRnc = (rnc) => String(rnc || '').replace(/\D/g, '');

const proveedorRowToObj = (p) => ({
  id: p.id,
  rnc: p.rnc,
  nombre: p.nombre,
  categoria: p.categoria || null,
  notas: p.notas || null,
  totalFacturas: Number(p.total_facturas || 0),
  totalMonto: Number(p.total_monto || 0),
  primeraFacturaAt: p.primera_factura_at,
  ultimaFacturaAt: p.ultima_factura_at,
  createdAt: p.created_at,
  updatedAt: p.updated_at,
});

export async function listarProveedoresCajaChica({ orden = 'ultimaFactura' } = {}) {
  let q = supabase.from('caja_chica_proveedores').select('*');
  if (orden === 'ultimaFactura') q = q.order('ultima_factura_at', { ascending: false, nullsFirst: false });
  else if (orden === 'totalMonto') q = q.order('total_monto', { ascending: false });
  else if (orden === 'nombre') q = q.order('nombre', { ascending: true });
  const { data, error } = await q;
  if (error) throw error;
  return (data || []).map(proveedorRowToObj);
}

// Busca por RNC normalizado. Si no existe, devuelve null.
export async function buscarProveedorCajaChicaPorRnc(rnc) {
  const r = normalizarRnc(rnc);
  if (!r) return null;
  const { data } = await supabase.from('caja_chica_proveedores').select('*').eq('rnc', r).maybeSingle();
  return data ? proveedorRowToObj(data) : null;
}

// v8.27.16: busca proveedor por nombre (normalizado) para cruzar el RNC cuando la
// IA pudo leerlo mal. Devuelve el proveedor conocido con ese nombre, o null.
export async function buscarProveedorCajaChicaPorNombre(nombre) {
  const n = String(nombre || '').trim();
  if (n.length < 4) return null;
  const { data } = await supabase.from('caja_chica_proveedores')
    .select('*').ilike('nombre', n).limit(1);
  return (data && data[0]) ? proveedorRowToObj(data[0]) : null;
}

// Upsert por RNC: crea o actualiza estadísticas. Llamado al aprobar gasto_factura.
export async function upsertProveedorCajaChica({ rnc, nombre, categoria, monto, fecha }) {
  const r = normalizarRnc(rnc);
  if (!r) return null;
  const existente = await buscarProveedorCajaChicaPorRnc(r);
  const ahora = new Date().toISOString();

  if (existente) {
    const updates = {
      // No sobreescribir nombre canónico si el admin lo editó manualmente — solo si era el RNC crudo
      nombre: existente.nombre === existente.rnc && nombre ? nombre : existente.nombre,
      categoria: existente.categoria || categoria || null,
      total_facturas: (existente.totalFacturas || 0) + 1,
      total_monto: (existente.totalMonto || 0) + Number(monto || 0),
      ultima_factura_at: ahora,
    };
    const { error } = await supabase.from('caja_chica_proveedores').update(updates).eq('id', existente.id);
    if (error) throw error;
    return { ...existente, ...updates };
  } else {
    const id = 'pv_' + Date.now() + Math.random().toString(36).slice(2, 6);
    const row = {
      id, rnc: r,
      nombre: nombre || r,
      categoria: categoria || null,
      total_facturas: 1,
      total_monto: Number(monto || 0),
      primera_factura_at: ahora,
      ultima_factura_at: ahora,
    };
    const { error } = await supabase.from('caja_chica_proveedores').insert(row);
    if (error) throw error;
    return proveedorRowToObj(row);
  }
}

// Edición admin del proveedor: nombre canónico, categoría, notas.
export async function actualizarProveedorCajaChica(id, campos) {
  const updates = {};
  if (campos.nombre !== undefined) updates.nombre = campos.nombre;
  if (campos.categoria !== undefined) updates.categoria = campos.categoria || null;
  if (campos.notas !== undefined) updates.notas = campos.notas || null;
  if (Object.keys(updates).length === 0) return;
  const { error } = await supabase.from('caja_chica_proveedores').update(updates).eq('id', id);
  if (error) throw error;
}

export async function eliminarProveedorCajaChica(id) {
  const { error } = await supabase.from('caja_chica_proveedores').delete().eq('id', id);
  if (error) throw error;
}

// ============================================================
// CAJA CHICA — Categorías editables
// ============================================================

export async function listarCategoriasCajaChica({ soloActivas = false } = {}) {
  let q = supabase.from('caja_chica_categorias').select('*').order('orden', { ascending: true });
  if (soloActivas) q = q.eq('activa', true);
  const { data, error } = await q;
  if (error) throw error;
  return (data || []).map(c => ({
    id: c.id, nombre: c.nombre, color: c.color, icono: c.icono || null,
    descripcion: c.descripcion || null, orden: c.orden || 0,
    activa: !!c.activa, isDefault: !!c.is_default,
    aplicaA: c.aplica_a || null, // v8.17.29
  }));
}

// Genera un slug seguro a partir de un nombre: minúsculas, sin tildes, sin
// espacios. Si ya existe, agrega sufijo numérico.
const slugify = (s) => String(s || '')
  .toLowerCase()
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');

export async function crearCategoriaCajaChica({ nombre, color, icono, descripcion, orden, aplicaA = null, odooProducto = null, odooCuenta = null, odooImpuesto = null }) {
  const baseSlug = slugify(nombre) || ('cat_' + Date.now());
  // Asegurar unicidad
  let slug = baseSlug;
  let suffix = 2;
  while (true) {
    const { data: existe } = await supabase.from('caja_chica_categorias').select('id').eq('id', slug).maybeSingle();
    if (!existe) break;
    slug = `${baseSlug}_${suffix++}`;
  }
  const row = {
    id: slug,
    nombre,
    color: color || '#71717a',
    icono: icono || null,
    descripcion: descripcion || null,
    orden: orden ?? 50,
    activa: true,
    is_default: false,
    aplica_a: aplicaA || null, // v8.17.29
    odoo_producto: odooProducto || null, odoo_cuenta: odooCuenta || null, odoo_impuesto: odooImpuesto || null, // v8.27.48
  };
  const { error } = await supabase.from('caja_chica_categorias').insert(row);
  if (error) throw error;
  return row;
}

export async function actualizarCategoriaCajaChica(id, campos) {
  const updates = {};
  if (campos.nombre !== undefined) updates.nombre = campos.nombre;
  if (campos.color !== undefined) updates.color = campos.color;
  if (campos.icono !== undefined) updates.icono = campos.icono || null;
  if (campos.descripcion !== undefined) updates.descripcion = campos.descripcion || null;
  if (campos.orden !== undefined) updates.orden = campos.orden;
  if (campos.activa !== undefined) updates.activa = !!campos.activa;
  if (campos.aplicaA !== undefined) updates.aplica_a = campos.aplicaA || null; // v8.17.29
  if (campos.odooProducto !== undefined) updates.odoo_producto = campos.odooProducto || null; // v8.27.48
  if (campos.odooCuenta !== undefined) updates.odoo_cuenta = campos.odooCuenta || null;
  if (campos.odooImpuesto !== undefined) updates.odoo_impuesto = campos.odooImpuesto || null;
  if (Object.keys(updates).length === 0) return;
  const { error } = await supabase.from('caja_chica_categorias').update(updates).eq('id', id);
  if (error) throw error;
}

// Eliminar SOLO categorías no-default (las default solo se desactivan).
export async function eliminarCategoriaCajaChica(id) {
  const { data: cat } = await supabase.from('caja_chica_categorias').select('is_default').eq('id', id).single();
  if (cat?.is_default) {
    throw new Error('Las categorías por defecto no se pueden eliminar; desactívalas en su lugar.');
  }
  const { error } = await supabase.from('caja_chica_categorias').delete().eq('id', id);
  if (error) throw error;
}

// ============================================================
// v8.14: Onboarding de maestros — invitar / login con teléfono /
// cambio de PIN obligatorio / wizard de datos personales / log de accesos
// ============================================================

// v8.17.89: normalizarTelefono y mapPersonaRow ahora viven en
// lib/helpers/personas.js y se importan en la cabecera de este archivo.
// Eso permite compartirlos con los endpoints /api/auth/* sin duplicar
// código.

// v8.17.89: Invita a un maestro al app — server hashea el PIN con bcrypt.
//
// El endpoint genera el PIN aleatorio, lo hashea y persiste. Devuelve el
// PIN plaintext UNA SOLA VEZ para que el admin lo comparta por WhatsApp.
//
// Modos (idénticos al comportamiento previo):
//   - `personaIdExistente` definido → activa esa persona específica
//   - sin `personaIdExistente` → match por teléfono o crea persona nueva
//     con rol maestro.
export async function invitarMaestroAlApp({ nombre, telefono, invitadoPorId, pinTemporal = null, rolesExtra = [], personaIdExistente = null }) {
  if (!nombre || !nombre.trim()) throw new Error('Nombre obligatorio');
  const tel = normalizarTelefono(telefono);
  if (tel.length !== 10) throw new Error('Teléfono debe ser de 10 dígitos (RD)');

  const resp = await fetch('/api/auth/invitar', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      nombre: nombre.trim(),
      telefono: tel,
      invitadoPorId: invitadoPorId || null,
      pinTemporal: pinTemporal || null,
      rolesExtra: rolesExtra || [],
      personaIdExistente: personaIdExistente || null,
    }),
  });
  let data;
  try { data = await resp.json(); } catch { data = null; }
  if (!resp.ok) {
    throw new Error(data?.error || 'No se pudo invitar a la persona');
  }

  // Audit log client-side — preserva el patrón actual (contexto + actor).
  const accion = data.modo === 'activacion_existente'
    ? 'persona.activada_para_app'
    : data.modo === 'reinvitacion'
      ? 'persona.reinvitada'
      : 'persona.invitada';
  registrarAudit({
    ...getAuditContext(),
    accion,
    recursoTipo: 'persona',
    recursoId: data.id,
    recursoNombre: data.nombre,
    datosDespues: data.modo === 'nueva' ? { telefono: tel, roles: data.roles } : undefined,
    severidad: 'warning',
  });

  return {
    id: data.id,
    nombre: data.nombre,
    telefono: data.telefono,
    pin: data.pin,
    esNueva: data.esNueva,
  };
}

// v8.17.91: Login server-side con PIN hash bcrypt + emisión de sesión Supabase.
// /api/auth/login devuelve { persona, otp? }. Si trae OTP, el cliente lo
// canjea por sesión Supabase via verifyOtp. Si NO trae OTP (porque la
// persona aún no tiene auth_user_id, o el backfill no se ha corrido, o
// Admin API falló server-side), el login sigue funcionando como en PR 2
// — solo sin sesión Supabase. Defense in depth: la app no se rompe.
export async function loginConTelefono(telefono, pin) {
  const tel = normalizarTelefono(telefono);
  if (tel.length !== 10) throw new Error('Teléfono o PIN incorrecto');
  if (!pin) throw new Error('Teléfono o PIN incorrecto');

  let resp;
  try {
    resp = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ telefono: tel, pin: String(pin) }),
    });
  } catch (e) {
    throw new Error('No se pudo conectar al servidor');
  }
  let data;
  try { data = await resp.json(); } catch { data = null; }
  if (!resp.ok || !data?.persona) {
    throw new Error('Teléfono o PIN incorrecto');
  }

  await aplicarSesionSupabaseSiAplica(data.otp);
  return data.persona;
}

// v8.17.91: Si el server emitió un OTP de magiclink, canjéalo por sesión
// Supabase via supabase.auth.verifyOtp. Si falla, log warning pero NUNCA
// bloquea — el cliente sigue funcionando con state local + localStorage.
//
// Exportada para que lib/biometria.js la use tras el login WebAuthn.
export async function aplicarSesionSupabaseSiAplica(otp) {
  if (!otp || !otp.token_hash || !otp.type) return false;
  try {
    const { data, error } = await supabase.auth.verifyOtp({
      token_hash: otp.token_hash,
      type: otp.type,
    });
    if (error) {
      console.warn('verifyOtp falló — login sigue sin sesión Supabase:', error.message);
      return false;
    }
    return !!data?.session;
  } catch (e) {
    console.warn('verifyOtp lanzó excepción:', e?.message || e);
    return false;
  }
}

// v8.17.91: Logout — cierra sesión Supabase (si hay) + limpia localStorage.
// El frontend además limpia el state del usuario tras llamar a esta función.
export async function logout() {
  try {
    await supabase.auth.signOut();
  } catch (e) {
    console.warn('supabase.auth.signOut() falló:', e?.message || e);
  }
  try {
    localStorage.removeItem('supertechos_usuario_id');
  } catch {}
  // Limpiar audit context — la persona ya no está logueada.
  setAuditContext({ usuarioId: null, usuarioNombre: null });
}

// v8.17.86: re-fetch puntual del estado de onboarding/pin temporal.
// Sirve como guard defensivo en el cliente: antes de montar el wizard o
// la pantalla de cambio de PIN, confirma contra DB que realmente hace
// falta mostrarlas. Resuelve el caso reportado donde un supervisor
// veía el wizard una y otra vez aunque la DB ya tenía
// onboarding_completado=true (cache stale / race en el cliente).
export async function obtenerEstadoOnboardingPersona(personaId) {
  if (!personaId) return null;
  const { data, error } = await supabase
    .from('personal')
    .select('onboarding_completado, pin_temporal')
    .eq('id', personaId)
    .maybeSingle();
  if (error) {
    console.warn('obtenerEstadoOnboardingPersona falló:', error?.message);
    return null;
  }
  if (!data) return null;
  return {
    onboardingCompletado: data.onboarding_completado !== false,
    pinTemporal: !!data.pin_temporal,
  };
}

// v8.17.89: Cambio de PIN server-side (hashea con bcrypt).
// Validaciones: 4-6 dígitos numéricos. Si `marcarPinTemporal` es true,
// la persona será forzada a cambiar el PIN en el próximo login (lo usa
// admin cuando setea/resetea un PIN para alguien más).
export async function cambiarPin(personaId, nuevoPin, { marcarPinTemporal = false } = {}) {
  if (!/^\d{4,6}$/.test(String(nuevoPin || ''))) {
    throw new Error('El PIN debe tener entre 4 y 6 dígitos');
  }
  const resp = await fetch('/api/auth/cambiar-pin', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ personaId, nuevoPin: String(nuevoPin), marcarPinTemporal }),
  });
  let data;
  try { data = await resp.json(); } catch { data = null; }
  if (!resp.ok || !data?.ok) {
    throw new Error(data?.error || 'No se pudo cambiar el PIN');
  }
  registrarAudit({
    ...getAuditContext(), accion: 'persona.pin_cambiado',
    recursoTipo: 'persona', recursoId: personaId,
    severidad: 'info',
  });
}

// Marca el onboarding como completado y guarda los datos personales
// recopilados en el wizard. Recibe el objeto del wizard ya validado
// (camelCase desde el frontend).
export async function completarOnboarding(personaId, datos) {
  const updates = {
    onboarding_completado: true,
  };
  if (datos.cedulaNumero != null) updates.cedula_numero = datos.cedulaNumero;
  if (datos.tipoDocumento != null) updates.tipo_documento = datos.tipoDocumento; // v8.27.25
  if (datos.fechaNacimiento != null) updates.fecha_nacimiento = datos.fechaNacimiento || null;
  if (datos.direccion != null) updates.direccion = datos.direccion;
  if (datos.whatsapp != null) updates.whatsapp = normalizarTelefono(datos.whatsapp);
  if (datos.email != null) updates.email = datos.email;
  if (datos.tipoSangre != null) updates.tipo_sangre = datos.tipoSangre || null;
  if (datos.contactoEmergenciaNombre != null) updates.contacto_emergencia_nombre = datos.contactoEmergenciaNombre;
  if (datos.contactoEmergenciaTelefono != null) updates.contacto_emergencia_telefono = normalizarTelefono(datos.contactoEmergenciaTelefono);
  if (datos.contactoEmergenciaRelacion != null) updates.contacto_emergencia_relacion = datos.contactoEmergenciaRelacion;
  if (datos.banco != null) updates.banco = datos.banco;
  if (datos.bancoTipoCuenta != null) updates.banco_tipo_cuenta = datos.bancoTipoCuenta;
  if (datos.bancoCodigo != null) updates.banco_codigo = datos.bancoCodigo;
  if (datos.bancoTitularTipoDoc != null) updates.banco_titular_tipo_doc = datos.bancoTitularTipoDoc;
  if (datos.bancoNumeroCuenta != null) updates.banco_numero_cuenta = datos.bancoNumeroCuenta;
  if (datos.bancoTitularNombre != null) updates.banco_titular_nombre = datos.bancoTitularNombre;
  if (datos.bancoTitularCedula != null) updates.banco_titular_cedula = datos.bancoTitularCedula;
  if (datos.cartaBancaria != null) updates.carta_bancaria = datos.cartaBancaria || null;
  if (datos.foto2x2 != null) updates.foto_2x2 = datos.foto2x2;
  if (datos.cedulaFrente != null) updates.cedula_frente = datos.cedulaFrente;
  if (datos.cedulaReverso != null) updates.cedula_reverso = datos.cedulaReverso;

  const { error } = await supabase.from('personal').update(updates).eq('id', personaId);
  if (error) throw error;

  registrarAudit({
    ...getAuditContext(), accion: 'persona.onboarding_completado',
    recursoTipo: 'persona', recursoId: personaId,
    severidad: 'info',
  });
}

// Registra un evento de acceso o acción georreferenciada.
// Si la geolocalización falla o el usuario la deniega, se registra igualmente
// con geo_denegada=true y el mensaje de error en geo_error.
export async function registrarAcceso({ personaId, tipo, lat = null, lng = null, precisionM = null, geoDenegada = false, geoError = null, metadata = null }) {
  if (!personaId || !tipo) return;
  const userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : null;
  const row = {
    id: 'acc_' + Date.now() + Math.random().toString(36).slice(2, 7),
    persona_id: personaId,
    tipo,
    lat: lat != null ? Number(lat) : null,
    lng: lng != null ? Number(lng) : null,
    precision_m: precisionM != null ? Math.round(precisionM) : null,
    geo_denegada: !!geoDenegada,
    geo_error: geoError || null,
    user_agent: userAgent,
    metadata: metadata || null,
  };
  // No bloqueamos el flujo si falla el log de acceso — solo lo dejamos en consola
  const { error } = await supabase.from('personal_accesos_log').insert(row);
  if (error) console.warn('registrarAcceso falló:', error.message);
}

// Sube una foto (selfie o cédula) al bucket personal-fotos.
// Para cédula: tipo = 'cedula_frente' | 'cedula_reverso'. Para selfie: 'selfie'.
// Devuelve un signed URL de 1h. El path se puede guardar también en la columna
// correspondiente como referencia.
export async function subirFotoPersonal({ personaId, tipo, blob, contentType = 'image/jpeg' }) {
  const ext = contentType.includes('png') ? 'png' : 'jpg';
  const path = `${personaId}/${tipo}_${Date.now()}.${ext}`;
  const { error } = await supabase.storage.from('personal-fotos').upload(path, blob, {
    contentType,
    upsert: true,
  });
  if (error) throw error;
  const { data: signed } = await supabase.storage.from('personal-fotos').createSignedUrl(path, 3600);
  return { path, signedUrl: signed?.signedUrl || null };
}

// ============================================================
// v8.17.78: Cotizaciones de Odoo ocultas del modal de importación
// ============================================================
// El admin marca cotizaciones de Odoo (típicamente ventas de materiales,
// no obras) como "ocultas" para que no aparezcan en el modal de importar.
// Persistido en DB para que sea consistente entre devices/usuarios.

export async function listarCotizacionesOdooOcultas() {
  const { data, error } = await supabase
    .from('odoo_cotizaciones_ocultas')
    .select('referencia, odoo_order_id, cliente, monto_total, fecha_orden, motivo, ocultado_por_id, ocultado_at');
  if (error) throw error;
  return (data || []).map(r => ({
    referencia: r.referencia,
    odooOrderId: r.odoo_order_id,
    cliente: r.cliente,
    montoTotal: r.monto_total != null ? Number(r.monto_total) : null,
    fechaOrden: r.fecha_orden,
    motivo: r.motivo,
    ocultadoPorId: r.ocultado_por_id,
    ocultadoAt: r.ocultado_at,
  }));
}

export async function ocultarCotizacionOdoo({ referencia, odooOrderId = null, cliente = null, montoTotal = null, fechaOrden = null, motivo = null, usuarioId = null }) {
  if (!referencia) throw new Error('Falta referencia');
  const { error } = await supabase.from('odoo_cotizaciones_ocultas').upsert({
    referencia,
    odoo_order_id: odooOrderId,
    cliente,
    monto_total: montoTotal,
    fecha_orden: fechaOrden,
    motivo: motivo || null,
    ocultado_por_id: usuarioId,
  }, { onConflict: 'referencia' });
  if (error) throw error;
}

export async function mostrarCotizacionOdoo(referencia) {
  if (!referencia) throw new Error('Falta referencia');
  const { error } = await supabase.from('odoo_cotizaciones_ocultas').delete().eq('referencia', referencia);
  if (error) throw error;
}

// ============================================================
// CONTABILIDAD — Fase 1 (DGII: 606/607/608, NCF)
// ============================================================
// v8.26.0. Las COMPRAS (606) salen de caja_chica_movimientos; las VENTAS
// (607) de Odoo (vía /api/contabilidad/ventas-odoo); los NCF anulados (608)
// y las secuencias de NCF viven en tablas nuevas (migración 086).

// Rango [primer día, último día] de un mes, en formato YYYY-MM-DD.
function rangoMes(anio, mes) {
  const m = String(mes).padStart(2, '0');
  const ultimo = new Date(anio, mes, 0).getDate();
  return { desde: `${anio}-${m}-01`, hasta: `${anio}-${m}-${String(ultimo).padStart(2, '0')}` };
}

// Compras válidas para el 606: gasto_factura aprobados, de la empresa, en el
// mes, CON comprobante fiscal (NCF) y RNC. Devuelve objetos de movimiento.
export async function listarComprasMes(empresa, anio, mes) {
  const { desde, hasta } = rangoMes(anio, mes);
  const { data, error } = await supabase
    .from('caja_chica_movimientos')
    .select(SELECT_CAJA)
    .eq('tipo', 'gasto_factura')
    .eq('status', 'aprobado')
    .eq('empresa_receptora', empresa)
    .gte('fecha', desde)
    .lte('fecha', hasta)
    .order('fecha', { ascending: true });
  if (error) throw error;
  return (data || [])
    .map(cajaChicaRowToObj)
    .filter(m => !m.datosIA?.sin_factura && m.datosIA?.ncf && m.rnc);
}

// Gastos aprobados del mes (de la empresa) que NO entran al 606 por faltar
// NCF o RNC — para el banner de advertencia de completitud.
export async function comprasSinNcfMes(empresa, anio, mes) {
  const { desde, hasta } = rangoMes(anio, mes);
  const { data, error } = await supabase
    .from('caja_chica_movimientos')
    .select(SELECT_CAJA)
    .eq('tipo', 'gasto_factura')
    .eq('status', 'aprobado')
    .eq('empresa_receptora', empresa)
    .gte('fecha', desde)
    .lte('fecha', hasta)
    .order('fecha', { ascending: true });
  if (error) throw error;
  return (data || [])
    .map(cajaChicaRowToObj)
    .filter(m => !m.datosIA?.sin_factura && (!m.datosIA?.ncf || !m.rnc));
}

// Ventas del mes desde Odoo (607). Tolerante a Odoo caído: devuelve
// { ok, ventas, error } sin lanzar.
export async function listarFacturasVentaOdoo(empresa, anio, mes) {
  try {
    const res = await fetch(`/api/contabilidad/ventas-odoo?empresa=${empresa}&anio=${anio}&mes=${mes}`);
    const json = await res.json();
    if (!res.ok || !json.ok) return { ok: false, ventas: [], error: json?.error || 'Error consultando Odoo' };
    return { ok: true, ventas: json.ventas || [], error: null };
  } catch (e) {
    return { ok: false, ventas: [], error: e?.message || 'Odoo no disponible' };
  }
}

// ── NCF anulados (608) ──
const ncfAnuladoRowToObj = (r) => ({
  id: r.id,
  empresa: r.empresa,
  ncf: r.ncf,
  fechaAnulacion: r.fecha_anulacion,
  tipoAnulacion: r.tipo_anulacion,
  motivo: r.motivo || null,
  createdAt: r.created_at,
  creadoPorId: r.creado_por_id || null,
});

export async function listarNcfAnulados(empresa, anio = null, mes = null) {
  let q = supabase.from('cont_ncf_anulados').select('*').eq('empresa', empresa)
    .order('fecha_anulacion', { ascending: false });
  if (anio && mes) {
    const { desde, hasta } = rangoMes(anio, mes);
    q = q.gte('fecha_anulacion', desde).lte('fecha_anulacion', hasta);
  }
  const { data, error } = await q;
  if (error) throw error;
  return (data || []).map(ncfAnuladoRowToObj);
}

export async function crearNcfAnulado(a, usuarioId = null) {
  if (!a?.empresa || !a?.ncf || !a?.fechaAnulacion || !a?.tipoAnulacion) {
    throw new Error('crearNcfAnulado: faltan empresa, ncf, fechaAnulacion o tipoAnulacion');
  }
  const id = a.id || ('ncfa_' + Date.now() + Math.random().toString(36).slice(2, 6));
  const { data, error } = await supabase.from('cont_ncf_anulados').insert({
    id,
    empresa: a.empresa,
    ncf: a.ncf,
    fecha_anulacion: a.fechaAnulacion,
    tipo_anulacion: a.tipoAnulacion,
    motivo: a.motivo || null,
    creado_por_id: usuarioId,
  }).select('*').single();
  if (error) throw error;
  return ncfAnuladoRowToObj(data);
}

export async function eliminarNcfAnulado(id) {
  const { error } = await supabase.from('cont_ncf_anulados').delete().eq('id', id);
  if (error) throw error;
}

// ── Secuencias de NCF (se usan para emitir en Fase 3) ──
const ncfSecuenciaRowToObj = (r) => ({
  id: r.id,
  empresa: r.empresa,
  tipoNcf: r.tipo_ncf,
  prefijo: r.prefijo,
  desde: Number(r.desde),
  hasta: Number(r.hasta),
  proximo: Number(r.proximo),
  vencimiento: r.vencimiento || null,
  activa: r.activa,
  notas: r.notas || null,
  createdAt: r.created_at,
});

export async function listarNcfSecuencias(empresa) {
  const { data, error } = await supabase.from('cont_ncf_secuencias').select('*')
    .eq('empresa', empresa).order('tipo_ncf', { ascending: true });
  if (error) throw error;
  return (data || []).map(ncfSecuenciaRowToObj);
}

export async function crearNcfSecuencia(s, usuarioId = null) {
  if (!s?.empresa || !s?.tipoNcf || s?.desde == null || s?.hasta == null) {
    throw new Error('crearNcfSecuencia: faltan empresa, tipoNcf, desde o hasta');
  }
  const id = s.id || ('ncfs_' + Date.now() + Math.random().toString(36).slice(2, 6));
  const { data, error } = await supabase.from('cont_ncf_secuencias').insert({
    id,
    empresa: s.empresa,
    tipo_ncf: s.tipoNcf,
    prefijo: s.prefijo || 'B',
    desde: s.desde,
    hasta: s.hasta,
    proximo: s.proximo != null ? s.proximo : s.desde,
    vencimiento: s.vencimiento || null,
    activa: s.activa !== false,
    notas: s.notas || null,
    creado_por_id: usuarioId,
  }).select('*').single();
  if (error) throw error;
  return ncfSecuenciaRowToObj(data);
}

export async function eliminarNcfSecuencia(id) {
  const { error } = await supabase.from('cont_ncf_secuencias').delete().eq('id', id);
  if (error) throw error;
}

// ============================================================
// CONTABILIDAD — Flujo de Caja (v8.28.0): compromisos fijos + celdas manuales
// ============================================================

const compromisoRowToObj = (r) => ({
  id: r.id,
  empresa: r.empresa,
  concepto: r.concepto,
  monto: Number(r.monto || 0),
  moneda: r.moneda || 'DOP',
  frecuencia: r.frecuencia,
  diaMes: r.dia_mes != null ? Number(r.dia_mes) : null,
  activo: r.activo !== false,
  notas: r.notas || null,
  proveedorOdoo: r.proveedor_odoo || null, // v8.110.0: para no contarlo doble con su factura en CxP
});

export async function listarCompromisosFijos() {
  const { data, error } = await supabase.from('cont_compromisos_fijos').select('*')
    .order('frecuencia', { ascending: false }).order('dia_mes', { ascending: true, nullsFirst: true });
  if (error) throw error;
  return (data || []).map(compromisoRowToObj);
}

export async function guardarCompromisoFijo(c) {
  if (!c?.empresa || !c?.concepto) throw new Error('guardarCompromisoFijo: faltan empresa o concepto');
  const row = {
    empresa: c.empresa,
    concepto: c.concepto,
    monto: Number(c.monto || 0),
    moneda: c.moneda === 'USD' ? 'USD' : 'DOP',
    frecuencia: c.frecuencia === 'semanal' ? 'semanal' : 'mensual',
    dia_mes: c.frecuencia === 'semanal' ? null : (c.diaMes != null ? Number(c.diaMes) : null),
    activo: c.activo !== false,
    notas: c.notas || null,
    proveedor_odoo: c.proveedorOdoo ? String(c.proveedorOdoo).trim() || null : null,
  };
  const q = c.id
    ? supabase.from('cont_compromisos_fijos').update(row).eq('id', c.id)
    : supabase.from('cont_compromisos_fijos').insert(row);
  const { data, error } = await q.select('*').single();
  if (error) throw error;
  return compromisoRowToObj(data);
}

export async function eliminarCompromisoFijo(id) {
  const { error } = await supabase.from('cont_compromisos_fijos').delete().eq('id', id);
  if (error) throw error;
}

const flujoManualRowToObj = (r) => ({
  id: r.id,
  empresa: r.empresa,
  tipo: r.tipo,               // saldo_inicial | cobro | abono_vencido
  semana: r.semana || null,   // lunes de la semana (yyyy-mm-dd); null en saldo_inicial
  monto: Number(r.monto || 0),
  montoUsd: Number(r.monto_usd || 0),
  nota: r.nota || null,
  actualizadoEn: r.actualizado_en,
});

export async function listarFlujoManual() {
  const { data, error } = await supabase.from('cont_flujo_manual').select('*');
  if (error) throw error;
  return (data || []).map(flujoManualRowToObj);
}

// Upsert manual (select→update/insert) para no depender de ON CONFLICT sobre
// el índice con COALESCE(semana, ...).
export async function guardarFlujoManual({ empresa, tipo, semana = null, monto = 0, montoUsd = 0, nota = null }) {
  if (!empresa || !tipo) throw new Error('guardarFlujoManual: faltan empresa o tipo');
  let q = supabase.from('cont_flujo_manual').select('id').eq('empresa', empresa).eq('tipo', tipo);
  q = semana ? q.eq('semana', semana) : q.is('semana', null);
  const { data: prev, error: e1 } = await q.limit(1);
  if (e1) throw e1;
  const row = { monto: Number(monto || 0), monto_usd: Number(montoUsd || 0), nota, actualizado_en: new Date().toISOString() };
  if (prev?.length) {
    const { data, error } = await supabase.from('cont_flujo_manual').update(row).eq('id', prev[0].id).select('*').single();
    if (error) throw error;
    return flujoManualRowToObj(data);
  }
  const { data, error } = await supabase.from('cont_flujo_manual')
    .insert({ empresa, tipo, semana, ...row }).select('*').single();
  if (error) throw error;
  return flujoManualRowToObj(data);
}

const flujoEntradaRowToObj = (r) => ({
  id: r.id,
  empresa: r.empresa,
  concepto: r.concepto,
  categoria: r.categoria || 'otro',   // avance | cubicacion | cobro | otro
  monto: Number(r.monto || 0),
  moneda: r.moneda || 'DOP',
  fechaEsperada: r.fecha_esperada,
  cobrado: r.cobrado === true,
  notas: r.notas || null,
});

export async function listarFlujoEntradas() {
  const { data, error } = await supabase.from('cont_flujo_entradas').select('*')
    .order('fecha_esperada', { ascending: true });
  if (error) throw error;
  return (data || []).map(flujoEntradaRowToObj);
}

export async function guardarFlujoEntrada(e) {
  if (!e?.empresa || !e?.concepto || !e?.fechaEsperada) throw new Error('guardarFlujoEntrada: faltan empresa, concepto o fecha esperada');
  const row = {
    empresa: e.empresa,
    concepto: e.concepto,
    categoria: ['avance', 'cubicacion', 'cobro'].includes(e.categoria) ? e.categoria : 'otro',
    monto: Number(e.monto || 0),
    moneda: e.moneda === 'USD' ? 'USD' : 'DOP',
    fecha_esperada: e.fechaEsperada,
    cobrado: e.cobrado === true,
    notas: e.notas || null,
  };
  const q = e.id
    ? supabase.from('cont_flujo_entradas').update(row).eq('id', e.id)
    : supabase.from('cont_flujo_entradas').insert(row);
  const { data, error } = await q.select('*').single();
  if (error) throw error;
  return flujoEntradaRowToObj(data);
}

export async function eliminarFlujoEntrada(id) {
  const { error } = await supabase.from('cont_flujo_entradas').delete().eq('id', id);
  if (error) throw error;
}

// ============================================================
// CONTABILIDAD — Fase 2 arranque: catálogo de cuentas + diarios (réplica de Odoo)
// ============================================================
export async function listarCatalogoContable(empresa) {
  const [cuentasRes, diariosRes] = await Promise.all([
    supabase.from('cont_cuentas').select('*').eq('empresa', empresa).order('codigo'),
    supabase.from('cont_diarios').select('*').eq('empresa', empresa).order('tipo').order('codigo'),
  ]);
  if (cuentasRes.error) throw cuentasRes.error;
  if (diariosRes.error) throw diariosRes.error;
  const mapC = (c) => ({ id: c.id, empresa: c.empresa, codigo: c.codigo, nombre: c.nombre, tipo: c.tipo, odooId: c.odoo_id, activa: c.activa });
  return { cuentas: (cuentasRes.data || []).map(mapC), diarios: (diariosRes.data || []).map(mapC) };
}

// Importa (reemplaza) el catálogo de la empresa con lo leído de Odoo. Idempotente:
// borra lo de la empresa y re-inserta — el catálogo aún no tiene asientos colgando
// (cuando exista el GL en Fase 2 completa, esto pasará a ser un upsert por codigo).
export async function reemplazarCatalogoContable(empresa, cuentas = [], diarios = []) {
  const ts = Date.now();
  const rowsC = cuentas.map((c, i) => ({
    id: `ccta_${empresa}_${c.odooId || (ts + i)}`,
    empresa, codigo: c.codigo, nombre: c.nombre, tipo: c.tipo || null,
    odoo_id: c.odooId || null, activa: c.activa !== false,
  }));
  const rowsD = diarios.map((d, i) => ({
    id: `cdia_${empresa}_${d.odooId || (ts + i)}`,
    empresa, codigo: d.codigo, nombre: d.nombre, tipo: d.tipo || null,
    odoo_id: d.odooId || null, activa: true,
  }));
  const del1 = await supabase.from('cont_cuentas').delete().eq('empresa', empresa);
  if (del1.error) throw del1.error;
  const del2 = await supabase.from('cont_diarios').delete().eq('empresa', empresa);
  if (del2.error) throw del2.error;
  // Insertar en lotes de 500 (PostgREST limita el payload).
  for (let i = 0; i < rowsC.length; i += 500) {
    const { error } = await supabase.from('cont_cuentas').insert(rowsC.slice(i, i + 500));
    if (error) throw error;
  }
  for (let i = 0; i < rowsD.length; i += 500) {
    const { error } = await supabase.from('cont_diarios').insert(rowsD.slice(i, i + 500));
    if (error) throw error;
  }
  return { cuentas: rowsC.length, diarios: rowsD.length };
}

// ============================================================
// CONTABILIDAD — Conciliación bancaria v1 (v8.26.2)
// ============================================================
const bancoMovRowToObj = (m) => ({
  id: m.id, bancoId: m.banco_id, fecha: m.fecha, descripcion: m.descripcion || '',
  referencia: m.referencia || '', monto: Number(m.monto || 0), balance: m.balance != null ? Number(m.balance) : null,
  conciliadoTipo: m.conciliado_tipo || null, conciliadoId: m.conciliado_id || null,
  conciliadoNota: m.conciliado_nota || null, conciliadoAt: m.conciliado_at || null,
});

export async function listarBancos(empresa) {
  const { data, error } = await supabase.from('cont_bancos').select('*').eq('empresa', empresa).eq('activa', true).order('nombre');
  if (error) throw error;
  return (data || []).map(b => ({ id: b.id, empresa: b.empresa, nombre: b.nombre, numeroCuenta: b.numero_cuenta || '', moneda: b.moneda }));
}

export async function crearBanco({ empresa, nombre, numeroCuenta }) {
  const id = 'bco_' + Date.now() + Math.random().toString(36).slice(2, 6);
  const { error } = await supabase.from('cont_bancos').insert({ id, empresa, nombre, numero_cuenta: numeroCuenta || null });
  if (error) throw error;
  return id;
}

export async function listarMovimientosBanco(bancoId) {
  const { data, error } = await supabase.from('cont_banco_movimientos').select('*')
    .eq('banco_id', bancoId).order('fecha', { ascending: false }).limit(1000);
  if (error) throw error;
  return (data || []).map(bancoMovRowToObj);
}

// Importa líneas parseadas del estado; el hash (fecha|monto|descripcion) evita
// duplicados al re-importar (upsert ignorando conflictos por banco+hash).
export async function importarMovimientosBanco(bancoId, movimientos = []) {
  const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
  const rows = movimientos.map((m, i) => ({
    id: 'bmv_' + Date.now() + '_' + i + Math.random().toString(36).slice(2, 5),
    banco_id: bancoId,
    fecha: m.fecha,
    descripcion: m.descripcion || null,
    referencia: m.referencia || null,
    monto: Number(m.monto) || 0,
    balance: m.balance != null ? Number(m.balance) : null,
    hash: `${m.fecha}|${(Number(m.monto) || 0).toFixed(2)}|${norm(m.descripcion).slice(0, 120)}`,
  }));
  const { count: antes } = await supabase.from('cont_banco_movimientos').select('id', { count: 'exact', head: true }).eq('banco_id', bancoId);
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await supabase.from('cont_banco_movimientos')
      .upsert(rows.slice(i, i + 500), { onConflict: 'banco_id,hash', ignoreDuplicates: true });
    if (error) throw error;
  }
  const { count: despues } = await supabase.from('cont_banco_movimientos').select('id', { count: 'exact', head: true }).eq('banco_id', bancoId);
  const nuevos = (despues || 0) - (antes || 0);
  return { recibidos: rows.length, nuevos, duplicados: rows.length - nuevos };
}

export async function conciliarMovimientoBanco(id, { tipo, refId = null, nota = null, usuarioId = null }) {
  const { error } = await supabase.from('cont_banco_movimientos').update({
    conciliado_tipo: tipo, conciliado_id: refId, conciliado_nota: nota,
    conciliado_at: new Date().toISOString(), conciliado_por_id: usuarioId,
  }).eq('id', id);
  if (error) throw error;
}

export async function desconciliarMovimientoBanco(id) {
  const { error } = await supabase.from('cont_banco_movimientos').update({
    conciliado_tipo: null, conciliado_id: null, conciliado_nota: null,
    conciliado_at: null, conciliado_por_id: null,
  }).eq('id', id);
  if (error) throw error;
}

// ============================================================
// CONTABILIDAD — Fase 2 GL: asientos, balanza, libro mayor, períodos (v8.26.3)
// Las garantías (balanceo, período abierto, inmutabilidad) viven en la BD
// (RPCs cont_crear_asiento / cont_reversar_asiento + triggers) — ver migración 089.
// ============================================================
export async function crearAsientoContable({ empresa, fecha, descripcion, diarioId, lineas, usuarioId, origenTipo, origenId }) {
  const { data, error } = await supabase.rpc('cont_crear_asiento', {
    p: {
      empresa, fecha, descripcion: descripcion || null, diario_id: diarioId || null,
      origen_tipo: origenTipo || 'manual', origen_id: origenId || null, creado_por_id: usuarioId || null,
      lineas: (lineas || []).map(l => ({
        cuenta_id: l.cuentaId, debe: Number(l.debe) || 0, haber: Number(l.haber) || 0,
        descripcion: l.descripcion || null, proyecto_id: l.proyectoId || null,
      })),
    },
  });
  if (error) throw new Error(error.message || 'Error creando asiento');
  return data; // id del asiento
}

export async function reversarAsientoContable(asientoId, usuarioId) {
  const { data, error } = await supabase.rpc('cont_reversar_asiento', { p_id: asientoId, p_usuario: usuarioId || null });
  if (error) throw new Error(error.message || 'Error reversando asiento');
  return data; // id del reverso
}

export async function listarAsientosContables(empresa, { desde = null, hasta = null, limite = 200 } = {}) {
  let q = supabase.from('cont_asientos').select('*').eq('empresa', empresa).order('numero', { ascending: false }).limit(limite);
  if (desde) q = q.gte('fecha', desde);
  if (hasta) q = q.lte('fecha', hasta);
  const { data: asientos, error } = await q;
  if (error) throw error;
  const ids = (asientos || []).map(a => a.id);
  let lineasPor = {};
  if (ids.length > 0) {
    const { data: lineas, error: e2 } = await supabase.from('cont_asiento_lineas')
      .select('*, cont_cuentas(codigo, nombre)').in('asiento_id', ids).order('orden');
    if (e2) throw e2;
    for (const l of lineas || []) {
      (lineasPor[l.asiento_id] ||= []).push({
        id: l.id, cuentaId: l.cuenta_id, codigo: l.cont_cuentas?.codigo || '', cuentaNombre: l.cont_cuentas?.nombre || '',
        debe: Number(l.debe || 0), haber: Number(l.haber || 0), descripcion: l.descripcion || '', proyectoId: l.proyecto_id || null,
      });
    }
  }
  return (asientos || []).map(a => ({
    id: a.id, empresa: a.empresa, numero: a.numero, fecha: a.fecha, diarioId: a.diario_id,
    descripcion: a.descripcion || '', origenTipo: a.origen_tipo, origenId: a.origen_id,
    estado: a.estado, reversoDe: a.reverso_de, creadoPorId: a.creado_por_id,
    lineas: lineasPor[a.id] || [],
    totalDebe: (lineasPor[a.id] || []).reduce((s, l) => s + l.debe, 0),
  }));
}

export async function balanzaContable(empresa, desde, hasta) {
  const { data, error } = await supabase.rpc('cont_balanza', { p_empresa: empresa, p_desde: desde, p_hasta: hasta });
  if (error) throw new Error(error.message || 'Error generando balanza');
  return (data || []).map(r => ({ cuentaId: r.cuenta_id, codigo: r.codigo, nombre: r.nombre, tipo: r.tipo, debe: Number(r.debe || 0), haber: Number(r.haber || 0) }));
}

export async function libroMayorCuenta(empresa, cuentaId, desde, hasta) {
  const { data, error } = await supabase.from('cont_asiento_lineas')
    .select('*, cont_asientos!inner(numero, fecha, descripcion, empresa, estado)')
    .eq('cuenta_id', cuentaId)
    .eq('cont_asientos.empresa', empresa)
    .gte('cont_asientos.fecha', desde)
    .lte('cont_asientos.fecha', hasta)
    .order('orden');
  if (error) throw error;
  return (data || [])
    .map(l => ({
      id: l.id, asientoNumero: l.cont_asientos?.numero, fecha: l.cont_asientos?.fecha,
      asientoDesc: l.cont_asientos?.descripcion || '', lineaDesc: l.descripcion || '',
      debe: Number(l.debe || 0), haber: Number(l.haber || 0), proyectoId: l.proyecto_id || null,
    }))
    .sort((a, b) => (a.fecha || '').localeCompare(b.fecha || '') || (a.asientoNumero - b.asientoNumero));
}

export async function listarPeriodosContables(empresa) {
  const { data, error } = await supabase.from('cont_periodos').select('*').eq('empresa', empresa).order('anio', { ascending: false }).order('mes', { ascending: false });
  if (error) throw error;
  return (data || []).map(p => ({ id: p.id, empresa: p.empresa, anio: p.anio, mes: p.mes, estado: p.estado }));
}

export async function setPeriodoContable(empresa, anio, mes, estado, usuarioId = null) {
  const id = `per_${empresa}_${anio}_${String(mes).padStart(2, '0')}`;
  const { error } = await supabase.from('cont_periodos').upsert({
    id, empresa, anio, mes, estado,
    cerrado_por_id: estado === 'cerrado' ? usuarioId : null,
    cerrado_at: estado === 'cerrado' ? new Date().toISOString() : null,
  }, { onConflict: 'empresa,anio,mes' });
  if (error) throw error;
}

// ============================================================
// v8.28.2: Bonos trimestrales por KPIs ("Mi bono")
// ============================================================
function bonoConfigRowToObj(r) {
  return {
    id: r.id, personaId: r.persona_id, rolBono: r.rol_bono || 'supervisor',
    montoObjetivoRd: Number(r.monto_objetivo_rd) || 0,
    metaProduccionRd: Number(r.meta_produccion_rd) || 0,
    kpiOverrides: r.kpi_overrides || {},
    activo: r.activo !== false, notas: r.notas || '',
  };
}
export async function listarBonosConfig() {
  const { data, error } = await supabase.from('bonos_config').select('*');
  if (error) throw error;
  return (data || []).map(bonoConfigRowToObj);
}
export async function guardarBonoConfig(cfg) {
  const row = {
    persona_id: cfg.personaId,
    rol_bono: cfg.rolBono || 'supervisor',
    monto_objetivo_rd: Number(cfg.montoObjetivoRd) || 0,
    meta_produccion_rd: Number(cfg.metaProduccionRd) || 0,
    kpi_overrides: cfg.kpiOverrides || {},
    activo: cfg.activo !== false,
    notas: cfg.notas || null,
    updated_at: new Date().toISOString(),
  };
  const { error } = await supabase.from('bonos_config').upsert(row, { onConflict: 'persona_id' });
  if (error) throw error;
}

// ============================================================
// v8.29.0: Logística — requisiciones de materiales + viajes/rutas
// ============================================================
function requisicionRowToObj(r) {
  return {
    id: r.id, proyectoId: r.proyecto_id,
    solicitadoPorId: r.solicitado_por_id, solicitadoPorNombre: r.solicitado_por_nombre,
    estado: r.estado, urgente: !!r.urgente, notas: r.notas || '',
    esCompra: !!r.es_compra, cotizacionUrl: r.cotizacion_url || null, // v8.39.0
    ocOdooId: r.oc_odoo_id || null, ocOdooName: r.oc_odoo_name || null,
    // v8.48.0: alistos — despacho/venta + modo de entrega + sign-off de retiro
    tipo: r.tipo || 'obra', modoEntrega: r.modo_entrega || 'envio',
    clienteNombre: r.cliente_nombre || '', referencia: r.referencia || '',
    retiroPorNombre: r.retiro_por_nombre || '', retiroCedula: r.retiro_cedula || '',
    retiroFirmaUrl: r.retiro_firma_url || null, retiroFotoUrl: r.retiro_foto_url || null,
    retiradaAt: r.retirada_at || null,
    listaAt: r.lista_at, entregadaAt: r.entregada_at, createdAt: r.created_at,
    // v8.49.4: doble confirmación de recepción (obra u oficina, corroborada con la firma del chofer)
    recepcionConfirmadaAt: r.recepcion_confirmada_at || null,
    recepcionConfirmadaPorNombre: r.recepcion_confirmada_por_nombre || null,
    recepcionOrigen: r.recepcion_origen || null,
    odooPickingId: r.odoo_picking_id || null, odooPickingName: r.odoo_picking_name || null, // v8.49.5
    // v8.84.0 (migración 146): salidas de Odoo elegidas para el pedido ("Es de este" / salida
    // automática) y las que la oficina dijo que NO son de este pedido
    odooPickingsFijos: Array.isArray(r.odoo_pickings_fijos) ? r.odoo_pickings_fijos.map(Number) : [],
    odooPickingsDescartados: Array.isArray(r.odoo_pickings_descartados) ? r.odoo_pickings_descartados.map(Number) : [],
    // v8.76 (migración 144): número humano REQ-0001, para cuándo se necesita y de dónde nació
    numero: r.numero ?? null, codigo: codigoRequisicion(r.numero),
    fechaNecesaria: r.fecha_necesaria || null, origen: r.origen || null,
    // v8.80.0 (migración 145): "Salió" — cuándo, quién lo registró, quién lo lleva, foto y origen
    salidaAt: r.salida_at || null, salidaPorNombre: r.salida_por_nombre || null,
    llevadoPorId: r.llevado_por_id || null, llevadoPorNombre: r.llevado_por_nombre || null,
    salidaFotoUrl: r.salida_foto_url || null, salidaOrigen: r.salida_origen || null,
    items: (r.requisicion_items || []).map(i => ({
      id: i.id, descripcion: i.descripcion, cantidad: i.cantidad, unidad: i.unidad || '', despachado: !!i.despachado,
      materialId: i.material_id || null, sistemaId: i.sistema_id || null, // v8.76: renglón amarrado al material del sistema
      estadoCompra: i.estado_compra || null, // v8.39.0
      createdAt: i.created_at || null, // v8.67.0: días en espera en la vista Compras
    })).sort((a, b) => (a.id > b.id ? 1 : -1)),
  };
}
export async function listarRequisiciones({ proyectoId = null, estados = null, ids = null } = {}) {
  // v8.76: ids = solo esas (Rutas: el número REQ de las paradas montadas)
  if (Array.isArray(ids) && !ids.length) return [];
  // En tandas de 150 (la URL de PostgREST no aguanta miles de ids y antes se cortaba en 300 sin avisar).
  if (Array.isArray(ids) && ids.length > 150) {
    const unicos = [...new Set(ids)];
    const out = [];
    for (let i = 0; i < unicos.length; i += 150) {
      out.push(...await listarRequisiciones({ proyectoId, estados, ids: unicos.slice(i, i + 150) }));
    }
    return out;
  }
  // v8.50.5: sin tope de 1,000 (crece a diario con pedidos y despachos)
  const data = await fetchSinTope(() => {
    let q = supabase.from('requisiciones').select('*, requisicion_items(*)').order('created_at', { ascending: false });
    if (proyectoId) q = q.eq('proyecto_id', proyectoId);
    if (Array.isArray(ids)) q = q.in('id', ids);
    if (estados && estados.length) q = q.in('estado', estados);
    return q;
  });
  return (data || []).map(requisicionRowToObj);
}
export async function crearRequisicion({ proyectoId = null, solicitadoPorId, solicitadoPorNombre, urgente, notas, items, esCompra = false, cotizacionUrl = null, tipo = 'obra', modoEntrega = 'envio', clienteNombre = null, referencia = null, odooPickingId = null, odooPickingName = null, estadoCompraInicial = null, fechaNecesaria, origen }) {
  const id = 'req_' + Date.now() + Math.random().toString(36).slice(2, 6);
  // v8.76: fecha_necesaria / origen solo si se mandan (sin la migración 144 no se escriben)
  const extra = {};
  if (fechaNecesaria !== undefined) extra.fecha_necesaria = fechaNecesaria || null;
  if (origen !== undefined) extra.origen = origen || null;
  const { error } = await supabase.from('requisiciones').insert({
    ...extra,
    id, proyecto_id: proyectoId || null, solicitado_por_id: solicitadoPorId || null,
    solicitado_por_nombre: solicitadoPorNombre || null, urgente: !!urgente, notas: notas || null,
    es_compra: !!esCompra, cotizacion_url: cotizacionUrl || null, // v8.39.0
    // v8.48.0: alistos
    tipo: tipo || 'obra', modo_entrega: modoEntrega || 'envio',
    cliente_nombre: clienteNombre || null, referencia: referencia || null,
    odoo_picking_id: odooPickingId || null, odoo_picking_name: odooPickingName || null, // v8.49.5
  });
  if (error) throw error;
  const rows = (items || []).filter(i => (i.descripcion || '').trim()).map((i, n) => ({
    id: id + '_i' + String(n).padStart(2, '0'),
    requisicion_id: id, descripcion: i.descripcion.trim(),
    cantidad: i.cantidad === '' || i.cantidad == null ? null : Number(i.cantidad),
    unidad: i.unidad || null,
    estado_compra: estadoCompraInicial || null, // v8.50.0: solicitud de compra nace 'solicitado'
    // v8.76: material del sistema (solo si el renglón lo trae)
    ...(i.materialId !== undefined ? { material_id: i.materialId || null } : {}),
    ...(i.sistemaId !== undefined ? { sistema_id: i.sistemaId || null } : {}),
  }));
  if (rows.length) {
    const { error: e2 } = await supabase.from('requisicion_items').insert(rows);
    if (e2) {
      // v8.76: sin renglones no sirve: se borra la cabecera para no dejar un pedido vacío
      // en "Nuevas" del almacén (el usuario ve el error y vuelve a enviar).
      try { await supabase.from('requisiciones').delete().eq('id', id); } catch { /* se avisa igual */ }
      throw e2;
    }
  }
  return id;
}
// v8.49.4: confirmar la RECEPCIÓN de una requisición entregada (maestro en obra u oficina),
// siempre corroborada contra la prueba del chofer (foto + firma).
export async function confirmarRecepcionRequisicion(id, { porId = null, porNombre = null, origen = 'obra' } = {}) {
  const { error } = await supabase.from('requisiciones').update({
    recepcion_confirmada_at: new Date().toISOString(),
    recepcion_confirmada_por_id: porId, recepcion_confirmada_por_nombre: porNombre,
    recepcion_origen: origen,
  }).eq('id', id);
  if (error) throw error;
}
// v8.49.4: prueba de entrega del chofer para una requisición (foto + firma + quién recibió).
export async function obtenerPruebaEntrega(requisicionId) {
  const { data, error } = await supabase.from('viaje_paradas')
    .select('entrega_foto_url, entrega_firma_url, recibido_por_nombre, completada_at, viajes(chofer_nombre)')
    .eq('requisicion_id', requisicionId).eq('estado', 'completada')
    .order('completada_at', { ascending: false }).limit(1);
  if (error) throw error;
  const p = data?.[0];
  if (!p) return null;
  return {
    fotoUrl: p.entrega_foto_url || null, firmaUrl: p.entrega_firma_url || null,
    recibidoPorNombre: p.recibido_por_nombre || null, completadaAt: p.completada_at || null,
    choferNombre: p.viajes?.chofer_nombre || null,
  };
}
export async function actualizarRequisicion(id, campos) {
  const u = { updated_at: new Date().toISOString() };
  if (campos.estado !== undefined) {
    u.estado = campos.estado;
    if (campos.estado === 'lista') u.lista_at = new Date().toISOString();
    if (campos.estado === 'entregada') u.entregada_at = new Date().toISOString();
  }
  if (campos.notas !== undefined) u.notas = campos.notas || null;
  if (campos.urgente !== undefined) u.urgente = !!campos.urgente;
  if (campos.cotizacionUrl !== undefined) u.cotizacion_url = campos.cotizacionUrl || null; // v8.39.0
  if (campos.esCompra !== undefined) u.es_compra = !!campos.esCompra;
  // v8.48.0: alistos
  if (campos.modoEntrega !== undefined) u.modo_entrega = campos.modoEntrega || 'envio';
  if (campos.clienteNombre !== undefined) u.cliente_nombre = campos.clienteNombre || null;
  if (campos.referencia !== undefined) u.referencia = campos.referencia || null;
  // v8.80.0: la salida AL/OUT amarrada por código REQ exacto
  if (campos.odooPickingId !== undefined) u.odoo_picking_id = campos.odooPickingId || null;
  if (campos.odooPickingName !== undefined) u.odoo_picking_name = campos.odooPickingName || null;
  const { error } = await supabase.from('requisiciones').update(u).eq('id', id);
  if (error) throw error;
}

// v8.80.0: "SALIÓ" — el material salió del almacén. Pasa a en_ruta (si no estaba ya) y queda
// quién lo lleva. Solo escribe si todavía no tenía salida (no pisa una salida anterior).
export async function registrarSalidaRequisicion(id, { llevadoPorId = null, llevadoPorNombre = null, porId = null, porNombre = null, fotoUrl = null, origen = 'almacen', odooPickingId, odooPickingName, odooPickingsFijos, salidaAt = null, estadosDesde = ['pendiente', 'preparando', 'lista', 'en_ruta'] } = {}) {
  const ahora = new Date().toISOString();
  const u = {
    salida_at: salidaAt || ahora, salida_por_id: porId, salida_por_nombre: porNombre,
    llevado_por_id: llevadoPorId, llevado_por_nombre: llevadoPorNombre,
    salida_foto_url: fotoUrl, salida_origen: origen, estado: 'en_ruta', updated_at: ahora,
  };
  if (odooPickingId !== undefined) u.odoo_picking_id = odooPickingId || null;
  if (odooPickingName !== undefined) u.odoo_picking_name = odooPickingName || null;
  // v8.84: la salida automática fija TODAS las salidas que el amarre le dio (no solo una)
  if (Array.isArray(odooPickingsFijos)) u.odoo_pickings_fijos = [...new Set(odooPickingsFijos.map(Number).filter(Number.isFinite))];
  const { data, error } = await supabase.from('requisiciones').update(u)
    .eq('id', id).is('salida_at', null).in('estado', estadosDesde).select('id');
  if (error) throw error;
  return (data || []).length > 0;
}
// v8.80.0: el chofer arranca la ruta y la salida ya estaba registrada por Odoo sin "quién lo
// lleva": se completa con el chofer (no pisa una persona ya puesta).
export async function completarLlevadoPor(id, { llevadoPorId = null, llevadoPorNombre = null } = {}) {
  const { error } = await supabase.from('requisiciones').update({ llevado_por_id: llevadoPorId, llevado_por_nombre: llevadoPorNombre, updated_at: new Date().toISOString() })
    .eq('id', id).is('llevado_por_id', null).not('salida_at', 'is', null);
  if (error) throw error;
}
// v8.80.0: pasa a en_ruta SOLO si el pedido sigue abierto (nunca revierte uno entregado/cancelado)
export async function marcarEnRutaSiAbierto(id) {
  const { error } = await supabase.from('requisiciones').update({ estado: 'en_ruta', updated_at: new Date().toISOString() })
    .eq('id', id).in('estado', ['pendiente', 'preparando', 'lista']);
  if (error) throw error;
}
// v8.80.0: deshacer un "Salió" marcado por error → vuelve a LISTA sin salida
// v8.84: pickingIds = las salidas de Odoo que el pedido tenía amarradas (las manda la vista).
// Si la salida la registró Odoo solo, quedan DESCARTADAS para el pedido (si no, se volvería a
// amarrar y a registrar sola). El picking propio de un despacho importado no se toca.
export async function deshacerSalidaRequisicion(id, { pickingIds = [] } = {}) {
  const { data: actual, error: e0 } = await supabase.from('requisiciones')
    .select('salida_origen, tipo, odoo_picking_id').eq('id', id).maybeSingle();
  if (e0) throw e0;
  const u = {
    salida_at: null, salida_por_id: null, salida_por_nombre: null, llevado_por_id: null, llevado_por_nombre: null,
    salida_foto_url: null, salida_origen: null, estado: 'lista', updated_at: new Date().toISOString(),
  };
  if (actual?.salida_origen === 'odoo') {
    const { data: arr, error: e1 } = await supabase.from('requisiciones').select('odoo_pickings_descartados, odoo_pickings_fijos').eq('id', id).maybeSingle();
    if (e1) throw e1;
    const quitar = [...new Set([...(pickingIds || []), ...(arr?.odoo_pickings_fijos || [])].map(Number).filter(Number.isFinite))];
    if (actual.odoo_picking_id) quitar.push(Number(actual.odoo_picking_id)); // aunque la vista no haya cargado
    u.odoo_pickings_descartados = [...new Set([...(arr?.odoo_pickings_descartados || []).map(Number), ...quitar])];
    u.odoo_pickings_fijos = [];
    if (actual.tipo !== 'despacho') { u.odoo_picking_id = null; u.odoo_picking_name = null; }
  }
  const { data, error } = await supabase.from('requisiciones').update(u).eq('id', id).eq('estado', 'en_ruta').select('id');
  if (error) throw error;
  return (data || []).length > 0;
}
// v8.84.0: la oficina elige la salida de Odoo de un pedido ("Sí, es de este pedido") …
// No deja elegir una salida que ya está elegida para otro pedido.
export async function fijarSalidaOdoo(id, { pickingId, pickingName }) {
  const pid = Number(pickingId);
  if (!Number.isFinite(pid)) throw new Error('Salida de Odoo sin id');
  const { data: otros, error: e0 } = await supabase.from('requisiciones').select('id, numero, estado')
    .neq('id', id).neq('estado', 'cancelada').or(`odoo_picking_id.eq.${pid},odoo_pickings_fijos.cs.{${pid}}`);
  if (e0) throw e0;
  if ((otros || []).length) throw new Error(`${pickingName || 'Esa salida'} ya está elegida para ${otros.map(o => codigoRequisicion(o.numero) || o.id).join(', ')}. Quítala de ese pedido primero.`);
  const { data: actual, error: e1 } = await supabase.from('requisiciones').select('odoo_picking_id, odoo_pickings_fijos, odoo_pickings_descartados').eq('id', id).maybeSingle();
  if (e1) throw e1;
  const u = {
    odoo_pickings_fijos: [...new Set([...(actual?.odoo_pickings_fijos || []).map(Number), pid])],
    odoo_pickings_descartados: (actual?.odoo_pickings_descartados || []).map(Number).filter(x => x !== pid),
    updated_at: new Date().toISOString(),
  };
  if (!actual?.odoo_picking_id) { u.odoo_picking_id = pid; u.odoo_picking_name = pickingName || null; }
  const { error } = await supabase.from('requisiciones').update(u).eq('id', id);
  if (error) throw error;
}
// … o dice que NO es de este pedido (no se vuelve a sugerir aquí).
export async function descartarSalidaOdoo(id, pickingId) {
  const pid = Number(pickingId);
  const { data: actual, error: e0 } = await supabase.from('requisiciones').select('tipo, odoo_picking_id, odoo_pickings_fijos, odoo_pickings_descartados').eq('id', id).maybeSingle();
  if (e0) throw e0;
  const u = {
    odoo_pickings_descartados: [...new Set([...(actual?.odoo_pickings_descartados || []).map(Number), pid])],
    odoo_pickings_fijos: (actual?.odoo_pickings_fijos || []).map(Number).filter(x => x !== pid),
    updated_at: new Date().toISOString(),
  };
  if (Number(actual?.odoo_picking_id) === pid && actual?.tipo !== 'despacho') { u.odoo_picking_id = null; u.odoo_picking_name = null; }
  const { error } = await supabase.from('requisiciones').update(u).eq('id', id);
  if (error) throw error;
}
export async function actualizarFotoSalida(id, fotoUrl) {
  const { error } = await supabase.from('requisiciones').update({ salida_foto_url: fotoUrl || null }).eq('id', id);
  if (error) throw error;
}
// v8.80.0: pedidos que están en una parada PENDIENTE de una ruta viva (no cancelada ni
// completada). Esos los entrega el chofer: no se ofrece "Entregado"/"Llegó a la obra" ni
// salida automática desde Odoo.
export async function requisicionesConParadaViva(ids = []) {
  const unicos = [...new Set((ids || []).filter(Boolean))];
  const out = new Set();
  for (let i = 0; i < unicos.length; i += 150) {
    const { data, error } = await supabase.from('viaje_paradas').select('requisicion_id, estado, viajes(estado)')
      .in('requisicion_id', unicos.slice(i, i + 150)).eq('estado', 'pendiente');
    if (error) throw error;
    (data || []).forEach(p => { const ev = p.viajes?.estado; if (ev !== 'cancelado' && ev !== 'completado') out.add(p.requisicion_id); });
  }
  return out;
}
export async function subirFotoSalida(blob, reqId) {
  const path = `salidas/${reqId}-${Date.now()}.jpg`;
  const { error } = await supabase.storage.from('documentos-fotos').upload(path, blob, { contentType: 'image/jpeg', upsert: false });
  if (error) throw error;
  const { data } = supabase.storage.from('documentos-fotos').getPublicUrl(path);
  return data.publicUrl;
}
// v8.80.0: al quitar una parada o cancelar una ruta, el pedido vuelve a "lista" SOLO si estaba
// en ruta por esa ruta y no tiene salida registrada (si ya salió de verdad, no se devuelve).
export async function devolverRequisicionALista(id) {
  const { data, error } = await supabase.from('requisiciones').update({ estado: 'lista', updated_at: new Date().toISOString() })
    .eq('id', id).in('estado', ['en_ruta', 'lista']).is('salida_at', null).select('id');
  if (error) throw error;
  return (data || []).length > 0;
}

// v8.48.0: sign-off de un RETIRO — el cliente/tercero pasó a buscar el material.
// Registra quién retiró (nombre + cédula), la firma y una foto opcional, y marca la
// requisición como ENTREGADA. No pasa por Rutas.
export async function subirRetiroAlisto(blob, reqId, tipo) {
  const path = `retiros/${reqId}-${tipo}-${Date.now()}.${tipo === 'firma' ? 'png' : 'jpg'}`;
  const { error } = await supabase.storage.from('documentos-fotos').upload(path, blob, {
    contentType: tipo === 'firma' ? 'image/png' : 'image/jpeg', upsert: false,
  });
  if (error) throw error;
  const { data } = supabase.storage.from('documentos-fotos').getPublicUrl(path);
  return data.publicUrl;
}
export async function registrarRetiroAlisto(id, { porNombre, cedula, firmaUrl = null, fotoUrl = null }) {
  const { error } = await supabase.from('requisiciones').update({
    estado: 'entregada', entregada_at: new Date().toISOString(), retirada_at: new Date().toISOString(),
    retiro_por_nombre: porNombre || null, retiro_cedula: cedula || null,
    retiro_firma_url: firmaUrl || null, retiro_foto_url: fotoUrl || null,
    updated_at: new Date().toISOString(),
  }).eq('id', id);
  if (error) throw error;
}
// v8.49.11 (ticket Erisdania): modificar la solicitud después de enviada — agregar o
// quitar renglones (solo admin/almacén, en pendiente/preparando).
export async function agregarItemRequisicion(requisicionId, { descripcion, cantidad = null, unidad = null, materialId, sistemaId }) {
  const { error } = await supabase.from('requisicion_items').insert({
    id: requisicionId + '_x' + Date.now().toString(36),
    requisicion_id: requisicionId, descripcion: (descripcion || '').trim(),
    cantidad: cantidad === '' || cantidad == null ? null : Number(cantidad), unidad: unidad || null,
    ...(materialId !== undefined ? { material_id: materialId || null } : {}), // v8.76
    ...(sistemaId !== undefined ? { sistema_id: sistemaId || null } : {}),
  });
  if (error) throw error;
}
export async function eliminarItemRequisicion(itemId) {
  const { error } = await supabase.from('requisicion_items').delete().eq('id', itemId);
  if (error) throw error;
}
export async function marcarItemRequisicion(itemId, despachado) {
  const { error } = await supabase.from('requisicion_items').update({ despachado: !!despachado }).eq('id', itemId);
  if (error) throw error;
}
// v8.39.0: flujo de compras por renglón — sin stock → solicitado a compras →
// cotizado → esperando aprobación → comprado. null = en stock / no aplica.
export async function marcarEstadoCompraItem(itemId, estadoCompra) {
  const { error } = await supabase.from('requisicion_items').update({ estado_compra: estadoCompra || null }).eq('id', itemId);
  if (error) throw error;
}
// v8.39.0: la cotización adjunta de una requisición-compra (foto o PDF).
export async function subirCotizacionRequisicion(file, reqId) {
  const ext = (file.name || '').split('.').pop().toLowerCase() || (file.type === 'application/pdf' ? 'pdf' : 'jpg');
  const path = `cotizaciones/${reqId}-${Date.now()}.${ext}`;
  const { error } = await supabase.storage.from('documentos-fotos').upload(path, file, {
    contentType: file.type || 'application/octet-stream', upsert: false,
  });
  if (error) throw error;
  const { data } = supabase.storage.from('documentos-fotos').getPublicUrl(path);
  return data.publicUrl;
}

// ============================================================
// DILIGENCIAS + LUGARES FRECUENTES (v8.40.0)
// Diligencia = algo pendiente de mover (hoy: retiro de material SOBRANTE en obra,
// reportado por el maestro con foto y listado). Vive "sin planificar" en Rutas
// como recordatorio hasta que se monta en un viaje.
// ============================================================
const mapDiligencia = (d) => ({
  id: d.id, tipo: d.tipo, proyectoId: d.proyecto_id, descripcion: d.descripcion || '',
  fotoUrl: d.foto_url || null, estado: d.estado, viajeId: d.viaje_id || null,
  creadoPorNombre: d.creado_por_nombre || '', createdAt: d.created_at,
  asignadaAt: d.asignada_at, completadaAt: d.completada_at,
});

export async function listarDiligencias({ estados = null, proyectoId = null } = {}) {
  let q = supabase.from('diligencias').select('*').order('created_at', { ascending: true });
  if (estados && estados.length) q = q.in('estado', estados);
  if (proyectoId) q = q.eq('proyecto_id', proyectoId);
  const { data, error } = await q;
  if (error) throw error;
  return (data || []).map(mapDiligencia);
}

export async function crearDiligencia({ tipo = 'retiro_sobrante', proyectoId, descripcion, fotoUrl = null, creadoPorId, creadoPorNombre }) {
  const id = 'dil_' + Date.now() + Math.random().toString(36).slice(2, 6);
  const { error } = await supabase.from('diligencias').insert({
    id, tipo, proyecto_id: proyectoId || null, descripcion: descripcion || null,
    foto_url: fotoUrl || null, creado_por_id: creadoPorId || null, creado_por_nombre: creadoPorNombre || null,
  });
  if (error) throw error;
  return id;
}

export async function actualizarDiligencia(id, campos) {
  const u = {};
  if (campos.estado !== undefined) {
    u.estado = campos.estado;
    if (campos.estado === 'asignada') u.asignada_at = new Date().toISOString();
    if (campos.estado === 'completada') u.completada_at = new Date().toISOString();
    if (campos.estado === 'sin_planificar') { u.viaje_id = null; u.asignada_at = null; }
  }
  if (campos.viajeId !== undefined) u.viaje_id = campos.viajeId || null;
  const { error } = await supabase.from('diligencias').update(u).eq('id', id);
  if (error) throw error;
}

export async function actualizarFotoDiligencia(id, fotoUrl) {
  const { error } = await supabase.from('diligencias').update({ foto_url: fotoUrl || null }).eq('id', id);
  if (error) throw error;
}

// v8.42.0: prueba de entrega — foto del material y firma del que recibe (PNG).
export async function subirEntregaParada(blob, paradaId, tipo) {
  const path = `entregas/${paradaId}-${tipo}-${Date.now()}.${tipo === 'firma' ? 'png' : 'jpg'}`;
  const { error } = await supabase.storage.from('documentos-fotos').upload(path, blob, {
    contentType: tipo === 'firma' ? 'image/png' : 'image/jpeg', upsert: false,
  });
  if (error) throw error;
  const { data } = supabase.storage.from('documentos-fotos').getPublicUrl(path);
  return data.publicUrl;
}

// v8.42.0: documento de la parada (OC/cotización/factura — imagen o PDF).
export async function subirDocParada(file, viajeId) {
  const ext = (file.name || '').split('.').pop().toLowerCase() || (file.type === 'application/pdf' ? 'pdf' : 'jpg');
  const path = `paradas/${viajeId}-${Date.now()}.${ext}`;
  const { error } = await supabase.storage.from('documentos-fotos').upload(path, file, {
    contentType: file.type || 'application/octet-stream', upsert: false,
  });
  if (error) throw error;
  const { data } = supabase.storage.from('documentos-fotos').getPublicUrl(path);
  return data.publicUrl;
}

// Foto del sobrante — SIEMPRE comprimida antes (comprimirImagenABlob en el caller).
export async function subirFotoSobrante(blob, diligenciaId) {
  const path = `sobrantes/${diligenciaId}-${Date.now()}.jpg`;
  const { error } = await supabase.storage.from('documentos-fotos').upload(path, blob, {
    contentType: 'image/jpeg', upsert: false,
  });
  if (error) throw error;
  const { data } = supabase.storage.from('documentos-fotos').getPublicUrl(path);
  return data.publicUrl;
}

// ---- SUPLIDORES con locaciones (v8.41.0, espejo de Odoo) ----
// v8.49.13: estaciones de combustible habilitadas para la tarjeta flotilla.
export async function listarEstacionesCombustible() {
  const { data, error } = await supabase.from('estaciones_combustible').select('*').eq('activo', true).order('nombre');
  if (error) { console.warn('estaciones:', error.message); return []; }
  return (data || []).map(e => ({ id: e.id, nombre: e.nombre, direccion: e.direccion || '', provincia: e.provincia || '', lat: e.lat, lng: e.lng }));
}
export async function listarSuplidores() {
  const { data, error } = await supabase.from('suplidores').select('*, suplidor_locaciones(*)').eq('activo', true).order('nombre');
  if (error) throw error;
  return (data || []).map(s => ({
    id: s.id, nombre: s.nombre, rnc: s.rnc || '', odooPartnerId: s.odoo_partner_id || null, email: s.email || '', // v8.49.12
    locaciones: (s.suplidor_locaciones || []).filter(l => l.activo !== false)
      .map(l => ({ id: l.id, nombre: l.nombre, lat: l.lat, lng: l.lng, nota: l.nota || '' }))
      .sort((a, b) => (a.nombre || '').localeCompare(b.nombre || '')),
  }));
}
export async function crearSuplidor({ nombre, rnc = null, odooPartnerId = null }) {
  const id = 'sup_' + Date.now();
  const { error } = await supabase.from('suplidores').insert({ id, nombre, rnc: rnc || null, odoo_partner_id: odooPartnerId ?? null });
  if (error) throw error;
  return id;
}
// v8.49.12 (pedido de Leo): autorización de retiro en suplidor — queda registrada y se
// envía por correo al suplidor con quién retira.
export async function crearAutorizacionRetiro(a) {
  const id = 'aut_' + Date.now() + Math.random().toString(36).slice(2, 5);
  const { error } = await supabase.from('autorizaciones_retiro').insert({
    id, suplidor_id: a.suplidorId || null, suplidor_nombre: a.suplidorNombre, suplidor_email: a.suplidorEmail,
    materiales: a.materiales, referencia: a.referencia || null,
    retira_nombre: a.retiraNombre, retira_cedula: a.retiraCedula || null, vehiculo: a.vehiculo || null,
    enviado_por_id: a.enviadoPorId || null, enviado_por_nombre: a.enviadoPorNombre || null,
  });
  if (error) throw error;
  return id;
}
export async function marcarAutorizacionEnviada(id) {
  await supabase.from('autorizaciones_retiro').update({ email_enviado: true }).eq('id', id);
}
export async function listarAutorizacionesRetiro({ limit = 30 } = {}) {
  const { data, error } = await supabase.from('autorizaciones_retiro').select('*').order('created_at', { ascending: false }).limit(limit);
  if (error) { console.warn('autorizaciones:', error.message); return []; }
  return (data || []).map(a => ({
    id: a.id, createdAt: a.created_at, suplidorNombre: a.suplidor_nombre, suplidorEmail: a.suplidor_email,
    materiales: a.materiales, referencia: a.referencia || '', retiraNombre: a.retira_nombre,
    retiraCedula: a.retira_cedula || '', vehiculo: a.vehiculo || '', enviadoPorNombre: a.enviado_por_nombre || '',
    emailEnviado: !!a.email_enviado,
  }));
}
export async function actualizarSuplidor(id, campos) {
  const u = {};
  if (campos.email !== undefined) u.email = campos.email || null; // v8.49.12
  if (campos.nombre !== undefined) u.nombre = campos.nombre;
  if (campos.rnc !== undefined) u.rnc = campos.rnc || null;
  if (campos.odooPartnerId !== undefined) u.odoo_partner_id = campos.odooPartnerId ?? null;
  if (campos.activo !== undefined) u.activo = campos.activo;
  const { error } = await supabase.from('suplidores').update(u).eq('id', id);
  if (error) throw error;
}
export async function crearLocacionSuplidor({ suplidorId, nombre, lat = null, lng = null, nota = null }) {
  const id = 'sl_' + Date.now();
  const { error } = await supabase.from('suplidor_locaciones').insert({ id, suplidor_id: suplidorId, nombre, lat, lng, nota });
  if (error) throw error;
  return id;
}
export async function eliminarLocacionSuplidor(id) {
  const { error } = await supabase.from('suplidor_locaciones').update({ activo: false }).eq('id', id);
  if (error) throw error;
}

export async function listarLugaresLogisticos() {
  const { data, error } = await supabase.from('lugares_logisticos').select('*').eq('activo', true).order('tipo').order('nombre');
  if (error) throw error;
  return (data || []).map(l => ({ id: l.id, tipo: l.tipo, nombre: l.nombre, lat: l.lat, lng: l.lng, nota: l.nota || '' }));
}
export async function crearLugarLogistico({ tipo, nombre, lat, lng, nota }) {
  const id = 'lug_' + Date.now();
  const { error } = await supabase.from('lugares_logisticos').insert({ id, tipo: tipo || 'suplidor', nombre, lat: lat ?? null, lng: lng ?? null, nota: nota || null });
  if (error) throw error;
  return id;
}
export async function eliminarLugarLogistico(id) {
  const { error } = await supabase.from('lugares_logisticos').update({ activo: false }).eq('id', id);
  if (error) throw error;
}

function viajeRowToObj(v) {
  return {
    id: v.id, fecha: v.fecha, choferId: v.chofer_id, choferNombre: v.chofer_nombre || '',
    vehiculo: v.vehiculo || '', vehiculoId: v.vehiculo_id || null, tipoEnvio: v.tipo_envio || 'camion', estado: v.estado,
    horaInicio: v.hora_inicio, horaFin: v.hora_fin, notas: v.notas || '', creadoPorId: v.creado_por_id,
    gpsRevisadoAt: v.gps_revisado_at || null, // v8.75: última vez que se cruzó con el GPS
    paradas: (v.viaje_paradas || []).map(p => ({
      id: p.id, orden: p.orden || 0, tipo: p.tipo, lugar: p.lugar || '',
      proyectoId: p.proyecto_id, requisicionId: p.requisicion_id,
      diligenciaId: p.diligencia_id || null, lat: p.lat ?? null, lng: p.lng ?? null, // v8.40.0
      docUrl: p.doc_url || null, docNombre: p.doc_nombre || null, // v8.42.0
      entregaFotoUrl: p.entrega_foto_url || null, entregaFirmaUrl: p.entrega_firma_url || null, recibidoPorNombre: p.recibido_por_nombre || null, // v8.42.0 prueba de entrega
      descripcion: p.descripcion || '', estado: p.estado, completadaAt: p.completada_at, notas: p.notas || '',
      // v8.75: visita detectada por GPS + quién la marcó hecha ('chofer' | 'oficina' | 'gps')
      llegadaGpsAt: p.llegada_gps_at || null, salidaGpsAt: p.salida_gps_at || null,
      permanenciaGpsS: p.permanencia_gps_s ?? null, distanciaGpsM: p.distancia_gps_m ?? null,
      completadaPor: p.completada_por || null,
      completadaLat: p.completada_lat != null ? Number(p.completada_lat) : null,
      completadaLng: p.completada_lng != null ? Number(p.completada_lng) : null,
    })).sort((a, b) => a.orden - b.orden),
  };
}
export async function listarViajes({ fecha = null, desde = null, hasta = null, choferId = null, vehiculoId = null } = {}) {
  let q = supabase.from('viajes').select('*, viaje_paradas(*)').order('fecha', { ascending: false });
  if (fecha) q = q.eq('fecha', fecha);
  if (desde) q = q.gte('fecha', desde);
  if (hasta) q = q.lte('fecha', hasta);
  if (choferId) q = q.eq('chofer_id', choferId);
  if (vehiculoId) q = q.eq('vehiculo_id', vehiculoId); // v8.41.0
  const { data, error } = await q;
  if (error) throw error;
  return (data || []).map(viajeRowToObj);
}
export async function crearViaje({ fecha, choferId, choferNombre, vehiculo, vehiculoId = null, tipoEnvio, notas, creadoPorId }) {
  const id = 'vj_' + Date.now() + Math.random().toString(36).slice(2, 6);
  const { error } = await supabase.from('viajes').insert({
    id, fecha, chofer_id: choferId || null, chofer_nombre: choferNombre || null,
    vehiculo: vehiculo || null, vehiculo_id: vehiculoId || null, // v8.41.0: vehículo real de la flota
    tipo_envio: tipoEnvio || 'camion', notas: notas || null,
    creado_por_id: creadoPorId || null,
  });
  if (error) throw error;
  return id;
}
export async function actualizarViaje(id, campos) {
  const u = { updated_at: new Date().toISOString() };
  if (campos.estado !== undefined) u.estado = campos.estado;
  if (campos.horaInicio !== undefined) u.hora_inicio = campos.horaInicio;
  if (campos.horaFin !== undefined) u.hora_fin = campos.horaFin;
  if (campos.notas !== undefined) u.notas = campos.notas || null;
  if (campos.vehiculo !== undefined) u.vehiculo = campos.vehiculo || null;
  // v8.75: editar en línea chofer / vehículo / fecha desde Rutas (solo las claves presentes)
  if (campos.choferId !== undefined) u.chofer_id = campos.choferId || null;
  if (campos.choferNombre !== undefined) u.chofer_nombre = campos.choferNombre || null;
  if (campos.vehiculoId !== undefined) u.vehiculo_id = campos.vehiculoId || null;
  if (campos.fecha !== undefined && campos.fecha) u.fecha = campos.fecha;
  const { error } = await supabase.from('viajes').update(u).eq('id', id);
  if (error) throw error;
}
export async function eliminarViaje(id) {
  const { error } = await supabase.from('viajes').delete().eq('id', id);
  if (error) throw error;
}
export async function agregarParada({ viajeId, orden, tipo, lugar, proyectoId, requisicionId, descripcion, diligenciaId = null, lat = null, lng = null, docUrl = null, docNombre = null }) {
  const id = 'vp_' + Date.now() + Math.random().toString(36).slice(2, 6);
  const { error } = await supabase.from('viaje_paradas').insert({
    id, viaje_id: viajeId, orden: orden || 0, tipo: tipo || 'entrega',
    lugar: lugar || null, proyecto_id: proyectoId || null, requisicion_id: requisicionId || null,
    diligencia_id: diligenciaId || null, lat, lng, // v8.40.0
    doc_url: docUrl || null, doc_nombre: docNombre || null, // v8.42.0: OC/cotización para mostrar al retirar
    descripcion: descripcion || null,
  });
  if (error) throw error;
  return id;
}
export async function actualizarParada(id, campos) {
  const u = {};
  if (campos.estado !== undefined) {
    u.estado = campos.estado;
    u.completada_at = campos.estado === 'completada' ? new Date().toISOString() : null;
  }
  if (campos.orden !== undefined) u.orden = campos.orden;
  if (campos.notas !== undefined) u.notas = campos.notas || null;
  // v8.42.0: prueba de entrega (foto + firma del que recibe)
  if (campos.entregaFotoUrl !== undefined) u.entrega_foto_url = campos.entregaFotoUrl || null;
  if (campos.entregaFirmaUrl !== undefined) u.entrega_firma_url = campos.entregaFirmaUrl || null;
  if (campos.recibidoPorNombre !== undefined) u.recibido_por_nombre = campos.recibidoPorNombre || null;
  // v8.75: quién la marcó hecha ('chofer' | 'oficina' | 'gps') y dónde
  if (campos.completadaPor !== undefined) u.completada_por = campos.completadaPor || null;
  if (campos.completadaLat !== undefined) u.completada_lat = campos.completadaLat ?? null;
  if (campos.completadaLng !== undefined) u.completada_lng = campos.completadaLng ?? null;
  if (campos.completadaAt !== undefined && campos.estado === 'completada') u.completada_at = campos.completadaAt; // hora real (ej. llegada por GPS)
  const { error } = await supabase.from('viaje_paradas').update(u).eq('id', id);
  if (error) throw error;
  // v8.40.0: si la parada completada venía de una diligencia (retiro de sobrante),
  // la diligencia se cierra sola — el recordatorio desaparece de Rutas.
  if (campos.estado === 'completada') {
    try {
      const { data: p } = await supabase.from('viaje_paradas').select('diligencia_id').eq('id', id).maybeSingle();
      if (p?.diligencia_id) {
        await supabase.from('diligencias').update({ estado: 'completada', completada_at: new Date().toISOString() }).eq('id', p.diligencia_id);
      }
    } catch (e) { /* no bloquear la parada */ }
  }
}
export async function eliminarParada(id) {
  const { error } = await supabase.from('viaje_paradas').delete().eq('id', id);
  if (error) throw error;
}

// v8.75: reordenar las paradas de un viaje — orden = posición (1..n). Solo escribe
// las filas cuyo orden cambió (arrastrar una parada toca pocas filas).
export async function reordenarParadas(viajeId, idsEnOrden) {
  const ids = (idsEnOrden || []).filter(Boolean);
  if (!viajeId || !ids.length) return;
  const { data, error } = await supabase.from('viaje_paradas').select('id, orden').eq('viaje_id', viajeId);
  if (error) throw error;
  const actual = new Map((data || []).map(r => [r.id, r.orden]));
  const cambios = ids.map((id, i) => ({ id, orden: i + 1 })).filter(c => actual.has(c.id) && actual.get(c.id) !== c.orden);
  const res = await Promise.all(cambios.map(c => supabase.from('viaje_paradas').update({ orden: c.orden }).eq('id', c.id)));
  const fallo = res.find(r => r.error);
  if (fallo) throw fallo.error;
}

// v8.75: duplicar un viaje para otro día (ruta que se repite). Copia el viaje como
// 'planificado' sin horas y SOLO sus paradas libres pendientes (paradasParaDuplicar):
// las de requisición o retiro de sobrante no se copian (serían entregas fantasma sin
// su amarre) y las hechas o canceladas tampoco. Devuelve el viaje nuevo.
// creadoPorId: quien duplica (si no viene, queda el autor de la ruta original).
export async function duplicarViaje(viajeId, { fecha, choferId, vehiculoId, creadoPorId } = {}) {
  if (!fecha) throw new Error('Falta la fecha del viaje nuevo');
  const { data: v, error } = await supabase.from('viajes').select('*, viaje_paradas(*)').eq('id', viajeId).single();
  if (error) throw error;
  let choferNombre = v.chofer_nombre || null;
  const nuevoChoferId = choferId !== undefined ? (choferId || null) : v.chofer_id;
  if (choferId !== undefined && choferId && choferId !== v.chofer_id) {
    const { data: per } = await supabase.from('personal').select('nombre').eq('id', choferId).maybeSingle();
    choferNombre = per?.nombre || choferNombre;
  }
  let vehiculo = v.vehiculo || null;
  const nuevoVehiculoId = vehiculoId !== undefined ? (vehiculoId || null) : (v.vehiculo_id || null);
  if (vehiculoId !== undefined && vehiculoId && vehiculoId !== v.vehiculo_id) {
    const { data: veh } = await supabase.from('vehiculos').select('marca, modelo, placa').eq('id', vehiculoId).maybeSingle();
    if (veh) vehiculo = `${veh.marca || ''} ${veh.modelo || ''}${veh.placa ? ` · ${veh.placa}` : ''}`.trim();
  }
  const id = 'vj_' + Date.now() + Math.random().toString(36).slice(2, 6);
  const { error: e1 } = await supabase.from('viajes').insert({
    id, fecha, chofer_id: nuevoChoferId, chofer_nombre: choferNombre,
    vehiculo, vehiculo_id: nuevoVehiculoId, tipo_envio: v.tipo_envio || 'camion',
    estado: 'planificado', notas: null, creado_por_id: creadoPorId || v.creado_por_id || null,
  });
  if (e1) throw e1;
  const paradas = paradasParaDuplicar(v.viaje_paradas);
  if (paradas.length) {
    const base = Date.now();
    const filas = paradas.map((p, i) => ({
      id: 'vp_' + (base + i) + Math.random().toString(36).slice(2, 6), viaje_id: id, orden: i + 1,
      tipo: p.tipo || 'entrega', lugar: p.lugar || null, proyecto_id: p.proyecto_id || null,
      lat: p.lat ?? null, lng: p.lng ?? null, descripcion: p.descripcion || null,
      doc_url: p.doc_url || null, doc_nombre: p.doc_nombre || null, estado: 'pendiente',
    }));
    const { error: e2 } = await supabase.from('viaje_paradas').insert(filas);
    if (e2) { await supabase.from('viajes').delete().eq('id', id); throw e2; }
  }
  const { data: nuevo, error: e3 } = await supabase.from('viajes').select('*, viaje_paradas(*)').eq('id', id).single();
  if (e3) throw e3;
  return viajeRowToObj(nuevo);
}

// ============================================================
// v8.30.0: Órdenes de Cambio (aumentos de volumen / alcance)
// ============================================================
function ordenCambioRowToObj(r) {
  return {
    id: r.id, proyectoId: r.proyecto_id, numero: r.numero, tipo: r.tipo, estado: r.estado,
    motivo: r.motivo || '', lineas: r.lineas || [], montoTotal: Number(r.monto_total) || 0,
    creadoPorId: r.creado_por_id, creadoPorNombre: r.creado_por_nombre || '',
    enviadaAt: r.enviada_at, enviadaA: r.enviada_a || '',
    aprobadaPorCliente: r.aprobada_por_cliente || '', aprobadaVia: r.aprobada_via || '',
    aprobadaAt: r.aprobada_at, aprobadaNota: r.aprobada_nota || '',
    aplicadaAt: r.aplicada_at, createdAt: r.created_at,
    notas: r.notas || '', adjuntos: Array.isArray(r.adjuntos) ? r.adjuntos : [], // v8.113.0
  };
}
export async function listarOrdenesCambio(proyectoId = null) {
  let q = supabase.from('ordenes_cambio').select('*').order('created_at', { ascending: false });
  if (proyectoId) q = q.eq('proyecto_id', proyectoId);
  const { data, error } = await q;
  if (error) throw error;
  return (data || []).map(ordenCambioRowToObj);
}
export async function crearOrdenCambio(oc) {
  const { data: prev } = await supabase.from('ordenes_cambio')
    .select('numero').eq('proyecto_id', oc.proyectoId).order('numero', { ascending: false }).limit(1);
  const numero = ((prev && prev[0]?.numero) || 0) + 1;
  const id = 'oc_' + Date.now() + Math.random().toString(36).slice(2, 6);
  const { error } = await supabase.from('ordenes_cambio').insert({
    id, proyecto_id: oc.proyectoId, numero, tipo: oc.tipo || 'aumento',
    motivo: oc.motivo || null, lineas: oc.lineas || [],
    monto_total: Number(oc.montoTotal) || 0,
    creado_por_id: oc.creadoPorId || null, creado_por_nombre: oc.creadoPorNombre || null,
  });
  if (error) throw error;
  const ctx = getAuditContext();
  registrarAudit({
    usuarioId: ctx.usuarioId, usuarioNombre: ctx.usuarioNombre,
    accion: 'orden_cambio.creada', recursoTipo: 'orden_cambio', recursoId: id,
    recursoNombre: `OC-${numero}`, datosDespues: { proyectoId: oc.proyectoId, montoTotal: oc.montoTotal },
    severidad: 'info',
  });
  return { id, numero };
}
export async function actualizarOrdenCambio(id, campos) {
  const u = { updated_at: new Date().toISOString() };
  if (campos.estado !== undefined) u.estado = campos.estado;
  if (campos.enviadaA !== undefined) { u.enviada_a = campos.enviadaA || null; u.enviada_at = new Date().toISOString(); }
  if (campos.aprobadaPorCliente !== undefined) u.aprobada_por_cliente = campos.aprobadaPorCliente || null;
  if (campos.aprobadaVia !== undefined) u.aprobada_via = campos.aprobadaVia || null;
  if (campos.aprobadaNota !== undefined) u.aprobada_nota = campos.aprobadaNota || null;
  if (campos.estado === 'aprobada_cliente') u.aprobada_at = new Date().toISOString();
  if (campos.estado === 'aplicada') { u.aplicada_at = new Date().toISOString(); u.aplicada_por_id = campos.aplicadaPorId || null; }
  if (Array.isArray(campos.lineas)) u.lineas = campos.lineas; // v8.77.0: amarre línea → área creada
  // v8.113.0: abrir y editar la OC — notas, adjuntos, motivo, tipo y total
  if (campos.notas !== undefined) u.notas = campos.notas || null;
  if (Array.isArray(campos.adjuntos)) u.adjuntos = campos.adjuntos;
  if (campos.motivo !== undefined) u.motivo = campos.motivo || null;
  if (campos.tipo !== undefined) u.tipo = campos.tipo;
  if (campos.montoTotal !== undefined) u.monto_total = Number(campos.montoTotal) || 0;
  const { error } = await supabase.from('ordenes_cambio').update(u).eq('id', id);
  if (error) throw error;
  const ctx = getAuditContext();
  registrarAudit({
    usuarioId: ctx.usuarioId, usuarioNombre: ctx.usuarioNombre,
    accion: 'orden_cambio.' + (campos.estado || 'actualizada'), recursoTipo: 'orden_cambio', recursoId: id,
    severidad: campos.estado === 'aplicada' ? 'warning' : 'info',
  });
}
// v8.113.0: sube un archivo de la OC (PDF firmado, foto, plano) y devuelve { nombre, url, tipo, subidoAt }
export async function subirAdjuntoOrdenCambio(fileOrBlob, ocId, nombre) {
  const limpio = String(nombre || 'archivo').replace(/[^\w.\-]+/g, '_').slice(-80);
  const path = `ordenes-cambio/${ocId}/${Date.now()}-${limpio}`;
  const contentType = fileOrBlob?.type || 'application/octet-stream';
  const { error } = await supabase.storage.from('documentos-fotos').upload(path, fileOrBlob, { contentType, upsert: false });
  if (error) throw error;
  const { data } = supabase.storage.from('documentos-fotos').getPublicUrl(path);
  return { nombre: nombre || limpio, url: data.publicUrl, tipo: contentType, subidoAt: new Date().toISOString() };
}
export async function eliminarOrdenCambio(id) {
  const { error } = await supabase.from('ordenes_cambio').delete().eq('id', id).eq('estado', 'borrador');
  if (error) throw error;
}

// ============================================================
// v8.30.2: Resumen de actividad ERP (tablero Carga y Actividad)
// Quién hizo qué y cuándo — todo sale de los autores/fechas que las
// tablas ya guardan; nadie reporta nada a mano.
// ============================================================
export async function resumenActividadERP(desdeFecha) {
  const iso = desdeFecha + 'T00:00:00';
  const [jor, rep, aju, his, req, via, fac, caja, tar, cub, oc, colaReq] = await Promise.all([
    supabase.from('jornadas').select('iniciada_por_id, finalizada_por_id').gte('fecha', desdeFecha),
    supabase.from('reportes').select('supervisor_id').gte('fecha', desdeFecha),
    supabase.from('ajustes_nomina').select('creado_por_id').gte('created_at', iso),
    supabase.from('historial_estados').select('cambiado_por_id').gte('created_at', iso),
    supabase.from('requisiciones').select('solicitado_por_id, estado, created_at, lista_at, entregada_at').gte('created_at', iso),
    supabase.from('viajes').select('chofer_id, viaje_paradas(estado)').gte('fecha', desdeFecha),
    supabase.from('facturas_odoo').select('creado_por_id').gte('created_at', iso),
    supabase.from('caja_chica_movimientos').select('creado_por_id, aprobado_por_id').gte('created_at', iso),
    supabase.from('tareas').select('completada_por_id').eq('completada', true).gte('completada_at', iso),
    supabase.from('cubicaciones').select('creado_por_id').gte('created_at', iso),
    supabase.from('ordenes_cambio').select('creado_por_id').gte('created_at', iso),
    supabase.from('requisiciones').select('id', { count: 'exact', head: true }).in('estado', ['pendiente', 'preparando', 'lista']),
  ]);
  const por = {};
  const add = (id, k) => { if (!id) return; por[id] = por[id] || {}; por[id][k] = (por[id][k] || 0) + 1; };
  (jor.data || []).forEach(j => { add(j.iniciada_por_id, 'jornadasAbiertas'); add(j.finalizada_por_id, 'jornadasCerradas'); });
  (rep.data || []).forEach(r => add(r.supervisor_id, 'reportes'));
  (aju.data || []).forEach(x => add(x.creado_por_id, 'ajustes'));
  (his.data || []).forEach(x => add(x.cambiado_por_id, 'estados'));
  (req.data || []).forEach(x => add(x.solicitado_por_id, 'pedidos'));
  (via.data || []).forEach(v => (v.viaje_paradas || []).forEach(p => { if (p.estado === 'completada') add(v.chofer_id, 'paradas'); }));
  (fac.data || []).forEach(x => add(x.creado_por_id, 'facturas'));
  (caja.data || []).forEach(x => { add(x.creado_por_id, 'cajaReportada'); add(x.aprobado_por_id, 'cajaAprobada'); });
  (tar.data || []).forEach(x => add(x.completada_por_id, 'tareas'));
  (cub.data || []).forEach(x => add(x.creado_por_id, 'cubicaciones'));
  (oc.data || []).forEach(x => add(x.creado_por_id, 'ordenesCambio'));

  const prom = (arr) => arr.length ? arr.reduce((s, x) => s + x, 0) / arr.length : null;
  const hrs = (a, b) => (new Date(b) - new Date(a)) / 3600000;
  const reqs = req.data || [];
  return {
    porPersona: por,
    ciclos: {
      pedidoALista: prom(reqs.filter(r => r.lista_at).map(r => hrs(r.created_at, r.lista_at))),
      listaAEntrega: prom(reqs.filter(r => r.lista_at && r.entregada_at).map(r => hrs(r.lista_at, r.entregada_at))),
    },
    colas: { pedidosEnCola: colaReq.count || 0 },
  };
}

// ============================================================
// v8.30.4: Revisión de reportes por el supervisor
// ============================================================
export async function revisarReporte(reporteId, { revisadoPorId, revisadoPorNombre, observacion = null }) {
  const { error } = await supabase.from('reportes').update({
    revisado_por_id: revisadoPorId,
    revisado_por_nombre: revisadoPorNombre || null,
    revisado_at: new Date().toISOString(),
    observacion_supervisor: observacion || null,
  }).eq('id', reporteId);
  if (error) throw error;
}

// ============================================================
// v8.31.0: Bono comercial (Edwin) — fuentes de datos
// ============================================================
export async function listarSolicitudesLevantamiento({ desde = null } = {}) {
  let q = supabase.from('solicitudes_levantamiento').select('id, created_at, resuelto_at, resuelto_por_id, estado');
  if (desde) q = q.gte('created_at', desde + 'T00:00:00');
  const { data, error } = await q;
  if (error) throw error;
  return data || [];
}
export async function listarTareasPorTipo(tipo, { desde = null } = {}) {
  let q = supabase.from('tareas').select('*').eq('tipo', tipo);
  if (desde) q = q.gte('created_at', desde + 'T00:00:00');
  const { data, error } = await q;
  if (error) throw error;
  return (data || []).map(t => ({
    id: t.id, tipo: t.tipo, titulo: t.titulo,
    asignadaAId: t.asignada_a_id, fechaLimite: t.fecha_limite,
    completada: t.completada, completadaAt: t.completada_at, createdAt: t.created_at,
  }));
}

// ============================================================
// v8.31.1: Proyecto COMPLETO — creación correcta + notificación inmediata
// Regla: proyecto aprobado en Odoo = completo en el ERP el mismo día.
// ============================================================
export async function listarCajaMovimientosRango(desde) {
  const { data, error } = await supabase.from('caja_chica_movimientos')
    .select('creado_por_id, fecha, created_at').gte('fecha', desde);
  if (error) throw error;
  return data || [];
}

// Chequeo server-shape (row de proyectos) — espejo de lib/helpers/proyectoCompleto.
export async function faltantesProyectoServidor(proyectoId) {
  const { data: p } = await supabase.from('proyectos')
    .select('id, cliente, nombre, referencia_odoo, ubicacion_lat, ubicacion_lng, contacto_principal_id, contacto_cliente_nombre, contacto_cliente_telefono, contacto_cliente_email, areas, sistema_id, valor_cotizacion, supervisor_id, maestro_id')
    .eq('id', proyectoId).maybeSingle();
  if (!p) return { faltantes: ['proyecto no encontrado'], p: null };
  const faltantes = [];
  if (!((p.cliente || p.nombre || '').trim())) faltantes.push('nombre del cliente');
  const legacy = `${p.contacto_cliente_nombre || ''}${p.contacto_cliente_telefono || ''}${p.contacto_cliente_email || ''}`.trim();
  if (!p.contacto_principal_id && !legacy) faltantes.push('contacto del cliente');
  if (p.ubicacion_lat == null || p.ubicacion_lng == null) faltantes.push('ubicación GPS');
  const areas = p.areas || [];
  if (areas.length === 0) faltantes.push('áreas del proyecto');
  else {
    if (areas.some(a => !(Number(a.m2) > 0))) faltantes.push('m² en todas las áreas');
    if (areas.some(a => !(a.sistemaId || p.sistema_id))) faltantes.push('sistema en todas las áreas');
  }
  const sids = [...new Set([p.sistema_id, ...areas.map(a => a.sistemaId)].filter(Boolean))];
  if (sids.length === 0) faltantes.push('sistema del proyecto');
  else {
    const { data: ss } = await supabase.from('sistemas').select('id, data').in('id', sids);
    const sinTareas = sids.some(sid => !((ss || []).find(s => s.id === sid)?.data?.tareas?.length > 0));
    if (sinTareas) faltantes.push('tareas del sistema');
  }
  if (!(Number(p.valor_cotizacion) > 0)) faltantes.push('valor de la cotización');
  if (!p.supervisor_id) faltantes.push('supervisor asignado');
  if (!p.maestro_id) faltantes.push('maestro asignado');
  return { faltantes, p };
}

// Auto-llenar desde el LEVANTAMIENTO: si el proyecto no tiene ubicación, la toma
// del site del levantamiento cuya referencia_odoo coincide con la del proyecto.
export async function enriquecerProyectoDesdeLevantamiento(proyectoId) {
  try {
    const { data: p } = await supabase.from('proyectos')
      .select('id, referencia_odoo, ubicacion_lat, ubicacion_lng, ubicacion_id, cliente_id').eq('id', proyectoId).maybeSingle();
    if (!p?.referencia_odoo) return false;
    const faltaCoords = p.ubicacion_lat == null || p.ubicacion_lng == null;
    if (!faltaCoords && p.ubicacion_id) return false;
    const { data: sites } = await supabase.schema('surveys').from('sites')
      .select('latitude, longitude, address, ubicacion_id, cliente_id').eq('referencia_odoo', p.referencia_odoo).limit(5);
    const s = (sites || []).find(x => x.latitude != null) || sites?.[0];
    if (!s) return false;
    const patch = {};
    if (faltaCoords && s.latitude != null) { patch.ubicacion_lat = Number(s.latitude); patch.ubicacion_lng = Number(s.longitude); }
    // v8.85.2: la obra hereda la UBICACIÓN del levantamiento de su misma cotización (si es del mismo
    // cliente, o si la obra no tiene cliente: entonces también el cliente).
    const conUbic = (sites || []).find(x => x.ubicacion_id);
    if (!p.ubicacion_id && conUbic) {
      const { data: u } = await supabase.from('cliente_ubicaciones').select('id, cliente_id').eq('id', conUbic.ubicacion_id).maybeSingle();
      if (u && (!p.cliente_id || u.cliente_id === p.cliente_id)) {
        patch.ubicacion_id = u.id;
        if (!p.cliente_id) patch.cliente_id = u.cliente_id;
      }
    }
    if (!Object.keys(patch).length) return false;
    await supabase.from('proyectos').update(patch).eq('id', proyectoId);
    return true;
  } catch (e) { console.warn('enriquecerDesdeLevantamiento:', e?.message); return false; }
}

// Notificación INMEDIATA a Miguel y Erisdania cuando un proyecto aprobado quedó
// incompleto (primero intenta auto-llenar desde el levantamiento).
const EMAILS_CREACION_PROYECTOS = ['mmartinez@supertechos.com.do', 'eperez@supertechos.com.do'];
export async function notificarProyectoIncompleto(proyectoId) {
  try {
    await enriquecerProyectoDesdeLevantamiento(proyectoId);
    const { faltantes, p } = await faltantesProyectoServidor(proyectoId);
    if (!p || faltantes.length === 0) return { completo: true };
    const etiqueta = [p.referencia_odoo, p.cliente || p.nombre].filter(Boolean).join(' · ');
    const html = `<div style="font-family:Arial,sans-serif;max-width:560px">
      <h2 style="color:#D71920">🧩 Proyecto aprobado con información incompleta</h2>
      <p style="font-size:14px"><b>${etiqueta}</b></p>
      <p style="font-size:13px">La regla: un proyecto aprobado queda completo en el ERP <b>el mismo día</b>. Le falta:</p>
      <ul style="font-size:13px">${faltantes.map(f => `<li>${f}</li>`).join('')}</ul>
      <p style="font-size:12px;color:#666">Complétenlo hoy — este pendiente cuenta para el KPI "Proyectos creados completos". Si la ubicación existe en el levantamiento, el sistema la toma sola al reintentar.</p>
      <p style="font-size:12px;color:#666">— ERP Super Techos</p></div>`;
    enviarCorreoReporte(EMAILS_CREACION_PROYECTOS, `🧩 Completar proyecto: ${etiqueta}`, html);
    return { completo: false, faltantes };
  } catch (e) { console.warn('notificarProyectoIncompleto:', e?.message); return { error: e?.message }; }
}

// ============================================================
// v8.33.0: Log de eventos del vehículo (mantenimientos, fallas, choques, daños)
// ============================================================
function eventoVehiculoRowToObj(r) {
  return {
    id: r.id, vehiculoId: r.vehiculo_id, tipo: r.tipo, fecha: r.fecha,
    km: r.km != null ? Number(r.km) : null, descripcion: r.descripcion || '',
    costoRd: r.costo_rd != null ? Number(r.costo_rd) : null, taller: r.taller || '',
    reportadoPorId: r.reportado_por_id, reportadoPorNombre: r.reportado_por_nombre || '',
    estado: r.estado || 'abierto', resueltoAt: r.resuelto_at, resueltoNota: r.resuelto_nota || '',
    // v8.51.0: protocolo de averías — trazabilidad completa
    sintoma: r.sintoma || null, gravedad: r.gravedad || null,
    lat: r.lat != null ? Number(r.lat) : null, lng: r.lng != null ? Number(r.lng) : null,
    fotos: Array.isArray(r.fotos) ? r.fotos : [],
    diagnostico: r.diagnostico || '', enTallerAt: r.en_taller_at || null,
    retornoChecklist: r.retorno_checklist || null,
    citaFecha: r.cita_fecha || null, citaTaller: r.cita_taller || null, // v8.51.0: cita de mantenimiento
    createdAt: r.created_at,
  };
}
export async function listarEventosVehiculo({ vehiculoId = null, soloAbiertos = false } = {}) {
  let q = supabase.from('vehiculo_eventos').select('*').order('fecha', { ascending: false });
  if (vehiculoId) q = q.eq('vehiculo_id', vehiculoId);
  if (soloAbiertos) q = q.neq('estado', 'resuelto');
  const { data, error } = await q;
  if (error) throw error;
  return (data || []).map(eventoVehiculoRowToObj);
}
export async function crearEventoVehiculo(e) {
  const id = 've_' + Date.now() + Math.random().toString(36).slice(2, 6);
  const { error } = await supabase.from('vehiculo_eventos').insert({
    id, vehiculo_id: e.vehiculoId, tipo: e.tipo, fecha: e.fecha,
    km: e.km ? Number(e.km) : null, descripcion: e.descripcion,
    costo_rd: e.costoRd ? Number(e.costoRd) : null, taller: e.taller || null,
    reportado_por_id: e.reportadoPorId || null, reportado_por_nombre: e.reportadoPorNombre || null,
    estado: e.estado || 'abierto',
    // v8.51.0: protocolo de averías
    ...(e.sintoma ? { sintoma: e.sintoma } : {}),
    ...(e.gravedad ? { gravedad: e.gravedad } : {}),
    ...(e.lat != null ? { lat: e.lat, lng: e.lng } : {}),
  });
  if (error) throw error;
  // v8.51.0: avería CRÍTICA (no debe moverse) → el vehículo sale de servicio solo.
  if (e.gravedad === 'critica') {
    await supabase.from('vehiculos').update({ estado_operativo: 'fuera_servicio' }).eq('id', e.vehiculoId).then(() => {}, () => {});
  }
  // Si el evento trae km, actualiza el odómetro del vehículo (solo hacia adelante).
  if (e.km) {
    const { data: v } = await supabase.from('vehiculos').select('odometro_km').eq('id', e.vehiculoId).maybeSingle();
    if (!v?.odometro_km || Number(e.km) > Number(v.odometro_km)) {
      await supabase.from('vehiculos').update({ odometro_km: Number(e.km), odometro_fecha: e.fecha }).eq('id', e.vehiculoId);
    }
  }
  return id;
}
export async function actualizarEventoVehiculo(id, campos) {
  const u = {};
  if (campos.estado !== undefined) {
    u.estado = campos.estado;
    if (campos.estado === 'en_taller') u.en_taller_at = new Date().toISOString(); // v8.51.0
    if (campos.estado === 'resuelto') { u.resuelto_at = new Date().toISOString(); u.resuelto_nota = campos.resueltoNota || null; }
  }
  // v8.51.0: cita de mantenimiento (Erisdania la programa y queda en el ERP)
  if (campos.citaFecha !== undefined) u.cita_fecha = campos.citaFecha || null;
  if (campos.citaTaller !== undefined) u.cita_taller = campos.citaTaller || null;
  // v8.51.0: cierre con trazabilidad — diagnóstico/causa, costo, taller, checklist retorno
  if (campos.diagnostico !== undefined) u.diagnostico = campos.diagnostico || null;
  if (campos.costoRd !== undefined) u.costo_rd = campos.costoRd != null ? Number(campos.costoRd) : null;
  if (campos.taller !== undefined) u.taller = campos.taller || null;
  if (campos.retornoChecklist !== undefined) u.retorno_checklist = campos.retornoChecklist || null;
  const { error } = await supabase.from('vehiculo_eventos').update(u).eq('id', id);
  if (error) throw error;
}

// v8.51.0: fotos de la avería (mismo bucket de vehículos que las inspecciones).
export async function subirFotoEventoVehiculo({ file, eventoId }) {
  if (!(file instanceof Blob)) throw new Error('file debe ser File o Blob');
  const ext = extFromMime(file.type) || 'jpg';
  const path = `averias/${eventoId}/${Date.now()}.${ext}`;
  const { error } = await supabase.storage.from(BUCKET_VEHICULOS).upload(path, file, {
    contentType: file.type || 'image/jpeg', upsert: true,
  });
  if (error) throw error;
  // Anexar el path al array fotos del evento (leer + escribir; un solo editor a la vez).
  const { data: ev } = await supabase.from('vehiculo_eventos').select('fotos').eq('id', eventoId).maybeSingle();
  const fotos = Array.isArray(ev?.fotos) ? ev.fotos : [];
  await supabase.from('vehiculo_eventos').update({ fotos: [...fotos, path] }).eq('id', eventoId);
  return path;
}

// v8.51.0: reactivar el vehículo al cerrar la avería (retorno a servicio).
export async function reactivarVehiculo(vehiculoId) {
  const { error } = await supabase.from('vehiculos').update({ estado_operativo: 'activo' }).eq('id', vehiculoId);
  if (error) throw error;
}

// v8.51.0 (caso "¿está de mantenimiento el KIA?"): marcar EN TALLER — la vista
// Flota y Rutas lo reflejan al momento, y el equipo deja de preguntar por WhatsApp.
export async function marcarVehiculoEnTaller(vehiculoId) {
  const { error } = await supabase.from('vehiculos').update({ estado_operativo: 'en_taller' }).eq('id', vehiculoId);
  if (error) throw error;
}

// v8.33.0: delegar una tarea / cambiar fecha límite o supervisor.
// v8.37.0: + hora, fecha planificada, mover de obra/espacio, historial de asignaciones.
export async function actualizarTarea(id, campos) {
  const ctx = getAuditContext();
  const u = {};
  if (campos.asignadaAId !== undefined) { u.asignada_a_id = campos.asignadaAId || null; u.asignada_a_nombre = campos.asignadaANombre || null; }
  if (campos.supervisorId !== undefined) { u.supervisor_id = campos.supervisorId || null; u.supervisor_nombre = campos.supervisorNombre || null; }
  if (campos.fechaLimite !== undefined) u.fecha_limite = campos.fechaLimite || null;
  if (campos.horaLimite !== undefined) u.hora_limite = campos.horaLimite || null;
  if (campos.fechaPlanificada !== undefined) u.fecha_planificada = campos.fechaPlanificada || null;
  if (campos.proyectoId !== undefined) u.proyecto_id = campos.proyectoId || null;
  if (campos.proyectoInternoId !== undefined) u.proyecto_interno_id = campos.proyectoInternoId || null;
  if (campos.prioridad !== undefined) u.prioridad = campos.prioridad || 'normal'; // v8.33.2
  // Reasignación → queda constancia en el historial de la tarea.
  if (campos.asignadaAId !== undefined) {
    const { data: t } = await supabase.from('tareas').select('historial, asignada_a_id').eq('id', id).maybeSingle();
    if (t && t.asignada_a_id !== (campos.asignadaAId || null)) {
      u.historial = [...(t.historial || []), { tipo: 'asignada', a: campos.asignadaANombre || '(sin responsable)', por: ctx.usuarioNombre || null, at: new Date().toISOString() }];
    }
  }
  const { error } = await supabase.from('tareas').update(u).eq('id', id);
  if (error) throw error;
  registrarAudit({
    usuarioId: ctx.usuarioId, usuarioNombre: ctx.usuarioNombre,
    accion: 'tarea.actualizada', recursoTipo: 'tarea', recursoId: id,
    datosDespues: { delegadaA: campos.asignadaANombre, fechaLimite: campos.fechaLimite },
    severidad: 'info',
  });
}

// v8.33.2: comentarios en la tarea (append al jsonb).
export async function comentarTarea(tareaId, { porId, porNombre, texto }) {
  const { data: t } = await supabase.from('tareas').select('comentarios').eq('id', tareaId).maybeSingle();
  const comentarios = [...(t?.comentarios || []), { porId, porNombre, texto, at: new Date().toISOString() }];
  const { error } = await supabase.from('tareas').update({ comentarios }).eq('id', tareaId);
  if (error) throw error;
  return comentarios;
}

// v8.33.4: subtareas (checklist) y likes de la tarea.
export async function actualizarSubtareas(tareaId, subtareas) {
  const { error } = await supabase.from('tareas').update({ subtareas }).eq('id', tareaId);
  if (error) throw error;
}
export async function toggleLikeTarea(tareaId, { porId, porNombre }) {
  const { data: t } = await supabase.from('tareas').select('likes').eq('id', tareaId).maybeSingle();
  const likes = t?.likes || [];
  const ya = likes.some(l => l.porId === porId);
  const nuevos = ya ? likes.filter(l => l.porId !== porId) : [...likes, { porId, porNombre }];
  const { error } = await supabase.from('tareas').update({ likes: nuevos }).eq('id', tareaId);
  if (error) throw error;
  return nuevos;
}

// ============================================================
// v8.42.1: Resumen GPS de flota (para la pestaña Flota GPS en Vehículos).
// Lo llena el agente diario desde los reportes de Pressto.
// ============================================================
export async function listarGpsResumen({ periodo = null } = {}) {
  let q = supabase.from('vehiculo_gps_resumen').select('*');
  if (periodo) q = q.eq('periodo', periodo);
  const { data, error } = await q;
  if (error) { console.warn('listarGpsResumen:', error.message); return []; }
  return (data || []).map(r => ({
    id: r.id, vehiculoId: r.vehiculo_id, deviceName: r.device_name, periodo: r.periodo,
    km: r.km != null ? Number(r.km) : 0, viajes: r.viajes || 0, velMax: r.vel_max || 0,
    ralentiS: Number(r.ralenti_s || 0), ralentiPct: r.ralenti_pct || 0, motorS: Number(r.motor_s || 0),
    casaS: Number(r.casa_s || 0), baseS: Number(r.base_s || 0), obraS: Number(r.obra_s || 0), otrosS: Number(r.otros_s || 0),
    obras: Array.isArray(r.obras) ? r.obras : [], actualizadoAt: r.actualizado_at,
    // v8.74.22: combustible de las facturas TotalEnergies (Odoo) por tarjeta del vehículo
    combustibleRd: r.combustible_rd != null ? Number(r.combustible_rd) : null,
    galones: r.galones != null ? Number(r.galones) : null, tanqueos: r.tanqueos ?? null,
    combustibleDet: Array.isArray(r.combustible_det) ? r.combustible_det : [],
    kmCobertura: r.km_cobertura != null ? Number(r.km_cobertura) : null, coberturaCombustible: r.cobertura_combustible || null,
    diasConKm: r.dias_con_km ?? null, diasEnObra: r.dias_en_obra ?? null, nocheObraS: Number(r.noche_obra_s || 0),
  }));
}

// v8.74.26: visitas DIARIAS de vehículos a obras según el GPS (vehiculo_gps_visitas,
// la llena ~/erp-agente/gps/actualizar_erp.py). Una fila por vehículo × día × obra.
export async function listarGpsVisitas({ proyectoIds = null, vehiculoId = null, desde = null } = {}) {
  if (Array.isArray(proyectoIds) && !proyectoIds.length) return [];
  let q = supabase.from('vehiculo_gps_visitas').select('*').order('fecha', { ascending: false });
  if (Array.isArray(proyectoIds)) q = q.in('proyecto_id', proyectoIds);
  if (vehiculoId) q = q.eq('vehiculo_id', vehiculoId);
  if (desde) q = q.gte('fecha', desde);
  const { data, error } = await q.limit(5000);
  if (error) { console.warn('listarGpsVisitas:', error.message); return []; }
  return (data || []).map(r => ({
    id: r.id, vehiculoId: r.vehiculo_id, deviceName: r.device_name || '', fecha: r.fecha, proyectoId: r.proyecto_id,
    segundos: Number(r.segundos || 0), segundosTotal: Number(r.segundos_total || 0),
    llegada: r.llegada || null, salida: r.salida || null, paradas: r.paradas || 0,
  }));
}

// Períodos disponibles en el resumen GPS (para el selector de fechas).
export async function periodosGpsDisponibles() {
  const { data, error } = await supabase.from('vehiculo_gps_resumen').select('periodo');
  if (error) return [];
  return [...new Set((data || []).map(r => r.periodo))].sort().reverse();
}

// ============================================================
// v8.46.0: PRESUPUESTOS DE OBRA (rentabilidad por partida)
// Una fila por versión; solo una 'aprobado' vigente por proyecto
// (unique index parcial uq_ppto_obra_aprobado, migración 126).
// ============================================================
const mapPresupuestoObra = (r) => ({
  id: r.id, proyectoId: r.proyecto_id, version: r.version || 1, estado: r.estado,
  venta: r.venta || {}, partidas: r.partidas || [], gastos: r.gastos || [],
  notas: r.notas || '', creadoPorId: r.creado_por_id || null,
  aprobadoPorId: r.aprobado_por_id || null, aprobadoAt: r.aprobado_at || null,
  createdAt: r.created_at, updatedAt: r.updated_at,
});

export async function listarPresupuestosObra(proyectoId) {
  const { data, error } = await supabase.from('presupuestos_obra').select('*')
    .eq('proyecto_id', proyectoId).order('version', { ascending: false });
  if (error) throw error;
  return (data || []).map(mapPresupuestoObra);
}

// UNA query para el portafolio de Finanzas: el presupuesto vigente de cada obra.
// v8.82.0: ya no hace falta aprobar — vigente = el aprobado; si no hay, el borrador más reciente.
export async function listarPresupuestosAprobados() {
  const { data, error } = await supabase.from('presupuestos_obra').select('*')
    .in('estado', ['aprobado', 'borrador']).order('version', { ascending: false });
  if (error) throw error;
  const porProy = {};
  (data || []).forEach(r => {
    const act = porProy[r.proyecto_id];
    if (!act || (r.estado === 'aprobado' && act.estado !== 'aprobado')) porProy[r.proyecto_id] = r;
  });
  return Object.values(porProy).map(mapPresupuestoObra);
}

export async function crearPresupuestoObra(p) {
  const { error } = await supabase.from('presupuestos_obra').insert({
    id: p.id, proyecto_id: p.proyectoId, version: p.version || 1, estado: 'borrador',
    venta: p.venta || {}, partidas: p.partidas || [], gastos: p.gastos || [],
    notas: p.notas || null, creado_por_id: p.creadoPorId || null,
  });
  if (error) throw error;
}

// Solo borradores (la UI lo garantiza; el aprobado es un snapshot congelado).
export async function actualizarPresupuestoObra(id, { venta, partidas, gastos, notas }) {
  const patch = { updated_at: new Date().toISOString() };
  if (venta !== undefined) patch.venta = venta;
  if (partidas !== undefined) patch.partidas = partidas;
  if (gastos !== undefined) patch.gastos = gastos;
  if (notas !== undefined) patch.notas = notas;
  const { error } = await supabase.from('presupuestos_obra').update(patch)
    .eq('id', id).eq('estado', 'borrador');
  if (error) throw error;
}

// Aprueba una versión: la vigente anterior pasa a 'superseded'. El unique index
// parcial evita que una carrera deje dos aprobadas.
export async function aprobarPresupuestoObra(presupuestoId, proyectoId, usuarioId) {
  const { error: e1 } = await supabase.from('presupuestos_obra')
    .update({ estado: 'superseded', updated_at: new Date().toISOString() })
    .eq('proyecto_id', proyectoId).eq('estado', 'aprobado');
  if (e1) throw e1;
  const { error: e2 } = await supabase.from('presupuestos_obra')
    .update({ estado: 'aprobado', aprobado_por_id: usuarioId || null, aprobado_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq('id', presupuestoId);
  if (e2) throw e2;
}

export async function eliminarPresupuestoObra(id) {
  const { error } = await supabase.from('presupuestos_obra').delete()
    .eq('id', id).eq('estado', 'borrador');
  if (error) throw error;
}

// ============================================================
// PEAJES (Paso Rápido) — v8.50.0
// ============================================================
// El export del portal trae: ID | Fecha | Monto | Tag | Tipo | Estación.
// El monto viene NEGATIVO en los pases y positivo en las recargas; aquí se
// guarda el gasto en positivo para no tener que acordarse del signo después.
//
// Identificación: un tag se engancha a un vehículo por placa. El que no cruza
// queda pendiente y se resuelve a mano (asignar / crear / fuera de flota).

// Las placas se escriben de mil formas entre el portal y el ERP.
const normPlaca = (p) => String(p || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

export async function listarPeajeTags() {
  const { data, error } = await supabase
    .from('peaje_tags')
    .select('*, vehiculo:vehiculos(id, marca, modelo, placa)')
    .order('tag');
  if (error) throw error;
  return (data || []).map(r => ({
    tag: r.tag,
    nombrePortal: r.nombre_portal || '',
    placaPortal: r.placa_portal || '',
    vehiculoId: r.vehiculo_id,
    vehiculo: r.vehiculo || null,
    estado: r.estado,
    nota: r.nota || '',
    fusionarCon: r.fusionar_con || null,
  }));
}

// Consumo acumulado de cada tag. Es lo que decide qué pendiente urge:
// un tag sin un solo pase no es un problema, uno con RD$28,000 al año sí.
export async function consumoPorTag() {
  const { data, error } = await supabase.from('peaje_consumo_tag').select('*');
  if (error) throw error;
  const map = {};
  (data || []).forEach(r => {
    map[r.tag] = {
      pases: Number(r.pases || 0), total: Number(r.total || 0),
      primerMes: r.primer_mes, ultimoMes: r.ultimo_mes,
    };
  });
  return map;
}

export async function listarPeajePeriodos() {
  const { data, error } = await supabase.from('peaje_periodos')
    .select('*').order('mes', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function resumenPeajeMeses() {
  const { data, error } = await supabase.from('peaje_resumen_mes')
    .select('*').order('mes', { ascending: false });
  if (error) throw error;
  return (data || []).map(r => ({
    mes: r.mes,
    total: Number(r.total || 0),
    asignado: Number(r.asignado || 0),
    flota: Number(r.flota || 0),
    particular: Number(r.particular || 0),
    sinAsignar: Number(r.sin_asignar || 0),
    tags: Number(r.tags || 0),
    tagsSinVehiculo: Number(r.tags_sin_vehiculo || 0),
    pases: Number(r.pases || 0),
  }));
}

// Consumo mensual de un vehículo (para su ficha). Devuelve los meses con datos.
export async function consumoPeajeVehiculo(vehiculoId) {
  const { data, error } = await supabase.from('peaje_consumo_vehiculo')
    .select('*').eq('vehiculo_id', vehiculoId).order('mes');
  if (error) throw error;
  return (data || []).map(r => ({
    mes: r.mes,
    pases: Number(r.pases || 0),
    monto: Number(r.monto || 0),
    pasesFinde: Number(r.pases_finde || 0),
    pasesNoche: Number(r.pases_noche || 0),
  }));
}

// Consumo del mes de TODOS los vehículos, para la columna de la lista.
export async function consumoPeajeDelMes(mes) {
  const { data, error } = await supabase.from('peaje_consumo_vehiculo')
    .select('vehiculo_id, monto, pases').eq('mes', mes);
  if (error) throw error;
  const map = {};
  (data || []).forEach(r => {
    map[r.vehiculo_id] = { monto: Number(r.monto || 0), pases: Number(r.pases || 0) };
  });
  return map;
}

export async function pasesPeajeVehiculo(vehiculoId, mes = null, limite = 200) {
  let q = supabase.from('peaje_transacciones')
    .select('id, fecha, caseta, monto, tag')
    .eq('vehiculo_id', vehiculoId).eq('tipo', 'PASE')
    .order('fecha', { ascending: false }).limit(limite);
  if (mes) q = q.eq('mes', mes);
  const { data, error } = await q;
  if (error) throw error;
  return data || [];
}

export async function pasesPeajeTag(tag, limite = 200) {
  const { data, error } = await supabase.from('peaje_transacciones')
    .select('id, fecha, caseta, monto, mes')
    .eq('tag', tag).eq('tipo', 'PASE')
    .order('fecha', { ascending: false }).limit(limite);
  if (error) throw error;
  return data || [];
}

// ------------------------------------------------------------
// Import del .xlsx del portal
// ------------------------------------------------------------
// `filas` viene de leerArchivo() de lib/imports.js, con las claves en minúscula.
// Devuelve un resumen para mostrar en pantalla ANTES de dar por bueno el import.
export async function importarPeajes({ filas, archivo, usuario }) {
  const vehiculos = await listarVehiculos();
  const porPlaca = {};
  vehiculos.forEach(v => { if (v.placa) porPlaca[normPlaca(v.placa)] = v; });

  const tagsPrevios = await listarPeajeTags();
  const previo = {};
  tagsPrevios.forEach(t => { previo[t.tag] = t; });

  // --- normalizar las filas del portal ---
  const tx = [];
  for (const f of filas) {
    const id = Number(f.id);
    const crudo = f.fecha;
    if (!id || !crudo) continue;
    const fecha = crudo instanceof Date ? crudo : new Date(crudo);
    if (isNaN(fecha.getTime())) continue;
    const tipo = String(f.tipo || 'PASE').toUpperCase();
    const monto = Math.abs(Number(f.monto) || 0);   // el gasto se guarda positivo
    const tag = String(f.tag || '').trim();
    if (!tag) continue;
    const mes = `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}`;
    tx.push({ id, fecha: fecha.toISOString(), mes, tag, caseta: f['estación'] || f.estacion || '', monto, tipo });
  }
  if (!tx.length) throw new Error('El archivo no trae ningún movimiento legible.');

  // --- catálogo de tags: los nuevos entran como pendientes ---
  const tagsArchivo = [...new Set(tx.map(t => t.tag))];
  const nuevos = [];
  for (const tag of tagsArchivo) {
    if (previo[tag]) continue;
    nuevos.push({ tag, estado: 'pendiente', updated_at: new Date().toISOString() });
  }
  if (nuevos.length) {
    const { error } = await supabase.from('peaje_tags').upsert(nuevos, { onConflict: 'tag' });
    if (error) throw error;
  }

  // --- resolver a qué vehículo va cada tag ---
  // Cuando a un vehículo le cambian el tag, el viejo apunta al nuevo con
  // 'fusionar_con'. Se sigue la cadena ANTES de resolver, para que el consumo
  // histórico del tag viejo caiga en el mismo vehículo.
  const canonico = (tag) => {
    const visto = new Set();
    let t = tag;
    while (previo[t]?.fusionarCon && !visto.has(t)) {
      visto.add(t);
      t = previo[t].fusionarCon;
    }
    return t;
  };

  // Prioridad: lo que ya se decidió a mano > cruce por placa del portal.
  const resolver = (tag) => {
    const p = previo[tag];
    if (p?.vehiculoId) return p.vehiculoId;
    if (p?.estado === 'fuera_flota') return null;
    const v = porPlaca[normPlaca(p?.placaPortal)];
    return v ? v.id : null;
  };

  const destino = {};
  for (const tag of tagsArchivo) destino[tag] = resolver(canonico(tag));
  // el que cruzó por placa queda asignado en el catálogo, sin intervención
  const autoasignados = [];
  for (const tag of tagsArchivo) {
    if (destino[tag] && !previo[tag]?.vehiculoId) {
      autoasignados.push({ tag, vehiculo_id: destino[tag], estado: 'asignado',
                           updated_at: new Date().toISOString() });
    }
  }
  if (autoasignados.length) {
    const { error } = await supabase.from('peaje_tags').upsert(autoasignados, { onConflict: 'tag' });
    if (error) throw error;
  }

  tx.forEach(t => { t.vehiculo_id = destino[t.tag] || null; });

  // --- guardar: upsert por ID del portal, así reimportar no duplica ---
  const LOTE = 500;
  for (let i = 0; i < tx.length; i += LOTE) {
    const { error } = await supabase.from('peaje_transacciones')
      .upsert(tx.slice(i, i + LOTE), { onConflict: 'id' });
    if (error) throw error;
  }

  // --- periodos ---
  const meses = {};
  tx.filter(t => t.tipo === 'PASE').forEach(t => {
    meses[t.mes] = meses[t.mes] || { filas: 0, total: 0 };
    meses[t.mes].filas += 1;
    meses[t.mes].total += t.monto;
  });
  const periodos = Object.entries(meses).map(([mes, v]) => ({
    id: `pp_${mes}`, mes, archivo: archivo || null,
    filas: v.filas, total: v.total,
    subido_por_id: usuario?.id || null, subido_por: usuario?.nombre || null,
  }));
  if (periodos.length) {
    const { error } = await supabase.from('peaje_periodos').upsert(periodos, { onConflict: 'mes' });
    if (error) throw error;
  }

  const sinVehiculo = tagsArchivo.filter(t => !destino[t] && previo[t]?.estado !== 'fuera_flota');
  return {
    movimientos: tx.length,
    pases: tx.filter(t => t.tipo === 'PASE').length,
    meses: Object.keys(meses).sort(),
    total: Object.values(meses).reduce((a, v) => a + v.total, 0),
    tagsNuevos: nuevos.map(n => n.tag),
    autoasignados: autoasignados.length,
    sinVehiculo,
  };
}

// ------------------------------------------------------------
// Resolver un tag pendiente
// ------------------------------------------------------------
// Al asignar se reescriben TODAS las transacciones del tag, también las viejas:
// el historial del vehículo aparece completo, no solo de hoy en adelante.
export async function asignarTagAVehiculo(tag, vehiculoId, usuario) {
  const { error } = await supabase.from('peaje_tags').upsert({
    tag, vehiculo_id: vehiculoId, estado: 'asignado', nota: null,
    resuelto_por_id: usuario?.id || null, resuelto_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }, { onConflict: 'tag' });
  if (error) throw error;

  const e1 = await supabase.from('peaje_transacciones')
    .update({ vehiculo_id: vehiculoId }).eq('tag', tag);
  if (e1.error) throw e1.error;

  const e2 = await supabase.from('vehiculos')
    .update({ tag_peaje: tag, updated_at: new Date().toISOString() }).eq('id', vehiculoId);
  if (e2.error) throw e2.error;
}

// Asigna el tag al carro personal de un empleado. Si el vehículo no existe en
// el ERP se crea, marcado como particular: cuenta como gasto de la empresa pero
// no como gasto de flota, y no aparece en los reportes de flota operativa.
export async function asignarTagAPersona({ tag, personaId, vehiculoId, datos = {}, usuario }) {
  let vid = vehiculoId;
  if (!vid) {
    const v = await crearVehiculo({
      marca: datos.marca || '', modelo: datos.modelo || '', placa: datos.placa || '',
      color: datos.color || '', anio: datos.anio || null,
      responsableId: personaId, esParticular: true, tagPeaje: tag,
      notas: datos.notas || 'Carro personal. El peaje lo cubre la empresa.',
    });
    vid = v.id;
  } else {
    const { error } = await supabase.from('vehiculos')
      .update({ responsable_id: personaId, es_particular: true, updated_at: new Date().toISOString() })
      .eq('id', vid);
    if (error) throw error;
  }
  await asignarTagAVehiculo(tag, vid, usuario);
  return vid;
}

// Gasto de peaje por persona (solo carros particulares). Sustenta el beneficio.
export async function consumoPeajePorPersona(mes = null) {
  let q = supabase.from('peaje_consumo_persona').select('*');
  if (mes) q = q.eq('mes', mes);
  const { data, error } = await q;
  if (error) throw error;
  return (data || []).map(r => ({
    personaId: r.persona_id, mes: r.mes,
    pases: Number(r.pases || 0), monto: Number(r.monto || 0),
    vehiculos: Number(r.vehiculos || 0),
  }));
}

export async function marcarTagFueraDeFlota(tag, nota, usuario) {
  if (!nota || !nota.trim()) throw new Error('Hay que decir por qué queda fuera de flota.');
  const { error } = await supabase.from('peaje_tags').upsert({
    tag, vehiculo_id: null, estado: 'fuera_flota', nota: nota.trim(),
    resuelto_por_id: usuario?.id || null, resuelto_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }, { onConflict: 'tag' });
  if (error) throw error;
  const e1 = await supabase.from('peaje_transacciones')
    .update({ vehiculo_id: null }).eq('tag', tag);
  if (e1.error) throw e1.error;
}

// Unificar una placa que no coincide entre el ERP y el portal.
// `placaFinal` es la que se queda; se graba en el ERP y se engancha el tag.
export async function unificarPlacaVehiculo({ tag, vehiculoId, placaFinal, usuario }) {
  const { error } = await supabase.from('vehiculos')
    .update({ placa: placaFinal, updated_at: new Date().toISOString() }).eq('id', vehiculoId);
  if (error) throw error;
  await asignarTagAVehiculo(tag, vehiculoId, usuario);
}

// Sugiere a qué vehículo del ERP podría pertenecer un tag sin identificar.
// Cruza por marca/modelo cuando la placa no coincide — el caso "misma guagua,
// placa distinta en cada sistema", que hay que unificar.
export function sugerirVehiculoParaTag(tagInfo, vehiculos) {
  const txt = `${tagInfo.nombrePortal || ''}`.toLowerCase();
  if (!txt) return [];
  const palabras = txt.split(/[^a-z0-9]+/).filter(p => p.length > 2);
  return vehiculos
    .map(v => {
      const cand = `${v.marca || ''} ${v.modelo || ''}`.toLowerCase();
      const puntos = palabras.filter(p => cand.includes(p)).length;
      return { vehiculo: v, puntos };
    })
    .filter(x => x.puntos > 0)
    .sort((a, b) => b.puntos - a.puntos)
    .slice(0, 3)
    .map(x => x.vehiculo);
}

// ============================================================================
// v8.58.0 — PROGRAMAS DE LOCACIONES (campañas multi-sitio: Towers and Sites 2026)
// La etapa de cada locación NO se guarda: se deriva de su levantamiento y su obra
// (lib/helpers/programaSites.js), para que nunca quede desfasada del ERP.
// ============================================================================

const mapLocacionPrograma = (l, proyectosPorId = new Map()) => {
  const obra = l.proyecto_id ? proyectosPorId.get(l.proyecto_id) : null;
  const obraPintura = l.proyecto_pintura_id ? proyectosPorId.get(l.proyecto_pintura_id) : null; // v8.90.0
  const levantamiento = l.levantamiento_id ? proyectosPorId.get(l.levantamiento_id) : null;
  const base = {
    id: l.id, programaId: l.programa_id, ubicacionId: l.ubicacion_id,
    codigoUt: l.codigo_ut || '', nombre: l.nombre, direccion: l.direccion || '',
    sector: l.sector || '', lat: l.lat, lng: l.lng,
    tipoTrabajo: l.tipo_trabajo || 'techo', orden: l.orden,
    luzVerde: !!l.luz_verde, luzVerdeAt: l.luz_verde_at, luzVerdePor: l.luz_verde_por || '',
    fechaVisita: l.fecha_visita || null, horaVisita: l.hora_visita || '', cotizadoAt: l.cotizado_at || null,
    supervisorClienteNombre: l.supervisor_cliente_nombre || '',
    personalAprobadoAt: l.personal_aprobado_at || null, personalAprobadoPor: l.personal_aprobado_por || '',
    supervisorClienteTelefono: l.supervisor_cliente_telefono || '',
    supervisorClienteEmail: l.supervisor_cliente_email || '',
    cotizacionRef: l.cotizacion_ref || '', cotizacionMonto: l.cotizacion_monto,
    cotizacionAprobada: !!l.cotizacion_aprobada, cotizacionAprobadaAt: l.cotizacion_aprobada_at,
    levantamientoId: l.levantamiento_id, levantadoAt: l.levantado_at,
    proyectoId: l.proyecto_id, etapaDesde: l.etapa_desde,
    proyectoPinturaId: l.proyecto_pintura_id || null, cotizacionPinturaRef: l.cotizacion_pintura_ref || '',
    cotizacionPinturaMonto: l.cotizacion_pintura_monto,
    pinturaAprobada: !!l.pintura_aprobada, pinturaAprobadaAt: l.pintura_aprobada_at || null,
    reservasAbiertas: !!l.reservas_abiertas, reservasNota: l.reservas_nota || '', reservasDesde: l.reservas_desde || null,
    fueraPrograma: !!l.fuera_programa, fueraMotivo: l.fuera_motivo || '', fueraAt: l.fuera_at || null,
    candadoTipo: l.candado_tipo || null, candadoNota: l.candado_nota || '',
    accesoPedidoAt: l.acceso_pedido_at || null, accesoAsignadoAt: l.acceso_asignado_at || null, accesoNota: l.acceso_nota || '',
    notas: l.notas || '', createdAt: l.created_at, updatedAt: l.updated_at,
  };
  return { ...base, obra, obraPintura, levantamiento };
};

export async function listarProgramas() {
  // Nunca traer clave_portal al navegador (aunque sea el hash).
  const { data, error } = await supabase.from('programas')
    .select('id, nombre, cliente_id, cliente_nombre, codigo_publico, fecha_meta, notas, created_at')
    .eq('archivado', false).order('created_at');
  if (error) throw error;
  return (data || []).map(p => ({
    id: p.id, nombre: p.nombre, clienteId: p.cliente_id, clienteNombre: p.cliente_nombre || '', codigoPublico: p.codigo_publico,
    fechaMeta: p.fecha_meta, notas: p.notas || '', createdAt: p.created_at,
  }));
}

/**
 * Amarre automático: busca, para cada locación del programa, su levantamiento (esquema
 * surveys) y su obra (proyectos), y completa lo que falte. Corre cada vez que se abre el
 * programa, así el tablero se alimenta solo de lo que Edwin levanta y Odoo aprueba.
 * @returns {number} cuántas locaciones se completaron
 */
// v8.91.0: las cotizaciones de Odoo del último sync, por número (montos SIN ITBIS para los
// totales del tablero: cotizacion_monto mezcla montos con y sin ITBIS según de dónde vino).
let _cotizacionesProgramaOdoo = new Map();

export async function sincronizarPrograma(programaId) {
  const { sincronizarLocaciones, LUZ_VERDE_POR_ODOO, soloCamposPintura } = await import('./helpers/programaSites.js');
  const [{ data: prog }, { data: filas }] = await Promise.all([
    supabase.from('programas').select('cliente_nombre').eq('id', programaId).maybeSingle(),
    supabase.from('programa_locaciones').select('*').eq('programa_id', programaId),
  ]);
  const cliente = prog?.cliente_nombre;
  if (!cliente || !filas?.length) return 0;

  // Levantamientos del cliente (proyecto de survey + su site con coordenadas y referencia Odoo)
  const { data: proysSurveyTodos } = await supabase.schema('surveys').from('projects')
    .select('id, status, realizado_at, cotizado_at, fecha_visita_programada, hora_visita').ilike('client_name', `%${cliente}%`);
  // v8.95.0 (E10): un proyecto-campaña (es_campana) no se amarra a las locaciones del programa.
  // Consulta aparte de los ids: si la migración 152 no está, da error → no se filtra nada.
  const { data: campSurvey, error: campSurveyErr } = await supabase.schema('surveys').from('projects').select('id').eq('es_campana', true);
  const campSurveyIds = new Set(campSurveyErr ? [] : (campSurvey || []).map(p => p.id));
  const proysSurvey = (proysSurveyTodos || []).filter(p => !campSurveyIds.has(p.id));
  const idsSurvey = proysSurvey.map(p => p.id);
  let levantamientos = [];
  if (idsSurvey.length) {
    const { data: sites } = await supabase.schema('surveys').from('sites')
      .select('project_id, name, latitude, longitude, referencia_odoo').in('project_id', idsSurvey);
    const porId = new Map((proysSurvey || []).map(p => [p.id, p]));
    levantamientos = (sites || []).map(s => ({
      id: s.project_id, siteNombre: s.name, lat: s.latitude, lng: s.longitude,
      referenciaOdoo: s.referencia_odoo,
      realizadoAt: porId.get(s.project_id)?.realizado_at, cotizadoAt: porId.get(s.project_id)?.cotizado_at,
      fechaVisita: porId.get(s.project_id)?.fecha_visita_programada, horaVisita: porId.get(s.project_id)?.hora_visita,
    }));
  }
  // Obras del cliente
  const { data: obrasRaw } = await supabase.from('proyectos')
    .select('id, nombre, referencia_odoo, valor_cotizacion').eq('archivado', false)
    .or(`cliente.ilike.%${cliente.split(' ')[0]}%,nombre.ilike.%antena%`);
  const obras = (obrasRaw || []).map(o => ({ id: o.id, nombre: o.nombre, referenciaOdoo: o.referencia_odoo, valorCotizacion: o.valor_cotizacion }));

  const locaciones = filas.map(l => ({
    id: l.id, codigoUt: l.codigo_ut, nombre: l.nombre, lat: l.lat, lng: l.lng,
    levantamientoId: l.levantamiento_id, levantadoAt: l.levantado_at, proyectoId: l.proyecto_id,
    cotizacionRef: l.cotizacion_ref, cotizacionMonto: l.cotizacion_monto,
    cotizacionAprobada: l.cotizacion_aprobada, luzVerde: l.luz_verde, fechaVisita: l.fecha_visita, cotizadoAt: l.cotizado_at,
    proyectoPinturaId: l.proyecto_pintura_id, cotizacionPinturaRef: l.cotizacion_pintura_ref, cotizacionPinturaMonto: l.cotizacion_pintura_monto,
  }));
  // v8.88.0: cotizaciones de Odoo del cliente, para amarrar por código de antena las que se
  // cotizaron sin levantamiento en el ERP. Si Odoo no responde, se sigue sin ellas.
  let cotizaciones = [];
  try {
    const { fetchConSesion } = await import('./fetchConSesion');
    const r = await fetchConSesion(`/api/odoo/cotizaciones-programa?cliente=${encodeURIComponent(cliente)}`);
    const d = await r.json().catch(() => ({}));
    if (r.ok && Array.isArray(d.cotizaciones)) cotizaciones = d.cotizaciones;
  } catch (e) { console.warn('cotizaciones del programa en Odoo:', e?.message); }
  // v8.91.0: montos sin ITBIS por número normalizado (se rehace en cada sync: nunca el de otro programa)
  const { normalizarRefOdoo } = await import('./helpers/programaSites.js');
  _cotizacionesProgramaOdoo = new Map(cotizaciones.map(q => [normalizarRefOdoo(q.nombre), q]).filter(([k]) => k));
  const cambios = sincronizarLocaciones(locaciones, levantamientos, obras, cotizaciones);
  for (const { id, campos } of cambios) {
    // la luz verde por cotización de Odoo lleva la fecha de la cotización, no la de hoy
    const luzVerdeAt = campos.luzVerde ? (campos.luzVerdePor === LUZ_VERDE_POR_ODOO && campos.cotizadoAt ? campos.cotizadoAt : new Date().toISOString()) : undefined;
    // la etapa "Esperando aprobación" cuenta desde que se envió la cotización, no desde hoy
    let etapaDesde = campos.cotizacionRef && campos.cotizadoAt && !campos.proyectoId && !campos.levantamientoId ? campos.cotizadoAt : undefined;
    // v8.90.0: amarrar la pintura no mueve la etapa principal: se conserva su fecha
    if (soloCamposPintura(campos)) etapaDesde = filas.find(f => f.id === id)?.etapa_desde || undefined;
    await actualizarLocacionPrograma(id, { ...campos, luzVerdeAt, etapaDesde });
  }
  return cambios.length;
}

/** Locaciones del programa con su etapa ya derivada del levantamiento y la obra. */
export async function listarLocacionesPrograma(programaId) {
  try { await sincronizarPrograma(programaId); } catch (e) { console.warn('sincronizarPrograma:', e?.message); }
  const { data, error } = await supabase.from('programa_locaciones')
    .select('*').eq('programa_id', programaId).order('orden');
  if (error) throw error;
  const ids = [...new Set((data || []).flatMap(l => [l.proyecto_id, l.proyecto_pintura_id]).filter(Boolean))];
  let proyectosPorId = new Map();
  if (ids.length) {
    const { data: proys } = await supabase.from('proyectos')
      .select('id, referencia_odoo, nombre, estado, fecha_medicion, fecha_inicio, valor_cotizacion, supervisor_id, maestro_id, ayudantes_ids, fecha_estimada_inicio, fecha_entrega').in('id', ids);
    proyectosPorId = new Map((proys || []).map(p => [p.id, {
      id: p.id, referenciaOdoo: p.referencia_odoo, nombre: p.nombre, estado: p.estado,
      fechaMedicion: p.fecha_medicion, fechaInicio: p.fecha_inicio, valorCotizacion: p.valor_cotizacion,
      // v8.91.0: la programación de la obra (la pone el programa en bloque o la ficha de la obra)
      supervisorId: p.supervisor_id, maestroId: p.maestro_id, ayudantesIds: p.ayudantes_ids || [],
      // mismos campos que «Plan de Obras» y el Cronograma de la obra (fecha_inicio → fecha_entrega)
      inicioProgramado: p.fecha_estimada_inicio || p.fecha_inicio, finProgramado: p.fecha_entrega,
    }]));
  }
  // v8.91.0: reincidencias = reclamaciones activas de la obra (techo o pintura) — término de Sites
  const reclamPorObra = new Map();
  if (ids.length) {
    const { data: recs } = await supabase.from('reclamaciones')
      .select('id, codigo, proyecto_id, estado, fecha_apertura, informe_entregado_at, archivado').in('proyecto_id', ids);
    (recs || []).filter(r => !r.archivado && !r.informe_entregado_at && !['rechazada', 'cerrada'].includes(r.estado))
      .forEach(r => (reclamPorObra.get(r.proyecto_id) || reclamPorObra.set(r.proyecto_id, []).get(r.proyecto_id))
        .push({ id: r.id, codigo: r.codigo, estado: r.estado, fechaApertura: r.fecha_apertura }));
  }
  // v8.69.0: los levantamientos NO viven en `proyectos`, viven en el esquema `surveys`.
  // Buscarlos en la tabla equivocada dejaba el contexto vacío y la etapa se quedaba en
  // "por levantar" aunque la visita ya estuviera hecha.
  const idsLev = [...new Set((data || []).map(l => l.levantamiento_id).filter(Boolean))];
  if (idsLev.length) {
    const { data: levs } = await supabase.schema('surveys').from('projects')
      .select('id, status, realizado_at, cotizado_at').in('id', idsLev);
    (levs || []).forEach(p => proyectosPorId.set(p.id, {
      id: p.id, estado: p.realizado_at ? 'levantado' : null,
      fechaMedicion: p.realizado_at, cotizadoAt: p.cotizado_at,
    }));
  }
  // Historial de estados de cada obra: de ahí sale desde cuándo está en ejecución, terminada…
  const historial = new Map();
  const idsObra = [...new Set((data || []).flatMap(l => [l.proyecto_id, l.proyecto_pintura_id]).filter(Boolean))];
  if (idsObra.length) {
    const { data: hist } = await supabase.from('historial_estados').select('proyecto_id, estado_nuevo, created_at').in('proyecto_id', idsObra);
    (hist || []).forEach(h => { (historial.get(h.proyecto_id) || historial.set(h.proyecto_id, []).get(h.proyecto_id)).push({ estadoNuevo: h.estado_nuevo, fecha: h.created_at }); });
  }
  const { etapaDeLocacion, fechasPorEtapa, enEtapaDesde, etapaPintura, estadoRecepcion, montoSinItbisDe, etapaTablero, estadoAcceso } = await import('./helpers/programaSites.js');
  return (data || []).map(row => {
    const l = mapLocacionPrograma(row, proyectosPorId);
    const etapa = etapaDeLocacion(l, { levantamiento: l.levantamiento, obra: l.obra });
    const fechasEtapas = fechasPorEtapa(l, l.proyectoId ? (historial.get(l.proyectoId) || []) : []);
    const { desde, dias } = enEtapaDesde(etapa, fechasEtapas);
    // v8.90.0: la pintura interior (Recubre) con su propia etapa; "desde" = último cambio de estado de su obra
    const pintura = etapaPintura(l, { obraPintura: l.obraPintura, etapaTecho: etapa });
    const histP = l.proyectoPinturaId ? (historial.get(l.proyectoPinturaId) || []) : [];
    const pinturaDesde = histP.length ? histP.map(h => h.fecha).sort().pop() : null;
    const reincidencias = [...new Map([...(reclamPorObra.get(l.proyectoId) || []), ...(reclamPorObra.get(l.proyectoPinturaId) || [])].map(r => [r.id, r])).values()];
    const base = { ...l, etapa, fechasEtapas, etapaDesde: desde, diasEnEtapa: dias, etapaPintura: pintura, pinturaDesde, reincidencias };
    return {
      ...base,
      etapaTablero: etapaTablero(base), // v8.92.0: columna del tablero interno (cotización → cobro)
      acceso: estadoAcceso({ ...base, etapaTablero: etapaTablero(base) }), // v8.93.0
      recepcion: estadoRecepcion(base),
      montoSinItbis: montoSinItbisDe(l.cotizacionRef, _cotizacionesProgramaOdoo),
      pinturaMontoSinItbis: montoSinItbisDe(l.cotizacionPinturaRef, _cotizacionesProgramaOdoo),
    };
  });
}

export async function actualizarLocacionPrograma(id, campos = {}) {
  const u = { updated_at: new Date().toISOString(), etapa_desde: new Date().toISOString() };
  const map = {
    luzVerde: 'luz_verde', luzVerdeAt: 'luz_verde_at', luzVerdePor: 'luz_verde_por',
    supervisorClienteNombre: 'supervisor_cliente_nombre', supervisorClienteTelefono: 'supervisor_cliente_telefono',
    supervisorClienteEmail: 'supervisor_cliente_email', cotizacionRef: 'cotizacion_ref',
    cotizacionMonto: 'cotizacion_monto', cotizacionAprobada: 'cotizacion_aprobada',
    cotizacionAprobadaAt: 'cotizacion_aprobada_at', levantamientoId: 'levantamiento_id',
    levantadoAt: 'levantado_at', proyectoId: 'proyecto_id', tipoTrabajo: 'tipo_trabajo', notas: 'notas',
    fechaVisita: 'fecha_visita', horaVisita: 'hora_visita', cotizadoAt: 'cotizado_at', etapaDesde: 'etapa_desde',
    proyectoPinturaId: 'proyecto_pintura_id', cotizacionPinturaRef: 'cotizacion_pintura_ref', cotizacionPinturaMonto: 'cotizacion_pintura_monto',
    pinturaAprobada: 'pintura_aprobada', pinturaAprobadaAt: 'pintura_aprobada_at',
    reservasAbiertas: 'reservas_abiertas', reservasNota: 'reservas_nota', reservasDesde: 'reservas_desde',
    fueraPrograma: 'fuera_programa', fueraMotivo: 'fuera_motivo', fueraAt: 'fuera_at',
    candadoTipo: 'candado_tipo', candadoNota: 'candado_nota',
    accesoPedidoAt: 'acceso_pedido_at', accesoAsignadoAt: 'acceso_asignado_at', accesoNota: 'acceso_nota',
  };
  Object.entries(campos).forEach(([k, v]) => { if (map[k] && v !== undefined) u[map[k]] = v; });
  const { error } = await supabase.from('programa_locaciones').update(u).eq('id', id);
  if (error) throw error;
}

/**
 * v8.93.0: quién tiene usuario de llave (Teleporte / iLoq) para los candados de un programa.
 * Se pide una vez por persona y sirve para todos los sitios con ese candado.
 */
export async function listarLlavesPrograma(programaId) {
  const { data, error } = await supabase.from('programa_llaves').select('*').eq('programa_id', programaId).order('created_at');
  if (error) throw error;
  return (data || []).map(k => ({ id: k.id, programaId: k.programa_id, personaId: k.persona_id, tipo: k.tipo, nota: k.nota || '', createdAt: k.created_at }));
}
export async function agregarLlavePrograma(programaId, personaId, tipo, nota = null) {
  const { error } = await supabase.from('programa_llaves').insert({ id: `pk_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`, programa_id: programaId, persona_id: personaId, tipo, nota });
  if (error) throw error;
}
export async function quitarLlavePrograma(id) {
  const { error } = await supabase.from('programa_llaves').delete().eq('id', id);
  if (error) throw error;
}

/**
 * v8.91.0: programar en bloque desde el programa. Pone a cada obra el supervisor (y el
 * maestro, si se elige) y las fechas planificadas de inicio y fin (fecha_inicio /
 * fecha_entrega, las mismas de «Plan de Obras» y del Cronograma de la obra). NO cambia el estado: pasar a
 * «planificado» sigue pidiendo la obra completa en su ficha.
 * @param {string[]} obraIds
 * @param {object} p { supervisorId, maestroId, inicio: 'YYYY-MM-DD', fin: 'YYYY-MM-DD' }
 */
export async function programarObrasPrograma(obraIds = [], { supervisorId, maestroId, inicio, fin, supervisorNombre, maestroNombre } = {}, usuario) {
  // Solo obras que no han arrancado: a una que ya estuvo en ejecución no se le toca nada.
  const { data: obras, error: e0 } = await supabase.from('proyectos').select('id, estado, fecha_inicio').in('id', [...new Set(obraIds.filter(Boolean))]);
  if (e0) throw e0;
  const elegibles = (obras || []).filter(o => ['aprobado', 'planificado'].includes(o.estado));
  if (!elegibles.length) return 0;
  const base = { updated_at: new Date().toISOString() };
  if (supervisorId) base.supervisor_id = supervisorId;
  if (maestroId) base.maestro_id = maestroId;
  if (inicio) base.fecha_estimada_inicio = inicio;
  if (fin) base.fecha_entrega = fin;
  for (const o of elegibles) {
    // fecha_inicio es la que usa «Plan de Obras»; antes de arrancar es planificada, así que se
    // mueve junto con la estimada. Nunca se toca en obras que ya estuvieron en ejecución.
    const u = inicio ? { ...base, fecha_inicio: inicio } : base;
    const { error } = await supabase.from('proyectos').update(u).eq('id', o.id);
    if (error) throw error;
  }
  const ids = elegibles.map(o => o.id);
  try {
    const chatter = await import('./chatter');
    const txt = ['Programada desde el programa:', inicio && `inicio ${inicio}`, fin && `fin ${fin}`,
      supervisorNombre && `supervisor ${supervisorNombre}`, maestroNombre && `maestro ${maestroNombre}`].filter(Boolean).join(' · ').replace(': ·', ':');
    await Promise.all(ids.map(id => chatter.registrarEvento('proyecto', id, txt.trim(), usuario, { evento: 'programacion' })));
  } catch (e) { console.warn('chatter programación:', e?.message); }
  return ids.length;
}

/**
 * Crea el levantamiento de una locación del programa, ya amarrado: nace en el módulo de
 * Levantamientos con nombre, código UT, dirección, coordenadas y contacto del cliente, así
 * Erisdania no teclea nada y Edwin lo ve en su agenda. Devuelve el código LEV-AAAA-MM-NNN.
 */
export async function agendarLevantamientoLocacion(loc, programa, usuario) {
  const surveys = await import('./surveys');
  const cliente = programa?.clienteNombre || 'TOWERS AND SITES DOMINICANA';
  const esPintura = loc.tipoTrabajo === 'pintura';
  const codigo = await surveys.siguienteCodigoLevantamiento();
  const titulo = (loc.nombre || '').toLowerCase().replace(/(^|\s|\()\S/g, m => m.toUpperCase());
  const proj = await surveys.crearProyectoSurvey({
    name: `${cliente} — ${esPintura ? 'Pintura' : 'Impermeabilización'}`,
    clientName: cliente,
    serviceLine: 'waterproofing',
    company: 'super_techos',
    templateId: 'waterproofing-v1',
    description: `${programa?.nombre || 'Programa'} · ${loc.nombre} (${loc.codigoUt || 's/c'})${esPintura ? ' · PINTURA' : ''}`,
    createdByAuthUserId: usuario?.authUserId || null,
  });
  await surveys.crearSiteSurvey({
    projectId: proj.id,
    externalCode: codigo,
    name: `Antena ${titulo} ${loc.codigoUt || ''}`.trim(),
    address: loc.direccion,
    latitude: loc.lat, longitude: loc.lng,
    contactName: loc.supervisorClienteNombre || null,
    mobilePhone: loc.supervisorClienteTelefono || null,
    notes: `Programa ${programa?.nombre || ''}. Luz verde del propietario: ${loc.luzVerde ? 'sí' : 'pendiente'}.`,
  });
  // Si el cliente ya coordinó el día con el propietario, el levantamiento nace con la cita.
  if (loc.fechaVisita) {
    try { await surveys.setCitaSurvey(proj.id, { fecha: String(loc.fechaVisita).slice(0, 10), hora: loc.horaVisita || null }); }
    catch (e) { console.warn('cita levantamiento:', e?.message); }
  }
  await actualizarLocacionPrograma(loc.id, { levantamientoId: proj.id });
  return codigo;
}


// --- v8.59.2: documentos por sucursal del programa (OC, cotización, informe…) ---------
const docProgramaRow = (d) => ({
  id: d.id, locacionId: d.locacion_id, tipo: d.tipo, nombre: d.nombre, path: d.path, mime: d.mime,
  tamanoBytes: d.tamano_bytes, origen: d.origen, subidoPor: d.subido_por || '',
  visibleCliente: d.visible_cliente !== false, fecha: d.created_at,
  numeroOc: d.numero_oc || null, validacion: d.validacion || null,
  enviadoClienteAt: d.enviado_cliente_at || null, enviadoA: d.enviado_a || '',
});

export async function listarDocumentosLocacion(locacionId) {
  const { data, error } = await supabase.from('programa_documentos').select('*')
    .eq('locacion_id', locacionId).order('created_at', { ascending: false });
  if (error) throw error;
  const docs = (data || []).map(docProgramaRow);
  if (docs.length) {
    const { data: firm } = await supabase.storage.from(BUCKET_ARCHIVOS).createSignedUrls(docs.map(d => d.path), 3600);
    const url = new Map((firm || []).filter(x => x.signedUrl).map(x => [x.path, x.signedUrl]));
    docs.forEach(d => { d.url = url.get(d.path) || null; });
  }
  return docs;
}

export async function subirDocumentoLocacion({ locacion, tipo, file, usuario, visibleCliente = true }) {
  if (!(file instanceof Blob)) throw new Error('Elige un archivo.');
  if (file.size > 15 * 1024 * 1024) throw new Error('El archivo pasa de 15 MB.');
  const { rutaDocumento } = await import('./helpers/programaSites.js');
  const id = 'pd_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
  const path = rutaDocumento(locacion.id, tipo, id, file.name);
  const { error: upErr } = await supabase.storage.from(BUCKET_ARCHIVOS).upload(path, file, { contentType: file.type || 'application/octet-stream', upsert: false });
  if (upErr) throw upErr;
  const { error } = await supabase.from('programa_documentos').insert({
    id, programa_id: locacion.programaId, locacion_id: locacion.id, tipo, nombre: file.name || 'archivo', path,
    mime: file.type || null, tamano_bytes: file.size || null, origen: 'erp',
    subido_por: `${usuario?.nombre || 'ERP'} (ERP)`, visible_cliente: !!visibleCliente,
  });
  if (error) { try { await supabase.storage.from(BUCKET_ARCHIVOS).remove([path]); } catch {} throw error; }
  if (tipo === 'aprobacion_personal') {
    await supabase.from('programa_locaciones').update({ personal_aprobado_at: new Date().toISOString(), personal_aprobado_por: usuario?.nombre || 'ERP' }).eq('id', locacion.id);
  }
  return id;
}

export async function cambiarVisibilidadDocumento(id, visible) {
  const { error } = await supabase.from('programa_documentos').update({ visible_cliente: !!visible }).eq('id', id);
  if (error) throw error;
}

export async function borrarDocumentoLocacion(doc) {
  const { error } = await supabase.from('programa_documentos').delete().eq('id', doc.id);
  if (error) throw error;
  try { await supabase.storage.from(BUCKET_ARCHIVOS).remove([doc.path]); } catch {}
}

// --- v8.59.3: firma guardada por persona (para firmar OCs y documentos desde el ERP) ---
export async function guardarFirmaPersona(personaId, blobPng) {
  const path = `firmas/${personaId}.png`;
  const { error: upErr } = await supabase.storage.from(BUCKET_ARCHIVOS).upload(path, blobPng, { contentType: 'image/png', upsert: true });
  if (upErr) throw upErr;
  const { error } = await supabase.from('personal').update({ firma_path: path }).eq('id', personaId);
  if (error) throw error;
  return path;
}

/** Bytes PNG de la firma guardada, o null si la persona no ha registrado su firma. */
export async function obtenerFirmaPersona(personaId) {
  const { data: p } = await supabase.from('personal').select('firma_path').eq('id', personaId).maybeSingle();
  if (!p?.firma_path) return null;
  const { data, error } = await supabase.storage.from(BUCKET_ARCHIVOS).download(p.firma_path);
  if (error || !data) return null;
  return new Uint8Array(await data.arrayBuffer());
}

/**
 * v8.72.2: las OTRAS cotizaciones del mismo sitio (p. ej. la pintura, que vive en otra obra con
 * su propia cotización). La OC del cliente puede traer techo + pintura juntos y validarOC la
 * cuadra contra la suma. Devuelve [{ ref, monto, proyectoId }].
 */
export async function cotizacionesDelSitio(loc) {
  const { esObraDelSitio } = await import('./helpers/validarOC.js');
  const { data: prog } = await supabase.from('programas').select('cliente_id, cliente_nombre').eq('id', loc.programaId).maybeSingle();
  let q = supabase.from('proyectos').select('id, nombre, referencia_odoo, referencia_proyecto, valor_cotizacion, estado')
    .eq('archivado', false).not('valor_cotizacion', 'is', null);
  if (prog?.cliente_id) q = q.eq('cliente_id', prog.cliente_id);
  else if (prog?.cliente_nombre) q = q.ilike('cliente', `%${prog.cliente_nombre.split(' ')[0]}%`);
  else return [];
  const [{ data }, { data: otras }] = await Promise.all([q,
    supabase.from('programa_locaciones').select('id, proyecto_id, cotizacion_ref').eq('programa_id', loc.programaId).neq('id', loc.id)]);
  // Una obra que ya es la de otra sucursal no es "la otra cotización" de esta (Nuevo Mirador del Este ≠ Mirador del Sur).
  const deOtras = new Set((otras || []).flatMap(o => [o.proyecto_id, o.cotizacion_ref]).filter(Boolean));
  return (data || [])
    .filter(p => p.id !== loc.proyectoId && p.estado !== 'cancelado' && !deOtras.has(p.id) && !deOtras.has(p.referencia_odoo))
    .filter(p => p.referencia_odoo !== loc.cotizacionRef)
    .filter(p => esObraDelSitio({ nombre: p.nombre, referenciaProyecto: p.referencia_proyecto }, loc))
    .map(p => ({ ref: p.referencia_odoo || p.nombre, monto: Number(p.valor_cotizacion), proyectoId: p.id }));
}

/** Números de OC ya cargados en el programa (para no repetir una OC en otra sucursal). */
export async function numerosOCPrograma(programaId, exceptoLocacionId = null) {
  let q = supabase.from('programa_documentos').select('numero_oc, locacion_id').eq('programa_id', programaId).not('numero_oc', 'is', null);
  const { data } = await q;
  return (data || []).filter(d => d.locacion_id !== exceptoLocacionId).map(d => d.numero_oc);
}

/**
 * Guarda la OC del cliente: la original (interna) y la firmada y sellada (la ve el cliente),
 * con el número de OC y el resultado de la validación. Devuelve el id de la firmada.
 */
export async function guardarOCPrograma({ locacion, original, firmadaBytes, numeroOc, validacion, usuario }) {
  const { rutaDocumento } = await import('./helpers/programaSites.js');
  const base = (original?.name || `OC_${numeroOc || ''}.pdf`).replace(/\.pdf$/i, '');
  const subir = async (tipo, blob, nombre, visible) => {
    const id = 'pd_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
    const path = rutaDocumento(locacion.id, tipo, id, nombre);
    const { error: upErr } = await supabase.storage.from(BUCKET_ARCHIVOS).upload(path, blob, { contentType: 'application/pdf', upsert: false });
    if (upErr) throw upErr;
    const { error } = await supabase.from('programa_documentos').insert({
      id, programa_id: locacion.programaId, locacion_id: locacion.id, tipo, nombre, path,
      mime: 'application/pdf', tamano_bytes: blob.size || null, origen: 'erp',
      subido_por: `${usuario?.nombre || 'ERP'} (ERP)`, visible_cliente: visible,
      numero_oc: numeroOc || null, validacion: validacion || null,
    });
    if (error) { try { await supabase.storage.from(BUCKET_ARCHIVOS).remove([path]); } catch {} throw error; }
    return id;
  };
  await subir('oc', original, `${base}.pdf`, false);
  return subir('oc_firmada', new Blob([firmadaBytes], { type: 'application/pdf' }), `${base}_firmada.pdf`, true);
}

// ============================================================
// v8.61.0: reportes atrasados (aprobación) y avance de arranque
// ============================================================
export async function listarReportesAtrasadosPendientes() {
  const { data, error } = await supabase.from('reportes')
    .select('id, proyecto_id, area_id, tarea_id, fecha, m2, rollos, supervisor, atraso_dias, atraso_motivo, created_at')
    .eq('atraso_estado', 'pendiente').order('created_at', { ascending: true });
  if (error) throw error;
  return (data || []).map(r => ({
    id: r.id, proyectoId: r.proyecto_id, areaId: r.area_id, tareaId: r.tarea_id, fecha: r.fecha,
    m2: r.m2 != null ? Number(r.m2) : null, rollos: r.rollos, supervisor: r.supervisor,
    atrasoDias: r.atraso_dias, atrasoMotivo: r.atraso_motivo, createdAt: r.created_at,
  }));
}

/** Aprueba o rechaza un reporte atrasado. La aprobación avisa a Leo por correo (lo hace el servidor). */
export async function resolverReporteAtrasado(reporteId, { aprobar, nota, usuario }) {
  const resp = await fetch('/api/reportes/resolver-atraso', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reporteId, aprobar: !!aprobar, nota: nota || '', quien: usuario?.nombre || '' }),
  });
  const j = await resp.json().catch(() => ({}));
  if (!resp.ok || !j.ok) throw new Error(j.error || 'No se pudo guardar.');
  return j;
}

/** Avance de arranque: por cada área, el % que la obra ya traía → un reporte por tarea (no paga, no produce). */
export async function registrarAvanceArranque({ proyecto, sistemas, porcentajes, usuario }) {
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santo_Domingo' }).format(new Date());
  const filas = [];
  (proyecto.areas || []).forEach(area => {
    const pct = Number(porcentajes[area.id]);
    if (!(pct > 0)) return;
    const sis = sistemas[area.sistemaId || proyecto.sistema];
    (sis?.tareas || []).forEach(t => {
      filas.push({
        id: 'r_arr_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
        proyecto_id: proyecto.id, area_id: area.id, tarea_id: t.id, fecha: hoy,
        m2: Math.round(Number(area.m2 || 0) * Math.min(pct, 100)) / 100,
        arranque: true, nota: `Avance de arranque: ${Math.min(pct, 100)}% al entrar al ERP`,
        supervisor: usuario?.nombre || null, supervisor_id: usuario?.id || null,
      });
    });
  });
  if (!filas.length) throw new Error('Pon el % de al menos un área.');
  const { error } = await supabase.from('reportes').insert(filas);
  if (error) throw error;
  return filas.length;
}

// v8.77.0: importaciones (una fila por carga / OC de Odoo). Lo llena
// ~/erp-agente/importaciones/sync_importaciones.py (Odoo + tracking naviera).
const mapImportacion = (r) => ({
  id: r.id, empresa: r.empresa, proveedor: r.proveedor, proveedorCodigo: r.proveedor_codigo, odooPoId: r.odoo_po_id,
  oc: r.oc, proforma: r.proforma, fechaOrden: r.fecha_orden, moneda: r.moneda || 'USD',
  montoFob: Number(r.monto_fob || 0), flete: Number(r.flete || 0), montoTotal: Number(r.monto_total || 0),
  anticipo: Number(r.anticipo || 0), anticipoFecha: r.anticipo_fecha, pagado: Number(r.pagado || 0), saldo: Number(r.saldo || 0),
  facturaOdoo: r.factura_odoo, facturaComercial: r.factura_comercial, vence: r.vence,
  recepcionOdoo: r.recepcion_odoo, recepcionEstado: r.recepcion_estado, recepcionFecha: r.recepcion_fecha,
  productos: r.productos || [], bl: r.bl, contenedor: r.contenedor, naviera: r.naviera, buque: r.buque,
  puertoOrigen: r.puerto_origen, puertoTransbordo: r.puerto_transbordo, puertoDestino: r.puerto_destino,
  etd: r.etd, eta: r.eta, etaOriginal: r.eta_original, estado: r.estado || 'produccion',
  tracking: r.tracking || null, trackingUltimoEvento: r.tracking_ultimo_evento, trackingActualizado: r.tracking_actualizado,
  notas: r.notas || '', updatedAt: r.updated_at,
  carpeta: r.carpeta || null, documentos: r.documentos || [], archivos: r.archivos || [], checklist: r.checklist || {},
  creditoDias: r.credito_dias ?? null, // v8.111.0: proveedor a crédito (R.M. Lucas)
  drConsolidador: r.dr_consolidador ?? null, fechaConsolidador: r.fecha_consolidador ?? null, // v8.112.0: dock receipt de Antillean Miami
});

export async function listarImportaciones() {
  const { data, error } = await supabase.from('importaciones').select('*').order('fecha_orden', { ascending: false });
  if (error) { console.warn('listarImportaciones:', error.message); return []; }
  return (data || []).map(mapImportacion);
}

// Solo los campos que se capturan a mano (lo demás viene de Odoo / naviera).
export async function actualizarImportacion(id, cambios) {
  const permitidos = { bl: 'bl', contenedor: 'contenedor', naviera: 'naviera', facturaComercial: 'factura_comercial', notas: 'notas', estado: 'estado', proforma: 'proforma' };
  const fila = {};
  for (const [k, col] of Object.entries(permitidos)) if (k in cambios) fila[col] = cambios[k] === '' ? null : cambios[k];
  fila.updated_at = new Date().toISOString();
  const { error } = await supabase.from('importaciones').update(fila).eq('id', id);
  if (error) throw new Error(error.message);
}

export async function guardarChecklistImportacion(id, checklist) {
  const { error } = await supabase.from('importaciones').update({ checklist, updated_at: new Date().toISOString() }).eq('id', id);
  if (error) throw new Error(error.message);
}

// Correos de la carga: el ERP los deja en cola y la Mac los manda desde el buzón de quien
// los ejecutó (SMTP), con los adjuntos de la carpeta Dropbox de la carga.
export async function listarEnviosImportacion(importacionId) {
  const { data, error } = await supabase.from('importaciones_envios').select('*').eq('importacion_id', importacionId).order('created_at', { ascending: false });
  if (error) { console.warn('listarEnviosImportacion:', error.message); return []; }
  return (data || []).map(r => ({ id: r.id, tipo: r.tipo, deEmail: r.de_email, deNombre: r.de_nombre, para: r.para || [], cc: r.cc || [], asunto: r.asunto,
    cuerpo: r.cuerpo, adjuntos: r.adjuntos || [], estado: r.estado, error: r.error, creadoPor: r.creado_por, createdAt: r.created_at, enviadoAt: r.enviado_at }));
}

export async function encolarEnvioImportacion({ importacionId, tipo, deEmail, deNombre, para, cc, asunto, cuerpo, adjuntos }) {
  const { error } = await supabase.from('importaciones_envios').insert({ importacion_id: importacionId, tipo, de_email: deEmail, de_nombre: deNombre,
    para, cc, asunto, cuerpo, adjuntos, creado_por: deNombre, estado: 'pendiente' });
  if (error) throw new Error(error.message);
}

// v8.79.0: inventario de productos importados (existencia, salidas por mes, comprometido) — lo llena la Mac desde Odoo.
export async function listarInventarioProductos() {
  const { data, error } = await supabase.from('inventario_productos').select('*').order('producto');
  if (error) { console.warn('listarInventarioProductos:', error.message); return []; }
  return (data || []).map(r => ({ odooProductId: r.odoo_product_id, producto: r.producto, proveedor: r.proveedor, uom: r.uom,
    stock: Number(r.stock || 0), stockUbicaciones: r.stock_ubicaciones || {}, comprometido: Number(r.comprometido || 0),
    costoUnitario: Number(r.costo_unitario || 0), mensual: r.mensual || {}, minimo: r.minimo != null ? Number(r.minimo) : null, updatedAt: r.updated_at }));
}

// v8.80.0: demanda pendiente de obras aprobadas por producto (lo requerido − lo que ya salió en Odoo).
export async function listarInventarioDemanda() {
  const { data, error } = await supabase.from('inventario_demanda').select('*').order('desde');
  if (error) { console.warn('listarInventarioDemanda:', error.message); return []; }
  return (data || []).map(r => ({ id: r.id, odooProductId: r.odoo_product_id, proyectoId: r.proyecto_id, proyecto: r.proyecto, referencia: r.referencia,
    estadoObra: r.estado_obra, fuente: r.fuente, m2: Number(r.m2 || 0), requerido: Number(r.requerido || 0), salido: Number(r.salido || 0),
    pendiente: Number(r.pendiente || 0), desde: r.desde, hasta: r.hasta }));
}
