import { fmtDate, fmtDateTime } from '@/lib/dates'
import { AccordionSection } from '@/components/ui/accordion-section'
import { FactList } from '@/features/catalogo/components/vehicle-detail/fact-list'
import { SpecGrid } from '@/features/catalogo/components/vehicle-detail/spec-grid'
import type { OfficeVehicleCard } from '@/features/catalogo/types'

const CONDITION_LABEL: Record<string, string> = { new: 'Nuevo', used: 'Usado' }

const TRANSMISSION_LABEL: Record<string, string> = {
  automatic: 'Automática',
  manual: 'Manual',
  cvt: 'CVT',
  other: 'Otra',
}

const FUEL_LABEL: Record<string, string> = {
  gasoline: 'Gasolina',
  diesel: 'Diésel',
  hybrid: 'Híbrido',
  plugin_hybrid: 'Híbrido enchufable',
  electric: 'Eléctrico',
  other: 'Otro',
}

function customFieldRows(cf: unknown): [string, string][] {
  if (!cf || typeof cf !== 'object' || Array.isArray(cf)) {
    return []
  }
  return Object.entries(cf as Record<string, unknown>).map(([k, v]) => [
    k,
    String(v ?? ''),
  ])
}

/**
 * La sección «Resumen» de la ficha de Oficina: descripción, datos y fechas. VIN, placa y ubicación viven sólo en la cabecera;
 * el precio, en la columna 3. Sólo recibe `OfficeVehicleCard`, cuyo tipo NO incluye `note` ni `min_price_usd`: los campos
 * internos no pueden filtrarse acá ni por descuido, porque no compilarían.
 *
 * `publishedAt` sólo llega a dueño y admin, como el bloque «Publicación» de antes.
 */
export function OfficeSummarySection({
  vehicle: v,
  publishedAt,
}: {
  vehicle: OfficeVehicleCard
  publishedAt: string | null
}) {
  const rows: [string, string][] = [
    ...(v.brand ? ([['Marca', v.brand]] as [string, string][]) : []),
    ...(v.model ? ([['Modelo', v.model]] as [string, string][]) : []),
    ...(v.year != null
      ? ([['Año', String(v.year)]] as [string, string][])
      : []),
    ...(v.color ? ([['Color', v.color]] as [string, string][]) : []),
    ...(v.condition
      ? ([['Condición', CONDITION_LABEL[v.condition] ?? v.condition]] as [
          string,
          string,
        ][])
      : []),
    ...(v.mileage_km != null
      ? ([['Kilometraje', `${v.mileage_km.toLocaleString('es-BO')} km`]] as [
          string,
          string,
        ][])
      : []),
    ...(v.transmission
      ? ([
          ['Transmisión', TRANSMISSION_LABEL[v.transmission] ?? v.transmission],
        ] as [string, string][])
      : []),
    ...(v.fuel_type
      ? ([['Combustible', FUEL_LABEL[v.fuel_type] ?? v.fuel_type]] as [
          string,
          string,
        ][])
      : []),
    ...(v.engine_type
      ? ([['Motor', v.engine_type]] as [string, string][])
      : []),
    ...(v.drivetrain
      ? ([['Tracción', v.drivetrain]] as [string, string][])
      : []),
    ...(v.body_style
      ? ([['Carrocería', v.body_style]] as [string, string][])
      : []),
    ...(v.doors != null
      ? ([['Puertas', String(v.doors)]] as [string, string][])
      : []),
    ...(v.passengers != null
      ? ([['Pasajeros', String(v.passengers)]] as [string, string][])
      : []),
    ...(v.has_plates != null
      ? ([['Placado', v.has_plates ? 'Sí' : 'No']] as [string, string][])
      : []),
    ...customFieldRows(v.custom_fields),
  ]

  const facts: [string, string][] = [
    ['Creado el', fmtDateTime(v.created_at)],
    ['Actualizado el', fmtDateTime(v.updated_at)],
    ...(publishedAt
      ? [['Publicado el', fmtDate(publishedAt)] as [string, string]]
      : []),
  ]

  return (
    <div className="space-y-3">
      {v.description && (
        <p className="whitespace-pre-line text-sm text-(--color-ink-soft)">
          {v.description}
        </p>
      )}

      {rows.length > 0 && (
        <AccordionSection title="Especificaciones" size="sm">
          <SpecGrid rows={rows} wide />
        </AccordionSection>
      )}

      <AccordionSection title="Datos" size="sm">
        <FactList rows={facts} />
      </AccordionSection>
    </div>
  )
}
