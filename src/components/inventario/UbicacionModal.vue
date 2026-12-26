<template>
  <AppModal :title="titulo" @close="emit('close')">
    <p v-if="contexto" class="mb-3 rounded-lg border border-border bg-bg px-3 py-2 text-[12.5px] text-text-muted">{{ contexto }}</p>

    <!-- Alta de sitio / hijo y edición -->
    <div v-if="modo === 'crear' || modo === 'editar'" class="flex flex-col gap-3">
      <AppField label="Nombre">
        <input v-model="nombre" :class="inputClass" maxlength="120" placeholder="p. ej. Bodega norte" autofocus />
      </AppField>
      <AppField label="Tipo">
        <select v-model="tipo" :class="selectClass">
          <option v-for="t in tiposPermitidos" :key="t" :value="t">{{ TIPO_UBICACION_LABEL[t] }}</option>
        </select>
      </AppField>
      <AppField label="Código (opcional)">
        <input v-model="codigo" :class="inputClass" maxlength="40" placeholder="p. ej. B-01" />
      </AppField>
      <AppField label="Orden entre hermanos">
        <input v-model="orden" type="number" step="1" :class="inputClass" />
      </AppField>
      <AppField :label="esRaizResultante ? 'Dirección y notas (opcional)' : 'Notas (opcional)'">
        <textarea v-model="notas" :class="textareaClass" />
      </AppField>
      <UbicacionMapaCampo v-if="esRaizResultante" v-model="punto" />
    </div>

    <!-- Mover -->
    <div v-else-if="modo === 'mover'" class="flex flex-col gap-3">
      <UbicacionSelect v-model="nuevoPadre" label="Nueva ubicación padre" todas="— Ninguna: convertir en sitio (raíz) —" :excluir="[nodo.id]" titulo="Mover a…" />
      <AppField v-if="necesitaTipo || tipoCambiado" label="Tipo en el nuevo nivel">
        <select v-model="tipo" :class="selectClass">
          <option v-for="t in tiposPermitidos" :key="t" :value="t">{{ TIPO_UBICACION_LABEL[t] }}</option>
        </select>
      </AppField>
    </div>

    <!-- Baja -->
    <div v-else-if="modo === 'baja'" class="flex flex-col gap-3">
      <p class="text-[12.5px] text-text-muted">
        Nada se borra: la ubicación queda inactiva con su motivo y el historial se conserva. Solo se puede dar de baja si ya no tiene equipos, material con existencia, auditorías en curso ni ubicaciones hijas activas.
      </p>
      <AppField label="Motivo de la baja">
        <textarea v-model="motivo" :class="textareaClass" maxlength="500" placeholder="p. ej. La bodega se cerró y se consolidó en otra" />
      </AppField>
    </div>

    <!-- Reactivar -->
    <p v-else-if="modo === 'reactivar'" class="text-[12.5px] text-text-muted">
      La ubicación vuelve a estar activa y se limpia el motivo de baja ({{ nodo.motivoBaja || 'sin motivo registrado' }}). Solo es posible si su ubicación padre está activa.
    </p>

    <ul v-if="errores.length > 0 && (intento || modo === 'mover' || modo === 'baja')" class="m-0 mt-3 flex list-none flex-col gap-1 rounded-lg border border-vz-danger/30 bg-vz-danger/5 px-3 py-2 text-[12px] font-semibold text-vz-danger" role="alert">
      <li v-for="e in errores" :key="e">{{ e }}</li>
    </ul>

    <div class="mt-5 flex justify-end gap-2">
      <button type="button" class="h-9 rounded-lg border border-border bg-bg px-3 text-[13px] font-bold text-text-muted hover:bg-surface-hover" @click="emit('close')">Cancelar</button>
      <button
        type="button"
        :disabled="guardando || (bloquear && errores.length > 0)"
        :class="`h-9 rounded-lg px-4 text-[13px] font-bold text-white disabled:opacity-50 ${modo === 'baja' ? 'bg-vz-danger hover:opacity-90' : 'bg-vz-blue hover:bg-primary-hover'}`"
        @click="guardar"
      >
        {{ guardando ? 'Guardando…' : etiquetaBoton }}
      </button>
    </div>
  </AppModal>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import AppModal from 'components/AppModal.vue'
import AppField from 'components/AppField.vue'
import UbicacionSelect from './UbicacionSelect.vue'
import UbicacionMapaCampo from './UbicacionMapaCampo.vue'
import { inputClass, selectClass, textareaClass } from 'components/formClasses'
import { nombreUbicacion, listUbicacionesTodas } from 'src/lib/inventario/comunes'
import { TIPOS_HIJO, TIPOS_SITIO, TIPO_UBICACION_LABEL, validarBaja, validarMover, validarNodo, validarReactivacion } from 'src/lib/inventario/ubicaciones'
import { crearUbicacion, darDeBajaUbicacion, editarUbicacion, moverUbicacion, ocupacionDe, reactivarUbicacion } from 'src/lib/inventario/gestionUbicaciones'
import { bump } from 'src/lib/reactive'
import { useToast } from 'src/composables/useToast'

/**
 * Acciones sobre un nodo del árbol de ubicaciones. `modo`:
 *  - 'crear': alta de un hijo de `nodo` (sin `nodo` = nuevo sitio raíz); - 'editar': nombre, tipo, código, notas y orden de `nodo`;
 *  - 'mover': cambia el padre de `nodo` (valida ciclos, profundidad y tipo); - 'baja' / 'reactivar': con motivo / solo con padre activo.
 * Las validaciones son las mismas del servidor (lib/inventario/ubicaciones.js) y se muestran mientras se escribe.
 */
const props = defineProps({
  modo: { type: String, required: true },
  nodo: { type: Object, default: undefined },
})
const emit = defineEmits(['close', 'saved'])
const toast = useToast()

const esAlta = props.modo === 'crear'
const padreAlta = esAlta ? props.nodo : undefined
const nombre = ref(esAlta ? '' : (props.nodo?.nombre ?? ''))
const codigo = ref(esAlta ? '' : (props.nodo?.codigo ?? ''))
const notas = ref(esAlta ? '' : (props.nodo?.notas ?? ''))
const orden = ref(esAlta ? '' : String(props.nodo?.orden ?? 0))
const motivo = ref('')
const puntoInicial = !esAlta && typeof props.nodo?.lat === 'number' && typeof props.nodo?.lng === 'number' ? { lat: props.nodo.lat, lng: props.nodo.lng } : null
const punto = ref(puntoInicial)
const nuevoPadre = ref(props.modo === 'mover' ? (props.nodo?.padreId ?? '') : '')
const guardando = ref(false)
const intento = ref(false)

const esRaizResultante = computed(() => {
  if (props.modo === 'crear') return !padreAlta
  if (props.modo === 'mover') return !nuevoPadre.value
  return !props.nodo?.padreId
})
const tiposPermitidos = computed(() => (esRaizResultante.value ? TIPOS_SITIO : TIPOS_HIJO))
const tipo = ref(props.modo === 'crear' ? (padreAlta ? 'area' : 'sucursal') : (props.nodo?.tipo ?? 'area'))
const tipoCambiado = computed(() => !tiposPermitidos.value.includes(tipo.value))
const necesitaTipo = computed(() => !tiposPermitidos.value.includes(props.nodo?.tipo))

// Al cambiar de nivel en 'mover', el tipo vuelve al original si es compatible y, si no, al primero compatible.
watch(tiposPermitidos, (t) => {
  if (!t.includes(tipo.value)) tipo.value = t.includes(props.nodo?.tipo) ? props.nodo.tipo : t[0]
})
const tipoEfectivo = computed(() => (tiposPermitidos.value.includes(tipo.value) ? tipo.value : tiposPermitidos.value[0]))

const titulo = computed(
  () =>
    ({
      crear: padreAlta ? 'Nueva ubicación dentro de otra' : 'Nuevo sitio (ubicación raíz)',
      editar: 'Editar ubicación',
      mover: 'Mover ubicación',
      baja: 'Dar de baja la ubicación',
      reactivar: 'Reactivar la ubicación',
    })[props.modo],
)
const contexto = computed(() => {
  if (props.modo === 'crear') return padreAlta ? `Dentro de: ${nombreUbicacion(padreAlta.id)}` : 'Sucursal, CEDIS u oficina. Dentro de ella podrás crear pisos, áreas, bodegas, salas o anaqueles.'
  return props.nodo ? nombreUbicacion(props.nodo.id) : ''
})
const etiquetaBoton = computed(
  () => ({ crear: 'Crear ubicación', editar: 'Guardar cambios', mover: 'Mover', baja: 'Dar de baja', reactivar: 'Reactivar' })[props.modo],
)
const bloquear = computed(() => props.modo === 'mover' || props.modo === 'baja' || props.modo === 'reactivar')

const errores = computed(() => {
  const lista = listUbicacionesTodas()
  if (props.modo === 'crear') {
    return validarNodo(lista, { nombre: nombre.value, tipo: tipoEfectivo.value, padreId: padreAlta?.id, codigo: codigo.value, activo: true })
  }
  if (props.modo === 'editar') {
    return validarNodo(lista, { ...props.nodo, nombre: nombre.value, tipo: tipoEfectivo.value, codigo: codigo.value }, props.nodo.id)
  }
  if (props.modo === 'mover') {
    const igual = (nuevoPadre.value || null) === (props.nodo.padreId || null)
    return igual ? ['La ubicación ya está ahí: elige otro padre.'] : validarMover(lista, props.nodo.id, nuevoPadre.value || null, tipoEfectivo.value)
  }
  if (props.modo === 'baja') {
    // El motivo se pide al confirmar; mientras tanto solo se muestran los bloqueos por contenido.
    return validarBaja(lista, props.nodo.id, motivo.value.trim() ? motivo.value : 'x', ocupacionDe(props.nodo.id))
  }
  return validarReactivacion(lista, props.nodo.id)
})

async function guardar() {
  intento.value = true
  if (props.modo === 'baja' && !motivo.value.trim()) {
    toast('Indica el motivo de la baja.', 'error')
    return
  }
  if (errores.value.length > 0) return
  guardando.value = true
  try {
    if (props.modo === 'crear') {
      await crearUbicacion({ nombre: nombre.value, tipo: tipoEfectivo.value, padreId: padreAlta?.id, codigo: codigo.value, notas: notas.value, orden: orden.value === '' ? undefined : Number(orden.value), lat: punto.value?.lat, lng: punto.value?.lng })
      toast('Ubicación creada.')
    } else if (props.modo === 'editar') {
      // las coordenadas solo viajan si cambiaron
      const cambioPunto = punto.value?.lat !== puntoInicial?.lat || punto.value?.lng !== puntoInicial?.lng
      await editarUbicacion(props.nodo.id, { nombre: nombre.value, tipo: tipoEfectivo.value, codigo: codigo.value, notas: notas.value, orden: orden.value === '' ? 0 : Number(orden.value), ...(cambioPunto ? { lat: punto.value?.lat ?? null, lng: punto.value?.lng ?? null } : {}) })
      toast('Ubicación actualizada.')
    } else if (props.modo === 'mover') {
      await moverUbicacion(props.nodo.id, nuevoPadre.value || null, tipoEfectivo.value)
      toast('Ubicación movida.')
    } else if (props.modo === 'baja') {
      await darDeBajaUbicacion(props.nodo.id, motivo.value)
      toast('Ubicación dada de baja (queda en el historial).')
    } else {
      await reactivarUbicacion(props.nodo.id)
      toast('Ubicación reactivada.')
    }
    bump()
    emit('saved')
    emit('close')
  } catch (e) {
    toast(e instanceof Error && e.message ? e.message : 'No se pudo guardar el cambio.', 'error')
  } finally {
    guardando.value = false
  }
}
</script>
