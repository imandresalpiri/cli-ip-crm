import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// `e2e/fixtures/db.ts` es un archivo de ~9.000 líneas: dos tareas que le suman fixtures al final chocan al integrarse. Las fixtures
// nuevas van en `e2e/fixtures/<tema>.ts`; esta cuenta sólo puede bajar (al quitar una, baja el tope en el mismo commit).
const TOPE = 398

describe('e2e/fixtures/db.ts no crece', () => {
  it(`tiene como mucho ${TOPE} funciones exportadas: las nuevas van en e2e/fixtures/<tema>.ts`, () => {
    const texto = readFileSync(
      join(resolve(import.meta.dirname, '../..'), 'e2e/fixtures/db.ts'),
      'utf8',
    )
    const cuantas = texto
      .split('\n')
      .filter((l) => /^export (async )?function\b/.test(l)).length
    expect(
      cuantas,
      'una fixture nueva va en e2e/fixtures/<tema>.ts, no en db.ts',
    ).toBeLessThanOrEqual(TOPE)
  })
})
