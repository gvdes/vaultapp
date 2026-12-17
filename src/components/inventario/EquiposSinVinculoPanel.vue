<template>
  <AppModal title="Equipos sin persona vinculada" wide @close="emit('close')">
    <p class="mb-3 text-[12.5px] text-text-muted">
      Estos equipos tienen el responsable escrito a mano (registros anteriores al Directorio). Vincúlalos con la persona del Directorio para que cualquier
      verificación (bajas de personal, responsivas, cargos) la encuentre aunque cambie un acento o una mayúscula.
    </p>

    <p v-if="filas.length === 0" class="rounded-lg border border-vz-success/30 bg-vz-success/10 px-3 py-4 text-center text-[13px] font-semibold text-vz-success">
      Todos los equipos con responsable están vinculados al Directorio.
    </p>

    <div class="flex flex-col gap-2.5">
      <div v-for="f in filas" :key="f.equipo.id" class="rounded-xl border border-border bg-bg p-3">
        <p class="text-[13px] font-bold text-text">{{ f.equipo.modelo || 'Sin modelo' }} · {{ f.equipo.numeroSerie || 'sin serie' }}</p>
        <p class="text-[11.5px] text-text-muted">{{ getFamilia(f.equipo.familiaId)?.nombre }} · {{ f.ubicacion }}</p>
        <p class="mt-1 text-[12px] text-text-muted">Texto actual: <span class="font-bold text-vz-warning">«{{ f.texto }}»</span></p>

        <div v-if="f.coincidencias.length > 0" class="mt-1.5 flex flex-wrap items-center gap-1.5">
          <span class="text-[11.5px] text-text-soft">{{ f.coincidencias.length === 1 ? 'Coincidencia:' : `${f.coincidencias.length} coincidencias, elige una:` }}</span>
          <button
            v-for="c in f.coincidencias"
            :key="c.participante.id"
            type="button"
            :class="`rounded-full border px-2.5 py-1 text-[11.5px] font-semibold ${seleccion[f.equipo.id] === c.participante.id ? 'border-vz-blue bg-vz-blue/10 text-vz-blue' : 'border-border bg-surface text-text hover:bg-surface-hover'}`"
            @click="seleccion[f.equipo.id] = c.participante.id"
          >
            {{ c.participante.nombre }}<span v-if="c.participante.puesto" class="text-text-soft"> · {{ c.participante.puesto }}</span>
          </button>
        </div>
        <p v-else class="mt-1.5 text-[11.5px] text-text-soft">Sin coincidencia en el Directorio. Búscala a mano o dala de alta.</p>

        <div v-if="puedeVincular(f.equipo)" class="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto] sm:items-end">
          <ResponsableSelect v-model="seleccion[f.equipo.id]" :legado="f.texto" sin-alta placeholder="— Elige a la persona —" />
          <div class="flex flex-wrap gap-2">
            <button
              type="button"
              :disabled="!seleccion[f.equipo.id] || trabajando === f.equipo.id"
              class="h-9 rounded-lg bg-vz-blue px-3 text-[12.5px] font-bold text-white hover:bg-primary-hover disabled:opacity-50"
              @click="vincular(f)"
            >
              {{ trabajando === f.equipo.id ? 'Vinculando…' : 'Vincular' }}
            </button>
            <button
              v-if="f.coincidencias.length === 0 && puedeAlta"
              type="button"
              class="h-9 rounded-lg border border-border bg-surface px-3 text-[12.5px] font-bold text-text hover:bg-surface-hover"
              @click="altaDe = f"
            >
              Dar de alta a la persona
            </button>
          </div>
        </div>
        <p v-else class="mt-2 text-[11.5px] text-text-soft">Lo vincula el custodio de este equipo (Soporte o Mantenimiento) o Dirección.</p>
      </div>
    </div>

    <div class="mt-4 flex justify-end">
      <button type="button" class="h-9 rounded-lg border border-border bg-bg px-3 text-[13px] font-bold text-text-muted hover:bg-surface-hover" @click="emit('close')">Cerrar</button>
    </div>

    <ParticipanteModal
      v-if="altaDe"
      :inicial="{ nombre: altaDe.texto, puesto: altaDe.equipo.puesto, ubicacionId: sitioInicial(altaDe.equipo) }"
      @close="altaDe = null"
      @saved="onAlta"
    />
  </AppModal>
</template>

<script setup>
import { computed, reactive, ref } from 'vue'
import AppModal from 'components/AppModal.vue'
import ParticipanteModal from 'components/directorio/ParticipanteModal.vue'
import ResponsableSelect from './ResponsableSelect.vue'
import { getFamilia, sitioDe } from 'src/lib/inventario/comunes'
import { propuestasDeVinculo, vincularEquipoAPersona } from 'src/lib/inventario/responsables'
import { canAssign, canManageDirectorio } from 'src/lib/access'
import { useAuth } from 'src/lib/auth'
import { bump } from 'src/lib/reactive'
import { useToast } from 'src/composables/useToast'

/**
 * Panel «Equipos sin persona vinculada» (legado): lista los equipos cuyo responsable es texto libre y propone coincidencias normalizadas del
 * Directorio (sin acentos ni mayúsculas; si hay varias, se elige una). Acciones: «Vincular» (queda en la bitácora) y «Dar de alta a la persona».
 * `dominio` limita a los equipos de Sistemas o de Mantenimiento.
 */
const props = defineProps({ dominio: String })
const emit = defineEmits(['close', 'changed'])

const toast = useToast()
const { user } = useAuth()
const filas = computed(() => propuestasDeVinculo(props.dominio))
const seleccion = reactive({})
// Con una sola coincidencia se deja preseleccionada (un clic en «Vincular»).
for (const f of propuestasDeVinculo(props.dominio)) if (f.coincidencias.length === 1) seleccion[f.equipo.id] = f.coincidencias[0].participante.id

const trabajando = ref(null)
const altaDe = ref(null)
const puedeAlta = computed(() => (user.value ? canManageDirectorio(user.value.role) : false))
const puedeVincular = (equipo) => (user.value ? canAssign(user.value.role, getFamilia(equipo.familiaId)?.tipo) : false)
const sitioInicial = (equipo) => sitioDe(equipo.ubicacionId)?.id ?? ''

async function vincular(f, participanteId = seleccion[f.equipo.id]) {
  if (!participanteId) return
  trabajando.value = f.equipo.id
  try {
    const p = await vincularEquipoAPersona(f.equipo.id, participanteId, user.value?.displayName)
    toast(`Equipo vinculado con ${p.nombre}.`)
    delete seleccion[f.equipo.id]
    bump()
    emit('changed')
  } catch (e) {
    toast(e instanceof Error && e.message ? e.message : 'No se pudo vincular el equipo.', 'error')
  } finally {
    trabajando.value = null
  }
}

async function onAlta(nuevo) {
  const f = altaDe.value
  altaDe.value = null
  if (f && nuevo?.id) await vincular(f, nuevo.id)
}
</script>
