import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import { migrationFiles } from '../../test/sql-parity/catalog'
import { exigirBaseAlDia, faltaCarril, type Base } from './foto-base'

const RAIZ = join(import.meta.dirname, '../..')

describe('faltaCarril', () => {
  // Una principal: un repo con el guardián del carril y sin `.env.carril`.
  const creadas: string[] = []
  const principal = () => {
    const raiz = mkdtempSync(join(tmpdir(), 'foto-'))
    creadas.push(raiz)
    mkdirSync(join(raiz, 'scripts/lib'), { recursive: true })
    copyFileSync(
      join(RAIZ, 'scripts/lib/carril.sh'),
      join(raiz, 'scripts/lib/carril.sh'),
    )
    execFileSync('git', ['init', '-q', raiz])
    return raiz
  }

  beforeEach(() => {
    vi.stubEnv('GITHUB_ACTIONS', '')
  })
  afterEach(() => {
    vi.unstubAllEnvs()
  })
  afterAll(() => {
    for (const c of creadas) {
      rmSync(c, { recursive: true, force: true })
    }
  })

  it('en la principal no corre: su base es de la persona', () => {
    expect(faltaCarril(principal(), 'contrato:foto')).toMatch(
      /^contrato:foto corre sólo en un carril o en el CI\.\n.*no hay \.env\.carril/,
    )
  })

  it('en el CI la base es efímera', () => {
    vi.stubEnv('GITHUB_ACTIONS', 'true')
    expect(faltaCarril(principal(), 'contrato:foto')).toBeNull()
  })
})

describe('exigirBaseAlDia', () => {
  const base = (versiones: string[]): Base => ({
    psql: () => `${versiones.join('\n')}\n`,
    pgDump: () => '',
    consultar: () => Promise.resolve(null),
  })
  const enDisco = migrationFiles().map((f) => f.replace(/_.*$/, ''))

  it('pasa con las mismas migraciones que el disco', () => {
    expect(() => {
      exigirBaseAlDia(base(enDisco))
    }).not.toThrow()
  })

  it('nombra la que falta en la base y la que sobra', () => {
    expect(() => {
      exigirBaseAlDia(base([...enDisco.slice(0, -1), '20990101000000']))
    }).toThrow(
      new RegExp(
        `\\(${enDisco.at(-1) ?? ''}, 20990101000000\\): corre \`pnpm db:reset\``,
      ),
    )
  })
})
