'use client'

import { useEffect, useRef, useState } from 'react'
import { Plus, Building2 } from 'lucide-react'
import { EmptyState } from '@/components/ui/ui'
import { useUrlState } from '@/hooks/use-url-state'
import { useCurrentReturnTo } from '@/hooks/use-return-to'
import { useVisitedSnapshot } from '@/lib/visited-store'
import { officeWebVisibility } from '@/features/catalogo/lib/web-visibility'
import type {
  OfficeStatus,
  OfficeVehicleCard as Card,
} from '@/features/catalogo/types'
import { OfficeVehicleCard } from './office-vehicle-card'
import { OfficeVehicleModal } from './office-vehicle-modal'

/**
 * Grid del catálogo Oficina y el formulario de alta. El detalle es la página
 * `/vehiculos/oficina/[id]`, que abre toda la tarjeta.
 *
 * Recibe las filas ya resueltas por la página (Server Component): acá no se
 * consulta Supabase.
 */
export function OfficeCatalogClient({
  rows,
  canManage,
  showOffice,
  quoteReady,
  canPublish,
}: {
  rows: Card[]
  canManage: boolean
  /**
   * `web_settings.show_office`. La vitrina de Oficina lo exige junto con
   * `is_public`, `is_active` y `status = 'available'`: sin él no se puede
   * decir si publicar tiene efecto visible.
   */
  showOffice: boolean
  quoteReady: boolean
  /** `vehicles.showcase.write`: habilitar o quitar de la web, y el enlace del badge a la Vitrina de la ficha. */
  canPublish: boolean
}) {
  // La URL del listado (filtros y página): la ficha la recibe como `returnTo` y «Volver» la restaura.
  const returnTo = useCurrentReturnTo()
  const visited = useVisitedSnapshot()
  const lastVisitedAt = visited.lastAt('catalog-office')
  const [editorOpen, setEditorOpen] = useState(false)

  // El botón "+" de la fila de búsqueda (fuera de este componente, ver
  // `NewVehicleButton`) abre el editor escribiendo `?nuevo=1`. El ref marca
  // que ESTA apertura vino de la URL, para no interferir con aperturas
  // locales (EmptyState): si el param desaparece por fuera
  // (Back) solo cerramos si fuimos nosotros quienes lo abrimos por URL.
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

  function visibilityOf(v: Card) {
    return officeWebVisibility({
      isPublic: v.is_public,
      isActive: v.is_active,
      deletedAt: v.deleted_at,
      status: (v.status as OfficeStatus) ?? 'available',
      priceUsd: v.price_usd,
      imageCount: v.images.length,
      showcaseOn: showOffice,
    })
  }

  return (
    <div className="space-y-4">
      {rows.length === 0 ? (
        <EmptyState
          icon={<Building2 size={32} />}
          title="Sin vehículos en oficina"
          description={
            canManage
              ? 'Añade el primer vehículo listo para vender.'
              : 'Todavía no hay vehículos cargados en este catálogo.'
          }
          action={
            canManage ? (
              <button
                type="button"
                onClick={() => setEditorOpen(true)}
                className="btn btn-copper btn-sm gap-1"
              >
                <Plus size={15} /> Nuevo vehículo
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(280px,1fr))] gap-6">
          {rows.map((v) => {
            const visitedAt = visited.at('catalog-office', v.id)
            return (
              <OfficeVehicleCard
                key={v.id}
                vehicle={v}
                visitedAt={visitedAt}
                isLastVisited={visitedAt != null && visitedAt === lastVisitedAt}
                webVisibility={visibilityOf(v)}
                returnTo={returnTo}
                quoteReady={quoteReady}
                canManage={canManage}
                canPublish={canPublish}
              />
            )
          })}
        </div>
      )}

      {editorOpen && (
        <OfficeVehicleModal
          open={editorOpen}
          onClose={closeEditor}
          vehicle={null}
        />
      )}
    </div>
  )
}
