'use client'

import { useRouter } from 'next/navigation'
import { Pencil, Trash2 } from 'lucide-react'
import { DetailMenu, type DetailMenuItem } from '@/components/detail-page'
import { QuoteButton } from '@/components/ui/quote-button'
import { useFichaReturnTo } from '@/hooks/use-return-to'
import { officeQuoteHref } from '@/features/catalogo/lib/quote-links'
import { useVehicleEditor } from '@/features/catalogo/components/vehicle-detail/editor-context'
import { useTrashConfirm } from '@/features/vehiculos/components/trash/use-trash-confirm'
import type { OfficeVehicleCard } from '@/features/catalogo/types'

/**
 * Cotizar y el ☰ (Editar, Eliminar) de la cabecera de la ficha de Oficina. Eliminar manda a la papelera con su confirmación en
 * vivo y vuelve al listado de Oficina; el menú sólo existe para quien puede editar.
 */
export function OfficeHeaderActions({
  vehicle,
  canManage,
  quoteReady,
}: {
  vehicle: OfficeVehicleCard
  canManage: boolean
  quoteReady: boolean
}) {
  const router = useRouter()
  const returnTo = useFichaReturnTo()
  const editor = useVehicleEditor()
  const { requestTrash, dialog } = useTrashConfirm()

  async function handleDelete() {
    const ok = await requestTrash([{ origin: 'oficina', id: vehicle.id }])
    if (ok) {
      router.replace('/vehiculos?origen=oficina')
    }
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
          key: 'delete',
          label: 'Eliminar',
          icon: <Trash2 size={14} />,
          tone: 'danger' as const,
          onSelect: () => void handleDelete(),
        },
      ]
    : []

  return (
    <>
      <div className="space-y-1">
        <div className="w-44">
          <QuoteButton
            href={officeQuoteHref(vehicle, returnTo)}
            ready={quoteReady}
          />
        </div>
        {vehicle.status === 'sold' && (
          <p className="text-center text-xs text-(--color-ink-faint)">
            Este vehículo figura vendido en el catálogo.
          </p>
        )}
      </div>
      <DetailMenu items={items} />
      {dialog}
    </>
  )
}
