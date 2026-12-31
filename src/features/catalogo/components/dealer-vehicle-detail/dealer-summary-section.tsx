import { ExternalLink } from 'lucide-react'
import { AccordionSection } from '@/components/ui/accordion-section'
import { fmtDateTime } from '@/lib/dates'
import { FactList } from '@/features/catalogo/components/vehicle-detail/fact-list'
import { SpecGrid } from '@/features/catalogo/components/vehicle-detail/spec-grid'
import type { DealerVehicleDetail } from '@/features/catalogo/types'

/**
 * La sección «Resumen» de la ficha dealer: los datos del auto, el anuncio de origen, la nota y quién la cargó. Tipo, VIN y
 * ubicación viven en la cabecera; los precios, en la columna 3; las fotos, en la 1.
 */
export function DealerSummarySection({
  detail,
}: {
  detail: DealerVehicleDetail
}) {
  const v = detail.vehicle

  const rows: [string, string][] = [
    ...(v.brand ? [['Marca', v.brand] as [string, string]] : []),
    ...(v.model ? [['Modelo', v.model] as [string, string]] : []),
    ...(v.year != null ? [['Año', String(v.year)] as [string, string]] : []),
    ...(v.trim ? [['Versión', v.trim] as [string, string]] : []),
    ...(v.mileage_mi != null
      ? [['Millas', v.mileage_mi.toLocaleString('es-BO')] as [string, string]]
      : []),
    ...(v.color ? [['Color', v.color] as [string, string]] : []),
    ...(v.dealer_name ? [['Dealer', v.dealer_name] as [string, string]] : []),
  ]

  const facts: [string, string][] = [
    ...(detail.creatorName
      ? [['Cargada por', detail.creatorName] as [string, string]]
      : []),
    ['Creada el', fmtDateTime(v.created_at)],
    ['Actualizada el', fmtDateTime(v.updated_at)],
  ]

  return (
    <div className="space-y-3">
      {rows.length > 0 && (
        <AccordionSection title="Especificaciones" size="sm">
          <SpecGrid rows={rows} />
        </AccordionSection>
      )}

      {v.listing_url && (
        <AccordionSection title="Anuncio de origen" size="sm">
          <a
            href={v.listing_url}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1.5 truncate text-sm text-(--color-copper-ink) underline-offset-2 hover:underline"
          >
            <ExternalLink size={13} className="shrink-0" />
            <span className="truncate">Ver el anuncio del dealer</span>
          </a>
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
