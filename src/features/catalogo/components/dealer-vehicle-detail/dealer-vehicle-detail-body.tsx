'use client'

import { FileText, Images, Info } from 'lucide-react'
import { DetailTabs, type DetailTabItem } from '@/components/ui/detail-tabs'
import { CotizacionesTab } from '@/features/vehiculos/components/vehicle-detail-sections/cotizaciones-tab'
import type {
  DealerQuotesContext,
  DealerVehicleDetail,
} from '@/features/catalogo/types'
import { ResumenTab } from './resumen-tab'
import { FotosTab } from './fotos-tab'

/**
 * Cuerpo del detalle de una ficha dealer: Resumen · Fotos · Cotizaciones. Sin «Vitrina» (las
 * fichas dealer no salen al sitio público) y sin «Ficha técnica». La pestaña Cotizaciones reutiliza la de `vehiculos` y deja juntas las dos de una pareja 20/40 pies.
 */
export function DealerVehicleDetailBody({
  detail,
  tabParam,
  canManage,
  onEdit,
  quotes,
}: {
  detail: DealerVehicleDetail
  /** Param de la URL donde guardar el tab activo; sin él, estado local. */
  tabParam?: string | undefined
  canManage?: boolean | undefined
  onEdit?: (() => void) | undefined
  /** Sin esto la pestaña Cotizaciones no se monta. */
  quotes?: DealerQuotesContext | undefined
}) {
  const tabs: DetailTabItem[] = [
    {
      key: 'resumen',
      label: 'Resumen',
      showLabel: false,
      icon: <Info size={14} />,
      content: <ResumenTab detail={detail} />,
    },
    {
      key: 'fotos',
      label: 'Fotos',
      showLabel: false,
      icon: <Images size={14} />,
      count: detail.images.length,
      content: (
        <FotosTab detail={detail} canManage={canManage} onEdit={onEdit} />
      ),
    },
    ...(quotes
      ? [
          {
            key: 'cotizaciones',
            label: 'Cotizaciones',
            showLabel: false,
            icon: <FileText size={14} />,
            content: (
              <CotizacionesTab
                link={{ column: 'dealer_vehicle_id', id: detail.vehicle.id }}
                exchangeMode={quotes.exchangeMode}
                urlParam="dcot"
                title="Cotizaciones de esta ficha"
                emptyMessage="Todavía no hay cotizaciones de esta ficha."
                currentUserId={quotes.currentUserId}
                currentUserRole={quotes.currentUserRole}
                advisor={quotes.advisor}
              />
            ),
          },
        ]
      : []),
  ]

  return (
    <DetailTabs
      key={detail.vehicle.id}
      tabs={tabs}
      ariaLabel="Detalle de la ficha dealer"
      defaultKey="resumen"
      {...(tabParam ? { urlParam: tabParam } : {})}
    />
  )
}
