import { track } from '../reactive'
import { supabase, isSupabaseConfigured } from '../supabase'
import { leerTodo } from '../supabaseTodo'
import { registrarBitacora } from '../bitacora'
import { user } from '../auth'
import { canResolverCobro } from '../access'
import { getEquipo, updateEquipo } from './sistemas'

/**
 * Cargo por pérdida/robo/no devolución de un equipo. Nada se borra; `valorCalculado` (depreciación) no se edita después de creado.
 * Fase 1 «solo inventario» (baja de personal): el cargo se liga a la persona del Directorio (`participanteId`) y lleva un estado de cobro.
 *
 * @typedef {'pendiente' | 'descontado_finiquito' | 'pagado' | 'condonado' | 'recuperado'} EstadoCobro
 *
 * @typedef {object} CargoPerdida
 * @property {string} id
 * @property {string} equipoId
 * @property {string} [participanteId] - Persona del Directorio a quien se carga (NULL en cargos anteriores a la baja de personal).
 * @property {string} [usuarioAfectado] - Nombre mostrado de la persona.
 * @property {number} valorCalculado
 * @property {number} valorCobrado
 * @property {string} [motivo]
 * @property {string} [autorizadoPor]
 * @property {number} fecha
 * @property {string} [notas]
 * @property {EstadoCobro} estadoCobro
 * @property {number} [fechaResolucion]
 * @property {string} [resueltoPor]
 * @property {string} [motivoResolucion]
 */

/** Estados de cobro (CHECK del servidor). `pendiente` = sin resolver. */
export const ESTADOS_COBRO = ['pendiente', 'descontado_finiquito', 'pagado', 'condonado', 'recuperado']

export const ESTADO_COBRO_LABEL = {
  pendiente: 'Pendiente',
  descontado_finiquito: 'Descontado en finiquito',
  pagado: 'Pagado',
  condonado: 'Condonado',
  recuperado: 'Equipo recuperado',
}

/** Estados que exigen un motivo escrito. */
export const ESTADOS_COBRO_CON_MOTIVO = ['condonado', 'recuperado']

/** Motivo que queda en el movimiento del equipo no devuelto al dar de baja a su responsable. */
export const MOTIVO_NO_DEVUELTO = 'No devuelto al causar baja el responsable'

export const MSG_SOLO_TALENTO_DIRECCION = 'Solo Talento o Dirección pueden cambiar el estado de cobro o el valor cobrado.'

const KEY = 'dga_inv_cargos_perdida'

function readLocal() {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? JSON.parse(raw) : []
  } catch {
    return []
  }
}
function writeLocal(items) {
  localStorage.setItem(KEY, JSON.stringify(items))
}

function fromRow(r) {
  return {
    id: r.id,
    equipoId: r.equipo_id,
    participanteId: r.participante_id ?? undefined,
    usuarioAfectado: r.usuario_afectado ?? undefined,
    valorCalculado: Number(r.valor_calculado),
    valorCobrado: Number(r.valor_cobrado),
    motivo: r.motivo ?? undefined,
    autorizadoPor: r.autorizado_por ?? undefined,
    fecha: new Date(r.fecha).getTime(),
    notas: r.notas ?? undefined,
    estadoCobro: ESTADOS_COBRO.includes(r.estado_cobro) ? r.estado_cobro : 'pendiente',
    fechaResolucion: r.fecha_resolucion ? new Date(r.fecha_resolucion).getTime() : undefined,
    resueltoPor: r.resuelto_por ?? undefined,
    motivoResolucion: r.motivo_resolucion ?? undefined,
  }
}

let cache = []
let ready = false

export async function loadCargosPerdidaCache() {
  if (!isSupabaseConfigured || !supabase) {
    // Los cargos guardados antes de la baja de personal no traen estado de cobro: quedan «pendiente», igual que el default del servidor.
    cache = readLocal().map((c) => ({ ...c, estadoCobro: ESTADOS_COBRO.includes(c.estadoCobro) ? c.estadoCobro : 'pendiente' }))
    ready = true
    return
  }
  const { data } = await leerTodo('inv_cargos_perdida', { orden: 'fecha', ascendente: false })
  cache = (data ?? []).map(fromRow)
  ready = true
}

export function isCargosPerdidaCacheReady() {
  return ready
}

export function listCargosPerdida() {
  track()
  return [...cache].sort((a, b) => b.fecha - a.fecha)
}

export function getCargoPerdida(id) {
  track()
  return cache.find((c) => c.id === id)
}

/** Cargos de una persona del Directorio. */
export function listCargosDePersona(participanteId) {
  return listCargosPerdida().filter((c) => c.participanteId === participanteId)
}

export async function registrarCargoPerdida(input) {
  const now = Date.now()
  const cargo = { id: `${now}-${Math.round(Math.random() * 1e6)}`, fecha: now, ...input, estadoCobro: 'pendiente' }
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.from('inv_cargos_perdida').insert({
      id: cargo.id,
      equipo_id: cargo.equipoId,
      participante_id: cargo.participanteId ?? null,
      usuario_afectado: cargo.usuarioAfectado ?? null,
      valor_calculado: cargo.valorCalculado,
      valor_cobrado: cargo.valorCobrado,
      motivo: cargo.motivo ?? null,
      autorizado_por: cargo.autorizadoPor ?? null,
      notas: cargo.notas ?? null,
    })
    if (error) throw error
  } else {
    writeLocal([...readLocal(), cargo])
  }
  cache = [cargo, ...cache]
  registrarBitacora({
    tabla: 'inv_cargos_perdida',
    registroId: cargo.id,
    accion: 'pérdida',
    despues: cargo,
    detalle: `Cargo por pérdida/daño: cobrado ${cargo.valorCobrado} de ${cargo.valorCalculado}${cargo.usuarioAfectado ? ` a ${cargo.usuarioAfectado}` : ''}`,
  })
  return cargo
}

/**
 * Baja de un equipo por pérdida, robo, daño irreparable o NO DEVOLUCIÓN (baja de personal): registra el cargo y pasa el equipo a `baja`. Con `opts.noDevuelto`
 * el movimiento del equipo lleva el motivo «No devuelto al causar baja el responsable». Lo usa BajaPerdidaModal.
 */
export async function registrarBajaConCargo(input, opts) {
  const cargo = await registrarCargoPerdida(input)
  await updateEquipo(input.equipoId, { estado: 'baja' }, input.autorizadoPor, opts?.noDevuelto ? { motivo: MOTIVO_NO_DEVUELTO } : undefined)
  return cargo
}

function quienActua(opts) {
  return opts?.usuario ?? user.value?.displayName ?? user.value?.username ?? 'Sistema'
}

/** Quien opera: el rol indicado en `opts.role` o el de la sesión. Solo Talento y Dirección cambian cobros (el servidor lo vuelve a validar). */
function exigirResolutor(opts) {
  const role = opts?.role ?? user.value?.role
  if (!canResolverCobro(role)) throw new Error(MSG_SOLO_TALENTO_DIRECCION)
}

async function guardarCargo(id, patch) {
  const prev = cache.find((c) => c.id === id)
  if (!prev) throw new Error('Cargo no encontrado.')
  const next = { ...prev, ...patch }
  if (isSupabaseConfigured && supabase) {
    const fila = {}
    if ('valorCobrado' in patch) fila.valor_cobrado = patch.valorCobrado
    if ('estadoCobro' in patch) fila.estado_cobro = patch.estadoCobro
    if ('fechaResolucion' in patch) fila.fecha_resolucion = patch.fechaResolucion ? new Date(patch.fechaResolucion).toISOString() : null
    if ('resueltoPor' in patch) fila.resuelto_por = patch.resueltoPor ?? null
    if ('motivoResolucion' in patch) fila.motivo_resolucion = patch.motivoResolucion ?? null
    const { error } = await supabase.from('inv_cargos_perdida').update(fila).eq('id', id)
    if (error) throw error
  } else {
    writeLocal(readLocal().map((c) => (c.id === id ? { ...c, ...patch } : c)))
  }
  cache = cache.map((c) => (c.id === id ? next : c))
  return { prev, next }
}

/**
 * Cambia el estado de cobro de un cargo (solo Talento y Dirección). `condonado` y `recuperado` exigen motivo. `recuperado` (el equipo apareció o se
 * devolvió después) regresa el equipo a inventario (`disponible`, sin responsable) con su movimiento: pide la ubicación (`opts.ubicacionId`, por omisión la que ya tenía).
 * El valor calculado nunca cambia; nada se borra.
 * @param {string} id
 * @param {EstadoCobro} estado
 * @param {{ motivo?: string, ubicacionId?: string, role?: string, usuario?: string }} [opts]
 */
export async function cambiarEstadoCobro(id, estado, opts = {}) {
  exigirResolutor(opts)
  if (!ESTADOS_COBRO.includes(estado)) throw new Error('Estado de cobro no válido.')
  const prev = cache.find((c) => c.id === id)
  if (!prev) throw new Error('Cargo no encontrado.')
  if (prev.estadoCobro === estado) throw new Error('El cargo ya está en ese estado.')
  const motivo = opts.motivo?.trim()
  if (ESTADOS_COBRO_CON_MOTIVO.includes(estado) && !motivo) {
    throw new Error(`Escribe el motivo para marcarlo como «${ESTADO_COBRO_LABEL[estado]}».`)
  }
  const quien = quienActua(opts)
  if (estado === 'recuperado') {
    const equipo = getEquipo(prev.equipoId)
    if (!equipo) throw new Error('No se encontró el equipo de este cargo.')
    const ubicacionId = opts.ubicacionId || equipo.ubicacionId
    if (!ubicacionId) throw new Error('Elige la ubicación donde queda el equipo recuperado.')
    await updateEquipo(
      prev.equipoId,
      { estado: 'disponible', ubicacionId, usuarioAsignado: '', puesto: '', fechaAsignacion: '', responsableId: '' },
      quien,
      { motivo: `Equipo recuperado: ${motivo}` },
    )
  }
  const patch = estado === 'pendiente'
    ? { estadoCobro: estado, fechaResolucion: undefined, resueltoPor: undefined, motivoResolucion: motivo || undefined }
    : { estadoCobro: estado, fechaResolucion: Date.now(), resueltoPor: quien, motivoResolucion: motivo || undefined }
  // En la base, "quitar" un campo es mandar null: se envían los cuatro campos de resolución aunque queden vacíos.
  const { next } = await guardarCargo(id, { ...patch })
  registrarBitacora({
    tabla: 'inv_cargos_perdida',
    registroId: id,
    accion: 'cambio',
    antes: { estadoCobro: prev.estadoCobro },
    despues: { estadoCobro: estado, motivoResolucion: motivo },
    detalle: `Cobro de ${prev.usuarioAfectado || 'la persona'}: ${ESTADO_COBRO_LABEL[prev.estadoCobro]} → ${ESTADO_COBRO_LABEL[estado]}${motivo ? ` (${motivo})` : ''}`,
  })
  return next
}

/** Ajusta el valor cobrado (solo Talento y Dirección; motivo obligatorio; queda en bitácora). El valor calculado no se toca. */
export async function ajustarValorCobrado(id, valor, opts = {}) {
  exigirResolutor(opts)
  const v = Number(valor)
  if (!Number.isFinite(v) || v < 0) throw new Error('El valor cobrado debe ser un monto de 0 o más.')
  const prev = cache.find((c) => c.id === id)
  if (!prev) throw new Error('Cargo no encontrado.')
  const motivo = opts.motivo?.trim()
  if (!motivo) throw new Error('Escribe el motivo del ajuste del valor cobrado.')
  if (v === prev.valorCobrado) throw new Error('El valor cobrado ya es ese.')
  const { next } = await guardarCargo(id, { valorCobrado: v })
  registrarBitacora({
    tabla: 'inv_cargos_perdida',
    registroId: id,
    accion: 'cambio',
    antes: { valorCobrado: prev.valorCobrado },
    despues: { valorCobrado: v, motivo },
    detalle: `Valor cobrado de ${prev.usuarioAfectado || 'la persona'}: ${prev.valorCobrado} → ${v} (${motivo})`,
  })
  return next
}
