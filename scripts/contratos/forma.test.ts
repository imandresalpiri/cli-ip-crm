import { describe, expect, expectTypeOf, it } from 'vitest'
import * as z from './forma'

// `forma.ts` hace lo que `esquemas.ts` e `introspeccion.ts` esperan de zod: acepta lo que calza, y de lo que no, dice dónde y por qué.
const problemas = (forma: z.ZodType<unknown>, v: unknown) => {
  const r = forma.safeParse(v)
  return r.success
    ? []
    : r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`)
}

describe('forma › las piezas', () => {
  it('textos, números y booleanos', () => {
    expect(z.string().parse('a')).toBe('a')
    expect(problemas(z.string(), 1)).toEqual([': va un texto (es number)'])
    expect(problemas(z.string().min(1), '')).toEqual([
      ': lleva al menos 1 caracteres',
    ])
    const letras = z.string().regex(/^[a-z]+$/, { error: 'va en minúsculas' })
    expect(problemas(letras, 'A')).toEqual([': va en minúsculas'])
    expect(letras.parse('a')).toBe('a')
    expect(problemas(z.boolean(), 'true')).toEqual([
      ': va true o false (es string)',
    ])
    expect(problemas(z.number(), Number.NaN)).toHaveLength(1)
    expect(z.number().parse(1.5)).toBe(1.5)
    expect(problemas(z.int(), 1.5)).toHaveLength(1)
    expect(problemas(z.int().positive(), 0)).toEqual([
      ': va un número mayor que 0',
    ])
  })

  it('literal y enum', () => {
    expect(problemas(z.literal('base'), 'http')).toEqual([': va «base»'])
    const rol = z.enum(['anon', 'service_role'])
    expect(rol.parse('anon')).toBe('anon')
    expect(problemas(rol, 'postgres')).toEqual([
      ': va uno de: anon, service_role',
    ])
  })

  it('null sólo si se dijo; una lista con el índice del que no calza', () => {
    expect(z.string().nullable().parse(null)).toBeNull()
    expect(problemas(z.string(), null)).toEqual([': va un texto (es null)'])
    expect(problemas(z.array(z.string()), ['a', 1, 'b', 2])).toEqual([
      '1: va un texto (es number)',
      '3: va un texto (es number)',
    ])
    expect(problemas(z.array(z.string()), {})).toEqual([
      ': va una lista (es object)',
    ])
    expect(
      problemas(z.array(z.string()).min(1, { error: 'lista uno' }), []),
    ).toEqual([': lista uno'])
  })

  it('un mapa revisa cada valor', () => {
    const permisos = z.record(z.string(), z.array(z.string()))
    expect(permisos.parse({ anon: ['select'] })).toEqual({ anon: ['select'] })
    expect(problemas(permisos, { anon: 'select' })).toEqual([
      'anon: va una lista (es string)',
    ])
    expect(problemas(permisos, [])).toEqual([': va un objeto (es una lista)'])
  })
})

describe('forma › los objetos', () => {
  const campos = { nombre: z.string(), nota: z.string().optional() }

  it('un campo que falta, con su ruta; el opcional puede faltar', () => {
    expect(z.strictObject(campos).parse({ nombre: 'a' })).toEqual({
      nombre: 'a',
    })
    expect(problemas(z.strictObject(campos), {})).toEqual([
      'nombre: va un texto (falta)',
    ])
    expect(problemas(z.strictObject(campos), { nombre: 'a', nota: 1 })).toEqual(
      ['nota: va un texto (es number)'],
    )
  })

  it('las claves de más: el estricto cae, el otro las quita', () => {
    const v = { nombre: 'a', otra: 1 }
    expect(problemas(z.strictObject(campos), v)).toEqual([
      ': claves que no van: otra',
    ])
    expect(z.object(campos).parse(v)).toEqual({ nombre: 'a' })
    // Una clave heredada de Object no cuenta como declarada.
    expect(
      problemas(
        z.strictObject(campos),
        JSON.parse('{"nombre":"a","toString":1}'),
      ),
    ).toEqual([': claves que no van: toString'])
  })

  it('la unión elige por su clave y revisa sólo esa forma', () => {
    const tipo = z.discriminatedUnion('clase', [
      z.strictObject({
        clase: z.literal('enum'),
        valores: z.array(z.string()),
      }),
      z.strictObject({ clase: z.literal('dominio'), base: z.string() }),
    ])
    expect(tipo.parse({ clase: 'dominio', base: 'text' })).toEqual({
      clase: 'dominio',
      base: 'text',
    })
    expect(problemas(tipo, { clase: 'enum', base: 'text' })).toEqual([
      'valores: va una lista (falta)',
      ': claves que no van: base',
    ])
    expect(problemas(tipo, { clase: 'rango' })).toEqual([
      'clase: «rango» no es una clase',
    ])
  })

  it('el tipo que se infiere es el del JSON', () => {
    const { rol, nombre, nota } = z
      .strictObject({ ...campos, rol: z.enum(['anon', 'otro']) })
      .parse({ nombre: 'a', rol: 'anon' })
    expectTypeOf(rol).toEqualTypeOf<'anon' | 'otro'>()
    expectTypeOf(nombre).toEqualTypeOf<string>()
    expectTypeOf(nota).toEqualTypeOf<string | undefined>()
  })
})

it('parse lanza con todos los problemas', () => {
  expect(() => z.object({ a: z.string(), b: z.int() }).parse({})).toThrow(
    'a: va un texto (falta)\nb: va un número entero (falta)',
  )
})
