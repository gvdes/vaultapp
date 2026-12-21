/**
 * Utilidades para escribir por LOTES (cargador de inventario existente): reintento con espera ante límites de tasa / fallos transitorios.
 *
 * El servidor NO limita por tasa a quien tiene sesión (RateLimit solo cuenta a los anónimos, ver backend-laravel/app/Dga/Http/RateLimit.php),
 * pero un proxy o el hosting sí pueden contestar 429/502/503/504: esas respuestas se reintentan con espera (Retry-After si viene).
 */

/** Espera `ms` milisegundos (se puede sustituir en las pruebas). */
export const esperar = (ms) => new Promise((r) => setTimeout(r, ms))

/** ¿Es un error que vale la pena reintentar? (límite de tasa o servidor/proxy momentáneamente fuera). */
export function esTransitorio(error) {
  const s = Number(error?.status ?? 0)
  return s === 429 || s === 502 || s === 503 || s === 504 || error?.code === 'too_many_requests'
}

/**
 * Ejecuta `fn` (una llamada estilo supabase que resuelve `{ data, error }` y NO rechaza) y la repite mientras el error sea transitorio.
 * Espera `Retry-After` segundos si el servidor lo dio (tope 30 s); si no, 1 s, 2 s, 4 s…
 * @param {() => Promise<{ data?: unknown, error?: any }>} fn
 * @param {{ intentos?: number, dormir?: (ms: number) => Promise<void>, onEspera?: (segundos: number, intento: number) => void }} [opts]
 */
export async function conReintentos(fn, opts = {}) {
  const intentos = opts.intentos ?? 5
  const dormir = opts.dormir ?? esperar
  let r
  for (let i = 1; i <= intentos; i++) {
    r = await fn()
    if (!r?.error || !esTransitorio(r.error) || i === intentos) return r
    const seg = Math.min(30, Number(r.error.retryAfter) > 0 ? Number(r.error.retryAfter) : 2 ** (i - 1))
    opts.onEspera?.(seg, i)
    await dormir(seg * 1000)
  }
  return r
}

/** Parte una lista en bloques de `n`. */
export function enBloques(lista, n) {
  const out = []
  for (let i = 0; i < lista.length; i += n) out.push(lista.slice(i, i + n))
  return out
}

/** ¿El error es de «ya existe» (409 / clave duplicada)? Sirve para tratar un reintento como «ya estaba creado». */
export function esConflicto(error) {
  return Number(error?.status) === 409 || error?.code === '23505'
}
