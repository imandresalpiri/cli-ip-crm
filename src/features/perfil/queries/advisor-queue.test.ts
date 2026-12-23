import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))

import { createClient } from '@/lib/supabase/server'
import { getMyQueueStatus } from './advisor-queue'

/**
 * La tarjeta de disponibilidad y el aviso de pausa siguen a la regla de la base
 * (`web_queue_membership`), no al rol: un admin en la rueda los ve. Un error al leer
 * no se toma por «fuera de la rueda».
 */

type Result = {
  data: unknown
  error: { code?: string; message: string } | null
  status: number
}

function client(result: Result) {
  const maybeSingle = vi.fn(() => Promise.resolve(result))
  const rpc = vi.fn(() => ({ maybeSingle }))
  vi.mocked(createClient).mockResolvedValue({
    rpc,
  } as unknown as Awaited<ReturnType<typeof createClient>>)
  return rpc
}

describe('getMyQueueStatus', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => vi.restoreAllMocks())

  it('pregunta a web_queue_membership por la persona y devuelve su lugar y su pausa', async () => {
    const rpc = client({
      data: { user_id: 'u1', is_member: true, is_available: false },
      error: null,
      status: 200,
    })
    expect(await getMyQueueStatus('u1')).toEqual({
      inQueue: true,
      isAvailable: false,
    })
    expect(rpc).toHaveBeenCalledWith('web_queue_membership', {
      p_user_id: 'u1',
    })
  })

  it('fuera de la rueda: inQueue false', async () => {
    client({
      data: { user_id: 'u1', is_member: false, is_available: true },
      error: null,
      status: 200,
    })
    expect(await getMyQueueStatus('u1')).toEqual({
      inQueue: false,
      isAvailable: true,
    })
  })

  it('un error al leer es null (no se muestra nada), y queda en el log', async () => {
    client({
      data: null,
      error: { code: '42501', message: 'permission denied' },
      status: 403,
    })
    expect(await getMyQueueStatus('u1')).toBeNull()
    expect(console.error).toHaveBeenCalled()
  })
})
