import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

import {
  funcionesExportadas,
  TOPE_DB_FIXTURES,
} from '../lib/tope-db-fixtures.mjs'

// Las fixtures nuevas van en `e2e/fixtures/<tema>.ts`; el porqué y el tope, en `scripts/lib/tope-db-fixtures.mjs`.

describe('e2e/fixtures/db.ts no crece', () => {
  it(`tiene como mucho ${TOPE_DB_FIXTURES} funciones exportadas: las nuevas van en e2e/fixtures/<tema>.ts`, () => {
    const texto = readFileSync(
      join(resolve(import.meta.dirname, '../..'), 'e2e/fixtures/db.ts'),
      'utf8',
    )
    expect(
      funcionesExportadas(texto),
      'una fixture nueva va en e2e/fixtures/<tema>.ts, no en db.ts',
    ).toBeLessThanOrEqual(TOPE_DB_FIXTURES)
  })
})
