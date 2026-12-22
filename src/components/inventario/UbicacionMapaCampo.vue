<template>
  <div class="flex flex-col gap-1.5">
    <p class="text-[12px] font-bold text-text-muted">Ubicación en el mapa (opcional)</p>
    <div class="flex flex-nowrap gap-2">
      <input v-model="texto" :class="[inputClass, 'min-w-0 flex-1']" placeholder="Pega el enlace de Google Maps o 21.8818, -102.2916" aria-label="Enlace de Google Maps o coordenadas" @input="alPegar" />
      <button v-if="modelValue" type="button" class="h-9 shrink-0 rounded-lg border border-border bg-bg px-3 text-[12px] font-bold text-text-muted hover:bg-surface-hover" @click="quitar">Quitar</button>
    </div>
    <p v-if="aviso" class="text-[11.5px] font-semibold text-vz-warning">{{ aviso }}</p>
    <div ref="mapEl" class="h-[220px] w-full overflow-hidden rounded-lg border border-border" />
    <p class="text-[11px] text-text-soft">
      {{ modelValue ? `Punto: ${modelValue.lat}, ${modelValue.lng}. Puedes arrastrarlo.` : 'O haz clic en el mapa donde está el sitio. Sin punto no aparece en el mapa de Inicio.' }}
    </p>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import * as L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { inputClass } from 'components/formClasses'
import { fueraDeMexico, leerCoordenadas, redondear } from 'src/lib/inventario/coordenadas'

/** Punto de un sitio (sucursal, CEDIS u oficina): se pega desde Google Maps o se marca con un clic. `null` = sin punto. */
const props = defineProps({ modelValue: { type: Object, default: null } })
const emit = defineEmits(['update:modelValue'])

const texto = ref('')
const noLeido = ref(false)
const mapEl = ref(null)
let map = null
let marcador = null
let observador = null

const aviso = computed(() => {
  if (noLeido.value) return 'No encontré coordenadas ahí. Los enlaces cortos (maps.app.goo.gl) no sirven: ábrelo y copia la dirección larga, o haz clic en el mapa.'
  return props.modelValue && fueraDeMexico(props.modelValue) ? 'Ese punto queda fuera de México: revisa el signo (la longitud es negativa).' : ''
})

function alPegar() {
  const punto = leerCoordenadas(texto.value)
  noLeido.value = !punto && texto.value.trim().length > 6
  if (!punto) return
  emit('update:modelValue', punto)
  map?.setView([punto.lat, punto.lng], 15)
}

function quitar() {
  texto.value = ''
  noLeido.value = false
  emit('update:modelValue', null)
}

const elegir = (ll) => {
  noLeido.value = false
  emit('update:modelValue', { lat: redondear(ll.lat), lng: redondear(ll.wrap().lng) })
}

function pintar() {
  if (!map) return
  const p = props.modelValue
  if (!p) {
    marcador?.remove()
    marcador = null
    return
  }
  if (!marcador) {
    const icon = L.divIcon({ className: '', html: '<span style="display:block;width:18px;height:18px;border-radius:50%;background:#1f5fae;border:3px solid #fff;box-shadow:0 0 0 1px #1f5fae"></span>', iconSize: [18, 18], iconAnchor: [9, 9] })
    marcador = L.marker([p.lat, p.lng], { icon, draggable: true }).addTo(map)
    marcador.on('dragend', (ev) => elegir(ev.target.getLatLng()))
  } else marcador.setLatLng([p.lat, p.lng])
}

onMounted(() => {
  const p = props.modelValue
  // Sin punto se ve todo el país, para poder marcar una sucursal en cualquier ciudad.
  map = L.map(mapEl.value, { center: p ? [p.lat, p.lng] : [21.5, -101], zoom: p ? 15 : 5 })
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
  }).addTo(map)
  map.on('click', (ev) => elegir(ev.latlng))
  observador = new ResizeObserver(() => map?.invalidateSize())
  observador.observe(mapEl.value)
  pintar()
})
watch(() => props.modelValue, pintar)
onBeforeUnmount(() => {
  observador?.disconnect()
  map?.remove()
  map = null
})
</script>
