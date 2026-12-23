'use client'

import { useRouter } from 'next/navigation'
import {
  PublishToWebPanel,
  type WebVisibility,
} from '@/components/ui/publish-to-web'
import { setCatalogVehiclePublishing } from '@/features/catalogo/actions/publish-actions'
import type { CatalogVehicleCard } from '@/features/cotizaciones/types'

/**
 * La sección «Vitrina» de la ficha de China. Es una sección aparte, y no un campo del editor: publicar es una decisión distinta
 * de editar la ficha, y los controles no quedan al lado del precio de compra ni del FOB, que son costo interno y no salen al
 * sitio por ninguna columna de `web.vehiculos_china`. Existe sólo porque la página es un Server Component y no puede pasarle
 * el `onChange`.
 */
export function ChinaWebShowcase({
  vehicle,
  visibility,
}: {
  vehicle: CatalogVehicleCard
  visibility: WebVisibility
}) {
  const router = useRouter()
  return (
    <PublishToWebPanel
      visibility={visibility}
      defaultsPublic={false}
      canManage
      highlight={vehicle.public_highlight}
      priceOverride={{
        usd: vehicle.public_price_usd,
        note: vehicle.public_price_note,
      }}
      priceSource="Hoy el sitio publica este número tal cual. Cuando exista el rango automático (docs/precio-publico.md) el precio se va a derivar de la fórmula del cotizador, y este campo pasa a ser el override de la BASE de ese cálculo: si tiene valor, manda y la fórmula no corre para este vehículo. No es un precio paralelo ni convive con el calculado."
      internalNote="La «Compra China» y el FOB de la columna de precio son costo de compra: no salen al sitio por ninguna columna de la vista pública, y este campo no se deriva de ellos."
      onChange={(patch) => setCatalogVehiclePublishing(vehicle.id, patch)}
      onSaved={() => router.refresh()}
    />
  )
}
