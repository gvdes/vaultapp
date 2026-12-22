import { track } from '../reactive'
import { supabase, isSupabaseConfigured } from '../supabase'
import { UBICACIONES_SEED, FAMILIAS_SEED } from './seedData'
import { cadenaDe, descendientes, estaEnNodo, indexarUbicaciones, rutaTexto, SEPARADOR_RUTA } from './ubicaciones'

/** Ubicación donde Adquisiciones deja el stock recién cargado, antes de que Soporte lo asigne a una sucursal/área. */
export const UBICACION_STOCK_MAESTRO = 'of-adquisiciones'

/**
 * Umbral (MXN) desde el cual un bien se controla por pieza individual con número de serie, proveedor y factura/OC.
 * Por debajo se lleva por cantidad (en Mantenimiento: Material/Consumible).
 */
export const UMBRAL_CONTROL_INDIVIDUAL = 1000

/**
 * Tipos de ubicación: sitios (SOLO raíces: sucursal, cedis, oficina) e hijos (piso, area, bodega, sala, anaquel, otro). Ver lib/inventario/ubicaciones.js.
 * @typedef {'sucursal' | 'cedis' | 'oficina' | 'piso' | 'area' | 'bodega' | 'sala' | 'anaquel' | 'otro'} UbicacionTipo
 */
/**
 * Nodo del árbol de ubicaciones (inv_ubicaciones). Las 29 ubicaciones originales son raíces (`padreId` vacío).
 * @typedef {object} Ubicacion
 * @property {string} id
 * @property {string} nombre
 * @property {UbicacionTipo} tipo
 * @property {boolean} activo
 * @property {string} [padreId] - Ubicación en la que está (padre_id). Vacío = raíz/sitio.
 * @property {string} [codigo] - Código corto opcional (codigo).
 * @property {string} [notas]
 * @property {number} [orden] - Orden entre hermanos (orden).
 * @property {string} [motivoBaja] - Motivo con el que se dio de baja (motivo_baja).
 * @property {number} [lat] - Coordenadas aproximadas (mapa de sucursales). Solo raíces; las oficinas no tienen.
 * @property {number} [lng]
 */

/** @typedef {'sistemas' | 'mantenimiento'} FamiliaTipo */
/** @typedef {'serializado' | 'cantidad'} ModoInventario */
/**
 * @typedef {object} Familia
 * @property {string} id
 * @property {FamiliaTipo} tipo
 * @property {string} nombre
 * @property {string} icono
 * @property {number} orden
 * @property {ModoInventario} modoInventario - 'serializado': cada pieza es un registro individual con número de serie (como Sistemas). 'cantidad': se lleva por existencia agregada (como Refacción/Material/Consumible).
 * @property {number} depreciacionInicialPct - % que pierde el equipo el día que deja de ser nuevo (0-1). Solo aplica a familias serializadas.
 * @property {number} vidaUtilMeses - Meses hasta llegar al valor residual mínimo.
 * @property {number} valorResidualPct - Piso de valor aunque ya esté totalmente depreciado (0-1).
 */

let ubicacionesCache = []
let familiasCache = []
let ready = false
/** Índice por id de `ubicacionesCache` (se reconstruye cada vez que cambia la caché). */
let indiceCache = new Map()

function fijarUbicaciones(lista) {
  ubicacionesCache = lista
  indiceCache = indexarUbicaciones(lista)
}

const UBICACIONES_KEY = 'dga_inv_ubicaciones'

const COORDS_KEY = 'dga_inv_ubic_coords'
/** @typedef {Record<string, { lat: number; lng: number }>} CoordsOverride */

function readCoordsOverride() {
  try {
    const raw = localStorage.getItem(COORDS_KEY)
    return raw ? JSON.parse(raw) : {}
  } catch {
    return {}
  }
}
function writeCoordsOverride(map) {
  try {
    localStorage.setItem(COORDS_KEY, JSON.stringify(map))
  } catch {
    /* almacenamiento no disponible: el ajuste solo vive en esta sesión */
  }
}

/** Copia las ubicaciones (sin mutar el seed) y re-aplica las coordenadas ajustadas manualmente (solo raíces). */
function conOverrides(list) {
  const ov = readCoordsOverride()
  return list.map((u) => {
    const o = ov[u.id]
    return o && !u.padreId ? { ...u, lat: o.lat, lng: o.lng } : { ...u }
  })
}

/** Modo local: el seed (raíces) más lo que se dio de alta/editó en este navegador (clave `dga_inv_ubicaciones`). */
function ubicacionesLocales() {
  let guardadas = []
  try {
    const raw = localStorage.getItem(UBICACIONES_KEY)
    guardadas = raw ? JSON.parse(raw) : []
  } catch {
    guardadas = []
  }
  const porId = new Map(guardadas.map((u) => [u.id, u]))
  const base = UBICACIONES_SEED.map((u) => porId.get(u.id) ?? u)
  const semillas = new Set(UBICACIONES_SEED.map((u) => u.id))
  return conOverrides([...base, ...guardadas.filter((u) => !semillas.has(u.id))])
}

function escribirUbicacionesLocales() {
  try {
    localStorage.setItem(UBICACIONES_KEY, JSON.stringify(ubicacionesCache))
  } catch {
    /* almacenamiento no disponible: los cambios solo viven en esta sesión */
  }
}

function deFila(r) {
  return {
    id: r.id,
    nombre: r.nombre,
    tipo: r.tipo,
    activo: r.activo === true || r.activo === 1 || r.activo === '1' || r.activo === 'true',
    padreId: r.padre_id ?? undefined,
    codigo: r.codigo ?? undefined,
    notas: r.notas ?? undefined,
    orden: r.orden != null ? Number(r.orden) : 0,
    motivoBaja: r.motivo_baja ?? undefined,
    lat: numOrUndef(r.lat),
    lng: numOrUndef(r.lng),
  }
}

function aFila(u) {
  return {
    nombre: u.nombre,
    tipo: u.tipo,
    activo: u.activo,
    padre_id: u.padreId || null,
    codigo: u.codigo || null,
    notas: u.notas || null,
    orden: u.orden ?? 0,
    motivo_baja: u.motivoBaja || null,
    lat: u.padreId ? null : (u.lat ?? null),
    lng: u.padreId ? null : (u.lng ?? null),
  }
}

function numOrUndef(v) {
  if (v === null || v === undefined || v === '') return undefined
  const n = Number(v)
  return Number.isFinite(n) ? n : undefined
}

export async function loadComunesCache() {
  if (!isSupabaseConfigured || !supabase) {
    fijarUbicaciones(ubicacionesLocales())
    familiasCache = FAMILIAS_SEED
    ready = true
    return
  }

  const [ubiRes, famRes] = await Promise.all([
    supabase.from('inv_ubicaciones').select('*').order('nombre'),
    supabase.from('inv_familias').select('*').order('orden'),
  ])

  fijarUbicaciones(conOverrides(ubiRes.data && ubiRes.data.length > 0 ? ubiRes.data.map(deFila) : UBICACIONES_SEED))

  familiasCache =
    famRes.data && famRes.data.length > 0
      ? famRes.data.map((r) => ({
          id: r.id,
          tipo: r.tipo,
          nombre: r.nombre,
          icono: r.icono,
          orden: r.orden,
          modoInventario: r.modo_inventario ?? 'cantidad',
          depreciacionInicialPct: Number(r.depreciacion_inicial_pct ?? 0.15),
          vidaUtilMeses: Number(r.vida_util_meses ?? 48),
          valorResidualPct: Number(r.valor_residual_pct ?? 0.1),
        }))
      : FAMILIAS_SEED

  ready = true
}

export function isComunesCacheReady() {
  return ready
}

/** Todas las ubicaciones ACTIVAS (raíces y todos los niveles), en lista plana. Para sitios solos, `listSitios()`; para selectores con ruta, `opcionesUbicacion()`. */
export function listUbicaciones() {
  track()
  return ubicacionesCache.filter((u) => u.activo)
}

/** Todas las ubicaciones, también las inactivas (página de administración y rutas de registros históricos). */
export function listUbicacionesTodas() {
  track()
  return ubicacionesCache
}

/** Sitios: ubicaciones raíz activas (sucursales, CEDIS y oficinas), en el orden de siempre (las 29 originales). */
export function listSitios() {
  track()
  return ubicacionesCache.filter((u) => u.activo && !u.padreId)
}

export function getUbicacion(id) {
  track()
  return indiceCache.get(id)
}

/** Ruta completa («Sucursal › Piso 2 › Bodega»); si el id no existe devuelve `alternativa` (por defecto el propio id). */
export function rutaUbicacion(id, alternativa) {
  track()
  if (!id) return alternativa ?? ''
  const r = rutaTexto(ubicacionesCache, id, indiceCache)
  return r || (alternativa ?? id)
}

/** Ruta completa para mostrar; sin ubicación devuelve `vacio`. */
export function nombreUbicacion(id, vacio = '—') {
  if (!id) return vacio
  return rutaUbicacion(id, id)
}

/** El nodo y todos sus descendientes (ids): filtrar por un nodo incluye a sus descendientes. Un id desconocido se devuelve solo. */
export function idsConDescendientesDe(id, opts) {
  track()
  return new Set([id, ...descendientes(ubicacionesCache, id, opts).map((u) => u.id)])
}

/** ¿La ubicación `ubicacionId` es el nodo `nodoId` o está dentro de él? (filtros, alcance de auditorías, fichas). */
export function enUbicacion(ubicacionId, nodoId) {
  track()
  return estaEnNodo(ubicacionesCache, ubicacionId, nodoId, indiceCache)
}

/** Raíz (sitio) de una ubicación; ella misma si ya es raíz; undefined si no existe. */
export function sitioDe(id) {
  track()
  const c = cadenaDe(ubicacionesCache, id, indiceCache)
  return c.length > 0 ? c[0] : undefined
}

/**
 * Lista plana en orden de árbol con ruta, para selectores: [{ id, nombre, ruta, nivel, tipo, activo, codigo }].
 * `excluir` quita esos ids Y sus descendientes (p. ej. al mover un nodo).
 */
export function opcionesUbicacion({ incluirInactivos = false, soloSitios = false, excluir = [] } = {}) {
  track()
  const fuera = new Set()
  for (const id of excluir) idsConDescendientesDe(id).forEach((x) => fuera.add(x))
  const out = []
  const rec = (u, nivel, prefijo) => {
    if (fuera.has(u.id)) return
    const ruta = prefijo ? `${prefijo}${SEPARADOR_RUTA}${u.nombre}` : u.nombre
    out.push({ id: u.id, nombre: u.nombre, ruta, nivel, tipo: u.tipo, activo: u.activo, codigo: u.codigo })
    if (soloSitios) return
    for (const h of ubicacionesCache.filter((x) => x.padreId === u.id && (incluirInactivos || x.activo)).sort(ordenHermanos)) rec(h, nivel + 1, ruta)
  }
  const sitios = ubicacionesCache.filter((u) => !u.padreId && (incluirInactivos || u.activo)).sort(ordenHermanos)
  for (const r of sitios) rec(r, 1, '')
  return out
}

function ordenHermanos(a, b) {
  return (a.orden ?? 0) - (b.orden ?? 0) || a.nombre.localeCompare(b.nombre, 'es')
}

/**
 * Persiste un nodo nuevo o modificado (caché + localStorage en modo local; con servidor, inv_ubicaciones). Lo usa lib/inventario/gestionUbicaciones.js;
 * la pantalla que lo invoque debe llamar a bump(). Con servidor, sus reglas (UbicacionesGuard) también aplican y su mensaje llega como error.
 */
export async function guardarUbicacion(nodo, esNuevo) {
  if (isSupabaseConfigured && supabase) {
    const { error } = esNuevo
      ? await supabase.from('inv_ubicaciones').insert({ id: nodo.id, ...aFila(nodo) })
      : await supabase.from('inv_ubicaciones').update(aFila(nodo)).eq('id', nodo.id)
    if (error) throw error
  }
  // Lo capturado en el formulario manda sobre un ajuste anterior del pin guardado en este navegador.
  const ov = readCoordsOverride()
  if (ov[nodo.id]) {
    delete ov[nodo.id]
    writeCoordsOverride(ov)
  }
  fijarUbicaciones(esNuevo ? [...ubicacionesCache, nodo] : ubicacionesCache.map((u) => (u.id === nodo.id ? nodo : u)))
  if (!isSupabaseConfigured || !supabase) escribirUbicacionesLocales()
}

export function listFamilias(tipo) {
  track()
  return familiasCache.filter((f) => f.tipo === tipo).sort((a, b) => a.orden - b.orden)
}

export function getFamilia(id) {
  track()
  return familiasCache.find((f) => f.id === id)
}

/**
 * Fija las coordenadas de una ubicación (ajuste de pines del mapa). Siempre se guarda un override en
 * localStorage (funciona en modo local/demo) y, con Supabase configurado, también en inv_ubicaciones.
 * La pantalla que lo invoque debe llamar a bump().
 */
export async function setUbicacionCoords(id, lat, lng) {
  const ov = readCoordsOverride()
  ov[id] = { lat, lng }
  writeCoordsOverride(ov)
  fijarUbicaciones(ubicacionesCache.map((u) => (u.id === id ? { ...u, lat, lng } : u)))
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.from('inv_ubicaciones').update({ lat, lng }).eq('id', id)
    if (error) throw error
  }
}
