// Pruebas de la Fase 1 «solo inventario» del front (sin servidor ni navegador): interruptor del módulo de Compras, permisos de Directorio de Mantenimiento,
// asistente de baja de personal (candado, devolución, cargo), estados de cobro, panel/alerta de adeudos, documento imprimible y cláusula de la responsiva.
// Mismo patrón que test-compras-local.mjs: se compila src/ con esbuild (viene con Vite) y se carga en Node con un localStorage falso.   Uso:  npm run test:inventario
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'esbuild'

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'inv-fase1-test-'))
const ENTRADA = [
  "export * from 'src/lib/compras/index'",
  "export { user, logout } from 'src/lib/auth'",
  "export * as sync from 'src/lib/dataSync'",
  "export * as access from 'src/lib/access'",
  "export * as modulos from 'src/lib/modulos'",
  "export * as pend from 'src/lib/misPendientes'",
  "export * as alertasRol from 'src/lib/alertasRol'",
  "export * as dirUtils from 'src/components/directorio/directorioUtils'",
  "export * as cargos from 'src/lib/inventario/cargosPerdida'",
  "export * as adeudos from 'src/lib/inventario/bajasAdeudo'",
  "export * as baja from 'src/lib/inventario/bajaPersonal'",
  "export { listBitacora } from 'src/lib/bitacora'",
  "export * as sistemas from 'src/lib/inventario/sistemas'",
  "export * as responsivas from 'src/lib/inventario/responsivas'",
  "export * as comunes from 'src/lib/inventario/comunes'",
  "export { cargarDatosDeEjemplo } from 'src/lib/demoSeed'",
  '',
].join('\n')
const ENTRADA_RUTAS = ["export { default as routes } from 'src/router/routes'", "export { user } from 'src/lib/auth'", "export * as modulos from 'src/lib/modulos'", ''].join('\n')

/** Plugin: los .vue no se compilan; se sustituyen por un módulo mínimo que dice de qué archivo venían (para saber qué componente eligió la ruta). */
const stubVue = {
  name: 'stub-vue',
  setup(b) {
    b.onResolve({ filter: /\.vue$/ }, (a) => ({ path: a.path, namespace: 'vue-stub' }))
    b.onLoad({ filter: /.*/, namespace: 'vue-stub' }, (a) => ({ contents: `export default { __stub: ${JSON.stringify(a.path)} }`, loader: 'js' }))
  },
}

async function compilar(nombre, { apiUrl, entrada = ENTRADA, plugins = [] } = {}) {
  const salida = path.join(tmp, nombre)
  await build({
    stdin: { contents: entrada, resolveDir: raiz, sourcefile: 'entrada-prueba.js', loader: 'js' },
    bundle: true,
    format: 'esm',
    platform: 'node',
    outfile: salida,
    logLevel: 'error',
    plugins,
    alias: { src: path.join(raiz, 'src'), components: path.join(raiz, 'src/components'), pages: path.join(raiz, 'src/pages'), layouts: path.join(raiz, 'src/layouts'), app: raiz },
    define: {
      'import.meta.env.VITE_API_URL': JSON.stringify(apiUrl ?? ''),
      'import.meta.env.DEV': 'true',
      'import.meta.env.VITE_ALLOW_DEMO': '"true"',
      'import.meta.env.BASE_URL': '"/"',
      'import.meta.env.VITE_SUPABASE_URL': 'undefined',
      'import.meta.env.VITE_SUPABASE_ANON_KEY': 'undefined',
      'process.env.SERVER': 'undefined',
    },
  })
  return import(pathToFileURL(salida).href)
}

const memoria = new Map()
globalThis.localStorage = { getItem: (k) => (memoria.has(k) ? memoria.get(k) : null), setItem: (k, v) => void memoria.set(k, String(v)), removeItem: (k) => void memoria.delete(k) }

let total = 0
let fallos = 0
function ok(cond, nombre, extra) {
  total++
  if (!cond) {
    fallos++
    console.log(`  FALLA: ${nombre}`, extra !== undefined ? JSON.stringify(extra) : '')
  }
}
const seccion = (t) => console.log(`- ${t}`)
const rechaza = async (fn, re, nombre) => {
  try {
    await fn()
    ok(false, `${nombre}: debía rechazarse`)
  } catch (e) {
    ok(re.test(e instanceof Error ? e.message : String(e)), nombre, e instanceof Error ? e.message : e)
  }
}
const fuente = (rel) => fs.readFileSync(path.join(raiz, rel), 'utf8')

const ROLES = ['admin', 'capturista', 'mantenimiento', 'adquisiciones', 'finanzas', 'tesoreria', 'cuentas_por_pagar', 'talento', 'solicitante']
const SECCIONES = ['inicio', 'sistemas', 'mantenimiento', 'solicitudes', 'compras', 'proveedores', 'auditorias', 'directorio', 'bitacora']

try {
  const X = await compilar('inv-local.mjs')
  const A = X.access
  const M = X.modulos

  // ------------------------------------------------------------------------------------------------------------------------------- interruptor
  seccion('Interruptor del módulo de Compras: encendido por omisión; apagado oculta menús y Compras en Inicio, pendientes y alertas')
  ok(M.comprasActivo() === true, 'sin VITE_MODULO_COMPRAS el módulo está ENCENDIDO (default true)')
  const matrizOn = Object.fromEntries(ROLES.map((r) => [r, SECCIONES.filter((s) => A.canViewSeccion(r, s))]))
  ok(matrizOn.adquisiciones.includes('compras') && matrizOn.adquisiciones.includes('proveedores') && matrizOn.finanzas.includes('compras') && matrizOn.admin.includes('proveedores') && matrizOn.capturista.includes('compras') && !matrizOn.capturista.includes('proveedores'), 'encendido: el menú de Compras y Proveedores es el de siempre')
  ok(A.homeSecciones('finanzas').compras === 'completa' && A.homeSecciones('admin').comprasGrafico === true && A.homeSecciones('adquisiciones').compras === 'conteos' && A.alcanceAlertas('admin').compras === true && A.alcanceAlertas('finanzas')?.compras === true, 'encendido: Inicio y alertas de Compras como siempre')
  const homeOn = Object.fromEntries(ROLES.map((r) => [r, JSON.stringify(A.homeSecciones(r))]))

  M.setModuloCompras(false)
  ok(M.comprasActivo() === false && M.moduloCompras.value === false, 'setModuloCompras(false) apaga el módulo (estado reactivo)')
  for (const r of ROLES) {
    ok(!A.canViewSeccion(r, 'compras') && !A.canViewSeccion(r, 'proveedores') && !A.canViewCompras(r) && !A.canViewProveedores(r), `apagado: ${r} no ve Compras ni Proveedores (menú ni ruta)`)
    const resto = SECCIONES.filter((s) => s !== 'compras' && s !== 'proveedores' && A.canViewSeccion(r, s))
    ok(JSON.stringify(resto) === JSON.stringify(matrizOn[r].filter((s) => s !== 'compras' && s !== 'proveedores')), `apagado: ${r} conserva el resto de su menú (Inicio, inventario, Directorio…)`, resto)
    ok(A.canViewSeccion(r, 'inicio'), `apagado: ${r} siempre tiene Inicio (sin pantallas en blanco)`)
    const h = A.homeSecciones(r)
    ok(h.compras === null && h.comprasGrafico === false, `apagado: el Inicio de ${r} no trae franja ni gráfico de Compras`)
  }
  ok(['adquisiciones', 'finanzas', 'tesoreria', 'cuentas_por_pagar'].every((r) => A.canViewSeccion(r, 'inicio')), 'los perfiles de Compras quedan con Inicio')
  ok(A.canViewSeccion('adquisiciones', 'directorio') && A.canViewSeccion('finanzas', 'directorio') && A.canViewSeccion('adquisiciones', 'sistemas') && A.canViewSeccion('adquisiciones', 'solicitudes'), 'Adquisiciones y Finanzas conservan Directorio e inventario (lo que ya les tocaba)')
  ok(A.alcanceAlertas('admin').compras === false && A.alcanceAlertas('finanzas') === null && A.alcanceAlertas('capturista').compras === false, 'apagado: ninguna alerta de Compras (Finanzas sin alertas)')
  ok(A.homeSecciones('admin').kpisInventario === true && A.homeSecciones('capturista').dominio === 'sistemas' && A.homeSecciones('mantenimiento').dominio === 'mantenimiento', 'apagado: el Inicio de inventario de Dirección, Soporte y Mantenimiento no cambia')
  ok(/Compras Indirectas no está activo/.test(A.homeSecciones('finanzas').subtitulo) && A.homeSecciones('finanzas').pendientes === false, 'apagado: Finanzas ve un Inicio sencillo con la explicación')
  M.setModuloCompras(true)
  ok(JSON.stringify(Object.fromEntries(ROLES.map((r) => [r, JSON.stringify(A.homeSecciones(r))]))) === JSON.stringify(homeOn) && ROLES.every((r) => JSON.stringify(SECCIONES.filter((s) => A.canViewSeccion(r, s))) === JSON.stringify(matrizOn[r])), 'volver a encender deja TODO idéntico a antes')

  seccion('Lectura de /api/salud al arrancar (público): modulos.compras decide; sin respuesta o sin el dato se conserva el valor')
  const peticiones = []
  let cuerpoSalud = { ok: true, modulos: { compras: false } }
  let estadoSalud = 200
  const srv = http.createServer((req, res) => {
    peticiones.push({ metodo: req.method, ruta: req.url, auth: req.headers.authorization })
    res.writeHead(estadoSalud, { 'content-type': 'application/json' })
    res.end(JSON.stringify(cuerpoSalud))
  })
  await new Promise((r) => srv.listen(0, '127.0.0.1', r))
  const base = `http://127.0.0.1:${srv.address().port}/api`
  M.setModuloCompras(true)
  ok((await M.cargarModulos({ apiUrl: base })) === false && M.comprasActivo() === false, 'con compras=false el módulo se apaga')
  ok(peticiones.length === 1 && peticiones[0].metodo === 'GET' && peticiones[0].ruta === '/api/salud' && !peticiones[0].auth, 'GET /api/salud sin sesión (sin Authorization)', peticiones)
  cuerpoSalud = { ok: true, modulos: { compras: true } }
  ok((await M.cargarModulos({ apiUrl: `${base}/` })) === true, 'con compras=true se enciende (acepta la base con diagonal final)')
  cuerpoSalud = { ok: true }
  M.setModuloCompras(false)
  ok((await M.cargarModulos({ apiUrl: base })) === false, 'servidor antiguo sin «modulos»: se conserva el valor actual')
  cuerpoSalud = { ok: true, modulos: { compras: 'no' } }
  ok((await M.cargarModulos({ apiUrl: base })) === false && M.comprasDeSalud({ modulos: { compras: 'no' } }) === undefined, 'valor que no es booleano: se ignora')
  M.setModuloCompras(true)
  estadoSalud = 503
  ok((await M.cargarModulos({ apiUrl: base })) === true, 'error 503: el módulo queda encendido (valor por omisión)')
  estadoSalud = 200
  await new Promise((r) => srv.close(r))
  ok((await M.cargarModulos({ apiUrl: base, timeoutMs: 800 })) === true, 'servidor caído: no truena y queda encendido')
  const antes = peticiones.length
  ok((await M.cargarModulos({ apiUrl: '' })) === true && peticiones.length === antes, 'modo demo/local (sin API): no se pide nada y rige VITE_MODULO_COMPRAS')
  ok(M.MSG_MODULO_COMPRAS_INACTIVO === 'Este módulo no está activo en esta instalación.', 'mensaje de las páginas públicas')
  const fuenteModulos = fuente('src/lib/modulos.js')
  ok(/VITE_MODULO_COMPRAS/.test(fuenteModulos) && fuente('quasar.config.js').includes("'modulos'") && fs.existsSync(path.join(raiz, 'src/boot/modulos.js')), 'VITE_MODULO_COMPRAS y el boot «modulos» están registrados')
  ok(/--solo-inventario/.test(fuente('scripts/build-demo.mjs')) && /demo_solo_inventario\.html/.test(fuente('scripts/build-demo.mjs')) && JSON.parse(fuente('package.json')).scripts['build:demo:inventario'] === 'node scripts/build-demo.mjs --solo-inventario', 'script build:demo:inventario genera demo_solo_inventario.html')

  seccion('Rutas: con Compras apagado /compras* y /proveedores redirigen a Inicio y las páginas públicas dicen «módulo no activo»')
  const R = await compilar('inv-rutas.mjs', { entrada: ENTRADA_RUTAS, plugins: [stubVue] })
  const hijos = R.routes.find((r) => r.path === '/').children
  const guarda = (p) => hijos.find((r) => r.path === p).beforeEnter
  const pub = (p) => R.routes.find((r) => r.path === p).component
  R.modulos.setModuloCompras(true)
  R.user.value = { id: 'u', username: 'adq', displayName: 'Adquisiciones', role: 'adquisiciones' }
  ok(guarda('compras')() === true && guarda('proveedores')() === true && guarda('compras/requisicion/:folio')() === true, 'encendido: Adquisiciones entra a /compras, /proveedores y a una requisición')
  ok((await pub('/compras/nueva')()).default.__stub.includes('SolicitarCompraPage') && (await pub('/compras/estatus/:folio/:token')()).default.__stub.includes('SeguimientoPage') && (await pub('/compras/aprobar/:token')()).default.__stub.includes('AprobarPage'), 'encendido: las páginas públicas son las de siempre')
  R.modulos.setModuloCompras(false)
  for (const rol of ROLES.filter((r) => r !== 'solicitante')) {
    R.user.value = { id: 'u', username: rol, displayName: rol, role: rol }
    ok(guarda('compras')() === '/' && guarda('proveedores')() === '/' && guarda('compras/requisicion/:folio')() === '/', `apagado: ${rol} es redirigido a Inicio al entrar a /compras*, /proveedores`)
    ok(guarda('sistemas')() === (A.canViewSeccion(rol, 'sistemas') ? true : '/') && guarda('directorio')() === (A.canViewSeccion(rol, 'directorio') ? true : '/'), `apagado: ${rol} conserva el acceso a sus pantallas de inventario y Directorio`)
  }
  for (const p of ['/compras/nueva', '/compras/estatus/:folio/:token', '/compras/aprobar/:token']) ok((await pub(p)()).default.__stub.includes('ModuloInactivoPage'), `apagado: ${p} muestra «Este módulo no está activo en esta instalación»`)
  ok((await R.routes.find((r) => r.path === '/solicitar').component()).default.__stub.includes('SolicitarPage'), 'la solicitud de inventario (/solicitar) y las verificaciones por QR siguen activas')
  ok(/MSG_MODULO_COMPRAS_INACTIVO/.test(fuente('src/pages/publico/ModuloInactivoPage.vue')), 'la página de módulo inactivo usa el mensaje exacto')

  // Pendientes y alertas del rol con Compras apagado
  M.setModuloCompras(false)
  for (const rol of ['finanzas', 'tesoreria', 'cuentas_por_pagar']) ok(X.pend.getMisPendientes(rol).length === 0 && X.alertasRol.getAlertasRol(rol).length === 0, `apagado: ${rol} no tiene pendientes ni alertas`)

  seccion('Con la API y Compras apagado no se piden las tablas del proceso de compras (evita 503 ruidosos); Directorio, config y notificaciones sí')
  const reqs = []
  const srvApi = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x')
    reqs.push({ metodo: req.method, ruta: u.pathname.replace(/^.*\/rest\//, '') })
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end('[]')
  })
  await new Promise((r) => srvApi.listen(0, '127.0.0.1', r))
  const P = await compilar('inv-api.mjs', { apiUrl: `http://127.0.0.1:${srvApi.address().port}/api` })
  P.user.value = { id: 'a', username: 'admin', displayName: 'Dirección', role: 'admin' }
  P.modulos.setModuloCompras(false)
  await P.sync.loadAllCaches()
  const apagadas = reqs.filter((r) => r.metodo === 'GET').map((r) => r.ruta)
  const PROCESO = ['cmp_requisiciones', 'cmp_partidas', 'cmp_historial', 'cmp_cotizaciones', 'cmp_cotizacion_items', 'cmp_aprobaciones', 'cmp_tokens', 'cmp_dinero', 'cmp_compras', 'cmp_recepciones', 'cmp_proveedores', 'cmp_categorias', 'cmp_catalogo']
  ok(PROCESO.every((t) => !apagadas.includes(t)), 'apagado: no se piden las tablas del proceso de compras', apagadas.filter((t) => PROCESO.includes(t)))
  ok(['cmp_participantes', 'cmp_config', 'cmp_notificaciones', 'inv_equipos', 'inv_cargos_perdida', 'inv_responsivas'].every((t) => apagadas.includes(t)), 'apagado: Directorio, reglas, notificaciones e inventario se siguen pidiendo', apagadas)
  ok(P.sync.areAllCachesReady() && P.listRequisiciones().length === 0 && P.listProveedores().length === 0, 'apagado: las cachés quedan listas y vacías (la app arranca sin pantallas en blanco)')
  reqs.length = 0
  P.modulos.setModuloCompras(true)
  await P.sync.loadAllCaches()
  const encendidas = reqs.filter((r) => r.metodo === 'GET').map((r) => r.ruta)
  ok(PROCESO.every((t) => encendidas.includes(t) || t === 'cmp_tokens'), 'encendido: se piden las tablas de compras como siempre', encendidas)
  P.user.value = null
  srvApi.closeAllConnections?.()
  await new Promise((r) => srvApi.close(r))

  // ------------------------------------------------------------------------------------------------------------------------------- Directorio de Mantenimiento
  seccion('Directorio: Mantenimiento administra COLABORADORES (roles [] o [solicitante]), nunca otros roles; los demás roles sin cambio')
  const todosRoles = X.ROLES_PARTICIPANTE.map((r) => r.id)
  const colab = { roles: [] }
  const sol = { roles: ['solicitante'] }
  ok(A.canManageDirectorio('mantenimiento'), 'Mantenimiento entra a las acciones del Directorio')
  ok(A.canManageParticipante('mantenimiento', colab) && A.canManageParticipante('mantenimiento', sol) && A.canManageParticipante('mantenimiento', undefined) && A.canManageParticipante('mantenimiento', { roles: undefined }), 'Mantenimiento puede sobre colaboradores (sin roles), solicitantes puros y en el alta')
  for (const roles of [['solicitante', 'auditor'], ['infraestructura'], ['mantenimiento'], ['finanzas'], ['talento'], ['direccion'], ['comprador'], ['tesoreria'], ['cuentas_por_pagar'], ['auditor']]) ok(!A.canManageParticipante('mantenimiento', { roles }), `Mantenimiento NO puede sobre roles ${roles.join('+')}`)
  ok(JSON.stringify(A.rolesAsignables('mantenimiento', todosRoles)) === '["solicitante"]' && A.canAssignRoles('mantenimiento', ['solicitante'], todosRoles) && A.canAssignRoles('mantenimiento', [], todosRoles) && !A.canAssignRoles('mantenimiento', ['solicitante', 'finanzas'], todosRoles) && !A.canAssignRoles('mantenimiento', ['infraestructura'], todosRoles), 'roles asignables de Mantenimiento: solo «solicitante» (o ninguno)')
  ok(A.canCrearColaboradorSinRol('mantenimiento') && A.canCrearColaboradorSinRol('talento') && A.canCrearColaboradorSinRol('capturista') && A.canCrearColaboradorSinRol('admin') && !A.canCrearColaboradorSinRol('adquisiciones'), 'quién puede dejar a alguien sin roles: todos los administradores menos Adquisiciones')
  ok(!A.canAssignRoles('adquisiciones', [], todosRoles) && A.canManageParticipante('adquisiciones', sol) && !A.canManageParticipante('adquisiciones', colab), 'Adquisiciones sin cambio: solo solicitantes puros')
  for (const r of ['talento', 'capturista']) ok(A.canManageParticipante(r, colab) && A.canManageParticipante(r, { roles: ['infraestructura'] }) && !A.canManageParticipante(r, { roles: ['finanzas'] }), `${r}: sin cambio`)
  ok(A.canManageParticipante('admin', { roles: ['finanzas'] }) && !A.canSetTopeAprobacion('mantenimiento'), 'Dirección todos; el tope de aprobación sigue siendo solo de Dirección')
  ok(['finanzas', 'tesoreria', 'cuentas_por_pagar', 'solicitante'].every((r) => !A.canManageDirectorio(r) && !A.canManageParticipante(r, colab)), 'los demás roles no administran a nadie')
  ok(/^Mantenimiento solo administra a colaboradores y solicitantes/.test(A.MSG_MANTENIMIENTO_SOLO_COLABORADORES) && X.dirUtils.motivoRolesNoAsignables('mantenimiento') === A.MSG_MANTENIMIENTO_SOLO_COLABORADORES && X.dirUtils.textoSoloLectura('mantenimiento') === A.MSG_PERFIL_SOLO_LECTURA_MANTENIMIENTO, 'mensajes de solo lectura y de rechazo para Mantenimiento')
  const filaCsv = (correo, roles) => ({ linea: 2, nombre: `P ${correo}`, correo, area: '', sucursal: '', puesto: '', roles, rolesDeclarados: roles.length > 0, avisos: [], errores: [] })
  ok(X.dirUtils.clasificarFilaCsv(filaCsv('a@ejemplo.mx', ['solicitante']), { role: 'mantenimiento' }).estado === 'nuevo' && X.dirUtils.clasificarFilaCsv(filaCsv('b@ejemplo.mx', ['finanzas']), { role: 'mantenimiento' }).estado === 'error', 'CSV de Mantenimiento: solicitantes entran, finanzas se rechaza')
  const modalSrc = fuente('src/components/directorio/ParticipanteModal.vue')
  ok(/esMantenimiento/.test(modalSrc) && /aviso-mantenimiento/.test(modalSrc) && /canCrearColaboradorSinRol/.test(modalSrc) && /mensajeCandadoBaja/.test(modalSrc), 'el formulario de la persona trae los mensajes de Mantenimiento, el alta sin roles y el aviso de candado de baja')

  // ------------------------------------------------------------------------------------------------------------------------------- demo solo inventario + baja de personal
  seccion('Demo solo inventario: Directorio sembrado, sin requisiciones; personas con equipos vinculados y dos bajas con adeudo')
  memoria.clear()
  M.setModuloCompras(false)
  await X.cargarDatosDeEjemplo()
  ok(X.listRequisiciones().length === 0 && X.listProveedores().length === 0 && X.listParticipantes().length >= 10, 'la demo solo inventario no trae requisiciones ni proveedores, pero sí el Directorio', { req: X.listRequisiciones().length, part: X.listParticipantes().length })
  const personas = X.listParticipantes({ incluirInactivos: true })
  const porNombre = (n) => personas.find((p) => p.nombre === n)
  const elena = porNombre('Elena Márquez (demo)')
  ok(!!elena && elena.roles.length === 0 && elena.correo.endsWith('@ejemplo.mx'), 'Elena (demo) es un colaborador sin roles con correo de ejemplo')
  ok(X.listParticipantes({ incluirInactivos: true }).every((p) => /@ejemplo\.mx$/.test(p.correo)), 'todos los correos de la demo son de ejemplo')
  const laura = porNombre('Laura Méndez')
  ok(!!laura && X.sistemas.listEquipos().some((e) => e.responsableId === laura.id), 'los responsables que eran texto libre quedaron ligados al Directorio (responsableId)')

  seccion('Baja de personal: sin equipos se da de baja directo; con equipos el candado exige devolución o cargo (mensaje del servidor)')
  const sinEquipos = await X.addParticipante({ nombre: 'Persona Sin Equipos', correo: 'sin.equipos@ejemplo.mx', roles: [] })
  ok(X.baja.equiposPendientesDePersona(sinEquipos.id).length === 0 && X.baja.mensajeCandadoBaja(sinEquipos) === '', 'sin equipos: no hay candado')
  await X.setParticipanteActivo(sinEquipos.id, false, 'Renuncia')
  ok(X.getParticipante(sinEquipos.id).activo === false && X.getParticipante(sinEquipos.id).motivoBaja === 'Renuncia', 'sin equipos: la baja se confirma con su motivo (nada se borra)')

  const pend = X.baja.equiposPendientesDePersona(elena.id)
  ok(pend.length === 2 && pend.every((e) => e.estado === 'asignado'), 'Elena tiene 2 equipos asignados a su nombre', pend.map((e) => e.numeroSerie))
  const msg = X.baja.mensajeCandadoBaja(elena)
  ok(/^No se puede dar de baja a Elena Márquez \(demo\): tiene 2 equipo\(s\) asignado\(s\) sin devolución ni cargo registrado \(.+\)\. Registra la devolución o el cargo por pérdida primero\.$/.test(msg), 'mensaje del candado, igual al del servidor', msg)
  await rechaza(() => X.setParticipanteActivo(elena.id, false, 'Renuncia'), /^No se puede dar de baja a Elena Márquez/, 'con equipos pendientes la baja se rechaza')
  ok(X.getParticipante(elena.id).activo === true, 'Elena sigue activa tras el rechazo')
  // Custodios: cada uno resuelve solo su dominio
  const sit = (rol) => X.baja.situacionBaja(elena.id, rol)
  ok(sit('capturista').propios.length === 2 && sit('capturista').otros.length === 0, 'Soporte (capturista) resuelve los 2 equipos de Sistemas')
  ok(sit('mantenimiento').propios.length === 0 && sit('mantenimiento').otros.length === 2 && sit('mantenimiento').pendientes === 2, 'Mantenimiento no resuelve equipos de Sistemas: el asistente los muestra como pendientes de otro custodio')
  ok(sit('admin').propios.length === 2 && sit('admin').otros.length === 0, 'Dirección resuelve todo')
  ok(sit('talento').propios.length === 0 && sit('talento').otros.length === 2 && sit('talento').pendientes === 2, 'Talento ve los 2 equipos pendientes pero NO puede resolverlos (solo lectura en inventario)')
  ok(!A.canResolverEquipoBaja('talento', 'sistemas') && !A.canResolverEquipoBaja('talento', 'mantenimiento'), 'Talento no resuelve equipos de ningún dominio')
  ok(A.canEjecutarBajaPersonal('capturista') && A.canEjecutarBajaPersonal('mantenimiento') && A.canEjecutarBajaPersonal('admin') && !A.canEjecutarBajaPersonal('talento') && !A.canEjecutarBajaPersonal('adquisiciones') && !A.canEjecutarBajaPersonal('finanzas'), 'quién registra devoluciones y cargos de equipos: Dirección y los custodios (no Talento)')
  ok(A.canResolverEquipoBaja('capturista', 'sistemas') && !A.canResolverEquipoBaja('capturista', 'mantenimiento') && A.canResolverEquipoBaja('mantenimiento', 'mantenimiento') && !A.canResolverEquipoBaja('mantenimiento', 'sistemas') && A.canResolverEquipoBaja('admin', 'mantenimiento'), 'canResolverEquipoBaja por dominio')
  // Texto legado (aviso, no bloquea)
  const legado = await X.sistemas.addEquipo({ familiaId: 'fam-laptops', modelo: 'Laptop legado', numeroSerie: 'LEG-001', costoTotal: 9000, estado: 'asignado', usuarioAsignado: 'ELENA MARQUEZ (demo)', ubicacionId: 'suc-bolivia' }, 'Soporte')
  ok(X.baja.equiposLegadoPorNombre(elena).some((e) => e.id === legado.id) && !X.baja.equiposPendientesDePersona(elena.id).some((e) => e.id === legado.id), 'un equipo con el nombre escrito a mano (otro acento/mayúsculas) se AVISA pero no bloquea')
  ok(X.baja.situacionBaja(elena.id, 'capturista').legado.length === 1, 'la situación de la baja trae el aviso de texto legado')

  // (a) Devuelto
  const [eqDevuelto, eqNoDevuelto] = pend
  const nResp = X.responsivas.listResponsivas(eqDevuelto.id).length
  await rechaza(() => X.baja.registrarDevolucionBaja({ equipo: eqDevuelto, participante: elena, estadoFisico: 'bueno' }), /ubicación donde queda/, 'la devolución exige ubicación destino')
  await rechaza(() => X.baja.registrarDevolucionBaja({ equipo: eqDevuelto, participante: elena, ubicacionId: 'no-existe' }), /ubicación donde queda/, 'la ubicación destino debe existir')
  await rechaza(() => X.baja.registrarDevolucionBaja({ equipo: eqDevuelto, participante: elena, ubicacionId: 'of-soporte-infraestructura', estadoFisico: 'raro' }), /estado físico/, 'el estado físico debe ser uno de la lista')
  const resp = await X.baja.registrarDevolucionBaja({ equipo: eqDevuelto, participante: elena, ubicacionId: 'of-soporte-infraestructura', estadoFisico: 'bueno', fotoUrl: 'data:image/png;base64,AAAA', registradoPor: 'Soporte (prueba)', autorizadoPor: 'Dirección' })
  const despues = X.sistemas.getEquipo(eqDevuelto.id)
  ok(resp.tipo === 'devolucion' && resp.ubicacionId === 'of-soporte-infraestructura' && resp.fotoUrl && resp.responsableId === elena.id && /Devolución al causar baja/.test(resp.notas) && X.responsivas.listResponsivas(eqDevuelto.id).length === nResp + 1, 'devolución: responsiva tipo «devolucion» con ubicación, foto y estado físico', resp)
  ok(despues.estado === 'disponible' && !despues.usuarioAsignado && !despues.responsableId && despues.ubicacionId === 'of-soporte-infraestructura', 'devolución: el equipo queda «disponible», sin responsable y en la ubicación elegida', despues)
  ok(X.sistemas.listMovimientos(eqDevuelto.id).some((m) => m.estadoNuevo === 'disponible' && /Devolución al causar baja/.test(m.motivo ?? '')), 'devolución: el movimiento del equipo lleva el motivo')
  ok(X.baja.equiposPendientesDePersona(elena.id).length === 1, 'queda 1 equipo pendiente')
  await rechaza(() => X.setParticipanteActivo(elena.id, false, 'Renuncia'), /tiene 1 equipo\(s\) asignado\(s\)/, 'con 1 equipo pendiente el candado sigue (dice cuántos)')
  // (b) No devuelto con cargo
  const fam = X.comunes.getFamilia(eqNoDevuelto.familiaId)
  const cargo = await X.cargos.registrarBajaConCargo(
    { equipoId: eqNoDevuelto.id, participanteId: elena.id, usuarioAfectado: elena.nombre, valorCalculado: 5000, valorCobrado: 4500, motivo: 'no_devuelto', autorizadoPor: 'Dirección', notas: 'Ajuste del valor cobrado: acuerdo con RH' },
    { noDevuelto: true },
  )
  void fam
  const eqBaja = X.sistemas.getEquipo(eqNoDevuelto.id)
  ok(eqBaja.estado === 'baja' && cargo.participanteId === elena.id && cargo.estadoCobro === 'pendiente' && cargo.valorCalculado === 5000 && cargo.valorCobrado === 4500, 'no devuelto: cargo ligado a la persona, estado «pendiente», valor cobrado editable', cargo)
  ok(X.sistemas.listMovimientos(eqNoDevuelto.id).some((m) => m.estadoNuevo === 'baja' && m.motivo === 'No devuelto al causar baja el responsable'), 'no devuelto: el equipo pasa a baja con el motivo «No devuelto al causar baja el responsable»')
  ok(X.baja.equiposPendientesDePersona(elena.id).length === 0 && X.baja.situacionBaja(elena.id, 'capturista').pendientes === 0, 'todo resuelto: ya no hay equipos pendientes')
  ok(sit('talento').pendientes === 0 && sit('talento').otros.length === 0, 'Talento ve que los custodios ya resolvieron todo')
  await X.setParticipanteActivo(elena.id, false, 'Renuncia voluntaria')
  ok(X.getParticipante(elena.id).activo === false && X.getParticipante(elena.id).motivoBaja === 'Renuncia voluntaria', '«Confirmar baja»: la persona queda desactivada con su motivo')
  ok(X.listBitacora({ tabla: 'inv_responsivas', accion: 'devolución' }).length >= 1 && X.listBitacora({ tabla: 'inv_cargos_perdida', accion: 'pérdida' }).some((b) => b.despues?.participanteId === elena.id), 'la bitácora registra la devolución y el cargo (inmutable)')

  // ------------------------------------------------------------------------------------------------------------------------------- estados de cobro
  seccion('Cargos por pérdida: estado de cobro (pendiente, descontado en finiquito, pagado, condonado, recuperado) y quién lo cambia')
  const C = X.cargos
  ok(JSON.stringify(C.ESTADOS_COBRO) === '["pendiente","descontado_finiquito","pagado","condonado","recuperado"]', 'los cinco estados del SPEC')
  for (const r of ['capturista', 'mantenimiento', 'adquisiciones', 'finanzas', 'solicitante']) {
    ok(!A.canResolverCobro(r), `${r} NO cambia el estado de cobro`)
    await rechaza(() => C.cambiarEstadoCobro(cargo.id, 'pagado', { role: r }), /Solo Talento o Dirección/, `${r}: cambiar el estado se rechaza`)
    await rechaza(() => C.ajustarValorCobrado(cargo.id, 100, { role: r, motivo: 'x' }), /Solo Talento o Dirección/, `${r}: ajustar el valor se rechaza`)
  }
  ok(A.canResolverCobro('talento') && A.canResolverCobro('admin') && A.canViewBajasAdeudo('capturista') && A.canViewBajasAdeudo('mantenimiento') && !A.canViewBajasAdeudo('adquisiciones') && !A.canViewBajasAdeudo('finanzas'), 'Talento y Dirección cambian; los custodios consultan; Adquisiciones y Finanzas no ven el panel')
  await rechaza(() => C.cambiarEstadoCobro(cargo.id, 'condonado', { role: 'talento' }), /motivo/, 'condonar exige motivo')
  await rechaza(() => C.cambiarEstadoCobro(cargo.id, 'recuperado', { role: 'talento', motivo: '  ' }), /motivo/, 'recuperar exige motivo')
  await rechaza(() => C.cambiarEstadoCobro(cargo.id, 'inventado', { role: 'talento' }), /no válido/, 'un estado inexistente se rechaza')
  await rechaza(() => C.cambiarEstadoCobro(cargo.id, 'pendiente', { role: 'talento' }), /ya está en ese estado/, 'no se repite el mismo estado')
  const desc = await C.cambiarEstadoCobro(cargo.id, 'descontado_finiquito', { role: 'talento', usuario: 'Talento (prueba)' })
  ok(desc.estadoCobro === 'descontado_finiquito' && desc.resueltoPor === 'Talento (prueba)' && typeof desc.fechaResolucion === 'number' && desc.valorCalculado === 5000, 'descontado en finiquito: guarda quién y cuándo; el valor calculado no cambia', desc)
  await rechaza(() => C.ajustarValorCobrado(cargo.id, 4000, { role: 'admin', motivo: '' }), /motivo/, 'ajustar el valor cobrado exige motivo')
  await rechaza(() => C.ajustarValorCobrado(cargo.id, -5, { role: 'admin', motivo: 'x' }), /0 o más/, 'el valor cobrado no puede ser negativo')
  const aj = await C.ajustarValorCobrado(cargo.id, 4000, { role: 'admin', motivo: 'Dirección autorizó cobrar menos' })
  ok(aj.valorCobrado === 4000 && aj.valorCalculado === 5000, 'valor cobrado ajustado por Dirección (el calculado no se edita)')
  ok(X.listBitacora({ tabla: 'inv_cargos_perdida', accion: 'cambio' }).some((b) => /Descontado en finiquito/.test(b.detalle ?? '')) && X.listBitacora({ tabla: 'inv_cargos_perdida', accion: 'cambio' }).some((b) => /Valor cobrado/.test(b.detalle ?? '') && /autorizó cobrar menos/.test(b.detalle ?? '')), 'el cambio de estado y el ajuste del valor cobrado quedan en la bitácora')
  const cond = await C.cambiarEstadoCobro(cargo.id, 'condonado', { role: 'admin', motivo: 'Condonado por Dirección' })
  ok(cond.estadoCobro === 'condonado' && cond.motivoResolucion === 'Condonado por Dirección', 'condonado con motivo')
  const rec = await C.cambiarEstadoCobro(cargo.id, 'recuperado', { role: 'talento', motivo: 'El trabajador lo entregó después', ubicacionId: 'of-soporte-infraestructura' })
  const recEq = X.sistemas.getEquipo(eqNoDevuelto.id)
  ok(rec.estadoCobro === 'recuperado' && recEq.estado === 'disponible' && recEq.ubicacionId === 'of-soporte-infraestructura' && !recEq.usuarioAsignado, 'recuperado: el equipo regresa a inventario («disponible», sin responsable, en la ubicación elegida)', recEq)
  ok(X.sistemas.listMovimientos(eqNoDevuelto.id).some((m) => m.estadoAnterior === 'baja' && m.estadoNuevo === 'disponible' && /Equipo recuperado/.test(m.motivo ?? '')), 'recuperado: queda su movimiento de regreso a inventario')
  const reabrir = await C.cambiarEstadoCobro(cargo.id, 'pendiente', { role: 'admin' })
  ok(reabrir.estadoCobro === 'pendiente' && reabrir.fechaResolucion === undefined && reabrir.resueltoPor === undefined, 'reabrir un cargo limpia quién y cuándo resolvió')
  ok(C.listCargosDePersona(elena.id).length === 1 && C.getCargoPerdida(cargo.id).id === cargo.id, 'los cargos se consultan por persona')
  ok(!/\.delete\(|DELETE/.test(fuente('src/lib/inventario/cargosPerdida.js')), 'ninguna operación de borrado (nada se borra)')

  // ------------------------------------------------------------------------------------------------------------------------------- panel, tarjeta y alerta
  seccion('Panel «Bajas con adeudo», tarjeta «Cargos pendientes» y alerta «Baja con adeudo sin resolver > N días»')
  const D = X.adeudos
  const grupos = D.adeudosPorPersona()
  const victor = grupos.find((g) => g.nombre === 'Víctor Ibarra (demo)')
  ok(!!victor && victor.vinculado && victor.cargos.length === 1 && victor.nPendientes === 1 && victor.totalPendiente === victor.totalCobrado && victor.puesto === 'Operador', 'el panel agrupa por persona del Directorio con totales y pendientes', victor)
  const t = D.totalesAdeudos(grupos)
  ok(t.personas === grupos.length && t.cargos === grupos.reduce((s, g) => s + g.cargos.length, 0) && Math.abs(t.calculado - grupos.reduce((s, g) => s + g.totalCalculado, 0)) < 0.01 && t.nPendientes >= 2, 'totales del panel', t)
  ok(D.adeudosPorPersona({ soloAbiertos: true }).every((g) => g.cargos.every((c) => c.estadoCobro === 'pendiente')), 'filtro de solo abiertos')
  ok(D.adeudosPorPersona({ dominio: 'mantenimiento' }).length === 0 && D.adeudosPorPersona({ dominio: 'sistemas' }).length === grupos.length, 'los custodios solo ven los cargos de su dominio (lectura)')
  ok(grupos.some((g) => !g.vinculado) && grupos.find((g) => g.nombre === 'Mario Díaz'), 'los cargos anteriores sin persona vinculada se listan aparte (sin alerta)')
  const abiertos = D.cargosAbiertos()
  ok(abiertos.every((c) => c.participanteId && c.estadoCobro === 'pendiente') && abiertos.some((c) => c.id === cargo.id), 'cargos abiertos = ligados a persona y pendientes')
  const tarjeta = D.pendientesAdeudo()
  ok(tarjeta && tarjeta.id === 'cargos-pendientes' && tarjeta.titulo === 'Cargos pendientes' && tarjeta.conteo === abiertos.length && tarjeta.ruta === '/directorio?tab=adeudos' && tarjeta.severidad === 'alta', 'tarjeta «Cargos pendientes» (alta: hay uno de hace 20 días)', tarjeta)
  const penTal = X.pend.getMisPendientes('talento').find((p) => p.id === 'cargos-pendientes')
  const penAdm = X.pend.getMisPendientes('admin').find((p) => p.id === 'cargos-pendientes')
  ok(!!penTal && !!penAdm && !X.pend.getMisPendientes('capturista').some((p) => p.id === 'cargos-pendientes') && !X.pend.getMisPendientes('adquisiciones').some((p) => p.id === 'cargos-pendientes'), 'la tarjeta aparece en Inicio de Talento y Dirección, no en los demás')
  ok(D.diasAdeudoAlerta() === 15, 'inv_dias_adeudo_alerta por omisión: 15 días')
  const alerta = D.alertaBajaAdeudo()
  ok(alerta && alerta.regla === 'baja_adeudo' && alerta.titulo === 'Baja con adeudo sin resolver' && alerta.severidad === 'alta' && alerta.items.some((i) => /Víctor Ibarra/.test(i.texto)) && !alerta.items.some((i) => /Lorena/.test(i.texto)), 'alerta por la baja de hace 20 días (la ya descontada no cuenta)', alerta)
  ok(X.alertasRol.getAlertasRol('talento').some((a) => a.regla === 'baja_adeudo') && X.alertasRol.getAlertasRol('admin').some((a) => a.regla === 'baja_adeudo'), 'la alerta llega a Talento y Dirección')
  ok(!X.alertasRol.getAlertasRol('capturista').some((a) => a.regla === 'baja_adeudo') && !X.alertasRol.getAlertasRol('mantenimiento').some((a) => a.regla === 'baja_adeudo') && !X.alertasRol.getAlertasRol('adquisiciones').some((a) => a.regla === 'baja_adeudo'), 'y no a los demás roles')
  await X.setConfig('invDiasAdeudoAlerta', 30)
  ok(D.diasAdeudoAlerta() === 30 && D.alertaBajaAdeudo() === null && D.pendientesAdeudo().severidad === 'media', 'con 30 días configurados ya no alerta (la tarjeta baja a media)')
  await X.setConfig('invDiasAdeudoAlerta', 15)
  ok(D.alertaBajaAdeudo() !== null, 'con 15 días vuelve a alertar')

  seccion('Exportación a Excel y documento imprimible «Relación de equipos no devueltos y valor calculado»')
  const filasX = D.filasExcelAdeudos(grupos)
  ok(filasX.length === grupos.reduce((s, g) => s + g.cargos.length, 0) && ['Persona', 'Puesto', 'Equipo', 'N° de serie', 'Valor calculado', 'Valor a cobrar', 'Estado de cobro', 'Resuelto por', 'Motivo de resolución'].every((k) => k in filasX[0]), 'una fila por cargo con persona, equipo, valores y estado de cobro', Object.keys(filasX[0] ?? {}))
  ok(filasX.some((f) => f['Estado de cobro'] === 'Descontado en finiquito') && filasX.some((f) => f['Estado de cobro'] === 'Pendiente'), 'el Excel trae el estado de cobro legible')
  ok(fuente('src/components/directorio/BajasAdeudoTab.vue').includes("XLSX.writeFile(wb, 'bajas_con_adeudo.xlsx')"), 'el panel exporta bajas_con_adeudo.xlsx')
  const rel = D.filasRelacionNoDevueltos(victor)
  ok(rel.filas.length === 1 && rel.filas[0].serie === 'HP-440-008' && rel.filas[0].equipo === 'HP ProBook 440' && rel.filas[0].fechaEntrega && rel.filas[0].valorCalculado === victor.totalCalculado && rel.totalCalculado === victor.totalCalculado && rel.totalCobrado === victor.totalCobrado, 'la relación trae serie, modelo, fecha de entrega, valor y total', rel)
  ok(D.filasRelacionNoDevueltos({ cargos: [{ ...cargo, estadoCobro: 'recuperado' }] }).filas.length === 0, 'un equipo recuperado ya no figura como no devuelto')
  ok(D.AVISO_DESCUENTO_LEGAL === 'El descuento o cobro debe validarlo Recursos Humanos/Legal conforme a la ley aplicable (p. ej. Ley Federal del Trabajo, art. 110) y al convenio firmado por el trabajador.', 'pie del documento: texto exacto del SPEC (ayuda editable, no asesoría legal)')
  const docSrc = fuente('src/components/directorio/RelacionNoDevueltosDocumento.vue')
  ok(/Relación de equipos no devueltos y valor calculado/.test(docSrc) && /Recursos Humanos \/ Talento/.test(docSrc) && /rol: 'Dirección'/.test(docSrc) && /AVISO_DESCUENTO_LEGAL/.test(docSrc) && /N° de serie/.test(docSrc) && /Fecha de entrega/.test(docSrc) && /Total/.test(docSrc) && /grupo\.puesto/.test(docSrc), 'el documento lleva título, nombre, puesto, serie, fecha de entrega, valores, total, firmas de RH/Talento y Dirección y el pie')
  ok(/printElement\(docRef/.test(fuente('src/components/directorio/RelacionNoDevueltosModal.vue')), 'el documento se imprime con el mecanismo de las responsivas')

  seccion('Cláusula de la responsiva (cmp_config inv_responsiva_clausula) editable por Dirección')
  const textoPropuesto = 'El responsable se obliga a conservar el equipo en buen estado, a usarlo solo para fines de la empresa y a devolverlo cuando termine su relación laboral o cuando se le requiera. En caso de no devolverlo, autoriza que se aplique el cargo correspondiente conforme a la política de la empresa y a la ley.'
  ok(X.getConfig().invResponsivaClausula === textoPropuesto && X.CLAUSULA_RESPONSIVA_DEFAULT === textoPropuesto, 'texto propuesto por omisión: el del SPEC')
  ok(X.AVISO_CLAUSULA_VALIDAR === 'Texto propuesto: validar con Legal/RH.', 'advertencia «Texto propuesto: validar con Legal/RH.»')
  await X.setConfig('invResponsivaClausula', 'Texto nuevo del compromiso de devolución.')
  ok(X.getConfig().invResponsivaClausula === 'Texto nuevo del compromiso de devolución.' && JSON.parse(memoria.get('dga_cmp_config')).inv_responsiva_clausula === 'Texto nuevo del compromiso de devolución.', 'Dirección edita el texto (se guarda en inv_responsiva_clausula)')
  ok(JSON.parse(memoria.get('dga_cmp_config')).inv_dias_adeudo_alerta === 15, 'y los días de alerta viajan en inv_dias_adeudo_alerta')
  await X.setConfig('invResponsivaClausula', '')
  await X.loadConfigCache()
  ok(X.getConfig().invResponsivaClausula === textoPropuesto, 'un texto vacío vuelve al propuesto')
  const respDoc = fuente('src/components/inventario/ResponsivaDocumento.vue')
  ok(/getConfig\(\)\.invResponsivaClausula/.test(respDoc) && /Compromiso de devolución/.test(respDoc) && /data-test="clausula-devolucion"/.test(respDoc), 'la responsiva imprime el compromiso de devolución desde la configuración')
  const reglasInv = fuente('src/components/directorio/ReglasInventarioTab.vue')
  ok(/AVISO_CLAUSULA_VALIDAR/.test(reglasInv) && /setConfig\(campo, valor\)/.test(reglasInv) && /puedeEditar/.test(reglasInv) && /esAdmin/.test(fuente('src/pages/DirectorioPage.vue')), 'la vista de reglas de inventario edita la cláusula solo con puedeEditar (Dirección) y muestra la advertencia')

  // ------------------------------------------------------------------------------------------------------------------------------- demo con compras (completo) intacto
  seccion('Demo completo (Compras encendido): sigue trayendo requisiciones, proveedores y las mismas bajas')
  memoria.clear()
  const Y = await compilar('inv-local-on.mjs')
  Y.modulos.setModuloCompras(true)
  await Y.cargarDatosDeEjemplo()
  ok(Y.listRequisiciones().length >= 10 && Y.listProveedores().length === 6 && Y.listParticipantes().length >= 10, 'la demo completa trae requisiciones, 6 proveedores y el Directorio', { req: Y.listRequisiciones().length })
  ok(Y.adeudos.adeudosPorPersona().some((g) => g.nombre === 'Víctor Ibarra (demo)') && Y.baja.situacionBaja(Y.listParticipantes().find((p) => p.nombre === 'Elena Márquez (demo)').id, 'capturista').pendientes === 2, 'y también las personas con equipos y bajas con adeudo')

  // Bundle de producción sin semillas (se revisa si ya hay un build)
  const dist = path.join(raiz, 'dist/spa')
  if (fs.existsSync(dist) && process.argv.includes('--revisar-dist')) {
    const js = fs.readdirSync(path.join(dist, 'assets')).filter((f) => f.endsWith('.js')).map((f) => fs.readFileSync(path.join(dist, 'assets', f), 'utf8')).join('\n')
    ok(!js.includes('Vizcarra2025') && !js.includes('Elena Márquez') && !js.includes('victor.ibarra.demo'), 'el bundle de producción no trae contraseñas ni semillas demo')
  }
} catch (e) {
  fallos++
  total++
  console.log('  FALLA inesperada:', e instanceof Error ? e.stack : e)
}

console.log(fallos === 0 ? `\nOK: ${total} comprobaciones, 0 fallos` : `\nFALLARON ${fallos} de ${total}`)
fs.rmSync(tmp, { recursive: true, force: true })
process.exitCode = fallos === 0 ? 0 : 1
process.exit(process.exitCode)
