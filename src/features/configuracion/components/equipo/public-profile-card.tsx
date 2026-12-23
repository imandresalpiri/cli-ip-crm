'use client'

import { useState } from 'react'
import { Loader2, Globe } from 'lucide-react'
import { useConfirm } from '@/components/ui/use-confirm'
import { PublicProfileChecklist } from './public-profile-checklist'
import { PublicProfileFields } from './public-profile-fields'
import {
  joinSpanish,
  missingToAppear,
  missingToPublish,
  publicProfileEditLock,
  type PublicProfileInput,
} from '@/features/configuracion/lib/public-profile'
import type { EquipoActionResult } from '@/features/configuracion/actions/equipo-actions'
import type { Profile } from '@/types/database'

/**
 * Tarjeta «Perfil público del sitio» del `PersonDrawer`, para cualquier rol:
 * el interruptor, la lista de «aparece en el sitio» y los datos públicos.
 * Dueña del estado del interruptor; el checklist y los campos son hijos.
 *
 * El interruptor **no se puede prender** a un asesor sin handle o sin WhatsApp
 * público (se dice qué falta); a otro rol sí: firma guías y no aparece en la
 * página de asesores hasta cargarlos. **Apagar nunca se bloquea.** Un admin no
 * cambia el del dueño (`publicProfileEditLock`, el espejo de la RLS): todo se
 * ve deshabilitado con el motivo. El servidor lo vuelve a decidir
 * (`setPublicProfile`).
 */
export function PublicProfileCard({
  user,
  viewerRole,
  onSetPublicProfile,
  onUpdatePublicProfile,
}: {
  user: Profile
  /** El rol real de quien mira (la RLS usa `get_my_role()`), no la perspectiva. */
  viewerRole: Profile['role']
  onSetPublicProfile: (
    userId: string,
    isPublic: boolean,
  ) => Promise<EquipoActionResult>
  onUpdatePublicProfile: (
    userId: string,
    input: PublicProfileInput,
  ) => Promise<EquipoActionResult>
}) {
  const { confirm, dialog: confirmDialog } = useConfirm()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const lock = publicProfileEditLock(viewerRole, user.role)
  const missing = user.is_public_profile ? [] : missingToPublish(user)
  const cannotTurnOn = missing.length > 0
  const missingToShow = user.is_public_profile ? missingToAppear(user) : []

  async function toggle() {
    const turningOn = !user.is_public_profile
    if (turningOn) {
      const ok = await confirm(
        'Su nombre y foto van a poder mostrarse en el sitio público: como autor de una guía y, con usuario y WhatsApp público, en la página de asesores, como «Asesor».',
        { title: 'Hacer público el perfil', confirmLabel: 'Confirmar' },
      )
      if (!ok) {
        return
      }
    }
    setBusy(true)
    setError(null)
    const res = await onSetPublicProfile(user.id, turningOn)
    setBusy(false)
    if (res.error) {
      setError(res.error)
      return
    }
  }

  return (
    <div className="card space-y-3 p-4">
      {confirmDialog}
      <p className="kicker mb-1 flex items-center gap-1.5">
        <Globe size={13} /> Perfil público del sitio
      </p>
      <label className="flex cursor-pointer items-start gap-2.5 text-[13px]">
        <input
          type="checkbox"
          className="mt-0.5"
          checked={user.is_public_profile}
          onChange={toggle}
          disabled={busy || cannotTurnOn || lock != null}
        />
        <span>
          <strong className="text-(--color-ink)">
            Puede firmar guías del blog
          </strong>{' '}
          con su nombre y foto. Con usuario (handle) y WhatsApp público
          cargados, además aparece en la página de asesores del sitio, siempre
          como «Asesor»: es el mismo interruptor a propósito.
        </span>
      </label>
      {lock != null && (
        <p className="text-xs text-(--color-copper-ink)">{lock}</p>
      )}
      {lock == null && cannotTurnOn && (
        <p className="text-xs text-(--color-copper-ink)">
          Todavía no se puede activar: falta cargar {joinSpanish(missing)}.
          Completá los datos públicos de abajo y guardalos.
        </p>
      )}
      {missingToShow.length > 0 && (
        <p className="text-xs text-(--color-copper-ink)">
          Ya puede firmar guías. No aparece en la página de asesores hasta tener{' '}
          {joinSpanish(missingToShow)}.
        </p>
      )}
      {user.public_whatsapp == null && (
        <p className="text-xs text-(--color-ink-soft)">
          El WhatsApp también lo puede cargar la propia persona desde su perfil
          (<strong>/perfil</strong>, «Redes y contacto»): es el mismo número.
        </p>
      )}
      {busy && (
        <Loader2 size={13} className="animate-spin text-(--color-ink-faint)" />
      )}
      {error && (
        <p role="alert" className="text-xs text-(--color-rust-ink)">
          {error}
        </p>
      )}

      <PublicProfileChecklist user={user} />

      <PublicProfileFields
        key={user.id}
        user={user}
        onSave={onUpdatePublicProfile}
        disabled={lock != null}
      />
    </div>
  )
}
