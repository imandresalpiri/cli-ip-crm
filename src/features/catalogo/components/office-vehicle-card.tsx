'use client'

import { CardLink } from '@/components/ui/card-link'
import { PhotoCarousel } from '@/components/ui/photo-carousel'
import { ImageOff, MapPin, Gauge } from 'lucide-react'
import { cn, fmtUsd } from '@/lib/utils'
import {
  PhotoOrigin,
  PhotoVisited,
} from '@/components/ui/vehicle-card/photo-overlays'
import { CardWebBadge } from '@/components/ui/vehicle-card/card-web-badge'
import {
  VisitedDot,
  visitedCardClass,
  visitedTitleClass,
} from '@/components/ui/visited'
import type { WebVisibility } from '@/components/ui/publish-to-web'
import { withReturnTo } from '@/lib/return-to'
import { OfficeEditorProvider } from '@/features/catalogo/components/office-vehicle-detail/office-editor-provider'
import { OfficeCardMenu } from '@/features/catalogo/components/office-card-menu'
import type {
  OfficeStatus,
  OfficeVehicleCard as Card,
} from '@/features/catalogo/types'
import {
  OFFICE_STATUS_LABEL,
  OFFICE_STATUS_OVERLAY_CLASS,
} from '@/features/catalogo/lib/office-status'

/**
 * Card del grid del catálogo Oficina: fotos con el origen, título con su ☰ (cotizar, ficha, editar, web, papelera), el estado
 * del vehículo (informativo), el estado en la web y el precio. Lo que abre la ficha es la tarjeta; el ☰, el badge de web (la
 * Vitrina de la ficha) y las fotos son controles aparte.
 */
export function OfficeVehicleCard({
  vehicle: v,
  visitedAt,
  isLastVisited,
  webVisibility,
  returnTo,
  quoteReady,
  canManage,
  canPublish,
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
  webVisibility: WebVisibility
  /** La URL del listado (filtros y página): la ficha y el cotizador la reciben como `returnTo`. */
  returnTo: string
  quoteReady: boolean
  /** Dueño o admin: editar y mandar a la papelera. */
  canManage: boolean
  /** `vehicles.showcase.write`. */
  canPublish: boolean
}) {
  const images = v.images.map((i) => i.url)
  const status = (v.status as OfficeStatus) ?? 'available'
  const visited = visitedAt != null
  const fichaPath = `/vehiculos/oficina/${v.id}`
  const href = withReturnTo(fichaPath, returnTo)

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
        <PhotoOrigin source="office" />
        <PhotoVisited
          at={visitedAt}
          last={isLastVisited}
          photoCount={images.length}
        />
      </PhotoCarousel>

      <div className="space-y-1 p-3">
        <div className="flex items-start justify-between gap-2">
          <p
            className={cn(
              'flex min-w-0 items-start gap-1.5 text-sm font-semibold leading-tight',
              visitedTitleClass(visited),
            )}
          >
            {visited && <VisitedDot />}
            <CardLink
              href={href}
              label={`Ver ${v.title}`}
              className="line-clamp-2 break-words"
            >
              {v.title}
            </CardLink>
          </p>
          <OfficeEditorProvider vehicleId={v.id} canManage={canManage}>
            <OfficeCardMenu
              vehicle={v}
              href={href}
              returnTo={returnTo}
              quoteReady={quoteReady}
              canManage={canManage}
              canPublish={canPublish}
              webVisibility={webVisibility}
            />
          </OfficeEditorProvider>
        </div>
        <p className="truncate text-xs text-(--color-ink-faint)">
          {[v.brand, v.model, v.year].filter(Boolean).join(' · ')}
        </p>
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          <span
            className={cn(
              'rounded px-1.5 py-0.5 text-[0.65rem] font-semibold',
              OFFICE_STATUS_OVERLAY_CLASS[status],
            )}
          >
            {OFFICE_STATUS_LABEL[status]}
          </span>
          {/* `is_active` es el catálogo INTERNO (si el asesor lo ve al cotizar), no la vitrina web: ésa va en el badge de al lado. */}
          {!v.is_active && (
            <span className="badge text-[0.65rem]">Inactivo</span>
          )}
          <CardWebBadge
            visibility={webVisibility}
            vitrinaHref={
              canPublish
                ? withReturnTo(`${fichaPath}?vtab=vitrina`, returnTo)
                : null
            }
            name={v.title}
          />
        </div>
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
