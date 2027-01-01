'use client'

import { IntentLink } from '@/components/ui/intent-link'
import { ExternalLink } from 'lucide-react'
import { Drawer } from '@/components/ui/drawer'
import { OriginTag } from '@/components/ui/origin-tag'
import { QuoteButton } from '@/components/ui/quote-button'
import { useCurrentReturnTo } from '@/hooks/use-return-to'
import { newQuoteHref } from '@/features/vehiculos/components/vehicle-list/lib/list-helpers'
import type { ExchangeMode } from '@/features/cotizaciones/types'
import type { Vehicle } from '@/types/database'
import { VehicleQuickDrawerBody } from './vehicle-quick-drawer-body'

/**
 * Drawer lateral con el detalle del vehículo: Resumen · Cotizaciones · Seguimientos · Fotos. Lo abre el chat; desde un
 * listado se va a la página. «Cotizar» sale deshabilitado porque acá no se sabe si el cotizador está configurado.
 */
export function VehicleQuickDrawer({
  vehicle,
  exchangeMode,
  onClose,
  onOpenPhotos,
  currentUserId,
  currentUserRole,
}: {
  vehicle: Vehicle | null
  exchangeMode: ExchangeMode
  onClose: () => void
  onOpenPhotos: (images: string[]) => void
  currentUserId?: string | undefined
  currentUserRole?: string | undefined
}) {
  const returnTo = useCurrentReturnTo()

  return (
    <Drawer
      open={vehicle !== null}
      onClose={onClose}
      title={vehicle?.name ?? 'Vehículo'}
      headerExtra={<OriginTag source="usa" />}
      side="right"
      size="lg"
      footer={
        vehicle && (
          <div className="space-y-1.5">
            <QuoteButton href={newQuoteHref(vehicle, returnTo)} ready={false} />
            <IntentLink
              href={`/vehiculos/usa/${vehicle.id}`}
              className="btn btn-secondary w-full justify-center gap-2"
            >
              <ExternalLink size={13} /> Ver página completa
            </IntentLink>
          </div>
        )
      }
    >
      {vehicle && (
        <VehicleQuickDrawerBody
          vehicle={vehicle}
          exchangeMode={exchangeMode}
          onOpenPhotos={onOpenPhotos}
          currentUserId={currentUserId}
          currentUserRole={currentUserRole}
        />
      )}
    </Drawer>
  )
}
