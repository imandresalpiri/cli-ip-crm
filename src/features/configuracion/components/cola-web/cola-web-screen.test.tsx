// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useRouter } from 'next/navigation'
import type {
  ColaWebDashboardData,
  QueuePersonRow,
  QueueRoleRow,
} from '@/features/configuracion/queries/cola-web'
import type { UserRole } from '@/types/database'

vi.mock('next/navigation', () => ({ useRouter: vi.fn() }))
vi.mock('@/features/configuracion/actions/cola-web-actions', () => ({
  setQueueRole: vi.fn(),
  setQueuePerson: vi.fn(),
}))

import {
  setQueuePerson,
  setQueueRole,
} from '@/features/configuracion/actions/cola-web-actions'
import { ColaWebScreen } from './cola-web-screen'

/**
 * `/configuracion/cola-web`: los cambios viajan con lo que la pantalla leyó, dejar la rueda vacía pide
 * confirmar (y cancelar no escribe), un PT409 ofrece «Recargar», un admin no toca la fila del dueño y el
 * buscador suma una fila sin escribir nada.
 */

const ADVISOR: QueueRoleRow = {
  id: 'r-adv',
  key: 'advisor',
  name: 'Asesor',
  color: null,
  isSystem: true,
  sortOrder: 10,
  inQueue: true,
  peopleCount: 1,
}
const ADMIN: QueueRoleRow = {
  ...ADVISOR,
  id: 'r-adm',
  key: 'admin',
  name: 'Admin',
  sortOrder: 20,
  inQueue: false,
}

function person(
  over: Partial<QueuePersonRow> & { userId: string },
): QueuePersonRow {
  return {
    fullName: over.userId,
    email: `${over.userId}@example.test`,
    avatarUrl: null,
    role: 'advisor',
    roles: [{ roleId: 'r-adv', isPrimary: true }],
    roleTags: [{ id: 'r-adv', key: 'advisor', name: 'Asesor', color: null }],
    override: 'role',
    isMember: true,
    reason: 'role',
    viaRoleName: 'Asesor',
    isBlocked: false,
    isAvailable: true,
    hasPublicWhatsapp: true,
    canReceive: true,
    lastAssignedAt: null,
    abiertas: 0,
    cupo: 3,
    contactedPeriod: 0,
    expiredPeriod: 0,
    totalPeriod: 0,
    tasaContactoPeriodoPct: null,
    ...over,
  }
}

const ASESORA = person({ userId: 'asesora', fullName: 'Asesora Uno' })
const DUENO = person({
  userId: 'dueno',
  fullName: 'Dueño Sonda',
  role: 'owner',
  roles: [{ roleId: 'r-own', isPrimary: true }],
  roleTags: [],
  override: 'in',
  reason: 'manual_in',
  viaRoleName: null,
})
const ADMINA = person({
  userId: 'admina',
  fullName: 'Admina Fuera',
  role: 'admin',
  roles: [{ roleId: 'r-adm', isPrimary: true }],
  roleTags: [{ id: 'r-adm', key: 'admin', name: 'Admin', color: null }],
  isMember: false,
  reason: 'no_role',
  viaRoleName: null,
  canReceive: false,
})

function data(people: QueuePersonRow[]): ColaWebDashboardData {
  return {
    roles: [ADMIN, ADVISOR],
    people,
    unassignedLast30Days: 0,
    unassignedTotal: 0,
    measurableSinceISO: '2026-09-11T04:00:00Z',
  }
}

describe('ColaWebScreen', () => {
  let container: HTMLDivElement
  let root: Root
  const refresh = vi.fn()

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    vi.mocked(useRouter).mockReturnValue({
      refresh,
      push: vi.fn(),
      replace: vi.fn(),
    } as unknown as ReturnType<typeof useRouter>)
    vi.mocked(setQueueRole).mockResolvedValue({ ok: true })
    vi.mocked(setQueuePerson).mockResolvedValue({ ok: true })
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    document.body.innerHTML = ''
    vi.clearAllMocks()
  })

  async function render(
    people: QueuePersonRow[],
    viewerRole: UserRole = 'owner',
  ) {
    await act(async () => {
      root.render(<ColaWebScreen data={data(people)} viewerRole={viewerRole} />)
      await Promise.resolve()
    })
  }

  async function click(el: HTMLElement) {
    await act(async () => {
      el.click()
      await Promise.resolve()
    })
  }

  function button(text: string, scope: ParentNode = document.body) {
    const found = Array.from(
      scope.querySelectorAll<HTMLButtonElement>('button'),
    ).find((b) => b.textContent?.trim() === text)
    if (!found) {
      throw new Error(`No hay botón «${text}»`)
    }
    return found
  }

  function roleSwitch(name: string): HTMLButtonElement {
    const found = container.querySelector<HTMLButtonElement>(
      `[role="switch"][aria-label="Rol ${name} en la rueda"]`,
    )
    if (!found) {
      throw new Error(`No hay interruptor del rol ${name}`)
    }
    return found
  }

  function personRow(name: string): HTMLTableRowElement {
    const found = Array.from(container.querySelectorAll('tbody tr')).find(
      (tr) => tr.textContent?.includes(name),
    )
    if (!found) {
      throw new Error(`No hay fila de ${name}`)
    }
    return found as HTMLTableRowElement
  }

  it('prender un rol viaja con lo que la pantalla leyó, sin confirmar', async () => {
    await render([ASESORA, ADMINA])
    await click(roleSwitch('Admin'))
    expect(setQueueRole).toHaveBeenCalledWith({
      roleId: 'r-adm',
      inQueue: true,
      expectedInQueue: false,
    })
  })

  it('apagar el único rol con gente pide confirmar; cancelar no escribe', async () => {
    await render([ASESORA, ADMINA])
    await click(roleSwitch('Asesor'))
    expect(document.body.textContent).toContain(
      'Nadie queda en la rueda. Todo contacto del sitio irá al WhatsApp general de la empresa.',
    )
    await click(button('Cancelar'))
    expect(setQueueRole).not.toHaveBeenCalled()

    await click(roleSwitch('Asesor'))
    await click(button('Dejar la rueda vacía'))
    expect(setQueueRole).toHaveBeenCalledWith({
      roleId: 'r-adv',
      inQueue: false,
      expectedInQueue: true,
    })
  })

  it('«Siempre fuera» viaja con la excepción leída', async () => {
    await render([ASESORA, DUENO])
    await click(button('Siempre fuera', personRow('Asesora Uno')))
    expect(setQueuePerson).toHaveBeenCalledWith({
      userId: 'asesora',
      override: 'out',
      expectedOverride: 'role',
    })
  })

  it('un PT409 muestra el mensaje de la base y «Recargar» relee', async () => {
    vi.mocked(setQueueRole).mockResolvedValue({
      error: 'La rueda cambió en otra pestaña',
      conflict: true,
    })
    await render([ASESORA, ADMINA])
    await click(roleSwitch('Admin'))
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      'La rueda cambió en otra pestaña',
    )
    await click(button('Recargar'))
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(container.querySelector('[role="alert"]')).toBeNull()
  })

  it('un admin ve la fila del dueño sin poder cambiarla, y dice por qué', async () => {
    await render([ASESORA, DUENO], 'admin')
    const row = personRow('Dueño Sonda')
    expect(row.textContent).toContain(
      'Sólo el dueño cambia su lugar en la rueda.',
    )
    for (const b of row.querySelectorAll('button')) {
      expect(b.disabled).toBe(true)
    }
  })

  it('quien está fuera sin excepción no está en la tabla; el aviso dice que nadie puede recibir', async () => {
    await render([
      person({
        userId: 'pausada',
        fullName: 'En Pausa',
        isAvailable: false,
        canReceive: false,
      }),
      ADMINA,
    ])
    expect(container.textContent).not.toContain('Admina Fuera')
    expect(
      container.querySelector('[data-testid="cola-web-aviso"]')?.textContent,
    ).toBe(
      'Hay 1 en la rueda, pero ninguno puede recibir turnos ahora: 1 en pausa.',
    )
  })

  it('sin nadie: el aviso y la tabla vacía', async () => {
    await render([ADMINA])
    expect(
      container.querySelector('[data-testid="cola-web-aviso"]')?.textContent,
    ).toBe(
      'Nadie está en la rueda: todo contacto del sitio va al WhatsApp general.',
    )
    expect(container.textContent).toContain(
      'Nadie en la rueda. Prendé un rol o agregá a alguien.',
    )
  })
})
