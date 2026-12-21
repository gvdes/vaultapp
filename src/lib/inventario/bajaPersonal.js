import { track } from '../reactive'
import { user } from '../auth'
import { canResolverEquipoBaja } from '../access'
import { getParticipante } from '../compras/participantes'
import { getUbicacion } from './comunes'
import { updateEquipo } from './sistemas'
import { registrarResponsiva, getResponsivaActual } from './responsivas'
import { equiposPendientesDePersona, equiposLegadoPorNombre, dominioDeEquipo } from './bajaPersonalCore'

export * from './bajaPersonalCore'

/**
 * Asistente «Baja de personal» (SPEC Fase 1 §4): resuelve, equipo por equipo, lo que una persona tiene a su nombre antes de darla de baja.
 *  (a) Devuelto  → responsiva tipo `devolucion`, equipo `disponible` (o `danado` si regresa dañado), ubicación destino obligatoria del árbol,
 *                  estado físico, foto opcional y `responsableId` nulo.
 *  (b) No devuelto → cargo por pérdida (BajaPerdidaModal/registrarCargoPerdida) con `participanteId`; el equipo pasa a `baja`.
 * «Confirmar baja» (con el motivo de la persona) solo cuando no queda nada pendiente. El servidor repite el candado.
 */

export const MOTIVO_DEVOLUCION = 'Devolución al causar baja el responsable'

/** Estados físicos que se ofrecen al recibir un equipo devuelto. */
export const ESTADOS_FISICOS_DEVOLUCION = [
  { id: 'bueno', label: 'Buen estado', estadoEquipo: 'disponible' },
  { id: 'desgaste', label: 'Con desgaste o detalles estéticos', estadoEquipo: 'disponible' },
  { id: 'danado', label: 'Dañado (requiere revisión o reparación)', estadoEquipo: 'danado' },
]

/**
 * Situación de la baja de una persona para quien la ejecuta.
 * @param {string} participanteId
 * @param {string} [role] - Rol de quien ejecuta (por omisión, el de la sesión).
 * @returns {{ propios: object[], otros: object[], legado: object[], pendientes: number }} `propios` = equipos que este rol puede resolver; `otros` = equipos
 *   de otro dominio que debe resolver otro custodio; `legado` = equipos con solo texto cuyo nombre coincide (aviso, no bloquean).
 */
export function situacionBaja(participanteId, role) {
  track()
  const r = role ?? user.value?.role
  const p = getParticipante(participanteId)
  const todos = equiposPendientesDePersona(participanteId).map((equipo) => ({ equipo, dominio: dominioDeEquipo(equipo) }))
  const propios = todos.filter((x) => canResolverEquipoBaja(r, x.dominio))
  const otros = todos.filter((x) => !canResolverEquipoBaja(r, x.dominio))
  return { propios, otros, legado: p ? equiposLegadoPorNombre(p) : [], pendientes: todos.length }
}

/**
 * Registra la devolución de un equipo al causar baja su responsable.
 * @param {{ equipo: object, participante: object, ubicacionId: string, estadoFisico?: 'bueno' | 'desgaste' | 'danado', fotoUrl?: string, notas?: string, registradoPor?: string, autorizadoPor?: string }} d
 */
export async function registrarDevolucionBaja(d) {
  const { equipo, participante, estadoFisico = 'bueno' } = d
  if (!d.ubicacionId || !getUbicacion(d.ubicacionId)) throw new Error('Elige la ubicación donde queda el equipo devuelto.')
  const fisico = ESTADOS_FISICOS_DEVOLUCION.find((e) => e.id === estadoFisico)
  if (!fisico) throw new Error('Elige el estado físico del equipo.')
  const quien = d.registradoPor ?? user.value?.displayName ?? user.value?.username ?? 'Sistema'
  const previa = getResponsivaActual(equipo.id)
  const notas = [fisico.label, d.notas?.trim()].filter(Boolean).join(' · ')
  const resp = await registrarResponsiva({
    equipoId: equipo.id,
    tipo: 'devolucion',
    responsableId: participante.id,
    ubicacionId: d.ubicacionId,
    entregadoPor: participante.nombre || equipo.usuarioAsignado,
    puesto: participante.puesto || undefined,
    autorizadoPor: d.autorizadoPor || undefined,
    estadoEquipo: fisico.estadoEquipo,
    fotoUrl: d.fotoUrl || undefined,
    notas: `${MOTIVO_DEVOLUCION}. ${notas}`,
  })
  await updateEquipo(
    equipo.id,
    {
      estado: fisico.estadoEquipo,
      ubicacionId: d.ubicacionId,
      usuarioAsignado: '',
      puesto: '',
      fechaAsignacion: '',
      responsableId: '',
      // La responsiva firmada anterior era de la persona que se va.
      ...(previa || equipo.responsivaUrl ? { responsivaUrl: '' } : {}),
    },
    quien,
    { motivo: MOTIVO_DEVOLUCION },
  )
  return resp
}
