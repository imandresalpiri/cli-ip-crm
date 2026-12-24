'use client'

import { Car, Clock } from 'lucide-react'
import { CardLink } from '@/components/ui/card-link'
import { PhotoCarousel } from '@/components/ui/photo-carousel'
import {
  PhotoOrigin,
  PhotoVisited,
} from '@/components/ui/vehicle-card/photo-overlays'
import {
  VisitedDot,
  visitedCardClass,
  visitedTitleClass,
} from '@/components/ui/visited'
import type { WebVisibility } from '@/components/ui/publish-to-web'
import { CardWebBadge } from '@/components/ui/vehicle-card/card-web-badge'
import { fmtUsd, fmtBob } from '@/lib/utils'
import { withReturnTo } from '@/lib/return-to'
import { auctionBoliviaTime } from '@/lib/dates'
import {
  FALLBACK_QUOTE_EXCHANGE_LABELS,
  rateForMode,
} from '@/features/configuracion/lib/quote-settings'
import { vehicleImageUrls } from '@/features/vehiculos/lib/vehicle-images'
import { CardStateChanger } from './card-state-changer'
import { UsaCardMenu } from './usa-card-menu'
import type {
  ExchangeMode,
  QuoteWithLinks,
} from '@/features/cotizaciones/types'
import type { Vehicle, VehicleState } from '@/types/database'
import type { ResSummary } from '@/features/vehiculos/types'

/**
 * Tarjeta de un vehículo en la grilla del inventario. Altura fija: solo
 * prioridad 1 (fotos, origen, lote, nombre, estado, precio actual, hora de subasta).
 * Todo lo demás vive en la página del vehículo, que abre la tarjeta fuera de las
 * fotos (`PhotoCarousel`) y de sus controles: el estado (cambia el estado), «Fuera de la web»
 * (va a la Vitrina de la ficha) y el ☰ (cotizar, ficha, editar, web, papelera).
 */
export function VehicleCard({
  vehicle: v,
  state: st,
  res,
  firstQuote,
  exchangeMode,
  visitedAt,
  isLastVisited,
  webVisibility,
  returnTo,
  quoteReady,
  canEdit,
  canPublish,
  stateTargets,
}: {
  vehicle: Vehicle
  state: VehicleState | null | undefined
  res: ResSummary | undefined
  /** La primera cotización del vehículo (la más antigua), no la más reciente. */
  firstQuote: QuoteWithLinks | undefined
  exchangeMode: ExchangeMode
  /** Timestamp de la última vez que se abrió, o `null`. Lo baja el listado. */
  visitedAt: number | null
  /** Si esta es la card del "último visto" del kind `vehicle`. Lo baja el listado. */
  isLastVisited?: boolean
  /**
   * Estado de vitrina web, resuelto por el listado (`usaWebVisibility`). En
   * USA casi todos los vehículos nacen con `is_public = true` y aun así no se
   * ven, porque su fase no es vitrina: el badge existe para que eso no sea un
   * misterio desde la grilla.
   */
  webVisibility?: WebVisibility | undefined
  /** La URL del listado (filtros y página): la ficha y el cotizador la reciben como `returnTo` y vuelven a ella. */
  returnTo: string
  quoteReady: boolean
  /** Editar y la papelera: dueño, admin o quien dio de alta el vehículo. */
  canEdit: boolean
  /** `vehicles.showcase.write`: habilitar o quitar de la web, y la sección Vitrina de la ficha. */
  canPublish: boolean
  /** Las fases a las que quien mira puede mover este vehículo (vacío: el estado se ve sin clic). */
  stateTargets: VehicleState[]
}) {
  const visited = visitedAt != null
  const auctionLive =
    v.auction_end_at != null && new Date(v.auction_end_at) > new Date()
  const auctionBolivia = auctionBoliviaTime(v.auction_end_at, 'short')

  const mode = firstQuote?.exchange_mode ?? exchangeMode
  const resolved = firstQuote
    ? rateForMode(
        mode,
        {
          official: firstQuote.computed_total_usd,
          parallel: firstQuote.computed_total_usd_blue,
        },
        FALLBACK_QUOTE_EXCHANGE_LABELS,
      )
    : null
  const usd = resolved?.rate ?? null
  const modeLabel = resolved?.label ?? null

  const images = vehicleImageUrls(v)
  const fichaPath = `/vehiculos/usa/${v.id}`
  const href = withReturnTo(fichaPath, returnTo)

  return (
    <div className="group flex h-full flex-col">
      <div
        className={`card relative flex h-full flex-col overflow-hidden transition-all group-hover:border-(--color-line-strong) group-hover:shadow-md ${visitedCardClass(visited)}`}
      >
        <PhotoCarousel
          images={images}
          alt={v.name}
          fallback={<Car size={36} />}
          className="aspect-16/10 shrink-0"
        >
          <PhotoOrigin source="usa" />
          <span className="pointer-events-none absolute right-2 top-2 z-20 rounded bg-black/60 px-2 py-0.5 text-[0.65rem] font-medium text-white">
            Lote {v.lot}
          </span>
          <PhotoVisited
            at={visitedAt}
            last={isLastVisited}
            photoCount={images.length}
          />
        </PhotoCarousel>

        <div className="flex h-[184px] flex-col gap-2 overflow-hidden p-4">
          <div className="flex items-start justify-between gap-2">
            <h3
              className={`flex min-w-0 items-start gap-1.5 font-semibold leading-tight ${visitedTitleClass(visited)}`}
            >
              {visited && <VisitedDot />}
              <CardLink
                href={href}
                label={`Ver ${v.name}`}
                className="line-clamp-2 break-words"
              >
                {v.name}
              </CardLink>
            </h3>
            <UsaCardMenu
              vehicle={v}
              href={href}
              returnTo={returnTo}
              quoteReady={quoteReady}
              canEdit={canEdit}
              canPublish={canPublish}
              webVisibility={webVisibility}
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <CardStateChanger
              vehicleId={v.id}
              current={st ?? null}
              targets={stateTargets}
            />
            {res?.has_confirmed && (
              <span className="badge badge-pine text-[0.65rem]">reservado</span>
            )}
            {!res?.has_confirmed && res && res.pending > 0 && (
              <span className="badge text-[0.65rem]">{res.pending} pend.</span>
            )}
            {webVisibility && (
              <CardWebBadge
                visibility={webVisibility}
                vitrinaHref={
                  canPublish
                    ? withReturnTo(`${fichaPath}?vtab=vitrina`, returnTo)
                    : null
                }
                name={v.name}
              />
            )}
          </div>

          <div className="flex flex-1 items-end justify-between gap-2">
            <div className="flex min-w-0 flex-col gap-0.5">
              {usd != null ? (
                <>
                  <span className="text-[0.65rem] font-medium uppercase tracking-[0.12em] text-(--color-rust)/70">
                    Precio estimado
                  </span>
                  <span className="tabular text-lg font-semibold leading-none text-(--color-copper)">
                    {fmtUsd(usd)}
                  </span>
                  {mode === 'both' &&
                    firstQuote?.computed_total_bob != null && (
                      <span className="text-xs text-(--color-ink-faint) tabular-nums">
                        {fmtBob(firstQuote.computed_total_bob)}
                      </span>
                    )}
                  {modeLabel != null && (
                    <span className="text-[0.6rem] text-(--color-ink-faint)">
                      {modeLabel}
                    </span>
                  )}
                </>
              ) : (
                <span className="text-xs italic text-(--color-ink-faint)">
                  Sin cotizaciones
                </span>
              )}
            </div>

            {auctionLive && auctionBolivia && (
              <div className="relative z-10 flex shrink-0 flex-col items-end gap-1">
                <span
                  className="flex items-center gap-1 rounded-full bg-(--color-rust)/10 px-2 py-0.5 text-[0.65rem] font-medium text-(--color-rust)"
                  title="Hora de Bolivia (UTC-4)"
                >
                  <Clock size={11} />
                  {auctionBolivia}
                  <span className="font-normal opacity-70">(Bolivia)</span>
                </span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
