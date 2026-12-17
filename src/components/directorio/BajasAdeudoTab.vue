<template>
  <div class="flex flex-col gap-3" data-test="bajas-adeudo">
    <div class="flex gap-2.5 rounded-xl border border-vz-blue/25 bg-vz-blue/5 p-3 text-[12.5px] text-text-muted">
      <p>
        Personas dadas de baja que <b class="text-text">no devolvieron</b> uno o más equipos: se les registró un cargo por el valor depreciado de cada uno.
        <template v-if="puedeResolver"> Aquí defines si se descuenta en el finiquito, lo pagó, se condona o el equipo se recuperó. </template>
        <template v-else> Tu rol consulta este panel en solo lectura{{ dominioLectura ? ` (solo equipos de ${dominioLectura === 'mantenimiento' ? 'Mantenimiento' : 'Sistemas'})` : '' }}: Talento y Dirección cambian el estado de cobro. </template>
        El descuento o cobro debe validarlo Recursos Humanos/Legal; nada se borra.
      </p>
    </div>

    <!-- Totales -->
    <div class="grid grid-cols-2 gap-2 lg:grid-cols-5" data-test="adeudo-totales">
      <div v-for="t in tarjetas" :key="t.label" class="rounded-xl border border-border bg-surface p-3">
        <p class="text-[11px] font-bold uppercase tracking-wide text-text-soft">{{ t.label }}</p>
        <p :class="`mt-0.5 text-[16px] font-extrabold ${t.clase ?? 'text-text'}`">{{ t.valor }}</p>
      </div>
    </div>

    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex flex-wrap gap-2">
        <input v-model="q" type="search" placeholder="Buscar persona…" :class="`${inputClass} w-56`" aria-label="Buscar persona" />
        <select v-model="fEstado" :class="`${selectClass} w-52`" aria-label="Estado de cobro">
          <option value="pendientes">Con cargos pendientes</option>
          <option value="todos">Todos</option>
          <option v-for="e in ESTADOS_COBRO.filter((x) => x !== 'pendiente')" :key="e" :value="e">{{ ESTADO_COBRO_LABEL[e] }}</option>
        </select>
      </div>
      <button type="button" class="h-9 rounded-lg border border-border bg-surface px-3 text-[13px] font-bold text-text hover:bg-surface-hover disabled:opacity-50" :disabled="grupos.length === 0" data-test="exportar-adeudos" @click="exportarExcel">
        Exportar Excel
      </button>
    </div>

    <div v-if="grupos.length === 0" class="rounded-xl border border-dashed border-border bg-surface p-10 text-center" data-test="sin-adeudos">
      <p class="text-[14px] font-bold text-text">{{ todos.length === 0 ? 'No hay bajas con adeudo' : 'Ninguna persona coincide' }}</p>
      <p class="mx-auto mt-1 max-w-md text-[12.5px] text-text-muted">
        {{ todos.length === 0 ? 'Cuando alguien se dé de baja sin devolver un equipo, aparecerá aquí con su cargo.' : 'Prueba con otro filtro de estado o limpia la búsqueda.' }}
      </p>
    </div>

    <section v-for="g in grupos" :key="g.clave" class="rounded-xl border border-border bg-surface p-3.5" :data-test="`adeudo-${g.participanteId ?? g.clave}`">
      <div class="flex flex-wrap items-start justify-between gap-2">
        <div class="min-w-0">
          <p class="break-words text-[14px] font-extrabold text-text">{{ g.nombre }}</p>
          <p class="text-[12px] text-text-muted">
            {{ g.puesto || 'Sin puesto' }} ·
            <span v-if="!g.vinculado" class="font-semibold text-vz-warning">cargo anterior, sin baja de personal</span>
            <span v-else>{{ g.cargos.length }} {{ g.cargos.length === 1 ? 'equipo' : 'equipos' }}</span>
          </p>
        </div>
        <div class="flex flex-wrap items-center gap-3 text-[12px]">
          <span class="text-text-muted">Calculado <b class="text-text">{{ moneda.format(g.totalCalculado) }}</b></span>
          <span class="text-text-muted">A cobrar <b class="text-vz-warning">{{ moneda.format(g.totalCobrado) }}</b></span>
          <span v-if="g.nPendientes > 0" class="rounded-full bg-vz-warning/15 px-2 py-0.5 text-[11px] font-bold text-vz-warning">{{ g.nPendientes }} pendiente{{ g.nPendientes === 1 ? '' : 's' }}</span>
          <button type="button" class="h-8 rounded-lg border border-border bg-surface px-3 text-[12px] font-bold text-vz-blue hover:bg-surface-hover" data-test="ver-relacion" @click="relacion = g">Relación imprimible</button>
        </div>
      </div>

      <div class="mt-2.5 overflow-x-auto">
        <table class="w-full min-w-[640px] border-collapse text-[12.5px]">
          <thead>
            <tr class="border-b border-border text-left text-text-soft">
              <th class="py-1.5 pr-2 font-bold">Equipo</th>
              <th class="py-1.5 pr-2 font-bold">Fecha</th>
              <th class="py-1.5 pr-2 text-right font-bold">Calculado</th>
              <th class="py-1.5 pr-2 text-right font-bold">A cobrar</th>
              <th class="py-1.5 pr-2 font-bold">Estado de cobro</th>
              <th v-if="puedeResolver" class="py-1.5 font-bold" />
            </tr>
          </thead>
          <tbody>
            <tr v-for="c in g.cargos" :key="c.id" class="border-b border-border last:border-0 align-top" :data-test="`cargo-${c.id}`">
              <td class="py-1.5 pr-2">
                <p class="break-words font-semibold text-text">{{ nombreEquipo(c.equipoId) }}</p>
                <p class="text-[11.5px] text-text-muted">{{ MOTIVO_LABEL[c.motivo] ?? c.motivo ?? '—' }}</p>
              </td>
              <td class="py-1.5 pr-2 whitespace-nowrap text-text-muted">{{ fecha(c.fecha) }}</td>
              <td class="py-1.5 pr-2 text-right whitespace-nowrap">{{ moneda.format(c.valorCalculado) }}</td>
              <td class="py-1.5 pr-2 text-right whitespace-nowrap font-semibold">{{ moneda.format(c.valorCobrado) }}</td>
              <td class="py-1.5 pr-2">
                <span :class="`rounded-full px-2 py-0.5 text-[11px] font-bold ${claseEstado(c.estadoCobro)}`" data-test="estado-cobro">{{ ESTADO_COBRO_LABEL[c.estadoCobro] }}</span>
                <p v-if="c.estadoCobro !== 'pendiente'" class="mt-0.5 text-[11px] text-text-soft">
                  {{ [c.resueltoPor, c.fechaResolucion ? fecha(c.fechaResolucion) : ''].filter(Boolean).join(' · ') }}<template v-if="c.motivoResolucion"> · {{ c.motivoResolucion }}</template>
                </p>
              </td>
              <td v-if="puedeResolver" class="py-1.5 text-right">
                <button type="button" class="h-8 rounded-lg border border-border bg-surface px-2.5 text-[12px] font-bold text-vz-blue hover:bg-surface-hover" data-test="cambiar-cobro" @click="resolviendo = c">Resolver</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <RelacionNoDevueltosModal v-if="relacion" :grupo="relacion" @close="relacion = null" />
    <ResolverCargoModal v-if="resolviendo" :cargo="resolviendo" @close="resolviendo = null" @saved="bump" />
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import * as XLSX from 'xlsx'
import { inputClass, selectClass } from 'components/formClasses'
import { useAuth } from 'src/lib/auth'
import { bump } from 'src/lib/reactive'
import { canResolverCobro } from 'src/lib/access'
import { dominioPropio } from 'src/lib/access'
import { getEquipo } from 'src/lib/inventario/sistemas'
import { ESTADOS_COBRO, ESTADO_COBRO_LABEL } from 'src/lib/inventario/cargosPerdida'
import { adeudosPorPersona, filasExcelAdeudos, totalesAdeudos } from 'src/lib/inventario/bajasAdeudo'
import { normalizarNombre } from 'src/lib/inventario/bajaPersonalCore'
import RelacionNoDevueltosModal from './RelacionNoDevueltosModal.vue'
import ResolverCargoModal from './ResolverCargoModal.vue'

const moneda = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' })
const MOTIVO_LABEL = { no_devuelto: 'No devuelto al causar baja', perdida: 'Pérdida', robo: 'Robo', dano_irreparable: 'Daño irreparable' }

const { user } = useAuth()
const puedeResolver = computed(() => canResolverCobro(user.value?.role))
/** Soporte y Mantenimiento solo ven los cargos de los equipos de su dominio; Talento y Dirección, todos. */
const dominioLectura = computed(() => (puedeResolver.value ? undefined : dominioPropio(user.value?.role)))

const q = ref('')
const fEstado = ref('pendientes')
const relacion = ref(null)
const resolviendo = ref(null)

const todos = computed(() => adeudosPorPersona({ dominio: dominioLectura.value }))
const grupos = computed(() => {
  const txt = normalizarNombre(q.value)
  return todos.value
    .map((g) => {
      const cargos = fEstado.value === 'todos' ? g.cargos : fEstado.value === 'pendientes' ? g.cargos : g.cargos.filter((c) => c.estadoCobro === fEstado.value)
      return { ...g, cargos }
    })
    .filter((g) => {
      if (txt && !normalizarNombre(g.nombre).includes(txt)) return false
      if (fEstado.value === 'pendientes') return g.nPendientes > 0
      return g.cargos.length > 0
    })
})
const totales = computed(() => totalesAdeudos(todos.value))
const tarjetas = computed(() => [
  { label: 'Personas', valor: String(totales.value.personas) },
  { label: 'Equipos no devueltos', valor: String(totales.value.cargos) },
  { label: 'Valor calculado', valor: moneda.format(totales.value.calculado) },
  { label: 'Valor a cobrar', valor: moneda.format(totales.value.cobrado) },
  { label: 'Pendiente de resolver', valor: moneda.format(totales.value.pendiente), clase: totales.value.pendiente > 0 ? 'text-vz-warning' : 'text-text' },
])

const fecha = (ts) => new Date(ts).toLocaleDateString('es-MX', { day: '2-digit', month: 'short', year: 'numeric' })
function nombreEquipo(id) {
  const e = getEquipo(id)
  return e ? `${e.modelo || 'Equipo'}${e.numeroSerie ? ` · ${e.numeroSerie}` : ''}` : id
}
function claseEstado(e) {
  if (e === 'pendiente') return 'bg-vz-warning/15 text-vz-warning'
  if (e === 'recuperado') return 'bg-vz-blue/10 text-vz-blue'
  if (e === 'condonado') return 'bg-border text-text-muted'
  return 'bg-vz-success/10 text-vz-success'
}

function exportarExcel() {
  const ws = XLSX.utils.json_to_sheet(filasExcelAdeudos(grupos.value))
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Bajas con adeudo')
  XLSX.writeFile(wb, 'bajas_con_adeudo.xlsx')
}
</script>
