import { ExternalLink } from 'lucide-react'
import { AccordionSection } from '@/components/ui/accordion-section'
import { fmtDate, fmtDateTime } from '@/lib/dates'
import { fmtUsd } from '@/lib/utils'
import {
  TRANSMISSION_OPTIONS,
  HAS_KEY_OPTIONS,
} from '@/features/vehiculos/lib/form-fields'
import type { Vehicle } from '@/types/database'

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  if (value == null || value === '') {
    return null
  }
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
      <dt className="text-(--color-ink-faint)">{label}</dt>
      <dd className="min-w-0 break-words text-right font-medium">{value}</dd>
    </div>
  )
}

/** Un grupo del Resumen: un acordeón cerrado por defecto, con el título siempre a la vista. */
function Group({
  title,
  children,
}: {
  title: string
  children: React.ReactNode
}) {
  return (
    <AccordionSection title={title} size="sm">
      <dl className="divide-y divide-(--color-line)">{children}</dl>
    </AccordionSection>
  )
}

function label(
  options: readonly { value: string; label: string }[],
  value: string | null | undefined,
): string | null {
  if (!value) {
    return null
  }
  return options.find((o) => o.value === value)?.label ?? value
}

/** «Copart» o «IAAI», para rotular el enlace al origen de los datos. */
function platformName(vehicle: Vehicle): string | null {
  const key = vehicle.platform ?? vehicle.source_key?.split(':')[0] ?? null
  if (key === 'copart') {
    return 'Copart'
  }
  if (key === 'iaai') {
    return 'IAAI'
  }
  return null
}

/**
 * La descripción corta, armada con lo que ya se sabe (año, marca, modelo, carrocería, color), sin repetir lo que la cabecera
 * ya dice (nombre, VIN, lote, ubicación).
 */
function describe(vehicle: Vehicle): string | null {
  const parts = [
    vehicle.year,
    vehicle.brand,
    vehicle.model,
    vehicle.body_style,
    vehicle.color,
  ].filter((p) => p != null && p !== '')
  return parts.length > 0 ? parts.join(' · ') : null
}

/**
 * La sección «Resumen»: descripción y especificaciones, costos, el enlace al origen de los datos y los metadatos. VIN, lote,
 * ubicación y estado viven sólo en la cabecera.
 */
export function VehicleSummarySection({
  vehicle,
  creatorName,
}: {
  vehicle: Vehicle
  creatorName: string | null
}) {
  const description = describe(vehicle)
  const platform = platformName(vehicle)
  return (
    <div className="space-y-3">
      {description && (
        <p className="text-sm text-(--color-ink-soft)">{description}</p>
      )}

      <Group title="Especificaciones">
        <Row label="Año" value={vehicle.year} />
        <Row label="Color" value={vehicle.color} />
        <Row label="Tipo de vehículo" value={vehicle.vehicle_type} />
        <Row label="Carrocería" value={vehicle.body_style} />
        <Row
          label="Transmisión"
          value={label(TRANSMISSION_OPTIONS, vehicle.transmission)}
        />
        <Row
          label="Kilometraje"
          value={
            vehicle.mileage != null
              ? `${vehicle.mileage.toLocaleString('es-BO')} mi`
              : null
          }
        />
        <Row label="Motor" value={vehicle.engine_type} />
        <Row label="Cilindros" value={vehicle.cylinders} />
        <Row label="Tren motriz" value={vehicle.drivetrain} />
        <Row label="Combustible" value={vehicle.fuel_type} />
        <Row
          label="¿Tiene llave?"
          value={label(
            HAS_KEY_OPTIONS,
            vehicle.has_key == null ? null : String(vehicle.has_key),
          )}
        />
        <Row
          label="¿Arranca y anda?"
          value={
            vehicle.run_and_drive == null
              ? null
              : vehicle.run_and_drive
                ? 'Sí'
                : 'No'
          }
        />
        <Row label="Título" value={vehicle.title_code} />
        <Row label="Daño primario" value={vehicle.primary_damage} />
        <Row label="Daño secundario" value={vehicle.secondary_damage} />
      </Group>

      {(vehicle.buy_now_price != null ||
        vehicle.estimated_retail_value != null) && (
        <Group title="Costos">
          <Row
            label="Compra inmediata (Buy now)"
            value={
              vehicle.buy_now_price != null
                ? fmtUsd(vehicle.buy_now_price)
                : null
            }
          />
          <Row
            label="Valor estimado"
            value={
              vehicle.estimated_retail_value != null
                ? fmtUsd(vehicle.estimated_retail_value)
                : null
            }
          />
        </Group>
      )}

      {(vehicle.source_url || vehicle.auction_note) && (
        <AccordionSection title="Origen de los datos" size="sm">
          <div className="space-y-2">
            {vehicle.source_url && (
              <a
                href={vehicle.source_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex max-w-full items-center gap-1.5 text-sm text-(--color-copper-ink) hover:underline"
              >
                <ExternalLink size={13} className="shrink-0" />
                <span className="truncate">
                  {platform ? `Ver en ${platform}` : 'Ver el origen'}
                </span>
              </a>
            )}
            {vehicle.auction_note && (
              <p className="text-sm text-(--color-ink-soft)">
                {vehicle.auction_note}
              </p>
            )}
          </div>
        </AccordionSection>
      )}

      <Group title="Metadatos">
        <Row label="Creado por" value={creatorName ?? '—'} />
        <Row label="Fecha de subasta" value={fmtDate(vehicle.auction_date)} />
        <Row label="Creado el" value={fmtDateTime(vehicle.created_at)} />
        <Row label="Actualizado el" value={fmtDateTime(vehicle.updated_at)} />
      </Group>
    </div>
  )
}
