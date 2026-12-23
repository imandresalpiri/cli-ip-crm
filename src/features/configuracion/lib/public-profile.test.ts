import { describe, expect, it } from 'vitest'
import { perfilPublicoProbe } from '../../../../test/sql-parity/catalog'
import {
  missingToAppear,
  missingToPublish,
  normalizePublicWhatsapp,
  parseSpecialties,
  publicProfileEditLock,
  publicProfileSiteChecks,
  publishBlockReason,
  saveBlockReason,
  validatePublicProfileInput,
  validatePublicWhatsapp,
  type PublicProfileSubject,
} from './public-profile'

const TODAY = '2026-10-09'

describe('normalizePublicWhatsapp', () => {
  it('quita espacios, guiones y paréntesis', () => {
    expect(normalizePublicWhatsapp('+591 7123-4567')).toBe('+59171234567')
    expect(normalizePublicWhatsapp('(591) 71 234 567')).toBe('59171234567')
    expect(normalizePublicWhatsapp(' +591 7123–4567 ')).toBe('+59171234567')
  })

  it('no «arregla» lo que no es espacio, guion ni paréntesis', () => {
    expect(normalizePublicWhatsapp('591.7123.4567')).toBe('591.7123.4567')
    expect(normalizePublicWhatsapp('wa.me/59171234567')).toBe(
      'wa.me/59171234567',
    )
  })
})

describe('validatePublicWhatsapp', () => {
  it('acepta con y sin +, de 8 a 15 dígitos', () => {
    expect(validatePublicWhatsapp('+59171234567')).toEqual({
      ok: true,
      value: '+59171234567',
    })
    expect(validatePublicWhatsapp('59171234567')).toEqual({
      ok: true,
      value: '59171234567',
    })
    expect(validatePublicWhatsapp('12345678').ok).toBe(true)
    expect(validatePublicWhatsapp('123456789012345').ok).toBe(true)
  })

  it('normaliza antes de validar', () => {
    expect(validatePublicWhatsapp('+591 (71) 234-567')).toEqual({
      ok: true,
      value: '+59171234567',
    })
  })

  it('vacío o sólo separadores = sin WhatsApp (null)', () => {
    expect(validatePublicWhatsapp('')).toEqual({ ok: true, value: null })
    expect(validatePublicWhatsapp('  - () ')).toEqual({
      ok: true,
      value: null,
    })
  })

  it.each([
    ['muy corto', '1234567'],
    ['muy largo', '1234567890123456'],
    ['letras', '5917123abcd'],
    ['dos +', '++59171234567'],
    ['+ en el medio', '591+71234567'],
    ['punto', '591.71234567'],
    ['solo +', '+'],
  ])('rechaza %s', (_name, raw) => {
    const r = validatePublicWhatsapp(raw)
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.error).toContain('WhatsApp')
    }
  })
})

const VALID = {
  handle: 'ana',
  whatsapp: '+591 7123-4567',
  specialties: ['SUVs', ' Pickups '],
  startedAt: '2021-03-01',
  sortOrder: '10',
}

describe('validatePublicProfileInput', () => {
  it('normaliza y devuelve el payload de la tabla', () => {
    const r = validatePublicProfileInput(VALID, { today: TODAY })
    expect(r).toEqual({
      ok: true,
      data: {
        handle: 'ana',
        public_whatsapp: '+59171234567',
        public_specialties: ['SUVs', 'Pickups'],
        public_started_at: '2021-03-01',
        public_sort_order: 10,
      },
    })
  })

  it('los vacíos pasan a null / [] / 0', () => {
    const r = validatePublicProfileInput(
      {
        handle: '',
        whatsapp: '',
        specialties: [],
        startedAt: '',
        sortOrder: '',
      },
      { today: TODAY },
    )
    expect(r).toEqual({
      ok: true,
      data: {
        handle: null,
        public_whatsapp: null,
        public_specialties: [],
        public_started_at: null,
        public_sort_order: 0,
      },
    })
  })

  it('especialidades: descarta vacías y repetidas (sin distinguir mayúsculas)', () => {
    const r = validatePublicProfileInput(
      { ...VALID, specialties: parseSpecialties('SUVs, , suvs,Pickups ,') },
      { today: TODAY },
    )
    expect(r.ok && r.data.public_specialties).toEqual(['SUVs', 'Pickups'])
  })

  it('whatsapp inválido: el error cuelga del campo', () => {
    const r = validatePublicProfileInput(
      { ...VALID, whatsapp: '123' },
      { today: TODAY },
    )
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(Object.keys(r.errors)).toEqual(['whatsapp'])
    }
  })

  it.each([
    ['handle con mayúsculas', { handle: 'Ana' }, 'handle'],
    ['handle con espacio', { handle: 'ana b' }, 'handle'],
    ['handle de 2 caracteres', { handle: 'an' }, 'handle'],
    ['handle de 51 caracteres', { handle: 'a'.repeat(51) }, 'handle'],
    [
      'demasiadas especialidades',
      { specialties: Array.from({ length: 11 }, (_, i) => `e${i}`) },
      'specialties',
    ],
    ['especialidad larga', { specialties: ['x'.repeat(41)] }, 'specialties'],
    ['fecha con otra forma', { startedAt: '01/03/2021' }, 'startedAt'],
    ['fecha inexistente', { startedAt: '2021-02-31' }, 'startedAt'],
    ['fecha futura', { startedAt: '2026-10-10' }, 'startedAt'],
    ['fecha antigua', { startedAt: '1949-12-31' }, 'startedAt'],
    ['orden decimal', { sortOrder: '1.5' }, 'sortOrder'],
    ['orden con letras', { sortOrder: 'uno' }, 'sortOrder'],
    ['orden enorme', { sortOrder: '999999999999' }, 'sortOrder'],
  ])('rechaza %s', (_name, patch, field) => {
    const r = validatePublicProfileInput(
      { ...VALID, ...patch },
      { today: TODAY },
    )
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.errors[field as keyof typeof r.errors]).toBeTruthy()
    }
  })

  it('acepta hoy como «desde» y un orden negativo', () => {
    const r = validatePublicProfileInput(
      { ...VALID, startedAt: TODAY, sortOrder: '-5' },
      { today: TODAY },
    )
    expect(r.ok && r.data.public_sort_order).toBe(-5)
  })

  it('no confía en los tipos: un campo que no es texto cuenta como vacío', () => {
    const r = validatePublicProfileInput(
      {
        handle: 42,
        whatsapp: null,
        specialties: 'SUVs',
        startedAt: undefined,
        sortOrder: 7,
      },
      { today: TODAY },
    )
    expect(r).toEqual({
      ok: true,
      data: {
        handle: null,
        public_whatsapp: null,
        public_specialties: [],
        public_started_at: null,
        public_sort_order: 0,
      },
    })
  })
})

function subject(
  over: Partial<PublicProfileSubject> = {},
): PublicProfileSubject {
  return {
    is_public_profile: true,
    is_active: true,
    is_blocked: false,
    handle: 'ana',
    public_whatsapp: '+59171234567',
    ...over,
  }
}

describe('publicProfileSiteChecks', () => {
  it('con todo cumplido, aparece', () => {
    const r = publicProfileSiteChecks(subject())
    expect(r.appears).toBe(true)
    expect(r.failing).toEqual([])
    expect(r.checks.every((c) => c.ok)).toBe(true)
  })

  it.each([
    ['is_public_profile', { is_public_profile: false }],
    ['is_active', { is_active: false }],
    ['not_blocked', { is_blocked: true }],
    ['handle', { handle: null }],
    ['whatsapp', { public_whatsapp: null }],
  ])('falla sola la condición %s', (key, patch) => {
    const r = publicProfileSiteChecks(subject(patch))
    expect(r.appears).toBe(false)
    expect(r.failing.map((c) => c.key)).toEqual([key])
  })

  it('lista todas las que faltan, en orden, con texto en español', () => {
    const r = publicProfileSiteChecks(
      subject({
        is_public_profile: false,
        handle: null,
        public_whatsapp: null,
      }),
    )
    expect(r.failing.map((c) => c.key)).toEqual([
      'is_public_profile',
      'handle',
      'whatsapp',
    ])
    expect(r.failing.map((c) => c.label)).toEqual([
      'El interruptor «Perfil público» está apagado',
      'Falta el usuario (handle)',
      'Falta el WhatsApp público',
    ])
  })

  it('un handle vacío ("") no cuenta como nulo: es lo que dice la vista (IS NOT NULL)', () => {
    // La base no deja guardar '' (handle_format), así que no pasa; el check
    // sigue la vista al pie de la letra.
    expect(publicProfileSiteChecks(subject({ handle: '' })).appears).toBe(true)
  })

  it.each(['owner', 'admin', 'advisor'] as const)(
    'no mira el rol: %s completo aparece, como en la sonda',
    (role) => {
      const person = { ...subject(), role }
      expect(publicProfileSiteChecks(person).appears).toBe(true)
      expect(perfilPublicoProbe().cells[`vista/${role}`]).toBe('sale:Asesor')
    },
  )

  it('cada condición es una de la vista: negarla en la base saca a la persona (sonda)', () => {
    const cells = perfilPublicoProbe().cells
    const keys = publicProfileSiteChecks(subject()).checks.map((c) => c.key)
    const probed = Object.keys(cells)
      .filter((k) => k.startsWith('vista/falta/'))
      .map((k) => k.slice('vista/falta/'.length))
    expect([...keys].sort()).toEqual([...probed].sort())
    for (const key of keys) {
      expect(cells[`vista/falta/${key}`]).toBe('no sale')
    }
  })
})

describe('missingToAppear', () => {
  it('pide usuario y WhatsApp sin mirar el rol', () => {
    expect(missingToAppear({ handle: null, public_whatsapp: null })).toEqual([
      'el usuario (handle)',
      'el WhatsApp público',
    ])
    expect(
      missingToAppear({ handle: 'ana', public_whatsapp: '+59171234567' }),
    ).toEqual([])
    expect(missingToAppear({ handle: 'ana', public_whatsapp: null })).toEqual([
      'el WhatsApp público',
    ])
  })
})

describe('missingToPublish / publishBlockReason', () => {
  it('un asesor sin handle ni WhatsApp: faltan los dos', () => {
    const p = { role: 'advisor' as const, handle: null, public_whatsapp: null }
    expect(missingToPublish(p)).toEqual([
      'el usuario (handle)',
      'el WhatsApp público',
    ])
    expect(publishBlockReason(p)).toContain(
      'falta cargar el usuario (handle) y el WhatsApp público',
    )
  })

  it('miguel-torrez del demo: publicado pero sin WhatsApp → falta sólo eso', () => {
    const p = {
      role: 'advisor' as const,
      handle: 'miguel-torrez',
      public_whatsapp: null,
    }
    expect(missingToPublish(p)).toEqual(['el WhatsApp público'])
  })

  it('completo: puede', () => {
    expect(
      publishBlockReason({
        role: 'advisor',
        handle: 'ana',
        public_whatsapp: '+59171234567',
      }),
    ).toBeNull()
  })

  it('otros roles no necesitan WhatsApp para firmar guías', () => {
    expect(
      missingToPublish({ role: 'admin', handle: null, public_whatsapp: null }),
    ).toEqual([])
    expect(
      publishBlockReason({
        role: 'owner',
        handle: null,
        public_whatsapp: null,
      }),
    ).toBeNull()
  })
})

describe('saveBlockReason', () => {
  const next = { handle: 'ana', public_whatsapp: '+59171234567' }

  it('asesor activo que conserva handle y WhatsApp: se guarda', () => {
    expect(
      saveBlockReason({ role: 'advisor', is_public_profile: true }, next),
    ).toBeNull()
  })

  it('asesor activo al que le quitan el WhatsApp: se rechaza y dice cómo', () => {
    const r = saveBlockReason(
      { role: 'advisor', is_public_profile: true },
      { ...next, public_whatsapp: null },
    )
    expect(r).toContain('sin el WhatsApp público')
    expect(r).toContain('Apagá primero')
  })

  it('apagado: se puede quitar todo (apagar nunca se bloquea)', () => {
    expect(
      saveBlockReason(
        { role: 'advisor', is_public_profile: false },
        { handle: null, public_whatsapp: null },
      ),
    ).toBeNull()
  })
})

describe('publicProfileEditLock (el espejo de la RLS de profiles)', () => {
  const cells = perfilPublicoProbe().cells

  it('un admin no cambia el del dueño: la RLS no toca ninguna fila', () => {
    expect(cells['rls/admin-sobre-dueno']).toBe('null')
    expect(publicProfileEditLock('admin', 'owner')).toBe(
      'El perfil público del dueño lo cambia sólo el dueño.',
    )
  })

  it('un admin cambia el suyo y el de los demás; el dueño, el de todos', () => {
    expect(cells['rls/admin-se-prende']).toBe('ok')
    expect(cells['rls/admin-prende-asesor']).toBe('ok')
    expect(cells['rls/dueno-se-prende']).toBe('ok')
    expect(cells['rls/dueno-prende-admin']).toBe('ok')
    expect(publicProfileEditLock('admin', 'admin')).toBeNull()
    expect(publicProfileEditLock('admin', 'advisor')).toBeNull()
    for (const target of ['owner', 'admin', 'advisor'] as const) {
      expect(publicProfileEditLock('owner', target)).toBeNull()
    }
  })
})
