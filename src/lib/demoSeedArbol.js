import { addParticipante, listParticipantes } from './compras'
import { normalizarTexto } from './inventario/ubicaciones'
import { UBICACION_STOCK_MAESTRO, getFamilia } from './inventario/comunes'
import { crearUbicacion } from './inventario/gestionUbicaciones'
import { addEquipo, listEquipos, updateEquipo } from './inventario/sistemas'
import { listMateriales, trasladarMaterial } from './inventario/mantenimiento'
import { registrarResponsiva } from './inventario/responsivas'
import { vincularEquipoAPersona } from './inventario/responsables'
import { toLocalDateString } from './dateUtils'

/**
 * Datos de DEMOSTRACIÓN del árbol de ubicaciones y de los responsables ligados al Directorio (solo modo demo local; nombres y correos ficticios).
 * Se siembra DESPUÉS de los datos de Compras (que crean el Directorio), de los equipos/materiales de `cargarDatosDeEjemplo` y de la baja de personal (lib/demoSeed.js).
 *  - Árbol: CEDIS Texcoco (pisos y bodegas), Bolivia (bodega y área de cajas), Corregidora (bodega), Soporte (bodega con anaqueles) y Mantenimiento (almacén).
 *  - Equipos en nodos hijos; unos asignados a personas del Directorio (con `responsableId`) y otros con solo texto libre para ilustrar el panel
 *    «Equipos sin persona vinculada» (uno con coincidencia única, escrito sin acentos ni mayúsculas; uno con dos coincidencias y uno sin coincidencia).
 */
export async function sembrarArbolDemo() {
  const soporte = 'Soporte e Infraestructura'
  const hoy = toLocalDateString(new Date())
  const U = {}
  const nodo = async (clave, padre, nombre, tipo, codigo) => {
    U[clave] = (await crearUbicacion({ nombre, tipo, padreId: padre, codigo })).id
    return U[clave]
  }

  // ---- Árbol de ejemplo ----
  const tex = 'cedis-texcoco'
  await nodo('texP1', tex, 'Piso 1', 'piso')
  await nodo('texP1A', U.texP1, 'Bodega A', 'bodega', 'TEX-1A')
  await nodo('texP1B', U.texP1, 'Bodega B', 'bodega', 'TEX-1B')
  await nodo('texP2', tex, 'Piso 2', 'piso')
  await nodo('texEmp', U.texP2, 'Área de empaque', 'area')
  await nodo('bolBod', 'suc-bolivia', 'Bodega', 'bodega')
  await nodo('bolCajas', 'suc-bolivia', 'Área de cajas', 'area', 'BOL-CAJAS')
  await nodo('corBod', 'suc-corregidora', 'Bodega', 'bodega')
  await nodo('sopBod', 'of-soporte-infraestructura', 'Bodega de equipos', 'bodega', 'SOP-B1')
  await nodo('sopAn1', U.sopBod, 'Anaquel 1', 'anaquel')
  await nodo('sopAn2', U.sopBod, 'Anaquel 2', 'anaquel')
  await nodo('sopAn3', U.sopBod, 'Anaquel 3', 'anaquel')
  await nodo('mtoAlm', 'of-mantenimiento', 'Almacén de herramienta', 'bodega', 'MTO-ALM')
  await nodo('mtoA', U.mtoAlm, 'Anaquel A', 'anaquel')
  await nodo('mtoB', U.mtoAlm, 'Anaquel B', 'anaquel')

  // ---- Colaboradores en el Directorio (rol solicitante: son quienes reciben equipos) ----
  // (si ya existen —p. ej. los que crea la baja de personal— se reutilizan)
  const persona = async (nombre, correo, area, ubicacionId, puesto) =>
    listParticipantes({ incluirInactivos: true }).find((p) => normalizarTexto(p.nombre) === normalizarTexto(nombre)) ??
    (await addParticipante({ nombre, correo: `${correo}@ejemplo.mx`, area, ubicacionId, puesto, roles: ['solicitante'] }))
  const laura = await persona('Laura Méndez', 'laura.mendez.demo', 'Ventas', 'suc-bolivia', 'Gerente de sucursal')
  const carlos = await persona('Carlos Ruiz', 'carlos.ruiz.demo', 'Compras', 'of-compras', 'Analista de Compras')
  const jorge = await persona('Jorge Salas', 'jorge.salas.demo', 'Operaciones', 'cedis-sp-piso-2', 'Almacenista')
  await persona('Rosa Herrera', 'rosa.herrera.demo', 'Talento', 'of-talento', 'Analista de Talento')
  await persona('Luis Ortega Salas', 'luis.ortega.salas.demo', 'Ventas', 'suc-corregidora', 'Gerente de sucursal')
  await persona('Luis Ortega Pérez', 'luis.ortega.perez.demo', 'Operaciones', 'cedis-texcoco', 'Almacenista')

  const porSerie = (s) => listEquipos().find((e) => e.numeroSerie === s)
  const mover = (serie, ubicacionId) => updateEquipo(porSerie(serie).id, { ubicacionId }, soporte)

  // ---- Equipos en nodos hijos ----
  await mover('CAM-HK-005', U.sopAn1)
  await mover('TKT-EP-003', U.bolCajas)

  // ---- Responsables ligados al Directorio (con la bitácora de vinculación) ----
  for (const [serie, p] of [['DL-5440-001', laura], ['DL-5440-002', carlos], ['RAD-450-021', jorge]]) {
    const e = porSerie(serie)
    if (e && !e.responsableId) await vincularEquipoAPersona(e.id, p.id, soporte)
  }

  // ---- Legado: solo texto libre (para el panel «Equipos sin persona vinculada») ----
  // MON-LG24-031 → «rosa herrera» (una coincidencia: «Rosa Herrera», aunque cambien mayúsculas). CEL-A54-012 → «Luis Ortega» (dos coincidencias). TKT-EP-003 → «Caja 1» (ninguna).
  await updateEquipo(porSerie('MON-LG24-031').id, { ubicacionId: 'of-talento', estado: 'asignado', usuarioAsignado: 'rosa herrera', puesto: 'Analista de Talento', fechaAsignacion: hoy }, soporte)
  await updateEquipo(porSerie('CEL-A54-012').id, { ubicacionId: U.texP1A, estado: 'asignado', usuarioAsignado: 'Luis Ortega', puesto: 'Almacenista', fechaAsignacion: hoy }, soporte)

  // ---- Mantenimiento: herramienta serializada en el almacén, una asignada a una persona del Directorio ----
  const lider = listParticipantes().find((p) => p.nombre.startsWith('Líder de Mantenimiento'))
  const herr = (modelo, marca, serie, costo, proveedor, factura) =>
    addEquipo({ familiaId: 'fam-herramienta', modelo, marca, numeroSerie: serie, ubicacionId: U.mtoA, proveedor, fechaCompra: hoy, numeroFactura: factura, costoTotal: costo, garantiaMeses: 12, estado: 'disponible' }, 'Mantenimiento')
  await herr('Taladro percutor 1/2"', 'Bosch', 'HTA-TP-001', 2450, 'Ferretería Industrial MX', 'FAC-3301')
  const rotomartillo = await herr('Rotomartillo SDS', 'Makita', 'HTA-RM-002', 6800, 'Ferretería Industrial MX', 'FAC-3302')
  if (lider && getFamilia(rotomartillo.familiaId)) {
    await updateEquipo(rotomartillo.id, { estado: 'asignado', responsableId: lider.id, usuarioAsignado: lider.nombre, puesto: lider.puesto, fechaAsignacion: hoy }, 'Mantenimiento')
    await registrarResponsiva({
      equipoId: rotomartillo.id,
      tipo: 'entrega',
      responsable: lider.nombre,
      responsableId: lider.id,
      puesto: lider.puesto,
      ubicacionId: U.mtoA,
      entregadoPor: 'Mantenimiento',
      estadoEquipo: 'asignado',
      notas: 'Herramienta de uso en obra',
    })
  }

  // ---- Material en nodos hijos (traslados desde el stock maestro) ----
  const material = (n) => listMateriales().find((m) => m.nombre === n && m.ubicacionId === UBICACION_STOCK_MAESTRO && m.cantidadActual > 0)
  const traslada = async (nombre, cantidad, destinoId, motivo, quien) => {
    const m = material(nombre)
    if (m) await trasladarMaterial({ materialId: m.id, destinoId, cantidad, fecha: hoy, motivo, quienSolicito: quien, quienEntrego: soporte })
  }
  await traslada('Cable HDMI 2m', 5, U.sopAn2, 'Resguardo en anaquel de Soporte', 'Soporte')
  await traslada('Chapa de seguridad', 2, U.mtoB, 'Resguardo en almacén de herramienta', 'Mantenimiento')
  await traslada('Desengrasante 1L', 3, U.texP1B, 'Limpieza de bodega', 'Operaciones')
  await traslada('Foco LED 12W', 6, U.corBod, 'Reposición de iluminación en bodega', 'Luis Ortega')
}
