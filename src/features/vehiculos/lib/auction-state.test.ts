import { describe, expect, it } from 'vitest'
import { isAuctionOver, usaWebAuctionCutoff } from './auction-state'

const NOW = Date.parse('2026-09-01T12:00:00Z')

describe('isAuctionOver', () => {
  it('sin fecha de remate no se afirma que pasó', () => {
    expect(isAuctionOver(null, NOW)).toBe(false)
    expect(isAuctionOver(undefined, NOW)).toBe(false)
  })

  it('una fecha ilegible no se afirma que pasó', () => {
    expect(isAuctionOver('no es una fecha', NOW)).toBe(false)
  })

  it('un remate futuro no pasó', () => {
    expect(isAuctionOver('2026-09-02T12:00:00Z', NOW)).toBe(false)
  })

  it('un remate anterior a ahora ya pasó', () => {
    expect(isAuctionOver('2026-08-31T12:00:00Z', NOW)).toBe(true)
  })

  it('el instante exacto del cierre ya cuenta como pasado', () => {
    expect(isAuctionOver('2026-09-01T12:00:00Z', NOW)).toBe(true)
  })
})

describe('usaWebAuctionCutoff (el cierre de web.vehiculos_usa)', () => {
  const none = { endAt: null, endUtc: null, date: null }

  it('auction_end_at manda sobre auction_end_utc, en los dos sentidos', () => {
    expect(
      usaWebAuctionCutoff({
        ...none,
        endAt: '2026-09-02T12:00:00Z',
        endUtc: '2026-08-31T12:00:00Z',
      }),
    ).toEqual({
      kind: 'instant',
      iso: '2026-09-02T12:00:00Z',
      ms: Date.parse('2026-09-02T12:00:00Z'),
    })
    expect(
      usaWebAuctionCutoff({
        ...none,
        endAt: '2026-08-31T12:00:00Z',
        endUtc: '2026-09-02T12:00:00Z',
      })?.ms,
    ).toBe(Date.parse('2026-08-31T12:00:00Z'))
  })

  it('manda sobre la fecha sola', () => {
    expect(
      usaWebAuctionCutoff({
        ...none,
        endAt: '2026-08-31T12:00:00Z',
        date: '2026-09-01',
      })?.kind,
    ).toBe('instant')
  })

  it('sólo auction_end_utc (dato viejo) vale', () => {
    expect(
      usaWebAuctionCutoff({ ...none, endUtc: '2026-09-02T12:00:00Z' }),
    ).toEqual({
      kind: 'instant',
      iso: '2026-09-02T12:00:00Z',
      ms: Date.parse('2026-09-02T12:00:00Z'),
    })
  })

  it('con sólo la fecha cuenta hasta el fin de ese día en Bolivia (UTC−4)', () => {
    expect(usaWebAuctionCutoff({ ...none, date: '2026-09-01' })).toEqual({
      kind: 'day',
      date: '2026-09-01',
      ms: Date.parse('2026-09-01T00:00:00-04:00') + 86_400_000,
    })
  })

  it('sin ninguna fecha, o con una que no se puede leer, no hay cierre', () => {
    expect(usaWebAuctionCutoff(none)).toBeNull()
    expect(
      usaWebAuctionCutoff({ ...none, endAt: 'no es una fecha' }),
    ).toBeNull()
    expect(usaWebAuctionCutoff({ ...none, date: 'no es una fecha' })).toBeNull()
  })
})
