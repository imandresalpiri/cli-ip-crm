'use client'

import {
  PublishToWebPanel,
  type WebVisibility,
} from '@/components/ui/publish-to-web'
import { setOfficeVehiclePublishing } from '@/features/catalogo/actions/publish-actions'
import type { OfficeVehicleCard } from '@/features/catalogo/types'

/**
 * La sección «Vitrina» de la ficha de Oficina: publicar es una decisión aparte de editar la ficha. El precio público **es** el
 * de la ficha, así que este origen no tiene override. Sin `onSaved`: la action revalida y su respuesta ya trae la ficha nueva.
 */
export function OfficeWebShowcase({
  vehicle,
  visibility,
}: {
  vehicle: OfficeVehicleCard
  visibility: WebVisibility
}) {
  return (
    <PublishToWebPanel
      visibility={visibility}
      defaultsPublic
      canManage
      highlight={vehicle.public_highlight}
      priceSource="Sale del «Precio» en USD de la ficha — el mismo que edita el editor de precio de la columna de precio. Oficina no tiene un precio público aparte: lo que se cobra es lo que se publica."
      internalNote="El piso de negociación no sale al sitio ni se lee desde esta pantalla: la ficha del catálogo ni siquiera lo trae."
      onChange={(patch) => setOfficeVehiclePublishing(vehicle.id, patch)}
    />
  )
}
