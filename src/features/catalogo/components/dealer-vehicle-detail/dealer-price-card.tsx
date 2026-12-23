import { Card } from '@/components/ui/ui'
import { DealerPriceSummary } from '@/features/catalogo/components/dealer-price-summary'
import type { DealerVehicle } from '@/types/database'

/**
 * Columna 3 de la ficha dealer: los precios sugeridos (nuevo y usado) con su única fecha. No se editan acá: se cambian desde
 * Editar.
 */
export function DealerPriceCard({ vehicle }: { vehicle: DealerVehicle }) {
  return (
    <Card className="space-y-1 p-4">
      <p className="kicker mb-1">Precio sugerido</p>
      <DealerPriceSummary vehicle={vehicle} size="md" stacked />
    </Card>
  )
}
