import { describe, expect, it } from 'vitest'
import { usaWebVisibility } from '@/features/vehiculos/lib/web-visibility'

/**
 * Espeja el `WHERE` de `web.vehiculos_usa` (su último cuerpo es el de
 * `20261222120000_web_sin_subastas_cerradas.sql`). Lo que más importa acá es la
 * doble condición: `vehicles.is_public` Y `vehicle_states.is_public_listing`, y,
 * fuera de una fase de logística, la subasta abierta. La paridad caso por caso
 * con la vista leída como `anon` está en `web-usa-subasta.sql-parity.test.ts`.
 */

/** 8 jul 2026, 12:00 PM en Bolivia (UTC−4, sin horario de verano). */
const NOW = Date.parse('2026-07-08T16:00:00Z')

const base = {
  isPublic: true,
  deletedAt: null,
  state: {
    name: 'En patio',
    isPublicListing: true,
    isActive: true,
    isLogisticsPhase: false,
  },
  publicPriceUsd: 8400,
  imageCount: 4,
  showcaseOn: true,
  auction: { endAt: '2026-07-10T16:00:00Z', endUtc: null, date: null },
  now: NOW,
}

const noDates = { endAt: null, endUtc: null, date: null }

describe('usaWebVisibility', () => {
  it('se ve con vehículo público y fase vitrina', () => {
    const v = usaWebVisibility(base)
    expect(v.visible).toBe(true)
    expect(v.blockers).toEqual([])
  })

  it('fase vitrina pero vehículo sin publicar: no se ve', () => {
    const v = usaWebVisibility({ ...base, isPublic: false })
    expect(v.published).toBe(false)
    expect(v.visible).toBe(false)
    expect(v.blockers).toEqual([])
  })

  it('vehículo publicado pero fase que no es vitrina: no se ve, y nombra la fase', () => {
    const v = usaWebVisibility({
      ...base,
      state: { ...base.state, name: 'En tránsito', isPublicListing: false },
    })
    expect(v.visible).toBe(false)
    expect(v.blockers.map((b) => b.key)).toEqual(['state-not-listing'])
    expect(v.blockers[0]?.label).toContain('En tránsito')
  })

  it('fase jubilada bloquea aunque sea vitrina', () => {
    const v = usaWebVisibility({
      ...base,
      state: { ...base.state, isActive: false },
    })
    expect(v.blockers.map((b) => b.key)).toEqual(['state-retired'])
  })

  it('sin fase asignada bloquea: la vista usa JOIN, no LEFT JOIN', () => {
    const v = usaWebVisibility({ ...base, state: null })
    expect(v.blockers.map((b) => b.key)).toEqual(['no-state'])
  })

  it('borrado bloquea siempre', () => {
    const v = usaWebVisibility({ ...base, deletedAt: '2026-09-01T00:00:00Z' })
    expect(v.blockers.map((b) => b.key)).toEqual(['deleted'])
  })

  it('show_usa apagado bloquea aunque todo lo demás esté bien', () => {
    const v = usaWebVisibility({ ...base, showcaseOn: false })
    expect(v.visible).toBe(false)
    expect(v.blockers.map((b) => b.key)).toEqual(['showcase'])
  })

  it('sin fotos ni precio avisa, sin bloquear', () => {
    const v = usaWebVisibility({
      ...base,
      imageCount: 0,
      publicPriceUsd: null,
    })
    expect(v.visible).toBe(true)
    expect(v.warnings.map((w) => w.key)).toEqual(['no-photos', 'no-price'])
  })

  describe('la subasta abierta (fuera de logística)', () => {
    it('un cierre en este mismo instante ya no se ve, y dice cuándo cerró en hora de Bolivia', () => {
      const v = usaWebVisibility({
        ...base,
        auction: { ...noDates, endAt: '2026-07-08T16:00:00Z' },
      })
      expect(v.visible).toBe(false)
      expect(v.blockers.map((b) => b.key)).toEqual(['auction-closed'])
      expect(v.blockers[0]?.label).toBe(
        'La subasta cerró el 8 jul 2026 · 12:00 PM (hora de Bolivia).',
      )
    })

    it('un cierre pasado en una fase de logística vitrina se ve: la fecha no cuenta', () => {
      const v = usaWebVisibility({
        ...base,
        state: { ...base.state, isLogisticsPhase: true },
        auction: { ...noDates, endAt: '2026-07-01T16:00:00Z' },
      })
      expect(v.visible).toBe(true)
      expect(v.blockers).toEqual([])
    })

    it('en logística tampoco hace falta fecha', () => {
      const v = usaWebVisibility({
        ...base,
        state: { ...base.state, isLogisticsPhase: true },
        auction: noDates,
      })
      expect(v.visible).toBe(true)
    })

    it('sólo auction_end_utc (dato viejo) futuro se ve', () => {
      const v = usaWebVisibility({
        ...base,
        auction: { ...noDates, endUtc: '2026-07-09T16:00:00Z' },
      })
      expect(v.visible).toBe(true)
    })

    it('auction_end_at pasado manda sobre auction_end_utc futuro', () => {
      const v = usaWebVisibility({
        ...base,
        auction: {
          ...noDates,
          endAt: '2026-07-07T16:00:00Z',
          endUtc: '2026-07-09T16:00:00Z',
        },
      })
      expect(v.blockers.map((b) => b.key)).toEqual(['auction-closed'])
    })

    it('con sólo la fecha se ve hasta las 23:59 de ese día en Bolivia', () => {
      const v = usaWebVisibility({
        ...base,
        auction: { ...noDates, date: '2026-07-08' },
        now: Date.parse('2026-07-08T23:59:00-04:00'),
      })
      expect(v.visible).toBe(true)
    })

    it('con sólo la fecha deja de verse a las 00:00 del día siguiente en Bolivia, y dice la fecha sin hora', () => {
      const v = usaWebVisibility({
        ...base,
        auction: { ...noDates, date: '2026-07-08' },
        now: Date.parse('2026-07-09T00:00:00-04:00'),
      })
      expect(v.visible).toBe(false)
      expect(v.blockers.map((b) => b.key)).toEqual(['auction-closed'])
      expect(v.blockers[0]?.label).toBe('La subasta cerró el 8 jul 2026.')
      // La fecha de hoy, a esa misma hora, sigue viéndose.
      expect(
        usaWebVisibility({
          ...base,
          auction: { ...noDates, date: '2026-07-09' },
          now: Date.parse('2026-07-09T00:00:00-04:00'),
        }).visible,
      ).toBe(true)
    })

    it('sin ninguna fecha no se ve', () => {
      const v = usaWebVisibility({ ...base, auction: noDates })
      expect(v.visible).toBe(false)
      expect(v.blockers).toEqual([
        {
          key: 'no-auction-date',
          label: 'No tiene fecha de cierre de subasta.',
        },
      ])
    })

    it('sin fase muestra sólo su motivo de hoy: sin fase no se sabe si la fecha cuenta', () => {
      const v = usaWebVisibility({ ...base, state: null, auction: noDates })
      expect(v.blockers.map((b) => b.key)).toEqual(['no-state'])
    })

    it('varios motivos a la vez se listan todos, en orden', () => {
      const v = usaWebVisibility({
        ...base,
        state: { ...base.state, isPublicListing: false },
        auction: { ...noDates, endAt: '2026-07-01T16:00:00Z' },
        showcaseOn: false,
      })
      expect(v.blockers.map((b) => b.key)).toEqual([
        'state-not-listing',
        'auction-closed',
        'showcase',
      ])
    })

    it('sin publicar no suma motivos: «Fuera de la web», igual que hoy', () => {
      const v = usaWebVisibility({
        ...base,
        isPublic: false,
        auction: { ...noDates, endAt: '2026-07-10T16:00:00Z' },
      })
      expect(v.published).toBe(false)
      expect(v.visible).toBe(false)
    })
  })
})
