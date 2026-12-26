import * as XLSX from 'xlsx'
import { ESTADOS_EQUIPO } from './cargadorInventario'

/**
 * Plantilla del «Cargador de inventario existente»: hoja «Inventario» (columnas + filas de EJEMPLO inventadas) y hoja «Instrucciones».
 * Se descarga como XLSX o CSV UTF-8. Todo el contenido es inventado (personas y proveedores ficticios; nada real). Las filas de ejemplo llevan
 * «EJEMPLO» al inicio de las Notas: si alguien las sube sin borrarlas, el cargador las rechaza (no entran al inventario).
 */

export const PLANTILLA_COLUMNAS = [
  'Tipo / Familia',
  'Producto',
  'Marca',
  'Modelo',
  'No. de serie',
  'Etiqueta o código interno',
  'Cantidad',
  'Costo unitario',
  'Fecha de compra',
  'Proveedor',
  'Factura',
  'Garantía (meses)',
  'Estado',
  'Responsable',
  'Puesto',
  'Ubicación',
  'Fecha de asignación',
  'Notas',
]

const EJ = 'EJEMPLO: borra esta fila. '

const EJEMPLOS = {
  sistemas: [
    ['Laptops', 'Laptop 14 pulgadas', 'MarcaUno', 'Modelo L14', 'SN-EJ-0001', 'ETQ-0001', 1, 18500, '15/03/2024', 'Proveedor Ejemplo SA', 'F-1001', 12, 'asignado', 'Ana Ejemplo López', 'Analista', 'Sucursal Ejemplo › Piso 2 › Oficina Administración', '20/03/2024', `${EJ}Equipo asignado a una persona del Directorio.`],
    ['Monitores / Pantallas', 'Monitor 24 pulgadas', 'MarcaDos', 'M24', 'SN-EJ-0002', '', 1, 2899, '2024-03-15', 'Proveedor Ejemplo SA', 'F-1001', 12, 'disponible', '', '', 'Sucursal Ejemplo › Piso 2 › Bodega', '', `${EJ}Disponible en una bodega.`],
    ['Celulares', 'Celular de gama media', 'MarcaTres', 'C-50', 'SN-EJ-0003, SN-EJ-0004', '', 2, 6200.5, '10 de enero de 2024', 'Proveedor Ejemplo SA', 'F-0950', 12, '', '', '', 'Sucursal Ejemplo', '', `${EJ}Dos piezas en una fila: una serie por pieza, separadas por coma.`],
    ['Cables y accesorios', 'Cable HDMI 2 m', '', '', '', '', 5, 95, '', '', '', '', 'disponible', '', '', 'Sucursal Ejemplo › Piso 2 › Bodega', '', `${EJ}Sin serie: se crea como pendiente de captura (5 piezas).`],
    ['Impresoras', 'Impresora multifuncional', 'MarcaCuatro', 'IM-300', 'SN-EJ-0005', 'ETQ-0005', 1, '$7,450.00', '01/02/2023', 'Proveedor Ejemplo SA', 'F-0711', 24, 'en reparación', '', '', 'Sucursal Ejemplo › Piso 1 › Recepción', '', `${EJ}Estado: en reparación.`],
  ],
  mantenimiento: [
    ['Herramienta', 'Taladro inalámbrico 20 V', 'MarcaUno', 'TAL-20', 'SN-EJ-1001', 'ETQ-M-001', 1, 1599, '12/02/2024', 'Ferretería Ejemplo', 'FE-330', 12, 'asignado', 'Beto Ejemplo Ruiz', 'Técnico de mantenimiento', 'Sucursal Ejemplo › Bodega de mantenimiento', '15/02/2024', `${EJ}Herramienta (una por pieza), asignada a una persona del Directorio.`],
    ['Equipo', 'Compresor de aire 50 L', 'MarcaDos', 'CP-50', 'SN-EJ-1002', 'ETQ-M-002', 1, 8900, '2023-11-05', 'Ferretería Ejemplo', 'FE-201', 12, 'disponible', '', '', 'Sucursal Ejemplo › Bodega de mantenimiento › Anaquel 3', '', `${EJ}Equipo de valor, una pieza.`],
    ['Material', 'Cinta de aislar negra', '', '', '', '', 40, 18.5, '20/03/2024', 'Ferretería Ejemplo', 'FE-355', '', '', '', '', 'Sucursal Ejemplo › Bodega de mantenimiento › Anaquel 1', '', `${EJ}Material por cantidad: la cantidad es la existencia inicial.`],
    ['Refacción', 'Foco LED 12 W', '', '', '', '', 120, '$32.00', '', 'Ferretería Ejemplo', '', '', '', '', '', 'Sucursal Ejemplo › Bodega de mantenimiento', '', `${EJ}Refacción por cantidad.`],
    ['Consumible', 'Cloro 20 L', '', '', '', '', 6, 210, '', '', '', '', '', '', '', '', '', `${EJ}Sin ubicación en el archivo: queda en el stock maestro.`],
  ],
}

const FILA_DOMINIO = { sistemas: 'Sistemas', mantenimiento: 'Mantenimiento' }

// Solo la plantilla de Mantenimiento lleva «Tipo de artículo» (después de «Tipo / Familia»); uno por fila de ejemplo.
const TIPOS_EJEMPLO = ['Taladro', 'Compresor', 'Cintas', 'Foco / lámpara', 'Limpieza']
const conTipo = (fila, valor) => [fila[0], valor, ...fila.slice(1)]

/** Encabezados de la plantilla según el inventario. */
export function columnasPlantilla(dominio = 'sistemas') {
  return dominio === 'mantenimiento' ? conTipo(PLANTILLA_COLUMNAS, 'Tipo de artículo') : PLANTILLA_COLUMNAS
}

/** Filas (encabezados + ejemplos) de la hoja «Inventario». */
export function plantillaFilas(dominio = 'sistemas') {
  const ejemplos = EJEMPLOS[dominio] ?? EJEMPLOS.sistemas
  return [columnasPlantilla(dominio), ...(dominio === 'mantenimiento' ? ejemplos.map((f, i) => conTipo(f, TIPOS_EJEMPLO[i] ?? '')) : ejemplos)]
}

/** Hoja «Instrucciones» como tabla de texto. */
export function plantillaInstrucciones(dominio = 'sistemas') {
  const nombre = FILA_DOMINIO[dominio] ?? 'Sistemas'
  const estados = ESTADOS_EQUIPO.map((e) => `${e.value} (${e.label})`).join(', ')
  return [
    [`Cargador de inventario existente — Inventario de ${nombre}`],
    [''],
    ['Cómo usar esta plantilla'],
    ['1. Llena la hoja «Inventario»: una fila por equipo (o una fila con varias series separadas por coma). Borra las filas de EJEMPLO.'],
    ['2. Guarda el archivo (.xlsx) o expórtalo a CSV UTF-8.'],
    [`3. En el Inventario de ${nombre} pulsa «Cargar inventario (Excel/CSV)», elige el archivo y revisa la vista previa. Corrige lo marcado y pulsa «Importar».`],
    ['4. Puedes volver a cargar el mismo archivo: lo ya cargado se detecta y no se duplica.'],
    [''],
    ['Columna', '¿Obligatoria?', 'Qué poner', 'Ejemplo'],
    ['Tipo / Familia', 'No', 'La familia del catálogo (Laptops, Celulares, Herramienta, Material…). Si la dejas vacía se deduce del producto.', 'Laptops'],
    ...(dominio === 'mantenimiento'
      ? [['Tipo de artículo', 'No', 'Taladro, Caladora, Escalera, Cable… Si la dejas vacía se deduce del producto. Puedes escribir uno nuevo.', 'Taladro']]
      : []),
    ['Producto', 'SÍ', 'Qué es (descripción corta). Es la única columna obligatoria.', 'Laptop 14 pulgadas'],
    ['Marca', 'No', 'Marca del fabricante.', 'MarcaUno'],
    ['Modelo', 'No', 'Modelo. Si lo dejas vacío se usa el producto como nombre.', 'Modelo L14'],
    ['No. de serie', 'No', 'Un equipo = una serie. Varias piezas en una fila: series separadas por coma, punto y coma o salto de línea. Sin serie: se crea como pendiente de captura. La serie nunca se repite en el inventario.', 'SN-EJ-0001'],
    ['Etiqueta o código interno', 'No', 'Etiqueta / activo fijo / número de inventario de la empresa. Se guarda en las notas.', 'ETQ-0001'],
    ['Cantidad', 'No', 'Equipos: se cuentan por pieza (entero; si hay varias series, una por serie). Material: es la existencia inicial. Por omisión 1.', '5'],
    ['Costo unitario', 'No', 'Costo de UNA pieza, con o sin $ y comas. Vacío = 0.', '18500'],
    ['Fecha de compra', 'No', 'dd/mm/aaaa, aaaa-mm-dd o «10 de enero de 2024». Vacía = sin fecha.', '15/03/2024'],
    ['Proveedor', 'No', 'Nombre del proveedor (texto).', 'Proveedor Ejemplo SA'],
    ['Factura', 'No', 'Folio de factura u orden de compra.', 'F-1001'],
    ['Garantía (meses)', 'No', 'Meses de garantía («2 años» = 24).', '12'],
    ['Estado', 'No', `Uno de: ${estados}. También se reconocen «Activo», «En uso», «Libre», «Dañado», «En taller», «Obsoleto»… Vacío = Asignado si hay responsable, Disponible si no.`, 'asignado'],
    ['Responsable', 'No', 'Nombre de la PERSONA tal como está en el Directorio (activa). Si no coincide, la vista previa te deja elegirla o dejar el nombre como texto para vincularlo después. Nunca se crean personas desde aquí. Un equipo «Disponible» no lleva responsable.', 'Ana Ejemplo López'],
    ['Puesto', 'No', 'Puesto de la persona (si falta se toma del Directorio).', 'Analista'],
    ['Ubicación', 'No', 'Ruta completa separada por >, › o /. Debe existir en el árbol de Ubicaciones (o marca «Crear las ubicaciones que falten» en la vista previa). Vacía = «Adquisiciones (stock maestro)».', 'Sucursal Ejemplo › Piso 2 › Bodega'],
    ['Fecha de asignación', 'No', 'Cuándo se entregó al responsable. Vacía = fecha de hoy si está asignado.', '20/03/2024'],
    ['Notas', 'No', 'Cualquier observación. Las filas cuyas notas empiezan con «EJEMPLO» se rechazan (son de esta plantilla).', ''],
    [''],
    ['Reglas importantes'],
    ['• Los equipos «Asignado» se cargan SIN responsiva: quedan como pendientes de responsiva. Genéralas después desde el equipo.'],
    ['• Nada se borra ni se reemplaza: la carga solo agrega. Cada equipo queda en la bitácora con quién lo cargó.'],
    ['• Cada custodio carga solo su inventario (Sistemas o Mantenimiento).'],
    ['• Los encabezados se reconocen aunque cambien un poco («Equipo», «Asignado a», «Serial», «Activo fijo», «Estatus», «Sucursal», «Área»…).'],
    [`• Esta hoja («Instrucciones») no se carga; solo la hoja «Inventario».`],
  ]
}

const escCsv = (v) => {
  const t = String(v ?? '')
  return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t
}

/** CSV UTF-8 (con BOM para que Excel respete los acentos) con encabezados y los ejemplos. */
export function plantillaCsv(dominio = 'sistemas') {
  return `\uFEFF${plantillaFilas(dominio).map((f) => f.map(escCsv).join(',')).join('\r\n')}\r\n`
}

/** Libro XLSX de la plantilla: «Inventario» primero y «Instrucciones» después. */
export function plantillaLibro(dominio = 'sistemas') {
  const wb = XLSX.utils.book_new()
  const hoja = XLSX.utils.aoa_to_sheet(plantillaFilas(dominio))
  hoja['!cols'] = columnasPlantilla(dominio).map((c) => ({ wch: Math.max(14, Math.min(40, c.length + 6)) }))
  hoja['!freeze'] = { xSplit: 0, ySplit: 1 }
  XLSX.utils.book_append_sheet(wb, hoja, 'Inventario')
  const ins = XLSX.utils.aoa_to_sheet(plantillaInstrucciones(dominio))
  ins['!cols'] = [{ wch: 28 }, { wch: 14 }, { wch: 90 }, { wch: 34 }]
  XLSX.utils.book_append_sheet(wb, ins, 'Instrucciones')
  return wb
}

/** Bytes del XLSX de la plantilla. */
export function plantillaXlsxBytes(dominio = 'sistemas') {
  return XLSX.write(plantillaLibro(dominio), { type: 'array', bookType: 'xlsx' })
}

export const nombreArchivoPlantilla = (dominio, formato) => `plantilla_inventario_${dominio === 'mantenimiento' ? 'mantenimiento' : 'sistemas'}.${formato === 'csv' ? 'csv' : 'xlsx'}`

/** Descarga la plantilla en el navegador (XLSX o CSV). */
export function descargarPlantilla(formato, dominio = 'sistemas') {
  const blob =
    formato === 'csv'
      ? new Blob([plantillaCsv(dominio)], { type: 'text/csv;charset=utf-8' })
      : new Blob([plantillaXlsxBytes(dominio)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  descargarBlob(blob, nombreArchivoPlantilla(dominio, formato))
}

export function descargarBlob(blob, nombre) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nombre
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
