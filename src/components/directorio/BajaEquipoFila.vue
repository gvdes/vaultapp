<template>
  <div class="rounded-lg border border-border bg-bg p-3 text-[12.5px]" :data-test="`baja-equipo-${equipo.id}`">
    <div class="flex flex-wrap items-start justify-between gap-2">
      <div class="min-w-0">
        <p class="break-words font-bold text-text">{{ nombreCortoEquipo(equipo) }}</p>
        <p class="text-text-muted">
          {{ familia?.nombre ?? 'Equipo' }} · {{ ESTADO_LABEL[equipo.estado] ?? equipo.estado }}
          <template v-if="equipo.fechaAsignacion"> · entregado el {{ fecha(equipo.fechaAsignacion) }}</template>
          · valor calculado hoy <b class="text-text">{{ currency.format(valorCalculado) }}</b>
        </p>
      </div>
      <span class="rounded-full bg-vz-warning/15 px-2 py-0.5 text-[10.5px] font-bold text-vz-warning">Pendiente</span>
    </div>

    <p v-if="!puedeResolver" class="mt-2 rounded-md border border-border bg-surface px-2.5 py-1.5 text-text-muted" data-test="de-otro-custodio">
      Pendiente: lo resuelve <b class="text-text">{{ custodio }}</b> (equipo de {{ dominio === 'mantenimiento' ? 'Mantenimiento' : 'Sistemas' }}). Tu rol no registra devoluciones ni cargos de ese inventario.
    </p>

    <template v-else>
      <div v-if="!modo" class="mt-2 flex flex-wrap gap-2">
        <button type="button" class="h-8 rounded-lg bg-vz-success px-3 text-[12.5px] font-bold text-white hover:opacity-90" data-test="btn-devuelto" @click="modo = 'devuelto'">Devuelto</button>
        <button type="button" class="h-8 rounded-lg border border-vz-danger/40 bg-surface px-3 text-[12.5px] font-bold text-vz-danger hover:bg-surface-hover" data-test="btn-no-devuelto" @click="noDevuelto = true">No devuelto (cargo)</button>
      </div>

      <form v-else class="mt-3 flex flex-col gap-2.5 rounded-lg border border-vz-success/30 bg-surface p-3" novalidate @submit.prevent="registrarDevolucion">
        <p class="font-bold text-text">Registrar la devolución</p>
        <UbicacionSelect v-model="ubicacionId" label="Ubicación donde queda el equipo *" titulo="Ubicación destino del equipo devuelto" placeholder="— Elige dónde se guarda —" />
        <span v-if="intento && !ubicacionId" class="-mt-1.5 text-[11.5px] font-semibold text-vz-danger">La ubicación destino es obligatoria.</span>
        <AppField label="Estado físico al recibirlo *">
          <select v-model="estadoFisico" :class="selectClass" data-test="estado-fisico">
            <option v-for="e in ESTADOS_FISICOS_DEVOLUCION" :key="e.id" :value="e.id">{{ e.label }}</option>
          </select>
        </AppField>
        <AppField label="Foto del equipo (opcional)">
          <input type="file" accept="image/*" :class="inputClass" @change="subirFoto" />
        </AppField>
        <img v-if="fotoUrl" :src="fotoUrl" alt="Foto del equipo devuelto" class="h-20 w-20 rounded-lg border border-border object-cover" />
        <AppField label="Notas (opcional)">
          <input v-model="notas" :class="inputClass" placeholder="Accesorios, detalles, quién lo recibió…" maxlength="200" />
        </AppField>
        <p v-if="error" class="rounded-lg border border-vz-danger/30 bg-vz-danger/10 px-3 py-2 font-semibold text-vz-danger">{{ error }}</p>
        <div class="flex justify-end gap-2">
          <button type="button" class="h-8 rounded-lg border border-border bg-surface px-3 text-[12.5px] font-bold text-text hover:bg-surface-hover" @click="modo = null">Cancelar</button>
          <button type="submit" :disabled="guardando" class="h-8 rounded-lg bg-vz-success px-3 text-[12.5px] font-bold text-white hover:opacity-90 disabled:opacity-60" data-test="btn-registrar-devolucion">
            {{ guardando ? 'Registrando…' : 'Registrar devolución' }}
          </button>
        </div>
      </form>
    </template>

    <BajaPerdidaModal
      v-if="noDevuelto"
      :equipo="equipo"
      :participante-id="participante.id"
      :autorizado-por="user?.displayName"
      no-devuelto
      @close="noDevuelto = false"
      @saved="emit('resuelto')"
    />
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import AppField from 'components/AppField.vue'
import UbicacionSelect from 'components/inventario/UbicacionSelect.vue'
import BajaPerdidaModal from 'components/inventario/BajaPerdidaModal.vue'
import { inputClass, selectClass } from 'components/formClasses'
import { useAuth } from 'src/lib/auth'
import { useToast } from 'src/composables/useToast'
import { bump } from 'src/lib/reactive'
import { getFamilia } from 'src/lib/inventario/comunes'
import { calcularValorDepreciado } from 'src/lib/inventario/depreciacion'
import { uploadFoto } from 'src/lib/inventario/storage'
import { ESTADOS_FISICOS_DEVOLUCION, nombreCortoEquipo, registrarDevolucionBaja } from 'src/lib/inventario/bajaPersonal'
import { parseLocalDate } from 'src/lib/dateUtils'

const props = defineProps({
  equipo: { type: Object, required: true },
  participante: { type: Object, required: true },
  dominio: { type: String, default: 'sistemas' },
  puedeResolver: { type: Boolean, default: true },
})
const emit = defineEmits(['resuelto'])

const currency = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' })
const ESTADO_LABEL = { disponible: 'Disponible', asignado: 'Asignado', danado: 'Dañado', en_reparacion: 'En reparación', baja: 'Baja' }
const { user } = useAuth()
const toast = useToast()

const familia = computed(() => getFamilia(props.equipo.familiaId))
const valorCalculado = computed(() => (familia.value ? calcularValorDepreciado(props.equipo, familia.value) : props.equipo.costoTotal))
const custodio = computed(() => (props.dominio === 'mantenimiento' ? 'la Gerencia de Mantenimiento (o Dirección)' : 'Soporte e Infraestructura (o Dirección)'))
const fecha = (d) => parseLocalDate(d).toLocaleDateString('es-MX', { day: '2-digit', month: 'short', year: 'numeric' })

const modo = ref(null)
const noDevuelto = ref(false)
const ubicacionId = ref('')
const estadoFisico = ref('bueno')
const fotoUrl = ref('')
const notas = ref('')
const intento = ref(false)
const guardando = ref(false)
const error = ref('')

async function subirFoto(e) {
  const file = e.target.files?.[0]
  if (!file) return
  try {
    fotoUrl.value = await uploadFoto(props.equipo.id, file)
  } catch {
    error.value = 'No se pudo subir la foto; puedes registrar la devolución sin ella.'
  }
}

async function registrarDevolucion() {
  intento.value = true
  error.value = ''
  if (!ubicacionId.value) return
  guardando.value = true
  try {
    await registrarDevolucionBaja({
      equipo: props.equipo,
      participante: props.participante,
      ubicacionId: ubicacionId.value,
      estadoFisico: estadoFisico.value,
      fotoUrl: fotoUrl.value || undefined,
      notas: notas.value,
      registradoPor: user.value?.displayName,
      autorizadoPor: user.value?.displayName,
    })
    toast(`Devolución registrada: ${nombreCortoEquipo(props.equipo)}.`)
    bump()
    emit('resuelto')
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e)
    toast(error.value, 'error')
  } finally {
    guardando.value = false
  }
}
</script>
