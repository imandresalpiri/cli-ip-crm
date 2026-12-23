'use client'

import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Field } from '@/components/ui/ui'
import { Modal } from '@/components/ui/modal'
import type { LeadSafe } from '@/types/database'
import type { ActionResult } from '@/features/vehiculos/types'

/** «Agregar interesado»: un lead (entre los que aún no lo son) y una nota opcional. */
export function AddInterestModal({
  open,
  onClose,
  candidates,
  onAdd,
}: {
  open: boolean
  onClose: () => void
  candidates: LeadSafe[]
  onAdd: (leadId: string, note: string | null) => Promise<ActionResult>
}) {
  const [busy, setBusy] = useState(false)
  const [selectedLead, setSelectedLead] = useState('')
  const [note, setNote] = useState('')

  function close() {
    setSelectedLead('')
    setNote('')
    onClose()
  }

  async function handleAdd() {
    if (!selectedLead) {
      return
    }
    setBusy(true)
    const res = await onAdd(selectedLead, note || null)
    setBusy(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Interés registrado')
    close()
  }

  return (
    <Modal open={open} onClose={close} title="Agregar interesado" size="sm">
      <div className="space-y-3">
        <Field label="Lead">
          <select
            className="select"
            value={selectedLead}
            onChange={(e) => setSelectedLead(e.target.value)}
            autoFocus
          >
            <option value="">Seleccionar…</option>
            {candidates.map((l) => (
              <option key={l.id} value={l.id}>
                {l.full_name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Nota (opcional)">
          <input
            className="input"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="¿Por qué está interesado?"
          />
        </Field>
        <div className="flex gap-2 border-t border-(--color-line) pt-3">
          <button
            type="button"
            onClick={handleAdd}
            disabled={busy || !selectedLead}
            className="btn btn-copper btn-sm"
          >
            {busy && <Loader2 size={13} className="animate-spin" />} Agregar
          </button>
          <button
            type="button"
            onClick={close}
            className="btn btn-ghost btn-sm"
          >
            Cancelar
          </button>
        </div>
      </div>
    </Modal>
  )
}
