'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { DealerVehicleDetailBody } from '@/features/catalogo/components/dealer-vehicle-detail/dealer-vehicle-detail-body'
import { DealerVehicleActions } from '@/features/catalogo/components/dealer-vehicle-actions'
import { DealerVehicleModal } from '@/features/catalogo/components/dealer-vehicle-modal'
import type {
  DealerQuotesContext,
  DealerVehicleDetail,
} from '@/features/catalogo/types'

/**
 * La página `/vehiculos/dealer/[id]`: cabecera con las acciones, las pestañas de la ficha a la izquierda y los datos a la
 * derecha. Es cliente porque el editor lo abren la cabecera y la pestaña Fotos; el título y los datos llegan del servidor.
 *
 * Sin `router.refresh()`: las actions revalidan y eso vuelve a pintar esta página.
 */
export function DealerVehicleDetailView({
  detail,
  canManage,
  quoteReady,
  quotes,
  heading,
  aside,
}: {
  detail: DealerVehicleDetail
  canManage: boolean
  quoteReady: boolean
  quotes: DealerQuotesContext
  heading: React.ReactNode
  aside: React.ReactNode
}) {
  const router = useRouter()
  const [editorOpen, setEditorOpen] = useState(false)
  const openEditor = canManage ? () => setEditorOpen(true) : undefined

  return (
    <>
      <div className="card top-20 z-20 px-4 py-4 backdrop-blur sm:sticky">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">{heading}</div>
          <div className="w-full sm:w-auto">
            <DealerVehicleActions
              vehicle={detail.vehicle}
              quoteReady={quoteReady}
              canManage={canManage}
              onEdit={openEditor}
              onDeleted={() => router.replace('/vehiculos?origen=dealer')}
            />
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2">
          <DealerVehicleDetailBody
            detail={detail}
            tabParam="vtab"
            canManage={canManage}
            onEdit={openEditor}
            quotes={quotes}
          />
        </div>
        <div className="space-y-4">{aside}</div>
      </div>

      {editorOpen && (
        <DealerVehicleModal
          detail={detail}
          onClose={() => setEditorOpen(false)}
          onSaved={() => {}}
        />
      )}
    </>
  )
}
