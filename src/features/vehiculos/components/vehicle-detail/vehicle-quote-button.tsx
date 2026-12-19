'use client'

import { QuoteButton } from '@/components/ui/quote-button'
import { useFichaReturnTo } from '@/hooks/use-return-to'
import { newQuoteHref } from '@/features/vehiculos/components/vehicle-list/lib/list-helpers'
import type { Vehicle } from '@/types/database'

/** «Cotizar» de la cabecera de la ficha de USA: el cotizador con el vehículo ya cargado. */
export function VehicleQuoteButton({
  vehicle,
  quoteReady,
}: {
  vehicle: Vehicle
  quoteReady: boolean
}) {
  const returnTo = useFichaReturnTo()

  return (
    <div className="w-44">
      <QuoteButton href={newQuoteHref(vehicle, returnTo)} ready={quoteReady} />
    </div>
  )
}
