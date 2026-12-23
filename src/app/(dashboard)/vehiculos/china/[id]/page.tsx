import { notFound } from 'next/navigation'
import { FileText, Globe, Info, Paperclip } from 'lucide-react'
import { requireProfile } from '@/features/auth/lib/auth'
import { getPerspective } from '@/lib/layout/perspective'
import { getEffectivePermissions } from '@/features/auth/lib/permissions'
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
import { RETURN_TO_PARAM, sanitizeReturnTo } from '@/lib/return-to'
import { chinaWebVisibility } from '@/features/catalogo/lib/web-visibility'
import { getWebShowcaseSwitches } from '@/features/configuracion/queries/web-showcase'
import { getCatalogVehicle } from '@/features/catalogo/queries/catalog-vehicles'
import { getCatalogCategories } from '@/features/catalogo/queries/catalog-categories'
import { isQuotingReady } from '@/features/cotizaciones/queries/new-quote'
import { CatalogPhotos } from '@/features/catalogo/components/vehicle-detail/catalog-photos'
import { ChinaEditorProvider } from '@/features/catalogo/components/china-vehicle-detail/china-editor-provider'
import { ChinaHeaderActions } from '@/features/catalogo/components/china-vehicle-detail/china-header-actions'
import { ChinaPriceCard } from '@/features/catalogo/components/china-vehicle-detail/china-price-card'
import { ChinaSummarySection } from '@/features/catalogo/components/china-vehicle-detail/china-summary-section'
import { ChinaWebShowcase } from '@/features/catalogo/components/china-vehicle-detail/china-web-showcase'
import { FichaTecnicaSection } from '@/features/catalogo/components/china-vehicle-detail/ficha-tecnica-section'
import { CotizacionesTab } from '@/features/vehiculos/components/vehicle-detail-sections/cotizaciones-tab'
import { getQuoteDisplaySettings } from '@/features/cotizaciones/queries/quotes-list'
import { displayDefaultsFor } from '@/features/configuracion/lib/quote-settings'

export const dynamic = 'force-dynamic'

export default async function ChinaVehicleDetailPage({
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
  // ya aplicada) y no habilita editar compra China, FOB ni ficha técnica.
  const canPublish = (await getEffectivePermissions()).has(
    'vehicles.showcase.write',
  )

  const [vehicle, categories, showcase, quoteReady] = await Promise.all([
    getCatalogVehicle(id),
    getCatalogCategories(),
    getWebShowcaseSwitches(),
    isQuotingReady(),
  ])
  if (!vehicle) {
    notFound()
  }

  const category = categories.find((c) => c.id === vehicle.category_id)

  // El modo de cambio con el que se ven las cotizaciones que no traen el suyo
  // (las antiguas): el default de este origen.
  const quoteExchangeMode = displayDefaultsFor(
    (await getQuoteDisplaySettings()).defaults,
    'china',
  ).exchangeMode

  const webVisibility = chinaWebVisibility({
    isPublic: vehicle.is_public,
    isActive: vehicle.is_active,
    deletedAt: vehicle.deleted_at,
    categoryActive: category?.is_active ?? null,
    publicPriceUsd: vehicle.public_price_usd,
    imageCount: vehicle.images.length,
    showcaseOn: showcase.showChina,
  })
  // La sección Vitrina y el enlace a ella van por clave, no por rol.
  const hasShowcase = canPublish

  const sections: DetailSectionItem[] = [
    {
      key: 'resumen',
      label: 'Resumen',
      icon: <Info size={15} />,
      content: <ChinaSummarySection vehicle={vehicle} category={category} />,
    },
    {
      key: 'ficha',
      label: 'Ficha técnica',
      icon: <Paperclip size={15} />,
      lazy: true,
      content: <FichaTecnicaSection vehicle={vehicle} canManage={canManage} />,
    },
    {
      key: 'cotizaciones',
      label: 'Cotizaciones',
      icon: <FileText size={15} />,
      lazy: true,
      content: (
        <CotizacionesTab
          link={{ column: 'catalog_vehicle_id', id: vehicle.id }}
          exchangeMode={quoteExchangeMode}
          urlParam="vcot"
          title="Cotizaciones de este modelo"
          emptyMessage="Todavía no hay cotizaciones de este modelo."
          currentUserId={profile.id}
          currentUserRole={role}
          advisor={{
            name: profile.full_name ?? null,
            phone: profile.phone ?? null,
          }}
        />
      ),
    },
    ...(hasShowcase
      ? [
          {
            key: 'vitrina',
            label: 'Vitrina',
            icon: <Globe size={15} />,
            content: (
              <ChinaWebShowcase vehicle={vehicle} visibility={webVisibility} />
            ),
          },
        ]
      : []),
  ]

  return (
    <div className="section space-y-6">
      <MarkVisited kind="catalog-china" id={id} />
      <BackLink
        href={returnTo ?? '/vehiculos?origen=china'}
        label="Catálogo China"
        direct={returnTo != null}
      />

      <ChinaEditorProvider
        vehicle={vehicle}
        categories={categories}
        canManage={canManage}
      >
        <DetailShell
          urlParam="vtab"
          ariaLabel="Secciones del vehículo"
          sections={sections}
          header={
            <DetailHeader
              origin={<OriginTag source="china" />}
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
                  {category && <span className="badge">{category.name}</span>}
                  {/* `is_active` es el catálogo interno (si se ofrece al
                      cotizar), no la vitrina web: ésa va en el badge de al lado. */}
                  <span className="badge">
                    {vehicle.is_active ? 'Activo' : 'Inactivo'}
                  </span>
                </>
              }
              title={vehicle.description}
              identifiers={[]}
              actions={
                <ChinaHeaderActions
                  vehicle={vehicle}
                  canManage={canManage}
                  quoteReady={quoteReady}
                />
              }
            />
          }
          media={
            <CatalogPhotos
              images={vehicle.images.map((i) => i.url)}
              name={vehicle.description}
            />
          }
          summary={<ChinaPriceCard vehicle={vehicle} canManage={canManage} />}
        />
      </ChinaEditorProvider>
    </div>
  )
}
