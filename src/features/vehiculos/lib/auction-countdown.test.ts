import { describe, expect, it } from 'vitest'
import { auctionClosing, formatRemaining } from './auction-countdown'

const NOW = Date.parse('2026-12-22T12:00:00Z')
const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR

const none = { endAt: null, endUtc: null, date: null }

describe('formatRemaining', () => {
  it('dice días, horas y minutos', () => {
    expect(formatRemaining(2 * DAY + 4 * HOUR + 12 * MIN)).toBe(
      '2 d 4 h 12 min',
    )
  })

  it('conserva las horas en cero cuando hay días', () => {
    expect(formatRemaining(DAY + 5 * MIN)).toBe('1 d 0 h 5 min')
  })

  it('sin días empieza por las horas', () => {
    expect(formatRemaining(4 * HOUR + 12 * MIN)).toBe('4 h 12 min')
  })

  it('sin horas dice sólo los minutos', () => {
    expect(formatRemaining(12 * MIN + 59_000)).toBe('12 min')
  })

  it('bajo el minuto no dice segundos', () => {
    expect(formatRemaining(59_999)).toBe('menos de 1 min')
  })
})

describe('auctionClosing', () => {
  it('sin ningún dato: sin fecha de cierre', () => {
    expect(auctionClosing(none, NOW)).toEqual({ kind: 'none' })
  })

  it('un cierre futuro cuenta en vivo y trae la fecha en hora de Bolivia', () => {
    const endAt = new Date(NOW + 2 * DAY + 4 * HOUR + 12 * MIN).toISOString()
    const r = auctionClosing({ ...none, endAt }, NOW)
    expect(r.kind).toBe('open')
    if (r.kind === 'open') {
      expect(r.label).toBe('2 d 4 h 12 min')
      expect(r.dateLine).toContain('(Bolivia)')
    }
  })

  it('el próximo cambio llega al cruzar el minuto entero', () => {
    const endAt = new Date(NOW + 5 * MIN + 20_000).toISOString()
    const r = auctionClosing({ ...none, endAt }, NOW)
    expect(r.kind === 'open' && r.nextTickMs).toBe(20_001)
  })

  it('bajo el minuto el próximo cambio es el cierre', () => {
    const endAt = new Date(NOW + 30_000).toISOString()
    const r = auctionClosing({ ...none, endAt }, NOW)
    expect(r.kind === 'open' && r.nextTickMs).toBe(30_000)
  })

  it('en el instante exacto del cierre ya está cerrada', () => {
    const endAt = new Date(NOW).toISOString()
    expect(auctionClosing({ ...none, endAt }, NOW).kind).toBe('closed')
  })

  it('una subasta pasada dice cuándo cerró', () => {
    const endAt = new Date(NOW - DAY).toISOString()
    const r = auctionClosing({ ...none, endAt }, NOW)
    expect(r.kind).toBe('closed')
    if (r.kind === 'closed') {
      expect(r.dateLine).toContain('(Bolivia)')
    }
  })

  it('el respaldo auction_end_utc manda si no hay auction_end_at', () => {
    const endUtc = new Date(NOW + HOUR).toISOString()
    const r = auctionClosing({ ...none, endUtc }, NOW)
    expect(r.kind === 'open' && r.label).toBe('1 h 0 min')
  })

  it('con sólo el día, cuenta hasta el fin de ese día en Bolivia y muestra sólo la fecha', () => {
    // 2026-12-22 en Bolivia termina el 23 a las 00:00 -04 = 04:00Z.
    const r = auctionClosing({ ...none, date: '2026-12-22' }, NOW)
    expect(r.kind).toBe('open')
    if (r.kind === 'open') {
      expect(r.label).toBe('16 h 0 min')
      expect(r.dateLine).not.toContain('Bolivia')
    }
    const later = Date.parse('2026-12-23T04:00:00Z')
    expect(auctionClosing({ ...none, date: '2026-12-22' }, later).kind).toBe(
      'closed',
    )
  })
})
