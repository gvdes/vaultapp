/** Lee la ubicación que se pega al dar de alta un sitio: coordenadas «19.4326, -99.1332» o el enlace largo de Google Maps. */

const NUM = '(-?\\d{1,3}(?:\\.\\d+)?)'

// El orden importa: en un enlace de Maps «!3d…!4d…» es el lugar elegido y «@…» solo el centro de la pantalla.
const PATRONES = [
  new RegExp(`!3d${NUM}!4d${NUM}`),
  new RegExp(`[?&](?:q|query|ll|destination)=${NUM}(?:,|%2C)\\s*${NUM}`, 'i'),
  new RegExp(`@${NUM},${NUM}`),
  new RegExp(`^\\s*\\(?\\s*${NUM}\\s*[,;\\s]\\s*${NUM}\\s*\\)?\\s*$`),
]

export const redondear = (n) => Math.round(n * 1e5) / 1e5

/** { lat, lng } o null si el texto no trae coordenadas válidas. */
export function leerCoordenadas(texto) {
  const t = String(texto ?? '').trim()
  for (const re of PATRONES) {
    const m = re.exec(t)
    if (!m) continue
    const lat = Number(m[1])
    const lng = Number(m[2])
    if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat: redondear(lat), lng: redondear(lng) }
  }
  return null
}

/** Caja aproximada de México: fuera de ella casi siempre es un signo perdido o las coordenadas volteadas. */
export const fueraDeMexico = ({ lat, lng }) => lat < 14 || lat > 33 || lng < -119 || lng > -86
