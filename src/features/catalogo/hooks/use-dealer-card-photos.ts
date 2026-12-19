'use client'

import { useEffect, useRef, useState } from 'react'
import { fetchDealerVehiclePhotos } from '@/features/catalogo/queries/dealer-vehicles.client'
import type { DealerVehicleRow } from '@/features/catalogo/types'

/**
 * Las fotos de las tarjetas de la pestaña Dealer, pedidas por tanda: cada vez que la lista suma fichas se piden las de
 * ésas y nada más. Si el pedido falla, las tarjetas se quedan con su portada y se reintenta con la próxima tanda.
 */
export function useDealerCardPhotos(
  rows: readonly DealerVehicleRow[],
): ReadonlyMap<string, string[]> {
  const [photos, setPhotos] = useState<ReadonlyMap<string, string[]>>(
    () => new Map(),
  )
  const asked = useRef(new Set<string>())

  useEffect(() => {
    // Sin portada no hay fotos que pedir.
    const ids = rows
      .filter((r) => r.cover_url && !asked.current.has(r.id))
      .map((r) => r.id)
    if (ids.length === 0) {
      return
    }
    ids.forEach((id) => asked.current.add(id))
    fetchDealerVehiclePhotos(ids)
      .then((more) => setPhotos((prev) => new Map([...prev, ...more])))
      .catch(() => ids.forEach((id) => asked.current.delete(id)))
  }, [rows])

  return photos
}
