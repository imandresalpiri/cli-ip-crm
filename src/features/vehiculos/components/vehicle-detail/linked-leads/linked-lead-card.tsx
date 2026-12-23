'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Loader2, Trash2, Unlink } from 'lucide-react'
import { toast } from 'sonner'
import { toastError } from '@/lib/toast-error'
import { useConfirm } from '@/components/ui/use-confirm'
import { fmtBob, fmtUsd } from '@/lib/utils'
import {
  LINKED_TAG_LABEL,
  type LinkedLead,
  type LinkedTag,
} from '@/features/vehiculos/lib/linked-leads'
import type { ActionResult } from '@/features/vehiculos/types'

const TAG_CLASS: Record<LinkedTag, string> = {
  client: 'badge badge-pine',
  reserved: 'badge badge-pine',
  'reservation-pending': 'badge',
  interested: 'badge',
}

export interface LinkedLeadHandlers {
  onUnlink: (notes: string | null) => Promise<ActionResult>
  onRemoveInterest: (interestId: string) => Promise<ActionResult>
  onConfirmReservation: (reservationId: string) => Promise<ActionResult>
  onReleaseReservation: (reservationId: string) => Promise<ActionResult>
  onNotifyWin: (
    reservationId: string,
    note: string | null,
  ) => Promise<ActionResult>
}

/**
 * Una tarjeta chica por lead vinculado al vehículo: su nombre (que abre el lead a quien puede verlo), sus etiquetas y, debajo,
 * cada acción de siempre con sus mismos permisos: desvincular al cliente, quitar un interés, y confirmar, liberar o reportar
 * una reserva pendiente.
 */
export function LinkedLeadCard({
  lead,
  handlers,
  canUnlink,
  isOwner,
  isAdminOrOwner,
  currentUserId,
}: {
  lead: LinkedLead
  handlers: LinkedLeadHandlers
  canUnlink: boolean
  isOwner: boolean
  isAdminOrOwner: boolean
  currentUserId: string
}) {
  const [busy, setBusy] = useState<string | null>(null)
  const [reportingWin, setReportingWin] = useState<string | null>(null)
  const [winNote, setWinNote] = useState('')
  const { confirm, dialog } = useConfirm()

  async function run(
    key: string,
    action: () => Promise<ActionResult>,
    success: string,
  ): Promise<boolean> {
    setBusy(key)
    const res = await action()
    setBusy(null)
    if (res.error) {
      toastError(res.error)
      return false
    }
    toast.success(success)
    return true
  }

  async function unlink() {
    if (!(await confirm('¿Desvincular este cliente del vehículo?'))) {
      return
    }
    await run('unlink', () => handlers.onUnlink(null), 'Cliente desvinculado')
  }

  async function confirmReservation(id: string) {
    if (
      !(await confirm(
        "¿Confirmar esta reserva? Las demás pendientes de este vehículo pasarán a 'No ganó'.",
      ))
    ) {
      return
    }
    await run(
      id,
      () => handlers.onConfirmReservation(id),
      'Reserva confirmada — vehículo asignado al ganador',
    )
  }

  async function releaseReservation(id: string) {
    if (!(await confirm('¿Liberar esta reserva?'))) {
      return
    }
    await run(id, () => handlers.onReleaseReservation(id), 'Reserva liberada')
  }

  async function notifyWin(id: string) {
    const ok = await run(
      `${id}_win`,
      () => handlers.onNotifyWin(id, winNote || null),
      'Reporte enviado — en espera de confirmación del dueño',
    )
    if (ok) {
      setReportingWin(null)
      setWinNote('')
    }
  }

  const isClient = lead.tags.includes('client')

  return (
    <li
      data-testid="linked-lead"
      data-lead-id={lead.leadId}
      className="min-w-0 rounded-lg border border-(--color-line) bg-(--color-surface-2) p-3"
    >
      {dialog}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {lead.canOpen ? (
          <Link
            href={`/leads/${lead.leadId}`}
            className="min-w-0 max-w-full truncate text-sm font-semibold hover:underline"
            title={lead.name}
          >
            {lead.name}
          </Link>
        ) : (
          <span className="min-w-0 max-w-full truncate text-sm font-semibold">
            {lead.name}
          </span>
        )}
        {lead.tags.map((t) => (
          <span key={t} className={TAG_CLASS[t]}>
            {LINKED_TAG_LABEL[t]}
          </span>
        ))}
      </div>

      {lead.interests.map((i) => (
        <div
          key={i.id}
          className="mt-1.5 flex items-center justify-between gap-2 text-xs text-(--color-ink-faint)"
        >
          <span className="min-w-0 break-words">{i.note ?? 'Interesado'}</span>
          <button
            type="button"
            onClick={() =>
              void run(
                i.id,
                () => handlers.onRemoveInterest(i.id),
                'Interés eliminado',
              )
            }
            disabled={busy !== null}
            className="shrink-0 hover:text-(--color-rust)"
            title="Quitar interés"
            aria-label="Quitar interés"
          >
            <Trash2 size={13} />
          </button>
        </div>
      ))}

      {lead.reservations.map((r) => {
        const isOwnReservation = r.advisor_id === currentUserId
        const canRelease =
          r.status === 'pending' && (isAdminOrOwner || isOwnReservation)
        const canConfirm = r.status === 'pending' && isOwner
        const canReportWin =
          r.status === 'pending' &&
          isOwnReservation &&
          !r.win_reported_at &&
          !isAdminOrOwner
        return (
          <div key={r.id} className="mt-2 border-t border-(--color-line) pt-2">
            {r.win_reported_at && r.status === 'pending' && (
              <p className="mb-1 rounded bg-(--color-copper)/15 px-2 py-0.5 text-xs font-medium text-(--color-copper-ink)">
                Reportada como ganada — pendiente de confirmación
              </p>
            )}
            {(r.deposit_amount_usd || r.deposit_amount_bob) && (
              <p className="text-xs text-(--color-ink-soft)">
                Anticipo:{' '}
                {r.deposit_amount_usd ? fmtUsd(r.deposit_amount_usd) : ''}
                {r.deposit_amount_usd && r.deposit_amount_bob ? ' / ' : ''}
                {r.deposit_amount_bob ? fmtBob(r.deposit_amount_bob) : ''}
              </p>
            )}
            {r.notes && (
              <p className="text-xs text-(--color-ink-faint)">{r.notes}</p>
            )}
            {(canConfirm || canRelease || canReportWin) && (
              <div className="mt-1.5 space-y-2">
                <div className="flex flex-wrap gap-2">
                  {canConfirm && (
                    <button
                      type="button"
                      onClick={() => void confirmReservation(r.id)}
                      disabled={busy !== null}
                      className="btn btn-copper btn-sm text-xs"
                    >
                      {busy === r.id && (
                        <Loader2 size={12} className="animate-spin" />
                      )}
                      Confirmar ganador
                    </button>
                  )}
                  {canReportWin && reportingWin !== r.id && (
                    <button
                      type="button"
                      onClick={() => setReportingWin(r.id)}
                      className="btn btn-ghost btn-sm text-xs"
                    >
                      Reportar que gané
                    </button>
                  )}
                  {canRelease && (
                    <button
                      type="button"
                      onClick={() => void releaseReservation(r.id)}
                      disabled={busy !== null}
                      className="btn btn-ghost btn-sm text-xs text-(--color-rust)"
                    >
                      Liberar
                    </button>
                  )}
                </div>
                {reportingWin === r.id && (
                  <div className="space-y-2">
                    <input
                      type="text"
                      className="input text-xs"
                      placeholder="Nota opcional (número de oferta, etc.)"
                      value={winNote}
                      onChange={(e) => setWinNote(e.target.value)}
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => void notifyWin(r.id)}
                        disabled={busy !== null}
                        className="btn btn-copper btn-sm text-xs"
                      >
                        {busy === `${r.id}_win` && (
                          <Loader2 size={12} className="animate-spin" />
                        )}
                        Enviar reporte
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setReportingWin(null)
                          setWinNote('')
                        }}
                        className="btn btn-ghost btn-sm text-xs"
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )
      })}

      {isClient && canUnlink && (
        <div className="mt-2 border-t border-(--color-line) pt-2">
          <button
            type="button"
            onClick={() => void unlink()}
            disabled={busy !== null}
            className="btn btn-ghost btn-sm text-xs text-(--color-rust)"
          >
            <Unlink size={13} /> Desvincular cliente
          </button>
        </div>
      )}
    </li>
  )
}
