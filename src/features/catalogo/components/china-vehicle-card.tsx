'use client'

import { CardLink } from '@/components/ui/card-link'
import { PhotoCarousel } from '@/components/ui/photo-carousel'
import { ImageOff, Gauge } from 'lucide-react'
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
import { ChinaEditorProvider } from '@/features/catalogo/components/china-vehicle-detail/china-editor-provider'
import { ChinaCardMenu } from '@/features/catalogo/components/china-card-menu'
import { CATALOG_BODY_STYLE_LABEL } from '@/features/cotizaciones/china/lib/catalog-vehicle-options'
import type { CatalogVehicleCard as Card } from '@/features/cotizaciones/types'
import type { CatalogCategory } from '@/types/database'

/**
 * Card del grid del catálogo China: fotos con el origen, título con su ☰ (cotizar, ficha, editar, web, papelera), modelo/año,
 * si está activo, el estado en la web y el precio FOB. Lo que abre la ficha es la tarjeta; el ☰, el badge de web (la Vitrina de
 * la ficha) y las fotos son controles aparte.
 */
export function ChinaVehicleCard({
  vehicle: v,
  visitedAt,
  isLastVisited,
  webVisibility,
  returnTo,
  categories,
  quoteReady,
  canManage,
  canPublish,
  onChanged,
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
  webVisibility: WebVisibility
  /** La URL del listado (filtros y página): la ficha y el cotizador la reciben como `returnTo`. */
  returnTo: string
  categories: CatalogCategory[]
  quoteReady: boolean
  /** Dueño o admin: editar y mandar a la papelera. */
  canManage: boolean
  /** `vehicles.showcase.write`. */
  canPublish: boolean
  /** Tras editar, publicar o mandar a la papelera: la lista de China se pide desde el browser y se vuelve a pedir. */
  onChanged: () => void
}) {
  const visited = visitedAt != null
  const images = v.images.map((i) => i.url)
  const fichaPath = `/vehiculos/china/${v.id}`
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
        alt={v.description}
        fallback={<ImageOff size={28} />}
        className="aspect-[4/3]"
      >
        <PhotoOrigin source="china" />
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
              label={`Ver ${v.description}`}
              className="line-clamp-2 break-words"
            >
              {v.description}
            </CardLink>
          </p>
          <ChinaEditorProvider
            vehicle={v}
            categories={categories}
            canManage={canManage}
            onSaved={onChanged}
          >
            <ChinaCardMenu
              vehicle={v}
              href={href}
              returnTo={returnTo}
              quoteReady={quoteReady}
              canManage={canManage}
              canPublish={canPublish}
              webVisibility={webVisibility}
              onChanged={onChanged}
            />
          </ChinaEditorProvider>
        </div>
        <p className="truncate text-xs text-(--color-ink-faint)">
          {[v.model, v.year].filter(Boolean).join(' · ') || '—'}
        </p>
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          {/* `is_active` es el catálogo interno (si se ofrece al cotizar), no la vitrina web: ésa va en el badge de al lado. */}
          <span className="badge text-[0.65rem]">
            {v.is_active ? 'Activo' : 'Inactivo'}
          </span>
          <CardWebBadge
            visibility={webVisibility}
            vitrinaHref={
              canPublish
                ? withReturnTo(`${fichaPath}?vtab=vitrina`, returnTo)
                : null
            }
            name={v.description}
          />
        </div>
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
