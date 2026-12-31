import { describe, expect, it } from 'vitest'

import type { FilterGroupDef } from '@/components/ui/filters/types'
import {
  buildChinaFilterGroups,
  buildDealerFilterGroups,
} from '@/features/catalogo/lib/catalog-filters'

const lists = (groups: FilterGroupDef[], ids: string[]) =>
  groups
    .filter((g) => ids.includes(g.id))
    .flatMap((g) => g.fields)
    .flatMap((f) => (f.kind === 'multi' ? [[f.label, f.searchable]] : []))

describe('buscador en las listas de marca y ficha técnica', () => {
  it('China: todas, tengan las opciones que tengan', () => {
    expect(
      lists(buildChinaFilterGroups([], ['BYD']), ['marca', 'ficha-tecnica']),
    ).toEqual([
      ['Marca', true],
      ['Combustible', true],
      ['Tracción', true],
      ['Transmisión', true],
      ['Carrocería', true],
    ])
  })

  it('Dealer: «Marca y modelo» siempre', () => {
    const facets = {
      brands: ['Ford'],
      models: ['F-150'],
      dealers: ['Uno'],
      locations: ['Miami'],
      colors: ['Rojo'],
    }
    expect(lists(buildDealerFilterGroups(facets, null), ['marca'])).toEqual([
      ['Marca', true],
      ['Modelo', true],
    ])
  })
})
