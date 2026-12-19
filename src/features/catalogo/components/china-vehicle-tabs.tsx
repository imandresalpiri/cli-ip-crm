'use client'

import { useRouter } from 'next/navigation'
import { ChinaVehicleDetailBody } from '@/features/catalogo/components/china-vehicle-detail/china-vehicle-detail-body'
import { useUnsavedPriceGuard } from '@/features/catalogo/hooks/use-unsaved-price-guard'
import type { DetailTabItem } from '@/components/ui/detail-tabs'
import type { WebVisibility } from '@/components/ui/publish-to-web'
import type { CatalogVehicleCard } from '@/features/cotizaciones/types'

/**
 * Envuelve `ChinaVehicleDetailBody` para la ficha: la página que lo usa es un
 * Server Component y no puede pasarle un `onSaved` que llame
 * `router.refresh()` directamente.
 */
export function ChinaVehicleTabs({
  vehicle,
  canManage,
  canPublish,
  extraTabs,
  webVisibility,
}: {
  vehicle: CatalogVehicleCard
  canManage: boolean
  /** `vehicles.showcase.write`, resuelto en el servidor (page.tsx). */
  canPublish: boolean
  extraTabs: DetailTabItem[]
  /** Resuelto en el servidor (page.tsx), que es donde viven la categoría y
   *  los interruptores de `web_settings`. */
  webVisibility?: WebVisibility | undefined
}) {
  const router = useRouter()
  const { onDirtyChange, dialog } = useUnsavedPriceGuard()

  return (
    <>
      <ChinaVehicleDetailBody
        vehicle={vehicle}
        tabParam="vtab"
        canManage={canManage}
        canPublish={canPublish}
        onDirtyChange={onDirtyChange}
        onSaved={() => router.refresh()}
        extraTabs={extraTabs}
        {...(webVisibility ? { webVisibility } : {})}
      />
      {dialog}
    </>
  )
}
