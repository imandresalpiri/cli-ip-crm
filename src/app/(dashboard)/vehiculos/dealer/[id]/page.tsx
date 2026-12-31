import { notFound } from 'next/navigation'
import { FileText, Info } from 'lucide-react'
import { requireProfile } from '@/features/auth/lib/auth'
import { getPerspective } from '@/lib/layout/perspective'
import { getLiveMode } from '@/lib/layout/live'
import { censurarVin } from '@/features/vehiculos/lib/censurar-vin'
import { BackLink } from '@/components/ui/back-link'
import { MarkVisited } from '@/components/ui/mark-visited'
import { OriginTag } from '@/components/ui/origin-tag'
import {
  DetailHeader,
  DetailShell,
  type DetailSectionItem,
} from '@/components/detail-page'
import { RETURN_TO_PARAM, sanitizeReturnTo } from '@/lib/return-to'
import { getDealerVehicle } from '@/features/catalogo/queries/dealer-vehicles'
import { getDealerQuotesContext } from '@/features/catalogo/queries/dealer-quotes-context'
import { dealerTypeLabel } from '@/features/catalogo/lib/dealer-type-label'
import { CatalogPhotos } from '@/features/catalogo/components/vehicle-detail/catalog-photos'
import { DealerEditorProvider } from '@/features/catalogo/components/dealer-vehicle-detail/dealer-editor-provider'
import { DealerHeaderActions } from '@/features/catalogo/components/dealer-vehicle-detail/dealer-header-actions'
import { DealerPriceCard } from '@/features/catalogo/components/dealer-vehicle-detail/dealer-price-card'
import { DealerSummarySection } from '@/features/catalogo/components/dealer-vehicle-detail/dealer-summary-section'
import { CotizacionesTab } from '@/features/vehiculos/components/vehicle-detail-sections/cotizaciones-tab'
import { isQuotingReady } from '@/features/cotizaciones/queries/new-quote'

export const dynamic = 'force-dynamic'

export default async function DealerVehicleDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const { id } = await params
  const sp = await searchParams
  const returnTo = sanitizeReturnTo(sp[RETURN_TO_PARAM])
  const profile = await requireProfile()
  const { role } = await getPerspective()
  const canManage = role === 'admin' || role === 'owner'
  const live = await getLiveMode()

  // Un fallo de lectura lanza (lo muestra el `error.tsx` del grupo, con «Reintentar»): sólo `null` es «no existe».
  const [detail, quoteReady, quotes] = await Promise.all([
    getDealerVehicle(id),
    isQuotingReady(),
    getDealerQuotesContext(profile, role),
  ])
  if (!detail) {
    notFound()
  }
  const vehicle = detail.vehicle

  // Las fichas dealer no salen al sitio público: no hay «Vitrina».
  const sections: DetailSectionItem[] = [
    {
      key: 'resumen',
      label: 'Resumen',
      icon: <Info size={15} />,
      content: <DealerSummarySection detail={detail} />,
    },
    {
      key: 'cotizaciones',
      label: 'Cotizaciones',
      icon: <FileText size={15} />,
      lazy: true,
      content: (
        <CotizacionesTab
          link={{ column: 'dealer_vehicle_id', id: vehicle.id }}
          exchangeMode={quotes.exchangeMode}
          urlParam="dcot"
          title="Cotizaciones de esta ficha"
          emptyMessage="Todavía no hay cotizaciones de esta ficha."
          currentUserId={quotes.currentUserId}
          currentUserRole={quotes.currentUserRole}
          advisor={quotes.advisor}
        />
      ),
    },
  ]

  return (
    <div className="section space-y-6">
      <MarkVisited kind="catalog-dealer" id={id} />
      <BackLink
        href={returnTo ?? '/vehiculos?origen=dealer'}
        label="Catálogo dealer"
        direct={returnTo != null}
      />

      <DealerEditorProvider detail={detail} canManage={canManage}>
        <DetailShell
          urlParam="vtab"
          ariaLabel="Secciones de la ficha dealer"
          sections={sections}
          header={
            <DetailHeader
              origin={<OriginTag source="dealer" />}
              badges={
                <>
                  <span className="badge">
                    {dealerTypeLabel(vehicle.vehicle_type)}
                  </span>
                  <span className="badge">
                    {vehicle.is_active ? 'Activa' : 'Archivada'}
                  </span>
                </>
              }
              title={vehicle.title}
              identifiers={
                vehicle.vin ? [`VIN: ${censurarVin(vehicle.vin, live)}`] : []
              }
              location={vehicle.dealer_location}
              actions={
                <DealerHeaderActions
                  vehicle={vehicle}
                  quoteReady={quoteReady}
                  canManage={canManage}
                />
              }
            />
          }
          notices={
            !vehicle.is_active ? (
              <p className="text-xs text-(--color-ink-faint)">
                Esta ficha está archivada: no se ofrece para cotizar.
                {canManage && ' Desarchivala para usarla.'}
              </p>
            ) : null
          }
          media={
            <CatalogPhotos
              images={detail.images.map((i) => i.url)}
              name={vehicle.title}
            />
          }
          summary={<DealerPriceCard vehicle={vehicle} />}
        />
      </DealerEditorProvider>
    </div>
  )
}
