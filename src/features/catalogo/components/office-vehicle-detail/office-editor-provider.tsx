'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { fetchOfficeVehicleForEdit } from '@/features/catalogo/queries/office-vehicle-edit.client'
import { OfficeVehicleModal } from '@/features/catalogo/components/office-vehicle-modal'
import {
  VehicleEditorProvider,
  type VehicleEditor,
} from '@/features/catalogo/components/vehicle-detail/editor-context'
import type { OfficeVehicle } from '@/types/database'

/**
 * Monta el editor de la ficha de Oficina y deja que el ☰ y «Cambiar fotos» lo abran. La ficha completa (con sus campos
 * internos) se pide al abrir, no por props: así el candado del modo Live sobre «Interno» no condiciona poder editar. Sin
 * `canManage` no hay editor ni proveedor.
 */
export function OfficeEditorProvider({
  vehicleId,
  canManage,
  children,
}: {
  vehicleId: string
  canManage: boolean
  children: React.ReactNode
}) {
  const [editing, setEditing] = useState<OfficeVehicle | null>(null)
  const [loading, setLoading] = useState(false)

  async function open() {
    if (loading) {
      return
    }
    setLoading(true)
    try {
      const full = await fetchOfficeVehicleForEdit(vehicleId)
      if (!full) {
        toast.error('No se encontró el vehículo.')
        return
      }
      setEditing(full)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo abrir el editor')
    } finally {
      setLoading(false)
    }
  }

  if (!canManage) {
    return <>{children}</>
  }
  const editor: VehicleEditor = { open: () => void open() }
  return (
    <VehicleEditorProvider value={editor}>
      {children}
      {editing && (
        <OfficeVehicleModal
          open
          onClose={() => setEditing(null)}
          vehicle={editing}
        />
      )}
    </VehicleEditorProvider>
  )
}
