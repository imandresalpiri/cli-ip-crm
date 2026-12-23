'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Archive, ArchiveRestore, Pencil, Trash2 } from 'lucide-react'
import { toastError } from '@/lib/toast-error'
import { DetailMenu, type DetailMenuItem } from '@/components/detail-page'
import { useConfirm } from '@/components/ui/use-confirm'
import { QuoteButton } from '@/components/ui/quote-button'
import { useFichaReturnTo } from '@/hooks/use-return-to'
import {
  deleteDealerVehicle,
  setDealerVehicleActive,
} from '@/features/catalogo/actions/dealer-vehicles'
import { dealerQuoteHref } from '@/features/catalogo/lib/quote-links'
import {
  DEALER_PRICE_CONDITIONS,
  dealerHasBothPrices,
} from '@/features/catalogo/lib/dealer-prices'
import { useVehicleEditor } from '@/features/catalogo/components/vehicle-detail/editor-context'
import type { DealerVehicle } from '@/types/database'

/**
 * Cotizar y el ☰ (Editar, Archivar o Desarchivar, Borrar) de la cabecera de la ficha dealer. El menú sólo existe para dueño y
 * admin (`canManage`, de la perspectiva); el asesor ve «Cotizar». La RLS es la que manda: esto es UX.
 *
 * Con los dos precios hay un «Cotizar» por condición (D5); archivada no ofrece ninguno. Borrar con cotizaciones lo frena la
 * action y su mensaje queda bajo los botones.
 */
export function DealerHeaderActions({
  vehicle: v,
  quoteReady,
  canManage,
}: {
  vehicle: DealerVehicle
  quoteReady: boolean
  canManage: boolean
}) {
  const router = useRouter()
  const returnTo = useFichaReturnTo()
  const editor = useVehicleEditor()
  const { confirm, dialog } = useConfirm()
  const [busy, setBusy] = useState(false)
  // El mensaje del borrado frenado por una cotización; es de esta ficha.
  const [blocked, setBlocked] = useState<{
    id: string
    message: string
  } | null>(null)
  const blockedMessage = blocked && blocked.id === v.id ? blocked.message : null

  async function toggleActive(active: boolean) {
    if (busy) {
      return
    }
    setBusy(true)
    const res = await setDealerVehicleActive(v.id, active)
    setBusy(false)
    if ('error' in res) {
      toastError(res.error)
      return
    }
    setBlocked(null)
    toast.success(active ? 'Ficha desarchivada' : 'Ficha archivada')
  }

  async function remove() {
    if (busy) {
      return
    }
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
    router.replace('/vehiculos?origen=dealer')
  }

  const items: DetailMenuItem[] = canManage
    ? [
        ...(editor
          ? [
              {
                key: 'edit',
                label: 'Editar',
                icon: <Pencil size={14} />,
                onSelect: editor.open,
              },
            ]
          : []),
        {
          key: 'archive',
          label: v.is_active ? 'Archivar' : 'Desarchivar',
          icon: v.is_active ? (
            <Archive size={14} />
          ) : (
            <ArchiveRestore size={14} />
          ),
          onSelect: () => void toggleActive(!v.is_active),
        },
        {
          key: 'delete',
          label: 'Borrar',
          icon: <Trash2 size={14} />,
          tone: 'danger' as const,
          onSelect: () => void remove(),
        },
      ]
    : []

  return (
    <>
      {v.is_active &&
        // Con los dos precios el asesor elige desde acá cuál entra al cotizador (D5);
        // con uno o ninguno, el «Cotizar» de siempre.
        (dealerHasBothPrices(v) ? (
          DEALER_PRICE_CONDITIONS.map((condition) => (
            <div key={condition} className="w-44">
              <QuoteButton
                href={dealerQuoteHref(v, returnTo, condition)}
                ready={quoteReady}
                label={
                  condition === 'new'
                    ? 'Cotizar a precio nuevo'
                    : 'Cotizar a precio usado'
                }
              />
            </div>
          ))
        ) : (
          <div className="w-44">
            <QuoteButton
              href={dealerQuoteHref(v, returnTo)}
              ready={quoteReady}
            />
          </div>
        ))}
      <DetailMenu items={items} />
      {blockedMessage && (
        <p
          role="alert"
          data-testid="dealer-delete-blocked"
          className="w-full rounded border border-(--color-rust)/40 bg-(--color-rust)/5 px-3 py-2 text-left text-xs text-(--color-rust-ink)"
        >
          {blockedMessage}
        </p>
      )}
      {dialog}
    </>
  )
}
