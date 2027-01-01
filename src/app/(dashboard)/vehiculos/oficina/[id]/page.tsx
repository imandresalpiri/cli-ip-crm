import { notFound } from 'next/navigation'
import { IntentLink } from '@/components/ui/intent-link'
import {
  BadgeCheck,
  Car,
  FileText,
  Globe,
  Info,
  Lock,
  UserRound,
} from 'lucide-react'
import { requireProfile } from '@/features/auth/lib/auth'
import { getPerspective } from '@/lib/layout/perspective'
import { getEffectivePermissions } from '@/features/auth/lib/permissions'
import { getLiveMode } from '@/lib/layout/live'
import { censurarVin } from '@/features/vehiculos/lib/censurar-vin'
import { BackLink } from '@/components/ui/back-link'
import { MarkVisited } from '@/components/ui/mark-visited'
import { OriginTag } from '@/components/ui/origin-tag'
import { PublishedBadge } from '@/components/ui/publish-to-web'
import {
  DetailHeader,
  DetailShell,
  SectionLink,
  type DetailSectionItem,
} from '@/components/detail-page'
import { fmtDate } from '@/lib/dates'
import { fmtUsd } from '@/lib/utils'
import { RETURN_TO_PARAM, sanitizeReturnTo } from '@/lib/return-to'
import {
  getOfficeVehicle,
  getOfficeVehicleForEdit,
} from '@/features/catalogo/queries/office-vehicles'
import {
  getReservedLeadName,
  getSourceVehicleSummary,
} from '@/features/catalogo/queries/office-vehicle-links'
import { getSoldVehicleInfo } from '@/features/cotizaciones/queries/sold-vehicles'
import { officeWebVisibility } from '@/features/catalogo/lib/web-visibility'
import { getWebShowcaseSwitches } from '@/features/configuracion/queries/web-showcase'
import {
  OFFICE_STATUS_LABEL,
  OFFICE_STATUS_BADGE_CLASS,
} from '@/features/catalogo/lib/office-status'
import type { OfficeStatus } from '@/features/catalogo/types'
import { isQuotingReady } from '@/features/cotizaciones/queries/new-quote'
import { CatalogPhotos } from '@/features/catalogo/components/vehicle-detail/catalog-photos'
import { SideCard } from '@/features/catalogo/components/vehicle-detail/side-card'
import { OfficeEditorProvider } from '@/features/catalogo/components/office-vehicle-detail/office-editor-provider'
import { OfficeHeaderActions } from '@/features/catalogo/components/office-vehicle-detail/office-header-actions'
import { OfficePriceCard } from '@/features/catalogo/components/office-vehicle-detail/office-price-card'
import { OfficeSummarySection } from '@/features/catalogo/components/office-vehicle-detail/office-summary-section'
import { OfficeWebShowcase } from '@/features/catalogo/components/office-vehicle-detail/office-web-showcase'
import { CotizacionesTab } from '@/features/vehiculos/components/vehicle-detail-sections/cotizaciones-tab'
import { getQuoteDisplaySettings } from '@/features/cotizaciones/queries/quotes-list'
import { displayDefaultsFor } from '@/features/configuracion/lib/quote-settings'

export const dynamic = 'force-dynamic'

export default async function OfficeVehicleDetailPage({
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
  // Aparte de `canManage`: publicar en el sitio es su propia clave (perspectiva
  // ya aplicada) y no habilita editar la ficha ni el precio.
  const canPublish = (await getEffectivePermissions()).has(
    'vehicles.showcase.write',
  )
  const live = await getLiveMode()

  const [vehicle, { byOfficeVehicle }, quoteReady, showcase] =
    await Promise.all([
      getOfficeVehicle(id),
      getSoldVehicleInfo({ vehicleIds: [], officeVehicleIds: [id] }),
      isQuotingReady(),
      getWebShowcaseSwitches(),
    ])
  if (!vehicle) {
    notFound()
  }

  const status = (vehicle.status as OfficeStatus) ?? 'available'

  // El modo de cambio con el que se ven las cotizaciones que no traen el suyo
  // (las antiguas): el default de este origen.
  const quoteExchangeMode = displayDefaultsFor(
    (await getQuoteDisplaySettings()).defaults,
    'office',
  ).exchangeMode
  const soldInfo = byOfficeVehicle.get(id) ?? null

  const webVisibility = officeWebVisibility({
    isPublic: vehicle.is_public,
    isActive: vehicle.is_active,
    deletedAt: vehicle.deleted_at,
    status,
    priceUsd: vehicle.price_usd,
    imageCount: vehicle.images.length,
    showcaseOn: showcase.showOffice,
  })

  const [internal, reservedLeadName, sourceVehicle] = await Promise.all([
    canManage && !live ? getOfficeVehicleForEdit(id) : Promise.resolve(null),
    vehicle.reserved_for_lead_id
      ? getReservedLeadName(vehicle.reserved_for_lead_id)
      : Promise.resolve(null),
    vehicle.source_vehicle_id
      ? getSourceVehicleSummary(vehicle.source_vehicle_id)
      : Promise.resolve(null),
  ])

  const sections: DetailSectionItem[] = [
    {
      key: 'resumen',
      label: 'Resumen',
      icon: <Info size={15} />,
      content: (
        <OfficeSummarySection
          vehicle={vehicle}
          publishedAt={canManage ? vehicle.published_at : null}
        />
      ),
    },
    {
      key: 'cotizaciones',
      label: 'Cotizaciones',
      icon: <FileText size={15} />,
      lazy: true,
      content: (
        <CotizacionesTab
          link={{ column: 'office_vehicle_id', id: vehicle.id }}
          exchangeMode={quoteExchangeMode}
          urlParam="vcot"
          title="Cotizaciones"
          emptyMessage="Todavía no hay cotizaciones para este vehículo."
          currentUserId={profile.id}
          currentUserRole={role}
          advisor={{
            name: profile.full_name ?? null,
            phone: profile.phone ?? null,
          }}
        />
      ),
    },
    ...(canPublish
      ? [
          {
            key: 'vitrina',
            label: 'Vitrina',
            icon: <Globe size={15} />,
            content: (
              <OfficeWebShowcase vehicle={vehicle} visibility={webVisibility} />
            ),
          },
        ]
      : []),
  ]

  const identifiers = [
    ...(vehicle.vin ? [`VIN: ${censurarVin(vehicle.vin, live)}`] : []),
    ...(vehicle.plate ? [`Placa: ${vehicle.plate}`] : []),
  ]

  return (
    <div className="section space-y-6">
      <MarkVisited kind="catalog-office" id={id} />
      <BackLink
        href={returnTo ?? '/vehiculos?origen=oficina'}
        label="Vehículos en oficina"
        direct={returnTo != null}
      />

      <OfficeEditorProvider vehicleId={vehicle.id} canManage={canManage}>
        <DetailShell
          urlParam="vtab"
          ariaLabel="Secciones del vehículo"
          sections={sections}
          header={
            <DetailHeader
              origin={<OriginTag source="office" />}
              webStatus={
                <SectionLink
                  sectionKey="vitrina"
                  label="Ir a la sección Vitrina"
                >
                  <PublishedBadge visibility={webVisibility} />
                </SectionLink>
              }
              badges={
                <>
                  <span className={OFFICE_STATUS_BADGE_CLASS[status]}>
                    {OFFICE_STATUS_LABEL[status]}
                  </span>
                  {/* `is_active` es el catálogo interno, no la vitrina web: la
                      vitrina va en el badge de al lado. */}
                  {!vehicle.is_active && (
                    <span className="badge">Inactivo</span>
                  )}
                </>
              }
              title={vehicle.title}
              identifiers={identifiers}
              location={vehicle.location}
              actions={
                <OfficeHeaderActions
                  vehicle={vehicle}
                  canManage={canManage}
                  quoteReady={quoteReady}
                />
              }
            />
          }
          notices={
            !vehicle.is_active ? (
              <p className="text-xs text-(--color-ink-faint)">
                Este vehículo está inactivo: no se ofrece al cotizar y tampoco
                sale en el sitio público, aunque esté marcado como publicado.
              </p>
            ) : null
          }
          media={
            <CatalogPhotos
              images={vehicle.images.map((i) => i.url)}
              name={vehicle.title}
            />
          }
          summary={<OfficePriceCard vehicle={vehicle} canManage={canManage} />}
          aside={
            <>
              {vehicle.reserved_for_lead_id && (
                <SideCard
                  title="Reserva"
                  icon={
                    <UserRound size={15} className="text-(--color-copper)" />
                  }
                >
                  {reservedLeadName ? (
                    <IntentLink
                      href={`/leads/${vehicle.reserved_for_lead_id}`}
                      className="text-sm text-(--color-copper-ink) hover:underline"
                    >
                      {reservedLeadName}
                    </IntentLink>
                  ) : (
                    <p className="text-sm text-(--color-ink-faint)">
                      Reservado
                    </p>
                  )}
                </SideCard>
              )}

              {(soldInfo || status === 'sold') && (
                <SideCard
                  title="Venta"
                  icon={
                    <BadgeCheck size={15} className="text-(--color-pine)" />
                  }
                >
                  <div className="space-y-2 text-sm">
                    {vehicle.sold_at && (
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="text-(--color-ink-faint)">
                          Vendido el
                        </span>
                        <span className="font-medium">
                          {fmtDate(vehicle.sold_at)}
                        </span>
                      </div>
                    )}
                    {vehicle.sold_price_usd != null && (
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="text-(--color-ink-faint)">
                          Precio de venta
                        </span>
                        <span className="font-medium">
                          {fmtUsd(vehicle.sold_price_usd)}
                        </span>
                      </div>
                    )}
                    {soldInfo ? (
                      <IntentLink
                        href={`/cotizaciones?quote=${soldInfo.quoteId}`}
                        className="block text-(--color-copper-ink) hover:underline"
                      >
                        Ver la cotización final
                      </IntentLink>
                    ) : (
                      status === 'sold' && (
                        <p className="text-xs text-(--color-ink-faint)">
                          Sin cotización final activa que respalde este estado —
                          el catálogo y el cotizador se contradicen.
                        </p>
                      )
                    )}
                    {!vehicle.sold_at && soldInfo && status !== 'sold' && (
                      <p className="text-xs text-(--color-ink-faint)">
                        Hay una cotización final activa, pero el catálogo no
                        figura como vendido — el catálogo y el cotizador se
                        contradicen.
                      </p>
                    )}
                  </div>
                </SideCard>
              )}

              {vehicle.source_vehicle_id && (
                <SideCard
                  title="Origen del vehículo"
                  icon={<Car size={15} className="text-(--color-copper)" />}
                >
                  {sourceVehicle ? (
                    <IntentLink
                      href={`/vehiculos/usa/${sourceVehicle.id}`}
                      className="text-sm text-(--color-copper-ink) hover:underline"
                    >
                      {sourceVehicle.name} · Lote {sourceVehicle.lot}
                    </IntentLink>
                  ) : (
                    <p className="text-sm text-(--color-ink-faint)">
                      Vehículo de origen
                    </p>
                  )}
                </SideCard>
              )}

              {internal && (
                <SideCard
                  title="Interno — no mostrar al cliente"
                  icon={<Lock size={15} className="text-(--color-rust)" />}
                >
                  <div className="space-y-2 text-sm">
                    {internal.note && (
                      <p className="whitespace-pre-line">{internal.note}</p>
                    )}
                    {internal.min_price_usd != null && (
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="text-(--color-ink-faint)">
                          Piso de negociación
                        </span>
                        <span className="font-medium">
                          {fmtUsd(internal.min_price_usd)}
                        </span>
                      </div>
                    )}
                  </div>
                </SideCard>
              )}
            </>
          }
        />
      </OfficeEditorProvider>
    </div>
  )
}
