import { describe, expect, it } from 'vitest'
import { legacyVehicleHref } from '@/features/catalogo/lib/legacy-vehicle-link'

const ID = '5f0b0f2e-1111-4222-8333-944455556666'
const QUOTE = '9a9a9a9a-1111-4222-8333-944455556666'

describe('legacyVehicleHref', () => {
  it('lleva cada parámetro viejo a la ficha de su origen', () => {
    expect(legacyVehicleHref('usa', { vehiculo: ID })).toBe(
      `/vehiculos/usa/${ID}`,
    )
    expect(legacyVehicleHref('china', { origen: 'china', cvid: ID })).toBe(
      `/vehiculos/china/${ID}`,
    )
    expect(legacyVehicleHref('oficina', { origen: 'oficina', ovid: ID })).toBe(
      `/vehiculos/oficina/${ID}`,
    )
    expect(legacyVehicleHref('dealer', { origen: 'dealer', dvid: ID })).toBe(
      `/vehiculos/dealer/${ID}`,
    )
  })

  it('sólo mira el parámetro del origen activo', () => {
    expect(legacyVehicleHref('usa', { cvid: ID })).toBeNull()
    expect(legacyVehicleHref('china', { vehiculo: ID })).toBeNull()
  })

  it('sin id, con uno que no es uuid o repetido: se muestra el listado', () => {
    expect(legacyVehicleHref('usa', {})).toBeNull()
    expect(legacyVehicleHref('usa', { vehiculo: 'basura' })).toBeNull()
    expect(legacyVehicleHref('dealer', { dvid: `${ID}/../x` })).toBeNull()
    expect(
      legacyVehicleHref('usa', { vehiculo: [ID, ID] as unknown as string }),
    ).toBeNull()
  })

  it('con ?nuevo=1 manda el alta', () => {
    expect(legacyVehicleHref('oficina', { ovid: ID, nuevo: '1' })).toBeNull()
  })

  it('conserva la pestaña que la ficha tiene, y la cotización sólo en Cotizaciones', () => {
    expect(
      legacyVehicleHref('usa', {
        vehiculo: ID,
        vtab: 'cotizaciones',
        vcot: QUOTE,
      }),
    ).toBe(`/vehiculos/usa/${ID}?vtab=cotizaciones&vcot=${QUOTE}`)
    expect(
      legacyVehicleHref('dealer', {
        dvid: ID,
        dtab: 'cotizaciones',
        dcot: QUOTE,
      }),
    ).toBe(`/vehiculos/dealer/${ID}?vtab=cotizaciones&dcot=${QUOTE}`)
    expect(legacyVehicleHref('china', { cvid: ID, ctab: 'ficha' })).toBe(
      `/vehiculos/china/${ID}?vtab=ficha`,
    )
    expect(
      legacyVehicleHref('dealer', { dvid: ID, dtab: 'fotos', dcot: QUOTE }),
    ).toBe(`/vehiculos/dealer/${ID}?vtab=fotos`)
  })

  it('una pestaña que la ficha no tiene cae en el Resumen', () => {
    for (const vtab of ['logistica', 'fotos', 'cualquiera']) {
      expect(legacyVehicleHref('usa', { vehiculo: ID, vtab })).toBe(
        `/vehiculos/usa/${ID}`,
      )
    }
  })

  it('los filtros del listado viajan como returnTo', () => {
    const href = legacyVehicleHref('china', {
      origen: 'china',
      categoria: 'abc',
      page: '2',
      cvid: ID,
      ctab: 'fotos',
    })
    const url = new URL(href!, 'http://x')
    expect(url.pathname).toBe(`/vehiculos/china/${ID}`)
    expect(url.searchParams.get('vtab')).toBe('fotos')
    expect(url.searchParams.get('returnTo')).toBe(
      '/vehiculos?origen=china&categoria=abc&page=2',
    )
  })
})
