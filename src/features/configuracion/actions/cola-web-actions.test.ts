import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { setQueuePerson, setQueueRole } from './cola-web-actions'

function rpc(result: { error: { code?: string; message: string } | null }) {
  const fn = vi.fn(() => Promise.resolve({ data: null, ...result }))
  vi.mocked(createClient).mockResolvedValue({
    rpc: fn,
  } as unknown as Awaited<ReturnType<typeof createClient>>)
  return fn
}

describe('setQueueRole', () => {
  beforeEach(() => vi.clearAllMocks())

  it('llama a set_web_queue_role con lo que la pantalla leyó y revalida cola-web', async () => {
    const fn = rpc({ error: null })
    const res = await setQueueRole({
      roleId: 'r1',
      inQueue: true,
      expectedInQueue: false,
    })
    expect(res).toEqual({ ok: true })
    expect(fn).toHaveBeenCalledWith('set_web_queue_role', {
      p_role_id: 'r1',
      p_in_queue: true,
      p_expected_in_queue: false,
    })
    expect(revalidatePath).toHaveBeenCalledWith('/configuracion/cola-web')
  })

  it('PT409 se marca como conflicto para ofrecer «Recargar», sin revalidar', async () => {
    rpc({
      error: { code: 'PT409', message: 'La rueda cambió en otra pestaña' },
    })
    const res = await setQueueRole({
      roleId: 'r1',
      inQueue: false,
      expectedInQueue: true,
    })
    expect(res).toEqual({
      error: 'La rueda cambió en otra pestaña',
      conflict: true,
    })
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it('el mensaje de la base llega tal cual', async () => {
    rpc({
      error: {
        code: '42501',
        message:
          'Sólo el dueño o un admin deciden quién está en la rueda de contactos web.',
      },
    })
    const res = await setQueueRole({
      roleId: 'r1',
      inQueue: true,
      expectedInQueue: false,
    })
    expect(res).toEqual({
      error:
        'Sólo el dueño o un admin deciden quién está en la rueda de contactos web.',
    })
  })
})

describe('setQueuePerson', () => {
  beforeEach(() => vi.clearAllMocks())

  it('«Según su rol» viaja como null; «Siempre dentro» / «Siempre fuera», como true / false', async () => {
    const fn = rpc({ error: null })
    await setQueuePerson({
      userId: 'u1',
      override: 'role',
      expectedOverride: 'out',
    })
    expect(fn).toHaveBeenLastCalledWith('set_web_queue_person', {
      p_user_id: 'u1',
      p_is_enabled: null,
      p_expected_is_enabled: false,
    })
    await setQueuePerson({
      userId: 'u1',
      override: 'in',
      expectedOverride: 'role',
    })
    expect(fn).toHaveBeenLastCalledWith('set_web_queue_person', {
      p_user_id: 'u1',
      p_is_enabled: true,
      p_expected_is_enabled: null,
    })
    expect(revalidatePath).toHaveBeenCalledWith('/configuracion/cola-web')
  })

  it('un admin sobre el dueño: el 42501 de la base, sin revalidar', async () => {
    rpc({
      error: {
        code: '42501',
        message: 'Sólo el dueño cambia su lugar en la rueda.',
      },
    })
    const res = await setQueuePerson({
      userId: 'owner',
      override: 'in',
      expectedOverride: 'role',
    })
    expect(res).toEqual({ error: 'Sólo el dueño cambia su lugar en la rueda.' })
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it('PT409 se marca como conflicto', async () => {
    rpc({ error: { code: 'PT409', message: 'cambió' } })
    const res = await setQueuePerson({
      userId: 'u1',
      override: 'out',
      expectedOverride: 'role',
    })
    expect(res).toEqual({ error: 'cambió', conflict: true })
  })
})
