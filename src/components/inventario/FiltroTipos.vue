<template>
  <div v-if="conteo.some((c) => c.tipo)" class="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="Filtrar por tipo">
    <button type="button" :class="clase(modelValue === null)" @click="emit('update:modelValue', null)">Todos · {{ items.length }}</button>
    <button v-for="c in conteo" :key="c.tipo" type="button" :class="clase(modelValue === c.tipo)" @click="emit('update:modelValue', c.tipo)">
      {{ c.tipo || 'Sin tipo' }} · {{ c.n }}
    </button>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { contarPorTipo } from 'src/lib/inventario/tiposArticulo'

/** Botones «Taladro · 3» sobre la lista de una familia de Mantenimiento. `null` = todos; '' = sin tipo. */
const props = defineProps({
  items: { type: Array, required: true },
  modelValue: { type: String, default: null },
})
const emit = defineEmits(['update:modelValue'])
const conteo = computed(() => contarPorTipo(props.items))
const clase = (activo) =>
  `rounded-full border px-3 py-1 text-[12px] font-bold ${activo ? 'border-vz-blue bg-vz-blue text-white' : 'border-border bg-surface text-text-muted hover:bg-surface-hover'}`
</script>
