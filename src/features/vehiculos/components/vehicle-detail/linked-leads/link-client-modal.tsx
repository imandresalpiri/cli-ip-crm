'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { Modal } from '@/components/ui/modal'
import type { LeadSafe } from '@/types/database'
import type { ActionResult } from '@/features/vehiculos/types'

/** «Vincular cliente» (o «Cambiar cliente»): se elige un lead de los que quien mira puede ver. */
export function LinkClientModal({
  open,
  onClose,
  leads,
  hasClient,
  onLink,
}: {
  open: boolean
  onClose: () => void
  leads: LeadSafe[]
  hasClient: boolean
  onLink: (leadId: string, notes: string | null) => Promise<ActionResult>
}) {
  const [busy, setBusy] = useState(false)

  async function link(id: string) {
    setBusy(true)
    const res = await onLink(id, null)
    setBusy(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Cliente vinculado')
    onClose()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={hasClient ? 'Cambiar cliente' : 'Vincular cliente'}
      size="sm"
    >
      <div className="max-h-64 overflow-y-auto">
        {leads.length === 0 ? (
          <p className="px-2 py-3 text-sm text-(--color-ink-faint)">
            No tienes leads accesibles para vincular.
          </p>
        ) : (
          leads.map((l) => (
            <button
              key={l.id}
              onClick={() => link(l.id)}
              disabled={busy}
              className="flex w-full items-center justify-between rounded px-2 py-2.5 text-left text-sm hover:bg-(--color-surface-2)"
            >
              {l.full_name}
              <span className="text-xs text-(--color-ink-faint)">
                {l.type === 'client' ? 'Cliente' : 'Prospecto'}
              </span>
            </button>
          ))
        )}
      </div>
    </Modal>
  )
}
