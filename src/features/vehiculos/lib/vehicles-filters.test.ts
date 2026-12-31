import { describe, expect, it } from 'vitest'

import { buildActiveChips } from '@/components/ui/filters/build-active-chips'
import type { MultiFilterField } from '@/components/ui/filters/types'
import {
  buildVehicleFilterGroups,
  parseVehicleFilters,
  priceRangeOrFilter,
} from '@/features/vehiculos/lib/vehicles-filters'
import type { VehicleFilterOptions } from '@/features/vehiculos/queries/vehicle-filter-options'

const options: VehicleFilterOptions = {
  states: [{ id: 's1', name: 'En subasta', color: '#000000' }],
  fuelTypes: ['Gasolina'],
  drivetrains: ['4x4'],
  titleCodes: ['CT'],
}

const ficha = (input: VehicleFilterOptions) =>
  buildVehicleFilterGroups(input).find((g) => g.id === 'ficha')!
    .fields as MultiFilterField[]

describe('buildVehicleFilterGroups', () => {
  it('son los cinco grupos, en orden', () => {
    expect(
      buildVehicleFilterGroups(options).map((g) => [g.id, g.label]),
    ).toEqual([
      ['precio', 'Precio'],
      ['vehiculo', 'Año, millaje y condición'],
      ['subasta', 'Subasta'],
      ['estado', 'Estado actual'],
      ['ficha', 'Ficha técnica'],
    ])
  })

  it('«Año, millaje y condición» reúne los cuatro campos y nace abierto', () => {
    const group = buildVehicleFilterGroups(options)[1]!
    expect(group.defaultOpen).toBe(true)
    expect(group.fields.map((f) => f.label)).toEqual([
      'Año',
      'Millaje',
      'Enciende y anda',
      'Llave',
    ])
  })

  it('toda lista de la ficha técnica lleva buscador, tenga las opciones que tenga', () => {
    expect(ficha(options).map((f) => [f.label, f.searchable])).toEqual([
      ['Combustible', true],
      ['Transmisión', true],
      ['Tren motriz', true],
      ['Título', true],
    ])
  })

  it('una lista sin opciones no se dibuja', () => {
    const empty = {
      ...options,
      fuelTypes: [],
      drivetrains: [],
      titleCodes: [],
    }
    expect(ficha(empty).map((f) => f.label)).toEqual(['Transmisión'])
  })
})

describe('params quitados', () => {
  const old = {
    retail_min: '1000',
    retail_max: '2000',
    puerto: 'p1',
    lead: 'true',
  }

  it('una URL vieja no filtra', () => {
    expect(parseVehicleFilters(old)).toEqual(parseVehicleFilters({}))
  })

  it('ni deja chips', () => {
    const get = (p: string) => (old as Record<string, string>)[p] ?? null
    expect(buildActiveChips(buildVehicleFilterGroups(options), get)).toEqual([])
  })

  it('el rango de precio deja un solo chip', () => {
    const sp: Record<string, string> = {
      precio_min: '10000',
      precio_max: '20000',
    }
    const chips = buildActiveChips(
      buildVehicleFilterGroups(options),
      (p) => sp[p] ?? null,
    )
    expect(chips.map((c) => c.label)).toEqual(['Precio (USD): $10000 – $20000'])
  })
})

describe('priceRangeOrFilter', () => {
  it('sin rango no filtra', () => {
    expect(priceRangeOrFilter(null, null)).toBeNull()
  })

  it('compra inmediata en rango, o sin ella y el valor de mercado en rango', () => {
    expect(priceRangeOrFilter(10000, 20000)).toBe(
      'and(buy_now_price.gte.10000,buy_now_price.lte.20000),' +
        'and(buy_now_price.is.null,estimated_retail_value.gte.10000,estimated_retail_value.lte.20000)',
    )
  })

  it('sólo mínimo o sólo máximo', () => {
    expect(priceRangeOrFilter(0, null)).toBe(
      'and(buy_now_price.gte.0),and(buy_now_price.is.null,estimated_retail_value.gte.0)',
    )
    expect(priceRangeOrFilter(null, 20000)).toBe(
      'and(buy_now_price.lte.20000),and(buy_now_price.is.null,estimated_retail_value.lte.20000)',
    )
  })
})
