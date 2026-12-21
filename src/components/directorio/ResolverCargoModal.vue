<template>
  <AppModal :title="`Cobro de ${cargo.usuarioAfectado || 'la persona'}`" @close="emit('close')">
    <div class="mb-3 rounded-lg border border-border bg-bg p-3 text-[12.5px]">
      <p class="font-bold text-text">{{ nombreEquipo }}</p>
      <p class="text-text-muted">
        Valor calculado: <b class="text-text">{{ moneda.format(cargo.valorCalculado) }}</b> (no se edita) · A cobrar: <b class="text-vz-warning">{{ moneda.format(cargo.valorCobrado) }}</b>
      </p>
      <p class="text-text-muted">Estado actual: <b class="text-text">{{ ESTADO_COBRO_LABEL[cargo.estadoCobro] }}</b></p>
    </div>

    <!-- Estado de cobro -->
    <form class="flex flex-col gap-2.5" novalidate @submit.prevent="guardarEstado">
      <p class="text-[13px] font-extrabold text-text">Cambiar el estado de cobro</p>
      <AppField label="Nuevo estado">
        <select v-model="estado" :class="selectClass" data-test="nuevo-estado">
          <option v-for="e in opcionesEstado" :key="e" :value="e">{{ ESTADO_COBRO_LABEL[e] }}</option>
        </select>
      </AppField>
      <UbicacionSelect v-if="estado === 'recuperado'" v-model="ubicacionId" label="Ubicación donde queda el equipo recuperado *" titulo="Ubicación del equipo recuperado" placeholder="— Elige dónde se guarda —" />
      <AppField :label="exigeMotivo ? 'Motivo *' : 'Motivo (opcional)'">
        <input v-model="motivo" :class="inputClass" :placeholder="estado === 'recuperado' ? 'Ej. El trabajador lo entregó el día…' : estado === 'condonado' ? 'Ej. Dirección autorizó condonar el adeudo' : 'Referencia del descuento o pago'" maxlength="200" data-test="motivo-estado" />
      </AppField>
      <p v-if="estado === 'recuperado'" class="rounded-lg border border-vz-blue/25 bg-vz-blue/5 px-3 py-2 text-[12px] text-text-muted">El equipo regresa a inventario como «Disponible» (sin responsable) y queda su movimiento.</p>
      <p v-if="errorEstado" class="rounded-lg border border-vz-danger/30 bg-vz-danger/10 px-3 py-2 text-[12.5px] font-semibold text-vz-danger" data-test="error-estado">{{ errorEstado }}</p>
      <div class="flex justify-end">
        <button type="submit" :disabled="guardando" class="h-9 rounded-lg bg-vz-blue px-4 text-[13px] font-bold text-white hover:bg-primary-hover disabled:opacity-60" data-test="guardar-estado">Guardar estado</button>
      </div>
    </form>

    <!-- Valor cobrado -->
    <form class="mt-4 flex flex-col gap-2.5 border-t border-border pt-4" novalidate @submit.prevent="guardarValor">
      <p class="text-[13px] font-extrabold text-text">Ajustar el valor a cobrar</p>
      <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <AppField label="Valor a cobrar (MXN)">
          <input v-model="valor" type="number" min="0" step="0.01" :class="inputClass" data-test="nuevo-valor" />
        </AppField>
        <AppField label="Motivo del ajuste *">
          <input v-model="motivoValor" :class="inputClass" placeholder="Ej. Se acordó cobrar solo una parte" maxlength="200" data-test="motivo-valor" />
        </AppField>
      </div>
      <p v-if="errorValor" class="rounded-lg border border-vz-danger/30 bg-vz-danger/10 px-3 py-2 text-[12.5px] font-semibold text-vz-danger" data-test="error-valor">{{ errorValor }}</p>
      <div class="flex justify-end">
        <button type="submit" :disabled="guardando" class="h-9 rounded-lg border border-border bg-surface px-4 text-[13px] font-bold text-text hover:bg-surface-hover disabled:opacity-60" data-test="guardar-valor">Guardar valor</button>
      </div>
    </form>
  </AppModal>
</template>

<script setup>
import { computed, ref } from 'vue'
import AppModal from 'components/AppModal.vue'
import AppField from 'components/AppField.vue'
import UbicacionSelect from 'components/inventario/UbicacionSelect.vue'
import { inputClass, selectClass } from 'components/formClasses'
import { useToast } from 'src/composables/useToast'
import { useAuth } from 'src/lib/auth'
import { bump } from 'src/lib/reactive'
import { getEquipo } from 'src/lib/inventario/sistemas'
import { ESTADOS_COBRO, ESTADOS_COBRO_CON_MOTIVO, ESTADO_COBRO_LABEL, ajustarValorCobrado, cambiarEstadoCobro } from 'src/lib/inventario/cargosPerdida'

/** Cambia el estado de cobro o el valor a cobrar de UN cargo: solo Talento y Dirección (el servidor lo vuelve a validar). */
const props = defineProps({ cargo: { type: Object, required: true } })
const emit = defineEmits(['close', 'saved'])

const moneda = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' })
const toast = useToast()
const { user } = useAuth()

const opcionesEstado = computed(() => ESTADOS_COBRO.filter((e) => e !== props.cargo.estadoCobro))
const estado = ref(opcionesEstado.value[0])
const motivo = ref('')
const ubicacionId = ref(getEquipo(props.cargo.equipoId)?.ubicacionId ?? '')
const valor = ref(String(props.cargo.valorCobrado))
const motivoValor = ref('')
const errorEstado = ref('')
const errorValor = ref('')
const guardando = ref(false)
const exigeMotivo = computed(() => ESTADOS_COBRO_CON_MOTIVO.includes(estado.value))
const nombreEquipo = computed(() => {
  const e = getEquipo(props.cargo.equipoId)
  return e ? `${e.modelo || 'Equipo'}${e.numeroSerie ? ` · ${e.numeroSerie}` : ''}` : props.cargo.equipoId
})

async function guardarEstado() {
  errorEstado.value = ''
  guardando.value = true
  try {
    await cambiarEstadoCobro(props.cargo.id, estado.value, { motivo: motivo.value, ubicacionId: ubicacionId.value || undefined, role: user.value?.role })
    toast(`Cobro actualizado: ${ESTADO_COBRO_LABEL[estado.value]}.`)
    bump()
    emit('saved')
    emit('close')
  } catch (e) {
    errorEstado.value = e instanceof Error ? e.message : String(e)
  } finally {
    guardando.value = false
  }
}

async function guardarValor() {
  errorValor.value = ''
  guardando.value = true
  try {
    await ajustarValorCobrado(props.cargo.id, valor.value, { motivo: motivoValor.value, role: user.value?.role })
    toast('Valor a cobrar actualizado.')
    bump()
    emit('saved')
    emit('close')
  } catch (e) {
    errorValor.value = e instanceof Error ? e.message : String(e)
  } finally {
    guardando.value = false
  }
}
</script>
