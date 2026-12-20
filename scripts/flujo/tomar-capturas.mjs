// El antes y el después de las pantallas que cambió una rama, con un comando:
//
//   node scripts/flujo/tomar-capturas.mjs <escenas.ts>
//
// El archivo lista las pantallas (nombre, ruta, rol y pasos; el formato, en capturas-corredor.ts) y deja en `$TMPDIR/capturas/` los
// `<antes|despues>-<pantalla>-<1280|390>.png` que sube capturas.mjs. «Después» es este árbol; «antes», origin/main, construido en un
// árbol temporal dentro de `$TMPDIR` que se crea y se quita (este worktree no cambia de rama). Las dos apps usan la base del carril,
// sembrada como la siembran los e2e: fuera de un carril se niega (64). El repo es público.
//
// Sale con 0 si quedaron todas; con 1 si cayó una escena, una build o la preparación (dice cuál). Mientras el juego esté a medias queda
// `$TMPDIR/capturas/.incompleto` y capturas.mjs no lo sube; si sólo faltó el «antes» porque main no se pudo construir, queda el
// «después» con `.sin-antes`.
import { spawn, spawnSync } from 'node:child_process'
import {
  closeSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { escenasSinTomar, NOMBRE } from './escenas.mjs'

const RAIZ = resolve(fileURLToPath(import.meta.url), '../../..')
const SEMBRADO = join(RAIZ, 'e2e', '.capturas')
const PREFIJO_ARBOL = 'capturas-main-'
const DENTRO = 'TOMAR_CAPTURAS_DENTRO'

// ip: ESLint sólo permite console.warn y console.error; la salida de un guion va por stdout con esto.
/** @param {unknown} t */
const decir = (t) => void process.stdout.write(`${String(t)}\n`)

class Cortado extends Error {}
class Fallo extends Error {}

/** El proceso que está corriendo, para pasarle el corte. */
let actual = null
let cortado = false

/** Señala a un grupo entero; false si ya no queda nadie. */
function senalar(pid, senal) {
  try {
    process.kill(-pid, senal)
    return true
  } catch {
    return false
  }
}

function alCorte(manejar) {
  for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
    process.on(s, manejar)
  }
}

/** Corre un comando en su propio grupo de procesos; con `registro`, su salida va a ese archivo. Devuelve el código de salida. */
function correr(comando, args, { cwd = RAIZ, env = {}, registro } = {}) {
  if (cortado) {
    throw new Cortado()
  }
  const fd = registro ? openSync(registro, 'a') : null
  return new Promise((listo, falla) => {
    const hijo = spawn(comando, args, {
      cwd,
      env: { ...process.env, ...env },
      stdio: ['ignore', fd ?? 'inherit', fd ?? 'inherit'],
      detached: true,
    })
    actual = hijo
    const fin = (codigo) => {
      actual = null
      if (fd !== null) {
        closeSync(fd)
      }
      if (cortado) {
        falla(new Cortado())
      } else {
        listo(codigo)
      }
    }
    hijo.on('error', () => fin(127))
    hijo.on('close', (codigo) => fin(codigo ?? 1))
  })
}

/** Un paso que tiene que salir bien: si no, muestra el final de su registro. */
async function paso(que, comando, args, opciones) {
  decir(`· ${que}…`)
  const codigo = await correr(comando, args, opciones)
  if (codigo !== 0) {
    const cola = opciones?.registro
      ? readFileSync(opciones.registro, 'utf8').trimEnd().split('\n').slice(-30)
      : []
    throw new Fallo(
      [`falló: ${que} (código ${String(codigo)})`, ...cola].join('\n'),
    )
  }
}

const construir = (arbol, que, registro, env = {}) =>
  paso(que, join(arbol, 'node_modules', '.bin', 'next'), ['build'], {
    cwd: arbol,
    env: { ...env, NEXT_DIST_DIR: '.next-e2e' },
    registro,
  })

// El árbol temporal no es un repositorio y next.config.ts pide el commit a git: se le da el de origin/main por la variable que mira antes.
const commitDeMain = () => ({
  VERCEL_GIT_COMMIT_SHA: spawnSync('git', ['rev-parse', 'origin/main'], {
    cwd: RAIZ,
    encoding: 'utf8',
  }).stdout.trim(),
})

/** origin/main en una carpeta nueva de `$TMPDIR`, con sus dependencias, el `.env` de prueba del carril y su build. */
async function prepararAntes(arbol) {
  const registro = join(tmpdir(), 'capturas-antes.log')
  rmSync(registro, { force: true })
  if ((await correr('git', ['fetch', '--quiet', 'origin', 'main'])) !== 0) {
    decir('· no pude traer origin/main: uso el que ya está en esta copia')
  }
  const tar = `${arbol}.tar`
  try {
    await paso(
      'copiar origin/main a un árbol temporal',
      'git',
      ['archive', '--format=tar', '-o', tar, 'origin/main'],
      { registro },
    )
    await paso('descomprimirlo', 'tar', ['-xf', tar, '-C', arbol], { registro })
  } finally {
    rmSync(tar, { force: true })
  }
  // Sin scripts de instalación: el de lefthook escribiría ganchos de git, y next no necesita ninguno.
  await paso(
    'instalar las dependencias de main (su lockfile, sin cambiarlo)',
    'pnpm',
    ['install', '--frozen-lockfile', '--prefer-offline', '--ignore-scripts'],
    { cwd: arbol, registro },
  )
  // El mismo `.env` de prueba que escribe preparar.sh: del stack del carril, por lista blanca. No se lee ningún `.env`.
  await paso(
    'escribir su .env de prueba',
    'bash',
    [
      '-c',
      'set -o pipefail; node_modules/.bin/supabase status -o env | node scripts/lib/env-de-prueba.mjs --estado - --salida "$1/.env"',
      'env',
      arbol,
    ],
    { registro },
  )
  await construir(arbol, 'compilar origin/main', registro, commitDeMain())
}

function limpiarSalida(salida) {
  mkdirSync(salida, { recursive: true })
  for (const f of readdirSync(salida)) {
    if (NOMBRE.test(f) || f === '.incompleto' || f === '.sin-antes') {
      rmSync(join(salida, f))
    }
  }
}

async function tomar(escenas) {
  const puertoDespues = process.env['E2E_PORT']
  const puertoAntes = process.env['PUERTO_APP']
  if (!puertoDespues || !puertoAntes) {
    throw new Fallo('el .env.carril no trae E2E_PORT y PUERTO_APP')
  }
  const salida = join(tmpdir(), 'capturas')
  const incompleto = join(salida, '.incompleto')
  limpiarSalida(salida)
  writeFileSync(incompleto, 'la corrida no terminó\n')

  // Lo que dejó una corrida que se cortó de golpe.
  for (const d of readdirSync(tmpdir())) {
    if (d.startsWith(PREFIJO_ARBOL)) {
      rmSync(join(tmpdir(), d), { recursive: true, force: true })
    }
  }
  const arbol = mkdtempSync(join(tmpdir(), PREFIJO_ARBOL))
  const lista = join(tmpdir(), 'capturas-escenas.json')
  try {
    rmSync(lista, { force: true })
    rmSync(SEMBRADO, { recursive: true, force: true })
    mkdirSync(SEMBRADO)
    copyFileSync(escenas, join(SEMBRADO, 'escenas.ts'))
    writeFileSync(
      join(SEMBRADO, 'tomar.capturas.ts'),
      "import * as modulo from './escenas'\nimport { correr } from '../../scripts/flujo/capturas-corredor'\n\ncorrer(modulo)\n",
    )

    const registro = join(tmpdir(), 'capturas-despues.log')
    rmSync(registro, { force: true })
    await construir(RAIZ, 'compilar esta rama', registro)

    let conAntes = true
    try {
      await prepararAntes(arbol)
    } catch (e) {
      if (!(e instanceof Fallo)) {
        throw e
      }
      conAntes = false
      console.error(`✗ sin «antes»: ${e.message}`)
    }

    // Los e2e y las capturas dejan filas y sesiones: verificar.sh resetea la base antes de `pnpm test` si ve esta marca.
    const marca = spawnSync('git', ['rev-parse', '--git-path', 'base-usada'], {
      cwd: RAIZ,
      encoding: 'utf8',
    }).stdout.trim()
    writeFileSync(resolve(RAIZ, marca), '')

    decir('· tomar las escenas…')
    const codigo = await correr(
      join(RAIZ, 'node_modules', '.bin', 'playwright'),
      ['test', '--config', 'scripts/flujo/capturas.config.ts'],
      {
        env: {
          E2E_PROD: '1',
          CAPTURAS_SALIDA: salida,
          CAPTURAS_LISTA: lista,
          CAPTURAS_URL_DESPUES: `http://localhost:${puertoDespues}`,
          CAPTURAS_URL_ANTES: conAntes ? `http://localhost:${puertoAntes}` : '',
          CAPTURAS_ARBOL_ANTES: conAntes ? arbol : '',
          CAPTURAS_COMMIT_ANTES: conAntes
            ? commitDeMain().VERCEL_GIT_COMMIT_SHA
            : '',
        },
      },
    )

    if (!existsSync(lista)) {
      throw new Fallo(
        'no se llegó a cargar el archivo de escenas (arriba, por qué): no hay capturas',
      )
    }
    const sinTomar = escenasSinTomar(
      JSON.parse(readFileSync(lista, 'utf8')),
      readdirSync(salida),
    )
    if (sinTomar.length > 0) {
      writeFileSync(incompleto, `faltan las escenas: ${sinTomar.join(', ')}\n`)
      throw new Fallo(
        `no se tomaron: ${sinTomar.join(', ')} (arriba, por qué). Si una pantalla no existe en main, márcala «nueva: true».\n` +
          `  El juego quedó a medias en ${salida}: capturas.mjs no lo sube.`,
      )
    }
    rmSync(incompleto)
    if (!conAntes) {
      writeFileSync(
        join(salida, '.sin-antes'),
        'no se pudo construir origin/main\n',
      )
      throw new Fallo(
        `quedó sólo el «después» en ${salida} (la tabla dirá «sin antes»): origin/main no se pudo construir (arriba).`,
      )
    }
    if (codigo !== 0) {
      throw new Fallo(
        `las imágenes están en ${salida}, pero la corrida terminó con error (arriba): ¿«limpiar»?`,
      )
    }
    decir(`✓ capturas en ${salida}. Míralas y súbelas:`)
    decir('  node scripts/flujo/capturas.mjs <T<n>> "$TMPDIR/capturas"')
  } finally {
    rmSync(arbol, { recursive: true, force: true })
    rmSync(SEMBRADO, { recursive: true, force: true })
    rmSync(lista, { force: true })
  }
}

/** La parte que corre ya en el carril y con el candado. */
async function dentro(escenas) {
  alCorte(() => {
    cortado = true
    if (actual?.pid) {
      // SIGINT: Playwright baja sus servidores; si no alcanza, SIGKILL.
      const { pid } = actual
      senalar(pid, 'SIGINT')
      setTimeout(() => senalar(pid, 'SIGKILL'), 10_000).unref()
    }
  })
  try {
    await tomar(escenas)
  } catch (e) {
    if (e instanceof Cortado) {
      console.error('✗ cortado: se quitó el árbol temporal.')
      process.exit(130)
    }
    console.error(`✗ ${e instanceof Error ? e.message : String(e)}`)
    process.exit(1)
  }
}

/** Exige el carril y toma el candado de su base (el mismo del e2e) antes de hacer nada. */
function afuera(escenas) {
  const hijo = spawn(
    'bash',
    [
      'scripts/worktree/solo-carril.sh',
      'tomar-capturas',
      '--',
      'bash',
      'scripts/candado.sh',
      'tomar-capturas',
      '--',
      process.execPath,
      fileURLToPath(import.meta.url),
      escenas,
    ],
    {
      cwd: RAIZ,
      env: { ...process.env, [DENTRO]: '1' },
      stdio: 'inherit',
      detached: true,
    },
  )
  let codigoDeCorte = 0
  alCorte(() => {
    codigoDeCorte = 130
    senalar(hijo.pid, 'SIGINT')
  })
  hijo.on('close', (codigo) => {
    // Con un corte, bash puede morir antes que la limpieza: se espera a que no quede nadie del grupo.
    const esperar = () => {
      if (codigoDeCorte && senalar(hijo.pid, 0)) {
        setTimeout(esperar, 200)
        return
      }
      process.exit(codigoDeCorte || (codigo ?? 1))
    }
    esperar()
  })
}

const [archivo, ...sobran] = process.argv.slice(2)
if (!archivo || sobran.length > 0 || !existsSync(archivo)) {
  console.error('uso: node scripts/flujo/tomar-capturas.mjs <escenas.ts>')
  process.exit(64)
}
if (process.env[DENTRO]) {
  await dentro(resolve(archivo))
} else {
  afuera(resolve(archivo))
}
