// Lo puro de las escenas de captura (scripts/flujo/tomar-capturas.mjs): qué escenas valen, cómo se llama cada imagen, con qué cuenta se
// entra y qué escenas quedaron sin tomar. Sin Playwright ni disco: lo usan el guion y el corredor, y se prueba en escenas.test.ts.
//
// Sin `import.meta`: Playwright carga como CommonJS lo que importa el corredor. Por eso los nombres y los anchos viven aquí y
// capturas.mjs los toma de este archivo.
export const NOMBRE =
  /^(antes|despues)-([a-z0-9]+(?:-[a-z0-9]+)*)-(1280|390)\.png$/
export const ANCHOS = ['1280', '390']

// El mismo trozo de nombre que acepta `NOMBRE` entre el momento y el ancho.
export const NOMBRE_DE_PANTALLA = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const CUENTA = /^[a-z0-9]+$|^[^\s@]+@[^\s@]+$/

/** @param {'antes' | 'despues'} momento @param {string} nombre @param {string} ancho */
export const archivoDe = (momento, nombre, ancho) =>
  `${momento}-${nombre}-${ancho}.png`

/**
 * El correo con que entra un rol: `owner`, `admin`, `asesor1`… son los del seed; un correo, el de una cuenta que creó `preparar`.
 * `anonimo` no entra (null).
 * @param {string} [rol]
 */
export function correoDe(rol = 'owner') {
  if (rol === 'anonimo') {
    return null
  }
  return rol.includes('@') ? rol : `${rol}@importadora.bo`
}

/**
 * Los errores de la lista de escenas que exporta el archivo (vacío si vale).
 * @param {unknown} escenas
 * @returns {string[]}
 */
export function revisarEscenas(escenas) {
  if (!Array.isArray(escenas) || escenas.length === 0) {
    return [
      'el archivo de escenas debe exportar por defecto una lista con al menos una escena',
    ]
  }
  const errores = []
  const vistos = new Set()
  escenas.forEach((e, i) => {
    const { nombre, ruta, rol, pasos } = e ?? {}
    const cual =
      typeof nombre === 'string' ? `«${nombre}»` : `la escena ${String(i + 1)}`
    if (typeof nombre !== 'string' || !NOMBRE_DE_PANTALLA.test(nombre)) {
      errores.push(
        `${cual}: el nombre va en minúsculas, números y guiones (es parte del nombre de la imagen)`,
      )
    } else if (vistos.has(nombre)) {
      errores.push(`${cual}: el nombre está repetido`)
    }
    vistos.add(nombre)
    if (
      typeof ruta !== 'function' &&
      !(typeof ruta === 'string' && ruta.startsWith('/'))
    ) {
      errores.push(
        `${cual}: la ruta empieza con «/», o es una función que la devuelve`,
      )
    }
    if (rol !== undefined && !(typeof rol === 'string' && CUENTA.test(rol))) {
      errores.push(
        `${cual}: el rol es owner, admin, asesor1…, anonimo o un correo`,
      )
    }
    if (pasos !== undefined && typeof pasos !== 'function') {
      errores.push(`${cual}: los pasos son una función`)
    }
  })
  return errores
}

/**
 * Las escenas que no quedaron tomadas. El corredor escribe las imágenes de una escena sólo si salieron todas, así que alcanza con mirar
 * su «después» en los dos anchos.
 * @param {string[]} nombres @param {string[]} archivos
 */
export function escenasSinTomar(nombres, archivos) {
  const hay = new Set(archivos)
  return nombres.filter((n) =>
    ANCHOS.some((a) => !hay.has(archivoDe('despues', n, a))),
  )
}
