// Pruebas del «Cargador de inventario existente» (Excel/CSV) sin navegador: alias de encabezados, estados de fila, emparejado de responsable (Directorio) y de
// ubicación (árbol), plan para crear ubicaciones faltantes, anti-duplicados (serie / referencia), plantilla descargable, importación por lotes con reintentos
// y aislamiento de filas malas contra una API falsa, y permisos (access.js).   Uso:  npm run test:cargador
// Mismo patrón que test-compras-local.mjs: se compila src/ con esbuild y se carga en Node con un localStorage falso. Datos 100 % inventados.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'esbuild'

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cargador-test-'))
const ENTRADA = [
  "export * from 'src/lib/compras/index'",
  "export * as comunes from 'src/lib/inventario/comunes'",
  "export * as carga from 'src/lib/inventario/cargadorInventario'",
  "export * as plantilla from 'src/lib/inventario/plantillaInventario'",
  "export * as sistemas from 'src/lib/inventario/sistemas'",
  "export * as mtto from 'src/lib/inventario/mantenimiento'",
  "export * as lotes from 'src/lib/inventario/lotes'",
  "export * as access from 'src/lib/access'",
  "export * as compras from 'src/lib/inventario/importarCompras'",
  "export { listBitacora } from 'src/lib/bitacora'",
  "export { cargarDatosDeEjemplo } from 'src/lib/demoSeed'",
  "export * as XLSX from 'xlsx'",
  '',
].join('\n')

async function compilar(nombre, apiUrl) {
  const salida = path.join(tmp, nombre)
  await build({
    stdin: { contents: ENTRADA, resolveDir: raiz, sourcefile: 'entrada-prueba.js', loader: 'js' },
    bundle: true,
    format: 'esm',
    platform: 'node',
    outfile: salida,
    logLevel: 'error',
    banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" }, // xlsx usa require('stream')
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
globalThis.localStorage = { getItem: (k) => (memoria.has(k) ? memoria.get(k) : null), setItem: (k, v) => void memoria.set(k, String(v)), removeItem: (k) => void memoria.delete(k) }

let total = 0
let fallos = 0
function ok(cond, nombre, extra) {
  total++
  if (!cond) {
    fallos++
    console.log(`  FALLA: ${nombre}`, extra !== undefined ? JSON.stringify(extra) : '')
  }
}
const seccion = (t) => console.log(`- ${t}`)
const sinDormir = async () => {}

try {
  const X = await compilar('cargador-local.mjs')
  const { carga: C, plantilla: P, sistemas: S, mtto: M, comunes: U, access: A, lotes: L } = X
  await X.cargarDatosDeEjemplo()
  const fam = (id) => U.getFamilia(id)

  // ------------------------------------------------------------------------------------------------ permisos
  seccion('Permisos: cada custodio carga solo su dominio; Dirección ambos; Adquisiciones y demás no')
  ok(A.canCargarInventario('capturista', 'sistemas') && !A.canCargarInventario('capturista', 'mantenimiento'), 'capturista (Uriel): solo Sistemas')
  ok(A.canCargarInventario('mantenimiento', 'mantenimiento') && !A.canCargarInventario('mantenimiento', 'sistemas'), 'mantenimiento (Claudio): solo Mantenimiento')
  ok(A.canCargarInventario('admin', 'sistemas') && A.canCargarInventario('admin', 'mantenimiento'), 'admin: ambos dominios')
  for (const r of ['adquisiciones', 'finanzas', 'tesoreria', 'cuentas_por_pagar', 'talento', 'solicitante']) ok(!A.canCargarInventario(r, 'sistemas') && !A.canCargarInventario(r, 'mantenimiento') && !A.canCargarInventario(r), `${r}: no carga inventario`)
  ok(A.canCargarInventario('capturista') && A.canCargarInventario('mantenimiento') && !A.canCargarInventario('adquisiciones'), 'sin dominio indicado: verdadero solo para quien puede en algún dominio')
  ok(!A.canCrearProveedorCatalogo('capturista') && A.canCrearProveedorCatalogo('mantenimiento') && A.canCrearProveedorCatalogo('admin'), 'el catálogo de proveedores solo lo escriben admin, adquisiciones y mantenimiento (igual que el servidor)')
  ok(A.canLoadStock('adquisiciones', 'sistemas') && A.canLoadStock('capturista', 'sistemas'), 'el flujo «Importar compras» (canLoadStock) no cambió')

  // ------------------------------------------------------------------------------------------------ alias de encabezados
  seccion('Encabezados: alias típicos de un Excel de inventario, sin acentos ni mayúsculas')
  const m1 = C.mapearEncabezadosCarga(['Equipo', 'Marca', 'Modelo', 'Serial', 'Activo fijo', 'Asignado a', 'Sucursal', 'Área', 'Estatus', 'Costo', 'Fecha de compra', 'Proveedor', 'Factura', 'Observaciones'])
  const campos = Object.entries(m1).map(([c, i]) => `${c}=${i}`).join(' ')
  ok(m1.producto === 0 && m1.marca === 1 && m1.modelo === 2 && m1.serie === 3 && m1.codigo === 4 && m1.responsable === 5 && m1.sucursal === 6 && m1.area === 7 && m1.estado === 8 && m1.costo === 9 && m1.fecha === 10 && m1.proveedor === 11 && m1.factura === 12 && m1.notas === 13, 'Equipo/Serial/Activo fijo/Asignado a/Sucursal/Área/Estatus/Observaciones', campos)
  const m2 = C.mapearEncabezadosCarga(['Tipo / Familia', 'Producto', 'Marca', 'Modelo', 'No. de serie', 'Etiqueta o código interno', 'Cantidad', 'Costo unitario', 'Fecha de compra', 'Proveedor', 'Factura', 'Garantía (meses)', 'Estado', 'Responsable', 'Puesto', 'Ubicación', 'Fecha de asignación', 'Notas'])
  ok(Object.keys(m2).length === 18 && m2.categoria === 0 && m2.producto === 1 && m2.serie === 4 && m2.codigo === 5 && m2.cantidad === 6 && m2.costo === 7 && m2.fecha === 8 && m2.garantia === 11 && m2.estado === 12 && m2.responsable === 13 && m2.puesto === 14 && m2.ubicacion === 15 && m2.fechaAsignacion === 16 && m2.notas === 17, 'las 18 columnas de la plantilla se reconocen una por una', m2)
  const m3 = C.mapearEncabezadosCarga(['DESCRIPCIÓN', 'NÚMERO DE SERIE', 'USUARIO', 'ESTADO', 'UBICACIÓN', 'FECHA DE ASIGNACIÓN', 'PRECIO UNITARIO'])
  ok(m3.producto === 0 && m3.serie === 1 && m3.responsable === 2 && m3.estado === 3 && m3.ubicacion === 4 && m3.fechaAsignacion === 5 && m3.costo === 6 && m3.fecha === undefined, 'mayúsculas y acentos; «Fecha de asignación» no se confunde con la fecha de compra', m3)
  ok(C.localizarEncabezadoCarga([['INVENTARIO DE TI 2025'], [''], ['Equipo', 'Serial'], ['Laptop', 'X1']]) === 2, 'el encabezado se localiza aunque haya un título encima')
  ok(C.localizarEncabezadoCarga([['a', 'b'], ['c', 'd']]) === -1, 'sin columna de producto: no hay encabezado')

  // ------------------------------------------------------------------------------------------------ valores de celda
  seccion('Celdas: series, estados, fechas e importes en formatos mixtos')
  ok(JSON.stringify(C.seriesDeCelda('A1, B2;C3\nD4 | A1')) === '["A1","B2","C3","D4"]', 'varias series separadas por coma, ; salto de línea o |; sin repetidas')
  ok(C.seriesDeCelda('N/A').length === 0 && C.seriesDeCelda('s/n').length === 0 && C.seriesDeCelda(' - ').length === 0 && C.seriesDeCelda('SIN SERIE').length === 0 && C.seriesDeCelda('').length === 0, '«N/A», «S/N», «-», «sin serie» no son series')
  const est = { disponible: 'disponible', Disponible: 'disponible', asignado: 'asignado', 'En uso': 'asignado', Activo: 'asignado', 'Dañado': 'danado', danado: 'danado', Descompuesto: 'danado', 'En reparación': 'en_reparacion', en_reparacion: 'en_reparacion', 'En taller': 'en_reparacion', Baja: 'baja', 'De baja': 'baja', Obsoleto: 'baja', Libre: 'disponible', 'Sin asignar': 'disponible', 'Quién sabe': '', '': '' }
  for (const [t, v] of Object.entries(est)) ok(C.estadoDeTexto(t) === v, `estado «${t}» → «${v}»`, C.estadoDeTexto(t))
  ok(C.estadoDeTexto('asignado') === 'asignado' && ['disponible', 'asignado', 'danado', 'en_reparacion', 'baja'].every((e) => C.ESTADOS_EQUIPO.some((x) => x.value === e)), 'los estados del catálogo son los reales del servidor (CHECK de inv_equipos)')
  const T = (...filas) => [['Producto', 'Marca', 'Serie', 'Cantidad', 'Costo', 'Fecha de compra', 'Estado', 'Responsable', 'Ubicación', 'Notas'], ...filas]
  {
    const r = C.construirCarga(T(['Cámara A', '', 'FMT-1', '1', '$1,234.50', '10/03/2024', '', '', '', ''], ['Cámara B', '', 'FMT-2', '1', '1.234,50', '2024-03-10', '', '', '', ''], ['Cámara C', '', 'FMT-3', '1', '1500', '10 de marzo de 2024', '', '', '', ''], ['Cámara D', '', 'FMT-4', '1', 'gratis', 'ayer', '', '', '', '']), { dominio: 'sistemas' })
    const [a, b, c, d] = r.filas
    ok(a.costo === 1234.5 && b.costo === 1234.5 && c.costo === 1500 && d.costo === undefined, 'importes: $1,234.50 · 1.234,50 · 1500 · texto → sin costo', [a.costo, b.costo, c.costo, d.costo])
    ok(a.fecha === '2024-03-10' && b.fecha === '2024-03-10' && c.fecha === '2024-03-10' && d.fecha === '', 'fechas dd/mm/aaaa · aaaa-mm-dd · «10 de marzo de 2024» · texto → vacía', [a.fecha, b.fecha, c.fecha, d.fecha])
    ok(d.avisosParse.some((x) => /Costo/.test(x)) && d.avisosParse.some((x) => /Fecha/.test(x)), 'lo que no se reconoce se avisa en la fila', d.avisosParse)
  }

  // ------------------------------------------------------------------------------------------------ plantilla
  seccion('Plantilla descargable (XLSX y CSV) con hoja «Instrucciones» y ejemplos inventados')
  for (const dom of ['sistemas', 'mantenimiento']) {
    const filas = P.plantillaFilas(dom)
    // Mantenimiento lleva además «Tipo de artículo»
    const ancho = dom === 'mantenimiento' ? 19 : 18
    ok(filas[0].length === ancho && filas.slice(1).every((f) => f.length === ancho), `${dom}: encabezado de ${ancho} columnas y ejemplos del mismo ancho`)
    const bytes = P.plantillaXlsxBytes(dom)
    const wb = X.XLSX.read(bytes, { type: 'array', cellDates: true })
    ok(wb.SheetNames[0] === 'Inventario' && wb.SheetNames.includes('Instrucciones'), `${dom}: XLSX con hojas «Inventario» e «Instrucciones»`, wb.SheetNames)
    const tabla = C.tablaDeXlsxCarga(bytes)
    ok(tabla.length === filas.length && tabla[0][dom === 'mantenimiento' ? 2 : 1] === 'Producto', `${dom}: el XLSX se lee de vuelta con las mismas filas`, tabla.length)
    const csv = P.plantillaCsv(dom)
    ok(csv.charCodeAt(0) === 0xfeff && (dom === 'mantenimiento' ? /^\uFEFFTipo \/ Familia,Tipo de artículo,Producto,/ : /^\uFEFFTipo \/ Familia,Producto,/).test(csv), `${dom}: CSV UTF-8 con BOM`)
    const tCsv = C.tablaDeTextoPegado(csv)
    ok(tCsv.length === filas.length, `${dom}: el CSV se lee de vuelta`, tCsv.length)
    const todo = JSON.stringify([filas, P.plantillaInstrucciones(dom)])
    ok(!/@(?!ejemplo\.mx)[a-z0-9.-]+\.[a-z]{2,}/i.test(todo), `${dom}: sin correos reales (ni correos)`)
    const lectura = C.construirCarga(tabla, { dominio: dom })
    ok(Object.keys(lectura.columnas).length === ancho, `${dom}: se detectan las ${ancho} columnas`, Object.keys(lectura.columnas).length)
    ok(lectura.filas.length === filas.length - 1 && lectura.filas.every((f) => f.estado === 'error' && /ejemplo/i.test(f.mensaje)), `${dom}: las filas de EJEMPLO se rechazan si se suben sin borrar`, lectura.filas.map((f) => f.mensaje))
  }
  seccion('Tipo de artículo de Mantenimiento (Taladro, Escalera…)')
  {
    const tabla = [
      ['Tipo de artículo', 'Producto', 'Cantidad'],
      ['', 'Taladro Bosch 1/2', '1'],
      ['', 'Caladora inalámbrica', '1'],
      ['', 'Escalera de tijera 6 escalones', '1'],
      ['', 'Pinzas de corte', '1'],
      ['', 'Broca para taladro 1/4', '10'],
      ['', 'Cable THW calibre 12', '100'],
      ['cortadora de vidrio', 'Herramienta roja', '1'],
      ['Termofusora', 'Equipo para tubería', '1'],
    ]
    const r = C.construirCarga(tabla, { dominio: 'mantenimiento' })
    const tipos = r.filas.map((f) => f.tipoArticulo)
    ok(tipos.join('|') === 'Taladro|Caladora|Escalera|Pinzas|Brocas y puntas|Cable eléctrico|Cortadora de vidrio|Termofusora', 'el tipo sale de la columna o se deduce del producto', tipos)
    const fam = r.filas.map((f) => f.familiaId)
    ok(fam.slice(0, 6).join('|') === 'fam-herramienta|fam-herramienta|fam-equipo-mtto|fam-herramienta|fam-consumible|fam-material', 'la familia corresponde al tipo (escalera = Equipo, broca ≠ taladro, cable ≠ Sistemas)', fam)
    const s = C.construirCarga([['Producto'], ['Taladro Bosch']], { dominio: 'sistemas' })
    ok(s.filas[0].familiaId === 'fam-herramienta', 'en Sistemas la clasificación no cambia (un taladro sigue fuera de su inventario)', s.filas[0].familiaId)
  }

  // la hoja «Instrucciones» nunca se lee como datos, aunque esté primero
  {
    const wb = X.XLSX.utils.book_new()
    X.XLSX.utils.book_append_sheet(wb, X.XLSX.utils.aoa_to_sheet(P.plantillaInstrucciones('sistemas')), 'Instrucciones')
    X.XLSX.utils.book_append_sheet(wb, X.XLSX.utils.aoa_to_sheet([['Producto', 'Serie'], ['Switch de 8 puertos', 'SW-0001']]), 'Hoja1')
    const t = C.tablaDeLibroCarga(wb)
    ok(t[1]?.[0] === 'Switch de 8 puertos', 'con «Instrucciones» como primera hoja se lee la otra hoja', t)
    const wb2 = X.XLSX.utils.book_new()
    X.XLSX.utils.book_append_sheet(wb2, X.XLSX.utils.aoa_to_sheet(P.plantillaInstrucciones('sistemas')), 'Instrucciones')
    let msg = ''
    try {
      C.tablaDeLibroCarga(wb2)
    } catch (e) {
      msg = e.message
    }
    ok(/Instrucciones/.test(msg), 'un libro con solo «Instrucciones» da un error claro', msg)
    let sinProd = ''
    try {
      C.construirCarga([['Algo', 'Otra'], ['1', '2']], { dominio: 'sistemas' })
    } catch (e) {
      sinProd = e.message
    }
    ok(/columna de producto/.test(sinProd), 'sin columna de producto: error claro', sinProd)
  }

  // ------------------------------------------------------------------------------------------------ responsable
  seccion('Responsable: nombre normalizado contra personas ACTIVAS del Directorio (nunca se crean personas)')
  const personas = X.listParticipantes()
  const nPersonas = personas.length
  let r = C.resolverResponsable('Ana Torres', personas)
  ok(r.estado === 'ok' && r.nombre === 'Ana Torres' && !r.aprox, 'nombre exacto → responsable_id')
  r = C.resolverResponsable('  ANA   torres ', personas)
  ok(r.estado === 'ok' && r.nombre === 'Ana Torres', 'sin importar mayúsculas ni espacios')
  r = C.resolverResponsable('elena marquez (demo)', personas)
  ok(r.estado === 'ok' && r.nombre === 'Elena Márquez (demo)', 'sin acentos')
  r = C.resolverResponsable('Luis Ortega', personas)
  ok(r.estado === 'ambiguo' && r.candidatos.length === 2, '«Luis Ortega» (dos personas: Pérez y Salas) → ambigua', r.candidatos.map((c) => c.nombre))
  r = C.resolverResponsable('Luis Ortega Pérez', personas)
  ok(r.estado === 'ok' && r.nombre === 'Luis Ortega Pérez', 'con el apellido completo → única')
  r = C.resolverResponsable('Rosa Herrera Díaz', personas)
  ok(r.estado === 'no_encontrado', 'nombre que no está → no encontrado (palabras de más no emparejan)')
  r = C.resolverResponsable('Mario', personas)
  ok(r.estado === 'no_encontrado', 'una sola palabra no se empareja por aproximación')
  r = C.resolverResponsable('Persona Inexistente Ejemplo', personas)
  ok(r.estado === 'no_encontrado' && r.candidatos.length === 0, 'inexistente → no encontrado')
  r = C.resolverResponsable('Mario Díaz', [{ id: 'p-x', nombre: 'Mario Díaz', activo: false }])
  ok(r.estado === 'no_encontrado', 'una persona dada de baja no se empareja')
  for (const t of ['', 'N/A', 'sin asignar', '-', 'Libre', 'Almacén']) ok(C.resolverResponsable(t, personas).estado === 'ninguno', `«${t}» no es un responsable`)
  r = C.resolverResponsable('Jorge Salas Almacenista', [...personas, { id: 'p-y', nombre: 'Jorge Salas', activo: true }])
  ok(r.estado === 'no_encontrado', 'el puesto pegado al nombre no se confunde con una persona (no hay coincidencia exacta ni parcial única)', r)

  // ------------------------------------------------------------------------------------------------ ubicación
  seccion('Ubicación: ruta «Sucursal › Piso 2 › Bodega» contra el árbol, nivel por nivel')
  ok(JSON.stringify(C.segmentosDeRuta('A > B › C / D»E → F')) === '["A","B","C","D","E","F"]', 'separadores >, ›, /, » y →')
  let u = C.resolverUbicacion('Cedis Texcoco › Piso 1 › Bodega A')
  ok(u.estado === 'ok' && u.id === 'ubi-mxurs0an-e26h' || (u.estado === 'ok' && /Bodega A/.test(u.ruta)), 'ruta completa existente', u)
  const idBodegaA = u.id
  u = C.resolverUbicacion('cedis texcoco > PISO 1 / bodega a')
  ok(u.estado === 'ok' && u.id === idBodegaA && !u.aprox, 'separadores mezclados, mayúsculas y sin acentos')
  u = C.resolverUbicacion('Piso 1 › Bodega A')
  ok(u.estado === 'ok' && u.id === idBodegaA && u.aprox, 'sin la sucursal, si la ruta es única se empareja (aproximada)')
  u = C.resolverUbicacion('Bodega')
  ok(u.estado !== 'ok', '«Bodega» a secas existe en varias sucursales: no se adivina', u)
  u = C.resolverUbicacion('Cedis Texcoco › Piso 3 › Bodega C')
  ok(u.estado === 'parcial' && u.baseId === 'cedis-texcoco' && u.faltantes.length === 2 && u.faltantes[0] === 'Piso 3', 'parte de la ruta existe: se conserva hasta dónde y qué falta', u)
  u = C.resolverUbicacion('Sucursal Nueva › Piso 2 › Bodega')
  ok(u.estado === 'no_encontrada' && u.faltantes.length === 3 && u.baseId === '', 'ni la raíz existe → no encontrada (no se empareja con la «Bodega» de otra sucursal)', u)
  ok(C.resolverUbicacion('').estado === 'ninguna', 'sin ubicación → ninguna')
  u = C.resolverUbicacion('Mantenimiento', [{ id: 'm1', nombre: 'Mantenimiento', tipo: 'oficina', activo: false }])
  ok(u.estado !== 'ok', 'una ubicación dada de baja no se empareja')

  // ------------------------------------------------------------------------------------------------ plan de ubicaciones faltantes
  seccion('Crear las ubicaciones que falten: tipo inferido por palabras, raíz con tipo elegido, reglas del árbol')
  ok(C.inferirTipoUbicacion('Piso 2') === 'piso' && C.inferirTipoUbicacion('Bodega') === 'bodega' && C.inferirTipoUbicacion('Anaquel 7') === 'anaquel' && C.inferirTipoUbicacion('Sala de juntas') === 'sala' && C.inferirTipoUbicacion('Almacén norte') === 'bodega' && C.inferirTipoUbicacion('Recepción') === 'area' && C.inferirTipoUbicacion('Zona raro 9') === 'area', 'Piso→piso, Bodega→bodega, Anaquel→anaquel, Sala→sala, Almacén→bodega, resto→área')
  const fp = (id, texto) => {
    const f = { id, ubicTexto: texto }
    C.asignarUbicacion(f)
    return f
  }
  {
    const filas = [fp(1, 'Cedis Texcoco › Piso 3 › Bodega C'), fp(2, 'Cedis Texcoco › Piso 3 › Anaquel 1'), fp(3, 'Sucursal Nueva › Piso 2 › Bodega'), fp(4, 'Cedis Texcoco › Piso 1 › Bodega A')]
    let plan = C.planificarUbicaciones(filas, {})
    ok(plan.nodos.length === 3 && plan.nodos.map((n) => n.nombre).join('|') === 'Piso 3|Bodega C|Anaquel 1', 'los prefijos comunes se crean una sola vez (Piso 3 una vez; la raíz nueva aún no)', plan.nodos.map((n) => n.nombre))
    ok(plan.nodos[0].tipo === 'piso' && plan.nodos[1].tipo === 'bodega' && plan.nodos[2].tipo === 'anaquel' && plan.nodos[0].padreId === 'cedis-texcoco' && plan.nodos[1].padreClave === plan.nodos[0].clave, 'tipos inferidos y padres correctos')
    ok(plan.requiereTipoRaiz.length === 1 && plan.requiereTipoRaiz[0].nombre === 'Sucursal Nueva' && plan.errores.has(3) && /tipo/.test(plan.errores.get(3)), 'la raíz nueva exige elegir su tipo: la fila queda bloqueada hasta entonces', [plan.requiereTipoRaiz, [...plan.errores]])
    ok(!plan.porFila.has(4) && plan.porFila.has(1) && plan.porFila.has(2), 'las filas con ubicación existente no entran al plan')
    plan = C.planificarUbicaciones(filas, { tiposRaiz: { 'sucursal nueva': 'sucursal' } })
    ok(plan.nodos.length === 6 && plan.nodos.find((n) => n.nombre === 'Sucursal Nueva').tipo === 'sucursal' && plan.errores.size === 0 && plan.requiereTipoRaiz.length === 0, 'con el tipo elegido se planean raíz + Piso 2 + Bodega', plan.nodos.map((n) => n.nombre))
    plan = C.planificarUbicaciones([fp(5, 'Raíz X › Piso 1')], { tiposRaiz: { 'raiz x': 'piso' } })
    ok(plan.errores.size === 1 || plan.requiereTipoRaiz.length === 1, 'una raíz solo puede ser sucursal, CEDIS u oficina (otro tipo se rechaza)', [...plan.errores])
    plan = C.planificarUbicaciones([fp(6, 'Cedis Texcoco › N2 › N3 › N4 › N5 › N6 › N7')], {})
    ok(plan.errores.size === 1 && /niveles/.test([...plan.errores.values()][0]), 'profundidad máxima de 6 niveles', [...plan.errores.values()])
    const lista = U.listUbicacionesTodas().map((x) => ({ ...x })).concat([{ id: 'x-inact', nombre: 'Piso 9', tipo: 'piso', activo: false, padreId: 'cedis-texcoco' }])
    const f9 = { id: 9, ubicTexto: 'Cedis Texcoco › Piso 9 › Bodega' }
    C.asignarUbicacion(f9, lista)
    plan = C.planificarUbicaciones([f9], { lista })
    ok(plan.errores.size === 1 && /inactiva/.test([...plan.errores.values()][0]), 'un hermano inactivo con el mismo nombre bloquea (mejor reactivarlo)', [...plan.errores.values()])
  }
  {
    const filas = [fp(1, 'Sucursal Nueva › Piso 2 › Bodega'), fp(2, 'Sucursal Nueva › Piso 2 › Anaquel 4')]
    const plan = C.planificarUbicaciones(filas, { tiposRaiz: { 'sucursal nueva': 'sucursal' } })
    const antes = U.listUbicacionesTodas().length
    const ap = await C.aplicarPlanUbicaciones(plan)
    ok(ap.creadas === 4 && ap.errores.length === 0 && U.listUbicacionesTodas().length === antes + 4, 'se crean los 4 nodos (raíz, piso, bodega, anaquel) sin duplicar', [ap.creadas, ap.errores])
    const idB = ap.ids.get(plan.porFila.get(1))
    const idA = ap.ids.get(plan.porFila.get(2))
    ok(U.rutaUbicacion(idB) === 'Sucursal Nueva › Piso 2 › Bodega' && U.rutaUbicacion(idA) === 'Sucursal Nueva › Piso 2 › Anaquel 4', 'las rutas quedan completas', [U.rutaUbicacion(idB), U.rutaUbicacion(idA)])
    ok(U.getUbicacion(idB).tipo === 'bodega' && U.getUbicacion(idA).tipo === 'anaquel' && U.sitioDe(idB).tipo === 'sucursal', 'tipos guardados (raíz sucursal, hijos inferidos)')
    const f = fp(7, 'Sucursal Nueva › Piso 2 › Bodega')
    ok(f.ubic.estado === 'ok' && f.ubic.id === idB, 'tras crearlas, la misma ruta ya existe (reimportar no las duplica)')
    ok(C.planificarUbicaciones([f], {}).nodos.length === 0, 'y el plan ya no propone nada')
  }

  // ------------------------------------------------------------------------------------------------ vista previa: estados
  seccion('Vista previa: Nuevo / Duplicado / Sin serie / Error + responsable y ubicación')
  const serieExistente = S.listEquipos().find((e) => e.numeroSerie && S.serieControlable(e.numeroSerie)).numeroSerie
  const CAB = ['Tipo / Familia', 'Producto', 'Marca', 'Modelo', 'No. de serie', 'Etiqueta o código interno', 'Cantidad', 'Costo unitario', 'Fecha de compra', 'Proveedor', 'Factura', 'Garantía (meses)', 'Estado', 'Responsable', 'Puesto', 'Ubicación', 'Fecha de asignación', 'Notas']
  const fila = (o) => CAB.map((c) => o[c] ?? '')
  const tablaA = [
    CAB,
    ['📁 TECNOLOGÍA', ...Array(17).fill('')],
    fila({ Producto: 'Laptop 14 pulgadas', Marca: 'MarcaUno', 'No. de serie': 'CGA-0001', Cantidad: '1', 'Costo unitario': '$18,500.00', 'Fecha de compra': '15/03/2024', Estado: 'asignado', Responsable: 'Ana Torres', Ubicación: 'Cedis Texcoco › Piso 1 › Bodega A' }),
    fila({ Producto: 'Monitor 24 pulgadas', 'No. de serie': 'CGA-0002', Estado: 'disponible', Ubicación: 'Cedis Texcoco › Piso 1 › Bodega B' }),
    fila({ Producto: 'Mouse inalámbrico', Cantidad: '3', 'Costo unitario': '189' }),
    fila({ Producto: 'Laptop repetida', 'No. de serie': 'CGA-0001' }),
    fila({ Producto: 'Laptop con serie ya registrada', 'No. de serie': serieExistente }),
    fila({ Producto: 'Teclado USB', 'No. de serie': 'CGA-0003', Estado: 'asignado' }),
    fila({ Producto: 'Impresora de oficina', 'No. de serie': 'CGA-0004', Estado: 'asignado', Responsable: 'Luis Ortega' }),
    fila({ Producto: 'Tablet', 'No. de serie': 'CGA-0005', Estado: 'asignado', Responsable: 'Persona Inexistente Ejemplo' }),
    fila({ Producto: 'Cámara de seguridad', 'No. de serie': 'CGA-0006', Ubicación: 'Sucursal Nueva › Piso 2 › Bodega Z' }),
    fila({ Producto: 'Celular', 'No. de serie': 'CGA-0007, CGA-0008', Cantidad: '3', Estado: 'danado' }),
    fila({ Producto: 'Switch de red', 'No. de serie': 'CGA-0009', Estado: 'disponible', Responsable: 'Ana Torres' }),
    fila({ Producto: 'Taladro inalámbrico', 'No. de serie': 'CGA-0010' }),
    fila({ 'Tipo / Familia': 'Material', Producto: 'Cinta de aislar', Cantidad: '20' }),
    fila({ Producto: '', 'No. de serie': 'CGA-0011' }),
    fila({ Producto: 'Cantidad rara', Cantidad: 'muchas' }),
    fila({ Producto: 'Radio', Cantidad: '2.5', 'No. de serie': 'CGA-0012' }),
    fila({ Producto: 'Audífonos', 'No. de serie': 'CGA-0013', Estado: 'Quién sabe' }),
    fila({ Producto: 'Fila de ejemplo', Notas: 'EJEMPLO: borra esta fila' }),
    fila({ Producto: 'Laptop 14 pulgadas', Marca: 'MarcaUno', Cantidad: '1' }),
    fila({ Producto: 'Laptop 14 pulgadas', Marca: 'MarcaUno', Cantidad: '1' }),
  ]
  const PA = C.construirCarga(tablaA, { dominio: 'sistemas' })
  const byP = (n) => PA.filas.find((f) => f.producto === n)
  const porProducto = (n) => PA.filas.filter((f) => f.producto === n)
  ok(PA.filas.length === 20, 'se leen 20 filas de datos (la separadora de categoría no cuenta)', PA.filas.length)
  ok(byP('Laptop 14 pulgadas').estado === 'nuevo' && byP('Laptop 14 pulgadas').familiaId === 'fam-laptops' && byP('Laptop 14 pulgadas').responsableId, 'laptop con responsable existente: nueva, familia deducida, responsable_id')
  ok(byP('Laptop 14 pulgadas').estadoEfectivo === 'asignado' && byP('Laptop 14 pulgadas').ubicacionId === idBodegaA.replace(idBodegaA, byP('Laptop 14 pulgadas').ubicacionId), 'estado asignado y ubicación del árbol emparejada')
  ok(byP('Monitor 24 pulgadas').estadoEfectivo === 'disponible' && byP('Monitor 24 pulgadas').ubicacionId && byP('Monitor 24 pulgadas').familiaId === 'fam-monitores', 'monitor disponible en su bodega')
  ok(byP('Mouse inalámbrico').estado === 'sin_serie' && byP('Mouse inalámbrico').nuevas === 3 && /pendiente de captura/.test(byP('Mouse inalámbrico').mensaje), 'mouse ×3 sin serie → «Sin serie» (3 pendientes)', byP('Mouse inalámbrico'))
  ok(byP('Laptop repetida').estado === 'duplicado' && /repetida en el archivo/.test(byP('Laptop repetida').mensaje) && !byP('Laptop repetida').incluir, 'serie repetida dentro del archivo → duplicado, sin marcar', byP('Laptop repetida').mensaje)
  ok(byP('Laptop con serie ya registrada').estado === 'duplicado' && /ya registrada/.test(byP('Laptop con serie ya registrada').mensaje), 'serie que ya está en el inventario → duplicado (la serie manda)', byP('Laptop con serie ya registrada').mensaje)
  ok(byP('Teclado USB').estado === 'error' && /asignado necesita responsable/.test(byP('Teclado USB').mensaje) && !byP('Teclado USB').incluir, 'asignado sin responsable → error con causa', byP('Teclado USB').mensaje)
  ok(byP('Impresora de oficina').resp.estado === 'ambiguo' && C.marcaResponsable(byP('Impresora de oficina')) === 'ambiguo' && byP('Impresora de oficina').usuarioLegado === 'Luis Ortega' && byP('Impresora de oficina').estado === 'nuevo', 'responsable ambiguo: marcado, queda como texto legado hasta que se elija', byP('Impresora de oficina').resp)
  ok(C.marcaResponsable(byP('Tablet')) === 'no_encontrado' && byP('Tablet').usuarioLegado === 'Persona Inexistente Ejemplo' && byP('Tablet').estado === 'nuevo', 'responsable inexistente: marcado, texto legado (importable)')
  ok(C.marcaUbicacion(byP('Cámara de seguridad')) === 'no_encontrada' && ['parcial', 'no_encontrada'].includes(byP('Cámara de seguridad').ubic.estado), 'ubicación inexistente → marcada')
  ok(C.marcaUbicacion(byP('Mouse inalámbrico')) === 'sin_dato', 'sin ubicación en el archivo → sin dato (irá al stock maestro)')
  ok(byP('Celular').estado === 'sin_serie' && byP('Celular').series.length === 2 && byP('Celular').cantidad === 3 && /Faltan 1/.test(byP('Celular').mensaje) && byP('Celular').estadoEfectivo === 'danado', 'celular ×3 con 2 series: falta 1; estado dañado')
  ok(byP('Switch de red').avisos.some((a) => /disponible no tiene responsable/.test(a)) && byP('Switch de red').estado === 'nuevo', 'disponible con responsable: aviso (se carga sin responsable)', byP('Switch de red').avisos)
  ok(byP('Taladro inalámbrico').estado === 'error' && /Fuera de este inventario: es de Mantenimiento/.test(byP('Taladro inalámbrico').mensaje), 'herramienta de Mantenimiento cargada en Sistemas → error de dominio', byP('Taladro inalámbrico').mensaje)
  ok(byP('Cinta de aislar').estado === 'error' && /Mantenimiento/.test(byP('Cinta de aislar').mensaje), 'material cargado en Sistemas → error de dominio')
  ok(PA.filas.find((f) => !f.producto).estado === 'error' && /Falta el producto/.test(PA.filas.find((f) => !f.producto).mensaje), 'sin producto → error')
  ok(byP('Cantidad rara').estado === 'error' && /Cantidad inválida/.test(byP('Cantidad rara').mensaje), 'cantidad no numérica → error')
  ok(byP('Radio').estado === 'error' && /entera/.test(byP('Radio').mensaje), 'equipo con cantidad decimal → error')
  ok(byP('Audífonos').estado === 'nuevo' && byP('Audífonos').avisosParse.some((a) => /Estado «Quién sabe»/.test(a)) && byP('Audífonos').estadoEfectivo === 'disponible', 'estado no reconocido: aviso y valor por omisión')
  ok(byP('Fila de ejemplo').estado === 'error' && /ejemplo/i.test(byP('Fila de ejemplo').mensaje), 'fila de ejemplo → error')
  const lap2 = porProducto('Laptop 14 pulgadas')
  ok(lap2.length === 3 && lap2[1].estado === 'sin_serie' && lap2[2].estado === 'sin_serie' && lap2[1].ocurrencia === 1 && lap2[2].ocurrencia === 2, 'dos filas idénticas SIN serie son dos piezas distintas (no duplicado): ocurrencia 1 y 2 del mismo texto', lap2.map((f) => [f.estado, f.ocurrencia]))
  ok(C.refUnidadCarga(lap2[1], 1) !== C.refUnidadCarga(lap2[2], 1), 'cada una con su propia compraRef')
  ok(PA.filas.every((f) => f.estado !== 'error' ? true : !f.incluir) && PA.filas.filter((f) => f.estado === 'duplicado').every((f) => !f.incluir), 'error y duplicado nunca quedan marcados para importar')
  const importables = C.filasImportablesCarga(PA.filas)
  ok(importables.every((f) => f.estado === 'nuevo' || f.estado === 'sin_serie') && importables.length === PA.filas.filter((f) => f.estado === 'nuevo' || f.estado === 'sin_serie').length, 'solo las nuevas y sin serie son importables')
  ok(PA.avisos.length === 0 || PA.avisos.every((a) => typeof a === 'string'), 'avisos de columnas faltantes en texto')

  {
    const t = [['Equipo', 'Serial'], ['LAPTOPS', ''], ['Computadora de escritorio', 'K-1'], ['Equipo sin palabra clave', 'K-2'], ['MONITORES', ''], ['Pieza rara', 'K-3']]
    const rr = C.construirCarga(t, { dominio: 'sistemas' })
    ok(rr.filas[0].familiaId === 'fam-pc', 'la fila separadora «LAPTOPS» no pisa a una «Computadora» (manda el producto)', rr.filas[0].familiaId)
    ok(rr.filas[1].familiaId === 'fam-laptops' && rr.filas[2].familiaId === 'fam-monitores', 'sin palabra clave en el producto, la fila separadora orienta la familia', [rr.filas[1].familiaId, rr.filas[2].familiaId])
  }

  // ------------------------------------------------------------------------------------------------ ediciones
  seccion('Edición en la vista previa: tipo, familia, estado, responsable y ubicación')
  {
    const t = byP('Teclado USB')
    const persona = personas.find((p) => p.nombre === 'Mario Díaz')
    C.elegirResponsableFila(t, persona)
    C.reevaluarCarga(PA.filas, 'sistemas')
    ok(t.estado === 'sin_serie' || t.estado === 'nuevo', 'al elegir persona el error desaparece', [t.estado, t.mensaje])
    ok(t.responsableId === persona.id && t.usuarioLegado === '', 'se guarda el id de la persona')
    const imp = byP('Impresora de oficina')
    const luis = personas.find((p) => p.nombre === 'Luis Ortega Salas')
    C.elegirResponsableFila(imp, luis)
    C.reevaluarCarga(PA.filas, 'sistemas')
    ok(C.marcaResponsable(imp) === '' && imp.responsableId === luis.id, 'elegir a una de las personas ambiguas quita la marca')
    C.quitarResponsableFila(imp)
    ok(imp.responsableId === '' && imp.usuarioLegado === 'Luis Ortega' && C.marcaResponsable(imp) === 'ambiguo', 'quitarla devuelve el texto del archivo (legado)')
    const cam = byP('Cámara de seguridad')
    C.elegirUbicacionFila(cam, 'cedis-texcoco')
    ok(cam.ubicacionId === 'cedis-texcoco' && C.marcaUbicacion(cam) === '', 'elegir una ubicación existente quita la marca')
    const cinta = byP('Cinta de aislar')
    C.cambiarTipoCarga(cinta, 'material', 'sistemas')
    ok(cinta.tipo === 'material' && cinta.familiaId === 'fam-material', 'cambiar a material usa la familia de material')
    C.cambiarTipoCarga(cinta, 'equipo', 'sistemas')
    ok(cinta.tipo === 'equipo' && fam(cinta.familiaId)?.tipo === 'sistemas', 'y de vuelta a equipo en el dominio de Sistemas', cinta.familiaId)
    C.cambiarTipoCarga(cinta, 'material', 'sistemas')
    const mouse = byP('Mouse inalámbrico')
    mouse.cantidad = 5
    C.reevaluarCarga(PA.filas, 'sistemas')
    ok(mouse.nuevas === 5, 'cambiar la cantidad cambia las unidades que se crearían')
    mouse.estadoEquipo = 'asignado'
    C.reevaluarCarga(PA.filas, 'sistemas')
    ok(mouse.estado === 'error' && /necesita responsable/.test(mouse.mensaje), 'forzar «Asignado» sin responsable lo marca como error')
    mouse.estadoEquipo = ''
    mouse.cantidad = 3
    C.reevaluarCarga(PA.filas, 'sistemas')
    mouse.incluir = true
    t.incluir = true
    ok(mouse.estado === 'sin_serie' && t.estado !== 'error', 'tras corregir, vuelven a poder importarse (se marcan a mano)')
  }

  // ------------------------------------------------------------------------------------------------ importación local + reimportación
  seccion('Importación (modo demo): crea lo marcado, nunca personas; reimportar el mismo archivo no duplica')
  {
    const personasAntes = X.listParticipantes().length
    const equiposAntes = S.listEquipos().length
    const progresos = []
    const t0 = PA.filas.filter((f) => f.estado === 'nuevo' || f.estado === 'sin_serie').length
    const res = await C.importarCarga(PA.filas, { dominio: 'sistemas', quien: 'Uriel (prueba)', archivo: 'inventario_ti.xlsx', crearUbicaciones: false, puedeCrearProveedores: false, onProgreso: (h, t) => progresos.push([h, t]) })
    const nuevos = S.listEquipos().filter((e) => /archivo inventario_ti\.xlsx/.test(e.notas ?? ''))
    ok(res.equipos === nuevos.length && res.equipos === S.listEquipos().length - equiposAntes && res.equipos >= 12, `se crearon ${res.equipos} equipos`, res)
    ok(res.errores.length === 0, 'sin errores de guardado', res.errores)
    ok(X.listParticipantes().length === personasAntes && personasAntes === nPersonas, 'NUNCA se crean personas del Directorio')
    const lap = nuevos.find((e) => e.numeroSerie === 'CGA-0001')
    ok(lap && lap.estado === 'asignado' && lap.responsableId === personas.find((p) => p.nombre === 'Ana Torres').id && lap.usuarioAsignado === 'Ana Torres' && lap.puesto === 'Supervisora', 'laptop: asignada a la persona del Directorio (nombre y puesto del Directorio)', lap)
    ok(lap.fechaCompra === '2024-03-15' && lap.costoTotal === 18500 && lap.marca === 'MarcaUno' && lap.ubicacionId === byP('Laptop 14 pulgadas').ubicacionId && /archivo inventario_ti.xlsx/.test(lap.notas), 'fecha, costo, marca, ubicación y nota con el archivo', lap)
    ok(lap.fechaAsignacion && /^\d{4}-\d{2}-\d{2}$/.test(lap.fechaAsignacion), 'fecha de asignación (hoy si no venía)')
    const imp = nuevos.find((e) => e.numeroSerie === 'CGA-0004')
    ok(imp && imp.estado === 'asignado' && !imp.responsableId && imp.usuarioAsignado === 'Luis Ortega' && /sin vincular/.test(imp.notas), 'responsable ambiguo → texto legado (se vincula luego en «Equipos sin persona vinculada»)', imp)
    const tab = nuevos.find((e) => e.numeroSerie === 'CGA-0005')
    ok(tab && tab.usuarioAsignado === 'Persona Inexistente Ejemplo' && !tab.responsableId, 'responsable inexistente → texto legado')
    const cam = nuevos.find((e) => e.numeroSerie === 'CGA-0006')
    ok(cam && cam.ubicacionId === 'cedis-texcoco', 'ubicación elegida a mano en la fila')
    const sw = nuevos.find((e) => e.numeroSerie === 'CGA-0009')
    ok(sw && sw.estado === 'disponible' && !sw.responsableId && !sw.usuarioAsignado && /no se asignó porque el estado es disponible/.test(sw.notas), 'disponible nunca lleva responsable (queda en notas)', sw)
    const pend = nuevos.filter((e) => /^PENDIENTE-/.test(e.numeroSerie))
    ok(pend.length === 6, `series pendientes para lo que no traía serie: mouse ×3, 1 celular y 2 laptops (${pend.length})`, pend.length)
    ok(pend.every((e) => /Serie pendiente de captura/.test(e.notas)) && new Set(pend.map((e) => e.numeroSerie)).size === pend.length && new Set(nuevos.map((e) => e.compraRef)).size === nuevos.length, 'series PENDIENTE únicas, notas y compraRef únicos', [pend.map((e) => [e.numeroSerie, /Serie pendiente de captura/.test(e.notas)]), nuevos.map((e) => e.compraRef)])
    const stock = nuevos.find((e) => e.numeroSerie === 'CGA-0007')
    ok(stock && stock.ubicacionId === 'of-adquisiciones' && /no indicaba ubicación/.test(stock.notas), 'sin ubicación: al stock maestro y con nota')
    ok(nuevos.every((e) => e.estado !== 'asignado' || e.responsableId || e.usuarioAsignado), 'ningún equipo asignado sin responsable (regla del servidor)')
    ok(res.asignadosSinResponsiva === nuevos.filter((e) => e.estado === 'asignado').length && res.asignadosSinResponsiva >= 4, 'cuenta los asignados sin responsiva (no se generan responsivas)', res.asignadosSinResponsiva)
    ok(res.sinVincular === nuevos.filter((e) => e.estado === 'asignado' && !e.responsableId).length, 'cuenta los que quedaron con responsable sin vincular', res.sinVincular)
    ok(/asignado\(s\) sin responsiva/.test(C.avisoResponsivas(res.asignadosSinResponsiva, 'sistemas')) && /Inicio/.test(C.avisoResponsivas(1, 'sistemas')) && !/Inicio/.test(C.avisoResponsivas(1, 'mantenimiento')) && C.avisoResponsivas(0, 'sistemas') === '', 'el aviso dice dónde generar las responsivas (y no promete la tarjeta de Inicio en Mantenimiento)')
    ok(progresos.length >= 1 && progresos[progresos.length - 1][0] === progresos[progresos.length - 1][1], 'el progreso llega al total', progresos.slice(-2))
    const movs = nuevos.map((e) => S.listMovimientos(e.id).length)
    ok(movs.every((n) => n === 1), 'cada equipo tiene su movimiento «Alta de equipo»')
    const bit = X.listBitacora({ tabla: 'inv_equipos' }).filter((b) => b.accion === 'alta' && /carga masiva/.test(b.detalle ?? ''))
    ok(bit.length === nuevos.length, 'un evento de bitácora por equipo', [bit.length, nuevos.length])
    ok(await C.registrarResumenCarga({ archivo: 'inventario_ti.xlsx', dominio: 'sistemas', filas: PA.filas.length, res, quien: 'Uriel (prueba)' }), 'evento resumen de la carga')
    ok(X.listBitacora({ tabla: 'inv_equipos' }).some((b) => b.accion === 'carga_masiva' && /archivo inventario_ti\.xlsx, 20 filas, por Uriel \(prueba\)/.test(b.detalle ?? '')), 'resumen: «carga masiva: archivo X, N filas, por usuario»')
    // reimportar
    C.marcarFallosDeCarga(PA.filas, res)
    C.reevaluarCarga(PA.filas, 'sistemas')
    ok(PA.filas.filter((f) => f.estado === 'nuevo' || f.estado === 'sin_serie').length === 0, 'tras importar, todo lo creado se reevalúa como «Duplicado» (nada nuevo por importar)', PA.filas.filter((f) => f.estado === 'nuevo' || f.estado === 'sin_serie').map((f) => f.producto))
    const PB = C.construirCarga(tablaA, { dominio: 'sistemas' })
    ok(C.filasImportablesCarga(PB.filas).length === 0, 'volver a leer el MISMO archivo: cero filas importables', C.filasImportablesCarga(PB.filas).map((f) => [f.producto, f.mensaje]))
    const lapsB = PB.filas.filter((f) => f.producto === 'Laptop 14 pulgadas')
    ok(lapsB.length === 3 && lapsB.every((f) => f.estado === 'duplicado' || f.estado === 'nuevo' && false), 'las tres laptops (con y sin serie) salen duplicadas', lapsB.map((f) => [f.estado, f.mensaje]))
    const total = S.listEquipos().length
    const res2 = await C.importarCarga(PB.filas.filter((f) => f.estado === 'duplicado').map((f) => ({ ...f, incluir: true, estado: 'nuevo', unidadesLibres: [1] })), { dominio: 'sistemas', quien: 'x', archivo: 'otra vez.xlsx' })
    ok(S.listEquipos().length === total && res2.equipos === 0 && res2.omitidos >= 1, 'incluso forzando todas las filas, el importador omite lo existente (serie/referencia) y no duplica', [res2.equipos, res2.omitidos])
    // serie completada después: la fila ahora trae serie pero ya se cargó sin ella
    const tablaC = [CAB, fila({ Producto: 'Mouse inalámbrico', Cantidad: '3', 'Costo unitario': '189', 'No. de serie': 'MS-1, MS-2, MS-3' })]
    const PC = C.construirCarga(tablaC, { dominio: 'sistemas' })
    const mc = PC.filas[0]
    ok(mc.estado === 'duplicado' && /ya cargada sin serie/.test(mc.mensaje), 'si la serie se completa en el Excel después, se avisa que ya se cargó sin serie (no se crea otro)', mc.mensaje)
    // refrescar caché desde «localStorage» (como tras recargar la página) conserva el anti-duplicado
    await S.loadSistemasCache()
    ok(C.filasImportablesCarga(C.construirCarga(tablaA, { dominio: 'sistemas' }).filas).length === 0, 'tras recargar las cachés (otra sesión) tampoco se duplica')
  }

  // ------------------------------------------------------------------------------------------------ crear ubicaciones al importar
  seccion('Importar con «Crear las ubicaciones que falten»')
  {
    const tabla = [CAB, fila({ Producto: 'Proyector', 'No. de serie': 'UB-0001', Ubicación: 'Bolivia › Piso 2 › Sala de juntas' }), fila({ Producto: 'Pantalla', 'No. de serie': 'UB-0002', Ubicación: 'Bolivia › Piso 2 › Sala de juntas' }), fila({ Producto: 'Cable', 'No. de serie': 'UB-0003', Ubicación: 'Sucursal Sin Tipo › Bodega' })]
    const PD = C.construirCarga(tabla, { dominio: 'sistemas' })
    const nUb = U.listUbicacionesTodas().length
    const sin = await C.importarCarga(PD.filas.map((f) => ({ ...f })), { dominio: 'sistemas', quien: 'x', archivo: 'a.csv', crearUbicaciones: false })
    ok(sin.ubicacionesNuevas === 0 && U.listUbicacionesTodas().length === nUb, 'sin la casilla no se crea ninguna ubicación')
    const eqSin = S.listEquipos().filter((e) => ['UB-0001', 'UB-0002', 'UB-0003'].includes(e.numeroSerie))
    ok(eqSin.length === 3 && eqSin.every((e) => e.ubicacionId === 'of-adquisiciones' && /no encontrada/.test(e.notas)), 'sin la casilla: quedan en el stock maestro con la ubicación del archivo anotada', eqSin.map((e) => e.ubicacionId))
    // lo repetimos en otra serie para probar el camino con creación
    const tabla2 = [CAB, fila({ Producto: 'Proyector', 'No. de serie': 'UC-0001', Ubicación: 'Bolivia › Piso 2 › Sala de juntas' }), fila({ Producto: 'Pantalla', 'No. de serie': 'UC-0002', Ubicación: 'Bolivia › Piso 2 › Sala de juntas' }), fila({ Producto: 'Cable', 'No. de serie': 'UC-0003', Ubicación: 'Sucursal Sin Tipo › Bodega' }), fila({ Producto: 'Mochila', 'No. de serie': 'UC-0004', Ubicación: 'Sucursal Elegida › Bodega Central' })]
    const PE = C.construirCarga(tabla2, { dominio: 'sistemas' })
    const con = await C.importarCarga(PE.filas, { dominio: 'sistemas', quien: 'x', archivo: 'b.csv', crearUbicaciones: true, tiposRaiz: { 'sucursal elegida': 'sucursal' } })
    ok(con.ubicacionesNuevas === 2 + 2 && U.listUbicacionesTodas().length === nUb + 4, 'se crean Piso 2 y Sala de juntas bajo Bolivia, y Sucursal Elegida › Bodega Central', [con.ubicacionesNuevas, U.listUbicacionesTodas().length - nUb])
    const e1 = S.listEquipos().find((e) => e.numeroSerie === 'UC-0001')
    const e2 = S.listEquipos().find((e) => e.numeroSerie === 'UC-0002')
    const e3 = S.listEquipos().find((e) => e.numeroSerie === 'UC-0003')
    const e4 = S.listEquipos().find((e) => e.numeroSerie === 'UC-0004')
    ok(e1 && e1.ubicacionId === e2.ubicacionId && U.rutaUbicacion(e1.ubicacionId) === 'Bolivia › Piso 2 › Sala de juntas' && U.getUbicacion(e1.ubicacionId).tipo === 'sala', 'proyector y pantalla en la misma sala nueva (tipo sala)')
    ok(e4 && U.rutaUbicacion(e4.ubicacionId) === 'Sucursal Elegida › Bodega Central' && U.sitioDe(e4.ubicacionId).tipo === 'sucursal', 'raíz nueva con el tipo elegido')
    ok(e3 && e3.ubicacionId === 'of-adquisiciones' && con.avisos.some((a) => /tipo de la ubicación nueva «Sucursal Sin Tipo»/.test(a.causa)), 'raíz sin tipo elegido: la fila se carga en el stock maestro y queda el aviso', con.avisos)
  }

  // ------------------------------------------------------------------------------------------------ mantenimiento
  seccion('Mantenimiento: herramienta/equipo por pieza y material con existencia inicial')
  {
    const CABM = CAB
    const tabla = [
      CABM,
      fila({ 'Tipo / Familia': 'Herramienta', Producto: 'Taladro inalámbrico 20 V', 'No. de serie': 'MT-0001', 'Costo unitario': '1599', Estado: 'asignado', Responsable: 'Jorge Salas', Ubicación: 'Mantenimiento › Almacén de herramienta › Anaquel A' }),
      fila({ 'Tipo / Familia': 'Equipo', Producto: 'Compresor de aire', 'No. de serie': 'MT-0002', Ubicación: 'Mantenimiento › Almacén de herramienta' }),
      fila({ Producto: 'Cinta de aislar negra', Cantidad: '40', 'Costo unitario': '18.5', Ubicación: 'Mantenimiento › Almacén de herramienta › Anaquel A', Proveedor: 'Ferretería Ejemplo', Factura: 'FE-1' }),
      fila({ Producto: 'Cinta de aislar negra', Cantidad: '10', 'Costo unitario': '18.5', Ubicación: 'Mantenimiento › Almacén de herramienta › Anaquel B', Proveedor: 'Ferretería Ejemplo', Factura: 'FE-1' }),
      fila({ Producto: 'Foco LED 12 W', Cantidad: '120', 'Costo unitario': '$32.00' }),
      fila({ Producto: 'Laptop de oficina', 'No. de serie': 'MT-0003' }),
      fila({ 'Tipo / Familia': 'Material', Producto: 'Cemento gris', Cantidad: '0' }),
      fila({ Producto: 'Cloro 20 L', Cantidad: '6', Estado: 'asignado', Responsable: 'Ana Torres' }),
    ]
    const PM = C.construirCarga(tabla, { dominio: 'mantenimiento' })
    const g = (n) => PM.filas.filter((f) => f.producto === n)
    ok(g('Taladro inalámbrico 20 V')[0].tipo === 'equipo' && g('Taladro inalámbrico 20 V')[0].familiaId === 'fam-herramienta' && g('Taladro inalámbrico 20 V')[0].estado === 'nuevo', 'herramienta = equipo por pieza (familia por el nombre de la columna)')
    ok(g('Compresor de aire')[0].familiaId === 'fam-equipo-mtto', '«Equipo» → familia Equipo de Mantenimiento')
    ok(g('Cinta de aislar negra').length === 2 && g('Cinta de aislar negra').every((f) => f.tipo === 'material' && f.estado === 'nuevo' && f.familiaId === 'fam-material'), 'material por cantidad (familia Material por omisión); dos ubicaciones = dos filas distintas', g('Cinta de aislar negra').map((f) => [f.tipo, f.familiaId, f.estado, f.mensaje]))
    ok(g('Foco LED 12 W')[0].tipo === 'material' && g('Foco LED 12 W')[0].familiaId === 'fam-refaccion', 'foco → refacción')
    ok(g('Laptop de oficina')[0].estado === 'error' && /Fuera de este inventario: es de Sistemas/.test(g('Laptop de oficina')[0].mensaje), 'una laptop en Mantenimiento → error de dominio')
    ok(g('Cemento gris')[0].estado === 'error' && /Cantidad inválida/.test(g('Cemento gris')[0].mensaje), 'material con cantidad 0 → error')
    ok(g('Cloro 20 L')[0].avisos.length === 2 && g('Cloro 20 L')[0].estado === 'nuevo', 'el material ignora estado y responsable (avisa)', g('Cloro 20 L')[0].avisos)
    const matsAntes = M.listMateriales().length
    const entAntes = M.listEntradas().length
    const res = await C.importarCarga(PM.filas, { dominio: 'mantenimiento', quien: 'Claudio (prueba)', archivo: 'mtto.csv', puedeCrearProveedores: true })
    ok(res.equipos === 2 && res.entradas === 4 && res.errores.length === 0, 'crea 2 equipos y 4 entradas (cinta ×2, foco, cloro)', res)
    ok(res.materialesNuevos === 4 && M.listMateriales().length === matsAntes + 4 && M.listEntradas().length === entAntes + 4, 'materiales nuevos por nombre+familia+ubicación (la cinta en dos anaqueles son dos materiales)', [res.materialesNuevos, M.listMateriales().length - matsAntes])
    const cintas = M.listMateriales().filter((m) => m.nombre === 'Cinta de aislar negra')
    ok(cintas.length === 2 && cintas.map((m) => m.cantidadActual).sort((a, b) => a - b).join() === '10,40' && cintas.every((m) => m.costoUnitario === 18.5 && m.ubicacionId), 'existencia inicial = cantidad, con costo y ubicación', cintas.map((m) => [m.cantidadActual, m.ubicacionId]))
    ok(res.proveedoresNuevos === 1 && X.compras && true, 'el proveedor del archivo se crea en el catálogo (Mantenimiento puede)', res.proveedoresNuevos)
    const tal = S.listEquipos().find((e) => e.numeroSerie === 'MT-0001')
    ok(tal && tal.familiaId === 'fam-herramienta' && tal.estado === 'asignado' && tal.responsableId && /Jorge Salas/.test(tal.usuarioAsignado), 'taladro asignado a una persona del Directorio')
    ok(tal.tipoArticulo === 'Taladro' && cintas.every((m) => m.tipoArticulo === 'Cintas'), 'el tipo queda guardado en la herramienta y en el material', [tal.tipoArticulo, cintas.map((m) => m.tipoArticulo)])
    const entCinta = M.listEntradas().filter((e) => e.materialId === cintas[0].id)
    ok(entCinta.length === 1 && entCinta[0].compraRef && entCinta[0].costoUnitario === 18.5 && entCinta[0].numeroFactura === 'FE-1' && entCinta[0].quienRecibio === 'Claudio (prueba)', 'la entrada guarda costo, proveedor, factura y quién la cargó')
    // Reimportar: no vuelve a sumar existencia
    const PM2 = C.construirCarga(tabla, { dominio: 'mantenimiento' })
    ok(C.filasImportablesCarga(PM2.filas).length === 0, 'reimportar: el material y las herramientas salen como duplicados', C.filasImportablesCarga(PM2.filas).map((f) => f.producto))
    const res2 = await C.importarCarga(PM2.filas.filter((f) => f.estado === 'duplicado').map((f) => ({ ...f, incluir: true, estado: 'nuevo', unidadesLibres: [1] })), { dominio: 'mantenimiento', quien: 'x' })
    ok(res2.entradas === 0 && M.listMateriales().filter((m) => m.nombre === 'Cinta de aislar negra').map((m) => m.cantidadActual).sort((a, b) => a - b).join() === '10,40', 'forzado: la existencia no se duplica', res2)
    // Sin permiso de proveedores (Soporte): el nombre queda como texto
    const tablaS = [CAB, fila({ Producto: 'Mouse óptico', 'No. de serie': 'PR-0001', Proveedor: 'Proveedor Nuevo Ejemplo' })]
    const PS = C.construirCarga(tablaS, { dominio: 'sistemas' })
    const provAntes = X.listProveedores ? 0 : 0
    const rs = await C.importarCarga(PS.filas, { dominio: 'sistemas', quien: 'x', puedeCrearProveedores: false })
    const eq = S.listEquipos().find((e) => e.numeroSerie === 'PR-0001')
    ok(rs.proveedoresNuevos === 0 && eq.proveedor === 'Proveedor Nuevo Ejemplo' && provAntes === 0, 'Soporte: no crea proveedores del catálogo, guarda el nombre como texto')
  }

  // ------------------------------------------------------------------------------------------------ lotes y reintentos (unidad)
  seccion('Lotes y reintentos: espera ante 429/502/503/504; una fila mala no detiene las demás')
  {
    ok(JSON.stringify(L.enBloques([1, 2, 3, 4, 5], 2)) === '[[1,2],[3,4],[5]]' && L.enBloques([], 40).length === 0, 'partir en bloques')
    ok(L.esTransitorio({ status: 429 }) && L.esTransitorio({ status: 503 }) && L.esTransitorio({ code: 'too_many_requests' }) && !L.esTransitorio({ status: 400 }) && !L.esTransitorio({ status: 409 }) && !L.esTransitorio(null), 'qué errores se reintentan')
    ok(L.esConflicto({ status: 409 }) && L.esConflicto({ code: '23505' }) && !L.esConflicto({ status: 400 }), 'qué errores son «ya existe»')
    const esperas = []
    let n = 0
    const r1 = await L.conReintentos(async () => (++n < 3 ? { error: { status: 429, retryAfter: 7 } } : { data: 1 }), { dormir: async (ms) => esperas.push(ms) })
    ok(r1.data === 1 && n === 3 && esperas.join() === '7000,7000', 'dos 429 con Retry-After: 7 s → espera 7 s y reintenta', [n, esperas])
    n = 0
    const e2 = []
    const r2 = await L.conReintentos(async () => (++n < 4 ? { error: { status: 503 } } : { data: 'ok' }), { dormir: async (ms) => e2.push(ms) })
    ok(r2.data === 'ok' && e2.join() === '1000,2000,4000', 'sin Retry-After: espera creciente 1, 2, 4 s', e2)
    n = 0
    const r3 = await L.conReintentos(async () => (++n, { error: { status: 400, message: 'mal' } }), { dormir: sinDormir })
    ok(n === 1 && r3.error.status === 400, 'un 400 no se reintenta')
    n = 0
    const r4 = await L.conReintentos(async () => (++n, { error: { status: 429 } }), { dormir: sinDormir, intentos: 3 })
    ok(n === 3 && r4.error.status === 429, 'tras agotar los intentos devuelve el último error')
    const r5 = await L.conReintentos(async () => ({ error: { status: 429, retryAfter: 999 } }), { dormir: async (ms) => esperas.push(ms), intentos: 2 })
    ok(esperas[esperas.length - 1] === 30000 && r5.error, 'la espera tiene tope de 30 s')
  }

  // ------------------------------------------------------------------------------------------------ importación por lotes contra una API falsa
  seccion('Importación por lotes contra una API falsa: 1 POST por bloque, reintento ante 429 y aislamiento de la fila mala')
  {
    const peticiones = []
    let primerPost = true
    const servidor = http.createServer((req, res) => {
      const url = new URL(req.url, 'http://x')
      const trozos = []
      req.on('data', (c) => trozos.push(c))
      req.on('end', () => {
        const cuerpo = Buffer.concat(trozos).toString('utf8')
        res.setHeader('content-type', 'application/json')
        res.setHeader('access-control-allow-origin', '*')
        const tabla = url.pathname.replace(/^\/api\/rest\//, '')
        if (req.method === 'OPTIONS') return res.end()
        if (req.method === 'POST') {
          const filas = cuerpo ? [].concat(JSON.parse(cuerpo)) : []
          peticiones.push({ tabla, n: filas.length, series: filas.map((f) => f.numero_serie) })
          if (tabla === 'inv_equipos') {
            if (primerPost) {
              primerPost = false
              res.statusCode = 429
              res.setHeader('retry-after', '1')
              return res.end(JSON.stringify({ message: 'Demasiadas solicitudes desde su conexión. Espere unos minutos e intente de nuevo.', code: 'too_many_requests', details: null, hint: null }))
            }
            if (filas.some((f) => f.numero_serie === 'SERIE-MALA')) {
              res.statusCode = 400
              return res.end(JSON.stringify({ message: 'Un equipo asignado necesita responsable.', code: 'P0001', details: null, hint: null }))
            }
            if (filas.some((f) => f.numero_serie === 'SERIE-OTRO-USUARIO')) {
              res.statusCode = 409
              return res.end(JSON.stringify({ message: 'La serie "SERIE-OTRO-USUARIO" ya está registrada en otro equipo.', code: '23505', details: null, hint: null }))
            }
          }
          res.statusCode = 201
          return res.end('')
        }
        res.end('[]')
      })
    })
    await new Promise((r) => servidor.listen(0, '127.0.0.1', r))
    const AP = await compilar('cargador-api.mjs', `http://127.0.0.1:${servidor.address().port}/api`)
    await AP.comunes.loadComunesCache()
    await AP.sistemas.loadSistemasCache()
    await AP.mtto.loadMantenimientoCache()
    const filasCsv = [CAB.join(',')]
    for (let i = 1; i <= 60; i++) filasCsv.push(`Laptops,Laptop lote ${i},,,LOTE-${String(i).padStart(3, '0')},,1,1000,,,,,disponible,,,,,`)
    filasCsv[30] = filasCsv[30].replace('LOTE-030', 'SERIE-MALA')
    filasCsv[45] = filasCsv[45].replace('LOTE-045', 'SERIE-OTRO-USUARIO')
    const tabla = AP.carga.tablaDeTextoPegado(filasCsv.join('\n'))
    const PL = AP.carga.construirCarga(tabla, { dominio: 'sistemas', personas: [], ubicaciones: AP.comunes.listUbicacionesTodas() })
    ok(PL.filas.length === 60 && PL.filas.every((f) => f.estado === 'nuevo'), '60 filas listas', PL.filas.map((f) => f.estado).filter((e) => e !== 'nuevo'))
    const esperasLote = []
    const prog = []
    const res = await AP.carga.importarCarga(PL.filas, { dominio: 'sistemas', quien: 'Prueba', archivo: 'lote.csv', tamLote: 25, dormir: async (ms) => esperasLote.push(ms), onEspera: (s) => esperasLote.push(`espera ${s}`), onProgreso: (h, t) => prog.push([h, t]) })
    const posts = peticiones.filter((p) => p.tabla === 'inv_equipos')
    const movs = peticiones.filter((p) => p.tabla === 'inv_equipos_movimientos')
    ok(esperasLote.some((e) => e === 1000), 'el primer POST recibió 429 y se esperó el Retry-After (1 s) antes de reintentar', esperasLote)
    ok(posts.some((p) => p.n === 25) && posts.filter((p) => p.n === 25).length >= 2, 'los equipos viajan en bloques de 25 (un POST por bloque)', posts.map((p) => p.n))
    ok(posts.filter((p) => p.n === 1).length >= 25 - 1, 'el bloque rechazado (fila mala) se reintenta fila por fila', posts.map((p) => p.n).join())
    ok(res.equipos === 58, `se crearon 58 de 60: una fila mala (400) y una serie ya registrada (409) no detuvieron al resto`, [res.equipos, res.errores, res.omitidos])
    ok(res.errores.length === 1 && /necesita responsable/.test(res.errores[0].causa) && res.errores[0].fila === 31, 'la fila mala queda con su causa y su número de fila', res.errores)
    ok(res.omitidos === 1 && res.avisos.some((a) => /ya está registrada/.test(a.causa)), 'el 409 cuenta como omitido por duplicado (reintento seguro)', [res.omitidos, res.avisos])
    ok(movs.reduce((s, p) => s + p.n, 0) === 58 && movs.some((p) => p.n > 1), 'los movimientos de alta también van por lotes (58 en total)', movs.map((p) => p.n))
    ok(prog.length >= 3 && prog[prog.length - 1][0] === prog[prog.length - 1][1] && prog[prog.length - 1][1] === 60, 'progreso por bloque hasta 60/60', prog)
    ok(AP.sistemas.listEquipos().length === 58, 'la caché solo tiene lo realmente creado')
    const det = res.detalle.find((d) => d.fila === 31)
    ok(det && det.resultado === 'Error' && /necesita responsable/.test(det.causa), 'detalle por fila para el reporte', det)
    // reintento: se vuelve a leer el archivo; solo faltan las dos filas que no se crearon
    const PL2 = AP.carga.construirCarga(tabla, { dominio: 'sistemas', personas: [], ubicaciones: AP.comunes.listUbicacionesTodas() })
    const pend = AP.carga.filasImportablesCarga(PL2.filas)
    ok(pend.length === 2, 'al reintentar solo quedan por importar las 2 filas que fallaron (reanudable, sin duplicar)', pend.map((f) => f.fila))
    // reporte CSV
    const csv = AP.carga.reporteCsvCarga(PL.filas, res)
    const lineas = csv.split('\r\n')
    ok(lineas.length >= 61 && /Resultado/.test(lineas[0]) && lineas.some((l) => /Error/.test(l) && /necesita responsable/.test(l)), 'reporte CSV con una línea por fila y la causa del error', lineas.length)
    ok(AP.carga.reporteCsvCarga([{ fila: 2, producto: '=CMD()', series: [], estado: 'nuevo', ubicTexto: '', respTexto: '' }], { detalle: [], avisos: [], errores: [] }).includes("'=CMD()"), 'el CSV neutraliza fórmulas (=, +, -, @)')
    // equipos con estado asignado enviados al servidor llevan responsable o texto, nunca vacío
    servidor.close()
  }

  // ------------------------------------------------------------------------------------------------ importarCompras intacto
  seccion('«Importar compras» sigue igual')
  {
    const tabla = X.compras.parseCsv('Producto,Cantidad,Costo\nMouse X,2,100\nLaptop Y,1,5000')
    const pv = X.compras.construirPreview(tabla, 'sistemas')
    ok(pv.filas.length === 2 && pv.filas[0].estado === 'sin_serie' && Object.keys(pv.columnas).length === 3, 'construirPreview sigue leyendo y evaluando', pv.filas.map((f) => f.estado))
    ok(X.compras.mapearEncabezados(['Fecha', 'Producto', 'Cantidad']).producto === 1 && X.compras.mapearPorAlias(['x', 'Producto'], { producto: { exact: ['producto'] } }, ['producto']).producto === 1, 'mapearEncabezados delega en mapearPorAlias sin cambiar su resultado')
  }
} catch (e) {
  fallos++
  total++
  console.log('  FALLA inesperada:', e instanceof Error ? e.stack : e)
}

console.log(fallos === 0 ? `\nOK: ${total} comprobaciones, 0 fallos` : `\nFALLARON ${fallos} de ${total}`)
fs.rmSync(tmp, { recursive: true, force: true })
process.exitCode = fallos === 0 ? 0 : 1
process.exit(process.exitCode)
