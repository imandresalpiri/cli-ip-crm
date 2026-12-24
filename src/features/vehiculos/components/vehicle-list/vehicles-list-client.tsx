'use client'

import { useCurrentReturnTo } from '@/hooks/use-return-to'
import { useVisitedSnapshot } from '@/lib/visited-store'
import type {
  ExchangeMode,
  QuoteWithLinks,
} from '@/features/cotizaciones/types'
import type { Vehicle, VehicleState } from '@/types/database'
import type { ResSummary } from '@/features/vehiculos/types'
import { usaWebVisibility } from '@/features/vehiculos/lib/web-visibility'
import { NO_STATE_KEY } from '@/features/vehiculos/lib/state-targets'
import { vehicleImageUrls } from '@/features/vehiculos/lib/vehicle-images'
import { VehicleCard } from './vehicle-card'

export function VehiclesListClient({
  list,
  stateMap,
  resSummary,
  quotesByVehicle,
  exchangeMode = 'both',
  showUsa,
  now,
  quoteReady,
  canPublish,
  canManageAll,
  currentUserId,
  stateTargetIds,
}: {
  list: Vehicle[]
  stateMap: Map<string, VehicleState>
  resSummary: Map<string, ResSummary>
  quotesByVehicle: Map<string, QuoteWithLinks[]>
  exchangeMode?: ExchangeMode | undefined
  /** `web_settings.show_usa`: sin él no se puede decir si publicar un vehículo se ve. */
  showUsa: boolean
  /** El «ahora» de la vitrina, en epoch ms, fijado por el Server Component (¿cerró la subasta?). */
  now: number
  quoteReady: boolean
  /** `vehicles.showcase.write`. */
  canPublish: boolean
  /** Dueño o admin: editan y mandan a la papelera cualquier vehículo; un asesor, sólo el que dio de alta. */
  canManageAll: boolean
  currentUserId: string
  /** `targetStateIdsByCurrent`: a qué fases puede mover quien mira, por fase actual. */
  stateTargetIds: Record<string, string[]>
}) {
  // La URL del listado (filtros y página): la ficha la recibe como `returnTo` y «Volver» la restaura.
  const returnTo = useCurrentReturnTo()
  const visited = useVisitedSnapshot()
  const lastVisitedAt = visited.lastAt('vehicle')

  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(280px,1fr))] gap-6">
      {list.map((v) => {
        const st = v.current_state_id ? stateMap.get(v.current_state_id) : null

        const res = resSummary.get(v.id)

        // `quotesByVehicle` viene ordenado ascendente: la card muestra la
        // primera cotización que se le hizo al vehículo.
        const firstQuote = quotesByVehicle.get(v.id)?.[0]
        const visitedAt = visited.at('vehicle', v.id)

        // La visibilidad se arma con la fase YA resuelta del `stateMap`: es
        // el mismo `JOIN vehicle_states` que hace `web.vehiculos_usa`, sin
        // una lectura extra.
        const webVisibility = usaWebVisibility({
          isPublic: v.is_public,
          deletedAt: v.deleted_at,
          state: st
            ? {
                name: st.name,
                isPublicListing: st.is_public_listing,
                isActive: st.is_active,
                isLogisticsPhase: st.is_logistics_phase,
              }
            : null,
          publicPriceUsd: v.public_price_usd,
          imageCount: vehicleImageUrls(v).length,
          showcaseOn: showUsa,
          auction: {
            endAt: v.auction_end_at,
            endUtc: v.auction_end_utc,
            date: v.auction_date,
          },
          now,
        })

        return (
          <VehicleCard
            key={v.id}
            vehicle={v}
            state={st}
            res={res}
            firstQuote={firstQuote}
            exchangeMode={exchangeMode}
            visitedAt={visitedAt}
            isLastVisited={visitedAt != null && visitedAt === lastVisitedAt}
            webVisibility={webVisibility}
            returnTo={returnTo}
            quoteReady={quoteReady}
            canEdit={canManageAll || v.created_by === currentUserId}
            canPublish={canPublish}
            stateTargets={(
              stateTargetIds[v.current_state_id ?? NO_STATE_KEY] ?? []
            ).flatMap((id) => stateMap.get(id) ?? [])}
          />
        )
      })}
    </div>
  )
}
