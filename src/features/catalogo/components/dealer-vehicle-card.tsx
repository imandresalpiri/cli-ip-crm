'use client'

import { CardLink } from '@/components/ui/card-link'
import { PhotoCarousel } from '@/components/ui/photo-carousel'
import { ImageOff } from 'lucide-react'
import { DealerPriceSummary } from '@/features/catalogo/components/dealer-price-summary'
import { dealerCardImages } from '@/features/catalogo/lib/dealer-list'
import { dealerTypeLabel } from '@/features/catalogo/lib/dealer-type-label'
import type { DealerVehicleRow } from '@/features/catalogo/types'

/** Card del grid del catálogo dealer: fotos, título, modelo/año, tipo y los precios sugeridos (nuevo y usado) con su fecha. */
export function DealerVehicleCard({
  vehicle: v,
  photos,
  href,
}: {
  vehicle: DealerVehicleRow
  /** Las fotos de la ficha (la fila de la lista sólo trae la portada). Sin ellas todavía, va la portada. */
  photos?: string[] | undefined
  /** La página del vehículo, con el `returnTo` del listado. */
  href: string
}) {
  const modelYear = [v.model, v.year].filter(Boolean).join(' · ')

  return (
    <div
      data-testid="dealer-vehicle-card"
      className="relative overflow-hidden rounded-lg border border-(--color-line) bg-(--color-surface) transition-shadow hover:shadow-md"
    >
      <PhotoCarousel
        images={dealerCardImages(v.cover_url, photos)}
        alt={v.title}
        fallback={<ImageOff size={28} />}
        className="aspect-[4/3]"
      >
        {!v.is_active && (
          <span className="pointer-events-none absolute right-2 top-2 z-20 rounded bg-black/60 px-1.5 py-0.5 text-[0.65rem] font-semibold text-white">
            Archivada
          </span>
        )}
      </PhotoCarousel>
      <div className="space-y-1 p-3">
        <p className="truncate text-sm font-semibold">
          <CardLink href={href} label={`Ver ${v.title}`}>
            {v.title}
          </CardLink>
        </p>
        <p className="truncate text-xs text-(--color-ink-faint)">
          {modelYear || '—'}
        </p>
        <div className="pt-1">
          <span className="badge text-[0.65rem]">
            {dealerTypeLabel(v.vehicle_type)}
          </span>
        </div>
        <p className="pt-1">
          <DealerPriceSummary vehicle={v} size="sm" />
        </p>
      </div>
    </div>
  )
}
