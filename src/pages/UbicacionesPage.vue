<template>
  <div class="mx-auto flex h-full max-w-5xl flex-col px-4 py-6 sm:px-6">
    <div v-if="!permitido" class="m-auto max-w-sm rounded-2xl border border-border bg-surface p-8 text-center shadow-lg">
      <h1 class="text-[16px] font-extrabold text-text">Sin acceso</h1>
      <p class="mt-2 text-[13px] text-text-muted">El árbol de ubicaciones lo administran Dirección, Talento, Soporte y Mantenimiento.</p>
    </div>

    <template v-else>
      <div class="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div class="min-w-0">
          <h1 class="text-[15px] font-extrabold text-text">Ubicaciones</h1>
          <p class="text-[12.5px] text-text-muted">
            Dónde está cada artículo: sitios (sucursal, CEDIS u oficina) y, dentro de ellos, pisos, áreas, bodegas, salas y anaqueles (hasta {{ PROFUNDIDAD_MAX_UBICACIONES }} niveles).
            Nada se borra: una ubicación se da de baja con motivo y queda en el historial.
          </p>
        </div>
        <button type="button" class="h-9 shrink-0 rounded-lg bg-vz-blue px-3 text-[13px] font-bold text-white hover:bg-primary-hover" @click="abrir('crear')">+ Nueva sucursal o sitio</button>
      </div>

      <div class="mb-3 flex flex-wrap items-center gap-2">
        <input
          v-model="busqueda"
          type="search"
          placeholder="Buscar por nombre, código o ruta…"
          aria-label="Buscar ubicaciones"
          class="h-9 min-w-0 flex-1 basis-56 rounded-lg border border-border bg-surface px-2.5 text-[13px] text-text outline-none ring-vz-blue/30 placeholder:text-text-soft focus:ring-2"
        />
        <button type="button" class="h-9 rounded-lg border border-border bg-surface px-3 text-[12px] font-bold text-text-muted hover:bg-surface-hover" @click="expandirTodo">Expandir todo</button>
        <button type="button" class="h-9 rounded-lg border border-border bg-surface px-3 text-[12px] font-bold text-text-muted hover:bg-surface-hover" @click="contraerTodo">Contraer todo</button>
        <label class="flex h-9 items-center gap-1.5 text-[12px] font-semibold text-text-muted">
          <input v-model="mostrarInactivas" type="checkbox" class="h-3.5 w-3.5" />
          Mostrar inactivas
        </label>
      </div>
      <p class="mb-2 text-[11.5px] text-text-soft">
        Conteos de {{ dominio === 'sistemas' ? 'Sistemas' : dominio === 'mantenimiento' ? 'Mantenimiento' : 'todo el inventario' }}: equipos{{ dominio === 'sistemas' ? '' : ' y material con existencia' }} por ubicación; entre paréntesis, con lo que hay dentro de sus ubicaciones hijas.
      </p>

      <div class="min-w-0 flex-1 overflow-y-auto overflow-x-hidden pb-8">
        <div v-if="filas.length === 0" class="rounded-xl border border-dashed border-border p-8 text-center text-[13px] text-text-soft">
          {{ busqueda ? `Ninguna ubicación coincide con «${busqueda}».` : 'Todavía no hay ubicaciones.' }}
        </div>
        <ul v-else class="m-0 flex list-none flex-col gap-1.5 p-0" role="tree">
          <li
            v-for="f in filas"
            :key="f.ubicacion.id"
            role="treeitem"
            :aria-level="f.nivel"
            :aria-expanded="f.hijos.length > 0 ? estaExpandido(f) : undefined"
            :class="`rounded-lg border p-2.5 ${f.ubicacion.activo ? 'border-border bg-surface' : 'border-dashed border-border bg-bg opacity-80'} ${coincide(f) ? 'ring-2 ring-vz-blue/40' : ''}`"
            :style="{ marginLeft: `${(f.nivel - 1) * 14}px` }"
          >
            <div class="flex min-w-0 items-center gap-1.5">
              <button
                v-if="f.hijos.length > 0"
                type="button"
                class="flex h-6 w-6 shrink-0 items-center justify-center rounded text-text-muted hover:bg-surface-hover"
                :aria-label="estaExpandido(f) ? `Contraer ${f.ubicacion.nombre}` : `Expandir ${f.ubicacion.nombre}`"
                @click="alternar(f)"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" :class="`h-3.5 w-3.5 transition-transform ${estaExpandido(f) ? 'rotate-90' : ''}`"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7" /></svg>
              </button>
              <span v-else class="h-6 w-6 shrink-0" aria-hidden="true" />
              <span class="min-w-0 flex-1 truncate text-[13.5px] font-bold text-text" :title="f.ubicacion.nombre">{{ f.ubicacion.nombre }}</span>
              <span class="shrink-0 rounded bg-surface-hover px-1.5 py-0.5 text-[10.5px] font-bold text-text-muted">{{ TIPO_UBICACION_LABEL[f.ubicacion.tipo] ?? f.ubicacion.tipo }}</span>
              <span v-if="f.ubicacion.activo && f.ubicacion.tipo === 'sucursal' && typeof f.ubicacion.lat !== 'number'" class="shrink-0 rounded bg-vz-warning/15 px-1.5 py-0.5 text-[10.5px] font-bold text-vz-warning">Sin punto en el mapa</span>
              <span v-if="!f.ubicacion.activo" class="shrink-0 rounded bg-vz-warning/15 px-1.5 py-0.5 text-[10.5px] font-bold text-vz-warning">Inactiva</span>
            </div>
            <p class="mt-0.5 pl-[30px] text-[11.5px] text-text-muted">
              <template v-if="f.ubicacion.codigo">Código {{ f.ubicacion.codigo }} · </template>
              Equipos: <span class="font-semibold text-text">{{ conteo(f).equipos }}</span><template v-if="f.hijos.length > 0 && conteo(f).equiposTotal !== conteo(f).equipos"> ({{ conteo(f).equiposTotal }})</template>
              <template v-if="dominio !== 'sistemas'">
                · Material: <span class="font-semibold text-text">{{ conteo(f).materiales }}</span><template v-if="f.hijos.length > 0 && conteo(f).materialesTotal !== conteo(f).materiales"> ({{ conteo(f).materialesTotal }})</template>
              </template>
              <template v-if="f.hijos.length > 0"> · {{ f.hijos.length }} dentro</template>
            </p>
            <p v-if="f.ubicacion.notas" class="pl-[30px] text-[11.5px] text-text-soft">{{ f.ubicacion.notas }}</p>
            <p v-if="!f.ubicacion.activo && f.ubicacion.motivoBaja" class="pl-[30px] text-[11.5px] text-vz-warning">Baja: {{ f.ubicacion.motivoBaja }}</p>
            <div class="mt-1.5 flex flex-wrap gap-1.5 pl-[30px]">
              <template v-if="f.ubicacion.activo">
                <button v-if="f.nivel < PROFUNDIDAD_MAX_UBICACIONES" type="button" :class="botonClase" @click="abrir('crear', f.ubicacion)">+ Dentro</button>
                <button type="button" :class="botonClase" @click="abrir('editar', f.ubicacion)">Editar</button>
                <button type="button" :class="botonClase" @click="abrir('mover', f.ubicacion)">Mover</button>
                <button type="button" :class="`${botonClase} text-vz-danger`" @click="abrir('baja', f.ubicacion)">Dar de baja</button>
              </template>
              <button v-else type="button" :class="botonClase" @click="abrir('reactivar', f.ubicacion)">Reactivar</button>
            </div>
          </li>
        </ul>
      </div>
    </template>

    <UbicacionModal v-if="modal" :modo="modal.modo" :nodo="modal.nodo" @close="modal = null" />
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import UbicacionModal from 'components/inventario/UbicacionModal.vue'
import { useAuth } from 'src/lib/auth'
import { canManageUbicaciones, dominioDeVista } from 'src/lib/access'
import { listUbicacionesTodas } from 'src/lib/inventario/comunes'
import { PROFUNDIDAD_MAX_UBICACIONES, TIPO_UBICACION_LABEL, aplanarArbol, buscarEnArbol, construirArbol } from 'src/lib/inventario/ubicaciones'
import { conteosPorUbicacion } from 'src/lib/inventario/gestionUbicaciones'

/** Árbol de ubicaciones: expandir/contraer, conteos con subtotales, alta de hijos, edición, mover, baja/reactivación con motivo y búsqueda. */
const { user } = useAuth()
const permitido = computed(() => (user.value ? canManageUbicaciones(user.value.role) : false))
/** Cada custodio ve los conteos de su dominio; Dirección, todos. */
const dominio = computed(() => (user.value ? dominioDeVista(user.value.role) : undefined))

const botonClase = 'rounded-md border border-border px-2 py-1 text-[11.5px] font-semibold text-vz-blue hover:bg-surface-hover'

const busqueda = ref('')
const mostrarInactivas = ref(false)
const expandidos = ref(new Set())
const modal = ref(null)

const todas = computed(() => listUbicacionesTodas())
const arbol = computed(() => construirArbol(todas.value, { incluirInactivos: mostrarInactivas.value }))
const resultadoBusqueda = computed(() => buscarEnArbol(todas.value, busqueda.value, { incluirInactivos: mostrarInactivas.value }))
const buscando = computed(() => busqueda.value.trim() !== '')
const conteos = computed(() => conteosPorUbicacion(dominio.value))

const filas = computed(() =>
  buscando.value
    ? aplanarArbol(arbol.value, null, (n) => resultadoBusqueda.value.visibles.has(n.ubicacion.id))
    : aplanarArbol(arbol.value, expandidos.value),
)

const VACIO = { equipos: 0, materiales: 0, equiposTotal: 0, materialesTotal: 0 }
const conteo = (f) => conteos.value.get(f.ubicacion.id) ?? VACIO
const coincide = (f) => buscando.value && resultadoBusqueda.value.coinciden.has(f.ubicacion.id)
const estaExpandido = (f) => buscando.value || expandidos.value.has(f.ubicacion.id)

function alternar(f) {
  if (buscando.value) return
  const s = new Set(expandidos.value)
  if (s.has(f.ubicacion.id)) s.delete(f.ubicacion.id)
  else s.add(f.ubicacion.id)
  expandidos.value = s
}
function expandirTodo() {
  expandidos.value = new Set(todas.value.filter((u) => todas.value.some((h) => h.padreId === u.id)).map((u) => u.id))
}
function contraerTodo() {
  expandidos.value = new Set()
}

/** Abre la acción; tras crear o mover se deja abierto el padre para ver el resultado. */
function abrir(modo, nodo) {
  if (nodo && (modo === 'crear')) expandidos.value = new Set([...expandidos.value, nodo.id])
  modal.value = { modo, nodo }
}
</script>
