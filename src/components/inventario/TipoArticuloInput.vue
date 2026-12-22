<template>
  <AppField label="Tipo (taladro, caladora, escalera…)">
    <input
      :value="modelValue"
      :list="idLista"
      :class="inputClass"
      :disabled="disabled"
      maxlength="80"
      placeholder="Elige de la lista o escribe uno nuevo"
      @input="(e) => emit('update:modelValue', e.target.value)"
    />
    <datalist :id="idLista">
      <option v-for="t in opciones" :key="t" :value="t" />
    </datalist>
  </AppField>
</template>

<script setup>
import { computed, useId } from 'vue'
import AppField from 'components/AppField.vue'
import { inputClass } from 'components/formClasses'
import { listMateriales } from 'src/lib/inventario/mantenimiento'
import { listEquiposPorFamilia } from 'src/lib/inventario/sistemas'
import { tiposDeFamilia } from 'src/lib/inventario/tiposArticulo'

/** «Tipo» de un artículo de Mantenimiento: lista de sugerencias de la familia (catálogo + lo ya capturado) y texto libre. */
const props = defineProps({
  modelValue: { type: String, default: '' },
  familiaId: { type: String, required: true },
  disabled: Boolean,
})
const emit = defineEmits(['update:modelValue'])
const idLista = useId()

const opciones = computed(() => {
  const usados = [...listEquiposPorFamilia(props.familiaId), ...listMateriales().filter((m) => m.familiaId === props.familiaId)].map((x) => x.tipoArticulo)
  return tiposDeFamilia(props.familiaId, usados)
})
</script>
