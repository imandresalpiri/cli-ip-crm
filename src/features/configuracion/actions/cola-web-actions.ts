'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { conflictFlag } from '@/lib/db-conflict'
import {
  isEnabledFromOverride,
  type QueueOverride,
} from '@/features/configuracion/lib/web-queue'

/**
 * Quién recibe los contactos del sitio, desde `/configuracion/cola-web`: marcar un rol y la excepción de
 * una persona.
 *
 * Acá no hay ninguna regla: `set_web_queue_role` / `set_web_queue_person` piden dueño o admin (`42501`),
 * no dejan que un admin cambie al dueño (`42501`), rechazan un rol o una persona que ya no está
 * (`23503`) y levantan `PT409` si lo que la pantalla leyó ya cambió. Si ya está como se pide, no
 * escriben ni anotan. Su mensaje llega tal cual a la pantalla.
 */
export interface ColaWebActionResult {
  ok?: boolean
  error?: string
  /** El error es el conflicto de edición concurrente (PT409): ofrecer «Recargar». */
  conflict?: boolean
}

const PATH = '/configuracion/cola-web'

export async function setQueueRole(input: {
  roleId: string
  inQueue: boolean
  /** Lo que la pantalla leyó. */
  expectedInQueue: boolean
}): Promise<ColaWebActionResult> {
  const supabase = await createClient()
  const { error } = await supabase.rpc('set_web_queue_role', {
    p_role_id: input.roleId,
    p_in_queue: input.inQueue,
    p_expected_in_queue: input.expectedInQueue,
  })
  if (error) {
    return { error: error.message, ...conflictFlag(error) }
  }
  revalidatePath(PATH)
  return { ok: true }
}

export async function setQueuePerson(input: {
  userId: string
  override: QueueOverride
  /** Lo que la pantalla leyó. */
  expectedOverride: QueueOverride
}): Promise<ColaWebActionResult> {
  const supabase = await createClient()
  const { error } = await supabase.rpc('set_web_queue_person', {
    p_user_id: input.userId,
    // `null` = «Según su rol»: la RPC lo recibe tal cual (el tipo generado no lo dice).
    p_is_enabled: isEnabledFromOverride(input.override) as boolean,
    p_expected_is_enabled: isEnabledFromOverride(
      input.expectedOverride,
    ) as boolean,
  })
  if (error) {
    return { error: error.message, ...conflictFlag(error) }
  }
  revalidatePath(PATH)
  return { ok: true }
}
