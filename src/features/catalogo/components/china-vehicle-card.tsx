'use client'

import { CardLink } from '@/components/ui/card-link'
import { PhotoCarousel } from '@/components/ui/photo-carousel'
import { ImageOff, Gauge } from 'lucide-react'
import { cn, fmtUsd } from '@/lib/utils'
import {
  VisitedBadge,
  VisitedDot,
  visitedCardClass,
  visitedTitleClass,
} from '@/components/ui/visited'
import {
  PublishedBadge,
  type WebVisibility,
} from '@/components/ui/publish-to-web'
import { CATALOG_BODY_STYLE_LABEL } from '@/features/cotizaciones/china/lib/catalog-vehicle-options'
import type { CatalogVehicleCard as Card } from '@/features/cotizaciones/types'

/** Card del grid del catálogo China: fotos, título, modelo/año y precio FOB. */
export function ChinaVehicleCard({
  vehicle: v,
  visitedAt,
  isLastVisited,
  webVisibility,
  href,
}: {
  vehicle: Card
  /** Timestamp de la última vez que se abrió, o `null`. Lo baja el listado. */
  visitedAt: number | null
  /** Si esta es la card del "último visto" de `catalog-china`. Lo baja el listado. */
  isLastVisited?: boolean
  /**
   * Estado de vitrina, resuelto por el listado. Publicar manda algo a
   * internet, así que el estado tiene que leerse desde la grilla y no sólo
   * abriendo la ficha.
   */
  webVisibility?: WebVisibility | undefined
  /** La página del vehículo, con el `returnTo` del listado. */
  href: string
}) {
  const visited = visitedAt != null
  const images = v.images.map((i) => i.url)

  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-lg border transition-shadow hover:shadow-md',
        visited
          ? visitedCardClass(true)
          : 'border-(--color-line) bg-(--color-surface)',
      )}
    >
      <PhotoCarousel
        images={images}
        alt={v.description}
        fallback={<ImageOff size={28} />}
        className="aspect-[4/3]"
      >
        {!v.is_active && (
          <span className="pointer-events-none absolute right-2 top-2 z-20 rounded bg-black/60 px-1.5 py-0.5 text-[0.65rem] font-semibold text-white">
            Inactivo
          </span>
        )}
        {visitedAt != null && (
          <span
            className={cn(
              'absolute left-2 z-20',
              // Con varias fotos, los puntos van abajo: el chip sube para no taparlos.
              images.length > 1 ? 'bottom-7' : 'bottom-2',
            )}
          >
            <VisitedBadge at={visitedAt} last={isLastVisited} onImage />
          </span>
        )}
      </PhotoCarousel>
      <div className="space-y-1 p-3">
        <p
          className={cn(
            'flex min-w-0 items-center gap-1.5 text-sm font-semibold',
            visitedTitleClass(visited),
          )}
        >
          {visited && <VisitedDot />}
          <CardLink
            href={href}
            label={`Ver ${v.description}`}
            className="truncate"
          >
            {v.description}
          </CardLink>
        </p>
        <p className="truncate text-xs text-(--color-ink-faint)">
          {[v.model, v.year].filter(Boolean).join(' · ') || '—'}
        </p>
        {webVisibility && (
          <div className="relative z-10 w-fit pt-1">
            <PublishedBadge
              visibility={webVisibility}
              className="!text-[0.65rem]"
            />
          </div>
        )}
        <p className="tabular pt-1 text-base font-bold text-(--color-copper)">
          {fmtUsd(v.fob_usd)}
        </p>
        {(v.body_style != null || v.mileage_km != null) && (
          <div className="flex flex-wrap gap-x-3 gap-y-1 pt-1 text-xs text-(--color-ink-faint)">
            {v.body_style != null && (
              <span>{CATALOG_BODY_STYLE_LABEL[v.body_style]}</span>
            )}
            {v.mileage_km != null && (
              <span className="flex items-center gap-1">
                <Gauge size={12} />
                {v.mileage_km.toLocaleString('es-BO')} km
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
