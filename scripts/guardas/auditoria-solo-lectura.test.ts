import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// scripts/auditoria-datos-desactualizados.sql la pega la persona en el SQL Editor de producción: tiene que ser sólo lectura.
// Se mira el texto sin comentarios (la cabecera habla de «insert» y «update» para decir que no los usa).
const RAIZ = resolve(import.meta.dirname, '../..')
const sql = readFileSync(
  join(RAIZ, 'scripts/auditoria-datos-desactualizados.sql'),
  'utf8',
)
const sinComentarios = sql
  .split('\n')
  .map((l) => l.replace(/--.*$/, ''))
  .join('\n')
  .toLowerCase()

const ESCRITURA =
  /\b(insert|update|delete|merge|truncate|create|alter|drop|grant|revoke|comment|copy|vacuum|reindex|cluster|refresh|call|do|set|lock|notify|listen|nextval|setval)\b/g

describe('auditoría de datos desactualizados: sólo lectura', () => {
  it('no contiene escritura ni DDL fuera de los comentarios', () => {
    expect(sinComentarios.match(ESCRITURA) ?? []).toEqual([])
  })

  it('cada bloque abre una transacción de sólo lectura y es una sola sentencia', () => {
    const partes = sinComentarios.split('begin read only;')
    // Nada antes del primer `begin read only`.
    expect(partes[0]?.trim()).toBe('')
    const bloques = partes.slice(1)
    expect(bloques.length).toBeGreaterThanOrEqual(10)
    for (const bloque of bloques) {
      const sentencias = bloque.split(';').filter((s) => s.trim() !== '')
      expect(sentencias).toHaveLength(1)
      expect(sentencias[0]?.trim()).toMatch(/^with\b/)
    }
  })
})
