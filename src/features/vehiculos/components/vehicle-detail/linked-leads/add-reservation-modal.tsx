'use client'

import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Field } from '@/components/ui/ui'
import { Modal } from '@/components/ui/modal'
import type { LeadSafe } from '@/types/database'
import type { ActionResult } from '@/features/vehiculos/types'

/** «Nueva reserva»: lead, anticipo, método, referencia y notas. */
export function AddReservationModal({
  open,
  onClose,
  leads,
  onCreate,
}: {
  open: boolean
  onClose: () => void
  leads: LeadSafe[]
  onCreate: (fd: FormData) => Promise<ActionResult>
}) {
  const [busy, setBusy] = useState(false)

  async function submit(fd: FormData) {
    setBusy(true)
    const res = await onCreate(fd)
    setBusy(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Reserva registrada')
    onClose()
  }

  return (
    <Modal open={open} onClose={onClose} title="Nueva reserva">
      <form action={submit} className="space-y-3">
        <Field label="Lead *">
          <select name="lead_id" required className="select" autoFocus>
            <option value="">Seleccionar…</option>
            {leads.map((l) => (
              <option key={l.id} value={l.id}>
                {l.full_name}
              </option>
            ))}
          </select>
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Anticipo USD">
            <input
              name="deposit_usd"
              type="number"
              step="0.01"
              className="input"
            />
          </Field>
          <Field label="Anticipo BOB">
            <input
              name="deposit_bob"
              type="number"
              step="0.01"
              className="input"
            />
          </Field>
          <Field label="Método">
            <select name="method" className="select" defaultValue="cash">
              <option value="cash">Efectivo</option>
              <option value="transfer">Transferencia</option>
              <option value="card">Tarjeta</option>
              <option value="check">Cheque</option>
              <option value="other">Otro</option>
            </select>
          </Field>
          <Field label="Referencia">
            <input name="reference" className="input" />
          </Field>
        </div>
        <Field label="Notas">
          <input name="notes" className="input" />
        </Field>
        <div className="flex gap-2 border-t border-(--color-line) pt-3">
          <button
            type="submit"
            disabled={busy}
            className="btn btn-copper btn-sm"
          >
            {busy && <Loader2 size={13} className="animate-spin" />} Registrar
            reserva
          </button>
          <button
            type="button"
            onClick={onClose}
            className="btn btn-ghost btn-sm"
          >
            Cancelar
          </button>
        </div>
      </form>
    </Modal>
  )
}
