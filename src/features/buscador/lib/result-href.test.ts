import { describe, expect, it } from 'vitest'
import {
  catalogChinaHref,
  catalogDealerHref,
  catalogOfficeHref,
  vehicleHref,
} from '@/features/buscador/lib/result-href'

describe('los resultados de vehículos', () => {
  it('llevan a la página del vehículo, no al listado', () => {
    expect(vehicleHref('abc')).toBe('/vehiculos/usa/abc')
    expect(catalogChinaHref('abc')).toBe('/vehiculos/china/abc')
    expect(catalogOfficeHref('abc')).toBe('/vehiculos/oficina/abc')
    expect(catalogDealerHref('abc')).toBe('/vehiculos/dealer/abc')
  })
})
