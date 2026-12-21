<template>
  <div class="flex min-w-0 flex-col gap-1.5">
    <span v-if="label" class="text-[12.5px] font-semibold text-text">{{ label }}</span>
    <button
      type="button"
      :disabled="disabled"
      :aria-label="label || 'Elegir responsable'"
      class="flex h-9 w-full min-w-0 items-center justify-between gap-2 rounded-lg border border-border bg-bg px-2.5 text-left text-[13px] outline-none ring-vz-blue/30 focus:ring-2 disabled:opacity-60"
      @click="abrir"
    >
      <span :class="['min-w-0 flex-1 truncate', actual || legado ? 'text-text' : 'text-text-soft']">
        <template v-if="actual">{{ actual.nombre }}<span v-if="actual.puesto" class="text-text-soft"> · {{ actual.puesto }}</span></template>
        <template v-else-if="legado">{{ legado }} <span class="font-semibold text-vz-warning">(sin vincular)</span></template>
        <template v-else>{{ placeholder }}</template>
      </span>
      <span class="flex shrink-0 items-center gap-1">
        <span
          v-if="modelValue || legado"
          role="button"
          tabindex="0"
          class="flex h-5 w-5 items-center justify-center rounded text-text-soft hover:bg-surface-hover hover:text-text"
          aria-label="Quitar responsable"
          @click.stop="elegir('')"
          @keydown.enter.stop.prevent="elegir('')"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="h-3 w-3"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
        </span>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" class="h-4 w-4 text-text-soft"><path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7" /></svg>
      </span>
    </button>
    <p v-if="!actual && legado" class="text-[11.5px] leading-snug text-vz-warning">
      Responsable en texto libre (registro antiguo). Elige a la persona del Directorio para vincularlo.
    </p>
    <button v-if="puedeAltaPersona" type="button" class="self-start text-left text-[11.5px] font-semibold text-vz-blue hover:underline" @click="altaAbierta = true">
      ¿No está en el Directorio? Darlo de alta
    </button>

    <q-dialog v-model="abierto" @hide="busqueda = ''">
      <div class="flex max-h-[85vh] w-full flex-col rounded-2xl border border-border bg-surface shadow-xl" style="max-width: min(100vw - 24px, 30rem)">
        <div class="flex items-center justify-between gap-2 px-4 pt-4">
          <h2 class="text-[14px] font-extrabold text-text">Responsable del Directorio</h2>
          <button type="button" class="flex h-8 w-8 items-center justify-center rounded-lg text-text-muted hover:bg-surface-hover" aria-label="Cerrar" @click="abierto = false">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" class="h-4 w-4"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        </div>
        <div class="px-4 pb-2 pt-2">
          <input
            ref="buscador"
            v-model="busqueda"
            type="search"
            placeholder="Buscar por nombre, puesto, área o sucursal…"
            class="h-9 w-full rounded-lg border border-border bg-bg px-2.5 text-[13px] text-text outline-none ring-vz-blue/30 placeholder:text-text-soft focus:ring-2"
            @keydown.enter.prevent="elegirPrimera"
          />
          <p class="mt-1 text-[11px] text-text-soft">Solo personas activas del Directorio.</p>
        </div>
        <ul class="m-0 min-h-0 flex-1 list-none overflow-y-auto px-2 pb-2" role="listbox">
          <li v-if="sinResponsable">
            <button type="button" class="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-[13px] text-text-muted hover:bg-surface-hover" @click="elegir('')">
              <span class="font-semibold">{{ sinResponsable }}</span>
            </button>
          </li>
          <li v-for="p in visibles" :key="p.id">
            <button
              type="button"
              role="option"
              :aria-selected="p.id === modelValue"
              :class="`flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-[13px] text-text hover:bg-surface-hover ${p.id === modelValue ? 'bg-vz-blue/10 text-vz-blue' : ''}`"
              @click="elegir(p.id)"
            >
              <span class="min-w-0 flex-1">
                <span class="block truncate font-semibold">{{ p.nombre }}</span>
                <span class="block truncate text-[11.5px] text-text-muted">{{ detalle(p) }}</span>
              </span>
            </button>
          </li>
          <li v-if="visibles.length === 0" class="px-3 py-6 text-center text-[12.5px] text-text-soft">
            No hay personas activas que coincidan con «{{ busqueda }}».
          </li>
        </ul>
        <div v-if="puedeAltaPersona" class="border-t border-border px-4 py-2.5">
          <button type="button" class="text-[12px] font-semibold text-vz-blue hover:underline" @click="abrirAlta">¿No está en el Directorio? Darlo de alta</button>
        </div>
      </div>
    </q-dialog>

    <ParticipanteModal v-if="altaAbierta" @close="altaAbierta = false" @saved="onAlta" />
  </div>
</template>

<script setup>
import { computed, nextTick, ref } from 'vue'
import ParticipanteModal from 'components/directorio/ParticipanteModal.vue'
import { getParticipante, listParticipantes, nombreUbicacionParticipante } from 'src/lib/compras'
import { contieneTodas, normalizarTexto } from 'src/lib/inventario/ubicaciones'
import { canManageDirectorio } from 'src/lib/access'
import { useAuth } from 'src/lib/auth'

/**
 * Selector de RESPONSABLE ligado al Directorio (personas ACTIVAS, con búsqueda por nombre, puesto, área o sucursal).
 * - v-model: id de la persona (`responsableId`; '' = sin responsable). `@seleccionar` entrega la persona completa (o undefined) para copiar nombre y puesto.
 * - `legado`: texto libre de un registro antiguo (aún sin vincular); se muestra con aviso y precarga la búsqueda.
 * - Quien administra el Directorio (`canManageDirectorio`) ve «¿No está en el Directorio? Darlo de alta».
 */
const props = defineProps({
  modelValue: { type: String, default: '' },
  legado: { type: String, default: '' },
  label: { type: String, default: '' },
  placeholder: { type: String, default: '— Sin responsable —' },
  sinResponsable: { type: String, default: '' },
  /** Oculta el enlace «Darlo de alta» (p. ej. en el panel de vinculación, que ya tiene su propia acción). */
  sinAlta: Boolean,
  disabled: Boolean,
})
const emit = defineEmits(['update:modelValue', 'seleccionar'])

const { user } = useAuth()
const puedeAltaPersona = computed(() => !props.sinAlta && Boolean(user.value) && canManageDirectorio(user.value.role))

const abierto = ref(false)
const altaAbierta = ref(false)
const busqueda = ref('')
const buscador = ref(null)

const actual = computed(() => (props.modelValue ? getParticipante(props.modelValue) : undefined))

const visibles = computed(() => {
  const lista = listParticipantes()
  if (!normalizarTexto(busqueda.value)) return lista
  return lista.filter((p) => contieneTodas(normalizarTexto(`${p.nombre} ${p.puesto ?? ''} ${p.area ?? ''} ${nombreUbicacionParticipante(p) ?? ''}`), busqueda.value))
})

function detalle(p) {
  return [p.puesto, p.area, nombreUbicacionParticipante(p)].filter(Boolean).join(' · ') || 'Sin puesto ni área'
}

function abrir() {
  if (props.disabled) return
  if (!props.modelValue && props.legado) busqueda.value = props.legado
  abierto.value = true
  nextTick(() => setTimeout(() => buscador.value?.focus(), 50))
}

function elegir(id) {
  emit('update:modelValue', id)
  emit('seleccionar', id ? getParticipante(id) : undefined)
  abierto.value = false
}

function elegirPrimera() {
  if (visibles.value.length > 0 && busqueda.value) elegir(visibles.value[0].id)
}

function abrirAlta() {
  abierto.value = false
  altaAbierta.value = true
}

function onAlta(nuevo) {
  altaAbierta.value = false
  if (nuevo?.id) elegir(nuevo.id)
}
</script>
