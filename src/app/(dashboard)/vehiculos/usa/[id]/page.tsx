import { notFound } from 'next/navigation'
import {
  Info,
  FileText,
  MessageSquare,
  Truck,
  Ship,
  Wrench,
  Globe,
  PanelRight,
  Wallet,
} from 'lucide-react'
import { requireProfile } from '@/features/auth/lib/auth'
import { getPerspective } from '@/lib/layout/perspective'
import { getLiveMode } from '@/lib/layout/live'
import { getRoleSubjects } from '@/features/auth/lib/role-subjects'
import { getEffectivePermissions } from '@/features/auth/lib/permissions'
import type { ExchangeMode } from '@/features/cotizaciones/types'
import { RETURN_TO_PARAM, sanitizeReturnTo } from '@/lib/return-to'
import { BackLink } from '@/components/ui/back-link'
import { MarkVisited } from '@/components/ui/mark-visited'
import { OriginTag } from '@/components/ui/origin-tag'
import { PublishedBadge } from '@/components/ui/publish-to-web'
import {
  DetailHeader,
  DetailShell,
  DetailSideBlock,
  SectionLink,
  SidePanelLink,
  type DetailSectionItem,
} from '@/components/detail-page'
import { StateChanger } from '@/features/vehiculos/components/state-changer'
import {
  LinkedLeadsPanel,
  PaymentsPanel,
  VehicleActionsMenu,
  VehiclePhotos,
  VehiclePriceClosing,
  VehicleQuoteButton,
  VehicleLogisticsReference,
  VehicleWebShowcase,
} from '@/features/vehiculos/components/vehicle-detail'
import {
  VehicleSummarySection,
  CotizacionesTab,
  SeguimientosTab,
} from '@/features/vehiculos/components/vehicle-detail-sections'
import {
  changeVehicleState,
  linkVehicleToLead,
  unlinkVehicleFromLead,
  addVehiclePayment,
  addVehicleInterest,
  removeVehicleInterest,
  createVehicleReservation,
  confirmVehicleReservation,
  releaseVehicleReservation,
  notifyReservationWin,
  setPaymentRefund,
  setVehiclePaymentPurpose,
  confirmVehiclePayment,
} from '@/features/vehiculos/actions/actions'
import {
  getVehicleCreatorName,
  getVehicleDetailData,
} from '@/features/vehiculos/queries/vehicle-detail'
import { isQuotingReady } from '@/features/cotizaciones/queries/new-quote'
import { getVehicleLogisticsReference } from '@/features/vehiculos/queries/vehicle-logistics-reference'
import { getVehicleTransportCard } from '@/features/logistica/queries/vehicle-transport'
import { getVehicleBodyworkStatus } from '@/features/logistica/queries/vehicle-bodywork'
import { bodyworkPaidLine } from '@/features/logistica/lib/bodywork'
import { getVehicleOutOfRule } from '@/features/logistica/queries/vehicle-out-of-rule'
import { getVehicleWaitEntries } from '@/features/logistica/queries/vehicle-wait-status'
import { PhaseOutOfRuleNotice } from '@/components/ui/phase-out-of-rule-notice'
import { EntityWaitsPanel } from '@/components/ui/entity-waits-panel'
import { getLogisticsPermissions } from '@/features/logistica/queries/logistics-permissions'
import { upsertVehicleTransport } from '@/features/logistica/actions/vehicle-transport-actions'
import { VehicleTransportCardBody } from '@/features/logistica/components'
import { VehiclePartsCardBody } from '@/features/repuestos/components/vehiculo/vehicle-parts-card'
import { getVehiclePartsCard } from '@/features/repuestos/queries/vehicle-parts-card'
import { getWebShowcaseSwitches } from '@/features/configuracion/queries/web-showcase'
import { usaWebVisibility } from '@/features/vehiculos/lib/web-visibility'
import { vehicleImageUrls } from '@/features/vehiculos/lib/vehicle-images'
import { censurarVin } from '@/features/vehiculos/lib/censurar-vin'
import { deriveLogisticsSteps } from '@/features/logistica/lib/stepper-status'
import { buildStateTargetBlockedReasons } from '@/features/vehiculos/lib/blocked-reasons'
import { getVehicleStateChangePreview } from '@/features/vehiculos/queries/vehicle-state-preview'

export const dynamic = 'force-dynamic'

export default async function VehicleDetailPage({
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
  const [{ role }, roleSubjects] = await Promise.all([
    getPerspective(),
    getRoleSubjects(),
  ])
  const isOwner = role === 'owner'
  const isAdminOrOwner = role === 'admin' || role === 'owner'
  const live = await getLiveMode()
  // La pestaña Vitrina y su badge van por clave, no por rol (perspectiva ya aplicada).
  const effectivePermissions = await getEffectivePermissions()
  const canPublish = effectivePermissions.has('vehicles.showcase.write')

  const data = await getVehicleDetailData(id, role, roleSubjects)
  if (!data) {
    notFound()
  }

  const {
    vehicle,
    allStates,
    currentState,
    targets,
    leads,
    payments,
    history,
    interests,
    reservations,
    estimate,
    exchangeMode,
    canCreateReservation,
  } = data

  // El detalle logístico (documentos, gastos, margen real, timeline) se mudó a
  // `/logistica/vehiculo/{id}`. Acá queda lo mínimo que esta página sigue
  // necesitando: los requisitos bloqueantes que atenúan destinos en
  // `StateChanger` —que no es un control logístico, también cubre los estados
  // de venta— y la referencia de solo lectura del sidebar.
  const [
    logistics,
    showcase,
    permissions,
    outOfRule,
    waitEntries,
    quoteReady,
    creatorName,
  ] = await Promise.all([
    getVehicleLogisticsReference(id),
    getWebShowcaseSwitches(),
    getLogisticsPermissions(),
    // H3: qué le falta para cumplir su fase actual (la base lo evalúa, sólo si quien mira lo ve).
    getVehicleOutOfRule(id),
    // H10: sus esperas a Repuestos —frenan, se cumplen, o no aplican y por qué— de `vehicle_wait_status`.
    getVehicleWaitEntries(id),
    isQuotingReady(),
    getVehicleCreatorName(vehicle.created_by),
  ])

  // Depende de `permissions.canWriteTransport` (la RPC de la oferta de transporte
  // exige esa clave), así que no puede ir en el mismo Promise.all de arriba.
  const transportCard = await getVehicleTransportCard(
    id,
    permissions.canWriteTransport,
  )
  // `null` sin `parts.project.read` (ya con la perspectiva): no se monta nada.
  const partsCard = await getVehiclePartsCard(id)
  // «Chapería: pagado X de Y» en la cabecera de Pagos, que sólo ven admin y dueño (los dos leen los
  // pagos, así que la RPC les trae los montos). A los demás no se les pide.
  const bodywork = isAdminOrOwner ? await getVehicleBodyworkStatus(id) : null

  // Espeja el `WHERE` de `web.vehiculos_usa`: publicar el vehículo y marcar su
  // fase como vitrina son DOS cosas, y se hacen en dos pantallas distintas. Fuera
  // de logística cuenta además la subasta abierta, con el «ahora» del servidor.
  const now = new Date().getTime()
  const webVisibility = usaWebVisibility({
    isPublic: vehicle.is_public,
    deletedAt: vehicle.deleted_at,
    state: currentState
      ? {
          name: currentState.name,
          isPublicListing: currentState.is_public_listing,
          isActive: currentState.is_active,
          isLogisticsPhase: currentState.is_logistics_phase,
        }
      : null,
    publicPriceUsd: vehicle.public_price_usd,
    imageCount: vehicleImageUrls(vehicle).length,
    showcaseOn: showcase.showUsa,
    auction: {
      endAt: vehicle.auction_end_at,
      endUtc: vehicle.auction_end_utc,
      date: vehicle.auction_date,
    },
    now,
  })

  // Por qué un destino no se puede elegir TODAVÍA, antes de confirmar. Dos fuentes: lo que esta
  // pantalla puede leer (documentos, datos y esperas de `logistics`) y, para lo que no ve, lo que
  // la base DIRÍA — `preview_vehicle_state_changes` ejecuta `change_vehicle_state` en sólo lectura
  // (mismo cálculo, no un espejo). Quien mueve el vehículo pero no puede leer lo que lo frena (un
  // asesor con un rol adicional que no lo registró) recibía «sin acceso» y el destino aparecía
  // habilitado; la base lo rechazaba recién al confirmar.
  const preview = await getVehicleStateChangePreview(
    id,
    targets.map((t) => t.id),
  )
  const { stepper: blockedReasons, changer: stateChangerBlockedReasons } =
    buildStateTargetBlockedReasons({
      targets,
      missingRequirementsByState: logistics.missingRequirementsByState,
      preview,
    })

  // Mismo flujo que el detalle logístico, derivado con la misma función pura:
  // la ficha ya tenía las cuatro entradas en el scope, así que el mini-stepper
  // del sidebar no cuesta ninguna lectura extra.
  const logisticsSteps = deriveLogisticsSteps({
    allStates,
    currentState,
    blockedReasons,
    history,
  })

  const canManageDelete =
    isOwner || role === 'admin' || profile.id === vehicle.created_by

  const sections: DetailSectionItem[] = [
    {
      key: 'resumen',
      label: 'Resumen',
      icon: <Info size={15} />,
      content: (
        <VehicleSummarySection vehicle={vehicle} creatorName={creatorName} />
      ),
    },
    {
      key: 'cotizaciones',
      label: 'Cotizaciones',
      icon: <FileText size={15} />,
      lazy: true,
      content: (
        <CotizacionesTab
          link={{ column: 'vehicle_id', vehicle }}
          exchangeMode={exchangeMode as ExchangeMode}
          urlParam="vcot"
          currentUserId={profile.id}
          currentUserRole={role}
          advisor={{
            name: profile.full_name ?? null,
            phone: profile.phone ?? null,
          }}
        />
      ),
    },
    {
      key: 'seguimientos',
      label: 'Seguimientos',
      icon: <MessageSquare size={15} />,
      lazy: true,
      content: <SeguimientosTab vehicleId={vehicle.id} />,
    },
    ...(canPublish && webVisibility
      ? [
          {
            key: 'vitrina',
            label: 'Vitrina',
            icon: <Globe size={15} />,
            content: (
              <VehicleWebShowcase
                vehicleId={vehicle.id}
                visibility={webVisibility}
                canManage={canPublish}
                highlight={vehicle.public_highlight}
                priceOverride={{
                  usd: vehicle.public_price_usd,
                  note: vehicle.public_price_note,
                }}
              />
            ),
          },
        ]
      : []),
  ]

  const iconClass = 'shrink-0 text-(--color-copper)'

  return (
    <div className="section space-y-6">
      <MarkVisited kind="vehicle" id={id} />
      <BackLink
        href={returnTo ?? '/vehiculos'}
        label="Inventario"
        direct={returnTo != null}
      />

      <DetailShell
        urlParam="vtab"
        ariaLabel="Secciones del vehículo"
        sections={sections}
        header={
          <DetailHeader
            origin={<OriginTag source="usa" />}
            webStatus={
              canPublish && webVisibility ? (
                <SectionLink
                  sectionKey="vitrina"
                  label="Ir a la sección Vitrina"
                >
                  <PublishedBadge visibility={webVisibility} />
                </SectionLink>
              ) : null
            }
            title={vehicle.name}
            identifiers={[
              `VIN: ${censurarVin(vehicle.vin, live)}`,
              `Lote: ${vehicle.lot}`,
            ]}
            location={vehicle.location}
            actions={
              <>
                <VehicleQuoteButton vehicle={vehicle} quoteReady={quoteReady} />
                <StateChanger
                  variant="pill"
                  current={currentState}
                  targets={targets}
                  blockedReasons={stateChangerBlockedReasons}
                  onChange={changeVehicleState.bind(null, id)}
                />
                <VehicleActionsMenu
                  vehicle={vehicle}
                  canDelete={canManageDelete}
                />
              </>
            }
          />
        }
        notices={
          outOfRule || waitEntries.length > 0 ? (
            <div className="space-y-3">
              {outOfRule && (
                <PhaseOutOfRuleNotice
                  outOfRule={outOfRule}
                  docDetails={outOfRule.docDetails}
                />
              )}
              <EntityWaitsPanel entries={waitEntries} />
            </div>
          ) : null
        }
        media={<VehiclePhotos vehicle={vehicle} />}
        summary={
          <VehiclePriceClosing
            vehicle={vehicle}
            estimate={estimate}
            exchangeMode={exchangeMode}
            now={now}
          />
        }
        aside={
          <>
            {isAdminOrOwner && (
              <DetailSideBlock
                title="Pagos"
                icon={<Wallet size={15} className={iconClass} />}
              >
                <PaymentsPanel
                  payments={payments}
                  leadId={vehicle.current_lead_id}
                  isAdminOrOwner={isAdminOrOwner}
                  onAddPayment={addVehiclePayment.bind(null, id)}
                  onSetRefund={setPaymentRefund.bind(null, id)}
                  onSetPurpose={setVehiclePaymentPurpose.bind(null, id)}
                  onConfirmPayment={confirmVehiclePayment.bind(null, id)}
                  bodyworkLine={bodyworkPaidLine(bodywork)}
                />
              </DetailSideBlock>
            )}

            <LinkedLeadsPanel
              leads={leads}
              currentLeadId={vehicle.current_lead_id}
              interests={interests}
              reservations={reservations}
              isOwner={isOwner}
              isAdminOrOwner={isAdminOrOwner}
              currentUserId={profile.id}
              canCreateReservation={canCreateReservation}
              onLinkClient={linkVehicleToLead.bind(null, id)}
              onAddInterest={addVehicleInterest.bind(null, id)}
              onCreateReservation={createVehicleReservation.bind(null, id)}
              handlers={{
                onUnlink: unlinkVehicleFromLead.bind(null, id),
                onRemoveInterest: removeVehicleInterest.bind(null, id),
                onConfirmReservation: confirmVehicleReservation.bind(null, id),
                onReleaseReservation: releaseVehicleReservation.bind(null, id),
                onNotifyWin: notifyReservationWin.bind(null, id),
              }}
            />

            {/* Logística, transporte y repuestos se consultan (y se editan) en un panel lateral, sin salir de la ficha.
                Logística y transporte son para todos los roles —un asesor tiene que poder ver en qué anda su vehículo—;
                Repuestos sólo aparece a quien tiene `parts.project.read`. */}
            <DetailSideBlock
              title="Más del vehículo"
              icon={<PanelRight size={15} className={iconClass} />}
            >
              <nav aria-label="Más del vehículo" className="-mx-3 -my-1">
                <SidePanelLink
                  label="Ver en logística"
                  title="Logística"
                  icon={<Truck size={16} className={iconClass} />}
                >
                  <VehicleLogisticsReference
                    vehicleId={vehicle.id}
                    currentState={currentState}
                    history={history}
                    createdAt={vehicle.created_at}
                    steps={logisticsSteps}
                    reference={logistics}
                    // Los enlaces a /logistica (el detalle, el grupo de embarque, la declaración) sólo si la sección abre
                    // para quien mira (por clave, H11) y el vehículo está a su alcance: un enlace que no abre es
                    // navegación rota.
                    canOpenLogistics={
                      effectivePermissions.has('logistics.section.read') &&
                      logistics.hasAccess
                    }
                  />
                </SidePanelLink>
                <SidePanelLink
                  label="Ver transporte"
                  title="Transporte"
                  icon={<Ship size={16} className={iconClass} />}
                >
                  <VehicleTransportCardBody
                    transport={transportCard.transport}
                    ports={transportCard.ports}
                    carrier={transportCard.carrier}
                    offer={transportCard.offer}
                    phaseLock={transportCard.phaseLock}
                    containerWindow={transportCard.containerWindow}
                    canWrite={permissions.canWriteTransport}
                    onSave={upsertVehicleTransport.bind(null, id)}
                  />
                </SidePanelLink>
                {partsCard && (
                  <SidePanelLink
                    label="Ver repuestos"
                    title="Repuestos"
                    icon={<Wrench size={16} className={iconClass} />}
                  >
                    <VehiclePartsCardBody
                      data={partsCard}
                      vehicle={{
                        id: vehicle.id,
                        name: vehicle.name,
                        lot: vehicle.lot,
                      }}
                    />
                  </SidePanelLink>
                )}
              </nav>
            </DetailSideBlock>
          </>
        }
      />
    </div>
  )
}
