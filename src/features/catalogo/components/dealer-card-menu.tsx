'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { toastError } from '@/lib/toast-error'
import { CardMenu } from '@/components/ui/vehicle-card/card-menu'
import {
  buildCardMenuEntries,
  type CardMenuKey,
} from '@/components/ui/vehicle-card/menu-entries'
import { setDealerVehicleActive } from '@/features/catalogo/actions/dealer-vehicles'
import { fetchDealerVehicleDetail } from '@/features/catalogo/queries/dealer-vehicles.client'
import { dealerQuoteHref } from '@/features/catalogo/lib/quote-links'
import {
  DEALER_PRICE_CONDITIONS,
  dealerHasBothPrices,
} from '@/features/catalogo/lib/dealer-prices'
import { DealerVehicleModal } from '@/features/catalogo/components/dealer-vehicle-modal'
import type {
  DealerVehicleDetail,
  DealerVehicleRow,
} from '@/features/catalogo/types'

/**
 * El ☰ de la tarjeta dealer: Cotizar (uno por condición si tiene los dos precios; ninguno si está archivada), Ver ficha, Editar
 * y Archivar o Desarchivar (sólo dueño y admin). Una ficha dealer no sale al sitio ni va a la papelera. Editar pide la ficha
 * entera con sus fotos al abrir, para esa tarjeta sola. La lista se pide desde el browser: cada cambio avisa con `onChanged`.
 */
export function DealerCardMenu({
  vehicle: v,
  href,
  returnTo,
  quoteReady,
  canManage,
  onChanged,
}: {
  vehicle: DealerVehicleRow
  href: string
  returnTo: string
  quoteReady: boolean
  canManage: boolean
  onChanged: () => void
}) {
  const [editing, setEditing] = useState<DealerVehicleDetail | null>(null)
  const [busy, setBusy] = useState(false)

  const quoteOptions: { key: CardMenuKey; label: string; href: string }[] =
    !v.is_active
      ? []
      : dealerHasBothPrices(v)
        ? DEALER_PRICE_CONDITIONS.map((condition) => ({
            key: condition === 'new' ? 'quote-new' : 'quote-used',
            label:
              condition === 'new'
                ? 'Cotizar a precio nuevo'
                : 'Cotizar a precio usado',
            href: dealerQuoteHref(v, returnTo, condition),
          }))
        : [
            {
              key: 'quote',
              label: 'Cotizar',
              href: dealerQuoteHref(v, returnTo),
            },
          ]

  const entries = buildCardMenuEntries({
    fichaHref: href,
    quote: { ready: quoteReady, options: quoteOptions },
    canEdit: canManage,
    canTrash: false,
    canPublish: false,
    published: null,
    archive: { allowed: canManage, archived: !v.is_active },
  })

  async function openEditor() {
    if (busy) {
      return
    }
    setBusy(true)
    try {
      const detail = await fetchDealerVehicleDetail(v.id)
      if (!detail) {
        toast.error('La ficha ya no existe.')
        onChanged()
        return
      }
      setEditing(detail)
    } catch (e) {
      toastError(e instanceof Error ? e.message : 'No se pudo abrir el editor')
    } finally {
      setBusy(false)
    }
  }

  async function toggleActive() {
    if (busy) {
      return
    }
    setBusy(true)
    const active = !v.is_active
    const res = await setDealerVehicleActive(v.id, active).catch(() => ({
      error: 'Sin conexión.',
    }))
    setBusy(false)
    if ('error' in res) {
      toastError(res.error)
      return
    }
    toast.success(active ? 'Ficha desarchivada' : 'Ficha archivada')
    onChanged()
  }

  return (
    <>
      <CardMenu
        name={v.title}
        entries={entries}
        handlers={{
          edit: () => void openEditor(),
          archive: () => void toggleActive(),
          unarchive: () => void toggleActive(),
        }}
      />
      {editing && (
        <DealerVehicleModal
          detail={editing}
          onClose={() => setEditing(null)}
          onSaved={onChanged}
        />
      )}
    </>
  )
}
