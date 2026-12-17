import { defineBoot } from '#q-app/wrappers'
import { cargarModulos } from '../lib/modulos'

// Lee al arrancar qué módulos están activos (GET /api/salud, público). Debe terminar antes de que el router decida rutas y menús.
export default defineBoot(async () => {
  await cargarModulos()
})
