import { Tag } from 'lucide-react'
import { DetailSideBlock } from '@/components/detail-page'
import { fmtUsd, fmtBob } from '@/lib/utils'
import { AuctionCountdown } from './auction-countdown'
import type { Vehicle, VehicleEstimate } from '@/types/database'

/**
 * Columna 3, arriba: el precio estimado (con el modo de cambio de la configuración) y el cierre de la subasta. El estado y la
 * ubicación ya están en la cabecera.
 */
export function VehiclePriceClosing({
  vehicle,
  estimate,
  exchangeMode,
  now,
}: {
  vehicle: Vehicle
  estimate: VehicleEstimate | null
  exchangeMode: string
  now: number
}) {
  const showBlue =
    exchangeMode === 'both' ||
    exchangeMode === 'blue' ||
    exchangeMode === 'unified'
  const showOfficial = exchangeMode === 'both' || exchangeMode === 'official'
  return (
    <DetailSideBlock
      title="Precio y cierre"
      icon={<Tag size={15} className="shrink-0 text-(--color-copper)" />}
    >
      <div className="space-y-3">
        <div>
          <p className="kicker mb-1">Precio estimado</p>
          {estimate ? (
            <div>
              {showBlue && (
                <p className="tabular text-xl font-semibold text-(--color-copper)">
                  {fmtUsd(estimate.total_usd_blue)}
                </p>
              )}
              {showOfficial && (
                <p className="tabular text-xs text-(--color-ink-faint)">
                  {fmtBob(estimate.total_bob)}
                </p>
              )}
            </div>
          ) : (
            <p className="text-sm text-(--color-ink-faint)">
              Sin precio estimado
            </p>
          )}
        </div>
        <div className="border-t border-(--color-line) pt-3">
          <p className="kicker mb-1">Fin de subasta</p>
          <AuctionCountdown
            endAt={vehicle.auction_end_at}
            endUtc={vehicle.auction_end_utc}
            date={vehicle.auction_date}
            initialNow={now}
          />
        </div>
      </div>
    </DetailSideBlock>
  )
}
