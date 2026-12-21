<template>
  <!-- Documento imprimible: fondo blanco y colores fijos (no depende del tema claro/oscuro). -->
  <div class="mx-auto w-full" data-test="relacion-no-devueltos" style="max-width: 794px; background: #fff; color: #111827; padding: 32px 40px; font-family: Arial, Helvetica, sans-serif; font-size: 12px; line-height: 1.5">
    <div style="display: flex; align-items: center; justify-content: space-between; gap: 16px; border-bottom: 2px solid #1e3a8a; padding-bottom: 12px">
      <Logo size="lg" />
      <div style="text-align: right">
        <p style="font-size: 17px; font-weight: 800; color: #1e3a8a; margin: 0">Relación de equipos no devueltos y valor calculado</p>
        <p style="margin: 2px 0 0">Fecha: <strong>{{ fechaHoy }}</strong></p>
      </div>
    </div>

    <h3 :style="tituloSeccion">Datos de la persona</h3>
    <table style="border-collapse: collapse; width: 100%">
      <tbody>
        <tr>
          <td :style="celdaClave">Nombre</td>
          <td :style="celdaValor">{{ grupo.nombre }}</td>
        </tr>
        <tr>
          <td :style="celdaClave">Puesto</td>
          <td :style="celdaValor">{{ grupo.puesto || '—' }}</td>
        </tr>
        <tr v-if="motivoBaja">
          <td :style="celdaClave">Motivo de la baja</td>
          <td :style="celdaValor">{{ motivoBaja }}</td>
        </tr>
      </tbody>
    </table>

    <h3 :style="tituloSeccion">Equipos no devueltos</h3>
    <table style="border-collapse: collapse; width: 100%">
      <thead>
        <tr>
          <th v-for="h in encabezados" :key="h" :style="celdaHead">{{ h }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="f in relacion.filas" :key="f.cargoId">
          <td :style="celdaValor">{{ f.equipo }}<span v-if="f.marca" style="color: #6b7280"> · {{ f.marca }}</span></td>
          <td :style="celdaValor">{{ f.serie || '—' }}</td>
          <td :style="celdaValor">{{ f.fechaEntrega ? fecha(f.fechaEntrega) : '—' }}</td>
          <td :style="celdaNum">{{ moneda.format(f.valorCalculado) }}</td>
          <td :style="celdaNum">{{ moneda.format(f.valorCobrado) }}</td>
        </tr>
        <tr v-if="relacion.filas.length === 0">
          <td :style="celdaValor" colspan="5">Sin equipos no devueltos.</td>
        </tr>
        <tr>
          <td :style="`${celdaValor}; font-weight: 800; text-align: right`" colspan="3">Total</td>
          <td :style="`${celdaNum}; font-weight: 800`" data-test="total-calculado">{{ moneda.format(relacion.totalCalculado) }}</td>
          <td :style="`${celdaNum}; font-weight: 800`" data-test="total-cobrado">{{ moneda.format(relacion.totalCobrado) }}</td>
        </tr>
      </tbody>
    </table>
    <p style="margin: 6px 0 0; color: #4b5563; font-size: 11px">
      El valor calculado es el valor proporcional ya depreciado según la vida útil de cada familia de equipo; no es el precio de nuevo.
    </p>

    <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 24px; margin-top: 56px">
      <div v-for="f in firmas" :key="f.rol" style="text-align: center">
        <div style="border-top: 1px solid #111827; padding-top: 4px">
          <p style="margin: 0; font-weight: 700">{{ f.rol }}</p>
          <p style="margin: 2px 0 0; color: #374151; font-size: 11px">{{ f.detalle }}</p>
        </div>
      </div>
    </div>

    <p data-test="aviso-legal" style="margin: 28px 0 0; text-align: justify; color: #374151; font-size: 11px; border-top: 1px solid #d1d5db; padding-top: 8px">{{ AVISO_DESCUENTO_LEGAL }}</p>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import Logo from 'components/Logo.vue'
import { AVISO_DESCUENTO_LEGAL, filasRelacionNoDevueltos } from 'src/lib/inventario/bajasAdeudo'
import { getParticipante } from 'src/lib/compras'
import { parseLocalDate } from 'src/lib/dateUtils'

/** Documento «Relación de equipos no devueltos y valor calculado» de una persona (un grupo de `adeudosPorPersona`). */
const props = defineProps({ grupo: { type: Object, required: true } })

const moneda = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' })
const encabezados = ['Equipo (modelo)', 'N° de serie', 'Fecha de entrega', 'Valor calculado', 'Valor a cobrar']
const tituloSeccion = 'font-size: 13px; font-weight: 800; color: #1e3a8a; margin: 18px 0 6px; text-transform: uppercase; letter-spacing: 0.03em'
const celdaClave = 'border: 1px solid #d1d5db; background: #f3f4f6; padding: 4px 8px; width: 32%; font-weight: 700'
const celdaValor = 'border: 1px solid #d1d5db; padding: 4px 8px'
const celdaHead = 'border: 1px solid #d1d5db; background: #f3f4f6; padding: 4px 8px; text-align: left; font-weight: 700'
const celdaNum = 'border: 1px solid #d1d5db; padding: 4px 8px; text-align: right; white-space: nowrap'

const relacion = computed(() => filasRelacionNoDevueltos(props.grupo))
const motivoBaja = computed(() => getParticipante(props.grupo.participanteId)?.motivoBaja ?? '')
const fechaHoy = new Date().toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' })
const fecha = (d) => parseLocalDate(d).toLocaleDateString('es-MX', { day: '2-digit', month: 'short', year: 'numeric' })

const firmas = computed(() => [
  { rol: 'Recursos Humanos / Talento', detalle: 'Nombre y firma' },
  { rol: 'Dirección', detalle: 'Nombre y firma' },
  { rol: 'Trabajador (enterado)', detalle: props.grupo.nombre },
])
</script>
