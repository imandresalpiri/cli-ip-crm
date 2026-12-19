import { notFound } from 'next/navigation'
import { Info, Tag } from 'lucide-react'
import { requireProfile } from '@/features/auth/lib/auth'
import { getPerspective } from '@/lib/layout/perspective'
import { BackLink } from '@/components/ui/back-link'
import { MarkVisited } from '@/components/ui/mark-visited'
import { OriginTag } from '@/components/ui/origin-tag'
import { AccordionSection } from '@/components/ui/accordion-section'
import { fmtDateTime } from '@/lib/dates'
import { RETURN_TO_PARAM, sanitizeReturnTo } from '@/lib/return-to'
import { getDealerVehicle } from '@/features/catalogo/queries/dealer-vehicles'
import { getDealerQuotesContext } from '@/features/catalogo/queries/dealer-quotes-context'
import { dealerTypeLabel } from '@/features/catalogo/lib/dealer-type-label'
import { DealerVehicleDetailView } from '@/features/catalogo/components/dealer-vehicle-detail-view'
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

  return (
    <div className="section space-y-6">
      <MarkVisited kind="catalog-dealer" id={id} />
      <BackLink
        href={returnTo ?? '/vehiculos?origen=dealer'}
        label="Catálogo dealer"
        direct={returnTo != null}
      />

      <DealerVehicleDetailView
        detail={detail}
        canManage={canManage}
        quoteReady={quoteReady}
        quotes={quotes}
        heading={
          <>
            <div className="mb-1.5 flex flex-wrap items-center gap-2">
              <OriginTag source="dealer" />
              {!vehicle.is_active && <span className="badge">Archivada</span>}
            </div>
            <h1 className="truncate text-2xl font-bold leading-tight sm:text-3xl">
              {vehicle.title}
            </h1>
          </>
        }
        aside={
          <>
            <AccordionSection
              title="Catálogo"
              icon={<Tag size={16} className="text-(--color-copper)" />}
              defaultOpen
            >
              <div className="divide-y divide-(--color-line)">
                <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
                  <span className="text-(--color-ink-faint)">Tipo</span>
                  <span className="text-right font-medium">
                    {dealerTypeLabel(vehicle.vehicle_type)}
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
                  <span className="text-(--color-ink-faint)">
                    Activa en el catálogo
                  </span>
                  <span className="text-right font-medium">
                    {vehicle.is_active ? 'Sí' : 'No'}
                  </span>
                </div>
              </div>
            </AccordionSection>

            <AccordionSection
              title="Metadatos"
              icon={<Info size={16} className="text-(--color-copper)" />}
            >
              <div className="divide-y divide-(--color-line)">
                <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
                  <span className="text-(--color-ink-faint)">Creada el</span>
                  <span className="text-right font-medium">
                    {fmtDateTime(vehicle.created_at)}
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
                  <span className="text-(--color-ink-faint)">
                    Actualizada el
                  </span>
                  <span className="text-right font-medium">
                    {fmtDateTime(vehicle.updated_at)}
                  </span>
                </div>
              </div>
            </AccordionSection>
          </>
        }
      />
    </div>
  )
}
