import { addParticipante, listParticipantes, setParticipanteActivo } from './compras'
import { getFamilia } from './inventario/comunes'
import { addEquipo, getEquipo, listEquipos, updateEquipo } from './inventario/sistemas'
import { calcularValorDepreciado } from './inventario/depreciacion'
import { cambiarEstadoCobro, registrarBajaConCargo } from './inventario/cargosPerdida'
import { normalizarNombre } from './inventario/bajaPersonalCore'
import { toLocalDateString } from './dateUtils'

/**
 * Datos de demostración de la «baja de personal» (SOLO modo demo local; nunca con backend). Idempotente respecto al Directorio y a los equipos:
 *  - Da de alta (si no existen) a los colaboradores que ya figuran como responsables en el demo y liga sus equipos al Directorio.
 *  - Elena Márquez (demo) tiene DOS equipos asignados: sirve para recorrer el asistente (uno devuelto, otro no devuelto con cargo).
 *  - Dos bajas ya registradas: una con adeudo pendiente de hace 20 días (dispara la alerta) y otra ya descontada en el finiquito.
 * Los correos son FALSOS (@ejemplo.mx).
 */
const DIA = 86400000

export async function sembrarBajasDemo() {
  const soporte = 'Soporte e Infraestructura'
  const hoy = toLocalDateString(new Date())
  const diasAtras = (n) => toLocalDateString(new Date(Date.now() - n * DIA))

  /** Persona del Directorio por nombre (sin acentos ni mayúsculas); la crea como colaborador (sin roles) si no existe. */
  const persona = async (nombre, correo, area, puesto, ubicacionId) => {
    const existente = listParticipantes({ incluirInactivos: true }).find((p) => normalizarNombre(p.nombre) === normalizarNombre(nombre))
    if (existente) return existente
    return addParticipante({ nombre, correo: `${correo}@ejemplo.mx`, area, puesto, ubicacionId, roles: [] })
  }

  // 1) Los responsables que el demo ya tenía como texto libre pasan a ser personas del Directorio, con sus equipos vinculados.
  const conocidos = [
    ['Laura Méndez', 'laura.mendez.demo', 'Operaciones', 'Gerente de sucursal', 'suc-bolivia'],
    ['Carlos Ruiz', 'carlos.ruiz.demo', 'Compras', 'Analista de Compras', 'of-compras'],
    ['Ana Torres', 'ana.torres.demo', 'Ventas', 'Supervisora', 'suc-brasil-1'],
    ['Jorge Salas', 'jorge.salas.demo', 'Operaciones', 'Almacenista', 'cedis-sp-piso-2'],
    ['Mario Díaz', 'mario.diaz.demo', 'Ventas', 'Cajero', 'suc-san-pablo-1'],
  ]
  for (const [nombre, correo, area, puesto, ubi] of conocidos) {
    const p = await persona(nombre, correo, area, puesto, ubi)
    for (const e of listEquipos().filter((x) => !x.responsableId && normalizarNombre(x.usuarioAsignado) === normalizarNombre(nombre))) {
      await updateEquipo(e.id, { responsableId: p.id }, soporte)
    }
  }

  // 2) Elena Márquez (demo): dos equipos asignados, listos para el asistente de baja.
  const elena = await persona('Elena Márquez (demo)', 'elena.marquez.demo', 'Ventas', 'Líder de Sucursal', 'suc-bolivia')
  const asignado = (serie, familiaId, modelo, marca, costo, ubicacionId) =>
    addEquipo(
      { familiaId, modelo, marca, numeroSerie: serie, ubicacionId, proveedor: 'Proveedor Demo', fechaCompra: diasAtras(300), numeroFactura: `FAC-${serie.slice(-3)}`, costoTotal: costo, garantiaMeses: 12, estado: 'asignado', usuarioAsignado: elena.nombre, puesto: elena.puesto, responsableId: elena.id, fechaAsignacion: diasAtras(120) },
      soporte,
    )
  await asignado('CEL-A54-013', 'fam-celulares', 'Samsung Galaxy A54', 'Samsung', 7800, 'suc-bolivia')
  await asignado('RAD-450-024', 'fam-radios', 'Motorola DEP450', 'Motorola', 4200, 'suc-bolivia')

  // 3) Bajas ya registradas: una con adeudo pendiente de hace 20 días (alerta) y otra descontada en el finiquito.
  const bajaConAdeudo = async (nombre, correo, serie, familiaId, modelo, marca, costo, dias, estadoFinal) => {
    const p = await persona(nombre, correo, 'Operaciones', 'Operador', 'cedis-sp-piso-1')
    const eq = await addEquipo(
      { familiaId, modelo, marca, numeroSerie: serie, ubicacionId: 'cedis-sp-piso-1', proveedor: 'Proveedor Demo', fechaCompra: diasAtras(400), numeroFactura: `FAC-${serie.slice(-3)}`, costoTotal: costo, garantiaMeses: 12, estado: 'asignado', usuarioAsignado: p.nombre, puesto: p.puesto, responsableId: p.id, fechaAsignacion: diasAtras(200) },
      soporte,
    )
    const actual = getEquipo(eq.id)
    const valor = calcularValorDepreciado(actual, getFamilia(actual.familiaId))
    const cargo = await registrarBajaConCargo(
      { equipoId: eq.id, participanteId: p.id, usuarioAfectado: p.nombre, valorCalculado: valor, valorCobrado: valor, motivo: 'no_devuelto', autorizadoPor: 'Dirección General', notas: 'Renuncia: no devolvió el equipo', fecha: Date.now() - dias * DIA },
      { noDevuelto: true },
    )
    await setParticipanteActivo(p.id, false, 'Renuncia')
    if (estadoFinal) await cambiarEstadoCobro(cargo.id, estadoFinal, { role: 'talento', usuario: 'Talento (demo)', motivo: 'Se descontó en el finiquito' })
    return { p, cargo }
  }
  await bajaConAdeudo('Víctor Ibarra (demo)', 'victor.ibarra.demo', 'HP-440-008', 'fam-laptops', 'HP ProBook 440', 'HP', 18900, 20)
  await bajaConAdeudo('Lorena Pineda (demo)', 'lorena.pineda.demo', 'CEL-A54-014', 'fam-celulares', 'Samsung Galaxy A54', 'Samsung', 7800, 45, 'descontado_finiquito')
  void hoy
}
