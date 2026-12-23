'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Pencil, Trash2 } from 'lucide-react'
import { DetailMenu, type DetailMenuItem } from '@/components/detail-page'
import { useTrashConfirm } from '@/features/vehiculos/components/trash/use-trash-confirm'
import type { Vehicle } from '@/types/database'
import { EditVehicleModal } from './edit-vehicle-modal'

/**
 * El ☰ de la cabecera de la ficha de USA: Editar (el mismo modal del cotizador) y Eliminar (manda a la papelera con su
 * confirmación en vivo, `useTrashConfirm`: bloqueos y avisos los dice la RPC, no la pantalla). Eliminar sólo se ofrece a quien
 * puede (`canDelete`: dueño, admin o quien dio de alta el vehículo); Editar, como siempre, a quien llega a la ficha.
 */
export function VehicleActionsMenu({
  vehicle,
  canDelete,
}: {
  vehicle: Vehicle
  canDelete: boolean
}) {
  const router = useRouter()
  const [editing, setEditing] = useState(false)
  const { requestTrash, dialog } = useTrashConfirm()

  async function handleDelete() {
    const ok = await requestTrash([{ origin: 'usa', id: vehicle.id }])
    if (ok) {
      router.push('/vehiculos')
    }
  }

  const items: DetailMenuItem[] = [
    {
      key: 'edit',
      label: 'Editar',
      icon: <Pencil size={14} />,
      onSelect: () => setEditing(true),
    },
    ...(canDelete
      ? [
          {
            key: 'delete',
            label: 'Eliminar',
            icon: <Trash2 size={14} />,
            tone: 'danger' as const,
            onSelect: () => void handleDelete(),
          },
        ]
      : []),
  ]

  return (
    <>
      <DetailMenu items={items} />
      <EditVehicleModal
        open={editing}
        onClose={() => setEditing(false)}
        vehicle={vehicle}
      />
      {dialog}
    </>
  )
}
