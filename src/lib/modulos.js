import { ref } from 'vue'

/**
 * Interruptor de módulos de la plataforma (Fase 1 «solo inventario»).
 *
 * - Modo API: al arrancar se lee `GET <VITE_API_URL>/salud` (público, sin sesión) → `modulos.compras`. El servidor decide (variable `.env`
 *   `DGA_MODULO_COMPRAS`) y rechaza con 503 las RPC y escrituras de Compras cuando está apagado; aquí solo se oculta lo que ya no sirve.
 * - Modo demo/local: `VITE_MODULO_COMPRAS` (default `true`; `false` = demo «solo inventario»).
 *
 * Con el módulo ENCENDIDO todo queda idéntico a antes. Este archivo NO importa nada de la app (lo usan access.js, store de Compras y rutas).
 */

/** Mensaje que se muestra en las páginas públicas y pantallas de Compras cuando el módulo está apagado. */
export const MSG_MODULO_COMPRAS_INACTIVO = 'Este módulo no está activo en esta instalación.'

/** Valor inicial: `VITE_MODULO_COMPRAS` ('false', '0', 'no' o 'off' lo apagan); cualquier otra cosa (o ausente) = encendido. */
function inicialDesdeEntorno() {
  const crudo = String(import.meta.env?.VITE_MODULO_COMPRAS ?? '').trim().toLowerCase()
  return !['false', '0', 'no', 'off'].includes(crudo)
}

/** Estado reactivo del módulo de Compras Indirectas. */
export const moduloCompras = ref(inicialDesdeEntorno())

/** ¿Está encendido el módulo de Compras Indirectas? (reactivo: lo leen menús, guardias, Inicio y cachés). */
export function comprasActivo() {
  return moduloCompras.value
}

/** Fija el estado a mano (pruebas, o tras leer /api/salud). */
export function setModuloCompras(activo) {
  moduloCompras.value = Boolean(activo)
}

/** Extrae `modulos.compras` de la respuesta de /salud; `undefined` si el cuerpo no lo trae (servidor antiguo: se deja el valor actual). */
export function comprasDeSalud(cuerpo) {
  const v = cuerpo?.modulos?.compras
  return typeof v === 'boolean' ? v : undefined
}

/**
 * Lee el interruptor al arrancar. Solo con API real (`apiUrl` no vacío); sin ella se conserva `VITE_MODULO_COMPRAS`. Si el servidor no responde
 * o es una versión anterior sin ese dato, el módulo queda ENCENDIDO (el comportamiento de siempre) y la app sigue funcionando.
 * @param {{ apiUrl?: string, fetchImpl?: typeof fetch, timeoutMs?: number }} [opts]
 */
export async function cargarModulos(opts = {}) {
  const base = String(opts.apiUrl ?? import.meta.env?.VITE_API_URL ?? '').trim().replace(/\/+$/, '')
  if (!base) return moduloCompras.value
  const f = opts.fetchImpl ?? (typeof fetch === 'function' ? fetch : undefined)
  if (!f) return moduloCompras.value
  const ctrl = typeof AbortController === 'function' ? new AbortController() : undefined
  const t = ctrl ? setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 5000) : undefined
  try {
    const res = await f(`${base}/salud`, { headers: { Accept: 'application/json' }, signal: ctrl?.signal })
    if (res.ok) {
      const v = comprasDeSalud(await res.json())
      if (v !== undefined) setModuloCompras(v)
    }
  } catch {
    /* sin respuesta: se conserva el valor actual (encendido) */
  } finally {
    if (t) clearTimeout(t)
  }
  return moduloCompras.value
}
