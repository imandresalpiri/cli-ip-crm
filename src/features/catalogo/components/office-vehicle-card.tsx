'use client'

import { CardLink } from '@/components/ui/card-link'
import { PhotoCarousel } from '@/components/ui/photo-carousel'
import { ImageOff, MapPin, Gauge } from 'lucide-react'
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
import type {
  OfficeStatus,
  OfficeVehicleCard as Card,
} from '@/features/catalogo/types'
import {
  OFFICE_STATUS_LABEL,
  OFFICE_STATUS_OVERLAY_CLASS,
} from '@/features/catalogo/lib/office-status'

/** Card del grid del catálogo Oficina: fotos, título, precio y estado. */
export function OfficeVehicleCard({
  vehicle: v,
  visitedAt,
  isLastVisited,
  webVisibility,
  href,
}: {
  vehicle: Card
  /** Timestamp de la última vez que se abrió, o `null`. Lo baja el listado. */
  visitedAt: number | null
  /** Si esta es la card del "último visto" de `catalog-office`. Lo baja el listado. */
  isLastVisited?: boolean
  /**
   * Estado de vitrina, resuelto por el listado. Va en la grilla y no sólo
   * adentro de la ficha: publicar manda algo a internet y tiene que leerse de
   * un vistazo.
   */
  webVisibility?: WebVisibility | undefined
  /** La página del vehículo, con el `returnTo` del listado. */
  href: string
}) {
  const images = v.images.map((i) => i.url)
  const status = (v.status as OfficeStatus) ?? 'available'
  const visited = visitedAt != null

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
        alt={v.title}
        fallback={<ImageOff size={28} />}
        className="aspect-[4/3]"
      >
        <span
          className={cn(
            'pointer-events-none absolute left-2 top-2 z-20 rounded px-1.5 py-0.5 text-[0.65rem] font-semibold',
            OFFICE_STATUS_OVERLAY_CLASS[status],
          )}
        >
          {OFFICE_STATUS_LABEL[status]}
        </span>
        {/* `is_active` es el catálogo INTERNO (si el asesor lo ve al
            cotizar), no la vitrina web — que ahora tiene su propio badge
            abajo. Decirle "Sin publicar" a esto era el nombre equivocado el
            día que publicar de verdad existe. */}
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
          <CardLink href={href} label={`Ver ${v.title}`} className="truncate">
            {v.title}
          </CardLink>
        </p>
        <p className="truncate text-xs text-(--color-ink-faint)">
          {[v.brand, v.model, v.year].filter(Boolean).join(' · ')}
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
          {fmtUsd(v.price_usd)}
        </p>
        <div className="flex flex-wrap gap-x-3 gap-y-1 pt-1 text-xs text-(--color-ink-faint)">
          {v.mileage_km != null && (
            <span className="flex items-center gap-1">
              <Gauge size={12} />
              {v.mileage_km.toLocaleString('es-BO')} km
            </span>
          )}
          {v.location && (
            <span className="flex items-center gap-1">
              <MapPin size={12} />
              {v.location}
            </span>
          )}
        </div>
      </div>
    </div>
  )
}
