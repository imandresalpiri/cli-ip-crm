import { IntentLink } from '@/components/ui/intent-link'
import { AccordionSection } from '@/components/ui/accordion-section'
import { fmtDateTime } from '@/lib/dates'
import { FactList } from '@/features/catalogo/components/vehicle-detail/fact-list'
import { SpecGrid } from '@/features/catalogo/components/vehicle-detail/spec-grid'
import {
  CATALOG_DRIVETRAIN_LABEL,
  CATALOG_TRANSMISSION_LABEL,
  CATALOG_BODY_STYLE_LABEL,
} from '@/features/cotizaciones/china/lib/catalog-vehicle-options'
import type { CatalogVehicleCard } from '@/features/cotizaciones/types'
import type { CatalogCategory } from '@/types/database'

const CONDITION_LABEL: Record<string, string> = { new: 'Nuevo', used: 'Usado' }

/**
 * La sección «Resumen» de la ficha de China: los datos del modelo, su nota y las fechas. El precio vive en la columna 3, las
 * fotos en la 1 y la categoría, además de acá (con su enlace al listado filtrado), en la cabecera.
 */
export function ChinaSummarySection({
  vehicle: v,
  category,
}: {
  vehicle: CatalogVehicleCard
  category: CatalogCategory | undefined
}) {
  const rows: [string, string][] = [
    ...(v.brand ? [['Marca', v.brand] as [string, string]] : []),
    ...(v.model ? [['Modelo', v.model] as [string, string]] : []),
    ...(v.year != null ? [['Año', String(v.year)] as [string, string]] : []),
    ...(v.condition
      ? [
          ['Condición', CONDITION_LABEL[v.condition] ?? v.condition] as [
            string,
            string,
          ],
        ]
      : []),
    // Solo tiene sentido en usados: se ignora en 'new' aunque la columna
    // traiga un valor viejo de cuando el vehículo era usado.
    ...(v.condition === 'used' && v.mileage_km != null
      ? [
          ['Kilometraje', `${v.mileage_km.toLocaleString('es-BO')} km`] as [
            string,
            string,
          ],
        ]
      : []),
    ...(v.fuel_type ? [['Combustible', v.fuel_type] as [string, string]] : []),
    ...(v.displacement_cc != null
      ? [['Cilindrada', `${v.displacement_cc} cc`] as [string, string]]
      : []),
    ...(v.drivetrain
      ? [
          [
            'Tracción',
            CATALOG_DRIVETRAIN_LABEL[v.drivetrain] ?? v.drivetrain,
          ] as [string, string],
        ]
      : []),
    ...(v.transmission
      ? [
          [
            'Transmisión',
            CATALOG_TRANSMISSION_LABEL[v.transmission] ?? v.transmission,
          ] as [string, string],
        ]
      : []),
    ...(v.body_style
      ? [
          [
            'Carrocería',
            CATALOG_BODY_STYLE_LABEL[v.body_style] ?? v.body_style,
          ] as [string, string],
        ]
      : []),
    ...(v.dimensions
      ? [['Dimensiones', v.dimensions] as [string, string]]
      : []),
    ...(v.qty_per_40hq != null
      ? [['Uds. por 40HQ', String(v.qty_per_40hq)] as [string, string]]
      : []),
  ]

  const facts: [string, React.ReactNode][] = [
    ...(category
      ? [
          [
            'Categoría',
            <IntentLink
              key="categoria"
              href={`/vehiculos?origen=china&categoria=${category.id}`}
              className="text-(--color-copper-ink) hover:underline"
            >
              {category.name}
            </IntentLink>,
          ] as [string, React.ReactNode],
        ]
      : []),
    ['Creado el', fmtDateTime(v.created_at)],
    ['Actualizado el', fmtDateTime(v.updated_at)],
  ]

  return (
    <div className="space-y-3">
      {rows.length > 0 && (
        <AccordionSection title="Especificaciones" size="sm">
          <SpecGrid rows={rows} />
        </AccordionSection>
      )}

      {v.note && (
        <p className="rounded-lg border border-(--color-line) bg-(--color-surface-2) p-3 text-sm text-(--color-ink-soft)">
          {v.note}
        </p>
      )}

      <AccordionSection title="Datos" size="sm">
        <FactList rows={facts} />
      </AccordionSection>
    </div>
  )
}
