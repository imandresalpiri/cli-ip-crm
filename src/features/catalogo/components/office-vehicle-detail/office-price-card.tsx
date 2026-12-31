'use client'

import { Tag } from 'lucide-react'
import { DetailSideBlock } from '@/components/detail-page'
import { fmtUsd } from '@/lib/utils'
import { updateOfficeVehiclePrice } from '@/features/catalogo/actions/office-actions'
import { PriceEditor } from '@/features/catalogo/components/price-editor'
import { usePriceDraft } from '@/features/catalogo/hooks/use-price-draft'
import { useUnsavedPriceGuard } from '@/features/catalogo/hooks/use-unsaved-price-guard'
import type { OfficeVehicleCard } from '@/features/catalogo/types'

/**
 * Columna 3 de la ficha de Oficina: el precio (USD y Bs.), si se negocia o acepta permuta, y el editor de siempre para dueño y
 * admin. Sin `router.refresh()`: la action revalida y su respuesta ya trae la ficha nueva. Salir con el precio sin guardar pide
 * confirmar.
 */
export function OfficePriceCard({
  vehicle,
  canManage,
}: {
  vehicle: OfficeVehicleCard
  canManage: boolean
}) {
  const { onDirtyChange, dialog } = useUnsavedPriceGuard()
  const price = usePriceDraft({
    source: { price_usd: vehicle.price_usd, price_bob: vehicle.price_bob },
    save: (d) =>
      updateOfficeVehiclePrice(vehicle.id, {
        price_usd: d.price_usd,
        price_bob: d.price_bob,
      }),
    onDirtyChange,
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
            {draft.price_usd != null ? (
              <p className="tabular text-xl font-semibold text-(--color-copper)">
                {fmtUsd(draft.price_usd)}
              </p>
            ) : (
              <p className="text-sm text-(--color-ink-faint)">Sin precio</p>
            )}
            {draft.price_bob != null && (
              <p className="tabular text-xs text-(--color-ink-soft)">
                Bs. {draft.price_bob.toLocaleString('es-BO')}
              </p>
            )}
            {(vehicle.is_negotiable || vehicle.accepts_trade_in) && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {vehicle.is_negotiable && (
                  <span className="rounded bg-(--color-surface-2) px-2 py-0.5 text-xs">
                    Negociable
                  </span>
                )}
                {vehicle.accepts_trade_in && (
                  <span className="rounded bg-(--color-surface-2) px-2 py-0.5 text-xs">
                    Acepta permuta
                  </span>
                )}
              </div>
            )}
          </div>
        )}

        {canManage && (
          <PriceEditor
            fields={[
              {
                name: 'price_usd',
                label: 'Precio',
                currency: 'USD',
                value: draft.price_usd,
              },
              {
                name: 'price_bob',
                label: 'Precio',
                currency: 'BOB',
                value: draft.price_bob,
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
