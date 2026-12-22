/**
 * «Tipo» de artículo de Mantenimiento (Taladro, Caladora, Escalera…): un nivel debajo de la familia (Herramienta, Equipo, Refacción,
 * Material, Consumible). Es texto libre: esta lista solo SUGIERE y deduce el tipo a partir del nombre; lo que se escriba a mano se conserva
 * y aparece después como sugerencia. Cada entrada: [Tipo, palabras con las que se reconoce en el nombre del producto].
 */

const CATALOGO = {
  'fam-herramienta': [
    // Eléctrica e inalámbrica
    ['Taladro', 'taladro'],
    ['Rotomartillo', 'rotomartillo', 'roto martillo', 'martillo perforador'],
    ['Martillo demoledor', 'martillo demoledor', 'demoledor', 'rompedor'],
    ['Atornillador eléctrico', 'atornillador', 'destornillador electrico', 'desarmador electrico', 'desarmador inalambrico'],
    ['Llave de impacto', 'llave de impacto', 'pistola de impacto'],
    ['Caladora', 'caladora', 'sierra caladora'],
    ['Sierra circular', 'sierra circular'],
    ['Sierra sable', 'sierra sable', 'sierra reciproca'],
    ['Sierra ingleteadora', 'ingleteadora', 'sierra de inglete'],
    ['Sierra de mesa', 'sierra de mesa', 'sierra de banco'],
    ['Cortadora de metal', 'cortadora de metal', 'tronzadora'],
    ['Cortadora de loseta', 'cortadora de loseta', 'cortadora de azulejo', 'cortadora de piso'],
    ['Cortadora de vidrio', 'cortadora de vidrio', 'corta vidrio', 'cortavidrio', 'cortador de vidrio'],
    ['Pulidora / esmeriladora', 'pulidora', 'esmeriladora', 'amoladora', 'mini esmeril'],
    ['Esmeril de banco', 'esmeril de banco', 'esmeril'],
    ['Lijadora', 'lijadora'],
    ['Rebajadora (router)', 'rebajadora', 'router de madera', 'fresadora'],
    ['Cepillo eléctrico', 'cepillo electrico'],
    ['Mototool (Dremel)', 'dremel', 'mototool', 'moto tool'],
    ['Pistola de calor', 'pistola de calor', 'pistola de aire caliente'],
    ['Pistola para clavos', 'pistola para clavos', 'pistola de clavos', 'clavadora'],
    ['Engrapadora', 'engrapadora', 'pistola para grapas', 'pistola de grapas'],
    ['Pistola de silicón', 'pistola de silicon', 'pistola para silicon'],
    ['Pistola para pintar', 'pistola para pintar', 'pistola de pintura', 'aerografo'],
    ['Cautín', 'cautin'],
    ['Soplete', 'soplete'],
    // Manual
    ['Desarmador', 'desarmador', 'destornillador', 'juego de desarmadores'],
    ['Pinzas', 'pinza', 'alicate'],
    ['Llaves', 'llave espanola', 'llave allen', 'llave stilson', 'llave stillson', 'llave perica', 'llave ajustable', 'llave mixta', 'llave inglesa', 'juego de llaves'],
    ['Dados y matraca', 'matraca', 'juego de dados', 'autocle'],
    ['Martillo / mazo', 'martillo', 'marro', 'mazo'],
    ['Arco y segueta', 'arco y segueta', 'arco para segueta', 'arco de segueta', 'arco con segueta', 'ceguetas arcos'],
    ['Serrucho', 'serrucho'],
    ['Cincel / punzón', 'cincel', 'punzon'],
    ['Lima', 'lima', 'escofina'],
    ['Formón', 'formon'],
    ['Cúter / navaja', 'cuter', 'cutter', 'navaja'],
    ['Tijeras para lámina', 'tijera para lamina', 'tijera de hojalatero'],
    ['Cortapernos', 'cortapernos', 'corta pernos', 'cizalla'],
    ['Cortatubo', 'cortatubo', 'corta tubo'],
    ['Prensa / sargento', 'sargento', 'prensa'],
    ['Tornillo de banco', 'tornillo de banco'],
    ['Remachadora', 'remachadora'],
    ['Barreta', 'barreta', 'pata de cabra'],
    ['Cuchara y llana', 'cuchara de albanil', 'llana'],
    ['Espátula', 'espatula'],
    ['Pala / pico', 'pala', 'pico', 'zapapico'],
    ['Brochas y rodillos', 'brocha', 'rodillo'],
    ['Flexómetro', 'flexometro', 'cinta metrica'],
    ['Nivel', 'nivel'],
    ['Escuadra', 'escuadra'],
    ['Multímetro', 'multimetro', 'amperimetro', 'voltimetro'],
    ['Probador de corriente', 'probador'],
    ['Pelacables', 'pelacable', 'pela cable'],
    ['Ponchadora', 'ponchadora', 'crimpadora'],
    ['Guía / jalacables', 'jalacable', 'guia jalacable', 'guia para cable'],
    ['Dobladora de tubo', 'dobladora'],
    ['Terraja', 'terraja', 'tarraja'],
    ['Destapacaños', 'destapacano', 'destapa cano', 'sonda para drenaje'],
    ['Jardinería manual', 'tijera de podar', 'machete', 'rastrillo', 'azadon'],
  ],
  'fam-equipo-mtto': [
    ['Escalera', 'escalera'],
    ['Andamio', 'andamio'],
    ['Diablito', 'diablito', 'diablo de carga'],
    ['Carretilla', 'carretilla'],
    ['Patín hidráulico', 'patin hidraulico', 'patin de carga'],
    ['Gato hidráulico', 'gato hidraulico', 'gato de botella', 'gato de patin'],
    ['Polipasto', 'polipasto', 'garrucha'],
    ['Compresor', 'compresor'],
    ['Planta de luz', 'planta de luz', 'generador'],
    ['Soldadora', 'soldadora', 'planta de soldar'],
    ['Hidrolavadora', 'hidrolavadora'],
    ['Aspiradora industrial', 'aspiradora'],
    ['Sopladora', 'sopladora'],
    ['Bomba de agua', 'bomba de agua', 'bomba sumergible', 'motobomba'],
    ['Extensión eléctrica', 'extension electrica', 'extension de uso rudo', 'carrete de extension'],
    ['Lámpara de trabajo', 'reflector portatil', 'lampara de trabajo', 'lampara de mano'],
    ['Revolvedora', 'revolvedora'],
    ['Vibrador de concreto', 'vibrador'],
    ['Desbrozadora', 'desbrozadora', 'desmalezadora'],
    ['Podadora', 'podadora', 'cortasetos', 'cortacesped'],
    ['Termómetro infrarrojo', 'termometro'],
    ['Manómetro', 'manometro', 'manifold'],
    ['Bomba de vacío', 'bomba de vacio'],
    ['Detector', 'detector'],
    ['Arnés y protección en altura', 'arnes', 'linea de vida'],
    ['Extintor', 'extintor'],
  ],
  'fam-refaccion': [
    ['Foco / lámpara', 'foco', 'lampara', 'tubo led', 'panel led', 'luminaria'],
    ['Balastro', 'balastro', 'balastra'],
    ['Contacto / apagador', 'apagador', 'contacto', 'interruptor'],
    ['Pastilla termomagnética', 'termomagnetico', 'pastilla', 'breaker', 'fusible'],
    ['Chapa / cerradura', 'chapa', 'cerradura', 'candado'],
    ['Bisagra y herraje', 'bisagra', 'herraje', 'jaladera', 'corredera'],
    ['Rueda / rodaja', 'rodaja', 'rueda'],
    ['Llave de agua / mezcladora', 'mezcladora', 'llave de agua', 'llave mezcladora', 'llave de paso', 'llave nariz', 'monomando', 'regadera'],
    ['Herrajes de baño (WC)', 'flotador', 'sapo', 'fluxometro', 'herraje de wc'],
    ['Válvula', 'valvula'],
    ['Banda', 'banda'],
    ['Balero', 'balero', 'rodamiento'],
    ['Capacitor', 'capacitor'],
    ['Motor', 'motor'],
    ['Filtro', 'filtro'],
    ['Control remoto', 'control remoto'],
    ['Cortina / accesorio de cortina', 'cortina'],
    ['Batería / cargador', 'bateria', 'cargador de bateria'],
    ['Refacción', 'refaccion', 'repuesto', 'carbones'],
  ],
  'fam-material': [
    ['Cable eléctrico', 'cable thw', 'cable thhw', 'cable calibre', 'cable uso rudo', 'cable electrico', 'alambre'],
    ['Cable de red', 'cable utp', 'cable de red', 'cable cat'],
    ['Cable', 'cable'],
    ['Tubería PVC / CPVC', 'tubo pvc', 'tubo cpvc', 'tuberia pvc'],
    ['Tubería de cobre', 'tubo de cobre', 'tuberia de cobre'],
    ['Tubería conduit', 'conduit', 'poliducto'],
    ['Conexiones', 'conexion', 'codo', 'cople', 'niple', 'tee'],
    ['Canaleta', 'canaleta'],
    ['Pintura', 'pintura', 'esmalte', 'sellador vinilico', 'primer'],
    ['Impermeabilizante', 'impermeabilizante'],
    ['Cemento y mortero', 'cemento', 'mortero', 'pegazulejo', 'adhesivo para loseta', 'boquilla'],
    ['Yeso y pasta', 'yeso', 'redimix', 'pasta'],
    ['Tablaroca y perfiles', 'tablaroca', 'durock', 'poste metalico', 'canal metalico'],
    ['Madera y triplay', 'triplay', 'madera', 'mdf', 'polin'],
    ['Lámina', 'lamina'],
    ['Perfil y ángulo metálico', 'angulo', 'solera', 'ptr', 'perfil', 'varilla'],
    ['Vidrio y espejo', 'vidrio', 'espejo', 'acrilico'],
    ['Loseta y azulejo', 'loseta', 'azulejo'],
  ],
  'fam-consumible': [
    ['Tornillos, taquetes y pijas', 'tornillo', 'taquete', 'pija', 'tuerca', 'rondana', 'ancla'],
    ['Clavos', 'clavo'],
    ['Grapas', 'grapa'],
    ['Brocas y puntas', 'broca', 'punta para atornillador', 'punta de desarmador'],
    ['Discos de corte y desbaste', 'disco de corte', 'disco de desbaste', 'disco'],
    ['Seguetas (hojas)', 'segueta', 'cegueta', 'hoja para caladora', 'hoja de sierra'],
    ['Lijas', 'lija'],
    ['Cintas', 'cinta de aislar', 'cinta aislante', 'cinta masking', 'cinta teflon', 'teflon', 'cinta de ducto', 'cinta'],
    ['Silicón y selladores', 'silicon', 'sellador', 'sikaflex'],
    ['Pegamentos', 'pegamento', 'resistol', 'adhesivo'],
    ['Soldadura', 'soldadura', 'electrodo', 'pasta para soldar'],
    ['Cinchos', 'cincho'],
    ['Equipo de protección', 'guante', 'lentes de seguridad', 'goggle', 'cubreboca', 'mascarilla', 'casco', 'faja', 'tapones auditivos'],
    ['Lubricantes', 'aflojatodo', 'wd-40', 'wd40', 'grasa', 'aceite', 'lubricante'],
    ['Solventes', 'thinner', 'tiner', 'solvente', 'aguarras'],
    ['Limpieza', 'cloro', 'desengrasante', 'detergente', 'limpiador', 'jabon', 'escoba', 'trapeador'],
  ],
}

const sinAcentos = (t) =>
  String(t ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()

const escapar = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// Cada palabra de la clave admite plural («pinza» reconoce «pinzas»; «disco de corte», «discos de corte»).
const patron = (clave) => new RegExp(`(^|[^a-z0-9])${clave.split(' ').map((p) => `${escapar(p)}(?:es|s)?`).join(' ')}(?![a-z0-9])`)

const REGLAS = Object.entries(CATALOGO).flatMap(([familiaId, tipos]) =>
  tipos.flatMap(([tipo, ...claves]) => claves.map((clave) => ({ familiaId, tipo, largo: clave.length, re: patron(clave) }))),
)

/** Tipos sugeridos de una familia: los del catálogo más los que ya se hayan escrito a mano, sin repetir y en orden alfabético. */
export function tiposDeFamilia(familiaId, usados = []) {
  const vistos = new Map()
  for (const t of [...(CATALOGO[familiaId] ?? []).map((x) => x[0]), ...usados]) {
    const limpio = String(t ?? '').trim()
    if (limpio && !vistos.has(sinAcentos(limpio))) vistos.set(sinAcentos(limpio), limpio)
  }
  return [...vistos.values()].sort((a, b) => a.localeCompare(b, 'es'))
}

/**
 * Tipo y familia que corresponden al nombre de un producto, o null si no se reconoce. Gana la palabra que aparece primero
 * («Broca para taladro» es broca, no taladro) y, a igual posición, la más específica («sierra circular» sobre «sierra»).
 */
export function reconocerTipo(nombre) {
  const texto = sinAcentos(nombre)
  if (!texto) return null
  let mejor = null
  for (const r of REGLAS) {
    const m = r.re.exec(texto)
    if (!m) continue
    const pos = m.index + m[1].length
    if (!mejor || pos < mejor.pos || (pos === mejor.pos && r.largo > mejor.largo)) mejor = { pos, largo: r.largo, tipo: r.tipo, familiaId: r.familiaId }
  }
  return mejor ? { tipo: mejor.tipo, familiaId: mejor.familiaId } : null
}

export const sugerirTipo = (nombre) => reconocerTipo(nombre)?.tipo ?? ''

/** El tipo que se muestra de un artículo: el capturado y, si no tiene, el que se deduce de su nombre o modelo (así lo ya registrado sale clasificado). */
export const tipoDe = (item) => item?.tipoArticulo || sugerirTipo(item?.nombre ?? item?.modelo)

/** Deja el tipo como se muestra: si coincide con uno conocido usa su escritura; si no, el texto limpio con mayúscula inicial (máx. 80). */
export function normalizarTipo(texto) {
  const limpio = String(texto ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80)
  if (!limpio) return ''
  const k = sinAcentos(limpio)
  for (const tipos of Object.values(CATALOGO)) {
    const hallado = tipos.find(([t]) => sinAcentos(t) === k)
    if (hallado) return hallado[0]
  }
  return limpio.charAt(0).toUpperCase() + limpio.slice(1)
}

/** Cuenta por tipo para los filtros: [{ tipo, n }] ordenado; los artículos sin tipo van al final con tipo ''. */
export function contarPorTipo(items) {
  const cuenta = new Map()
  for (const it of items) {
    const t = tipoDe(it)
    cuenta.set(t, (cuenta.get(t) ?? 0) + 1)
  }
  return [...cuenta.entries()].map(([tipo, n]) => ({ tipo, n })).sort((a, b) => (a.tipo === '' ? 1 : b.tipo === '' ? -1 : a.tipo.localeCompare(b.tipo, 'es')))
}
