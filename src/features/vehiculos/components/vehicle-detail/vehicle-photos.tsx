'use client'

import { useState } from 'react'
import { DetailPhotos } from '@/components/detail-page'
import { VehicleImagesModal } from '@/features/vehiculos/components/VehicleImagesModal'
import { vehicleImageUrls } from '@/features/vehiculos/lib/vehicle-images'
import type { Vehicle } from '@/types/database'

/**
 * Columna 1 de la ficha de USA: sus fotos en `DetailPhotos`, con «Cambiar fotos» abriendo el editor de siempre.
 */
export function VehiclePhotos({ vehicle }: { vehicle: Vehicle }) {
  const [managing, setManaging] = useState(false)

  return (
    <>
      <DetailPhotos
        images={vehicleImageUrls(vehicle)}
        name={vehicle.name}
        onManage={() => setManaging(true)}
      />
      <VehicleImagesModal
        open={managing}
        onClose={() => setManaging(false)}
        vehicle={vehicle}
      />
    </>
  )
}
