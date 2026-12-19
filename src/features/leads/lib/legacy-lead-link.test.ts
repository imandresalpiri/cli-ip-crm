import { describe, expect, it } from 'vitest'
import { legacyLeadHref } from './legacy-lead-link'

const ID = '3f2b8c1a-9d4e-4a7b-8c2d-1e5f6a7b8c9d'

describe('legacyLeadHref', () => {
  it('manda el `?lead=` viejo a la ficha', () => {
    expect(legacyLeadHref({ lead: ID })).toBe(`/leads/${ID}`)
  })

  it('traduce la pestaña del drawer a la de la ficha', () => {
    expect(legacyLeadHref({ lead: ID, ltab: 'seguimientos' })).toBe(
      `/leads/${ID}?tab=actividad`,
    )
    expect(legacyLeadHref({ lead: ID, ltab: 'cotizaciones' })).toBe(
      `/leads/${ID}?tab=cotizaciones`,
    )
    expect(legacyLeadHref({ lead: ID, ltab: 'resumen' })).toBe(`/leads/${ID}`)
  })

  it('sin un uuid válido no redirige: queda el listado', () => {
    expect(legacyLeadHref({})).toBeNull()
    expect(legacyLeadHref({ lead: 'abc' })).toBeNull()
    expect(legacyLeadHref({ lead: `../${ID}` })).toBeNull()
  })
})
