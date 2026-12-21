# Importar compras (Compras/Adquisiciones → stock maestro)

Botón **Importar compras** en *Inventario de Sistemas* y *Inventario de Mantenimiento* (solo roles `adquisiciones` y `admin`). Lee una bitácora de compras, la muestra en una vista previa editable y, al confirmar, carga el stock maestro (ubicación «Adquisiciones (stock maestro)»).

## Cómo funciona
1. **Origen:** archivo CSV / XLSX / JSON, o una dirección web (CSV publicado o endpoint JSON). La última dirección se recuerda (`localStorage`, clave `dga_inv_import_url`) y el botón **Sincronizar ahora** la vuelve a leer.
2. **Vista previa:** por fila se ve tipo, familia, cantidad, costo, proveedor, factura y estado (*Nuevo*, *Duplicado*, *Sin serie*, *Error*). Tipo, familia, cantidad y costo se pueden corregir; cada fila tiene casilla.
3. **Importar N filas:**
   * **Equipo** (laptop, PC, monitor, mouse, teclado, cable, celular, tablet, radio, audífonos, impresora, cámara, switch/router, herramienta…): un registro **por unidad** (cantidad 3 → 3 equipos). Usa la lista de series si viene; si no, `PENDIENTE-<ref>-<n>` y lo anota en *notas* («Serie pendiente de captura»). Estado *disponible*; proveedor, factura, costo y fecha de compra se llenan.
   * **Material** (papelería, limpieza, consumibles, refacciones, resto): busca el material por nombre + familia o lo crea (existencia 0, mínimo 0) y registra una **entrada** con costo y proveedor. Las familias son `fam-consumible`, `fam-refaccion` o `fam-material`.
   * El proveedor se crea en el catálogo si no existe.
   * Herramienta se carga como **equipo por pieza** (`fam-herramienta` es serializada en el catálogo), no como material.

Las filas separadoras de categoría (`📁 TECNOLOGÍA`) no son datos: su texto se arrastra como categoría a las filas siguientes.

## Columnas esperadas
Se reconocen por alias, sin importar mayúsculas ni acentos. Solo **Producto** es obligatoria.

| Dato | Encabezados aceptados (ejemplos) |
|---|---|
| Fecha | Fecha, Fecha de compra, Marca temporal |
| Producto | Producto, Artículo, Descripción, Concepto |
| Cantidad | Cantidad, Cant., Piezas, Unidades (si falta: 1, o el número de series) |
| Proveedor | Proveedor, Razón Social, Proveedor Sugerido |
| Costo unitario | Costo/Precio unitario, Costo, Precio; si no hay: Mejor Menudeo / Costo Menudeo |
| Factura | Factura, Folio, No. factura, Orden de compra |
| Series | Número(s) de serie, Serie, Serial (varias separadas por coma, `;` o salto de línea) |
| Categoría | Categoría, Familia, Clasificación |
| Marca / Modelo / Garantía | Marca, Modelo, Garantía (meses; «2 años» = 24) |
| Destino / Unidad | Destino, Ubicación; Unidad, Presentación |

Fechas: `2025-03-10` o `10/03/2025` (día/mes/año). Importes: `$1,234.50` o `1.234,50`. Hay un CSV de ejemplo en el propio panel («Descargar CSV de ejemplo» / «Usar datos de ejemplo»).

> La ubicación siempre es el stock maestro; si la compra trae *Destino*, solo se anota en *notas*. Las entradas de material no guardan el folio de factura (el modelo no tiene ese campo); sí entra en la referencia anti-duplicados.

## Conectar el Google Sheet
**Opción A, CSV publicado:** en el Sheet, *Archivo → Compartir → Publicar en la web* → elegir la hoja y formato **CSV** → *Publicar* → copiar el enlace (`…/pub?output=csv`) y pegarlo en el panel. Los datos quedan públicos para quien tenga el enlace.

**Opción B, Apps Script (`doGet` devolviendo JSON):** en el proyecto de Apps Script (por ejemplo el de «Requisición de Compra Digital») añade:

```js
function doGet() {
  const hoja = SpreadsheetApp.getActive().getSheetByName('Requisiciones');
  const [encabezados, ...filas] = hoja.getDataRange().getValues();
  const rows = filas.map(f => Object.fromEntries(encabezados.map((h, i) => [h, f[i]])));
  return ContentService.createTextOutput(JSON.stringify({ rows }))
    .setMimeType(ContentService.MimeType.JSON);
}
```
*Implementar → Nueva implementación → Aplicación web* (acceso: cualquiera con el enlace) y pega la URL `/exec`. El JSON puede ser un arreglo de objetos o `{ "rows": [...] }`.

**Si sale «el servidor no permite leerlo desde el navegador» (CORS):** descarga el CSV (*Archivo → Descargar → CSV*) y súbelo como archivo.

## Anti-duplicados
Cada equipo y cada entrada de material guarda `compraRef` = hash estable de `fecha | producto | proveedor | factura | índice de unidad` (normalizado, sin acentos ni mayúsculas). Al importar se omiten las filas cuya referencia ya existe, así que se puede sincronizar las veces que se quiera. Consecuencias:
* Dos líneas **idénticas** en esos cuatro campos cuentan como la misma compra (la segunda sale como *Duplicado*). Si de verdad son dos compras, distíngalas con otro folio/factura.
* Cambiar la fecha, el producto, el proveedor o la factura en el origen genera una compra «nueva».
* La base lo refuerza con índices únicos parciales en `compra_ref` (migración `008`).

## Sincronización automática
No incluida. Una sincronización programada (sin abrir la app) requeriría una **Supabase Edge Function + cron** que lea el origen y aplique las mismas reglas con una clave de servicio.

---

## Cargar inventario existente (Excel / CSV)

Es **otra** herramienta, distinta de «Importar compras». «Importar compras» lee la bitácora de compras de Adquisiciones y deja todo en el stock maestro. **«Cargar inventario (Excel/CSV)»** es para el custodio que ya tiene su propio Excel con lo que **existe hoy** (con quién está, dónde está, en qué estado) y no quiere capturarlo pieza por pieza.

**Quién:** Uriel (rol `capturista`) en *Inventario de Sistemas*; Claudio (rol `mantenimiento`) en *Inventario de Mantenimiento*; Dirección (`admin`) en ambos. Cada custodio carga **solo su dominio** (igual que lo exige el servidor). Adquisiciones no la tiene.

**Pasos**
1. Botón **Cargar inventario (Excel/CSV)** (en la pantalla principal del inventario, arriba a la derecha).
2. Si no tienes formato, descarga la **plantilla** (Excel o CSV UTF-8). El Excel trae una hoja *Inventario* (con filas de EJEMPLO inventadas, que debes borrar) y una hoja *Instrucciones*. Si ya tienes tu Excel, súbelo tal cual: se reconocen encabezados como «Equipo», «Serial», «Activo fijo», «Asignado a», «Usuario», «Sucursal», «Área», «Estatus»… Solo **Producto** es obligatorio. También puedes pegar las filas copiadas de Excel.
3. **Vista previa:** cada fila sale como *Nuevo*, *Sin serie*, *Duplicado* o *Error* (con la causa), y se marca si el **responsable** o la **ubicación** no se encontraron. Puedes corregir tipo, familia, cantidad, costo, estado, responsable y ubicación, desmarcar filas y filtrar por estado. Las filas separadoras de categoría (`📁 TECNOLOGÍA`, `LAPTOPS`) se aceptan.
4. **Importar N filas:** se guarda por bloques de 40 con barra de avance. Al terminar ves el resumen (creados, omitidos por duplicado, con error) y puedes **descargar el reporte CSV** con la causa de cada fila y **reintentar solo las que fallaron**.

**Columnas de la plantilla:** Tipo / Familia · Producto · Marca · Modelo · No. de serie · Etiqueta o código interno · Cantidad · Costo unitario · Fecha de compra · Proveedor · Factura · Garantía (meses) · Estado · Responsable · Puesto · Ubicación · Fecha de asignación · Notas. Fechas `dd/mm/aaaa` (también `aaaa-mm-dd` o «10 de marzo de 2024»); importes con o sin `$` y comas.

**Reglas**
* **Responsable:** se busca el nombre (sin importar mayúsculas ni acentos) entre las personas **activas** del Directorio. Si es único se vincula (`responsable_id`). Si hay varias coincidencias o ninguna, la fila se marca y eliges a la persona o la dejas como **texto**; ese texto se vincula después desde *Sin persona vinculada*. **La carga nunca crea personas en el Directorio.** Un equipo *Asignado* necesita responsable (persona o texto); uno *Disponible* no lo lleva.
* **Ubicación:** se empareja la ruta nivel por nivel («Bolivia › Piso 2 › Bodega»; sirven `>`, `›`, `/`). Si no existe, la fila se marca y eliges una existente. Con la casilla **«Crear las ubicaciones que falten»** (admin, Uriel, Claudio) se crean respetando el árbol: el tipo se deduce del nombre (piso, bodega, sala, anaquel; el resto *área*), un sitio nuevo de primer nivel te pide elegir si es sucursal, CEDIS u oficina, máximo 6 niveles, sin nombres repetidos entre hermanos. Sin la casilla, esas filas quedan en el **stock maestro** («Adquisiciones») con la ubicación del archivo anotada en *notas*.
* **Material** (solo Mantenimiento): se busca o crea por nombre + familia + ubicación y se registra una entrada con la existencia inicial y el costo. **Herramienta y equipo**: un registro por pieza. Uriel carga equipos de Sistemas (el servidor no le deja crear materiales ni proveedores del catálogo: el proveedor queda como texto).
* **Serie:** si no hay serie real se crea `PENDIENTE-<ref>-<n>` y se anota «Serie pendiente de captura». Una serie repetida en el archivo o ya registrada sale *Duplicado* (nunca dos equipos con la misma serie).
* **Anti-duplicados:** con serie, la serie manda; sin serie, la referencia se calcula con fecha, producto, marca, modelo, proveedor, factura, código y el número de aparición de la fila en el archivo. Volver a subir el mismo archivo **no duplica** nada, y una carga interrumpida se puede repetir sin riesgo.
* **Responsivas:** los equipos cargados como *Asignado* **no generan responsiva**: quedan como pendientes (en Sistemas aparecen en la tarjeta de Inicio «Equipos asignados sin responsiva firmada»; en Mantenimiento se generan desde la ficha del equipo o el panel de Responsivas). El resumen indica cuántos son.
* **Bitácora:** nada se borra ni se reemplaza. Cada equipo deja su evento de alta («carga masiva») y la carga deja un evento resumen (archivo, filas, usuario; con servidor, en `inv_auditoria`).
* **Servidor:** el límite de peticiones solo aplica a visitantes sin sesión; una persona con sesión no se topa con él. Aun así, el cargador espera y reintenta ante un 429/502/503/504.
