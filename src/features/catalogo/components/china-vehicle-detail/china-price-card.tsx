'use client'

import { Tag } from 'lucide-react'
import { DetailSideBlock } from '@/components/detail-page'
import { fmtUsd } from '@/lib/utils'
import { useRouter } from 'next/navigation'
import { updateVehicle } from '@/features/cotizaciones/catalog-actions'
import { PriceEditor } from '@/features/catalogo/components/price-editor'
import { usePriceDraft } from '@/features/catalogo/hooks/use-price-draft'
import { useUnsavedPriceGuard } from '@/features/catalogo/hooks/use-unsaved-price-guard'
import type { CatalogVehicleCard } from '@/features/cotizaciones/types'

/**
 * Columna 3 de la ficha de China: el precio FOB (y, debajo, lo que costó en China) con el editor de siempre para dueño y admin.
 * El borrador vive acá, no en un hijo que se desmonte, y salir con el precio sin guardar pide confirmar.
 */
export function ChinaPriceCard({
  vehicle,
  canManage,
}: {
  vehicle: CatalogVehicleCard
  canManage: boolean
}) {
  const router = useRouter()
  const { onDirtyChange, dialog } = useUnsavedPriceGuard()
  const price = usePriceDraft({
    source: {
      purchase_price_china: vehicle.purchase_price_china,
      fob_usd: vehicle.fob_usd,
    },
    save: (d) =>
      updateVehicle(vehicle.id, {
        purchase_price_china: d.purchase_price_china,
        fob_usd: d.fob_usd,
      }),
    onDirtyChange,
    onSaved: () => router.refresh(),
  })
  const { draft } = price

  return (
    <DetailSideBlock
      title="Precio"
      icon={<Tag size={15} className="shrink-0 text-(--color-copper)" />}
    >
      <div className="space-y-3">
        {!price.editing && (
          <div>
            <p className="kicker mb-1">Precio FOB</p>
            {draft.fob_usd != null ? (
              <p className="tabular text-xl font-semibold text-(--color-copper)">
                {fmtUsd(draft.fob_usd)}
              </p>
            ) : (
              <p className="text-sm text-(--color-ink-faint)">Sin precio FOB</p>
            )}
            {draft.purchase_price_china != null && (
              <p className="tabular mt-1 text-xs text-(--color-ink-soft)">
                Compra China {fmtUsd(draft.purchase_price_china)}
              </p>
            )}
          </div>
        )}

        {canManage && (
          <PriceEditor
            fields={[
              {
                name: 'purchase_price_china',
                label: 'Precio compra China',
                currency: 'USD',
                value: draft.purchase_price_china,
              },
              {
                name: 'fob_usd',
                label: 'FOB',
                currency: 'USD',
                value: draft.fob_usd,
              },
            ]}
            editing={price.editing}
            saving={price.saving}
            error={price.error}
            onStartEdit={price.startEdit}
            onCancelEdit={price.cancel}
            onFieldChange={price.change}
            onSave={price.submit}
          />
        )}
        {dialog}
      </div>
    </DetailSideBlock>
  )
}
