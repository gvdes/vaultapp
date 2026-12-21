/**
 * Árbol de ubicaciones (inv_ubicaciones): lógica PURA (sin cachés ni red) para que se pueda probar en Node y se reutilice en el
 * modo local y en el modo API. Todas las funciones reciben la lista plana de ubicaciones; las reglas de validación son IDÉNTICAS a las
 * del servidor (guard `UbicacionesGuard`, mensajes en español):
 *  - raíz => tipo sucursal | cedis | oficina (sitios); hijo => piso | area | bodega | sala | anaquel | otro;
 *  - profundidad máxima 6 niveles (la raíz es el nivel 1);
 *  - sin ciclos al mover (un nodo no puede quedar dentro de sí mismo ni de sus descendientes);
 *  - nombre único entre hermanos (sin distinguir mayúsculas, acentos ni espacios repetidos);
 *  - un nodo activo no puede estar bajo un padre inactivo;
 *  - baja con motivo y sin equipos (estado distinto de baja), material con existencia ni auditorías en curso en el nodo o sus
 *    descendientes activos; un nodo con hijos activos no se da de baja; reactivar exige padre activo;
 *  - lat/lng solo en raíces.
 * Nada se borra: solo baja con motivo.
 */

/** @typedef {'sucursal' | 'cedis' | 'oficina'} UbicacionSitioTipo */
/** @typedef {'piso' | 'area' | 'bodega' | 'sala' | 'anaquel' | 'otro'} UbicacionHijoTipo */
/** @typedef {UbicacionSitioTipo | UbicacionHijoTipo} UbicacionTipo */

/**
 * @typedef {object} Ubicacion
 * @property {string} id
 * @property {string} nombre
 * @property {UbicacionTipo} tipo
 * @property {boolean} activo
 * @property {string | null} [padreId] - null/undefined = raíz (sitio).
 * @property {string} [codigo] - Código corto opcional (hasta 40 caracteres).
 * @property {string} [notas]
 * @property {number} [orden] - Orden entre hermanos (menor primero).
 * @property {string} [motivoBaja]
 * @property {number} [lat] - Solo raíces (mapa de sucursales).
 * @property {number} [lng]
 */

/**
 * @typedef {object} NodoUbicacion
 * @property {Ubicacion} ubicacion
 * @property {number} nivel - 1 = raíz.
 * @property {NodoUbicacion[]} hijos
 */

/**
 * Lo que ocupa un nodo (para validar su baja).
 * @typedef {object} OcupacionUbicacion
 * @property {number} equipos - Equipos con estado distinto de baja.
 * @property {number} materiales - Materiales con existencia > 0.
 * @property {number} auditorias - Auditorías en curso.
 */

export const TIPOS_SITIO = ['sucursal', 'cedis', 'oficina']
export const TIPOS_HIJO = ['piso', 'area', 'bodega', 'sala', 'anaquel', 'otro']
export const TIPOS_UBICACION = [...TIPOS_SITIO, ...TIPOS_HIJO]
export const PROFUNDIDAD_MAX_UBICACIONES = 6
export const SEPARADOR_RUTA = ' › '
export const LARGO_NOMBRE_UBICACION = 120
export const LARGO_CODIGO_UBICACION = 40
export const LARGO_MOTIVO_BAJA_UBICACION = 500

export const TIPO_UBICACION_LABEL = {
  sucursal: 'Sucursal',
  cedis: 'CEDIS',
  oficina: 'Oficina',
  piso: 'Piso',
  area: 'Área',
  bodega: 'Bodega',
  sala: 'Sala',
  anaquel: 'Anaquel',
  otro: 'Otro',
}

export const esTipoSitio = (tipo) => TIPOS_SITIO.includes(tipo)
export const esTipoHijo = (tipo) => TIPOS_HIJO.includes(tipo)

/** Minúsculas, sin acentos y sin espacios repetidos: la forma en que se comparan nombres y se busca. */
export function normalizarTexto(s) {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/** ¿El texto (ya normalizado) contiene TODAS las palabras de la búsqueda? («texcoco piso» encuentra «Cedis Texcoco › Piso 1»). */
export function contieneTodas(textoNormalizado, busqueda) {
  const palabras = normalizarTexto(busqueda).split(' ').filter(Boolean)
  return palabras.length === 0 || palabras.every((w) => textoNormalizado.includes(w))
}

const sinPadre = (u) => u.padreId === undefined || u.padreId === null || u.padreId === ''
export const esRaiz = (u) => sinPadre(u)

/** @returns {Map<string, Ubicacion>} */
export function indexarUbicaciones(lista) {
  const m = new Map()
  for (const u of lista) m.set(u.id, u)
  return m
}

/** Orden entre hermanos: `orden` y, a igualdad, nombre. */
export function compararHermanos(a, b) {
  return (a.orden ?? 0) - (b.orden ?? 0) || a.nombre.localeCompare(b.nombre, 'es')
}

/** Hijos directos de un nodo (`null` = raíces), ordenados. */
export function hijosDe(lista, padreId, { soloActivos = false } = {}) {
  const pid = padreId ?? null
  return lista
    .filter((u) => (sinPadre(u) ? pid === null : u.padreId === pid) && (!soloActivos || u.activo))
    .sort(compararHermanos)
}

/** Raíces (sitios) ordenadas. */
export function raices(lista, opts) {
  return hijosDe(lista, null, opts)
}

/** Cadena de nodos desde la raíz hasta `id` (incluido). Se corta si hay un ciclo o un padre inexistente (datos corruptos). */
export function cadenaDe(lista, id, indice = indexarUbicaciones(lista)) {
  const out = []
  const vistos = new Set()
  let cur = indice.get(id)
  while (cur && !vistos.has(cur.id)) {
    vistos.add(cur.id)
    out.unshift(cur)
    cur = sinPadre(cur) ? undefined : indice.get(cur.padreId)
  }
  return out
}

/** Ruta completa legible: «Sucursal › Piso 2 › Bodega». Vacía si el id no existe. */
export function rutaTexto(lista, id, indice) {
  return cadenaDe(lista, id, indice)
    .map((u) => u.nombre)
    .join(SEPARADOR_RUTA)
}

/** Nivel de un nodo (la raíz es el 1). 0 si no existe. */
export function nivelDe(lista, id, indice) {
  return cadenaDe(lista, id, indice).length
}

/** Altura del subárbol de un nodo (1 si no tiene hijos). */
export function alturaSubarbol(lista, id) {
  const porPadre = new Map()
  for (const u of lista) {
    if (sinPadre(u)) continue
    const arr = porPadre.get(u.padreId)
    if (arr) arr.push(u.id)
    else porPadre.set(u.padreId, [u.id])
  }
  const visitados = new Set()
  const alto = (nid) => {
    if (visitados.has(nid)) return 0
    visitados.add(nid)
    let max = 0
    for (const h of porPadre.get(nid) ?? []) max = Math.max(max, alto(h))
    return 1 + max
  }
  return alto(id)
}

/** Descendientes de un nodo (sin incluirlo), en orden de árbol. */
export function descendientes(lista, id, { soloActivos = false } = {}) {
  const out = []
  const vistos = new Set([id])
  const visitar = (pid) => {
    for (const h of hijosDe(lista, pid)) {
      if (vistos.has(h.id)) continue
      vistos.add(h.id)
      if (soloActivos && !h.activo) continue
      out.push(h)
      visitar(h.id)
    }
  }
  visitar(id)
  return out
}

/** El nodo y todos sus descendientes (ids). Un id que no está en la lista se devuelve solo (ubicaciones antiguas/desconocidas). */
export function idsConDescendientes(lista, id, opts) {
  return new Set([id, ...descendientes(lista, id, opts).map((u) => u.id)])
}

/** ¿`id` es el nodo `ancestroId` o está dentro de él? */
export function estaEnNodo(lista, id, ancestroId, indice = indexarUbicaciones(lista)) {
  if (!id || !ancestroId) return false
  if (id === ancestroId) return true
  return cadenaDe(lista, id, indice).some((u) => u.id === ancestroId)
}

/** Raíz (sitio) a la que pertenece un nodo; el propio id si ya es raíz o no está en la lista. */
export function raizDe(lista, id, indice) {
  const c = cadenaDe(lista, id, indice)
  return c.length > 0 ? c[0].id : id
}

/**
 * Árbol anidado. Con `incluirInactivos=false` se omiten las ubicaciones inactivas (y lo que cuelga de ellas).
 * @returns {NodoUbicacion[]}
 */
export function construirArbol(lista, { incluirInactivos = false } = {}) {
  const vistos = new Set()
  const armar = (u, nivel) => {
    vistos.add(u.id)
    const hijos = hijosDe(lista, u.id, { soloActivos: !incluirInactivos })
      .filter((h) => !vistos.has(h.id))
      .map((h) => armar(h, nivel + 1))
    return { ubicacion: u, nivel, hijos }
  }
  return raices(lista, { soloActivos: !incluirInactivos }).map((r) => armar(r, 1))
}

/** Aplana el árbol en orden de presentación (`filtro(nodo)` opcional para podar ramas). */
export function aplanarArbol(arbol, expandidos, filtro) {
  const filas = []
  const rec = (n) => {
    if (filtro && !filtro(n)) return
    filas.push(n)
    if (!expandidos || expandidos.has(n.ubicacion.id)) n.hijos.forEach(rec)
  }
  arbol.forEach(rec)
  return filas
}

/**
 * Búsqueda: ids de los nodos cuyo nombre, código o ruta contienen el texto (sin acentos/mayúsculas) más sus ascendientes (para poder mostrarlos).
 * @returns {{ coinciden: Set<string>, visibles: Set<string> }}
 */
export function buscarEnArbol(lista, texto, { incluirInactivos = false } = {}) {
  const q = normalizarTexto(texto)
  const indice = indexarUbicaciones(lista)
  const coinciden = new Set()
  const visibles = new Set()
  if (!q) return { coinciden, visibles }
  for (const u of lista) {
    if (!incluirInactivos && !u.activo) continue
    const ruta = rutaTexto(lista, u.id, indice)
    if (contieneTodas(normalizarTexto(`${ruta} ${u.codigo ?? ''}`), q)) {
      coinciden.add(u.id)
      for (const a of cadenaDe(lista, u.id, indice)) visibles.add(a.id)
    }
  }
  return { coinciden, visibles }
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Validadores (mismas reglas que el servidor)
// ---------------------------------------------------------------------------------------------------------------------------------

/** Nombres de hermanos que chocan con `nombre` (sin distinguir mayúsculas/acentos/espacios). */
export function hermanoConMismoNombre(lista, nombre, padreId, excluirId) {
  const n = normalizarTexto(nombre)
  return hijosDe(lista, padreId ?? null).find((h) => h.id !== excluirId && normalizarTexto(h.nombre) === n)
}

/**
 * Valida un nodo tal como quedaría (alta, edición o mover). `nodo` trae el estado FINAL; `id` solo se indica al editar/mover.
 * @param {Ubicacion[]} lista
 * @param {Partial<Ubicacion>} nodo
 * @param {string} [id] - Id del nodo existente que se está editando o moviendo.
 * @returns {string[]} mensajes de error (vacío = válido)
 */
export function validarNodo(lista, nodo, id) {
  const errores = []
  const indice = indexarUbicaciones(lista)
  const nombre = String(nodo.nombre ?? '').trim()
  if (!nombre) errores.push('El nombre de la ubicación es obligatorio.')
  else if (nombre.length > LARGO_NOMBRE_UBICACION) errores.push(`El nombre no puede pasar de ${LARGO_NOMBRE_UBICACION} caracteres.`)
  if ((nodo.codigo ?? '').length > LARGO_CODIGO_UBICACION) errores.push(`El código no puede pasar de ${LARGO_CODIGO_UBICACION} caracteres.`)

  const padreId = nodo.padreId || null
  const esRaizNodo = padreId === null
  if (!TIPOS_UBICACION.includes(nodo.tipo)) errores.push('Elige un tipo de ubicación válido.')
  else if (esRaizNodo && !esTipoSitio(nodo.tipo)) errores.push('Una ubicación raíz debe ser de tipo sucursal, CEDIS u oficina.')
  else if (!esRaizNodo && !esTipoHijo(nodo.tipo)) errores.push('Una ubicación dentro de otra debe ser de tipo piso, área, bodega, sala, anaquel u otro.')

  if (!esRaizNodo) {
    const padre = indice.get(padreId)
    if (!padre) errores.push('La ubicación padre no existe.')
    else {
      if (id && (padreId === id || estaEnNodo(lista, padreId, id, indice))) errores.push('Una ubicación no puede quedar dentro de sí misma ni de sus descendientes.')
      if (nodo.activo !== false && !padre.activo) errores.push(`No puede haber una ubicación activa dentro de «${padre.nombre}», que está inactiva.`)
      const nivelPadre = nivelDe(lista, padreId, indice)
      const altura = id ? alturaSubarbol(lista, id) : 1
      if (nivelPadre + altura > PROFUNDIDAD_MAX_UBICACIONES) errores.push(`La estructura no puede pasar de ${PROFUNDIDAD_MAX_UBICACIONES} niveles de profundidad.`)
    }
    if (typeof nodo.lat === 'number' || typeof nodo.lng === 'number') errores.push('Solo las ubicaciones raíz (sitios) llevan coordenadas.')
  }

  if (nombre) {
    const dup = hermanoConMismoNombre(lista, nombre, padreId, id)
    if (dup) errores.push(`Ya existe «${dup.nombre}» en este mismo nivel${dup.activo ? '' : ' (inactiva; mejor reactívala)'}. El nombre debe ser único entre hermanos.`)
  }
  return errores
}

/** Mover un nodo a otro padre (o a la raíz con `nuevoPadreId = null`); el tipo debe ser compatible con el nuevo nivel. */
export function validarMover(lista, id, nuevoPadreId, nuevoTipo) {
  const actual = lista.find((u) => u.id === id)
  if (!actual) return ['La ubicación no existe.']
  const final = { ...actual, padreId: nuevoPadreId || null, tipo: nuevoTipo ?? actual.tipo }
  if ((nuevoPadreId || null) !== null) {
    delete final.lat
    delete final.lng
  }
  return validarNodo(lista, final, id)
}

/** Baja con motivo; sin hijos activos; sin equipos/material/auditorías en el nodo ni en sus descendientes activos. */
export function validarBaja(lista, id, motivo, ocupacion = { equipos: 0, materiales: 0, auditorias: 0 }) {
  const u = lista.find((x) => x.id === id)
  if (!u) return ['La ubicación no existe.']
  const errores = []
  const m = String(motivo ?? '').trim()
  if (!m) errores.push('Indica el motivo de la baja de la ubicación.')
  else if (m.length > LARGO_MOTIVO_BAJA_UBICACION) errores.push(`El motivo no puede pasar de ${LARGO_MOTIVO_BAJA_UBICACION} caracteres.`)
  const hijos = hijosDe(lista, id, { soloActivos: true })
  if (hijos.length > 0) errores.push(`No se puede dar de baja «${u.nombre}»: tiene ${hijos.length} ubicación(es) hija(s) activa(s). Muévelas o dalas de baja primero.`)
  const partes = []
  if (ocupacion.equipos > 0) partes.push(`${ocupacion.equipos} equipo(s)`)
  if (ocupacion.materiales > 0) partes.push(`${ocupacion.materiales} material(es) con existencia`)
  if (ocupacion.auditorias > 0) partes.push(`${ocupacion.auditorias} auditoría(s) en curso`)
  if (partes.length > 0) errores.push(`No se puede dar de baja «${u.nombre}»: tiene ${partes.join(', ')} en esta ubicación o sus descendientes. Muévelos o regístralos primero.`)
  return errores
}

/** Reactivar solo si el padre está activo (y el nombre no choca con un hermano activo). */
export function validarReactivacion(lista, id) {
  const u = lista.find((x) => x.id === id)
  if (!u) return ['La ubicación no existe.']
  const errores = []
  if (!sinPadre(u)) {
    const padre = lista.find((x) => x.id === u.padreId)
    if (!padre) errores.push('La ubicación padre no existe.')
    else if (!padre.activo) errores.push(`No se puede reactivar «${u.nombre}» mientras «${padre.nombre}» esté inactiva. Reactívala primero.`)
  }
  return errores
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Conteos con subtotales
// ---------------------------------------------------------------------------------------------------------------------------------

/**
 * @typedef {object} ConteoUbicacion
 * @property {number} equipos - Directos (en este nodo).
 * @property {number} materiales - Directos.
 * @property {number} equiposTotal - Con los de todos sus descendientes.
 * @property {number} materialesTotal
 */

/**
 * Acumula los conteos directos de cada nodo hacia sus ascendientes.
 * @param {Ubicacion[]} lista
 * @param {Map<string, {equipos?: number, materiales?: number}>} directos
 * @returns {Map<string, ConteoUbicacion>}
 */
export function acumularConteos(lista, directos) {
  const indice = indexarUbicaciones(lista)
  const out = new Map()
  const get = (id) => {
    let c = out.get(id)
    if (!c) {
      c = { equipos: 0, materiales: 0, equiposTotal: 0, materialesTotal: 0 }
      out.set(id, c)
    }
    return c
  }
  for (const [id, d] of directos) {
    const eq = d.equipos ?? 0
    const ma = d.materiales ?? 0
    if (eq === 0 && ma === 0) continue
    get(id).equipos += eq
    get(id).materiales += ma
    const cadena = cadenaDe(lista, id, indice)
    if (cadena.length === 0) {
      // Ubicación desconocida: cuenta para sí misma.
      get(id).equiposTotal += eq
      get(id).materialesTotal += ma
      continue
    }
    for (const a of cadena) {
      get(a.id).equiposTotal += eq
      get(a.id).materialesTotal += ma
    }
  }
  return out
}
