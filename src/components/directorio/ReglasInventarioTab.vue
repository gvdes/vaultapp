<template>
  <div class="flex flex-col gap-3 pb-2" data-test="reglas-inventario">
    <p v-if="!puedeEditar" class="rounded-lg border border-border bg-bg px-3 py-2 text-[12.5px] text-text-muted">
      Vista de consulta: solo Dirección General modifica estas reglas. Todo cambio queda registrado en la bitácora.
    </p>

    <!-- Cláusula de la responsiva -->
    <section class="rounded-xl border border-border bg-surface p-4">
      <h3 class="text-[13.5px] font-extrabold text-text">Compromiso de devolución de la responsiva</h3>
      <p class="mb-2 mt-0.5 text-[12px] text-text-muted">
        Este texto se imprime en la carta responsiva de cada equipo (apartado «Compromiso de devolución»). Aplica a las responsivas que se impriman de aquí en adelante.
      </p>
      <p class="mb-2 rounded-lg border border-vz-warning/40 bg-vz-warning/10 px-3 py-2 text-[12px] font-bold text-vz-warning" data-test="aviso-clausula">{{ AVISO_CLAUSULA_VALIDAR }}</p>
      <textarea v-model="clausula" :disabled="!puedeEditar" rows="5" maxlength="1500" :class="textareaClass" aria-label="Texto del compromiso de devolución" data-test="clausula-texto" />
      <p v-if="errorClausula" class="mt-1 text-[11.5px] font-semibold text-vz-danger">{{ errorClausula }}</p>
      <p v-else class="mt-1 text-[11.5px] text-text-soft">{{ clausula.length }}/1500 caracteres. Es un texto de ayuda editable, no asesoría legal.</p>
      <div v-if="puedeEditar" class="mt-2 flex flex-wrap gap-2">
        <button type="button" :disabled="guardando || !cambioClausula || !!errorClausula" class="h-9 rounded-lg bg-vz-blue px-3 text-[13px] font-bold text-white hover:bg-primary-hover disabled:opacity-50" data-test="guardar-clausula" @click="guardarClausula">
          Guardar texto
        </button>
        <button type="button" :disabled="guardando || clausula === CLAUSULA_RESPONSIVA_DEFAULT" class="h-9 rounded-lg border border-border bg-surface px-3 text-[13px] font-bold text-text hover:bg-surface-hover disabled:opacity-50" @click="clausula = CLAUSULA_RESPONSIVA_DEFAULT">
          Usar el texto propuesto
        </button>
      </div>
    </section>

    <!-- Días de alerta de adeudos -->
    <section class="rounded-xl border border-border bg-surface p-4">
      <h3 class="text-[13.5px] font-extrabold text-text">Días para la alerta «Baja con adeudo sin resolver»</h3>
      <p class="mb-2 mt-0.5 text-[12px] text-text-muted">
        Cuando una persona dada de baja lleva más de estos días con equipos no devueltos sin resolver (descuento, pago, condonación o recuperación), Dirección y Talento ven la alerta en su Inicio.
      </p>
      <div class="flex items-center gap-2">
        <input v-model="dias" type="number" min="1" max="365" step="1" inputmode="numeric" :disabled="!puedeEditar" :class="`${inputClass} max-w-[120px]`" aria-label="Días para la alerta de adeudos" data-test="dias-adeudo" />
        <span class="text-[12px] text-text-soft">días (por omisión {{ DIAS_ADEUDO_ALERTA_DEFAULT }})</span>
        <button v-if="puedeEditar" type="button" :disabled="guardando || !cambioDias || !!errorDias" class="h-9 rounded-lg bg-vz-blue px-3 text-[13px] font-bold text-white hover:bg-primary-hover disabled:opacity-50" data-test="guardar-dias" @click="guardarDias">Guardar</button>
      </div>
      <p v-if="errorDias" class="mt-1 text-[11.5px] font-semibold text-vz-danger">{{ errorDias }}</p>
    </section>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { inputClass, textareaClass } from 'components/formClasses'
import { useToast } from 'src/composables/useToast'
import { bump } from 'src/lib/reactive'
import { AVISO_CLAUSULA_VALIDAR, CLAUSULA_RESPONSIVA_DEFAULT, DIAS_ADEUDO_ALERTA_DEFAULT, getConfig, setConfig } from 'src/lib/compras'

defineProps({ puedeEditar: { type: Boolean, required: true } })

const toast = useToast()
const guardando = ref(false)
const clausula = ref(getConfig().invResponsivaClausula)
const dias = ref(String(getConfig().invDiasAdeudoAlerta))

const cambioClausula = computed(() => clausula.value.trim() !== getConfig().invResponsivaClausula)
const errorClausula = computed(() => (clausula.value.trim().length < 20 ? 'Escribe el texto completo del compromiso (mínimo 20 caracteres).' : ''))
const cambioDias = computed(() => Number(dias.value) !== getConfig().invDiasAdeudoAlerta)
const errorDias = computed(() => {
  const n = Number(dias.value)
  return Number.isInteger(n) && n >= 1 && n <= 365 ? '' : 'Escribe un número entero de días entre 1 y 365.'
})

async function guardar(campo, valor, ok) {
  guardando.value = true
  try {
    await setConfig(campo, valor)
    toast(ok)
    bump()
  } catch (e) {
    toast(e instanceof Error ? e.message : String(e), 'error')
  } finally {
    guardando.value = false
  }
}
const guardarClausula = () => guardar('invResponsivaClausula', clausula.value.trim(), 'Texto de la responsiva guardado.')
const guardarDias = () => guardar('invDiasAdeudoAlerta', Number(dias.value), 'Días de alerta guardados.')
</script>
