import { track } from '../reactive'
import { registrarBitacora } from '../bitacora'
import { getFamilia, guardarUbicacion, listUbicacionesTodas } from './comunes'
import { listEquipos } from './sistemas'
import { listMateriales } from './mantenimiento'
import { listAuditorias } from './auditorias'
import {
  acumularConteos,
  descendientes,
  hijosDe,
  validarBaja,
  validarMover,
  validarNodo,
  validarReactivacion,
} from './ubicaciones'

/**
 * Administración del árbol de ubicaciones (página «Ubicaciones»): alta de hijos, edición, mover, baja con motivo y reactivación, más los
 * conteos por nodo con subtotales. Las reglas están en lib/inventario/ubicaciones.js (idénticas a las del servidor); aquí se aplican y se
 * persiste con `guardarUbicacion` (caché + localStorage en modo demo, API en modo servidor). Nada se borra.
 */

function lanzar(errores) {
  if (errores.length > 0) throw new Error(errores[0])
}

function nuevoId() {
  return `ubi-${Date.now().toString(36)}-${Math.round(Math.random() * 1e6).toString(36)}`
}

const limpiar = (v) => (typeof v === 'string' ? v.trim() : v)

/** Siguiente `orden` entre los hermanos de un padre. */
function siguienteOrden(lista, padreId) {
  const hermanos = hijosDe(lista, padreId ?? null)
  return hermanos.reduce((max, h) => Math.max(max, h.orden ?? 0), 0) + 1
}

/**
 * Da de alta una ubicación. `padreId` vacío = raíz (sitio: sucursal/cedis/oficina); con padre, tipo piso/area/bodega/sala/anaquel/otro.
 * @param {{ nombre: string, tipo: string, padreId?: string, codigo?: string, notas?: string, orden?: number, lat?: number, lng?: number }} input
 */
export async function crearUbicacion(input) {
  const lista = listUbicacionesTodas()
  const nodo = {
    id: nuevoId(),
    nombre: limpiar(input.nombre ?? ''),
    tipo: input.tipo,
    activo: true,
    padreId: input.padreId || undefined,
    codigo: limpiar(input.codigo ?? '') || undefined,
    notas: limpiar(input.notas ?? '') || undefined,
    orden: input.orden ?? siguienteOrden(lista, input.padreId),
    ...(input.padreId ? {} : { lat: input.lat, lng: input.lng }),
  }
  lanzar(validarNodo(lista, nodo))
  await guardarUbicacion(nodo, true)
  registrarBitacora({ tabla: 'inv_ubicaciones', registroId: nodo.id, accion: 'alta', despues: nodo, detalle: `Alta de ubicación ${nodo.nombre}` })
  return nodo
}

/** Edita nombre, código, tipo, notas, orden y (en sitios) coordenadas del mapa (no mueve: para eso `moverUbicacion`). */
export async function editarUbicacion(id, patch) {
  const lista = listUbicacionesTodas()
  const prev = lista.find((u) => u.id === id)
  if (!prev) throw new Error('La ubicación no existe.')
  const next = {
    ...prev,
    ...(patch.nombre !== undefined ? { nombre: limpiar(patch.nombre) } : {}),
    ...(patch.tipo !== undefined ? { tipo: patch.tipo } : {}),
    ...(patch.codigo !== undefined ? { codigo: limpiar(patch.codigo) || undefined } : {}),
    ...(patch.notas !== undefined ? { notas: limpiar(patch.notas) || undefined } : {}),
    ...(patch.orden !== undefined ? { orden: Number(patch.orden) || 0 } : {}),
    // coordenadas: solo en sitios (raíces); `null` las quita
    ...(!prev.padreId && patch.lat !== undefined ? { lat: patch.lat ?? undefined, lng: patch.lng ?? undefined } : {}),
  }
  lanzar(validarNodo(lista, next, id))
  await guardarUbicacion(next, false)
  registrarBitacora({ tabla: 'inv_ubicaciones', registroId: id, accion: 'cambio', antes: prev, despues: next, detalle: `Cambio en la ubicación ${prev.nombre}` })
  return next
}

/** Cambia el padre (null = convertir en raíz). Valida ciclos, profundidad y tipo; con nuevo nivel se debe indicar el tipo compatible. */
export async function moverUbicacion(id, nuevoPadreId, nuevoTipo) {
  const lista = listUbicacionesTodas()
  const prev = lista.find((u) => u.id === id)
  if (!prev) throw new Error('La ubicación no existe.')
  lanzar(validarMover(lista, id, nuevoPadreId, nuevoTipo))
  const next = { ...prev, padreId: nuevoPadreId || undefined, tipo: nuevoTipo ?? prev.tipo }
  if (nuevoPadreId) {
    delete next.lat
    delete next.lng
  }
  await guardarUbicacion(next, false)
  registrarBitacora({
    tabla: 'inv_ubicaciones',
    registroId: id,
    accion: 'traslado',
    antes: { padreId: prev.padreId ?? null, tipo: prev.tipo },
    despues: { padreId: next.padreId ?? null, tipo: next.tipo },
    detalle: `Se movió ${prev.nombre} dentro del árbol`,
  })
  return next
}

/** Qué ocupa un nodo (y sus descendientes activos): equipos no dados de baja, materiales con existencia y auditorías en curso. */
export function ocupacionDe(id) {
  track()
  const lista = listUbicacionesTodas()
  const ids = new Set([id, ...descendientes(lista, id, { soloActivos: true }).map((u) => u.id)])
  return {
    equipos: listEquipos().filter((e) => e.estado !== 'baja' && e.ubicacionId && ids.has(e.ubicacionId)).length,
    materiales: listMateriales().filter((m) => m.cantidadActual > 0 && m.ubicacionId && ids.has(m.ubicacionId)).length,
    auditorias: listAuditorias().filter((a) => a.estado !== 'completada' && ids.has(a.ubicacionId)).length,
  }
}

/** Mensajes que impedirían la baja (vacío = se puede). */
export function bloqueosDeBaja(id, motivo = 'x') {
  return validarBaja(listUbicacionesTodas(), id, motivo, ocupacionDe(id))
}

/** Baja (activo = false) con motivo obligatorio; se rechaza con hijos activos, equipos, material con existencia o auditorías en curso. */
export async function darDeBajaUbicacion(id, motivo) {
  const lista = listUbicacionesTodas()
  const prev = lista.find((u) => u.id === id)
  if (!prev) throw new Error('La ubicación no existe.')
  lanzar(validarBaja(lista, id, motivo, ocupacionDe(id)))
  const next = { ...prev, activo: false, motivoBaja: String(motivo).trim() }
  await guardarUbicacion(next, false)
  registrarBitacora({
    tabla: 'inv_ubicaciones',
    registroId: id,
    accion: 'baja',
    antes: { activo: true },
    despues: { activo: false, motivoBaja: next.motivoBaja },
    detalle: `Baja de la ubicación ${prev.nombre}: ${next.motivoBaja}`,
  })
  return next
}

/** Reactiva una ubicación (el padre debe estar activo); limpia el motivo de baja. */
export async function reactivarUbicacion(id) {
  const lista = listUbicacionesTodas()
  const prev = lista.find((u) => u.id === id)
  if (!prev) throw new Error('La ubicación no existe.')
  lanzar(validarReactivacion(lista, id))
  const next = { ...prev, activo: true, motivoBaja: undefined }
  await guardarUbicacion(next, false)
  registrarBitacora({
    tabla: 'inv_ubicaciones',
    registroId: id,
    accion: 'reactivación',
    antes: { activo: false, motivoBaja: prev.motivoBaja },
    despues: { activo: true },
    detalle: `Reactivación de la ubicación ${prev.nombre}`,
  })
  return next
}

/**
 * Conteos por nodo: equipos (no dados de baja) y materiales (con existencia) directos y con subtotales de descendientes.
 * `dominio` ('sistemas' | 'mantenimiento') limita lo que se cuenta; sin dominio cuenta todo.
 * @returns {Map<string, import('./ubicaciones').ConteoUbicacion>}
 */
export function conteosPorUbicacion(dominio) {
  track()
  const directos = new Map()
  const suma = (id, campo) => {
    const d = directos.get(id) ?? { equipos: 0, materiales: 0 }
    d[campo] += 1
    directos.set(id, d)
  }
  for (const e of listEquipos()) {
    if (e.estado === 'baja' || !e.ubicacionId) continue
    if (dominio && getFamilia(e.familiaId)?.tipo !== dominio) continue
    suma(e.ubicacionId, 'equipos')
  }
  for (const m of listMateriales()) {
    if (!m.ubicacionId || !(m.cantidadActual > 0)) continue
    if (dominio && getFamilia(m.familiaId)?.tipo !== dominio) continue
    suma(m.ubicacionId, 'materiales')
  }
  return acumularConteos(listUbicacionesTodas(), directos)
}
