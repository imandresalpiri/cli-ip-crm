import { describe, expect, it } from 'vitest'
import { QUOTE_NOT_READY_REASON } from '@/components/ui/quote-button'
import { buildCardMenuEntries, type CardMenuInput } from './menu-entries'

const base: CardMenuInput = {
  fichaHref: '/vehiculos/usa/v1?returnTo=%2Fvehiculos',
  quote: {
    ready: true,
    options: [
      { key: 'quote', label: 'Cotizar', href: '/cotizaciones/nuevo?x=1' },
    ],
  },
  canEdit: false,
  canTrash: false,
  canPublish: false,
  published: false,
  archive: null,
}

const keys = (input: CardMenuInput) =>
  buildCardMenuEntries(input).map((e) => e.key)

describe('buildCardMenuEntries', () => {
  it('dueño o admin sobre USA: todo, con Cotizar primero y la papelera al final, separada', () => {
    const entries = buildCardMenuEntries({
      ...base,
      canEdit: true,
      canTrash: true,
      canPublish: true,
    })
    expect(entries.map((e) => e.key)).toEqual([
      'quote',
      'ficha',
      'edit',
      'publish',
      'trash',
    ])
    expect(entries[0]).toMatchObject({
      primary: true,
      href: '/cotizaciones/nuevo?x=1',
    })
    expect(entries.at(-1)).toMatchObject({
      label: 'Enviar a papelera',
      tone: 'danger',
      separatorBefore: true,
    })
  })

  it('un asesor sobre un vehículo ajeno: sólo Cotizar y Ver ficha (sin Editar ni papelera)', () => {
    expect(keys(base)).toEqual(['quote', 'ficha'])
  })

  it('quien no tiene la clave de vitrina no ve Habilitar ni Quitar', () => {
    expect(keys({ ...base, canEdit: true, canTrash: true })).toEqual([
      'quote',
      'ficha',
      'edit',
      'trash',
    ])
  })

  it('«Habilitar para web» o «Quitar de la web» según cómo esté', () => {
    const publish = buildCardMenuEntries({
      ...base,
      canPublish: true,
      published: false,
    })
    expect(publish.find((e) => e.key === 'publish')?.label).toBe(
      'Habilitar para web',
    )
    const unpublish = buildCardMenuEntries({
      ...base,
      canPublish: true,
      published: true,
    })
    expect(unpublish.find((e) => e.key === 'unpublish')?.label).toBe(
      'Quitar de la web',
    )
  })

  it('el cotizador sin configurar: Cotizar sigue, deshabilitado y con su motivo (sin enlace)', () => {
    const [quote] = buildCardMenuEntries({
      ...base,
      quote: { ...base.quote, ready: false },
    })
    expect(quote).toMatchObject({
      key: 'quote',
      primary: true,
      disabledReason: QUOTE_NOT_READY_REASON,
    })
    expect(quote?.href).toBeUndefined()
  })

  it('dealer: no hay web ni papelera; Archivar o Desarchivar va separado al final', () => {
    const dealer: CardMenuInput = {
      ...base,
      canEdit: true,
      canPublish: true,
      published: null,
      archive: { allowed: true, archived: false },
    }
    const entries = buildCardMenuEntries(dealer)
    expect(entries.map((e) => e.key)).toEqual([
      'quote',
      'ficha',
      'edit',
      'archive',
    ])
    expect(entries.at(-1)).toMatchObject({
      label: 'Archivar',
      separatorBefore: true,
    })
    expect(
      buildCardMenuEntries({
        ...dealer,
        archive: { allowed: true, archived: true },
      }).at(-1),
    ).toMatchObject({ key: 'unarchive', label: 'Desarchivar' })
  })

  it('dealer con los dos precios: un Cotizar por condición, los dos destacados', () => {
    const entries = buildCardMenuEntries({
      ...base,
      published: null,
      quote: {
        ready: true,
        options: [
          { key: 'quote-new', label: 'Cotizar a precio nuevo', href: '/n' },
          { key: 'quote-used', label: 'Cotizar a precio usado', href: '/u' },
        ],
      },
    })
    expect(entries.map((e) => e.key)).toEqual([
      'quote-new',
      'quote-used',
      'ficha',
    ])
    expect(entries.slice(0, 2).every((e) => e.primary)).toBe(true)
  })

  it('dealer archivada: sin ningún Cotizar, pero con Ver ficha y Desarchivar', () => {
    expect(
      keys({
        ...base,
        quote: { ready: true, options: [] },
        published: null,
        canEdit: true,
        archive: { allowed: true, archived: true },
      }),
    ).toEqual(['ficha', 'edit', 'unarchive'])
  })

  it('dealer sin permiso de gestión (asesor): ni Editar ni Archivar', () => {
    expect(
      keys({
        ...base,
        published: null,
        archive: { allowed: false, archived: false },
      }),
    ).toEqual(['quote', 'ficha'])
  })
})
