// `e2e/fixtures/db.ts` no crece: lo tocan casi todos los specs y dos tareas que le suman fixtures chocan al integrarse. El tope lo leen
// la guarda (`scripts/guardas/db-fixtures-congelado.test.ts`) y el selector (`scripts/e2e-dirigidos.mjs`). Sólo puede bajar: al quitar
// una fixture, baja el tope en el mismo commit.
export const TOPE_DB_FIXTURES = 398

export const funcionesExportadas = (texto) =>
  texto.split('\n').filter((l) => /^export (async )?function\b/.test(l)).length
