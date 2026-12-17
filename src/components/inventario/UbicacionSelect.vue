<template>
  <div class="flex min-w-0 flex-col gap-1.5">
    <span v-if="label" class="text-[12.5px] font-semibold text-text">{{ label }}</span>
    <button
      type="button"
      :disabled="disabled"
      :aria-label="label || 'Elegir ubicación'"
      :class="[
        'flex w-full min-w-0 items-center justify-between gap-2 rounded-lg border border-border bg-bg px-2.5 text-left text-[13px] outline-none ring-vz-blue/30 focus:ring-2 disabled:opacity-60',
        compacto ? 'h-9 bg-surface text-[12px] font-bold hover:bg-surface-hover' : 'h-9',
      ]"
      @click="abrir"
    >
      <span :class="['min-w-0 flex-1 truncate', textoMostrado ? 'text-text' : 'text-text-soft']" :title="textoMostrado">{{ textoMostrado || placeholder }}</span>
      <span class="flex shrink-0 items-center gap-1">
        <span
          v-if="clearable && modelValue"
          role="button"
          tabindex="0"
          class="flex h-5 w-5 items-center justify-center rounded text-text-soft hover:bg-surface-hover hover:text-text"
          aria-label="Quitar ubicación"
          @click.stop="elegir('')"
          @keydown.enter.stop.prevent="elegir('')"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="h-3 w-3"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
        </span>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" class="h-4 w-4 text-text-soft"><path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7" /></svg>
      </span>
    </button>

    <q-dialog v-model="abierto" @hide="busqueda = ''">
      <div class="flex max-h-[85vh] w-full flex-col rounded-2xl border border-border bg-surface shadow-xl" style="max-width: min(100vw - 24px, 30rem)">
        <div class="flex items-center justify-between gap-2 px-4 pt-4">
          <h2 class="text-[14px] font-extrabold text-text">{{ titulo }}</h2>
          <button type="button" class="flex h-8 w-8 items-center justify-center rounded-lg text-text-muted hover:bg-surface-hover" aria-label="Cerrar" @click="abierto = false">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" class="h-4 w-4"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        </div>
        <div class="px-4 pb-2 pt-2">
          <input
            ref="buscador"
            v-model="busqueda"
            type="search"
            placeholder="Buscar por nombre, código o ruta…"
            class="h-9 w-full rounded-lg border border-border bg-bg px-2.5 text-[13px] text-text outline-none ring-vz-blue/30 placeholder:text-text-soft focus:ring-2"
            @keydown.enter.prevent="elegirPrimera"
          />
        </div>
        <ul class="m-0 min-h-0 flex-1 list-none overflow-y-auto px-2 pb-3" role="listbox">
          <li v-if="todas">
            <button type="button" :class="filaClase(!modelValue)" @click="elegir('')">
              <span class="font-semibold">{{ todas }}</span>
            </button>
          </li>
          <li v-for="o in visibles" :key="o.id">
            <button
              type="button"
              role="option"
              :aria-selected="o.id === modelValue"
              :class="filaClase(o.id === modelValue)"
              :style="busqueda ? undefined : { paddingLeft: `${8 + (o.nivel - 1) * 16}px` }"
              @click="elegir(o.id)"
            >
              <span class="min-w-0 flex-1">
                <span class="block truncate font-semibold">{{ busqueda ? o.ruta : o.nombre }}</span>
                <span v-if="o.codigo" class="block truncate text-[11px] text-text-soft">{{ o.codigo }}</span>
              </span>
              <span class="shrink-0 rounded bg-surface-hover px-1.5 py-0.5 text-[10px] font-bold text-text-muted">{{ TIPO_UBICACION_LABEL[o.tipo] ?? o.tipo }}</span>
            </button>
          </li>
          <li v-if="visibles.length === 0" class="px-3 py-6 text-center text-[12.5px] text-text-soft">No hay ubicaciones que coincidan con «{{ busqueda }}».</li>
        </ul>
      </div>
    </q-dialog>
  </div>
</template>

<script setup>
import { computed, nextTick, ref } from 'vue'
import { getUbicacion, nombreUbicacion, opcionesUbicacion } from 'src/lib/inventario/comunes'
import { TIPO_UBICACION_LABEL, contieneTodas, normalizarTexto } from 'src/lib/inventario/ubicaciones'

/**
 * Selector de ubicación con RUTA COMPLETA («Sucursal › Piso 2 › Bodega») y búsqueda. Reutilizable en formularios y filtros.
 * - v-model: id de la ubicación ('' = ninguna).
 * - `todas`: texto de la opción «sin filtro» (para filtros: «Todas las ubicaciones»); sin él no hay opción vacía.
 * - `soloSitios`: solo raíces (sucursal/CEDIS/oficina). `excluir`: ids que NO se pueden elegir (ni sus descendientes), p. ej. al mover un nodo.
 * - `incluirInactivas`: también las dadas de baja (solo para consultas históricas).
 * Una ubicación ya guardada que luego se dio de baja se sigue mostrando (con su ruta) sin ofrecerla como opción nueva.
 */
const props = defineProps({
  modelValue: { type: String, default: '' },
  label: { type: String, default: '' },
  placeholder: { type: String, default: '— Selecciona —' },
  titulo: { type: String, default: 'Elegir ubicación' },
  todas: { type: String, default: '' },
  soloSitios: Boolean,
  excluir: { type: Array, default: () => [] },
  incluirInactivas: Boolean,
  clearable: Boolean,
  disabled: Boolean,
  compacto: Boolean,
})
const emit = defineEmits(['update:modelValue', 'seleccionar'])

const abierto = ref(false)
const busqueda = ref('')
const buscador = ref(null)

const opciones = computed(() => opcionesUbicacion({ soloSitios: props.soloSitios, excluir: props.excluir, incluirInactivos: props.incluirInactivas }))
const visibles = computed(() => {
  if (!normalizarTexto(busqueda.value)) return opciones.value
  return opciones.value.filter((o) => contieneTodas(normalizarTexto(`${o.ruta} ${o.codigo ?? ''}`), busqueda.value))
})

const textoMostrado = computed(() => {
  if (!props.modelValue) return props.todas || ''
  const u = getUbicacion(props.modelValue)
  return nombreUbicacion(props.modelValue, '') + (u && !u.activo ? ' (inactiva)' : '')
})

function filaClase(activa) {
  return `flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-[13px] text-text hover:bg-surface-hover ${activa ? 'bg-vz-blue/10 text-vz-blue' : ''}`
}

function abrir() {
  if (props.disabled) return
  abierto.value = true
  nextTick(() => setTimeout(() => buscador.value?.focus(), 50))
}

function elegir(id) {
  emit('update:modelValue', id)
  emit('seleccionar', id ? getUbicacion(id) : undefined)
  abierto.value = false
}

function elegirPrimera() {
  if (visibles.value.length > 0 && busqueda.value) elegir(visibles.value[0].id)
}
</script>
