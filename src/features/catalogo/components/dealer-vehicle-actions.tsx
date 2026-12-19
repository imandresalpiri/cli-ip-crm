'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { toastError } from '@/lib/toast-error'
import { Archive, ArchiveRestore, Loader2, Pencil, Trash2 } from 'lucide-react'
import { useConfirm } from '@/components/ui/use-confirm'
import { QuoteButton } from '@/components/ui/quote-button'
import { useCurrentReturnTo } from '@/hooks/use-return-to'
import {
  deleteDealerVehicle,
  setDealerVehicleActive,
} from '@/features/catalogo/actions/dealer-vehicles'
import { dealerQuoteHref } from '@/features/catalogo/lib/quote-links'
import {
  DEALER_PRICE_CONDITIONS,
  dealerHasBothPrices,
} from '@/features/catalogo/lib/dealer-prices'
import type { DealerVehicle } from '@/types/database'

/**
 * Lo que se puede hacer con una ficha dealer: el pie del drawer y la cabecera de su página.
 *
 * Dueño y admin (`canManage`, de la perspectiva) ven Editar, Archivar y Borrar; el asesor, sólo «Cotizar». La RLS es la que
 * manda: esto es UX.
 */
export function DealerVehicleActions({
  vehicle: v,
  quoteReady,
  canManage,
  onEdit,
  onChanged,
  onDeleted,
}: {
  vehicle: DealerVehicle
  quoteReady?: boolean | undefined
  canManage?: boolean | undefined
  onEdit?: (() => void) | undefined
  /** Tras archivar o desarchivar, para lo que la revalidación de la action no alcanza (la lista del navegador). */
  onChanged?: (() => void) | undefined
  /** Tras borrar: a dónde se va lo decide quien la muestra. */
  onDeleted: (id: string) => void
}) {
  const returnTo = useCurrentReturnTo()
  const { confirm, dialog } = useConfirm()
  const [busy, setBusy] = useState(false)
  // El mensaje del borrado frenado por una cotización; es de esta ficha.
  const [blocked, setBlocked] = useState<{
    id: string
    message: string
  } | null>(null)
  const blockedMessage = blocked && blocked.id === v.id ? blocked.message : null

  async function toggleActive(active: boolean) {
    setBusy(true)
    const res = await setDealerVehicleActive(v.id, active)
    setBusy(false)
    if ('error' in res) {
      toastError(res.error)
      return
    }
    setBlocked(null)
    toast.success(active ? 'Ficha desarchivada' : 'Ficha archivada')
    onChanged?.()
  }

  async function remove() {
    const ok = await confirm(
      `Se borra la ficha «${v.title}» con sus fotos. No se puede deshacer.`,
      { title: 'Borrar ficha', confirmLabel: 'Borrar' },
    )
    if (!ok) {
      return
    }
    setBusy(true)
    const res = await deleteDealerVehicle(v.id)
    setBusy(false)
    if ('error' in res) {
      if (res.blocked) {
        setBlocked({ id: v.id, message: res.error })
      } else {
        toastError(res.error)
      }
      return
    }
    toast.success('Ficha borrada')
    onDeleted(v.id)
  }

  return (
    <div className="space-y-1.5">
      {v.is_active ? (
        // Con los dos precios el asesor elige desde acá cuál entra al cotizador (D5);
        // con uno o ninguno, el «Cotizar» de siempre.
        dealerHasBothPrices(v) ? (
          <div className="grid gap-1.5 sm:grid-cols-2">
            {DEALER_PRICE_CONDITIONS.map((condition) => (
              <QuoteButton
                key={condition}
                href={dealerQuoteHref(v, returnTo, condition)}
                ready={quoteReady ?? false}
                label={
                  condition === 'new'
                    ? 'Cotizar a precio nuevo'
                    : 'Cotizar a precio usado'
                }
              />
            ))}
          </div>
        ) : (
          <QuoteButton
            href={dealerQuoteHref(v, returnTo)}
            ready={quoteReady ?? false}
          />
        )
      ) : (
        <p className="text-center text-xs text-(--color-ink-faint)">
          Esta ficha está archivada: no se ofrece para cotizar.
          {canManage && ' Desarchivala para usarla.'}
        </p>
      )}

      {blockedMessage && (
        <p
          role="alert"
          data-testid="dealer-delete-blocked"
          className="rounded border border-(--color-rust)/40 bg-(--color-rust)/5 px-3 py-2 text-xs text-(--color-rust-ink)"
        >
          {blockedMessage}
        </p>
      )}

      {canManage && (
        <div className="flex flex-wrap items-center justify-center gap-1.5">
          {onEdit && (
            <button
              type="button"
              onClick={onEdit}
              disabled={busy}
              className="btn btn-secondary btn-sm gap-1"
            >
              <Pencil size={13} /> Editar
            </button>
          )}
          <button
            type="button"
            onClick={() => void toggleActive(!v.is_active)}
            disabled={busy}
            className="btn btn-secondary btn-sm gap-1"
          >
            {busy ? (
              <Loader2 size={13} className="animate-spin" />
            ) : v.is_active ? (
              <Archive size={13} />
            ) : (
              <ArchiveRestore size={13} />
            )}
            {v.is_active ? 'Archivar' : 'Desarchivar'}
          </button>
          <button
            type="button"
            onClick={() => void remove()}
            disabled={busy}
            className="btn btn-ghost btn-sm gap-1 text-(--color-rust-ink)"
          >
            <Trash2 size={13} /> Borrar
          </button>
        </div>
      )}
      {dialog}
    </div>
  )
}
