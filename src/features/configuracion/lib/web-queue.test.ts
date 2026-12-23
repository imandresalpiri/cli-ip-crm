import { describe, expect, it } from 'vitest'

import {
  canEditQueuePerson,
  isEnabledFromOverride,
  overrideFromIsEnabled,
  queueNoticeText,
  queueStatus,
  queueSummary,
  resolveMembership,
  visibleInTable,
  wouldEmptyQueue,
  type QueueMemberCandidate,
  type QueueRoleRef,
  type QueueStatusInput,
} from './web-queue'

const ADV: QueueRoleRef = { id: 'adv', name: 'Asesor', sortOrder: 10 }
const ADM: QueueRoleRef = { id: 'adm', name: 'Admin', sortOrder: 20 }
const VEN: QueueRoleRef = { id: 'ven', name: 'Vendedor', sortOrder: 5 }
const COB: QueueRoleRef = { id: 'cob', name: 'Cobranza', sortOrder: 5 }
const ROLES = new Map([ADV, ADM, VEN, COB].map((r) => [r.id, r]))

describe('la excepción y is_enabled', () => {
  it('NULL / true / false ↔ «Según su rol» / «Siempre dentro» / «Siempre fuera», ida y vuelta', () => {
    for (const v of [null, true, false]) {
      expect(isEnabledFromOverride(overrideFromIsEnabled(v))).toBe(v)
    }
    expect(overrideFromIsEnabled(null)).toBe('role')
    expect(overrideFromIsEnabled(true)).toBe('in')
    expect(overrideFromIsEnabled(false)).toBe('out')
  })
})

describe('resolveMembership: el desempate del rol informado', () => {
  it('entre dos adicionales marcados, el de mayor sort_order', () => {
    const m = resolveMembership(
      'role',
      [
        { roleId: 'adv', isPrimary: true },
        { roleId: 'ven', isPrimary: false },
        { roleId: 'adm', isPrimary: false },
      ],
      ROLES,
      new Set(['ven', 'adm']),
    )
    expect(m).toEqual({ isMember: true, reason: 'role', viaRoleId: 'adm' })
  })

  it('a igual sort_order, por nombre', () => {
    const m = resolveMembership(
      'role',
      [
        { roleId: 'ven', isPrimary: false },
        { roleId: 'cob', isPrimary: false },
      ],
      ROLES,
      new Set(['ven', 'cob']),
    )
    expect(m.viaRoleId).toBe('cob')
  })

  it('un rol que ya no existe en el catálogo no cuenta', () => {
    const m = resolveMembership(
      'role',
      [{ roleId: 'borrado', isPrimary: true }],
      ROLES,
      new Set(['borrado']),
    )
    expect(m).toEqual({ isMember: false, reason: 'no_role', viaRoleId: null })
  })
})

const DENTRO_POR_ROL: QueueStatusInput = {
  isMember: true,
  reason: 'role',
  viaRoleName: 'Asesor',
  isBlocked: false,
  isAvailable: true,
  hasPublicWhatsapp: true,
}

describe('queueStatus', () => {
  it('dentro por su rol, dentro a mano', () => {
    expect(queueStatus(DENTRO_POR_ROL)).toEqual({
      label: 'Dentro por su rol Asesor',
      tone: 'pine',
      detail: null,
      missingWhatsapp: false,
    })
    expect(
      queueStatus({ ...DENTRO_POR_ROL, reason: 'manual_in', viaRoleName: null })
        .label,
    ).toBe('Dentro a mano')
    // «Siempre dentro» con un rol marcado igual: manda la excepción.
    expect(queueStatus({ ...DENTRO_POR_ROL, reason: 'manual_in' }).label).toBe(
      'Dentro a mano',
    )
  })

  it('en pausa dice por qué está dentro', () => {
    expect(queueStatus({ ...DENTRO_POR_ROL, isAvailable: false })).toEqual({
      label: 'En pausa',
      tone: 'copper',
      detail: 'dentro por su rol Asesor',
      missingWhatsapp: false,
    })
    expect(
      queueStatus({
        ...DENTRO_POR_ROL,
        reason: 'manual_in',
        isAvailable: false,
      }).detail,
    ).toBe('dentro a mano')
  })

  it('dentro sin WhatsApp: se marca, porque el reparto la saltea', () => {
    expect(
      queueStatus({ ...DENTRO_POR_ROL, hasPublicWhatsapp: false })
        .missingWhatsapp,
    ).toBe(true)
  })

  it('fuera a mano, fuera sin rol marcado: sin color y sin aviso de WhatsApp', () => {
    expect(
      queueStatus({
        ...DENTRO_POR_ROL,
        isMember: false,
        reason: 'manual_out',
        hasPublicWhatsapp: false,
      }),
    ).toEqual({
      label: 'Fuera a mano',
      tone: null,
      detail: null,
      missingWhatsapp: false,
    })
    expect(
      queueStatus({
        ...DENTRO_POR_ROL,
        isMember: false,
        reason: 'no_role',
        viaRoleName: null,
      }).label,
    ).toBe('Fuera')
  })

  it('bloqueado: fuera, y dice si conserva su excepción', () => {
    expect(
      queueStatus({ ...DENTRO_POR_ROL, reason: 'manual_in', isBlocked: true }),
    ).toEqual({
      label: 'Fuera: cuenta bloqueada',
      tone: 'rust',
      detail: 'conserva su excepción',
      missingWhatsapp: false,
    })
    expect(
      queueStatus({
        ...DENTRO_POR_ROL,
        isMember: false,
        reason: 'manual_out',
        isBlocked: true,
      }).detail,
    ).toBe('conserva su excepción')
    expect(queueStatus({ ...DENTRO_POR_ROL, isBlocked: true })).toMatchObject({
      label: 'Fuera: cuenta bloqueada',
      detail: null,
    })
  })
})

describe('visibleInTable', () => {
  it('dentro, o con una excepción aunque esté fuera', () => {
    expect(visibleInTable({ isMember: true, override: 'role' })).toBe(true)
    expect(visibleInTable({ isMember: false, override: 'out' })).toBe(true)
    expect(visibleInTable({ isMember: true, override: 'in' })).toBe(true)
    expect(visibleInTable({ isMember: false, override: 'role' })).toBe(false)
  })
})

describe('queueSummary', () => {
  const ok = {
    isMember: true,
    canReceive: true,
    isBlocked: false,
    isAvailable: true,
    hasPublicWhatsapp: true,
  }

  it('cuenta a los de dentro y a cada uno por UNA razón: bloqueo, WhatsApp, pausa', () => {
    expect(
      queueSummary([
        ok,
        { ...ok, canReceive: false, isBlocked: true, isAvailable: false },
        {
          ...ok,
          canReceive: false,
          hasPublicWhatsapp: false,
          isAvailable: false,
        },
        { ...ok, canReceive: false, isAvailable: false },
        { ...ok, isMember: false, canReceive: false },
      ]),
    ).toEqual({
      members: 4,
      canReceive: 1,
      blocked: 1,
      missingWhatsapp: 1,
      paused: 1,
    })
  })

  it('nadie dentro', () => {
    expect(
      queueSummary([{ ...ok, isMember: false, canReceive: false }]),
    ).toEqual({
      members: 0,
      canReceive: 0,
      blocked: 0,
      missingWhatsapp: 0,
      paused: 0,
    })
  })
})

describe('queueNoticeText', () => {
  const none = {
    members: 0,
    canReceive: 0,
    blocked: 0,
    missingWhatsapp: 0,
    paused: 0,
  }

  it('con alguien que puede recibir, no hay aviso', () => {
    expect(
      queueNoticeText({ ...none, members: 3, canReceive: 1, paused: 2 }),
    ).toBeNull()
  })

  it('nadie en la rueda', () => {
    expect(queueNoticeText(none)).toBe(
      'Nadie está en la rueda: todo contacto del sitio va al WhatsApp general.',
    )
  })

  it('gente dentro que no puede: nombra sólo las razones que hay', () => {
    expect(
      queueNoticeText({ ...none, members: 3, paused: 1, missingWhatsapp: 2 }),
    ).toBe(
      'Hay 3 en la rueda, pero ninguno puede recibir turnos ahora: 1 en pausa, 2 sin WhatsApp.',
    )
    expect(queueNoticeText({ ...none, members: 1, blocked: 1 })).toBe(
      'Hay 1 en la rueda, pero ninguno puede recibir turnos ahora: 1 con la cuenta bloqueada.',
    )
  })
})

describe('wouldEmptyQueue', () => {
  const people: QueueMemberCandidate[] = [
    {
      userId: 'a1',
      override: 'role',
      roles: [{ roleId: 'adv', isPrimary: true }],
    },
    {
      userId: 'a2',
      override: 'role',
      roles: [{ roleId: 'adv', isPrimary: true }],
    },
    {
      userId: 'ad',
      override: 'role',
      roles: [{ roleId: 'adm', isPrimary: true }],
    },
  ]
  const marked = new Set(['adv'])

  it('apagar el único rol marcado con gente la deja vacía', () => {
    expect(
      wouldEmptyQueue(people, ROLES, marked, {
        kind: 'role',
        roleId: 'adv',
        inQueue: false,
      }),
    ).toBe(true)
  })

  it('no si alguien queda «Siempre dentro», u otro rol marcado tiene gente', () => {
    expect(
      wouldEmptyQueue(
        [...people, { userId: 'x', override: 'in', roles: [] }],
        ROLES,
        marked,
        { kind: 'role', roleId: 'adv', inQueue: false },
      ),
    ).toBe(false)
    expect(
      wouldEmptyQueue(people, ROLES, new Set(['adv', 'adm']), {
        kind: 'role',
        roleId: 'adv',
        inQueue: false,
      }),
    ).toBe(false)
  })

  it('sacar a mano al último que queda', () => {
    const one: QueueMemberCandidate[] = [
      {
        userId: 'a1',
        override: 'role',
        roles: [{ roleId: 'adv', isPrimary: true }],
      },
      {
        userId: 'a2',
        override: 'out',
        roles: [{ roleId: 'adv', isPrimary: true }],
      },
    ]
    expect(
      wouldEmptyQueue(one, ROLES, marked, {
        kind: 'person',
        userId: 'a1',
        override: 'out',
      }),
    ).toBe(true)
    expect(
      wouldEmptyQueue(one, ROLES, marked, {
        kind: 'person',
        userId: 'a2',
        override: 'role',
      }),
    ).toBe(false)
  })

  it('si ya estaba vacía, no vuelve a preguntar', () => {
    expect(
      wouldEmptyQueue(people, ROLES, new Set(), {
        kind: 'role',
        roleId: 'adm',
        inQueue: false,
      }),
    ).toBe(false)
  })
})

describe('canEditQueuePerson: el espejo de set_web_queue_person', () => {
  it('el dueño cambia a cualquiera; un admin, a todos menos al dueño; nadie más', () => {
    expect(canEditQueuePerson('owner', 'owner')).toBe(true)
    expect(canEditQueuePerson('owner', 'admin')).toBe(true)
    expect(canEditQueuePerson('admin', 'admin')).toBe(true)
    expect(canEditQueuePerson('admin', 'advisor')).toBe(true)
    expect(canEditQueuePerson('admin', 'owner')).toBe(false)
    expect(canEditQueuePerson('advisor', 'advisor')).toBe(false)
  })
})
