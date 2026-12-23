'use client'

import { useState } from 'react'
import { DealerVehicleModal } from '@/features/catalogo/components/dealer-vehicle-modal'
import {
  VehicleEditorProvider,
  type VehicleEditor,
} from '@/features/catalogo/components/vehicle-detail/editor-context'
import type { DealerVehicleDetail } from '@/features/catalogo/types'

/**
 * Monta el editor de la ficha dealer y deja que el ☰ y «Cambiar fotos» lo abran. Sin `canManage` no hay editor ni proveedor.
 * Sin `router.refresh()`: las actions revalidan y eso vuelve a pintar la página.
 */
export function DealerEditorProvider({
  detail,
  canManage,
  children,
}: {
  detail: DealerVehicleDetail
  canManage: boolean
  children: React.ReactNode
}) {
  const [open, setOpen] = useState(false)
  const editor: VehicleEditor = { open: () => setOpen(true) }

  if (!canManage) {
    return <>{children}</>
  }
  return (
    <VehicleEditorProvider value={editor}>
      {children}
      {open && (
        <DealerVehicleModal
          detail={detail}
          onClose={() => setOpen(false)}
          onSaved={() => {}}
        />
      )}
    </VehicleEditorProvider>
  )
}
