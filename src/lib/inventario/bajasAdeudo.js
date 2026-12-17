import { track } from '../reactive'
import { getConfig } from '../compras/config'
import { getParticipante } from '../compras/participantes'
import { formatoMoneda } from '../compras/tipos'
import { getFamilia } from './comunes'
import { getEquipo } from './sistemas'
import { listCargosPerdida, ESTADO_COBRO_LABEL } from './cargosPerdida'
import { listResponsivas } from './responsivas'

/**
 * «Bajas con adeudo»: cargos por equipos no devueltos al dar de baja a una persona (Fase 1 «solo inventario»). Funciones puras sobre las cachés:
 * agrupan por persona, totalizan y calculan la tarjeta «Cargos pendientes» y la alerta «Baja con adeudo sin resolver > N días» del Inicio.
 */

const DIA_MS = 86400000
const plural = (n, uno, varios) => (n === 1 ? uno : varios)

/** Días sin resolver a partir de los cuales una baja con adeudo genera alerta (`cmp_config.inv_dias_adeudo_alerta`, por omisión 15). */
export function diasAdeudoAlerta() {
  return getConfig().invDiasAdeudoAlerta
}

/** Dominio de inventario del equipo de un cargo (`sistemas` o `mantenimiento`). */
export function dominioDeCargo(cargo) {
  const eq = getEquipo(cargo.equipoId)
  return getFamilia(eq?.familiaId)?.tipo === 'mantenimiento' ? 'mantenimiento' : 'sistemas'
}

/**
 * Cargos agrupados por persona (la del Directorio si el cargo la trae; si no, por el nombre capturado en los cargos anteriores).
 * @param {{ dominio?: string, soloAbiertos?: boolean }} [opts] - `dominio` limita a los equipos de ese dominio (lectura de custodios).
 */
export function adeudosPorPersona(opts = {}) {
  track()
  const grupos = new Map()
  for (const c of listCargosPerdida()) {
    if (opts.dominio && dominioDeCargo(c) !== opts.dominio) continue
    if (opts.soloAbiertos && c.estadoCobro !== 'pendiente') continue
    const clave = c.participanteId ? `p:${c.participanteId}` : `n:${(c.usuarioAfectado ?? 'sin nombre').trim().toLowerCase()}`
    let g = grupos.get(clave)
    if (!g) {
      const p = c.participanteId ? getParticipante(c.participanteId) : undefined
      g = {
        clave,
        participanteId: c.participanteId,
        nombre: p?.nombre ?? c.usuarioAfectado ?? 'Sin nombre',
        puesto: p?.puesto,
        vinculado: Boolean(c.participanteId),
        cargos: [],
        totalCalculado: 0,
        totalCobrado: 0,
        totalPendiente: 0,
        nPendientes: 0,
        ultimaFecha: 0,
      }
      grupos.set(clave, g)
    }
    g.cargos.push(c)
    g.totalCalculado += c.valorCalculado
    g.totalCobrado += c.valorCobrado
    if (c.estadoCobro === 'pendiente') {
      g.totalPendiente += c.valorCobrado
      g.nPendientes += 1
    }
    g.ultimaFecha = Math.max(g.ultimaFecha, c.fecha)
  }
  return [...grupos.values()].sort((a, b) => b.nPendientes - a.nPendientes || b.ultimaFecha - a.ultimaFecha)
}

/** Totales de una lista de grupos (para el encabezado del panel y el Excel). */
export function totalesAdeudos(grupos) {
  const t = { personas: grupos.length, cargos: 0, calculado: 0, cobrado: 0, pendiente: 0, nPendientes: 0 }
  for (const g of grupos) {
    t.cargos += g.cargos.length
    t.calculado += g.totalCalculado
    t.cobrado += g.totalCobrado
    t.pendiente += g.totalPendiente
    t.nPendientes += g.nPendientes
  }
  return t
}

/** Cargos de BAJAS DE PERSONAL (con persona del Directorio) todavía pendientes de resolver. */
export function cargosAbiertos() {
  return listCargosPerdida().filter((c) => c.participanteId && c.estadoCobro === 'pendiente')
}

/** Tarjeta «Cargos pendientes» del Inicio de Talento y Dirección (la más antigua decide la severidad). */
export function pendientesAdeudo(now = Date.now()) {
  const abiertos = cargosAbiertos()
  if (abiertos.length === 0) return null
  const dias = diasAdeudoAlerta()
  const masVieja = Math.min(...abiertos.map((c) => c.fecha))
  const vencida = (now - masVieja) / DIA_MS > dias
  const personas = new Set(abiertos.map((c) => c.participanteId)).size
  const monto = abiertos.reduce((s, c) => s + c.valorCobrado, 0)
  return {
    id: 'cargos-pendientes',
    titulo: 'Cargos pendientes',
    corto: plural(abiertos.length, 'cargo pendiente', 'cargos pendientes'),
    detalle: `${abiertos.length} ${plural(abiertos.length, 'equipo no devuelto', 'equipos no devueltos')} de ${personas} ${plural(personas, 'persona', 'personas')} sin resolver (descuento, pago, condonación o recuperación). Valor a cobrar: ${formatoMoneda(monto)}.`,
    conteo: abiertos.length,
    severidad: vencida ? 'alta' : 'media',
    ruta: '/directorio?tab=adeudos',
    monto,
  }
}

/** Alerta «Baja con adeudo sin resolver > N días»: personas con cargos pendientes de más de N días. null si no hay. */
export function alertaBajaAdeudo(now = Date.now()) {
  const dias = diasAdeudoAlerta()
  const vencidos = cargosAbiertos().filter((c) => (now - c.fecha) / DIA_MS > dias)
  if (vencidos.length === 0) return null
  const porPersona = new Map()
  for (const c of vencidos) {
    const g = porPersona.get(c.participanteId) ?? { nombre: getParticipante(c.participanteId)?.nombre ?? c.usuarioAfectado ?? 'Sin nombre', n: 0, valor: 0, dias: 0 }
    g.n += 1
    g.valor += c.valorCobrado
    g.dias = Math.max(g.dias, Math.floor((now - c.fecha) / DIA_MS))
    porPersona.set(c.participanteId, g)
  }
  const grupos = [...porPersona.values()].sort((a, b) => b.dias - a.dias)
  const valor = grupos.reduce((s, g) => s + g.valor, 0)
  return {
    id: 'baja_adeudo',
    regla: 'baja_adeudo',
    severidad: 'alta',
    titulo: 'Baja con adeudo sin resolver',
    detalle: `${grupos.length} ${plural(grupos.length, 'persona dada de baja sigue', 'personas dadas de baja siguen')} con equipos no devueltos sin resolver hace más de ${dias} días (${formatoMoneda(valor)}). Define el descuento, pago, condonación o recuperación.`,
    conteo: grupos.length,
    valor,
    items: grupos.map((g) => ({ texto: `${g.nombre}: ${g.n} ${plural(g.n, 'equipo', 'equipos')} · ${formatoMoneda(g.valor)} · ${g.dias} días`, ruta: '/directorio?tab=adeudos' })),
  }
}

/** Texto corto del estado de cobro. */
export function etiquetaCobro(estado) {
  return ESTADO_COBRO_LABEL[estado] ?? estado
}

// ---- Documento «Relación de equipos no devueltos y valor calculado» ----

/** Pie del documento: texto de ayuda editable, NO asesoría legal (SPEC Fase 1 §4). */
export const AVISO_DESCUENTO_LEGAL =
  'El descuento o cobro debe validarlo Recursos Humanos/Legal conforme a la ley aplicable (p. ej. Ley Federal del Trabajo, art. 110) y al convenio firmado por el trabajador.'

/**
 * Filas de la relación de una persona: sus equipos no devueltos (los ya recuperados no cuentan), con serie, modelo, fecha de entrega y valores.
 * @param {{ cargos: object[] }} grupo - Un grupo de `adeudosPorPersona`.
 */
export function filasRelacionNoDevueltos(grupo) {
  const filas = grupo.cargos
    .filter((c) => c.estadoCobro !== 'recuperado')
    .map((c) => {
      const eq = getEquipo(c.equipoId)
      const entrega = listResponsivas(c.equipoId).find((r) => r.tipo === 'entrega')
      return {
        cargoId: c.id,
        equipo: eq?.modelo || eq?.numeroSerie || c.equipoId,
        marca: eq?.marca ?? '',
        serie: eq?.numeroSerie ?? '',
        fechaEntrega: entrega?.fecha ?? eq?.fechaAsignacion ?? '',
        valorCalculado: c.valorCalculado,
        valorCobrado: c.valorCobrado,
        estadoCobro: c.estadoCobro,
      }
    })
  return {
    filas,
    totalCalculado: filas.reduce((s, f) => s + f.valorCalculado, 0),
    totalCobrado: filas.reduce((s, f) => s + f.valorCobrado, 0),
  }
}

// ---- Exportación a Excel ----

/** Evita que Excel interprete un texto como fórmula al abrir el archivo. */
const seguro = (v) => {
  const s = v ?? ''
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s
}

const fechaIso = (ts) => (ts ? new Date(ts).toISOString().slice(0, 10) : '')

/** Filas de «Bajas con adeudo» para Excel: una por cargo, con la persona, el equipo, los valores y el estado de cobro. */
export function filasExcelAdeudos(grupos) {
  const filas = []
  for (const g of grupos) {
    for (const c of g.cargos) {
      const eq = getEquipo(c.equipoId)
      filas.push({
        Persona: seguro(g.nombre),
        Puesto: seguro(g.puesto),
        Equipo: seguro(eq?.modelo || eq?.numeroSerie || c.equipoId),
        'N° de serie': seguro(eq?.numeroSerie),
        Fecha: fechaIso(c.fecha),
        Motivo: seguro(c.motivo),
        'Valor calculado': c.valorCalculado,
        'Valor a cobrar': c.valorCobrado,
        'Estado de cobro': ESTADO_COBRO_LABEL[c.estadoCobro] ?? c.estadoCobro,
        'Fecha de resolución': fechaIso(c.fechaResolucion),
        'Resuelto por': seguro(c.resueltoPor),
        'Motivo de resolución': seguro(c.motivoResolucion),
        'Autorizó': seguro(c.autorizadoPor),
      })
    }
  }
  return filas
}
