import { IntentLink } from '@/components/ui/intent-link'
import { redirect } from 'next/navigation'
import { Car, Trash2 } from 'lucide-react'
import { requireProfile } from '@/features/auth/lib/auth'
import { getEffectivePermissions } from '@/features/auth/lib/permissions'
import { getRoleSubjects } from '@/features/auth/lib/role-subjects'
import { getPerspective } from '@/lib/layout/perspective'
import { PageHeader, EmptyState } from '@/components/ui/ui'
import { FilterShell } from '@/components/ui/filters'
import { PaginationBar } from '@/components/ui/pagination'
import {
  VehiclesListClient,
  UsaNewVehicleInfoModal,
} from '@/features/vehiculos/components/vehicle-list'
import { buildVehicleFilterGroups } from '@/features/vehiculos/lib/vehicles-filters'
import { getListStateTargets } from '@/features/vehiculos/queries/list-state-targets'
import { getVehicleFilterOptions } from '@/features/vehiculos/queries/vehicle-filter-options'
import {
  getVehiclesListData,
  VEHICLES_LIST_PAGE_SIZE,
} from '@/features/vehiculos/queries/vehicles-list'
import { CatalogoTabs } from '@/features/catalogo/components/catalogo-tabs'
import { ChinaCatalogClient } from '@/features/catalogo/components/china-catalog-client'
import { DealerCatalogClient } from '@/features/catalogo/components/dealer-catalog-client'
import { OfficeCatalogClient } from '@/features/catalogo/components/office-catalog-client'
import { NewVehicleButton } from '@/features/catalogo/components/new-vehicle-button'
import { getCatalogCategories } from '@/features/catalogo/queries/catalog-categories'
import { getCatalogFilterOptions } from '@/features/catalogo/queries/catalog-filter-options'
import {
  buildChinaFilterGroups,
  buildDealerFilterGroups,
  buildOfficeFilterGroups,
  parseChinaFilters,
  parseDealerFilters,
} from '@/features/catalogo/lib/catalog-filters'
import { legacyVehicleHref } from '@/features/catalogo/lib/legacy-vehicle-link'
import { getDealerFilterOptions } from '@/features/catalogo/queries/dealer-filter-options'
import {
  getOfficeVehicles,
  OFFICE_VEHICLES_PAGE_SIZE,
} from '@/features/catalogo/queries/office-vehicles'
import {
  asCatalogOrigin,
  asDealerStatus,
  asDealerType,
  isOfficeStatus,
  type OfficeStatus,
} from '@/features/catalogo/types'
import { getWebShowcaseSwitches } from '@/features/configuracion/queries/web-showcase'
import { isQuotingReady } from '@/features/cotizaciones/queries/new-quote'
import type { FilterSearchParams } from '@/lib/filter-params'

export const dynamic = 'force-dynamic'

/**
 * Inventario con cuatro orígenes conmutados por `?origen=`: `usa` (default,
 * `public.vehicles`, subasta Copart) es esta feature; `china`, `oficina` y
 * `dealer` vienen de `features/catalogo` (ver ese README). Server Component delgado:
 * resuelve el gate, lee los `searchParams` y baja todo por props — cada rama
 * pide solo lo que su origen necesita, no las tres en paralelo.
 */
export default async function VehiculosPage({
  searchParams,
}: {
  searchParams: Promise<FilterSearchParams>
}) {
  const sp = await searchParams
  const origen = asCatalogOrigin(sp.origen)
  const q = sp.q?.trim() ?? ''

  // Un enlace viejo que abría el drawer sigue sirviendo: va a la página del vehículo, antes de leer el listado.
  const legacyHref = legacyVehicleHref(origen, sp)
  if (legacyHref) {
    redirect(legacyHref)
  }

  const profile = await requireProfile()
  const { role } = await getPerspective()
  const canManage = role === 'admin' || role === 'owner'
  // Habilitar o quitar de la web desde el ☰ de una tarjeta, y el enlace del badge a la Vitrina: por clave, no por rol
  // (perspectiva ya aplicada), como la sección Vitrina de la ficha.
  const canPublish = (await getEffectivePermissions()).has(
    'vehicles.showcase.write',
  )

  // Mismo conmutador de tabs en los cuatro orígenes, con el enlace a la
  // papelera al lado: visible para todos los roles (la RLS de
  // `trash_batches` ya acota qué ve un asesor vs. admin/owner). El origen dealer
  // no lo lleva: una ficha dealer no va a la papelera, se archiva.
  const toolbarTop = (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <CatalogoTabs key="catalogo-tabs" active={origen} />
      {origen !== 'dealer' && (
        <IntentLink
          href="/vehiculos/papelera"
          className="btn btn-ghost btn-sm gap-1.5"
        >
          <Trash2 size={14} /> Papelera
        </IntentLink>
      )}
    </div>
  )

  if (origen === 'dealer') {
    // Las opciones de los filtros de texto (null = no se pudieron leer: el panel sale sin esos grupos y esos filtros no se
    // aplican).
    const [facets, quoteReady] = await Promise.all([
      getDealerFilterOptions(),
      isQuotingReady(),
    ])
    // Se resuelven en el servidor, dentro de la consulta por cursor; lo inválido se descarta acá y no llega a la RPC.
    const dealerFilters = parseDealerFilters(sp, facets)
    return (
      <div className="section space-y-6">
        <PageHeader
          kicker="Vehículos"
          title="Vehículos Dealer"
          subtitle="Autos de dealers de EEUU para cotizar la compra directa."
        />
        <FilterShell
          storageKey="catalogo-dealer"
          searchPlaceholder="Buscar por título, marca, modelo, VIN o dealer…"
          groups={buildDealerFilterGroups(facets, dealerFilters.priceCondition)}
          toolbarTop={toolbarTop}
          {...(canManage ? { searchTrailing: <NewVehicleButton /> } : {})}
        >
          <DealerCatalogClient
            q={q}
            status={asDealerStatus(sp.estado)}
            type={asDealerType(sp.tipo)}
            filters={dealerFilters}
            canManage={canManage}
            quoteReady={quoteReady}
          />
        </FilterShell>
      </div>
    )
  }

  if (origen === 'china') {
    const [categories, filterOptions, showcase, quoteReady] = await Promise.all(
      [
        getCatalogCategories(),
        getCatalogFilterOptions(),
        getWebShowcaseSwitches(),
        isQuotingReady(),
      ],
    )
    const filters = parseChinaFilters(sp)
    return (
      <div className="section space-y-6">
        <PageHeader
          kicker="Vehículos"
          title="Vehículos China"
          subtitle="Disponibles para importar desde China."
        />
        <FilterShell
          storageKey="catalogo-china"
          searchPlaceholder="Buscar por descripción o modelo…"
          groups={buildChinaFilterGroups(categories, filterOptions.brands)}
          toolbarTop={toolbarTop}
          {...(canManage ? { searchTrailing: <NewVehicleButton /> } : {})}
        >
          <ChinaCatalogClient
            categories={categories}
            q={q}
            {...filters}
            canManage={canManage}
            showChina={showcase.showChina}
            quoteReady={quoteReady}
            canPublish={canPublish}
          />
        </FilterShell>
      </div>
    )
  }

  if (origen === 'oficina') {
    const page = Math.max(1, parseInt(sp.page ?? '1', 10) || 1)
    const status: OfficeStatus | undefined = isOfficeStatus(sp.estado)
      ? sp.estado
      : undefined

    // Admin/owner ven también las fichas despublicadas: son quienes las publican.
    const [{ rows, total }, showcase, quoteReady] = await Promise.all([
      getOfficeVehicles({
        q,
        ...(status ? { status } : {}),
        page,
        includeInactive: canManage,
      }),
      getWebShowcaseSwitches(),
      isQuotingReady(),
    ])

    return (
      <div className="section space-y-6">
        <PageHeader
          kicker="Vehículos"
          title="Vehículos Oficina"
          subtitle="Vehículos que ya están en oficina, listos para vender."
        />
        <FilterShell
          storageKey="catalogo-oficina"
          searchPlaceholder="Buscar por marca, modelo o título…"
          groups={buildOfficeFilterGroups()}
          toolbarTop={toolbarTop}
          {...(canManage ? { searchTrailing: <NewVehicleButton /> } : {})}
        >
          <OfficeCatalogClient
            rows={rows}
            canManage={canManage}
            showOffice={showcase.showOffice}
            quoteReady={quoteReady}
            canPublish={canPublish}
          />
          <PaginationBar
            page={page}
            pageSize={OFFICE_VEHICLES_PAGE_SIZE}
            total={total}
            searchParams={sp}
            basePath="/vehiculos"
          />
        </FilterShell>
      </div>
    )
  }

  const page = Math.max(1, parseInt(sp.page ?? '1', 10) || 1)

  const [
    {
      list,
      total,
      states,
      stateMap,
      resSummary,
      quotesByVehicle,
      exchangeMode,
    },
    filterOptions,
    showcase,
    // Global, no por origen: el cotizador entero se cae si falta la configuración de CUALQUIERA de los tres
    // orígenes (ver isQuotingReady). El listado lo usa para el aviso del «+» y para «Cotizar» de cada tarjeta.
    quoteReady,
    roleSubjects,
  ] = await Promise.all([
    getVehiclesListData({ searchParams: sp, page }),
    getVehicleFilterOptions(),
    getWebShowcaseSwitches(),
    isQuotingReady(),
    getRoleSubjects(),
  ])
  // A qué fases puede mover quien mira, por fase actual: dos lecturas de configuración por página, no una por tarjeta.
  const stateTargetIds = await getListStateTargets(states ?? [], roleSubjects)
  // El «ahora» de la vitrina (¿cerró la subasta?) se fija en el servidor y baja por prop: así el
  // HTML del servidor y la hidratación dicen lo mismo.
  const now = new Date().getTime()

  return (
    <section className="section space-y-6">
      <PageHeader
        kicker="Vehículos"
        title="Vehículos USA"
        subtitle="Administra el inventario de vehículos, su disponibilidad y estado."
      />
      <FilterShell
        storageKey="vehiculos"
        searchPlaceholder="Buscar por nombre, lote…"
        groups={buildVehicleFilterGroups(filterOptions)}
        toolbarTop={toolbarTop}
        searchTrailing={<NewVehicleButton key="new-vehicle-button" />}
      >
        <UsaNewVehicleInfoModal
          key="usa-new-vehicle-info-modal"
          quoteReady={quoteReady}
        />
        {list.length === 0 ? (
          <EmptyState
            icon={<Car size={32} />}
            title="No hay vehículos"
            description="Ajusta los filtros; los vehículos se registran desde el cotizador."
          />
        ) : (
          <>
            <VehiclesListClient
              list={list}
              stateMap={stateMap}
              resSummary={resSummary}
              quotesByVehicle={quotesByVehicle}
              exchangeMode={exchangeMode}
              showUsa={showcase.showUsa}
              now={now}
              quoteReady={quoteReady}
              canPublish={canPublish}
              canManageAll={canManage}
              currentUserId={profile.id}
              stateTargetIds={stateTargetIds}
            />
            <PaginationBar
              page={page}
              pageSize={VEHICLES_LIST_PAGE_SIZE}
              total={total}
              searchParams={sp}
              basePath="/vehiculos"
            />
          </>
        )}
      </FilterShell>
    </section>
  )
}
