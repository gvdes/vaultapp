<template>
  <AppModal :title="tieneEquipos ? `Baja de personal: ${participante.nombre}` : `Desactivar a ${participante.nombre}`" :wide="tieneEquipos" @close="emit('close')">
    <form class="flex flex-col gap-3" novalidate @submit.prevent="confirmar">
      <p class="text-[13px] text-text-muted">
        La persona deja de aparecer en el directorio de responsables y de recibir avisos. <b class="text-text">No se borra nada</b>: su historial se conserva y puedes reactivarla cuando
        quieras.
      </p>

      <!-- Asistente «Baja de personal»: equipos a su nombre -->
      <section v-if="tieneEquipos" class="flex flex-col gap-2 rounded-xl border border-vz-warning/40 bg-vz-warning/5 p-3" data-test="baja-equipos">
        <div>
          <p class="text-[13px] font-extrabold text-text">Antes de dar de baja: verifica sus equipos</p>
          <p class="text-[12px] text-text-muted">
            {{ participante.nombre }} tiene <b class="text-text">{{ sit.pendientes }}</b> {{ sit.pendientes === 1 ? 'equipo' : 'equipos' }} a su nombre. Por cada uno registra si lo
            <b class="text-text">devolvió</b> (queda disponible en la ubicación que elijas) o <b class="text-text">no lo devolvió</b> (se da de baja con un cargo por el valor depreciado, que Talento resuelve
            después: descuento en finiquito, pago, condonación o recuperación).
          </p>
        </div>
        <BajaEquipoFila v-for="x in [...sit.propios, ...sit.otros]" :key="x.equipo.id" :equipo="x.equipo" :participante="participante" :dominio="x.dominio" :puede-resolver="sit.propios.includes(x)" @resuelto="bump" />
        <p v-if="sit.otros.length > 0" class="rounded-md border border-border bg-surface px-2.5 py-1.5 text-[12px] text-text-muted" data-test="pendiente-otro-custodio">
          Faltan {{ sit.otros.length }} {{ sit.otros.length === 1 ? 'equipo' : 'equipos' }} que debe resolver su custodio (Soporte, Mantenimiento o Dirección): hasta entonces no se puede confirmar la baja. Cuando estén resueltos, aquí mismo podrás confirmarla con el motivo.
        </p>
      </section>

      <div v-if="sit.legado.length > 0" class="rounded-lg border border-vz-warning/40 bg-vz-warning/10 p-3 text-[12px] text-text" data-test="aviso-legado">
        <p class="font-bold text-vz-warning">Hay equipos con el nombre de esta persona escrito a mano</p>
        <p class="mt-0.5">
          {{ listaCortaEquipos(sit.legado, 5) }}: figuran con su nombre pero no están vinculados al Directorio, así que no bloquean la baja. Revísalos en «Equipos sin persona vinculada» (Inventario) y devuélvelos o vincúlalos antes de confirmar.
        </p>
      </div>

      <div v-if="criticos.length > 0" class="rounded-lg border border-vz-warning/40 bg-vz-warning/10 p-3 text-[12px] text-text">
        <p class="font-bold text-vz-warning">Atención: es el único titular activo de un rol crítico</p>
        <p v-for="c in criticos" :key="c.id" class="mt-0.5">
          <b>{{ c.label }}</b>: {{ c.consecuencia }}. Conviene asignar el rol a otra persona antes (o justo después).
        </p>
      </div>

      <AppField label="Motivo de la baja *">
        <input v-model="motivo" :class="inputClass" placeholder="Ej. Renuncia, cambió de sucursal, suplente temporal…" maxlength="200" :autofocus="!tieneEquipos" />
        <span v-if="intento && !motivo.trim()" class="text-[11.5px] font-semibold text-vz-danger">El motivo es obligatorio: quedará visible en la lista.</span>
      </AppField>

      <p v-if="tieneEquipos && sit.pendientes > 0" class="rounded-lg border border-border bg-bg px-3 py-2 text-[12.5px] text-text-muted" data-test="baja-bloqueada">
        «Confirmar baja» se habilita cuando todos los equipos estén resueltos (faltan {{ sit.pendientes }}).
      </p>
      <p v-if="tieneEquipos && sit.pendientes === 0" class="rounded-lg border border-vz-success/30 bg-vz-success/10 px-3 py-2 text-[12.5px] font-semibold text-vz-success" data-test="baja-lista">
        Todos los equipos están resueltos: ya puedes confirmar la baja.
      </p>

      <p v-if="error" class="rounded-lg border border-vz-danger/30 bg-vz-danger/10 px-3 py-2 text-[12.5px] font-semibold text-vz-danger" data-test="baja-error">{{ error }}</p>

      <div class="flex justify-end gap-2">
        <button type="button" class="h-9 rounded-lg border border-border bg-surface px-4 text-[13px] font-bold text-text hover:bg-surface-hover" @click="emit('close')">{{ tieneEquipos ? 'Cerrar' : 'Cancelar' }}</button>
        <button
          type="submit"
          :disabled="guardando || sit.pendientes > 0"
          class="h-9 rounded-lg bg-vz-danger px-4 text-[13px] font-bold text-white hover:opacity-90 disabled:opacity-60"
          data-test="btn-confirmar-baja"
        >
          {{ guardando ? 'Dando de baja…' : tieneEquipos ? 'Confirmar baja' : 'Desactivar' }}
        </button>
      </div>
    </form>
  </AppModal>
</template>

<script setup>
import { computed, ref } from 'vue'
import AppModal from 'components/AppModal.vue'
import AppField from 'components/AppField.vue'
import { inputClass } from 'components/formClasses'
import { useToast } from 'src/composables/useToast'
import { useAuth } from 'src/lib/auth'
import { bump } from 'src/lib/reactive'
import { setParticipanteActivo } from 'src/lib/compras'
import { listaCortaEquipos, situacionBaja } from 'src/lib/inventario/bajaPersonal'
import { asegurarPersistido, criticosUnicos } from './directorioUtils'
import BajaEquipoFila from './BajaEquipoFila.vue'

const props = defineProps({ participante: { type: Object, required: true } })
const emit = defineEmits(['close', 'done'])

const toast = useToast()
const { user } = useAuth()
const motivo = ref('')
const intento = ref(false)
const guardando = ref(false)
const error = ref('')
const criticos = computed(() => criticosUnicos(props.participante))
/** Equipos a su nombre: lo que falta resolver (los resueltos salen de la lista). */
const sit = computed(() => situacionBaja(props.participante.id, user.value?.role))
/** El asistente se queda en pantalla aunque se resuelva el último equipo (para poder confirmar con el motivo). */
const huboEquipos = ref(sit.value.pendientes > 0)
const tieneEquipos = computed(() => huboEquipos.value || sit.value.pendientes > 0)

async function confirmar() {
  intento.value = true
  error.value = ''
  if (!motivo.value.trim()) return
  guardando.value = true
  try {
    await setParticipanteActivo(props.participante.id, false, motivo.value.trim())
    await asegurarPersistido(props.participante.id, { activo: false })
    toast(`Se desactivó a ${props.participante.nombre}. Puedes reactivarla cuando quieras.`)
    bump()
    emit('done')
  } catch (e) {
    // Incluye el candado del servidor: «No se puede dar de baja a …: tiene N equipo(s) asignado(s) sin devolución ni cargo registrado…»
    error.value = e instanceof Error ? e.message : String(e)
    toast(error.value, 'error')
    bump()
  } finally {
    guardando.value = false
  }
}
</script>
