<template>
  <!-- q-dialog propio (como ImportarComprasPanel): la tabla de vista previa necesita más ancho que AppModal. -->
  <q-dialog :model-value="true" persistent @update:model-value="alCambiarDialogo">
    <div class="max-h-full w-full overflow-y-auto rounded-2xl border border-border bg-surface p-5 shadow-xl" style="max-width: min(100vw - 32px, 84rem)" data-test="cargador-inventario">
      <div class="mb-3 flex items-center justify-between gap-2">
        <div class="min-w-0">
          <h2 class="text-[15px] font-extrabold text-text">Cargar inventario existente · {{ nombreDominio }}</h2>
          <p class="text-[12px] text-text-soft">Sube el Excel o CSV que ya tienes. Se muestra una vista previa que puedes corregir antes de guardar; no se borra ni se reemplaza nada.</p>
        </div>
        <button type="button" aria-label="Cerrar" class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-text-muted hover:bg-surface-hover hover:text-text" @click="cerrar">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" class="h-4 w-4">
            <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      <!-- 1) Origen -->
      <section class="mb-4 rounded-xl border border-border bg-bg p-3">
        <p class="mb-2 text-[11px] font-bold uppercase tracking-wide text-text-soft">1 · Archivo</p>
        <div class="flex flex-wrap items-center gap-x-4 gap-y-2 text-[12.5px]">
          <span class="font-semibold text-text-muted">¿No tienes formato? Descarga la plantilla:</span>
          <button type="button" data-test="plantilla-xlsx" class="font-bold text-vz-blue hover:underline" @click="bajarPlantilla('xlsx')">Plantilla Excel (.xlsx)</button>
          <button type="button" data-test="plantilla-csv" class="font-bold text-vz-blue hover:underline" @click="bajarPlantilla('csv')">Plantilla CSV (UTF-8)</button>
          <span class="text-text-soft">Solo «Producto» es obligatorio. Borra las filas de EJEMPLO antes de subirla.</span>
        </div>
        <div class="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
          <AppField label="Archivo Excel o CSV">
            <input ref="archivoRef" type="file" accept=".xlsx,.xls,.xlsm,.csv,.txt,text/csv" data-test="archivo" :class="inputClass" :disabled="cargando || importando" @change="onArchivo" />
          </AppField>
          <AppField label="…o pega aquí las filas (con encabezados, copiadas de Excel o CSV)">
            <div class="flex gap-2">
              <textarea v-model="pegado" rows="2" placeholder="Producto&#9;Marca&#9;No. de serie…" :class="`${inputClass} h-16 flex-1 py-1.5`" :disabled="cargando || importando"></textarea>
              <button type="button" :disabled="cargando || importando || !pegado.trim()" class="h-9 shrink-0 self-end rounded-lg bg-vz-blue px-3 text-[12.5px] font-bold text-white hover:bg-primary-hover disabled:opacity-60" @click="cargarPegado">Leer</button>
            </div>
          </AppField>
        </div>
        <p v-if="cargando" class="mt-2 text-[12.5px] font-semibold text-text-muted">Leyendo…</p>
        <p v-if="error" class="mt-2 rounded-lg border border-vz-danger/30 bg-vz-danger/10 px-3 py-2 text-[12.5px] font-semibold text-vz-danger" data-test="error-lectura">{{ error }}</p>
      </section>

      <!-- 2) Vista previa -->
      <section v-if="filas.length > 0">
        <div class="mb-2 flex flex-wrap items-end justify-between gap-2">
          <div>
            <p class="text-[11px] font-bold uppercase tracking-wide text-text-soft">2 · Vista previa</p>
            <p class="text-[12.5px] text-text-muted" data-test="conteo">
              {{ origen }} · {{ filas.length }} filas ·
              <span class="font-semibold text-vz-success">{{ conteo.nuevo }} nuevas</span> ·
              <span class="font-semibold text-vz-warning">{{ conteo.sin_serie }} sin serie</span> ·
              <span class="font-semibold text-text-soft">{{ conteo.duplicado }} duplicadas</span> ·
              <span class="font-semibold text-vz-danger">{{ conteo.error }} con error</span>
            </p>
          </div>
          <div class="flex gap-2 text-[12px] font-semibold">
            <button type="button" :disabled="importando" class="rounded-md border border-border px-2 py-1 text-text-muted hover:bg-surface-hover disabled:opacity-60" @click="marcarTodas(true)">Marcar válidas</button>
            <button type="button" :disabled="importando" class="rounded-md border border-border px-2 py-1 text-text-muted hover:bg-surface-hover disabled:opacity-60" @click="marcarTodas(false)">Quitar todas</button>
          </div>
        </div>

        <div class="mb-2 flex flex-wrap gap-1.5" role="group" aria-label="Filtrar por estado">
          <button
            v-for="fl in FILTROS"
            :key="fl.id"
            type="button"
            :data-test="`filtro-${fl.id}`"
            :class="`rounded-full border px-2.5 py-1 text-[11.5px] font-bold ${filtro === fl.id ? 'border-vz-blue bg-vz-blue text-white' : 'border-border bg-bg text-text-muted hover:bg-surface-hover'}`"
            @click="filtro = fl.id"
          >
            {{ fl.texto }} ({{ conteoFiltro[fl.id] }})
          </button>
        </div>

        <details class="mb-2 text-[12px] text-text-muted">
          <summary class="cursor-pointer font-semibold">Columnas detectadas ({{ Object.keys(columnas).length }})</summary>
          <p class="mt-1">
            <span v-for="(nombre, campo) in columnas" :key="campo" class="mr-3 inline-block">
              <b class="text-text">{{ CAMPO_CARGA_ETIQUETA[campo] || campo }}</b> ← «{{ nombre }}»
            </span>
          </p>
        </details>
        <ul v-if="avisos.length > 0" class="mb-2 list-disc pl-5 text-[12px] text-vz-warning">
          <li v-for="a in avisos" :key="a">{{ a }}</li>
        </ul>

        <!-- Ubicaciones que faltan -->
        <div v-if="hayUbicacionesFaltantes && puedeCrearUbic" class="mb-2 rounded-xl border border-border bg-bg p-3 text-[12.5px]" data-test="bloque-ubicaciones">
          <label class="flex cursor-pointer items-start gap-2 font-semibold text-text">
            <input v-model="crearUbicaciones" type="checkbox" class="mt-0.5" data-test="crear-ubicaciones" :disabled="importando" />
            <span>
              Crear las ubicaciones que falten
              <span class="font-normal text-text-muted">
                ({{ filasConUbicFaltante }} {{ filasConUbicFaltante === 1 ? 'fila las usa' : 'filas las usan' }}). Sin marcar, esas filas quedan en el stock maestro («Adquisiciones») con la ubicación del archivo anotada.
              </span>
            </span>
          </label>
          <div v-if="crearUbicaciones" class="mt-2 pl-6">
            <p v-if="plan.nodos.length > 0" class="mb-1 text-text-muted">Se crearían {{ plan.nodos.length }} ubicaciones (el tipo se deduce del nombre):</p>
            <ul class="mb-1 max-h-32 list-disc overflow-y-auto pl-5 text-text-muted">
              <li v-for="n in plan.nodos" :key="n.clave">{{ n.ruta }} <span class="text-text-soft">· {{ TIPO_UBIC_TEXTO[n.tipo] || n.tipo }}</span></li>
            </ul>
            <div v-for="r in plan.requiereTipoRaiz" :key="r.clave ?? r.nombre" class="mb-1 flex flex-wrap items-center gap-2 text-vz-warning">
              <span>«{{ r.nombre }}» es un sitio nuevo: ¿qué es?</span>
              <select :value="tiposRaiz[normalizar(r.nombre)] || ''" class="h-8 rounded-md border border-border bg-surface px-1.5 text-[12px] text-text" data-test="tipo-raiz" @change="tiposRaiz[normalizar(r.nombre)] = $event.target.value">
                <option value="">— Elige —</option>
                <option value="sucursal">Sucursal</option>
                <option value="cedis">CEDIS</option>
                <option value="oficina">Oficina</option>
              </select>
            </div>
            <p v-for="[id, msg] in erroresPlan" :key="id" class="text-vz-danger">Fila {{ numeroFila(id) }}: {{ msg }}</p>
          </div>
        </div>
        <p v-else-if="hayUbicacionesFaltantes && !puedeCrearUbic" class="mb-2 text-[12px] text-vz-warning">
          Hay ubicaciones que no existen y tu perfil no puede crearlas. Elígelas de la lista en cada fila o quedarán en el stock maestro.
        </p>

        <div class="max-h-[46vh] overflow-auto rounded-xl border border-border">
          <table class="w-full min-w-[1320px] border-collapse text-[12.5px]" data-test="tabla-previa">
            <thead class="sticky top-0 z-10">
              <tr class="border-b border-border bg-bg">
                <th class="w-8 px-2 py-2"></th>
                <th class="px-2 py-2 text-left font-bold text-text-muted">Producto</th>
                <th class="px-2 py-2 text-left font-bold text-text-muted">Tipo</th>
                <th class="px-2 py-2 text-left font-bold text-text-muted">Familia</th>
                <th class="px-2 py-2 text-right font-bold text-text-muted">Cant.</th>
                <th class="px-2 py-2 text-right font-bold text-text-muted">Costo unit.</th>
                <th class="px-2 py-2 text-left font-bold text-text-muted">Estado del equipo</th>
                <th class="min-w-[210px] px-2 py-2 text-left font-bold text-text-muted">Responsable</th>
                <th class="min-w-[230px] px-2 py-2 text-left font-bold text-text-muted">Ubicación</th>
                <th class="px-2 py-2 text-left font-bold text-text-muted">Resultado</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="f in filasVisibles" :key="f.id" :data-test="`fila-${f.fila}`" :class="`border-b border-border align-top last:border-0 ${f.incluir ? '' : 'opacity-70'}`">
                <td class="px-2 py-1.5">
                  <input type="checkbox" :checked="f.incluir" :disabled="importando || f.estado === 'error' || f.estado === 'duplicado'" :aria-label="`Importar la fila ${f.fila}`" @change="f.incluir = $event.target.checked" />
                </td>
                <td class="max-w-[240px] px-2 py-1.5">
                  <p class="truncate font-semibold text-text" :title="f.producto">{{ f.producto || '—' }}</p>
                  <p class="truncate text-[11px] text-text-soft">
                    Fila {{ f.fila }}<template v-if="f.categoria"> · {{ f.categoria }}</template><template v-if="dominio !== 'sistemas' && f.tipoArticulo"> · tipo {{ f.tipoArticulo }}</template><template v-if="f.series.length"> · serie {{ f.series.join(', ') }}</template
                    ><template v-if="f.fecha"> · {{ f.fecha }}</template>
                  </p>
                </td>
                <td class="px-2 py-1.5">
                  <select :value="f.tipo" :disabled="importando" class="h-8 rounded-md border border-border bg-bg px-1.5 text-[12px] text-text" @change="onTipo(f, $event.target.value)">
                    <option value="equipo">Equipo (serie)</option>
                    <option value="material">Material (cantidad)</option>
                  </select>
                </td>
                <td class="px-2 py-1.5">
                  <select :value="f.familiaId" :disabled="importando" class="h-8 max-w-[160px] rounded-md border border-border bg-bg px-1.5 text-[12px] text-text" @change="onFamilia(f, $event.target.value)">
                    <option v-for="fam in familiasDe(f)" :key="fam.id" :value="fam.id">{{ fam.nombre }}</option>
                  </select>
                </td>
                <td class="px-2 py-1.5 text-right">
                  <input type="number" :min="f.tipo === 'equipo' ? 1 : 0" :step="f.tipo === 'equipo' ? 1 : 'any'" :value="f.cantidad" :disabled="importando" class="h-8 w-16 rounded-md border border-border bg-bg px-1.5 text-right text-[12px] text-text" @change="onCantidad(f, $event)" />
                </td>
                <td class="px-2 py-1.5 text-right">
                  <input type="number" min="0" step="0.01" :value="f.costo ?? ''" placeholder="0" :disabled="importando" class="h-8 w-24 rounded-md border border-border bg-bg px-1.5 text-right text-[12px] text-text" @change="onCosto(f, $event)" />
                </td>
                <td class="px-2 py-1.5">
                  <select v-if="f.tipo === 'equipo'" :value="f.estadoEquipo || ''" :disabled="importando" class="h-8 rounded-md border border-border bg-bg px-1.5 text-[12px] text-text" @change="onEstado(f, $event.target.value)">
                    <option value="">Automático ({{ f.responsableId || f.usuarioLegado ? 'asignado' : 'disponible' }})</option>
                    <option v-for="e in ESTADOS_EQUIPO" :key="e.value" :value="e.value">{{ e.label }}</option>
                  </select>
                  <span v-else class="text-text-soft">—</span>
                  <p v-if="f.estadoTexto && !f.estadoEquipo && f.tipo === 'equipo'" class="mt-0.5 max-w-[150px] text-[11px] leading-tight text-vz-warning">El archivo decía «{{ f.estadoTexto }}»</p>
                </td>
                <td class="px-2 py-1.5">
                  <template v-if="f.tipo === 'equipo'">
                    <ResponsableSelect :model-value="f.responsableId" :legado="f.usuarioLegado" sin-alta placeholder="— Sin responsable —" :disabled="importando" @update:model-value="(v) => onResponsable(f, v)" />
                    <p v-if="marcaResponsable(f) === 'ambiguo'" class="mt-0.5 text-[11px] font-semibold leading-tight text-vz-warning" :data-test="`marca-resp-${f.fila}`">
                      Responsable ambiguo: «{{ f.respTexto }}» coincide con {{ f.resp.candidatos.length }} personas. Elige una o déjalo como texto.
                    </p>
                    <p v-else-if="marcaResponsable(f) === 'no_encontrado'" class="mt-0.5 text-[11px] font-semibold leading-tight text-vz-warning" :data-test="`marca-resp-${f.fila}`">
                      Responsable no encontrado: «{{ f.respTexto }}» no está en el Directorio. Elige a alguien o se guarda como texto (se vincula después).
                    </p>
                  </template>
                  <span v-else class="text-text-soft">—</span>
                </td>
                <td class="px-2 py-1.5">
                  <UbicacionSelect :model-value="f.ubicacionId" placeholder="— Stock maestro —" clearable compacto :disabled="importando" @update:model-value="(v) => onUbicacion(f, v)" />
                  <p v-if="marcaUbicacion(f) === 'no_encontrada'" class="mt-0.5 text-[11px] font-semibold leading-tight text-vz-warning" :data-test="`marca-ubic-${f.fila}`">
                    Ubicación no encontrada: «{{ f.ubicTexto }}».
                    <template v-if="crearUbicaciones && puedeCrearUbic && !plan.errores.has(f.id)">Se creará al importar.</template>
                    <template v-else>Elige una existente o irá al stock maestro.</template>
                  </p>
                  <p v-else-if="marcaUbicacion(f) === 'sin_dato'" class="mt-0.5 text-[11px] leading-tight text-text-soft">Sin ubicación en el archivo: irá al stock maestro.</p>
                  <p v-else-if="f.ubic?.aprox && f.ubicacionId" class="mt-0.5 text-[11px] leading-tight text-text-soft">Emparejada de forma aproximada con «{{ f.ubicTexto }}».</p>
                </td>
                <td class="px-2 py-1.5">
                  <span :class="`inline-block rounded-full border px-2 py-0.5 text-[11px] font-bold ${ESTADO_CLASE[f.estado]}`">{{ ESTADO_TEXTO[f.estado] }}</span>
                  <p v-if="f.mensaje" class="mt-0.5 max-w-[220px] text-[11px] leading-tight text-text-soft">{{ f.mensaje }}</p>
                  <p v-for="a in [...(f.avisosParse || []), ...(f.avisos || [])]" :key="a" class="mt-0.5 max-w-[220px] text-[11px] leading-tight text-vz-warning">{{ a }}</p>
                  <p v-if="f.fallo" class="mt-0.5 max-w-[220px] text-[11px] font-semibold leading-tight text-vz-danger">No se guardó: {{ f.fallo }}</p>
                </td>
              </tr>
              <tr v-if="filasVisibles.length === 0">
                <td colspan="10" class="px-2 py-6 text-center text-text-soft">Ninguna fila con este filtro.</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <!-- Progreso -->
      <section v-if="importando" class="mt-4 rounded-xl border border-border bg-bg p-3 text-[12.5px]" data-test="progreso">
        <div class="mb-1 flex items-center justify-between gap-2 font-semibold text-text-muted">
          <span>Importando… {{ hechas }} de {{ totalProgreso }} registros<template v-if="espera"> · {{ espera }}</template></span>
          <button type="button" class="rounded-md border border-border px-2 py-1 text-[12px] text-text-muted hover:bg-surface-hover" @click="detener = true">Detener</button>
        </div>
        <div class="h-2 overflow-hidden rounded-full bg-border">
          <div class="h-full bg-vz-blue transition-all" :style="{ width: `${porcentaje}%` }"></div>
        </div>
        <p class="mt-1 text-text-soft">Se guarda por bloques de {{ TAM_LOTE }}. Si cierras o se interrumpe, lo ya guardado se conserva y puedes volver a subir el mismo archivo: lo existente se omite.</p>
      </section>

      <!-- Resumen final -->
      <section v-if="resultado" class="mt-4 rounded-xl border border-vz-success/30 bg-vz-success/5 p-3 text-[12.5px]" data-test="resumen">
        <p class="mb-1 text-[13px] font-extrabold text-text">{{ resultado.interrumpida ? 'Carga detenida' : 'Carga terminada' }}</p>
        <p class="text-text-muted">
          <b class="text-text">{{ resultado.equipos + resultado.entradas }}</b> registros creados
          ({{ resultado.equipos }} equipos · {{ resultado.entradas }} entradas de material
          <template v-if="resultado.materialesNuevos"> · {{ resultado.materialesNuevos }} materiales nuevos</template>
          <template v-if="resultado.proveedoresNuevos"> · {{ resultado.proveedoresNuevos }} proveedores nuevos</template>
          <template v-if="resultado.ubicacionesNuevas"> · {{ resultado.ubicacionesNuevas }} ubicaciones nuevas</template>)
          · <b class="text-text">{{ resultado.omitidos }}</b> omitidos por duplicado · <b :class="resultado.errores.length ? 'text-vz-danger' : 'text-text'">{{ resultado.errores.length }}</b> con error.
        </p>
        <p v-if="avisoResp" class="mt-1 font-semibold text-vz-warning" data-test="aviso-responsivas">{{ avisoResp }}</p>
        <p v-if="resultado.sinVincular" class="mt-1 text-vz-warning">
          {{ resultado.sinVincular }} equipo(s) quedaron con el responsable solo como texto: vincúlalos desde «Sin persona vinculada».
        </p>
        <ul v-if="resultado.errores.length > 0" class="mt-1 max-h-32 list-disc overflow-y-auto pl-5 text-vz-danger">
          <li v-for="e in resultado.errores" :key="`${e.fila}-${e.causa}`">Fila {{ e.fila }} ({{ e.producto }}): {{ e.causa }}</li>
        </ul>
        <ul v-if="resultado.avisos.length > 0" class="mt-1 max-h-32 list-disc overflow-y-auto pl-5 text-vz-warning">
          <li v-for="e in resultado.avisos" :key="`${e.fila}-${e.causa}`"><template v-if="e.fila">Fila {{ e.fila }} ({{ e.producto }}): </template>{{ e.causa }}</li>
        </ul>
        <div class="mt-2 flex flex-wrap gap-3 font-bold">
          <button type="button" data-test="descargar-reporte" class="text-vz-blue hover:underline" @click="descargarReporte">Descargar reporte (CSV)</button>
          <button v-if="hayFallidas" type="button" data-test="reintentar" class="text-vz-blue hover:underline" :disabled="importando" @click="reintentarFallidas">Reintentar las que fallaron</button>
        </div>
      </section>

      <div class="mt-4 flex flex-wrap items-center justify-end gap-2">
        <button type="button" :disabled="importando" class="h-9 rounded-lg border border-border bg-bg px-3 text-[13px] font-bold text-text-muted hover:bg-surface-hover disabled:opacity-60" @click="cerrar">
          {{ resultado ? 'Cerrar' : 'Cancelar' }}
        </button>
        <button v-if="filas.length > 0" type="button" data-test="importar" :disabled="importando || seleccionadas.length === 0" class="h-9 rounded-lg bg-vz-success px-4 text-[13px] font-bold text-white hover:opacity-90 disabled:opacity-60" @click="importar">
          Importar {{ seleccionadas.length }} {{ seleccionadas.length === 1 ? 'fila' : 'filas' }}
        </button>
      </div>
    </div>
  </q-dialog>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue'
import AppField from 'components/AppField.vue'
import { inputClass } from 'components/formClasses'
import ResponsableSelect from 'components/inventario/ResponsableSelect.vue'
import UbicacionSelect from 'components/inventario/UbicacionSelect.vue'
import { useAuth } from 'src/lib/auth'
import { bump } from 'src/lib/reactive'
import { canCrearProveedorCatalogo, canManageUbicaciones } from 'src/lib/access'
import { useToast } from 'src/composables/useToast'
import { useConfirm } from 'src/composables/useConfirm'
import { listParticipantes } from 'src/lib/compras/participantes'
import { loadComunesCache } from 'src/lib/inventario/comunes'
import { loadSistemasCache } from 'src/lib/inventario/sistemas'
import { loadMantenimientoCache } from 'src/lib/inventario/mantenimiento'
import { descargarBlob, descargarPlantilla } from 'src/lib/inventario/plantillaInventario'
import {
  CAMPO_CARGA_ETIQUETA,
  ESTADOS_EQUIPO,
  ImportError,
  TAM_LOTE,
  avisoResponsivas,
  cambiarTipoCarga,
  construirCarga,
  elegirResponsableFila,
  elegirUbicacionFila,
  familiasParaCarga,
  filasImportablesCarga,
  importarCarga,
  leerArchivoCarga,
  marcaResponsable,
  marcaUbicacion,
  marcarFallosDeCarga,
  planificarUbicaciones,
  quitarResponsableFila,
  reevaluarCarga,
  registrarResumenCarga,
  reporteCsvCarga,
  tablaDeTextoPegado,
} from 'src/lib/inventario/cargadorInventario'

/** Inventario donde se carga: 'sistemas' (Uriel / Soporte) o 'mantenimiento' (Claudio). Dirección entra por cualquiera de las dos pantallas. */
const props = defineProps({ dominio: { type: String, required: true } })
const emit = defineEmits(['close', 'imported'])

const toast = useToast()
const confirm = useConfirm()
const { user } = useAuth()

const ESTADO_TEXTO = { nuevo: 'Nuevo', duplicado: 'Duplicado', sin_serie: 'Sin serie', error: 'Error' }
const ESTADO_CLASE = {
  nuevo: 'border-vz-success/30 bg-vz-success/10 text-vz-success',
  duplicado: 'border-border bg-bg text-text-soft',
  sin_serie: 'border-vz-warning/30 bg-vz-warning/10 text-vz-warning',
  error: 'border-vz-danger/30 bg-vz-danger/10 text-vz-danger',
}
const TIPO_UBIC_TEXTO = { sucursal: 'sucursal', cedis: 'CEDIS', oficina: 'oficina', piso: 'piso', area: 'área', bodega: 'bodega', sala: 'sala', anaquel: 'anaquel', otro: 'otro' }
const FILTROS = [
  { id: 'todas', texto: 'Todas' },
  { id: 'nuevo', texto: 'Nuevo' },
  { id: 'sin_serie', texto: 'Sin serie' },
  { id: 'duplicado', texto: 'Duplicado' },
  { id: 'error', texto: 'Error' },
  { id: 'resp', texto: 'Responsable no encontrado' },
  { id: 'ubic', texto: 'Ubicación no encontrada' },
]

const nombreDominio = computed(() => (props.dominio === 'mantenimiento' ? 'Mantenimiento' : 'Sistemas'))
const puedeCrearUbic = computed(() => (user.value ? canManageUbicaciones(user.value.role) : false))
const puedeCrearProveedores = computed(() => (user.value ? canCrearProveedorCatalogo(user.value.role) : false))

const archivoRef = ref(null)
const pegado = ref('')
const cargando = ref(false)
const importando = ref(false)
const detener = ref(false)
const hechas = ref(0)
const totalProgreso = ref(0)
const espera = ref('')
const error = ref('')
const origen = ref('')
const filas = ref([])
const columnas = ref({})
const avisos = ref([])
const resultado = ref(null)
const avisoResp = ref('')
const filtro = ref('todas')
const crearUbicaciones = ref(false)
const tiposRaiz = reactive({})

const normalizar = (t) =>
  String(t ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ')

const porcentaje = computed(() => (totalProgreso.value > 0 ? Math.round((hechas.value / totalProgreso.value) * 100) : 0))

const conteo = computed(() => {
  const c = { nuevo: 0, duplicado: 0, sin_serie: 0, error: 0 }
  for (const f of filas.value) c[f.estado]++
  return c
})
const pasaFiltro = (f, id) => {
  if (id === 'todas') return true
  const porImportar = f.estado === 'nuevo' || f.estado === 'sin_serie' // lo ya cargado deja de contar como pendiente de revisar
  if (id === 'resp') return porImportar && marcaResponsable(f) !== ''
  if (id === 'ubic') return porImportar && marcaUbicacion(f) === 'no_encontrada'
  return f.estado === id
}
const conteoFiltro = computed(() => Object.fromEntries(FILTROS.map((fl) => [fl.id, filas.value.filter((f) => pasaFiltro(f, fl.id)).length])))
const filasVisibles = computed(() => filas.value.filter((f) => pasaFiltro(f, filtro.value)))

/** Ubicaciones que el archivo menciona y no existen (y que el usuario no resolvió eligiendo una). */
const filasConUbicFaltante = computed(() => filas.value.filter((f) => f.estado !== 'error' && f.estado !== 'duplicado' && marcaUbicacion(f) === 'no_encontrada').length)
const hayUbicacionesFaltantes = computed(() => filasConUbicFaltante.value > 0)

const plan = computed(() => {
  if (!crearUbicaciones.value || !puedeCrearUbic.value) return { nodos: [], requiereTipoRaiz: [], errores: new Map(), porFila: new Map() }
  const candidatas = filas.value.filter((f) => f.incluir && !f.ubicacionId && (f.estado === 'nuevo' || f.estado === 'sin_serie'))
  return planificarUbicaciones(candidatas, { tiposRaiz: { ...tiposRaiz } })
})
const sinTipoRaiz = computed(() => plan.value.requiereTipoRaiz.length > 0)
const erroresPlan = computed(() => [...plan.value.errores].filter(([, msg]) => !/tipo/i.test(msg)))
const numeroFila = (id) => filas.value.find((f) => f.id === id)?.fila ?? id

const seleccionadas = computed(() => filasImportablesCarga(filas.value))
const hayFallidas = computed(() => filas.value.some((f) => f.fallo))

function familiasDe(f) {
  return familiasParaCarga(f.tipo, props.dominio)
}

function alCambiarDialogo(v) {
  if (!v) cerrar()
}

function bajarPlantilla(formato) {
  try {
    descargarPlantilla(formato, props.dominio)
  } catch {
    toast('No se pudo descargar aquí. Prueba en un navegador normal.', 'error')
  }
}

function aplicarTabla(tabla, nombreOrigen) {
  const r = construirCarga(tabla, { dominio: props.dominio })
  filas.value = r.filas
  columnas.value = r.columnas
  avisos.value = r.avisos
  origen.value = nombreOrigen
  filtro.value = 'todas'
  crearUbicaciones.value = false
  for (const k of Object.keys(tiposRaiz)) delete tiposRaiz[k]
}

async function cargar(leer, nombreOrigen) {
  error.value = ''
  resultado.value = null
  avisoResp.value = ''
  cargando.value = true
  try {
    aplicarTabla(await leer(), nombreOrigen)
    return true
  } catch (e) {
    filas.value = []
    error.value = e instanceof ImportError ? e.message : 'No se pudo procesar el archivo. Revisa que sea un Excel (.xlsx) o un CSV con encabezados.'
    return false
  } finally {
    cargando.value = false
  }
}

async function onArchivo(e) {
  const file = e.target.files?.[0]
  if (!file) return
  await cargar(() => leerArchivoCarga(file), file.name)
}

async function cargarPegado() {
  await cargar(() => Promise.resolve(tablaDeTextoPegado(pegado.value)), 'Texto pegado')
}

function marcarTodas(valor) {
  for (const f of filas.value) f.incluir = valor && (f.estado === 'nuevo' || f.estado === 'sin_serie')
}

const reevaluar = () => reevaluarCarga(filas.value, props.dominio)

function onTipo(f, tipo) {
  cambiarTipoCarga(f, tipo, props.dominio)
  reevaluar()
}
function onFamilia(f, familiaId) {
  f.familiaId = familiaId
  reevaluar()
}
function onCantidad(f, e) {
  const n = Number(e.target.value)
  f.cantidad = Number.isFinite(n) ? n : 0
  reevaluar()
}
function onCosto(f, e) {
  const raw = e.target.value
  const n = Number(raw)
  f.costo = raw !== '' && Number.isFinite(n) && n >= 0 ? n : undefined
}
function onEstado(f, valor) {
  f.estadoEquipo = valor
  reevaluar()
}
function onResponsable(f, id) {
  if (id) elegirResponsableFila(f, listParticipantes().find((p) => p.id === id))
  else quitarResponsableFila(f)
  reevaluar()
}
function onUbicacion(f, id) {
  elegirUbicacionFila(f, id)
  reevaluar()
}

watch(
  () => filas.value.map((f) => `${f.id}:${f.ubicacionId}`).join(','),
  () => {
    if (filasConUbicFaltante.value === 0) crearUbicaciones.value = false
  },
)

async function refrescarCaches() {
  // Para que el anti-duplicados vea lo que otra persona haya cargado mientras se revisaba la vista previa
  await Promise.all([loadComunesCache(), loadSistemasCache(), loadMantenimientoCache()])
}

async function ejecutar(sel) {
  importando.value = true
  detener.value = false
  espera.value = ''
  hechas.value = 0
  totalProgreso.value = sel.length
  try {
    await refrescarCaches()
    reevaluar() // por si otra persona ya cargó algo: pasa a «Duplicado» y no se envía
    const res = await importarCarga(filas.value, {
      dominio: props.dominio,
      quien: user.value?.displayName,
      archivo: origen.value,
      puedeCrearProveedores: puedeCrearProveedores.value,
      crearUbicaciones: crearUbicaciones.value && puedeCrearUbic.value,
      tiposRaiz: { ...tiposRaiz },
      onProgreso: (h, t) => {
        hechas.value = h
        totalProgreso.value = t
      },
      onEspera: (s) => {
        espera.value = s > 0 ? `esperando ${s} s por límite del servidor…` : ''
      },
      cancelar: () => detener.value,
    })
    espera.value = ''
    marcarFallosDeCarga(filas.value, res)
    resultado.value = res
    avisoResp.value = avisoResponsivas(res.asignadosSinResponsiva, props.dominio)
    await registrarResumenCarga({ archivo: origen.value, dominio: props.dominio, filas: filas.value.length, res, quien: user.value?.displayName })
    await refrescarCaches()
    reevaluar() // lo importado pasa a «Duplicado»
    // reevaluar no toca `fallo`: se conserva para el reintento
    bump()
    emit('imported')
    toast(
      res.interrumpida ? 'Carga detenida: lo guardado se conserva.' : `Carga lista: ${res.equipos + res.entradas} creados, ${res.omitidos} omitidos, ${res.errores.length} con error.`,
      res.errores.length || res.interrumpida ? 'info' : 'success',
    )
  } catch {
    toast('La carga se interrumpió. Lo ya guardado se conserva: vuelve a subir el mismo archivo y se omite lo existente.', 'error')
    try {
      await refrescarCaches()
      reevaluar()
    } catch {
      /* sin red: la vista previa queda como estaba */
    }
    bump()
  } finally {
    importando.value = false
  }
}

async function importar() {
  const sel = seleccionadas.value
  if (sel.length === 0) return
  if (crearUbicaciones.value && sinTipoRaiz.value) {
    toast('Elige el tipo (sucursal, CEDIS u oficina) de cada sitio nuevo, o desmarca «Crear las ubicaciones que falten».', 'error')
    return
  }
  const equipos = sel.filter((f) => f.tipo === 'equipo').reduce((s, f) => s + f.nuevas, 0)
  const entradas = sel.filter((f) => f.tipo === 'material').length
  const sinVincular = sel.filter((f) => f.tipo === 'equipo' && !f.responsableId && f.usuarioLegado && f.estadoEfectivo !== 'disponible').length
  const sinUbic = sel.filter((f) => !f.ubicacionId && !(crearUbicaciones.value && plan.value.porFila.has(f.id))).length
  const lineas = [`Se crearán ${equipos} equipo(s) y ${entradas} entrada(s) de material en ${nombreDominio.value}.`]
  if (sinVincular) lineas.push(`${sinVincular} fila(s) quedarán con el responsable solo como texto (se vincula después en «Sin persona vinculada»).`)
  if (sinUbic) lineas.push(`${sinUbic} fila(s) irán al stock maestro por no tener ubicación válida.`)
  lineas.push('Las filas ya cargadas se omiten solas. No se genera ninguna responsiva. ¿Continuar?')
  const ok = await confirm({ title: 'Cargar inventario', message: lineas.join(' '), confirmLabel: 'Importar' })
  if (!ok) return
  await ejecutar(sel)
}

async function reintentarFallidas() {
  // Vuelve a marcar solo las filas que fallaron (las demás ya son «Duplicado» tras reevaluar)
  for (const f of filas.value) {
    if (f.fallo && (f.estado === 'nuevo' || f.estado === 'sin_serie')) {
      f.incluir = true
    }
  }
  const sel = seleccionadas.value
  if (sel.length === 0) {
    toast('No quedan filas por reintentar.', 'info')
    return
  }
  await ejecutar(sel)
}

function descargarReporte() {
  const csv = reporteCsvCarga(filas.value, resultado.value)
  const base = (origen.value || 'carga').replace(/\.[^.]+$/, '').replace(/[^\w-]+/g, '_')
  descargarBlob(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }), `reporte-carga-${base}.csv`)
}

function cerrar() {
  if (importando.value) return
  emit('close')
}
</script>
