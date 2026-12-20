import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

import { jobsDe } from './workflows'

// Lo que los contratos entre repos (.claude/rules/contratos.md) necesitan del CI: `cambios` dice si se toca el contrato; el job
// `contrato` levanta la pila sólo si el repo provee algo, prueba las versiones, exige la foto del esquema sin diff y la carga en una
// base limpia; y el Nivel 1 compara las versiones publicadas contra el main recién bajado (en la cola, contra HEAD^1). Viene del kit,
// adaptado: ip no consume contratos (no hay `contrato-uso`), no es una plantilla y no resetea en el CI (la pila nueva ya tiene las
// migraciones). Cada regla tiene su mutación abajo.
const ci = readFileSync('.github/workflows/ci.yml', 'utf8')

const SI_PROVEE = "if: steps.rol.outputs.provee == 'true'"
const SI_CONTRATO = "if: needs.cambios.outputs.contrato == 'true'"
const ROL =
  'node_modules/.bin/jiti scripts/contratos/contrato.ts rol >> "$GITHUB_OUTPUT"'
const GUARDA =
  'CONTRATOS_BASE=$base pnpm exec vitest run scripts/guardas/contratos-publicados.test.ts'
const BASE_DEL_PR = 'base=FETCH_HEAD'
const BASE_DE_LA_COLA =
  'if [ "$EVENTO" = merge_group ]; then\n            base=HEAD^1\n'
const EN_PR_Y_COLA =
  "if: github.event_name == 'pull_request' || github.event_name == 'merge_group'\n"
const FETCH = 'git fetch --no-tags --depth=1 origin "$BASE_REF"'
const FOTO_SIN_DIFF =
  'pnpm contrato:foto\n          git diff --exit-code -- contratos/'
const PASOS = [
  './.github/acciones/pila',
  'pnpm contrato:probar',
  FOTO_SIN_DIFF,
  'pnpm contrato:foto:probar',
]

// Los pasos de un job, en orden: el texto de cada `- …` de su `steps:`.
const pasosDe = (bloque: string): string[] =>
  (bloque.split(/^ {4}steps:\s*$/m)[1] ?? '').split(/^ {6}- /m).slice(1)

function problemasDelProveedor(bloque: string): string[] {
  const p: string[] = []
  if (!bloque.includes(`    ${SI_CONTRATO}\n`)) {
    p.push('contrato: no corre por la salida contrato')
  }
  const pasos = pasosDe(bloque)
  const rol = pasos.findIndex((x) => x.includes('id: rol') && x.includes(ROL))
  if (rol < 0) {
    p.push('contrato: no decide con el paso rol')
  }
  let anterior = rol
  for (const paso of PASOS) {
    const i = pasos.findIndex((x) => x.includes(`${paso}\n`))
    if (i < 0) {
      p.push(`contrato: no corre ${paso}`)
    } else if (!pasos[i]?.includes(SI_PROVEE)) {
      p.push(`contrato: corre ${paso} aunque el repo no provea`)
    } else if (i < anterior) {
      p.push(`contrato: ${paso} va fuera de orden`)
    }
    anterior = Math.max(anterior, i)
  }
  return p
}

function problemasDelNivel1(bloque: string): string[] {
  const paso = pasosDe(bloque).find((x) => x.includes(GUARDA)) ?? ''
  const fetch = paso.indexOf(FETCH)
  const base = paso.indexOf(BASE_DEL_PR, fetch)
  return fetch < 0 ||
    base < 0 ||
    paso.indexOf(GUARDA) < base ||
    !paso.includes(BASE_DE_LA_COLA) ||
    !paso.includes(EN_PR_Y_COLA)
    ? [
        'nivel-1: no compara las versiones publicadas contra el main recién bajado (HEAD^1 en la cola)',
      ]
    : []
}

function problemasDeLosContratos(texto: string): string[] {
  const job = (nombre: string) =>
    jobsDe(texto).find((j) => j.nombre === nombre)?.bloque ?? ''
  return [
    ...(job('cambios').includes(
      'contrato: ${{ steps.filtro.outputs.contrato }}\n',
    )
      ? []
      : ['cambios: no expone la salida contrato']),
    ...problemasDelNivel1(job('nivel-1')),
    ...problemasDelProveedor(job('contrato')),
  ]
}

// Cambia `antes` por `despues` exactamente una vez: la mutación tiene que tocar el archivo real.
function mutar(antes: string, despues: string): string {
  expect(
    ci.split(antes),
    `la mutación no encontró una sola vez: ${antes}`,
  ).toHaveLength(2)
  return ci.replace(antes, () => despues)
}

describe('ci.yml › los contratos entre repos', () => {
  it('cumple', () => {
    expect(problemasDeLosContratos(ci)).toEqual([])
  })
})

describe('ci.yml › los contratos: las mutaciones caen', () => {
  const sinSi = (paso: string) =>
    [`      - ${SI_PROVEE}\n        ${paso}\n`, `      - ${paso}\n`] as const
  const rol = `      - id: rol\n        run: ${ROL}\n`
  const pila = `      - ${SI_PROVEE}\n        uses: ./.github/acciones/pila\n        with:\n          sin: studio,imgproxy,edge-runtime,logflare,vector\n`
  const probar = `      - ${SI_PROVEE}\n        run: pnpm contrato:probar\n`
  const casos: [string, string, string, RegExp][] = [
    [
      'cambios sin la salida contrato',
      '      contrato: ${{ steps.filtro.outputs.contrato }}\n',
      '',
      /no expone la salida contrato/,
    ],
    [
      'contrato sin mirar la salida de cambios',
      `    ${SI_CONTRATO}\n`,
      '',
      /no corre por la salida contrato/,
    ],
    ['contrato sin el paso rol', rol, '', /no decide con el paso rol/],
    [
      'la pila aunque no provea',
      ...sinSi('uses: ./.github/acciones/pila'),
      /corre \.\/\.github\/acciones\/pila aunque/,
    ],
    [
      'contrato:probar aunque no provea',
      ...sinSi('run: pnpm contrato:probar'),
      /corre pnpm contrato:probar aunque/,
    ],
    ['sin contrato:probar', probar, '', /no corre pnpm contrato:probar/],
    [
      'contrato:probar antes de levantar la pila',
      rol + pila + probar,
      rol + probar + pila,
      /contrato:probar va fuera de orden/,
    ],
    [
      'la foto generada sin exigirla sin diff',
      `          ${FOTO_SIN_DIFF}\n`,
      '          pnpm contrato:foto\n',
      /no corre pnpm contrato:foto\n/,
    ],
    [
      'la foto sin cargarla en una base limpia',
      `      - ${SI_PROVEE}\n        run: pnpm contrato:foto:probar\n`,
      '',
      /no corre pnpm contrato:foto:probar/,
    ],
    [
      'el Nivel 1 sin la guarda de versiones publicadas',
      `          ${GUARDA}\n`,
      '',
      /nivel-1: no compara las versiones publicadas/,
    ],
    [
      'el Nivel 1 del PR contra otra base que el main recién bajado',
      `            ${BASE_DEL_PR}\n`,
      '            base=HEAD\n',
      /nivel-1: no compara las versiones publicadas/,
    ],
    [
      'el Nivel 1 de la cola contra su propio commit',
      '            base=HEAD^1\n',
      '            base=HEAD\n',
      /nivel-1: no compara las versiones publicadas/,
    ],
    [
      'el Nivel 1 sin la guarda en la cola',
      EN_PR_Y_COLA,
      "if: github.event_name == 'pull_request'\n",
      /nivel-1: no compara las versiones publicadas/,
    ],
  ]

  it.each(casos)('%s', (_, antes, despues, motivo) => {
    expect(problemasDeLosContratos(mutar(antes, despues)).join('\n')).toMatch(
      motivo,
    )
  })
})
