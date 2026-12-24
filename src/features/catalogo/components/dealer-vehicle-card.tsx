'use client'

import { CardLink } from '@/components/ui/card-link'
import { PhotoCarousel } from '@/components/ui/photo-carousel'
import { ImageOff } from 'lucide-react'
import { PhotoOrigin } from '@/components/ui/vehicle-card/photo-overlays'
import { withReturnTo } from '@/lib/return-to'
import { DealerCardMenu } from '@/features/catalogo/components/dealer-card-menu'
import { DealerPriceSummary } from '@/features/catalogo/components/dealer-price-summary'
import { dealerCardImages } from '@/features/catalogo/lib/dealer-list'
import { dealerTypeLabel } from '@/features/catalogo/lib/dealer-type-label'
import type { DealerVehicleRow } from '@/features/catalogo/types'

/**
 * Card del grid del catálogo dealer: fotos con el origen, título con su ☰ (cotizar, ficha, editar, archivar), modelo/año, tipo,
 * si está archivada (informativo) y los precios sugeridos (nuevo y usado) con su fecha. Una ficha dealer no sale al sitio: no
 * lleva estado en la web.
 */
export function DealerVehicleCard({
  vehicle: v,
  photos,
  returnTo,
  quoteReady,
  canManage,
  onChanged,
}: {
  vehicle: DealerVehicleRow
  /** Las fotos de la ficha (la fila de la lista sólo trae la portada). Sin ellas todavía, va la portada. */
  photos?: string[] | undefined
  /** La URL del listado (filtros y lotes): la ficha y el cotizador la reciben como `returnTo`. */
  returnTo: string
  quoteReady: boolean
  /** Dueño o admin: editar y archivar. */
  canManage: boolean
  /** Tras editar o archivar: la lista dealer se pide desde el browser y se vuelve a pedir. */
  onChanged: () => void
}) {
  const href = withReturnTo(`/vehiculos/dealer/${v.id}`, returnTo)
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
        <PhotoOrigin source="dealer" />
      </PhotoCarousel>
      <div className="space-y-1 p-3">
        <div className="flex items-start justify-between gap-2">
          <p
            data-testid="dealer-card-title"
            className="min-w-0 text-sm font-semibold leading-tight"
          >
            <CardLink
              href={href}
              label={`Ver ${v.title}`}
              className="line-clamp-2 break-words"
            >
              {v.title}
            </CardLink>
          </p>
          <DealerCardMenu
            vehicle={v}
            href={href}
            returnTo={returnTo}
            quoteReady={quoteReady}
            canManage={canManage}
            onChanged={onChanged}
          />
        </div>
        <p className="truncate text-xs text-(--color-ink-faint)">
          {modelYear || '—'}
        </p>
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          <span className="badge text-[0.65rem]">
            {dealerTypeLabel(v.vehicle_type)}
          </span>
          <span className="badge text-[0.65rem]">
            {v.is_active ? 'Activa' : 'Archivada'}
          </span>
        </div>
        <p className="pt-1">
          <DealerPriceSummary vehicle={v} size="sm" />
        </p>
      </div>
    </div>
  )
}
