<template>
  <div class="mx-auto flex h-full max-w-6xl flex-col px-4 py-6 sm:px-6">
    <div v-if="!permitido" class="m-auto max-w-sm rounded-2xl border border-border bg-surface p-8 text-center shadow-lg">
      <h1 class="text-[16px] font-extrabold text-text">Sin acceso</h1>
      <p class="mt-2 text-[13px] text-text-muted">El directorio solo lo consultan los roles que operan inventario y compras.</p>
    </div>

    <template v-else>
      <div class="mb-3">
        <h1 class="text-[15px] font-extrabold text-text">Directorio y configuración</h1>
        <p class="text-[12.5px] text-text-muted">
          {{ comprasOn ? 'Personas del proceso (solicitantes, aprobadores, custodios), accesos a la plataforma y reglas de Compras Indirectas.' : 'Personas de la empresa (colaboradores y responsables de equipos), accesos a la plataforma, bajas con adeudo y reglas de inventario.' }} Nada se borra: todo se desactiva y queda en la bitácora.
        </p>
      </div>

      <div class="mb-3 flex gap-1.5 overflow-x-auto border-b border-border" role="tablist">
        <button
          v-for="t in tabs"
          :key="t.id"
          type="button"
          role="tab"
          :aria-selected="tab === t.id"
          :class="`-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-[13px] font-bold transition-colors ${tab === t.id ? 'border-vz-blue text-vz-blue' : 'border-transparent text-text-muted hover:text-text'}`"
          @click="seleccionar(t.id)"
        >
          {{ t.label }}
        </button>
      </div>

      <div class="min-w-0 flex-1 overflow-y-auto overflow-x-hidden pb-8">
        <DirectorioTab v-if="visitadas.has('directorio')" v-show="tab === 'directorio'" :puede-editar="puedeGestionar" />
        <AccesosTab v-if="esAdmin && visitadas.has('accesos')" v-show="tab === 'accesos'" />
        <ReglasTab v-if="puedeVerReglas && visitadas.has('reglas')" v-show="tab === 'reglas'" :puede-editar="esAdmin" />
        <BajasAdeudoTab v-if="puedeVerAdeudos && visitadas.has('adeudos')" v-show="tab === 'adeudos'" />
        <ReglasInventarioTab v-if="puedeVerReglasInv && visitadas.has('reglas-inv')" v-show="tab === 'reglas-inv'" :puede-editar="esAdmin" />
      </div>
    </template>
  </div>
</template>

<script setup>
import { computed, reactive, ref } from 'vue'
import { useAuth } from 'src/lib/auth'
import { useRoute } from 'vue-router'
import { canManageDirectorio, canViewBajasAdeudo, canViewDirectorio } from 'src/lib/access'
import { comprasActivo } from 'src/lib/modulos'
import DirectorioTab from 'components/directorio/DirectorioTab.vue'
import AccesosTab from 'components/directorio/AccesosTab.vue'
import ReglasTab from 'components/directorio/ReglasTab.vue'
import BajasAdeudoTab from 'components/directorio/BajasAdeudoTab.vue'
import ReglasInventarioTab from 'components/directorio/ReglasInventarioTab.vue'

/** @typedef {'directorio' | 'accesos' | 'reglas' | 'adeudos' | 'reglas-inv'} TabId */

const { user } = useAuth()
const rol = computed(() => user.value?.role)

const permitido = computed(() => (rol.value ? canViewDirectorio(rol.value) : false))
const puedeGestionar = computed(() => (rol.value ? canManageDirectorio(rol.value) : false))
/** Accesos y edición de reglas: solo Dirección General. */
const esAdmin = computed(() => rol.value === 'admin')
/** Las reglas de compras las consulta quien interviene en el proceso (Finanzas y Adquisiciones en solo lectura). */
const comprasOn = computed(() => comprasActivo())
/** Con Compras apagado (Fase 1 «solo inventario») no hay reglas de compras que consultar. */
const puedeVerReglas = computed(() => comprasOn.value && (rol.value === 'admin' || rol.value === 'finanzas' || rol.value === 'adquisiciones'))
/** Bajas con adeudo: Talento y Dirección lo gestionan; los custodios lo consultan. */
const puedeVerAdeudos = computed(() => (rol.value ? canViewBajasAdeudo(rol.value) : false))
/** Reglas de inventario (cláusula de la responsiva y días de alerta de adeudos): Dirección edita, Talento consulta. */
const puedeVerReglasInv = computed(() => rol.value === 'admin' || rol.value === 'talento')

const tabs = computed(() => {
  const t = [{ id: 'directorio', label: 'Directorio' }]
  if (esAdmin.value) t.push({ id: 'accesos', label: 'Accesos' })
  if (puedeVerReglas.value) t.push({ id: 'reglas', label: 'Reglas de compras' })
  if (puedeVerAdeudos.value) t.push({ id: 'adeudos', label: 'Bajas con adeudo' })
  if (puedeVerReglasInv.value) t.push({ id: 'reglas-inv', label: 'Reglas de inventario' })
  return t
})

// Cada pestaña se monta la primera vez que se abre y luego se conserva (así no se pierde lo que se estaba editando). `?tab=adeudos` abre esa pestaña (tarjeta «Cargos pendientes» del Inicio).
const route = useRoute()
const pedida = String(route.query.tab ?? '')
const inicial = tabs.value.some((t) => t.id === pedida) ? pedida : 'directorio'
const tab = ref(inicial)
const visitadas = reactive(new Set(['directorio', inicial]))

function seleccionar(id) {
  tab.value = id
  visitadas.add(id)
}
</script>
