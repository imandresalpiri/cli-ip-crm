// Qué archivos cuentan como interfaz y si el cuerpo de un PR trae sus capturas: lo que `publicar.sh` exige antes de publicar una rama
// que toca una pantalla. Puro salvo la línea de órdenes; se prueba en interfaz.test.ts.
//
//   git diff -z --name-only origin/main...HEAD | node scripts/flujo/interfaz.mjs archivos   → los de interfaz, uno por línea
//   node scripts/flujo/interfaz.mjs cuerpo   (el cuerpo del PR por la entrada)              → 0 si cumple; 1 si no
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

/** Un `.tsx` o `.css` de `src/` que no es una prueba. */
export const esDeInterfaz = (archivo) =>
  /^src\/.+\.(tsx|css)$/.test(archivo) &&
  !/\.(test|spec)\.tsx$/.test(archivo) &&
  !/\/__tests__\//.test(archivo)

// Una imagen de las que sube capturas.mjs: de la rama `capturas/<ID>` del repo, enlazada por el sha de su commit.
const IMAGEN =
  /(?:<img[^>]*\ssrc=["']|!\[[^\]]*\]\()https:\/\/raw\.githubusercontent\.com\/[^\s"')]+\/(?:antes|despues)-[a-z0-9-]+-(?:1280|390)\.png/

/** Las líneas de la sección «Capturas» (hasta el siguiente título de su nivel o más alto). */
function seccionCapturas(lineas) {
  const seccion = []
  let nivel = 0
  for (const linea of lineas) {
    const titulo = /^(#{1,6})\s+(.*)$/.exec(linea)
    if (titulo && nivel > 0 && titulo[1].length <= nivel) {
      nivel = 0
    }
    if (titulo && /^Capturas\b/.test(titulo[2])) {
      nivel = titulo[1].length
    } else if (nivel > 0) {
      seccion.push(linea)
    }
  }
  return seccion
}

/**
 * El cuerpo cumple con una imagen en «Capturas» o con una línea `Sin capturas: <motivo>`. Lo comentado (`<!-- -->`) no cuenta.
 * @param {string} cuerpo
 */
export function cuerpoCumple(cuerpo) {
  const lineas = cuerpo.replace(/<!--[\s\S]*?-->/g, '').split(/\r?\n/)
  if (lineas.some((l) => /^\s*Sin capturas:\s*(?!<motivo>)\S/.test(l))) {
    return true
  }
  return IMAGEN.test(seccionCapturas(lineas).join('\n'))
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [modo] = process.argv.slice(2)
  if (modo === 'archivos') {
    for (const a of readFileSync(0, 'utf8').split('\0').filter(esDeInterfaz)) {
      process.stdout.write(`${a}\n`)
    }
  } else if (modo === 'cuerpo') {
    process.exit(cuerpoCumple(readFileSync(0, 'utf8')) ? 0 : 1)
  } else {
    console.error('uso: node scripts/flujo/interfaz.mjs archivos|cuerpo')
    process.exit(64)
  }
}
