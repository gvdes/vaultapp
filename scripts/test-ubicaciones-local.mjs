// Pruebas del árbol de ubicaciones y del responsable ligado al Directorio (SPEC §2 y §3 de la Fase 1 «solo inventario»), sin servidor: se compila src/lib con esbuild
// (viene con Vite) y se carga en Node con un localStorage falso. Cubre las reglas del árbol (idénticas a las del servidor), rutas, descendientes, subtotales, filtros por
// nodo, selector de responsable, vinculación de legado, datos de demostración y la lectura/escritura contra una API falsa.   Uso:  npm run test:ubicaciones
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'esbuild'

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'inventario-test-'))
const ENTRADA = [
  "export * as comunes from 'src/lib/inventario/comunes'",
  "export * as ub from 'src/lib/inventario/ubicaciones'",
  "export * as gest from 'src/lib/inventario/gestionUbicaciones'",
  "export * as resp from 'src/lib/inventario/responsables'",
  "export * as sis from 'src/lib/inventario/sistemas'",
  "export * as mant from 'src/lib/inventario/mantenimiento'",
  "export * as ana from 'src/lib/inventario/analisisUbicaciones'",
  "export * as ficha from 'src/lib/inventario/fichaSucursal'",
  "export * as pub from 'src/lib/inventario/publico'",
  "export * as aud from 'src/lib/inventario/auditorias'",
  "export * as responsivas from 'src/lib/inventario/responsivas'",
  "export * as alertas from 'src/lib/inventario/alertasControl'",
  "export * as access from 'src/lib/access'",
  "export * as sync from 'src/lib/dataSync'",
  "export * as compras from 'src/lib/compras/index'",
  "export { listBitacora } from 'src/lib/bitacora'",
  "export { cargarDatosDeEjemplo } from 'src/lib/demoSeed'",
  '',
].join('\n')
/** Compila la lógica de inventario; con `apiUrl` el cliente de datos es la API, sin él es el modo demo local. */
async function compilar(nombre, apiUrl) {
  const salida = path.join(tmp, nombre)
  await build({
    stdin: { contents: ENTRADA, resolveDir: raiz, sourcefile: 'entrada-inventario.js', loader: 'js' },
    bundle: true,
    format: 'esm',
    platform: 'node',
    outfile: salida,
    logLevel: 'error',
    alias: { src: path.join(raiz, 'src'), components: path.join(raiz, 'src/components'), app: raiz },
    define: {
      'import.meta.env.VITE_API_URL': JSON.stringify(apiUrl ?? ''),
      'import.meta.env.DEV': 'true',
      'import.meta.env.VITE_ALLOW_DEMO': '"true"',
      'import.meta.env.BASE_URL': '"/"',
      'import.meta.env.VITE_SUPABASE_URL': 'undefined',
      'import.meta.env.VITE_SUPABASE_ANON_KEY': 'undefined',
      'process.env.SERVER': 'undefined',
    },
  })
  return import(pathToFileURL(salida).href)
}
const memoria = new Map()
// localStorage falso ENUMERABLE (el demo limpia sus llaves con Object.keys(localStorage), igual que el navegador).
const apiLS = { getItem: (k) => (memoria.has(k) ? memoria.get(k) : null), setItem: (k, v) => void memoria.set(k, String(v)), removeItem: (k) => void memoria.delete(k), clear: () => memoria.clear() }
globalThis.localStorage = new Proxy(apiLS, {
  ownKeys: () => [...memoria.keys()],
  getOwnPropertyDescriptor: (t, k) => (memoria.has(k) ? { enumerable: true, configurable: true, value: memoria.get(k), writable: true } : undefined),
  get: (t, k) => (k in t ? t[k] : memoria.get(k)),
})
const M = await compilar('inventario-local.mjs')
const { comunes, ub, gest, resp, sis, mant, ana, ficha, pub, aud, responsivas, alertas, access, sync, compras } = M

let total = 0
let fallos = 0
function ok(cond, nombre, extra) {
  total++
  if (!cond) {
    fallos++
    console.log(`  FALLA: ${nombre}`, extra !== undefined ? JSON.stringify(extra) : '')
  }
}
const eq = (a, b, nombre) => ok(JSON.stringify(a) === JSON.stringify(b), nombre, { obtenido: a, esperado: b })
const seccion = (t) => console.log(`- ${t}`)
async function falla(fn) {
  try {
    await fn()
    return null
  } catch (e) {
    return e instanceof Error ? e.message : String(e?.message ?? e)
  }
}

try {
  // ================================================================================================================ 1. Reglas puras del árbol
  seccion('Árbol: reglas de validación idénticas a las del servidor (raíz/hijo por tipo, profundidad 6, ciclos, nombre único, padre inactivo, coordenadas)')
  const U = (id, nombre, tipo, padreId, extra = {}) => ({ id, nombre, tipo, activo: true, padreId, ...extra })
  const lista = [
    U('s1', 'Sucursal Uno', 'sucursal', undefined, { lat: 19.4, lng: -99.1 }),
    U('s2', 'Cedis Dos', 'cedis'),
    U('p1', 'Piso 1', 'piso', 's1'),
    U('b1', 'Bodega', 'bodega', 'p1'),
    U('a1', 'Anaquel 1', 'anaquel', 'b1'),
    U('p2', 'Piso 2', 'piso', 's1', { activo: false, motivoBaja: 'Cerrado' }),
  ]
  ok(ub.validarNodo(lista, { nombre: 'Nueva', tipo: 'sucursal' }).length === 0, 'raíz con tipo de sitio: válida')
  ok(ub.validarNodo(lista, { nombre: 'Nueva', tipo: 'bodega' }).some((e) => /raíz debe ser de tipo sucursal/.test(e)), 'raíz con tipo de hijo: rechazada')
  ok(ub.validarNodo(lista, { nombre: 'X', tipo: 'sucursal', padreId: 's1' }).some((e) => /dentro de otra debe ser de tipo piso/.test(e)), 'hijo con tipo de sitio: rechazado')
  ok(ub.validarNodo(lista, { nombre: 'X', tipo: 'otro', padreId: 'no-existe' }).some((e) => /padre no existe/.test(e)), 'padre inexistente: rechazado')
  ok(ub.validarNodo(lista, { nombre: '  ', tipo: 'sucursal' }).some((e) => /nombre.*obligatorio/.test(e)), 'nombre vacío: rechazado')
  // nombre único entre hermanos (sin mayúsculas, acentos ni espacios repetidos)
  for (const n of ['bodega', ' BODEGA ', 'Bodégá', 'BODEGA']) {
    ok(ub.validarNodo(lista, { nombre: n, tipo: 'bodega', padreId: 'p1' }).some((e) => /único entre hermanos/.test(e)), `nombre repetido entre hermanos: «${n}»`)
  }
  ok(ub.validarNodo(lista, { nombre: 'Bodega', tipo: 'bodega', padreId: 's1' }).length === 0, 'el mismo nombre en otro padre sí se permite')
  ok(ub.validarNodo(lista, { nombre: 'Piso 2', tipo: 'piso', padreId: 's1' }).some((e) => /inactiva; mejor reactívala/.test(e)), 'el nombre de un hermano inactivo también choca (se sugiere reactivar)')
  ok(ub.validarNodo(lista, { nombre: 'Sucursal   UNO', tipo: 'sucursal' }).some((e) => /único entre hermanos/.test(e)), 'las raíces también son hermanas entre sí')
  ok(ub.validarNodo(lista, { id: 'b1', nombre: 'Bodega', tipo: 'bodega', padreId: 'p1' }, 'b1').length === 0, 'al editar, el propio nodo no cuenta como duplicado')
  // padre inactivo y coordenadas
  ok(ub.validarNodo(lista, { nombre: 'Sala', tipo: 'sala', padreId: 'p2' }).some((e) => /inactiva/.test(e)), 'un nodo activo no puede estar bajo un padre inactivo')
  ok(ub.validarNodo(lista, { nombre: 'Sala', tipo: 'sala', padreId: 'p2', activo: false }).every((e) => !/inactiva\./.test(e)), 'un nodo inactivo sí puede colgar de un padre inactivo')
  ok(ub.validarNodo(lista, { nombre: 'Sala', tipo: 'sala', padreId: 's1', lat: 1, lng: 2 }).some((e) => /coordenadas/.test(e)), 'lat/lng solo en raíces')
  // profundidad máxima 6
  let cad = [U('n1', 'N1', 'sucursal')]
  for (let i = 2; i <= 6; i++) cad.push(U(`n${i}`, `N${i}`, 'area', `n${i - 1}`))
  eq(ub.nivelDe(cad, 'n6'), 6, 'la cadena de 6 niveles tiene nivel 6 en la hoja')
  ok(ub.validarNodo(cad, { nombre: 'N7', tipo: 'area', padreId: 'n6' }).some((e) => /6 niveles/.test(e)), 'un séptimo nivel se rechaza')
  ok(ub.validarNodo(cad, { nombre: 'N6b', tipo: 'area', padreId: 'n5' }).length === 0, 'el sexto nivel sí se permite')
  const sub2 = [...cad, U('x1', 'Otra', 'cedis'), U('x2', 'Piso X', 'piso', 'x1'), U('x3', 'Área X', 'area', 'x2')]
  ok(ub.validarMover(sub2, 'x2', 'n5').some((e) => /6 niveles/.test(e)), 'mover un subárbol (2 niveles) bajo el nivel 5: pasaría de 6, rechazado')
  ok(ub.validarMover(sub2, 'x2', 'n4').length === 0, 'mover un subárbol (2 niveles) bajo el nivel 4: queda justo en 6, válido')
  // ciclos
  ok(ub.validarMover(lista, 's1', 'a1', 'area').some((e) => /sí misma ni de sus descendientes/.test(e)), 'mover un nodo bajo su descendiente: ciclo rechazado')
  ok(ub.validarMover(lista, 'p1', 'p1').some((e) => /sí misma/.test(e)), 'mover un nodo bajo sí mismo: rechazado')
  ok(ub.validarMover(lista, 'b1', 's2').length === 0, 'mover un nodo a otro sitio: válido')
  ok(ub.validarMover(lista, 'b1', null).some((e) => /raíz debe ser de tipo/.test(e)) && ub.validarMover(lista, 'b1', null, 'oficina').length === 0, 'convertir un hijo en raíz exige un tipo de sitio')
  ok(ub.validarMover(lista, 's2', 's1').some((e) => /dentro de otra debe ser de tipo/.test(e)) && ub.validarMover(lista, 's2', 's1', 'area').length === 0, 'meter un sitio dentro de otro exige un tipo de hijo')
  // baja y reactivación
  ok(ub.validarBaja(lista, 'a1', '').some((e) => /motivo/.test(e)), 'baja sin motivo: rechazada')
  ok(ub.validarBaja(lista, 'b1', 'x').some((e) => /1 ubicación\(es\) hija\(s\) activa\(s\)/.test(e)), 'baja con hijos activos: rechazada')
  const bloqueo = ub.validarBaja(lista, 'a1', 'x', { equipos: 2, materiales: 1, auditorias: 1 })[0]
  ok(/2 equipo\(s\), 1 material\(es\) con existencia, 1 auditoría\(s\) en curso/.test(bloqueo), 'baja con equipos/material/auditorías: el mensaje dice cuántos', bloqueo)
  ok(ub.validarBaja(lista, 'a1', 'Ya no se usa').length === 0, 'baja con motivo y sin contenido: válida')
  ok(ub.validarReactivacion([...lista.filter((u) => u.id !== 'p1'), U('p1', 'Piso 1', 'piso', 's1', { activo: false }), U('b2', 'Otra', 'bodega', 'p1', { activo: false })], 'b2').some((e) => /Reactívala primero/.test(e)), 'reactivar con el padre inactivo: rechazado')
  ok(ub.validarReactivacion(lista, 'p2').length === 0, 'reactivar con padre activo: válido')
  ok(ub.validarReactivacion([...lista, U('c9', 'Hijo', 'area', 'p2')], 'c9').some((e) => /Reactívala primero/.test(e)), 'reactivar bajo un padre inactivo: rechazado')
  // rutas, descendientes, árbol, búsqueda, conteos
  eq(ub.rutaTexto(lista, 'a1'), 'Sucursal Uno › Piso 1 › Bodega › Anaquel 1', 'ruta completa con ›')
  eq(ub.rutaTexto(lista, 's2'), 'Cedis Dos', 'la ruta de una raíz es su nombre')
  eq(ub.rutaTexto(lista, 'zzz'), '', 'ruta de un id desconocido: vacía')
  eq([...ub.idsConDescendientes(lista, 'p1')].sort(), ['a1', 'b1', 'p1'], 'ids con descendientes')
  eq(ub.descendientes(lista, 's1').map((u) => u.id), ['p1', 'b1', 'a1', 'p2'], 'descendientes en orden de árbol (incluye inactivos)')
  eq(ub.descendientes(lista, 's1', { soloActivos: true }).map((u) => u.id), ['p1', 'b1', 'a1'], 'descendientes solo activos')
  ok(ub.estaEnNodo(lista, 'a1', 's1') && ub.estaEnNodo(lista, 's1', 's1') && !ub.estaEnNodo(lista, 's2', 's1') && !ub.estaEnNodo(lista, undefined, 's1'), 'estaEnNodo: descendiente, igual, otro sitio, vacío')
  eq(ub.raizDe(lista, 'a1'), 's1', 'raíz (sitio) de un nodo')
  const arbol = ub.construirArbol(lista)
  eq(arbol.map((n) => n.ubicacion.id), ['s2', 's1'], 'árbol: raíces ordenadas por orden y nombre')
  eq(ub.aplanarArbol(arbol, new Set(['s1'])).map((n) => `${n.nivel}:${n.ubicacion.id}`), ['1:s2', '1:s1', '2:p1'], 'aplanar el árbol respeta lo expandido (sin inactivas)')
  const busq = ub.buscarEnArbol(lista, 'BODÉGA')
  ok(busq.coinciden.has('b1') && busq.visibles.has('s1') && busq.visibles.has('p1'), 'búsqueda sin acentos/mayúsculas: encuentra el nodo y muestra sus ascendientes')
  const bq = ub.buscarEnArbol(lista, 'sucursal uno anaquel')
  ok(bq.coinciden.has('a1') && !bq.coinciden.has('b1'), 'la búsqueda acepta varias palabras en cualquier orden sobre la ruta completa')
  ok(ub.contieneTodas('cedis texcoco › piso 1', 'TEXCOCO piso') && !ub.contieneTodas('cedis texcoco › piso 1', 'texcoco bodega') && ub.contieneTodas('x', '  '), 'contieneTodas: todas las palabras, sin acentos ni mayúsculas')
  const cont = ub.acumularConteos(lista, new Map([['a1', { equipos: 2, materiales: 1 }], ['b1', { equipos: 1 }], ['s2', { equipos: 4 }], ['fantasma', { equipos: 3 }]]))
  eq(cont.get('a1'), { equipos: 2, materiales: 1, equiposTotal: 2, materialesTotal: 1 }, 'conteo de una hoja')
  eq(cont.get('b1'), { equipos: 1, materiales: 0, equiposTotal: 3, materialesTotal: 1 }, 'conteo con subtotal de sus descendientes')
  eq(cont.get('s1'), { equipos: 0, materiales: 0, equiposTotal: 3, materialesTotal: 1 }, 'el sitio acumula todo lo que hay dentro')
  eq(cont.get('fantasma').equiposTotal, 3, 'una ubicación desconocida cuenta para sí misma')

  // ================================================================================================================ 2. Modo local: catálogo, alta, mover, baja
  seccion('Modo local: las 29 ubicaciones siguen siendo raíces y el árbol se crea, mueve, da de baja y reactiva con persistencia')
  await sync.loadAllCaches()
  eq(comunes.listSitios().length, 29, 'las 29 ubicaciones originales siguen siendo sitios (raíces)')
  ok(comunes.listUbicaciones().every((u) => !u.padreId), 'ninguna ubicación original tiene padre')
  ok(comunes.listSitios().filter((u) => u.tipo === 'cedis').length === 5 && comunes.getUbicacion('cedis-sp-piso-2'), 'los CEDIS (incluidos «piso N» como nombre) quedan intactos')
  eq(comunes.nombreUbicacion('cedis-sp-piso-2'), 'Cedis San Pablo piso 2', 'la ruta de una ubicación antigua es solo su nombre')
  eq(comunes.nombreUbicacion(undefined), '—', 'sin ubicación: raya')

  const piso = await gest.crearUbicacion({ nombre: 'Piso 1', tipo: 'piso', padreId: 'cedis-texcoco' })
  const bodega = await gest.crearUbicacion({ nombre: 'Bodega norte', tipo: 'bodega', padreId: piso.id, codigo: 'BN-1', notas: 'Junto al andén' })
  eq(comunes.rutaUbicacion(bodega.id), 'Cedis Texcoco › Piso 1 › Bodega norte', 'ruta completa de la bodega creada dentro de un piso')
  eq([bodega.codigo, bodega.notas, bodega.orden, bodega.activo], ['BN-1', 'Junto al andén', 1, true], 'código, notas, orden y activo del nodo nuevo')
  ok(/único entre hermanos/.test((await falla(() => gest.crearUbicacion({ nombre: ' BODEGA   norte ', tipo: 'bodega', padreId: piso.id }))) ?? ''), 'alta con nombre repetido entre hermanos: rechazada')
  ok(/raíz debe ser/.test((await falla(() => gest.crearUbicacion({ nombre: 'Rara', tipo: 'bodega' }))) ?? ''), 'alta de raíz con tipo de hijo: rechazada')
  const sitioNuevo = await gest.crearUbicacion({ nombre: 'Sucursal de prueba', tipo: 'sucursal' })
  eq(comunes.listSitios().length, 30, 'un sitio nuevo cuenta como raíz')
  // persistencia: se recarga la caché desde el almacenamiento local
  await comunes.loadComunesCache()
  eq(comunes.rutaUbicacion(bodega.id), 'Cedis Texcoco › Piso 1 › Bodega norte', 'el árbol creado sobrevive a la recarga (localStorage)')
  eq(comunes.listSitios().length, 30, 'tras recargar siguen 30 sitios')

  // equipos y material en el árbol
  const laptop = await sis.addEquipo({ familiaId: 'fam-laptops', modelo: 'Laptop de prueba', numeroSerie: 'INV-T-001', ubicacionId: bodega.id, costoTotal: 20000, fechaCompra: '2026-01-10', estado: 'disponible' }, 'Prueba')
  const celular = await sis.addEquipo({ familiaId: 'fam-celulares', modelo: 'Celular de prueba', numeroSerie: 'INV-T-002', ubicacionId: 'cedis-texcoco', costoTotal: 8000, fechaCompra: '2026-01-10', estado: 'disponible' }, 'Prueba')
  const mat = await mant.addMaterial({ familiaId: 'fam-material', nombre: 'Material de prueba', unidadMedida: 'pieza', cantidadActual: 10, minimo: 2, costoUnitario: 50, ubicacionId: bodega.id })
  const conteos = gest.conteosPorUbicacion()
  eq(conteos.get(bodega.id), { equipos: 1, materiales: 1, equiposTotal: 1, materialesTotal: 1 }, 'conteo del nodo: 1 equipo y 1 material')
  eq([conteos.get(piso.id).equipos, conteos.get(piso.id).equiposTotal, conteos.get('cedis-texcoco').equipos, conteos.get('cedis-texcoco').equiposTotal], [0, 1, 1, 2], 'subtotales: el piso y el CEDIS acumulan lo que hay dentro')
  eq(gest.conteosPorUbicacion('mantenimiento').get('cedis-texcoco').equiposTotal ?? 0, 0, 'el conteo por dominio ignora los equipos del otro dominio')
  eq([...comunes.idsConDescendientesDe('cedis-texcoco')].sort(), ['cedis-texcoco', piso.id, bodega.id].sort(), 'filtrar por el CEDIS incluye a sus descendientes')
  ok(comunes.enUbicacion(bodega.id, 'cedis-texcoco') && !comunes.enUbicacion('cedis-texcoco', bodega.id) && comunes.enUbicacion('suc-bolivia', 'suc-bolivia'), 'enUbicacion: hijo sí, padre no, igual sí')
  eq(comunes.sitioDe(bodega.id)?.id, 'cedis-texcoco', 'el sitio de una bodega es su raíz')
  const opc = comunes.opcionesUbicacion().filter((o) => o.id === bodega.id || o.id === piso.id || o.id === 'cedis-texcoco')
  eq(opc.map((o) => [o.ruta, o.nivel]), [['Cedis Texcoco', 1], ['Cedis Texcoco › Piso 1', 2], ['Cedis Texcoco › Piso 1 › Bodega norte', 3]], 'opciones del selector: lista plana en orden de árbol con ruta y nivel')
  ok(!comunes.opcionesUbicacion({ excluir: [piso.id] }).some((o) => o.id === bodega.id || o.id === piso.id), 'el selector puede excluir un nodo y sus descendientes (al mover)')
  eq(comunes.opcionesUbicacion({ soloSitios: true }).length, 30, 'el selector de solo sitios trae las raíces')

  // totales por sitio, mapa y ficha agregan descendientes
  const filasUbi = ana.resumenPorUbicacion()
  const filaTex = filasUbi.find((f) => f.ubicacionId === 'cedis-texcoco')
  eq([filaTex.equipos, filaTex.materiales], [2, 1], 'resumen por sitio: el CEDIS suma sus descendientes (equipos y material)')
  ok(!filasUbi.some((f) => f.ubicacionId === bodega.id), 'el resumen por sitio no lista los nodos hijos como filas')
  ok(ana.resumenPorPunto().some((p) => p.ubicaciones.some((u) => u.ubicacionId === 'cedis-texcoco' && u.equipos === 2)), 'el mapa (puntos) usa los totales con descendientes')
  const fichaTex = ficha.getFichaSucursal(['cedis-texcoco'])
  ok(fichaTex.items.some((i) => i.ubicacionId === bodega.id) && fichaTex.items.length === 3, 'la ficha del sitio incluye los artículos de sus descendientes', fichaTex.items.length)
  ok(fichaTex.items.find((i) => i.ubicacionId === bodega.id)?.ubicacion === 'Cedis Texcoco › Piso 1 › Bodega norte', 'en la ficha cada artículo muestra su ruta completa')
  eq(ficha.getFichaSucursal([bodega.id]).items.length, 2, 'la ficha de un nodo solo trae lo que hay en él')
  const alts = alertas.getAlertasControl('cedis-texcoco')
  ok(Array.isArray(alts), 'las alertas por sitio se calculan con descendientes sin error')

  // baja de nodos
  const e1 = (await falla(() => gest.darDeBajaUbicacion(bodega.id, 'Se cierra la bodega'))) ?? ''
  ok(/1 equipo\(s\), 1 material\(es\) con existencia/.test(e1), 'dar de baja un nodo con equipos y material: bloqueado y dice cuántos', e1)
  ok(/hija\(s\) activa\(s\)/.test((await falla(() => gest.darDeBajaUbicacion(piso.id, 'x'))) ?? ''), 'dar de baja un nodo con hijos activos: bloqueado')
  ok(/motivo/.test((await falla(() => gest.darDeBajaUbicacion(bodega.id, '  '))) ?? ''), 'dar de baja sin motivo: rechazado')
  const ocup = gest.ocupacionDe(bodega.id)
  eq([ocup.equipos, ocup.materiales, ocup.auditorias], [1, 1, 0], 'ocupación del nodo')
  // auditoría en curso bloquea la baja y su alcance incluye descendientes
  const au = await aud.iniciarAuditoria('cedis-texcoco', 'ambos', 'Prueba')
  eq(aud.listItems(au.id).length, 3, 'la auditoría de un sitio incluye los artículos de sus descendientes (alcance)')
  const piso2 = await gest.crearUbicacion({ nombre: 'Piso 2', tipo: 'piso', padreId: 'cedis-texcoco' })
  ok(/hija\(s\) activa\(s\)/.test((await falla(() => gest.darDeBajaUbicacion('cedis-texcoco', 'x'))) ?? ''), 'el sitio raíz con hijos activos se rechaza')
  eq(gest.ocupacionDe('cedis-texcoco').auditorias, 1, 'la auditoría en curso cuenta en la ocupación del sitio')
  // mover equipo y material fuera; dar de baja con el nodo vacío
  await sis.updateEquipo(laptop.id, { ubicacionId: 'cedis-texcoco' }, 'Prueba')
  await mant.trasladarMaterial({ materialId: mat.id, destinoId: piso2.id, cantidad: 10, fecha: '2026-01-11', motivo: 'Prueba', quienSolicito: 'Prueba', quienEntrego: 'Prueba' })
  ok(sis.listMovimientos(laptop.id).some((m) => m.ubicacionAnteriorId === bodega.id && m.ubicacionNuevaId === 'cedis-texcoco'), 'el historial de movimientos del equipo registra el cambio de nodo')
  eq(gest.ocupacionDe(bodega.id).equipos + gest.ocupacionDe(bodega.id).materiales, 0, 'el nodo quedó vacío')
  const baja = await gest.darDeBajaUbicacion(bodega.id, 'Se consolidó en el piso 2')
  eq([baja.activo, baja.motivoBaja], [false, 'Se consolidó en el piso 2'], 'baja de un nodo vacío: queda inactivo con su motivo (no se borra)')
  ok(comunes.getUbicacion(bodega.id) && !comunes.listUbicaciones().some((u) => u.id === bodega.id) && comunes.listUbicacionesTodas().some((u) => u.id === bodega.id), 'el nodo inactivo sigue en el catálogo completo pero no se ofrece como opción')
  eq(comunes.rutaUbicacion(bodega.id), 'Cedis Texcoco › Piso 1 › Bodega norte', 'la ruta de un nodo inactivo se sigue resolviendo (registros históricos)')
  ok(!comunes.opcionesUbicacion().some((o) => o.id === bodega.id) && comunes.opcionesUbicacion({ incluirInactivos: true }).some((o) => o.id === bodega.id), 'el selector no ofrece inactivas salvo que se pidan')
  // reactivar: solo con padre activo
  await gest.darDeBajaUbicacion(piso.id, 'Piso cerrado')
  ok(/Reactívala primero/.test((await falla(() => gest.reactivarUbicacion(bodega.id))) ?? ''), 'reactivar bajo un padre inactivo: rechazado')
  const rea = await gest.reactivarUbicacion(piso.id)
  eq([rea.activo, rea.motivoBaja], [true, undefined], 'reactivar limpia el motivo de baja')
  await gest.reactivarUbicacion(bodega.id)
  // mover nodos
  ok(/sí misma ni de sus descendientes/.test((await falla(() => gest.moverUbicacion(piso.id, bodega.id))) ?? ''), 'mover un nodo bajo su descendiente: rechazado')
  const movida = await gest.moverUbicacion(bodega.id, piso2.id)
  eq(comunes.rutaUbicacion(bodega.id), 'Cedis Texcoco › Piso 2 › Bodega norte', 'mover una bodega a otro piso cambia su ruta')
  ok(movida.padreId === piso2.id, 'el nodo movido apunta a su nuevo padre')
  const sitioMovido = await gest.moverUbicacion(sitioNuevo.id, 'suc-bolivia', 'area')
  ok(sitioMovido.lat === undefined && comunes.rutaUbicacion(sitioNuevo.id) === 'Bolivia › Sucursal de prueba', 'mover una raíz dentro de otra la convierte en hijo (tipo de hijo, sin coordenadas)')
  const ed = await gest.editarUbicacion(bodega.id, { nombre: 'Bodega norte 2', codigo: 'BN-2', notas: '', orden: 5 })
  eq([ed.nombre, ed.codigo, ed.notas, ed.orden], ['Bodega norte 2', 'BN-2', undefined, 5], 'editar nombre, código, notas y orden')
  ok(/único entre hermanos/.test((await falla(() => gest.editarUbicacion(piso2.id, { nombre: 'PISO 1' }))) ?? ''), 'editar con un nombre que ya tiene un hermano: rechazado')
  const trazas = M.listBitacora({ tabla: 'inv_ubicaciones' })
  ok(trazas.some((t) => t.accion === 'alta') && trazas.some((t) => t.accion === 'baja') && trazas.some((t) => t.accion === 'traslado') && trazas.some((t) => t.accion === 'reactivación'), 'la bitácora anota alta, baja, mover y reactivación de ubicaciones', trazas.map((t) => t.accion))
  // las coordenadas ajustadas a mano solo aplican a raíces
  await comunes.setUbicacionCoords('suc-bolivia', 19.5, -99.2)
  await comunes.loadComunesCache()
  eq([comunes.getUbicacion('suc-bolivia').lat, comunes.getUbicacion(sitioNuevo.id).lat], [19.5, undefined], 'el ajuste de coordenadas sobrevive a la recarga y no se aplica a hijos')

  // ================================================================================================================ 3. Responsable ligado al Directorio
  seccion('Responsable ligado al Directorio: selector, coincidencias normalizadas y vinculación de equipos con texto libre')
  await compras.loadParticipantesCache()
  const ana1 = await compras.addParticipante({ nombre: 'Álvaro Núñez', correo: 'alvaro.nunez.t@ejemplo.mx', area: 'Ventas', puesto: 'Supervisor', roles: ['solicitante'], ubicacionId: 'suc-bolivia' })
  const ana2 = await compras.addParticipante({ nombre: 'María López Ruiz', correo: 'maria.lopez.t@ejemplo.mx', puesto: 'Cajera', roles: ['solicitante'] })
  const ana3 = await compras.addParticipante({ nombre: 'María López Soto', correo: 'maria.soto.t@ejemplo.mx', roles: ['solicitante'] })
  const baj = await compras.addParticipante({ nombre: 'Pedro Inactivo', correo: 'pedro.inactivo.t@ejemplo.mx', roles: ['solicitante'] })
  await compras.setParticipanteActivo(baj.id, false, 'Prueba')
  const nom = (c) => c.map((x) => `${x.participante.nombre}:${x.tipo}`)
  eq(nom(resp.coincidenciasDirectorio('alvaro nunez')), ['Álvaro Núñez:exacta'], 'coincidencia exacta sin acentos ni mayúsculas')
  eq(nom(resp.coincidenciasDirectorio('  ÁLVARO   NÚÑEZ ')), ['Álvaro Núñez:exacta'], 'coincidencia exacta ignorando espacios repetidos')
  eq(nom(resp.coincidenciasDirectorio('maria lopez')).sort(), ['María López Ruiz:parcial', 'María López Soto:parcial'], 'si hay varias coincidencias parciales se proponen todas para elegir')
  eq(resp.coincidenciasDirectorio('Pedro Inactivo').length, 0, 'las personas dadas de baja no se proponen')
  eq(resp.coincidenciasDirectorio('Caja 1').length, 0, 'sin coincidencia: lista vacía')
  eq(resp.coincidenciasDirectorio('Álvaro').length, 0, 'una sola palabra no basta para una coincidencia parcial')
  eq(resp.camposDeResponsable(ana1, ''), { responsableId: ana1.id, usuarioAsignado: 'Álvaro Núñez', puesto: 'Supervisor' }, 'al asignar se guardan id y nombre, y el puesto del Directorio si venía vacío')
  eq(resp.camposDeResponsable(ana1, 'Gerente').puesto, 'Gerente', 'el puesto capturado no se pisa')
  // equipos con texto libre (legado)
  const l1 = await sis.addEquipo({ familiaId: 'fam-celulares', modelo: 'Cel legado 1', numeroSerie: 'INV-L-001', ubicacionId: 'suc-bolivia', costoTotal: 5000, estado: 'asignado', usuarioAsignado: 'alvaro nunez' }, 'Prueba')
  const l2 = await sis.addEquipo({ familiaId: 'fam-celulares', modelo: 'Cel legado 2', numeroSerie: 'INV-L-002', ubicacionId: 'suc-bolivia', costoTotal: 5000, estado: 'asignado', usuarioAsignado: 'Maria Lopez' }, 'Prueba')
  const l3 = await sis.addEquipo({ familiaId: 'fam-celulares', modelo: 'Cel legado 3', numeroSerie: 'INV-L-003', ubicacionId: 'suc-bolivia', costoTotal: 5000, estado: 'asignado', usuarioAsignado: 'Caja 7' }, 'Prueba')
  await sis.addEquipo({ familiaId: 'fam-celulares', modelo: 'Cel baja', numeroSerie: 'INV-L-004', ubicacionId: 'suc-bolivia', costoTotal: 5000, estado: 'baja', usuarioAsignado: 'Álvaro Núñez' }, 'Prueba')
  await sis.addEquipo({ familiaId: 'fam-celulares', modelo: 'Cel libre', numeroSerie: 'INV-L-005', ubicacionId: 'suc-bolivia', costoTotal: 5000, estado: 'disponible' }, 'Prueba')
  const prop = resp.propuestasDeVinculo('sistemas')
  eq(prop.map((p) => p.equipo.numeroSerie).sort(), ['INV-L-001', 'INV-L-002', 'INV-L-003'], 'el panel lista solo los equipos activos con texto libre sin vincular')
  eq(prop.find((p) => p.equipo.id === l1.id).coincidencias.length, 1, 'propuesta con una coincidencia')
  eq(prop.find((p) => p.equipo.id === l2.id).coincidencias.length, 2, 'propuesta con dos coincidencias (hay que elegir)')
  eq(prop.find((p) => p.equipo.id === l3.id).coincidencias.length, 0, 'propuesta sin coincidencia («Dar de alta a la persona»)')
  eq(resp.propuestasDeVinculo('mantenimiento').length, 0, 'el panel de Mantenimiento no muestra equipos de Sistemas')
  await resp.vincularEquipoAPersona(l1.id, ana1.id, 'Prueba')
  const v1 = sis.getEquipo(l1.id)
  eq([v1.responsableId, v1.usuarioAsignado], [ana1.id, 'Álvaro Núñez'], 'vincular guarda el id y deja el nombre del Directorio (con acentos)')
  eq(v1.puesto, 'Supervisor', 'al vincular se copia el puesto del Directorio si estaba vacío')
  ok(M.listBitacora({ tabla: 'inv_equipos' }).some((t) => t.registroId === l1.id && t.accion === 'vinculación'), 'vincular deja huella en la bitácora')
  eq(resp.equiposSinVinculo('sistemas').length, 2, 'tras vincular, el equipo sale del panel')
  eq(resp.equiposDeResponsable(ana1.id).map((e) => e.id), [l1.id], 'equipos de una persona (por id, no por texto)')
  ok(/dada de baja/.test((await falla(() => resp.vincularEquipoAPersona(l2.id, baj.id, 'Prueba'))) ?? ''), 'no se vincula a una persona inactiva')
  ok(/no existe/.test((await falla(() => resp.vincularEquipoAPersona(l2.id, 'nadie', 'Prueba'))) ?? ''), 'no se vincula a una persona inexistente')
  // responsiva ligada: el documento imprime nombre y puesto de la persona del Directorio
  const rsp = await responsivas.registrarResponsiva({ equipoId: l2.id, tipo: 'entrega', responsable: 'maria lopez', puesto: '', entregadoPor: 'Soporte', estadoEquipo: 'asignado' })
  await resp.vincularEquipoAPersona(l2.id, ana2.id, 'Prueba')
  eq(responsivas.getResponsivaActual(l2.id).responsableId, ana2.id, 'al vincular también se liga la responsiva vigente')
  eq(resp.responsableMostrado({ responsableId: ana2.id, nombre: rsp.responsable, puesto: rsp.puesto }), { nombre: 'María López Ruiz', puesto: 'Cajera', ligado: true }, 'la responsiva imprime nombre y puesto de la persona del Directorio')
  eq(resp.responsableMostrado({ nombre: 'texto viejo', puesto: 'P' }), { nombre: 'texto viejo', puesto: 'P', ligado: false }, 'una responsiva antigua con solo texto imprime lo guardado')
  void ana3

  // ================================================================================================================ 4. Permisos
  seccion('Permisos: quién administra el árbol y ve la sección «Ubicaciones»')
  for (const r of ['admin', 'capturista', 'mantenimiento', 'talento']) ok(access.canManageUbicaciones(r) && access.canViewSeccion(r, 'ubicaciones'), `${r} administra y ve Ubicaciones`)
  for (const r of ['adquisiciones', 'finanzas', 'tesoreria', 'cuentas_por_pagar', 'solicitante']) ok(!access.canManageUbicaciones(r) && !access.canViewSeccion(r, 'ubicaciones'), `${r} no administra ni ve Ubicaciones`)

  // ================================================================================================================ 5. Datos de demostración
  seccion('Datos de demostración: árbol coherente, equipos en nodos hijos, personas del Directorio y legado para el panel de vinculación')
  await M.cargarDatosDeEjemplo()
  await sync.loadAllCaches()
  eq(comunes.listSitios().length, 29, 'el demo conserva las 29 raíces')
  const porRuta = (r) => comunes.listUbicaciones().find((u) => comunes.rutaUbicacion(u.id) === r)
  for (const r of [
    'Cedis Texcoco › Piso 1 › Bodega A',
    'Cedis Texcoco › Piso 1 › Bodega B',
    'Cedis Texcoco › Piso 2 › Área de empaque',
    'Bolivia › Bodega',
    'Bolivia › Área de cajas',
    'Soporte e infraestructura de redes › Bodega de equipos › Anaquel 1',
    'Soporte e infraestructura de redes › Bodega de equipos › Anaquel 3',
    'Mantenimiento › Almacén de herramienta › Anaquel A',
  ]) ok(Boolean(porRuta(r)), `el demo trae «${r}»`)
  const hijosDemo = comunes.listUbicaciones().filter((u) => u.padreId)
  ok(hijosDemo.length >= 14 && hijosDemo.every((u) => ub.TIPOS_HIJO.includes(u.tipo)), 'los nodos del demo son hijos con tipo válido', hijosDemo.length)
  ok(sis.listEquipos().some((e) => e.ubicacionId && comunes.getUbicacion(e.ubicacionId)?.padreId), 'hay equipos en nodos hijos')
  ok(mant.listMateriales().some((m) => m.ubicacionId && comunes.getUbicacion(m.ubicacionId)?.padreId), 'hay material en nodos hijos')
  const ligados = sis.listEquipos().filter((e) => e.responsableId)
  ok(ligados.length >= 3 && ligados.every((e) => compras.getParticipante(e.responsableId)), 'hay equipos asignados a personas del Directorio demo (responsableId)', ligados.length)
  ok(ligados.every((e) => e.usuarioAsignado === compras.getParticipante(e.responsableId).nombre || e.estado === 'baja'), 'el nombre mostrado coincide con el del Directorio en los equipos ligados')
  const propDemo = resp.propuestasDeVinculo()
  const porTexto = (t) => propDemo.find((p) => p.texto === t)
  eq(porTexto('rosa herrera')?.coincidencias.length, 1, 'demo: «rosa herrera» tiene una coincidencia')
  eq(porTexto('Luis Ortega')?.coincidencias.length, 2, 'demo: «Luis Ortega» tiene dos coincidencias')
  eq(porTexto('Caja 1')?.coincidencias.length, 0, 'demo: «Caja 1» no tiene coincidencia')
  const filaRosa = porTexto('rosa herrera')
  await resp.vincularEquipoAPersona(filaRosa.equipo.id, filaRosa.coincidencias[0].participante.id, 'Prueba')
  eq(sis.getEquipo(filaRosa.equipo.id).usuarioAsignado, 'Rosa Herrera', 'vincular el legado del demo corrige el nombre')
  ok(!resp.propuestasDeVinculo().some((p) => p.texto === 'rosa herrera'), 'el equipo vinculado sale del panel')
  // totales por sitio = suma de los nodos del sitio (sin perder ni duplicar nada)
  const filasDemo = ana.resumenPorUbicacion()
  for (const sitio of ['cedis-texcoco', 'suc-bolivia', 'of-soporte-infraestructura', 'of-mantenimiento']) {
    const ids = comunes.idsConDescendientesDe(sitio)
    const equiposSitio = sis.listEquipos().filter((e) => e.estado !== 'baja' && e.ubicacionId && ids.has(e.ubicacionId)).length
    eq(filasDemo.find((f) => f.ubicacionId === sitio).equipos, equiposSitio, `demo: el resumen de «${sitio}» suma los equipos de sus descendientes`)
  }
  const sumaFilas = filasDemo.reduce((s, f) => s + f.equipos, 0)
  eq(sumaFilas, sis.listEquipos().filter((e) => e.estado !== 'baja' && e.ubicacionId).length, 'demo: la suma de equipos de todos los sitios = todos los equipos activos con ubicación')
  // verificación pública por QR (modo local): ruta completa, sin costos
  const camara = sis.listEquipos().find((e) => e.numeroSerie === 'CAM-HK-005')
  const publico = await pub.fetchEquipoPublico(camara.id)
  eq(publico.ubicacion, 'Soporte e infraestructura de redes › Bodega de equipos › Anaquel 1', 'la verificación pública del equipo muestra la ruta completa')
  ok(!('costoTotal' in publico) && !('proveedor' in publico), 'la verificación pública no expone costos ni proveedor')
  const matHijo = mant.listMateriales().find((m) => comunes.getUbicacion(m.ubicacionId)?.padreId)
  eq((await pub.fetchMaterialPublico(matHijo.id)).ubicacion, comunes.rutaUbicacion(matHijo.ubicacionId), 'la verificación pública del material muestra la ruta completa')
  // alcance de una auditoría de un sitio: incluye lo que está en sus nodos
  const auditoriaSop = await aud.iniciarAuditoria('of-soporte-infraestructura', 'sistemas', 'Prueba')
  ok(aud.listItems(auditoriaSop.id).some((i) => i.equipoId === camara.id), 'la auditoría de un sitio incluye los equipos de sus anaqueles')

  // ================================================================================================================ 6. Formularios y filtros
  seccion('Formularios y filtros: todos usan el selector de ubicación con ruta y el de responsable del Directorio')
  const leer = (rel) => fs.readFileSync(path.join(raiz, rel), 'utf8')
  for (const f of [
    'src/components/inventario/EquipoFormModal.vue',
    'src/components/inventario/MaterialFormModal.vue',
    'src/components/inventario/SalidaModal.vue',
    'src/components/inventario/SolicitudFormModal.vue',
    'src/components/inventario/NuevaAuditoriaModal.vue',
    'src/components/inventario/CalendarioMantenimientoPanel.vue',
    'src/components/compras/ConfirmarRecepcionModal.vue',
    'src/pages/publico/SolicitarPage.vue',
    'src/pages/HomePage.vue',
    'src/pages/AuditoriasPage.vue',
  ]) {
    const s = leer(f)
    ok(/<UbicacionSelect/.test(s) && !/listUbicaciones/.test(s), `${f.split('/').pop()} usa <UbicacionSelect> (ruta completa y búsqueda)`)
  }
  ok(/<ResponsableSelect/.test(leer('src/components/inventario/EquipoFormModal.vue')) && !/v-model="usuarioAsignado"/.test(leer('src/components/inventario/EquipoFormModal.vue')), 'el formulario de equipos usa el selector del Directorio (no texto libre)')
  ok(/ResponsableSelect/.test(leer('src/components/inventario/EquiposSinVinculoPanel.vue')) && /Dar de alta a la persona/.test(leer('src/components/inventario/EquiposSinVinculoPanel.vue')), 'el panel «Equipos sin persona vinculada» ofrece vincular y dar de alta')
  ok(/¿No está en el Directorio\? Darlo de alta/.test(leer('src/components/inventario/ResponsableSelect.vue')) && /canManageDirectorio/.test(leer('src/components/inventario/ResponsableSelect.vue')), 'el selector de responsable ofrece «Darlo de alta» solo a quien administra el Directorio')
  ok(/ubicaciones/.test(leer('src/router/routes.js')) && /id: 'ubicaciones'/.test(leer('src/components/Sidebar.vue')), 'ruta y menú de «Ubicaciones»')
} catch (e) {
  fallos++
  total++
  console.log('  FALLA inesperada:', e instanceof Error ? e.stack : e)
}

// ==================================================================================================================== 7. API
try {
  seccion('Con la API: inv_ubicaciones se lee con padre_id/codigo/notas/orden/motivo_baja y se escribe con las columnas del SPEC; el mensaje del servidor llega al usuario')
  const peticiones = []
  let rechazar = false
  const filas = [
    { id: 'suc-x', nombre: 'Sucursal X', tipo: 'sucursal', activo: 1, lat: '19.1', lng: '-99.1', padre_id: null, codigo: null, notas: null, orden: 0, motivo_baja: null },
    { id: 'pis-x', nombre: 'Piso 1', tipo: 'piso', activo: true, lat: null, lng: null, padre_id: 'suc-x', codigo: 'P1', notas: 'Nota', orden: '2', motivo_baja: null },
    { id: 'bod-x', nombre: 'Bodega', tipo: 'bodega', activo: 0, lat: null, lng: null, padre_id: 'pis-x', codigo: null, notas: null, orden: 1, motivo_baja: 'Cerrada' },
  ]
  const servidor = http.createServer((req, res) => {
    const trozos = []
    req.on('data', (c) => trozos.push(c))
    req.on('end', () => {
      const url = new URL(req.url, 'http://x')
      const cuerpo = Buffer.concat(trozos).toString('utf8')
      peticiones.push({ metodo: req.method, ruta: url.pathname, query: url.search, cuerpo })
      res.setHeader('content-type', 'application/json')
      const tabla = url.pathname.replace(/^\/api\/rest\//, '')
      if (tabla === 'inv_ubicaciones' && req.method === 'GET') return void res.end(JSON.stringify(filas))
      if (tabla === 'inv_ubicaciones' && rechazar) {
        res.statusCode = 400
        return void res.end(JSON.stringify({ message: 'Ya existe una ubicación con ese nombre en este nivel.', code: 'ubicacion_duplicada' }))
      }
      res.statusCode = req.method === 'POST' ? 201 : 200
      res.end('[]')
    })
  })
  await new Promise((r) => servidor.listen(0, '127.0.0.1', r))
  const A = await compilar('inventario-api.mjs', `http://127.0.0.1:${servidor.address().port}/api`)
  await A.comunes.loadComunesCache()
  const u = A.comunes.listUbicacionesTodas()
  eq(u.length, 3, 'API: se leen las ubicaciones del servidor')
  eq(A.comunes.rutaUbicacion('bod-x'), 'Sucursal X › Piso 1 › Bodega', 'API: la ruta completa se arma con padre_id')
  const pisoApi = A.comunes.getUbicacion('pis-x')
  eq([pisoApi.padreId, pisoApi.codigo, pisoApi.notas, pisoApi.orden, pisoApi.activo], ['suc-x', 'P1', 'Nota', 2, true], 'API: snake_case → camelCase (padre_id, codigo, notas, orden, activo)')
  const bodApi = A.comunes.getUbicacion('bod-x')
  eq([bodApi.activo, bodApi.motivoBaja], [false, 'Cerrada'], 'API: activo 0/1 y motivo_baja')
  eq(A.comunes.getUbicacion('suc-x').lat, 19.1, 'API: las coordenadas de la raíz llegan como número')
  peticiones.length = 0
  const creada = await A.gest.crearUbicacion({ nombre: 'Anaquel 1', tipo: 'anaquel', padreId: 'pis-x', codigo: 'A1' })
  const post = peticiones.find((p) => p.metodo === 'POST' && /inv_ubicaciones/.test(p.ruta))
  ok(Boolean(post), 'API: el alta se envía con POST a inv_ubicaciones')
  const cuerpo = JSON.parse(post?.cuerpo ?? '{}')
  eq([cuerpo.id, cuerpo.nombre, cuerpo.tipo, cuerpo.padre_id, cuerpo.codigo, cuerpo.activo, cuerpo.motivo_baja, cuerpo.lat], [creada.id, 'Anaquel 1', 'anaquel', 'pis-x', 'A1', true, null, null], 'API: el alta viaja con padre_id, codigo, activo y sin coordenadas')
  eq(A.comunes.rutaUbicacion(creada.id), 'Sucursal X › Piso 1 › Anaquel 1', 'API: tras guardar, la caché ya tiene el nodo')
  peticiones.length = 0
  await A.gest.moverUbicacion(creada.id, 'suc-x', 'area')
  const patch = peticiones.find((p) => p.metodo === 'PATCH' && /inv_ubicaciones/.test(p.ruta))
  ok(Boolean(patch) && /id=eq\./.test(patch.query), 'API: mover se envía con PATCH filtrado por id')
  eq(JSON.parse(patch.cuerpo).padre_id, 'suc-x', 'API: mover cambia padre_id')
  peticiones.length = 0
  rechazar = true
  const msg = await falla(async () => {
    // el cliente deja pasar esta alta (no hay duplicado en su caché) y el servidor la rechaza con su propio mensaje
    await A.gest.crearUbicacion({ nombre: 'Otra bodega', tipo: 'bodega', padreId: 'pis-x' })
  })
  ok(/Ya existe una ubicación con ese nombre/.test(msg ?? ''), 'API: el mensaje en español del servidor llega al usuario', msg)
  ok(!A.comunes.listUbicacionesTodas().some((x) => x.nombre === 'Otra bodega'), 'API: si el servidor rechaza, la caché no queda con el nodo')
  rechazar = false
  // el panel de responsables con la API: la persona se identifica por responsable_id
  const toRow = fs.readFileSync(path.join(raiz, 'src/lib/inventario/sistemas.js'), 'utf8')
  ok(/responsable_id: r\.responsable_id|responsableId: r\.responsable_id/.test(toRow) && /row\.responsable_id = e\.responsableId/.test(toRow), 'API: los equipos leen y escriben responsable_id')
  ok(/row\.responsable_id = r\.responsableId/.test(fs.readFileSync(path.join(raiz, 'src/lib/inventario/responsivas.js'), 'utf8')), 'API: las responsivas escriben responsable_id')
  const pubFuente = fs.readFileSync(path.join(raiz, 'src/lib/inventario/publico.js'), 'utf8')
  ok(/ubicacion_ruta \?\? r\.ubicacion/.test(pubFuente), 'API: la verificación pública toma la ruta completa del servidor (ubicacion_ruta, o ubicacion ya con la ruta)')
  await new Promise((r) => servidor.close(r))
} catch (e) {
  fallos++
  total++
  console.log('  FALLA inesperada (API):', e instanceof Error ? e.stack : e)
}

console.log(fallos === 0 ? `\nOK: ${total} comprobaciones, 0 fallos` : `\nFALLARON ${fallos} de ${total}`)
fs.rmSync(tmp, { recursive: true, force: true })
process.exitCode = fallos === 0 ? 0 : 1
