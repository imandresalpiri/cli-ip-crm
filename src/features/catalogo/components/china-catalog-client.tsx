'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Ship } from 'lucide-react'
import { EmptyState } from '@/components/ui/ui'
import { SimplePagination } from '@/components/ui/simple-pagination'
import { useUrlState } from '@/hooks/use-url-state'
import {
  fetchCatalogVehicles,
  CATALOG_VEHICLES_PAGE_SIZE,
} from '@/features/cotizaciones/china/queries/catalog-vehicles.client'
import { CatalogVehicleModal } from '@/features/cotizaciones/china/components/quote/catalog-vehicle-modal'
import { ChinaVehicleCard } from '@/features/catalogo/components/china-vehicle-card'
import { useCurrentReturnTo } from '@/hooks/use-return-to'
import { useVisitedSnapshot } from '@/lib/visited-store'
import { chinaWebVisibility } from '@/features/catalogo/lib/web-visibility'
import type {
  CatalogBodyStyle,
  CatalogCategory,
  CatalogDrivetrain,
  CatalogFuelType,
  TransmissionType,
} from '@/types/database'
import type { CatalogVehicleCard } from '@/features/cotizaciones/types'

/**
 * Tab China de `/vehiculos`.
 *
 * Reutiliza lo que ya existe en `features/cotizaciones/china` **sin moverlo**:
 * el fetcher paginado (`fetchCatalogVehicles`) y, para el alta (`?nuevo=1`), el
 * editor completo (`CatalogVehicleModal`). El detalle es la página
 * `/vehiculos/china/[id]`, que abre toda la tarjeta.
 *
 * Lo que NO se reutiliza es `CatalogPickerList`: es un *picker* del cotizador
 * —vive dentro de `QuotePickerListShell` y su API gira alrededor de
 * `selectedVehicle` / `onSelect` / `onUnlink`, es decir "vincular este vehículo
 * a la cotización"—. Fuera de una cotización esos controles no significan nada,
 * así que la grilla de navegación es propia y son ~40 líneas.
 *
 * A diferencia del tab Oficina, la lista se pide desde el browser: el fetcher
 * de China ya es cliente y pagina server-side contra PostgREST. Reescribirlo
 * como query `server-only` solo para esta página sería duplicarlo.
 */
export function ChinaCatalogClient({
  categories,
  q,
  categoryId,
  brands,
  yearMin,
  yearMax,
  fuelTypes,
  drivetrains,
  transmissions,
  bodyStyles,
  condition,
  canManage,
  showChina,
  quoteReady,
  canPublish,
}: {
  categories: CatalogCategory[]
  q: string
  categoryId: string
  /** Ficha técnica: los seis campos + condición ya parseados de la URL. */
  brands: string[]
  yearMin: number | null
  yearMax: number | null
  fuelTypes: CatalogFuelType[]
  drivetrains: CatalogDrivetrain[]
  transmissions: TransmissionType[]
  bodyStyles: CatalogBodyStyle[]
  condition: string | null
  canManage: boolean
  /**
   * `web_settings.show_china`. Sin él no se puede decir si publicar un
   * vehículo tiene algún efecto visible: la vista pública de China lo exige
   * junto con `is_public`, `is_active` y la categoría activa.
   */
  showChina: boolean
  quoteReady: boolean
  /** `vehicles.showcase.write`: habilitar o quitar de la web, y el enlace del badge a la Vitrina de la ficha. */
  canPublish: boolean
}) {
  const router = useRouter()
  // La página vive en la URL (`?page=`) para que volver de una ficha deje la lista igual. Los filtros la borran
  // al cambiar (`useFilterParams`).
  const [pageParam, setPageParam] = useUrlState('page', { history: 'push' })
  const page = Math.max(1, Math.trunc(Number(pageParam)) || 1)
  const [rows, setRows] = useState<CatalogVehicleCard[]>([])
  const [total, setTotal] = useState(0)
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState(false)
  const [refreshToken, setRefreshToken] = useState(0)

  // La URL del listado (filtros y página): la ficha la recibe como `returnTo` y «Volver» la restaura.
  const returnTo = useCurrentReturnTo()
  const visited = useVisitedSnapshot()
  const lastVisitedAt = visited.lastAt('catalog-china')
  const [editorOpen, setEditorOpen] = useState(false)

  // Ver el comentario equivalente en `office-catalog-client.tsx`: mismo
  // contrato `?nuevo=1` y mismo motivo para el ref.
  const [nuevoParam, setNuevoParam] = useUrlState('nuevo', {
    history: 'push',
  })
  const openedViaUrl = useRef(false)

  useEffect(() => {
    if (canManage && nuevoParam === '1') {
      openedViaUrl.current = true
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setEditorOpen(true)
    } else if (openedViaUrl.current && nuevoParam !== '1') {
      openedViaUrl.current = false
      setEditorOpen(false)
    }
  }, [canManage, nuevoParam])

  function closeEditor() {
    openedViaUrl.current = false
    setEditorOpen(false)
    if (nuevoParam) {
      setNuevoParam(null)
    }
  }

  const searching = q.trim().length > 0

  useEffect(() => {
    let active = true
    fetchCatalogVehicles({
      q,
      ...(searching ? {} : categoryId ? { categoryId } : {}),
      brands,
      yearMin: yearMin ?? undefined,
      yearMax: yearMax ?? undefined,
      fuelTypes,
      drivetrains,
      transmissions,
      bodyStyles,
      condition: condition ?? undefined,
      page,
      includeInactive: canManage,
      allImages: true,
    })
      .then((res) => {
        if (!active) {
          return
        }
        // Un «volver» o un enlace pueden apuntar a una página que ya no existe: a la última que sí.
        if (res.rows.length === 0 && page > 1) {
          const last = Math.ceil(res.total / CATALOG_VEHICLES_PAGE_SIZE)
          setPageParam(last > 1 && last < page ? String(last) : null, {
            history: 'replace',
          })
          return
        }
        setRows(res.rows)
        setTotal(res.total)
        setError(false)
        setLoaded(true)
      })
      .catch(() => {
        if (active) {
          setError(true)
          setLoaded(true)
        }
      })
    return () => {
      active = false
    }
  }, [
    q,
    searching,
    categoryId,
    brands,
    yearMin,
    yearMax,
    fuelTypes,
    drivetrains,
    transmissions,
    bodyStyles,
    condition,
    page,
    refreshToken,
    canManage,
    setPageParam,
  ])

  const totalPages = Math.ceil(total / CATALOG_VEHICLES_PAGE_SIZE)

  // `getCatalogCategories()` trae también las inactivas (el editor las ofrece
  // marcadas), así que el mapa alcanza para resolver la cuarta condición de
  // `web.vehiculos_china` sin una lectura extra. Una categoría ausente queda
  // en `null`: "no se puede afirmar", no "inactiva".
  const categoryActiveById = new Map(categories.map((c) => [c.id, c.is_active]))

  function visibilityOf(v: CatalogVehicleCard) {
    return chinaWebVisibility({
      isPublic: v.is_public,
      isActive: v.is_active,
      deletedAt: v.deleted_at,
      categoryActive: categoryActiveById.get(v.category_id) ?? null,
      publicPriceUsd: v.public_price_usd,
      imageCount: v.images.length,
      showcaseOn: showChina,
    })
  }

  return (
    <div className="space-y-4">
      {!loaded ? (
        <p className="py-12 text-center text-sm text-(--color-ink-faint)">
          <Loader2 size={15} className="mr-1 inline animate-spin" />
          Cargando catálogo…
        </p>
      ) : error ? (
        <p className="rounded border border-(--color-rust)/40 bg-(--color-rust)/5 px-3 py-2 text-sm text-(--color-rust)">
          No se pudo cargar el catálogo China.
        </p>
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<Ship size={32} />}
          title="Sin resultados"
          description={
            searching
              ? 'Ningún vehículo del catálogo China coincide con la búsqueda.'
              : 'Todavía no hay vehículos en esta categoría.'
          }
        />
      ) : (
        <>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(280px,1fr))] gap-6">
            {rows.map((v) => {
              const visitedAt = visited.at('catalog-china', v.id)
              return (
                <ChinaVehicleCard
                  key={v.id}
                  vehicle={v}
                  visitedAt={visitedAt}
                  isLastVisited={
                    visitedAt != null && visitedAt === lastVisitedAt
                  }
                  webVisibility={visibilityOf(v)}
                  returnTo={returnTo}
                  categories={categories}
                  quoteReady={quoteReady}
                  canManage={canManage}
                  canPublish={canPublish}
                  onChanged={() => setRefreshToken((t) => t + 1)}
                />
              )
            })}
          </div>

          <SimplePagination
            page={page}
            totalPages={totalPages}
            onChange={(next) => setPageParam(next > 1 ? String(next) : null)}
          />
        </>
      )}

      {editorOpen && (
        <CatalogVehicleModal
          open={editorOpen}
          onClose={closeEditor}
          categories={categories}
          vehicle={null}
          onSaved={() => {
            setRefreshToken((t) => t + 1)
            router.refresh()
          }}
        />
      )}
    </div>
  )
}
