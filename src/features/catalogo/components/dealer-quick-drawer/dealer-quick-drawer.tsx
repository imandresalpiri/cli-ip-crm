'use client'

import { Loader2 } from 'lucide-react'
import { Drawer } from '@/components/ui/drawer'
import { OriginTag } from '@/components/ui/origin-tag'
import { DealerVehicleActions } from '@/features/catalogo/components/dealer-vehicle-actions'
import type {
  DealerQuotesContext,
  DealerVehicleDetail,
} from '@/features/catalogo/types'
import { DealerQuickDrawerBody } from './dealer-quick-drawer-body'

/**
 * Drawer lateral con el detalle de una ficha dealer. `detail` llega del servidor
 * (la página la lee por id); mientras llega —`open` sin `detail`— se muestra
 * cargando, para que el clic en una tarjeta responda al instante.
 *
 * El pie son las acciones de la ficha (`DealerVehicleActions`), las mismas de su página.
 */
export function DealerQuickDrawer({
  open,
  detail,
  onClose,
  tabParam,
  quoteReady,
  canManage,
  onEdit,
  onChanged,
  onDeleted,
  quotes,
}: {
  open: boolean
  detail: DealerVehicleDetail | null
  onClose: () => void
  /** Param de la URL donde guardar el tab activo. */
  tabParam?: string | undefined
  quoteReady?: boolean | undefined
  canManage?: boolean | undefined
  onEdit?: (() => void) | undefined
  /** Tras archivar o desarchivar: la lista (que se lee desde el navegador) se vuelve a pedir. */
  onChanged: () => void
  /** Tras borrar: la lista se vuelve a pedir y el id ya no es una ficha «que no existe». */
  onDeleted: (id: string) => void
  /** La pestaña Cotizaciones de la ficha; sin esto no se monta. */
  quotes?: DealerQuotesContext | undefined
}) {
  const v = detail?.vehicle ?? null

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={v?.title ?? 'Ficha dealer'}
      headerExtra={<OriginTag source="dealer" />}
      side="right"
      size="lg"
      footer={
        v && (
          <DealerVehicleActions
            key={v.id}
            vehicle={v}
            quoteReady={quoteReady}
            canManage={canManage}
            onEdit={onEdit}
            onChanged={onChanged}
            onDeleted={(id) => {
              onDeleted(id)
              onClose()
            }}
          />
        )
      }
    >
      {detail ? (
        <DealerQuickDrawerBody
          detail={detail}
          {...(tabParam ? { tabParam } : {})}
          canManage={canManage}
          onEdit={onEdit}
          quotes={quotes}
        />
      ) : (
        <p className="py-12 text-center text-sm text-(--color-ink-faint)">
          <Loader2 size={15} className="mr-1 inline animate-spin" />
          Cargando ficha…
        </p>
      )}
    </Drawer>
  )
}
