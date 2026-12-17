import { getFamilia } from './comunes'
import { listEquipos } from './sistemas'

/**
 * Candado de la baja de personal (espeja el del servidor, SPEC Fase 1 §4): una persona no se da de baja mientras tenga equipos a su nombre
 * (`responsableId`) que no estén devueltos (`disponible`) ni dados de baja con cargo. Los equipos con solo texto legado NO bloquean (se avisan).
 * Sin dependencias de pantallas: lo usan `setParticipanteActivo`, el asistente «Baja de personal» y las pruebas.
 */

/** Minúsculas, sin acentos ni espacios repetidos. */
export function normalizarNombre(s) {
  return (s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
}

/** Dominio de inventario de un equipo (`sistemas` o `mantenimiento`). */
export function dominioDeEquipo(equipo) {
  return getFamilia(equipo.familiaId)?.tipo === 'mantenimiento' ? 'mantenimiento' : 'sistemas'
}

/** Nombre corto para listas: «Modelo (serie)». */
export function nombreCortoEquipo(e) {
  const base = e.modelo || e.numeroSerie || e.id
  return e.modelo && e.numeroSerie ? `${base} (${e.numeroSerie})` : base
}

/** Equipos a nombre de la persona (por `responsableId`) sin devolución ni baja: asignados, en reparación o dañados. */
export function equiposPendientesDePersona(participanteId) {
  if (!participanteId) return []
  return listEquipos().filter((e) => e.responsableId === participanteId && e.estado !== 'baja' && e.estado !== 'disponible')
}

/** Equipos con texto libre (sin `responsableId`) cuyo nombre coincide con el de la persona: solo se avisan, no bloquean. */
export function equiposLegadoPorNombre(participante) {
  const n = normalizarNombre(participante?.nombre)
  if (!n) return []
  return listEquipos().filter((e) => !e.responsableId && e.estado !== 'baja' && e.estado !== 'disponible' && normalizarNombre(e.usuarioAsignado) === n)
}

/** Lista corta de equipos para un mensaje: los primeros tres y «y N más». */
export function listaCortaEquipos(equipos, max = 3) {
  const nombres = equipos.slice(0, max).map(nombreCortoEquipo)
  return equipos.length > max ? `${nombres.join(', ')} y ${equipos.length - max} más` : nombres.join(', ')
}

/** Mensaje del candado (mismo texto que el servidor); '' si la persona no tiene equipos pendientes. */
export function mensajeCandadoBaja(participante) {
  const equipos = equiposPendientesDePersona(participante?.id)
  if (equipos.length === 0) return ''
  return `No se puede dar de baja a ${participante.nombre}: tiene ${equipos.length} equipo(s) asignado(s) sin devolución ni cargo registrado (${listaCortaEquipos(equipos)}). Registra la devolución o el cargo por pérdida primero.`
}
