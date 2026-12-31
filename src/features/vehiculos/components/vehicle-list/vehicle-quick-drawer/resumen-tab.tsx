'use client'

import { Pencil } from 'lucide-react'
import { AccordionSection } from '@/components/ui/accordion-section'
import { fmtDate, fmtDateTime } from '@/lib/dates'
import type { Vehicle } from '@/types/database'
import { AuctionTimeValue } from '@/features/vehiculos/components/auction-time-value'
import { vehicleImageUrls } from '@/features/vehiculos/lib/vehicle-images'
import { censurarVin } from '@/features/vehiculos/lib/censurar-vin'
import { useLive } from '@/features/live/components/live-provider'
import { VehicleSpecsAccordions } from '@/features/vehiculos/components/vehicle-detail-sections'

function Spec({
  label,
  value,
  wide = false,
}: {
  label: string
  value: React.ReactNode
  /** En móvil ocupa la fila entera. */
  wide?: boolean
}) {
  return (
    <div
      className={`bg-(--color-surface) px-3 py-2.5${wide ? ' col-span-2 sm:col-span-1' : ''}`}
    >
      <p className="text-xs text-(--color-ink-faint)">{label}</p>
      <p className="tabular mt-0.5 text-sm font-medium">{value}</p>
    </div>
  )
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  if (value == null || value === '') {
    return null
  }
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
      <span className="text-(--color-ink-faint)">{label}</span>
      <span className="text-right font-medium">{value}</span>
    </div>
  )
}

export function ResumenTab({
  vehicle,
  onEdit,
  onOpenPhotos,
}: {
  vehicle: Vehicle
  onEdit: () => void
  onOpenPhotos: (images: string[]) => void
}) {
  const live = useLive()
  const images = vehicleImageUrls(vehicle)

  return (
    <div className="space-y-4">
      <div
        className={`aspect-video overflow-hidden rounded-lg bg-(--color-surface-2)${images.length > 0 ? ' cursor-zoom-in' : ''}`}
        onClick={() => images.length > 0 && onOpenPhotos(images)}
      >
        {images[0] && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={images[0]}
            alt={vehicle.name}
            className="h-full w-full object-cover"
          />
        )}
      </div>

      <button
        type="button"
        onClick={onEdit}
        className="btn btn-primary btn-sm w-full justify-center gap-1.5"
      >
        <Pencil size={13} /> Editar vehículo
      </button>

      {/* Con el Live el VIN toma su fila en móvil: en un tercio se cortan los 4 visibles. */}
      <div
        className={`grid gap-px overflow-hidden rounded-lg bg-(--color-line) ${live ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-3'}`}
      >
        <Spec label="Año" value={vehicle.year ?? '—'} />
        <Spec
          label="Fin subasta"
          value={<AuctionTimeValue iso={vehicle.auction_end_at} />}
        />
        <Spec label="VIN" value={censurarVin(vehicle.vin, live)} wide={live} />
      </div>

      <VehicleSpecsAccordions vehicle={vehicle} />

      <AccordionSection title="Metadatos">
        <div className="divide-y divide-(--color-line)">
          <Row
            label="Fecha de subasta"
            value={vehicle.auction_date ? fmtDate(vehicle.auction_date) : null}
          />
          <Row label="Creado el" value={fmtDateTime(vehicle.created_at)} />
          <Row label="Actualizado el" value={fmtDateTime(vehicle.updated_at)} />
        </div>
      </AccordionSection>
    </div>
  )
}
