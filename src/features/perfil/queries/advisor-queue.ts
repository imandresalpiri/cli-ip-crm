import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { readWithRetry } from '@/lib/supabase/read-retry'

export interface MyQueueStatus {
  /** Está en la rueda de contactos del sitio, sea cual sea su rol (`web_queue_membership()`). */
  inQueue: boolean
  /** `web_advisor_queue.is_available`; sin fila, disponible (el default de la columna). */
  isAvailable: boolean
}

/**
 * El lugar de la persona en la rueda de contactos del sitio, para la tarjeta de disponibilidad de
 * `/perfil` y el aviso de pausa del chrome. La regla es la de la base (`web_queue_membership()`,
 * 20261223121000): una excepción a mano o un rol marcado, base o adicional.
 *
 * `null` = no se pudo leer (queda en el log con `[supabase-read]`): quien llama no muestra ni la tarjeta
 * ni el aviso, pero tampoco lo toma por «fuera de la rueda». Sin fila (no debería pasar: toda persona la
 * tiene), también `null`.
 */
export async function getMyQueueStatus(
  userId: string,
): Promise<MyQueueStatus | null> {
  const supabase = await createClient()
  try {
    const row = await readWithRetry('perfil: lugar en la rueda web', () =>
      supabase
        .rpc('web_queue_membership', { p_user_id: userId })
        .maybeSingle<{ is_member: boolean; is_available: boolean }>(),
    )
    if (!row) {
      return null
    }
    return { inQueue: row.is_member, isAvailable: row.is_available }
  } catch (error) {
    console.error('[perfil] no se pudo leer el lugar en la rueda web', error)
    return null
  }
}
