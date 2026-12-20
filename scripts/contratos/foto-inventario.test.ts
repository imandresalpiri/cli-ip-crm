import { describe, expect, it } from 'vitest'
import { compararInventarios } from './foto-inventario'

// La consulta la prueba `pnpm contrato:foto:probar` contra la base de verdad; aquí, la comparación.
describe('compararInventarios', () => {
  it('dos inventarios iguales no tienen diferencias, aunque cambie el orden', () => {
    expect(compararInventarios('a\nb\n', 'b\na')).toEqual({
      falta: [],
      sobra: [],
    })
  })

  it('dice qué perdió la foto y qué abrió de más', () => {
    expect(
      compararInventarios(
        'función public.f()\npermiso anon SELECT en web.v',
        'permiso anon SELECT en web.v\npermiso anon SELECT en public.leads',
      ),
    ).toEqual({
      falta: ['función public.f()'],
      sobra: ['permiso anon SELECT en public.leads'],
    })
  })
})
