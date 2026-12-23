'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getSessionUser } from '@/lib/supabase/claims'

/**
 * Switch de disponibilidad en la rueda de contactos web (`/perfil` y el aviso de
 * pausa), para quien esté en ella sea cual sea su rol. La policy
 * `web_advisor_queue: asesor cambia su disponibilidad` acota el `UPDATE` a
 * `advisor_id = auth.uid()` y el permiso de columna a `is_available` — acá
 * alcanza con no aceptar otro id por parámetro.
 *
 * Si el `UPDATE` no afecta ninguna fila (la persona no tiene fila en
 * `web_advisor_queue` — no debería pasar, `web_advisor_queue_sync()` la crea
 * sola para todo perfil, pero no es un caso a esconder) se devuelve error en
 * vez de mentir que se guardó.
 */
export async function updateAvailability(isAvailable: boolean) {
  const supabase = await createClient()
  const user = await getSessionUser(supabase)
  if (!user) {
    return { error: 'No autenticado' }
  }

  const { data, error } = await supabase
    .from('web_advisor_queue')
    .update({ is_available: isAvailable })
    .eq('advisor_id', user.id)
    .select('advisor_id')

  if (error) {
    return { error: error.message }
  }
  if (!data || data.length === 0) {
    return {
      error:
        'No tenés lugar en la rueda de contactos web. Pedile a un admin que te sume.',
    }
  }

  revalidatePath('/perfil')
  return { ok: true }
}
