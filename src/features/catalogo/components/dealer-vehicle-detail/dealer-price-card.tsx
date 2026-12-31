import { Tag } from 'lucide-react'
import { DetailSideBlock } from '@/components/detail-page'
import { DealerPriceSummary } from '@/features/catalogo/components/dealer-price-summary'
import type { DealerVehicle } from '@/types/database'

/**
 * Columna 3 de la ficha dealer: los precios sugeridos (nuevo y usado) con su única fecha. No se editan acá: se cambian desde
 * Editar.
 */
export function DealerPriceCard({ vehicle }: { vehicle: DealerVehicle }) {
  return (
    <DetailSideBlock
      title="Precio sugerido"
      icon={<Tag size={15} className="shrink-0 text-(--color-copper)" />}
    >
      <DealerPriceSummary vehicle={vehicle} size="md" stacked />
    </DetailSideBlock>
  )
}
