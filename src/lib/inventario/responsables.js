import { track } from '../reactive'
import { registrarBitacora } from '../bitacora'
import { getParticipante, listParticipantes } from '../compras'
import { getFamilia, nombreUbicacion } from './comunes'
import { listEquipos, updateEquipo } from './sistemas'
import { actualizarResponsiva, getResponsivaActual } from './responsivas'
import { normalizarTexto } from './ubicaciones'

/**
 * Responsable ligado al Directorio (SPEC §3). `inv_equipos.usuario_asignado` era TEXTO LIBRE (un acento distinto rompía cualquier verificación);
 * ahora el equipo guarda `responsableId` (persona del Directorio) y `usuarioAsignado` queda como foto del nombre mostrado. Los registros viejos con
 * solo texto siguen siendo válidos hasta que se vinculan con el panel «Equipos sin persona vinculada».
 */

/**
 * @typedef {object} CoincidenciaDirectorio
 * @property {object} participante - Persona activa del Directorio.
 * @property {'exacta' | 'parcial'} tipo - exacta: mismo nombre sin acentos/mayúsculas/espacios; parcial: todas las palabras del texto están en el nombre.
 */

/** Palabras de un nombre sin acentos ni mayúsculas ni signos. */
function palabras(texto) {
  return normalizarTexto(texto)
    .replace(/[^a-z0-9ñ ]/g, ' ')
    .split(' ')
    .filter(Boolean)
}

/**
 * Personas ACTIVAS del Directorio que podrían ser el texto libre de un equipo (normalizado: sin acentos, mayúsculas ni espacios repetidos).
 * Primero las exactas; luego las parciales (todas las palabras del texto aparecen en el nombre de la persona). Sin coincidencias → [].
 * @returns {CoincidenciaDirectorio[]}
 */
export function coincidenciasDirectorio(texto, personas = listParticipantes()) {
  const q = palabras(texto)
  if (q.length === 0) return []
  const clave = q.join(' ')
  const exactas = []
  const parciales = []
  for (const p of personas) {
    if (!p.activo) continue
    const w = palabras(p.nombre)
    if (w.join(' ') === clave) exactas.push({ participante: p, tipo: 'exacta' })
    else if (q.length >= 2 && q.every((x) => w.includes(x))) parciales.push({ participante: p, tipo: 'parcial' })
  }
  return [...exactas, ...parciales]
}

/** Equipos con responsable en texto libre (sin `responsableId`) que no están dados de baja. `dominio` limita a sistemas o mantenimiento. */
export function equiposSinVinculo(dominio) {
  track()
  return listEquipos().filter(
    (e) => e.estado !== 'baja' && !e.responsableId && (e.usuarioAsignado ?? '').trim() !== '' && (!dominio || getFamilia(e.familiaId)?.tipo === dominio),
  )
}

/**
 * Filas del panel «Equipos sin persona vinculada»: cada equipo con sus coincidencias propuestas del Directorio.
 * @returns {{ equipo: object, texto: string, coincidencias: CoincidenciaDirectorio[], ubicacion: string }[]}
 */
export function propuestasDeVinculo(dominio) {
  track()
  const personas = listParticipantes()
  return equiposSinVinculo(dominio).map((equipo) => ({
    equipo,
    texto: (equipo.usuarioAsignado ?? '').trim(),
    coincidencias: coincidenciasDirectorio(equipo.usuarioAsignado, personas),
    ubicacion: nombreUbicacion(equipo.ubicacionId, 'Sin ubicación'),
  }))
}

/** Equipos (no dados de baja) cuyo responsable es esta persona del Directorio. */
export function equiposDeResponsable(participanteId) {
  track()
  return listEquipos().filter((e) => e.estado !== 'baja' && e.responsableId === participanteId)
}

/** Campos del equipo que se guardan al asignarlo a una persona del Directorio: id + nombre (+ puesto si vino vacío). */
export function camposDeResponsable(participante, puestoActual = '') {
  return {
    responsableId: participante.id,
    usuarioAsignado: participante.nombre,
    puesto: (puestoActual ?? '').trim() || participante.puesto || '',
  }
}

/**
 * Vincula un equipo con texto libre a una persona del Directorio: guarda `responsableId`, sincroniza el nombre (y el puesto si estaba vacío),
 * deja huella en la bitácora y, si la responsiva vigente es de ese texto, también la liga. La pantalla debe llamar a bump().
 */
export async function vincularEquipoAPersona(equipoId, participanteId, registradoPor) {
  const equipo = listEquipos().find((e) => e.id === equipoId)
  if (!equipo) throw new Error('Equipo no encontrado.')
  const persona = getParticipante(participanteId)
  if (!persona) throw new Error('La persona no existe en el Directorio.')
  if (!persona.activo) throw new Error(`${persona.nombre} está dada de baja en el Directorio: reactívala o elige a otra persona.`)
  const textoAnterior = (equipo.usuarioAsignado ?? '').trim()
  await updateEquipo(equipoId, camposDeResponsable(persona, equipo.puesto), registradoPor)
  registrarBitacora({
    tabla: 'inv_equipos',
    registroId: equipoId,
    accion: 'vinculación',
    antes: { usuarioAsignado: textoAnterior, responsableId: null },
    despues: { usuarioAsignado: persona.nombre, responsableId: persona.id },
    detalle: `Se vinculó el responsable «${textoAnterior}» con ${persona.nombre} del Directorio`,
  })
  const vigente = getResponsivaActual(equipoId)
  if (vigente && !vigente.responsableId) {
    try {
      await actualizarResponsiva(vigente.id, { responsableId: persona.id, puesto: vigente.puesto || persona.puesto || undefined })
    } catch {
      /* la responsiva queda con el nombre en texto; el equipo ya quedó vinculado */
    }
  }
  return persona
}

/** Nombre y puesto a mostrar/imprimir de un responsable: la persona del Directorio si está ligada; si no, el texto guardado. */
export function responsableMostrado({ responsableId, nombre, puesto }) {
  const p = responsableId ? getParticipante(responsableId) : undefined
  return { nombre: p?.nombre ?? nombre ?? '', puesto: p?.puesto ?? puesto ?? '', ligado: Boolean(p) }
}
