import { describe, expect, it } from 'vitest'
import { censurarVin } from './censurar-vin'

describe('censurarVin', () => {
  it('con el Live deja los últimos 4 y un punto por cada carácter tapado', () => {
    expect(censurarVin('1HGCM82633A004352', true)).toBe('•••••••••••••4352')
  })

  it('tapa entero un VIN de 4 o menos', () => {
    expect(censurarVin('4352', true)).toBe('••••')
    expect(censurarVin('52', true)).toBe('••')
    expect(censurarVin('14352', true)).toBe('•4352')
  })

  it('sin VIN es «—», con Live o sin él', () => {
    expect(censurarVin(null, true)).toBe('—')
    expect(censurarVin(undefined, false)).toBe('—')
    expect(censurarVin('', true)).toBe('—')
  })

  it('con el Live apagado lo deja entero', () => {
    expect(censurarVin('1HGCM82633A004352', false)).toBe('1HGCM82633A004352')
    expect(censurarVin('52', false)).toBe('52')
  })
})
