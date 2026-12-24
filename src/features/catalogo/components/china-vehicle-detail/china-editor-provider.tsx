'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { CatalogVehicleModal } from '@/features/cotizaciones/china/components/quote/catalog-vehicle-modal'
import {
  VehicleEditorProvider,
  type VehicleEditor,
} from '@/features/catalogo/components/vehicle-detail/editor-context'
import type { CatalogVehicleCard } from '@/features/cotizaciones/types'
import type { CatalogCategory } from '@/types/database'

/**
 * Monta el editor de la ficha de China (el modal del catálogo, con sus fotos) y deja que el ☰ y «Cambiar fotos» lo abran.
 * Sin `canManage` no hay editor ni proveedor.
 */
export function ChinaEditorProvider({
  vehicle,
  categories,
  canManage,
  onSaved,
  children,
}: {
  vehicle: CatalogVehicleCard
  categories: CatalogCategory[]
  canManage: boolean
  /** Además de refrescar la página: el listado de China se pide desde el browser y lo vuelve a pedir con esto. */
  onSaved?: (() => void) | undefined
  children: React.ReactNode
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const editor: VehicleEditor = { open: () => setOpen(true) }

  if (!canManage) {
    return <>{children}</>
  }
  return (
    <VehicleEditorProvider value={editor}>
      {children}
      {open && (
        <CatalogVehicleModal
          open={open}
          onClose={() => setOpen(false)}
          categories={categories}
          vehicle={vehicle}
          onSaved={() => {
            router.refresh()
            onSaved?.()
          }}
        />
      )}
    </VehicleEditorProvider>
  )
}
