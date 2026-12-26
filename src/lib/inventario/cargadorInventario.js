import * as XLSX from 'xlsx'
import { getFamilia, getUbicacion, listFamilias, listUbicacionesTodas, UBICACION_STOCK_MAESTRO } from './comunes'
import { addEquiposLote, existeCompraRef as existeRefEquipo, existeSerie, serieControlable } from './sistemas'
import { addMaterial, existeCompraRef as existeRefEntrada, listMateriales, registrarEntradasLote } from './mantenimiento'
import { addProveedor, listProveedores } from './proveedores'
import { camposDeResponsable, coincidenciasDirectorio } from './responsables'
import { crearUbicacion } from './gestionUbicaciones'
import { TIPOS_SITIO, hijosDe, normalizarTexto, rutaTexto, validarNodo } from './ubicaciones'
import {
  ImportError,
  celdaATexto,
  clasificar,
  decodificar,
  esFilaCategoria,
  hash53,
  llave,
  mapearPorAlias,
  norm,
  parseCsv,
  parseFecha,
  parseGarantiaMeses,
  parseNumero,
  splitSeries,
  tablaDeTexto,
} from './importarCompras'
import { enBloques } from './lotes'
import { listParticipantes } from '../compras'
import { normalizarTipo, reconocerTipo, sugerirTipo } from './tiposArticulo'
import { registrarBitacora } from '../bitacora'
import { supabase, isSupabaseConfigured } from '../supabase'
import { todayLocalDateString } from '../dateUtils'

/**
 * Cargador de INVENTARIO EXISTENTE (Excel / CSV): Uriel (Sistemas) y Claudio (Mantenimiento) ya tienen un Excel con parte de su inventario y no
 * deben capturarlo a mano. A diferencia de «Importar compras» (bitácora de compras → stock maestro, sin asignar nada), aquí cada fila es lo que YA
 * existe: puede traer estado, responsable (persona del Directorio) y ubicación (ruta del árbol), y se crea tal cual.
 *
 * Todo lo «puro» (lectura, alias de encabezados, estados de fila, emparejado de responsable y ubicación, plan de ubicaciones faltantes, anti-duplicados,
 * reporte) vive aquí sin tocar DOM. Reglas permanentes: nada se borra, nunca se crean personas del Directorio, no se generan responsivas, la serie manda
 * (nunca dos equipos con la misma serie) y reimportar el mismo archivo no duplica nada.
 *
 * @typedef {'sistemas' | 'mantenimiento'} Dominio
 * @typedef {'nuevo' | 'duplicado' | 'sin_serie' | 'error'} EstadoCarga
 */

export { ImportError }

const MAX_UNIDADES_POR_FILA = 200
export const TAM_LOTE = 40
/** Costo desde el cual el formulario manual exige proveedor y factura (UMBRAL_CONTROL_INDIVIDUAL); aquí solo se avisa. */
const UMBRAL_EVIDENCIA = 1000

export const ESTADOS_EQUIPO = [
  { value: 'disponible', label: 'Disponible' },
  { value: 'asignado', label: 'Asignado' },
  { value: 'danado', label: 'Dañado' },
  { value: 'en_reparacion', label: 'En reparación' },
  { value: 'baja', label: 'Baja' },
]

// ---------------------------------------------------------------------------------------------
// Columnas (alias de encabezados)
// ---------------------------------------------------------------------------------------------

export const CAMPOS_CARGA = [
  // va primero: «Tipo de artículo» también contiene «artículo», que es un alias de Producto
  'tipoArticulo',
  'serie', 'codigo', 'fechaAsignacion', 'fecha', 'factura', 'cantidad', 'producto', 'proveedor', 'costo', 'categoria', 'marca', 'modelo',
  'garantia', 'estado', 'responsable', 'puesto', 'ubicacion', 'sucursal', 'area', 'notas', 'unidad',
]

export const CAMPO_CARGA_ETIQUETA = {
  tipoArticulo: 'Tipo de artículo',
  producto: 'Producto', categoria: 'Tipo / Familia', marca: 'Marca', modelo: 'Modelo', serie: 'No. de serie', codigo: 'Etiqueta / código interno',
  cantidad: 'Cantidad', costo: 'Costo unitario', fecha: 'Fecha de compra', proveedor: 'Proveedor', factura: 'Factura', garantia: 'Garantía (meses)',
  estado: 'Estado', responsable: 'Responsable', puesto: 'Puesto', ubicacion: 'Ubicación', sucursal: 'Sucursal', area: 'Área',
  fechaAsignacion: 'Fecha de asignación', notas: 'Notas', unidad: 'Unidad',
}

// Llaves normalizadas (llave()): sin acentos, minúsculas, solo letras y dígitos.
const ALIAS_CARGA = {
  serie: {
    exact: ['serie', 'series', 'numerodeserie', 'numerosdeserie', 'numeroserie', 'numerosserie', 'noserie', 'noseries', 'nserie', 'numserie', 'serial', 'seriales', 'sn', 'ns', 'nodeserie', 'seriedelequipo', 'numerodeserial'],
    starts: ['serie', 'numerodeserie', 'numerosdeserie', 'noserie', 'serial'],
    contains: ['serie', 'serial'],
  },
  codigo: {
    exact: ['etiqueta', 'codigo', 'codigointerno', 'etiquetaocodigointerno', 'etiquetainterna', 'etiquetadeactivo', 'activofijo', 'noactivofijo', 'numeroactivofijo', 'nodeactivo', 'numerodeactivo', 'noinventario', 'numinventario', 'numerodeinventario', 'inventario', 'idequipo', 'tag', 'assettag', 'codigodebarras'],
    starts: ['etiqueta', 'codigo', 'activofijo', 'noinventario', 'numeroinventario'],
    contains: ['etiqueta', 'codigointerno', 'activofijo'],
  },
  fechaAsignacion: {
    exact: ['fechadeasignacion', 'fechaasignacion', 'fechaentrega', 'fechadeentrega', 'asignadodesde', 'fechaderesguardo', 'fecharesguardo'],
    starts: ['fechaasignacion', 'fechadeasignacion', 'fechaentrega', 'fechadeentrega', 'fecharesguardo'],
  },
  fecha: {
    exact: ['fecha', 'fechacompra', 'fechadecompra', 'fechafactura', 'fechadefactura', 'fechadeadquisicion', 'fechaadquisicion', 'adquisicion', 'fechadealta', 'fechaalta'],
    starts: ['fechacompra', 'fechadecompra', 'fechafactura', 'fechadefactura', 'fecha'],
  },
  factura: {
    exact: ['factura', 'folio', 'nofactura', 'numerofactura', 'numerodefactura', 'foliofactura', 'nfactura', 'ordendecompra', 'oc', 'facturaoc', 'facturaordendecompra'],
    starts: ['factura', 'folio'],
    contains: ['factura'],
  },
  cantidad: {
    exact: ['cantidad', 'cant', 'piezas', 'pzas', 'unidades', 'qty', 'existencia', 'existencias', 'stock', 'cantidadinicial', 'existenciainicial'],
    starts: ['cantidad', 'existencia'],
    contains: ['cantidad'],
  },
  producto: {
    exact: ['producto', 'productos', 'articulo', 'articulos', 'descripcion', 'descripciondelproducto', 'descripciondelequipo', 'descripciondelarticulo', 'concepto', 'item', 'material', 'equipo', 'nombre', 'nombredelequipo', 'bien'],
    starts: ['producto', 'articulo', 'descripcion'],
    contains: ['producto', 'articulo', 'descripcion'],
  },
  proveedor: {
    exact: ['proveedor', 'razonsocial', 'proveedorrazonsocial', 'distribuidor', 'compradoen'],
    starts: ['proveedor', 'razonsocial'],
    contains: ['proveedor', 'razonsocial'],
  },
  costo: {
    exact: ['costounitario', 'preciounitario', 'costo', 'precio', 'preciocompra', 'costocompra', 'costodecompra', 'preciodecompra', 'valor', 'valorunitario', 'valordecompra', 'costounit', 'pu'],
    starts: ['costounitario', 'preciounitario', 'costo', 'precio'],
    contains: ['costounitario', 'preciounitario'],
  },
  categoria: {
    exact: ['categoria', 'familia', 'clasificacion', 'rubro', 'linea', 'grupo', 'tipo', 'tipodeequipo', 'tipoequipo', 'tipodeactivo', 'tipofamilia', 'tipoofamilia'],
    starts: ['categoria', 'familia', 'clasificacion', 'tipo'],
    contains: ['categoria', 'familia', 'clasificacion'],
  },
  marca: { exact: ['marca', 'brand', 'fabricante'], contains: ['marca'] },
  modelo: { exact: ['modelo', 'model'], starts: ['modelo'] },
  garantia: { exact: ['garantia', 'garantiameses', 'mesesdegarantia', 'garantiaenmeses'], starts: ['garantia'], contains: ['garantia'] },
  estado: {
    exact: ['estado', 'estatus', 'status', 'situacion', 'condicion', 'estadodelequipo', 'estatusdelequipo', 'estadoactual'],
    starts: ['estado', 'estatus', 'status'],
  },
  responsable: {
    exact: ['responsable', 'asignadoa', 'asignado', 'usuario', 'usuarioasignado', 'resguardante', 'resguardo', 'encargado', 'persona', 'colaborador', 'empleado', 'nombredelusuario', 'usuariofinal', 'personaasignada', 'nombredelresponsable', 'asignacion'],
    starts: ['responsable', 'asignadoa', 'usuario', 'resguard', 'colaborador', 'empleado'],
    contains: ['responsable', 'resguard', 'asignadoa'],
  },
  puesto: { exact: ['puesto', 'cargo', 'posicion', 'puestodelresponsable'], starts: ['puesto', 'cargo'] },
  ubicacion: {
    exact: ['ubicacion', 'ubicacionactual', 'ubicacionfisica', 'ruta', 'rutadeubicacion', 'lugar', 'localizacion', 'destino'],
    starts: ['ubicacion', 'rutadeubicacion'],
    contains: ['ubicacion'],
  },
  sucursal: { exact: ['sucursal', 'sitio', 'sede', 'planta', 'edificio', 'cedis', 'plaza'], starts: ['sucursal'] },
  area: {
    exact: ['area', 'areadepartamento', 'departamento', 'depto', 'areaasignada', 'areadeadscripcion', 'adscripcion'],
    starts: ['area', 'departamento'],
  },
  notas: {
    exact: ['notas', 'nota', 'observaciones', 'observacion', 'comentarios', 'comentario', 'detalle', 'detalles', 'notasobservaciones'],
    starts: ['nota', 'observacion', 'comentario'],
  },
  unidad: { exact: ['unidad', 'unidaddemedida', 'presentacion', 'um'], starts: ['unidad', 'presentacion'] },
  tipoArticulo: { exact: ['tipodearticulo', 'tipoarticulo', 'tipodeherramienta', 'tipoherramienta', 'tipodematerial', 'tipodeproducto', 'subtipo', 'subcategoria'] },
}

export function mapearEncabezadosCarga(headers) {
  return mapearPorAlias(headers, ALIAS_CARGA, CAMPOS_CARGA)
}

/** Índice de la fila de encabezados (la primera con una columna de producto reconocible, en las primeras 15) o -1. */
export function localizarEncabezadoCarga(tabla) {
  const limite = Math.min(tabla.length, 15)
  for (let i = 0; i < limite; i++) {
    if (mapearEncabezadosCarga(tabla[i]).producto !== undefined) return i
  }
  return -1
}

// ---------------------------------------------------------------------------------------------
// Lectura del archivo (la hoja «Instrucciones» de la plantilla nunca se lee como datos)
// ---------------------------------------------------------------------------------------------

const esHojaInstrucciones = (nombre) => /^instruccion/.test(llave(nombre))

/** Libro XLSX → tabla: prefiere la hoja «Inventario»; si no, la primera con un encabezado reconocible (salvo «Instrucciones»). */
export function tablaDeLibroCarga(wb) {
  const hojas = wb.SheetNames.filter((n) => !esHojaInstrucciones(n)).map((nombre) => ({
    nombre,
    tabla: XLSX.utils.sheet_to_json(wb.Sheets[nombre], { header: 1, raw: true, defval: '' }).map((r) => r.map(celdaATexto)),
  }))
  if (hojas.length === 0) throw new ImportError('El libro solo trae la hoja «Instrucciones». Llena la hoja «Inventario» de la plantilla.')
  const conEncabezado = hojas.filter((h) => localizarEncabezadoCarga(h.tabla) >= 0)
  const elegida = conEncabezado.find((h) => llave(h.nombre) === 'inventario') ?? conEncabezado[0] ?? hojas[0]
  return elegida.tabla
}

export function tablaDeXlsxCarga(buffer) {
  return tablaDeLibroCarga(XLSX.read(buffer, { type: 'array', cellDates: true }))
}

/** Archivo (.xlsx/.xls/.xlsm, .csv o .txt) → tabla. */
export async function leerArchivoCarga(file) {
  const nombre = file.name.toLowerCase()
  const buf = await file.arrayBuffer()
  try {
    if (/\.(xlsx|xlsm|xls)$/.test(nombre)) return tablaDeXlsxCarga(buf)
    return tablaDeTexto(decodificar(buf))
  } catch (e) {
    if (e instanceof ImportError) throw e
    throw new ImportError('No se pudo leer el archivo. Verifica que sea un Excel (.xlsx) o un CSV válido.')
  }
}

/** Texto pegado (CSV; también acepta las celdas copiadas de Excel, que vienen separadas por tabulador). */
export function tablaDeTextoPegado(texto) {
  if (!String(texto ?? '').trim()) throw new ImportError('Pega primero el contenido (con la fila de encabezados).')
  return parseCsv(String(texto))
}

// ---------------------------------------------------------------------------------------------
// Valores de celda: serie, estado, responsable
// ---------------------------------------------------------------------------------------------

const SERIES_VACIAS = new Set(['', 'n/a', 'na', 's/n', 'sn', 'sin serie', 'sin numero', 'sin serial', '-', '--', 'pendiente', '0', 'ninguno', 'ninguna', 'no tiene', 'x', 'null'])
const RESP_VACIOS = new Set(['', '-', '--', 'n/a', 'na', 'ninguno', 'ninguna', 'sin asignar', 'no asignado', 'sin responsable', 'sin usuario', 'libre', 'almacen', 'bodega', 'stock', 'disponible', 'vacante', 'null'])

/** Series separadas por coma, `;`, `|` o salto de línea; descarta «N/A», «S/N», «-»… */
export function seriesDeCelda(v) {
  return splitSeries(v ?? '').filter((s) => !SERIES_VACIAS.has(norm(s)))
}

/**
 * Estado de la celda → estado real del catálogo (disponible, asignado, danado, en_reparacion, baja). Devuelve '' si no la reconoce.
 * Acepta variantes: «Dañado», «En reparación», «Activo», «En uso», «Libre», «Obsoleto», «Descompuesto», «En taller»…
 */
export function estadoDeTexto(texto) {
  const t = norm(texto)
  if (!t) return ''
  if (ESTADOS_EQUIPO.some((e) => e.value === t.replace(/ /g, '_'))) return t.replace(/ /g, '_')
  if (/\bbaja\b|obsolet|desech|descart|extravi|perdid|robad|\bsiniestr/.test(t)) return 'baja'
  if (/reparacion|taller|servicio tecnico|mantenimiento/.test(t)) return 'en_reparacion'
  if (/dana|descompuest|falla|roto|malo|inservible/.test(t)) return 'danado'
  if (/asignad|en uso|\buso\b|resguard|entregad|ocupad|^activ/.test(t)) return 'asignado'
  if (/disponible|libre|almacen|stock|sin asignar|nuevo|guardado/.test(t)) return 'disponible'
  return ''
}

// ---------------------------------------------------------------------------------------------
// Familia: nombre de la familia del catálogo, palabras clave o valor por omisión del dominio
// ---------------------------------------------------------------------------------------------

function singular(t) {
  return t.replace(/(es|s)$/, '')
}

/** Familia del catálogo cuyo nombre coincide con el texto (sin acentos; singular/plural; «Laptop» → «Laptops»). */
export function familiaPorNombre(texto) {
  const t = norm(texto)
  if (!t) return undefined
  const todas = [...listFamilias('sistemas'), ...listFamilias('mantenimiento')]
  const s = singular(t)
  return (
    todas.find((f) => norm(f.nombre) === t || f.id === t) ??
    todas.find((f) => singular(norm(f.nombre)) === s) ??
    todas.find((f) => norm(f.nombre).split(/[ /]+/).some((p) => p.length > 3 && singular(p) === s))
  )
}

/**
 * Tipo (equipo serializado / material por cantidad) y familia de una fila: 1) el nombre de la familia en «Tipo/Familia», 2) palabras clave del producto
 * y de esa columna, 3) por omisión según el inventario donde se carga (Sistemas → «Cables y accesorios»; Mantenimiento → «Equipo» con serie,
 * «Material» sin ella).
 */
export function clasificarCarga(producto, categoriaTexto, { dominio, conSerie = false, categoriaFila = '' } = {}) {
  const porNombre = familiaPorNombre(categoriaTexto)
  if (porNombre) return { tipo: porNombre.modoInventario === 'cantidad' ? 'material' : 'equipo', familiaId: porNombre.id }
  // En Mantenimiento el catálogo de tipos corrige a las palabras genéricas cuando hay herramienta o equipo de por medio
  // («Escalera» es Equipo, «Broca para taladro» no es un taladro, «Cable» no es de Sistemas). Entre familias por cantidad no cambia nada.
  if (dominio === 'mantenimiento') {
    const conocido = reconocerTipo(producto) ?? reconocerTipo(categoriaTexto)
    const familia = conocido ? getFamilia(conocido.familiaId) : undefined
    if (familia) {
      const generica = getFamilia(clasificar(producto, `${categoriaTexto} ${categoriaFila}`).familiaId)
      const yaPorCantidad = generica?.tipo === 'mantenimiento' && generica.modoInventario === 'cantidad'
      if (!yaPorCantidad || familia.modoInventario === 'serializado') {
        return { tipo: familia.modoInventario === 'cantidad' ? 'material' : 'equipo', familiaId: familia.id }
      }
    }
  }
  // Una fila separadora («LAPTOPS», «MONITORES Y PERIFÉRICOS») solo orienta: el producto específico manda sobre ella
  const c = clasificar(producto, `${categoriaTexto} ${categoriaFila}`)
  if (c.familiaId !== 'fam-material') return c
  const porFila = familiaPorNombre(categoriaFila)
  if (porFila) return { tipo: porFila.modoInventario === 'cantidad' ? 'material' : 'equipo', familiaId: porFila.id }
  if (dominio === 'sistemas') return { tipo: 'equipo', familiaId: 'fam-cables' }
  return conSerie ? { tipo: 'equipo', familiaId: 'fam-equipo-mtto' } : { tipo: 'material', familiaId: 'fam-material' }
}

/** Familias válidas para el tipo de fila. equipo → serializadas del dominio (todas las de Sistemas; herramienta/equipo de Mantenimiento); material → por cantidad. */
export function familiasParaCarga(tipo, dominio) {
  const sis = listFamilias('sistemas')
  const mtto = listFamilias('mantenimiento')
  if (tipo === 'material') return mtto.filter((f) => f.modoInventario === 'cantidad')
  if (dominio === 'sistemas') return sis
  if (dominio === 'mantenimiento') return mtto.filter((f) => f.modoInventario === 'serializado')
  return [...sis, ...mtto.filter((f) => f.modoInventario === 'serializado')]
}

/** El «Tipo» solo se guarda en artículos de Mantenimiento (y solo si hay uno). */
function tipoParaGuardar(f) {
  return f.tipoArticulo && getFamilia(f.familiaId)?.tipo === 'mantenimiento' ? { tipoArticulo: f.tipoArticulo } : {}
}

function dominioDeFila(f) {
  if (f.tipo === 'material') return 'mantenimiento'
  return getFamilia(f.familiaId)?.tipo ?? 'sistemas'
}
const nombreDominio = (d) => (d === 'sistemas' ? 'Sistemas' : 'Mantenimiento')

// ---------------------------------------------------------------------------------------------
// Responsable: emparejar con personas ACTIVAS del Directorio (nunca se crean personas)
// ---------------------------------------------------------------------------------------------

/**
 * @typedef {object} ResultadoResponsable
 * @property {'ninguno' | 'ok' | 'ambiguo' | 'no_encontrado'} estado
 * @property {string} [id]
 * @property {string} [nombre]
 * @property {boolean} [aprox] - Coincidencia por palabras (no exacta) pero única.
 * @property {{ id: string, nombre: string, puesto?: string }[]} candidatos
 */

/** Nombre normalizado (sin acentos/mayúsculas) contra el Directorio activo: exacta o única → ok; varias → ambiguo; ninguna → no_encontrado. */
export function resolverResponsable(texto, personas = listParticipantes()) {
  const t = (texto ?? '').trim()
  if (!t || RESP_VACIOS.has(norm(t))) return { estado: 'ninguno', candidatos: [] }
  const co = coincidenciasDirectorio(t, personas)
  const aCand = (arr) => arr.map((c) => ({ id: c.participante.id, nombre: c.participante.nombre, puesto: c.participante.puesto || undefined }))
  const exactas = co.filter((c) => c.tipo === 'exacta')
  if (exactas.length === 1) return { estado: 'ok', id: exactas[0].participante.id, nombre: exactas[0].participante.nombre, candidatos: aCand(exactas) }
  if (exactas.length > 1) return { estado: 'ambiguo', candidatos: aCand(exactas) }
  const parciales = co.filter((c) => c.tipo === 'parcial')
  if (parciales.length === 1) return { estado: 'ok', id: parciales[0].participante.id, nombre: parciales[0].participante.nombre, aprox: true, candidatos: aCand(parciales) }
  if (parciales.length > 1) return { estado: 'ambiguo', candidatos: aCand(parciales) }
  return { estado: 'no_encontrado', candidatos: [] }
}

// ---------------------------------------------------------------------------------------------
// Ubicación: ruta «Sucursal › Piso 2 › Bodega» contra el árbol inv_ubicaciones
// ---------------------------------------------------------------------------------------------

/** Segmentos de una ruta escrita con `>`, `›`, `/`, `»` o `→`. */
export function segmentosDeRuta(texto) {
  return String(texto ?? '')
    .split(/\s*(?:>|›|»|→|\/)\s*/)
    .map((s) => s.trim())
    .filter(Boolean)
}

const igualNombre = (u, seg) => normalizarTexto(u.nombre) === normalizarTexto(seg) || (u.codigo && normalizarTexto(u.codigo) === normalizarTexto(seg))

/**
 * @typedef {object} ResultadoUbicacion
 * @property {'ninguna' | 'ok' | 'parcial' | 'no_encontrada'} estado
 * @property {string} [id] - Nodo encontrado (estado ok).
 * @property {string[]} segmentos
 * @property {string} [baseId] - Último nodo que sí existe (estado parcial); '' = ni la raíz existe.
 * @property {string[]} [faltantes] - Segmentos que no existen (estado parcial / no_encontrada).
 * @property {boolean} [aprox] - Emparejada por la parte final de la ruta (es la única que cuadra).
 * @property {string} [ruta]
 */

/** Empareja la ruta nivel por nivel (nombre normalizado o código) entre ubicaciones ACTIVAS. */
export function resolverUbicacion(texto, lista = listUbicacionesTodas()) {
  const segmentos = segmentosDeRuta(texto)
  if (segmentos.length === 0) return { estado: 'ninguna', segmentos }
  const activas = lista.filter((u) => u.activo)
  // 1) por niveles desde la raíz
  let actual = null
  let i = 0
  for (; i < segmentos.length; i++) {
    const hijos = hijosDe(activas, actual ? actual.id : null)
    const hit = hijos.filter((u) => igualNombre(u, segmentos[i]))
    if (hit.length !== 1) break
    actual = hit[0]
  }
  if (i === segmentos.length && actual) return { estado: 'ok', id: actual.id, segmentos, ruta: rutaTexto(lista, actual.id) }
  // 2) la ruta completa (sin los niveles de arriba) coincide con UN solo nodo del árbol: «Piso 2 › Bodega», o solo «Bodega Norte».
  //    Nunca se descartan segmentos escritos: «Sucursal Nueva › Bodega» no se empareja con «Bodega» de otra sucursal.
  const candidatos = activas.filter((u) => {
    let n = u
    for (let k = segmentos.length - 1; k >= 0; k--) {
      if (!n || !igualNombre(n, segmentos[k])) return false
      n = n.padreId ? activas.find((x) => x.id === n.padreId) : null
    }
    return true
  })
  if (candidatos.length === 1) return { estado: 'ok', id: candidatos[0].id, segmentos, aprox: true, ruta: rutaTexto(lista, candidatos[0].id) }
  // 3) parcial: se conserva lo que sí existe para poder «crear las que falten»
  if (actual) return { estado: 'parcial', segmentos, baseId: actual.id, faltantes: segmentos.slice(i), ruta: rutaTexto(lista, actual.id) }
  return { estado: 'no_encontrada', segmentos, baseId: '', faltantes: segmentos }
}

const REGLAS_TIPO_UBICACION = [
  [/\b(piso|planta|nivel|mezanine|mezzanine)\b/, 'piso'],
  [/\b(bodega|almacen|resguardo)\b/, 'bodega'],
  [/\b(anaquel|estante|estanteria|repisa|rack|gabinete|gaveta|cajon)\b/, 'anaquel'],
  [/\b(sala|salon|auditorio|aula)\b/, 'sala'],
]

/** Tipo de una ubicación NUEVA que no es raíz, inferido por palabras («Piso 2» → piso, «Bodega» → bodega, «Anaquel 3» → anaquel); si no, `area`. */
export function inferirTipoUbicacion(nombre) {
  const t = norm(nombre)
  for (const [re, tipo] of REGLAS_TIPO_UBICACION) if (re.test(t)) return tipo
  return 'area'
}

const claveSegs = (segs) => segs.map((s) => normalizarTexto(s)).join(' › ')

/**
 * Plan para «Crear las ubicaciones que falten»: qué nodos se crearían (sin duplicar prefijos comunes), con su tipo inferido, validado con las MISMAS
 * reglas del árbol (profundidad ≤ 6, nombres únicos entre hermanos incluidos inactivos, raíces solo sucursal/CEDIS/oficina).
 * La raíz nueva exige que el usuario elija su tipo (`tiposRaiz[claveDelNombre]`): mientras falte, las filas que dependen de ella quedan bloqueadas.
 * @param {object[]} filas - Con `ubic` resuelto y sin ubicación elegida a mano.
 * @param {{ tiposRaiz?: Record<string, string>, lista?: object[] }} [opts]
 * @returns {{ nodos: { clave: string, nombre: string, tipo: string, padreId: string|null, padreClave: string|null, nivel: number, ruta: string }[],
 *   porFila: Map<number, string>, errores: Map<number, string>, requiereTipoRaiz: { clave: string, nombre: string }[] }}
 */
export function planificarUbicaciones(filas, { tiposRaiz = {}, lista = listUbicacionesTodas() } = {}) {
  const nodos = []
  const porClave = new Map()
  const porFila = new Map()
  const errores = new Map()
  const requiereTipoRaiz = []
  let simulada = lista.map((u) => ({ ...u }))
  let seq = 0
  for (const f of filas) {
    const u = f.ubic
    if (!u || (u.estado !== 'parcial' && u.estado !== 'no_encontrada') || !u.faltantes?.length) continue
    let padreId = u.baseId || null
    let padreClave = null
    let padreSimId = u.baseId || null
    let nivel = padreId ? cadenaNiveles(simulada, padreId) : 0
    const base = padreId ? rutaTexto(simulada, padreId) : ''
    const prefijoClave = padreId ? `id:${padreId}` : ''
    let claveActual = prefijoClave
    let ultimaClave = null
    let falla = ''
    for (let idx = 0; idx < u.faltantes.length; idx++) {
      const seg = u.faltantes[idx]
      claveActual = `${claveActual}›${normalizarTexto(seg)}`
      nivel += 1
      let nodo = porClave.get(claveActual)
      if (!nodo) {
        const esRaiz = !padreSimId
        let tipo
        if (esRaiz) {
          tipo = tiposRaiz[normalizarTexto(seg)]
          if (!TIPOS_SITIO.includes(tipo)) {
            if (!requiereTipoRaiz.some((r) => r.clave === normalizarTexto(seg))) requiereTipoRaiz.push({ clave: normalizarTexto(seg), nombre: seg })
            falla = `Elige el tipo de la ubicación nueva «${seg}» (sucursal, CEDIS u oficina).`
            break
          }
        } else tipo = inferirTipoUbicacion(seg)
        const tempId = `plan-${++seq}`
        const candidato = { id: tempId, nombre: seg, tipo, activo: true, padreId: padreSimId || undefined }
        const errs = validarNodo(simulada, candidato)
        if (errs.length > 0) {
          falla = `No se puede crear «${seg}»: ${errs[0]}`
          break
        }
        simulada = [...simulada, candidato]
        nodo = { clave: claveActual, nombre: seg, tipo, padreId: padreSimId && !padreSimId.startsWith('plan-') ? padreSimId : null, padreClave, nivel, ruta: [base, ...u.faltantes.slice(0, idx + 1)].filter(Boolean).join(' › '), tempId }
        porClave.set(claveActual, nodo)
        nodos.push(nodo)
      }
      padreSimId = nodo.tempId
      padreClave = nodo.clave
      ultimaClave = nodo.clave
    }
    if (falla) errores.set(f.id, falla)
    else if (ultimaClave) porFila.set(f.id, ultimaClave)
  }
  return { nodos, porFila, errores, requiereTipoRaiz }
}

function cadenaNiveles(lista, id) {
  let n = 0
  let cur = lista.find((u) => u.id === id)
  const vistos = new Set()
  while (cur && !vistos.has(cur.id)) {
    vistos.add(cur.id)
    n++
    cur = cur.padreId ? lista.find((u) => u.id === cur.padreId) : undefined
  }
  return n
}

/**
 * Crea de verdad los nodos del plan (en orden: el padre antes que el hijo). Un nodo que falla deja sin crear a sus descendientes pero no detiene a los
 * demás. @returns {Promise<{ ids: Map<string, string>, creadas: number, errores: { clave: string, ruta: string, causa: string }[] }>}
 */
export async function aplicarPlanUbicaciones(plan, { onProgreso } = {}) {
  const ids = new Map()
  const fallidas = new Set()
  const errores = []
  let creadas = 0
  let hechas = 0
  for (const n of plan.nodos) {
    hechas++
    if (n.padreClave && (fallidas.has(n.padreClave) || !ids.has(n.padreClave))) {
      fallidas.add(n.clave)
      errores.push({ clave: n.clave, ruta: n.ruta, causa: 'No se creó la ubicación de la que depende.' })
      continue
    }
    try {
      const padreId = n.padreClave ? ids.get(n.padreClave) : n.padreId
      const nodo = await crearUbicacion({ nombre: n.nombre, tipo: n.tipo, padreId: padreId || undefined })
      ids.set(n.clave, nodo.id)
      creadas++
    } catch (e) {
      fallidas.add(n.clave)
      errores.push({ clave: n.clave, ruta: n.ruta, causa: e instanceof Error && e.message ? e.message : 'No se pudo crear la ubicación.' })
    }
    onProgreso?.(hechas, plan.nodos.length)
  }
  return { ids, creadas, errores }
}

// ---------------------------------------------------------------------------------------------
// Referencias anti-duplicados
// ---------------------------------------------------------------------------------------------

/** Clave estable de una fila (no cambia si se edita tipo, familia, cantidad, costo, estado, responsable o ubicación en la vista previa). */
export function claveBaseCarga(f) {
  return [f.fecha, f.producto, f.marca, f.modelo, f.proveedor, f.factura, f.codigo].map((x) => norm(x ?? '')).join('|')
}

/** compraRef de la unidad `n` (1…) de una fila: con serie real, la serie manda; sin ella, clave de la fila + ocurrencia en el archivo + unidad. */
export function refUnidadCarga(f, n) {
  const serie = f.series?.[n - 1]
  if (serie && serieControlable(serie)) return `inv-${hash53(`s|${norm(serie)}`)}`
  return refPendienteCarga(f, n)
}

/** Referencia de la unidad cuando NO tiene serie (también sirve para detectar que ya se cargó sin serie y ahora el archivo la trae). */
export function refPendienteCarga(f, n) {
  return `inv-${hash53(`${claveBaseCarga(f)}|o${f.ocurrencia ?? 1}|u${n}`)}`
}

export function refMaterialCarga(f) {
  return `inv-${hash53(`${claveBaseCarga(f)}|${norm(f.ubicTexto ?? '')}|o${f.ocurrencia ?? 1}|m`)}`
}

const existeRef = (ref) => existeRefEquipo(ref) || existeRefEntrada(ref)

function unidadesDe(f) {
  const n = f.tipo === 'equipo' ? Math.max(0, Math.floor(f.cantidad)) : 1
  return Array.from({ length: Math.min(n, MAX_UNIDADES_POR_FILA) }, (_, i) => i + 1)
}

// ---------------------------------------------------------------------------------------------
// Evaluación de filas (estado, mensajes) — se vuelve a correr tras cada edición
// ---------------------------------------------------------------------------------------------

/** Pone la cantidad al menos igual al número de series dadas (un equipo por serie). */
export function ajustarCantidadCarga(f) {
  if (f.tipo === 'equipo' && f.series.length > f.cantidad) f.cantidad = f.series.length
}

/** Estado, responsable y ubicación efectivos de una fila (lo que de verdad se guardaría). */
export function aplicarReglasDeFila(f) {
  f.avisos = []
  const noEquipo = f.tipo === 'material'
  if (noEquipo) {
    f.estadoEfectivo = undefined
    if (f.respTexto && !RESP_VACIOS.has(norm(f.respTexto))) f.avisos.push('El material no se asigna a personas: se ignora el responsable.')
    if (f.estadoTexto) f.avisos.push('El material no lleva estado: se ignora.')
    return
  }
  const tieneResp = Boolean(f.responsableId || (f.usuarioLegado ?? '').trim())
  let estado = f.estadoEquipo
  if (!estado) estado = tieneResp ? 'asignado' : 'disponible'
  f.estadoEfectivo = estado
  if (estado === 'disponible' && tieneResp) f.avisos.push('Un equipo disponible no tiene responsable: se cargará sin responsable (el nombre queda en las notas). Cambia el estado a «Asignado» si lo tiene alguien.')
}

/**
 * Recalcula estado/mensaje/nuevas de todas las filas (tras editar tipo, familia, cantidad, estado, responsable o ubicación).
 * Una fila marcada se desmarca sola si queda duplicada o con error. Marca series repetidas, referencias ya cargadas y reglas del servidor.
 * @param {object[]} filas
 * @param {Dominio} [dominio] - Inventario donde se carga: las filas de otro dominio salen como error.
 */
export function reevaluarCarga(filas, dominio) {
  const refsVistas = new Set()
  const seriesVistas = new Set()
  for (const f of filas) {
    f.nuevas = 0
    f.unidadesLibres = []
    aplicarReglasDeFila(f)
    const fuera = dominio && dominioDeFila(f) !== dominio
    let err = ''
    if (f.esEjemplo) err = 'Fila de ejemplo de la plantilla: bórrala del archivo (no se carga).'
    else if (fuera) err = `Fuera de este inventario: es de ${nombreDominio(dominioDeFila(f))}. Cárgala desde el inventario de ${nombreDominio(dominioDeFila(f))}.`
    else if (!f.producto) err = 'Falta el producto'
    else if (!(f.cantidad > 0)) err = 'Cantidad inválida'
    else if (f.tipo === 'equipo' && !Number.isInteger(f.cantidad)) err = 'Un equipo se cuenta por pieza: la cantidad debe ser entera'
    else if (f.tipo === 'equipo' && f.cantidad > MAX_UNIDADES_POR_FILA) err = `Cantidad demasiado alta (máx. ${MAX_UNIDADES_POR_FILA} por fila)`
    else if (f.tipo === 'equipo' && f.estadoEfectivo === 'asignado' && !f.responsableId && !(f.usuarioLegado ?? '').trim()) {
      err = 'Un equipo asignado necesita responsable: elige a la persona del Directorio o cambia el estado.'
    }
    if (err) {
      f.estado = 'error'
      f.mensaje = err
      f.incluir = false
      continue
    }

    if (f.tipo === 'material') {
      const ref = refMaterialCarga(f)
      if (existeRefEntrada(ref)) {
        f.estado = 'duplicado'
        f.mensaje = 'Ya cargada anteriormente'
      } else if (refsVistas.has(ref)) {
        f.estado = 'duplicado'
        f.mensaje = 'Repetida en el archivo'
      } else {
        refsVistas.add(ref)
        f.estado = 'nuevo'
        f.mensaje = ''
        f.nuevas = 1
        f.unidadesLibres = [1]
      }
      if (f.estado === 'duplicado') f.incluir = false
      continue
    }

    // Equipo: cada unidad se evalúa por separado (la serie manda: nunca dos equipos con la misma serie).
    const unidades = unidadesDe(f)
    const razones = []
    const libres = []
    for (const n of unidades) {
      const serie = f.series[n - 1]
      const controlable = serie && serieControlable(serie)
      const ref = refUnidadCarga(f, n)
      let razon = ''
      if (existeRefEquipo(ref)) razon = controlable ? `serie ${serie} ya registrada` : 'ya cargada'
      else if (controlable && existeSerie(serie)) razon = `serie ${serie} ya registrada`
      else if (controlable && seriesVistas.has(norm(serie))) razon = `serie ${serie} repetida en el archivo`
      else if (refsVistas.has(ref)) razon = 'repetida en el archivo'
      else if (controlable && existeRefEquipo(refPendienteCarga(f, n))) razon = `ya cargada sin serie (captura la serie ${serie} en el equipo existente)`
      if (razon) razones.push(razon)
      else libres.push(n)
    }
    for (const n of libres) {
      refsVistas.add(refUnidadCarga(f, n))
      const serie = f.series[n - 1]
      if (serie && serieControlable(serie)) seriesVistas.add(norm(serie))
    }
    f.unidadesLibres = libres
    f.nuevas = libres.length
    if (libres.length === 0) {
      f.estado = 'duplicado'
      f.mensaje = `Duplicado: ${[...new Set(razones)].join('; ')}`
      f.incluir = false
      continue
    }
    const pendientes = libres.filter((n) => !f.series[n - 1] || !serieControlable(f.series[n - 1])).length
    if (pendientes > 0) {
      f.estado = 'sin_serie'
      f.mensaje = f.series.length ? `Faltan ${pendientes} serie(s): se marcarán como pendientes de captura` : 'Sin serie: se creará como pendiente de captura'
    } else {
      f.estado = 'nuevo'
      f.mensaje = ''
    }
    if (razones.length > 0) f.mensaje = `${razones.length} de ${unidades.length} unidades se omiten (${[...new Set(razones)].join('; ')})${f.mensaje ? `. ${f.mensaje}` : ''}`
  }
}

export const filasImportablesCarga = (filas) => filas.filter((f) => f.incluir && (f.estado === 'nuevo' || f.estado === 'sin_serie'))

// ---------------------------------------------------------------------------------------------
// Tabla cruda → filas de vista previa
// ---------------------------------------------------------------------------------------------

/**
 * Fila separadora de categoría («📁 TECNOLOGÍA», «LAPTOPS»): una sola celda llena en MAYÚSCULAS o con símbolo. Si esa única celda está en una columna de
 * datos (serie, etiqueta, costo…) no es un separador: es una fila a medio llenar y se evalúa (saldrá con error «Falta el producto»).
 */
export function esFilaCategoriaCarga(celdas, mapeo) {
  const cat = esFilaCategoria(celdas)
  if (!cat) return null
  const idx = celdas.findIndex((c) => (c ?? '').trim() !== '')
  const columnasDeDatos = Object.entries(mapeo)
    .filter(([campo]) => campo !== 'producto' && campo !== 'categoria')
    .map(([, i]) => i)
  return columnasDeDatos.includes(idx) ? null : cat
}

/** Texto de la ruta: Ubicación (ruta completa) o, si no hay, «Sucursal › Área». Si «Ubicación» ya empieza por la sucursal no se repite. */
export function textoUbicacionDeFila({ ubicacion, sucursal, area }) {
  const partes = segmentosDeRuta(ubicacion)
  const suc = (sucursal ?? '').trim()
  const are = (area ?? '').trim()
  const out = []
  if (suc && !(partes.length > 0 && normalizarTexto(partes[0]) === normalizarTexto(suc))) out.push(suc)
  if (are && !partes.some((p) => normalizarTexto(p) === normalizarTexto(are))) {
    if (partes.length === 0) out.push(are)
  }
  return [...out, ...partes].join(' › ')
}

/**
 * Tabla cruda → filas de vista previa clasificadas, con responsable y ubicación emparejados y estados evaluados.
 * @param {string[][]} tabla
 * @param {{ dominio?: Dominio, personas?: object[], ubicaciones?: object[] }} [opts]
 */
export function construirCarga(tabla, { dominio, personas = listParticipantes(), ubicaciones = listUbicacionesTodas() } = {}) {
  const cab = localizarEncabezadoCarga(tabla)
  if (cab < 0) {
    throw new ImportError('No se encontró una columna de producto (Producto, Equipo, Descripción, Artículo…). Revisa que la primera fila tenga encabezados o usa la plantilla.')
  }
  const headers = tabla[cab]
  const mapeo = mapearEncabezadosCarga(headers)
  const columnas = {}
  for (const c of CAMPOS_CARGA) if (mapeo[c] !== undefined) columnas[c] = (headers[mapeo[c]] ?? '').trim()

  const avisos = []
  if (mapeo.estado === undefined) avisos.push('No hay columna de estado: los equipos con responsable se cargan como «Asignado» y los demás como «Disponible».')
  if (mapeo.ubicacion === undefined && mapeo.sucursal === undefined && mapeo.area === undefined) avisos.push('No hay columna de ubicación: todo quedará en «Adquisiciones (stock maestro)» hasta que lo ubiques.')
  if (mapeo.fecha === undefined) avisos.push('No hay columna de fecha de compra: quedará vacía (la depreciación se cuenta desde la fecha de alta).')
  if (mapeo.costo === undefined) avisos.push('No hay columna de costo: los costos quedarán en 0.')
  if (mapeo.serie === undefined) avisos.push('No hay columna de número de serie: los equipos se crearán con serie pendiente de captura.')

  const get = (celdas, campo) => {
    const i = mapeo[campo]
    return i === undefined ? '' : (celdas[i] ?? '').trim()
  }

  const filas = []
  const ocurrencias = new Map()
  let categoriaActual = ''
  for (let r = cab + 1; r < tabla.length; r++) {
    const celdas = tabla[r]
    if (celdas.every((c) => !(c ?? '').trim())) continue
    const cat = esFilaCategoriaCarga(celdas, mapeo)
    if (cat) {
      categoriaActual = cat
      continue
    }
    const producto = get(celdas, 'producto')
    const series = seriesDeCelda(get(celdas, 'serie'))
    const categoriaColumna = get(celdas, 'categoria')
    const categoria = categoriaColumna || categoriaActual
    const cantRaw = get(celdas, 'cantidad')
    let cantidad = 1
    if (cantRaw) cantidad = parseNumero(cantRaw) ?? 0
    else if (series.length > 0) cantidad = series.length
    const costoRaw = get(celdas, 'costo')
    const costo = parseNumero(costoRaw)
    const fechaRaw = get(celdas, 'fecha')
    const fecha = parseFecha(fechaRaw)
    const fechaAsigRaw = get(celdas, 'fechaAsignacion')
    const fechaAsignacion = parseFecha(fechaAsigRaw)
    const estadoTexto = get(celdas, 'estado')
    const estadoEquipo = estadoDeTexto(estadoTexto)
    const respTexto = get(celdas, 'responsable')
    const ubicTexto = textoUbicacionDeFila({ ubicacion: get(celdas, 'ubicacion'), sucursal: get(celdas, 'sucursal'), area: get(celdas, 'area') })
    const clase = clasificarCarga(producto, categoriaColumna, { dominio, conSerie: series.length > 0, categoriaFila: categoriaActual })
    // Tipo: el de la columna; si no viene, se deduce del producto (o de «Tipo/Familia» cuando ahí escribieron «Taladros»)
    const tipoArticulo = normalizarTipo(get(celdas, 'tipoArticulo')) || sugerirTipo(producto) || sugerirTipo(categoriaColumna)
    const fila = {
      tipoArticulo,
      id: filas.length,
      fila: r + 1,
      producto,
      categoria,
      categoriaColumna,
      marca: get(celdas, 'marca'),
      modelo: get(celdas, 'modelo'),
      series,
      codigo: get(celdas, 'codigo'),
      cantidad,
      costo: costo != null && costo >= 0 ? costo : undefined,
      fecha,
      proveedor: get(celdas, 'proveedor'),
      factura: get(celdas, 'factura'),
      garantiaMeses: parseGarantiaMeses(get(celdas, 'garantia')),
      estadoTexto,
      estadoEquipo,
      respTexto,
      puesto: get(celdas, 'puesto'),
      ubicTexto,
      fechaAsignacion,
      notas: get(celdas, 'notas'),
      esEjemplo: /^\s*ejemplo\b/i.test(get(celdas, 'notas')),
      unidad: get(celdas, 'unidad'),
      tipo: clase.tipo,
      familiaId: clase.familiaId,
      incluir: true,
      estado: 'nuevo',
      mensaje: '',
      nuevas: 0,
      avisosParse: [],
    }
    if (fechaRaw && !fecha) fila.avisosParse.push(`Fecha de compra «${fechaRaw}» no reconocida: se deja vacía.`)
    if (fechaAsigRaw && !fechaAsignacion) fila.avisosParse.push(`Fecha de asignación «${fechaAsigRaw}» no reconocida.`)
    if (costoRaw && costo == null) fila.avisosParse.push(`Costo «${costoRaw}» no reconocido: se carga en 0.`)
    if (estadoTexto && !estadoEquipo) fila.avisosParse.push(`Estado «${estadoTexto}» no reconocido: se usará el que corresponde (Asignado si hay responsable; si no, Disponible).`)
    if (!getFamilia(fila.familiaId)) fila.familiaId = familiasParaCarga(fila.tipo, dominio)[0]?.id ?? fila.familiaId
    // ocurrencia: n-ésima fila con la misma clave (dos filas idénticas sin serie son dos piezas distintas, no un duplicado)
    const k = claveBaseCarga(fila)
    const oc = (ocurrencias.get(k) ?? 0) + 1
    ocurrencias.set(k, oc)
    fila.ocurrencia = oc
    asignarResponsable(fila, personas)
    asignarUbicacion(fila, ubicaciones)
    ajustarCantidadCarga(fila)
    filas.push(fila)
  }
  if (filas.length === 0) avisos.push('El archivo no tiene filas de datos debajo de los encabezados.')
  reevaluarCarga(filas, dominio)
  return { filas, columnas, avisos }
}

/** Empareja el texto de responsable y deja `responsableId` o `usuarioLegado`; guarda en `resp` el resultado (para marcar y elegir). */
export function asignarResponsable(f, personas = listParticipantes()) {
  const r = resolverResponsable(f.respTexto, personas)
  f.resp = r
  f.responsableId = ''
  f.usuarioLegado = ''
  if (r.estado === 'ok') f.responsableId = r.id
  else if (r.estado === 'ambiguo' || r.estado === 'no_encontrado') f.usuarioLegado = f.respTexto.trim()
}

/** Empareja la ruta de ubicación y deja `ubicacionId` (o vacío) y `ubic` con el detalle. */
export function asignarUbicacion(f, ubicaciones = listUbicacionesTodas()) {
  const u = resolverUbicacion(f.ubicTexto, ubicaciones)
  f.ubic = u
  f.ubicacionId = u.estado === 'ok' ? u.id : ''
}

// ---- Ediciones de la vista previa (después de cualquiera hay que llamar reevaluarCarga) ----

/** Marca de responsable de la fila: '' = en orden; 'ambiguo' (varias personas) o 'no_encontrado' (nadie del Directorio activo). Solo equipos. */
export function marcaResponsable(f) {
  if (f.tipo !== 'equipo' || f.responsableId) return ''
  return f.resp?.estado === 'ambiguo' || f.resp?.estado === 'no_encontrado' ? f.resp.estado : ''
}

/** Marca de ubicación: 'no_encontrada' si el archivo traía una ruta que no existe (aunque parte de ella sí) y no se eligió otra; 'sin_dato' si no traía ninguna. */
export function marcaUbicacion(f) {
  if (f.ubicacionId) return ''
  if (f.ubic?.estado === 'parcial' || f.ubic?.estado === 'no_encontrada') return 'no_encontrada'
  return f.ubic?.estado === 'ninguna' ? 'sin_dato' : ''
}

/** El usuario eligió a una persona del Directorio para la fila. */
export function elegirResponsableFila(f, persona) {
  f.responsableId = persona?.id ?? ''
  f.usuarioLegado = persona ? '' : (f.respTexto ?? '').trim()
}

/** Quita la persona elegida: vuelve a lo que decía el archivo (texto sin vincular, que luego se liga desde «Equipos sin persona vinculada»). */
export function quitarResponsableFila(f) {
  f.responsableId = ''
  f.usuarioLegado = (f.respTexto ?? '').trim()
}

/** El usuario eligió una ubicación existente para la fila. */
export function elegirUbicacionFila(f, id) {
  f.ubicacionId = id || ''
}

/** Cambia equipo ↔ material reasignando la familia por omisión del dominio. */
export function cambiarTipoCarga(f, tipo, dominio) {
  f.tipo = tipo
  const c = clasificarCarga(f.producto, f.categoriaColumna ?? '', { dominio, conSerie: f.series.length > 0, categoriaFila: f.categoriaColumna ? '' : f.categoria })
  const validas = familiasParaCarga(tipo, dominio)
  f.familiaId =
    c.tipo === tipo && validas.some((x) => x.id === c.familiaId)
      ? c.familiaId
      : validas.find((x) => x.id === (tipo === 'material' ? 'fam-material' : dominio === 'mantenimiento' ? 'fam-equipo-mtto' : 'fam-cables'))?.id ?? validas[0]?.id ?? f.familiaId
  ajustarCantidadCarga(f)
}

// ---------------------------------------------------------------------------------------------
// Importación (lotes, tolerante a fallos, reanudable)
// ---------------------------------------------------------------------------------------------

/**
 * @typedef {object} ResultadoCarga
 * @property {number} equipos
 * @property {number} entradas
 * @property {number} materialesNuevos
 * @property {number} proveedoresNuevos
 * @property {number} ubicacionesNuevas
 * @property {number} omitidos
 * @property {number} asignadosSinResponsiva
 * @property {number} sinVincular - Equipos cargados con el responsable solo como texto.
 * @property {{ fila: number, producto: string, causa: string }[]} errores - Filas que NO se pudieron guardar.
 * @property {{ fila: number, producto: string, causa: string }[]} avisos - Cosas que se cargaron pero merecen revisión (ubicación que no se creó, unidad omitida…).
 * @property {{ fila: number, producto: string, resultado: string, causa: string, creados: number }[]} detalle - Una línea por fila del archivo importada.
 * @property {boolean} interrumpida
 */

function notasEquipo(f, { pendiente, archivo, ubicEstado, estado, legado }) {
  const modeloExtra = f.modelo && norm(f.producto) !== norm(f.modelo) && !norm(f.producto).includes(norm(f.modelo)) ? `Descripción: ${f.producto}.` : ''
  return [
    `Cargado del inventario existente${archivo ? ` (archivo ${archivo})` : ''}.`,
    pendiente ? 'Serie pendiente de captura.' : '',
    f.codigo ? `Etiqueta/código interno: ${f.codigo}.` : '',
    modeloExtra,
    ubicEstado === 'no_encontrada' ? `Ubicación indicada en el archivo: «${f.ubicTexto}» (no encontrada; queda en el stock maestro).` : '',
    ubicEstado === 'sin_dato' ? 'El archivo no indicaba ubicación: queda en el stock maestro.' : '',
    legado ? `Responsable indicado en el archivo: «${legado}» (sin vincular al Directorio).` : '',
    estado === 'disponible' && f.respTexto && !RESP_VACIOS.has(norm(f.respTexto)) ? `Responsable indicado en el archivo: «${f.respTexto}» (no se asignó porque el estado es disponible).` : '',
    estado === 'baja' ? 'Cargado ya dado de baja.' : '',
    f.notas ? f.notas : '',
  ]
    .filter(Boolean)
    .join(' ')
}

function mensajeDeError(e, alternativa = 'no se pudo guardar') {
  return e instanceof Error && e.message ? e.message : alternativa
}

/**
 * Crea lo importable. Orden: ubicaciones faltantes (si se pidió) → proveedores del catálogo (solo si el rol puede) → equipos por lotes → materiales y
 * sus entradas por lotes. Una fila mala no detiene a las demás; cada fila deja su resultado. Reanudable: lo ya creado se detecta (serie / referencia) y
 * se omite si se vuelve a ejecutar.
 * @param {object[]} filas
 * @param {object} opts
 * @param {Dominio} [opts.dominio]
 * @param {string} [opts.quien] - Nombre de quien carga (movimientos y entradas).
 * @param {string} [opts.archivo] - Nombre del archivo (notas y bitácora).
 * @param {boolean} [opts.puedeCrearProveedores]
 * @param {boolean} [opts.crearUbicaciones]
 * @param {Record<string, string>} [opts.tiposRaiz]
 * @param {number} [opts.tamLote]
 * @param {(hechas: number, total: number, fase?: string) => void} [opts.onProgreso]
 * @param {() => boolean} [opts.cancelar] - Se consulta entre lotes; true detiene la carga (lo ya creado se conserva).
 * @param {(ms: number) => Promise<void>} [opts.dormir]
 * @param {(segundos: number, intento: number) => void} [opts.onEspera]
 * @returns {Promise<ResultadoCarga>}
 */
export async function importarCarga(filas, opts = {}) {
  const res = { equipos: 0, entradas: 0, materialesNuevos: 0, proveedoresNuevos: 0, ubicacionesNuevas: 0, omitidos: 0, asignadosSinResponsiva: 0, sinVincular: 0, errores: [], avisos: [], detalle: [], interrumpida: false }
  const aImportar = filasImportablesCarga(filas)
  const hoy = todayLocalDateString()
  const tam = opts.tamLote ?? TAM_LOTE
  const lotesOpts = { dormir: opts.dormir, onEspera: opts.onEspera }
  const porFila = new Map(aImportar.map((f) => [f.id, { fila: f.fila, producto: f.producto, creados: 0, omitidos: 0, errores: [], avisos: [] }]))
  const stockMaestro = getUbicacion(UBICACION_STOCK_MAESTRO)?.activo ? UBICACION_STOCK_MAESTRO : undefined
  const totalUnidades = aImportar.reduce((s, f) => s + (f.tipo === 'equipo' ? f.unidadesLibres.length || 1 : 1), 0)
  let hechas = 0
  const progreso = (n, fase) => {
    hechas += n
    opts.onProgreso?.(Math.min(hechas, totalUnidades), totalUnidades, fase)
  }
  const falla = (f, causa) => {
    const r = porFila.get(f.id)
    r.errores.push(causa)
    res.errores.push({ fila: f.fila, producto: f.producto, causa })
  }
  const aviso = (f, causa) => {
    porFila.get(f.id).avisos.push(causa)
    res.avisos.push({ fila: f.fila, producto: f.producto, causa })
  }

  // 1) Ubicaciones que faltan (si el usuario lo pidió): crean el árbol y las filas pasan a apuntar a su nodo.
  const ubicDeFila = new Map()
  if (opts.crearUbicaciones) {
    const plan = planificarUbicaciones(aImportar.filter((f) => !f.ubicacionId), { tiposRaiz: opts.tiposRaiz })
    if (plan.nodos.length > 0) {
      const ap = await aplicarPlanUbicaciones(plan)
      res.ubicacionesNuevas = ap.creadas
      for (const [filaId, clave] of plan.porFila) if (ap.ids.has(clave)) ubicDeFila.set(filaId, ap.ids.get(clave))
      for (const er of ap.errores) res.avisos.push({ fila: 0, producto: `Ubicación ${er.ruta}`, causa: `No se creó: ${er.causa}` })
    }
    for (const [filaId, msg] of plan.errores) {
      const f = aImportar.find((x) => x.id === filaId)
      if (f) aviso(f, `${msg} La fila se cargó en el stock maestro.`)
    }
  }

  // 2) Proveedores del catálogo (solo roles que el servidor deja escribir en inv_proveedores; los demás guardan el nombre como texto)
  const proveedores = new Map()
  async function asegurarProveedor(nombre) {
    if (!nombre || !opts.puedeCrearProveedores) return undefined
    const k = llave(nombre)
    if (proveedores.has(k)) return proveedores.get(k)
    let p = listProveedores(true).find((x) => llave(x.nombre) === k)
    if (!p) {
      try {
        p = await addProveedor({ nombre })
        res.proveedoresNuevos++
      } catch {
        proveedores.set(k, undefined) // no se pudo: se sigue con el nombre como texto
        return undefined
      }
    }
    const v = { id: p.id, nombre: p.nombre }
    proveedores.set(k, v)
    return v
  }

  const ubicacionFinal = (f) => {
    const porCreacion = ubicDeFila.get(f.id)
    if (porCreacion) return { id: porCreacion, estado: 'ok' }
    if (f.ubicacionId) return { id: f.ubicacionId, estado: 'ok' }
    if (f.ubicTexto) return { id: stockMaestro, estado: 'no_encontrada' }
    return { id: stockMaestro, estado: 'sin_dato' }
  }

  const cancelado = () => {
    if (opts.cancelar?.()) {
      res.interrumpida = true
      return true
    }
    return false
  }

  // 3) Equipos, por lotes
  const unidades = []
  for (const f of aImportar.filter((x) => x.tipo === 'equipo')) {
    const ub = ubicacionFinal(f)
    const prov = await asegurarProveedor(f.proveedor)
    // La ocurrencia distingue dos filas idénticas sin serie (la primera conserva el formato PENDIENTE-XXXXXX-n)
    const base = hash53(`${claveBaseCarga(f)}${(f.ocurrencia ?? 1) > 1 ? `|o${f.ocurrencia}` : ''}`).slice(0, 6).toUpperCase()
    const estado = f.estadoEfectivo ?? 'disponible'
    const conResp = estado !== 'disponible'
    const persona = conResp && f.responsableId ? listParticipantes().find((p) => p.id === f.responsableId) : undefined
    for (const n of f.unidadesLibres) {
      const serie = f.series[n - 1]
      const real = serie && serieControlable(serie)
      const ref = refUnidadCarga(f, n)
      // De nuevo, porque lo cargado en esta misma ejecución (o por otra persona) ya cuenta
      if (existeRefEquipo(ref) || (real && existeSerie(serie))) {
        res.omitidos++
        porFila.get(f.id).omitidos++
        progreso(1)
        continue
      }
      const legado = conResp && !f.responsableId ? (f.usuarioLegado ?? '').trim() : ''
      const input = {
        familiaId: f.familiaId,
        modelo: f.modelo || f.producto,
        ...tipoParaGuardar(f),
        marca: f.marca || undefined,
        numeroSerie: serie || `PENDIENTE-${base}-${n}`,
        ubicacionId: ub.id,
        proveedor: prov?.nombre ?? (f.proveedor || undefined),
        fechaCompra: f.fecha || undefined,
        numeroFactura: f.factura || undefined,
        costoTotal: f.costo ?? 0,
        garantiaMeses: f.garantiaMeses,
        estado,
        notas: notasEquipo(f, { pendiente: !real, archivo: opts.archivo, ubicEstado: ub.estado, estado, legado }),
        compraRef: ref,
        ...(conResp && persona
          ? { ...camposDeResponsable(persona, f.puesto), fechaAsignacion: f.fechaAsignacion || hoy }
          : conResp && legado
            ? { usuarioAsignado: legado, puesto: f.puesto || undefined, fechaAsignacion: f.fechaAsignacion || hoy }
            : {}),
      }
      unidades.push({ f, n, input })
    }
  }
  for (const lote of enBloques(unidades, tam)) {
    if (cancelado()) break
    let resultados
    try {
      resultados = await addEquiposLote(lote.map((u) => u.input), opts.quien, lotesOpts)
    } catch (e) {
      resultados = lote.map(() => ({ ok: false, error: e instanceof Error ? e : new Error('No se pudo guardar') }))
    }
    lote.forEach((u, i) => {
      const r = resultados[i]
      if (r?.ok) {
        res.equipos++
        porFila.get(u.f.id).creados++
        if (u.input.estado === 'asignado') res.asignadosSinResponsiva++
        if (u.input.estado !== 'disponible' && !u.input.responsableId && u.input.usuarioAsignado) res.sinVincular++
        if (r.movimientoPendiente) aviso(u.f, 'El equipo se creó pero no se pudo guardar su movimiento de alta.')
      } else if (r?.conflicto) {
        res.omitidos++
        porFila.get(u.f.id).omitidos++
        aviso(u.f, `Omitido: ${mensajeDeError(r.error)}`)
      } else {
        falla(u.f, mensajeDeError(r?.error))
      }
    })
    progreso(lote.length, 'equipos')
  }

  // 4) Materiales: existencia inicial = una entrada por fila (con costo), por lotes
  const entradas = []
  if (!res.interrumpida) {
    for (const f of aImportar.filter((x) => x.tipo === 'material')) {
      const ref = refMaterialCarga(f)
      if (existeRefEntrada(ref)) {
        res.omitidos++
        porFila.get(f.id).omitidos++
        progreso(1)
        continue
      }
      try {
        const ub = ubicacionFinal(f)
        const prov = await asegurarProveedor(f.proveedor)
        const k = llave(f.producto)
        let mat = listMateriales().find((m) => m.familiaId === f.familiaId && llave(m.nombre) === k && (ub.estado !== 'ok' || !m.ubicacionId || m.ubicacionId === ub.id))
        if (!mat) {
          mat = await addMaterial({
            familiaId: f.familiaId,
            nombre: f.producto,
            ...tipoParaGuardar(f),
            marca: f.marca || undefined,
            unidadMedida: f.unidad || 'pieza',
            cantidadActual: 0,
            minimo: 0,
            costoUnitario: f.costo ?? 0,
            garantiaMeses: f.garantiaMeses,
            ubicacionId: ub.id,
            notas: [f.codigo ? `Etiqueta/código interno: ${f.codigo}.` : '', ub.estado === 'no_encontrada' ? `Ubicación indicada en el archivo: «${f.ubicTexto}» (no encontrada; queda en el stock maestro).` : '', f.notas].filter(Boolean).join(' ') || undefined,
          })
          res.materialesNuevos++
        }
        entradas.push({ f, input: { materialId: mat.id, fecha: f.fecha || hoy, cantidad: f.cantidad, costoUnitario: f.costo, proveedor: prov?.nombre ?? (f.proveedor || undefined), proveedorId: prov?.id, numeroFactura: f.factura || undefined, quienRecibio: opts.quien, compraRef: ref } })
      } catch (e) {
        falla(f, mensajeDeError(e))
        progreso(1)
      }
    }
    for (const lote of enBloques(entradas, tam)) {
      if (cancelado()) break
      let resultados
      try {
        resultados = await registrarEntradasLote(lote.map((u) => u.input), lotesOpts)
      } catch (e) {
        resultados = lote.map(() => ({ ok: false, error: e instanceof Error ? e : new Error('No se pudo guardar') }))
      }
      lote.forEach((u, i) => {
        const r = resultados[i]
        if (r?.ok) {
          res.entradas++
          porFila.get(u.f.id).creados++
        } else if (r?.conflicto) {
          res.omitidos++
          porFila.get(u.f.id).omitidos++
          aviso(u.f, `Omitido: ${mensajeDeError(r.error)}`)
        } else falla(u.f, mensajeDeError(r?.error))
      })
      progreso(lote.length, 'materiales')
    }
  }

  // 5) Detalle por fila del archivo (para el reporte descargable)
  for (const f of aImportar) {
    const r = porFila.get(f.id)
    const resultado =
      r.errores.length > 0 && r.creados === 0 && r.omitidos === 0
        ? 'Error'
        : r.creados > 0
          ? r.errores.length > 0 || r.avisos.length > 0
            ? 'Creado con avisos'
            : 'Creado'
          : r.omitidos > 0
            ? 'Omitido (duplicado)'
            : res.interrumpida
              ? 'No procesada (carga detenida)'
              : 'No se creó nada'
    res.detalle.push({ fila: r.fila, producto: r.producto, resultado, causa: [...r.errores, ...r.avisos].join(' | '), creados: r.creados })
  }
  return res
}

/** Tras importar: lo creado queda como «ya cargado» (duplicado) y las filas con error de guardado siguen marcadas para poder reintentarlas. */
export function marcarFallosDeCarga(filas, res) {
  const fallo = new Map()
  for (const e of res.errores) if (e.fila) fallo.set(e.fila, e.causa)
  for (const f of filas) {
    f.fallo = fallo.get(f.fila) ?? ''
  }
}

// ---------------------------------------------------------------------------------------------
// Bitácora resumen y reporte descargable
// ---------------------------------------------------------------------------------------------

/**
 * Evento resumen «carga masiva: archivo X, N filas, por <usuario>». Cada equipo ya deja su propio evento (como en el alta manual). Con servidor se
 * guarda en `inv_auditoria` (la bitácora ligera que cualquier sesión puede escribir; la bitácora principal solo la escribe el servidor); en modo demo,
 * en la bitácora local. Nunca lanza: un fallo aquí no deshace la carga.
 */
export async function registrarResumenCarga({ archivo, dominio, filas, res, quien }) {
  const detalle = `Carga masiva de inventario existente (${nombreDominio(dominio ?? 'sistemas')}): archivo ${archivo || 'pegado'}, ${filas} filas, por ${quien || 'usuario'}. Creados: ${res.equipos} equipos y ${res.entradas} entradas de material; omitidos por duplicado: ${res.omitidos}; con error: ${res.errores.length}.`
  try {
    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase.from('inv_auditoria').insert({
        id: `carga-${Date.now()}-${Math.round(Math.random() * 1e6)}`,
        fecha: new Date().toISOString(),
        usuario: quien || null,
        accion: 'carga_masiva',
        entidad: dominio === 'mantenimiento' ? 'inv_materiales' : 'inv_equipos',
        entidad_id: null,
        detalle,
      })
      if (error) return false
    } else {
      registrarBitacora({ tabla: dominio === 'mantenimiento' ? 'inv_materiales' : 'inv_equipos', registroId: `carga-masiva-${Date.now()}`, accion: 'carga_masiva', despues: { archivo, filas, equipos: res.equipos, entradas: res.entradas, omitidos: res.omitidos, errores: res.errores.length }, detalle })
    }
    return true
  } catch {
    return false
  }
}

const escCsv = (v) => {
  let t = String(v ?? '')
  if (/^[=+\-@\t\r]/.test(t)) t = `'${t}` // evita que Excel lo ejecute como fórmula
  return /[",\n\r;]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t
}

/** Reporte de la carga en CSV (UTF-8): una línea por fila del archivo, con el resultado y la causa. */
export function reporteCsvCarga(filas, res) {
  const det = new Map(res.detalle.map((d) => [d.fila, d]))
  const enc = ['Fila del archivo', 'Producto', 'No. de serie', 'Estado en la vista previa', 'Resultado', 'Equipos / entradas creados', 'Causa o aviso', 'Responsable', 'Ubicación']
  const ETQ = { nuevo: 'Nuevo', duplicado: 'Duplicado', sin_serie: 'Sin serie', error: 'Error' }
  const lineas = [enc.map(escCsv).join(',')]
  for (const f of filas) {
    const d = det.get(f.fila)
    const resultado = d ? d.resultado : f.estado === 'duplicado' ? 'Omitida (duplicado)' : f.estado === 'error' ? 'Error (no importable)' : !f.incluir ? 'No seleccionada' : 'No procesada'
    const causa = d?.causa || (f.estado === 'error' || f.estado === 'duplicado' ? f.mensaje : f.fallo || '')
    lineas.push([f.fila, f.producto, f.series.join(' ; '), ETQ[f.estado], resultado, d?.creados ?? 0, causa, f.responsableId ? 'Directorio' : f.usuarioLegado ? `${f.usuarioLegado} (texto, sin vincular)` : f.respTexto, f.ubicacionId ? 'Ubicación del árbol' : f.ubicTexto].map(escCsv).join(','))
  }
  for (const e of res.avisos) if (!e.fila) lineas.push(['', e.producto, '', '', 'Aviso', 0, e.causa, '', ''].map(escCsv).join(','))
  return lineas.join('\r\n')
}

/** Texto que explica dónde generar las responsivas de lo cargado como «Asignado» (no se generan solas). */
export function avisoResponsivas(n, dominio) {
  if (!n) return ''
  const donde =
    dominio === 'mantenimiento'
      ? 'desde la ficha de cada equipo (Asignar) o el panel de Responsivas'
      : 'desde la ficha de cada equipo (Asignar) o el panel de Responsivas; en Inicio verás la tarjeta «Equipos asignados sin responsiva firmada»'
  return `${n} equipo(s) asignado(s) sin responsiva: genéralas ${donde}. La carga no las genera.`
}
